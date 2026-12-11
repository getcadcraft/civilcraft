// probe: rename an alignment with real keys under different conditions
import { execFileSync } from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = (cmd) => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), cmd, 'cp1206'], { encoding: 'utf8' }) || '{}');
const points = []; { let n = 1; for (let x = 0; x <= 200; x += 10) for (let y = 0; y <= 160; y += 10) points.push([String(n++), x, y, 100, 'G']); }
const FILE = JSON.stringify({ format: 'civilcraft-project', version: 1, name: 'cp1206', units: 'ft', points, seq: 900,
  alignments: [{ id: 'a1', name: 'Main St', start: 0, pis: [{ x: 10, y: 120, r: 0 }, { x: 80, y: 120, r: 60 }, { x: 110, y: 60, r: 40 }, { x: 190, y: 60, r: 0 }], pvis: [{ sta: 0, z: 100 }, { sta: 100, z: 103 }, { sta: 200, z: 100 }], corridor: { on: true } }, { id: 'a2', name: 'Ditch', start: 0, pis: [{ x: 10, y: 20 }, { x: 150, y: 30 }], pvis: [] }] });
admin('up'); const sess = admin('session');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  const ctx = await browser.newContext({ viewport: { width: +(process.env.W||1280), height: +(process.env.H||800) } });
  await ctx.addInitScript((w) => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); if (w) localStorage.setItem('cc-workspace', w); } catch {} }, process.env.WS || '');
  await ctx.addCookies([{ name: sess.name, value: sess.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.goto('https://getcadcraft.com/lab/civilcraft', { waitUntil: 'networkidle' });
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(150); }
  await page.waitForFunction(() => window.civilcraft?.project);
  await page.evaluate(async (f) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(f, 'cp1206.civilcraft.json'); }, FILE);
  await page.waitForFunction(() => window.civilcraft.project.points.length >= 300); await page.waitForTimeout(500);
  const nm = () => page.evaluate(() => window.civilcraft.project.state.alignments.map((a) => a.name).join('|'));
  const reset = async (id) => { await page.evaluate((i) => { const p = window.civilcraft.project; p.state.alignments[0].name = 'Main St'; p.state.alignments[1].name = 'Ditch'; window.civilcraft.select(null); window.civilcraft.select({ kind: 'alignment', id: i }); }, id); await page.waitForTimeout(400); };
  const attempt = async (label, delay, finish, text) => {
    const loc = page.locator('[data-props] [data-pg-row="name"]').first();
    await loc.click(); await page.keyboard.press('Control+a'); await page.keyboard.type(text, { delay });
    const during = await page.evaluate(() => document.activeElement?.value);
    if (finish === 'enter') await page.keyboard.press('Enter'); else if (finish === 'tab') await page.keyboard.press('Tab'); else if (finish === 'click') await page.mouse.click(400, 400);
    await page.waitForTimeout(500);
    console.log(label, '| typed:', JSON.stringify(text), '| in box:', JSON.stringify(during), '| names now:', await nm(), '| box:', await page.evaluate(() => document.querySelector('[data-props] [data-pg-row="name"]')?.value));
  };
  await reset('a1');
  const count = () => page.evaluate(() => window.civilcraft.project.state.alignments.length);
  const box = () => page.evaluate(() => document.querySelector('[data-props] [data-pg-row="name"]')?.value);
  const loc = page.locator('[data-props] [data-pg-row="name"]').first();
  await loc.click(); await page.keyboard.press('Control+a');
  for (const k of ['W','a','l','l','Backspace','Backspace','Delete','Home','Delete','Control+d','Control+c','Control+v','Control+z','Control+y','Escape']) { await page.keyboard.press(k); }
  console.log('after keys: alignments', await count(), '| box', await box(), '| sel', JSON.stringify(await page.evaluate(() => window.civilcraft.sel)), '| names', await nm());
  await loc.click().catch(() => {}); await page.keyboard.press('Control+a'); await page.keyboard.type('Zebra'); await page.keyboard.press('Enter'); await page.waitForTimeout(300);
  console.log('typed Zebra + Enter: names', await nm(), '| box', await box());
  await page.keyboard.press('Control+z'); await page.waitForTimeout(300);
  console.log('Ctrl+Z in box: names', await nm(), '| box', await box(), '| active', await page.evaluate(() => document.activeElement?.tagName));
  console.log('errors', errs.slice(0, 5));
} finally { await browser.close(); admin('down'); }
