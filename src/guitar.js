import { clamp, fingersUp } from './hands.js';
import { C, ink, label, skeleton, threads } from './draw.js';
import { noteName } from './audio.js';
const X = null;
export const CHORDS = {
  C: [X,48,52,55,60,64], G: [43,47,50,55,59,67], Am: [X,45,52,57,60,64], F: [41,48,53,57,60,65], Em: [40,47,52,55,59,64], Dm: [X,X,50,57,62,65],
  D: [X,X,50,57,62,66], E: [40,47,52,56,59,64], A: [X,45,52,57,61,64], Bm: [X,47,54,59,62,66], A7: [X,45,52,55,61,64], D7: [X,X,50,57,60,66], E7: [40,47,50,56,59,64],
};
const SETS = { pop: ['C', 'G', 'Am', 'F'], folk: ['G', 'D', 'Em', 'C'], ballad: ['Am', 'F', 'C', 'G', 'Dm', 'Em'], rock: ['E', 'A', 'D', 'Bm', 'G'], blues: ['A7', 'D7', 'E7'] };
const PENTA = []; for (let o = 0; o < 6; o++) for (const d of [0, 3, 5, 7, 10]) PENTA.push(40 + o * 12 + d); // E 小調五聲

export class Guitar {
  constructor(sound) { this.s = sound; this.set = { mode: 'zone', chords: 'pop', tone: 'steel', lefty: false }; this.voice = []; this.amp = [0,0,0,0,0,0]; this.zone = 0; this.y = 0.62; this.x = null; this.role = {}; this.sp = { id: 0 }; this.picks = []; }
  controls = [
    { k: 'mode', label: '按弦方式', opts: [['zone', '手的位置選和弦'], ['count', '伸幾根手指選和弦'], ['solo', '獨奏單音']] },
    { k: 'chords', label: '和弦組', opts: [['pop', '流行 C G Am F'], ['folk', '民謠 G D Em C'], ['ballad', '抒情 Am F C G Dm Em'], ['rock', '搖滾 E A D Bm G'], ['blues', '藍調 A7 D7 E7']] },
    { k: 'tone', label: '音色', opts: [['steel', '民謠吉他'], ['nylon', '古典吉他'], ['electric', '破音電吉他']] },
    { k: 'lefty', label: '左撇子', bool: true },
  ];
  help = ['像抱著吉他一樣，一手在琴頸、一手在琴身，兩隻手都要入鏡。', '按弦的手左右移動，移到哪一格就是哪個和弦。', '另一手上下刷過六條弦，刷得越快越大聲，也可以一條一條慢慢勾。'];
  load() { for (const c of Object.values(CHORDS)) for (const m of c) if (m) for (const k of ["steel", "nylon"]) this.s.string(m, k); return Promise.resolve(); }
  get names() { return SETS[this.set.chords]; }
  get slots() { return this.set.mode === 'solo' ? 8 : this.names.length; }
  change() { this.zone = Math.min(this.zone, this.slots - 1); }
  noteFor(i) { return this.set.mode === 'solo' ? PENTA[i * 2 + this.zone] : CHORDS[this.names[this.zone]][i]; }
  roles(hands, asp) { // 哪隻手按、哪隻手撥
    const sgn = this.set.lefty ? -1 : 1;
    if (hands.length > 1) { const s = [...hands].sort((a, b) => sgn * (a.c.x - b.c.x)); this.role = { [s[0].id]: 'fret', [s.at(-1).id]: 'strum' }; return { fret: s[0], strum: s.at(-1) }; }
    const h = hands[0]; if (!h) return {};
    const r = this.role[h.id] ??= (this.set.lefty ? h.c.x < asp * .5 : h.c.x > asp * .5) ? 'strum' : 'fret';
    return { [r]: h };
  }
  neck(asp) { return this.set.lefty ? [asp * 0.97, asp * 0.5] : [asp * 0.03, asp * 0.5]; } // 琴頭到琴身
  hands(hands, t, asp) {
    const { fret, strum } = this.roles(hands, asp); this.last = { fret, strum };
    if (fret?.seen) this.fret(fret, t, asp);
    if (strum?.seen) this.strum(strum, t, asp);
  }
  fret(h, t, asp) {
    const n = this.slots; let z;
    if (this.set.mode === 'count') {
      const c = clamp(fingersUp(h.lm).filter(Boolean).length, 1, n) - 1;
      if (c !== this.cand) { this.cand = c; this.candT = t; }
      z = t - this.candT > 0.09 ? c : this.zone;
    } else {
      const [a, b] = this.neck(asp), p = (h.c.x - a) / (b - a) * n;
      z = p > this.zone - 0.14 && p < this.zone + 1.14 ? this.zone : clamp(Math.floor(p), 0, n - 1); // 邊界留一點餘裕，才不會在兩格之間跳
    }
    if (z !== this.zone) { this.zone = z; this.flash = t; }
  }
  strum(h, t, asp) {
    const py = (h.lm[4].y + h.lm[8].y + h.lm[12].y) / 3, px = (h.lm[4].x + h.lm[8].x) / 2;
    this.gap = this.gap ? this.gap + (h.size * 0.17 - this.gap) * 0.04 : h.size * 0.17; // 弦距跟著手的大小
    const half = this.gap * 2.5, leash = half + h.size * 0.75;
    if (this.sp.id !== h.id) this.y = clamp(py, 0.25, 0.85);
    else if (py > this.y + leash) this.y += (py - leash - this.y) * 0.25; else if (py < this.y - leash) this.y += (py + leash - this.y) * 0.25;
    this.x = this.x === null ? px : this.x + (px - this.x) * 0.1;
    const was = this.sp; this.sp = { id: h.id, y: py, t, rel: py - this.y };
    if (was.id !== h.id || t - was.t > 0.3) return;
    this.cross(was.rel, this.sp.rel, t - was.t, h.size);
  }
  cross(a, b, dt, size) {
    const v = Math.abs(b - a) / size / Math.max(dt, 0.008); if (v < 0.9) return;
    const hit = []; for (let i = 0; i < 6; i++) { const y = (i - 2.5) * this.gap; if ((a < y) !== (b < y)) hit.push(i); } // 第 0 條是最粗的弦，在最上面
    if (b < a) hit.reverse();
    const gap = clamp(dt * this.gap / Math.max(Math.abs(b - a), 1e-4), 0.004, 0.03);
    hit.forEach((i, k) => this.pluck(i, clamp(0.25 + v / 16, 0.25, 1), k * gap));
  }
  pluck(i, vel, delay = 0) {
    const m = this.noteFor(i); if (m == null) return;
    const t = this.s.now + delay, e = this.set.tone === 'electric';
    this.voice[i]?.stop(0.012, t);
    this.voice[i] = this.s.playString(m, vel * (i < 2 ? .85 : 1), { kind: e ? 'steel' : this.set.tone, bus: e ? 'drive' : 'body', t, pan: (i - 2.5) * .08, gain: e ? .12 + vel * .25 : .15 + vel * .6 });
    this.amp[i] = Math.max(this.amp[i], vel); this.picks.push({ i, m, t: performance.now() / 1000 + delay }); if (this.picks.length > 12) this.picks.shift();
  }
  pointer(type, x, y, asp) {
    const [a, b] = this.neck(asp), p = (x - a) / (b - a); this.gap ||= 0.028;
    if (type === 'down' && p >= 0 && p < 1) { this.zone = clamp(Math.floor(p * this.slots), 0, this.slots - 1); return; }
    const t = performance.now() / 1000, rel = y - this.y;
    if (this.mp && t - this.mp.t < 0.3 && p > 1) this.cross(this.mp.rel, rel, t - this.mp.t, 0.12);
    this.mp = { rel, t };
  }
  key(e, down) { const n = +e.key; if (down && n >= 1 && n <= this.slots) this.zone = n - 1; if (down && !e.repeat && e.key === ' ') { e.preventDefault(); for (let i = 0; i < 6; i++) this.pluck(i, .7, i * .014); } }
  draw(g, W, H, hands, now, asp) {
    const [a, b] = this.neck(asp).map(v => v * H), gap = (this.gap || .028) * H, y = this.y * H, th = gap * 7, l = Math.min(a, b), w = Math.abs(b - a), n = this.slots, lefty = a > b, dir = lefty ? -1 : 1, bx = lefty ? W * .25 : W * .75;
    const e = Math.min(1, this.amp.reduce((s, v) => s + v, 0) / 2.6), bh = Math.max(H * .27, th * 1.15);
    for (let k = 0; k < 7; k++) { // 琴身只畫輪廓，一圈一圈，越響震得越開
      const q = 1 - k * .075 + Math.sin(now * 34 + k * 1.4) * e * .014 * (1 + k * .3); g.globalAlpha = (k ? .62 - k * .06 : 1);
      ink(g, k ? 1.2 : 2.4, k ? C.ice : C.cream, () => { for (let i = 0; i <= 90; i++) { const u = i / 90 * 6.2832, c = Math.cos(u), r = .78 + .22 * c * .9 - .2 * Math.exp(-((c + .1) ** 2) / .05), x = bx + dir * (W * .03 + c * W * .215 * q), yy = y + Math.sin(u) * bh * r * q * 1.12; i ? g.lineTo(x, yy) : g.moveTo(x, yy); } }, .45);
    } g.globalAlpha = 1;
    for (let k = 1; k <= 5; k++) ink(g, 1.2, C.cream, () => g.ellipse(bx - dir * W * .045, y, H * .105 * k / 5 * (1 + e * .05 * Math.sin(now * 40 + k)), H * .105 * k / 5, 0, 0, 6.2832), .4);
    g.globalAlpha = .78; g.fillStyle = C.navy; g.fillRect(l, y - th / 2, w, th); g.globalAlpha = 1;
    for (let i = 0; i < n; i++) {
      const sl = w / n, x = lefty ? a - (i + 1) * sl : a + i * sl, on = i === this.zone, px = clamp(sl * .42, 17, H * .1);
      if (on) { g.fillStyle = C.blue; g.fillRect(x + 3, y - th / 2, sl - 6, th); } else if (i) { g.fillStyle = C.steel; g.fillRect(lefty ? x + sl : x, y - th / 2, 1.5, th); }
      label(g, this.set.mode === 'solo' ? noteName(PENTA[4 + i]).replace(/\d/, '') : this.names[i], x + sl / 2, y - th / 2 - px * .72, px, on ? C.cream : C.sky);
      if (this.set.mode === 'count') label(g, `${i + 1} 指`, x + sl / 2, y + th / 2 + px * .5, px * .5);
    }
    const zx = lefty ? a - (this.zone + 1) * w / n : a + (this.zone + 1) * w / n, x2 = lefty ? W * .03 : W * .97;
    for (let i = 0; i < 6; i++) { // 弦：靜的時候一條線，響的時候攤成一束
      this.amp[i] *= .94; const yy = y + (i - 2.5) * gap, v = this.amp[i], mute = this.noteFor(i) == null; g.globalAlpha = mute ? .35 : 1; ink(g, (6 - i) * .4 + 1, C.cream, () => { g.moveTo(a, yy); g.lineTo(zx, yy); }, .2); g.globalAlpha = 1;
      if (v > .03) threads(g, 7, C.cream, u => [zx + (x2 - zx) * u, yy, 0, 1, Math.sin(Math.PI * u) * gap * .62 * v * (.75 + .25 * Math.cos(now * (50 + i * 7)))], 24, 1.2, .9);
      else { g.globalAlpha = mute ? .35 : 1; ink(g, (6 - i) * .4 + 1, C.cream, () => { g.moveTo(zx, yy); g.lineTo(x2, yy); }, .4); g.globalAlpha = 1; }
    }
    const f = this.last || {}; for (const h of hands) skeleton(g, h, H, h === f.strum ? C.cream : C.sky);
    if (f.strum && hands.includes(f.strum)) { const h = f.strum; ink(g, 2, C.cream, () => g.arc((h.lm[4].x + h.lm[8].x + h.lm[12].x) / 3 * H, this.sp.y * H, H * .02, 0, 6.2832)); }
    const p = this.picks.at(-1); if (p && now - p.t < .25 && now >= p.t) { g.fillStyle = C.red; g.beginPath(); g.arc(x2 - dir * 6, y + (p.i - 2.5) * gap, 6, 0, 7); g.fill(); }
  }
  stop() { this.voice.forEach(v => v?.stop(.1)); }
}
