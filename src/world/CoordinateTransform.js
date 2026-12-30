/**
 * Centralized VRAHM Geographic Coordinate Transformation Utility.
 * Single source of truth for converting between WGS84 (lat, lng, alt),
 * Bodakdev OSM metric coords (x, osmY), City Kit coords (xk, zk),
 * and Three.js world space (+X East, +Y Up, +Z South).
 */
export {
  ORIGIN_LAT,
  ORIGIN_LNG,
  ORIGIN_ALT,
  PLAYABLE_BOUNDS,
  localToLatLng,
  latLngToLocal,
  kitToVrahm,
  isWithinPlayableBounds,
  formatLatLng,
} from '../geo/coords.js';

export const WORLD_AXES = Object.freeze({
  X: 'East (+X)',
  Y: 'Up (+Y)',
  Z: 'South (+Z = -osmY)',
});

/**
 * Converts Bodakdev core OSM metric coordinates (x, osmY) to Three.js world (x, z).
 */
export function osmToWorldXZ(x, osmY) {
  return { x, z: -osmY };
}
