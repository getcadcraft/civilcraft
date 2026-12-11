#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-part-dimensions.mjs — 0.14 MW.456: dimensions and ordinate series on the 3D part, in the lab by clicks: a plate with six holes.
 * 1 Dimension top face to bottom face (turns with the part; the extrude longer: the value follows); 2 a hole: diameter, a tolerance shows;
 * 3 Ordinate: origin at a corner edge, direction along the long edge, six holes and the far edge, the other direction; 4 the Annotations
 * folder lists them, hide one, delete a hole: its member is Lost; 5 a drawing view: Add annotations; 6 save and reopen.
 *   tools/gpu-remote/run.sh --session mw456 --lab -- tools/partcraft-test/browser-part-dimensions.mjs --remote [--exact]   (the workstation)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export async function run(h) {
  const { page, ok, pc, built, shot } = h;
  const wait = (ms = 150) => page.waitForTimeout(ms);
  const anns = () => pc(() => (window.partcraft.part.annotations || []).map((a) => JSON.parse(JSON.stringify(a))));
  const screenOf = (p) => pc((p) => { const v = window.partcraft.view, cam = v.camera; const q = cam.position.clone().set(p[0], p[1], p[2]).project(cam); const r = v.canvas.getBoundingClientRect(); return [r.left + (q.x + 1) / 2 * r.width, r.top + (1 - q.y) / 2 * r.height]; }, p);
  const cmd = (c) => page.evaluate((c) => document.querySelector(`[data-cmd="${c}"]`).click(), c);
  const clickAt = async (p) => { const [x, y] = await screenOf(p); await page.mouse.click(x, y); await wait(300); };
  const rebuilt = async () => { await built(); await wait(300); };
  const view = (n) => pc((n) => { window.partcraft.view.view(n); window.partcraft.view.fit(); }, n);
  const rows = () => page.$$eval('[data-annot-item]', (rs) => rs.map((r) => ({ id: r.dataset.annotItem, text: r.textContent.trim(), lost: r.classList.contains('is-lost'), hidden: r.classList.contains('is-off') })));
  const figures = (id) => page.$$eval(`[data-annot-id="${id}"] text`, (ts) => ts.map((t) => t.textContent));
  const dlg = (name) => page.locator(`[data-annot-dialog] [data-annot="${name}"]`);
  const undo = async () => { await pc(() => document.activeElement?.blur()); await page.keyboard.press('Control+z'); await wait(250); };
  const status = () => h.statusText();

  console.log('\n== a plate 60 x 40 x 10 with six holes');
  const json = await pc(() => {
    const { P, S } = window.partcraft;
    const part = P.newPart('Plate');
    const a = S.newSketch(); S.addRect(a, [0, 0], [60, 40]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: a });
    const e1 = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 10 });
    const b = S.newSketch();
    [[8, 12], [18, 28], [28, 12], [38, 28], [48, 12], [55, 28]].forEach(([x, y]) => S.addPoint(b, x, y));
    const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: b });
    P.addFeature(part, 'hole', { sketch: s2.id, kind: 'simple', d: 8, depth: 10, through: true });
    return JSON.stringify(part);
  });
  await pc((t) => window.partcraft.openText(t, 'Plate.partcraft.json'), json);
  await built();
  const geo = () => pc(() => {
    const r = window.partcraft.regen, E = r.edges.flatMap((e) => [e.a, e.b]);
    const lo = [0, 1, 2].map((i) => Math.min(...E.map((p) => p[i]))), hi = [0, 1, 2].map((i) => Math.max(...E.map((p) => p[i])));
    const wall = r.faces.find((f) => f.type === 'cylinder');
    const ax = wall.axis.d.map(Math.abs).indexOf(Math.max(...wall.axis.d.map(Math.abs)));
    const circles = r.edges.filter((e) => e.circ && Math.abs(e.circ.c[ax] - Math.max(...r.edges.filter((q) => q.circ).map((q) => q.circ.c[ax]))) < 1e-6).map((e) => ({ c: e.circ.c, r: e.circ.r }));
    return { lo, hi, ax, circles, faces: r.faces.length, edges: r.edges.map((e) => ({ a: e.a, b: e.b, line: !e.circ })) };
  });
  const g = await geo();
  ok(g.faces > 0 && g.circles.length === 6, `named faces and six hole circles (hole axis along ${'xyz'[g.ax]})`);
  const others = [0, 1, 2].filter((i) => i !== g.ax), base = [...others];
  const long = others.sort((i, j) => (g.hi[j] - g.lo[j]) - (g.hi[i] - g.lo[i]))[0], short = others.find((i) => i !== long);
  const P3 = (av, lv, sv) => { const p = [0, 0, 0]; p[g.ax] = av; p[long] = lv; p[short] = sv; return p; };
  const mid = (i) => (g.lo[i] + g.hi[i]) / 2;
  const topPt = P3(g.hi[g.ax], g.lo[long] + 0.5, g.lo[short] + 0.5), botPt = P3(g.lo[g.ax], g.lo[long] + 3, g.lo[short] + 3);
  // the end of the long axis the first hole is nearer
  const nearLo = Math.min(...g.circles.map((c) => c.c[long])) - g.lo[long] < g.hi[long] - Math.max(...g.circles.map((c) => c.c[long]));
  const o0 = nearLo ? g.lo[long] : g.hi[long], o1 = nearLo ? g.hi[long] : g.lo[long];
  const edgeAlongShort = (lv) => P3(g.hi[g.ax], lv, mid(short)), edgeAlongLong = (sv) => P3(g.hi[g.ax], mid(long), sv);
  const fitIso = () => view('iso');
  await fitIso();
  await shot('dim-0-plate');

  console.log('== step 1: Dimension, top face to bottom face; turns with the part; the extrude longer');
  await cmd('view-dimension');
  ok(await pc(() => window.partcraft.annot.tool === 'dim'), 'the Dimension command is on: ' + await status());
  await clickAt(topPt);
  ok(/click|Click/.test(await status()), 'after the first face the status asks for the second: ' + await status());
  await view('bottom'); await clickAt(botPt);
  await page.waitForSelector('[data-annot-dialog="dim"]', { timeout: 5000 });
  await page.click('[data-annot-cancel]');
  let A = await anns();
  const d1 = A.find((a) => a.kind === 'dim');
  ok(d1 && d1.mode === 'distance' && Math.abs(d1.val - 10) < 1e-6, 'a distance of 10 stands on the part: ' + JSON.stringify(d1 && [d1.mode, d1.val, d1.plane]));
  await fitIso();
  ok((await figures(d1.id)).join() === '10', 'the figure is drawn: ' + (await figures(d1.id)).join());
  const sizeAt = async () => page.$eval(`[data-annot-id="${d1.id}"] [data-dim-figure]`, (t) => { const r = t.getBoundingClientRect(); return { w: r.width, x: r.left, y: r.top }; });
  const s0 = await sizeAt();
  const lineBox = () => page.$$eval(`[data-annot-id="${d1.id}"] .pc-annot-line`, (ls) => ls.map((l) => [l.getAttribute('x1'), l.getAttribute('y1'), l.getAttribute('x2'), l.getAttribute('y2')].join()).join('|'));
  const l0 = await lineBox();
  await pc(() => { const c = window.partcraft.view.controls; c.rotateLeft?.(0.7); c.rotateUp?.(0.3); c.update(); window.partcraft.view.render(); });
  await wait(350);
  const s1 = await sizeAt();
  ok(await lineBox() !== l0 && Math.abs(s1.w - s0.w) < 0.5, `it turns with the part (lines move) and the figure keeps its size (${Math.round(s1.w)} px)`);
  await shot('dim-1-orbit');
  await fitIso();
  await pc(() => window.partcraft.selectFeature(window.partcraft.part.features.find((f) => f.type === 'extrude').id));
  const depth = page.locator('[data-props] label', { hasText: 'Depth' }).first().locator('xpath=following-sibling::*[1]/descendant-or-self::*[self::input or self::select][1]');
  await depth.fill('25'); await depth.press('Enter');
  await rebuilt();
  A = await anns();
  ok(Math.abs(A.find((a) => a.id === d1.id).val - 25) < 1e-6 && (await figures(d1.id)).join() === '25', 'extrude 25: the value follows: ' + (await figures(d1.id)).join());
  await pc(() => window.partcraft.selectFeature(window.partcraft.part.features.find((f) => f.type === 'extrude').id));
  await depth.fill('10'); await depth.press('Enter'); await rebuilt();
  ok((await figures(d1.id)).join() === '10', 'back to 10');

  console.log('== step 2: a hole: diameter, then a tolerance');
  await view('iso');
  const hc = g.circles[0];
  const wallPt = (() => { const th = Math.atan2(-1, -1); const p = [...hc.c]; p[g.ax] = g.hi[g.ax] - 2; p[base[0]] += hc.r * Math.cos(th); p[base[1]] += hc.r * Math.sin(th); return p; })();
  await cmd('view-dimension'); await clickAt(wallPt);
  console.log('  hole wall click: ' + await status() + ' / pending ' + await pc(() => JSON.stringify(window.partcraft.annot.state.pend)));
  if (!(await page.$('[data-annot-dialog="dim"]'))) {   // the wall was not under the pointer: take the hole's top edge instead
    const rim = [...hc.c]; rim[g.ax] = g.hi[g.ax]; rim[long] += hc.r * Math.cos(Math.atan2(-1, 1)); rim[short] += hc.r * Math.sin(Math.atan2(-1, 1));
    await clickAt(rim);
    console.log('  rim click: ' + await status());
  }
  await page.waitForSelector('[data-annot-dialog="dim"]', { timeout: 5000 }).catch(() => {});
  ok(await page.$('[data-annot-dialog="dim"]') !== null, 'a click on the hole opens the dimension box');
  await dlg('plus').fill('0.1'); await dlg('minus').fill('0.05'); await page.click('[data-annot-apply]'); await wait();
  A = await anns();
  const d2 = A.find((a) => a.kind === 'dim' && a.mode === 'diameter');
  ok(d2 && Math.abs(d2.val - 8) < 1e-6 && d2.plus === 0.1, 'a diameter of 8 with plus 0.1 minus 0.05');
  ok((await figures(d2.id)).join() === 'Ø8 +0.1 −0.05', 'it shows: ' + (await figures(d2.id)).join());
  await shot('dim-2-hole');

  console.log('== step 3: Ordinate: origin at a corner edge, along the long edge, six holes and the far edge');
  await view('top');
  await cmd('view-ordinate');
  await clickAt(edgeAlongShort(o0));
  ok(/direction/i.test(await status()), 'origin taken; the status asks for the direction: ' + await status());
  await clickAt(edgeAlongLong(g.lo[short]));
  A = await anns();
  const ord = A.find((a) => a.kind === 'ord');
  ok(ord && ord.members.length === 0, 'the series stands with an origin and a direction');
  for (const c of g.circles) { const p = [...c.c]; p[long] += c.r; await clickAt(p); }
  await clickAt(edgeAlongShort(o1));
  A = await anns();
  const o = A.find((a) => a.kind === 'ord');
  ok(o.members.length === 7, 'six holes and the far edge: seven members (' + o.members.length + ')');
  const expected = ['0', ...g.circles.map((c) => String(Number(Math.abs(c.c[long] - o0).toFixed(2)))), String(Number(Math.abs(o1 - o0).toFixed(2)))];
  const want = expected.slice().sort((x, y) => Number(x) - Number(y)).join();
  const have = (await figures(o.id)).slice().sort((x, y) => Number(x) - Number(y)).join();
  ok(have === want, 'seven values and 0 as the model has them: ' + have);
  await page.keyboard.press('Enter'); await wait();
  ok(!(await pc(() => window.partcraft.annot.tool)), 'Enter ends the series');
  await shot('dim-3-ordinate');
  await page.click(`[data-annot-item="${o.id}"]`, { button: 'right' }); await page.click('[data-annot-act="ord-other"]'); await wait();
  A = await anns();
  const ords = A.filter((a) => a.kind === 'ord');
  ok(ords.length === 2 && ords[1].origin.ref.name === ords[0].origin.ref.name, 'the other direction: a second series from the same origin');
  await page.keyboard.press('Escape'); await wait();
  const rn = await rows();
  ok(rn.length === A.length && rn.some((r) => /Ordinates \(8\)/.test(r.text)), 'step 4: the Annotations folder lists them: ' + rn.map((r) => r.text).join(' | '));

  console.log('== step 4: hide one; delete a hole: its member is Lost');
  await page.click(`[data-annot-item="${d1.id}"]`, { button: 'right' }); await page.click('[data-annot-act="hide"]'); await wait();
  ok((await rows()).find((r) => r.id === d1.id).hidden && (await page.$(`[data-annot-id="${d1.id}"]`)) === null, 'Hide: gone from the view, still in the list');
  await page.click(`[data-annot-item="${d1.id}"]`, { button: 'right' }); await page.click('[data-annot-act="hide"]'); await wait();
  await page.click(`[data-annot-item="${d2.id}"]`); await wait();
  ok(await pc(() => (window.partcraft.view.marks?.faces || window.partcraft.view.marks || []).length > 0), 'a click on a row lights up the hole it stands on');
  const holeId = await pc(() => window.partcraft.part.features.find((f) => f.type === 'hole').id);
  await pc((id) => window.partcraft.selectFeature(id), holeId);
  await pc(() => document.activeElement?.blur());
  await page.keyboard.press('Delete');
  await rebuilt();
  A = await anns();
  ok(A.filter((a) => a.lost).length >= 2 && A.find((a) => a.id === d2.id).lost && A.find((a) => a.id === o.id).members.filter((m) => m.lost).length === 6, 'hole feature deleted: the diameter and six members are Lost, the far edge stays');
  ok((await figures(o.id)).filter((f) => /\(\?\)/.test(f)).length === 6, 'lost figures end in (?): ' + (await figures(o.id)).join(' '));
  await shot('dim-4-lost');
  await undo(); await rebuilt();
  A = await anns();
  ok(A.every((a) => !a.lost), 'undo: found again');

  console.log('== step 6 (first): save and reopen');
  const saved = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  const n0 = (await anns()).length;
  ok(JSON.parse(saved).annotations.length === n0, 'the file has all ' + n0);
  await pc((t) => window.partcraft.openText(t, 'Plate.partcraft.json'), saved);
  await rebuilt();
  A = await anns();
  ok(A.length === n0 && (await figures(o.id)).length === 8 && (await figures(d2.id)).join() === 'Ø8 +0.1 −0.05', 'reopened: all are kept with their values');

  console.log('== step 5: a drawing view: Add annotations');
  const viewName = await pc(() => { const r = window.partcraft.regen; const w = r.faces.find((f) => f.type === 'cylinder'); const d = w.axis.d; const std = { front: [0, 0, 1], top: [0, 1, 0], right: [1, 0, 0] }; return Object.entries(std).find(([, v]) => Math.abs(v[0] * d[0] + v[1] * d[1] + v[2] * d[2]) > 0.97)?.[0]; });
  await h.tool('drawing');
  await page.waitForFunction(() => window.partcraft.mode === 'drawing' && window.partcraft.drawing?.sheet, null, { timeout: 40000 });
  await wait(500);
  await pc((v) => { window.partcraft.drawing.view = v; }, viewName);
  await pc(() => window.partcraft.renderProps?.());
  const addBtn = page.locator('[data-props] [data-draw="view-annotations"]');
  if (!(await addBtn.count())) await page.locator(`[data-draw-view="${viewName}"], [data-view-row="${viewName}"] button`).first().click().catch(() => {});
  await wait(800);
  console.log('  drawing views: ' + await pc(() => JSON.stringify((window.partcraft.part.drawing?.views || []).map((v) => [v.id, v.type, v.dir]))) + ' selected ' + await pc(() => String(window.partcraft.drawing?.view)));
  ok(await addBtn.count() === 1, 'the view panel has Add annotations (' + viewName + ' view)');
  await addBtn.click(); await wait(600);
  const dr = await pc(() => ({ dims: (window.partcraft.part.drawing?.dims || []).map((d) => ({ type: d.type, src: d.src, view: d.view })), ords: (window.partcraft.part.drawing?.ordinates || []).map((q) => ({ src: q.src, n: q.points.length, axis: q.axis })) }));
  console.log('  drawing: ' + JSON.stringify(dr) + ' / ' + await status());
  ok(dr.ords.length >= 1 && dr.ords.some((q) => q.n === 7 && q.src === o.id), 'the ordinate series is a drawing ordinate series with seven points');
  ok(dr.dims.some((d) => d.type === 'diameter' && d.src === d2.id), 'the hole diameter is a drawing diameter');
  ok(/not shown|skipped/i.test(await status()), 'the status counts what is not shown in this view: ' + await status());
  await shot('dim-5-drawing');
  await addBtn.click(); await wait(400);
  const dr2 = await pc(() => (window.partcraft.part.drawing?.dims || []).length + (window.partcraft.part.drawing?.ordinates || []).length);
  ok(dr2 === dr.dims.length + dr.ords.length, 'run again: nothing is made twice');
  const bad = h.problems.filter((x) => !/status of 429/.test(x));   // the site's rate limit on a busy day, not the app
  ok(bad.length === 0, 'no console errors' + (bad.length ? ': ' + bad.join(' | ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
  if (process.argv.includes('--remote')) {
    // the workstation: the shared launcher, the lab session cookie from run.sh --lab
    const { launch, labCookie, BASE, machine } = await import('../gpu-remote/browser.mjs');
    const { exactInit, quietInit } = await import('./browser-harness.mjs');
    const OUT = path.join(REPO, 'tmp/shots/partcraft-dimensions'); fs.mkdirSync(OUT, { recursive: true });
    let pass = 0, fail = 0;
    const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
    const exact = process.argv.includes('--exact');
    const browser = await launch({ webgl: true });
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
    await ctx.addCookies(labCookie());
    await quietInit(ctx);
    if (exact) await exactInit(ctx); else await ctx.addInitScript(() => { try { localStorage.removeItem('partcraft.exactKernel'); } catch { /* no storage */ } });
    const page = await ctx.newPage();
    const problems = [];
    page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
    page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
    await page.goto(BASE + '/lab/partcraft', { waitUntil: 'networkidle' });
    await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 });
    if (exact) await page.evaluate(() => window.partcraft.exactReady()); else await page.evaluate(() => window.partcraft.built());
    const h = { page, ok, problems, BASE, pc: (fn, a) => page.evaluate(fn, a), built: () => page.evaluate(() => window.partcraft.built()),
      shot: async (n) => { await page.waitForTimeout(150); await page.screenshot({ path: path.join(OUT, n + (exact ? '-exact' : '') + '.png') }); },
      tool: (c) => page.click(`.pc-tools [data-cmd="${c}"]`), statusText: () => page.textContent('[data-status]') };
    try { console.log('machine: ' + await machine(await browser.newPage())); await run(h); } catch (e) { fail++; console.log('  FAIL ' + (e.stack || e.message)); await page.screenshot({ path: path.join(OUT, 'zz-failure.png') }).catch(() => {}); }
    await browser.close();
    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
  }
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const h = await startHarness(cliArgs());
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
