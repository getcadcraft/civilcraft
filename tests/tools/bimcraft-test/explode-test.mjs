/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test. MW.346 (0.14): the exploded view. Run: node bin/test-bimcraft.mjs --explode
 * explode.js on a three-storey fixture (roof, a stair that spans storeys, outer and inner walls, a door and a window), the slider at 0,
 * the text kept with a saved 3D view (written to an IFC and read back), and the editor's lock: nothing is written while exploded. */
import path from 'node:path';

export async function explodeMode({ APP, WebIFC, IfcModel, quiet }) {
  let good = 0, bad = 0;
  const ok = (c, m, d = '') => { if (c) good++; else { bad++; console.log('  FAIL ' + m + (d ? ' (' + d + ')' : '')); } };
  const E = await import(path.join(APP, 'explode.js'));
  const V = await import(path.join(APP, 'views-bim.js'));
  console.log('== The offsets');
  const storeys = [{ id: 10, elevation: 0 }, { id: 20, elevation: 3 }, { id: 30, elevation: 6 }];
  const steps = E.storeySteps(storeys);
  ok(steps.get(10) === 0 && steps.get(20) === 1 && steps.get(30) === 2, 'ground floor 0, then one step per storey');
  ok(E.storeySteps([{ id: 1, elevation: -3 }, { id: 2, elevation: 0 }, { id: 3, elevation: 3 }]).get(1) === -1, 'a basement goes down a step');
  ok(E.defaultGap(storeys) === 3 && E.defaultGap([{ id: 1, elevation: 0 }]) === 3, 'the default gap is one storey height');
  const top = 2, S = { pct: 100, gap: 3, walls: false, wallOut: 1.5 };
  ok(E.explodeOffset(0, null, top, S).join() === '0,0,0', 'the ground floor stays');
  ok(E.explodeOffset(1, null, top, S).join() === '0,3,0' && E.explodeOffset(2, null, top, S).join() === '0,6,0', 'upper storeys lift by step × gap');
  ok(E.explodeOffset(2, 'roof', top, S)[1] === 9, 'the roof goes one step above the top storey');
  ok(E.explodeOffset(1, null, top, { ...S, pct: 50 })[1] === 1.5, 'half the slider, half the lift');
  ok(E.explodeOffset(1, 'x+', top, S).join() === '0,3,0', 'outer walls stay put without Walls outwards');
  ok(E.explodeOffset(1, 'x+', top, { ...S, walls: true }).join() === '1.5,3,0' && E.explodeOffset(1, 'z-', top, { ...S, walls: true }).join() === '0,3,-1.5', 'Walls outwards moves them away from the middle');
  let allZero = true;
  for (const st of [0, 1, 2, -1]) for (const part of [null, 'roof', 'x-', 'x+', 'z-', 'z+']) for (const w of [false, true]) { const o = E.explodeOffset(st, part, top, { ...S, pct: 0, walls: w }); if (o[0] !== 0 || o[1] !== 0 || o[2] !== 0 || Object.is(o[0], -0) || Object.is(o[1], -0) || Object.is(o[2], -0)) allZero = false; }
  ok(allZero, 'slider 0 gives zero offsets, exactly');
  ok(E.explodeOffset(NaN, null, top, S).join() === '0,0,0', 'an element in no storey stays');
  const n = E.normSpec({ pct: 400, gap: -3, walls: 'yes', wallOut: 'x' });
  ok(n.pct === 100 && n.gap === 0.1 && n.walls === false && n.wallOut === 1.5, 'a bad saved spec is made safe', JSON.stringify(n));
  const rt = E.decodeSpec(E.encodeSpec({ pct: 62.5, gap: 3.2, walls: true, services: true, wallOut: 2 }));
  ok(rt && rt.pct === 62.5 && rt.gap === 3.2 && rt.walls && rt.services && rt.wallOut === 2, 'the saved text round trips');
  ok(E.decodeSpec('1 2 3') === null && E.decodeSpec('a b c d e') === null, 'text that is not a spec is refused');

  console.log('== Splitting the roof and the outer walls');
  // a 10 × 8 m footprint (viewer axes x, z; y up). One batch per storey × colour: walls and a door in 10, a stair in 10 (spanning), a roof in 30.
  const KB = 0;
  const box = (id, x0, y0, z0, x1, y1, z1) => ({ id, pos: [x0, y0, z0, x1, y0, z0, x1, y1, z0, x0, y1, z0, x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1] });
  const mk = (storey, els, color = [1, 1, 1, 1]) => {
    const positions = [], indices = [], triIds = [], e = { ids: [], t0: [], tn: [], v0: [], vn: [] };
    let v = 0, t = 0;
    for (const el of els) {
      positions.push(...el.pos);
      const f = [0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7];
      for (const i of f) indices.push(v + i);
      for (let k = 0; k < 4; k++) triIds.push(el.id);
      e.ids.push(el.id); e.t0.push(t); e.tn.push(4); e.v0.push(v); e.vn.push(8);
      v += 8; t += 4;
    }
    return { storey, space: false, color, positions: Float32Array.from(positions), normals: new Float32Array(positions.length), indices: Uint32Array.from(indices), triIds: Uint32Array.from(triIds), elems: { ids: Uint32Array.from(e.ids), t0: Uint32Array.from(e.t0), tn: Uint32Array.from(e.tn), v0: Uint32Array.from(e.v0), vn: Uint32Array.from(e.vn) } };
  };
  const classOf = new Map([[1, 'IfcWall'], [2, 'IfcWall'], [3, 'IfcWall'], [4, 'IfcWall'], [5, 'IfcWall'], [6, 'IfcDoor'], [7, 'IfcWindow'], [8, 'IfcStair'], [9, 'IfcRoof'], [10, 'IfcSlab']]);
  const b10 = mk(10, [
    box(1, 0, 0, 0, 10, 3, 0.3),      // south wall: outer, z-
    box(2, 0, 0, 7.7, 10, 3, 8),      // north wall: outer, z+
    box(3, 0, 0, 0, 0.3, 3, 8),       // west wall: outer, x-
    box(4, 9.7, 0, 0, 10, 3, 8),      // east wall: outer, x+
    box(5, 4, 0, 0.3, 4.15, 3, 7.7),  // inner wall
    box(6, 2, 0, -0.05, 3, 2.1, 0.35),// a door in the south wall
    box(7, 9.65, 1, 3, 10.05, 2.2, 4),// a window in the east wall
    box(8, 5, 0, 2, 6, 6, 3),         // a stair that spans storeys 10 to 20
  ]);
  const b30 = mk(30, [box(9, -0.5, 6, -0.5, 10.5, 8, 8.5), box(10, 0, 5.8, 0, 10, 6, 8)]);
  const out = E.splitForExplode([b10, b30], classOf, KB);
  const part = (id) => { for (const b of out) if (b.elems.ids.includes(id)) return b.part || ''; return '?'; };
  ok(part(1) === 'z-' && part(2) === 'z+' && part(3) === 'x-' && part(4) === 'x+', 'the four outer walls are on their sides', [1, 2, 3, 4].map(part).join());
  ok(part(5) === '' && part(8) === '', 'an inner wall and a stair stay with their storey');
  ok(part(6) === 'z-' && part(7) === 'x+', 'a door and a window go with the outer wall they are in', part(6) + ' ' + part(7));
  ok(part(9) === 'roof' && part(10) === '', 'the roof is its own part, the slab under it is not');
  const nTri = (bs) => bs.reduce((s, b) => s + b.indices.length / 3, 0), nVert = (bs) => bs.reduce((s, b) => s + b.positions.length / 3, 0);
  ok(nTri(out) === nTri([b10, b30]) && nVert(out) === nVert([b10, b30]), 'nothing is lost in the split: every triangle and vertex is still drawn once');
  let good3 = true;
  for (const b of out) { for (let i = 0; i < b.indices.length; i++) if (b.indices[i] >= b.positions.length / 3) good3 = false; for (let i = 0; i < b.elems.ids.length; i++) for (let t = b.elems.t0[i]; t < b.elems.t0[i] + b.elems.tn[i]; t++) if (b.triIds[t] !== b.elems.ids[i]) good3 = false; }
  ok(good3, 'each new batch has valid indices and its triangles name their element');
  // the positions of an element are the same before and after the split
  const before = (id) => { const i = b10.elems.ids.indexOf(id); return Array.from(b10.positions.subarray(b10.elems.v0[i] * 3, (b10.elems.v0[i] + 8) * 3)).join(); };
  const after = (id) => { for (const b of out) { const i = b.elems.ids.indexOf(id); if (i >= 0) return Array.from(b.positions.subarray(b.elems.v0[i] * 3, (b.elems.v0[i] + 8) * 3)).join(); } };
  ok(before(3) === after(3) && before(7) === after(7), 'an element keeps its own vertices');
  ok(E.splitForExplode([mk(10, [box(5, 4, 0, 0.3, 4.15, 3, 7.7)])], new Map([[5, 'IfcColumn']]), 0).length === 1, 'a batch with none of these comes back as it was');
  ok(E.splitForExplode([b10], new Map([...classOf]), 5000).length === 1, 'keys are the keyBase plus the id (a second model)');

  console.log('== A saved 3D view keeps it');
  const N = await import(path.join(APP, 'new-model.js'));
  const { IfcEditor } = await import(path.join(APP, 'ifc-edit.js'));
  const src = N.newBuilding({ name: 'Explode', levels: N.stackLevels(3, 3000, (i) => 'Level ' + (i + 1)), fileName: 'x.ifc', now: new Date('2026-12-11T12:00:00Z') });
  const eng = await quiet(IfcModel.create)(WebIFC, null);
  await quiet((b) => eng.load(b))(new TextEncoder().encode(src));
  const ed = new IfcEditor(WebIFC, eng);
  const ex = { pct: 100, gap: 3, walls: true, services: false, wallOut: 1.5 };
  ed.modelChange(V.writeViewsOp({ views: [{ name: 'Exploded', pos: [1, 2, 3], dir: [0, 1, 0], fov: 50, explode: ex }, { name: 'Plain', pos: [0, 0, 5], dir: [0, 1, 0], fov: 50 }], walks: [] }), { label: 'v', keepLock: true });
  const back = V.readViews(ed.api, ed.mid).views;
  ok(back.length === 2 && back[0].name === 'Exploded' && back[0].explode?.pct === 100 && back[0].explode.walls === true && back[0].explode.wallOut === 1.5, 'the saved view comes back with its slider, gap and choices', JSON.stringify(back[0]));
  ok(back[1].explode === undefined, 'a view saved in place has no exploded view');
  const bytes = ed.save();
  const eng2 = await quiet(IfcModel.create)(WebIFC, null);
  await quiet((b) => eng2.load(b))(bytes);
  const ed2 = new IfcEditor(WebIFC, eng2);
  ok(V.readViews(ed2.api, ed2.mid).views[0].explode?.gap === 3, 'it survives save and reopen');
  ok(!!V.readViews(ed2.api, ed2.mid).views[1].name, 'the other views are unchanged');

  console.log('== The lock: nothing is written while the view is exploded');
  const before0 = Buffer.from(ed.save()), nChanges = ed.changes.length;
  ed.lock = 'locked';
  let r1 = '', r2 = '', r3 = '';
  try { ed.modelChange(() => ({ journal: [] })); } catch (e) { r1 = e.message + ':' + e.userFacing; }
  try { ed.removeElements([1]); } catch (e) { r2 = e.message + ':' + e.userFacing; }
  try { ed.placeItem({ name: 'x' }, {}); } catch (e) { r3 = e.message + ':' + e.userFacing; }
  ok(r1 === 'locked:true' && r2 === 'locked:true' && r3 === 'locked:true', 'a change, a delete and a placement are refused with the words for the person', [r1, r2, r3].join(' | '));
  ok(Buffer.compare(before0, Buffer.from(ed.save())) === 0 && ed.changes.length === nChanges, 'the model is byte-equal before and after, and the change list has not grown');
  ed.modelChange(V.writeViewsOp({ views: [{ name: 'Again', pos: [0, 0, 5], dir: [0, 1, 0], fov: 50, explode: ex }], walks: [] }), { label: 'v', keepLock: true });
  ok(V.readViews(ed.api, ed.mid).views[0].name === 'Again', 'saving a 3D view is still allowed');
  ed.lock = null;
  console.log(`explode: ${good} ok, ${bad} failed`);
  return { good, bad };
}
