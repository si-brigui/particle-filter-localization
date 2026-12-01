export function segment(x1, y1, x2, y2) {
  return { x1, y1, x2, y2 };
}

export function rectangle(x1, y1, x2, y2) {
  return [
    segment(x1, y1, x2, y1),
    segment(x2, y1, x2, y2),
    segment(x2, y2, x1, y2),
    segment(x1, y2, x1, y1),
  ];
}

export function raySegment(ox, oy, dx, dy, s) {
  const sx = s.x2 - s.x1;
  const sy = s.y2 - s.y1;
  const denom = dx * sy - dy * sx;
  if (Math.abs(denom) < 1e-12) return Infinity;
  const px = s.x1 - ox;
  const py = s.y1 - oy;
  const t = (px * sy - py * sx) / denom;
  const u = (px * dy - py * dx) / denom;
  if (t >= 0 && u >= 0 && u <= 1) return t;
  return Infinity;
}

export function castRay(walls, x, y, angle, maxRange) {
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  let best = maxRange;
  for (let i = 0; i < walls.length; i++) {
    const t = raySegment(x, y, dx, dy, walls[i]);
    if (t < best) best = t;
  }
  return best;
}

export function distanceToSegment(px, py, s) {
  const sx = s.x2 - s.x1;
  const sy = s.y2 - s.y1;
  const len2 = sx * sx + sy * sy;
  let t = len2 === 0 ? 0 : ((px - s.x1) * sx + (py - s.y1) * sy) / len2;
  t = Math.max(0, Math.min(1, t));
  const cx = s.x1 + t * sx;
  const cy = s.y1 + t * sy;
  return Math.hypot(px - cx, py - cy);
}

export function distanceToWalls(walls, x, y) {
  let best = Infinity;
  for (let i = 0; i < walls.length; i++) {
    const d = distanceToSegment(x, y, walls[i]);
    if (d < best) best = d;
  }
  return best;
}
