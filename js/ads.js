/**
 * Ad hook points for a later native shell (Capacitor, not TWA) or a Toss mini app.
 * This web build ships no ad SDK.
 *
 * A host can install handlers before the game boots:
 *
 *   window.WaterPourAds = {
 *     showRewarded: async (placement) => true,   // user earned the reward
 *     showInterstitial: async (placement) => {},
 *   };
 *
 * Placements used by the game:
 *   - "continue"       rewarded, after an overflow
 *   - "between_stages" interstitial, when leaving a cleared stage
 *   - "endless_end"    interstitial, when an endless/daily run ends without a continue
 */

function handler(name) {
  const host = globalThis.WaterPourAds;
  const fn = host && host[name];
  return typeof fn === "function" ? fn : null;
}

export function requestRewardedContinue() {
  const fn = handler("showRewarded");
  if (!fn) return Promise.resolve(false);
  return Promise.resolve()
    .then(() => fn("continue"))
    .then((ok) => Boolean(ok))
    .catch(() => false);
}

export function requestInterstitial(placement) {
  const fn = handler("showInterstitial");
  if (!fn) return Promise.resolve(false);
  return Promise.resolve()
    .then(() => fn(placement))
    .then(() => true)
    .catch(() => false);
}
