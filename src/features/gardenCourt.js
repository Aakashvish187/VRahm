/**
 * Garden Court — Interactive 3D Residential Community & Furnished Tower A Walkthrough
 * Uses the actual supplied asset: /models/properties/garden-court/garden-court-4k-interactive.glb
 * Note: Raw trimesh GLB is Z-up (100x76x46.04m); rotated -90 deg on X to stand Y-up.
 * Status: Illustrative demonstration concept (no verified prices, builder contacts, or specs).
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

export const GARDEN_COURT_URL = '/models/properties/garden-court/garden-court-4k-interactive.glb';

// Verified clear empty land plot in Bodakdev dataset (0 road & 0 building overlaps)
export const GARDEN_COURT_PLOT = {
  x: -157,
  z: -584,
  heading: 0,
  entranceOffsetZ: 42,
};

// Tower A furnished apartment rooms converted from enhance_garden_court.py Z-up -> Y-up
// (in Y-up: X = rawX, Y = rawZ + 1.05 floor offset, Z = -rawY)
const INTERIOR_ROOMS = [
  { id: 'living', label: 'Living Room', pos: [-20.2, 6.05, -8.5], look: [-20.2, 5.4, -12.6] },
  { id: 'kitchen', label: 'Kitchen & Dining', pos: [-17.5, 6.05, -3.5], look: [-20.5, 5.3, -1.0] },
  { id: 'bedroom', label: 'Bedroom', pos: [-15.8, 6.05, -11.2], look: [-14.2, 5.3, -14.2] },
  { id: 'bathroom', label: 'Bathroom', pos: [-12.2, 6.05, -5.2], look: [-15.5, 5.4, -4.5] },
];

// Walk bounds keeping player safely inside the furnished apartment / on its floor
const APT_BOUNDS = { minX: -24.7, maxX: -11.2, minZ: -15.4, maxZ: -0.7, eyeY: 6.05 };
const CAMPUS_BOUNDS = { minX: -48, maxX: 48, minZ: -36, maxZ: 36, eyeY: 4.2 };

function prepareGardenCourtScene(sourceRoot, { castShadow = false } = {}) {
  const root = sourceRoot.clone(true);
  // Convert trimesh Z-up -> Three.js Y-up
  root.rotation.x = -Math.PI / 2;
  root.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(root);
  const center = new THREE.Vector3();
  box.getCenter(center);
  root.position.set(-center.x, -box.min.y + 0.05, -center.z);
  root.updateMatrixWorld(true);

  root.traverse((obj) => {
    if (!obj.isMesh) return;
    obj.frustumCulled = true;
    const matName = String(obj.material?.name || '').toLowerCase();
    const isTransparent = matName.includes('glass') || matName.includes('water');
    obj.castShadow = castShadow && !isTransparent;
    obj.receiveShadow = true;
    if (obj.material) {
      if (isTransparent) {
        obj.material.transparent = true;
        obj.material.depthWrite = false;
        obj.material.side = THREE.DoubleSide;
        obj.renderOrder = 2;
      } else {
        obj.material.side = THREE.FrontSide;
      }
      obj.material.needsUpdate = true;
    }
  });

  const wrapper = new THREE.Group();
  wrapper.name = 'garden_court_model';
  wrapper.add(root);
  return wrapper;
}

export function createGardenCourt(scene, { toLatLng } = {}) {
  const group = new THREE.Group();
  group.name = 'garden_court_property';
  group.position.set(GARDEN_COURT_PLOT.x, 0, GARDEN_COURT_PLOT.z);
  group.rotation.y = GARDEN_COURT_PLOT.heading;
  scene.add(group);

  let rawModelScene = null;
  let loaded = false;
  let viewerOpen = false;

  // Approximate Tower A & Tower B footprints in local Y-up space
  const colliders = [
    [-34, -6, -24, 10],
    [6, 34, -24, 10],
  ];

  const loader = new GLTFLoader();
  loader.load(
    GARDEN_COURT_URL,
    (gltf) => {
      rawModelScene = gltf.scene;
      group.add(prepareGardenCourtScene(rawModelScene, { castShadow: false }));
      loaded = true;
    },
    undefined,
    (err) => console.error('[GardenCourt] Failed to load GLB:', err)
  );

  // Subtle entrance indicator ring
  const entryRing = new THREE.Mesh(
    new THREE.RingGeometry(2.8, 3.8, 24).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xc8a96b, transparent: true, opacity: 0.72, depthWrite: false })
  );
  entryRing.position.set(0, 0.14, GARDEN_COURT_PLOT.entranceOffsetZ);
  group.add(entryRing);

  // Mobile-friendly approach card
  const card = document.createElement('div');
  card.style.cssText =
    'position:fixed;left:50%;bottom:max(14px,env(safe-area-inset-bottom,14px));transform:translateX(-50%);z-index:999;min-width:260px;max-width:min(380px,92vw);padding:12px 14px;border-radius:16px;background:rgba(16,26,22,0.95);color:#f5f0e5;font:500 13px system-ui;border:1px solid rgba(200,169,107,0.75);box-shadow:0 10px 30px rgba(0,0,0,0.48);display:flex;flex-direction:column;gap:5px';
  card.hidden = true;
  const titleEl = document.createElement('div');
  titleEl.style.cssText = 'font:800 15px system-ui;letter-spacing:0.06em;color:#f5e6c0';
  titleEl.textContent = 'GARDEN COURT';
  const subEl = document.createElement('div');
  subEl.style.cssText = 'font:600 12px system-ui;color:#c8d4c8';
  subEl.textContent = 'Premium Residential Community';
  const distEl = document.createElement('div');
  distEl.style.cssText = 'font:500 11px system-ui;color:#c8a96b';
  const exploreBtn = document.createElement('button');
  exploreBtn.type = 'button';
  exploreBtn.textContent = 'EXPLORE PROPERTY';
  exploreBtn.style.cssText =
    'margin-top:4px;min-height:44px;padding:10px 18px;border:0;border-radius:12px;background:#c8a96b;color:#111;font:800 14px system-ui;letter-spacing:0.03em;cursor:pointer';
  card.append(titleEl, subEl, distEl, exploreBtn);
  document.body.appendChild(card);

  exploreBtn.onclick = () => {
    if (!loaded || !rawModelScene || viewerOpen) return;
    openExplorer();
  };

  function openExplorer() {
    viewerOpen = true;
    card.hidden = true;

    const overlay = document.createElement('div');
    overlay.style.cssText =
      'position:fixed;inset:0;z-index:1120;background:#101a16;display:flex;flex-direction:column;touch-action:none';
    document.body.appendChild(overlay);

    const canvasWrap = document.createElement('div');
    canvasWrap.style.cssText = 'position:relative;flex:1;min-height:0;overflow:hidden';
    overlay.appendChild(canvasWrap);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.setSize(canvasWrap.clientWidth || window.innerWidth, canvasWrap.clientHeight || window.innerHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    canvasWrap.appendChild(renderer.domElement);

    const stage = new THREE.Scene();
    stage.background = new THREE.Color(0xa9b9bd);
    stage.fog = new THREE.Fog(0xa9b9bd, 160, 380);

    const hemi = new THREE.HemisphereLight(0xe8f1ff, 0x5b6049, 1.9);
    stage.add(hemi);
    const sun = new THREE.DirectionalLight(0xffedcf, 3.1);
    sun.position.set(-65, 100, 70);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.left = -95;
    sun.shadow.camera.right = 95;
    sun.shadow.camera.top = 95;
    sun.shadow.camera.bottom = -95;
    stage.add(sun);

    // Warm fill light inside Tower A furnished apartment so interior rooms are crisp & bright
    const aptLight = new THREE.PointLight(0xfff1d8, 22, 32, 1.4);
    aptLight.position.set(-18.5, 7.0, -8.5);
    stage.add(aptLight);

    const model = prepareGardenCourtScene(rawModelScene, { castShadow: true });
    stage.add(model);

    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(520, 520).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0x56634e, roughness: 1 })
    );
    ground.position.y = -0.02;
    ground.receiveShadow = true;
    stage.add(ground);

    const camera = new THREE.PerspectiveCamera(
      50,
      (canvasWrap.clientWidth || window.innerWidth) / Math.max(1, canvasWrap.clientHeight || window.innerHeight),
      0.15,
      800
    );
    const defaultPos = new THREE.Vector3(82, 54, 92);
    const defaultTarget = new THREE.Vector3(0, 12, 0);
    camera.position.copy(defaultPos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.copy(defaultTarget);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 2;
    controls.maxDistance = 210;
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.update();

    let mode = 'exterior'; // 'exterior' | 'interior' | 'walk' | 'tour'
    let inInterior = false;
    let lightMode = 0; // 0: Day, 1: Evening, 2: Night
    let roomLightsOn = true;
    let tvOn = false;
    let doorsOpen = false;
    let tourStart = 0;
    const keys = {};

    // Locate real interactive meshes inside the supplied GLB
    let tvMesh = null;
    const doorMeshes = [];
    model.traverse((o) => {
      if (!o.isMesh) return;
      const n = String(o.name || '');
      if (/Television screen/i.test(n)) {
        tvMesh = o;
        if (o.material) o.material = o.material.clone();
      } else if (/door/i.test(n) && n.startsWith('INTERIOR |')) {
        doorMeshes.push({ mesh: o, baseRotY: o.rotation.y, basePos: o.position.clone() });
      }
    });

    const toggleTV = (btn) => {
      tvOn = !tvOn;
      if (tvMesh?.material) {
        tvMesh.material.emissive = new THREE.Color(tvOn ? 0x3b82f6 : 0x000000);
        tvMesh.material.emissiveIntensity = tvOn ? 2.4 : 0;
      }
      if (btn) btn.textContent = tvOn ? 'TV: ON (E)' : 'TV: OFF (E)';
      statusBar.textContent = tvOn ? 'Television switched ON' : 'Television switched OFF';
    };

    const toggleDoors = (btn) => {
      doorsOpen = !doorsOpen;
      if (btn) btn.textContent = doorsOpen ? 'Doors: OPEN (E)' : 'Doors: CLOSED (E)';
      statusBar.textContent = doorsOpen ? 'Apartment doors opened' : 'Apartment doors closed';
    };

    const toggleRoomLights = (btn) => {
      roomLightsOn = !roomLightsOn;
      aptLight.intensity = roomLightsOn ? (lightMode === 2 ? 38 : 22) : 0;
      if (btn) btn.textContent = roomLightsOn ? 'Lights: ON' : 'Lights: OFF';
      statusBar.textContent = roomLightsOn ? 'Room lights ON' : 'Room lights OFF';
    };

    const goToFloor = (fl) => {
      mode = 'exterior';
      inInterior = false;
      controls.enabled = true;
      roomBar.hidden = false;
      const y = 3.5 + (fl - 1) * 3.4;
      camera.position.set(-56, y + 6, 36);
      controls.target.set(-20, y + 1.5, -8);
      controls.update();
      statusBar.textContent = fl === 1
        ? 'Tower A · Floor 01 (Furnished Sample Apartment)'
        : `Tower A · Floor ${String(fl).padStart(2, '0')} (Exterior inspection only)`;
    };

    const statusBar = document.createElement('div');
    statusBar.style.cssText =
      'position:absolute;top:max(58px,env(safe-area-inset-top,58px));left:10px;padding:6px 12px;border-radius:10px;background:rgba(16,26,22,0.86);color:#e6d7b3;font:600 12px system-ui;pointer-events:none;max-width:85vw';
    statusBar.textContent = 'Exterior View · Drag to orbit · Scroll/pinch to zoom';
    canvasWrap.appendChild(statusBar);

    const setInteriorVisible = (visible) => {
      model.traverse((o) => {
        if (o.name && o.name.startsWith('INTERIOR |')) o.visible = visible;
      });
    };
    setInteriorVisible(true);

    const roomBar = document.createElement('div');
    roomBar.style.cssText =
      'position:absolute;bottom:10px;left:50%;transform:translateX(-50%);display:flex;flex-wrap:wrap;gap:6px;justify-content:center;max-width:94vw';
    roomBar.hidden = true;
    canvasWrap.appendChild(roomBar);

    const mkBtn = (label, onClick) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.style.cssText =
        'min-height:40px;padding:8px 12px;border:1px solid rgba(214,197,154,0.45);border-radius:10px;background:rgba(20,35,28,0.92);color:#f7f1e4;font:600 12px system-ui;cursor:pointer';
      b.onclick = onClick;
      return b;
    };

    INTERIOR_ROOMS.forEach((rm) => {
      roomBar.appendChild(
        mkBtn(rm.label, () => {
          mode = 'interior';
          inInterior = true;
          controls.enabled = true;
          setInteriorVisible(true);
          camera.position.set(...rm.pos);
          controls.target.set(...rm.look);
          controls.update();
          statusBar.textContent = `Interior · ${rm.label} (Tower A Concept Unit)`;
        })
      );
    });

    const enterExterior = () => {
      mode = 'exterior';
      inInterior = false;
      controls.enabled = true;
      roomBar.hidden = true;
      camera.position.copy(defaultPos);
      controls.target.copy(defaultTarget);
      controls.update();
      statusBar.textContent = 'Exterior View · Drag to orbit · Scroll/pinch to zoom';
    };

    const enterInterior = () => {
      mode = 'interior';
      inInterior = true;
      controls.enabled = true;
      roomBar.hidden = false;
      setInteriorVisible(true);
      const rm = INTERIOR_ROOMS[0];
      camera.position.set(...rm.pos);
      controls.target.set(...rm.look);
      controls.update();
      statusBar.textContent = `Interior · ${rm.label} (Tower A Concept Unit)`;
    };

    const toggleWalk = () => {
      if (mode === 'walk') {
        mode = inInterior ? 'interior' : 'exterior';
        controls.enabled = true;
        statusBar.textContent = inInterior ? 'Interior View · Orbit or select a room' : 'Exterior View';
        return;
      }
      mode = 'walk';
      controls.enabled = false;
      if (inInterior) {
        camera.position.y = APT_BOUNDS.eyeY;
        statusBar.textContent = 'Walk Mode (Apartment) · WASD / Arrows (walled bounds)';
      } else {
        camera.position.set(0, CAMPUS_BOUNDS.eyeY, 30);
        controls.target.set(0, 8, -10);
        camera.lookAt(controls.target);
        statusBar.textContent = 'Walk Mode (Campus) · WASD / Arrows';
      }
    };

    const toggleTour = () => {
      if (mode === 'tour') {
        enterExterior();
        return;
      }
      mode = 'tour';
      inInterior = false;
      roomBar.hidden = true;
      controls.enabled = false;
      tourStart = performance.now();
      statusBar.textContent = 'Cinematic Tour · Orbiting Garden Court towers & grounds';
    };

    const cycleLighting = (btn) => {
      lightMode = (lightMode + 1) % 3; // 0 Day, 1 Evening, 2 Night
      const presets = [
        { label: 'Day View', bg: 0xa9b9bd, sun: 3.1, sunCol: 0xffedcf, hemi: 1.9, apt: 22, exp: 1.15 },
        { label: 'Evening View', bg: 0xd9925a, sun: 2.3, sunCol: 0xffa863, hemi: 1.1, apt: 28, exp: 1.08 },
        { label: 'Night View', bg: 0x0f1926, sun: 0.3, sunCol: 0x6ea0ff, hemi: 0.4, apt: 38, exp: 1.55 },
      ];
      const p = presets[lightMode];
      stage.background.set(p.bg);
      stage.fog.color.set(p.bg);
      sun.intensity = p.sun;
      sun.color.set(p.sunCol);
      hemi.intensity = p.hemi;
      aptLight.intensity = roomLightsOn ? p.apt : 0;
      renderer.toneMappingExposure = p.exp;
      btn.textContent = p.label;
    };

    // Floor selector bar (Tower A floors 01-08)
    const floorBar = document.createElement('div');
    floorBar.style.cssText =
      'position:absolute;right:10px;top:50%;transform:translateY(-50%);display:flex;flex-direction:column;gap:4px;z-index:2';
    for (let fl = 1; fl <= 8; fl++) {
      const fb = mkBtn(fl === 1 ? 'F1 ★' : `F${fl}`, () => goToFloor(fl));
      fb.style.minHeight = '32px';
      fb.style.padding = '4px 8px';
      floorBar.appendChild(fb);
    }
    canvasWrap.appendChild(floorBar);

    // Top control toolbar
    const topBar = document.createElement('div');
    topBar.style.cssText =
      'position:absolute;top:max(10px,env(safe-area-inset-top,10px));left:10px;right:10px;display:flex;flex-wrap:wrap;gap:6px;align-items:center';
    const lightBtn = mkBtn('Day View', () => cycleLighting(lightBtn));
    const tvBtn = mkBtn('TV: OFF (E)', () => toggleTV(tvBtn));
    const doorBtn = mkBtn('Doors: CLOSED (E)', () => toggleDoors(doorBtn));
    const rLightBtn = mkBtn('Lights: ON', () => toggleRoomLights(rLightBtn));
    topBar.append(
      mkBtn('✕ Back to City', () => closeViewer()),
      mkBtn('Exterior View', enterExterior),
      mkBtn('Interior View', enterInterior),
      mkBtn('Walk Mode', toggleWalk),
      mkBtn('Cinematic Tour', toggleTour),
      lightBtn,
      tvBtn,
      doorBtn,
      rLightBtn,
      mkBtn('Reset Camera', enterExterior)
    );
    canvasWrap.appendChild(topBar);

    // Real-estate information panel (honest concept demo metadata only)
    const infoPanel = document.createElement('div');
    infoPanel.style.cssText =
      'background:rgba(14,22,19,0.97);border-top:1px solid rgba(200,169,107,0.45);padding:10px 14px max(12px,env(safe-area-inset-bottom,12px));color:#f5f0e5;font:500 12px system-ui;display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between';
    const metaBox = document.createElement('div');
    metaBox.innerHTML =
      '<div style="font:800 15px system-ui;color:#f5e6c0;letter-spacing:0.05em">GARDEN COURT</div>' +
      '<div style="color:#c8d4c8">Category: Residential Community &bull; Illustrative Demonstration Concept</div>' +
      '<div style="color:#9ea9a1;font-size:11px">Tower A furnished sample apartment &amp; concept layout · No verified prices or builder details attached.</div>';
    const feedback = document.createElement('div');
    feedback.style.cssText = 'width:100%;font:600 12px system-ui;color:#e6d7b3';
    feedback.hidden = true;
    const actions = document.createElement('div');
    actions.style.cssText = 'display:flex;flex-wrap:wrap;gap:6px';
    actions.append(
      mkBtn('Floor Plan', () => {
        feedback.hidden = false;
        feedback.textContent = 'Illustrative Tower A layout: Living Room, Kitchen & Dining, Bedroom, Bathroom (no surveyed dimensions attached).';
        enterInterior();
      }),
      mkBtn('Contact Builder', () => {
        feedback.hidden = false;
        feedback.textContent = 'Demo concept only — verified builder contact details are not attached.';
      }),
      mkBtn('Request Site Visit', () => {
        feedback.hidden = false;
        feedback.textContent = 'Site visit request recorded locally (demonstration concept mode).';
      })
    );
    infoPanel.append(metaBox, actions, feedback);
    overlay.appendChild(infoPanel);

    const onKeyDown = (e) => {
      if (e.key === 'Escape') closeViewer();
      if (e.key === 'e' || e.key === 'E') {
        toggleTV(tvBtn);
        toggleDoors(doorBtn);
      }
      keys[e.key.toLowerCase()] = true;
    };
    const onKeyUp = (e) => { keys[e.key.toLowerCase()] = false; };
    const onResize = () => {
      const w = canvasWrap.clientWidth || window.innerWidth;
      const h = Math.max(1, canvasWrap.clientHeight || window.innerHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('resize', onResize);

    // Touch drag look in Walk Mode
    let walkDrag = null;
    renderer.domElement.addEventListener('pointerdown', (e) => {
      if (mode === 'walk') walkDrag = [e.clientX, e.clientY];
    });
    window.addEventListener('pointerup', () => { walkDrag = null; });
    renderer.domElement.addEventListener('pointermove', (e) => {
      if (mode !== 'walk' || !walkDrag) return;
      const dx = e.clientX - walkDrag[0];
      walkDrag = [e.clientX, e.clientY];
      camera.rotation.order = 'YXZ';
      camera.rotation.y -= dx * 0.005;
    });

    let alive = true;
    const clock = new THREE.Clock();
    const fwd = new THREE.Vector3();
    const right = new THREE.Vector3();

    function closeViewer() {
      if (!alive) return;
      alive = false;
      viewerOpen = false;
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('resize', onResize);
      controls.dispose();
      stage.traverse((o) => {
        if (o.isMesh) {
          o.geometry?.dispose?.();
          if (Array.isArray(o.material)) o.material.forEach((m) => m?.dispose?.());
          else o.material?.dispose?.();
        }
      });
      renderer.dispose();
      renderer.forceContextLoss?.();
      overlay.remove();
    }

    const animate = (now) => {
      if (!alive) return;
      const dt = Math.min(clock.getDelta(), 0.05);
      // Smoothly animate doors open/close and subtle TV glow pulse when ON
      for (const d of doorMeshes) {
        const targetOffset = doorsOpen ? 1.05 : 0;
        d.mesh.position.x += (d.basePos.x + targetOffset - d.mesh.position.x) * Math.min(1, dt * 6);
      }
      if (tvOn && tvMesh?.material) {
        tvMesh.material.emissiveIntensity = 2.0 + Math.sin(now * 0.006) * 0.55;
      }
      if (mode === 'walk') {
        camera.getWorldDirection(fwd);
        fwd.y = 0;
        fwd.normalize();
        right.crossVectors(fwd, camera.up).normalize();
        const spd = (inInterior ? 4.8 : 14) * dt;
        if (keys.w || keys.arrowup) camera.position.addScaledVector(fwd, spd);
        if (keys.s || keys.arrowdown) camera.position.addScaledVector(fwd, -spd);
        if (keys.a || keys.arrowleft) camera.position.addScaledVector(right, -spd);
        if (keys.d || keys.arrowright) camera.position.addScaledVector(right, spd);
        // Clamp to walls & floor so user can never fall through or clip outside
        const b = inInterior ? APT_BOUNDS : CAMPUS_BOUNDS;
        camera.position.x = Math.max(b.minX, Math.min(b.maxX, camera.position.x));
        camera.position.z = Math.max(b.minZ, Math.min(b.maxZ, camera.position.z));
        camera.position.y = b.eyeY;
      } else if (mode === 'tour') {
        const t = ((now - tourStart) % 24000) / 24000;
        const a = t * Math.PI * 2;
        camera.position.set(Math.cos(a) * 96, 28 + Math.sin(a) * 10, Math.sin(a) * 96);
        camera.lookAt(0, 13, 0);
        setInteriorVisible(t > 0.22 && t < 0.55);
      } else {
        controls.update();
      }
      renderer.render(stage, camera);
      requestAnimationFrame(animate);
    };
    requestAnimationFrame(animate);
  }

  const localPos = new THREE.Vector3();
  const inv = new THREE.Matrix4();

  function hits(x, z, radius = 1.0) {
    if (!loaded) return false;
    group.updateMatrixWorld();
    inv.copy(group.matrixWorld).invert();
    localPos.set(x, 0, z).applyMatrix4(inv);
    return colliders.some(([x0, x1, z0, z1]) => {
      const dx = localPos.x - Math.max(x0, Math.min(localPos.x, x1));
      const dz = localPos.z - Math.max(z0, Math.min(localPos.z, z1));
      return dx * dx + dz * dz < radius * radius;
    });
  }

  function update(carPos, speedMs = 0) {
    if (viewerOpen || !loaded) {
      card.hidden = true;
      return;
    }
    const ex = GARDEN_COURT_PLOT.x;
    const ez = GARDEN_COURT_PLOT.z + GARDEN_COURT_PLOT.entranceOffsetZ;
    const dist = Math.hypot(carPos.x - ex, carPos.z - ez);
    if (dist < 42) {
      card.hidden = false;
      distEl.textContent = Math.abs(speedMs) < 0.8
        ? 'Parked · Illustrative Concept Demo'
        : `${Math.round(dist)}m from entrance · Stop & park to explore`;
    } else {
      card.hidden = true;
    }
  }

  function getSearchPlace() {
    const ex = GARDEN_COURT_PLOT.x;
    const ez = GARDEN_COURT_PLOT.z + GARDEN_COURT_PLOT.entranceOffsetZ;
    const ll = toLatLng ? toLatLng(ex, ez) : { lat: 23.0387, lng: 72.5116 };
    return {
      id: 'prop-garden-court',
      name: 'Garden Court',
      category: 'Residential Community',
      subtitle: 'Concept Demo · 3D Exterior + Furnished Tower A Walkthrough',
      x: ex,
      z: ez,
      parkingX: ex,
      parkingZ: ez,
      lat: ll.lat,
      lng: ll.lng,
      playable: true,
      source: 'property',
    };
  }

  return { group, hits, update, getSearchPlace, openExplorer, isLoaded: () => loaded };
}
