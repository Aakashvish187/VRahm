// Three.js (r174) adapter. Creates NO renderer and NO animation loop.
// data = {pois,green,roads,buildings,kit_places,kit_roads,kit_buildings, osm?}
//   const city = await createVrahmCity(THREE, data, { loadGLB, assetBase: '/' });
//   scene.add(city.group);            // in your existing loop: city.update(camera);  city.setMood('night');
import { buildCity, prototypes, LANDMARKS, ISKCON, L } from './cityBuild.js';
import { makeTextures, SIZE } from './textures.js';

const lin = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };

function canvasTex(THREE, data, srgb) {
  const c = document.createElement('canvas'); c.width = c.height = SIZE;
  c.getContext('2d').putImageData(data, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t;
}
function makeMaterials(THREE) {
  const T = makeTextures();
  return T.albedo.map((img, layer) => {
    const color = new ImageData(new Uint8ClampedArray(img.data), SIZE, SIZE), rough = new ImageData(SIZE, SIZE);
    for (let i = 0; i < img.data.length; i += 4) {
      const cut = layer === L.RAIL || layer === L.LEAF, glass = cut ? 0 : img.data[i + 3];
      if (!cut) color.data[i + 3] = 255;
      rough.data[i] = rough.data[i + 1] = rough.data[i + 2] = 230 - glass * 0.78; rough.data[i + 3] = 255;
    }
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, map: canvasTex(THREE, color, true), roughnessMap: canvasTex(THREE, rough), roughness: 1,
      metalness: layer === L.GLASS ? 0.35 : 0, emissive: 0xffffff, emissiveMap: canvasTex(THREE, T.emissive[layer], true), emissiveIntensity: 0,
      side: THREE.DoubleSide, alphaTest: layer === L.RAIL || layer === L.LEAF ? 0.45 : 0 });
    m.name = 'vrahm-layer-' + layer; return m;
  });
}
// merge builder meshes into one BufferGeometry with one group per material layer
function toGeometry(THREE, meshes, nLayers) {
  const byLayer = Array.from({ length: nLayers }, () => []);
  for (const m of meshes) {
    if (!m || !m.count) continue;
    for (let i = 0; i < m.count; i += 3) {
      const layer = Math.min(nLayers - 1, Math.max(0, m.col[i * 4 + 3] | 0));
      byLayer[layer].push([m, i]);
    }
  }
  const total = byLayer.reduce((s, a) => s + a.length * 3, 0);
  const g = new THREE.BufferGeometry();
  if (!total) {
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(0), 3));
    return g;
  }
  const P = new Float32Array(total * 3), N = new Int8Array(total * 3), U = new Float32Array(total * 2), C = new Uint16Array(total * 3);
  let v = 0;
  byLayer.forEach((tris, layer) => {
    const start = v;
    for (const [m, i] of tris) for (let k = i; k < i + 3; k++, v++) {
      for (let c = 0; c < 3; c++) { P[v * 3 + c] = m.pos[k * 3 + c]; N[v * 3 + c] = m.nor[k * 4 + c]; C[v * 3 + c] = Math.round(lin(m.col[k * 4 + c]) * 65535); }
      U[v * 2] = m.uv[k * 2]; U[v * 2 + 1] = m.uv[k * 2 + 1];
    }
    if (v > start) g.addGroup(start, v - start, layer);
  });
  for (const [n, a, s] of [['position', P, 3], ['normal', N, 3], ['uv', U, 2], ['color', C, 3]]) g.setAttribute(n, new THREE.BufferAttribute(a, s, n === 'normal' || n === 'color'));
  g.computeBoundingSphere(); return g;
}

export async function createVrahmCity(THREE, data, { loadGLB, assetBase = '/', tile = 700, detailDistance = 700, propDistance = 1400, traffic = false } = {}) {
  // try the real landmark GLBs first; a footprint is only left as a slot if its model fails to load
  const loaded = [], excludeIds = new Set();
  if (loadGLB) for (const [id, lm] of [...Object.entries(LANDMARKS), ['iskcon', ISKCON]]) {
    try { const g = await loadGLB(assetBase + lm.glb); loaded.push([id, lm, g.scene || g]); excludeIds.add(id); }
    catch (e) { console.warn('[vrahm] landmark GLB not loaded:', lm.name, e.message); }
  }
  const city = buildCity(data, { excludeIds });
  const mats = makeMaterials(THREE), group = new THREE.Group(); group.name = 'vrahm-city';
  const tiles = new Map(), at = (x, z) => { const k = Math.floor(x / tile) + ':' + Math.floor(z / tile); if (!tiles.has(k)) tiles.set(k, { base: [], detail: [], inst: {}, c: new THREE.Vector3((Math.floor(x / tile) + .5) * tile, 0, (Math.floor(z / tile) + .5) * tile) }); return tiles.get(k); };
  for (const c of city.chunks) { const t = at(c.cx, c.cz); t.base.push(c.base); t.detail.push(c.detail); }
  for (const [kind, list] of Object.entries(city.instances)) {
    if (!traffic && /^(car|auto|bus|bike)$/.test(kind)) continue;
    for (const it of list) (at(it[0], it[2]).inst[kind] ||= []).push(it);
  }
  const protos = prototypes(), protoGeo = {}, dummy = new THREE.Object3D();
  for (const k in protos) protoGeo[k] = toGeometry(THREE, [protos[k]], mats.length);
  const isMobile = typeof window !== 'undefined' && Math.min(window.innerWidth, window.innerHeight) < 600;
  const lod = [];
  for (const t of tiles.values()) {
    const add = (o, max, cast) => { o.receiveShadow = true; o.castShadow = cast && !isMobile; group.add(o); if (max) lod.push([o, t.c, max + tile * 0.7]); };
    const baseGeo = toGeometry(THREE, t.base, mats.length);
    if (baseGeo.attributes.position.count > 0) add(new THREE.Mesh(baseGeo, mats), 0, true);
    const detailGeo = toGeometry(THREE, t.detail, mats.length);
    if (detailGeo.attributes.position.count > 0) add(new THREE.Mesh(detailGeo, mats), detailDistance, false);
    for (const [kind, list] of Object.entries(t.inst)) {
      const pg = protoGeo[kind];
      if (!pg || !pg.attributes.position.count || !list.length) continue;
      const im = new THREE.InstancedMesh(pg, mats, list.length);
      list.forEach((it, i) => { dummy.position.set(it[0], it[1], it[2]); dummy.rotation.set(0, -it[3], 0); dummy.scale.setScalar(it[4] ?? 1); dummy.updateMatrix(); im.setMatrixAt(i, dummy.matrix); });
      im.computeBoundingSphere(); add(im, propDistance, false);
    }
  }
  for (const [id, lm, obj] of loaded) {
    const spot = id === 'iskcon' ? ISKCON : city.report.landmarks.find(r => r.id === id);
    const c = new THREE.Box3().setFromObject(obj).getCenter(new THREE.Vector3());
    // models authored around their own origin are moved to the footprint; world-space models are left alone.
    if (spot && Math.hypot(c.x, c.z) < 80) obj.position.set(spot.x, 0, spot.z);
    obj.name = lm.name; group.add(obj);
  }
  const moods = { day: [0, 1], sunset: [0.25, 1], night: [1.2, 1], rain: [0.4, 0.3] };
  let activeMood = '';
  return {
    group,
    report: city.report,
    footprints: city.footprints,
    places: city.places,
    update(camera) { for (const [o, c, d] of lod) o.visible = Math.hypot(camera.position.x - c.x, camera.position.z - c.z, camera.position.y) < d; },
    setMood(name) {
      if (name === activeMood) return;
      activeMood = name;
      const [emi, wet] = moods[name] || moods.day;
      mats.forEach((m, i) => { m.emissiveIntensity = i === L.LAMP ? Math.max(0.05, emi * 4) : emi; if (i === L.ASPHALT || i === L.PAVER) { m.roughness = wet; m.metalness = wet < 1 ? 0.25 : 0; } });
    },
    dispose() { group.traverse(o => o.geometry?.dispose()); mats.forEach(m => { m.map.dispose(); m.roughnessMap.dispose(); m.emissiveMap.dispose(); m.dispose(); }); },
  };
}
