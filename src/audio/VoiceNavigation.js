/**
 * Spoken Voice Navigation Assistant using browser SpeechSynthesis API.
 * - Priority & deduplication cooldowns (never repeats or overlaps)
 * - Cancels outdated route instructions on route change
 * - Emits subtitle text for accessibility
 * - Gracefully handles unsupported browsers
 */
export function createVoiceNavigation({ settingsStore, musicManager, onSubtitle }) {
  const supported = typeof window !== 'undefined' && 'speechSynthesis' in window;
  let enabled = true;
  let lastSpokenText = '';
  let lastSpokenAt = 0;

  function speak(text, { priority = 'normal', cooldownMs = 18000 } = {}) {
    if (!text) return;
    const s = settingsStore.get();
    if (!enabled || s.audio?.muted) return;

    const now = Date.now();
    if (text === lastSpokenText && now - lastSpokenAt < cooldownMs) return;
    lastSpokenText = text;
    lastSpokenAt = now;

    if (s.subtitles !== false) {
      onSubtitle?.(text);
    }

    if (!supported) return;
    try {
      if (priority === 'high') {
        window.speechSynthesis.cancel();
      }
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = 'en-IN';
      utter.rate = 1.02;
      utter.volume = Math.max(0, Math.min(1, (s.audio?.voice ?? 0.7) * (s.audio?.master ?? 0.75)));
      utter.onstart = () => musicManager?.setDucking(true);
      utter.onend = () => musicManager?.setDucking(false);
      utter.onerror = () => musicManager?.setDucking(false);
      window.speechSynthesis.speak(utter);
    } catch {
      // Ignore synthesis errors in restricted environments
    }
  }

  function cancel() {
    if (supported) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }
    }
    musicManager?.setDucking(false);
  }

  function setEnabled(val) {
    enabled = Boolean(val);
    if (!enabled) cancel();
  }

  return {
    supported,
    speak,
    cancel,
    setEnabled,
    isEnabled: () => enabled,
  };
}
