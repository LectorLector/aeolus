import { HandTracker, TapDetector, mouseHand } from '../src/hands.js';
import { Melody, MOODS } from '../src/melody.js';
import { Guitar } from '../src/guitar.js';
import { Playground } from '../src/playground.js';
let bad = 0; const ok = (n, c, x = '') => { console.log(c ? '過' : '失敗', n, x); if (!c) bad++; };
let sd = 7; const R = () => (sd = sd * 16807 % 2147483647) / 2147483647, N = a => (R() + R() + R() - 1.5) * a;
const jit = (h, a = .002) => ({ ...h, lm: h.lm.map(p => ({ x: p.x + N(a), y: p.y + N(a), z: p.z })) });
// 鋼琴：正面鏡頭，桌面上的手（指尖朝下）
const desk = (x, y, lift, arm = 0) => { const s = .12, f = [[-.9, .25], [-.45, .55], [-.1, .62], [.25, .58], [.6, .45]], lm = Array(21).fill(0).map(() => ({ x, y, z: 0 })); lm[0] = { x, y: y - .25 * s, z: 0 };
  f.forEach(([dx, dy], i) => { const k = [[2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [17, 18, 19, 20]][i], n = k.length - 1; k.forEach((j, q) => { const u = q / n; lm[j] = { x: x + dx * s * .9, y: y + (dy * u - lift[i] * u) * s + arm * s, z: 0 }; }); }); lm[1] = { x: x - .4 * s, y, z: 0 }; lm[5].x = x - .42 * s; lm[17].x = x + .5 * s; return { side: 'Right', lm }; };
const tapRun = (fps, fn, T) => { const tr = new HandTracker(), td = new TapDetector(), ev = []; for (let t = 0; t < T; t += 1 / fps) ev.push(...td.update(tr.update(fn(t), t + 1), t + 1).map(e => ({ ...e, t }))); return ev.filter(e => e.type === 'down'); };
const bump = (t, t0, up = .2, dn = .07) => t < t0 - up - dn || t > t0 ? 0 : t < t0 - dn ? Math.sin((t - t0 + up + dn) / up * 1.57) : 1 - (t - t0 + dn) / dn;
for (const fps of [30, 60]) {
  const seq = [1, 2, 3, 4, 3, 2, 1, 0, 1, 2]; const ev = tapRun(fps, t => [jit(desk(.9, .6, [0, 1, 2, 3, 4].map(i => seq.reduce((s, f, k) => s + bump(t, .6 + k * .35) * (f === i ? .45 : Math.abs(f - i) === 1 ? .15 : 0), 0))))], 4.5);
  ok(`鋼琴 ${fps}fps 單指十下`, ev.map(e => e.finger).join() === seq.join(), ev.map(e => e.finger).join()); const lat = ev.map((e, k) => e.t - (.6 + k * .35)); console.log('  延遲 ms', lat.map(v => Math.round(v * 1000)).join(' '));
  const ch = tapRun(fps, t => [jit(desk(.9, .6, [0, 1, 2, 3, 4].map(i => [0, 2, 4].includes(i) ? .45 * bump(t, 1) : 0)))], 2); ok(`鋼琴 ${fps}fps 三音和弦`, ch.map(e => e.finger).sort().join() === '0,2,4', ch.map(e => e.finger).join());
  const q = tapRun(fps, t => [jit(desk(.9 + .2 * Math.sin(t), .6 + .03 * Math.sin(t * 2), [0, 0, 0, 0, 0]))], 8); ok(`鋼琴 ${fps}fps 手放著或平移不亂響`, q.length === 0, q.length);
  const w = tapRun(fps, t => [jit(desk(.9, .6, [0, 0, 0, 0, 0], -.5 * bump(t, 1)))], 2); ok(`鋼琴 ${fps}fps 整隻手落下有聲音`, w.length >= 1 && w.length <= 3, w.map(e => e.finger).join());
}
// 特雷門琴：亂揮
for (const k of Object.keys(MOODS)) {
  const M = new Melody(k), ms = []; let h = .5, v = 0, n = 0, wrong = 0, strongBad = 0, leap = 0, prev = null, harmBad = 0, seen = new Set();
  for (let i = 0; i < 20000; i++) { v = v * .8 + N(.5); h = Math.min(1, Math.max(0, h + v * .3)); if (R() < .02) h = R(); const e = M.step({ h, speed: R() * 10, dir: Math.sign(v), rest: R() < .03 }, R() < .5 ? { h: R(), speed: R() * 8, dir: 1, rest: false } : null), c = MOODS[k];
    if (e.lead) { n++; const p = e.lead.m % 12; seen.add(e.lead.m); if (!c.scale.includes(p) && !e.tones.includes(p)) wrong++; if (e.k % 4 === 0 && !e.tones.includes(p)) strongBad++; if (prev && !e.lead.first && Math.abs(e.lead.m - prev) > 9) leap++; prev = e.lead.m; }
    if (M.lead !== null && M.harm !== null && Math.abs(M.lead - M.harm) < 3) harmBad++; }
  ok(`特雷門琴 ${c_(k)} 亂揮兩萬格`, !wrong && !strongBad && !leap && !harmBad, `音 ${n}、用到 ${seen.size} 個音高、音階外 ${wrong}、重拍不合和弦 ${strongBad}、過大跳進 ${leap}、和聲太擠 ${harmBad}`);
} function c_(k) { return MOODS[k].name; }
{ const M = new Melody('sun'), a = []; for (let i = 0; i < 64; i++) { M.step({ h: i / 64, speed: 2, dir: 1 }, null); a.push(M.lead); } ok('特雷門琴 手往上音就往上', a[63] - a[0] > 20 && a.every((m, i) => !i || m >= a[i - 1] - 3), a.filter((m, i) => m !== a[i - 1]).join(' ')); }
// 吉他
{ const S = { now: 0, n: [], playString(m) { this.n.push(m); return { stop() {} }; } }, G = new Guitar(S), tr = new HandTracker(), run = (T, f, t0) => { for (let t = 0; t < T; t += 1 / 30) G.hands(tr.update(f(t).map(h => jit(h, .0015)), t0 + t), t0 + t, 1.78); };
  const fx = z => .053 + (z + .5) * .2092; run(1, () => [mouseHand(fx(0), .6), mouseHand(1.35, .55)], 1); run(.5, () => [mouseHand(fx(0), .6), mouseHand(1.35, .44)], 1.5); S.n = [];
  run(.5, t => [mouseHand(fx(0), .6), mouseHand(1.35, .62 + .18 * Math.cos(t * 6.28 / 1 * 1) * -1 )], 2); console.log('  下刷', S.n.join()); ok('吉他 下刷 C 和弦由低到高', S.n.join() === '48,52,55,60,64', S.n.join());
  S.n = []; run(.5, t => [mouseHand(fx(2), .6), mouseHand(1.35, .62 + .18 * Math.cos(t * 6.28))], 2.5); ok('吉他 換到第三格上刷 Am 由高到低', S.n.join() === '64,60,57,52,45', S.n.join());
  run(.3, () => [mouseHand(fx(2), .6), mouseHand(1.35, .62)], 3.1); S.n = []; run(3, () => [mouseHand(fx(2), .6), mouseHand(1.35, .62)], 3.4); ok('吉他 手停住不亂響', S.n.length === 0, S.n.length); }
// 遊樂場
{ const S = { now: 0, n: [], playString(m) { this.n.push(m); return { stop() {} }; } }, P = new Playground(S), tr = new HandTracker(); let t = 1; const pin = (x, y, g) => { const h = mouseHand(x, y); h.lm[4] = { x: x - g * .03, y, z: 0 }; h.lm[8] = { x: x + g * .03, y, z: 0 }; h.lm[0].y = y + .15; h.lm[9].y = y; return h; };
  const step = f => { P.hands(tr.update(f.map(h => jit(h, .001)), t), t, 1.78); t += 1 / 30; };
  for (let i = 0; i < 8; i++) step([pin(.7, .3, 3.5), pin(1, .3, 3.5)]); for (let i = 0; i < 20; i++) step([pin(.7 - i * .015, .3, .3), pin(1 + i * .015, .3, .3)]); ok('遊樂場 雙手捏住拉出預覽弦', !!P.draft && P.strings.length === 0);
  for (let i = 0; i < 8; i++) step([pin(.4, .3, 3.5), pin(1.3, .3, 3.5)]); ok('遊樂場 放開後留下一條弦', P.strings.length === 1 && !P.draft, P.strings.map(s => s.m).join()); ok('遊樂場 放手時不會誤彈', S.n.length === 0, S.n.length);
  for (let i = 0; i < 12; i++) step([mouseHand(.8, .3 + .3), mouseHand(1.6, .8)]); for (let i = 0; i < 8; i++) step([mouseHand(.8, .6 - i * .06), mouseHand(1.6, .8)]); ok('遊樂場 揮過去會響', S.n.length >= 1, S.n.join()); const m0 = P.strings[0].m;
  const e = P.strings[0].b, a = P.strings[0].a; for (let i = 0; i < 10; i++) step([mouseHand(.3, .9), pin(e.x, e.y, 3.5)]); const ex = e.x, ey = e.y; for (let i = 0; i < 20; i++) step([mouseHand(.3, .9), pin(ex - i * .02, ey, .3)]); ok('遊樂場 捏住一端縮短，音變高', P.strings[0]?.m > m0, `${m0} 到 ${P.strings[0]?.m}`); void a; }
process.exit(bad ? 1 : 0);
