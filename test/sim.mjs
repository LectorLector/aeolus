import { HandTracker, mouseHand, palmCenter } from '../src/hands.js';
import { Melody, MOODS } from '../src/melody.js';
import { Water } from '../src/water.js';
import { Harp } from '../src/harp.js';
import { Motion } from '../src/motion.js';
import { Playground } from '../src/playground.js';
let bad = 0; const ok = (n, c, x = '') => { console.log(c ? '過' : '失敗', n, x); if (!c) bad++; };
let sd = 7; const R = () => (sd = sd * 16807 % 2147483647) / 2147483647, N = a => (R() + R() + R() - 1.5) * a;
const jit = (h, a = .002) => ({ ...h, lm: h.lm.map(p => ({ x: p.x + N(a), y: p.y + N(a), z: p.z })) });
// 特雷門琴：亂揮
for (const k of Object.keys(MOODS)) {
  const M = new Melody(k), ms = []; let h = .5, v = 0, n = 0, wrong = 0, strongBad = 0, leap = 0, prev = null, harmBad = 0, seen = new Set();
  for (let i = 0; i < 20000; i++) { v = v * .8 + N(.5); h = Math.min(1, Math.max(0, h + v * .3)); if (R() < .02) h = R(); const e = M.step({ h, speed: R() * 10, dir: Math.sign(v), rest: R() < .03 }, R() < .5 ? { h: R(), speed: R() * 8, dir: 1, rest: false } : null), c = MOODS[k];
    if (e.lead) { n++; const p = e.lead.m % 12; seen.add(e.lead.m); if (!c.scale.includes(p) && !e.tones.includes(p)) wrong++; if (e.k % 4 === 0 && !e.tones.includes(p)) strongBad++; if (prev && !e.lead.first && Math.abs(e.lead.m - prev) > 9) leap++; prev = e.lead.m; }
    if (M.lead !== null && M.harm !== null && Math.abs(M.lead - M.harm) < 3) harmBad++; }
  ok(`特雷門琴 ${c_(k)} 亂揮兩萬格`, !wrong && !strongBad && !leap && !harmBad, `音 ${n}、用到 ${seen.size} 個音高、音階外 ${wrong}、重拍不合和弦 ${strongBad}、過大跳進 ${leap}、和聲太擠 ${harmBad}`);
} function c_(k) { return MOODS[k].name; }
{ const M = new Melody('sun'), a = []; for (let i = 0; i < 64; i++) { M.step({ h: i / 64, speed: 2, dir: 1 }, null); a.push(M.lead); } ok('特雷門琴 手往上音就往上', a[63] - a[0] > 20 && a.every((m, i) => !i || m >= a[i - 1] - 3), a.filter((m, i) => m !== a[i - 1]).join(' ')); }
// 水琴與風弦琴：用模擬的手跑，檢查誤觸、和聲、跟手
const fake = () => ({ n: [], now: 0, ctx: null, string() {}, playString(m, v, o) { if (!o?.soft) this.n.push(m); return { stop() {} }; }, playPiano(m, v, o) { if (!o?.soft) this.n.push(m); return { stop() {} }; }, playBell() {}, heard() {} });
const play = (K, mode, T, f, noise = .002, set = {}) => { const S = fake(), I = new K(S); Object.assign(I.set, { mode }, set); const tr = new HandTracker(); let c = 0; const log = []; for (let t = 0; t < T; t += 1 / 30) { const k0 = S.n.length; I.hands(tr.update(f(t).map(h => jit(h, noise)), t + 1), t + 1, 1.78); for (const m of S.n.slice(k0)) log.push({ m, t, chord: I.chord[1], scale: I.mood.scale }); c += 1 / 30; while (c > I.stepSec) { c -= I.stepSec; I.k++; } } return { I, log }; };
for (const [name, K] of [['水琴', Water], ['風弦琴', Harp]]) for (const mode of ['easy', 'pro']) {
  const still = play(K, mode, 10, t => [mouseHand(.9 + .01 * Math.sin(t), .5 + .01 * Math.cos(t * 1.3)), mouseHand(.4, .5)], .004).log.length; ok(`${name} ${mode} 手停著十秒不出聲`, still === 0, still);
  const w = play(K, mode, 12, t => [mouseHand(1 + .5 * Math.sin(t * 5.1) * Math.sin(t * 1.7), .5 + .28 * Math.sin(t * 6.7 + 1)), mouseHand(.4, .5)]); ok(`${name} ${mode} 亂揮有聲音`, w.log.length >= 10, w.log.length + ' 個音');
  if (mode === 'easy') { const bad = w.log.filter(e => !e.scale.includes(e.m % 12) && !e.chord.includes(e.m % 12)); ok(`${name} 亂揮沒有音階外的音`, !bad.length, bad.length); } }
{ const slow = play(Water, 'easy', 8, t => [mouseHand(.9 + .3 * Math.sin(t), .5)]).log.length, fast = play(Water, 'easy', 8, t => [mouseHand(.9 + .3 * Math.sin(t * 5), .5)]).log.length; ok('水琴 揮得快音比較密', fast > slow * 1.5 && slow > 0, `${slow} 對 ${fast}`); }
{ const G = play(Water, 'pro', 3, t => [mouseHand(1.2, .4 + (t % 1 < .18 ? (t % 1) / .18 * .25 : t % 1 < .5 ? .25 : .25 * (1 - (t % 1 - .5) / .5))), mouseHand(.4, .3)]); ok('水琴 進階 下沉三次響三次', G.log.length === 3 && new Set(G.log.map(e => e.m)).size === 1, G.log.map(e => e.m).join()); }
{ const a = play(Harp, 'pro', .7, t => [mouseHand(.6 + Math.max(0, t - .3) * 2.6, .5), mouseHand(.25, .4)]).log.map(e => e.m); ok('風弦琴 進階 左到右一路往高', a.length > 8 && a.every((m, i) => !i || m > a[i - 1]), a.join(' ')); }
{ const r = (f, T = 3) => { const tr = new HandTracker(), m = new Motion(); for (let t = 0; t < T; t += 1 / 30) { const h = tr.update([jit(f(t))], t + 1)[0]; m.update(h, t + 1, 1.78); } return m; }, c = r(t => mouseHand(.9 + .2 * Math.cos(t * 6), .5 + .2 * Math.sin(t * 6))), l = r(t => mouseHand(.9 + .3 * Math.sin(t * 6), .5)), s = r(() => mouseHand(.9, .5)); const o = palmCenter(mouseHand(.9, .5).lm);
  ok('圓度 畫圓高、直線低、停住是零', c.round > .8 && l.round < .25 && s.round < .05, [c, l, s].map(m => m.round.toFixed(2)).join()); ok('圓心 找得準', Math.hypot(c.c.x - o.x, c.c.y - o.y) < .03 && Math.abs(c.r - .2) < .03, `差 ${Math.hypot(c.c.x - o.x, c.c.y - o.y).toFixed(3)}、半徑 ${c.r.toFixed(2)}`); }
// 遊樂場
{ const S = { now: 0, n: [], playString(m) { this.n.push(m); return { stop() {} }; } }, P = new Playground(S), tr = new HandTracker(); let t = 1; const pin = (x, y, g) => { const h = mouseHand(x, y); h.lm[4] = { x: x - g * .03, y, z: 0 }; h.lm[8] = { x: x + g * .03, y, z: 0 }; h.lm[0].y = y + .15; h.lm[9].y = y; return h; };
  const step = f => { P.hands(tr.update(f.map(h => jit(h, .001)), t), t, 1.78); t += 1 / 30; };
  for (let i = 0; i < 8; i++) step([pin(.7, .3, 3.5), pin(1, .3, 3.5)]); for (let i = 0; i < 20; i++) step([pin(.7 - i * .015, .3, .3), pin(1 + i * .015, .3, .3)]); ok('遊樂場 雙手捏住拉出預覽弦', !!P.draft && P.strings.length === 0);
  for (let i = 0; i < 8; i++) step([pin(.4, .3, 3.5), pin(1.3, .3, 3.5)]); ok('遊樂場 放開後留下一條弦', P.strings.length === 1 && !P.draft, P.strings.map(s => s.m).join()); ok('遊樂場 放手時不會誤彈', S.n.length === 0, S.n.length);
  for (let i = 0; i < 12; i++) step([mouseHand(.8, .3 + .3), mouseHand(1.6, .8)]); for (let i = 0; i < 8; i++) step([mouseHand(.8, .6 - i * .06), mouseHand(1.6, .8)]); ok('遊樂場 揮過去會響', S.n.length >= 1, S.n.join()); const m0 = P.strings[0].m;
  const e = P.strings[0].b, a = P.strings[0].a; for (let i = 0; i < 10; i++) step([mouseHand(.3, .9), pin(e.x, e.y, 3.5)]); const ex = e.x, ey = e.y; for (let i = 0; i < 20; i++) step([mouseHand(.3, .9), pin(ex - i * .02, ey, .3)]); ok('遊樂場 捏住一端縮短，音變高', P.strings[0]?.m > m0, `${m0} 到 ${P.strings[0]?.m}`); void a; }
{ // 邊拉邊彈
  const S = { now: 0, n: [], b: 0, playString(m) { const q = this; this.n.push(m); return { stop() {}, bend() { q.b++; } }; } }, P = new Playground(S), tr = new HandTracker(); let t = 1; const pin = (x, y, g, mid = 0) => { const h = mouseHand(x, y); h.lm[4] = { x: x - g * .03, y, z: 0 }; h.lm[8] = { x: x + g * .03, y, z: 0 }; h.lm[0].y = y + .15; h.lm[9].y = y; if (mid) h.lm[12] = { x: x - .01, y: y - .12 + mid, z: 0 }; else h.lm[12] = { x: x - .01, y: y - .12, z: 0 }; return h; };
  const step = f => { P.hands(tr.update(f.map(h => jit(h, .0008)), t), t, 1.78); t += 1 / 30; };
  for (let i = 0; i < 6; i++) step([pin(.7, .3, 3.5), pin(1, .3, 3.5)]); for (let i = 0; i < 20; i++) step([pin(.7 - i * .015, .3, .3), pin(1 + i * .015, .3, .3)]); ok('遊樂場 兩手拉開時不會自己響', S.n.length === 0, S.n.length);
  for (let i = 0; i < 9; i++) step([pin(.4, .3, .3, i < 4 ? i * .027 : .1), pin(1.3, .3, .3)]); ok('遊樂場 兩手捏著，中指勾一下會響', S.n.length === 1, S.n.length);
  for (let i = 0; i < 10; i++) step([pin(.4, .3, .3), mouseHand(1.25, .45 + i * .02)]); ok('遊樂場 放開一隻手，弦還在另一手上', P.strings.length === 1 && [...P.h.values()].some(h => h.hold)); const n0 = S.n.length, b0 = S.b;
  for (let k = 0; k < 4; k++) for (let i = 0; i < 8; i++) step([pin(.4 + (k * 8 + i) * .008, .3, .3), mouseHand(1, .5 + (k % 2 ? -1 : 1) * (i - 4) * .05)]); ok('遊樂場 一手拉、另一手撥，會響而且音會滑', S.n.length - n0 >= 2 && S.b > b0, `撥出 ${S.n.length - n0} 次`); }
{ // 一手捏著弦拉動，另一手拇指食指靠得很近（像捏住），食指在弦的另一端附近快速上下撥：要聽得到，而且不能把弦抓走
  const S = { now: 0, n: [], playString(m) { this.n.push(m); return { stop() {}, bend() {} }; } }, P = new Playground(S), tr = new HandTracker(); let t = 1; const real = performance.now, step = h => { t += .04; performance.now = () => t * 1000; P.hands(tr.update(h, t), t, 1.78); };
  const pin = (x, y, gap) => { const h = mouseHand(x, y); h.lm[4] = { x: x + gap * .075, y, z: 0 }; h.lm[8] = { x: x - gap * .075, y, z: 0 }; return h; };
  for (let i = 0; i < 52; i++) step([pin(.5, .5, .2), pin(.7 + Math.max(0, i - 8) * .0125, .5, .2)]); for (let i = 0; i < 6; i++) step([mouseHand(.5, .85), pin(1.25, .5, .2)]); const s = P.strings[0], x0 = s?.a.x, b0 = s?.b.x, n0 = S.n.length;
  for (let i = 0; i < 48; i++) { const y = .5 + .11 * Math.cos(i * Math.PI / 4), h = mouseHand(.56, .8); h.lm[8] = { x: .56, y, z: 0 }; h.lm[4] = { x: .57, y: .61, z: 0 }; step([h, pin(1.25 - i * .006, .5, .2)]); }
  performance.now = real; const k = S.n.length - n0; ok('遊樂場 邊拉邊撥：撥的時候手指碰在一起也照樣響', k >= 10 && s.a.x === x0 && s.b.x < b0 - .2, `12 下響 ${k} 次，音 ${[...new Set(S.n.slice(n0))].join(' ')}`); }
process.exit(bad ? 1 : 0);
