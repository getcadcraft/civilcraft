/* SPDX-License-Identifier: Apache-2.0 */
/**
 * `node bin/test-bimcraft.mjs --slopefollow` (0.15 MW.618): a changed slope or end height takes the joined runs along (mep/slope-follow.js, setRunSlope in mep-model.js),
 * lengths along the slope, the IFC axis of a sloped duct and tray. DOM-free: known answers on plain runs, then a model made here.
 */
import path from 'node:path';

export async function slopeFollowMode({ APP, ROOT, WebIFC, IfcModel, quiet }) {
  let bad = 0, good = 0;
  const ok = (c, m, d = '') => { if (c) good++; else bad++; console.log((c ? '  ok   ' : '  FAIL ') + m + (!c && d !== '' ? ' ' + JSON.stringify(d) : '')); };
  const near = (a, b, e = 0.5) => Math.abs(a - b) <= e;
  const imp = (f) => import(path.join(APP, f));
  const SF = await imp('mep/slope-follow.js'), SL = await imp('mep/slope.js');
  console.log('== Plain runs');
  const mk = (guid, pts, slope = 0, ends = [null, null]) => ({ guid, kind: 'pipe', points: pts, slope, ends });
  // A: 10 m along x at 3000; B joined at A's last end, going on 5 m with its own 1% fall; C a branch ending on A's middle; D beyond B
  const A = mk('A', [[0, 0, 3000], [10000, 0, 3000]], 0), B = mk('B', [[10000, 0, 3000], [15000, 0, 3000]], 0.01);
  const Bd = SF.drawn(B);
  B.points = [[10000, 0, 3000], [15000, 0, 3000]];
  const C = mk('C', [[5000, 4000, 3000], [5000, 0, 3000]], 0);
  const D = mk('D', [[15000, 0, 3000 - 50], [20000, 0, 3000 - 50]], 0);
  let r = SF.planSlope([A, B, C, D], 'A', { slope: 0.01, from: 'first' });
  ok(r.ok && near(r.runs.get('A').slope, 0.01, 1e-9) && r.runs.get('A').points[0][2] === 3000, 'A falls 1 %, its first corner keeps its height', r.ok && r.runs.get('A').points);
  ok(r.ok && r.runs.has('B') && near(r.runs.get('B').dz, -100) && r.runs.get('B').slope === 0.01, 'B, joined at A\'s last end, moves down 100 mm as a whole and keeps its 1 % slope', r.ok && r.runs.get('B'));
  ok(r.ok && r.runs.has('C') && near(r.runs.get('C').dz, -50), 'C ends on the middle of A: it follows A\'s new height there (50 mm lower)', r.ok && r.runs.get('C') && r.runs.get('C').dz);
  ok(r.ok && r.runs.has('D') && near(r.runs.get('D').dz, -100), 'D, joined at B\'s far end (drawn height 2950), goes down 100 mm too: the chain follows', r.ok && [...r.runs.keys()]);
  console.log('== End heights');
  r = SF.planSlope([A, B, C], 'A', { first: 3000, last: 2900 });
  ok(r.ok && near(r.runs.get('A').slope, 0.01, 1e-9) && r.runs.has('B') && near(r.runs.get('B').dz, -100), 'end heights 3000 and 2900 make the same 1 % fall and carry B', r.ok && r.runs.get('A').slope);
  r = SF.planSlope([A], 'A', { first: 2900, last: 3000 });
  ok(!r.ok && r.key === 'mep.err.endheights', 'a run that would rise is refused', r);
  r = SF.planSlope([A], 'A', { slope: 0.5 });
  ok(!r.ok && r.key === 'mep.err.slope', 'a fall of 50 % is refused', r);
  console.log('== A fixed end');
  const F = mk('F', [[0, 0, 3000], [10000, 0, 3000]], 0, [{ eq: 'EQ1', port: 'out' }, null]);
  r = SF.planSlope([F], 'F', { slope: 0.01, from: 'last' });
  ok(!r.ok && r.key === 'mep.err.slope.port' && r.fill.port === 'out' && r.fill.eq === 'EQ1', 'the first end is fixed to a port and would have to move: refused with the port', r);
  r = SF.planSlope([F], 'F', { slope: 0.01, from: 'first' });
  ok(r.ok, 'the fixed end keeps its height when the fall starts there');
  const G1 = mk('G1', [[10000, 0, 3000], [15000, 0, 3000]], 0, [null, { eq: 'EQ2', port: 'in' }]);
  r = SF.planSlope([A, G1], 'A', { slope: 0.01 });
  ok(!r.ok && r.key === 'mep.err.slope.port' && r.fill.guid === 'G1', 'a joined run whose far end is fixed to a port cannot move: the whole change is refused', r);
  console.log('== Lengths and the IFC axis, on a model');
  const OPS = await imp('model-ops.js'), M = await imp('mep-model.js'), N = await imp('new-model.js'), { IfcEditor } = await imp('ifc-edit.js'), { ModelWriter } = await imp('model-write.js');
  const eng = await quiet(IfcModel.create)(WebIFC, null);
  await quiet((b) => eng.load(b))(new TextEncoder().encode(N.newBuilding({ name: 'Slope', levels: N.stackLevels(1, 3000, () => 'Level 1'), fileName: 's.ifc', now: new Date('2026-12-12T12:00:00Z') })));
  const ed = new IfcEditor(WebIFC, eng), W = () => new ModelWriter(WebIFC, ed.api, ed.mid);
  const st = OPS.snapshotModel(ed).levels[0].guid;
  ed.modelChange(M.placeRun({ storey: st, kind: 'duct', system: 'supply', shape: 'rect', w: 300, h: 200, points: [[0, 0, 3000], [10000, 0, 3000]] }), { label: 'run' });
  ed.modelChange(M.placeRun({ storey: st, kind: 'duct', system: 'supply', shape: 'rect', w: 300, h: 200, points: [[10000, 0, 3000], [15000, 0, 3000]] }), { label: 'run' });
  ed.modelChange(M.placeRun({ storey: st, kind: 'duct', system: 'tray', shape: 'rect', w: 300, h: 100, points: [[0, 5000, 3000], [10000, 5000, 3000]] }), { label: 'run' });
  const runs = () => M.readRuns(W());
  const [d1, d2] = runs().filter((x) => x.system === 'supply'), t1 = runs().find((x) => x.system === 'tray');
  const n0 = ed.changes.length;
  ed.modelChange(M.setRunSlope(d1.guid, { slope: 0.02, from: 'first' }), { label: 'Slope' });
  ok(ed.changes.length === n0 + 1, 'one undo step');
  const e1 = runs().find((x) => x.guid === d1.guid), e2 = runs().find((x) => x.guid === d2.guid);
  const V1 = M.runVertices(e1), V2 = M.runVertices(e2);
  ok(near(V1[V1.length - 1][2], 3000 - 200) && near(V2[0][2], 3000 - 200), 'the duct falls 200 mm; the duct joined at its end starts at the new height', [V1.map((q) => q[2]), V2.map((q) => q[2])]);
  ok(near(e2.slope, 0, 1e-12) && near(V2[V2.length - 1][2], 2800), 'the joined duct moved as a whole, its own (no) slope kept');
  const len = M.runLength(e1);
  ok(near(len, Math.hypot(10000, 200), 0.5), 'the run measures along its slope (10 m run, 200 mm fall: ' + Math.round(len) + ' mm)', len);
  const w = W(), L = [];
  for (const id of (await imp('ifc-util.js')).ids(w.api, w.mid, 'IFCDUCTSEGMENT')) { const q = w.api.GetLine(w.mid, id, false); L.push(q); }
  const axes = [];
  for (const q of L) {
    const sh = w.api.GetLine(w.mid, q.Representation.value, false);
    for (const h of sh.Representations) { const rep = w.api.GetLine(w.mid, h.value, false); if (String(rep.RepresentationIdentifier?.value) === 'Axis') { const pl = w.api.GetLine(w.mid, rep.Items[0].value, false); axes.push(pl.Points.map((p) => w.api.GetLine(w.mid, p.value, false).Coordinates.map((c) => c.value))); } }
  }
  const dz = axes.map((a) => Math.abs(a[a.length - 1][2] - a[0][2]));
  ok(axes.length >= 2 && dz.some((z) => near(z, 200, 1)), 'the IFC axis of a sloped duct runs along its slope (200 mm over the run)', dz);
  ed.modelChange(M.setRunSlope(t1.guid, { slope: 0.01 }), { label: 'Slope' });
  const t2 = runs().find((x) => x.guid === t1.guid), TV = M.runVertices(t2);
  ok(near(TV[TV.length - 1][2], 2900), 'a cable tray falls too', TV.map((q) => q[2]));
  const qL = [];
  for (const id of (await imp('ifc-util.js')).ids(w.api, w.mid, 'IFCCABLECARRIERSEGMENT')) qL.push(id);
  ok(qL.length >= 1, 'the tray is an IfcCableCarrierSegment');
  {   // acceptance 8: save as IFC, reopen: the duct and the tray keep their fall
    const bytes = ed.save(), eng2 = await quiet(IfcModel.create)(WebIFC, null);
    await quiet((b) => eng2.load(b))(bytes);
    const ed2 = new IfcEditor(WebIFC, eng2), R2 = M.readRuns(new ModelWriter(WebIFC, ed2.api, ed2.mid));
    const rd = R2.find((x) => x.guid === d1.guid), rt = R2.find((x) => x.guid === t1.guid);
    ok(rd && near(rd.slope, 0.02, 1e-9) && rt && near(rt.slope, 0.01, 1e-9), 'saved as IFC and reopened: the sloped duct (2 %) and tray (1 %) keep their fall', [rd?.slope, rt?.slope]);
  }
  ed.undo(); ed.undo();
  ok(near(M.runVertices(runs().find((x) => x.guid === d1.guid)).at(-1)[2], 3000), 'Undo puts the duct back');
  console.log('== The assistant tools');
  const { createDispatcher } = await imp('host.js'), { mepTools } = await imp('mep-agents.js');
  const dsp = createDispatcher({ server: { name: 'bimcraft', title: 'BimCraft', version: 'test' }, allowed: () => ['read', 'edit'] });
  for (const def of mepTools({ ed: () => ed, apply: async (label, op) => ed.modelChange(op, { label: 'Assistant: ' + label }) })) dsp.tool(def);
  const call = async (name, a = {}) => { const r = await dsp.call(name, a); return { err: !!r.isError, text: r.content?.[0]?.text || '', data: r.structuredContent }; };
  const m0 = ed.changes.length;
  let c = await call('runs_slope_set', { run: d1.guid, slopePercent: 1 });
  ok(!c.err && near(c.data.slopePercent, 1, 0.001) && near(c.data.firstHeightMm, 3000, 0.5) && near(c.data.lastHeightMm, 2900, 0.5) && c.data.movedRuns.includes(d2.guid), 'runs_slope_set: 1 % from the first end, the joined duct moves with it', c);
  ok(ed.changes.length === m0 + 1, 'one undo step for the tool call');
  c = await call('runs_slope_set', { run: d1.guid, firstHeightMm: 3000, lastHeightMm: 2950 });
  ok(!c.err && near(c.data.slopePercent, 0.5, 0.001) && near(c.data.lastHeightMm, 2950, 0.5), 'runs_slope_set by the two end heights', c);
  c = await call('runs_slope_set', { run: d1.guid, firstHeightMm: 2900, lastHeightMm: 3000 });
  ok(c.err && /cannot be higher/.test(c.text), 'a run that would rise is refused in words', c.text);
  c = await call('runs_slope_set', { run: d1.guid });
  ok(c.err && /one of them/.test(c.text), 'nothing to set is refused');
  c = await call('runs_slope_set', { run: 'nope', slopePercent: 1 });
  ok(c.err && /No run with GlobalId/.test(c.text), 'an unknown run is refused');
  c = await call('drains_reslope', {});
  ok(c.err || c.data, 'drains_reslope answers (a refusal or a count) without throwing', c.text);
  let key = null;
  try { M.setRunSlope(d1.guid, { slope: 0.5 })(ed); } catch (e) { key = e.key; }
  ok(key === 'mep.err.slope', 'a fall of 50 % is refused in the model too', key);
  console.log('== A fixed end, in the model');
  const EQ = await imp('mep/equipment.js');
  ed.modelChange(EQ.placeEquipment({ storey: st, kind: 'diffuser', values: { face: 600, neck: 160 }, x: 2000, y: 9000, z: 2700, tag: 'D-9' }), { label: 'x' });
  const dif = EQ.readEquipment(W()).find((e) => e.kind === 'diffuser'), neck = EQ.portsAt(dif).find((p) => p.name === 'neck');
  ed.modelChange(M.placeRun({ storey: st, kind: 'duct', system: 'supply', shape: 'round', w: 160, h: 160, flow: 40, points: [neck.at.slice(), [neck.at[0], neck.at[1], 3300], [5000, neck.at[1], 3300]], ends: [{ eq: dif.guid, port: 'neck' }, null] }), { label: 'Duct run' });
  const fx = runs().find((x) => x.ends[0]?.eq === dif.guid);
  const nB = ed.changes.length;
  let e3 = null;
  try { M.setRunSlope(fx.guid, { slope: 0.01, from: 'last' })(ed); } catch (e) { e3 = e; }
  ok(e3 && e3.key === 'mep.err.slope.port' && e3.fill.tag === 'D-9' && e3.fill.port === 'neck', 'a run fixed to a diffuser: a slope that would move the diffuser\'s end is refused, naming D-9 and its port', e3 && [e3.key, e3.fill]);
  ok(ed.changes.length === nB, 'nothing was written');
  const dsp2 = await call('runs_slope_set', { run: fx.guid, slopePercent: 1, from: 'last' });
  ok(dsp2.err && /D-9/.test(dsp2.text) && /neck/.test(dsp2.text), 'the assistant tool says the same, with the tag and the port', dsp2.text);
  let okFirst = null;
  try { ed.modelChange(M.setRunSlope(fx.guid, { slope: 0.01, from: 'first' }), { label: 'Slope' }); okFirst = true; } catch (e) { okFirst = e.key; }
  ok(okFirst === true, 'with the fall starting at the fixed end it works', okFirst);
  console.log(`\n${good} passed, ${bad} failed`);
  return bad ? 1 : 0;
}
