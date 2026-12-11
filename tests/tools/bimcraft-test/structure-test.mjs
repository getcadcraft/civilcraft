/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test. */
/**
 * structure-test.mjs — beams, steel-section columns, column base offsets, typed columns, pad footings, pile caps, piles and the
 * strip footing that stops at a pad (0.12 FX.478 / FX.479, suggestions #1982 and #1983). DOM-free, run by
 *   node bin/test-bimcraft.mjs --structure
 */
import path from 'node:path';

export async function structureMode({ APP, WebIFC, IfcModel, quiet }) {
  let bad = 0;
  const ok = (cond, label, detail = '') => { if (!cond) bad++; console.log((cond ? '  ok   ' : '  FAIL ') + label + (!cond && detail ? ' (' + detail + ')' : '')); };
  const near = (a, b, e = 0.01) => Math.abs(a - b) <= e;
  const { ModelWriter } = await import(path.join(APP, 'model-write.js'));
  const OPS = await import(path.join(APP, 'model-ops.js'));
  const MC = await import(path.join(APP, 'model-columns.js'));
  const MB = await import(path.join(APP, 'model-beams.js'));
  const MF = await import(path.join(APP, 'model-footings.js'));
  const RF = await import(path.join(APP, 'res-foundation.js'));
  const ST = await import(path.join(APP, 'struct-types.js'));
  const { IfcEditor } = await import(path.join(APP, 'ifc-edit.js'));
  const N = await import(path.join(APP, 'new-model.js'));
  const text = N.newBuilding({ name: 'Structure', levels: N.stackLevels(2, 3000, (i) => 'Level ' + (i + 1)), fileName: 's.ifc', now: new Date('2026-11-24T12:00:00Z') });
  const eng = await quiet(IfcModel.create)(WebIFC, null);
  await quiet((b) => eng.load(b))(new TextEncoder().encode(text));
  const ed = new IfcEditor(WebIFC, eng);
  const W = () => new ModelWriter(WebIFC, ed.api, ed.mid);
  const levels = OPS.snapshotModel(ed).levels, L1 = levels[0], L2 = levels[1];
  const saved = () => new TextDecoder().decode(ed.save());
  const danglingRefs = (txt) => {
    const have = new Set(), bad2 = [];
    for (const m of txt.matchAll(/^#(\d+)\s*=/gm)) have.add(m[1]);
    for (const line of txt.split('\n')) { if (!/^#\d+\s*=/.test(line)) continue; for (const m of line.replace(/'(?:[^']|'')*'/g, "''").matchAll(/#(\d+)/g)) if (!have.has(m[1])) bad2.push(m[1]); }
    return bad2;
  };
  let UP = 1;   // which coordinate of the drawn mesh is up (found below from a column of known height)
  /** The volume (m³) cc-ifc draws for these express ids in a fresh load of the saved file. */
  const drawnVolume = async (idSet, ref = null) => {
    const e3 = await quiet(IfcModel.create)(WebIFC, null);
    const m3 = await quiet((b) => e3.load(b))(ed.save());
    let vol = 0, zmin = Infinity, zmax = -Infinity, z0 = Infinity;
    // heights are told from the lowest point of `ref` (an element standing on the level): the drawn model is centred
    if (ref) for (const b of m3.batches) for (let i = 0; i < b.elems.ids.length; i++) if (ref.has(b.elems.ids[i])) { const P = b.positions, I = b.indices, t0 = b.elems.t0[i], tn = b.elems.tn[i]; for (let k = t0 * 3; k < (t0 + tn) * 3; k++) z0 = Math.min(z0, P[I[k] * 3 + UP]); }
    for (const b of m3.batches) for (let i = 0; i < b.elems.ids.length; i++) if (idSet.has(b.elems.ids[i])) {
      let s6 = 0; const P = b.positions, I = b.indices, t0 = b.elems.t0[i], tn = b.elems.tn[i];
      for (let k = t0; k < t0 + tn; k++) {
        const a = I[k * 3] * 3, bb = I[k * 3 + 1] * 3, c = I[k * 3 + 2] * 3;
        s6 += P[a] * (P[bb + 1] * P[c + 2] - P[bb + 2] * P[c + 1]) - P[a + 1] * (P[bb] * P[c + 2] - P[bb + 2] * P[c]) + P[a + 2] * (P[bb] * P[c + 1] - P[bb + 1] * P[c]);
        for (const q of [a, bb, c]) { zmin = Math.min(zmin, P[q + UP]); zmax = Math.max(zmax, P[q + UP]); }
      }
      vol += s6 / 6;
    }
    if (ref) { zmin -= z0; zmax -= z0; }
    return { vol: Math.abs(vol), zmin, zmax };
  };

  console.log('== FX.478 columns: steel sections, material, base and top offsets, type + profile + material in the IFC');
  ed.modelChange(MC.placeColumns({ storey: L1.guid, points: [[0, 0], [6000, 0]], width: 300, depth: 300, topLevel: L2.guid }));
  let cols = MC.readColumns(W());
  { const d1 = await drawnVolume(new Set(cols.map((c) => c.id))); if (!near(d1.zmax - d1.zmin, 3, 1e-4)) { UP = 2; } const d2 = await drawnVolume(new Set(cols.map((c) => c.id))); ok(near(d2.zmax - d2.zmin, 3, 1e-4), 'the drawn columns are 3 m tall (up axis ' + 'xyz'[UP] + ')', d2.zmin + ' .. ' + d2.zmax); }
  const REF = new Set([cols.find((c) => near(c.at[0], 6000)).id]);   // the column at 6000, 0 keeps its base on the level until the pads come
  ok(cols.length === 2 && cols.every((c) => c.baseOffset === 0 && c.material === 'concrete' && c.shape === 'rect' && near(c.h, 3000)), 'two concrete columns as before: base at the level, 3000 tall');
  let txt = saved();
  ok(/IFCCOLUMNTYPE\([^;]*'Concrete 300 x 300'[^;]*\.COLUMN\.\)/.test(txt), 'an IfcColumnType "Concrete 300 x 300" .COLUMN.');
  ok((txt.match(/IFCCOLUMNTYPE\(/g) || []).length === 1 && /IFCRELDEFINESBYTYPE\([^;]*\(#\d+,#\d+\),#\d+\)/.test(txt), 'one type for both, related by IfcRelDefinesByType');
  ok(/IFCMATERIALPROFILESET\('Concrete 300 x 300'/.test(txt) && /IFCMATERIALPROFILE\('Concrete 300 x 300',\$,#\d+,#\d+/.test(txt) && /IFCRECTANGLEPROFILEDEF\(\.AREA\.,'Concrete 300 x 300',#\d+,300\.?,300\.?\)/.test(txt), 'the type carries an IfcMaterialProfileSet: Concrete + IfcRectangleProfileDef 300 x 300');
  ok((txt.match(/IFCMATERIALPROFILESETUSAGE\(/g) || []).length === 2 && /'Reference'[^;]*'Concrete 300 x 300'/.test(txt), 'each column has an IfcMaterialProfileSetUsage and Pset_ColumnCommon.Reference');
  // base offset: down to a footing at -300
  let n0 = ed.changes.length;
  ed.modelChange(MC.changeColumn(cols[0].guid, { baseOffset: -300 }));
  cols = MC.readColumns(W());
  const c0 = cols.find((c) => near(c.at[0], 0));
  ok(ed.changes.length === n0 + 1 && near(c0.baseOffset, -300) && near(c0.h, 3000), 'base offset −300: one undo step; the top stays at 3000');
  txt = saved();
  ok(/IFCQUANTITYLENGTH\('Length',\$,\$,3300\.?/.test(txt), 'its Qto length is 3300 (from −300 to 3000)');
  { const d = await drawnVolume(new Set([c0.id]), REF); ok(near(d.vol, 0.3 * 0.3 * 3.3, 1e-4) && near(d.zmin, -0.3, 1e-5) && near(d.zmax, 3, 1e-5), 'cc-ifc draws it 3.3 m long, starting 0.3 m below the level', d.vol.toFixed(4) + ' m³, lowest ' + d.zmin); }
  ed.undo();
  ok(near(MC.readColumns(W()).find((c) => near(c.at[0], 0)).baseOffset, 0), 'undo: the base is back at the level');
  ed.redo();
  // top offset with a level above
  ed.modelChange(MC.changeColumn(cols[1].guid, { topOffset: -200 }));
  ok(near(MC.readColumns(W()).find((c) => c.guid === cols[1].guid).h, 2800), 'top offset −200 under the level above: 2800 tall');
  // a steel section
  ed.modelChange(MC.placeColumns({ storey: L1.guid, points: [[0, 5000]], shape: 'steel', section: 'W10X49', topLevel: L2.guid, baseOffset: -150 }));
  cols = MC.readColumns(W());
  const sc = cols.find((c) => c.shape === 'steel');
  const rec = ST.sectionRecord('W10X49');
  ok(sc && sc.section === rec.name && sc.material === 'steel' && near(sc.width, rec.bf) && near(sc.depth, rec.d) && near(sc.baseOffset, -150), 'a W10X49 column: steel, sized from the catalogue (bf ' + rec.bf.toFixed(1) + ' × d ' + rec.d.toFixed(1) + ')', JSON.stringify(sc));
  txt = saved();
  ok(/IFCCOLUMNTYPE\([^;]*'W10x49'/.test(txt) && /IFCISHAPEPROFILEDEF\(\.AREA\.,'W10x49'/.test(txt) && /IFCMATERIAL\('Steel'/.test(txt), 'IfcColumnType "W10x49", IfcIShapeProfileDef, material Steel');
  ok(/IFCQUANTITYWEIGHT\('GrossWeight'/.test(txt), 'steel: GrossWeight in Qto_ColumnBaseQuantities');
  { const d = await drawnVolume(new Set([sc.id])); const want = rec.areaPub * 3150 / 1e9; ok(Math.abs(d.vol - want) / want < 0.03, 'cc-ifc draws the I section: ' + d.vol.toFixed(5) + ' m³ against area × length ' + want.toFixed(5)); }
  let key = ''; try { ed.modelChange(MC.placeColumns({ storey: L1.guid, points: [[9, 9]], shape: 'steel', section: 'NOPE99' })); } catch (e) { key = e.key; }
  ok(key === 'struct.err.section' && MC.readColumns(W()).length === 3, 'an unknown section is refused, nothing written');
  // every kind of section writes and draws
  for (const [name, cls] of [['HEB200', 'IFCISHAPEPROFILEDEF'], ['UPN200', 'IFCUSHAPEPROFILEDEF'], ['EA100x100x10.0', 'IFCLSHAPEPROFILEDEF'], ['SHS100x100x5.0', 'IFCRECTANGLEHOLLOWPROFILEDEF'], ['CHS88.9x5.0', 'IFCCIRCLEHOLLOWPROFILEDEF']]) {
    const r = ST.sectionRecord(name);
    if (!r) { ok(false, name + ' is in the catalogue'); continue; }
    ed.modelChange(MC.changeColumn(sc.guid, { section: name }));
    const now = MC.readColumns(W()).find((c) => c.guid === sc.guid);
    const d = await drawnVolume(new Set([now.id])), want = r.areaPub * 3150 / 1e9;
    ok(now.section === r.name && new RegExp(cls + '\\(').test(saved()) && Math.abs(d.vol - want) / want < 0.06, name + ': ' + cls.replace('IFC', 'Ifc') + ', drawn ' + d.vol.toFixed(5) + ' m³ (area × length ' + want.toFixed(5) + ')');
  }
  txt = saved();
  ok(!danglingRefs(txt).length, 'no dangling references after the section changes');
  ok((txt.match(/IFCMATERIALPROFILESETUSAGE\(/g) || []).length === 3, 'still one material usage per column (the old ones went with each change)');
  // steel back to concrete, round
  ed.modelChange(MC.changeColumn(sc.guid, { shape: 'round', width: 400, material: 'concrete' }));
  ok(MC.readColumns(W()).find((c) => c.guid === sc.guid).material === 'concrete' && /IFCCOLUMNTYPE\([^;]*'Concrete D400'/.test(saved()), 'made a round concrete column: type "Concrete D400"');
  ed.undo();

  console.log('== FX.478 beams');
  n0 = ed.changes.length;
  ed.modelChange(MB.placeBeams({ storey: L1.guid, segs: [{ a: [0, 0], b: [6000, 0] }], shape: 'rect', width: 300, depth: 500, material: 'concrete', topLevel: L2.guid }));
  let beams = MB.readBeams(W());
  ok(ed.changes.length === n0 + 1 && beams.length === 1 && near(beams[0].len, 6000) && near(beams[0].top, 3000) && beams[0].typeName === 'Concrete 300 x 500', 'a concrete beam 300 × 500, 6000 long, top at the level above (one undo step)');
  txt = saved();
  ok(/IFCBEAM\([^;]*\.BEAM\.\)/.test(txt) && /IFCBEAMTYPE\([^;]*'Concrete 300 x 500'[^;]*\.BEAM\.\)/.test(txt) && /'Pset_BeamCommon'/.test(txt) && /'Qto_BeamBaseQuantities'/.test(txt) && /'CadCraft_Beam'/.test(txt), 'IfcBeam .BEAM. with IfcBeamType, Pset_BeamCommon, Qto_BeamBaseQuantities, CadCraft_Beam');
  ok(/'Span'[^;]*6000\.?\)/.test(txt) && /'Axis','Curve3D'/.test(txt), 'Span 6000 and an Axis representation');
  { const d = await drawnVolume(new Set([beams[0].id]), REF); ok(near(d.vol, 0.3 * 0.5 * 5.7, 1e-4) && near(d.zmax, 3, 1e-5) && near(d.zmin, 2.5, 1e-5), 'cc-ifc draws it stopped at the 300 columns (MW.271): 0.3 × 0.5 × 5.7 m (' + d.vol.toFixed(4) + ' m³)'); }
  ed.modelChange(MB.placeBeams({ storey: L1.guid, segs: [{ a: [0, 0], b: [0, 5000] }, { a: [6000, 0], b: [6000, 5000] }], shape: 'steel', section: 'IPE300', topLevel: L2.guid, topOffset: -150 }));
  beams = MB.readBeams(W());
  const sb = beams.filter((b) => b.shape === 'steel');
  ok(sb.length === 2 && sb.every((b) => b.section === 'IPE300' && b.material === 'steel' && near(b.top, 2850) && near(b.len, 5000)), 'two IPE300 steel beams, top 150 under the level above');
  txt = saved();
  ok(/IFCBEAMTYPE\([^;]*'IPE300'/.test(txt) && (txt.match(/IFCBEAMTYPE\(/g) || []).length === 2 && /IFCISHAPEPROFILEDEF\(\.AREA\.,'IPE300',#\d+,150\.?,300\.?,7\.1,10\.7,15\.?/.test(txt), 'IfcBeamType "IPE300" with IfcIShapeProfileDef 150 × 300, web 7.1, flange 10.7, fillet 15');
  { const r = ST.sectionRecord('IPE300'), d = await drawnVolume(new Set(sb.map((b) => b.id))), want = 2 * r.areaPub * 4850 / 1e9; /* MW.271: each starts at a column's face, 150 from its center */ ok(Math.abs(d.vol - want) / want < 0.03, 'cc-ifc draws both: ' + d.vol.toFixed(5) + ' m³ (area × length ' + want.toFixed(5) + ')'); }
  ed.modelChange(OPS.changeLevel(L1.guid, { height: 3600 }));
  beams = MB.readBeams(W());
  ok(near(beams.find((b) => b.shape === 'rect').top, 3600) && beams.filter((b) => b.shape === 'steel').every((b) => near(b.top, 3450)) && near(Number(W().readPset(beams[0].id, 'CadCraft_Beam').UsedTop), beams[0].top), 'Level 1 made 3600 tall: the beams follow their level (3600 and 3450)');
  ed.undo();
  ed.modelChange(MB.changeBeam(sb[0].guid, { shape: 'rect', width: 140, depth: 300, material: 'timber', topLevel: '', height: 2400, topOffset: 0 }));
  const tb = MB.readBeams(W()).find((b) => b.guid === sb[0].guid);
  ok(tb.material === 'timber' && near(tb.top, 2400) && tb.typeName === 'Timber 140 x 300' && /IFCMATERIAL\('Timber'/.test(saved()), 'one changed to a timber beam 140 × 300 with a fixed top of 2400');
  key = ''; try { ed.modelChange(MB.placeBeams({ storey: L1.guid, segs: [{ a: [0, 0], b: [50, 0] }] })); } catch (e) { key = e.key; }
  ok(key === 'struct.err.beam.short' && MB.readBeams(W()).length === 3, 'a 50 mm beam is refused');
  ed.modelChange(MB.removeBeams([tb.guid]));
  ok(MB.readBeams(W()).length === 2 && !danglingRefs(saved()).length, 'one removed; no dangling references');
  ed.undo();
  ok(MB.readBeams(W()).length === 3, 'undo brings it back');

  console.log('== FX.479 pad footings, pile caps, piles');
  const BREF = new Set([MB.readBeams(W()).find((b) => b.shape === 'rect').id]);   // the concrete beam: its underside is 2.5 m above the level
  cols = MC.readColumns(W());
  n0 = ed.changes.length;
  ed.modelChange(MF.placeFootings({ storey: L1.guid, points: cols.map((c) => c.at), kind: 'pad', width: 1200, length: 1200, thickness: 400, top: -300, lowerColumns: true }));
  let foots = MF.readFootings(W());
  ok(ed.changes.length === n0 + 1 && foots.length === 3 && foots.every((f) => f.kind === 'pad' && near(f.top, -300) && near(f.thickness, 400)), 'a pad footing under each of the three columns, top at −300 (one undo step)');
  cols = MC.readColumns(W());
  ok(cols.every((c) => near(c.baseOffset, -300)), 'the columns finish on them: every base at −300');
  txt = saved();
  ok((txt.match(/IFCFOOTING\([^;]*\.PAD_FOOTING\.\)/g) || []).length === 3 && /IFCFOOTINGTYPE\([^;]*'Pad footing 1200 x 1200 x 400'[^;]*\.PAD_FOOTING\.\)/.test(txt) && (txt.match(/IFCFOOTINGTYPE\(/g) || []).length === 1, 'three IfcFooting .PAD_FOOTING. of one IfcFootingType');
  ok(/'Pset_FootingCommon'/.test(txt) && /'Qto_FootingBaseQuantities'/.test(txt) && /'CadCraft_Footing'/.test(txt) && /'Reference'[^;]*'Pad footing 1200 x 1200 x 400'/.test(txt), 'Pset_FootingCommon (Reference), Qto_FootingBaseQuantities, CadCraft_Footing');
  { const d = await drawnVolume(new Set(foots.map((f) => f.id)), BREF); d.zmin += 2.5; d.zmax += 2.5; ok(near(d.vol, 3 * 1.2 * 1.2 * 0.4, 1e-4) && near(d.zmin, -0.7, 1e-5) && near(d.zmax, -0.3, 1e-5), 'cc-ifc draws them: 3 × 1.2 × 1.2 × 0.4 m, underside at −0.7 m', d.vol.toFixed(4) + ' lowest ' + d.zmin); }
  ed.undo();
  ok(MF.readFootings(W()).length === 0 && MC.readColumns(W()).some((c) => !near(c.baseOffset, -300)), 'undo: pads gone and the columns back where they were');
  ed.redo();
  foots = MF.readFootings(W());
  // the top is settable; columns follow on request
  ed.modelChange(MF.changeFooting(foots[0].guid, { top: -600 }));
  ed.modelChange(MF.columnsOntoFootings(L1.guid));
  ok(MC.readColumns(W()).filter((c) => near(c.baseOffset, -600)).length === 1, 'one pad lowered to −600; "columns onto footings" takes its column down to it');
  key = ''; try { ed.modelChange(MF.columnsOntoFootings(L1.guid)); } catch (e) { key = e.key; }
  ok(key === 'struct.err.ft.nocolumn', 'again: nothing to change, said so');
  // a pile cap with its piles
  ed.modelChange(MF.changeFooting(foots[1].guid, { kind: 'pilecap', piles: 4, pileDia: 450, pileLength: 9000, pileSpacing: 1350, ...MF.capSize(4, 1350, 450), thickness: 900 }));
  let piles = MF.readPiles(W());
  const cap = MF.readFootings(W()).find((f) => f.guid === foots[1].guid);
  ok(cap.kind === 'pilecap' && near(cap.width, 2100) && piles.length === 4 && piles.every((p) => p.cap === cap.guid && near(p.top, -1200) && near(p.length, 9000)), 'made a pile cap 2100 × 2100 × 900 with four piles, their tops at its underside (−1200)');
  txt = saved();
  ok(/IFCFOOTING\([^;]*\.PILE_CAP\.\)/.test(txt) && /IFCFOOTINGTYPE\([^;]*\.PILE_CAP\.\)/.test(txt) && (txt.match(/IFCPILE\([^;]*\.BORED\.,\.CAST_IN_PLACE\.\)/g) || []).length === 4 && /IFCPILETYPE\([^;]*'Bored pile D450'[^;]*\.BORED\.\)/.test(txt), 'IfcFooting .PILE_CAP. and four IfcPile .BORED. cast in place of IfcPileType "Bored pile D450"');
  ok(/'Pset_PileCommon'/.test(txt) && /'Qto_PileBaseQuantities'/.test(txt) && /'CadCraft_Pile'/.test(txt), 'Pset_PileCommon, Qto_PileBaseQuantities, CadCraft_Pile');
  { const d = await drawnVolume(new Set(piles.map((p) => p.id)), BREF); d.zmin += 2.5; d.zmax += 2.5; ok(Math.abs(d.vol - 4 * Math.PI * 0.225 ** 2 * 9) / 5.7256 < 0.01 && near(d.zmax, -1.2, 1e-5) && near(d.zmin, -10.2, 1e-5), 'cc-ifc draws the piles: 4 × π 0.225² × 9 m (' + d.vol.toFixed(3) + ' m³)'); }
  const pileGuids = piles.map((p) => p.guid).sort().join();
  ed.modelChange(MF.changeFooting(cap.guid, { piles: 2 }));
  piles = MF.readPiles(W());
  ok(piles.length === 2 && piles.every((p) => pileGuids.includes(p.guid)), 'two piles instead of four: the first two are kept, the others removed');
  ed.modelChange(MF.placePiles({ storey: L1.guid, points: [[12000, 0]], diameter: 300, length: 6000, top: 0, kind: 'driven' }));
  ok(MF.readPiles(W()).some((p) => !p.cap && p.kind === 'driven') && /IFCPILE\([^;]*\.DRIVEN\.,\.PRECAST_CONCRETE\.\)/.test(saved()), 'a single driven pile: IfcPile .DRIVEN. precast');
  ed.modelChange(MF.removeFootings([cap.guid]));
  ok(MF.readFootings(W()).length === 2 && MF.readPiles(W()).length === 1 && !danglingRefs(saved()).length, 'the cap removed: its piles go with it, the single pile stays; no dangling references');
  ed.undo();
  key = ''; try { ed.modelChange(MF.placeFootings({ storey: L1.guid, points: [[1, 1]], width: 20 })); } catch (e) { key = e.key; }
  ok(key === 'struct.err.ft.size', 'a 20 mm pad is refused');

  console.log('== FX.479 the strip footing: type, property set, stops at a pad');
  ed.modelChange(OPS.drawWalls({ storey: L1.guid, segs: [{ a: [20000, 0], b: [28000, 0] }, { a: [28000, 0], b: [28000, 6000] }, { a: [28000, 6000], b: [20000, 6000] }, { a: [20000, 6000], b: [20000, 0] }], typeKey: 'ext-2x6', height: 2700 }));
  ed.modelChange(RF.placeFoundation({ level: L1.guid, seed: [24000, 3000], kind: 'stemslab' }));
  let fd = RF.readFoundations(W())[0];
  txt = saved();
  ok(fd && fd.stop === true && /IFCFOOTINGTYPE\([^;]*'Strip footing [^']*'[^;]*\.STRIP_FOOTING\.\)/.test(txt) && /'Reference'[^;]*'Strip footing /.test(txt), 'the wall foundation\'s strip has an IfcFootingType .STRIP_FOOTING. and Pset_FootingCommon.Reference');
  const stripId = () => { const w = W(); const f = RF.readFoundations(w)[0]; return f.parts.find((id) => /Footing/i.test(w.api.GetLine(w.mid, id, false).constructor.name)); };
  const v0 = (await drawnVolume(new Set([stripId()]))).vol;
  const fkey0 = fd.key;
  // a pad on the strip, at the middle of the bottom wall
  const prm = RF.foundationParams('stemslab', fd.stored, RF.loadsOn(W(), fd.storey));
  n0 = ed.changes.length;
  ed.modelChange(MF.placeFootings({ storey: L1.guid, points: [[24000, 0]], kind: 'pad', width: 1500, length: 1500, thickness: 500, top: -(prm.bottom - prm.footD) }));
  fd = RF.readFoundations(W())[0];
  const v1 = (await drawnVolume(new Set([stripId()]))).vol;
  const gone = 1.5 * (prm.footW / 1000) * (prm.footD / 1000);
  ok(ed.changes.length === n0 + 1 && fd.key !== fkey0 && near(v0 - v1, gone, gone * 0.02), 'a 1500 pad on the strip: the strip stops at it (' + (v0 - v1).toFixed(4) + ' m³ less, 1.5 m of footing = ' + gone.toFixed(4) + ') in the same undo step');
  ed.modelChange(RF.changeFoundation(fd.guid, { stopAtPads: false }));
  ok(near((await drawnVolume(new Set([stripId()]))).vol, v0, 1e-4) && RF.readFoundations(W())[0].stop === false, 'switched off on the foundation: the strip is continuous again');
  ed.modelChange(RF.changeFoundation(fd.guid, { stopAtPads: true }));
  ok(near((await drawnVolume(new Set([stripId()]))).vol, v1, 1e-4), 'and on again: it stops at the pad');
  const padOn = MF.readFootings(W()).find((f) => near(f.at[0], 24000));
  ed.modelChange(MF.removeFootings([padOn.guid]));
  ok(near((await drawnVolume(new Set([stripId()]))).vol, v0, 1e-4) && RF.readFoundations(W())[0].key === fkey0, 'the pad removed: the strip closes, exactly as it was before the pad');
  ed.undo();
  // cutAtPads by itself
  { const ring = RF.foundationGeometry([[0, 0], [8000, 0], [8000, 6000], [0, 6000]], prm).filter((g) => g.role === 'footing');
    const same = RF.cutAtPads(ring, [[[20000, 20000], [21000, 20000], [21000, 21000], [20000, 21000]]]);
    ok(same.parts.length === 1 && same.parts[0] === ring[0] && same.used.length === 0, 'cutAtPads: a pad away from the strip leaves the ring untouched');
    const cut = RF.cutAtPads(ring, [[[3000, -800], [5000, -800], [5000, 800], [3000, 800]]]);
    const len = cut.parts.reduce((s, q) => s + q.len, 0), full = RF.cutAtPads(ring, [[[3000, -800], [3001, -800], [3001, 800], [3000, 800]]]).parts.reduce((s, q) => s + q.len, 0);
    ok(cut.parts.length === 5 && cut.used.length === 1 && near(full - len, 1999, 2), 'cutAtPads: a 2000 pad on one side → five pieces, 2000 of strip less (' + (full - len).toFixed(1) + ')'); }

  console.log('== saved and opened again');
  const bytes = ed.save();
  const eng2 = await quiet(IfcModel.create)(WebIFC, null);
  await quiet((b) => eng2.load(b))(bytes);
  const ed2 = new IfcEditor(WebIFC, eng2);
  const W2 = () => new ModelWriter(WebIFC, ed2.api, ed2.mid);
  const a = { c: MC.readColumns(W()), b: MB.readBeams(W()), f: MF.readFootings(W()), p: MF.readPiles(W()) }, b2 = { c: MC.readColumns(W2()), b: MB.readBeams(W2()), f: MF.readFootings(W2()), p: MF.readPiles(W2()) };
  const flat = (x) => JSON.stringify(x, (k, v) => (k === 'id' || k === 'storey' ? undefined : typeof v === 'number' ? Math.round(v * 1000) / 1000 : v));
  ok(flat(a.c) === flat(b2.c) && a.c.length === 3, 'columns read back the same (' + b2.c.length + ')');
  ok(flat(a.b) === flat(b2.b) && a.b.length === 3, 'beams read back the same (' + b2.b.length + ')');
  ok(flat(a.f) === flat(b2.f) && flat(a.p) === flat(b2.p) && a.f.length === 4, 'footings and piles read back the same (' + b2.f.length + ' + ' + b2.p.length + ')');
  ed2.modelChange(MB.changeBeam(b2.b[0].guid, { topOffset: -100 }));
  ed2.modelChange(MF.changeFooting(b2.f[0].guid, { width: 1500 }));
  ok(!danglingRefs(new TextDecoder().decode(ed2.save())).length && (new TextDecoder().decode(ed2.save()).match(/IFCBEAMTYPE\(/g) || []).length === 3, 'edited after reopening: types found again by name, no dangling references');

  console.log('== the file against its schema (IFC4), and saved as IFC 4.3');
  { const { conform } = await import(path.join(APP, 'ifc/conform.js')), { convertIfc, schemaOf } = await import(path.join(APP, 'ifc/convert.js'));
    const c4 = conform(bytes);
    ok(c4.ok, 'conforms to IFC4 (columns, beams, footings, piles, types, profiles, material profile sets)', JSON.stringify(c4.errors?.slice(0, 4)));
    const up = convertIfc(bytes, 'IFC4X3_ADD2'), c43 = up.bytes ? conform(up.bytes) : { ok: false };
    ok(up.bytes && /^IFC4X3/.test(schemaOf(up.bytes)) && c43.ok, 'saved as IFC 4.3: converts and conforms', JSON.stringify((c43.errors || up.problems || []).slice(0, 4)));
    // IfcOpenShell, when this machine has it (tools/ifc-test/ifcopenshell-errors.py prints the number of schema errors)
    const fs = await import('node:fs'), os = await import('node:os'), cp = await import('node:child_process');
    const ROOT = path.resolve(APP, '../../../../..');
    const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'cc-struct-')), 'structure.ifc');
    fs.writeFileSync(tmp, Buffer.from(bytes));
    let n = null, why = '';
    const py = [path.join(ROOT, 'tools/detailcraft-test/venv/bin/python'), path.join(ROOT, 'tools/bimcraft-test/venv/bin/python')].find((q) => fs.existsSync(q));
    if (!py) why = 'no venv with ifcopenshell';
    else try { n = JSON.parse(cp.execFileSync(py, ['-I', path.join(ROOT, 'tools/bimcraft-test/ifc_validate.py'), tmp], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 120000 }).trim().split('\n')[0]).errors; } catch (e) { why = String(e.stderr || e.message).split('\n').filter(Boolean).pop() || ''; }
    if (n === null) console.log('  skip IfcOpenShell is not available here (' + why.slice(0, 90) + ')');
    else ok(n === 0, 'IfcOpenShell finds no schema errors in the file (' + n + ')');
    if (process.env.STRUCT_KEEP) { fs.copyFileSync(tmp, process.env.STRUCT_KEEP); console.log('  kept ' + process.env.STRUCT_KEEP); }
    fs.rmSync(path.dirname(tmp), { recursive: true, force: true }); }

  console.log(bad ? '\nFAILED: ' + bad : '\nstructure: all passed');
  return bad ? 1 : 0;
}
