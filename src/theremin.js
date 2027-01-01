// 特雷門琴。普通：手的動作交給作曲規則，怎麼揮都是旋律。進階：和真的一樣，右手管音高、左手管音量，中間沒有格子。
import { clamp, lerp } from './hands.js';
import { noteName } from './audio.js';
import { C, ink, label, hand, silk } from './draw.js';
import { Melody, MOODS, LOW, HIGH, nearest } from './melody.js';
import { Room, Voice, MODE, ONE, PALM, palms, pct } from './room.js';
const P0 = 48, P1 = 84, U0 = .3, U1 = .93; // 進階：音高範圍，和它在畫面上的左右位置
export class Theremin extends Room {
  constructor(s) { super(s); this.set.snap = .35; this.mel = new Melody('moon'); this.notes = []; this.trail = []; }
  controls() { return this.pro ? [MODE, super.controls()[1], { k: 'snap', label: '音準輔助', range: [0, 1, .05], show: pct }] : super.controls(); }
  help() { return this.pro
    ? ['右手靠近右邊的天線，音就變高；離開就變低。中間是連續的，沒有格子。', '左手抬高變大聲，放到底就沒有聲音。沒有左手時音量固定。', '右手輕輕抖就是顫音；右手越張開聲音越亮，握拳停住。', '「音準輔助」會把音往最近的音階拉一點，調到 0% 就完全靠自己。', ONE, PALM]
    : ['右手唱旋律，左手唱和聲。兩手都是越高音越高。', '右手揮得越快，旋律的音越密；慢慢移就是長音。', '兩手各自看自己畫得圓不圓：畫圓會連綿、有顫音，直來直往會變成一顆一顆的音。在哪裡畫、順時針或逆時針都可以，圓心由系統找，標成畫面上的＋。', '哪隻手靠近鏡頭，那隻手的聲音就更大聲、更亮。哪隻手握拳，哪隻手就休息。', ONE, PALM]; }
  load() { this.v ??= [new Voice(this.s, 'lead'), new Voice(this.s, 'harm')]; return super.load(); }
  change(k) { if (!k || k === 'mood') this.mel.mood = MOODS[this.set.mood]; if (k === 'mode') this.v?.forEach(v => v.shape(0, 0, 0)); }
  fresh() { this.mel.reset(); }
  get free() { const m = P0 + clamp((this.R.u - U0) / (U1 - U0)) * (P1 - P0), q = nearest(m, this.mood.scale, undefined, P0, P1); return lerp(m, q, this.set.snap * .92); }
  feel(t) {
    const r = this.R; if (this.a) { const c = this.pro ? r : this.a, e = this.trail.at(-1); if (c && (!e || Math.hypot(c.x - e.x, c.y - e.y) > .006)) this.trail.push({ x: c.x, y: c.y, t, w: this.a.near }); if (this.trail.length > 200) this.trail.shift(); }
    if (!this.v || this.s.ctx.state !== 'running') return; if (!this.pro) return this.shape();
    const on = r && !r.rest, m = on ? this.free : null; if (on) { this.v[0].pitch(m, this.s.now, this.v[0].live ? .022 : 0); this.v[0].vibrato(0, this.s.now); const n = Math.round(m); if (n !== this.near || t - (this.nt || 0) > .5) { this.near = n; this.nt = t; this.s.heard(n, .5 * this.vol, false); } }
    this.v[0].live = on; this.v[0].shape(on ? this.vol ** 1.5 * .5 : 0, on ? .25 + r.open * .5 : 0, 0, .04, .09); this.v[1].shape(0, 0, 0);
  }
  shape() {
    [this.a, this.b].forEach((c, i) => { const on = c && !c.rest && (i ? this.mel.harm : this.mel.lead) !== null; this.v[i].shape(on ? (i ? .2 : .3) * (.35 + .5 * c.near + .25 * clamp(c.speed / 6)) * (.6 + .4 * c.open) * (i ? 1 : .55 + .6 * c.round + .3 * clamp(1 - c.speed)) : 0, on ? clamp(c.near * .7 + c.speed / 14) : 0, on ? (c.u - .5) * .9 : 0); if (on) this.v[i].vibrato(4 + 24 * c.round, this.s.now, .2); });
  }
  step(k, t) {
    if (this.pro) return; const w = performance.now() / 1000, e = this.mel.step(this.a, this.b); this.k = e.k;
    for (const [i, n] of [[0, e.lead], [1, e.harm]]) if (n) {
      const c = i ? this.b : this.a, dry = n.pluck * (1 - .75 * c.round); this.v[i].pitch(n.m, t, n.first ? 0 : .02 + .05 * c.round); this.shape(); if (dry < .12) this.s.heard(n.m, .5, false, t);
      if (dry >= .12) { this.s.playBell(n.m, .1 + dry * .4, { t, pan: (c.u - .5) * .8 }); this.s.playString(n.m, dry * .5, { kind: 'harp', bus: 'string', t, gain: .05 + dry * .22, soft: true }); }
      this.notes.push({ m: n.m, t: w, x: c.x, i, p: dry });
    }
  }
  read() { // [名稱, 現在的數字, 說明, 長條, 看哪隻手]
    const m = this.a, r = this.R; if (this.pro) return [['音高', r ? noteName(Math.round(this.free)) + (Math.abs(this.free - Math.round(this.free)) > .12 ? (this.free > Math.round(this.free) ? ' 偏高' : ' 偏低') : '') : '', '離右邊天線越近越高，連續不分格', r?.u, '右手'], ['音量', pct(this.vol), '越高越大聲；沒有左手時固定七成', this.vol, '左手'], ['音色', r ? pct(r.open) : '', '手越張開越亮，握拳停住', r?.open, '右手']];
    const nn = q => { const n = q === m ? this.mel.lead : this.mel.harm; return n ? noteName(n) : '－'; }, n = m ? (m.speed > 3.2 ? '，現在是十六分音符' : m.speed > .7 ? '，現在是八分音符' : '，現在是長音') : '';
    return [['高度', this.both(nn), '越高音越高；右手唱旋律，左手唱和聲', m?.h, '兩手各自'], ['速度', m ? palms(m.speed) : '', '揮得越快，旋律的音越密' + n, m ? m.speed / 9 : 0, '右手'], ['圓度', this.both(q => pct(q.round)), '最近一秒畫的路線越接近圓，越連綿、顫音越深', m?.round, '兩手各自'], ['遠近', this.both(q => pct(q.near)), '離鏡頭越近越大聲、越亮', m?.near, '兩手各自']];
  }
  draw(g, W, H, hands, now) {
    this.trail = this.trail.filter(p => now - p.t < 2); if (this.pro) return this.field(g, W, H, hands, now);
    const yOf = m => (.86 - (m - LOW) / (HIGH - LOW) * .72) * H, tones = this.mel.chord[1];
    for (let m = LOW; m <= HIGH; m++) { const q = m % 12; if (!this.mood.scale.includes(q) && !tones.includes(q)) continue; const c = tones.includes(q), on = m === this.mel.lead && this.a && !this.a.rest || m === this.mel.harm && this.b && !this.b.rest, y = yOf(m); g.globalAlpha = on ? .95 : c ? .34 : .13; ink(g, on ? 1.8 : 1, C.cream, () => { g.moveTo(0, y); g.lineTo(W, y); }, .3); g.globalAlpha = 1; if (on) label(g, noteName(m), W * .035 + 14, y - H * .035, H * .05); }
    silk(g, this.trail, H, now, 2, this.a?.near || 0);
    this.notes = this.notes.filter(n => now - n.t < 2.6);
    for (const v of [0, 1]) { const N = this.notes.filter(n => n.i === v), X = n => n.x * H - (now - n.t) * W * .16; if (N.length > 1) { g.globalAlpha = .6; ink(g, 1.1, v ? C.sky : C.cream, () => N.forEach((n, i) => { if (!i) return g.moveTo(X(n), yOf(n.m)); const p = N[i - 1], mx = (X(p) + X(n)) / 2; g.bezierCurveTo(mx, yOf(p.m), mx, yOf(n.m), X(n), yOf(n.m)); }), .3); }
      for (const n of N) { const a = (now - n.t) / 2.6, r = H * (.006 + .012 * n.p); g.globalAlpha = (1 - a) * .95; ink(g, 1.4, v ? C.sky : C.cream, () => g.arc(X(n), yOf(n.m), r, 0, 7), .3); if (now - n.t < .25) { g.fillStyle = C.now; g.beginPath(); g.arc(X(n), yOf(n.m), r * .6, 0, 7); g.fill(); } } g.globalAlpha = 1; }
    for (const h of hands) hand(g, h, H, this.M.get(h.id), now, true);
  }
  field(g, W, H, hands, now) { // 天線和它的電場：右手就在這些弧線裡移動
    const ax = W * .955, r = this.R, cur = r && !r.rest ? this.free : null, xOf = m => W * (U0 + (m - P0) / (P1 - P0) * (U1 - U0));
    for (let m = P0; m <= P1; m++) { const q = m % 12, s = this.mood.scale.includes(q); if (!s) continue; const d = ax - xOf(m), on = cur !== null && Math.abs(cur - m) < .5; g.globalAlpha = on ? .95 : q ? .22 : .5; ink(g, on ? 2 : 1, C.cream, () => g.ellipse(ax, H * .5, d, H * .62, 0, Math.PI * .68, Math.PI * 1.32), .3); if (!q || on) { g.globalAlpha = on ? 1 : .8; label(g, noteName(m), xOf(m), H * .94, H * (on ? .05 : .032)); } }
    g.globalAlpha = 1; ink(g, 4, C.cream, () => { g.moveTo(ax, H * .06); g.lineTo(ax, H * .9); }, .5);
    const v = this.vol, lx = W * .07; for (let i = 0; i < 24; i++) { g.globalAlpha = i / 24 < v ? .95 : .25; const y = H * (.86 - .72 * i / 23); ink(g, i / 24 < v ? 2 : 1, C.cream, () => { g.moveTo(lx, y); g.lineTo(lx + W * (.012 + .03 * i / 24), y); }, .3); } g.globalAlpha = 1;
    silk(g, this.trail, H, now, 1.4, v); for (const h of hands) hand(g, h, H, this.M.get(h.id), now); if (cur !== null) { g.fillStyle = C.now; g.beginPath(); g.arc(r.x * H, r.y * H, H * .008, 0, 7); g.fill(); }
  }
  stop() { super.stop(); this.v?.forEach(v => v.end()); this.v = null; }
}
