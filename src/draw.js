import { BONES, TIPS } from './hands.js';
// 奶油加六種藍。紅色只有一個用途：正在響的那一小點。
export const C = { cream: '#f3ebdc', ice: '#d0e0e6', sky: '#a6c5dd', steel: '#8ca2ca', blue: '#44659c', deep: '#214b70', navy: '#1a2641', red: '#c4434d' };
export const FONT = '"Air Latin","Air Text","Microsoft JhengHei","PingFang TC","Noto Sans TC",sans-serif';
export const TITLE = '"Air Latin Title","Air Title","Microsoft JhengHei Light","PingFang TC","Noto Sans TC",sans-serif';
// 鏡頭畫面什麼顏色都有，所以每條淺線底下墊一條深色，亮的暗的背景都看得清楚。
export function ink(g, w, color, path, under = .5) {
  g.lineJoin = g.lineCap = 'round'; const a = g.globalAlpha;
  if (under) { g.globalAlpha = a * under; g.strokeStyle = C.navy; g.lineWidth = w + Math.max(2, w * .7); g.beginPath(); path(); g.stroke(); g.globalAlpha = a; }
  g.strokeStyle = color; g.lineWidth = w; g.beginPath(); path(); g.stroke();
}
export function skeleton(g, h, H, line = C.cream, dot = C.ice) {
  const p = h.lm, w = Math.max(1.2, H * .0024);
  ink(g, w, line, () => { for (const [a, b] of BONES) { g.moveTo(p[a].x * H, p[a].y * H); g.lineTo(p[b].x * H, p[b].y * H); } });
  p.forEach((q, i) => { const tip = TIPS.includes(i), r = H * (tip ? .0095 : .0036); g.beginPath(); g.arc(q.x * H, q.y * H, r, 0, 7); g.fillStyle = tip ? dot : line; g.fill(); if (tip) { g.strokeStyle = C.navy; g.lineWidth = w; g.stroke(); } });
}
export function text(g, s, x, y, px, color, align = 'center', font = FONT) { g.font = `${px}px ${font}`; g.textAlign = align; g.textBaseline = 'middle'; g.fillStyle = color; g.fillText(s, x, y); }
export function label(g, s, x, y, px, color = C.cream, font = TITLE) { // 疊在鏡頭上的字
  g.font = `${px}px ${font}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.strokeStyle = 'rgba(26,38,65,.72)'; g.lineWidth = px * .16; g.strokeText(s, x, y); g.fillStyle = color; g.fillText(s, x, y);
}
/** 一束細線：把一條線攤成好幾條平行的，像琴弦的殘影。at(u) 回傳 [x, y, 法線x, 法線y, 攤多開]。 */
export function threads(g, n, color, at, steps = 36, w = 1.2, alpha = .8) {
  for (let k = 0; k < n; k++) { const o = n > 1 ? k / (n - 1) * 2 - 1 : 0; g.globalAlpha = alpha * (1 - Math.abs(o) * .55);
    ink(g, w, color, () => { for (let i = 0; i <= steps; i++) { const [x, y, nx, ny, s] = at(i / steps); i ? g.lineTo(x + nx * s * o, y + ny * s * o) : g.moveTo(x + nx * s * o, y + ny * s * o); } }, .35); }
  g.globalAlpha = 1;
}
export function rings(g, x, y, r, n, color, alpha, squash = 1) { g.globalAlpha = alpha; for (let i = 1; i <= n; i++) ink(g, 1.3, color, () => g.ellipse(x, y, r * i / n, r * i / n * squash, 0, 0, 6.2832), .35); g.globalAlpha = 1; }
