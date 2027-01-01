import { Sound } from './audio.js';
import { HandTracker, mouseHand, clamp } from './hands.js';
import { Camera } from './camera.js';
import { Piano } from './piano.js';
import { Guitar } from './guitar.js';
import { Theremin } from './theremin.js';
import { Playground } from './playground.js';
import { startHome } from './home.js';
import { Plates } from './plates.js';
import { C } from './draw.js';

const $ = s => document.querySelector(s);
const ROOMS = { piano: ['空氣鋼琴', Piano], guitar: ['空氣吉他', Guitar], theremin: ['空氣特雷門琴', Theremin], play: ['遊樂場', Playground] };
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('air:' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('air:' + k, JSON.stringify(v)); } catch {} } };
const cam = new Camera(); cam.mirror = store.get('mirror', true); cam.rot = store.get('rot', 0);
let sound, inst, room, tracker = new HandTracker(), mode = 'cam', mouse = null, hands = [], lastHand = 0, raf, made = {}, visit = 0;
const cv = $('#cv'), g = cv.getContext('2d');
const plates = new Plates([...document.querySelectorAll('#plates canvas')]);
const getSound = () => { if (!sound) { sound = new Sound(); sound.onnote = (m, v, soft, wait) => plates.note(m, v, soft, performance.now() / 1000 + wait); } sound.volume(store.get('vol', .85)); sound.resume(); return sound; };
const home = startHome($('#home'), () => sound);

function controls() {
  const box = $('#controls'); box.textContent = '';
  for (const c of inst.controls) {
    if (c.act) { const b = document.createElement('button'); b.type = 'button'; b.textContent = c.label; b.onclick = () => inst.action(c.act); box.append(b); continue; }
    const l = document.createElement('label'), s = document.createElement('span'); s.textContent = c.label; let i;
    if (c.opts) { i = document.createElement('select'); for (const [v, t] of c.opts) i.add(new Option(t, v)); i.value = inst.set[c.k]; }
    else { i = document.createElement('input'); if (c.bool) { i.type = 'checkbox'; i.checked = inst.set[c.k]; } else { i.type = 'range'; [i.min, i.max, i.step] = c.range; i.value = inst.set[c.k]; } }
    i.id = 'c-' + c.k; i.oninput = () => { inst.set[c.k] = c.bool ? i.checked : typeof inst.set[c.k] === 'number' ? +i.value : i.value; inst.change?.(c.k); store.set('set:' + room, inst.set); };
    l.append(s, i); if (c.bool) l.className = 'check'; box.append(l);
  }
}
const gate = (title, msg, btns = []) => { $('#gate').hidden = false; $('#gate h2').textContent = title; $('#gate p').textContent = msg; const b = $('#gate div'); b.textContent = ''; for (const [t, f] of btns) { const k = document.createElement('button'); k.type = 'button'; k.textContent = t; k.onclick = f; b.append(k); } };
const ungate = () => { $('#gate').hidden = true; };
const ERR = { NotAllowedError: ['鏡頭沒有開放權限', '點網址列旁邊的鏡頭圖示，選「允許」，再按重試。'], NotFoundError: ['找不到鏡頭', '接上鏡頭，或先打開手機鏡頭軟體，再按重試。'], NotReadableError: ['鏡頭被別的程式占用', '關掉正在使用鏡頭的程式（視訊會議、相機），再按重試。'], NoApi: ['這個網址不能使用鏡頭', '請用 https 網址、localhost，或直接點兩下檔案，在 Chrome 或 Edge 開啟。'] };

async function startCam(id = store.get('cam')) {
  const my = visit; mode = 'cam'; mouse = null; tracker = new HandTracker();
  try {
    gate('準備中', '瀏覽器問你要不要開放鏡頭時，請選「允許」。畫面只在這台裝置上處理，不會上傳。');
    if (!await cam.open(id) || my !== visit) { if (my !== visit && !room) cam.close(); return; }
    await devices(); gate('載入手部辨識', '第一次大約要等幾秒鐘。'); await cam.model(); if (my === visit) ungate();
  } catch (e) {
    console.error(e); if (my !== visit) return;
    const [t, m] = ERR[e.name] || ['沒有辦法開始', `${e.message || e.name}。重新整理再試一次。`]; gate(t, m, [['重試', () => startCam()], ['先用滑鼠試玩', useMouse]]);
  }
}
function useMouse() { mode = 'mouse'; cam.close(); tracker = new HandTracker(); ungate(); devices().catch(() => {}); note('滑鼠試玩：在畫面上移動或按住拖曳'); }
async function devices() {
  const l = await cam.list(), s = $('#cam'); s.textContent = '';
  l.forEach((d, i) => s.add(new Option(d.label || `鏡頭 ${i + 1}`, d.deviceId))); s.add(new Option('不用鏡頭，改用滑鼠', '-')); s.value = mode === 'mouse' ? '-' : cam.id;
}
let noteT; function note(t, ms = 3500) { const n = $('#note'); n.textContent = t; n.hidden = !t; clearTimeout(noteT); if (t && ms) noteT = setTimeout(() => { n.hidden = true; }, ms); }

async function enter(name) {
  const my = ++visit; leave(); home.pause(true); room = name; document.body.dataset.room = name; const [title, K] = ROOMS[name];
  $('#home').hidden = true; $('#stage').hidden = false; for (const t of document.querySelectorAll('#tabs [data-go]')) t.toggleAttribute('aria-current', t.dataset.go === name); plates.reset(); document.title = title + '｜Aeolus';
  inst = made[name] ??= Object.assign(new K(getSound()), {}); getSound(); Object.assign(inst.set, store.get('set:' + name, {})); inst.change?.();
  controls(); $('#help').innerHTML = ''; for (const h of inst.help) { const li = document.createElement('li'); li.textContent = h; $('#help').append(li); }
  inst.load().catch(e => note('聲音載入失敗：' + e.message, 0)); lastHand = performance.now(); raf = requestAnimationFrame(frame); $('#back').focus({ preventScroll: true });
  if (my === visit) await startCam();
}
function leave() { cancelAnimationFrame(raf); inst?.stop(); inst = null; room = null; hands = []; mouse = null; }
function goHome() { visit++; leave(); cam.close(); delete document.body.dataset.room; $('#stage').hidden = true; $('#home').hidden = false; document.title = 'Aeolus'; home.pause(false); }

function layout() {
  const box = $('#screen'), a = mode === 'cam' ? cam.aspect : 16 / 9, w = Math.min(box.clientWidth, box.clientHeight * a), h = w / a, d = Math.min(devicePixelRatio || 1, 1.5), W = Math.round(w * d), H = Math.round(h * d);
  if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; cv.style.width = w + 'px'; cv.style.height = h + 'px'; }
  return a;
}
function frame(ms) {
  raf = requestAnimationFrame(frame); const asp = layout(), W = cv.width, H = cv.height, t = ms / 1000;
  if (mode === 'cam') { let r = null; try { r = cam.detect(performance.now()); } catch (e) { console.error(e); } if (r) { hands = tracker.update(r, performance.now() / 1000); if (hands.length) lastHand = ms; inst.hands(hands, performance.now() / 1000, asp); } }
  else if (room === 'theremin') { hands = tracker.update(mouse ? [mouseHand(mouse.x, mouse.y)] : [], t); inst.hands(hands, t, asp); } else hands = [];
  if (mode === 'cam' && cam.ready) { g.save(); if (cam.mirror) { g.translate(W, 0); g.scale(-1, 1); } g.drawImage(cam.source, 0, 0, W, H); g.restore(); } // 鏡頭畫面保持原色
  else { g.fillStyle = C.deep; g.fillRect(0, 0, W, H); }
  inst.draw(g, W, H, hands, performance.now() / 1000, asp);
  plates.draw(performance.now() / 1000, sound, room, room === 'play' ? { log: inst.log, hands: hands.length, strings: inst.strings.length, ms: cam.ms } : null);
  const miss = mode === 'cam' && $('#gate').hidden && ms - lastHand > 4000; $('#nohand').hidden = !miss;
  if (Math.floor(ms / 500) !== frame.k) { frame.k = Math.floor(ms / 500); $('#stat').textContent = mode === 'cam' && cam.fps ? `${cam.fps} fps` : ''; }
}

for (const b of document.querySelectorAll('[data-go]')) b.onclick = () => { location.hash === '#' + b.dataset.go ? enter(b.dataset.go) : location.hash = b.dataset.go; };
const route = () => { const n = location.hash.slice(1); ROOMS[n] ? (navigator.userActivation?.hasBeenActive === false ? goHome() : enter(n)) : goHome(); };
addEventListener('hashchange', route);
$('#back').onclick = () => { location.hash = ''; };
$('#cam').onchange = e => { if (e.target.value === '-') return useMouse(); store.set('cam', e.target.value); startCam(e.target.value); };
$('#mirror').checked = cam.mirror; $('#mirror').onchange = e => { cam.mirror = e.target.checked; tracker = new HandTracker(); store.set('mirror', cam.mirror); };
$('#rot').onclick = () => { cam.rot = (cam.rot + 90) % 360; tracker = new HandTracker(); store.set('rot', cam.rot); };
$('#vol').value = store.get('vol', .85); $('#vol').oninput = e => { store.set('vol', +e.target.value); getSound().volume(+e.target.value); };
$('#full').onclick = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.().catch(() => {});
cam.onlost = () => gate('鏡頭斷線了', '檢查連接線或手機鏡頭軟體，再按重新連接。', [['重新連接', () => startCam()], ['先用滑鼠試玩', useMouse]]);
navigator.mediaDevices?.addEventListener?.('devicechange', () => room && devices().catch(() => {}));
const pos = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) / r.height, (e.clientY - r.top) / r.height, r.width / r.height]; };
for (const [ev, type] of [['pointerdown', 'down'], ['pointermove', 'move'], ['pointerup', 'up'], ['pointercancel', 'up']]) cv.addEventListener(ev, e => {
  if (!inst) return; sound?.resume(); const [x, y, a] = pos(e); if (type === 'down') { cv.setPointerCapture(e.pointerId); } mouse = { x, y }; if (mode === 'mouse' || type !== 'move' || e.buttons) inst.pointer?.(type, x, y, a); });
cv.addEventListener('pointerleave', () => { mouse = null; });
for (const d of ['keydown', 'keyup']) addEventListener(d, e => { if (!inst || e.ctrlKey || e.metaKey || e.altKey || /INPUT|SELECT|BUTTON/.test(e.target.tagName) && e.key === ' ' || /SELECT/.test(e.target.tagName)) return; if (e.key === 'Escape' && d === 'keydown' && !document.fullscreenElement) { location.hash = ''; return; } inst.key?.(e, d === 'keydown'); });
document.addEventListener('visibilitychange', () => { if (document.hidden) inst?.voice?.forEach?.(v => v?.stop(.1)); else sound?.resume(); });
route();
window.__air = { get inst() { return inst; }, get sound() { return sound; }, cam, get hands() { return hands; }, clamp };
