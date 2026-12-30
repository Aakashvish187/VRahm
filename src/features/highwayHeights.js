/**
 * Highway Heights — Integrated 3D Property Showcase & Exterior Explorer
 * Loads the actual supplied GLB model (/models/properties/highway-heights/highway-heights.glb)
 * without replacing or substituting its geometry or materials.
 * Note: Raw GLB is Z-up (180x120x63.4m); rotated -90 deg on X to stand Y-up.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

export const HIGHWAY_HEIGHTS_URL = '/models/properties/highway-heights/highway-heights.glb';

// Verified clear empty land plot in Bodakdev dataset (0 road & 0 building overlaps)
export const HIGHWAY_HEIGHTS_PLOT = {
  x: -385,
  z: -667,
  heading: 0,
  entranceOffsetZ: 64,
};

function prepareHighwayHeightsScene(sourceRoot, { castShadow = false } = {}) {
  const root = sourceRoot.clone(true);
  // Convert trimesh Z-up export -> Three.js Y-up
  root.rotation.x = -Math.PI / 2;
  root.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(root);
  const center = new THREE.Vector3();
  box.getCenter(center);
  // Ground the paved forecourt cleanly at y = 0.05 (so road pad doesn't z-fight ground plane)
  root.position.set(-center.x, -box.min.y + 0.05, -center.z);
  root.updateMatrixWorld(true);

  root.traverse((obj) => {
    if (!obj.isMesh) return;
    obj.frustumCulled = true;
    const matName = String(obj.material?.name || obj.name || '').toLowerCase();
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
  wrapper.name = 'highway_heights_model';
  wrapper.add(root);
  return wrapper;
}

export function createHighwayHeights(scene, { toLatLng } = {}) {
  const group = new THREE.Group();
  group.name = 'highway_heights_property';
  group.position.set(HIGHWAY_HEIGHTS_PLOT.x, 0, HIGHWAY_HEIGHTS_PLOT.z);
  group.rotation.y = HIGHWAY_HEIGHTS_PLOT.heading;
  scene.add(group);

  let rawModelScene = null;
  let loaded = false;
  let viewerOpen = false;

  // Approximate local tower + podium colliders in Y-up wrapper space
  // (towers sit around X: -54..+54, Z: -33..+16 after Z-up->Y-up conversion)
  const colliders = [
    [-55, -16, -34, 18],
    [-18, 18, -36, 20],
    [16, 55, -34, 18],
  ];

  const loader = new GLTFLoader();
  loader.load(
    HIGHWAY_HEIGHTS_URL,
    (gltf) => {
      rawModelScene = gltf.scene;
      const worldModel = prepareHighwayHeightsScene(rawModelScene, { castShadow: false });
      group.add(worldModel);
      loaded = true;
    },
    undefined,
    (err) => {
      console.error('[HighwayHeights] Failed to load GLB:', err);
    }
  );

  // Subtle property boundary markers at entrance (non-blocking)
  const entranceMat = new THREE.MeshBasicMaterial({
    color: 0xc9a24d,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  });
  const entryRing = new THREE.Mesh(
    new THREE.RingGeometry(3.2, 4.2, 24).rotateX(-Math.PI / 2),
    entranceMat
  );
  entryRing.position.set(0, 0.14, HIGHWAY_HEIGHTS_PLOT.entranceOffsetZ);
  group.add(entryRing);

  // Mobile-friendly interaction card
  const card = document.createElement('div');
  card.style.cssText =
    'position:fixed;left:50%;bottom:max(14px,env(safe-area-inset-bottom,14px));transform:translateX(-50%);z-index:999;min-width:255px;max-width:min(380px,92vw);padding:12px 14px;border-radius:16px;background:rgba(18,22,28,0.94);color:#f5f1e8;font:500 13px system-ui;border:1px solid rgba(201,162,77,0.75);box-shadow:0 10px 30px rgba(0,0,0,0.48);display:flex;flex-direction:column;gap:6px';
  card.hidden = true;
  const titleEl = document.createElement('div');
  titleEl.style.cssText = 'font:800 15px system-ui;letter-spacing:0.04em;color:#f5e6c0';
  titleEl.textContent = 'HIGHWAY HEIGHTS';
  const subEl = document.createElement('div');
  subEl.style.cssText = 'font:500 12px system-ui;color:#d6d0c4';
  const exploreBtn = document.createElement('button');
  exploreBtn.type = 'button';
  exploreBtn.textContent = 'EXPLORE PROPERTY';
  exploreBtn.style.cssText =
    'margin-top:4px;min-height:44px;padding:10px 18px;border:0;border-radius:12px;background:#c9a24d;color:#111;font:800 14px system-ui;letter-spacing:0.03em;cursor:pointer';
  card.append(titleEl, subEl, exploreBtn);
  document.body.appendChild(card);

  exploreBtn.onclick = () => {
    if (!loaded || !rawModelScene || viewerOpen) return;
    openPropertyExplorer();
  };

  function openPropertyExplorer() {
    viewerOpen = true;
    card.hidden = true;

    const overlay = document.createElement('div');
    overlay.style.cssText =
      'position:fixed;inset:0;z-index:1100;background:#10161d;display:flex;flex-direction:column;touch-action:none';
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
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    canvasWrap.appendChild(renderer.domElement);

    const stage = new THREE.Scene();
    stage.background = new THREE.Color(0xc2d8ea);
    stage.fog = new THREE.Fog(0xc2d8ea, 260, 720);

    const hemi = new THREE.HemisphereLight(0xf6f9ff, 0x6f685c, 1.45);
    stage.add(hemi);
    const sun = new THREE.DirectionalLight(0xfff4df, 1.8);
    sun.position.set(110, 140, 130);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.left = -120;
    sun.shadow.camera.right = 120;
    sun.shadow.camera.top = 120;
    sun.shadow.camera.bottom = -120;
    stage.add(sun);

    const model = prepareHighwayHeightsScene(rawModelScene, { castShadow: true });
    stage.add(model);

    const ground = new THREE.Mesh(
      new THREE.CircleGeometry(280, 48).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0x8f948c, roughness: 0.96 })
    );
    ground.receiveShadow = true;
    stage.add(ground);

    const camera = new THREE.PerspectiveCamera(
      48,
      (canvasWrap.clientWidth || window.innerWidth) / Math.max(1, canvasWrap.clientHeight || window.innerHeight),
      0.5,
      1200
    );
    const defaultPos = new THREE.Vector3(105, 58, 145);
    const defaultTarget = new THREE.Vector3(0, 26, 0);
    camera.position.copy(defaultPos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.copy(defaultTarget);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 42;
    controls.maxDistance = 320;
    controls.maxPolarAngle = Math.PI * 0.48;
    controls.autoRotate = true;
    controls.autoRotateSpeed = 0.6;
    controls.update();

    // Top controls bar
    const topBar = document.createElement('div');
    topBar.style.cssText =
      'position:absolute;top:max(10px,env(safe-area-inset-top,10px));left:10px;right:10px;display:flex;flex-wrap:wrap;gap:8px;justify-content:space-between;align-items:center;pointer-events:none';
    const mkBtn = (label, onClick) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.style.cssText =
        'pointer-events:auto;min-height:40px;padding:8px 14px;border:1px solid rgba(255,255,255,0.2);border-radius:12px;background:rgba(16,22,29,0.88);color:#fff;font:600 13px system-ui;cursor:pointer';
      b.onclick = onClick;
      return b;
    };
    const leftControls = document.createElement('div');
    leftControls.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap';
    leftControls.append(
      mkBtn('✕ Back to City', () => closeViewer()),
      mkBtn('Reset Camera', () => {
        camera.position.copy(defaultPos);
        controls.target.copy(defaultTarget);
        controls.update();
      }),
      mkBtn('Toggle Orbit', (e) => {
        controls.autoRotate = !controls.autoRotate;
        e.currentTarget.textContent = controls.autoRotate ? 'Pause Orbit' : 'Auto Orbit';
      })
    );
    topBar.appendChild(leftControls);
    canvasWrap.appendChild(topBar);

    // Bottom property info panel (truthful metadata only — no invented prices/specs)
    const infoPanel = document.createElement('div');
    infoPanel.style.cssText =
      'background:rgba(15,20,26,0.97);border-top:1px solid rgba(201,162,77,0.45);padding:12px 14px max(12px,env(safe-area-inset-bottom,12px));color:#f5f1e8;font:500 13px system-ui;display:flex;flex-wrap:wrap;gap:12px;align-items:center;justify-content:space-between';
    const metaBox = document.createElement('div');
    metaBox.innerHTML =
      '<div style="font:800 16px system-ui;color:#f5e6c0;letter-spacing:0.03em">HIGHWAY HEIGHTS</div>' +
      '<div style="font:500 12px system-ui;color:#c9c3b6">Category: Commercial / Mixed-Use Complex &bull; Exterior 3D Asset</div>' +
      '<div style="font:500 11px system-ui;color:#9ea6b2">Pricing, builder details &amp; floor dimensions not attached (no verified listing).</div>';
    const statusMsg = document.createElement('div');
    statusMsg.style.cssText = 'width:100%;font:600 12px system-ui;color:#e6c471';
    statusMsg.hidden = true;

    const actions = document.createElement('div');
    actions.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px';
    const mkAction = (text, bg, fg, disabled, onClick) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = text;
      b.disabled = disabled;
      b.style.cssText = `min-height:42px;padding:8px 14px;border:0;border-radius:10px;background:${bg};color:${fg};font:700 13px system-ui;cursor:${disabled ? 'not-allowed' : 'pointer'};opacity:${disabled ? '0.55' : '1'}`;
      if (onClick) b.onclick = onClick;
      return b;
    };
    actions.append(
      mkAction('Exterior 3D', '#2e3a46', '#fff', false, () => {
        statusMsg.hidden = false;
        statusMsg.textContent = 'Drag to rotate 360°, pinch/scroll to zoom around Highway Heights.';
      }),
      mkAction('Interior Unavailable', '#262b32', '#b8b8b8', true, null),
      mkAction('Contact Builder', '#c9a24d', '#111', false, () => {
        statusMsg.hidden = false;
        statusMsg.textContent = 'Builder contact unavailable — no verified builder listing is attached to this 3D asset yet.';
      }),
      mkAction('Request Site Visit', '#1e5f45', '#fff', false, () => {
        statusMsg.hidden = false;
        statusMsg.textContent = 'Site visit request noted locally (demo mode). Verify builder listing to submit live bookings.';
      })
    );
    infoPanel.append(metaBox, actions, statusMsg);
    overlay.appendChild(infoPanel);

    let alive = true;
    const onResize = () => {
      const w = canvasWrap.clientWidth || window.innerWidth;
      const h = Math.max(1, canvasWrap.clientHeight || window.innerHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') closeViewer();
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('keydown', onKey);

    function closeViewer() {
      if (!alive) return;
      alive = false;
      viewerOpen = false;
      window.removeEventListener('resize', onResize);
      window.removeEventListener('keydown', onKey);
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

    const animate = () => {
      if (!alive) return;
      controls.update();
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
    const ex = HIGHWAY_HEIGHTS_PLOT.x;
    const ez = HIGHWAY_HEIGHTS_PLOT.z + HIGHWAY_HEIGHTS_PLOT.entranceOffsetZ;
    const dist = Math.hypot(carPos.x - ex, carPos.z - ez);
    if (dist < 46) {
      card.hidden = false;
      const parked = Math.abs(speedMs) < 0.8;
      subEl.textContent = parked
        ? 'Commercial / Mixed-Use • Parked near entrance'
        : `Commercial / Mixed-Use • ${Math.round(dist)}m from entrance — stop to inspect`;
    } else {
      card.hidden = true;
    }
  }

  function getSearchPlace() {
    const ex = HIGHWAY_HEIGHTS_PLOT.x;
    const ez = HIGHWAY_HEIGHTS_PLOT.z + HIGHWAY_HEIGHTS_PLOT.entranceOffsetZ;
    const ll = toLatLng ? toLatLng(ex, ez) : { lat: 23.0387, lng: 72.5116 };
    return {
      id: 'prop-highway-heights',
      name: 'Highway Heights',
      category: 'Commercial / Mixed-Use',
      subtitle: '3D Exterior Property Model • Bodakdev',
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

  return {
    group,
    hits,
    update,
    getSearchPlace,
    openPropertyExplorer,
    isLoaded: () => loaded,
  };
}
