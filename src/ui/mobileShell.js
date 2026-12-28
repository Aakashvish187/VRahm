/**
 * Phase 22 / Mobile Rebuild v1.0:
 * Dedicated Mobile Presentation Layer sharing the ONE Three.js engine & game state.
 * Desktop (1024px+) and Tablet (768-1023px) remain intact.
 */
export function createMobileShell({
  onEnterCity,
  onOpenProperties,
  onOpenSearch,
  onOpenGarage,
  onOpenAccount,
  onOpenRadio,
  onOpenSettings,
  onOpenMapSheet,
  onSwitchCamera,
  onToggleSky,
  onToggleDrift,
  onToggleVehicle,
  onPause,
  onSetQuality,
}) {
  const welcomeEl = document.getElementById('mob-welcome');
  const topBarEl = document.getElementById('mob-top-bar');
  const speedoEl = document.getElementById('mob-speedo');
  const gpsPillEl = document.getElementById('mob-gps-pill');
  const bottomNavEl = document.getElementById('mob-bottom-nav');
  const moreSheetEl = document.getElementById('mob-more-sheet');

  const spdValEl = document.getElementById('mob-spd-val');
  const spdGearEl = document.getElementById('mob-spd-gear');
  const rpmFillEl = document.getElementById('mob-rpm-fill');
  const gpsTextEl = document.getElementById('mob-gps-text');

  let isMobile = false;
  let inDrivingView = false;

  function detectDeviceClass() {
    const w = window.visualViewport ? window.visualViewport.width : window.innerWidth;
    const coarse = window.matchMedia?.('(pointer: coarse)').matches;
    isMobile = w < 768 || (coarse && w < 900);
    const isTablet = !isMobile && w < 1024;
    document.body.classList.toggle('is-mobile', isMobile);
    document.body.classList.toggle('is-tablet', isTablet);
    return isMobile;
  }

  function setDrivingMode(active) {
    inDrivingView = active;
    if (!isMobile) return;
    if (welcomeEl) welcomeEl.hidden = active;
    if (topBarEl) topBarEl.hidden = !active;
    if (speedoEl) speedoEl.hidden = !active;
    if (gpsPillEl) gpsPillEl.hidden = !active;
    if (bottomNavEl) bottomNavEl.hidden = !active;
  }

  function updateHud({ speedKmh = 0, gear = 'N', rpmNorm = 0, gpsText = '' } = {}) {
    if (!isMobile || !inDrivingView) return;
    if (spdValEl) spdValEl.textContent = String(Math.round(speedKmh));
    if (spdGearEl) spdGearEl.textContent = String(gear);
    if (rpmFillEl) rpmFillEl.style.width = `${Math.max(0, Math.min(100, rpmNorm * 100))}%`;
    if (gpsTextEl && gpsText) gpsTextEl.textContent = gpsText;
  }

  // Wire Mobile Welcome Screen
  document.getElementById('mob-wel-drive')?.addEventListener('click', () => onEnterCity?.());
  document.getElementById('mob-wel-props')?.addEventListener('click', () => {
    onEnterCity?.();
    onOpenProperties?.();
  });
  document.getElementById('mob-wel-garage')?.addEventListener('click', () => onOpenGarage?.());

  // Wire Mobile Top Bar
  document.getElementById('mob-btn-map')?.addEventListener('click', () => onOpenMapSheet?.());
  document.getElementById('mob-btn-cam')?.addEventListener('click', () => onSwitchCamera?.());
  document.getElementById('mob-btn-pause')?.addEventListener('click', () => onPause?.());
  gpsPillEl?.addEventListener('click', () => onOpenMapSheet?.());

  // Wire Mobile Bottom Navigation (Drive | Explore | Properties | Garage | More)
  const navButtons = bottomNavEl ? Array.from(bottomNavEl.querySelectorAll('[data-mnav]')) : [];
  function setActiveNav(key) {
    navButtons.forEach((b) => b.classList.toggle('mob-nav-active', b.dataset.mnav === key));
  }

  navButtons.forEach((btn) => {
    btn.onclick = () => {
      const k = btn.dataset.mnav;
      setActiveNav(k);
      if (k === 'drive') {
        if (moreSheetEl) moreSheetEl.hidden = true;
      } else if (k === 'explore') {
        onOpenSearch?.();
      } else if (k === 'properties') {
        onOpenProperties?.();
      } else if (k === 'garage') {
        onOpenGarage?.();
      } else if (k === 'more') {
        if (moreSheetEl) moreSheetEl.hidden = false;
      }
    };
  });

  // Wire Mobile More Sheet
  document.getElementById('mob-more-close')?.addEventListener('click', () => {
    if (moreSheetEl) moreSheetEl.hidden = true;
    setActiveNav('drive');
  });
  moreSheetEl?.addEventListener('click', (e) => {
    if (e.target === moreSheetEl) {
      moreSheetEl.hidden = true;
      setActiveNav('drive');
    }
  });
  document.getElementById('mob-more-profile')?.addEventListener('click', () => {
    moreSheetEl.hidden = true;
    onOpenAccount?.();
  });
  document.getElementById('mob-more-radio')?.addEventListener('click', () => {
    moreSheetEl.hidden = true;
    onOpenRadio?.();
  });
  document.getElementById('mob-more-sky')?.addEventListener('click', () => {
    onToggleSky?.();
  });
  document.getElementById('mob-more-drift')?.addEventListener('click', () => {
    onToggleDrift?.();
  });
  document.getElementById('mob-more-exit')?.addEventListener('click', () => {
    moreSheetEl.hidden = true;
    onToggleVehicle?.();
  });
  document.getElementById('mob-more-settings')?.addEventListener('click', () => {
    moreSheetEl.hidden = true;
    onOpenSettings?.();
  });
  document.querySelectorAll('[data-mqual]').forEach((b) => {
    b.onclick = () => {
      onSetQuality?.(b.dataset.mqual);
      document.querySelectorAll('[data-mqual]').forEach((x) => x.classList.toggle('selected', x === b));
    };
  });

  detectDeviceClass();
  window.addEventListener('resize', detectDeviceClass);
  window.visualViewport?.addEventListener('resize', detectDeviceClass);
  window.addEventListener('orientationchange', () => setTimeout(detectDeviceClass, 120));

  return {
    isMobile: () => isMobile,
    setDrivingMode,
    updateHud,
  };
}
