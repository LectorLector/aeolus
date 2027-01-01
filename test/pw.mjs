// 找到 Playwright：先用專案裡裝的，再用 PLAYWRIGHT_DIR 指到的 node_modules
import { createRequire } from 'node:module'; import os from 'node:os'; import path from 'node:path';
const need = () => { for (const r of [import.meta.url, ...[process.env.PLAYWRIGHT_DIR, '/opt/node-tools/node_modules'].filter(Boolean).map(d => path.resolve(d) + '/')]) try { return createRequire(r)('playwright'); } catch (e) { if (e.code !== 'MODULE_NOT_FOUND') throw e; } console.error('找不到 Playwright。先執行 npm i --no-save playwright，電腦上也要有 Chrome。'); process.exit(1); };
export const { chromium } = need();
export const shot = n => path.join(os.tmpdir(), n); // 截圖放在系統暫存資料夾
