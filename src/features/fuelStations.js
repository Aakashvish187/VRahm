import * as THREE from 'three';
import { localToLatLng } from '../geo/coords.js';

/**
 * Interactive Fuel Stations backed strictly by real OpenStreetMap entries
 * discovered in bodakdev.json (D.t) and bodakdev_osm_meta.json.
 * Never fabricates fake fuel station names or locations.
 */
export function createFuelStations(scene, poiData = []) {
  const stations = [];
  const seen = new Set();

  for (const [name, x, y] of poiData) {
    if (!/fuel|petrol|pump|cng|bharat petroleum|indian oil|hp /i.test(name || '')) continue;
    const z = -y;
    const key = `${Math.round(x / 30)},${Math.round(z / 30)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const ll = localToLatLng(x, z);
    stations.push({
      id: `fuel-${stations.length + 1}`,
      name,
      category: 'Fuel Station (OSM Verified)',
      x,
      z,
      lat: ll.lat,
      lng: ll.lng,
      radius: 24,
    });
  }

  const ringGeo = new THREE.RingGeometry(4.2, 5.2, 24);
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0x22c55e,
    transparent: true,
    opacity: 0.55,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  const group = new THREE.Group();
  group.name = 'vrahm-fuel-stations';
  for (const st of stations) {
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.set(st.x, 0.14, st.z);
    group.add(ring);
  }
  scene.add(group);

  let activeStation = null;

  function update(playerPos, speedKmh = 0) {
    let found = null;
    for (const st of stations) {
      const dist = Math.hypot(st.x - playerPos.x, st.z - playerPos.z);
      if (dist <= st.radius) {
        found = { ...st, dist: Math.round(dist), canRefuel: speedKmh <= 8 };
        break;
      }
    }
    activeStation = found;
    return activeStation;
  }

  function findNearest(playerPos) {
    let best = null;
    let bestDist = Infinity;
    for (const st of stations) {
      const d = Math.hypot(st.x - playerPos.x, st.z - playerPos.z);
      if (d < bestDist) {
        bestDist = d;
        best = { ...st, dist: Math.round(d) };
      }
    }
    return best;
  }

  return {
    list: stations,
    getActive: () => activeStation,
    findNearest,
    update,
  };
}
