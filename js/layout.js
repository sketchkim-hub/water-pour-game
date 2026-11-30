/** View geometry shared by physics (catch checks) and the canvas. */

export const VIEW = { w: 390, h: 844, cx: 195 };

/** Pixel sizes of each cup silhouette. Profile curves live in physics.js. */
export const DRAW = {
  mug: { cupH: 240, halfW: 96, baseY: 636, kind: "mug" },
  wide: { cupH: 188, halfW: 148, baseY: 640, kind: "bowl" },
  tube: { cupH: 318, halfW: 44, baseY: 644, kind: "tube" },
  wine: { cupH: 246, halfW: 104, baseY: 548, kind: "wine" },
};

export const DIAL = {
  x0: 74,
  x1: 316,
  trackY: 792,
  fanX: 195,
  fanY: 778,
  panel: { x: 16, y: 684, w: 358, h: 146 },
};

export function clamp(v, a, b) {
  return Math.max(a, Math.min(b, v));
}

export function dialValueFromX(x) {
  return clamp((x - DIAL.x0) / (DIAL.x1 - DIAL.x0), 0, 1);
}

export function pointInDial(x, y) {
  const p = DIAL.panel;
  return x >= p.x && y >= p.y && x <= p.x + p.w && y <= p.y + p.h;
}

/** Generous kettle hit so a thumb can tap the pot, the lid, or the spout. */
export function pointInKettle(x, y) {
  return x >= 28 && x <= 320 && y >= 58 && y <= 268;
}
