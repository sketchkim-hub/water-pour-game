/**
 * Pour simulation. No DOM.
 *
 * Water already in the air is a queue of packets that land after `streamDelay`.
 * The Wi-Fi dial eases toward the finger (`dampFlow`) and sets flow rate.
 * Foam is extra head: it puffs above the liquid, then settles to a smaller head.
 * Score compares the settled waterline (height) with the dashed target.
 *   |error| <= 2% PERFECT (3★), <= 5% GREAT (2★), <= 15% OK (1★, clears).
 *   Farther than that does not clear and does not cost a heart.
 *   Over the rim is overflow.
 */

import { DRAW, clamp } from "./layout.js";

export const ARC_COUNT = 5;
export const PERFECT_BAND = 0.02;
export const GREAT_BAND = 0.05;
export const OK_BAND = 0.15;

export const FLOW_FOLLOW = { rate: 2.35, maxSpeed: 0.7 };

export const SHAPES = {
  mug: () => 0.78,
  wide: () => 1.38,
  tube: () => 0.34,
  /** Narrow at the bottom, wide at the lip — the line races, then slows. */
  wine: (y) => 0.28 + 1.02 * Math.pow(y, 1.55),
};

const DEFAULTS = {
  shape: "mug",
  target: 0.65,
  streamDelay: 0.22,
  flowMax: 0.26,
  startFlow: 0.5,
  liquid: "water",
  foamPuff: 0,
  foamHeadGain: 0,
  foamSettle: 2.6,
  leak: 0,
  settleHold: 0.3,
  showTargetFor: null,
  motion: null,
};

export function createCupModel(shape) {
  const fn = SHAPES[shape];
  if (!fn) throw new Error(`unknown cup shape: ${shape}`);
  const samples = 128;
  const widths = new Array(samples + 1);
  for (let i = 0; i <= samples; i++) widths[i] = fn(i / samples);
  const vol = new Array(samples + 1);
  vol[0] = 0;
  const dh = 1 / samples;
  for (let i = 1; i <= samples; i++) {
    vol[i] = vol[i - 1] + ((widths[i - 1] + widths[i]) * 0.5) * dh;
  }
  let maxWidth = 0;
  for (const w of widths) if (w > maxWidth) maxWidth = w;
  return {
    shape,
    samples,
    widths,
    vol,
    capacity: vol[samples],
    rimWidth: widths[samples],
    maxWidth,
  };
}

export function widthAt(model, level) {
  const t = clamp(level, 0, 1) * model.samples;
  const i = Math.min(model.samples - 1, Math.floor(t));
  const f = t - i;
  return model.widths[i] * (1 - f) + model.widths[i + 1] * f;
}

export function volumeToLevel(model, volume) {
  const cap = model.capacity;
  const v = clamp(volume, 0, cap);
  if (v <= 0) return 0;
  if (v >= cap) return 1;
  let lo = 0;
  let hi = model.samples;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (model.vol[mid] < v) lo = mid + 1;
    else hi = mid;
  }
  const v1 = model.vol[lo];
  const v0 = model.vol[lo - 1];
  const span = v1 - v0 || 1;
  const frac = (v - v0) / span;
  return ((lo - 1) + frac) / model.samples;
}

export function levelToVolume(model, level) {
  const t = clamp(level, 0, 1) * model.samples;
  const i = Math.min(model.samples - 1, Math.floor(t));
  const f = t - i;
  if (clamp(level, 0, 1) >= 1) return model.capacity;
  return model.vol[i] * (1 - f) + model.vol[i + 1] * f;
}

export function gradeLevel(level, target, overflow = false) {
  const error = Math.abs(level - target);
  if (overflow || level > 1) {
    return { grade: "overflow", stars: 0, error, pass: false };
  }
  // 1e-4 keeps the exact band edges from falling through float rounding.
  const eps = 1e-4;
  if (error <= PERFECT_BAND + eps) return { grade: "PERFECT", stars: 3, error, pass: true };
  if (error <= GREAT_BAND + eps) return { grade: "GREAT", stars: 2, error, pass: true };
  if (error <= OK_BAND + eps) return { grade: "OK", stars: 1, error, pass: true };
  const grade = level < target ? "short" : "over";
  return { grade, stars: 0, error, pass: false };
}

/** 0 lights the first arc, 1 lights all five. Thresholds are even fifths. */
export function arcsFromFlow(flow01) {
  const f = clamp(flow01, 0, 1);
  if (f >= 1) return ARC_COUNT;
  return Math.min(ARC_COUNT, Math.floor(f * ARC_COUNT) + 1);
}

/**
 * The control bar chases the finger. Large moves are speed-capped;
 * small moves ease in so the last few millimeters stay controllable.
 */
export function dampFlow(current, target, dt, opts = FLOW_FOLLOW) {
  const dtSafe = Math.max(0, dt);
  const delta = target - current;
  if (delta === 0 || dtSafe === 0) return current;
  const k = 1 - Math.exp(-opts.rate * dtSafe);
  let step = delta * k;
  const maxStep = opts.maxSpeed * dtSafe;
  if (Math.abs(step) > maxStep) step = Math.sign(delta) * maxStep;
  const next = current + step;
  if ((target - current) * (target - next) < 0) return target;
  return next;
}

export function createSim(def) {
  const config = { ...DEFAULTS, ...def };
  if (config.motion) config.motion = { ...config.motion };
  const model = createCupModel(config.shape);
  return {
    def: config,
    model,
    shape: config.shape,
    liquid: 0,
    foam: 0,
    foamHead: 0,
    flow: clamp(config.startFlow, 0, 1),
    flowTarget: clamp(config.startFlow, 0, 1),
    pouring: false,
    didPour: false,
    wasPouring: false,
    stoppedAt: null,
    inFlight: [],
    time: 0,
    overflow: false,
    missed: 0,
    leaked: 0,
    slosh: 0,
    sloshVel: 0,
    cupX: 0,
    level: 0,
    liquidLevel: 0,
  };
}

export function currentFlowPerSec(sim) {
  const amount = 0.18 + clamp(sim.flow, 0, 1) * 0.82;
  return sim.def.flowMax * amount;
}

export function mouthHalfPx(sim) {
  const d = DRAW[sim.shape];
  if (!d) throw new Error(`no draw size for ${sim.shape}`);
  const rim = sim.model.rimWidth / sim.model.maxWidth;
  return d.halfW * rim * 0.98;
}

export function cupXAt(def, cupTime) {
  const m = def?.motion;
  if (!m) return 0;
  const phase = (cupTime / m.period) * Math.PI * 2;
  return Math.sin(phase) * m.amp;
}

/** Where the waterline will sit once in-flight water lands and foam settles. */
export function previewOutcome(sim) {
  let incoming = 0;
  let flight = 0;
  const mouth = mouthHalfPx(sim);
  for (const p of sim.inFlight) {
    const remain = p.delay - p.life;
    flight = Math.max(flight, remain);
    const landT = sim.time + remain;
    const x = cupXAt(sim.def, landT);
    if (Math.abs(x) <= mouth) incoming += p.vol;
  }
  const headGain = sim.def.foamHeadGain ?? 0;
  const puff = sim.def.foamPuff ?? 0;
  const liquid = sim.liquid + incoming;
  const head = sim.foamHead + incoming * headGain;
  const eta = flight + (sim.def.settleHold ?? 0.3);
  const leak = (sim.def.leak ?? 0) * sim.model.capacity * eta;
  const settleVol = Math.max(0, liquid + head - leak);
  const peakVol = sim.liquid + sim.foam + incoming * (1 + puff);
  return {
    settleLevel: volumeToLevel(sim.model, Math.min(sim.model.capacity, settleVol)),
    peakLevel: volumeToLevel(sim.model, Math.min(sim.model.capacity * 1.5, peakVol)),
    settleVol,
    peakVol,
    incoming,
  };
}

export function targetAlpha(sim) {
  const show = sim.def.showTargetFor;
  if (show == null) return 1;
  const t = sim.time;
  if (t <= show) return 1;
  const fade = 0.4;
  if (t >= show + fade) return 0;
  return 1 - (t - show) / fade;
}

export function isReadyToScore(sim) {
  if (!sim.didPour || sim.pouring || sim.overflow) return false;
  if (sim.inFlight.length > 0) return false;
  if (sim.stoppedAt == null) return false;
  if (sim.time - sim.stoppedAt < (sim.def.settleHold ?? 0.3)) return false;
  if ((sim.def.foamPuff ?? 0) > 0) {
    const tol = Math.max(0.002, sim.model.capacity * 0.008);
    if (Math.abs(sim.foam - sim.foamHead) > tol) return false;
  }
  return true;
}

export function updateCombo(combo, grade) {
  if (grade === "PERFECT" || grade === "GREAT") return combo + 1;
  return 0;
}

export function summarizeCups(results) {
  const rank = { PERFECT: 3, GREAT: 2, OK: 1, short: 0, over: 0, overflow: 0 };
  let worst = results[0];
  let combo = 0;
  let bestCombo = 0;
  let score = 0;
  for (const r of results) {
    if (rank[r.grade] < rank[worst.grade]) worst = r;
    combo = updateCombo(combo, r.grade);
    if (combo > bestCombo) bestCombo = combo;
    const mult = combo >= 2 ? combo : 1;
    score += r.stars * mult;
  }
  return {
    grade: worst.grade,
    stars: Math.min(...results.map((r) => r.stars)),
    combo: bestCombo,
    score,
  };
}

/**
 * Advance the cup by `dt` seconds.
 * Returns what the renderer should react to this frame.
 */
export function stepSim(sim, dt) {
  const step = clamp(dt, 0, 0.05);
  sim.time += step;
  sim.flow = dampFlow(sim.flow, sim.flowTarget, step);

  sim.cupX = cupXAt(sim.def, sim.time);

  if (sim.pouring && !sim.overflow) {
    sim.didPour = true;
    const vol = currentFlowPerSec(sim) * step;
    if (vol > 0) {
      sim.inFlight.push({
        vol,
        life: 0,
        delay: Math.max(0, sim.def.streamDelay ?? 0),
      });
    }
  }

  if (sim.pouring) sim.wasPouring = true;
  else if (sim.wasPouring) {
    sim.wasPouring = false;
    sim.stoppedAt = sim.time;
  }

  let landed = 0;
  let missed = 0;
  const mouth = mouthHalfPx(sim);
  const still = [];
  for (const p of sim.inFlight) {
    p.life += step;
    if (p.life + 1e-9 < p.delay) {
      still.push(p);
      continue;
    }
    const hit = Math.abs(sim.cupX) <= mouth;
    if (hit && !sim.overflow) landed += p.vol;
    else missed += p.vol;
  }
  sim.inFlight = still;
  sim.missed += missed;

  if (landed > 0) {
    sim.liquid += landed;
    sim.foam += landed * (sim.def.foamPuff ?? 0);
    sim.foamHead += landed * (sim.def.foamHeadGain ?? 0);
    sim.sloshVel += landed * 22;
  }

  if ((sim.def.foamPuff ?? 0) > 0 || sim.foam > 0 || sim.foamHead > 0) {
    const rate = sim.def.foamSettle ?? 2.6;
    sim.foam += (sim.foamHead - sim.foam) * (1 - Math.exp(-rate * step));
  }

  if (!sim.overflow && (sim.def.leak ?? 0) > 0 && sim.liquid > 0) {
    const lost = Math.min(sim.liquid, sim.def.leak * sim.model.capacity * step);
    sim.liquid -= lost;
    sim.leaked += lost;
  }

  let spilled = missed;
  let overflowed = false;
  const total = sim.liquid + sim.foam;
  if (total > sim.model.capacity + 1e-5) {
    const excess = total - sim.model.capacity;
    spilled += excess;
    let over = excess;
    const takeFoam = Math.min(sim.foam, over);
    sim.foam -= takeFoam;
    over -= takeFoam;
    sim.liquid = Math.max(0, sim.liquid - over);
    if (sim.foamHead > sim.foam) sim.foamHead = sim.foam;
    if (!sim.overflow) {
      sim.overflow = true;
      sim.pouring = false;
      overflowed = true;
    }
  }

  const sk = 34;
  const sc = 8.2;
  sim.sloshVel += (-sk * sim.slosh - sc * sim.sloshVel) * step;
  sim.slosh += sim.sloshVel * step;
  sim.slosh = clamp(sim.slosh, -1, 1);
  sim.sloshVel = clamp(sim.sloshVel, -3, 3);

  const shown = Math.min(sim.model.capacity, Math.max(0, sim.liquid + sim.foam));
  const liquidOnly = Math.min(sim.model.capacity, Math.max(0, sim.liquid));
  sim.level = volumeToLevel(sim.model, shown);
  sim.liquidLevel = volumeToLevel(sim.model, liquidOnly);

  return { landed, missed, spilled, overflowed };
}
