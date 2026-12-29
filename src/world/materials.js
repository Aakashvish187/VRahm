import * as THREE from 'three';

function makeCanvasTexture(size, drawFn, repeatX = 1, repeatY = 1) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  drawFn(ctx, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Creates shared PBR materials with lightweight procedural textures
 * for roads, sidewalks, buildings, greenery, and water.
 */
export function createCityMaterials() {
  const asphaltTex = makeCanvasTexture(512, (ctx, s) => {
    ctx.fillStyle = '#33383e';
    ctx.fillRect(0, 0, s, s);
    // Subtle dark tyre-track wear bands
    ctx.fillStyle = 'rgba(22, 25, 29, 0.25)';
    ctx.fillRect(s * 0.18, 0, s * 0.16, s);
    ctx.fillRect(s * 0.66, 0, s * 0.16, s);
    for (let i = 0; i < 4200; i++) {
      const x = Math.random() * s;
      const y = Math.random() * s;
      const v = 42 + ((Math.random() * 28) | 0);
      ctx.fillStyle = `rgb(${v},${v + 2},${v + 4})`;
      ctx.fillRect(x, y, 2, 2);
    }
  }, 1, 1);

  const facadeIvoryTex = makeCanvasTexture(128, (ctx, s) => {
    ctx.fillStyle = '#ebe3d5';
    ctx.fillRect(0, 0, s, s);
    for (let y = 10; y < s; y += 32) {
      // Balcony / floor ledge strip
      ctx.fillStyle = 'rgba(110, 102, 90, 0.25)';
      ctx.fillRect(0, y + 18, s, 4);
      for (let x = 8; x < s; x += 26) {
        ctx.fillStyle = 'rgba(42, 58, 70, 0.42)';
        ctx.fillRect(x, y, 15, 16);
        ctx.fillStyle = 'rgba(215, 232, 242, 0.25)';
        ctx.fillRect(x + 2, y + 2, 5, 12);
      }
    }
  }, 0.08, 0.08);

  const facadeGlassTex = makeCanvasTexture(128, (ctx, s) => {
    ctx.fillStyle = '#6f8ea3';
    ctx.fillRect(0, 0, s, s);
    ctx.fillStyle = 'rgba(215, 236, 248, 0.35)';
    for (let y = 6; y < s; y += 24) {
      ctx.fillRect(0, y, s, 14);
    }
    ctx.fillStyle = 'rgba(30, 44, 56, 0.3)';
    for (let x = 0; x < s; x += 32) {
      ctx.fillRect(x, 0, 2, s);
    }
  }, 0.08, 0.08);

  return {
    ground: new THREE.MeshStandardMaterial({
      color: 0xd5cfbe,
      roughness: 0.95,
      metalness: 0.0,
    }),
    asphalt: new THREE.MeshStandardMaterial({
      map: asphaltTex,
      roughness: 0.88,
      metalness: 0.05,
    }),
    dirtRoad: new THREE.MeshStandardMaterial({
      color: 0x7e6450,
      roughness: 0.95,
      metalness: 0.0,
    }),
    sidewalk: new THREE.MeshStandardMaterial({
      color: 0xc2bdb0,
      roughness: 0.9,
      metalness: 0.0,
    }),
    laneMarking: new THREE.MeshBasicMaterial({
      color: 0xf4f1e6,
    }),
    greenery: new THREE.MeshStandardMaterial({
      color: 0x6f9e59,
      roughness: 0.92,
      metalness: 0.0,
    }),
    water: new THREE.MeshStandardMaterial({
      color: 0x4b8bb4,
      roughness: 0.2,
      metalness: 0.15,
    }),
    buildings: [
      new THREE.MeshStandardMaterial({
        map: facadeIvoryTex,
        color: 0xf3ead8,
        emissive: 0xffd58a,
        emissiveMap: facadeIvoryTex,
        emissiveIntensity: 0.0,
        roughness: 0.82,
        metalness: 0.05,
      }),
      new THREE.MeshStandardMaterial({
        map: facadeIvoryTex,
        color: 0xd9966e,
        emissive: 0xffd58a,
        emissiveMap: facadeIvoryTex,
        emissiveIntensity: 0.0,
        roughness: 0.85,
        metalness: 0.04,
      }),
      new THREE.MeshStandardMaterial({
        map: facadeGlassTex,
        color: 0x89a9bd,
        emissive: 0x99c9e8,
        emissiveMap: facadeGlassTex,
        emissiveIntensity: 0.0,
        roughness: 0.3,
        metalness: 0.4,
      }),
      new THREE.MeshStandardMaterial({
        map: facadeIvoryTex,
        color: 0xd6d2c7,
        emissive: 0xffd58a,
        emissiveMap: facadeIvoryTex,
        emissiveIntensity: 0.0,
        roughness: 0.85,
        metalness: 0.05,
      }),
      new THREE.MeshStandardMaterial({
        map: facadeIvoryTex,
        color: 0xe3b868,
        emissive: 0xffd58a,
        emissiveMap: facadeIvoryTex,
        emissiveIntensity: 0.0,
        roughness: 0.82,
        metalness: 0.06,
      }),
      new THREE.MeshStandardMaterial({
        map: facadeIvoryTex,
        color: 0x9ec0a4,
        emissive: 0xffd58a,
        emissiveMap: facadeIvoryTex,
        emissiveIntensity: 0.0,
        roughness: 0.84,
        metalness: 0.04,
      }),
      new THREE.MeshStandardMaterial({
        map: facadeGlassTex,
        color: 0x62a392,
        emissive: 0x99e8d4,
        emissiveMap: facadeGlassTex,
        emissiveIntensity: 0.0,
        roughness: 0.28,
        metalness: 0.42,
      }),
      new THREE.MeshStandardMaterial({
        map: facadeIvoryTex,
        color: 0xe6d3b3,
        emissive: 0xffd58a,
        emissiveMap: facadeIvoryTex,
        emissiveIntensity: 0.0,
        roughness: 0.86,
        metalness: 0.04,
      }),
    ],
    treeTrunk: new THREE.MeshStandardMaterial({
      color: 0x634832,
      roughness: 0.95,
    }),
    treeCanopy: new THREE.MeshStandardMaterial({
      color: 0x3b6e3c,
      roughness: 0.88,
    }),
    pole: new THREE.MeshStandardMaterial({
      color: 0x4e555b,
      roughness: 0.5,
      metalness: 0.6,
    }),
    lampGlow: new THREE.MeshBasicMaterial({
      color: 0xffe6a3,
    }),
    rooftop: new THREE.MeshStandardMaterial({
      color: 0x8f8a7e,
      roughness: 0.92,
      metalness: 0.05,
    }),
    divider: new THREE.MeshStandardMaterial({
      color: 0xd8b43c,
      roughness: 0.85,
      metalness: 0.05,
    }),
    waterTank: new THREE.MeshStandardMaterial({
      color: 0x2f86b8,
      roughness: 0.55,
      metalness: 0.1,
    }),
    podium: new THREE.MeshStandardMaterial({
      color: 0x3f464e,
      roughness: 0.72,
      metalness: 0.18,
    }),
  };
}
