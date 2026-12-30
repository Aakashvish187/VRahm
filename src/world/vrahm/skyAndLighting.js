import * as THREE from 'three';

/**
 * Exact sky dome, MOODS lighting calibration, exposure, and horizon-matched fog
 * ported from vrahm-city-package/src/viewer.js.
 */
export const VRAHM_MOODS = {
  day: {
    sun: [0.42, 0.74, 0.36],
    sunColor: [1.0, 0.92, 0.81],
    sunIntensity: 2.5,
    zen: [0.13, 0.31, 0.66],
    hor: [0.6, 0.7, 0.8],
    sky: [0.56, 0.66, 0.86],
    gnd: [0.34, 0.29, 0.22],
    hemiIntensity: 1.05,
    cloud: 0.14,
    fogDensity: 0.0004,
    exposure: 0.9,
  },
  sunset: {
    sun: [-0.86, 0.24, 0.24],
    sunColor: [1.0, 0.52, 0.2],
    sunIntensity: 3.1,
    zen: [0.14, 0.19, 0.44],
    hor: [0.95, 0.5, 0.27],
    sky: [0.38, 0.34, 0.5],
    gnd: [0.3, 0.19, 0.12],
    hemiIntensity: 0.85,
    cloud: 0.22,
    fogDensity: 0.00055,
    exposure: 0.95,
  },
  night: {
    sun: [-0.3, 0.65, -0.45],
    sunColor: [0.35, 0.5, 0.95],
    sunIntensity: 0.35,
    zen: [0.004, 0.008, 0.022],
    hor: [0.06, 0.044, 0.05],
    sky: [0.1, 0.13, 0.22],
    gnd: [0.085, 0.062, 0.048],
    hemiIntensity: 0.55,
    cloud: 0.0,
    fogDensity: 0.0006,
    exposure: 1.15,
  },
  rain: {
    sun: [0.3, 0.75, 0.3],
    sunColor: [0.8, 0.86, 0.95],
    sunIntensity: 0.65,
    zen: [0.17, 0.2, 0.25],
    hor: [0.36, 0.39, 0.43],
    sky: [0.46, 0.51, 0.6],
    gnd: [0.24, 0.23, 0.22],
    hemiIntensity: 0.95,
    cloud: 0.85,
    fogDensity: 0.0014,
    exposure: 0.98,
  },
};

export function createVrahmSkyAndLighting(scene, renderer, sunLight) {
  const skyGeo = new THREE.SphereGeometry(3800, 32, 20);
  const uniforms = {
    uZen: { value: new THREE.Color(...VRAHM_MOODS.day.zen) },
    uHor: { value: new THREE.Color(...VRAHM_MOODS.day.hor) },
    uSunDir: { value: new THREE.Vector3(...VRAHM_MOODS.day.sun).normalize() },
    uSunCol: { value: new THREE.Color(1, 0.95, 0.84) },
    uCloud: { value: VRAHM_MOODS.day.cloud },
    uTime: { value: 0 },
  };
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms,
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uZen;
      uniform vec3 uHor;
      uniform vec3 uSunDir;
      uniform vec3 uSunCol;
      uniform float uCloud;
      uniform float uTime;
      varying vec3 vDir;

      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }
      float fbm(vec2 p) {
        float s = 0.0, a = 0.5;
        for (int i = 0; i < 4; i++) {
          s += a * vnoise(p);
          p *= 2.03;
          a *= 0.5;
        }
        return s;
      }

      void main() {
        vec3 d = normalize(vDir);
        float h = clamp(d.y, 0.0, 1.0);
        vec3 col = mix(uHor, uZen, pow(h, 0.58));

        // Subtle warm atmospheric haze near horizon
        float sunDot = max(dot(d, normalize(uSunDir)), 0.0);
        col += uSunCol * pow(sunDot, 12.0) * 0.22;
        col += uSunCol * smoothstep(0.9985, 0.9997, sunDot) * 2.2;

        // Soft procedural clouds above horizon
        if (d.y > 0.02 && uCloud > 0.01) {
          vec2 uv = d.xz / (d.y + 0.18) * 1.4 + vec2(uTime * 0.008, uTime * 0.003);
          float c = fbm(uv);
          float mask = smoothstep(0.55 - uCloud * 0.22, 0.85, c) * smoothstep(0.02, 0.22, d.y);
          vec3 cloudCol = mix(uHor * 1.15, vec3(1.0), 0.55);
          col = mix(col, cloudCol, mask * (0.35 + uCloud * 0.45));
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  skyDome.frustumCulled = false;
  skyDome.name = 'vrahm-sky-dome';
  scene.add(skyDome);

  // Locate existing HemisphereLight if present so we don't double-light
  let hemi = null;
  scene.traverse((o) => {
    if (!hemi && o.isHemisphereLight) hemi = o;
  });

  function applyMood(name = 'day') {
    const key = name === 'afternoon' || name === 'morning' ? 'day' : name === 'evening' ? 'sunset' : name;
    const M = VRAHM_MOODS[key] || VRAHM_MOODS.day;
    uniforms.uZen.value.setRGB(...M.zen);
    uniforms.uHor.value.setRGB(...M.hor);
    uniforms.uSunDir.value.set(...M.sun).normalize();
    uniforms.uCloud.value = M.cloud;

    const horColor = new THREE.Color(...M.hor);
    scene.background = horColor;
    scene.fog = new THREE.FogExp2(horColor.getHex(), M.fogDensity);

    if (sunLight) {
      sunLight.color.setRGB(...M.sunColor);
      sunLight.intensity = M.sunIntensity;
    }
    if (hemi) {
      hemi.color.setRGB(...M.sky);
      hemi.groundColor.setRGB(...M.gnd);
      hemi.intensity = M.hemiIntensity;
    }
    if (renderer) {
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = M.exposure;
    }
    return uniforms.uSunDir.value;
  }

  function update(camera, elapsed = 0) {
    if (camera) skyDome.position.copy(camera.position);
    uniforms.uTime.value = elapsed;
  }

  const sunDir = applyMood('day');
  return { applyMood, update, sunDir, skyDome };
}
