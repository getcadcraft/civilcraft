#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw360-section.mjs — PartCraft sketch Project / Intersect / Outline / references (0.14 MW.360) in the lab page
 * https://getcadcraft.com/lab/partcraft, by real clicks on the mesh kernel: a free-form (spline) edge projected with its error and
 * following the part; a face's edges at once; the outline of a body (rectangle of a cylinder, D of a plate); a reference plane, axis
 * and corner; Intersect with a cone (two slants and the base; then a closed curve on a tilted plane that Extrude takes); a
 * Dimension to a hole edge of the model that makes a reference, which is marked broken when the hole is deleted upstream; save and reopen.
 * Run ONLY as:  flock -w 1800 /var/lock/cadcraft-browser.lock timeout 600 node tools/partcraft-test/browser-mw360-section.mjs [--out dir]
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const DEV = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/partcraft/dev/');

export async function run(h) {
  const { page, ok, pc, built, tool, shot } = h;
  const S = await import(path.join(DEV, 'sketch.js'));
  const P = await import(path.join(DEV, 'part.js'));
  const PR = await import(path.join(DEV, 'problems-partcraft.js'));
  const status = async () => (await page.textContent('[data-status]')).trim();
  const sk2page = (p) => pc((q) => { const e = window.partcraft.editor; const r = e.canvas.getBoundingClientRect(); const [x, y] = e.toScreen(q); return [r.left + x, r.top + y]; }, p);
  const clickSk = async (p, mods = {}) => { const [x, y] = await sk2page(p); await page.mouse.move(x - 2, y - 2); await page.mouse.move(x, y); await page.waitForTimeout(80); if (mods.alt) await page.keyboard.down('Alt'); await page.mouse.click(x, y); if (mods.alt) await page.keyboard.up('Alt'); await page.waitForTimeout(150); };
  const sketchOf = (id) => pc((i) => JSON.parse(JSON.stringify(window.partcraft.part.features.find((f) => f.id === i).sketch)), id);
  const open = async (part) => { await pc((t) => window.partcraft.openText(t, 'mw360.partcraft.json'), P.toJSON(part)); await built(); };
  const enter = async (id, view) => {
    if (await pc(() => window.partcraft.mode === 'sketch')) { await tool('exit-sketch'); await built(); }
    await pc((i) => window.partcraft.editSketch(i), id);
    await page.waitForFunction(() => window.partcraft.mode === 'sketch');
    await pc((v) => window.partcraft.editor.setView(v), view);
    await page.waitForTimeout(200);
  };
  const chooseTool = async (cmd) => { await page.click('[data-sketch-menu] > summary').catch(() => {}); await pc((c) => document.querySelector(`[data-cmd="${c}"]`).click(), cmd); await page.waitForTimeout(150); };
  const refplane = (part, id, base, d) => P.addFeature(part, 'plane', { mode: 'offset', planes: [{ kind: 'base', name: base }], d });
  void refplane;
  h.problems.length = 0; await h.open();

  // ---------------------------------------------------------------- part 1: a D-shaped plate (a spline edge), a hole, references
  console.log('\n== part 1: a plate with a spline edge and a hole');
  const part = P.newPart('Plate');
  const sk1 = S.newSketch();
  S.addLine(sk1, [0, 0], [60, 0]); S.addLine(sk1, [60, 0], [60, 40]);
  S.addSpline(sk1, [[60, 40], [48, 55], [30, 60], [12, 55], [0, 40]], { kind: 'fit' });
  S.addLine(sk1, [0, 40], [0, 0]);
  const fSk = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk1 });
  const fEx = P.addFeature(part, 'extrude', { sketch: fSk.id, op: 'add', end: 'blind', depth: 20 });
  const skH = S.newSketch(); S.addCircle(skH, [30, 20], 5);
  const fSkH = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: skH });
  const fHole = P.addFeature(part, 'extrude', { sketch: fSkH.id, op: 'cut', end: 'mid', depth: 60 });
  const fPl = P.addFeature(part, 'plane', { mode: 'offset', planes: [{ kind: 'base', name: 'front' }], d: 40 });
  const fSq = P.addFeature(part, 'plane', { mode: 'offset', planes: [{ kind: 'base', name: 'right' }], d: 75 });
  const fx = (p) => ({ kind: 'fixed', p });
  const fAx = P.addFeature(part, 'axis', { mode: '2pt', points: [fx([70, 0, 5]), fx([70, 30, 5])] });   // upright, beside the plate
  const fAz = P.addFeature(part, 'axis', { mode: '2pt', points: [fx([40, 72, 0]), fx([40, 72, 10])] });   // along the sketch's normal: a point
  const fPt = P.addFeature(part, 'point', { mode: 'xyz', p: [10, 5, 3] });
  const skB = S.newSketch(); S.addPoint(skB, 99, 99);
  const fSkB = P.addFeature(part, 'sketch', { plane: { kind: 'ref', feature: fPl.id }, sketch: skB });
  const skC = S.newSketch();
  const fSkC = P.addFeature(part, 'sketch', { plane: { kind: 'ref', feature: fPl.id }, sketch: skC });
  await open(part);
  ok(await pc(() => window.partcraft.regen.mesh.indices.length > 0 && window.partcraft.regen.edges.some((e) => e.type === 'curve')), 'the plate is built and has a free-form edge record');
  const edgesKinds = await pc(() => window.partcraft.regen.edges.reduce((o, e) => (o[e.type] = (o[e.type] || 0) + 1, o), {}));
  console.log('  edge kinds', JSON.stringify(edgesKinds));

  await enter(fSkB.id, { cx: 45, cy: 30, s: 6 });
  await shot('mw360-sketch-plate');
  // step 1: Project, click the spline edge (the top of the D at x = 30)
  await chooseTool('tool-project');
  ok(/Project/.test(await status()) && /face/.test(await status()), 'the Project hint names faces: ' + await status());
  await clickSk([30, 60]);
  let sk = await sketchOf(fSkB.id);
  let sp = sk.entities.find((e) => e.type === 'spline' && e.proj);
  ok(!!sp, 'a spline curve over the free-form edge, following the part (' + (await status()).slice(0, 120) + ')');
  ok(/fitting error/i.test(await status()), 'the status line shows the largest fitting error');
  const sk1c = S.readSketch(sk), E1 = sk1c.entities.find((e) => e.id === sp.id), poly = S.tessSpline(sk1c, E1, 24);
  const nearTop = poly.every((p) => p[1] > 39) && Math.max(...poly.map((p) => p[1])) > 59.5;
  ok(nearTop, 'the curve runs along the top of the D (highest point ' + Math.max(...poly.map((p) => p[1])).toFixed(2) + ' of 60)');
  const nPts = sp.pts.length;

  // step 2: a face click brings in all its edges
  await clickSk([30, 8]);   // the cap face of the plate, below the hole
  sk = await sketchOf(fSkB.id);
  const cnt = sk.entities.filter((e) => e.proj && e.type !== 'point').length;
  ok(/edges of the face/.test(await status()) && cnt >= 5, 'a face click took its edges at once: ' + (await status()).slice(0, 90) + ' (' + cnt + ' curves with a source)');
  await pc(() => window.partcraft.editor.sel.clear());
  // step 2b: Alt+click takes the outline of the body: the plate seen from the front
  await clickSk([30, 8], { alt: true });
  sk = await sketchOf(fSkB.id);
  const outl = sk.entities.filter((e) => e.cut?.kind === 'outline');
  ok(outl.length >= 3 && outl.some((e) => e.type === 'line') && outl.some((e) => e.type === 'spline'), 'Alt+click: the outline of the plate as lines and a spline (' + outl.map((e) => e.type).join(',') + '): ' + (await status()).slice(0, 100));

  console.log('  outline pieces', outl.map((e) => { const q = (id) => { const p = sk.entities.find((x) => x.id === id); return '(' + p.x.toFixed(1) + ',' + p.y.toFixed(1) + ')'; }; return e.type + (e.type === 'line' ? q(e.p1) + q(e.p2) : e.type === 'arc' ? q(e.s) + q(e.e) : e.type === 'circle' ? 'r' + e.r.toFixed(1) : ''); }).join(' '));
  // step 3: a reference plane square to the sketch (a line), an axis (a line), an axis along the normal (a point), a corner (a point)
  const before = (await sketchOf(fSkB.id)).entities.length;
  // the references are picked through the 3D view: ask the view where a reference's picture is and click it
  const pickRef = async (id) => {
    await built(); await page.waitForTimeout(600);
    const pos = await pc((rid) => { const v = window.partcraft.view, r = v.canvas.getBoundingClientRect(); v.camera.updateMatrixWorld(true); for (const o of v.refs.children) if (o.userData.ref === rid && o.isLine) { const a = o.geometry.attributes.position; const V3 = v.camera.position.constructor; const q = (o.isLineSegments && a.count === 2 ? new V3(a.getX(0) * 0.75 + a.getX(1) * 0.25, a.getY(0) * 0.75 + a.getY(1) * 0.25, a.getZ(0) * 0.75 + a.getZ(1) * 0.25) : new V3(a.getX(Math.floor(a.count / 2)), a.getY(Math.floor(a.count / 2)), a.getZ(Math.floor(a.count / 2)))).project(v.camera); return [r.left + (q.x + 1) / 2 * r.width, r.top + (1 - q.y) / 2 * r.height]; } return null; }, id);
    if (!pos) return false;
    console.log('  ', id, 'screen', pos.map((v) => Math.round(v)), await pc((p) => { const r = window.partcraft.editor.host.pickProject(p[0], p[1]); return r && JSON.stringify({ kind: r.kind, feature: r.feature, face: r.name, edge: r.rec && r.rec.type }); }, pos));
    await page.mouse.move(pos[0] - 2, pos[1] - 2); await page.mouse.move(pos[0], pos[1]); await page.mouse.click(pos[0], pos[1]); await page.waitForTimeout(200); return true;
  };
  console.log('  tool', await pc(() => window.partcraft.editor.tool), 'refs', await pc(() => window.partcraft.view.refs.children.map((o) => o.userData.ref + ':' + o.type)));
  const gotRef = [];
  for (const id of [fSq.id, fAx.id, fAz.id, fPt.id]) { gotRef.push([id, await pickRef(id)]); console.log('  after', id, (await status()).slice(0, 110), (await sketchOf(fSkB.id)).entities.filter((e) => e.src).map((e) => e.src.kind + ':' + e.type).join(',')); }
  
  console.log('  references clicked', JSON.stringify(gotRef), await status());
  sk = await sketchOf(fSkB.id);
  console.log('  endless/construction', JSON.stringify(sk.entities.filter((e) => e.endless || (e.construction && e.type !== 'point')).map((e) => [e.id, e.type, e.src && e.src.kind, e.endless, e.cut ? 'cut' : '', e.proj ? 'proj' : ''])));
  const refs = sk.entities.filter((e) => e.src);
  ok(refs.length >= 4, 'a reference plane, two axes and a point are projected and follow their features (' + refs.map((e) => e.src.kind + ':' + e.type).join(', ') + ')');
  ok(refs.some((e) => e.src.kind === 'plane' && e.type === 'line') && refs.some((e) => e.src.kind === 'axis' && e.type === 'line'), 'the plane and the axis are lines');
  void before;

  // step 5: Dimension: click a sketch line, then the hole edge of the model
  console.log('\n== Dimension to a hole edge');
  await enter(fSkC.id, { cx: 30, cy: 30, s: 7 });
  await pc(() => window.partcraft.editor.sel.clear());
  await pc((i) => { const w = window.partcraft; w.commit('line', () => { const f = w.part.features.find((x) => x.id === i); w.S.addLine(f.sketch, [0, 70], [60, 70]); }); }, fSkC.id).catch(() => {});
  sk = await sketchOf(fSkC.id);
  const lineMade = sk.entities.some((e) => e.type === 'line' && !e.construction && S.pointXY(sk, e.p1)[1] === 70);
  ok(lineMade, 'a sketch line to dimension from');
  if (lineMade) {
    await chooseTool('tool-dimension').catch(() => {});
    await pc(() => window.partcraft.editor.setTool('dimension'));
    await clickSk([30, 70]);
    ok(/second|Click/.test(await status()), 'the line is the first pick: ' + (await status()).slice(0, 80));
    await clickSk([35, 20]);   // the hole's rim (circle r 5 at (30,20)): its right-hand point
    console.log('  status after the hole click:', await status());
    await clickSk([30, 58]);   // where the dimension goes
    console.log('  status after placing:', await status());
    await page.waitForTimeout(200);
    sk = await sketchOf(fSkC.id);
    const refc = sk.entities.find((e) => e.type === 'circle' && e.construction && e.proj);
    ok(!!refc, 'a reference circle appeared for the hole edge, following the part');
    ok(sk.constraints.some((c) => refc && c.refs.includes(refc.c) && c.refs.length === 2 && ['distance', 'hdistance', 'vdistance'].includes(c.type)), 'a dimension to its center exists: ' + sk.constraints.filter((c) => refc && c.refs.includes(refc.c)).map((c) => c.type + ':' + c.refs.join('/')).join(','));
    await shot('mw360-dimension-reference');
    await page.keyboard.press('Escape'); await page.waitForTimeout(100);
    if (await page.$('[data-dim-input]:not([hidden])')) { await page.fill('[data-dim-input]', '55'); await page.press('[data-dim-input]', 'Enter'); await page.waitForTimeout(150); }
  }
  // delete the hole upstream: the reference is kept, marked broken, and named in the problem list
  await tool('exit-sketch'); await built();
  await pc((ids) => { const w = window.partcraft; w.commit('delete hole', () => { w.P.deleteFeatures(w.part, ids); }); }, [fHole.id, fSkH.id]);
  await built();
  const partNow = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  const back = JSON.parse(partNow);
  const skBn = back.features.find((f) => f.id === fSkC.id).sketch;
  const brokenIds = skBn.entities.filter((e) => e.broken).map((e) => e.id);
  ok(brokenIds.length >= 1, 'the hole is gone: its reference stays and is marked broken (' + brokenIds.join(',') + ')');
  const probs = PR.pcProblems(back, null, {}).filter((p) => p.code === 'sketch.reference_broken');
  ok(probs.length >= 1, 'the sketch problem list names it: ' + (probs[0] && JSON.stringify(probs[0].msg.vars)));
  ok(await pc(() => /lost their source|lost its source/.test(JSON.stringify([...window.partcraft.regen.results.values()].map((r) => r.warning || '')))), 'the rebuild warns that a curve lost its source');

  // ---------------------------------------------------------------- step 1 again: change the part, the curve follows (same point count)
  console.log('\n== the part changes upstream: the projected curve follows');
  await pc((id) => { const w = window.partcraft; w.commit('taller', () => { const f = w.part.features.find((x) => x.id === id); const e = f.sketch.entities.find((q) => q.type === 'spline'); for (const pid of e.pts) { const p = f.sketch.entities.find((q) => q.id === pid); if (p.y > 40) p.y += 8; } }); }, fSk.id);
  await built();
  const after = (await sketchOf(fSkB.id)).entities.find((e) => e.id === sp.id);
  const ys = after.pts.map((id) => (S.readSketch(JSON.parse(partNow).features.find((f) => f.id === fSkB.id).sketch), 0));
  void ys;
  const sk2 = await sketchOf(fSkB.id);
  const topY = Math.max(...after.pts.map((id) => sk2.entities.find((q) => q.id === id).y));
  ok(after.pts.length === nPts && topY > 66, 'same number of fit points, the top moved from 60 to ' + topY.toFixed(1));

  // ---------------------------------------------------------------- part 2: a cylinder and a cone
  console.log('\n== part 2: a cylinder (outline = rectangle)');
  const p2 = P.newPart('Cyl');
  const sc = S.newSketch(); S.addCircle(sc, [0, 0], 7);
  const c1 = P.addFeature(p2, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sc });
  P.addFeature(p2, 'extrude', { sketch: c1.id, op: 'add', end: 'blind', depth: 20 });
  const c3 = P.addFeature(p2, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: S.newSketch() });
  await open(p2);
  await enter(c3.id, { cx: 0, cy: 10, s: 10 });
  await chooseTool('tool-outline');
  sk = await sketchOf(c3.id);
  const lines = sk.entities.filter((e) => e.type === 'line' && e.cut);
  const prof = S.profile(S.readSketch(sk), 64);
  ok(lines.length === 4 && !prof.error, 'Outline of the cylinder seen from the side: ' + lines.length + ' lines, ' + (prof.error || 'a closed rectangle') + ' - ' + (await status()).slice(0, 90));
  if (!prof.error) { const a = Math.abs(S.loopArea(prof.loops[0])); ok(Math.abs(a - 14 * 20) < 0.5, 'its area is 14 x 20 = 280 (' + a.toFixed(2) + ')'); }

  console.log('\n== part 3: a cone (Intersect)');
  const p3 = P.newPart('Cone');
  const st = S.newSketch(); const ax = S.addLine(st, [0, -2], [0, 22], { construction: true }); S.addLine(st, [0, 0], [10, 0]); S.addLine(st, [10, 0], [0, 20]); S.addLine(st, [0, 20], [0, 0]); void ax;
  const k1 = P.addFeature(p3, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: st });
  P.addFeature(p3, 'revolve', { sketch: k1.id, op: 'add', axis: ax.id, angle: 360 });
  const k3 = P.addFeature(p3, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: S.newSketch() });
  const pa = P.addFeature(p3, 'point', { mode: 'xyz', p: [0, 8, 0] }), pb = P.addFeature(p3, 'point', { mode: 'xyz', p: [10, 11, 0] }), pc3 = P.addFeature(p3, 'point', { mode: 'xyz', p: [0, 8, 10] });
  const tilt = P.addFeature(p3, 'plane', { mode: '3pt', planes: [], points: [{ kind: 'ref', feature: pa.id }, { kind: 'ref', feature: pb.id }, { kind: 'ref', feature: pc3.id }] });
  const k4 = P.addFeature(p3, 'sketch', { plane: { kind: 'ref', feature: tilt.id }, sketch: S.newSketch() });
  await open(p3);
  ok(await pc(() => [...window.partcraft.regen.results.values()].every((r) => r.status === 'ok')), 'the cone and its references build');
  await enter(k3.id, { cx: 0, cy: 10, s: 10 });
  await chooseTool('tool-intersect');
  sk = await sketchOf(k3.id);
  const cl = sk.entities.filter((e) => e.type === 'line');
  const L = cl.map((e) => Math.hypot(...[0, 1].map((k) => S.pointXY(sk, e.p1)[k] - S.pointXY(sk, e.p2)[k]))).sort((a, b) => a - b);
  ok(cl.length === 3 && Math.abs(L[0] - 20) < 0.01 && Math.abs(L[1] - Math.hypot(10, 20)) < 0.05, 'a plane through the axis: two slant lines and the base line: ' + L.map((x) => x.toFixed(3)).join(', ') + ' - ' + (await status()).slice(0, 80));
  await shot('mw360-intersect-cone');
  await enter(k4.id, { cx: 0, cy: 0, s: 10 });
  await chooseTool('tool-intersect');
  sk = await sketchOf(k4.id);
  const spl = sk.entities.find((e) => e.type === 'spline');
  ok(!!spl && spl.closed && /fitting error/.test(await status()), 'on a tilted plane: one closed curve with its error: ' + (await status()).slice(0, 110));
  await shot('mw360-intersect-tilted');
  await tool('exit-sketch'); await built();
  await pc((id) => { const w = window.partcraft; w.commit('extrude cut', () => { w.P.addFeature(w.part, 'extrude', { sketch: id, op: 'add', end: 'blind', depth: 4 }); }); }, k4.id);
  await built();
  const exr = await pc(() => { const f = window.partcraft.part.features.at(-1); return window.partcraft.regen.results.get(f.id); });
  ok(exr && exr.status === 'ok', 'Extrude takes the closed curve as its profile (' + (exr && (exr.status + ' ' + (exr.message || ''))) + ')');
  // follow: the cone gets taller and the cut follows; save and reopen keeps the groups
  await pc((id) => { const w = window.partcraft; w.commit('taller', () => { const f = w.part.features.find((x) => x.id === id); for (const e of f.sketch.entities) if (e.type === 'point' && e.y === 20) e.y = 26; }); }, k1.id);
  await built();
  const sk3 = await sketchOf(k3.id);
  const topY2 = Math.max(...sk3.entities.filter((e) => e.type === 'point').map((e) => e.y));
  ok(Math.abs(topY2 - 26) < 0.2, 'the cone grows, Intersect follows: top of the cut at ' + topY2.toFixed(2) + ' (26)');
  const text = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  await pc((t) => window.partcraft.openText(t, 'again.partcraft.json'), text); await built();
  const again = await sketchOf(k3.id);
  ok(again.entities.filter((e) => e.cut?.kind === 'cut').length === 3, 'saved and reopened: the cut group is still there');
  const pr = h.problems.filter((p) => !/status of 429/.test(p));
  ok(pr.length === 0, 'no console errors' + (pr.length ? ': ' + pr.join(' | ').slice(0, 300) : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const h = await startHarness({ ...cliArgs(), exact: false });
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
