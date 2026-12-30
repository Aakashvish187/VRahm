import * as THREE from 'three';
import { loadGlbOnce, normalizeVehicleClone } from './vehicleModelLoader.js';

const matCache = new Map();
const geoCache = new Map();

// Shared traffic headlight & taillight materials controlled by TimeOfDay
const trafficHeadlightMat = new THREE.MeshStandardMaterial({
  color: 0xfff8e2,
  emissive: 0xffe8a3,
  emissiveIntensity: 0.25,
  roughness: 0.2,
});
const trafficTaillightMat = new THREE.MeshStandardMaterial({
  color: 0x99111a,
  emissive: 0xff2222,
  emissiveIntensity: 0.2,
  roughness: 0.3,
});
const emergencyRedMat = new THREE.MeshBasicMaterial({ color: 0xff2b2b });
const emergencyBlueMat = new THREE.MeshBasicMaterial({ color: 0x2b7bff });
const emergencyOffMat = new THREE.MeshBasicMaterial({ color: 0x22262b });

export function setTrafficNightLights(isNight) {
  trafficHeadlightMat.emissiveIntensity = isNight ? 2.2 : 0.25;
  trafficTaillightMat.emissiveIntensity = isNight ? 1.8 : 0.2;
}

function getMat(color, opts = {}) {
  const key = `${color}_${opts.roughness ?? 0.55}_${opts.metalness ?? 0.2}`;
  if (!matCache.has(key)) {
    matCache.set(
      key,
      new THREE.MeshStandardMaterial({
        color,
        roughness: opts.roughness ?? 0.55,
        metalness: opts.metalness ?? 0.2,
      })
    );
  }
  return matCache.get(key);
}

function getBoxGeo(w, h, d) {
  const key = `b_${w}_${h}_${d}`;
  if (!geoCache.has(key)) geoCache.set(key, new THREE.BoxGeometry(w, h, d));
  return geoCache.get(key);
}

function getWheelGeo(r, w) {
  const key = `w_${r}_${w}`;
  if (!geoCache.has(key)) {
    const g = new THREE.CylinderGeometry(r, r, w, 12);
    g.rotateZ(Math.PI / 2);
    geoCache.set(key, g);
  }
  return geoCache.get(key);
}

function addBox(group, w, h, d, color, x, y, z, opts) {
  const mesh = new THREE.Mesh(getBoxGeo(w, h, d), getMat(color, opts));
  mesh.position.set(x, y, z);
  mesh.castShadow = false;
  group.add(mesh);
  return mesh;
}

function addWheel(group, r, w, x, y, z) {
  const mesh = new THREE.Mesh(getWheelGeo(r, w), getMat(0x16181b, { roughness: 0.85, metalness: 0.05 }));
  mesh.position.set(x, y, z);
  group.add(mesh);
}

function addTyre(group, r, x, y, z) {
  const key = `t_${r}`;
  if (!geoCache.has(key)) {
    const geo = new THREE.TorusGeometry(r - 0.06, 0.06, 6, 14);
    geo.rotateY(Math.PI / 2);
    geoCache.set(key, geo);
  }
  const tyre = new THREE.Mesh(geoCache.get(key), getMat(0x141517, { roughness: 0.9, metalness: 0 }));
  tyre.position.set(x, y, z);
  group.add(tyre);
  addWheel(group, r * 0.42, 0.09, x, y, z);
}

function addHelmet(group, color, x, y, z) {
  if (!geoCache.has('head')) geoCache.set('head', new THREE.SphereGeometry(0.17, 10, 8));
  const head = new THREE.Mesh(geoCache.get('head'), getMat(color, { roughness: 0.35 }));
  head.position.set(x, y, z);
  group.add(head);
}

function addLights(group, halfW, frontZ, rearZ, y = 0.55) {
  for (const sx of [-halfW, halfW]) {
    const hl = new THREE.Mesh(getBoxGeo(0.22, 0.12, 0.08), trafficHeadlightMat);
    hl.position.set(sx, y, frontZ);
    const tl = new THREE.Mesh(getBoxGeo(0.22, 0.12, 0.08), trafficTaillightMat);
    tl.position.set(sx, y, rearZ);
    group.add(hl, tl);
  }
}

export const TRAFFIC_TYPES = {
  hatchback: {
    length: 3.8, width: 1.7, maxSpeed: 13.5, accel: 4.5, decel: 9.0,
    canOvertake: true, laneBias: 0.25, colors: [0xd9dfe6, 0x3b6998, 0xb83b3b, 0x6f7780],
  },
  sedan: {
    length: 4.4, width: 1.76, maxSpeed: 15.0, accel: 4.8, decel: 9.5,
    canOvertake: true, laneBias: 0.22, colors: [0xe8ecf0, 0x2c3844, 0x8e99a4],
  },
  suv: {
    length: 4.5, width: 1.88, maxSpeed: 14.5, accel: 4.2, decel: 8.5,
    canOvertake: true, laneBias: 0.2, colors: [0x222629, 0xf2f0ea, 0x4b5848],
  },
  motorcycle: {
    length: 1.95, width: 0.7, maxSpeed: 14.0, accel: 6.0, decel: 10.5,
    canOvertake: true, laneBias: 0.36, colors: [0x1c1e22, 0x9b2226, 0x1d4e89],
  },
  scooter: {
    length: 1.8, width: 0.68, maxSpeed: 11.5, accel: 4.8, decel: 9.5,
    canOvertake: true, laneBias: 0.38, colors: [0xe5e5e5, 0x3b6e8c, 0x6e473b],
  },
  auto: {
    length: 2.6, width: 1.38, maxSpeed: 10.0, accel: 3.6, decel: 8.0,
    canOvertake: true, laneBias: 0.34, colors: [0x246a35],
  },
  bus: {
    length: 9.2, width: 2.45, maxSpeed: 9.5, accel: 2.2, decel: 6.0,
    canOvertake: false, laneBias: 0.24, colors: [0xc0392b, 0x1d5b9b],
  },
  truck: {
    length: 7.4, width: 2.35, maxSpeed: 9.0, accel: 2.0, decel: 5.5,
    canOvertake: false, laneBias: 0.24, colors: [0xd48c2a, 0x3c5a75],
  },
  van: {
    length: 4.6, width: 1.82, maxSpeed: 12.0, accel: 3.4, decel: 7.8,
    canOvertake: false, laneBias: 0.26, colors: [0xf4f2ec, 0xd99b26],
  },
  police: {
    length: 4.4, width: 1.85, maxSpeed: 16.5, accel: 5.5, decel: 10.5,
    canOvertake: true, laneBias: 0.2, isEmergency: true, colors: [0xf4f6f8],
  },
  ambulance: {
    length: 4.8, width: 1.9, maxSpeed: 16.0, accel: 5.0, decel: 9.5,
    canOvertake: true, laneBias: 0.2, isEmergency: true, colors: [0xf7f8fa],
  },
  // 11 Real GLB Indian & Performance Traffic Cars (gameplay-tuned cruising speeds)
  scorpio_n: {
    length: 4.66, width: 1.92, minCruise: 12.5, maxSpeed: 18.0, accel: 4.1, decel: 8.4,
    turnRate: 4.2, cornerSpeedFactor: 0.78, followingGap: 4.0, wheelRadius: 0.39, mass: 2050,
    canOvertake: true, laneBias: 0.2, colors: [0x1c1f24, 0xf2f2ee],
    glbUrl: '/models/vehicles/traffic/SUVs/2022_mahindra_scorpio-n.glb',
    category: 'suv', audioProfile: 'suv', heavyOnMobile: true,
  },
  fortuner: {
    length: 4.7, width: 1.84, minCruise: 12.5, maxSpeed: 18.0, accel: 4.0, decel: 8.4,
    turnRate: 4.0, cornerSpeedFactor: 0.76, followingGap: 4.2, wheelRadius: 0.39, mass: 2110,
    canOvertake: true, laneBias: 0.2, colors: [0xf4f4f2, 0x222629],
    glbUrl: '/models/vehicles/traffic/SUVs/2015_toyota_fortuner.glb',
    category: 'suv', audioProfile: 'suv',
  },
  tata_safari: {
    length: 4.66, width: 1.89, minCruise: 11.1, maxSpeed: 16.7, accel: 3.7, decel: 8.0,
    turnRate: 3.8, cornerSpeedFactor: 0.74, followingGap: 4.2, wheelRadius: 0.38, mass: 2180,
    canOvertake: true, laneBias: 0.22, colors: [0x2c4257, 0xe8ecef],
    glbUrl: '/models/vehicles/traffic/SUVs/2021_tata_safari.glb',
    category: 'suv', audioProfile: 'suv', heavyOnMobile: true,
  },
  ford_endeavour: {
    length: 4.89, width: 1.86, minCruise: 11.1, maxSpeed: 16.7, accel: 3.6, decel: 7.9,
    turnRate: 3.6, cornerSpeedFactor: 0.72, followingGap: 4.5, wheelRadius: 0.4, mass: 2350,
    canOvertake: true, laneBias: 0.21, colors: [0x3b4046, 0xf2f0ea],
    glbUrl: '/models/vehicles/traffic/SUVs/2018_ford_everestendeavour.glb',
    category: 'suv', audioProfile: 'suv',
  },
  maruti_800: {
    length: 3.34, width: 1.44, minCruise: 7.0, maxSpeed: 11.1, accel: 3.3, decel: 8.2,
    turnRate: 5.5, cornerSpeedFactor: 0.85, followingGap: 2.8, wheelRadius: 0.27, mass: 665,
    canOvertake: false, laneBias: 0.3, colors: [0xf4f2ec, 0x9b2226],
    glbUrl: '/models/vehicles/traffic/classic/maruti_800_ac.glb',
    category: 'small_car', audioProfile: 'small_car',
  },
  pontiac_gto: {
    length: 5.24, width: 1.88, minCruise: 9.7, maxSpeed: 18.0, accel: 5.0, decel: 8.8,
    turnRate: 4.2, cornerSpeedFactor: 0.8, followingGap: 4.0, wheelRadius: 0.34, mass: 1680,
    canOvertake: true, laneBias: 0.2, colors: [0x8b2635, 0x2c3e50],
    glbUrl: '/models/vehicles/traffic/classic/1965_pontiac_gto.glb',
    category: 'classic', audioProfile: 'classic',
  },
  skyline_r34: {
    length: 4.6, width: 1.79, minCruise: 12.5, maxSpeed: 20.8, accel: 6.2, decel: 10.6,
    turnRate: 5.8, cornerSpeedFactor: 0.9, followingGap: 3.8, wheelRadius: 0.33, mass: 1540,
    canOvertake: true, laneBias: 0.18, colors: [0x1e40af, 0xe2e8f0],
    glbUrl: '/models/vehicles/traffic/sports/1999_nissan_skyline_gt-r34_c-_west_srs_edition.glb',
    category: 'sports', audioProfile: 'sports',
  },
  skyline_v38: {
    length: 4.7, width: 1.86, minCruise: 12.5, maxSpeed: 20.8, accel: 6.4, decel: 10.8,
    turnRate: 5.9, cornerSpeedFactor: 0.92, followingGap: 3.8, wheelRadius: 0.34, mass: 1590,
    canOvertake: true, laneBias: 0.18, colors: [0xd8dde4, 0x1c222b],
    glbUrl: '/models/vehicles/traffic/sports/2027_nissan_skyline_v38.glb',
    category: 'sports', audioProfile: 'sports',
  },
  shelby_patrol: {
    length: 4.78, width: 1.88, minCruise: 11.1, maxSpeed: 18.0, accel: 5.6, decel: 10.4,
    turnRate: 5.2, cornerSpeedFactor: 0.86, followingGap: 4.2, wheelRadius: 0.34, mass: 1745,
    canOvertake: true, laneBias: 0.19, isEmergency: true, colors: [0xf4f6f8],
    glbUrl: '/models/vehicles/traffic/emergency/2013_ford_shelby_gt500_-_patrol.glb',
    category: 'emergency', audioProfile: 'sports',
  },
  luxury_bus: {
    length: 11.2, width: 2.55, minCruise: 7.0, maxSpeed: 12.5, accel: 1.9, decel: 5.4,
    turnRate: 2.4, cornerSpeedFactor: 0.58, followingGap: 6.5, wheelRadius: 0.5, mass: 12500,
    canOvertake: false, laneBias: 0.25, colors: [0xf4f4f2],
    glbUrl: '/models/vehicles/traffic/buses/ena_luxury_coach__3d_bus_game_asset.glb',
    category: 'bus', audioProfile: 'bus', heavyOnMobile: true,
  },
  chennai_auto: {
    length: 2.65, width: 1.35, minCruise: 4.2, maxSpeed: 8.3, accel: 3.1, decel: 7.6,
    turnRate: 6.4, cornerSpeedFactor: 0.72, followingGap: 2.2, wheelRadius: 0.24, mass: 410,
    canOvertake: false, laneBias: 0.35, colors: [0xf2c21a],
    glbUrl: '/models/vehicles/traffic/auto-rickshaws/chennai_auto.glb',
    category: 'auto', audioProfile: 'auto',
  },
};

const customGlbCounts = new Map();

export function createTrafficVehicleMesh(type, variantIdx = 0) {
  const spec = TRAFFIC_TYPES[type] || TRAFFIC_TYPES.hatchback;
  const color = spec.colors[variantIdx % spec.colors.length];
  const g = new THREE.Group();
  const baseShape =
    spec.category === 'bus' ? 'bus'
      : spec.category === 'auto' ? 'auto'
        : spec.category === 'emergency' ? 'police'
          : spec.category === 'suv' ? 'suv'
            : spec.category === 'small_car' ? 'hatchback'
              : spec.category === 'sports' || spec.category === 'classic' ? 'sedan'
                : type;

  if (baseShape === 'hatchback' || baseShape === 'sedan' || baseShape === 'suv' || baseShape === 'police') {
    const isSedan = baseShape === 'sedan';
    const isSuv = baseShape === 'suv' || baseShape === 'police';
    const bodyLen = isSedan ? 4.3 : isSuv ? 4.4 : 3.7;
    const h = isSuv ? 0.62 : 0.5;
    addBox(g, 1.68, h, bodyLen, color, 0, 0.5, 0);
    addBox(g, 1.44, 0.46, isSuv ? 2.4 : 1.95, 0x22303c, 0, isSuv ? 1.06 : 0.96, -0.2);
    addBox(g, 1.46, 0.08, isSuv ? 2.2 : 1.55, color, 0, isSuv ? 1.32 : 1.22, -0.24);
    for (const sx of [-0.76, 0.76]) {
      addWheel(g, 0.3, 0.2, sx, 0.3, bodyLen * 0.31);
      addWheel(g, 0.3, 0.2, sx, 0.3, -bodyLen * 0.31);
    }
    addLights(g, 0.62, bodyLen / 2 + 0.02, -bodyLen / 2 - 0.02, 0.56);
    if (baseShape === 'police') {
      addBox(g, 1.7, 0.16, bodyLen + 0.02, 0x184899, 0, 0.55, 0);
      const rBar = new THREE.Mesh(getBoxGeo(0.42, 0.14, 0.24), emergencyRedMat);
      rBar.position.set(0.26, 1.44, -0.2);
      const bBar = new THREE.Mesh(getBoxGeo(0.42, 0.14, 0.24), emergencyBlueMat);
      bBar.position.set(-0.26, 1.44, -0.2);
      g.add(rBar, bBar);
      g.userData.emergencyBars = [rBar, bBar];
    }
  } else if (baseShape === 'motorcycle' || baseShape === 'scooter') {
    const scoot = baseShape === 'scooter';
    const r = scoot ? 0.24 : 0.31;
    addTyre(g, r, 0, r, 0.64);
    addTyre(g, r, 0, r, -0.64);
    addBox(g, scoot ? 0.38 : 0.24, scoot ? 0.34 : 0.26, 0.85, color, 0, 0.55, -0.18); // body
    addBox(g, 0.26, 0.09, 0.66, 0x111214, 0, 0.78, -0.28); // seat
    addBox(g, scoot ? 0.4 : 0.22, scoot ? 0.62 : 0.3, 0.16, color, 0, scoot ? 0.66 : 0.76, 0.4);
    addBox(g, 0.07, 0.62, 0.07, 0x9aa0a6, 0, 0.62, 0.55).rotation.x = -0.35; // fork
    addBox(g, 0.66, 0.05, 0.05, 0x25282c, 0, 1.0, 0.43); // handlebar
    const shirts = [0x2a4d7a, 0xc0392b, 0x2f7d55, 0xe0a030, 0xf1f1ee];
    const riders = variantIdx % 3 === 0 ? [-0.1, -0.48] : [-0.2]; // some carry a pillion
    riders.forEach((z, i) => {
      const shirt = shirts[(variantIdx + i * 2) % shirts.length];
      addBox(g, 0.4, 0.56, 0.26, shirt, 0, 1.14, z).rotation.x = 0.16;
      for (const sx of [-0.16, 0.16]) {
        addBox(g, 0.13, 0.14, 0.46, 0x2b3240, sx, 0.84, z + 0.2); // thigh
        addBox(g, 0.12, 0.44, 0.13, 0x2b3240, sx, 0.6, z + 0.4); // shin
        addBox(g, 0.09, 0.09, 0.5, shirt, sx * 1.7, 1.17, z + 0.24); // arm
      }
      addHelmet(g, i ? 0xeeeeee : 0x1c1e22, 0, 1.6, z + 0.06);
    });
    addLights(g, 0, 0.74, -0.74, 0.72);
  } else if (baseShape === 'auto') {
    // Ahmedabad CNG rickshaw: green body, yellow hood, open sides
    addBox(g, 1.32, 0.5, 1.5, color, 0, 0.6, -0.45); // rear tub
    addBox(g, 0.62, 0.5, 0.75, color, 0, 0.62, 0.7); // nose
    addBox(g, 1.36, 0.12, 2.2, 0xf2c21a, 0, 1.82, -0.1); // hood
    addBox(g, 1.34, 0.8, 0.12, 0xf2c21a, 0, 1.36, -1.16); // back panel
    addBox(g, 0.7, 0.2, 0.04, 0x1c2529, 0, 1.5, -1.23); // rear window
    for (const sx of [-0.63, 0.63]) {
      addBox(g, 0.06, 0.95, 0.06, 0x1b1e22, sx * 0.62, 1.32, 0.92);
      addBox(g, 0.06, 0.95, 0.06, 0x1b1e22, sx, 1.32, 0.1);
    }
    addBox(g, 0.8, 0.5, 0.03, 0x8fb4c9, 0, 1.4, 0.94); // windshield
    addBox(g, 0.42, 0.55, 0.26, 0xb9a47a, 0, 1.12, 0.3); // driver in khaki
    addHelmet(g, 0x6b4a35, 0, 1.54, 0.32);
    addBox(g, 1.16, 0.18, 0.5, 0x2a1d16, 0, 0.92, -0.7); // passenger seat
    addTyre(g, 0.24, 0, 0.24, 0.98);
    addTyre(g, 0.24, -0.66, 0.24, -0.8);
    addTyre(g, 0.24, 0.66, 0.24, -0.8);
    addLights(g, 0.2, 1.09, -1.23, 0.68);
  } else if (baseShape === 'bus') {
    addBox(g, 2.42, 2.35, 9.1, color, 0, 1.55, 0);
    addBox(g, 2.45, 0.68, 8.2, 0x243442, 0, 1.95, 0.1);
    addBox(g, 2.44, 0.25, 9.12, 0xf4f1e8, 0, 2.75, 0);
    for (const sx of [-1.15, 1.15]) {
      addWheel(g, 0.45, 0.28, sx, 0.45, 2.9);
      addWheel(g, 0.45, 0.28, sx, 0.45, -3.0);
    }
    addLights(g, 0.92, 4.56, -4.56, 0.8);
  } else if (baseShape === 'truck') {
    addBox(g, 2.25, 1.65, 2.1, color, 0, 1.25, 2.45);
    addBox(g, 2.05, 0.65, 0.15, 0x243442, 0, 1.62, 3.48);
    addBox(g, 2.34, 2.1, 4.9, 0x8d6e4c, 0, 1.55, -1.15);
    for (const sx of [-1.1, 1.1]) {
      addWheel(g, 0.44, 0.28, sx, 0.44, 2.5);
      addWheel(g, 0.44, 0.28, sx, 0.44, 0.2);
      addWheel(g, 0.44, 0.28, sx, 0.44, -2.4);
    }
    addLights(g, 0.85, 3.52, -3.62, 0.78);
  } else if (baseShape === 'van' || baseShape === 'ambulance') {
    addBox(g, 1.78, 1.48, 4.4, color, 0, 1.04, 0);
    addBox(g, 1.65, 0.54, 1.1, 0x263440, 0, 1.38, 1.55);
    for (const sx of [-0.84, 0.84]) {
      addWheel(g, 0.32, 0.22, sx, 0.32, 1.45);
      addWheel(g, 0.32, 0.22, sx, 0.32, -1.45);
    }
    addLights(g, 0.66, 2.22, -2.22, 0.62);
    if (type === 'ambulance') {
      addBox(g, 1.82, 0.16, 4.42, 0xd9383a, 0, 0.9, 0);
      const rBar = new THREE.Mesh(getBoxGeo(0.42, 0.14, 0.24), emergencyRedMat);
      rBar.position.set(0.28, 1.86, 1.2);
      const bBar = new THREE.Mesh(getBoxGeo(0.42, 0.14, 0.24), emergencyBlueMat);
      bBar.position.set(-0.28, 1.86, 1.2);
      g.add(rBar, bBar);
      g.userData.emergencyBars = [rBar, bBar];
    }
  }

  const isMobile =
    typeof window !== 'undefined' &&
    (Math.min(window.innerWidth, window.innerHeight) < 600 ||
      /iPhone|iPad|iPod|Android/i.test(navigator.userAgent || ''));
  const maxClones = isMobile ? 3 : 8;
  // On mobile only auto-download the ultra-light GLBs (<= 7 MB) so phones stay instant & lag-free
  const LIGHT_ON_MOBILE = new Set(['chennai_auto', 'skyline_v38', 'pontiac_gto']);

  if (
    spec.glbUrl &&
    typeof window !== 'undefined' &&
    (!isMobile || LIGHT_ON_MOBILE.has(type))
  ) {
    const used = customGlbCounts.get(type) || 0;
    if (used < maxClones) {
      customGlbCounts.set(type, used + 1);
      loadGlbOnce(spec.glbUrl)
        .then((scene) => {
          // Slightly generous real-world visual scale on cars/SUVs/police so they read clearly on wide roads
          const scaleLen = spec.category === 'bus' ? spec.length : spec.length * 1.12;
          const clone = normalizeVehicleClone(scene, scaleLen, false);
          const wheelNodes = [];
          clone.traverse((o) => {
            if (o.isMesh) o.castShadow = false;
            if (/^(wheel_|WHEEL_|Wheel1A_)/i.test(o.name) && o.isObject3D && !o.isMesh) {
              wheelNodes.push(o);
            }
          });
          if (wheelNodes.length) g.userData.wheelNodes = wheelNodes;
          g.children.forEach((c) => (c.visible = false));
          g.add(clone);
        })
        .catch(() => {});
    }
  } else if (type === 'sedan' && typeof window !== 'undefined') {
    loadGlbOnce('/models/vehicles/traffic/honda_city_2017.glb')
      .then((scene) => {
        const clone = normalizeVehicleClone(scene, 4.35, false);
        clone.traverse((o) => {
          if (o.isMesh) o.castShadow = false;
        });
        g.children.forEach((c) => (c.visible = false));
        g.add(clone);
      })
      .catch(() => {});
  } else if ((type === 'hatchback' || type === 'suv' || type === 'van') && typeof window !== 'undefined') {
    const packNames = {
      hatchback: ['The Unicorn', 'The Pantheress'],
      suv: ['The Icebreaker', 'The Pacific'],
      van: ['The Hollow'],
    }[type];
    const targetLen = type === 'van' ? 4.5 : type === 'suv' ? 4.4 : 3.75;
    const pickName = packNames[variantIdx % packNames.length];
    loadGlbOnce('/models/vehicles/packs/ultimate_low-poly_car_pack_3.glb')
      .then((packScene) => {
        const sub = packScene.getObjectByName(pickName);
        if (!sub) return;
        const clone = normalizeVehicleClone(sub, targetLen, false);
        g.children.forEach((c) => (c.visible = false));
        g.add(clone);
      })
      .catch(() => {});
  }

  return g;
}

export function updateEmergencyLights(group, blink) {
  const bars = group?.userData?.emergencyBars;
  if (!bars) return;
  bars[0].material = blink ? emergencyRedMat : emergencyOffMat;
  bars[1].material = !blink ? emergencyBlueMat : emergencyOffMat;
}

export function createCowMesh() {
  const g = new THREE.Group();
  addBox(g, 0.78, 0.88, 1.75, 0xeeeae0, 0, 0.98, 0);
  addBox(g, 0.46, 0.46, 0.56, 0x8a6a50, 0, 1.46, 1.05);
  addBox(g, 0.56, 0.56, 1.35, 0x8a6a50, 0, 0.28, 0);
  return g;
}
