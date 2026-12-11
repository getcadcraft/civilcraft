/* SPDX-License-Identifier: Apache-2.0 */
/**
 * `node bin/test-bimcraft.mjs --opening-kinds` (0.14 MW.221): pivot, revolving and louvred doors, tilt and turn, louvred and roof
 * windows, glazing bars and sectional garage doors: settings, solids, plan symbols, the model (psets, IFC operations), copies,
 * walk, elevation marks, schedule, save and reopen, an older window unchanged.
 */
import path from 'node:path';
import fs from 'node:fs';

export async function openingKindsMode({ APP, WebIFC, IfcModel, quiet }) {
  let bad = 0, good = 0;
  const ok = (c, label, d = '') => { if (c) good++; else bad++; console.log((c ? '  ok   ' : '  FAIL ') + label + (!c && d !== '' ? ' (' + JSON.stringify(d)?.slice(0, 500) + ')' : '')); };
  const near = (a, b, e = 0.01) => Math.abs(a - b) <= e;
  const imp = (f) => import(path.join(APP, f));
  const K = await imp('opening-kinds.js'), MO = await imp('model-openings.js');

  console.log('== MW.221 (a): settings and shapes');
  const T = (k) => MO.openingType(k);
  ok(['door-pivot', 'door-revolving', 'door-louvred', 'win-tiltturn', 'win-louvred', 'win-roof'].every((k) => T(k) && MO.openingTypeName(T(k)) !== 'model.ot.' + k), 'six new kinds, each with a name');
  ok(K.cleanDetail(T('win-casement'), {}) === null && K.cleanDetail(T('door-single'), { barsAcross: 3 }) === null, 'no bars asked, or no glass: nothing kept');
  const d = K.cleanDetail(T('win-casement'), { barsAcross: 2, barsUp: 30 });
  ok(d.barsAcross === 2 && d.barsUp === 8 && d.barWidth === 22, 'bars held to 0..8, width 22 to start', d);
  ok(K.cleanDetail(T('door-garage'), undefined, true).panels === 4 && K.cleanDetail(T('door-garage'), undefined) === null, 'a new garage door has sections; an older one stays one slab');
  ok(K.blades(0, 1000, { pitch: 100 }).n === 10 && K.blades(0, 1000, { blades: 4, pitch: 100 }).pitch === 250, 'blades by pitch, or by count');
  const parts = MO.windowParts(T('win-casement'), { width: 900, height: 1200, face: 'left' }, 200);
  ok(K.barSolids(parts, T('win-casement'), { barsAcross: 2, barsUp: 3, barWidth: 20 }).length === 5, '2 across, 3 up: five bars');
  const rev = K.kindSolids(T('door-revolving'), { width: 2000, height: 2300, face: 'left' }, 200, { wings: 3 });
  ok(rev.length === 16 + 3 + 2 && rev.every((q) => q.poly && q.z1 > q.z0), 'revolving: curved side walls, 3 wings, post and canopy', rev.length);
  ok(K.kindSolids(T('door-garage'), { width: 4800, height: 2100, face: 'left' }, 200, { panels: 5 }).filter((q) => q.style === 'garage').length === 5, 'garage: 5 sections');
  ok(K.tiltTurnMarks({ width: 900, height: 1200, hand: 'a' }).length === 4, 'tilt and turn: two triangles');
  const R = await imp('addons/regs/lib/check.js');
  ok(R.openableShare('win-tiltturn') === 1 && R.openableShare('win-louvred') === 0.5 && R.clearOpening({ typeKey: 'door-revolving', width: 2000, height: 2200 }).w === 1000 && R.clearOpening({ typeKey: 'win-louvred', width: 900, height: 900 }).area === 0, 'regulation figures for the new kinds');

  console.log('== MW.221 (b): in a model');
  const N = await imp('new-model.js'), OPS = await imp('model-ops.js'), MW = await imp('model-walls.js');
  const SCH = await imp('model-schedule.js'), RW = await imp('roof-window.js'), WD = await imp('walk-doors.js'), RV = await imp('res-views.js');
  const DM = await imp('res-dormer.js'), WSG = await imp('wall-section-graphics.js');
  const { ModelWriter } = await imp('model-write.js'), { IfcEditor } = await imp('ifc-edit.js');
  const load = async (bytes) => { const engine = await quiet(IfcModel.create)(WebIFC, null); const model = await quiet((b) => engine.load(b))(bytes); return { engine, model, ed: new IfcEditor(WebIFC, engine) }; };
  const text = N.newBuilding({ name: 'Kinds', levels: N.stackLevels(1, 3000, (i) => 'Level ' + (i + 1)), fileName: 'k.ifc', now: new Date('2026-12-07T12:00:00Z') });
  let { ed } = await load(new TextEncoder().encode(text));
  const lv = () => OPS.snapshotModel(ed).levels[0];
  ed.modelChange(OPS.drawWalls({ storey: lv().guid, segs: [{ a: [0, 0], b: [14000, 0] }, { a: [14000, 0], b: [14000, 8000] }, { a: [14000, 8000], b: [0, 8000] }, { a: [0, 8000], b: [0, 0] }], typeKey: MW.typeAt('int-2x4', 200), height: 3000 }));
  const walls = () => OPS.snapshotModel(ed).walls;
  const south = walls().find((x) => x.a[1] === 0 && x.b[1] === 0), north = walls().find((x) => x.a[1] === 8000 && x.b[1] === 8000);
  const place = (wall, typeKey, offset, extra = {}) => { const t = T(typeKey); ed.modelChange(OPS.placeOpening({ wall: wall.guid, typeKey, offset, width: t.width, height: t.height, sill: t.sill || 0, face: wall.extSide, ...extra })); };
  place(south, 'door-pivot', 300, { detail: { pivot: 200 } });
  place(south, 'door-revolving', 2200);
  place(south, 'door-louvred', 5000);
  place(south, 'door-garage', 6500);
  place(north, 'win-tiltturn', 500, { hand: 'b' });
  place(north, 'win-louvred', 2000);
  place(north, 'win-casement', 3500, { detail: { barsAcross: 2, barsUp: 3 } });
  place(north, 'win-casement', 5000);
  place(north, 'win-tiltturn', 6500);
  const ops = () => OPS.snapshotModel(ed).openings;
  const of = (k, i = 0) => ops().filter((o) => o.typeKey === k)[i];
  ok(ops().length === 9, 'nine doors and windows placed', ops().length);
  ok(of('door-pivot').detail.pivot === 200 && of('door-garage').detail.panels === 4 && of('door-revolving').detail.wings === 4 && of('win-casement', 0).detail.barsUp === 3 && of('win-casement', 1).detail === null, 'settings read back; a plain window has none');
  let txt = new TextDecoder().decode(ed.save());
  ok(/\.REVOLVING\./.test(txt) && /\.TILTANDTURNRIGHTHAND\./.test(txt) && /\.TILTANDTURNLEFTHAND\./.test(txt) && /'PivotOffset'/.test(txt) && /\.ROLLINGUP\./.test(txt), 'IFC: REVOLVING, both tilt and turn hands, PivotOffset, ROLLINGUP');
  const sym = (k) => { const o = of(k); return MO.openingSymbol(o, walls().find((w) => w.id === o.wall)); };
  ok(sym('door-pivot').arcs.length === 2 && near(Math.max(...sym('door-pivot').arcs.map((a) => a.r)) + Math.min(...sym('door-pivot').arcs.map((a) => a.r)), T('door-pivot').width - 2 * 38.1), 'pivot plan: a long and a short arc');
  ok(sym('door-revolving').arcs.length === 2 && sym('door-revolving').lines.length === 6, 'revolving plan: a circle and four wings');
  ok(sym('door-garage').dashed.length === 2 && near(Math.hypot(sym('door-garage').dashed[0][2] - sym('door-garage').dashed[0][0], sym('door-garage').dashed[0][3] - sym('door-garage').dashed[0][1]), T('door-garage').height + 300), 'garage plan: two tracks, door height + 300');
  ok(sym('door-louvred').arcs.length === 1 && sym('win-tiltturn').thin.length === 2, 'louvred door swings; tilt and turn plans as a casement');
  const sch = () => { const s = OPS.snapshotModel(ed); return SCH.schedules(s, new Map(), { fmtLen: (v) => String(Math.round(v)), fmtArea: String, t: (k) => k }); };
  const names = [...sch().doors.rows, ...sch().windows.rows].map((r) => r[1]).join('|');
  ok(/Pivot door/.test(names) && /Revolving door/.test(names) && /Louvred door/.test(names) && /Tilt and turn window/.test(names) && /Louvred window/.test(names), 'the schedules name each kind', names);

  console.log('== MW.221 (c): changes');
  ed.modelChange(OPS.changeOpening(of('win-casement', 1).guid, { detail: { barsAcross: 1 } }));
  ok(of('win-casement', 1).detail.barsAcross === 1 && of('win-casement', 1).detail.barsUp === 0, 'bars put on an existing window');
  ed.modelChange(OPS.changeOpening(of('win-casement', 1).guid, { detail: { barsAcross: 0 } }));
  ok(of('win-casement', 1).detail === null, 'and taken off: no set left');
  ed.modelChange(OPS.changeOpening(of('win-tiltturn', 1).guid, { hand: 'b' }));
  txt = new TextDecoder().decode(ed.save());
  ok(of('win-tiltturn', 1).hand === 'b' && of('win-tiltturn', 1).typeId === of('win-tiltturn', 0).typeId, 'a hand flipped takes the other hand\'s type');
  ed.modelChange(OPS.changeOpening(of('door-louvred').guid, { typeKey: 'door-single' }));
  ok(of('door-single').detail === null, 'a change of kind drops the settings of the old one');
  ed.modelChange(OPS.changeOpening(of('door-single').guid, { typeKey: 'door-louvred' }));

  console.log('== MW.221 (d): roof windows');
  ed.modelChange(OPS.placeRoof({ storey: lv().guid, seed: [7000, 4000], pitch: 30, overhang: 300, edges: '' }));
  const w = () => new ModelWriter(ed.W, ed.api, ed.mid);
  const rp = DM.roofPlans(w())[0];
  const voids = () => [...w().hostIndex().voidHost.entries()].filter(([o]) => w().readPset(o, RW.ROOFCUT_PSET));
  let why = '';
  try { ed.modelChange(RW.placeRoofWindow({ roof: rp.roof.guid, at: [7000, 50] })); } catch (e) { why = e.key || e.message; }
  ok(why === 'roofwin.err.edge', 'a window over the eave is refused', why);
  ed.modelChange(RW.placeRoofWindow({ roof: rp.roof.guid, at: [7000, 1800], detail: { barsUp: 1 } }));
  const rw = () => RW.readRoofWindows(w());
  ok(rw().length === 1 && rw()[0].detail.barsUp === 1 && voids().length === 1, 'placed: it voids the roof face', [rw().length, voids().length]);
  ok(rp.roof.parts.includes(voids()[0][1]), 'the hole is in one of the roof\'s slabs');
  why = '';
  try { ed.modelChange(RW.placeRoofWindow({ roof: rp.roof.guid, at: [7200, 1800] })); } catch (e) { why = e.key || e.message; }
  ok(why === 'roofwin.err.overlap', 'a second on top of it is refused', why);
  const row = sch().windows.rows.find((r) => /Roof window/.test(r[1]));
  ok(row && row.includes('model.roof'), 'it is in the window schedule, its host the roof', row);
  ed.modelChange(OPS.changeDerived([rp.roof.guid], { pitch: 40 }));
  const rp2 = DM.roofPlans(w())[0];
  ok(rw().length === 1 && voids().length === 1 && rp2.roof.parts.includes(voids()[0][1]), 'the roof made again: the window and its hole follow');
  ok(!ops().some((o) => o.typeKey === 'win-roof'), 'it is not a wall opening');

  console.log('== MW.221 (e): save and reopen, walk, elevation');
  const bytes = ed.save();
  const re = await load(bytes);
  const s2 = OPS.snapshotModel(re.ed);
  ok(s2.openings.length === 9 && s2.roofWindows.length === 1 && s2.openings.find((o) => o.typeKey === 'win-casement' && o.detail)?.detail.barsUp === 3 && s2.openings.find((o) => o.typeKey === 'door-pivot').detail.pivot === 200, 'reopened: kinds, bars, pivot and the roof window');
  const doors = WD.readDoors(re.ed.api, re.ed.mid, re.model);
  const pv = doors.find((x) => x.pivot);
  ok(pv && near(pv.pivot, 200 / T('door-pivot').width, 1e-6) && doors.some((x) => x.op === 'REVOLVING') && WD.kindOfOperation('REVOLVING').kind === 'fade', 'walk reads the pivot; a revolving door is walked through', pv);
  const built = WD.buildDoor(pv, { cx: 0, cz: 0, ux: 1, uz: 0, len: 1.2192, thick: 0.2 }, 0, 2.3);
  const hinge = WD.doorMotion(built).leaves[0], plain = WD.doorMotion({ ...built, pivot: 0 }).leaves[0];
  ok(near(Math.abs(hinge.hx - plain.hx), 0.2, 1e-6), 'the leaf turns about a point 200 mm in', [hinge.hx, plain.hx]);
  const sm = WSG.sectionModel(new ModelWriter(re.ed.W, re.ed.api, re.ed.mid), s2.levels[0].id, re.model.keyBase || 0);
  const tt = s2.openings.find((o) => o.typeKey === 'win-tiltturn');
  // the wall in front is left out of the elements, so only the window and its own marks are looked at
  const key = (re.model.keyBase || 0) + tt.id;
  const els = [{ key, cls: 'IFCWINDOW', tris: new Float64Array([-1000, 0, -500, 15000, 0, -500, 15000, 0, 3500, -1000, 0, -500, 15000, 0, 3500, -1000, 0, 3500]) }];   // a sheet far behind: it only frames the view
  const view = RV.projectView(els, { dir: [0, -1], ...sm });
  ok(view.lines.filter((l) => l[4] === key && Math.abs(l[0] - l[2]) > 100 && Math.abs(l[1] - l[3]) > 100 && Math.abs(l[0] - l[2]) < 1000).length >= 4, 'elevation: the slanted lines of both triangles', view.lines.length);

  console.log('== MW.221 (f): remove, and an older file');
  const again = OPS.snapshotModel(ed);
  ed.modelChange(OPS.removeElements({ derived: [again.derived.roofs[0].guid] }));
  ok(rw().length === 0 && voids().length === 0 && !/'CadCraft_RoofWindowCut'/.test(new TextDecoder().decode(ed.save())), 'the roof removed takes its window and hole');
  const plainWin = of('win-casement', 1);
  ok(plainWin.detail === null && !w().readPset(plainWin.id, MO.DETAIL_PSET), 'a window without bars carries no new set');

  console.log('== MW.563: named styles');
  const ST = await imp('opening-styles.js'), OPS2 = OPS;
  const g0 = ST.cleanStyle({ name: '  W3\n<b>x</b> ', type: 'win-casement', detail: { barsAcross: 2, barsUp: 99, barWidth: -4 }, width: 1e9, height: 900, sill: 'x' });
  ok(g0 && g0.name === 'W3 <b>x</b>' && g0.detail.barsUp === 8 && g0.detail.barWidth === 22 && g0.width === null && g0.height === 900 && g0.sill === null, 'a style is cleaned through the kind ranges; names are plain text', g0);
  ok(!ST.cleanStyle({ name: 'x', type: 'nope' }) && !ST.cleanStyle({ name: '', type: 'win-casement' }) && !ST.cleanStyle({ name: 'x', type: 'win-casement', kind: 'door' }) && !ST.cleanStyle({ name: 'x', type: 'win-roof' }) && !ST.cleanStyle('x'), 'unknown type, no name, wrong kind, roof window, a string: refused');
  for (const x of [3, 4, 5, 6]) place(north, 'win-casement', 8000 + 1000 * (x - 3));
  place(north, 'win-casement', 12000, { detail: { barsAcross: 2, barsUp: 3 } });
  const wins = () => ops().filter((o) => o.typeKey === 'win-casement' && o.offset >= 7900);
  const w0 = wins().find((o) => o.detail);
  ed.modelChange(OPS.saveOpeningStyle(w0.guid, 'W3'));
  const sty = () => ST.readStyles(w());
  ok(sty().length === 1 && sty()[0].name === 'W3' && sty()[0].detail.barsUp === 3 && wins().find((o) => o.guid === w0.guid).style === sty()[0].id, 'Save as style: the style is in the project and on the window');
  let threw = null; try { OPS.saveOpeningStyle(w0.guid, 'w3')(ed); } catch (e) { threw = e.key; }
  ok(threw === 'ostyle.err.used', 'a name in use is refused', threw);
  const plainW = wins().filter((o) => !o.detail);
  ed.modelChange(OPS.changeOpenings(plainW.map((o) => o.guid), { style: sty()[0].id }));
  ok(wins().length === 5 && wins().every((o) => o.style === sty()[0].id && o.detail?.barsAcross === 2 && o.detail?.barsUp === 3), 'four more with the style: all alike');
  ed.modelChange(OPS.editOpeningStyle(sty()[0].id, { detail: { barsAcross: 1 } }));
  ok(wins().every((o) => o.detail.barsAcross === 1 && o.detail.barsUp === 3), 'edit the style: all five change');
  ed.undo();
  ok(wins().every((o) => o.detail.barsAcross === 2) && sty()[0].detail.barsAcross === 2, 'one undo puts all five and the style back');
  ed.redo();
  const freed = wins()[0];
  ed.modelChange(OPS.changeOpening(freed.guid, { style: null }));
  ed.modelChange(OPS.editOpeningStyle(sty()[0].id, { detail: { barsAcross: 3 } }));
  ok(wins().filter((o) => o.detail.barsAcross === 3).length === 4 && wins().find((o) => o.guid === freed.guid).detail.barsAcross === 1 && wins().find((o) => o.guid === freed.guid).style === null, 'free one: it keeps its settings and four change');
  ed.modelChange(OPS.changeOpening(wins()[1].guid, { detail: { barsUp: 1 } }));
  ok(wins()[1].style === null && wins()[1].detail.barsUp === 1, 'a hand change of the settings frees the element');
  const txt2 = new TextDecoder().decode(ed.save());
  ok(/CadCraft_OpeningStyles/.test(txt2) && /CadCraft_OpeningStyle'/.test(txt2) && !/IFCWINDOWTYPE[^;]*W3/.test(txt2), 'IFC: the style record and the element\'s id are own property sets; no second window type is written');
  const file = ST.styleFileText(sty());
  const back = ST.parseStyleFile(file);
  ok(back.ok && back.styles.length === 1 && back.styles[0].name === 'W3' && back.styles[0].detail.barsAcross === 3 && !('id' in JSON.parse(file).styles[0]) && JSON.parse(file).format === 'cadcraft-opening-styles' && JSON.parse(file).unit === 'mm', 'file round trip: format name, version, mm, no ids');
  const sWhy = (t) => ST.parseStyleFile(t).reason;
  ok(sWhy('nope') === 'ostyle.err.file.json' && sWhy('{"a":1}') === 'ostyle.err.file.format' && sWhy(JSON.stringify({ format: 'cadcraft-opening-styles', version: 9, unit: 'mm', styles: [] })) === 'ostyle.err.file.newer' && sWhy(JSON.stringify({ format: 'cadcraft-opening-styles', version: 1, unit: 'in', styles: [] })) === 'ostyle.err.file.unit' && sWhy(JSON.stringify({ format: 'cadcraft-opening-styles', version: 1, unit: 'mm', styles: [{ name: 'x', type: 'zz' }] })) === 'ostyle.err.file.none' && sWhy('x'.repeat(2e6)) === 'ostyle.err.file.big', 'garbage refused with a reason');
  const mixed = ST.parseStyleFile(JSON.stringify({ format: 'cadcraft-opening-styles', version: 1, unit: 'mm', styles: [{ name: 'A', type: 'win-fixed', detail: { barsUp: 99 } }, { name: 'B', type: 'qq' }, { name: 'a', type: 'win-fixed' }] }));
  ok(mixed.ok && mixed.styles.length === 1 && mixed.styles[0].detail.barsUp === 8 && mixed.refused.length === 2, 'one good style read; the bad one and the repeated name said', mixed);
  // a new project reads the file
  const fresh = await load(new TextEncoder().encode(N.newBuilding({ name: 'Two', levels: N.stackLevels(1, 3000, (i) => 'Level ' + (i + 1)), fileName: 'k2.ifc', now: new Date('2026-12-09T12:00:00Z') })));
  fresh.ed.modelChange(OPS.importOpeningStyles(back.styles, 'both'));
  const w2 = new ModelWriter(fresh.ed.W, fresh.ed.api, fresh.ed.mid);
  ok(ST.readStyles(w2).length === 1 && ST.readStyles(w2)[0].detail.barsAcross === 3, 'Read styles into a new project: W3 is there');
  fresh.ed.modelChange(OPS.importOpeningStyles(back.styles, 'both'));
  ok(ST.readStyles(w2).map((x) => x.name).join('|') === 'W3|W3 (2)', 'a name in use: keep both');
  fresh.ed.modelChange(OPS.importOpeningStyles(ST.parseStyleFile(JSON.stringify({ format: 'cadcraft-opening-styles', version: 1, unit: 'mm', styles: [{ name: 'W3', type: 'win-casement', detail: { barsAcross: 5 } }] })).styles, 'replace'));
  ok(ST.readStyles(w2).length === 2 && ST.readStyles(w2)[0].detail.barsAcross === 5, 'a name in use: replace');
  const re2 = await load(ed.save());
  const w3 = new ModelWriter(re2.ed.W, re2.ed.api, re2.ed.mid), s3 = OPS.snapshotModel(re2.ed).openings.filter((o) => o.typeKey === 'win-casement' && o.offset >= 7900);
  ok(ST.readStyles(w3).length === 1 && s3.filter((o) => o.style === ST.readStyles(w3)[0].id).length === 3, 'save and reopen: styles and uses are kept');
  const lastCopy = ed.modelChange(OPS.copyOpeningStyle(sty()[0].id));
  ok(sty().length === 2 && sty()[1].name === 'W3 copy', 'copy a style');
  ed.modelChange(OPS.deleteOpeningStyle(sty()[0].id));
  ok(sty().length === 1 && wins().every((o) => o.style === null) && wins().filter((o) => o.detail.barsAcross === 3).length === 4, 'delete frees the elements; they keep their settings');
  const oldNames = ops().filter((o) => o.typeKey === 'win-casement').every((o) => o.detail === null || typeof o.detail.barsAcross === 'number');
  ok(oldNames, 'every window still carries its own full settings (an older build draws it as it was)');

  fs.writeFileSync('/tmp/mw221-kinds.ifc', bytes);
  console.log(`MW.221 opening kinds: ${good} ok, ${bad} failed`);
  return bad ? 1 : 0;
}
