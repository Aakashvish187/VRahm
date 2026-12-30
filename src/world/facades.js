import * as THREE from 'three';

// One texture tile = 12.8 m of wall x 3 floors (3.2 m each), so windows come out at real size.
const TILE_W = 12.8;
const TILE_H = 9.6;
const PX = 40; // pixels per metre

function canvas() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 384;
  return [c, c.getContext('2d')];
}

function toTexture(c) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  // ExtrudeGeometry side UVs are (metres along wall, 1 - height), hence the negative V repeat
  t.repeat.set(1 / TILE_W, -1 / TILE_H);
  t.offset.set(0, 1 / TILE_H);
  t.anisotropy = 8;
  return t;
}

let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

function plaster(x, color) {
  x.fillStyle = color;
  x.fillRect(0, 0, 512, 384);
  for (let i = 0; i < 2200; i++) {
    x.fillStyle = rnd() > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(60,45,30,0.05)';
    x.fillRect(rnd() * 512, rnd() * 384, 2 + rnd() * 5, 2 + rnd() * 9);
  }
}

function glass(x, px, py, w, h) {
  const g = x.createLinearGradient(px, py, px + w, py + h);
  g.addColorStop(0, '#8fa9bd');
  g.addColorStop(0.45, '#38505f');
  g.addColorStop(1, '#1f2e39');
  x.fillStyle = g;
  x.fillRect(px, py, w, h);
}

function residential(wall, trim, balconyEvery) {
  const [c, x] = canvas();
  const [ec, e] = canvas();
  e.fillStyle = '#000';
  e.fillRect(0, 0, 512, 384);
  plaster(x, wall);
  const bay = 3.2 * PX;
  for (let f = 0; f < 3; f++) {
    const top = f * 128;
    x.fillStyle = trim; // floor slab band and its shadow
    x.fillRect(0, top, 512, 9);
    x.fillStyle = 'rgba(30,22,14,0.28)';
    x.fillRect(0, top + 9, 512, 5);
    for (let b = 0; b < 4; b++) {
      const left = b * bay;
      const balcony = balconyEvery && b % balconyEvery === 0;
      const wx = left + (balcony ? 18 : 30);
      const ww = balcony ? 92 : 68;
      const wy = top + 34;
      const wh = balcony ? 92 : 58;
      x.fillStyle = 'rgba(30,22,14,0.35)'; // chhajja (sunshade) shadow
      x.fillRect(wx - 6, wy - 4, ww + 12, 12);
      x.fillStyle = trim;
      x.fillRect(wx - 8, wy - 11, ww + 16, 9);
      glass(x, wx, wy, ww, wh);
      x.strokeStyle = '#e9e6df';
      x.lineWidth = 3;
      x.strokeRect(wx, wy, ww, wh);
      x.fillStyle = '#e9e6df';
      x.fillRect(wx + ww / 2 - 1, wy, 3, wh);
      if (rnd() < 0.35) {
        x.fillStyle = ['#c9a98a', '#d8d2c2', '#8fa5a0'][(rnd() * 3) | 0]; // curtain
        x.fillRect(wx + 3, wy + 3, ww * 0.3, wh - 6);
      }
      if (balcony) {
        x.fillStyle = 'rgba(25,25,28,0.25)';
        x.fillRect(left + 8, top + 118, bay - 16, 10);
        x.fillStyle = '#3d4248'; // MS railing
        x.fillRect(left + 8, top + 88, bay - 16, 5);
        for (let r = left + 12; r < left + bay - 10; r += 9) x.fillRect(r, top + 90, 2, 30);
        x.fillStyle = trim;
        x.fillRect(left + 6, top + 118, bay - 12, 7);
      } else {
        x.fillStyle = trim; // sill
        x.fillRect(wx - 5, wy + wh, ww + 10, 6);
        if (rnd() < 0.4) {
          x.fillStyle = '#d9dcdd'; // split-AC outdoor unit
          x.fillRect(wx + 8, wy + wh + 9, 38, 20);
          x.fillStyle = '#6d7377';
          x.beginPath();
          x.arc(wx + 34, wy + wh + 19, 7, 0, Math.PI * 2);
          x.fill();
          x.fillStyle = 'rgba(70,55,40,0.18)'; // drip stain
          x.fillRect(wx + 12, wy + wh + 29, 4, 20);
        }
      }
      if (rnd() < 0.3) {
        e.fillStyle = rnd() < 0.7 ? '#ffd38a' : '#cfe4ff';
        e.fillRect(wx, wy, ww, wh);
      }
    }
  }
  return [toTexture(c), toTexture(ec)];
}

function curtainWall(tint, frame) {
  const [c, x] = canvas();
  const [ec, e] = canvas();
  e.fillStyle = '#000';
  e.fillRect(0, 0, 512, 384);
  for (let f = 0; f < 3; f++) {
    for (let p = 0; p < 8; p++) {
      const g = x.createLinearGradient(p * 64, f * 128, p * 64 + 40, f * 128 + 128);
      g.addColorStop(0, tint[0]);
      g.addColorStop(0.5 + rnd() * 0.2, tint[1]);
      g.addColorStop(1, tint[2]);
      x.fillStyle = g;
      x.fillRect(p * 64, f * 128, 64, 128);
      if (rnd() < 0.22) {
        e.fillStyle = '#bcd9f2';
        e.fillRect(p * 64 + 3, f * 128 + 30, 58, 94);
      }
    }
    x.fillStyle = frame; // spandrel
    x.fillRect(0, f * 128, 512, 26);
    x.fillStyle = 'rgba(255,255,255,0.35)';
    x.fillRect(0, f * 128 + 26, 512, 3);
  }
  x.fillStyle = frame;
  for (let p = 0; p <= 8; p++) x.fillRect(p * 64 - 2, 0, 4, 384);
  return [toTexture(c), toTexture(ec)];
}

export function applyFacades(buildingMats) {
  const styles = [
    () => residential('#e6dccb', '#f6f1e6', 2),
    () => residential('#c98566', '#ead9c4', 4),
    () => curtainWall(['#d6e8f4', '#86acc8', '#587e9c'], '#9aa9b5'),
    () => residential('#d8d5cd', '#8d8880', 0),
    () => residential('#d9ae66', '#f1e4c8', 4),
    () => residential('#b9c4ae', '#eef0e6', 2),
    () => curtainWall(['#d3ebe2', '#7fb0a4', '#527c73'], '#9fada8'),
    () => residential('#d3b48c', '#efe2cc', 0),
  ];
  buildingMats.forEach((m, i) => {
    const [map, lit] = styles[i % styles.length]();
    const isGlass = i === 2 || i === 6;
    Object.assign(m, { map, emissiveMap: lit, normalMap: null, roughnessMap: null });
    m.color.set(0xffffff);
    m.roughness = isGlass ? 0.18 : 0.86;
    m.metalness = isGlass ? 0.22 : 0.02;
    m.envMapIntensity = isGlass ? 1.25 : 0.4;
    m.needsUpdate = true;
  });
}
