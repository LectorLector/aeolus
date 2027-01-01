// 用橫線畫圖：線的粗細就是明暗。線也是弦，游標劃過會彈。
import { asset } from './assets.js';
const PITCH = 5, cache = new Map();
const read = n => cache.get(n) ?? cache.set(n, (async () => {
  const b = await createImageBitmap(new Blob([await asset.bytes('art/' + n + '.webp')], { type: 'image/webp' })), c = document.createElement('canvas'); c.width = b.width >> 1; c.height = b.height >> 1;
  const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(b, 0, 0, c.width, c.height); const d = g.getImageData(0, 0, c.width, c.height).data, a = new Float32Array(c.width * c.height);
  for (let i = 0; i < a.length; i++) a[i] = d[i * 4] / 255; return { w: c.width, h: c.height, a };
})()).get(n);
export class Etch {
  /** slabs：把同一張圖切成幾塊不同的藍 [從哪裡, 到哪裡, 底色, 線色] */
  constructor(canvas, name, { slabs, focus = [.5, .5], zoom = 1 }) { Object.assign(this, { canvas, slabs, focus, zoom }); this.g = canvas.getContext('2d'); this.amp = []; read(name).then(f => { this.f = f; const q = Float32Array.from(f.a).sort(); this.lo = q[q.length * .04 | 0]; this.hi = q[q.length * .97 | 0]; this.dirty = true; this.onready?.(); }); }
  pluck(y0, y1, v = 1) { const a = Math.floor(Math.min(y0, y1) / PITCH), b = Math.floor(Math.max(y0, y1) / PITCH); for (let i = a - 1; i <= b + 1; i++) if (i >= 0) { this.amp[i] = Math.max(this.amp[i] || 0, v); } this.dirty = true; }
  draw(t) {
    const { canvas: c, g, f } = this, W = c.clientWidth, H = c.clientHeight, d = Math.min(devicePixelRatio || 1, 2); if (!W || !f) return;
    if (c.width !== Math.round(W * d) || c.height !== Math.round(H * d)) { c.width = Math.round(W * d); c.height = Math.round(H * d); this.dirty = true; } if (!this.dirty) return;
    this.dirty = false; g.setTransform(d, 0, 0, d, 0, 0);
    const s = Math.max(W / f.w, H / f.h) * this.zoom, ox = Math.min(0, Math.max(W - f.w * s, W / 2 - f.w * s * this.focus[0])), oy = Math.min(0, Math.max(H - f.h * s, H / 2 - f.h * s * this.focus[1])), P = W < 260 ? 4 : PITCH;
    const at = (x, y) => { const u = Math.min(f.w - 2, Math.max(0, (x - ox) / s)), v = Math.min(f.h - 2, Math.max(0, (y - oy) / s)), i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * f.w + i; return (f.a[k] * (1 - a) + f.a[k + 1] * a) * (1 - b) + (f.a[k + f.w] * (1 - a) + f.a[k + f.w + 1] * a) * b; };
    const tone = v => Math.min(1, Math.max(0, (v - this.lo) / (this.hi - this.lo))) ** 1.45; // 明暗拉開，遠看才認得出來
    for (const [a, b, bg, fg] of this.slabs) {
      const x0 = Math.round(a * W) + (a ? 3 : 0), x1 = Math.round(b * W) - (b < 1 ? 3 : 0); g.fillStyle = bg; g.fillRect(x0, 0, x1 - x0, H); g.save(); g.beginPath(); g.rect(x0, 0, x1 - x0, H); g.clip();
      for (let pass = 0; pass < 2; pass++) { g.globalAlpha = pass ? .92 : .4; g.fillStyle = fg; g.beginPath(); // 線底下鋪一層淡的，才不會像刺眼的條紋
        for (let i = 0; i * P < H + P; i++) { const y = (i + .5) * P, e = this.amp[i] || 0, sw = x => e * 3.2 * Math.sin((x - x0) * .045 + i) * Math.sin(t * 46 + i * .7), up = []; g.moveTo(x0 - 2, y);
          for (let x = x0 - 2; x <= x1 + 4; x += 3) { const v = tone(at(x, y)), h = (pass ? v * .46 : Math.min(.5, v * .62)) * P, o = sw(x); up.push([x, h, o]); g.lineTo(x, y + o - h); }
          for (let k = up.length - 1; k >= 0; k--) g.lineTo(up[k][0], y + up[k][2] + up[k][1]); g.closePath(); }
        g.fill(); } g.restore();
    } g.globalAlpha = 1;
    for (let i = 0; i < this.amp.length; i++) if (this.amp[i]) { this.amp[i] *= .9; if (this.amp[i] < .02) this.amp[i] = 0; else this.dirty = true; }
  }
}
