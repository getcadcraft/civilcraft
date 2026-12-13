#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * opening-heads-test.mjs — MW.266: shaped heads of wall openings, DOM-free:  node bin/test-bimcraft.mjs --opening-heads
 * Known answers (mm), a 1000 × 2100 opening:
 *   half round: 1000·1600 + π·500²/2 = 1,992,699.08 mm²
 *   arch, rise 200: R = (500² + 200²) / 400 = 725, turn = 4·atan(0.4), segment R²/2·(turn − sin turn) → 1000·1900 + 137,507
 *   rounded 150: 2,100,000 − (2 − π/2)·150² = 2,090,342.92
 *   circle 800: π·400² = 502,654.82
 */
import path from 'node:path';

export async function openingHeadsMode({ APP, ROOT, WebIFC, IfcModel, quiet }) {
  let bad = 0;
  const ok = (cond, label, detail = '') => { if (!cond) bad++; console.log((cond ? '  ok   ' : '  FAIL ') + label + (!cond && detail !== '' ? ' (' + detail + ')' : '')); };
  const near = (a, b, e = 1e-4) => Math.abs(a - b) <= e;
  const imp = (f) => import(path.join(APP, f));
  const H = await imp('opening-heads.js');
  const OPS = await imp('model-ops.js'), MW = await imp('model-walls.js'), SH = await imp('wall-shape.js'), N = await imp('new-model.js');
  const { ModelWriter } = await imp('model-write.js');
  const { IfcEditor } = await imp('ifc-edit.js');
  const { val, ids } = await imp('ifc-util.js');
  const PLAN = await imp('model-plan.js'), SEC = await imp('wall-section-graphics.js');

  console.log('== outlines and areas');
  const poly = (p) => p.reduce((s, q, i) => { const r = p[(i + 1) % p.length]; return s + q[0] * r[1] - r[0] * q[1]; }, 0) / 2;
  const cases = [['flat', {}, 1000, 2100, 2100000], ['arch', { rise: 200 }, 1000, 2100, null], ['halfround', {}, 1000, 2100, 1600000 + Math.PI * 125000], ['rounded', { radius: 150 }, 1000, 2100, 2100000 - (2 - Math.PI / 2) * 22500], ['circle', {}, 800, 800, Math.PI * 160000]];
  const R = 725, th = 4 * Math.atan(0.4);
  cases[1][4] = 1000 * 1900 + R * R * (th - Math.sin(th)) / 2;
  for (const [kind, o, w, h, area] of cases) {
    const head = { kind, ...o }, p = H.headOutline(kind, w, h, o);
    ok(near(H.headArea(head, w, h), area, 1e-6), kind + ': exact area', H.headArea(head, w, h));
    ok(poly(p) > 0 && poly(p) <= area + 1e-6 && poly(p) > area * 0.998, kind + ': the faceted outline is counter-clockwise and within 0.2 % of it', poly(p));
    ok(near(Math.max(...p.map((q) => q[1])), h, 1e-6) && near(Math.max(...p.map((q) => q[0])), w, 1e-6) && near(Math.min(...p.map((q) => q[0])), 0, 1e-6), kind + ': it fills its width and height');
  }
  ok(near(H.headOutline('circle', 0, 0, { dia: 800 }).length, H.headOutline('circle', 800, 800).length), 'a circle by its diameter');
  ok(H.headOutline('halfround', 4000, 3000).length === H.headOutline('halfround', 400, 300).length, 'arcs are faceted by an angle step, whatever the size');
  ok(near(H.revealLength(null, 1000, 2100), 5200) && near(H.revealLength({ kind: 'halfround' }, 1000, 2100), 3200 + Math.PI * 500, 1e-6) && near(H.revealLength({ kind: 'circle' }, 800, 800), Math.PI * 800, 1e-6), 'reveal length: the outline less the sill');
  ok(near(H.headWidthAt({ kind: 'halfround' }, 1000, 2100, 1200)[1], 1000) && near(H.headWidthAt({ kind: 'halfround' }, 1000, 2100, 1900)[0], 100, 1e-9), 'width at a height');
  ok(near(H.headSpanAt({ kind: 'halfround' }, 1000, 2100, 100)[1], 1900, 1e-9) && H.headSpanAt(null, 1000, 2100, 1100) === null, 'height at a place');
  console.log('== limits');
  ok(H.headProblem({ kind: 'arch', rise: 500 }, 1000, 2100) === null && H.headProblem({ kind: 'arch', rise: 501 }, 1000, 2100) === 'wshape.err.rise', 'a rise over half the width is refused');
  ok(H.headProblem({ kind: 'arch', rise: 0 }, 1000, 2100) === 'wshape.err.risesmall' && H.headProblem({ kind: 'halfround' }, 1000, 400) === 'wshape.err.halfround', 'no rise, or too low for a half round');
  ok(H.headProblem({ kind: 'rounded', radius: 501 }, 1000, 2100) === 'wshape.err.radius' && H.headProblem({ kind: 'circle' }, 800, 900) === 'wshape.err.circle', 'corner radius and circle');

  const boot = async (bytes) => { const eng = await quiet(IfcModel.create)(WebIFC, null); await quiet((b) => eng.load(b))(bytes); return new IfcEditor(WebIFC, eng); };
  let ed = await boot(new TextEncoder().encode(N.newBuilding({ name: 'Heads', levels: N.stackLevels(1, 3000, (i) => 'Level ' + (i + 1)), fileName: 'h.ifc', now: new Date('2026-12-07T12:00:00Z') })));
  const W = () => new ModelWriter(WebIFC, ed.api, ed.mid);
  const snap = () => OPS.snapshotModel(ed);
  const walls = () => MW.readWalls(W());
  const holes = () => SH.readWallOpenings(W());
  const qto = (id) => { const w = W(), d = w.defNamed(id, 'Qto_WallBaseQuantities'), out = {}; for (const h of d?.line.Quantities || []) { const q = w.api.GetLine(w.mid, h.value, false); out[val(q.Name)] = Number(val(q.VolumeValue ?? q.AreaValue ?? q.LengthValue)); } return out; };
  const beams = () => { try { return ids(ed.api, ed.mid, 'IFCBEAM'); } catch (e) { return []; } };
  const refuse = (fn) => { try { fn(); return null; } catch (e) { return e.key || e.message; } };
  /** The wall's drawn mesh: its volume by the divergence theorem and how many edges are not shared by two triangles. */
  const mesh = (id) => {
    const fm = ed.api.GetFlatMesh(ed.mid, id);
    let vol = 0; const edges = new Map();
    for (let i = 0; i < fm.geometries.size(); i++) {
      const pg = fm.geometries.get(i), g = ed.api.GetGeometry(ed.mid, pg.geometryExpressID), M = pg.flatTransformation;
      const v = ed.api.GetVertexArray(g.GetVertexData(), g.GetVertexDataSize()), ix = ed.api.GetIndexArray(g.GetIndexData(), g.GetIndexDataSize());
      const at = (k) => { const x = v[k * 6], y = v[k * 6 + 1], z = v[k * 6 + 2]; return [M[0] * x + M[4] * y + M[8] * z + M[12], M[1] * x + M[5] * y + M[9] * z + M[13], M[2] * x + M[6] * y + M[10] * z + M[14]]; };
      const key = (p) => p.map((c) => Math.round(c * 1e4)).join(',');
      for (let t = 0; t < ix.length; t += 3) {
        const a = at(ix[t]), b = at(ix[t + 1]), c = at(ix[t + 2]);
        vol += (a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
        const k = [key(a), key(b), key(c)];
        for (let j = 0; j < 3; j++) { const p = k[j], q = k[(j + 1) % 3]; if (p === q) continue; const f = p < q ? p + '|' + q : q + '|' + p; edges.set(f, (edges.get(f) || 0) + (p < q ? 1 : -1)); }
      }
    }
    return { vol: Math.abs(vol), open: [...edges.values()].filter((n) => n !== 0).length };
  };

  console.log('== a half-round opening in a 5000 × 200 × 3000 wall');
  ed.modelChange(OPS.drawWalls({ storey: snap().levels[0].guid, segs: [{ a: [0, 0], b: [5000, 0] }], typeKey: 'concrete-200', height: 3000 }));
  let g = walls()[0];
  ed.modelChange(SH.addWallOpening({ wall: g.guid, offset: 2000, width: 1000, height: 2100, sill: 0 }));
  let o = holes()[0];
  ok(o.head === null && o.reveal === null && o.lintel === null && o.kind === 'wallopening', 'a new opening is flat, as before');
  ok(near(qto(g.id).NetSideArea, 15 - 2.1), 'net side area less the rectangle', qto(g.id).NetSideArea);
  const n0 = ed.changes.length;
  ed.modelChange(SH.changeWallOpening(o.guid, { head: { kind: 'halfround' } }));
  ok(ed.changes.length === n0 + 1, 'one undo step');
  o = holes()[0];
  ok(o.head?.kind === 'halfround' && near(o.width, 1000, 0.01) && near(o.offset, 2000, 0.01), 'stored on the opening; width and place unchanged', JSON.stringify(o.head));
  const hr = (1600000 + Math.PI * 125000) / 1e6;
  ok(near(qto(g.id).NetSideArea, 15 - hr, 2e-6), 'net side area less the true area', qto(g.id).NetSideArea);
  ok(near(qto(g.id).NetVolume, 3 - hr * 0.2, 2e-6), 'net volume too', qto(g.id).NetVolume);
  let m = mesh(g.id);
  ok(m.open === 0, 'the cut wall mesh is closed', m.open);
  ok(near(m.vol, 3 - hr * 0.2, 0.002), 'and has the round hole in it (volume)', m.vol);
  const row = () => PLAN.wallPieces(g, [[0, 100], [0, -100], [5000, -100], [5000, 100]], holes(), 1200);
  const gap = (z) => { const p = PLAN.wallPieces(g, [[0, 100], [0, -100], [5000, -100], [5000, 100]], holes(), z); return p.length === 2 ? Math.min(...p[1].map((q) => q[0])) - Math.max(...p[0].map((q) => q[0])) : 0; };
  ok(row().length === 2 && near(gap(1200), 1000, 0.01) && near(gap(1900), 800, 0.01), 'the plan gap: full width below the springing, the chord above it', gap(1200) + ' / ' + gap(1900));
  const sm = SEC.sectionModel(W(), g.storey);
  ok(sm.openings.some((x) => x.guid === o.guid && x.head?.kind === 'halfround'), 'sections and elevations are given the opening');
  const edges = SEC.wallSurfaceEdges(sm.walls[0], sm.openings);
  ok(edges.some((e) => e.some((p) => near(p[0], 2500, 0.01) && near(p[2], 2100, 0.01))), 'the elevation outline reaches the crown of the arch');
  const cutAt = (x) => SEC.wallSectionGraphics({ cuts: [], bounds: null }, sm.walls, sm.openings, null, { dir: [1, 0], cut: { o: [x, 0] } }).cuts[0].loops.map((l) => [Math.min(...l.map((q) => q[1])), Math.max(...l.map((q) => q[1]))]);
  ok(near(cutAt(2100)[0][0], 1900, 0.01) && near(cutAt(2500)[0][0], 2100, 0.01), 'a section starts the wall where the head is', JSON.stringify(cutAt(2100)));

  console.log('== arch, rounded, circle');
  ed.modelChange(SH.changeWallOpening(o.guid, { head: { kind: 'arch', rise: 200 } }));
  ok(near(qto(g.id).NetSideArea, 15 - cases[1][4] / 1e6, 2e-6) && holes()[0].head.rise === 200, 'arch rise 200', qto(g.id).NetSideArea);
  ok(refuse(() => ed.modelChange(SH.changeWallOpening(o.guid, { head: { kind: 'arch', rise: 600 } }))) === 'wshape.err.rise' && holes()[0].head.rise === 200, 'a rise over half the width is refused and nothing changes');
  ok(refuse(() => ed.modelChange(SH.changeWallOpening(o.guid, { width: 300 }))) === 'wshape.err.rise', 'nor can the width shrink under the rise');
  ed.modelChange(SH.changeWallOpening(o.guid, { head: { kind: 'rounded', radius: 150 } }));
  ok(near(qto(g.id).NetSideArea, 15 - cases[3][4] / 1e6, 2e-6) && mesh(g.id).open === 0, 'rounded corners 150', qto(g.id).NetSideArea);
  ed.modelChange(SH.changeWallOpening(o.guid, { head: { kind: 'circle', dia: 800 } }));
  o = holes()[0];
  ok(near(o.width, 800, 0.01) && near(o.height, 800, 0.01) && near(o.offset, 2100, 0.01) && near(o.sill, 650, 0.01), 'a circle 800 keeps the centre', JSON.stringify([o.offset, o.sill, o.width]));
  ok(near(qto(g.id).NetSideArea, 15 - Math.PI * 0.16, 2e-6) && mesh(g.id).open === 0, 'circle area, closed mesh', qto(g.id).NetSideArea);
  ok(refuse(() => ed.modelChange(SH.changeWallOpening(o.guid, { lintel: { height: 200, bearing: 150, material: '' } }))) === 'wshape.err.lintelcircle', 'no lintel for a circle');
  ed.undo(); ed.undo();
  ok(holes()[0].head?.kind === 'arch', 'undo goes back head by head', JSON.stringify(holes()[0].head));

  console.log('== reveal and lintel');
  ed.modelChange(SH.changeWallOpening(o.guid, { head: { kind: 'halfround' }, reveal: { finish: 'Plaster', depth: null }, lintel: { height: 200, bearing: 150, material: 'Concrete' } }));
  o = holes()[0];
  ok(o.reveal?.finish === 'Plaster' && o.reveal.depth === null && o.lintel?.height === 200 && o.lintel.bearing === 150 && o.lintel.material === 'Concrete', 'reveal and lintel stored', JSON.stringify([o.reveal, o.lintel]));
  ok(beams().length === 1, 'the lintel is a beam', beams().length);
  const bb = () => { const fm = ed.api.GetFlatMesh(ed.mid, beams()[0]), r = [[1e9, -1e9], [1e9, -1e9], [1e9, -1e9]]; for (let i = 0; i < fm.geometries.size(); i++) { const pg = fm.geometries.get(i), gg = ed.api.GetGeometry(ed.mid, pg.geometryExpressID), M = pg.flatTransformation, v = ed.api.GetVertexArray(gg.GetVertexData(), gg.GetVertexDataSize()); for (let k = 0; k < v.length; k += 6) for (let j = 0; j < 3; j++) { const c = M[j] * v[k] + M[4 + j] * v[k + 1] + M[8 + j] * v[k + 2] + M[12 + j]; r[j][0] = Math.min(r[j][0], c); r[j][1] = Math.max(r[j][1], c); } } return r; };
  const size = bb().map((r) => r[1] - r[0]).sort((a, b) => a - b);
  ok(near(size[2], 1.3, 1e-3) && near(size[1], 0.202, 1e-3) && near(size[0], 0.2, 1e-3), 'lintel 1300 long, 200 high, through the wall', JSON.stringify(size));
  const sm2 = SEC.sectionModel(W(), g.storey), l2 = SEC.wallSectionGraphics({ cuts: [], bounds: null }, sm2.walls, sm2.openings, null, { dir: [1, 0], cut: { o: [2500, 0] } }).cuts[0].loops.map((l) => Math.min(...l.map((q) => q[1])));
  ok(l2.length === 1 && near(l2[0], 2300, 0.01), 'in section the wall starts again above the lintel', JSON.stringify(l2));
  ok(refuse(() => ed.modelChange(SH.changeWallOpening(o.guid, { offset: 50 }))) === 'wshape.err.lintelends', 'the lintel must fit between the wall ends');
  ok(refuse(() => ed.modelChange(SH.changeWallOpening(o.guid, { lintel: { height: 1000, bearing: 150 } }))) === 'wshape.err.lintelhigh', 'and under the wall top');
  ok(refuse(() => ed.modelChange(SH.changeWallOpening(o.guid, { reveal: { finish: 'Plaster', depth: 300 } }))) === 'wshape.err.revealdepth', 'a reveal no deeper than the wall');
  ed.modelChange(SH.changeWallOpening(o.guid, { offset: 2200 }));
  ok(beams().length === 1 && near(holes()[0].offset, 2200, 0.01), 'moving the opening keeps one lintel');

  console.log('== IFC saved and opened again');
  const bytes = ed.api.SaveModel(ed.mid);
  const text = new TextDecoder().decode(bytes);
  ok(/IFCINDEXEDPOLYCURVE\(.*IFCARCINDEX/.test(text), 'the opening is written with a true arc');
  ed = await boot(bytes);
  o = holes()[0]; g = walls()[0];
  ok(o.head?.kind === 'halfround' && o.reveal?.finish === 'Plaster' && o.lintel?.material === 'Concrete' && near(o.offset, 2200, 0.01), 'head, reveal and lintel read back', JSON.stringify([o.head, o.reveal, o.lintel]));
  m = mesh(g.id);
  ok(m.open === 0 && near(m.vol, 3 - hr * 0.2, 0.002), 'and the hole is still round', m.vol);

  console.log('== the lintel goes with its opening');
  ed.modelChange(SH.removeWallOpenings([o.guid]));
  ok(holes().length === 0 && beams().length === 0, 'removing the opening removes the lintel', beams().length);
  ed.undo();
  ok(holes().length === 1 && beams().length === 1, 'undo brings both back');
  ed.modelChange(OPS.removeElements({ walls: [g.guid] }));
  ok(beams().length === 0, 'deleting the wall leaves no lintel', beams().length);
  ed.undo();

  console.log('== change to door, window and back');
  g = walls()[0]; o = holes()[0];
  let k = ed.changes.length;
  ed.modelChange(SH.openingToElement(o.guid, 'door'));
  let d = snap().openings[0];
  ok(ed.changes.length === k + 1 && holes().length === 0 && d?.kind === 'door' && near(d.width, 1000, 0.01) && near(d.height, 2100, 0.01) && near(d.offset, 2200, 0.01), 'a door of 1000 × 2100 where the opening was, one step', JSON.stringify(d && [d.width, d.height, d.offset]));
  ok(beams().length === 0 && near(qto(g.id).NetSideArea, 15 - 2.1, 2e-6), 'flat head; the lintel is gone', qto(g.id).NetSideArea);
  ed.undo();
  ok(snap().openings.length === 0 && holes()[0]?.head?.kind === 'halfround' && beams().length === 1, 'undo: the round opening with its lintel');
  ed.redo();
  d = snap().openings[0];
  k = ed.changes.length;
  ed.modelChange(SH.elementsToOpenings([d.guid]));
  o = holes()[0];
  ok(ed.changes.length === k + 1 && snap().openings.length === 0 && near(o.width, 1000, 0.01) && near(o.height, 2100, 0.01) && near(o.offset, 2200, 0.01) && !o.head, 'door to opening: the hole stays', JSON.stringify(o && [o.width, o.height, o.offset]));
  ed.modelChange(SH.openingToElement(o.guid, 'window'));
  ok(snap().openings[0]?.kind === 'window' && holes().length === 0, 'opening to window');

  console.log('== wall thickness and copies');
  ed.undo();
  ed.modelChange(SH.changeWallOpening(holes()[0].guid, { head: { kind: 'halfround' }, lintel: { height: 200, bearing: 150, material: '' } }));
  g = walls()[0];
  ed.modelChange(OPS.changeWall(g.guid, { typeKey: 'ext-300' }));
  g = walls()[0];
  if (near(g.t, 300, 0.01)) {
    m = mesh(g.id);
    ok(near(m.vol, (15 - hr) * 0.3, 0.003), 'a thicker wall: the round cut still goes through', m.vol);
    ok(near(bb().map((r) => r[1] - r[0]).sort((a, b) => a - b)[1], 0.302, 1e-3), 'and the lintel is as thick', JSON.stringify(bb()));
  } else console.log('  FAIL the wall did not take the 300 type, thickness ' + g.t);

  console.log('== an older file');
  const old = text.replace(/CadCraft_OpeningShape/g, 'Other_OpeningShape');
  ed = await boot(new TextEncoder().encode(old));
  ok(holes()[0].head === null && holes()[0].lintel === null, 'an opening without the new set reads as flat');

  console.log('== FX.1106: addWallOpening keeps the head, reveal and lintel it is given');
  ed = await boot(new TextEncoder().encode(N.newBuilding({ name: 'Heads2', levels: N.stackLevels(1, 3000, (i) => 'Level ' + (i + 1)), fileName: 'h2.ifc', now: new Date('2026-12-11T12:00:00Z') })));
  ed.modelChange(OPS.drawWalls({ storey: snap().levels[0].guid, segs: [{ a: [0, 0], b: [6000, 0] }], typeKey: 'concrete-200', height: 3000 }));
  g = walls()[0];
  const n1 = ed.changes.length;
  ed.modelChange(SH.addWallOpening({ wall: g.guid, offset: 500, width: 1000, height: 2100, sill: 0, head: { kind: 'arch', rise: 200 } }));
  ok(ed.changes.length === n1 + 1, 'one undo step for an opening made with a head');
  ok(holes()[0].head?.kind === 'arch' && holes()[0].head.rise === 200, 'an arched opening read back is arched (one call)', JSON.stringify(holes()[0].head));
  ed.modelChange(SH.addWallOpening({ wall: g.guid, offset: 2000, width: 800, height: 800, sill: 900, head: { kind: 'circle', dia: 800 } }));
  ok(holes().some((x) => x.head?.kind === 'circle'), 'a round opening read back is round (one call)');
  ed.modelChange(SH.addWallOpening({ wall: g.guid, offset: 3500, width: 1000, height: 2100, sill: 0, head: { kind: 'halfround' }, reveal: { finish: 'Plaster', depth: 20 }, lintel: { height: 200, bearing: 150, material: 'Concrete' } }));
  const h3 = holes().find((x) => x.offset === 3500);
  ok(h3?.head?.kind === 'halfround' && h3.reveal?.finish === 'Plaster' && h3.lintel?.height === 200, 'reveal and lintel given with it are kept too', JSON.stringify([h3?.head, h3?.reveal, h3?.lintel]));
  ok(refuse(() => ed.modelChange(SH.addWallOpening({ wall: g.guid, offset: 4800, width: 1000, height: 2100, sill: 0, head: { kind: 'arch', rise: 600 } }))) === 'wshape.err.rise', 'a head that does not fit is refused with the same message as a change');
  ok(holes().length === 3, 'and nothing is left behind by the refused one');

  console.log(bad ? 'opening heads: ' + bad + ' FAILED' : 'opening heads: all passed');
  return bad ? 1 : 0;
}
