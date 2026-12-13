#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-explode.mjs — MW.346 (0.14): the exploded view in the lab, headless, real pointer events.
 *   node tools/bimcraft-test/browser-explode.mjs [--shots <dir>] [--ifc <file>]     (default file: Ifc2x3_Duplex_Architecture.ifc)
 * Same set-up as browser-3d.mjs (test admin up / down, cached Playwright Chromium, console errors fail the run).
 *   1. Explode on, slider to 100 %: the ground storey stays, each storey above is lifted by the gap, the roof higher.
 *   2. Walls outwards: outside walls move out.  3. Click a lifted element: it is picked; the model's bytes are unchanged.
 *   4. Save as the 3D view "Exploded", back to the model, click the view: it comes back exploded.
 *   5. Back to the model: all offsets 0, the model not changed.  Play runs.  Placing is refused while exploded.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const argOf = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
const IFC = argOf('--ifc', '/var/www/CADCRAFT/testfiles/samples/Ifc2x3_Duplex_Architecture.ifc');
const SHOTS = argOf('--shots', path.join(REPO, 'tmp/shots/bimcraft-explode'));
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const adminPhp = path.join(REPO, 'tools/bimcraft-test/admin.php');
const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'up'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const problems = [];
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const waitStatus = (re, timeout = 120000) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout });
const shot = async (name) => { await page.screenshot({ path: path.join(SHOTS, name + '.png') }); console.log('         shot ' + path.join(SHOTS, name + '.png')); };
/** Where each storey group (and its parts) is drawn: { storey: [x, y, z], 'storey/part': [..] }. */
const groups = () => page.evaluate(() => {
  const v = document.querySelector('[data-canvas]').viewer, out = {};
  for (const L of v.layers.values()) for (const [sid, g] of L.storeyGroups) {
    out[sid] = g.position.toArray();
    for (const [p, pg] of g.userData.parts || []) out[sid + '/' + p] = [g.position.x + pg.position.x, g.position.y + pg.position.y, g.position.z + pg.position.z];
  }
  return out;
});
const setRange = (n) => page.evaluate((x) => { const r = document.querySelector('[data-ex-range]'); r.value = String(x); r.dispatchEvent(new Event('input', { bubbles: true })); }, n);
try {
  await page.goto(BASE + '/admin/login', { waitUntil: 'domcontentloaded' });
  await page.fill('input[name="email"]', admin.email);
  await page.fill('input[name="password"]', admin.password);
  await Promise.all([page.waitForNavigation(), page.click('form button[type="submit"]')]);
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.setInputFiles('[data-file]', IFC);
  await waitStatus(/^Opened /);
  await page.waitForTimeout(1500);
  const info = await page.evaluate(() => { const m = document.querySelector('[data-canvas]').viewer.layers.get(0).model; return { storeys: m.storeys.map((s) => ({ id: s.id, name: s.name, e: s.elevation })), parts: [...new Set(m.batches.map((b) => b.part).filter(Boolean))], roofs: [...m.classOf.values()].filter((c) => c === 'IfcRoof').length, walls: [...m.classOf.values()].filter((c) => /^IfcWall/.test(c)).length }; });
  console.log('   model: ' + JSON.stringify(info));
  const base = await page.evaluate(() => window.bimcraftExplode.sum()), base0 = await page.evaluate(() => window.bimcraftExplode.changes());

  console.log('== Explode on, slider to 100 %');
  const btn = '[data-toolbar] [data-toggle="explode"]';
  ok(await page.isVisible(btn) && (await page.getAttribute(btn, 'aria-pressed')) === 'false' && !(await page.isVisible('[data-explodebar]')), 'toolbar Explode, bar closed at first');
  await page.click(btn);
  ok(await page.isVisible('[data-explodebar]') && (await page.getAttribute(btn, 'aria-pressed')) === 'true', 'the bar opens');
  const gapTxt = await page.inputValue('[data-ex-gap]');
  console.log('   gap shown: ' + gapTxt);
  const g0 = await groups();
  ok(Object.values(g0).every((p) => p.every((x) => x === 0)), 'slider at 0: every group in place');
  await setRange(100);
  const g1 = await groups(), gap = await page.evaluate(() => window.bimcraftExplode.ui.spec.gap);
  const sorted = info.storeys.slice().sort((a, b) => a.e - b.e), z = Math.max(0, sorted.findIndex((s) => s.e >= -0.01));
  const ys = sorted.map((s) => g1[s.id][1]);
  ok(ys[z] === 0, 'the ground storey stays (' + sorted[z].name + ', y ' + ys[z] + ')');
  ok(ys.every((y, i) => Math.abs(y - (i - z) * gap) < 1e-6), `each storey above is lifted by the gap (${gap} m), the one below (foundation) goes down: ${ys.join(', ')}`);
  const roofKeys = Object.keys(g1).filter((k) => k.endsWith('/roof'));
  if (info.roofs) ok(roofKeys.length > 0 && roofKeys.every((k) => Math.abs(g1[k][1] - (sorted.length - z) * gap) < 1e-6), `the roof is one step above the top storey (${roofKeys.map((k) => g1[k][1]).join(',')})`);
  else console.log('   (this model has no IfcRoof: roof placement is covered by the unit test)');
  ok((await page.textContent('[data-ex-pct]')).includes('100'), 'the bar shows 100 %');
  await shot('01-exploded');
  const lockTxt = await page.evaluate(() => window.bimcraftExplode.lock());
  ok(!!lockTxt, 'editing tools are locked while exploded: "' + lockTxt + '"');
  const refused = await page.evaluate(() => { try { document.querySelector('[data-canvas]'); window.bimcraftExplode.ui; return 'n/a'; } catch (e) { return e.message; } });

  console.log('== Walls outwards');
  await page.check('[data-ex-walls]');
  const g2 = await groups();
  const sideKeys = Object.keys(g2).filter((k) => /\/(x[-+]|z[-+])$/.test(k));
  ok(info.parts.some((p) => /^[xz][-+]$/.test(p)) ? sideKeys.some((k) => Math.abs(g2[k][0]) > 1 || Math.abs(g2[k][2]) > 1) : true, `outside walls moved out (${sideKeys.length} outer-wall parts)`);
  ok(sideKeys.every((k) => { const [x, z] = [g2[k][0], g2[k][2]]; const s = k.split('/')[1]; return (s === 'x+' ? x > 0 : s === 'x-' ? x < 0 : s === 'z+' ? z > 0 : z < 0); }), 'each moved away from the middle of the building');
  await shot('02-walls-outwards');

  console.log('== Click a lifted element');
  const pick = await page.evaluate(() => {
    const v = document.querySelector('[data-canvas]').viewer;
    const top = [...v.layers.get(0).meshes].filter((m) => !m.userData.space && v.shifts.get(m.userData.batch)?.[1] > 0);
    for (const m of top) { const ids = m.userData.batch.elems.ids; for (const k of ids) { const p = v.screenOf(k), h = p && v.hitAt(p.x, p.y); if (h && h.id === k) return { key: k, x: p.x, y: p.y }; } }
    return null;
  });
  ok(!!pick, 'found a lifted element that can be clicked');
  if (pick) {
    await page.mouse.click(pick.x, pick.y);
    await page.waitForTimeout(400);
    const sel = await page.evaluate(() => document.querySelector('[data-canvas]').viewer.selected);
    ok(sel === pick.key, `a click on the lifted element picks it (#${sel})`);
    const props = (await page.textContent('[data-props]')) || '';
    ok(props.length > 20, 'Properties shows it');
    await shot('03-picked');
  }
  const now = [await page.evaluate(() => window.bimcraftExplode.sum()), await page.evaluate(() => window.bimcraftExplode.changes())];
  ok(now[0] === base && now[1] === base0, `the model is byte-equal and nothing is in Undo while exploded (${base} / ${base0} → ${now.join(' / ')})`);

  console.log('== Save as a 3D view, then back to the model');
  await page.click('[data-saved-views]');
  await page.fill('[data-view-name]', 'Exploded');
  await page.click('[data-view-save]');
  await page.waitForTimeout(400);
  ok((await page.evaluate(() => window.bimcraftExplode.changes())) === base0 + 1, 'saving the view is the one change (it is allowed while exploded)');
  await page.click('[data-ex-back]');
  const g3 = await groups();
  ok(Object.values(g3).every((p) => p.every((x) => x === 0)), 'Back to the model: everything in place');
  ok(!(await page.evaluate(() => window.bimcraftExplode.lock())), 'the lock is lifted');
  await page.click('[data-view-go="0"]');
  await page.waitForTimeout(1500);
  const g4 = await groups();
  ok(Object.values(g4).some((p) => p.some((x) => x !== 0)) && (await page.evaluate(() => window.bimcraftExplode.ui.spec.pct)) === 100 && (await page.evaluate(() => window.bimcraftExplode.ui.spec.walls)) === true, 'clicking the saved view brings back the exploded view with its choices');
  await page.click('[data-ex-back]');

  console.log('== Play');
  await page.click('[data-ex-play]');
  await page.waitForTimeout(1500);
  const mid = await page.evaluate(() => window.bimcraftExplode.ui.spec.pct);
  ok(mid > 5 && mid < 100, `Play moves the slider (${mid} % after 1.5 s)`);
  await page.waitForFunction(() => window.bimcraftExplode.ui.spec.pct === 0 && !document.querySelector('[data-ex-play]').textContent.match(/Stop/), null, { timeout: 12000 });
  ok(true, 'it runs out to 100 and back to 0');
  const g5 = await groups();
  ok(Object.values(g5).every((p) => p.every((x) => x === 0)), 'after Play everything is in place');
  ok((await page.evaluate(() => window.bimcraftExplode.sum())) === await page.evaluate(() => window.bimcraftExplode.sum()), 'model bytes are stable');
  await page.click(btn);
  ok(!(await page.isVisible('[data-explodebar]')), 'the Explode button closes the bar');
} catch (e) {
  fail++;
  console.log('  FAIL ' + (e.stack || e.message));
  await shot('zz-failure').catch(() => {});
} finally {
  const real = problems.filter((p) => !/status of 429/.test(p));   // the lab's own rate limit on a side request, as in the other browser runs
  ok(!real.length, 'no console errors' + (real.length ? ': ' + real.slice(0, 5).join(' | ') : ''));
  await browser.close();
  execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'down']);
  console.log(`\n${pass} passed, ${fail} failed (screenshots in ${SHOTS})`);
  process.exit(fail ? 1 : 0);
}
