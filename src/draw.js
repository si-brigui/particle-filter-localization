export const COLORS = {
  bg: "#0d0d16",
  floor: "#12121d",
  wall: "#cfd0dd",
  block: "#3a3a52",
  particle: "rgba(146, 132, 255, 0.55)",
  ray: "rgba(251, 191, 36, 0.45)",
  hit: "#fbbf24",
  truth: "#34d399",
  estimate: "#f472b6",
  route: "rgba(255, 255, 255, 0.08)",
};

function arrow(ctx, x, y, t, size, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(t);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(size, 0);
  ctx.lineTo(-size * 0.6, size * 0.6);
  ctx.lineTo(-size * 0.3, 0);
  ctx.lineTo(-size * 0.6, -size * 0.6);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export function drawScene(ctx, sim, scale, options) {
  const { world } = sim;
  const W = world.width * scale;
  const H = world.height * scale;
  const X = (x) => x * scale;
  const Y = (y) => H - y * scale;

  ctx.fillStyle = COLORS.floor;
  ctx.fillRect(0, 0, W, H);

  if (options.showRoute) {
    ctx.strokeStyle = COLORS.route;
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 8]);
    ctx.beginPath();
    world.route.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(X(x), Y(y)) : ctx.lineTo(X(x), Y(y))));
    ctx.closePath();
    ctx.stroke();
    ctx.setLineDash([]);
  }

  ctx.fillStyle = COLORS.block;
  for (const [x1, y1, x2, y2] of world.blocks) {
    ctx.fillRect(X(x1), Y(y2), (x2 - x1) * scale, (y2 - y1) * scale);
  }

  ctx.strokeStyle = COLORS.wall;
  ctx.lineWidth = Math.max(2, scale * 0.07);
  ctx.lineCap = "round";
  ctx.beginPath();
  for (const s of world.walls) {
    ctx.moveTo(X(s.x1), Y(s.y1));
    ctx.lineTo(X(s.x2), Y(s.y2));
  }
  ctx.stroke();

  ctx.fillStyle = COLORS.particle;
  const r = Math.max(1.2, scale * 0.035);
  for (const p of sim.particles) {
    ctx.fillRect(X(p.x) - r, Y(p.y) - r, r * 2, r * 2);
  }

  const truth = sim.truth;
  if (options.showRays && sim.lastRanges.length) {
    ctx.strokeStyle = COLORS.ray;
    ctx.lineWidth = 1;
    ctx.beginPath();
    sim.angles.forEach((a, k) => {
      const d = sim.lastRanges[k];
      ctx.moveTo(X(truth.x), Y(truth.y));
      ctx.lineTo(X(truth.x + Math.cos(truth.t + a) * d), Y(truth.y + Math.sin(truth.t + a) * d));
    });
    ctx.stroke();
    ctx.fillStyle = COLORS.hit;
    sim.angles.forEach((a, k) => {
      const d = sim.lastRanges[k];
      if (d >= sim.params.maxRange - 0.01) return;
      ctx.beginPath();
      ctx.arc(X(truth.x + Math.cos(truth.t + a) * d), Y(truth.y + Math.sin(truth.t + a) * d), 2.5, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  ctx.fillStyle = COLORS.truth;
  ctx.beginPath();
  ctx.arc(X(truth.x), Y(truth.y), scale * 0.22, 0, Math.PI * 2);
  ctx.fill();
  arrow(ctx, X(truth.x), Y(truth.y), -truth.t, scale * 0.2, "#0d3b2c");

  const est = sim.estimate;
  if (est) {
    ctx.strokeStyle = COLORS.estimate;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(X(est.x), Y(est.y), Math.max(scale * 0.25, est.spread * scale), 0, Math.PI * 2);
    ctx.stroke();
    arrow(ctx, X(est.x), Y(est.y), -est.t, scale * 0.28, COLORS.estimate);
  }
}

export function drawErrorChart(ctx, history, width, height, maxError = 3) {
  ctx.clearRect(0, 0, width, height);
  ctx.strokeStyle = "rgba(255,255,255,0.08)";
  ctx.lineWidth = 1;
  [0.5, 1, 2].forEach((v) => {
    const y = height - (v / maxError) * height;
    ctx.beginPath();
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(width, y + 0.5);
    ctx.stroke();
  });
  ctx.fillStyle = "rgba(255,255,255,0.45)";
  ctx.font = "11px Inter, system-ui, sans-serif";
  ctx.fillText("2 m", 4, height - (2 / maxError) * height - 3);
  ctx.fillText("0.5 m", 4, height - (0.5 / maxError) * height - 3);
  if (history.length < 2) return;
  ctx.strokeStyle = COLORS.estimate;
  ctx.lineWidth = 2;
  ctx.beginPath();
  const n = history.length;
  history.forEach((e, i) => {
    const x = (i / (600 - 1)) * width + (width - ((n - 1) / (600 - 1)) * width);
    const y = height - (Math.min(e, maxError) / maxError) * height;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();
}
