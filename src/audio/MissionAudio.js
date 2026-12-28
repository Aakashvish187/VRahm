/**
 * Gameplay & Mission event sound cues.
 */
export function createMissionAudio(ctx, effectsBus) {
  function tone(freq, dur = 0.15, type = 'sine', vol = 0.15, delay = 0) {
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(g);
    g.connect(effectsBus);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  return {
    playCountdown: (go = false) => tone(go ? 880 : 440, go ? 0.28 : 0.14, 'triangle', 0.16),
    playMissionStart: () => {
      tone(523.25, 0.12, 'triangle', 0.14, 0);
      tone(783.99, 0.2, 'triangle', 0.16, 0.1);
    },
    playCheckpoint: () => {
      tone(587.33, 0.12, 'sine', 0.15, 0);
      tone(880, 0.18, 'sine', 0.16, 0.09);
    },
    playViolation: () => tone(210, 0.26, 'square', 0.11),
    playDestinationApproaching: () => tone(620, 0.14, 'sine', 0.12),
    playGateOpen: () => {
      tone(523.25, 0.14, 'triangle', 0.15, 0);
      tone(659.25, 0.18, 'triangle', 0.15, 0.11);
    },
    playGateClose: () => tone(280, 0.15, 'triangle', 0.12),
    playParkingSuccess: () => {
      tone(659.25, 0.12, 'sine', 0.15, 0);
      tone(987.77, 0.24, 'sine', 0.16, 0.1);
    },
    playParkingFail: () => tone(240, 0.22, 'sawtooth', 0.11),
    playPropertyDiscovered: () => {
      tone(698.46, 0.12, 'sine', 0.14, 0);
      tone(880, 0.2, 'sine', 0.14, 0.09);
    },
    playMissionComplete: () => {
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) =>
        tone(f, 0.22, 'triangle', 0.16, i * 0.11)
      );
    },
    playMissionFailed: () => {
      [330, 277, 220].forEach((f, i) =>
        tone(f, 0.22, 'sawtooth', 0.12, i * 0.13)
      );
    },
    playAchievement: () => {
      tone(784, 0.12, 'sine', 0.16, 0);
      tone(1174.66, 0.26, 'sine', 0.18, 0.1);
    },
  };
}
