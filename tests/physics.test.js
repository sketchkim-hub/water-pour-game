import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { dialValueFromX } from "../js/layout.js";
import {
  PERFECT_BAND,
  GREAT_BAND,
  OK_BAND,
  arcsFromFlow,
  createCupModel,
  createSim,
  currentFlowPerSec,
  dampFlow,
  gradeLevel,
  isReadyToScore,
  levelToVolume,
  mouthHalfPx,
  previewOutcome,
  stepSim,
  summarizeCups,
  targetAlpha,
  updateCombo,
  volumeToLevel,
} from "../js/physics.js";
import { STAGES, dailyCups, endlessDef, todayKey } from "../js/stages.js";
import { gainHeart, loadSave, loseHeart, msUntilHeart, recordStars, regenHearts, writeSave, MAX_HEARTS, HEART_MS, isUnlocked, bestStars } from "../js/storage.js";
import { runBot } from "./bot.js";

function advance(sim, seconds, dt = 1 / 120) {
  const n = Math.max(1, Math.round(seconds / dt));
  let last;
  for (let i = 0; i < n; i++) last = stepSim(sim, dt);
  return last;
}

describe("scoring", () => {
  it("gives 3, 2, and 1 star inside 2%, 5%, and 15%", () => {
    assert.equal(PERFECT_BAND, 0.02);
    assert.equal(GREAT_BAND, 0.05);
    assert.equal(OK_BAND, 0.15);
    const target = 0.7;
    assert.equal(gradeLevel(target, target).grade, "PERFECT");
    assert.equal(gradeLevel(target + 0.02, target).grade, "PERFECT");
    assert.equal(gradeLevel(target - 0.02, target).grade, "PERFECT");
    assert.equal(gradeLevel(target, target).stars, 3);
    assert.equal(gradeLevel(target + 0.02, target).pass, true);
    assert.equal(gradeLevel(target + 0.0201, target).grade, "GREAT");
    assert.equal(gradeLevel(target + 0.05, target).grade, "GREAT");
    assert.equal(gradeLevel(target + 0.04, target).stars, 2);
    assert.equal(gradeLevel(target + 0.0501, target).grade, "OK");
    assert.equal(gradeLevel(target + 0.15, target).grade, "OK");
    assert.equal(gradeLevel(target - 0.15, target).grade, "OK");
    assert.equal(gradeLevel(target + 0.15, target).stars, 1);
    assert.equal(gradeLevel(target - 0.15, target).pass, true);
  });

  it("a pour farther than 15% does not clear and is not an overflow", () => {
    const under = gradeLevel(0.22, 0.58);
    assert.equal(under.grade, "short");
    assert.equal(under.stars, 0);
    assert.equal(under.pass, false);
    assert.ok(under.error > 0.15);
    const over = gradeLevel(0.86, 0.7);
    assert.equal(over.grade, "over");
    assert.equal(over.stars, 0);
    assert.equal(over.pass, false);
    assert.notEqual(over.grade, "overflow");
  });

  it("overflow is a miss even if the clamped line sits on the rim", () => {
    const g = gradeLevel(1, 0.8, true);
    assert.equal(g.grade, "overflow");
    assert.equal(g.stars, 0);
    assert.equal(gradeLevel(1.01, 0.8).grade, "overflow");
  });
});

describe("dial", () => {
  it("lights arcs one at a time across five even steps", () => {
    assert.equal(arcsFromFlow(0), 1);
    assert.equal(arcsFromFlow(0.19), 1);
    assert.equal(arcsFromFlow(0.2), 2);
    assert.equal(arcsFromFlow(0.4), 3);
    assert.equal(arcsFromFlow(0.6), 4);
    assert.equal(arcsFromFlow(0.8), 5);
    assert.equal(arcsFromFlow(1), 5);
  });

  it("maps the bar across the track and eases behind the finger", () => {
    assert.equal(dialValueFromX(72), 0);
    assert.ok(Math.abs(dialValueFromX(195) - 0.5) < 0.03);
    assert.equal(dialValueFromX(318), 1);
    assert.equal(dialValueFromX(10), 0);
    assert.equal(dialValueFromX(400), 1);

    let flow = 0;
    for (let i = 0; i < 15; i++) flow = dampFlow(flow, 1, 1 / 60);
    assert.ok(flow > 0.12 && flow <= 0.175 + 1e-6, `flow was ${flow}`);

    const fine = dampFlow(0.5, 0.58, 0.25);
    assert.ok(fine > 0.5 && fine < 0.56, `fine was ${fine}`);
    assert.equal(dampFlow(0.2, 0.5, 5, { rate: 20, maxSpeed: 10 }), 0.5);

    const sim = createSim({ shape: "mug", startFlow: 0, flowMax: 0.2, streamDelay: 0.2, target: 0.5 });
    sim.flowTarget = 1;
    advance(sim, 0.2);
    assert.ok(sim.flow < sim.flowTarget);
    assert.ok(arcsFromFlow(sim.flow) < arcsFromFlow(sim.flowTarget));
  });
});

describe("pour stream", () => {
  it("keeps falling after the tap stops, then adds that volume", () => {
    const sim = createSim({
      shape: "mug",
      target: 0.5,
      streamDelay: 0.35,
      flowMax: 0.4,
      startFlow: 1,
    });
    sim.flow = 1;
    sim.pouring = true;
    advance(sim, 0.2);
    sim.pouring = false;
    assert.equal(sim.liquid, 0);
    assert.ok(sim.inFlight.length > 0);
    const expected = currentFlowPerSec(sim) * 0.2;
    const preview = previewOutcome(sim);
    assert.ok(Math.abs(preview.incoming - expected) / expected < 0.02);

    // Oldest packet is ~0.2s old; delay is 0.35s, so it is still in the air.
    advance(sim, 0.1);
    assert.equal(sim.liquid, 0, "delay has not elapsed");
    advance(sim, 0.3);
    assert.ok(Math.abs(sim.liquid - expected) / expected < 0.02, `liquid ${sim.liquid} expected ${expected}`);
    assert.equal(sim.inFlight.length, 0);
    const level = volumeToLevel(sim.model, sim.liquid);
    assert.ok(Math.abs(level - sim.level) < 1e-6);
  });

  it("round-trips volume and height", () => {
    for (const shape of ["mug", "wide", "tube", "wine"]) {
      const model = createCupModel(shape);
      for (const level of [0, 0.15, 0.5, 0.83, 1]) {
        const vol = levelToVolume(model, level);
        const back = volumeToLevel(model, vol);
        assert.ok(Math.abs(back - level) < 1e-3, `${shape} ${level} -> ${back}`);
      }
    }
  });

  it("a wine glass rises faster in the bowl than at the lip", () => {
    const model = createCupModel("wine");
    const bottom = levelToVolume(model, 0.2);
    const top = model.capacity - levelToVolume(model, 0.8);
    assert.ok(bottom < top * 0.55, `bottom ${bottom} top ${top}`);
    const mug = createCupModel("mug");
    assert.ok(Math.abs(levelToVolume(mug, 0.5) - mug.capacity * 0.5) < 1e-3);
  });
});

describe("cup modifiers", () => {
  it("foam puffs above the head and then settles onto it", () => {
    const sim = createSim({
      shape: "mug",
      target: 0.5,
      streamDelay: 0.05,
      flowMax: 0.5,
      startFlow: 1,
      foamPuff: 1.2,
      foamHeadGain: 0.25,
      foamSettle: 3,
    });
    sim.flow = 1;
    sim.pouring = true;
    advance(sim, 0.25);
    sim.pouring = false;
    advance(sim, 0.08);
    assert.ok(sim.foam > sim.foamHead + 0.02, `foam ${sim.foam} head ${sim.foamHead}`);
    const peaked = sim.liquid + sim.foam;
    advance(sim, 2.4);
    assert.ok(Math.abs(sim.foam - sim.foamHead) < 0.01);
    assert.ok(sim.liquid + sim.foam < peaked - 0.02);
    assert.ok(isReadyToScore(sim));
  });

  it("a cracked cup loses liquid over time", () => {
    const sim = createSim({
      shape: "mug",
      target: 0.5,
      streamDelay: 0.1,
      flowMax: 0.2,
      leak: 0.05,
    });
    sim.liquid = sim.model.capacity * 0.6;
    const before = sim.liquid;
    advance(sim, 1);
    const lost = before - sim.liquid;
    assert.ok(Math.abs(lost - sim.model.capacity * 0.05) < sim.model.capacity * 0.004, `lost ${lost}`);
  });

  it("a moving cup misses the stream when it is off to the side", () => {
    const sim = createSim({
      shape: "mug",
      target: 0.5,
      streamDelay: 0.12,
      flowMax: 0.4,
      startFlow: 1,
      motion: { amp: 420, period: 4, look: "belt" },
    });
    sim.flow = 1;
    advance(sim, 1);
    assert.ok(Math.abs(sim.cupX) > mouthHalfPx(sim));
    sim.pouring = true;
    advance(sim, 0.12);
    sim.pouring = false;
    advance(sim, 0.4);
    assert.equal(sim.liquid, 0);
    assert.ok(sim.missed > 0);
  });

  it("the same pour lands when the cup is underneath", () => {
    const sim = createSim({
      shape: "mug",
      target: 0.5,
      streamDelay: 0.12,
      flowMax: 0.4,
      startFlow: 1,
    });
    sim.flow = 1;
    sim.pouring = true;
    advance(sim, 0.12);
    sim.pouring = false;
    advance(sim, 0.4);
    assert.ok(sim.liquid > 0);
    assert.equal(sim.missed, 0);
  });

  it("hides the target line after the given moment", () => {
    const sim = createSim({
      shape: "mug",
      target: 0.6,
      streamDelay: 0.2,
      flowMax: 0.2,
      showTargetFor: 1,
    });
    assert.equal(targetAlpha(sim), 1);
    advance(sim, 1);
    assert.equal(targetAlpha(sim), 1);
    advance(sim, 0.2);
    const mid = targetAlpha(sim);
    assert.ok(mid > 0.4 && mid < 0.6, `alpha ${mid}`);
    advance(sim, 0.3);
    assert.equal(targetAlpha(sim), 0);
  });
});

describe("combo", () => {
  it("grows on PERFECT and GREAT and breaks on OK", () => {
    assert.equal(updateCombo(0, "PERFECT"), 1);
    assert.equal(updateCombo(2, "GREAT"), 3);
    assert.equal(updateCombo(3, "OK"), 0);
    assert.equal(updateCombo(3, "overflow"), 0);
    const sum = summarizeCups([
      { grade: "PERFECT", stars: 3, error: 0.01 },
      { grade: "GREAT", stars: 2, error: 0.04 },
      { grade: "OK", stars: 1, error: 0.1 },
    ]);
    assert.equal(sum.stars, 1);
    assert.equal(sum.grade, "OK");
    assert.equal(sum.combo, 2);
    assert.equal(sum.score, 8);
  });
});

describe("stages", () => {
  it("has 20 stages that introduce one mechanic at a time", () => {
    assert.equal(STAGES.length, 20);
    const ids = STAGES.map((s) => s.id);
    assert.deepEqual(ids, [...ids].sort((a, b) => a - b));
    assert.equal(new Set(ids).size, 20);
    const firstStage = (pred) => STAGES.find((s) => s.cups.some(pred));
    const first = (pred) => firstStage(pred).id;
    assert.ok(first((c) => c.streamDelay >= 0.5) < first((c) => c.shape === "wide"));
    assert.ok(first((c) => c.shape === "wide") < first((c) => c.shape === "tube"));
    assert.ok(first((c) => c.shape === "tube") < first((c) => c.shape === "wine"));
    assert.ok(first((c) => c.shape === "wine") < first((c) => (c.foamPuff ?? 0) > 0));
    assert.ok(first((c) => (c.foamPuff ?? 0) > 0) < first((c) => c.motion));
    assert.ok(first((c) => c.motion) < first((c) => (c.leak ?? 0) > 0));
    assert.ok(first((c) => (c.leak ?? 0) > 0) < first((c) => c.showTargetFor != null));
    assert.ok(first((c) => c.showTargetFor != null) < STAGES.find((s) => s.cups.length >= 3).id);
    assert.ok(STAGES.some((s) => s.cups.length === 3));
    assert.ok(STAGES.some((s) => s.cups.length === 4));
    assert.ok(STAGES.some((s) => s.cups.length === 5));
    for (const stage of STAGES) {
      assert.ok(stage.name && stage.blurb);
      assert.ok(stage.cups.length >= 1 && stage.cups.length <= 5);
      for (const cup of stage.cups) {
        assert.ok(["mug", "wide", "tube", "wine"].includes(cup.shape));
        assert.ok(cup.target > 0.3 && cup.target < 0.95);
        assert.ok(cup.streamDelay > 0.05 && cup.streamDelay < 0.8);
        assert.ok(cup.flowMax > 0);
      }
    }
  });

  it("endless mode gets a longer stream and daily cups are a stable 5", () => {
    assert.ok(endlessDef(0).streamDelay < endlessDef(8).streamDelay);
    assert.equal(endlessDef(0).motion ?? null, null);
    assert.equal(endlessDef(0).foamPuff ?? 0, 0);
    assert.equal(endlessDef(10).streamDelay, endlessDef(10).streamDelay);
    const key = todayKey(new Date("2026-11-30T12:00:00"));
    const a = dailyCups(key);
    const b = dailyCups(key);
    assert.equal(a.length, 5);
    assert.deepEqual(
      a.map((c) => c.target),
      b.map((c) => c.target),
    );
    assert.notDeepEqual(
      a.map((c) => c.target),
      dailyCups("2026-12-01").map((c) => c.target),
    );
  });

  it("a careful pour lands on every stage cup", () => {
    for (const stage of STAGES) {
      stage.cups.forEach((cup, index) => {
        const sim = runBot(cup);
        const error = Math.abs(sim.level - cup.target);
        assert.equal(
          sim.overflow,
          false,
          `${stage.id} ${stage.name} cup ${index + 1} overflowed at ${sim.level.toFixed(3)}`,
        );
        assert.ok(
          error <= 0.05,
          `${stage.id} ${stage.name} cup ${index + 1} error ${(error * 100).toFixed(1)}% (level ${sim.level.toFixed(3)}, target ${cup.target})`,
        );
      });
    }
  });

  it("stage 1 can be a PERFECT or GREAT stop", () => {
    const cup = STAGES[0].cups[0];
    const sim = runBot(cup);
    const grade = gradeLevel(sim.level, cup.target, sim.overflow);
    assert.ok(grade.grade === "PERFECT" || grade.grade === "GREAT", grade.grade);
  });
});

describe("save", () => {
  it("stores stars, hearts, and the endless record", () => {
    const mem = new Map();
    globalThis.localStorage = {
      getItem: (k) => (mem.has(k) ? mem.get(k) : null),
      setItem: (k, v) => mem.set(k, String(v)),
    };
    const save = loadSave();
    assert.equal(save.hearts, MAX_HEARTS);
    recordStars(save, 1, 2);
    recordStars(save, 1, 1);
    writeSave(save);
    const again = loadSave();
    assert.equal(bestStars(again, 1), 2);
    assert.equal(isUnlocked(again, 2), true);
    assert.equal(isUnlocked(again, 3), false);
    loseHeart(again, 1_000_000);
    assert.equal(again.hearts, 2);
    const wait = msUntilHeart(again, 1_000_000);
    assert.equal(wait, HEART_MS);
    regenHearts(again, 1_000_000 + HEART_MS);
    assert.equal(again.hearts, MAX_HEARTS);
    again.hearts = 0;
    again.heartTs = 5_000;
    gainHeart(again, 5_000);
    assert.equal(again.hearts, 1);
  });
});
