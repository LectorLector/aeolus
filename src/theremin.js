import { clamp, openness } from './hands.js';
import { midiHz, noteName } from './audio.js';
import { C, ink, label, skeleton } from './draw.js';
import { Melody, MOODS, LOW, HIGH } from './melody.js';

class Voice { // 一條會滑音、會顫音的歌聲
  constructor(sound, type) {
    const c = sound.ctx; this.c = c; this.o = []; this.g = c.createGain(); this.g.gain.value = 0; this.f = c.createBiquadFilter(); this.f.type = 'lowpass'; this.f.Q.value = .6; this.f.frequency.value = 1500; this.p = c.createStereoPanner();
    this.vib = c.createOscillator(); this.vg = c.createGain(); this.vib.frequency.value = 5.3; this.vg.gain.value = 0; this.vib.connect(this.vg); this.vib.start();
    for (const [t, d, a] of type === 'lead' ? [['sine', 0, .6], ['triangle', 4, .35], ['sawtooth', -5, .07]] : [['sine', 0, .6], ['triangle', -6, .3]]) { const o = c.createOscillator(), g = c.createGain(); o.type = t; o.detune.value = d; g.gain.value = a; this.vg.connect(o.detune); o.connect(g).connect(this.f); o.start(); this.o.push(o); }
    this.f.connect(this.g).connect(this.p).connect(sound.bus.lead);
  }
  note(m, t, first) { for (const o of this.o) first ? o.frequency.setValueAtTime(midiHz(m), t) : o.frequency.setTargetAtTime(midiHz(m), t, .028); this.vg.gain.cancelScheduledValues(t); this.vg.gain.setTargetAtTime(3, t, .03); this.vg.gain.setTargetAtTime(20, t + .28, .3); this.m = m; }
  shape(gain, bright, pan) { const t = this.c.currentTime; this.g.gain.setTargetAtTime(gain, t, gain ? .06 : .16); this.f.frequency.setTargetAtTime(500 + bright * 4200, t, .08); this.p.pan.setTargetAtTime(pan, t, .1); }
  end() { this.shape(0, 0, 0); setTimeout(() => { for (const o of [...this.o, this.vib]) o.stop(); this.p.disconnect(); }, 1200); }
}

export class Theremin {
  constructor(sound) { this.s = sound; this.set = { mood: 'moon', back: true, tempo: 1 }; this.mel = new Melody('moon'); this.a = this.b = null; this.trail = []; this.notes = []; this.idle = 99; this.next = 0; }
  controls = [
    { k: 'mood', label: '曲風', opts: Object.entries(MOODS).map(([k, m]) => [k, m.name]) },
    { k: 'tempo', label: '速度', range: [0.7, 1.4, 0.05] },
    { k: 'back', label: '背景伴奏', bool: true },
  ];
  help = ['手放進畫面就開始唱，高的地方音高，低的地方音低。', '揮得快，音就密，慢慢移就是長音。靠近鏡頭更大聲、更亮。', '加上第二隻手會自動唱和聲。握拳是休息。'];
  load() { this.v ??= [new Voice(this.s, 'lead'), new Voice(this.s, 'harm')]; this.timer ??= setInterval(() => this.tick(), 25); return Promise.resolve(); }
  change(k) { if (k === 'mood') { this.mel.mood = MOODS[this.set.mood]; } }
  hands(hands, t, asp) {
    const main = hands.find(h => h.id === this.mainId) || hands.reduce((m, h) => !m || h.size > m.size ? h : m, null); this.mainId = main?.id;
    const ctl = h => {
      if (!h) return null;
      const sp = (this.sm ??= {})[h.id] = (this.sm[h.id] ?? 0) + (h.speed - (this.sm[h.id] ?? 0)) * .35;
      const near = clamp((h.size - .07) / .2), open = openness(h.lm, h.size);
      return { h: clamp((.88 - h.c.y) / .74), speed: sp, dir: Math.abs(h.v.y) > .15 ? -Math.sign(h.v.y) : 0, rest: open < .12, near, open, x: h.c.x / asp, y: h.c.y, px: h.c.x };
    };
    this.a = ctl(main); this.b = ctl(hands.find(h => h !== main)); this.shape();
    const now = performance.now() / 1000;
    if (this.a) { this.trail.push({ x: main.c.x, y: main.c.y, t: now, w: this.a.near, s: this.a.speed }); }
  }
  shape() {
    if (!this.v) return;
    [this.a, this.b].forEach((c, i) => { const on = c && !c.rest && (i ? this.mel.harm : this.mel.lead) !== null; this.v[i].shape(on ? (i ? .2 : .3) * (.35 + .5 * c.near + .25 * clamp(c.speed / 6)) * (.6 + .4 * c.open) : 0, on ? clamp(c.near * .7 + c.speed / 14) : 0, on ? (c.x - .5) * .9 : 0); });
  }
  tick() {
    const now = this.s.now; if (this.s.ctx.state !== 'running') return;
    const active = this.a || this.b;
    if (active) { if (this.idle > 2.5) { this.mel.reset(); this.next = now + .01; } this.idle = 0; } else this.idle += .025;
    if (this.idle > 2.5) return;
    if (this.next < now - .3) this.next = now;
    while (this.next < now + .05) { this.emit(this.mel.step(this.a, this.b), this.next); this.next += this.mel.stepSec / this.set.tempo; }
  }
  emit(e, t) {
    const w = performance.now() / 1000;
    for (const [i, n] of [[0, e.lead], [1, e.harm]]) if (n) {
      const c = i ? this.b : this.a; this.v[i].note(n.m, t, n.first); if (!n.pluck) this.s.heard(n.m, .5, false, t); this.shape();
      if (n.pluck) this.s.playBell(n.m, .12 + n.pluck * .4, { t, pan: (c.x - .5) * .8 });
      this.notes.push({ m: n.m, t: w, x: c.px, y: c.y, i, p: n.pluck });
    }
    if (this.set.back) {
      const en = clamp((this.a?.speed || 0) / 6);
      if (e.bar) this.pad(e, t, STEP16 * this.mel.stepSec / this.set.tempo);
      if (e.k % 8 === 0) this.s.playString(e.root - (e.root > 47 ? 12 : 0), e.k % 16 ? .3 : .45, { kind: 'nylon', bus: 'string', t, cut: 700, soft: true });
      if (e.k % 2 === 0) { const q = e.tones[(e.k / 2) % e.tones.length]; this.s.playString(60 + q - (q > 7 ? 12 : 0), .12 + en * .18, { kind: 'harp', bus: 'string', t, pan: e.k % 4 ? .35 : -.35, gain: .1 + en * .16, soft: true }); }
    }
  }
  pad(e, t, len) {
    const c = this.s.ctx, g = c.createGain(), f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900; g.connect(f).connect(this.s.bus.pad);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.09, t + len * .3); g.gain.setTargetAtTime(0, t + len * .85, .35); let last;
    for (const q of e.tones) for (const d of [-7, 7]) { const o = c.createOscillator(); o.type = 'triangle'; o.frequency.value = midiHz(48 + q + (q < 5 ? 12 : 0)); o.detune.value = d; o.connect(g); o.start(t); o.stop(t + len + 2); last = o; }
    last.onended = () => f.disconnect();
  }
  draw(g, W, H, hands, now) {
    const yOf = m => (.88 - (m - LOW) / (HIGH - LOW) * .74) * H, tones = this.mel.chord[1];
    for (let m = LOW; m <= HIGH; m++) { const q = m % 12; if (!this.mel.mood.scale.includes(q) && !tones.includes(q)) continue; const c = tones.includes(q), on = m === this.mel.lead && this.a || m === this.mel.harm && this.b; g.globalAlpha = on ? 1 : c ? .5 : .2; ink(g, on ? 2.6 : 1, C.cream, () => { g.moveTo(0, yOf(m)); g.lineTo(W, yOf(m)); }, .4); g.globalAlpha = 1; if (on) label(g, noteName(m), W * .035 + 10, yOf(m) - H * .035, H * .05); }
    this.trail = this.trail.filter(p => now - p.t < 2); const T = this.trail, n = 9; // 手走過的地方留下一束線：越近越寬，越快越散
    if (T.length > 3) for (let k = 0; k < n; k++) { const o = k / (n - 1) * 2 - 1; g.globalAlpha = .85 - Math.abs(o) * .45; ink(g, 1.4, k % 2 ? C.sky : C.cream, () => { for (let i = 1; i < T.length; i++) { const p = T[i - 1], q = T[i], dx = q.x - p.x, dy = q.y - p.y, l = Math.hypot(dx, dy) || 1, a = (now - q.t) / 2; q.nx ??= (p.nx ?? 0) * .7 - dy / l * .3; q.ny ??= (p.ny ?? -1) * .7 + dx / l * .3; const s = (.012 + .05 * q.w + .006 * Math.min(q.s, 8)) * Math.sin(Math.PI * Math.min(1, (1 - a) * .97 + .03)) ** .6 * (1 + .25 * Math.sin(now * 5 + i * .3 + k)) * o, x = (q.x + q.nx * s) * H, y = (q.y + q.ny * s) * H; i === 1 || q.t - p.t > .25 ? g.moveTo(x, y) : g.lineTo(x, y); } }, .3); } g.globalAlpha = 1;
    this.notes = this.notes.filter(n => now - n.t < 2.6); // 音符往左走，同一聲部連成一條線
    for (const v of [0, 1]) { const N = this.notes.filter(n => n.i === v), X = n => n.x * H - (now - n.t) * W * .16; if (N.length > 1) { g.globalAlpha = .7; ink(g, 1.2, v ? C.sky : C.cream, () => N.forEach((n, i) => i ? g.lineTo(X(n), yOf(n.m)) : g.moveTo(X(n), yOf(n.m))), .4); }
      for (const n of N) { const a = (now - n.t) / 2.6, r = H * (.009 + .012 * n.p); g.globalAlpha = 1 - a; g.fillStyle = v ? C.sky : C.cream; g.strokeStyle = C.navy; g.lineWidth = 1.5; g.beginPath(); g.arc(X(n), yOf(n.m), r, 0, 7); g.fill(); g.stroke(); if (now - n.t < .25) { g.fillStyle = C.red; g.beginPath(); g.arc(X(n), yOf(n.m), r * .55, 0, 7); g.fill(); } } g.globalAlpha = 1; }
    hands.forEach(h => skeleton(g, h, H, h.id === this.mainId ? C.cream : C.sky));
  }
  stop() { clearInterval(this.timer); this.timer = null; this.v?.forEach(v => v.end()); this.v = null; this.a = this.b = null; this.idle = 99; }
}
const STEP16 = 16;
