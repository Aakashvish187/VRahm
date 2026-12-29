import * as THREE from 'three';
import { loadGlbOnce } from './vehicleModelLoader.js';

const STORAGE_KEY = 'va_selected_character';

export const CHARACTER_CATALOG = [
  {
    id: 'bob',
    name: 'Bob Minifigure',
    url: '/models/characters/bob/bob_the_minifigure_.glb',
    tris: 7574,
    sizeLabel: '253 KB',
    rigged: false,
    heavy: false,
  },
  {
    id: 'deadpool',
    name: 'Deadpool Minifigure',
    url: '/models/characters/deadpool/lego_deadpool_minifigure.glb',
    tris: 4024,
    sizeLabel: '3.7 MB',
    rigged: false,
    heavy: false,
  },
  {
    id: 'flame-hero',
    name: 'Flame Hero Minifigure',
    url: '/models/characters/flame-hero/flame_hero_minifigure_-_free_3d_model.glb',
    tris: 34508,
    sizeLabel: '7.9 MB',
    rigged: false,
    heavy: false,
  },
  {
    id: 'spider-hero',
    name: 'Spider Hero Minifigure',
    url: '/models/characters/spider-hero/spider-hero_minifigure.glb',
    tris: 177016,
    sizeLabel: '22.9 MB',
    rigged: false,
    heavy: true,
  },
  {
    id: 'race-car-driver',
    name: 'Race Car Driver',
    url: '/models/characters/race-car-driver/lego_minifigue_race_car_driver.glb',
    tris: 1007570,
    sizeLabel: '27.4 MB',
    rigged: false,
    heavy: true,
  },
];

export function getSelectedCharacterId() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved && CHARACTER_CATALOG.some((c) => c.id === saved)) return saved;
  } catch {
    // Ignore
  }
  return 'bob';
}

export function setSelectedCharacterId(id) {
  if (!CHARACTER_CATALOG.some((c) => c.id === id)) return;
  try {
    localStorage.setItem(STORAGE_KEY, id);
  } catch {
    // Ignore
  }
}

/**
 * Loads and normalizes a character GLB to ~1.55m height, centered X/Z, grounded y=0.
 */
export async function loadCharacterClone(id, targetHeight = 1.55) {
  const def = CHARACTER_CATALOG.find((c) => c.id === id) || CHARACTER_CATALOG[0];
  const src = await loadGlbOnce(def.url);
  const obj = src.clone(true);
  obj.position.set(0, 0, 0);
  obj.rotation.set(0, 0, 0);
  obj.scale.set(1, 1, 1);

  const box1 = new THREE.Box3().setFromObject(obj);
  const size1 = new THREE.Vector3();
  box1.getSize(size1);
  const scale = targetHeight / Math.max(0.05, size1.y);
  obj.scale.setScalar(scale);

  const box2 = new THREE.Box3().setFromObject(obj);
  const center2 = new THREE.Vector3();
  box2.getCenter(center2);
  obj.position.set(-center2.x, -box2.min.y, -center2.z);

  obj.traverse((child) => {
    if (child.isMesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });

  const wrapper = new THREE.Group();
  wrapper.add(obj);
  return wrapper;
}
