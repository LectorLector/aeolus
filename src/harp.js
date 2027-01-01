// 風弦琴：一整排弦橫在空中，永遠調成好聽的和弦。慢慢經過像風吹，快快揮過就是撥。
import { clamp } from './hands.js';
import { noteName } from './audio.js';
import { C, ink, label, threads, hand } from './draw.js';
import { Room, Voice, ONE, PALM, UNIT, num, palms, pct } from './room.js';
const N = 17;
const CH = [['C', 48, [0, 4, 7]], ['Dm', 50, [2, 5, 9]], ['Em', 52, [4, 7, 11]], ['F', 41, [5, 9, 0]], ['G', 43, [7, 11, 2]], ['Am', 45, [9, 0, 4]]], SEV = { C: 11, Dm: 0, Em: 2, F: 4, G: 5, Am: 7 };
export class Harp extends Room {
  constructor(s) { super(s); this.amp = new Float32Array(N); this.hit = {}; this.zone = 0; this.at = -9; }
  load() { super.load(); this.v ??= new Voice(this.s, 'wind'); for (let m = 41; m < 92; m++) this.s.string(m, 'harp'); return Promise.resolve(); }
  help() { return this.pro
    ? ['左手的高度選和弦，畫面左邊就是六個和弦的位置。左手張開會加上七度音。左手離開時，停在上一個和弦。', '右手左右掃，掃過哪一條弦，那條就響，掃得越快越大聲。右手離鏡頭越近也越大聲。', '右手越高聲音越亮，越低越暗。右手握拳把弦悶住。', ONE, PALM]
    : ['兩隻手都能撥，做法一樣：左右揮過去，掃到的弦就會響。手停著不會出聲。', '慢慢經過是風聲，快快掃過是撥弦。', '哪隻手撥的，就看那隻手的高度：越高聲音越亮。', '和弦自己會走，弦也跟著換音，所以怎麼掃都合。任何一隻手握拳會把弦悶住。', PALM]; }
  fresh() {} step() {}
  get now() { if (!this.pro) return [null, ...this.chord]; const c = CH[this.zone]; return this.L && this.L.open > .75 ? [c[0] + '7', c[1], [...c[2], SEV[c[0]]]] : c; }
  get strings() { const [, root, tones] = this.now, key = root + ':' + tones; if (key !== this.key) { this.key = key; const a = []; for (let m = root - (root > 47 ? 12 : 0); a.length < N; m++) if (tones.includes(m % 12)) a.push(m); this.st = a; } return this.st; }
  X(i) { return .24 * this.pro + (.05 + .9 * (i + .5) / N) * (1 - .22 * this.pro); } // 弦在畫面上的位置（0 到 1）
  feel(t, on) {
    if (this.pro && this.L) { const p = this.L.h * CH.length, z = this.zone; if (p < z - .15 || p > z + 1.15) this.zone = clamp(Math.floor(p), 0, CH.length - 1); }
    const S = this.strings; let wind = 0, wm = null;
    for (const m of this.pro ? [this.R].filter(Boolean) : on) {
      const u = m.u, w = this.hit[m.id]; this.hit[m.id] = { u, t }; if (m.rest) { if (!m.was) this.amp.fill(0); m.was = true; continue; } m.was = false; if (!w || t - w.t > .25) continue;
      const near = S.reduce((b, _, i) => Math.abs(this.X(i) - u) < Math.abs(this.X(b) - u) ? i : b, 0); if (m.speed > .35) { const q = clamp(1 - Math.abs(m.speed - 1.5) / 1.6); if (q > wind) { wind = q; wm = [S[clamp(near, 3, N - 3)], m]; } }
      if (m.speed < 1.1) continue; const hit = S.map((_, i) => i).filter(i => (w.u < this.X(i)) !== (u < this.X(i))); if (u < w.u) hit.reverse();
      const dt = Math.min(t - w.t, .06), vel = clamp(.16 + m.speed / 15); hit.forEach((i, k) => { if (t - (this.lastHit?.[i] || 0) < .09) return; (this.lastHit ??= [])[i] = t; this.pluck(i, this.pro ? vel * (.5 + m.near * .6) : vel, k * dt / hit.length, m); });
    }
    if (this.v && this.s.ctx?.state === 'running') { if (wm) { if (this.v.m !== wm[0]) this.v.pitch(wm[0], this.s.now, this.v.m ? .09 : 0); this.v.vibrato(6, this.s.now); } this.v.shape(wm ? wind * .3 : 0, wm ? wm[1].h * .6 : 0, wm ? (wm[1].u - .5) * .8 : 0, .22, .5); } this.wind = wind;
  }
  pluck(i, vel, d, m) { const n = this.strings[i]; this.s.playString(n, vel, { kind: 'harp', bus: 'string', t: this.s.now + d, pan: (this.X(i) - .5) * 1.1, gain: .1 + vel * .5, cut: 900 + vel * 3500 + m.h * 5500 }); this.amp[i] = Math.max(this.amp[i], vel); this.last = { i, n, t: performance.now() / 1000, y: m.y }; }
  read() { // [名稱, 現在的數字, 說明, 長條, 看哪隻手]
    const m = this.a, r = this.R, last = this.last ? noteName(this.last.n) : ''; if (this.pro) return [['和弦', this.now[0], '手越高，和弦越往上選；張開手加七度', this.L?.h ?? 0, '左手'], ['左右', last, '掃過哪條弦哪條響，左低右高', r?.u, '右手'], ['速度', r ? palms(r.speed) : '', '掃得越快越大聲，離鏡頭近也更大聲', r ? r.speed / 9 : 0, '右手'], ['高度', r ? pct(r.h) : '', '越高聲音越亮，不影響音高', r?.h, '右手']];
    return [['左右', last, '掃過哪條弦哪條響，左低右高', m?.u, '兩手都可'], ['速度', this.both(q => num(q.speed), UNIT), '約 1 以下是風聲，再快是撥弦，越快越大聲', m ? m.speed / 9 : 0, '兩手各自'], ['高度', this.both(q => pct(q.h)), '越高聲音越亮，不影響音高', m?.h, '兩手各自'], ['和弦', this.bar, '每小節換一次，和手無關', (this.k % 16) / 16, '自動']];
  }
  draw(g, W, H, hands, now) {
    const S = this.strings, M = [...this.M.values()].filter(m => m.P.length);
    for (let i = 0; i < N; i++) { // 弦像豎琴，左長右短；手靠近時被風推開
      const x = this.X(i) * W, y0 = H * (.05 + .1 * Math.sin(i / N * 3.1)), y1 = H * (.97 - .3 * (i / N) ** 1.4), v = this.amp[i] *= .955; let push = 0; for (const m of M) { const d = this.X(i) - m.u; push += Math.sign(d || 1) * Math.exp(-((d / .05) ** 2)) * (m.speed < .5 ? 0 : Math.min(1, m.speed / 3)) * W * .006; }
      const sway = push; if (v > .02) threads(g, 7, C.cream, u => [x + sway * Math.sin(Math.PI * u), y0 + (y1 - y0) * u, 1, 0, Math.sin(Math.PI * u) * W * .012 * v * (.7 + .3 * Math.cos(now * (46 + i * 3)))], 20, 1.1, .95);
      else { g.globalAlpha = S[i] % 12 === this.now[1] % 12 ? .9 : .55; ink(g, 1 + (N - i) * .07, C.cream, () => { g.moveTo(x, y0); g.quadraticCurveTo(x + sway * 2, (y0 + y1) / 2, x, y1); }, .3); g.globalAlpha = 1; }
    }
    if (this.last && now - this.last.t < .22) { g.fillStyle = C.now; g.beginPath(); g.arc(this.X(this.last.i) * W, this.last.y * H, H * .009, 0, 7); g.fill(); }
    if (this.pro) CH.forEach((c, i) => { const y = H * (.86 - .72 * (i + .5) / CH.length), on = i === this.zone; g.globalAlpha = on ? 1 : .6; label(g, on ? this.now[0] : c[0], W * .1, y, H * (on ? .085 : .045)); g.globalAlpha = on ? .9 : .3; ink(g, on ? 2 : 1, C.cream, () => { g.moveTo(W * .17, y); g.lineTo(W * .225, y); }, .3); g.globalAlpha = 1; });
    for (const h of hands) hand(g, h, H, this.M.get(h.id), now);
  }
  stop() { super.stop(); this.v?.end(); this.v = null; this.hit = {}; }
}
