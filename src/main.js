import './styles/main.css';
import './styles/mobile.css';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { createEngine } from './core/engine.js';
import { createCameraSystem } from './core/cameraSystem.js';
import { buildCity } from './world/cityBuilder.js';
import { createCityExpansion } from './world/cityExpansion.js';
import { createPlacesLayer } from './world/placesLayer.js';
import { getCityCoverageSummary } from './world/cityCoverage.js';
import { createFuelStations } from './features/fuelStations.js';
import { createSimulatedRoadEvents } from './features/roadEvents.js';
import { createAhmedabadLandmarks3D } from './world/ahmedabadLandmarks3D.js';
import { createTrafficInfrastructure } from './world/trafficSignals.js';
import { createPlayerCar } from './entities/playerCar.js';
import { createTrafficSystem } from './entities/traffic.js';
import { setContactShadowLighting } from './entities/contactShadow.js';
import { createPropertyMarkers } from './features/properties.js';
import { createFlatTour } from './features/flatTour.js';
import { createSatelliteGreens } from './features/satelliteGreens.js';
import { createInputManager } from './input/controls.js';
import { createDrivingHud } from './ui/drivingHud.js';
import { localToLatLng, formatLatLng, isWithinPlayableBounds } from './geo/coords.js';
import { createMapLibreBridge } from './geo/mapLibreBridge.js';
import { createPhotonSearch } from './geo/photonSearch.js';
import { createOsrmRouter } from './geo/osrmRouter.js';
import { createRoutePlanner } from './geo/routePlanner.js';
import { createNavigationMinimap } from './geo/navigationMinimap.js';
import { createFullMapOverlay } from './ui/fullMapOverlay.js';
import { createPropertyStore } from './data/propertyStore.js';
import { createDestinationRegistry } from './data/destinationRegistry.js';
import { createDestinationJourney } from './gameplay/destinationJourney.js';
import { createDestinationDiscoveryUI } from './ui/destinationDiscoveryUI.js';
import { createCustomerStore } from './customer/customerStore.js';
import { createCustomerAccountUI } from './ui/customerAccountUI.js';
import { createMobileShell } from './ui/mobileShell.js';
import { createCockpitIndicators } from './ui/cockpitIndicators.js';
import { AHMEDABAD_LANDMARKS, getDistanceKm } from './data/ahmedabadZones.js';
import { trackEvent } from './analytics/eventTracker.js';
import { createPropertyDiscoveryUI } from './ui/propertyDiscoveryUI.js';
import { createGameSettings } from './game/gameSettings.js';
import { createGameStateManager, GAME_STATES } from './game/gameStateManager.js';
import { createAudioManager } from './audio/audioManager.js';
import { createMusicManager } from './audio/MusicManager.js';
import { createVoiceNavigation } from './audio/VoiceNavigation.js';
import { createAudioPanel } from './ui/AudioPanel.js';
import { createTimeOfDayManager } from './graphics/TimeOfDayManager.js';
import { createEnvironmentLighting } from './graphics/EnvironmentLighting.js';
import { createMotionEffects } from './graphics/MotionEffects.js';
import { createPostPipeline } from './graphics/postprocessing/PostPipeline.js';
import { createWeatherSystem } from './graphics/effects/WeatherSystem.js';
import { createWetRoadReflections } from './graphics/reflections/WetRoadReflections.js';
import { createPoliceAI } from './entities/policeAI.js';
import { createIskconBridge } from './world/iskconBridge.js';
import { createRadioManager } from './audio/RadioManager.js';
import { createQualityManager } from './performance/QualityManager.js';
import { createOnboarding } from './ui/Onboarding.js';
import { createPedestrianSystem } from './entities/pedestrians.js';
import { createAhmedabadProps } from './world/ahmedabadProps.js';
import { createIskconShowcase } from './world/iskconShowcase.js';
import { createPlayerAvatar } from './entities/playerAvatar.js';
import { createCharacterSelectUI } from './ui/characterSelectUI.js';
import { createProgressionManager } from './gameplay/progressionManager.js';
import { createScoringSystem } from './gameplay/scoringSystem.js';
import { createDrivingRules } from './gameplay/drivingRules.js';
import { createDestinationGate } from './gameplay/destinationGate.js';
import { createParkingSystem } from './gameplay/parkingSystem.js';
import { createCheckpointManager } from './missions/checkpointManager.js';
import { createMissionManager } from './missions/missionManager.js';
import { MISSION_DATABASE, getMissionStatus } from './missions/missionDatabase.js';
import { createGameScreens } from './ui/gameScreens.js';

const $ = (id) => document.getElementById(id);

async function init() {
  const loadingBar = $('loading-bar');
  const loadingStatus = $('loading-status');

  try {
    loadingBar.style.width = '25%';
    loadingStatus.textContent = 'Fetching Bodakdev OpenStreetMap geometry...';
    const [res, metaRes] = await Promise.all([
      fetch('/data/bodakdev.json'),
      fetch('/data/bodakdev_osm_meta.json').catch(() => null),
    ]);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const osmMeta = metaRes && metaRes.ok ? await metaRes.json() : null;

    loadingBar.style.width = '55%';
    loadingStatus.textContent = 'Building chunked 3D city environment...';

    const settingsStore = createGameSettings();
    const gsm = createGameStateManager(GAME_STATES.HOME);
    const progression = createProgressionManager();
    const audio = createAudioManager(settingsStore);
    const musicManager = createMusicManager(audio);
    let subtitleTimer = null;
    const voiceNav = createVoiceNavigation({
      settingsStore,
      musicManager,
      onSubtitle: (text) => {
        const sub = $('voice-subtitle');
        if (!sub) return;
        sub.textContent = text;
        sub.hidden = false;
        clearTimeout(subtitleTimer);
        subtitleTimer = setTimeout(() => {
          sub.hidden = true;
        }, 3200);
      },
    });
    let audioPanel = null;
    const radioManager = createRadioManager({
      musicManager,
      hostElementId: 'yt-player-host',
      onStatus: (msg) => {
        const rs = $('radio-status');
        if (rs) rs.textContent = msg;
      },
      onChange: () => audioPanel?.sync(),
    });
    audioPanel = createAudioPanel({ radioManager, musicManager, voiceNav });

    const { renderer, camera, cityScene, sunLight, updateSunTarget } = createEngine();
    const environmentLighting = createEnvironmentLighting({ renderer, scene: cityScene });
    const qualityManager = createQualityManager({ renderer, sunLight, environmentLighting });
    qualityManager.apply(settingsStore.get().graphics || qualityManager.detectRecommended());
    const city = buildCity(cityScene, data, osmMeta);
    const landmarks3D = createAhmedabadLandmarks3D(cityScene, city.solid);
    const iskconBridge = createIskconBridge(cityScene, city.paths, city.materials.asphalt);
    window.__vrahmRoadWeather = {
      setWet: (enabled) => city.materials.setWetMode(enabled),
      isWet: () => city.materials.isWetMode(),
      getWetness: () => city.materials.getWetness(),
    };
    const weatherSystem = createWeatherSystem({ scene: cityScene, cityMaterials: city.materials });
    if (settingsStore.get().weather) {
      weatherSystem.setMode(settingsStore.get().weather);
    }
    window.__vrahmWeather = weatherSystem;
    const wetRoadReflections = createWetRoadReflections({ renderer, scene: cityScene });
    window.__vrahmWetReflections = wetRoadReflections;
    const iskconShowcase = createIskconShowcase(cityScene, city.paths, city.solid);
    const ahmedabadProps = createAhmedabadProps(cityScene, city.paths, city.solid);
    const timeOfDay = createTimeOfDayManager({
      scene: cityScene,
      sunLight,
      cityMaterials: city.materials,
      renderer,
      environmentLighting,
    });
    timeOfDay.setMode(settingsStore.get().timeOfDay || 'afternoon');
    window.__vrahmTimeOfDay = timeOfDay;
    const signals = createTrafficInfrastructure(cityScene, city.paths, city.nodes);
    const fuelStations = createFuelStations(cityScene, data.t || []);
    const roadEvents = createSimulatedRoadEvents(cityScene, city.paths, city.solid);
    window.__vrahmFuel = fuelStations;
    window.__vrahmRoadEvents = roadEvents;
    const camSys = createCameraSystem(camera);
    const motionEffects = createMotionEffects();
    const postPipeline = createPostPipeline({ renderer, scene: cityScene, camera });
    const initFx = settingsStore.get().postEffects || { ao: true, bloom: true, dof: true };
    postPipeline.setAoEnabled(initFx.ao !== false);
    postPipeline.setBloomEnabled(initFx.bloom !== false);
    postPipeline.setDofEnabled(initFx.dof !== false);
    window.__vrahmPost = postPipeline;
    window.addEventListener('resize', () => {
      const vv = window.visualViewport;
      const rw = vv ? vv.width : window.innerWidth;
      const rh = vv ? vv.height : window.innerHeight;
      postPipeline.setSize(rw, rh);
      wetRoadReflections.setSize(rw, rh);
    });
    const syncEffectsQuality = () => {
      const fx = qualityManager.getEffectsEnabled();
      camSys.setEffectsEnabled(fx);
      motionEffects.setEnabled(fx);
      postPipeline.setQualityMode(qualityManager.getPresetName());
      weatherSystem.setQualityMode(qualityManager.getPresetName());
      wetRoadReflections.setQualityMode(qualityManager.getPresetName());
      player.setParticleQuality?.(qualityManager.getPresetName());
    };
    window.__vrahmQuality = qualityManager;
    window.__vrahmPerf = {
      getStats: () => ({
        quality: qualityManager.getPresetName(),
        calls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
        textures: renderer.info.memory.textures,
        geometries: renderer.info.memory.geometries,
        rainParticles: weatherSystem.getState().rainIntensity > 0 ? cityScene.getObjectByName('weather-rain-streaks')?.count || 0 : 0,
        vehicleParticles: cityScene.getObjectByName('vehicle-instanced-particles')?.count || 0,
        aoEnabled: postPipeline.isAoEnabled(),
        volumetricEnabled: postPipeline.isVolumetricEnabled(),
        dofEnabled: postPipeline.isDofEnabled(),
        bloomEnabled: postPipeline.isBloomEnabled(),
        colorGradeEnabled: postPipeline.isColorGradeEnabled(),
        wetReflectorActive: wetRoadReflections.isActive(),
      }),
    };

    loadingBar.style.width = '80%';
    loadingStatus.textContent = 'Initializing vehicles, missions & property discovery...';

    const pData = progression.get();
    const player = createPlayerCar(
      cityScene,
      city.paths,
      pData.selectedVehicle,
      pData.selectedColor
    );
    window.__vrahmPhysicsDebug = () => player.getDebugState?.();
    syncEffectsQuality();
    const avatar = createPlayerAvatar(cityScene, player);
    const charUI = createCharacterSelectUI({
      onSelectCharacter: (charId) => avatar.applyCharacter(charId),
    });
    $('home-characters').onclick = () => {
      audio.unlock();
      charUI.open();
    };
    const traffic = createTrafficSystem(
      cityScene,
      city.paths,
      city.nodes,
      player.pool,
      signals,
      city.solid,
      iskconBridge
    );
    traffic.setDensity(settingsStore.get().traffic);
    const pedestrians = createPedestrianSystem(cityScene, city.paths, city.solid);
    pedestrians.setDensity(settingsStore.get().traffic);
    const policeAI = createPoliceAI(cityScene, player.pool, city.nodes);
    radioManager.setVehicle(pData.selectedVehicle, { isInitial: true });

    const propertyStore = createPropertyStore();
    const customerStore = createCustomerStore();
    const properties = createPropertyMarkers(
      cityScene,
      propertyStore,
      player.pool,
      city.solid,
      city.isOnRoad
    );
    propertyStore.loadVerifiedProjects();

    const flatTour = createFlatTour();
    let satelliteGreens = null;
    let cityExpansion = null;
    let placesLayer = null;
    createSatelliteGreens(cityScene)
      .then((sg) => {
        satelliteGreens = sg;
      })
      .catch((err) => console.warn('[SatelliteGreens] init error:', err));
    createCityExpansion(cityScene, { existingOsmMeta: osmMeta, city })
      .then((ce) => {
        cityExpansion = ce;
        placesLayer = createPlacesLayer(
          cityScene,
          ce.places,
          (x, z) => city.findBuildingAt(x, z) || ce.findBuildingAt(x, z)
        );
        destinationRegistry?.setExpandedPlaces(ce.places);
        $('hud-stats').textContent =
          `${city.stats.buildings + ce.buildings.length} buildings • ${city.stats.roads + ce.expandedPaths.length} roads • ${ce.places.length} places`;
      })
      .catch((err) => console.warn('[CityExpansion] init error:', err));
    window.__vrahmCoverage = () => getCityCoverageSummary({ city, cityExpansion });
    const worldSolid = (x, z) =>
      city.solid(x, z) ||
      Boolean(satelliteGreens?.hits(x, z)) ||
      Boolean(cityExpansion?.solid(x, z));
    const hud = createDrivingHud();
    const routePlanner = createRoutePlanner(
      cityScene,
      city.paths,
      city.nodes,
      data.t || [],
      iskconBridge
    );
    const navMinimap = createNavigationMinimap($('mob-minimap-canvas'), city.paths);
    const mobMinimapModeBtn = $('mob-minimap-mode');
    if (mobMinimapModeBtn) {
      mobMinimapModeBtn.onclick = (e) => {
        e.stopPropagation();
        const isNorth = navMinimap.toggleNorthUp();
        mobMinimapModeBtn.textContent = isNorth ? 'N↑' : 'HDG';
      };
    }
    let fullMap = null;
    const mobMinimapWrap = $('mob-minimap-wrap');
    if (mobMinimapWrap) {
      mobMinimapWrap.onclick = () => {
        if (fullMap) fullMap.open();
        else {
          $('geo-drawer').hidden = false;
          setTimeout(() => mapLibre.resize(), 80);
        }
      };
    }
    const mapLibre = createMapLibreBridge($('gps-map-box'));
    const photonSearch = createPhotonSearch();
    const osrmRouter = createOsrmRouter();
    mapLibre.initMap();
    $('gmaps-status').textContent = mapLibre.getStatus();
    $('btn-toggle-gps').onclick = () => {
      const box = $('gps-map-box');
      box.hidden = !box.hidden;
      if (!box.hidden) mapLibre.resize();
    };

    const scoring = createScoringSystem();
    const gate = createDestinationGate(cityScene);
    const parking = createParkingSystem(cityScene);
    const checkpoints = createCheckpointManager(cityScene);

    let feedbackTimer = null;
    function showFeedback(text, kind = 'info') {
      const el = $('mh-feedback');
      if (!el) return;
      el.textContent = text;
      el.className = `mh-feedback ${kind}`;
      el.hidden = false;
      clearTimeout(feedbackTimer);
      feedbackTimer = setTimeout(() => {
        el.hidden = true;
      }, 2400);
    }

    const drivingRules = createDrivingRules({
      scoring,
      signals,
      audio,
      onFeedback: (msg, kind) => {
        showFeedback(msg, kind);
        hud.showPenalty(msg);
      },
    });

    const orbit = new OrbitControls(camera, renderer.domElement);
    orbit.enabled = false;
    orbit.maxPolarAngle = 1.45;

    let legacyViewMode = 'drive'; // 'drive' | 'map' | 'flat'
    let introTimer = 0;
    let countdownTimer = 0;
    let lastCountdownInt = 4;

    let mobileShell = null;
    function syncGameplayUI(showDriveHud, showMissionHud = false) {
      if (showDriveHud) $('home-screen').hidden = true;
      $('hud-panel').hidden = !showDriveHud;
      $('minimap-panel').hidden = !showDriveHud;
      $('dashboard-hud').hidden = !showDriveHud;
      $('touch-controls').hidden = !showDriveHud;
      $('mission-hud').hidden = !showMissionHud;
      mobileShell?.setDrivingMode(showDriveHud);
    }

    let screens = null;
    const onboarding = createOnboarding({
      onFinish: () => {
        if (gsm.getState() === GAME_STATES.HOME) screens.showHome();
      },
    });
    const missionManager = createMissionManager({
      player,
      routePlanner,
      checkpoints,
      gate,
      parking,
      scoring,
      traffic,
      audio,
      onFeedback: showFeedback,
      onComplete: (mission, result, timeUsed) => {
        gsm.setState(GAME_STATES.MISSION_COMPLETED);
        syncGameplayUI(false, false);
        audio.updateEngine(0, false);
        progression.addReward(mission.rewardXP, mission.rewardCredits);
        voiceNav.speak('Mission completed. Excellent driving!', { priority: 'high' });
        const newAchievements = progression.recordMissionResult({
          missionId: mission.missionId,
          score: result.total,
          rating: result.rating,
          collisions: result.collisions,
          parkingAccuracy: result.parkingAccuracy ?? 0,
        });
        if (newAchievements.length) audio.playAchievement();
        screens.showResults({
          success: true,
          mission,
          result,
          timeUsed,
          newAchievements,
        });
      },
      onFail: (mission, reason) => {
        gsm.setState(GAME_STATES.MISSION_FAILED);
        syncGameplayUI(false, false);
        audio.updateEngine(0, false);
        screens.showResults({ success: false, mission, reason });
      },
    });

    function beginMissionFlow(mission) {
      audio.unlock();
      drivingRules.setRuleMode('CAREER');
      legacyViewMode = 'drive';
      orbit.enabled = false;
      missionManager.startMission(mission);
      voiceNav.speak(`Starting ${mission.title}. Drive safely.`, { priority: 'high' });
      $('mh-title').textContent = mission.title;
      $('intro-mission-title').textContent = mission.title;
      $('intro-mission-desc').textContent = `${mission.startLocation.name} → ${mission.destination.name}`;

      if (settingsStore.get().skipIntro) {
        gsm.setState(GAME_STATES.PLAYING);
        syncGameplayUI(true, true);
        camSys.snapToCar(player.mesh, player.anchors, player.profile);
      } else {
        introTimer = 2.2;
        countdownTimer = 3.2;
        lastCountdownInt = 4;
        $('intro-overlay').hidden = false;
        $('countdown-text').hidden = true;
        syncGameplayUI(false, false);
        gsm.setState(GAME_STATES.CINEMATIC);
      }
    }

    $('btn-skip-intro').onclick = () => {
      $('intro-overlay').hidden = true;
      gsm.setState(GAME_STATES.PLAYING);
      syncGameplayUI(true, Boolean(missionManager.getActiveMission()));
      camSys.snapToCar(player.mesh, player.anchors, player.profile);
    };

    function enterFreeDrive(withExploreMap = false) {
      audio.unlock();
      drivingRules.setRuleMode('FREE_DRIVE');
      missionManager.stopMission();
      legacyViewMode = withExploreMap ? 'map' : 'drive';
      orbit.enabled = withExploreMap;
      gsm.setState(withExploreMap ? GAME_STATES.CITY_EXPLORATION : GAME_STATES.FREE_DRIVE);
      syncGameplayUI(!withExploreMap, false);
      $('hud-panel').hidden = false;
      $('btn-map').textContent = withExploreMap ? 'Back to Car' : 'Overview Map';
      if (withExploreMap) {
        camera.position.set(player.mesh.position.x, 900, player.mesh.position.z + 900);
        orbit.target.copy(player.mesh.position);
      } else {
        camSys.snapToCar(player.mesh, player.anchors, player.profile);
        setTimeout(() => mapLibre.resize(), 60);
      }
    }

    screens = createGameScreens({
      progression,
      settingsStore,
      audio,
      traffic,
      player,
      onStartCareerNext: () => {
        const done = progression.get().completedMissions;
        const next =
          MISSION_DATABASE.find(
            (m) => getMissionStatus(m, done) === 'Available'
          ) || MISSION_DATABASE[0];
        beginMissionFlow(next);
      },
      onStartMission: beginMissionFlow,
      onStartFreeDrive: () => enterFreeDrive(false),
      onStartCityExploration: () => enterFreeDrive(true),
      onOpenProperties: () => {
        enterFreeDrive(false);
        propUI.openDiscovery();
      },
      onSelectCamera: (camId) => {
        camSys.setMode(camId);
        $('hud-cam-label').textContent = camSys.getMode().label;
      },
      onTimeOfDayChange: (mode) => timeOfDay.setMode(mode),
      onWeatherChange: (mode) => weatherSystem.setMode(mode),
      onPostEffectsChange: (fx) => {
        postPipeline.setAoEnabled(fx.ao !== false);
        postPipeline.setBloomEnabled(fx.bloom !== false);
        postPipeline.setDofEnabled(fx.dof !== false);
      },
      onGraphicsChange: (preset) => {
        qualityManager.apply(preset);
        syncEffectsQuality();
      },
      onReplayTutorial: () => onboarding.open(true),
      onVehicleSelected: (vehId) => {
        radioManager.setVehicle(vehId);
        audioPanel?.sync();
        camSys.snapToCar(player.mesh, player.anchors, player.profile);
      },
    });

    function togglePause(force) {
      const st = gsm.getState();
      if (st === GAME_STATES.HOME || st === GAME_STATES.FLAT_TOUR) return;
      const shouldPause = typeof force === 'boolean' ? force : st !== GAME_STATES.PAUSED;
      if (shouldPause) {
        gsm.setState(GAME_STATES.PAUSED, { returnTo: st });
        $('pause-modal').hidden = false;
        audio.updateEngine(0, false);
        radioManager.pauseForGame();
      } else {
        const target = missionManager.getActiveMission()
          ? GAME_STATES.PLAYING
          : GAME_STATES.FREE_DRIVE;
        gsm.setState(target);
        $('pause-modal').hidden = true;
        radioManager.resumeFromGame();
      }
    }

    function switchCamera() {
      if (legacyViewMode !== 'drive') return;
      const next = camSys.cycleMode();
      $('hud-cam-label').textContent = next.label;
    }

    let currentIndicator = null;
    let currentTransMode = 'AUTO';
    let driftEnabled = false;
    function toggleDrift() {
      driftEnabled = !driftEnabled;
      player.setDriftMode(driftEnabled);
      $('hud-drift-label').textContent = driftEnabled ? 'ON' : 'OFF';
      $('btn-drift').classList.toggle('selected', driftEnabled);
      showFeedback(driftEnabled ? 'Drift Mode: ON (Z)' : 'Drift Mode: OFF', 'info');
    }
    $('btn-drift').onclick = toggleDrift;
    $('touch-drift-btn').onclick = toggleDrift;

    function toggleTransmission() {
      currentTransMode = currentTransMode === 'AUTO' ? 'MANUAL' : 'AUTO';
      player.setTransmissionMode(currentTransMode);
      $('hud-trans-mode').textContent = currentTransMode;
      showFeedback(`Transmission: ${currentTransMode}`, 'info');
    }
    $('hud-trans-mode').onclick = toggleTransmission;
    $('touch-gear-up').onclick = () => player.shiftUp();
    $('touch-gear-down').onclick = () => player.shiftDown();

    function toggleVehicleSeat(forceMobileSnap = false) {
      if (legacyViewMode !== 'drive' || !gsm.isDrivingActive()) return;
      if (avatar.isInVehicle()) {
        if (Math.abs(player.mesh.userData?.lastSpeedKmh || 0) > 8) {
          showFeedback('Stop the car before exiting!', 'warn');
          return;
        }
        avatar.exitVehicle(worldSolid);
        $('btn-toggle-car').textContent = 'Enter Car (F)';
        $('touch-exit-btn').textContent = 'ENTER';
        if ($('mob-ext-exit')) $('mob-ext-exit').textContent = 'Enter Car';
        if ($('mob-enter-car-btn')) $('mob-enter-car-btn').hidden = false;
        showFeedback('On Foot: Tap ENTER CAR to get back in!', 'info');
      } else {
        if (avatar.enterVehicle(forceMobileSnap)) {
          $('btn-toggle-car').textContent = 'Exit Car (F)';
          $('touch-exit-btn').textContent = 'EXIT';
          if ($('mob-ext-exit')) $('mob-ext-exit').textContent = 'Exit Car';
          if ($('mob-enter-car-btn')) $('mob-enter-car-btn').hidden = true;
          camSys.snapToCar(player.mesh, player.anchors, player.profile);
        } else {
          showFeedback('Walk closer to the car to enter!', 'warn');
        }
      }
    }
    $('btn-toggle-car').onclick = () => toggleVehicleSeat(false);
    $('touch-exit-btn').onclick = () => toggleVehicleSeat(true);
    if ($('mob-enter-car-btn')) {
      const enterTap = (e) => {
        if (e.cancelable) e.preventDefault();
        toggleVehicleSeat(true);
      };
      $('mob-enter-car-btn').addEventListener('touchstart', enterTap, { passive: false });
      $('mob-enter-car-btn').onclick = enterTap;
    }

    const input = createInputManager({
      onCamera: switchCamera,
      onGearUp: () => player.shiftUp(),
      onGearDown: () => player.shiftDown(),
      onToggleTransmission: toggleTransmission,
      onToggleDrift: toggleDrift,
      onToggleVehicle: toggleVehicleSeat,
      onReset: () => {
        if (gsm.isDrivingActive()) {
          player.reset();
          audio.playReset();
        }
      },
      onIndicator: (mode) => {
        audio.unlock();
        currentIndicator = currentIndicator === mode ? null : mode;
        audio.setIndicator(currentIndicator);
        $('mob-sig-left')?.classList.toggle('on', currentIndicator === 'left');
        $('mob-sig-right')?.classList.toggle('on', currentIndicator === 'right');
        $('mob-sig-hazard')?.classList.toggle('on', currentIndicator === 'hazard');
        showFeedback(
          currentIndicator
            ? `Indicator: ${currentIndicator.toUpperCase()}`
            : 'Indicators Off',
          'info'
        );
      },
      onHeadlights: () => {
        const order = ['auto', 'low', 'high', 'off'];
        const cur = player.getHeadlightMode();
        const next = order[(order.indexOf(cur) + 1) % order.length];
        player.setHeadlightMode(next);
        $('mob-lights-btn')?.classList.toggle('on', next === 'low' || next === 'high');
        showFeedback(`Headlights: ${next.toUpperCase()}`, 'info');
      },
      onPause: () => togglePause(),
      onHorn: (active) => {
        audio.unlock();
        audio.setHorn(active, player.profile?.id);
        hud.showHorn(active);
      },
    });

    // Global M shortcut for music toggle
    window.addEventListener('keydown', (ev) => {
      if (ev.key.toLowerCase() === 'm' && !ev.repeat) {
        audio.unlock();
        radioManager.togglePlay();
        audioPanel?.sync();
      }
    });

    const cockpitIndicators = createCockpitIndicators($('mob-cluster-warns'));
    const sigClick = (m) => {
      audio.unlock();
      currentIndicator = currentIndicator === m ? null : m;
      audio.setIndicator(currentIndicator);
      $('mob-sig-left')?.classList.toggle('on', currentIndicator === 'left');
      $('mob-sig-right')?.classList.toggle('on', currentIndicator === 'right');
      $('mob-sig-hazard')?.classList.toggle('on', currentIndicator === 'hazard');
    };
    if ($('mob-sig-left')) $('mob-sig-left').onclick = () => sigClick('left');
    if ($('mob-sig-right')) $('mob-sig-right').onclick = () => sigClick('right');
    if ($('mob-sig-hazard')) $('mob-sig-hazard').onclick = () => sigClick('hazard');
    if ($('mob-lights-btn')) {
      $('mob-lights-btn').onclick = () => {
        const order = ['auto', 'low', 'high', 'off'];
        const cur = player.getHeadlightMode();
        const next = order[(order.indexOf(cur) + 1) % order.length];
        player.setHeadlightMode(next);
        $('mob-lights-btn').classList.toggle('on', next === 'low' || next === 'high');
        showFeedback(`Headlights: ${next.toUpperCase()}`, 'info');
      };
    }
    const bindGearTap = (el, fn) => {
      if (!el) return;
      let lastTap = 0;
      const fire = (e) => {
        if (e?.cancelable) e.preventDefault();
        const nowTap = performance.now();
        if (nowTap - lastTap < 160) return;
        lastTap = nowTap;
        fn();
      };
      el.addEventListener('touchstart', fire, { passive: false });
      el.addEventListener('click', fire);
    };
    bindGearTap($('gear-btn-rev'), () => {
      if (!player.setReverseGear()) {
        showFeedback('Slow down before engaging Reverse (R)', 'warn');
      }
    });
    bindGearTap($('gear-btn-down'), () => player.shiftDown());
    bindGearTap($('gear-btn-up'), () => player.shiftUp());

    function syncControlModeUI() {
      const cs = input.getControlSettings();
      const isEasy = cs.mobileMode === 'buttons';
      const lbl = $('mp-ctrl-mode-label');
      const swBtn = $('mp-ctrl-mode-switch');
      if (lbl) lbl.textContent = isEasy ? 'CURRENT MODE: EASY BUTTON CONTROLS' : 'CURRENT MODE: REALISTIC COCKPIT';
      if (swBtn) swBtn.textContent = isEasy ? 'SWITCH TO REALISTIC COCKPIT' : 'SWITCH TO EASY CONTROLS';
      if ($('set-ctrl-mode')) $('set-ctrl-mode').value = cs.mobileMode;
      if ($('set-ctrl-sens')) $('set-ctrl-sens').value = String(cs.steerSensitivity);
      if ($('set-ctrl-return')) $('set-ctrl-return').value = String(cs.wheelReturnSpeed);
      if ($('set-ctrl-size')) $('set-ctrl-size').value = cs.buttonSize;
      if ($('set-ctrl-opacity')) $('set-ctrl-opacity').value = String(cs.controlOpacity);
      if ($('set-ctrl-hand')) $('set-ctrl-hand').value = cs.handedness;
      if ($('set-ctrl-hb')) $('set-ctrl-hb').value = cs.handbrakeMode;
      if ($('set-ctrl-assist')) $('set-ctrl-assist').checked = Boolean(cs.steeringAssist);
      if ($('set-ctrl-vibe')) $('set-ctrl-vibe').checked = Boolean(cs.vibration);
    }
    syncControlModeUI();

    if ($('mp-ctrl-mode-switch')) {
      $('mp-ctrl-mode-switch').onclick = () => {
        const cur = input.getMobileMode();
        const next = cur === 'buttons' ? 'wheel' : 'buttons';
        input.setMobileMode(next);
        syncControlModeUI();
        showFeedback(
          next === 'buttons' ? 'Switched to Easy Button Controls' : 'Switched to Realistic Cockpit',
          'info'
        );
      };
    }

    if ($('set-ctrl-mode')) $('set-ctrl-mode').onchange = (e) => { input.setMobileMode(e.target.value); syncControlModeUI(); };
    if ($('set-ctrl-sens')) $('set-ctrl-sens').onchange = (e) => input.updateControlSettings({ steerSensitivity: Number(e.target.value) });
    if ($('set-ctrl-return')) $('set-ctrl-return').onchange = (e) => input.updateControlSettings({ wheelReturnSpeed: Number(e.target.value) });
    if ($('set-ctrl-size')) $('set-ctrl-size').onchange = (e) => input.updateControlSettings({ buttonSize: e.target.value });
    if ($('set-ctrl-opacity')) $('set-ctrl-opacity').oninput = (e) => input.updateControlSettings({ controlOpacity: Number(e.target.value) });
    if ($('set-ctrl-hand')) $('set-ctrl-hand').onchange = (e) => input.updateControlSettings({ handedness: e.target.value });
    if ($('set-ctrl-hb')) $('set-ctrl-hb').onchange = (e) => input.updateControlSettings({ handbrakeMode: e.target.value });
    if ($('set-ctrl-assist')) $('set-ctrl-assist').onchange = (e) => input.updateControlSettings({ steeringAssist: e.target.checked });
    if ($('set-ctrl-vibe')) $('set-ctrl-vibe').onchange = (e) => input.updateControlSettings({ vibration: e.target.checked });

    function setLegacyMode(nextMode) {
      legacyViewMode = nextMode;
      orbit.enabled = nextMode === 'map';
      $('touch-controls').hidden = nextMode !== 'drive';
      $('dashboard-hud').hidden = nextMode !== 'drive';
      $('minimap-panel').hidden = nextMode !== 'drive';
      $('btn-leave-flat').hidden = nextMode !== 'flat';
      $('walkthrough-hud').hidden = nextMode !== 'flat';
      $('btn-map').hidden = nextMode === 'flat';
      $('btn-cam').hidden = nextMode !== 'drive';
      if (nextMode !== 'map' && exploreBar) exploreBar.hidden = true;
      $('property-card').hidden = true;
      $('btn-map').textContent = nextMode === 'map' ? 'Back to Car' : 'Overview Map';

      if (nextMode === 'map') {
        camera.position.set(player.mesh.position.x, 900, player.mesh.position.z + 900);
        orbit.target.copy(player.mesh.position);
      } else if (nextMode === 'drive') {
        camSys.snapToCar(player.mesh, player.anchors, player.profile);
        setTimeout(() => mapLibre.resize(), 60);
      } else if (nextMode === 'flat') {
        gsm.setState(GAME_STATES.FLAT_TOUR);
        flatTour.resetPose();
        renderFlatTourUi();
      }
    }

    function renderFlatTourUi() {
      const wtBadge = $('wt-badge');
      if (wtBadge) {
        const sample = flatTour.isUsingSampleDemo();
        const wtMode = flatTour.isWalkthroughMode();
        wtBadge.className = sample || wtMode ? 'badge-demo' : 'badge-verified';
        wtBadge.textContent = wtMode
          ? 'DEMO / UNVERIFIED — 3BHK INTERIOR'
          : sample
            ? 'SAMPLE DEMONSTRATION INTERIOR'
            : 'BUILDER 3D INTERIOR';
      }
      const wtRooms = $('wt-rooms');
      if (wtRooms) {
        wtRooms.innerHTML = flatTour.getRooms()
          .map((r) => `<button class="mini-btn" data-wt-room="${r.id}" style="width:auto;padding:3px 8px;font-size:10px">${r.label}</button>`)
          .join('');
        wtRooms.querySelectorAll('[data-wt-room]').forEach((b) => {
          b.onclick = () => flatTour.goToRoom(b.dataset.wtRoom);
        });
      }
    }

    $('btn-map').onclick = () => (fullMap ? fullMap.open() : setLegacyMode(legacyViewMode === 'map' ? 'drive' : 'map'));
    $('btn-leave-flat').onclick = () => {
      flatTour.unloadInterior();
      gsm.setState(missionManager.getActiveMission() ? GAME_STATES.PLAYING : GAME_STATES.FREE_DRIVE);
      setLegacyMode('drive');
    };
    // HUD Sky (MORN / DAY / GOLDEN / SUNSET / DUSK / NIGHT / AUTO) quick toggle
    const SKY_MODES = [
      { id: 'morning', label: 'MORN' },
      { id: 'afternoon', label: 'DAY' },
      { id: 'golden_hour', label: 'GOLDEN' },
      { id: 'sunset', label: 'SUNSET' },
      { id: 'evening', label: 'DUSK' },
      { id: 'night', label: 'NIGHT' },
      { id: 'dynamic', label: 'AUTO' },
    ];
    let skyIdx = SKY_MODES.findIndex((s) => s.id === (settingsStore.get().timeOfDay || 'afternoon'));
    if (skyIdx < 0) skyIdx = 0;
    $('hud-sky-label').textContent = SKY_MODES[skyIdx].label;
    $('btn-sky').onclick = () => {
      skyIdx = (skyIdx + 1) % SKY_MODES.length;
      const next = SKY_MODES[skyIdx];
      timeOfDay.setMode(next.id);
      settingsStore.update({ timeOfDay: next.id });
      $('hud-sky-label').textContent = next.label;
    };
    $('touch-cam-btn').onclick = switchCamera;
    $('btn-pause').onclick = () => togglePause(true);
    $('btn-resume').onclick = () => togglePause(false);
    $('btn-restart-car').onclick = () => {
      const m = missionManager.getActiveMission();
      $('pause-modal').hidden = true;
      if (m) beginMissionFlow(m);
      else {
        player.reset();
        togglePause(false);
      }
    };
    $('btn-pause-cam').onclick = () => {
      switchCamera();
      togglePause(false);
    };
    $('btn-pause-settings').onclick = () => {
      $('pause-modal').hidden = true;
      screens.openSettings();
    };
    $('btn-exit-home').onclick = () => {
      $('pause-modal').hidden = true;
      missionManager.stopMission();
      syncGameplayUI(false, false);
      gsm.setState(GAME_STATES.HOME);
      screens.showHome();
    };

    const steerSlider = $('steer-sensitivity');
    const steerVal = $('steer-val');
    steerSlider.value = String(input.getSensitivity());
    steerVal.textContent = `${input.getSensitivity().toFixed(1)}x`;
    steerSlider.oninput = () => {
      const v = parseFloat(steerSlider.value);
      input.setSensitivity(v);
      steerVal.textContent = `${v.toFixed(1)}x`;
    };

    const densityBtns = document.querySelectorAll('.density-btn');
    const syncDensityUI = () => {
      const current = traffic.getDensity();
      densityBtns.forEach((b) => b.classList.toggle('selected', b.dataset.density === current));
    };
    syncDensityUI();
    densityBtns.forEach((b) => {
      b.onclick = () => {
        traffic.setDensity(b.dataset.density);
        pedestrians.setDensity(b.dataset.density);
        settingsStore.update({ traffic: b.dataset.density });
        syncDensityUI();
      };
    });

    // Mobile control mode (Buttons / Wheel / Gyro)
    const mmBtns = document.querySelectorAll('.mobile-mode-btn');
    const syncMobileModeUI = () => {
      const m = input.getMobileMode();
      mmBtns.forEach((b) => b.classList.toggle('selected', b.dataset.mm === m));
      $('btn-gyro-cal').hidden = m !== 'gyro';
    };
    input.setMobileMode(input.getMobileMode());
    syncMobileModeUI();
    mmBtns.forEach((b) => {
      b.onclick = async () => {
        const mode = b.dataset.mm;
        if (mode === 'gyro') {
          const res = await input.enableGyro();
          $('gyro-status').textContent = res.ok ? 'Gyro active! Tilt phone to steer.' : res.reason;
          if (!res.ok) return;
        } else {
          $('gyro-status').textContent = '';
        }
        input.setMobileMode(mode);
        syncMobileModeUI();
      };
    });
    $('btn-gyro-cal').onclick = () => {
      input.calibrateGyro();
      $('gyro-status').textContent = 'Gyro center calibrated.';
    };

    // Driving Rule Mode (Free Drive / City Drive)
    const rmBtns = document.querySelectorAll('.rule-mode-btn');
    const syncRuleUI = () => {
      const r = drivingRules.getRuleMode();
      rmBtns.forEach((b) => b.classList.toggle('selected', b.dataset.rm === r));
    };
    syncRuleUI();
    rmBtns.forEach((b) => {
      b.onclick = () => {
        drivingRules.setRuleMode(b.dataset.rm);
        syncRuleUI();
      };
    });

    // Gujarati Radio modal wiring
    const radioList = $('radio-station-list');
    radioList.innerHTML = radioManager.stations
      .map(
        (s) => `
      <div class="geo-item">
        <div class="geo-item-info"><b>${s.name}</b><small>${s.category}</small></div>
        <button class="mini-btn" data-st="${s.id}">Tune</button>
      </div>`
      )
      .join('');
    radioList.querySelectorAll('[data-st]').forEach((btn) => {
      btn.onclick = () => {
        audio.unlock();
        radioManager.selectStation(btn.dataset.st);
        audioPanel.sync();
      };
    });
    $('btn-radio').onclick = () => ($('radio-modal').hidden = false);
    $('btn-close-radio').onclick = () => ($('radio-modal').hidden = true);
    $('radio-play').onclick = () => {
      audio.unlock();
      radioManager.togglePlay();
      audioPanel.sync();
    };
    $('radio-next').onclick = () => {
      audio.unlock();
      radioManager.nextStation();
      audioPanel.sync();
    };
    $('radio-prev').onclick = () => {
      audio.unlock();
      radioManager.prevStation();
      audioPanel.sync();
    };
    $('btn-load-yt').onclick = () => {
      const custom = $('yt-custom-url')?.value || '';
      const res = radioManager.loadCustomVideo(custom);
      if (res.ok) {
        $('radio-modal').hidden = true;
        const dock = $('yt-player-dock');
        if (dock) dock.classList.remove('yt-collapsed');
      }
      audioPanel?.sync();
    };

    $('btn-cam').onclick = switchCamera;
    const destinationRegistry = createDestinationRegistry(propertyStore);
    let destUI = null;
    const destJourney = createDestinationJourney({
      routePlanner,
      destinationRegistry,
      onRouteReady: (res, dest) => {
        mapLibre.drawRoutePolyline(res?.latLngPoints || []);
        fullMap?.drawRoute(res?.latLngPoints || []);
        if (!res?.playable) {
          showFeedback(res?.reason || `${dest.name} is outside 3D playable bounds`, 'warn');
        }
      },
      onArrived: (dest) => {
        mapLibre.drawRoutePolyline([]);
        fullMap?.drawRoute([]);
        $('hud-route').hidden = true;
        const turnBanner = $('gps-turn-banner');
        if (turnBanner) turnBanner.hidden = true;
        audio.playParkingSuccess();
        voiceNav.speak(`Destination completed. You have reached ${dest.name}.`, { priority: 'high' });
        destUI?.showArrivalNotification(dest);
      },
    });
    function navigateToDestination(rawDest) {
      // Clear any previous arrival notification and voice deduplication state
      destUI?.hideArrivalNotification?.();
      window.__vaLastNavVoice = '';
      window.__vaLastRerouteAt = 0;

      const resolved = (rawDest?.id && destinationRegistry.getById(rawDest.id)) || rawDest;
      const res = destJourney.selectDestination(resolved, player.mesh.position);
      if (res.playable && !missionManager.getActiveMission()) {
        if (resolved.destinationType === 'property' || resolved.propertyRef || resolved.parkingX != null) {
          activePropertyDest = resolved.propertyRef || resolved;
          activePropertyParked = false;
          const px = Number.isFinite(resolved.parkingX) ? resolved.parkingX : resolved.x;
          const pz = Number.isFinite(resolved.parkingZ) ? resolved.parkingZ : resolved.z;
          parking.activate(px, pz, 0);
        } else {
          activePropertyDest = null;
          activePropertyParked = false;
          parking.deactivate();
        }
        voiceNav.speak(`Route set to ${resolved.name}. Distance ${res.route.distanceMeters} meters.`, { priority: 'high' });
      }
      setLegacyMode('drive');
    }
    destUI = createDestinationDiscoveryUI({
      destinationRegistry,
      getPlayerPos: () => player.mesh.position,
      onNavigate: navigateToDestination,
      onOpenProperty: (proj) => propUI.openShowcase(proj),
      onContinueExploring: () => {
        destJourney.completeAndContinue();
        showFeedback('Ready for next destination', 'info');
      },
      onMarkExploring: () => destJourney.markExploring(),
      onExplore3D: (dest) => enterLandmarkExploration(dest),
    });

    // Landmark Exploration Mode (Orbit, Zoom, Front/Side/Aerial views, Return to Driving)
    let exploreBar = null;
    function enterLandmarkExploration(dest) {
      if (!dest) return;
      setLegacyMode('map');
      const tx = dest.x || 0;
      const tz = dest.z || 0;
      orbit.target.set(tx, 10, tz);
      camera.position.set(tx + 46, 28, tz + 54);
      orbit.update();

      if (!exploreBar && typeof document !== 'undefined') {
        exploreBar = document.createElement('div');
        exploreBar.id = 'landmark-explore-bar';
        exploreBar.style.cssText =
          'position:fixed;bottom:18px;left:50%;transform:translateX(-50%);z-index:45;display:flex;gap:8px;flex-wrap:wrap;justify-content:center;background:rgba(16,20,26,0.9);border:1px solid rgba(201,162,77,0.45);border-radius:12px;padding:8px 12px;color:#f5f1e8;font-size:12px;';
        document.body.appendChild(exploreBar);
      }
      if (exploreBar) {
        exploreBar.hidden = false;
        exploreBar.innerHTML = `
          <span style="align-self:center;font-weight:700;color:#c9a24d;margin-right:4px">${dest.name}</span>
          <button class="mini-btn" data-view="front">Front View</button>
          <button class="mini-btn" data-view="side">Side View</button>
          <button class="mini-btn" data-view="aerial">Aerial View</button>
          <button class="mini-btn" data-view="close" style="background:#c9a24d;color:#111">Return to Driving</button>
        `;
        exploreBar.querySelector('[data-view="front"]').onclick = () => {
          orbit.target.set(tx, 10, tz);
          camera.position.set(tx, 18, tz + 62);
          orbit.update();
        };
        exploreBar.querySelector('[data-view="side"]').onclick = () => {
          orbit.target.set(tx, 10, tz);
          camera.position.set(tx + 62, 18, tz);
          orbit.update();
        };
        exploreBar.querySelector('[data-view="aerial"]').onclick = () => {
          orbit.target.set(tx, 6, tz);
          camera.position.set(tx + 25, 95, tz + 35);
          orbit.update();
        };
        exploreBar.querySelector('[data-view="close"]').onclick = () => {
          exploreBar.hidden = true;
          setLegacyMode('drive');
        };
      }
    }
    let activePropertyDest = null;
    let activePropertyParked = false;
    let customerUI = null;
    const propUI = createPropertyDiscoveryUI({
      propertyStore,
      customerStore,
      onOpenAccount: (tab) => customerUI?.open(tab),
      onNavigateTo: (dest) => {
        navigateToDestination(dest);
        if (dest?.id) {
          trackEvent({ eventType: 'navigation_started', propertyId: dest.id || dest.name, builderId: dest.builderId, locality: dest.locality });
        }
      },
      onViewOn3DMap: (proj) => {
        setLegacyMode('map');
        camera.position.set(proj.x, 220, proj.z + 220);
        orbit.target.set(proj.x, 15, proj.z);
        propUI.showDemoProjectCard(proj);
      },
      onTourFlat: (proj) => {
        flatTour.loadPropertyInterior(proj, renderFlatTourUi);
        setLegacyMode('flat');
      },
      onClearHighlight: () => properties.clearHighlight(),
    });

    customerUI = createCustomerAccountUI({
      customerStore,
      propertyStore,
      onOpenShowcase: (proj) => {
        customerStore.recordView(proj.id);
        propUI.openShowcase(proj);
      },
      onNavigateTo: (dest) => {
        const preview = routePlanner.setRoute(player.mesh.position, dest);
        mapLibre.drawRoutePolyline(preview.latLngPoints);
        fullMap?.drawRoute(preview.latLngPoints);
        if (preview.playable && !missionManager.getActiveMission()) {
          activePropertyDest = dest;
          activePropertyParked = false;
          const px = Number.isFinite(dest.parkingX) ? dest.parkingX : dest.x;
          const pz = Number.isFinite(dest.parkingZ) ? dest.parkingZ : dest.z;
          parking.activate(px, pz, 0);
        }
        setLegacyMode('drive');
      },
      onPreferenceChange: () => propUI.openDiscovery && undefined,
    });

    const homeCustBtn = $('home-customer-account');
    if (homeCustBtn) homeCustBtn.onclick = () => customerUI.open('account');

    fullMap = createFullMapOverlay({
      propertyStore,
      routePlanner,
      city,
      onNavigateTo: (dest) => navigateToDestination(dest.property || dest),
      onViewProperty: (proj) => propUI.openShowcase(proj),
      onSelectBuilding: (rec) => properties.highlightBuilding(rec),
    });

    mobileShell = createMobileShell({
      radioManager,
      onEnterCity: () => enterFreeDrive(false),
      onExitToMenu: () => {
        syncGameplayUI(false, false);
        screens.showHome();
      },
      onRestartPosition: () => player.reset(),
      onOpenProperties: () => propUI.openDiscovery(),
      onOpenSearch: () => {
        $('geo-drawer').hidden = false;
        setTimeout(() => mapLibre.resize(), 80);
      },
      onOpenGarage: () => $('home-garage').click(),
      onOpenSettings: () => $('home-settings').click(),
      onOpenMapSheet: () => {
        if (fullMap) fullMap.open();
        else {
          $('geo-drawer').hidden = false;
          setTimeout(() => mapLibre.resize(), 80);
        }
      },
      onSwitchCamera: () => switchCamera(),
      onPauseGame: () => {
        gsm.setState(GAME_STATES.PAUSED, { returnTo: gsm.getState() });
        audio.updateEngine(0, false);
        radioManager.pauseForGame();
      },
      onResumeGame: () => {
        const target = missionManager.getActiveMission() ? GAME_STATES.PLAYING : GAME_STATES.FREE_DRIVE;
        gsm.setState(target);
        radioManager.resumeFromGame();
      },
    });
    const modalCustBtn = $('btn-open-customer-account');
    if (modalCustBtn) {
      modalCustBtn.onclick = () => {
        $('property-discovery-modal').hidden = true;
        customerUI.open('saved');
      };
    }

    // Online / Offline resilience banner
    const offBanner = $('offline-banner');
    const syncOnline = () => {
      if (offBanner) offBanner.hidden = navigator.onLine !== false;
    };
    window.addEventListener('offline', syncOnline);
    window.addEventListener('online', syncOnline);
    if ($('btn-retry-online')) $('btn-retry-online').onclick = syncOnline;
    syncOnline();

    $('btn-properties').onclick = () => propUI.openDiscovery();

    const mobHudBtn = $('btn-mobile-hud-toggle');
    const mobSheet = $('mobile-menu-sheet');
    if (mobHudBtn && mobSheet) {
      mobHudBtn.onclick = () => {
        mobSheet.hidden = false;
      };
      $('btn-close-mobile-menu').onclick = () => {
        mobSheet.hidden = true;
      };
      mobSheet.onclick = (e) => {
        if (e.target === mobSheet) mobSheet.hidden = true;
      };
      $('mob-act-props').onclick = () => { mobSheet.hidden = true; propUI.openDiscovery(); };
      $('mob-act-search').onclick = () => { mobSheet.hidden = true; $('btn-search').click(); };
      $('mob-act-garage').onclick = () => { mobSheet.hidden = true; $('home-garage').click(); };
      $('mob-act-radio').onclick = () => { mobSheet.hidden = true; $('btn-radio').click(); };
      $('mob-act-map').onclick = () => { mobSheet.hidden = true; $('btn-map').click(); };
      $('mob-act-sky').onclick = () => { mobSheet.hidden = true; $('btn-sky').click(); };
      $('mob-act-account').onclick = () => { mobSheet.hidden = true; customerUI.open('account'); };
      $('mob-act-settings').onclick = () => { mobSheet.hidden = true; $('home-settings').click(); };
      $('mob-act-drift').onclick = () => { mobSheet.hidden = true; $('btn-drift').click(); };
      $('mob-act-pause').onclick = () => { mobSheet.hidden = true; togglePause(true); };
    }
    const gpsToggleBtn = $('btn-toggle-gps');
    if (gpsToggleBtn) {
      gpsToggleBtn.onclick = () => {
        const panel = $('minimap-panel');
        const exp = panel.classList.toggle('map-expanded');
        gpsToggleBtn.textContent = exp ? 'Shrink' : 'Map';
        setTimeout(() => mapLibre.resize(), 120);
      };
    }
    const mapRetryBtn = $('btn-map-retry');
    if (mapRetryBtn) {
      mapRetryBtn.onclick = () => {
        const el = $('map-tile-status');
        if (el) el.hidden = true;
        mapLibre.resize();
      };
    }

    // Render verified Ahmedabad Landmarks with playable 3D vs Map Preview status
    const lmContainer = $('geo-landmarks-list');
    if (lmContainer) {
      const originLL = localToLatLng(0, 0);
      lmContainer.innerHTML = AHMEDABAD_LANDMARKS.map((lm) => {
        const dist = getDistanceKm(originLL.lat, originLL.lng, lm.lat, lm.lng).toFixed(1);
        const tag = lm.playable3D ? '3D Playable' : 'Map Preview Only';
        return `
          <div class="geo-item">
            <div class="geo-item-info">
              <b>${lm.name}</b>
              <small>${lm.locality} &bull; ${dist} km &bull; ${tag}</small>
            </div>
            <button class="mini-btn ${lm.playable3D ? '' : 'secondary'}" data-lm="${lm.id}">${lm.playable3D ? 'Route' : 'Map'}</button>
          </div>
        `;
      }).join('');
      lmContainer.querySelectorAll('[data-lm]').forEach((b) => {
        b.onclick = () => {
          const lm = AHMEDABAD_LANDMARKS.find((x) => x.id === b.dataset.lm);
          if (!lm) return;
          mapLibre.panTo(lm.lat, lm.lng);
          const box = $('route-preview-box');
          if (lm.playable3D) {
            const preview = routePlanner.setRoute(player.mesh.position, lm);
            mapLibre.drawRoutePolyline(preview.latLngPoints);
            if (box) {
              box.hidden = false;
              $('route-preview-text').innerHTML = preview.playable
                ? `<b>Route to ${lm.name}</b><br>${preview.distanceMeters} m (~${preview.etaMinutes} min OSM drive)`
                : `<b>${lm.name}</b><br><span style="color:#ffb3b3">${preview.reason}</span>`;
            }
          } else if (box) {
            box.hidden = false;
            $('route-preview-text').innerHTML = `<b>${lm.name}</b><br><span style="color:var(--gold)">Outside playable 3D Bodakdev–SG Highway bounds (${lm.lat.toFixed(4)}° N, ${lm.lng.toFixed(4)}° E). Map preview centered.</span>`;
          }
        };
      });
    }

    // Search & Route Drawer wiring
    function renderGeoResults(items) {
      const container = $('geo-results');
      container.innerHTML = '';
      if (!items.length) {
        container.innerHTML = '<small style="color:var(--ivory-muted)">No matching localities or POIs found.</small>';
        return;
      }
      for (const item of items) {
        const row = document.createElement('div');
        row.className = 'geo-item';
        const badge = item.playable ? '' : ' • Outside Playable Bounds';
        row.innerHTML = `
          <div class="geo-item-info">
            <b>${item.name}</b>
            <small>${item.subtitle}${badge}</small>
          </div>
          <div class="geo-item-actions">
            <button class="mini-btn" data-act="route">Route</button>
            <button class="mini-btn secondary" data-act="jump"${item.playable ? '' : ' disabled'}>Go</button>
          </div>
        `;
        row.querySelector('[data-act="route"]').onclick = async () => {
          const preview = routePlanner.setRoute(player.mesh.position, item);
          mapLibre.panTo(item.lat, item.lng);
          mapLibre.drawRoutePolyline(preview.latLngPoints);
          if (preview.playable) {
            voiceNav.speak(`Route to ${item.name}. ${preview.distanceMeters} meters.`, { priority: 'high' });
          }
          const box = $('route-preview-box');
          box.hidden = false;
          $('route-preview-text').innerHTML = preview.playable
            ? `<b>Route to ${item.name}</b><br>${preview.distanceMeters} m (~${preview.etaMinutes} min OSM drive)`
            : `<b>${item.name}</b><br><span style="color:#ffb3b3">${preview.reason}</span>`;
          if (preview.playable) {
            const pLL = localToLatLng(player.mesh.position.x, player.mesh.position.z);
            const osrmRes = await osrmRouter.fetchRoutePreview(pLL, item);
            if (osrmRes) {
              $('route-preview-text').innerHTML += `<br><small>OSRM Check: ${osrmRes.distanceMeters}m (~${Math.max(1, Math.round(osrmRes.durationSeconds / 60))} min)</small>`;
            }
          }
        };
        row.querySelector('[data-act="jump"]').onclick = () => {
          if (!item.playable) return;
          player.teleport(item.x, item.z);
          camSys.snapToCar(player.mesh, player.anchors, player.profile);
          mapLibre.panTo(item.lat, item.lng);
          $('geo-drawer').hidden = true;
        };
        container.appendChild(row);
      }
    }

    let searchDebounce = null;
    async function runGeoSearch() {
      const q = $('geo-search-input').value;
      const localHits = routePlanner.searchLocal(q);
      renderGeoResults(localHits);
      if (q.trim().length >= 2) {
        clearTimeout(searchDebounce);
        searchDebounce = setTimeout(async () => {
          const photonRes = await photonSearch.search(q);
          if (photonRes.places.length) {
            renderGeoResults([...photonRes.places, ...localHits].slice(0, 12));
          }
        }, 320);
      }
    }

    $('btn-search').onclick = () => {
      const drawer = $('geo-drawer');
      drawer.hidden = !drawer.hidden;
      if (!drawer.hidden) {
        mapLibre.resize();
        runGeoSearch();
      }
    };
    $('btn-close-geo').onclick = () => ($('geo-drawer').hidden = true);
    $('btn-geo-search').onclick = runGeoSearch;
    $('geo-search-input').onkeydown = (e) => {
      if (e.key === 'Enter') runGeoSearch();
    };
    $('btn-clear-route').onclick = () => {
      routePlanner.clearRoute();
      mapLibre.drawRoutePolyline([]);
      $('hud-route').hidden = true;
    };
    $('btn-zoom-in').onclick = () => {
      if (mapLibre.isReady()) mapLibre.zoomIn();
      else if (legacyViewMode === 'map') camera.position.y = Math.max(180, camera.position.y * 0.8);
    };
    $('btn-zoom-out').onclick = () => {
      if (mapLibre.isReady()) mapLibre.zoomOut();
      else if (legacyViewMode === 'map') camera.position.y = Math.min(2200, camera.position.y * 1.25);
    };
    $('btn-explore-city').onclick = () => setLegacyMode('map');
    $('btn-start-driving').onclick = () => {
      $('geo-drawer').hidden = true;
      setLegacyMode('drive');
    };

    // Click raycasting on property markers & all 3,316 OSM buildings
    let down = null;
    const raycaster = new THREE.Raycaster();
    const canvasEl = renderer.domElement;
    canvasEl.onpointerdown = (e) => (down = [e.clientX, e.clientY, e.clientX, e.clientY]);
    canvasEl.onpointermove = (e) => {
      if (down && legacyViewMode === 'flat') {
        flatTour.look(e.clientX - down[2], e.clientY - down[3]);
        down[2] = e.clientX;
        down[3] = e.clientY;
      }
    };
    canvasEl.onpointerup = (e) => {
      const d = down;
      down = null;
      if (!d || legacyViewMode === 'flat' || Math.hypot(e.clientX - d[0], e.clientY - d[1]) > 6) {
        return;
      }
      if (gsm.getState() === GAME_STATES.HOME) return;

      const rect = canvasEl.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      raycaster.setFromCamera(
        {
          x: ((e.clientX - rect.left) / rect.width) * 2 - 1,
          y: 1 - ((e.clientY - rect.top) / rect.height) * 2,
        },
        camera
      );
      const markerHit = raycaster.intersectObjects(properties.marks, true)[0];
      if (markerHit) {
        properties.clearHighlight();
        const proj = markerHit.object.parent.userData.project;
        propUI.showDemoProjectCard(proj);
        missionManager.markPropertyInspected();
        return;
      }

      const lmHit = raycaster.intersectObjects(landmarks3D.group.children, true)[0];
      if (lmHit) {
        let obj = lmHit.object;
        while (obj && !obj.userData?.id && obj.parent) obj = obj.parent;
        const lmId = obj?.userData?.id || 'lm-iskcon';
        const dRec = destinationRegistry.getById(lmId);
        if (dRec) {
          destUI.openDestinationInfo(dRec);
          return;
        }
      }

      const bldgHit = raycaster.intersectObjects(
        [...city.buildingMeshes, ...(cityExpansion?.getMeshes?.() || [])],
        false
      )[0];
      if (bldgHit) {
        const rec =
          city.findBuildingAt(bldgHit.point.x, bldgHit.point.z) ||
          cityExpansion?.findBuildingAt(bldgHit.point.x, bldgHit.point.z);
        if (rec) {
          properties.highlightBuilding(rec);
          const matchedProp = propertyStore
            .getAll()
            .find(
              (p) =>
                !p.isDemo &&
                ((p.osmId && p.osmId === rec.id) ||
                  Math.hypot((p.x || 0) - rec.cx, (p.z || 0) - rec.cz) < 28)
            );
          if (matchedProp) {
            propUI.showDemoProjectCard(matchedProp);
          } else {
            propUI.showBuildingIntelligence(rec, city.findNearbyPois(rec.cx, rec.cz, 90));
          }
          return;
        }
      }
      properties.clearHighlight();
    };

    $('hud-stats').textContent =
      `${city.stats.buildings} buildings • ${city.stats.roads} roads • ${city.stats.chunks} chunks`;

    loadingBar.style.width = '100%';
    setTimeout(() => {
      $('loading-screen').hidden = true;
      screens.showHome();
      onboarding.open(false);
    }, 200);

    let last = performance.now();
    let homeOrbitAngle = 0;

    function loop(now) {
      requestAnimationFrame(loop);
      const dt = Math.min((now - last) / 1000 || 0, 0.05);
      last = now;

      const st = gsm.getState();

      if (legacyViewMode === 'flat' || st === GAME_STATES.FLAT_TOUR) {
        const inp = input.getState();
        flatTour.update(dt, inp.go, inp.turn, camera);
        renderer.render(flatTour.scene, camera);
        return;
      }

      // Animated 3D Home Screen background
      if (st === GAME_STATES.HOME) {
        homeOrbitAngle += dt * 0.14;
        const px = player.mesh.position.x;
        const pz = player.mesh.position.z;
        camera.position.set(
          px + Math.cos(homeOrbitAngle) * 52,
          26,
          pz + Math.sin(homeOrbitAngle) * 52
        );
        camera.lookAt(px, 2, pz);
        traffic.update(dt, player.mesh.position, false);
        properties.update(dt);
        updateSunTarget(player.mesh.position);
        city.updateChunks(player.mesh.position, 1300);
        postPipeline.setDofParams({ dt, targetPos: player.mesh.position, mode: 'cinematic' });
        postPipeline.render(cityScene, camera);
        return;
      }

      // Cinematic Intro & Countdown
      if (st === GAME_STATES.CINEMATIC) {
        introTimer -= dt;
        const p = player.mesh.position;
        const t = Math.max(0, 1 - introTimer / 2.2);
        camera.position.set(p.x + (1 - t) * 45, 22 - t * 14, p.z - 14 - (1 - t) * 30);
        camera.lookAt(p.x, 1.5, p.z);
        updateSunTarget(p);
        city.updateChunks(p, 1300);
        postPipeline.setDofParams({ dt, targetPos: p, mode: 'cinematic' });
        if (introTimer <= 0) {
          gsm.setState(GAME_STATES.COUNTDOWN);
          $('countdown-text').hidden = false;
        }
        postPipeline.render(cityScene, camera);
        return;
      }

      if (st === GAME_STATES.COUNTDOWN) {
        countdownTimer -= dt;
        const num = Math.ceil(countdownTimer);
        if (num !== lastCountdownInt && num >= 1) {
          lastCountdownInt = num;
          $('countdown-text').textContent = String(num);
          audio.playCountdown(false);
        }
        camSys.snapToCar(player.mesh, player.anchors, player.profile);
        if (countdownTimer <= 0) {
          $('countdown-text').textContent = 'GO!';
          audio.playCountdown(true);
          setTimeout(() => {
            $('intro-overlay').hidden = true;
          }, 450);
          gsm.setState(GAME_STATES.PLAYING);
          syncGameplayUI(true, Boolean(missionManager.getActiveMission()));
        }
        postPipeline.render(cityScene, camera);
        return;
      }

      if (st !== GAME_STATES.PAUSED && st !== GAME_STATES.MISSION_COMPLETED && st !== GAME_STATES.MISSION_FAILED) {
        const weather = weatherSystem.update(dt, camera.position);
        const tod = timeOfDay.update(dt, camera.position, weather);
        const todMode = timeOfDay.getMode();
        const cgProfile =
          weather.rainIntensity > 0.25 || weather.wetness > 0.55
            ? 'rain'
            : tod.isNight
              ? 'night'
              : todMode === 'golden_hour' || todMode === 'sunset'
                ? 'golden_hour'
                : 'day';
        postPipeline.setColorGradeProfile(cgProfile, {
          vignette: qualityManager.getEffectsEnabled(),
          grain: qualityManager.getPresetName() === 'high' || qualityManager.getPresetName() === 'ultra',
        });
        const lightsOn = tod.isNight || weather.headlightsRecommended;
        player.setNightLights(lightsOn, settingsStore.get().graphics !== 'low');
        traffic.setNightMode(lightsOn);
        landmarks3D.setNightMode(tod.isNight);
        ahmedabadProps.setNightMode?.(tod.isNight);
        setContactShadowLighting({
          nightFactor: tod.nightFactor,
          qualityMode: qualityManager.getPresetName(),
        });
        player.setIndicators(currentIndicator, now);

        const inp = input.getState();
        signals.update(dt, legacyViewMode === 'drive' ? player.mesh.position : orbit.target);
        pedestrians.setTimeOfDayScale?.(tod.isNight ? 0.45 : todMode === 'evening' || todMode === 'golden_hour' ? 1.15 : 1.0);
        pedestrians.update(dt, player.mesh.position);
        traffic.update(dt, player.mesh.position, inp.horn, now, pedestrians.getVisiblePositions());
        properties.update(dt);

        const tStats = traffic.getStats();
        const pStatsEl = $('pause-traffic-stats');
        if (pStatsEl) {
          pStatsEl.textContent = `${tStats.visibleCount} cars • ${pedestrians.getVisibleCount()} peds`;
        }

        if (legacyViewMode === 'drive') {
          satelliteGreens?.updateLOD(camera);
          if (!avatar.isInVehicle()) {
            audio.updateEngine(0, false);
            avatar.updateOnFoot(dt, inp, worldSolid, camera);
            updateSunTarget(avatar.getPosition(), tod.sunDir);
            city.updateChunks(avatar.getPosition(), qualityManager.getChunkRadius());
            postPipeline.render(cityScene, camera);
            return;
          }

          avatar.syncSeat();
          const state = player.update(dt, inp, worldSolid, traffic.list);
          player.mesh.userData.lastSpeedKmh = state.speedKmh;
          const activeFuel = fuelStations.update(state.position, state.speedKmh);
          if (activeFuel && activeFuel.canRefuel && state.fuel < 99.5) {
            player.refuel?.(22 * dt);
            if (!window.__vaFuelToastAt || now - window.__vaFuelToastAt > 2500) {
              window.__vaFuelToastAt = now;
              showFeedback(`Refueling at ${activeFuel.name} (${Math.round(state.fuel)}%)`, 'info');
            }
          }
          cockpitIndicators.update({
            indicatorMode: currentIndicator || 'off',
            nowMs: now,
            headlightMode: player.getHeadlightMode(),
            isNight: tod.isNight,
            handbrake: inp.handbrake,
            braking: state.braking,
            speedKmh: state.speedKmh,
            redlineWarning: state.redlineWarning,
            collided: state.collided,
            fuel: state.fuel,
            engineTempC: state.engineTempC,
          });
          $('gear-btn-rev')?.classList.toggle('active', state.gear === 'R');
          const bridgeY = iskconBridge.getElevationAt(state.position.x, state.position.z, state.y || 0);
          const expY = cityExpansion?.getElevationAt(state.position.x, state.position.z, state.y || 0) || 0;
          const elevY = Math.max(bridgeY, expY, 0.08);
          player.setElevation(elevY);
          player.mesh.position.y = elevY;
          const wState = weatherSystem.getState();
          wetRoadReflections.update({
            dt,
            playerPos: state.position,
            roadY: elevY,
            wetness: Math.max(wState.wetness, city.materials.getWetness()),
            rainIntensity: wState.rainIntensity,
            onRoad: !state.offRoad,
          });
          const hlMode = player.getHeadlightMode?.() || 'auto';
          const beamActive = hlMode === 'low' || hlMode === 'high' || (hlMode === 'auto' && (tod.isNight || wState.headlightsRecommended));
          const beamAng = state.angle + (state.steerAngle || 0) * 0.32;
          const sinB = Math.sin(beamAng);
          const cosB = Math.cos(beamAng);
          const sinC = Math.sin(state.angle);
          const cosC = Math.cos(state.angle);
          postPipeline.setVolumetricParams({
            fogColor: cityScene.fog?.color,
            fogDensity: 0.25 + wState.rainIntensity * 0.65 + wState.cloudiness * 0.25 + tod.nightFactor * 0.2,
            headlightOrigin: new THREE.Vector3(state.position.x + sinC * 1.9, elevY + 0.72, state.position.z + cosC * 1.9),
            headlightDir: new THREE.Vector3(sinB, -0.08, cosB).normalize(),
            headlightIntensity: beamActive ? (hlMode === 'high' ? 1.15 : 0.78) : 0,
            headlightRange: hlMode === 'high' ? 62 : 44,
            headlightCos: Math.cos(hlMode === 'high' ? 0.44 : 0.36),
          });
          postPipeline.setDofParams({ dt, targetPos: state.position, mode: 'driving' });

          policeAI.update(dt, now, state, {
            enforcementEnabled: drivingRules.getRuleMode() !== 'FREE_DRIVE',
            onWarning: (msg) => showFeedback(msg, 'warn'),
            onChallan: (msg) => {
              scoring.addSpeeding(75);
              audio.playViolation();
              showFeedback(msg, 'danger');
            },
          });
          audio.updateEngine(
            state.rpmNormalized,
            true,
            { ...state, handbrake: inp.handbrake, engineAudio: player.profile?.engineAudio },
            Math.max(0, inp.go)
          );
          audio.updateSpatial(
            state.position,
            state.angle,
            state.speedKmh,
            traffic.list,
            true,
            { isFlyover: elevY > 1.5, nearPark: state.offRoad }
          );
          progression.addDrivingStats(Math.abs(state.forwardSpeed) * dt, dt);
          drivingRules.evaluate(now, state);

          const mRes = missionManager.update(dt, now, state);
          if (mRes) {
            const mins = String(Math.floor(mRes.remainingTime / 60)).padStart(2, '0');
            const secs = String(mRes.remainingTime % 60).padStart(2, '0');
            $('mh-timer').textContent = `${mins}:${secs}`;
            const cp = mRes.cpRes;
            $('mh-obj').textContent = cp.current
              ? `Checkpoints: ${cp.completedCount}/${cp.totalCount} • ${cp.current.label} (${cp.distance}m)`
              : `Checkpoints Done! Drive through Destination Gate`;
            const parkHintEl = $('mh-parking-hint');
            if (mRes.parkRes.active && !mRes.parkRes.completed) {
              parkHintEl.hidden = false;
              parkHintEl.textContent = mRes.parkRes.hint;
            } else {
              parkHintEl.hidden = true;
            }
            hud.updateScore(mRes.liveScore);
          } else {
            hud.updateScore(scoring.getLiveScore());
          }

          if (state.impactStrength > 0.08) {
            camSys.addShake(state.impactStrength * 0.35);
          }
          camSys.update(dt, player.mesh, state.anchors, state.speedKmh, worldSolid, player.profile, state.surfaceType);
          motionEffects.update(state.speedKmh, legacyViewMode === 'drive' && avatar.isInVehicle());
          // Hide seated minifigure head when in first-person Cockpit camera
          const seatAnchor = player.mesh.children.find((c) => c !== player.mesh.children[0] && c.scale.x < 0.8);
          if (seatAnchor) seatAnchor.visible = avatar.isInVehicle() && camSys.getMode().id !== 'dashboard';
          hud.update(state, camSys.getMode().label);
          mobileShell?.updateHud({
            speedKmh: state.speedKmh,
            gear: state.gearLabel || 'N',
            rpmNorm: (state.rpm || 800) / 7000,
          });
          updateSunTarget(state.position, tod.sunDir);
          qualityManager.recordFrame?.(dt, (next, fps) => {
            syncEffectsQuality();
            showFeedback(`Quality auto-adjusted to ${next.toUpperCase()} (${fps} fps)`, 'info');
          });
          const chunkRad = qualityManager.getChunkRadius();
          city.updateChunks(state.position, chunkRad);
          cityExpansion?.updateChunks?.(state.position, chunkRad);
          placesLayer?.update(
            state.position.x,
            state.position.z,
            qualityManager.getPresetName() === 'low' ? 180 : 280
          );
          if (!isWithinPlayableBounds(state.position.x, state.position.z)) {
            if (!window.__vaBoundaryWarned) {
              window.__vaBoundaryWarned = true;
              showFeedback('Beyond 3D OSM coverage — Map Preview remains available in Full Map.', 'info');
            }
          } else {
            window.__vaBoundaryWarned = false;
          }

          const ll = localToLatLng(state.position.x, state.position.z);
          $('hud-coords').textContent = formatLatLng(ll.lat, ll.lng);
          mapLibre.syncPlayer(ll.lat, ll.lng);
          fullMap?.syncPlayer(ll.lat, ll.lng);
          if (Math.floor(now / 500) !== Math.floor((now - dt * 1000) / 500)) {
            mapLibre.panTo(ll.lat, ll.lng);
          }

          const prog = routePlanner.getProgress(state.position, state.angle);
          destJourney.update(state.position, state.speedKmh);
          const turnBanner = $('gps-turn-banner');
          if (prog) {
            navMinimap.update(state.position, state.angle, prog.activePoints, prog.closestIdx, prog.destPos);
            const bucket = prog.arrived ? 'arrived' : prog.distToTurn <= 60 ? '50' : prog.distToTurn <= 120 ? '100' : 'far';
            const voiceKey = `${prog.nextTurn}:${bucket}`;
            if (window.__vaLastNavVoice !== voiceKey) {
              window.__vaLastNavVoice = voiceKey;
              if (prog.arrived) {
                voiceNav.speak(`You have arrived at ${prog.name}.`, { priority: 'high' });
              } else if (bucket === '50' || bucket === '100') {
                voiceNav.speak(`${prog.nextTurn} in ${prog.distToTurn} meters.`, { priority: 'normal' });
              }
            }
            if (prog.offRoute && !prog.arrived) {
              const lastRerouteAt = window.__vaLastRerouteAt || 0;
              if (now - lastRerouteAt >= 3500) {
                window.__vaLastRerouteAt = now;
                const reroute = routePlanner.recalculate(state.position);
                if (reroute?.playable) {
                  mapLibre.drawRoutePolyline(reroute.latLngPoints);
                  fullMap?.drawRoute(reroute.latLngPoints);
                  showFeedback('Recalculating route...', 'info');
                  voiceNav.speak('Recalculating route.', { priority: 'normal', cooldownMs: 8000 });
                } else if (reroute?.reason) {
                  showFeedback(reroute.reason, 'warn');
                }
              }
            }
            $('hud-route').hidden = false;
            $('hud-route-text').textContent = prog.arrived
              ? `Arrived: ${prog.name}`
              : `${prog.nextTurn} (${prog.distToTurn}m) • ${prog.name} (${prog.distanceMeters}m)`;
            if (turnBanner) {
              turnBanner.hidden = false;
              $('gps-turn-main').textContent = prog.arrived ? `ARRIVED: ${prog.name}` : prog.nextTurn;
              const roadLabel = prog.currentRoad ? `${prog.currentRoad} • ` : '';
              $('gps-turn-sub').textContent = `${roadLabel}${(prog.distanceMeters / 1000).toFixed(2)} km (~${prog.etaMinutes} min)`;
            }
            mobileShell?.updateHud({
              speedKmh: state.speedKmh,
              gear: state.gearLabel || 'N',
              rpmNorm: (state.rpm || 800) / 7000,
              gpsText: prog.arrived
                ? `Arrived: ${prog.name}`
                : `${prog.nextTurn} (${prog.distToTurn}m) • ~${prog.etaMinutes}m`,
            });
          } else {
            navMinimap.update(state.position, state.angle, [], 0, null);
            $('hud-route').hidden = true;
            if (turnBanner) turnBanner.hidden = true;
            mobileShell?.updateHud({
              speedKmh: state.speedKmh,
              gear: state.gearLabel || 'N',
              rpmNorm: (state.rpm || 800) / 7000,
              gpsText: 'Bodakdev • Tap for Navigation & Map',
            });
          }

          // Free-drive Property Destination Parking -> VISIT PROPERTY
          if (activePropertyDest && !missionManager.getActiveMission()) {
            const pRes = parking.update(dt, state);
            if (pRes.completed && !activePropertyParked) {
              activePropertyParked = true;
              trackEvent({
                eventType: 'navigation_arrived',
                propertyId: activePropertyDest.id || activePropertyDest.name,
                builderId: activePropertyDest.builderId,
                locality: activePropertyDest.locality,
              });
              audio.playParkingSuccess();
              voiceNav.speak('Parking successful. You can now visit this property.', { priority: 'high' });
            }
          }

          const sgSlot = satelliteGreens?.checkParking(state.position, state.forwardSpeed);
          const nearProp = properties.findNearestProperty(state.position, 22);
          const proxToast = $('proximity-toast');
          if (sgSlot) {
            proxToast.hidden = false;
            $('proximity-text').textContent = `VEHICLE PARKED — Satellite Greens — Demo Property (${sgSlot.label})`;
            $('btn-proximity-explore').textContent = 'ENTER PROPERTY';
            $('btn-proximity-explore').onclick = () => {
              const sgProj = propertyStore.getAll().find((p) => p.id === 'satellite-greens-demo');
              if (sgProj) {
                flatTour.loadPropertyInterior(sgProj, renderFlatTourUi);
                setLegacyMode('flat');
              }
              activePropertyDest = null;
              parking.deactivate();
            };
          } else if (activePropertyDest && activePropertyParked) {
            proxToast.hidden = false;
            $('proximity-text').textContent = `ARRIVED & PARKED at ${activePropertyDest.name}`;
            $('btn-proximity-explore').textContent = 'EXPLORE PROPERTY';
            routePlanner.clearRoute?.();
            $('btn-proximity-explore').onclick = () => {
              missionManager.markPropertyInspected();
              const matched = propertyStore.getAll().find(
                (p) =>
                  (activePropertyDest.id && p.id === activePropertyDest.id) ||
                  p.name === activePropertyDest.name ||
                  Math.hypot(p.x - activePropertyDest.x, p.z - activePropertyDest.z) < 28
              );
              const rec = city.findBuildingAt(activePropertyDest.x, activePropertyDest.z);
              if (rec) properties.highlightBuilding(rec);

              if (matched) {
                propUI.openShowcase(matched);
              } else if (rec) {
                const ll = localToLatLng(rec.cx, rec.cz);
                propUI.openShowcase({
                  id: `osm-${rec.osmId || rec.id}`,
                  name: rec.name || `Building ${rec.id}`,
                  builderName: 'Information not available',
                  category: rec.type || 'Building',
                  status: 'OpenStreetMap Record',
                  locality: 'Bodakdev / Ahmedabad',
                  address: rec.address || 'Information not available',
                  configurations: 'Information not available',
                  priceLabel: 'Information not available',
                  amenities: [],
                  description: 'Mapped OpenStreetMap building footprint. No verified builder listing attached.',
                  website: rec.website || '',
                  images: [],
                  floorPlans: [],
                  isOsmBuilding: true,
                  x: rec.cx,
                  z: rec.cz,
                  lat: ll.lat,
                  lng: ll.lng,
                });
              } else {
                propUI.openDiscovery();
              }
              activePropertyDest = null;
              parking.deactivate();
            };
          } else if (nearProp && state.speedKmh <= 2 && !activePropertyDest) {
            proxToast.hidden = false;
            $('proximity-text').textContent = `Near ${nearProp.name} — Park to Visit`;
            $('btn-proximity-explore').textContent = 'PARK & VISIT';
            $('btn-proximity-explore').onclick = () => {
              activePropertyDest = nearProp;
              activePropertyParked = false;
              const px = Number.isFinite(nearProp.parkingX) ? nearProp.parkingX : nearProp.x;
              const pz = Number.isFinite(nearProp.parkingZ) ? nearProp.parkingZ : nearProp.z;
              parking.activate(px, pz, 0);
              proxToast.hidden = true;
            };
          } else {
            proxToast.hidden = true;
          }
        } else {
          orbit.update();
          updateSunTarget(orbit.target);
          city.updateChunks(orbit.target, 2200);
        }
      }

      postPipeline.render(cityScene, camera);
    }

    requestAnimationFrame(loop);
  } catch (err) {
    console.error('Initialization failed:', err);
    loadingStatus.textContent = `Error loading Virtual Ahmedabad: ${err.message}`;
  }
}

init();
