/**
 * Updates the Dr. Driving-style dashboard HUD:
 * speedometer, gear, RPM bar, fuel bar, off-road warning,
 * camera mode badge, and live mini-map heading dot.
 */
export function createDrivingHud() {
  const speedEl = document.getElementById('hud-speed');
  const gearEl = document.getElementById('hud-gear');
  const transEl = document.getElementById('hud-trans-mode');
  const engWarnEl = document.getElementById('hud-eng-warn');
  const rpmFillEl = document.getElementById('hud-rpm-fill');
  const fuelFillEl = document.getElementById('hud-fuel-fill');
  const camBadgeEl = document.getElementById('hud-cam-label');
  const offRoadEl = document.getElementById('hud-offroad');
  const hornToastEl = document.getElementById('hud-horn-toast');
  const scoreEl = document.getElementById('hud-score');
  const penaltyToastEl = document.getElementById('hud-penalty-toast');
  let penaltyTimeout = null;

  function update(vehicleState, cameraLabel) {
    if (speedEl) speedEl.textContent = String(vehicleState.speedKmh);
    if (gearEl) {
      gearEl.textContent = vehicleState.gear;
      gearEl.dataset.gear = vehicleState.gear;
    }
    if (transEl && vehicleState.transmissionMode) {
      transEl.textContent = vehicleState.transmissionMode;
    }
    if (engWarnEl) {
      engWarnEl.hidden = !vehicleState.redlineWarning;
    }
    if (rpmFillEl) {
      const pct = Math.round(vehicleState.rpmNormalized * 100);
      rpmFillEl.style.width = `${pct}%`;
      rpmFillEl.classList.toggle('redline', pct > 84);
    }
    if (fuelFillEl) {
      fuelFillEl.style.width = `${Math.round(vehicleState.fuel)}%`;
    }
    if (camBadgeEl && cameraLabel) {
      camBadgeEl.textContent = cameraLabel;
    }
    if (offRoadEl) {
      offRoadEl.hidden = !vehicleState.offRoad;
    }
  }

  function showHorn(active) {
    if (hornToastEl) hornToastEl.hidden = !active;
  }

  function updateScore(score) {
    if (scoreEl) scoreEl.textContent = String(score);
  }

  function showPenalty(label) {
    if (!penaltyToastEl) return;
    penaltyToastEl.textContent = label;
    penaltyToastEl.hidden = false;
    clearTimeout(penaltyTimeout);
    penaltyTimeout = setTimeout(() => {
      penaltyToastEl.hidden = true;
    }, 2200);
  }

  return {
    update,
    showHorn,
    updateScore,
    showPenalty,
  };
}
