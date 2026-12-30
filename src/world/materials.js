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

  let fSeed = 42;
  const fRand = () => (fSeed = (fSeed * 16807) % 2147483647) / 2147483647;
  const fPick = (arr) => arr[Math.floor(fRand() * arr.length)];

  function drawGlassPane(ctx, x, y, w, h) {
    const gr = ctx.createLinearGradient(x, y, x + w, y + h);
    gr.addColorStop(0, '#2c4152');
    gr.addColorStop(0.5, '#6f8da3');
    gr.addColorStop(1, '#263844');
    ctx.fillStyle = gr;
    ctx.fillRect(x, y, w, h);
  }

  function makePairedFacade(drawFn) {
    const litRects = [];
    const map = makeCanvasTexture(
      256,
      (ctx, s) => {
        drawFn(ctx, s, (x, y, w, h) => litRects.push([x, y, w, h]));
      },
      0.08,
      0.08,
      true
    );
    const glow = makeCanvasTexture(
      512,
      (ctx, s) => {
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, s, s);
        for (let a = 0; a < 4; a++) {
          for (let b = 0; b < 4; b++) {
            for (const [lx, ly, lw, lh] of litRects) {
              if (fRand() < 0.34) {
                ctx.fillStyle = fPick(['#ffd9a0', '#ffe9c4', '#cfe4ff']);
                ctx.fillRect(a * 128 + lx * 0.5, b * 128 + ly * 0.5, lw * 0.5, lh * 0.5);
              }
            }
          }
        }
      },
      0.02,
      0.02,
      true
    );
    return { map, glow };
  }

  const facadeIvory = makePairedFacade((ctx, s, lit) => {
    ctx.fillStyle = '#ebe3d5';
    ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 240; i++) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(130, 120, 106, 0.06)' : 'rgba(255, 250, 240, 0.07)';
      ctx.fillRect(fRand() * s, fRand() * s, 2 + fRand() * 8, 2 + fRand() * 14);
    }
    for (let y = 14; y < s; y += 44) {
      ctx.fillStyle = 'rgba(110, 102, 90, 0.32)';
      ctx.fillRect(0, y + 26, s, 5);
      for (let x = 12; x < s; x += 38) {
        drawGlassPane(ctx, x, y, 22, 24);
        lit(x, y, 22, 24);
        // Chhajja sunshade + drop shadow
        ctx.fillStyle = '#8a8278';
        ctx.fillRect(x - 2, y - 4, 26, 4);
        ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
        ctx.fillRect(x - 1, y, 24, 3);
        ctx.strokeStyle = 'rgba(240, 236, 228, 0.48)';
        ctx.lineWidth = 2;
        ctx.strokeRect(x, y, 22, 24);
      }
    }
  });

  const facadeGlass = makePairedFacade((ctx, s, lit) => {
    ctx.fillStyle = '#5f7e94';
    ctx.fillRect(0, 0, s, s);
    for (let y = 8; y < s; y += 36) {
      drawGlassPane(ctx, 0, y, s, 22);
      for (let x = 4; x < s; x += 32) {
        lit(x, y + 1, 24, 20);
      }
      ctx.fillStyle = 'rgba(25, 38, 48, 0.32)';
      ctx.fillRect(0, y + 22, s, 5);
    }
    ctx.fillStyle = 'rgba(200, 212, 220, 0.46)';
    for (let x = 0; x < s; x += 32) {
      ctx.fillRect(x, 0, 3, s);
    }
  });

  const facadeCommercial = makePairedFacade((ctx, s, lit) => {
    ctx.fillStyle = '#dfd6c5';
    ctx.fillRect(0, 0, s, s);
    for (let y = 10; y < s; y += 42) {
      ctx.fillStyle = 'rgba(52, 62, 72, 0.26)';
      ctx.fillRect(0, y + 28, s, 6);
      drawGlassPane(ctx, 6, y, s - 12, 26);
      for (let x = 10; x < s - 16; x += 48) {
        lit(x, y + 2, 38, 22);
      }
      ctx.fillStyle = 'rgba(232, 226, 214, 0.52)';
      for (let x = 6; x < s - 6; x += 48) {
        ctx.fillRect(x, y, 4, 26);
      }
    }
  });

  const facadeTerracotta = makePairedFacade((ctx, s, lit) => {
    ctx.fillStyle = '#e8dfd1';
    ctx.fillRect(0, 0, s, s);
    for (let y = 8; y < s; y += 44) {
      ctx.fillStyle = 'rgba(176, 98, 66, 0.55)';
      ctx.fillRect(0, y + 28, s, 8);
      for (let x = 10; x < s; x += 44) {
        drawGlassPane(ctx, x, y, 28, 24);
        lit(x, y, 28, 24);
        ctx.fillStyle = 'rgba(236, 230, 218, 0.72)';
        ctx.fillRect(x - 1, y + 24, 30, 4);
      }
    }
  });

  const roofTex = makeCanvasTexture(
    256,
    (ctx, s) => {
      ctx.fillStyle = '#c8c3b8';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 3200; i++) {
        ctx.fillStyle = i % 2 === 0 ? 'rgba(0,0,0,0.09)' : 'rgba(255,255,255,0.09)';
        ctx.fillRect(fRand() * s, fRand() * s, 1 + fRand() * 2, 1 + fRand() * 2);
      }
      for (let i = 0; i < 8; i++) {
        ctx.fillStyle = 'rgba(70,60,50,0.08)';
        ctx.fillRect(fRand() * 210, fRand() * 210, 20 + fRand() * 45, 12 + fRand() * 28);
      }
    },
    0.15,
    0.15,
    true
  );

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
      color: new THREE.Color(1.35, 1.2, 1.0), // neutral grey under the blue sky light
      roughness: 0.92,
      metalness: 0.02,
      envMapIntensity: 0.25,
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
      color: 0xcfc3ad,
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
      color: 0xc4c1b4,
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
        map: facadeIvory.map,
        normalMap: terrainMaps.stone.normalMap,
        normalScale: new THREE.Vector2(0.28, 0.28),
        roughnessMap: terrainMaps.stone.roughnessMap,
        color: 0xf3ead8,
        emissive: 0xffffff,
        emissiveMap: facadeIvory.glow,
        emissiveIntensity: 0.0,
        roughness: 0.84,
        metalness: 0.05,
        envMapIntensity: 0.55,
      }),
      new THREE.MeshStandardMaterial({
        map: facadeTerracotta.map,
        normalMap: terrainMaps.stone.normalMap,
        normalScale: new THREE.Vector2(0.32, 0.32),
        roughnessMap: terrainMaps.stone.roughnessMap,
        color: 0xe8b496,
        emissive: 0xffffff,
        emissiveMap: facadeTerracotta.glow,
        emissiveIntensity: 0.0,
        roughness: 0.84,
        metalness: 0.04,
        envMapIntensity: 0.5,
      }),
      new THREE.MeshStandardMaterial({
        map: facadeGlass.map,
        color: 0x89a9bd,
        emissive: 0xffffff,
        emissiveMap: facadeGlass.glow,
        emissiveIntensity: 0.0,
        roughness: 0.16,
        metalness: 0.54,
        envMapIntensity: 1.28,
      }),
      new THREE.MeshStandardMaterial({
        map: facadeCommercial.map,
        normalMap: terrainMaps.stone.normalMap,
        normalScale: new THREE.Vector2(0.25, 0.25),
        color: 0xd6d2c7,
        emissive: 0xffffff,
        emissiveMap: facadeCommercial.glow,
        emissiveIntensity: 0.0,
        roughness: 0.72,
        metalness: 0.14,
        envMapIntensity: 0.75,
      }),
      new THREE.MeshStandardMaterial({
        map: facadeCommercial.map,
        normalMap: terrainMaps.stone.normalMap,
        normalScale: new THREE.Vector2(0.25, 0.25),
        color: 0xe3b868,
        emissive: 0xffffff,
        emissiveMap: facadeCommercial.glow,
        emissiveIntensity: 0.0,
        roughness: 0.74,
        metalness: 0.12,
        envMapIntensity: 0.72,
      }),
      new THREE.MeshStandardMaterial({
        map: facadeIvory.map,
        normalMap: terrainMaps.stone.normalMap,
        normalScale: new THREE.Vector2(0.28, 0.28),
        roughnessMap: terrainMaps.stone.roughnessMap,
        color: 0x9ec0a4,
        emissive: 0xffffff,
        emissiveMap: facadeIvory.glow,
        emissiveIntensity: 0.0,
        roughness: 0.85,
        metalness: 0.04,
        envMapIntensity: 0.52,
      }),
      new THREE.MeshStandardMaterial({
        map: facadeGlass.map,
        color: 0x62a392,
        emissive: 0xffffff,
        emissiveMap: facadeGlass.glow,
        emissiveIntensity: 0.0,
        roughness: 0.16,
        metalness: 0.54,
        envMapIntensity: 1.28,
      }),
      new THREE.MeshStandardMaterial({
        map: facadeIvory.map,
        normalMap: terrainMaps.stone.normalMap,
        normalScale: new THREE.Vector2(0.3, 0.3),
        roughnessMap: terrainMaps.stone.roughnessMap,
        color: 0xe6d3b3,
        emissive: 0xffffff,
        emissiveMap: facadeIvory.glow,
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
      map: roofTex,
      color: 0xc2bdb2,
      normalMap: terrainMaps.stone.normalMap,
      normalScale: new THREE.Vector2(0.35, 0.35),
      roughnessMap: terrainMaps.stone.roughnessMap,
      roughness: 0.94,
      metalness: 0.04,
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
