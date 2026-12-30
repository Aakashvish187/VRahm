import * as THREE from 'three';
import { VEHICLE_PROFILES } from '../entities/vehicleProfiles.js';
import { createPlayerVehicleModel } from '../entities/vehicleModels.js';
import {
  MISSION_DATABASE,
  getMissionStatus,
} from '../missions/missionDatabase.js';
import { ACHIEVEMENT_DEFS } from '../gameplay/progressionManager.js';

const GARAGE_VEHICLES = [
  { id: 'hatchback', label: 'Maruti Suzuki Swift', cost: 0, topKmh: 200, speed: 88, accel: 82, handling: 88, braking: 85, gearbox: '6-Speed Manual' },
  { id: 'sedan', label: 'Honda City (2017)', cost: 0, topKmh: 200, speed: 90, accel: 84, handling: 86, braking: 84, gearbox: '6-Speed Manual' },
  { id: 'suv', label: 'Compact SUV', cost: 0, topKmh: 200, speed: 86, accel: 80, handling: 78, braking: 80, gearbox: '6-Speed Manual' },
  { id: 'defender', label: 'Land Rover Defender 110', cost: 0, topKmh: 200, speed: 92, accel: 86, handling: 80, braking: 84, gearbox: '6-Speed Manual' },
  { id: 'scorpio_n', label: 'Mahindra Scorpio-N (2022)', cost: 0, topKmh: 200, speed: 91, accel: 85, handling: 82, braking: 85, gearbox: '6-Speed Manual' },
  { id: 'fortuner', label: 'Toyota Fortuner (2015)', cost: 0, topKmh: 200, speed: 90, accel: 84, handling: 81, braking: 84, gearbox: '6-Speed Manual' },
  { id: 'sports', label: 'Lamborghini Aventador', cost: 0, topKmh: 200, speed: 100, accel: 96, handling: 92, braking: 95, gearbox: '6-Speed Manual' },
  { id: 'skyline_r34', label: 'Nissan Skyline GT-R R34', cost: 0, topKmh: 200, speed: 99, accel: 95, handling: 95, braking: 94, gearbox: '6-Speed Manual' },
  { id: 'shelby_patrol', label: 'Ford Shelby GT500 Patrol', cost: 0, topKmh: 200, speed: 98, accel: 94, handling: 91, braking: 93, gearbox: '6-Speed Manual' },
  { id: 'auto', label: 'Ahmedabad CNG Auto', cost: 0, topKmh: 200, speed: 80, accel: 74, handling: 92, braking: 80, gearbox: '6-Speed Manual' },
  { id: 'motorcycle', label: 'Commuter 125cc', cost: 0, topKmh: 200, speed: 90, accel: 94, handling: 90, braking: 86, gearbox: '6-Speed Manual' },
];

const PAINT_SWATCHES = [
  { name: 'White', hex: 0xf2f2ee },
  { name: 'Red', hex: 0xc92a35 },
  { name: 'Silver', hex: 0xb8bec4 },
  { name: 'Blue', hex: 0x1e5494 },
  { name: 'Black', hex: 0x1d2024 },
];

export function createGameScreens({
  progression,
  settingsStore,
  audio,
  traffic,
  player,
  onStartCareerNext,
  onStartMission,
  onStartFreeDrive,
  onStartCityExploration,
  onOpenProperties,
  onSelectCamera,
  onTimeOfDayChange,
  onWeatherChange,
  onPostEffectsChange,
  onGraphicsChange,
  onReplayTutorial,
  onVehicleSelected,
}) {
  const homeEl = document.getElementById('home-screen');
  const missionModal = document.getElementById('mission-modal');
  const garageModal = document.getElementById('garage-modal');
  const profileModal = document.getElementById('profile-modal');
  const settingsModal = document.getElementById('settings-modal');
  const resultsModal = document.getElementById('results-modal');

  function updateHomeStats() {
    const p = progression.get();
    const nextXp = progression.xpForNextLevel(p.level);
    document.getElementById('home-player-stats').innerHTML = `
      <span><b>LVL ${p.level}</b> (${p.xp}/${nextXp} XP)</span>
      <span><b>${p.credits}</b> Credits</span>
      <span><b>${p.completedMissions.length}/${MISSION_DATABASE.length}</b> Missions</span>
      <span><b>${(p.distanceMeters / 1000).toFixed(1)} km</b> Driven</span>
      <span>Best: <b>${p.bestScore}</b></span>
      <span>Vehicles: <b>${p.unlockedVehicles.length}/${GARAGE_VEHICLES.length}</b></span>
    `;
  }

  function showHome() {
    updateHomeStats();
    homeEl.hidden = false;
  }

  function hideHome() {
    homeEl.hidden = true;
  }

  // Mission Selection
  let activeCategory = 'All';
  function renderMissions() {
    const p = progression.get();
    const listEl = document.getElementById('mission-list');
    listEl.innerHTML = '';

    const filtered = MISSION_DATABASE.filter(
      (m) => activeCategory === 'All' || m.category === activeCategory
    );

    for (const m of filtered) {
      const status = getMissionStatus(m, p.completedMissions);
      const card = document.createElement('div');
      card.className = `mission-card status-${status.toLowerCase()}`;
      card.innerHTML = `
        <div class="mission-top">
          <span class="mission-cat">${m.campaign}</span>
          <span class="mission-status">${status}</span>
        </div>
        <h4>${m.title}</h4>
        <p>${m.description}</p>
        <div class="mission-meta">
          <span>${m.difficulty}</span>
          <span>${m.timeLimit}s</span>
          <span>+${m.rewardXP} XP / +${m.rewardCredits} Cr</span>
        </div>
        <button class="mission-play-btn" ${status === 'Locked' || status === 'Unavailable' ? 'disabled' : ''}>
          ${status === 'Completed' ? 'Replay Mission' : status === 'Locked' ? 'Locked' : 'Start Mission'}
        </button>
      `;
      card.querySelector('.mission-play-btn').onclick = () => {
        missionModal.hidden = true;
        hideHome();
        onStartMission(m);
      };
      listEl.appendChild(card);
    }
  }

  document.querySelectorAll('.mission-tab').forEach((btn) => {
    btn.onclick = () => {
      document.querySelectorAll('.mission-tab').forEach((b) => b.classList.remove('selected'));
      btn.classList.add('selected');
      activeCategory = btn.dataset.cat;
      renderMissions();
    };
  });

  // Vehicle Garage 3D Showroom Preview
  let gRenderer = null;
  let gScene = null;
  let gCam = null;
  let gPreviewObj = null;
  let gRaf = null;

  function initGarageShowroom() {
    const wrap = document.getElementById('garage-preview-canvas');
    if (gRenderer || !wrap) return;
    gRenderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    gRenderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    gRenderer.setSize(260, 165);
    wrap.innerHTML = '';
    wrap.appendChild(gRenderer.domElement);

    gScene = new THREE.Scene();
    gScene.add(new THREE.HemisphereLight(0xffffff, 0x33383c, 1.2));
    const dl = new THREE.DirectionalLight(0xfff5e4, 1.4);
    dl.position.set(4, 6, 5);
    gScene.add(dl);

    gCam = new THREE.PerspectiveCamera(42, 260 / 165, 0.1, 40);
    gCam.position.set(3.8, 1.9, 4.4);
    gCam.lookAt(0, 0.65, 0);
  }

  function showGaragePreview(gv, colorHex) {
    initGarageShowroom();
    if (!gScene) return;
    if (gPreviewObj) gScene.remove(gPreviewObj);
    const m = createPlayerVehicleModel(gv.id, colorHex);
    gPreviewObj = m.root;
    gScene.add(gPreviewObj);
    const nameEl = document.getElementById('garage-preview-name');
    const metaEl = document.getElementById('garage-preview-meta');
    const prof = VEHICLE_PROFILES[gv.id];
    if (nameEl) nameEl.textContent = gv.label;
    if (metaEl) metaEl.textContent = `${prof.category} • Est. Top Speed: ${gv.topKmh} km/h (Gameplay Spec)`;
  }

  function startGarageLoop() {
    if (gRaf) return;
    const tick = () => {
      if (garageModal.hidden) {
        gRaf = null;
        return;
      }
      gRaf = requestAnimationFrame(tick);
      if (gPreviewObj) gPreviewObj.rotation.y += 0.012;
      if (gRenderer && gScene && gCam) gRenderer.render(gScene, gCam);
    };
    tick();
  }

  let garageCat = 'all';

  function renderGarage() {
    const p = progression.get();
    const grid = document.getElementById('garage-grid');
    const catTabs = document.getElementById('garage-cat-tabs');
    grid.innerHTML = '';
    document.getElementById('garage-credits').textContent = `Credits: ${p.credits}`;

    if (catTabs) {
      const cats = [
        ['all', 'All'],
        ['Hatchback', 'Hatchbacks'],
        ['Sedan', 'Sedans'],
        ['Sports Car', 'Sports Cars'],
        ['SUV', 'SUVs'],
        ['other', 'Other Vehicles'],
      ];
      catTabs.innerHTML = cats
        .map(
          ([k, lbl]) =>
            `<button class="mini-btn ${garageCat === k ? '' : 'secondary'}" data-gcat="${k}" style="width:auto;padding:4px 9px;font-size:11px">${lbl}</button>`
        )
        .join('');
      catTabs.querySelectorAll('[data-gcat]').forEach((b) => {
        b.onclick = () => {
          garageCat = b.dataset.gcat;
          renderGarage();
        };
      });
    }

    const activeGv = GARAGE_VEHICLES.find((x) => x.id === p.selectedVehicle) || GARAGE_VEHICLES[0];
    showGaragePreview(activeGv, p.selectedColor);
    startGarageLoop();

    document.getElementById('btn-garage-drive').onclick = () => {
      garageModal.hidden = true;
      hideHome();
      onStartFreeDrive();
    };

    const filteredVehicles = GARAGE_VEHICLES.filter((gv) => {
      if (garageCat === 'all') return true;
      const cat = VEHICLE_PROFILES[gv.id]?.category || '';
      if (garageCat === 'other') return !['Hatchback', 'Sedan', 'Sports Car', 'SUV'].includes(cat);
      return cat === garageCat;
    });

    for (const gv of filteredVehicles) {
      const prof = VEHICLE_PROFILES[gv.id];
      const selected = p.selectedVehicle === gv.id;
      const card = document.createElement('div');
      card.className = `garage-card ${selected ? 'selected' : ''}`;
      card.innerHTML = `
        <div class="mission-top">
          <b>${gv.label}</b>
          <span class="mission-cat">${prof.category} • ${gv.topKmh} km/h</span>
        </div>
        <div class="prop-meta" style="margin-bottom:4px">${gv.gearbox || `${prof.gearRatios.length}-Speed Auto / Manual`} &bull; Mass: ${prof.mass} kg</div>
        <div class="stat-bars">
          <div>Speed <div class="bar-track"><div class="bar-fill rpm" style="width:${gv.speed}%"></div></div></div>
          <div>Accel <div class="bar-track"><div class="bar-fill rpm" style="width:${gv.accel}%"></div></div></div>
          <div>Handling <div class="bar-track"><div class="bar-fill rpm" style="width:${gv.handling}%"></div></div></div>
        </div>
        <button class="garage-act-btn">${selected ? 'Selected' : 'Select Vehicle'}</button>
      `;
      card.querySelector('.garage-act-btn').onclick = () => {
        if (!p.unlockedVehicles.includes(gv.id)) p.unlockedVehicles.push(gv.id);
        progression.selectVehicle(gv.id, p.selectedColor);
        player.setVehicle(gv.id, progression.get().selectedColor);
        onVehicleSelected?.(gv.id, gv.label);
        renderGarage();
        updateHomeStats();
      };
      grid.appendChild(card);
    }

    const swatchRow = document.getElementById('garage-colors');
    swatchRow.innerHTML = '';
    for (const sw of PAINT_SWATCHES) {
      const btn = document.createElement('button');
      btn.className = `swatch-btn ${p.selectedColor === sw.hex ? 'selected' : ''}`;
      btn.style.background = `#${sw.hex.toString(16).padStart(6, '0')}`;
      btn.title = sw.name;
      btn.onclick = () => {
        progression.selectVehicle(p.selectedVehicle, sw.hex);
        player.setBodyColor(sw.hex);
        renderGarage();
      };
      swatchRow.appendChild(btn);
    }
  }

  // Player Profile
  function renderProfile() {
    const p = progression.get();
    document.getElementById('profile-body').innerHTML = `
      <div class="detail-grid">
        <div><b>Level:</b> ${p.level} (${p.xp} / ${progression.xpForNextLevel(p.level)} XP)</div>
        <div><b>Credits:</b> ${p.credits}</div>
        <div><b>Completed Missions:</b> ${p.completedMissions.length} / ${MISSION_DATABASE.length}</div>
        <div><b>Best Score:</b> ${p.bestScore} / 1000</div>
        <div><b>Total Distance:</b> ${(p.distanceMeters / 1000).toFixed(2)} km</div>
        <div><b>Driving Time:</b> ${Math.round(p.drivingSeconds / 60)} min</div>
      </div>
      <h4 style="margin:12px 0 6px">Achievements (${p.achievements.length}/${ACHIEVEMENT_DEFS.length})</h4>
      <div class="ach-list">
        ${ACHIEVEMENT_DEFS.map((a) => {
          const got = p.achievements.includes(a.id);
          return `<div class="ach-item ${got ? 'got' : ''}"><b>${got ? '★ ' : ''}${a.title}</b><small>${a.desc}</small></div>`;
        }).join('')}
      </div>
      <small style="display:block;margin-top:10px;color:var(--ivory-muted)">
        Progress is saved locally in your browser (localStorage).
      </small>
    `;
  }

  // Settings Modal
  function syncSettingsUI() {
    const s = settingsStore.get();
    document.getElementById('set-graphics').value = s.graphics;
    document.getElementById('set-time-of-day').value = s.timeOfDay || 'afternoon';
    const wEl = document.getElementById('set-weather');
    if (wEl) wEl.value = s.weather || 'clear';
    const fx = s.postEffects || { ao: true, bloom: true, dof: true };
    const aoEl = document.getElementById('set-fx-ao');
    if (aoEl) aoEl.checked = fx.ao !== false;
    const blEl = document.getElementById('set-fx-bloom');
    if (blEl) blEl.checked = fx.bloom !== false;
    const dofEl = document.getElementById('set-fx-dof');
    if (dofEl) dofEl.checked = fx.dof !== false;
    document.getElementById('set-traffic').value = s.traffic;
    document.getElementById('set-camera').value = s.camera;
    document.getElementById('set-skip-intro').checked = s.skipIntro;
    document.getElementById('set-audio-muted').checked = s.audio.muted;
    document.getElementById('set-vol-master').value = s.audio.master;
    document.getElementById('set-vol-engine').value = s.audio.engine;
    const tEl = document.getElementById('set-vol-traffic');
    if (tEl) tEl.value = s.audio.traffic ?? 0.45;
    const eEl = document.getElementById('set-vol-env');
    if (eEl) eEl.value = s.audio.environment ?? 0.5;
    const hEl = document.getElementById('set-vol-horn');
    if (hEl) hEl.value = s.audio.horn ?? 0.75;
    document.getElementById('set-vol-music').value = s.audio.music;
    document.getElementById('set-vol-effects').value = s.audio.effects;
  }

  document.getElementById('set-graphics').onchange = (e) => {
    settingsStore.update({ graphics: e.target.value });
    onGraphicsChange?.(e.target.value);
  };
  document.getElementById('btn-replay-tutorial').onclick = () => {
    settingsModal.hidden = true;
    onReplayTutorial?.();
  };
  document.getElementById('set-time-of-day').onchange = (e) => {
    settingsStore.update({ timeOfDay: e.target.value });
    onTimeOfDayChange?.(e.target.value);
  };
  const weatherEl = document.getElementById('set-weather');
  if (weatherEl) {
    weatherEl.onchange = (e) => {
      settingsStore.update({ weather: e.target.value });
      onWeatherChange?.(e.target.value);
    };
  }
  const updateFx = (key, checked) => {
    const prev = settingsStore.get().postEffects || { ao: true, bloom: true, dof: true };
    const next = { ...prev, [key]: checked };
    settingsStore.update({ postEffects: next });
    onPostEffectsChange?.(next);
  };
  const aoEl = document.getElementById('set-fx-ao');
  if (aoEl) aoEl.onchange = (e) => updateFx('ao', e.target.checked);
  const bloomEl = document.getElementById('set-fx-bloom');
  if (bloomEl) bloomEl.onchange = (e) => updateFx('bloom', e.target.checked);
  const dofEl = document.getElementById('set-fx-dof');
  if (dofEl) dofEl.onchange = (e) => updateFx('dof', e.target.checked);
  document.getElementById('set-traffic').onchange = (e) => {
    settingsStore.update({ traffic: e.target.value });
    traffic.setDensity(e.target.value);
  };
  document.getElementById('set-camera').onchange = (e) => {
    settingsStore.update({ camera: e.target.value });
    onSelectCamera?.(e.target.value);
  };
  document.getElementById('set-skip-intro').onchange = (e) =>
    settingsStore.update({ skipIntro: e.target.checked });
  document.getElementById('set-audio-muted').onchange = (e) => {
    settingsStore.updateAudio({ muted: e.target.checked });
    audio.applyVolumes();
  };
  document.getElementById('set-vol-master').oninput = (e) => {
    settingsStore.updateAudio({ master: parseFloat(e.target.value) });
    audio.applyVolumes();
  };
  document.getElementById('set-vol-engine').oninput = (e) => {
    settingsStore.updateAudio({ engine: parseFloat(e.target.value) });
    audio.applyVolumes();
  };
  const trafficVolEl = document.getElementById('set-vol-traffic');
  if (trafficVolEl) {
    trafficVolEl.oninput = (e) => {
      settingsStore.updateAudio({ traffic: parseFloat(e.target.value) });
      audio.applyVolumes();
    };
  }
  const envVolEl = document.getElementById('set-vol-env');
  if (envVolEl) {
    envVolEl.oninput = (e) => {
      settingsStore.updateAudio({ environment: parseFloat(e.target.value) });
      audio.applyVolumes();
    };
  }
  const hornVolEl = document.getElementById('set-vol-horn');
  if (hornVolEl) {
    hornVolEl.oninput = (e) => {
      settingsStore.updateAudio({ horn: parseFloat(e.target.value) });
      audio.applyVolumes();
    };
  }
  document.getElementById('set-vol-music').oninput = (e) => {
    settingsStore.updateAudio({ music: parseFloat(e.target.value) });
    audio.applyVolumes();
  };
  document.getElementById('set-vol-effects').oninput = (e) => {
    settingsStore.updateAudio({ effects: parseFloat(e.target.value) });
    audio.applyVolumes();
  };
  const resetAudioBtn = document.getElementById('btn-reset-audio');
  if (resetAudioBtn) {
    resetAudioBtn.onclick = () => {
      settingsStore.updateAudio({
        muted: false,
        master: 0.75,
        engine: 0.65,
        traffic: 0.45,
        environment: 0.5,
        horn: 0.75,
        music: 0.35,
        effects: 0.8,
      });
      syncFromStore();
      audio.applyVolumes();
    };
  }

  // Home screen button wiring
  document.getElementById('home-start-game').onclick = () => {
    audio.unlock();
    hideHome();
    onStartCareerNext();
  };
  document.getElementById('home-career').onclick = () => {
    audio.unlock();
    renderMissions();
    missionModal.hidden = false;
  };
  document.getElementById('home-free-drive').onclick = () => {
    audio.unlock();
    hideHome();
    onStartFreeDrive();
  };
  document.getElementById('home-city-explore').onclick = () => {
    audio.unlock();
    hideHome();
    onStartCityExploration();
  };
  document.getElementById('home-missions').onclick = () => {
    audio.unlock();
    renderMissions();
    missionModal.hidden = false;
  };
  document.getElementById('home-garage').onclick = () => {
    audio.unlock();
    renderGarage();
    garageModal.hidden = false;
  };
  document.getElementById('home-properties').onclick = () => {
    audio.unlock();
    hideHome();
    onOpenProperties();
  };
  document.getElementById('home-profile').onclick = () => {
    audio.unlock();
    renderProfile();
    profileModal.hidden = false;
  };
  document.getElementById('home-settings').onclick = () => {
    audio.unlock();
    syncSettingsUI();
    settingsModal.hidden = false;
  };

  document.getElementById('btn-close-missions').onclick = () => (missionModal.hidden = true);
  document.getElementById('btn-close-garage').onclick = () => (garageModal.hidden = true);
  document.getElementById('btn-close-profile').onclick = () => (profileModal.hidden = true);
  document.getElementById('btn-close-settings').onclick = () => (settingsModal.hidden = true);

  function showResults({ success, mission, result, timeUsed, reason, newAchievements }) {
    const body = document.getElementById('results-body');
    if (success) {
      body.innerHTML = `
        <div class="brand-badge">MISSION COMPLETED</div>
        <h2 style="margin:8px 0 4px">${mission.title}</h2>
        <div class="rating-badge">Rating: <b>${result.rating}</b> (${result.total}/1000)</div>
        <div class="detail-grid" style="margin:10px 0">
          <div><b>Time:</b> ${timeUsed}s</div>
          <div><b>Base Score:</b> +${result.baseScore}</div>
          <div><b>Checkpoint Bonus:</b> +${result.checkpointBonus}</div>
          <div><b>Time Bonus:</b> +${result.timeBonus}</div>
          <div><b>Safe Driving Bonus:</b> +${result.safeDrivingBonus}</div>
          ${result.parkingAccuracy !== null ? `<div><b>Parking Accuracy:</b> ${result.parkingAccuracy}% (+${result.parkingBonus})</div>` : ''}
          <div><b>Penalties:</b> -${result.collisionPenalties + result.signalPenalties + result.speedingPenalties}</div>
          <div><b>Reward Earned:</b> +${mission.rewardXP} XP &bull; +${mission.rewardCredits} Credits</div>
        </div>
        ${newAchievements?.length ? `<div style="color:var(--gold);font-size:12px;margin-bottom:8px">Achievement Unlocked: ${newAchievements.map((a) => a.title).join(', ')}</div>` : ''}
      `;
    } else {
      body.innerHTML = `
        <div class="brand-badge" style="border-color:var(--danger);color:#ffb3b3">MISSION FAILED</div>
        <h2 style="margin:8px 0 4px">${mission.title}</h2>
        <p style="color:var(--ivory-muted)">${reason || 'Objective not met.'}</p>
      `;
    }
    resultsModal.hidden = false;

    document.getElementById('btn-result-retry').onclick = () => {
      resultsModal.hidden = true;
      onStartMission(mission);
    };
    document.getElementById('btn-result-next').onclick = () => {
      resultsModal.hidden = true;
      onStartCareerNext();
    };
    document.getElementById('btn-result-home').onclick = () => {
      resultsModal.hidden = true;
      showHome();
    };
  }

  return {
    showHome,
    hideHome,
    updateHomeStats,
    openMissions: () => {
      renderMissions();
      missionModal.hidden = false;
    },
    openSettings: () => {
      syncSettingsUI();
      settingsModal.hidden = false;
    },
    showResults,
  };
}
