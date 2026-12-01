import { castRay } from "./geometry";
import { isFree } from "./world";
import { gaussian, wrapAngle } from "./random";

export const ROBOT_RADIUS = 0.22;

export function moveRobot(world, pose, v, w, dt) {
  const t = wrapAngle(pose.t + w * dt);
  const step = v * dt;
  const x = pose.x + Math.cos(t) * step;
  const y = pose.y + Math.sin(t) * step;
  const direction = step >= 0 ? t : t + Math.PI;
  const reach = Math.abs(step) + ROBOT_RADIUS;
  const pathClear = castRay(world.walls, pose.x, pose.y, direction, reach) >= reach;
  if (pathClear && isFree(world, x, y, ROBOT_RADIUS)) {
    return { pose: { x, y, t }, distance: v * dt, turn: wrapAngle(t - pose.t) };
  }
  return { pose: { x: pose.x, y: pose.y, t }, distance: 0, turn: wrapAngle(t - pose.t) };
}

export function beamAngles(count) {
  return Array.from({ length: count }, (_, k) => (k * 2 * Math.PI) / count);
}

export function expectedRanges(world, pose, angles, maxRange) {
  return angles.map((a) => castRay(world.walls, pose.x, pose.y, pose.t + a, maxRange));
}

export function sense(world, pose, angles, maxRange, noise, rand) {
  return expectedRanges(world, pose, angles, maxRange).map((r) =>
    Math.max(0, Math.min(maxRange, r + gaussian(rand, 0, noise)))
  );
}

export function steerTowards(pose, target, speed) {
  const dx = target[0] - pose.x;
  const dy = target[1] - pose.y;
  const heading = Math.atan2(dy, dx);
  const error = wrapAngle(heading - pose.t);
  const w = Math.max(-2.2, Math.min(2.2, 3 * error));
  const v = Math.abs(error) > 0.9 ? 0 : speed * (1 - Math.abs(error) / 1.2);
  return { v, w, distance: Math.hypot(dx, dy) };
}
