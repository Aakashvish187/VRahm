import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createCityMaterials } from './materials.js';
import { getSuppressedOsmIds, getSuppressedOsmIndices } from '../data/landmarkRegistry.js';
import { appendBuildingArchitecture } from './buildingArchitecture.js';
import {
  createDisplacedTerrainLOD,
  createDisplacedStoneGeometry,
} from '../graphics/materials/TerrainDisplacement.js';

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

  // Distance-based LOD displaced terrain (never intersects roads, buildings, or landmarks)
  const terrainLod = createDisplacedTerrainLOD(mats.ground);
  scene.add(terrainLod);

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
  const drainCandidates = [];
  const manholeCandidates = [];
  const reflectorCandidates = [];
  const barrierCandidates = [];

  // Spatial index of every carriageway, so footpaths/curbs are never laid on top of another road
  const roadGrid = new Map();
  data.r.forEach(([w, flat], rIdx) => {
    const a = toVec2List(flat);
    for (let i = 1; i < a.length; i++) {
      const s = { rIdx, w, ax: a[i - 1].x, ay: a[i - 1].y, bx: a[i].x, by: a[i].y };
      for (let gx = Math.floor((Math.min(s.ax, s.bx) - w) / 40); gx <= Math.floor((Math.max(s.ax, s.bx) + w) / 40); gx++)
        for (let gy = Math.floor((Math.min(s.ay, s.by) - w) / 40); gy <= Math.floor((Math.max(s.ay, s.by) + w) / 40); gy++) {
          const k = `${gx},${gy}`;
          if (!roadGrid.has(k)) roadGrid.set(k, []);
          roadGrid.get(k).push(s);
        }
    }
  });
  function onOtherRoad(x, y, rIdx, pad) {
    for (const s of roadGrid.get(`${Math.floor(x / 40)},${Math.floor(y / 40)}`) || []) {
      if (s.rIdx === rIdx || s.w <= 3) continue;
      const dx = s.bx - s.ax, dy = s.by - s.ay;
      const t = Math.max(0, Math.min(1, ((x - s.ax) * dx + (y - s.ay) * dy) / (dx * dx + dy * dy || 1)));
      if (Math.hypot(x - s.ax - dx * t, y - s.ay - dy * t) < s.w / 2 + pad) return true;
    }
    return false;
  }

  function isOnRoad(x, z, pad = 0) {
    return onOtherRoad(x, -z, -1, pad);
  }

  function isBuildingOnCarriageway(pts, cx, cz) {
    if (onOtherRoad(cx, -cz, -1, -0.5)) return true;
    let deepHits = 0;
    for (const pt of pts) {
      if (onOtherRoad(pt.x, pt.y, -1, -1.2)) deepHits++;
    }
    return deepHits >= 2 && deepHits >= Math.ceil(pts.length * 0.5);
  }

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

      // Main road segment with world-scale seamless UVs
      const segW = segLen + w * 0.35;
      const roadGeo = new THREE.PlaneGeometry(segW, w);
      const uvAttr = roadGeo.attributes.uv;
      const uvScale = 0.085;
      for (let u = 0; u < uvAttr.count; u++) {
        uvAttr.setXY(u, uvAttr.getX(u) * segW * uvScale, uvAttr.getY(u) * w * uvScale);
      }
      roadGeo.rotateZ(angle);
      roadGeo.translate(midX, midY, 0);
      pushToChunk(roadGeo, matKey, y, midX, -midY);

      // Speed-breaker markings on collector roads (8m..14m)
      if (w >= 8 && w < 14 && segLen >= 28 && !rm?.bridge && rIdx % 3 === 0) {
        const nx = -dy / segLen;
        const ny = dx / segLen;
        const sbCount = Math.max(3, Math.floor((w - 1.5) / 1.8));
        for (let sb = 0; sb < sbCount; sb++) {
          const lat = (sb - (sbCount - 1) / 2) * 1.65;
          const sbGeo = new THREE.PlaneGeometry(0.95, 0.7);
          sbGeo.rotateZ(angle);
          sbGeo.translate(midX + nx * lat, midY + ny * lat, 0);
          pushToChunk(sbGeo, 'yellowMarking', y + 0.017, midX, -midY);
        }
      }

      // Major roads (w >= 10): sidewalks, curbs, lane boundaries, markings, streetlights & trees
      if (w >= 10) {
        const swWidth = 2.0;
        const swOffset = w / 2 + swWidth / 2;
        const nx = -dy / segLen;
        const ny = dx / segLen;

        // One-way carriageways (India drives on the left): footpath on the outer, left side only
        const oneway = rm?.oneway === 'yes';
        const pieces = Math.max(1, Math.ceil(segLen / 12));
        const pLen = segLen / pieces;
        for (const side of oneway ? [1] : [-1, 1]) {
          for (let k = 0; k < pieces; k++) {
            const t = (k + 0.5) / pieces;
            const bx = p0.x + dx * t;
            const by = p0.y + dy * t;
            const sx = bx + nx * swOffset * side;
            const sy = by + ny * swOffset * side;
            if (onOtherRoad(sx, sy, rIdx, swWidth / 2)) continue;
            const swGeo = new THREE.BoxGeometry(pLen + 0.3, swWidth, 0.16);
            swGeo.rotateZ(angle);
            swGeo.translate(sx, sy, 0.06);
            pushToChunk(swGeo, 'sidewalk', 0, sx, -sy);

            // Black/white striped Indian roadside curb
            const curbGeo = new THREE.BoxGeometry(pLen + 0.1, 0.26, 0.18);
            const curbUv = curbGeo.attributes.uv;
            for (let u = 0; u < curbUv.count; u++) {
              curbUv.setX(u, curbUv.getX(u) * Math.max(1, Math.round(pLen / 2.5)));
            }
            curbGeo.rotateZ(angle);
            curbGeo.translate(bx + nx * (w / 2 + 0.13) * side, by + ny * (w / 2 + 0.13) * side, 0.08);
            pushToChunk(curbGeo, 'curb', 0, bx, -by);
          }
        }
        // Solid white lane boundary inset 0.55m from both edges
        for (const side of [-1, 1]) {
          const edgeGeo = new THREE.PlaneGeometry(Math.max(1, segLen - 2), 0.16);
          edgeGeo.rotateZ(angle);
          edgeGeo.translate(
            midX + nx * (w / 2 - 0.55) * side,
            midY + ny * (w / 2 - 0.55) * side,
            0
          );
          pushToChunk(edgeGeo, 'laneMarking', y + 0.014, midX, -midY);
        }

        // Raised road divider + cat's-eye reflectors on wide arterial roads >= 16m
        if (w >= 16 && segLen >= 18 && !rm?.bridge && !oneway) {
          const divLen = Math.max(4, segLen - 8);
          const divGeo = new THREE.BoxGeometry(divLen, 0.36, 0.24);
          divGeo.rotateZ(angle);
          divGeo.translate(midX, midY, 0.12);
          pushToChunk(divGeo, 'divider', 0, midX, -midY);

          // Multi-lane dashed lane dividers at ±w/4
          const dashStep = 9;
          const count = Math.floor(segLen / dashStep);
          for (const laneSide of [-1, 1]) {
            const laneOff = (w / 4) * laneSide;
            for (let d = 0; d < count; d++) {
              const t = (d + 0.5) / Math.max(1, count);
              const lx = p0.x + dx * t + nx * laneOff;
              const ly = p0.y + dy * t + ny * laneOff;
              const dashGeo = new THREE.PlaneGeometry(3.8, 0.18);
              dashGeo.rotateZ(angle);
              dashGeo.translate(lx, ly, 0);
              pushToChunk(dashGeo, 'laneMarking', y + 0.015, lx, -ly);
            }
          }

          // Cat's-eye reflectors along divider
          const refCount = Math.floor(divLen / 12);
          for (let rf = 0; rf < refCount; rf++) {
            const t = (rf + 0.5) / Math.max(1, refCount);
            reflectorCandidates.push({
              x: p0.x + dx * t,
              z: -(p0.y + dy * t),
              y: 0.25,
              angle,
            });
          }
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

        // Roadside parallel parking bay markings on 12m..15.9m commercial/collector roads
        if (w >= 12 && w < 16 && segLen >= 26 && !rm?.bridge) {
          const bayStep = 6.0;
          const bays = Math.min(4, Math.floor((segLen - 12) / bayStep));
          for (let b = 0; b <= bays; b++) {
            const distFromStart = 6 + b * bayStep;
            const t = distFromStart / segLen;
            const bx = p0.x + dx * t + nx * (w / 2 - 1.3);
            const by = p0.y + dy * t + ny * (w / 2 - 1.3);
            const tickGeo = new THREE.PlaneGeometry(0.16, 1.4);
            tickGeo.rotateZ(angle);
            tickGeo.translate(bx, by, 0);
            pushToChunk(tickGeo, 'laneMarking', y + 0.015, bx, -by);
          }
        }

        // Zebra crossing + stop line + direction arrow near major arterial intersections
        if (w >= 14 && segLen >= 24 && !rm?.bridge) {
          const ux = dx / segLen;
          const uy = dy / segLen;
          const zx = p1.x - ux * 5.2;
          const zy = p1.y - uy * 5.2;
          const stripeCount = Math.max(4, Math.floor((w - 2) / 1.4));
          for (let s = 0; s < stripeCount; s++) {
            const lat = (s - (stripeCount - 1) / 2) * 1.25;
            const stripeGeo = new THREE.PlaneGeometry(2.6, 0.55);
            stripeGeo.rotateZ(angle);
            stripeGeo.translate(zx + nx * lat, zy + ny * lat, 0);
            pushToChunk(stripeGeo, 'laneMarking', y + 0.018, zx, -zy);
          }

          // Stop line 8.2m before junction
          const sx = p1.x - ux * 8.2;
          const sy = p1.y - uy * 8.2;
          const stopGeo = new THREE.PlaneGeometry(0.55, Math.max(3, w * 0.44));
          stopGeo.rotateZ(angle);
          stopGeo.translate(sx + nx * (w * 0.24), sy + ny * (w * 0.24), 0);
          pushToChunk(stopGeo, 'laneMarking', y + 0.018, sx, -sy);

          // Direction arrow 12.5m before junction
          const ax = p1.x - ux * 12.5 + nx * (w * 0.24);
          const ay = p1.y - uy * 12.5 + ny * (w * 0.24);
          const arrowGeo = new THREE.PlaneGeometry(2.8, 1.3);
          arrowGeo.rotateZ(angle);
          arrowGeo.translate(ax, ay, 0);
          pushToChunk(arrowGeo, 'arrowMarking', y + 0.019, ax, -ay);
        }

        // Streetlights, drain covers, manholes, barriers & roadside trees (skip on elevated bridge ways)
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
          drainCandidates.push({
            x: px + nx * (w / 2 - 0.42),
            z: worldZ - ny * (w / 2 - 0.42),
            y: y + 0.012,
            angle,
          });
          if (k % 2 === 1) {
            manholeCandidates.push({
              x: px - nx * (w / 2 - 1.1),
              z: worldZ + ny * (w / 2 - 1.1),
              y: y + 0.012,
            });
          } else {
            treeCandidates.push({
              x: px - nx * (w / 2 + 2.9),
              z: worldZ + ny * (w / 2 + 2.9),
              scale: 0.65 + Math.random() * 0.3,
            });
          }
          if (w >= 18 && k % 2 === 0) {
            barrierCandidates.push({
              x: px - nx * (w / 2 + 0.35),
              z: worldZ + ny * (w / 2 + 0.35),
              angle,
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
  const suppressedIds = getSuppressedOsmIds();
  const suppressedIndices = getSuppressedOsmIndices();
  const grid = {};
  const buildingsById = new Map();
  let suppressedRoadBuildings = 0;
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
    const bm = bMeta[idx] || null;
    // Suppress duplicate generic OSM extrusion where a verified detailed landmark GLB sits
    const isSuppressedLandmark =
      suppressedIndices.has(idx) ||
      (bm?.osmId && suppressedIds.has(bm.osmId)) ||
      Math.hypot(cx + 594, cz - 1041) < 48;
    const overlapsRoad = isBuildingOnCarriageway(a, cx, cz);
    if (overlapsRoad) suppressedRoadBuildings++;

    const shape = new THREE.Shape(a);
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: h,
      bevelEnabled: false,
    });
    let styleIdx = idx % mats.buildings.length;
    if (h > 18 || bm?.office) styleIdx = idx % 2 === 0 ? 2 : 6; // Blue or Green glass office tower
    else if (bm?.shop || bm?.amenity) styleIdx = 4; // Ochre retail/commercial
    else if (h <= 7.5) styleIdx = idx % 3 === 0 ? 5 : idx % 3 === 1 ? 1 : 7; // Sage, Terracotta, or Sandstone
    if (!isSuppressedLandmark && !overlapsRoad) {
      const isInst = bm?.school || bm?.university || bm?.college || bm?.hospital;
      pushToChunk(geo, isInst ? 'brick' : `building_${styleIdx}`, 0, a[0].x, -a[0].y);
      appendBuildingArchitecture({
        idx,
        h,
        bm,
        cx,
        cz,
        minX,
        maxX,
        minZ,
        maxZ,
        pushToChunk,
      });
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
    curb: { mat: mats.curb, cast: false, receive: true },
    laneMarking: { mat: mats.laneMarking, cast: false, receive: false },
    yellowMarking: { mat: mats.yellowMarking, cast: false, receive: false },
    arrowMarking: { mat: mats.arrowMarking, cast: false, receive: false },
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
    brick: { mat: mats.brick, cast: true, receive: true },
    aluminum: { mat: mats.aluminum, cast: false, receive: true },
    wood: { mat: mats.wood, cast: false, receive: true },
    marble: { mat: mats.marble, cast: false, receive: true },
    shopGlow: { mat: mats.shopGlow, cast: false, receive: true },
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

  // Instanced multi-species Indian roadside trees (Neem/Banyan, Ashoka/Palm, Gulmohar)
  const validTrees = treeCandidates.filter((t) => !solid(t.x, t.z)).slice(0, 900);
  if (validTrees.length > 0) {
    const shadeTrees = [];
    const palmTrees = [];
    const flowerTrees = [];
    validTrees.forEach((t, idx) => {
      if (idx % 6 === 2) flowerTrees.push({ ...t, idx });
      else if (idx % 4 === 1) palmTrees.push({ ...t, idx });
      else shadeTrees.push({ ...t, idx });
    });

    const dummy = new THREE.Object3D();
    const col = new THREE.Color();

    // 1. Neem / Banyan Shade Trees (multi-lobed organic crown)
    if (shadeTrees.length > 0) {
      const trunkGeo = new THREE.CylinderGeometry(0.16, 0.28, 2.5, 7);
      trunkGeo.translate(0, 1.25, 0);
      const lobeA = new THREE.IcosahedronGeometry(1.42, 0);
      lobeA.scale(1.1, 0.82, 1.1);
      lobeA.translate(0, 3.25, 0);
      const lobeB = new THREE.IcosahedronGeometry(1.05, 0);
      lobeB.translate(0.55, 3.85, 0.35);
      const canopyGeo = mergeGeometries([lobeA.toNonIndexed(), lobeB.toNonIndexed()], false);
      const trunks = new THREE.InstancedMesh(trunkGeo, mats.treeTrunk, shadeTrees.length);
      const canopies = new THREE.InstancedMesh(canopyGeo, mats.treeCanopy, shadeTrees.length);
      canopies.castShadow = false;
      canopies.receiveShadow = false;
      const shadeColors = [0x3b6e3c, 0x467c44, 0x346236, 0x4d8242];
      shadeTrees.forEach((t, i) => {
        dummy.position.set(t.x, 0, t.z);
        dummy.rotation.y = t.idx * 1.17;
        dummy.scale.setScalar(t.scale);
        dummy.updateMatrix();
        trunks.setMatrixAt(i, dummy.matrix);
        canopies.setMatrixAt(i, dummy.matrix);
        col.setHex(shadeColors[i % shadeColors.length]);
        canopies.setColorAt(i, col);
      });
      if (canopies.instanceColor) canopies.instanceColor.needsUpdate = true;
      scene.add(trunks, canopies);
    }

    // 2. Ashoka / Palm Boulevard Trees (slender tall silhouette)
    if (palmTrees.length > 0) {
      const trunkGeo = new THREE.CylinderGeometry(0.11, 0.2, 4.1, 7);
      trunkGeo.translate(0, 2.05, 0);
      const tier1 = new THREE.ConeGeometry(1.05, 2.2, 8);
      tier1.translate(0, 4.0, 0);
      const tier2 = new THREE.ConeGeometry(0.75, 1.8, 8);
      tier2.translate(0, 5.1, 0);
      const canopyGeo = mergeGeometries([tier1.toNonIndexed(), tier2.toNonIndexed()], false);
      const trunks = new THREE.InstancedMesh(trunkGeo, mats.treeTrunk, palmTrees.length);
      const canopies = new THREE.InstancedMesh(canopyGeo, mats.treeCanopy, palmTrees.length);
      canopies.castShadow = false;
      const palmColors = [0x2e5e38, 0x376b40, 0x2a5432];
      palmTrees.forEach((t, i) => {
        dummy.position.set(t.x, 0, t.z);
        dummy.rotation.y = t.idx * 0.91;
        dummy.scale.setScalar(t.scale * 1.05);
        dummy.updateMatrix();
        trunks.setMatrixAt(i, dummy.matrix);
        canopies.setMatrixAt(i, dummy.matrix);
        col.setHex(palmColors[i % palmColors.length]);
        canopies.setColorAt(i, col);
      });
      if (canopies.instanceColor) canopies.instanceColor.needsUpdate = true;
      scene.add(trunks, canopies);
    }

    // 3. Gulmohar / Flowering Accent Trees
    if (flowerTrees.length > 0) {
      const trunkGeo = new THREE.CylinderGeometry(0.15, 0.24, 2.3, 7);
      trunkGeo.translate(0, 1.15, 0);
      const crownGeo = new THREE.IcosahedronGeometry(1.55, 0);
      crownGeo.scale(1.25, 0.62, 1.25);
      crownGeo.translate(0, 3.05, 0);
      const trunks = new THREE.InstancedMesh(trunkGeo, mats.treeTrunk, flowerTrees.length);
      const canopies = new THREE.InstancedMesh(crownGeo, mats.treeCanopy, flowerTrees.length);
      canopies.castShadow = false;
      const flowerColors = [0xb84a2c, 0xc95f32, 0x5c803b, 0xd47438];
      flowerTrees.forEach((t, i) => {
        dummy.position.set(t.x, 0, t.z);
        dummy.rotation.y = t.idx * 1.43;
        dummy.scale.setScalar(t.scale);
        dummy.updateMatrix();
        trunks.setMatrixAt(i, dummy.matrix);
        canopies.setMatrixAt(i, dummy.matrix);
        col.setHex(flowerColors[i % flowerColors.length]);
        canopies.setColorAt(i, col);
      });
      if (canopies.instanceColor) canopies.instanceColor.needsUpdate = true;
      scene.add(trunks, canopies);
    }

    const shrubGeo = new THREE.IcosahedronGeometry(0.55, 0);
    shrubGeo.scale(1.15, 0.78, 1.15);
    shrubGeo.translate(0, 0.34, 0);
    const shrubCount = Math.min(450, validTrees.length);
    const shrubs = new THREE.InstancedMesh(shrubGeo, mats.greenery, shrubCount);
    for (let idx = 0; idx < shrubCount; idx++) {
      const t = validTrees[idx];
      dummy.position.set(t.x + 1.4, 0, t.z + 1.1);
      dummy.rotation.y = idx * 0.8;
      dummy.scale.setScalar(0.85 + (idx % 3) * 0.2);
      dummy.updateMatrix();
      shrubs.setMatrixAt(idx, dummy.matrix);
    }
    scene.add(shrubs);
  }

  // Instanced streetlights + concrete foundations
  const validLamps = lampCandidates.filter((l) => !solid(l.x, l.z)).slice(0, 600);
  if (validLamps.length > 0) {
    const baseGeo = new THREE.BoxGeometry(0.42, 0.34, 0.42);
    baseGeo.translate(0, 0.17, 0);
    const poleGeo = new THREE.CylinderGeometry(0.08, 0.12, 5.5, 6);
    poleGeo.translate(0, 2.75, 0);
    const bulbGeo = new THREE.BoxGeometry(0.45, 0.16, 0.25);
    bulbGeo.translate(0, 5.5, 0);

    const bases = new THREE.InstancedMesh(baseGeo, mats.sidewalk, validLamps.length);
    const poles = new THREE.InstancedMesh(poleGeo, mats.pole, validLamps.length);
    const bulbs = new THREE.InstancedMesh(bulbGeo, mats.lampGlow, validLamps.length);

    const dummy = new THREE.Object3D();
    validLamps.forEach((l, idx) => {
      dummy.position.set(l.x, 0, l.z);
      dummy.rotation.y = -l.angle;
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      bases.setMatrixAt(idx, dummy.matrix);
      poles.setMatrixAt(idx, dummy.matrix);
      bulbs.setMatrixAt(idx, dummy.matrix);
    });
    scene.add(bases, poles, bulbs);
  }

  // Instanced drain covers, manholes, divider reflectors, and arterial barriers
  const dummyProp = new THREE.Object3D();
  const validDrains = drainCandidates.slice(0, 700);
  if (validDrains.length > 0) {
    const drainGeo = new THREE.BoxGeometry(0.85, 0.02, 0.48);
    const drains = new THREE.InstancedMesh(drainGeo, mats.ironCover, validDrains.length);
    validDrains.forEach((d, idx) => {
      dummyProp.position.set(d.x, d.y, d.z);
      dummyProp.rotation.set(0, -d.angle, 0);
      dummyProp.scale.setScalar(1);
      dummyProp.updateMatrix();
      drains.setMatrixAt(idx, dummyProp.matrix);
    });
    scene.add(drains);
  }

  const validManholes = manholeCandidates.slice(0, 400);
  if (validManholes.length > 0) {
    const mhGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.02, 12);
    const manholes = new THREE.InstancedMesh(mhGeo, mats.ironCover, validManholes.length);
    validManholes.forEach((m, idx) => {
      dummyProp.position.set(m.x, m.y, m.z);
      dummyProp.rotation.set(0, 0, 0);
      dummyProp.scale.setScalar(1);
      dummyProp.updateMatrix();
      manholes.setMatrixAt(idx, dummyProp.matrix);
    });
    scene.add(manholes);
  }

  const validReflectors = reflectorCandidates.slice(0, 900);
  if (validReflectors.length > 0) {
    const refGeo = new THREE.BoxGeometry(0.14, 0.04, 0.14);
    const reflectors = new THREE.InstancedMesh(refGeo, mats.reflector, validReflectors.length);
    validReflectors.forEach((r, idx) => {
      dummyProp.position.set(r.x, r.y, r.z);
      dummyProp.rotation.set(0, -r.angle, 0);
      dummyProp.scale.setScalar(1);
      dummyProp.updateMatrix();
      reflectors.setMatrixAt(idx, dummyProp.matrix);
    });
    scene.add(reflectors);
  }

  const validBarriers = barrierCandidates.filter((b) => !solid(b.x, b.z)).slice(0, 350);
  if (validBarriers.length > 0) {
    const barGeo = new THREE.BoxGeometry(6.0, 0.65, 0.14);
    barGeo.translate(0, 0.45, 0);
    const barriers = new THREE.InstancedMesh(barGeo, mats.barrier, validBarriers.length);
    validBarriers.forEach((b, idx) => {
      dummyProp.position.set(b.x, 0, b.z);
      dummyProp.rotation.set(0, -b.angle, 0);
      dummyProp.scale.setScalar(1);
      dummyProp.updateMatrix();
      barriers.setMatrixAt(idx, dummyProp.matrix);
    });
    scene.add(barriers);
  }

  // Landscaped displaced stone boulders along outer park/greenery edges (single draw call)
  const stoneSpots = [];
  for (const poly of data.g) {
    if (stoneSpots.length >= 90 || !poly || poly.length < 4) continue;
    const sx = poly[0];
    const sz = -poly[1];
    if (!solid(sx, sz)) stoneSpots.push({ x: sx, z: sz });
  }
  if (stoneSpots.length > 0) {
    const stoneGeo = createDisplacedStoneGeometry(0.62);
    const stones = new THREE.InstancedMesh(stoneGeo, mats.rooftop, stoneSpots.length);
    stones.castShadow = true;
    stones.receiveShadow = true;
    stoneSpots.forEach((sp, idx) => {
      dummyProp.position.set(sp.x, -0.05, sp.z);
      dummyProp.rotation.set(0, idx * 1.37, 0);
      dummyProp.scale.setScalar(0.8 + (idx % 3) * 0.25);
      dummyProp.updateMatrix();
      stones.setMatrixAt(idx, dummyProp.matrix);
    });
    scene.add(stones);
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
    isOnRoad,
    findBuildingAt,
    findNearbyPois,
    buildingMeshes,
    materials: mats,
    updateChunks,
    stats: {
      buildings: data.b.length,
      suppressedRoadBuildings,
      roads: data.r.length,
      chunks: chunks.size,
      trees: validTrees.length,
      lamps: validLamps.length,
      pois: poiSprites.length,
    },
  };
}
