/**
 * Reusable Spatial & Dataset Validation Utilities for VRAHM Ahmedabad Map Integration.
 */
import { kitToVrahm, latLngToLocal, isWithinPlayableBounds } from '../world/CoordinateTransform.js';

export function segDistSq(px, pz, ax, az, bx, bz) {
  const dx = bx - ax;
  const dz = bz - az;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-6) return (px - ax) ** 2 + (pz - az) ** 2;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / lenSq));
  return (px - ax - dx * t) ** 2 + (pz - az - dz * t) ** 2;
}

export function normalizeOsmId(raw) {
  return String(raw || '').replace(/^(way|node|relation)\//i, '').trim();
}

/**
 * Deduplicates city-kit buildings against core Bodakdev buildings by normalized OSM ID.
 */
export function deduplicateBuildingsByOsmId(coreBuildings = [], kitBuildings = []) {
  const coreIds = new Set();
  for (const b of coreBuildings) {
    const id = normalizeOsmId(b.id || b.osmId);
    if (id && !id.startsWith('local-bldg-')) coreIds.add(id);
  }
  const uniqueKit = [];
  const duplicates = [];
  const invalid = [];

  for (const b of kitBuildings) {
    if (!Array.isArray(b.poly) || b.poly.length < 3) {
      invalid.push(b.id || 'unknown');
      continue;
    }
    const id = normalizeOsmId(b.id);
    if (id && coreIds.has(id)) {
      duplicates.push(id);
    } else {
      uniqueKit.push(b);
    }
  }
  return {
    coreCount: coreBuildings.length,
    kitOriginalCount: kitBuildings.length,
    duplicateCount: duplicates.length,
    invalidCount: invalid.length,
    uniqueKitCount: uniqueKit.length,
    totalUniqueBuildings: coreBuildings.length + uniqueKit.length,
    uniqueKit,
    duplicates,
    invalid,
  };
}

/**
 * Validates that known Ahmedabad reference locations convert inside playable 3D bounds.
 */
export function validateKnownLocations(locations = []) {
  return locations.map((loc) => {
    const world = latLngToLocal(loc.lat, loc.lng);
    return {
      name: loc.name,
      lat: loc.lat,
      lng: loc.lng,
      worldX: Math.round(world.x * 10) / 10,
      worldZ: Math.round(world.z * 10) / 10,
      inPlayableBounds: isWithinPlayableBounds(world.x, world.z),
    };
  });
}

/**
 * Converts a kit-space point to VRAHM world coordinates and checks bounds.
 */
export function transformAndCheckKitPoint(xk, zk, kitOrigin) {
  const v = kitToVrahm(xk, zk, kitOrigin);
  return { ...v, inPlayableBounds: isWithinPlayableBounds(v.x, v.z) };
}
