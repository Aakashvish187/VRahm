import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { loadGlbOnce, normalizeVehicleClone, enhanceVehiclePbrMaterials } from './vehicleModelLoader.js';
import { buildRepairedHondaCity } from './hondaCityLoader.js';

function createNumberPlateMaterial() {
  if (typeof document === 'undefined') {
    return new THREE.MeshStandardMaterial({ color: 0xf4f5f7, roughness: 0.4 });
  }
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#f4f5f7';
  ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = '#1d4ed8';
  ctx.fillRect(0, 0, 26, 64);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 12px sans-serif';
  ctx.fillText('IND', 3, 46);
  ctx.fillStyle = '#111418';
  ctx.font = 'bold 28px monospace';
  ctx.fillText('GJ 01 VA 26', 36, 42);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.42, metalness: 0.1 });
}

function createWheel(radius = 0.31, width = 0.21) {
  const wheelGroup = new THREE.Group();

  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x1b1d20,
    roughness: 0.88,
    metalness: 0.04,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0xd0d5dd,
    roughness: 0.24,
    metalness: 0.85,
  });
  const hubMat = new THREE.MeshStandardMaterial({
    color: 0x2a2f36,
    roughness: 0.45,
    metalness: 0.65,
  });
  const discMat = new THREE.MeshStandardMaterial({
    color: 0x8a9099,
    roughness: 0.32,
    metalness: 0.82,
  });
  const caliperMat = new THREE.MeshStandardMaterial({
    color: 0xb91c1c,
    roughness: 0.38,
    metalness: 0.35,
  });

  const tireGeo = new THREE.CylinderGeometry(radius, radius, width, 20);
  tireGeo.rotateZ(Math.PI / 2);
  const tire = new THREE.Mesh(tireGeo, tireMat);
  tire.castShadow = true;
  wheelGroup.add(tire);

  const rimGeo = new THREE.CylinderGeometry(radius * 0.62, radius * 0.62, width + 0.015, 14);
  rimGeo.rotateZ(Math.PI / 2);
  const rim = new THREE.Mesh(rimGeo, rimMat);
  wheelGroup.add(rim);

  // Brake disc & caliper inside the rim
  const discGeo = new THREE.CylinderGeometry(radius * 0.46, radius * 0.46, width * 0.45, 16);
  discGeo.rotateZ(Math.PI / 2);
  wheelGroup.add(new THREE.Mesh(discGeo, discMat));
  const caliperGeo = new THREE.BoxGeometry(width * 0.55, radius * 0.26, radius * 0.18);
  const caliper = new THREE.Mesh(caliperGeo, caliperMat);
  caliper.position.set(0, radius * 0.24, radius * 0.26);
  wheelGroup.add(caliper);

  // 5-spoke visual detail so wheel spin is clearly readable
  const spokeGeo = new THREE.BoxGeometry(width + 0.025, radius * 1.1, 0.045);
  for (let i = 0; i < 3; i++) {
    const spoke = new THREE.Mesh(spokeGeo, hubMat);
    spoke.rotation.x = (i * Math.PI) / 3;
    wheelGroup.add(spoke);
  }

  return wheelGroup;
}

/**
 * Builds an original Maruti Swift-inspired hatchback 3D model
 * (no manufacturer logos) with rotating/steering wheels, brake/reverse
 * lights, side mirrors, cabin interior, and rotating steering wheel.
 */
export function createHatchbackModel(paintColor = 0xc92a35) {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const paintMat = new THREE.MeshPhysicalMaterial({
    color: paintColor,
    roughness: 0.3,
    metalness: 0.32,
    clearcoat: 0.88,
    clearcoatRoughness: 0.16,
    envMapIntensity: 0.95,
  });

  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x1e2226,
    roughness: 0.75,
    metalness: 0.15,
  });

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x1d2c38,
    roughness: 0.1,
    metalness: 0.1,
    transparent: true,
    opacity: 0.52,
  });

  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xdce2e8,
    roughness: 0.2,
    metalness: 0.9,
  });

  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xfff8e6,
    emissive: 0xffe8a8,
    emissiveIntensity: 0.75,
    roughness: 0.2,
  });

  const brakeLightMat = new THREE.MeshStandardMaterial({
    color: 0x99111a,
    emissive: 0x550000,
    emissiveIntensity: 0.35,
    roughness: 0.3,
  });

  const reverseLightMat = new THREE.MeshStandardMaterial({
    color: 0xdddddd,
    emissive: 0xffffff,
    emissiveIntensity: 0.0,
    roughness: 0.3,
  });

  const leftIndicatorMat = new THREE.MeshStandardMaterial({
    color: 0xd98a18,
    emissive: 0xffa000,
    emissiveIntensity: 0.0,
    roughness: 0.3,
  });

  const rightIndicatorMat = new THREE.MeshStandardMaterial({
    color: 0xd98a18,
    emissive: 0xffa000,
    emissiveIntensity: 0.0,
    roughness: 0.3,
  });

  const addPart = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0, shadow = true) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    m.castShadow = shadow;
    m.receiveShadow = true;
    bodyGroup.add(m);
    return m;
  };

  // Sculpted Swift-inspired hatchback side-profile extruded across body width (1.66m)
  const bodyProfile = new THREE.Shape();
  bodyProfile.moveTo(-1.88, 0.24);
  bodyProfile.lineTo(1.88, 0.24);
  bodyProfile.quadraticCurveTo(1.94, 0.42, 1.88, 0.64); // front bumper
  bodyProfile.lineTo(1.68, 0.74); // nose
  bodyProfile.quadraticCurveTo(1.15, 0.86, 0.72, 0.92); // sloped hood
  bodyProfile.lineTo(0.24, 1.38); // A-pillar / windshield
  bodyProfile.quadraticCurveTo(-0.35, 1.46, -1.12, 1.38); // floating roofline
  bodyProfile.lineTo(-1.62, 0.92); // hatch rear glass
  bodyProfile.quadraticCurveTo(-1.92, 0.78, -1.9, 0.36); // rear bumper
  bodyProfile.closePath();

  const bodyGeo = new THREE.ExtrudeGeometry(bodyProfile, {
    depth: 1.64,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.05,
    bevelSegments: 2,
  });
  // Rotate so profile (X=length, Y=height) maps to (+Z=forward, +Y=up), centered in X
  bodyGeo.rotateY(-Math.PI / 2);
  bodyGeo.translate(0.82, 0, 0);
  const sculptedBody = new THREE.Mesh(bodyGeo, paintMat);
  sculptedBody.castShadow = true;
  sculptedBody.receiveShadow = true;
  bodyGroup.add(sculptedBody);

  // Lower rocker trim & front/rear bumper spoilers
  addPart(new THREE.BoxGeometry(1.72, 0.12, 3.82), trimMat, 0, 0.25, 0);

  // Front grille, bumper lip & rear diffuser
  addPart(new THREE.BoxGeometry(0.92, 0.2, 0.08), trimMat, 0, 0.5, 1.9);
  addPart(new THREE.BoxGeometry(0.88, 0.04, 0.09), chromeMat, 0, 0.59, 1.9, 0, 0, 0, false);
  addPart(new THREE.BoxGeometry(1.56, 0.07, 0.14), trimMat, 0, 0.21, 1.92);
  addPart(new THREE.BoxGeometry(1.48, 0.11, 0.12), trimMat, 0, 0.23, -1.9);
  // License plate & roof antenna
  addPart(new THREE.BoxGeometry(0.46, 0.11, 0.04), new THREE.MeshStandardMaterial({ color: 0xf4f4f0 }), 0, 0.42, -1.92, 0, 0, 0, false);
  addPart(new THREE.BoxGeometry(0.04, 0.16, 0.06), trimMat, 0, 1.48, -1.02, -0.35, 0, 0, false);

  // Blacked-out A, B, C pillars (floating-roof Swift silhouette)
  addPart(new THREE.BoxGeometry(1.68, 0.46, 0.09), trimMat, 0, 1.12, 0.52, -0.62, 0, 0);
  addPart(new THREE.BoxGeometry(1.68, 0.46, 0.13), trimMat, 0, 1.14, -0.2);
  addPart(new THREE.BoxGeometry(1.68, 0.48, 0.2), trimMat, 0, 1.13, -1.16, 0.42, 0, 0);
  addPart(new THREE.BoxGeometry(1.36, 0.06, 0.2), trimMat, 0, 1.4, -1.22);

  // Front windshield, rear glass & side windows (transparent so dashboard cam sees out)
  addPart(new THREE.BoxGeometry(1.34, 0.52, 0.04), glassMat, 0, 1.14, 0.56, -0.62, 0, 0, false);
  addPart(new THREE.BoxGeometry(1.3, 0.44, 0.04), glassMat, 0, 1.16, -1.24, 0.42, 0, 0, false);
  for (const side of [-1, 1]) {
    addPart(new THREE.BoxGeometry(0.04, 0.42, 1.56), glassMat, side * 0.73, 1.14, -0.28, 0, 0, 0, false);
    // Side ORVM mirrors
    addPart(new THREE.BoxGeometry(0.18, 0.11, 0.12), paintMat, side * 0.92, 0.94, 0.52);
    addPart(new THREE.BoxGeometry(0.1, 0.04, 0.06), trimMat, side * 0.8, 0.92, 0.52);
    // Door handles
    addPart(new THREE.BoxGeometry(0.04, 0.04, 0.14), chromeMat, side * 0.86, 0.74, 0.05, 0, 0, 0, false);
    addPart(new THREE.BoxGeometry(0.04, 0.04, 0.14), chromeMat, side * 0.86, 0.74, -0.65, 0, 0, 0, false);
  }

  // Headlights, Taillights & Turn Indicators
  for (const side of [-1, 1]) {
    addPart(new THREE.BoxGeometry(0.28, 0.14, 0.12), headlightMat, side * 0.62, 0.68, 1.84, 0.1, -side * 0.12, 0, false);
    addPart(new THREE.BoxGeometry(0.26, 0.18, 0.09), brakeLightMat, side * 0.66, 0.74, -1.87, 0, 0, 0, false);
    addPart(new THREE.BoxGeometry(0.14, 0.07, 0.09), reverseLightMat, side * 0.62, 0.61, -1.87, 0, 0, 0, false);
    const indMat = side === 1 ? leftIndicatorMat : rightIndicatorMat;
    addPart(new THREE.BoxGeometry(0.12, 0.09, 0.09), indMat, side * 0.78, 0.68, 1.84, 0, 0, 0, false);
    addPart(new THREE.BoxGeometry(0.12, 0.09, 0.09), indMat, side * 0.78, 0.74, -1.87, 0, 0, 0, false);
  }

  // Nighttime headlight SpotLight beam (bright, long-throw warm white beam)
  const headlightBeam = new THREE.SpotLight(0xfff6dd, 0, 95, Math.PI * 0.28, 0.55, 1.1);
  headlightBeam.position.set(0, 0.8, 1.95);
  const headlightTarget = new THREE.Object3D();
  headlightTarget.position.set(0, 0.05, 30);
  bodyGroup.add(headlightTarget);
  headlightBeam.target = headlightTarget;
  bodyGroup.add(headlightBeam);

  // Interior Dashboard, Seats, Rear-View Mirror & Steering Wheel (Right-hand drive for India!)
  addPart(new THREE.BoxGeometry(1.36, 0.24, 0.42), trimMat, 0, 0.86, 0.42, 0, 0, 0, false);
  addPart(new THREE.BoxGeometry(0.28, 0.14, 0.08), chromeMat, -0.34, 0.98, 0.36, 0, 0, 0, false); // instrument cluster hood
  addPart(new THREE.BoxGeometry(0.22, 0.06, 0.03), chromeMat, 0, 1.37, 0.32, 0, 0, 0, false); // interior rear-view mirror
  for (const sx of [-0.36, 0.36]) {
    addPart(new THREE.BoxGeometry(0.38, 0.52, 0.14), trimMat, sx, 0.86, -0.22, -0.14, 0, 0, false); // front seatbacks
    addPart(new THREE.BoxGeometry(0.2, 0.16, 0.1), trimMat, sx, 1.18, -0.26, 0, 0, 0, false); // headrests
  }
  const plateMat = createNumberPlateMaterial();
  addPart(new THREE.BoxGeometry(0.48, 0.11, 0.02), plateMat, 0, 0.38, 1.92, 0, 0, 0, false); // front plate
  addPart(new THREE.BoxGeometry(0.48, 0.11, 0.02), plateMat, 0, 0.52, -1.92, 0, 0, 0, false); // rear plate

  const steeringWheel = new THREE.Group();
  steeringWheel.position.set(-0.34, 0.96, 0.18);
  steeringWheel.rotation.x = -0.35;
  const swRim = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.018, 8, 20), trimMat);
  const swHub = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.03, 12), trimMat);
  swHub.rotation.x = Math.PI / 2;
  const swSpoke = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.025, 0.02), chromeMat);
  steeringWheel.add(swRim, swHub, swSpoke);
  bodyGroup.add(steeringWheel);

  // Four Wheels (front left/right have steering pivots)
  const wheelRadius = 0.31;
  const frontZ = 1.22;
  const rearZ = -1.23;
  const trackHalf = 0.78;

  const flPivot = new THREE.Group();
  flPivot.position.set(trackHalf, wheelRadius, frontZ);
  const flWheel = createWheel(wheelRadius);
  flPivot.add(flWheel);
  root.add(flPivot);

  const frPivot = new THREE.Group();
  frPivot.position.set(-trackHalf, wheelRadius, frontZ);
  const frWheel = createWheel(wheelRadius);
  frPivot.add(frWheel);
  root.add(frPivot);

  const rlWheel = createWheel(wheelRadius);
  rlWheel.position.set(trackHalf, wheelRadius, rearZ);
  root.add(rlWheel);

  const rrWheel = createWheel(wheelRadius);
  rrWheel.position.set(-trackHalf, wheelRadius, rearZ);
  root.add(rrWheel);

  let bodyPaintMat = null;

  function applyPaintColor(hex) {
    paintMat.color.setHex(hex);
    if (bodyPaintMat) {
      bodyPaintMat.color.setHex(hex);
    }
  }

  return {
    root,
    bodyGroup,
    steeringWheel,
    frontSteerPivots: [flPivot, frPivot],
    wheels: [flWheel, frWheel, rlWheel, rrWheel],
    headlightMat,
    headlightBeam,
    brakeLightMat,
    reverseLightMat,
    leftIndicatorMat,
    rightIndicatorMat,
    wheelRadius,
    applyPaintColor,
    setGlbPaintMat: (m) => {
      bodyPaintMat = m;
    },
    // Camera anchors in local car space (+Z is forward, -X is driver right-hand side)
    cameraAnchors: {
      dashboardPos: new THREE.Vector3(-0.34, 1.19, -0.02),
      dashboardLook: new THREE.Vector3(-0.34, 1.12, 6.0),
    },
  };
}

let cachedSwiftGltf = null;
let swiftLoadPromise = null;

function loadSwiftGltfOnce() {
  if (cachedSwiftGltf) return Promise.resolve(cachedSwiftGltf);
  if (!swiftLoadPromise) {
    const loader = new GLTFLoader();
    swiftLoadPromise = new Promise((resolve, reject) => {
      loader.load(
        '/models/player-swift/suzuki_swift.glb',
        (gltf) => {
          cachedSwiftGltf = gltf.scene;
          resolve(cachedSwiftGltf);
        },
        undefined,
        reject
      );
    });
  }
  return swiftLoadPromise;
}

function wrapGlbWheel(wheelObj) {
  if (!wheelObj || !wheelObj.parent) return null;
  const parent = wheelObj.parent;
  const box = new THREE.Box3().setFromObject(wheelObj);
  const centerWorld = new THREE.Vector3();
  box.getCenter(centerWorld);
  parent.worldToLocal(centerWorld);

  const steerPivot = new THREE.Group();
  steerPivot.position.copy(centerWorld);
  const spinGroup = new THREE.Group();
  steerPivot.add(spinGroup);

  parent.add(steerPivot);
  spinGroup.attach(wheelObj);
  return { steerPivot, spinGroup };
}

/**
 * Factory entry point for selectable Garage vehicles (only vehicles with
 * complete 3D models and physics profiles are exposed).
 */
export function createPlayerVehicleModel(profileId = 'hatchback', paintColor = 0xc92a35) {
  if (profileId === 'sedan') {
    const m = createHatchbackModel(paintColor);
    m.bodyGroup.scale.set(1.0, 0.96, 1.14);
    let hondaRepaired = null;
    const baseSetColor = m.setBodyColor;
    m.setBodyColor = (hex) => {
      baseSetColor?.(hex);
      if (hondaRepaired?.bodyMats?.length) {
        for (const mat of hondaRepaired.bodyMats) mat.color.setHex(hex);
      }
    };
    loadGlbOnce('/models/vehicles/traffic/honda_city_2017.glb')
      .then((scene) => {
        m.bodyGroup.scale.set(1, 1, 1);
        m.bodyGroup.children.forEach((c) => {
          c.visible = false;
        });
        m.frontSteerPivots.forEach((p) => (p.visible = false));
        m.wheels.forEach((w) => (w.visible = false));

        hondaRepaired = buildRepairedHondaCity(scene, paintColor);
        m.bodyGroup.add(hondaRepaired.root);

        if (hondaRepaired.hasSplitWheels) {
          m.wheels.length = 0;
          m.wheels.push(...hondaRepaired.wheels);
          m.frontSteerPivots.length = 0;
          m.frontSteerPivots.push(...hondaRepaired.frontSteerPivots);
        }
      })
      .catch((err) => {
        console.warn('Honda City GLB load error:', err);
      });
    return m;
  }
  if (profileId === 'suv') {
    const m = createHatchbackModel(paintColor);
    m.bodyGroup.scale.set(1.06, 1.18, 1.1);
    return m;
  }
  if (profileId === 'defender') {
    const m = createHatchbackModel(paintColor);
    m.bodyGroup.scale.set(1.16, 1.32, 1.23);
    loadGlbOnce('/models/vehicles/suv/land_rover_defender_110.glb')
      .then((scene) => {
        m.bodyGroup.scale.set(1, 1, 1);
        m.bodyGroup.children.forEach((c) => {
          c.visible = false;
        });
        m.frontSteerPivots.forEach((p) => (p.visible = false));
        m.wheels.forEach((w) => (w.visible = false));
        const glb = normalizeVehicleClone(scene, 4.76, true);
        m.bodyGroup.add(glb);
      })
      .catch(() => {});
    return m;
  }
  if (profileId === 'sports') {
    const m = createHatchbackModel(paintColor);
    m.bodyGroup.scale.set(1.04, 0.88, 1.14);
    loadGlbOnce('/models/vehicles/sports/lamborghini_aventador_roadster__www.vecarz.com.glb')
      .then((scene) => {
        m.bodyGroup.scale.set(1, 1, 1);
        m.bodyGroup.children.forEach((c) => {
          c.visible = false;
        });
        m.frontSteerPivots.forEach((p) => (p.visible = false));
        m.wheels.forEach((w) => (w.visible = false));
        const glb = normalizeVehicleClone(scene, 4.42, true);
        m.bodyGroup.add(glb);
      })
      .catch(() => {});
    return m;
  }
  const customGarageGlbs = {
    scorpio_n: {
      url: '/models/vehicles/traffic/SUVs/2022_mahindra_scorpio-n.glb',
      length: 4.66,
      fallbackScale: [1.11, 1.28, 1.21],
    },
    fortuner: {
      url: '/models/vehicles/traffic/SUVs/2015_toyota_fortuner.glb',
      length: 4.7,
      fallbackScale: [1.06, 1.26, 1.22],
    },
    skyline_r34: {
      url: '/models/vehicles/traffic/sports/1999_nissan_skyline_gt-r34_c-_west_srs_edition.glb',
      length: 4.6,
      fallbackScale: [1.03, 0.92, 1.19],
    },
    shelby_patrol: {
      url: '/models/vehicles/traffic/emergency/2013_ford_shelby_gt500_-_patrol.glb',
      length: 4.78,
      fallbackScale: [1.08, 0.96, 1.24],
    },
  };
  if (customGarageGlbs[profileId]) {
    const spec = customGarageGlbs[profileId];
    const m = createHatchbackModel(paintColor);
    m.bodyGroup.scale.set(...spec.fallbackScale);
    loadGlbOnce(spec.url)
      .then((scene) => {
        m.bodyGroup.scale.set(1, 1, 1);
        m.bodyGroup.children.forEach((c) => {
          c.visible = false;
        });
        m.frontSteerPivots.forEach((p) => (p.visible = false));
        m.wheels.forEach((w) => (w.visible = false));
        const glb = normalizeVehicleClone(scene, spec.length, true);
        m.bodyGroup.add(glb);
      })
      .catch((err) => {
        console.warn(`${profileId} GLB load error:`, err);
      });
    return m;
  }
  if (profileId === 'auto') {
    const m = createHatchbackModel(0x246a35);
    m.bodyGroup.scale.set(0.8, 1.12, 0.72);
    return m;
  }
  if (profileId === 'motorcycle') {
    const m = createHatchbackModel(paintColor);
    m.bodyGroup.scale.set(0.42, 0.85, 0.56);
    return m;
  }
  const model = createHatchbackModel(paintColor);
  if (typeof window !== 'undefined') {
    loadSwiftGltfOnce()
      .then((sourceScene) => {
        const glb = sourceScene.clone(true);
        glb.updateMatrixWorld(true);

        const box = new THREE.Box3().setFromObject(glb);
        const size = new THREE.Vector3();
        box.getSize(size);
        if (!isFinite(size.x) || size.length() < 0.01) {
          throw new Error('Invalid GLB bounding box');
        }
        if (size.x > size.z) {
          glb.rotation.y = Math.PI / 2;
          glb.updateMatrixWorld(true);
        }

        const box2 = new THREE.Box3().setFromObject(glb);
        const size2 = new THREE.Vector3();
        box2.getSize(size2);
        const scale = 3.86 / Math.max(0.1, size2.z);
        glb.scale.setScalar(scale);
        glb.updateMatrixWorld(true);

        const box3 = new THREE.Box3().setFromObject(glb);
        const center3 = new THREE.Vector3();
        box3.getCenter(center3);
        glb.position.set(-center3.x, -box3.min.y, -center3.z);
        glb.updateMatrixWorld(true);

        let foundPaintMat = null;
        glb.traverse((obj) => {
          if (obj.isMesh) {
            obj.castShadow = true;
            obj.receiveShadow = true;
            const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
            for (const mat of mats) {
              if (mat && mat.name === 'Body_d2') {
                if (!foundPaintMat) {
                  foundPaintMat = mat.clone();
                  foundPaintMat.color.setHex(paintColor);
                }
                obj.material = foundPaintMat;
              }
            }
          }
        });
        if (foundPaintMat) model.setGlbPaintMat(foundPaintMat);
        enhanceVehiclePbrMaterials(glb);

        // Hide procedural body & wheels only after GLB is verified & positioned
        model.bodyGroup.children.forEach((c) => {
          if (
            c.isMesh &&
            c.material !== model.headlightMat &&
            c.material !== model.brakeLightMat &&
            c.material !== model.reverseLightMat &&
            c.material !== model.leftIndicatorMat &&
            c.material !== model.rightIndicatorMat
          ) {
            c.visible = false;
          }
        });
        model.frontSteerPivots.forEach((p) => (p.visible = false));
        model.wheels.forEach((w) => (w.visible = false));

        model.bodyGroup.add(glb);

        const glbSteer = glb.getObjectByName('steer');
        if (glbSteer) {
          model.steeringWheel = glbSteer;
        }
      })
      .catch((err) => {
        console.warn('Swift GLB fallback to procedural model:', err);
      });
  }
  return model;
}
