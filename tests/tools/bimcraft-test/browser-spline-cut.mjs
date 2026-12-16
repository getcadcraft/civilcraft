#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// gpu-with: public_html/assets/apps/bimcraft/dev/samples public_html/assets/apps/bimcraft/dev/drafting-spline.js tools/bimcraft-test/bk-page.mjs
/**
 * browser-spline-cut.mjs — MW.717 Trim and Break cut a drafting spline, on the real /lab/bimcraft page, with the mouse.
 *   1 Trim / extend: the far end goes at the edge, the rest does not move, Undo; 5 a spline that meets nothing: a message
 *   2 Split at one point: two splines; 3 a closed spline broken at two points keeps the side clicked
 *   4 save IFC and open again, save as DXF and open it in /lab/cadcraft; a ceiling plan and a drafting view; grips
 *   tools/gpu-remote/run.sh --session <name> --lab -- tools/bimcraft-test/browser-spline-cut.mjs --shots tmp/shots
 */
import fs from 'node:fs';
import path from 'node:path';
import { openLab, REPO, BASE, M } from './bk-page.mjs';
import * as gpu from '../gpu-remote/browser.mjs';

const HOUSE = path.join(REPO, 'public_html/assets/apps/bimcraft/dev/samples/sample-house.ifc');
const OUT = path.join(REPO, 'tmp/mw717');
fs.mkdirSync(OUT, { recursive: true });
process.env.BK_WAIT = 'load';   // the lab page keeps asking things, so it is never network-idle for long
const L = await openLab({ tag: 'bimcut', units: 'mm', viewport: { width: 1600, height: 1100 }, launcher: gpu });
const { page, ok, tool, mouseClick, settled, shot, inPage, at } = L;
const T0 = Date.now(), step = (s) => console.log('== ' + s + '  (' + ((Date.now() - T0) / 1000).toFixed(0) + ' s)');
const wait = (ms) => page.waitForTimeout(ms);
const click = (sel) => page.evaluate((s) => document.querySelector(s).click(), sel);
const status = () => page.textContent('[data-status]');
const hint = () => page.textContent('[data-model-hint]');
const download = async (act) => { const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 120000 }), act()]); const p = path.join(OUT, dl.suggestedFilename().replace(/[^\w. -]/g, '_')); await dl.saveAs(p); return { name: dl.suggestedFilename(), path: p, bytes: fs.readFileSync(p) }; };
const items = () => inPage(() => window.bimcraftDrafting.api.items().map((d) => ({ kind: d.kind, guid: d.guid, view: d.view, mode: d.mode, closed: d.closed, ctl: d.ctl, deg: d.deg, knots: d.knots, pts: d.pts, curve: d.curve })));
const splines = async () => (await items()).filter((d) => d.kind === 'spline');
const esc = async () => { await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await tool('select'); await wait(300); };
const openFile = async (file) => {
  await page.setInputFiles('[data-file]', file);
  await L.waitStatus(/^Opened /, 120000);
  if (!(await inPage(() => !!window.bimcraftPlan?.state?.on))) await click('[data-model-toggle]');
  await page.waitForFunction(() => window.bimcraftPlan?.state?.on && window.bimcraftPlan.state.data?.walls?.length > 0, null, { timeout: 120000 });
  await settled(); await wait(1200);
  await click('[data-model-layout="plan"]'); await wait(900); await settled();
  await inPage(() => { const b = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === 'No thanks'); if (b) b.click(); });
};
const clicks = async (pts) => { for (const p of pts) { await mouseClick(p[0], p[1]); await wait(230); } };
const done = async () => { await wait(600); await settled(); await wait(300); };
const show = (x0, y0, x1, y1) => page.evaluate(([x0, y0, x1, y1]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), L = 700 - r.left, R = r.width - 30, T = 250 - r.top, B = 980 - r.top; pv.scale = Math.min((R - L) / (x1 - x0), (B - T) / (y1 - y0)); pv.cx = (x0 + x1) / 2 - ((L + R) / 2 - r.width / 2) / pv.scale; pv.cy = (y0 + y1) / 2 + ((T + B) / 2 - r.height / 2) / pv.scale; pv.userMoved = true; pv.render(); }, [x0, y0, x1, y1]);
const gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** Distance from p to the drawn polyline. */
const off = (pts, p) => { let m = Infinity; for (let i = 0; i + 1 < pts.length; i++) { const a = pts[i], dx = pts[i + 1][0] - a[0], dy = pts[i + 1][1] - a[1], L2 = dx * dx + dy * dy, k = L2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2)) : 0; m = Math.min(m, Math.hypot(p[0] - a[0] - k * dx, p[1] - a[1] - k * dy)); } return m; };
/** The farthest a point of `piece` (evaluated on its curve) stands from the curve `whole`, mm, on the page's own module. */
const deviation = (piece, whole) => page.evaluate(async ([mod, p, w]) => { const S = await import(mod); let m = 0; const lo = p.knots[p.degree], hi = p.knots[p.ctrl.length]; for (let i = 0; i <= 200; i++) { const q = S.evalCurve(p, lo + (hi - lo) * i / 200), r = S.evalCurve(w, S.paramNear(w, q)); m = Math.max(m, Math.hypot(q[0] - r[0], q[1] - r[1])); } return m; }, [M('drafting-spline.js'), piece, whole]);
const drawSpline = async (pts, close = false) => { await tool('dspline'); await wait(300); await clicks(pts); if (close) { await mouseClick(pts[0][0], pts[0][1]); } else await page.keyboard.press('Enter'); await done(); await esc(); };
const drawLine = async (a, b) => { await tool('dline'); await wait(300); await clicks([a, b]); await page.keyboard.press('Enter'); await done(); await esc(); };
const trim = async (edgeAt, pieceAt) => { await esc(); await tool('trim'); await wait(400); await mouseClick(edgeAt[0], edgeAt[1]); await wait(400); await mouseClick(pieceAt[0], pieceAt[1]); await done(); };
const onCurve = (d, k) => d.pts[Math.floor((d.pts.length - 1) * k)];
const pick = async (p) => { await esc(); await mouseClick(p[0], p[1]); await wait(700); };
const byChange = async (fn) => { const n = (await L.changes()).length; await fn(); return (await L.changes()).length - n; };

await wait(4000);
step('open the sample house');
await openFile(HOUSE);
const box = await inPage(() => { const P = window.bimcraftPlan.state.data.walls.flatMap((w) => [w.a, w.b]); return { x0: Math.min(...P.map((p) => p[0])), y0: Math.min(...P.map((p) => p[1])) }; });
const X = box.x0 - 20000, Y = box.y0 - 6000;
const view = () => show(X - 500, Y - 5600, X + 9800, Y + 1800);
await view(); await wait(400);

step('1 Trim / extend: the far end of a through-points spline, at a drafting line');
const P1 = [[X, Y], [X + 900, Y + 800], [X + 2100, Y - 300], [X + 3100, Y + 700], [X + 4000, Y + 100]];
await drawSpline(P1);
await drawLine([X + 3500, Y - 900], [X + 3500, Y + 1500]);
const whole = (await splines())[0];
ok(whole && whole.mode === 'through', 'a through-points spline and a line across it');
let made = await byChange(() => trim([X + 3500, Y + 1300], P1[4]));
ok((await hint()).includes('on a spline, the part you click is cut away'), 'the Trim hint says what a click does to a spline', await hint());
let S = await splines();
const cut = S[0];
ok(made === 1 && S.length === 1 && cut.mode === 'exact' && cut.guid === whole.guid, 'trimmed in one change: still one spline, kept exact', made + ' ' + JSON.stringify(S.map((d) => d.mode)) + ' ' + await status());
ok(cut && Math.abs(Math.max(...cut.pts.map((p) => p[0])) - (X + 3500)) < 0.01 && gap(cut.pts[0], whole.ctl[0]) < 0.01, 'the far end is cut at the line, the near end where it was', cut && String(Math.max(...cut.pts.map((p) => p[0])) - X));
const dev = await deviation(cut.curve, whole.curve);
ok(dev < 1e-4 && whole.ctl.slice(0, 4).every((p) => off(cut.pts, p) < 0.2), 'the rest of the curve has not moved (no jump at the placed points)', 'deviation ' + dev + ' mm');
await show(X + 2500, Y - 400, X + 3900, Y + 1000); await wait(400); await shot('mw717-01-trimmed-zoom'); await view();
await click('[data-undo]'); await done();
S = await splines();
ok(S.length === 1 && S[0].mode === 'through' && gap(S[0].pts.at(-1), whole.ctl[4]) < 0.01, 'Undo brings the whole spline back');

step('5 a spline that meets nothing: a message, nothing changes');
const P5 = [[X + 5500, Y + 200], [X + 6300, Y + 900], [X + 7200, Y + 100]];
await drawSpline(P5);
const n5 = (await L.changes()).length;
await trim([X + 3500, Y + 1300], P5[2]);
ok((await status()).includes('A spline cannot be lengthened') && (await L.changes()).length === n5, 'refused with a message', await status());
await esc();

step('2 Split at one point (the BREAK command)');
const before = (await splines())[0];
await esc(); await tool('wsplit'); await wait(400);
await view(); await wait(300);
const at1 = onCurve(before, 0.45);
await mouseClick(at1[0], at1[1]); await wait(400);
ok((await hint()).startsWith('Click a second point'), 'the first point is marked and the hint asks for the next', await hint());
made = await byChange(async () => { await page.keyboard.press('Enter'); await done(); });
S = await splines();
const two = S.filter((d) => d.mode === 'exact');
ok(made === 1 && two.length === 2 && S.length === 3, 'two splines in place of one, in one change', made + ' ' + JSON.stringify(S.map((d) => d.mode)) + ' ' + await status());
const d2 = Math.max(...await Promise.all(two.map((d) => deviation(d.curve, before.curve))));
ok(d2 < 1e-4 && gap(two[0].pts.at(-1), two[1].pts[0]) < 0.01, 'both on the old curve and meeting at the cut', 'deviation ' + d2);
await esc();
for (const d of two) {
  await pick(onCurve(d, 0.6));
  ok(await inPage(() => document.querySelector('[data-mp-splmode]')?.textContent === 'Exact curve (cut piece)' && !document.querySelector('[data-mp-splclosed]')), 'Properties shows a piece as a spline, not a polyline');
}
await shot('mw717-02-split');
// a grip of a piece moves its control point
const g = two[1].ctl[1], to = [g[0], g[1] + 300];
await pick(onCurve(two[1], 0.6));
{ const [x0, y0] = await at(g[0], g[1]), [x1, y1] = await at(to[0], to[1]); await page.mouse.move(x0, y0); await page.mouse.down(); await page.mouse.move(x1, y1, { steps: 8 }); await page.mouse.up(); await done(); }
let moved = (await splines()).find((d) => d.guid === two[1].guid);
ok(moved.ctl.length === two[1].ctl.length && gap(moved.ctl[1], to) < 150 && gap(moved.ctl[1], g) > 100, 'dragging a square grip reshapes a cut piece', JSON.stringify([g, moved.ctl[1]]));
await click('[data-undo]'); await done();

step('3 a closed spline broken at two points keeps the side clicked');
const C = [[X + 600, Y - 4200], [X + 2000, Y - 2600], [X + 3600, Y - 3600], [X + 3000, Y - 5000], [X + 1500, Y - 5100]];
await drawSpline(C, true);
const loop = (await splines()).find((d) => d.closed);
ok(!!loop, 'a closed spline drawn');
await tool('wsplit'); await wait(400);
await mouseClick(C[1][0], C[1][1]); await wait(400);
await mouseClick(C[3][0], C[3][1]); await wait(500);
ok((await hint()).startsWith('Click the side to keep'), 'two points: asks which side to keep', await hint());
await mouseClick(C[2][0], C[2][1] ); await done();
S = await splines();
const kept = S.find((d) => d.guid === loop.guid);
ok(kept && !kept.closed && kept.mode === 'exact' && off(kept.pts, loop.ctl[2]) < 1 && off(kept.pts, loop.ctl[0]) > 200 && off(kept.pts, loop.ctl[4]) > 200, 'one open spline remains: the side clicked (the shorter one)', kept && JSON.stringify([kept.closed, off(kept.pts, loop.ctl[2]), off(kept.pts, loop.ctl[0])]));
ok(await deviation(kept.curve, loop.curve) < 1e-4, 'on the old curve');
await shot('mw717-03-closed');
await click('[data-undo]'); await done();
// Trim opens a closed one: the stretch clicked between two crossings goes
await esc();
await drawLine([X + 2000, Y - 6000], [X + 2000, Y - 2200]);
await trim([X + 2000, Y - 2350], C[2]);
const opened = (await splines()).find((d) => d.guid === loop.guid);
ok(opened && !opened.closed && off(opened.pts, loop.ctl[0]) < 1 && off(opened.pts, loop.ctl[2]) > 200, 'Trim on a closed spline takes out the stretch clicked and leaves it open', opened && JSON.stringify([opened.closed, off(opened.pts, C[0]), off(opened.pts, C[2])]) + ' ' + await status());
await esc();
await shot('mw717-04-closed-trim');

step('a drafting polyline is split the same way; walls split as before');
await drawLine([X + 5500, Y - 2000], [X + 8500, Y - 2000]);
const nl = (await items()).filter((d) => d.kind === 'lines').length;
await tool('wsplit'); await wait(400);
await mouseClick(X + 6500, Y - 2000); await wait(300); await mouseClick(X + 7500, Y - 2000); await done();
const lines = (await items()).filter((d) => d.kind === 'lines');
ok(lines.length === nl + 1, 'a drafting line broken at two points is two', lines.length + ' of ' + nl);
await esc();
const wl = await inPage(() => { const W = window.bimcraftPlan.state.data.walls, w = [...W].sort((a, b) => b.len - a.len)[0]; return { n: W.length, a: w.a, b: w.b }; });
await show(Math.min(wl.a[0], wl.b[0]) - 3000, Math.min(wl.a[1], wl.b[1]) - 3000, Math.max(wl.a[0], wl.b[0]) + 3000, Math.max(wl.a[1], wl.b[1]) + 3000);
await tool('wsplit'); await wait(400);
await mouseClick(wl.a[0] + (wl.b[0] - wl.a[0]) * 0.57, wl.a[1] + (wl.b[1] - wl.a[1]) * 0.57); await done();
const nw = await inPage(() => window.bimcraftPlan.state.data.walls.length);
ok(nw === wl.n + 1, 'a wall still splits with one click', wl.n + ' -> ' + nw + ' ' + await status());
await click('[data-undo]'); await done(); await esc();

step('4 save IFC, open again; DXF into CadCraft');
await view(); await wait(300);
const want = await splines();
const saved = await download(() => click('[data-save]'));
await page.reload({ waitUntil: 'load', timeout: 120000 });
await page.waitForTimeout(4000);
await openFile(saved.path);
await view(); await wait(400);
const got = await splines();
const same = want.every((w) => { const d = got.find((x) => x.guid === w.guid); return d && d.mode === w.mode && d.closed === w.closed && d.pts.length === w.pts.length && d.pts.every((p, i) => gap(p, w.pts[i]) < 0.01); });
ok(got.length === want.length && same && got.some((d) => d.mode === 'exact'), 'opened again: the same curves', got.length + ' of ' + want.length + ' ' + JSON.stringify(got.map((d) => d.mode)));
await click('[data-model-cad]');
await page.waitForSelector('dialog[data-cad-dlg][open]');
await page.selectOption('[data-cad-format]', 'dxf');
const dxf = await download(() => page.click('[data-cad-save]'));
if (await inPage(() => !!document.querySelector('dialog[data-cad-dlg][open]'))) await page.keyboard.press('Escape');
const cc = await L.ctx.newPage();
const ccErrors = [];
cc.on('pageerror', (e) => ccErrors.push(e.message));
await cc.goto(BASE + '/lab/cadcraft', { waitUntil: 'load', timeout: 120000 });
await cc.waitForFunction(() => !!window.cadcraft, null, { timeout: 120000 });
await cc.setInputFiles('[data-file]', dxf.path);
await cc.waitForFunction(() => window.cadcraft.doc.all().some((e) => e.layer === 'A-DETL'), null, { timeout: 120000 });
const ents = await cc.evaluate(() => window.cadcraft.doc.all().filter((e) => e.layer === 'A-DETL' && /spline/i.test(e.type)).map((e) => JSON.parse(JSON.stringify(e))));
const counts = ents.map((e) => (e.control || e.ctrl || []).length).sort((a, b) => a - b);
const expect = got.map((d) => d.curve.ctrl.length).sort((a, b) => a - b);
ok(ents.length === got.length && counts.join() === expect.join(), 'CadCraft: SPLINE objects with the same control points', JSON.stringify([counts, expect]));
await cc.waitForTimeout(1500);
await cc.screenshot({ path: path.join(REPO, 'tmp/shots/mw717-05-cadcraft.png') });
ok(!ccErrors.length, 'CadCraft: no page errors', ccErrors.join(' | '));
await cc.close();
await page.bringToFront();

step('a ceiling plan and a drafting view');
const cutHere = async (label) => {
  await view(); await wait(400);
  const Q = [[X, Y], [X + 1000, Y + 800], [X + 2200, Y - 200], [X + 3400, Y + 600]];
  const had = (await splines()).map((d) => d.guid);
  await drawSpline(Q);
  await drawLine([X + 2800, Y - 900], [X + 2800, Y + 1500]);
  const mine = async () => (await splines()).filter((d) => !had.includes(d.guid));
  await trim([X + 2800, Y + 1300], Q[3]);
  let m = await mine();
  ok(m.length === 1 && m[0].mode === 'exact' && Math.abs(Math.max(...m[0].pts.map((p) => p[0])) - (X + 2800)) < 0.01, label + ': Trim cuts the spline', JSON.stringify(m.map((d) => d.mode)) + ' ' + await status());
  await esc(); await tool('wsplit'); await wait(400);
  const p = onCurve(m[0], 0.5);
  await mouseClick(p[0], p[1]); await wait(300); await page.keyboard.press('Enter'); await done();
  m = await mine();
  ok(m.length === 2, label + ': Split cuts it in two', m.length + ' ' + await status());
  await esc();
};
await page.selectOption('[data-model-viewkind]', 'rcp'); await done();
await cutHere('ceiling plan');
await page.selectOption('[data-model-viewkind]', 'plan'); await done();
await inPage(() => document.querySelector('[data-dv-new]').click()); await wait(600);
await click('[data-dv-make]'); await done(); await wait(600);
ok(await inPage(() => String(window.bimcraftPlan.state.callout || '').startsWith('drafting')), 'a drafting view is open');
await cutHere('drafting view');
await shot('mw717-06-drafting-view');

step('BREAK typed on the command line (the ribbon layout that has one)');
await page.evaluate(() => localStorage.setItem('bimcraft.input', JSON.stringify({ style: 'drafting', custom: [], tab: 0 })));
await page.reload({ waitUntil: 'load', timeout: 120000 });
await wait(4000);
await openFile(saved.path);
await view(); await wait(500);
const n8 = (await splines()).length;
const target = (await splines()).find((d) => !d.closed);
await page.fill('[data-input-cmdline]', 'BREAK'); await page.focus('[data-input-cmdline]'); await page.keyboard.press('Enter'); await wait(600);
ok(await inPage(() => window.bimcraftPlan.state.tool === 'wsplit'), 'BREAK starts the Split tool', await inPage(() => window.bimcraftPlan.state.tool));
await view(); await wait(400);
const p8 = onCurve(target, 0.5);
await mouseClick(p8[0], p8[1]); await wait(400);
await mouseClick(p8[0], p8[1]); await done();
ok((await splines()).length === n8 + 1, 'the same place clicked twice splits it there', (await splines()).length + ' of ' + n8 + ' ' + await status());
await shot('mw717-07-typed-break');
await page.evaluate(() => localStorage.removeItem('bimcraft.input'));

// the test machine's own library throttle (429) is not the build's
for (let i = L.problems.length - 1; i >= 0; i--) if (/status of 429.*api\/(library|account)\//.test(L.problems[i])) L.problems.splice(i, 1);
const rc = L.done();
await L.close();
process.exit(rc);
