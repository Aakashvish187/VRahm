import fs from 'node:fs';

const data = JSON.parse(fs.readFileSync('public/data/bodakdev.json', 'utf8'));
const meta = JSON.parse(fs.readFileSync('public/data/bodakdev_osm_meta.json', 'utf8'));

const roads = data.r.map(([w, flat], idx) => {
  const q = [];
  for (let i = 0; i < flat.length; i += 2) q.push({ x: flat[i], z: -flat[i + 1] });
  return { w, q, meta: meta.rMeta?.[idx] || {} };
});

function distToRoads(x, z, list = roads) {
  let best = Infinity;
  let bestRoad = null;
  for (const r of list) {
    for (let i = 1; i < r.q.length; i++) {
      const a = r.q[i - 1], b = r.q[i];
      const dx = b.x - a.x, dz = b.z - a.z;
      const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)));
      const d = Math.hypot(x - a.x - dx * t, z - a.z - dz * t) - r.w / 2;
      if (d < best) { best = d; bestRoad = r; }
    }
  }
  return { clearance: best, road: bestRoad };
}

function pointInPoly(poly, x, z) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    if ((poly[i].z > z) !== (poly[j].z > z) &&
      x < ((poly[j].x - poly[i].x) * (z - poly[i].z)) / (poly[j].z - poly[i].z) + poly[i].x) {
      inside = !inside;
    }
  }
  return inside;
}

const buildings = data.b.map(([h, flat], idx) => {
  const poly = [];
  for (let i = 0; i < flat.length; i += 2) poly.push({ x: flat[i], z: -flat[i + 1] });
  const cx = poly.reduce((s, p) => s + p.x, 0) / poly.length;
  const cz = poly.reduce((s, p) => s + p.z, 0) / poly.length;
  return { idx, h, poly, cx, cz, meta: meta.bMeta?.[idx] || {} };
});

// 1. Buildings overlapping roads
const bOnRoad = [];
for (const b of buildings) {
  const c = distToRoads(b.cx, b.cz);
  if (c.clearance < 0) {
    bOnRoad.push({ idx: b.idx, name: b.meta.name || '(unnamed)', osmId: b.meta.osmId, road: c.road?.meta?.name || '(unnamed)', clearance: +c.clearance.toFixed(2) });
  }
}

// 2. Satellite Greens compound check (-495, 356) ~ 56x72m
const sgHitsRoad = [];
const sgHitsBldg = [];
for (let dx = -28; dx <= 28; dx += 14) {
  for (let dz = -28; dz <= 36; dz += 16) {
    const x = -495 + dx, z = 356 + dz;
    const r = distToRoads(x, z);
    if (r.clearance < 0) sgHitsRoad.push({ x, z, road: r.road?.meta?.name || '(unnamed)', clearance: +r.clearance.toFixed(2) });
    for (const b of buildings) {
      if (pointInPoly(b.poly, x, z)) sgHitsBldg.push({ x, z, bldg: b.meta.name || b.meta.osmId || b.idx });
    }
  }
}

// 3. ISKCON / Pakwan flyover vs buildings
const flyovers = roads.filter((r) => r.meta.layer === '1' && ['ISKCON Flyover', 'Pakwan Flyover'].includes(r.meta.name));
const bNearFlyover = [];
for (const b of buildings) {
  const f = distToRoads(b.cx, b.cz, flyovers);
  if (f.clearance < 0) {
    bNearFlyover.push({ idx: b.idx, name: b.meta.name || '(unnamed)', flyover: f.road?.meta?.name, clearance: +f.clearance.toFixed(2) });
  }
}

// 4. ISKCON Temple footprint check
const iskconTemples = buildings.filter((b) => /iskcon|iscon/i.test(b.meta.name || '') && /temple|mandir|iskcon/i.test(b.meta.name || ''));

console.log('=== VRAHM OVERLAP AUDIT ===');
console.log(`Total buildings: ${buildings.length}, Total roads: ${roads.length}, Flyover carriageways: ${flyovers.length}`);
console.log(`Buildings with center inside a road carriageway: ${bOnRoad.length}`);
bOnRoad.slice(0, 15).forEach((x) => console.log('  ROAD:', JSON.stringify(x)));
console.log(`Buildings with center under flyover deck: ${bNearFlyover.length}`);
bNearFlyover.slice(0, 10).forEach((x) => console.log('  FLYOVER:', JSON.stringify(x)));
console.log(`Satellite Greens (-495,356) road overlaps: ${sgHitsRoad.length}, building overlaps: ${sgHitsBldg.length}`);
if (sgHitsRoad.length) console.log('  SG road sample:', JSON.stringify(sgHitsRoad.slice(0, 5)));
if (sgHitsBldg.length) console.log('  SG bldg sample:', JSON.stringify(sgHitsBldg.slice(0, 5)));
console.log(`ISKCON Temple OSM footprints found: ${iskconTemples.length}`);
iskconTemples.forEach((b) => console.log('  TEMPLE:', b.meta.osmId, b.meta.name, `cx=${b.cx.toFixed(1)}, cz=${b.cz.toFixed(1)}`, 'roadClearance=', distToRoads(b.cx, b.cz).clearance.toFixed(2) + 'm'));
