#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-MW.1514-bar-laps.mjs — DetailCraft: laps on bars placed by hand (MW.1514) in the real app: a straight, a U and a bent bar longer
 * than the stock length, a refusal, a set half lapped at one section, the three drawings in 3D and on a sheet, the schedule, a bar read
 * from an IFC made a placed bar, save and reopen, undo and redo. No console errors.
 *
 *   tools/gpu-remote/run.sh --session mw1514 --lab --timeout 600 -- tools/detailcraft-test/browser-MW.1514-bar-laps.mjs --shots tmp/mw1514/shots
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : 'tmp/mw1514/shots';
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' — ' + d : '')); } };
const browser = await launch();
const ctx = await browser.newContext({ viewport: { width: 1500, height: 950 }, acceptDownloads: true });
await ctx.addInitScript(() => { window.showOpenFilePicker = undefined; window.showSaveFilePicker = undefined; });
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const dc = (fn, arg) => page.evaluate(fn, arg);
const wait = (ms = 350) => page.waitForTimeout(ms);
const shot = (n) => page.screenshot({ path: path.join(SHOTS, n + '.png') });
const placed = () => dc(() => window.detailcraft.model.state.rc?.placed || []);
const groups = (id) => dc((i) => window.detailcraft.rcBuild.hand.filter((g) => g.recId === i).map((g) => ({ n: g.count, len: g.length, shape: g.shape, part: g.part || '', marks: g.marks?.length || 0 })), id);
const info = (id) => dc((i) => { const g = window.detailcraft.rcBuild.hand.find((q) => q.recId === i), a = g.lapInfo; if (!a) return null;
  return { L: a.L, issues: a.issues, bars: a.bars.map((b) => ({ at: b.laps.map((l) => l.at), zones: b.line.bends.map((z) => [z.s0, z.s1]), total: b.line.total, straights: b.line.straights.map((s) => [s.s0, s.s1]) })) }; }, id);
const set = async (sel, v) => { await page.fill(sel, String(v)); await page.press(sel, 'Tab'); await wait(); };
const pick = async (sel, v) => { await page.selectOption(sel, v); await wait(450); };
const act = async (a) => { await dc((x) => window.detailcraft.act(x), a); await wait(450); };
const select = async (id) => { await dc((i) => { window.detailcraft.setTool('select'); window.detailcraft.setSelection([{ kind: 'rchand', id: i }]); }, id); await wait(); };
const addBar = (r) => dc((x) => window.detailcraft.model.change('bar', (tx) => tx.addPlaced(x)), { bar: 'H16', dims: {}, frame: { o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0] }, ...r });
const log = () => dc(() => document.body.innerText);
const at = (p) => dc((q) => { const v = window.detailcraft.view, s = v.toScreen(q), r = v.canvas.getBoundingClientRect(); return { x: r.left + s.x, y: r.top + s.y }; }, p);
const view = async (v) => { await dc((x) => window.detailcraft.setView(x), v); await wait(600); await dc(() => window.detailcraft.act('fit')); await wait(900); };
const lapObjects = () => dc(() => { let n = 0; window.detailcraft.view.root.traverse((o) => { if (o.userData.lapMarks) n += o.userData.lapMarks; }); return n; });
const sheetPaths = () => dc(() => { const s = window.detailcraft.rc.sheets().find((x) => x.kind === 'rc-element' && x.items.length); return s ? JSON.stringify(s.items.filter((i) => i.k === 'path').map((i) => i.pts.map((p) => p.map(Math.round)))) : ''; });
const zonesClear = (a) => a.bars.every((b) => b.at.every((c) => b.zones.every(([s0, s1]) => c + a.L / 2 <= s0 - 80 + 0.5 || c - a.L / 2 >= s1 + 80 - 0.5)));

try {
  await ctx.addCookies(labCookie());
  await page.goto(`${BASE}/lab/detailcraft?space=paper`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.detailcraft, null, { timeout: 30000 });
  await page.click('[data-tab="rc"]'); await wait();
  await set('#dc-rc-stock', 6000);
  ok(await page.inputValue('#dc-rc-lapclear') === '5', 'the settings show 5 bar diameters clear of a bend beside the stock length');

  // (a) straight, 14 m
  const a = await addBar({ shape: 'S', dims: { A: 14000 } });
  await select(a); await view('3d');
  ok((await groups(a)).length === 1, 'a new long bar has no laps until asked');
  await pick('#dc-hp-lapmode', 'equal');
  let g = await groups(a), i = await info(a);
  const sum = g.reduce((s, q) => s + q.len * q.n, 0);
  ok(g.length === 3 && g.map((q) => q.part).join('') === 'abc' && i.bars[0].at.length === 2, '(a) three pieces, two laps', JSON.stringify(g));
  ok(Math.abs(sum - 14000 - 2 * i.L) < 0.5, '(a) pieces sum to 14 m + two laps of ' + i.L, String(sum));
  const note = await page.locator('[data-hand-lap-length]').textContent();
  ok(note.includes(String(i.L)) && /cover 50/.test(note) && /single bar/.test(note), 'the lap length names its inputs', note);
  ok(await page.locator('[data-hand-laps] li').count() === 2, 'Properties lists both lap places');
  await shot('1-straight');

  // (b) U bar: legs 4 m, 7 m, 4 m, lying level
  await view('plan');
  const u = await addBar({ shape: 'U', dims: { A: 7000, B: 4000, C: 4000 }, frame: { o: [0, 2000, 0], x: [1, 0, 0], y: [0, 1, 0] } });
  await select(u); await view('plan');
  await pick('#dc-hp-lapmode', 'equal');
  i = await info(u);
  ok(i.bars[0].at.length === 2 && zonesClear(i), '(b) two laps, none within 80 mm of a bend', JSON.stringify(i.bars[0]));
  const grips = await dc(() => window.detailcraft.view.lapGrips.list().map((q) => ({ key: q.key, p: q.p, a: q.a, at: q.at })));
  ok(grips.length === 2, 'one grip per lap', String(grips.length));
  const gr = grips[0], zone = i.bars[0].zones[0];
  const s0 = await at(gr.p), s1 = await at(gr.p.map((v, k) => v - gr.a[k] * 3000));
  await page.mouse.move(s0.x, s0.y); await page.mouse.down(); await page.mouse.move(s1.x, s1.y, { steps: 8 }); await shot('2-dragging'); await page.mouse.up(); await wait(700);
  const j = await info(u);
  ok(Math.abs(j.bars[0].at[0] - (zone[1] + 80 + j.L / 2)) < 1 && zonesClear(j), '(b) dragged into the bend: stops at the zone edge', JSON.stringify([j.bars[0].at, zone]));
  ok((await placed()).find((q) => q.id === u).lapPlan.mode === 'at', 'the laps are now by hand');
  await act('undo');
  ok((await placed()).find((q) => q.id === u).lapPlan.mode === 'equal', 'one undo takes the drag back');

  // (c) K bar of five points with a 0.4 m straight
  const k = await addBar({ shape: 'K', pts: [[0, 0], [5000, 0], [5000, 3000], [5400, 3000], [5400, 7600]], frame: { o: [9000, 0, 0], x: [1, 0, 0], y: [0, 1, 0] }, lapPlan: { mode: 'equal' } });
  await select(k);
  i = await info(k);
  const sh = i.bars[0].straights[2];
  ok(i.bars[0].at.length >= 2 && !i.issues.length && zonesClear(i) && i.bars[0].at.every((c) => c + i.L / 2 < sh[0] || c - i.L / 2 > sh[1]), '(c) the laps avoid the 0.4 m straight', JSON.stringify(i.bars[0]));
  await set('#dc-rc-stock', 6000).catch(() => {});
  await set('#dc-hp-pts', '0, 0\n900, 0\n900, 900\n1300, 900\n1300, 2000');
  await page.click('[data-tab="rc"]'); await set('#dc-rc-stock', 3000); await select(k);
  const refusal = await page.locator('[data-hand-lap-issue="lap-straight"]').textContent().catch(() => '');
  ok(/straight \d is \d+ mm long/.test(refusal) && (await groups(k)).length === 1, '(c) no lap fits: the refusal names the straight', refusal);
  await shot('3-refusal');
  await pick('#dc-hp-lapmode', 'none'); await pick('#dc-hp-lapmode', 'equal');
  ok((await placed()).find((q) => q.id === k).lapPlan.mode === 'none' && /straight \d is/.test(await log()), 'asking for laps on it is refused in words');
  await page.click('[data-tab="rc"]'); await set('#dc-rc-stock', 6000);

  // (d) a set of 10, half lapped at one section
  const s = await addBar({ shape: 'S', dims: { A: 14000 }, frame: { o: [0, -4000, 0], x: [1, 0, 0], y: [0, 1, 0] }, set: { path: [[0, -4000, 0], [0, -4000, 1800]], rule: { kind: 'fixed', n: 10 }, startOff: 0, endOff: 0, side: 1 } });
  await select(s);
  await pick('#dc-hp-lapmode', 'equal'); await pick('#dc-hp-laphalf', '1');
  i = await info(s);
  const c = i.bars.map((b) => b.at[0]);
  ok(c.length === 10 && new Set(c).size === 2 && c.every((v, n) => v === c[n % 2]), '(d) the laps alternate between two sections', JSON.stringify(c));
  const beforeDrag = i.bars.map((b) => b.at);

  // (f) the schedule: every piece and the weight
  const rows = await dc((id) => window.detailcraft.schedule.rows.filter((r) => r.elements.includes('placed')).map((r) => ({ mark: r.mark, count: r.count, len: r.length, w: r.totalWeight, mass: r.mass })), s);
  const marks = rows.map((r) => r.mark);
  ok(new Set(marks).size === marks.length && marks.some((m) => /a$/.test(m)) && marks.some((m) => /c$/.test(m)), '(f) each piece is a line with its letter', marks.join());
  const len = rows.reduce((t, r) => t + r.len * r.count, 0), w = rows.reduce((t, r) => t + r.w, 0);
  ok(rows.every((r) => Math.abs(r.mass - 1.578) < 0.001) && Math.abs(w - len / 1000 * rows[0].mass) < 0.001, '(f) total weight = length × 1.578 kg/m: ' + w.toFixed(3) + ' kg for ' + (len / 1000).toFixed(3) + ' m');
  await page.click('[data-tab="bending"]'); await wait();
  const tab = await page.locator('[data-report]').innerText();
  ok(marks.every((m) => tab.includes(m)), 'the Bar schedule tab lists them');
  const csvDl = page.waitForEvent('download', { timeout: 30000 });
  await act('bending');
  const csvFile = path.join(SHOTS, 'bending.csv'); await (await csvDl).saveAs(csvFile);
  ok(marks.every((m) => fs.readFileSync(csvFile, 'utf8').includes(m)), 'the CSV lists them');

  // (e) the three drawings, 3D and sheet: the straight bar alone
  await dc((ids) => window.detailcraft.model.change('rm', (tx) => tx.removePlaced(ids)), [u, k, s]);
  await select(a); await view('plan');
  const seen = {};
  for (const d of ['side', 'ticks', 'mark']) {
    await pick('#dc-hp-lapdraw', d);
    seen[d] = { m: await lapObjects(), sheet: await sheetPaths(), y: await dc(() => new Set(window.detailcraft.rcBuild.hand.map((q) => Math.round(q.polys[0][0][1]))).size) };
    await shot('4-draw-' + d);
  }
  ok(seen.side.m === 0 && seen.side.y === 2 && seen.ticks.m === 4 && seen.ticks.y === 1 && seen.mark.m === 6, '(e) 3D: side by side, 4 ticks, lap marks', JSON.stringify([seen.side.m, seen.side.y, seen.ticks.m, seen.ticks.y, seen.mark.m]));
  ok(seen.side.sheet && seen.side.sheet !== seen.ticks.sheet && seen.ticks.sheet !== seen.mark.sheet, '(e) the sheet view changes with each');
  await dc(() => window.detailcraft.act('rc-sheets')); await wait(1500);
  ok(await dc(() => !!document.querySelector('dialog[open]')), 'the drawings window opens'); await shot('5-sheet');
  await page.keyboard.press('Escape'); await wait();

  // Shift-drag moves the laps of a whole set
  const s2 = await addBar({ shape: 'S', dims: { A: 14000 }, frame: { o: [0, -4000, 0], x: [1, 0, 0], y: [0, 1, 0] }, set: { path: [[0, -4000, 0], [0, -5800, 0]], rule: { kind: 'fixed', n: 4 }, startOff: 0, endOff: 0, side: 1 }, lapPlan: { mode: 'equal' } });
  await select(s2); await view('plan');
  const gs = (await dc(() => window.detailcraft.view.lapGrips.list().map((q) => ({ p: q.p, a: q.a, at: q.at, bar: q.bar, j: q.j })))).find((q) => q.bar === 0 && q.j === 0);
  const before = (await info(s2)).bars.map((b) => b.at[0]);
  const m0 = await at(gs.p), m1 = await at(gs.p.map((v, n) => v - gs.a[n] * 600));
  await page.keyboard.down('Shift'); await page.mouse.move(m0.x, m0.y); await page.mouse.down(); await page.mouse.move(m1.x, m1.y, { steps: 8 }); await page.mouse.up(); await page.keyboard.up('Shift'); await wait(700);
  const after = (await info(s2)).bars.map((b) => b.at[0]);
  ok(after.every((v, n) => v < before[n] - 300) && new Set(after).size === 1, 'Shift-drag moves the laps of every bar of the set', JSON.stringify([before, after]));
  await act('undo');
  const m2 = await at(gs.p);
  await page.mouse.move(m2.x, m2.y); await page.mouse.down(); await page.mouse.move(m1.x, m1.y, { steps: 8 }); await page.mouse.up(); await wait(700);
  const alone = (await info(s2)).bars.map((b) => b.at[0]);
  ok(alone[0] < before[0] - 300 && alone.slice(1).every((v, n) => Math.abs(v - before[n + 1]) < 1), 'a drag without Shift moves one bar’s lap', JSON.stringify(alone));
  await dc((id) => window.detailcraft.model.change('rm', (tx) => tx.removePlaced([id])), s2);

  // (g) a bar read from an IFC: our export with the DetailCraft record renamed comes in as another program's bar
  console.log('open dialogs: ' + await dc(() => [...document.querySelectorAll('dialog[open]')].map((d) => { const n = d.textContent.slice(0, 60); d.close(); return n; }).join(' | ')));
  await dc(() => { window.detailcraft.model.change('lp', (tx) => tx.updatePlaced(window.detailcraft.model.state.rc.placed[0].id, { lapPlan: { mode: 'equal' }, mark: 'R7' })); });
  const own = await exportIfc('own.ifc');
  const text = fs.readFileSync(own, 'utf8');
  ok((text.match(/IFCREINFORCINGBAR\(/g) || []).length === 3 && (text.match(/"record"|\\"record\\"/g) || []).length <= 1, 'IFC: each piece is its own bar, the record written once', String((text.match(/IFCREINFORCINGBAR\(/g) || []).length));
  const open = async (file, test) => {
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForFunction(() => window.detailcraft, null, { timeout: 30000 });
    await page.setInputFiles('[data-file]', file);
    await page.waitForFunction(test, null, { timeout: 60000 }).catch(() => {});
    await wait(900); await page.keyboard.press('Escape'); await wait();
  };
  await open(own, () => window.detailcraft.model.state.rc?.placed?.length === 1);
  ok((await placed()).length === 1 && (await dc(() => window.detailcraft.model.state.rc.loose.length)) === 0, 'our own IFC reads back as one placed bar, not three');
  const one = path.join(SHOTS, 'loose.ifc');
  const src = await addSource();
  fs.writeFileSync(one, src);
  await open(one, () => window.detailcraft.model.state.rc?.loose?.length === 1);
  const lid = await dc(() => window.detailcraft.model.state.rc.loose[0].id);
  await dc(() => window.detailcraft.act('fit')); await wait(600);
  await page.click('[data-tab="rc"]'); await set('#dc-rc-stock', 6000);
  await dc((x) => { window.detailcraft.setTool('select'); window.detailcraft.setSelection([{ kind: 'rcbar', id: x }]); }, lid); await wait();
  await page.click('[data-rc-make-placed]'); await wait(700);
  let p = await placed();
  ok(p.length === 1 && p[0].shape === 'K' && (await dc(() => window.detailcraft.model.state.rc.loose.length)) === 0, '(g) the read bar is now a placed K bar; the read one is gone', JSON.stringify(p[0]));
  const nid = p[0].id;
  await select(nid);
  await pick('#dc-hp-lapmode', 'equal');
  const lapped = await groups(nid);
  ok(lapped.length === 3, '(g) and lapped', JSON.stringify(lapped));
  await act('undo'); await act('undo');
  ok((await placed()).length === 0 && (await dc(() => window.detailcraft.model.state.rc.loose.length)) === 1, 'two undos: the read bar back, one step for the change');
  await act('redo'); await act('redo');
  ok((await placed())[0]?.lapPlan?.mode === 'equal', 'redo');
  const saved = await dc(() => window.detailcraft.model.toJSON());
  const jf = path.join(SHOTS, 'laps.json'); fs.writeFileSync(jf, saved);
  await open(jf, () => window.detailcraft.model.state.rc?.placed?.length === 1);
  const again = await groups((await placed())[0].id);
  ok(JSON.stringify(again) === JSON.stringify(lapped), 'save and reopen: the same pieces', JSON.stringify(again));
  await shot('6-reopened');

  async function exportIfc(name) {
    const d = page.waitForEvent('download', { timeout: 30000 }).catch((e) => e);
    await dc(() => { window.detailcraft.act('ifc'); });
    await page.waitForSelector('dialog[open] button', { timeout: 8000 }).then(() => page.locator('dialog[open] button', { hasText: /4(?!\.3|X3)/ }).first().click()).catch(() => {});
    const got = await d;
    if (!got.saveAs) { console.log('  no download; on screen: ' + (await log()).slice(-900)); throw got; }
    const f = path.join(SHOTS, name); await got.saveAs(f);
    return f;
  }
  async function addSource() {
    await dc(() => { const m = window.detailcraft.model; m.change('rm', (tx) => tx.removePlaced(m.state.rc.placed.map((q) => q.id))); m.change('s', (tx) => tx.addPlaced({ bar: 'H16', shape: 'S', dims: { A: 14000 }, mark: 'R7', frame: { o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0] } })); });
    await wait(500);
    const f = await exportIfc('src.ifc');
    return fs.readFileSync(f, 'utf8').replaceAll('detailcraft-hand', 'other-program');
  }
} catch (e) {
  fail++; console.log('  FAIL stopped: ' + e.stack);
  await shot('stopped').catch(() => {});
}
ok(!problems.length, 'no console errors', problems.slice(0, 8).join(' | '));
console.log(`browser-MW.1514: ${pass} passed, ${fail} failed`);
await browser.close();
process.exit(fail ? 1 : 0);
