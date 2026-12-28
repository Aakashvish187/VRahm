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

  function update(speedKmh = 0, active = false) {
    const t = ctx.currentTime;
    if (!active) {
      gain.gain.setTargetAtTime(0, t, 0.12);
      return;
    }
    const speedNorm = Math.min(1, speedKmh / 100);
    filter.frequency.setTargetAtTime(220 + speedNorm * 620, t, 0.1);
    gain.gain.setTargetAtTime(0.035 + speedNorm * 0.08, t, 0.1);
  }

  return {
    update,
  };
}
