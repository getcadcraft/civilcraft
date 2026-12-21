/* SPDX-License-Identifier: Apache-2.0 */
/**
 * schedules-test.mjs — schedule set-ups, the office standard, room finishes, exports, figure links, the specification and the
 * assistant tools (booklet rows BK.39, BK.29, BK.149, BK.61, BK.142, BK.47; session bk-r3-schedules-10). DOM-free:
 *   node bin/test-bimcraft.mjs --schedules
 * A real IFC model made by the app's own operations. Every expected value is worked out in the comment beside it.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

export async function schedulesMode({ APP, ROOT, WebIFC, IfcModel, quiet }) {
  let bad = 0, good = 0;
  const ok = (cond, label, detail = '') => { if (cond) good++; else bad++; console.log((cond ? '  ok   ' : '  FAIL ') + label + (!cond && detail !== '' ? ' (' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) + ')' : '')); };
  const near = (a, b, e = 1) => Math.abs(a - b) <= e;
  const { ModelWriter } = await import(path.join(APP, 'model-write.js'));
  const OPS = await import(path.join(APP, 'model-ops.js'));
  const { IfcEditor } = await import(path.join(APP, 'ifc-edit.js'));
  const N = await import(path.join(APP, 'new-model.js'));
  const I18 = await import(path.join(APP, 'i18n.js'));
  I18.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
  const t = I18.t;
  const SD = await import(path.join(APP, 'schedule-data.js'));
  const SL = await import(path.join(APP, 'schedule-layouts.js'));
  const FM = await import(path.join(APP, 'finishes-model.js'));
  const CM = await import(path.join(APP, 'curtains-model.js'));   // 0.13 MW.54
  const SP = await import(path.join(APP, 'spec-model.js'));
  const SA = await import(path.join(APP, 'schedule-agents.js'));
  const AG = await import(path.join(APP, 'agents.js'));
  const DH = await import(path.join(APP, 'defaults-hook.js'));
  const DT = await import(path.join(APP, 'doc-template.js'));
  const DF = await import(path.join(APP, 'doc-fields.js'));
  const TAGS = await import(path.join(APP, 'tags.js'));
  const TB = await import(path.join(APP, 'tables/table.js'));
  const QF = await import(path.join(APP, 'quantities/finishes.js'));

  const boot = async (bytes) => { const eng = await quiet(IfcModel.create)(WebIFC, null); await quiet((b) => eng.load(b))(bytes); return new IfcEditor(WebIFC, eng); };
  const ed = await boot(new TextEncoder().encode(N.newBuilding({ name: 'Schedules', levels: N.stackLevels(2, 3000, (i) => 'Level ' + (i + 1)), fileName: 's.ifc', now: new Date('2026-11-11T12:00:00Z') })));
  const W = () => new ModelWriter(WebIFC, ed.api, ed.mid);
  const [L1, L2] = OPS.snapshotModel(ed).levels;
  const T = 114.3;   // int-2x4: 12.7 + 88.9 + 12.7
  const box = (storey, x0, y0, x1, y1) => ed.modelChange(OPS.drawWalls({ storey, segs: [{ a: [x0, y0], b: [x1, y0] }, { a: [x1, y0], b: [x1, y1] }, { a: [x1, y1], b: [x0, y1] }, { a: [x0, y1], b: [x0, y0] }], typeKey: 'int-2x4', height: 2700 }));
  // Level 1: a 5000 x 4000 room (centre lines); Level 2: a 3000 x 3000 room
  box(L1.guid, 0, 0, 5000, 4000);
  box(L2.guid, 0, 0, 3000, 3000);
  let snap = OPS.snapshotModel(ed);
  const south = snap.walls.find((x) => x.storey === L1.id && near(x.a[1], 0) && near(x.b[1], 0));
  const east = snap.walls.find((x) => x.storey === L1.id && near(x.a[0], 5000) && near(x.b[0], 5000));
  const south2 = snap.walls.find((x) => x.storey === L2.id && near(x.a[1], 0) && near(x.b[1], 0));
  ed.modelChange(OPS.placeOpening({ wall: south.guid, typeKey: 'door-single', offset: 1000, width: 900, height: 2100, sill: 0, hand: 'a', face: 'left' }));
  ed.modelChange(OPS.placeOpening({ wall: east.guid, typeKey: 'win-fixed', offset: 1500, width: 1000, height: 1000, sill: 900, hand: 'a', face: 'left' }));
  ed.modelChange(OPS.placeOpening({ wall: south2.guid, typeKey: 'door-single', offset: 500, width: 800, height: 2100, sill: 0, hand: 'a', face: 'left' }));
  snap = OPS.snapshotModel(ed);
  const doors = snap.openings.filter((o) => o.kind === 'door'), win = snap.openings.find((o) => o.kind === 'window');
  const d1 = doors.find((o) => o.storey === L1.id), d2 = doors.find((o) => o.storey === L2.id);
  ok(doors.length === 2 && win && snap.derived.spaces.length === 2, 'the model: two rooms on two levels, two doors, one window', [doors.length, snap.derived.spaces.length]);
  // a fire rating on the Level 1 door (the standard set) and an ironmongery tag on both doors
  ed.modelChange((e) => { const w = new ModelWriter(e.W, e.api, e.mid); return w.run(() => { w.upsertPset(d1.id, 'Pset_DoorCommon', [['FireRating', 'IFCLABEL', 'FD30']]); return { id: d1.id, ids: [d1.id], made: new Map() }; }); });
  ed.modelChange(TAGS.saveDefsOp([{ name: 'Ironmongery', kind: 'text', values: [], classes: ['IfcDoor'], note: '' }]));
  ed.modelChange(TAGS.tagOp([d1.guid], { Ironmongery: 'Set A' }));
  ed.modelChange(TAGS.tagOp([d2.guid], { Ironmongery: 'Set B' }));

  // ================================================================================================ BK.39 / BK.149 the engine on the model
  console.log('== BK.39 the schedules as tables: columns, numbers, elements');
  let m = SD.modelSchedules(ed, { units: 'mm', t });
  SD.withTables(m.all, m.snap);
  const dt = m.all.doors.table;
  ok(dt && dt.cols.map((c) => c.id).join() === 'mark,type,width,height,level,wall,material' && dt.cols[4].role === 'level' && dt.cols[4].order.join() === 'Level 1,Level 2' && dt.cols[2].sum === false, 'doors: mark, type, width, height, level, wall, material; level is the grouping column in level order; widths do not add up', dt?.cols);
  ok(dt.ids.length === 2 && dt.ids.flat().sort().join() === [d1.id, d2.id].sort().join() && dt.vals.map((v) => v[2]).sort().join() === '800,900', 'each door row names its door and carries its width as a number');
  const wt = m.all.walls.table, dj = wt.cols.findIndex((c) => c.id === 'deductions');
  ok(wt.ids[0].length === 8 && wt.cellIds[0][dj].slice().sort().join() === [d1.id, d2.id, win.id].sort().join(), 'walls by type: the row is its 8 walls; the deductions figure is the two doors and the window (BK.142)', wt.cellIds[0]);
  ok(['roomfinishes', 'wallfinishes', 'zonefinishes', 'finishtotals', 'floors', 'finishes', 'rooms', 'windows'].every((k) => m.all[k]?.table), 'every schedule that is rows of elements has a table');
  // Layers comes from the one per-layer function (layer-quantities.js): int-2x4 has three layers; the stud layer is 88.9 thick on the walls' net area
  // net side area of all 8 walls: 30 000 x 2700 = 81 000 000 less 1 890 000 + 1 680 000 + 1 000 000 = 76 430 000 mm2 → 76 430 000 x 88.9 = 6.795 m3
  const ly = m.all.layers?.table, vj = ly ? ly.cols.findIndex((c) => c.id === 'volume') : -1, studs = ly ? ly.vals.find((v, i) => Math.abs(ly.vals[i][ly.cols.findIndex((c) => c.id === 'thickness')] - 88.9) < 0.01) : null;
  ok(ly && ly.rows.length === 3 && ly.cols[vj].kind === 'volume' && studs && near(studs[vj], 76430000 * 88.9, 1e5) && ly.cols.find((c) => c.id === 'net').sum === false, 'Layers (the per-layer quantity function of the layered types) is a schedule like the others: the stud layer is 6.79 m3; only volumes add up', studs);

  console.log('== BK.149 the office standard, whoever sets the schedule up');
  const ctxOf = (standard = {}) => ({ w: W(), units: 'mm', t, project: 'Schedules', standard });
  let L = SL.layOut(dt, {}, ctxOf());
  ok(L.laid.lines.map((l) => l.kind).join() === 'row,row,total' && L.laid.lines[2].cells[0] === m.all.doors.total[0] && Object.keys(L.from).length === 0, 'no standard, nothing stated: the schedule as it always was');
  const STD = { group: 'level', totals: 'groups', title: '{project}: {schedule}', headings: 'upper' };
  L = SL.layOut(dt, {}, ctxOf(STD));
  ok(L.laid.lines.map((l) => l.kind).join() === 'group,row,subtotal,group,row,subtotal,total' && L.laid.lines[0].label === 'LEVEL: Level 1' && L.laid.lines[3].label === 'LEVEL: Level 2' && L.laid.title === 'Schedules: Doors' && L.laid.head[0] === 'MARK' && Object.keys(L.from).sort().join() === 'groupBy,headings,title,totals', 'the standard groups by level with subtotals, titles it and puts the headings in capitals', [L.laid.lines.map((l) => l.kind), L.laid.title]);
  ok(L.laid.lines[2].cells[0] === 'Subtotal (1)' && L.laid.lines[6].cells[0] === 'Total (2)' && L.laid.lines[2].ids.join() === String(d1.id), 'a subtotal of one door on each level, a total of two; the subtotal names its door');
  L = SL.layOut(dt, { groupBy: null, totals: 'none' }, ctxOf(STD));
  ok(L.laid.lines.map((l) => l.kind).join() === 'row,row' && !L.from.groupBy && !L.from.totals && L.from.title && L.from.headings, 'a set-up that states its own grouping and totals keeps them; the standard still gives the title and headings');
  // through the Default Policies hook (the add-on's provider): the same result with no argument
  DH.setDefaults({ get: (id) => ({ 'all.schedule.group': 'level', 'all.schedule.totals': 'groups', 'all.schedule.title': '{project}: {schedule}', 'all.schedule.headings': 'upper' }[id]), source: () => 'from your Default Policies' });
  ok(JSON.stringify(SL.officeStandard()) === JSON.stringify(STD), 'the office standard is read from the Default Policies hook: all.schedule.group / totals / title / headings');
  let m2 = SD.modelSchedules(ed, { units: 'mm', t });
  SD.withTables(m2.all, m2.snap);
  SD.underStandard(m2.all, { units: 'mm', t, project: 'Schedules' });
  ok(m2.all.doors.head[0] === 'MARK' && m2.all.doors.rows[0][0] === 'LEVEL: Level 1' && m2.all.doors.rows.length === 6 && m2.all.doors.total[0] === 'Total (2)' && m2.all.doors.plain.rows.length === 2, 'with a standard set, the plain Doors schedule itself is laid out by it (the panel, the sheets and the CSV take it)', m2.all.doors.rows);
  ok(m2.all.walls.rows[0][0].startsWith('Wall type'.toUpperCase()) === false && m2.all.walls.head[0] === m2.all.walls.head[0].toUpperCase(), 'walls by type has no level column: not grouped, headings in capitals');
  DH.setDefaults(null);
  SD.underStandard(m2.all, { units: 'mm', t, project: 'Schedules' });
  ok(m2.all.doors.rows.length === 2 && m2.all.doors.head[0] === 'Mark' && !m2.all.doors.plain, 'the standard switched off: the same schedule object is as it was');
  ok(Object.keys(SL.officeStandard()).length === 0, 'no add-on: no standard');

  console.log('== BK.61 property columns: fire rating and ironmongery, read from the elements');
  const P = SL.withProps(dt, [{ name: 'fire rating' }, { name: 'Ironmongery' }, { name: 'Acoustic rating' }], W(), { yes: 'Yes', no: 'No', varies: 'varies' });
  const r1 = P.table.rows[dt.ids.findIndex((x) => x[0] === d1.id)], r2 = P.table.rows[dt.ids.findIndex((x) => x[0] === d2.id)];
  ok(P.table.head.slice(-3).join() === 'fire rating,Ironmongery,Acoustic rating' && r1.slice(-3).join() === 'FD30,Set A,' && r2.slice(-3).join() === ',Set B,', 'door 1: FD30 and Set A; door 2: no rating and Set B; nobody has an acoustic rating', [r1.slice(-3), r2.slice(-3)]);
  ok(P.empty.join() === 'Acoustic rating' && P.read['fire rating'] === 'Pset_DoorCommon.FireRating' && P.read.Ironmongery === 'CadCraft_Tags.Ironmongery', 'it says which column found nothing and which property each column read', P.read);

  // ================================================================================================ BK.29 finishes
  console.log('== BK.29 room finishes: areas, tiles with cuts, substrate volumes');
  const room1 = m.snap.derived.spaces.find((s) => s.storey === L1.id), room2 = m.snap.derived.spaces.find((s) => s.storey === L2.id);
  const rooms = FM.roomInputs(m.snap, m.loopsFor);
  const R1 = rooms.find((r) => r.key === room1.guid);
  // inside the wall faces: 5000 - 114.3 = 4885.7 by 4000 - 114.3 = 3885.7; walls 2700 high in a 3000 level: finished to 2700
  ok(R1 && R1.edges.length === 4 && R1.edges.every((e) => e.wall && e.height === 2700) && near(R1.edges.reduce((s, e) => s + e.length, 0), 2 * (4885.7 + 3885.7), 0.5), 'room 1: four stretches of wall, 17 542.8 mm round, each finished to its wall\'s 2700', R1?.edges.map((e) => e.length));
  const eS = R1.edges.find((e) => e.wall === south.guid), eE = R1.edges.find((e) => e.wall === east.guid);
  // the door starts 1000 along the south wall's centre line from x = 0; the room's face starts at x = 57.15: 1000 - 57.15 = 942.85 along the stretch
  ok(eS.openings.length === 1 && near(eS.openings[0].offset, 942.85, 0.5) && eS.openings[0].door && eE.openings.length === 1 && near(eE.openings[0].sill, 900) && !eE.openings[0].door, 'the door sits 942.85 along the south stretch; the window is in the east stretch, sill 900');
  const finDoc = {
    format: 'cadcraft-finishes', version: 1,
    finishes: [
      { id: 'por', name: 'Porcelain 600', kind: 'tile', thickness: 10, tile: { length: 600, width: 600, joint: 0, waste: 10 }, substrate: { name: 'Screed', thickness: 50 } },
      { id: 'paint', name: 'Emulsion paint', kind: 'coat', thickness: 0 },
      { id: 'wt', name: 'Wall tile 300', kind: 'tile', thickness: 8, tile: { length: 300, width: 300, joint: 0, waste: 5 }, substrate: { name: 'Backing board', thickness: 12 } },
    ],
    rooms: { [room1.guid]: { floor: 'por', walls: 'paint', ceiling: 'paint', skirting: { name: 'Timber 100', height: 100 } }, [room2.guid]: { floor: 'por' } },
    zones: [{ id: 'z1', name: 'Dado', room: room1.guid, surface: 'wall', finish: 'wt', from: 0, to: 1200, walls: [east.guid] }],
  };
  let threw = null;
  try { FM.saveFinishesOp({ ...finDoc, zones: [{ ...finDoc.zones[0], to: 0 }] }); } catch (e) { threw = e; }
  ok(threw && threw.key === 'fin.err.zone_band' && /larger than/.test(t(threw.key, threw.fill)), 'a wrong document is refused with its reason, nothing dropped silently', threw?.key);
  ed.modelChange(FM.saveFinishesOp(finDoc), { label: 'finishes' });
  const back = FM.readFinishes(W());
  ok(back.finishes.length === 3 && back.rooms[room1.guid].walls === 'paint' && back.zones[0].walls[0] === east.guid, 'the finishes are kept in the file and read back');
  const cov = W().readPset(room1.id, 'Pset_SpaceCoveringRequirements');
  ok(cov && cov.FloorCovering === 'Porcelain 600' && cov.WallCovering === 'Emulsion paint' && cov.CeilingCovering === 'Emulsion paint' && cov.SkirtingBoard === 'Timber 100' && near(Number(cov.FloorCoveringThickness) * W().unitMm, 10, 0.01), 'the room also carries the standard Pset_SpaceCoveringRequirements for other programs', cov);
  m = SD.modelSchedules(ed, { units: 'mm', t });
  SD.withTables(m.all, m.snap);
  const D = m.all.data || SD.finishSet(W(), m.snap, m.loopsFor, { units: 'mm', t }).data;
  const rowsOf = (room, surface, zone = null) => D.result.rows.filter((r) => r.room === room && r.surface === surface && r.zone === zone);
  // floor 1: 4885.7 x 3885.7 = 18 984 364.49 mm2; 600 tiles: 9 across (8 whole + 85.7 cut), 7 up (6 whole + 285.7 cut): 48 whole, 63 - 48 = 15 cut; order 63 x 1.1 = 69.3 → 70
  const f1 = rowsOf(room1.guid, 'floor')[0];
  ok(near(f1.net, 4885.7 * 3885.7, 5) && f1.tiles.whole === 48 && f1.tiles.cut === 15 && f1.tiles.order === 70 && near(f1.substrate.volume, 4885.7 * 3885.7 * 50, 500), 'floor of room 1: 18.98 m2, 48 whole + 15 cut tiles of 600, 70 to order, 0.949 m3 of screed', [f1.net, f1.tiles]);
  // floor 2: 2885.7 square = 8 327 264.49; 5 x 5 cells: 4 x 4 = 16 whole, 9 cut; 25 x 1.1 = 27.5 → 28
  const f2 = rowsOf(room2.guid, 'floor')[0];
  ok(near(f2.net, 2885.7 * 2885.7, 5) && f2.tiles.whole === 16 && f2.tiles.cut === 9 && f2.tiles.order === 28, 'floor of room 2: 8.33 m2, 16 whole + 9 cut, 28 to order', f2.tiles);
  // east stretch 3885.7 long: the dado 0..1200 = 4 662 840 gross; the window (sill 900) has 300 of its height in the band: 1000 x 300 = 300 000 out: 4 362 840 net
  const dado = rowsOf(room1.guid, 'wall', 'z1')[0];
  ok(near(dado.gross, 3885.7 * 1200, 2) && near(dado.deductions, 300000, 2) && near(dado.net, 3885.7 * 1200 - 300000, 2) && dado.openings.join() === String(win.id), 'the dado zone on the east wall: 4.66 gross, 0.30 window, 4.36 net', [dado.gross, dado.deductions]);
  // 300 tiles on 3885.7 x 1200: 13 columns (12 whole + 285.7 cut) x 4 rows = 52 cells. The window is 1500 along the wall's centre line, so
  // 1500 - 57.15 = 1442.85 along the stretch, to 2442.85, from 900 to 1200 (the top row): columns 4 (1200..1500) to 8 (2400..2700):
  // column 4 keeps 1200..1442.85 → cut, columns 5, 6, 7 are wholly window → gone, column 8 keeps 2442.85..2700 → cut.
  // whole = 12 x 4 - 5 = 43; cut = 4 (the end column) + 2 = 6; order 49 x 1.05 = 51.45 → 52
  ok(dado.tiles.whole === 43 && dado.tiles.cut === 6 && dado.tiles.order === 52 && near(dado.substrate.volume, dado.net * 12, 50), 'its tiles: 43 whole, 6 cut (the end column and the two beside the window), 52 to order; backing board 0.052 m3', dado.tiles);
  // paint on the east stretch above the dado: 1200..2700 = 3885.7 x 1500 = 5 828 550, less the window's other 700: 700 000 → 5 128 550
  const pe = rowsOf(room1.guid, 'wall').find((r) => r.wall === east.guid);
  ok(pe.from === 1200 && pe.to === 2700 && near(pe.net, 3885.7 * 1500 - 700000, 2), 'paint on the east wall covers 1200 to 2700: 5.13 m2 net');
  // paint on the south stretch: 4885.7 x 2700 = 13 191 390 less the door 900 x 2100 = 1 890 000 → 11 301 390
  const ps = rowsOf(room1.guid, 'wall').find((r) => r.wall === south.guid);
  ok(near(ps.net, 4885.7 * 2700 - 1890000, 2) && ps.openings.join() === String(d1.id), 'paint on the south wall: 13.19 gross less the 1.89 door = 11.30 m2');
  // skirting: 17 542.8 round less the 900 door = 16 642.8
  ok(near(rowsOf(room1.guid, 'skirting')[0].net, 2 * (4885.7 + 3885.7) - 900, 0.5), 'skirting: 17.54 m of wall less the 0.9 m door = 16.64 m');
  ok(D.result.rows.every((r) => Math.abs(r.gross - r.deductions - r.net) < 1e-6), 'gross less deductions is the net on every finish row');

  console.log('== BK.29 / BK.39 the finish schedules');
  const RF = m.all.roomfinishes, WF = m.all.wallfinishes, ZF = m.all.zonefinishes, FT = m.all.finishtotals;
  ok(RF.title === 'Finishes by room' && RF.rows.length === 2 && RF.rows[0][3] === 'Porcelain 600' && RF.rows[0][4] === '18.98 m²' && RF.rows[0][5] === 'Emulsion paint, Wall tile 300' && RF.rows[0][9] === 'Timber 100' && RF.rows[1][5] === '', 'Finishes by room: room 101 with its floor, wall and ceiling finishes and skirting; room 201 floor only', RF.rows);
  // wall area of room 1 = all four stretches to 2700 less door and window: 17 542.8 x 2700 - 1 890 000 - 1 000 000 = 44 475 560
  ok(near(RF.vals[0][6], 17542.8 * 2700 - 2890000, 5) && RF.ids[0].join() === String(room1.id) && RF.cellIds[0][6].length === 4, 'its wall area is 44.48 m2; the row is the room, the wall-area figure its four walls (BK.142)', RF.vals[0][6]);
  ok(WF.rows.length === 5 && WF.cols.map((c) => c.id).join() === 'room,wall,finish,zone,from,to,length,gross,deductions,net,whole,cut,order' && WF.rows.some((r) => r[3] === 'Dado' && r[10] === '43' && r[11] === '6' && r[12] === '52'), 'Finishes by wall: five stretches and bands; the dado row shows 43 whole, 6 cut, 52 to order', WF.rows.map((r) => r.slice(2, 4)));
  const wj = WF.cols.findIndex((c) => c.id === 'deductions'), dadoRow = WF.rows.findIndex((r) => r[3] === 'Dado');
  ok(WF.ids[dadoRow].join() === String(east.id) && WF.cellIds[dadoRow][wj].join() === String(win.id), 'the dado row is the east wall; its deductions figure is the window');
  ok(ZF.rows.length === 1 && ZF.rows[0][0] === 'Dado' && ZF.rows[0][2] === 'Wall' && ZF.rows[0][3] === 'Wall tile 300' && ZF.rows[0][8] === 'Backing board', 'Finishes by zone: the dado, on a wall, in wall tile on backing board', ZF.rows[0]);
  const por = FT.rows.find((r) => r[0] === 'Porcelain 600');
  // porcelain: 48 + 16 = 64 whole, 15 + 9 = 24 cut, 88 x 1.1 = 96.8 → 97 to order; screed (18 984 364.49 + 8 327 264.49) x 50 = 1.3656 m3
  ok(por && por[3] === '64' && por[4] === '24' && por[5] === '97' && por[6] === 'Screed' && /^1\.37 m³$/.test(por[7]), 'Finish quantities: porcelain 64 whole + 24 cut, 97 to order, 1.37 m3 of screed', por);
  ok(/Tiles are laid as a grid from one corner/.test(FT.note) && /offcuts are not reused/.test(FT.note), 'the schedules state how tiles are counted');

  // ================================================================================================ MW.53 wallpaper in rolls
  console.log('== MW.53 wallpaper in rolls: strips, short pieces, rolls, the cutting plan');
  const RL = await import(path.join(APP, 'quantities/rolls.js'));
  const wopts = { fmtLen: (x) => String(Math.round(x)), fmtArea: (x) => String(Math.round(x)), fmtVol: (x) => String(Math.round(x)), t, unit: 'mm' };
  const plain = FM.finishSchedules({ format: 'cadcraft-finishes', version: 1, finishes: [{ id: 'pp', name: 'Paper', kind: 'sheet', thickness: 0 }], rooms: { [room1.guid]: { walls: 'pp' } }, zones: [] }, m.snap, m.loopsFor, wopts);
  ok(!plain.wallpaper && plain.finishtotals.rows.length === 1, 'a sheet finish without rolls: no Wallpaper schedule, the four schedules as before');
  const rollDoc = (repeat, match) => ({ format: 'cadcraft-finishes', version: 1, finishes: [{ id: 'pp', name: 'Paper', kind: 'sheet', thickness: 0, rolls: { width: 530, length: 10050, repeat, match, trim: 100 } }], rooms: { [room1.guid]: { walls: 'pp' } }, zones: [] });
  const wp = FM.finishSchedules(rollDoc(0, 'none'), m.snap, m.loopsFor, wopts).wallpaper;
  // walls 2700 high + 100 trim = 2800 a strip: 3 to a roll (3 x 2800 = 8400, 4 would be 11 200); walk 17 542.8 / 530 = 33.1 → 34 strips
  const mine = RL.stripsFor(R1, rollDoc(0, 'none').finishes[0]);
  const fullN = mine.strips.filter((x) => x.kind === 'full').length;
  ok(mine.columns === 34 && mine.strips.every((x) => x.length === 2800 || x.length < 2800), '34 strips round the room (ceil(17 542.8 / 530)); a full strip is 2800 mm', [mine.columns, mine.short]);
  ok(mine.short >= 2 && mine.strips.some((x) => x.kind === 'above' && x.wall === south.guid) || mine.short === 0, 'a strip wholly in the door gives a short piece above it', mine.strips.filter((x) => x.kind !== 'full'));
  const last = wp.rows[wp.rows.length - 1], rolls = Math.ceil(fullN / 3);
  ok(wp.title === 'Wallpaper' && wp.rows.length === 2 && wp.rows[0][2] === '34' && last[5] === String(rolls) && wp.cols.map((c) => c.id).join() === 'finish,room,strips,short,length,rolls,waste,wastepct', 'Wallpaper schedule: a row for the room (34 strips) and a total with ' + rolls + ' rolls (' + fullN + ' full strips, 3 to a roll, short pieces from offcuts)', wp.rows);
  const planLen = wp.cutplan.rows.reduce((a, r) => a + Number(r[5]), 0);
  ok(wp.cutplan.rows.length === mine.strips.length && planLen === mine.strips.reduce((a, x) => a + Math.round(x.length), 0) && wp.cutplan.head.length === 7, 'the cutting plan has one line per piece and its lengths add up to the length used', [wp.cutplan.rows.length, planLen]);
  ok(/start corner/.test(wp.note) && /Waste is the rolls/.test(wp.note), 'the note states the rule');
  const half = FM.finishSchedules(rollDoc(640, 'half'), m.snap, m.loopsFor, wopts).wallpaper;
  ok(half && half.cutplan.rows.filter((r) => !/[↑↓]/.test(r[2])).every((r) => (Number(r[6]) % 640 === 0) === ((Number(r[2]) - 1) % 2 === 0)), 'half-drop: even strips start on a multiple of the repeat, odd ones half a repeat after');
  const short = FM.finishSchedules({ ...rollDoc(0, 'none'), finishes: [{ ...rollDoc(0, 'none').finishes[0], rolls: { width: 530, length: 2000, repeat: 0, match: 'none', trim: 100 } }] }, m.snap, m.loopsFor, wopts).wallpaper;
  ok(/shorter than a strip/.test(short.note) && short.cutplan.rows.length === 0, 'a roll shorter than a strip is said in the note and gives no plan');
  const saved = (() => { try { FM.saveFinishesOp(rollDoc(640, 'half')); return true; } catch (e) { return e.message; } })();
  ok(saved === true && !!FM.saveFinishesOp({ ...rollDoc(0, 'none') }), 'a document with rolls is accepted for saving');

  // ================================================================================================ MW.54 curtains and blinds
  console.log('== MW.54 curtains and blinds: the list per window, the stored document, blinds');
  const cur0 = SD.modelSchedules(ed, { units: 'mm', t }).all.curtains;
  // room 1 has one window (east wall, 1000 x 1000 at sill 900) and a door: the window gets a curtain by default, the door none
  // rod 1000 + 2 x 150 = 1300; rod height 900 + 1000 + 100 = 2000 (level 3000); drop 2000 - 10 = 1990; widths ceil((1300 x 2 + 100) / 1400) = 2; cut 1990 + 150 + 100 = 2240; fabric 2 x 2240 = 4480; tape 2800; hooks 28 + 1
  const cRows = (sc) => sc.rows.map((r, i) => ({ r, v: sc.vals[i] })).filter((x) => x.v.some((n) => n !== null));
  const c0 = cRows(cur0);
  ok(cur0 && cur0.title === 'Curtains and blinds' && c0.length === 1 && cur0.cols.length === 13 && cur0.head.length === 13, 'one curtain line (the window); the door is left out', c0.length);
  ok(c0[0].v[3] === 1300 && c0[0].v[5] === 1990 && c0[0].v[6] === 2 && c0[0].v[7] === 2240 && c0[0].v[8] === 4480 && c0[0].v[9] === 2800 && c0[0].v[10] === 29, 'rod 1300, drop 1990, 2 widths, cut 2240, fabric 4480, tape 2800, 29 hooks', c0[0].v);
  ok(cur0.rows.length === 2 && /rods/.test(cur0.rows[1][2]) && cur0.total[8] === cur0.rows[0][8] && cur0.ids[0].length === 1, 'a total line for the room and the project total; the line selects its window', cur0.rows[1]);
  const wkey = rooms.find((r) => r.key === room1.guid).edges.flatMap((e) => e.openings).find((o) => !o.door).key;
  ok(wkey === win.guid, 'the window is named by its GlobalId', wkey);
  let cthrew = null;
  try { CM.saveCurtainsOp({ format: 'cadcraft-curtains', version: 1, settings: {}, windows: { [wkey]: 'maybe' } }); } catch (e) { cthrew = e; }
  ok(cthrew && cthrew.key === 'cur.err.choice' && /curtain, blind, both or none/.test(t(cthrew.key, cthrew.fill)), 'a wrong choice is refused with its reason', cthrew?.key);
  const cdoc = { format: 'cadcraft-curtains', version: 1, settings: { end: 'sill', blind: { fit: 'over' } }, windows: { [wkey]: 'both', [d1.guid]: 'blind' } };
  ed.modelChange(CM.saveCurtainsOp(cdoc), { label: 'curtains' });
  const cback = CM.readCurtains(W());
  ok(cback.settings.end === 'sill' && cback.settings.blind.fit === 'over' && cback.settings.past === 150 && cback.windows[wkey] === 'both' && cback.windows[d1.guid] === 'blind', 'settings and choices are kept in the file and read back');
  const cur1 = SD.modelSchedules(ed, { units: 'mm', t }).all.curtains, c1 = cRows(cur1);
  // end at the sill: drop 2000 - 900 = 1100. Blind over: 1000 + 2 x 50 = 1100 wide, 1000 + 75 = 1075 high. The door as a blind over: 900 + 100 = 1000 wide, 2100 + 75 = 2175 high
  ok(c1.length === 3 && c1.filter((x) => x.v[5] === 1100).length === 1 && c1.some((x) => x.v[11] === 1100 && x.v[12] === 1075) && c1.some((x) => x.v[11] === 1000 && x.v[12] === 2175), 'the sill end gives drop 1100; blind over 1100 x 1075; the door set to a blind is listed 1000 x 2175', c1.map((x) => x.v));
  ed.modelChange(CM.saveCurtainsOp({ ...cdoc, windows: { [wkey]: 'none', [d1.guid]: 'none' } }), { label: 'curtains none' });
  ok(!SD.modelSchedules(ed, { units: 'mm', t }).all.curtains, 'every window set to none: the schedule is not listed');
  ed.modelChange(CM.saveCurtainsOp({ format: 'cadcraft-curtains', version: 1, settings: {}, windows: {} }), { label: 'curtains reset' });

  // ================================================================================================ BK.61 the assistant tools
  console.log('== BK.61 the assistant sets up, the engine fills (tools called as an assistant would)');
  const tools = new Map(AG.modelTools({ ed: () => ed, apply: async (label, op) => ed.modelChange(op, { label: 'Assistant: ' + label }) }).map((d) => [d.name, d]));
  ok(['schedule_list', 'schedule_setup', 'schedule_arrange', 'schedule_read', 'schedule_export', 'schedule_remove', 'finishes_get', 'finishes_set'].every((n) => tools.has(n)), 'the eight tools are among BimCraft\'s assistant tools');
  ok(['schedule_setup', 'schedule_arrange', 'schedule_remove', 'finishes_set'].every((n) => tools.get(n).group === 'edit') && tools.get('schedule_export').group === 'export' && ['schedule_list', 'schedule_read', 'finishes_get'].every((n) => tools.get(n).group === 'read'), 'reading, editing and exporting are separate permission groups');
  const call = (name, a = {}) => tools.get(name).run(a);
  const list = await call('schedule_list');
  ok(list.schedules.some((s) => s.key === 'doors' && s.rows === 2 && s.columns.find((c) => c.id === 'level')?.group_as === 'level') && list.schedules.some((s) => s.key === 'roomfinishes') && list.setups.length === 0 && list.office_standard === null, 'schedule_list: doors (2 rows, level groups it), the finish schedules, no set-up yet, no office standard');
  // "door schedule by floor, with fire rating and ironmongery"
  const undoBefore = ed.changes.length;
  const made = await call('schedule_setup', { name: 'Door schedule by floor', source: 'doors', group_by: 'level', columns: ['mark', 'type', 'width', 'height', 'fire rating', 'ironmongery'] });
  ok(made.saved && made.id === 'door-schedule-by-floor' && made.grouped_by === 'level' && made.columns.map((c) => c.heading).join() === 'Mark,Type,Width (mm),Height (mm),fire rating,ironmongery', '"door schedule by floor, with fire rating and ironmongery": saved, grouped by level, with the two property columns', made.columns);
  ok(made.lines.map((l) => l.kind).join() === 'group,row,group,row,total' && made.lines[0].cells[0] === 'Level: Level 1' && made.lines[1].cells.slice(-2).join() === 'FD30,Set A' && made.lines[3].cells.slice(-2).join() === ',Set B', 'filled by the engine: Level 1 door FD30 / Set A, Level 2 door no rating / Set B', made.lines.map((l) => l.cells));
  ok(made.lines[1].elements.join() === d1.guid && made.lines[0].elements.join() === d1.guid && made.lines[4].elements.slice().sort().join() === [d1.guid, d2.guid].sort().join() && made.properties_read['fire rating'] === 'Pset_DoorCommon.FireRating', 'every line names its elements by GlobalId; the answer says which property was read (BK.142)');
  ok(ed.changes.length === undoBefore + 1 && SL.readSetups(W()).length === 1, 'one undo step; the set-up is in the file');
  DH.setDefaults({ get: (id) => ({ 'all.schedule.totals': 'groups', 'all.schedule.headings': 'upper', 'all.schedule.group': 'type' }[id]), source: () => '' });
  let rd = await call('schedule_read', { id: 'door-schedule-by-floor' });
  ok(rd.grouped_by === 'level' && rd.from_office_standard.sort().join() === 'headings,totals' && rd.lines.map((l) => l.kind).join() === 'group,row,subtotal,group,row,subtotal,total' && rd.columns[0].heading === 'MARK', 'read under an office standard: the set-up keeps its grouping by level; totals and heading case come from the office', [rd.from_office_standard, rd.lines.map((l) => l.kind)]);
  const arr = await call('schedule_arrange', { id: 'Door schedule by floor', totals: 'grand', headings: { columns: { mark: 'Door no.' } }, title: '{schedule} ({project})' });
  ok(arr.lines.map((l) => l.kind).join() === 'group,row,group,row,total' && arr.columns[0].heading === 'DOOR NO.' && arr.title === 'Door schedule by floor (Schedules)' && arr.from_office_standard.join() === 'headings', 'schedule_arrange: one grand total, a renamed column, a title; only the heading case is still the office\'s', [arr.title, arr.from_office_standard]);
  DH.setDefaults(null);
  rd = await call('schedule_read', { source: 'walls' });
  ok(rd.lines[0].element_count === 8 && rd.lines[0].figures.deductions.length === 3 && rd.lines[0].figures.deductions.includes(win.guid), 'schedule_read of a plain schedule: the walls row has 8 elements, its deductions figure the 3 openings');
  rd = await call('schedule_read', { source: 'Finishes by room', totals: 'grand' });
  ok(rd.source === 'roomfinishes' && rd.lines.length === 3 && rd.lines[2].kind === 'total', 'a schedule is found by its title too; a layout that is not saved can be given');
  let err = null; try { await call('schedule_setup', { name: 'x', source: 'nope' }); } catch (e) { err = e; }
  ok(err && err.code === 'not_found' && err.next.length, 'an unknown schedule is refused with what to try');
  err = null; try { await call('schedule_read', { source: 'doors', group_by: 'colour' }); } catch (e) { err = e; }
  ok(err && err.code === 'invalid_argument', 'a grouping the schedule has no column for is refused');

  console.log('== BK.39 exports: CSV, Excel, tab-separated for Google Sheets');
  const csv = await call('schedule_export', { id: 'door-schedule-by-floor', format: 'csv' });
  const cl = csv.text.split(/\r?\n/);
  ok(csv.file === 'door schedule by floor (schedules).csv' && cl[0] === 'Door no.,Type,Width (mm),Height (mm),fire rating,ironmongery' && cl[1].startsWith('Level: Level 1') && /FD30,Set A$/.test(cl[2]) && /^Total \(2\)/.test(cl[5]), 'CSV: headings, group lines, rows, the total', cl);
  const tsv = await call('schedule_export', { id: 'door-schedule-by-floor', format: 'sheets' });
  ok(tsv.text.split('\n')[0].split('\t').length === 6 && /paste/.test(tsv.how) && /Nothing was sent to Google/.test(tsv.how) && !tsv.downloaded, 'Google Sheets: tab-separated text to paste, and it says nothing is sent to Google');
  let got = null;
  const tools2 = new Map(SA.scheduleTools({ ed: () => ed, apply: async (label, op) => ed.modelChange(op), units: () => 'm', download: (name, data, type) => { got = { name, data, type }; } }).map((d) => [d.name, d]));
  const x = await tools2.get('schedule_export').run({ source: 'walls', format: 'xlsx' });
  const unzip = (bytes) => { const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), out = {}; let p = 0; while (p + 4 <= bytes.length && dv.getUint32(p, true) === 0x04034b50) { const method = dv.getUint16(p + 8, true), cs = dv.getUint32(p + 18, true), nl = dv.getUint16(p + 26, true), xl = dv.getUint16(p + 28, true); const name = new TextDecoder().decode(bytes.subarray(p + 30, p + 30 + nl)), body = bytes.subarray(p + 30 + nl + xl, p + 30 + nl + xl + cs); out[name] = (method === 8 ? zlib.inflateRawSync(body) : Buffer.from(body)).toString('utf8'); p += 30 + nl + xl + cs; } return out; };
  const z = unzip(got.data);
  // walls by type in metres: 8 walls; length 18 000 + 12 000 = 30 000 mm = 30 m; gross 30 000 x 2700 = 81 m2; deductions 1.89 + 1.68 + 1.0 = 4.57; net 76.43
  ok(x.downloaded && got.name === 'walls by type.xlsx' && z['xl/worksheets/sheet1.xml'] && z['xl/worksheets/sheet2.xml'] && /<v>30<\/v>/.test(z['xl/worksheets/sheet1.xml']) && /<v>81<\/v>/.test(z['xl/worksheets/sheet1.xml']) && /<v>4\.57<\/v>/.test(z['xl/worksheets/sheet1.xml']) && /<v>76\.43<\/v>/.test(z['xl/worksheets/sheet1.xml']), 'Excel: numbers are numbers in the unit shown: 30 m, 81 m2 gross, 4.57 deducted, 76.43 net', z['xl/worksheets/sheet1.xml']?.slice(0, 900));
  ok(/<dc:creator>BimCraft<\/dc:creator>/.test(z['docProps/core.xml']) && z['xl/worksheets/sheet2.xml'].includes(south.guid.replace(/&/g, '&amp;').replace(/</g, '&lt;')) && /name="Elements"/.test(z['xl/workbook.xml']), 'the workbook is BimCraft\'s through the shared writer; its second sheet names the elements by GlobalId');
  const rm = await call('schedule_remove', { id: 'door-schedule-by-floor' });
  ok(rm.left === 0 && SL.readSetups(W()).length === 0, 'schedule_remove takes the set-up out of the file');
  ed.undo();
  ok(SL.readSetups(W()).length === 1, 'undo brings it back');

  console.log('== BK.29 finishes through the tools');
  const fg = await call('finishes_get');
  ok(fg.finishes.length === 3 && fg.rooms.length === 2 && fg.rooms.find((r) => r.guid === room1.guid).stretches.length === 4 && fg.rooms.find((r) => r.guid === room1.guid).finishes.floor === 'por' && fg.rooms.find((r) => r.guid === room1.guid).stretches[0].height === 2700 && fg.zones.length === 1, 'finishes_get: the three types, the rooms with their walls and finishes, the zone');
  const fs1 = await call('finishes_set', { rooms: { [room2.guid]: { walls: 'paint', ceiling: 'paint' } }, zones: [{ id: 'z2', name: 'Shower floor', room: room2.guid, surface: 'floor', finish: 'wt', area: 2e6 }] });
  ok(fs1.rooms_with_finishes === 2 && fs1.zones === 2 && FM.readFinishes(W()).rooms[room2.guid].floor === 'por' && FM.readFinishes(W()).rooms[room2.guid].walls === 'paint', 'finishes_set adds to what is there: room 2 keeps its floor and gains walls and ceiling; a floor zone');
  rd = await call('schedule_read', { source: 'zonefinishes' });
  // the shower floor zone: 2 m2 of 300 tiles, from the area: 2e6 / 9e4 = 22.2 → 23, marked ≈; order 23 x 1.05 = 24.15 → 25
  ok(rd.lines.some((l) => l.cells[0] === 'Shower floor' && l.cells[4] === '2.00 m²' && l.cells[6] === '≈ 23' && l.cells[7] === '≈ 25'), 'the floor zone: 2.00 m2, about 23 tiles counted from the area (marked ≈), 25 to order', rd.lines.map((l) => l.cells));
  err = null; try { await call('finishes_set', { rooms: { nope: { floor: 'por' } } }); } catch (e) { err = e; }
  ok(err && err.code === 'not_found', 'a room that does not exist is refused');
  err = null; try { await call('finishes_set', { zones: [{ id: 'z3', name: 'Bad', room: room2.guid, surface: 'wall', finish: 'missing', to: 100 }] }); } catch (e) { err = e; }
  ok(err && err.code === 'invalid_argument' && /Nothing changed/.test(err.message) && FM.readFinishes(W()).zones.length === 2, 'a wrong entry refuses the whole change and says which');

  // ================================================================================================ BK.47 specification, documents
  console.log('== BK.47 the specification and the working-drawing schedules in a document');
  snap = OPS.snapshotModel(ed);
  const fset = SD.finishSet(W(), snap, m.loopsFor, { units: 'mm', t });
  const U = await import(path.join(APP, 'model-units.js'));
  const specOpts = { t, fmtLen: (mm) => U.fmtFine(mm, 'mm'), fmtArea: (a) => U.fmtArea(a, 'mm'), finishes: fset.doc, finishRows: fset.data.result };
  let secs = SP.specSections(W(), snap, specOpts);
  ok(secs.map((s) => s.group).join() === 'wall,door,window,finish,finish,finish' && secs[0].id === 'wall:int-2x4' && secs[0].count === 8, 'one section per type in use: the wall type, the door type, the window type, the three finishes', secs.map((s) => s.id));
  ok(secs[0].facts.some((f) => /^Thickness 114 mm$/.test(f)) && secs[0].facts.some((f) => /^Layer 1: .*, 12\.7 mm, Finish$/.test(f)) && secs[0].facts.filter((f) => /^Layer \d: /.test(f)).length === 3 && secs[0].facts.some((f) => /In the model: 8 walls/.test(f)), 'the wall section states the build-up layer by layer and what is in the model', secs[0].facts);
  ok(secs[1].facts.some((f) => /2 doors/.test(f)) && secs[1].facts.some((f) => /^Marks: /.test(f)) && secs.find((s) => s.id === 'finish:por').facts.some((f) => /Tile 600 mm x 600 mm/.test(f)), 'doors with their sizes and marks; the porcelain finish with its tile size');
  ok(secs.every((s) => s.text === ''), 'no text is put there by BimCraft');
  ed.modelChange(SP.saveSpecTextsOp({ 'wall:int-2x4': 'Timber stud partition.\n\nBoards fixed at 300 centres.', 'door:gone': 'Old door text', 'bad id': 'x' }));
  secs = SP.specSections(W(), snap, specOpts);
  ok(secs[0].text.startsWith('Timber stud partition.') && secs.find((s) => s.id === 'door:gone' && !s.inUse) && !secs.some((s) => s.id === 'bad id'), 'the person\'s text is kept in the file; text for a type no longer in the model is kept and marked; a wrong id is not');
  const md = SP.specMarkdown(secs, { t });
  ok(/^# Specification/.test(md) && /## Walls/.test(md) && /Boards fixed at 300 centres\./.test(md) && /\*No specification text written yet\.\*/.test(md) && /## Text for types no longer in the model/.test(md), 'the specification as a document: headings by group, facts, the text, and "not written yet" where there is none');
  // the document template fields: {{schedule doors}} and {{specification}} through doc-fields.js
  DF.registerDocField('schedule', (arg) => { const sc = m.all[arg]; if (!sc?.table) return null; const laid = SL.layOut(sc.table, {}, ctxOf()).laid; DF.noteFigures(laid.head, laid.lines.map((l) => ({ cells: l.cells, ids: l.ids }))); return DF.mdTable(laid.head, laid.lines.map((l) => l.cells)); });
  DF.registerDocField('specification', () => md);
  const res = DT.render('# Doc\n\n{{schedule doors}}\n\n{{specification}}\n\n{{schedule nope}}', DT.docSource({ fields: DF.docFields() }));
  const tb = res.blocks.find((b) => b.t === 'table');
  ok(tb && tb.head.length === 7 && tb.rows.length === 3 && res.blocks.some((b) => b.t === 'h' && b.runs.map((r) => r.s).join('') === 'Walls') && res.warnings.length === 1 && /\[\?schedule nope\]/.test(res.markdown), 'a template prints {{schedule doors}} as a table and {{specification}} as sections; an unknown schedule is a warning', res.warnings);
  ok(DF.figureTables().length === 1 && DF.figureTables()[0].lines[0].ids.length === 1, 'the document keeps the elements behind the schedule\'s lines for the preview (BK.142)');
  const TPL = await import(path.join(APP, 'doc-templates.js'));
  ok(TPL.TEMPLATES.find((x) => x.id === 'working')?.text.includes('{{schedule roomfinishes}}') && TPL.TEMPLATES.find((x) => x.id === 'spec')?.text.includes('{{specification}}') && t('sx.su889.tpl.working') === 'Working drawing schedules', 'two templates ship: Working drawing schedules (doors, windows, finishes) and Specification');
  void TB; void QF;

  // ================================================================================================ MW.203 formula columns and cells typed in
  console.log('== MW.203 formula columns, and cells you type in or paste into');
  {
    const SC = await import(path.join(APP, 'schedule-cells.js'));
    const e2 = await boot(new TextEncoder().encode(N.newBuilding({ name: 'Cells', levels: N.stackLevels(1, 3000, () => 'Ground'), fileName: 'c.ifc', now: new Date('2026-12-07T12:00:00Z') })));
    const W2 = () => new ModelWriter(WebIFC, e2.api, e2.mid);
    const g = OPS.snapshotModel(e2).levels[0];
    // 8000 x 4000 with two cross walls: three rooms; four doors in the south wall
    const seg = (a, b) => ({ a, b });
    e2.modelChange(OPS.drawWalls({ storey: g.guid, typeKey: 'int-2x4', height: 2700, segs: [seg([0, 0], [9000, 0]), seg([9000, 0], [9000, 4000]), seg([9000, 4000], [0, 4000]), seg([0, 4000], [0, 0])] }));
    e2.modelChange(OPS.drawWalls({ storey: g.guid, typeKey: 'int-2x4', height: 2700, segs: [seg([3000, 0], [3000, 4000]), seg([6000, 0], [6000, 4000])] }));
    const sw = OPS.snapshotModel(e2).walls.find((x) => near(x.a[1], 0) && near(x.b[1], 0));
    for (const [offset, width] of [[500, 900], [2000, 750], [3500, 800], [6500, 1000]]) e2.modelChange(OPS.placeOpening({ wall: sw.guid, typeKey: 'door-single', offset, width, height: 2100, sill: 0, hand: 'a', face: 'left' }));
    const sched = () => SD.modelSchedules(e2, { units: 'm', t });
    const ctx2 = () => ({ w: W2(), units: 'm', t, project: '', standard: {} });
    let m2 = sched(); SD.withTables(m2.all, m2.snap);
    ok(m2.all.doors.table.rows.length === 4 && m2.snap.derived.spaces.length === 3, 'four doors, three rooms', [m2.all.doors.table.rows.length, m2.snap.derived.spaces.length]);

    // an old set-up is read and saved as before
    const old = { id: 'old', name: 'Old', source: 'doors', layout: { totals: 'grand' }, props: [] };
    ok(JSON.stringify(SL.cleanSetups([old]).setups[0]) === JSON.stringify(old), 'a set-up without formulas is unchanged', SL.cleanSetups([old]).setups[0]);
    const before = JSON.stringify(SD.fillSetup(m2.all, old, ctx2()).laid);
    const setup = { id: 'fx', name: 'Door areas', source: 'doors', layout: { columns: ['mark', 'width'] }, props: [], formulas: [{ id: 'area', label: 'Area', expr: 'width * height', unit: 'm' }, { id: 'check', label: 'Check', expr: 'if(width < 0.8, "narrow", "ok")', unit: 'm' }, { id: 'bad', label: 'Bad', expr: 'width +' }] };
    const cleaned = SL.cleanSetups([setup]);
    ok(cleaned.setups[0].formulas.length === 2 && cleaned.errors.length === 1 && /Bad.*cannot be read/.test(cleaned.errors[0]), 'a formula that cannot be read is dropped with words', cleaned.errors);
    e2.modelChange(SL.saveSetupsOp([old, setup]));
    const back = SL.readSetups(W2());
    ok(back.length === 2 && back[1].formulas?.map((f) => f.label).join() === 'Area,Check' && !('formulas' in back[0]), 'formulas are kept in the file', back);
    m2 = sched(); SD.withTables(m2.all, m2.snap);
    ok(JSON.stringify(SD.fillSetup(m2.all, back[0], ctx2()).laid) === before, 'the old set-up lays out the same');
    let f = SD.fillSetup(m2.all, back[1], ctx2());
    // widths 0.9 0.75 0.8 1.0 x 2.1 = 1.89 1.575 1.68 2.1 = 7.245 m²
    ok(f.laid.colIds.join() === 'mark,width,fx-area,fx-check', 'a set-up that names its columns still shows its formula columns', f.laid.colIds);
    const rows = f.laid.lines.filter((l) => l.kind === 'row');
    ok(rows.map((l) => l.vals[2]).reduce((a, b) => a + b, 0) === 7245000 && rows[1].cells[3] === 'narrow' && rows[2].cells[3] === 'ok', 'areas and words per row', rows.map((l) => l.cells));
    const total = f.laid.lines.at(-1);
    ok(total.kind === 'total' && total.vals[2] === 7245000 && /^7\.2[45] m²$/.test(total.cells[2]), 'the area column is totalled', total);
    const sheet = SL.sheetOf(f.laid, 'm');
    ok(sheet.rows[1][2].v === 1.89 && sheet.rows.at(-1)[2].v === 7.245, 'numbers in the workbook', [sheet.rows[1][2], sheet.rows.at(-1)[2]]);
    ok(SL.flat(f.laid).head.join() === 'Mark,' + f.laid.head[1] + ',Area,Check', 'sheets and CSV take the columns', SL.flat(f.laid).head);
    const ft = SD.fillSetup((() => { const x = SD.modelSchedules(e2, { units: 'ftin', t }); SD.withTables(x.all, x.snap); return x.all; })(), back[1], { ...ctx2(), units: 'ftin' });
    ok(ft.laid.lines.filter((l) => l.kind === 'row').map((l) => l.vals[2] + l.cells[3]).join() === rows.map((l) => l.vals[2] + l.cells[3]).join(), 'the same result in feet and inches');

    // which cells can be typed in
    const view = (key, props = [], layout = {}) => {
      const x = sched(); SD.withTables(x.all, x.snap);
      const p = SL.withProps(x.all[key].table, props, W2(), { varies: 'varies' });
      const r = SL.layOut(p.table, layout, { units: 'm', t, standard: {} });
      return { ...r, table: p.table, cells: SC.cellsOf({ source: key, table: p.table, laid: r.laid, snap: x.snap, w: W2() }), snap: x.snap };
    };
    let v = view('doors', [{ name: 'Fire rating' }]);
    const at = (id) => v.laid.colIds.indexOf(id);
    const li = (mark) => v.laid.lines.findIndex((l) => l.cells[0] === mark);
    ok(['mark', 'width', 'height', 'prop-fire-rating'].every((c) => v.cells(0, at(c)).ok) && v.cells(0, at('type')).why === 'fixed' && v.cells(v.laid.lines.length - 1, 0).why === 'line', 'mark, size and property cells can be typed in; type and total cannot');
    const grouped = view('doors', [], { groupBy: 'type', totals: 'groups' });
    ok(grouped.cells(0, 0).why === 'line' && grouped.cells(grouped.laid.lines.findIndex((l) => l.kind === 'subtotal'), 0).why === 'line', 'a group heading or subtotal is read-only');
    const walls = view('walls');
    ok(walls.cells(0, walls.laid.colIds.indexOf('count')).why === 'several', 'a line of several walls is read-only', walls.cells(0, 2));

    const merge = (a, b) => { const bef = new Map(a.before); for (const [id, line] of b.before) if (!bef.has(id) && !a.created.includes(id)) bef.set(id, line); return { created: [...a.created, ...b.created], before: bef, retyped: [...(a.retyped || []), ...(b.retyped || [])] }; };
    const doorsNow = () => OPS.snapshotModel(e2).openings.filter((o) => o.kind === 'door').sort((a, b) => a.offset - b.offset);
    const write = (edits) => { let got = null; e2.modelChange(SC.writeCells(edits, { merge, done: (r) => { got = r; } })); return got; };
    const marks0 = doorsNow().map((o) => o.mark);
    // one mark, and undo
    let ed1 = SC.editOf(v.cells(li(marks0[0]), 0), 'D-07', { units: 'm', shown: marks0[0] });
    write([ed1.edit]);
    ok(doorsNow()[0].mark === 'D-07', 'the mark is the element’s Tag', doorsNow()[0].mark);
    e2.undo(); ok(doorsNow()[0].mark === marks0[0], 'Undo brings the old mark back', doorsNow()[0].mark);
    e2.redo(); ok(doorsNow()[0].mark === 'D-07', 'Redo');
    e2.undo();
    // width: 0.95 in metres
    v = view('doors');
    const wcell = v.cells(li(marks0[1]), at('width'));
    ok(SC.editOf(wcell, '0.05', { units: 'm', shown: 'x' }).error === 'model.err.length' && SC.editOf(wcell, 'wide', { units: 'm', shown: 'x' }).error === 'model.err.length', 'the same limits as Properties');
    write([SC.editOf(wcell, '0.95', { units: 'm', shown: '0.75' }).edit]);
    ok(near(doorsNow()[1].width, 950) && near(doorsNow()[1].height, 2100) && near(doorsNow()[0].width, 900), 'that door is 950 wide, the others as before', doorsNow().map((o) => o.width));
    e2.undo(); ok(near(doorsNow()[1].width, 750), 'undone', doorsNow()[1].width);
    e2.redo(); ok(near(doorsNow()[1].width, 950), 'redone');
    // a height that does not fit the wall is refused, with the model unchanged
    let refused = null;
    v = view('doors');
    try { write([SC.editOf(v.cells(li(marks0[0]), at('height')), '5', { units: 'm', shown: 'x' }).edit]); } catch (e) { refused = e.key; }
    ok(refused === 'model.err.tootall' && near(doorsNow()[0].height, 2100), 'a door taller than its wall is refused', refused);

    // a property: written to the standard set of the element
    v = view('doors', [{ name: 'Fire rating' }]);
    const col = at('prop-fire-rating');
    const two = [li(marks0[0]), li(marks0[2])].map((i) => SC.editOf(v.cells(i, col), 'EI30', { units: 'm', shown: '' }).edit);
    write(two);
    const rated = () => doorsNow().map((o) => W2().readPset(o.id, 'Pset_DoorCommon')?.FireRating || '');
    ok(rated().join() === 'EI30,,EI30,', 'FireRating in Pset_DoorCommon of those two doors only', rated());
    e2.undo(); ok(rated().join('') === '', 'one undo step for both', rated());
    e2.redo(); ok(rated().join() === 'EI30,,EI30,', 'redone', rated());
    // a set two elements share is copied before one of them changes
    {
      const [a, b] = doorsNow();
      e2.modelChange(OPS.op((w) => { const ps = w.pset('Shared_Set', [['Colour', 'IFCLABEL', 'white']]); w.relate(a.id, ps); w.relate(b.id, ps); return { ids: [] }; }));
      v = view('doors', [{ name: 'Colour' }]);
      write([SC.editOf(v.cells(li(a.mark), at('prop-colour')), 'red', { units: 'm', shown: 'white' }).edit]);
      ok(W2().readPset(a.id, 'Shared_Set').Colour === 'red' && W2().readPset(b.id, 'Shared_Set').Colour === 'white', 'only the typed door changes', [W2().readPset(a.id, 'Shared_Set'), W2().readPset(b.id, 'Shared_Set')]);
    }

    // paste: three marks down, one undo step; a column beyond that cannot be typed is skipped and counted
    v = view('doors');
    const grid = v.laid.lines.map((l, i) => (l.kind === 'row' ? l.cells.map((shown, j) => ({ shown, cell: v.cells(i, j) })) : null)).filter(Boolean);
    let p = SC.planPaste(grid, [0, 0], 'A1\r\nA2\r\nA3\r\n', { units: 'm' });
    ok(p.edits.length === 3 && Object.keys(p.skipped).length === 0, 'three cells', p);
    const had = e2.changes.length, was = doorsNow().map((o) => o.mark).join();
    write(p.edits);
    ok(e2.changes.length === had + 1 && ['A1', 'A2', 'A3'].every((x) => doorsNow().some((o) => o.mark === x)), 'three marks in one step', doorsNow().map((o) => o.mark));
    e2.undo(); ok(doorsNow().map((o) => o.mark).join() === was, 'and one undo takes them back', doorsNow().map((o) => o.mark));
    p = SC.planPaste(grid, [3, 0], 'B1\tsliding\nB2', { units: 'm' });
    ok(p.edits.length === 1 && p.skipped.fixed === 1 && p.skipped.outside === 1, 'what cannot be typed is skipped and counted', p.skipped);

    // rooms: name and number through the same operation as Properties
    v = view('rooms');
    write([SC.editOf(v.cells(0, at('name')), 'Study', { units: 'm', shown: v.laid.lines[0].cells[at('name')] }).edit]);
    ok(OPS.snapshotModel(e2).derived.spaces.some((s) => s.name === 'Study'), 'a room renamed');
    ok(SC.editOf(v.cells(0, at('name')), '', { units: 'm', shown: 'x' }).error === 'sched.cell.err.empty', 'a room keeps a name');
  }

  console.log('== MW.220 finishing materials: tile materials, a diagonal floor, offcuts, paint cans, casings');
  {
    const S3 = OPS.snapshotModel(ed);
    const opts = () => ({ fmtLen: (mm) => String(Math.round(mm)), fmtArea: (a) => (a / 1e6).toFixed(2), fmtVol: (v) => (v / 1e9).toFixed(3), t });
    const loops = SD.modelSchedules(ed, { units: 'mm', t }).loopsFor;
    const mk = (extra = {}, tile = {}, room = {}) => ({ format: 'cadcraft-finishes', version: 1, finishes: [
      { id: 'ti', name: 'Floor tile', kind: 'tile', thickness: 8, tile: { length: 300, width: 300, joint: 3, waste: 0, ...tile } },
      { id: 'pa', name: 'Paint', kind: 'coat', thickness: 0, coat: { coats: 2, primer: true, cover: 10, primerCover: 8, cans: [2.5, 10] } }],
      rooms: { [room1.guid]: { floor: 'ti', ...room }, [room2.guid]: { walls: 'pa' } }, zones: [], ...extra });
    const run = (doc) => FM.finishSchedules(doc, S3, loops, opts());
    const A0 = run(mk());
    const M0 = A0.finishmaterials;
    const of = (sc, item) => sc.rows.filter((r) => r[0] === t('fin.mat.' + item));
    ok(M0 && M0.title === 'Finishing materials' && M0.cols.map((c) => c.id).join() === 'item,where,finish,net,length,liters,kg,count,buy', 'the schedule and its columns', M0?.cols);
    // room 101: 4885.7 x 3885.7 = 18.985 m2; adhesive 4 kg/m2 = 75.94 kg
    ok(of(M0, 'adhesive')[0][6] === '75.94' && Number(of(M0, 'grout')[0][5]) > 0 && Number(of(M0, 'spacers')[0][7]) > 100 && /Packs of 100: \d+/.test(of(M0, 'spacers')[0][8]), 'adhesive in kg, grout in liters, spacers counted and packed', [of(M0, 'adhesive')[0], of(M0, 'grout')[0], of(M0, 'spacers')[0]]);
    const g5 = run(mk({}, { joint: 5 })).finishmaterials;
    ok(Number(of(g5, 'grout')[0][5]) > Number(of(M0, 'grout')[0][5]), 'a 5 mm joint takes more grout than 3 mm', [of(g5, 'grout')[0][5], of(M0, 'grout')[0][5]]);
    const paint = of(M0, 'paint')[0], primer = of(M0, 'primer')[0];
    ok(paint && primer && Number(paint[5]) > 0 && /× 10 L|× 2\.5 L/.test(paint[8]) && M0.rows.every((r) => r.length === 9), 'paint and primer in liters with cans', [paint, primer]);
    const D1 = run(mk({}, {}, { pattern: 'diagonal' })), D2 = run(mk({}, { offcuts: true }, { pattern: 'diagonal' }));
    const count = (A) => A.finishtotals.rows.find((r) => r[0] === 'Floor tile');
    ok(count(D1)[3] !== count(A0)[3] && count(D1)[4] !== count(A0)[4] && Number(count(D2)[5]) < Number(count(D1)[5]) && D2.finishtotals.cols.at(-1).id === 'saved' && Number(count(D2).at(-1)) === Number(count(D1)[5]) - Number(count(D2)[5]) && !A0.finishtotals.cols.some((c) => c.id === 'saved'),
      'diagonal changes whole and cut; offcuts lower the tiles to order and a Saved column says how many', [count(A0), count(D1), count(D2)]);
    ok(of(M0, 'casing').length === 0, 'casings are not counted until asked');
    const C = run(mk({ casings: { width: 60, stock: 2400, frame: 100 } })).finishmaterials;
    const cs = of(C, 'casing'), jb = of(C, 'jamb');
    // two doors in int-2x4 (an inner wall, 114.3): 2 x (2 x 2100 + 900 + 120) = 10 440 and 2 x (2 x 2100 + 800 + 120) = 10 240; jambs 14.3 wide
    ok(cs.length === 3 && cs.map((r) => r[4]).sort().join() === '10240,10440,20680' && /Lengths of 2400: \d+/.test(cs.at(-1)[8]) && jb.length === 3 && jb.slice(0, 2).map((r) => r[4]).sort().join() === '5000,5100', 'casing length per door, both faces, the lengths to buy and the jamb extensions', [cs, jb]);
    ed.modelChange(FM.saveFinishesOp(mk({ casings: { width: 70, windows: true } }, { offcuts: true, adhesive: 5 }, { pattern: 'diagonal' })));
    const back = FM.readFinishes(W());
    ok(back.casings.width === 70 && back.casings.windows && back.rooms[room1.guid].pattern === 'diagonal' && back.finishes[0].tile.offcuts && back.finishes[0].tile.adhesive === 5 && back.finishes[1].coat.primer, 'kept in the file and read back', back);
    await call('finishes_set', { rooms: { [room1.guid]: { pattern: 'brick' } } });
    ok(FM.readFinishes(W()).casings?.width === 70 && FM.readFinishes(W()).rooms[room1.guid].pattern === 'brick', 'the assistant tool keeps the casings and sets a floor pattern');
    ok(SD.modelSchedules(ed, { units: 'mm', t }).all.finishmaterials?.rows.length > 0, 'the schedule is among the model\'s schedules');
  }

  console.log('== MW.1129 skirting pieces, bags and a wet room on the real rooms');
  {
    const S4 = OPS.snapshotModel(ed);
    const opts = () => ({ fmtLen: (mm) => String(Math.round(mm)), fmtArea: (a) => (a / 1e6).toFixed(2), fmtVol: (v) => (v / 1e9).toFixed(3), t });
    const loops = SD.modelSchedules(ed, { units: 'mm', t }).loopsFor;
    const mk = (extra = {}, sub = {}, room = {}) => ({ format: 'cadcraft-finishes', version: 1, finishes: [{ id: 'ti', name: 'Floor tile', kind: 'tile', thickness: 8, tile: { length: 300, width: 300, joint: 3, waste: 0 }, substrate: { name: 'Screed', thickness: 50, ...sub } }],
      rooms: { [room1.guid]: { floor: 'ti', skirting: { name: 'Oak 70', height: 70 }, ...room } }, zones: [], ...extra });
    const run = (doc) => FM.finishSchedules(doc, S4, loops, opts());
    const ins = FM.roomInputs(S4, loops).find((r) => r.key === room1.guid);
    ok(ins.edges.every((e) => Array.isArray(e.a) && Array.isArray(e.b) && e.ring === 0), 'each edge of a room hands over its two points and its ring', ins.edges[0]);
    const plain = run(mk()).finishmaterials;
    ok(!plain.rows.some((r) => /Skirting|Waterproofing|Bags/.test(r[0])), 'nothing typed: no skirting piece, bag or wet-room line');
    const X = run(mk({}, { bagYield: 12.5 }, { skirting: { name: 'Oak 70', height: 70, stock: 2400, caps: 'door' }, wet: { height: 2000, cover: 1, coats: 2, band: 120 } })).finishmaterials;
    const line = (item) => X.rows.find((r) => r[0] === t('fin.mat.' + item));
    const doorsHere = ins.edges.flatMap((e) => e.openings).filter((o) => o.door).length;
    ok(line('skirtinside')[7] === '4' && line('skirtoutside')[7] === '0' && Number(line('skirtcaps')[7]) === 2 * doorsHere && /Lengths of 2400: \d+/.test(line('skirtjoiners')[8]), 'a rectangular room: 4 inside corners, no outside, two caps a door, joiners with lengths to buy', X.rows.filter((r) => /Skirting/.test(r[0])));
    // 4885.7 x 3885.7 = 18.985 m2 x 50 mm = 949.2 liters / 12.5 = 75.9: 76 bags
    ok(line('bags')[7] === '76' && Number(line('bags')[5]) > 949 && Number(line('bags')[5]) < 950, 'screed in bags: 949 liters, 76 bags of 12.5', line('bags'));
    ok(line('waterproof') && Number(line('waterproof')[5]) > 0 && Number(line('waterband')[4]) > 15000 && /rounded up/.test(X.note) && /wet height/.test(X.note), 'wet room: area, liters, band, and the rules in the note', [line('waterproof'), line('waterband')]);
    const back = FM.finishSchedules({ ...mk({}, {}, { floorStart: 'tr' }) }, S4, loops, opts());
    ok(back.finishtotals.rows.length === 1, 'a floor start in the document is read');
  }

  // ================================================================================================ MW.860 materials and sizes in the schedules; the furniture schedule
  console.log('== MW.860 materials and sizes typed in the schedules; the furniture schedule');
  {
    const SC = await import(path.join(APP, 'schedule-cells.js'));
    const MC = await import(path.join(APP, 'schedule-model-cells.js'));
    const FO = await import(path.join(APP, 'family-ops.js'));
    const TR = await import(path.join(APP, 'trust-agents.js'));
    const M = await boot(new TextEncoder().encode(N.newBuilding({ name: 'Furnished', levels: N.stackLevels(1, 3000, () => 'Level 1'), fileName: 'f.ifc', now: new Date('2026-12-14T12:00:00Z') })));
    const l1 = OPS.snapshotModel(M).levels[0];
    const C = [[0, 0], [6000, 0], [6000, 4000], [0, 4000]];
    M.modelChange(OPS.drawWalls({ storey: l1.guid, segs: C.map((p, i) => ({ a: p, b: C[(i + 1) % 4] })), typeKey: 'concrete-200', height: 2700 }));
    M.modelChange(OPS.drawWalls({ storey: l1.guid, segs: [{ a: [3000, 0], b: [3000, 4000] }], typeKey: 'int-2x4', height: 2700 }));
    for (const x of [500, 1600]) M.modelChange(FO.placeFamily({ storey: l1.guid, family: 'fam-desk', x, y: 1000 }));
    M.modelChange(FO.placeFamily({ storey: l1.guid, family: 'fam-desk', x: 4000, y: 1000, values: { Width: 1600 } }));
    const read = () => { const r = SD.modelSchedules(M, { units: 'mm', t }); SD.withTables(r.all, r.snap); return r; };
    const layout = (r, k) => SL.layOut(r.all[k].table, {}, { units: 'mm', t, project: '', standard: {}, w: r.w }).laid;
    const cellsFor = (r, k) => { const laid = layout(r, k); const model = MC.modelCells(M, laid.lines.flatMap((l) => (l.kind === 'row' ? l.ids : []))); return { laid, cell: SC.cellsOf({ source: k, table: r.all[k].table, laid, snap: r.snap, w: r.w, model }), at: (id) => laid.colIds.indexOf(id) }; };
    let r = read();
    let f = r.all.furniture;
    ok(f && f.rows.length === 2 && f.total.at(-1) === '3' && f.rows.map((x) => x.at(-1)).sort().join() === '1,2' && f.head.length === 8, 'furniture: three desks in two lines (two alike), count 3', f && f.rows);
    ok(f.rows.every((x) => x[2] === 'Level 1' && x[4] === '700' && x[5] === '740') && f.rows.map((x) => x[3]).sort().join() === '1400,1600', 'furniture: level, width, depth, height', f.rows);
    ok(SD.modelSchedules(M, { units: 'mm', t }).all.walls.head.at(-1) === t('sched.col.material') && r.all.doors.head.includes(t('sched.col.material')), 'walls and doors have the Material column');
    let F = cellsFor(r, 'walls');
    const rowOf = (laid, re) => laid.lines.findIndex((l) => l.kind === 'row' && re.test(l.cells[0]));
    const conc = rowOf(F.laid, /concrete|200/i), stud = F.laid.lines.findIndex((l, i) => l.kind === 'row' && i !== conc);
    const cc = F.cell(conc, F.at('material')), cs = F.cell(stud, F.at('material'));
    ok(cc.ok && cc.kind === 'model' && cc.n === 4 && !cs.ok && cs.detail === 'layers', 'wall material: the one-layer type is typed for its 4 walls; a layered wall is gray (layers)', [cc, cs]);
    const ct = F.cell(conc, F.at('thickness')), cn = F.cell(conc, F.at('count'));
    ok(ct.ok && ct.column === 'Size.Thickness' && ct.n === 4 && !cn.ok, 'thickness is typed for the 4 walls; the count is not', [ct, cn]);
    const matNow = (rr) => rr.all.walls.rows.map((x) => x.at(-1));
    const before = matNow(r).join('|');
    const e = SC.editOf(cc, 'Rammed earth', { units: 'mm', shown: F.laid.lines[conc].cells[F.at('material')] });
    let plan = MC.planModel(M, [e.edit], { units: 'mm' });
    ok(plan.n === 4 && plan.others === 0 && plan.changes === 4, 'the plan says 4 walls, nothing outside the row', plan);
    const steps = M.changes.length;
    let said = null;
    M.modelChange(SC.writeCells([e.edit], { merge: TR.mergeJournals, units: 'mm', scope: 'type', done: (d) => { said = d; } }));
    ok(matNow(read()).includes('Rammed earth') && said.changed === 4 && !said.failed.length && M.changes.length === steps + 1, 'the four walls take the material in one step', [matNow(read()), said]);
    M.undo();
    ok(matNow(read()).join('|') === before, 'one Undo puts it back', matNow(read()));
    // a row that stands for only some of a type's walls: the others are counted before anything is written
    const two = { ...e.edit, guids: e.edit.guids.slice(0, 2) };
    plan = MC.planModel(M, [two], { units: 'mm' });
    ok(plan.ask && plan.n === 2 && plan.others === 2, 'two of the four typed: two more share the type', plan);
    r = read(); F = cellsFor(r, 'furniture');
    const wide = F.laid.lines.findIndex((l) => l.kind === 'row' && l.cells[3] === '1400');
    const cw = F.cell(wide, F.at('width'));
    ok(cw.ok && cw.n === 2, 'furniture width: the line of two desks is typed', cw);
    const we = SC.editOf(cw, '1500', { units: 'mm', shown: '1400' });
    plan = MC.planModel(M, [we.edit], { units: 'mm' });
    ok(plan.n === 2 && plan.changes === 2 && plan.others === 0, 'both desks of the size, none besides', plan);
    M.modelChange(SC.writeCells([we.edit], { merge: TR.mergeJournals, units: 'mm', scope: 'type' }));
    ok(read().all.furniture.rows.map((x) => x[3]).sort().join() === '1500,1600', 'the two desks are 1500 wide', read().all.furniture.rows);
    M.undo();
    ok(read().all.furniture.rows.map((x) => x[3]).sort().join() === '1400,1600', 'Undo puts them back');
    r = read(); F = cellsFor(r, 'furniture');
    const m1 = F.cell(wide, F.at('material')), nm = F.cell(wide, F.at('name'));
    ok(!nm.ok, 'a furniture name is not typed here', nm);
    ok(m1.ok || (!m1.ok && m1.detail), 'furniture material: typed, or gray with its reason', m1);
    const paste = SC.planPaste([[{ cell: cc, shown: 'Concrete' }]], [0, 0], 'Brick', { units: 'mm' });
    ok(paste.edits.length === 1 && paste.edits[0].kind === 'model' && paste.edits[0].guids.length === 4, 'paste makes the same edit', paste);
    ok(SC.editOf(ct, 'abc', { units: 'mm', shown: '200' }).error === 'model.err.length', 'a size that is not a length is refused');
  }

  console.log('\n' + good + ' ok, ' + bad + ' failed');
  return bad ? 1 : 0;
}
