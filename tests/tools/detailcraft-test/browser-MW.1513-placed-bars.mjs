#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-MW.1513-placed-bars.mjs — DetailCraft: bars placed by hand in the 3D view and sets along a path (MW.1513), in the real app: a U bar
 * clicked on a wall face, a set along a path that turns a corner, the schedule and weights, a bar with any bends drawn on a level, save and
 * reopen, IFC out and back, undo and redo. No console errors.
 *
 *   tools/gpu-remote/run.sh --session mw1513 --lab --timeout 600 -- tools/detailcraft-test/browser-MW.1513-placed-bars.mjs --shots tmp/mw1513/shots
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : 'tmp/mw1513/shots';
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
const hand = () => dc(() => window.detailcraft.rcBuild.hand.map((g) => ({ id: g.recId, n: g.count, len: g.length, shape: g.shape, origins: g.polys.map((p) => p[0].map((v) => Math.round(v * 10) / 10)) })));
const total = () => dc(() => window.detailcraft.schedule.rows.reduce((s, r) => s + r.totalWeight, 0));
const value = (k) => page.locator(`[data-hand-value="${k}"]`).textContent();
const set = async (sel, v) => { await page.fill(sel, String(v)); await page.press(sel, 'Tab'); await wait(); };
const at = (p) => dc((q) => { const v = window.detailcraft.view, s = v.toScreen(q), r = v.canvas.getBoundingClientRect(); return { x: r.left + s.x, y: r.top + s.y }; }, p);
const clickAt = async (p) => { const s = await at(p); await page.mouse.click(s.x, s.y); await wait(); };
const act = async (a) => { await dc((x) => window.detailcraft.act(x), a); await wait(450); };
const modUrl = (file) => dc((f) => performance.getEntriesByType('resource').map((e) => e.name).find((n) => new URL(n).pathname.endsWith('/' + f)), file);
const select = async (id) => { await dc((i) => { window.detailcraft.setTool('select'); window.detailcraft.setSelection([{ kind: 'rchand', id: i }]); }, id); await wait(); };
const barButton = async () => { await page.click('[data-tab="rc"]'); await page.click('[data-rc-place-bar]'); await wait(); };

try {
  await ctx.addCookies(labCookie());
  await page.goto(`${BASE}/lab/detailcraft?space=paper`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.detailcraft, null, { timeout: 30000 });
  await dc(() => { const m = window.detailcraft.model; m.change('wall', (tx) => tx.addRc({ kind: 'wall', a: [0, 0], b: [4000, 0], z0: 0, z1: 3000, t: 250 })); m.change('slab', (tx) => tx.addRc({ kind: 'slab', x: 2000, y: 1625, z: 3000, L: 4000, B: 3000, t: 200 })); });
  await wait(800);
  await dc(() => window.detailcraft.act('fit')); await wait(900);
  const base = await total();

  // ---- (a) a U bar on the wall's face
  await barButton();
  ok((await dc(() => window.detailcraft.tool)) === 'bar' && await page.locator('#dc-hand-shape').isVisible(), 'the Concrete tab’s Place bar button starts the tool; its card shows');
  await page.selectOption('#dc-hand-shape', 'U'); await wait();
  ok(await page.locator('[data-hand-picture="U"] text').count() === 3, 'the card draws the U with its legs A, B, C');
  await set('#dc-hand-A', 200); await set('#dc-hand-B', 300); await set('#dc-hand-C', 300); await set('#dc-hand-cover', 30);
  const face = await dc(() => {
    const v = window.detailcraft.view, out = [];
    for (const p of [[2000, -125, 1500], [2000, 125, 1500]]) { const s = v.toScreen(p), r = v.canvas.getBoundingClientRect(); const h = v.pickRef({ x: s.x, y: s.y, w: r.width, h: r.height }, (q) => q && q.kind === 'rc'); out.push({ p, hit: h.point, n: h.normal }); }
    return out.find((o) => o.hit && Math.hypot(o.hit[0] - o.p[0], o.hit[1] - o.p[1], o.hit[2] - o.p[2]) < 30) || null;
  });
  ok(face && Math.abs(Math.abs(face.n[1]) - 1) < 0.01 && Math.sign(face.n[1]) === Math.sign(face.p[1]), 'a click on the wall gives the face’s own normal', JSON.stringify(face));
  await clickAt(face.p);
  ok(await page.locator('[data-hand-place]').count() === 1, 'the first click takes the place, the bar then turns');
  await shot('1-turning');
  await page.click('[data-hand-place]'); await wait(700);
  let b = await placed();
  const inside = b.length ? Math.abs(face.p[1]) - Math.abs(b[0].frame.o[1]) : null;
  ok(b.length === 1 && b[0].shape === 'U' && Math.abs(inside - 36) < 0.6, 'the U lies 36 mm inside the face (cover 30 + half of 12)', String(inside));
  const cut = await value('cut');
  ok(/^752 mm/.test(cut), 'Properties: cut length 752 mm (300 + 200 + 300 − 24 − 2 × 12)', cut);
  // the same U in a beam's schedule: a beam with U top bars, then a placed U with the beam's own legs
  const same = await dc(() => {
    const d = window.detailcraft, m = d.model;
    const bid = m.change('beam', (tx) => tx.addRc({ kind: 'beam', a: [0, -3000, 3000], b: [3000, -3000, 3000], top: { bar: 'H12', n: 2 }, bot: { bar: 'H12', n: 2 }, ends: { top: 'hook', bot: 'hook' } }));
    const g = d.rcBuild.byId.get(bid).res.groups.find((q) => q.shape === 'U');
    if (!g) return null;
    const hid = m.change('u', (tx) => tx.addPlaced({ bar: g.bar, shape: 'U', dims: g.dims, frame: { o: [0, -4000, 0], x: [1, 0, 0], y: [0, 0, 1] } }));
    const h = d.rcBuild.hand.find((q) => q.recId === hid);
    return { beam: g.length, placed: h.length };
  });
  ok(same && Math.abs(same.beam - same.placed) < 0.6, 'the same U lists the same cut length placed by hand as in a beam', JSON.stringify(same));
  await act('undo'); await act('undo');
  ok((await placed()).length === 1, 'two undos take the check beam away again');

  // ---- (b) a set of straight bars along a path
  await barButton();
  await page.selectOption('#dc-hand-shape', 'S'); await wait();
  await set('#dc-hand-A', 1000);
  await clickAt(face.p);
  await set('#dc-hand-turn', 90);
  await page.click('[data-hand-place]'); await wait(700);
  b = await placed();
  const sid = b[1]?.id;
  ok(b.length === 2 && Math.abs(b[1].frame.x[2] - 1) < 1e-6, 'a straight bar typed to 90° stands upright', JSON.stringify(b[1]?.frame));
  await page.click('[data-hand-along]'); await wait();
  await page.fill('#dc-hand-type', '0, 0, 3000; @2000, 0, 0; @0, 1500, 0'); await page.click('[data-hand-type] button[type=submit]'); await wait(600);
  const line = await page.locator('[data-hand-count]').textContent();
  ok(/^19 bars/.test(line), 'preview: 19 bars (ceil(3500 / 200) + 1), before the set is made', line);
  ok((await placed())[1].set === undefined && (await dc(() => window.detailcraft.view.preview?.length)) >= 19, 'the preview draws every bar and nothing is stored yet');
  await shot('2-preview');
  await page.click('[data-hand-make]'); await wait(800);
  let h = (await hand()).find((g) => g.id === sid);
  const corner = h.origins.filter((o) => Math.hypot(o[0] - 2000, o[1]) < 90);
  ok(h.n === 19 && corner.length === 0, '19 bars, none crowded into the corner', JSON.stringify(corner));
  const turns = await dc(() => { const g = window.detailcraft.rcBuild.hand.find((q) => q.set); return [g.info.n, g.info.max]; });
  ok(turns[1] <= 200.01, 'no two neighbours more than 200 apart', String(turns[1]));
  await shot('3-set');
  await select(sid);
  await page.selectOption('#dc-hand-rule', 'nAt'); await wait();
  await set('#dc-hand-s', 150); await set('#dc-hand-n', 8);
  h = (await hand()).find((g) => g.id === sid);
  ok(h.n === 8 && await value('count') === '8', 'a number of 8 at 150: 8 bars', String(h.n));
  await page.selectOption('#dc-hand-rule', 'max'); await wait();
  await set('#dc-hand-s', 200);
  ok((await hand()).find((g) => g.id === sid).n === 19, 'back to largest spacing 200: 19');
  ok((await page.inputValue('#dc-hp-path')).split('\n').length === 3, 'Properties lists the three path points');
  // Move (M) takes the set; its points and phase follow
  const p0 = (await placed()).find((x) => x.id === sid).set.path[0];
  await dc(() => { window.detailcraft.setTool('move'); });
  await clickAt([0, 0, 0]); await clickAt([6000, 0, 0]); await wait(600);
  const p1 = (await placed()).find((x) => x.id === sid).set.path[0];
  ok(Math.abs(p1[0] - p0[0] - 6000) < 1 && Math.abs(p1[2] - p0[2]) < 1, 'Move takes the set along', JSON.stringify([p0, p1]));
  await act('undo'); await select(sid);
  // the first bar's grips: it turns about the path, and Turn by does the same
  const grips2 = await dc(() => window.detailcraft.view.cornerGrips.list().map((g) => g.hand));
  ok(grips2.join() === 'path,path,path,first,turn', 'a set shows its path points, its first bar’s place and turn', grips2.join());
  await set('#dc-hp-turn', 90);
  const f1 = await dc(() => { const g = window.detailcraft.rcBuild.hand.find((q) => q.set); const p = g.polys[0], q = g.polys[g.polys.length - 1]; return [p[1].map((v, i) => v - p[0][i]), q[1].map((v, i) => v - q[0][i])]; });
  ok(Math.abs(f1[0][2]) < 1 && Math.abs(Math.abs(f1[0][1]) - 1000) < 1 && Math.abs(Math.abs(f1[1][0]) - 1000) < 1, 'turned by 90 about the path: the bars lie across each leg', JSON.stringify(f1));
  await act('undo');
  // a window drag in plan selects placed bars
  const got = await dc(async (u) => { const m = await import(u); const d = window.detailcraft; return m.selectionItems(d.model.state, d.built).filter((x) => x.ref.kind === 'rchand').length; }, await modUrl('winsel.js'));
  ok(got === 2, 'window selection sees the placed bar and the set', String(got));
  // drag the last path point
  const before = (await placed()).find((x) => x.id === sid).set.path;
  const s0 = await at(before[2]);
  await page.mouse.move(s0.x, s0.y); await page.mouse.down();
  const s1 = await at([before[2][0], before[2][1] + 600, before[2][2]]);
  await page.mouse.move(s1.x, s1.y, { steps: 6 }); await page.mouse.up(); await wait(700);
  const after = (await placed()).find((x) => x.id === sid).set.path;
  const n2 = (await hand()).find((g) => g.id === sid).n;
  ok(Math.abs(after[2][1] - before[2][1] - 600) < 120 && n2 > 19, 'dragging a path point: the set follows (' + n2 + ' bars)', JSON.stringify(after[2]));
  await act('undo');
  ok((await hand()).find((g) => g.id === sid).n === 19, 'one undo puts the point back');

  // ---- (c) schedule and totals
  const rows = await dc(() => window.detailcraft.schedule.rows.map((r) => ({ mark: r.mark, count: r.count, len: r.length, mass: r.mass, w: r.totalWeight, roles: r.roles })));
  const mine = rows.filter((r) => r.roles.some((x) => /hand|path/i.test(x)));
  ok(mine.length === 2 && mine.every((r) => Math.abs(r.mass - 0.888) < 0.001), 'the schedule lists both at 0.888 kg per m', JSON.stringify(mine));
  const sum = mine.reduce((s, r) => s + r.w, 0), now = await total();
  ok(Math.abs(now - base - sum) < 0.001 && Math.abs(sum - 0.8878 * (752 + 19 * 1000) / 1000) < 0.05, 'the model’s bar weight rose by exactly their sum ' + sum.toFixed(2) + ' kg', (now - base).toFixed(3));
  await page.click('[data-tab="bending"]'); await wait();
  const tab = await page.locator('[data-report]').innerText();
  ok(mine.every((r) => tab.includes(r.mark)) && /Set along a path/.test(tab), 'the Bar schedule tab shows both marks');

  // ---- (d) a bar with any bends, four points on a level
  await barButton();
  await page.selectOption('#dc-hand-shape', 'K'); await wait();
  await dc(() => { window.detailcraft.setView('plan'); }); await wait(600);
  await dc(() => window.detailcraft.act('fit')); await wait(900);
  for (const p of [[5000, -2000, 0], [6000, -2000, 0], [6000, -1500, 0], [6800, -1500, 0]]) await clickAt(p);
  await shot('4-k-points');
  await page.keyboard.press('Enter'); await wait(700);
  b = await placed();
  const k = b.find((x) => x.shape === 'K');
  ok(!!k && k.pts.length === 4 && Math.abs(k.frame.o[2]) < 0.5, 'Enter makes the K bar of four points on the level', JSON.stringify(k));
  await dc(() => window.detailcraft.setView('3d')); await wait(600);
  await dc(() => window.detailcraft.act('fit')); await wait(900);
  await shot('5-all');
  // a single bar's grips: its place and the end of its first leg
  const uid = (await placed()).find((x) => x.shape === 'U').id;
  await select(uid);
  const grips = await dc(() => window.detailcraft.view.cornerGrips.list().map((g) => ({ hand: g.hand, p: g.p })));
  ok(grips.length === 2 && grips[0].hand === 'place' && grips[1].hand === 'turn', 'a selected bar shows a place grip and a turn grip', JSON.stringify(grips));
  const o0 = (await placed()).find((x) => x.id === uid).frame.o;
  const g0 = await at(o0), g1 = await at([o0[0] + 700, o0[1], o0[2]]);
  await page.mouse.move(g0.x, g0.y); await page.mouse.down(); await page.mouse.move(g1.x, g1.y, { steps: 6 }); await page.mouse.up(); await wait(700);
  const o1 = (await placed()).find((x) => x.id === uid).frame.o;
  ok(Math.abs(o1[0] - o0[0] - 700) < 150, 'dragging the place grip moves the bar', JSON.stringify([o0, o1]));
  await act('undo');
  ok(Math.abs((await placed()).find((x) => x.id === uid).frame.o[0] - o0[0]) < 0.01, 'one undo puts it back');

  // a click on a bar selects its set; Move takes it along
  await select(sid);
  await act('duplicate');
  ok((await placed()).length === 4, 'duplicate copies the set');
  await page.keyboard.press('Delete'); await wait(600);
  ok((await placed()).length === 3, 'Delete removes it');

  // ---- (e) save, reopen, IFC out and back, undo and redo
  const before2 = await hand();
  const saved = await dc(() => window.detailcraft.model.toJSON());
  ok(JSON.parse(saved).version === 5 && JSON.parse(saved).rc.placed.length === 3, 'the saved file is version 5 with three records');
  const jsonFile = path.join(SHOTS, 'placed.json'); fs.writeFileSync(jsonFile, saved);
  const dl = page.waitForEvent('download', { timeout: 30000 });
  await dc(() => { window.detailcraft.act('ifc'); });
  await page.waitForSelector('dialog[open] button'); await page.locator('dialog[open] button', { hasText: /4(?!\.3|X3)/ }).first().click();
  const ifc = path.join(SHOTS, 'placed.ifc'); await (await dl).saveAs(ifc);
  const text = fs.readFileSync(ifc, 'utf8');
  ok((text.match(/IFCREINFORCINGBAR\(/g) || []).length >= 21 && /IFCRELASSIGNSTOGROUP/.test(text), 'IFC has every bar and the set as a group');
  for (let i = 0; i < 4; i++) await act('undo');
  const low = (await placed()).length;
  for (let i = 0; i < 4; i++) await act('redo');
  ok((await placed()).length === 3 && low < 3, 'undo and redo through it: ' + low + ' → 3');
  const sameBars = (x, y) => x.length === y.length && x.every((g) => y.some((q) => q.n === g.n && q.shape === g.shape && Math.abs(q.len - g.len) < 0.5));
  for (const [file, what] of [[jsonFile, 'the saved model reopened'], [ifc, 'the IFC opened']]) {
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForFunction(() => window.detailcraft, null, { timeout: 30000 });
    await page.setInputFiles('[data-file]', file);
    let got = true;
    await page.waitForFunction(() => window.detailcraft.model.state.rc?.placed?.length === 3, null, { timeout: 60000 }).catch(() => { got = false; });
    await wait(900);
    const loose = await dc(() => window.detailcraft.model.state.rc?.loose?.length || 0);
    const after2 = got ? await hand() : [];
    ok(got && loose === 0 && sameBars(before2, after2), what + ': placed bars again, same counts and lengths, none as loose bars', JSON.stringify({ loose, after: after2.map((g) => [g.shape, g.n, Math.round(g.len)]) }));
  }
  await dc(() => window.detailcraft.act('fit')); await wait(900);
  await shot('6-reopened');

  // ---- (f) a tie and an L, a path clicked in plan, rotate and mirror, the schedule file and the bending sheets
  await page.keyboard.press('Escape'); await wait();   // the import report
  await barButton();
  await page.selectOption('#dc-hand-shape', 'T'); await wait();
  await set('#dc-hand-A', 250); await set('#dc-hand-B', 450); await set('#dc-hand-C', 100);
  await dc(() => window.detailcraft.setView('plan')); await wait(600);
  await clickAt([5000, 2000, 0]); await page.keyboard.press('Enter'); await wait(700);
  let all = await placed();
  const tie = all.find((x) => x.shape === 'T');
  ok(!!tie && all.length === 4, 'a closed tie placed on the level, set with Enter', JSON.stringify(tie?.dims));
  await barButton();
  await page.selectOption('#dc-hand-shape', 'L'); await wait();
  await set('#dc-hand-A', 800); await set('#dc-hand-B', 250);
  await dc(() => window.detailcraft.setView('plan')); await wait(600);
  await clickAt([8000, 2000, 0]);
  await clickAt([8000, 2900, 0]); await wait(700);   // the second click turns it: straight up the plan = 90°
  all = await placed();
  const ell = all.find((x) => x.shape === 'L');
  ok(!!ell && Math.abs(ell.frame.x[1] - 1) < 1e-6, 'an L placed and turned to 90° by the second click', JSON.stringify(ell?.frame));
  await select(ell.id);
  await page.click('[data-hand-along]'); await wait();
  await dc(() => window.detailcraft.setView('plan')); await wait(700);
  for (const p of [[6000, 3000, 0], [9000, 3000, 0]]) await clickAt(p);
  const clicked = await page.locator('[data-hand-path] li').allTextContents();
  ok(clicked.length === 2 && clicked[0].startsWith('6000, 3000') && clicked[1].startsWith('9000, 3000'), 'a path clicked in plan', JSON.stringify(clicked));
  await page.keyboard.press('Enter'); await wait(800);
  const eset = (await placed()).find((x) => x.id === ell.id);
  ok(eset?.set?.path.length === 2 && (await hand()).find((g) => g.id === ell.id).n === 16, 'Enter makes the set: 16 bars over 3000 at 200');
  const moved = await dc(async ([id, u]) => {
    const X = await import(u), d = window.detailcraft, m = d.model;
    const lens = () => d.rcBuild.hand.find((g) => g.recId === id).count;
    const at = () => m.state.rc.placed.find((q) => q.id === id).set;
    m.change('rotate', (tx) => X.transformRefs(tx, tx.s, [{ kind: 'rchand', id }], X.rotateXf([6000, 3000], 90)));
    const r = { path: at().path, n: lens() };
    m.undo();
    m.change('mirror', (tx) => X.transformRefs(tx, tx.s, [{ kind: 'rchand', id }], X.mirrorXf([0, 0], [1, 0])));
    const k = { path: at().path, side: at().side, n: lens() };
    m.undo();
    return { r, k };
  }, [ell.id, await modUrl('transform.js')]).catch((e) => ({ err: String(e) }));
  ok(!moved.err && Math.abs(moved.r.path[1][0] - 6000) < 1 && Math.abs(moved.r.path[1][1] - 6000) < 1 && moved.r.n === 16 && moved.k.n === 16 && moved.k.path[0].join() !== '6000,3000,0', 'rotate and mirror take the set with its path', JSON.stringify(moved));
  const marks = await dc(() => window.detailcraft.schedule.rows.filter((r) => r.roles.some((x) => /hand|path/i.test(x))).map((r) => r.mark));
  const csvDl = page.waitForEvent('download', { timeout: 30000 });
  await dc(() => { window.detailcraft.act('bending'); });
  const csvFile = path.join(SHOTS, 'bending.csv'); await (await csvDl).saveAs(csvFile);
  const csv = fs.readFileSync(csvFile, 'utf8');
  ok(marks.length >= 4 && marks.every((m) => csv.includes(m)), 'the bar schedule CSV lists every placed mark', marks.join());
  await dc(() => { window.detailcraft.act('rc-sheets'); }); await wait(1500);
  const sheetsText = await dc(() => document.querySelector('dialog[open]') ? 'open' : '');
  ok(sheetsText === 'open', 'the reinforcement drawings open with placed bars in the model');
  await shot('7-sheets');
  await page.keyboard.press('Escape'); await wait();
} catch (e) {
  fail++; console.log('  FAIL stopped: ' + e.stack);
  await shot('stopped').catch(() => {});
}
ok(!problems.length, 'no console errors', problems.slice(0, 8).join(' | '));
console.log(`browser-MW.1513: ${pass} passed, ${fail} failed`);
await browser.close();
process.exit(fail ? 1 : 0);
