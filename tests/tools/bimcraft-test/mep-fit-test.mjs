/* SPDX-License-Identifier: Apache-2.0 */
/**
 * `node bin/test-bimcraft.mjs --mepfit` (0.12, suggestions #1988 and #1989): fittings that must not overlap their neighbours, ends that
 * count as tees only when they touch the host, and the "leg too short" refusal naming the leg and its fittings.
 *   - a 559 × 152 rectangular duct turning up and down (a riser start, an offset, a turn up then across): every elbow's inner radius is
 *     above zero (its body is a valid solid) and nothing it touches clashes with it in cc-ifc's mesh (clash.js, the app's own check);
 *   - copper 1" × 3/4" reducers, straight on and at a corner: the straight pipe is trimmed to the reducer, no clash between neighbours;
 *   - clash.js `skip`: pairs whose ports are connected are left out when asked (connectedPairs from the model's IfcRelConnectsPorts);
 *   - an end 200 mm below a trunk (inside half its width, outside its height) is not a tee; one ending on the trunk's line is;
 *   - two tees closer than their fittings: mep.err.short with the run, the leg and both tees (detail + fill for the message).
 */
import path from 'node:path';
import fs from 'node:fs';

export async function mepFitMode({ APP, ROOT, WebIFC, IfcModel, quiet, args = [] }) {
  let bad = 0, good = 0;
  const ok = (cond, label, detail = '') => { if (cond) good++; else bad++; console.log((cond ? '  ok   ' : '  FAIL ') + label + (!cond && detail ? ' (' + detail + ')' : '')); };
  const M = await import(path.join(APP, 'mep-model.js'));
  const K = await import(path.join(APP, 'clash.js'));
  const { ModelWriter } = await import(path.join(APP, 'model-write.js'));
  const { IfcEditor } = await import(path.join(APP, 'ifc-edit.js'));
  const OPS = await import(path.join(APP, 'model-ops.js'));
  const N = await import(path.join(APP, 'new-model.js'));
  const lay = (runs) => M.mepLayout(runs.map((r, i) => ({ guid: r.guid || 'g' + i, ...r, sec: M.sectionOf(r), verts: M.runVertices(r), valves: r.valves || [] })));

  async function build(runs) {
    const eng = await quiet(IfcModel.create)(WebIFC, null);
    await quiet((b) => eng.load(b))(new TextEncoder().encode(N.newBuilding({ name: 'FIT', levels: N.stackLevels(1, 6000, () => 'Level 1'), fileName: 'f.ifc', now: new Date('2026-11-24T12:00:00Z') })));
    const ed = new IfcEditor(WebIFC, eng);
    const L1 = OPS.snapshotModel(ed).levels[0].guid;
    for (const r of runs) ed.modelChange(M.placeRun({ storey: L1, ...r }), { label: 'run' });
    const bytes = ed.save();
    const e2 = await quiet(IfcModel.create)(WebIFC, null), m = await quiet((b) => e2.load(b))(bytes);
    const w = new ModelWriter(WebIFC, ed.api, ed.mid);
    return { m, e2, w, ed };
  }
  const MEP = /^Ifc(DuctSegment|DuctFitting|PipeSegment|PipeFitting|FlowSegment|FlowFitting)$/;
  /** every MEP part against every other; neighbours included unless skip */
  const clashOf = (m, skip) => { const keys = [...m.classOf.keys()].filter((k) => MEP.test(m.classOf.get(k))); const E = K.elementsOf(m.batches, keys); return { n: keys.length, res: K.clashes(E, E, { tolerance: 0.001, skip }) }; };
  const nameOf = (m, e2, k) => m.classOf.get(k) + '#' + k;

  // ============================================================================================ #1988 rectangular duct, vertical bends
  console.log('== #1988 a 559 × 152 duct turning up and down');
  const duct = (points) => ({ kind: 'duct', system: 'supply', shape: 'rect', w: 559, h: 152, points });
  const cases = [
    ['a riser start (first leg vertical, then across)', [[0, 0, 1000], [0, 0, 3000], [3000, 0, 3000]]],
    ['an offset up (across, up, across the same way)', [[0, 0, 3000], [2000, 0, 3000], [2000, 0, 4500], [4000, 0, 4500]]],
    ['up, then across the other way (a 90° twist in the riser)', [[0, 0, 3000], [2000, 0, 3000], [2000, 0, 4500], [2000, 2000, 4500]]],
    ['a drop at both ends (vertical, across, vertical)', [[0, 0, 4500], [0, 0, 3000], [3000, 0, 3000], [3000, 0, 1500]]],
  ];
  for (const [label, pts] of cases) {
    const L = lay([duct(pts)]);
    const bends = L.runs.get('g0').parts.filter((p) => p.kind === 'bend');
    // the dimension in the bend's plane: the width when wd lies in the plane, else the height
    const inner = bends.map((b) => { const inPlane = Math.abs(b.wd[0] * b.n[0] + b.wd[1] * b.n[1] + b.wd[2] * b.n[2]) > 0.5 ? 559 : 152; return b.R - inPlane / 2; });
    ok(!L.error && bends.length === pts.length - 2 && inner.every((x) => x > 0), label + ': ' + bends.length + ' elbows, inner radius ' + inner.map((x) => x.toFixed(0)).join(', ') + ' mm (above 0: a valid solid)', L.error || inner.join());
    const { m } = await build([duct(pts)]);
    const c = clashOf(m);
    ok(c.n === 2 * pts.length - 3 && c.res.length === 0, label + ': ' + c.n + ' parts in the file, none clashing with another (was 127 mm into the straight)', c.res.map((x) => x.a + '×' + x.b + ' ' + (x.depth * 1000).toFixed(1) + 'mm').join(' '));
  }

  // ============================================================================================ #1988 pipe reducers
  console.log('== #1988 copper 1" × 3/4" reducers');
  const cu = (size, points) => ({ kind: 'pipe', system: 'cw', mat: 'copper', cls: 'L', size, points });
  {
    let L = lay([cu('1', [[0, 0, 2700], [2000, 0, 2700]]), cu('3/4', [[2000, 0, 2700], [4000, 0, 2700]])]);
    let p0 = L.runs.get('g0').parts, p1 = L.runs.get('g1').parts;
    const red = p0.find((p) => p.kind === 'reducer');
    ok(!L.error && red && Math.abs(p0[0].b[0] - red.a[0]) < 1e-9 && Math.abs(red.b[0] - 2000) < 1e-9 && Math.abs(p1[0].a[0] - 2000) < 1e-9, 'straight on: the 1" pipe stops where the reducer starts (x ' + red.a[0].toFixed(1) + '), the 3/4" pipe starts at its small end (x 2000)');
    L = lay([cu('1', [[0, 0, 2700], [2000, 0, 2700]]), cu('3/4', [[2000, 0, 2700], [2000, 2000, 2700]])]);
    p0 = L.runs.get('g0').parts; p1 = L.runs.get('g1').parts;
    const k0 = p0.map((p) => p.kind).join(','), k1 = p1.map((p) => p.kind).join(',');
    const r2 = p1.find((p) => p.kind === 'reducer'), b2 = p0.find((p) => p.kind === 'bend'), s2 = p1.find((p) => p.kind === 'segment');
    ok(!L.error && k0 === 'segment,bend' && k1 === 'reducer,segment' && r2 && Math.hypot(r2.a[0] - b2.p1[0], r2.a[1] - b2.p1[1]) < 1e-6 && Math.hypot(s2.a[0] - r2.b[0], s2.a[1] - r2.b[1]) < 1e-6,
      'at a corner: a 1" elbow, then the reducer on the 3/4" run, its pipe trimmed to the reducer\'s small end (' + k0 + ' | ' + k1 + ')', k0 + ' | ' + k1);
    for (const [label, runs] of [['straight on', [cu('1', [[0, 0, 2700], [2000, 0, 2700]]), cu('3/4', [[2000, 0, 2700], [4000, 0, 2700]])]],
      ['at a corner', [cu('1', [[0, 0, 2700], [2000, 0, 2700]]), cu('3/4', [[2000, 0, 2700], [2000, 2000, 2700]])]],
      ['a run of five reducers and corners', [cu('1', [[0, 0, 2700], [1000, 0, 2700]]), cu('3/4', [[1000, 0, 2700], [1000, 1000, 2700]]), cu('1', [[1000, 1000, 2700], [2000, 1000, 2700]]), cu('3/4', [[2000, 1000, 2700], [3000, 1000, 2700]]), cu('1', [[3000, 1000, 2700], [3000, 2000, 2700]])]]]) {
      const { m } = await build(runs);
      const c = clashOf(m);
      ok(c.res.length === 0, label + ': ' + c.n + ' parts, no clash between a reducer and its pipe', c.res.map((x) => nameOf(m, null, x.a) + '×' + nameOf(m, null, x.b) + ' ' + (x.depth * 1000).toFixed(1) + 'mm').join(' '));
    }
  }

  // ============================================================================================ #1988 the clash check leaves connected neighbours out
  console.log('== #1988 clash.js: connected neighbours left out when asked');
  {
    const { m, w } = await build([duct([[0, 0, 3000], [3000, 0, 3000], [3000, 3000, 3000]]), duct([[1500, 3000, 3000], [1500, 0, 3000]])]);
    const pairs = M.connectedPairs(w);
    const keys = [...m.classOf.keys()].filter((k) => MEP.test(m.classOf.get(k)));
    const linked = keys.filter((k) => pairs.has(k));
    ok(linked.length === keys.length, 'connectedPairs: every one of the ' + keys.length + ' parts has its neighbours (IfcRelConnectsPorts)', linked.length + '/' + keys.length);
    const E = K.elementsOf(m.batches, keys);
    // move a straight 10 mm into its neighbour: a real overlap at a port, which `skip` hides and the plain check finds
    const seg = E.find((e) => m.classOf.get(e.key) === 'IfcDuctSegment');
    const nb = [...(pairs.get(seg.key) || [])][0];
    const near = E.find((e) => e.key === nb);
    const fat = { ...seg, box: seg.box.slice(), tris: seg.tris.slice() };
    const cx = (near.box[0] + near.box[3]) / 2 - (seg.box[0] + seg.box[3]) / 2, cy = (near.box[1] + near.box[4]) / 2 - (seg.box[1] + seg.box[4]) / 2, cz = (near.box[2] + near.box[5]) / 2 - (seg.box[2] + seg.box[5]) / 2;
    const L0 = Math.hypot(cx, cy, cz) || 1, dx = 0.01 * cx / L0, dy = 0.01 * cy / L0, dz = 0.01 * cz / L0;
    for (let i = 0; i < fat.tris.length; i += 3) { fat.tris[i] += dx; fat.tris[i + 1] += dy; fat.tris[i + 2] += dz; }
    for (const j of [0, 3]) { fat.box[j] += dx; fat.box[j + 1] += dy; fat.box[j + 2] += dz; }
    const plain = K.clashes([fat], [near], { tolerance: 0.001 }), skipped = K.clashes([fat], [near], { tolerance: 0.001, skip: (a, b) => pairs.get(a)?.has(b) });
    ok(plain.length === 1 && skipped.length === 0, 'a straight pushed 10 mm into the fitting it is connected to: found by the plain check, left out with skip', plain.length + ' / ' + skipped.length);
  }

  // ============================================================================================ #1989 a nearby end is not a tee
  console.log('== #1989 tees only where an end touches the host');
  {
    const trunk = { kind: 'duct', system: 'return', shape: 'rect', w: 600, h: 300, points: [[0, 0, 3000], [6000, 0, 3000]] };
    const below = { kind: 'duct', system: 'return', shape: 'round', w: 200, points: [[2000, 0, 2800], [2000, 0, 1000]] };   // 200 below the trunk's centre: under it
    let L = lay([trunk, below]);
    ok(!L.error && !L.runs.get('g0').parts.some((p) => p.kind === 'tee'), 'an end 200 mm below a 600 × 300 trunk (within half its width, outside its height) is not a tee');
    const beside = { kind: 'duct', system: 'return', shape: 'round', w: 200, points: [[3000, 2000, 3000], [3000, 450, 3000]] };   // 450 off the centre line, 150 past the side
    L = lay([trunk, beside]);
    ok(!L.error && !L.runs.get('g0').parts.some((p) => p.kind === 'tee'), 'an end 150 mm past the trunk\'s side is not a tee');
    const onIt = { kind: 'duct', system: 'return', shape: 'round', w: 200, points: [[3000, 2000, 3000], [3000, 0, 3000]] };
    L = lay([trunk, onIt]);
    ok(!L.error && L.runs.get('g0').parts.filter((p) => p.kind === 'tee').length === 1, 'an end on the trunk\'s line is a tee');
    const inside = { kind: 'duct', system: 'return', shape: 'round', w: 200, points: [[4000, 2000, 3000], [4000, 250, 3000]] };   // inside the trunk's section
    L = lay([trunk, inside]);
    ok(!L.error && L.runs.get('g0').parts.filter((p) => p.kind === 'tee').length === 1, 'an end inside the trunk (250 off its line, within its 300 half width) touches it: a tee');
  }

  // ============================================================================================ #1989 leg too short: which leg, which tees
  console.log('== #1989 "leg too short" names the leg and the tees');
  {
    const trunk = { guid: 'trunk', kind: 'duct', system: 'supply', shape: 'rect', w: 600, h: 300, points: [[0, 0, 3000], [6000, 0, 3000], [6000, 3000, 3000]] };
    const b1 = { guid: 'b1', kind: 'duct', system: 'supply', shape: 'round', w: 300, points: [[3000, 2000, 3000], [3000, 0, 3000]] };
    const b2 = { guid: 'b2', kind: 'duct', system: 'supply', shape: 'round', w: 300, points: [[3200, -2000, 3000], [3200, 0, 3000]] };
    const L = lay([trunk, b1, b2]);
    const d = L.detail || {};
    ok(L.error === 'mep.err.short' && d.run === 'trunk' && d.leg === 0 && d.fits?.length === 2 && d.fits.every((f) => f.kind === 'tee') && d.fits.map((f) => f.other).sort().join() === 'b1,b2',
      'tees 200 mm apart on a 600 × 300 trunk: refused with run "trunk", leg 1, both tees (b1, b2)', JSON.stringify(d));
    ok(d.have >= 0 && d.need > d.have && Array.isArray(d.a) && Array.isArray(d.b) && d.fits.every((f) => Array.isArray(f.at)), 'the detail carries the piece left (' + Math.round(d.have) + ' mm), what the fittings need (' + Math.round(d.need) + ' mm) and where to draw them');
    let e = null;
    try { M.planLayout([trunk, b1, b2].map((r) => ({ ...r }))); } catch (x) { e = x; }
    ok(e && e.key === 'mep.err.short.at' && e.fill && e.fill.leg === 1 && /tee/.test(e.fill.fits) && e.detail?.run === 'trunk', 'planLayout refuses with mep.err.short.at, the leg number and the fittings for the message', e && JSON.stringify(e.fill));
    const corner = { guid: 'c', kind: 'duct', system: 'supply', shape: 'rect', w: 600, h: 300, points: [[0, 0, 3000], [3000, 0, 3000], [3000, 500, 3000], [6000, 500, 3000]] };
    const L2 = lay([corner]);
    ok(L2.error === 'mep.err.short' && L2.detail.leg === 1 && L2.detail.fits.map((f) => f.kind).join() === 'bend,bend', 'two elbows 500 apart on a 600 wide duct: leg 2, both elbows named', JSON.stringify(L2.detail));
  }

  // ============================================================================================ #1992 return air finds its fan; notes in words
  console.log('== #1992 ducts_check on a return system, notes in words; pipes_check curves');
  {
    const E = await import(path.join(APP, 'mep/equipment.js'));
    const C = await import(path.join(APP, 'mep-calc.js'));
    const F = await import(path.join(APP, 'mep/flow.js'));
    const { mepTools } = await import(path.join(APP, 'mep-agents.js'));
    const eng = await quiet(IfcModel.create)(WebIFC, null);
    await quiet((b) => eng.load(b))(new TextEncoder().encode(N.newBuilding({ name: 'RA', levels: N.stackLevels(1, 6000, () => 'Level 1'), fileName: 'r.ifc', now: new Date('2026-11-24T12:00:00Z') })));
    const ed = new IfcEditor(WebIFC, eng);
    const lv = OPS.snapshotModel(ed).levels[0].guid;
    const w = () => new ModelWriter(WebIFC, ed.api, ed.mid);
    const go = (op, label) => ed.modelChange(op, { label });
    go(E.placeEquipment({ storey: lv, kind: 'ahu', values: {}, x: 0, y: 0, z: 0, rot: 0, tag: 'AHU-1', name: 'AHU' }), 'ahu');
    const ahu = E.readEquipment(w()).find((e) => e.kind === 'ahu');
    const P = E.portsAt(ahu).find((p) => p.name === 'return').at;
    const neck = (x, y) => go(E.placeEquipment({ storey: lv, kind: 'grille', values: { system: 'return' }, x, y, z: P[2] - 175, rot: 0, tag: 'RG', name: 'grille' }), 'grille');
    const g1 = [...neck(P[0] - 4000, P[1]).made.keys()][0], g2 = [...neck(P[0] - 2000, P[1] - 1500).made.keys()][0];
    go(M.placeRun({ storey: lv, kind: 'duct', system: 'return', shape: 'rect', w: 400, h: 250, points: [P, [P[0] - 4000, P[1], P[2]]] }), 'trunk');
    go(M.placeRun({ storey: lv, kind: 'duct', system: 'return', shape: 'round', w: 200, points: [[P[0] - 2000, P[1] - 1500, P[2]], [P[0] - 2000, P[1], P[2]]] }), 'branch');
    go(C.setLoad(g1, { airflowLps: 150 }), 'a'); go(C.setLoad(g2, { airflowLps: 100 }), 'b');
    const r = C.calcDucts(w(), { system: 'return' });
    const keys = (r.notes || []).map((n) => n.key);
    ok(r.ok && keys.includes('calc.sourcefound') && !keys.includes('calc.noairflow') && !keys.includes('calc.sourceguess'), 'return air: the source is the air handler\'s return inlet, found by itself; no "no airflow" for its own port', JSON.stringify(r.notes));
    ok(r.ok && r.res.terminals.length === 2 && r.res.terminals.every((t) => t.reached) && !r.res.unreached.length, 'both grilles are terminals and reached; nothing unreached', r.ok && JSON.stringify(r.res.terminals.map((t) => [t.key, t.reached])) + ' unreached ' + r.res.unreached.length);
    const top = r.ok ? Math.max(...r.res.segs.map((s) => s.flow * 1000)) : 0;
    ok(Math.abs(top - 250) < 1e-6, 'the trunk at the air handler carries both grilles\' 250 L/s', String(top));
    const tool = mepTools({ ed: () => ed, apply: async () => null }).find((x) => x.name === 'ducts_check');
    const out = tool.run({ system: 'return' });
    ok(out.notes.length && out.notes.every((n) => typeof n.text === 'string' && !/^calc\./.test(n.text)) && /Started from port/.test(out.notes.map((n) => n.text).join(' ')), 'ducts_check: notes come back as sentences with their key beside them', JSON.stringify(out.notes));
    // no airflow typed: a sentence, not calc.noairflow {"name":…}
    ed.undo();
    const out2 = tool.run({ system: 'return' });
    const na = out2.notes.find((n) => n.key === 'calc.noairflow');
    ok(na && /has no airflow/.test(na.text) && !/\{/.test(na.text), 'a grille with no airflow reads "' + (na?.text || '') + '"');
    // pipes: Hunter's published curve 1 (NBS BMS65 Table 9) and typed tables
    const g = (fu, c) => F.demandFor(fu, c).q / F.GPM;
    ok(Math.abs(g(1325, F.HUNTER_1940_VALVES) - 247) < 1 && Math.abs(g(160, F.HUNTER_1940_VALVES) - 82) < 1e-9 && Math.abs(g(3000, F.HUNTER_1940_VALVES) - 435) < 1e-9,
      'Hunter 1940 curve 1: 1,325 fixture units → ' + g(1325, F.HUNTER_1940_VALVES).toFixed(1) + ' gpm (BMS65\'s own worked example: 247), 160 → 82, 3,000 → 435 (Table 9)');
    ok(!F.HUNTER_1940_VALVES.example && F.CURVES['hunter-1940-valves'] === F.HUNTER_1940_VALVES && F.cleanCurve(F.HUNTER_1940_VALVES), 'it is a real table (not marked example), offered by key, and passes the curve checks (rising units, never-falling flow)');
    const typed = F.parseCurveText('Fixture units, gpm\n1, 3\n10\t14.6\n100; 43.5\n', 'gpm', 'mine');
    ok(typed.points?.length === 3 && typed.label === 'mine' && F.parseCurveText('1, 3\n10 x 4').error === 'calc.curve.line' && F.parseCurveText('1, 3').error === 'calc.curve.few' && F.parseCurveText('1, 5\n2, 4').error === 'calc.curve.order',
      'a typed table: header and separators read; a bad line, one point or falling flow refused with a reason');
    // --write: the lab browser check's model (tools/bimcraft-test/browser-mepfit.mjs): this return network with airflow typed again, a
    // 559 × 152 duct that starts by rising, copper 1" × 3/4" reducers at a corner and straight on, and a 600 × 300 trunk with one tee
    if (args.includes('--write')) {
      go(C.setLoad(g2, { airflowLps: 100 }), 'b');
      go(M.placeRun({ storey: lv, kind: 'duct', system: 'supply', shape: 'rect', w: 559, h: 152, points: [[0, 6000, 1000], [0, 6000, 3000], [3000, 6000, 3000], [3000, 6000, 4500], [3000, 8000, 4500]] }), 'riser');
      go(M.placeRun({ storey: lv, ...cu('1', [[6000, 6000, 2700], [8000, 6000, 2700]]) }), 'cu1');
      go(M.placeRun({ storey: lv, ...cu('3/4', [[8000, 6000, 2700], [8000, 8000, 2700]]) }), 'cu2');
      go(M.placeRun({ storey: lv, ...cu('1', [[6000, 9000, 2700], [8000, 9000, 2700]]) }), 'cu3');
      go(M.placeRun({ storey: lv, ...cu('3/4', [[8000, 9000, 2700], [10000, 9000, 2700]]) }), 'cu4');
      go(M.placeRun({ storey: lv, kind: 'duct', system: 'supply', shape: 'rect', w: 600, h: 300, points: [[0, 12000, 3000], [6000, 12000, 3000]] }), 'trunk');
      go(M.placeRun({ storey: lv, kind: 'duct', system: 'supply', shape: 'round', w: 300, points: [[3000, 14000, 3000], [3000, 12000, 3000]] }), 'b1');
      go(M.placeRun({ storey: lv, kind: 'duct', system: 'supply', shape: 'round', w: 200, points: [[4500, 12000, 2700], [4500, 14000, 2700]] }), 'near');   // starts 300 under the trunk: not a tee
      const dir = path.join(ROOT, 'tmp/mepfit');
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, 'mepfit.ifc'), ed.save());
      ok(fs.statSync(path.join(dir, 'mepfit.ifc')).size > 10000, 'wrote tmp/mepfit/mepfit.ifc for the lab browser check');
    }
  }

  console.log('\n' + good + ' passed, ' + bad + ' failed');
  return bad ? 1 : 0;
}
