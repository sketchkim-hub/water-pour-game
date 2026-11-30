/** Screens, input, and the moment-to-moment pour loop. */

import { requestInterstitial, requestRewardedContinue } from "./ads.js";
import { PourAudio } from "./audio.js";
import { DRAW, VIEW, dialValueFromX, pointInDial, pointInKettle } from "./layout.js";
import {
  createSim,
  dampFlow,
  gradeLevel,
  isReadyToScore,
  levelToVolume,
  stepSim,
  summarizeCups,
  updateCombo,
  volumeToLevel,
} from "./physics.js";
import { renderFrame, surfaceYOf } from "./render.js";
import { STAGES, dailyCups, endlessDef, todayKey } from "./stages.js";
import {
  MAX_HEARTS,
  bestStars,
  firstUncleared,
  gainHeart,
  isUnlocked,
  loadSave,
  loseHeart,
  msUntilHeart,
  recordStars,
  regenHearts,
  writeSave,
} from "./storage.js";

const GRADE_KO = {
  PERFECT: "완벽!",
  GREAT: "훌륭해요",
  OK: "괜찮아요",
  short: "더 부어야 해요",
  over: "너무 많아요",
  overflow: "넘쳤어요",
};

const GRADE_COLOR = {
  PERFECT: "#c98410",
  GREAT: "#1d8a62",
  OK: "#2a2118",
  short: "#c24b28",
  over: "#c24b28",
  overflow: "#d64545",
};

function starsText(n) {
  const filled = Math.max(0, Math.min(3, n | 0));
  return "★★★".slice(0, filled) + "☆☆☆".slice(filled);
}

function clock(ms) {
  const s = Math.ceil(ms / 1000);
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, "0")}`;
}

function clamp(v, a, b) {
  return Math.max(a, Math.min(b, v));
}

export class Game {
  constructor(root) {
    this.root = root;
    this.canvas = root.querySelector("#view");
    this.ctx = this.canvas.getContext("2d");
    this.audio = new PourAudio();
    this.save = loadSave();
    this.screen = "title";
    this.phase = "play";
    this.mode = null;
    this.stage = null;
    this.cups = [];
    this.cupIndex = 0;
    this.sim = null;
    this.results = [];
    this.combo = 0;
    this.bestCombo = 0;
    this.cleared = 0;
    this.particles = [];
    this.popups = [];
    this.tilt = 0;
    this.slide = 0;
    this.shake = 0;
    this.dragging = false;
    this.paused = false;
    this.overflowT = 0;
    this.betweenT = 0;
    this.pending = null;
    this.dialMoved = false;
    this.newRecord = false;
    this.dailyKey = null;
    this.dangerVibeAt = 0;
    this.chromeAt = 0;
    this.scale = 1;
    this.dpr = 1;
    this.last = 0;
    this.reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false;
    this.resetAttract();
    this.bind();
    this.fit();
    this.applyScreen();
  }

  $(sel) {
    return this.root.querySelector(sel);
  }

  resetAttract() {
    const sim = createSim({
      shape: "wine",
      liquid: "wine",
      target: 0.7,
      streamDelay: 0.26,
      flowMax: 0.2,
      startFlow: 0.6,
    });
    sim.liquid = levelToVolume(sim.model, 0.4);
    sim.level = volumeToLevel(sim.model, sim.liquid);
    sim.liquidLevel = sim.level;
    this.attract = sim;
    this.attractClock = 0;
  }

  bind() {
    window.addEventListener("resize", () => this.fit());
    this.canvas.addEventListener("pointerdown", (e) => this.onPointerDown(e));
    this.canvas.addEventListener("pointermove", (e) => this.onPointerMove(e));
    this.canvas.addEventListener("pointerup", () => {
      this.dragging = false;
    });
    this.canvas.addEventListener("pointercancel", () => {
      this.dragging = false;
    });
    this.canvas.addEventListener("contextmenu", (e) => e.preventDefault());
    window.addEventListener("keydown", (e) => this.onKey(e));

    this.$("#btn-start").addEventListener("click", () => {
      this.audio.unlock();
      const id = firstUncleared(this.save, STAGES.length);
      this.startStage(id);
    });
    this.$("#btn-stages").addEventListener("click", () => {
      this.audio.unlock();
      this.showStages();
    });
    this.$("#btn-endless").addEventListener("click", () => {
      this.audio.unlock();
      this.startEndless();
    });
    this.$("#btn-daily").addEventListener("click", () => {
      this.audio.unlock();
      this.startDaily();
    });
    this.$("#btn-back").addEventListener("click", () => this.showTitle());
    this.$("#btn-mute").addEventListener("click", () => this.toggleMute());
    this.$("#btn-pause").addEventListener("click", () => this.pause());
    this.$("#btn-resume").addEventListener("click", () => this.resume());
    this.$("#btn-quit").addEventListener("click", () => this.showTitle());
    this.$("#btn-retry").addEventListener("click", () => this.retry());
    this.$("#btn-next").addEventListener("click", () => this.next());
    this.$("#btn-ad").addEventListener("click", () => this.continueAd());
    this.$("#btn-home").addEventListener("click", () => this.showTitle());
    this.$("#stage-grid").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-stage]");
      if (!btn) return;
      this.audio.unlock();
      this.startStage(Number(btn.dataset.stage));
    });
  }

  start() {
    this.audio.setMuted(this.save.mute);
    const loop = (now) => {
      const dt = this.last ? clamp((now - this.last) / 1000, 0, 0.05) : 0;
      this.last = now;
      this.tick(dt, now / 1000);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  fit() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const scale = Math.min(window.innerWidth / VIEW.w, window.innerHeight / VIEW.h);
    const cssW = Math.max(1, Math.floor(VIEW.w * scale));
    const cssH = Math.max(1, Math.floor(VIEW.h * scale));
    this.root.style.width = `${cssW}px`;
    this.root.style.height = `${cssH}px`;
    this.canvas.width = Math.round(cssW * dpr);
    this.canvas.height = Math.round(cssH * dpr);
    this.scale = cssW / VIEW.w;
    this.dpr = dpr;
  }

  clientOf(x, y) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: rect.left + (x / VIEW.w) * rect.width,
      y: rect.top + (y / VIEW.h) * rect.height,
    };
  }

  viewOf(e) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * VIEW.w,
      y: ((e.clientY - rect.top) / rect.height) * VIEW.h,
    };
  }

  onPointerDown(e) {
    this.audio.unlock();
    if (this.screen !== "play" || this.paused || this.phase !== "play" || !this.sim) return;
    const p = this.viewOf(e);
    if (pointInDial(p.x, p.y)) {
      this.dragging = true;
      this.canvas.setPointerCapture?.(e.pointerId);
      this.setFlowTarget(dialValueFromX(p.x));
      return;
    }
    if (pointInKettle(p.x, p.y)) this.togglePour();
  }

  onPointerMove(e) {
    if (!this.dragging || !this.sim) return;
    const p = this.viewOf(e);
    this.setFlowTarget(dialValueFromX(p.x));
  }

  onKey(e) {
    if (e.target instanceof HTMLButtonElement && (e.key === " " || e.key === "Enter")) return;
    if (e.key === "Escape") {
      if (this.paused) this.resume();
      else if (this.screen === "play" && this.phase !== "result") this.pause();
      else if (this.screen === "stages") this.showTitle();
      return;
    }
    if (this.screen !== "play" || !this.sim) return;
    if (e.key === " " || e.key === "Enter") {
      if (this.phase === "result") return;
      e.preventDefault();
      this.togglePour();
    } else if (e.key === "ArrowRight" || e.key === "ArrowUp") {
      e.preventDefault();
      this.setFlowTarget(this.sim.flowTarget + 0.08);
    } else if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
      e.preventDefault();
      this.setFlowTarget(this.sim.flowTarget - 0.08);
    }
  }

  setFlowTarget(v) {
    if (!this.sim || this.phase !== "play") return;
    this.sim.flowTarget = clamp(v, 0, 1);
    if (Math.abs(this.sim.flowTarget - this.sim.def.startFlow) > 0.07) this.dialMoved = true;
  }

  togglePour() {
    if (!this.sim || this.phase !== "play" || this.paused) return;
    this.audio.unlock();
    this.sim.pouring = !this.sim.pouring;
    if (this.sim.pouring) this.audio.tap();
    else this.audio.stopDrip();
    this.vibrate(8);
  }

  toggleMute() {
    this.save.mute = !this.save.mute;
    this.audio.setMuted(this.save.mute);
    writeSave(this.save);
    this.paintChrome();
  }

  vibrate(pattern) {
    try {
      navigator.vibrate?.(pattern);
    } catch {
      /* some browsers throw if vibration is blocked */
    }
  }

  toast(message) {
    const el = this.$("#toast");
    el.hidden = false;
    el.textContent = message;
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      el.hidden = true;
    }, 2400);
  }

  showTitle() {
    this.screen = "title";
    this.phase = "play";
    this.paused = false;
    this.sim = null;
    this.pending = null;
    this.particles = [];
    this.popups = [];
    this.audio.setPour(false, 0);
    this.resetAttract();
    this.applyScreen();
  }

  showStages() {
    this.screen = "stages";
    this.paused = false;
    this.audio.setPour(false, 0);
    this.applyScreen();
  }

  applyScreen() {
    this.$("#title").hidden = this.screen !== "title";
    this.$("#stages").hidden = this.screen !== "stages";
    this.$("#hud").hidden = this.screen !== "play";
    if (this.screen !== "play") {
      this.$("#result").hidden = true;
      this.$("#pause-sheet").hidden = true;
    }
    this.paintChrome();
    if (this.screen === "stages") this.paintStages();
  }

  paintChrome() {
    regenHearts(this.save);
    const hearts = this.$("#hearts");
    if (this.mode === "endless" && this.screen === "play") {
      hearts.innerHTML = `<span class="count">${this.cleared}잔</span>`;
    } else if (this.mode === "daily" && this.screen === "play") {
      hearts.innerHTML = `<span class="count">${this.cupIndex + 1}/5</span>`;
    } else {
      let html = "";
      for (let i = 0; i < MAX_HEARTS; i++) html += `<span class="${i < this.save.hearts ? "on" : ""}">♥</span>`;
      hearts.innerHTML = html;
    }
    const id = firstUncleared(this.save, STAGES.length);
    const fresh = !Object.keys(this.save.stars).length;
    this.$("#btn-start").textContent = fresh ? "시작하기" : `이어하기 · ${id}`;
    const wait = this.save.hearts < MAX_HEARTS ? ` · 충전 ${clock(msUntilHeart(this.save))}` : "";
    const daily = this.save.daily?.[todayKey()];
    const dailyBit = daily ? ` · 오늘 ${daily.cups}잔` : "";
    this.$("#title-meta").textContent = `하트 ${this.save.hearts}${wait} · 무한 최고 ${this.save.endlessBest}잔${dailyBit}`;
    this.$("#btn-mute").textContent = this.save.mute ? "소리 꺼짐" : "소리";
    this.$("#btn-mute").setAttribute("aria-pressed", this.save.mute ? "true" : "false");
    if (this.screen === "play" && this.sim) {
      const cup = this.sim.def;
      this.$("#hud-name").textContent = cup.name || this.stage?.name || "";
      this.$("#hud-blurb").textContent = cup.blurb || this.stage?.blurb || "";
      const bits = [];
      if (this.mode === "stage" && this.cups.length > 1) bits.push(`${this.cupIndex + 1} / ${this.cups.length}잔`);
      if (this.mode === "endless") bits.push(`최고 ${this.save.endlessBest}잔`);
      if (this.combo >= 2) bits.push(`콤보 ${this.combo}`);
      this.$("#hud-meta").textContent = bits.join("  ·  ");
    }
  }

  paintStages() {
    const grid = this.$("#stage-grid");
    grid.innerHTML = "";
    for (const stage of STAGES) {
      const unlocked = isUnlocked(this.save, stage.id);
      const stars = bestStars(this.save, stage.id);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.dataset.stage = String(stage.id);
      btn.className = `stage-btn${unlocked ? "" : " locked"}${stars ? " cleared" : ""}`;
      btn.disabled = !unlocked;
      btn.innerHTML = `<span class="num">${stage.id}</span><span class="nm">${stage.name}</span><span class="stars">${stars ? starsText(stars) : unlocked ? "☆☆☆" : "잠김"}</span>`;
      grid.appendChild(btn);
    }
  }

  startStage(id, opts = {}) {
    regenHearts(this.save);
    const stage = STAGES.find((s) => s.id === id);
    if (!stage) return;
    if (!isUnlocked(this.save, id)) {
      this.toast("이전 스테이지를 깨면 열려요.");
      return;
    }
    if (!opts.force && this.save.hearts <= 0) {
      this.toast(`하트가 없어요. ${clock(msUntilHeart(this.save))} 뒤에 충전됩니다.`);
      return;
    }
    this.mode = "stage";
    this.stage = stage;
    this.cups = stage.cups;
    this.cupIndex = 0;
    this.results = [];
    this.combo = 0;
    this.bestCombo = 0;
    this.cleared = 0;
    this.newRecord = false;
    this.screen = "play";
    this.paused = false;
    this.beginCup(stage.cups[0]);
    this.applyScreen();
  }

  startEndless() {
    this.mode = "endless";
    this.stage = { name: "무한 모드", blurb: "넘칠 때까지. 기록은 채운 잔 수입니다.", coach: null };
    this.cups = [];
    this.cupIndex = 0;
    this.results = [];
    this.combo = 0;
    this.bestCombo = 0;
    this.cleared = 0;
    this.newRecord = false;
    this.screen = "play";
    this.paused = false;
    this.beginCup(endlessDef(0));
    this.applyScreen();
  }

  startDaily() {
    this.mode = "daily";
    this.dailyKey = todayKey();
    this.cups = dailyCups(this.dailyKey);
    this.stage = { name: "오늘의 도전", blurb: "날짜마다 바뀌는 다섯 잔.", coach: null };
    this.cupIndex = 0;
    this.results = [];
    this.combo = 0;
    this.bestCombo = 0;
    this.cleared = 0;
    this.newRecord = false;
    this.screen = "play";
    this.paused = false;
    this.beginCup(this.cups[0]);
    this.applyScreen();
  }

  beginCup(def) {
    this.sim = createSim(def);
    this.phase = "play";
    this.tilt = 0;
    this.slide = 1;
    this.shake = 0;
    this.dialMoved = false;
    this.particles = [];
    this.popups = [];
    this.overflowT = 0;
    this.$("#result").hidden = true;
    this.$("#pause-sheet").hidden = true;
    this.paintChrome();
  }

  pause() {
    if (this.screen !== "play" || this.phase === "result") return;
    this.paused = true;
    this.audio.setPour(false, this.sim?.level ?? 0);
    this.$("#pause-sheet").hidden = false;
  }

  resume() {
    this.paused = false;
    this.$("#pause-sheet").hidden = true;
  }

  tick(dt, t) {
    if (this.screen !== "play") this.stepAttract(dt);
    else if (!this.paused) this.stepPlay(dt, t);
    if (this.slide > 0.001) this.slide += (0 - this.slide) * Math.min(1, dt * 7);
    this.shake *= Math.exp(-dt * 5);
    this.updateParticles(dt);
    this.updatePopups(dt);
    if (t - this.chromeAt > 0.4) {
      this.chromeAt = t;
      if (this.screen === "title" || this.screen === "play") this.paintChrome();
    }
    this.draw(t);
  }

  stepAttract(dt) {
    const sim = this.attract;
    this.attractClock += dt;
    const c = this.attractClock % 6.4;
    sim.pouring = c > 0.7 && c < 2.5 && sim.level < 0.78;
    sim.flowTarget = c < 1.7 ? 0.86 : 0.28;
    this.tilt = dampFlow(this.tilt, sim.pouring ? 1 : 0, dt, { rate: 6, maxSpeed: 2.4 });
    const ev = stepSim(sim, dt);
    if (ev.landed > 0) this.splash(sim, surfaceYOf(sim), 3, false);
    if (sim.overflow || sim.level > 0.82) this.resetAttract();
  }

  stepPlay(dt, t) {
    const sim = this.sim;
    if (!sim) return;
    if (this.phase === "between") {
      this.betweenT += dt;
      this.audio.setPour(false, sim.level);
      if (this.betweenT >= 0.78 && this.pending) {
        const next = this.pending;
        this.pending = null;
        next();
      }
      return;
    }
    if (this.phase === "result") {
      this.audio.setPour(false, sim.level);
      return;
    }
    const scale = this.phase === "overflow" ? 0.34 : 1;
    this.tilt = dampFlow(this.tilt, sim.pouring ? 1 : 0, dt, { rate: 7, maxSpeed: 2.6 });
    const ev = stepSim(sim, dt * scale);
    const alive = sim.pouring || sim.inFlight.length > 0;
    this.audio.setPour(alive && this.phase !== "overflow", sim.level);
    if (ev.landed > 0) this.splash(sim, surfaceYOf(sim), 2, false);
    if (ev.missed > 0) this.splash(sim, 666, 5, true);
    if (ev.overflowed) this.onOverflow();
    if (this.phase === "overflow") {
      this.overflowT += dt;
      if (Math.random() < dt * 10) {
        const draw = DRAW[sim.shape];
        this.splash(sim, draw.baseY - draw.cupH, 2, true);
      }
      if (this.overflowT > 1.15) this.finishRun(true);
      return;
    }
    const danger = clamp((sim.level - 0.9) / 0.1, 0, 1);
    if (danger > 0.42 && t - this.dangerVibeAt > 0.34) {
      this.dangerVibeAt = t;
      this.vibrate(10 + Math.round(danger * 18));
      this.audio.nearFull();
    }
    if (isReadyToScore(sim)) this.scoreCup();
  }

  onOverflow() {
    this.phase = "overflow";
    this.overflowT = 0;
    this.shake = this.reduce ? 0 : 9;
    this.sim.pouring = false;
    this.audio.setPour(false, 1);
    this.audio.overflow();
    this.vibrate([40, 30, 70]);
    this.popup("넘쳤어요", "#d64545", 34);
    const draw = DRAW[this.sim.shape];
    this.burst(VIEW.cx + this.sim.cupX, draw.baseY - draw.cupH, 22, liquidColor(this.sim), 180, 220);
    if (this.mode === "stage") {
      loseHeart(this.save);
      writeSave(this.save);
      this.paintChrome();
    }
  }

  scoreCup() {
    const grade = gradeLevel(this.sim.level, this.sim.def.target, false);
    if (!grade.pass) {
      this.combo = 0;
      this.popup(GRADE_KO[grade.grade], GRADE_COLOR[grade.grade], 30);
      this.audio.ok();
      if (this.mode === "stage") {
        this.results.push(grade);
        this.finishRun("short");
        return;
      }
      const again = this.mode === "endless" ? endlessDef(this.cleared) : this.cups[this.cupIndex];
      this.phase = "between";
      this.betweenT = 0;
      this.pending = () => this.beginCup(again);
      return;
    }
    this.results.push(grade);
    this.combo = updateCombo(this.combo, grade.grade);
    if (this.combo > this.bestCombo) this.bestCombo = this.combo;
    this.popup(GRADE_KO[grade.grade], GRADE_COLOR[grade.grade], 32);
    if (this.combo >= 2) this.popup(`콤보 ${this.combo}`, "#1783ad", 22, -28);
    if (grade.grade === "PERFECT") {
      this.audio.perfect();
      this.vibrate([16, 28, 16]);
      this.confetti();
    } else if (grade.grade === "GREAT") this.audio.great();
    else this.audio.ok();

    const last = this.mode === "endless" ? false : this.cupIndex >= this.cups.length - 1;
    if (this.mode === "endless") {
      this.cleared += 1;
      this.phase = "between";
      this.betweenT = 0;
      this.pending = () => this.beginCup(endlessDef(this.cleared));
      this.paintChrome();
      return;
    }
    if (!last) {
      this.phase = "between";
      this.betweenT = 0;
      this.pending = () => {
        this.cupIndex += 1;
        this.cleared += 1;
        this.beginCup(this.cups[this.cupIndex]);
      };
      return;
    }
    this.cleared += 1;
    this.finishRun(false);
  }

  finishRun(reason) {
    const overflow = reason === true || reason === "overflow";
    const short = reason === "short";
    const passed = !overflow && !short;
    this.phase = "result";
    this.pending = null;
    this.audio.setPour(false, 0);
    this.newRecord = false;
    if (passed && this.mode === "stage") {
      const sum = summarizeCups(this.results);
      if (sum.stars > 0) {
        recordStars(this.save, this.stage.id, sum.stars);
        writeSave(this.save);
      }
    }
    if (overflow && this.mode === "endless" && this.cleared > this.save.endlessBest) {
      this.save.endlessBest = this.cleared;
      this.newRecord = true;
      writeSave(this.save);
    }
    if ((passed || overflow) && this.mode === "daily") {
      const stars = this.results.reduce((s, r) => s + r.stars, 0);
      const prev = this.save.daily?.[this.dailyKey];
      const better =
        this.cleared > 0 &&
        (!prev || this.cleared > prev.cups || (this.cleared === prev.cups && stars > prev.stars));
      if (better) {
        this.newRecord = !prev || this.cleared > prev.cups || stars > prev.stars;
        this.save.daily[this.dailyKey] = { cups: this.cleared, stars };
        writeSave(this.save);
      }
    }
    if (overflow && (this.mode === "endless" || this.mode === "daily")) {
      requestInterstitial(this.mode === "daily" ? "daily_end" : "endless_end");
    }
    this.renderResult(overflow ? "overflow" : short ? "short" : "pass");
    this.paintChrome();
  }

  renderResult(reason) {
    const overflow = reason === "overflow";
    const short = reason === "short";
    const card = this.$("#result");
    card.hidden = false;
    const gradeEl = this.$("#result-grade");
    const kicker = this.$("#result-kicker");
    const detail = this.$("#result-detail");
    let gradeKey = "overflow";
    let lines = [];
    if (!overflow && !short && this.results.length) {
      const sum = summarizeCups(this.results);
      gradeKey = sum.grade;
      const errs = this.results.map((r) => `오차 ${(r.error * 100).toFixed(1)}%`).join(" · ");
      lines.push(errs);
      if (this.results.length > 1) {
        lines.push(this.results.map((r) => GRADE_KO[r.grade]).join(" · "));
        lines.push(`별은 가장 아쉬운 잔 기준 ${starsText(sum.stars)}`);
        if (sum.combo >= 2) lines.push(`콤보 점수 ${sum.score}`);
      } else {
        lines.push(starsText(sum.stars));
      }
    }
    if (this.mode === "stage") {
      kicker.textContent = !overflow && !short ? `스테이지 ${this.stage.id} 클리어` : `스테이지 ${this.stage.id}`;
      if (overflow) {
        gradeKey = "overflow";
        lines = [`하트 ${this.save.hearts}개 남음`];
        const cleared = this.results.filter((r) => r.pass).length;
        if (cleared) lines.push(`${cleared}잔까지 성공`);
        if (this.save.hearts <= 0) lines.push(`충전까지 ${clock(msUntilHeart(this.save))}`);
      } else if (short) {
        const last = this.results.at(-1);
        gradeKey = last?.grade === "over" ? "over" : "short";
        const pct = last ? (last.error * 100).toFixed(1) : "";
        lines = [`오차 ${pct}%`, "15% 안에 들어야 클리어입니다. 하트는 그대로예요."];
      }
    } else if (this.mode === "endless") {
      kicker.textContent = this.newRecord ? "신기록!" : "무한 모드";
      gradeEl.dataset.grade = "overflow";
      gradeEl.textContent = `${this.cleared}잔`;
      lines = [`${this.cleared}잔을 채웠어요`, `최고 기록 ${this.save.endlessBest}잔`];
      if (this.bestCombo >= 2) lines.push(`최대 콤보 ${this.bestCombo}`);
      detail.textContent = lines.join("\n");
      this.layoutResultButtons(reason);
      return;
    } else if (this.mode === "daily") {
      kicker.textContent = "오늘의 도전";
      const stars = this.results.reduce((s, r) => s + r.stars, 0);
      gradeKey = overflow ? "overflow" : this.results.at(-1)?.grade ?? "OK";
      lines.unshift(`${this.cleared}잔 · 별 ${stars}`);
      if (this.newRecord) lines.push("오늘 기록을 고쳤어요");
    }
    gradeEl.dataset.grade = gradeKey;
    gradeEl.textContent = GRADE_KO[gradeKey] ?? "결과";
    detail.textContent = lines.join("\n");
    this.layoutResultButtons(reason);
  }

  layoutResultButtons(reason) {
    const overflow = reason === "overflow";
    const passed = reason === "pass";
    const retry = this.$("#btn-retry");
    const next = this.$("#btn-next");
    const ad = this.$("#btn-ad");
    retry.hidden = false;
    retry.textContent = this.mode === "stage" ? "다시 하기" : "한 번 더";
    ad.hidden = !overflow;
    const more = this.mode === "stage" && passed && this.stage.id < STAGES.length;
    next.hidden = this.mode !== "stage" || !passed;
    next.textContent = more ? "다음 스테이지" : "스테이지 목록";
  }

  retry() {
    if (this.mode === "stage") this.startStage(this.stage.id);
    else if (this.mode === "endless") this.startEndless();
    else this.startDaily();
  }

  async next() {
    if (this.mode !== "stage") return;
    const more = !this.stage || this.stage.id < STAGES.length;
    await requestInterstitial("between_stages");
    if (more && this.stage.id < STAGES.length) this.startStage(this.stage.id + 1);
    else this.showStages();
  }

  async continueAd() {
    const ok = await requestRewardedContinue();
    if (!ok) {
      this.toast("지금은 광고를 불러올 수 없어요.");
      return;
    }
    if (this.mode === "stage") {
      gainHeart(this.save);
      writeSave(this.save);
      this.startStage(this.stage.id, { force: true });
      return;
    }
    if (this.mode === "endless") {
      this.beginCup(endlessDef(this.cleared));
      return;
    }
    if (this.mode === "daily" && this.cups[this.cupIndex]) {
      this.beginCup(this.cups[this.cupIndex]);
    }
  }

  splash(sim, y, n, miss) {
    const color = liquidColor(sim);
    const x = miss ? VIEW.cx : VIEW.cx + sim.cupX * 0.15;
    const floor = miss ? null : DRAW[sim.shape].baseY - 2;
    this.burst(x, y, n, miss ? color.deep : color.top, miss ? 120 : 46, miss ? 860 : 220, floor);
  }

  burst(x, y, n, color, speed, gravity, floor = null) {
    for (let i = 0; i < n; i++) {
      if (this.particles.length > 170) this.particles.shift();
      const spread = floor == null ? Math.PI : 1.15;
      const a = -Math.PI / 2 + (Math.random() - 0.5) * spread;
      const s = speed * (0.35 + Math.random() * 0.75);
      const life = (floor == null ? 0.45 : 0.28) + Math.random() * 0.25;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s,
        rx: 1.8 + Math.random() * 2.2,
        ry: 2.2 + Math.random() * 2.6,
        rot: Math.random(),
        life,
        max: life,
        color,
        g: gravity,
        floor,
      });
    }
  }

  confetti() {
    const colors = ["#e2a322", "#e36b45", "#1783ad", "#f4f0e6", "#2a2118"];
    for (let i = 0; i < 28; i++) {
      const life = 0.7 + Math.random() * 0.5;
      this.particles.push({
        x: VIEW.cx + (Math.random() - 0.5) * 80,
        y: 430,
        vx: (Math.random() - 0.5) * 220,
        vy: -180 - Math.random() * 160,
        rx: 3 + Math.random() * 3,
        ry: 4 + Math.random() * 3,
        rot: Math.random() * 2,
        life,
        max: life,
        color: colors[i % colors.length],
        g: 360,
      });
    }
  }

  popup(text, color, size = 28, dy = 0) {
    this.popups.push({
      text,
      x: VIEW.cx,
      y: 390 + dy,
      vy: -28,
      life: 0.95,
      color,
      size,
    });
  }

  updateParticles(dt) {
    const scale = this.phase === "overflow" ? 0.34 : 1;
    const step = dt * (this.reduce ? 1 : scale);
    for (const p of this.particles) {
      p.vy += p.g * step;
      p.x += p.vx * step;
      p.y += p.vy * step;
      if (p.floor != null && p.y > p.floor) p.life = 0;
      p.life -= step;
    }
    if (this.particles.length > 180) this.particles.splice(0, this.particles.length - 180);
    this.particles = this.particles.filter((p) => p.life > 0 && p.y < VIEW.h + 30);
  }

  updatePopups(dt) {
    for (const p of this.popups) {
      p.y += p.vy * dt;
      p.life -= dt;
    }
    this.popups = this.popups.filter((p) => p.life > 0);
  }

  draw(t) {
    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.setTransform(this.dpr * this.scale, 0, 0, this.dpr * this.scale, 0, 0);
    const playing = this.screen === "play";
    const sim = playing ? this.sim : this.attract;
    const danger =
      playing && sim && this.phase === "play" ? clamp((sim.level - 0.9) / 0.1, 0, 1) : 0;
    const rim = this.reduce ? 0 : Math.sin((sim?.time ?? 0) * 52) * danger * 3.4;
    renderFrame(ctx, {
      sim,
      t,
      tilt: playing ? this.tilt : this.tilt,
      particles: this.particles,
      popups: playing ? this.popups : [],
      showDial: playing,
      dialActive: this.dragging,
      danger,
      shake: this.reduce ? 0 : this.shake,
      coach: this.coach(),
      cupExtra: rim + this.slide * 210,
      worldDy: playing ? 0 : -36,
    });
  }

  coach() {
    if (this.screen !== "play" || this.phase !== "play" || !this.sim || !this.stage) return null;
    if (this.stage.coach === "kettle" && !this.sim.didPour) return "kettle";
    if (this.stage.coach === "dial" && !this.dialMoved) return "dial";
    return null;
  }
}

function liquidColor(sim) {
  const map = {
    water: { top: "#e9fbff", mid: "#3ec0e2", deep: "#187eaa" },
    juice: { top: "#ffe6c2", mid: "#ff972e", deep: "#e06610" },
    soda: { top: "#ffd8d1", mid: "#ef5b4a", deep: "#c43332" },
    beer: { top: "#ffe6a6", mid: "#f0a20c", deep: "#d07e08" },
    wine: { top: "#f3c0cf", mid: "#a83258", deep: "#701838" },
  };
  return map[sim?.def?.liquid] ?? map.water;
}
