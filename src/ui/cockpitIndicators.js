/**
 * Modern Digital Instrument Cluster Warnings & Vitals
 * Shows only essential active states: Left/Right turn, Beam, Parking Brake, ABS, Temp/Engine.
 */
const CLUSTER_SVGS = {
  left: `<svg viewBox="0 0 24 24" width="12" height="12" fill="currentColor"><path d="M11 4L3 12l8 8v-5h10v-6H11V4z"/></svg>`,
  beam: `<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2"><path d="M10 6c4 0 7 2.7 7 6s-3 6-7 6V6z"/><path d="M3 10l4 1.5M3 14l4 1.5"/></svg>`,
  parkBrake: `<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="7"/><text x="12" y="15.5" text-anchor="middle" font-size="9" font-weight="800" fill="currentColor" stroke="none">P</text></svg>`,
  abs: `<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="7"/><text x="12" y="14.5" text-anchor="middle" font-size="6.5" font-weight="800" fill="currentColor" stroke="none">ABS</text></svg>`,
  engine: `<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 10h3l2-2h6l2 2h3v6h-3l-2 2H8l-2-2H4v-6z"/></svg>`,
  right: `<svg viewBox="0 0 24 24" width="12" height="12" fill="currentColor"><path d="M13 4l8 8-8 8v-5H3v-6h10V4z"/></svg>`,
};

export function createCockpitIndicators(containerEl) {
  const fuelEl = document.getElementById('dc-fuel');
  const tempEl = document.getElementById('dc-temp');
  if (!containerEl) return { update: () => {} };

  const items = [
    ['left', 'ind-green', 'Left Signal'],
    ['beam', 'ind-blue', 'Headlights'],
    ['parkBrake', 'ind-red', 'Parking Brake'],
    ['abs', 'ind-amber', 'ABS'],
    ['engine', 'ind-amber', 'Engine / Temp'],
    ['right', 'ind-green', 'Right Signal'],
  ];

  containerEl.innerHTML = items
    .map(
      ([key, cls, title]) =>
        `<span class="cockpit-ind ${cls}" data-ind="${key}" title="${title}">${CLUSTER_SVGS[key]}</span>`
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
    redlineWarning = false,
    collided = false,
    fuel = 100,
    engineTempC = 86,
  }) {
    const blinkOn = Math.floor(nowMs / 400) % 2 === 0;
    const leftOn = (indicatorMode === 'left' || indicatorMode === 'hazard') && blinkOn;
    const rightOn = (indicatorMode === 'right' || indicatorMode === 'hazard') && blinkOn;
    const beamOn = headlightMode === 'low' || headlightMode === 'high' || (headlightMode === 'auto' && isNight);

    setOn('left', leftOn);
    setOn('right', rightOn);
    setOn('beam', beamOn);
    setOn('parkBrake', handbrake);
    setOn('abs', braking && speedKmh > 18);
    setOn('engine', redlineWarning || collided || engineTempC > 103);

    if (fuelEl) fuelEl.textContent = `FUEL ${Math.round(fuel)}%`;
    if (tempEl) {
      tempEl.textContent = `TEMP ${Math.round(engineTempC)}°C`;
      tempEl.classList.toggle('warn', engineTempC > 100);
    }
  }

  return { update };
}
