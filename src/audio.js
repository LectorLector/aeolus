// 聲音：鋼琴用真實取樣，弦樂器用撥弦物理模型現場算出來。
import { asset } from './assets.js';
export const midiHz = m => 440 * 2 ** ((m - 69) / 12);
const NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
export const noteName = m => NAMES[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1);

export class Sound {
  constructor() {
    const c = this.ctx = new AudioContext({ latencyHint: 'interactive' });
    this.out = c.createGain(); this.out.gain.value = 0.85;
    const lim = c.createDynamicsCompressor();
    lim.threshold.value = -10; lim.ratio.value = 8; lim.attack.value = 0.003; lim.release.value = 0.2; lim.knee.value = 8;
    this.out.connect(lim).connect(c.destination);
    this.meter = c.createAnalyser(); this.meter.fftSize = 2048; lim.connect(this.meter);
    this.rev = c.createConvolver(); this.rev.buffer = this.#room(2.6);
    const rg = c.createGain(); rg.gain.value = 0.55; this.rev.connect(rg).connect(this.out);
    this.piano = null; this.cache = new Map();
    this.bus = { piano: this.#bus(0.95, 0.16), string: this.#bus(0.9, 0.2), body: this.#body(), drive: this.#drive(), bell: this.#bus(0.5, 0.5), lead: this.#bus(0.4, 0.32), pad: this.#bus(0.5, 0.45) };
  }
  heard(m, vel, soft = false, t = this.now) { this.onnote?.(m, vel, soft, Math.max(0, t - this.now)); } // 圖版靠這個知道彈了什麼
  resume() { return this.ctx.resume(); }
  get now() { return this.ctx.currentTime; }
  volume(v) { this.out.gain.setTargetAtTime(v, this.now, 0.02); }
  #bus(dry, wet) {
    const g = this.ctx.createGain(), d = this.ctx.createGain(), w = this.ctx.createGain();
    d.gain.value = dry; w.gain.value = wet; g.connect(d).connect(this.out); g.connect(w).connect(this.rev); return g;
  }
  #room(sec) {
    const r = this.ctx.sampleRate, n = r * sec | 0, b = this.ctx.createBuffer(2, n, r);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch); let lp = 0;
      for (let i = 0; i < n; i++) { const t = i / n; lp += (Math.random() * 2 - 1 - lp) * (0.65 - 0.5 * t); d[i] = lp * (1 - t) ** 3.2 * Math.min(1, i / (r * 0.006)) * 0.5; }
    }
    return b;
  }
  #eq(type, f, q, gain) { const b = this.ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.gain.value = gain; return b; }
  #chain(target, ...nodes) { for (let i = 0; i < nodes.length - 1; i++) nodes[i].connect(nodes[i + 1]); nodes.at(-1).connect(target); return nodes[0]; }
  #body() { // 木箱共鳴
    return this.#chain(this.#bus(0.95, 0.16), this.ctx.createGain(), this.#eq('peaking', 105, 2.2, 6), this.#eq('peaking', 210, 2.5, 4), this.#eq('peaking', 420, 1.5, -2), this.#eq('highshelf', 5200, 0.7, -5));
  }
  #drive() { // 電吉他：破音加音箱
    const c = this.ctx, pre = c.createGain(), ws = c.createWaveShaper(), post = c.createGain(), curve = new Float32Array(2049);
    for (let i = 0; i < 2049; i++) curve[i] = Math.tanh((i / 1024 - 1) * 2.2);
    ws.curve = curve; ws.oversample = '4x'; pre.gain.value = 3.2; post.gain.value = 0.34;
    return this.#chain(this.#bus(0.9, 0.22), pre, this.#eq('highpass', 90, 0.7, 0), ws, this.#eq('peaking', 900, 1, 4), this.#eq('lowpass', 3600, 0.8, 0), post);
  }
  async loadPiano() {
    if (this.piano) return this.piano;
    return this.piano = Promise.all(Array.from({ length: 21 }, (_, i) => 36 + i * 3).map(async m => {
      const f = ['C', 'Cs', 'D', 'Ds', 'E', 'F', 'Fs', 'G', 'Gs', 'A', 'As', 'B'][m % 12] + (Math.floor(m / 12) - 1);
      return [m, await this.ctx.decodeAudioData(await asset.bytes(`piano-${f}.mp3`))];
    })).then(a => this.pianoBuf = new Map(a));
  }
  #play(buf, bus, { t = this.now, gain = 1, rate = 1, pan = 0, cut = 0 }) {
    const c = this.ctx, s = c.createBufferSource(), g = c.createGain(), p = c.createStereoPanner();
    s.buffer = buf; s.playbackRate.value = rate; g.gain.value = gain; p.pan.value = pan;
    if (cut) { const f = this.#eq('lowpass', cut, 0.5, 0); s.connect(f).connect(g); } else s.connect(g);
    g.connect(p).connect(bus); s.start(Math.max(t, this.now));
    s.onended = () => p.disconnect();
    return { bend: n => s.playbackRate.setTargetAtTime(rate * 2 ** (n / 12), this.now, .035), stop: (tau = 0.06, at = this.now) => { at = Math.max(at, this.now); g.gain.setTargetAtTime(0, at, tau); try { s.stop(at + tau * 8); } catch {} } };
  }
  playPiano(m, vel = 0.7, o = {}) {
    if (!this.pianoBuf) return { stop() {} };
    this.heard(m, vel, o.soft, o.t);
    const root = Math.min(96, Math.max(36, 36 + Math.round((m - 36) / 3) * 3));
    return this.#play(this.pianoBuf.get(root), this.bus.piano, { gain: vel ** 1.5 * 2.2, rate: 2 ** ((m - root) / 12), cut: 1400 + vel * vel * 13000, ...o });
  }
  // Karplus-Strong 撥弦。kind: nylon / steel / harp
  string(m, kind = 'steel') {
    const key = kind + m; if (this.cache.has(key)) return this.cache.get(key);
    const r = this.ctx.sampleRate, buf = this.ctx.createBuffer(1, r * 4 | 0, r);
    buf.getChannelData(0).set(pluckWave(midiHz(m), r, r * 4 | 0, kind)); this.cache.set(key, buf); return buf;
  }
  playString(m, vel = 0.7, { kind = 'steel', bus = 'body', soft, ...o } = {}) {
    this.heard(m, vel, soft, o.t);
    return this.#play(this.string(m, kind), this.bus[bus], { gain: 0.15 + vel * 0.75, cut: 900 + vel * 9000, ...o });
  }
  playBell(m, vel = 0.5, { t = this.now, pan = 0 } = {}) {
    this.heard(m, vel, false, t);
    const c = this.ctx, p = c.createStereoPanner(), f = midiHz(m); p.pan.value = pan; p.connect(this.bus.bell); let last;
    for (const [k, a, d] of [[1, 1, 1.8], [2, .35, .9], [3.01, .18, .5], [5.4, .06, .18]]) {
      if (f * k > 12000) continue;
      const o = c.createOscillator(), g = c.createGain(); o.frequency.value = f * k;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(a * vel * 0.5, t + 0.004); g.gain.setTargetAtTime(0, t + 0.004, d / 4);
      o.connect(g).connect(p); o.start(t); o.stop(t + d * 1.6); last ??= o;
    }
    last.onended = () => p.disconnect();
  }
}

export function pluckWave(f, r, n, kind = 'steel') {
  const P = { nylon: [0.32, 3.2, 0.5], steel: [0.72, 3.8, 0.82], harp: [0.5, 4.2, 0.6] }[kind]; // 亮度、衰減秒數、撥弦點
  const out = new Float32Array(n), S = P[0] > 0.7 ? 0.28 : 0.4; // 迴路低通
  const period = r / f - S, N = Math.max(2, Math.floor(period - 0.3)), frac = period - N, ap = (1 - frac) / (1 + frac);
  const line = new Float32Array(N); let lp = 0, mean = 0, seed = 12345 + Math.round(f);
  const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x3fffffff - 1;
  for (let i = 0; i < N; i++) { lp += (rnd() - lp) * P[0]; line[i] = lp; mean += lp / N; }
  const src = line.map(v => v - mean), pick = Math.max(1, Math.round(N * (P[2] > 0.7 ? 0.13 : 0.22)));
  let pk = 0;
  for (let i = 0; i < N; i++) { line[i] = src[i] - 0.85 * src[(i - pick + N) % N]; pk = Math.max(pk, Math.abs(line[i])); }
  const t60 = P[1] * Math.min(1.25, (220 / f) ** 0.35), g = 10 ** (-3 / (f * t60));
  let j = 0, prev = 0, ax = 0, ay = 0;
  for (let i = 0; i < n; i++) {
    const x = line[j]; out[i] = x / pk * 0.7;
    const y = ((1 - S) * x + S * prev) * g; prev = x;
    const z = ap * y + ax - ap * ay; ax = y; ay = z; line[j] = z; j = (j + 1) % N;
  }
  const fade = Math.min(n, r * 0.3 | 0); for (let i = 0; i < fade; i++) out[n - 1 - i] *= i / fade;
  return out;
}
