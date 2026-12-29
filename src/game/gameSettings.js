const SETTINGS_KEY = 'va_game_settings_v1';

const DEFAULT_SETTINGS = {
  graphics: 'medium', // low | medium | high | ultra
  timeOfDay: 'afternoon', // morning | afternoon | evening | night | dynamic
  weather: 'clear', // clear | cloudy | fog | light_rain | heavy_rain | post_rain
  traffic: 'normal', // low | normal | heavy
  camera: 'chase', // chase | close | dashboard
  steerSensitivity: 1.0,
  difficulty: 'normal', // easy | normal | hard
  skipIntro: false,
  showTutorial: true,
  drivingAssist: true,
  postEffects: {
    ao: true,
    bloom: true,
    dof: true,
  },
  audio: {
    muted: false,
    master: 0.75,
    engine: 0.65,
    traffic: 0.45,
    environment: 0.5,
    music: 0.35,
    voice: 0.7,
    effects: 0.8,
    horn: 0.75,
  },
};

export function createGameSettings() {
  let settings = structuredClone(DEFAULT_SETTINGS);
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      settings = {
        ...DEFAULT_SETTINGS,
        ...parsed,
        postEffects: { ...DEFAULT_SETTINGS.postEffects, ...(parsed.postEffects || {}) },
        audio: { ...DEFAULT_SETTINGS.audio, ...(parsed.audio || {}) },
      };
    }
  } catch {
    // Ignore storage errors
  }

  function save() {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // Ignore storage errors
    }
  }

  return {
    get: () => settings,
    update(patch) {
      settings = { ...settings, ...patch };
      save();
      return settings;
    },
    updateAudio(patch) {
      settings.audio = { ...settings.audio, ...patch };
      save();
      return settings.audio;
    },
  };
}
