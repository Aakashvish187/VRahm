import * as THREE from 'three';

function makeSpeedSignTexture(limitText) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#f8f8f8';
  ctx.beginPath();
  ctx.arc(64, 64, 58, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 12;
  ctx.strokeStyle = '#c8232c';
  ctx.stroke();
  ctx.fillStyle = '#181a1d';
  ctx.font = '800 50px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(limitText, 64, 66);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Places real-intersection traffic signals, stop lines, zebra crossings,
 * arterial dividers, and Indian speed-limit signs derived from actual OSM nodes/paths.
 */
export function createTrafficInfrastructure(scene, paths, nodes) {
  const junctions = new Map(); // nodeKey -> junction object
  const selectedPoints = [];

  // Find major intersections where >= 3 segments meet on roads with w >= 10
  const distSqOf = (key) => key.split(',').reduce((sum, v) => sum + v * v, 0);
  const ordered = Object.entries(nodes).sort((a, b) => distSqOf(a[0]) - distSqOf(b[0]));
  for (const [key, entries] of ordered) {
    const majorEntries = entries.filter(([p]) => p.w >= 10);
    if (majorEntries.length < 2 || entries.length < 3) continue;

    const [x, z] = key.split(',').map(Number);
    const tooClose = selectedPoints.some(
      (pt) => (pt.x - x) * (pt.x - x) + (pt.z - z) * (pt.z - z) < 160 * 160
    );
    if (tooClose) continue;

    selectedPoints.push({ x, z });
    junctions.set(key, {
      key,
      x,
      z,
      timer: Math.random() * 30,
      cycle: 30, // 0..12 NS green, 12..15 NS yellow, 15..27 EW green, 27..30 EW yellow
      off: Math.min(12, Math.max(...majorEntries.map(([p]) => p.w)) / 2 + 1.2),
      nsLights: [],
      ewLights: [],
      lastPlayerPenalty: -999,
    });
    if (selectedPoints.length >= 30) break;
  }

  // Shared materials & geometries for signal poles and zebra crossings
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x3b4046, roughness: 0.5, metalness: 0.6 });
  const housingMat = new THREE.MeshStandardMaterial({ color: 0x1b1e22, roughness: 0.6 });
  const whitePaintMat = new THREE.MeshBasicMaterial({ color: 0xf2efe6 });
  const dividerMat = new THREE.MeshStandardMaterial({ color: 0xd0c9b8, roughness: 0.85 });

  const poleGeo = new THREE.CylinderGeometry(0.12, 0.16, 6.2, 8);
  const boxGeo = new THREE.BoxGeometry(0.6, 1.7, 0.4);
  const lampGeo = new THREE.SphereGeometry(0.2, 12, 10);
  const timerGeo = new THREE.PlaneGeometry(0.8, 0.8);

  function makeTimer() {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    return { canvas, map, shown: '', mat: new THREE.MeshBasicMaterial({ map }) };
  }

  function drawTimer(timer, state, secs) {
    const label = `${state}${secs}`;
    if (timer.shown === label) return;
    timer.shown = label;
    const g = timer.canvas.getContext('2d');
    g.fillStyle = '#111';
    g.fillRect(0, 0, 64, 64);
    g.fillStyle = { red: '#ff4444', yellow: '#ffc425', green: '#2ee66b' }[state];
    g.font = 'bold 44px monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(String(secs).padStart(2, '0'), 32, 34);
    timer.map.needsUpdate = true;
  }

  const greenOn = new THREE.MeshBasicMaterial({ color: 0x2ee66b });
  const yellowOn = new THREE.MeshBasicMaterial({ color: 0xffc425 });
  const redOn = new THREE.MeshBasicMaterial({ color: 0xff3333 });
  const lampOff = new THREE.MeshBasicMaterial({ color: 0x25282c });

  // Pole stands on the roadside; its arm (local +x) holds the signal head over the road
  function buildSignalPole(x, z, rotY, reach, timer) {
    const g = new THREE.Group();
    const add = (geo, mat, px, py, pz) => {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(px, py, pz);
      g.add(mesh);
      return mesh;
    };
    add(poleGeo, poleMat, 0, 3.1, 0);
    add(new THREE.BoxGeometry(reach, 0.14, 0.14), poleMat, reach / 2, 6.1, 0);
    add(boxGeo, housingMat, reach, 5.3, 0);
    const rLamp = add(lampGeo, lampOff, reach, 5.82, 0.18);
    const yLamp = add(lampGeo, lampOff, reach, 5.3, 0.18);
    const gLamp = add(lampGeo, lampOff, reach, 4.78, 0.18);
    add(timerGeo, timer.mat, reach - 0.8, 5.3, 0.21);
    g.position.set(x, 0, z);
    g.rotation.y = rotY;
    scene.add(g);
    return { rLamp, yLamp, gLamp };
  }

  // Build 3D signals, stop lines, and zebra crossings at each selected junction
  for (const junc of junctions.values()) {
    // One pole per approach, on the left kerb, facing the incoming driver
    junc.nsTimer = makeTimer();
    junc.ewTimer = makeTimer();
    const o = junc.off;
    const reach = o * 0.6;
    for (const [hx, hz] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
      // (hx, hz) is the travel direction; left of travel is (hz, -hx)
      const x = junc.x + hx * -o + hz * o;
      const z = junc.z + hz * -o - hx * o;
      const rot = Math.atan2(-hx, -hz);
      const isNS = hz !== 0;
      const lamps = buildSignalPole(x, z, rot, reach, isNS ? junc.nsTimer : junc.ewTimer);
      (isNS ? junc.nsLights : junc.ewLights).push(lamps);
    }

    // Zebra pedestrian crossing & stop lines on arms
    const entries = nodes[junc.key] || [];
    const drawnDirs = [];
    for (const [p, idx] of entries) {
      if (p.w < 10) continue;
      const neighbor = p.q[idx + 1] || p.q[idx - 1];
      if (!neighbor) continue;
      const dx = neighbor.x - junc.x;
      const dz = neighbor.y - junc.z;
      const len = Math.hypot(dx, dz);
      if (len < 16) continue;
      const ux = dx / len;
      const uz = dz / len;
      if (drawnDirs.some((d) => d.ux * ux + d.uz * uz > 0.9)) continue;
      drawnDirs.push({ ux, uz });

      const ang = Math.atan2(ux, uz);
      // Stop line 11m before junction center
      const stopLine = new THREE.Mesh(
        new THREE.PlaneGeometry(p.w * 0.46, 0.45),
        whitePaintMat
      );
      stopLine.rotation.x = -Math.PI / 2;
      stopLine.rotation.z = -ang;
      stopLine.position.set(
        junc.x + ux * 11.5 + uz * (p.w * 0.24),
        0.1,
        junc.z + uz * 11.5 - ux * (p.w * 0.24)
      );
      scene.add(stopLine);

      // Zebra stripes 8.5m from center
      for (let s = -2; s <= 2; s++) {
        const stripe = new THREE.Mesh(
          new THREE.PlaneGeometry(1.1, 2.6),
          whitePaintMat
        );
        stripe.rotation.x = -Math.PI / 2;
        stripe.rotation.z = -ang;
        stripe.position.set(
          junc.x + ux * 8.5 + uz * (s * 2.1),
          0.1,
          junc.z + uz * 8.5 - ux * (s * 2.1)
        );
        scene.add(stripe);
      }
    }
  }

  // Indian Speed Limit Signs ('50' on w>=14, '40' on w==10) & center dividers on w>=14
  const sign50Mat = new THREE.MeshBasicMaterial({ map: makeSpeedSignTexture('50'), side: THREE.DoubleSide });
  const sign40Mat = new THREE.MeshBasicMaterial({ map: makeSpeedSignTexture('40'), side: THREE.DoubleSide });
  const signGeo = new THREE.CircleGeometry(0.45, 16);
  const signPoleGeo = new THREE.CylinderGeometry(0.05, 0.06, 2.8, 6);

  let signCount = 0;
  for (const p of paths) {
    if (p.w < 10) continue;
    for (let i = 0; i < p.q.length - 1; i++) {
      const a = p.q[i];
      const b = p.q[i + 1];
      const dx = b.x - a.x;
      const dz = b.y - a.y;
      const segLen = Math.hypot(dx, dz);
      if (segLen < 45) continue;

      const ux = dx / segLen;
      const uz = dz / segLen;
      const ang = Math.atan2(ux, uz);

      // Raised road median/divider on wide 14-15m roads
      if (p.w >= 14 && segLen > 35) {
        const divLen = segLen - 22;
        if (divLen > 10) {
          const div = new THREE.Mesh(
            new THREE.BoxGeometry(0.45, 0.24, divLen),
            dividerMat
          );
          div.position.set((a.x + b.x) / 2, 0.14, (a.y + b.y) / 2);
          div.rotation.y = ang;
          div.receiveShadow = true;
          scene.add(div);
        }
      }

      // Place occasional speed limit signs on roadside
      if (signCount < 60 && i % 3 === 0) {
        signCount++;
        const sx = a.x + ux * 18 + uz * (p.w / 2 + 1.1);
        const sz = a.y + uz * 18 - ux * (p.w / 2 + 1.1);
        const sg = new THREE.Group();
        const sp = new THREE.Mesh(signPoleGeo, poleMat);
        sp.position.y = 1.4;
        const face = new THREE.Mesh(signGeo, p.w >= 14 ? sign50Mat : sign40Mat);
        face.position.y = 2.7;
        sg.add(sp, face);
        sg.position.set(sx, 0, sz);
        sg.rotation.y = ang;
        scene.add(sg);
      }
    }
  }

  function getAxisState(junc, dirX, dirZ) {
    const isNS = Math.abs(dirZ) >= Math.abs(dirX);
    const t = junc.timer % junc.cycle;
    if (isNS) {
      if (t < 12) return 'green';
      if (t < 15) return 'yellow';
      return 'red';
    } else {
      if (t >= 15 && t < 27) return 'green';
      if (t >= 27) return 'yellow';
      return 'red';
    }
  }

  function applyLampColor(lamps, state) {
    lamps.rLamp.material = state === 'red' ? redOn : lampOff;
    lamps.yLamp.material = state === 'yellow' ? yellowOn : lampOff;
    lamps.gLamp.material = state === 'green' ? greenOn : lampOff;
  }

  let simTime = 0;

  function update(dt, focusPos) {
    simTime += dt;
    for (const junc of junctions.values()) {
      junc.timer = (junc.timer + dt) % junc.cycle;
      const dx = junc.x - focusPos.x;
      const dz = junc.z - focusPos.z;
      if (dx * dx + dz * dz > 500 * 500) continue;

      const nsState = getAxisState(junc, 0, 1);
      const ewState = getAxisState(junc, 1, 0);
      for (const l of junc.nsLights) applyLampColor(l, nsState);
      for (const l of junc.ewLights) applyLampColor(l, ewState);

      // Seconds until each axis changes colour
      const t = junc.timer;
      const left = (ends) => Math.ceil(ends.find((e) => e > t) - t);
      drawTimer(junc.nsTimer, nsState, left([12, 15, 30]));
      drawTimer(junc.ewTimer, ewState, left([15, 27, 30]));
    }
  }

  function getSignalForApproach(nodeKey, dirX, dirZ) {
    const junc = junctions.get(nodeKey);
    if (!junc) return 'green';
    return getAxisState(junc, dirX, dirZ);
  }

  function checkPlayerViolation(playerPos, playerAngle, playerSpeedKmh) {
    if (playerSpeedKmh < 14) return false;
    const dirX = Math.sin(playerAngle);
    const dirZ = Math.cos(playerAngle);
    for (const junc of junctions.values()) {
      const dx = junc.x - playerPos.x;
      const dz = junc.z - playerPos.z;
      if (dx * dx + dz * dz < 11 * 11) {
        if (simTime - junc.lastPlayerPenalty < 10) return false;
        const sig = getAxisState(junc, dirX, dirZ);
        if (sig === 'red') {
          junc.lastPlayerPenalty = simTime;
          return true;
        }
      }
    }
    return false;
  }

  return {
    junctionCount: junctions.size,
    update,
    getSignalForApproach,
    checkPlayerViolation,
  };
}
