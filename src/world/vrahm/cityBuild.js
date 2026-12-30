// VRAHM city generator — engine-agnostic (no DOM, no Three.js).
// World frame: +X east, +Y up, +Z south. Source coordinates are never moved.
export const ORIGIN_LAT = 23.036497, ORIGIN_LNG = 72.512598;
const M_LAT = 110742, M_LNG = 111320 * Math.cos(ORIGIN_LAT * Math.PI / 180);
export const CHUNK = 350;
export const L = { PLAIN:0, ASPHALT:1, APT:2, GLASS:3, COMM:4, SHOP:5, ROOF:6, PAVER:7, GROUND:8, SIGN:9, HOUSE:10, WATER:11, GRASS:12, RAIL:13, CONCRETE:14, LAMP:15, LEAF:16 };
export const LANDMARKS = {
  '366277291': { name:'The Grand Bhagwati', glb:'models/landmarks/grand-bhagwati/model_lod0.glb' },
  '366473370': { name:'Rajpath Club', glb:'models/landmarks/rajpath-club/model_lod0.glb' },
  '366427999': { name:'Acropolis Mall', glb:'models/landmarks/acropolis-mall/model_lod0.glb' },
  '366616742': { name:'ISCON Mega Mall', glb:'models/landmarks/iscon-mega-mall/model_lod0.glb' },
  '1006797249': { name:'Shivalik Shilp', glb:'models/landmarks/shivalik-shilp/model_lod0.glb' },
};
export const ISKCON = { name:'ISKCON Temple', x:-594, z:1041, glb:'models/landmarks/iskcon/iskcon_ahmedabad_lod0.glb' };

export function kitToVrahm(x, z, o) {
  const lon = o.lon + x / o.mPerDegLon, lat = o.lat - z / o.mPerDegLat;
  return [(lon - ORIGIN_LNG) * M_LNG, -(lat - ORIGIN_LAT) * M_LAT];
}
const hash = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// ---------- mesh accumulation ----------
class Mesh {
  constructor() { this.cap = 3000; this.n = 0; this.pos = new Float32Array(this.cap*3); this.nor = new Int8Array(this.cap*4); this.uv = new Float32Array(this.cap*2); this.col = new Uint8Array(this.cap*4); }
  grow() { const c = this.cap*2; for (const [k,s] of [['pos',3],['nor',4],['uv',2],['col',4]]) { const a = new this[k].constructor(c*s); a.set(this[k]); this[k] = a; } this.cap = c; }
  v(p, n, u, v, c, l) { if (this.n >= this.cap) this.grow(); const i = this.n++; this.pos.set(p, i*3); this.nor[i*4]=n[0]*127; this.nor[i*4+1]=n[1]*127; this.nor[i*4+2]=n[2]*127; this.uv[i*2]=u; this.uv[i*2+1]=v; this.col[i*4]=c[0]; this.col[i*4+1]=c[1]; this.col[i*4+2]=c[2]; this.col[i*4+3]=l; }
  // counter-clockwise front faces, oriented to agree with n
  tri(a,b,c,n,ua,ub,uc,col,l) {
    const ux=b[0]-a[0],uy=b[1]-a[1],uz=b[2]-a[2],vx=c[0]-a[0],vy=c[1]-a[1],vz=c[2]-a[2];
    const d=(uy*vz-uz*vy)*n[0]+(uz*vx-ux*vz)*n[1]+(ux*vy-uy*vx)*n[2];
    this.v(a,n,ua[0],ua[1],col,l); if (d>=0) { this.v(b,n,ub[0],ub[1],col,l); this.v(c,n,uc[0],uc[1],col,l); } else { this.v(c,n,uc[0],uc[1],col,l); this.v(b,n,ub[0],ub[1],col,l); }
  }
  quad(a,b,c,d,n,uv,col,l) { this.tri(a,b,c,n,uv[0],uv[1],uv[2],col,l); this.tri(a,c,d,n,uv[0],uv[2],uv[3],col,l); }
  trimmed() { const r={ count:this.n, pos:this.pos.slice(0,this.n*3), nor:this.nor.slice(0,this.n*4), uv:this.uv.slice(0,this.n*2), col:this.col.slice(0,this.n*4) }; this.pos=this.nor=this.uv=this.col=null; return r; }
}
const UV0 = [[0,0],[1,0],[1,1],[0,1]];
// oriented box: centre (cx,cz), base y, half-width along (dx,dz), height, half-depth across
function box(m, cx, y, cz, dx, dz, hw, h, hd, col, l=L.PLAIN, top=true) {
  const px=-dz, pz=dx;
  const P=(a,b,yy)=>[cx+dx*hw*a+px*hd*b, yy, cz+dz*hw*a+pz*hd*b];
  const c=[[-1,-1],[1,-1],[1,1],[-1,1]], ns=[[-px,0,-pz],[dx,0,dz],[px,0,pz],[-dx,0,-dz]];
  for (let i=0;i<4;i++) { const a=c[i], b=c[(i+1)%4]; m.quad(P(a[0],a[1],y),P(b[0],b[1],y),P(b[0],b[1],y+h),P(a[0],a[1],y+h),ns[i],UV0,col,l); }
  if (top) m.quad(P(-1,-1,y+h),P(1,-1,y+h),P(1,1,y+h),P(-1,1,y+h),[0,1,0],UV0,col,l);
}
export function cylinder(m, cx, y, cz, r, h, col, l=L.PLAIN, seg=8, r2=r) {
  for (let i=0;i<seg;i++) { const a=i/seg*2*Math.PI, b=(i+1)/seg*2*Math.PI, mid=(a+b)/2;
    m.quad([cx+Math.cos(a)*r,y,cz+Math.sin(a)*r],[cx+Math.cos(b)*r,y,cz+Math.sin(b)*r],[cx+Math.cos(b)*r2,y+h,cz+Math.sin(b)*r2],[cx+Math.cos(a)*r2,y+h,cz+Math.sin(a)*r2],[Math.cos(mid),0,Math.sin(mid)],UV0,col,l);
    m.tri([cx,y+h,cz],[cx+Math.cos(a)*r2,y+h,cz+Math.sin(a)*r2],[cx+Math.cos(b)*r2,y+h,cz+Math.sin(b)*r2],[0,1,0],UV0[0],UV0[1],UV0[2],col,l); }
}

// ---------- polygons ----------
const area = p => { let s=0; for (let i=0;i<p.length;i++) { const a=p[i], b=p[(i+1)%p.length]; s+=a[0]*b[1]-b[0]*a[1]; } return s/2; };
export function inPoly(x,z,p) { let c=false; for (let i=0,j=p.length-1;i<p.length;j=i++) { const a=p[i],b=p[j]; if ((a[1]>z)!==(b[1]>z) && x<(b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0]) c=!c; } return c; }
function earcut(p) {
  const idx=[...p.keys()]; if (area(p)<0) idx.reverse();
  const out=[], cr=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
  let guard=0;
  while (idx.length>3 && guard++<2000) {
    let done=false;
    for (let i=0;i<idx.length;i++) {
      const i0=idx[(i+idx.length-1)%idx.length], i1=idx[i], i2=idx[(i+1)%idx.length];
      const a=p[i0],b=p[i1],c=p[i2];
      if (cr(a,b,c)<=0) continue;
      if (idx.some(k=>k!==i0&&k!==i1&&k!==i2&&cr(a,b,p[k])>=0&&cr(b,c,p[k])>=0&&cr(c,a,p[k])>=0)) continue;
      out.push([i0,i1,i2]); idx.splice(i,1); done=true; break;
    }
    if (!done) { out.push([idx[0],idx[1],idx[2]]); idx.splice(1,1); }
  }
  if (idx.length===3) out.push(idx.slice());
  return out;
}
function cap(m, p, y, col, l, scale=8) { for (const t of earcut(p)) { const [a,b,c]=t.map(i=>p[i]); m.tri([a[0],y,a[1]],[b[0],y,b[1]],[c[0],y,c[1]],[0,1,0],[a[0]/scale,a[1]/scale],[b[0]/scale,b[1]/scale],[c[0]/scale,c[1]/scale],col,l); } }
function clean(p) { const o=[]; for (const q of p) if (!o.length || Math.hypot(q[0]-o[o.length-1][0], q[1]-o[o.length-1][1])>0.3) o.push(q); if (o.length>2 && Math.hypot(o[0][0]-o.at(-1)[0], o[0][1]-o.at(-1)[1])<0.3) o.pop(); return o; }

// ---------- data loading ----------
export function loadData(D) {
  const o = D.kit_places.origin, K=(x,z)=>kitToVrahm(x,z,o);
  const pairs = a => { const r=[]; for (let i=0;i<a.length;i+=2) r.push([a[i], -a[i+1]]); return r; };
  const roads = D.roads.map(r=>({ id:r.id, name:r.name, cls:r.highway||'unclassified', w:r.w, oneway:r.oneway, bridge:!!r.bridge, tunnel:!!r.tunnel, layer:r.layer, src:'core', pts:pairs(r.pts) }));
  const buildings = new Map();
  for (const b of D.buildings) { const id=b.id.split('/')[1]; buildings.set(id, { id, name:b.name, type:b.type, h:b.h, est: Math.abs(b.h-9)<0.01, src:'core', poly:clean(pairs(b.pts)) }); }
  let shared=0, upgraded=0;
  for (const b of D.kit_buildings) {
    const ex=buildings.get(b.id);
    if (ex) { shared++; if (ex.est && !b.heightEstimated) { ex.h=b.h; ex.est=false; upgraded++; } if (ex.type==='yes') ex.type=b.kind; ex.src='both'; continue; }
    buildings.set(b.id, { id:b.id, name:b.name, type:b.kind, h:b.h, est:b.heightEstimated, src:'kit', poly:clean(b.poly.map(p=>K(p[0],p[1]))) });
  }
  const out = { roads, kitRoads: D.kit_roads.map(s=>{ const a=K(s.x0,s.z0), b=K(s.x1,s.z1); return { id:s.id, name:s.name, w:s.w, a, b, y0:s.y0, y1:s.y1 }; }),
    buildings:[...buildings.values()], stats:{shared,upgraded}, green:D.green.greenery.map(pairs).map(clean), water:D.green.water.map(pairs).map(clean),
    places:[...D.pois.map(p=>({name:p.name,x:p.x,z:p.z})), ...D.kit_places.places.map(p=>{const q=K(p.x,p.z); return {name:p.name,x:q[0],z:q[1]};})] };
  if (D.osm) mergeOsm(out, D.osm);
  return out;
}

// Extra OpenStreetMap export (see ingest.py). Existing geometry wins; the export only adds what is missing.
const WIDTH={trunk:15,trunk_link:6,primary:14,primary_link:6,secondary:10,secondary_link:6,tertiary:10,tertiary_link:6,residential:6,unclassified:6,living_street:6,service:6,footway:2,path:2,pedestrian:6};
function mergeOsm(d, O) {
  const byId=new Map(d.buildings.map(b=>[b.id,b])), st=Object.assign(d.stats,{osmAdded:0,osmHeights:0,osmDuplicates:0,osmRoads:0,osmWater:0,osmGreen:0,osmTrees:0});
  const cen=p=>[p.reduce((s,q)=>s+q[0],0)/p.length, p.reduce((s,q)=>s+q[1],0)/p.length];
  const G=new Grid(60); for (const b of d.buildings) if (b.poly.length>2) { const c=cen(b.poly); G.addSeg({a:c,b:c,c,p:b.poly}); }
  for (const b of O.buildings) {
    const h = b.height || (b.levels ? b.levels*3.2 : null), ex=byId.get(b.id);
    if (ex) { if (ex.est && h) { ex.h=h; ex.est=false; st.osmHeights++; } if (!ex.name && b.name) ex.name=b.name; if (ex.type==='yes') ex.type=b.type; continue; }
    const poly=clean(b.poly); if (poly.length<3) continue; const c=cen(poly);
    // same building mapped under a new id
    if (G.near(c[0],c[1],40).some(o=>inPoly(c[0],c[1],o.p)||inPoly(o.c[0],o.c[1],poly))) { st.osmDuplicates++; continue; }
    d.buildings.push({ id:b.id, name:b.name, type:b.type, h:h||9, est:!h, src:'osm', poly }); st.osmAdded++;
  }
  // roads: keep only ways that are not already present in either source
  const RG=new Grid(50);
  for (const r of d.roads) for (let i=0;i<r.pts.length-1;i++) RG.addSeg({a:r.pts[i],b:r.pts[i+1]});
  for (const k of d.kitRoads) RG.addSeg({a:k.a,b:k.b});
  const have=new Set(d.roads.map(r=>r.id)), fresh=[];
  for (const r of O.roads) {
    if (have.has(r.id) || r.area || !(r.highway in WIDTH) || r.pts.length<2) continue;
    let n=0, cov=0; for (let i=0;i<r.pts.length-1;i++) { const a=r.pts[i], b=r.pts[i+1], l=Math.hypot(b[0]-a[0],b[1]-a[1]); for (let t=0;t<=l;t+=8) { const x=a[0]+(b[0]-a[0])*t/(l||1), z=a[1]+(b[1]-a[1])*t/(l||1); n++; if (RG.near(x,z,12).some(s=>distSeg(x,z,s.a,s.b).d<8)) cov++; } }
    if (cov/n > 0.6) continue;
    fresh.push({ id:r.id, name:r.name, cls:r.highway, w:WIDTH[r.highway], oneway:r.oneway, bridge:r.bridge, tunnel:r.tunnel, layer:r.layer, src:'osm', pts:r.pts });
  }
  d.roads.push(...fresh); st.osmRoads=fresh.length;
  const isNew=(list,p)=>{ const c=cen(p); return !list.some(q=>{ const e=cen(q); return Math.hypot(c[0]-e[0],c[1]-e[1])<25; }); };
  for (const w of O.water) if (isNew(d.water,w.poly)) { d.water.push(clean(w.poly)); st.osmWater++; }
  const kinds=d.green.map(()=>'park');
  for (const g of O.green) if (isNew(d.green,g.poly)) { d.green.push(clean(g.poly)); kinds.push(g.kind); st.osmGreen++; }
  d.greenKind=kinds; d.trees=O.trees; st.osmTrees=O.trees.length;
}

// ---------- road graph ----------
const CARRIAGE = c => !['footway','path','pedestrian'].includes(c);
const MAJOR = c => /trunk|primary|secondary/.test(c);
function buildRoads(data) {
  // core polylines, chaining flyover ways to get an (estimated) ramp profile
  const segs=[]; const DECK=6, RAMP=110;
  const ends=new Map(); const key=p=>p[0].toFixed(0)+','+p[1].toFixed(0);
  for (const r of data.roads) if (r.bridge && r.layer>0) for (const p of [r.pts[0], r.pts.at(-1)]) ends.set(key(p),(ends.get(key(p))||0)+1);
  for (const r of data.roads) {
    const elevated = r.bridge && r.layer>0;
    let len=0; const acc=[0]; for (let i=1;i<r.pts.length;i++) acc.push(len+=Math.hypot(r.pts[i][0]-r.pts[i-1][0], r.pts[i][1]-r.pts[i-1][1]));
    const free0 = elevated && ends.get(key(r.pts[0]))<2, free1 = elevated && ends.get(key(r.pts.at(-1)))<2;
    const ramp = Math.min(RAMP, len*0.4);
    const ys = d => { if (!elevated) return 0; let t=1; if (free0) t=Math.min(t,d/ramp); if (free1) t=Math.min(t,(len-d)/ramp); t=Math.max(0,t); return DECK*t*t*(3-2*t); };
    for (let i=0;i<r.pts.length-1;i++) {
      const a=r.pts[i], b=r.pts[i+1], l=acc[i+1]-acc[i]; if (l<0.5) continue;
      const n = elevated ? Math.ceil(l/14) : 1;
      for (let k=0;k<n;k++) segs.push({ a:[a[0]+(b[0]-a[0])*k/n, a[1]+(b[1]-a[1])*k/n], b:[a[0]+(b[0]-a[0])*(k+1)/n, a[1]+(b[1]-a[1])*(k+1)/n],
        y0:ys(acc[i]+l*k/n), y1:ys(acc[i]+l*(k+1)/n), w:r.w, cls:r.cls, oneway:r.oneway, name:r.name, id:r.id, s:acc[i]+l*k/n, tunnel:r.tunnel, src:'core' });
    }
  }
  const grid = new Grid(50); for (const s of segs) grid.addSeg(s);
  let kitUsed=0, kitDup=0;
  const extra=[];
  for (const k of data.kitRoads) {
    const mx=(k.a[0]+k.b[0])/2, mz=(k.a[1]+k.b[1])/2;
    if (mx<920 && grid.near(mx,mz,30).some(s=>distSeg(mx,mz,s.a,s.b).d < 7)) { kitDup++; continue; }
    kitUsed++;
    extra.push({ a:k.a, b:k.b, y0:k.y0, y1:k.y1, w:k.w, cls: k.w>=11?'secondary':k.w>=9?'tertiary':k.w>=6?'residential':'service', oneway:false, name:k.name, id:k.id, s:hash(k.id)%40, src:'kit' });
  }
  for (const s of extra) { segs.push(s); grid.addSeg(s); }
  return { segs, grid, kitUsed, kitDup };
}
export function distSeg(x,z,a,b) { const dx=b[0]-a[0], dz=b[1]-a[1], l=dx*dx+dz*dz||1; let t=((x-a[0])*dx+(z-a[1])*dz)/l; t=Math.max(0,Math.min(1,t)); return { d:Math.hypot(x-a[0]-dx*t, z-a[1]-dz*t), t }; }
class Grid {
  constructor(s) { this.s=s; this.m=new Map(); }
  add(k,o) { let a=this.m.get(k); if (!a) this.m.set(k,a=[]); a.push(o); }
  addSeg(g) { const s=this.s; for (let i=Math.floor(Math.min(g.a[0],g.b[0])/s); i<=Math.floor(Math.max(g.a[0],g.b[0])/s); i++) for (let j=Math.floor(Math.min(g.a[1],g.b[1])/s); j<=Math.floor(Math.max(g.a[1],g.b[1])/s); j++) this.add(i+':'+j,g); }
  near(x,z,r) { const s=this.s, out=new Set(); for (let i=Math.floor((x-r)/s); i<=Math.floor((x+r)/s); i++) for (let j=Math.floor((z-r)/s); j<=Math.floor((z+r)/s); j++) for (const o of this.m.get(i+':'+j)||[]) out.add(o); return [...out]; }
}
// is (x,z) within `pad` of any ground carriageway (excluding `self`)?
const onRoad = (R,x,z,pad=0,self=null) => R.grid.near(x,z,20).some(s=> s!==self && CARRIAGE(s.cls) && !s.tunnel && s.y0<1 && s.y1<1 && !(self && s.id===self.id) && distSeg(x,z,s.a,s.b).d < s.w/2+pad);

// ---------- main build ----------
export function buildCity(D, opts={}) {
  const data=loadData(D), R=buildRoads(data);
  const chunks=new Map();
  const chunk=(x,z)=>{ const i=Math.floor(x/CHUNK), j=Math.floor(z/CHUNK), k=i+':'+j; let c=chunks.get(k); if (!c) chunks.set(k, c={ key:k, cx:(i+.5)*CHUNK, cz:(j+.5)*CHUNK, base:new Mesh(), detail:new Mesh() }); return c; };
  const inst={ tree0:[], tree1:[], tree2:[], lamp:[], signal:[], pole:[], car:[], auto:[], bus:[], bike:[] };
  const lights=[], report={ suppressed:[], rendered:0, estimated:0, landmarks:[] };

  // --- buildings ---
  const bgrid=new Grid(50);
  const WALLS=[[236,226,204],[222,196,160],[206,150,118],[238,238,232],[196,206,200],[232,214,176],[186,170,156],[214,180,170],[168,110,86],[226,204,140]];
  for (const b of data.buildings) {
    const p=b.poly; if (p.length<3) { report.suppressed.push({id:b.id,reason:'degenerate footprint'}); continue; }
    // carriageway test: a road centreline running >4 m through the footprint
    let x0=1e9,x1=-1e9,z0=1e9,z1=-1e9; for (const q of p) { x0=Math.min(x0,q[0]); x1=Math.max(x1,q[0]); z0=Math.min(z0,q[1]); z1=Math.max(z1,q[1]); }
    const cx=(x0+x1)/2, cz=(z0+z1)/2, rad=Math.hypot(x1-x0,z1-z0)/2;
    const near=R.grid.near(cx,cz,rad+15);
    let inside=0; for (const s of near) { if (!CARRIAGE(s.cls)||s.cls==='service'||s.tunnel||s.y0>1||s.y1>1) continue; const len=Math.hypot(s.b[0]-s.a[0],s.b[1]-s.a[1]); for (let t=1;t<len;t+=2) if (inPoly(s.a[0]+(s.b[0]-s.a[0])*t/len, s.a[1]+(s.b[1]-s.a[1])*t/len, p)) inside+=2; }
    const lm=LANDMARKS[b.id];
    if (inside>4 && !lm) { report.suppressed.push({id:b.id,name:b.name,reason:'road centreline crosses footprint',metres:inside,x:Math.round(cx),z:Math.round(cz)}); continue; }
    if (opts.excludeIds?.has(b.id)) { report.landmarks.push({id:b.id,name:lm?.name,x:Math.round(cx),z:Math.round(cz),height:b.h,glb:'loaded by adapter'}); bgrid.addSeg({a:[x0,z0],b:[x1,z1],p}); continue; }
    report.rendered++; if (b.est) report.estimated++;
    bgrid.addSeg({a:[x0,z0],b:[x1,z1],p});
    const h=hash(b.id), r=rng(h), A=Math.abs(area(p)), sgn=area(p)>0?1:-1;
    const ck=chunk(cx,cz), m=ck.base, d=ck.detail, H=Math.max(3,b.h);
    const majorRoad = near.concat(R.grid.near(cx,cz,rad+30)).some(s=>MAJOR(s.cls)&&distSeg(cx,cz,s.a,s.b).d<rad+28);
    const t=b.type;
    let style = t==='roof' ? 'canopy' : /apartments|residential/.test(t) ? (H>=8?'apt':'house') : /office|tower|commercial|hotel/.test(t) ? (r()<0.65?'glass':'comm') : /retail|shop/.test(t) ? 'comm' : /school|college|university|hospital/.test(t) ? 'inst' : null;
    if (!style) style = H>=24 ? (r()<0.5?'glass':'apt') : majorRoad && A>120 ? (r()<0.7?'comm':'glass') : A<220 ? 'house' : 'apt';
    let wall = WALLS[h%WALLS.length], layer = {apt:L.APT, house:L.HOUSE, glass:L.GLASS, comm:L.COMM, inst:L.COMM, canopy:L.PLAIN}[style];
    if (style==='glass') wall=[[180,208,224],[170,214,204],[214,214,224],[150,176,200],[214,196,172]][h%5];
    if (style==='inst') wall=[[188,112,84],[232,218,190],[206,192,170]][h%3];
    if (style==='canopy') { cap(m,p,Math.min(H,5),[150,152,156],L.CONCRETE); for (const q of p) cylinder(m,q[0],0,q[1],0.15,Math.min(H,5),[120,120,124],L.PLAIN,5); continue; }
    if (lm) { report.landmarks.push({id:b.id,name:lm.name,x:Math.round(cx),z:Math.round(cz),height:H,glbSlot:lm.glb}); }
    if (lm) { wall=[205,208,214]; layer=L.PLAIN; style='slot'; }
    const shop = (style==='comm'||style==='glass'||(majorRoad&&style==='apt')) && H>=6 && !lm;
    const gh = shop ? 3.8 : 0, FH=3.2, bayW = style==='glass'?6:style==='comm'?7:style==='house'?6:6.4;
    const mesh = m;
    const trim=[Math.min(255,wall[0]+18),Math.min(255,wall[1]+18),Math.min(255,wall[2]+18)];
    let longest=0, longI=0;
    for (let i=0;i<p.length;i++) {
      const a=p[i], c=p[(i+1)%p.length], dx=c[0]-a[0], dz=c[1]-a[1], len=Math.hypot(dx,dz); if (len<0.2) continue;
      if (len>longest) { longest=len; longI=i; }
      const ux=dx/len, uz=dz/len, n=[uz*sgn,0,-ux*sgn];
      const W=(y0,y1,l,col,u1,v0,v1,off=0)=>mesh.quad([a[0]+n[0]*off,y0,a[1]+n[2]*off],[c[0]+n[0]*off,y0,c[1]+n[2]*off],[c[0]+n[0]*off,y1,c[1]+n[2]*off],[a[0]+n[0]*off,y1,a[1]+n[2]*off],n,[[0,v0],[u1,v0],[u1,v1],[0,v1]],col,l);
      const bays=Math.max(1,Math.round(len/bayW));
      if (gh) W(0,gh,L.SHOP,[255,255,255],Math.max(1,Math.round(len/8)),0,1);
      // one texture tile = 2 bays x 4 floors
      W(gh,H,len<2.2?L.PLAIN:layer,wall,bays/2,0,(H-gh)/(FH*4));
      // parapet
      W(H,H+1.0,L.PLAIN,trim,1,0,1);
      const mx=(a[0]+c[0])/2, mz=(a[1]+c[1])/2;
      // is this facade on a street?
      const fx=mx+n[0]*9, fz=mz+n[2]*9, street = R.grid.near(fx,fz,22).some(s=>CARRIAGE(s.cls)&&distSeg(fx,fz,s.a,s.b).d<14);
      if (gh && len>4) {
        // canopy + signboards
        box(d, mx+n[0]*0.55, gh-0.45, mz+n[2]*0.55, ux,uz, len/2-0.15, 0.12, 0.55, [96,98,104]);
        if (street) { const ns=Math.floor(len/5.5); for (let k=0;k<ns;k++) { const s0=(k+0.08)*len/ns, s1=(k+0.92)*len/ns, row=(h+i*3+k*5)%8, o=0.14;
          d.quad([a[0]+ux*s0+n[0]*o,gh-0.32,a[1]+uz*s0+n[2]*o],[a[0]+ux*s1+n[0]*o,gh-0.32,a[1]+uz*s1+n[2]*o],[a[0]+ux*s1+n[0]*o,gh+0.62,a[1]+uz*s1+n[2]*o],[a[0]+ux*s0+n[0]*o,gh+0.62,a[1]+uz*s0+n[2]*o],n,
            // signs read left-to-right when viewed from the street
            sgn>0?[[1,row/8],[0,row/8],[0,(row+1)/8],[1,(row+1)/8]]:[[0,row/8],[1,row/8],[1,(row+1)/8],[0,(row+1)/8]],[255,255,255],L.SIGN); } }
      }
      if (style==='apt' && len>5 && H>6) {
        for (let y=(gh?gh+FH:3.2); y<H-2.4; y+=FH) for (let k=0;k<bays;k++) {
          if ((k+i)%2 && bays>1) continue;
          const s=(k+0.5)*len/bays, w=Math.min(1.45,len/bays*0.42), bx=a[0]+ux*s, bz=a[1]+uz*s;
          box(d, bx+n[0]*0.55, y-0.08, bz+n[2]*0.55, ux,uz, w, 0.14, 0.55, trim);
          const o=1.08; d.quad([bx-ux*w+n[0]*o,y+0.06,bz-uz*w+n[2]*o],[bx+ux*w+n[0]*o,y+0.06,bz+uz*w+n[2]*o],[bx+ux*w+n[0]*o,y+1.05,bz+uz*w+n[2]*o],[bx-ux*w+n[0]*o,y+1.05,bz-uz*w+n[2]*o],n,[[0,0],[w,0],[w,1],[0,1]],[70,72,78],L.RAIL);
        }
      }
      if ((style==='apt'||style==='house') && len>3) for (let y=(gh||0)+2.2; y<H-1; y+=FH) for (let k=0;k<bays;k++) if (r()<0.14) { const s=(k+0.82)*len/bays; box(d,a[0]+ux*s+n[0]*0.18,y,a[1]+uz*s+n[2]*0.18,ux,uz,0.42,0.55,0.17,[214,214,210]); }
      if (style==='glass' && len>4) { const nf=Math.max(1,Math.round(len/3)); for (let k=0;k<=nf;k++) { const s=k*len/nf; box(d,a[0]+ux*s+n[0]*0.22,gh,a[1]+uz*s+n[2]*0.22,ux,uz,0.07,H-gh+1.0,0.24,[214,218,224],L.PLAIN,false); } }
      if (style==='comm' && len>4) for (let y=gh+FH; y<H; y+=FH) box(d,mx+n[0]*0.3,y-0.1,mz+n[2]*0.3,ux,uz,len/2,0.2,0.3,trim);
      if (style==='inst') for (let k=0;k<=Math.floor(len/4);k++) { const s=k*len/Math.max(1,Math.floor(len/4)); box(d,a[0]+ux*s+n[0]*0.2,0,a[1]+uz*s+n[2]*0.2,ux,uz,0.22,H+1,0.22,trim,L.PLAIN,false); }
    }
    cap(mesh,p,H,style==='slot'?[90,120,200]:style==='glass'?[196,200,206]:[220,212,200],L.ROOF);
    // rooftop: stair head, water tanks, equipment
    const roofSpot=()=>{ for (let k=0;k<12;k++) { const x=x0+1.5+r()*Math.max(0,x1-x0-3), z=z0+1.5+r()*Math.max(0,z1-z0-3); if (inPoly(x,z,p)&&inPoly(x+1.8,z,p)&&inPoly(x-1.8,z,p)&&inPoly(x,z+1.8,p)&&inPoly(x,z-1.8,p)) return [x,z]; } return null; };
    const a0=p[longI], a1=p[(longI+1)%p.length], l0=Math.hypot(a1[0]-a0[0],a1[1]-a0[1])||1, ux=(a1[0]-a0[0])/l0, uz=(a1[1]-a0[1])/l0;
    let q=roofSpot(); if (q) { box(m,q[0],H,q[1],ux,uz,1.6,2.6,1.4,trim); }
    const nt = style==='apt'||style==='house' ? 1+(h%3) : 0;
    for (let k=0;k<nt;k++) if ((q=roofSpot())) { box(d,q[0],H,q[1],ux,uz,0.7,0.8,0.7,[150,146,138]); cylinder(d,q[0],H+0.8,q[1],0.85,1.4,[[38,40,44],[226,226,220],[60,96,150]][(h>>>3)%3],L.PLAIN,9); }
    if (style==='glass'||style==='comm') for (let k=0;k<Math.min(8,1+A/160);k++) if ((q=roofSpot())) box(d,q[0],H,q[1],ux,uz,1.1,0.9,0.7,[186,190,194]);
    // compound wall and gate for residential plots that face a street (kept off the carriageway)
    if ((style==='apt'||style==='house') && !shop) {
      const o=2.0, n=[uz*sgn,0,-ux*sgn], gate=l0*0.5;
      for (let s=0;s<l0-3.9;s+=4) { if (Math.abs(s+2-gate)<3) continue; const x=a0[0]+ux*(s+2)+n[0]*o, z=a0[1]+uz*(s+2)+n[2]*o; if (onRoad(R,x,z,0.3)) continue; box(d,x,0,z,ux,uz,2,1.35,0.12,[196,178,154],L.PLAIN,false); }
      for (const e of [-2,2]) { const x=a0[0]+ux*(gate+e)+n[0]*o, z=a0[1]+uz*(gate+e)+n[2]*o; if (!onRoad(R,x,z,0.3)) box(d,x,0,z,ux,uz,0.25,2.1,0.25,[140,84,66]); }
    }
  }

  // --- roads ---
  const inBuilding=(x,z)=>bgrid.near(x,z,1).some(o=>inPoly(x,z,o.p));
  const underDeck=(x,z)=>R.grid.near(x,z,14).some(s=>(s.y0>0.3||s.y1>0.3)&&distSeg(x,z,s.a,s.b).d<s.w/2+4);
  const nodes=new Map(), nk=p=>Math.round(p[0])+','+Math.round(p[1]);
  for (const s of R.segs) if (CARRIAGE(s.cls) && s.cls!=='service' && !s.tunnel && s.y0<0.5 && s.y1<0.5) for (const [p,q] of [[s.a,s.b],[s.b,s.a]]) { let n=nodes.get(nk(p)); if (!n) nodes.set(nk(p), n={p, arms:[]}); n.arms.push({to:q, s}); }
  const junctions=[...nodes.values()].filter(n=>n.arms.length>=3);
  const rank={trunk:7,trunk_link:5,primary:6,primary_link:5,secondary:5,secondary_link:4,tertiary:4,tertiary_link:3,residential:3,unclassified:3,living_street:2,service:1,footway:0,path:0,pedestrian:0};
  R.segs.forEach((s,si)=>{
    const dx=s.b[0]-s.a[0], dz=s.b[1]-s.a[1], len=Math.hypot(dx,dz); if (len<0.3) return;
    const ux=dx/len, uz=dz/len, lx=uz, lz=-ux; // left of travel
    const ck=chunk((s.a[0]+s.b[0])/2,(s.a[1]+s.b[1])/2), m=ck.base, d=ck.detail;
    const y = 0.04 + (rank[s.cls]??3)*0.006 + (si%7)*0.0004;
    const yAt=t=>s.y0+(s.y1-s.y0)*t/len;
    const P=(t,off,dy=0)=>[s.a[0]+ux*t+lx*off, yAt(t)+y+dy, s.a[1]+uz*t+lz*off];
    const strip=(mm,t0,t1,o0,o1,dy,col,l,uvs)=>mm.quad(P(t0,o0,dy),P(t1,o0,dy),P(t1,o1,dy),P(t0,o1,dy),[0,1,0],uvs||UV0,col,l);
    const hw=s.w/2;
    if (!CARRIAGE(s.cls)) { if (!s.tunnel) strip(m,0,len,-1.2,1.2,0,[200,196,188],L.PAVER,[[0,0],[len/2,0],[len/2,1],[0,1]]); return; }
    const tone = s.cls==='service'||s.cls==='residential' ? 214 : 186;
    strip(m,0,len,-hw,hw,0,[tone,tone,tone],L.ASPHALT,[[s.s/8,0],[(s.s+len)/8,0],[(s.s+len)/8,s.w/8],[s.s/8,s.w/8]]);
    // round the joints
    for (const [p,h0] of [[s.a,s.y0],[s.b,s.y1]]) for (let k=0;k<10;k++) { const a=k*Math.PI/5, b=a+Math.PI/5, yy=h0+y-0.0015; m.tri([p[0],yy,p[1]],[p[0]+Math.cos(a)*hw,yy,p[1]+Math.sin(a)*hw],[p[0]+Math.cos(b)*hw,yy,p[1]+Math.sin(b)*hw],[0,1,0],[p[0]/8,p[1]/8],[(p[0]+Math.cos(a)*hw)/8,(p[1]+Math.sin(a)*hw)/8],[(p[0]+Math.cos(b)*hw)/8,(p[1]+Math.sin(b)*hw)/8],[tone,tone,tone],L.ASPHALT); }
    const nearJ=t=>junctions.some(j=>{ const x=s.a[0]+ux*t, z=s.a[1]+uz*t; return Math.abs(j.p[0]-x)<14 && Math.abs(j.p[1]-z)<14 && Math.hypot(j.p[0]-x,j.p[1]-z)<hw+5; });
    const elevated = s.y0>0.3||s.y1>0.3;
    // markings
    if (s.w>=7 && s.cls!=='service') {
      const WHITE=[228,228,220], YEL=[226,180,44];
      for (let t=(6-(s.s%6))%6; t<len; t+=6) { if (nearJ(t)) continue; const e=Math.min(len,t+3);
        if (s.w>=9) { if (s.oneway) strip(m,t,e,-0.07,0.07,0.012,WHITE,L.PLAIN); else { strip(m,t,Math.min(len,t+6),0.12,0.24,0.012,YEL,L.PLAIN); strip(m,t,Math.min(len,t+6),-0.24,-0.12,0.012,YEL,L.PLAIN); if (s.w>=11) for (const o of [-s.w/4,s.w/4]) strip(m,t,e,o-0.06,o+0.06,0.012,WHITE,L.PLAIN); } }
        else strip(m,t,e,-0.06,0.06,0.012,WHITE,L.PLAIN); }
      if (s.w>=9) for (let t=0;t<len;t+=4) { if (nearJ(t)) continue; const e=Math.min(len,t+4); for (const o of [hw-0.35,-hw+0.35]) strip(m,t,e,o-0.07,o+0.07,0.012,WHITE,L.PLAIN); }
      // straight arrows on major one-way carriageways
      if (s.oneway && MAJOR(s.cls)) for (let t=45-(s.s%90); t<len-6; t+=90) { if (t<0||nearJ(t)) continue; for (const o of [-s.w/4,s.w/4]) { strip(m,t,t+2.6,o-0.09,o+0.09,0.014,WHITE,L.PLAIN); m.tri(P(t+2.6,o-0.45,0.014),P(t+2.6,o+0.45,0.014),P(t+4,o,0.014),[0,1,0],[0,0],[1,0],[0,1],WHITE,L.PLAIN); } }
    }
    // flyover structure
    if (elevated) {
      for (const side of [-1,1]) { const o=side*(hw+0.25), n=[lx*side,0,lz*side];
        m.quad(P(0,o,-0.9),P(len,o,-0.9),P(len,o,0.95),P(0,o,0.95),n,UV0,[188,184,174],L.CONCRETE);
        const oi=side*(hw-0.05); m.quad(P(0,oi,0),P(len,oi,0),P(len,oi,0.95),P(0,oi,0.95),[-n[0],0,-n[2]],UV0,[206,202,192],L.CONCRETE);
        strip(m,0,len,Math.min(o,oi),Math.max(o,oi),0.95,[222,188,60],L.PLAIN); }
      m.quad(P(0,-hw,-0.9),P(len,-hw,-0.9),P(len,hw,-0.9),P(0,hw,-0.9),[0,-1,0],UV0,[150,146,140],L.CONCRETE);
      for (let t=(28-(s.s%28))%28; t<len; t+=28) { const h0=yAt(t)-0.9, x=s.a[0]+ux*t, z=s.a[1]+uz*t; if (h0<2 || onRoad(R,x,z,1.0,s)) continue; box(m,x,0,z,ux,uz,0.8,h0,1.1,[176,172,164],L.CONCRETE); box(m,x,h0-0.6,z,ux,uz,1.0,0.6,hw*0.8,[176,172,164],L.CONCRETE); }
    }
    if (s.tunnel) return;
    // kerbs + footpaths: one-way -> outer left only
    if (!elevated && s.w>=7 && s.cls!=='service' && !/_link/.test(s.cls)) for (const side of s.oneway?[1]:[1,-1]) {
      for (let t=0;t<len-0.5;t+=6) { const e=Math.min(len,t+6), mid=(t+e)/2;
        const clear=o=>[t+0.3,mid,e-0.3].every(q=>{ const x=s.a[0]+ux*q+lx*side*o, z=s.a[1]+uz*q+lz*side*o; return !onRoad(R,x,z,0.15,s) && !inBuilding(x,z); });
        if (!clear(hw+0.35) || !clear(hw+2.1)) continue;
        const x=s.a[0]+ux*mid+lx*side*(hw+0.14), z=s.a[1]+uz*mid+lz*side*(hw+0.14);
        box(m,x,0,z,ux,uz,(e-t)/2,0.22,0.14, MAJOR(s.cls)&&(Math.floor((s.s+t)/6)%2)?[34,34,36]:MAJOR(s.cls)?[232,196,40]:[170,168,160]);
        const o0=side*(hw+0.28), o1=side*(hw+2.4);
        m.quad([s.a[0]+ux*t+lx*o0,0.19,s.a[1]+uz*t+lz*o0],[s.a[0]+ux*e+lx*o0,0.19,s.a[1]+uz*e+lz*o0],[s.a[0]+ux*e+lx*o1,0.19,s.a[1]+uz*e+lz*o1],[s.a[0]+ux*t+lx*o1,0.19,s.a[1]+uz*t+lz*o1],[0,1,0],[[t/2,0],[e/2,0],[e/2,1],[t/2,1]],[212,176,160],L.PAVER);
      }
    }
    // furniture
    const free=(t,o)=>{ const x=s.a[0]+ux*t+lx*o, z=s.a[1]+uz*t+lz*o; return !onRoad(R,x,z,0.5,s) && !underDeck(x,z) && !inBuilding(x,z) ? [x,z] : null; };
    const r=rng(hash(s.id)+Math.round(s.s*13));
    const every=(step,off,fn)=>{ for (let t=((off-s.s)%step+step)%step; t<len; t+=step) fn(t); };
    if (MAJOR(s.cls)) every(32,5,t=>{ if (elevated) { const q=P(t,hw-0.1); inst.lamp.push([q[0],q[1],q[2],Math.atan2(-lz,-lx)]); lights.push([q[0]-lx*2,q[2]-lz*2,9]); return; } const q=free(t,hw+0.6); if (q) { inst.lamp.push([q[0],0,q[1],Math.atan2(-lz,-lx)]); lights.push([q[0]-lx*2.5,q[1]-lz*2.5,17]); } });
    else if (s.w>=6 && s.cls!=='service') every(38,9,t=>{ const q=free(t,hw+0.5); if (q) { inst.pole.push([q[0],0,q[1],Math.atan2(uz,ux)]); lights.push([q[0]-lx*1.5,q[1]-lz*1.5,11]); } });
    if (!elevated && s.cls!=='service') every(MAJOR(s.cls)?13:11, 2, t=>{ for (const side of s.oneway?[1]:[1,-1]) if (r()<(MAJOR(s.cls)?0.55:0.42)) { const q=free(t+r()*3,side*(hw+2.9+r()*1.2)); if (q) inst['tree'+(r()<0.6?0:r()<0.5?1:2)].push([q[0],0,q[1],r()*6.28,0.8+r()*0.5]); } });
    // bus stops and auto stands
    if (s.cls==='primary'||s.cls==='secondary') every(420,200,t=>{ const q=free(t,hw+1.7); if (!q) return; for (const e of [-2.4,2.4]) box(d,q[0]+ux*e,0,q[1]+uz*e,ux,uz,0.07,2.6,0.07,[70,74,80]); box(d,q[0],2.55,q[1],ux,uz,2.9,0.14,0.95,[30,120,100]); box(d,q[0]+lx*0.7,0.9,q[1]+lz*0.7,ux,uz,2.5,1.3,0.05,[200,214,220]); box(d,q[0]+lx*0.3,0.45,q[1]+lz*0.3,ux,uz,1.8,0.08,0.25,[120,86,56]); });
    // traffic (optional layer): India drives on the left
    if (!elevated && s.w>=7 && s.cls!=='service') { const dens=MAJOR(s.cls)?0.3:0.07; every(14,3,t=>{ for (const dir of s.oneway?[1]:[1,-1]) if (r()<dens && !nearJ(t)) {
      const off = s.oneway ? (r()<0.5?1:-1)*s.w/4 : dir*s.w/4, x=s.a[0]+ux*t+lx*off, z=s.a[1]+uz*t+lz*off, k=r(), kind=k<0.45?'car':k<0.67?'auto':k<0.94?'bike':'bus';
      inst[kind].push([x,0.07,z,Math.atan2(uz*dir,ux*dir),1,Math.floor(r()*8)]); } }); }
  });

  // --- junction treatment ---
  let signalled=0; const used=[];
  for (const j of junctions) {
    const big=j.arms.filter(a=>MAJOR(a.s.cls)||a.s.cls==='tertiary');
    if (big.length<3 || used.some(u=>Math.hypot(u[0]-j.p[0],u[1]-j.p[1])<45)) continue;
    used.push(j.p); signalled++;
    const wmax=Math.max(...j.arms.map(a=>a.s.w));
    for (const arm of big) {
      let ux=arm.to[0]-j.p[0], uz=arm.to[1]-j.p[1]; const l=Math.hypot(ux,uz); if (l<wmax/2+6) continue; ux/=l; uz/=l;
      const lx=uz, lz=-ux, hw=arm.s.w/2, at=wmax/2+2.5, m=chunk(j.p[0],j.p[1]).base;
      const P=(t,o,y=0.105)=>[j.p[0]+ux*t+lx*o, y, j.p[1]+uz*t+lz*o];
      for (let o=-hw+0.5;o<hw-0.4;o+=1.1) m.quad(P(at,o),P(at+3,o),P(at+3,o+0.55),P(at,o+0.55),[0,1,0],UV0,[232,232,224],L.PLAIN);
      m.quad(P(at+3.8,-hw+0.3),P(at+4.2,-hw+0.3),P(at+4.2,hw-0.3),P(at+3.8,hw-0.3),[0,1,0],UV0,[232,232,224],L.PLAIN);
      const q=P(at+4.2,-(hw+0.9)); // (-left of outward = left of approaching traffic)
      if (!onRoad(R,q[0],q[2],0.3) && !inBuilding(q[0],q[2])) inst.signal.push([q[0],0,q[2],Math.atan2(uz,ux)]);
    }
  }

  // --- greenery, water ---
  const inWater=(x,z)=>data.water.some(w=>inPoly(x,z,w));
  for (const [x,z] of data.trees||[]) inst.tree0.push([x,0,z,(x*7+z)%6.28,1]);
  for (const [gi,p] of data.green.entries()) if (p.length>2) { cap(chunk(p[0][0],p[0][1]).base,p,0.025,[255,255,255],L.GRASS); const r=rng(p.length*997+Math.round(p[0][0])); let x0=Math.min(...p.map(q=>q[0])),x1=Math.max(...p.map(q=>q[0])),z0=Math.min(...p.map(q=>q[1])),z1=Math.max(...p.map(q=>q[1])); const open=/pitch|stadium/.test(data.greenKind?.[gi]||''); for (let k=0;!open && k<Math.min(160,Math.abs(area(p))/70);k++) { const x=x0+r()*(x1-x0), z=z0+r()*(z1-z0); if (inPoly(x,z,p)&&!inWater(x,z)&&!onRoad(R,x,z,2)&&!inBuilding(x,z)) inst['tree'+(r()<0.65?0:r()<0.6?2:1)].push([x,0,z,r()*6.28,0.9+r()*0.6]); } }
  for (const p of data.water) if (p.length>2) { const m=chunk(p[0][0],p[0][1]).base; cap(m,p,0.075,[255,255,255],L.WATER,20); for (let i=0;i<p.length;i++) { const a=p[i],b=p[(i+1)%p.length],l=Math.hypot(b[0]-a[0],b[1]-a[1]); box(m,(a[0]+b[0])/2,0,(a[1]+b[1])/2,(b[0]-a[0])/l,(b[1]-a[1])/l,l/2,0.6,0.3,[180,172,158],L.CONCRETE); } }

  // open plots: clustered scrub/neem (procedural, NOT survey data), only near mapped buildings and clear of roads
  { const r=rng(4242), seen=new Set(); for (const b of data.buildings) { const [bx,bz]=b.poly[0]||[0,0]; const k=Math.floor(bx/90)+':'+Math.floor(bz/90); if (seen.has(k)) continue; seen.add(k);
      for (let c=0;c<5;c++) { const x=bx+(r()-0.5)*220, z=bz+(r()-0.5)*220; for (let i=0;i<6;i++) { const tx=x+(r()-0.5)*18, tz=z+(r()-0.5)*18; if (!onRoad(R,tx,tz,3.5) && !underDeck(tx,tz) && !data.water.some(w=>inPoly(tx,tz,w)) && !bgrid.near(tx,tz,4).some(o=>inPoly(tx,tz,o.p)||inPoly(tx+3,tz,o.p)||inPoly(tx-3,tz,o.p)||inPoly(tx,tz+3,o.p)||inPoly(tx,tz-3,o.p))) inst[r()<0.8?'tree0':'tree2'].push([tx,0,tz,r()*6.28,0.45+r()*0.6]); } } } }

  const out=[...chunks.values()].map(c=>({ key:c.key, cx:c.cx, cz:c.cz, base:c.base.trimmed(), detail:c.detail.trimmed() }));
  Object.assign(report,{ uniqueFootprints:data.buildings.length, sharedIds:data.stats.shared, osm:data.stats, heightsUpgraded:data.stats.upgraded, coreRoads:data.roads.length, kitSegments:data.kitRoads.length, kitSegmentsUsed:R.kitUsed, kitSegmentsDuplicate:R.kitDup, signalledJunctions:signalled, chunks:out.length });
  return { chunks:out, instances:inst, lights, report, footprints:data.buildings.map(b=>b.poly), places:data.places };
}

// ---------- prototype meshes for instancing (local +X = forward) ----------
export function prototypes() {
  const P={}; const mk=()=>new Mesh();
  // canopy of alpha-cut leaf cards; normals point out from the crown centre so it shades as a volume
  const blob=(m,cx,cy,cz,rx,ry,col,seed)=>{ const r=rng(seed), N=Math.round(14+rx*11);
    for (let i=0;i<N;i++) { const th=r()*6.283, z=r()*2-1, q=Math.sqrt(1-z*z), k=0.45+r()*0.5, d=[q*Math.cos(th),z,q*Math.sin(th)];
      const c=[cx+d[0]*rx*k, cy+d[1]*ry*k, cz+d[2]*rx*k], a=r()*6.283, tl=r()*1.6-0.8, sz=0.55+rx*0.17;
      const u=[Math.cos(a)*sz,0,Math.sin(a)*sz], v=[-Math.sin(a)*Math.sin(tl)*sz, Math.cos(tl)*sz, Math.cos(a)*Math.sin(tl)*sz];
      const n=[d[0],d[1]*0.6+0.55,d[2]], l=Math.hypot(...n), nn=n.map(x=>x/l), sh=0.8+r()*0.35+d[1]*0.15, cc=col.map(x=>Math.max(0,Math.min(255,x*sh)));
      const P=(s,t)=>[c[0]+u[0]*s+v[0]*t, c[1]+u[1]*s+v[1]*t, c[2]+u[2]*s+v[2]*t];
      const p0=P(-1,-1),p1=P(1,-1),p2=P(1,1),p3=P(-1,1);
      // both windings: visible from either side with back-face culling on
      for (const [x,y,z2,ux,uy,uz] of [[p0,p1,p2,[0,0],[1,0],[1,1]],[p0,p2,p3,[0,0],[1,1],[0,1]]]) { m.v(x,nn,ux[0],ux[1],cc,L.LEAF); m.v(y,nn,uy[0],uy[1],cc,L.LEAF); m.v(z2,nn,uz[0],uz[1],cc,L.LEAF); m.v(x,nn,ux[0],ux[1],cc,L.LEAF); m.v(z2,nn,uz[0],uz[1],cc,L.LEAF); m.v(y,nn,uy[0],uy[1],cc,L.LEAF); }
    } };
  let m=mk(); cylinder(m,0,0,0,0.28,3.2,[108,82,60],0,6,0.2); blob(m,0,4.8,0,2.8,2.1,[112,158,70],1); blob(m,1.4,4.2,0.7,1.7,1.3,[128,172,76],2); blob(m,-1.2,4.4,-1,1.8,1.4,[96,142,62],3); P.tree0=m;
  m=mk(); cylinder(m,0,0,0,0.2,6.4,[150,126,100],0,6,0.14); for (let i=0;i<9;i++) { const a=i/9*6.283, c=Math.cos(a), s=Math.sin(a), col=[70,128,54]; m.quad([0,6.4,0],[c*1.4-s*0.5,7.0,s*1.4+c*0.5],[c*3,5.7,s*3],[c*1.4+s*0.5,7.0,s*1.4-c*0.5],[0,1,0],UV0,col,0); m.quad([0,6.39,0],[c*1.4+s*0.5,6.99,s*1.4-c*0.5],[c*3,5.69,s*3],[c*1.4-s*0.5,6.99,s*1.4+c*0.5],[0,-1,0],UV0,col,0); } P.tree1=m;
  m=mk(); cylinder(m,0,0,0,0.22,2.8,[104,80,62],0,6); blob(m,0,4.1,0,3.0,1.5,[120,154,68],7); blob(m,0.6,4.6,-0.4,2.0,1.0,[236,110,48],8); P.tree2=m;
  m=mk(); cylinder(m,0,0,0,0.13,8.5,[96,100,108],0,6,0.08); box(m,1.1,8.4,0,1,0,1.1,0.08,0.06,[96,100,108]); box(m,2.2,8.28,0,1,0,0.42,0.16,0.2,[70,74,80]); box(m,2.2,8.2,0,1,0,0.34,0.08,0.15,[255,214,150],L.LAMP); P.lamp=m;
  m=mk(); cylinder(m,0,0,0,0.12,7.6,[150,142,130],L.CONCRETE,6,0.09); box(m,0,7.3,0,0,1,0.8,0.08,0.06,[70,60,50]); for (const z of [-0.65,0,0.65]) box(m,19,7.0,z,1,0,19,0.015,0.015,[30,30,32]); box(m,0,6.4,0,1,0,0.2,0.3,0.2,[120,124,128]); P.pole=m;
  m=mk(); cylinder(m,0,0,0,0.1,4.2,[60,62,66],0,6); box(m,0,4.2,0,1,0,0.16,1.05,0.2,[26,28,30]); box(m,0.17,4.95,0,1,0,0.02,0.2,0.12,[255,50,40],L.LAMP); box(m,0.17,4.65,0,1,0,0.02,0.2,0.12,[90,70,20]); box(m,0.17,4.35,0,1,0,0.02,0.2,0.12,[30,80,40]); P.signal=m;
  const wheels=(m,x,z,r)=>{ for (const sx of [-x,x]) for (const sz of z?[-z,z]:[0]) box(m,sx,0,sz,1,0,r,r*2,0.11,[20,20,22]); };
  const lightsFB=(m,x,z,y)=>{ for (const s of z?[-z,z]:[0]) { box(m,x,y,s,1,0,0.03,0.14,0.14,[255,244,214],L.LAMP); box(m,-x,y,s,1,0,0.03,0.12,0.14,[200,20,16],L.LAMP); } };
  m=mk(); wheels(m,1.25,0.74,0.31); box(m,0,0.32,0,1,0,1.92,0.62,0.85,[255,255,255]); box(m,-0.25,0.94,0,1,0,1.05,0.5,0.8,[46,58,72]); box(m,-0.3,1.44,0,1,0,0.92,0.08,0.78,[255,255,255]); lightsFB(m,1.92,0.6,0.68); P.car=m;
  m=mk(); wheels(m,0.9,0.6,0.22); box(m,-0.15,0.3,0,1,0,1.05,0.65,0.66,[44,140,70]); box(m,-0.3,0.95,0,1,0,0.85,0.6,0.62,[30,34,36]); box(m,-0.2,1.55,0,1,0,1.0,0.2,0.68,[236,196,32]); box(m,1.05,0.3,0,1,0,0.3,0.8,0.22,[44,140,70]); lightsFB(m,1.36,0,0.8); P.auto=m;
  m=mk(); wheels(m,3.6,1.15,0.5); box(m,0,0.5,0,1,0,5.3,0.9,1.27,[255,255,255]); box(m,0,1.4,0,1,0,5.28,1.0,1.26,[48,62,76]); box(m,0,2.4,0,1,0,5.3,0.65,1.27,[255,255,255]); lightsFB(m,5.3,0.95,0.9); P.bus=m;
  m=mk(); wheels(m,0.65,0,0.28); box(m,0,0.35,0,1,0,0.6,0.42,0.18,[255,255,255]); box(m,-0.1,0.75,0,1,0,0.2,0.65,0.22,[52,60,84]); box(m,-0.02,1.4,0,1,0,0.15,0.28,0.16,[30,30,34]); box(m,0.55,0.55,0,1,0,0.07,0.55,0.3,[40,40,44]); lightsFB(m,0.68,0,0.75); P.bike=m;
  for (const k in P) P[k]=P[k].trimmed();
  return P;
}
