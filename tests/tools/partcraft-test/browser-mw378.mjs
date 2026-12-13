#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw378.mjs: configurations made by a factor, each parameter marked to scale or to keep its value (MW.378), on the page as it
 * ships (https://getcadcraft.com/lab/partcraft, headless Chromium, mesh kernel). A bracket: length 80, width 40, thickness 4, hole 5.5, count 2.
 *   flock /var/lock/cadcraft-browser.lock env PC_EXACT=0 node tools/partcraft-test/browser-mw378.mjs [--state <file>] [--out <dir>]
 */
import { startHarness, cliArgs } from './browser-harness.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const args = cliArgs();
const out = process.argv.includes('--out') ? args.out : path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../tmp/shots/mw378');
const h = await startHarness({ state: args.state, out, exact: false });
const { page, ctx, ok, pc, shot, tool, built, F } = h;
const DEV = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/partcraft/dev/') + '/';
(await import(DEV + 'i18n.js')).init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const P = await import(DEV + 'part.js'), S = await import(DEV + 'sketch.js');

function bracket({ rules = null, keeps = false } = {}) {
  const part = P.newPart('Bracket');
  const b = F.blockSketch(80, 40);
  const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: b.sk });
  const e = P.addFeature(part, 'extrude', { sketch: s.id, op: 'add', end: 'blind', depth: 4 });
  const sk2 = S.newSketch(); S.addPoint(sk2, 40, 20);
  const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e.id, face: 'end' }, sketch: sk2 });
  const hole = P.addFeature(part, 'hole', { sketch: s2.id, kind: 'simple', d: 5.5, depth: 4, through: true });
  const v = (name, expr, extra = {}) => ({ name, expr, ...extra });
  part.params = { vars: [v('length', '80'), v('width', '40'), v('thickness', '4', keeps ? { scale: false } : {}), v('hole', '5.5', keeps ? { scale: false } : {}), v('count', '2')],
    links: [{ target: `${s.id}.${b.dw}`, expr: 'length' }, { target: `${s.id}.${b.dh}`, expr: 'width' }, { target: `${e.id}.depth`, expr: 'thickness' }, { target: `${hole.id}.d`, expr: 'hole' }] };
  if (rules) part.rules = rules;
  return { part, ids: { s: s.id, e: e.id, hole: hole.id } };
}
const wait = (ms = 250) => page.waitForTimeout(ms);
const status = () => h.statusText();
const load = async (part) => { await h.open(); await pc(() => document.querySelectorAll('[data-autosave-dialog]').forEach((d) => { d.close(); d.remove(); })); await pc((t) => window.partcraft.openText(t, 'Bracket.partcraft.json'), P.toJSON(part)); await built(); await page.click('[data-tab="params"]'); await wait(300); };
const vals = () => pc(() => { const p = window.partcraft.part; return Object.fromEntries(p.params.vars.map((v) => [v.name, v.expr])); });
const rowNames = () => pc(() => (window.partcraft.part.configs?.rows || []).map((r) => r.name).join());
const preview = () => page.$$eval('[data-scaled-table] [data-scaled-cell]', (n) => n.map((c) => ({ p: c.dataset.scaledCell, v: c.textContent, ch: c.dataset.scaledChanged === '1', bold: !!c.querySelector('strong') })));
const sizesShown = () => page.$$eval('[data-scaled-table] th[data-scaled-size]', (n) => n.map((c) => ({ n: c.dataset.scaledSize, f: c.dataset.scaledFactor, refused: c.dataset.scaledRefused === '1', struck: !!c.querySelector('s') })));

try {
  console.log('\n== 1. mark hole and thickness as Keeps; preview for 0.5 1.5 2');
  const a = bracket();
  await load(a.part);
  ok(await page.getAttribute('[data-scale-mark="length"]', 'data-mark') === 'scales' && await page.getAttribute('[data-scale-mark="hole"]', 'data-mark') === 'scales', 'lengths scale by default');
  ok(await page.getAttribute('[data-scale-mark="count"]', 'data-locked') === '1' && /length/i.test(await page.getAttribute('[data-scale-mark="count"]', 'title') || ''), 'count is Keeps and cannot be switched: ' + await page.getAttribute('[data-scale-mark="count"]', 'title'));
  await page.click('[data-scale-mark="hole"]'); await wait(400);
  await page.click('[data-scale-mark="thickness"]'); await wait(400);
  ok(await page.getAttribute('[data-scale-mark="hole"]', 'data-mark') === 'keeps' && await page.getAttribute('[data-scale-mark="thickness"]', 'data-mark') === 'keeps', 'hole and thickness are Keeps');
  await shot('mw378-1-marks');
  await page.click('[data-scaled-open]'); await page.waitForSelector('dialog[open] [data-scaled-form]');
  await page.fill('dialog[open] [data-scaled-factors]', '0.5 1.5 2'); await wait(300);
  const sizes = await sizesShown(), cells = await preview();
  ok(sizes.map((s) => s.n).join() === 'Bracket x0.5,Bracket x1.5,Bracket x2' && sizes.every((s) => !s.refused), 'three sizes in the preview: ' + sizes.map((s) => s.n).join());
  const cell = (p, i) => cells.filter((c) => c.p === p)[i];
  ok(cell('length', 0).v === '40' && cell('width', 0).v === '20' && cell('length', 2).v === '160' && cell('length', 0).bold && cell('width', 0).bold, 'length and width scaled, in bold: 40/20 and 160');
  ok(['hole', 'thickness', 'count'].every((p) => [0, 1, 2].every((i) => !cell(p, i).ch && !cell(p, i).bold)) && cell('hole', 0).v === '5.5', 'hole, thickness and count unchanged, not bold');
  await shot('mw378-2-preview');

  console.log('\n== 2. add; switch to each size');
  await page.click('dialog[open] button[data-key="add"]'); await wait(500); await built();
  ok(await rowNames() === 'Bracket x0.5,Bracket x1.5,Bracket x2', 'three configurations appear: ' + await rowNames());
  for (const [name, len, wid] of [['Bracket x0.5', 40, 20], ['Bracket x1.5', 120, 60], ['Bracket x2', 160, 80]]) {
    await page.click(`[data-config-apply="${name}"]`); await wait(500); await built();
    const v = await vals();
    const geom = await pc(() => { const p = window.partcraft.part; const ex = p.features.find((f) => f.type === 'extrude'), ho = p.features.find((f) => f.type === 'hole'); return { depth: ex.depth, d: ho.d }; });
    ok(+v.length === len && +v.width === wid && +v.hole === 5.5 && +v.thickness === 4 && geom.d === 5.5 && geom.depth === 4, `${name}: length ${v.length}, width ${v.width}, hole ${geom.d}, thickness ${geom.depth}`);
  }
  await shot('mw378-3-sizes');
  for (let i = 0; i < 4; i++) { await tool('undo'); await built(); }   // the three switches and the add: the part as it was, no configurations
  ok(await rowNames() === '' && +(await vals()).length === 80, 'undo puts the bracket back: length ' + (await vals()).length);
  console.log('\n== 3. by target: length = 100');
  await page.click('[data-scaled-open]'); await page.waitForSelector('dialog[open] [data-scaled-form]');
  await page.selectOption('dialog[open] [data-scaled-mode]', 'target'); await page.selectOption('dialog[open] [data-scaled-param]', 'length'); await page.fill('dialog[open] [data-scaled-target]', '100'); await wait(300);
  const t = await sizesShown();
  ok(t.length === 1 && Number(t[0].f) === 1.25 && t[0].n === 'Bracket x1.25', 'one size with factor ' + t[0]?.f);
  await page.click('dialog[open] button[data-key="add"]'); await wait(500);
  ok((await rowNames()).includes('Bracket x1.25') && /Bracket x1\.25/.test(await status()), 'added: ' + await status());

  console.log('\n== 4. a rule length <= 150 refuses factor 2');
  const r = bracket({ keeps: true, rules: [{ id: 'r1', when: 'length > 150', then: 'refuse', message: 'Longer than the press holds (150).' }] });
  await load(r.part);
  await page.click('[data-scaled-open]'); await page.waitForSelector('dialog[open] [data-scaled-form]');
  await page.fill('dialog[open] [data-scaled-factors]', '1.5 2'); await wait(300);
  const rs = await sizesShown();
  ok(rs.length === 2 && !rs[0].refused && rs[1].refused && rs[1].struck, 'factor 2 is struck in the preview');
  ok(/Longer than the press holds/.test(await page.textContent('dialog[open] [data-scaled-why]')), 'with the rule\'s reason: ' + await page.textContent('dialog[open] [data-scaled-why]'));
  await shot('mw378-4-refused');
  await page.click('dialog[open] button[data-key="add"]'); await wait(500);
  ok(await rowNames() === 'Bracket x1.5', 'only the allowed size is added: ' + await rowNames());
  await tool('undo'); await built(); await wait(300);
  ok(await rowNames() === '', 'one undo step takes it away');

  console.log('\n== 5. CSV with the scales column, a fresh copy, save and reload');
  await page.click('[data-scaled-open]'); await page.waitForSelector('dialog[open] [data-scaled-form]');
  await page.fill('dialog[open] [data-scaled-factors]', '0.5'); await wait(300); await page.click('dialog[open] button[data-key="add"]'); await wait(500);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-table-export]')]);
  const csvFile = path.join(out, 'design.csv'); await dl.saveAs(csvFile);
  const csv = fs.readFileSync(csvFile, 'utf8');
  ok(/hole scales/.test(csv.split(/\r?\n/)[0]) && /thickness scales/.test(csv.split(/\r?\n/)[0]), 'the CSV has the scales columns: ' + csv.split(/\r?\n/)[0]);
  const fresh = bracket();
  await load(fresh.part);
  ok(await page.getAttribute('[data-scale-mark="hole"]', 'data-mark') === 'scales', 'the fresh copy has no marks');
  await page.setInputFiles('[data-configs] input[type="file"][accept*="csv"]', csvFile); await wait(700); await built();
  ok(await page.getAttribute('[data-scale-mark="hole"]', 'data-mark') === 'keeps' && await page.getAttribute('[data-scale-mark="thickness"]', 'data-mark') === 'keeps' && await page.getAttribute('[data-scale-mark="length"]', 'data-mark') === 'scales', 'import: the marks are back');
  const saved = await pc(() => JSON.stringify(window.partcraft.part));
  const text = P.toJSON(P.readPart(saved));
  await load(P.readPart(text));
  ok(await page.getAttribute('[data-scale-mark="hole"]', 'data-mark') === 'keeps' && await page.getAttribute('[data-scale-mark="thickness"]', 'data-mark') === 'keeps', 'save and reload: the same');
  await shot('mw378-5-reloaded');
  if (h.problems.length) console.log('  page problems:\n    ' + h.problems.join('\n    '));
  ok(!h.problems.length, 'no page errors');
} catch (e) { await h.failed(e); }
await h.finish();
