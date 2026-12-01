import { distanceToWalls, castRay } from "./geometry";
import { ROBOT_RADIUS } from "./robot";

const CELL = 0.1;
const CLEARANCE = ROBOT_RADIUS + 0.08;
const LOOKAHEAD = 1.5;

const grids = new WeakMap();

function buildGrid(world) {
  const cols = Math.ceil(world.width / CELL);
  const rows = Math.ceil(world.height / CELL);
  const free = new Uint8Array(cols * rows);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = (c + 0.5) * CELL;
      const y = (r + 0.5) * CELL;
      const inBlock = world.blocks.some(([x1, y1, x2, y2]) => x > x1 && x < x2 && y > y1 && y < y2);
      free[r * cols + c] = !inBlock && distanceToWalls(world.walls, x, y) >= CLEARANCE ? 1 : 0;
    }
  }
  return { cols, rows, free, fields: new Map() };
}

function gridOf(world) {
  if (!grids.has(world)) grids.set(world, buildGrid(world));
  return grids.get(world);
}

function cellOf(grid, x, y) {
  const c = Math.min(grid.cols - 1, Math.max(0, Math.floor(x / CELL)));
  const r = Math.min(grid.rows - 1, Math.max(0, Math.floor(y / CELL)));
  return r * grid.cols + c;
}

function center(grid, i) {
  return [((i % grid.cols) + 0.5) * CELL, (Math.floor(i / grid.cols) + 0.5) * CELL];
}

function neighbours(grid, i) {
  const c = i % grid.cols;
  const r = Math.floor(i / grid.cols);
  const out = [];
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (!dr && !dc) continue;
      const nc = c + dc;
      const nr = r + dr;
      if (nc < 0 || nr < 0 || nc >= grid.cols || nr >= grid.rows) continue;
      const j = nr * grid.cols + nc;
      if (!grid.free[j]) continue;
      if (dr && dc && (!grid.free[r * grid.cols + nc] || !grid.free[nr * grid.cols + c])) continue;
      out.push([j, dr && dc ? Math.SQRT2 : 1]);
    }
  }
  return out;
}

function nearestFree(grid, start, accept = () => true) {
  const seen = new Set([start]);
  const queue = [start];
  for (let k = 0; k < queue.length; k++) {
    const i = queue[k];
    if (grid.free[i] && accept(i)) return i;
    const c = i % grid.cols;
    const r = Math.floor(i / grid.cols);
    for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nc = c + dc;
      const nr = r + dr;
      if (nc < 0 || nr < 0 || nc >= grid.cols || nr >= grid.rows) continue;
      const j = nr * grid.cols + nc;
      if (!seen.has(j)) {
        seen.add(j);
        queue.push(j);
      }
    }
  }
  return start;
}

function distanceField(grid, target) {
  const key = `${target[0]},${target[1]}`;
  if (grid.fields.has(key)) return grid.fields.get(key);
  const dist = new Float64Array(grid.free.length).fill(Infinity);
  const goal = nearestFree(grid, cellOf(grid, target[0], target[1]));
  dist[goal] = 0;
  const open = [goal];
  while (open.length) {
    let best = 0;
    for (let k = 1; k < open.length; k++) if (dist[open[k]] < dist[open[best]]) best = k;
    const i = open[best];
    open[best] = open[open.length - 1];
    open.pop();
    for (const [j, cost] of neighbours(grid, i)) {
      if (dist[i] + cost < dist[j]) {
        if (dist[j] === Infinity) open.push(j);
        dist[j] = dist[i] + cost;
      }
    }
  }
  grid.fields.set(key, dist);
  return dist;
}

function clearLine(world, from, to) {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const distance = Math.hypot(dx, dy);
  if (distance < 1e-9) return true;
  const angle = Math.atan2(dy, dx);
  for (const side of [-1, 0, 1]) {
    const ox = from[0] + side * ROBOT_RADIUS * Math.cos(angle + Math.PI / 2);
    const oy = from[1] + side * ROBOT_RADIUS * Math.sin(angle + Math.PI / 2);
    if (castRay(world.walls, ox, oy, angle, distance) < distance - 0.02) return false;
  }
  return true;
}

export function pathTo(world, pose, target) {
  const grid = gridOf(world);
  const dist = distanceField(grid, target);
  const reachable = (j) => {
    const [x, y] = center(grid, j);
    const d = Math.hypot(x - pose.x, y - pose.y);
    return d < 1e-9 || castRay(world.walls, pose.x, pose.y, Math.atan2(y - pose.y, x - pose.x), d) >= d - 1e-6;
  };
  let i = nearestFree(grid, cellOf(grid, pose.x, pose.y), reachable);
  if (dist[i] === Infinity) return null;
  const path = [center(grid, i)];
  while (dist[i] > 0) {
    let next = -1;
    for (const [j, cost] of neighbours(grid, i)) {
      if (dist[j] + cost <= dist[i] + 1e-9 && (next < 0 || dist[j] < dist[next])) next = j;
    }
    if (next < 0) break;
    i = next;
    path.push(center(grid, i));
  }
  path.push(target);
  return path;
}

export function lookaheadPoint(world, pose, target) {
  const from = [pose.x, pose.y];
  if (clearLine(world, from, target)) return target;
  const path = pathTo(world, pose, target);
  if (!path) return target;
  let point = path[Math.min(1, path.length - 1)];
  for (const p of path) {
    if (Math.hypot(p[0] - pose.x, p[1] - pose.y) > LOOKAHEAD) break;
    if (clearLine(world, from, p)) point = p;
  }
  return point;
}
