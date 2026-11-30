/** localStorage save: stage stars, hearts, endless best, daily best, mute. */

const KEY = "mul-ttareugi-v1";
export const MAX_HEARTS = 3;
export const HEART_MS = 5 * 60 * 1000;

function blank() {
  return {
    v: 1,
    stars: {},
    hearts: MAX_HEARTS,
    heartTs: Date.now(),
    endlessBest: 0,
    daily: {},
    mute: false,
  };
}

export function loadSave() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return blank();
    const data = JSON.parse(raw);
    const save = blank();
    if (data && typeof data === "object") {
      if (data.stars && typeof data.stars === "object") save.stars = { ...data.stars };
      if (Number.isFinite(data.hearts)) save.hearts = data.hearts;
      if (Number.isFinite(data.heartTs)) save.heartTs = data.heartTs;
      if (Number.isFinite(data.endlessBest)) save.endlessBest = data.endlessBest;
      if (data.daily && typeof data.daily === "object") save.daily = { ...data.daily };
      if (typeof data.mute === "boolean") save.mute = data.mute;
    }
    return regenHearts(save);
  } catch {
    return blank();
  }
}

export function writeSave(save) {
  try {
    localStorage.setItem(KEY, JSON.stringify(save));
  } catch {
    /* private mode / full storage — the session still plays */
  }
  return save;
}

export function regenHearts(save, now = Date.now()) {
  if (save.hearts >= MAX_HEARTS) {
    save.hearts = MAX_HEARTS;
    save.heartTs = now;
    return save;
  }
  if (!Number.isFinite(save.heartTs)) save.heartTs = now;
  const gained = Math.floor((now - save.heartTs) / HEART_MS);
  if (gained > 0) {
    save.hearts = Math.min(MAX_HEARTS, save.hearts + gained);
    save.heartTs = save.hearts >= MAX_HEARTS ? now : save.heartTs + gained * HEART_MS;
  }
  return save;
}

export function loseHeart(save, now = Date.now()) {
  regenHearts(save, now);
  if (save.hearts >= MAX_HEARTS) save.heartTs = now;
  save.hearts = Math.max(0, save.hearts - 1);
  return save;
}

export function gainHeart(save, now = Date.now()) {
  regenHearts(save, now);
  save.hearts = Math.min(MAX_HEARTS, save.hearts + 1);
  if (save.hearts >= MAX_HEARTS) save.heartTs = now;
  return save;
}

export function msUntilHeart(save, now = Date.now()) {
  regenHearts(save, now);
  if (save.hearts >= MAX_HEARTS) return 0;
  const elapsed = now - save.heartTs;
  return Math.max(0, HEART_MS - (elapsed % HEART_MS));
}

export function bestStars(save, stageId) {
  const n = Number(save.stars[stageId] ?? 0);
  return Number.isFinite(n) ? n : 0;
}

export function recordStars(save, stageId, stars) {
  const prev = bestStars(save, stageId);
  if (stars > prev) save.stars[stageId] = stars;
  return save;
}

export function isUnlocked(save, stageId) {
  if (stageId <= 1) return true;
  return bestStars(save, stageId - 1) >= 1;
}

export function firstUncleared(save, count = 20) {
  for (let id = 1; id <= count; id++) {
    if (bestStars(save, id) < 1) return id;
  }
  return count;
}
