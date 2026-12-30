import { createVehicleAudio } from './VehicleAudio.js';
import { createTrafficAudio } from './TrafficAudio.js';
import { createEnvironmentAudio } from './EnvironmentAudio.js';
import { createMissionAudio } from './MissionAudio.js';

/**
 * Central AudioManager hub coordinating:
 * - VehicleAudio (engine, gears, tires, horn, indicators, collision, reset)
 * - TrafficAudio (spatial stereo-panned passing traffic)
 * - EnvironmentAudio (road & city ambience)
 * - MissionAudio (checkpoints, gates, parking, rewards, achievements)
 * - Music bus (for Stage 8B MusicManager)
 */
export function createAudioManager(settingsStore) {
  let ctx = null;
  let unlocked = false;

  let masterGain = null;
  let engineBus = null;
  let trafficBus = null;
  let envBus = null;
  let effectsBus = null;
  let hornBus = null;
  let musicBus = null;

  let vehicle = null;
  let traffic = null;
  let env = null;
  let mission = null;

  function unlock() {
    if (unlocked) {
      if (ctx && ctx.state === 'suspended') ctx.resume?.().catch(() => {});
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    try {
      ctx = new AudioCtx();
    } catch {
      return;
    }
    if (ctx.state === 'suspended') ctx.resume?.().catch(() => {});
    masterGain = ctx.createGain();
    engineBus = ctx.createGain();
    trafficBus = ctx.createGain();
    envBus = ctx.createGain();
    effectsBus = ctx.createGain();
    hornBus = ctx.createGain();
    musicBus = ctx.createGain();

    engineBus.connect(masterGain);
    trafficBus.connect(masterGain);
    envBus.connect(masterGain);
    effectsBus.connect(masterGain);
    hornBus.connect(masterGain);
    musicBus.connect(masterGain);
    masterGain.connect(ctx.destination);

    vehicle = createVehicleAudio(ctx, engineBus, effectsBus, hornBus);
    traffic = createTrafficAudio(ctx, trafficBus);
    env = createEnvironmentAudio(ctx, envBus);
    mission = createMissionAudio(ctx, effectsBus);

    document.addEventListener?.('visibilitychange', () => {
      if (!ctx) return;
      if (document.hidden && ctx.state === 'running') {
        ctx.suspend?.().catch(() => {});
      } else if (!document.hidden && ctx.state === 'suspended') {
        ctx.resume?.().catch(() => {});
      }
    });

    unlocked = true;
    applyVolumes();
    vehicle.playStartup();
  }

  // iOS Safari / mobile Chrome require AudioContext unlock inside a direct user gesture
  if (typeof window !== 'undefined') {
    const gestureUnlock = () => {
      unlock();
      if (ctx && ctx.state === 'running') {
        window.removeEventListener('touchstart', gestureUnlock);
        window.removeEventListener('pointerdown', gestureUnlock);
        window.removeEventListener('keydown', gestureUnlock);
      }
    };
    window.addEventListener('touchstart', gestureUnlock, { passive: true });
    window.addEventListener('pointerdown', gestureUnlock, { passive: true });
    window.addEventListener('keydown', gestureUnlock, { passive: true });
  }

  function applyVolumes() {
    if (!ctx || !masterGain) return;
    const a = settingsStore.get().audio;
    const t = ctx.currentTime;
    masterGain.gain.setTargetAtTime(a.muted ? 0 : a.master, t, 0.04);
    engineBus.gain.setTargetAtTime(a.engine ?? 0.65, t, 0.04);
    trafficBus.gain.setTargetAtTime(a.traffic ?? 0.45, t, 0.04);
    envBus.gain.setTargetAtTime(a.environment ?? 0.5, t, 0.04);
    effectsBus.gain.setTargetAtTime(a.effects ?? 0.8, t, 0.04);
    hornBus.gain.setTargetAtTime(a.horn ?? 0.75, t, 0.04);
    musicBus.gain.setTargetAtTime(a.music ?? 0.35, t, 0.04);
  }

  return {
    unlock,
    applyVolumes,
    getContext: () => ctx,
    getMusicBus: () => musicBus,
    updateEngine: (rpmNormalized, active, vehicleState, throttle = 0) => {
      if (!vehicle) return;
      vehicle.update(
        vehicleState || { rpmNormalized },
        throttle,
        active
      );
    },
    updateSpatial: (playerPos, playerAngle, speedKmh, trafficList, active, envOpts = undefined) => {
      traffic?.update(playerPos, playerAngle, trafficList, active);
      env?.update(speedKmh, active, envOpts);
    },
    playStartup: () => vehicle?.playStartup(),
    playShutdown: () => vehicle?.playShutdown(),
    setHorn: (active, vehicleId) => vehicle?.setHorn(active, vehicleId),
    setIndicator: (mode) => vehicle?.setIndicator(mode),
    playReset: () => vehicle?.playReset(),
    playCollision: () => vehicle?.playCollision(),
    playCountdown: (go) => mission?.playCountdown(go),
    playMissionStart: () => mission?.playMissionStart(),
    playCheckpoint: () => mission?.playCheckpoint(),
    playViolation: () => mission?.playViolation(),
    playDestinationApproaching: () => mission?.playDestinationApproaching(),
    playGateOpen: () => mission?.playGateOpen(),
    playGateClose: () => mission?.playGateClose(),
    playParkingSuccess: () => mission?.playParkingSuccess(),
    playParkingFail: () => mission?.playParkingFail(),
    playPropertyDiscovered: () => mission?.playPropertyDiscovered(),
    playMissionComplete: () => mission?.playMissionComplete(),
    playMissionFailed: () => mission?.playMissionFailed(),
    playAchievement: () => mission?.playAchievement(),
  };
}
