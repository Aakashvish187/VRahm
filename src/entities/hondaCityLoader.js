import * as THREE from 'three';
import { enhanceVehiclePbrMaterials } from './vehicleModelLoader.js';

/**
 * Splits a merged tyre mesh (e.g. tyre_ban_Material_0) into 4 independent
 * quadrant wheel meshes (FL, FR, RL, RR) in normalized car space.
 * Returns null if any quadrant has 0 triangles so caller can fall back safely.
 */
export function splitMergedTyreMesh(tyreMesh, rootObj) {
  if (!tyreMesh?.geometry) return null;
  rootObj.updateMatrixWorld(true);
  tyreMesh.updateMatrixWorld(true);

  const srcGeo = tyreMesh.geometry;
  const posAttr = srcGeo.getAttribute('position');
  if (!posAttr) return null;
  const normAttr = srcGeo.getAttribute('normal');
  const uvAttr = srcGeo.getAttribute('uv');
  const indexAttr = srcGeo.getIndex();

  // Transform vertices from tyreMesh local space into rootObj (normalized car) space
  const invRoot = new THREE.Matrix4().copy(rootObj.matrixWorld).invert();
  const toCarSpace = new THREE.Matrix4().multiplyMatrices(invRoot, tyreMesh.matrixWorld);
  const normalMat = new THREE.Matrix3().getNormalMatrix(toCarSpace);

  const buckets = {
    FL: { pos: [], norm: [], uv: [] },
    FR: { pos: [], norm: [], uv: [] },
    RL: { pos: [], norm: [], uv: [] },
    RR: { pos: [], norm: [], uv: [] },
  };

  const triCount = indexAttr ? Math.floor(indexAttr.count / 3) : Math.floor(posAttr.count / 3);
  const v0 = new THREE.Vector3();
  const v1 = new THREE.Vector3();
  const v2 = new THREE.Vector3();
  const nTmp = new THREE.Vector3();

  const readVert = (idx, out) => out.fromBufferAttribute(posAttr, idx).applyMatrix4(toCarSpace);

  for (let t = 0; t < triCount; t++) {
    const i0 = indexAttr ? indexAttr.getX(t * 3) : t * 3;
    const i1 = indexAttr ? indexAttr.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = indexAttr ? indexAttr.getX(t * 3 + 2) : t * 3 + 2;

    readVert(i0, v0);
    readVert(i1, v1);
    readVert(i2, v2);

    const cx = (v0.x + v1.x + v2.x) / 3;
    const cz = (v0.z + v1.z + v2.z) / 3;
    const key = (cz >= 0 ? 'F' : 'R') + (cx >= 0 ? 'L' : 'R');
    const b = buckets[key];

    b.pos.push(v0.x, v0.y, v0.z, v1.x, v1.y, v1.z, v2.x, v2.y, v2.z);

    if (normAttr) {
      for (const idx of [i0, i1, i2]) {
        nTmp.fromBufferAttribute(normAttr, idx).applyMatrix3(normalMat).normalize();
        b.norm.push(nTmp.x, nTmp.y, nTmp.z);
      }
    }
    if (uvAttr) {
      for (const idx of [i0, i1, i2]) {
        b.uv.push(uvAttr.getX(idx), uvAttr.getY(idx));
      }
    }
  }

  for (const k of ['FL', 'FR', 'RL', 'RR']) {
    if (buckets[k].pos.length < 9) return null;
  }

  const sharedMat = Array.isArray(tyreMesh.material)
    ? tyreMesh.material[0].clone()
    : tyreMesh.material.clone();
  sharedMat.roughness = 0.78;
  sharedMat.metalness = 0.08;

  const result = {};
  for (const k of ['FL', 'FR', 'RL', 'RR']) {
    const b = buckets[k];
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
    if (b.norm.length === b.pos.length) {
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(b.norm, 3));
    } else {
      geo.computeVertexNormals();
    }
    if (b.uv.length) {
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
    }
    geo.computeBoundingBox();
    const center = new THREE.Vector3();
    geo.boundingBox.getCenter(center);
    geo.translate(-center.x, -center.y, -center.z);

    const wheelMesh = new THREE.Mesh(geo, sharedMat);
    wheelMesh.castShadow = true;
    wheelMesh.receiveShadow = true;
    wheelMesh.name = `HondaCity_Wheel_${k}`;

    const spinGroup = new THREE.Group();
    spinGroup.add(wheelMesh);

    const steerPivot = new THREE.Group();
    steerPivot.position.copy(center);
    steerPivot.add(spinGroup);

    result[k] = { steerPivot, spinGroup, center };
  }

  return result;
}

/**
 * Dedicated Honda City 2017 GLB normalizer & wheel/material repair:
 * 1. Removes oversized baked 'shadow' plane (196x229 units) BEFORE Box3 scaling
 * 2. Orients +Z forward via frontLampGlass/frontLamp
 * 3. Scales to 4.50m sedan length & grounds tires at y = 0
 * 4. Fixes Body metallic PBR & Kaca translucent glass
 * 5. Splits merged tyre_ban_Material_0 into 4 independent FL/FR/RL/RR wheels
 */
export function buildRepairedHondaCity(sourceScene, paintColor = 0xd8dde4) {
  const obj = sourceScene.clone(true);
  obj.position.set(0, 0, 0);
  obj.rotation.set(0, 0, 0);
  obj.scale.set(1, 1, 1);

  // 1. Remove the giant 196x229 'shadow' plane that broke Box3 scaling
  const toRemove = [];
  obj.traverse((child) => {
    if (child.name === 'shadow' || child.name === 'shadow_shadow_1Material_0') {
      toRemove.push(child);
    }
  });
  for (const r of toRemove) {
    r.parent?.remove(r);
  }

  // 2. Orient length along Z and front (+Z) via frontLampGlass/frontLamp
  const box1 = new THREE.Box3().setFromObject(obj);
  const size1 = new THREE.Vector3();
  box1.getSize(size1);
  if (size1.x > size1.z) {
    obj.rotation.y = Math.PI / 2;
  }
  obj.updateMatrixWorld(true);
  const frontNode = obj.getObjectByName('frontLampGlass') || obj.getObjectByName('frontLamp');
  if (frontNode) {
    const fBox = new THREE.Box3().setFromObject(frontNode);
    const fCenter = new THREE.Vector3();
    fBox.getCenter(fCenter);
    if (fCenter.z < 0) obj.rotation.y += Math.PI;
  }

  // 3. Scale to 4.50m Honda City sedan length & ground tires at y = 0
  const box2 = new THREE.Box3().setFromObject(obj);
  const size2 = new THREE.Vector3();
  box2.getSize(size2);
  const scale = 4.5 / Math.max(0.1, size2.z);
  obj.scale.setScalar(scale);

  const box3 = new THREE.Box3().setFromObject(obj);
  const center3 = new THREE.Vector3();
  box3.getCenter(center3);
  obj.position.set(-center3.x, -box3.min.y, -center3.z);
  obj.updateMatrixWorld(true);

  // 4. Repair materials (Body paint, Kaca glass, Chrome, Rear brake lamp)
  let rearLampMat = null;
  const bodyMats = [];
  obj.traverse((child) => {
    if (child.isMesh && child.material) {
      child.castShadow = true;
      child.receiveShadow = true;
      child.material = child.material.clone();
      const mName = child.material.name || '';
      if (mName === 'Body') {
        child.material.metalness = 0.28;
        child.material.roughness = 0.30;
        child.material.color.setHex(paintColor ?? 0xd8dde4);
        bodyMats.push(child.material);
      } else if (mName === 'Kaca') {
        child.material.transparent = true;
        child.material.opacity = 0.56;
        child.material.color.setHex(0x16222c);
        child.material.roughness = 0.12;
        child.material.metalness = 0.1;
      } else if (mName === 'Chrome') {
        child.material.metalness = 0.55;
        child.material.roughness = 0.30;
      } else if (child.name.includes('rearLamp')) {
        rearLampMat = child.material;
      }
    }
  });

  // 5. Split merged tyre mesh into 4 independent FL/FR/RL/RR wheels
  const wrapper = new THREE.Group();
  wrapper.add(obj);
  enhanceVehiclePbrMaterials(wrapper);

  // Refresh bodyMats references after MeshPhysicalMaterial upgrade
  bodyMats.length = 0;
  wrapper.traverse((child) => {
    if (child.isMesh && child.material?.name === 'Body') {
      bodyMats.push(child.material);
    }
  });
  wrapper.updateMatrixWorld(true);

  const tyreMesh = obj.getObjectByName('tyre_ban_Material_0');
  const splitWheels = splitMergedTyreMesh(tyreMesh, wrapper);
  const wheels = [];
  const frontSteerPivots = [];

  if (splitWheels) {
    tyreMesh.visible = false;
    for (const k of ['FL', 'FR', 'RL', 'RR']) {
      const w = splitWheels[k];
      wrapper.add(w.steerPivot);
      wheels.push(w.spinGroup);
      if (k === 'FL' || k === 'FR') {
        frontSteerPivots.push(w.steerPivot);
      }
    }
  }

  return {
    root: wrapper,
    wheels,
    frontSteerPivots,
    bodyMats,
    rearLampMat,
    hasSplitWheels: Boolean(splitWheels),
  };
}
