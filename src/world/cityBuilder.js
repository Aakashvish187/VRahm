import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createCityMaterials } from './materials.js';

const CHUNK_SIZE = 350;

function toVec2List(flat) {
  const arr = [];
  for (let i = 0; i < flat.length; i += 2) {
    arr.push(new THREE.Vector2(flat[i], flat[i + 1]));
  }
  return arr;
}

function getChunkKey(x, z) {
  return `${Math.floor(x / CHUNK_SIZE)},${Math.floor(z / CHUNK_SIZE)}`;
}

function createPoiSprite(text) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');

  ctx.font = '600 28px system-ui, -apple-system, sans-serif';
  const metrics = ctx.measureText(text);
  const padX = 24;
  const boxW = Math.min(500, metrics.width + padX * 2);
  const boxX = (512 - boxW) / 2;

  ctx.fillStyle = 'rgba(28, 31, 34, 0.84)';
  ctx.beginPath();
  ctx.roundRect(boxX, 16, boxW, 56, 14);
  ctx.fill();

  ctx.strokeStyle = 'rgba(201, 162, 77, 0.7)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#f5f1e8';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, 44, boxW - 20);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthTest: true,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(36, 6.8, 1);
  return sprite;
}

/**
 * Builds the chunked OSM-derived 3D city environment:
 * - Roads with sidewalks, intersection caps, and dashed lane markings
 * - Extruded buildings with architectural material variation & shadows
 * - Greenery, water bodies, instanced trees & streetlights
 * - Real OSM POI labels from D.t
 * - Spatial collision grid (solid(x, z)) & road graph (paths, nodes)
 */
export function buildCity(scene, data, osmMeta = null) {
  const mats = createCityMaterials();
  const bMeta = osmMeta?.bMeta || [];
  const rMeta = osmMeta?.rMeta || [];

  // Wide ground plane covering full Bodakdev dataset bounds
  const groundGeo = new THREE.PlaneGeometry(9000, 9000);
  groundGeo.rotateX(-Math.PI / 2);
  const groundMesh = new THREE.Mesh(groundGeo, mats.ground);
  groundMesh.position.y = -0.35;
  groundMesh.receiveShadow = true;
  scene.add(groundMesh);

  // Spatial chunks: key -> { cx, cz, group, bins: Map<matKey, BufferGeometry[]> }
  const chunks = new Map();
  function getOrCreateChunk(x, z) {
    const key = getChunkKey(x, z);
    let chunk = chunks.get(key);
    if (!chunk) {
      const [ix, iz] = key.split(',').map(Number);
      const group = new THREE.Group();
      scene.add(group);
      chunk = {
        key,
        cx: (ix + 0.5) * CHUNK_SIZE,
        cz: (iz + 0.5) * CHUNK_SIZE,
        group,
        bins: new Map(),
      };
      chunks.set(key, chunk);
    }
    return chunk;
  }

  function pushToChunk(geo, matKey, yOffset, worldX, worldZ) {
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, yOffset, 0);
    const normalized = geo.index ? geo.toNonIndexed() : geo;
    const chunk = getOrCreateChunk(worldX, worldZ);
    if (!chunk.bins.has(matKey)) {
      chunk.bins.set(matKey, []);
    }
    chunk.bins.get(matKey).push(normalized);
  }

  // Greenery polygons (D.g)
  for (const poly of data.g) {
    const pts = toVec2List(poly);
    if (pts.length < 3) continue;
    const geo = new THREE.ShapeGeometry(new THREE.Shape(pts));
    pushToChunk(geo, 'greenery', -0.1, pts[0].x, -pts[0].y);
  }

  // Water polygons (D.w)
  for (const poly of data.w) {
    const pts = toVec2List(poly);
    if (pts.length < 3) continue;
    const geo = new THREE.ShapeGeometry(new THREE.Shape(pts));
    pushToChunk(geo, 'water', -0.02, pts[0].x, -pts[0].y);
  }

  // Roads (D.r), sidewalks, lane markings, and traffic graph (paths, nodes)
  const paths = [];
  const nodes = {};
  const treeCandidates = [];
  const lampCandidates = [];

  data.r.forEach(([w, flat], rIdx) => {
    const rm = rMeta[rIdx] || null;
    const a = toVec2List(flat);
    const y = 0.02 + w * 0.004;
    const matKey = w <= 3 ? 'dirtRoad' : 'asphalt';

    for (let i = 1; i < a.length; i++) {
      const p0 = a[i - 1];
      const p1 = a[i];
      const dx = p1.x - p0.x;
      const dy = p1.y - p0.y;
      const segLen = Math.hypot(dx, dy);
      if (segLen < 0.2) continue;

      const angle = Math.atan2(dy, dx);
      const midX = (p0.x + p1.x) / 2;
      const midY = (p0.y + p1.y) / 2;

      // Main road segment
      const roadGeo = new THREE.PlaneGeometry(segLen + w * 0.35, w);
      roadGeo.rotateZ(angle);
      roadGeo.translate(midX, midY, 0);
      pushToChunk(roadGeo, matKey, y, midX, -midY);

      // Major roads (w >= 10): add sidewalks, dashed center line, streetlights & trees
      if (w >= 10) {
        const swWidth = 2.0;
        const swOffset = w / 2 + swWidth / 2;
        const nx = -dy / segLen;
        const ny = dx / segLen;

        for (const side of [-1, 1]) {
          const swGeo = new THREE.BoxGeometry(segLen + w * 0.25, swWidth, 0.16);
          swGeo.rotateZ(angle);
          swGeo.translate(
            midX + nx * swOffset * side,
            midY + ny * swOffset * side,
            0.06
          );
          pushToChunk(swGeo, 'sidewalk', 0, midX, -midY);
        }

        // Dashed center markings (or raised divider on wide arterial roads >= 16m)
        if (w >= 16 && segLen >= 18 && !rm?.bridge) {
          const divGeo = new THREE.BoxGeometry(Math.max(4, segLen - 8), 0.36, 0.24);
          divGeo.rotateZ(angle);
          divGeo.translate(midX, midY, 0.12);
          pushToChunk(divGeo, 'divider', 0, midX, -midY);
        } else {
          const dashStep = 9;
          const dashLen = 4;
          const count = Math.floor(segLen / dashStep);
          for (let d = 0; d < count; d++) {
            const t = (d + 0.5) / Math.max(1, count);
            const lx = p0.x + dx * t;
            const ly = p0.y + dy * t;
            const dashGeo = new THREE.PlaneGeometry(dashLen, 0.22);
            dashGeo.rotateZ(angle);
            dashGeo.translate(lx, ly, 0);
            pushToChunk(dashGeo, 'laneMarking', y + 0.015, lx, -ly);
          }
        }

        // Zebra crossing + stop line near major arterial intersections
        if (w >= 14 && segLen >= 24 && !rm?.bridge) {
          const zx = p1.x - (dx / segLen) * 5.2;
          const zy = p1.y - (dy / segLen) * 5.2;
          const stripeCount = Math.max(4, Math.floor((w - 2) / 1.4));
          for (let s = 0; s < stripeCount; s++) {
            const lat = (s - (stripeCount - 1) / 2) * 1.25;
            const stripeGeo = new THREE.PlaneGeometry(2.6, 0.55);
            stripeGeo.rotateZ(angle);
            stripeGeo.translate(zx + nx * lat, zy + ny * lat, 0);
            pushToChunk(stripeGeo, 'laneMarking', y + 0.018, zx, -zy);
          }
        }

        // Streetlights & roadside trees every ~45m (skip on elevated bridge ways)
        const propStep = 45;
        const propCount = rm?.bridge ? 0 : Math.floor(segLen / propStep);
        for (let k = 0; k < propCount; k++) {
          const t = (k + 0.5) / Math.max(1, propCount);
          const px = p0.x + dx * t;
          const py = p0.y + dy * t;
          const worldZ = -py;
          lampCandidates.push({
            x: px + nx * (w / 2 + 0.9),
            z: worldZ - ny * (w / 2 + 0.9),
            angle: angle,
          });
          if (k % 2 === 0) {
            treeCandidates.push({
              x: px - nx * (w / 2 + 2.9),
              z: worldZ + ny * (w / 2 + 2.9),
              scale: 0.65 + Math.random() * 0.3,
            });
          }
        }
      }
    }

    // Traffic path registration (preserving w > 3 rule, plus layer/name/oneway from map.osm)
    if (w > 3) {
      const q = a.map((v) => new THREE.Vector2(v.x, -v.y));
      const layer = rm?.bridge ? 1 : rm?.tunnel ? -1 : 0;
      const pathObj = {
        w,
        q,
        layer,
        name: rm?.name || '',
        highway: rm?.highway || '',
        oneway: rm?.oneway === 'yes',
      };
      paths.push(pathObj);
      q.forEach((v, i) => {
        const nk = `${v.x},${v.y}`;
        (nodes[nk] = nodes[nk] || []).push([pathObj, i]);
      });
    }
  });

  // Buildings (D.b) + 50x50m collision & selection hash grid
  const grid = {};
  const buildingsById = new Map();
  data.b.forEach(([h, flat], idx) => {
    const a = toVec2List(flat);
    if (a.length < 3) return;
    const q = a.map((v) => new THREE.Vector2(v.x, -v.y));
    const xs = q.map((v) => v.x);
    const zs = q.map((v) => v.y);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minZ = Math.min(...zs);
    const maxZ = Math.max(...zs);
    const cx = (minX + maxX) / 2;
    const cz = (minZ + maxZ) / 2;
    // Skip generic OSM box where detailed ISKCON Temple GLB LOD sits (-594, 1041)
    const isIskconFootprint = Math.hypot(cx + 594, cz - 1041) < 48;

    const shape = new THREE.Shape(a);
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: h,
      bevelEnabled: false,
    });
    const bm = bMeta[idx] || null;
    let styleIdx = idx % mats.buildings.length;
    if (h > 18 || bm?.office) styleIdx = idx % 2 === 0 ? 2 : 6; // Blue or Green glass office tower
    else if (bm?.shop || bm?.amenity) styleIdx = 4; // Ochre retail/commercial
    else if (h <= 7.5) styleIdx = idx % 3 === 0 ? 5 : idx % 3 === 1 ? 1 : 7; // Sage, Terracotta, or Sandstone
    if (!isIskconFootprint) {
      pushToChunk(geo, `building_${styleIdx}`, 0, a[0].x, -a[0].y);
    }

    if (!isIskconFootprint && h >= 6 && maxX - minX > 4 && maxZ - minZ > 4) {
      const rw = Math.min(18, (maxX - minX) * 0.42);
      const rd = Math.min(18, (maxZ - minZ) * 0.42);
      const roofGeo = new THREE.BoxGeometry(rw, 0.7, rd);
      roofGeo.translate(cx, h + 0.35, cz);
      pushToChunk(roofGeo, 'rooftop', 0, cx, cz);

      // Indian apartment overhead water tank on residential roofs >= 9m
      if (h >= 9 && !bm?.office && idx % 2 === 0) {
        const tankGeo = new THREE.CylinderGeometry(0.85, 0.85, 1.35, 8);
        tankGeo.rotateX(Math.PI / 2);
        tankGeo.translate(cx + rw * 0.28, -(cz - rd * 0.22), h + 1.35);
        pushToChunk(tankGeo, 'waterTank', 0, cx, cz);
      }
    }
    // Ground-floor commercial podium trim on shops/amenities/towers
    if (!isIskconFootprint && (bm?.shop || bm?.amenity || (h >= 14 && idx % 3 === 0)) && maxX - minX > 5 && maxZ - minZ > 5) {
      const pw = Math.min(26, (maxX - minX) * 0.88);
      const pd = Math.min(26, (maxZ - minZ) * 0.88);
      const podGeo = new THREE.BoxGeometry(pw, pd, 3.2);
      podGeo.translate(cx, -cz, 1.6);
      pushToChunk(podGeo, 'podium', 0, cx, cz);
    }
    const record = {
      idx,
      id: bm?.osmId || `local-bldg-${idx + 1}`,
      meta: bm,
      height: Math.round(h * 10) / 10,
      floors: Math.max(1, Math.round(h / 3.2)),
      approxAreaSqm: Math.round((maxX - minX) * (maxZ - minZ) * 0.75),
      cx,
      cz,
      shapePts: a,
      poly: q,
    };
    buildingsById.set(record.id, record);

    const minI = Math.floor(minX / 50);
    const maxI = Math.floor(maxX / 50);
    const minJ = Math.floor(minZ / 50);
    const maxJ = Math.floor(maxZ / 50);
    for (let i = minI; i <= maxI; i++) {
      for (let j = minJ; j <= maxJ; j++) {
        const gk = `${i},${j}`;
        (grid[gk] = grid[gk] || []).push(record);
      }
    }
  });

  // Merge geometries per material per chunk
  const matLookup = {
    greenery: { mat: mats.greenery, cast: false, receive: true },
    water: { mat: mats.water, cast: false, receive: true },
    asphalt: { mat: mats.asphalt, cast: false, receive: true },
    dirtRoad: { mat: mats.dirtRoad, cast: false, receive: true },
    sidewalk: { mat: mats.sidewalk, cast: false, receive: true },
    laneMarking: { mat: mats.laneMarking, cast: false, receive: false },
    building_0: { mat: mats.buildings[0], cast: true, receive: true },
    building_1: { mat: mats.buildings[1], cast: true, receive: true },
    building_2: { mat: mats.buildings[2], cast: true, receive: true },
    building_3: { mat: mats.buildings[3], cast: true, receive: true },
    building_4: { mat: mats.buildings[4], cast: true, receive: true },
    building_5: { mat: mats.buildings[5], cast: true, receive: true },
    building_6: { mat: mats.buildings[6], cast: true, receive: true },
    building_7: { mat: mats.buildings[7], cast: true, receive: true },
    rooftop: { mat: mats.rooftop, cast: false, receive: true },
    divider: { mat: mats.divider, cast: false, receive: true },
    waterTank: { mat: mats.waterTank, cast: false, receive: true },
    podium: { mat: mats.podium, cast: false, receive: true },
  };

  for (const chunk of chunks.values()) {
    for (const [matKey, geos] of chunk.bins.entries()) {
      if (!geos.length) continue;
      const merged = mergeGeometries(geos, false);
      if (!merged) continue;
      const cfg = matLookup[matKey];
      const mesh = new THREE.Mesh(merged, cfg.mat);
      mesh.castShadow = cfg.cast;
      mesh.receiveShadow = cfg.receive;
      chunk.group.add(mesh);
      geos.forEach((g) => g.dispose());
    }
    chunk.bins.clear();
  }

  function pointInPoly(poly, x, z) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      if (
        (poly[i].y > z) !== (poly[j].y > z) &&
        x <
          ((poly[j].x - poly[i].x) * (z - poly[i].y)) /
            (poly[j].y - poly[i].y) +
            poly[i].x
      ) {
        inside = !inside;
      }
    }
    return inside;
  }

  // Collision check against building footprints
  const solid = (x, z) =>
    (grid[`${Math.floor(x / 50)},${Math.floor(z / 50)}`] || []).some((rec) =>
      pointInPoly(rec.poly, x, z)
    );

  // Individual building selection lookup
  function findBuildingAt(x, z) {
    const candidates = grid[`${Math.floor(x / 50)},${Math.floor(z / 50)}`] || [];
    for (const rec of candidates) {
      if (pointInPoly(rec.poly, x, z)) return rec;
    }
    // Fallback: nearest building within 12m (helps when clicking building roof edge)
    let best = null;
    let bestDistSq = 12 * 12;
    for (const rec of candidates) {
      const dSq = (rec.cx - x) ** 2 + (rec.cz - z) ** 2;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        best = rec;
      }
    }
    return best;
  }

  function findNearbyPois(x, z, maxDist = 90) {
    if (!Array.isArray(data.t)) return [];
    const maxSq = maxDist * maxDist;
    return data.t
      .map(([name, px, py]) => ({
        name,
        x: px,
        z: -py,
        dist: Math.round(Math.hypot(px - x, -py - z)),
      }))
      .filter((p) => p.dist * p.dist <= maxSq)
      .sort((a, b) => a.dist - b.dist)
      .slice(0, 4);
  }

  // Instanced roadside trees (filtered so none spawn inside buildings)
  const validTrees = treeCandidates.filter((t) => !solid(t.x, t.z)).slice(0, 900);
  if (validTrees.length > 0) {
    const trunkGeo = new THREE.CylinderGeometry(0.16, 0.25, 2.2, 6);
    trunkGeo.translate(0, 1.1, 0);
    const canopyGeo = new THREE.CylinderGeometry(0.55, 1.45, 2.7, 7);
    canopyGeo.translate(0, 3.25, 0);

    const trunks = new THREE.InstancedMesh(trunkGeo, mats.treeTrunk, validTrees.length);
    const canopies = new THREE.InstancedMesh(canopyGeo, mats.treeCanopy, validTrees.length);
    canopies.castShadow = true;

    const shrubGeo = new THREE.DodecahedronGeometry(0.55, 0);
    shrubGeo.translate(0, 0.35, 0);
    const shrubs = new THREE.InstancedMesh(shrubGeo, mats.greenery, Math.min(450, validTrees.length));

    const dummy = new THREE.Object3D();
    validTrees.forEach((t, idx) => {
      dummy.position.set(t.x, 0, t.z);
      dummy.rotation.y = idx * 1.1;
      dummy.scale.setScalar(t.scale);
      dummy.updateMatrix();
      trunks.setMatrixAt(idx, dummy.matrix);
      canopies.setMatrixAt(idx, dummy.matrix);
      if (idx < 450) {
        dummy.position.set(t.x + 1.4, 0, t.z + 1.1);
        dummy.scale.setScalar(0.85 + (idx % 3) * 0.2);
        dummy.updateMatrix();
        shrubs.setMatrixAt(idx, dummy.matrix);
      }
    });
    scene.add(trunks, canopies, shrubs);
  }

  // Instanced streetlights
  const validLamps = lampCandidates.filter((l) => !solid(l.x, l.z)).slice(0, 600);
  if (validLamps.length > 0) {
    const poleGeo = new THREE.CylinderGeometry(0.08, 0.12, 5.5, 6);
    poleGeo.translate(0, 2.75, 0);
    const bulbGeo = new THREE.BoxGeometry(0.45, 0.16, 0.25);
    bulbGeo.translate(0, 5.5, 0);

    const poles = new THREE.InstancedMesh(poleGeo, mats.pole, validLamps.length);
    const bulbs = new THREE.InstancedMesh(bulbGeo, mats.lampGlow, validLamps.length);

    const dummy = new THREE.Object3D();
    validLamps.forEach((l, idx) => {
      dummy.position.set(l.x, 0, l.z);
      dummy.rotation.y = -l.angle;
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      poles.setMatrixAt(idx, dummy.matrix);
      bulbs.setMatrixAt(idx, dummy.matrix);
    });
    scene.add(poles, bulbs);
  }

  // Real OSM POI Labels (D.t)
  const poiSprites = [];
  if (Array.isArray(data.t)) {
    for (const [label, x, y] of data.t) {
      const sprite = createPoiSprite(label);
      sprite.position.set(x, 26, -y);
      scene.add(sprite);
      poiSprites.push(sprite);
    }
  }

  /**
   * Distance-based spatial chunk culling & POI label culling.
   */
  function updateChunks(focusPos, maxDist = 1400) {
    const maxDistSq = maxDist * maxDist;
    for (const chunk of chunks.values()) {
      const dx = chunk.cx - focusPos.x;
      const dz = chunk.cz - focusPos.z;
      chunk.group.visible = dx * dx + dz * dz <= maxDistSq;
    }
    const poiMaxSq = 650 * 650;
    for (const s of poiSprites) {
      const dx = s.position.x - focusPos.x;
      const dz = s.position.z - focusPos.z;
      s.visible = dx * dx + dz * dz <= poiMaxSq;
    }
  }

  // Collect pickable building meshes across chunks for raycasting
  const buildingMeshes = [];
  for (const chunk of chunks.values()) {
    for (const child of chunk.group.children) {
      if (child.castShadow) buildingMeshes.push(child);
    }
  }

  return {
    paths,
    nodes,
    solid,
    findBuildingAt,
    findNearbyPois,
    buildingMeshes,
    materials: mats,
    updateChunks,
    stats: {
      buildings: data.b.length,
      roads: data.r.length,
      chunks: chunks.size,
      trees: validTrees.length,
      lamps: validLamps.length,
      pois: poiSprites.length,
    },
  };
}
