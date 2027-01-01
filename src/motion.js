// 把一隻手的移動變成幾個好懂的量。距離都用「手掌」當單位，站遠站近結果一樣。
import { clamp, lerp, openness } from './hands.js';
const SPAN = 1.1; // 圓度看最近這麼多秒畫過的路
export class Motion {
  constructor() { this.P = []; this.speed = 0; this.round = 0; this.turn = 0; this.c = null; this.r = 0; this.dist = 0; this.down = 0; this.peak = 0; this.beat = 0; this.age = 0; }
  update(h, t, asp) {
    const p = { x: h.c.x, y: h.c.y, t }, q = this.P.at(-1), S = h.size; this.size = S; this.beat = 0; this.id = h.id; this.age = t - h.born;
    if (q) {
      const dt = Math.max(t - q.t, 1 / 120), d = Math.hypot(p.x - q.x, p.y - q.y) / S, v = d / dt; this.speed = lerp(this.speed, v < .25 ? 0 : v, clamp(dt * 11)); // 手抖不算移動
      if (this.speed > .45) this.dist += d;
      const vy = h.v.y / S; // 往下揮再停住：拍點
      if (vy > 2.2) { this.peak = Math.max(this.peak, vy); this.down += Math.max(0, (p.y - q.y) / S); }
      else if (this.peak) { if (vy < this.peak * .35) { if (this.down > .55 && this.age > .25) this.beat = clamp(.35 + this.peak / 22); this.peak = this.down = 0; } }
    }
    this.P.push(p); while (this.P[0].t < t - SPAN) this.P.shift(); this.#circle(S, t);
    this.x = p.x; this.y = p.y; this.h = clamp((.86 - p.y) / .72); this.u = clamp(p.x / asp); this.near = clamp((S - .07) / .2); this.open = openness(h.lm, S); this.rest = this.open < .12; this.dir = Math.abs(h.v.y) > .15 ? -Math.sign(h.v.y) : 0; this.seen = t;
    return this;
  }
  take() { const d = this.dist; this.dist = 0; return d; }
  #circle(S, t) { // 用最小平方法找出這段路最像哪一個圓：中心、半徑、有多圓
    const P = this.P, n = P.length; let round = 0;
    if (n > 7) {
      let mx = 0, my = 0; for (const p of P) { mx += p.x / n; my += p.y / n; } let a = 0, b = 0, c = 0, d = 0, e = 0;
      for (const p of P) { const x = p.x - mx, y = p.y - my, z = x * x + y * y; a += x * x; b += x * y; c += y * y; d += x * z; e += y * z; }
      const D = a * c - b * b; if (D > 1e-10) {
        const cx = (d * c - e * b) / D / 2, cy = (e * a - d * b) / D / 2, r = Math.sqrt(cx * cx + cy * cy + (a + c) / n); let er = 0, sw = 0, l = null;
        for (const p of P) { const x = p.x - mx - cx, y = p.y - my - cy, g = Math.atan2(y, x); er += (Math.hypot(x, y) - r) ** 2 / n; if (l !== null) { let k = g - l; if (k > Math.PI) k -= 6.2832; if (k < -Math.PI) k += 6.2832; sw += k; } l = g; }
        if (r > S * .28 && r < S * 7) { round = clamp(1 - Math.sqrt(er) / r / .32) * clamp((Math.abs(sw) - 1.4) / 2.6); if (round > .15) { const k = this.c && this.round > .1 ? .16 : 1, o = { x: mx + cx, y: my + cy }; this.c = { x: lerp(this.c?.x ?? o.x, o.x, k), y: lerp(this.c?.y ?? o.y, o.y, k) }; this.r = lerp(this.r || r, r, k); this.turn = Math.sign(sw); } }
      }
    }
    if (this.speed < .4) round = 0; this.round = lerp(this.round, round, .14);
  }
}
