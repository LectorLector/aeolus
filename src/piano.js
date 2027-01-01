import { TapDetector, TIPS, clamp } from './hands.js';
import { noteName } from './audio.js';
import { C, ink, rings, skeleton, text } from './draw.js';
const SCALES = { white: [0, 2, 4, 5, 7, 9, 11], penta: [0, 2, 4, 7, 9], blues: [0, 3, 5, 6, 7, 10], all: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] };
const BLACK = new Set([1, 3, 6, 8, 10]);

export class Piano {
  constructor(sound) { this.s = sound; this.tap = new TapDetector(); this.set = { view: 'front', map: 'place', scale: 'white', oct: 4, width: 2, sens: 1, sustain: true }; this.lit = new Map(); this.held = new Map(); this.ripples = []; this.build(); }
  controls = [
    { k: 'view', label: '鏡頭位置', opts: [['front', '在對面'], ['top', '在正上方']] },
    { k: 'map', label: '彈法', opts: [['place', '手指位置選鍵'], ['ten', '十指各一個音']] },
    { k: 'scale', label: '音階', opts: [['white', 'C 大調白鍵'], ['penta', '五聲音階'], ['blues', '藍調'], ['all', '黑白全鍵']] },
    { k: 'width', label: '鍵盤寬度', opts: [[1, '一個八度'], [2, '兩個八度'], [3, '三個八度']] },
    { k: 'oct', label: '起始音', opts: [[3, 'C3'], [4, 'C4'], [5, 'C5']] },
    { k: 'sens', label: '敲擊靈敏度', range: [0.6, 1.8, 0.1] },
    { k: 'sustain', label: '延音踏板', bool: true },
  ];
  help = ['鏡頭放在桌子對面，讓兩隻手和桌面都入鏡。', '手指抬起來，往桌面敲下去就有聲音，敲得越快越大聲。', '指尖在畫面上的左右位置，就是下面對應的琴鍵。'];
  load() { return this.s.loadPiano(); }
  build() {
    const st = this.set, sc = SCALES[st.scale], base = 12 * (st.oct + 1); this.keys = [];
    for (let o = 0; o < st.width; o++) for (const d of sc) this.keys.push(base + o * 12 + d);
    this.keys.push(base + st.width * 12);
    this.tap.sens = st.sens; this.tap.view = st.view;
  }
  change() { this.build(); }
  keyAt(x, asp) { const m = asp * 0.03; return clamp(Math.floor((x - m) / (asp - 2 * m) * this.keys.length), 0, this.keys.length - 1); }
  tenNote(h, finger, hands, asp) {
    const two = hands.length > 1, leftHand = two ? h.c.x <= Math.min(...hands.map(k => k.c.x)) : h.c.x < asp / 2;
    const i = leftHand ? 4 - finger : 5 + finger, sc = SCALES[this.set.scale];
    return 12 * (this.set.oct + 1) + Math.floor(i / sc.length) * 12 + sc[i % sc.length];
  }
  press(m, vel, x, y, id) {
    this.held.get(id)?.stop(0.08);
    this.held.set(id, this.s.playPiano(m, vel)); this.lit.set(m, { t: performance.now() / 1000, vel, id });
    if (y !== undefined) this.ripples.push({ x, y, vel, t: performance.now() / 1000 });
    (this.rolls ??= []).push({ m, vel, t: performance.now() / 1000 });
  }
  release(id) { if (!this.set.sustain) { this.held.get(id)?.stop(0.1); this.held.delete(id); } }
  hands(hands, t, asp) {
    for (const e of this.tap.update(hands, t)) {
      const id = e.hand + ':' + e.finger;
      if (e.type === 'up') { this.release(id); continue; }
      const h = hands.find(k => k.id === e.hand);
      this.press(this.set.map === 'ten' ? this.tenNote(h, e.finger, hands, asp) : this.keys[this.keyAt(e.x, asp)], e.vel, e.x, e.y, id);
    }
  }
  pointer(type, x, y, asp) {
    if (type === 'up') { this.release('m'); this.mk = null; return; }
    if (type === 'move' && this.mk == null) return;
    const k = this.keyAt(x, asp); if (k === this.mk) return; this.mk = k; this.press(this.keys[k], 0.7, x, y, 'm');
  }
  key(e, down) {
    const i = 'asdfghjkl;\'zxcvbnm,./'.indexOf(e.key.toLowerCase()); if (i < 0 || i >= this.keys.length) return;
    if (!down) return this.release('k' + i); if (!e.repeat) this.press(this.keys[i], 0.7, undefined, undefined, 'k' + i);
  }
  draw(g, W, H, hands, now) {
    const n = this.keys.length, m = W * .03, kw = (W - 2 * m) / n, top = H * .78, kh = H * .22, gap = Math.min(6, kw * .12), X = k => m + this.keys.indexOf(k) * kw;
    this.rolls = (this.rolls || []).filter(r => now - r.t < 2.2);
    for (const r of this.rolls) { // 彈過的音變成一束細線，從琴鍵往上飄
      const i = this.keys.indexOf(r.m); if (i < 0) continue; const a = now - r.t, y1 = top - a * H * .26, len = H * (.05 + r.vel * .16) * Math.min(1, a * 5), c = Math.max(3, Math.round(3 + r.vel * 6));
      g.globalAlpha = clamp(1.25 - a / 1.7); for (let k = 0; k < c; k++) { const x = X(r.m) + kw * (.2 + .6 * k / (c - 1)), w = Math.sin(a * 9 + k) * kw * .03; ink(g, 1.5, C.cream, () => { g.moveTo(x + w, y1); g.lineTo(x - w, Math.min(top, y1 + len)); }, .4); } g.globalAlpha = 1;
    }
    for (const h of hands) for (const tip of TIPS) { const p = h.lm[tip], x = p.x * H, y = p.y * H; if (y < top) ink(g, 1, C.ice, () => { g.moveTo(x, y); g.lineTo(x, top); }, .3); }
    this.keys.forEach((k, i) => {
      const b = BLACK.has(k % 12), l = this.lit.get(k), a = l ? clamp(1 - (now - l.t) / .7) : 0, x = m + i * kw + gap / 2;
      g.globalAlpha = .9; g.fillStyle = b ? C.navy : C.cream; g.fillRect(x, top, kw - gap, kh); g.globalAlpha = 1;
      if (a) { g.globalAlpha = a; g.fillStyle = C.blue; g.fillRect(x, top, kw - gap, kh); g.globalAlpha = 1; if (now - l.t < .35) { g.fillStyle = C.red; g.beginPath(); g.arc(x + (kw - gap) / 2, top + kh * .2, Math.min(7, kw * .14), 0, 7); g.fill(); } }
      if (kw > 22) text(g, noteName(k), x + (kw - gap) / 2, H - Math.min(24, kh * .2), Math.min(20, kw * .36), b || a > .5 ? C.cream : C.navy);
    });
    for (const h of hands) skeleton(g, h, H);
    this.ripples = this.ripples.filter(r => now - r.t < .7);
    for (const r of this.ripples) { const a = (now - r.t) / .7; rings(g, r.x * H, r.y * H, H * (.02 + a * .12 * (.5 + r.vel)), 5, C.cream, 1 - a, .42); }
  }
  stop() { for (const v of this.held.values()) v.stop(0.2); this.held.clear(); }
}
