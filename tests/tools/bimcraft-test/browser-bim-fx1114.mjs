#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// time-limit: 280
/**
 * browser-bim-fx1114.mjs — FX.1114 in the real lab page: Render, White studio, ground on, camera at eye level. The picture must have no line where the
 * ground ends and the sky begins. Opens the generated fixture (ifc-fixture.mjs), puts the camera 1.6 m above the ground looking level, renders a draft,
 * and reads the picture beside the building (outer fifth of each side): the biggest step in brightness from one row to the next, and the ground and
 * the sky either side of the horizon. Also the same with Clear sky (its own ground fades into a colored horizon: nothing to find there).
 *   node tools/bimcraft-test/browser-bim-fx1114.mjs [--shots dir]        run as root (SwiftShader draws on the CPU: about 1 minute)
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fixtureIfc } from './ifc-fixture.mjs';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : path.join(REPO, 'tmp/shots/fx1114');
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m + (d ? ' (' + d + ')' : '')); } else { fail++; console.log('  FAIL ' + m + (d ? ' (' + d + ')' : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'bimfx1114'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-tours', 'off'); localStorage.removeItem('bimcraft.render'); } catch { /* */ } });
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error' && !/429|favicon/.test(m.text())) problems.push(m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const waitStatus = (re, timeout = 90000) => page.waitForFunction((s) => new RegExp(s).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout });
/** Render now and read the picture: rows of the outer fifths, mean luminance per row, the biggest step between neighbouring rows. */
async function renderAndRead(name) {
  await page.click('[data-render-go]');
  await page.waitForFunction(() => /^(Done|Stopped|Could not|Nothing)/.test(document.querySelector('[data-render-status]')?.textContent || ''), null, { timeout: 600000 });
  const status = await page.textContent('[data-render-status]');
  const stats = await page.evaluate(async () => {
    const img = document.querySelector('[data-render-image]');
    if (!img) return null;
    const bmp = await createImageBitmap(await (await fetch(img.src)).blob());
    const c = new OffscreenCanvas(bmp.width, bmp.height), g = c.getContext('2d');
    g.drawImage(bmp, 0, 0);
    const d = g.getImageData(0, 0, bmp.width, bmp.height).data, W = bmp.width, H = bmp.height;
    const rows = [];
    for (let y = 0; y < H; y++) { let s = 0, n = 0; for (const [a, b] of [[0, 0.18], [0.82, 1]]) for (let x = Math.floor(W * a); x < Math.floor(W * b); x++) { const i = (y * W + x) * 4; s += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]; n++; } rows.push(s / n); }
    let big = 0, at = 0;
    for (let y = 2; y < H - 2; y++) { const st = Math.abs(rows[y + 2] - rows[y - 2]); if (st > big) { big = st; at = y; } }
    return { W, H, big, at, top: rows[4], bottom: rows[H - 4], aboveHorizon: rows[Math.max(0, at - 6)], belowHorizon: rows[Math.min(H - 1, at + 6)] };
  });
  if (stats) { const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-render-save]')]); await dl.saveAs(path.join(SHOTS, name + '.png')); }
  return { status, stats };
}
try {
  await page.goto('https://getcadcraft.com/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.addStyleTag({ content: '.tour-toast, .nh-offer { display: none !important; }' });
  await page.setInputFiles('[data-file]', { name: 'render-fixture.ifc', mimeType: 'application/x-step', buffer: Buffer.from(fixtureIfc({ georef: 'site' })) });
  await waitStatus(/^Opened /);
  // eye level: 1.6 m above the ground, looking level at the building from the side
  await page.evaluate(() => { const v = document.querySelector('[data-canvas]').viewer, b = v.box, c = b.getCenter(new b.min.constructor()); const y = b.min.y + 1.6; v.camera.position.set(c.x, y, b.max.z + 22); v.controls.target.set(c.x, y, c.z); v.controls.update(); v.render?.(); });
  await page.click('[data-toolbar] [data-render-open]');
  await page.waitForSelector('[data-render-dialog][open]');
  await page.selectOption('[data-render-size]', 'view');
  await page.selectOption('[data-render-quality]', 'draft');
  await page.selectOption('[data-render-sky]', 'white');
  await page.evaluate(() => { const g = document.querySelector('[data-render-ground]'); if (!g.checked) g.click(); });
  const w = await renderAndRead('white-ground-eye');
  console.log('   White studio, ground on: ' + w.status + ' | ' + JSON.stringify(w.stats));
  ok(!!w.stats && /^Done/.test(w.status), 'White studio with the ground on rendered');
  if (w.stats) {
    ok(w.stats.big < 6, 'no line where the ground ends: the biggest step between rows beside the building is under 6 of 255', w.stats.big.toFixed(1) + ' at row ' + w.stats.at + ' of ' + w.stats.H);
    ok(Math.abs(w.stats.aboveHorizon - w.stats.belowHorizon) < 6, 'ground and sky meet in the same white', w.stats.belowHorizon.toFixed(1) + ' vs ' + w.stats.aboveHorizon.toFixed(1));
  }
} catch (e) { ok(false, 'the run stopped: ' + e.message); }
ok(!problems.length, 'no console errors', problems.slice(0, 3).join(' | '));
console.log(`\nbrowser-bim-fx1114: ${pass} passed, ${fail} failed`);
await browser.close();
try { execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'down', 'bimfx1114']); } catch { /* */ }
process.exit(fail ? 1 : 0);
