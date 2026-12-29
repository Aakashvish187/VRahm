import * as THREE from 'three';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';

const HDRI_CANDIDATES = {
  day: ['/assets/environment/ahmedabad_day.hdr', '/assets/environment/environment.hdr'],
  sunset: ['/assets/environment/ahmedabad_sunset.hdr', '/assets/environment/environment.hdr'],
  dusk: ['/assets/environment/ahmedabad_dusk.hdr', '/assets/environment/ahmedabad_night.hdr', '/assets/environment/environment.hdr'],
  night: ['/assets/environment/ahmedabad_night.hdr', '/assets/environment/environment.hdr'],
};

/**
 * Manages PBR Image-Based Lighting (scene.environment) for glass buildings,
 * water, and vehicle paint reflections.
 *
 * Uses custom .hdr assets from public/assets/environment/ when present, and
 * falls back to a procedural sky-and-sun PMREM environment map.
 */
export function createEnvironmentLighting({ renderer, scene }) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const rgbeLoader = new RGBELoader();
  const hdrCache = new Map(); // url -> THREE.Texture | null
  let currentEnvRT = null;
  let currentBucket = null;
  let usingCustomHdri = false;
  let qualityMode = 'medium'; // 'off' | 'low' | 'high'
  let lastUpdateMs = 0;

  // Lightweight procedural scene for PMREM generation
  const envScene = new THREE.Scene();
  const envSkyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: {
      topColor: { value: new THREE.Color(0x3f7ec2) },
      horizonColor: { value: new THREE.Color(0xcfe0ec) },
      groundColor: { value: new THREE.Color(0x524c44) },
      sunDir: { value: new THREE.Vector3(0.5, 0.7, 0.35).normalize() },
      sunColor: { value: new THREE.Color(0xfff3dc) },
      sunStrength: { value: 2.2 },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 horizonColor;
      uniform vec3 groundColor;
      uniform vec3 sunDir;
      uniform vec3 sunColor;
      uniform float sunStrength;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float up = clamp(d.y, 0.0, 1.0);
        float down = clamp(-d.y, 0.0, 1.0);
        vec3 sky = mix(horizonColor, topColor, pow(up, 0.52));
        vec3 col = mix(sky, groundColor, smoothstep(0.0, 0.25, down));
        float sunDot = max(dot(d, normalize(sunDir)), 0.0);
        col += sunColor * pow(sunDot, 48.0) * sunStrength;
        col += sunColor * pow(sunDot, 6.0) * (sunStrength * 0.12);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const envDome = new THREE.Mesh(new THREE.SphereGeometry(20, 24, 16), envSkyMat);
  envScene.add(envDome);

  function disposeEnvRT() {
    if (currentEnvRT) {
      currentEnvRT.dispose();
      currentEnvRT = null;
    }
  }

  function getBucketForMode(mode, nightFactor) {
    if (mode === 'night' || nightFactor > 0.8) return 'night';
    if (mode === 'evening' || nightFactor > 0.52) return 'dusk';
    if (mode === 'golden_hour' || mode === 'sunset') return 'sunset';
    return 'day';
  }

  async function tryLoadCustomHdri(bucket) {
    const urls = HDRI_CANDIDATES[bucket] || HDRI_CANDIDATES.day;
    for (const url of urls) {
      if (hdrCache.has(url)) {
        const cached = hdrCache.get(url);
        if (cached) return cached;
        continue;
      }
      try {
        const head = await fetch(url, { method: 'HEAD' });
        if (!head.ok) {
          hdrCache.set(url, null);
          continue;
        }
        const ct = head.headers.get('content-type') || '';
        if (ct.includes('text/html')) {
          hdrCache.set(url, null);
          continue;
        }
        const tex = await new Promise((resolve, reject) => {
          rgbeLoader.load(url, resolve, undefined, reject);
        });
        const rt = pmrem.fromEquirectangular(tex);
        tex.dispose();
        hdrCache.set(url, rt);
        return rt;
      } catch {
        hdrCache.set(url, null);
      }
    }
    return null;
  }

  function setQualityMode(mode) {
    qualityMode = mode || 'medium';
    if (qualityMode === 'off') {
      scene.environment = null;
      disposeEnvRT();
      currentBucket = null;
    } else {
      lastUpdateMs = 0; // force refresh on next update
    }
  }

  function update({
    mode,
    topColor,
    horizonColor,
    groundColor,
    sunDir,
    sunColor,
    nightFactor,
    envIntensity,
  }) {
    if (qualityMode === 'off') {
      scene.environment = null;
      return;
    }

    if ('environmentIntensity' in scene) {
      scene.environmentIntensity = envIntensity;
    }

    const now = performance.now();
    const minInterval = qualityMode === 'low' ? 1800 : 750;
    const bucket = getBucketForMode(mode, nightFactor);

    // Avoid rebuilding PMREM every frame; rebuild on bucket change or throttled interval
    if (currentBucket === bucket && now - lastUpdateMs < minInterval && scene.environment) {
      return;
    }
    lastUpdateMs = now;
    currentBucket = bucket;

      // Try custom HDRI first if any was placed in public/assets/environment/
    tryLoadCustomHdri(bucket).then((customRT) => {
      if (qualityMode === 'off') return;
      if (customRT) {
        usingCustomHdri = true;
        if (scene.environment !== customRT.texture) {
          scene.environment = customRT.texture;
          scene.background = customRT.texture;
        }
        return;
      }

      usingCustomHdri = false;
      // Procedural fallback PMREM
      envSkyMat.uniforms.topColor.value.copy(topColor);
      envSkyMat.uniforms.horizonColor.value.copy(horizonColor);
      envSkyMat.uniforms.groundColor.value.copy(groundColor);
      envSkyMat.uniforms.sunDir.value.copy(sunDir);
      envSkyMat.uniforms.sunColor.value.copy(sunColor);
      envSkyMat.uniforms.sunStrength.value = nightFactor > 0.6 ? 0.35 : 2.1;

      const nextRT = pmrem.fromScene(envScene, 0.035);
      disposeEnvRT();
      currentEnvRT = nextRT;
      scene.environment = nextRT.texture;
    });
  }

  function dispose() {
    disposeEnvRT();
    for (const rt of hdrCache.values()) {
      rt?.dispose?.();
    }
    hdrCache.clear();
    envDome.geometry.dispose();
    envSkyMat.dispose();
    pmrem.dispose();
  }

  return {
    setQualityMode,
    isActive: () => qualityMode !== 'off' && Boolean(scene.environment),
    isUsingCustomHdri: () => usingCustomHdri,
    update,
    dispose,
  };
}
