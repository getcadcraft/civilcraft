#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-cam-mw1013.mjs — Face passes along the long side and cut one way; Drill hole order and a chamfer at the rim (0.16
 * MW.1013), on a plate 120 × 60 × 10 with a 3 × 3 grid of 6 mm holes built by OpenCascade.
 *   node tools/partcraft-test/test-cam-mw1013.mjs
 */
import fs from 'node:fs';
import './fixtures.mjs';

const ROOT = new URL('../../public_html/assets/', import.meta.url);
const DEV = new URL('apps/partcraft/dev/', ROOT).href;
const I = await import(DEV + 'i18n.js');
I.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(new URL(DEV + 'lang/en.json'), 'utf8')) });
const [C, CP, CS, H, T, B, S, P, COPY, SHEET, PO] = await Promise.all(['cam.js', 'cam-paths.js', 'cam-sim.js', 'cam-holes.js', 'cam-tools.js', 'brep.js', 'sketch.js', 'part.js', 'cam-copy.js', 'cam-setup-sheet.js', 'cam-post.js'].map((f) => import(DEV + f)));
const { default: init } = await import(new URL('vendor/replicad-opencascadejs/current/replicad_single.js', ROOT).href);
const oc = await init({ print: () => {}, printErr: () => {} });

let n = 0, bad = 0;
const ok = (c, what) => { n++; if (!c) { bad++; console.log('  FAIL ' + what); } };
const near = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol;

function plate(w, h) {
  const part = P.newPart('Plate');
  const add = (sk, plane, depth, op, end = 'blind') => { const f = P.addFeature(part, 'sketch', { plane, sketch: sk }); return P.addFeature(part, 'extrude', { sketch: f.id, op, end, depth }); };
  const s1 = S.newSketch(); S.addRect(s1, [0, 0], [w, h]);
  const e1 = add(s1, { kind: 'base', name: 'top' }, 10, 'add');
  const s2 = S.newSketch(); for (const x of [w / 6, w / 2, (5 * w) / 6]) for (const y of [h / 6, h / 2, (5 * h) / 6]) S.addCircle(s2, [x, y], 3);
  add(s2, { kind: 'face', feature: e1.id, face: 'end' }, 10, 'cut', 'through');
  return B.regenerateBrep(part, oc);
}
const wide = plate(120, 60), tall = plate(60, 120);
const spot = T.newTool('drill', { id: 'spot', number: 1, d: 10, angle: 90, fluteLen: 30 });
const pt118 = T.newTool('drill', { id: 'p118', number: 2, d: 10, angle: 118, fluteLen: 40 });
const flat = T.newTool('flat', { id: 'flat', number: 3, d: 10 });
const tools = [spot, pt118, flat];
const study = (ops) => { const st = C.newStudy(); st.tools = tools; st.ops = ops; return st; };
const face = (params) => C.newOp('face', { id: 'fc', tool: 'flat', params: { stepdown: 1, ...params } });
const run = (op, rg = wide, sim = false) => { const st = study([op]); const model = C.machineModel(rg, st.setup); const s = sim ? new CS.Sim(model, { cell: 0.25 }) : null; return { st, model, sim: s, ...CP.generateProgram(st, rg, { model, sim: s }).paths[0] }; };

// ---- Face
{
  const base = run(face({})), expect = [];
  // the zig-zag written out: the path an older part makes must not change
  const m = base.model, R = 5, xa = m.stock.min[0] - R - 2, xb = m.stock.max[0] + R + 2, b0 = m.stock.min[1], b1 = m.stock.max[1];
  const rows = Math.ceil((b1 - b0) / 7.5);
  let order = Array.from({ length: rows + 1 }, (_, i) => b0 + ((b1 - b0) * i) / rows), side = 0;
  const zs = [...new Set(base.moves.filter((v) => v.k === 'feed').map((v) => v.p[2]))];
  expect.push(['rapid', xa, order[0]], ['rapid', xa, order[0]]);
  for (const z of zs) {
    expect.push(['feed', side ? xb : xa, order[0], z]);
    order.forEach((v, i) => { side = 1 - side; expect.push(['feed', side ? xb : xa, v, z]); if (i < order.length - 1) expect.push(['feed', side ? xb : xa, order[i + 1], z]); });
    order = order.reverse();
  }
  expect.push(['rapid']);
  ok(base.moves.length === expect.length && base.moves.every((v, i) => v.k === expect[i][0] && expect[i].slice(1).every((c, k) => near(v.p[k], c))), `defaults: the zig-zag is the same point for point (${base.moves.length} / ${expect.length})`);
  ok(C.defaultParams('face').direction === 'x' && !('oneWay' in C.defaultParams('face')) && !('oneWay' in C.readParams('face', { oneWay: false })), 'defaults write no new field');
  ok(C.readParams('face', { oneWay: true, direction: 'long' }).oneWay === true && C.readParams('face', { direction: 'long' }).direction === 'long', 'long and one way are read back');

  const axisOf = (ph) => { const f = ph.moves.filter((v) => v.k === 'feed'); let x = 0, y = 0; for (let i = 1; i < f.length; i++) { x += Math.abs(f[i].p[0] - f[i - 1].p[0]); y += Math.abs(f[i].p[1] - f[i - 1].p[1]); } return x > y ? 'x' : 'y'; };
  const lw = run(face({ direction: 'long' })), lt = run(face({ direction: 'long' }), tall);
  ok(lw.info.along === 'x' && axisOf(lw) === 'x', 'long on 120 × 60 runs along X');
  ok(lt.info.along === 'y' && axisOf(lt) === 'y', 'long on 60 × 120 runs along Y');
  ok(JSON.stringify(lw.moves) === JSON.stringify(run(face({ direction: 'x' })).moves), 'long on a long-X stock = Along X');

  for (const [direction, u] of [['x', 0], ['y', 1]]) {
    const ph = run(face({ direction, oneWay: true, stepdown: 0.5 }), wide, true), v = 1 - u;
    const top = ph.model.stock.max[2];
    let pos = null, passes = [], crossAtDepth = 0, lowRapid = 0, plunges = [];
    for (const mv of ph.moves) {
      if (pos) {
        if (mv.k === 'feed' && near(mv.p[2], pos[2])) { if (!near(mv.p[v], pos[v])) crossAtDepth++; else passes.push({ d: Math.sign(mv.p[u] - pos[u]), row: mv.p[v], z: mv.p[2] }); }
        if (mv.k === 'feed' && !near(mv.p[2], pos[2])) plunges.push(mv.p);
        if (mv.k === 'rapid' && (!near(mv.p[0], pos[0]) || !near(mv.p[1], pos[1])) && Math.min(mv.p[2], pos[2]) <= top + 1e-6) lowRapid++;
      }
      pos = mv.p;
    }
    const zs2 = [...new Set(passes.map((q) => q.z))];
    ok(passes.length === ph.info.rows * ph.info.levels && passes.every((q) => q.d === 1), `one way ${direction}: ${passes.length} passes, all toward +${direction === 'x' ? 'X' : 'Y'}`);
    ok(!crossAtDepth && !lowRapid, `one way ${direction}: no feed across at depth, rapids between rows above the stock`);
    ok(zs2.length === ph.info.levels && ph.info.levels > 1 && zs2.every((z) => near(passes.find((q) => q.z === z).row, ph.model.stock.min[v])), `one way ${direction}: every level starts at the first row`);
    ok(plunges.every((q) => q[u] < ph.model.stock.min[u] - 4.9), `one way ${direction}: every plunge is outside the stock`);
    ok(!ph.error && ph.sim.gouges === 0 && ph.sim.rapidCuts === 0, `one way ${direction}: no gouge, no rapid through stock (${ph.sim.gouges}, ${ph.sim.rapidCuts})`);
  }
  const length = (ph) => CP.segments([ph]).reduce((s, g) => s + Math.hypot(g.b[0] - g.a[0], g.b[1] - g.a[1], g.b[2] - g.a[2]), 0);
  ok(length(run(face({ oneWay: true }))) > 1.5 * length(run(face({}))), 'one way is the longer path');
  const low = run(face({ oneWay: true, retract: 0 }), wide, true);
  ok(low.sim.rapidCuts === 0, 'retract 0: the way back is at the clearance height, no rapid cuts');
}

// ---- hole order
{
  const h = (x, y) => ({ c: [x, y] }), key = (l) => l.map((q) => q.c.join(',')).join(' ');
  const grid = []; for (const x of [2, 0, 1]) for (const y of [1, 2, 0]) grid.push(h(x * 10, y * 10));
  ok(key(H.orderHoles(grid, 'x')) === '0,0 10,0 20,0 20,10 10,10 0,10 0,20 10,20 20,20', 'rows along X, back and forth');
  ok(key(H.orderHoles(grid, 'y')) === '0,0 0,10 0,20 10,20 10,10 10,0 20,0 20,10 20,20', 'rows along Y, back and forth');
  ok(key(H.orderHoles(grid, 'picked')) === key(grid) && H.orderHoles(grid, 'picked') !== grid, 'as picked');
  const ragged = [h(30, 0.4), h(0, 0), h(5, 10), h(12, 0.2), h(40, 10.5), h(1, 30)];
  ok(key(H.orderHoles(ragged, 'x')) === '0,0 12,0.2 30,0.4 40,10.5 5,10 1,30', 'a ragged set: holes within 0.5 mm across are one row');
  const tie = [h(10, 0), h(0, 10), h(20, 20)];
  ok(key(H.orderHoles(tie, 'near', [0, 0])) === '10,0 0,10 20,20' && key(tie) === '10,0 0,10 20,20', 'nearest: the first of two equally near wins');
  ok(near(H.travelOf([h(0, 0), h(3, 4), h(3, 10)]), 11) && H.travelOf([h(1, 1)]) === 0 && H.travelOf([]) === 0, 'travel is the sum of the straight moves');

  const drill = (params, tool = 'spot', faces = []) => C.newOp('drill', { id: 'dr', tool, geo: { faces }, params: { diameter: 6, ...params } });
  const visit = (ph) => ph.moves.find((v) => v.k === 'cycle').holes.map((q) => q.at.map((c) => Math.round(c)).join(','));
  const at = (ph) => { const o = ph.model.stock.min; return ph.moves.find((v) => v.k === 'cycle').holes.map((q) => `${Math.round(q.at[0] - o[0])},${Math.round(q.at[1] - o[1])}`); };
  const nearest = run(drill({})), rx = run(drill({ order: 'x' })), ry = run(drill({ order: 'y' }));
  ok(at(rx).join(' ').replace(/\d+,/g, (s) => s) && rx.info.order === 'x' && nearest.info.order === 'near', 'the order used is reported');
  ok(new Set(at(rx).slice(0, 3).map((s) => s.split(',')[1])).size === 1 && new Set(at(ry).slice(0, 3).map((s) => s.split(',')[0])).size === 1, 'the first three holes are one row / one column');
  ok(rx.info.travel > 0 && ry.info.travel > 0 && !near(rx.info.travel, ry.info.travel), `travel differs (${rx.info.travel.toFixed(0)}, ${ry.info.travel.toFixed(0)})`);
  // picked: the cylinder faces in a click order of our own
  const m = C.machineModel(wide, C.newSetup());
  const cyl = wide.faces.map((f, i) => [f, i]).filter(([f]) => f.type === 'cylinder').map(([f]) => B.faceRef(f));
  const picks = [cyl[4], cyl[0], cyl[8], cyl[2]];
  const want = picks.map((r) => m.cylinderInfo(m.faceIndex(r)).c.map((c) => Math.round(c)).join(','));
  const pk = run(drill({ order: 'picked' }, 'spot', picks));
  ok(visit(pk).join(' ') === want.join(' ') && !pk.info.noPickOrder, `as picked follows the clicks (${visit(pk).join(' ')})`);
  const nopk = run(drill({ order: 'picked' }));
  ok(!nopk.error && nopk.info.noPickOrder && JSON.stringify(nopk.moves) === JSON.stringify(nearest.moves), 'no picked order: the shortest travel, said so');
  ok(!('order' in C.readParams('drill', {})) && !('order' in C.readParams('drill', { order: 'near' })) && C.readParams('drill', { order: 'y' }).order === 'y', 'order written only when not near');
  let msg = ''; try { C.readParams('drill', { order: 'zz' }); } catch (e) { msg = e.message; }
  ok(/order/.test(msg), 'an unknown order is refused');

  // ---- chamfer diameter
  const depth = (ph) => { const c = ph.moves.find((v) => v.k === 'cycle'); return { c, d: c.holes.map((q) => q.top - q.z) }; };
  const c90 = run(drill({ chamferDia: 6, cycle: 'peck', dwell: 0.5 }), wide, true), a = depth(c90);
  ok(!c90.error && a.d.every((v) => near(v, 3)) && near(c90.info.chamferDepth, 3), `6 mm with a 10 mm 90° point: 3 mm deep (${a.d[0]})`);
  ok(a.c.kind === 'drill' && a.c.dwell === 0.5 && a.c.holes.every((q) => q.q === 0) && !a.c.reduce, 'a plain cycle with the dwell, no pecks');
  ok(!c90.warnings.some((w) => /10/.test(w) && /6/.test(w)) && c90.sim.rapidCuts === 0, 'no size warning, no rapid cuts: ' + c90.warnings.join(' | '));
  ok(c90.sim.removed > 0, 'the simulation removes a cone at each hole');
  console.log('  info: chamfer 6 sim gouges ' + c90.sim.gouges + ', removed ' + c90.sim.removed.toFixed(1));
  const c118 = run(drill({ chamferDia: 6 }, 'p118'));
  ok(near(depth(c118).d[0], (5 / Math.tan(59 * Math.PI / 180)) * 0.6), `118°: ${depth(c118).d[0].toFixed(4)} mm`);
  const fl = run(drill({ chamferDia: 6 }, 'flat')), flPlain = run(drill({}, 'flat'));
  ok(!fl.error && JSON.stringify(fl.moves) === JSON.stringify(flPlain.moves) && fl.warnings.some((w) => /no point/.test(w)) && fl.info.chamferDepth === undefined, 'a flat end: said, and drilled as before');
  const big = run(drill({ chamferDia: 12 }));
  ok(/12 mm chamfer is wider than the 10 mm tool/.test(big.error || ''), '12 with a 10 mm tool is refused: ' + big.error);
  ok(!('chamferDia' in C.readParams('drill', { chamferDia: 0 })) && C.readParams('drill', { chamferDia: 6 }).chamferDia === 6, 'chamfer written only when over 0');
  let m2 = ''; try { C.readParams('drill', { chamferDia: 400 }); } catch (e) { m2 = e.message; }
  ok(!!m2, 'a chamfer over 250 is refused');
  const txt = (op) => { const r = CP.generateProgram(study([op]), wide); const out = PO.post(r, { post: 'fanuc', name: 'p' }); return typeof out === 'string' ? out : out.text; };
  const g = txt(drill({ chamferDia: 6, cycle: 'peck' }));
  ok(/G8[12]\b/.test(g) && !/G83|G73/.test(g), 'the posted cycle is G81 or G82');
  ok(txt(drill({})) === txt(drill({ chamferDia: 0 })) && /G83/.test(txt(drill({}))), 'with no chamfer the peck cycle is posted as before');

  // ---- the settings survive a copy, and the sheet says them
  const from = drill({ order: 'x', chamferDia: 6 }), to = drill({});
  COPY.copySettings(from, to, { tools });
  ok(to.params.order === 'x' && to.params.chamferDia === 6, 'a copy takes the order and the chamfer');
  COPY.copySettings(drill({}), to, { tools });
  ok(!('order' in to.params) && !('chamferDia' in to.params), 'and takes them away again');
  const f2 = face({}); COPY.copySettings(face({ oneWay: true, direction: 'long' }), f2, { tools });
  ok(f2.params.oneWay === true && f2.params.direction === 'long', 'a copy takes one way');
  const st = study([from]), r = CP.generateProgram(st, wide);
  const html = SHEET.sheetHtml(SHEET.sheetData(st, { paths: r.paths, stock: r.model.stock, partBox: r.model.box, time: { seconds: 10, perOp: {} } }, { partName: 'p' }));
  ok(html.includes('Hole order: Rows along X') && html.includes('Chamfer 6 mm at the rim'), 'the setup sheet says the order and the chamfer');
  const st0 = study([drill({})]), r0 = CP.generateProgram(st0, wide);
  const h0 = SHEET.sheetHtml(SHEET.sheetData(st0, { paths: r0.paths, stock: r0.model.stock, partBox: r0.model.box, time: { seconds: 10, perOp: {} } }, { partName: 'p' }));
  ok(!h0.includes('Hole order') && !h0.includes('at the rim'), 'and nothing when unused');
}

console.log(`test-cam-mw1013: ${n - bad}/${n} passed`);
process.exit(bad ? 1 : 0);
