import { Map as MapLibreMap, Marker as MapLibreMarker } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { ORIGIN_LAT, ORIGIN_LNG, latLngToLocal, localToLatLng, formatLatLng } from '../geo/coords.js';
import { AHMEDABAD_LANDMARKS } from '../data/ahmedabadZones.js';
import { escapeHtml } from '../utils/sanitize.js';

/**
 * Phase 33: Interactive Full-Screen Ahmedabad Map Overlay
 * Supports zoom, pan, search, clickable buildings/landmarks/properties,
 * GTA-style purple GPS route, player position, and RETURN TO DRIVING.
 */
export function createFullMapOverlay({
  propertyStore,
  routePlanner,
  city,
  onNavigateTo,
  onViewProperty,
  onSelectBuilding,
  onClose,
}) {
  const overlayEl = document.getElementById('full-map-overlay');
  const mapCanvasEl = document.getElementById('fmap-canvas');
  const searchInput = document.getElementById('fmap-search');
  const searchResultsEl = document.getElementById('fmap-results');
  const cardEl = document.getElementById('fmap-card');
  const btnClose = document.getElementById('fmap-close');
  const btnZoomIn = document.getElementById('fmap-zin');
  const btnZoomOut = document.getElementById('fmap-zout');
  const btnCenter = document.getElementById('fmap-center');

  if (!overlayEl || !mapCanvasEl) {
    return {
      open: () => {},
      close: () => {},
      isOpen: () => false,
      syncPlayer: () => {},
      drawRoute: () => {},
    };
  }

  const tileUrl =
    (import.meta.env?.VITE_OSM_TILE_URL || '').trim() ||
    'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

  let map = null;
  let ready = false;
  let playerMarker = null;
  let destMarker = null;
  let lastPlayerLatLng = { lat: ORIGIN_LAT, lng: ORIGIN_LNG };
  let pendingRoutePoints = null;

  function initMap() {
    if (map) return;
    map = new MapLibreMap({
      container: mapCanvasEl,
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
        layers: [{ id: 'osm-tiles', type: 'raster', source: 'osm', minzoom: 0, maxzoom: 19 }],
      },
      center: [lastPlayerLatLng.lng, lastPlayerLatLng.lat],
      zoom: 15,
    });

    // Player marker
    const pDot = document.createElement('div');
    pDot.className = 'fmap-player-dot';
    playerMarker = new MapLibreMarker({ element: pDot })
      .setLngLat([lastPlayerLatLng.lng, lastPlayerLatLng.lat])
      .addTo(map);

    // Verified Landmark markers (Purple, with dedicated Saffron Temple pin for ISKCON)
    for (const lm of AHMEDABAD_LANDMARKS) {
      const el = document.createElement('button');
      el.type = 'button';
      const isTemple = lm.id === 'lm-iskcon';
      el.className = `fmap-pin ${isTemple ? 'fmap-pin-temple' : 'fmap-pin-landmark'}`;
      el.title = lm.name;
      el.textContent = isTemple ? '🛕' : '★';
      el.onclick = (e) => {
        e.stopPropagation();
        showCard({
          title: lm.name,
          badge: lm.playable3D ? 'Verified Landmark • 3D Playable' : 'Verified Landmark • Map Preview',
          subtitle: `${lm.locality} • ${lm.category}`,
          lat: lm.lat,
          lng: lm.lng,
          x: lm.x,
          z: lm.z,
          playable: lm.playable3D,
          type: 'landmark',
        });
      };
      new MapLibreMarker({ element: el }).setLngLat([lm.lng, lm.lat]).addTo(map);
    }

    // Verified Property markers (Gold)
    const props = propertyStore?.getAll?.() || [];
    for (const p of props) {
      const ll = p.lat && p.lng ? { lat: p.lat, lng: p.lng } : localToLatLng(p.x, p.z);
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'fmap-pin fmap-pin-property';
      el.title = p.name;
      el.textContent = '🏢';
      el.onclick = (e) => {
        e.stopPropagation();
        showCard({
          title: p.name,
          badge: p.verified ? 'Verified Property' : 'Demo Property',
          subtitle: `${p.locality || 'Bodakdev'} • ${p.type || 'Real Estate'}`,
          price: p.price || '',
          photo: Array.isArray(p.photos) && p.photos[0] ? p.photos[0] : '',
          lat: ll.lat,
          lng: ll.lng,
          x: p.x,
          z: p.z,
          playable: true,
          property: p,
          type: 'property',
        });
      };
      new MapLibreMarker({ element: el }).setLngLat([ll.lng, ll.lat]).addTo(map);
    }

    map.on('load', () => {
      map.addSource('fmap-route', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
      map.addLayer({
        id: 'fmap-route-glow',
        type: 'line',
        source: 'fmap-route',
        paint: { 'line-color': '#7e22ce', 'line-width': 10, 'line-opacity': 0.5 },
      });
      map.addLayer({
        id: 'fmap-route-line',
        type: 'line',
        source: 'fmap-route',
        paint: { 'line-color': '#e879f9', 'line-width': 4.5 },
      });
      ready = true;
      if (pendingRoutePoints) {
        drawRoute(pendingRoutePoints);
      }
    });

    // Click anywhere on map -> check nearest OSM building footprint
    map.on('click', (e) => {
      const { lat, lng } = e.lngLat;
      const local = latLngToLocal(lat, lng);
      const rec = city?.findBuildingAt?.(local.x, local.z, 26);
      if (rec) {
        onSelectBuilding?.(rec);
        const bLL = localToLatLng(rec.cx, rec.cz);
        showCard({
          title: rec.name || `OSM Building #${rec.id}`,
          badge: rec.name ? 'OSM Named Building' : 'OSM Building Footprint',
          subtitle: `${rec.type || 'Building'} • ${rec.address || 'Bodakdev, Ahmedabad'}`,
          lat: bLL.lat,
          lng: bLL.lng,
          x: rec.cx,
          z: rec.cz,
          playable: true,
          type: 'building',
        });
      } else {
        cardEl.hidden = true;
      }
    });
  }

  function showCard(info) {
    if (!cardEl) return;
    cardEl.hidden = false;
    const coordLine = Number.isFinite(info.lat) && Number.isFinite(info.lng)
      ? `<div class="fmap-card-sub" style="opacity:0.78">${escapeHtml(formatLatLng(info.lat, info.lng))}</div>`
      : '';
    const hasActiveRoute = Boolean(routePlanner?.getActiveDestination?.());
    cardEl.innerHTML = `
      <div class="fmap-card-head">
        <div>
          <span class="fmap-card-badge">${escapeHtml(info.badge)}</span>
          <h4>${escapeHtml(info.title)}</h4>
          <div class="fmap-card-sub">${escapeHtml(info.subtitle)}</div>
          ${coordLine}
          ${info.price ? `<div class="fmap-card-price">${escapeHtml(info.price)}</div>` : ''}
        </div>
        <button id="fmap-card-x" class="mini-btn" aria-label="Close">✕</button>
      </div>
      ${info.photo ? `<img class="fmap-card-img" src="${escapeHtml(info.photo)}" alt="${escapeHtml(info.title)}">` : ''}
      <div class="fmap-card-actions">
        ${info.property ? `<button id="fmap-btn-view" class="secondary">VIEW PROPERTY</button>` : ''}
        ${hasActiveRoute ? `<button id="fmap-btn-cancel-nav" class="secondary">CANCEL ROUTE</button>` : ''}
        <button id="fmap-btn-nav" ${info.playable === false ? 'disabled' : ''}>
          ${info.playable === false ? 'OUTSIDE 3D BOUNDS' : 'NAVIGATE HERE'}
        </button>
      </div>
    `;

    cardEl.querySelector('#fmap-card-x').onclick = () => {
      cardEl.hidden = true;
    };
    const cancelBtn = cardEl.querySelector('#fmap-btn-cancel-nav');
    if (cancelBtn) {
      cancelBtn.onclick = () => {
        routePlanner?.clearRoute?.();
        drawRoute([]);
        cardEl.hidden = true;
      };
    }
    const navBtn = cardEl.querySelector('#fmap-btn-nav');
    if (navBtn && info.playable !== false) {
      navBtn.onclick = () => {
        onNavigateTo?.({
          name: info.title,
          x: info.x,
          z: info.z,
          lat: info.lat,
          lng: info.lng,
          property: info.property || null,
        });
        close();
      };
    }
    const viewBtn = cardEl.querySelector('#fmap-btn-view');
    if (viewBtn && info.property) {
      viewBtn.onclick = () => {
        close();
        onViewProperty?.(info.property);
      };
    }
  }

  function renderSearchResults(q) {
    if (!searchResultsEl) return;
    const query = q.trim().toLowerCase();
    if (!query) {
      searchResultsEl.hidden = true;
      searchResultsEl.innerHTML = '';
      return;
    }

    const items = [];
    for (const p of propertyStore?.getAll?.() || []) {
      if (`${p.name} ${p.locality || ''}`.toLowerCase().includes(query)) {
        const ll = p.lat && p.lng ? { lat: p.lat, lng: p.lng } : localToLatLng(p.x, p.z);
        items.push({
          title: p.name,
          sub: `${p.locality || 'Bodakdev'} • Property`,
          lat: ll.lat,
          lng: ll.lng,
          x: p.x,
          z: p.z,
          playable: true,
          property: p,
        });
      }
    }
    for (const lm of AHMEDABAD_LANDMARKS) {
      if (`${lm.name} ${lm.locality}`.toLowerCase().includes(query)) {
        items.push({
          title: lm.name,
          sub: `${lm.locality} • Landmark`,
          lat: lm.lat,
          lng: lm.lng,
          x: lm.x,
          z: lm.z,
          playable: lm.playable3D,
        });
      }
    }
    for (const pl of routePlanner?.searchLocal?.(query) || []) {
      if (!items.some((i) => i.title === pl.name)) {
        items.push({
          title: pl.name,
          sub: pl.subtitle || 'Ahmedabad',
          lat: pl.lat,
          lng: pl.lng,
          x: pl.x,
          z: pl.z,
          playable: pl.playable !== false,
        });
      }
    }

    if (!items.length) {
      searchResultsEl.hidden = true;
      return;
    }
    searchResultsEl.hidden = false;
    searchResultsEl.innerHTML = '';
    for (const item of items.slice(0, 8)) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'fmap-result-item';
      btn.innerHTML = `<b>${escapeHtml(item.title)}</b><span>${escapeHtml(item.sub)}</span>`;
      btn.onclick = () => {
        searchResultsEl.hidden = true;
        if (map) map.flyTo({ center: [item.lng, item.lat], zoom: 16 });
        showCard({
          title: item.title,
          badge: item.property ? 'Verified Property' : item.playable ? '3D Playable Location' : 'Map Preview Only',
          subtitle: item.sub,
          lat: item.lat,
          lng: item.lng,
          x: item.x,
          z: item.z,
          playable: item.playable,
          property: item.property || null,
        });
      };
      searchResultsEl.appendChild(btn);
    }
  }

  if (searchInput) {
    searchInput.addEventListener('input', () => renderSearchResults(searchInput.value));
  }
  if (btnZoomIn) btnZoomIn.onclick = () => map?.zoomIn();
  if (btnZoomOut) btnZoomOut.onclick = () => map?.zoomOut();
  if (btnCenter) {
    btnCenter.onclick = () => {
      if (map) map.flyTo({ center: [lastPlayerLatLng.lng, lastPlayerLatLng.lat], zoom: 15.5 });
    };
  }
  if (btnClose) btnClose.onclick = () => close();

  function open() {
    overlayEl.hidden = false;
    initMap();
    setTimeout(() => {
      map?.resize();
      map?.panTo([lastPlayerLatLng.lng, lastPlayerLatLng.lat]);
    }, 60);
  }

  function close() {
    overlayEl.hidden = true;
    if (searchResultsEl) searchResultsEl.hidden = true;
    onClose?.();
  }

  function syncPlayer(lat, lng) {
    lastPlayerLatLng = { lat, lng };
    if (playerMarker) playerMarker.setLngLat([lng, lat]);
  }

  function drawRoute(latLngPoints) {
    pendingRoutePoints = latLngPoints;
    if (!map || !ready) return;
    const src = map.getSource('fmap-route');
    if (!src) return;
    if (!latLngPoints?.length) {
      src.setData({ type: 'FeatureCollection', features: [] });
      if (destMarker) {
        destMarker.remove();
        destMarker = null;
      }
      return;
    }
    src.setData({
      type: 'Feature',
      geometry: {
        type: 'LineString',
        coordinates: latLngPoints.map((p) => [p.lng, p.lat]),
      },
    });
    const last = latLngPoints[latLngPoints.length - 1];
    if (!destMarker) {
      const el = document.createElement('div');
      el.className = 'fmap-dest-dot';
      destMarker = new MapLibreMarker({ element: el }).setLngLat([last.lng, last.lat]).addTo(map);
    } else {
      destMarker.setLngLat([last.lng, last.lat]);
    }
  }

  return {
    open,
    close,
    isOpen: () => !overlayEl.hidden,
    syncPlayer,
    drawRoute,
  };
}
