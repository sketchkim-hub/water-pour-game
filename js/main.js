import { Game } from "./game.js";

const game = new Game(document.getElementById("frame"));
game.start();

if (!location.search.includes("nosw=1") && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
}

/** Layout hook for the smoke test. Not a gameplay shortcut. */
window.__WATER__ = {
  get screen() {
    return game.screen;
  },
  get phase() {
    return game.phase;
  },
  kettleClient() {
    return game.clientOf(150, 176);
  },
  dialClient() {
    return game.clientOf(195, 778);
  },
};
