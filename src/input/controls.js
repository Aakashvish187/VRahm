const STORAGE_KEY = 'va_control_settings';

/**
 * Desktop & Mobile Controls with:
 * - Keyboard: WASD/Arrows, Space Handbrake, Shift/Ctrl Manual Gears, C Cam, H Horn, R Reset, Q/E/B Indicators, Esc Pause
 * - Mobile Modes: 'buttons' | 'wheel' (Virtual Steering Wheel) | 'gyro' (DeviceOrientation with permission & calibration)
 */
export function createInputManager(callbacks = {}) {
  const keys = {};
  let settings = {
    steerSensitivity: 1.0, // 0.7 Low | 1.0 Medium | 1.3 High
    mobileMode: 'wheel', // 'wheel' (Realistic Cockpit) | 'buttons' (Easy Button Controls) | 'gyro'
    wheelReturnSpeed: 0.84, // 0.90 Low | 0.84 Medium | 0.75 High
    buttonSize: 'medium', // 'small' | 'medium' | 'large'
    controlOpacity: 0.92, // 0.45..1.0
    handedness: 'right', // 'right' | 'left'
    handbrakeMode: 'hold', // 'hold' | 'toggle'
    steeringAssist: true,
    vibration: true,
    gyroDeadZone: 3.5,
    gyroInvert: false,
  };

  function triggerHaptic(ms = 12) {
    if (!settings.vibration) return;
    try {
      navigator.vibrate?.(ms);
    } catch {
      // Ignore unsupported
    }
  }

  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    settings = { ...settings, ...saved };
  } catch {
    // Ignore storage errors
  }

  function saveSettings() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // Ignore
    }
  }

  const holdMap = {
    arrowup: 'u',
    w: 'u',
    arrowdown: 'd',
    s: 'd',
    arrowleft: 'l',
    a: 'l',
    arrowright: 'r',
    d: 'r',
    ' ': 'hb',
    h: 'horn',
    x: 'clutch',
  };

  window.addEventListener('keydown', (ev) => {
    const raw = ev.key.toLowerCase();
    if (raw === 'escape') {
      callbacks.onPause?.();
      ev.preventDefault();
      return;
    }
    if (ev.repeat) return;

    if (raw === 'c') return callbacks.onCamera?.();
    if (raw === 'r') return callbacks.onReset?.();
    if (raw === 'q') return callbacks.onIndicator?.('left');
    if (raw === 'e') return callbacks.onIndicator?.('right');
    if (raw === 'b') return callbacks.onIndicator?.('hazard');
    if (raw === 'l') return callbacks.onHeadlights?.();
    if (raw === 'shift') return callbacks.onGearUp?.();
    if (raw === 'control') return callbacks.onGearDown?.();
    if (raw === 't') return callbacks.onToggleTransmission?.();
    if (raw === 'z') return callbacks.onToggleDrift?.();
    if (raw === 'f') return callbacks.onToggleVehicle?.();
    if (raw === 'h') callbacks.onHorn?.(true);

    const mapped = holdMap[raw];
    if (mapped) {
      keys[mapped] = 1;
      ev.preventDefault();
    }
  });

  window.addEventListener('keyup', (ev) => {
    const raw = ev.key.toLowerCase();
    if (raw === 'h') callbacks.onHorn?.(false);
    const mapped = holdMap[raw];
    if (mapped) {
      keys[mapped] = 0;
      ev.preventDefault();
    }
  });

  let handbrakeToggle = false;
  function clearAllHolds() {
    for (const k in keys) keys[k] = 0;
    wheelDragging = false;
    document.querySelectorAll('[data-k].active').forEach((b) => b.classList.remove('active'));
    callbacks.onHorn?.(false);
  }

  window.addEventListener('blur', clearAllHolds);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) clearAllHolds();
  });

  // Bind multi-touch & pointer hold buttons (iOS Safari safe: prevents stuck steering/gas)
  document.querySelectorAll('[data-k]').forEach((btn) => {
    const k = btn.dataset.k;
    const press = (e) => {
      if (e.cancelable) e.preventDefault();
      if (k === 'hb' && settings.handbrakeMode === 'toggle') {
        handbrakeToggle = !handbrakeToggle;
        btn.classList.toggle('active', handbrakeToggle);
        triggerHaptic(16);
        return;
      }
      keys[k] = 1;
      btn.classList.add('active');
      triggerHaptic(10);
      if (k === 'horn') callbacks.onHorn?.(true);
    };
    const release = (e) => {
      if (e && e.cancelable) e.preventDefault();
      if (k === 'hb' && settings.handbrakeMode === 'toggle') return;
      keys[k] = 0;
      btn.classList.remove('active');
      if (k === 'horn') callbacks.onHorn?.(false);
    };
    btn.addEventListener('touchstart', press, { passive: false });
    btn.addEventListener('touchend', release, { passive: false });
    btn.addEventListener('touchcancel', release, { passive: false });
    btn.onpointerdown = (e) => {
      if (e.pointerType === 'touch') return;
      press(e);
    };
    btn.onpointerup = (e) => {
      if (e.pointerType === 'touch') return;
      release(e);
    };
    btn.onpointerleave = (e) => {
      if (e.pointerType === 'touch') return;
      release(e);
    };
    btn.onpointercancel = release;
  });

  // Realistic 350-degree (-175° to +175°) Virtual Steering Wheel with smooth exponential response
  let wheelSteer = 0;
  let smoothedWheelSteer = 0;
  let wheelAngleDeg = 0;
  let wheelDragging = false;
  const wheelEl = document.getElementById('virtual-wheel');
  const hornHubBtn = document.getElementById('wheel-horn-btn');
  if (hornHubBtn) {
    // Prevent horn presses from rotating the steering wheel
    hornHubBtn.addEventListener('touchstart', (e) => e.stopPropagation(), { passive: false });
    hornHubBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
  }
  if (wheelEl) {
    let lastPtrAngle = 0;
    let lastClientX = 0;
    let activeTouchId = null;
    let activePointerId = null;
    const MAX_LOCK_DEG = 175; // 350° total lock-to-lock

    const getSample = (clientX, clientY) => {
      const rect = wheelEl.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const dx = clientX - cx;
      const dy = clientY - cy;
      return {
        dist: Math.hypot(dx, dy),
        angle: Math.atan2(dy, dx) * (180 / Math.PI),
        clientX,
      };
    };

    const applyMove = (clientX, clientY) => {
      const s = getSample(clientX, clientY);
      let delta = 0;
      if (s.dist >= 22) {
        delta = s.angle - lastPtrAngle;
        if (delta > 180) delta -= 360;
        if (delta < -180) delta += 360;
        // Clamp per-frame jump so crossing near center never flips 180 deg
        delta = Math.max(-28, Math.min(28, delta));
      } else {
        delta = (clientX - lastClientX) * 1.8;
      }
      lastPtrAngle = s.angle;
      lastClientX = clientX;
      wheelAngleDeg = Math.max(-MAX_LOCK_DEG, Math.min(MAX_LOCK_DEG, wheelAngleDeg + delta));
      const norm = -wheelAngleDeg / MAX_LOCK_DEG; // +1 left, -1 right
      wheelSteer = Math.abs(norm) < 0.03 ? 0 : Math.max(-1, Math.min(1, norm));
      wheelEl.style.transform = `rotate(${wheelAngleDeg.toFixed(1)}deg)`;
    };

    wheelEl.addEventListener('touchstart', (e) => {
      if (e.cancelable) e.preventDefault();
      const t = e.changedTouches[0];
      if (!t) return;
      activeTouchId = t.identifier;
      wheelDragging = true;
      const s = getSample(t.clientX, t.clientY);
      lastPtrAngle = s.angle;
      lastClientX = t.clientX;
    }, { passive: false });

    wheelEl.addEventListener('touchmove', (e) => {
      if (!wheelDragging) return;
      if (e.cancelable) e.preventDefault();
      for (const t of e.changedTouches) {
        if (t.identifier === activeTouchId) {
          applyMove(t.clientX, t.clientY);
          break;
        }
      }
    }, { passive: false });

    const endTouch = (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === activeTouchId) {
          wheelDragging = false;
          activeTouchId = null;
          break;
        }
      }
    };
    wheelEl.addEventListener('touchend', endTouch, { passive: false });
    wheelEl.addEventListener('touchcancel', endTouch, { passive: false });

    wheelEl.onpointerdown = (e) => {
      if (e.pointerType === 'touch') return;
      e.preventDefault();
      activePointerId = e.pointerId;
      wheelDragging = true;
      const s = getSample(e.clientX, e.clientY);
      lastPtrAngle = s.angle;
      lastClientX = e.clientX;
      try { wheelEl.setPointerCapture(e.pointerId); } catch {}
    };
    wheelEl.onpointermove = (e) => {
      if (e.pointerType === 'touch') return;
      if (!wheelDragging || (activePointerId !== null && e.pointerId !== activePointerId)) return;
      applyMove(e.clientX, e.clientY);
    };
    const endDrag = (e) => {
      if (e?.pointerType === 'touch') return;
      if (activePointerId !== null && e?.pointerId !== undefined && e.pointerId !== activePointerId) return;
      wheelDragging = false;
      activePointerId = null;
    };
    wheelEl.onpointerup = endDrag;
    wheelEl.onpointercancel = endDrag;

    // Smooth configurable spring-back steering return loop when released
    const tickWheelReturn = () => {
      if (!wheelDragging && Math.abs(wheelAngleDeg) > 0.4) {
        const decay = Math.max(0.7, Math.min(0.95, settings.wheelReturnSpeed || 0.84));
        wheelAngleDeg *= decay;
        if (Math.abs(wheelAngleDeg) < 0.7) wheelAngleDeg = 0;
        const norm = -wheelAngleDeg / MAX_LOCK_DEG;
        wheelSteer = Math.abs(norm) < 0.04 ? 0 : Math.max(-1, Math.min(1, norm));
        wheelEl.style.transform = `rotate(${wheelAngleDeg.toFixed(1)}deg)`;
      }
      requestAnimationFrame(tickWheelReturn);
    };
    requestAnimationFrame(tickWheelReturn);
  }

  // Gyroscope state
  let gyroEnabled = false;
  let gyroZeroGamma = 0;
  let gyroRawGamma = 0;
  let gyroSteer = 0;

  function onDeviceOrientation(ev) {
    if (!gyroEnabled || typeof ev.gamma !== 'number') return;
    gyroRawGamma = ev.gamma;
    const diff = gyroRawGamma - gyroZeroGamma;
    const abs = Math.abs(diff);
    if (abs < settings.gyroDeadZone) {
      gyroSteer = 0;
    } else {
      const norm = Math.max(-1, Math.min(1, -diff / 28));
      gyroSteer = settings.gyroInvert ? -norm : norm;
    }
  }

  async function enableGyro() {
    if (typeof window === 'undefined' || !('DeviceOrientationEvent' in window)) {
      return { ok: false, reason: 'Gyroscope not supported on this device/browser.' };
    }
    try {
      if (typeof window.DeviceOrientationEvent.requestPermission === 'function') {
        const res = await window.DeviceOrientationEvent.requestPermission();
        if (res !== 'granted') {
          return { ok: false, reason: 'Orientation permission denied. Using touch buttons.' };
        }
      }
      gyroEnabled = true;
      window.addEventListener('deviceorientation', onDeviceOrientation);
      calibrateGyro();
      return { ok: true };
    } catch (err) {
      return { ok: false, reason: `Gyro error: ${err.message}` };
    }
  }

  function disableGyro() {
    gyroEnabled = false;
    gyroSteer = 0;
    window.removeEventListener('deviceorientation', onDeviceOrientation);
  }

  function calibrateGyro() {
    gyroZeroGamma = gyroRawGamma;
  }

  function applyControlLayout() {
    const tc = document.getElementById('touch-controls');
    const btnsEl = document.getElementById('touch-steer-buttons');
    const wheelBox = document.getElementById('touch-wheel-box');
    const mode = settings.mobileMode;
    if (btnsEl) btnsEl.hidden = mode !== 'buttons';
    if (wheelBox) wheelBox.hidden = mode !== 'wheel';
    if (tc) {
      tc.classList.toggle('ctrl-easy', mode === 'buttons');
      tc.classList.toggle('ctrl-cockpit', mode !== 'buttons');
      tc.classList.toggle('ctrl-lefthand', settings.handedness === 'left');
      tc.classList.remove('ctrl-size-small', 'ctrl-size-medium', 'ctrl-size-large');
      tc.classList.add(`ctrl-size-${settings.buttonSize || 'medium'}`);
      tc.style.setProperty('--ctrl-opacity', String(settings.controlOpacity ?? 0.92));
    }
  }

  function setMobileMode(mode) {
    clearAllHolds();
    settings.mobileMode = mode;
    saveSettings();
    applyControlLayout();
    if (mode !== 'gyro') disableGyro();
  }

  function updateControlSettings(patch = {}) {
    settings = { ...settings, ...patch };
    if (patch.handbrakeMode === 'hold') handbrakeToggle = false;
    saveSettings();
    applyControlLayout();
  }

  applyControlLayout();

  return {
    getState() {
      const keyTurn = (keys.l | 0) - (keys.r | 0);
      let turn = keyTurn;
      if (keyTurn === 0) {
        if (settings.mobileMode === 'wheel') {
          const curved = Math.sign(wheelSteer) * Math.pow(Math.abs(wheelSteer), 1.25);
          smoothedWheelSteer += (curved - smoothedWheelSteer) * 0.55;
          if (!wheelDragging && Math.abs(smoothedWheelSteer) < 0.01) smoothedWheelSteer = 0;
          turn = smoothedWheelSteer;
        } else if (settings.mobileMode === 'gyro' && gyroEnabled) {
          turn = gyroSteer;
        }
      }
      return {
        go: (keys.u | 0) - (keys.d | 0),
        turn: turn * settings.steerSensitivity,
        handbrake: Boolean(keys.hb) || handbrakeToggle,
        handbrakeToggled: handbrakeToggle,
        horn: Boolean(keys.horn),
        clutch: Boolean(keys.clutch),
        wheelAngleDeg,
      };
    },
    toggleHandbrake() {
      handbrakeToggle = !handbrakeToggle;
      return handbrakeToggle;
    },
    setHandbrakeToggle(val) {
      handbrakeToggle = Boolean(val);
    },
    setWheelReturnSpeed(val) {
      settings.wheelReturnSpeed = Math.max(0.7, Math.min(0.95, Number(val) || 0.84));
      saveSettings();
    },
    getControlSettings: () => ({ ...settings }),
    updateControlSettings,
    applyControlLayout,
    getSensitivity: () => settings.steerSensitivity,
    setSensitivity(val) {
      settings.steerSensitivity = Math.max(0.5, Math.min(1.5, val));
      saveSettings();
    },
    getMobileMode: () => settings.mobileMode,
    setMobileMode,
    enableGyro,
    calibrateGyro,
  };
}
