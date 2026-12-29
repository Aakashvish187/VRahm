/**
 * Vehicle-Specific YouTube Music & Gujarati Playlist Manager
 * Uses the official YouTube IFrame Player API (single persistent player instance).
 */

const STORAGE_KEY = 'va_music_state_v1';

export const SWIFT_THEME_TRACK = {
  videoId: '9rWZXnar-SM',
  title: 'Rona Farvana — Gaman Santhal (Swift Theme)',
  subtitle: 'Dedicated Swift Theme',
  mode: 'VEHICLE_THEME',
};

export const GUJARATI_PLAYLIST = [
  { videoId: 'V-GBalt5WBY', title: 'Mafiya — Gaman Santhal & Mahesh Vanzara', index: 0 },
  { videoId: 'n-TAsjRSgSg', title: 'Hapado — Gaman Santhal', index: 1 },
  { videoId: 'd_w3otea7ao', title: 'Manekchok Nu Moti — Jaymin Dabhoda & Gaman Santhal', index: 2 },
  { videoId: 'RYUsiaABGhU', title: 'VRAHM Custom Track (RYUsiaABGhU)', index: 3 },
];

export const VEHICLE_LABELS = {
  hatchback: 'Maruti Suzuki Swift',
  sedan: 'Honda City (2017)',
  suv: 'Compact SUV',
  defender: 'Land Rover Defender 110',
  sports: 'Lamborghini Aventador',
  auto: 'Ahmedabad CNG Auto',
  motorcycle: 'Commuter 125cc',
};

function readSavedState() {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function writeSavedState(state) {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore quota errors
  }
}

function formatTime(sec) {
  if (!Number.isFinite(sec) || sec <= 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

function loadYouTubeIframeApi() {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(new Error('No browser DOM'));
  }
  if (window.YT && typeof window.YT.Player === 'function') {
    return Promise.resolve(window.YT);
  }
  if (window.__vaYtApiPromise) return window.__vaYtApiPromise;

  window.__vaYtApiPromise = new Promise((resolve, reject) => {
    const prevReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (typeof prevReady === 'function') prevReady();
      resolve(window.YT);
    };
    const existing = document.querySelector('script[src*="youtube.com/iframe_api"]');
    if (!existing) {
      const tag = document.createElement('script');
      tag.src = 'https://www.youtube.com/iframe_api';
      tag.async = true;
      tag.onerror = () => reject(new Error('Failed to load YouTube IFrame API script.'));
      document.head.appendChild(tag);
    }
    setTimeout(() => {
      if (window.YT && typeof window.YT.Player === 'function') {
        resolve(window.YT);
      }
    }, 5000);
  });
  return window.__vaYtApiPromise;
}

export function extractYouTubeVideoId(raw = '') {
  const s = String(raw).trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(s)) return s;
  const match = s.match(/(?:v=|youtu\.be\/|embed\/|shorts\/)([A-Za-z0-9_-]{11})/);
  return match ? match[1] : null;
}

export function createRadioManager({ hostElementId = 'yt-player-host', onStatus, onChange } = {}) {
  const saved = readSavedState();

  let selectedVehicle = saved.selectedVehicle || 'hatchback';
  let mode = saved.mode || (selectedVehicle === 'hatchback' ? 'VEHICLE_THEME' : 'GUJARATI_PLAYLIST');
  let playlistIndex = Number.isInteger(saved.playlistIndex)
    ? Math.max(0, Math.min(GUJARATI_PLAYLIST.length - 1, saved.playlistIndex))
    : 0;
  let volume = Number.isFinite(Number(saved.volume)) ? Math.max(0, Math.min(100, Number(saved.volume))) : 80;
  if (volume === 0) volume = 80;
  let muted = Boolean(saved.muted);

  let playing = false;
  let audioStatus = muted ? 'MUTED' : 'PAUSED'; // PLAYING | PAUSED | LOADING | MUTED | UNAVAILABLE | ERROR
  let pausedByGame = false;
  let userInteracted = false;
  let player = null;
  let playerCreating = false;
  let playerReady = false;
  let loadedVideoId = null;
  let customVideoId = null;
  let pendingPlayOnReady = false;
  let errorMessage = '';
  let resolvedTitles = {};
  let currentSec = 0;
  let durationSec = 0;
  let progressTimer = null;
  let autoplayCheckTimer = null;

  function persist() {
    writeSavedState({
      selectedVehicle,
      mode,
      playlistIndex,
      volume,
      muted,
    });
  }

  function getActiveTrack() {
    if (customVideoId) {
      return {
        videoId: customVideoId,
        title: resolvedTitles[customVideoId] || `YouTube (${customVideoId})`,
        positionLabel: 'Custom',
        index: -1,
      };
    }
    if (mode === 'VEHICLE_THEME') {
      return {
        videoId: SWIFT_THEME_TRACK.videoId,
        title: resolvedTitles[SWIFT_THEME_TRACK.videoId] || SWIFT_THEME_TRACK.title,
        positionLabel: 'Swift Theme',
        index: -1,
      };
    }
    const tr = GUJARATI_PLAYLIST[playlistIndex] || GUJARATI_PLAYLIST[0];
    return {
      videoId: tr.videoId,
      title: resolvedTitles[tr.videoId] || tr.title,
      positionLabel: `Track ${playlistIndex + 1}/${GUJARATI_PLAYLIST.length}`,
      index: playlistIndex,
    };
  }

  function notify() {
    const state = getState();
    onStatus?.(state.statusText);
    onChange?.(state);
  }

  function startProgressPoll() {
    clearInterval(progressTimer);
    progressTimer = setInterval(() => {
      if (!player || !playerReady) return;
      try {
        currentSec = Number(player.getCurrentTime?.() || 0);
        durationSec = Number(player.getDuration?.() || 0);
        const data = player.getVideoData?.();
        if (data?.video_id && data?.title) {
          resolvedTitles[data.video_id] = data.title;
        }
        if (playing) notify();
      } catch {
        // Ignore transient iframe state reads
      }
    }, 600);
  }

  function stopProgressPoll() {
    clearInterval(progressTimer);
    progressTimer = null;
  }

  function scheduleAutoplayCheck() {
    clearTimeout(autoplayCheckTimer);
    autoplayCheckTimer = setTimeout(() => {
      if (!player || !playerReady) return;
      try {
        const ytState = player.getPlayerState?.();
        const YTState = window.YT?.PlayerState;
        if (YTState && ytState !== YTState.PLAYING && ytState !== YTState.BUFFERING) {
          playing = false;
          audioStatus = muted ? 'MUTED' : 'PAUSED';
          errorMessage = 'Click ▶ inside the YouTube video box if browser blocked audio.';
          notify();
        }
      } catch {
        // Ignore
      }
    }, 2200);
  }

  function applyAudioSettingsToPlayer() {
    if (!player || !playerReady) return;
    try {
      player.setVolume(volume);
      if (muted) player.mute();
      else player.unMute();
    } catch {
      // Ignore
    }
  }

  function ensurePlayer(autoplay = false) {
    if (typeof document === 'undefined') return;
    const host = document.getElementById(hostElementId);
    if (!host) return;
    if (player || playerCreating) return;

    playerCreating = true;
    const track = getActiveTrack();
    loadedVideoId = track.videoId;
    pendingPlayOnReady = autoplay;

    const playerVars = {
      autoplay: autoplay ? 1 : 0,
      controls: 1,
      enablejsapi: 1,
      modestbranding: 1,
      rel: 0,
      playsinline: 1,
    };
    if (typeof window !== 'undefined' && window.location?.origin?.startsWith('http')) {
      playerVars.origin = window.location.origin;
    }

    loadYouTubeIframeApi()
      .then((YT) => {
        if (player) {
          playerCreating = false;
          return;
        }
        player = new YT.Player(hostElementId, {
          width: '100%',
          height: '124',
          videoId: track.videoId,
          playerVars,
          events: {
            onReady: () => {
              playerCreating = false;
              playerReady = true;
              applyAudioSettingsToPlayer();
              try {
                const latest = getActiveTrack();
                if (latest.videoId !== loadedVideoId) {
                  loadedVideoId = latest.videoId;
                  if (pendingPlayOnReady) {
                    audioStatus = 'LOADING';
                    player.loadVideoById(latest.videoId);
                    scheduleAutoplayCheck();
                  } else {
                    player.cueVideoById(latest.videoId);
                  }
                } else if (pendingPlayOnReady) {
                  audioStatus = 'LOADING';
                  player.playVideo();
                  scheduleAutoplayCheck();
                }
              } catch {
                audioStatus = 'ERROR';
              }
              pendingPlayOnReady = false;
              notify();
            },
            onStateChange: (ev) => {
              const YTState = window.YT?.PlayerState;
              if (!YTState) return;
              if (ev.data === YTState.BUFFERING) {
                audioStatus = 'LOADING';
                notify();
              } else if (ev.data === YTState.PLAYING) {
                clearTimeout(autoplayCheckTimer);
                applyAudioSettingsToPlayer();
                playing = true;
                errorMessage = '';
                audioStatus = muted ? 'MUTED' : 'PLAYING';
                try {
                  const data = player.getVideoData?.();
                  if (data?.video_id && data?.title) {
                    resolvedTitles[data.video_id] = data.title;
                  }
                } catch {
                  // Ignore
                }
                startProgressPoll();
                notify();
              } else if (ev.data === YTState.PAUSED || ev.data === YTState.CUED) {
                playing = false;
                audioStatus = muted ? 'MUTED' : 'PAUSED';
                stopProgressPoll();
                notify();
              } else if (ev.data === YTState.ENDED) {
                playing = false;
                stopProgressPoll();
                if (mode === 'GUJARATI_PLAYLIST' && !customVideoId) {
                  next(true);
                } else {
                  audioStatus = 'PAUSED';
                  notify();
                }
              }
            },
            onError: (ev) => {
              clearTimeout(autoplayCheckTimer);
              playing = false;
              stopProgressPoll();
              const code = ev?.data;
              if (code === 101 || code === 150) {
                audioStatus = 'UNAVAILABLE';
                errorMessage = `Embed blocked by owner (Error ${code}). Open on YouTube below.`;
              } else if (code === 100) {
                audioStatus = 'UNAVAILABLE';
                errorMessage = 'Video unavailable or private (Error 100).';
              } else {
                audioStatus = 'ERROR';
                errorMessage = `YouTube error (${code || 'unknown'}).`;
              }
              notify();
            },
          },
        });
      })
      .catch((err) => {
        playerCreating = false;
        audioStatus = 'ERROR';
        errorMessage = err?.message || 'YouTube IFrame API failed to load.';
        notify();
      });
  }

  function syncTrackToPlayer({ autoPlay = false } = {}) {
    const track = getActiveTrack();
    if (track.videoId === loadedVideoId && !autoPlay) {
      notify();
      return;
    }
    loadedVideoId = track.videoId;
    errorMessage = '';
    currentSec = 0;
    durationSec = 0;

    if (!player || !playerReady) {
      if (autoPlay && userInteracted) {
        audioStatus = 'LOADING';
        pendingPlayOnReady = true;
        ensurePlayer(true);
      }
      notify();
      return;
    }
    try {
      applyAudioSettingsToPlayer();
      if (autoPlay && userInteracted) {
        audioStatus = 'LOADING';
        player.loadVideoById(track.videoId);
        scheduleAutoplayCheck();
      } else {
        audioStatus = muted ? 'MUTED' : 'PAUSED';
        player.cueVideoById(track.videoId);
      }
    } catch {
      audioStatus = 'ERROR';
    }
    notify();
  }

  function setVehicle(vehicleId, { isInitial = false } = {}) {
    const nextVeh = vehicleId || 'hatchback';
    const changed = nextVeh !== selectedVehicle;
    selectedVehicle = nextVeh;
    customVideoId = null;

    if (changed || isInitial) {
      mode = nextVeh === 'hatchback' ? 'VEHICLE_THEME' : 'GUJARATI_PLAYLIST';
    }
    persist();

    if (isInitial) {
      // Pre-load iframe API cleanly without auto-playing before user interaction
      ensurePlayer(false);
      notify();
      return;
    }

    if (changed) {
      syncTrackToPlayer({ autoPlay: playing && userInteracted });
    } else {
      notify();
    }
  }

  function setMode(nextMode) {
    if (nextMode !== 'VEHICLE_THEME' && nextMode !== 'GUJARATI_PLAYLIST') return;
    customVideoId = null;
    if (mode === nextMode) return;
    mode = nextMode;
    persist();
    syncTrackToPlayer({ autoPlay: playing && userInteracted });
  }

  function play() {
    userInteracted = true;
    pausedByGame = false;
    errorMessage = '';
    audioStatus = 'LOADING';

    if (!player) {
      pendingPlayOnReady = true;
      ensurePlayer(true);
      notify();
      return false;
    }
    if (!playerReady) {
      pendingPlayOnReady = true;
      notify();
      return false;
    }
    try {
      applyAudioSettingsToPlayer();
      const track = getActiveTrack();
      if (track.videoId !== loadedVideoId) {
        loadedVideoId = track.videoId;
        player.loadVideoById(track.videoId);
      } else {
        player.playVideo();
      }
      scheduleAutoplayCheck();
    } catch {
      audioStatus = 'ERROR';
      errorMessage = 'Press ▶ inside the YouTube video player to start audio.';
    }
    notify();
    return playing;
  }

  function pause() {
    clearTimeout(autoplayCheckTimer);
    playing = false;
    audioStatus = muted ? 'MUTED' : 'PAUSED';
    if (player && playerReady) {
      try {
        player.pauseVideo();
      } catch {
        // Ignore
      }
    }
    stopProgressPoll();
    notify();
  }

  function togglePlay() {
    userInteracted = true;
    if (playing) {
      pause();
    } else {
      play();
    }
    return playing;
  }

  function next(forceAutoPlay = false) {
    userInteracted = true;
    customVideoId = null;
    if (mode !== 'GUJARATI_PLAYLIST') {
      mode = 'GUJARATI_PLAYLIST';
    } else {
      playlistIndex = (playlistIndex + 1) % GUJARATI_PLAYLIST.length;
    }
    persist();
    syncTrackToPlayer({ autoPlay: playing || forceAutoPlay });
    return getActiveTrack();
  }

  function prev() {
    userInteracted = true;
    customVideoId = null;
    if (mode !== 'GUJARATI_PLAYLIST') {
      mode = 'GUJARATI_PLAYLIST';
    } else {
      playlistIndex = (playlistIndex - 1 + GUJARATI_PLAYLIST.length) % GUJARATI_PLAYLIST.length;
    }
    persist();
    syncTrackToPlayer({ autoPlay: playing });
    return getActiveTrack();
  }

  function selectTrack(idx) {
    userInteracted = true;
    customVideoId = null;
    mode = 'GUJARATI_PLAYLIST';
    playlistIndex = Math.max(0, Math.min(GUJARATI_PLAYLIST.length - 1, Number(idx) || 0));
    persist();
    syncTrackToPlayer({ autoPlay: true });
    notify();
  }

  function selectSwiftTheme() {
    userInteracted = true;
    customVideoId = null;
    mode = 'VEHICLE_THEME';
    persist();
    syncTrackToPlayer({ autoPlay: true });
    notify();
  }

  function setVolume(val) {
    volume = Math.max(0, Math.min(100, Math.round(Number(val) || 0)));
    if (volume > 0 && muted) muted = false;
    if (volume === 0) muted = true;
    persist();
    applyAudioSettingsToPlayer();
    if (!playing) {
      audioStatus = muted ? 'MUTED' : 'PAUSED';
    } else {
      audioStatus = muted ? 'MUTED' : 'PLAYING';
    }
    notify();
  }

  function toggleMute() {
    muted = !muted;
    persist();
    applyAudioSettingsToPlayer();
    if (playing) {
      audioStatus = muted ? 'MUTED' : 'PLAYING';
    } else {
      audioStatus = muted ? 'MUTED' : 'PAUSED';
    }
    notify();
    return muted;
  }

  function loadCustomVideo(urlOrId) {
    const vid = extractYouTubeVideoId(urlOrId);
    if (!vid) {
      audioStatus = 'ERROR';
      errorMessage = 'Please enter a valid YouTube URL or 11-character Video ID.';
      notify();
      return { ok: false, message: errorMessage };
    }
    userInteracted = true;
    customVideoId = vid;
    errorMessage = '';
    loadedVideoId = vid;
    audioStatus = 'LOADING';
    if (!player) {
      pendingPlayOnReady = true;
      ensurePlayer(true);
    } else if (playerReady) {
      try {
        applyAudioSettingsToPlayer();
        player.loadVideoById(vid);
        scheduleAutoplayCheck();
      } catch {
        audioStatus = 'ERROR';
      }
    }
    notify();
    return { ok: true, videoId: vid };
  }

  function pauseForGame() {
    if (playing) {
      pausedByGame = true;
      pause();
    }
  }

  function resumeFromGame() {
    if (pausedByGame) {
      pausedByGame = false;
      play();
    }
  }

  function getState() {
    const track = getActiveTrack();
    const vehicleLabel = VEHICLE_LABELS[selectedVehicle] || selectedVehicle;
    const timeStr = durationSec > 0 ? `${formatTime(currentSec)} / ${formatTime(durationSec)}` : track.positionLabel;
    const watchUrl = `https://www.youtube.com/watch?v=${track.videoId}`;
    const statusText = errorMessage
      ? errorMessage
      : audioStatus === 'PLAYING'
        ? `Playing: ${track.title}`
        : audioStatus === 'LOADING'
          ? `Loading: ${track.title}...`
          : audioStatus === 'MUTED'
            ? `Muted: ${track.title}`
            : `Paused: ${track.title} (Press ▶)`;
    return {
      selectedVehicle,
      vehicleLabel,
      mode,
      playlistIndex,
      track,
      volume,
      muted,
      playing,
      audioStatus,
      watchUrl,
      errorMessage,
      timeStr,
      statusText,
      playlist: GUJARATI_PLAYLIST,
      swiftTheme: SWIFT_THEME_TRACK,
    };
  }

  const stations = [
    { id: 'swift_theme', category: 'Vehicle Theme', name: SWIFT_THEME_TRACK.title, videoId: SWIFT_THEME_TRACK.videoId },
    ...GUJARATI_PLAYLIST.map((t, i) => ({
      id: `guj_${i}`,
      category: 'Gujarati Playlist',
      name: t.title,
      videoId: t.videoId,
      index: i,
    })),
  ];

  return {
    stations,
    ensurePlayer,
    setVehicle,
    setMode,
    play,
    pause,
    togglePlay,
    next,
    prev,
    selectTrack,
    selectSwiftTheme,
    setVolume,
    toggleMute,
    loadCustomVideo,
    pauseForGame,
    resumeFromGame,
    getState,
    selectStation(id) {
      if (id === 'swift_theme') return selectSwiftTheme();
      const idx = Number(String(id).replace('guj_', ''));
      if (Number.isInteger(idx)) return selectTrack(idx);
    },
    nextStation: () => next(playing),
    prevStation: () => prev(),
  };
}
