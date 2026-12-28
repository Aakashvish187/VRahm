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
export function normalizeVehicleClone(sourceObj, targetLength, castShadow = true) {
  const obj = sourceObj.clone(true);
  obj.position.set(0, 0, 0);
  obj.rotation.set(0, 0, 0);
  obj.scale.set(1, 1, 1);

  const box1 = new THREE.Box3().setFromObject(obj);
  const size1 = new THREE.Vector3();
  box1.getSize(size1);
  if (size1.x > size1.z) {
    obj.rotation.y = Math.PI / 2;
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
    }
  });

  return obj;
}
