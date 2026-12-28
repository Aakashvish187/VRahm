import { ORIGIN_LAT, ORIGIN_LNG, latLngToLocal, isWithinPlayableBounds } from './coords.js';

/**
 * Open-source Photon geocoding/place search (https://photon.komoot.io/).
 * - Biased to Ahmedabad (23.0387, 72.5116)
 * - Rate-limited, session-cached, and configurable via VITE_PHOTON_URL
 *   so a self-hosted Photon instance can replace the public demo server.
 */
export function createPhotonSearch() {
  const baseUrl =
    (import.meta.env?.VITE_PHOTON_URL || '').trim() ||
    'https://photon.komoot.io/api/';
  const cache = new Map();
  let lastRequestAt = 0;

  async function search(query, limit = 6) {
    const q = query.trim();
    if (!q || q.length < 2) return { places: [], source: 'none' };

    const key = q.toLowerCase();
    if (cache.has(key)) {
      return { places: cache.get(key), source: 'photon_cache' };
    }

    const now = Date.now();
    if (now - lastRequestAt < 650) {
      return { places: [], source: 'throttled' };
    }
    lastRequestAt = now;

    try {
      const url = `${baseUrl}?q=${encodeURIComponent(
        `${q}, Ahmedabad`
      )}&lat=${ORIGIN_LAT}&lon=${ORIGIN_LNG}&limit=${limit}`;
      const res = await fetch(url);
      if (!res.ok) return { places: [], source: 'error' };
      const json = await res.json();

      const places = (json.features || []).map((f) => {
        const [lng, lat] = f.geometry.coordinates;
        const props = f.properties || {};
        const local = latLngToLocal(lat, lng);
        const parts = [props.street, props.district || props.suburb, props.city]
          .filter(Boolean)
          .join(', ');
        return {
          name: props.name || props.street || q,
          subtitle: `${parts || 'Ahmedabad'} • Photon OSM`,
          lat,
          lng,
          x: local.x,
          z: local.z,
          playable: isWithinPlayableBounds(local.x, local.z),
          osmId: props.osm_id ? `${props.osm_type || 'N'}${props.osm_id}` : null,
          source: 'photon',
        };
      });

      cache.set(key, places);
      return { places, source: 'photon' };
    } catch {
      return { places: [], source: 'offline' };
    }
  }

  return {
    search,
  };
}
