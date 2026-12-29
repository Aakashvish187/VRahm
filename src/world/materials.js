import * as THREE from 'three';
import { createTerrainSurfaceMaps } from '../graphics/materials/TerrainDisplacement.js';

function makeCanvasTexture(size, drawFn, repeatX = 1, repeatY = 1, isSRGB = true) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  drawFn(ctx, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  if (isSRGB) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeAsphaltPbrTextures(size = 512) {
  // Deterministic PRNG so textures look crisp & consistent across loads
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // Build seamless heightfield + organic puddle mask for normal, roughness & color variation
  const height = new Float32Array(size * size);
  const puddleMask = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const ny = (y / size) * Math.PI * 2;
    for (let x = 0; x < size; x++) {
      const nx = (x / size) * Math.PI * 2;
      // Seamless low-freq undulation + tyre wear ruts along U (x)
      const wear = Math.exp(-Math.pow((y / size) - 0.28, 2) * 95) + Math.exp(-Math.pow((y / size) - 0.72, 2) * 95);
      const macro = Math.sin(nx * 2 + Math.cos(ny * 2)) * 0.15 + Math.cos(ny * 3 - nx) * 0.1;
      const basin =
        Math.sin(nx * 1 + ny * 2) * 0.35 +
        Math.cos(nx * 2 - ny * 1 + 1.1) * 0.32 +
        Math.sin(nx * 3 + ny * 3) * 0.16;
      const grain = (rand() - 0.5) * 0.65;
      height[y * size + x] = 0.5 + macro + grain - wear * 0.18;
      // Organic puddle basins biased slightly toward road shoulders & wear ruts
      const rawPuddle = (0.35 - basin) * 0.9 + wear * 0.22;
      puddleMask[y * size + x] = Math.max(0, Math.min(1, rawPuddle));
    }
  }

  const baseRgb = new Uint8ClampedArray(size * size * 3);
  const colorTex = makeCanvasTexture(size, (ctx, s) => {
    ctx.fillStyle = '#363b42';
    ctx.fillRect(0, 0, s, s);
    // Subtle Ahmedabad roadside dust near outer road edges (top/bottom of U-aligned strip)
    const edgeGradTop = ctx.createLinearGradient(0, 0, 0, s * 0.09);
    edgeGradTop.addColorStop(0, 'rgba(138, 124, 102, 0.32)');
    edgeGradTop.addColorStop(1, 'rgba(138, 124, 102, 0.0)');
    ctx.fillStyle = edgeGradTop;
    ctx.fillRect(0, 0, s, s * 0.09);
    const edgeGradBot = ctx.createLinearGradient(0, s * 0.91, 0, s);
    edgeGradBot.addColorStop(0, 'rgba(138, 124, 102, 0.0)');
    edgeGradBot.addColorStop(1, 'rgba(138, 124, 102, 0.32)');
    ctx.fillStyle = edgeGradBot;
    ctx.fillRect(0, s * 0.91, s, s * 0.09);
    // Tyre wear bands
    ctx.fillStyle = 'rgba(22, 25, 29, 0.24)';
    ctx.fillRect(0, s * 0.21, s, s * 0.14);
    ctx.fillRect(0, s * 0.65, s, s * 0.14);
    // Seamless asphalt patch repairs
    ctx.fillStyle = 'rgba(36, 40, 46, 0.55)';
    ctx.fillRect(s * 0.12, s * 0.42, s * 0.22, s * 0.14);
    ctx.fillStyle = 'rgba(66, 70, 76, 0.35)';
    ctx.fillRect(s * 0.62, s * 0.08, s * 0.18, s * 0.11);
    // Fine aggregate speckle
    for (let i = 0; i < 6500; i++) {
      const x = rand() * s;
      const y = rand() * s;
      const v = 40 + ((rand() * 34) | 0);
      ctx.fillStyle = `rgb(${v},${v + 2},${v + 4})`;
      ctx.fillRect(x, y, 2, 2);
    }
    // Subtle tar crack lines
    ctx.strokeStyle = 'rgba(18, 20, 23, 0.45)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(s * 0.1, s * 0.48);
    ctx.lineTo(s * 0.28, s * 0.51);
    ctx.lineTo(s * 0.39, s * 0.46);
    ctx.stroke();

    const img = ctx.getImageData(0, 0, s, s);
    for (let i = 0; i < s * s; i++) {
      baseRgb[i * 3] = img.data[i * 4];
      baseRgb[i * 3 + 1] = img.data[i * 4 + 1];
      baseRgb[i * 3 + 2] = img.data[i * 4 + 2];
    }
  }, 1, 1, true);

  let roughCtx = null;
  let roughImg = null;
  const roughTex = makeCanvasTexture(size, (ctx, s) => {
    roughCtx = ctx;
    roughImg = ctx.createImageData(s, s);
  }, 1, 1, false);

  function updateAsphaltWetnessTex(wetness = 0) {
    if (!roughCtx || !roughImg) return;
    const w = Math.max(0, Math.min(1, wetness));
    for (let i = 0; i < size * size; i++) {
      const yNorm = ((i / size) | 0) / size;
      const wear = Math.exp(-Math.pow(yNorm - 0.28, 2) * 95) + Math.exp(-Math.pow(yNorm - 0.72, 2) * 95);
      const dryVal = Math.max(175, Math.min(248, 242 - wear * 42 + (height[i] - 0.5) * 26));
      let val = dryVal;
      if (w > 0.01) {
        const pm = puddleMask[i];
        // Puddle centers reach ~0.06 (15/255), damp asphalt ~0.50 (128/255), dry high ridges ~0.82
        const puddleWeight = Math.max(0, Math.min(1, (pm - (0.65 - w * 0.35)) * 3.2));
        const wetTarget = puddleWeight > 0.5 ? 16 : 128 + (1 - pm) * 75;
        val = dryVal + (wetTarget - dryVal) * w;
      }
      const b = Math.max(14, Math.min(250, Math.round(val)));
      const p = i * 4;
      roughImg.data[p] = b;
      roughImg.data[p + 1] = b;
      roughImg.data[p + 2] = b;
      roughImg.data[p + 3] = 255;
    }
    roughCtx.putImageData(roughImg, 0, 0);
    roughTex.needsUpdate = true;
  }
  updateAsphaltWetnessTex(0);

  const normalTex = makeCanvasTexture(size, (ctx, s) => {
    const img = ctx.createImageData(s, s);
    const strength = 2.2;
    for (let y = 0; y < s; y++) {
      const ym = (y - 1 + s) % s;
      const yp = (y + 1) % s;
      for (let x = 0; x < s; x++) {
        const xm = (x - 1 + s) % s;
        const xp = (x + 1) % s;
        const dx = (height[y * s + xp] - height[y * s + xm]) * strength;
        const dy = (height[yp * s + x] - height[ym * s + x]) * strength;
        const inv = 1 / Math.hypot(dx, dy, 1);
        const p = (y * s + x) * 4;
        img.data[p] = Math.round((-dx * inv * 0.5 + 0.5) * 255);
        img.data[p + 1] = Math.round((-dy * inv * 0.5 + 0.5) * 255);
        img.data[p + 2] = Math.round((inv * 0.5 + 0.5) * 255);
        img.data[p + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }, 1, 1, false);

  return { colorTex, roughTex, normalTex, updateAsphaltWetnessTex };
}

function makeWornPaintAlphaTex(size = 128) {
  return makeCanvasTexture(size, (ctx, s) => {
    ctx.fillStyle = '#e8e8e8';
    ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 420; i++) {
      const x = ((i * 73) % s);
      const y = ((i * 137) % s);
      ctx.fillStyle = i % 3 === 0 ? '#777777' : '#b8b8b8';
      ctx.fillRect(x, y, 2, 2);
    }
  }, 2, 2, false);
}

/**
 * Creates shared PBR materials with lightweight procedural textures
 * for roads, sidewalks, buildings, greenery, and water.
 */
export function createCityMaterials() {
  const { colorTex: asphaltTex, roughTex: asphaltRoughTex, normalTex: asphaltNormalTex, updateAsphaltWetnessTex } =
    makeAsphaltPbrTextures(512);
  const wornPaintAlpha = makeWornPaintAlphaTex(128);

  const curbTex = makeCanvasTexture(128, (ctx, s) => {
    ctx.fillStyle = '#e8e4d8';
    ctx.fillRect(0, 0, s / 2, s);
    ctx.fillStyle = '#2b2e33';
    ctx.fillRect(s / 2, 0, s / 2, s);
  }, 1, 1, true);

  const arrowTex = makeCanvasTexture(128, (ctx, s) => {
    ctx.clearRect(0, 0, s, s);
    ctx.fillStyle = '#f4f1e6';
    // Straight + slight turn lane arrow pointing +X
    ctx.fillRect(s * 0.14, s * 0.44, s * 0.52, s * 0.12);
    ctx.beginPath();
    ctx.moveTo(s * 0.62, s * 0.24);
    ctx.lineTo(s * 0.92, s * 0.5);
    ctx.lineTo(s * 0.62, s * 0.76);
    ctx.closePath();
    ctx.fill();
  }, 1, 1, true);

  const sidewalkTex = makeCanvasTexture(256, (ctx, s) => {
    ctx.fillStyle = '#c4bfb2';
    ctx.fillRect(0, 0, s, s);
    // Subtle paver block tonal variation + mortar seams
    for (let y = 0; y < s; y += 32) {
      const off = ((y / 32) % 2) * 16;
      for (let x = -16; x < s; x += 32) {
        const shade = ((x * 13 + y * 29) % 18) - 9;
        ctx.fillStyle = `rgb(${194 + shade}, ${189 + shade}, ${176 + shade})`;
        ctx.fillRect(x + off + 1, y + 1, 30, 30);
      }
    }
    ctx.strokeStyle = 'rgba(70, 68, 62, 0.35)';
    ctx.lineWidth = 2;
    for (let y = 0; y < s; y += 32) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(s, y); ctx.stroke();
      const off = ((y / 32) % 2) * 16;
      for (let x = off; x < s; x += 32) {
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + 32); ctx.stroke();
      }
    }
  }, 0.35, 0.35, true);

  const brickTex = makeCanvasTexture(256, (ctx, s) => {
    ctx.fillStyle = '#a85d44';
    ctx.fillRect(0, 0, s, s);
    for (let y = 0; y < s; y += 16) {
      ctx.fillStyle = 'rgba(220, 212, 198, 0.35)';
      ctx.fillRect(0, y, s, 2);
      const off = ((y / 16) % 2) * 20;
      for (let x = off; x < s; x += 40) {
        ctx.fillStyle = 'rgba(220, 212, 198, 0.3)';
        ctx.fillRect(x, y, 2, 16);
      }
    }
  }, 0.14, 0.14, true);

  const facadeIvoryTex = makeCanvasTexture(256, (ctx, s) => {
    ctx.fillStyle = '#ebe3d5';
    ctx.fillRect(0, 0, s, s);
    // Subtle plaster variation + vertical weathering streaks
    for (let i = 0; i < 160; i++) {
      const wx = (i * 53) % s;
      const wy = (i * 97) % s;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(130, 120, 106, 0.06)' : 'rgba(255, 250, 240, 0.07)';
      ctx.fillRect(wx, wy, 10, 18);
    }
    for (let y = 14; y < s; y += 44) {
      ctx.fillStyle = 'rgba(110, 102, 90, 0.3)';
      ctx.fillRect(0, y + 26, s, 5);
      for (let x = 12; x < s; x += 38) {
        ctx.fillStyle = 'rgba(28, 42, 54, 0.64)';
        ctx.fillRect(x, y, 22, 24);
        ctx.fillStyle = 'rgba(215, 232, 242, 0.34)';
        ctx.fillRect(x + 3, y + 3, 7, 18);
        // Window mullion & chhajja shadow
        ctx.fillStyle = 'rgba(20, 24, 28, 0.25)';
        ctx.fillRect(x - 1, y - 3, 24, 3);
        ctx.strokeStyle = 'rgba(240, 236, 228, 0.48)';
        ctx.lineWidth = 2;
        ctx.strokeRect(x, y, 22, 24);
      }
    }
  }, 0.08, 0.08, true);

  const facadeGlassTex = makeCanvasTexture(256, (ctx, s) => {
    ctx.fillStyle = '#68879c';
    ctx.fillRect(0, 0, s, s);
    for (let y = 8; y < s; y += 36) {
      ctx.fillStyle = 'rgba(215, 236, 248, 0.4)';
      ctx.fillRect(0, y, s, 22);
      ctx.fillStyle = 'rgba(25, 38, 48, 0.28)';
      ctx.fillRect(0, y + 22, s, 5);
    }
    ctx.fillStyle = 'rgba(24, 36, 46, 0.46)';
    for (let x = 0; x < s; x += 32) {
      ctx.fillRect(x, 0, 3, s);
    }
  }, 0.08, 0.08, true);

  const facadeCommercialTex = makeCanvasTexture(256, (ctx, s) => {
    ctx.fillStyle = '#dfd6c5';
    ctx.fillRect(0, 0, s, s);
    for (let y = 10; y < s; y += 42) {
      ctx.fillStyle = 'rgba(52, 62, 72, 0.24)';
      ctx.fillRect(0, y + 28, s, 6);
      ctx.fillStyle = 'rgba(42, 66, 84, 0.72)';
      ctx.fillRect(6, y, s - 12, 26);
      ctx.fillStyle = 'rgba(218, 238, 250, 0.34)';
      ctx.fillRect(10, y + 3, s - 20, 10);
      ctx.fillStyle = 'rgba(232, 226, 214, 0.5)';
      for (let x = 6; x < s - 6; x += 48) {
        ctx.fillRect(x, y, 4, 26);
      }
    }
  }, 0.08, 0.08, true);

  const facadeTerracottaTex = makeCanvasTexture(256, (ctx, s) => {
    ctx.fillStyle = '#e8dfd1';
    ctx.fillRect(0, 0, s, s);
    for (let y = 8; y < s; y += 44) {
      // Warm terracotta/sandstone floor band
      ctx.fillStyle = 'rgba(176, 98, 66, 0.55)';
      ctx.fillRect(0, y + 28, s, 8);
      // Recessed balcony/window bays
      for (let x = 10; x < s; x += 44) {
        ctx.fillStyle = 'rgba(26, 36, 46, 0.68)';
        ctx.fillRect(x, y, 28, 24);
        ctx.fillStyle = 'rgba(205, 226, 238, 0.36)';
        ctx.fillRect(x + 3, y + 3, 10, 18);
        ctx.fillStyle = 'rgba(236, 230, 218, 0.7)';
        ctx.fillRect(x - 1, y + 24, 30, 4);
      }
    }
  }, 0.08, 0.08, true);

  const terrainMaps = createTerrainSurfaceMaps();

  const mats = {
    ground: new THREE.MeshStandardMaterial({
      color: 0xd5cfbe,
      normalMap: terrainMaps.ground.normalMap,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughnessMap: terrainMaps.ground.roughnessMap,
      roughness: 0.95,
      metalness: 0.0,
    }),
    asphalt: new THREE.MeshStandardMaterial({
      map: asphaltTex,
      normalMap: asphaltNormalTex,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughnessMap: asphaltRoughTex,
      roughness: 0.92,
      metalness: 0.06,
      envMapIntensity: 0.55,
    }),
    dirtRoad: new THREE.MeshStandardMaterial({
      color: 0x7e6450,
      normalMap: terrainMaps.dirt.normalMap,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughnessMap: terrainMaps.dirt.roughnessMap,
      roughness: 0.95,
      metalness: 0.0,
    }),
    sidewalk: new THREE.MeshStandardMaterial({
      map: sidewalkTex,
      normalMap: terrainMaps.stone.normalMap,
      normalScale: new THREE.Vector2(0.3, 0.3),
      roughnessMap: terrainMaps.stone.roughnessMap,
      roughness: 0.88,
      metalness: 0.02,
    }),
    brick: new THREE.MeshStandardMaterial({
      map: brickTex,
      normalMap: terrainMaps.stone.normalMap,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 0.86,
      metalness: 0.03,
    }),
    aluminum: new THREE.MeshStandardMaterial({
      color: 0xc2c8cf,
      roughness: 0.32,
      metalness: 0.78,
      envMapIntensity: 0.85,
    }),
    wood: new THREE.MeshStandardMaterial({
      color: 0x7a5638,
      roughness: 0.82,
      metalness: 0.02,
    }),
    marble: new THREE.MeshStandardMaterial({
      color: 0xf2eee6,
      roughness: 0.35,
      metalness: 0.05,
      envMapIntensity: 0.75,
    }),
    shopGlow: new THREE.MeshStandardMaterial({
      color: 0x4b7088,
      emissive: 0xffd185,
      emissiveIntensity: 0.12,
      roughness: 0.25,
      metalness: 0.35,
    }),
    curb: new THREE.MeshStandardMaterial({
      map: curbTex,
      roughness: 0.85,
      metalness: 0.05,
    }),
    laneMarking: new THREE.MeshBasicMaterial({
      color: 0xf4f1e6,
      alphaMap: wornPaintAlpha,
      transparent: true,
      opacity: 0.94,
    }),
    yellowMarking: new THREE.MeshBasicMaterial({
      color: 0xe8b93c,
      alphaMap: wornPaintAlpha,
      transparent: true,
      opacity: 0.92,
    }),
    arrowMarking: new THREE.MeshBasicMaterial({
      map: arrowTex,
      transparent: true,
      depthWrite: false,
    }),
    ironCover: new THREE.MeshStandardMaterial({
      color: 0x3b4046,
      roughness: 0.55,
      metalness: 0.65,
    }),
    reflector: new THREE.MeshStandardMaterial({
      color: 0xffc845,
      emissive: 0xffa820,
      emissiveIntensity: 0.45,
      roughness: 0.25,
      metalness: 0.3,
    }),
    barrier: new THREE.MeshStandardMaterial({
      color: 0xd4d8dc,
      roughness: 0.45,
      metalness: 0.55,
    }),
    greenery: new THREE.MeshStandardMaterial({
      color: 0x6f9e59,
      normalMap: terrainMaps.greenery.normalMap,
      normalScale: new THREE.Vector2(0.5, 0.5),
      roughnessMap: terrainMaps.greenery.roughnessMap,
      roughness: 0.92,
      metalness: 0.0,
    }),
    water: new THREE.MeshStandardMaterial({
      color: 0x4b8bb4,
      roughness: 0.18,
      metalness: 0.22,
      envMapIntensity: 1.15,
    }),
    buildings: [
      new THREE.MeshStandardMaterial({
        map: facadeIvoryTex,
        normalMap: terrainMaps.stone.normalMap,
        normalScale: new THREE.Vector2(0.28, 0.28),
        roughnessMap: terrainMaps.stone.roughnessMap,
        color: 0xf3ead8,
        emissive: 0xffd58a,
        emissiveMap: facadeIvoryTex,
        emissiveIntensity: 0.0,
        roughness: 0.84,
        metalness: 0.05,
        envMapIntensity: 0.55,
      }),
      new THREE.MeshStandardMaterial({
        map: facadeTerracottaTex,
        normalMap: terrainMaps.stone.normalMap,
        normalScale: new THREE.Vector2(0.32, 0.32),
        roughnessMap: terrainMaps.stone.roughnessMap,
        color: 0xe8b496,
        emissive: 0xffd58a,
        emissiveMap: facadeTerracottaTex,
        emissiveIntensity: 0.0,
        roughness: 0.84,
        metalness: 0.04,
        envMapIntensity: 0.5,
      }),
      new THREE.MeshStandardMaterial({
        map: facadeGlassTex,
        color: 0x89a9bd,
        emissive: 0x99c9e8,
        emissiveMap: facadeGlassTex,
        emissiveIntensity: 0.0,
        roughness: 0.22,
        metalness: 0.52,
        envMapIntensity: 1.28,
      }),
      new THREE.MeshStandardMaterial({
        map: facadeCommercialTex,
        normalMap: terrainMaps.stone.normalMap,
        normalScale: new THREE.Vector2(0.25, 0.25),
        color: 0xd6d2c7,
        emissive: 0xffd58a,
        emissiveMap: facadeCommercialTex,
        emissiveIntensity: 0.0,
        roughness: 0.72,
        metalness: 0.14,
        envMapIntensity: 0.75,
      }),
      new THREE.MeshStandardMaterial({
        map: facadeCommercialTex,
        normalMap: terrainMaps.stone.normalMap,
        normalScale: new THREE.Vector2(0.25, 0.25),
        color: 0xe3b868,
        emissive: 0xffd58a,
        emissiveMap: facadeCommercialTex,
        emissiveIntensity: 0.0,
        roughness: 0.74,
        metalness: 0.12,
        envMapIntensity: 0.72,
      }),
      new THREE.MeshStandardMaterial({
        map: facadeIvoryTex,
        normalMap: terrainMaps.stone.normalMap,
        normalScale: new THREE.Vector2(0.28, 0.28),
        roughnessMap: terrainMaps.stone.roughnessMap,
        color: 0x9ec0a4,
        emissive: 0xffd58a,
        emissiveMap: facadeIvoryTex,
        emissiveIntensity: 0.0,
        roughness: 0.85,
        metalness: 0.04,
        envMapIntensity: 0.52,
      }),
      new THREE.MeshStandardMaterial({
        map: facadeGlassTex,
        color: 0x62a392,
        emissive: 0x99e8d4,
        emissiveMap: facadeGlassTex,
        emissiveIntensity: 0.0,
        roughness: 0.2,
        metalness: 0.52,
        envMapIntensity: 1.28,
      }),
      new THREE.MeshStandardMaterial({
        map: facadeIvoryTex,
        normalMap: terrainMaps.stone.normalMap,
        normalScale: new THREE.Vector2(0.3, 0.3),
        roughnessMap: terrainMaps.stone.roughnessMap,
        color: 0xe6d3b3,
        emissive: 0xffd58a,
        emissiveMap: facadeIvoryTex,
        emissiveIntensity: 0.0,
        roughness: 0.86,
        metalness: 0.04,
        envMapIntensity: 0.52,
      }),
    ],
    treeTrunk: new THREE.MeshStandardMaterial({
      color: 0x634832,
      roughness: 0.95,
    }),
    treeCanopy: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      normalMap: terrainMaps.greenery.normalMap,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 0.88,
      metalness: 0.0,
      envMapIntensity: 0.35,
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
      normalMap: terrainMaps.stone.normalMap,
      normalScale: new THREE.Vector2(0.35, 0.35),
      roughnessMap: terrainMaps.stone.roughnessMap,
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

  let wetFactor = 0;
  let lastTexWet = -1;
  const dryAsphaltCol = new THREE.Color(0xffffff);
  const wetAsphaltCol = new THREE.Color(0xbbc2ca);

  function setWetFactor(factor) {
    const f = Math.max(0, Math.min(1, Number(factor) || 0));
    if (Math.abs(f - wetFactor) < 0.005) return;
    wetFactor = f;
    const a = mats.asphalt;
    if (!a) return;
    a.color.copy(dryAsphaltCol).lerp(wetAsphaltCol, f);
    // Keep scalar roughness=1.0 so per-texel roughTex (0.06 puddles, 0.50 damp, 0.95 dry) drives PBR variation
    a.roughness = 1.0;
    a.metalness = THREE.MathUtils.lerp(0.06, 0.14, f);
    a.envMapIntensity = THREE.MathUtils.lerp(0.55, 1.38, f);
    const ns = THREE.MathUtils.lerp(0.55, 0.34, f);
    a.normalScale.set(ns, ns);
    if (Math.abs(f - lastTexWet) >= 0.08 || (f === 0 && lastTexWet !== 0)) {
      lastTexWet = f;
      updateAsphaltWetnessTex(f);
    }
  }

  return {
    ...mats,
    isWetMode: () => wetFactor > 0.35,
    getWetness: () => wetFactor,
    setWetFactor,
    setWetMode(enabled) {
      setWetFactor(enabled ? 1 : 0);
    },
  };
}
