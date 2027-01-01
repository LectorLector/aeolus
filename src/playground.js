// 遊樂場：雙手捏住空氣拉出一條弦，放開它就留在那裡，揮手撥它。
import { clamp, dist, lerp, mid, pinchGap, segHit } from './hands.js';
import { noteName } from './audio.js';
import { C, ink, label, rings, hand, threads } from './draw.js';
const SC = { all: [0,1,2,3,4,5,6,7,8,9,10,11], major: [0,2,4,5,7,9,11], penta: [0,2,4,7,9], minor: [0,3,5,7,10] };
const MIN = 0.1, MAX = 14, GRAB = 0.1;
const pc = v => Math.round(v * 100) + '%', tone = m => [C.cream, C.ice, C.sky][m % 3];

export class Playground {
  constructor(sound) { this.s = sound; this.set = { scale: 'penta', tone: 'steel' }; this.strings = []; this.n = 0; this.h = new Map(); this.draft = null; this.log = []; this.sparks = []; this.wait = {}; }
  controls = () => [
    { k: 'scale', label: '弦的音', opts: [['penta', '五聲音階（最好聽）'], ['major', 'C 大調'], ['minor', 'C 小調五聲'], ['all', '全部半音']] },
    { k: 'tone', label: '音色', opts: [['steel', '鋼弦'], ['harp', '豎琴'], ['bell', '鐘']] },
    { act: 'undo', label: '移除上一條' }, { act: 'clear', label: '全部清除' },
  ];
  help = () => ['兩隻手都捏住拇指和食指，往兩邊拉，會拉出一條弦。越長音越低。', '先放開一隻手，另一隻手還捏著：這時一手拉、一手用食指上下撥，左右手怎麼分都可以，音會跟著滑。', '兩手都捏著的時候，任何一隻手用中指往拇指勾一下也會響。', '全部鬆開，弦就留在空中。捏住任何一端，可以再拉再彈。'];
  load() { return Promise.resolve(); }
  change() { for (const s of this.strings) this.tune(s); }
  action(a) { if (a === 'undo') this.strings.pop(); else { this.strings = []; } this.say(a === 'undo' ? '移除上一條' : '全部清除', `剩 ${this.strings.length} 條`); }
  say(a, b, c = '#cfd3da') { this.log.push({ a, b, c }); if (this.log.length > 9) this.log.shift(); }
  tune(s) { // 長度加倍就低一個八度，和真的弦一樣
    const want = 60 - 12 * Math.log2(Math.max(dist(s.a, s.b), .05) / .8), sc = SC[this.set.scale]; let best = 60, d = 99;
    for (let m = 43; m <= 96; m++) if (sc.includes(m % 12) && Math.abs(m - want) < d) { d = Math.abs(m - want); best = m; }
    s.m = best;
  }
  make(a, b) { const s = { id: ++this.n, a: { ...a }, b: { ...b }, amp: 0, t: 0, at: .5, dir: 1, born: 0 }; this.tune(s); return s; }
  pluck(s, u, speed, dir) {
    const vel = clamp(.2 + speed / 7, .2, 1), pan = clamp((lerp(s.a.x, s.b.x, u) / (this.asp || 1.78) - .5) * 1.4, -1, 1);
    this.set.tone === 'bell' ? this.s.playBell(s.m, vel, { pan }) : (s.v?.stop(.015), s.v = this.s.playString(s.m, vel, { kind: this.set.tone, bus: this.set.tone === 'steel' ? 'body' : 'string', pan }));
    const t = performance.now() / 1000; Object.assign(s, { m0: s.m, amp: vel, t, at: clamp(u, .12, .88), dir });
    const x = lerp(s.a.x, s.b.x, u), y = lerp(s.a.y, s.b.y, u);
    for (let i = 0; i < 6 + vel * 12; i++) { const a = Math.random() * 6.28, v = Math.random() * .5 * vel; this.sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - .1, t, life: .4 + Math.random() * .6 }); }
    this.say(`撥弦 ${speed.toFixed(1)}`, `彈出 ${noteName(s.m)}`, '');
  }
  hands(hands, t, asp) {
    this.asp = asp;
    for (const [id, st] of this.h) if (!hands.some(h => h.id === id)) { this.letGo(id, st); this.h.delete(id); this.say('手離開畫面', '放開', '#ff9d9d'); }
    for (const h of hands) {
      let st = this.h.get(h.id);
      if (!st) { this.h.set(h.id, st = { pinch: false, hold: null, cool: new Map(), free: 0 }); this.say('看到一隻手', '21 個點', '#a8f58a'); }
      if (!h.seen) continue;
      const gap = pinchGap(h), was = st.p; st.p = mid(h.lm[4], h.lm[8]); st.v = was ? lerp(st.v || 0, dist(was, st.p) / h.size / h.dt, .5) : 0;
      st.open = gap > .46 ? (st.open || 0) + 1 : 0;
      if (!st.pinch && gap < .3) { st.pinch = true; st.since = t; this.say(`手指碰到 ${gap.toFixed(2)}`, '捏住', '#8fe3ff'); }
      else if (st.pinch && (gap > .62 || st.open >= 2)) { // 單獨一格的誤判不算放手
        st.pinch = false; if (st.hold) st.free = t; this.letGo(h.id, st); } // 剛放開弦的那一下不算撥；沒抓著弦的手隨時能撥
      if (st.pinch && !st.hold) this.grab(st, t);
      if (st.hold) { const { s, end } = st.hold; s[end] = { ...st.p }; this.tune(s); this.bend(s); if (dist(s.a, s.b) < MIN * .7 && s !== this.draft) { this.strings = this.strings.filter(k => k !== s); for (const k of this.h.values()) if (k.hold?.s === s) k.hold = null; this.say('兩端碰在一起', '弦消失', '#ff9d9d'); } }
    }
    const free = hands.filter(h => { const s = this.h.get(h.id); return s.pinch && !s.hold; });
    // 兩手差不多同時捏住、而且都穩住了，才算要拉新弦；撥弦時手指順便碰到不算
    const calm = free.length === 2 && free.every(h => h.speed < 3.5 && t - this.h.get(h.id).since > .08) && Math.abs(this.h.get(free[0].id).since - this.h.get(free[1].id).since) < .7;
    if (!this.draft && calm && this.strings.length < MAX) {
      const [A, B] = free.map(h => this.h.get(h.id)); this.draft = this.make(A.p, B.p); A.hold = { s: this.draft, end: 'a' }; B.hold = { s: this.draft, end: 'b' }; this.say('兩手都捏住', '拉出一條弦', '#ffe27a');
    }
    for (const h of hands) { const st = this.h.get(h.id); if (h.seen && st.hold && h.prev) this.hook(h, st, t); if (h.seen && !st.hold && h.prev && t - st.free > .22) this.flick(h, st, t); }
  }
  grab(st, t) { // 撥弦時手指常常順便碰在一起，所以捏住要停穩才算抓。另一隻手正在拉的弦，要停更久才抓得走
    if (t - (st.struck ?? -9) < .4) return; let best = GRAB, hold = null; const held = s => [...this.h.values()].some(k => k.hold?.s === s);
    for (const s of this.strings) for (const end of ['a', 'b']) { const d = dist(s[end], st.p), h = held(s); if (d < best && st.v < (h ? .8 : 2.5) && t - st.since >= (h ? .35 : 0) && ![...this.h.values()].some(k => k.hold?.s === s && k.hold.end === end)) { best = d; hold = { s, end }; } }
    if (hold) { st.hold = hold; this.say('捏到弦的一端', `拖著 ${noteName(hold.s.m)}`, '#8fe3ff'); } }
  letGo(id, st) {
    const d = st.hold?.s; st.hold = null; if (!d) return;
    if (d === this.draft) { // 一放手就定住
      this.draft = null; const still = [...this.h.values()].some(k => k.hold?.s === d); // 另一隻手還捏著，就讓它繼續拉
      if (dist(d.a, d.b) >= MIN) { d.born = performance.now() / 1000; this.strings.push(d); this.say(still ? '放開一隻手' : '放開', still ? '可以邊拉邊撥' : `第 ${this.strings.length} 條弦是 ${noteName(d.m)}`); } else { for (const k of this.h.values()) if (k.hold?.s === d) k.hold = null; this.say('太短了', '沒有留下弦'); }
    }
  }
  bend(s) { if (s.v?.bend && performance.now() / 1000 - s.t < 4) s.v.bend(s.m - s.m0); } // 還在響的時候拉動，音跟著滑
  hook(h, st, t) { // 捏著弦的手，用中指勾一下。只看中指相對於食指的動作，整隻手移動不算
    const d = k => ({ x: k[12].x - k[8].x, y: k[12].y - k[8].y }), a = d(h.prev), b = d(h.lm), v = Math.hypot(b.x - a.x, b.y - a.y) / h.size / h.dt, near = dist(h.lm[12], h.lm[4]) / h.size, was = dist(h.prev[12], h.prev[4]) / h.size;
    if (t - st.since < .2) return; if (near < was && v > 1.6) st.trip = (st.trip || 0) + was - near; else if (near > was) { st.trip = 0; } if (st.low !== undefined) { st.low = Math.min(st.low, near); if (near > st.low + .18) st.low = undefined; else return; } // 勾過要先張開才能再勾
    if (st.trip > .22 && t - (st.hooked || 0) > .16) { st.hooked = t; st.trip = 0; st.low = near; const { s, end } = st.hold; this.pluck(s, end === 'a' ? .2 : .8, v * .7, 1); }
  }
  flick(h, st, t) {
    for (const s of this.strings) {
      const ago = t - (st.cool.get(s.id) ?? -1); if (ago < .07) continue;
      let hit = null; const grip = [...this.h.values()].find(k => k.hold?.s === s)?.hold.end, L = dist(s.a, s.b) || 1, far = grip ? Math.max(.06, L * .12) / L : 0, ext = (p, q, e) => e === grip || !grip ? q : { x: q.x + (q.x - p.x) * far, y: q.y + (q.y - p.y) * far }, A = ext(s.b, s.a, 'a'), B = ext(s.a, s.b, 'b'); // 拉著的弦，空的那端放寬一點，撥到端點外面也算
      for (const i of [8, 12, 16, 20, 4]) { const p = h.prev[i], q = h.lm[i], v = dist(p, q) / h.dt; if (v < .85) continue; const u = segHit(p, q, A, B); if (u !== null && (!hit || v > hit.v)) hit = { u, v, d: Math.sign((s.b.x - s.a.x) * (q.y - p.y) - (s.b.y - s.a.y) * (q.x - p.x)) || 1 }; }
      if (hit && ago < .13 && hit.d === st.dir) continue; // 同方向太近是雜訊；來回快撥兩下都算
      if (hit) { st.dir = hit.d; st.cool.set(s.id, t); st.struck = t; this.pluck(s, clamp(hit.u), hit.v, hit.d); }
    }
  }
  pointer(type, x, y) {
    const p = { x, y }, t = performance.now() / 1000;
    if (type === 'down') {
      let b = GRAB; this.md = null; for (const s of this.strings) for (const e of ['a', 'b']) if (dist(s[e], p) < b) { b = dist(s[e], p); this.md = { s, e }; }
      if (!this.md && this.strings.length < MAX) { const s = this.make(p, p); this.md = { s, e: 'b', neu: true }; this.draft = s; }
    } else if (type === 'move') {
      if (this.md) { this.md.s[this.md.e] = p; this.tune(this.md.s); this.bend(this.md.s); }
      else if (this.mp) for (const s of this.strings) { const u = segHit(this.mp, p, s.a, s.b); if (u !== null) this.pluck(s, u, dist(this.mp, p) / Math.max(t - this.mp.t, .008), 1); }
    } else if (this.md) { const { s, neu } = this.md; if (neu) { this.draft = null; if (dist(s.a, s.b) >= MIN) this.strings.push(s); } else if (dist(s.a, s.b) < MIN) this.strings = this.strings.filter(k => k !== s); this.md = null; }
    this.mp = { ...p, t };
  }
  key(e, down) { if (down && e.key === 'Backspace') this.action('undo'); if (down && !e.repeat && e.key === ' ') { e.preventDefault(); const s = this.md?.s || this.strings.at(-1); if (s) this.pluck(s, .3, 3, 1); } }
  read() { const s = [...this.h.values()].find(k => k.hold)?.hold.s || this.draft || this.strings.at(-1), L = s ? dist(s.a, s.b) : 0; return [['長度', s ? noteName(s.m) : '', '捏住的兩端離越遠，音越低；長一倍低八度', L / 1.6, '兩手之間'], ['撥弦', s?.amp ? pc(s.amp) : '', '沒捏著弦的手，任何指尖劃過弦都會響，越快越大聲', s?.amp || 0, '任一手'], ['捏合', s ? '' + this.strings.length + ' 條' : '', '拇指碰到食指是捏住，張開是放手；兩手同時捏會拉出新弦', this.strings.length / MAX, '任一手']]; }
  line(g, s, H, now, draft) {
    const a = s.a, b = s.b, L = dist(a, b) || 1e-6, nx = -(b.y - a.y) / L, ny = (b.x - a.x) / L, age = now - s.t, e = s.amp * Math.exp(-age * 2.2), c = tone(s.m);
    const shape = u => { const bend = u < s.at ? u / s.at : (1 - u) / (1 - s.at); return lerp(Math.sin(Math.PI * u), bend, Math.exp(-age * 9)); }, P = (u, o = 0) => [(lerp(a.x, b.x, u) + nx * o) * H, (lerp(a.y, b.y, u) + ny * o) * H];
    if (e > .02) threads(g, 11, c, u => [...P(u), nx, ny, shape(u) * e * L * .1 * (.72 + .28 * Math.cos(age * 40)) * H], 32, 1.2, .9); // 響的時候攤成一束線
    const sw = e * L * .05 * Math.cos(age * 58) * s.dir; ink(g, Math.max(2.2, H * .0045), c, () => { for (let i = 0; i <= 28; i++) { const [x, y] = P(i / 28, shape(i / 28) * sw); i ? g.lineTo(x, y) : g.moveTo(x, y); } }, .55);
    for (const p of [a, b]) { g.beginPath(); g.arc(p.x * H, p.y * H, H * .0085, 0, 7); g.fillStyle = c; g.fill(); }
    if (age < .9 && s.amp) { const q = P(s.at); rings(g, q[0], q[1], H * (.02 + age * .13 * (.4 + s.amp)), 5, c, (1 - age / .9) * .8); if (age < .25) { g.fillStyle = C.now; g.beginPath(); g.arc(q[0], q[1], H * .008, 0, 7); g.fill(); } }
    const la = draft ? 1 : Math.max(clamp(1 - (now - s.born - .6) / .6), clamp(1.2 - age * 1.4)); if (la > 0) { g.globalAlpha = Math.min(1, la); label(g, noteName(s.m), (a.x + b.x) / 2 * H, ((a.y + b.y) / 2 - .055) * H, H * .06); g.globalAlpha = 1; }
  }
  draw(g, W, H, hands, now) {
    for (const h of hands) { hand(g, h, H, h, now); const st = this.h.get(h.id); if (st?.pinch) rings(g, st.p.x * H, st.p.y * H, H * .03, 3, C.cream, 1); }
    for (const s of this.strings) this.line(g, s, H, now); if (this.draft) this.line(g, this.draft, H, now, true);
    this.sparks = this.sparks.filter(p => now - p.t < p.life);
    for (const p of this.sparks) { const a = now - p.t; g.globalAlpha = 1 - a / p.life; g.fillStyle = C.cream; g.beginPath(); g.arc((p.x + p.vx * a) * H, (p.y + p.vy * a + .35 * a * a) * H, H * .0028, 0, 7); g.fill(); } g.globalAlpha = 1;
  }
  stop() { for (const s of this.strings) s.v?.stop(.2); this.h.clear(); this.draft = null; }
}
