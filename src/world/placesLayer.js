import * as THREE from 'three';

const STYLE = [
  [/hospital|clinic|doctors|blood/i, '#c62828'],
  [/mandir|temple|gurudwara|haveli|gurukul|worship/i, '#e65100'],
  [/college|university|school|library|museum|gallery|arts/i, '#283593'],
  [/park|garden|water|lake|pitch/i, '#2e7d32'],
  [/mall|retail|commercial|supermarket|cinema/i, '#6a1b9a'],
  [/cafe|restaurant|fast_food|bakery|tea|kiosk|deli|beverages|hotel/i, '#8d4a12'],
];

/**
 * Multi-chunk OSM Places Layer (name signs + lightweight category markers)
 * supporting all expanded city chunks with distance-based visibility culling.
 */
export function createPlacesLayer(scene, places = [], findBuildingAt = null) {
  const group = new THREE.Group();
  group.name = 'vrahm-places-layer';
  scene.add(group);

  const signs = [];
  const texCache = new Map();
  const mats = new Map();
  const getMat = (c) => {
    if (!mats.has(c)) mats.set(c, new THREE.MeshStandardMaterial({ color: c, roughness: 0.7 }));
    return mats.get(c);
  };

  function makeSignSprite(text, color) {
    const key = `${color}:${text}`;
    let tex = texCache.get(key);
    if (!tex) {
      const c = document.createElement('canvas');
      c.width = 512;
      c.height = 96;
      const g = c.getContext('2d');
      g.fillStyle = color;
      g.fillRect(0, 0, 512, 96);
      g.strokeStyle = 'rgba(255,255,255,0.45)';
      g.lineWidth = 4;
      g.strokeRect(2, 2, 508, 92);
      g.fillStyle = '#fff';
      g.font = 'bold 34px system-ui, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(text, 256, 48, 480);
      tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      texCache.set(key, tex);
    }
    const s = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false })
    );
    s.scale.set(22, 4.1, 1);
    return s;
  }

  for (const p of places) {
    if (!p?.name) continue;
    const b = findBuildingAt?.(p.x, p.z);
    const h = b?.height ? Math.min(48, b.height) : 4;
    const kindKey = `${p.kind || ''} ${p.name}`;
    const style = STYLE.find((s) => s[0].test(kindKey));
    const color = style ? style[1] : '#37474f';

    const s = makeSignSprite(p.name, color);
    s.position.set(p.x, h + 5.5, p.z);
    s.visible = false;
    group.add(s);
    signs.push({ sprite: s, x: p.x, z: p.z });

    if (/hospital|clinic/i.test(p.kind || '')) {
      const m1 = new THREE.Mesh(new THREE.BoxGeometry(4.2, 1.2, 0.4), getMat(0xd32f2f));
      m1.position.set(p.x, h + 1.8, p.z);
      const m2 = new THREE.Mesh(new THREE.BoxGeometry(1.2, 4.2, 0.4), getMat(0xd32f2f));
      m2.position.set(p.x, h + 1.8, p.z);
      group.add(m1, m2);
    } else if (/mandir|temple|place_of_worship/i.test(kindKey)) {
      const shikhara = new THREE.Mesh(new THREE.ConeGeometry(2.6, 7.5, 8), getMat(0xf0e0c0));
      shikhara.position.set(p.x, h + 3.8, p.z);
      group.add(shikhara);
    }
  }

  function update(x, z, range = 280) {
    const rSq = range * range;
    for (let i = 0; i < signs.length; i++) {
      const it = signs[i];
      const dx = it.x - x;
      const dz = it.z - z;
      it.sprite.visible = dx * dx + dz * dz <= rSq;
    }
  }

  function nearest(x, z, max = 65) {
    let best = null;
    let bestSq = max * max;
    for (const p of places) {
      const dSq = (p.x - x) ** 2 + (p.z - z) ** 2;
      if (dSq < bestSq) {
        bestSq = dSq;
        best = p;
      }
    }
    return best;
  }

  return { group, update, nearest, list: places };
}
