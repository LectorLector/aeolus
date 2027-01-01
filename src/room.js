// 三件動作樂器共用的底子：手的量測、和聲、時鐘、伴奏。
// 普通模式由這裡的和聲保證好聽；進階模式把音高和音量直接交給手。
import { clamp } from './hands.js';
import { Motion } from './motion.js';
import { MOODS, STEPS } from './melody.js';
import { midiHz } from './audio.js';
const MOOD = { k: 'mood', label: '曲風', opts: Object.entries(MOODS).map(([k, m]) => [k, m.name]) };
export const MODE = { k: 'mode', label: '模式', opts: [['easy', '普通'], ['pro', '進階']] };
export const BACK = { k: 'back', label: '背景伴奏', bool: true }, TEMPO = { k: 'tempo', label: '速度', range: [.7, 1.4, .05], show: v => Math.round(v * 100) + '%' };
export class Room {
  constructor(sound) { this.s = sound; this.set = { mode: 'easy', mood: 'moon', tempo: 1, back: true }; this.M = new Map(); this.k = 0; this.next = 0; this.idle = 99; this.a = this.b = this.R = this.L = null; this.asp = 16 / 9; }
  get pro() { return this.set.mode === 'pro'; }
  get mood() { return MOODS[this.set.mood]; }
  get chord() { return this.mood.chords[Math.floor(this.k / STEPS) % this.mood.chords.length]; }
  get stepSec() { return 60 / this.mood.bpm / 4 / this.set.tempo; }
  get bar() { return '第 ' + (Math.floor(this.k / STEPS) % this.mood.chords.length + 1) + ' 個'; }
  controls() { return this.pro ? [MODE, MOOD] : [MODE, MOOD, TEMPO, BACK]; }
  load() { this.timer ??= setInterval(() => this.tick(), 25); return Promise.resolve(); }
  change() {}
  hands(hands, t, asp) {
    this.asp = asp; for (const id of this.M.keys()) if (!hands.some(h => h.id === id)) this.M.delete(id);
    for (const h of hands) { if (!this.M.has(h.id)) this.M.set(h.id, new Motion()); if (h.seen) this.M.get(h.id).update(h, t, asp); }
    const on = hands.map(h => this.M.get(h.id)).filter(m => m.P.length && m.age > .15); // 剛出現的手先等一下，避免誤認
    // 畫面上右邊的手是右手、左邊是左手；兩手都在時記住是哪一隻，交叉也不對調。只有一隻手就當右手。a 是主要的手（右手），b 是左手
    const pair = on.length > 1 && this.L && on.includes(this.R) && on.includes(this.L) ? [this.L, this.R] : [...on].sort((p, q) => p.x - q.x);
    this.R = this.a = pair.at(-1) || null; this.L = this.b = pair.length > 1 ? pair[0] : null;
    this.feel?.(t, on);
  }
  both(f, unit = '') { return !this.a ? '' : this.b ? `左 ${f(this.b)}　右 ${f(this.a)}` : f(this.a) + unit; } // 兩手各自的數字
  get vol() { return this.L ? clamp(this.L.h * 1.1) : .7; } // 進階：左手高度就是音量
  tick() {
    const now = this.s.now; if (this.s.ctx.state !== 'running') return;
    if (this.a) { if (this.idle > 2.5) { this.k = 0; this.fresh?.(); this.next = now + .01; } this.idle = 0; } else this.idle += .025;
    if (this.idle > 2.5) return; if (this.next < now - .3) this.next = now;
    while (this.next < now + .05) { this.step(this.k, this.next); if (this.set.back && !this.pro) this.backing(this.k, this.next); this.k++; this.next += this.stepSec; }
  }
  backing(k, t) {
    const [root, tones] = this.chord, en = clamp((this.a?.speed || 0) / 6); if (k % STEPS === 0) this.pad(tones, t, STEPS * this.stepSec);
    if (k % 8 === 0) this.s.playString(root - (root > 47 ? 12 : 0), k % 16 ? .3 : .45, { kind: 'nylon', bus: 'string', t, cut: 700, soft: true });
    if (k % 2 === 0) { const q = tones[(k / 2) % tones.length]; this.s.playString(60 + q - (q > 7 ? 12 : 0), .12 + en * .18, { kind: 'harp', bus: 'string', t, pan: k % 4 ? .35 : -.35, gain: .08 + en * .13, soft: true }); }
  }
  pad(tones, t, len) {
    const c = this.s.ctx, g = c.createGain(), f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900; g.connect(f).connect(this.s.bus.pad);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.09, t + len * .3); g.gain.setTargetAtTime(0, t + len * .85, .35); let last;
    for (const q of tones) for (const d of [-7, 7]) { const o = c.createOscillator(); o.type = 'triangle'; o.frequency.value = midiHz(48 + q + (q < 5 ? 12 : 0)); o.detune.value = d; o.connect(g); o.start(t); o.stop(t + len + 2); last = o; }
    last.onended = () => f.disconnect();
  }
  stop() { clearInterval(this.timer); this.timer = null; this.a = this.b = this.R = this.L = null; this.idle = 99; this.M.clear(); }
}
export const UNIT = ' 掌／秒', num = v => v.toFixed(1), palms = v => num(v) + UNIT, ONE = '只放一隻手時，用左手或右手都可以，它會被當成右手。', PALM = '「掌／秒」是手每秒移動幾個手掌的長度。位置都看手掌中心，不看指尖。', pct = v => Math.round(v * 100) + '%';
// 一條會滑音、會顫音的歌聲
export class Voice {
  constructor(sound, type) {
    const c = sound.ctx; this.c = c; this.o = []; this.g = c.createGain(); this.g.gain.value = 0; this.f = c.createBiquadFilter(); this.f.type = 'lowpass'; this.f.Q.value = .6; this.f.frequency.value = 1500; this.p = c.createStereoPanner(); this.mix = c.createGain();
    this.vib = c.createOscillator(); this.vg = c.createGain(); this.vib.frequency.value = 5.3; this.vg.gain.value = 0; this.vib.connect(this.vg); this.vib.start();
    const set = { lead: [['sine', 0, .55], ['triangle', 4, .3], ['sawtooth', -5, .12]], harm: [['sine', 0, .6], ['triangle', -6, .3]], wind: [['sine', 0, .5], ['sine', 1200, .22], ['sine', 1902, .1], ['triangle', 7, .2]] }[type];
    for (const [t, d, a] of set) { const o = c.createOscillator(), g = c.createGain(); o.type = t; o.detune.value = d; g.gain.value = a; this.vg.connect(o.detune); o.connect(g).connect(this.mix); o.start(); this.o.push(o); }
    this.mix.connect(this.f); for (const [hz, a] of type === 'lead' ? [[650, .5], [1150, .35], [2700, .22]] : []) { const b = c.createBiquadFilter(), g = c.createGain(); b.type = 'bandpass'; b.frequency.value = hz; b.Q.value = 5; g.gain.value = a; this.mix.connect(b).connect(g).connect(this.g); } // 像人聲的共鳴
    this.f.connect(this.g).connect(this.p).connect(sound.bus.lead);
  }
  pitch(m, t, tau) { for (const o of this.o) tau ? o.frequency.setTargetAtTime(midiHz(m), t, tau) : o.frequency.setValueAtTime(midiHz(m), t); this.m = m; }
  vibrato(c, t, tau = .12) { this.vg.gain.setTargetAtTime(c, t, tau); }
  shape(gain, bright, pan, up = .06, off = .16) { const t = this.c.currentTime; this.g.gain.setTargetAtTime(gain, t, gain ? up : off); this.f.frequency.setTargetAtTime(500 + bright * 4200, t, .08); this.p.pan.setTargetAtTime(pan, t, .1); }
  end() { this.shape(0, 0, 0); setTimeout(() => { for (const o of [...this.o, this.vib]) o.stop(); this.p.disconnect(); }, 1200); }
}
