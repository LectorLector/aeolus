// 水琴：空氣是一池水，手撥動多少，就濺起多少個音；手停下來，水就靜了。
import { clamp } from './hands.js';
import { noteName } from './audio.js';
import { nearest } from './melody.js';
import { C, ink, label, rings, hand } from './draw.js';
import { Room, MODE, ONE, PALM, UNIT, num, palms, pct } from './room.js';
const LO = 57, HI = 91;
export class Water extends Room {
  constructor(s) { super(s); this.drops = []; this.st = {}; this.struck = null; }
  load() { super.load(); return this.s.loadPiano(); }
  help() { return this.pro
    ? ['右手左右移動選音，畫面上的直線就是每個音的位置。', '右手往下一沉、停住，就敲出那個音；沉得越快越大聲。', '左手越高，整體越大聲；左手放到底就是弱音。沒有左手時音量固定。', ONE, PALM]
    : ['兩隻手都會彈，各彈各的：每滑過大約一個手掌的距離就彈一個音，停下來就安靜。', '手越高音越高。兩手一起時，右手彈高音區，左手彈低音區。', '右手畫圓，每個音後面會多一個回聲。在哪裡畫、順時針或逆時針都可以，圓心由系統找，標成畫面上的＋。', '任何一隻手往下一沉再停住，會敲出整個和弦。哪隻手握拳，哪隻手就休息。', ONE, PALM]; }
  drop(m, vel, mo, big) { this.s.playPiano(m, clamp(vel, .12, 1), { pan: (mo.u - .5) * .7 }); this.drops.push({ x: mo.x, y: mo.y, m, vel, big, t: performance.now() / 1000 }); this.last = m; if (this.drops.length > 60) this.drops.shift(); }
  fresh() { this.st = {}; }
  step() {}
  feel(t, on) {
    if (this.s.ctx && this.s.ctx.state !== 'running') return; const now = performance.now() / 1000;
    if (this.pro) { const r = this.R; if (r?.beat && !r.rest) { const k = this.keyAt(r.u); this.struck = { m: k, t: now }; this.drop(k, r.beat * (.25 + this.vol * .9), r, true); } return; }
    for (const m of on) {
      const st = this.st[m.id] ??= { m: null, t: 0, n: 0 }, low = this.L === m && on.length > 1, lo = low ? 40 : LO, hi = low ? 64 : HI, [root, tones] = this.chord; if (m.rest) { m.take(); continue; }
      if (m.beat && t - (st.b || 0) > .3) { st.b = t; const top = nearest(lo + m.h * (hi - lo), tones, undefined, lo, hi); [root - (root > 47 ? 12 : 0), nearest(top - 9, tones, undefined, 40, hi), nearest(top - 4, tones, x => x !== top, 40, hi), top].forEach((n, i) => n && this.s.playPiano(n, m.beat * (i === 3 ? .95 : .6), { t: this.s.now + i * .014 })); this.drops.push({ x: m.x, y: m.y, m: top, vel: m.beat, big: true, t: now }); st.m = top; st.t = t; m.take(); continue; }
      const need = (low ? 1.7 : 1.05) + m.speed * .05, gap = this.stepSec * (low ? 2 : m.speed > 5 ? .96 : 1.9 - Math.min(.9, m.speed * .18)); if (m.dist < need || t - st.t < gap) continue;
      m.take(); const want = lo + m.h * (hi - lo), strong = st.n % 2 === 0 || st.m === null, set = strong || m.speed > 5 ? tones : this.mood.scale; let n = nearest(want, set, undefined, lo, hi);
      if (st.m !== null) { if (Math.abs(n - st.m) > 12) n = nearest(st.m + Math.sign(n - st.m) * 9, tones, undefined, lo, hi); if (n === st.m) { const d = m.dir || (st.f = -(st.f || 1)); n = nearest(st.m + d * 3, set, x => x !== st.m && (x - st.m) * d > 0, lo, hi) ?? nearest(st.m, tones, x => x !== st.m, lo, hi); } }
      this.drop(n, .22 + m.speed / 16 + m.near * .2, m); if (m.round > .5 && !low) { const q = nearest(n - 4, tones, x => n - x >= 3, 48, hi); if (q) this.s.playPiano(q, .16 + m.speed / 30, { t: this.s.now + this.stepSec * .5, soft: true }); } // 畫圈時多一個回聲
      st.m = n; st.t = t; st.n++;
    }
  }
  get keys() { const a = []; for (let m = 60; m <= 84; m++) if (this.mood.scale.includes(m % 12)) a.push(m); return a; }
  keyAt(u) { const K = this.keys; return K[clamp(Math.floor((u - .2) / .76 * K.length), 0, K.length - 1)]; }
  read() { // [名稱, 現在的數字, 說明, 長條, 看哪隻手]
    const m = this.a, r = this.R; if (this.pro) return [['左右', r ? noteName(this.keyAt(r.u)) : '', '手掌的左右位置決定音高', r?.u, '右手'], ['下沉', r ? palms(Math.max(0, r.peak)) : '', '往下揮再停住才會響，越快越大聲', r ? r.peak / 14 : 0, '右手'], ['音量', pct(this.vol), '越高越大聲；沒有左手時固定七成', this.vol, '左手']];
    return [['速度', this.both(q => num(q.speed), UNIT), '每移動約一個手掌彈一個音，越快越密、越大聲', m ? m.speed / 9 : 0, '兩手各自'], ['高度', this.both(q => this.st[q.id]?.m ? noteName(this.st[q.id].m) : '－'), '越高音越高；右手管高音，左手管低音', m?.h, '兩手各自'], ['圓度', m ? pct(m.round) : '', '最近一秒畫的路線越接近圓，回聲越多', m?.round, '右手'], ['和弦', this.bar, '每小節換一次，和手無關', (this.k % 16) / 16, '自動']];
  }
  draw(g, W, H, hands, now) {
    this.drops = this.drops.filter(d => now - d.t < 2.4);
    if (this.pro) { const K = this.keys, cur = this.R && this.keyAt(this.R.u); K.forEach((m, i) => { const x = W * (.2 + .76 * (i + .5) / K.length), on = m === cur, hit = this.struck?.m === m && now - this.struck.t < .5, v = hit ? (1 - (now - this.struck.t) / .5) : 0; g.globalAlpha = on ? .95 : .28; ink(g, on ? 2 : 1, C.cream, () => { g.moveTo(x, H * .12); g.quadraticCurveTo(x + Math.sin(now * 60) * v * W * .008, H * .5, x, H * .92); }, .3); g.globalAlpha = on ? 1 : .75; label(g, noteName(m), x, H * .07, H * (on ? .05 : .03)); g.globalAlpha = 1; }); }
    else for (let i = 0; i < 15; i++) { // 水面：音落下時起伏
      const y0 = H * (.16 + i * .05); g.globalAlpha = .16 + i * .012; ink(g, 1, C.cream, () => { for (let k = 0; k <= 130; k++) { const x = W * k / 130; let y = y0; for (const d of this.drops) { const a = now - d.t, q = Math.hypot(x / H - d.x, (y0 / H - d.y) * 1.6), w = a * .55; y += Math.exp(-(((q - w) / .07) ** 2)) * Math.sin((q - w) * 70) * H * .03 * d.vel * Math.exp(-a * 1.5); } k ? g.lineTo(x, y) : g.moveTo(x, y); } }, .2); g.globalAlpha = 1; }
    for (const d of this.drops) { const a = (now - d.t) / (d.big ? 1.9 : 1.3); if (a < 1) rings(g, d.x * H, d.y * H, H * (.015 + a * (d.big ? .3 : .13) * (.5 + d.vel)), d.big ? 7 : 4, C.cream, (1 - a) ** 1.5 * .9, .42); if (now - d.t < .22) { g.fillStyle = C.now; g.beginPath(); g.arc(d.x * H, d.y * H, H * .008, 0, 7); g.fill(); } }
    for (const h of hands) hand(g, h, H, this.M.get(h.id), now, !this.pro);
  }
}
void MODE;
