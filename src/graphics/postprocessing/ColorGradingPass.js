import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

export const COLOR_GRADE_PROFILES = {
  day: {
    saturation: 1.08,
    contrast: 1.04,
    shadowTint: [0.97, 0.99, 1.03],
    highlightTint: [1.03, 1.01, 0.97],
    vignette: 0.1,
    grain: 0.012,
  },
  golden_hour: {
    saturation: 1.12,
    contrast: 1.06,
    shadowTint: [0.96, 0.97, 1.03],
    highlightTint: [1.06, 1.0, 0.93],
    vignette: 0.13,
    grain: 0.014,
  },
  night: {
    saturation: 1.06,
    contrast: 1.03,
    shadowTint: [0.93, 0.97, 1.05],
    highlightTint: [1.05, 1.01, 0.94],
    vignette: 0.14,
    grain: 0.018,
  },
  rain: {
    saturation: 1.04,
    contrast: 1.02,
    shadowTint: [0.95, 0.98, 1.04],
    highlightTint: [1.01, 1.01, 1.0],
    vignette: 0.12,
    grain: 0.014,
  },
};

const COLOR_GRADE_SHADER = {
  uniforms: {
    tDiffuse: { value: null },
    uSaturation: { value: 1.08 },
    uContrast: { value: 1.04 },
    uShadowTint: { value: new THREE.Vector3(0.97, 0.99, 1.03) },
    uHighlightTint: { value: new THREE.Vector3(1.03, 1.01, 0.97) },
    uVignette: { value: 0.1 },
    uGrain: { value: 0.012 },
    uTime: { value: 0.0 },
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
    uniform float uSaturation;
    uniform float uContrast;
    uniform vec3 uShadowTint;
    uniform vec3 uHighlightTint;
    uniform float uVignette;
    uniform float uGrain;
    uniform float uTime;
    varying vec2 vUv;

    float rand2(vec2 co) {
      return fract(sin(dot(co, vec2(12.9898, 78.233)) + uTime) * 43758.5453);
    }

    void main() {
      vec4 tex = texture2D(tDiffuse, vUv);
      vec3 col = tex.rgb;

      // Split-tone cool shadows & warm highlights (linear space, before ACES OutputPass)
      float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
      float shadowW = 1.0 - smoothstep(0.0, 0.35, lum);
      float highW = smoothstep(0.45, 0.95, lum);
      col *= mix(vec3(1.0), uShadowTint, shadowW);
      col *= mix(vec3(1.0), uHighlightTint, highW);

      // Gentle contrast around mid-grey without crushing blacks
      col = max(vec3(0.0), (col - 0.18) * uContrast + 0.18);

      // Balanced saturation (1.04..1.12)
      float l2 = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = max(vec3(0.0), mix(vec3(l2), col, uSaturation));

      // Optional subtle vignette
      if (uVignette > 0.001) {
        float d = length(vUv - 0.5);
        col *= 1.0 - smoothstep(0.42, 0.85, d) * uVignette;
      }

      // Optional ultra-light film grain
      if (uGrain > 0.001) {
        col += (rand2(vUv) - 0.5) * uGrain;
      }

      gl_FragColor = vec4(max(vec3(0.0), col), tex.a);
    }
  `,
};

/**
 * Linear-space cinematic color grading pass (runs before OutputPass ACES + sRGB).
 */
export class ColorGradingPass extends Pass {
  constructor() {
    super();
    this.needsSwap = true;
    this.profile = 'day';
    this.material = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.clone(COLOR_GRADE_SHADER.uniforms),
      vertexShader: COLOR_GRADE_SHADER.vertexShader,
      fragmentShader: COLOR_GRADE_SHADER.fragmentShader,
      depthTest: false,
      depthWrite: false,
    });
    this.fsQuad = new FullScreenQuad(this.material);
  }

  setProfile(profileId, { vignette = true, grain = true } = {}) {
    const p = COLOR_GRADE_PROFILES[profileId] || COLOR_GRADE_PROFILES.day;
    this.profile = profileId in COLOR_GRADE_PROFILES ? profileId : 'day';
    const u = this.material.uniforms;
    u.uSaturation.value = p.saturation;
    u.uContrast.value = p.contrast;
    u.uShadowTint.value.set(p.shadowTint[0], p.shadowTint[1], p.shadowTint[2]);
    u.uHighlightTint.value.set(p.highlightTint[0], p.highlightTint[1], p.highlightTint[2]);
    u.uVignette.value = vignette ? p.vignette : 0.0;
    u.uGrain.value = grain ? p.grain : 0.0;
  }

  render(renderer, writeBuffer, readBuffer, deltaTime) {
    const u = this.material.uniforms;
    u.tDiffuse.value = readBuffer.texture;
    u.uTime.value = (u.uTime.value + (deltaTime || 0.016)) % 100.0;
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
