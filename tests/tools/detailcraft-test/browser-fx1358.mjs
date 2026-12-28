#!/usr/bin/env node
// lane: browser
// time-limit: 240
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-fx1358.mjs — FX.1358 in the real /lab/detailcraft page: a plate's corner dragged in the plan view, a bolt and a spot weld
 * that follow their plate, a fillet weld along an edge, plates laid out on sheets, a faceted IFC plate, weld preparation on an edge,
 * and the panel in French.
 *   tools/gpu-remote/run.sh --session fxdet-1358 --lab -- tools/detailcraft-test/browser-fx1358.mjs
 * Prints "N passed, M failed".
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(REPO, 'tmp/shots/detailcraft-fx1358');
fs.mkdirSync(OUT, { recursive: true });
const DL = fs.mkdtempSync(path.join(os.tmpdir(), 'dc-fx1358-'));

let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' - ' + extra : '')); } };

const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { window.showOpenFilePicker = undefined; try { if (!localStorage.getItem('cc-newhere')) localStorage.setItem('cc-newhere', 'skipped'); } catch (e) { /* none */ } });
const page = await ctx.newPage();
page.setDefaultTimeout(150000);
const problems = [];
page.on('response', (r) => { if (r.status() >= 400 && r.status() !== 429) problems.push(r.status() + ' ' + r.url()); });
page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
page.on('dialog', (d) => { problems.push('native dialog: ' + d.message()); d.dismiss(); });

const dc = (fn, a) => page.evaluate(fn, a);
const settle = () => page.waitForTimeout(350);
const status = () => page.textContent('[data-status]');
const shot = (n) => page.screenshot({ path: path.join(OUT, n + '.png') });
const state = () => dc(() => JSON.parse(JSON.stringify(window.detailcraft.model.state)));
async function act(a) {
  const b = page.locator('.dc-tools [data-act="' + a + '"]').first();
  if (!(await b.isVisible())) await page.locator('.dc-tools details:has([data-act="' + a + '"]) > summary').click();
  await b.click();
}
async function at(p) {
  const s = await dc((pt) => window.detailcraft.nodeScreen(pt), p);
  const box = await page.locator('[data-canvas]').boundingBox();
  return [box.x + s.x, box.y + s.y];
}
// the point is read only when the view has stopped moving (a tool change redraws the panels, which resizes the canvas)
async function still(p) { let a = await at(p); for (let n = 0; n < 12; n++) { await settle(); const b = await at(p); if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.5) return b; a = b; } return a; }
async function clickModel(p) { const [x, y] = await still(p); await page.mouse.move(x, y); await settle(); await page.mouse.click(x, y); await settle(); }
async function drag(from, to) {
  const a = await at(from), b = await at(to);
  await page.mouse.move(...a); await page.mouse.down(); await page.mouse.move((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, { steps: 5 });
  await page.mouse.move(...b, { steps: 5 }); await page.mouse.up(); await settle();
}
const near = (a, b, e = 1) => !!a && a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= e);
const plateOf = async () => (await state()).members.find((m) => m.type === 'plate');

try {
  await page.goto(BASE + '/lab/detailcraft?space=paper', { waitUntil: 'load' });
  await page.waitForFunction(() => window.detailcraft && window.detailcraft.view, null, { timeout: 240000 });
  await act('tool:shape');
  await page.fill('#dc-shape-type', '0, 0; @2000, 0; @0, 1000; @-2000, 0');
  await page.click('[data-shape-type] button[type="submit"]');
  await page.click('[data-shape-finish]');
  let pl = await plateOf();
  ok(!!pl, 'a 2000 x 1000 plate is drawn on the level');

  // ---- bolt and spot weld, tied to the plate ----
  await act('tool:bolt');
  await clickModel([500, 500, 0]);
  ok((await page.textContent('body')).includes('A bolt placed through a plate moves and turns with that plate'), 'the bolt panel says a bolt on a plate follows it');
  await act('tool:weld');
  await dc(() => { const v = window.detailcraft.view, f = v.onNode; v.onNode = (n) => { window.__node = n.p.slice(); f(n); }; });   // for the message below
  await clickModel([1500, 500, 0]);
  let s = await state();
  ok(s.bolts?.[0]?.on === pl.id, 'the bolt clicked on the plate is tied to it', JSON.stringify(s.bolts));
  ok(s.spotWelds?.[0]?.on === pl.id, 'the spot weld is on the plate', JSON.stringify(s.spotWelds) + ' | status: ' + await status() + ' | clicked: ' + await dc(() => JSON.stringify(window.__node)));

  // ---- select the plate, drag a corner in plan ----
  await dc(() => window.detailcraft.setTool('select'));
  await page.click('.dc-viewbar [data-view="plan"]');
  await dc(() => window.detailcraft.view.fit());
  await settle();
  await clickModel([1000, 700, 0]);
  ok(await dc((id) => window.detailcraft.selected.length === 1 && window.detailcraft.selected[0].id === id, pl.id), 'a click selects the plate');
  const boltBefore = (await state()).bolts[0].head.slice();
  await drag([2000, 1000, 0], [2400, 1300, 0]);
  pl = await plateOf();
  ok(pl.outline && pl.outline.pts.length === 4 && pl.outline.pts.some((p) => Math.abs(p[0] - 2400) <= 15), 'dragging a corner reshapes the plate', JSON.stringify(pl.outline) + ' ' + await status());
  ok(near((await state()).bolts[0].head, boltBefore), 'the bolt stays where it is when the plate is only reshaped');
  await shot('01-corner-dragged');
  await dc(() => window.detailcraft.model.undo());
  await settle();
  ok(!(await plateOf()).outline, 'undo puts the rectangle back');

  // ---- move the plate: the bolt and weld go with it ----
  await clickModel([1000, 700, 0]);
  if (!(await dc(() => window.detailcraft.selected.length))) await clickModel([1000, 700, 0]);
  const before = await state();
  await drag([1000, 700, 0], [1600, 1100, 0]);
  s = await state();
  const p0 = before.members[0].start, p1 = s.members[0].start, d = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]];
  const add = (p) => p.map((v, i) => v + d[i]);
  ok(Math.hypot(...d) > 100, 'the plate was dragged', JSON.stringify(d));
  ok(near(s.bolts[0].head, add(before.bolts[0].head)) && near(s.spotWelds[0].p, add(before.spotWelds[0].p)), 'the bolt and the spot weld moved with the plate', JSON.stringify([s.bolts[0].head, s.spotWelds[0].p]));
  await shot('02-moved-with-plate');

  // ---- a fillet weld along an edge ----
  if (!(await page.locator('[data-edge-welds]').count())) await clickModel([1000 + d[0], 700 + d[1], 0]);
  await page.locator('[data-edge-welds] > summary').click();
  await page.selectOption('#dc-ew-edge', '0');
  await page.fill('#dc-ew-from', '200');
  await page.fill('#dc-ew-length', '900');
  await page.fill('#dc-ew-size', '8');
  await page.click('[data-edge-weld-add]');
  await settle();
  s = await state();
  ok(s.edgeWelds?.length === 1 && s.edgeWelds[0].length === 900 && s.edgeWelds[0].size === 8, 'Add weld stores a 900 mm fillet on edge 1', JSON.stringify(s.edgeWelds) + ' ' + await status());
  ok(await dc(() => window.detailcraft.view.edgeWelds?.length === 1), 'the 3D view draws it');
  await page.fill('#dc-ew-length', '5000');
  await page.click('[data-edge-weld-add]');
  ok((await state()).edgeWelds.length === 1 && (await status()).startsWith('That does not fit'), 'a length past the edge is refused', await status());
  await shot('03-edge-weld');
  await page.click('[data-tab="welds"]');
  await settle();
  const rep = await page.locator('[data-report]').textContent();
  ok(/900/.test(rep) && /Fillet/i.test(rep), 'the Welds tab lists the fillet with its length', rep.slice(0, 300));
  await shot('04-weld-list');

  // ---- the same weld in the IFC export and in the drawings ----
  const out = await dc(async () => {
    const m = await import('/assets/apps/detailcraft/dev/ifc.js'), D = window.detailcraft;
    const txt = m.writeIfc(D.model.state, D.built, D.marks, D.schedule, {});
    const sheets = D.drawings().sheets, asm = sheets.filter((s) => s.kind === 'assembly' && JSON.stringify(s.items).includes('fillet weld along an edge'));
    return { fastener: (txt.match(/IFCFASTENER\(.*\.WELD\./g) || []).length, length: /'WeldLength',\$,IFCLENGTHMEASURE\(900\.?\)/.test(txt), sheets: asm.length, symbol: asm.some((s) => s.welds.some((w) => w.size === 8)) };
  });
  ok(out.fastener === 1 && out.length, 'the IFC export carries the edge weld as an IfcFastener (.WELD.) with its 900 mm length', JSON.stringify(out));
  ok(out.sheets === 1 && out.symbol, 'the assembly drawing has its 8 mm weld symbol and the note', JSON.stringify(out));

  // ---- weld preparation on an edge (FX.1153) is offered on the same plate ----
  const panel = await page.locator('.dc-props, [data-props], aside').allTextContents();
  ok(/preparation|bevel/i.test(panel.join(' ')), 'the plate panel offers edge preparation', panel.join(' ').slice(0, 200));

  // ---- plates on sheets ----
  await page.click('[data-tab="nest"]');
  await settle();
  let t = await page.locator('[data-report]').textContent();
  ok(t.includes('Plate sheets (1)') && t.includes('3000 x 1500'), 'Cut list lays the plate on one 3000 x 1500 sheet', t.slice(-600));
  await shot('05-sheets');
  await page.fill('[data-nest-sheet]', '1200 x 800');
  await page.press('[data-nest-sheet]', 'Tab');
  await settle();
  ok((await page.locator('[data-nest-too-big]').count()) === 1, 'a plate larger than the sheet is named, not laid out');
  await page.fill('[data-nest-sheet]', '3000 x 1500');
  await page.press('[data-nest-sheet]', 'Tab');
  await settle();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-nest-csv]')]);
  const csv = path.join(DL, dl.suggestedFilename());
  await dl.saveAs(csv);
  ok(fs.readFileSync(csv, 'utf8').includes('Layout (mark @ x, y)'), 'the cut list CSV carries the sheet layout');

  // ---- save and reopen ----
  const back = await dc(async () => { const { readModel } = await import('/assets/apps/detailcraft/dev/model.js'); const st = readModel(window.detailcraft.model.toJSON()).state; return { on: st.bolts[0].on, edge: st.edgeWelds?.length }; }).catch((e) => ({ error: String(e) }));
  ok(back.on === pl.id && back.edge === 1, 'the file keeps the tie and the edge weld', JSON.stringify(back));

  // ---- a faceted IFC plate ----
  const ifc = path.join(REPO, 'tools/detailcraft-test/fixtures/fx1358-faceted.ifc');
  const p2 = await ctx.newPage();
  p2.on('pageerror', (e) => problems.push('pageerror(ifc): ' + e.message));
  await p2.goto(BASE + '/lab/detailcraft?space=paper', { waitUntil: 'load' });
  await p2.waitForFunction(() => window.detailcraft && window.detailcraft.view, null, { timeout: 240000 });
  await p2.setInputFiles('[data-file]', ifc);
  await p2.waitForTimeout(3000);
  const discard = p2.locator('dialog[open] button[data-key="discard"], dialog[open] button[data-key="ok"]');
  if (await discard.count()) { await discard.first().click(); await p2.waitForTimeout(2000); }
  const got = await p2.evaluate(() => window.detailcraft.model.state.members.map((m) => m.name + ' ' + m.profile));
  ok(got.includes('L PL16x400') && got.includes('set PL12x250') && got.length === 2, 'faceted L plate and face set plate come in; the tapered block is left out', JSON.stringify(got));
  await p2.screenshot({ path: path.join(OUT, '06-ifc-faceted.png') });
  await p2.close();

  // ---- French: the language cookie, in a browser of its own ----
  const frc = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await frc.addCookies([...labCookie(), { name: 'cc_lang', value: 'fr', url: BASE }]);
  const fr = await frc.newPage();
  await fr.goto(BASE + '/lab/detailcraft', { waitUntil: 'load' });
  await fr.waitForFunction(() => window.detailcraft && window.detailcraft.view, null, { timeout: 240000 });
  await fr.evaluate(() => window.detailcraft.setTool('bolt'));
  await fr.waitForTimeout(600);
  const words = await fr.locator('body').textContent();
  ok(words.includes('Boulons par coordonnées') && words.includes('Placer un boulon isolé'), 'the bolt tool panel is in French', (await fr.locator('[data-props-h]').textContent()));
  await fr.screenshot({ path: path.join(OUT, '07-french.png') });
  await frc.close();
} catch (err) {
  fail++;
  console.log('  FAIL ' + (err.stack || err.message));
  await shot('error').catch(() => {});
} finally {
  ok(problems.length === 0, 'no console errors, no native dialogs', problems.slice(0, 6).join(' | '));
  await browser.close();
  fs.rmSync(DL, { recursive: true, force: true });
}
console.log('\n' + pass + ' passed, ' + fail + ' failed (screenshots in ' + OUT + ')');
process.exit(fail ? 1 : 0);
