import { castRay } from "./geometry";
import { isFree, randomFreePose } from "./world";
import { gaussian, wrapAngle } from "./random";

export function createParticles(world, count, rand) {
  return Array.from({ length: count }, () => randomFreePose(world, rand));
}

export function predict(particles, distance, turn, noise, rand) {
  for (const p of particles) {
    const t = wrapAngle(p.t + turn + gaussian(rand, 0, noise.turn * Math.abs(turn) + noise.turnBase));
    const d = distance + gaussian(rand, 0, noise.move * Math.abs(distance) + noise.moveBase);
    p.t = t;
    p.x += Math.cos(t) * d;
    p.y += Math.sin(t) * d;
  }
}

export function logLikelihood(world, p, ranges, angles, maxRange, sigma, outlier = 0.1) {
  if (!isFree(world, p.x, p.y, 0.05)) return -Infinity;
  const norm = 1 / (Math.sqrt(2 * Math.PI) * sigma);
  const floor = outlier / maxRange;
  let sum = 0;
  for (let k = 0; k < angles.length; k++) {
    const expected = castRay(world.walls, p.x, p.y, p.t + angles[k], maxRange);
    const e = ranges[k] - expected;
    const hit = (1 - outlier) * norm * Math.exp(-(e * e) / (2 * sigma * sigma));
    sum += Math.log(hit + floor);
  }
  return sum;
}

export function roughen(particles, noise, rand) {
  for (const p of particles) {
    p.x += gaussian(rand, 0, noise.position);
    p.y += gaussian(rand, 0, noise.position);
    p.t = wrapAngle(p.t + gaussian(rand, 0, noise.heading));
  }
}

export function meanLikelihood(logLik, beams, temperature = 1) {
  let total = 0;
  for (let i = 0; i < logLik.length; i++) total += Math.exp((logLik[i] * temperature) / beams);
  return total / logLik.length;
}

export function weigh(world, particles, ranges, angles, maxRange, sigma, prior = null, out = null, temperature = 1) {
  const n = particles.length;
  const logw = new Float64Array(n);
  let max = -Infinity;
  for (let i = 0; i < n; i++) {
    logw[i] = logLikelihood(world, particles[i], ranges, angles, maxRange, sigma) / temperature;
    if (out) out[i] = logw[i];
    if (prior) logw[i] += Math.log(prior[i]);
    if (logw[i] > max) max = logw[i];
  }
  const w = new Float64Array(n);
  if (max === -Infinity) return w.fill(1 / n);
  let total = 0;
  for (let i = 0; i < n; i++) {
    w[i] = Math.exp(logw[i] - max);
    total += w[i];
  }
  for (let i = 0; i < n; i++) w[i] /= total;
  return w;
}

export function effectiveSampleSize(weights) {
  let s = 0;
  for (let i = 0; i < weights.length; i++) s += weights[i] * weights[i];
  return s === 0 ? 0 : 1 / s;
}

export function systematicResample(particles, weights, rand) {
  const n = particles.length;
  const out = new Array(n);
  const step = 1 / n;
  let u = rand() * step;
  let cumulative = weights[0];
  let i = 0;
  for (let k = 0; k < n; k++) {
    while (u > cumulative && i < n - 1) {
      i += 1;
      cumulative += weights[i];
    }
    const p = particles[i];
    out[k] = { x: p.x, y: p.y, t: p.t };
    u += step;
  }
  return out;
}

export function estimate(particles, weights) {
  let x = 0;
  let y = 0;
  let s = 0;
  let c = 0;
  for (let i = 0; i < particles.length; i++) {
    const w = weights[i];
    x += w * particles[i].x;
    y += w * particles[i].y;
    s += w * Math.sin(particles[i].t);
    c += w * Math.cos(particles[i].t);
  }
  let spread = 0;
  for (let i = 0; i < particles.length; i++) {
    spread += weights[i] * Math.hypot(particles[i].x - x, particles[i].y - y);
  }
  return { x, y, t: Math.atan2(s, c), spread };
}

export function injectRandom(world, particles, fraction, rand) {
  const count = Math.floor(particles.length * fraction);
  for (let k = 0; k < count; k++) {
    const i = Math.floor(rand() * particles.length);
    particles[i] = randomFreePose(world, rand);
  }
  return count;
}

export const DEFAULT_PARAMS = {
  beams: 12,
  maxRange: 6,
  sensorNoise: 0.15,
  modelSigma: 0.45,
  motionNoise: { move: 0.12, moveBase: 0.01, turn: 0.15, turnBase: 0.015 },
  temperature: 3,
  roughening: { position: 0.02, heading: 0.015 },
  recovery: true,
  alphaSlow: 0.01,
  alphaFast: 0.2,
  maxInjection: 0.2,
};

export function createRecoveryState() {
  return { slow: 0, fast: 0 };
}

export function injectionRate(recovery, likelihood, params) {
  recovery.slow = recovery.slow === 0 ? likelihood : recovery.slow + params.alphaSlow * (likelihood - recovery.slow);
  recovery.fast = recovery.fast === 0 ? likelihood : recovery.fast + params.alphaFast * (likelihood - recovery.fast);
  if (!params.recovery || recovery.slow === 0) return 0;
  return Math.min(params.maxInjection, Math.max(0, 1 - recovery.fast / recovery.slow));
}

export function filterStep(world, particles, prior, odometry, ranges, angles, params, rand, recovery) {
  predict(particles, odometry.distance, odometry.turn, params.motionNoise, rand);
  const logLik = new Float64Array(particles.length);
  const temperature = params.temperature ?? 1;
  const weights = weigh(world, particles, ranges, angles, params.maxRange, params.modelSigma, prior, logLik, temperature);
  const est = estimate(particles, weights);
  const ess = effectiveSampleSize(weights);
  const rate = injectionRate(recovery, meanLikelihood(logLik, angles.length, temperature), params);
  if (ess >= particles.length / 2 && rate === 0) {
    return { particles, weights, estimate: est, ess, resampled: false, injected: 0, rate };
  }
  const next = systematicResample(particles, weights, rand);
  if (params.roughening) roughen(next, params.roughening, rand);
  const injected = rate > 0 ? injectRandom(world, next, rate, rand) : 0;
  return { particles: next, weights: null, estimate: est, ess, resampled: true, injected, rate };
}
