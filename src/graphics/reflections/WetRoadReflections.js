import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';

const WET_ROAD_REFLECTOR_SHADER = {
  name: 'VrahmWetRoadReflectorShader',
  uniforms: {
    color: { value: new THREE.Color(0x9fb2c4) },
    tDiffuse: { value: null },
    textureMatrix: { value: new THREE.Matrix4() },
    uWetness: { value: 0.0 },
    uRainIntensity: { value: 0.0 },
    uTime: { value: 0.0 },
    uPlayerPos: { value: new THREE.Vector3() },
  },
  vertexShader: /* glsl */ `
    uniform mat4 textureMatrix;
    varying vec4 vUv;
    varying vec3 vWorldPos;
    void main() {
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vWorldPos = wp.xyz;
      vUv = textureMatrix * vec4(position, 1.0);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform vec3 color;
    uniform sampler2D tDiffuse;
    uniform float uWetness;
    uniform float uRainIntensity;
    uniform float uTime;
    uniform vec3 uPlayerPos;
    varying vec4 vUv;
    varying vec3 vWorldPos;

    float puddleNoise(vec2 p) {
      float a = sin(p.x * 0.19 + p.y * 0.13) * 0.45;
      float b = cos(p.x * 0.31 - p.y * 0.27 + 1.2) * 0.35;
      float c = sin(p.x * 0.67 + p.y * 0.59) * 0.20;
      return clamp(0.45 - (a + b + c) * 0.65, 0.0, 1.0);
    }

    void main() {
      float dist = length(vWorldPos.xz - uPlayerPos.xz);
      float distFade = 1.0 - smoothstep(22.0, 44.0, dist);
      if (distFade <= 0.01 || uWetness <= 0.05) discard;

      float pm = puddleNoise(vWorldPos.xz);
      float puddle = smoothstep(0.62 - uWetness * 0.28, 0.85 - uWetness * 0.22, pm);
      float damp = smoothstep(0.25, 0.65, pm) * 0.22;
      float mask = clamp((puddle * 0.72 + damp) * uWetness * distFade, 0.0, 0.74);
      if (mask <= 0.02) discard;

      // Subtle rain ripple distortion inside puddles
      vec2 ripple = vec2(0.0);
      if (uRainIntensity > 0.02 && puddle > 0.15) {
        float r1 = sin(vWorldPos.x * 9.5 + uTime * 7.5) * cos(vWorldPos.z * 9.5 - uTime * 6.8);
        float r2 = cos(vWorldPos.x * 15.0 - uTime * 9.0) * sin(vWorldPos.z * 14.0 + uTime * 8.2);
        ripple = vec2(r1, r2) * (0.018 * uRainIntensity * puddle);
      }

      vec4 projUv = vUv;
      projUv.xy += ripple * projUv.w;
      vec4 base = texture2DProj(tDiffuse, projUv);
      vec3 col = mix(base.rgb * color, base.rgb * 1.15, puddle);
      gl_FragColor = vec4(col, mask);
    }
  `,
};

/**
 * Manages a distance-limited, puddle-masked planar Reflector for wet roads.
 * Automatically disabled on mobile/low/medium quality or dry roads.
 */
export function createWetRoadReflections({ renderer, scene }) {
  const size = renderer.getSize(new THREE.Vector2());
  const scale = 0.55; // ~55% resolution on high/ultra quality
  const texW = Math.max(256, Math.round(size.x * scale));
  const texH = Math.max(256, Math.round(size.y * scale));

  const geo = new THREE.PlaneGeometry(92, 92);
  const reflector = new Reflector(geo, {
    clipBias: 0.003,
    textureWidth: texW,
    textureHeight: texH,
    color: 0xaabccd,
    multisample: 0,
    shader: WET_ROAD_REFLECTOR_SHADER,
  });
  reflector.rotation.x = -Math.PI / 2;
  reflector.position.set(0, 0.095, 0);
  reflector.material.transparent = true;
  reflector.material.depthWrite = false;
  reflector.material.polygonOffset = true;
  reflector.material.polygonOffsetFactor = -1;
  reflector.renderOrder = 1;
  reflector.visible = false;
  reflector.name = 'wet-road-planar-reflector';
  scene.add(reflector);

  let qualityMode = 'medium';
  let prevRoadY = 0.08;

  function setQualityMode(mode) {
    qualityMode = mode || 'medium';
  }

  function isSupported() {
    const isMobile =
      typeof window !== 'undefined' &&
      (window.innerWidth < 768 ||
        (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0 && Math.min(window.innerWidth, window.innerHeight) < 768));
    return !isMobile && (qualityMode === 'high' || qualityMode === 'ultra');
  }

  function update({ dt, playerPos, roadY = 0.08, wetness = 0, rainIntensity = 0, onRoad = true }) {
    const active = isSupported() && onRoad && wetness > 0.08 && Math.abs(roadY - prevRoadY) < 0.12;
    prevRoadY = roadY;

    reflector.visible = active;
    if (!active || !playerPos) return;

    reflector.position.set(playerPos.x, roadY + 0.015, playerPos.z);
    const u = reflector.material.uniforms;
    u.uWetness.value = wetness;
    u.uRainIntensity.value = rainIntensity;
    u.uTime.value += dt;
    u.uPlayerPos.value.copy(playerPos);
  }

  function setSize(width, height) {
    const w = Math.max(256, Math.round(width * scale));
    const h = Math.max(256, Math.round(height * scale));
    reflector.getRenderTarget()?.setSize(w, h);
  }

  function dispose() {
    scene.remove(reflector);
    geo.dispose();
    reflector.dispose?.();
  }

  return {
    reflector,
    setQualityMode,
    isSupported,
    isActive: () => reflector.visible,
    setSize,
    update,
    dispose,
  };
}
