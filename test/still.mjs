// 手停著、沒有聲音的時候，畫面必須完全不動（手上加一點追蹤雜訊）
import { createRequire } from 'node:module'; const { chromium } = createRequire('/opt/node-tools/node_modules/')('playwright');
const b = await chromium.launch({ channel: 'chrome' }), p = await b.newPage({ viewport: { width: 1000, height: 700 } }); p.on('pageerror', e => console.log('[err]', e.message)); await p.goto('http://localhost:8123/'); await p.waitForTimeout(700);
const snap = s => p.evaluate(s => { const c = document.querySelector(s), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, o = window.__o?.length === d.length ? window.__o : null; let n = 0; if (o) for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i + 3] - o[i + 3]) + Math.abs(d[i] - o[i]) > 24) n++; window.__o = d; return n; }, s);
await p.waitForTimeout(2500); await snap('#cords'); await p.waitForTimeout(400); console.log('首頁 變動像素', await snap('#cords'));
for (const [r, mode] of [['water', 'easy'], ['water', 'pro'], ['harp', 'easy'], ['harp', 'pro'], ['theremin', 'easy'], ['play']]) { await p.click(`#home [data-go=${r}]`, { force: true, position: { x: 40, y: 60 } }); await p.getByText('先用滑鼠試玩').click(); if (mode) await p.click(`[data-v=${mode}]`); const c = await p.locator('#cv').boundingBox(), X = c.x + c.width * .6, Y = c.y + c.height * .5;
  if (r === 'play') { await p.mouse.move(X - 200, Y); await p.mouse.down(); await p.mouse.move(X, Y, { steps: 4 }); await p.mouse.up(); await p.mouse.move(X, Y + 90); }
  for (let i = 0; i < 10; i++) { await p.mouse.move(X - 100 + i * 10, Y + (r === 'play' ? 90 : 0)); await p.waitForTimeout(30); } const X2 = X - 10, Y2 = Y + (r === 'play' ? 90 : 0);
  const jit = async n => { for (let i = 0; i < n; i++) { await p.mouse.move(X2 + (i % 2), Y2 + (i % 3 ? 0 : 1)); await p.waitForTimeout(40); } };
  await p.waitForTimeout(5000); await jit(10); await snap('#cv'); const o = []; for (let i = 0; i < 4; i++) { await jit(7); o.push(await snap('#cv')); } console.log(r, mode || '', '變動像素', o.join(',')); await p.evaluate(() => { window.__o = null; }); await p.click('#back'); await p.waitForTimeout(150); }
await b.close();
