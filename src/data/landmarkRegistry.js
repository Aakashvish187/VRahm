import { latLngToLocal, isWithinPlayableBounds } from '../geo/coords.js';

/**
 * Phase 39: Centralized Extensible Landmark Registry
 * Separates verified geographic/OSM metadata from 3D LOD rendering.
 * Any future landmark folder under public/models/landmarks/<id>/ can be
 * registered here (or parsed via createLandmarkEntryFromMetadata).
 */
const RAW_LANDMARKS = [
  {
    id: 'iskcon-temple',
    destinationId: 'lm-iskcon',
    name: 'ISKCON Temple (Sri Radha Govind Dham)',
    category: 'religious',
    coordinates: { latitude: 23.0271, longitude: 72.5068 },
    geographicStatus: 'verified',
    osmBuildingId: null,
    osmBuildingIdx: null,
    model: {
      lod0: '/models/landmarks/iskcon/iskcon_ahmedabad_lod0.glb',
      lod1: '/models/landmarks/iskcon/iskcon_ahmedabad_lod1.glb',
      lod2: '/models/landmarks/iskcon/iskcon_ahmedabad_lod2.glb',
      compound: '/models/landmarks/iskcon/iskcon_compound.glb',
    },
    orientation: { up: '+Y', front: '+Z', headingDeg: 90 },
    dimensions: { width: 72, height: 43.5, depth: 68 },
    placement: { origin: 'entrance_ground_level', verified: true },
    lodDistances: { lod1: 140, lod2: 340 },
    status: 'approximate',
    interactionEnabled: true,
  },
  {
    id: 'grand-bhagwati',
    destinationId: 'lm-grand-bhagwati',
    name: 'The Grand Bhagwati',
    category: 'hotel',
    coordinates: { latitude: 23.042457, longitude: 72.514404 },
    geographicStatus: 'verified',
    osmBuildingId: 'way/366277291',
    osmBuildingIdx: 559,
    model: {
      lod0: '/models/landmarks/grand-bhagwati/model_lod0.glb',
      lod1: '/models/landmarks/grand-bhagwati/model_lod1.glb',
      lod2: '/models/landmarks/grand-bhagwati/model_lod2.glb',
    },
    // SG Highway frontage lies to the West (-X); +Z rotated -90 deg faces -X
    orientation: { up: '+Y', front: '+Z', headingDeg: -90 },
    dimensions: { width: 36, height: 21.4, depth: 24 },
    placement: { origin: 'entrance_ground_level', verified: true, worldOverride: { x: 197, z: -652 } },
    lodDistances: { lod1: 100, lod2: 300 },
    status: 'approximate',
    interactionEnabled: true,
  },
  {
    id: 'rajpath-club',
    destinationId: 'lm-rajpath-club',
    name: 'Rajpath Club',
    category: 'club',
    coordinates: { latitude: 23.034646, longitude: 72.509347 },
    geographicStatus: 'verified',
    osmBuildingId: 'way/366473370',
    osmBuildingIdx: 1621,
    model: {
      lod0: '/models/landmarks/rajpath-club/model_lod0.glb',
      lod1: '/models/landmarks/rajpath-club/model_lod1.glb',
      lod2: '/models/landmarks/rajpath-club/model_lod2.glb',
    },
    // SG Highway / Pakwan frontage lies to the East (+X); +Z rotated +90 deg faces +X
    orientation: { up: '+Y', front: '+Z', headingDeg: 90 },
    dimensions: { width: 26, height: 9.6, depth: 19 },
    placement: { origin: 'entrance_ground_level', verified: true, worldOverride: { x: -329, z: 192 } },
    lodDistances: { lod1: 100, lod2: 300 },
    status: 'approximate',
    interactionEnabled: true,
  },
  {
    id: 'acropolis-mall',
    destinationId: 'lm-acropolis-mall',
    name: 'Acropolis Mall',
    category: 'Shopping Mall',
    coordinates: { latitude: 23.049026, longitude: 72.516063 },
    geographicStatus: 'verified',
    osmBuildingId: 'way/366427999',
    osmBuildingIdx: 1350,
    model: {
      lod0: '/models/landmarks/acropolis-mall/model_lod0.glb',
      lod1: '/models/landmarks/acropolis-mall/model_lod1.glb',
      lod2: '/models/landmarks/acropolis-mall/model_lod2.glb',
    },
    // SG Highway / Thaltej primary road frontage lies East (+X)
    orientation: { up: '+Y', front: '+Z', headingDeg: 90 },
    dimensions: { width: 72, height: 24.6, depth: 41 },
    placement: { origin: 'entrance_ground_level', verified: true, worldOverride: { x: 355, z: -1387 } },
    lodDistances: { lod1: 100, lod2: 300 },
    status: 'approximate',
    interactionEnabled: true,
  },
  {
    id: 'iscon-mega-mall',
    destinationId: 'lm-iscon-mega-mall',
    name: 'ISCON Mega Mall',
    category: 'Shopping Mall',
    coordinates: { latitude: 23.030542, longitude: 72.507107 },
    geographicStatus: 'verified',
    osmBuildingId: 'way/366616742',
    osmBuildingIdx: 2023,
    model: {
      lod0: '/models/landmarks/iscon-mega-mall/model_lod0.glb',
      lod1: '/models/landmarks/iscon-mega-mall/model_lod1.glb',
      lod2: '/models/landmarks/iscon-mega-mall/model_lod2.glb',
    },
    // SG Highway frontage lies East (+X)
    orientation: { up: '+Y', front: '+Z', headingDeg: 90 },
    dimensions: { width: 98, height: 21.2, depth: 50 },
    placement: { origin: 'entrance_ground_level', verified: true, worldOverride: { x: -562, z: 660 } },
    lodDistances: { lod1: 100, lod2: 300 },
    status: 'approximate',
    interactionEnabled: true,
  },
  {
    id: 'shivalik-shilp',
    destinationId: 'lm-shivalik-shilp',
    name: 'Shivalik Shilp',
    category: 'Commercial Building',
    coordinates: { latitude: 23.026808, longitude: 72.506360 },
    geographicStatus: 'verified',
    osmBuildingId: 'way/1006797249',
    osmBuildingIdx: 2986,
    model: {
      lod0: '/models/landmarks/shivalik-shilp/model_lod0.glb',
      lod1: '/models/landmarks/shivalik-shilp/model_lod1.glb',
      lod2: '/models/landmarks/shivalik-shilp/model_lod2.glb',
    },
    // SG Highway primary road lies East (+X); note model depth 84m vs OSM 66m
    orientation: { up: '+Y', front: '+Z', headingDeg: 90 },
    dimensions: { width: 84, height: 70.1, depth: 84 },
    placement: { origin: 'entrance_ground_level', verified: true, worldOverride: { x: -643, z: 1062 } },
    lodDistances: { lod1: 100, lod2: 300 },
    status: 'approximate',
    interactionEnabled: true,
  },
  {
    id: 'palladium',
    destinationId: 'lm-palladium',
    name: 'Palladium Ahmedabad',
    category: 'Shopping Mall',
    coordinates: { latitude: null, longitude: null },
    geographicStatus: 'needs_verification',
    osmBuildingId: null,
    osmBuildingIdx: null,
    model: {
      lod0: '/models/landmarks/palladium/model_lod0.glb',
      lod1: '/models/landmarks/palladium/model_lod1.glb',
      lod2: '/models/landmarks/palladium/model_lod2.glb',
    },
    orientation: { up: '+Y', front: '+Z', headingDeg: null },
    dimensions: { width: 130, height: 31.2, depth: 66 },
    placement: {
      origin: 'entrance_ground_level',
      verified: false,
      reason: 'No matching OSM footprint in Zone 1 bodakdev.json; coordinates outside playable bounds.',
    },
    lodDistances: { lod1: 100, lod2: 300 },
    status: 'approximate',
    interactionEnabled: false,
    destinationEnabled: false,
  },
  {
    id: 'tower-unnamed',
    destinationId: 'lm-tower-unnamed',
    name: 'Unidentified Tower — Pending Verification',
    category: 'Commercial Building',
    coordinates: { latitude: null, longitude: null },
    geographicStatus: 'needs_verification',
    osmBuildingId: null,
    osmBuildingIdx: null,
    model: {
      lod0: '/models/landmarks/tower-unnamed/model_lod0.glb',
      lod1: '/models/landmarks/tower-unnamed/model_lod1.glb',
      lod2: '/models/landmarks/tower-unnamed/model_lod2.glb',
    },
    orientation: { up: '+Y', front: '+Z', headingDeg: null },
    dimensions: { width: 68, height: 118.4, depth: 48 },
    placement: {
      origin: 'entrance_ground_level',
      verified: false,
      reason: 'Unnamed model without verified identity, coordinates, or OSM building match.',
    },
    lodDistances: { lod1: 100, lod2: 300 },
    status: 'approximate',
    interactionEnabled: false,
    destinationEnabled: false,
  },
];

export const LANDMARK_REGISTRY = RAW_LANDMARKS.map((entry) => {
  const hasCoords =
    typeof entry.coordinates?.latitude === 'number' &&
    typeof entry.coordinates?.longitude === 'number';
  const local = hasCoords
    ? latLngToLocal(entry.coordinates.latitude, entry.coordinates.longitude)
    : { x: 0, z: 0 };
  const wx = entry.placement?.worldOverride?.x ?? local.x;
  const wz = entry.placement?.worldOverride?.z ?? local.z;
  return {
    ...entry,
    placement: {
      ...entry.placement,
      worldX: wx,
      worldZ: wz,
      playable3D: hasCoords && isWithinPlayableBounds(wx, wz),
    },
  };
});

/**
 * Repeatable helper for onboarding future landmark packages from model_metadata.json.
 * Never places a model without verified coordinates and heading.
 */
export function createLandmarkEntryFromMetadata(id, meta, basePath = `/models/landmarks/${id}`) {
  const hasGeo =
    typeof meta?.latitude === 'number' &&
    typeof meta?.longitude === 'number' &&
    typeof meta?.headingDeg === 'number';
  const local = hasGeo ? latLngToLocal(meta.latitude, meta.longitude) : { x: 0, z: 0 };
  return {
    id,
    destinationId: `lm-${id}`,
    name: meta?.name || id,
    category: meta?.category || 'landmark',
    coordinates: {
      latitude: meta?.latitude ?? null,
      longitude: meta?.longitude ?? null,
    },
    geographicStatus: hasGeo ? 'verified' : 'needs_verification',
    osmBuildingId: meta?.osmBuildingId || null,
    osmBuildingIdx: meta?.osmBuildingIdx ?? null,
    model: {
      lod0: `${basePath}/model_lod0.glb`,
      lod1: `${basePath}/model_lod1.glb`,
      lod2: `${basePath}/model_lod2.glb`,
    },
    orientation: {
      up: meta?.up || '+Y',
      front: meta?.front || '+Z',
      headingDeg: meta?.headingDeg ?? null,
    },
    dimensions: {
      width: meta?.boundsIncludingPaving_xyz?.[0] || 20,
      height: meta?.boundsIncludingPaving_xyz?.[1] || 10,
      depth: meta?.boundsIncludingPaving_xyz?.[2] || 20,
    },
    placement: {
      origin: meta?.origin || 'entrance_ground_level',
      verified: hasGeo,
      worldX: local.x,
      worldZ: local.z,
      playable3D: hasGeo && isWithinPlayableBounds(local.x, local.z),
    },
    lodDistances: { lod1: 100, lod2: 300 },
    status: (meta?.status || '').toLowerCase().includes('approx') ? 'approximate' : 'verified',
    interactionEnabled: hasGeo,
  };
}

export function getSuppressedOsmIds() {
  return new Set(
    LANDMARK_REGISTRY.filter((l) => l.placement.verified && l.osmBuildingId).map((l) => l.osmBuildingId)
  );
}

export function getSuppressedOsmIndices() {
  return new Set(
    LANDMARK_REGISTRY.filter((l) => l.placement.verified && Number.isInteger(l.osmBuildingIdx)).map(
      (l) => l.osmBuildingIdx
    )
  );
}
