#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-MW.1656-bar-ends.mjs — DetailCraft: hooks and end fittings, cranks, Flip, Flip side and Split a set of placed bars (MW.1656) in the
 * real app, with the schedule, the sheets, IFC out and back, save and reopen. No console errors.
 *
 *   node tools/detailcraft-test/browser-MW.1656-bar-ends.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : 'tmp/mw1656/shots';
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


const v3 = async () => { await view('3d'); };
const bars = () => dc(() => window.detailcraft.rcBuild.hand.map((g) => ({ id: g.recId, n: g.count, len: g.length, polys: g.polys, ends: g.ends || null, cranks: g.cranks || null })));
const pointsOf = async (id) => (await bars()).filter((g) => g.id === id).flatMap((g) => g.polys);
const span = (polys, k) => { const v = polys.flat().map((p) => p[k]); return [Math.min(...v), Math.max(...v)]; };
const near = (a, b, t = 1) => Math.abs(a - b) <= t;
const panel = () => page.locator('[data-hand-props]').locator('xpath=..').innerText();
const lapsOf = (id) => dc((i) => { const g = window.detailcraft.rcBuild.hand.find((q) => q.recId === i); return g?.lapInfo ? g.lapInfo.bars.map((b, k) => ({ at: b.laps.map((l) => Math.round(l.at)) })) : null; }, id);
const addBar = (r) => dc((q) => window.detailcraft.model.change('t', (tx) => tx.addPlaced(q)), r);
const click = async (sel) => { await page.click(sel); await wait(550); };
const fitted = () => dc(() => window.detailcraft.view.fitBodies);

try {
  await ctx.addCookies(labCookie());
  await load();
  await page.click('[data-tab="rc"]'); await wait();
  // place a straight bar with the tool, then work it in Properties
  await dc(() => window.detailcraft.setTool('bar')); await wait(600);
  await pick('#dc-hand-bar', 'H16'); await pick('#dc-hand-shape', 'S'); await set('#dc-hand-A', 3000);
  await view('plan');
  const c0 = await at([0, 0, 0]); await page.mouse.move(c0.x, c0.y); await wait(150); await page.mouse.click(c0.x, c0.y); await wait(500);
  await page.click('[data-hand-place]'); await wait(700);
  const a = (await placed())[0];
  ok(a && a.shape === 'S', 'a straight bar is placed', JSON.stringify(a));
  await select(a.id); await view('plan');
  const plainLen = (await bars())[0].len;
  await pick('#dc-hp-end0', 'hook'); await pick('#dc-hp-endangle0', '180');
  await pick('#dc-hp-end1', 'hook'); await pick('#dc-hp-endangle1', '90');
  const h = (await placed())[0];
  ok(h.ends?.[0].angle === 180 && h.ends?.[1].angle === 90, 'start 180 hook, end 90 hook', JSON.stringify(h.ends));
  const said = await page.locator('[data-hand-end-note]').allInnerTexts();
  const adds = said.map((s) => /adds (\d+) mm/.exec(s)).filter(Boolean).map((m) => Number(m[1]));
  const len = (await bars())[0].len;
  ok(adds.length === 2 && near(len - plainLen, adds[0] + adds[1], 2), 'the cut length grows by the hook lengths the panel shows', JSON.stringify([plainLen, len, adds, said]));
  ok((await page.locator('[data-hand-value="cut"]').innerText()).includes(String(Math.round(len))), 'the totals show the new cut length');
  let line = await pointsOf(a.id);
  const x0 = a.frame.o[0];
  ok(span(line, 0)[0] < x0 - 20 && span(line, 0)[1] > x0 + 3020, 'both hooks are drawn past the straight', JSON.stringify([span(line, 0), span(line, 1)]));
  await shot('1-hooks');
  await view('3d'); await shot('1b-hooks-3d'); await view('plan'); await select(a.id);
  // the hook's far tip tells which end has which hook
  const tips = (l) => [l[0][0], l[0][l[0].length - 1]].sort((p, q) => p[0] - q[0]);
  const tl = tips(line);
  await click('[data-hand-flip]');
  line = await pointsOf(a.id);
  const tf = tips(line);
  ok((await placed())[0].flip === true && near(tl[0][0] - x0, x0 + 3000 - tf[1][0], 1) && near(tl[1][0] - (x0 + 3000), x0 - tf[0][0], 1) && !near(tl[0][0], tf[0][0], 5), 'Flip: the hooks change ends', JSON.stringify([tl, tf]));
  ok(near(span(line, 1)[0], a.frame.o[1], 1) && near((await bars())[0].len, len, 0.1), 'nothing else moves');
  await act('undo');
  ok(!(await placed())[0].flip, 'Flip is one undo step');

  // a crank at 1 m
  await select(a.id);
  await click('[data-hand-crank-add]');
  await set('#dc-hp-crankat0', 1000); await set('#dc-hp-crankoffset0', 40); await set('#dc-hp-cranklength0', 300);
  let r = (await placed())[0];
  ok(r.cranks?.[0].at === 1000 && r.cranks[0].offset === 40 && r.cranks[0].length === 300, 'a crank at 1 m, offset 40, length 300', JSON.stringify(r.cranks));
  line = await pointsOf(a.id);
  // the straight just before the end hook (the hook's own tip is the last point)
  const afterY = () => { const p = line[0].filter((q) => q[0] > x0 + 3000 - 1); return p.length ? p[0][1] - a.frame.o[1] : null; };
  ok(near(afterY(), 40, 0.5), 'the bar joggles and runs on parallel, 40 off', JSON.stringify(line[0]));
  await set('#dc-hp-crankoffset0', 60);
  ok((await placed())[0].cranks[0].offset === 40 && /steeper than 1 in 6/.test(await page.locator('body').innerText()), 'offset 60 over 300 is refused in words as too steep');
  await set('#dc-hp-cranklength0', 400); await set('#dc-hp-crankoffset0', 60);
  line = await pointsOf(a.id);
  ok((await placed())[0].cranks[0].offset === 60 && near(afterY(), 60, 0.5), 'over 400 mm the offset 60 is taken and the bar follows');
  await set('#dc-hp-cranklength0', 300);
  ok((await placed())[0].cranks[0].length === 400, '300 is refused again');
  await click('#dc-hp-cranksteep0'); await set('#dc-hp-cranklength0', 300);
  ok((await placed())[0].cranks[0].length === 300, 'ticked: the steeper crank is allowed');
  await shot('2-crank');
  // the grip for "at"
  const g = (await dc(() => window.detailcraft.view.cornerGrips.list().filter((q) => q.hand === 'crank').map((q) => q.p)))[0];
  ok(!!g, 'the crank has a grip');
  const m0 = await at(g), m1 = await at([g[0] + 500, g[1], g[2]]);
  await page.mouse.move(m0.x, m0.y); await page.mouse.down(); await page.mouse.move(m1.x, m1.y, { steps: 8 }); await page.mouse.up(); await wait(800);
  const moved = (await placed())[0].cranks[0].at;
  ok(near(moved, 1500, 30), 'dragging the grip moves the crank along the bar', String(moved));
  await act('undo');

  // coupler with typed sizes
  await select(a.id);
  await pick('#dc-hp-end1', 'coupler');
  ok(await page.inputValue('#dc-hp-endlength1') === '' && await page.inputValue('#dc-hp-enddia1') === '', 'fitting sizes start blank');
  const before = (await bars())[0].len;
  await set('#dc-hp-endlength1', 90); await set('#dc-hp-enddia1', 30);
  ok(near((await bars())[0].len, before, 0.01), 'a coupler does not change the cut length');
  await view('3d'); await shot('3-coupler');
  ok(await fitted() === 1, 'a sleeve in 3D', String(await fitted()));
  const sch = await dc(() => ({ f: window.detailcraft.schedule.fittings, rows: window.detailcraft.schedule.rows.length }));
  ok(sch.f.length === 1 && sch.f[0].kind === 'coupler' && sch.f[0].length === 90 && sch.f[0].dia === 30 && sch.rows === 1, 'a fitting row in the schedule', JSON.stringify(sch));
  await page.click('[data-tab="bending"]'); await wait();
  const tab = await page.locator('[data-report]').innerText();
  ok(/Coupler 90 long, 30 dia/.test(tab), 'the Bar schedule tab lists the coupler', tab.slice(0, 600));
  await shot('4-schedule');
  const sheets = await sheetText();
  const bend = sheets.find((q) => q.kind === 'rc-bending');
  ok(bend && bend.text.some((t) => /Coupler 90 long/.test(t)) && bend.text.some((t) => /Start hook 180°.*Crank 60 over 300 at 1000/.test(t)), 'the bending sheet shows the hook, the crank and the fitting', JSON.stringify(bend?.text));
  await dc(() => window.detailcraft.act('rc-sheets')); await wait(1500);
  await shot('5-sheet'); await page.keyboard.press('Escape'); await wait();
  const version = await dc(() => JSON.parse(window.detailcraft.model.toJSON()).version);
  ok(version === 7, 'the file is version 7', String(version));

  // IFC out and back
  const kept = JSON.stringify((await placed()).map(({ id, ...q }) => q)), keptLen = (await bars())[0].len;
  const own = await exportIfc('ends.ifc');
  const text = fs.readFileSync(own, 'utf8');
  ok(/IFCDISCRETEACCESSORY\(/.test(text) && /IFCRELCONNECTSELEMENTS\(/.test(text) && /IFCARCINDEX/.test(text) && /'OuterDiameter'/.test(text), 'IFC: arcs, and the coupler as its own element with its sizes');
  await openFile(own, () => window.detailcraft.model.state.rc?.placed?.length === 1);
  const back = await placed();
  ok(back.length === 1 && JSON.stringify(back.map(({ id, ...q }) => q)) === kept && near((await bars())[0].len, keptLen, 0.1), 'IFC opened again: hooks, crank and coupler', JSON.stringify(back));
  ok(await dc(() => (window.detailcraft.model.state.bolts || []).length) === 0, 'the coupler is not read as a loose bolt');

  // save and reopen
  const saved = await dc(() => window.detailcraft.model.toJSON());
  const file = path.join(SHOTS, 'ends.detailcraft'); fs.writeFileSync(file, saved);
  await openFile(file, () => window.detailcraft.model.state.rc?.placed?.length === 1);
  ok(JSON.stringify((await placed()).map(({ id, ...q }) => q)) === kept, 'saved and reopened: the same');

  // a set of 10 bars with laps, split at bar 6
  await load();
  await page.click('[data-tab="rc"]'); await wait();
  const sid = await addBar({ bar: 'H16', shape: 'S', dims: { A: 20000 }, frame: { o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0] }, set: { path: [[0, 0, 0], [0, 1800, 0]], rule: { kind: 'max', s: 200 }, startOff: 0, endOff: 0, side: 1 }, lapPlan: { mode: 'equal', half: true } });
  await select(sid); await view('plan');
  const whole = (await pointsOf(sid)).map((p) => JSON.stringify(p.map((q) => q.map(Math.round)))).sort();
  const lapsWhole = (await lapsOf(sid)).map((b) => b.at);
  await set('#dc-hp-splitbar', 6);
  await click('[data-hand-split]');
  let list = await placed();
  ok(list.length === 2, 'split at bar 6: two sets', JSON.stringify(list.length));
  const [p, q] = list;
  const counts = [];
  for (const s of list) counts.push((await lapsOf(s.id)).length);
  ok(counts.join() === '5,5', 'five bars each', counts.join());
  const halves = [...await pointsOf(p.id), ...await pointsOf(q.id)].map((l) => JSON.stringify(l.map((v) => v.map(Math.round)))).sort();
  ok(JSON.stringify(halves) === JSON.stringify(whole), 'no bar and no lap piece moved');
  const lapsNow = [...(await lapsOf(p.id)), ...(await lapsOf(q.id))].map((b) => b.at);
  ok(JSON.stringify(lapsNow) === JSON.stringify(lapsWhole), 'the lap places are the same', JSON.stringify([lapsWhole, lapsNow]));
  await shot('6-split');
  await select(q.id);
  await set('#dc-hand-s', 300);
  list = await placed();
  ok(list.find((s) => s.id === q.id).set.rule.s === 300 && list.find((s) => s.id === p.id).set.rule.s === 200 && (await lapsOf(p.id)).length === 5 && (await lapsOf(q.id)).length < 5, 'a new spacing changes only that set', JSON.stringify(list.map((s) => s.set.rule)));
  await act('undo'); await act('undo');
  list = await placed();
  ok(list.length === 1 && (await lapsOf(list[0].id)).length === 10, 'one more Undo joins them again');

  // a lapped set with a hook, a head and a crank: sheets and IFC
  await load();
  await page.click('[data-tab="rc"]'); await wait();
  await set('#dc-rc-stock', 6000);
  const hid = await addBar({ bar: 'H16', shape: 'S', dims: { A: 15000 }, frame: { o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0] }, set: { path: [[0, 0, 0], [0, 600, 0]], rule: { kind: 'fixed', n: 3 }, startOff: 0, endOff: 0, side: 1 }, lapPlan: { mode: 'equal' }, ends: [{ kind: 'hook', angle: 90 }, { kind: 'headed', side: 50, thick: 12 }], cranks: [{ at: 2000, offset: 30, length: 250, side: 1 }] });
  await select(hid); await view('plan');
  const ls = await sheetText(), es = ls.find((q) => q.kind === 'rc-element');
  ok(es && es.text.some((t) => /Start hook 90/.test(t) && /Crank 30 over 250/.test(t)) && es.text.some((t) => /Headed end 50 square/.test(t)), 'the lapped bar sheet shows the hook, the crank and the head', JSON.stringify(es?.text));
  ok(await fitted() === 3, 'three heads in 3D', String(await fitted()));
  await dc(() => window.detailcraft.act('rc-sheets')); await wait(1500); await shot('5b-lapped-sheet'); await page.keyboard.press('Escape'); await wait();
  const lf = await exportIfc('lapped.ifc');
  ok((fs.readFileSync(lf, 'utf8').match(/IFCDISCRETEACCESSORY\(/g) || []).length === 3, 'IFC: three fittings');
  await openFile(lf, () => window.detailcraft.model.state.rc?.placed?.length === 1);
  ok((await placed())[0].ends?.[1].side === 50 && (await placed())[0].cranks?.length === 1, 'read back with its ends and crank');

  // a crank at a lap: the piece before it joggles, the next stays on the line
  await load();
  await page.click('[data-tab="rc"]'); await wait();
  const cid = await addBar({ bar: 'H16', shape: 'S', dims: { A: 20000 }, frame: { o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0] }, lapPlan: { mode: 'at', at: [6000] }, cranks: [{ at: 4400, offset: 16, length: 200, side: 1 }] });
  await select(cid); await view('plan');
  await click('#dc-hp-cranklap0');
  const two = await pointsOf(cid);
  ok((await placed())[0].cranks[0].lap === true && two.length === 2 && near(span([two[0]], 1)[1], 16, 0.1) && near(span([two[1]], 1)[1], 0, 0.1), 'a crank at a lap: the two bars lie side by side as bent', JSON.stringify(two));
  await shot('6b-crank-at-lap');

  // flip side on a set of L bars
  await load();
  await page.click('[data-tab="rc"]'); await wait();
  const lid = await addBar({ bar: 'H16', shape: 'L', dims: { A: 1500, B: 600 }, frame: { o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0] }, set: { path: [[0, 0, 0], [0, 0, 1200]], rule: { kind: 'fixed', n: 5 }, startOff: 0, endOff: 0, side: 1 } });
  await select(lid); await view('3d');
  const legs = async () => { const l = (await pointsOf(lid))[0], o = l[0], e = l[l.length - 1], c = l[1]; return [e[0] - c[0], e[1] - c[1], e[2] - c[2]].map(Math.round); };
  const d0 = await legs(); await shot('7-L');
  await click('[data-hand-flipside]');
  const d1 = await legs(); await shot('7b-L-turned');
  ok(d0.every((v, i) => near(v, -d1[i], 1)) && d0.some((v) => Math.abs(v) > 500), 'Flip side: the legs point the other way', JSON.stringify([d0, d1]));
  await act('undo');
  ok(JSON.stringify(await legs()) === JSON.stringify(d0), 'one undo step');
  await select(lid); await click('[data-hand-flip]');
  ok((await placed())[0].flip === true && (await pointsOf(lid)).length === 5, 'Flip works on a set');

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
console.log(`browser-MW.1656: ${pass} passed, ${fail} failed`);
await browser.close();
process.exit(fail ? 1 : 0);
