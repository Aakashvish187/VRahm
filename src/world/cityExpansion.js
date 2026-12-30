import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { kitToVrahm } from '../geo/coords.js';
import { getSuppressedOsmIds } from '../data/landmarkRegistry.js';

const MAP_BASE = '/models/map';
const CELL = 40;

/**
 * Integrates the expanded Ahmedabad city kit (vrahm_map.json + vrahm_map.glb)
 * into VRAHM's metric coordinate system with OSM-ID deduplication,
 * 500m tile batching, instanced trees, Vastrapur Lake, and road-graph merging.
 */
export async function createCityExpansion(scene, { existingOsmMeta = null, city = null } = {}) {
  const res = await fetch(`${MAP_BASE}/vrahm_map.json`);
  if (!res.ok) throw new Error(`Failed to load vrahm_map.json: ${res.status}`);
  const data = await res.json();

  const originOffset = kitToVrahm(0, 0, data.origin);
  const mlVrahm = 110742;
  const moVrahm = 111320 * Math.cos((23.036497 * Math.PI) / 180);
  const scaleX = moVrahm / (data.origin?.mPerDegLon || 102492.3);
  const scaleZ = mlVrahm / (data.origin?.mPerDegLat || 110744.6);

  const toVrahmXZ = (xk, zk) => ({
    x: originOffset.x + xk * scaleX,
    z: originOffset.z + zk * scaleZ,
  });

  // Deduplicate against existing bodakdev_osm_meta.json + custom 3D landmarks
  const existingIds = new Set(
    (existingOsmMeta?.bMeta || []).map((b) => String(b?.osmId || '').replace(/^way\//, ''))
  );
  for (const id of getSuppressedOsmIds()) {
    existingIds.add(String(id).replace(/^way\//, ''));
  }

  // Transform & index non-overlapping buildings + water
  const bGrid = new Map();
  const rGrid = new Map();
  const buildings = [];
  const roadSegments = [];

  function insertGrid(grid, x0, z0, x1, z1, item) {
    for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++) {
      for (let j = Math.floor(z0 / CELL); j <= Math.floor(z1 / CELL); j++) {
        const k = `${i},${j}`;
        let arr = grid.get(k);
        if (!arr) grid.set(k, (arr = []));
        arr.push(item);
      }
    }
  }
  const atGrid = (grid, x, z) => grid.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`) || [];

  for (const b of data.buildings || []) {
    const bid = String(b.id);
    if (existingIds.has(bid)) continue;
    if (b.base || b.kind === 'roof' || !Array.isArray(b.poly) || b.poly.length < 3) continue;

    const poly = b.poly.map(([px, pz]) => {
      const v = toVrahmXZ(px, pz);
      return [v.x, v.z];
    });
    const center = toVrahmXZ(b.x, b.z);
    const xs = poly.map((p) => p[0]);
    const zs = poly.map((p) => p[1]);
    const rec = {
      id: bid,
      name: b.name || null,
      kind: b.kind || 'yes',
      height: b.height || 9,
      heightEstimated: Boolean(b.heightEstimated),
      cx: center.x,
      cz: center.z,
      poly,
      minX: Math.min(...xs),
      maxX: Math.max(...xs),
      minZ: Math.min(...zs),
      maxZ: Math.max(...zs),
    };
    buildings.push(rec);
    insertGrid(bGrid, rec.minX, rec.minZ, rec.maxX, rec.maxZ, rec);
  }

  for (const wPoly of data.water || []) {
    if (!Array.isArray(wPoly) || wPoly.length < 3) continue;
    const poly = wPoly.map(([px, pz]) => {
      const v = toVrahmXZ(px, pz);
      return [v.x, v.z];
    });
    const xs = poly.map((p) => p[0]);
    const zs = poly.map((p) => p[1]);
    insertGrid(bGrid, Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs), {
      id: 'water-vastrapur',
      isWater: true,
      poly,
    });
  }

  // Convert road segments to VRAHM world space and merge non-overlapping ones into city graph
  const expandedPaths = [];
  for (const s of data.roads || []) {
    const p0 = toVrahmXZ(s[0], s[1]);
    const p1 = toVrahmXZ(s[2], s[3]);
    const w = s[4] || 8;
    const y0 = s[5] || 0;
    const y1 = s[6] || 0;
    const name = s[7] || '';
    const seg = [p0.x, p0.z, p1.x, p1.z, w, y0, y1, name];
    roadSegments.push(seg);

    const h = w * 0.5 + 1;
    insertGrid(
      rGrid,
      Math.min(p0.x, p1.x) - h,
      Math.min(p0.z, p1.z) - h,
      Math.max(p0.x, p1.x) + h,
      Math.max(p0.z, p1.z) + h,
      seg
    );

    if (w > 3 && city?.paths && city?.nodes) {
      // Skip western segments that already exist inside bodakdev.json bounds (maxX ~901m) unless elevated
      const midX = (p0.x + p1.x) * 0.5;
      const inBodakdevCore = midX < 920 && y0 < 0.5 && y1 < 0.5;
      if (!inBodakdevCore) {
        const q = [new THREE.Vector2(p0.x, p0.z), new THREE.Vector2(p1.x, p1.z)];
        const layer = y0 > 0.5 || y1 > 0.5 ? 1 : 0;
        const pathObj = { w, q, layer, name, highway: '', oneway: false, isExpanded: true };
        expandedPaths.push(pathObj);
        city.paths.push(pathObj);
        const k0 = `${Math.round(p0.x)},${Math.round(p0.z)}`;
        const k1 = `${Math.round(p1.x)},${Math.round(p1.z)}`;
        (city.nodes[k0] = city.nodes[k0] || []).push([pathObj, 0]);
        (city.nodes[k1] = city.nodes[k1] || []).push([pathObj, 1]);
      }
    }
  }

  // Instanced trees (1,125 trees, filtered against existing buildings/roads)
  const treePoints = [];
  for (const [tx, tz, ts] of data.trees || []) {
    const v = toVrahmXZ(tx, tz);
    if (city?.solid && city.solid(v.x, v.z)) continue;
    treePoints.push([v.x, v.z, ts || 1]);
  }
  if (treePoints.length > 0) {
    const treeGroup = new THREE.Group();
    treeGroup.name = 'expanded-city-trees';
    const crown = new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(2.1, 0),
      new THREE.MeshStandardMaterial({ color: 0x3f783b, roughness: 0.88, flatShading: true }),
      treePoints.length
    );
    const trunk = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.2, 0.26, 2.3, 5),
      new THREE.MeshStandardMaterial({ color: 0x634832, roughness: 0.94 }),
      treePoints.length
    );
    crown.castShadow = true;
    const dummy = new THREE.Object3D();
    treePoints.forEach(([x, z, s], i) => {
      dummy.scale.setScalar(s);
      dummy.position.set(x, 3.3 * s, z);
      dummy.updateMatrix();
      crown.setMatrixAt(i, dummy.matrix);
      dummy.position.y = 1.15 * s;
      dummy.updateMatrix();
      trunk.setMatrixAt(i, dummy.matrix);
    });
    treeGroup.add(crown, trunk);
    scene.add(treeGroup);
  }

  // Load & batch vrahm_map.glb in 500m tiles (skipping overlapping buildings & duplicate ground)
  const expansionRoot = new THREE.Group();
  expansionRoot.name = 'vrahm-city-expansion-root';
  scene.add(expansionRoot);

  const loader = new GLTFLoader();
  loader.load(
    `${MAP_BASE}/vrahm_map.glb`,
    (gltf) => {
      const root = gltf.scene;
      root.position.set(originOffset.x, 0, originOffset.z);
      root.scale.set(scaleX, 1, scaleZ);
      root.updateMatrixWorld(true);

      let winTex = null;
      root.traverse((o) => {
        if (!winTex && o.isMesh && o.material?.map) winTex = o.material.map;
      });
      if (winTex) {
        winTex.wrapS = winTex.wrapT = THREE.RepeatWrapping;
        winTex.anisotropy = 4;
      }

      const solidMat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.84,
        metalness: 0.06,
        side: THREE.DoubleSide,
        flatShading: true,
      });
      const texMat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.72,
        metalness: 0.14,
        side: THREE.DoubleSide,
        flatShading: true,
        map: winTex,
      });
      const waterMat = new THREE.MeshStandardMaterial({
        color: 0x3b7ea6,
        roughness: 0.16,
        metalness: 0.22,
        envMapIntensity: 1.25,
      });

      const buckets = new Map();
      const v = new THREE.Vector3();
      const c = new THREE.Color();

      // The kit's road meshes span the whole city, so they also cover roads already drawn from
      // bodakdev.json. Drop every kit road triangle that sits on one of those carriageways.
      const mainGrid = new Map();
      for (const path of city?.paths || []) {
        if (path.isExpanded) continue;
        for (let i = 1; i < path.q.length; i++) {
          const a = path.q[i - 1];
          const b2 = path.q[i];
          const h = path.w / 2 + 6;
          insertGrid(mainGrid, Math.min(a.x, b2.x) - h, Math.min(a.y, b2.y) - h, Math.max(a.x, b2.x) + h, Math.max(a.y, b2.y) + h, [a.x, a.y, b2.x, b2.y, h]);
        }
      }
      const onMainRoad = (x, z) =>
        atGrid(mainGrid, x, z).some(([ax, az, bx, bz, h]) => {
          const dx = bx - ax;
          const dz = bz - az;
          const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
          return Math.hypot(x - ax - dx * t, z - az - dz * t) < h;
        });

      root.traverse((o) => {
        if (!o.isMesh) return;
        const name = o.name || '';
        // Skip flat ground (VRAHM uses TerrainDisplacement)
        if (name === 'ground__ground') return;
        // Skip overlapping buildings already built in bodakdev.json or replaced by custom landmarks
        if (name.startsWith('lm_')) {
          const rest = name.slice(3);
          const osmId = rest.split('__')[0];
          if (existingIds.has(osmId)) return;
        }

        const g = o.geometry;
        const pos = g.attributes.position;
        const uv = g.attributes.uv;
        const idx = g.index;
        const col = o.material?.color || c.setHex(0xd8d2c5);
        g.computeBoundingBox();
        g.boundingBox.getCenter(v);
        v.applyMatrix4(o.matrixWorld);

        const isWater = name === 'ground__water';
        // Skip western road/landuse meshes already covered by bodakdev.json (maxX ~901m) to prevent z-fighting
        if (!isWater && !name.startsWith('lm_') && !name.startsWith('flyover') && !name.startsWith('metro') && v.x < 920) {
          return;
        }

        const bucketType = isWater ? 'w' : o.material?.map ? 't' : 's';
        const tx = Math.floor(v.x / 500);
        const tz = Math.floor(v.z / 500);
        const key = `${tx}_${tz}_${bucketType}`;
        let b = buckets.get(key);
        if (!b) buckets.set(key, (b = { tx, tz, p: [], c: [], u: [], i: [], type: bucketType }));

        const base = b.p.length / 3;
        for (let k = 0; k < pos.count; k++) {
          v.fromBufferAttribute(pos, k).applyMatrix4(o.matrixWorld);
          b.p.push(v.x, v.y, v.z);
          b.c.push(col.r, col.g, col.b);
          b.u.push(uv ? uv.getX(k) : 0, uv ? uv.getY(k) : 0);
        }
        const count = idx ? idx.count : pos.count;
        const roadMesh = name.startsWith('roads__');
        for (let k = 0; k < count; k += 3) {
          const tri = [0, 1, 2].map((n) => base + (idx ? idx.getX(k + n) : k + n));
          if (roadMesh) {
            const cx = (b.p[tri[0] * 3] + b.p[tri[1] * 3] + b.p[tri[2] * 3]) / 3;
            const cz = (b.p[tri[0] * 3 + 2] + b.p[tri[1] * 3 + 2] + b.p[tri[2] * 3 + 2]) / 3;
            if (onMainRoad(cx, cz)) continue;
          }
          b.i.push(...tri);
        }
      });

      for (const b of buckets.values()) {
        const bg = new THREE.BufferGeometry();
        bg.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3));
        bg.setAttribute('color', new THREE.Float32BufferAttribute(b.c, 3));
        bg.setAttribute('uv', new THREE.Float32BufferAttribute(b.u, 2));
        bg.setIndex(b.i);
        bg.computeVertexNormals();
        bg.computeBoundingSphere();
        const mesh = new THREE.Mesh(
          bg,
          b.type === 'w' ? waterMat : b.type === 't' ? texMat : solidMat
        );
        mesh.castShadow = false;
        mesh.receiveShadow = true;
        mesh.userData.chunkCenter = { x: (b.tx + 0.5) * 500, z: (b.tz + 0.5) * 500 };
        expansionRoot.add(mesh);
      }
    },
    undefined,
    (err) => console.warn('[CityExpansion] GLB load warning:', err)
  );

  function updateChunks(focusPos, maxDist = 1400) {
    if (!focusPos) return;
    const maxSq = (maxDist + 350) * (maxDist + 350);
    for (const mesh of expansionRoot.children) {
      const c = mesh.userData.chunkCenter;
      if (!c) continue;
      const dx = c.x - focusPos.x;
      const dz = c.z - focusPos.z;
      mesh.visible = dx * dx + dz * dz <= maxSq;
    }
  }

  function insidePoly(poly, x, z) {
    let r = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, zi] = poly[i];
      const [xj, zj] = poly[j];
      if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) r = !r;
    }
    return r;
  }

  function solid(x, z) {
    const items = atGrid(bGrid, x, z);
    for (let i = 0; i < items.length; i++) {
      if (insidePoly(items[i].poly, x, z)) return true;
    }
    return false;
  }

  function getElevationAt(x, z, curY = 0) {
    let bestY = null;
    let bestScore = Infinity;
    for (const s of atGrid(rGrid, x, z)) {
      const dx = s[2] - s[0];
      const dz = s[3] - s[1];
      const t = Math.max(0, Math.min(1, ((x - s[0]) * dx + (z - s[1]) * dz) / (dx * dx + dz * dz || 1)));
      const d = Math.hypot(x - s[0] - dx * t, z - s[1] - dz * t);
      if (d > s[4] * 0.5 + 0.5) continue;
      const y = s[5] + (s[6] - s[5]) * t;
      const dy = Math.abs(y - curY);
      if (dy > 1.5) continue;
      const score = dy * 10 + d;
      if (score < bestScore) {
        bestScore = score;
        bestY = y;
      }
    }
    return bestY;
  }

  function findBuildingAt(x, z) {
    for (const b of atGrid(bGrid, x, z)) {
      if (!b.isWater && insidePoly(b.poly, x, z)) {
        return {
          id: `way/${b.id}`,
          name: b.name || 'Mapped Building',
          meta: {
            osmId: `way/${b.id}`,
            name: b.name || null,
            building: b.kind || 'yes',
            heightEstimated: b.heightEstimated,
            source: 'OpenStreetMap (ODbL)',
          },
          height: b.height,
          floors: Math.max(1, Math.round(b.height / 3.2)),
          approxAreaSqm: Math.round((b.maxX - b.minX) * (b.maxZ - b.minZ) * 0.75),
          cx: b.cx,
          cz: b.cz,
        };
      }
    }
    return null;
  }

  return {
    data,
    toVrahmXZ,
    buildings,
    expandedPaths,
    getMeshes: () => expansionRoot.children,
    places: (data.places || []).map((p, idx) => {
      const v = toVrahmXZ(p.x, p.z);
      const ll = kitToVrahm(p.x, p.z, data.origin);
      return {
        id: `osm-place-${idx + 1}`,
        name: p.name,
        kind: p.kind || 'place',
        x: v.x,
        z: v.z,
        lat: ll.lat,
        lng: ll.lng,
      };
    }),
    solid,
    getElevationAt,
    findBuildingAt,
    updateChunks,
  };
}
