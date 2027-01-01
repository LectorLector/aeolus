// 首頁：沙龍的一面牆。四件作品用長繩掛在橫桿上，繩子就是弦，游標像一陣風，吹過去會晃、會響。
import { asset } from './assets.js';
import { C } from './draw.js';
const ART = { water: 'piano', harp: 'harp', theremin: 'hand', play: 'guitar' };
const NOTES = { water: [60, 67], harp: [69, 76], theremin: [64, 71], play: [52, 59] };
const PITCH = 3.5; // 線的間距
function etch(a, d) { // 把畫改成一根根直立的弦：越亮的地方線越粗。只有底色和線兩種顏色
  const c = a.pic, W = c.clientWidth, H = c.clientHeight, key = W + 'x' + H; if (!W || !a.ready || a.key === key) return; a.key = key; c.width = W * d; c.height = H * d;
  const n = Math.round(W / PITCH), h = Math.round(H / 1.5), t = Object.assign(document.createElement('canvas'), { width: n, height: h }), q = t.getContext('2d', { willReadFrequently: true }); q.imageSmoothingQuality = 'high'; q.drawImage(a.img, 0, 0, n, h); const P = q.getImageData(0, 0, n, h).data, g = c.getContext('2d'), w = W / n, sy = H / (h - 1); g.setTransform(d, 0, 0, d, 0, 0);
  const cut = a.k === 'theremin'; if (!cut) { g.fillStyle = C.navy; g.fillRect(0, 0, W, H); } g.fillStyle = cut ? C.cream : C.ice; g.beginPath();
  for (let x = 0; x < n; x++) { const m = (x + .5) * w, v = y => { const k = P[(y * n + x) * 4] / 255; return cut && k < .06 ? 0 : Math.max(cut ? .2 : .09, k * .98) * w / 2; }; g.moveTo(m - v(0), 0); for (let y = 1; y < h; y++) g.lineTo(m - v(y), y * sy); for (let y = h - 1; y >= 0; y--) g.lineTo(m + v(y), y * sy); g.closePath(); }
  g.fill();
}
export function startHome(root, getSound) {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches, cv = root.querySelector('#cords'), g = cv.getContext('2d'); let raf = 0, paused = false, last = null, pt = 0;
  const A = [...root.querySelectorAll('[data-go]')].map((el, i) => { const k = el.dataset.go, img = new Image(), pic = el.querySelector('canvas'); asset.url(`art/${ART[k]}.webp`, 'image/webp').then(u => { img.src = u; }).catch(console.error); img.onload = () => img.decode().catch(() => {}).then(() => { it.ready = true; place(); once(); });
    const it = { el, img, pic, k, i, ang: 0, vel: 0, cords: [{ amp: 0, t: 0 }, { amp: 0, t: 0 }] }; return it; });
  let rail = 0;
  function place() { // 每件作品從橫桿上的釘子垂下來，繞著釘子晃
    const r = root.getBoundingClientRect(), d = Math.min(devicePixelRatio || 1, 2); cv.width = r.width * d; cv.height = r.height * d; g.setTransform(d, 0, 0, d, 0, 0); rail = parseFloat(getComputedStyle(root).getPropertyValue('--rail')) / 100 * r.height;
    for (const a of A) { const o = a.el; a.x = o.offsetLeft + o.offsetWidth / 2; a.top = o.offsetTop; a.w = a.k === 'theremin' ? o.offsetWidth * .2 : o.offsetWidth * .72; a.len = a.top - rail; etch(a, d); o.style.transformOrigin = `50% ${-a.len}px`; }
  }
  // 繩子兩端：釘子，和作品上緣的兩個掛點（跟著作品一起轉）
  const ends = a => [-1, 1].map(s => { const x = s * a.w / 2, y = a.len + 3, c = Math.cos(a.ang), n = Math.sin(a.ang); return [a.x, rail, a.x + x * c - y * n, rail + x * n + y * c]; });
  root.addEventListener('pointermove', e => { const r = root.getBoundingClientRect(), p = [e.clientX - r.left, e.clientY - r.top], now = performance.now(); if (last && now - pt < 120) { const vx = p[0] - last[0];
    for (const a of A) { const near = Math.exp(-(((p[0] - a.x) / (a.el.offsetWidth * .8)) ** 2)); if (!still) a.vel += Math.max(-40, Math.min(40, vx)) * near * .000022 * (e.pointerType === 'touch' ? .5 : 1);
      ends(a).forEach(([x0, y0, x1, y1], j) => { const side = q => (x1 - x0) * (q[1] - y0) - (y1 - y0) * (q[0] - x0), my = (p[1] + last[1]) / 2; if (my > y0 && my < y1 && side(p) * side(last) < 0) { const v = Math.min(1, Math.abs(vx) / 30 + .3); if (!still) { a.cords[j].amp = 9 * v; a.cords[j].t = now; } const s = getSound(); if (s?.ctx.state === 'running' && !paused) s.playString(NOTES[a.k][j], .5 * v, { kind: a.k === 'play' ? 'nylon' : 'harp' }); } }); } }
    last = p; pt = now; });
  root.addEventListener('pointerleave', () => { last = null; });
  function draw(ms) {
    const W = cv.clientWidth, H = cv.clientHeight; g.clearRect(0, 0, W, H); g.fillStyle = C.cream; g.fillRect(0, rail - 2, W, 4);
    for (const a of A) { if (!still) { a.vel += -a.ang * .0011 * (420 / Math.max(160, a.len + a.el.offsetHeight / 2)); a.vel *= .982; a.ang = Math.max(-.045, Math.min(.045, a.ang + a.vel)); if (Math.abs(a.ang) < .0004 && Math.abs(a.vel) < .00004) a.ang = a.vel = 0; } // 沒有人碰就完全靜止 a.el.style.transform = `rotate(${a.ang}rad)`;
      ends(a).forEach(([x0, y0, x1, y1], j) => { const q = a.cords[j], age = (ms - q.t) / 1000, amp = q.amp * Math.exp(-age * 2.2), l = Math.hypot(x1 - x0, y1 - y0) || 1, nx = -(y1 - y0) / l, ny = (x1 - x0) / l, m = amp > .3 ? 5 : 1;
        for (let k = 0; k < m; k++) { const o = m > 1 ? amp * Math.sin(age * 70 + k * 1.1) * 2 : 0; g.globalAlpha = m > 1 ? .45 : .9; g.strokeStyle = C.cream; g.lineWidth = 1.3; g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo((x0 + x1) / 2 + nx * o, (y0 + y1) / 2 + ny * o, x1, y1); g.stroke(); } g.globalAlpha = 1; });
      g.fillStyle = C.cream; g.beginPath(); g.arc(a.x, rail, 5, 0, 7); g.fill(); }
  }
  const loop = ms => { if (paused) return; draw(ms); if (!still) raf = requestAnimationFrame(loop); };
  const once = () => { if (still && !paused) draw(0); };
  new ResizeObserver(() => { if (!paused && root.clientHeight) { place(); once(); } }).observe(root); place(); raf = requestAnimationFrame(loop);
  return { pause(v) { paused = v; cancelAnimationFrame(raf); if (!v) { place(); raf = requestAnimationFrame(loop); } } };
}
