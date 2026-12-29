import { Map as MapLibreMap, Marker as MapLibreMarker } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { ORIGIN_LAT, ORIGIN_LNG } from './coords.js';

/**
 * Open-source MapLibre GL JS map bridge using OpenStreetMap-compatible tiles
 * (no Google Cloud account or billing required).
 */
export function createMapLibreBridge(containerEl) {
  const tileUrl =
    (import.meta.env?.VITE_OSM_TILE_URL || '').trim() ||
    'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

  let map = null;
  let playerMarker = null;
  let ready = false;
  let statusMessage = 'OpenStreetMap + MapLibre GL JS ready';

  function initMap() {
    if (!containerEl || map) return Promise.resolve(ready);
    try {
      map = new MapLibreMap({
        container: containerEl,
        style: {
          version: 8,
          sources: {
            osm: {
              type: 'raster',
              tiles: [tileUrl],
              tileSize: 256,
              attribution: '&copy; OpenStreetMap contributors',
            },
          },
          layers: [
            {
              id: 'osm-tiles',
              type: 'raster',
              source: 'osm',
              minzoom: 0,
              maxzoom: 19,
            },
          ],
        },
        center: [ORIGIN_LNG, ORIGIN_LAT],
        zoom: 15,
      });

      const dot = document.createElement('div');
      dot.style.width = '14px';
      dot.style.height = '14px';
      dot.style.borderRadius = '50%';
      dot.style.background = '#c9a24d';
      dot.style.border = '2px solid #1c1f22';
      dot.style.boxShadow = '0 0 8px #c9a24d';

      playerMarker = new MapLibreMarker({ element: dot })
        .setLngLat([ORIGIN_LNG, ORIGIN_LAT])
        .addTo(map);

      map.on('error', () => {
        statusMessage = 'Map tiles busy/offline — 3D city remains playable.';
        const el = document.getElementById('map-tile-status');
        const msg = document.getElementById('map-tile-msg');
        if (msg) msg.textContent = 'Map tiles busy/offline';
        if (el) el.hidden = false;
      });

      map.on('load', () => {
        const el = document.getElementById('map-tile-status');
        if (el) el.hidden = true;
        map.addSource('route', {
          type: 'geojson',
          data: { type: 'FeatureCollection', features: [] },
        });
        map.addLayer({
          id: 'route-glow',
          type: 'line',
          source: 'route',
          paint: {
            'line-color': '#7e22ce',
            'line-width': 9,
            'line-opacity': 0.45,
          },
        });
        map.addLayer({
          id: 'route-line',
          type: 'line',
          source: 'route',
          paint: {
            'line-color': '#e879f9',
            'line-width': 4,
          },
        });
        ready = true;
      });

      return Promise.resolve(true);
    } catch (err) {
      statusMessage = `MapLibre init error: ${err.message}`;
      return Promise.resolve(false);
    }
  }

  function zoomIn() {
    if (map) map.zoomIn();
  }

  function zoomOut() {
    if (map) map.zoomOut();
  }

  function panTo(lat, lng) {
    if (map) map.panTo([lng, lat]);
  }

  function drawRoutePolyline(latLngPoints) {
    if (!map || !ready) return;
    const src = map.getSource('route');
    if (!src) return;
    if (!latLngPoints?.length) {
      src.setData({ type: 'FeatureCollection', features: [] });
      return;
    }
    src.setData({
      type: 'Feature',
      geometry: {
        type: 'LineString',
        coordinates: latLngPoints.map((p) => [p.lng, p.lat]),
      },
    });
  }

  function syncPlayer(lat, lng) {
    if (playerMarker) {
      playerMarker.setLngLat([lng, lat]);
    }
  }

  function resize() {
    if (map) map.resize();
  }

  return {
    isReady: () => ready,
    getStatus: () => statusMessage,
    initMap,
    zoomIn,
    zoomOut,
    panTo,
    drawRoutePolyline,
    syncPlayer,
    resize,
  };
}
