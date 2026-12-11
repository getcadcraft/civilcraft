// probe: screenshot of the alignment Properties, scrolled through, at a given size (standard layout)
import { execFileSync } from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = (cmd) => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), cmd, 'cp1206'], { encoding: 'utf8' }) || '{}');
const points = []; { let n = 1; for (let x = 0; x <= 200; x += 10) for (let y = 0; y <= 160; y += 10) points.push([String(n++), x, y, 100, 'G']); }
const FILE = JSON.stringify({ format: 'civilcraft-project', version: 1, name: 'cp1206', units: 'ft', points, seq: 900,
  alignments: [{ id: 'a1', name: 'Main St', start: 0, pis: [{ x: 10, y: 120, r: 0 }, { x: 80, y: 120, r: 60 }, { x: 110, y: 60, r: 40 }, { x: 190, y: 60, r: 0 }], pvis: [{ sta: 0, z: 100 }, { sta: 100, z: 103 }, { sta: 200, z: 100 }], corridor: { on: true } }] });
admin('up'); const sess = admin('session');
const W = +(process.env.W || 1366), H = +(process.env.H || 768), OUT = process.env.OUT || 'p1-scroll';
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  const ctx = await browser.newContext({ viewport: { width: W, height: H } });
  await ctx.addInitScript((w) => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); if (w) localStorage.setItem('cc-workspace', w); } catch {} }, process.env.WS || '');
  await ctx.addCookies([{ name: sess.name, value: sess.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  const page = await ctx.newPage();
  await page.goto('https://getcadcraft.com/lab/civilcraft', { waitUntil: 'networkidle' });
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(150); }
  await page.waitForFunction(() => window.civilcraft?.project);
  await page.evaluate(async (f) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(f, 'cp1206.civilcraft.json'); }, FILE);
  await page.waitForFunction(() => window.civilcraft.project.points.length >= 300); await page.waitForTimeout(500);
  await page.evaluate(() => window.civilcraft.select({ kind: 'alignment', id: 'a1' })); await page.waitForTimeout(500);
  for (const [i, y] of (process.env.YS || '0,600,1200,1800').split(',').map(Number).entries()) {
    await page.evaluate((y) => { for (let n = document.querySelector('[data-props]'); n && n !== document.body; n = n.parentElement) { if (/(auto|scroll)/.test(getComputedStyle(n).overflowY) && n.scrollHeight > n.clientHeight + 1) { n.scrollTop = y; break; } } }, y);
    await page.waitForTimeout(250); await page.screenshot({ path: path.join(REPO, 'tmp/shots/msg1206-civil-profiles', OUT + i + '.png') });
  }
} finally { await browser.close(); admin('down'); }
