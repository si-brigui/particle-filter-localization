import { useEffect, useRef, useState } from "react";
import { WORLDS } from "./sim/world";
import { DEFAULT_PARAMS, createParticles } from "./sim/particleFilter";
import { createSimulation, stepSimulation, autopilot, kidnap, setBeams } from "./sim/simulation";
import { drawScene, drawErrorChart, COLORS } from "./draw";
import "./App.css";

const STEP_DT = 1 / 15;
const SPEEDS = [1, 2, 4];
const BEAMS = [4, 8, 12, 24];
const KEYS = {
  ArrowUp: "up",
  KeyW: "up",
  ArrowDown: "down",
  KeyS: "down",
  ArrowLeft: "left",
  KeyA: "left",
  ArrowRight: "right",
  KeyD: "right",
};

function manualControl(keys) {
  const v = (keys.up ? 1 : 0) - (keys.down ? 0.6 : 0);
  const w = (keys.left ? 1.6 : 0) - (keys.right ? 1.6 : 0);
  return { v, w };
}

function format(value, digits = 2) {
  return value == null || Number.isNaN(value) ? "–" : value.toFixed(digits);
}

export default function App() {
  const [worldId, setWorldId] = useState("apartment");
  const [count, setCount] = useState(1000);
  const [beams, setBeamCount] = useState(DEFAULT_PARAMS.beams);
  const [sensorNoise, setSensorNoise] = useState(DEFAULT_PARAMS.sensorNoise);
  const [recovery, setRecovery] = useState(true);
  const [running, setRunning] = useState(false);
  const [auto, setAuto] = useState(true);
  const [speed, setSpeed] = useState(1);
  const [showRays, setShowRays] = useState(true);
  const [stats, setStats] = useState(null);
  const [scale, setScale] = useState(70);

  const world = WORLDS.find((w) => w.id === worldId);
  const simRef = useRef(null);
  const canvasRef = useRef(null);
  const chartRef = useRef(null);
  const wrapRef = useRef(null);
  const keysRef = useRef({});
  const settingsRef = useRef({ running, auto, speed, showRays, scale });
  const paramsRef = useRef({ beams, sensorNoise, recovery });

  useEffect(() => {
    settingsRef.current = { running, auto, speed, showRays, scale };
  }, [running, auto, speed, showRays, scale]);

  useEffect(() => {
    const p = paramsRef.current;
    simRef.current = createSimulation(world, {
      seed: Math.floor(Math.random() * 1e9),
      count,
      params: { ...DEFAULT_PARAMS, beams: p.beams, sensorNoise: p.sensorNoise, recovery: p.recovery },
    });
  }, [world, count]);

  useEffect(() => {
    paramsRef.current = { beams, sensorNoise, recovery };
    const sim = simRef.current;
    if (!sim) return;
    sim.params = { ...sim.params, sensorNoise, recovery };
    setBeams(sim, beams);
  }, [beams, sensorNoise, recovery]);

  useEffect(() => {
    const fit = () => {
      const width = wrapRef.current?.clientWidth ?? 840;
      setScale(Math.max(26, Math.floor(width / world.width)));
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(wrapRef.current);
    return () => ro.disconnect();
  }, [world.width]);

  useEffect(() => {
    const down = (e) => {
      const k = KEYS[e.code];
      if (!k) return;
      e.preventDefault();
      keysRef.current[k] = true;
    };
    const up = (e) => {
      const k = KEYS[e.code];
      if (k) keysRef.current[k] = false;
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, []);

  useEffect(() => {
    let frame = 0;
    let last = performance.now();
    let acc = 0;
    let lastStats = 0;

    const loop = (now) => {
      const s = settingsRef.current;
      const sim = simRef.current;
      const elapsed = Math.min(0.25, (now - last) / 1000);
      last = now;
      if (!sim) {
        frame = requestAnimationFrame(loop);
        return;
      }

      if (s.running) {
        acc += elapsed * s.speed;
        while (acc >= STEP_DT) {
          const keys = keysRef.current;
          const manual = keys.up || keys.down || keys.left || keys.right;
          const control = manual || !s.auto ? manualControl(keys) : autopilot(sim);
          stepSimulation(sim, control, STEP_DT);
          acc -= STEP_DT;
        }
      }

      const canvas = canvasRef.current;
      if (canvas) {
        const dpr = window.devicePixelRatio || 1;
        const w = sim.world.width * s.scale;
        const h = sim.world.height * s.scale;
        if (canvas.width !== Math.round(w * dpr)) {
          canvas.width = Math.round(w * dpr);
          canvas.height = Math.round(h * dpr);
          canvas.style.width = `${w}px`;
          canvas.style.height = `${h}px`;
        }
        const ctx = canvas.getContext("2d");
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        drawScene(ctx, sim, s.scale, { showRays: s.showRays, showRoute: s.auto });
      }

      const chart = chartRef.current;
      if (chart) {
        const dpr = window.devicePixelRatio || 1;
        const w = chart.clientWidth;
        const h = chart.clientHeight;
        if (chart.width !== Math.round(w * dpr)) {
          chart.width = Math.round(w * dpr);
          chart.height = Math.round(h * dpr);
        }
        const ctx = chart.getContext("2d");
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        drawErrorChart(ctx, sim.history, w, h);
      }

      if (now - lastStats > 150) {
        lastStats = now;
        setStats({
          step: sim.step,
          error: sim.error,
          headingError: sim.headingError == null ? null : (sim.headingError * 180) / Math.PI,
          ess: sim.ess / sim.particles.length,
          spread: sim.estimate?.spread,
          injection: sim.injectionRate,
          resamples: sim.resamples,
        });
      }
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, []);

  const restartParticles = () => {
    const sim = simRef.current;
    if (!sim) return;
    sim.particles = createParticles(sim.world, sim.particles.length, sim.rand);
    sim.weights = null;
    sim.history = [];
  };

  const stepOnce = () => {
    const sim = simRef.current;
    if (!sim) return;
    const keys = keysRef.current;
    const manual = keys.up || keys.down || keys.left || keys.right;
    stepSimulation(sim, manual || !auto ? manualControl(keys) : autopilot(sim), STEP_DT);
  };

  const press = (k, value) => () => {
    keysRef.current[k] = value;
  };

  const status =
    stats?.error == null
      ? "Unknown position"
      : stats.error < 0.3 && stats.spread < 0.5
      ? "Localized"
      : stats.error > 1 && stats.spread < 0.5
      ? "Confident, but wrong"
      : stats.spread > 1.5
      ? "Searching"
      : "Converging";

  return (
    <div className="app">
      <header className="top">
        <div>
          <h1>Where am I? Particle Filter Localization</h1>
          <p>
            The robot (green) has a map but does not know where it is. It only
            measures distances to walls. Each purple dot is one guess of its
            position. Guesses that match the measurements survive, the rest
            disappear, and the cloud collapses onto the real robot.
          </p>
        </div>
        <a className="top__link" href="https://mohamed-radhi-brigui-portfolio.netlify.app" target="_blank" rel="noreferrer">
          by Mohamed Radhi Brigui ↗
        </a>
      </header>

      <section className="toolbar" aria-label="Settings">
        <div className="group">
          <span className="group__label">Map</span>
          <div className="seg" role="radiogroup" aria-label="Map">
            {WORLDS.map((w) => (
              <button key={w.id} type="button" role="radio" aria-checked={worldId === w.id} className={worldId === w.id ? "is-on" : ""} onClick={() => setWorldId(w.id)}>
                {w.name}
              </button>
            ))}
          </div>
        </div>

        <div className="group">
          <span className="group__label">Distance sensors</span>
          <div className="seg" role="radiogroup" aria-label="Number of sensor beams">
            {BEAMS.map((b) => (
              <button key={b} type="button" role="radio" aria-checked={beams === b} className={beams === b ? "is-on" : ""} onClick={() => setBeamCount(b)}>
                {b}
              </button>
            ))}
          </div>
        </div>

        <div className="group">
          <span className="group__label">Speed</span>
          <div className="seg" role="radiogroup" aria-label="Simulation speed">
            {SPEEDS.map((s) => (
              <button key={s} type="button" role="radio" aria-checked={speed === s} className={speed === s ? "is-on" : ""} onClick={() => setSpeed(s)}>
                {s}×
              </button>
            ))}
          </div>
        </div>

        <label className="slider">
          <span className="group__label">Particles: {count}</span>
          <input type="range" min="200" max="3000" step="100" value={count} onChange={(e) => setCount(Number(e.target.value))} />
        </label>

        <label className="slider">
          <span className="group__label">Sensor noise: {sensorNoise.toFixed(2)} m</span>
          <input type="range" min="0.02" max="0.6" step="0.02" value={sensorNoise} onChange={(e) => setSensorNoise(Number(e.target.value))} />
        </label>
      </section>

      <section className="actions">
        <button type="button" className="btn btn--primary" onClick={() => setRunning((r) => !r)}>
          {running ? "Pause" : "Play"}
        </button>
        <button type="button" className="btn" onClick={stepOnce} disabled={running}>
          Step
        </button>
        <button type="button" className="btn btn--warn" onClick={() => simRef.current && kidnap(simRef.current)}>
          Kidnap the robot
        </button>
        <button type="button" className="btn" onClick={restartParticles}>
          Forget position
        </button>
        <label className="toggle">
          <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} />
          Autopilot
        </label>
        <label className="toggle">
          <input type="checkbox" checked={recovery} onChange={(e) => setRecovery(e.target.checked)} />
          Recovery (Augmented MCL)
        </label>
        <label className="toggle">
          <input type="checkbox" checked={showRays} onChange={(e) => setShowRays(e.target.checked)} />
          Show sensor beams
        </label>
      </section>

      <main className="layout">
        <div className="board" ref={wrapRef}>
          <canvas ref={canvasRef} className="board__canvas" role="img" aria-label="Map with the robot, its sensor beams, the particle cloud and the estimated position" />
          <div className="drive" aria-label="Manual driving">
            <span className="drive__hint">Drive with the arrow keys or WASD, or hold:</span>
            <div className="drive__pad">
              {[
                ["left", "◀ Left"],
                ["up", "▲ Forward"],
                ["down", "▼ Back"],
                ["right", "Right ▶"],
              ].map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  className="btn btn--small"
                  onPointerDown={press(k, true)}
                  onPointerUp={press(k, false)}
                  onPointerLeave={press(k, false)}
                  onPointerCancel={press(k, false)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <ul className="legend">
            <li><span style={{ background: COLORS.truth }} /> Real robot</li>
            <li><span style={{ background: "#9284ff" }} /> Particles (guesses)</li>
            <li><span style={{ background: COLORS.estimate }} /> Estimate + uncertainty</li>
            <li><span style={{ background: COLORS.hit }} /> Sensor beams</li>
          </ul>
        </div>

        <aside className="panel">
          <div className="panel__status">
            <span className={`dot dot--${status.split(/[ ,]/)[0].toLowerCase()}`} aria-hidden="true" />
            {status}
          </div>
          <p className="panel__note">{world.description}</p>

          <dl className="stats">
            <div>
              <dt>Position error</dt>
              <dd>{format(stats?.error)} m</dd>
            </div>
            <div>
              <dt>Heading error</dt>
              <dd>{format(stats?.headingError, 0)}°</dd>
            </div>
            <div>
              <dt>Cloud spread</dt>
              <dd>{format(stats?.spread)} m</dd>
            </div>
            <div>
              <dt>Effective particles</dt>
              <dd>{stats ? `${Math.round(stats.ess * 100)}%` : "–"}</dd>
            </div>
            <div>
              <dt>Random guesses added</dt>
              <dd>{stats ? `${Math.round(stats.injection * 100)}%` : "–"}</dd>
            </div>
            <div>
              <dt>Steps</dt>
              <dd>{stats?.step ?? "–"}</dd>
            </div>
          </dl>

          <div className="chart">
            <span className="group__label">Position error over time</span>
            <canvas ref={chartRef} className="chart__canvas" role="img" aria-label="Line chart of the position error over the last steps" />
          </div>

          <p className="panel__tip">
            Press <strong>Play</strong>, or <strong>Step</strong> to watch one update at a time.
            Once the robot is localized, press <strong>Kidnap the robot</strong>.
            With recovery on, the filter notices that the measurements no longer
            fit and starts searching again.
          </p>
        </aside>
      </main>

      <footer className="foot">
        Monte Carlo localization written from scratch: motion model, ray-cast range sensor,
        importance weighting, systematic resampling and Augmented MCL recovery. Unit-tested.{" "}
        <a href="https://github.com/si-brigui/particle-filter-localization" target="_blank" rel="noreferrer">
          Source on GitHub
        </a>
      </footer>
    </div>
  );
}
