import { TIPS } from './hands.js';
// 全站只有一個色相：藍，從淺到深，加上奶油白。now 是正在響的那一點。
export const C = { cream: '#f3ebdc', ice: '#d0e0e6', sky: '#a6c5dd', steel: '#8ca2ca', blue: '#44659c', deep: '#214b70', navy: '#1a2641', now: '#fffdf6' };
export const FONT = '"Aeolus Latin","Aeolus Song","Noto Serif TC","Songti TC",PMingLiU,serif';
export const TITLE = '"Aeolus Title","Aeolus Song","Noto Serif TC","Songti TC",PMingLiU,serif';
// 鏡頭畫面什麼顏色都有，所以每條淺線底下墊一條深色，亮的暗的背景都看得清楚。
export function ink(g, w, color, path, under = .5) {
  g.lineJoin = g.lineCap = 'round'; const a = g.globalAlpha;
  if (under) { g.globalAlpha = a * under; g.strokeStyle = C.navy; g.lineWidth = w + Math.max(2, w * .7); g.beginPath(); path(); g.stroke(); g.globalAlpha = a; }
  g.strokeStyle = color; g.lineWidth = w; g.beginPath(); path(); g.stroke();
}
export function text(g, s, x, y, px, color, align = 'center', font = FONT) { g.font = `${px}px ${font}`; g.textAlign = align; g.textBaseline = 'middle'; g.fillStyle = color; g.fillText(s, x, y); }
export function label(g, s, x, y, px, color = C.cream, font = FONT) { // 疊在鏡頭上的字，用柔的影子襯，不描邊
  g.save(); g.font = `${px}px ${font}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = color; g.shadowColor = 'rgba(26,38,65,.9)'; g.shadowBlur = px * .32; g.fillText(s, x, y); g.fillText(s, x, y); g.restore();
}
/** 一束細線：把一條線攤成好幾條平行的，像琴弦的殘影。at(u) 回傳 [x, y, 法線x, 法線y, 攤多開]。 */
export function threads(g, n, color, at, steps = 36, w = 1.2, alpha = .8) {
  for (let k = 0; k < n; k++) { const o = n > 1 ? k / (n - 1) * 2 - 1 : 0; g.globalAlpha = alpha * (1 - Math.abs(o) * .55);
    ink(g, w, color, () => { for (let i = 0; i <= steps; i++) { const [x, y, nx, ny, s] = at(i / steps); i ? g.lineTo(x + nx * s * o, y + ny * s * o) : g.moveTo(x + nx * s * o, y + ny * s * o); } }, .35); }
  g.globalAlpha = 1;
}
export function rings(g, x, y, r, n, color, alpha, squash = 1) { g.globalAlpha = alpha; for (let i = 1; i <= n; i++) ink(g, 1.3, color, () => g.ellipse(x, y, r * i / n, r * i / n * squash, 0, 0, 6.2832), .35); g.globalAlpha = 1; }
// 手：沒有火柴人和圓點。每根手指是一條平滑的線，掌心是幾圈細紋，指尖拖著漸細的絲。
const FING = [[0, 1, 2, 3, 4], [0, 5, 6, 7, 8], [0, 9, 10, 11, 12], [0, 13, 14, 15, 16], [0, 17, 18, 19, 20]], tails = new WeakMap();
const curve = (g, P) => { g.moveTo(P[0].x, P[0].y); for (let i = 0; i < P.length - 1; i++) { const a = P[i - 1] || P[i], b = P[i], c = P[i + 1], d = P[i + 2] || c; g.bezierCurveTo(b.x + (c.x - a.x) / 6, b.y + (c.y - a.y) / 6, c.x - (d.x - b.x) / 6, c.y - (d.y - b.y) / 6, c.x, c.y); } };
export function hand(g, h, H, m, now, circle = false) {
  const A = h.show ??= h.lm.map(q => ({ x: q.x, y: q.y })), p = h.lm.map((q, i) => { const o = A[i], d = Math.hypot(q.x - o.x, q.y - o.y) / h.size, k = d < .035 ? 0 : Math.min(.85, d * 2.2); o.x += (q.x - o.x) * k; o.y += (q.y - o.y) * k; return { x: o.x * H, y: o.y * H }; }), S = (h.showS = h.showS && Math.abs(h.showS - h.size) < h.size * .04 ? h.showS : h.size) * H, T = tails.get(h) || tails.set(h, TIPS.map(() => [])).get(h), v = Math.min(1, (m?.speed || 0) / 6);
  TIPS.forEach((t, i) => { const q = T[i]; if (!q.length || now - q.at(-1).t > .012 && Math.hypot(p[t].x - q.at(-1).x, p[t].y - q.at(-1).y) > .5) q.push({ ...p[t], t: now }); while (q.length && now - q[0].t > .55) q.shift();
    for (let k = 1; k < q.length; k++) { const a = 1 - (now - q[k].t) / .55; g.globalAlpha = a * a * .85; g.strokeStyle = C.cream; g.lineWidth = .4 + a * a * S * .035; g.lineCap = 'round'; g.beginPath(); const u = q[k - 1], z = q[k], y = q[k - 2]; g.moveTo(y ? (y.x + u.x) / 2 : u.x, y ? (y.y + u.y) / 2 : u.y); g.quadraticCurveTo(u.x, u.y, (u.x + z.x) / 2, (u.y + z.y) / 2); if (k === q.length - 1) g.lineTo(z.x, z.y); g.stroke(); } });
  g.save(); g.lineCap = g.lineJoin = 'round'; const w = Math.max(.9, S * .009);
  for (const f of FING) { const P = f.map(i => p[i]), n = P.map((q, i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(4, i + 1)], l = Math.hypot(b.x - a.x, b.y - a.y) || 1; return [-(b.y - a.y) / l, (b.x - a.x) / l]; });
    g.globalAlpha = .2; g.strokeStyle = C.navy; g.lineWidth = S * .14; g.beginPath(); curve(g, P.slice(1)); g.stroke(); // 淡淡的影子，讓細線在亮的地方也看得到
    for (const o of [-1, 0, 1]) { const wide = [.02, .075, .06, .05, .012]; g.globalAlpha = o ? .55 : .95; g.strokeStyle = C.cream; g.lineWidth = o ? w * .75 : w * 1.25; g.beginPath(); curve(g, P.map((q, i) => ({ x: q.x + n[i][0] * S * wide[i] * o, y: q.y + n[i][1] * S * wide[i] * o }))); g.stroke(); } }
  const c = { x: (p[0].x + p[5].x + p[9].x + p[17].x) / 4, y: (p[0].y + p[5].y + p[9].y + p[17].y) / 4 }; for (let i = 1; i <= 4; i++) { g.globalAlpha = .5 - i * .08; g.lineWidth = w * .7; g.beginPath(); const r = S * .085 * i * (1 + v * .3); g.arc(c.x, c.y, r, 0, 7); g.stroke(); }
  if (circle && m?.c && m.round > .12) { // 圓度：把系統看到的圓畫出來，圓心也標出來
    const x = m.c.x * H, y = m.c.y * H, r = m.r * H, a = Math.atan2(c.y - y, c.x - x); for (let i = 0; i < 5; i++) { g.globalAlpha = m.round * (.8 - i * .13); g.lineWidth = i ? w * .7 : w * 1.3; g.beginPath(); g.arc(x, y, r * (1 - i * .035), a, a - m.turn * 6.2832 * m.round, m.turn > 0); g.stroke(); }
    g.globalAlpha = m.round; g.lineWidth = w; g.beginPath(); g.moveTo(x - S * .07, y); g.lineTo(x + S * .07, y); g.moveTo(x, y - S * .07); g.lineTo(x, y + S * .07); g.stroke(); g.globalAlpha = m.round * .45; g.beginPath(); g.moveTo(x, y); g.lineTo(c.x, c.y); g.stroke(); }
  g.restore(); g.globalAlpha = 1;
}
/** 手走過的路：一束會散開的絲 */
export function silk(g, T, H, now, life, near) {
  if (T.length < 4) return; const n = 11; g.lineCap = 'round'; for (let k = 0; k < n; k++) { const o = k / (n - 1) * 2 - 1; g.strokeStyle = k % 3 ? C.cream : C.sky; g.lineWidth = 1; g.globalAlpha = .62 - Math.abs(o) * .34; g.beginPath(); let nx = 0, ny = -1, lx, ly;
    for (let i = 1; i < T.length; i++) { const p = T[i - 1], q = T[i], dx = q.x - p.x, dy = q.y - p.y, l = Math.hypot(dx, dy); if (l > 1e-4) { nx = nx * .8 - dy / l * .2; ny = ny * .8 + dx / l * .2; } const a = (now - q.t) / life, s = (.012 + .05 * near) * Math.sin(Math.PI * Math.min(1, Math.max(0, 1 - a))) ** .7 * (1 + a) * o * (1 + .3 * Math.sin(q.t * 3 + k)), X = (q.x + nx * s) * H, Y = (q.y + ny * s) * H; if (i === 1 || q.t - p.t > .25) g.moveTo(X, Y); else g.quadraticCurveTo(lx, ly, (lx + X) / 2, (ly + Y) / 2); lx = X; ly = Y; } g.stroke(); } g.globalAlpha = 1;
}
