# Particle Filter Localization

**Live demo:** [localisation-4.netlify.app](https://localisation-4.netlify.app/)

**Where am I?** A robot has a map of an apartment but does not know where it is. It can only measure distances to the walls around it, and those measurements are noisy. This project shows how a **particle filter** (Monte Carlo localization) finds the robot anyway, live in the browser.

![The particle cloud after three updates: a few clusters of guesses survive](docs/searching.jpg)

## Try it

- Press **Step** to watch one update at a time, or **Play** to run it.
- Each purple dot is one guess of the robot's position and heading. The pink arrow and circle show the filter's estimate and how unsure it is.
- **Kidnap the robot** teleports it somewhere else. The filter notices that the measurements no longer fit and starts searching again.
- Change the **number of distance sensors**, the **sensor noise** and the **number of particles**, or drive yourself with the arrow keys or WASD.
- The **symmetric house** shows the hard case: both halves look the same, so the filter can be confident and wrong until the robot sees something that tells them apart.

![Localized: the cloud has collapsed onto the real robot](docs/localized.jpg)

## How it works

Every update runs the same four steps:

1. **Predict.** Move every particle by the robot's odometry (how far it thinks it drove and turned), plus random noise, because wheels slip.
2. **Weigh.** Cast the same sensor beams from every particle on the map and compare them with the real measurements. Guesses that would see the same distances get a high weight.
3. **Resample.** When only a few particles carry the weight (low effective sample size), draw a new set of particles in proportion to the weights (systematic resampling), then add a little jitter.
4. **Recover.** Augmented MCL keeps a short-term and a long-term average of how well the measurements fit. When the short-term fit drops (for example after a kidnapping), a share of the particles is replaced by random guesses so the filter can search again.

Details that matter in practice:

- **Robust sensor model.** Each beam's likelihood mixes a Gaussian around the expected distance with a small uniform part, so one bad reading cannot wipe out a good guess.
- **Tempered weights.** The log-likelihood is divided by a temperature so the cloud does not collapse onto one lucky particle in the first step (particle deprivation).
- **Log weights.** Weights are computed in log space and normalized by subtracting the maximum, which avoids numerical underflow with many beams.
- **Circular mean.** The estimated heading averages sines and cosines, so angles near ±180° are handled correctly.

```
src/
  sim/
    random.js          seeded random numbers, Gaussian noise, angle wrapping
    geometry.js        rays, segments, distances (the sensor simulation)
    world.js           the two maps and free-space checks
    robot.js           motion with collisions, range sensor, steering
    particleFilter.js  predict, weigh, resample, estimate, recovery
    simulation.js      ties robot, sensors and filter together; autopilot
    sim.test.js        unit and end-to-end tests
  draw.js              canvas rendering of the map, particles and chart
  App.jsx              controls, animation loop, statistics
```

## Tests

```bash
npm test
```

15 tests cover the geometry, the random helpers, the motion and sensor models, resampling, the effective sample size and the circular mean. End-to-end tests run the whole filter: it must localize the robot from a uniform start on **10 out of 10** random seeds, and recover after the robot is kidnapped.

## Run locally

```bash
npm install
npm run dev
```

`npm run build` produces a static `dist/` folder for any static host (a Netlify `_redirects` file is included).

## Background

The method follows the classic Monte Carlo localization and Augmented MCL algorithms from *Probabilistic Robotics* by Thrun, Burgard and Fox.

---

Built by [Mohamed Radhi Brigui](https://mohamed-radhi-brigui-portfolio.netlify.app), M.Sc. Computer Science student at TU Braunschweig (AI and robotics).

## License

[MIT](LICENSE)
