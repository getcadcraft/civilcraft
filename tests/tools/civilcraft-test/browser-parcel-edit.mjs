#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-parcel-edit.mjs: add and remove a parcel's corners and sides (right-click on the plan, the panel buttons), join parcels keeping
 * them and take them apart, on /lab/civilcraft.
 *   flock /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw1061 --lab --timeout 600 -- tools/civilcraft-test/browser-parcel-edit.mjs
 * Screenshots in $CC_SHOTS, else tmp/ beside the run.
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const SHOTS = process.env.CC_SHOTS || path.resolve('tmp/shots/civilcraft-parcel-edit');
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 700) : '')); } };
const browser = await launch({ webgl: true });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); } catch { /* */ } delete window.showSaveFilePicker; delete window.showOpenFilePicker; });
  await ctx.addCookies(labCookie());
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  let limited = 0;
  page.on('console', (m) => { if (m.type() !== 'error') return; if (/status of 429/.test(m.text())) limited++; else problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  page.on('dialog', (d) => d.accept());
  const E = (fn, arg) => page.evaluate(fn, arg);
  const wait = (ms = 350) => page.waitForTimeout(ms);
  await page.goto(BASE + '/lab/civilcraft', { waitUntil: 'networkidle' });
  await wait(800);
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await wait(150); }
  await page.waitForFunction(() => window.civilcraft?.project);
  const load = async (parcels, name = 'edit') => {
    await E(async ([f, n]) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(f, n + '.civilcraft.json'); },
      [JSON.stringify({ format: 'civilcraft-project', version: 1, name, units: 'm', seq: 900, points: [['1', -20, -20, 10, 'GRD'], ['2', 120, 90, 11, 'GRD']], ...(parcels ? { parcels } : {}) }), name]);
    await wait(900);
    if (await page.$('.nh-offer [data-k="no"]')) { await page.click('.nh-offer [data-k="no"]'); await wait(200); }
    await E(() => window.civilcraft.command('fit')); await wait(600);
  };
  const at = (x, y) => E(([x, y]) => window.civilcraft.toScreen(x, y), [x, y]);
  const click = async (x, y, opt = {}) => { const p = await at(x, y); await page.mouse.move(p.x, p.y); await wait(100); await page.mouse.click(p.x, p.y, opt); await wait(); };
  const parcels = () => E(() => JSON.parse(JSON.stringify(window.civilcraft.project.state.parcels || [])));
  const area = (p) => E((p) => { const pts = p.pts; let a = 0; for (let i = 0; i < pts.length; i++) { const q = pts[(i + 1) % pts.length]; a += pts[i].x * q.y - q.x * pts[i].y; } return Math.abs(a / 2); }, p);
  const planText = (layer) => E((layer) => window.civilcraft.view.scene().items.filter((i) => i.kind === 'text' && (layer === 'V-PROP-TABL' ? i.layer === layer : i.layer !== 'V-PROP-TABL' && /^V-PROP/.test(i.layer))).map((i) => i.text), layer);
  const planItems = () => E(() => window.civilcraft.view.scene().items.filter((i) => i.inner).length);
  const select = async (s) => { await E((s) => window.civilcraft.select(s), s); await wait(); };
  const undo = async () => { await E(() => window.civilcraft.command('undo')); await wait(500); };
  const redo = async () => { await E(() => window.civilcraft.command('redo')); await wait(500); };
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, n + '.png') });
  const say = () => page.textContent('[data-status]');
  const menu = async (x, y, item) => { await click(x, y, { button: 'right' }); await page.waitForSelector('[data-pc-menu]'); if (item) { await page.click(`[data-pc-menu] [${item}]`); await wait(500); } };
  const rect = (id, name, x0, y0, w, h, extra = {}) => ({ id, name, pts: [{ x: x0, y: y0 }, { x: x0 + w, y: y0 }, { x: x0 + w, y: y0 + h }, { x: x0, y: y0 + h }], ...extra });

  console.log('\n1. draw 40 x 30, add a corner by right-click, drag it out');
  await load(null);
  await E(() => window.civilcraft.setTool('parcel')); await wait(150);
  for (const [x, y] of [[10, 10], [50, 10], [50, 40], [10, 40]]) await click(x, y);
  await page.keyboard.press('Enter'); await wait(); await E(() => window.civilcraft.setTool('select')); await wait(200);
  let ps = await parcels();
  const A0 = await area(ps[0]);
  ok(ps.length === 1 && ps[0].pts.length === 4 && Math.abs(A0 - 1200) < 60, 'a parcel of about 1,200 m2 is drawn', { n: ps.length, A0 });
  const id = ps[0].id, P0 = ps[0].pts;
  const midBottom = [(P0[0].x + P0[1].x) / 2, (P0[0].y + P0[1].y) / 2];
  await menu(midBottom[0], midBottom[1], 'data-pc-m-add');
  ps = await parcels();
  ok(ps[0].pts.length === 5 && Math.abs((await area(ps[0])) - A0) < 1e-6, 'Add a corner here: five corners, the same area', { n: ps[0].pts.length, a: await area(ps[0]), A0 });
  const nc = ps[0].pts[1];
  ok(Math.abs(nc.y - P0[0].y) < 1e-6 && Math.abs(nc.x - midBottom[0]) < 0.5, 'the new corner is on the side where it was clicked', nc);
  await shot('01-added');
  const s0 = await at(nc.x, nc.y), s1 = await at(nc.x, nc.y - 5);
  await page.mouse.move(s0.x, s0.y); await page.mouse.down(); await page.mouse.move((s0.x + s1.x) / 2, (s0.y + s1.y) / 2, { steps: 4 }); await page.mouse.move(s1.x, s1.y, { steps: 4 }); await page.mouse.up(); await wait(500);
  ps = await parcels();
  const A1 = await area(ps[0]);
  ok(Math.abs(A1 - (A0 + 0.5 * 40 * 5)) < 3, 'drag the new corner out 5 m: the area follows', { A1, want: A0 + 100 });
  const lab = await planText('V-PROP-TEXT');
  ok(lab.some((s) => s.startsWith(Math.round(A1).toLocaleString('en-US'))) || lab.some((s) => /1,[23]\d\d m/.test(s)), 'and so does the label', lab.filter((s) => /m/.test(s)).slice(-2));
  await undo(); await wait(300);
  ps = await parcels();
  ok(ps[0].pts.length === 5 && Math.abs((await area(ps[0])) - A0) < 1e-6, 'undo puts the corner back');

  console.log('\n2. remove it; a triangle is refused');
  await menu(nc.x, nc.y, 'data-pc-m-rmcorner');
  ps = await parcels();
  ok(ps[0].pts.length === 4 && Math.abs((await area(ps[0])) - A0) < 1e-6, 'Remove this corner: four corners, the area again', ps[0].pts.length);
  await undo(); await redo();
  ok((await parcels())[0].pts.length === 4, 'undo and redo of the removal');
  await load([{ id: 'r5', name: 'Tri', pts: [{ x: 0, y: 0 }, { x: 40, y: 0 }, { x: 20, y: 30 }] }]);
  await select({ kind: 'parcel', id: 'r5' });
  await menu(40, 0, 'data-pc-m-rmcorner');
  ok((await parcels())[0].pts.length === 3 && /fewer than three/.test(await say()), 'a triangle: refused with the reason', await say());

  console.log('\n3. remove a side');
  await load([{ id: 'r6', name: 'House', pts: [{ x: 0, y: 0 }, { x: 40, y: 0 }, { x: 40, y: 20 }, { x: 36, y: 24 }, { x: 0, y: 24 }] }]);
  await select({ kind: 'parcel', id: 'r6' });
  await menu(38, 22, 'data-pc-m-rmside');
  ps = await parcels();
  ok(ps[0].pts.length === 4 && ps[0].pts[2].x === 40 && Math.abs(ps[0].pts[2].y - 24) < 1e-9, 'Remove this side on the short diagonal: four corners, the neighbors meet at (40, 24)', ps[0].pts);
  await shot('03-side-removed');
  await load([{ id: 'r7', name: 'Rect', pts: rect('x', 'x', 0, 0, 40, 30).pts }]);
  await select({ kind: 'parcel', id: 'r7' });
  await menu(20, 0, 'data-pc-m-rmside');
  ok((await parcels())[0].pts.length === 4 && /parallel/.test(await say()), 'a rectangle: refused, the neighbors are parallel', await say());

  console.log('\n4. a corner on a curved side, and the panel buttons');
  await load([{ id: 'r8', name: 'Round', pts: [{ x: 0, y: 0, b: 0.3 }, { x: 40, y: 0 }, { x: 40, y: 30 }, { x: 0, y: 30 }] }]);
  await select({ kind: 'parcel', id: 'r8' });
  const areaText = async () => (await planText('V-PROP-TEXT')).find((x) => / (sq m|m2|m²)/.test(x) || /ha$/.test(x));
  const Ar = await areaText();
  await page.fill('[data-pc-dist]', '20'); await page.click('[data-pc-addcorner]'); await wait(300);
  await click(10, -2);   // a click near the curved side: the side is the one nearest
  ps = await parcels();
  const b = ps[0].pts.slice(0, 2).map((q) => q.b);
  ok(ps[0].pts.length === 5 && b[0] > 0 && b[1] > 0, 'Add a corner at a typed distance on a curved side: both halves curve', ps[0].pts.slice(0, 3));
  const cs = await E(() => { const t = window.civilcraft.project.state.parcels[0].pts; const R = (a, c, bu) => { const ch = Math.hypot(c.x - a.x, c.y - a.y); return ch / (2 * Math.sin(2 * Math.atan(Math.abs(bu)))); }; return [R(t[0], t[1], t[0].b), R(t[1], t[2], t[1].b), R({ x: 0, y: 0 }, { x: 40, y: 0 }, 0.3)]; });
  ok(Math.abs(cs[0] - cs[1]) < 1e-6 && Math.abs(cs[0] - cs[2]) < 1e-6, 'both halves keep the radius', cs);
  ok((await areaText()) === Ar, 'the area is kept (as the label writes it)', [Ar, await areaText()]);
  await page.click('[data-pc-rmcorner]'); await wait(300); await click(20, 0);
  ok((await parcels())[0].pts.length === 4, 'Remove a corner from the panel asks for a click');
  await shot('04-curve');

  console.log('\n5. join two lots, keeping them');
  const lots = () => [rect('r11', 'Lot 101', 0, 0, 20, 25, { style: 'lot' }), rect('r12', 'Lot 102', 20, 0, 28, 25)];
  await load(lots());
  await select({ kind: 'parcel', id: 'r11', more: ['r12'] });
  await page.click('[data-pc-join]'); await wait(600);
  ps = await parcels();
  const j = ps[0];
  ok(ps.length === 1 && j.name === 'Lot 101' && j.members?.length === 2 && j.pts.length === 4 && Math.abs((await area(j)) - 1200) < 1e-6, 'one parcel Lot 101 of 1,200 m2 with two members', ps.map((p) => p.name));
  const txt = await planText('V-PROP-TEXT');
  ok(txt.includes('2 parcels') && txt.some((s) => /^1,200 /.test(s)), 'the label: total area and "2 parcels"', txt);
  ok(['Lot 101', 'Lot 102'].every((n) => txt.filter((s) => s === n).length >= 1) && (await planItems()) === 1, 'the one shared line is drawn as an inner line, with the member names', await planItems());
  await shot('05-joined');
  await select(null);
  ok((await page.textContent('[data-pc-list]')).includes('(2 parcels)') && (await page.locator('[data-pc-list] li').count()) === 1, 'the list shows it as one row with the count');
  await undo();
  ok((await parcels()).length === 2, 'undo: two lots'); await redo();
  ok((await parcels()).length === 1 && (await parcels())[0].members.length === 2, 'redo: joined again');
  await select({ kind: 'parcel', id: (await parcels())[0].id });
  ok(await page.isVisible('[data-pc-apart]') && !(await page.isVisible('[data-pc-addcorner]')), 'a joined parcel offers Take apart and not corner edits');
  await menu(10, 0);
  ok(await page.isVisible('[data-pc-m-apart]'), 'right-click on a joined parcel: Take apart'); await page.keyboard.press('Escape');
  const jid = (await parcels())[0].id;
  await select(null);
  // a parcel table placed on the plan lists it as one row
  await page.click('[data-pc-list] ~ div [data-ptb-add="parcels"]'); await page.waitForSelector('[data-ptb-dialog]');
  await page.click('[data-ptb-place]'); await wait(300); await click(0, 60);
  const tb = await planText('V-PROP-TABL');
  ok(tb.filter((s) => /^Lot 10/.test(s)).length === 1 && tb.some((s) => /Lot 101 \(2 parcels\)/.test(s)), 'the parcel table lists one row with the count', tb);
  await undo(); await wait(300);

  console.log('\n6. take apart');
  await select({ kind: 'parcel', id: jid });
  await page.click('[data-pc-apart]'); await wait(600);
  ps = await parcels();
  ok(ps.length === 2 && ps[0].name === 'Lot 101' && ps[1].name === 'Lot 102' && ps[0].style === 'lot' && !ps[0].members && Math.abs((await area(ps[0])) - 500) < 1e-6 && Math.abs((await area(ps[1])) - 700) < 1e-6, 'the two lots are back: names, areas, styles', ps.map((p) => [p.id, p.name, p.style]));
  ok(JSON.stringify(ps) === JSON.stringify((await E((f) => f, lots())).map((p) => ({ ...p }))) || ps[0].id === 'r11', 'with their own ids');

  console.log('\n7. lots that do not touch');
  await load([...lots().slice(0, 1), rect('r13', 'Far', 100, 0, 10, 10)]);
  await select({ kind: 'parcel', id: 'r11', more: ['r13'] });
  await page.click('[data-pc-join]'); await wait(400);
  ok((await parcels()).length === 2 && /share a boundary/.test(await say()), 'refused with the reason', await say());

  console.log('\n8. save, close, open');
  await load(lots());
  await select({ kind: 'parcel', id: 'r11', more: ['r12'] });
  await page.click('[data-pc-join]'); await wait(600);
  const saved = await E(() => JSON.stringify(window.civilcraft.project.toJSON()));
  const before = await parcels();
  await load(null, 'empty');
  ok((await parcels()).length === 0, 'closed (a new empty project)');
  await E(async (f) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(f, 'again.civilcraft.json'); }, saved); await wait(900);
  if (await page.$('.nh-offer [data-k="no"]')) { await page.click('.nh-offer [data-k="no"]'); await wait(200); }
  const after = await parcels();
  ok(after.length === 1 && JSON.stringify(after[0].members) === JSON.stringify(before[0].members) && JSON.stringify(after[0].pts) === JSON.stringify(before[0].pts), 'the joined parcel and its members are as left', { n: after.length });
  await E(() => window.civilcraft.command('fit')); await wait(500); await shot('08-reopened');
  const apart2 = after[0];
  await select({ kind: 'parcel', id: apart2.id }); await page.click('[data-pc-apart]'); await wait(400);
  ok((await parcels()).length === 2, 'and can still be taken apart');

  console.log('\n9. the Land records add-on beside a joined parcel');
  await load(lots());
  await select({ kind: 'parcel', id: 'r11', more: ['r12'] });
  await page.click('[data-pc-join]'); await wait(600);
  const jid2 = (await parcels())[0].id;
  await page.click('[data-settings-open]'); await page.waitForSelector('[data-app-settings][open]');
  if (!(await E(() => !!window.ccLandRecords))) await E(() => document.querySelector('[data-addon-toggle="land-records"]').click());
  await page.waitForFunction(() => !!window.ccLandRecords?.panel);
  await page.keyboard.press('Escape'); await wait(300);
  const tab = page.getByRole('tab', { name: /Land records/ }); if (await tab.count()) await tab.first().click(); await wait(500);
  await E(() => { for (const d of document.querySelectorAll('[data-lr-panel] details')) d.open = true; }); await wait(300);
  ok((await page.locator('[data-lr-pick]').count()) === 1 && (await page.locator(`[data-lr-pick="${jid2}"]`).count()) === 1, 'the add-on lists the joined parcel as one parcel', await page.locator('[data-lr-pick]').count());
  await shot('09-land-records');

  if (limited) console.log('  note: ' + limited + ' request(s) refused with 429');
  ok(!problems.length, 'no page errors', problems.slice(0, 5));
} catch (err) {
  fail++; console.log('  FAIL stopped: ' + (err.stack || err.message).slice(0, 900)); console.log(problems.slice(0, 5));
} finally { await browser.close(); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
