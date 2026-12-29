/**
 * Clean SVG Automotive Dashboard Indicators (zero emojis).
 * Every indicator reflects real physics, lighting, handbrake, and vehicle state.
 */
const INDICATOR_SVGS = {
  left: `<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M11 4L3 12l8 8v-5h10v-6H11V4z"/></svg>`,
  right: `<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M13 4l8 8-8 8v-5H3v-6h10V4z"/></svg>`,
  hazard: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><polygon points="12 3 22 20 2 20"/><line x1="12" y1="9" x2="12" y2="14"/><circle cx="12" cy="17" r="1" fill="currentColor"/></svg>`,
  lowBeam: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><path d="M10 6c4 0 7 2.7 7 6s-3 6-7 6V6z"/><path d="M3 10l4 1.5M3 14l4 1.5M3 18l4 1.5"/></svg>`,
  highBeam: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><path d="M10 6c4 0 7 2.7 7 6s-3 6-7 6V6z"/><path d="M2 9h5M2 12h5M2 15h5"/></svg>`,
  parkBrake: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="7"/><path d="M4.5 6.5a9.5 9.5 0 0 0 0 11M19.5 6.5a9.5 9.5 0 0 1 0 11"/><text x="12" y="15.5" text-anchor="middle" font-size="9" font-weight="800" fill="currentColor" stroke="none">P</text></svg>`,
  abs: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="7"/><text x="12" y="14.5" text-anchor="middle" font-size="6.5" font-weight="800" fill="currentColor" stroke="none">ABS</text></svg>`,
  tcs: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M6 19c1-4 0-7-2-10M18 19c-1-4 0-7 2-10"/><rect x="8" y="4" width="8" height="11" rx="2"/></svg>`,
  engine: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 10h3l2-2h6l2 2h3v6h-3l-2 2H8l-2-2H4v-6z"/><path d="M9 5h6M12 5v3"/></svg>`,
  battery: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="7" width="18" height="12" rx="2"/><path d="M7 7V5M17 7V5M7 13h4M15 13h2M16 12v2"/></svg>`,
};

export function createCockpitIndicators(containerEl) {
  if (!containerEl) return { update: () => {} };

  const items = [
    ['left', 'ind-green', 'Left Turn Signal'],
    ['lowBeam', 'ind-green', 'Low Beam'],
    ['highBeam', 'ind-blue', 'High Beam'],
    ['parkBrake', 'ind-red', 'Parking Brake'],
    ['abs', 'ind-amber', 'ABS Active'],
    ['tcs', 'ind-amber', 'Traction Control'],
    ['engine', 'ind-amber', 'Engine Warning'],
    ['battery', 'ind-red', 'Battery / Park'],
    ['hazard', 'ind-red', 'Hazard Lights'],
    ['right', 'ind-green', 'Right Turn Signal'],
  ];

  containerEl.innerHTML = items
    .map(
      ([key, cls, title]) =>
        `<span class="cockpit-ind ${cls}" data-ind="${key}" title="${title}">${INDICATOR_SVGS[key]}</span>`
    )
    .join('');

  const els = {};
  for (const [key] of items) {
    els[key] = containerEl.querySelector(`[data-ind="${key}"]`);
  }

  function setOn(key, active) {
    const el = els[key];
    if (el) el.classList.toggle('on', Boolean(active));
  }

  function update({
    indicatorMode = 'off',
    nowMs = 0,
    headlightMode = 'auto',
    isNight = false,
    handbrake = false,
    braking = false,
    speedKmh = 0,
    drifting = false,
    redlineWarning = false,
    collided = false,
    parkedGear = false,
  }) {
    const blinkOn = Math.floor(nowMs / 400) % 2 === 0;
    const leftOn = (indicatorMode === 'left' || indicatorMode === 'hazard') && blinkOn;
    const rightOn = (indicatorMode === 'right' || indicatorMode === 'hazard') && blinkOn;
    const lowOn = headlightMode === 'low' || headlightMode === 'high' || (headlightMode === 'auto' && isNight);
    const highOn = headlightMode === 'high';

    setOn('left', leftOn);
    setOn('right', rightOn);
    setOn('hazard', indicatorMode === 'hazard' && blinkOn);
    setOn('lowBeam', lowOn);
    setOn('highBeam', highOn);
    setOn('parkBrake', handbrake || parkedGear);
    setOn('abs', braking && speedKmh > 18);
    setOn('tcs', drifting);
    setOn('engine', redlineWarning || collided);
    setOn('battery', parkedGear);
  }

  return { update };
}
