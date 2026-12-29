import * as THREE from 'three';

export const WEATHER_MODES = {
  clear: {
    label: 'Clear',
    rainIntensity: 0.0,
    cloudiness: 0.0,
    wetness: 0.0,
    fogFactor: 0.0,
    headlightsRecommended: false,
  },
  cloudy: {
    label: 'Cloudy',
    rainIntensity: 0.0,
    cloudiness: 0.55,
    wetness: 0.0,
    fogFactor: 0.18,
    headlightsRecommended: false,
  },
  fog: {
    label: 'Morning / City Fog',
    rainIntensity: 0.0,
    cloudiness: 0.45,
    wetness: 0.12,
    fogFactor: 1.0,
    headlightsRecommended: true,
  },
  light_rain: {
    label: 'Light Rain',
    rainIntensity: 0.45,
    cloudiness: 0.72,
    wetness: 0.65,
    fogFactor: 0.35,
    headlightsRecommended: true,
  },
  heavy_rain: {
    label: 'Heavy Rain',
    rainIntensity: 1.0,
    cloudiness: 0.92,
    wetness: 1.0,
    fogFactor: 0.62,
    headlightsRecommended: true,
  },
  post_rain: {
    label: 'Post-Rain Wet Roads',
    rainIntensity: 0.0,
    cloudiness: 0.35,
    wetness: 0.25,
    fogFactor: 0.12,
    headlightsRecommended: false,
  },
};

const MAX_PARTICLES = 3600;
const BOX_XZ = 52;
const BOX_H = 24;

/**
 * Optional dynamic weather system using a single pooled InstancedMesh for rain streaks,
 * gradual sky/fog/wetness transitions, QualityManager scaling, and instant disable.
 */
export function createWeatherSystem({ scene, cityMaterials = null }) {
  let enabled = true;
  let targetMode = 'clear';
  let qualityMode = 'medium';

  const current = {
    rainIntensity: 0,
    cloudiness: 0,
    wetness: 0,
    fogFactor: 0,
    headlightsRecommended: false,
  };

  // Pre-allocated particle state (relative offsets around camera)
  const px = new Float32Array(MAX_PARTICLES);
  const py = new Float32Array(MAX_PARTICLES);
  const pz = new Float32Array(MAX_PARTICLES);
  const speed = new Float32Array(MAX_PARTICLES);

  for (let i = 0; i < MAX_PARTICLES; i++) {
    px[i] = (Math.random() - 0.5) * BOX_XZ;
    py[i] = Math.random() * BOX_H;
    pz[i] = (Math.random() - 0.5) * BOX_XZ;
    speed[i] = 21 + Math.random() * 8;
  }

  const streakGeo = new THREE.PlaneGeometry(0.024, 0.78);
  const streakMat = new THREE.MeshBasicMaterial({
    color: 0xcbe0f5,
    transparent: true,
    opacity: 0.38,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const rainMesh = new THREE.InstancedMesh(streakGeo, streakMat, MAX_PARTICLES);
  rainMesh.name = 'weather-rain-streaks';
  rainMesh.frustumCulled = false;
  rainMesh.visible = false;
  rainMesh.count = 0;
  scene.add(rainMesh);

  const dummy = new THREE.Object3D();
  const windX = 2.6;
  const windZ = 1.2;

  function getParticleBudget() {
    if (!enabled || qualityMode === 'low') return 0;
    const isMobile =
      typeof window !== 'undefined' && Math.min(window.innerWidth, window.innerHeight) < 768;
    if (qualityMode === 'ultra') return isMobile ? 1600 : 3600;
    if (qualityMode === 'high') return isMobile ? 1200 : 2400;
    return isMobile ? 800 : 1400; // medium
  }

  function setMode(modeId) {
    if (!WEATHER_MODES[modeId]) return false;
    targetMode = modeId;
    if (modeId === 'post_rain' && current.wetness < 0.75) {
      current.wetness = 0.92;
    }
    enabled = true;
    return true;
  }

  function disable() {
    enabled = false;
    targetMode = 'clear';
    current.rainIntensity = 0;
    current.cloudiness = 0;
    current.wetness = 0;
    current.fogFactor = 0;
    current.headlightsRecommended = false;
    rainMesh.visible = false;
    rainMesh.count = 0;
    cityMaterials?.setWetFactor?.(0);
  }

  function setQualityMode(mode) {
    qualityMode = mode || 'medium';
    if (qualityMode === 'low') {
      rainMesh.visible = false;
      rainMesh.count = 0;
    }
  }

  function update(dt, cameraPos) {
    const t = WEATHER_MODES[targetMode] || WEATHER_MODES.clear;
    const rate = enabled ? Math.min(1, dt * 0.45) : 1;

    current.rainIntensity += (t.rainIntensity - current.rainIntensity) * rate;
    current.cloudiness += (t.cloudiness - current.cloudiness) * rate;
    current.wetness += (t.wetness - current.wetness) * rate;
    current.fogFactor += ((t.fogFactor || 0) - current.fogFactor) * rate;
    current.headlightsRecommended = enabled && (t.headlightsRecommended || current.rainIntensity > 0.25 || current.fogFactor > 0.65);

    if (cityMaterials?.setWetFactor) {
      cityMaterials.setWetFactor(current.wetness);
    }

    const budget = getParticleBudget();
    const activeCount = Math.round(budget * current.rainIntensity);

    if (!enabled || activeCount <= 2 || !cameraPos) {
      rainMesh.visible = false;
      rainMesh.count = 0;
      return { ...current, mode: targetMode, enabled };
    }

    rainMesh.visible = true;
    rainMesh.count = activeCount;
    streakMat.opacity = 0.22 + current.rainIntensity * 0.22;

    const halfXZ = BOX_XZ * 0.5;
    const minY = Math.max(0.2, cameraPos.y - 6);
    const maxY = cameraPos.y + BOX_H - 6;

    for (let i = 0; i < activeCount; i++) {
      px[i] += windX * dt;
      pz[i] += windZ * dt;
      py[i] -= speed[i] * dt;

      if (py[i] < 0) py[i] += BOX_H;
      if (px[i] > halfXZ) px[i] -= BOX_XZ;
      if (px[i] < -halfXZ) px[i] += BOX_XZ;
      if (pz[i] > halfXZ) pz[i] -= BOX_XZ;
      if (pz[i] < -halfXZ) pz[i] += BOX_XZ;

      const wx = cameraPos.x + px[i];
      const wy = minY + (py[i] % (maxY - minY));
      const wz = cameraPos.z + pz[i];

      dummy.position.set(wx, wy, wz);
      dummy.rotation.set(0, 0, -0.11);
      dummy.updateMatrix();
      rainMesh.setMatrixAt(i, dummy.matrix);
    }
    rainMesh.instanceMatrix.needsUpdate = true;

    return { ...current, mode: targetMode, enabled };
  }

  function dispose() {
    scene.remove(rainMesh);
    streakGeo.dispose();
    streakMat.dispose();
  }

  return {
    setMode,
    getMode: () => targetMode,
    disable,
    isEnabled: () => enabled,
    setQualityMode,
    getState: () => ({ ...current, mode: targetMode, enabled }),
    update,
    dispose,
  };
}
