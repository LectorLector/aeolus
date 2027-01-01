// 手部資料的共用工具。座標單位：畫面高度 = 1，x 從 0 到畫面長寬比。
export const TIPS = [4, 8, 12, 16, 20];
export const MCPS = [2, 5, 9, 13, 17];
export const BONES = [[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],[9,13],[13,14],[14,15],[15,16],[13,17],[17,18],[18,19],[19,20],[0,17]];
export const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

// 手掌大小。手指正對鏡頭時「手腕到中指根」會變短，所以和掌寬取大的。
export const palmSize = lm => Math.max(dist(lm[0], lm[9]), dist(lm[5], lm[17]) * 1.2, 0.02);
export const palmCenter = lm => ({ x: (lm[0].x + lm[5].x + lm[9].x + lm[17].x) / 4, y: (lm[0].y + lm[5].y + lm[9].y + lm[17].y) / 4 });

export function fingersUp(lm) {
  const d = (a, b) => Math.hypot(lm[a].x - lm[b].x, lm[a].y - lm[b].y);
  const r = [d(4, 17) > d(3, 17) * 1.12];
  for (const [tip, pip] of [[8, 6], [12, 10], [16, 14], [20, 18]]) r.push(d(tip, 0) > d(pip, 0) * 1.12);
  return r;
}
// 0 = 握拳，1 = 手掌全開
export function openness(lm, size) {
  let s = 0;
  for (const t of [8, 12, 16, 20]) s += dist(lm[t], lm[0]);
  return clamp((s / 4 / size - 1.05) / 0.65);
}
export const pinchGap = h => dist(h.lm[4], h.lm[8]) / h.size;

// One Euro：慢動作時穩，快動作時跟得上。
class Euro {
  constructor() { this.x = null; this.dx = 0; }
  next(x, dt, min, beta) {
    if (this.x === null) return this.x = x;
    const a = fc => 1 / (1 + 1 / (2 * Math.PI * fc * dt));
    this.dx += a(4) * ((x - this.x) / dt - this.dx);
    this.x += a(min + beta * Math.abs(this.dx)) * (x - this.x);
    return this.x;
  }
}

// 把每一格偵測到的手接成連續的手（固定 id、平滑座標、速度）。
export class HandTracker {
  constructor() { this.hands = []; this.n = 0; }
  update(raw, t) { // raw: [{lm:[{x,y,z}], side}]，t 為秒
    const left = raw.map(r => ({ ...r, c: palmCenter(r.lm) }));
    const pairs = [];
    for (const h of this.hands) for (const r of left) {
      const p = { x: h.c.x + h.v.x * Math.min(t - h.t, 0.12), y: h.c.y + h.v.y * Math.min(t - h.t, 0.12) };
      pairs.push([Math.min(dist(p, r.c), dist(h.c, r.c)), h, r]);
    }
    pairs.sort((a, b) => a[0] - b[0]);
    const usedH = new Set(), usedR = new Set();
    for (const [d, h, r] of pairs) {
      if (usedH.has(h) || usedR.has(r) || d > 0.55) continue;
      usedH.add(h); usedR.add(r); this.#feed(h, r, t);
    }
    for (const r of left) if (!usedR.has(r)) {
      const h = { id: ++this.n, born: t, t: t - 1 / 30, c: r.c, v: { x: 0, y: 0 }, speed: 0, size: palmSize(r.lm), f: Array.from({ length: 63 }, () => new Euro()), fresh: true };
      this.#feed(h, r, t); h.v = { x: 0, y: 0 }; h.speed = 0;
      this.hands.push(h);
    }
    // 揮太快會糊掉幾格，保留 0.25 秒再當作離開。
    this.hands = this.hands.filter(h => t - h.t < 0.25);
    for (const h of this.hands) h.seen = h.t === t;
    return this.hands;
  }
  #feed(h, r, t) {
    const dt = clamp(t - h.t, 1 / 240, 0.25);
    h.prev = h.lm ? h.lm.map(p => ({ ...p })) : null;
    h.raw = r.lm; h.dt = dt; h.side = r.side;
    h.lm = r.lm.map((p, i) => ({ x: h.f[i * 3].next(p.x, dt, 2.2, 9), y: h.f[i * 3 + 1].next(p.y, dt, 2.2, 9), z: h.f[i * 3 + 2].next(p.z || 0, dt, 2, 4) }));
    h.size = lerp(h.size, palmSize(h.lm), clamp(dt * 8));
    const c = palmCenter(h.lm), k = clamp(dt * 22);
    h.v = { x: lerp(h.v.x, (c.x - h.c.x) / dt, k), y: lerp(h.v.y, (c.y - h.c.y) / dt, k) };
    h.speed = Math.hypot(h.v.x, h.v.y) / h.size; // 每秒移動幾個手掌
    h.c = c; h.t = t; h.fresh = !h.prev;
  }
}

// 桌面敲擊：指尖往下衝、然後突然停住，就是敲到桌子。
export class TapDetector {
  constructor() { this.s = new Map(); this.sens = 1; this.view = 'front'; }
  update(hands, t) {
    const out = [];
    for (const id of this.s.keys()) if (!hands.some(h => h.id === id)) { // 手離開時把按著的音放掉
      this.s.get(id).f.forEach((f, i) => f.down && out.push({ type: 'up', hand: id, finger: i }));
      this.s.delete(id);
    }
    for (const h of hands) if (h.seen) out.push(...this.#hand(h, t));
    return out;
  }
  #hand(h, t) {
    let st = this.s.get(h.id);
    if (!st) this.s.set(h.id, st = { f: Array.from({ length: 5 }, () => ({ y: 0, last: null, top: 0, baseTop: 0, peak: 0, v: 0, at: -1, down: false, hitY: 0 })), base: 0, lastBase: null, recent: [] });
    const top = this.view === 'top';
    const L = h.raw, read = i => top ? (L[i].z || 0) : L[i].y;
    const out = [], cand = [];
    const b = (read(5) + read(9) + read(13) + read(17)) / 4;
    const db = st.lastBase === null ? 0 : (b - st.lastBase) / h.size;
    st.lastBase = b; st.base += db;
    const vOn = (top ? 2.2 : 1.5) / this.sens, need = (top ? 0.16 : 0.1) / this.sens;
    TIPS.forEach((tip, i) => {
      const f = st.f[i], y = read(tip);
      if (f.last === null) { f.last = y; return; }
      const dy = (y - f.last) / h.size; f.last = y; f.y += dy;
      f.q = [...(f.q || []).filter(k => t - k.t < 0.03), { t: t - h.dt, d: dy, dt: h.dt }]; // 取大約 33 毫秒的平均速度，高幀率才不會被雜訊騙
      const v = f.q.reduce((s, k) => s + k.d, 0) / f.q.reduce((s, k) => s + k.dt, 0);
      if (f.y < f.top) { f.top = f.y; f.baseTop = st.base; }
      if (f.down && f.hitY - f.y > 0.12) { f.down = false; out.push({ type: 'up', hand: h.id, finger: i }); }
      if (v > vOn) f.peak = Math.max(f.peak, v);
      else if (v < f.peak * 0.4 || v < 0.3) {
        const travel = f.y - f.top, peak = f.peak; f.peak = 0;
        if (peak > vOn && travel > need && t - f.at > 0.09) cand.push({ i, f, travel, rel: travel - (st.base - f.baseTop), peak });
        // 手指停著時，起點慢慢跟上，之後輕輕一抬就能再敲
        if (peak) { f.top = f.y; f.baseTop = st.base; }
      }
      if (!f.peak && f.y > f.top) { f.top += (f.y - f.top) * clamp(h.dt * 3); f.baseTop += (st.base - f.baseTop) * clamp(h.dt * 3); }
    });
    if (cand.length) {
      const maxT = Math.max(...cand.map(c => c.travel)), maxR = Math.max(...cand.map(c => c.rel));
      const whole = maxR < maxT * 0.5; // 整隻手一起落下
      const low = Math.max(...TIPS.map(k => read(k)));
      st.recent = st.recent.filter(r => t - r.t < 0.06);
      for (const c of cand) {
        const score = whole ? c.travel : c.rel;
        if (!whole && st.f.some(f => f !== c.f && f.peak && f.y - f.top > c.travel * 1.4)) continue; // 旁邊有手指正落得更深，自己只是被帶動
        if (whole && c.peak < vOn * 1.8) continue; // 整隻手要夠快才算敲，慢慢放下不算
        const keep = whole ? (top || read(TIPS[c.i]) > low - 0.12 * h.size) : c.rel > maxR * 0.6;
        if (!keep || st.recent.some(r => r.score * 0.6 > score)) continue; // 被旁邊手指帶動的不算
        st.recent.push({ t, score });
        c.f.at = t; c.f.down = true; c.f.hitY = c.f.y;
        out.push({ type: 'down', hand: h.id, finger: c.i, vel: clamp(0.3 + (c.peak - vOn) / 12, 0.3, 1), x: h.raw[TIPS[c.i]].x, y: h.raw[TIPS[c.i]].y });
      }
    }
    return out;
  }
}

export function segHit(p, q, a, b) { // 線段 pq 與 ab 的交點，回傳在 ab 上的比例
  const rx = q.x - p.x, ry = q.y - p.y, sx = b.x - a.x, sy = b.y - a.y, d = rx * sy - ry * sx;
  if (Math.abs(d) < 1e-9) return null;
  const t = ((a.x - p.x) * sy - (a.y - p.y) * sx) / d, u = ((a.x - p.x) * ry - (a.y - p.y) * rx) / d;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? u : null;
}

// 用滑鼠假裝一隻手，沒有鏡頭時也能試。
export function mouseHand(x, y, open = true) {
  const s = 0.15, P = [[0,.55],[-.35,.35],[-.6,.1],[-.8,-.1],[-.95,-.3],[-.3,-.35],[-.34,-.75],[-.36,-1],[-.38,-1.2],[0,-.42],[0,-.85],[0,-1.12],[0,-1.35],[.26,-.36],[.3,-.75],[.32,-1],[.34,-1.2],[.5,-.2],[.58,-.5],[.62,-.7],[.66,-.9]];
  return { side: 'Right', lm: P.map(([a, b], i) => ({ x: x + a * s, y: y + (open || i < 5 || (i - 5) % 4 === 0 ? b : -.15) * s, z: 0 })) };
}
