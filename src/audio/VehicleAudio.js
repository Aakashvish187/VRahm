/**
 * Procedural player vehicle audio:
 * - Engine startup & shutdown
 * - Multi-layered RPM/throttle/gear engine synth
 * - Gear shift transient
 * - Braking / handbrake tire friction noise
 * - Dual-tone Indian car horn
 * - Turn / hazard indicator relay clicks
 * - Collision & vehicle reset sounds
 */
export function createVehicleAudio(ctx, engineBus, effectsBus) {
  // 2-oscillator layered engine synth
  const oscLow = ctx.createOscillator();
  const oscMid = ctx.createOscillator();
  oscLow.type = 'sawtooth';
  oscMid.type = 'triangle';
  oscLow.frequency.value = 50;
  oscMid.frequency.value = 100;

  const engineFilter = ctx.createBiquadFilter();
  engineFilter.type = 'lowpass';
  engineFilter.frequency.value = 240;

  const engineGain = ctx.createGain();
  engineGain.gain.value = 0;

  oscLow.connect(engineFilter);
  oscMid.connect(engineFilter);
  engineFilter.connect(engineGain);
  engineGain.connect(engineBus);
  oscLow.start();
  oscMid.start();

  // Tire friction / brake squeal noise generator
  const bufferSize = ctx.sampleRate * 1.5;
  const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
  const data = noiseBuffer.getChannelData(0);
  for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;

  const tireSource = ctx.createBufferSource();
  tireSource.buffer = noiseBuffer;
  tireSource.loop = true;

  const tireFilter = ctx.createBiquadFilter();
  tireFilter.type = 'bandpass';
  tireFilter.frequency.value = 1450;
  tireFilter.Q.value = 4.5;

  const tireGain = ctx.createGain();
  tireGain.gain.value = 0;
  tireSource.connect(tireFilter);
  tireFilter.connect(tireGain);
  tireGain.connect(effectsBus);
  tireSource.start();

  // Dual-tone Indian car horn
  const hornGain = ctx.createGain();
  hornGain.gain.value = 0;
  hornGain.connect(effectsBus);
  const h1 = ctx.createOscillator();
  const h2 = ctx.createOscillator();
  h1.type = 'triangle';
  h2.type = 'triangle';
  h1.frequency.value = 415;
  h2.frequency.value = 520;
  h1.connect(hornGain);
  h2.connect(hornGain);
  h1.start();
  h2.start();

  let lastGear = 'N';
  let indicatorMode = null;
  let indicatorTimer = null;

  function playClick(freq = 900, dur = 0.025, vol = 0.09) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'square';
    osc.frequency.value = freq;
    g.gain.setValueAtTime(vol, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    osc.connect(g);
    g.connect(effectsBus);
    osc.start();
    osc.stop(ctx.currentTime + dur);
  }

  function playStartup() {
    const t = ctx.currentTime;
    const starter = ctx.createOscillator();
    const g = ctx.createGain();
    starter.type = 'sawtooth';
    starter.frequency.setValueAtTime(38, t);
    starter.frequency.exponentialRampToValueAtTime(110, t + 0.35);
    starter.frequency.exponentialRampToValueAtTime(55, t + 0.55);
    g.gain.setValueAtTime(0.12, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.6);
    starter.connect(g);
    g.connect(engineBus);
    starter.start(t);
    starter.stop(t + 0.62);
  }

  function playShutdown() {
    engineGain.gain.setTargetAtTime(0, ctx.currentTime, 0.08);
    tireGain.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
  }

  function playGearShift() {
    playClick(340, 0.045, 0.07);
  }

  function update(vehicleState, throttle = 0, active = false) {
    const t = ctx.currentTime;
    if (!active) {
      engineGain.gain.setTargetAtTime(0, t, 0.06);
      tireGain.gain.setTargetAtTime(0, t, 0.05);
      return;
    }

    const rpm = vehicleState.rpmNormalized ?? 0.12;
    const engCfg = vehicleState.engineAudio || {};
    const baseHz = engCfg.baseHz ?? 42;
    const maxHz = engCfg.maxHz ?? 167;
    const filterBase = engCfg.filterBase ?? 180;
    const baseFreq = baseHz + rpm * (maxHz - baseHz);
    oscLow.frequency.setTargetAtTime(baseFreq, t, 0.04);
    oscMid.frequency.setTargetAtTime(baseFreq * 1.98, t, 0.04);
    engineFilter.frequency.setTargetAtTime(filterBase + rpm * 650 + throttle * 280, t, 0.05);

    const engVol = 0.045 + rpm * 0.065 + throttle * 0.035;
    engineGain.gain.setTargetAtTime(engVol, t, 0.05);

    if (vehicleState.gear && vehicleState.gear !== lastGear) {
      if (lastGear !== 'N' && vehicleState.gear !== 'N') playGearShift();
      lastGear = vehicleState.gear;
    }

    // Brake / handbrake / drift tire friction
    const speed = vehicleState.speedKmh || 0;
    const skidding =
      ((vehicleState.braking || vehicleState.handbrake) && speed > 14) ||
      Boolean(vehicleState.drifting);
    const tireVol = skidding ? Math.min(0.11, (speed / 85) * 0.11) : 0;
    tireGain.gain.setTargetAtTime(tireVol, t, 0.04);
  }

  function setHorn(active) {
    hornGain.gain.setTargetAtTime(active ? 0.14 : 0, ctx.currentTime, 0.02);
  }

  function setIndicator(mode) {
    indicatorMode = mode;
    clearInterval(indicatorTimer);
    if (!mode) return;
    playClick(1050, 0.02, 0.08);
    indicatorTimer = setInterval(() => {
      if (!indicatorMode) return;
      playClick(950, 0.018, 0.07);
    }, 450);
  }

  function playCollision() {
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(115, t);
    osc.frequency.exponentialRampToValueAtTime(32, t + 0.25);
    g.gain.setValueAtTime(0.24, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
    osc.connect(g);
    g.connect(effectsBus);
    osc.start(t);
    osc.stop(t + 0.3);
  }

  function playReset() {
    playClick(660, 0.08, 0.1);
  }

  return {
    playStartup,
    playShutdown,
    update,
    setHorn,
    setIndicator,
    playCollision,
    playReset,
  };
}
