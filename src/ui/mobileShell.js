/**
 * VRAHM Phase 22.2 — Immersive Mobile Driving Game Shell
 * Shares the ONE Three.js engine, physics, radioManager & propertyStore.
 */
export function createMobileShell({
  radioManager,
  onEnterCity,
  onExitToMenu,
  onRestartPosition,
  onOpenProperties,
  onOpenSearch,
  onOpenGarage,
  onOpenSettings,
  onOpenMapSheet,
  onSwitchCamera,
  onPauseGame,
  onResumeGame,
}) {
  const welcomeEl = document.getElementById('mob-welcome');
  const rotateEl = document.getElementById('mob-rotate-overlay');
  const topBarEl = document.getElementById('mob-top-bar');
  const speedoEl = document.getElementById('mob-speedo');
  const gpsPillEl = document.getElementById('mob-gps-pill');
  const touchControlsEl = document.getElementById('touch-controls');

  const musicDrawerEl = document.getElementById('mob-music-drawer');
  const pauseModalEl = document.getElementById('mob-pause-modal');

  const spdValEl = document.getElementById('mob-spd-val');
  const spdGearEl = document.getElementById('mob-spd-gear');
  const rpmFillEl = document.getElementById('mob-rpm-fill');
  const gpsTextEl = document.getElementById('mob-gps-text');

  // Music drawer elements
  const mTrackEl = document.getElementById('mob-mus-track');
  const mStatusEl = document.getElementById('mob-mus-status');
  const mPlayBtn = document.getElementById('mob-mus-play');
  const mPrevBtn = document.getElementById('mob-mus-prev');
  const mNextBtn = document.getElementById('mob-mus-next');
  const mMuteBtn = document.getElementById('mob-mus-mute');
  const mVolSlider = document.getElementById('mob-mus-vol');

  let isMobile = false;
  let inDrivingSession = false;

  function getViewport() {
    const vv = window.visualViewport;
    return {
      w: Math.round(vv ? vv.width : window.innerWidth),
      h: Math.round(vv ? vv.height : window.innerHeight),
    };
  }

  function detectDeviceClass() {
    const { w, h } = getViewport();
    const coarse = window.matchMedia?.('(pointer: coarse)').matches;
    // Mobile in BOTH portrait (390x844) AND landscape (844x390, 932x430)
    isMobile = w < 768 || (coarse && Math.min(w, h) < 768);
    const isTablet = !isMobile && w < 1024;
    document.body.classList.toggle('is-mobile', isMobile);
    document.body.classList.toggle('is-tablet', isTablet);
    refreshDrivingVisibility();
    return isMobile;
  }

  function refreshDrivingVisibility() {
    if (!isMobile) {
      if (rotateEl) rotateEl.hidden = true;
      return;
    }
    const { w, h } = getViewport();
    const isPortrait = h > w;

    if (!inDrivingSession) {
      if (welcomeEl) welcomeEl.hidden = false;
      if (rotateEl) rotateEl.hidden = true;
      if (topBarEl) topBarEl.hidden = true;
      if (speedoEl) speedoEl.hidden = true;
      if (gpsPillEl) gpsPillEl.hidden = true;
      if (touchControlsEl) touchControlsEl.hidden = true;
      return;
    }

    if (welcomeEl) welcomeEl.hidden = true;
    // Do not squeeze landscape driving HUD into portrait: show Rotate-to-Landscape overlay
    if (isPortrait) {
      if (rotateEl) rotateEl.hidden = false;
      if (topBarEl) topBarEl.hidden = true;
      if (speedoEl) speedoEl.hidden = true;
      if (gpsPillEl) gpsPillEl.hidden = true;
      if (touchControlsEl) touchControlsEl.hidden = true;
    } else {
      if (rotateEl) rotateEl.hidden = true;
      if (topBarEl) topBarEl.hidden = false;
      if (speedoEl) speedoEl.hidden = false;
      if (gpsPillEl) gpsPillEl.hidden = false;
      if (touchControlsEl) touchControlsEl.hidden = false;
    }
  }

  async function enterImmersiveDriving() {
    inDrivingSession = true;
    // Feature-detected fullscreen & orientation lock (never throws on iOS Safari)
    try {
      if (document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen().catch(() => {});
      }
    } catch {
      // iOS Safari may not support Fullscreen API on non-video elements
    }
    try {
      if (screen.orientation?.lock) {
        await screen.orientation.lock('landscape').catch(() => {});
      }
    } catch {
      // iOS Safari does not support screen.orientation.lock
    }
    onEnterCity?.();
    refreshDrivingVisibility();
  }

  function setDrivingMode(active) {
    inDrivingSession = active;
    refreshDrivingVisibility();
  }

  function updateHud({ speedKmh = 0, gear = 'N', rpmNorm = 0, gpsText = '' } = {}) {
    if (!isMobile || !inDrivingSession) return;
    if (spdValEl) spdValEl.textContent = String(Math.round(speedKmh));
    if (spdGearEl) spdGearEl.textContent = String(gear);
    if (rpmFillEl) rpmFillEl.style.width = `${Math.max(0, Math.min(100, rpmNorm * 100))}%`;
    if (gpsTextEl && gpsText) gpsTextEl.textContent = gpsText;
  }

  function syncMusicDrawer() {
    if (!radioManager) return;
    const st = radioManager.getState();
    if (mTrackEl) mTrackEl.textContent = st.track.title;
    if (mStatusEl) mStatusEl.textContent = `${st.audioStatus} • ${st.vehicleLabel}`;
    if (mPlayBtn) mPlayBtn.textContent = st.playing ? '❚❚ Pause' : '▶ Play';
    if (mMuteBtn) mMuteBtn.textContent = st.muted ? '🔇' : '🔊';
    if (mVolSlider && Number(mVolSlider.value) !== st.volume) mVolSlider.value = String(st.volume);
  }

  // Welcome screen actions
  document.getElementById('mob-wel-drive')?.addEventListener('click', enterImmersiveDriving);
  document.getElementById('mob-wel-explore')?.addEventListener('click', () => {
    inDrivingSession = true;
    onEnterCity?.();
    refreshDrivingVisibility();
    onOpenSearch?.();
  });
  document.getElementById('mob-wel-props')?.addEventListener('click', () => onOpenProperties?.());
  document.getElementById('mob-wel-garage')?.addEventListener('click', () => onOpenGarage?.());
  document.getElementById('mob-wel-radio')?.addEventListener('click', () => {
    syncMusicDrawer();
    if (musicDrawerEl) musicDrawerEl.hidden = false;
  });
  document.getElementById('mob-wel-settings')?.addEventListener('click', () => onOpenSettings?.());

  // Rotate overlay Back button
  document.getElementById('mob-rotate-back')?.addEventListener('click', () => {
    inDrivingSession = false;
    onExitToMenu?.();
    refreshDrivingVisibility();
  });

  // Top bar buttons
  const extraPanelEl = document.getElementById('mob-extra-controls');
  document.getElementById('mob-btn-props')?.addEventListener('click', () => onOpenProperties?.());
  document.getElementById('mob-btn-music')?.addEventListener('click', () => {
    syncMusicDrawer();
    if (musicDrawerEl) musicDrawerEl.hidden = false;
  });
  document.getElementById('mob-btn-map')?.addEventListener('click', () => onOpenMapSheet?.());
  document.getElementById('mob-btn-cam')?.addEventListener('click', () => onSwitchCamera?.());
  document.getElementById('mob-btn-controls')?.addEventListener('click', () => {
    if (extraPanelEl) extraPanelEl.hidden = !extraPanelEl.hidden;
  });
  document.getElementById('mob-btn-pause')?.addEventListener('click', () => {
    if (extraPanelEl) extraPanelEl.hidden = true;
    onPauseGame?.();
    if (pauseModalEl) pauseModalEl.hidden = false;
  });
  gpsPillEl?.addEventListener('click', () => onOpenMapSheet?.());

  // Expandable extra controls drawer
  document.getElementById('mob-ext-gdown')?.addEventListener('click', () => document.getElementById('touch-gear-down')?.click());
  document.getElementById('mob-ext-gup')?.addEventListener('click', () => document.getElementById('touch-gear-up')?.click());
  document.getElementById('mob-ext-trans')?.addEventListener('click', () => document.getElementById('hud-trans-mode')?.click());
  document.getElementById('mob-ext-exit')?.addEventListener('click', () => {
    if (extraPanelEl) extraPanelEl.hidden = true;
    document.getElementById('touch-exit-btn')?.click();
  });
  document.getElementById('mob-ext-wheel')?.addEventListener('click', () => {
    const btns = document.getElementById('touch-steer-buttons');
    const wheel = document.getElementById('touch-wheel-box');
    if (btns && wheel) {
      const showWheel = wheel.hidden;
      wheel.hidden = !showWheel;
      btns.style.display = showWheel ? 'none' : 'flex';
    }
  });

  // Music Drawer controls
  document.getElementById('mob-mus-close')?.addEventListener('click', () => {
    if (musicDrawerEl) musicDrawerEl.hidden = true;
  });
  mPlayBtn?.addEventListener('click', () => {
    radioManager?.togglePlay();
    syncMusicDrawer();
  });
  mPrevBtn?.addEventListener('click', () => {
    radioManager?.prev();
    syncMusicDrawer();
  });
  mNextBtn?.addEventListener('click', () => {
    radioManager?.next();
    syncMusicDrawer();
  });
  mMuteBtn?.addEventListener('click', () => {
    radioManager?.toggleMute();
    syncMusicDrawer();
  });
  mVolSlider?.addEventListener('input', () => {
    radioManager?.setVolume(mVolSlider.value);
    syncMusicDrawer();
  });

  // Mobile Pause & Menu actions
  document.getElementById('mp-resume')?.addEventListener('click', () => {
    if (pauseModalEl) pauseModalEl.hidden = true;
    onResumeGame?.();
  });
  document.getElementById('mp-props')?.addEventListener('click', () => {
    if (pauseModalEl) pauseModalEl.hidden = true;
    onOpenProperties?.();
  });
  document.getElementById('mp-music')?.addEventListener('click', () => {
    if (pauseModalEl) pauseModalEl.hidden = true;
    syncMusicDrawer();
    if (musicDrawerEl) musicDrawerEl.hidden = false;
  });
  document.getElementById('mp-controls')?.addEventListener('click', () => {
    if (pauseModalEl) pauseModalEl.hidden = true;
    onResumeGame?.();
    if (extraPanelEl) extraPanelEl.hidden = false;
  });
  document.getElementById('mp-restart')?.addEventListener('click', () => {
    if (pauseModalEl) pauseModalEl.hidden = true;
    onRestartPosition?.();
    onResumeGame?.();
  });
  document.getElementById('mp-cam')?.addEventListener('click', () => {
    if (pauseModalEl) pauseModalEl.hidden = true;
    onSwitchCamera?.();
    onResumeGame?.();
  });
  document.getElementById('mp-map')?.addEventListener('click', () => {
    if (pauseModalEl) pauseModalEl.hidden = true;
    onOpenMapSheet?.();
  });
  document.getElementById('mp-garage')?.addEventListener('click', () => {
    if (pauseModalEl) pauseModalEl.hidden = true;
    onOpenGarage?.();
  });
  document.getElementById('mp-settings')?.addEventListener('click', () => {
    if (pauseModalEl) pauseModalEl.hidden = true;
    onOpenSettings?.();
  });
  document.getElementById('mp-fullscreen')?.addEventListener('click', () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  });
  document.getElementById('mp-exit')?.addEventListener('click', () => {
    if (pauseModalEl) pauseModalEl.hidden = true;
    inDrivingSession = false;
    onExitToMenu?.();
    refreshDrivingVisibility();
  });

  detectDeviceClass();
  window.addEventListener('resize', detectDeviceClass);
  window.visualViewport?.addEventListener('resize', detectDeviceClass);
  window.addEventListener('orientationchange', () => setTimeout(detectDeviceClass, 140));

  return {
    isMobile: () => isMobile,
    setDrivingMode,
    updateHud,
    syncMusicDrawer,
  };
}
