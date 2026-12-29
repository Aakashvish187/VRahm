import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

const VOLUMETRIC_SHADER = {
  uniforms: {
    tDiffuse: { value: null },
    tDepth: { value: null },
    uInvProj: { value: new THREE.Matrix4() },
    uCameraWorld: { value: new THREE.Matrix4() },
    uCameraPos: { value: new THREE.Vector3() },
    uCameraNear: { value: 0.2 },
    uCameraFar: { value: 4500.0 },
    uFogColor: { value: new THREE.Color(0xcbe0ee) },
    uFogDensity: { value: 0.0 },
    uHeadlightOrigin: { value: new THREE.Vector3() },
    uHeadlightDir: { value: new THREE.Vector3(0, 0, 1) },
    uHeadlightColor: { value: new THREE.Color(0xfff1cf) },
    uHeadlightIntensity: { value: 0.0 },
    uHeadlightRange: { value: 46.0 },
    uHeadlightCos: { value: Math.cos(0.38) },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform sampler2D tDepth;
    uniform mat4 uInvProj;
    uniform mat4 uCameraWorld;
    uniform vec3 uCameraPos;
    uniform vec3 uFogColor;
    uniform float uFogDensity;
    uniform vec3 uHeadlightOrigin;
    uniform vec3 uHeadlightDir;
    uniform vec3 uHeadlightColor;
    uniform float uHeadlightIntensity;
    uniform float uHeadlightRange;
    uniform float uHeadlightCos;
    varying vec2 vUv;

    vec3 reconstructWorldPos(vec2 uv, float depth) {
      vec4 ndc = vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
      vec4 viewPos = uInvProj * ndc;
      viewPos /= max(viewPos.w, 0.0001);
      return (uCameraWorld * viewPos).xyz;
    }

    void main() {
      vec4 base = texture2D(tDiffuse, vUv);
      float depth = texture2D(tDepth, vUv).x;

      if (uFogDensity <= 0.001 && uHeadlightIntensity <= 0.001) {
        gl_FragColor = base;
        return;
      }

      vec3 worldPos = reconstructWorldPos(vUv, depth);
      vec3 ray = worldPos - uCameraPos;
      float sceneDist = length(ray);
      vec3 rayDir = ray / max(sceneDist, 0.0001);

      // Keep player car, immediate road markings (< 24m), nav arrows, and nearby peds clear
      float maxTrace = min(sceneDist, 180.0);
      const int STEPS = 24;
      float stepLen = maxTrace / float(STEPS);

      vec3 beamAccum = vec3(0.0);
      float heightFogAccum = 0.0;

      for (int i = 0; i < STEPS; i++) {
        float t = (float(i) + 0.5) * stepLen;
        vec3 p = uCameraPos + rayDir * t;

        // 1. Subtle height-layered environmental fog (starts past 24m so foreground stays crisp)
        if (uFogDensity > 0.001 && t > 24.0) {
          float distFactor = smoothstep(24.0, 95.0, t);
          float hFalloff = exp(-max(0.0, p.y - 0.5) * 0.085);
          heightFogAccum += distFactor * hFalloff * stepLen * uFogDensity * 0.0045;
        }

        // 2. Volumetric headlight cone (occluded automatically because t <= sceneDist)
        if (uHeadlightIntensity > 0.001 && t < 72.0) {
          vec3 toP = p - uHeadlightOrigin;
          float d = length(toP);
          if (d > 0.4 && d < uHeadlightRange) {
            vec3 dirToP = toP / d;
            float cosAng = dot(dirToP, normalize(uHeadlightDir));
            float cone = smoothstep(uHeadlightCos, min(0.999, uHeadlightCos + 0.14), cosAng);
            if (cone > 0.001) {
              float atten = 1.0 - smoothstep(4.0, uHeadlightRange, d);
              beamAccum += uHeadlightColor * (cone * atten * atten * stepLen * 0.012 * uHeadlightIntensity);
            }
          }
        }
      }

      float fogMix = clamp(heightFogAccum, 0.0, 0.42);
      vec3 col = mix(base.rgb, uFogColor, fogMix) + beamAccum;
      gl_FragColor = vec4(col, base.a);
    }
  `,
};

/**
 * Half-resolution 24-step ray-marched height fog & volumetric headlight beam pass.
 */
export class VolumetricFogPass extends Pass {
  constructor(camera, width = 512, height = 512) {
    super();
    this.camera = camera;
    this.needsSwap = true;

    this.material = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.clone(VOLUMETRIC_SHADER.uniforms),
      vertexShader: VOLUMETRIC_SHADER.vertexShader,
      fragmentShader: VOLUMETRIC_SHADER.fragmentShader,
      depthTest: false,
      depthWrite: false,
    });
    this.fsQuad = new FullScreenQuad(this.material);

    this.halfRT = new THREE.WebGLRenderTarget(
      Math.max(1, Math.floor(width * 0.5)),
      Math.max(1, Math.floor(height * 0.5)),
      { type: THREE.HalfFloatType }
    );
  }

  setDepthTexture(depthTex) {
    this.material.uniforms.tDepth.value = depthTex;
  }

  updateParams({
    fogColor,
    fogDensity = 0,
    headlightOrigin,
    headlightDir,
    headlightIntensity = 0,
    headlightRange = 46,
    headlightCos = Math.cos(0.38),
  } = {}) {
    const u = this.material.uniforms;
    if (fogColor) u.uFogColor.value.copy(fogColor);
    u.uFogDensity.value = fogDensity;
    if (headlightOrigin) u.uHeadlightOrigin.value.copy(headlightOrigin);
    if (headlightDir) u.uHeadlightDir.value.copy(headlightDir);
    u.uHeadlightIntensity.value = headlightIntensity;
    u.uHeadlightRange.value = headlightRange;
    u.uHeadlightCos.value = headlightCos;
  }

  setSize(width, height) {
    this.halfRT.setSize(
      Math.max(1, Math.floor(width * 0.5)),
      Math.max(1, Math.floor(height * 0.5))
    );
  }

  render(renderer, writeBuffer, readBuffer) {
    const u = this.material.uniforms;
    u.tDiffuse.value = readBuffer.texture;
    u.uInvProj.value.copy(this.camera.projectionMatrixInverse);
    u.uCameraWorld.value.copy(this.camera.matrixWorld);
    u.uCameraPos.value.copy(this.camera.position);

    if (this.renderToScreen) {
      renderer.setRenderTarget(null);
    } else {
      renderer.setRenderTarget(writeBuffer);
    }
    this.fsQuad.render(renderer);
  }

  dispose() {
    this.halfRT.dispose();
    this.material.dispose();
    this.fsQuad.dispose();
  }
}
