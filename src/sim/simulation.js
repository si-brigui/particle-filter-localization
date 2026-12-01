import { mulberry32, gaussian, wrapAngle } from "./random";
import { randomFreePose } from "./world";
import { moveRobot, sense, beamAngles, steerTowards, ROBOT_RADIUS } from "./robot";
import { lookaheadPoint } from "./navigation";
import { createParticles, filterStep, createRecoveryState, DEFAULT_PARAMS } from "./particleFilter";

export function createSimulation(world, { seed = 1, count = 1000, params = DEFAULT_PARAMS } = {}) {
  const rand = mulberry32(seed);
  return {
    world,
    params,
    rand,
    truth: { ...world.start },
    particles: createParticles(world, count, rand),
    weights: null,
    estimate: null,
    lastRanges: [],
    angles: beamAngles(params.beams),
    waypoint: 1,
    step: 0,
    error: null,
    headingError: null,
    ess: count,
    history: [],
    resamples: 0,
    recovery: createRecoveryState(),
    injectionRate: 0,
  };
}

export function autopilot(sim, speed = 0.9) {
  const { world, truth } = sim;
  const route = world.route;
  const target = route[sim.waypoint % route.length];
  const distance = Math.hypot(target[0] - truth.x, target[1] - truth.y);
  if (distance < 0.25) {
    sim.waypoint = (sim.waypoint + 1) % route.length;
    return autopilot(sim, speed);
  }
  const cmd = steerTowards(truth, lookaheadPoint(world, truth, target), speed);
  return { ...cmd, distance };
}

export function stepSimulation(sim, control, dt = 1 / 15) {
  const { world, params, rand } = sim;
  const moved = moveRobot(world, sim.truth, control.v, control.w, dt);
  sim.truth = moved.pose;

  const odometry = {
    distance: moved.distance * (1 + gaussian(rand, 0, 0.05)),
    turn: moved.turn + gaussian(rand, 0, 0.02),
  };
  const angles = sim.angles;
  const ranges = sense(world, sim.truth, angles, params.maxRange, params.sensorNoise, rand);

  const result = filterStep(world, sim.particles, sim.weights, odometry, ranges, angles, params, rand, sim.recovery);
  sim.injectionRate = result.rate;
  sim.particles = result.particles;
  sim.weights = result.weights;
  sim.estimate = result.estimate;
  sim.ess = result.ess;
  sim.lastRanges = ranges;
  if (result.resampled) sim.resamples += 1;

  sim.error = Math.hypot(sim.estimate.x - sim.truth.x, sim.estimate.y - sim.truth.y);
  sim.headingError = Math.abs(wrapAngle(sim.estimate.t - sim.truth.t));
  sim.step += 1;
  sim.history.push(sim.error);
  if (sim.history.length > 600) sim.history.shift();
  return sim;
}

export function kidnap(sim) {
  sim.truth = randomFreePose(sim.world, sim.rand, ROBOT_RADIUS + 0.1);
  return sim;
}

export function setBeams(sim, beams) {
  sim.params = { ...sim.params, beams };
  sim.angles = beamAngles(beams);
  return sim;
}
