/**
 * Configurable OSRM driving router (fair-use public demo or self-hosted VITE_OSRM_URL).
 * Used alongside the local playable OSM Dijkstra router to provide external
 * road distance/ETA verification without Google Routes API.
 */
export function createOsrmRouter() {
  const baseUrl =
    (import.meta.env?.VITE_OSRM_URL || '').trim() ||
    'https://router.project-osrm.org/route/v1/driving';

  async function fetchRoutePreview(startLatLng, endLatLng) {
    try {
      const coords = `${startLatLng.lng},${startLatLng.lat};${endLatLng.lng},${endLatLng.lat}`;
      const url = `${baseUrl}/${coords}?overview=simplified&geometries=geojson&steps=true`;
      const res = await fetch(url);
      if (!res.ok) return null;
      const json = await res.json();
      const route = json.routes?.[0];
      if (!route) return null;
      return {
        distanceMeters: Math.round(route.distance),
        durationSeconds: Math.round(route.duration),
        source: 'osrm',
      };
    } catch {
      return null;
    }
  }

  return {
    fetchRoutePreview,
  };
}
