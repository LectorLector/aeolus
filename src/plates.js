// 鏡頭旁邊的三塊圖版：彈過的音、聲音的形狀、音和音的關係。全部由真正發出來的聲音畫成。
import { C, FONT, TITLE, text } from './draw.js';
import { noteName, midiHz } from './audio.js';
import { clamp } from './hands.js';
const BANDS = 52, ROWS = 20, FIFTH = [0, 7, 2, 9, 4, 11, 6, 1, 8, 3, 10, 5];
export class Plates {
  constructor([a, b, c]) { this.c = [a, b, c]; this.reset(); }
  reset() { this.notes = []; this.rows = []; this.pc = new Float32Array(12); this.tick = 0; this.lo = 52; this.hi = 76; }
  note(m, vel, soft, t) { this.notes.push({ m, vel, soft, t }); if (this.notes.length > 400) this.notes.shift(); if (m < 109) this.pc[m % 12] = Math.min(1, this.pc[m % 12] + (soft ? .25 : .7) * vel); }
  ctx(c) { const d = Math.min(devicePixelRatio || 1, 2), W = c.clientWidth, H = c.clientHeight, w = Math.round(W * d), h = Math.round(H * d); if (!W || !H) return null; if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } const g = c.getContext('2d'); g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, W, H); return [g, W, H]; }
  draw(now, sound, room, log) {
    const a = this.ctx(this.c[0]), b = this.ctx(this.c[1]), c = this.ctx(this.c[2]);
    if (a) log ? this.log(...a, log) : this.roll(...a, now); if (b) this.ridge(...b, now, sound); if (c) this.wheel(...c, now);
    for (let i = 0; i < 12; i++) this.pc[i] *= .988;
  }
  roll(g, W, H, now) { // 由右往左走的譜
    const T = 7, ns = this.notes.filter(n => now - n.t < T + 2), main = ns.filter(n => !n.soft), all = main.length ? main : ns; let lo = 55, hi = 76; for (const n of all) { lo = Math.min(lo, n.m - 2); hi = Math.max(hi, n.m + 2); } this.lo += (lo - this.lo) * .08; this.hi += (hi - this.hi) * .08;
    const pad = 16, y = m => H - pad - (m - this.lo) / (this.hi - this.lo) * (H - 2 * pad), x = t => W - 42 - (now - t) / T * (W - 42);
    g.lineWidth = 1; for (let m = Math.ceil(this.lo); m <= this.hi; m++) { g.globalAlpha = m % 12 ? .16 : .55; g.fillStyle = C.ivory; g.fillRect(0, y(m), W - 42, 1); g.globalAlpha = 1; if (m % 12 === 0) text(g, noteName(m), W - 8, y(m), 14, C.ivory, 'right'); }
    for (const n of ns) { const len = n.soft ? .25 : .35 + n.vel * .8, x0 = x(n.t), x1 = Math.min(W - 42, x(n.t + len)); if (x1 < 0 || n.m < this.lo - 1 || n.m > this.hi + 1) continue; g.fillStyle = n.soft ? C.sage : C.rose; const h = n.soft ? 2 : 3 + n.vel * 4; g.fillRect(x0, y(n.m) - h / 2, Math.max(2, x1 - x0), h); if (now - n.t < .3 && !n.soft) { g.fillStyle = C.red; g.beginPath(); g.arc(x1, y(n.m), 4.5, 0, 7); g.fill(); } }
  }
  ridge(g, W, H, now, s) { // 一層一層往後退的頻譜
    if (now - this.tick > .07) { this.tick = now; const an = s.meter, f = this.fd ??= new Uint8Array(an.frequencyBinCount); an.getByteFrequencyData(f); const hz = s.ctx.sampleRate / an.fftSize, r = new Float32Array(BANDS); for (let i = 0; i < BANDS; i++) { const a = 60 * 2 ** (i / BANDS * 7), b = 60 * 2 ** ((i + 1) / BANDS * 7); let m = 0; for (let k = Math.floor(a / hz); k <= Math.ceil(b / hz) && k < f.length; k++) m = Math.max(m, f[k]); r[i] = (m / 255) ** 2; } this.rows.unshift(r); if (this.rows.length > ROWS) this.rows.pop(); }
    const top = H * .3, k = clamp((now - this.tick) / .07), gap = (H - top - 14) / ROWS, up = H * .3;
    for (let j = ROWS - 1; j >= 0; j--) { const r = this.rows[j], y = H - 14 - (j + k) * gap, inset = (j + k) * W * .006 + 12; g.beginPath(); for (let i = 0; i < BANDS; i++) { const v = r ? r[i] * Math.sin(Math.PI * (i + .5) / BANDS) ** .5 : 0, x = inset + (W - 2 * inset) * i / (BANDS - 1); i ? g.lineTo(x, y - v * up) : g.moveTo(x, y - v * up); } g.fillStyle = C.bottle; g.strokeStyle = j ? (j < 7 ? C.rose : C.sage) : C.ivory; g.lineWidth = j ? 1 : 2; g.globalAlpha = 1; g.fill(); g.globalAlpha = 1 - j / ROWS * .75; g.stroke(); } g.globalAlpha = 1;
  }
  wheel(g, W, H, now) { // 五度圈：相鄰的音最合
    const R = Math.min(W, H) * .5 - 24, cx = W / 2, cy = H / 2, pt = (i, r) => { const a = i / 12 * 6.2832 - 1.5708; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r]; };
    g.strokeStyle = C.ivory; g.lineWidth = 1; for (const r of [1, .82, .64, .46]) { g.globalAlpha = .28; g.beginPath(); g.arc(cx, cy, R * r, 0, 7); g.stroke(); }
    const on = FIFTH.map((p, i) => [i, this.pc[p]]).filter(v => v[1] > .12); for (const [i, a] of on) for (const [j, b] of on) if (i < j) { g.globalAlpha = Math.min(a, b) * .9; for (const o of [-2.5, 0, 2.5]) { const p = pt(i, R * .82), q = pt(j, R * .82); g.beginPath(); g.moveTo(p[0] + o, p[1]); g.quadraticCurveTo(cx + o * 3, cy + o * 3, q[0] - o, q[1]); g.stroke(); } } g.globalAlpha = 1;
    FIFTH.forEach((p, i) => { const e = this.pc[p], q = pt(i, R * .82); g.beginPath(); g.arc(q[0], q[1], 3 + e * R * .13, 0, 7); g.fillStyle = e > .12 ? C.ivory : C.sage; g.fill(); g.strokeStyle = C.ivory; g.stroke(); const l = pt(i, R + 11); text(g, noteName(60 + p).replace(/\d/, ''), l[0], l[1], 14, C.ivory); });
    const n = this.notes.findLast(n => !n.soft); if (n && now - n.t < 2.5) text(g, noteName(n.m), cx, cy, R * .42, C.ivory, 'center', FONT);
  }
  log(g, W, H, l) { const fs = clamp(H / 14.5, 12, 15), n = Math.floor((H - fs * 4.4) / (fs * 1.5)), L = l.log.slice(-n); g.font = fs + 'px ' + FONT; text(g, `手 ${l.hands}`, 14, fs * 1.5, fs * 1.35, C.ivory, 'left', TITLE); text(g, `弦 ${l.strings}`, W * .36, fs * 1.5, fs * 1.35, C.ivory, 'left', TITLE); text(g, `${l.ms} ms`, W - 12, fs * 1.5, fs, C.blush, 'right'); L.forEach((e, i) => { g.globalAlpha = .45 + .55 * (i + 1) / L.length; text(g, e.a, 14, fs * (3.7 + i * 1.5), fs, C.blush, 'left'); text(g, e.b, W * .5, fs * (3.7 + i * 1.5), fs, C.ivory, 'left'); }); g.globalAlpha = 1; }
}
void midiHz;
