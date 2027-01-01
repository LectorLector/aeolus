// 首頁：四幅沙龍裡的演奏，切成色塊掛在一面牆上。
import { Etch } from './etch.js';
import { C } from './draw.js';
const ART = { // 每一塊都是暗底亮線，亮的地方就是畫裡亮的地方
  piano: ['piano', { focus: [.42, .5], slabs: [[0, 1, C.deep, C.ice]] }],
  guitar: ['guitar', { focus: [.45, .5], zoom: 1.15, slabs: [[0, 1, C.blue, C.cream]] }],
  theremin: ['hand', { focus: [.66, .5], slabs: [[0, .44, C.blue, C.ice], [.44, 1, C.navy, C.sky]] }],
  play: ['harp', { focus: [.66, .5], slabs: [[0, .3, C.navy, C.steel], [.3, 1, C.deep, C.ice]] }],
};
const NOTES = { piano: [60, 64, 67, 72, 76], guitar: [40, 47, 52, 55, 59, 64], theremin: [64, 69, 71, 76], play: [57, 60, 64, 67, 69, 72, 76, 79] };
export function startHome(root, getSound) {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches; let raf, paused = false;
  const P = [...root.querySelectorAll('[data-go]')].map(el => { const k = el.dataset.go, c = el.querySelector('canvas'), e = new Etch(c, ...ART[k]); let last = null;
    el.addEventListener('pointermove', ev => { const r = c.getBoundingClientRect(), y = ev.clientY - r.top; if (last !== null && y >= 0 && y <= r.height) { if (!still) e.pluck(last, y); const N = NOTES[k], a = Math.floor(last / r.height * N.length), b = Math.floor(y / r.height * N.length), s = getSound(); if (a !== b && s?.ctx.state === 'running' && !paused && N[b]) k === 'piano' && s.pianoBuf ? s.playPiano(N[N.length - 1 - b], .45) : s.playString(N[N.length - 1 - b], .4, { kind: k === 'guitar' ? 'nylon' : 'harp' }); } last = y; });
    el.addEventListener('pointerleave', () => { last = null; }); return e; });
  const draw = ms => { if (!paused) raf = requestAnimationFrame(draw); for (const e of P) e.draw(ms / 1000); };
  raf = requestAnimationFrame(draw); return { pause(v) { paused = v; cancelAnimationFrame(raf); if (!v) raf = requestAnimationFrame(draw); } };
}
