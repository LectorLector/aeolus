// 首頁：沙龍的一面牆，四件作品底邊對齊。游標碰到一件就輕輕響兩個音。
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
  let paused = false;
  const A = [...root.querySelectorAll('[data-go]')].map(el => { const k = el.dataset.go, a = { k, img: new Image(), pic: el.querySelector('canvas') };
    asset.url(`art/${ART[k]}.webp`, 'image/webp').then(u => { a.img.src = u; }).catch(console.error); a.img.onload = () => a.img.decode().catch(() => {}).then(() => { a.ready = true; place(); });
    el.addEventListener('pointerenter', e => { const s = getSound(); if (e.pointerType !== 'touch' && !paused && s?.ctx.state === 'running') NOTES[k].forEach((n, i) => s.playString(n, .4, { kind: k === 'play' ? 'nylon' : 'harp', t: s.now + i * .09 })); });
    return a; });
  const place = () => A.forEach(a => etch(a, Math.min(devicePixelRatio || 1, 2)));
  new ResizeObserver(() => { if (!paused) place(); }).observe(root);
  return { pause(v) { paused = v; if (!v) place(); } };
}
