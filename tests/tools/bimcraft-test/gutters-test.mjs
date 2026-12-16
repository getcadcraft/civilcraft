/* SPDX-License-Identifier: Apache-2.0 */
/**
 * `node bin/test-bimcraft.mjs --gutters` (0.15 MW.613): gutters and downpipes along a roof's eaves (res-gutters.js, writeRoofParts), DOM-free: the setting, the runs on a hip roof and a gable roof,
 * the IFC they write (IfcPipeSegment GUTTER / RIGIDSEGMENT, aggregated by the roof, lengths), the fall to the outlet, the downpipe to the ground, a chosen level, chosen edges, they follow the roof when it changes
 * and the walls when they move, one undo step, off again.
 */
import path from 'node:path';

export async function guttersMode({ APP, ROOT, WebIFC, IfcModel, quiet }) {
  let bad = 0, good = 0;
  const ok = (c, m, d = '') => { if (c) good++; else bad++; console.log((c ? '  ok   ' : '  FAIL ') + m + (!c && d !== '' ? ' ' + JSON.stringify(d) : '')); };
  const near = (a, b, e = 1) => Math.abs(a - b) <= e;
  const imp = (f) => import(path.join(APP, f));
  const [G, OPS, MS, { IfcEditor }, { ModelWriter }, N, UT, LV] = await Promise.all(['res-gutters.js', 'model-ops.js', 'model-slabs.js', 'ifc-edit.js', 'model-write.js', 'new-model.js', 'ifc-util.js', 'model-levels.js'].map(imp));
  console.log('== The setting');
  ok(G.cleanGutters(null) === null && G.cleanGutters('nope') === null && G.cleanGutters({ on: false }) === null, 'off, unreadable and { on: false } are none');
  const d = G.cleanGutters({ on: true });
  void 0;
  ok(d.profile === 'half' && d.width === 125 && d.fall === 0.005 && d.pipe === 'round' && d.pipeSize === 75 && d.to === 'ground' && d.edges === 'all', 'the defaults', d);
  const c = G.cleanGutters({ on: true, width: 9999, fall: 0.5, profile: 'zz', pipe: 'square', pipeSize: 100, edges: [0, 2, 2, -1, 'x'], to: 'L1' });
  ok(c.width === 125 && c.fall === 0.005 && c.profile === 'half' && c.pipe === 'square' && c.pipeSize === 100 && c.edges.join() === '0,2' && c.to === 'L1', 'out of range numbers fall back, edges are kept as indexes', c);
  const ch = G.channel(d), cb = G.channel({ ...d, profile: 'box' });
  ok(ch.length === 26 && Math.min(...ch.map((p) => p[1])) >= -62.6 && Math.max(...ch.map((p) => p[0])) <= 125.01, 'a half-round channel: 26 points, 125 mm wide, 62.5 mm deep', ch.length);
  ok(cb.length === 8 && Math.min(...cb.map((p) => p[1])) === -100, 'a box channel: 8 points, 100 mm deep');
  console.log('== A roof with a gutter');
  const eng = await quiet(IfcModel.create)(WebIFC, null);
  await quiet((b) => eng.load(b))(new TextEncoder().encode(N.newBuilding({ name: 'Gutter', levels: N.stackLevels(3, 3000, (i) => 'Level ' + (i + 1)), fileName: 'g.ifc', now: new Date('2026-12-12T12:00:00Z') })));
  const ed = new IfcEditor(WebIFC, eng), W = () => new ModelWriter(WebIFC, ed.api, ed.mid);
  const [Lg, L1] = OPS.snapshotModel(ed).levels;   // the walls stand on Level 2; Level 1 is below them: the ground
  ed.modelChange(OPS.drawWalls({ storey: L1.guid, segs: [{ a: [0, 0], b: [8000, 0] }, { a: [8000, 0], b: [8000, 6000] }, { a: [8000, 6000], b: [0, 6000] }, { a: [0, 6000], b: [0, 0] }], typeKey: 'ext-2x6', height: 2700, extSide: 'right' }));
  ed.modelChange(OPS.placeRoof({ storey: L1.guid, seed: [4000, 3000], pitch: 30, overhang: 600, fascia: 150 }), { label: 'Roof' });
  const roofs = () => MS.readDerived(W()).roofs;
  const classCount = (cls) => UT.ids(ed.api, ed.mid, cls).length;
  const r0 = roofs()[0];
  ok(!!r0 && r0.gutters === null && classCount('IFCPIPESEGMENT') === 0, 'a hip roof, no gutters at first');
  const n0 = ed.changes.length;
  ed.modelChange(OPS.changeDerived([r0.guid], { gutters: { on: true } }), { label: 'Gutters' });
  ok(ed.changes.length === n0 + 1, 'turning gutters on is ONE undo step');
  const r1 = roofs()[0];
  ok(r1.gutters && r1.gutters.profile === 'half', 'the setting is kept on the roof', r1.gutters);
  const segs = UT.ids(ed.api, ed.mid, 'IFCPIPESEGMENT').map((id) => ed.api.GetLine(ed.mid, id, false));
  const kind = (x) => x.PredefinedType?.value;
  const gut = segs.filter((x) => kind(x) === 'GUTTER'), pipes = segs.filter((x) => kind(x) === 'RIGIDSEGMENT');
  ok(gut.length === 4 && pipes.length === 4, 'four gutters (one per eave) and four downpipes', [gut.length, pipes.length]);
  ok(segs.every((x) => r1.parts.includes(x.expressID)), 'they are parts of the roof (it aggregates them)');
  const qty = (x) => { const w = W(); return w.readPset(x.expressID, 'CadCraft_Gutter'); };
  ok(gut.every((x) => qty(x)?.Profile === 'half' && qty(x)?.Fall === 0.005), 'each gutter says its profile and its fall');
  const lens = gut.map((x) => { const q = W().api.GetLine(W().mid, x.expressID, false); return x.expressID; });
  const gl = W().readPset(r1.id, 'CadCraft_RoofGutters');
  console.log('   roof set ' + JSON.stringify(gl));
  ok(gl && gl.Outlets === 4 && gl.Downpipes === 4 && gl.GutterLength > 2 * 8000 * 0.99 + 2 * 6000 * 0.99 && gl.DownpipeLength > 4 * 5000, 'the roof carries the totals for schedules: 4 outlets, 4 downpipes, the lengths', gl);
  // a gutter: its solid falls toward the outlet (extrusion direction)
  const solidOf = (x) => { const sh = ed.api.GetLine(ed.mid, x.Representation.value, false), rep = ed.api.GetLine(ed.mid, sh.Representations[0].value, false), it = ed.api.GetLine(ed.mid, rep.Items[0].value, false); return it; };
  const dirOf = (it) => { const d2 = ed.api.GetLine(ed.mid, it.ExtrudedDirection.value, false); return d2.DirectionRatios.map((q) => q.value); };
  const gd = dirOf(solidOf(gut[0]));
  ok(Math.abs(gd[0]) < 1e-9 && Math.abs(Math.abs(gd[1]) - 0.005) < 1e-4 && gd[2] > 0.999, 'the gutter\'s extrusion leans 0.5 % (a fall of 40 mm over 8 m)', gd);
  const pd = pipes.map((x) => dirOf(solidOf(x)));
  ok(pd.every((v) => v[0] === 0 && v[1] === 0 && v[2] === 1), 'a downpipe is extruded straight along its own axis');
  const depths = pipes.map((x) => solidOf(x).Depth.value);
  const eaveZ = Math.max(...depths);
  ok(depths.every((v) => v > 5000 && v < 6500), 'each downpipe is as long as the drop from its outlet to the ground (about ' + Math.round(eaveZ) + ' mm)', depths);
  console.log('== Another level, another size, chosen edges');
  ed.modelChange(OPS.changeDerived([r0.guid], { gutters: { pipe: 'square', pipeSize: 100, width: 150, profile: 'box', edges: [0, 2] } }), { label: 'Gutters' });
  const r2 = roofs()[0];
  const segs2 = UT.ids(ed.api, ed.mid, 'IFCPIPESEGMENT').map((id) => ed.api.GetLine(ed.mid, id, false));
  ok(r2.gutters.pipe === 'square' && r2.gutters.edges.join() === '0,2' && segs2.filter((x) => kind(x) === 'GUTTER').length === 2 && segs2.filter((x) => kind(x) === 'RIGIDSEGMENT').length === 2, 'only the two chosen edges get a gutter and a downpipe (the old ones are replaced, not kept)', segs2.length);
  const lvl2 = LV.readLevels(W())[1];   // the level the walls stand on
  ed.modelChange(OPS.changeDerived([r0.guid], { gutters: { edges: 'all', to: lvl2.guid } }), { label: 'Gutters' });
  const segs3 = UT.ids(ed.api, ed.mid, 'IFCPIPESEGMENT').map((id) => ed.api.GetLine(ed.mid, id, false));
  const d3 = segs3.filter((x) => kind(x) === 'RIGIDSEGMENT').map((x) => solidOf(x).Depth.value);
  ok(d3.length === 4 && near(Math.max(...d3), eaveZ - 3000, 80), 'ending at the level the walls stand on (3000 above the ground) the downpipes are 3000 shorter', [d3, eaveZ]);
  console.log('== It follows the roof');
  ed.modelChange(OPS.changeDerived([r0.guid], { pitch: 45, gutters: { to: 'ground' } }), { label: 'Pitch' });
  const d4 = UT.ids(ed.api, ed.mid, 'IFCPIPESEGMENT').map((id) => ed.api.GetLine(ed.mid, id, false)).filter((x) => kind(x) === 'RIGIDSEGMENT').map((x) => solidOf(x).Depth.value);
  ok(d4.length === 4 && Math.max(...d4) < eaveZ - 100 && Math.max(...d4) > eaveZ - 400, 'a steeper roof (45 degrees): its eave hangs lower by the overhang times the change of slope (about 250 mm), so the downpipes follow: shorter by that', [d4, eaveZ]);
  ed.modelChange(OPS.changeDerived([r0.guid], { overhang: 900 }), { label: 'Overhang' });
  ok(classCount('IFCPIPESEGMENT') === 8, 'a roof change makes them again (still four gutters and four downpipes, none doubled)', classCount('IFCPIPESEGMENT'));
  console.log('== Where they stand (the file\'s own geometry)');
  {
    const bytes = ed.save();
    const eng2 = await quiet(IfcModel.create)(WebIFC, null), m = await quiet((b) => eng2.load(b))(bytes);
    const box = (id) => { const V = []; for (const b of m.batches) for (let i = 0; i < b.elems.ids.length; i++) if (b.elems.ids[i] === id) for (let v = b.elems.v0[i]; v < b.elems.v0[i] + b.elems.vn[i]; v++) V.push([b.positions[v * 3], b.positions[v * 3 + 1], b.positions[v * 3 + 2]]); return V.length ? [0, 1, 2].map((j) => [Math.min(...V.map((q) => q[j])), Math.max(...V.map((q) => q[j]))]) : null; };
    const gutIds = UT.ids(ed.api, ed.mid, 'IFCPIPESEGMENT').map((id) => ed.api.GetLine(ed.mid, id, false)), g1 = gutIds.filter((x) => x.PredefinedType?.value === 'GUTTER'), p1 = gutIds.filter((x) => x.PredefinedType?.value === 'RIGIDSEGMENT');
    const gb = g1.map((x) => box(x.expressID)), pb = p1.map((x) => box(x.expressID));
    ok(gb.every(Boolean) && pb.every(Boolean), 'every gutter and downpipe has a shape the file reads');
    const memb = UT.ids(ed.api, ed.mid, 'IFCMEMBER').map((id) => box(id)).filter(Boolean)[0];   // the fascia: x, up, -north (the viewer's axes, shifted to the model's middle)
    const un = (bs, j, f) => f(...bs.map((b) => b[j][f === Math.min ? 0 : 1]));
    const gx = un(gb, 0, Math.max), gx0 = un(gb, 0, Math.min), gz1 = un(gb, 2, Math.min), gup1 = un(gb, 1, Math.max), gup0 = un(gb, 1, Math.min);
    ok(gx0 <= memb[0][0] + 0.02 && gx >= memb[0][1] - 0.02 && gz1 < memb[2][0] - 0.1, 'the gutters run along the whole fascia and stand just outside it (on its face)', [gx0, gx, gz1, memb]);
    ok(gup1 <= memb[1][1] + 0.001 && gup1 > memb[1][0] && gup0 > memb[1][0] - 0.3, 'their rim is below the top of the fascia and they hang no more than about 0.3 m below its foot', [gup0, gup1, memb[1]]);
    const pup0 = un(pb, 1, Math.min), pup1 = un(pb, 1, Math.max);
    ok(pup0 < gup0 - 0.3 && pup1 <= gup1 + 0.05, 'the downpipes start at the gutters\' low end and stand well below them (down to ' + pup0.toFixed(2) + ')', [pup0, pup1, gup0, gup1]);
    ok(pb.every((b) => b[0][1] - b[0][0] < 0.2 && b[2][1] - b[2][0] < 0.2), 'each downpipe is a slim column (under 20 cm across)');
    // the elevation and section views (res-views.js), made from those shapes as Sheets makes them
    const V = await imp('res-views.js'), P = await imp('model-plan.js');
    const Mx = P.viewerToPlan(eng2.api.GetCoordinationMatrix(m.modelID), new ModelWriter(WebIFC, eng2.api, m.modelID).storeyWorld(L1.id));
    const els = V.modelTriangles(m, Mx, {}), isG = new Set(g1.map((x) => (m.keyBase || 0) + x.expressID)), isP = new Set(p1.map((x) => (m.keyBase || 0) + x.expressID));
    const seen = (keys, set) => new Set(keys.filter((k) => set.has(k))).size;
    const south = V.projectView(els, { dir: V.elevationDirs.south }), sl = south.lines.map((l) => l[4]);
    ok(seen(sl, isG) >= 2 && seen(sl, isP) >= 2, 'the south elevation draws the gutter profiles and the downpipes', [seen(sl, isG), seen(sl, isP)]);
    const sec = V.projectView(els, { dir: [1, 0], cut: { o: [4000, 3000] } });
    ok(seen(sec.cuts.map((c) => c.key), isG) >= 2 && seen(sec.lines.map((l) => l[4]), isP) >= 1, 'a section across the middle cuts the two long gutters and draws a downpipe beyond', [seen(sec.cuts.map((c) => c.key), isG), seen(sec.lines.map((l) => l[4]), isP)]);
  }
  console.log('== Off, undo');
  const nOff = ed.changes.length;
  ed.modelChange(OPS.changeDerived([r0.guid], { gutters: null }), { label: 'Gutters off' });
  ok(ed.changes.length === nOff + 1 && classCount('IFCPIPESEGMENT') === 0 && roofs()[0].gutters === null && W().readPset(r0.id, 'CadCraft_RoofGutters').Outlets === 0, 'off: the parts go and the totals are 0, one undo step');
  ed.undo();
  ok(classCount('IFCPIPESEGMENT') === 8 && roofs()[0].gutters !== null, 'Undo brings them back');
  const txt = new TextDecoder().decode(ed.save());
  ok(/IFCPIPESEGMENT\(.*\.GUTTER\.\)/.test(txt) && /\.RIGIDSEGMENT\./.test(txt), 'the file has IfcPipeSegment GUTTER and RIGIDSEGMENT');
  const nKind0 = (k) => UT.ids(ed.api, ed.mid, 'IFCPIPESEGMENT').filter((id) => ed.api.GetLine(ed.mid, id, false).PredefinedType?.value === k).length;
  console.log('== Glazing on one plane of a gable roof, and the overhang of a barrel roof');
  ed.modelChange(OPS.changeDerived([r0.guid], { gutters: null }));
  console.log('== Glazing on several picked planes of a hip roof (lane 2026-12-13)');
  {
    const pl0 = classCount('IFCPLATE'), sl0 = classCount('IFCSLAB'), planes = (e) => { const n0 = classCount('IFCPLATE'); ed.modelChange(OPS.changeDerived([r0.guid], { glazing: { on: true, edges: e } }), { label: 'Glazing ' + JSON.stringify(e) }); return classCount('IFCPLATE') - n0; };
    const one = planes([0]), nOne = classCount('IFCPLATE'), sOne = classCount('IFCSLAB');
    const two = planes([0, 2]);
    const sTwo = classCount('IFCSLAB');
    ok(one > 10 && sOne === sl0 - 1, 'a hip roof, one plane glazed: its panes, 3 tiled slabs left', [one, sOne, sl0]);
    ok(sTwo === sl0 - 2 && classCount('IFCPLATE') > nOne + 10, 'two ticked planes: two planes are panes, two stay tiled', [sTwo, classCount('IFCPLATE')]);
    ok(JSON.stringify(roofs()[0].glazing.edges) === '[0,2]', 'both planes are kept on the roof as the list [0,2]', roofs()[0].glazing);
    const memb = UT.ids(ed.api, ed.mid, 'IFCMEMBER').filter((id) => W().readPset(id, 'CadCraft_GlazingBars')).length;
    ok(memb === 2, 'one bar member for each glazed plane', memb);
    const nUndo = ed.changes.length; ed.undo();
    ok(ed.changes.length === nUndo - 1 && JSON.stringify(roofs()[0].glazing.edges) === '[0]', 'one Undo goes back to the one plane');
    ed.modelChange(OPS.changeDerived([r0.guid], { glazing: null }));
    ok(classCount('IFCPLATE') === pl0 && classCount('IFCSLAB') === sl0, 'glazing off: no panes, the four tiled slabs again', [classCount('IFCPLATE'), classCount('IFCSLAB')]);
  }
  ed.modelChange(OPS.changeDerived([r0.guid], { gables: [1, 3], edges: ' ' }), { label: 'Gable' });
  const plates0 = classCount('IFCPLATE'), slabs0 = classCount('IFCSLAB');
  const nG = ed.changes.length;
  ed.modelChange(OPS.changeDerived([r0.guid], { glazing: { on: true, edges: [0] } }), { label: 'Glazing' });
  ok(ed.changes.length === nG + 1, 'glazing on one plane is ONE undo step');
  const g1 = roofs()[0].glazing;
  ok(g1 && Array.isArray(g1.edges) && g1.edges[0] === 0 && g1.along === 600, 'the setting is kept on the roof', g1);
  const plates1 = classCount('IFCPLATE'), slabs1 = classCount('IFCSLAB');
  ok(plates1 > plates0 + 10 && slabs1 === slabs0 - 1, 'that plane is panes now (' + (plates1 - plates0) + ' of them), the other plane is still one tiled slab', [plates0, plates1, slabs0, slabs1]);
  ok(classCount('IFCMEMBER') >= 1 && ed.api.GetLine(ed.mid, UT.ids(ed.api, ed.mid, 'IFCPLATE')[0], false).PredefinedType?.value === 'SHEET', 'one member holds the bars; the panes are sheets');
  ed.modelChange(OPS.changeDerived([r0.guid], { glazing: { edges: 'all' } }), { label: 'All planes' });
  ok(classCount('IFCSLAB') === slabs0 - 2, 'all planes: no tiled slab is left', classCount('IFCSLAB'));
  const re = new TextDecoder().decode(ed.save());
  ok(/IFCPLATE\(/.test(re) && /CadCraft_RoofPane/.test(re) && /Glazing/.test(re), 'the file carries the panes and the setting');
  ed.undo(); ed.undo();
  ok(roofs()[0].glazing === null && classCount('IFCPLATE') === plates0, 'Undo takes the glazing back');
  ed.modelChange(OPS.changeDerived([r0.guid], { glazing: null, shape: { kind: 'barrel', rise: 1500 }, overhang: 400 }), { label: 'Barrel' });
  const bsl = UT.ids(ed.api, ed.mid, 'IFCSLAB').map((id) => ed.api.GetLine(ed.mid, id, false));
  const rr = roofs()[0];
  ok(rr.shape?.kind === 'barrel' && Math.abs(rr.overhang - 400) < 1e-6 && rr.parts.length >= 1, 'a barrel with a 400 mm overhang is made');
  console.log('== A glazed barrel with an eave overhang (lane 2026-12-13)');
  {
    const base = classCount('IFCPLATE');
    ed.modelChange(OPS.changeDerived([r0.guid], { shape: { kind: 'barrel', rise: 1500, barsAlong: 1000, barsAcross: 800, barW: 50, barD: 80 }, overhang: 0 }), { label: 'Glazed barrel, no overhang' });
    const n0 = classCount('IFCPLATE'), rs0 = roofs()[0];
    ed.modelChange(OPS.changeDerived([r0.guid], { overhang: 500 }), { label: 'Glazed barrel, 500 overhang' });
    const n1 = classCount('IFCPLATE'), rs1 = roofs()[0], cols = 9;
    ok(rs0.shape?.kind === 'barrel' && n0 > base, 'a glazed barrel is made (' + (n0 - base) + ' panes)', [base, n0]);
    ok(n1 - n0 === 2 * cols, 'with the overhang there is one more row of panes on each side: ' + (n1 - n0) + ' more', [n0, n1]);
    ok(Math.abs(rs1.overhang - 500) < 1e-6, 'the overhang is kept', rs1.overhang);
    const pk = UT.ids(ed.api, ed.mid, 'IFCPLATE').map((id) => W().readPset(id, 'CadCraft_RoofPane')).filter(Boolean);
    ok(pk.length === n1 - base, 'every pane says its width and height', pk.length);
    ed.modelChange(OPS.changeDerived([r0.guid], { gutters: { on: true, edges: 'all' } }), { label: 'Gutters on the glazed barrel' });
    ok(nKind0('GUTTER') === 2 && nKind0('RIGIDSEGMENT') === 2, 'gutters on the glazed barrel with overhang: two gutters, two downpipes', [nKind0('GUTTER'), nKind0('RIGIDSEGMENT')]);
    ed.modelChange(OPS.changeDerived([r0.guid], { gutters: null, shape: { kind: 'barrel', rise: 1500, barsAlong: 0, barsAcross: 0 }, overhang: 400 }), { label: 'Plain barrel again' });
    ok(classCount('IFCPLATE') === base, 'back to the plain barrel: no panes left', [classCount('IFCPLATE'), base]);
  }
  console.log('== Gutters on a barrel roof and a mansard roof (lane 2026-12-12)');
  const gutPieces = () => UT.ids(ed.api, ed.mid, 'IFCPIPESEGMENT').map((id) => ed.api.GetLine(ed.mid, id, false));
  const nKind = (k) => gutPieces().filter((x) => x.PredefinedType?.value === k).length;
  ed.modelChange(OPS.changeDerived([r0.guid], { gutters: { on: true, edges: 'all' } }), { label: 'Gutters on a barrel' });
  ok(nKind('GUTTER') === 2 && nKind('RIGIDSEGMENT') === 2, 'a barrel roof: a gutter on each of its two long eaves, a downpipe at each', [nKind('GUTTER'), nKind('RIGIDSEGMENT')]);
  const gb = W().readPset(roofs()[0].id, 'CadCraft_RoofGutters');
  ok(gb.Outlets === 2 && gb.GutterLength > 2 * 8000 * 0.99, 'the barrel carries the totals: 2 outlets, the length of both eaves', gb);
  ed.modelChange(OPS.changeDerived([r0.guid], { shape: { kind: 'mansard', lower: 70, upper: 20, brk: 1200 } }), { label: 'Mansard' });
  ok(nKind('GUTTER') === 2 && nKind('RIGIDSEGMENT') === 2, 'a mansard roof (this one has gable ends on two walls): a gutter and a downpipe on each of its two pitched eaves', [nKind('GUTTER'), nKind('RIGIDSEGMENT')]);
  console.log('== Picked eaves and clicked outlets');
  const zOf = (x) => { const sh = ed.api.GetLine(ed.mid, x.Representation.value, false), rep = ed.api.GetLine(ed.mid, sh.Representations[0].value, false), it = ed.api.GetLine(ed.mid, rep.Items[0].value, false); return it.Depth.value; };
  ed.modelChange(OPS.changeDerived([r0.guid], { shape: null, gables: [], edges: ' ', gutters: { edges: [0, 2], outlets: [{ edge: 0, t: 0.5 }] } }), { label: 'Two eaves, one outlet' });
  const gl2 = gutPieces().filter((x) => x.PredefinedType?.value === 'GUTTER'), pp2 = gutPieces().filter((x) => x.PredefinedType?.value === 'RIGIDSEGMENT');
  ok(pp2.length === 1, 'two picked eaves and one clicked outlet: exactly one downpipe', pp2.length);
  ok(gl2.length === 3, 'the outlet in the middle of eave 0 splits its gutter in two pieces (each falls to it); eave 2 stays one level piece: 3 pieces', gl2.length);
  const gtot = W().readPset(roofs()[0].id, 'CadCraft_RoofGutters');
  ok(gtot.Outlets === 1 && gtot.Downpipes === 1 && gtot.GutterLength > 2 * 8000 && gtot.GutterLength < 2 * 8000 + 4 * 1800 + 100, 'the totals say 1 outlet, 1 downpipe and about two eaves of gutter (the 900 mm overhang makes each eave a little longer)', gtot);
  const fallsOf = gl2.map((x) => W().readPset(x.expressID, 'CadCraft_Gutter').Fall).sort();
  ok(fallsOf[0] === 0 && fallsOf[1] === 0.005 && fallsOf[2] === 0.005, 'the piece with no outlet is level; the two that drain to the outlet fall 0.5 %', fallsOf);
  console.log('== The gutters kept on a roof type');
  ed.modelChange(OPS.changeDerived([r0.guid], { gutters: null }), { label: 'Off' });
  const ET = await imp('element-type-ops.js'), EL = await imp('element-types.js');
  const ty0 = EL.elementTypes(W(), 'roof')[0];
  ed.modelChange(ET.saveElementType({ ...ty0, gutters: G.typeGutters({ on: true, profile: 'box', width: 150, edges: [0], outlets: [{ edge: 0, t: 0.5 }] }) }), { label: 'Type' });
  const ty1 = EL.elementType('roof', ty0.key, W());
  ok(ty1.gutters && ty1.gutters.profile === 'box' && ty1.gutters.width === 150 && ty1.gutters.edges === 'all' && ty1.gutters.outlets.length === 0, 'the type keeps the shape and size, not one roof\'s picked edges or outlets', ty1.gutters);
  ed.modelChange(OPS.placeRoof({ storey: L1.guid, seed: [4000, 3000], pitch: 30, overhang: 600, fascia: 150, typeKey: ty0.key }), { label: 'Roof of the type' });
  const rn = roofs().find((x) => x.typeKey === ty0.key);
  ok(rn && rn.gutters && rn.gutters.profile === 'box' && rn.gutters.width === 150, 'a new roof of that type starts with the type\'s gutters', rn?.gutters);
  console.log('== A hip corner that is not square (lane 2026-12-13)');
  {
    const eng2 = await quiet(IfcModel.create)(WebIFC, null);
    await quiet((b) => eng2.load(b))(new TextEncoder().encode(N.newBuilding({ name: 'Skew', levels: N.stackLevels(3, 3000, (i) => 'Level ' + (i + 1)), fileName: 's.ifc', now: new Date('2026-12-12T12:00:00Z') })));
    const e2 = new IfcEditor(WebIFC, eng2), W2 = () => new ModelWriter(WebIFC, e2.api, e2.mid);
    const lv = OPS.snapshotModel(e2).levels[0];
    // a parallelogram: the corners are 70 and 110 degrees
    const sk = 2200, pts = [[0, 0], [9000, 0], [9000 + sk, 6000], [sk, 6000]];
    e2.modelChange(OPS.drawWalls({ storey: lv.guid, segs: pts.map((a, i) => ({ a, b: pts[(i + 1) % 4] })), typeKey: 'ext-2x6', height: 2700, extSide: 'right' }));
    e2.modelChange(OPS.placeRoof({ storey: lv.guid, seed: [4500 + sk / 2, 3000], pitch: 30, overhang: 600, fascia: 150, gutters: { on: true } }), { label: 'Skew roof' });
    const rk = MS.readDerived(W2()).roofs[0];
    const segs2 = UT.ids(e2.api, e2.mid, 'IFCPIPESEGMENT').map((id) => e2.api.GetLine(e2.mid, id, false)), kd = (x) => x.PredefinedType?.value;
    ok(!!rk && segs2.filter((x) => kd(x) === 'GUTTER').length === 4 && segs2.filter((x) => kd(x) === 'RIGIDSEGMENT').length === 4, 'a skewed hip roof: four gutters and four downpipes', [segs2.length]);
    // the plan of the fascia runs: each run ends where the next begins and all four are level
    const R = await imp('res-roof.js'), L = await imp('model-rooms.js');
    const snap = OPS.snapshotModel(e2), wl = snap.levels.find((l) => l.guid === rk.walls), o = L.loopAt(OPS.loopsOf(e2, wl.id).outlines, rk.seed);
    const plan = R.roofGeometry(o.poly, R.edgeKinds(o.poly, snap.walls.filter((w) => w.storey === wl.id), rk), { thickness: rk.thickness, fascia: rk.fascia, soffit: rk.soffit });
    const runs = G.gutterRuns(plan, rk.gutters);
    const gap = (i) => { const a = runs[i], b = runs[(i + 1) % runs.length]; return Math.hypot(a.b[0] - b.a[0], a.b[1] - b.a[1]); };
    ok(runs.length === 4 && [0, 1, 2, 3].every((i) => gap(i) < 1), 'the four runs meet corner to corner (each ends where the next starts)', [0, 1, 2, 3].map(gap));
    const ang = runs.map((r, i) => { const q = runs[(i + 1) % 4]; return Math.round(Math.acos(Math.max(-1, Math.min(1, r.u[0] * q.u[0] + r.u[1] * q.u[1]))) * 180 / Math.PI); });
    ok(ang.some((x) => x !== 90) && ang.every((x) => x === 70 || x === 110), 'the corners turn 70 and 110 degrees, none square', ang);
    // plan footprint of each gutter (a strip beside the fascia) and each downpipe (a square): a downpipe never stands in a neighbouring gutter
    const fas = 38.1, wd = rk.gutters.width, ps = rk.gutters.pipeSize;
    const inStrip = (pt, r) => { const dx = pt[0] - r.a[0], dy = pt[1] - r.a[1], s = dx * r.u[0] + dy * r.u[1], d = dx * r.out[0] + dy * r.out[1]; return s > 0 && s < r.len && d > fas + 1 && d < fas + wd - 1; };
    const pipes = G.outletPoints(plan, rk.gutters);
    const clash = pipes.filter((pp) => runs.some((r) => r.edge !== pp.edge && inStrip(pp.c, r)));
    ok(pipes.length === 4 && clash.length === 0, 'no downpipe stands inside another eave\'s gutter at the corners', clash.map((c) => c.edge));
    ok(runs.every((r) => Math.abs(r.a[2] - runs[0].a[2]) < 1e-6 && Math.abs(r.b[2] - runs[0].a[2]) < 1e-6), 'all four eaves are level and at one height, so the gutters meet round the corners');
  }
  console.log('== The schedule');
  const SCH = await imp('res-gutter-schedule.js');
  const sc = SCH.gutterSchedule(roofs(), OPS.snapshotModel(ed).levels, { fmtLen: (mm) => Math.round(mm) + ' mm', t: (k) => k });
  ok(sc && sc.rows.length === 1 && sc.nums[0][2] === rn.gutterTotals.pipes && sc.nums[0][0] > 0, 'one row for the roof that has gutters, with its lengths and counts', sc);
  ok(sc && sc.total[4] === String(sc.nums.reduce((a, n) => a + n[1], 0)) && sc.total[5] === String(sc.nums.reduce((a, n) => a + n[2], 0)), 'the totals row adds the rows up');
  console.log(`\n${good} passed, ${bad} failed`);
  return bad ? 1 : 0;
}
