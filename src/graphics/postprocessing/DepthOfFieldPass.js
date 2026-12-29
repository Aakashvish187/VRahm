import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

const DOF_SHADER = {
  uniforms: {
    tDiffuse: { value: null },
    tDepth: { value: null },
    uResolution: { value: new THREE.Vector2(1280, 720) },
    uCameraNear: { value: 0.2 },
    uCameraFar: { value: 4500.0 },
    uFocusDist: { value: 9.0 },
    uSafeMargin: { value: 18.0 },
    uFadeRange: { value: 45.0 },
    uMaxBlur: { value: 0.22 },
    uSamples: { value: 8 },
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
    uniform vec2 uResolution;
    uniform float uCameraNear;
    uniform float uCameraFar;
    uniform float uFocusDist;
    uniform float uSafeMargin;
    uniform float uFadeRange;
    uniform float uMaxBlur;
    uniform int uSamples;
    varying vec2 vUv;

    float linearizeDepth(float d) {
      float z = d * 2.0 - 1.0;
      return (2.0 * uCameraNear * uCameraFar) / (uCameraFar + uCameraNear - z * (uCameraFar - uCameraNear));
    }

    float computeCoC(float dist) {
      // Protect foreground vehicle, nearby road, hazards & nearby traffic from any blur
      if (dist <= uFocusDist + uSafeMargin) return 0.0;
      return clamp((dist - (uFocusDist + uSafeMargin)) / max(1.0, uFadeRange), 0.0, 1.0) * uMaxBlur;
    }

    void main() {
      vec4 center = texture2D(tDiffuse, vUv);
      float centerDist = linearizeDepth(texture2D(tDepth, vUv).x);
      float centerCoC = computeCoC(centerDist);
      if (centerCoC <= 0.005) {
        gl_FragColor = center;
        return;
      }

      vec2 texel = 1.0 / max(uResolution, vec2(1.0));
      vec3 accum = center.rgb;
      float totalW = 1.0;

      // Golden-angle Poisson disc up to 12 samples; rejects sharp foreground samples to prevent edge bleed
      for (int i = 0; i < 12; i++) {
        if (i >= uSamples) break;
        float fi = float(i) + 0.5;
        float angle = fi * 2.3999632;
        float r = sqrt(fi / float(uSamples)) * centerCoC * 3.2;
        vec2 offset = vec2(cos(angle), sin(angle)) * texel * r;
        vec2 sUv = clamp(vUv + offset, vec2(0.001), vec2(0.999));

        float sDist = linearizeDepth(texture2D(tDepth, sUv).x);
        float sCoC = computeCoC(sDist);
        // Only blend samples that are also out of focus (prevents halo bleeding around sharp car/buildings)
        float w = smoothstep(0.0, 0.08, sCoC);
        accum += texture2D(tDiffuse, sUv).rgb * w;
        totalW += w;
      }

      gl_FragColor = vec4(accum / totalW, center.a);
    }
  `,
};

/**
 * Edge-safe Depth of Field pass with smooth focus tracking and
 * Driving (subtle far separation) vs. Cinematic (showcase/preview) modes.
 */
export class DepthOfFieldPass extends Pass {
  constructor(camera, width = 1280, height = 720) {
    super();
    this.camera = camera;
    this.needsSwap = true;
    this.focusDist = 9.0;
    this.mode = 'driving'; // 'driving' | 'cinematic'

    this.material = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.clone(DOF_SHADER.uniforms),
      vertexShader: DOF_SHADER.vertexShader,
      fragmentShader: DOF_SHADER.fragmentShader,
      depthTest: false,
      depthWrite: false,
    });
    this.material.uniforms.uResolution.value.set(width, height);
    this.fsQuad = new FullScreenQuad(this.material);
  }

  setDepthTexture(depthTex) {
    this.material.uniforms.tDepth.value = depthTex;
  }

  setSampleCount(count) {
    this.material.uniforms.uSamples.value = Math.max(4, Math.min(12, Math.round(count)));
  }

  setSize(width, height) {
    this.material.uniforms.uResolution.value.set(
      Math.max(1, Math.round(width)),
      Math.max(1, Math.round(height))
    );
  }

  updateFocus({ dt = 0.016, targetPos = null, mode = 'driving' } = {}) {
    this.mode = mode === 'cinematic' ? 'cinematic' : 'driving';
    if (targetPos && this.camera) {
      const targetDist = this.camera.position.distanceTo(targetPos);
      // Smooth focus tracking to avoid focus hunting
      this.focusDist += (targetDist - this.focusDist) * Math.min(1, 6.0 * dt);
    }

    const u = this.material.uniforms;
    u.uFocusDist.value = this.focusDist;
    u.uCameraNear.value = this.camera?.near || 0.2;
    u.uCameraFar.value = this.camera?.far || 4500.0;

    if (this.mode === 'cinematic') {
      u.uSafeMargin.value = 3.5;
      u.uFadeRange.value = 18.0;
      u.uMaxBlur.value = 0.72;
    } else {
      // Driving: keep player car, nearby road, nav arrows, and nearby traffic 100% sharp
      u.uSafeMargin.value = 22.0;
      u.uFadeRange.value = 60.0;
      u.uMaxBlur.value = 0.22;
    }
  }

  render(renderer, writeBuffer, readBuffer) {
    this.material.uniforms.tDiffuse.value = readBuffer.texture;
    if (this.renderToScreen) {
      renderer.setRenderTarget(null);
    } else {
      renderer.setRenderTarget(writeBuffer);
    }
    this.fsQuad.render(renderer);
  }

  dispose() {
    this.material.dispose();
    this.fsQuad.dispose();
  }
}
