#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-MW.1645-curved-bars.mjs — DetailCraft: placed bars that curve or leave one plane (MW.1645) in the real app: typed rows, lapping on
 * the curve, a drag along it, the three drawings, schedule, IFC out and back, a bar out of plane with its two views, a tight corner, clicks
 * on nodes in space, a corner dragged, and a bar read from a file made a placed bar. No console errors.
 *
 *   node tools/detailcraft-test/browser-MW.1645-curved-bars.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : 'tmp/mw1645/shots';
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' — ' + d : '')); } };
const browser = await launch();
const ctx = await browser.newContext({ viewport: { width: 1500, height: 950 }, acceptDownloads: true, ignoreHTTPSErrors: true });
await ctx.addInitScript(() => { window.showOpenFilePicker = undefined; window.showSaveFilePicker = undefined; });
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const dc = (fn, arg) => page.evaluate(fn, arg);
const wait = (ms = 350) => page.waitForTimeout(ms);
const shot = (n) => page.screenshot({ path: path.join(SHOTS, n + '.png') });
const placed = () => dc(() => window.detailcraft.model.state.rc?.placed || []);
const groups = (id) => dc((i) => window.detailcraft.rcBuild.hand.filter((g) => g.recId === i).map((g) => ({ n: g.count, len: Math.round(g.length), shape: g.shape, part: g.part || '', marks: g.marks?.length || 0, radii: g.radii || null, space: !!g.space })), id);
const info = (id) => dc((i) => { const g = window.detailcraft.rcBuild.hand.find((q) => q.recId === i), a = g.lapInfo; if (!a) return null;
  return { L: a.L, issues: a.issues, at: a.bars[0].laps.map((l) => l.at), bends: a.bars[0].line.bends.map((z) => ({ s0: z.s0, s1: z.s1, wide: z.wide })), total: a.bars[0].line.total }; }, id);
const set = async (sel, v) => { await page.fill(sel, String(v)); await page.press(sel, 'Tab'); await wait(); };
const pick = async (sel, v) => { await page.selectOption(sel, v); await wait(450); };
const act = async (a) => { await dc((x) => window.detailcraft.act(x), a); await wait(450); };
const select = async (id) => { await dc((i) => { window.detailcraft.setTool('select'); window.detailcraft.setSelection([{ kind: 'rchand', id: i }]); }, id); await wait(); };
const at = (p) => dc((q) => { const v = window.detailcraft.view, s = v.toScreen(q), r = v.canvas.getBoundingClientRect(); return { x: r.left + s.x, y: r.top + s.y }; }, p);
const view = async (v) => { await dc((x) => window.detailcraft.setView(x), v); await wait(600); await dc(() => window.detailcraft.act('fit')); await wait(900); };
const sheetText = () => dc(() => window.detailcraft.rc.sheets().map((s) => ({ title: s.title, kind: s.kind, text: s.items.filter((i) => i.k === 'text').map((i) => i.s), paths: JSON.stringify(s.items.filter((i) => i.k === 'path').map((i) => i.pts.map((p) => p.map(Math.round)))) })));
const load = async () => { await page.goto(`${BASE}/lab/detailcraft?space=paper`, { waitUntil: 'networkidle' }); await page.waitForFunction(() => window.detailcraft, null, { timeout: 40000 }); await page.addStyleTag({ content: '.tour-toast{display:none!important}' }); };

async function typeBar(rows) {
  await page.click('[data-tab="rc"]'); await wait();
  await dc(() => { window.detailcraft.setTool('select'); window.detailcraft.setSelection([]); window.detailcraft.setTool('bar'); }); await wait(600);
  await pick('#dc-hand-bar', 'H16');
  await pick('#dc-hand-shape', 'K');
  const before = (await placed()).length;
  await page.fill('#dc-hand-ktype', rows);
  await page.click('[data-hand-ktype] button[type="submit"]'); await wait(700);
  const list = await placed();
  return list.length > before ? list[list.length - 1] : null;
}
const T = 4000 * Math.tan(Math.PI / 6), END = 3000 + T;
const ARC = `0, 0, 0\n${END.toFixed(1)}, 0, 0, 4000\n${(END * 1.5).toFixed(1)}, ${(END * Math.sin(Math.PI / 3)).toFixed(1)}, 0`;

try {
  await ctx.addCookies(labCookie());
  await load();
  await page.click('[data-tab="rc"]'); await wait();
  await set('#dc-rc-stock', 6000);
  ok(await page.inputValue('#dc-rc-laparc') === '20', 'the setting for laps on curves reads 20 bar diameters');

  // (a) typed rows: 3 m, a 4 m radius arc of 60°, 3 m
  const a = await typeBar(ARC);
  ok(a && a.shape === 'K' && a.radii?.[0] === 4000 && a.pts.length === 3, '(a) typed rows make a bar with a 4000 radius', JSON.stringify(a));
  const version = await dc(() => JSON.parse(window.detailcraft.model.toJSON()).version);
  ok(version === 6, 'a file with a curved bar is version 6', String(version));
  await select(a.id); await view('plan');
  ok((await page.inputValue('#dc-hp-pts')).split('\n')[1].split(',').length === 4, 'the points box shows z and the radius');
  await pick('#dc-hp-lapmode', 'equal');
  let g = await groups(a.id), i = await info(a.id);
  const total = 6000 + 4000 * Math.PI / 3, arc = i.bends[0];
  ok(g.length === 2 && i.at.length === 1 && !i.issues.length && Math.abs(i.total - total) < 1, '(a) two pieces, one lap', JSON.stringify([g, i]));
  ok(arc.wide && i.at[0] + i.L / 2 > arc.s0 && i.at[0] - i.L / 2 < arc.s1, '(a) the lap lies on the arc', JSON.stringify(i));
  ok(Math.abs(g[0].len + g[1].len - total - i.L) <= 2 && g.every((q) => q.radii?.[0] === 4000), '(a) lengths along the centre line, each piece with its radius', JSON.stringify(g));
  await shot('1-arc');
  ok(await page.locator('[data-hand-lap-arc]').count() === 1 && (await sheetText()).some((q) => q.text.some((t) => /straight bar/.test(t))), '(a) Properties and the sheet say which lap length curves take');
  const grip = (await dc(() => window.detailcraft.view.lapGrips.list().map((q) => ({ p: q.p, a: q.a, at: q.at }))))[0];
  const s0 = await at(grip.p), s1 = await at(grip.p.map((v, k) => v - grip.a[k] * 400));
  await page.mouse.move(s0.x, s0.y); await page.mouse.down(); await page.mouse.move(s1.x, s1.y, { steps: 8 }); await page.mouse.up(); await wait(800);
  const j = await info(a.id);
  ok(j.at[0] < i.at[0] - 250 && j.at[0] + j.L / 2 > arc.s0 && !j.issues.length, '(a) the lap is dragged along the arc', JSON.stringify([i.at, j.at]));
  await shot('2-dragged');
  const seen = {};
  for (const d of ['side', 'ticks', 'mark']) {
    await pick('#dc-hp-lapdraw', d);
    const sh = (await sheetText()).find((q) => q.kind === 'rc-element');
    seen[d] = { marks: (await groups(a.id)).reduce((s, q) => s + q.marks, 0), paths: sh?.paths || '', radius: sh?.text.some((t) => t === 'R 4000') };
    await shot('3-draw-' + d);
  }
  ok(seen.side.marks === 0 && seen.ticks.marks === 2 && seen.mark.marks === 3, '(a) 3D: side by side, ticks, lap mark', JSON.stringify([seen.side.marks, seen.ticks.marks, seen.mark.marks]));
  ok(seen.side.paths && seen.side.paths !== seen.ticks.paths && seen.ticks.paths !== seen.mark.paths && seen.side.radius, '(a) the sheet changes with each and dimensions the radius');
  const rows = await dc(() => window.detailcraft.schedule.rows.filter((r) => r.elements.includes('placed')).map((r) => ({ mark: r.mark, len: r.length, roles: r.roles.join(' ') })));
  ok(rows.length === 2 && rows.every((r) => /radius 4000/.test(r.roles)), '(a) the schedule shows the pieces with the radius', JSON.stringify(rows));
  await page.click('[data-tab="bending"]'); await wait();
  ok((await page.locator('[data-report]').innerText()).includes('radius 4000'), '(a) the Bar schedule tab says it');
  await dc(() => window.detailcraft.act('rc-sheets')); await wait(1500);
  const nSheets = await page.locator('#dc-rc-sheet option').count();
  await shot('4-sheet');
  if (nSheets > 1) { await page.selectOption('#dc-rc-sheet', String(nSheets - 1)); await wait(800); await shot('4b-bending'); }
  ok(nSheets >= 2, 'the drawings window has the bar’s sheet and the bending sheet', String(nSheets));
  await page.keyboard.press('Escape'); await wait();

  const own = await exportIfc('curved.ifc');
  const text = fs.readFileSync(own, 'utf8');
  ok((text.match(/IFCREINFORCINGBAR\(/g) || []).length === 2 && /IFCARCINDEX/.test(text), 'IFC: two bars with true arcs');
  const lapped = await groups(a.id);
  await openFile(own, () => window.detailcraft.model.state.rc?.placed?.length === 1);
  const back = await placed();
  ok(back.length === 1 && back[0].radii?.[0] === 4000 && JSON.stringify(await groups(back[0].id)) === JSON.stringify(lapped), 'IFC opened again: the same pieces', JSON.stringify(back));

  // (b) another program's file: the arcs and radii stay, and the bar made a placed bar keeps them
  const other = path.join(SHOTS, 'other.ifc');
  fs.writeFileSync(other, text.replaceAll('detailcraft-hand', 'other-program'));
  await openFile(other, () => window.detailcraft.model.state.rc?.loose?.length === 2);
  const loose = await dc(() => window.detailcraft.model.state.rc.loose.map((b) => ({ id: b.id, rc: b.rc, radii: b.radii, pts: b.pts })));
  ok(loose.length === 2 && loose.every((b) => Math.abs((b.radii?.[0] ?? b.rc) - 4000) < 25), 'read by itself: two bars with their radii', JSON.stringify(loose.map((b) => [b.rc, b.radii])));

  // a bar of two different radii and out of plane, out as IFC, renamed, read, made placed
  await load();
  await page.click('[data-tab="rc"]'); await set('#dc-rc-stock', 6000);
  const two = await typeBar('0, 0, 0\n2500, 0, 0, 500\n2500, 2500, 0, 150\n2500, 2500, 2500');
  ok(two && two.radii?.join() === '500,150' && two.pts.some((p) => p[2]), '(c) typed out of plane with two radii', JSON.stringify(two));
  const f2 = await exportIfc('two.ifc');
  fs.writeFileSync(other, fs.readFileSync(f2, 'utf8').replaceAll('detailcraft-hand', 'other-program'));
  await openFile(other, () => window.detailcraft.model.state.rc?.loose?.length === 1);
  const lb = await dc(() => window.detailcraft.model.state.rc.loose[0]);
  ok(lb.radii?.length === 2 && Math.abs(lb.radii[0] - 500) < 1 && Math.abs(lb.radii[1] - 150) < 1, '(c) the loose bar keeps both radii', JSON.stringify(lb));
  await dc((x) => { window.detailcraft.setTool('select'); window.detailcraft.setSelection([{ kind: 'rcbar', id: x }]); }, lb.id); await wait();
  await page.click('[data-rc-make-placed]'); await wait(700);
  const made = (await placed())[0];
  ok(made && made.radii?.map(Math.round).join() === '500,150' && made.pts.length === 4 && made.pts.some((p) => Math.abs(p[2] || 0) > 2000) && (await dc(() => window.detailcraft.model.state.rc.loose.length)) === 0,
    '(c) Make it a placed bar keeps points in space and radii', JSON.stringify(made));

  // (d) one leg turned 90° out of plane, longer than stock
  await load();
  await page.click('[data-tab="rc"]'); await set('#dc-rc-stock', 6000);
  const n = await typeBar('0, 0, 0\n2000, 0, 0\n2000, 2000, 0\n2000, 2000, 5000');
  await select(n.id); await view('3d');
  await pick('#dc-hp-lapmode', 'equal');
  i = await info(n.id); g = await groups(n.id);
  ok(g.length === 2 && !i.issues.length && i.bends.every((z) => !z.wide && (i.at[0] + i.L / 2 <= z.s0 - 80 + 1 || i.at[0] - i.L / 2 >= z.s1 + 80 - 1)), '(d) lapped on a straight leg', JSON.stringify([g, i]));
  ok(g[0].space, '(d) the piece with both turns is not in one plane');
  const sh = (await sheetText()).find((q) => q.kind === 'rc-element');
  ok(sh.text.some((t) => /Plane of the first legs/.test(t)) && sh.text.some((t) => /View square to it/.test(t)) && sh.text.includes('Not in one plane'), '(d) the sheet shows two views and says not in one plane', JSON.stringify(sh.text));
  ok((await dc(() => window.detailcraft.schedule.rows.some((r) => r.roles.join(' ').includes('not in one plane')))), '(d) the schedule says so');
  await dc(() => window.detailcraft.act('rc-sheets')); await wait(1500); await shot('5-two-views');
  await page.keyboard.press('Escape'); await wait();
  // drag a corner in space: the grip on point 2
  await view('plan'); await select(n.id);
  const vg = await dc(() => window.detailcraft.view.cornerGrips.list().filter((q) => q.hand === 'vertex').map((q) => ({ i: q.i, p: q.p })));
  ok(vg.length === 3, 'a grip on every point after the first', String(vg.length));
  const v1 = vg.find((q) => q.i === 1), m0 = await at(v1.p), m1 = await at([v1.p[0] + 500, v1.p[1], v1.p[2]]);
  await page.mouse.move(m0.x, m0.y); await page.mouse.down(); await page.mouse.move(m1.x, m1.y, { steps: 8 }); await page.mouse.up(); await wait(800);
  const moved = (await placed())[0].pts[1];
  ok(Math.abs(moved[0] - 2500) <= 30 && Math.abs(moved[1]) <= 30, 'the point is dragged', JSON.stringify(moved));
  await act('undo');
  ok((await placed())[0].pts[1][0] === 2000, 'one undo takes it back');

  // a set of such bars: its first bar's points are grips too
  const sid = await dc(() => window.detailcraft.model.change('s', (tx) => tx.addPlaced({ bar: 'H16', shape: 'K', dims: {}, pts: [[0, 0], [5309.4, 0], [7964.1, 4598.1]], radii: [4000], frame: { o: [0, -6000, 0], x: [1, 0, 0], y: [0, 1, 0] }, set: { path: [[0, -6000, 0], [0, -6000, 900]], rule: { kind: 'fixed', n: 4 }, startOff: 0, endOff: 0, side: 1 }, lapPlan: { mode: 'equal' } })));
  await select(sid);
  ok((await groups(sid)).reduce((t, q) => t + q.n, 0) === 8 && (await dc(() => window.detailcraft.view.cornerGrips.list().filter((q) => q.hand === 'vertex').length)) === 2, 'a set of four curved bars: eight pieces and a grip on each point of the first');

  // (e) a corner radius of 3 diameters takes no lap
  await load();
  await page.click('[data-tab="rc"]'); await set('#dc-rc-stock', 6000);
  const t = await typeBar('0, 0, 0\n5000, 0, 0, 48\n5000, 5000, 0');
  await select(t.id);
  await pick('#dc-hp-lapmode', 'equal'); await set('#dc-hp-pts', '0, 0\n5000, 0, 0, 48\n5000, 5000');
  i = await info(t.id);
  ok(i.bends.length === 1 && !i.bends[0].wide && i.at.every((c) => c + i.L / 2 <= i.bends[0].s0 - 79 || c - i.L / 2 >= i.bends[0].s1 + 79), '(e) no lap on a 3 diameter corner', JSON.stringify(i));

  // (f) clicks on nodes in space: the end of another bar 1 m up
  await load();
  await page.click('[data-tab="rc"]'); await wait();
  await typeBar('3000, 3000, 1000\n5000, 3000, 1000');
  await view('3d');
  await dc(() => { window.detailcraft.setTool('select'); window.detailcraft.setSelection([]); window.detailcraft.setTool('bar'); }); await wait(600);
  await pick('#dc-hand-shape', 'K');
  for (const p of [[0, 0, 0], [3000, 0, 0], [3000, 3000, 1000]]) { const s = await at(p); await page.mouse.move(s.x, s.y); await wait(150); await page.mouse.click(s.x, s.y); await wait(500); }
  await shot('6-clicks');
  await page.click('[data-hand-finish]'); await wait(700);
  const c = (await placed())[1];
  ok(c && c.pts.length === 3 && Math.abs((c.pts[2][2] || 0) - 1000) < 1, '(f) a clicked node in space keeps its height', JSON.stringify(c));

  async function exportIfc(name) {
    const d = page.waitForEvent('download', { timeout: 30000 }).catch((e) => e);
    await dc(() => { window.detailcraft.act('ifc'); });
    await page.waitForSelector('dialog[open] button', { timeout: 8000 }).then(() => page.locator('dialog[open] button', { hasText: /4(?!\.3|X3)/ }).first().click()).catch(() => {});
    const got = await d;
    if (!got.saveAs) throw got;
    const f = path.join(SHOTS, name); await got.saveAs(f);
    return f;
  }
  async function openFile(file, test) {
    await load();
    await page.setInputFiles('[data-file]', file);
    await page.waitForFunction(test, null, { timeout: 60000 }).catch(() => {});
    await wait(900); await page.keyboard.press('Escape'); await wait();
  }
} catch (e) {
  fail++; console.log('  FAIL stopped: ' + e.stack);
  await shot('stopped').catch(() => {});
}
ok(!problems.length, 'no console errors', problems.slice(0, 8).join(' | '));
console.log(`browser-MW.1645: ${pass} passed, ${fail} failed`);
await browser.close();
process.exit(fail ? 1 : 0);
