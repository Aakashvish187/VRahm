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
  const scale = targetLength / Math.max(0.1, size2.z);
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
        // Fix overly dark/mirror PBR materials when no IBL envMap is present
        if (mName === 'Body') {
          child.material.metalness = 0.25;
          child.material.roughness = 0.32;
          if (opts.paintColor != null) {
            child.material.color.setHex(opts.paintColor);
          } else {
            child.material.color.setHex(0xd8dde4); // Metallic silver default
          }
        } else if (mName === 'Chrome') {
          child.material.metalness = 0.45;
          child.material.roughness = 0.35;
        }
      }
    }
  });

  return obj;
}
