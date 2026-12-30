import * as THREE from 'three';

const PRESETS = {
  morning: {
    skyHorizon: 0xd9e8f5,
    skyZenith: 0x4b86c8,
    fog: 0xd7e4ef,
    fogNear: 420,
    fogFar: 2450,
    sunColor: 0xffe6bf,
    sunGlow: 0xfff0d4,
    sunIntensity: 1.18,
    sunElevation: 0.44,
    sunAzimuth: 0.95,
    hemiSky: 0xeef6ff,
    hemiGround: 0x6f7568,
    hemiIntensity: 0.46,
    envIntensity: 0.52,
    exposure: 0.98,
    nightFactor: 0.0,
    starIntensity: 0.0,
  },
  afternoon: {
    skyHorizon: 0xcbe0ee,
    skyZenith: 0x3b7bc0,
    fog: 0xcbe0ee,
    fogNear: 460,
    fogFar: 2600,
    sunColor: 0xffe9c2,
    sunGlow: 0xfff7e6,
    sunIntensity: 1.9,
    sunElevation: 0.6,
    sunAzimuth: 0.58,
    hemiSky: 0xf4f8fc,
    hemiGround: 0x72756a,
    hemiIntensity: 0.42,
    envIntensity: 0.48,
    exposure: 0.97,
    nightFactor: 0.0,
    starIntensity: 0.0,
  },
  golden_hour: {
    skyHorizon: 0xf2b57d,
    skyZenith: 0x4d6f9e,
    fog: 0xe6aa77,
    fogNear: 380,
    fogFar: 2250,
    sunColor: 0xffb262,
    sunGlow: 0xffc680,
    sunIntensity: 1.12,
    sunElevation: 0.25,
    sunAzimuth: -0.75,
    hemiSky: 0xffd2ab,
    hemiGround: 0x5c4a3e,
    hemiIntensity: 0.40,
    envIntensity: 0.46,
    exposure: 1.04,
    nightFactor: 0.12,
    starIntensity: 0.0,
  },
  sunset: {
    skyHorizon: 0xe07b58,
    skyZenith: 0x354572,
    fog: 0xd07458,
    fogNear: 340,
    fogFar: 2050,
    sunColor: 0xff854a,
    sunGlow: 0xff9e66,
    sunIntensity: 0.92,
    sunElevation: 0.12,
    sunAzimuth: -0.92,
    hemiSky: 0xffae88,
    hemiGround: 0x443634,
    hemiIntensity: 0.62,
    envIntensity: 0.68,
    exposure: 1.08,
    nightFactor: 0.38,
    starIntensity: 0.12,
  },
  evening: {
    skyHorizon: 0x655a78,
    skyZenith: 0x1b2440,
    fog: 0x554c66,
    fogNear: 320,
    fogFar: 1950,
    sunColor: 0xb8869a,
    sunGlow: 0xd4969a,
    sunIntensity: 0.56,
    sunElevation: 0.06,
    sunAzimuth: -1.05,
    hemiSky: 0x7b7296,
    hemiGround: 0x2a2730,
    hemiIntensity: 0.54,
    envIntensity: 0.48,
    exposure: 1.10,
    nightFactor: 0.72,
    starIntensity: 0.45,
  },
  night: {
    skyHorizon: 0x0e1726,
    skyZenith: 0x050912,
    fog: 0x0e1726,
    fogNear: 290,
    fogFar: 1850,
    sunColor: 0x7290c2,
    sunGlow: 0x7f9fd1,
    sunIntensity: 0.42,
    sunElevation: 0.58,
    sunAzimuth: 2.1,
    hemiSky: 0x2c3f63,
    hemiGround: 0x171b22,
    hemiIntensity: 0.48,
    envIntensity: 0.36,
    exposure: 1.14,
    nightFactor: 1.0,
    starIntensity: 0.95,
  },
};

const CYCLE_ORDER = ['morning', 'afternoon', 'golden_hour', 'sunset', 'evening', 'night'];

/**
 * Manages Morning, Afternoon, Golden Hour, Sunset, Evening, Night, and smooth
 * Dynamic Cycle lighting, procedural atmospheric sky dome, fog, IBL reflections,
 * streetlight glow, building window glow, and vehicle lights.
 */
export function createTimeOfDayManager({
  scene,
  sunLight,
  cityMaterials,
  renderer = null,
  environmentLighting = null,
}) {
  const hemiLight = scene.children.find((c) => c.isHemisphereLight);
  let mode = 'afternoon';
  let cycleTime = 1; // 0..6
  const tmpColor = new THREE.Color();
  const topColor = new THREE.Color();
  const horizonColor = new THREE.Color();
  const groundColor = new THREE.Color();
  const sunGlowColor = new THREE.Color();
  const sunDir = new THREE.Vector3(0.5, 0.75, 0.4).normalize();
  const cA = new THREE.Color();
  const cB = new THREE.Color();

  // Procedural Ahmedabad atmospheric sky dome (horizon haze + sun halo + stars)
  const skyUniforms = {
    topColor: { value: new THREE.Color(0x3b7bc0) },
    bottomColor: { value: new THREE.Color(0xcbe0ee) },
    sunDir: { value: sunDir.clone() },
    sunGlowColor: { value: new THREE.Color(0xfff7e6) },
    starIntensity: { value: 0.0 },
    nightFactor: { value: 0.0 },
  };

  const skyDome = new THREE.Mesh(
    new THREE.SphereGeometry(3200, 24, 16),
    new THREE.ShaderMaterial({
      uniforms: skyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vDir = normalize(position);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 topColor;
        uniform vec3 bottomColor;
        uniform vec3 sunDir;
        uniform vec3 sunGlowColor;
        uniform float starIntensity;
        uniform float nightFactor;
        varying vec3 vDir;

        float hash(vec3 p) {
          p = fract(p * 0.3183099 + 0.1);
          p *= 17.0;
          return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
        }

        float vnoise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          float a = hash(vec3(i, 1.0)), b = hash(vec3(i + vec2(1.0, 0.0), 1.0));
          float c = hash(vec3(i + vec2(0.0, 1.0), 1.0)), e = hash(vec3(i + vec2(1.0, 1.0), 1.0));
          return mix(mix(a, b, f.x), mix(c, e, f.x), f.y);
        }

        void main() {
          vec3 d = normalize(vDir);
          float h = clamp(d.y, 0.0, 1.0);
          // Smooth Rayleigh-like zenith transition + warm Ahmedabad horizon band
          float zenithMix = pow(h, 0.48);
          vec3 col = mix(bottomColor, topColor, zenithMix);

          // Soft drifting-style clouds, fading into the horizon haze
          vec2 cp = d.xz / max(d.y + 0.08, 0.12) * 1.6;
          float cl = vnoise(cp) * 0.55 + vnoise(cp * 2.3) * 0.28 + vnoise(cp * 5.1) * 0.17;
          float cover = smoothstep(0.52, 0.82, cl) * smoothstep(0.015, 0.2, d.y);
          col = mix(col, min(bottomColor * 1.18, vec3(1.0)), cover * 0.75 * (1.0 - nightFactor * 0.85));

          // Mie scattering halo + sun/moon disc
          float sunDot = max(dot(d, normalize(sunDir)), 0.0);
          float halo = pow(sunDot, 7.0) * mix(0.28, 0.08, nightFactor);
          float corona = pow(sunDot, 64.0) * mix(0.55, 0.18, nightFactor);
          float disc = smoothstep(0.9985, 0.9996, sunDot) * mix(1.15, 0.45, nightFactor);
          col += sunGlowColor * (halo + corona + disc);

          // Subtle stars above horizon at evening/night
          if (starIntensity > 0.01 && h > 0.08) {
            vec3 cell = floor(d * 240.0);
            float n = hash(cell);
            if (n > 0.9965) {
              float twinkle = smoothstep(0.08, 0.35, h) * starIntensity;
              col += vec3(0.85, 0.9, 1.0) * twinkle * 0.75;
            }
          }

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    })
  );
  skyDome.frustumCulled = false;
  scene.add(skyDome);

  function setMode(nextMode) {
    if (nextMode === 'dynamic' || PRESETS[nextMode]) {
      mode = nextMode;
    }
  }

  function applyBlended(pA, pB, t, weatherState = null) {
    const cloudiness = Math.max(0, Math.min(1, weatherState?.cloudiness || 0));
    const rainIntensity = Math.max(0, Math.min(1, weatherState?.rainIntensity || 0));
    const fogFactor = Math.max(0, Math.min(1, weatherState?.fogFactor || 0));

    cA.setHex(pA.skyHorizon);
    cB.setHex(pB.skyHorizon);
    horizonColor.copy(cA).lerp(cB, t);

    cA.setHex(pA.skyZenith);
    cB.setHex(pB.skyZenith);
    topColor.copy(cA).lerp(cB, t);

    cA.setHex(pA.fog);
    cB.setHex(pB.fog);
    tmpColor.copy(cA).lerp(cB, t);

    if (cloudiness > 0.01) {
      cA.setHex(0x636e7b);
      horizonColor.lerp(cA, cloudiness * 0.55);
      topColor.lerp(cA, cloudiness * 0.62);
      tmpColor.lerp(cA, cloudiness * 0.55);
    }

    scene.background.copy(horizonColor);
    if (scene.fog) {
      scene.fog.color.copy(tmpColor);
      const nearScale = Math.max(0.28, 1 - rainIntensity * 0.25 - fogFactor * 0.55);
      const farScale = Math.max(0.24, 1 - rainIntensity * 0.34 - fogFactor * 0.62);
      scene.fog.near = THREE.MathUtils.lerp(pA.fogNear, pB.fogNear, t) * nearScale;
      scene.fog.far = THREE.MathUtils.lerp(pA.fogFar, pB.fogFar, t) * farScale;
    }

    const nightFactor = THREE.MathUtils.lerp(pA.nightFactor, pB.nightFactor, t);
    const elevation = THREE.MathUtils.lerp(pA.sunElevation, pB.sunElevation, t);
    const azimuth = THREE.MathUtils.lerp(pA.sunAzimuth, pB.sunAzimuth, t);

    const cosE = Math.cos(elevation * Math.PI * 0.48);
    const sinE = Math.sin(elevation * Math.PI * 0.48);
    sunDir.set(Math.cos(azimuth) * cosE, Math.max(0.08, sinE), Math.sin(azimuth) * cosE).normalize();

    cA.setHex(pA.sunGlow);
    cB.setHex(pB.sunGlow);
    sunGlowColor.copy(cA).lerp(cB, t);

    skyUniforms.bottomColor.value.copy(horizonColor);
    skyUniforms.topColor.value.copy(topColor);
    skyUniforms.sunDir.value.copy(sunDir);
    skyUniforms.sunGlowColor.value.copy(sunGlowColor);
    skyUniforms.nightFactor.value = nightFactor;
    skyUniforms.starIntensity.value = THREE.MathUtils.lerp(pA.starIntensity, pB.starIntensity, t);

    cA.setHex(pA.sunColor);
    cB.setHex(pB.sunColor);
    sunLight.color.copy(cA).lerp(cB, t);
    sunLight.intensity = THREE.MathUtils.lerp(pA.sunIntensity, pB.sunIntensity, t) * (1 - cloudiness * 0.38);

    const envIntensity = THREE.MathUtils.lerp(pA.envIntensity, pB.envIntensity, t);
    if (environmentLighting) {
      environmentLighting.update({
        mode,
        topColor,
        horizonColor,
        groundColor,
        sunDir,
        sunColor: sunLight.color,
        nightFactor,
        envIntensity,
      });
      skyDome.visible = !environmentLighting.isUsingCustomHdri?.();
    }

    if (hemiLight) {
      cA.setHex(pA.hemiSky);
      cB.setHex(pB.hemiSky);
      hemiLight.color.copy(cA).lerp(cB, t);
      cA.setHex(pA.hemiGround);
      cB.setHex(pB.hemiGround);
      groundColor.copy(cA).lerp(cB, t);
      hemiLight.groundColor.copy(groundColor);
      // Scale down HemisphereLight when IBL environment lighting is active to prevent double illumination
      const iblScale = environmentLighting?.isActive?.() ? 0.45 : 1.0;
      hemiLight.intensity = THREE.MathUtils.lerp(pA.hemiIntensity, pB.hemiIntensity, t) * iblScale;
    }

    if (renderer) {
      renderer.toneMappingExposure = THREE.MathUtils.lerp(pA.exposure, pB.exposure, t);
    }

    if (cityMaterials) {
      if (cityMaterials.lampGlow) {
        cA.setHex(0x888476);
        cB.setHex(0xffdf85);
        cityMaterials.lampGlow.color.copy(cA).lerp(cB, nightFactor);
      }
      if (cityMaterials.buildings) {
        for (const bm of cityMaterials.buildings) {
          bm.emissiveIntensity = nightFactor * 0.34;
        }
      }
      if (cityMaterials.shopGlow) {
        cityMaterials.shopGlow.emissiveIntensity = 0.1 + nightFactor * 0.85;
      }
    }

    return {
      nightFactor,
      isNight: nightFactor > 0.35,
      elevation,
      sunDir,
    };
  }

  function update(dt, centerPos = null, weatherState = null) {
    if (centerPos) {
      skyDome.position.set(centerPos.x, 0, centerPos.z);
    }
    if (mode === 'dynamic') {
      cycleTime = (cycleTime + dt * 0.035) % CYCLE_ORDER.length;
      const idxA = Math.floor(cycleTime);
      const idxB = (idxA + 1) % CYCLE_ORDER.length;
      const frac = cycleTime - idxA;
      return applyBlended(PRESETS[CYCLE_ORDER[idxA]], PRESETS[CYCLE_ORDER[idxB]], frac, weatherState);
    }
    const p = PRESETS[mode] || PRESETS.afternoon;
    return applyBlended(p, p, 0, weatherState);
  }

  return {
    setMode,
    getMode: () => mode,
    getPresets: () => Object.keys(PRESETS),
    update,
  };
}
