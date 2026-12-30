import * as THREE from 'three';
import {
  localToLatLng,
  latLngToLocal,
  isWithinPlayableBounds,
} from './coords.js';
import { createWorldDirectionArrows } from './worldDirectionArrows.js';

const AHMEDABAD_LOCALITIES = [
  { name: 'Bodakdev', subtitle: 'Playable Core • Ahmedabad', lat: 23.0387, lng: 72.5116 },
  { name: 'SG Highway (Bodakdev–Thaltej)', subtitle: 'Playable Corridor • NH 147', lat: 23.0387, lng: 72.5223 },
  { name: 'Thaltej', subtitle: 'Playable North • Ahmedabad', lat: 23.0495, lng: 72.5155 },
  { name: 'ISKCON Cross Roads', subtitle: 'Playable South • SG Highway', lat: 23.0256, lng: 72.5204 },
  { name: 'Satellite', subtitle: 'Adjacent Locality • Ahmedabad', lat: 23.0262, lng: 72.5236 },
  { name: 'Vastrapur', subtitle: 'Adjacent Locality • Ahmedabad', lat: 23.0350, lng: 72.5293 },
  { name: 'Prahlad Nagar', subtitle: 'South-West • Ahmedabad', lat: 23.0120, lng: 72.5105 },
  { name: 'Bopal', subtitle: 'West • Outside Playable OSM Bounds', lat: 23.0338, lng: 72.4638 },
  { name: 'Navrangpura', subtitle: 'Central • Outside Playable OSM Bounds', lat: 23.0365, lng: 72.5611 },
];

/**
 * Computes real-world road-aligned routes along the OSM paths/nodes graph
 * and renders a 3D navigation path + destination beacon.
 */
export function createRoutePlanner(scene, paths, nodes, poiData = [], flyover = null) {
  const places = [
    ...AHMEDABAD_LOCALITIES.map((l) => {
      const local = latLngToLocal(l.lat, l.lng);
      return {
        ...l,
        x: local.x,
        z: local.z,
        playable: isWithinPlayableBounds(local.x, local.z),
        source: 'locality',
      };
    }),
    ...poiData.map(([name, x, y]) => {
      const z = -y;
      return {
        name,
        subtitle: 'OSM Landmark • Bodakdev',
        x,
        z,
        ...localToLatLng(x, z),
        playable: isWithinPlayableBounds(x, z),
        source: 'osm',
      };
    }),
  ];

  // Build adjacency list from drivable road nodes (respecting oneway & bridge/tunnel layer)
  const adj = new Map();
  const adjUndirected = new Map();
  const nodeCoords = new Map();

  for (const p of paths) {
    const layer = p.layer || 0;
    for (let i = 0; i < p.q.length; i++) {
      const v = p.q[i];
      const key = `${v.x},${v.y},${layer}`;
      if (!nodeCoords.has(key)) {
        nodeCoords.set(key, { x: v.x, z: v.y, layer });
        adj.set(key, []);
        adjUndirected.set(key, []);
      }
      if (i > 0) {
        const prev = p.q[i - 1];
        const prevKey = `${prev.x},${prev.y},${layer}`;
        const dist = Math.hypot(v.x - prev.x, v.y - prev.y);
        adj.get(prevKey).push({ key, dist, roadName: p.name || '' });
        if (!p.oneway) {
          adj.get(key).push({ key: prevKey, dist, roadName: p.name || '' });
        }
        adjUndirected.get(prevKey).push({ key, dist, roadName: p.name || '' });
        adjUndirected.get(key).push({ key: prevKey, dist, roadName: p.name || '' });
      }
      // Connect bridge/tunnel ramp endpoints (first & last vertex) to ground layer 0
      if (layer !== 0 && (i === 0 || i === p.q.length - 1)) {
        const groundKey = `${v.x},${v.y},0`;
        if (!nodeCoords.has(groundKey)) {
          nodeCoords.set(groundKey, { x: v.x, z: v.y, layer: 0 });
          adj.set(groundKey, []);
          adjUndirected.set(groundKey, []);
        }
        adj.get(key).push({ key: groundKey, dist: 1 });
        adj.get(groundKey).push({ key, dist: 1 });
        adjUndirected.get(key).push({ key: groundKey, dist: 1 });
        adjUndirected.get(groundKey).push({ key, dist: 1 });
      }
    }
  }

  function findNearestNodeKey(x, z, y = 0) {
    const preferElevated = y > 2.2;
    let bestKey = null;
    let bestDistSq = Infinity;
    let fallbackKey = null;
    let fallbackDistSq = Infinity;
    for (const [key, pt] of nodeCoords.entries()) {
      const dSq = (pt.x - x) ** 2 + (pt.z - z) ** 2;
      if (dSq < fallbackDistSq) {
        fallbackDistSq = dSq;
        fallbackKey = key;
      }
      const isElevated = (pt.layer || 0) > 0;
      if (isElevated === preferElevated && dSq < bestDistSq) {
        bestDistSq = dSq;
        bestKey = key;
      }
    }
    return bestKey && bestDistSq <= 90 * 90 ? bestKey : fallbackKey;
  }

  function runDijkstra(startKey, endKey, graph) {
    const dist = new Map([[startKey, 0]]);
    const prev = new Map();
    const visited = new Set();
    const queue = [{ key: startKey, d: 0 }];

    while (queue.length > 0) {
      let minIdx = 0;
      for (let i = 1; i < queue.length; i++) {
        if (queue[i].d < queue[minIdx].d) minIdx = i;
      }
      const cur = queue.splice(minIdx, 1)[0];
      if (visited.has(cur.key)) continue;
      visited.add(cur.key);
      if (cur.key === endKey) break;

      const neighbors = graph.get(cur.key) || [];
      for (const nb of neighbors) {
        if (visited.has(nb.key)) continue;
        const alt = cur.d + nb.dist;
        if (alt < (dist.get(nb.key) ?? Infinity)) {
          dist.set(nb.key, alt);
          prev.set(nb.key, cur.key);
          queue.push({ key: nb.key, d: alt });
        }
      }
    }

    const pathPoints = [];
    let curr = endKey;
    while (curr) {
      const pt = nodeCoords.get(curr);
      if (pt) {
        const vec = new THREE.Vector3(pt.x, 0.32, pt.z);
        // Find road name from prev edge if available
        const parentKey = prev.get(curr);
        let rName = '';
        if (parentKey) {
          const edge = (graph.get(parentKey) || []).find((e) => e.key === curr);
          if (edge?.roadName) rName = edge.roadName;
        }
        vec.userData = { roadName: rName };
        pathPoints.push(vec);
      }
      curr = prev.get(curr);
    }
    pathPoints.reverse();
    return pathPoints;
  }

  function shortestPath(startPos, endPos) {
    const startKey = findNearestNodeKey(startPos.x, startPos.z, startPos.y || 0);
    const endKey = findNearestNodeKey(endPos.x, endPos.z, endPos.y || 0);
    if (!startKey || !endKey) return [];
    const strict = runDijkstra(startKey, endKey, adj);
    if (strict.length >= 2) return strict;
    return runDijkstra(startKey, endKey, adjUndirected);
  }

  // Visual 3D glowing GTA-style purple GPS road ribbon & floating direction arrows
  const ribbonGlowMat = new THREE.MeshBasicMaterial({
    color: 0x7e22ce,
    transparent: true,
    opacity: 0.36,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const ribbonMat = new THREE.MeshBasicMaterial({
    color: 0xd946ef,
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  let routeRibbon = null;
  let routeGlowRibbon = null;
  let lastTrimIdx = -1;
  const worldArrows = createWorldDirectionArrows(scene, flyover);

  function buildRibbonMesh(pts, halfW, yOffset, mat) {
    const pos = [];
    const idx = [];
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const a = pts[Math.max(0, i - 1)];
      const b = pts[Math.min(pts.length - 1, i + 1)];
      const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      const nx = -(b.z - a.z) / len;
      const nz = (b.x - a.x) / len;
      const y = ((flyover?.surfaceAt?.(p.x, p.z)) || 0) + yOffset;
      pos.push(p.x + nx * halfW, y, p.z + nz * halfW);
      pos.push(p.x - nx * halfW, y, p.z - nz * halfW);
      if (i < pts.length - 1) {
        const k = i * 2;
        idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    return new THREE.Mesh(geo, mat);
  }

  function buildRouteRibbon(pts) {
    if (routeRibbon) {
      scene.remove(routeRibbon);
      routeRibbon.geometry.dispose();
      routeRibbon = null;
    }
    if (routeGlowRibbon) {
      scene.remove(routeGlowRibbon);
      routeGlowRibbon.geometry.dispose();
      routeGlowRibbon = null;
    }
    if (!pts || pts.length < 2) return;
    routeGlowRibbon = buildRibbonMesh(pts, 2.05, 0.21, ribbonGlowMat);
    routeRibbon = buildRibbonMesh(pts, 1.15, 0.25, ribbonMat);
    scene.add(routeGlowRibbon, routeRibbon);
  }
  const beaconGroup = new THREE.Group();
  const beaconRing = new THREE.Mesh(
    new THREE.RingGeometry(2.5, 4.2, 24),
    new THREE.MeshBasicMaterial({ color: 0xe879f9, side: THREE.DoubleSide })
  );
  beaconRing.rotation.x = -Math.PI / 2;
  beaconRing.position.y = 0.25;
  const beaconPillar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.45, 0.45, 36, 12),
    new THREE.MeshBasicMaterial({ color: 0xa855f7, transparent: true, opacity: 0.48 })
  );
  beaconPillar.position.y = 18;
  beaconGroup.add(beaconRing, beaconPillar);
  beaconGroup.visible = false;
  scene.add(beaconGroup);

  let activeDestination = null;
  let activePoints = [];

  function setRoute(startPos, destPlace) {
    clearRoute();
    if (!isWithinPlayableBounds(destPlace.x, destPlace.z)) {
      return {
        playable: false,
        destination: destPlace,
        distanceMeters: 0,
        etaMinutes: 0,
        latLngPoints: [],
        reason: `${destPlace.name} is outside the current playable Bodakdev–SG Highway OSM road network.`,
      };
    }

    activeDestination = destPlace;
    activePoints = shortestPath(startPos, destPlace);
    if (activePoints.length < 2) {
      return {
        playable: false,
        destination: destPlace,
        distanceMeters: 0,
        etaMinutes: 0,
        latLngPoints: [],
        reason: 'No connected OSM road path found between start and destination.',
      };
    }

    lastTrimIdx = 0;
    buildRouteRibbon(activePoints);
    worldArrows.update(activePoints, 0, 0);

    const endPt = activePoints[activePoints.length - 1];
    beaconGroup.position.set(endPt.x, 0, endPt.z);
    beaconGroup.visible = true;

    const distanceMeters = computeTotalLength(activePoints);
    const latLngPoints = activePoints.map((pt) => {
      const ll = localToLatLng(pt.x, pt.z);
      return { lat: ll.lat, lng: ll.lng };
    });

    return {
      playable: true,
      destination: destPlace,
      distanceMeters: Math.round(distanceMeters),
      etaMinutes: Math.max(1, Math.round(distanceMeters / 500)),
      latLngPoints,
    };
  }

  function recalculate(startPos) {
    if (!activeDestination) {
      return { ok: false, playable: false, reason: 'No active destination.' };
    }
    const nextPoints = shortestPath(startPos, activeDestination);
    if (!nextPoints || nextPoints.length < 2) {
      // Retain last valid route if recalculation fails
      return {
        ok: false,
        playable: false,
        reason: 'Unable to recalculate route from current position; retaining previous route.',
      };
    }
    activePoints = nextPoints;
    lastTrimIdx = 0;
    buildRouteRibbon(activePoints);
    worldArrows.update(activePoints, 0, performance.now() * 0.001);
    const distanceMeters = computeTotalLength(activePoints);
    const latLngPoints = activePoints.map((pt) => {
      const ll = localToLatLng(pt.x, pt.z);
      return { lat: ll.lat, lng: ll.lng };
    });
    return {
      ok: true,
      playable: true,
      destination: activeDestination,
      distanceMeters: Math.round(distanceMeters),
      etaMinutes: Math.max(1, Math.round(distanceMeters / 500)),
      latLngPoints,
    };
  }

  function clearRoute() {
    if (routeRibbon) {
      scene.remove(routeRibbon);
      routeRibbon.geometry.dispose();
      routeRibbon = null;
    }
    if (routeGlowRibbon) {
      scene.remove(routeGlowRibbon);
      routeGlowRibbon.geometry.dispose();
      routeGlowRibbon = null;
    }
    lastTrimIdx = -1;
    worldArrows.update([], 0, 0);
    beaconGroup.visible = false;
    activeDestination = null;
    activePoints = [];
  }

  function computeTotalLength(pts) {
    let total = 0;
    for (let i = 1; i < pts.length; i++) {
      total += pts[i - 1].distanceTo(pts[i]);
    }
    return total;
  }

  function pointToSegmentDistSq(px, pz, ax, az, bx, bz) {
    const dx = bx - ax;
    const dz = bz - az;
    const lenSq = dx * dx + dz * dz;
    if (lenSq < 0.0001) return (px - ax) ** 2 + (pz - az) ** 2;
    const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / lenSq));
    const cx = ax + t * dx;
    const cz = az + t * dz;
    return (px - cx) ** 2 + (pz - cz) ** 2;
  }

  function getProgress(playerPos, playerAngle = 0) {
    if (!activeDestination) return null;
    const endPt = beaconGroup.position;
    const dist = Math.hypot(endPt.x - playerPos.x, endPt.z - playerPos.z);

    // Find closest segment on active route for accurate off-route & turn tracking
    let closestIdx = 0;
    let closestDistSq = Infinity;
    for (let i = 0; i < activePoints.length - 1; i++) {
      const a = activePoints[i];
      const b = activePoints[i + 1];
      const dSq = pointToSegmentDistSq(playerPos.x, playerPos.z, a.x, a.z, b.x, b.z);
      if (dSq < closestDistSq) {
        closestDistSq = dSq;
        closestIdx = i;
      }
    }

    const arrivalRadius = activeDestination.arrivalRadius || 24;
    const arrived = dist <= arrivalRadius;
    const offRoute = !arrived && closestDistSq > 55 * 55;
    let nextTurn = arrived ? 'You have arrived' : 'Continue Straight';
    let distToTurn = Math.round(dist);
    const currentRoad =
      activePoints[closestIdx + 1]?.userData?.roadName ??
      activePoints[closestIdx]?.userData?.roadName ??
      '';
    let nextRoad = '';

    if (!arrived && closestIdx + 2 < activePoints.length) {
      const p0 = activePoints[closestIdx];
      const p1 = activePoints[closestIdx + 1];
      const p2 = activePoints[closestIdx + 2];
      distToTurn = Math.round(Math.hypot(p1.x - playerPos.x, p1.z - playerPos.z));
      nextRoad = p2.userData?.roadName || '';
      const a1 = Math.atan2(p1.x - p0.x, p1.z - p0.z);
      const a2 = Math.atan2(p2.x - p1.x, p2.z - p1.z);
      let diff = a2 - a1;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      const onto = nextRoad ? ` onto ${nextRoad}` : '';
      if (Math.abs(diff) > 2.45) nextTurn = `Make a U-turn${onto}`;
      else if (diff > 0.38) nextTurn = `Turn LEFT${onto}`;
      else if (diff < -0.38) nextTurn = `Turn RIGHT${onto}`;
      else if (diff > 0.18) nextTurn = `Keep LEFT${onto}`;
      else if (diff < -0.18) nextTurn = `Keep RIGHT${onto}`;
    }

    // Trim completed route segments behind the player & update 3D arrows
    if (closestIdx > lastTrimIdx && closestIdx < activePoints.length - 1) {
      lastTrimIdx = closestIdx;
      buildRouteRibbon(activePoints.slice(closestIdx));
    }
    worldArrows.update(activePoints, closestIdx, performance.now() * 0.001);

    return {
      name: activeDestination.name,
      distanceMeters: Math.round(dist),
      etaMinutes: Math.max(1, Math.round(dist / 500)),
      arrived,
      nextTurn,
      currentRoad,
      distToTurn,
      offRoute,
      closestIdx,
      activePoints,
      destPos: endPt,
    };
  }

  const RECENT_KEY = 'va_recent_dests';
  function loadRecent() {
    try {
      const raw = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
      return Array.isArray(raw) ? raw : [];
    } catch {
      return [];
    }
  }
  function saveRecent(place) {
    if (!place || !place.name) return;
    try {
      const prev = loadRecent().filter((r) => r.name !== place.name);
      const next = [
        {
          name: place.name,
          subtitle: place.subtitle || 'Recent Destination',
          x: place.x,
          z: place.z,
          lat: place.lat,
          lng: place.lng,
          playable: place.playable !== false,
          source: 'recent',
        },
        ...prev,
      ].slice(0, 6);
      localStorage.setItem(RECENT_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage errors
    }
  }

  function registerPlaces(extraPlaces = []) {
    for (const p of extraPlaces) {
      if (!p || !p.name) continue;
      if (places.some((e) => e.name.toLowerCase() === p.name.toLowerCase())) continue;
      places.push(p);
    }
  }

  function searchLocal(query) {
    const q = (query || '').trim().toLowerCase();
    if (!q) {
      const recent = loadRecent();
      const rest = places.filter((p) => !recent.some((r) => r.name === p.name));
      return [...recent, ...rest].slice(0, 18);
    }
    return places
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          (p.subtitle && p.subtitle.toLowerCase().includes(q)) ||
          (p.category && p.category.toLowerCase().includes(q))
      )
      .slice(0, 18);
  }

  return {
    places,
    registerPlaces,
    recordRecent: saveRecent,
    getRecent: loadRecent,
    clearRecent: () => {
      try {
        localStorage.removeItem(RECENT_KEY);
      } catch {
        // Ignore storage errors
      }
    },
    searchLocal,
    setRoute,
    recalculate,
    clearRoute,
    getProgress,
    getActiveDestination: () => activeDestination,
  };
}
