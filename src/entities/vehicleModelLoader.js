import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const loader = new GLTFLoader();
const glbPromises = new Map();

/**
 * Loads a GLB file once and caches the parsed scene for cloning.
 */
export function loadGlbOnce(url) {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('No window in headless environment'));
  }
  if (!glbPromises.has(url)) {
    glbPromises.set(
      url,
      new Promise((resolve, reject) => {
        loader.load(url, (gltf) => resolve(gltf.scene), undefined, reject);
      })
    );
  }
  return glbPromises.get(url);
}

/**
 * Clones, orients (+Z forward), scales to targetLength, centers X/Z,
 * and grounds min.y = 0.
 */
export function normalizeVehicleClone(sourceObj, targetLength, castShadow = true, opts = {}) {
  const obj = sourceObj.clone(true);
  obj.position.set(0, 0, 0);
  obj.rotation.set(0, 0, 0);
  obj.scale.set(1, 1, 1);

  // Strip oversized baked shadow planes (e.g. honda_city_2017.glb 196x229 shadow node) before Box3 scaling
  const shadowNodes = [];
  obj.traverse((c) => {
    if (c.name === 'shadow' || c.name === 'shadow_shadow_1Material_0') shadowNodes.push(c);
  });
  for (const s of shadowNodes) s.parent?.remove(s);

  const box1 = new THREE.Box3().setFromObject(obj);
  const size1 = new THREE.Vector3();
  box1.getSize(size1);
  if (size1.x > size1.z) {
    obj.rotation.y = Math.PI / 2;
  }

  // Flip 180 deg if front headlights/marker are at -Z instead of +Z
  if (opts.flip180) {
    obj.rotation.y += Math.PI;
  } else {
    obj.updateMatrixWorld(true);
    const frontNode =
      obj.getObjectByName('frontLampGlass') ||
      obj.getObjectByName('frontLamp') ||
      obj.getObjectByName('Bdy_emit_2_0') ||
      obj.getObjectByName('Bdy_emit 2_0');
    const rearNode =
      obj.getObjectByName('Bdy_Rear_Light_0') ||
      obj.getObjectByName('Bdy_Rear Light_0');
    if (frontNode) {
      const fBox = new THREE.Box3().setFromObject(frontNode);
      const fCenter = new THREE.Vector3();
      fBox.getCenter(fCenter);
      if (fCenter.z < 0) obj.rotation.y += Math.PI;
    } else if (rearNode) {
      const rBox = new THREE.Box3().setFromObject(rearNode);
      const rCenter = new THREE.Vector3();
      rBox.getCenter(rCenter);
      if (rCenter.z > 0) obj.rotation.y += Math.PI;
    }
  }

  const box2 = new THREE.Box3().setFromObject(obj);
  const size2 = new THREE.Vector3();
  box2.getSize(size2);
  // Scale by the actual longest horizontal dimension (Z after orientation) so cars are never shrunk
  const horizLen = Math.max(0.1, size2.z, size2.x * 0.95);
  const scale = targetLength / horizLen;
  obj.scale.setScalar(scale);

  const box3 = new THREE.Box3().setFromObject(obj);
  const center3 = new THREE.Vector3();
  box3.getCenter(center3);
  obj.position.set(-center3.x, -box3.min.y, -center3.z);

  obj.traverse((child) => {
    if (child.isMesh) {
      child.castShadow = castShadow;
      child.receiveShadow = true;
      if (child.material) {
        child.material = child.material.clone();
        const mName = child.material.name || '';
        if (mName === 'Body') {
          child.material.metalness = 0.28;
          child.material.roughness = 0.3;
          if (opts.paintColor != null) {
            child.material.color.setHex(opts.paintColor);
          } else {
            child.material.color.setHex(0xd8dde4);
          }
        } else if (mName === 'Chrome') {
          child.material.metalness = 0.78;
          child.material.roughness = 0.25;
        }
      }
    }
  });

  enhanceVehiclePbrMaterials(obj);
  return obj;
}

function upgradeToPhysicalPaint(mat) {
  if (mat.isMeshPhysicalMaterial) {
    mat.clearcoat = 0.88;
    mat.clearcoatRoughness = 0.16;
    mat.roughness = Math.max(0.25, Math.min(0.4, mat.roughness ?? 0.3));
    mat.metalness = Math.max(0.25, Math.min(0.45, mat.metalness ?? 0.32));
    mat.envMapIntensity = 0.95;
    return mat;
  }
  const phys = new THREE.MeshPhysicalMaterial({
    name: mat.name,
    color: mat.color ? mat.color.clone() : new THREE.Color(0xffffff),
    map: mat.map || null,
    normalMap: mat.normalMap || null,
    roughnessMap: mat.roughnessMap || null,
    aoMap: mat.aoMap || null,
    roughness: Math.max(0.25, Math.min(0.4, mat.roughness ?? 0.3)),
    metalness: Math.max(0.25, Math.min(0.45, mat.metalness ?? 0.32)),
    clearcoat: 0.88,
    clearcoatRoughness: 0.16,
    envMapIntensity: 0.95,
    side: mat.side,
  });
  return phys;
}

/**
 * Refines PBR material properties across all vehicle GLBs (Swift, Honda City,
 * Defender, Lamborghini, Low-Poly Pack) with strict surface-type separation:
 * - Body paint -> MeshPhysicalMaterial with automotive clearcoat (0.88)
 * - Windows/Glass -> physical glass (no over-mirroring)
 * - Tires -> dark rubber (high roughness 0.88, no clearcoat)
 * - Alloy wheels/Chrome -> restrained metallic
 * - Plastic/Interior -> moderately rough (no clearcoat)
 */
export function enhanceVehiclePbrMaterials(obj) {
  const upgradedMap = new Map();
  obj.traverse((child) => {
    if (!child.isMesh || !child.material) return;
    const meshName = (child.name || '').toLowerCase();
    const wasArray = Array.isArray(child.material);
    const mats = wasArray ? child.material : [child.material];

    const nextMats = mats.map((m) => {
      if (!m || !m.isMaterial) return m;
      if (upgradedMap.has(m)) return upgradedMap.get(m);

      const mName = (m.name || '').toLowerCase();
      let result = m;

      if (
        mName.includes('lampu') ||
        mName.includes('headlight') ||
        mName.includes('taillight') ||
        mName.includes('rear_light') ||
        mName.includes('rear light') ||
        meshName.includes('lamp')
      ) {
        m.roughness = 0.1;
        m.metalness = 0.08;
        if ('envMapIntensity' in m) m.envMapIntensity = 1.2;
        if ('clearcoat' in m) {
          m.clearcoat = 0.65;
          m.clearcoatRoughness = 0.06;
        }
      } else if (
        mName.includes('glass') ||
        mName.includes('window') ||
        mName.includes('windshield') ||
        mName.includes('kaca') ||
        mName.includes('translampu') ||
        mName.includes('mirror_all_cars') ||
        meshName.includes('window') ||
        meshName.includes('kaca') ||
        (m.transparent && m.opacity < 0.92)
      ) {
        m.roughness = 0.08;
        m.metalness = 0.1;
        if ('envMapIntensity' in m) m.envMapIntensity = 1.15;
        if ('clearcoat' in m) {
          m.clearcoat = 0.25;
          m.clearcoatRoughness = 0.06;
        }
      } else if (
        mName.includes('tire') ||
        mName.includes('tyre') ||
        mName.includes('rubber') ||
        mName.includes('ban_material') ||
        meshName.includes('tire') ||
        meshName.includes('tyre')
      ) {
        m.roughness = 0.88;
        m.metalness = 0.04;
        if ('envMapIntensity' in m) m.envMapIntensity = 0.22;
        if ('clearcoat' in m) m.clearcoat = 0;
      } else if (
        meshName.includes('inside') ||
        meshName.includes('seat') ||
        meshName.includes('steer') ||
        meshName.includes('roofint') ||
        mName.includes('leather')
      ) {
        m.roughness = 0.78;
        m.metalness = 0.05;
        if ('envMapIntensity' in m) m.envMapIntensity = 0.28;
        if ('clearcoat' in m) m.clearcoat = 0;
      } else if (
        mName.includes('body') ||
        mName.includes('paint') ||
        mName.includes('id28_painted_metal') ||
        meshName.includes('paint')
      ) {
        result = upgradeToPhysicalPaint(m);
      } else if (
        mName.includes('plastic') ||
        mName.includes('black80') ||
        mName.includes('black100') ||
        mName.includes('black_d1') ||
        mName === 'blac' ||
        mName === 'dark' ||
        meshName.includes('grill') ||
        mName.includes('trim') ||
        mName.includes('frame')
      ) {
        m.roughness = 0.64;
        m.metalness = 0.12;
        if ('envMapIntensity' in m) m.envMapIntensity = 0.42;
        if ('clearcoat' in m) m.clearcoat = 0;
      } else if (
        mName.includes('chrome') ||
        mName.includes('alloy') ||
        mName.includes('rim') ||
        mName.includes('brake_disk') ||
        mName.includes('diamond_plate') ||
        mName.includes('knalpot') ||
        meshName.includes('rim')
      ) {
        const isChrome = mName.includes('chrome');
        m.metalness = isChrome ? 0.88 : 0.82;
        m.roughness = isChrome ? 0.22 : 0.28;
        if ('envMapIntensity' in m) m.envMapIntensity = isChrome ? 0.92 : 0.85;
        if ('clearcoat' in m) m.clearcoat = 0;
      } else if (!m.transparent && (m.roughness ?? 0.5) < 0.55) {
        result = upgradeToPhysicalPaint(m);
      }

      upgradedMap.set(m, result);
      return result;
    });

    child.material = wasArray ? nextMats : nextMats[0];
  });
}
