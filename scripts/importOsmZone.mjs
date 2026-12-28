/**
 * Phase 19: Incremental OpenStreetMap Zone Importer (Overpass API)
 * Preserves existing bodakdev.json untouched; outputs zone JSON + quality report.
 * Usage: node scripts/importOsmZone.mjs <zoneId> <south> <west> <north> <east>
 */
import fs from 'node:fs';
import path from 'node:path';
import { latLngToLocal } from '../src/geo/coords.js';

const [, , zoneId = 'zone2_prahladnagar', s = '23.008', w = '72.498', n = '23.022', e = '72.523'] = process.argv;
const bbox = [Number(s), Number(w), Number(n), Number(e)];
if (bbox.some((v) => !Number.isFinite(v))) {
  console.error('Invalid bbox coordinates');
  process.exit(1);
}

const query = `[out:json][timeout:25];
(
  way["building"](${bbox.join(',')});
  way["highway"](${bbox.join(',')});
  node["name"](${bbox.join(',')});
);
out body;
>;
out skel qt;`;

const endpoints = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];

async function fetchOverpass() {
  for (const url of endpoints) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: 'data=' + encodeURIComponent(query),
      });
      if (res.ok) return { json: await res.json(), endpoint: url };
    } catch {
      // Try fallback endpoint
    }
  }
  return null;
}

const result = await fetchOverpass();
if (!result) {
  console.error('Overpass API unavailable or timed out. No fictional data generated.');
  process.exit(2);
}

const nodes = new Map();
for (const el of result.json.elements || []) {
  if (el.type === 'node') nodes.set(el.id, el);
}

const seenWays = new Set();
const buildings = [];
const buildingMeta = [];
const roads = [];
const roadMeta = [];
const pois = [];
let invalidGeom = 0;
let duplicates = 0;

for (const el of result.json.elements || []) {
  if (el.type === 'node' && el.tags?.name) {
    const loc = latLngToLocal(el.lat, el.lon);
    pois.push({
      osmId: `node/${el.id}`,
      name: el.tags.name,
      category: el.tags.amenity || el.tags.shop || el.tags.tourism || 'poi',
      x: Math.round(loc.x),
      z: Math.round(loc.z),
      lat: el.lat,
      lng: el.lon,
    });
    continue;
  }

  if (el.type !== 'way' || !Array.isArray(el.nodes) || el.nodes.length < 2) continue;
  if (seenWays.has(el.id)) {
    duplicates++;
    continue;
  }
  seenWays.add(el.id);

  const flatPts = [];
  for (const nid of el.nodes) {
    const nd = nodes.get(nid);
    if (!nd) continue;
    const loc = latLngToLocal(nd.lat, nd.lon);
    // bodakdev.json convention: [x, -z]
    flatPts.push(Math.round(loc.x), Math.round(-loc.z));
  }

  if (flatPts.length < 4) {
    invalidGeom++;
    continue;
  }

  const tags = el.tags || {};
  if (tags.building && flatPts.length >= 6) {
    const levels = Number(tags['building:levels']);
    const explicitH = Number(tags.height);
    const estH = Number.isFinite(explicitH)
      ? explicitH
      : Number.isFinite(levels)
        ? levels * 3.2
        : 9.6;
    buildings.push([Number(estH.toFixed(1)), flatPts]);
    buildingMeta.push({
      osmId: `way/${el.id}`,
      name: tags.name || null,
      type: tags.building,
      address: [tags['addr:housenumber'], tags['addr:street'], tags['addr:suburb']].filter(Boolean).join(', ') || null,
      levels: Number.isFinite(levels) ? levels : null,
      heightSource: Number.isFinite(explicitH) ? 'osm:height' : Number.isFinite(levels) ? 'osm:levels' : 'estimated',
      amenity: tags.amenity || null,
      shop: tags.shop || null,
      office: tags.office || null,
      website: tags.website || tags['contact:website'] || null,
    });
  } else if (tags.highway) {
    const hw = tags.highway;
    const width = hw === 'primary' || hw === 'trunk' ? 14 : hw === 'secondary' ? 11 : hw === 'service' ? 5 : 8;
    roads.push([width, flatPts]);
    roadMeta.push({
      osmId: `way/${el.id}`,
      name: tags.name || null,
      highway: hw,
      oneway: tags.oneway === 'yes' || tags.oneway === '1',
      bridge: tags.bridge === 'yes',
      tunnel: tags.tunnel === 'yes',
      layer: Number(tags.layer || 0),
    });
  }
}

const outDir = path.resolve('public/data/zones');
fs.mkdirSync(outDir, { recursive: true });
const importDate = new Date().toISOString();

const zonePayload = {
  zoneId,
  source: `OpenStreetMap via ${result.endpoint}`,
  attribution: '© OpenStreetMap contributors (ODbL)',
  importDate,
  bbox: { south: bbox[0], west: bbox[1], north: bbox[2], east: bbox[3] },
  b: buildings,
  r: roads,
  t: pois,
};

const report = {
  zoneId,
  source: zonePayload.source,
  importDate,
  bbox: zonePayload.bbox,
  counts: {
    buildings: buildings.length,
    roads: roads.length,
    pois: pois.length,
    duplicatesSkipped: duplicates,
    invalidGeometrySkipped: invalidGeom,
  },
  buildingMeta,
  roadMeta,
};

fs.writeFileSync(path.join(outDir, `${zoneId}.json`), JSON.stringify(zonePayload));
fs.writeFileSync(path.join(outDir, `${zoneId}_report.json`), JSON.stringify(report, null, 2));
console.log('OSM ZONE IMPORT COMPLETE:', report.counts);
