#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-wood-joint.mjs — Wood joint (0.13 MW.106), headless Chromium at /lab/modelcraft:
 *   1  a rail end against a leg side, Mortise and tenon, shoulders 10, length 30: tenon on the rail, mortise in the leg, both closed
 *   2  one Undo brings both back
 *   3  Housing depth 6, a shelf end against a side
 *   4  Rebate at the top edge of the side (done), in the middle of the side (it says: housing)
 *   5  Through: the tenon is flush with the far face    6  gap 0.2: the mortise is 0.4 wider and higher
 *   7  boards apart, overlapping, not a solid, three selected: each refused in its own words    8  Swap
 * No console errors.   node tools/modelcraft-test/browser-wood-joint.mjs [--out <dir>]
 * Run as root. Shots in tmp/shots/wood-joint.
 */
/**
 * browser-wood-joint.mjs — Wood joint (0.13 MW.106), headless Chromium at /lab/modelcraft:
 *   1  two boxes apart, Wrap > Convex hull: one new group "Wrap", closed, the size of the selection, the boxes kept, one undo
 *   2  Box with margin 2: 4 larger each way, closed
 *   3  Keep the originals off: the selection is gone, the solid stands in its place; one undo brings everything back
 *   4  nothing selected, and a single flat face: said in words
 *   5  a group moved inside another group: the hull stands where the group is seen
 *   6  four cylinders at the corners of a rectangle: a block with round corners, flat sides whole faces
 * No console errors.   node tools/modelcraft-test/browser-wrap.mjs [--out <dir>]
 * Run as root. Shots in tmp/shots/wood-joint.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(arg('--out', path.join(REPO, 'tmp/shots/wood-joint')));
const STATE = path.join(REPO, 'tmp/skp-browser-state.json');
fs.mkdirSync(OUT, { recursive: true });

let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' — ' + d : '')); } };

const { chromium } = createRequire(path.join(REPO, 'tools/modelcraft-test/package.json'))('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const adminPhp = path.join(REPO, 'tools/modelcraft-test/admin.php');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

async function signedInContext(opts) {
  if (fs.existsSync(STATE)) {
    const c = await browser.newContext({ ...opts, storageState: STATE });
    const p = await c.newPage();
    const r = await p.goto(BASE + '/lab/modelcraft', { waitUntil: 'domcontentloaded' });
    const good = r && r.status() === 200 && p.url().includes('/lab/modelcraft');
    await p.close();
    if (good) return c;
    await c.close();
  }
  const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'up'], { encoding: 'utf8' }));
  const c = await browser.newContext(opts);
  const p = await c.newPage();
  await p.goto(BASE + '/admin/login', { waitUntil: 'domcontentloaded' });
  await p.fill('input[name="email"]', admin.email);
  await p.fill('input[name="password"]', admin.password);
  await Promise.all([p.waitForNavigation(), p.click('form button[type="submit"]')]);
  await c.storageState({ path: STATE });
  fs.chmodSync(STATE, 0o600);
  await p.close();
  return c;
}

const problems = [];
const imp = (page, re) => page.evaluate(async (re) => { const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports; window.__M = window.__M || {}; window.__M[re] = await import(Object.entries(map).find(([k]) => new RegExp(re).test(k))[1]); }, re);
const info = (page) => page.evaluate(() => {
  const M = window.__M['/modelcraft/dev/model\\.js'], m = window.modelcraft.model;
  return [...m.root.insts.entries()].map(([id, i]) => { const d = m.def(i.def), b = m.bbox(d, i.m), si = M.solidInfo(d), pr = M.solidProblems(d); return { id, name: d.name, size: [0, 1, 2].map((k) => +(b.max[k] - b.min[k]).toFixed(4)), min: b.min.map((v) => +v.toFixed(4)), closed: si.closed, vol: +Math.abs(si.volume).toFixed(9), faces: d.faces.size, bad: (pr.holes?.length || 0) + (pr.extra?.length || 0) + (pr.stray?.length || 0) }; });
});
const gone = (page) => page.waitForFunction(() => !document.querySelector('dialog[data-dialog="woodjoint"]'));
const run = async (page, sel) => {
  await page.evaluate((sel) => { window.modelcraft.host.path = []; window.modelcraft.host.setSel(sel); window.ccInput.run('edit.woodjoint'); }, sel);
  await page.waitForTimeout(700);
};
const open = async (page, sel) => { await run(page, sel); await page.waitForSelector('dialog[data-dialog="woodjoint"][open]'); };
const fill = async (page, name, v) => { await page.fill(`[data-wj="${name}"]`, v); };
const box = (page, lo, hi) => page.evaluate(([lo, hi]) => {
  const M = window.__M['/modelcraft/dev/model\\.js'];
  return window.modelcraft.model.change('board', (m) => {
    M.addPolygon(m.root, [[lo[0], lo[1], lo[2]], [hi[0], lo[1], lo[2]], [hi[0], hi[1], lo[2]], [lo[0], hi[1], lo[2]]], [0, 0, 1]); M.pushPull(m.root, [...m.root.faces.keys()].at(-1), hi[2] - lo[2]);
    return m.makeGroup(m.root, [...m.root.faces.keys()].map((f) => ({ t: 'f', id: f })), 'group');
  });
}, [lo, hi]);
const reset = (page, n) => page.evaluate((n) => { const m = window.modelcraft.model; while (m.undoStack.length > n) m.undo(); }, n);
const vols = async (page, ids) => { const a = await info(page); return ids.map((id) => a.find((o) => o.id === id)); };
const near = (a, b, t = 1e-8) => Math.abs(a - b) <= t;
const text = (page) => page.evaluate(() => document.body.innerText);
try {
  const ctx = await signedInContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US', ignoreHTTPSErrors: true, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/WebGL|GPU stall|GL_/i.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/modelcraft?space=model', { waitUntil: 'load' });
  await page.waitForFunction(() => window.modelcraft?.model && window.ccInput?.current(), null, { timeout: 60000 });
  await page.evaluate(() => window.ccInput.setStyle('modelcraft'));
  await imp(page, '/modelcraft/dev/model\\.js'); await imp(page, '/modelcraft/dev/vec\\.js');
  await page.evaluate(() => { window.modelcraft.model.units = 'mm'; });
  const N0 = await page.evaluate(() => window.modelcraft.model.undoStack.length);
  await page.evaluate(() => { document.querySelector('[data-hint]').hidden = true; });
  const RV = 0.3 * 0.04 * 0.09, LV = 0.09 * 0.09 * 0.7, T = 0.02 * 0.07 * 0.03;
  const rail = await box(page, [-0.3, -0.02, 0.1], [0, 0.02, 0.19]), leg = await box(page, [0, -0.045, 0], [0.09, 0.045, 0.7]);
  const sel = [rail, leg].map((id) => ({ t: 'i', id }));
  const N1 = await page.evaluate(() => window.modelcraft.model.undoStack.length);
  let [r0, l0] = await vols(page, [rail, leg]);
  ok(near(r0.vol, RV) && near(l0.vol, LV) && r0.closed && l0.closed, 'rail and leg drawn, closed, volumes as drawn');

  console.log('== 1: Mortise and tenon, shoulders 10, length 30');
  await open(page, sel);
  ok(/Rail|Group/.test(await page.textContent('[data-wj="who"]')) && /gets the tongue/.test(await page.textContent('[data-wj="who"]')), 'the window names the tongue board: ' + await page.textContent('[data-wj="who"]'));
  await fill(page, 'shoulders', '10 mm'); await fill(page, 'length', '30 mm');
  const line1 = await page.textContent('[data-wj="line"]');
  ok(/Tenon/.test(line1) && /30/.test(line1), 'the line says: ' + line1);
  ok(await page.evaluate(() => !!document.querySelector('[data-wj="pic"] [data-part="tenon"]') && !!document.querySelector('[data-wj="pic"] [data-part="pocket"]')), 'the picture shows the tenon and the pocket');
  await page.screenshot({ path: path.join(OUT, '01-dialog.png') });
  await page.click('[data-wj="apply"]'); await gone(page);
  let [r1, l1] = await vols(page, [rail, leg]);
  ok(r1 && l1, 'both boards are still there, same placements');
  ok(near(r1.vol, RV + T, 1e-7) && near(l1.vol, LV - T, 1e-7), `rail grew by ${(r1.vol - RV).toExponential(4)}, leg fell by ${(LV - l1.vol).toExponential(4)} (want ${T})`);
  ok(r1.closed && l1.closed && r1.bad === 0 && l1.bad === 0, 'both closed, Solid: Yes, no problems');
  ok(near(r1.min[0] + r1.size[0], 0.03, 1e-6), 'the tenon stands 30 into the leg: rail now ends at x = ' + (r1.min[0] + r1.size[0]).toFixed(5));
  ok(await page.evaluate((N) => window.modelcraft.model.undoStack.length === N + 1, N1), 'one undo step');
  ok(await page.evaluate((ids) => window.modelcraft.host.sel.length === 2 && ids.every((id) => window.modelcraft.host.sel.some((s) => s.id === id)), [rail, leg]), 'both boards are selected');
  ok(/Wood joint:/.test(await text(page)), 'a line is printed');
  await page.screenshot({ path: path.join(OUT, '02-done.png') });

  console.log('== 2: one Undo');
  await page.evaluate(() => window.modelcraft.model.undo());
  [r1, l1] = await vols(page, [rail, leg]);
  ok(near(r1.vol, RV) && near(l1.vol, LV) && near(r1.size[0], 0.3, 1e-9), 'both back as they were');

  console.log('== 6: gap 0.2');
  await open(page, sel);
  await fill(page, 'shoulders', '10 mm'); await fill(page, 'length', '30 mm'); await fill(page, 'gap', '0.2 mm');
  await page.click('[data-wj="apply"]'); await gone(page);
  [r1, l1] = await vols(page, [rail, leg]);
  ok(near(l1.vol, LV - 0.0204 * 0.0704 * 0.03, 1e-7) && near(r1.vol, RV + T, 1e-7), 'mortise 20.4 x 70.4 x 30, tenon 20 x 70 x 30');
  await page.evaluate(() => window.modelcraft.model.undo());

  console.log('== 5: Through');
  await open(page, sel);
  await fill(page, 'shoulders', '10 mm'); await page.check('[data-wj="through"]');
  ok(await page.evaluate(() => document.querySelector('[data-wj="length"]').closest('.mc-row').hidden), 'Through hides the length');
  await page.click('[data-wj="apply"]'); await gone(page);
  [r1, l1] = await vols(page, [rail, leg]);
  ok(near(r1.min[0] + r1.size[0], 0.09, 1e-6) && near(r1.vol, RV + 0.02 * 0.07 * 0.09, 1e-7) && near(l1.vol, LV - 0.02 * 0.07 * 0.09, 1e-7) && l1.closed, 'the tenon is flush with the far face (x = 0.09); the leg has a through hole');
  await page.evaluate(() => window.modelcraft.model.undo());

  console.log('== 8: Swap');
  await open(page, sel);
  await page.click('[data-wj="swap"]');
  ok(/does not fit|no flat end/.test(await page.textContent('[data-wj="err"]')) || /no flat end/.test(await page.textContent('[data-wj="err"]')), 'the leg cannot take the tongue, said in words: ' + await page.textContent('[data-wj="err"]'));
  await page.click('[data-key="cancel"]'); await gone(page);
  ok(await page.evaluate((N) => window.modelcraft.model.undoStack.length === N, N1), 'Cancel changes nothing');
  await reset(page, N0);

  console.log('== 3 and 4: housing and rebate');
  const SV = 0.018 * 0.3 * 0.7, HV = 0.018 * 0.26 * 0.006, SH = 0.3 * 0.26 * 0.018;
  const side = await box(page, [0, 0, 0], [0.018, 0.3, 0.7]), shelf = await box(page, [0.018, 0.02, 0.3], [0.318, 0.28, 0.318]);
  const NS = await page.evaluate(() => window.modelcraft.model.undoStack.length);
  const sel2 = [shelf, side].map((id) => ({ t: 'i', id }));
  await open(page, sel2);
  await page.selectOption('[data-wj="kind"]', 'housing'); await fill(page, 'depth', '6 mm');
  ok(/Housing/.test(await page.textContent('[data-wj="line"]')), 'the line says: ' + await page.textContent('[data-wj="line"]'));
  await page.click('[data-wj="apply"]'); await gone(page);
  let [sh1, sd1] = await vols(page, [shelf, side]);
  ok(near(sh1.vol, SH + HV, 1e-7) && near(sd1.vol, SV - HV, 1e-7) && sh1.closed && sd1.closed, `housing 6 deep: shelf 6 longer, side loses the groove (shelf ${sh1.vol} want ${SH + HV}; side ${sd1.vol} want ${SV - HV})`);
  console.log('   printed: ' + (await text(page)).split('\n').filter((l) => /Wood joint|could not be kept/.test(l)).slice(-2).join(' | '));
  await page.screenshot({ path: path.join(OUT, '03-housing.png') });
  await reset(page, NS);
  await open(page, sel2);
  await page.selectOption('[data-wj="kind"]', 'rebate'); await fill(page, 'depth', '6 mm');
  ok(/This is a housing/.test(await page.textContent('[data-wj="err"]')) && await page.evaluate(() => document.querySelector('[data-wj="apply"]').disabled), 'Rebate in the middle of the side says: ' + await page.textContent('[data-wj="err"]'));
  await page.click('[data-key="cancel"]'); await gone(page);
  await reset(page, N0);
  const side2 = await box(page, [0, 0, 0], [0.018, 0.3, 0.7]), top = await box(page, [0.018, 0.02, 0.682], [0.318, 0.28, 0.7]);
  const NT = await page.evaluate(() => window.modelcraft.model.undoStack.length);
  await open(page, [top, side2].map((id) => ({ t: 'i', id })));
  await page.selectOption('[data-wj="kind"]', 'rebate'); await fill(page, 'depth', '6 mm');
  await page.click('[data-wj="apply"]'); await gone(page);
  const [tp, sd2] = await vols(page, [top, side2]);
  ok(near(sd2.vol, SV - HV, 1e-7) && near(tp.vol, SH + HV, 1e-7) && sd2.closed && near(sd2.size[2], 0.7, 1e-9), `rebate at the top edge: notch in the top, side keeps its height (side ${sd2.vol} want ${SV - HV}; top ${tp.vol} want ${SH + HV}; h ${sd2.size[2]})`);
  await reset(page, N0);

  console.log('== 7: refusals');
  const say = async (sel, re, what) => { await run(page, sel); const dlg = await page.$('dialog[data-dialog="woodjoint"]'); const t = await text(page); ok(!dlg && re.test(t), what + (dlg ? ' (a dialog opened)' : '')); };
  const ra = await box(page, [-0.301, -0.02, 0.1], [-0.001, 0.02, 0.19]), lg = await box(page, [0, -0.045, 0], [0.09, 0.045, 0.7]);
  await say([ra, lg].map((id) => ({ t: 'i', id })), /do not touch on flat sides/, 'boards 1 mm apart: said');
  await reset(page, N0);
  const rb = await box(page, [-0.295, -0.02, 0.1], [0.005, 0.02, 0.19]), lg2 = await box(page, [0, -0.045, 0], [0.09, 0.045, 0.7]);
  await say([rb, lg2].map((id) => ({ t: 'i', id })), /already overlap/, 'boards overlapping: said');
  await reset(page, N0);
  const flat = await page.evaluate(() => {
    const M = window.__M['/modelcraft/dev/model\\.js'];
    return window.modelcraft.model.change('flat', (m) => { M.addPolygon(m.root, [[0, 5, 0], [1, 5, 0], [1, 6, 0], [0, 6, 0]], [0, 0, 1]); return m.makeGroup(m.root, [...m.root.faces.keys()].map((f) => ({ t: 'f', id: f })), 'group'); });
  });
  const lg3 = await box(page, [0, -0.045, 0], [0.09, 0.045, 0.7]);
  await say([flat, lg3].map((id) => ({ t: 'i', id })), /is not a closed solid/, 'a board that is not a solid: said');
  const lg4 = await box(page, [3, 0, 0], [3.1, 0.1, 0.1]);
  await say([flat, lg3, lg4].map((id) => ({ t: 'i', id })), /exactly two boards/, 'three selected: said');
  await say([{ t: 'i', id: lg3 }], /exactly two boards/, 'one selected: said');
  await page.screenshot({ path: path.join(OUT, '04-refused.png') });
  await reset(page, N0);
} catch (e) {
  fail++; console.log('  FAIL ' + (e.stack || e.message));
} finally {
  if (problems.length) { fail += problems.length; console.log('  FAIL console problems:\n    ' + problems.slice(0, 8).join('\n    ')); }
  await browser.close();
}
console.log(`\n${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
