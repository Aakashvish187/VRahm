import fs from 'fs';
import readline from 'readline';

async function run() {
  const bodakdev = JSON.parse(fs.readFileSync('public/data/bodakdev.json', 'utf8'));
  const nodes = new Map();
  const osmBuildings = [];
  const osmRoads = [];
  const osmPois = [];

  let curType = null;
  let curId = null;
  let curNds = [];
  let curTags = {};
  let curLat = 0;
  let curLon = 0;

  const rl = readline.createInterface({
    input: fs.createReadStream('C:/Users/Aakash/Downloads/map.osm', { encoding: 'utf8' }),
    crlfDelay: Infinity,
  });

  for await (const line of rl) {
    const s = line.trim();
    if (s.startsWith('<node ')) {
      const id = s.match(/id="([^"]+)"/)?.[1];
      const lat = parseFloat(s.match(/lat="([^"]+)"/)?.[1]);
      const lon = parseFloat(s.match(/lon="([^"]+)"/)?.[1]);
      if (id && !isNaN(lat) && !isNaN(lon)) {
        nodes.set(id, [lat, lon]);
        if (!s.endsWith('/>')) {
          curType = 'node';
          curId = id;
          curLat = lat;
          curLon = lon;
          curTags = {};
        }
      }
    } else if (s.startsWith('<way ')) {
      curType = 'way';
      curId = s.match(/id="([^"]+)"/)?.[1];
      curNds = [];
      curTags = {};
    } else if (curType === 'way' && s.startsWith('<nd ')) {
      const ref = s.match(/ref="([^"]+)"/)?.[1];
      if (ref) curNds.push(ref);
    } else if (curType && s.startsWith('<tag ')) {
      const k = s.match(/k="([^"]+)"/)?.[1];
      const v = s.match(/v="([^"]+)"/)?.[1];
      if (k) curTags[k] = v;
    } else if (s === '</node>') {
      if (curTags.name) {
        osmPois.push({ id: curId, lat: curLat, lon: curLon, name: curTags.name, tags: curTags });
      }
      curType = null;
    } else if (s === '</way>') {
      if (curNds.length > 0) {
        let sumLat = 0;
        let sumLon = 0;
        let cnt = 0;
        for (const r of curNds) {
          const pt = nodes.get(r);
          if (pt) {
            sumLat += pt[0];
            sumLon += pt[1];
            cnt++;
          }
        }
        if (cnt > 0) {
          const lat = sumLat / cnt;
          const lon = sumLon / cnt;
          if (curTags.building) osmBuildings.push({ id: 'way/' + curId, lat, lon, tags: curTags });
          else if (curTags.highway) osmRoads.push({ id: 'way/' + curId, lat, lon, tags: curTags });
        }
      }
      curType = null;
    }
  }

  console.log(
    'Parsed map.osm -> nodes:',
    nodes.size,
    'buildings:',
    osmBuildings.length,
    'roads:',
    osmRoads.length,
    'named POIs:',
    osmPois.length
  );

  // Exact origin calibrated from Bodakdev Fire Station & Rajpath Club (<1m residual)
  const bestLatScale = 110742;
  const lat0 = 23.036497;
  const lon0 = 72.512598;
  const mPerLon = 111320 * Math.cos((lat0 * Math.PI) / 180);

  // Spatial hash for osmBuildings (50m cells in local X, Y)
  const bGrid = new Map();
  for (const b of osmBuildings) {
    const bx = (b.lon - lon0) * mPerLon;
    const by = (b.lat - lat0) * bestLatScale;
    b.x = bx;
    b.y = by;
    const key = Math.floor(bx / 50) + ',' + Math.floor(by / 50);
    if (!bGrid.has(key)) bGrid.set(key, []);
    bGrid.get(key).push(b);
  }

  let matchedBldgs = 0;
  let namedBldgs = 0;
  let addrBldgs = 0;
  let webBldgs = 0;
  let phoneBldgs = 0;
  const bMeta = bodakdev.b.map(([, flat]) => {
    let sx = 0;
    let sy = 0;
    const n = flat.length / 2;
    for (let i = 0; i < flat.length; i += 2) {
      sx += flat[i];
      sy += flat[i + 1];
    }
    const cx = sx / n;
    const cy = sy / n;
    const gi = Math.floor(cx / 50);
    const gj = Math.floor(cy / 50);
    let best = null;
    let bestD = 25 * 25;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const list = bGrid.get(gi + dx + ',' + (gj + dy));
        if (!list) continue;
        for (const cand of list) {
          const d = (cand.x - cx) ** 2 + (cand.y - cy) ** 2;
          if (d < bestD) {
            bestD = d;
            best = cand;
          }
        }
      }
    }
    if (!best) return null;
    matchedBldgs++;
    const t = best.tags;
    if (t.name) namedBldgs++;
    const addr = [t['addr:housenumber'], t['addr:street'], t['addr:suburb'] || t['addr:city']]
      .filter(Boolean)
      .join(', ');
    if (addr) addrBldgs++;
    const web = t.website || t['contact:website'] || '';
    if (web) webBldgs++;
    const phone = t.phone || t['contact:phone'] || '';
    if (phone) phoneBldgs++;
    return {
      osmId: best.id,
      name: t.name || '',
      addr,
      type: t.building || '',
      shop: t.shop || '',
      office: t.office || '',
      website: web,
      phone,
    };
  });

  // Match roads
  const rGrid = new Map();
  for (const r of osmRoads) {
    r.x = (r.lon - lon0) * mPerLon;
    r.y = (r.lat - lat0) * 110742;
    const key = Math.floor(r.x / 100) + ',' + Math.floor(r.y / 100);
    if (!rGrid.has(key)) rGrid.set(key, []);
    rGrid.get(key).push(r);
  }
  let matchedRoads = 0;
  let namedRoads = 0;
  let bridgeRoads = 0;
  let tunnelRoads = 0;
  let onewayRoads = 0;
  let serviceRoads = 0;
  const rMeta = bodakdev.r.map(([, flat]) => {
    let sx = 0;
    let sy = 0;
    const n = flat.length / 2;
    for (let i = 0; i < flat.length; i += 2) {
      sx += flat[i];
      sy += flat[i + 1];
    }
    const cx = sx / n;
    const cy = sy / n;
    const gi = Math.floor(cx / 100);
    const gj = Math.floor(cy / 100);
    let best = null;
    let bestD = 45 * 45;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const list = rGrid.get(gi + dx + ',' + (gj + dy));
        if (!list) continue;
        for (const cand of list) {
          const d = (cand.x - cx) ** 2 + (cand.y - cy) ** 2;
          if (d < bestD) {
            bestD = d;
            best = cand;
          }
        }
      }
    }
    if (!best) return null;
    matchedRoads++;
    const t = best.tags;
    if (t.name) namedRoads++;
    if (t.bridge) bridgeRoads++;
    if (t.tunnel) tunnelRoads++;
    if (t.oneway === 'yes') onewayRoads++;
    if (t.highway === 'service' || t.service) serviceRoads++;
    return {
      osmId: best.id,
      name: t.name || '',
      highway: t.highway || '',
      oneway: t.oneway || '',
      service: t.service || '',
      bridge: t.bridge || '',
      tunnel: t.tunnel || '',
      layer: t.layer || '',
      maxspeed: t.maxspeed || '',
    };
  });

  fs.writeFileSync(
    'public/data/bodakdev_osm_meta.json',
    JSON.stringify({ origin: { lat0, lon0 }, bMeta, rMeta })
  );
  console.log(
    'Buildings matched:',
    matchedBldgs + '/' + bodakdev.b.length,
    '| named:',
    namedBldgs,
    '| addr:',
    addrBldgs,
    '| website:',
    webBldgs,
    '| phone:',
    phoneBldgs
  );
  console.log(
    'Roads matched:',
    matchedRoads + '/' + bodakdev.r.length,
    '| named:',
    namedRoads,
    '| bridge:',
    bridgeRoads,
    '| tunnel:',
    tunnelRoads,
    '| oneway:',
    onewayRoads,
    '| service:',
    serviceRoads
  );
}

run();
