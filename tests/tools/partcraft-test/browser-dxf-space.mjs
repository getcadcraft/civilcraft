#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-dxf-space.mjs — 0.15 on /lab/partcraft, real clicks: Import › Open DXF with Keep heights (curves in space in Surfaces),
 * Measure on them, Sweep along the polyline, Undo / Redo in one step, save and reopen; without the tick the flat sketch; a flat file
 * with no tick; one height; inches; a binary DXF with a spline.
 *   tools/gpu-remote/run.sh --session mw884 --lab -- tools/partcraft-test/browser-dxf-space.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(HERE, '../../tmp/shots/partcraft-dxf-space');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b, t = 1e-6) => Math.abs(a - b) <= t;

const dxf = (units, entities) => [[0, 'SECTION'], [2, 'HEADER'], [9, '$ACADVER'], [1, 'AC1015'], [9, '$INSUNITS'], [70, units], [0, 'ENDSEC'], [0, 'SECTION'], [2, 'ENTITIES'], ...entities, [0, 'ENDSEC'], [0, 'EOF']].map(([c, v]) => c + '\n' + v).join('\n') + '\n';
const V = (l, x, y, z) => [[0, 'VERTEX'], [8, l], [70, 32], [10, x], [20, y], [30, z]];
const P3 = (l, pts) => [[0, 'POLYLINE'], [8, l], [66, 1], [70, 8], [10, 0], [20, 0], [30, 0], ...pts.flatMap((p) => V(l, ...p)), [0, 'SEQEND']];
const L3 = (l, a, b) => [[0, 'LINE'], [8, l], [10, a[0]], [20, a[1]], [30, a[2]], [11, b[0]], [21, b[1]], [31, b[2]]];
const MAIN = [...P3('SCAN', [[0, 0, 0], [20, 0, 0], [20, 0, 20]]), ...L3('RAIL', [0, 0, 5], [10, 10, 15])];
/** An ASCII DXF as a binary one (AutoCAD Binary DXF: two-byte group codes, R13 on). */
const binary = async () => {
  const { textToBinaryDxf } = await import(path.resolve(HERE, '../../public_html/assets/apps/partcraft/dev/dxfread/dxf-binary.js'));
  const ctl = [[0, 0, 0], [10, 0, 5], [10, 10, 10], [0, 10, 15], [0, 20, 20]];
  return Buffer.from(textToBinaryDxf(dxf(4, [[0, 'SPLINE'], [8, 'SPL'], [70, 8], [71, 3], [72, 9], [73, 5], ...[0, 0, 0, 0, 0.5, 1, 1, 1, 1].map((k) => [40, k]), ...ctl.flatMap(([x, y, z]) => [[10, x], [20, y], [30, z]])])));
};

const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US' });
await ctx.addCookies(labCookie());
// no system file picker in a test browser: the app falls back to a file input, which the test can feed
await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); delete window.showOpenFilePicker; delete window.showSaveFilePicker; } catch { /* no storage */ } });
const page = await ctx.newPage();
page.setDefaultTimeout(60000);
const problems = [];
// a 429 is the lab host's rate limit on its account calls when many test runs share it, not the app
// a failed load is judged by its address (below): the console line has none
page.on('console', (m) => { if (m.type() === 'error' && !/^Failed to load resource/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('response', (r) => {
  if (r.status() < 400) return;
  console.log('  http ' + r.status() + ' ' + r.url().slice(0, 140));
  // 429: the lab host's rate limit on account calls; print3d has no words for every browser language
  if (r.status() !== 429 && !/addons\/print3d\/lang\//.test(r.url())) problems.push('http ' + r.status() + ' ' + r.url());
});
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));

const shot = (n) => page.screenshot({ path: path.join(OUT, n + '.png') });
const curves = () => page.evaluate(() => window.partcraft.part.studies?.nurbs?.items || []);
const features = () => page.evaluate(() => window.partcraft.part.features.map((f) => ({ type: f.type, plane: f.plane, d: f.d })));
const statusText = () => page.evaluate(() => document.querySelector('.pc-status, [data-status]')?.textContent || '');
const fresh = async () => {
  await page.goto(BASE + '/lab/partcraft', { waitUntil: 'load', timeout: 120000 });
  await page.waitForFunction(() => window.partcraft && window.partcraft.built, null, { timeout: 120000 });
  await page.evaluate(() => window.partcraft.built());
  await page.evaluate(async () => {
    const P = await import('/assets/apps/partcraft/dev/part.js');
    await window.partcraft.openText(P.toJSON(P.newPart('Heights')), 'Heights.partcraft.json');
    await window.partcraft.built();
  });
};
/** Import › Open DXF with real clicks; the file goes to the chooser. */
const openDxf = async (name, buffer) => {
  await page.click('[data-import-menu] > summary');
  const chooser = page.waitForEvent('filechooser');
  await page.click('[data-cmd="import-dxf"]');
  await (await chooser).setFiles({ name, mimeType: 'image/vnd.dxf', buffer: Buffer.from(buffer) });
  await page.waitForSelector('dialog[open] [data-dxf-import]');
};
const dialogText = (sel) => page.$eval('dialog[open] ' + sel, (e) => e.textContent).catch(() => null);
const head = () => page.$eval('dialog[open] #pc-ask-h', (e) => e.textContent);
const okLabel = () => page.$eval('dialog[open] button[data-key="ok"]', (e) => e.textContent);
const add = async () => { await page.click('dialog[open] button[data-key="ok"]'); await page.waitForTimeout(1500); };
const screenOf = (p) => page.evaluate((q) => {
  const v = window.partcraft.view, T = window.partcraft.host.THREE, r = v.canvas.getBoundingClientRect();
  const s = new T.Vector3(...q).project(v.camera);
  return [r.left + (s.x + 1) / 2 * r.width, r.top + (1 - s.y) / 2 * r.height];
}, p);
/** Measure (the M key), one click on the model point, what the card says. */
const measureAt = async (p) => {
  await page.keyboard.press('m');
  await page.waitForSelector('[data-measure]');
  const at = await screenOf(p);
  await page.mouse.move(at[0], at[1]);
  await page.mouse.click(at[0], at[1]);
  await page.waitForTimeout(500);
  const text = await page.$eval('[data-measure]', (c) => c.innerText.replace(/\s+/g, ' '));
  await shot('measure-' + p.join('_'));
  await page.click('[data-measure-close]');
  return text;
};
const endsOf = () => page.evaluate(async () => {
  const N = await import('/assets/apps/partcraft/dev/nurbs/index.js');
  return (window.partcraft.part.studies?.nurbs?.items || []).filter((i) => i.kind === 'curve').map((i) => { const e = N.curve.endsOf(i.curve); return { name: i.name, ends: [...e.start, ...e.end], len: N.curve.arcLength(i.curve) }; });
});

try {
  await fresh();
  console.log(await machine(page));

  // ---- 1: Keep heights
  await openDxf('scan.dxf', dxf(4, MAIN));
  ok(await page.$('dialog[open] [data-dxf-keep-heights]') !== null && !(await page.isChecked('dialog[open] [data-dxf-keep-heights]')), 'a file with heights offers Keep heights, unticked');
  ok(/as a sketch/.test(await head()) && (await okLabel()) === 'Add as a sketch', 'unticked, the dialog is the sketch one');
  await page.check('dialog[open] [data-dxf-keep-heights]');
  ok((await head()) === 'Open scan.dxf as curves in space' && (await okLabel()) === 'Add as curves in space', 'ticked: ' + (await head()) + ' / ' + (await okLabel()));
  ok(!(await page.isVisible('dialog[open] [data-dxf-plane]')), 'the plane choice is hidden');
  ok((await dialogText('[data-dxf-heights]')) === 'Heights from 0 to 20 mm.', 'height range: ' + (await dialogText('[data-dxf-heights]')));
  ok(/1 polyline/.test(await dialogText('[data-dxf-made]')) && /making 2 curves in space/.test(await dialogText('[data-dxf-made]')), await dialogText('[data-dxf-made]'));
  ok(!/sketch/i.test(await page.$eval('dialog[open] .pc-dxf-summary', (e) => e.textContent)), 'the summary does not call it a sketch');
  await shot('01-dialog');
  await add();
  let c = await endsOf();
  ok((await page.evaluate(() => window.partcraft.workspace)) === 'surfaces', 'the Surfaces workspace opened');
  ok(c.length === 2 && c[0].name === 'SCAN' && c[1].name === 'RAIL' && (await page.$$('[data-nurbs-panel] [data-nurbs-item]')).length === 2, 'two curves in the Surfaces list, named after their layers');
  ok(c.length === 2 && c[0].ends.every((v, i) => near(v, [0, 0, 0, 20, 0, 20][i])) && c[1].ends.every((v, i) => near(v, [0, 0, 5, 10, 10, 15][i])), 'ends at the typed coordinates');
  ok(!(await features()).some((f) => f.type === 'sketch'), 'no sketch was added');
  await shot('02-curves');

  // ---- Measure
  let m = await measureAt([20, 0, 12]);
  ok(/Curve SCAN/.test(m) && /40(\.0+)? mm/.test(m), 'Measure on the polyline: ' + m.slice(0, 160));
  // the Measure card floats over the upper left of the view and takes the click: the RAIL's clicks are put where the card is not
  const clear = async (a, b) => {
    await page.keyboard.press('m'); await page.waitForSelector('[data-measure]');
    const card = await page.$eval('[data-measure]', (c) => { const r = c.getBoundingClientRect(); return [r.left - 16, r.top - 16, r.right + 16, r.bottom + 16]; });
    await page.click('[data-measure-close]');
    for (let k = 0; k <= 20; k++) {
      const q = a.map((v, i) => v + (b[i] - v) * k / 20), at = await screenOf(q);
      if (!(at[0] > card[0] && at[0] < card[2] && at[1] > card[1] && at[1] < card[3])) return q;
    }
    return a;
  };
  const onRail = await clear([0, 0, 5], [10, 10, 15]);
  m = await measureAt(onRail);
  ok(/Curve RAIL/.test(m) && /17\.32\d* mm/.test(m), 'Measure on the line at ' + onRail.map((v) => v.toFixed(1)) + ': ' + m.slice(0, 160));
  m = await measureAt([0, 0, 5]);
  ok(/Curve RAIL/.test(m) && /\b0(\.0+)?[ ,;]+0(\.0+)?[ ,;]+5(\.0+)?/.test(m), 'Measure on its end (0, 0, 5): ' + m.slice(0, 200));

  // ---- 2: Undo, Redo, Sweep, save and reopen
  await page.click('[data-nurbs-undo]');
  await page.waitForTimeout(600);
  ok((await curves()).length === 0, 'one Undo in Surfaces removes both curves');
  await page.click('[data-nurbs-redo]');
  await page.waitForTimeout(600);
  ok((await curves()).length === 2, 'Redo brings both back');
  // a circle of radius 2 across the first straight, swept along the polyline
  await page.click('[data-nurbs-start="curve.formula"]');
  const setOpt = async (n, v) => { await page.fill(`[data-nurbs-opt="${n}"]`, v); await page.press(`[data-nurbs-opt="${n}"]`, 'Tab'); };
  await setOpt('x', '0'); await setOpt('y', '2*cos(t)'); await setOpt('z', '2*sin(t)'); await setOpt('t0', '0'); await setOpt('t1', '2*pi');
  await page.click('[data-nurbs-run]');
  await page.waitForFunction(() => window.partcraft.part.studies.nurbs.items.length === 3);
  let items = await curves();
  await page.click('[data-nurbs-start="surface.sweep1"]');
  await page.click(`[data-nurbs-pick="${items[2].id}"]`);
  await page.click(`[data-nurbs-pick="${items[0].id}"]`);
  await page.click('[data-nurbs-run]');
  await page.waitForFunction(() => window.partcraft.part.studies.nurbs.items.some((i) => i.kind === 'surface'), null, { timeout: 90000 });
  ok(true, 'Sweep along the polyline curve made a surface');
  await shot('03-sweep');
  await page.evaluate(async () => {
    const P = await import('/assets/apps/partcraft/dev/part.js');
    const text = P.toJSON(window.partcraft.part);
    await window.partcraft.openText(P.toJSON(P.newPart('Other')), 'Other.partcraft.json');
    window.__saved = text;
  });
  ok((await curves()).length === 0, 'another part has none of them');
  await page.evaluate(async () => { await window.partcraft.openText(window.__saved, 'Heights.partcraft.json'); await window.partcraft.built(); });
  c = await endsOf();
  ok(c.length === 3 && near(c[0].len, 40) && near(c[1].len, Math.sqrt(300)) && (await curves()).length === 4, 'saved and reopened: the curves and the sweep are kept');

  // ---- 3: without the tick, the flat sketch; a flat file; one height
  await fresh();
  await openDxf('scan.dxf', dxf(4, MAIN));
  ok(/Comes in: 1 line\./.test(await dialogText('[data-dxf-made]')) && /POLYLINE_3D/.test(await dialogText('[data-dxf-skipped]')), 'unticked: the summary of the flat sketch as before');
  await add();
  ok((await features()).filter((f) => f.type === 'sketch').length === 1 && (await curves()).length === 0, 'unticked: one sketch, no curves');
  await fresh();
  await openDxf('flat.dxf', dxf(4, L3('A', [0, 0, 0], [30, 0, 0])));
  ok(await page.$('dialog[open] [data-dxf-keep-heights]') === null && await page.$('dialog[open] [data-dxf-level]') === null, 'a flat file shows no tick');
  await page.click('dialog[open] button[data-key="cancel"]');
  await openDxf('level.dxf', dxf(4, [...L3('A', [0, 0, 7], [30, 0, 7]), ...L3('A', [30, 0, 7], [30, 20, 7])]));
  ok(await page.$('dialog[open] [data-dxf-keep-heights]') === null && /one height, 7 mm/.test(await dialogText('[data-dxf-level]')), 'one height: said, no tick: ' + (await dialogText('[data-dxf-level]')));
  ok((await page.$eval('dialog[open] [data-dxf-plane]', (s) => s.value)) === 'front', 'Front stays the plane unless picked');
  await page.selectOption('dialog[open] [data-dxf-plane]', 'height');
  await shot('04-level');
  await add();
  const f = await features();
  const z = await page.evaluate(() => { const p = window.partcraft, s = p.part.features.find((x) => x.type === 'sketch'); return p.regen.frames.get(s.id)?.origin || p.regen.frames.get(s.id)?.o; });
  ok(f.filter((x) => x.type === 'plane').length === 1 && near(f.find((x) => x.type === 'plane').d, 7) && z && near(z[2], 7), 'the sketch is on a plane at z = 7: ' + JSON.stringify(z));

  // ---- inches
  await fresh();
  await openDxf('inch.dxf', dxf(1, MAIN));
  await page.check('dialog[open] [data-dxf-keep-heights]');
  ok((await dialogText('[data-dxf-heights]')) === 'Heights from 0 to 508 mm.', 'inches: ' + (await dialogText('[data-dxf-heights]')));
  await add();
  c = await endsOf();
  ok(c.length === 2 && near(c[1].ends[5], 381) && near(c[0].len, 1016), 'inches: the ends are 25.4 times the typed numbers');

  // ---- 4: binary DXF with a spline
  await fresh();
  await openDxf('spline-binary.dxf', await binary());
  ok(/binary/.test(await dialogText('[data-dxf-facts]')), await dialogText('[data-dxf-facts]'));
  await page.check('dialog[open] [data-dxf-keep-heights]');
  await add();
  c = await endsOf();
  items = await curves();
  ok(c.length === 1 && c[0].name === 'SPL' && items[0].curve.deg === 3 && items[0].curve.cvs.length === 5 && near(c[0].ends[5], 20), 'binary DXF: the spline came in with its own control points and z');
  await shot('05-spline');
} catch (e) {
  fail++; console.log('  FAIL ' + (e.stack || e.message));
  await shot('zz-error').catch(() => {});
} finally {
  ok(!problems.length, 'no console errors' + (problems.length ? ': ' + problems.slice(0, 6).join(' | ') : ''));
  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
