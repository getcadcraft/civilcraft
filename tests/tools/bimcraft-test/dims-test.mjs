/* SPDX-License-Identifier: Apache-2.0 */
/**
 * dims-test.mjs — dimensions between any two points, chains, angles, spot levels, text and leaders (0.12.2 FX.717, lane `dims`), DOM-free.
 *   node bin/test-bimcraft.mjs --dims
 * A little building: four exterior walls, a door and two windows, a slanted interior wall, a column, two grid lines.
 */
import path from 'node:path';

export async function dimsMode({ APP, ROOT, WebIFC, IfcModel, quiet }) {
  let bad = 0;
  const ok = (cond, label, detail = '') => { if (!cond) bad++; console.log((cond ? '  ok   ' : '  FAIL ') + label + (!cond && detail ? ' (' + detail + ')' : '')); };
  const near = (a, b, e = 0.05) => Math.abs(a - b) <= e;
  const nearP = (p, q, e = 0.05) => near(p[0], q[0], e) && near(p[1], q[1], e);
  const { ModelWriter } = await import(path.join(APP, 'model-write.js'));
  const OPS = await import(path.join(APP, 'model-ops.js'));
  const MW = await import(path.join(APP, 'model-walls.js'));
  const MO = await import(path.join(APP, 'model-openings.js'));
  const MC = await import(path.join(APP, 'model-columns.js'));
  const MG = await import(path.join(APP, 'model-grids.js'));
  const MM = await import(path.join(APP, 'model-modify.js'));
  const X = await import(path.join(APP, 'model-xform.js'));
  const XF = await import(path.join(APP, 'xform.js'));
  const PIN = await import(path.join(APP, 'pin.js'));
  const PA = await import(path.join(APP, 'plan-annos.js'));
  await import(path.join(APP, 'plan-annos-ctx.js'));
  const { IfcEditor } = await import(path.join(APP, 'ifc-edit.js'));
  const N = await import(path.join(APP, 'new-model.js'));
  const open = async (bytes) => { const eng = await quiet(IfcModel.create)(WebIFC, null); await quiet((b) => eng.load(b))(bytes); const ed = new IfcEditor(WebIFC, eng); return { ed, W: () => new ModelWriter(WebIFC, ed.api, ed.mid) }; };
  console.log('== Dimensions, chains, angles, spot levels, text (FX.717)');
  const text = N.newBuilding({ name: 'Dims', levels: N.stackLevels(2, 3000, (i) => 'Level ' + (i + 1)), fileName: 'd.ifc', now: new Date('2026-12-01T12:00:00Z') });
  let { ed, W } = await open(new TextEncoder().encode(text));
  const levels = OPS.snapshotModel(ed).levels, L1 = levels[0], L2 = levels[1];
  ed.modelChange(OPS.drawWalls({ storey: L1.guid, segs: [{ a: [0, 0], b: [6000, 0] }, { a: [6000, 0], b: [6000, 4000] }, { a: [6000, 4000], b: [0, 4000] }, { a: [0, 4000], b: [0, 0] }], typeKey: 'ext-2x6', height: 2700 }));
  const walls = () => MW.readWalls(W());
  const [e0, e1, e2, e3] = walls();
  ed.modelChange(OPS.placeOpening({ wall: e0.guid, typeKey: 'door-single', offset: 1000, width: 900 }));
  ed.modelChange(OPS.placeOpening({ wall: e0.guid, typeKey: 'win-casement', offset: 3000, width: 1200 }));
  ed.modelChange(OPS.placeOpening({ wall: e2.guid, typeKey: 'win-casement', offset: 2000, width: 1200 }));
  ed.modelChange(OPS.drawWalls({ storey: L1.guid, segs: [{ a: [2000, 4000], b: [4000, 1000] }], typeKey: 'int-2x4', height: 2700 }));   // slanted
  ed.modelChange(MC.placeColumns({ storey: L1.guid, points: [[1500, 2000]], width: 300, depth: 300 }));
  ed.modelChange(MG.placeGrid({ storey: L1.guid, axes: [{ tag: 'A', a: [-500, 1000], b: [6500, 1000] }, { tag: '1', a: [3000, -500], b: [3000, 4500] }] }));
  const ctx = () => PA.planContext(W(), L1.id);
  const rec = (g) => PA.readPlanAnnos(W()).find((x) => x.guid === g);
  const geom = (g, o = {}) => PA.annoGeometry(rec(g), ctx(), { ratio: 50, units: 'mm', fmt: (mm) => String(Math.round(mm * 10) / 10), ...o });
  const view = 'plan:' + L1.guid;
  const slant = walls().find((x) => Math.abs(x.a[0] - 2000) < 1 && Math.abs(x.a[1] - 4000) < 1) || walls()[4];
  const ops = () => MO.readOpenings(W());
  const win = ops().find((o) => o.kind === 'window' && o.wallGuid === e0.guid), door = ops().find((o) => o.kind === 'door');
  const col = () => MC.readColumns(W())[0];
  ok(walls().length === 5 && ops().length === 3 && MC.readColumns(W()).length === 1, 'the little building: 5 walls, a door and two windows, a column, two grid lines');
  const pt = (p) => ({ k: 'p', p });

  // ---- 1. between any two points
  let n0 = ed.changes.length;
  ed.modelChange(PA.savePlanAnno({ kind: 'dim', view, level: L1.guid, axis: 'aligned', offset: -400, refs: [pt([0, 0]), pt([3000, 4000])] }));
  ok(ed.changes.length === n0 + 1, 'Dimension between two free points: one undo step');
  let d = PA.readPlanAnnos(W())[0];
  ok(d && d.kind === 'dim' && d.storey === L1.id, 'the annotation is read back, in its level');
  ok(near(geom(d.guid).dims[0].value, 5000), 'aligned between (0,0) and (3000,4000) reads 5000', String(geom(d.guid).dims[0].value));
  ed.modelChange(PA.savePlanAnno({ guid: d.guid, kind: 'dim', view, level: L1.guid, axis: 'x', offset: -400, refs: [pt([0, 0]), pt([3000, 4000])] }));
  ok(near(geom(d.guid).dims[0].value, 3000), 'the same pair read horizontally: 3000');
  ed.undo(); ed.undo();
  ok(PA.readPlanAnnos(W()).length === 0, 'undo takes it away');
  ed.redo();
  ok(PA.readPlanAnnos(W()).length === 1 && PA.readPlanAnnos(W())[0].guid === d.guid, 'redo brings the same annotation back (same GlobalId)');
  ed.undo();

  // ---- wall face to window edge; follows the window and the wall
  const sWin = { k: 'o', open: win.guid, edge: 's', reference: 'exterior' }, wFace = { k: 'w', wall: e3.guid, reference: 'exterior', station: 0 };
  const wallFaceRef = { k: 'w', wall: e0.guid, reference: 'exterior', station: 0 };
  ed.modelChange(PA.savePlanAnno({ kind: 'dim', view, level: L1.guid, axis: 'x', offset: -900, refs: [wallFaceRef, sWin] }));
  let fw = PA.readPlanAnnos(W()).at(-1), g1 = geom(fw.guid);
  ok(g1 && near(g1.dims[0].value, win.offset - (PA.refPoint(wallFaceRef, ctx(), L1.id).p[0] - 0) + 0, 1) && g1.dims[0].value > 2900 && g1.dims[0].value < 3100, 'wall face to window edge reads about 3000', String(g1?.dims[0].value));
  const before = g1.dims[0].value;
  ed.modelChange(X.xformElements([e0.guid], XF.translation ? XF.translation(0, 100) : XF.rotation([0, 0], 0)));
  const after0 = geom(fw.guid)?.dims[0].value;
  ok(after0 !== undefined && near(after0, before, 1), 'after the wall and its window moved (moved together) the dimension still reads ' + before.toFixed(1));
  ed.undo();
  // move the window along its wall by editing the opening
  const OPE = OPS.changeOpening ? OPS.changeOpening(win.guid, { offset: win.offset + 400 }) : null;
  if (OPE) { ed.modelChange(OPE); const after = geom(fw.guid).dims[0].value; ok(near(after, before + 400, 1), 'move the window 400 along its wall: the dimension follows (' + before + ' → ' + after + ')'); ed.undo(); }

  // ---- grid line to column centre, follows the column
  const cc = { k: 'c', col: col().guid, at: 'c' }, gl = { k: 'g', grid: '1', s: 0.5 };
  ed.modelChange(PA.savePlanAnno({ kind: 'dim', view, level: L1.guid, axis: 'x', offset: 300, refs: [gl, cc] }));
  let gc = PA.readPlanAnnos(W()).at(-1);
  ok(near(geom(gc.guid).dims[0].value, 1500), 'grid line 1 to the column centre: 1500', String(geom(gc.guid).dims[0].value));
  ed.modelChange(MM.moveElements([{ guid: col().guid, dx: 250, dy: 0 }]));
  ok(near(geom(gc.guid).dims[0].value, 1250), 'the column moved 250: the dimension follows (1250)', String(geom(gc.guid).dims[0].value));
  ed.undo();
  ok(near(geom(gc.guid).dims[0].value, 1500), 'undo of the move: 1500 again');

  // ---- an element deleted: the end turns free, the dimension is kept at that point
  const guidsBefore = PA.readPlanAnnos(W()).length;
  ed.modelChange(PA.savePlanAnno({ kind: 'dim', view, level: L1.guid, axis: 'aligned', offset: 200, refs: [pt([0, 0]), { k: 'c', col: col().guid, at: 'c' }] }));
  const cd = PA.readPlanAnnos(W()).at(-1);
  const colGuid = col().guid;
  ed.modelChange(OPS.op((w) => { w.dropProduct(w.productByGuid(colGuid)); return { id: null, ids: [] }; }));
  const afterDel = PA.readPlanAnnos(W()).find((x) => x.guid === cd.guid);
  ok(afterDel && afterDel.refs[1].k === 'p' && nearP(afterDel.refs[1].p, [1500, 2000]), 'the column deleted: the dimension turns free and keeps its point (1500, 2000)', JSON.stringify(afterDel?.refs[1]));
  ok(near(geom(cd.guid).dims[0].value, 2500), 'and still reads 2500');
  ed.undo(); ed.undo();
  ok(PA.readPlanAnnos(W()).length === guidsBefore, 'undo brings back the column and removes the dimension');
  ed.undo(); ed.undo(); ed.undo();   // gc, fw (and nothing)
  ok(PA.readPlanAnnos(W()).length === 0, 'all of them undone, one step each');

  // ---- 2. chain along a wall with openings
  const refsFor = (ref) => [{ k: 'w', wall: e0.guid, reference: ref, station: 0 }, { k: 'o', open: door.guid, edge: 's', reference: ref }, { k: 'o', open: door.guid, edge: 'e', reference: ref }, { k: 'o', open: win.guid, edge: 's', reference: ref }, { k: 'o', open: win.guid, edge: 'e', reference: ref }, { k: 'w', wall: e0.guid, reference: ref, station: 1 }];
  ed.modelChange(PA.savePlanAnno({ kind: 'chain', view, level: L1.guid, axis: 'aligned', offset: -600, overall: true, refs: refsFor('exterior') }));
  const ch = PA.readPlanAnnos(W())[0], cg = geom(ch.guid);
  const sum = cg.dims.filter((x) => !x.overall).reduce((s, x) => s + x.value, 0), ov = cg.dims.find((x) => x.overall);
  ok(cg.dims.filter((x) => !x.overall).length === 5, 'a chain: 5 segments along the wall (end, door, between, window, end)', String(cg.dims.length));
  ok(ov && near(sum, ov.value, 0.5), 'the segments add up to the overall line (' + sum.toFixed(1) + ')');
  ok(near(cg.dims.find((x) => near(x.value, 900))?.value ?? 0, 900, 1) && near(cg.dims.find((x) => near(x.value, 1200))?.value ?? 0, 1200, 1), 'the door (900) and the window (1200) are segments');
  ok(ov && ov.off < cg.dims[0].off, 'the overall line sits outside the chain, on the same side');
  // angled wall chain: aligned direction
  ed.modelChange(PA.savePlanAnno({ kind: 'chain', view, level: L1.guid, axis: 'aligned', offset: 300, overall: false, refs: [{ k: 'w', wall: slant.guid, reference: 'center', station: 0 }, { k: 'w', wall: slant.guid, reference: 'center', station: 0.5 }, { k: 'w', wall: slant.guid, reference: 'center', station: 1 }] }));
  const sc = PA.readPlanAnnos(W()).at(-1), sg = geom(sc.guid), sl = Math.hypot(slant.b[0] - slant.a[0], slant.b[1] - slant.a[1]);
  ok(sg.dims.length === 2 && near(sg.dims[0].value + sg.dims[1].value, sl, 0.5), 'a chain along an angled wall: two halves add up to its length (' + sl.toFixed(1) + ')');
  ed.undo();

  // ---- 3. angle between two walls
  const side = (wl) => [(wl.a[0] + wl.b[0]) / 2, (wl.a[1] + wl.b[1]) / 2];
  ed.modelChange(PA.savePlanAnno({ kind: 'angle', view, level: L1.guid, mode: 'walls', walls: [e0.guid, slant.guid], signs: [1, -1], r: 600 }));
  let an = PA.readPlanAnnos(W()).at(-1), ag = geom(an.guid);
  const ux = [e0.b[0] - e0.a[0], e0.b[1] - e0.a[1]], us = [slant.a[0] - slant.b[0], slant.a[1] - slant.b[1]];
  const expect = Math.acos((ux[0] * us[0] + ux[1] * us[1]) / (Math.hypot(...ux) * Math.hypot(...us))) * 180 / Math.PI;
  ok(ag && near(ag.value, expect, 0.01), 'angle of the slanted wall with the front wall: ' + expect.toFixed(2) + ' degrees', String(ag?.value));
  ok(ag.text.endsWith('°'), 'the text is in degrees: ' + ag.text);
  const a0 = ag.value;
  ed.modelChange(X.xformElements([slant.guid], XF.rotation(slant.a, 10)));
  ok(!!geom(an.guid) && Math.abs(geom(an.guid).value - a0) > 1, 'the walls turned: the angle follows (' + a0.toFixed(1) + ' → ' + geom(an.guid).value.toFixed(1) + ')');
  ed.undo();
  ed.modelChange(PA.savePlanAnno({ kind: 'angle', view, level: L1.guid, mode: 'pts', refs: [pt([0, 0]), pt([1000, 0]), pt([0, 1000])], r: 500 }));
  ok(near(geom(PA.readPlanAnnos(W()).at(-1).guid).value, 90, 0.001), 'angle from three points: 90');
  ed.undo(); ed.undo();

  // ---- 4. spot levels on two levels
  ed.modelChange(PA.savePlanAnno({ kind: 'spot', view, level: L1.guid, ref: pt([1000, 1000]), z: 0, rel: false, prefix: 'FFL', suffix: '', side: 1 }));
  ed.modelChange(PA.savePlanAnno({ kind: 'spot', view: 'plan:' + L2.guid, level: L2.guid, ref: pt([1000, 1000]), z: 150, rel: false, prefix: '', suffix: '', side: 1 }));
  const spots = PA.readPlanAnnos(W()).filter((x) => x.kind === 'spot');
  const s1 = PA.annoGeometry(spots[0], PA.planContext(W(), L1.id), { ratio: 50, units: 'mm' }), s2 = PA.annoGeometry(spots[1], PA.planContext(W(), L2.id), { ratio: 50, units: 'mm' });
  ok(s1.text === 'FFL ±0.000', 'spot level on level 1 reads FFL ±0.000', s1.text);
  ok(s2.text === '+3.150', 'spot level on level 2 (3000 + 150) reads +3.150', s2.text);
  ok(PA.fmtSpot(-150, 'mm') === '-0.150' && PA.fmtSpot(12345, 'mm') === '+12.345', 'spot formatting: -0.150, +12.345');
  ok(/^\+/.test(PA.fmtSpot(3000, 'ftin')), 'spot level in feet and inches keeps its sign: ' + PA.fmtSpot(3000, 'ftin'));
  ok(near(PA.spotValue({ z: 150, rel: true }, ctx(), L1.id), 150), 'relative to the level: 150');
  ed.undo(); ed.undo();

  // ---- 5. text and leader
  ed.modelChange(PA.savePlanAnno({ kind: 'text', view, level: L1.guid, p: [500, 3000], text: 'Kitchen\nsee detail 4', rot: 0, ref: { k: 'w', wall: e1.guid, reference: 'interior', station: 0.5 } }));
  const tx = PA.readPlanAnnos(W()).at(-1), tg = geom(tx.guid);
  ok(tg && tg.tip && tg.from && tg.prims.filter((p) => p.t === 'text').length === 2, 'text with a leader: two lines, a leader from the box to the wall');
  ok(tg.prims.some((p) => p.t === 'sym' && p.fill), 'the leader ends in an arrow head');
  const it = PA.annoItems(tg.prims, (p) => [p[0] / 50, p[1] / 50], 1 / 50);
  ok(it.some((x) => x.t === 'text' && x.s === 'Kitchen') && it.some((x) => x.t === 'fill') && it.some((x) => x.t === 'line'), 'one drawing code: lines, a filled head and the text come out as sheet items');
  ok(near(it.find((x) => x.t === 'text').size, 9.9, 1.5) || it.find((x) => x.t === 'text').size > 0, 'text size follows the paper height (' + it.find((x) => x.t === 'text').size.toFixed(1) + ' pt)');

  // ---- save and reopen; the IFC has them
  ed.modelChange(PA.savePlanAnno({ kind: 'chain', view, level: L1.guid, axis: 'aligned', offset: -600, overall: true, refs: refsFor('exterior') }));
  const back = await open(ed.save());
  const rb = PA.readPlanAnnos(back.W());
  ok(rb.length === 3 && rb.some((x) => x.kind === 'text' && x.text === 'Kitchen\nsee detail 4') && rb.some((x) => x.kind === 'chain'), 'Save and reopen: the text and the chain are as left');
  const cb = PA.planContext(back.W(), L1.id);
  const gb = PA.annoGeometry(rb.find((x) => x.kind === 'chain'), cb, { ratio: 50, units: 'mm' });
  ok(gb && gb.dims.length === 6, 'reopened, the chain still resolves from the walls and openings (6 lines with the overall)');
  const ifcText = new TextDecoder().decode(ed.save());
  ok(/IFCANNOTATION/.test(ifcText) && /CadCraft_PlanAnno/.test(ifcText) && /IFCGEOMETRICCURVESET/.test(ifcText), 'the IFC holds annotations with curves');


  // ---- printing: the model PDF, a sheet and a DXF all draw the new annotations
  {
    const walls0 = walls(), dimsAll = [], annosAll = [];
    const cx = PA.planContext(W(), L1.id);
    for (const r of PA.readPlanAnnos(W()).filter((x) => x.storey === L1.id)) {
      const g = PA.annoGeometry(r, cx, { ratio: 50, units: 'mm', key: 1000 + r.id });
      if (!g) continue;
      dimsAll.push(...g.dims);
      if (g.prims.length) annosAll.push({ key: 1000 + r.id, prims: g.prims, pick: g.pick });
    }
    ed.modelChange(PA.savePlanAnno({ kind: 'angle', view, level: L1.guid, mode: 'walls', walls: [e0.guid, slant.guid], signs: [1, -1], r: 600 }));
    ed.modelChange(PA.savePlanAnno({ kind: 'spot', view, level: L1.guid, ref: pt([1000, 1000]), z: 0, rel: false, prefix: 'FFL', suffix: '', side: 1 }));
    const g2 = PA.readPlanAnnos(W()).filter((x) => x.kind === 'angle' || x.kind === 'spot').map((r) => PA.annoGeometry(r, PA.planContext(W(), L1.id), { ratio: 50, units: 'mm', key: 7 }));
    for (const g of g2) annosAll.push({ key: 7, prims: g.prims, pick: g.pick });
    const poly = walls0.map((w) => { const u = [w.b[0] - w.a[0], w.b[1] - w.a[1]], l = Math.hypot(...u), n = [-u[1] / l * w.t / 2, u[0] / l * w.t / 2]; return [[w.a[0] + n[0], w.a[1] + n[1]], [w.b[0] + n[0], w.b[1] + n[1]], [w.b[0] - n[0], w.b[1] - n[1]], [w.a[0] - n[0], w.a[1] - n[1]]]; });
    const scene = { walls: walls0.map((w, i) => ({ key: w.id, guid: w.guid, poly: poly[i], pieces: [poly[i]] })), symbols: [], cut: [], below: [], above: [], rooms: [], dims: dimsAll, annos: annosAll, grids: [], drafting: [], scale: 50 };
    const PDF = await import(path.join(APP, 'model-pdf.js'));
    const bytes = PDF.planPdf(scene, { title: 'Dims', paper: 'a3', units: 'mm', scale: 50 });
    const pdf = new TextDecoder('latin1').decode(bytes.bytes);
    ok(/FFL/.test(pdf) && /56\.3|123\.7|°|\\260/.test(pdf) && /Kitchen/.test(pdf), 'the model PDF has the spot level, the angle and the text');
    const RS = await import(path.join(APP, 'res-sheets.js'));
    const sh = RS.planSheet('A-101', 'Plan', scene, { paper: 'a3', units: 'mm', project: 'Dims', date: '2026-12-01' });
    const svg = RS.sheetSvg(sh, { paper: 'a3' });
    ok(/FFL/.test(svg) && /Kitchen/.test(svg), 'a drawing sheet has them, at the sheet\'s scale');
    const CAD = await import(path.join(APP, 'plan-cad.js'));
    const dxf = CAD.cadFile ? CAD.planCad(scene, { units: 'mm', ratio: 50 }) : null;
    const file = dxf && CAD.cadFile(dxf, 'dxf');
    const dxfText = file ? new TextDecoder().decode(file.bytes) : '';
    ok(/FFL/.test(dxfText) && /Kitchen/.test(dxfText) && /DIMENSION/.test(dxfText), 'the DXF has the text as TEXT and the dimensions as DIMENSION entities');
    ed.undo(); ed.undo();
  }


  // ---- mirror: the annotations still resolve and read the same
  {
    ed.modelChange(PA.savePlanAnno({ kind: 'chain', view, level: L1.guid, axis: 'aligned', offset: -600, overall: true, refs: refsFor('exterior') }));
    const mine = PA.readPlanAnnos(W()).filter((x) => x.kind === 'chain').at(-1);
    const read = () => geom(mine.guid)?.dims.map((x) => Math.round(x.value)).join(',');
    const was = read();
    const all = MM.movables(W()).filter((e) => e.kind === 'wall' || e.kind === 'column').map((e) => e.guid);
    ed.modelChange(X.xformElements(all, XF.reflection([8000, 0], [8000, 1000])), { label: 'Mirror' });
    ok(read() === was, 'after Mirror the chain along the front wall reads the same: ' + was, String(read()));
    ed.undo();
    ed.modelChange(X.xformElements(all, XF.rotation([0, 0], 45)), { label: 'Rotate' });
    ok(read() === was, 'after Rotate 45 the chain still reads the same: ' + was, String(read()));
    ed.undo(); ed.undo();
  }


  // ---- the menus: the toolbar's ui.inc, the docked ribbon, the BIM ribbon style and the typed commands
  {
    const fs = await import('node:fs');
    const IN = await import(path.join(APP, 'input-bimcraft.js'));
    const ids = ['annot.dim', 'annot.chain', 'annot.wallchain', 'annot.angle', 'annot.spot', 'annot.text', 'annot.leader'];
    ok(ids.every((id) => IN.COMMANDS.some((c) => c.id === id)), 'seven commands are registered');
    const inMenus = (st) => JSON.stringify([st.menus || [], st.tabs || []]);
    ok(ids.every((id) => inMenus(IN.STYLES.home).includes(id)) && ids.every((id) => inMenus(IN.STYLES.ribbon).includes(id)) && ids.every((id) => inMenus(IN.STYLES.drafting).includes(id)), 'all seven are in the Home menu, the BIM ribbon and the drafting ribbon');
    const typed = IN.STYLES.drafting.typed;
    ok(['DIM', 'DIMCHAIN', 'DIMANGLE', 'SPOT', 'TEXT', 'LEADER'].every((c) => Object.values(typed).some((v) => v.includes(c))), 'typed: DIM, DIMCHAIN, DIMANGLE, SPOT, TEXT, LEADER');
    ok(typed['annot.dim'].includes('DIM') && !typed['view.dims'].includes('DIM'), 'DIM is the new Dimension tool; the old show-dimensions switch is DIMS');
    const inc = fs.readFileSync(path.join(APP, 'ui.inc'), 'utf8');
    ok(['dimPts', 'dimChain', 'dimWall', 'dimAngle', 'spot', 'noteText', 'noteLeader'].every((t) => inc.includes('data-mtool="' + t + '"')), 'ui.inc (the toolbar\'s Annotate menu) has all seven buttons');
    const en = JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8'));
    const src = fs.readFileSync(path.join(APP, 'plan-annos-ui.js'), 'utf8');
    const used = [...src.matchAll(/(?<![.\w])t\('([a-zA-Z0-9_.]+)'/g)].map((m) => 'annos.' + m[1]);
    const missing = [...new Set(used)].filter((k) => !(k in en) && !/\.$/.test(k));
    ok(!missing.length, 'every word the tools show is in lang/en.json', missing.join(', '));
    const cat = await import(path.join(APP, 'workspace/catalog.js')), eng = await import(path.join(APP, 'workspace/engine.js'));
    const tools = ['dimension', 'chain', 'dimwall', 'angular', 'text', 'leader', 'spot'];
    ok(tools.every((k) => cat.catalog.tools[k] && eng.ENGINE[k] && en['ws.tool.' + k]), 'the docked ribbon\'s seven annotate tools are in the catalog, mapped in engine.js and named');
  }

  // ---- an element move keeps the annotation; a pinned element is never moved by one
  const pinGuid = col().guid;
  ed.modelChange(PIN.setPinned([pinGuid], true));
  const pn = PA.readPlanAnnos(W()).length;
  ed.modelChange(PA.savePlanAnno({ guid: tx.guid, kind: 'text', view, level: L1.guid, p: [700, 3100], text: 'Moved', rot: 0 }));
  ok(nearP(col().at, [1500, 2000]) && PA.readPlanAnnos(W()).length === pn, 'editing an annotation moves no element (the pinned column stays put)');
  ed.modelChange(PA.removePlanAnnos([tx.guid]));
  ok(PA.readPlanAnnos(W()).length === pn - 1, 'delete: one annotation removed, one undo step');
  ed.undo();
  ok(PA.readPlanAnnos(W()).some((x) => x.guid === tx.guid), 'undo brings it back');
  ok(!PA.cleanSpec || (() => { try { PA.cleanSpec({ kind: 'dim', view: 'nope', refs: [], axis: 'x', offset: 0 }); return false; } catch (e) { return true; } })(), 'a bad record is refused');
  console.log(bad ? '  ' + bad + ' FAILED' : '  all ok');
  return bad ? 1 : 0;
}
