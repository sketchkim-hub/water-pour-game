/**
 * Hand-tuned stages. Change a number here — physics and rendering read these
 * fields directly. Each stage introduces one tension, then later cups combine them.
 *
 * Cup fields:
 *   shape: mug | wide | tube | wine
 *   target: waterline height, 0 bottom … 1 rim
 *   streamDelay: seconds the stream keeps falling after you stop
 *   flowMax: volume per second at a full dial
 *   startFlow: dial position when the cup appears (0–1)
 *   foamPuff / foamHeadGain: extra head that swells, then settles
 *   leak: fraction of capacity lost per second
 *   motion: { amp, period, look: "belt" | "tray" }
 *   showTargetFor: seconds the dashed line stays visible
 */

import { hashString, mulberry32 } from "./rng.js";

const mug = (over = {}) => ({
  shape: "mug",
  liquid: "water",
  target: 0.66,
  streamDelay: 0.2,
  flowMax: 0.26,
  startFlow: 0.55,
  settleHold: 0.32,
  ...over,
});

export const STAGES = [
  {
    id: 1,
    name: "첫 잔",
    blurb: "주전자를 탭하면 물이 나옵니다. 다시 탭하면 멈춰요.",
    coach: "kettle",
    cups: [mug({ target: 0.58, streamDelay: 0.16, flowMax: 0.24, startFlow: 0.5 })],
  },
  {
    id: 2,
    name: "눈금 맞추기",
    blurb: "점선에 수면을 최대한 붙이세요. ±2%면 완벽입니다.",
    cups: [mug({ target: 0.82, streamDelay: 0.18, flowMax: 0.26, startFlow: 0.55 })],
  },
  {
    id: 3,
    name: "물줄기 굵기",
    blurb: "처음엔 세게 따르고, 선 근처에서 칸을 낮추세요.",
    coach: "dial",
    cups: [mug({ target: 0.88, streamDelay: 0.2, flowMax: 0.36, startFlow: 0.92 })],
  },
  {
    id: 4,
    name: "늦는 한 모금",
    blurb: "멈춰도 공중의 물은 잠시 더 떨어집니다. 미리 떼세요.",
    coach: "delay",
    cups: [mug({ target: 0.68, streamDelay: 0.42, flowMax: 0.28, startFlow: 0.62 })],
  },
  {
    id: 5,
    name: "더 긴 낙하",
    blurb: "물줄기가 더 깁니다. 한 박자 더 일찍 멈추세요.",
    cups: [mug({ target: 0.74, streamDelay: 0.58, flowMax: 0.3, startFlow: 0.58 })],
  },
  {
    id: 6,
    name: "넓은 컵",
    blurb: "입구가 넓어 수위가 천천히 올라옵니다.",
    cups: [
      mug({
        shape: "wide",
        target: 0.6,
        streamDelay: 0.22,
        flowMax: 0.4,
        startFlow: 0.72,
      }),
    ],
  },
  {
    id: 7,
    name: "시험관",
    blurb: "좁아서 같은 물줄기도 수위가 확 올라갑니다.",
    cups: [
      mug({
        shape: "tube",
        liquid: "water",
        target: 0.52,
        streamDelay: 0.18,
        flowMax: 0.125,
        startFlow: 0.38,
      }),
    ],
  },
  {
    id: 8,
    name: "높은 눈금",
    blurb: "시험관은 끝물이 위험합니다. 가늘게 마무리하세요.",
    cups: [
      mug({
        shape: "tube",
        target: 0.8,
        streamDelay: 0.26,
        flowMax: 0.12,
        startFlow: 0.34,
      }),
    ],
  },
  {
    id: 9,
    name: "와인잔 바닥",
    blurb: "아래가 좁아 처음부터 수위가 빨리 찹니다.",
    cups: [
      mug({
        shape: "wine",
        liquid: "wine",
        target: 0.4,
        streamDelay: 0.2,
        flowMax: 0.22,
        startFlow: 0.48,
      }),
    ],
  },
  {
    id: 10,
    name: "와인잔 입구",
    blurb: "위로 갈수록 넓어져, 같은 양에도 천천히 차오릅니다.",
    cups: [
      mug({
        shape: "wine",
        liquid: "wine",
        target: 0.84,
        streamDelay: 0.3,
        flowMax: 0.24,
        startFlow: 0.66,
      }),
    ],
  },
  {
    id: 11,
    name: "탄산",
    blurb: "거품이 부풀었다가 가라앉습니다. 가라앉은 높이를 맞추세요.",
    cups: [
      mug({
        liquid: "soda",
        target: 0.64,
        streamDelay: 0.2,
        flowMax: 0.28,
        startFlow: 0.6,
        foamPuff: 0.62,
        foamHeadGain: 0.16,
        foamSettle: 2.15,
      }),
    ],
  },
  {
    id: 12,
    name: "맥주 거품",
    blurb: "거품이 더 크고 천천히 꺼집니다. 끝에서 물줄기를 줄이세요.",
    cups: [
      mug({
        liquid: "beer",
        target: 0.7,
        streamDelay: 0.24,
        flowMax: 0.3,
        startFlow: 0.7,
        foamPuff: 0.9,
        foamHeadGain: 0.2,
        foamSettle: 1.55,
      }),
    ],
  },
  {
    id: 13,
    name: "컨베이어",
    blurb: "컵이 발 아래에 올 타이밍에 따르세요. 빗나가면 버려집니다.",
    cups: [
      mug({
        target: 0.58,
        streamDelay: 0.18,
        flowMax: 0.3,
        startFlow: 0.7,
        motion: { amp: 148, period: 3.5, look: "belt" },
      }),
    ],
  },
  {
    id: 14,
    name: "흔들리는 쟁반",
    blurb: "쟁반이 더 빠릅니다. 떨어지는 동안에도 컵은 움직입니다.",
    cups: [
      mug({
        liquid: "juice",
        target: 0.64,
        streamDelay: 0.3,
        flowMax: 0.28,
        startFlow: 0.62,
        motion: { amp: 128, period: 2.25, look: "tray" },
      }),
    ],
  },
  {
    id: 15,
    name: "금 간 컵",
    blurb: "물이 새고 있습니다. 망설이면 눈금 밑으로 내려갑니다.",
    cups: [
      mug({
        liquid: "juice",
        target: 0.7,
        streamDelay: 0.18,
        flowMax: 0.34,
        startFlow: 0.78,
        leak: 0.02,
      }),
    ],
  },
  {
    id: 16,
    name: "더 큰 금",
    blurb: "새는 속도가 더 빠릅니다. 세게 채우고 바로 맞추세요.",
    cups: [
      mug({
        liquid: "juice",
        target: 0.62,
        streamDelay: 0.16,
        flowMax: 0.4,
        startFlow: 0.88,
        leak: 0.034,
      }),
    ],
  },
  {
    id: 17,
    name: "숨은 눈금",
    blurb: "점선이 잠깐 보였다가 사라집니다. 위치를 기억하세요.",
    cups: [
      mug({
        target: 0.7,
        streamDelay: 0.22,
        flowMax: 0.26,
        startFlow: 0.55,
        showTargetFor: 2.05,
      }),
    ],
  },
  {
    id: 18,
    name: "세 잔 콤보",
    blurb: "완벽·훌륭을 연속으로 내면 콤보 점수가 오릅니다.",
    cups: [
      mug({ target: 0.56, streamDelay: 0.18, flowMax: 0.26, startFlow: 0.55 }),
      mug({ target: 0.74, streamDelay: 0.24, flowMax: 0.28, startFlow: 0.5 }),
      mug({
        shape: "wide",
        target: 0.58,
        streamDelay: 0.2,
        flowMax: 0.38,
        startFlow: 0.66,
      }),
    ],
  },
  {
    id: 19,
    name: "네 잔 릴레이",
    blurb: "컵마다 성격이 다릅니다. 콤보를 끊지 마세요.",
    cups: [
      mug({
        shape: "tube",
        target: 0.6,
        streamDelay: 0.2,
        flowMax: 0.13,
        startFlow: 0.4,
      }),
      mug({
        shape: "wine",
        liquid: "wine",
        target: 0.78,
        streamDelay: 0.26,
        flowMax: 0.24,
        startFlow: 0.6,
      }),
      mug({
        liquid: "beer",
        target: 0.66,
        streamDelay: 0.2,
        flowMax: 0.28,
        startFlow: 0.55,
        foamPuff: 0.7,
        foamHeadGain: 0.16,
        foamSettle: 2,
      }),
      mug({
        target: 0.6,
        streamDelay: 0.2,
        flowMax: 0.3,
        startFlow: 0.7,
        motion: { amp: 136, period: 3.2, look: "belt" },
      }),
    ],
  },
  {
    id: 20,
    name: "넘치기 직전",
    blurb: "다섯 잔. 지금까지의 긴장 장치를 모두 씁니다.",
    cups: [
      mug({ target: 0.76, streamDelay: 0.5, flowMax: 0.3, startFlow: 0.6 }),
      mug({
        shape: "tube",
        target: 0.74,
        streamDelay: 0.24,
        flowMax: 0.12,
        startFlow: 0.36,
      }),
      mug({
        shape: "wine",
        liquid: "wine",
        target: 0.82,
        streamDelay: 0.28,
        flowMax: 0.24,
        startFlow: 0.62,
      }),
      mug({
        liquid: "juice",
        target: 0.66,
        streamDelay: 0.18,
        flowMax: 0.34,
        startFlow: 0.8,
        leak: 0.018,
      }),
      mug({
        target: 0.72,
        streamDelay: 0.26,
        flowMax: 0.28,
        startFlow: 0.5,
        showTargetFor: 1.35,
        motion: { amp: 120, period: 2.8, look: "tray" },
      }),
    ],
  },
];

const ENDLESS_SHAPES = ["mug", "wide", "tube", "wine", "mug", "tube"];

function clamp01(v, a, b) {
  return Math.max(a, Math.min(b, v));
}

/** Endless cups get stricter, one new twist at a time, then two together. */
export function endlessDef(index) {
  const shape = ENDLESS_SHAPES[index % ENDLESS_SHAPES.length];
  const streamDelay = Math.min(0.62, 0.16 + index * 0.028);
  const target = clamp01(0.56 + ((index * 17) % 28) / 100, 0.5, 0.86);
  const flowMax =
    shape === "tube" ? 0.13 : shape === "wide" ? 0.4 : shape === "wine" ? 0.24 : 0.28;
  const def = {
    shape,
    target,
    streamDelay,
    flowMax,
    startFlow: 0.6,
    settleHold: 0.3,
    liquid: shape === "wine" ? "wine" : "water",
    name: `${index + 1}잔째`,
  };
  const mods = [];
  if (index >= 4 && index % 3 === 1) mods.push("foam");
  if (index >= 6 && index % 4 === 2) mods.push("belt");
  if (index >= 7 && index % 5 === 3) mods.push("leak");
  if (index >= 9 && index % 4 === 0) mods.push("hide");
  const allow = index >= 14 ? 2 : 1;
  const picked = mods.slice(0, allow);
  const hints = [];
  if (picked.includes("foam")) {
    def.liquid = "beer";
    def.foamPuff = Math.min(0.95, 0.55 + index * 0.02);
    def.foamHeadGain = 0.16;
    def.foamSettle = 1.8;
    hints.push("거품");
  }
  if (picked.includes("belt")) {
    def.motion = {
      amp: Math.min(160, 110 + index * 2),
      period: Math.max(1.85, 3.4 - index * 0.06),
      look: index % 2 === 0 ? "tray" : "belt",
    };
    hints.push("움직이는 컵");
  }
  if (picked.includes("leak")) {
    def.leak = Math.min(0.04, 0.012 + index * 0.0012);
    def.liquid = def.liquid === "water" ? "juice" : def.liquid;
    hints.push("금");
  }
  if (picked.includes("hide")) {
    def.showTargetFor = Math.max(0.85, 1.9 - index * 0.04);
    hints.push("숨은 눈금");
  }
  def.blurb =
    hints.length > 0
      ? `${index + 1}잔째 · ${hints.join(" · ")}`
      : `${index + 1}잔째 · 낙하 ${streamDelay.toFixed(2)}초`;
  return def;
}

export function todayKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** Five cups seeded by the calendar date. Same lineup all day. */
export function dailyCups(key = todayKey()) {
  const rng = mulberry32(hashString(String(key)));
  const cups = [];
  for (let i = 0; i < 5; i++) {
    const base = endlessDef(3 + i * 2 + Math.floor(rng() * 2));
    const target = clamp01(base.target + (rng() - 0.5) * 0.06, 0.48, 0.86);
    cups.push({
      ...base,
      target,
      name: `오늘 ${i + 1}잔`,
      blurb: `오늘의 도전 · ${i + 1}/5`,
    });
  }
  return cups;
}

export function stageById(id) {
  return STAGES.find((s) => s.id === id) ?? null;
}
