#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-right-of-way.mjs — Right of way: a parcel along an alignment, against /lab/civilcraft (the dev build).
 *   flock /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw836 --lab --timeout 900 -- tools/civilcraft-test/browser-right-of-way.mjs
 * Screenshots in $CC_SHOTS, else tmp/ beside the run.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { launch, labCookie, BASE, remote } from '../gpu-remote/browser.mjs';

const SHOTS = process.env.CC_SHOTS || path.resolve('tmp/shots/civilcraft-right-of-way');
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 600) : '')); } };
const T0 = Date.now();
const browser = await launch({ webgl: true });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); } catch { /* */ } delete window.showSaveFilePicker; delete window.showOpenFilePicker; });
  await ctx.addCookies(labCookie());
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  page.on('dialog', (d) => d.accept());
  const E = (fn, arg) => page.evaluate(fn, arg);
  const wait = (ms = 350) => page.waitForTimeout(ms);
  await page.goto(BASE + '/lab/civilcraft', { waitUntil: 'networkidle' });
  await wait(800);
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await wait(150); }
  await page.waitForFunction(() => window.civilcraft?.project);
  const load = async (obj) => {
    await E(async (f) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(f, 'row.civilcraft.json'); }, JSON.stringify(obj));
    await wait(1000);
    if (await page.$('.nh-offer [data-k="no"]')) { await page.click('.nh-offer [data-k="no"]'); await wait(200); }
    await E(() => window.civilcraft.command('fit')); await wait(700);
  };
  const at = (x, y) => E(([x, y]) => window.civilcraft.toScreen(x, y), [x, y]);
  const click = async (x, y) => { const p = await at(x, y); await page.mouse.move(p.x, p.y); await wait(100); await page.mouse.click(p.x, p.y); await wait(); };
  const parcels = () => E(() => JSON.parse(JSON.stringify(window.civilcraft.project.state.parcels || [])));
  const alInfo = (i = 0) => E((i) => { const p = window.civilcraft.project, a = p.state.alignments[i], al = p.alignment(a); return { id: a.id, name: a.name, pis: a.pis, length: al.length, start: al.start, end: al.end, types: al.elements.map((e) => e.type) }; }, i);
  const select = async (s) => { await E((s) => window.civilcraft.select(s), s); await wait(); };
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, n + '.png') });
  const text = (sel) => E((sel) => [...document.querySelectorAll(sel)].map((n) => n.textContent).join(' | '), sel);
  const openRow = async () => { await E(() => window.civilcraft.command('parcel-row')); await page.waitForSelector('[data-row-panel]'); await wait(200); };
  const make = async () => { await page.click('[data-row-make]'); await wait(); };
  // how many pixels of the plan's overlay differ from before (the outline)
  const picture = async () => (await page.screenshot({ clip: await (await page.$('[data-plan]')).boundingBox() })).toString('base64');

  await load({ format: 'civilcraft-project', version: 1, name: 'row', units: 'ft', seq: 900, points: [['1', -40, -340, 10, 'GRD'], ['2', 900, 460, 11, 'GRD']] });

  const entry = await E(() => [...document.querySelectorAll('[data-cmd="parcel-row"]')].map((b) => b.textContent.trim()));
  ok(entry.some((s) => s.includes('Right of way')), 'the menu has Right of way', entry);

  console.log('\n1. an alignment drawn on the plan, width 10 and 10');
  await E(() => window.civilcraft.setTool('alignment')); await wait(150);
  for (const [x, y] of [[0, 0], [500, 0], [800, 400]]) await click(x, y);
  await page.keyboard.press('Enter'); await wait();
  await E(() => window.civilcraft.setTool('select')); await wait(150);
  let a = await alInfo();
  await select({ kind: 'alignment', id: a.id });
  const rBox = page.locator('[data-pi-table] tbody tr').nth(1).locator('input').nth(2);
  await rBox.fill('200'); await rBox.press('Enter'); await wait();
  a = await alInfo();
  ok(a.types.join() === 'line,arc,line' && a.pis[1].r === 200, 'straight, curve of radius 200, straight', a);
  const before = await picture();
  await openRow();
  ok(await page.inputValue('[data-row-al]') === a.id, 'the selected alignment is chosen');
  ok(await page.locator('[data-row-make]').isDisabled(), 'Make waits for a width');
  await page.locator('[data-row-left]').pressSequentially('10'); await wait();
  ok(await page.inputValue('[data-row-right]') === '10', 'the other width takes the first one');
  const areaShown = await text('[data-row-area]');
  const want = Math.round(20 * a.length).toLocaleString('en-US');
  ok(areaShown.startsWith(want + ' square feet'), 'the panel shows 20 × the length: ' + areaShown, [want, a.length]);
  ok(before !== await picture(), 'the outline is on the plan while typing');
  ok((await parcels()).length === 0, 'nothing added yet');
  ok((await text('[data-row-note]')).includes('does not follow the alignment'), 'the panel says the parcel does not follow');
  await shot('01-outline');
  await make();
  let ps = await parcels();
  ok(ps.length === 1 && ps[0].name === a.name && !(await page.$('[data-row-panel]')), 'one parcel, named after the alignment', ps.map((p) => p.name));
  const radii = () => E(() => window.civilcraft.view.scene().items.filter((i) => i.layer === 'V-PROP-TEXT' && /^R=/.test(i.text || '')).map((i) => i.text.split('  ')[0]).sort());
  ok(JSON.stringify(await radii()) === JSON.stringify(["R=190.00'", "R=210.00'"]), 'the curve courses read R 190 and R 210', await radii());
  await select({ kind: 'parcel', id: ps[0].id });
  const shownArea = await E(() => document.querySelector('[data-pc-props]').textContent);
  ok(shownArea.includes(want + ' square feet'), 'the parcel\'s area is 20 × the length', shownArea);
  const legal = await page.inputValue('[data-pc-legal]');
  ok(/thence N /.test(legal) && /along a curve to the left, having a radius of 210\.00 feet/.test(legal) && /along a curve to the right, having a radius of 190\.00 feet/.test(legal), 'the legal description: thence courses and curves', legal);
  await shot('02-parcel');

  console.log('\n2. PDF and DXF');
  await E(() => window.civilcraft.command('pdf')); await page.waitForSelector('[data-plot-go]');
  const [pdl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.click('[data-plot-go]')]);
  const pdf = fs.readFileSync(await pdl.path());
  let t = pdf.toString('latin1');
  for (let i = 0; (i = pdf.indexOf('stream\n', i)) >= 0; i += 7) { const e = pdf.indexOf('\nendstream', i); try { t += zlib.inflateSync(pdf.subarray(i + 7, e)).toString('latin1'); } catch { /* not packed */ } }
  ok(t.includes("R=190.00'") && t.includes("R=210.00'") && t.includes('(' + a.name + ')'), 'the PDF holds the parcel\'s labels', [pdf.length, t.includes("R=190.00'")]);
  fs.writeFileSync(path.join(SHOTS, 'plot.pdf'), pdf);
  await wait();
  await E(() => window.civilcraft.command('dwg')); await page.waitForSelector('[data-dwg][open]');
  await page.selectOption('[data-dwg-format]', 'DXF');
  const [xdl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.click('[data-dwg-go]')]);
  const dxf = fs.readFileSync(await xdl.path(), 'utf8');
  ok(/\r?\nV-PROP\r?\n/.test(dxf) && dxf.includes('R=190.00') && dxf.includes('R=210.00') && /\r?\nARC\r?\n/.test(dxf), 'the DXF holds the parcel on V-PROP with its arcs');
  await wait();

  console.log('\n3. one Undo removes it');
  await E(() => window.civilcraft.command('undo')); await wait();
  ok((await parcels()).length === 0 && (await E(() => window.civilcraft.project.state.alignments.length)) === 1, 'Undo takes the parcel away, the alignment stays');

  await E(() => document.querySelector('[data-cmd="parcel-row"]').click()); await wait();
  ok(!!(await page.$('[data-row-panel]')), 'the menu entry opens the panel');
  await page.click('[data-row-close]'); await wait(150);

  console.log('\n4. 15 left, 5 right, between two stations');
  await select(null);
  await page.click('[data-pc-row]'); await page.waitForSelector('[data-row-panel]');
  await page.locator('[data-row-left]').pressSequentially('15');
  await page.fill('[data-row-right]', ''); await page.locator('[data-row-right]').pressSequentially('5');
  ok(await page.inputValue('[data-row-left]') === '15', 'a typed width is not overwritten');
  await page.locator('[data-row-sta0]').pressSequentially('1+00');
  await page.locator('[data-row-sta1]').pressSequentially('7+00'); await wait();
  ok((await text('[data-row-stations]')) === '1+00.00 to 7+00.00', 'the stations', await text('[data-row-stations]'));
  await shot('03-off-center');
  await page.press('[data-row-sta1]', 'Enter'); await wait();
  ps = await parcels();
  const ends = await E(([ps]) => { const p = window.civilcraft.project, al = p.alignment(p.state.alignments[0]); return [100, 700].map((s) => { const q = al.pointAt(s); return ps.pts.map((c) => ({ along: (c.x - q.x) * Math.cos(q.dir) + (c.y - q.y) * Math.sin(q.dir), off: (c.x - q.x) * Math.sin(q.dir) - (c.y - q.y) * Math.cos(q.dir) })).filter((c) => Math.abs(c.along) < 1e-6 && Math.abs(c.off) < 16).map((c) => Math.round(c.off * 1e6) / 1e6).sort((m, n) => m - n); }); }, [ps[0]]);
  ok(ps.length === 1 && JSON.stringify(ends) === '[[-15,5],[-15,5]]', 'square at both stations, 15 left and 5 right', ends);

  console.log('\n5. a width of 250 inside the curve');
  await openRow();
  await page.locator('[data-row-left]').pressSequentially('250'); await wait();
  const err = await text('[data-row-error]');
  ok(/left width 250\.00 ft/.test(err) && /station 4\+00\.\d\d/.test(err) && /radius of 200\.00 ft/.test(err), 'refused, naming the station: ' + err);
  ok(await page.locator('[data-row-make]').isDisabled() && (await parcels()).length === 1, 'nothing is added');
  await shot('04-refused');
  await page.press('[data-row-left]', 'Enter'); await wait();
  ok((await parcels()).length === 1, 'Enter adds nothing either');
  await page.press('[data-row-left]', 'Escape'); await wait();
  ok(!(await page.$('[data-row-panel]')), 'Esc closes the panel');

  console.log('\n6. spirals');
  await load({ format: 'civilcraft-project', version: 1, name: 'spirals', units: 'ft', seq: 900, points: [], alignments: [{ id: 'a1', name: 'Spiral road', start: 1000, pis: [{ x: 0, y: 0, r: 0 }, { x: 600, y: 0, r: 200, ls: 100 }, { x: 900, y: 500, r: 150, ls: 80 }, { x: 1600, y: 500, r: 0 }], pvis: [] }] });
  a = await alInfo();
  ok(a.types.filter((x) => x === 'spiral').length === 4, 'four spirals', a.types);
  await openRow();
  await page.locator('[data-row-left]').pressSequentially('30'); await wait();
  const sp = await E(() => [...document.querySelectorAll('[data-row-spiral]')].map((n) => n.textContent));
  ok(sp.length === 4 && sp.every((s) => /Spiral at \d+\+\d\d\.\d\d: \d+ short courses stand for it on the left, \d+ on the right\./.test(s)), 'the panel says how many short courses stand for each spiral', sp);
  await shot('05-spirals');
  const n1 = Number((await text('[data-row-courses]')).replace(/,/g, ''));
  await page.fill('[data-row-tol]', '0.1'); await wait();
  const n2 = Number((await text('[data-row-courses]')).replace(/,/g, ''));
  ok(n2 < n1, 'a larger tolerance: fewer courses', [n1, n2]);
  await page.fill('[data-row-tol]', '0.01'); await wait();
  await make();
  ps = await parcels();
  const closes = await E((p) => { const pts = p.pts; return { n: pts.length, first: pts[0], last: pts[pts.length - 1] }; }, ps[0]);
  ok(ps.length === 1 && closes.n === n1 && Math.abs(Math.hypot(closes.first.x - closes.last.x, closes.first.y - closes.last.y) - 60) < 1e-6, 'the parcel closes: the last course is the 60 ft start end', closes);
  await E(() => window.civilcraft.command('fit')); await wait(600);
  await shot('06-spiral-parcel');

  console.log('\n7. offered again, the panel follows Undo, no alignment');
  await select({ kind: 'parcel', id: ps[0].id });
  ok(!!(await page.$('[data-pc-row]')), 'a parcel\'s Properties offer Right of way again');
  await load({ format: 'civilcraft-project', version: 1, name: 'none', units: 'ft', seq: 900, points: [['1', 0, 0, 10, 'GRD']] });
  await E(() => window.civilcraft.command('parcel-row')); await wait();
  ok(!(await page.$('[data-row-panel]')) && (await E(() => document.body.textContent.includes('There is no alignment yet'))), 'without an alignment it says so');
  ok(!problems.filter((p) => !/429|favicon/.test(p)).length, 'no console or page errors', problems);
} catch (e) {
  fail++; console.log('  FAIL stopped: ' + e.message); console.log(problems.slice(0, 10));
} finally {
  await browser.close();
}
console.log(`\nbrowser-right-of-way: ${pass} passed, ${fail} failed (${((Date.now() - T0) / 1000).toFixed(0)} s, ${remote ? 'workstation' : 'here'})`);
process.exit(fail ? 1 : 0);
