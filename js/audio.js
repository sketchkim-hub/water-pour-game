/** Generated pour audio. No sample files — everything comes from WebAudio. */

function clamp(v, a, b) {
  return Math.max(a, Math.min(b, v));
}

export class PourAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.master = null;
    this.pourGain = null;
    this.filter = null;
    this.tone = null;
    this.toneGain = null;
  }

  unlock() {
    if (!this.ctx) this.build();
    if (this.ctx.state === "suspended") this.ctx.resume();
  }

  build() {
    const ctx = new AudioContext();
    this.ctx = ctx;
    const master = ctx.createGain();
    master.gain.value = this.muted ? 0 : 0.85;
    master.connect(ctx.destination);
    this.master = master;

    const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let brown = 0;
    for (let i = 0; i < data.length; i++) {
      const white = Math.random() * 2 - 1;
      brown = (brown + 0.018 * white) / 1.018;
      data[i] = brown * 3.2;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = 520;
    filter.Q.value = 0.65;
    const pourGain = ctx.createGain();
    pourGain.gain.value = 0;
    noise.connect(filter);
    filter.connect(pourGain);
    pourGain.connect(master);
    noise.start();
    this.filter = filter;
    this.pourGain = pourGain;

    const tone = ctx.createOscillator();
    tone.type = "triangle";
    tone.frequency.value = 220;
    const toneGain = ctx.createGain();
    toneGain.gain.value = 0;
    tone.connect(toneGain);
    toneGain.connect(master);
    tone.start();
    this.tone = tone;
    this.toneGain = toneGain;
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.setValueAtTime(muted ? 0 : 0.85, this.ctx.currentTime);
  }

  /** Pitch climbs with the waterline. Keeps sounding while the stream is still in the air. */
  setPour(active, level) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const on = active && !this.muted;
    const height = clamp(level, 0, 1);
    this.pourGain.gain.setTargetAtTime(on ? 0.28 : 0, now, 0.045);
    this.toneGain.gain.setTargetAtTime(on ? 0.04 + height * 0.03 : 0, now, 0.06);
    this.filter.frequency.setTargetAtTime(380 + height * 1100, now, 0.07);
    this.tone.frequency.setTargetAtTime(196 + height * 620, now, 0.05);
  }

  toneHit(freq, when, dur, type, gain) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, when);
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(gain, when + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    osc.connect(g);
    g.connect(this.master);
    osc.start(when);
    osc.stop(when + dur + 0.02);
  }

  tap() {
    if (!this.ctx) return;
    this.toneHit(640, this.ctx.currentTime, 0.07, "sine", 0.05);
  }

  stopDrip() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.toneHit(880, t, 0.06, "sine", 0.04);
    this.toneHit(520, t + 0.08, 0.07, "sine", 0.03);
  }

  perfect() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      this.toneHit(f, t + i * 0.07, 0.22, "triangle", 0.07);
    });
  }

  great() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.toneHit(523.25, t, 0.16, "triangle", 0.06);
    this.toneHit(659.25, t + 0.09, 0.18, "triangle", 0.06);
  }

  ok() {
    if (!this.ctx) return;
    this.toneHit(440, this.ctx.currentTime, 0.14, "sine", 0.05);
  }

  overflow() {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.4), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 420;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.45, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.master);
    src.start(t);
    this.toneHit(110, t, 0.3, "sine", 0.08);
  }

  nearFull() {
    if (!this.ctx) return;
    this.toneHit(760 + Math.random() * 80, this.ctx.currentTime, 0.05, "sine", 0.03);
  }
}
