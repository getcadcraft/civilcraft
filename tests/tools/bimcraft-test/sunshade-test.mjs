/* SPDX-License-Identifier: Apache-2.0 */
/**
 * `node bin/test-bimcraft.mjs --sunshade` (0.13 MW.113): the noon sun, the projection for full shade, the solids and plan outline
 * (sunshade.js), and a window that carries one in a model (pset, body, schedule row, save and reopen, other windows untouched).
 */
import path from 'node:path';

export async function sunshadeMode({ APP, WebIFC, IfcModel, quiet }) {
  const code = await (async () => {
  let bad = 0, good = 0;
  const ok = (c, label, d = '') => { if (c) good++; else bad++; console.log((c ? '  ok   ' : '  FAIL ') + label + (!c && d !== '' ? ' (' + JSON.stringify(d).slice(0, 400) + ')' : '')); };
  const near = (a, b, e = 0.01) => Math.abs(a - b) <= e;
  const imp = (f) => import(path.join(APP, f));
  const S = await imp('sunshade.js');

  console.log('== MW.113 (a): the noon sun');
  const n40 = S.noonSun({ lat: 40, lon: -105 });
  ok(n40.month === 6 && n40.day === 21 && near(n40.altitude, 73.4, 0.3) && near(n40.azimuth, 180, 0.5), 'lat 40: 21 June, altitude 73.4, due south', n40);
  const s34 = S.noonSun({ lat: -33.9, lon: 151.2 });
  ok(s34.month === 12 && near(s34.altitude, 79.5, 0.3) && (near(s34.azimuth, 0, 0.5) || near(s34.azimuth, 360, 0.5)), 'lat -33.9: 21 December, altitude 79.5, due north', s34);
  const e0 = S.noonSun({ lat: 0, lon: 10 });
  ok(near(e0.altitude, 90 - 23.44, 0.3) && e0.hemisphere === 'north', 'lat 0: 66.6 high, counted north', e0);
  for (const lat of [10, 25, 40, 55, -10, -34, -50]) { const q = S.noonSun({ lat, lon: 20 }), sign = lat >= 0 ? 1 : -1; ok(near(q.altitude, 90 - Math.abs(lat - 23.44 * sign), 0.3), 'altitude = 90 - |lat - 23.44 sign| at ' + lat, q.altitude); }

  console.log('== MW.113 (b): the projection');
  const win = { width: 1200, height: 1200, face: 'left' };
  const wallE = { a: [0, 0], b: [5000, 0] };   // runs east; left = north, right = south
  const south = S.wallOutAzimuth(wallE, 'right', { lat: 40 });
  ok(near(south, 180, 1e-6), 'outer face on the right of an east-running wall looks south', south);
  ok(near(S.wallOutAzimuth(wallE, 'left', { lat: 40 }), 0, 1e-6), 'the left face looks north');
  const cn = { kind: 'canopy', projection: 600, above: 100 };
  const r = S.needed(cn, win, n40, south);
  ok(r.lit && near(r.projection, 387, 2) && r.fill === 390 && r.reaches === true, 'canopy: 1300 / tan(73.4) = 388, filled as 390; 600 reaches', r);
  ok(S.needed({ ...cn, projection: 200 }, win, n40, south).reaches === false, '200 does not reach');
  ok(S.needed({ ...cn, projection: 388 }, win, n40, south).reaches === true, '1 mm slack');
  const p45 = S.needed(cn, win, n40, 180 - 45);
  ok(near(p45.gamma, 45, 0.6) && near(p45.projection, 274, 1.5) && p45.fill === 280, 'wall turned 45 east of south: gamma 45, 274 -> 280 (less is needed)', p45);
  ok(S.needed(cn, win, n40, 0).why === 'not-lit' && S.needed(cn, win, n40, 0).lit === false, 'a north wall at lat 40: not lit');
  const turned = { lat: 40, north: [1, 0] };   // north turned to +X: the east-running wall now looks... its right (-Y) is west of north-at-+X? check by azimuth
  const az90 = S.wallOutAzimuth(wallE, 'right', turned);
  ok(near(az90, 270, 1e-6) || near(az90, 90, 1e-6), 'project north turned 90: the same wall looks east or west', az90);
  const east = S.needed(cn, win, n40, 90);
  ok(near(east.gamma, 90, 0.6) || near(east.gamma, -90, 0.6), 'an east wall: gamma 90') ; ok(east.lit === false && east.why === 'not-lit', 'an east wall is not lit (gamma 90)', east);
  const lv = S.needed({ kind: 'louvres', blade: 150, spacing: 150, tilt: 0 }, win, n40, south);
  ok(near(lv.blade, 44.8, 0.5) && lv.fill === 50 && lv.reaches === true, 'louvres spacing 150: blade 45 (fill 50)', lv);
  const lt = S.needed({ kind: 'louvres', blade: 30, spacing: 150, tilt: 30 }, win, n40, south);
  const want = 150 / (Math.cos(30 * Math.PI / 180) * Math.tan(73.4 * Math.PI / 180) + 0.5);
  ok(near(lt.blade, want, 0.6) && lt.reaches === false, 'louvres tilt 30: spacing / (cos tau tan p + sin tau)', [lt.blade, want]);
  const fn = S.needed({ kind: 'fins' }, win, n40, south);
  ok(fn.why === 'fins' && fn.projection === undefined && fn.fill === undefined, 'fins: nothing worked out', fn);
  ok(S.needed(null, win, n40, south).why === 'none', 'no shade: none');
  const sy = S.needed(cn, win, s34, S.wallOutAzimuth(wallE, 'left', { lat: -34 }));
  ok(sy.lit === true, 'lat -34: the north wall works out', sy);
  ok(S.needed(cn, win, s34, S.wallOutAzimuth(wallE, 'right', { lat: -34 })).why === 'not-lit', 'lat -34: the south wall is not in the sun');

  console.log('== MW.113 (c): cleanShade');
  ok(S.cleanShade(null) === null && S.cleanShade({ kind: 'none' }) === null && S.cleanShade({ kind: 'awning' }) === null, 'none / unknown kind: null');
  const c1 = S.cleanShade({ kind: 'canopy' });
  ok(c1.projection === 600 && c1.thickness === 100 && c1.above === 100 && c1.past === 150, 'canopy starting figures', c1);
  ok(S.cleanShade({ kind: 'canopy', projection: -5 }).projection === 600 && S.cleanShade({ kind: 'canopy', projection: 10000 }).projection === 600 && S.cleanShade({ kind: 'canopy', projection: 'x' }).projection === 600, 'canopy: <=0, >=10 m, text fall back');
  ok(S.cleanShade({ kind: 'canopy', projection: 9999 }).projection === 9999, '9999 allowed');
  ok(S.cleanShade({ kind: 'fins', count: 1 }).count === 2 && S.cleanShade({ kind: 'fins', count: 51 }).count === 2 && S.cleanShade({ kind: 'fins', count: 50 }).count === 50, 'fins: count 2..50');
  ok(S.cleanShade({ kind: 'louvres', tilt: 61 }).tilt === 0 && S.cleanShade({ kind: 'louvres', tilt: 60 }).tilt === 60 && S.cleanShade({ kind: 'louvres', tilt: -1 }).tilt === 0, 'louvres: tilt 0..60');
  ok(S.cleanShade({ kind: 'louvres', latitude: 91 }).latitude === undefined && S.cleanShade({ kind: 'louvres', latitude: -34 }).latitude === -34, 'latitude within 90');
  const im = S.SHADE_DEFAULTS(true);
  ok(Object.values(im.canopy).every((v) => Math.abs(v / 25.4 - Math.round(v / 25.4)) < 1e-9), 'imperial canopy figures are whole inches');

  console.log('== MW.113 (d): solids and plan');
  const wall = { t: 300 };
  const cs = S.shadeSolids({ kind: 'canopy', projection: 600 }, win, wall);
  ok(cs.length === 1 && near(cs[0].box[0], -150) && near(cs[0].box[3], 1350) && near(cs[0].box[1], 150) && near(cs[0].box[4], 750) && near(cs[0].box[2], 1300) && near(cs[0].box[5], 1400), 'canopy: one slab, width + 2 x past, from the outer face out by 600, underside at head + 100', cs[0]?.box);
  const csr = S.shadeSolids({ kind: 'canopy', projection: 600 }, { ...win, face: 'right' }, wall);
  ok(near(csr[0].box[1], -750) && near(csr[0].box[4], -150), 'face right: the slab goes to -y');
  const fs = S.shadeSolids({ kind: 'fins', count: 2, depth: 400, thickness: 50 }, win, wall);
  ok(fs.length === 2 && near(fs[0].box[3], 0) && near(fs[1].box[0], 1200) && fs.every((f) => near(f.box[2], 0) && near(f.box[5], 1200) && near(f.box[4], 550)), 'two fins outside the jambs, the window high, 400 deep', fs.map((f) => f.box));
  ok(S.shadeSolids({ kind: 'fins', count: 5 }, win, wall).length === 5, 'five fins');
  const ls = S.shadeSolids({ kind: 'louvres', spacing: 150, blade: 150 }, win, wall);
  ok(ls.filter((b) => b.part === 'blade').length === 8 && ls.filter((b) => b.part === 'rail').length === 2, 'louvres: 8 blades over 1200 at 150 + 2 rails', ls.map((b) => b.part));
  const b0 = ls.find((b) => b.part === 'blade');
  ok(near(b0.box[1], 250) && near(b0.box[4], 400) && near(b0.box[2] + b0.box[5], 150, 1), 'blade 100 off the outer face, 150 deep', b0.box);
  const lt2 = S.shadeSolids({ kind: 'louvres', spacing: 150, blade: 150, tilt: 30 }, win, wall).find((b) => b.part === 'blade');
  ok(lt2.box[5] - lt2.box[2] > 70 && lt2.box[4] - lt2.box[1] < 150, 'a tilted blade is taller and shorter in plan', lt2.box);
  const pl = S.shadePlan({ kind: 'canopy', projection: 600 }, { ...win, offset: 1000 }, wall);
  ok(pl.length === 1 && near(pl[0][0][0], 850) && near(pl[0][0][1], 150) && near(pl[0][2][1], 750), 'plan: one outline outside the wall', pl);
  ok(S.shadePlan(null, win, wall).length === 0 && S.shadeSolids(null, win, wall).length === 0, 'no shade, nothing');

  // ---------------------------------------------------------------------------------------------------- the model
  console.log('== MW.113 (e): a window in a model');
  const N = await imp('new-model.js'), OPS = await imp('model-ops.js'), MO = await imp('model-openings.js'), MW = await imp('model-walls.js');
  const { ModelWriter } = await imp('model-write.js'), { IfcEditor } = await imp('ifc-edit.js'), { openingSymbol } = MO;
  const text = N.newBuilding({ name: 'Shade', levels: N.stackLevels(1, 3000, (i) => 'Level ' + (i + 1)), fileName: 's.ifc', now: new Date('2026-12-04T12:00:00Z') });
  const engine = await quiet(IfcModel.create)(WebIFC, null);
  await quiet((b) => engine.load(b))(new TextEncoder().encode(text));
  const ed = new IfcEditor(WebIFC, engine);
  let snap = OPS.snapshotModel(ed);
  const L1 = snap.levels[0].guid, tk = MW.typeAt('int-2x4', 200);
  ed.modelChange(OPS.drawWalls({ storey: L1, segs: [{ a: [0, 0], b: [5000, 0] }, { a: [5000, 0], b: [5000, 4000] }, { a: [5000, 4000], b: [0, 4000] }, { a: [0, 4000], b: [0, 0] }], typeKey: tk, height: 3000 }));
  snap = OPS.snapshotModel(ed);
  const swall = snap.walls.find((x) => Math.abs(x.a[1]) < 1 && Math.abs(x.b[1]) < 1);
  ok(snap.site === null, 'a new model has no place: snapshot.site is null');
  ed.modelChange(OPS.placeOpening({ wall: swall.guid, typeKey: 'win-fixed', offset: 1900, width: 1200, height: 1200, sill: 900, face: 'right' }), { label: 'Window', verb: 'Placed' });
  ed.modelChange(OPS.placeOpening({ wall: swall.guid, typeKey: 'win-fixed', offset: 3600, width: 800, height: 1000, sill: 900, face: 'right' }), { label: 'Window', verb: 'Placed' });
  const mw = () => new ModelWriter(ed.W, ed.api, ed.mid);
  const wins = () => MO.readOpenings(mw()).filter((o) => o.kind === 'window').sort((a, b) => a.offset - b.offset);
  const bodyN = (g) => { const w = mw(); return w.bodyItemsOf(w.byGuid(g)).length; };
  const w0 = wins();
  ok(w0.length === 2 && w0.every((o) => o.shade === null), 'two windows, no sunshade');
  const body0 = bodyN(w0[0].guid), src0 = new TextDecoder().decode(ed.save());
  ok(!/CadCraft_Sunshade/.test(src0), 'no CadCraft_Sunshade in the file until one is set');
  const sym0 = openingSymbol(w0[0], swall).dashed.length;
  ed.modelChange(OPS.changeOpening(w0[0].guid, { shade: { kind: 'canopy', projection: 390, latitude: 40 } }), { label: 'Window', verb: 'Changed' });
  let a = wins()[0];
  ok(a.shade && a.shade.kind === 'canopy' && Math.abs(a.shade.projection - 390) < 0.01 && a.shade.latitude === 40 && a.shade.past === 150, 'canopy set: read back with its figures and latitude', a.shade);
  ok(bodyN(a.guid) === body0 + 1, 'the body has one more solid (the slab)', [body0, bodyN(a.guid)]);
  ok(wins()[1].shade === null, 'the other window is untouched');
  ok(openingSymbol(a, swall).dashed.length === sym0 + 4, 'plan: four dashed lines for the slab outline', openingSymbol(a, swall).dashed.length - sym0);
  const sy2 = openingSymbol(a, swall).dashed.slice(-4).flat().filter((_, i) => i % 2 === 1);
  ok(sy2.every((y) => y <= -99.9 && y > -800), 'the outline is on the outside (right, -y) of the wall', sy2);
  ed.modelChange(OPS.changeOpening(a.guid, { width: 1500, offset: 1500 }));
  a = wins()[0];
  ok(near(a.width, 1500) && a.shade && bodyN(a.guid) === body0 + 1, 'resize: the sunshade stays', a.shade);
  ed.modelChange(OPS.changeOpening(a.guid, { shade: { kind: 'louvres', spacing: 150, blade: 50, tilt: 20 } }));
  a = wins()[0];
  ok(a.shade.kind === 'louvres' && a.shade.projection === undefined && bodyN(a.guid) === body0 + 8 + 2, 'switch to louvres: 8 blades + 2 rails, no stale canopy figures', [a.shade, bodyN(a.guid)]);
  ed.modelChange(OPS.changeOpening(a.guid, { shade: { kind: 'fins', count: 3 } }));
  a = wins()[0];
  ok(a.shade.kind === 'fins' && a.shade.count === 3 && bodyN(a.guid) === body0 + 3, 'fins: three plates', [a.shade, bodyN(a.guid)]);
  ed.undo();
  ok(wins()[0].shade.kind === 'louvres', 'one undo: back to louvres');
  ed.redo(); ed.undo(); ed.undo();
  a = wins()[0];
  ok(a.shade && a.shade.kind === 'canopy' && Math.abs(a.shade.projection - 390) < 0.01, 'undo back through the changes: the first canopy');
  ed.modelChange(OPS.changeOpening(a.guid, { shade: { kind: 'canopy', projection: 420, latitude: 40 } }));
  const src1 = new TextDecoder().decode(ed.save());
  ok(/CadCraft_Sunshade/.test(src1), 'the pset is written');
  const e2 = await quiet(IfcModel.create)(WebIFC, null);
  await quiet((b) => e2.load(b))(ed.save());
  const ed2 = new IfcEditor(WebIFC, e2), w2 = new ModelWriter(ed2.W, ed2.api, ed2.mid);
  const back = MO.readOpenings(w2).filter((o) => o.kind === 'window').sort((p, q) => p.offset - q.offset);
  ok(back[0].shade && back[0].shade.kind === 'canopy' && Math.abs(back[0].shade.projection - 420) < 0.01 && back[0].shade.latitude === 40 && back[1].shade === null, 'save and reopen: kind, size and latitude are back; the other window has none', back.map((o) => o.shade));
  ed.modelChange(OPS.changeOpening(a.guid, { shade: null }));
  ok(wins()[0].shade === null && bodyN(wins()[0].guid) === body0 && !/CadCraft_Sunshade/.test(new TextDecoder().decode(ed.save())), 'None: the set and the solid are gone');
  ed.undo();
  ok(wins()[0].shade?.kind === 'canopy', 'undo of None brings it back');
  ed.modelChange(OPS.removeOpenings([a.guid]));
  ok(wins().length === 1, 'the window deleted (its sunshade is its own body, so it goes too)');

  if (!quiet) console.log(`\n${good} ok, ${bad} failed`);
  return bad ? 1 : 0;
  })();
  return code;
}
