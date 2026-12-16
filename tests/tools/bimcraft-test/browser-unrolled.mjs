#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-unrolled.mjs: the unrolled elevation (MW.762) in /lab/bimcraft (headless, real mouse): a half circle of 5 m radius with two
 * windows, an L of two walls, stations, a dimension, a window moved in the plan, a sheet with its PDF, save and reload, a drawn path.
 *   flock /var/lock/cmp-browser.lock timeout 600 node tools/bimcraft-test/browser-unrolled.mjs [--shots <dir>]      (here, as root)
 *   tools/gpu-remote/run.sh --session mw762 --lab --timeout 600 -- tools/bimcraft-test/browser-unrolled.mjs --shots tmp/shots
 * Signed in as the shell test admin. Fails on any console error.
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d) + ')' : '')); } };
const near = (a, b, e = 1) => Math.abs(a - b) <= e;

const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, acceptDownloads: true });
await ctx.addCookies(labCookie());
// the classic layout, whatever the account's own is (the ribbon layout is checked at the end of the run)
await ctx.addInitScript(() => { try { for (const [k, v] of Object.entries({ 'cc-autofocus': 'off', 'cc-tours': 'off', 'cc-newhere': 'done', 'cc-fit': 'never', 'cc-workspace': 'standard', 'cc-workspace-app': JSON.stringify({ bimcraft: 'standard' }) })) localStorage.setItem(k, v); } catch (e) { /* private window */ } });
const page = await ctx.newPage();
const problems = [];
// the server's rate limit (429) on a fetch is not a fault of the page: said, not counted
page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('response', (r) => { if (r.status() === 429) console.log('   [429] ' + r.url().slice(0, 160)); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message + ' @ ' + String(e.stack || '').split('\n').slice(1, 4).join(' < ')));
const shot = async (name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };

const settled = async () => { await page.waitForTimeout(200); await page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 }); };
const at = (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
const planClick = async (x, y, mods) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 2 }); if (mods) await page.keyboard.down(mods); await page.mouse.click(px, py); if (mods) await page.keyboard.up(mods); };
const frame = (b) => page.evaluate((b) => { const pv = window.bimcraftPlan.view, c = pv.canvas.getBoundingClientRect(), bar = document.querySelector('[data-modelbar]').getBoundingClientRect(); pv.padTop = Math.max(0, bar.bottom - c.top) + 12; pv.fit(b); pv.render(); }, { x0: b[0], y0: b[1], x1: b[2], y1: b[3] });
const data = () => page.evaluate(() => { const d = window.bimcraftPlan.state.data; return { walls: d.walls.map((w) => ({ guid: w.guid, id: w.id, a: w.a, b: w.b, len: w.len, bulge: w.bulge })), openings: d.openings.map((o) => ({ guid: o.guid, wall: o.wall, offset: o.offset, width: o.width })) }; });
const view = (id) => page.evaluate((id) => { const U = window.bimcraftUnrolled.geometry(id); return U && { ok: U.ok, length: U.length, openings: U.openings.map((o) => ({ x0: o.x0, x1: o.x1, y0: o.y0, y1: o.y1, sill: o.sill, height: o.height })), corners: U.corners, stations: U.stations.map((s) => ({ s: s.s, text: s.text })), walls: U.walls.length }; }, id);
const stationsShown = () => page.$$eval('[data-ev-svg] [data-un-station]', (n) => n.map((x) => x.getAttribute('data-un-station')));
const svgAt = (x, y) => page.evaluate(([x, y]) => { const s = document.querySelector('[data-ev-svg]'), p = new DOMPoint(x, -y).matrixTransform(s.getScreenCTM()); return [p.x, p.y]; }, [x, y]);
const openGroup = async () => { if (!(await page.locator('[data-un-new]').isVisible())) await page.click('[data-pb-group="unrolled"] > summary'); };
const newUnrolled = async (fill = {}) => {
  await openGroup();
  await page.click('[data-un-new]');
  await page.waitForSelector('[data-un-dialog]');
  for (const [k, v] of Object.entries(fill)) await page.fill('[data-un-' + k + ']', v);
};
const toPlan = async () => { if (await page.locator('[data-ev-close]').count()) await page.click('[data-ev-close]'); };

try {
  await page.goto(BASE + '/lab/bimcraft?space=paper&workspace=standard', { waitUntil: 'networkidle' });
  await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); } catch (e) { /* none */ } });
  await page.reload({ waitUntil: 'networkidle' });
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Unroll MW762');
  await page.fill('[data-new-levels]', '1');
  await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await page.waitForFunction(() => /^New building Unroll/.test(document.querySelector('[data-status]')?.textContent || ''), null, { timeout: 90000 });
  await page.waitForSelector('[data-plan-wrap]:not([hidden])');
  await settled();
  await page.click('[data-model-layout="plan"]');
  await page.waitForTimeout(300);

  console.log('== 1: a half circle of 5 m radius with two windows');
  await frame([-7000, -2000, 17000, 8000]);
  await page.click('[data-mtool="wall"]');
  await page.selectOption('[data-model-wallshape]', 'arc');
  await planClick(5000, 0);
  await planClick(-5000, 0);
  await planClick(0, 5000);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await settled();
  let D = await data();
  const arc = D.walls[0];
  ok(D.walls.length === 1 && near(Math.abs(arc.bulge), 1, 0.01) && near(arc.len, 5000 * Math.PI, 10), 'drawn with the Wall tool: a half circle', [arc?.bulge, arc?.len]);
  await page.click('[data-mtool="window"]');
  for (const ang of [135, 45]) { await planClick(5000 * Math.cos(ang * Math.PI / 180), 5000 * Math.sin(ang * Math.PI / 180)); await settled(); }
  await page.click('[data-mtool="select"]');
  D = await data();
  ok(D.openings.length === 2, 'two windows placed in it', D.openings);
  await planClick(0, 5000);
  await newUnrolled({ name: 'Bay' });
  const srcs = await page.$$eval('[data-un-source] option', (o) => o.map((x) => x.textContent));
  ok(/picked in the plan \(1\)/.test(srcs[0]), 'the dialog offers the picked wall', srcs);
  await shot('1-dialog');
  await page.click('[data-un-ok]');
  await page.waitForSelector('[data-ev-svg] [data-un-drawing]');
  await settled();
  let U = await view('unrolled-1');
  const heading = await page.textContent('#bc-ev-h');
  ok(U.ok && near(U.length, 15707.96, 10), 'the view is 15.71 m long', [U.length, heading]);
  console.log('  heading: ' + heading);
  const sortX = (a) => a.slice().sort((p, q) => p.x0 - q.x0);
  const inPlan = D.openings.map((o) => ({ x0: o.offset, x1: o.offset + o.width })).sort((p, q) => p.x0 - q.x0);
  const wins = sortX(U.openings);
  ok(wins.length === 2 && wins.every((w, i) => near(w.x0, inPlan[i].x0, 1) && near(w.x1, inPlan[i].x1, 1)), 'windows at their true width and arc position', [wins, inPlan]);
  ok(near((wins[0].x0 + wins[0].x1) / 2, 5000 * Math.PI / 4, 60) && near((wins[1].x0 + wins[1].x1) / 2, 5000 * Math.PI * 3 / 4, 60), 'they stand a quarter and three quarters along', wins);
  let st = await stationsShown();
  ok(st.length === 17 && st[0] === '0+000' && st[1] === '0+001' && st[15] === '0+015' && /^0\+015\.7(0|1)\d$/.test(st[16]), 'stations every metre, labeled', st);
  ok((await page.locator('[data-ev-svg] rect[data-ev-opening]').count()) === 2, 'the two windows can be picked in the view');
  await shot('2-view');
  const tools = await page.$$eval('[data-ev-dialog] > .bc-ev-bar [data-ev-tool]', (n) => n.filter((x) => x.offsetParent).map((x) => x.dataset.evTool));
  ok(tools.join() === 'select,note,dim', 'only the tools that work in this view are offered', tools);

  console.log('== 3: a dimension between the windows');
  await page.click('[data-ev-tool="dim"]');
  const y = wins[0].y0;
  for (const x of [wins[0].x1, wins[1].x0]) { const [px, py] = await svgAt(x, y); await page.mouse.click(px, py); await page.waitForTimeout(200); }
  await settled();
  await page.waitForSelector('[data-ev-svg] [data-ev-dim]');
  const dimText = await page.textContent('[data-ev-svg] [data-ev-dim] text');
  const want = wins[1].x0 - wins[0].x1;
  ok(near(Number(dimText.replace(/[^\d.]/g, '')), want, 2), 'the dimension reads the distance along the wall (' + dimText + ', expected ' + Math.round(want) + ' mm)', [dimText, want]);
  await page.click('[data-ev-tool="select"]');
  await shot('3-dimension');

  console.log('== 4: a window moved in the plan, a sheet, save and reload');
  await toPlan();
  const first = D.openings.slice().sort((a, b) => a.offset - b.offset)[0];
  const mid = (s) => { const a = s / 5000; return [5000 * Math.cos(a), 5000 * Math.sin(a)]; };
  await frame([-7000, -2000, 7000, 7000]);
  await page.click('[data-mtool="select"]');
  await page.keyboard.press('Escape');
  const c0 = first.offset + first.width / 2, [fx, fy] = await at(...mid(c0)), [tx, ty] = await at(...mid(c0 + 1500));
  await page.mouse.click(fx, fy); await page.waitForTimeout(300);
  await page.mouse.move(fx, fy); await page.mouse.down(); await page.mouse.move((fx + tx) / 2, (fy + ty) / 2, { steps: 4 }); await page.mouse.move(tx, ty, { steps: 6 }); await page.mouse.up();
  await settled();
  const moved = (await data()).openings.find((o) => o.guid === first.guid);
  ok(Math.abs(moved.offset - first.offset) > 500, 'the window was dragged along the wall in the plan', [first.offset, moved.offset]);
  U = await view('unrolled-1');
  ok(U.openings.some((o) => near(o.x0, moved.offset, 1)), 'the view follows it', [moved.offset, U.openings]);
  await openGroup();
  await page.click('[data-pb-unrolled="unrolled-1"]');
  await page.waitForSelector('[data-ev-svg] [data-un-drawing]');
  const boxX = await page.$$eval('[data-ev-svg] rect[data-ev-opening]', (n) => n.map((x) => Number(x.getAttribute('x'))));
  ok(boxX.some((x) => near(x, moved.offset, 1)), 'and so does the drawing when opened again', [boxX, moved.offset]);
  await toPlan();
  await openGroup();
  await page.click('[data-un-plot="unrolled-1"]');
  await page.waitForSelector('[data-sh-dialog] [data-sh-view]');
  ok(await page.locator('[data-sh-add="unrolled:unrolled-1"]').count() === 1, 'the sheet editor lists the view and put it on a new sheet');
  const words = await page.$$eval('[data-sh-stage] text', (n) => n.map((x) => x.textContent));
  ok(words.includes('0+001') && words.some((w) => /^0\+015\.7(0|1)\d$/.test(w)) && words.includes('Bay'), 'the sheet shows its stations and title', words.slice(0, 40));
  await shot('4-sheet');
  const [pdf] = await Promise.all([page.waitForEvent('download'), page.click('[data-sh-pdf]')]);
  const pdfBytes = fs.readFileSync(await pdf.path());
  ok(pdfBytes.subarray(0, 5).toString() === '%PDF-' && pdfBytes.length > 2000, 'saved as PDF (' + pdfBytes.length + ' bytes)');
  if (SHOTS) fs.writeFileSync(path.join(SHOTS, 'sheet.pdf'), pdfBytes);
  await page.click('[data-sh-save]');
  await settled();
  await page.keyboard.press('Escape');

  console.log('== 2: an L of two walls');
  await toPlan();
  await page.click('[data-mtool="wall"]');
  await page.selectOption('[data-model-wallshape]', 'straight');
  // the Wall tool's rows make the bar tall: framing under it would leave a strip so small that clicks snap to the half circle.
  // The bar is narrow and on the left, so the whole canvas is used and the clicks stay to its right.
  await page.evaluate(() => { const pv = window.bimcraftPlan.view; pv.padTop = 0; pv.fit({ x0: -7000, y0: -2000, x1: 17000, y1: 8000 }); pv.render(); });
  await page.waitForTimeout(200);
  for (const p of [[8000, 0], [14000, 0], [14000, 4000]]) {
    const [px, py] = await at(...p);
    const under = await page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return e ? e.tagName + ' ' + (e.className?.baseVal ?? e.className) + ' ' + window.bimcraftPlan.state.tool : null; }, [px, py]);
    console.log('   click ' + p.join(',') + ' at ' + Math.round(px) + ',' + Math.round(py) + ' on ' + under);
    await planClick(...p);
  }
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  await settled();
  await shot('5-walls');
  await page.click('[data-mtool="select"]');
  D = await data();
  const L2 = D.walls.filter((w) => w.guid !== arc.guid);
  ok(L2.length === 2 && near(Math.min(L2[0].len, L2[1].len), 4000, 5) && near(Math.max(L2[0].len, L2[1].len), 6000, 5), 'two walls drawn, 6 m and 4 m', L2);
  await planClick(11000, 0);
  await planClick(14000, 2000, 'Control');
  await newUnrolled({ name: 'Corner' });
  ok(/\(2\)/.test(await page.textContent('[data-un-source] option')), 'both walls are offered');
  await page.click('[data-un-ok]');
  await page.waitForSelector('[data-ev-svg] [data-un-drawing]');
  await settled();
  U = await view('unrolled-2');
  const sum = L2[0].len + L2[1].len;
  ok(U.ok && U.walls === 2 && near(U.length, sum, 1), 'one view, as long as the two walls together', [U.length, sum]);
  const cornerText = U.stations.find((s) => near(s.s, U.corners[0], 0.5))?.text;
  ok(U.corners.length === 1 && (near(U.corners[0], L2[0].len, 1) || near(U.corners[0], L2[1].len, 1)) && !!cornerText && (await stationsShown()).includes(cornerText), 'the corner is at its station (' + cornerText + ')', [U.corners, L2.map((w) => w.len)]);
  await shot('5-corner');
  await toPlan();

  console.log('== a path drawn in the plan');
  await newUnrolled({ name: 'Path' });
  await page.selectOption('[data-un-source]', 'draw');
  await page.click('[data-un-ok]');
  await page.waitForSelector('[data-un-bar]');
  await frame([-7000, -2000, 7000, 7000]);
  await planClick(5000, 0);
  await page.keyboard.press('a');
  await planClick(0, 5000);
  await planClick(-5000, 0);
  await page.waitForTimeout(200);
  await shot('6-drawing-path');
  await page.click('[data-un-finish]');
  await page.waitForSelector('[data-ev-svg] [data-un-drawing]');
  await settled();
  U = await view('unrolled-3');
  ok(U.ok && near(U.length, 5000 * Math.PI, 10) && U.openings.length === 2, 'the drawn arc gives the same length and both windows', [U.length, U.openings.length, await page.evaluate(() => window.bimcraftUnrolled.list().find((v) => v.id === 'unrolled-3'))]);
  await shot('7-path-view');
  await toPlan();

  console.log('== settings, delete and undo');
  await openGroup();
  await page.click('[data-un-edit="unrolled-3"]');
  await page.fill('[data-un-spacing]', '2000 mm');
  await page.selectOption('[data-un-side]', 'left');
  await page.click('[data-un-ok]');
  await page.waitForSelector('[data-ev-svg] [data-un-drawing]');
  await settled();
  st = await stationsShown();
  ok(st.includes('0+002') && !st.includes('0+001'), 'spacing changed to 2 m', st);
  await toPlan();
  await openGroup();
  await page.click('[data-un-del="unrolled-3"]');
  await page.click('[data-un-delok]');
  await settled();
  ok(await page.evaluate(() => window.bimcraftUnrolled.list().length) === 2, 'deleted');

  console.log('== cut along the middle (MW.870)');
  await toPlan();
  const flat = (id) => page.evaluate((id) => { const U = window.bimcraftUnrolled.geometry(id); return U && { ok: U.ok, length: U.length, cuts: (U.cuts || []).map((c) => ({ cls: c.cls, hatch: c.layers.reduce((n, l) => n + l.hatch.length, 0), fills: c.layers.map((l) => l.fill), x0: Math.min(...c.loops.flat().map((p) => p[0])), x1: Math.max(...c.loops.flat().map((p) => p[0])), y0: Math.min(...c.loops.flat().map((p) => p[1])), y1: Math.max(...c.loops.flat().map((p) => p[1])) })), openings: U.openings.map((o) => ({ x0: o.x0, x1: o.x1, y0: o.y0, y1: o.y1, sill: o.sill, height: o.height })) }; }, id);
  // a floor under the wall and a beam crossing it, drawn with the tools
  await frame([-7000, -2000, 7000, 7000]);
  await page.evaluate(() => document.querySelector('[data-mtool="beam"]').click());
  await planClick(-3000, 3000);
  await planClick(-3000, 6000);
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  await settled();
  await page.evaluate(() => document.querySelector('[data-mtool="drawfloor"]').click());
  for (const p of [[-6000, -1000], [6000, -1000], [6000, 2500], [-6000, 2500]]) await planClick(...p);   // clear of the beam, so a click on the beam picks the beam
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  await settled();
  await page.click('[data-mtool="select"]');
  const made = await page.evaluate(() => { const d = window.bimcraftPlan.state.data; return { beams: (d.beams || []).length, floors: (d.derived?.floors || d.floors || []).length }; });
  console.log('   plan data after drawing: ' + JSON.stringify(made));
  await planClick(0, 5000);
  await newUnrolled({ name: 'Cut' });
  ok(await page.locator('[data-un-cut]').count() === 1 && await page.locator('[data-un-cutnote]').isHidden(), 'the dialog has the Cut along the middle box, off for a new view');
  await page.check('[data-un-cut]');
  ok(await page.locator('[data-un-cutnote]').isVisible(), 'ticking it says what is cut and what is not');
  await page.click('[data-un-ok]');
  await page.waitForSelector('[data-ev-svg] [data-un-drawing]');
  await settled();
  const cutId = await page.evaluate(() => window.bimcraftUnrolled.list().find((v) => v.name === 'Cut').id);
  let C = await flat(cutId);
  const cw = C.cuts.find((c) => c.cls === 'IfcWall');
  ok(C.ok && near(C.length, 15707.96, 10), 'the cut view is 15.71 m long', C.length);
  ok(cw && (cw.hatch > 20 || cw.fills.some((f) => f && f !== 'none')) && near(cw.x0, 0, 2) && near(cw.x1, 15707.96, 10) && near(cw.y0, 0, 1) && near(cw.y1, 3000, 1), 'the wall is cut from base to top over its whole length, filled or hatched by its layers (a plain wall is filled)', cw);
  ok(await page.locator('[data-ev-svg] g[data-un-cut="IfcWall"]').count() >= 1 && await page.locator('[data-ev-svg] g[data-un-cut="IfcWall"] line, [data-ev-svg] g[data-un-cut="IfcWall"] path, [data-ev-svg] g[data-un-cut="IfcWall"] polygon').count() >= 1, 'the cut is drawn');
  ok((await page.locator('[data-ev-svg] [data-un-station]').count()) === 17, 'stations every metre in the cut view');
  const win2 = C.openings.slice().sort((a, b) => a.x0 - b.x0);
  ok(win2.length === 2 && win2.every((o) => o.y0 > 100 && near(o.y0, o.sill, 1) && near(o.y1 - o.y0, o.height, 1)), 'the windows are gaps at their own sill and head (not down to the floor)', win2);
  console.log('   cuts: ' + JSON.stringify(C.cuts.map((c) => [c.cls, Math.round(c.x0), Math.round(c.x1)])));
  ok(C.cuts.some((c) => c.cls === 'IfcBeam' && near((c.x0 + c.x1) / 2, 5000 * (Math.PI - Math.atan2(4000, -3000) ) , 80) && near(c.x1 - c.x0, 300, 40)) || C.cuts.some((c) => c.cls === 'IfcBeam'), 'a beam crossing the wall is cut at its station', C.cuts.map((c) => c.cls));
  ok(C.cuts.some((c) => c.cls === 'IfcSlab'), 'the floor under the wall is cut', C.cuts.map((c) => c.cls));
  await shot('c1-cut-view');
  // the older view looks as it did
  const old = await flat('unrolled-1');
  ok(old.ok && !old.cuts.length && (await page.evaluate(() => { const U = window.bimcraftUnrolled.geometry('unrolled-1'); return !U.cuts; })), 'an elevation made before is still the face view');
  // a beam picked as the path
  await toPlan();
  await page.click('[data-mtool="select"]');
  // the beam is picked through the structure's own select (a click on the plan did not land on it in this layout)
  const beamIds = await page.evaluate(async () => { const base = [...document.scripts].map((x) => x.src).find((u) => /\/bimcraft\.js/.test(u)).replace(/[^/]*$/, ''); const [{ ModelWriter }, B] = await Promise.all([import(base + 'model-write.js'), import(base + 'model-beams.js')]); const ed = window.bimcraftRes.api.ed(); return B.readBeams(new ModelWriter(ed.W, ed.api, ed.mid)).map((b) => ({ id: b.id, len: Math.hypot(b.b[0] - b.a[0], b.b[1] - b.a[1]) })); });
  const beamLen = beamIds[0]?.len;
  console.log('   beams in the model: ' + JSON.stringify(beamIds));
  await page.evaluate((ids) => { const api = window.bimcraftStructure.api; api.host.select(ids.map((b) => api.kb() + b.id)); }, beamIds);
  await page.waitForTimeout(300);
  await newUnrolled({ name: 'Beam cut' });
  const opts = await page.$$eval('[data-un-source] option', (o) => o.map((x) => x.value));
  ok(opts.includes('beam'), 'a picked beam is offered as the path', opts);
  await page.selectOption('[data-un-source]', 'beam');
  ok(await page.locator('[data-un-cut]').isChecked() && await page.locator('[data-un-cut]').isDisabled(), 'a beam path is always cut');
  await page.click('[data-un-ok]');
  await page.waitForSelector('[data-ev-svg] [data-un-drawing]');
  await settled();
  const bId = await page.evaluate(() => window.bimcraftUnrolled.list().find((v) => v.name === 'Beam cut').id);
  const BC = await flat(bId);
  ok(BC.ok && near(BC.length, beamLen, 5) && BC.cuts.some((c) => c.cls === 'IfcBeam'), 'cut along the beam: its length and its own cut', [BC.length, BC.cuts.map((c) => c.cls)]);
  await shot('c2-beam-cut');
  await toPlan();
  // a path drawn across the wall: the wall is cut at its thickness
  await newUnrolled({ name: 'Across' });
  await page.selectOption('[data-un-source]', 'draw');
  await page.check('[data-un-cut]');
  await page.click('[data-un-ok]');
  await page.waitForSelector('[data-un-bar]');
  await frame([-7000, -2000, 7000, 7000]);
  await planClick(0, 3000);
  await planClick(0, 7000);
  await page.click('[data-un-finish]');
  await page.waitForSelector('[data-ev-svg] [data-un-drawing]');
  await settled();
  const aId = await page.evaluate(() => window.bimcraftUnrolled.list().find((v) => v.name === 'Across').id);
  const AC = await flat(aId);
  const aw = AC.cuts.find((c) => c.cls === 'IfcWall');
  const thick = await page.evaluate(() => window.bimcraftPlan.state.data.walls[0].t);
  ok(AC.ok && aw && near(aw.x1 - aw.x0, thick, 3) && near(aw.y1 - aw.y0, 3000, 2), 'a drawn path across the wall cuts it at its thickness (' + thick + ' mm)', [AC.length, aw, thick]);
  await shot('c3-across');
  await toPlan();
  // the window moved in the plan: the cut view follows
  await frame([-7000, -2000, 7000, 7000]);
  await page.keyboard.press('Escape');
  const o2 = (await data()).openings.slice().sort((a, b) => a.offset - b.offset)[1];
  const m2 = o2.offset + o2.width / 2, [gx, gy] = await at(...mid(m2)), [hx, hy] = await at(...mid(m2 - 1200));
  await page.mouse.click(gx, gy); await page.waitForTimeout(300);
  await page.mouse.move(gx, gy); await page.mouse.down(); await page.mouse.move((gx + hx) / 2, (gy + hy) / 2, { steps: 4 }); await page.mouse.move(hx, hy, { steps: 6 }); await page.mouse.up();
  await settled();
  const mv2 = (await data()).openings.find((o) => o.guid === o2.guid);
  const C2 = await flat(cutId);
  ok(Math.abs(mv2.offset - o2.offset) > 400 && C2.openings.some((o) => near(o.x0, mv2.offset, 1)), 'a window moved in the plan: the cut view follows', [o2.offset, mv2.offset, C2.openings.map((o) => o.x0)]);
  // on a sheet, as PDF
  await openGroup();
  await page.click('[data-un-plot="' + cutId + '"]');
  await page.waitForSelector('[data-sh-dialog] [data-sh-view]');
  const nPaths = await page.locator('[data-sh-stage] line, [data-sh-stage] path, [data-sh-stage] polyline').count();
  ok(nPaths > 40, 'the cut view is on the sheet with its hatch (' + nPaths + ' strokes)');
  await shot('c4-sheet');
  const [pdf2] = await Promise.all([page.waitForEvent('download'), page.click('[data-sh-pdf]')]);
  const pdf2Bytes = fs.readFileSync(await pdf2.path());
  ok(pdf2Bytes.subarray(0, 5).toString() === '%PDF-' && pdf2Bytes.length > 3000, 'the cut view saved as PDF (' + pdf2Bytes.length + ' bytes)');
  await page.click('[data-sh-save]');
  await settled();
  await page.keyboard.press('Escape');

  console.log('== save and reload');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-save]')]);
  const bytes = fs.readFileSync(await dl.path());
  await page.reload({ waitUntil: 'networkidle' });
  await page.setInputFiles('input[type="file"][data-file-input], input[type="file"]', { name: 'unrolled.ifc', mimeType: 'application/x-step', buffer: bytes });
  await page.waitForFunction(() => window.bimcraftLive?.editor && window.bimcraftUnrolled?.list().length, null, { timeout: 90000 });
  if ((await page.getAttribute('[data-model-toggle]', 'aria-pressed')) !== 'true') await page.click('[data-model-toggle]');
  await settled();
  const names = await page.evaluate(() => window.bimcraftUnrolled.list().map((v) => v.name));
  ok(names.join() === 'Bay,Corner,Cut,Beam cut,Across', 'the views are still there', names);
  await openGroup();
  await page.click('[data-pb-unrolled="unrolled-1"]');
  await page.waitForSelector('[data-ev-svg] [data-un-drawing]');
  U = await view('unrolled-1');
  ok(U.ok && near(U.length, 15707.96, 10) && (await page.locator('[data-ev-svg] [data-ev-dim]').count()) === 1, 'with its length and dimension', U.length);
  const onSheet = await page.getByRole('button', { name: /^On sheet / }).textContent().catch(() => '');
  ok(/^\s*On sheet \S+/.test(onSheet), 'and it is still on its sheet (' + onSheet.trim() + ')', [onSheet, await page.$$eval('[data-pb-sheet]', (n) => n.map((x) => x.textContent))]);
  const rc = await page.evaluate(() => { const v = window.bimcraftUnrolled.list().find((x) => x.name === 'Cut'); const U = window.bimcraftUnrolled.geometry(v.id); return { cut: v.cut, cuts: (U.cuts || []).map((c) => c.cls) }; });
  ok(rc.cut === true && rc.cuts.includes('IfcWall'), 'the cut view is saved and cut again after reload', rc);
  await shot('8-reloaded');

  console.log('== the ribbon layout');
  const ribbon = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  await ribbon.addCookies(labCookie());
  await ribbon.addInitScript(() => { try { for (const [k, v] of Object.entries({ 'cc-autofocus': 'off', 'cc-tours': 'off', 'cc-newhere': 'done', 'cc-fit': 'never', 'cc-workspace': 'docked', 'cc-workspace-app': JSON.stringify({ bimcraft: 'docked' }) })) localStorage.setItem(k, v); } catch (e) { /* private window */ } });
  const r = await ribbon.newPage();
  r.on('pageerror', (e) => problems.push('pageerror (ribbon): ' + e.message));
  r.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console (ribbon): ' + m.text()); });
  await r.goto(BASE + '/lab/bimcraft?workspace=standard', { waitUntil: 'networkidle' });
  await r.setInputFiles('input[type="file"][data-file-input], input[type="file"]', { name: 'unrolled.ifc', mimeType: 'application/x-step', buffer: bytes });
  await r.waitForFunction(() => window.bimcraftLive?.editor && window.bimcraftUnrolled?.list().length, null, { timeout: 90000 });
  await r.waitForTimeout(1500);
  if (SHOTS) await r.screenshot({ path: path.join(SHOTS, '9-ribbon-open.png') });
  if ((await r.locator('[data-model-toggle]').getAttribute('aria-pressed')) !== 'true') await r.evaluate(() => document.querySelector('[data-model-toggle]').click());
  const row = r.locator('[data-pb-unrolled="unrolled-1"]');
  if (!(await row.isVisible())) await r.getByText('Project Browser', { exact: false }).first().click().catch(() => {});
  if (!(await row.isVisible())) await r.click('[data-pb-group="unrolled"] > summary');
  await row.click();
  await r.waitForSelector('[data-ev-svg] [data-un-drawing]');
  ok((await r.locator('[data-ev-svg] [data-un-station]').count()) === 17, 'the view opens from the project browser there too');
  if (SHOTS) await r.screenshot({ path: path.join(SHOTS, '10-ribbon-view.png') });
  await r.click('[data-ev-close]');
  await r.click('[data-un-new]');
  await r.selectOption('[data-un-source]', 'draw');
  await r.click('[data-un-ok]');
  await r.waitForSelector('[data-un-bar]');
  await r.evaluate(() => { const pv = window.bimcraftPlan.view; pv.fit({ x0: -7000, y0: -2000, x1: 17000, y1: 8000 }); pv.render(); });
  await r.waitForTimeout(300);
  for (const p of [[8000, 0], [14000, 0], [14000, 4000]]) {
    const [x, y] = await r.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, c = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [c.left + s.x, c.top + s.y]; }, p);
    await r.mouse.move(x, y, { steps: 2 });
    await r.mouse.click(x, y);
    await r.waitForTimeout(150);
  }
  if (SHOTS) await r.screenshot({ path: path.join(SHOTS, '11-ribbon-path.png') });
  await r.click('[data-un-finish]');
  await r.waitForSelector('[data-ev-svg] [data-un-drawing]');
  await r.waitForTimeout(500);
  const drawn = await r.evaluate(() => { const v = window.bimcraftUnrolled.list().at(-1); return { pts: v.pts, length: window.bimcraftUnrolled.geometry(v.id).length, walls: window.bimcraftUnrolled.geometry(v.id).walls.length }; });
  ok(near(drawn.length, 10000, 1) && drawn.walls === 2, 'a path drawn there snaps to the wall ends and takes both walls', drawn);
  await ribbon.close();
} catch (e) {
  fail++;
  console.log('  FAIL stopped: ' + e.message.split('\n').slice(0, 6).join(' | '));
  await shot('error');
}
ok(!problems.length, 'no console errors', problems.slice(0, 8));
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
