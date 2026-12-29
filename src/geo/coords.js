/**
 * Geographic Coordinate Conversion between local Bodakdev metric space (x, y, z)
 * and WGS84 (lat, lng, alt).
 *
 * Origin (0, 0, 0) corresponds to central Bodakdev, Ahmedabad:
 * 23.0387° N, 72.5116° E
 */
export const ORIGIN_LAT = 23.036497;
export const ORIGIN_LNG = 72.512598;
export const ORIGIN_ALT = 53; // ~53m above sea level for Ahmedabad

const METERS_PER_DEG_LAT = 110742;
const METERS_PER_DEG_LNG = 111320 * Math.cos((ORIGIN_LAT * Math.PI) / 180);

/**
 * Playable OSM road network bounds in local meters (bodakdev.json + vrahm_map expansion).
 * Note: z = -osmY, so osmY [-1952..2756] maps to z [-2756..1952], extended East to 4400m
 * for Vastrapur, Drive-In, Gujarat University, and CEPT University.
 */
export const PLAYABLE_BOUNDS = {
  minX: -3702,
  maxX: 4400,
  minZ: -2756,
  maxZ: 1952,
};

/**
 * Converts vrahm_city_kit local coordinates (xk, zk) to VRAHM world coordinates (x, z)
 * using WGS84 (lat, lon) as the shared geographic reference.
 */
export function kitToVrahm(xk, zk, kitOrigin) {
  const lat0 = kitOrigin?.lat ?? 23.04;
  const lon0 = kitOrigin?.lon ?? 72.51;
  const ml = kitOrigin?.mPerDegLat ?? 110744.6;
  const mo = kitOrigin?.mPerDegLon ?? 102492.3;
  const lat = lat0 - zk / ml;
  const lng = lon0 + xk / mo;
  const v = latLngToLocal(lat, lng);
  return { x: v.x, z: v.z, lat, lng };
}

/**
 * Converts local Three.js world coordinates (x, z, y) to { lat, lng, alt }.
 */
export function localToLatLng(x, z, y = 0) {
  return {
    lat: ORIGIN_LAT - z / METERS_PER_DEG_LAT,
    lng: ORIGIN_LNG + x / METERS_PER_DEG_LNG,
    alt: ORIGIN_ALT + y,
  };
}

/**
 * Converts WGS84 { lat, lng, alt } to local Three.js world coordinates { x, y, z }.
 */
export function latLngToLocal(lat, lng, alt = ORIGIN_ALT) {
  return {
    x: (lng - ORIGIN_LNG) * METERS_PER_DEG_LNG,
    y: alt - ORIGIN_ALT,
    z: -(lat - ORIGIN_LAT) * METERS_PER_DEG_LAT,
  };
}

export function isWithinPlayableBounds(x, z) {
  return (
    x >= PLAYABLE_BOUNDS.minX &&
    x <= PLAYABLE_BOUNDS.maxX &&
    z >= PLAYABLE_BOUNDS.minZ &&
    z <= PLAYABLE_BOUNDS.maxZ
  );
}

export function formatLatLng(lat, lng) {
  return `${lat.toFixed(5)}° N, ${lng.toFixed(5)}° E`;
}
