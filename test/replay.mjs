// 用錄下來的手部座標重放遊樂場，列出每一格判斷到什麼。用法：node test/replay.mjs 座標檔.json [開始秒] [結束秒]
// 座標檔：每格一個陣列，每隻手 {lm:[{x,y,z}×21]}，x 是 0 到長寬比、y 是 0 到 1，每秒 25 格
import fs from 'node:fs'; import { HandTracker } from '../src/hands.js'; import { Playground } from '../src/playground.js';
const [file, a = 0, b = 999] = process.argv.slice(2), F = JSON.parse(fs.readFileSync(file)), S = { now: 0, playString: () => ({ stop() {}, bend() {} }), playBell() {} }; let t = 0, n = 0; performance.now = () => t * 1000;
const P = new Playground(S), tr = new HandTracker(), say = P.say.bind(P); P.say = (x, y, c) => { if (t >= +a && t <= +b) { console.log(t.toFixed(2), x, '｜', y); if (/^彈出/.test(y)) n++; } say(x, y, c); };
F.forEach((f, i) => { t = 1 + i * .04; P.hands(tr.update(f, t), t, 1.8); }); console.log('響了', n, '次');
