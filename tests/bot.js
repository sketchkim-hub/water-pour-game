import {
  createSim,
  cupXAt,
  isReadyToScore,
  mouthHalfPx,
  previewOutcome,
  stepSim,
} from "../js/physics.js";

/**
 * A careful player: pours when the landing spot will be inside the cup,
 * stops so the settled line meets the target, and waits out foam puff
 * before adding more. Used to prove stages are beatable.
 */
export function runBot(def, opts = {}) {
  const dt = opts.dt ?? 1 / 90;
  const maxT = opts.maxT ?? 40;
  const sim = createSim(def);
  const target = sim.def.target;
  for (let t = 0; t < maxT; t += dt) {
    const preview = previewOutcome(sim);
    const remain = target - preview.settleLevel;
    const mouth = mouthHalfPx(sim);
    const lead = Math.max(0.04, sim.def.streamDelay);
    const futureX = cupXAt(sim.def, sim.time + lead);
    const aligned = Math.abs(futureX) <= mouth * 0.78;
    if (remain > 0.18) sim.flowTarget = 1;
    else if (remain > 0.08) sim.flowTarget = 0.45;
    else sim.flowTarget = 0.12;
    const dangerous = preview.peakLevel >= 0.95;
    const close = preview.settleLevel >= target - 0.007;
    sim.pouring = !sim.overflow && !dangerous && !close && aligned && remain > 0.004;
    stepSim(sim, dt);
    if (sim.overflow) return sim;
    if (isReadyToScore(sim) && sim.level + 0.012 >= target) return sim;
  }
  return sim;
}
