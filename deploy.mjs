// npm run deploy：先打包、檢查，再把 dist/site 推到 gh-pages 分支（就是公開網站）
import { execFileSync as x } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
const run = (c, a, o = {}) => x(c, a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], ...o }).trim(), node = f => x(process.execPath, [f], { stdio: 'inherit' });
if (run('git', ['status', '--porcelain'])) { console.error('還有沒提交的改動。先 git commit，再發布。'); process.exit(1); }
node('test/sim.mjs'); node('build.mjs');
const url = run('git', ['remote', 'get-url', 'origin']), head = run('git', ['rev-parse', '--short', 'HEAD']), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aeolus-pages-')), g = (...a) => run('git', ['-C', dir, ...a]);
run('git', ['clone', '-q', '--depth', '1', '--branch', 'gh-pages', url, dir]);
for (const f of fs.readdirSync(dir)) if (f !== '.git') fs.rmSync(path.join(dir, f), { recursive: true });
fs.cpSync('dist/site', dir, { recursive: true }); fs.writeFileSync(path.join(dir, '.nojekyll'), ''); g('config', 'core.autocrlf', 'false'); g('add', '-A');
if (!g('status', '--porcelain')) console.log('網站已經是這一版，沒有東西要推。'); else if (process.argv.includes('--dry')) console.log('會更新：\n' + g('status', '--short')); else { for (const k of ['user.name', 'user.email']) g('config', k, run('git', ['config', k])); g('commit', '-qm', '更新網站到 ' + head); g('push', '-q', 'origin', 'gh-pages'); console.log('已推上 gh-pages，約一分鐘後生效：https://lectorlector.github.io/aeolus/'); }
fs.rmSync(dir, { recursive: true, force: true });
