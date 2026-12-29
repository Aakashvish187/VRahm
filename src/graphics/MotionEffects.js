/**
 * Lightweight peripheral speed-motion overlay (never blurs the center vehicle).
 * Automatically disabled in Low quality mode for mobile performance.
 */
export function createMotionEffects() {
  let el = null;
  let enabled = true;

  if (typeof document !== 'undefined') {
    el = document.createElement('div');
    el.id = 'vrahm-speed-vignette';
    el.style.cssText = [
      'position:fixed',
      'inset:0',
      'pointer-events:none',
      'z-index:2',
      'opacity:0',
      'transition:opacity 0.12s linear',
      'background:radial-gradient(ellipse at center, rgba(0,0,0,0) 56%, rgba(18,24,34,0.22) 84%, rgba(10,14,20,0.48) 100%)',
    ].join(';');
    document.body.appendChild(el);
  }

  function setEnabled(flag) {
    enabled = Boolean(flag);
    if (!enabled && el) el.style.opacity = '0';
  }

  function update(speedKmh = 0, isDriving = true) {
    if (!el) return;
    if (!enabled || !isDriving || speedKmh < 65) {
      el.style.opacity = '0';
      return;
    }
    const t = Math.min(1, (speedKmh - 65) / 115);
    el.style.opacity = (t * 0.85).toFixed(3);
  }

  function dispose() {
    el?.remove();
    el = null;
  }

  return {
    setEnabled,
    isEnabled: () => enabled,
    update,
    dispose,
  };
}
