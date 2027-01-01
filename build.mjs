// npm run build：產生 dist/site（放上網站用）和 dist/Aeolus.html（單檔，點兩下就能開）
import { build } from 'esbuild';
import subset from 'subset-font';
import fs from 'node:fs';
fs.rmSync('dist', { recursive: true, force: true }); fs.mkdirSync('dist/site', { recursive: true });
await build({ entryPoints: ['src/main.js'], bundle: true, format: 'iife', charset: 'utf8', target: 'es2022', outfile: 'dist/site/app.js' });
// 字型只留網站用到的字，直接放進 CSS，離線也一樣
const words = ['index.html', 'CREDITS.txt', ...fs.readdirSync('src').filter(f => !f.startsWith('vendor')).map(f => 'src/' + f)].map(f => fs.readFileSync(f, 'utf8')).join('') + Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join('') + '♯♭';
const latin = async (name, wght, wdth) => `@font-face{font-family:"${name}";src:url(data:font/woff2;base64,${(await subset(fs.readFileSync('fonts/mona-latin.woff2'), [...new Set(words)].filter(c => c < '\u0250').join(''), { targetFormat: 'woff2', variationAxes: { wght, wdth } })).toString('base64')}) format("woff2");font-display:block}\n`;
const face = async (name, file) => `@font-face{font-family:"${name}";src:url(data:font/woff2;base64,${(await subset(fs.readFileSync(`fonts/${file}.woff2`), [...new Set(words)].join(''), { targetFormat: 'woff2' })).toString('base64')}) format("woff2");font-display:block}\n`;
const css = await latin('Air Latin Title', 250, 76) + await latin('Air Latin', 400, 88) + await face('Air Title', 'tall-250') + await face('Air Text', 'tall-380') + fs.readFileSync('style.css', 'utf8');
fs.writeFileSync('dist/site/style.css', css); const html = fs.readFileSync('index.html', 'utf8').replace('<div id="credits"></div>', () => `<div id="credits">${fs.readFileSync('CREDITS.txt', 'utf8').trim().split('\n').map(l => `<p>${l}</p>`).join('')}</div>`);
fs.writeFileSync('dist/site/index.html', html); fs.copyFileSync('CREDITS.txt', 'dist/site/CREDITS.txt'); fs.mkdirSync('dist/site/fonts'); for (const f of ['OFL.txt', 'MonaSans-LICENSE.txt']) fs.copyFileSync('fonts/' + f, 'dist/site/fonts/' + f); fs.cpSync('assets', 'dist/site/assets', { recursive: true });
const js = fs.readFileSync('dist/site/app.js', 'utf8').replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
const files = fs.readdirSync('assets', { recursive: true }).map(String).filter(n => fs.statSync('assets/' + n).isFile()).map(n => n.replaceAll('\\', '/'));
const emb = files.map(n => `<script type="application/octet-stream" id="asset:${n}">${fs.readFileSync('assets/' + n).toString('base64')}</script>`).join('\n');
fs.writeFileSync('dist/Aeolus.html', html.replace('<link rel="stylesheet" href="style.css">', () => `<style>${css}</style>`).replace('<script src="app.js"></script>', () => `${emb}\n<script>${js}</script>`));
