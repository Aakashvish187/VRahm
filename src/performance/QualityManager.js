const PRESETS = {
  low: {
    maxDpr: 1.0,
    shadows: false,
    chunkRadius: 750,
    label: 'Low (Battery / Mobile)',
  },
  medium: {
    maxDpr: 1.25,
    shadows: true,
    chunkRadius: 950,
    label: 'Medium (PS3 Balanced 60fps)',
  },
  high: {
    maxDpr: 1.5,
    shadows: true,
    chunkRadius: 1500,
    label: 'High (Desktop)',
  },
  ultra: {
    maxDpr: 2.0,
    shadows: true,
    chunkRadius: 2000,
    label: 'Ultra',
  },
};

export function createQualityManager({ renderer, sunLight }) {
  let current = PRESETS.medium;

  function apply(presetName) {
    const cfg = PRESETS[presetName] || PRESETS.medium;
    current = cfg;
    if (renderer) {
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, cfg.maxDpr));
      renderer.shadowMap.enabled = cfg.shadows;
    }
    if (sunLight) {
      sunLight.castShadow = cfg.shadows;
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

  return {
    apply,
    detectRecommended,
    getChunkRadius: () => current.chunkRadius,
  };
}
