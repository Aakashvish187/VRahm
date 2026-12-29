/**
 * Road & Ahmedabad city ambience bed:
 * Filtered noise layer scaling smoothly with vehicle speed (wind + tire roll).
 */
export function createEnvironmentAudio(ctx, envBus) {
  const bufferSize = ctx.sampleRate * 2;
  const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
  const ch = buffer.getChannelData(0);
  let lastOut = 0;
  for (let i = 0; i < bufferSize; i++) {
    const white = Math.random() * 2 - 1;
    ch[i] = (lastOut + 0.03 * white) / 1.03;
    lastOut = ch[i];
  }

  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.loop = true;

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 340;

  const gain = ctx.createGain();
  gain.gain.value = 0;

  src.connect(filter);
  filter.connect(gain);
  gain.connect(envBus);
  src.start();

  // Subtle bird-chirp synthesizer for parks & lakefront zones
  const birdOsc = ctx.createOscillator();
  const birdGain = ctx.createGain();
  birdOsc.type = 'sine';
  birdOsc.frequency.value = 2800;
  birdGain.gain.value = 0;
  birdOsc.connect(birdGain);
  birdGain.connect(envBus);
  birdOsc.start();
  let nextBirdAt = 0;

  function update(speedKmh = 0, active = false, { isFlyover = false, nearPark = false } = {}) {
    const t = ctx.currentTime;
    if (!active) {
      gain.gain.setTargetAtTime(0, t, 0.12);
      birdGain.gain.setTargetAtTime(0, t, 0.05);
      return;
    }
    const speedNorm = Math.min(1, speedKmh / 100);
    const windBoost = isFlyover ? 260 : 0;
    filter.frequency.setTargetAtTime(220 + speedNorm * 620 + windBoost, t, 0.1);
    gain.gain.setTargetAtTime(0.032 + speedNorm * 0.075 + (isFlyover ? 0.025 : 0), t, 0.1);

    if (nearPark && speedKmh < 35 && t > nextBirdAt) {
      nextBirdAt = t + 2.8 + Math.random() * 3.5;
      const f = 2400 + Math.random() * 1200;
      birdOsc.frequency.setValueAtTime(f, t);
      birdOsc.frequency.exponentialRampToValueAtTime(f * 1.25, t + 0.08);
      birdGain.gain.setValueAtTime(0.001, t);
      birdGain.gain.linearRampToValueAtTime(0.018, t + 0.02);
      birdGain.gain.setTargetAtTime(0, t + 0.09, 0.025);
    }
  }

  return {
    update,
  };
}
