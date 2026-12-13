#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-pass163-b.mjs — CivilCraft 0.12, lab pass 163 fixes in headless Chromium at https://getcadcraft.com/lab/civilcraft:
 *   Bug 3 (#2167): "Add a clip boundary for this object" (a pad's Properties): the form that asks for the shape (the one that
 *     overlaps the pad listed first), the clip cuts that one pad in the plan, the surface, the contours and the earthwork, says
 *     what it did, a shape that misses the pad is flagged, undo takes it back.
 *   Bug 4 (#2116): a terrain template (topsoil) on a pad: with "Volumes measured to" the bottom surface the section table and the
 *     earthwork totals run to the bottom of the layer; the top surface is as before.
 * Run as root; minted session (tag sg2167).   flock /var/lock/cadcraft-browser.lock timeout 600 node tools/civilcraft-test/browser-pass163-b.mjs
 * Shots in tmp/shots/civilcraft-pass163-b/.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const SHOTS = path.join(REPO, 'tmp/shots/civilcraft-pass163-b');
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 600) : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = (cmd) => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), cmd, 'sg2167'], { encoding: 'utf8' }) || '{}');

const sq = (x0, y0, x1, y1) => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
const points = [];
{ let n = 1; for (let x = 0; x <= 200; x += 10) for (let y = 0; y <= 160; y += 10) points.push([String(n++), x, y, 100, 'G']); }
// "Far" is the FIRST closed shape in the list and does not touch the pad: the old button took it and nothing visibly happened
const FILE = JSON.stringify({ format: 'civilcraft-project', version: 1, name: 'pass163b', units: 'ft', points, seq: 900,
  features: [{ id: 'f0', name: 'Far shed', pts: sq(150, 120, 160, 130).map((q) => ({ ...q, z: 100 })), closed: true, use: 'off', daylight: false, cut: 2, fill: 2 },
    { id: 'f1', name: 'Tank', pts: sq(55, 55, 65, 65).map((q) => ({ ...q, z: 100 })), closed: true, use: 'off', daylight: false, cut: 2, fill: 2 }],
  alignments: [{ id: 'a1', name: 'Road', start: 0, pis: [{ x: 45, y: 60, r: 0 }, { x: 75, y: 60, r: 0 }], pvis: [], sampling: { step: 10, left: 40, right: 40, extra: [] }, corridor: null }],
  pads: [{ id: 'p1', name: 'Pad A', pts: sq(40, 40, 80, 80), z: 102, cut: 2, fill: 2 }, { id: 'p2', name: 'Pad B', pts: sq(120, 40, 160, 80), z: 104, cut: 2, fill: 2 }] });

admin('up');
const sess = admin('session');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); } catch { /* */ } });
  await ctx.addCookies([{ name: sess.name, value: sess.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/429/.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  page.on('dialog', (d) => d.accept());
  await page.goto(BASE + '/lab/civilcraft', { waitUntil: 'networkidle' });
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(150); }
  await page.waitForFunction(() => window.civilcraft?.project);
  await page.evaluate(async (f) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(f, 'pass163b.civilcraft.json'); }, FILE);
  await page.waitForFunction(() => window.civilcraft.project.state.pads.length === 2 && window.civilcraft.project.points.length > 50);
  await page.waitForTimeout(600);
  if (await page.$('.nh-offer [data-k="no"]')) { await page.click('.nh-offer [data-k="no"]'); await page.waitForTimeout(200); }
  const near = (a, b, e = 1e-3) => Number.isFinite(a) && Math.abs(a - b) <= e;
  const sel = (kind, id) => page.evaluate(([k, i]) => { document.activeElement?.blur?.(); window.civilcraft.select(k ? { kind: k, id: i } : null); }, [kind, id]).then(() => page.waitForTimeout(350));
  const zAt = (x, y) => page.evaluate(([x, y]) => window.civilcraft.project.graded().surface?.elevationAt(x, y) ?? null, [x, y]);
  const vols = () => page.evaluate(() => { const P = window.civilcraft.project; const v = P.volumes(1); return { fill: v.fill, cut: v.cut, net: v.net, rows: v.items.map((x) => [x.id, x.fill, !!x.clip]) }; });
  const contourLen = () => page.evaluate(() => { const p = window.civilcraft.project; return JSON.stringify(p.contours(p.graded().surface, 'fg')).length; });
  const undo = () => page.evaluate(() => window.civilcraft.project.undo()).then(() => page.waitForTimeout(500));

  console.log('\nBug 3 (#2167) — Add a clip boundary for this object');
  const z0 = await zAt(60, 60), zB0 = await zAt(130, 60);
  // volumes() ONCE, the first call after opening: the total must be the two rows (a Maglev miscompile of gridVolume once gave Pad A's fill only)
  const v0 = await vols(), c0 = await contourLen();
  ok(near(v0.fill, v0.rows.reduce((s, r) => s + r[1], 0), 1e-6) && v0.fill > 13000, 'the first volumes() after opening: total = the two rows', v0);
  ok(near(z0, 102) && near(await zAt(130, 60), 104), 'two pads, whole: Pad A 102, Pad B 104');
  await sel('pad', 'p1');
  ok(await page.locator('[data-mg-add-for="p1"]').count() === 1 && await page.locator('[data-mg-choose="p1"]').count() === 0, 'Pad A\'s Properties has the button; no form yet');
  await page.click('[data-mg-add-for="p1"]'); await page.waitForTimeout(500);
  ok(await page.locator('[data-mg-choose="p1"]').isVisible() && await page.getAttribute('[data-mg-add-for="p1"]', 'aria-expanded') === 'true', 'the button opens the form (shape, what it does, Add this clip)');
  ok(await page.evaluate(() => (window.civilcraft.project.state.merge?.clips || []).length) === 0, 'nothing is added until the form is confirmed');
  const opts = await page.locator('[data-mg-choose-shape="p1"] option').evaluateAll((o) => o.map((x) => [x.value, x.textContent, x.selected]));
  ok(opts[0][0] === 'feature:f1' && opts[0][2] && /overlaps it/.test(opts[0][1]) && opts.find((o) => o[0] === 'feature:f0') && /does not touch/.test(opts.find((o) => o[0] === 'feature:f0')[1]) && !opts.some((o) => o[0] === 'pad:p1'), 'the shape that overlaps Pad A (Tank) is first and chosen; the far shed is marked "does not touch it"; Pad A itself is not offered', opts);
  await page.locator('[data-mg-choose="p1"]').scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(SHOTS, '01-clip-form.png') });
  // a shape that misses the pad: the form says it would cut nothing, and adding it says so
  await page.selectOption('[data-mg-choose-shape="p1"]', 'feature:f0'); await page.waitForTimeout(400);
  ok(await page.locator('[data-mg-choose-apart="p1"]').count() === 1, 'the far shed chosen: the form says it would cut nothing');
  await page.click('[data-mg-choose-ok="p1"]'); await page.waitForTimeout(500);
  ok(/does not touch this object/.test(await page.evaluate(() => [...document.querySelectorAll('[data-status]')].map((x) => x.textContent).join(' '))) && near(await zAt(60, 60), 102), 'adding it says the shape does not touch the object; Pad A is whole');
  await undo();
  ok(await page.evaluate(() => (window.civilcraft.project.state.merge?.clips || []).length) === 0, 'undo takes that clip away');
  // the right one
  await sel('pad', 'p1');
  await page.click('[data-mg-add-for="p1"]'); await page.waitForTimeout(400);
  await page.click('[data-mg-choose-ok="p1"]'); await page.waitForTimeout(600);
  const clip = await page.evaluate(() => window.civilcraft.project.state.merge.clips[0]);
  ok(clip.shape.id === 'f1' && clip.mode === 'out' && clip.targets?.length === 1 && clip.targets[0] === 'p1', 'Add this clip: a clip from the Tank, cutting out, for Pad A only', clip);
  ok(near(await zAt(60, 60), 100) && near(await zAt(50, 60), 102) && near(await zAt(130, 60), 104), 'the surface: the ground (100) inside the tank, Pad A (102) round it, Pad B untouched (104)');
  const note = await page.locator('[data-mg-own-clips]').textContent();
  ok(/Clip 1/.test(note) && /100\.0 sq ft clipped away/.test(note), 'the pad\'s block says what it cut', note);
  const v1 = await vols(), c1 = await contourLen();
  ok(near(v0.fill - v1.fill, 200, 0.5) && near(v1.rows.reduce((s, r) => s + r[1], 0), v1.fill, 1e-6) && v1.rows.find((r) => r[0] === 'p1')[2], 'earthwork: 100 sq ft x 2 ft = 200 cu ft less fill, rows = total, Pad A\'s row marked clipped', { v0: v0.fill, v1: v1.fill });
  ok(c1 !== c0, 'the contours changed (the tank is cut out of the pad\'s contours)');
  await page.screenshot({ path: path.join(SHOTS, '02-pad-clipped.png') });
  await sel(null);
  await page.screenshot({ path: path.join(SHOTS, '03-plan-clipped.png') });
  // mode: keep inside, from the project's block
  await page.evaluate(() => window.civilcraft.command('surface-merge')); await page.waitForTimeout(500);
  await page.selectOption(`[data-mg-mode="${clip.id}"]`, 'in'); await page.waitForTimeout(400);
  await page.click('[data-ap="clips"] [data-ap-apply]'); await page.waitForTimeout(600);   // FX.1070: a change to an applied clip waits for Apply
  ok(near(await zAt(60, 60), 102) && near(await zAt(50, 60), 100) && near(await zAt(130, 60), 104), 'keep only inside: Pad A stands only inside the tank outline, Pad B untouched');
  ok(near((await vols()).rows.find((r) => r[0] === 'p1')[1], 200, 0.5), 'Pad A\'s row follows: 10 x 10 x 2 = 200 cu ft is all it fills')
  await undo();
  await undo();
  await undo();
  ok(await page.evaluate(() => (window.civilcraft.project.state.merge?.clips || []).length) === 0 && near(await zAt(60, 60), 102), 'undo (three: Apply of the mode, the waiting mode change, then the clip): Pad A whole, no clip');
  const v2 = await vols();
  ok(near(v2.fill, v0.fill, 1e-9), 'and the earthwork is back to the start (' + v2.fill.toFixed(1) + ')');
  // a corridor-free pad B: the same button for the other pad, other shape
  await sel('pad', 'p2');
  ok(await page.locator('[data-mg-add-for="p2"]').count() === 1, 'Pad B has the button too');

  console.log('\nBug 4 (#2116) — cut and fill to the bottom of the terrain template');
  // use the app's own command so the template is the default topsoil
  await page.evaluate(() => window.civilcraft.command('terrain-templates')); await page.waitForTimeout(400);
  await page.click('[data-tt-add]'); await page.waitForTimeout(500);
  const tt = await page.evaluate(() => window.civilcraft.project.state.terrainTemplates[0].id);
  await page.click(`[data-tt-shape-add="${tt}"]`); await page.waitForTimeout(300);   // FX.1070: a new template is a draft: shape row, shape, surface, then Apply
  await page.selectOption(`[data-tt-shape="${tt}"]`, 'pad:p1'); await page.waitForTimeout(300);
  await page.selectOption(`[data-tt-surface="${tt}"]`, 'fg'); await page.waitForTimeout(400);
  await page.click(`[data-tt="${tt}"] [data-ap-apply]`); await page.waitForTimeout(600);
  await page.evaluate(() => { window.civilcraft.project.setDisplay('secBasis', 'top'); });
  const vTop = await vols();
  await page.evaluate(() => { window.civilcraft.project.setDisplay('secBasis', 'bottom'); });
  const vBot = await vols();
  ok(near(vTop.fill - vBot.fill, 0.5 * 1600, 1) && near(vTop.cut, vBot.cut, 1e-6), 'earthwork: to the bottom of the 0.5 ft topsoil on Pad A the fill is 800 cu ft less (0.5 x 1600 sq ft)', { top: vTop.fill, bottom: vBot.fill });
  // the section view, bottom surface (the start)
  await page.evaluate(() => { window.civilcraft.project.setDisplay('secBasis', 'bottom'); window.civilcraft.sections.show(true, 'a1'); });
  await page.waitForTimeout(800);
  const readB = await page.locator('[data-sec-read]').textContent();
  const tot = (p) => page.evaluate((b) => { const P = window.civilcraft.project; P.setDisplay('secBasis', b); const s = P.sections(P.state.alignments[0]); return { fill: s.totals.fill, per: s.sections.map((x) => [x.fill, x.fillTop]) }; }, p);
  const sB = await tot('bottom'), sT = await tot('top');
  ok(near(sT.fill - sB.fill, 0.5 * 40 * 30, 1e-6) && sB.per.every((q) => near(q[1] - q[0], 20, 1e-9)), 'section table: to the bottom the volume over the 30 ft run is 600 cu ft less (0.5 x 40 wide x 30 long); each section 20 sq ft less', { sT, sB });
  await page.evaluate(() => window.civilcraft.project.setDisplay('secBasis', 'bottom')); await page.waitForTimeout(300);
  await page.selectOption('[data-sec-basis]', 'bottom'); await page.waitForTimeout(500);
  ok(await page.locator('[data-sec-basis]').inputValue() === 'bottom', 'the section view\'s "Volumes measured to" is the bottom surface', readB);
  await page.screenshot({ path: path.join(SHOTS, '04-section-bottom.png') });
  await page.selectOption('[data-sec-basis]', 'top'); await page.waitForTimeout(600);
  const readT = await page.locator('[data-sec-read]').textContent();
  ok(readT !== readB, 'switching to the top surface changes the totals read in the bar', [readB, readT]);
  await page.screenshot({ path: path.join(SHOTS, '05-section-top.png') });
  await page.selectOption('[data-sec-basis]', 'bottom'); await page.waitForTimeout(400);
  const vFinal = await vols();
  ok(near(vFinal.fill, vBot.fill, 1e-9), 'back to the bottom surface: the earthwork totals are the bottom ones again');

  console.log('\nA closed design feature line has the Merge and clip block (#2167)');
  await page.evaluate(() => window.civilcraft.project.change('design line', (s) => { s.features.push({ id: 'f9', name: 'Terrace', pts: [[20, 100], [50, 100], [50, 130], [20, 130]].map(([x, y]) => ({ x, y, z: 103 })), closed: true, use: 'design', daylight: false, cut: 2, fill: 2 }); }));
  await sel('feature', 'f9');
  ok(await page.locator('[data-mg-own="f9"]').count() === 1 && await page.locator('[data-mg-add-for="f9"]').count() === 1, 'the closed design line\'s Properties has Merge and clip with the per-object button');
  await page.click('[data-mg-add-for="f9"]'); await page.waitForTimeout(400);
  ok(await page.locator('[data-mg-choose="f9"]').isVisible(), 'the button opens the shape form for the line');
  await page.locator('[data-mg-own="f9"]').scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(SHOTS, '06-feature-merge-block.png') });

  ok(problems.length === 0, 'no console errors or page errors', problems);
} catch (e) { fail++; console.log('  FAIL script error: ' + e.stack); } finally { await browser.close(); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
