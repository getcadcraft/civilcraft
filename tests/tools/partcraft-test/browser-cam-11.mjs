#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-cam-11.mjs — PartCraft's 0.11 Track CAM in headless Chromium, by clicks, on the flange in /lab: 3D roughing and rest
 * machining from the toolbar (toolpaths in the compute worker, no gouge), the machine's rotary axes in Setup, a tilted tool
 * direction on an operation, 5-axis finishing, the G-code downloaded with rotary words; turning operations that bring their
 * own tools, a milling post refusing a turning program and a lathe post writing it; no console errors.
 *   node tools/partcraft-test/browser-cam-11.mjs [--state /tmp/claude-0/pc-browser-state.json] [--out dir]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export async function run(h) {
  const { page, ok, pc, built, tool, shot, F } = h;
  const choose = async (id) => { await page.selectOption('[data-workspace]', id); await page.waitForFunction((id) => window.partcraft.workspace === id, id); };
  const waitResult = () => page.waitForFunction(() => !!document.querySelector('[data-mgouges]') && !/Generating/.test(document.querySelector('[data-mprogram]')?.textContent || ''), null, { timeout: 420000 });
  const state = () => page.evaluate(async () => { const m = await import('/assets/apps/partcraft/dev/ws-manufacture.js'); const r = m._state.result; return { error: m._state.error, busy: m._state.busy, report: r ? r.report : null, paths: r ? r.paths.map((p) => ({ op: p.op, error: p.error, moves: p.moves.length, warnings: p.warnings, info: p.info, kind: p.kind, frame: !!(p.frame && p.frame.Q), sim: p.sim ? { gouges: p.sim.gouges, rapidCuts: p.sim.rapidCuts, removed: p.sim.removed } : null })) : null }; });
  const settle = async () => { await page.waitForFunction(async () => { const m = await import('/assets/apps/partcraft/dev/ws-manufacture.js'); return !m._state.busy; }, null, { timeout: 420000 }); await page.waitForTimeout(400); await page.waitForFunction(async () => { const m = await import('/assets/apps/partcraft/dev/ws-manufacture.js'); return !m._state.busy; }, null, { timeout: 420000 }); };
  const setParam = async (k, v) => { await page.fill(`[data-mparam="${k}"]`, String(v)); await page.press(`[data-mparam="${k}"]`, 'Tab'); };
  const study = () => pc(() => window.partcraft.part.studies.manufacture);
  const download = async (name) => { const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-mpost]')]); const f = path.join(h.OUT, name); await dl.saveAs(f); return { text: fs.readFileSync(f, 'utf8'), file: dl.suggestedFilename() }; };

  console.log('\n== cam 0.11: 3D roughing and rest machining by clicks');
  await pc(() => window.partcraft.exactReady());
  await pc((t) => window.partcraft.openText(t, 'Flange.partcraft.json'), JSON.stringify(F.flange().part));
  await built();
  await choose('manufacture');
  await page.click('[data-mnew]');
  await page.waitForFunction(() => !!window.partcraft.part.studies?.manufacture);
  await page.click('[data-mtab="ops"]');
  ok(await page.isEnabled('.pc-tools [data-cmd="manufacture-more"]'), 'the toolbar has More');
  const rows = await page.evaluate(() => new Set([...document.querySelectorAll('.pc-tools [role=group]')].filter((g) => !g.hidden).map((g) => g.offsetTop)).size);
  ok(rows === 1, 'the toolbar is still one row at 1440 px (' + rows + ')');
  await tool('manufacture-more');
  await page.waitForSelector('[data-madding]');
  const offered = await page.evaluate(() => [...document.querySelectorAll('[data-madd]')].map((b) => b.dataset.madd));
  ok(offered.join() === 'rough3d,rest3d,five,rotary,turnface,turnrough,turnfinish,turngroove,turnpart,turnthread,turndrill,probe', 'More offers the twelve new operations at the top of the Operations tab, by family');
  await page.click('[data-maddclose]');
  ok((await page.locator('[data-madd]').count()) === 0 && (await pc(() => window.partcraft.part.studies.manufacture.ops.length)) === 0, 'Close puts the list away; nothing was added');
  await tool('manufacture-more');
  await page.click('[data-madd="rough3d"]');
  await page.waitForSelector('[data-mop]');
  let st = await study();
  ok(st.ops.length === 1 && st.ops[0].type === 'rough3d' && st.tools.find((x) => x.id === st.ops[0].tool)?.kind === 'flat', '3D rough added with a flat end mill chosen for it');
  ok(!(await page.isVisible('[data-mpick]')), 'no picking for a whole-model operation');
  await setParam('stepdown', 5);
  await page.click('[data-madd="rest3d"]');
  await page.waitForFunction(() => window.partcraft.part.studies.manufacture.ops.length === 2);
  // the rest pass with the smaller end mill
  const small = (await study()).tools.filter((x) => x.kind === 'flat').sort((a, b) => a.d - b.d)[0];
  await page.selectOption('.pc-props select:has(option[value="' + small.id + '"])', small.id);
  await page.waitForFunction((id) => window.partcraft.part.studies.manufacture.ops[1].tool === id, small.id);
  await setParam('stepdown', 3);
  await tool('manufacture-simulate');
  await waitResult(); await settle();
  let s = await state();
  ok(!s.error && s.paths.length === 2 && s.paths.every((p) => !p.error), 'both operations made toolpaths in the worker: ' + (s.paths || []).map((p) => p.op + ' ' + p.moves + ' moves' + (p.error ? ' ' + p.error : '')).join(', ') + (s.error ? ' — ' + s.error : ''));
  ok(s.paths[0].moves > 100 && s.paths[0].sim.gouges === 0 && s.paths[0].sim.rapidCuts === 0 && s.paths[0].sim.removed > 1000, `3D roughing: ${s.paths[0].moves} moves, ${(s.paths[0].sim.removed / 1000).toFixed(1)} cm³ removed, no gouge, no rapid through stock`);
  ok(s.paths[1].sim.gouges === 0 && s.paths[1].sim.rapidCuts === 0 && s.paths[1].info.cutLength < s.paths[0].info.cutLength, `rest machining: no gouge, and less cutting than the roughing (${Math.round(s.paths[1].info.cutLength || 0)} mm against ${Math.round(s.paths[0].info.cutLength)} mm)`);
  ok(s.report.gouges === 0, 'the program\'s simulation reports no gouge');
  await page.check('[data-mshowstock]');
  await shot('cam11-roughing');

  console.log('\n== cam 0.11: rotary axes, a tilted tool, 5-axis finishing');
  await page.click('[data-mtab="setup"]');
  ok(await page.isVisible('[data-mkin]') && !(await page.isVisible('[data-mtcp]')), 'Setup has "Rotary axes" (None); the rest shows only for a machine that has them');
  await page.selectOption('[data-mkin]', 'ac');
  await page.waitForSelector('[data-mtcp]');
  ok((await study()).setup.machine.kin === 'ac', 'A and C chosen: the machine in the study has them, and Setup asks who carries them and for tool-tip control');
  await page.selectOption('.pc-props select:has(option[value="linuxcnc"])', 'linuxcnc');
  await page.click('[data-mtab="ops"]');
  await tool('manufacture-face');
  await page.waitForFunction(() => window.partcraft.part.studies.manufacture.ops.length === 3);
  ok(await page.isVisible('[data-morient="tilt"]') && await page.isDisabled('[data-morient="turn"]'), 'an ordinary operation has a tool tilt; the turn is off until it tilts');
  await page.fill('[data-morient="tilt"]', '90'); await page.press('[data-morient="tilt"]', 'Tab');
  await page.waitForFunction(() => window.partcraft.part.studies.manufacture.ops[2].orient?.tilt === 90);
  await page.fill('[data-morient="turn"]', '90'); await page.press('[data-morient="turn"]', 'Tab');
  await page.waitForFunction(() => window.partcraft.part.studies.manufacture.ops[2].orient?.turn === 90);
  await page.click('[data-madd="five"]');
  await page.waitForFunction(() => window.partcraft.part.studies.manufacture.ops.length === 4);
  st = await study();
  ok(st.ops[3].type === 'five' && st.tools.find((x) => x.id === st.ops[3].tool)?.kind === 'ball' && !(await page.isVisible('[data-morient="tilt"]')), '5-axis finishing added with the ball end mill; it has no fixed tilt of its own');
  await setParam('stepover', 0.5);
  await setParam('tolerance', 0.05);
  await tool('manufacture-simulate');
  await waitResult(); await settle();
  s = await state();
  ok(!s.error && s.paths.length === 4 && s.paths.every((p) => !p.error), 'all four operations made toolpaths: ' + (s.paths || []).map((p) => p.op + ' ' + p.moves + (p.error ? ' ' + p.error : '')).join(', ') + (s.error ? ' — ' + s.error : ''));
  ok(s.paths[2].frame && s.paths[2].sim && s.paths[2].sim.gouges === 0, 'the tilted facing has its own frame and its own simulation, no gouge');
  ok(s.paths[3].kind === 'multi' && !s.paths[3].sim && s.paths[3].info.maxTilt > 1, `the 5-axis pass leans up to ${(s.paths[3].info.maxTilt || 0).toFixed(1)}° and is not run through the stock simulation`);
  ok(s.paths[2].warnings.length === 0 && s.paths[3].warnings.filter((w) => /rotary|axis|tilt/i.test(w)).length === 0, 'no kinematics warning on a machine with A and C');
  await shot('cam11-multiaxis');
  const g1 = await download('cam11-ac.ngc');
  ok(/\.ngc$/.test(g1.file) && /G0 A-90 C-180/.test(g1.text) && /G0 A0 C0/.test(g1.text), 'the G-code turns the table for the tilted operation (A−90 C−180) and starts upright (A0 C0)');
  ok(/G93 [^\n]*A-?[\d.]+ C-?[\d.]+ F[\d.]+/.test(g1.text) && /G94/.test(g1.text), 'the 5-axis moves carry A and C with inverse-time feed (G93), then G94');
  // a 3-axis machine: the operations warn and the post refuses
  await page.click('[data-mtab="setup"]');
  await page.selectOption('[data-mkin]', 'none');
  await page.click('[data-mtab="ops"]');
  await settle(); await waitResult();
  s = await state();
  ok(s.paths[2].warnings.length > 0 && s.paths[3].warnings.length > 0, 'back on a 3-axis machine both operations warn: ' + s.paths[2].warnings[0]);
  await page.click('[data-mpost]');
  await page.waitForFunction(() => /No G-code was written/.test(document.querySelector('[data-status]')?.textContent || ''));
  ok(true, 'and Download G-code says why nothing was written: ' + (await h.statusText()).trim().slice(0, 110));

  console.log('\n== cam 0.11: turning');
  await pc((t) => window.partcraft.openText(t, 'Flange.partcraft.json'), JSON.stringify(F.flange().part));
  await built();
  await choose('design'); await choose('manufacture');
  await page.click('[data-mnew]');
  await page.waitForFunction(() => !!window.partcraft.part.studies?.manufacture);
  await page.selectOption('.pc-props select:has(option[value="cylinder"])', 'cylinder');
  await page.click('[data-mtab="ops"]');
  if (!(await page.isVisible('[data-madding]'))) await tool('manufacture-more');   // More is a toggle, and it was left open above
  await page.waitForSelector('[data-madding]');
  for (const c of ['turnface', 'turnrough', 'turnfinish', 'turnpart']) { await page.click(`[data-madd="${c}"]`); await page.waitForTimeout(120); }
  await page.waitForFunction(() => window.partcraft.part.studies.manufacture.ops.length === 4);
  st = await study();
  const kinds = st.ops.map((o) => st.tools.find((x) => x.id === o.tool)?.kind);
  ok(kinds.join() === 'turn,turn,turn,groove' && st.tools.filter((x) => x.kind === 'turn').length === 1 && st.tools.filter((x) => x.kind === 'groove').length === 1, 'the turning operations brought their own tools: one turning insert (shared), one grooving blade');
  await tool('manufacture-simulate');
  await waitResult(); await settle();
  s = await state();
  ok(!s.error && s.paths.length === 4 && s.paths.every((p) => !p.error && p.kind === 'lathe' && p.sim && p.sim.gouges === 0), 'facing, roughing, finishing and parting made lathe paths with no gouge: ' + (s.paths || []).map((p) => p.op + ' ' + p.moves + (p.error ? ' ' + p.error : '')).join(', ') + (s.error ? ' — ' + s.error : ''));
  ok(s.paths[1].sim.removed > 1000, `roughing removes ${(s.paths[1].sim.removed / 1000).toFixed(1)} cm³`);
  await shot('cam11-turning');
  await page.click('[data-mpost]');
  await page.waitForFunction(() => /No G-code was written/.test(document.querySelector('[data-status]')?.textContent || ''));
  ok(/lathe post/.test(await h.statusText()), 'GRBL (a milling post) refuses the turning program and says to choose a lathe post');
  await page.click('[data-mtab="setup"]');
  await page.selectOption('.pc-props select:has(option[value="fanuc-lathe"])', 'fanuc-lathe');
  await page.click('[data-mtab="ops"]');
  await settle();
  const g2 = await download('cam11-lathe.nc');
  ok(/G96 S\d+ M3/.test(g2.text) && /G50 S\d+/.test(g2.text) && /T0\d0\d/.test(g2.text) && !/\bY-?\d/.test(g2.text), 'the Fanuc-style lathe post writes it: G50, G96, T0n0n, X and Z only');
  await page.click('[data-mtab="tools"]');
  const turnTool = (await study()).tools.find((x) => x.kind === 'turn');
  await page.click(`[data-mtool="${turnTool.id}"]`);
  ok(/Nose radius/.test(await page.textContent('.pc-panel, body')) && /Cutting edge angle/.test(await page.textContent('body')), 'the tool editor shows a turning insert\'s nose radius, insert angle and cutting edge angle');
  await choose('design');
  ok(h.problems.length === 0, 'cam 0.11: no console errors' + (h.problems.length ? ':\n    ' + h.problems.join('\n    ') : ''));
}

/** 0.14 MW.275: cut straight from a sketch or a DXF, a back-and-forth pocket, a detail bit; the five checks of the row, by clicks. */
export async function runDrawing(h) {
  const { page, ok, pc, built, tool, shot, F } = h;
  const DEV = '/assets/apps/partcraft/dev/';
  const choose = async (id) => { await page.selectOption('[data-workspace]', id); await page.waitForFunction((id) => window.partcraft.workspace === id, id); };
  // until the newest request is answered: not busy, and a result (or an error) is there, the same twice in a row
  const settle = async () => {
    let last = null;
    for (let i = 0; i < 200; i++) {
      await page.waitForTimeout(600);
      const now = await pc(async (u) => { const m = await import(u + 'ws-manufacture.js'), S = m._state; return S.busy || !(S.result || S.error) ? null : String(S.req) + (S.error || ''); }, DEV);
      if (now && now === last) return;
      last = now;
    }
    console.log('    settle: no answer; status: ' + (await h.statusText()));
  };
  const state = () => pc(async (u) => {
    const m = await import(u + 'ws-manufacture.js'), CP = await import(u + 'cam-paths.js'), r = m._state.result;
    return { error: m._state.error, sheet: !!r?.sheet, stock: r?.stock, tm: r?.time, paths: r ? r.paths.map((p) => ({ op: p.op, error: p.error, n: p.moves.length, info: p.info, warnings: p.warnings, segs: p.moves.length ? CP.segments([{ op: { id: p.op }, moves: p.moves }]).filter((s) => s.k !== 'rapid').map((s) => ({ k: s.k, a: s.a, b: s.b })) : [] })) : null };
  }, DEV);
  const study = () => pc(() => window.partcraft.part.studies.manufacture);
  const set = async (sel, v) => { await page.fill(sel, String(v)); await page.press(sel, 'Tab'); await page.waitForTimeout(250); };
  const download = async (name) => { const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-mpost]')]); const f = path.join(h.OUT, name); await dl.saveAs(f); return fs.readFileSync(f, 'utf8'); };
  const topView = async () => { await pc(() => { const v = window.partcraft.view; v.view('top'); v.fit(); }); await page.waitForTimeout(700); };
  /** A real click on a point of the top plane (sketch coordinates). */
  const clickAt = async (x, y) => {
    const q = await pc(([x, y]) => { const v = window.partcraft.view, r = v.canvas.getBoundingClientRect(); const p = v.camera.position.clone().set(x, 0, -y).project(v.camera); return [r.left + ((p.x + 1) / 2) * r.width, r.top + ((1 - p.y) / 2) * r.height]; }, [x, y]);
    await page.mouse.click(q[0], q[1]);
    await page.waitForTimeout(350);
  };
  const newPart = async (build) => {
    await choose('design');
    const text = await pc(async ([u, src]) => { const P = await import(u + 'part.js'), S = await import(u + 'sketch.js'); const part = P.newPart('Sign'); const sk = S.newSketch(); new Function('S', 'sk', src)(S, sk); P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk }); return P.toJSON(part); }, [DEV, build]);
    await pc((t) => window.partcraft.openText(t, 'Sign.partcraft.json'), text);
    await built();
    await choose('manufacture');
    await page.click('[data-mnew]');
    await page.waitForFunction(() => !!window.partcraft.part.studies?.manufacture);
    await page.click('[data-mtab="ops"]');
  };

  console.log('\n== MW.275 1: a rectangle and a circle, no solid: contour by clicks');
  await newPart('S.addRect(sk, [0, 0], [100, 60]); S.addCircle(sk, [50, 30], 10);');
  ok(await pc(() => !window.partcraft.regen.mesh), 'the part has a sketch and no solid');
  ok(await page.isEnabled('.pc-tools [data-cmd="manufacture-contour"]') && await page.isEnabled('.pc-tools [data-cmd="manufacture-pocket"]') && await page.isDisabled('.pc-tools [data-cmd="manufacture-face"]') && await page.isDisabled('.pc-tools [data-cmd="manufacture-drill"]'), 'Contour and Pocket are on; Face and Drill say they need a solid');
  await tool('manufacture-contour');
  await page.waitForSelector('[data-mshapes]');
  await topView();
  await clickAt(25, 0);
  await clickAt(60, 30);
  let st = await study();
  ok(st.ops[0].geo.sketch?.loops.length === 2, 'two clicks in the view picked the rectangle and the circle: ' + JSON.stringify(st.ops[0].geo.sketch?.loops));
  await set('[data-mdepth]', 6);
  await set('[data-mparam="tabs"]', 4);
  await settle();
  let s = await state();
  const onCircle = (q) => Math.hypot(q[0] - 60, q[1] - 40) < 10.5;
  const deep = (s.paths?.[0]?.segs || []).filter((x) => x.b[2] < -0.5);
  const firstRect = deep.findIndex((x) => !onCircle(x.b)), lastCircle = deep.map((x) => onCircle(x.b)).lastIndexOf(true);
  ok(!s.error && s.sheet && !s.paths[0].error && firstRect > 0 && lastCircle < firstRect, 'the path cuts the circle first, then the rectangle: ' + (s.error || s.paths?.[0]?.error || `${s.paths[0].n} moves`));
  const outer = deep.slice(firstRect), xs = outer.map((x) => x.b[0]), ys = outer.map((x) => x.b[1]);
  const long1 = outer.filter((x) => x.k === 'feed' && Math.hypot(x.b[0] - x.a[0], x.b[1] - x.a[1]) > 15);
  const onOffset = (x) => [7, 113].some((v) => Math.abs(x.a[0] - v) < 1e-6 && Math.abs(x.b[0] - v) < 1e-6) || [7, 73].some((v) => Math.abs(x.a[1] - v) < 1e-6 && Math.abs(x.b[1] - v) < 1e-6);
  ok(long1.length >= 4 && long1.every(onOffset) && deep.slice(0, firstRect).every((x) => Math.hypot(x.b[0] - 60, x.b[1] - 40) < 7.01), 'outside the rectangle (3 mm out), inside the circle (3 mm in)');
  ok(outer.some((x) => Math.abs(x.b[2] + 5) < 1e-9) && Math.min(...outer.map((x) => x.b[2])) === -7, 'tabs stand 2 mm over the cut; it goes 1 mm through the 6 mm sheet');
  ok(await page.isVisible('[data-msheetsim]'), 'the simulation says there is no part to check against');
  await page.check('[data-mshowstock]');
  await shot('mw275-1-contour');
  const g = await download('mw275-1.nc');
  ok(/G[23] /.test(g) && /G1 /.test(g), `G-code saved (${g.split('\n').length} lines, with arcs)`);
  await page.click('[data-mtab="setup"]');
  ok(await page.isVisible('[data-msheet="thickness"]') && await page.isVisible('[data-msheet="margin"]'), 'Setup shows the sheet thickness and margin');
  await shot('mw275-1-setup');
  await page.click('[data-mtab="ops"]');

  console.log('\n== MW.275 2: a letter O from a DXF, pocketed');
  await choose('design');
  await pc(() => window.partcraft.openText(JSON.stringify({ format: 'partcraft', version: 2, name: 'Letter', units: 'mm', resolution: 64, seq: 1, rollback: null, features: [] }), 'Letter.partcraft.json'));
  await built();
  // a letter O: two stadium outlines as closed polylines with bulges
  const stadium = (w, y0, y1) => ['0', 'LWPOLYLINE', '8', 'LETTERS', '90', '4', '70', '1', '10', String(-w), '20', String(y0), '10', String(w), '20', String(y0), '42', '1', '10', String(w), '20', String(y1), '10', String(-w), '20', String(y1), '42', '1'];
  const dxf = ['0', 'SECTION', '2', 'HEADER', '9', '$INSUNITS', '70', '4', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES', ...stadium(10, 0, 50), ...stadium(10, 16, 34), '0', 'ENDSEC', '0', 'EOF', ''].join('\n');
  const file = path.join(h.OUT, 'mw275-O.dxf');
  fs.writeFileSync(file, dxf);
  await page.setInputFiles('input[data-file]', file);
  await page.waitForSelector('[data-dxf-import]');
  await page.selectOption('[data-dxf-plane]', 'top');
  await page.getByRole('dialog').getByRole('button', { name: /^(Open|Import|Add|Make)/ }).first().click();
  await page.waitForFunction(() => window.partcraft.part.features.some((f) => f.type === 'sketch'));
  await built();
  if (await pc(() => !!document.querySelector('[data-active-workspace="design"] .pc-sk:not([hidden])') && window.partcraft.mode === 'sketch')) await tool('sketch-exit');
  await choose('manufacture');
  await page.click('[data-mnew]');
  await page.waitForFunction(() => !!window.partcraft.part.studies?.manufacture);
  await page.click('[data-mtab="ops"]');
  await tool('manufacture-pocket');
  await page.waitForSelector('[data-mshapes]');
  await page.click('[data-mshapesall]');
  await page.waitForTimeout(300);
  st = await study();
  ok(st.ops[0].geo.sketch?.loops.length === 1, 'All shapes took the outline only: the inner loop is left to stand');
  await set('[data-mdepth]', 3);
  await settle();
  s = await state();
  const W = s.stock.max[0] - s.stock.min[0], H = s.stock.max[1] - s.stock.min[1];
  const cx = W / 2, cy = H / 2;
  const floor = (s.paths?.[0]?.segs || []).filter((x) => x.a[2] === -3 && x.b[2] === -3);
  ok(!s.error && !s.paths[0].error && floor.length > 10, `pocket 3 deep from the DXF sketch (${s.error || s.paths?.[0]?.error || floor.length + ' cuts at the floor'}); stock ${W.toFixed(1)} × ${H.toFixed(1)}`);
  ok(floor.every((x) => Math.hypot((x.a[0] + x.b[0]) / 2 - cx, (x.a[1] + x.b[1]) / 2 - cy) > 5), 'nothing cuts the middle: the inner loop stands as an island');
  await pc(() => { const v = window.partcraft.view; v.view('top'); v.fit(); });
  await page.check('[data-mshowstock]').catch(() => {});
  await shot('mw275-2-letter');

  console.log('\n== MW.275 3: the same pocket back and forth at 45 degrees');
  await page.selectOption('[data-mparam="pattern"]', 'raster');
  await page.waitForSelector('[data-mparam="angle"]');
  await set('[data-mparam="angle"]', 45);
  await settle();
  s = await state();
  const flat = (s.paths?.[0]?.segs || []).filter((x) => x.a[2] === -3 && x.b[2] === -3);
  const long = flat.filter((x) => x.k === 'feed' && Math.hypot(x.b[0] - x.a[0], x.b[1] - x.a[1]) > 5);
  const at45 = long.filter((x) => Math.abs((x.b[1] - x.a[1]) - (x.b[0] - x.a[0])) < 1e-6);
  ok(!s.paths[0].error && at45.length >= 10, `straight passes at 45°: ${at45.length} (${s.paths[0].info.passes} scan pieces)`);
  ok(flat.some((x) => x.k === 'arc'), 'and a pass round the wall and the island (arcs from the DXF kept)');
  await shot('mw275-3-raster');

  console.log('\n== MW.275 4: sharp inside corners, a 6 mm bit and a 2 mm detail bit');
  await newPart('S.addRect(sk, [0, 0], [40, 30]); S.addRect(sk, [60, 0], [100, 30]);');
  await page.click('[data-mtab="tools"]');
  await page.click('[data-maddtool]');
  await page.waitForFunction(() => window.partcraft.part.studies.manufacture.tools.length === 8);
  await page.getByLabel('Diameter', { exact: true }).fill('2');
  await page.getByLabel('Diameter', { exact: true }).press('Tab');
  await page.waitForTimeout(300);
  const small = (await study()).tools.find((x) => x.d === 2);
  ok(!!small, 'a 2 mm end mill added in Tools');
  await page.click('[data-mtab="ops"]');
  await tool('manufacture-pocket');
  await page.waitForSelector('[data-mshapes]');
  await topView();
  await clickAt(20, 15);
  await clickAt(80, 15);
  await set('[data-mdepth]', 3);
  await page.selectOption('[data-mdetail]', small.id);
  await page.waitForFunction(() => window.partcraft.part.studies.manufacture.ops.length === 2);
  ok(/tool/i.test(await h.statusText()), 'choosing the detail bit says it added an operation: ' + (await h.statusText()).trim());
  await settle();
  s = await state();
  const near = (p) => [10, 50, 70, 110].some((x) => Math.abs(p[0] - x) <= 3.2) && [10, 40].some((y) => Math.abs(p[1] - y) <= 3.2);
  const corner = (s.paths?.[1]?.segs || []).filter((x) => x.a[2] === -3 && x.b[2] === -3);
  ok(!s.error && !s.paths[1].error && s.paths[1].info.corners === 8 && corner.length >= 8 && corner.every((x) => near(x.a) && near(x.b)), `the second operation cuts only the corners (${s.paths?.[1]?.error || s.paths?.[1]?.info.corners + ' corners'})`);
  const probe = await pc(async (u) => { const m = await import(u + 'ws-manufacture.js'); const z = m._state.result.zmap.positions; const at = (x, y) => { let best = Infinity, v = 0; for (let i = 0; i < z.length; i += 3) { const d = Math.hypot(z[i] - x, z[i + 1] - y); if (d < best) { best = d; v = z[i + 2]; } } return v; }; return { inside: at(10.6, 10.6), tip: at(10.1, 10.1), wall: at(10.2, 11.5) }; }, DEV);
  ok(probe.inside < -2.9 && probe.tip > -0.1 && probe.wall < -2.9, `the simulation leaves a corner of radius 1 (at 0.6,0.6 from the corner ${probe.inside.toFixed(2)}, at 0.1,0.1 ${probe.tip.toFixed(2)})`);
  const g4 = await download('mw275-4.nc');
  ok(/T1\b/.test(g4) && new RegExp('T' + small.number + '\\b').test(g4) && s.tm.toolChanges === 1, 'the G-code changes tools between the two operations');
  await page.check('[data-mshowstock]').catch(() => {});
  await topView();
  await shot('mw275-4-detail');

  console.log('\n== MW.275 5: one shape Main bit only');
  await page.click('[data-mop]');
  await page.waitForSelector('[data-mshapeuse]');
  const second = (await study()).ops[0].geo.sketch.loops[1];
  await page.selectOption(`[data-mshapeuse="${second}"]`, 'main');
  await settle();
  s = await state();
  const sides = (p) => new Set((p.segs || []).filter((x) => x.b[2] === -3).map((x) => (x.b[0] > 60 ? 'right' : 'left')));
  ok(sides(s.paths[0]).size === 2 && sides(s.paths[1]).size === 1 && s.paths[1].info.corners === 4, 'the main operation cuts both shapes, the detail operation skips the one marked Main bit only');
  await shot('mw275-5-main-only');

  console.log('\n== MW.275: a window picks, and a job on a solid is as before');
  await page.click('[data-mshapesclear]');
  await page.waitForTimeout(300);
  await topView();
  await page.click('[data-mshapeswindow]');
  const box = await pc(() => { const r = window.partcraft.view.canvas.getBoundingClientRect(); return [r.left + 5, r.top + 5, r.right - 5, r.bottom - 5]; });
  await page.mouse.move(box[0], box[1]); await page.mouse.down(); await page.mouse.move(box[2], box[3], { steps: 6 }); await page.mouse.up();
  await page.waitForTimeout(400);
  ok((await study()).ops[0].geo.sketch.loops.length === 2 && !(await page.$('[data-mwindow]')), 'a window over the view picks both shapes');
  await choose('design');
  await pc((t) => window.partcraft.openText(t, 'Flange.partcraft.json'), JSON.stringify(F.flange().part));
  await built();
  await choose('manufacture');
  await page.click('[data-mnew]');
  await page.waitForFunction(() => !!window.partcraft.part.studies?.manufacture);
  await page.click('[data-mtab="ops"]');
  ok(await page.isEnabled('.pc-tools [data-cmd="manufacture-face"]'), 'with a solid every operation is on again');
  await tool('manufacture-contour');
  await page.waitForSelector('[data-mop]');
  ok(!(await page.$('[data-mshapes]')) && await page.isVisible('[data-morient="tilt"]'), 'a solid whose sketches are all used: the Contour panel is as before (faces and edges)');
  await pc(() => { const v = window.partcraft.view; v.view('iso'); v.fit(); });
  await page.waitForTimeout(700);
  const mid = await pc(() => { const r = window.partcraft.view.canvas.getBoundingClientRect(), v = window.partcraft.view; for (let dy = 0.5; dy > 0.15; dy -= 0.03) for (let dx = 0.3; dx < 0.7; dx += 0.03) { const x = r.left + r.width * dx, y = r.top + r.height * dy, hit = v.pickAt(x, y); if (hit?.kind === 'face' && window.partcraft.regen.faces[hit.face]?.type === 'plane' && window.partcraft.regen.faces[hit.face].n[1] > 0.9) return [x, y]; } return null; });
  if (mid) await page.mouse.click(mid[0], mid[1]);
  await settle();
  s = await state();
  st = await study();
  ok(!!mid && st.ops[0].geo.faces.length === 1 && !st.ops[0].geo.sketch && !s.sheet && !s.paths[0].error && s.paths[0].n > 10, 'a face picked on the solid makes its contour as before');
  await choose('design');
  ok(h.problems.length === 0, 'MW.275: no console errors' + (h.problems.length ? ':\n    ' + h.problems.join('\n    ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const only = process.argv.includes('--drawing');   // MW.275: only its own checks, on the lab's own (mesh) kernel
  const h = await startHarness({ ...cliArgs(), ...(only ? { exact: false } : {}) });
  try { if (!only) await run(h); await runDrawing(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
