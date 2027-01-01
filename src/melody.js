// 空氣特雷門琴的作曲規則（純計算，不碰聲音，方便測試）。
// 高度決定想去哪個音，速度決定多密，規則保證：音在音階裡、重拍在和弦裡、時間在格子上。
const mk = (name, bpm, scale, chords) => ({ name, bpm, scale, chords });
export const MOODS = {
  moon: mk('月光', 72, [0, 2, 4, 7, 9, 11], [[45, [9, 0, 4]], [41, [5, 9, 0]], [48, [0, 4, 7]], [43, [7, 11, 2]]]),
  sun: mk('晴天', 100, [0, 2, 4, 7, 9], [[48, [0, 4, 7]], [43, [7, 11, 2]], [45, [9, 0, 4]], [41, [5, 9, 0]]]),
  rain: mk('雨夜', 80, [0, 2, 4, 7, 9, 11], [[50, [2, 5, 9, 0]], [43, [7, 11, 2, 5]], [48, [0, 4, 7, 11]], [45, [9, 0, 4, 7]]]),
  east: mk('東方', 84, [0, 2, 4, 7, 9], [[48, [0, 4, 7]], [45, [9, 0, 4]], [50, [2, 7, 9]], [43, [7, 2, 9]]]),
};
export const LOW = 55, HIGH = 88; // G3 到 E6
const pc = m => ((m % 12) + 12) % 12;
export const nearest = (m, pcs, ok = () => true, lo = LOW, hi = HIGH) => {
  for (let d = 0; d < 14; d++) for (const s of d ? [d, -d] : [0]) { const k = Math.round(m) + s; if (k >= lo && k <= hi && pcs.includes(pc(k)) && ok(k)) return k; }
  return null;
};
export const STEPS = 16; // 一小節 16 格
export class Melody {
  constructor(mood = 'moon') { this.mood = MOODS[mood]; this.reset(); }
  reset() { this.k = 0; this.lead = null; this.harm = null; this.flip = 1; }
  get chord() { return this.mood.chords[Math.floor(this.k / STEPS) % this.mood.chords.length]; }
  get stepSec() { return 60 / this.mood.bpm / 4; }
  // a / b：{h: 0..1 高度, speed: 每秒幾個手掌, dir: 1 往上 -1 往下, rest: 握拳}；b 是第二隻手
  step(a, b) {
    const k = this.k, [root, tones] = this.chord, out = { k, bar: k % STEPS === 0, root, tones }, strong = k % 4 === 0;
    const grid = s => s > 3.2 ? 1 : s > 0.7 ? 2 : 4;
    if (!a || a.rest) { this.lead = null; }
    else if (this.lead === null || k % grid(a.speed) === 0) {
      const fast = a.speed > 3.2, want = LOW + a.h * (HIGH - LOW), on = this.lead === null || strong || a.speed <= 0.7;
      let m = nearest(want, on ? tones : this.mood.scale);
      if (this.lead !== null) {
        const hold = pc(this.lead), inSet = (on ? tones : this.mood.scale).includes(hold);
        if (!fast && inSet && Math.abs(want - this.lead) < 1.9) m = this.lead;             // 手抖不換音
        if (Math.abs(m - this.lead) > 9) m = nearest(this.lead + Math.sign(m - this.lead) * 7, on ? tones : this.mood.scale); // 大跳拆成兩步
        if (fast && m === this.lead) { const d = a.dir || this.flip; this.flip = -this.flip; m = nearest(this.lead + d * 3, tones, x => x !== this.lead) ?? m; } // 快揮變成琶音
      }
      if (m !== this.lead) out.lead = { m, pluck: a.speed > 0.7 ? Math.min(1, a.speed / 7) : 0, first: this.lead === null };
      this.lead = m;
    }
    if (!b || b.rest) this.harm = null;
    else if (this.harm === null || strong || (b.speed > 3.2 && k % 2 === 0) || (this.lead !== null && Math.abs(this.lead - this.harm) < 3)) {
      const m = nearest(LOW + b.h * (HIGH - LOW), tones, x => this.lead === null || Math.abs(x - this.lead) >= 3);
      if (m !== this.harm) out.harm = { m, pluck: b.speed > 0.7 ? Math.min(1, b.speed / 7) : 0, first: this.harm === null };
      this.harm = m;
    }
    this.k++; return out;
  }
}
