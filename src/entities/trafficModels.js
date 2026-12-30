import * as THREE from 'three';
import { loadGlbOnce, normalizeVehicleClone } from './vehicleModelLoader.js';
import { attachVehicleContactShadow } from './contactShadow.js';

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
const indicatorOnMat = new THREE.MeshBasicMaterial({ color: 0xffa818 });
const indicatorOffMat = new THREE.MeshBasicMaterial({ color: 0x5c3c08 });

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
  mesh.castShadow = true;
  group.add(mesh);
  return mesh;
}

function addWheel(group, r, w, x, y, z) {
  const mesh = new THREE.Mesh(getWheelGeo(r, w), getMat(0x16181b, { roughness: 0.85, metalness: 0.05 }));
  mesh.position.set(x, y, z);
  group.add(mesh);
  group.userData.wheels = group.userData.wheels || [];
  group.userData.wheels.push(mesh);
  group.userData.wheelPositions = group.userData.wheelPositions || [];
  group.userData.wheelPositions.push([x, z]);
  group.userData.wheelRadius = r;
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
  group.userData.wheels = group.userData.wheels || [];
  group.userData.wheels.push(tyre);
  group.userData.wheelPositions = group.userData.wheelPositions || [];
  group.userData.wheelPositions.push([x, z]);
  group.userData.wheelRadius = r;
  addWheel(group, r * 0.42, 0.09, x, y, z);
}

function addHelmet(group, color, x, y, z) {
  if (!geoCache.has('head')) geoCache.set('head', new THREE.SphereGeometry(0.17, 10, 8));
  const head = new THREE.Mesh(geoCache.get('head'), getMat(color, { roughness: 0.35 }));
  head.position.set(x, y, z);
  group.add(head);
}

function addLights(group, halfW, frontZ, rearZ, y = 0.55) {
  const leftInds = [];
  const rightInds = [];
  for (const sx of [-halfW, halfW]) {
    const hl = new THREE.Mesh(getBoxGeo(0.22, 0.12, 0.08), trafficHeadlightMat);
    hl.position.set(sx, y, frontZ);
    const tl = new THREE.Mesh(getBoxGeo(0.22, 0.12, 0.08), trafficTaillightMat);
    tl.position.set(sx, y, rearZ);
    group.add(hl, tl);
    if (halfW > 0.15) {
      const fInd = new THREE.Mesh(getBoxGeo(0.11, 0.09, 0.08), indicatorOffMat);
      fInd.position.set(sx * 1.12, y - 0.04, frontZ);
      const rInd = new THREE.Mesh(getBoxGeo(0.11, 0.09, 0.08), indicatorOffMat);
      rInd.position.set(sx * 1.12, y - 0.04, rearZ);
      group.add(fInd, rInd);
      if (sx > 0) leftInds.push(fInd, rInd);
      else rightInds.push(fInd, rInd);
    }
  }
  group.userData.leftIndicators = leftInds;
  group.userData.rightIndicators = rightInds;
}

export const TRAFFIC_TYPES = {
  hatchback: {
    length: 3.8, width: 1.7, maxSpeed: 13.5, accel: 4.5, decel: 9.0, turnRate: 7.8,
    canOvertake: true, laneBias: 0.25, colors: [0xd9dfe6, 0x3b6998, 0xb83b3b, 0x6f7780],
  },
  sedan: {
    length: 4.4, width: 1.76, maxSpeed: 15.0, accel: 4.8, decel: 9.5, turnRate: 7.5,
    canOvertake: true, laneBias: 0.22, colors: [0xe8ecf0, 0x2c3844, 0x8e99a4],
  },
  suv: {
    length: 4.5, width: 1.88, maxSpeed: 14.5, accel: 4.2, decel: 8.5, turnRate: 7.0,
    canOvertake: true, laneBias: 0.2, colors: [0x222629, 0xf2f0ea, 0x4b5848],
  },
  premium: {
    length: 4.42, width: 1.88, maxSpeed: 16.5, accel: 5.8, decel: 10.5, turnRate: 7.8,
    canOvertake: true, laneBias: 0.2, colors: [0xd8dde4, 0x1c222b, 0xb8292f],
  },
  motorcycle: {
    length: 1.95, width: 0.7, maxSpeed: 14.0, accel: 6.0, decel: 10.5, turnRate: 11.0,
    canOvertake: true, laneBias: 0.36, colors: [0x1c1e22, 0x9b2226, 0x1d4e89],
  },
  scooter: {
    length: 1.8, width: 0.68, maxSpeed: 11.5, accel: 4.8, decel: 9.5, turnRate: 10.5,
    canOvertake: true, laneBias: 0.38, colors: [0xe5e5e5, 0x3b6e8c, 0x6e473b],
  },
  auto: {
    length: 2.6, width: 1.38, maxSpeed: 10.0, accel: 3.6, decel: 8.0, turnRate: 8.5,
    canOvertake: true, laneBias: 0.34, colors: [0x246a35],
  },
  erickshaw: {
    length: 2.65, width: 1.36, maxSpeed: 8.2, accel: 3.0, decel: 7.5, turnRate: 8.2,
    canOvertake: false, laneBias: 0.35, colors: [0x1d6fa5, 0x2a8f7b],
  },
  cargo_auto: {
    length: 2.95, width: 1.42, maxSpeed: 8.5, accel: 2.8, decel: 7.2, turnRate: 7.8,
    canOvertake: false, laneBias: 0.34, colors: [0x246a35, 0x1d5b9b, 0x7a5638],
  },
  police_bike: {
    length: 2.0, width: 0.72, maxSpeed: 15.5, accel: 6.2, decel: 10.5, turnRate: 11.2,
    canOvertake: true, laneBias: 0.32, isEmergency: true, colors: [0xf4f6f8],
  },
  bus: {
    length: 9.2, width: 2.45, maxSpeed: 9.5, accel: 2.2, decel: 6.0, turnRate: 4.8,
    canOvertake: false, laneBias: 0.24, colors: [0xc0392b, 0x1d5b9b],
  },
  schoolbus: {
    length: 8.4, width: 2.38, maxSpeed: 8.8, accel: 2.1, decel: 6.0, turnRate: 5.0,
    canOvertake: false, laneBias: 0.25, colors: [0xf2b705],
  },
  truck: {
    length: 7.4, width: 2.35, maxSpeed: 9.0, accel: 2.0, decel: 5.5, turnRate: 4.8,
    canOvertake: false, laneBias: 0.24, colors: [0xd48c2a, 0x3c5a75],
  },
  van: {
    length: 4.6, width: 1.82, maxSpeed: 12.0, accel: 3.4, decel: 7.8, turnRate: 6.5,
    canOvertake: false, laneBias: 0.26, colors: [0xf4f2ec, 0xd99b26],
  },
  delivery: {
    length: 4.8, width: 1.86, maxSpeed: 11.2, accel: 3.0, decel: 7.2, turnRate: 6.2,
    canOvertake: false, laneBias: 0.26, colors: [0xe8ecf0, 0xd97706],
  },
  police: {
    length: 4.4, width: 1.85, maxSpeed: 16.5, accel: 5.5, decel: 10.5, turnRate: 8.0,
    canOvertake: true, laneBias: 0.2, isEmergency: true, colors: [0xf4f6f8],
  },
  ambulance: {
    length: 4.8, width: 1.9, maxSpeed: 16.0, accel: 5.0, decel: 9.5, turnRate: 7.5,
    canOvertake: true, laneBias: 0.2, isEmergency: true, colors: [0xf7f8fa],
  },
  fire: {
    length: 7.6, width: 2.4, maxSpeed: 13.5, accel: 3.2, decel: 7.0, turnRate: 5.2,
    canOvertake: true, laneBias: 0.22, isEmergency: true, colors: [0xc81e1e],
  },
  // --- User-supplied 11 Real GLB Fleet ---
  scorpio_n: {
    length: 4.66, width: 1.92, maxSpeed: 16.5, accel: 4.6, decel: 8.8, turnRate: 7.2,
    canOvertake: true, laneBias: 0.20, colors: [0x1c1f24, 0xf2f2ee],
    glbUrl: '/models/vehicles/traffic/SUVs/2022_mahindra_scorpio-n.glb',
    category: 'suv',
  },
  fortuner: {
    length: 4.70, width: 1.84, maxSpeed: 17.0, accel: 4.8, decel: 9.0, turnRate: 7.0,
    canOvertake: true, laneBias: 0.20, colors: [0xf4f4f2, 0x222629],
    glbUrl: '/models/vehicles/traffic/SUVs/2015_toyota_fortuner.glb',
    category: 'suv',
  },
  tata_safari: {
    length: 4.66, width: 1.89, maxSpeed: 15.8, accel: 4.2, decel: 8.4, turnRate: 6.8,
    canOvertake: true, laneBias: 0.22, colors: [0x2c4257, 0xe8ecef],
    glbUrl: '/models/vehicles/traffic/SUVs/2021_tata_safari.glb',
    category: 'suv',
  },
  ford_endeavour: {
    length: 4.89, width: 1.86, maxSpeed: 15.5, accel: 4.0, decel: 8.2, turnRate: 6.5,
    canOvertake: true, laneBias: 0.21, colors: [0x3b4046, 0xf2f0ea],
    glbUrl: '/models/vehicles/traffic/SUVs/2018_ford_everestendeavour.glb',
    category: 'suv',
  },
  maruti_800: {
    length: 3.34, width: 1.44, maxSpeed: 10.5, accel: 3.2, decel: 7.6, turnRate: 8.6,
    canOvertake: false, laneBias: 0.30, colors: [0xf4f2ec, 0x9b2226],
    glbUrl: '/models/vehicles/traffic/classic/maruti_800_ac.glb',
    category: 'small_car',
  },
  pontiac_gto: {
    length: 5.24, width: 1.88, maxSpeed: 18.0, accel: 5.6, decel: 9.2, turnRate: 7.0,
    canOvertake: true, laneBias: 0.20, colors: [0x8b2635, 0x2c3e50],
    glbUrl: '/models/vehicles/traffic/classic/1965_pontiac_gto.glb',
    category: 'classic',
  },
  skyline_r34: {
    length: 4.60, width: 1.79, maxSpeed: 20.5, accel: 6.6, decel: 10.8, turnRate: 8.4,
    canOvertake: true, laneBias: 0.18, colors: [0x1e40af, 0xe2e8f0],
    glbUrl: '/models/vehicles/traffic/sports/1999_nissan_skyline_gt-r34_c-_west_srs_edition.glb',
    category: 'sports',
  },
  skyline_v38: {
    length: 4.70, width: 1.86, maxSpeed: 20.8, accel: 6.8, decel: 11.0, turnRate: 8.5,
    canOvertake: true, laneBias: 0.18, colors: [0xd8dde4, 0x1c222b],
    glbUrl: '/models/vehicles/traffic/sports/2027_nissan_skyline_v38.glb',
    category: 'sports',
  },
  shelby_patrol: {
    length: 4.78, width: 1.88, maxSpeed: 18.0, accel: 6.2, decel: 10.5, turnRate: 8.2,
    canOvertake: true, laneBias: 0.19, isEmergency: true, colors: [0xf4f6f8],
    glbUrl: '/models/vehicles/traffic/emergency/2013_ford_shelby_gt500_-_patrol.glb',
    category: 'emergency',
  },
  luxury_bus: {
    length: 11.2, width: 2.55, maxSpeed: 12.2, accel: 2.0, decel: 5.5, turnRate: 4.2,
    canOvertake: false, laneBias: 0.25, colors: [0xf4f4f2],
    glbUrl: '/models/vehicles/traffic/buses/ena_luxury_coach__3d_bus_game_asset.glb',
    category: 'bus',
  },
  chennai_auto: {
    length: 2.65, width: 1.35, maxSpeed: 8.4, accel: 3.1, decel: 7.4, turnRate: 8.8,
    canOvertake: false, laneBias: 0.35, colors: [0xf2c21a],
    glbUrl: '/models/vehicles/traffic/auto-rickshaws/chennai_auto.glb',
    category: 'auto',
  },
};

const customGlbCounts = new Map();
const MAX_CLONES_PER_CUSTOM_GLB = 12;

export function createTrafficVehicleMesh(type, variantIdx = 0) {
  const spec = TRAFFIC_TYPES[type] || TRAFFIC_TYPES.hatchback;
  const color = spec.colors[variantIdx % spec.colors.length];
  const g = new THREE.Group();

  const cat = spec.category || type;
  if (cat === 'hatchback' || cat === 'sedan' || cat === 'suv' || cat === 'police' || cat === 'premium' || cat === 'small_car' || cat === 'classic' || cat === 'sports' || cat === 'emergency') {
    const isSedan = cat === 'sedan' || cat === 'premium' || cat === 'classic' || cat === 'sports';
    const isSuv = cat === 'suv' || cat === 'police' || cat === 'emergency';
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
    if (type === 'police') {
      addBox(g, 1.7, 0.16, bodyLen + 0.02, 0x184899, 0, 0.55, 0);
      const rBar = new THREE.Mesh(getBoxGeo(0.42, 0.14, 0.24), emergencyRedMat);
      rBar.position.set(0.26, 1.44, -0.2);
      const bBar = new THREE.Mesh(getBoxGeo(0.42, 0.14, 0.24), emergencyBlueMat);
      bBar.position.set(-0.26, 1.44, -0.2);
      g.add(rBar, bBar);
      g.userData.emergencyBars = [rBar, bBar];
    }
  } else if (type === 'motorcycle' || type === 'scooter' || type === 'police_bike') {
    const scoot = type === 'scooter';
    const isPolBike = type === 'police_bike';
    const r = scoot ? 0.24 : 0.31;
    const fPivot = new THREE.Group();
    fPivot.position.set(0, r, 0.64);
    addTyre(fPivot, r, 0, 0, 0);
    g.add(fPivot);
    g.userData.frontWheelPivot = fPivot;
    g.userData.wheels = g.userData.wheels || [];
    if (fPivot.userData?.wheels?.length) g.userData.wheels.push(...fPivot.userData.wheels);
    addTyre(g, r, 0, r, -0.64);
    addBox(g, scoot ? 0.38 : 0.24, scoot ? 0.34 : 0.26, 0.85, color, 0, 0.55, -0.18); // body
    addBox(g, 0.26, 0.09, 0.66, 0x111214, 0, 0.78, -0.28); // seat
    addBox(g, scoot ? 0.4 : 0.22, scoot ? 0.62 : 0.3, 0.16, color, 0, scoot ? 0.66 : 0.76, 0.4);
    addBox(g, 0.07, 0.62, 0.07, 0x9aa0a6, 0, 0.62, 0.55).rotation.x = -0.35; // fork
    addBox(g, 0.66, 0.05, 0.05, 0x25282c, 0, 1.0, 0.43); // handlebar
    if (isPolBike) {
      addBox(g, 0.32, 0.14, 0.86, 0x184899, 0, 0.57, -0.18);
      const rBar = new THREE.Mesh(getBoxGeo(0.14, 0.14, 0.14), emergencyRedMat);
      rBar.position.set(0.14, 1.15, -0.72);
      const bBar = new THREE.Mesh(getBoxGeo(0.14, 0.14, 0.14), emergencyBlueMat);
      bBar.position.set(-0.14, 1.15, -0.72);
      g.add(rBar, bBar);
      g.userData.emergencyBars = [rBar, bBar];
    }
    const shirts = isPolBike ? [0xb9a47a] : [0x2a4d7a, 0xc0392b, 0x2f7d55, 0xe0a030, 0xf1f1ee];
    const riders = !isPolBike && variantIdx % 3 === 0 ? [-0.1, -0.48] : [-0.2]; // some carry a pillion
    riders.forEach((z, i) => {
      const shirt = shirts[(variantIdx + i * 2) % shirts.length];
      addBox(g, 0.4, 0.56, 0.26, shirt, 0, 1.14, z).rotation.x = 0.16;
      for (const sx of [-0.16, 0.16]) {
        addBox(g, 0.13, 0.14, 0.46, 0x2b3240, sx, 0.84, z + 0.2); // thigh
        addBox(g, 0.12, 0.44, 0.13, 0x2b3240, sx, 0.6, z + 0.4); // shin
        addBox(g, 0.09, 0.09, 0.5, shirt, sx * 1.7, 1.17, z + 0.24); // arm
      }
      addHelmet(g, isPolBike ? 0xf4f6f8 : i ? 0xeeeeee : 0x1c1e22, 0, 1.6, z + 0.06);
    });
    addLights(g, 0, 0.74, -0.74, 0.72);
  } else if (type === 'auto' || type === 'erickshaw' || type === 'cargo_auto' || type === 'chennai_auto') {
    const isElectric = type === 'erickshaw';
    const isCargo = type === 'cargo_auto';
    addBox(g, 1.32, 0.5, 1.5, color, 0, 0.6, -0.45);
    addBox(g, 0.62, 0.5, 0.75, color, 0, 0.62, 0.7);
    if (isCargo) {
      addBox(g, 1.36, 0.12, 1.1, 0xf2c21a, 0, 1.82, 0.45);
      addBox(g, 1.38, 0.45, 1.65, 0x5c6670, 0, 0.92, -0.68); // cargo bed
      addBox(g, 0.62, 0.46, 0.62, 0x8d6e4c, -0.25, 1.35, -0.58); // crate
      addBox(g, 0.56, 0.38, 0.56, 0xc29b61, 0.28, 1.31, -0.78); // box
    } else {
      addBox(g, 1.36, 0.12, 2.2, isElectric ? 0xf2f4f7 : 0xf2c21a, 0, 1.82, -0.1);
      addBox(g, 1.34, 0.8, 0.12, isElectric ? 0xf2f4f7 : 0xf2c21a, 0, 1.36, -1.16);
      addBox(g, 0.7, 0.2, 0.04, 0x1c2529, 0, 1.5, -1.23);
      addBox(g, 1.16, 0.18, 0.5, 0x2a1d16, 0, 0.92, -0.7); // passenger seat
    }
    for (const sx of [-0.63, 0.63]) {
      addBox(g, 0.06, 0.95, 0.06, 0x1b1e22, sx * 0.62, 1.32, 0.92);
      addBox(g, 0.06, 0.95, 0.06, 0x1b1e22, sx, 1.32, 0.1);
    }
    addBox(g, 0.8, 0.5, 0.03, 0x8fb4c9, 0, 1.4, 0.94);
    addBox(g, 0.42, 0.55, 0.26, 0xb9a47a, 0, 1.12, 0.3);
    addHelmet(g, 0x6b4a35, 0, 1.54, 0.32);
    const fPivot = new THREE.Group();
    fPivot.position.set(0, 0.24, 0.98);
    addTyre(fPivot, 0.24, 0, 0, 0);
    g.add(fPivot);
    g.userData.frontWheelPivot = fPivot;
    g.userData.wheels = g.userData.wheels || [];
    if (fPivot.userData?.wheels?.length) g.userData.wheels.push(...fPivot.userData.wheels);
    addTyre(g, 0.24, -0.66, 0.24, -0.8);
    addTyre(g, 0.24, 0.66, 0.24, -0.8);
    addLights(g, 0.2, 1.09, -1.23, 0.68);
  } else if (type === 'bus' || type === 'schoolbus' || type === 'luxury_bus') {
    const isSchool = type === 'schoolbus';
    const bLen = isSchool ? 8.3 : 9.1;
    addBox(g, 2.42, 2.35, bLen, color, 0, 1.55, 0);
    addBox(g, 2.45, 0.68, bLen - 0.9, 0x243442, 0, 1.95, 0.1);
    addBox(g, 2.44, 0.25, bLen + 0.02, isSchool ? 0x1c1e22 : 0xf4f1e8, 0, isSchool ? 1.35 : 2.75, 0);
    for (const sx of [-1.15, 1.15]) {
      addWheel(g, 0.45, 0.28, sx, 0.45, bLen * 0.32);
      addWheel(g, 0.45, 0.28, sx, 0.45, -bLen * 0.32);
    }
    addLights(g, 0.92, bLen * 0.5 + 0.02, -bLen * 0.5 - 0.02, 0.8);
  } else if (type === 'truck' || type === 'fire') {
    const isFire = type === 'fire';
    addBox(g, 2.25, 1.65, 2.1, color, 0, 1.25, 2.45);
    addBox(g, 2.05, 0.65, 0.15, 0x243442, 0, 1.62, 3.48);
    addBox(g, 2.34, 2.0, 4.9, isFire ? 0xb91c1c : 0x8d6e4c, 0, 1.5, -1.15);
    if (isFire) {
      addBox(g, 0.7, 0.22, 4.6, 0xd4d8de, 0, 2.65, -0.8);
      const rBar = new THREE.Mesh(getBoxGeo(0.5, 0.16, 0.26), emergencyRedMat);
      rBar.position.set(0.45, 2.22, 2.5);
      const bBar = new THREE.Mesh(getBoxGeo(0.5, 0.16, 0.26), emergencyBlueMat);
      bBar.position.set(-0.45, 2.22, 2.5);
      g.add(rBar, bBar);
      g.userData.emergencyBars = [rBar, bBar];
    }
    for (const sx of [-1.1, 1.1]) {
      addWheel(g, 0.44, 0.28, sx, 0.44, 2.5);
      addWheel(g, 0.44, 0.28, sx, 0.44, 0.2);
      addWheel(g, 0.44, 0.28, sx, 0.44, -2.4);
    }
    addLights(g, 0.85, 3.52, -3.62, 0.78);
  } else if (type === 'van' || type === 'ambulance' || type === 'delivery') {
    const isDel = type === 'delivery';
    addBox(g, 1.78, 1.48, 4.4, color, 0, 1.04, 0);
    addBox(g, 1.65, 0.54, 1.1, 0x263440, 0, 1.38, 1.55);
    if (isDel) {
      addBox(g, 1.82, 0.22, 2.8, 0x1e40af, 0, 1.15, -0.7);
    }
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

  const vSpec = TRAFFIC_TYPES[type] || TRAFFIC_TYPES.hatchback;
  attachVehicleContactShadow(g, {
    width: vSpec.width,
    length: vSpec.length,
    wheelOffsets: g.userData.wheelPositions || [],
    tireRadius: g.userData.wheelRadius || 0.3,
  });

  if (spec.glbUrl && typeof window !== 'undefined') {
    const used = customGlbCounts.get(type) || 0;
    if (used < MAX_CLONES_PER_CUSTOM_GLB) {
      customGlbCounts.set(type, used + 1);
      loadGlbOnce(spec.glbUrl)
        .then((scene) => {
          const clone = normalizeVehicleClone(scene, spec.length, false);
          g.children.forEach((c) => {
            if (c !== g.userData.contactShadowGroup) c.visible = false;
          });
          g.add(clone);
        })
        .catch(() => {});
    }
  } else if (type === 'sedan' && typeof window !== 'undefined') {
    loadGlbOnce('/models/vehicles/traffic/honda_city_2017.glb')
      .then((scene) => {
        const clone = normalizeVehicleClone(scene, 4.35, false, { paintColor: color });
        g.children.forEach((c) => {
          if (c !== g.userData.contactShadowGroup) c.visible = false;
        });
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
        g.children.forEach((c) => {
          if (c !== g.userData.contactShadowGroup) c.visible = false;
        });
        g.add(clone);
      })
      .catch(() => {});
  }

  return g;
}

export function updateTurnIndicators(group, dir, blink) {
  const left = group?.userData?.leftIndicators;
  const right = group?.userData?.rightIndicators;
  if (left) {
    const mat = dir === 'left' && blink ? indicatorOnMat : indicatorOffMat;
    for (const m of left) m.material = mat;
  }
  if (right) {
    const mat = dir === 'right' && blink ? indicatorOnMat : indicatorOffMat;
    for (const m of right) m.material = mat;
  }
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
