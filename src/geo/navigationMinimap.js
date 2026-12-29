/**
 * Phase 32: GTA-Style Rotating Canvas Minimap
 * Renders nearby OSM roads, remaining cyan GPS route, destination marker,
 * and player heading arrow with Heading-Up / North-Up toggle.
 */
export function createNavigationMinimap(canvasEl, paths = []) {
  if (!canvasEl) return { update: () => {}, toggleNorthUp: () => false };
  const ctx = canvasEl.getContext('2d');
  let northUp = false;

  function toggleNorthUp() {
    northUp = !northUp;
    return northUp;
  }

  function update(playerPos, playerAngle = 0, routePoints = [], closestIdx = 0, destPos = null) {
    if (!ctx || !playerPos) return;
    const w = canvasEl.width;
    const h = canvasEl.height;
    const cx = w / 2;
    const cy = h / 2;
    const scale = 0.24; // ~220m radius visible
    const rot = northUp ? 0 : playerAngle;

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#111519';
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);

    // Draw nearby OSM roads
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const p of paths) {
      if (!p.q?.length) continue;
      const p0 = p.q[0];
      if (Math.abs(p0.x - playerPos.x) > 420 && Math.abs(p0.y - playerPos.z) > 420) continue;
      ctx.strokeStyle = p.layer === 1 ? '#646e78' : '#3a424a';
      ctx.lineWidth = Math.max(1.5, p.w * scale * 0.85);
      ctx.beginPath();
      for (let i = 0; i < p.q.length; i++) {
        const rx = (p.q[i].x - playerPos.x) * scale;
        const ry = (p.q[i].y - playerPos.z) * scale;
        if (i === 0) ctx.moveTo(rx, ry);
        else ctx.lineTo(rx, ry);
      }
      ctx.stroke();
    }

    // Draw remaining GTA-style purple GPS route
    if (routePoints && routePoints.length >= 2) {
      const start = Math.max(0, closestIdx);
      ctx.beginPath();
      for (let i = start; i < routePoints.length; i++) {
        const rx = (routePoints[i].x - playerPos.x) * scale;
        const ry = (routePoints[i].z - playerPos.z) * scale;
        if (i === start) ctx.moveTo(rx, ry);
        else ctx.lineTo(rx, ry);
      }
      ctx.strokeStyle = 'rgba(126, 34, 206, 0.55)';
      ctx.lineWidth = 6.2;
      ctx.stroke();

      ctx.strokeStyle = '#e879f9';
      ctx.lineWidth = 3.2;
      ctx.stroke();
    }

    // Purple destination marker
    if (destPos) {
      const dx = (destPos.x - playerPos.x) * scale;
      const dy = (destPos.z - playerPos.z) * scale;
      ctx.fillStyle = '#d946ef';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(dx, dy, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();

    // Player arrow at center
    ctx.save();
    ctx.translate(cx, cy);
    if (northUp) ctx.rotate(-playerAngle);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#1f4d3a';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(5, 6);
    ctx.lineTo(0, 3);
    ctx.lineTo(-5, 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  return { update, toggleNorthUp, isNorthUp: () => northUp };
}
