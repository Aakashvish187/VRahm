/**
 * Spatial stereo-panned traffic audio:
 * Tracks the nearest moving traffic vehicle within 42m and modulates
 * pitch/character by vehicle type (auto, scooter, motorcycle, bus, truck, car)
 * and stereo pan relative to the player's heading.
 */
export function createTrafficAudio(ctx, trafficBus) {
  const osc = ctx.createOscillator();
  osc.type = 'sawtooth';
  osc.frequency.value = 80;

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 320;

  const panner = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
  const gain = ctx.createGain();
  gain.gain.value = 0;

  // Emergency 2-tone siren oscillator
  const sirenOsc = ctx.createOscillator();
  sirenOsc.type = 'triangle';
  sirenOsc.frequency.value = 660;
  const sirenGain = ctx.createGain();
  sirenGain.gain.value = 0;
  sirenOsc.connect(sirenGain);
  sirenGain.connect(trafficBus);
  sirenOsc.start();

  const hornOsc = ctx.createOscillator();
  hornOsc.type = 'sawtooth';
  hornOsc.frequency.value = 460;
  const hornGain = ctx.createGain();
  hornGain.gain.value = 0;
  hornOsc.connect(hornGain);
  if (panner) hornGain.connect(panner);
  else hornGain.connect(trafficBus);
  hornOsc.start();

  let nextTrafficHornAt = 0;

  osc.connect(filter);
  if (panner) {
    filter.connect(panner);
    panner.connect(gain);
  } else {
    filter.connect(gain);
  }
  gain.connect(trafficBus);
  osc.start();

  const BASE_FREQ_BY_TYPE = {
    scooter: 145,
    motorcycle: 130,
    auto: 112,
    erickshaw: 165,
    bus: 52,
    schoolbus: 54,
    truck: 46,
    fire: 44,
    van: 76,
    delivery: 72,
    hatchback: 82,
    sedan: 78,
    suv: 70,
    premium: 92,
  };

  function update(playerPos, playerAngle, trafficList, active = false) {
    const t = ctx.currentTime;
    if (!active || !trafficList?.length) {
      gain.gain.setTargetAtTime(0, t, 0.08);
      sirenGain.gain.setTargetAtTime(0, t, 0.08);
      return;
    }

    let nearest = null;
    let nearestDistSq = 48 * 48;
    let nearestEmergencyDistSq = 55 * 55;
    for (const o of trafficList) {
      if (!o.m.visible || o.speed < 0.8) continue;
      const dSq = (o.x - playerPos.x) ** 2 + (o.z - playerPos.z) ** 2;
      if (o.spec.isEmergency && dSq < nearestEmergencyDistSq) {
        nearestEmergencyDistSq = dSq;
      }
      if (dSq < nearestDistSq) {
        nearestDistSq = dSq;
        nearest = o;
      }
    }

    if (nearestEmergencyDistSq < 55 * 55) {
      const eDist = Math.sqrt(nearestEmergencyDistSq);
      const eAtten = Math.max(0, 1 - eDist / 55);
      const tone = Math.floor(t * 2.5) % 2 === 0 ? 780 : 580;
      sirenOsc.frequency.setTargetAtTime(tone, t, 0.04);
      sirenGain.gain.setTargetAtTime(eAtten * eAtten * 0.075, t, 0.06);
    } else {
      sirenGain.gain.setTargetAtTime(0, t, 0.08);
    }

    if (!nearest) {
      gain.gain.setTargetAtTime(0, t, 0.1);
      return;
    }

    const dist = Math.sqrt(nearestDistSq);
    const atten = Math.max(0, 1 - dist / 42);
    const base = BASE_FREQ_BY_TYPE[nearest.type] || 80;
    const freq = base + nearest.speed * 2.4;

    osc.frequency.setTargetAtTime(freq, t, 0.06);
    filter.frequency.setTargetAtTime(base * 3.5, t, 0.06);
    gain.gain.setTargetAtTime(atten * atten * 0.085, t, 0.08);

    if (panner) {
      // Compute left/right relative to player heading
      const dx = nearest.x - playerPos.x;
      const dz = nearest.z - playerPos.z;
      const rightX = Math.cos(playerAngle);
      const rightZ = -Math.sin(playerAngle);
      const lateral = (dx * rightX + dz * rightZ) / Math.max(1, dist);
      panner.pan.setTargetAtTime(Math.max(-0.9, Math.min(0.9, -lateral)), t, 0.06);
    }

    // Occasional spatial Indian traffic horn (non-overwhelming, 5-9.5s cooldown)
    if (dist < 30 && nearest.speed < 4.5 && t > nextTrafficHornAt) {
      nextTrafficHornAt = t + 5.0 + Math.random() * 4.5;
      const hFreq =
        nearest.type === 'auto' || nearest.type === 'erickshaw'
          ? 540
          : nearest.type === 'scooter' || nearest.type === 'motorcycle'
            ? 680
            : nearest.type === 'bus' || nearest.type === 'truck'
              ? 320
              : 430;
      hornOsc.frequency.setValueAtTime(hFreq, t);
      hornGain.gain.setValueAtTime(0.001, t);
      hornGain.gain.linearRampToValueAtTime(atten * 0.055, t + 0.02);
      hornGain.gain.setTargetAtTime(0, t + 0.16, 0.03);
    }
  }

  return {
    update,
  };
}
