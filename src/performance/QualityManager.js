const PRESETS = {
  mobile: {
    name: 'mobile',
    maxDpr: 1.5,
    shadows: false,
    shadowMapSize: 0,
    envMapMode: 'off',
    chunkRadius: 750,
    label: 'Mobile (Capped DPR 1.5)',
  },
  low: {
    name: 'low',
    maxDpr: 1.0,
    shadows: false,
    shadowMapSize: 0,
    envMapMode: 'off',
    chunkRadius: 750,
    label: 'Low (Battery / Mobile)',
  },
  balanced: {
    name: 'balanced',
    maxDpr: 1.25,
    shadows: true,
    shadowMapSize: 1024,
    envMapMode: 'low',
    chunkRadius: 950,
    label: 'Balanced (PS3 60fps)',
  },
  medium: {
    name: 'medium',
    maxDpr: 1.25,
    shadows: true,
    shadowMapSize: 1024,
    envMapMode: 'low',
    chunkRadius: 950,
    label: 'Balanced (PS3 60fps)',
  },
  high: {
    name: 'high',
    maxDpr: 1.5,
    shadows: true,
    shadowMapSize: 2048,
    envMapMode: 'high',
    chunkRadius: 1500,
    label: 'High (Desktop)',
  },
  ultra: {
    name: 'ultra',
    maxDpr: 2.0,
    shadows: true,
    shadowMapSize: 2048,
    envMapMode: 'high',
    chunkRadius: 2000,
    label: 'Ultra',
  },
};

export function createQualityManager({ renderer, sunLight, environmentLighting = null }) {
  let current = PRESETS.medium;
  let manualLock = false;
  let accumTime = 0;
  let accumFrames = 0;
  let autoStepDowns = 0;

  function apply(presetName, isManual = false) {
    if (isManual) manualLock = true;
    const cfg = PRESETS[presetName] || PRESETS.medium;
    current = cfg;
    if (renderer) {
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, cfg.maxDpr));
      renderer.shadowMap.enabled = cfg.shadows;
    }
    if (sunLight) {
      sunLight.castShadow = cfg.shadows;
      if (cfg.shadows && cfg.shadowMapSize > 0 && sunLight.shadow.mapSize.width !== cfg.shadowMapSize) {
        sunLight.shadow.mapSize.set(cfg.shadowMapSize, cfg.shadowMapSize);
        if (sunLight.shadow.map) {
          sunLight.shadow.map.dispose();
          sunLight.shadow.map = null;
        }
      }
    }
    if (environmentLighting) {
      environmentLighting.setQualityMode(cfg.envMapMode);
    }
    return cfg;
  }

  function detectRecommended() {
    const mem = navigator.deviceMemory || 4;
    const isSmall = window.innerWidth < 768;
    if (mem <= 2) return 'low';
    if (isSmall || mem <= 4) return 'medium';
    return 'high';
  }

  function recordFrame(dt, onAutoDowngrade = null) {
    if (manualLock || autoStepDowns >= 2 || current.name === 'low' || current.name === 'mobile') return;
    accumTime += dt;
    accumFrames++;
    if (accumTime >= 3.5) {
      const fps = accumFrames / accumTime;
      accumTime = 0;
      accumFrames = 0;
      if (fps < 22) {
        const order = ['ultra', 'high', 'medium', 'low'];
        const idx = order.indexOf(current.name);
        if (idx >= 0 && idx < order.length - 1) {
          autoStepDowns++;
          const next = order[idx + 1];
          apply(next, false);
          onAutoDowngrade?.(next, Math.round(fps));
        }
      }
    }
  }

  return {
    apply,
    recordFrame,
    detectRecommended,
    getChunkRadius: () => current.chunkRadius,
    getEnvMapMode: () => current.envMapMode,
    getPresetName: () => current.name,
    getEffectsEnabled: () => current.name !== 'low' && current.name !== 'mobile',
    getAoEnabled: () => current.name !== 'low' && current.name !== 'mobile',
  };
}
