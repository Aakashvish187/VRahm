// Procedural material library (canvas). Layer index = L.* in cityBuild.js.
// albedo alpha = glass amount (except RAIL: alpha = cutout); emissive = night glow.
import { rng } from './cityBuild.js';
export const SIZE = 512;
// ground-type layers repeat per metre unit supplied by the builder
export function makeTextures() {
  const albedo=[], emissive=[];
  const mk=()=>{ const c=document.createElement('canvas'); c.width=c.height=SIZE; return c; };
  const speckle=(g,n,base,spread,r,sz=2)=>{ for (let i=0;i<n;i++) { const v=base+(r()-0.5)*spread|0; g.fillStyle=`rgb(${v},${v},${v})`; g.fillRect(r()*SIZE,r()*SIZE,sz*r()+1,sz*r()+1); } };
  for (let layer=0; layer<17; layer++) {
    const a=mk(), e=mk(), g=a.getContext('2d'), x=e.getContext('2d'), r=rng(1000+layer);
    const glass=mk(), gg=glass.getContext('2d'); gg.fillStyle='#000'; gg.fillRect(0,0,SIZE,SIZE);
    g.fillStyle='#fff'; g.fillRect(0,0,SIZE,SIZE); x.fillStyle='#000'; x.fillRect(0,0,SIZE,SIZE);
    const pane=(px,py,w,h,lit,tint='#34485c')=>{ const gr=g.createLinearGradient(px,py,px+w*0.4,py+h); gr.addColorStop(0,'#8fa6ba'); gr.addColorStop(0.45,tint); gr.addColorStop(1,'#1c2835'); g.fillStyle=gr; g.fillRect(px,py,w,h); gg.fillStyle='#fff'; gg.fillRect(px,py,w,h); if (lit) { x.fillStyle=['#ffd08a','#ffe2b0','#cfe4ff','#ffbf70'][r()*4|0]; x.fillRect(px,py,w,h); x.fillStyle=`rgba(0,0,0,${r()*0.45})`; x.fillRect(px,py,w*(0.3+r()*0.7),h*(0.3+r()*0.5)); } };
    const grime=()=>{ for (let i=0;i<50;i++) { const px=r()*SIZE, py=r()*SIZE; const gr=g.createLinearGradient(px,py,px,py+60+r()*90); gr.addColorStop(0,'rgba(90,70,50,0.13)'); gr.addColorStop(1,'rgba(90,70,50,0)'); g.fillStyle=gr; g.fillRect(px,py,2+r()*7,150); } };
    if (layer===1) { g.fillStyle='#5a5b5e'; g.fillRect(0,0,SIZE,SIZE); speckle(g,26000,92,70,r); for (let i=0;i<16;i++) { g.fillStyle=`rgba(25,25,28,${0.08+r()*0.2})`; g.fillRect(r()*SIZE,r()*SIZE,30+r()*120,10+r()*50); } g.strokeStyle='rgba(20,20,22,0.55)'; for (let i=0;i<14;i++) { g.beginPath(); let px=r()*SIZE, py=r()*SIZE; g.moveTo(px,py); for (let k=0;k<8;k++) { px+=r()*40-12; py+=r()*30-15; g.lineTo(px,py); } g.stroke(); }
      // tyre paths
      for (const v of [0.14,0.36,0.64,0.86]) { g.fillStyle='rgba(20,20,22,0.13)'; g.fillRect(0,v*SIZE-14,SIZE,28); } }
    if (layer===2) { // apartment: 2 bays x 4 floors per tile
      speckle(g,5000,240,26,r); for (let f=0;f<4;f++) { const y0=f*128; g.fillStyle='rgba(120,100,80,0.28)'; g.fillRect(0,y0+120,SIZE,8); for (let b=0;b<2;b++) { const x0=b*256+44, lit=r()<0.34; g.fillStyle='#8d8378'; g.fillRect(x0-7,y0+25,174,82); pane(x0,y0+31,78,70,lit); pane(x0+82,y0+31,78,70,lit&&r()<0.7); g.fillStyle='#d8d2c6'; g.fillRect(x0-18,y0+14,196,10); g.fillStyle='rgba(0,0,0,0.3)'; g.fillRect(x0-18,y0+24,196,7); g.strokeStyle='rgba(40,40,40,0.6)'; for (let k=1;k<8;k++) { g.beginPath(); g.moveTo(x0+k*20,y0+31); g.lineTo(x0+k*20,y0+101); g.stroke(); } if (b===0) { g.fillStyle='rgba(150,90,60,0.35)'; g.fillRect(x0+182,y0,26,128); } } } grime(); }
    if (layer===3) { for (let f=0;f<4;f++) for (let b=0;b<8;b++) { pane(b*64+2,f*128+2,60,104,r()<0.3,['#3d5f7c','#47708a','#38566f'][r()*3|0]); } g.fillStyle='#c9d0d6'; for (let f=0;f<4;f++) g.fillRect(0,f*128+106,SIZE,22); }
    if (layer===4) { speckle(g,4000,236,20,r); for (let f=0;f<4;f++) { const y0=f*128; g.fillStyle='#6c7076'; g.fillRect(0,y0+26,SIZE,78); const lit=r()<0.45; for (let b=0;b<8;b++) pane(b*64+4,y0+30,58,70,lit&&r()<0.8); g.fillStyle='rgba(0,0,0,0.2)'; g.fillRect(0,y0+104,SIZE,8); } grime(); }
    if (layer===5) { // ground-floor shops: 3 units per tile
      g.fillStyle='#9a928a'; g.fillRect(0,0,SIZE,SIZE); speckle(g,3000,150,40,r); for (let s=0;s<3;s++) { const x0=s*171+8, w=155; if (r()<0.22) { g.fillStyle=['#8c9aa6','#7d8f7a','#a09486'][r()*3|0]; g.fillRect(x0,70,w,442); g.strokeStyle='rgba(0,0,0,0.3)'; for (let y=78;y<512;y+=15) { g.beginPath(); g.moveTo(x0,y); g.lineTo(x0+w,y); g.stroke(); } } else { pane(x0,70,w,442,false,'#2c3640'); x.fillStyle='#ffdca6'; x.fillRect(x0,70,w,442); for (let k=0;k<70;k++) { const px=x0+6+r()*(w-30), py=220+r()*260; g.fillStyle=`hsl(${r()*360},45%,${35+r()*35}%)`; g.fillRect(px,py,8+r()*18,10+r()*26); x.fillStyle='rgba(0,0,0,0.45)'; x.fillRect(px,py,14,18); } g.fillStyle='#d6d6d2'; for (const px of [x0,x0+w/2-3,x0+w-6]) { g.fillRect(px,70,6,442); x.fillStyle='#000'; x.fillRect(px,70,6,442); } } g.fillStyle='#55504a'; g.fillRect(x0-8,40,w+16,30); } }
    if (layer===6) { g.fillStyle='#d6d2ca'; g.fillRect(0,0,SIZE,SIZE); speckle(g,18000,200,60,r); for (let i=0;i<30;i++) { g.fillStyle=`rgba(80,70,60,${r()*0.14})`; g.beginPath(); g.arc(r()*SIZE,r()*SIZE,10+r()*60,0,7); g.fill(); } }
    if (layer===7) { g.fillStyle='#b9aba0'; g.fillRect(0,0,SIZE,SIZE); for (let i=0;i<8;i++) for (let j=0;j<8;j++) { const v=190+r()*55|0; g.fillStyle=`rgb(${v},${v-8},${v-14})`; g.fillRect(i*64+(j%2)*32+2,j*64+2,60,60); } speckle(g,6000,170,60,r); }
    if (layer===8) { g.fillStyle='#b6a78c'; g.fillRect(0,0,SIZE,SIZE); for (let i=0;i<260;i++) { g.fillStyle=r()<0.4?`rgba(96,122,60,${0.12+r()*0.2})`:`rgba(120,100,76,${0.1+r()*0.2})`; g.beginPath(); g.arc(r()*SIZE,r()*SIZE,5+r()*40,0,7); g.fill(); } speckle(g,14000,150,80,r); }
    if (layer===9) { const S=[['#b3261e','#fff','MEDICAL STORE  ✚  દવા'],['#14532d','#ffe9a8','KIRANA STORE  કરિયાણા'],['#1d3f8f','#fff','MOBILE & ELECTRONICS'],['#f2b705','#2a1a00','FARSAN HOUSE  ફરસાણ'],['#5b2161','#fff','SAREE & FASHION  સાડી'],['#0f6b78','#fff','DENTAL CLINIC'],['#e8e4da','#8a1f11','CHA NASTA  ચા નાસ્તો'],['#23272e','#7fe3ff','CAFE • ICE CREAM']];
      S.forEach(([bg,fg,t],i)=>{ const h=64, y=(7-i)*h; g.fillStyle=bg; g.fillRect(0,y,SIZE,h); g.fillStyle=fg; g.font='bold 34px "Noto Sans Gujarati","Noto Sans",sans-serif'; g.textAlign='center'; g.textBaseline='middle'; g.fillText(t,256,y+33,490); x.drawImage(a,0,y,SIZE,h,0,y,SIZE,h); }); }
    if (layer===10) { speckle(g,5000,238,30,r); for (let f=0;f<4;f++) { const y0=f*128; g.fillStyle='rgba(120,100,80,0.3)'; g.fillRect(0,y0+119,SIZE,9); for (let b=0;b<2;b++) { const x0=b*256+(f%2?70:96), lit=r()<0.34; g.fillStyle='#74503a'; g.fillRect(x0-7,y0+32,94,72); pane(x0,y0+38,80,60,lit); g.fillStyle='#74503a'; g.fillRect(x0+38,y0+38,5,60); g.fillStyle='#cfc4b2'; g.fillRect(x0-14,y0+22,108,9); g.fillStyle='rgba(0,0,0,0.28)'; g.fillRect(x0-14,y0+31,108,7); } } grime(); }
    if (layer===11) { g.fillStyle='#35604f'; g.fillRect(0,0,SIZE,SIZE); gg.fillStyle='#fff'; gg.fillRect(0,0,SIZE,SIZE); for (let i=0;i<500;i++) { g.fillStyle=`rgba(${r()<0.5?'150,200,190':'10,40,36'},0.18)`; g.fillRect(r()*SIZE,r()*SIZE,20+r()*60,2+r()*4); } }
    if (layer===12) { g.fillStyle='#5f8440'; g.fillRect(0,0,SIZE,SIZE); for (let i=0;i<22000;i++) { g.fillStyle=`hsl(${75+r()*35},${30+r()*25}%,${22+r()*28}%)`; g.fillRect(r()*SIZE,r()*SIZE,2,4); } }
    if (layer===13) { g.clearRect(0,0,SIZE,SIZE); g.fillStyle='#fff'; g.fillRect(0,0,SIZE,60); g.fillRect(0,470,SIZE,42); for (let k=0;k<SIZE;k+=64) g.fillRect(k+22,0,18,SIZE); }
    if (layer===14) { g.fillStyle='#e6e3dc'; g.fillRect(0,0,SIZE,SIZE); speckle(g,12000,215,50,r); grime(); }
    if (layer===15) { x.fillStyle='#fff'; x.fillRect(0,0,SIZE,SIZE); }
    if (layer===16) { g.clearRect(0,0,SIZE,SIZE); for (let i=0;i<420;i++) { const a=r()*6.283, d=Math.sqrt(r())*225, px=256+Math.cos(a)*d, py=256+Math.sin(a)*d, v=190+r()*65|0; g.fillStyle=`rgb(${v},${v},${v})`; g.beginPath(); g.ellipse(px,py,13+r()*15,6+r()*8,r()*6.283,0,6.283); g.fill(); } }
    // pack glass mask into albedo alpha
    const img=g.getImageData(0,0,SIZE,SIZE);
    if (layer!==13 && layer!==16) { const m=gg.getImageData(0,0,SIZE,SIZE).data; for (let i=0;i<img.data.length;i+=4) img.data[i+3]=m[i]; }
    albedo.push(img); emissive.push(x.getImageData(0,0,SIZE,SIZE));
  }
  return { albedo, emissive };
}
