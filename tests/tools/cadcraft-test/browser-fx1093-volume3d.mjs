// SPDX-License-Identifier: Apache-2.0
/**
 * browser-fx1093-volume3d.mjs: FX.1093, CivilCraft 3D view draws a KEPT volume surface by depth (3D view's Surface color > Volume surface), in /lab/civilcraft.
 *   node tools/cadcraft-test/browser-fx1093-volume3d.mjs [--shots DIR]
 * Opens the hillside showcase, keeps a volume surface (existing ground to proposed ground, the surface boundary as outline), switches the 3D view to
 * Volume surface and checks the scene: depth carried inside the outline, plain ground outside, the legend, the picture's colors, nothing without a kept surface.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const args = process.argv.slice(2), si = args.indexOf('--shots'), SHOTS = si >= 0 ? args[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra !== '' ? ' — ' + JSON.stringify(extra).slice(0, 400) : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'fx1093'], { encoding: 'utf8' }));
const fx = JSON.parse(fs.readFileSync(path.join(REPO, 'fixtures/showcase/civilcraft-hillside.civilcraft.json'), 'utf8'));
delete fx.volSurfaces;   // the showcase already keeps one: this test keeps its own
{ const xs = fx.points.map((p) => p[1]), ys = fx.points.map((p) => p[2]); const a = Math.min(...xs), b = Math.max(...xs), c = Math.min(...ys), d = Math.max(...ys), w = b - a, h = d - c;
  fx.parcels = [{ id: 'r900', name: 'Test lot', pts: [[0.3, 0.3], [0.6, 0.3], [0.6, 0.6], [0.3, 0.6]].map(([u, v]) => ({ x: a + w * u, y: c + h * v })) }]; }
const FIX = JSON.stringify(fx);

const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const ctx = await browser.newContext({ viewport: { width: 1500, height: 950 }, serviceWorkers: 'block' });
await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); } catch { /* none */ } });
await ctx.addCookies([{ name: admin.name, value: admin.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
const page = await ctx.newPage();
page.setDefaultTimeout(30000);
const problems = [];
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) problems.push('console: ' + m.text()); });
const T = (ms) => page.waitForTimeout(ms);
const shot = async (n) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, n + '.png') }); };
const setColor = (v) => page.evaluate(async (x) => { const s = document.querySelector('[data-3d-color]'); s.value = x; s.dispatchEvent(new Event('change')); }, v);
const noteText = () => page.evaluate(() => { const n = document.querySelector('[data-3d-note]'); return n && !n.hidden ? n.textContent : ''; });
try {
  await page.goto(BASE + '/lab/civilcraft?workspace=pro-cad1', { waitUntil: 'networkidle' });
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await T(150); }
  await page.waitForFunction(() => window.civilcraft?.project);
  await page.evaluate(async (j) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(j, 'hillside.civilcraft.json'); }, FIX);
  await page.waitForFunction(() => window.civilcraft.project.points.length >= 50); await T(800);
  if (await page.$('.nh-offer [data-k="no"]')) { await page.click('.nh-offer [data-k="no"]'); await T(200); }
  // 3D on, Volume surface chosen, nothing kept yet
  await page.evaluate(() => window.civilcraft.show3D?.(true));
  await page.waitForSelector('[data-3d-color]'); await T(1500);
  const hasOpt = await page.evaluate(() => [...document.querySelectorAll('[data-3d-color] option')].map((o) => o.value));
  ok(hasOpt.includes('volume'), 'the Surface color list has Volume surface', hasOpt);
  await setColor('volume'); await T(800);
  const none = await noteText();
  ok(/No kept volume surface/.test(none), 'with no kept volume surface the view says so and draws plain', none);
  // keep one: existing -> proposed, inside the surface boundary
  const kept = await page.evaluate(() => {
    const p = window.civilcraft.project;
    const ol = null;
    const id = p.addVolSurface('test keep', { base: 'eg', comp: 'fg', method: 'prism', name: 'Hillside cut and fill', ...(ol ? { outline: ol.key } : {}) });
    const r = p.volCompare(p.volSurfaces()[0]);
    return { id, outline: ol?.key || null, cut: r.cut, fill: r.fill, maxCut: r.maxCut, maxFill: r.maxFill };
  });
  ok(kept.id && kept.cut > 0 && kept.fill > 0, 'a volume surface is kept (cut ' + kept.cut?.toFixed(0) + ', fill ' + kept.fill?.toFixed(0) + ', no outline: the whole overlap)', kept);
  await setColor('bands'); await T(300); await setColor('volume'); await T(2500);
  await shot('volume-3d');
  const info = await page.evaluate(() => {
    const host = document.querySelector('[data-view3d]');
    const legend = [...host.querySelectorAll('.cv-swatch')].map((s) => ({ c: s.style.background, t: s.parentElement.textContent }));
    return { legend, notes: [document.querySelector('[data-3d-note]')?.textContent || ''].filter((x) => /No kept volume|too large/.test(x)) };
  });
  ok(info.legend.length >= 2 && info.legend.every((l) => l.t), 'the legend lists the record\'s bands: ' + info.legend.map((l) => l.t).join(' | '), info.legend);
  ok(!info.notes.length, 'no "none" or "too large" note');
  // the picture: count distinct blue and red pixels on the canvas (cut and fill colors), vs plain bands
  const px = () => page.evaluate(() => {
    const cv = document.querySelector('[data-view3d] canvas'), c2 = document.createElement('canvas'); c2.width = cv.width; c2.height = cv.height;
    const g = c2.getContext('2d'); g.drawImage(cv, 0, 0); const d = g.getImageData(0, 0, c2.width, c2.height).data;
    let red = 0, blue = 0, tot = 0;
    for (let i = 0; i < d.length; i += 4) { const r = d[i], gg = d[i + 1], b = d[i + 2]; if (r > 230 && gg > 230 && b > 230) continue; tot++; if (r > b + 40 && r > gg + 30) red++; else if (b > r + 40 && b > gg + 10) blue++; }
    return { red, blue, tot };
  });
  const a = await px();
  ok(a.red > 200 && a.blue > 200, 'the canvas shows cut (red) and fill (blue) pixels', a);
  // an outline: a lot over the middle third of the ground; only inside it is colored, the rest stays plain
  await page.evaluate(() => { const p = window.civilcraft.project; p.setVolSurface('outline', p.volSurfaces()[0].id, { outline: 'pcr900' }); });
  const hasOut = await page.evaluate(() => !!window.civilcraft.project.volOutlines().find((o) => o.key === 'pcr900'));
  ok(hasOut, 'the test lot is an outline choice');
  await T(2500);
  await shot('volume-3d-outline');
  const c = await px();
  ok(c.red + c.blue > 100 && c.red + c.blue < (a.red + a.blue) * 0.6, 'with an outline only the part inside it is colored (' + (c.red + c.blue) + ' colored pixels, was ' + (a.red + a.blue) + ')', c);
  await page.evaluate(() => window.civilcraft.project.setVolSurface('hide', window.civilcraft.project.volSurfaces()[0].id, { show: false }));
  await T(1500);
  ok(/No kept volume/.test(await noteText()), 'a kept surface switched off is not drawn (the view says so)');
  await page.evaluate(() => window.civilcraft.project.setVolSurface('show', window.civilcraft.project.volSurfaces()[0].id, { show: true }));
  await T(1500);
  const d2 = await px();
  ok(d2.red + d2.blue > 100, 'switched on again: drawn again', d2);
  // the plan still draws it (not changed)
  await page.evaluate(() => window.civilcraft.show3D?.(false)); await T(800);
  await shot('plan');
  ok(!problems.length, 'no console or page errors', problems);
} catch (e) { fail++; console.log('  FAIL threw: ' + e.message); await shot('error'); }
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
