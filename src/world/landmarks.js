import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { createPropertyKit } from './vrahm-property.js';

const GREENS = '/models/properties/satellite-greens/';
const kit = createPropertyKit(THREE);
const loader = new GLTFLoader();
const load = async (url) => kit.prepare((await loader.loadAsync(url)).scene);

// near = OSM position [x, z]. real:false means the position is only a placeholder.
// box = model bounds [minX, maxX, minZ, maxZ] in metres
const SITES = [
  { id: 'acropolis-mall', name: 'Acropolis Mall', near: [410, -1446], real: true, box: [-36, 36, -32, 9] },
  { id: 'iscon-mega-mall', name: 'Iscon Mega Mall', near: [-560, 604], real: true, box: [-62, 36, -28, 22] },
  { id: 'shivalik-shilp', name: 'Shivalik Shilp', near: [-677, 1040], real: true, box: [-42, 42, -42, 42] },
  { id: 'palladium', name: 'Palladium', near: [-130, -580], real: false, box: [-64, 66, -36, 30] },
  { id: 'tower-unnamed', name: 'Tower (unnamed)', near: [60, -284], real: false, box: [-30, 38, -24, 24] },
  { id: 'greens', name: 'Satellite Greens (demo)', near: [-748, 140], real: false, box: [-40, 40, -32, 32] },
];
const LOT = 14; // parking strip in front of each mall

// Call BEFORE buildCity: finds road-free land and clears OSM footprints under each site
export function planLandmarks(data) {
  const road = new Set();
  const key = (x, z) => `${Math.floor(x / 4)},${Math.floor(z / 4)}`;
  for (const [w, f] of data.r) {
    for (let i = 0; i + 3 < f.length; i += 2) {
      const ax = f[i], az = -f[i + 1], dx = f[i + 2] - ax, dz = -f[i + 3] - az;
      const len = Math.hypot(dx, dz) || 1, r = w / 2 + 7;
      for (let s = 0; s <= len; s += 3) {
        for (let u = -r; u <= r; u += 3) road.add(key(ax + (dx * s) / len - (dz * u) / len, az + (dz * s) / len + (dx * u) / len));
      }
    }
  }
  const taken = [];
  const rect = (s, x, z, turn) => {
    const [a, b, c, d0] = s.box, d = s.id === 'greens' ? d0 : d0 + LOT;
    const pts = [[a, c], [b, d]].map(([px, pz]) => [
      x + px * Math.cos(turn) + pz * Math.sin(turn), z - px * Math.sin(turn) + pz * Math.cos(turn)]);
    return [Math.min(pts[0][0], pts[1][0]), Math.max(pts[0][0], pts[1][0]), Math.min(pts[0][1], pts[1][1]), Math.max(pts[0][1], pts[1][1])];
  };
  const free = ([x0, x1, z0, z1]) => {
    if (taken.some(([a, b, c, d]) => x0 < b && x1 > a && z0 < d && z1 > c)) return false;
    for (let x = x0; x <= x1 + 3; x += 4) for (let z = z0; z <= z1 + 3; z += 4) if (road.has(key(x, z))) return false;
    return true;
  };
  const nearRoad = (x, z) => {
    for (let r = 0; r < 200; r += 4) if (road.has(key(x, z + r)) || road.has(key(x, z - r)) || road.has(key(x + r, z)) || road.has(key(x - r, z))) return r;
    return 200;
  };

  for (const s of SITES) {
    search: for (let r = 0; r <= 900; r += 8) {
      const n = Math.max(1, Math.round((Math.PI * 2 * r) / 8));
      for (let k = 0; k < n; k++) {
        const x = s.near[0] + r * Math.cos((k / n) * Math.PI * 2);
        const z = s.near[1] + r * Math.sin((k / n) * Math.PI * 2);
        // turn so that the front (+Z) looks at the closest road
        const turns = [0, Math.PI / 2, Math.PI, -Math.PI / 2]
          .filter((t) => free(rect(s, x, z, t)))
          .sort((a, b) => nearRoad(x + Math.sin(a) * 60, z + Math.cos(a) * 60) - nearRoad(x + Math.sin(b) * 60, z + Math.cos(b) * 60));
        if (turns.length) {
          Object.assign(s, { x, z, turn: turns[0], area: rect(s, x, z, turns[0]) });
          taken.push(s.area);
          break search;
        }
      }
    }
  }

  data.b.forEach((b) => {
    const f = b[1];
    const xs = f.filter((_, i) => i % 2 === 0), zs = f.filter((_, i) => i % 2).map((v) => -v);
    const hit = taken.find(([a, c, d, e]) => Math.min(...xs) < c && Math.max(...xs) > a && Math.min(...zs) < e && Math.max(...zs) > d);
    if (hit) { // keep the index, shrink the footprint to nothing
      const x = hit[0], y = -hit[2];
      b[0] = 0.01;
      b[1] = [x, y, x + 0.1, y, x, y + 0.1];
    }
  });
  globalThis.__vrahmGreens = SITES.find((s) => s.id === 'greens' && s.area);
  return { attach };
}

// 1 m grid of everything in a model that stands at car height
function solidCells(model, cells) {
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), p = new THREE.Vector3();
  model.updateMatrixWorld(true);
  model.traverse((o) => {
    if (!o.isMesh) return;
    const pos = o.geometry.attributes.position, idx = o.geometry.index;
    const count = idx ? idx.count : pos.count;
    for (let i = 0; i < count; i += 3) {
      [a, b, c].forEach((v, k) => v.fromBufferAttribute(pos, idx ? idx.getX(i + k) : i + k).applyMatrix4(o.matrixWorld));
      if (Math.max(a.y, b.y, c.y) < 0.6 || Math.min(a.y, b.y, c.y) > 2) continue;
      const n = Math.ceil(Math.max(a.distanceTo(b), a.distanceTo(c), b.distanceTo(c)) / 0.7) || 1;
      for (let u = 0; u <= n; u++) for (let v = 0; u + v <= n; v++) {
        p.set(0, 0, 0).addScaledVector(a, u / n).addScaledVector(b, v / n).addScaledVector(c, 1 - (u + v) / n);
        cells.add(`${Math.floor(p.x)},${Math.floor(p.z)}`);
      }
    }
  });
}

function parkingLot(site, spots) {
  const [a, b, , d] = site.box;
  const g = new THREE.Group();
  const flat = (w, h, color, x, y, z) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color }));
    m.position.set(x, y, z);
    g.add(m);
  };
  flat(b - a, LOT, 0x3a3f45, (a + b) / 2, 0.14, d + LOT / 2);
  for (let i = 0, x = a + 4; x < b - 4 && i < 12; i++, x += 3.4) {
    flat(0.15, 5, 0xf4f1e8, x - 1.7, 0.16, d + LOT / 2);
    flat(0.15, 5, 0xf4f1e8, x + 1.7, 0.16, d + LOT / 2);
    spots.push({ x, z: d + LOT / 2 });
  }
  return g;
}

function attach(scene, city) {
  const cells = new Set(), parks = [];
  let greens = null, speedNow = 0;
  const baseSolid = city.solid;
  const v = new THREE.Vector3();
  city.solid = (x, z) => baseSolid(x, z) || cells.has(`${Math.floor(x)},${Math.floor(z)}`) || !!greens?.hits(v.set(x, 0, z), 0.3);

  // Non-blocking compact mobile-friendly approach pill & property arrival card
  const pill = document.createElement('div');
  pill.style.cssText = 'position:fixed;left:50%;top:14px;transform:translateX(-50%);z-index:998;padding:8px 14px;border-radius:16px;background:rgba(20,24,30,0.88);color:#f5f1e8;font:600 13px system-ui;border:1px solid rgba(201,162,77,0.55);pointer-events:none;max-width:90vw;text-align:center';
  pill.hidden = true;
  document.body.appendChild(pill);

  const card = document.createElement('div');
  card.style.cssText = 'position:fixed;left:50%;bottom:max(14px,env(safe-area-inset-bottom,14px));transform:translateX(-50%);z-index:999;min-width:260px;max-width:min(380px,92vw);padding:12px 14px;border-radius:16px;background:rgba(20,24,30,0.94);color:#f5f1e8;font:500 13px system-ui;border:1px solid rgba(201,162,77,0.7);box-shadow:0 10px 30px rgba(0,0,0,0.45);display:flex;flex-direction:column;gap:6px';
  card.hidden = true;
  const cardTitle = document.createElement('div');
  cardTitle.style.cssText = 'font:700 15px system-ui;color:#fff';
  const cardMeta = document.createElement('div');
  cardMeta.style.cssText = 'font:500 12px system-ui;color:#d6d0c4;line-height:1.35';
  const cardNote = document.createElement('div');
  cardNote.style.cssText = 'font:500 11px system-ui;color:#e6c471';
  const button = document.createElement('button');
  button.type = 'button';
  button.style.cssText = 'margin-top:4px;min-height:44px;padding:10px 18px;border:0;border-radius:12px;background:#c9a24d;color:#111;font:700 15px system-ui;cursor:pointer';
  card.append(cardTitle, cardMeta, cardNote, button);
  document.body.appendChild(card);
  let current = null;
  button.onclick = () => current && openViewer(current);

  for (const s of SITES.filter((x) => x.area)) {
    const group = new THREE.Group();
    group.position.set(s.x, 0, s.z);
    group.rotation.y = s.turn;
    scene.add(group);
    const spots = [];
    if (s.id === 'greens') {
      Promise.all([load(GREENS + 'satellite_greens_lod0.glb'), load(GREENS + 'satellite_greens_lod1.glb'),
        fetch(GREENS + 'satellite_greens.json').then((r) => r.json())]).then(([near, far, meta]) => {
        const lod = new THREE.LOD().addLevel(near, 0).addLevel(far, 220);
        group.add(lod);
        greens = kit.createProperty(group, meta);
        parks.push({ site: s, group, spots: meta.slots, meta });
      }).catch((e) => console.warn('greens', e));
      continue;
    }
    group.add(parkingLot(s, spots));
    parks.push({ site: s, group, spots });
    const url = (n) => `/models/landmarks/${s.id}/model_lod${n}.glb`;
    Promise.all([0, 1, 2].map((n) => load(url(n)))).then(([l0, l1, l2]) => {
      group.add(new THREE.LOD().addLevel(l0, 0).addLevel(l1, 180).addLevel(l2, 450));
      group.updateMatrixWorld(true);
      const clone = l0.clone();
      clone.applyMatrix4(group.matrixWorld);
      solidCells(clone, cells);
    }).catch((e) => console.warn(s.id, e));
  }

  // Full-screen viewer with its own renderer: orbit a mall, or walk through the demo flat
  async function openViewer(park) {
    button.hidden = true;
    const box = document.createElement('div');
    box.style.cssText = 'position:fixed;inset:0;z-index:1000;background:#aeccec;touch-action:none';
    document.body.appendChild(box);
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(innerWidth, innerHeight);
    box.appendChild(renderer.domElement);
    const stage = new THREE.Scene();
    stage.background = new THREE.Color(0xaeccec);
    stage.add(new THREE.HemisphereLight(0xffffff, 0x777066, 2.4));
    const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.1, 900);
    const bar = document.createElement('div');
    bar.style.cssText = 'position:absolute;top:env(safe-area-inset-top,0);left:0;right:0;display:flex;flex-wrap:wrap;gap:8px;padding:12px;justify-content:center';
    box.appendChild(bar);
    const add = (text, fn) => {
      const b = document.createElement('button');
      b.textContent = text;
      b.style.cssText = 'padding:10px 14px;border:0;border-radius:18px;background:#1d2630;color:#fff;font:600 14px system-ui';
      b.onclick = fn;
      bar.appendChild(b);
    };
    let alive = true, walk = null, angle = 0, last = performance.now(), drag = null;
    const closeViewer = () => {
      alive = false;
      window.removeEventListener('keydown', onKey);
      renderer.dispose();
      renderer.forceContextLoss();
      box.remove();
    };
    const onKey = (e) => {
      if (e.key === 'Escape') closeViewer();
      if (walk && (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A')) walk.look(-18, 0);
      if (walk && (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D')) walk.look(18, 0);
    };
    window.addEventListener('keydown', onKey);
    add('✕ Back to City', closeViewer);
    renderer.domElement.onpointerdown = (e) => { drag = [e.clientX, e.clientY]; };
    renderer.domElement.onpointerup = () => { drag = null; };
    renderer.domElement.onpointermove = (e) => {
      if (!drag) return;
      const dx = e.clientX - drag[0], dy = e.clientY - drag[1];
      drag = [e.clientX, e.clientY];
      if (walk) walk.look(dx, dy); else angle -= dx * 0.008;
    };
    const showOutside = async () => {
      const s = park.site;
      const model = await load(s.id === 'greens' ? GREENS + 'satellite_greens_lod0.glb' : `/models/landmarks/${s.id}/model_lod0.glb`);
      stage.add(model);
    };
    if (park.meta) {
      stage.add(await load(GREENS + 'sample_flat_3bhk.glb'));
      walk = kit.createWalkthrough(camera, park.meta);
      walk.start();
      park.meta.rooms.forEach((r) => add(r.label, () => walk.goTo(r.id)));
    } else {
      const note = document.createElement('div');
      note.textContent = `${park.site.name} • Exterior 360° only (indoor model unavailable${park.site.real ? '' : ' • approx. location'})`;
      note.style.cssText = 'position:absolute;bottom:max(16px,env(safe-area-inset-bottom,16px));left:50%;transform:translateX(-50%);padding:8px 14px;border-radius:14px;background:rgba(20,24,30,0.88);color:#f5f1e8;font:600 12px system-ui;text-align:center;max-width:90vw';
      box.appendChild(note);
      add(park.site.name, () => {});
      await showOutside();
    }
    const tick = (now) => {
      if (!alive) return;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (walk) walk.update(dt);
      else {
        if (!drag) angle += dt * 0.15;
        const [x0, x1, z0, z1] = park.site.box, r = Math.max(x1 - x0, z1 - z0) * 1.1;
        const tall = park.site.id === 'tower-unnamed' ? 55 : 18;
        camera.position.set(Math.sin(angle) * r, tall * 1.8, Math.cos(angle) * r);
        camera.lookAt(0, tall * 0.6, 0);
      }
      renderer.render(stage, camera);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  const local = new THREE.Vector3();
  const getSearchPlaces = (toLatLng) =>
    SITES.filter((s) => s.area && (s.real || s.id === 'greens')).map((s) => {
      const frontDist = s.box[3] + (s.id === 'greens' ? 0 : LOT / 2);
      const px = s.x + Math.sin(s.turn) * frontDist;
      const pz = s.z + Math.cos(s.turn) * frontDist;
      const ll = toLatLng ? toLatLng(px, pz) : { lat: 23.0387, lng: 72.5116 };
      return {
        id: `lm-${s.id}`,
        name: s.name,
        category: s.id === 'greens' ? 'Demo Residential' : 'Landmark / Mall',
        subtitle: s.id === 'greens'
          ? 'Fictional Demo • 3BHK Walkthrough + Parking'
          : s.real
            ? 'OSM-based • Exterior 360° + Parking'
            : 'Approx. Placeholder • Exterior 360°',
        x: px,
        z: pz,
        parkingX: px,
        parkingZ: pz,
        lat: ll.lat,
        lng: ll.lng,
        playable: true,
        source: 'landmark',
      };
    });

  globalThis.__vrahmLandmarks = {
    getSearchPlaces,
    update(carPos, speed) {
      speedNow = Math.abs(speed);
      let parked = null;
      let approaching = null;
      let approachDist = Infinity;
      for (const p of parks) {
        p.group.updateMatrixWorld();
        p.group.worldToLocal(local.copy(carPos));
        const inSlot = p.spots.some((s) => Math.abs(local.x - s.x) < 1.6 && Math.abs(local.z - s.z) < 2.8);
        if (inSlot && speedNow < 0.5) {
          parked = p;
          break;
        }
        const entryZ = p.site.box[3] + (p.site.id === 'greens' ? 4 : LOT / 2);
        const d = Math.hypot(local.x, local.z - entryZ);
        if (d < 28 && d < approachDist) {
          approachDist = d;
          approaching = { p, d, inSlot };
        }
      }
      current = parked;
      if (parked) {
        pill.hidden = true;
        card.hidden = false;
        const isGreens = parked.site.id === 'greens';
        const status = isGreens ? 'Fictional Demo' : parked.site.real ? 'OSM Location • Approx. 3D Model' : 'Approx. Placeholder';
        cardTitle.textContent = parked.site.name;
        cardMeta.textContent = `${isGreens ? 'Residential Project' : 'Commercial Landmark'} • ${status} • Parked in slot`;
        cardNote.textContent = isGreens
          ? '3BHK interior walkthrough available (living, bedrooms, kitchen).'
          : 'Exterior 360° view only — indoor model not available.';
        button.textContent = isGreens ? 'Visit 3BHK Interior' : `Visit ${parked.site.name}`;
      } else if (approaching) {
        card.hidden = true;
        pill.hidden = false;
        pill.textContent = approaching.inSlot
          ? `${approaching.p.site.name} • Stop completely to visit`
          : `${approaching.p.site.name} (${Math.round(approaching.d)}m) • Park inside a marked slot`;
      } else {
        card.hidden = true;
        pill.hidden = true;
      }
    },
    list: SITES,
  };
}
