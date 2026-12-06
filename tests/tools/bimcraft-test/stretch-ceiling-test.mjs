/* SPDX-License-Identifier: Apache-2.0 */
/**
 * `node bin/test-bimcraft.mjs --stretch` (MW.55): stretch-ceiling.js — strips, seams, direction rule, film to order, bars, corners, platforms, refusal;
 * and that the panel grid (ceilingPanels) gives what it gave.
 */
import path from 'node:path';

export async function stretchMode({ APP, WebIFC, IfcModel, quiet }) {
  const S = await import(path.join(APP, 'stretch-ceiling.js'));
  const G = await import(path.join(APP, 'ceiling-grid.js'));
  let pass = 0, fail = 0;
  const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' ' + JSON.stringify(d) : '')); } };
  const near = (a, b, e = 0.01) => Math.abs(a - b) <= e;
  const rect = (w, h, x = 0, y = 0) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
  console.log('== MW.55 stretch ceiling');
  ok(S.STRETCH_DEFAULTS.filmWidth === 3200 && S.STRETCH_DEFAULTS.shrink === 7 && S.STRETCH_DEFAULTS.barLength === 2500 && S.STRETCH_DEFAULTS.drop === 50, 'defaults');

  const a = S.stretchLayout(rect(5000, 4000), []);
  ok(a.strips.length === 2 && a.dir === 'v' && near(a.seamLength, 4000) && a.seams.length === 4, '5.00 x 4.00, film 3.20: 2 strips; tie on count, the shorter seam (4.00 m) wins: dir v', [a.dir, a.strips.length, a.seamLength]);
  const au = S.stretchLayout(rect(5000, 4000), [], { dir: 'u' });
  ok(au.strips.length === 2 && au.dir === 'u' && near(au.seamLength, 5000), 'forced u: 2 strips, a 5.00 m seam', [au.dir, au.seamLength]);
  ok(near(a.strips[0].width, 3200) && near(a.strips[1].width, 1800) && near(a.strips[0].length, 4000), 'strip widths 3.20 + 1.80, 4.00 long', a.strips.map((s) => [s.width, s.length]));
  ok(near(a.rectArea, 20e6, 1) && near(a.filmArea, 18.6e6, 1) && near(a.netArea, 20e6, 1), 'film to order = 20.00 m² of strip rectangles x (1 - 7 %) = 18.60 m²', [a.rectArea, a.filmArea]);
  ok(near(S.stretchLayout(rect(5000, 4000), [], { shrink: 0 }).filmArea, 20e6, 1) && near(S.stretchLayout(rect(5000, 4000), [], { shrink: 10 }).filmArea, 18e6, 1), 'shrink 0 and 10 %');
  ok(a.inside === 4 && a.outside === 0 && near(a.perimeter, 18000) && a.bars === 8, 'rectangle: perimeter 18.00 m, bars of 2.50 m = 8, 4 inside, 0 outside', [a.perimeter, a.bars, a.inside, a.outside]);
  ok(S.stretchLayout(rect(5000, 4000), [], { barLength: 3000 }).bars === 6 && S.stretchLayout(rect(5000, 4000), [], { barLength: 2250 }).bars === 8, 'bars: exact fit adds none (18/3 = 6), 18/2.25 = 8');

  const b = S.stretchLayout(rect(3000, 2500), []);
  ok(b.strips.length === 1 && b.seams.length === 0 && b.seamLength === 0 && near(b.strips[0].width, 2500) , '3.00 x 2.50: one strip, no seam', b.strips.length);
  ok(near(b.filmArea, 3000 * 2500 * 0.93, 1), 'one strip: 7.50 m² less 7 %');

  const L = [[0, 0], [5000, 0], [5000, 2000], [2000, 2000], [2000, 4000], [0, 4000]];
  const l = S.stretchLayout(L, []);
  ok(l.inside === 5 && l.outside === 1, 'L-shaped room: 5 inside, 1 outside', [l.inside, l.outside]);
  ok(near(l.netArea, 14e6, 1), 'L net area 14.00 m²', l.netArea);
  const Lcw = S.stretchLayout([...L].reverse(), []);
  ok(Lcw.inside === 5 && Lcw.outside === 1, 'the same L drawn the other way round gives the same corners');
  const col = S.stretchLayout(rect(5000, 4000), [rect(300, 300, 2350, 1850)]);
  ok(col.inside === 4 && col.outside === 4 && near(col.perimeter, 18000 + 1200) && col.bars === 8 && near(col.netArea, 20e6 - 90000, 1), 'a column adds 4 outside corners, its 1.20 m to the profile and comes off the area', [col.inside, col.outside, col.perimeter]);
  const colIn = S.stretchLayout(rect(5000, 4000), [rect(300, 300, 2350, 1850)], { dir: 'u' });
  ok(near(colIn.seamLength, 5000), 'a seam is cut to the outline less its holes', colIn.seamLength);
  const l2 = S.stretchLayout(L, [], { dir: 'u' });
  ok(l2.strips.length === 2 && near(l2.seamLength, 2000), 'L forced u: 2 strips (4.00 across); the seam at 3.20 m runs only 2.00 m, inside the narrow leg', [l2.strips.length, l2.seamLength]);
  const lv = S.stretchLayout(L, [], { dir: 'v' });
  ok(lv.strips.length === 2, 'L forced v: 2 strips', lv.strips.length);
  const rot = S.stretchLayout(rect(5000, 4000), [], { angle: 90 });
  ok(rot.strips.length === 2 && near(rot.seamLength, 4000), 'turned frame (90°): same counts');
  const wide = S.stretchLayout(rect(9000, 3200), []);
  ok(wide.strips.length === 1 && wide.dir === 'u' && wide.seamLength === 0, '9.00 x 3.20: one strip along the long side', [wide.dir, wide.strips.length]);

  // platforms
  const room = rect(5000, 4000), fx = [{ at: [1000, 1000] }, { at: [2500, 2000] }, { x: 4000, y: 3000 }];
  ok(S.platformsFor(room, [], fx).length === 3, 'three lights: 3 platforms');
  fx[1] = { at: [9000, 2000] };
  ok(S.platformsFor(room, [], fx).length === 2, 'one moved out of the room: 2');
  ok(S.platformsFor(room, [rect(300, 300, 900, 900)], fx).length === 1, 'one inside a column is not in the ceiling');
  ok(S.platformsFor([[0, 0]], [], fx).length === 0, 'no outline, no platforms');
  const DEV = { luminaire: { mount: 'ceiling' }, socket: { mount: 'wall' }, sensor: { mount: 'ceiling' } };
  ok(S.isPlatformDevice('luminaire', DEV) && S.isPlatformDevice('sensor', DEV) && !S.isPlatformDevice('socket', DEV) && !S.isPlatformDevice('nope', DEV), 'ceiling-hosted devices count, wall devices do not');

  // refusals
  ok(S.stretchLayout([[0, 0], [1, 1]], []) === null && S.stretchLayout([[0, 0], [1000, 0], [2000, 0]], []) === null && S.stretchLayout([[0, 0], [NaN, 0], [0, 5]], []) === null, 'degenerate outlines are refused');
  ok(S.stretchLayout(rect(5000, 4000), [], { filmWidth: 0 }) === null && S.stretchLayout(rect(5000, 4000), [], { filmWidth: -5 }) === null, 'film width 0 or negative is refused');
  ok(S.stretchLayout(null, []) === null, 'no outline is refused');

  // settings
  const sp = S.stretchSpecOf({ ceilingKind: 'stretch', filmWidth: 2000, shrink: 0, direction: 'u' });
  ok(sp.filmWidth === 2000 && sp.shrink === 0 && sp.barLength === 2500 && sp.dir === 'u' && S.stretchSpecOf({ ceilingKind: '' }) === null, 'stretchSpecOf: own settings, defaults for the rest, null for another ceiling');

  // the panel grid is as before
  const pn = G.ceilingPanels(rect(5000, 4000), [], { u: 600, v: 600, ox: 0, oy: 0, angle: 0 });
  ok(pn.full === 48 && pn.cut === 15 && pn.lines.length === 56 && pn.cuts.length === 60, 'panel grid unchanged (5 x 4 m, 600 x 600): 48 whole, 15 cut', [pn.full, pn.cut, pn.lines.length, pn.cuts.length]);
  const pq = G.ceilingPanels(rect(5000, 4000), [rect(300, 300, 2000, 1500)], { u: 600, v: 1200, ox: 100, oy: 50, angle: 15 });
  ok(pq.full === 13 && pq.cut === 30 && pq.lines.length === 64 && pq.cuts.length === 124, 'panel grid unchanged (hole, turned 15°): 13 whole, 30 cut', [pq.full, pq.cut, pq.lines.length, pq.cuts.length]);

  // ---- in a model: the kind in the file, Properties' numbers, the schedule, devices, save and reopen
  const fs = await import('node:fs');
  const { ModelWriter } = await import(path.join(APP, 'model-write.js'));
  const OPS = await import(path.join(APP, 'model-ops.js'));
  const { IfcEditor } = await import(path.join(APP, 'ifc-edit.js'));
  const N = await import(path.join(APP, 'new-model.js'));
  const I18 = await import(path.join(APP, 'i18n.js'));
  I18.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
  const QS = await import(path.join(APP, 'quantity-schedules.js'));
  const SR = await import(path.join(APP, 'stretch-read.js'));
  const EL = await import(path.join(APP, 'res-elec.js'));
  const SL = await import(path.join(APP, 'schedule-layouts.js'));
  const boot = async (bytes) => { const eng = await quiet(IfcModel.create)(WebIFC, null); await quiet((b) => eng.load(b))(bytes); return new IfcEditor(WebIFC, eng); };
  const ed = await boot(new TextEncoder().encode(N.newBuilding({ name: 'Stretch', levels: N.stackLevels(1, 3000, (i) => 'Level ' + (i + 1)), fileName: 's.ifc', now: new Date('2026-11-11T12:00:00Z') })));
  const [L1] = OPS.snapshotModel(ed).levels;
  const x1 = 5114.3, y1 = 4114.3;   // centre lines: the inside of the room is 5000 x 4000
  ed.modelChange(OPS.drawWalls({ storey: L1.guid, segs: [{ a: [0, 0], b: [x1, 0] }, { a: [x1, 0], b: [x1, y1] }, { a: [x1, y1], b: [0, y1] }, { a: [0, y1], b: [0, 0] }], typeKey: 'int-2x4', height: 2700 }));
  ed.modelChange(OPS.placeCeiling({ storey: L1.guid, seed: [2500, 2000], mode: 'room', height: 2700 }));
  const snapOf = () => OPS.snapshotModel(ed);
  const loopsFor = (id) => OPS.loopsOf(ed, id);
  const W = () => new ModelWriter(WebIFC, ed.api, ed.mid);
  let snap = snapOf(), ce = snap.derived.ceilings[0];
  ok(ce && ce.ceilingKind === '' && SR.stretchTakeoff(W(), snap, loopsFor).length === 0, 'a plain ceiling is not a stretch ceiling and is not listed');
  ed.modelChange(OPS.changeDerived([ce.guid], { ceilingKind: 'stretch' }));
  snap = snapOf(); ce = snap.derived.ceilings[0];
  let tk = SR.stretchTakeoff(W(), snap, loopsFor);
  ok(ce.ceilingKind === 'stretch' && tk.length === 1 && tk[0].lay, 'Kind stretch is read back');
  ok(tk[0].lay.strips.length === 2 && tk[0].lay.dir === 'v' && near(tk[0].lay.seamLength, 4000, 1) && tk[0].lay.inside === 4 && tk[0].lay.outside === 0 && tk[0].finished === 2700, 'in the model: 5.00 x 4.00 inside, 2 strips, a 4.00 m seam, 4 / 0 corners, finished height 2.70 m', [tk[0].lay.dir, tk[0].lay.seamLength, tk[0].lay.perimeter]);
  ed.modelChange(OPS.changeDerived([ce.guid], { direction: 'u', filmWidth: 3000, shrink: 5, barLength: 3000, drop: 80 }));
  snap = snapOf(); ce = snap.derived.ceilings[0]; tk = SR.stretchTakeoff(W(), snap, loopsFor);
  ok(ce.direction === 'u' && near(ce.filmWidth, 3000) && ce.shrink === 5 && near(ce.barLength, 3000) && near(ce.drop, 80) && tk[0].lay.dir === 'u' && near(tk[0].lay.seamLength, 5000, 1), 'settings kept: direction u, film 3000, shrink 5, bars 3000, drop 80', [ce.direction, ce.filmWidth, ce.shrink]);
  const rej = (ch) => { let k = ''; try { ed.modelChange(OPS.changeDerived([ce.guid], ch)); } catch (e) { k = e.key || e.message; } return k; };
  ok(rej({ filmWidth: 100 }) === 'model.err.ce.film' && rej({ shrink: 60 }) === 'model.err.ce.shrink' && rej({ direction: 'z' }) === 'model.err.ce.dir' && rej({ ceilingKind: 'foam' }) === 'model.err.ce.kind', 'bad film width, shrink, direction and kind are refused');
  ed.modelChange(OPS.changeDerived([ce.guid], { direction: '', filmWidth: 3200, shrink: 7, barLength: 2500, drop: 50 }));
  // lights: three, then one moved out
  const dv = [[1000, 1000], [2500, 2000], [4000, 3000]].map((at) => ({ level: L1.guid, kind: 'luminaire', at }));
  ed.modelChange(EL.placeDevices(dv));
  snap = snapOf(); tk = SR.stretchTakeoff(W(), snap, loopsFor);
  ok(tk[0].platforms === 3, 'three lights in the ceiling: 3 platforms', tk[0].platforms);
  const lights = EL.readDevices(W()).filter((d) => d.kind === 'luminaire');
  ed.modelChange(EL.changeDevice(lights[1].guid, { at: [9000, 2000] }));
  tk = SR.stretchTakeoff(W(), snapOf(), loopsFor);
  ok(tk[0].platforms === 2, 'move one out of the room: 2', tk[0].platforms);
  // the schedule
  const tt = I18.t;
  snap = snapOf(); tk = SR.stretchTakeoff(W(), snap, loopsFor);
  const sch = QS.quantitySchedules(snap, { floors: [], ceilings: [], stretch: tk, fmtLen: (mm) => (mm / 1000).toFixed(2), fmtArea: (mm2) => (mm2 / 1e6).toFixed(2), t: tt, unit: 'm', metric: true }).stretch;
  ok(sch.title === 'Stretch ceilings' && sch.head.length === 11 && sch.rows.length === 1 && sch.rows[0][2] === '2' && sch.rows[0][3] === '4.00' && sch.rows[0][4] === '18.60' && sch.rows[0][6] === '8' && sch.rows[0][7] === '4' && sch.rows[0][8] === '0' && sch.rows[0][9] === '2' && sch.rows[0][10] === '2.70', 'schedule row: 2 strips, 4.00 m seams, 18.60 m² film, 8 bars, 4 / 0 corners, 2 platforms, 2.70 m', sch.rows[0]);
  ok(sch.total[2] === '2' && sch.total[4] === '18.60' && sch.total[9] === '2' && sch.nums[0].length === 9 && SL.describeSchedule('stretch', sch, snap).cols.length === 11, 'totals and the sheet columns');
  ok(sch.rows[0][1].includes('') && QS.quantitySchedules(snap, { floors: [], ceilings: [], stretch: [], fmtLen: String, fmtArea: String, t: tt }).stretch.rows.length === 0, 'no stretch ceilings: an empty schedule');
  // save and reopen; the IFC holds the properties
  const ed2 = await boot(ed.save());
  const w2 = new ModelWriter(WebIFC, ed2.api, ed2.mid), s2 = OPS.snapshotModel(ed2), c2 = s2.derived.ceilings[0];
  const tk2 = SR.stretchTakeoff(w2, s2, (id) => OPS.loopsOf(ed2, id));
  ok(c2.ceilingKind === 'stretch' && near(c2.filmWidth, 3200) && c2.shrink === 7 && near(c2.barLength, 2500) && near(c2.drop, 50) && tk2.length === 1 && tk2[0].lay.strips.length === 2 && tk2[0].platforms === 2, 'save and reopen: kind, settings, strips and platforms kept', [c2.ceilingKind, c2.filmWidth, c2.shrink]);
  ed2.modelChange(OPS.changeDerived([c2.guid], { ceilingKind: '' }));
  ok(OPS.snapshotModel(ed2).derived.ceilings[0].ceilingKind === '' && SR.stretchTakeoff(w2, OPS.snapshotModel(ed2), (id) => OPS.loopsOf(ed2, id)).length === 0, 'back to a plain ceiling');
  console.log(`\n${pass} passed, ${fail} failed`);
  return fail ? 1 : 0;
}
