#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// gpu-with: public_html/assets/apps/bimcraft/dev/samples public_html/assets/apps/cadcraft/dev/dxf.js tools/bimcraft-test/bk-page.mjs
/**
 * browser-drafting-spline.mjs — MW.660 drafting splines on the real /lab/bimcraft page, with the mouse.
 *   1 sample house, Level 1: a 5-point spline through points and one by control points; Undo takes each in one step
 *   2 grips: drag a point, pull out a new one, remove it with Delete; Convert to polyline at 50 mm; Trim cuts the polyline
 *   3 save IFC, open again: editable; Save as DXF: opened in /lab/cadcraft as SPLINE
 *   4 a detail piece with a spline placed twice; a sheet and its PDF
 *   tools/gpu-remote/run.sh --session <name> --lab -- tools/bimcraft-test/browser-drafting-spline.mjs --shots tmp/shots
 */
import fs from 'node:fs';
import path from 'node:path';
import { openLab, REPO, BASE, M } from './bk-page.mjs';
import * as gpu from '../gpu-remote/browser.mjs';

const HOUSE = path.join(REPO, 'public_html/assets/apps/bimcraft/dev/samples/sample-house.ifc');
const OUT = path.join(REPO, 'tmp/mw660');
fs.mkdirSync(OUT, { recursive: true });
const L = await openLab({ tag: 'bimspline', units: 'mm', viewport: { width: 1600, height: 1100 }, launcher: gpu });
const { page, ok, tool, mouseClick, settled, shot, inPage, at } = L;
const T0 = Date.now(), step = (s) => console.log('== ' + s + '  (' + ((Date.now() - T0) / 1000).toFixed(0) + ' s)');
const wait = (ms) => page.waitForTimeout(ms);
const click = (sel) => page.evaluate((s) => document.querySelector(s).click(), sel);
const status = () => page.textContent('[data-status]');
const download = async (act) => { const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 120000 }), act()]); const p = path.join(OUT, dl.suggestedFilename().replace(/[^\w. -]/g, '_')); await dl.saveAs(p); return { name: dl.suggestedFilename(), path: p, bytes: fs.readFileSync(p) }; };
const items = () => inPage(() => window.bimcraftDrafting.api.items().map((d) => ({ kind: d.kind, guid: d.guid, mode: d.mode, closed: d.closed, ctl: d.ctl, n: d.pts.length, pts: d.pts })));
const splines = async () => (await items()).filter((d) => d.kind === 'spline');
const esc = async () => { await page.keyboard.press('Escape'); await tool('select'); await wait(300); };
const openFile = async (file) => {
  await page.setInputFiles('[data-file]', file);
  await L.waitStatus(/^Opened /, 120000);
  if (!(await inPage(() => !!window.bimcraftPlan?.state?.on))) await click('[data-model-toggle]');
  await page.waitForFunction(() => window.bimcraftPlan?.state?.on && window.bimcraftPlan.state.data?.walls?.length > 0, null, { timeout: 120000 });
  await settled(); await wait(1200);
  await click('[data-model-layout="plan"]'); await wait(900); await settled();   // the split pane is too narrow to click in
  await inPage(() => { const b = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === 'No thanks'); if (b) b.click(); });
};
const clicks = async (pts) => { for (const p of pts) { await mouseClick(p[0], p[1]); await wait(220); } };
const done = async () => { await wait(600); await settled(); await wait(300); };
/** Press on a plan point, move to another, let go. */
const drag = async (a, b) => { const [x0, y0] = await at(a[0], a[1]), [x1, y1] = await at(b[0], b[1]); await page.mouse.move(x0, y0); await page.mouse.down(); await page.mouse.move(x1, y1, { steps: 8 }); await page.mouse.up(); await done(); };
/** Select the drafting item by clicking a point on its drawn curve. */
const pick = async (p) => { await esc(); await mouseClick(p[0], p[1]); await wait(700); };

step('open the sample house');
await openFile(HOUSE);
const box = await inPage(() => { const W = window.bimcraftPlan.state.data.walls, P = W.flatMap((w) => [w.a, w.b]); return { x0: Math.min(...P.map((p) => p[0])), y0: Math.min(...P.map((p) => p[1])), x1: Math.max(...P.map((p) => p[0])) }; });
const X = box.x0 - 20000, Y = box.y0 - 6000;   // open ground, clear of the house and its driveway
/** The box (mm) in the part of the plan the floating Draw bar does not cover (the right side of the canvas). */
const show = (x0, y0, x1, y1) => page.evaluate(([x0, y0, x1, y1]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), L = 700 - r.left, R = r.width - 30, T = 250 - r.top, B = 980 - r.top; pv.scale = Math.min((R - L) / (x1 - x0), (B - T) / (y1 - y0)); pv.cx = (x0 + x1) / 2 - ((L + R) / 2 - r.width / 2) / pv.scale; pv.cy = (y0 + y1) / 2 + ((T + B) / 2 - r.height / 2) / pv.scale; pv.userMoved = true; pv.render(); }, [x0, y0, x1, y1]);
const view = () => show(X - 500, Y - 3200, X + 4800, Y + 1800);
await view(); await wait(400);

step('1 two splines, five points each');
const P1 = [[X, Y], [X + 900, Y + 800], [X + 2100, Y - 300], [X + 3100, Y + 700], [X + 4000, Y + 100]];
const P2 = P1.map(([x, y]) => [x, y - 2000]);
await tool('dspline'); await wait(300);
ok(await inPage(() => !document.querySelector('[data-mopts="dspline"]').hidden && document.querySelector('[data-dr-splmode]').value === 'through'), 'Spline: the bar offers Through points / Control points');
const n0 = await L.changes();
await clicks(P1.slice(0, 3));
await shot('mw660-00-drawing');
await clicks(P1.slice(3)); await page.keyboard.press('Enter'); await done();
await page.selectOption('[data-dr-splmode]', 'control');
await clicks(P2); await page.keyboard.press('Enter'); await done();
await esc();
let S = await splines();
ok(S.length === 2 && S[0].mode === 'through' && S[1].mode === 'control' && S.every((s) => s.ctl.length === 5 && s.n > 40), 'two splines drawn, through and control, as smooth curves', JSON.stringify(S.map((s) => [s.mode, s.ctl.length, s.n])));
const near = (pts, p) => Math.min(...pts.map((q) => Math.hypot(q[0] - p[0], q[1] - p[1])));
ok(S[0].ctl.every((p) => near(S[0].pts, p) < 0.01) && near(S[1].pts, S[1].ctl[2]) > 50, 'the through one passes through its points; the control one does not reach its middle point', JSON.stringify([near(S[1].pts, S[1].ctl[2])]));
await shot('mw660-01-two');
await click('[data-undo]'); await done();
const afterOne = (await splines()).length;
await click('[data-undo]'); await done();
ok(afterOne === 1 && (await splines()).length === 0, 'Undo takes each away in one step');
await click('[data-act="redo"]'); await done(); await click('[data-act="redo"]'); await done();
S = await splines();
ok(S.length === 2, 'Redo brings both back');

step('2 grips');
await view();
const mid = S[0].pts[Math.floor(S[0].pts.length * 0.62)];
await pick(mid);
await shot('mw660-02-grips');
ok(await inPage(() => !!document.querySelector('[data-mp-splpoly]')), 'picked: Properties offers Convert to polyline');
const q = [X + 2100, Y - 900];
await drag(S[0].ctl[2], q);
let T = (await splines())[0];
ok(Math.hypot(T.ctl[2][0] - q[0], T.ctl[2][1] - q[1]) < 120 && near(T.pts, T.ctl[2]) < 0.01 && T.ctl.length === 5, 'a dragged point moves and the curve follows it', JSON.stringify(T.ctl[2]) + ' wanted ' + JSON.stringify(q));
await view(); await wait(300);
// a round grip between the last two points pulls out a new one
const midGrip = await page.evaluate(async (mod) => { const { spanMids } = await import(mod); const d = window.bimcraftDrafting.api.items().filter((x) => x.kind === 'spline')[0]; return spanMids({ mode: d.mode, pts: d.ctl, closed: d.closed })[3].p; }, M('drafting-spline.js'));
await drag(midGrip, [X + 3600, Y + 1200]);
T = (await splines())[0];
ok(T.ctl.length === 6, 'a round grip pulled out: six points', String(T.ctl.length) + ' ' + await status());
await view(); await wait(300);
await mouseClick(T.ctl[4][0], T.ctl[4][1]); await wait(500);
await shot('mw660-03-point-picked');
await page.keyboard.press('Delete'); await done();
const all = await splines();
ok(all.length === 2 && all[0].ctl.length === 5 && T.ctl.length === 6, 'the picked point goes with Delete; the spline stays', JSON.stringify(all.map((s) => s.ctl.length)) + ' ' + await status());

step('save IFC and open again');
const saved = await download(() => click('[data-save]'));
ok((saved.bytes.toString('latin1').match(/IFCBSPLINECURVEWITHKNOTS\(/g) || []).length >= 2, 'the IFC holds two B-spline curves: ' + saved.name);
const before = await splines();
await page.reload({ waitUntil: 'networkidle' });
await openFile(saved.path);
await view(); await wait(400);
const after = await splines();
ok(after.length === 2 && after.map((s) => s.mode + ':' + s.ctl.length).join() === before.map((s) => s.mode + ':' + s.ctl.length).join(), 'opened again: both splines, with their points', JSON.stringify(after.map((s) => [s.mode, s.ctl.length])));
await pick(after[1].pts[Math.floor(after[1].pts.length / 2)]);
ok(await inPage(() => document.querySelector('[data-mp-splmode]')?.textContent === 'Control points' && !!document.querySelector('[data-mp-splpoly]')), 'and they are editable');
await shot('mw660-04-reopened');

step('DXF, opened in CadCraft');
await esc();
await click('[data-model-cad]');
await page.waitForSelector('dialog[data-cad-dlg][open]');
await page.selectOption('[data-cad-format]', 'dxf');
const dxf = await download(() => page.click('[data-cad-save]'));
const cc = await L.ctx.newPage();
const ccErrors = [];
cc.on('pageerror', (e) => ccErrors.push(e.message));
await cc.goto(BASE + '/lab/cadcraft', { waitUntil: 'load', timeout: 120000 });
await cc.waitForFunction(() => !!window.cadcraft, null, { timeout: 120000 });
await cc.setInputFiles('[data-file]', dxf.path);
await cc.waitForFunction(() => window.cadcraft.doc.all().some((e) => e.layer === 'A-DETL'), null, { timeout: 120000 });
const got = await cc.evaluate(() => window.cadcraft.doc.all().filter((e) => e.layer === 'A-DETL').map((e) => ({ type: e.type, n: (e.control || e.ctrl || []).length, fit: (e.fit || []).length })));
ok(got.filter((e) => /spline/i.test(e.type)).length === 2, 'CadCraft: two SPLINE objects on A-DETL', JSON.stringify(got));
await cc.waitForTimeout(1500);
await cc.screenshot({ path: path.join(REPO, 'tmp/shots/mw660-05-cadcraft.png') });
ok(!ccErrors.length, 'CadCraft: no page errors', ccErrors.join(' | '));
await cc.close();
await page.bringToFront();
const dwgDlg = await inPage(() => !!document.querySelector('dialog[data-cad-dlg][open]'));
if (dwgDlg) await page.keyboard.press('Escape');

step('4 detail piece placed twice, sheet PDF');
await view(); await wait(400);
S = await splines();
await pick(S[0].pts[Math.floor(S[0].pts.length * 0.3)]);
await tool('dpsave'); await wait(300);
await page.fill('[data-dp-name]', 'Wave'); await page.dispatchEvent('[data-dp-name]', 'input');
await mouseClick(S[0].ctl[0][0], S[0].ctl[0][1]); await done();
ok(/Wave/.test(await status()), 'the spline saved as a detail piece', await status());
await esc();
await tool('dpiece'); await wait(300);
for (const x of [X, X + 4600]) { await mouseClick(x, Y - 3000); await done(); }
await esc();
const placed = await inPage(() => ({ n: window.bimcraftDrafting.api.items().filter((d) => d.kind === 'piece').length, curves: (window.bimcraftPlan.view.scene.drafting || []).filter((d) => d.spline).length }));
ok(placed.n === 2 && placed.curves === 4, 'placed twice: four spline curves on the plan (two drawn, two in pieces)', JSON.stringify(placed));
await show(X - 500, Y - 3800, X + 9500, Y + 2000); await wait(500);
await shot('mw660-06-pieces');
const level = await inPage(() => { const s = window.bimcraftPlan.state; return s.data.levels.find((l) => l.id === s.level).guid; });
await inPage(() => { for (const d of document.querySelectorAll('[data-pb-tree] details')) d.open = true; });
await click('[data-pb-newsheet]');
await page.waitForSelector('[data-sh-dialog]');
await click(`[data-sh-add="plan:${level}"]`); await wait(1500);
await shot('mw660-07-sheet');
const pdf = await download(() => page.click('[data-sh-pdf]'));
ok(pdf.bytes.toString('latin1').startsWith('%PDF'), 'the sheet PDF saved: ' + pdf.name + ' ' + pdf.bytes.length);
fs.copyFileSync(pdf.path, path.join(REPO, 'tmp/shots/mw660-sheet.pdf'));
if (await page.$('[data-sh-save]')) await click('[data-sh-save]');
await done();

step('Convert to polyline at 50 mm, then Trim');
await page.reload({ waitUntil: 'networkidle' });
await openFile(saved.path);
await view(); await wait(400);
S = await splines();
await pick(S[0].pts[Math.floor(S[0].pts.length * 0.6)]);
await page.fill('[data-mp-splspacing]', '50 mm'); await page.dispatchEvent('[data-mp-splspacing]', 'change');
const c0 = (await L.changes()).length;
await click('[data-mp-splpoly]'); await done();
const lines = (await items()).filter((d) => d.kind === 'lines');
const lens = lines[0] ? lines[0].pts.slice(1).map((p, i) => Math.hypot(p[0] - lines[0].pts[i][0], p[1] - lines[0].pts[i][1])) : [];
const c1 = (await L.changes()).length, left = (await splines()).length;
ok(lines.length === 1 && left === 1 && lens.length > 60 && Math.max(...lens) <= 50.01, 'Convert to polyline: straight pieces of at most 50 mm', lines.length + ' polyline(s), ' + left + ' spline(s) left, ' + lens.length + ' pieces, longest ' + Math.max(...lens));
await click('[data-undo]'); await done();
ok(c1 > c0 && (await splines()).length === 2 && !(await items()).some((d) => d.kind === 'lines'), 'and one Undo brings the spline back', c0 + ' -> ' + c1);
await click('[data-act="redo"]'); await done();
await view(); await wait(300);
await tool('dline'); await wait(300);
await clicks([[X + 3000, Y - 800], [X + 3000, Y + 1500]]); await page.keyboard.press('Enter'); await done(); await esc();
await view(); await wait(300);
await click('[data-mtool="trim"]'); await wait(500);
await mouseClick(X + 3000, Y + 1400); await wait(500);
const P = lines[0].pts;
const keep = P[Math.floor(P.length * 0.25)];
await mouseClick(keep[0], keep[1]); await done();
const cut = (await items()).find((d) => d.guid === lines[0].guid);
ok(cut && cut.pts.length < P.length && Math.abs(Math.max(...cut.pts.map((p) => p[0])) - (X + 3000)) < 60, 'Trim cuts the polyline at the edge', (cut ? cut.pts.length + ' of ' + P.length + ' points, to x ' + (Math.max(...cut.pts.map((p) => p[0])) - X).toFixed(0) : 'gone') + ' ' + await status());
await esc();
await shot('mw660-08-trimmed');

// the test machine's own library throttle (429) is not the build's
for (let i = L.problems.length - 1; i >= 0; i--) if (/status of 429.*api\/(library|account)\//.test(L.problems[i])) L.problems.splice(i, 1);
const rc = L.done();
await L.close();
process.exit(rc);
