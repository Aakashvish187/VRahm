const STORAGE_KEY = 'va_control_settings';

/**
 * Desktop & Mobile Controls with:
 * - Keyboard: WASD/Arrows, Space Handbrake, Shift/Ctrl Manual Gears, C Cam, H Horn, R Reset, Q/E/B Indicators, Esc Pause
 * - Mobile Modes: 'buttons' | 'wheel' (Virtual Steering Wheel) | 'gyro' (DeviceOrientation with permission & calibration)
 */
export function createInputManager(callbacks = {}) {
  const keys = {};
  let settings = {
    steerSensitivity: 1.0,
    mobileMode: 'buttons', // 'buttons' | 'wheel' | 'gyro'
    gyroDeadZone: 3.5,
    gyroInvert: false,
  };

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

  function clearAllHolds() {
    for (const k in keys) keys[k] = 0;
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
      keys[k] = 1;
      btn.classList.add('active');
      if (k === 'horn') callbacks.onHorn?.(true);
    };
    const release = (e) => {
      if (e && e.cancelable) e.preventDefault();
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

  // Virtual Steering Wheel state (-1..+1)
  let wheelSteer = 0;
  const wheelEl = document.getElementById('virtual-wheel');
  if (wheelEl) {
    let dragging = false;
    let startX = 0;
    wheelEl.onpointerdown = (e) => {
      e.preventDefault();
      dragging = true;
      startX = e.clientX;
      wheelEl.setPointerCapture(e.pointerId);
    };
    wheelEl.onpointermove = (e) => {
      if (!dragging) return;
      const raw = (startX - e.clientX) / 55;
      wheelSteer = Math.abs(raw) < 0.08 ? 0 : Math.max(-1, Math.min(1, raw));
      wheelEl.style.transform = `rotate(${-wheelSteer * 110}deg)`;
    };
    const endDrag = () => {
      dragging = false;
      wheelSteer = 0;
      wheelEl.style.transform = 'rotate(0deg)';
    };
    wheelEl.onpointerup = endDrag;
    wheelEl.onpointercancel = endDrag;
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

  function setMobileMode(mode) {
    settings.mobileMode = mode;
    saveSettings();
    const btnsEl = document.getElementById('touch-steer-buttons');
    const wheelBox = document.getElementById('touch-wheel-box');
    if (btnsEl) btnsEl.hidden = mode !== 'buttons';
    if (wheelBox) wheelBox.hidden = mode !== 'wheel';
    if (mode !== 'gyro') disableGyro();
  }

  return {
    getState() {
      const keyTurn = (keys.l | 0) - (keys.r | 0);
      let turn = keyTurn;
      if (keyTurn === 0) {
        if (settings.mobileMode === 'wheel') turn = wheelSteer;
        else if (settings.mobileMode === 'gyro' && gyroEnabled) turn = gyroSteer;
      }
      return {
        go: (keys.u | 0) - (keys.d | 0),
        turn: turn * settings.steerSensitivity,
        handbrake: Boolean(keys.hb),
        horn: Boolean(keys.horn),
        clutch: Boolean(keys.clutch),
      };
    },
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
