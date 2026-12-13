/* SPDX-License-Identifier: Apache-2.0 */
/**
 * `node bin/test-bimcraft.mjs --draw06 [--only df15,df17,…] [--keep]` (0.6, session `bim-draw`): BimCraft's 0.6 drawing
 * work in Node, on models made here (no client files). One section per item as it lands:
 *   df15  where am I working: the project origin and survey point (coords.js readMarkers) on the fixture with a map
 *         conversion and on one with only a site latitude, moved; levelFor; the readout's lines; plan ↔ file and
 *         file ↔ viewer round trips
 * Called by bin/test-bimcraft.mjs with what it has set up (the build's folder, the engine, quiet()).
 */
import path from 'node:path';
import fs from 'node:fs';

export async function draw06Mode({ APP, ROOT, WebIFC, IfcModel, quiet, args = [] }) {
  const only = (() => { const i = args.indexOf('--only'); return i >= 0 ? new Set(String(args[i + 1] || '').split(',')) : null; })();
  const want = (k) => !only || only.has(k);
  let bad = 0, good = 0;
  const ok = (cond, label, detail = '') => { if (cond) good++; else bad++; console.log((cond ? '  ok   ' : '  FAIL ') + label + (!cond && detail ? ' (' + detail + ')' : '')); };
  const near = (a, b, e = 0.01) => Math.abs(a - b) <= e;
  const saved = {};   // name → bytes, validated by IfcOpenShell at the end (when a venv with it is here)
  const danglingRefs = (txt) => {
    const defined = new Set([...txt.matchAll(/^#(\d+)=/gm)].map((m) => m[1])), out = new Set();
    for (const line of txt.split('\n')) for (const m of line.replace(/^#\d+=/, '').replace(/'(?:[^']|'')*'/g, '').matchAll(/#(\d+)/g)) if (!defined.has(m[1])) out.add('#' + m[1]);
    return [...out];
  };
  const { fixtureIfc, GEOREF } = await import(path.join(ROOT, 'tools/bimcraft-test/ifc-fixture.mjs'));
  const { t } = await import(path.join(APP, 'i18n.js'));
  const { ids } = await import(path.join(APP, 'ifc-util.js'));
  /** A fixture (or any IFC text) opened in cc-ifc: { api, mid, w (ModelWriter) }. */
  async function openText(text) {
    const eng = await quiet(IfcModel.create)(WebIFC, null);
    const m = await quiet((b) => eng.load(b))(new TextEncoder().encode(text));
    const { ModelWriter } = await import(path.join(APP, 'model-write.js'));
    return { eng, m, api: eng.api, mid: m.modelID, w: new ModelWriter(WebIFC, eng.api, m.modelID) };
  }

  // ============================================================================================ DF.15 where am I working
  if (want('df15')) {
    console.log('== DF.15 where am I working (coords.js)');
    const CO = await import(path.join(APP, 'coords.js'));
    const { readLevels } = await import(path.join(APP, 'model-levels.js'));
    const { fmtLen } = await import(path.join(APP, 'model-units.js'));
    const { viewerToFile } = await import(path.join(APP, 'ifc-geo.js'));
    const { mul4 } = await import(path.join(APP, 'ifc-util.js'));
    // a map conversion: the survey point (the site's placement, here the origin) gets its map grid coordinates
    let f = await openText(fixtureIfc({ georef: 'map' }));
    let mk = CO.readMarkers(f.api, f.mid);
    ok(mk.unitMm === 1 && mk.same && mk.survey && near(mk.survey.at[0], 0, 1e-6), 'map conversion fixture: the site sits on the project origin (one marker)');
    ok(mk.survey.map && near(mk.survey.map[0], GEOREF.e, 1e-3) && near(mk.survey.map[1], GEOREF.n, 1e-3) && near(mk.survey.map[2], GEOREF.h, 1e-3), 'its map grid coordinates: E ' + GEOREF.e + ', N ' + GEOREF.n + ', H ' + GEOREF.h, mk.survey.map?.join());
    const mt = CO.mapText(mk.georef, mk.survey.map[0], mk.survey.map[1]);
    ok(mt.e === '334 567.800' && mt.n === '6 251 234.500' && mt.unit === 'm', 'map text in the map\'s unit, three decimals: E 334 567.800 N 6 251 234.500 m', JSON.stringify(mt));
    ok(CO.mapText({ mapUnitM: 1200 / 3937 }, 1200 / 3937 * 1000, 0).e === '1 000.000' && CO.mapText({ mapUnitM: 1200 / 3937 }, 0, 0).unit === 'US ft', 'a map in US survey feet reads in US feet');
    // only a latitude on the site, and the whole site moved 5 m east: two markers
    f = await openText(fixtureIfc({ georef: 'site', shift: 5000 }));
    mk = CO.readMarkers(f.api, f.mid);
    ok(!mk.same && near(mk.survey.at[0], 5000, 1e-6) && near(mk.survey.at[1], 0, 1e-6), 'site moved 5 m: the survey point at (5000, 0), apart from the project origin');
    ok(near(mk.survey.lat, GEOREF.latDeg, 1e-9) && near(mk.survey.lon, GEOREF.lonDeg, 1e-9) && near(mk.survey.elev, 42, 1e-9) && mk.survey.map === null, 'its latitude, longitude and elevation from IfcSite; no map grid');
    // levels and the readout
    const levels = readLevels(f.w);
    ok(levels.length === 2 && CO.levelFor(levels, 1500)?.name === 'Level 1' && CO.levelFor(levels, 3000)?.name === 'Level 2' && CO.levelFor(levels, 2999.5)?.name === 'Level 2' && CO.levelFor(levels, -300)?.name === 'Level 1' && CO.levelFor([], 0) === null,
      'levelFor: 1500 on Level 1, 3000 (and a hair under) on Level 2, below the lowest = the lowest');
    const fmt = (mm) => fmtLen(mm, 'mm');
    const r3 = CO.readout({ x: 1234, y: -500, z: 1500, level: levels[0], map: null }, fmt, t);
    ok(r3.length === 2 && r3[0] === 'Level 1, 1500 above its floor' && r3[1] === 'X 1234  Y -500  Z 1500', 'the 3D readout: the level and the height above its floor, then X Y Z', r3.join(' | '));
    const rp = CO.readout({ x: 3810, y: 0, level: null, map: { e: '1.000', n: '2.000', unit: 'm' } }, (mm) => fmtLen(mm, 'ftin'), t);
    ok(rp.length === 2 && rp[0] === 'X 12\'-6"  Y 0"' && rp[1] === 'E 1.000  N 2.000 m', 'the plan readout in feet and inches, with the map grid line', rp.join(' | '));
    // plan ↔ file on a turned, moved storey, and file ↔ viewer
    const a = 30 * Math.PI / 180, M = [Math.cos(a), Math.sin(a), 0, 0, -Math.sin(a), Math.cos(a), 0, 0, 0, 0, 1, 0, 1000, 2000, 3000, 1];
    const p = [1234.5, -678.25], back = CO.fileToPlan(M, CO.planToFile(M, p));
    ok(near(back[0], p[0], 1e-6) && near(back[1], p[1], 1e-6) && near(CO.planToFile(M, [0, 0])[2], 3000, 1e-9), 'a storey turned 30° and raised 3000: plan → file → plan comes back');
    const C = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -12.5, 0.25, 7, 1], place = mul4([0, 0, -1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1], [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 3, 0, -2, 1]);
    const q = [4321, -1200, 2750], v = CO.fileToViewer(q, place, C, 0.001), q2 = viewerToFile(v, place, C, 0.001);
    ok(q2.every((x, i) => near(x, q[i], 1e-6)), 'file → viewer → file comes back (ifc-geo.js viewerToFile is its inverse)');
    // a new building drawn in BimCraft: its site on the origin, levels named
    const N = await import(path.join(APP, 'new-model.js'));
    const text = N.newBuilding({ name: 'Coords', levels: N.stackLevels(2, 3000, (i) => 'Level ' + (i + 1)), fileName: 'c.ifc', now: new Date('2026-10-16T12:00:00Z') });
    f = await openText(text);
    mk = CO.readMarkers(f.api, f.mid);
    ok(mk.same && !!mk.survey && mk.georef === null, 'a new building: the site on the project origin, no georeference');
  }

  /** A new building (n levels) opened in an editor: { ed, levels, OPS }. */
  async function building({ n = 2, h = 3000, schema = null } = {}) {
    const N = await import(path.join(APP, 'new-model.js'));
    const OPS = await import(path.join(APP, 'model-ops.js'));
    const { IfcEditor } = await import(path.join(APP, 'ifc-edit.js'));
    const text = N.newBuilding({ name: 'Draw06', levels: N.stackLevels(n, h, (i) => 'Level ' + (i + 1)), fileName: 'd.ifc', now: new Date('2026-10-16T12:00:00Z') }).replace(schema === 'IFC2X3' ? "FILE_SCHEMA(('IFC4'))" : '\u0000', "FILE_SCHEMA(('IFC2X3'))");   // a 2X3 file: the same text under the older schema (as georef-test does)
    const eng = await quiet(IfcModel.create)(WebIFC, null);
    await quiet((b) => eng.load(b))(new TextEncoder().encode(text));
    const ed = new IfcEditor(WebIFC, eng);
    return { ed, eng, OPS, levels: OPS.snapshotModel(ed).levels };
  }
  const P2 = (p) => p.map((v) => Math.round(v * 1000) / 1000).join(',');

  // ============================================================================================ DF.17 trim, extend, corner
  if (want('df17')) {
    console.log('== DF.17 trim / extend / corner (model-trim.js)');
    const TR = await import(path.join(APP, 'model-trim.js'));
    const m = TR.axisMeet([0, 0], [10, 0], [5, -5], [5, 5]);
    ok(m && near(m.t, 0.5, 1e-12) && near(m.u, 0.5, 1e-12) && P2(m.p) === '5,0' && TR.axisMeet([0, 0], [1, 0], [0, 1], [1, 1]) === null, 'axisMeet: the crossing point and both parameters; parallel lines meet nowhere');
    const edge = { guid: 'E', a: [3000, -2000], b: [3000, 2000], t: 160 };
    let r = TR.trimPlan({ guid: 'W', a: [0, 0], b: [5000, 0] }, edge, [1000, 0]);
    ok(P2(r.a) === '0,0' && P2(r.b) === '3000,0', 'a wall crossing the edge, clicked on its left part: trimmed to the edge\'s centre line, the left part stays');
    r = TR.trimPlan({ guid: 'W', a: [0, 0], b: [5000, 0] }, edge, [4500, 10]);
    ok(P2(r.a) === '3000,0' && P2(r.b) === '5000,0', 'clicked on its right part: the right part stays');
    r = TR.trimPlan({ guid: 'W', a: [0, 0], b: [2000, 0] }, edge, [500, 0]);
    ok(P2(r.a) === '0,0' && P2(r.b) === '3000,0', 'a wall short of the edge: its nearer end extends to it');
    r = TR.trimPlan({ guid: 'W', a: [6000, 0], b: [9000, 0] }, edge, [8000, 0]);
    ok(P2(r.a) === '3000,0' && P2(r.b) === '9000,0', 'beyond the edge on the other side: its start comes back to it');
    ok(TR.trimPlan({ guid: 'W', a: [0, 0], b: [2000, 0] }, { a: [3000, 500], b: [3000, 2000], t: 160 }, [0, 0]).error === 'model.err.trim.miss', 'an edge the wall\'s line passes beside: refused (model.err.trim.miss)');
    ok(TR.trimPlan({ guid: 'W', a: [0, 0], b: [2000, 0] }, { a: [3000, 80], b: [3000, 2000], t: 160 }, [0, 0]).b?.[0] === 3000, 'meeting the edge within half its thickness of its end still counts');
    ok(TR.trimPlan({ guid: 'W', a: [0, 0], b: [2000, 0] }, { a: [0, 500], b: [2000, 500], t: 160 }, [0, 0]).error === 'model.err.trim.parallel', 'a parallel edge: refused');
    { // 0.10 BK.73: a part under 50 mm is made (it is advice now); only under 1 mm is refused (no wall)
      const kept = TR.trimPlan({ guid: 'W', a: [0, 0], b: [3020, 0] }, edge, [3010, 0]);
      ok(!kept.error && Math.abs(Math.hypot(kept.b[0] - kept.a[0], kept.b[1] - kept.a[1]) - 20) < 1e-6, 'a part 20 mm long: kept as asked (BK.73: advice, not a refusal)', JSON.stringify(kept));
      ok(TR.trimPlan({ guid: 'W', a: [0, 0], b: [3000.7, 0] }, edge, [3000.4, 0]).error === 'model.err.trim.short', 'a part under 1 mm: refused (no wall)');
      const ADV = await import(new URL('../../public_html/assets/apps/bimcraft/dev/draw-advice.js', import.meta.url).href);
      ok(ADV.modelAdvice({ walls: [{ guid: 'W', len: 20 }, { guid: 'V', len: 3000 }] }).map((a) => a.code + ':' + a.about[0].id).join() === 'advice.wall.short:W', 'the 20 mm wall is advice in Problems (advice.wall.short)');
    }
    ok(TR.trimPlan({ guid: 'E', a: [0, 0], b: [3020, 0] }, edge, [0, 0]).error === 'model.err.trim.same', 'a wall trimmed to itself: refused');
    {   // MW.271: other kinds as the target and the edge (line-elements.js gives { a, b, t }, and `pts` for a path)
      const beam = { guid: 'B', a: [0, 1000], b: [5000, 1000], t: 300 }, grid = { guid: 'G', a: [3000, 0], b: [3000, 3000], t: 0 };
      ok(TR.trimPlan(beam, grid, [500, 1000]).b[0] === 3000, 'a beam trimmed to a grid line keeps the side clicked');
      const run = { guid: 'P', pts: [[0, 0, 100], [0, 2000, 100], [2000, 2000, 100]], a: [0, 0], b: [2000, 2000], t: 50 };
      const duct = { guid: 'D', a: [3000, 0], b: [3000, 4000], t: 400 };
      const x = TR.trimPlan(run, duct, [1900, 2000]);
      ok(x.pts?.length === 3 && near(x.b[0], 3000) && near(x.b[1], 2000), 'a path extended at its end to a duct', JSON.stringify(x));
      const c = TR.trimPlan(run, { guid: 'E2', a: [1000, 1000], b: [1000, 3000], t: 100 }, [0, 500]);
      ok(c.pts?.length === 3 && near(c.b[0], 1000) && near(c.pts[0][1], 0), 'a path cut where it crosses the edge', JSON.stringify(c));
      const k = TR.cornerPlan({ guid: 'B1', a: [0, 0], b: [4000, 0], t: 300 }, [500, 0], { guid: 'B2', a: [3000, -1000], b: [3000, 2000], t: 300 }, [3000, 1500]);
      ok(Array.isArray(k) && near(k[0].b[0], 3000) && near(k[1].a[1], 0) && near(k[1].b[1], 2000), 'two crossing beams cornered', JSON.stringify(k));
      const k2 = TR.cornerPlan(run, [1900, 2000], { guid: 'B3', a: [3000, 0], b: [3000, 1500], t: 300 }, [3000, 100]);
      ok(Array.isArray(k2) && near(k2[0].b[0], 3000) && near(k2[1].b[1], 2000), 'a path and a beam cornered', JSON.stringify(k2));
    }
    const c = TR.cornerPlan({ guid: 'A', a: [0, 0], b: [4000, 0] }, [1000, 0], { guid: 'B', a: [5000, 1000], b: [5000, 4000] }, [5000, 3000]);
    ok(P2(c[0].b) === '5000,0' && P2(c[1].a) === '5000,0' && P2(c[0].a) === '0,0' && P2(c[1].b) === '5000,4000', 'corner: both walls run to where their centre lines meet');
    const c2 = TR.cornerPlan({ guid: 'A', a: [0, 0], b: [6000, 0] }, [1000, 0], { guid: 'B', a: [5000, -1000], b: [5000, 4000] }, [5000, 3000]);
    ok(P2(c2[0].b) === '5000,0' && P2(c2[1].a) === '5000,0', 'corner of two crossing walls: each keeps the side clicked');

    // in a model: a room left open at one corner is closed by Corner; a wall through the building is trimmed back to it
    const B = await building();
    const { ed, OPS, levels } = B;
    const L1 = levels[0].guid, top = levels[1].guid;
    const draw = (segs, typeKey = 'ext-2x6') => ed.modelChange(OPS.drawWalls({ storey: L1, segs, typeKey, topLevel: top, height: 3000, extSide: 'right' }));
    draw([{ a: [0, 0], b: [5000, 0] }]);
    draw([{ a: [6000, 500], b: [6000, 4000] }, { a: [6000, 4000], b: [0, 4000] }, { a: [0, 4000], b: [0, 0] }]);
    let s = OPS.snapshotModel(ed);
    const south = s.walls.find((x) => near(x.a[1], 0) && near(x.b[1], 0)), east = s.walls.find((x) => near(x.a[0], 6000) && near(x.b[0], 6000));
    ok(s.derived.spaces.length === 0, 'an open corner: no room yet');
    const n0 = ed.changes.length;
    const cp = TR.cornerPlan(south, [2000, 0], east, [6000, 2000]);
    ed.modelChange(TR.reshapeWalls([{ guid: south.guid, ...cp[0] }, { guid: east.guid, ...cp[1] }]), { label: 'Corner', verb: 'Joined' });
    s = OPS.snapshotModel(ed);
    const s2 = s.walls.find((x) => x.guid === south.guid), e2 = s.walls.find((x) => x.guid === east.guid);
    ok(ed.changes.length === n0 + 1 && P2(s2.b) === '6000,0' && P2(e2.a) === '6000,0', 'Corner: one undo step, the south wall runs to x 6000 and the east wall down to y 0');
    ok(s.derived.spaces.length === 1 && near(s.derived.spaces[0].area || 0, 0, 1e9), 'the room closes: a space is found', String(s.derived.spaces.length));
    // an inside wall drawn right through the building, with a door on the part outside
    ed.modelChange(OPS.drawWalls({ storey: L1, segs: [{ a: [2500, -1500], b: [2500, 5500] }], typeKey: 'int-2x4', topLevel: top, height: 3000 }));
    s = OPS.snapshotModel(ed);
    const thru = s.walls.find((x) => x.typeKey === 'int-2x4');
    ed.modelChange(OPS.placeOpening({ wall: thru.guid, typeKey: 'door-single', offset: 100, face: 'left' }));
    s = OPS.snapshotModel(ed);
    ok(s.openings.length === 1, 'a door on the part of it outside the building');
    const southNow = s.walls.find((x) => x.guid === south.guid);
    const tp = TR.trimPlan(thru, southNow, [2500, 2000]);
    ed.modelChange(TR.reshapeWalls([{ guid: thru.guid, ...tp }]), { label: 'Trim', verb: 'Trimmed' });
    s = OPS.snapshotModel(ed);
    const t2 = s.walls.find((x) => x.guid === thru.guid);
    ok(P2(t2.a) === '2500,0' && P2(t2.b) === '2500,5500' && s.openings.length === 0, 'trimmed to the south wall, the inside part kept: the door on the part cut off goes with it');
    const north = s.walls.find((x) => near(x.a[1], 4000) && near(x.b[1], 4000));
    ed.modelChange(TR.reshapeWalls([{ guid: thru.guid, ...TR.trimPlan(t2, north, [2500, 1000]) }]), { label: 'Trim' });
    s = OPS.snapshotModel(ed);
    const t3 = s.walls.find((x) => x.guid === thru.guid);
    ok(P2(t3.a) === '2500,0' && P2(t3.b) === '2500,4000' && s.derived.spaces.length === 2, 'trimmed to the north wall too: it now splits the room in two');
    const { wallOutlines } = await import(path.join(APP, 'model-walls.js'));
    const polys = wallOutlines(s.walls.map((x) => ({ key: x.guid, a: x.a, b: x.b, t: x.t })));
    const pt = polys.get(thru.guid), ys = pt.map((q) => q[1]);
    ok(near(Math.min(...ys), south.t / 2, 0.5) && near(Math.max(...ys), 4000 - north.t / 2, 0.5), 'its outline stops at the faces of the walls it meets (clean T joins)', ys.map((y) => Math.round(y)).join(','));
    // a door the cut would pass through refuses the change
    ed.modelChange(OPS.placeOpening({ wall: thru.guid, typeKey: 'door-single', offset: 1500, face: 'left' }));
    s = OPS.snapshotModel(ed);
    const nChanges = ed.changes.length, mid = { guid: 'M', a: [0, 2000], b: [6000, 2000], t: 100 };
    let key = ''; try { ed.modelChange(TR.reshapeWalls([{ guid: thru.guid, ...TR.trimPlan(s.walls.find((x) => x.guid === thru.guid), mid, [2500, 500]) }])); } catch (e) { key = e.key; }
    ok(key === 'model.err.trim.cuts' && ed.changes.length === nChanges && OPS.snapshotModel(ed).openings.length === 1, 'a trim through a door: refused (model.err.trim.cuts), nothing changed');
    // undo / redo
    ed.undo();
    s = OPS.snapshotModel(ed);
    ok(P2(s.walls.find((x) => x.guid === thru.guid).b) === '2500,4000' && s.openings.length === 0, 'undo takes the door off again');
    ed.undo();
    s = OPS.snapshotModel(ed);
    ok(P2(s.walls.find((x) => x.guid === thru.guid).b) === '2500,5500', 'undo: back through the north wall');
    ed.redo();
    s = OPS.snapshotModel(ed);
    ok(P2(s.walls.find((x) => x.guid === thru.guid).b) === '2500,4000' && s.derived.spaces.length === 2, 'redo: trimmed again, two rooms');
    // the saved file reopens with the walls where they were left
    const back = await openText(new TextDecoder().decode(ed.save()));
    const { readWalls } = await import(path.join(APP, 'model-walls.js'));
    const rw = readWalls(back.w).find((x) => x.guid === thru.guid);
    ok(rw && P2(rw.a) === '2500,0' && P2(rw.b) === '2500,4000', 'saved and reopened in cc-ifc: the trimmed wall is where it was left');
  }

  // ============================================================================================ DF.16 grids and columns
  if (want('df16')) {
    console.log('== DF.16 grids (model-grids.js) and columns (model-columns.js)');
    const G = await import(path.join(APP, 'model-grids.js'));
    const C = await import(path.join(APP, 'model-columns.js'));
    const { ModelWriter } = await import(path.join(APP, 'model-write.js'));
    ok(['1', '9', 'A', 'H', 'N', 'Z', 'AZ', 'A.1', 'B9'].map(G.nextTag).join(' ') === '2 10 B J P AA BA A.2 B10', 'nextTag: numbers count on, letters skip I and O, Z → AA, A.1 → A.2');
    const lay = G.gridLayout({ origin: [0, 0], u: { count: 3, spacing: 6000 }, v: { count: 2, spacing: 7000 }, extend: 1500 });
    const L2 = lay.find((x) => x.tag === '2'), LB = lay.find((x) => x.tag === 'B');
    ok(lay.map((x) => x.tag).join() === '1,2,3,A,B' && P2(L2.a) === '6000,-1500' && P2(L2.b) === '6000,8500' && P2(LB.a) === '-1500,7000' && P2(LB.b) === '13500,7000', 'gridLayout: 1, 2, 3 across at 6000, A, B up at 7000, 1500 past the last lines');
    const rot = G.gridLayout({ origin: [1000, 1000], angle: 90, u: { count: 1, spacing: 1 }, v: { count: 0 }, extend: 0 });
    ok(P2(rot[0].a) === '1000,1000' && P2(rot[0].b) === '1000,1000' && G.gridLayout({ u: { count: 3, spacing: [5000, 4000] }, v: { count: 1 } }).filter((x) => x.fam === 'u').map((x) => Math.round(x.a[0])).join() === '0,5000,9000', 'a turned layout; a list of spacings');
    const sn = G.gridSnap(lay);
    ok(sn.lines.length === 5 && sn.points.length === 6 && sn.points.some((q) => P2(q) === '6000,7000'), 'gridSnap: five lines, six crossings (2 / B at 6000, 7000)');
    const seen = G.gridsInView(lay, [0, -1]);   // the south elevation looks north… (dir = where the eye looks: here −Y = south)
    ok(seen.map((x) => x.tag + '@' + Math.round(x.x)).join() === '3@-12000,2@-6000,1@0' && G.gridsInView(lay, [1, 0]).map((x) => x.tag).join() === 'B,A', 'gridsInView: a view along the numbered lines sees 1, 2, 3 end on (x along its right); one along the lettered lines sees A, B');
    const PDF = await import(path.join(APP, 'model-pdf.js'));
    const pdf = PDF.planPdf({ walls: [], grids: lay.map((x) => ({ ...x, bubbles: 'both' })) }, { title: 'Grid test', units: 'mm' });
    const ptxt = new TextDecoder('latin1').decode(pdf.bytes);
    ok(['(1)', '(2)', '(3)', '(A)', '(B)'].every((x) => (ptxt.match(new RegExp('\\' + x.slice(0, -1) + '\\)', 'g')) || []).length >= 2), 'the plan PDF prints every label twice (a bubble at each end)');
    const SH = await import(path.join(APP, 'res-sheets.js'));
    const set = SH.buildSet({ plans: [{ title: 'Plan', scene: { walls: [], grids: lay.map((x) => ({ ...x, bubbles: 'end' })) } }], elevations: [{ title: 'South', view: { lines: [[-1000, 0, 13000, 0], [-1000, 3000, 13000, 3000]], cuts: [], bounds: { x0: -13000, y0: 0, x1: 1000, y1: 3000 }, grids: seen } }] }, { units: 'mm' });
    const texts = (sh) => sh.items.filter((i) => i.t === 'text').map((i) => i.s);
    ok(['1', '2', '3', 'A', 'B'].every((tg) => texts(set[0]).filter((x) => x === tg).length === 1) && ['1', '2', '3'].every((tg) => texts(set[1]).includes(tg)), 'the sheets: the plan\'s bubbles at one end (Bubbles: End), the elevation\'s bubbles over 1, 2, 3');
    // in a model
    const B = await building();
    const { ed, OPS, levels } = B;
    const L1 = levels[0].guid, top = levels[1].guid;
    const w = () => new ModelWriter(WebIFC, ed.api, ed.mid);
    const n0 = ed.changes.length;
    ed.modelChange(G.placeGrid({ storey: L1, axes: lay }), { label: 'Grid', verb: 'Placed' });
    let gr = G.readGrids(w());
    ok(ed.changes.length === n0 + 1 && gr.length === 1 && gr[0].own && gr[0].axes.length === 5, 'placed: one undo step, one grid of five lines');
    let txt = new TextDecoder().decode(ed.save());
    ok(/IFCGRID\('[^']+',#\d+,'Grid',\$,\$,#\d+,#\d+,\(#\d+,#\d+,#\d+\),\(#\d+,#\d+\),\$,\.RECTANGULAR\.\)/.test(txt), 'IfcGrid: three numbered lines in UAxes, two lettered in VAxes, RECTANGULAR');
    ok((txt.match(/IFCGRIDAXIS\('[123AB]',#\d+,\.T\.\)/g) || []).length === 5 && /IFCGEOMETRICCURVESET\(\(#\d+,#\d+,#\d+,#\d+,#\d+\)\)/.test(txt) && /'FootPrint','GeometricCurveSet'/.test(txt), 'five IfcGridAxis with their labels; a FootPrint curve set for other programs');
    const gid = gr[0].id, bld = ids(ed.api, ed.mid, 'IFCBUILDING')[0];
    ok(ids(ed.api, ed.mid, 'IFCRELCONTAINEDINSPATIALSTRUCTURE').some((r) => { const l = ed.api.GetLine(ed.mid, r, false); return l.RelatingStructure?.value === bld && (l.RelatedElements || []).some((h) => h.value === gid); }), 'contained in the building (every level shows it)');
    const plan2 = G.toPlan(w(), levels[1].id, gr)[0].axes.find((x) => x.tag === '2');
    ok(P2(plan2.a) === '6000,-1500', 'on Level 2\'s plan the lines are where Level 1 has them');
    // reopen
    let back = await openText(txt);
    gr = G.readGrids(back.w);
    ok(gr[0].axes.map((x) => x.tag + x.fam).join() === '1u,2u,3u,Av,Bv' && P2(gr[0].axes.find((x) => x.tag === 'B').b) === '13500,7000', 'saved and reopened in cc-ifc: the same lines, labels and families');
    saved.grid = ed.save();
    // one by one: a line drawn along the numbered ones joins them, labelled 4; a label taken is refused
    ed.modelChange(G.placeGrid({ storey: L1, axes: [{ a: [18000, -1500], b: [18000, 8500] }] }));
    gr = G.readGrids(w());
    ok(gr[0].axes.find((x) => x.tag === '4')?.fam === 'u', 'a line drawn up the plan joins the numbered lines as 4');
    let key = ''; try { ed.modelChange(G.changeGridAxis('4', { tag: 'A' })); } catch (e) { key = e.key; }
    ok(key === 'model.err.grid.tag', 'renaming 4 to A (taken): refused');
    ed.modelChange(G.changeGridAxis('4', { tag: '3a', a: [18500, -1500], b: [18500, 8500], storey: L1 }));
    gr = G.readGrids(w());
    ok(gr[0].axes.some((x) => x.tag === '3a' && near(x.a[0], 18500, 1e-6)) && !gr[0].axes.some((x) => x.tag === '4'), 'renamed to 3a and moved 500');
    ed.modelChange(G.changeGrid({ bubbles: 'start' }));
    ok(G.readGrids(w())[0].bubbles === 'start', 'bubbles at the start only');
    // 0.9 D9.2: grid dimensions — the Dims flag survives a rewrite and an undo; spacings + overall per family
    ok(G.readGrids(w())[0].dims === false, 'D9.2: a grid starts without dimensions');
    ed.modelChange(G.changeGrid({ dims: true }));
    ok(G.readGrids(w())[0].dims === true && G.readGrids(w())[0].bubbles === 'start', 'D9.2: Dimensions on, the bubbles kept');
    ed.modelChange(G.changeGridAxis('3a', { tag: '3b' }));
    ok(G.readGrids(w())[0].dims === true, 'D9.2: Dimensions stay on when a line changes');
    ed.modelChange(G.changeGridAxis('3b', { tag: '3a' }));
    {
      const gd = G.gridDims(G.gridLayout({ origin: [0, 0], angle: 0, u: { count: 4, spacing: [6000, 6000, 1500], first: '1' }, v: { count: 2, spacing: 7000, first: 'A' }, extend: 1500 }), (m) => String(Math.round(m)));
      ok(gd.map((d) => d.text).sort().join() === ['1500', '6000', '6000', '13500', '7000'].sort().join(), 'D9.2: dimensions 6000, 6000, 1500 and 13500 overall across the numbered lines, 7000 between A and B', gd.map((d) => d.text).join());
      const rot = G.gridDims(G.gridLayout({ origin: [100, 200], angle: 30, u: { count: 3, spacing: 5000, first: '1' }, v: { count: 1, spacing: 1, first: 'A' }, extend: 1000 }), (m) => String(Math.round(m)));
      ok(rot.map((d) => d.text).join() === '5000,5000,10000', 'D9.2: a turned grid measures across its lines', rot.map((d) => d.text).join());
    }
    ed.modelChange(G.changeGrid({ dims: false }));
    ok(G.readGrids(w())[0].dims === false, 'D9.2: Dimensions off');
    ed.modelChange(G.removeGridAxes(['3a']));
    gr = G.readGrids(w());
    ok(gr[0].axes.length === 5 && !danglingRefs(new TextDecoder().decode(ed.save())).length, 'a line deleted; no dangling references');
    ed.undo();
    ok(G.readGrids(w())[0].axes.length === 6, 'undo brings it back');
    ed.redo();
    // columns at every crossing, to the level above
    const pts = G.gridSnap(G.toPlan(w(), levels[0].id, G.readGrids(w()))[0].axes).points;
    ed.modelChange(C.placeColumns({ storey: L1, points: pts, topLevel: top }), { label: 'Columns', verb: 'Placed' });
    let cols = C.readColumns(w());
    ok(cols.length === 6 && cols.every((c) => near(c.h, 3000, 1e-6) && near(c.width, 304.8, 1e-6)) && cols.some((c) => P2(c.at) === '6000,7000'), 'six columns, one at each crossing, 12" square, 3000 tall (to Level 2)');
    txt = new TextDecoder().decode(ed.save());
    ok((txt.match(/IFCCOLUMN\(/g) || []).length === 6 && /IFCCOLUMN\([^;]*\.COLUMN\.\)/.test(txt) && /'Qto_ColumnBaseQuantities'/.test(txt) && /'CadCraft_Column'/.test(txt), 'IfcColumn .COLUMN. with Qto_ColumnBaseQuantities and CadCraft_Column');
    const e3 = await quiet(IfcModel.create)(WebIFC, null);
    const m3 = await quiet((b) => e3.load(b))(ed.save());
    const colIds = new Set(cols.map((c) => c.id));
    let vol = 0;
    for (const b of m3.batches) for (let i = 0; i < b.elems.ids.length; i++) if (colIds.has(b.elems.ids[i])) {
      let s6 = 0; const P = b.positions, I = b.indices, t0 = b.elems.t0[i], tn = b.elems.tn[i];
      for (let k = t0; k < t0 + tn; k++) { const a = I[k * 3] * 3, bb = I[k * 3 + 1] * 3, c = I[k * 3 + 2] * 3; s6 += P[a] * (P[bb + 1] * P[c + 2] - P[bb + 2] * P[c + 1]) - P[a + 1] * (P[bb] * P[c + 2] - P[bb + 2] * P[c]) + P[a + 2] * (P[bb] * P[c + 1] - P[bb + 1] * P[c]); }
      vol += s6 / 6;
    }
    ok(near(Math.abs(vol), 6 * 0.3048 * 0.3048 * 3, 1e-3), 'cc-ifc draws them: six solids of 0.3048² × 3 m (' + Math.abs(vol).toFixed(4) + ' m³)');
    ed.modelChange(OPS.changeLevel(levels[0].guid, { height: 3600 }));
    cols = C.readColumns(w());
    ok(cols.every((c) => near(c.h, 3600, 1e-6)), 'Level 1 made 3600 tall: the columns follow (3600)');
    ed.modelChange(C.changeColumn(cols[0].guid, { shape: 'round', width: 400 }));
    cols = C.readColumns(w());
    ok(cols.find((c) => c.guid === cols[0].guid)?.shape === 'round' && /IFCCIRCLEPROFILEDEF\('?\.?AREA\.?'?,\$,#\d+,200\.?\)/.test(new TextDecoder().decode(ed.save())), 'one made round, 400 across (IfcCircleProfileDef radius 200)');
    key = ''; try { ed.modelChange(C.placeColumns({ storey: L1, points: [[0, 0]], width: 5 })); } catch (e) { key = e.key; }
    ok(key === 'model.err.col.size' && C.readColumns(w()).length === 6, 'a 5 mm column: refused, nothing written (it cannot be built)');
    { // 0.10 BK.73: unusual is not impossible: a 20 mm column is made, with advice (a warning) and no refusal
      const ADV = await import(new URL('../../public_html/assets/apps/bimcraft/dev/draw-advice.js', import.meta.url).href);
      ADV.clearAdvice(); key = '';
      try { ed.modelChange(C.placeColumns({ storey: L1, points: [[9000, 9000]], width: 20, depth: 20 })); } catch (e) { key = e.key || String(e); }
      const adv = ADV.advice();
      ok(key === '' && C.readColumns(w()).length === 7 && adv.some((a) => a.code === 'advice.column.across' && a.vars.is === 20), 'a 20 mm column: made as asked, with advice advice.column.across (BK.73)', key + ' ' + JSON.stringify(adv.map((a) => a.code)));
      ok(ADV.adviceProblems(adv).every((p) => p.severity === 'warning'), 'the advice is a warning in Problems, never an error');
      ed.undo(); ADV.clearAdvice();
      ok(C.readColumns(w()).length === 6, 'undo takes the thin column away again');
    }
    ed.modelChange(C.removeColumns([cols[1].guid]));
    { const dg = danglingRefs(new TextDecoder().decode(ed.save())); if (dg.length) { const tx = new TextDecoder().decode(ed.save()); console.log('  dbg', dg.slice(0, 3).join(), tx.split('\n').filter((l) => dg.some((d) => l.includes(d + ',') || l.includes(d + ')'))).slice(0, 3).join(' || ').slice(0, 600)); } ok(C.readColumns(w()).length === 5 && !dg.length, 'one deleted; no dangling references', 'columns ' + C.readColumns(w()).length + ' dangling ' + dg.length); }
    saved.columns = ed.save();
    // a grid of one line only (schema: both lists hold a line): its twin is written, and read back as one line
    const B2 = await building();
    B2.ed.modelChange(G.placeGrid({ storey: B2.levels[0].guid, axes: [{ tag: '1', a: [0, 0], b: [0, 9000] }] }));
    const t2 = new TextDecoder().decode(B2.ed.save());
    ok(G.readGrids(new ModelWriter(WebIFC, B2.ed.api, B2.ed.mid))[0].axes.length === 1 && /IFCGRIDAXIS\(\$,#\d+,\.F\.\)/.test(t2) && /IFCGRID\([^;]*\.IRREGULAR\.\)/.test(t2), 'one line alone: an untagged twin in VAxes (IRREGULAR), read back as one line');
    saved.gridone = B2.ed.save();
    { // 0.12 FX.667 (m-1711): a lettered (horizontal) line alone is written and read back too (it was lost: only its untagged twin was written)
      const B3 = await building();
      B3.ed.modelChange(G.placeGrid({ storey: B3.levels[0].guid, axes: [{ a: [-1000, 0], b: [9000, 0], fam: 'v' }] }));
      const g3 = G.readGrids(new ModelWriter(WebIFC, B3.ed.api, B3.ed.mid))[0], t3 = new TextDecoder().decode(B3.ed.save());
      ok(g3 && g3.axes.length === 1 && g3.axes[0].fam === 'v' && /^[A-Z]/.test(g3.axes[0].tag) && /IFCGRIDAXIS\(\$,#\d+,\.F\.\)/.test(t3), 'FX.667: one lettered line alone is written (its twin in UAxes) and read back as that line', g3 && g3.axes);
      B3.ed.modelChange(G.placeGrid({ storey: B3.levels[0].guid, axes: [{ a: [-1000, 4000], b: [9000, 4000], fam: 'v' }] }));
      const g4 = G.readGrids(new ModelWriter(WebIFC, B3.ed.api, B3.ed.mid))[0];
      ok(g4 && g4.axes.length === 2 && g4.axes.every((x) => x.fam === 'v'), 'FX.667: a second lettered line: both read back', g4 && g4.axes.map((x) => x.tag));
    }
    B2.ed.modelChange(G.removeGridAxes(['1']));
    ok(!ids(B2.ed.api, B2.ed.mid, 'IFCGRID').length && !ids(B2.ed.api, B2.ed.mid, 'IFCGRIDAXIS').length && !danglingRefs(new TextDecoder().decode(B2.ed.save())).length, 'its last line deleted: the grid and its axes go');
    // another program's grid is read (shown and snapped to), never changed
    try {
      const Wi = (await import('node:module')).createRequire(path.join(ROOT, 'tools/bimcraft-test/package.json'))('web-ifc');
      const api = new Wi.IfcAPI(); await quiet(() => api.Init())();
      const id = api.OpenModel(saved.columns);
      ok(api.GetLineIDsWithType(id, Wi.IFCGRID).size() === 1 && api.GetLineIDsWithType(id, Wi.IFCGRIDAXIS).size() === 5 && api.GetLineIDsWithType(id, Wi.IFCCOLUMN).size() === 5, 'web-ifc (oracle): one grid, five axes, five columns');
    } catch (e) { console.log('  --   web-ifc not installed: oracle check skipped'); }
  }

  // ============================================================================================ DF.18 drawn floors and ramps
  if (want('df18')) {
    console.log('== DF.18 floors of any shape (model-floors.js) and ramps (model-ramps.js)');
    const F = await import(path.join(APP, 'model-floors.js'));
    const RP = await import(path.join(APP, 'model-ramps.js'));
    const { ModelWriter } = await import(path.join(APP, 'model-write.js'));
    ok(F.polyProblem([[0, 0], [1000, 0], [1000, 1000]]) === null && F.polyProblem([[0, 0], [1000, 0]]) === 'model.err.fl.shape' && F.polyProblem([[0, 0], [1000, 1000], [1000, 0], [0, 1000]]) === 'model.err.fl.shape', 'polyProblem: a triangle is fine; two corners or a bow tie are not');
    ok(F.inside([[0, 0], [4000, 0], [4000, 3000], [0, 3000]], [[1000, 1000], [2000, 1000], [2000, 2000]]) && !F.inside([[0, 0], [4000, 0], [4000, 3000], [0, 3000]], [[3000, 1000], [5000, 1000], [5000, 2000]]), 'inside: an opening within the floor; one over its edge is not');
    const B = await building();
    const { ed, OPS, levels } = B;
    const L1 = levels[0].guid, L2 = levels[1].guid;
    const w = () => new ModelWriter(WebIFC, ed.api, ed.mid);
    // a balcony on Level 2: an L-shaped outline drawn by hand, sticking out past where any wall is
    const bal = [[0, 0], [4000, 0], [4000, 1500], [1500, 1500], [1500, 3000], [0, 3000]];
    const n0 = ed.changes.length;
    ed.modelChange(F.placeDrawnFloor({ storey: L2, points: bal, kind: 'concrete', thickness: 200 }), { label: 'Floor', verb: 'Drew' });
    let fl = F.readDrawnFloors(w());
    ok(ed.changes.length === n0 + 1 && fl.length === 1 && near(fl[0].area, 8.25e6, 1) && fl[0].storey === levels[1].id, 'a balcony drawn on Level 2: one undo step, 8.25 m², on its level');
    let txt = new TextDecoder().decode(ed.save());
    ok(/IFCSLAB\([^;]*\.FLOOR\.\)/.test(txt) && /'CadCraft_DrawnFloor'/.test(txt) && /'Qto_SlabBaseQuantities'/.test(txt), 'IfcSlab .FLOOR. with CadCraft_DrawnFloor and Qto_SlabBaseQuantities');
    // an opening in it
    ed.modelChange(F.addFloorOpening(fl[0].guid, [[300, 300], [1200, 300], [1200, 1200], [300, 1200]]), { label: 'Opening' });
    fl = F.readDrawnFloors(w());
    ok(fl[0].openings.length === 1 && /IFCOPENINGELEMENT\(/.test(new TextDecoder().decode(ed.save())), 'an opening: an IfcOpeningElement voiding the slab');
    let key = ''; try { ed.modelChange(F.addFloorOpening(fl[0].guid, [[3500, 1000], [4500, 1000], [4500, 1400]])); } catch (e) { key = e.key; }
    ok(key === 'model.err.fl.hole' && F.readDrawnFloors(w())[0].openings.length === 1, 'an opening over the edge: refused (model.err.fl.hole)');
    // cc-ifc cuts it: the slab's volume = (area − opening) × thickness
    const volOf = async (idsSet) => {
      const e3 = await quiet(IfcModel.create)(WebIFC, null), m3 = await quiet((b) => e3.load(b))(ed.save());
      let v = 0;
      for (const b of m3.batches) for (let i = 0; i < b.elems.ids.length; i++) if (idsSet.has(b.elems.ids[i])) {
        let s6 = 0; const P = b.positions, I = b.indices, t0 = b.elems.t0[i], tn = b.elems.tn[i];
        for (let k = t0; k < t0 + tn; k++) { const a = I[k * 3] * 3, bb = I[k * 3 + 1] * 3, c = I[k * 3 + 2] * 3; s6 += P[a] * (P[bb + 1] * P[c + 2] - P[bb + 2] * P[c + 1]) - P[a + 1] * (P[bb] * P[c + 2] - P[bb + 2] * P[c]) + P[a + 2] * (P[bb] * P[c + 1] - P[bb + 1] * P[c]); }
        v += s6 / 6;
      }
      return Math.abs(v);
    };
    let v = await volOf(new Set([fl[0].id]));
    ok(near(v, (8.25 - 0.81) * 0.2, 1e-3), 'cc-ifc draws it with the opening cut: ' + v.toFixed(4) + ' m³ = (8.25 − 0.81) × 0.2');
    ed.modelChange(F.changeDrawnFloor(fl[0].guid, { thickness: 150, offset: -25, use: 'landing' }));
    fl = F.readDrawnFloors(w());
    ok(near(fl[0].thickness, 150, 1e-6) && fl[0].use === 'landing' && /IFCSLAB\([^;]*\.LANDING\.\)/.test(new TextDecoder().decode(ed.save())), 'made 150 thick, 25 under the level, a landing (.LANDING.)');
    v = await volOf(new Set([fl[0].id]));
    ok(near(v, (8.25 - 0.81) * 0.15, 1e-3), 'its opening follows the new thickness (' + v.toFixed(4) + ' m³)');
    key = ''; try { ed.modelChange(F.placeDrawnFloor({ storey: L1, points: [[0, 0], [1000, 1000], [1000, 0], [0, 1000]] })); } catch (e) { key = e.key; }
    ok(key === 'model.err.fl.shape' && F.readDrawnFloors(w()).length === 1, 'a crossing outline: refused, nothing written');
    ed.modelChange(F.removeFloorOpenings([fl[0].openings[0].guid]));
    ok(F.readDrawnFloors(w())[0].openings.length === 0 && !danglingRefs(new TextDecoder().decode(ed.save())).length, 'the opening deleted; no dangling references');
    ed.undo();
    ok(F.readDrawnFloors(w())[0].openings.length === 1, 'undo brings it back');
    saved.floor = ed.save();
    // ramps: Level 1 → Level 2 (3000 rise) at 1:12 → four flights of 750 with three landings
    let lay = RP.rampLayout({ start: [0, 0], angle: 0 }, 3000);
    const fls = lay.pieces.filter((p) => p.kind === 'flight');
    ok(fls.length === 4 && lay.pieces.length === 7 && near(fls[0].s1 - fls[0].s0, 9000, 1e-6) && near(lay.run, 4 * 9000 + 3 * 1524, 1e-6) && !lay.steep, 'layout: 3000 up at 1:12 = four flights of 9000 (750 up each, 30" max) and three 5\' landings');
    lay = RP.rampLayout({ start: [0, 0], mode: 'length', length: 6000 }, 600);
    ok(lay.pieces.length === 1 && near(lay.slope, 10, 1e-9) && lay.steep, 'by length: 600 up over 6000 = 1:10, flagged steeper than 1:12');
    ok(RP.rampLayout({ mode: 'length', length: 1000 }, 3000).error === 'model.err.ramp.short', 'a length too short for its landings: refused');
    ed.modelChange(RP.placeRamp({ storey: L1, start: [8000, 0], angle: 90, rise: 600, width: 1200 }), { label: 'Ramp', verb: 'Placed' });
    let rs = RP.readRamps(w());
    ok(rs.length === 1 && rs[0].parts.length === 1 && near(rs[0].riseUsed, 600, 1e-6) && near(rs[0].runUsed, 7200, 1e-6), 'a ramp up 600: one flight 7200 long (1:12)');
    txt = new TextDecoder().decode(ed.save());
    ok(/IFCRAMP\([^;]*\.STRAIGHT_RUN_RAMP\.\)/.test(txt) && /IFCRAMPFLIGHT\([^;]*\.STRAIGHT\.\)/.test(txt) && /'Pset_RampFlightCommon'/.test(txt) && /'CadCraft_Ramp'/.test(txt), 'IfcRamp .STRAIGHT_RUN_RAMP. aggregating an IfcRampFlight .STRAIGHT. with Pset_RampFlightCommon');
    // cc-ifc: the flight rises 600 over 7200 north (angle 90) from (8000, 0)
    const e4 = await quiet(IfcModel.create)(WebIFC, null), m4 = await quiet((b) => e4.load(b))(ed.save());
    const C4 = e4.api.GetCoordinationMatrix(m4.modelID);
    let zmax = -Infinity, ymin = Infinity, ymax = -Infinity;
    const fid = rs[0].parts[0];
    for (const b of m4.batches) for (let i = 0; i < b.elems.ids.length; i++) if (b.elems.ids[i] === fid) for (let vv = b.elems.v0[i]; vv < b.elems.v0[i] + b.elems.vn[i]; vv++) { zmax = Math.max(zmax, b.positions[vv * 3 + 1] - C4[13]); const yN = -(b.positions[vv * 3 + 2] - C4[14]); ymin = Math.min(ymin, yN); ymax = Math.max(ymax, yN); }
    ok(near(zmax * 1000, 600, 0.5) && near((ymax - ymin) * 1000, 7200, 0.5), 'cc-ifc draws the flight up to 600, 7200 long along the plan\'s north (' + Math.round(zmax * 1000) + ', ' + Math.round((ymax - ymin) * 1000) + ')');
    // to the level above: landings, and it follows the level's height
    ed.modelChange(RP.changeRamp(rs[0].guid, { topLevel: L2 }));
    rs = RP.readRamps(w());
    ok(rs[0].parts.length === 7 && /TWO_STRAIGHT|USERDEFINED/.test(new TextDecoder().decode(ed.save())), 'to Level 2 (3000 up): four flights and three landings (.USERDEFINED. "Straight ramp with landings")');
    ed.modelChange(OPS.changeLevel(levels[0].guid, { height: 1500 }));
    rs = RP.readRamps(w());
    ok(near(rs[0].riseUsed, 1500, 1e-6) && rs[0].parts.length === 3, 'Level 1 made 1500 tall: the ramp follows (two flights and a landing)');
    key = ''; try { ed.modelChange(RP.placeRamp({ storey: L2, start: [0, 0], topLevel: '', rise: 0 })); } catch (e) { key = e.key; }
    ok(key === 'model.err.ramp.rise', 'a ramp on the top level with no rise typed: refused');
    saved.ramp = ed.save();
    ed.modelChange(RP.removeRamps([rs[0].guid]));
    ok(!RP.readRamps(w()).length && !ids(ed.api, ed.mid, 'IFCRAMPFLIGHT').length && !danglingRefs(new TextDecoder().decode(ed.save())).length, 'deleted with its flights and landings; no dangling references');
    try {
      const Wi = (await import('node:module')).createRequire(path.join(ROOT, 'tools/bimcraft-test/package.json'))('web-ifc');
      const api = new Wi.IfcAPI(); await quiet(() => api.Init())();
      const id = api.OpenModel(saved.ramp);
      ok(api.GetLineIDsWithType(id, Wi.IFCRAMP).size() === 1 && api.GetLineIDsWithType(id, Wi.IFCRAMPFLIGHT).size() === 2 && api.GetLineIDsWithType(id, Wi.IFCOPENINGELEMENT).size() === 1, 'web-ifc (oracle): one ramp with two flights; the floor\'s opening');
    } catch (e) { console.log('  --   web-ifc not installed: oracle check skipped'); }
  }

  // ============================================================================================ MW.344 ramp kinds and rule sets
  if (want('mw344')) {
    console.log('== MW.344 ramp rule sets, wheelchair and driveway kinds (ramp-rules.js, model-ramps.js)');
    const RP = await import(path.join(APP, 'model-ramps.js'));
    const RR = await import(path.join(APP, 'ramp-rules.js'));
    const { ModelWriter } = await import(path.join(APP, 'model-write.js'));
    const B = await building();
    const { ed, levels } = B;
    const L1 = levels[0].guid;
    const w = () => new ModelWriter(WebIFC, ed.api, ed.mid);
    ok(RR.RULE_SETS.length === 3 && RR.RULE_SETS.every((r) => r.source && r.nameKey) && near(RR.RULE_SETS[0].values.flightRise, 762, 0.01) && near(RR.RULE_SETS[0].values.landing, 1524, 0.01), 'three rule sets, each with its source; the first keeps the old fixed values (762 / 1524)');
    const lay = (spec, rise) => RP.rampLayout({ start: [0, 0], angle: 0, width: 1200, ...spec }, rise);
    const chk = (spec, rise) => RR.rampChecks({ width: 1200, ...spec }, lay(spec, rise), rise);
    const failed = (spec, rise) => chk(spec, rise).filter((c) => !c.ok).map((c) => c.rule);
    ok(failed({ kind: 'wheelchair', slope: 12 }, 600).length === 0, 'wheelchair 600 up at 1:12 passes');
    const f = chk({ kind: 'wheelchair', slope: 10 }, 600).find((c) => c.rule === 'slope');
    ok(!f.ok && near(f.measured, 10, 1e-9) && near(f.allowed, 12, 1e-9), 'slope rule: 1:10 fails, measured 10 allowed 12');
    ok(failed({ kind: 'wheelchair', slope: 12, width: 800 }, 600).join() === 'width' && failed({ kind: 'wheelchair', slope: 12 }, 600).indexOf('width') < 0, 'width rule: 800 under the first set\'s 914 fails; 1200 passes');
    const fake = { slope: 12, pieces: [{ kind: 'flight', s0: 0, s1: 100, z0: 0, z1: 900 }, { kind: 'landing', s0: 100, s1: 400, z0: 900, z1: 900 }] };
    const fr = RR.rampChecks({ kind: 'wheelchair', width: 1200 }, fake, 900);
    ok(fr.find((c) => c.rule === 'flight_rise').measured === 900 && !fr.find((c) => c.rule === 'flight_rise').ok && !fr.find((c) => c.rule === 'landing').ok && fr.find((c) => c.rule === 'landing').measured === 300, 'flight rise and landing rules fail on a 900 flight and a 300 landing');
    ok(RR.failedChecks({ kind: 'driveway', driveMax: 8 }, lay({ kind: 'driveway', slope: 6, easing: 500 }, 600), 600).length === 1 && RR.failedChecks({ kind: 'driveway', driveMax: 8 }, lay({ kind: 'driveway', slope: 8, easing: 500 }, 600), 600).length === 0, 'driveway: only the typed steepest slope is checked (1:6 fails against 1:8; 1:8 passes)');
    ok(RR.failedChecks({ kind: '' }, lay({ slope: 10 }, 600), 600).map((c) => c.rule).join() === 'slope' && RR.rampChecks({ kind: '' }, lay({ slope: 12 }, 600), 600).length === 1, 'a ramp with no kind (made before kinds): its slope only, against the first set');
    const flightsOf = (spec, rise) => lay(spec, rise).pieces.filter((p) => p.kind === 'flight').length;
    ok(flightsOf({ kind: 'wheelchair', ruleSet: 'us' }, 1200) === 2 && flightsOf({ kind: 'wheelchair', ruleSet: 'intl' }, 1200) === 3, 'rise 1200: the first set splits into 2 flights (max 762), the international set into 3 (max 500)');
    ed.modelChange(RP.placeRamp({ storey: L1, start: [0, 0], angle: 0, rise: 1200, width: 1219, kind: 'wheelchair', ruleSet: 'us' }), { label: 'Ramp', verb: 'Placed' });
    let r = RP.readRamps(w())[0];
    const landOf = (rr) => { const L = RP.rampLayout(rr, rr.riseUsed); return L.pieces.filter((p) => p.kind === 'landing').map((p) => p.s1 - p.s0); };
    ok(r.kind === 'wheelchair' && r.ruleSet === 'us' && landOf(r).length === 1 && near(landOf(r)[0], 1524, 0.01), 'wheelchair rise 1200: two flights and one 1524 landing');
    ok(r.parts.length === 3 + 3 * 4, 'parts: two flights and a landing, plus a kerb and a handrail each side of each (' + r.parts.length + ')');
    let txt = new TextDecoder().decode(ed.save());
    ok(/IFCRAMP\([^;]*'Wheelchair ramp'/.test(txt) && /\.HANDRAIL\./.test(txt) && (txt.match(/IFCRAILING\(/g) || []).length === 12, 'IFC: IfcRamp keeps the kind in ObjectType; handrails and kerbs are IfcRailing (12)');
    ed.modelChange(RP.changeRamp(r.guid, { ruleSet: 'intl' }));
    r = RP.readRamps(w())[0];
    ok(r.ruleSet === 'intl' && landOf(r).length === 2 && near(landOf(r)[0], 1200, 0.01), 'switch to the international set: three flights, two 1200 landings');
    ed.modelChange(RP.changeRamp(r.guid, { ruleSet: 'own', own: { landing: 1800, flightRise: 400, slope: 15 } }));
    r = RP.readRamps(w())[0];
    ok(r.ruleSet === 'own' && near(r.own.landing, 1800, 0.01) && near(r.own.slope, 15) && landOf(r).length === 2 && near(landOf(r)[0], 1800, 0.01) && r.steep, 'your own set kept on the ramp (landing 1800, slope 1:15): three flights, and a 1:12 ramp is steeper than it');
    ok(RR.rampVerdict(r, RP.rampLayout(r, r.riseUsed), r.riseUsed).failed.map((c) => c.rule).join() === 'slope', 'verdict against your own set: the slope rule is the one broken');
    ed.modelChange(RP.removeRamps([r.guid]));
    ed.modelChange(RP.placeRamp({ storey: L1, start: [0, 5000], angle: 0, rise: 600, width: 1200 }), { label: 'Ramp', verb: 'Placed' });
    r = RP.readRamps(w())[0];
    ok(r.kind === '' && r.ruleSet === 'us' && r.parts.length === 1 && near(r.runUsed, 7200, 1e-6) && !r.steep, 'a ramp placed with no kind: no kind, the first set, one flight 7200, no rails (as before)');
    txt = new TextDecoder().decode(ed.save());
    ok(!/'Kind'/.test(txt.split('CadCraft_Ramp')[1] || ''), 'a ramp with no kind writes no kind rows');
    ed.modelChange(RP.removeRamps([r.guid]));
    ed.modelChange(RP.placeRamp({ storey: L1, start: [0, 0], angle: 0, rise: 600, width: 3000, kind: 'driveway', slope: 8, driveMax: 8, easing: 1000 }), { label: 'Ramp', verb: 'Placed' });
    r = RP.readRamps(w())[0];
    const dl = RP.rampLayout(r, r.riseUsed);
    ok(r.kind === 'driveway' && dl.pieces.length === 3 && dl.pieces.every((p) => p.kind === 'flight') && near(dl.pieces[0].s1 - dl.pieces[0].s0, 1000, 1e-6) && near(dl.pieces[2].s1 - dl.pieces[2].s0, 1000, 1e-6), 'driveway: one run with an easing at each end, no landings');
    const e0 = dl.pieces[0], m0 = dl.pieces[1];
    ok(near((e0.s1 - e0.s0) / (e0.z1 - e0.z0), 16, 1e-9) && near((m0.s1 - m0.s0) / (m0.z1 - m0.z0), 8, 1e-9) && near(dl.pieces[2].z1, 600, 1e-9), 'easings are at half the slope (1:16) and the run at 1:8; the three add up to the rise');
    txt = new TextDecoder().decode(ed.save());
    ok(!/IFCRAILING\(/.test(txt) && /'Driveway ramp'/.test(txt) && /'CadCraft_Ramp'/.test(txt), 'driveway: no handrails or kerb; IFC ObjectType "Driveway ramp"');
    ok(r.steep === false && RP.rampLayout({ ...r, slope: 6 }, 600).steep === true, 'driveway steep flag follows its typed steepest slope, not 1:12');
    ok(RP.rampLayout({ ...r, mode: 'length', length: 2000 }, 600).error === 'model.err.ramp.short', 'a driveway too short for its easings is refused');
    ed.modelChange(RP.changeRamp(r.guid, { start: [500, 500], angle: 90 }));
    r = RP.readRamps(w())[0];
    ok(r.kind === 'driveway' && near(r.start[0], 500, 1e-6) && near(r.angle, 90, 1e-9), 'move and turn (the grips\' operations) keep the kind');
    // the grips' maths (ramp-grips-ui.js)
    const GR = await import(path.join(APP, 'ramp-grips-ui.js'));
    const base = { ...RR && RP.readRamps(w())[0] };
    const g = GR.rampGripPoints(base, 400);
    ok(near(g.foot[0], 500, 1e-6) && near(g.foot[1], 500, 1e-6) && g.lay.run > 0, 'grips: foot at the start; top at the end along the angle');
    let sv = GR.rampGripSolve(base, 'move', [1500, 700], { from: [500, 500] });
    ok(near(sv.ch.start[0], 1500, 1e-6) && near(sv.ch.start[1], 700, 1e-6) && !sv.err, 'move grip: the start follows the drag');
    sv = GR.rampGripSolve({ ...base, angle: 0, start: [0, 0] }, 'turn', [1000, 1000]);
    ok(near(sv.ch.angle, 45, 1e-9), 'turn grip: 45° (snapped within 2° of a 15° step)');
    const flat = { ...base, angle: 0, start: [0, 0], kind: 'wheelchair', ruleSet: 'us', slope: 12, mode: 'slope', riseUsed: 600, runUsed: 7200, width: 1200, easing: 1000 };
    sv = GR.rampGripSolve(flat, 'top', [9000, 0]);
    ok(sv.ch.mode === 'length' && near(sv.ch.length, 9000, 1e-6) && near(sv.layout.slope, 15, 1e-9), 'top grip: lengthen to 9000 and the slope follows (1:15, the rise stays 600)');
    sv = GR.rampGripSolve(flat, 'top', [9000, 0], { alt: true });
    ok(sv.ch.mode === 'slope' && near(sv.ch.rise, 750, 1e-6) && near(sv.layout.slope, 12, 1e-9), 'top grip with Alt: the slope stays 1:12 and the rise becomes 750');
    sv = GR.rampGripSolve(flat, 'foot', [1000, 0]);
    ok(near(sv.ch.start[0], 1000, 1e-6) && near(sv.ch.length, 6200, 1e-6), 'foot grip: the foot moves 1000 up the ramp and the length is 6200');
    sv = GR.rampGripSolve(flat, 'top', [100, 0]);
    ok(sv.err === 'model.err.ramp.short', 'a ramp pulled under 300 long: refused');
    ed.modelChange(RP.changeRamp(flat.guid || base.guid, GR.rampGripSolve({ ...base }, 'top', [base.start[0] + 4000, base.start[1]], { alt: false }).ch));
    ok(RP.readRamps(w()).length === 1, 'a grip change goes through changeRamp as one step');
    const DC = await import(path.join(APP, 'design-checks.js'));
    const rr = { guid: 'g1', name: 'Ramp', width: 1200, slope: 10, parts: new Set(), walk: [], ends: [], ruleSet: 'US', ruleBroken: [{ rule: 'slope', word: 'Steepest slope', measured: 10, allowed: 12, unit: 'ratio' }] };
    const dres = DC.runDesignChecks({ levels: [], walls: [], openings: [], rooms: [], pieces: [], stairs: [], ramps: [rr], slabs: [], guards: [], solids: [] }, {});
    const fnd = dres.findings.filter((x) => x.kind === 'ramprule' || x.kind === 'rampsteep');
    ok(fnd.length === 1 && fnd[0].kind === 'ramprule' && fnd[0].figures.map((x) => x.id + '=' + x.value).join() === 'measured=10,allowed=12', 'model checks: a broken rule is one finding with the measured and the allowed value (and no second "steep" finding)');
    dres.findings.length = 0;
    ok(DC.runDesignChecks({ levels: [], walls: [], openings: [], rooms: [], pieces: [], stairs: [], ramps: [{ ...rr, ruleBroken: [] }], slabs: [], guards: [], solids: [] }, {}).findings.filter((x) => /^ramp/.test(x.kind)).length === 0, 'model checks: a ramp that passes its rule set raises nothing');
    ok(!danglingRefs(new TextDecoder().decode(ed.save())).length, 'no dangling references');
  }

  // ============================================================================================ DF.18 curved ramp (0.12.1 DOME.13, lane bimtools)
  if (want('df18')) {
    console.log('== DF.18 the curved ramp (model-ramp-curve.js, model-ramps.js)');
    const RP = await import(path.join(APP, 'model-ramps.js'));
    const CV = await import(path.join(APP, 'model-ramp-curve.js'));
    const AD = await import(path.join(APP, 'draw-advice.js'));
    const { ModelWriter } = await import(path.join(APP, 'model-write.js'));
    const R = 6000, Wd = 1219.2, T = 152.4, Ri = R - Wd / 2, Ro = R + Wd / 2;
    // ---- layout against closed forms: 3000 up at 1:12 on a 6 m centre-line radius: four flights of 750 and three landings 1524 long
    const spec = { shape: 'curved', start: [100, -200], angle: 30, radius: R, width: Wd, dir: 'ccw', slope: 12 };
    let L = RP.rampLayout(spec, 3000);
    const fl = L.pieces.filter((p) => p.kind === 'flight'), ld = L.pieces.filter((p) => p.kind === 'landing');
    ok(L.curve && fl.length === 4 && ld.length === 3 && L.pieces.length === 7, 'curved layout: four flights and three landings for 3000 up');
    ok(fl.every((p) => near((p.f1 - p.f0) * R, 750 * 12, 1e-6) && near(p.z1 - p.z0, 750, 1e-9)) && ld.every((p) => near((p.f1 - p.f0) * R, 1524, 1e-6) && p.z0 === p.z1), 'each flight: centre-line length = rise x 12 = 9000 (R x angle), rise 750; each landing 1524 long along the centre line, level');
    ok(near(L.run, 4 * 9000 + 3 * 1524, 1e-6) && near(L.sweep, L.run / R * 180 / Math.PI, 1e-9), 'run = radius x angle swept: ' + Math.round(L.run) + ' long, ' + L.sweep.toFixed(3) + ' degrees');
    ok(near(L.slope, 12, 1e-12) && near(L.innerSlope, 12 * Ri / R, 1e-12) && near(L.outerSlope, 12 * Ro / R, 1e-12) && L.innerSteep && L.innerSlope < L.slope, 'slope at the centre line 1:12; at the inner edge 12 x Ri/R = ' + L.innerSlope.toFixed(4) + ' (steeper); flagged');
    // by angle: one full turn up 600, landings none: the slope follows (R x 2pi / 600)
    L = RP.rampLayout({ ...spec, mode: 'angle', sweep: 360 }, 600);
    ok(L.pieces.length === 1 && near(L.slope, R * 2 * Math.PI / 600, 1e-9) && near(L.sweep, 360, 1e-9) && !L.steep, 'by angle: 360 degrees up 600 gives the slope R x 2pi / rise = ' + L.slope.toFixed(3));
    L = RP.rampLayout({ ...spec, mode: 'angle', sweep: 360 }, 3000);
    ok(near(L.sweep, 360, 1e-9) && near(L.pieces.filter((p) => p.kind === 'flight').reduce((a, p) => a + (p.f1 - p.f0), 0), 2 * Math.PI - 3 * 1524 / R, 1e-9), 'by angle with landings: the flights share 360 degrees less the three landings');
    ok(RP.rampLayout({ ...spec, mode: 'angle', sweep: 20 }, 3000).error === 'model.err.ramp.short', 'an angle too small for the landings: refused');
    // refusals
    ok(RP.rampLayout({ ...spec, radius: 600 }, 600).error === 'model.err.ramp.inner' && RP.rampLayout({ ...spec, radius: Wd / 2 }, 600).error === 'model.err.ramp.inner' && RP.rampLayout({ ...spec, radius: 0 }, 600).error === 'model.err.ramp.inner', 'an inner radius of zero or less: refused');
    ok(RP.rampLayout({ ...spec, radius: 1300, slope: 6 }, 600).error === 'model.err.ramp.curve.steep' && !RP.rampLayout({ ...spec, radius: 1300, slope: 12 }, 600).error, 'inner edge steeper than 1 in 4 (6 x 690/1300 = 3.2): refused; at 1:12 on that radius: fine (6.4)');
    ok(RP.rampLayout({ ...spec, radius: 600, width: 400, slope: 30 }, 40000).error === 'model.err.ramp.curve.long', 'more than four turns: refused');
    // direction: clockwise is the mirror image across the foot's ray; the arrow runs from the foot to the top, the way the ramp turns
    const Lc = RP.rampLayout({ ...spec, dir: 'cw' }, 3000), Ln = RP.rampLayout(spec, 3000);
    const a0 = 30 * Math.PI / 180, mirror = (p) => { const x = p[0] - 100, y = p[1] + 200, c = Math.cos(2 * a0), s2 = Math.sin(2 * a0); return [100 + x * c + y * s2, -200 + x * s2 - y * c]; };
    ok(Ln.outline.length === Lc.outline.length && Ln.outline.every((p, i) => near(mirror(p)[0], Lc.outline[i][0], 1e-6) && near(mirror(p)[1], Lc.outline[i][1], 1e-6)), 'clockwise = the counter-clockwise ramp mirrored across the foot ray');
    const cr1 = (L2) => { const f = L2.arrowPts[0], e = L2.arrowPts[1]; return (f[0] - 100) * (e[1] + 200) - (f[1] + 200) * (e[0] - 100); };   // counter-clockwise: positive
    ok(near(Math.hypot(Ln.arrow[0][0] - 100, Ln.arrow[0][1] + 200), R, 1e-6) && near(Ln.arrow[0][0], 100 + R * Math.cos(a0), 1e-6) && cr1(Ln) > 0 && cr1(Lc) < 0, 'the arrow starts on the centre line at the foot (R from the centre, along the foot ray) and turns the way set');
    { const e = Ln.sweepRad, eps = 1e-6, p1 = Ln.at(R, e - eps), p2 = Ln.at(R, e + eps), d = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]); ok(near((p2[0] - p1[0]) / d, Ln.u[0], 1e-6) && near((p2[1] - p1[1]) / d, Ln.u[1], 1e-6), 'the arrow head points along the centre line at its end (up the ramp)'); }
    // P(along, across): left is positive: counter-clockwise the left is the inside
    ok(near(Math.hypot(...[0, 1].map((k) => Ln.P(2000, 100)[k] - [100, -200][k])), R - 100, 1e-6) && near(Math.hypot(...[0, 1].map((k) => Lc.P(2000, 100)[k] - [100, -200][k])), R + 100, 1e-6), 'across > 0 is the left of the way up: the inside turning counter-clockwise, the outside turning clockwise');
    // ---- the helical slab as a mesh
    const edges = (m) => { const c = new Map(); for (const f of m.faces) for (let i = 0; i < f.length; i++) { const k = f[i] + '_' + f[(i + 1) % f.length]; c.set(k, (c.get(k) || 0) + 1); } return c; };
    const closed = (m) => { const c = edges(m); for (const [k, v] of c) { const [a, b] = k.split('_'); if (v !== 1 || c.get(b + '_' + a) !== 1) return false; } return true; };
    for (const dir of ['ccw', 'cw']) {
      const LL = RP.rampLayout({ ...spec, dir }, 3000), pcs = LL.pieces.filter((p) => p.kind === 'flight');
      let allClosed = true, volOK = true, thickOK = true, worst = 0;
      for (const pc of pcs) {
        const m = CV.curvedFlightMesh(LL, pc, T), vol = CV.meshVolume(m.verts, m.faces), exact = CV.sectorArea(Ri, Ro, pc.f1 - pc.f0) * T;
        allClosed = allClosed && closed(m) && vol > 0;
        worst = Math.max(worst, Math.abs(vol - exact) / exact); volOK = volOK && Math.abs(vol - exact) / exact < 1e-9;
        for (let k = 0; k < m.verts.length; k += 4) thickOK = thickOK && near(m.verts[k][2] - m.verts[k + 2][2], T, 1e-9) && near(m.verts[k + 1][2] - m.verts[k + 3][2], T, 1e-9);
        thickOK = thickOK && near(m.verts[0][2], pc.z0, 1e-9) && near(m.verts[m.verts.length - 4][2], pc.z1, 1e-9);
      }
      ok(allClosed && thickOK, dir + ': every flight is a closed mesh facing outward (every edge used once each way, positive volume), thickness ' + T + ' vertically, from z0 to z1');
      ok(volOK, dir + ': flight volume = (Ro^2 - Ri^2)/2 x angle x thickness, within 1e-9 (worst ' + worst.toExponential(1) + ')');
    }
    { // the inner edge's own slope, measured on the mesh: run / rise along the inner top edge = centre slope x Ri / R
      const pc = fl[0], m = CV.curvedFlightMesh(Ln, pc, T);
      let run = 0, runC = 0, runO = 0;
      for (let k = 0; k < m.verts.length - 4; k += 4) { run += Math.hypot(m.verts[k + 4][0] - m.verts[k][0], m.verts[k + 4][1] - m.verts[k][1]); runO += Math.hypot(m.verts[k + 5][0] - m.verts[k + 1][0], m.verts[k + 5][1] - m.verts[k + 1][1]); }
      const rise = m.verts[m.verts.length - 4][2] - m.verts[0][2];
      ok(near(run / rise / (12 * Ri / R), 1, 2e-3) && near(runO / rise / (12 * Ro / R), 1, 2e-3), 'measured on the mesh: inner edge ' + (run / rise).toFixed(3) + ' = 12 x Ri/R = ' + (12 * Ri / R).toFixed(3) + '; outer edge ' + (runO / rise).toFixed(3) + ' = ' + (12 * Ro / R).toFixed(3));
      // vertices stay within the plan annulus (a hair outside: the area-true radius)
      const rad = m.verts.map((v) => Math.hypot(v[0] - 100, v[1] + 200));
      ok(Math.min(...rad) > Ri * 0.9995 && Math.max(...rad) < Ro * 1.0005, 'every vertex lies on the inner or outer edge within 0.05 %');
    }
    for (const pc of ld) { const poly = CV.curvedLandingOutline(Ln, pc); let a = 0; for (let i = 0; i < poly.length; i++) { const p = poly[i], q = poly[(i + 1) % poly.length]; a += p[0] * q[1] - q[0] * p[1]; } if (pc === ld[0]) ok(near(a / 2, CV.sectorArea(Ri, Ro, pc.f1 - pc.f0), 1e-6) && a > 0, 'a landing is an annulus sector: area ' + (a / 2).toFixed(0) + ' = (Ro^2 - Ri^2)/2 x angle'); }
    // ---- advice: the centre-line slope and the inner edge
    const adv = (r) => AD.rampAdvice(r).map((x) => x[0]).join(',');
    ok(adv({ shape: 'curved', width: Wd, slope: 12, innerSlope: 12 * Ri / R }) === 'inner' && adv({ shape: 'curved', width: Wd, slope: 10, innerSlope: 8 }) === 'steep,inner' && adv({ shape: 'curved', width: Wd, slope: 20, innerSlope: 16 }) === '' && adv({ width: Wd, slope: 6 }) === '', 'advice: inner edge under 1:12 adds a line, centre line under 1:12 adds another; a straight ramp gets neither');

    // ---- in a file, both schemas: place, read back, edit, follow the level, move, undo, save and reopen
    for (const schema of ['IFC4', 'IFC2X3']) {
      const B = await building({ schema });
      const { ed, OPS, levels } = B, L1 = levels[0].guid, L2 = levels[1].guid;
      const w = () => new ModelWriter(WebIFC, ed.api, ed.mid);
      const n0 = ed.changes.length;
      ed.modelChange(RP.placeRamp({ storey: L1, shape: 'curved', start: [0, 0], angle: 90, radius: R, width: Wd, dir: 'ccw', topLevel: L2, mode: 'slope', slope: 12 }), { label: 'Ramp', verb: 'Placed' });
      let rs = RP.readRamps(w());
      let txt = new TextDecoder().decode(ed.save());
      ok(ed.changes.length === n0 + 1 && rs.length === 1 && rs[0].shape === 'curved' && rs[0].parts.length === 7 && near(rs[0].radius, R, 1e-6) && rs[0].dir === 'ccw' && near(rs[0].riseUsed, 3000, 1e-6) && near(rs[0].angle, 90, 1e-9), schema + ': a curved ramp from Level 1 to Level 2: one undo step, seven parts, read back (radius, way round, rise)');
      ok(near(rs[0].runUsed, L0run(), 1e-3) && near(rs[0].innerSlope, 12 * Ri / R, 1e-5) && near(rs[0].sweepUsed, 4 * 9000 / R * 180 / Math.PI + 3 * 1524 / R * 180 / Math.PI, 1e-5), schema + ': run, inner slope and angle swept read back from CadCraft_Ramp');
      function L0run() { return 4 * 9000 + 3 * 1524; }
      ok(/IFCRAMP\([^;]*\.SPIRAL_RAMP\.|IFCRAMP\([^;]*,\.SPIRAL_RAMP\.\)/.test(txt) && (txt.match(/IFCFACETEDBREP\(/g) || []).length === 4 && (txt.match(/IFCSLAB\([^;]*\.LANDING\.\)/g) || []).length === 3 && /'Pset_RampCommon'/.test(txt) && /'Pset_RampFlightCommon'/.test(txt) && /'Shape',\$,IFCLABEL\('curved'\)/.test(txt), schema + ': IfcRamp .SPIRAL_RAMP. aggregating four IfcRampFlight (faceted solids) and three .LANDING. slabs; the property sets');
      if (schema === 'IFC4') ok((txt.match(/IFCRAMPFLIGHT\([^;]*\.SPIRAL\.\)/g) || []).length === 4, 'IFC4: each flight is .SPIRAL.');
      else ok(/FILE_SCHEMA\(\('IFC2X3'\)\)/.test(txt) && !/IFCRAMPFLIGHT\([^;]*\.SPIRAL\./.test(txt), 'IFC2X3: the file is IFC2X3 and the flights carry no IFC4 predefined type');
      // our own reader (cc-ifc): the geometry reaches the viewer, up to 3000, inside the annulus, centred on the ramp's centre
      { const e4 = await quiet(IfcModel.create)(WebIFC, null), m4 = await quiet((b) => e4.load(b))(ed.save()), C4 = e4.api.GetCoordinationMatrix(m4.modelID);
        let zmax = -Infinity, zmin = Infinity, rmin = Infinity, rmax = 0; const flights = new Set(rs[0].parts.filter((id) => e4.api.GetLine(m4.modelID, id, false).constructor?.name === 'IfcRampFlight' || true));
        for (const b of m4.batches) for (let i = 0; i < b.elems.ids.length; i++) if (flights.has(b.elems.ids[i])) for (let vv = b.elems.v0[i]; vv < b.elems.v0[i] + b.elems.vn[i]; vv++) { const x = (b.positions[vv * 3] - C4[12]) * 1000, y = -(b.positions[vv * 3 + 2] - C4[14]) * 1000, z = (b.positions[vv * 3 + 1] - C4[13]) * 1000; zmax = Math.max(zmax, z); zmin = Math.min(zmin, z); const rr = Math.hypot(x, y); rmin = Math.min(rmin, rr); rmax = Math.max(rmax, rr); }
        ok(near(zmax, 3000, 0.5) && near(zmin, -T, 0.5) && rmin > Ri * 0.999 && rmax < Ro * 1.001, schema + ': cc-ifc draws it: top at 3000, underside ' + T + ' below the foot, between radius ' + Math.round(rmin) + ' and ' + Math.round(rmax)); }
      saved['ramp-curved-' + schema] = ed.save();
      // Properties-side edits
      ed.modelChange(RP.changeRamp(rs[0].guid, { width: 1500 }));
      rs = RP.readRamps(w());
      ok(near(rs[0].width, 1500, 1e-6) && rs[0].parts.length === 7 && near(rs[0].innerSlope, 12 * (R - 750) / R, 1e-5), schema + ': width changed to 1500: made again, inner slope follows (' + rs[0].innerSlope.toFixed(3) + ')');
      let key = ''; try { ed.modelChange(RP.changeRamp(rs[0].guid, { radius: 700 })); } catch (e) { key = e.key; }
      ok(key === 'model.err.ramp.inner', schema + ': a radius under half the width: refused with a plain message (' + key + ')');
      ed.modelChange(RP.changeRamp(rs[0].guid, { dir: 'cw' }));
      ok(RP.readRamps(w())[0].dir === 'cw', schema + ': way round changed to clockwise');
      ed.modelChange(RP.changeRamp(rs[0].guid, { dir: 'ccw', mode: 'angle', sweep: 400 }));
      rs = RP.readRamps(w());
      ok(rs[0].mode === 'angle' && near(rs[0].sweepUsed, 400, 1e-6) && near(rs[0].runUsed, 400 * Math.PI / 180 * R, 1e-3), schema + ': set by angle swept: 400 degrees, run = R x angle');
      ed.modelChange(RP.changeRamp(rs[0].guid, { mode: 'slope', slope: 12 }));
      // follows its top level
      ed.modelChange(OPS.changeLevel(levels[0].guid, { height: 1500 }));
      rs = RP.readRamps(w());
      ok(near(rs[0].riseUsed, 1500, 1e-6) && rs[0].parts.length === 3 && rs[0].shape === 'curved' && near(rs[0].radius, R, 1e-6), schema + ': Level 1 made 1500 tall: the curved ramp follows (two flights, a landing), still curved');
      // moves with its centre
      const { moveElements } = await import(path.join(APP, 'model-modify.js'));
      ed.modelChange(moveElements([{ guid: rs[0].guid, dx: 2000, dy: -500 }]));
      rs = RP.readRamps(w());
      ok(near(rs[0].start[0], 2000, 1e-6) && near(rs[0].start[1], -500, 1e-6) && rs[0].shape === 'curved', schema + ': moved by (2000, -500): the centre moves, the shape is made again');
      // undo each step
      const nb = ed.changes.length;
      ed.undo(); ed.undo();
      rs = RP.readRamps(w());
      ok(ed.changes.length === nb - 2 && rs[0].shape === 'curved' && near(rs[0].width, 1500, 1e-6) && near(rs[0].riseUsed, 3000, 1e-6), schema + ': undo twice (the move and the level height): back to Level 2 above and the 1500 width');
      saved['ramp-curved-edit-' + schema] = ed.save();
      // save and reopen: same
      { const e5 = await quiet(IfcModel.create)(WebIFC, null), m5 = await quiet((b) => e5.load(b))(ed.save()), w5 = new ModelWriter(WebIFC, e5.api, m5.modelID), r5 = RP.readRamps(w5)[0];
        ok(r5.shape === 'curved' && near(r5.radius, R, 1e-6) && r5.dir === 'ccw' && near(r5.width, 1500, 1e-6) && r5.parts.length === 7 && r5.topLevel === L2, schema + ': saved and reopened: the same curved ramp (radius, way round, width, top level, parts)'); }
      ed.modelChange(RP.removeRamps([rs[0].guid]));
      ok(!RP.readRamps(w()).length && !ids(ed.api, ed.mid, 'IFCRAMPFLIGHT').length && !danglingRefs(new TextDecoder().decode(ed.save())).length, schema + ': deleted with its flights and landings; no dangling references');
    }
    { // advice from a model: the planning value on the inner edge reaches Problems after the file is read
      const B = await building(), w = new ModelWriter(WebIFC, B.ed.api, B.ed.mid);
      B.ed.modelChange(RP.placeRamp({ storey: B.levels[0].guid, shape: 'curved', start: [0, 0], angle: 0, radius: 3000, width: Wd, dir: 'cw', rise: 600, mode: 'slope', slope: 12 }));
      const r = RP.readRamps(w)[0], list = AD.rampAdvice(r).map((x) => x[0]);
      ok(list.includes('inner') && !list.includes('steep') && near(r.innerSlope, 12 * (3000 - Wd / 2) / 3000, 1e-5), 'a 3 m radius at 1:12: the inner edge is under 1:12 (' + r.innerSlope.toFixed(2) + '): the advice line is there, the centre line is fine');
    }
  }

  // ============================================================================================ DF.18 floor grips (0.12.1 DOME.13, lane floorgrips)
  if (want('df18')) {
    console.log('== DF.18 reshaping a floor by outline: corner and edge grips (model-floor-edit.js)');
    const E = await import(path.join(APP, 'model-floor-edit.js'));
    const F = await import(path.join(APP, 'model-floors.js'));
    const { ModelWriter } = await import(path.join(APP, 'model-write.js'));
    const shoelace = (p) => Math.abs(p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - a[1] * b[0]; }, 0) / 2);
    const same = (a, b) => a.length === b.length && a.every((q, i) => near(q[0], b[i][0], 1e-6) && near(q[1], b[i][1], 1e-6));
    const rect = [[0, 0], [6000, 0], [6000, 4000], [0, 4000]];
    // ---- the maths
    let r = E.moveCorner(rect, 2, [7000, 5000]);
    ok(same(r, [[0, 0], [6000, 0], [7000, 5000], [0, 4000]]) && same(rect, [[0, 0], [6000, 0], [6000, 4000], [0, 4000]]), 'moveCorner: only that corner moves (the input is not touched)');
    ok(near(shoelace(r), 29000000, 1e-3), 'its area by the shoelace formula: 29 m² (' + shoelace(r) + ')');
    r = E.moveEdge(rect, 1, [999, 1500]);   // the right edge (corner 1 to 2) moves along its normal only: x by +999 (the y part is along the edge)
    ok(same(r, [[0, 0], [6999, 0], [6999, 4000], [0, 4000]]) && near(shoelace(r), 6999 * 4000, 1e-3), 'moveEdge: the right edge of a rectangle 999 further out makes it wider; the edges beside it stretch (area ' + shoelace(r) + ')');
    r = E.moveEdge(rect, 0, [0, -700]);
    ok(same(r, [[0, -700], [6000, -700], [6000, 4000], [0, 4000]]), 'moveEdge: the bottom edge moved down 700');
    const tri = [[0, 0], [4000, 0], [0, 3000]];
    r = E.moveEdge(tri, 0, [0, 1000]);
    ok(near(r[0][0], 0, 1e-6) && near(r[0][1], 1000, 1e-6) && near(r[1][0], 4000 * (1 - 1000 / 3000), 1e-6) && near(r[1][1], 1000, 1e-6) && near(shoelace(r), 0.5 * (4000 * 2 / 3) * 2000, 1e-3), 'moveEdge on a triangle: the slanted neighbour is cut by the moved line (the new corner is where the lines meet)');
    r = E.addCorner(rect, 1);
    ok(r.length === 5 && same([r[2]], [[6000, 2000]]) && near(shoelace(r), shoelace(rect), 1e-6), 'addCorner: a corner at the middle of an edge; the area is the same');
    r = E.addCorner(rect, 3, [-300, 2000]);
    ok(r.length === 5 && same([r[4]], [[-300, 2000]]) && near(shoelace(r), shoelace(rect) + 0.5 * 4000 * 300, 1e-6), 'addCorner on the closing edge, then pulled out: 4 -> 5 corners, area + the triangle');
    ok(E.removeCorner(rect, 1).length === 3 && E.removeCorner(tri, 0) === null && E.removeCorner(rect, 5).length === 3, 'removeCorner: never below three corners (null)');
    // refusals
    ok(E.outlineProblem(E.moveCorner(rect, 2, [-1000, 1000]), rect, []) === 'model.err.fl.shape', 'a corner dragged across the outline (a bow tie): refused (shape)');
    ok(E.outlineProblem(E.moveEdge(rect, 1, [-5990, 0]), rect, []) === 'model.err.fl.small', 'shrunk below 0.1 m²: refused (small)');
    ok(E.outlineProblem(E.moveCorner(rect, 2, [0, 0]), rect, []) === 'model.err.fl.shape', 'a corner on its neighbour: no usable outline');
    ok(E.outlineProblem(E.moveEdge(rect, 1, [-4000, 0]), rect, [{ points: [[3000, 1000], [4000, 1000], [4000, 2000], [3000, 2000]] }]) === 'model.err.fl.hole', 'the right edge pulled over an opening: refused (hole)');
    ok(E.outlineProblem(E.moveEdge(rect, 1, [-1500, 0]), rect, [{ points: [[1000, 1000], [2000, 1000], [2000, 2000], [1000, 2000]] }]) === null, 'pulled in but short of the opening: fine');
    // simplify: a 48-gon of radius 6096 inside tolerance 50 loses corners, none go further than 50 from the new outline
    const ring = Array.from({ length: 48 }, (_, k) => [6096 * Math.cos(2 * Math.PI * k / 48), 6096 * Math.sin(2 * Math.PI * k / 48)]);
    const sp = E.simplify(ring, 100);
    const segd = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy, t0 = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2)); return Math.hypot(p[0] - a[0] - t0 * dx, p[1] - a[1] - t0 * dy); };
    const dev = Math.max(...ring.map((q) => Math.min(...sp.map((a, i) => segd(q, a, sp[(i + 1) % sp.length])))));
    ok(sp.length < 48 && sp.length >= 12 && dev <= 100 + 1e-6 && E.simplify(ring, 0).length === 48 && E.simplify(rect, 500).length === 4, 'simplify: 48 corners to ' + sp.length + ' within 100 mm (largest gap ' + dev.toFixed(2) + '); tolerance 0 or a rectangle: unchanged');
    // ---- in a model, both schemas
    for (const schema of ['IFC4', 'IFC2X3']) {
      const B = await building({ schema });
      const { ed, levels } = B, w = () => new ModelWriter(WebIFC, ed.api, ed.mid), L2 = levels[1].guid;
      ed.modelChange(F.placeDrawnFloor({ storey: L2, points: rect, kind: 'concrete', thickness: 200, offset: 609.6 }), { label: 'Floor', verb: 'Drew' });
      let fl = F.readDrawnFloors(w())[0];
      ed.modelChange(F.addFloorOpening(fl.guid, [[1000, 1000], [2000, 1000], [2000, 2000], [1000, 2000]]));
      // the Dome generator's marks: a property set of its own that must survive
      const { op } = await import(path.join(APP, 'model-ops.js'));
      ed.modelChange(op((wr) => { wr.upsertPset(F.readDrawnFloors(wr)[0].id, 'CadCraft_Dome', [['Job', 'IFCLABEL', 'job-1'], ['NativeHash', 'IFCLABEL', 'h0']]); return { id: null, ids: [] }; }));
      fl = F.readDrawnFloors(w())[0];
      const n0 = ed.changes.length;
      ed.modelChange(E.reshapeDrawnFloor(fl.guid, E.moveCorner(fl.points, 2, [6500, 4500])), { label: 'Floor', verb: 'Moved' });
      let f1 = F.readDrawnFloors(w())[0];
      ok(ed.changes.length === n0 + 1 && near(f1.area, shoelace(E.moveCorner(rect, 2, [6500, 4500])), 1e-3) && near(f1.thickness, 200, 1e-6) && near(f1.offset, 609.6, 1e-6) && f1.kind === 'concrete' && f1.use === 'floor' && f1.storey === fl.storey && f1.openings.length === 1, schema + ': a corner moved is ONE undo step; area by the shoelace formula; thickness, kind, use, level, top and the opening are as they were');
      ed.modelChange(E.reshapeDrawnFloor(fl.guid, E.moveEdge(f1.points, 3, [-1000, 0])), { label: 'Floor', verb: 'Moved' });
      let f2 = F.readDrawnFloors(w())[0];
      ok(f2.points.length === 4 && near(Math.min(...f2.points.map((p) => p[0])), -1000, 1e-6) && f2.openings.length === 1, schema + ': the left edge moved out 1 m; the opening stayed where it was');
      ed.modelChange(E.reshapeDrawnFloor(fl.guid, E.addCorner(f2.points, 0)));
      ed.modelChange(E.reshapeDrawnFloor(fl.guid, E.moveCorner(F.readDrawnFloors(w())[0].points, 1, [2500, -1200])));
      let f3 = F.readDrawnFloors(w())[0];
      ok(f3.points.length === 5 && near(f3.area, shoelace(f3.points), 1e-3), schema + ': a corner added on an edge and pulled out: five corners, area ' + Math.round(f3.area));
      ed.modelChange(E.reshapeDrawnFloor(fl.guid, E.removeCorner(f3.points, 1)));
      ok(F.readDrawnFloors(w())[0].points.length === 4, schema + ': a corner removed: four again');
      // refusals leave the model alone
      const nb = ed.changes.length, before = new TextDecoder().decode(ed.save());
      let key = ''; try { ed.modelChange(E.reshapeDrawnFloor(fl.guid, E.moveCorner(F.readDrawnFloors(w())[0].points, 2, [-5000, 1000]))); } catch (e) { key = e.key; }
      ok(key === 'model.err.fl.shape' && ed.changes.length === nb && new TextDecoder().decode(ed.save()) === before, schema + ': a fold is refused (' + key + '): nothing written');
      key = ''; try { ed.modelChange(E.reshapeDrawnFloor(fl.guid, F.readDrawnFloors(w())[0].points.map((p) => [p[0] * 0.2 + 1000, p[1] * 0.2 + 3000]))); } catch (e) { key = e.key; }
      ok(key === 'model.err.fl.hole' && ed.changes.length === nb, schema + ': shrunk so the opening would stick out: refused (hole)');
      key = ''; try { ed.modelChange(E.reshapeDrawnFloor('nope', rect)); } catch (e) { key = e.key; }
      ok(key === 'model.err.fl.none', schema + ': a floor that is gone: refused');
      // the dome's marks stay; schedule quantities and the body follow
      const txt = new TextDecoder().decode(ed.save()), cur = F.readDrawnFloors(w())[0];
      const net = Number((txt.match(/IFCQUANTITYAREA\('NetArea',[^,]*,[^,]*,([0-9.E+-]+)/) || [])[1]);
      const holeA = 1e6;
      ok(/'CadCraft_Dome'/.test(txt) && /job-1/.test(txt) && w().readPset(cur.id, 'CadCraft_Dome')?.NativeHash === 'h0', schema + ': the Dome\'s property set (Job, hash) is still on the floor, so it reads as edited by the person');
      ok(near(net, shoelace(cur.points) - holeA, 1) || near(net, (shoelace(cur.points) - holeA) / 1e6, 1e-6), schema + ': NetArea in the quantities follows the new outline minus the opening (' + net + ')');
      ok(/IFCSLAB\(/.test(txt) && new RegExp(schema === 'IFC2X3' ? "FILE_SCHEMA\\(\\('IFC2X3'\\)\\)" : "FILE_SCHEMA\\(\\('IFC4'\\)\\)").test(txt), schema + ': the file is ' + schema);
      // undo each, then redo is not needed: undo brings the previous outline back
      const pts4 = F.readDrawnFloors(w())[0].points;
      ed.undo();
      ok(F.readDrawnFloors(w())[0].points.length === 5, schema + ': undo: the removed corner is back');
      ed.undo(); ed.undo(); ed.undo();
      ok(same(F.readDrawnFloors(w())[0].points, E.moveCorner(rect, 2, [6500, 4500])) || F.readDrawnFloors(w())[0].points.length === 4, schema + ': undo step by step reaches the first move');
      ed.modelChange(E.reshapeDrawnFloor(fl.guid, pts4));
      // save and reopen
      { const e5 = await quiet(IfcModel.create)(WebIFC, null), m5 = await quiet((b) => e5.load(b))(ed.save()), w5 = new ModelWriter(WebIFC, e5.api, m5.modelID), g5 = F.readDrawnFloors(w5)[0];
        ok(g5 && same(g5.points, pts4) && g5.openings.length === 1 && near(g5.thickness, 200, 1e-6) && near(g5.offset, 609.6, 1e-6) && w5.readPset(g5.id, 'CadCraft_Dome')?.Job === 'job-1', schema + ': saved and reopened: the reshaped outline, the opening, thickness, top and the Dome\'s marks'); }
      ok(!danglingRefs(new TextDecoder().decode(ed.save())).length, schema + ': no dangling references');
    }
  }

  // ============================================================================================ DF.20 site, building, levels
  if (want('df20')) {
    console.log('== DF.20 the spatial structure as tools (model-site.js)');
    const SI = await import(path.join(APP, 'model-site.js'));
    const G = await import(path.join(APP, 'model-grids.js'));
    const { ModelWriter } = await import(path.join(APP, 'model-write.js'));
    const { readLevels } = await import(path.join(APP, 'model-levels.js'));
    const B = await building();
    const { ed, OPS, levels } = B;
    const L1 = levels[0].guid;
    const w = () => new ModelWriter(WebIFC, ed.api, ed.mid);
    let site = SI.readSite(w());
    ok(site && !site.points.length && P2(site.building.at) === '0,0' && near(site.building.angle, 0, 1e-9), 'a new building: its site, no outline yet, the building on the site\'s origin');
    ed.modelChange(OPS.drawWalls({ storey: L1, segs: [{ a: [0, 0], b: [6000, 0] }], typeKey: 'ext-2x6', topLevel: levels[1].guid }));
    ed.modelChange(G.placeGrid({ storey: L1, axes: [{ tag: '1', a: [0, -1000], b: [0, 5000] }, { tag: 'A', a: [-1000, 0], b: [7000, 0] }] }));
    // the site outline drawn on Level 1's plan
    const n0 = ed.changes.length;
    ed.modelChange(SI.setSiteOutline({ storey: L1, points: [[-10000, -10000], [30000, -10000], [30000, 20000], [-10000, 20000]] }), { label: 'Site', verb: 'Drew' });
    site = SI.readSite(w());
    let txt = new TextDecoder().decode(ed.save());
    ok(ed.changes.length === n0 + 1 && site.points.length === 4 && /'GrossArea',\$,\$?,?1200\.?0*[,)]/.test(txt.replace(/IFCQUANTITYAREA\('GrossArea',\$,\$,([\d.]+)/, "'GrossArea',$,$,$1)")) , 'the site outline: one undo step, four corners, 1200 m² (Qto_SiteBaseQuantities)');
    ok(/IFCSITE\('[^']+',#\d+,'[^']*',\$,\$,#\d+,#\d+,/.test(txt) && /'FootPrint','GeometricCurveSet'/.test(txt), 'IfcSite gets its footprint (a closed curve)');
    // the building placed and turned on the site: the walls and the grid go with it, the site outline stays
    ed.modelChange(SI.placeBuilding({ at: [5000, 2000], angle: 30 }), { label: 'Building', verb: 'Moved' });
    site = SI.readSite(w());
    ok(P2(site.building.at.map((v) => Math.round(v))) === '5000,2000' && near(site.building.angle, 30, 1e-6), 'the building placed at (5000, 2000) and turned 30° on the site');
    const M = w().storeyWorld(B.levels[0].id ?? OPS.snapshotModel(ed).levels[0].id);
    const wall = OPS.snapshotModel(ed).walls[0];
    ok(P2(wall.a) === '0,0' && near(M[12], 5000, 1e-6) && near(M[13], 2000, 1e-6) && near(Math.atan2(M[1], M[0]) * 180 / Math.PI, 30, 1e-6), 'the walls keep their plan; Level 1 now sits at (5000, 2000) turned 30°');
    const g1 = G.readGrids(w())[0].axes.find((x) => x.tag === '1');
    ok(near(g1.a[0], 5000 + 1000 * Math.sin(Math.PI / 6), 1e-3) && near(g1.a[1], 2000 - 1000 * Math.cos(Math.PI / 6), 1e-3), 'the grid went with the building');
    const sp = SI.siteToPlan(w(), OPS.snapshotModel(ed).levels[0].id, site.points), back = SI.planToSite(w(), OPS.snapshotModel(ed).levels[0].id, sp);
    ok(back.every((q, i) => near(q[0], site.points[i][0], 1e-6) && near(q[1], site.points[i][1], 1e-6)) && !near(sp[0][0], site.points[0][0], 1), 'the site outline seen on the turned level\'s plan, and back');
    ed.undo();
    ok(P2(SI.readSite(w()).building.at.map((v) => Math.round(v))) === '0,0', 'undo puts the building back');
    // levels at heights, and by splitting the building's height
    ed.modelChange(SI.addLevels({ elevations: [6000, 9000] }), { label: 'Levels', verb: 'Added' });
    let L = readLevels(w());
    ok(L.map((l) => l.name + '@' + Math.round(l.elevation)).join() === 'Level 1@0,Level 2@3000,Level 3@6000,Level 4@9000', 'Add levels at 6000 and 9000: Level 3 and Level 4');
    let key = ''; try { ed.modelChange(SI.addLevels({ elevations: [3000] })); } catch (e) { key = e.key; }
    ok(key === 'model.err.lv.none' && readLevels(w()).length === 4, 'a height that already has a level: refused, nothing added');
    ed.undo();
    // a negative height goes below the lowest level (DC.119, the Add levels dialog)
    ed.modelChange(SI.addLevels({ elevations: [-6000, -3000] }), { label: 'Levels', verb: 'Added' });
    L = readLevels(w());
    ok(L.map((l) => Math.round(l.elevation) + '/' + Math.round(l.height) + ' ' + l.name).join() === '-6000/3000 Level -2,-3000/3000 Level -1,0/3000 Level 1,3000/3000 Level 2', 'Add levels at -6000 and -3000: two below, each 3000 tall, named Level -1 and Level -2');
    ed.undo();
    ok(readLevels(w()).length === 2, 'undo takes both below-levels away');
    const B2 = await building({ n: 2, h: 3000 });
    const w2 = () => new ModelWriter(WebIFC, B2.ed.api, B2.ed.mid);
    B2.ed.modelChange(B2.OPS.drawWalls({ storey: B2.levels[0].guid, segs: [{ a: [0, 0], b: [5000, 0] }], typeKey: 'ext-2x6', topLevel: B2.levels[1].guid }));
    B2.ed.modelChange(SI.splitLevels({ total: 10500, count: 3 }), { label: 'Levels', verb: 'Split' });
    L = readLevels(w2());
    ok(L.length === 3 && L.map((l) => Math.round(l.elevation) + '/' + Math.round(l.height)).join() === '0/3500,3500/3500,7000/3500', 'split 10500 into three: 0, 3500, 7000, each 3500 tall (the third added)');
    ok(near(B2.OPS.snapshotModel(B2.ed).walls[0].height, 3500, 1e-6), 'the wall up to Level 2 follows (3500)');
    key = ''; try { B2.ed.modelChange(SI.splitLevels({ total: 20, count: 3 })); } catch (e) { key = e.key; }
    ok(key === 'model.err.lv.split', 'levels under 10 mm: refused (no level)');
    { // 0.10 BK.73: levels under 1 m are made as asked; the advice is read back from the model, so it is there after a reopen too
      const RA = await import(new URL('../../public_html/assets/apps/bimcraft/dev/draw-advice-model.js', import.meta.url).href);
      ok(!RA.readAdvice(w2()).some((a) => a.kind === 'level'), 'three levels of 3500: no level advice');
      key = ''; try { B2.ed.modelChange(SI.splitLevels({ total: 2000, count: 3 }), { label: 'Levels', verb: 'Split' }); } catch (e) { key = e.key || String(e); }
      const lv2 = readLevels(w2()), adv = RA.readAdvice(w2()).filter((a) => a.code === 'advice.level.height');
      ok(key === '' && lv2.slice(0, 2).every((l) => Math.abs(l.height - 2000 / 3) < 1), 'split 2000 into three: made (levels 667 mm tall), not refused', key);
      ok(adv.length >= 2 && adv.every((a) => a.vars.is === 667 && a.about[0].id), 'and each short level is Drawing advice, read from the model (' + adv.length + ')');
      B2.ed.undo();
      ok(!RA.readAdvice(w2()).some((a) => a.kind === 'level'), 'undo: the advice is gone with the short levels');
    }
    // a file whose building has no site: one is set up by itself, nothing moves
    const B3 = await building();
    const w3 = () => new ModelWriter(WebIFC, B3.ed.api, B3.ed.mid);
    B3.ed.modelChange((ed3) => {
      const wr = new ModelWriter(ed3.W, ed3.api, ed3.mid);
      return wr.run(() => {
        const sid = ids(wr.api, wr.mid, 'IFCSITE')[0], bid = ids(wr.api, wr.mid, 'IFCBUILDING')[0];
        for (const rid of ids(wr.api, wr.mid, 'IFCRELAGGREGATES')) {
          const r = wr.api.GetLine(wr.mid, rid, false);
          if (r.RelatingObject?.value === sid) { wr.touch(rid); wr.api.DeleteLine(wr.mid, rid); }
          else if ((r.RelatedObjects || []).some((h) => h.value === sid)) { const l = wr.touch(rid); l.RelatedObjects = [wr.H(bid)]; wr.write(l); }
        }
        const pl = wr.touch(wr.api.GetLine(wr.mid, bid, false).ObjectPlacement.value); pl.PlacementRelTo = null; wr.write(pl);
        wr.touch(sid); wr.api.DeleteLine(wr.mid, sid);
        return { id: bid, ids: [bid] };
      });
    });
    ok(!ids(B3.ed.api, B3.ed.mid, 'IFCSITE').length && SI.readSite(w3()) === null, 'a building with no site (made so here)');
    B3.ed.modelChange(SI.setSiteOutline({ storey: B3.levels[0].guid, points: [[0, 0], [20000, 0], [20000, 15000], [0, 15000]] }));
    site = SI.readSite(w3());
    txt = new TextDecoder().decode(B3.ed.save());
    ok(site && site.points.length === 4 && P2(site.building.at) === '0,0' && /IFCRELAGGREGATES\('[^']+',#\d+,\$,\$,#\d+,\(#\d+\)\)/.test(txt) && !danglingRefs(txt).length, 'drawing its outline sets up Site → Building by itself; the building stays where it was');
    saved.site = B3.ed.save();
    saved.placed = ed.save();
  }

  // ============================================================================================ DF.22 drawing on a point cloud
  if (want('df22')) {
    console.log('== DF.22 the cloud\'s slice on the plan (cloud-slice.js)');
    const CS = await import(path.join(APP, 'cloud-slice.js'));
    const { mul4 } = await import(path.join(APP, 'ifc-util.js'));
    // a scanned room: 6 × 4 m walls turned 10°, 2.7 m tall, a floor and a ceiling, its floor 350 mm up (the scanner's own zero)
    const pts = [], rnd = (() => { let x = 12345; return () => { x = (x * 1103515245 + 12345) % 2147483648; return x / 2147483648; }; })();
    const a = 10 * Math.PI / 180, R = (x, y) => [x * Math.cos(a) - y * Math.sin(a) + 2, x * Math.sin(a) + y * Math.cos(a) + 1];
    const add = (x, y, z) => { const q = R(x, y); pts.push(q[0], q[1], z + 0.35); };
    for (let k = 0; k < 20000; k++) {
      const z = rnd() * 2.7, t = rnd(), side = k % 4;
      if (side === 0) add(t * 6, (rnd() - 0.5) * 0.01, z); else if (side === 1) add(6 + (rnd() - 0.5) * 0.01, t * 4, z);
      else if (side === 2) add(t * 6, 4 + (rnd() - 0.5) * 0.01, z); else add((rnd() - 0.5) * 0.01, t * 4, z);
    }
    for (let k = 0; k < 15000; k++) add(rnd() * 6, rnd() * 4, (rnd() - 0.5) * 0.004);
    for (let k = 0; k < 6000; k++) add(rnd() * 6, rnd() * 4, 2.7);
    const pos = new Float32Array(pts), n = pts.length / 3;
    const I4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    const YUP = [1, 0, 0, 0, 0, 0, -1, 0, 0, 1, 0, 0, 0, 0, 0, 1];   // the cloud's Z up metres → the viewer's Y up
    let M = CS.planMatrix(YUP, I4, I4, I4);
    const fz = CS.floorZ(pos, n, M);
    ok(near(fz, 350, 3), 'floorZ: the floor band found 350 mm up (' + fz.toFixed(1) + ')');
    let sl = CS.slicePoints(pos, n, M, { cutZ: 1200 + 350, thick: 100 });
    ok(sl.n > 500 && sl.n < 1000 && Array.from(sl.zs).every((z) => z >= 1500 - 1e-3 && z <= 1600 + 1e-3), 'slicePoints at 1200 over the scan floor (100 thick): only wall points (' + sl.n + ')');
    const sq = CS.squareAngle(sl.xy, sl.n);
    ok(sq && near(sq.angle, 10, 0.15) && sq.strength > 0.6, 'squareAngle: the walls run at 10° (' + sq?.angle.toFixed(2) + '°, strength ' + sq?.strength.toFixed(2) + ')');
    const g = new CS.SliceGrid(sl.xy, sl.n, 200);
    const corner = R(6, 0).map((v) => v * 1000), q = g.nearest(corner[0] + 30, corner[1] - 20, 150);
    ok(q && Math.hypot(q[0] - corner[0], q[1] - corner[1]) < 150 && g.nearest(-50000, -50000, 100) === null, 'SliceGrid.nearest: a slice point near the corner; nothing far away');
    // aligned: the floor to the level (−350), turned square (−10° about the room's middle) — as cloud-ui.js would apply it
    const mid = R(3, 2).map((v) => v * 1000);
    const A = mul4(CS.rotZ(-sq.angle, mid), CS.moveZ(-fz));
    const Mvp = CS.planMatrix(I4, I4, I4, I4);   // the scene → plan part (no layer)
    const adj = CS.planAdjust(A, Mvp);
    M = CS.planMatrix(mul4(adj, YUP), I4, I4, I4);
    ok(near(CS.floorZ(pos, n, M), 0, 3), 'after Align to the level: the floor at 0');
    sl = CS.slicePoints(pos, n, M, { cutZ: 1200, thick: 100 });
    const sq2 = CS.squareAngle(sl.xy, sl.n);
    ok(sq2 && Math.abs(sq2.angle) < 0.15, 'after Turn square: the walls run at ' + sq2?.angle.toFixed(2) + '°');
    const thin = CS.slicePoints(pos, n, M, { cutZ: 1200, thick: 100, max: 100 });
    ok(thin.n === 100 && thin.total === sl.total, 'a slice thinned evenly to its budget (100 of ' + sl.total + ')');

    // 0.6.1 FIX-061-SQUARE (Discord, scan-to-BIM: in Model coordinates "Turn it square" once gave -4.17° and swung the scan
    // out of view; undone and done again, -3.2°). The turn's centre is the middle of the walls that gave the angle, and the
    // angle does not depend on how far from the origin the scan lies (a national grid puts it 460 km out).
    {
      const T = (x, y) => [1000, 0, 0, 0, 0, 1000, 0, 0, 0, 0, 1000, 0, x, y, 0, 1];   // cloud metres → plan mm, moved
      const pts2 = [], rnd2 = (() => { let x = 777; return () => { x = (x * 1103515245 + 12345) % 2147483648; return x / 2147483648; }; })();
      const b = 3.2 * Math.PI / 180, Rb = (x, y) => [x * Math.cos(b) - y * Math.sin(b), x * Math.sin(b) + y * Math.cos(b)];
      for (let k = 0; k < 20000; k++) {
        const t = rnd2(), e = (rnd2() - 0.5) * 0.01, s4 = k % 4, z = 1.15 + rnd2() * 0.1;
        const q = Rb(...(s4 === 0 ? [t * 12, e] : s4 === 1 ? [12 + e, t * 9] : s4 === 2 ? [t * 12, 9 + e] : [e, t * 9]));
        pts2.push(q[0], q[1], z);
      }
      for (let k = 0; k < 3000; k++) pts2.push(55 + rnd2() * 4, 40 + rnd2() * 4, 1.15 + rnd2() * 0.1);   // a tree 60 m off
      const pos2 = new Float32Array(pts2), n2 = pts2.length / 3;
      const res = [[0, 0], [155000e3, 463000e3]].map(([x, y]) => {
        const s2 = CS.slicePoints(pos2, n2, T(x, y), { cutZ: 1200, thick: 100 });
        let cx = 0, cy = 0; for (let i = 0; i < s2.n; i++) { cx += s2.xy[2 * i] - x; cy += s2.xy[2 * i + 1] - y; }
        const q = CS.squareAngle(s2.xy, s2.n);
        return { q, about: q && [q.about[0] - x, q.about[1] - y], all: [cx / s2.n, cy / s2.n], f64: s2.xy instanceof Float64Array };
      });
      const [o, far] = res;
      const room = Rb(6, 4.5).map((v) => v * 1000);
      ok(o.q && near(o.q.angle, 3.2, 0.1) && far.q && Math.abs(far.q.angle - o.q.angle) < 1e-6 && Math.abs(far.q.strength - o.q.strength) < 1e-9,
        'squareAngle 460 km from the origin = beside it (' + o.q?.angle.toFixed(3) + '° / ' + far.q?.angle.toFixed(3) + '°, strength ' + o.q?.strength.toFixed(2) + ' / ' + far.q?.strength.toFixed(2) + ')');
      ok(far.f64 && Math.hypot(far.about[0] - o.about[0], far.about[1] - o.about[1]) < 1, 'slicePoints keeps plan millimetres in a Float64Array: the walls\' middle lands on the same spot there too');
      ok(Math.hypot(o.about[0] - room[0], o.about[1] - room[1]) < 300 && Math.hypot(o.all[0] - room[0], o.all[1] - room[1]) > 5000 && o.q.walls > 1000,
        'the turn\'s centre = the middle of the walls (' + o.about.map(Math.round) + ', the room\'s ' + room.map(Math.round) + '), not of every slice point (' + o.all.map(Math.round) + ': the tree pulls it ' + (Math.hypot(o.all[0] - room[0], o.all[1] - room[1]) / 1000).toFixed(1) + ' m away)');
    }

    // Discord (scan-to-BIM, 2026-10-19): walls drawn on an empty model made the cloud "jump" ~1.5 m. cc-ifc centres a model
    // on its first element; the reload after an edit (bimcraft.js rebuildNow) found a new centre, so the model moved in the
    // scene and the cloud did not. The reload now keeps the coordination matrix.
    const Bc = await building();
    const L1 = Bc.levels[0].guid, L2 = Bc.levels[1].guid, room = [[10000, 5000], [22000, 5000], [22000, 14000], [10000, 14000]];
    const Ct = (e, m) => [...e.api.GetCoordinationMatrix(m.modelID)];
    const box = (m) => { const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; for (const b of m.batches) for (let i = 0; i < b.positions.length; i += 3) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], b.positions[i + k]); hi[k] = Math.max(hi[k], b.positions[i + k]); } return [lo, hi]; };
    let mk = await quiet((b) => Bc.eng.load(b))(Bc.ed.save());
    const C0 = Ct(Bc.eng, mk);
    let firstBox = null, drift = 0, oldWay = null;
    for (let i = 0; i < 4; i++) {
      Bc.ed.modelChange(Bc.OPS.drawWalls({ storey: L1, segs: [{ a: room[i], b: room[(i + 1) % 4] }], typeKey: 'ext-2x6', topLevel: L2 }), { label: 'w', verb: 'Drew' });
      const bytes = Bc.ed.save();
      if (i === 0) { const e2 = await quiet(IfcModel.create)(WebIFC, null); const m2 = await quiet((b) => e2.load(b))(bytes); oldWay = Ct(e2, m2); }
      mk = await quiet((b) => Bc.eng.load(b, undefined, { keyBase: mk.keyBase, coordination: Bc.eng.api.GetCoordinationMatrix(mk.modelID) }))(bytes);
      Bc.ed.reindex();
      drift = Math.max(drift, ...Ct(Bc.eng, mk).map((v, k) => Math.abs(v - C0[k])));
      if (i === 0) firstBox = box(mk);
    }
    ok(near(oldWay[13], -1.5, 1e-6) && Math.hypot(oldWay[12], oldWay[14]) > 1, 'without it: the first wall moves the model\'s frame 1.5 m down and ' + Math.hypot(oldWay[12], oldWay[14]).toFixed(1) + ' m across (the reported jump)');
    ok(drift === 0, 'reloaded after each of four walls with the matrix kept: the frame never moves');
    const b4 = box(mk);
    ok(near(b4[0][1], firstBox[0][1], 1e-6) && near(b4[1][1], firstBox[1][1], 1e-6) && near(firstBox[0][1], 0, 1e-6) && b4[0][0] < firstBox[0][0] + 0.2,
      'the walls stay where they were drawn in the scene (floor at 0, the first wall unmoved)', JSON.stringify([firstBox, b4]));
  }

  // ============================================================================================ 0.6.1 FIX-061-WALL-SIDE
  if (want('wallside')) {
    console.log('== 0.6.1 FIX-061-WALL-SIDE: walls drawn on a face, both ways round (model-tools.js wallPath, model-ops.js drawWallPath)');
    const { wallType, typeThickness, locationLine } = await import(path.join(APP, 'model-walls.js'));
    const th = typeThickness(wallType('ext-2x6'));
    const rect = [[0, 0], [8000, 0], [8000, 5000], [0, 5000]];
    // the chain as model-ui.js wallPoint draws it: one drawWallPath per click with every point so far, the walls already
    // made updated, the last click on the first point closing the room
    const drawChain = async (pts, reference, side) => {
      const B = await building();
      const L1 = B.levels[0].guid, L2 = B.levels[1].guid, chain = { points: [pts[0]], guids: [] };
      const just = reference === 'outside' ? 'exterior' : reference === 'inside' ? 'interior' : 'center';
      for (const q of [...pts.slice(1), pts[0]]) {
        chain.points.push(q);
        const r = B.ed.modelChange(B.OPS.drawWallPath({ storey: L1, points: chain.points.slice(), guids: chain.guids, typeKey: 'ext-2x6', thickness: th, reference, extSide: side, justification: just, topLevel: L2 }), { label: 'w' });
        for (const g of r.made.keys()) chain.guids.push(g);
      }
      return B.OPS.snapshotModel(B.ed).walls;
    };
    // where the body lies: + = outside the drawn rectangle (its centre line further out than the drawn line), − = inside
    const inRect = (p) => p[0] > 1 && p[0] < 7999 && p[1] > 1 && p[1] < 4999;
    const mid = (w) => [(w.a[0] + w.b[0]) / 2, (w.a[1] + w.b[1]) / 2];
    const bodyOut = (walls) => walls.every((w) => !inRect(mid(w)));
    const bodyIn = (walls) => walls.every((w) => inRect(mid(w)));
    const extOut = (w) => { // the face extSide names is the one away from the rectangle's middle
      const L = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]), n = [-(w.b[1] - w.a[1]) / L, (w.b[0] - w.a[0]) / L], s = w.extSide === 'right' ? -1 : 1, m = mid(w);
      return Math.hypot(m[0] + n[0] * s * 100 - 4000, m[1] + n[1] * s * 100 - 2500) > Math.hypot(m[0] - 4000, m[1] - 2500);
    };
    const onLine = (walls) => walls.every((w) => { const l = locationLine(w), p = [(l.a[0] + l.b[0]) / 2, (l.a[1] + l.b[1]) / 2]; return Math.min(Math.abs(p[0]), Math.abs(p[0] - 8000), Math.abs(p[1]), Math.abs(p[1] - 5000)) < 0.5; });
    const ccw = rect, cw = [rect[0], rect[3], rect[2], rect[1]];
    for (const [name, pts, outSide] of [['anticlockwise', ccw, 'right'], ['clockwise', cw, 'left']]) {
      for (const reference of ['inside', 'outside']) {
        const walls = await drawChain(pts, reference, outSide);
        const ok1 = walls.length === 4 && (reference === 'inside' ? bodyOut(walls) : bodyIn(walls)) && walls.every(extOut) && onLine(walls);
        ok(ok1, name + ', ' + (reference === 'inside' ? 'Inside face' : 'Outside face') + ', Outside on ' + outSide + ' (the outside of the loop): the body ' + (reference === 'inside' ? 'outside' : 'inside') + ' the drawn line, the outside face outside, the location line on the line drawn',
          JSON.stringify(walls.map((w) => [mid(w).map(Math.round), w.extSide, w.justification])));
      }
    }
  }

  // ============================================================================================ FX.884 a surveyor's drawing under the plan
  if (want('fx884')) {
    console.log("== FX.884 a surveyor's drawing under the plan (model-underlay.js)");
    const U = await import(path.join(APP, 'model-underlay.js'));
    const TR = await import(path.join(APP, 'model-trace.js'));
    const { snapPoint } = await import(path.join(APP, 'model-tools.js'));
    const { buildTree, leaves, checkState } = await import(path.join(APP, 'ifc-tree.js'));
    const { Visibility } = await import(path.join(APP, 'ifc-vis.js'));
    const { readDxfModel } = await import(path.join(APP, 'dxf-model.js'));
    const { ModelWriter } = await import(path.join(APP, 'model-write.js'));
    const model = readDxfModel(surveyDxf());
    const u = U.underlayParts(model);
    const E = 530000e3, N = 180000e3;   // the drawing is in meters on a national grid
    ok(u.unitMm === 1000 && u.lines.length === 4 && u.curves.length === 3 && u.points.length === 3, 'read: 4 straight polylines (one inside a block), 3 curves (arc, circle, bulge), 3 points (POINT, circle center, block insert)', JSON.stringify([u.unitMm, u.lines.length, u.curves.length, u.points.length]));
    ok(u.left.text === 1 && u.left.off === 1 && u.cut === 0, 'the text and the line on a layer that is off are counted, not kept', JSON.stringify(u.left));
    const small = U.underlayParts(model, { max: 10 });
    ok(small.cut > 0, 'past the size limit, what is left out is counted (' + small.cut + ')');
    ok(U.insUnitMm(21) > 304.8 && near(U.insUnitMm(21), 304.800609601, 1e-8) && U.insUnitMm(7) === 1e6 && U.insUnitMm(0) === 0 && TR.drawingParts({ header: { INSUNITS: 21 }, blocks: [] }).unitMm === U.insUnitMm(21), 'units: US survey feet and kilometers are not read as millimeters');
    const B = await building();
    const { ed, levels } = B;
    const T = U.shift(-E, -N), mv = (f) => U.placeFlat(T, f);
    ed.modelChange(TR.traceDrawing({ storey: levels[0].guid, walls: [], underlay: { name: 'survey.dxf', units: 'm', lines: u.lines.map(mv), curves: u.curves.map(mv), points: u.points.map((q) => U.place(T, q[0], q[1])) } }));
    const W = () => new ModelWriter(WebIFC, ed.api, ed.mid);
    let ul = TR.readUnderlays(W())[0];
    ok(ul.lines.length === 7 && ul.straight === 4 && ul.points.length === 3, 'kept in the model: 7 polylines (4 straight) and 3 points', JSON.stringify([ul.lines.length, ul.straight, ul.points.length]));
    const index = U.underlayIndex(ul);
    const snap = (p, o = {}) => snapPoint(p, { walls: [], near: index }, { tol: 200, ...o });
    const at = (r, kind, x, y) => r.kind === kind && near(r.p[0], x, 0.5) && near(r.p[1], y, 0.5);
    let r = snap([60, 40]);
    ok(at(r, 'end', 0, 0), 'snaps to a line\'s end', JSON.stringify(r));
    r = snap([10050, 30]);
    ok(at(r, 'mid', 10000, 0), 'snaps to a line\'s middle', JSON.stringify(r));
    r = snap([5000, 90]);
    ok(at(r, 'on', 5000, 0), 'snaps onto a line', JSON.stringify(r));
    r = snap([5030, 5040]);
    ok(at(r, 'end', 5000, 5000), 'snaps to a survey point', JSON.stringify(r));
    r = snap([30040, 5030]);
    ok(at(r, 'end', 30000, 5000), 'snaps to a circle\'s center', JSON.stringify(r));
    r = snap([30000 + 2000 * Math.SQRT1_2 + 20, 5000 + 2000 * Math.SQRT1_2]);
    ok(r.kind === 'on' && near(Math.hypot(r.p[0] - 30000, r.p[1] - 5000), 2000, 3), 'a circle\'s steps are no ends: between its quarters it snaps onto the curve', JSON.stringify(r));
    r = snap([40000 + 3000 * Math.SQRT1_2 + 20, 3000 * Math.SQRT1_2]);
    ok(at(r, 'mid', 40000 + 3000 * Math.SQRT1_2, 3000 * Math.SQRT1_2), 'snaps to an arc\'s middle', JSON.stringify(r));
    r = snap([20000 - 60, 12000 + 50], { from: [20000, 20000], ortho: true });
    ok(near(r.p[0], 20000, 0.5), 'Shift still holds the direction near the drawing', JSON.stringify(r));
    ok(snap([-5000, -5000]).kind === 'free', 'nothing within reach: free');

    // large coordinates, kept where they are: no precision lost, and it can be moved and turned afterwards
    ed.undo();
    ed.modelChange(TR.traceDrawing({ storey: levels[0].guid, walls: [], underlay: { name: 'survey.dxf', units: 'm', lines: u.lines, curves: u.curves, points: u.points } }));
    ul = TR.readUnderlays(W())[0];
    r = snapPoint([E + 40, N - 30], { walls: [], near: U.underlayIndex(ul) }, { tol: 200 });
    ok(r.kind === 'end' && near(r.p[0], E, 0.01) && near(r.p[1], N, 0.01), 'at its own grid coordinates (530 km, 180 km) the corner reads back to 0.01 mm', JSON.stringify(r));
    const back = await openText(new TextDecoder().decode(ed.save()));
    ok(near(TR.readUnderlays(back.w)[0].place.x, 0, 0.01) && near(TR.readUnderlays(back.w)[0].lines[0][0], E, 0.01) && TR.readUnderlays(back.w)[0].points.length === 3, 'saved and reopened: its place and points are read back', JSON.stringify([E, TR.readUnderlays(back.w)[0].place, TR.readUnderlays(back.w)[0].points]));
    ed.modelChange(TR.moveUnderlay(ul.guid, { dx: -E, dy: -N }));
    ed.modelChange(TR.moveUnderlay(ul.guid, { angle: 90, about: [0, 0] }));
    let m = TR.readUnderlays(W())[0];
    const turned = m.points.map((q) => q.map(Math.round).join()).join(' ');
    ok(near(m.place.angle, 90, 1e-6) && turned.includes('-5000,5000'), 'moved to the origin and turned 90°: the survey point 5, 5 is at -5, 5', turned + ' ' + JSON.stringify(m.place));
    saved.survey = ed.save();
    ed.undo(); ed.undo();
    ok(near(TR.readUnderlays(W())[0].lines[0][0], E, 0.01), 'undo: back at its grid coordinates', JSON.stringify(TR.readUnderlays(W())[0].place));
    const c = Math.cos(0.3), sn = Math.sin(0.3);   // a map conversion: the file's origin at E, N, turned 0.3 rad on the grid
    const g = { kind: 'map', matrix: [c / 1000, sn / 1000, 0, 0, -sn / 1000, c / 1000, 0, 0, 0, 0, 0.001, 0, E / 1000, N / 1000, 0, 1], mapUnitM: 1, fileUnitM: 0.001 };
    const M = U.mapPlacement(g, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], [E, N]);
    const p = U.place(M, E + 10000 * c, N + 10000 * sn);
    ok(near(p[0], 10000, 0.01) && near(p[1], 0, 0.01), 'survey coordinates through the map conversion: 10 m along the file\'s X axis lands on X', JSON.stringify(p));

    // shown and hidden from the model tree: the underlay has no mesh
    const ids = TR.underlayIds(ed.api, ed.mid), id = [...ids][0];
    const tree = buildTree({ keyBase: 0, classOf: new Map(), tree: { expressID: 1, type: 'IFCPROJECT', children: [{ expressID: id, type: 'IfcAnnotation', children: [] }] } }, { also: ids });
    const node = tree.byKey.get(id), vis = new Visibility();
    ok(ids.size === 1 && node.geo && leaves(tree.root).join() === String(id) && checkState(node, vis) === 'on', 'the model tree gives the underlay a checkbox that holds a key');
    vis.hide(leaves(node));
    ok(vis.hidden.has(id) && checkState(node, vis) === 'off' && checkState(tree.root, vis) === 'off', 'unticked: hidden, and the box says so');
  }

  // ============================================================================================ DF.23 traced drawing → walls
  if (want('df23')) {
    console.log('== DF.23 from a traced drawing to walls (model-trace.js)');
    const TR = await import(path.join(APP, 'model-trace.js'));
    const { readDxfModel } = await import(path.join(APP, 'dxf-model.js'));
    const { ModelWriter } = await import(path.join(APP, 'model-write.js'));
    const dxf = traceDxf();
    const model = readDxfModel(dxf);
    const parts = TR.drawingParts(model, { unitMm: 1 });
    ok(parts.layers.find((l) => l.name === 'A-WALL')?.segs === 8 && parts.layers.find((l) => l.name === 'A-ANNO')?.segs === 2 && parts.blocks.map((b) => b.name + '×' + b.count).join() === 'DOOR36×1,WIN48×1', 'drawingParts: 8 wall lines on A-WALL, 2 on A-ANNO, the door and window blocks once each');
    ok(parts.layers.find((l) => l.name === 'A-DOOR') === undefined && parts.inserts.find((i) => i.block === 'DOOR36')?.box?.map(Math.round).join() === '1000,100,1900,1000', 'the door\'s block extents placed where it is (1000,100 – 1900,1000)');
    let r = TR.wallsFromLines(parts.segs.get('A-WALL'), { mode: 'pairs', maxT: 400 });
    const key4 = (ws) => ws.map((x) => [x.a, x.b].map((q) => q.map(Math.round).join(',')).sort().join('–')).sort().join(' ');
    ok(r.walls.length === 4 && r.walls.every((x) => near(x.t, 200, 1e-6)) && key4(r.walls) === '0,0–0,4000 0,0–6000,0 0,4000–6000,4000 6000,0–6000,4000' && !r.left.length, 'pairs: four walls 200 thick on the centre lines, their corners run together (0,0 – 6000,4000)', key4(r.walls));
    const inner = [[100, 100, 5900, 100], [5900, 100, 5900, 3900], [5900, 3900, 100, 3900], [100, 3900, 100, 100]];
    r = TR.wallsFromLines(inner, { mode: 'right', t: 200 });
    ok(r.walls.length === 4 && key4(r.walls) === '0,0–0,4000 0,0–6000,0 0,4000–6000,4000 6000,0–6000,4000', 'one face (the inner one), the walls to its right: offset together, mitred at the corners', key4(r.walls));
    r = TR.wallsFromLines([[0, 0, 5000, 0], [5000, 0, 5000, 3000], [0, 0, 5000, 0], [10, 10, 50, 10]], { mode: 'center', t: 150 });
    ok(r.walls.length === 2, 'centre lines: one wall per line, the same line twice once, a 40 mm scrap left out');
    const pw = TR.wallsFromLines(parts.segs.get('A-WALL'), { mode: 'pairs', maxT: 400 }).walls;
    const ops = TR.openingsFromInserts(parts.inserts, { DOOR36: { typeKey: 'door-single' }, WIN48: { typeKey: 'win-casement' } }, pw);
    const dOp = ops.find((o) => o.kind === 'door'), wOp = ops.find((o) => o.kind === 'window');
    ok(ops.length === 2 && near(dOp.width, 900, 1) && near(pw[dOp.wall].a[1] + pw[dOp.wall].b[1], 0, 1) && wOp && near(wOp.width, 1200, 1), 'blocks → a door 900 wide in the south wall, a window 1200 wide', JSON.stringify(ops));
    // a real DWG through BimCraft's own cc-dwg copy: the public kitchen fixture (inches)
    const { readDwg } = await import(path.join(APP, 'dwg/read.js'));
    const kd = TR.drawingParts(readDwg(new Uint8Array(fs.readFileSync(path.join(ROOT, 'fixtures/dwg/kitchen-equipment.dwg')))));
    const kw = kd.layers.find((l) => l.name === 'A-WALL');
    ok(kd.unitMm === 25.4 && kw?.segs >= 4 && kd.blocks.length > 10 && kd.inserts.filter((i) => i.box).length > 100, 'the kitchen DWG (cc-dwg): inches → 25.4 mm, its A-WALL lines (' + kw?.segs + '), ' + kd.blocks.length + ' blocks placed with their extents');
    // into a model, one undo step, with the underlay
    const B = await building();
    const { ed, OPS, levels } = B;
    const underlay = { name: 'traced.dxf', units: 'mm', lines: [...parts.segs.values()].flat().map((q) => [...q]) };
    const n0 = ed.changes.length;
    ed.modelChange(TR.traceDrawing({ storey: levels[0].guid, walls: pw, openings: ops, typeKey: 'ext-2x6', topLevel: levels[1].guid, underlay }), { label: 'From a drawing', verb: 'Made' });
    const snap = OPS.snapshotModel(ed);
    ok(ed.changes.length === n0 + 1 && snap.walls.length === 4 && snap.walls.every((x) => near(x.t, 200, 0.05)) && snap.openings.length === 2 && snap.derived.spaces.length === 1, 'made: one undo step, four 200 mm walls (Exterior 2×6 at 200), a door and a window, the room found');
    const w = new ModelWriter(WebIFC, ed.api, ed.mid);
    let ul = TR.readUnderlays(w);
    ok(ul.length === 1 && ul[0].lines.length === 10 && ul[0].storey === levels[0].id && /IFCANNOTATION\([^;]*'Underlay'/.test(new TextDecoder().decode(ed.save())), 'the drawing stays as an underlay on Level 1 (an IfcAnnotation, its 10 lines)');
    const back = await openText(new TextDecoder().decode(ed.save()));
    ok(TR.readUnderlays(back.w)[0]?.lines.length === 10, 'saved and reopened: the underlay\'s lines are read back');
    saved.trace = ed.save();
    ed.modelChange(TR.removeUnderlays([ul[0].guid]));
    ok(!TR.readUnderlays(new ModelWriter(WebIFC, ed.api, ed.mid)).length && !danglingRefs(new TextDecoder().decode(ed.save())).length, 'the underlay removed; no dangling references');
    ed.undo(); ed.undo();
    ok(OPS.snapshotModel(ed).walls.length === 0 && !TR.readUnderlays(new ModelWriter(WebIFC, ed.api, ed.mid)).length, 'undo: back to the empty level');
  }

  // ============================================================================================ DF.24 CivilCraft's ground
  if (want('df24')) {
    console.log('== DF.24 LandXML surfaces as the ground (res-terrain.js readLandXmlSurfaces)');
    const RT = await import(path.join(APP, 'res-terrain.js'));
    const TIN = await RT.loadTin();
    const { ModelWriter } = await import(path.join(APP, 'model-write.js'));
    // a surface written by CivilCraft's own LandXML writer (civilcraft/dev/landxml.js), in US survey feet
    const pts = [];
    for (let i = 0; i <= 10; i++) for (let j = 0; j <= 8; j++) pts.push({ x: 1000 + i * 10, y: 5000 + j * 10, z: 100 + i * 0.5 + j * 0.25 });
    const sf = TIN.buildSurface({ points: pts, breaklines: [], maxEdge: 0 }).surface;
    const civil = await import(path.join(ROOT, 'public_html/assets/apps/civilcraft/dev/landxml.js'));
    const xml = civil.writeLandXml({ name: 'Civil test', units: 'ft', surfaces: [{ name: 'EG', surface: sf }, { name: 'FG', surface: sf }] });
    const lx = RT.readLandXmlSurfaces(xml);
    const f0 = sf.toFaces();
    ok(lx.unit === 'ftUS' && lx.surfaces.length === 2 && lx.surfaces[0].name === 'EG' && lx.surfaces[0].pts.length === f0.pts.length && lx.surfaces[0].faces.length === f0.faces.length, 'CivilCraft\'s export (USSurveyFoot): two TIN surfaces, EG with every point and triangle (' + lx.surfaces[0]?.pts.length + ' / ' + lx.surfaces[0]?.faces.length + ')');
    const p0 = lx.surfaces[0].pts[0], q0 = f0.pts[0];
    ok(near(p0.x, q0.x, 1e-4) && near(p0.y, q0.y, 1e-4) && near(p0.z, q0.z, 1e-4) && /<P id="1">5000 1000 100<\/P>/.test(xml), '"N E Z": northing first, read as x = easting, y = northing');
    // BimCraft's own export reads back too (metres)
    const own = RT.readLandXmlSurfaces(RT.landXml([{ name: 'Existing ground', surface: sf }], { name: 'x', unit: 'm' }));
    ok(own.unit === 'm' && own.surfaces[0].faces.length === f0.faces.length, 'BimCraft\'s own LandXML export reads back');
    let key = ''; try { RT.readLandXmlSurfaces('<LandXML><Surfaces/></LandXML>'); } catch (e) { key = e.key; }
    ok(key === 'res.err.landxml', 'a LandXML file with no surface: refused (res.err.landxml)');
    ok(RT.readLandXmlSurfaces('<LandXML><Units><Metric linearUnit="millimeter"/></Units><Surfaces><Surface name="A"><Definition surfType="TIN"><Pnts><P id="a">0 0 1</P><P id="b">0 1000 2</P><P id="c">1000 0 3</P><P id="d">1000 1000 4</P></Pnts><Faces><F>a b c</F><F i="1">b d c</F></Faces></Definition></Surface><Surface name="G"><Definition surfType="grid"/></Surface></Surfaces></LandXML>').surfaces[0].faces.length === 1, 'any point ids, an invisible face left out, a grid surface named in the notes');
    // into the model: the ground keeps CivilCraft's own triangles
    const B = await building();
    const { ed } = B;
    const s0 = lx.surfaces[0], mm = 1200 / 3937 * 1000;
    const model = s0.pts.map((p) => ({ x: (p.x - 1050) * mm, y: (p.y - 5040) * mm, z: (p.z - 100) * mm }));
    ed.modelChange(RT.placeTerrain({ source: 'landxml', points: model, faces: s0.faces, unit: 'ftUS', datum: 100, interval: 500 }), { label: 'Terrain' });
    const trn = RT.readTerrain(new ModelWriter(WebIFC, ed.api, ed.mid));
    ok(trn && trn.source === 'landxml' && trn.pts.length === s0.pts.length && trn.faces.length === s0.faces.length, 'placed as the ground: the same points and the same ' + s0.faces.length + ' triangles (not triangulated again)');
    saved.landxml = ed.save();
  }

  // ============================================================================================ DF.21 linked models
  if (want('df21')) {
    console.log('== DF.21 linked models (model-links.js)');
    const LK = await import(path.join(APP, 'model-links.js'));
    const { ModelWriter } = await import(path.join(APP, 'model-write.js'));
    const { readGeoref } = await import(path.join(APP, 'ifc-geo.js'));
    const { apply4, mul4 } = await import(path.join(APP, 'ifc-util.js'));
    const m = LK.pairsMatrix([[[0, 0, 0], [5000, 2000, 300]], [[1000, 0, 0], [5000, 3000, 300]]]);
    const q = apply4(m, 500, 0, 0);
    ok(near(q[0], 5000, 1e-6) && near(q[1], 2500, 1e-6) && near(q[2], 300, 1e-6), 'pairsMatrix: two pairs turn the link 90° and move it (500, 0, 0) → (5000, 2500, 300)');
    const F = mul4([1, 0, 0, 0, 0, 0, -1, 0, 0, 1, 0, 0, 0, 0, 0, 1], [0.001, 0, 0, 0, 0, 0.001, 0, 0, 0, 0, 0.001, 0, -3, 1, 2, 1]);
    const back = LK.fileOfScene(LK.sceneAdjust(m, F), F);
    ok(back.every((v, i) => near(v, m[i], 1e-9)), 'sceneAdjust / fileOfScene: file mm ↔ the scene and back');
    const g = await openText(fixtureIfc({ georef: 'map' }));
    const geo = readGeoref(g.api, g.mid);
    const mm = LK.mapMatrix(geo, geo, 1, 1);
    ok(mm && mm.every((v, i) => near(v, LK.I4[i], 1e-6)), 'mapMatrix: two files on the same map conversion line up as they are');
    ok(LK.mapMatrix(geo, null, 1, 1) === null, 'mapMatrix: one file without a map conversion → null (the link says so)');
    // in a model: the document reference and its placement
    const B = await building();
    const { ed } = B;
    const w = () => new ModelWriter(WebIFC, ed.api, ed.mid);
    const n0 = ed.changes.length;
    ed.modelChange(LK.addLink({ name: 'Structure.ifc', location: 'Structure.ifc', mode: 'file' }), { label: 'Link' });
    let L = LK.readLinks(w());
    let txt = new TextDecoder().decode(ed.save());
    ok(ed.changes.length === n0 + 1 && L.length === 1 && L[0].id === 'link-1' && L[0].name === 'Structure.ifc' && L[0].mode === 'file' && L[0].m.every((v, i) => v === LK.I4[i]), 'a link: one undo step, link-1, shared coordinates');
    ok(/IFCDOCUMENTREFERENCE\('Structure\.ifc','link-1','Structure\.ifc',\$,\$\)/.test(txt) && /IFCRELASSOCIATESDOCUMENT\(/.test(txt) && /'CadCraft_Links'/.test(txt), 'written as IfcDocumentReference + IfcRelAssociatesDocument on the project, its placement in CadCraft_Links');
    ed.modelChange(LK.changeLink('link-1', { mode: 'points', m }));
    L = LK.readLinks(w());
    ok(L[0].mode === 'points' && near(L[0].m[12], m[12], 1e-6), 'placed by points: stored with the link');
    ed.modelChange(LK.addLink({ name: 'MEP.ifc', location: 'MEP.ifc' }));
    ok(LK.readLinks(w()).map((x) => x.id).join() === 'link-1,link-2', 'a second link: link-2');
    const back2 = await openText(new TextDecoder().decode(ed.save()));
    ok(LK.readLinks(back2.w).length === 2 && LK.readLinks(back2.w)[0].mode === 'points', 'saved and reopened: both links with their placements');
    saved.links = ed.save();
    ed.modelChange(LK.removeLink('link-2'));
    txt = new TextDecoder().decode(ed.save());
    ok(LK.readLinks(w()).length === 1 && !/'MEP\.ifc'/.test(txt) && !danglingRefs(txt).length, 'removed: its reference gone; no dangling references');
    ed.undo();
    ok(LK.readLinks(w()).length === 2, 'undo brings it back');
    // MW.322: a look per link and view
    const LL = await import(path.join(APP, 'link-look.js'));
    ok(LK.readLinks(w())[0].look === null, 'MW.322: a link with no default look reads look null (old links)');
    ed.modelChange(LK.changeLink('link-1', { look: { style: 'pale', weights: 'table', table: { wall: 0.5 } } }));
    let d = LK.readLinks(w())[0];
    ok(d.look?.style === 'pale' && d.look.table.wall.cut === 0.5 && d.mode === 'points' && near(d.m[12], m[12], 1e-6), 'MW.322: default look written in the link JSON beside mode and m; placement kept');
    ed.modelChange(LK.changeLink('link-1', { mode: 'file', m: LK.I4 }));
    ok(LK.readLinks(w())[0].look?.style === 'pale', 'MW.322: a change of placement keeps the default look');
    const sec = 'section:' + 'A'.repeat(22), plan = 'plan:' + 'B'.repeat(22);
    ed.modelChange(LL.setLinkLook(plan, 'link-1', { style: 'color', color: '#0000FF', show: true }));
    const lk = LL.readLinkLooks(w());
    ok(lk.get(plan)['link-1'].color === '#0000ff' && !lk.has(sec), 'MW.322: a view entry kept per view key');
    const link1 = LK.readLinks(w())[0];
    ok(LL.lookFor(link1, lk.get(plan)['link-1']).style === 'color' && LL.lookFor(link1, lk.get(sec)?.['link-1']).style === 'pale' && LL.lookFor({}, null).style === 'asis', 'MW.322: the view entry wins over the default; no default = as is');
    const back3 = await openText(new TextDecoder().decode(ed.save()));
    ok(LL.readLinkLooks(back3.w).get(plan)['link-1'].style === 'color' && LK.readLinks(back3.w)[0].look.style === 'pale', 'MW.322: saved and reopened: the default and the per-view look are kept');
    ed.modelChange(LL.setLinkLook(plan, 'link-1', null));
    ok(!LL.readLinkLooks(w()).has(plan), 'MW.322: the view entry removed');
    ok(LL.kindOfClass('IfcWallStandardCase') === 'wall' && LL.kindOfClass('IfcSlab') === 'slab' && LL.kindOfClass('IfcBeam') === 'column' && LL.kindOfClass('IfcWindow') === 'door' && LL.kindOfClass('IfcStair') === 'stair' && LL.kindOfClass('IfcDuctSegment') === 'service' && LL.kindOfClass('IfcSpace') === 'other', 'MW.322: weight table kinds by IFC class');
    const tl = LL.cleanLook({ style: 'asis', weights: 'table', table: { wall: { cut: 0.5, view: 0.25 }, slab: 9, bogus: 1 } });
    ok(LL.penOf(tl, 'wall', true).mm === 0.5 && LL.penOf(tl, 'wall', false).mm === 0.25 && LL.penOf(tl, 'column', true).mm === null && tl.table.slab.cut === 2 && !tl.table.bogus, 'MW.322: the weight table, cut and view; clamped; unknown kinds dropped');
    ok(LL.penOf(LL.cleanLook({ style: 'pen', pen: 0.13, color: '#0000ff' }), 'door', true).mm === 0.13 && LL.penOf(LL.cleanLook({ style: 'pen', pen: 0.13, color: '#0000ff' }), 'door', true).color === '#0000ff', 'MW.322: one color and one pen for every line');
    ok(LL.paleMix('#000000', '#ffffff', 0.7) === '#b3b3b3' && LL.paleMix('#336699', '#ffffff', 0) === '#336699', 'MW.322: the pale mix toward the paper');
    ok(LL.cleanLook('x') === null && LL.cleanLook({ style: 'zzz', color: 'red' }).style === 'asis', 'MW.322: a bad look is refused or made as is');
  }

  // ============================================================================================ DF.19 views the BIM way
  if (want('df19')) {
    console.log('== DF.19 views the BIM way (views-model.js, model-plan.js planCut, res-sheets.js composeSheet)');
    const V = await import(path.join(APP, 'views-model.js'));
    const { planCut } = await import(path.join(APP, 'model-plan.js'));
    const RS = await import(path.join(APP, 'res-sheets.js'));
    const { ModelWriter } = await import(path.join(APP, 'model-write.js'));
    // the plan cut with a view range: a box from 1500 to 2000 (above the cut), one from 0 to 500 (below), one through the cut
    const box = (x, z0, z1) => { const P = [], I = []; for (const z of [z0, z1]) for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 1]]) P.push(x + a * 500, b * 500, z); for (const [a, b, c] of [[0, 1, 2], [0, 2, 3], [4, 6, 5], [4, 7, 6], [0, 4, 5], [0, 5, 1], [1, 5, 6], [1, 6, 2], [2, 6, 7], [2, 7, 3], [3, 7, 4], [3, 4, 0]]) I.push(a, b, c); return { P, I }; };
    const parts = [box(0, 1500, 2000), box(1000, 0, 500), box(2000, 0, 2500)];
    const P = [], I = [], E = { ids: [], t0: [], tn: [], v0: [], vn: [] };
    parts.forEach((b, k) => { const v0 = P.length / 3; E.ids.push(10 + k); E.t0.push(I.length / 3); E.tn.push(b.I.length / 3); E.v0.push(v0); E.vn.push(b.P.length / 3); P.push(...b.P); I.push(...b.I.map((i) => i + v0)); });
    const model = { batches: [{ storey: 1, positions: Float32Array.from(P), indices: Uint32Array.from(I), elems: E }] };
    const I4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    let c = planCut(model, { M: I4, storey: 1, cutZ: 1200 });
    ok(c.cut.has(12) && c.below.has(11) && !c.below.has(10) && !c.above.size, 'no top: the box through the cut is cut, the low one drawn below, the high one left out');
    c = planCut(model, { M: I4, storey: 1, cutZ: 1200, top: 3000 });
    ok(c.above.has(10) && c.above.get(10).length > 0 && c.below.has(11), 'top 3000: the box between the cut and the top comes back as "above" (drawn dashed)');
    c = planCut(model, { M: I4, storey: 1, cutZ: 1200, top: 1800 });
    ok(c.above.has(10), 'top 1800: a box starting at 1500 still counts (it starts under the top)', JSON.stringify([...c.above.keys()]));
    c = planCut(model, { M: I4, storey: 1, cutZ: 1200, top: 1400 });
    ok(!c.above.has(10), 'top 1400: the box starting at 1500 is above the top: left out');
    c = planCut(model, { M: I4, storey: 1, cutZ: 1200, bottom: 1000, depth: 50 });
    ok(!c.below.has(11) && c.cut.has(12), 'bottom 1000 (depth 50): the box under 950 is no longer drawn');
    c = planCut(model, { M: I4, storey: 1, cutZ: 2200 });
    ok(c.cut.has(12) && c.below.has(10) && c.below.has(11), 'cut at 2200: both lower boxes below it');

    // in a model: a plan's range, templates, sheets — each one undo step, all in the IFC
    const B = await building();
    const { ed, levels } = B;
    const w = () => new ModelWriter(WebIFC, ed.api, ed.mid);
    const [L1, L2] = levels;
    let n0 = ed.changes.length;
    ed.modelChange(V.setPlanView(L1.guid, { cut: 1500, top: 2700, bottom: 0, depth: 100, hiddenClasses: ['IfcFurniture', 'bad class'], hiddenGuids: ['0abc'] }), { label: 'Range' });
    let pv = V.readPlanViews(w()).get(L1.id);
    ok(ed.changes.length === n0 + 1 && pv && pv.cut === 1500 && pv.top === 2700 && pv.depth === 100 && pv.hiddenClasses.join() === 'IfcFurniture' && pv.hiddenGuids.join() === '0abc', 'a plan\'s view range: one undo step; cut 1500, top 2700, depth 100, furniture hidden (a non-class dropped), one element hidden', JSON.stringify(pv));
    let txt = new TextDecoder().decode(ed.save());
    ok(/'CadCraft_PlanView'/.test(txt) && /IFCPROPERTYSINGLEVALUE\('Cut',\$,IFCLENGTHMEASURE\(1500\.?\)/.test(txt), 'written on the level as CadCraft_PlanView (Cut an IfcLengthMeasure)');
    let eff = V.effectiveView(pv, [], L1.height);
    ok(eff.cut === 1500 && eff.top === 2700 && eff.hiddenClasses.has('IfcFurniture') && eff.hiddenGuids.has('0abc') && eff.template === '', 'effectiveView: its own settings');
    ok(V.effectiveView({ ...pv, top: 0 }, [], 3200).top === 3200, 'top 0 = the level\'s height');
    let refused = '';
    try { ed.modelChange(V.setPlanView(L1.guid, { cut: 3000, top: 2700 })); } catch (e) { refused = e.key || e.message; }
    ok(refused === 'model.err.vr.order' && V.readPlanViews(w()).get(L1.id).cut === 1500, 'a cut above the top: refused (model.err.vr.order), nothing changed');
    // templates
    n0 = ed.changes.length;
    ed.modelChange(V.saveTemplate({ name: '  Furniture   plan ', cut: 1100, top: 0, bottom: 0, depth: 50, hidden: ['IfcSpace'] }));
    let T = V.readTemplates(w());
    ok(ed.changes.length === n0 + 1 && T.length === 1 && T[0].name === 'Furniture plan' && T[0].cut === 1100 && T[0].hidden.join() === 'IfcSpace', 'a view template: one undo step, its name tidied', JSON.stringify(T));
    refused = '';
    try { ed.modelChange(V.saveTemplate({ name: 'Furniture plan', cut: 1200 })); } catch (e) { refused = e.key; }
    ok(refused === 'model.err.vr.name', 'a second template of that name: refused');
    ed.modelChange(V.setPlanView(L2.guid, { template: 'Furniture plan' }));
    eff = V.effectiveView(V.readPlanViews(w()).get(L2.id), V.readTemplates(w()), L2.height);
    ok(eff.template === 'Furniture plan' && eff.cut === 1100 && eff.hiddenClasses.has('IfcSpace') && !eff.hiddenClasses.has('IfcFurniture'), 'a plan using it takes its cut and categories');
    refused = '';
    try { ed.modelChange(V.setPlanView(L2.guid, { template: 'Nope' })); } catch (e) { refused = e.key; }
    ok(refused === 'model.err.vr.template', 'a template that is not there: refused');
    ed.modelChange(V.saveTemplate({ name: 'Furnished', cut: 1000, hidden: [] }, 'Furniture plan'));
    pv = V.readPlanViews(w()).get(L2.id);
    ok(V.readTemplates(w()).map((x) => x.name).join() === 'Furnished' && pv.template === 'Furnished', 'renamed: the plan using it follows the new name');
    ed.modelChange(V.deleteTemplate('Furnished'));
    pv = V.readPlanViews(w()).get(L2.id);
    ok(!V.readTemplates(w()).length && pv.template === '' && pv.cut === 1000, 'deleted: the plan keeps its settings as its own');
    ed.undo();
    ok(V.readTemplates(w()).length === 1 && V.readPlanViews(w()).get(L2.id).template === 'Furnished', 'undo brings the template back, the plan using it again');
    // sheets
    n0 = ed.changes.length;
    const spec = { number: 'A-501', title: 'Plan and doors', paper: 'tabloid', views: [{ kind: 'plan', ref: L1.guid, x: 150, y: 150, ratio: 50 }, { kind: 'schedule', ref: 'doors', x: 330, y: 160, ratio: 0 }, { kind: 'bogus', ref: 'x', x: 0, y: 0 }] };
    ed.modelChange(V.saveSheet(spec));
    let S = V.readSheets(w());
    ok(ed.changes.length === n0 + 1 && S.length === 1 && S[0].id === 'sheet-1' && S[0].number === 'A-501' && S[0].views.length === 2 && S[0].views[0].ratio === 50, 'a sheet of your own: one undo step, sheet-1, two views kept (an unknown kind dropped)', JSON.stringify(S));
    ed.modelChange(V.saveSheet({ ...S[0], title: 'Ground floor' }));
    ed.modelChange(V.saveSheet({ number: 'A-502', title: 'Second', views: [] }));
    S = V.readSheets(w());
    ok(S.length === 2 && S[0].title === 'Ground floor' && S[1].id === 'sheet-2', 'saved again under its id; a second sheet is sheet-2, sorted by number');
    txt = new TextDecoder().decode(ed.save());
    ok(/'CadCraft_Sheets'/.test(txt) && /'CadCraft_ViewTemplates'/.test(txt) && !danglingRefs(txt).length, 'sheets and templates on the project as CadCraft_Sheets / CadCraft_ViewTemplates; no dangling references');
    saved.views = ed.save();
    const re = await openText(new TextDecoder().decode(saved.views));
    ok(V.readSheets(re.w).length === 2 && V.readTemplates(re.w).length === 1 && V.readPlanViews(re.w).size === 2, 'saved and reopened: both sheets, the template and both plans\' settings');
    ed.modelChange(V.deleteSheet('sheet-2'));
    ok(V.readSheets(w()).length === 1, 'a sheet deleted');
    // composing a sheet from the model's drawings
    const input = { plans: [{ ref: L1.guid, title: 'Level 1 plan', scene: { walls: [{ poly: [[0, 0], [6000, 0], [6000, 4000], [0, 4000]] }] } }], elevations: [], sections: [],
      schedules: [{ ref: 'doors', title: 'Door schedule', head: ['Mark', 'Width'], rows: [['D1', '900'], ['D2', '800']], total: null }] };
    const sh = RS.composeSheet(spec, input, { paper: 'tabloid', units: 'mm', project: 'Test' });
    const pl = sh.views.find((v) => v.kind === 'plan'), sc = sh.views.find((v) => v.kind === 'schedule');
    ok(pl && pl.ratio === 50 && near((pl.box[0] + pl.box[2]) / 2, 150, 1e-6) && near((pl.box[1] + pl.box[3]) / 2, 150, 1e-6) && pl.label === '1:50', 'composeSheet: the plan at 1:50, centred where it was put', JSON.stringify(pl));
    ok(near(pl.box[2] - pl.box[0], (6000 + 2 * (6000 * 0.03 + 300)) / 50, 1e-6), 'its size on the sheet = the plan (with its margin) at 1:50');
    ok(sc && near(sc.box[2] - sc.box[0], 130, 1e-9) && sh.items.some((it) => it.t === 'text' && it.s === 'D2'), 'the door schedule drawn as a table');
    const auto = RS.composeSheet({ ...spec, views: [{ kind: 'plan', ref: L1.guid, x: 200, y: 140, ratio: 0 }] }, input, { paper: 'tabloid', units: 'mm' });
    ok(auto.views[0].ratio >= 50 && (auto.views[0].box[2] - auto.views[0].box[0]) <= 431.8 / 3 + 1e-6, 'scale 0: the largest standard scale that fits a third of the sheet (' + auto.views[0].label + ')');
    const gone = RS.composeSheet({ ...spec, views: [{ kind: 'plan', ref: 'deleted-level', x: 1, y: 1 }] }, input, { units: 'mm' });
    ok(gone.missing.join() === '0' && !gone.views.length, 'a view whose level is gone: listed as missing, nothing drawn');
    const pdf = RS.setPdf([sh], { paper: 'tabloid', title: 'Test' });
    ok(new TextDecoder().decode(pdf.slice(0, 8)).startsWith('%PDF-1.4') && /A-501/.test(new TextDecoder('latin1').decode(pdf)), 'the sheet as a PDF page with its number in the title block');
    ok(RS.scalesFor('mm').some((x) => x.ratio === 100 && x.label === '1:100') && RS.scalesFor('ftin')[3].label === '1/4" = 1\'-0"', 'scalesFor: the standard scales the sheet editor offers');
    console.log('== EG.56 Arrange for me (res-sheets.js arrangeSheet)');
    const sq = (w, h) => ({ walls: [{ poly: [[0, 0], [w, 0], [w, h], [0, h]] }] });
    const in3 = { plans: [{ ref: 'p1', title: 'Level 1', scene: sq(12000, 8000) }, { ref: 'p2', title: 'Level 2', scene: sq(12000, 8000) }, { ref: 'p3', title: 'Roof', scene: sq(6000, 5000) }], elevations: [], sections: [], schedules: input.schedules };
    const spec3 = { number: 'A-101', title: 'Plans', views: [{ kind: 'plan', ref: 'p1', x: 1, y: 1 }, { kind: 'plan', ref: 'p2', x: 1, y: 1 }, { kind: 'plan', ref: 'p3', x: 1, y: 1 }, { kind: 'schedule', ref: 'doors', x: 1, y: 1 }] };
    const ar = RS.arrangeSheet(spec3, in3, { paper: 'tabloid', units: 'mm' });
    ok(ar.fits && ar.views.length === 4 && ar.views.filter((v) => v.kind !== 'schedule').every((v) => v.ratio === ar.ratio), 'one common scale for the drawn views (' + ar.label + '), the schedule keeps 0');
    const done = RS.composeSheet({ ...spec3, views: ar.views }, in3, { paper: 'tabloid', units: 'mm' });
    const bx = done.views.map((v) => v.box);
    ok(bx.length === 4 && bx.every((b) => b[0] >= 10 && b[2] <= 431.8 - 10 && b[1] >= 28 && b[3] <= 279.4 - 10), 'every view is inside the sheet frame and above the title block');
    const hit = (p, q) => p[0] < q[2] && q[0] < p[2] && p[1] < q[3] && q[1] < p[3];
    ok(bx.every((p, i) => bx.every((q, k) => i === k || !hit(p, q))), 'no two views overlap');
    ok(ar.ratio >= 50 && RS.scalesFor('mm').some((x) => x.ratio === ar.ratio), 'a standard scale, not larger than 1:50');
    const tiny = RS.arrangeSheet({ ...spec3, views: [{ kind: 'plan', ref: 'p1', x: 0, y: 0 }, { kind: 'plan', ref: 'p2', x: 0, y: 0 }].concat(Array.from({ length: 6 }, () => ({ kind: 'plan', ref: 'p1', x: 0, y: 0 }))) }, { ...in3, plans: [{ ref: 'p1', title: 'Big', scene: sq(200000, 150000) }, { ref: 'p2', title: 'Big 2', scene: sq(200000, 150000) }] }, { paper: 'letter', units: 'mm' });
    ok(tiny.fits === false && tiny.views.length === 8, 'views too big for the paper: it says it does not fit, and drops nothing');
    ok(RS.arrangeSheet({ views: [] }, in3, { units: 'mm' }).views.length === 0, 'an empty sheet arranges to an empty sheet');
  }

  // ============================================================================================ MW.255 redo, recent steps, trim / extend, align
  if (want('mw255')) {
    console.log('== MW.255 assistant tools: redo, steps_recent, walls_trim_extend, walls_align (installAgents through host.js\'s dispatcher)');
    const AG = await import(path.join(APP, 'agents.js'));
    const { createDispatcher } = await import(path.join(APP, 'host.js'));
    const OPS = await import(path.join(APP, 'model-ops.js'));
    const WT = await import(path.join(APP, 'wall-tools.js'));
    const { ModelWriter } = await import(path.join(APP, 'model-write.js'));
    const { ed } = await building();
    let rb = null;   // what installAgents configures for previews
    const d = createDispatcher({ server: { name: 'bimcraft', title: 'BimCraft', version: 'test' }, allowed: () => ['read', 'edit'], rollback: { available: () => !!rb, begin: (c) => rb.begin(c), rollback: (tk, c) => rb.rollback(tk, c) } });
    const had = { window: globalThis.window, document: globalThis.document };
    globalThis.window ??= {}; globalThis.document ??= { addEventListener() {} };
    AG.installAgents({ extend: () => ({ ed: () => ed, S: {}, commit: (run, o) => ed.modelChange(run, { label: o.label }), host: {} }) },
      { control: { configure: (o) => { if (o.rollback) rb = o.rollback; }, tool: (def) => d.tool(def), list: () => d.list() }, model: () => ({ keyBase: 0 }), selection: () => [], select() {}, undo: async () => { ed.undo(); }, redo: async () => { ed.redo(); }, busy: () => null });
    if (had.window === undefined) delete globalThis.window;
    if (had.document === undefined) delete globalThis.document;
    const call = async (name, a = {}) => { const r = await d.call(name, a); return { r, v: r.structuredContent, text: r.content?.[0]?.text || '' }; };
    const wall = (g) => OPS.snapshotModel(ed).walls.find((w) => w.guid === g);
    const near = (p, q, e = 0.01) => Math.abs(p[0] - q[0]) < e && Math.abs(p[1] - q[1]) < e;

    let x = await call('walls_add', { points: [[0, 0], [6000, 0]] });
    const south = x.v.walls[0];
    x = await call('steps_recent');
    ok(x.v.done.length === 1 && x.v.done[0].label === 'Assistant: add 1 wall' && x.v.done[0].by === 'assistant' && x.v.redo.length === 0, 'steps_recent lists the step', x.text);
    await call('undo');
    x = await call('steps_recent');
    ok(!wall(south) && x.v.done.length === 0 && x.v.redo[0]?.label === 'Assistant: add 1 wall', 'after undo it is listed as one redo can put back', x.text);
    x = await call('redo');
    ok(!x.r.isError && x.v.redone.length === 1 && !!wall(south), 'redo: the wall is back', x.text);
    x = await call('redo');
    ok(!x.r.isError && x.v.redone.length === 0, 'nothing left to redo: an empty answer', x.text);
    ed.modelChange(OPS.drawWalls({ storey: OPS.snapshotModel(ed).levels[0].guid, segs: [{ a: [9000, 0], b: [9000, 2000] }], typeKey: 'ext-2x6', height: 3000 }), { label: 'Wall' });
    ed.undo();
    x = await call('redo');
    ok(x.r.isError && /any: true/.test(x.text), 'the person\'s undone step is not redone without any: true', x.text);
    x = await call('redo', { any: true });
    ok(!x.r.isError && x.v.redone[0] === 'Wall', 'with any: true it is', x.text);

    // a T that stops short
    x = await call('walls_add', { points: [[3000, 3000], [3000, 600]] });
    const stem = x.v.walls[0];
    let n = ed.changes.length;
    x = await call('walls_trim_extend', { wall: stem, to: south, preview: true });
    ok(!x.r.isError && x.v.would?.by_mm === 600 && near(wall(stem).b, [3000, 600]) && ed.changes.length === n && ed.undone.length === 0, 'a preview says what would happen, changes nothing and leaves nothing to redo', x.text);
    x = await call('walls_add', { points: [[0, -3000], [2000, -3000]], preview: true });
    ok(!x.r.isError && ed.changes.length === n && ed.undone.length === 0, 'the same for walls_add (its answer has no undo field)', x.text);
    x = await call('walls_trim_extend', { wall: stem, to: south, end: 'a' });
    ok(x.r.isError && /only end b/.test(x.text) && ed.changes.length === n, 'asking for the far end of a short wall: refused, naming the end that reaches', x.text);
    x = await call('walls_trim_extend', { wall: stem, to: south });
    ok(!x.r.isError && x.v.changed && x.v.end === 'b' && x.v.action === 'extended' && x.v.by_mm === 600 && near(wall(stem).b, [3000, 0]) && ed.changes.length === n + 1, 'walls_trim_extend: extended 600 mm to the other wall, one undo step', x.text);
    x = await call('walls_trim_extend', { wall: stem, to: south });
    ok(!x.r.isError && x.v.changed === false && ed.changes.length === n + 1, 'again: it already meets, no step', x.text);
    await call('undo');
    ok(near(wall(stem).b, [3000, 600]), 'one undo restores it', JSON.stringify(wall(stem)?.b));
    // a crossing wall is trimmed at the end asked for
    x = await call('wall_change', { guid: stem, b: [3000, -800] });
    x = await call('walls_trim_extend', { wall: stem, to: south, end: 'b' });
    ok(!x.r.isError && x.v.action === 'trimmed' && x.v.by_mm === 800 && near(wall(stem).b, [3000, 0]) && near(wall(stem).a, [3000, 3000]), 'a crossing wall: the part at end b is cut off', x.text);
    x = await call('walls_trim_extend', { wall: stem, to: stem });
    ok(x.r.isError, 'a wall to itself: refused', x.text);

    // align: a wall whose face is 50 mm off a grid line
    x = await call('grid_add', { origin: [0, 8000], v: { count: 1 } });
    const w = new ModelWriter(ed.W, ed.api, ed.mid);
    const { readGrids, toPlan } = await import(path.join(APP, 'model-grids.js'));
    const lv = OPS.snapshotModel(ed).levels[0];
    const axis = toPlan(w, lv.id, readGrids(w))[0].axes.find((q) => q.tag === 'A'), gy = axis.a[1];
    const t = wall(south).t;
    x = await call('walls_add', { points: [[0, gy - 50 - t / 2], [4000, gy - 50 - t / 2]] });
    const top = x.v.walls[0];
    n = ed.changes.length;
    x = await call('walls_align', { wall: top, face: 'near', grid: axis.tag, lock: true });
    const nowY = wall(top).a[1];
    ok(!x.r.isError && x.v.changed && x.v.face === 'left' && x.v.moved_mm === 50 && x.v.locked && Math.abs(nowY + t / 2 - gy) < 0.01 && ed.changes.length === n + 1, 'walls_align: its face moved 50 mm onto the grid line, locked, one undo step', x.text + ' y=' + nowY + ' gy=' + gy);
    const holds = () => WT.readHolds(new ModelWriter(ed.W, ed.api, ed.mid));
    ok(holds().length === 1 && holds()[0].wall === top && holds()[0].to.grid === axis.tag && holds()[0].ref === 'left', 'the lock is recorded as Align and lock records it', JSON.stringify(holds()));
    await call('undo');
    ok(holds().length === 0 && Math.abs(wall(top).a[1] - (gy - 50 - t / 2)) < 0.01, 'one undo takes back the move and the lock');
    x = await call('walls_align', { wall: top, face: 'center', to_wall: south, to_face: 'center' });
    ok(!x.r.isError && !x.v.locked && Math.abs(wall(top).a[1] - wall(south).a[1]) < 0.01, 'onto another wall\'s center line, no lock', x.text);
    x = await call('walls_align', { wall: top, face: 'near' });
    ok(x.r.isError && /one reference/.test(x.text), 'no reference: refused', x.text);
    x = await call('walls_align', { wall: stem, face: 'near', grid: axis.tag });
    ok(x.r.isError && /not parallel/.test(x.text), 'a wall across the grid line: refused (not parallel)', x.text);
    x = await call('app_info');
    ok(x.v.regulations?.addon === 'off', 'app_info says the regulations add-on is off', x.text);
  }

  // ============================================================================================ DF.25 assistant tools
  if (want('df25')) {
    console.log('== DF.25 assistant tools (agents.js through host.js\'s dispatcher)');
    const AG = await import(path.join(APP, 'agents.js'));
    const { createDispatcher } = await import(path.join(APP, 'host.js'));
    const B = await building();
    const { ed } = B;
    let allowed = ['read'];
    const d = createDispatcher({ server: { name: 'bimcraft', title: 'BimCraft', version: 'test' }, allowed: () => allowed });
    for (const def of AG.modelTools({ ed: () => ed, apply: async (label, op) => ed.modelChange(op, { label: 'Assistant: ' + label }) })) d.tool(def);
    const call = async (name, a = {}) => { const r = await d.call(name, a); return { r, v: r.structuredContent, text: r.content?.[0]?.text || '' }; };
    { const have = d.list().map((x) => x.name); ok(['model_describe', 'walls_list', 'wall_types_list'].every((n) => have.includes(n)) && !have.includes('walls_add') && !have.includes('walls_swap_type') && d.list().every((x) => x.annotations?.readOnlyHint !== false), 'read only: model_describe and walls_list are listed, no edit tool is (finding elements stays bim-agent.js\'s elements_find; 0.8: the read tools of bim_PART_2 and mep_PART_2 are there too)'); }
    let x = await call('walls_add', { points: [[0, 0], [6000, 0]] });
    ok(x.r.isError && /edit permission/.test(x.text) && ed.changes.length === 0, 'walls_add refused without edit; nothing changes');
    allowed = ['read', 'edit'];
    ok(['walls_add', 'opening_add', 'floor_add', 'levels_add', 'grid_add', 'element_set', 'elements_delete', 'elements_move', 'wall_change', 'walls_swap_type', 'opening_change', 'phase_set', 'furniture_add', 'massing_add'].every((n) => d.list().some((x) => x.name === n)), 'with edit: the Draw, AS.5 and 0.8 edit tools are listed (' + d.list().length + ' tools in all)');
    x = await call('model_describe');
    ok(x.v.units === 'mm' && x.v.levels.length === 2 && x.v.levels[0].name === 'Level 1' && x.v.walls.count === 0 && x.v.types.walls.includes('ext-2x6') && x.v.types.doors.includes('door-single'), 'model_describe: two levels, no walls, the types the edit tools take');
    x = await call('walls_add', { points: [[0, 0], [6000, 0], [6000, 4000], [0, 4000]], closed: true, type: 'ext-2x6' });
    ok(!x.r.isError && x.v.walls.length === 4 && ed.changes.length === 1 && ed.changes[0].label === 'Assistant: add 4 walls', 'walls_add closed: four walls, one undo step "Assistant: add 4 walls"', x.text);
    x = await call('model_describe');
    ok(x.v.walls.count === 4 && x.v.rooms.length === 1 && x.v.rooms[0].area > 20 && x.v.rooms[0].area < 24, 'they close a room (' + x.v.rooms[0]?.area + ' m²)');
    x = await call('walls_list', { level: 'level 1' });
    const south = x.v.walls.find((w) => w.a[1] === 0 && w.b[1] === 0);
    ok(x.v.walls.length === 4 && south && south.length === 6000 && south.height === 3000, 'walls_list (level by name, any case): the south wall 6000 long, up to Level 2 (3000)', JSON.stringify(south));
    x = await call('opening_add', { wall: south.guid, kind: 'door' });
    ok(!x.r.isError && x.v.door && ed.changes.at(-1).label === 'Assistant: add a door', 'opening_add: a single door in the middle of the south wall', x.text);
    x = await call('opening_add', { wall: south.guid, kind: 'window', type: 'door-single' });
    ok(x.r.isError && /door type, not a window/.test(x.text), 'a door type asked for as a window: refused');
    x = await call('opening_add', { wall: south.guid, kind: 'window', width: 7000 });
    ok(x.r.isError && ed.changes.length === 2, 'a window wider than the wall: refused with the model\'s reason, nothing changed', x.text);
    x = await call('opening_add', { wall: south.guid, kind: 'window', offset: 500, width: 1200 });
    ok(!x.r.isError && x.v.window, 'a window 500 from the wall\'s start');
    x = await call('walls_list');
    ok(x.v.walls.find((w) => w.guid === south.guid).openings.length === 2, 'walls_list shows the door and the window in the south wall');
    x = await call('floor_add', { level: 'Level 2', points: [[0, 0], [8000, 0], [8000, 5000], [0, 5000]], kind: 'wood' });
    ok(!x.r.isError && x.v.floor && x.v.level === 'Level 2', 'floor_add: a floor of any outline on Level 2', x.text);
    x = await call('floor_add', { points: [[0, 0], [1000, 1000], [1000, 0], [0, 1000]] });
    ok(x.r.isError && ed.changes.length === 4, 'a crossing outline: refused (nothing changed)', x.text);
    x = await call('levels_add', { elevations: [6000, 9000] });
    ok(!x.r.isError && x.v.levels.length === 4 && x.v.levels.at(-1).elevation === 9000, 'levels_add: levels at 6000 and 9000');
    x = await call('grid_add', { u: { count: 3, spacing: 3000 }, v: { count: 2, spacing: 4000 } });
    ok(!x.r.isError && x.v.lines.join() === '1,2,3,A,B', 'grid_add: lines 1, 2, 3 by A, B', x.text);
    x = await call('model_describe');
    ok(x.v.walls.count === 4 && x.v.doors === 1 && x.v.windows === 1 && x.v.floorsByOutline === 1 && x.v.levels.length === 4 && x.v.grids.join() === '1,2,3,A,B', 'model_describe after it all: 4 walls, a door, a window, a floor, 4 levels, grid 1–3 × A–B', JSON.stringify(x.v).slice(0, 300));
    x = await call('walls_add', { level: 'Basement', points: [[0, 0], [1, 1]] });
    ok(x.r.isError && /No level "Basement"/.test(x.text), 'a level that is not there: refused, naming the levels');
    ok(ed.changes.every((c) => c.label.startsWith('Assistant: ')) && ed.changes.length === 6, 'every edit was one undo step labelled "Assistant: …" (6)');
    ed.undo();
    x = await call('grid_add', { u: { count: 1 } });
    ok(!x.r.isError && x.v.lines.includes('1') && !x.v.lines.includes('3') && !x.v.lines.includes('B'), 'undo took the grid back (only the new one-line grid now)', x.text);
    const txt = new TextDecoder().decode(ed.save());
    ok(/IFCWALL/.test(txt) && /IFCDOOR\(/.test(txt) && /IFCWINDOW\(/.test(txt) && /IFCGRID\(/.test(txt) && !danglingRefs(txt).length, 'saved: walls, door, window, grid in the IFC; no dangling references');
    saved.agents = ed.save();

    // the headless core (CLI / MCP server): the same tools on a model by handle, IFC edits written to a file in its folder
    const os = await import('node:os');
    const HT = await import(path.join(ROOT, 'tools/cli/headless/tools.mjs'));
    const { createDispatcher: core } = await import(path.join(ROOT, 'tools/mcp/core.mjs'));
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bim-agents-'));
    const env = HT.createEnv({ roots: [dir] });
    let hAllowed = ['read'];
    const h = core({ server: { name: 'cadcraft-mcp', version: 'test' }, allowed: () => hAllowed });
    for (const tl of HT.headlessTools(env)) h.tool(tl);
    const hc = async (name, a = {}) => { const r = await h.call(name, a); return { r, v: r.structuredContent, text: r.content?.[0]?.text || '' }; };
    ok(['ifc_new', 'walls_add', 'opening_add', 'floor_add', 'levels_add', 'grid_add', 'ifc_save'].every((n) => !h.list().some((tl) => tl.name === n)) && h.list().some((tl) => tl.name === 'model_describe'), 'headless, read only: the BimCraft edit tools are not listed; model_describe is');
    hAllowed = ['read', 'edit', 'save'];
    x = await hc('ifc_new', { name: 'Agent house', levels: 2, height: 2800 });
    const doc = x.v?.doc;
    ok(!x.r.isError && /^d\d+$/.test(doc) && x.v.storeys.length === 2, 'ifc_new: a new building with two levels, handle ' + doc, x.text);
    x = await hc('walls_add', { doc, points: [[0, 0], [5000, 0], [5000, 4000], [0, 4000]], closed: true });
    const wl = await hc('walls_list', { doc });
    ok(!x.r.isError && x.v.walls.length === 4 && wl.v.walls.length === 4 && wl.v.walls[0].height === 2800, 'walls_add / walls_list on the handle: four walls up to the level above (2800)', x.text);
    x = await hc('opening_add', { doc, wall: wl.v.walls[0].guid, kind: 'door' });
    ok(!x.r.isError && x.v.door, 'opening_add: a door', x.text);
    x = await hc('ifc_query', { doc, class: 'IfcWall' });
    ok(x.v.total === 4, 'ifc_query sees the new walls (the index follows the edits)', JSON.stringify(x.v).slice(0, 200));
    x = await hc('undo', { doc });
    ok(!x.r.isError && x.v.undone.join() === 'Assistant: add a door', 'undo on an IFC handle: the door (an "Assistant:" step)', x.text);
    x = await hc('ifc_save', { doc });
    ok(x.r.isError && /no file yet/.test(x.text), 'ifc_save without a path on a new building: refused');
    x = await hc('ifc_save', { doc, path: 'agent-house.ifc' });
    ok(!x.r.isError && fs.existsSync(path.join(dir, 'agent-house.ifc')), 'ifc_save: written inside the allowed folder', x.text);
    const back = await openText(fs.readFileSync(path.join(dir, 'agent-house.ifc'), 'utf8'));
    const { readWalls } = await import(path.join(APP, 'model-walls.js'));
    ok(readWalls(back.w).length === 4 && !ids(back.api, back.mid, 'IFCDOOR').length, 'reopened: the four walls, no door (undone)');
    x = await hc('ifc_save', { doc, path: '../outside.ifc' });
    ok(x.r.isError && !fs.existsSync(path.join(dir, '..', 'outside.ifc')), 'a path outside the allowed folder: refused');
    saved.agentsHeadless = fs.readFileSync(path.join(dir, 'agent-house.ifc'));
    fs.rmSync(dir, { recursive: true, force: true });
  }

  // ======================================================================================== IfcOpenShell validation
  if (Object.keys(saved).length) {
    const py = [path.join(ROOT, 'tools/detailcraft-test/venv/bin/python'), path.join(ROOT, 'tools/bimcraft-test/venv/bin/python')].find((p) => fs.existsSync(p));
    if (!py) console.log('  --   no venv with ifcopenshell: schema validation skipped');
    else {
      const { execFileSync } = await import('node:child_process');
      const os = await import('node:os');
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bim-draw06-'));
      const files = Object.entries(saved).map(([k, b]) => { const f = path.join(dir, k + '.ifc'); fs.writeFileSync(f, b); return f; });
      let out = '';
      try { out = execFileSync(py, ['-I', path.join(ROOT, 'tools/bimcraft-test/ifc_validate.py'), ...files], { encoding: 'utf8' }); } catch (e) { out = String(e.stdout || ''); }
      const res = out.trim().split('\n').filter(Boolean).map((l) => JSON.parse(l));
      ok(res.length === files.length && res.every((r) => r.errors === 0), 'IfcOpenShell finds no schema errors in ' + res.map((r) => path.basename(r.file) + ' (' + r.errors + ')').join(', ') + (res.some((r) => r.errors) ? ': ' + res.flatMap((r) => r.first).slice(0, 3).join(' | ') : ''));
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }

  console.log(`\n${good} passed, ${bad} failed`);
  return bad ? 1 : 0;
}

/** A traced plan of our own as DXF R12 text (mm): a 6 × 4 m room drawn with both faces of 200 mm walls on A-WALL, a door
 *  block (leaf + swing) and a window block on the walls, two annotation lines on A-ANNO. */
export function traceDxf() {
  const out = [];
  const g = (code, v) => out.push(String(code), String(v));
  const line = (layer, x1, y1, x2, y2) => { g(0, 'LINE'); g(8, layer); g(10, x1); g(20, y1); g(30, 0); g(11, x2); g(21, y2); g(31, 0); };
  const arc = (layer, x, y, r, a0, a1) => { g(0, 'ARC'); g(8, layer); g(10, x); g(20, y); g(30, 0); g(40, r); g(50, a0); g(51, a1); };
  const insert = (layer, name, x, y, rot) => { g(0, 'INSERT'); g(8, layer); g(2, name); g(10, x); g(20, y); g(30, 0); g(50, rot); };
  g(0, 'SECTION'); g(2, 'HEADER'); g(9, '$ACADVER'); g(1, 'AC1009'); g(9, '$INSUNITS'); g(70, 4); g(0, 'ENDSEC');
  g(0, 'SECTION'); g(2, 'BLOCKS');
  g(0, 'BLOCK'); g(8, '0'); g(2, 'DOOR36'); g(70, 0); g(10, 0); g(20, 0); g(30, 0); g(3, 'DOOR36');
  line('0', 0, 0, 0, 900); arc('0', 0, 0, 900, 0, 90); line('0', 0, 0, 900, 0);
  g(0, 'ENDBLK'); g(8, '0');
  g(0, 'BLOCK'); g(8, '0'); g(2, 'WIN48'); g(70, 0); g(10, 0); g(20, 0); g(30, 0); g(3, 'WIN48');
  line('0', -600, -75, 600, -75); line('0', 600, -75, 600, 75); line('0', 600, 75, -600, 75); line('0', -600, 75, -600, -75);
  g(0, 'ENDBLK'); g(8, '0');
  g(0, 'ENDSEC');
  g(0, 'SECTION'); g(2, 'ENTITIES');
  const o = [[-100, -100], [6100, -100], [6100, 4100], [-100, 4100]], i = [[100, 100], [5900, 100], [5900, 3900], [100, 3900]];
  for (const P of [o, i]) for (let k = 0; k < 4; k++) line('A-WALL', P[k][0], P[k][1], P[(k + 1) % 4][0], P[(k + 1) % 4][1]);
  insert('A-DOOR', 'DOOR36', 1000, 100, 0);
  insert('A-GLAZ', 'WIN48', 6000, 2000, 90);
  line('A-ANNO', 0, -1500, 6000, -1500); line('A-ANNO', 0, -1600, 0, -1400);
  g(0, 'ENDSEC'); g(0, 'EOF');
  return out.join('\n') + '\n';
}

/** A surveyor's drawing in meters on a national grid: lines, a point, an arc, a circle, a bulged polyline, a block with a base point, a text, a layer that is off. */
export function surveyDxf(E = 530000, N = 180000) {
  const out = [];
  const g = (code, v) => out.push(String(code), String(v));
  const at = (x, y) => { g(10, E + x); g(20, N + y); g(30, 0); };
  const line = (layer, x1, y1, x2, y2) => { g(0, 'LINE'); g(8, layer); at(x1, y1); g(11, E + x2); g(21, N + y2); g(31, 0); };
  g(0, 'SECTION'); g(2, 'HEADER'); g(9, '$ACADVER'); g(1, 'AC1015'); g(9, '$INSUNITS'); g(70, 6); g(0, 'ENDSEC');
  g(0, 'SECTION'); g(2, 'TABLES'); g(0, 'TABLE'); g(2, 'LAYER'); g(70, 1); g(0, 'LAYER'); g(2, 'HIDDEN'); g(70, 0); g(62, -7); g(6, 'CONTINUOUS'); g(0, 'ENDTAB'); g(0, 'ENDSEC');
  g(0, 'SECTION'); g(2, 'BLOCKS');
  g(0, 'BLOCK'); g(8, '0'); g(2, 'PEG'); g(70, 0); g(10, 1); g(20, 1); g(30, 0); g(3, 'PEG');
  g(0, 'LINE'); g(8, '0'); g(10, 1); g(20, 1); g(30, 0); g(11, 2); g(21, 1); g(31, 0);
  g(0, 'ENDBLK'); g(8, '0');
  g(0, 'ENDSEC');
  g(0, 'SECTION'); g(2, 'ENTITIES');
  line('BOUNDARY', 0, 0, 20, 0); line('BOUNDARY', 20, 0, 20, 15); line('HIDDEN', 0, 30, 5, 30);
  g(0, 'LWPOLYLINE'); g(8, 'BUILDING'); g(90, 3); g(70, 0); g(10, E); g(20, N + 15); g(10, E); g(20, N + 8); g(42, 1); g(10, E); g(20, N + 4);
  g(0, 'POINT'); g(8, 'LEVELS'); at(5, 5);
  g(0, 'ARC'); g(8, 'KERB'); at(40, 0); g(40, 3); g(50, 0); g(51, 90);
  g(0, 'CIRCLE'); g(8, 'TREES'); at(30, 5); g(40, 2);
  g(0, 'INSERT'); g(8, 'STATIONS'); g(2, 'PEG'); at(12, 22); g(50, 90);
  g(0, 'TEXT'); g(8, 'LEVELS'); at(5, 6); g(40, 0.25); g(1, '12.45');
  g(0, 'ENDSEC'); g(0, 'EOF');
  return out.join('\n') + '\n';
}
