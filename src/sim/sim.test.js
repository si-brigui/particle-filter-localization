import { describe, it, expect } from "vitest";
import { segment, raySegment, castRay, distanceToSegment, rectangle } from "./geometry";
import { mulberry32, gaussian, wrapAngle } from "./random";
import { WORLDS, isFree, randomFreePose } from "./world";
import { moveRobot, ROBOT_RADIUS } from "./robot";
import {
  systematicResample,
  effectiveSampleSize,
  estimate,
  weigh,
  logLikelihood,
  DEFAULT_PARAMS,
} from "./particleFilter";
import { createSimulation, stepSimulation, autopilot, kidnap } from "./simulation";

const apartment = WORLDS.find((w) => w.id === "apartment");

describe("geometry", () => {
  it("finds where a ray hits a wall", () => {
    const wall = segment(5, -1, 5, 1);
    expect(raySegment(0, 0, 1, 0, wall)).toBeCloseTo(5);
    expect(raySegment(0, 0, -1, 0, wall)).toBe(Infinity);
    expect(raySegment(0, 0, 0, 1, wall)).toBe(Infinity);
  });

  it("returns the nearest wall and respects the maximum range", () => {
    const box = rectangle(0, 0, 10, 4);
    expect(castRay(box, 2, 2, 0, 20)).toBeCloseTo(8);
    expect(castRay(box, 2, 2, Math.PI / 2, 20)).toBeCloseTo(2);
    expect(castRay(box, 2, 2, Math.PI / 4, 20)).toBeCloseTo(2 * Math.SQRT2);
    expect(castRay(box, 2, 2, 0, 3)).toBe(3);
  });

  it("measures the distance from a point to a segment", () => {
    const s = segment(0, 0, 4, 0);
    expect(distanceToSegment(2, 3, s)).toBeCloseTo(3);
    expect(distanceToSegment(7, 4, s)).toBeCloseTo(5);
  });
});

describe("random helpers", () => {
  it("is reproducible from a seed", () => {
    const a = mulberry32(7);
    const b = mulberry32(7);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });

  it("draws gaussian noise with the requested mean and spread", () => {
    const rand = mulberry32(3);
    const xs = Array.from({ length: 20000 }, () => gaussian(rand, 2, 0.5));
    const mean = xs.reduce((s, x) => s + x, 0) / xs.length;
    const std = Math.sqrt(xs.reduce((s, x) => s + (x - mean) ** 2, 0) / xs.length);
    expect(mean).toBeCloseTo(2, 1);
    expect(std).toBeCloseTo(0.5, 1);
  });

  it("wraps angles into [-pi, pi)", () => {
    expect(wrapAngle(3 * Math.PI)).toBeCloseTo(-Math.PI);
    expect(wrapAngle(-Math.PI / 2 - 2 * Math.PI)).toBeCloseTo(-Math.PI / 2);
  });
});

describe("robot", () => {
  it("drives forward in free space and stops in front of a wall", () => {
    const free = moveRobot(apartment, { x: 2, y: 2, t: 0 }, 1, 0, 0.5);
    expect(free.pose.x).toBeCloseTo(2.5);
    expect(free.distance).toBeCloseTo(0.5);

    const blocked = moveRobot(apartment, { x: 3.75, y: 2, t: 0 }, 1, 0, 0.5);
    expect(blocked.pose.x).toBeCloseTo(3.75);
    expect(blocked.distance).toBe(0);
  });

  it("keeps the furniture out of the free space", () => {
    expect(isFree(apartment, 1.9, 6.3)).toBe(false);
    expect(isFree(apartment, 2, 2)).toBe(true);
  });
});

describe("particle filter building blocks", () => {
  it("prefers the particle that sees what the robot sees", () => {
    const truth = { x: 2, y: 2, t: 0.4 };
    const angles = [0, Math.PI / 2, Math.PI, -Math.PI / 2];
    const ranges = angles.map((a) => castRay(apartment.walls, truth.x, truth.y, truth.t + a, 6));
    const good = logLikelihood(apartment, truth, ranges, angles, 6, 0.3);
    const bad = logLikelihood(apartment, { x: 10, y: 3.5, t: 2 }, ranges, angles, 6, 0.3);
    expect(good).toBeGreaterThan(bad);
    const w = weigh(apartment, [truth, { x: 10, y: 3.5, t: 2 }], ranges, angles, 6, 0.3);
    expect(w[0]).toBeGreaterThan(0.99);
  });

  it("resamples systematically: keeps the count and copies heavy particles", () => {
    const particles = [0, 1, 2, 3].map((i) => ({ x: i, y: 0, t: 0 }));
    const weights = new Float64Array([0.7, 0.1, 0.1, 0.1]);
    const out = systematicResample(particles, weights, mulberry32(1));
    expect(out).toHaveLength(4);
    expect(out.filter((p) => p.x === 0).length).toBeGreaterThanOrEqual(2);
    expect(out[0]).not.toBe(particles[0]);
  });

  it("computes the effective sample size", () => {
    expect(effectiveSampleSize(new Float64Array([0.25, 0.25, 0.25, 0.25]))).toBeCloseTo(4);
    expect(effectiveSampleSize(new Float64Array([1, 0, 0, 0]))).toBeCloseTo(1);
  });

  it("averages headings correctly across the -pi/pi border", () => {
    const e = estimate(
      [
        { x: 0, y: 0, t: Math.PI - 0.1 },
        { x: 2, y: 0, t: -Math.PI + 0.1 },
      ],
      new Float64Array([0.5, 0.5])
    );
    expect(e.x).toBeCloseTo(1);
    expect(Math.abs(e.t)).toBeCloseTo(Math.PI, 3);
  });
});

describe("full localization", () => {
  it("finds the robot in the apartment from a uniform start", () => {
    const sim = createSimulation(apartment, { seed: 11, count: 800, params: DEFAULT_PARAMS });
    for (let i = 0; i < 400; i++) stepSimulation(sim, autopilot(sim));
    expect(sim.error).toBeLessThan(0.35);
    expect(sim.headingError).toBeLessThan(0.3);
  }, 30000);

  it("converges reliably across many random starts", () => {
    let converged = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const sim = createSimulation(apartment, { seed, count: 800, params: DEFAULT_PARAMS });
      for (let i = 0; i < 250; i++) stepSimulation(sim, autopilot(sim));
      if (sim.error < 0.3) converged += 1;
    }
    expect(converged).toBe(10);
  }, 60000);

  it("recovers after the robot is kidnapped", () => {
    const sim = createSimulation(apartment, { seed: 5, count: 800, params: DEFAULT_PARAMS });
    for (let i = 0; i < 300; i++) stepSimulation(sim, autopilot(sim));
    const before = { ...sim.truth };
    kidnap(sim);
    expect(Math.hypot(sim.truth.x - before.x, sim.truth.y - before.y)).toBeGreaterThan(1.5);
    const errors = [];
    for (let i = 0; i < 400; i++) errors.push(stepSimulation(sim, autopilot(sim)).error);
    const last = errors.slice(-60).sort((a, b) => a - b);
    expect(last[30]).toBeLessThan(0.3);
  }, 30000);
});

describe("autopilot", () => {
  it("drives the whole route from any free start, also around walls", () => {
    for (const world of WORLDS) {
      const rand = mulberry32(3);
      for (let k = 0; k < 30; k++) {
        const sim = { world, truth: randomFreePose(world, rand, 0.32), waypoint: 1 };
        const reached = new Set();
        for (let i = 0; i < 4000 && reached.size < world.route.length; i++) {
          const before = sim.waypoint;
          const control = autopilot(sim);
          sim.truth = moveRobot(world, sim.truth, control.v, control.w, 1 / 15).pose;
          if (sim.waypoint !== before) reached.add(before);
        }
        expect(reached.size).toBe(world.route.length);
      }
    }
  }, 60000);

  it("never drops a kidnapped robot onto a wall", () => {
    const sim = createSimulation(apartment, { seed: 9, count: 50 });
    for (let k = 0; k < 200; k++) {
      kidnap(sim);
      expect(isFree(apartment, sim.truth.x, sim.truth.y, ROBOT_RADIUS)).toBe(true);
    }
  });
});

