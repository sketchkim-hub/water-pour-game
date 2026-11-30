/** Canvas drawing for the kitchen, cup, stream, and Wi-Fi dial. */

import { DIAL, DRAW, VIEW } from "./layout.js";
import { arcsFromFlow, mouthHalfPx, targetAlpha, widthAt } from "./physics.js";

const INK = "#2a2118";
const FONT = '"Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", sans-serif';

const LIQUIDS = {
  water: { top: "#e9fbff", mid: "#3ec0e2", deep: "#187eaa", foam: "#fffdf8" },
  juice: { top: "#ffe6c2", mid: "#ff972e", deep: "#e06610", foam: "#fff6ea" },
  soda: { top: "#ffd8d1", mid: "#ef5b4a", deep: "#c43332", foam: "#fff8f4" },
  beer: { top: "#ffe6a6", mid: "#f0a20c", deep: "#d07e08", foam: "#fffaf0" },
  wine: { top: "#f3c0cf", mid: "#a83258", deep: "#701838", foam: "#fff6f8" },
};

const KETTLE = { x: 150, y: 178 };
const SPOUT_LOCAL = { x: 90, y: -2 };
const COUNTER_Y = 672;

function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function liquidOf(sim) {
  return LIQUIDS[sim?.def?.liquid] ?? LIQUIDS.water;
}

export function kettleAngle(tilt) {
  return tilt * 0.62;
}

export function spoutTip(tilt) {
  const a = kettleAngle(tilt);
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  const lx = SPOUT_LOCAL.x;
  const ly = SPOUT_LOCAL.y;
  return {
    x: KETTLE.x + lx * cos - ly * sin,
    y: KETTLE.y + lx * sin + ly * cos,
  };
}

function cupCenter(sim, shakeX) {
  return VIEW.cx + (sim?.cupX ?? 0) + (shakeX ?? 0);
}

function traceBowl(ctx, model, draw, cx, inset) {
  const steps = 30;
  ctx.beginPath();
  for (let i = 0; i <= steps; i++) {
    const level = i / steps;
    const half = Math.max(3, draw.halfW * (widthAt(model, level) / model.maxWidth) - inset);
    const y = draw.baseY - level * draw.cupH;
    const x = cx - half;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  for (let i = steps; i >= 0; i--) {
    const level = i / steps;
    const half = Math.max(3, draw.halfW * (widthAt(model, level) / model.maxWidth) - inset);
    const y = draw.baseY - level * draw.cupH;
    ctx.lineTo(cx + half, y);
  }
  ctx.closePath();
}

function surfacePoint(sim, level, side, time) {
  const draw = DRAW[sim.shape];
  const tilt = Math.max(-1, Math.min(1, sim.slosh)) * 11;
  const wave = Math.sin(time * 2.6 + side * 0.8) * 1.5;
  const y = draw.baseY - level * draw.cupH - side * tilt + wave;
  const half = Math.max(3, draw.halfW * (widthAt(sim.model, level) / sim.model.maxWidth) - 7);
  return { half, y };
}

function bandY(sim, level, side, time, slosh) {
  const draw = DRAW[sim.shape];
  const base = draw.baseY - level * draw.cupH;
  if (!slosh) return base;
  const s = surfacePoint(sim, level, side, time);
  return s.y;
}

function fillBand(ctx, sim, cx, from, to, color, time) {
  if (to - from < 0.004) return;
  const draw = DRAW[sim.shape];
  const steps = 22;
  const yAt = (level, side, edge) => {
    const half = Math.max(3, draw.halfW * (widthAt(sim.model, level) / sim.model.maxWidth) - 7);
    const y = bandY(sim, level, side, time, edge);
    return { x: cx + side * half, y };
  };
  ctx.beginPath();
  for (let i = 0; i <= steps; i++) {
    const level = from + ((to - from) * i) / steps;
    const edge = i === steps || (i === 0 && from > 0.012);
    const p = yAt(level, -1, edge);
    if (i === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  }
  for (let i = steps; i >= 0; i--) {
    const level = from + ((to - from) * i) / steps;
    const edge = i === steps || (i === 0 && from > 0.012);
    const p = yAt(level, 1, edge);
    ctx.lineTo(p.x, p.y);
  }
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

function drawBackground(ctx, t) {
  const g = ctx.createLinearGradient(0, 0, 0, VIEW.h);
  g.addColorStop(0, "#fbf6ee");
  g.addColorStop(0.55, "#f4e7d4");
  g.addColorStop(1, "#e7c9a4");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);

  const light = ctx.createRadialGradient(80, 40, 10, 90, 80, 280);
  light.addColorStop(0, "rgba(255,255,255,0.85)");
  light.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, VIEW.w, 360);

  ctx.fillStyle = "rgba(255,255,255,0.28)";
  roundRect(ctx, 28, 24, 78, 96, 10);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.45)";
  ctx.strokeRect(28.5, 24.5, 77, 95);
  ctx.beginPath();
  ctx.moveTo(67, 24);
  ctx.lineTo(67, 120);
  ctx.moveTo(28, 72);
  ctx.lineTo(106, 72);
  ctx.stroke();

  const wood = ctx.createLinearGradient(0, COUNTER_Y - 8, 0, VIEW.h);
  wood.addColorStop(0, "#e7c08a");
  wood.addColorStop(0.08, "#c9844a");
  wood.addColorStop(1, "#a56b38");
  ctx.fillStyle = wood;
  ctx.fillRect(0, COUNTER_Y, VIEW.w, VIEW.h - COUNTER_Y);
  ctx.strokeStyle = "rgba(255,255,255,0.25)";
  ctx.beginPath();
  ctx.moveTo(0, COUNTER_Y + 1);
  ctx.lineTo(VIEW.w, COUNTER_Y + 1);
  ctx.stroke();
  ctx.globalAlpha = 0.15;
  for (let i = 0; i < 8; i++) {
    ctx.strokeStyle = i % 2 ? "#fff" : "#5a3218";
    ctx.beginPath();
    const y = COUNTER_Y + 18 + i * 18;
    ctx.moveTo(0, y + Math.sin(t * 0.2 + i) * 1.5);
    ctx.bezierCurveTo(120, y + 6, 240, y - 6, VIEW.w, y + 2);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

function drawBelt(ctx, t) {
  const y = COUNTER_Y - 8;
  ctx.save();
  roundRect(ctx, 24, y - 18, VIEW.w - 48, 28, 8);
  ctx.fillStyle = "#6a4630";
  ctx.fill();
  ctx.clip();
  const shift = (t * 46) % 28;
  for (let x = -28 + shift; x < VIEW.w; x += 28) {
    ctx.fillStyle = "rgba(255,236,210,0.14)";
    ctx.fillRect(x, y - 18, 12, 28);
  }
  ctx.restore();
  ctx.fillStyle = "#4e3122";
  ctx.fillRect(18, y + 8, 16, 10);
  ctx.fillRect(VIEW.w - 34, y + 8, 16, 10);
}

function drawTray(ctx, cx, t, sim) {
  const y = COUNTER_Y - 6;
  const tilt = Math.sin(sim.time * ((Math.PI * 2) / (sim.def.motion?.period || 2))) * 0.06;
  ctx.save();
  ctx.translate(cx, y);
  ctx.rotate(tilt);
  ctx.fillStyle = "rgba(90, 50, 30, 0.18)";
  ctx.beginPath();
  ctx.ellipse(8, 10, 118, 16, 0, 0, Math.PI * 2);
  ctx.fill();
  const g = ctx.createLinearGradient(0, -14, 0, 14);
  g.addColorStop(0, "#f7f1e8");
  g.addColorStop(1, "#d9c3a4");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(0, 0, 116, 16, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
  void t;
}

function drawKettle(ctx, tilt, time, pouring) {
  const a = kettleAngle(tilt);
  ctx.save();
  ctx.translate(KETTLE.x + 6, KETTLE.y + 18);
  ctx.scale(1, 0.35);
  ctx.fillStyle = "rgba(70, 40, 20, 0.13)";
  ctx.beginPath();
  ctx.arc(0, 0, 58, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.translate(KETTLE.x, KETTLE.y);
  ctx.rotate(a);

  ctx.save();
  ctx.beginPath();
  ctx.ellipse(0, 2, 62, 46, 0, 0, Math.PI * 2);
  ctx.clip();
  const body = ctx.createLinearGradient(-62, 0, 62, 20);
  body.addColorStop(0, "#ffffff");
  body.addColorStop(0.45, "#f3f6f7");
  body.addColorStop(1, "#d5dee3");
  ctx.fillStyle = body;
  ctx.fillRect(-70, -50, 140, 100);
  ctx.fillStyle = "#e36b45";
  ctx.fillRect(-70, -4, 140, 11);
  ctx.restore();

  ctx.beginPath();
  ctx.ellipse(0, 2, 62, 46, 0, 0, Math.PI * 2);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.beginPath();
  ctx.ellipse(0, -38, 34, 11, 0, 0, Math.PI * 2);
  ctx.fillStyle = "#f7f3ee";
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, -48, 6.5, 0, Math.PI * 2);
  ctx.fillStyle = "#e36b45";
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.beginPath();
  ctx.lineCap = "round";
  ctx.strokeStyle = INK;
  ctx.lineWidth = 8;
  ctx.arc(-50, 4, 22, Math.PI * 0.62, Math.PI * 1.38, false);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(36, -8);
  ctx.quadraticCurveTo(78, -30, SPOUT_LOCAL.x, SPOUT_LOCAL.y);
  ctx.quadraticCurveTo(78, 14, 44, 16);
  ctx.closePath();
  ctx.fillStyle = "#f3f6f7";
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = INK;
  ctx.stroke();

  ctx.beginPath();
  ctx.ellipse(SPOUT_LOCAL.x - 2, SPOUT_LOCAL.y + 1, 7, 4.5, 0.5, 0, Math.PI * 2);
  ctx.fillStyle = pouring ? "#1a6f90" : "#24343c";
  ctx.fill();
  ctx.restore();

  for (let i = 0; i < 3; i++) {
    const p = (time * 0.35 + i * 0.33) % 1;
    const y = KETTLE.y - 58 - p * 36;
    const x = KETTLE.x + Math.sin(time * 1.4 + i) * 8;
    ctx.globalAlpha = (1 - p) * 0.28;
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(x, y, 5 + p * 7, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function streamSpan(sim) {
  let any = sim.pouring;
  let u0 = sim.pouring ? 0 : 1;
  let u1 = 0;
  for (const p of sim.inFlight) {
    any = true;
    const u = p.delay <= 0 ? 1 : Math.min(1, p.life / Math.max(0.0001, p.delay));
    u0 = Math.min(u0, u);
    u1 = Math.max(u1, u);
  }
  if (sim.pouring) u0 = 0;
  if (!any) return null;
  if (u1 < u0) u1 = u0;
  if (sim.pouring && u1 < 0.04) u1 = 0.04;
  return { u0, u1 };
}

function drawStream(ctx, sim, spout, endY) {
  const span = streamSpan(sim);
  if (!span) return;
  const color = liquidOf(sim);
  const amount = 0.18 + Math.max(0, Math.min(1, sim.flow)) * 0.82;
  const half = 1.6 + amount * 6.5;
  const x = VIEW.cx;
  const yStart = spout.y + 8;
  const yEnd = Math.max(yStart + 12, endY);
  const steps = 18;
  ctx.beginPath();
  for (let i = 0; i <= steps; i++) {
    const u = span.u0 + ((span.u1 - span.u0) * i) / steps;
    const y = yStart + (yEnd - yStart) * u;
    const wob = Math.sin(sim.time * 11 + y * 0.09) * (0.7 + amount * 1.4);
    const h = half * (1 - u * 0.18);
    const px = x + wob - h;
    if (i === 0) ctx.moveTo(px, y);
    else ctx.lineTo(px, y);
  }
  for (let i = steps; i >= 0; i--) {
    const u = span.u0 + ((span.u1 - span.u0) * i) / steps;
    const y = yStart + (yEnd - yStart) * u;
    const wob = Math.sin(sim.time * 11 + y * 0.09) * (0.7 + amount * 1.4);
    const h = half * (1 - u * 0.18);
    ctx.lineTo(x + wob + h, y);
  }
  ctx.closePath();
  const g = ctx.createLinearGradient(x, yStart, x, yEnd);
  g.addColorStop(0, color.top);
  g.addColorStop(0.4, color.mid);
  g.addColorStop(1, color.deep);
  ctx.fillStyle = g;
  ctx.globalAlpha = 0.94;
  ctx.fill();
  ctx.globalAlpha = 1;

  if (span.u0 < 0.02) {
    ctx.beginPath();
    ctx.moveTo(spout.x, spout.y);
    ctx.quadraticCurveTo((spout.x + x) / 2 + 6, spout.y + 16, x, yStart + (yEnd - yStart) * 0.02);
    ctx.strokeStyle = color.mid;
    ctx.lineWidth = half * 2.05;
    ctx.lineCap = "round";
    ctx.stroke();
  }
}

function drawBubbles(ctx, sim, cx, from, to, time, color) {
  if (to - from < 0.02) return;
  const draw = DRAW[sim.shape];
  const n = sim.def.liquid === "beer" || sim.def.liquid === "soda" ? 8 : 4;
  for (let i = 0; i < n; i++) {
    const phase = (time * 0.22 + i * 0.17) % 1;
    const level = from + (to - from) * (1 - phase);
    const half = draw.halfW * (widthAt(sim.model, level) / sim.model.maxWidth) - 12;
    const y = draw.baseY - level * draw.cupH;
    const x = cx + Math.sin(i * 2.2 + time * 1.3) * half * 0.55;
    ctx.globalAlpha = 0.35 + 0.25 * (1 - phase);
    ctx.strokeStyle = "rgba(255,255,255,0.9)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(x, y, 1.6 + (i % 3), 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  void color;
}

function drawCup(ctx, sim, cx, time, danger) {
  const draw = DRAW[sim.shape];
  const model = sim.model;
  const color = liquidOf(sim);

  ctx.fillStyle = "rgba(80, 45, 20, 0.16)";
  ctx.beginPath();
  ctx.ellipse(cx + 10, COUNTER_Y - 2, draw.halfW * 0.72, 10, 0, 0, Math.PI * 2);
  ctx.fill();

  if (draw.kind === "wine") {
    ctx.strokeStyle = "rgba(42,33,24,0.55)";
    ctx.lineWidth = 4;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(cx, draw.baseY);
    ctx.lineTo(cx, COUNTER_Y - 16);
    ctx.stroke();
    ctx.fillStyle = "rgba(255,255,255,0.55)";
    ctx.beginPath();
    ctx.ellipse(cx, COUNTER_Y - 14, 36, 8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  ctx.save();
  traceBowl(ctx, model, draw, cx, 6);
  ctx.clip();

  const glass = ctx.createLinearGradient(cx - draw.halfW, 0, cx + draw.halfW, 0);
  glass.addColorStop(0, "rgba(255,255,255,0.28)");
  glass.addColorStop(0.4, "rgba(255,255,255,0.05)");
  glass.addColorStop(1, "rgba(190, 210, 220, 0.16)");
  ctx.fillStyle = glass;
  ctx.fillRect(cx - draw.halfW - 4, draw.baseY - draw.cupH - 8, draw.halfW * 2 + 8, draw.cupH + 16);

  if (sim.liquidLevel > 0.004) {
    const g = ctx.createLinearGradient(0, draw.baseY - sim.liquidLevel * draw.cupH, 0, draw.baseY);
    g.addColorStop(0, color.top);
    g.addColorStop(0.35, color.mid);
    g.addColorStop(1, color.deep);
    fillBand(ctx, sim, cx, 0, sim.liquidLevel, g, time);
    drawBubbles(ctx, sim, cx, 0.05, sim.liquidLevel, time, color);
  }
  if (sim.level - sim.liquidLevel > 0.008) {
    ctx.globalAlpha = 0.92;
    fillBand(ctx, sim, cx, sim.liquidLevel, sim.level, color.foam, time);
    ctx.globalAlpha = 1;
    const bubbles = 7;
    for (let i = 0; i < bubbles; i++) {
      const level = sim.liquidLevel + (sim.level - sim.liquidLevel) * ((i + 0.5) / bubbles);
      const half = draw.halfW * (widthAt(model, level) / model.maxWidth) - 14;
      const y = draw.baseY - level * draw.cupH + Math.sin(time * 3 + i) * 1.5;
      const x = cx + Math.sin(i * 1.7) * half * 0.6;
      ctx.fillStyle = "rgba(255,255,255,0.85)";
      ctx.beginPath();
      ctx.arc(x, y, 2 + (i % 3) * 0.7, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  if (sim.level > 0.01) {
    const left = surfacePoint(sim, sim.level, -1, time);
    const right = surfacePoint(sim, sim.level, 1, time);
    const y = (left.y + right.y) / 2;
    ctx.fillStyle = "rgba(255,255,255,0.38)";
    ctx.beginPath();
    ctx.ellipse(cx, y, left.half * 0.9, 5.5 + Math.abs(sim.slosh) * 4, sim.slosh * 0.25, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  traceBowl(ctx, model, draw, cx, 0);
  ctx.strokeStyle = "rgba(42, 33, 24, 0.88)";
  ctx.lineWidth = draw.kind === "bowl" ? 4 : 3;
  ctx.stroke();

  ctx.save();
  traceBowl(ctx, model, draw, cx, 5);
  ctx.clip();
  ctx.strokeStyle = "rgba(255,255,255,0.75)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx - draw.halfW * 0.55, draw.baseY - draw.cupH + 16);
  ctx.lineTo(cx - draw.halfW * 0.42, draw.baseY - 18);
  ctx.stroke();
  ctx.restore();

  const rimHalf = draw.halfW * (model.rimWidth / model.maxWidth);
  const rimY = draw.baseY - draw.cupH;
  ctx.strokeStyle = danger > 0.2 ? `rgba(214, 69, 69, ${0.4 + danger * 0.6})` : "rgba(42,33,24,0.9)";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.ellipse(cx, rimY, rimHalf, 6, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = "rgba(255,255,255,0.7)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.ellipse(cx, rimY - 1, rimHalf * 0.86, 3.2, 0, Math.PI, 0);
  ctx.stroke();

  if (draw.kind === "mug") {
    ctx.beginPath();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 7;
    ctx.lineCap = "round";
    ctx.arc(cx + rimHalf - 4, rimY + draw.cupH * 0.48, 24, -1.1, 1.1);
    ctx.stroke();
  }

  if ((sim.def.leak ?? 0) > 0) {
    ctx.save();
    ctx.translate(cx, 0);
    ctx.strokeStyle = "rgba(42,33,24,0.7)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    const crackTop = draw.baseY - draw.cupH * 0.55;
    ctx.moveTo(draw.halfW * 0.15, crackTop);
    ctx.lineTo(draw.halfW * 0.32, crackTop + draw.cupH * 0.16);
    ctx.lineTo(draw.halfW * 0.12, crackTop + draw.cupH * 0.34);
    ctx.stroke();
    const drips = 4;
    for (let i = 0; i < drips; i++) {
      const speed = 0.55 + sim.def.leak * 8;
      const p = (time * speed + i / drips) % 1;
      ctx.globalAlpha = 0.35 + (1 - p) * 0.65;
      ctx.fillStyle = color.mid;
      ctx.beginPath();
      const fall = crackTop + draw.cupH * 0.36 + p * (draw.cupH * 0.55);
      ctx.ellipse(draw.halfW * 0.34 + (i % 2) * 3, fall, 2.4, 4.2, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  const alpha = targetAlpha(sim);
  if (alpha > 0.02) {
    const target = sim.def.target;
    const half = Math.max(8, draw.halfW * (widthAt(model, target) / model.maxWidth) - 10);
    const y = draw.baseY - target * draw.cupH;
    const close = Math.abs(sim.level - target) < 0.05 && sim.didPour;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.setLineDash([7, 6]);
    ctx.lineWidth = 2;
    ctx.strokeStyle = close ? "#e2a322" : "#e05a33";
    ctx.beginPath();
    ctx.moveTo(cx - half, y);
    ctx.lineTo(cx + half, y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.font = `700 12px ${FONT}`;
    ctx.fillStyle = close ? "#b78112" : "#c24b28";
    ctx.textAlign = "right";
    ctx.fillText("목표", Math.max(40, cx - half - 8), y + 4);
    ctx.restore();
  }
}

function drawDial(ctx, sim, active, time, coach) {
  const panel = DIAL.panel;
  ctx.save();
  ctx.shadowColor = "rgba(70, 36, 12, 0.12)";
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 8;
  roundRect(ctx, panel.x, panel.y, panel.w, panel.h, 22);
  ctx.fillStyle = active ? "#fffdf9" : "rgba(255, 250, 243, 0.94)";
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.strokeStyle = "rgba(42,33,24,0.08)";
  ctx.stroke();

  const flow = sim.flow;
  const lit = arcsFromFlow(flow);
  const cx = DIAL.fanX;
  const cy = DIAL.fanY;
  const start = -Math.PI + 0.78;
  const end = -0.78;
  for (let i = 0; i < 5; i++) {
    const r = 20 + i * 13;
    ctx.beginPath();
    ctx.arc(cx, cy, r, start, end, false);
    ctx.strokeStyle = i < lit ? "#1783ad" : "rgba(42, 33, 24, 0.14)";
    ctx.lineWidth = i < lit ? 7 : 6;
    ctx.lineCap = "round";
    ctx.stroke();
  }
  ctx.fillStyle = lit > 0 ? "#1783ad" : "rgba(42,33,24,0.25)";
  ctx.beginPath();
  ctx.arc(cx, cy, 5, 0, Math.PI * 2);
  ctx.fill();

  const x0 = DIAL.x0;
  const x1 = DIAL.x1;
  const y = DIAL.trackY;
  ctx.strokeStyle = "rgba(42,33,24,0.18)";
  ctx.lineWidth = 6;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(x0, y);
  ctx.lineTo(x1, y);
  ctx.stroke();
  ctx.strokeStyle = "#1783ad";
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(x0, y);
  ctx.lineTo(x0 + (x1 - x0) * flow, y);
  ctx.stroke();

  const ghost = x0 + (x1 - x0) * sim.flowTarget;
  const knob = x0 + (x1 - x0) * flow;
  ctx.fillStyle = "rgba(23, 131, 173, 0.28)";
  ctx.beginPath();
  ctx.arc(ghost, y, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#12323d";
  ctx.beginPath();
  ctx.arc(knob, y, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#fff";
  ctx.beginPath();
  ctx.arc(knob, y, 4.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.font = `700 11px ${FONT}`;
  ctx.fillStyle = "rgba(42,33,24,0.55)";
  ctx.textAlign = "left";
  ctx.fillText("가늘게", x0, y + 22);
  ctx.textAlign = "right";
  ctx.fillText("세게", x1, y + 22);

  if (coach) {
    const pulse = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(time * 4));
    ctx.globalAlpha = 0.35 + pulse * 0.4;
    ctx.strokeStyle = "#e36b45";
    ctx.lineWidth = 3;
    roundRect(ctx, panel.x + 3, panel.y + 3, panel.w - 6, panel.h - 6, 20);
    ctx.stroke();
  }
  ctx.restore();
}

function drawParticles(ctx, particles) {
  for (const p of particles) {
    ctx.globalAlpha = Math.max(0, p.life / p.max);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, p.rx, p.ry, p.rot, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawPopups(ctx, popups) {
  ctx.textAlign = "center";
  for (const p of popups) {
    ctx.globalAlpha = Math.max(0, Math.min(1, p.life / 0.25));
    ctx.font = `800 ${p.size}px ${FONT}`;
    ctx.lineWidth = 6;
    ctx.strokeStyle = "rgba(255,250,243,0.92)";
    ctx.strokeText(p.text, p.x, p.y);
    ctx.fillStyle = p.color;
    ctx.fillText(p.text, p.x, p.y);
  }
  ctx.globalAlpha = 1;
}

function drawCoachKettle(ctx, time) {
  const pulse = 0.5 + 0.5 * Math.sin(time * 4);
  ctx.save();
  ctx.globalAlpha = 0.35 + pulse * 0.45;
  ctx.strokeStyle = "#e36b45";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(KETTLE.x, KETTLE.y + 4, 78 + pulse * 6, 58, kettleAngle(0), 0, Math.PI * 2);
  ctx.stroke();
  ctx.font = `800 16px ${FONT}`;
  ctx.fillStyle = "#c24b28";
  ctx.textAlign = "center";
  ctx.fillText("탭!", KETTLE.x, KETTLE.y - 62);
  ctx.restore();
}

export function renderFrame(ctx, scene) {
  const { sim, t, tilt, particles, popups, showDial, dialActive, danger, shake, coach } = scene;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  drawBackground(ctx, t);
  if (danger > 0.05 && sim) {
    ctx.fillStyle = `rgba(180, 32, 32, ${danger * 0.13})`;
    ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  }

  ctx.save();
  const ox = Math.sin(t * 34) * (shake || 0);
  const oy = Math.cos(t * 28) * (shake || 0) * 0.35 + (scene.worldDy || 0);
  ctx.translate(ox, oy);

  if (sim?.def?.motion?.look === "belt") drawBelt(ctx, t);
  if (sim?.def?.motion?.look === "tray") drawTray(ctx, cupCenter(sim, scene.cupExtra || 0), t, sim);

  const spout = spoutTip(tilt || 0);
  const pouring = Boolean(sim?.pouring) || (sim?.inFlight?.length ?? 0) > 0;
  drawKettle(ctx, tilt || 0, t, pouring && (tilt || 0) > 0.4);

  if (sim) {
    const cx = cupCenter(sim, scene.cupExtra || 0);
    const draw = DRAW[sim.shape];
    const hit = Math.abs(sim.cupX) <= mouthHalfPx(sim) + 6;
    const surface = draw.baseY - Math.max(0.02, sim.level) * draw.cupH;
    const endY = hit ? Math.min(surface + 6, COUNTER_Y - 4) : COUNTER_Y - 4;
    drawStream(ctx, sim, spout, endY);
    drawCup(ctx, sim, cx, t, danger || 0);
  }

  if (coach === "kettle") drawCoachKettle(ctx, t);
  ctx.restore();

  if (showDial && sim) drawDial(ctx, sim, dialActive, t, coach === "dial");
  drawParticles(ctx, particles || []);
  drawPopups(ctx, popups || []);
}

export function surfaceYOf(sim) {
  const draw = DRAW[sim.shape];
  return draw.baseY - sim.level * draw.cupH;
}
