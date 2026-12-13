#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-labelback.mjs — "Label background" for measurements (FX.715; request: the white rectangle behind a
 * measurement covers the linework under it). In a real (headless) browser against /lab: a length is drawn over the plan's
 * own lines, the Properties row is there and ticked, unticking it removes the patch (the plan's ink shows again where the
 * patch was) and lifts the value off the line, Undo brings it back, and the tool setting is remembered for the next length.
 *
 *   node tools/markupcraft-test/browser-labelback.mjs [--shots <dir>]
 * Signs in with the MarkupCraft test admin (admin.php; disabled again at the end).
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const PLAN = path.join(REPO, 'fixtures/pdf/kitchen-plan-sheet.pdf');
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== undefined ? '  → ' + JSON.stringify(d) : '')); } };

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const adminPhp = path.join(REPO, 'tools/markupcraft-test/admin.php');
const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'up'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addInitScript(() => { try { localStorage.setItem('markupcraft.author', JSON.stringify('Label Tester')); localStorage.setItem('cc-autofocus', 'off'); } catch { /* */ } });
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const dc = (fn, arg) => page.evaluate(fn, arg);
const row = (id) => page.locator(`[data-props] [data-pg-row="${id}"]`);
const marks = () => dc(() => window.markupcraft.store.all().map((m) => JSON.parse(JSON.stringify(m))));
const settle = async () => { await page.waitForTimeout(500); await dc(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); };

try {
  await page.goto(BASE + '/admin/login', { waitUntil: 'domcontentloaded' });
  await page.fill('input[name="email"]', admin.email);
  await page.fill('input[name="password"]', admin.password);
  await Promise.all([page.waitForNavigation(), page.click('form button[type="submit"]')]);
  await page.goto(BASE + '/lab/markupcraft?space=paper', { waitUntil: 'networkidle' });
  await dc(() => { try { const s = JSON.parse(localStorage.getItem('markupcraft.settings') || '{}'); if (s.styles) delete s.styles.measure; localStorage.setItem('markupcraft.settings', JSON.stringify(s)); } catch { /* */ } });
  await page.reload({ waitUntil: 'networkidle' });
  const rec = await page.waitForSelector('dialog[data-autosave-dialog][open]', { timeout: 3000 }).catch(() => null);
  if (rec) await page.click('[data-autosave-discard-all]');
  await page.setInputFiles('[data-file]', [PLAN]);
  await page.waitForFunction(() => window.markupcraft?.sheets.length >= 1 && window.markupcraft.view.page, null, { timeout: 30000 });
  await settle();
  const over = page.locator('[data-over]');
  const box = await over.boundingBox();
  const at = async (x, y) => { const [sx, sy] = await dc(([a, b]) => window.markupcraft.view.toScreen([a, b]), [x, y]); return [box.x + sx, box.y + sy]; };
  const drag = async (a, b) => { const [x0, y0] = await at(...a); const [x1, y1] = await at(...b); await page.mouse.move(x0, y0); await page.mouse.down(); await page.mouse.move(x1, y1, { steps: 6 }); await page.mouse.up(); };
  const click2 = async (a, b) => { const [x0, y0] = await at(...a); const [x1, y1] = await at(...b); await page.mouse.click(x0, y0); await page.mouse.move(x1, y1, { steps: 4 }); await page.mouse.click(x1, y1); };
  /** Share (0..1) of the screen columns across a page-space box whose pixels hold the measurement's blue line on the sheet canvas
   *  (markups are painted there): 1 = the line runs through unbroken, less = something (the paper patch) covers it. */
  const lineIn = (rect) => dc((r) => {
    const v = window.markupcraft.view, c = document.querySelector('[data-base]');
    const a = v.toScreen([r[0], r[1]]), b = v.toScreen([r[2], r[3]]);
    const x = Math.round(Math.min(a[0], b[0]) * v.dpr), y = Math.round(Math.min(a[1], b[1]) * v.dpr);
    const w = Math.max(1, Math.round(Math.abs(b[0] - a[0]) * v.dpr)), h = Math.max(1, Math.round(Math.abs(b[1] - a[1]) * v.dpr));
    const d = c.getContext('2d').getImageData(x, y, w, h).data;
    let cols = 0;
    for (let i = 0; i < w; i++) { let hit = false; for (let j = 0; j < h && !hit; j++) { const k = (j * w + i) * 4; hit = d[k + 2] > 150 && d[k] < 120 && d[k + 2] - d[k] > 80; } if (hit) cols++; }
    return cols / w;
  }, rect);

  // the kitchen plan, close up, so the value lands on the plan's own linework
  await dc(() => window.markupcraft.view.zoomTo([700, 950, 1260, 1420], 0.9));
  await settle();
  const A = [760, 1180], B = [1200, 1180];
  await dc(() => { const mc = window.markupcraft; mc.store.change('scale', (tx) => tx.setCalibration(mc.sheets[0].page.key, { mmPerPt: (25.4 / 72) * 48, unit: 'ft-in', label: '1/4" = 1\'-0"' })); });   // Measure asks for a scale first
  await dc(() => window.markupcraft.setTool('measure'));
  await page.waitForSelector('[data-props] .pg', { timeout: 8000 });
  ok(await row('labelBack').count() === 1 && await row('labelBack').isChecked(), 'Measure tool settings: "Label background" is there and ticked');
  await drag(A, B);
  if ((await marks()).length === 0) await click2(A, B);
  await settle();
  let ms = await marks();
  ok(ms.length === 1 && ms[0].type === 'measure', 'a length is drawn', ms.map((m) => m.type));
  ok(ms[0].style.labelBack === undefined, 'a new length keeps the background by default');
  const mid = [(ms[0].pts[0][0] + ms[0].pts[1][0]) / 2, (ms[0].pts[0][1] + ms[0].pts[1][1]) / 2];
  const patch = [mid[0] - 14, mid[1] - 1.5, mid[0] + 14, mid[1] + 1.5];   // a thin strip along the line, under the value
  await dc(() => window.markupcraft.setTool('select'));
  await page.mouse.click(...(await at(ms[0].pts[0][0] + 6, ms[0].pts[0][1])));
  await page.waitForSelector('[data-props] [data-pg-row="labelBack"]');
  const w0 = await lineIn(patch);
  ok(w0 < 0.8, 'with the background: the paper patch covers the line under the value', w0);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'labelback-1-on.png') });

  await row('labelBack').click();
  await settle();
  ms = await marks();
  ok(ms[0].style.labelBack === false, 'unticking the row sets labelBack false on the selected length', ms[0].style);
  const w1 = await lineIn(patch);
  ok(w1 > 0.98, 'the patch is gone: the line runs through, nothing covers the sheet there', w1);
  const b = await dc((id) => window.markupcraft.boundsOfId(id), ms[0].id);
  ok(b && (b[3] - b[1]) > 10, 'the value now sits beside the line (the markup is taller than the line and its ticks)', b);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'labelback-2-off.png') });

  await page.keyboard.press('Escape');
  await dc(() => window.markupcraft.store.undo());
  await settle();
  ok((await marks())[0].style.labelBack === undefined && await lineIn(patch) < 0.8, 'Undo brings the background back');

  // the tool remembers it
  await dc(() => window.markupcraft.setTool('measure'));
  await page.waitForSelector('[data-props] [data-pg-row="labelBack"]');
  await row('labelBack').click();
  await settle();
  ok(await dc(() => window.markupcraft.settings.styles.measure?.labelBack) === false, 'unticked with the tool picked: remembered as the Measure tool setting');
  const A2 = [760, 1100], B2 = [1200, 1100];
  const n0 = (await marks()).length;
  await drag(A2, B2);
  if ((await marks()).length === n0) await click2(A2, B2);
  await settle();
  ms = await marks();
  ok(ms.length === n0 + 1 && ms[ms.length - 1].style.labelBack === false, 'the next length is drawn with no background', ms.map((m) => m.style.labelBack));
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'labelback-3-next.png') });
  await dc(() => { try { const s = JSON.parse(localStorage.getItem('markupcraft.settings') || '{}'); if (s.styles) delete s.styles.measure; localStorage.setItem('markupcraft.settings', JSON.stringify(s)); } catch { /* */ } });
} finally {
  try { execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'down']); } catch {}
  await browser.close();
}
ok(problems.length === 0, 'no console errors' + (problems.length ? ': ' + problems.slice(0, 3).join(' | ') : ''));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
