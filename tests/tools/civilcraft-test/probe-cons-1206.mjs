import { execFileSync } from 'node:child_process';
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SHOTS = path.join(REPO, 'tmp/shots/msg1206-civil-review'); fs.mkdirSync(SHOTS, { recursive: true });
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = (cmd) => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), cmd, 'cr1206'], { encoding: 'utf8' }) || '{}');
const points = []; { let n = 1; for (let x = 0; x <= 200; x += 10) for (let y = 0; y <= 160; y += 10) points.push([String(n++), x, y, 100, 'G']); }
const many = []; for (let i = 0; i <= 60; i++) many.push({ x: 10 + i * 3, y: 20 + 8 * Math.sin(i / 4), z: 100 });
const FILE = JSON.stringify({ format: 'civilcraft-project', version: 1, name: 'cr1206', units: 'ft', points, seq: 900, features: [
  { id: 'f1', name: 'Open long', pts: [{ x: 5, y: 150, z: 99 }, { x: 195, y: 150, z: 99 }], closed: false, use: 'off', construction: true, was: 'eg', cut: 2, fill: 3 },
  { id: 'f2', name: 'Closed box', pts: [{ x: 100, y: 60, z: 102 }, { x: 140, y: 60, z: 102 }, { x: 140, y: 100, z: 102 }, { x: 100, y: 100, z: 102 }], closed: true, use: 'off', construction: true, was: 'design', cut: 2, fill: 3 },
  { id: 'f3', name: 'Many vertices', pts: many, closed: false, use: 'off', construction: true, was: 'eg', cut: 2, fill: 3 },
  { id: 'f4', name: 'Curve', pts: [{ x: 20, y: 80, z: 100 }, { x: 60, y: 80, z: 100, b: 0.5 }, { x: 60, y: 120, z: 100 }], closed: false, use: 'off', construction: true, was: 'eg', cut: 2, fill: 3 }] });
admin('up'); const sess = admin('session');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); } catch {} });
  await ctx.addCookies([{ name: sess.name, value: sess.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('pageerror', e.message));
  await page.goto('https://getcadcraft.com/lab/civilcraft', { waitUntil: 'networkidle' });
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(150); }
  await page.waitForFunction(() => window.civilcraft?.project);
  await page.evaluate(async (f) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(f, 'cr1206.civilcraft.json'); }, FILE);
  await page.waitForFunction(() => window.civilcraft.project.points.length >= 300); await page.waitForTimeout(500);
  if (await page.$('.nh-offer [data-k="no"]')) { await page.click('.nh-offer [data-k="no"]'); await page.waitForTimeout(200); }
  await page.evaluate(() => window.civilcraft.command('fit')); await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(SHOTS, 'p1-' + (process.argv[2] || 'x') + '-fit.png') });
  console.log(JSON.stringify(await page.evaluate(() => window.civilcraft.view.src.scene(0.01).items.filter((i) => i.layer === 'C-GRAD-CONS').map((i) => [i.pts.length, i.closed, i.dashed]))));
} finally { await browser.close(); admin('down'); }
