import * as THREE from 'three';

const PRESETS = {
  morning: {
    sky: 0xdbe9f4,
    fog: 0xdbe9f4,
    sunColor: 0xffe4b8,
    sunIntensity: 1.15,
    sunElevation: 0.42,
    hemiSky: 0xf4f8ff,
    hemiGround: 0x6f7568,
    hemiIntensity: 0.8,
    nightFactor: 0.0,
  },
  afternoon: {
    sky: 0xc8dce8,
    fog: 0xc8dce8,
    sunColor: 0xfff5e4,
    sunIntensity: 1.35,
    sunElevation: 0.85,
    hemiSky: 0xf6f9fc,
    hemiGround: 0x6f7368,
    hemiIntensity: 0.85,
    nightFactor: 0.0,
  },
  evening: {
    sky: 0xd98a6c,
    fog: 0xc97b63,
    sunColor: 0xffa05c,
    sunIntensity: 0.95,
    sunElevation: 0.22,
    hemiSky: 0xffbfa0,
    hemiGround: 0x453a38,
    hemiIntensity: 0.65,
    nightFactor: 0.45,
  },
  night: {
    sky: 0x0f1724,
    fog: 0x101928,
    sunColor: 0x6b88b8,
    sunIntensity: 0.35,
    sunElevation: 0.55,
    hemiSky: 0x2a3b5c,
    hemiGround: 0x181c22,
    hemiIntensity: 0.45,
    nightFactor: 1.0,
  },
};

const CYCLE_ORDER = ['morning', 'afternoon', 'evening', 'night'];

/**
 * Manages Morning, Afternoon, Evening, Night, and smooth Dynamic Cycle
 * lighting, sky, fog, streetlight glow, building window glow, and vehicle lights.
 */
export function createTimeOfDayManager({ scene, sunLight, cityMaterials }) {
  const hemiLight = scene.children.find((c) => c.isHemisphereLight);
  let mode = 'afternoon';
  let cycleTime = 1; // 0..4
  const tmpColor = new THREE.Color();
  const zenithColor = new THREE.Color();
  const cA = new THREE.Color();
  const cB = new THREE.Color();

  // Lightweight procedural sky gradient dome (horizon to zenith)
  const skyUniforms = {
    topColor: { value: new THREE.Color(0x6ba2d4) },
    bottomColor: { value: new THREE.Color(0xc8dce8) },
  };
  const skyDome = new THREE.Mesh(
    new THREE.SphereGeometry(3200, 16, 12),
    new THREE.ShaderMaterial({
      uniforms: skyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 topColor;
        uniform vec3 bottomColor;
        varying vec3 vWorldPos;
        void main() {
          float h = normalize(vWorldPos).y;
          float f = pow(max(h, 0.0), 0.55);
          gl_FragColor = vec4(mix(bottomColor, topColor, f), 1.0);
        }
      `,
    })
  );
  scene.add(skyDome);

  function setMode(nextMode) {
    if (nextMode === 'dynamic' || PRESETS[nextMode]) {
      mode = nextMode;
    }
  }

  function applyBlended(pA, pB, t) {
    cA.setHex(pA.sky);
    cB.setHex(pB.sky);
    tmpColor.copy(cA).lerp(cB, t);
    scene.background.copy(tmpColor);
    if (scene.fog) scene.fog.color.copy(tmpColor);
    skyUniforms.bottomColor.value.copy(tmpColor);
    const nightFactor = THREE.MathUtils.lerp(pA.nightFactor, pB.nightFactor, t);
    zenithColor.setHex(nightFactor > 0.5 ? 0x070d18 : pA === PRESETS.evening || pB === PRESETS.evening ? 0x4b5f8a : 0x5c96cc);
    skyUniforms.topColor.value.copy(tmpColor).lerp(zenithColor, 0.65);

    cA.setHex(pA.sunColor);
    cB.setHex(pB.sunColor);
    sunLight.color.copy(cA).lerp(cB, t);
    sunLight.intensity = THREE.MathUtils.lerp(pA.sunIntensity, pB.sunIntensity, t);

    if (hemiLight) {
      cA.setHex(pA.hemiSky);
      cB.setHex(pB.hemiSky);
      hemiLight.color.copy(cA).lerp(cB, t);
      cA.setHex(pA.hemiGround);
      cB.setHex(pB.hemiGround);
      hemiLight.groundColor.copy(cA).lerp(cB, t);
      hemiLight.intensity = THREE.MathUtils.lerp(pA.hemiIntensity, pB.hemiIntensity, t);
    }

    if (cityMaterials) {
      if (cityMaterials.lampGlow) {
        cA.setHex(0x888476);
        cB.setHex(0xffdf85);
        cityMaterials.lampGlow.color.copy(cA).lerp(cB, nightFactor);
      }
      if (cityMaterials.buildings) {
        for (const bm of cityMaterials.buildings) {
          bm.emissiveIntensity = nightFactor * 0.28;
        }
      }
    }

    return {
      nightFactor,
      isNight: nightFactor > 0.35,
      elevation: THREE.MathUtils.lerp(pA.sunElevation, pB.sunElevation, t),
    };
  }

  function update(dt) {
    if (mode === 'dynamic') {
      cycleTime = (cycleTime + dt * 0.035) % CYCLE_ORDER.length;
      const idxA = Math.floor(cycleTime);
      const idxB = (idxA + 1) % CYCLE_ORDER.length;
      const frac = cycleTime - idxA;
      return applyBlended(PRESETS[CYCLE_ORDER[idxA]], PRESETS[CYCLE_ORDER[idxB]], frac);
    }
    const p = PRESETS[mode] || PRESETS.afternoon;
    return applyBlended(p, p, 0);
  }

  return {
    setMode,
    getMode: () => mode,
    update,
  };
}
