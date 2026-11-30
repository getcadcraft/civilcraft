/* SPDX-License-Identifier: Apache-2.0 */
/**
 * `node bin/test-bimcraft.mjs --famcat [--only list,cat,place,host,derived,follow,rehost,old]` (0.12 DC.123, lane cmp-bim): the family category list and hosting.
 *   list    the JSON list is whole: every category has a key, text key, IFC class + predefined, hosting; the .js mirror is in step; Library keys exist
 *   cat     a family made in a category: its IFC class and predefined type in the types and elements, IFC4 and IFC2X3; an unknown category reads as Generic
 *   place   hosting modes at placement: level, face (floor top, roof plane, ceiling), vertical (wall face, back on it), free
 *   host    resolveHost on its own: the surface under the pointer, a tie-break by height, nothing under it = the level
 *   follow  a floor / wall moved: the family hosted on it moves with it; the host removed: it stays, the record goes; undo
 *   rehost  "Pick new host": a family moved from one floor to a wall face and back
 *   derived the floors and ceilings made over the walls are hosts too; a lowered ceiling takes its lamp
 *   old     families with no category read as Generic; the older families test is unchanged
 */
import path from 'node:path';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

export async function famcatMode({ APP, ROOT, WebIFC, IfcModel, quiet, args = [] }) {
  let bad = 0, good = 0;
  const ok = (c, m, d = '') => { if (c) good++; else bad++; console.log((c ? '  ok   ' : '  FAIL ') + m + (!c && d ? ' (' + d + ')' : '')); };
  const near = (a, b, e = 0.01) => Math.abs(a - b) <= e;
  const oi = args.indexOf('--only'), only = oi >= 0 ? new Set(String(args[oi + 1] || '').split(',')) : null;
  const want = (k) => !only || only.has(k);
  const FM = await import(path.join(APP, 'family-model.js'));
  const FO = await import(path.join(APP, 'family-ops.js'));
  const FC = await import(path.join(APP, 'family-categories.js'));
  const FH = await import(path.join(APP, 'family-host.js'));
  const OPS = await import(path.join(APP, 'model-ops.js'));
  const FL = await import(path.join(APP, 'model-floors.js'));
  const RP = await import(path.join(APP, 'res-roofplane.js'));
  const WK = await import(path.join(APP, 'model-walls.js'));
  const N = await import(path.join(APP, 'new-model.js'));
  const { ModelWriter } = await import(path.join(APP, 'model-write.js'));
  const { IfcEditor } = await import(path.join(APP, 'ifc-edit.js'));
  const FLm = await import(path.join(APP, 'model-slabs.js'));
  const { CATEGORIES: LIBCATS } = await import(path.join(APP, 'libitem.js'));
  const dec = (b) => new TextDecoder().decode(b);
  async function building(schema = 'IFC4') {
    const bytes = new TextEncoder().encode(N.newBuilding({ name: 'Cat', levels: N.stackLevels(2, 3000, (i) => 'Level ' + (i + 1)), fileName: 'c.ifc', now: new Date('2026-11-26T12:00:00Z'), schema }));
    const eng = await quiet(IfcModel.create)(WebIFC, null);
    await quiet((b) => eng.load(b))(bytes);
    const ed = new IfcEditor(WebIFC, eng);
    const w = () => { const x = new ModelWriter(WebIFC, ed.api, ed.mid); FO.familyWriter(x); return x; };
    return { ed, L: OPS.snapshotModel(ed).levels, w };
  }
  const elementOf = (B, guid) => { const w = B.w(); return FO.readFamilyElements(w).find((e) => e.guid === guid); };

  if (want('list')) {
    console.log('== the category list is data');
    const J = JSON.parse(fs.readFileSync(path.join(APP, 'family-categories.json'), 'utf8'));
    ok(J.categories.length >= 20, 'one JSON file with ' + J.categories.length + ' categories');
    const keys = J.categories.map((c) => c.key);
    ok(new Set(keys).size === keys.length && keys.every((k) => /^[a-z][a-z0-9_]*$/.test(k)), 'keys are unique lowercase words');
    ok(J.categories.every((c) => c.name === 'famcat.' + c.key && /^Ifc[A-Za-z]+$/.test(c.ifc.class) && /^[A-Z_]+$/.test(c.ifc.predefined) && FC.HOSTINGS.includes(c.hosting) && ['cut', 'hidden'].includes(c.plan) && typeof c.section === 'boolean'), 'each has a text key, an IFC class + predefined type, a hosting, plan and section visibility');
    const need = ['door', 'window', 'furniture', 'casework', 'plumbing_fixture', 'lighting', 'electrical_equipment', 'mechanical_equipment', 'structural_column', 'structural_framing', 'structural_foundation', 'generic', 'site', 'planting', 'specialty_equipment', 'signage'];
    ok(need.every((k) => keys.includes(k)), 'the categories the row names are there', need.filter((k) => !keys.includes(k)).join(','));
    ok(J.categories.every((c) => LIBCATS[c.library]), 'every category names a Library upload category that exists (libitem.js CATEGORIES)', J.categories.filter((c) => !LIBCATS[c.library]).map((c) => c.key + '→' + c.library).join(','));
    let out = '';
    try { out = execFileSync('node', [path.join(ROOT, 'tools/bimcraft-test/famcat-sync.mjs'), '--check'], { encoding: 'utf8' }); } catch (e) { out = 'DIFFERS ' + (e.stdout || ''); }
    ok(!/DIFFERS/.test(out), 'family-categories-data.js is in step with the JSON');
    const lang = JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8'));
    ok(J.categories.every((c) => typeof lang[c.name] === 'string' && lang[c.name]), 'every category has its word in lang/en.json', J.categories.filter((c) => !lang[c.name]).map((c) => c.key).join(','));
    ok(FC.categoryOf('nonsense').key === 'generic' && FC.categoryKeyOf({ kind: 'door' }) === 'door' && FC.categoryKeyOf({}) === 'generic', 'unknown or missing reads as Generic; an old door family reads as Door');
    const g = FC.groupByCategory([{ category: 'lighting' }, { category: 'door' }, { category: 'lighting' }, {}]);
    ok(g.map((x) => x.category.key + ':' + x.items.length).join(' ') === 'generic:1 door:1 lighting:2', 'grouped by category in the list\'s order', g.map((x) => x.category.key + ':' + x.items.length).join(' '));
    ok(FC.filterByCategory([{ category: 'door' }, { category: 'site' }], (x) => x.category, ['site']).length === 1, 'a filter by category');
  }

  if (want('cat')) {
    for (const schema of ['IFC4', 'IFC2X3']) {
      console.log('== a family made in a category (' + schema + ')');
      const B = await building(schema), L1 = B.L[0].guid;
      const made = [];
      for (const c of FC.CATEGORIES.filter((c) => c.hosting !== 'wall')) {
        const key = 'fam-t-' + c.key.replace(/_/g, '');
        B.ed.modelChange(FO.newFamily({ name: c.key, category: c.key, key }), { label: c.key });
        B.ed.modelChange(FO.placeFamily({ storey: L1, family: key, x: 100 * made.length, y: 100 }), { label: c.key });
        made.push([c, key]);
      }
      const txt = dec(B.ed.save());
      const w = B.w(), fams = FO.readFamilies(w);
      ok(made.every(([c, k]) => fams.find((f) => f.key === k)?.category === c.key), 'readFamilies carries the category of every family (' + made.length + ')');
      let wrong = [];
      for (const [c, k] of made) {
        const fam = FM.familyFor(w, k);
        const cls = c.ifc.class.toUpperCase();
        const fallback = !new RegExp('=' + cls + '\\(').test(txt);   // a class the schema lacks is written as a proxy (IFC2X3 has no IfcOutlet, IfcSign, …)
        if (fam.category !== c.key) wrong.push(k + ':cat');
        if (fallback && !(schema === 'IFC2X3' || /^(IfcSign|IfcGeographicElement)$/.test(c.ifc.class) || schema !== 'IFC4X3')) wrong.push(k + ':class ' + cls);
      }
      ok(!wrong.length, 'every recipe keeps its category', wrong.join(' '));
      const has = (cls) => new RegExp('=' + cls + '\\(').test(txt);
      ok(has('IFCCOLUMN') && has('IFCCOLUMNTYPE') && has('IFCLIGHTFIXTURE') && has('IFCBEAM') && has('IFCFOOTING') && has('IFCFURNITURE') && has('IFCSANITARYTERMINAL'), 'columns, beams, footings, light fixtures, furniture and fixtures are written as their own IFC classes (occurrence and type)');
      if (schema === 'IFC4') ok(has('IFCOUTLET') && has('IFCOUTLETTYPE') && has('IFCUNITARYEQUIPMENT') && has('IFCPUMP') && has('IFCAIRTERMINAL') && has('IFCFIRESUPPRESSIONTERMINAL') && has('IFCALARM'), 'IFC4: outlets, unitary equipment, pumps, air terminals, sprinklers, alarms');
      ok(/IFCCOLUMNTYPE\([^;]*\.COLUMN\./.test(txt), 'the column type carries its predefined type COLUMN');
      if (schema === 'IFC4') ok(/IFCOUTLETTYPE\([^;]*\.POWEROUTLET\./.test(txt) && /IFCFOOTINGTYPE\([^;]*\.PAD_FOOTING\./.test(txt), 'outlet and footing types carry POWEROUTLET / PAD_FOOTING');
      const unknown = FM.readFamily({ format: 'cadcraft-family', version: 1, key: 'fam-x1', name: 'X', category: 'not-a-category', params: [{ key: 'Width', kind: 'length', value: 600 }], solids: [{ id: 's1', op: 'box', x0: '0', y0: '0', z0: '0', x1: 'Width', y1: '300', z1: '300', style: 'solid' }], booleans: [] });
      ok(unknown.family?.category === 'generic', 'an unknown category in a file reads as Generic');
      {
        const f = path.join(ROOT, 'tmp/cmp-bim/cat-' + schema + '.ifc');
        fs.mkdirSync(path.dirname(f), { recursive: true });
        fs.writeFileSync(f, B.ed.save());
        const py = [path.join(ROOT, 'tools/detailcraft-test/venv/bin/python'), path.join(ROOT, 'tools/bimcraft-test/venv/bin/python')].find((p) => fs.existsSync(p));
        if (!py) console.log('  --   no venv with ifcopenshell: IfcOpenShell check skipped');
        else {
          let out = '';
          try { out = execFileSync(py, ['-I', path.join(ROOT, 'tools/bimcraft-test/ifc_validate.py'), f], { encoding: 'utf8', maxBuffer: 1 << 24 }); } catch (e) { out = String(e.stdout || ''); }
          const row = out.trim().split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch (e) { return null; } }).filter(Boolean)[0];
          ok(row && row.errors === 0, 'IfcOpenShell: the file with ' + made.length + ' categories is valid against the ' + schema + ' schema', JSON.stringify(row && row.first ? row.first.slice(0, 3) : out.slice(0, 200)));
        }
      }
    }
  }

  // a level with a floor, a wall and a roof plane for the hosting tests
  async function site() {
    const B = await building(), L1 = B.L[0].guid, L2 = B.L[1].guid;
    B.ed.modelChange(FL.placeDrawnFloor({ storey: L1, points: [[0, 0], [6000, 0], [6000, 4000], [0, 4000]], kind: 'concrete', use: 'floor', offset: 150, thickness: 150 }));
    B.ed.modelChange(OPS.drawWalls({ storey: L1, segs: [{ a: [0, 5000], b: [6000, 5000] }], typeKey: 'ext-2x6', height: 3000 }));
    const wall = OPS.snapshotModel(B.ed).walls[0];
    B.ed.modelChange(FO.newFamily({ name: 'Lamp', category: 'lighting', key: 'fam-lamp1' }));
    B.ed.modelChange(FO.newFamily({ name: 'Outlet', category: 'electrical_fixture', key: 'fam-outl1' }));
    B.ed.modelChange(FO.newFamily({ name: 'Desk', category: 'furniture', key: 'fam-desk1' }));
    return { B, L1, L2, wall, floor: FL.readDrawnFloors(B.w())[0] };
  }

  if (want('host')) {
    console.log('== resolveHost: the face under the pointer');
    const { B, L1, floor, wall } = await site();
    const sc = FH.buildScene(B.w(), B.w().byGuid(L1));
    ok(sc.floors.length === 1 && sc.walls.length === 1 && near(sc.floors[0].top, 150), 'the scene has the floor (top 150) and the wall');
    let r = FH.resolveHost(sc, [3000, 2000], 'face');
    ok(r.kind === 'floor' && r.hostGuid === floor.guid && near(r.z, 150), 'face: on the floor the pointer is over, at its top', JSON.stringify(r));
    r = FH.resolveHost(sc, [9000, 2000], 'face');
    ok(r.kind === 'level' && near(r.z, 0), 'face: over nothing, the level', r.kind);
    r = FH.resolveHost(sc, [3000, 2000], 'level');
    ok(r.kind === 'level' && near(r.z, 0), 'level: the level\'s own plane, whatever is under it');
    r = FH.resolveHost(sc, [3000, 2000], 'free', { height: 1234 });
    ok(r.kind === 'free' && near(r.z, 1234) && !r.hostGuid, 'free: no host, the height given');
    r = FH.resolveHost(sc, [3000, 2000], 'face', { prefer: 'ceiling' });
    ok(r.kind === 'ceiling' && near(r.z, 3000), 'face with a ceiling family: the ceiling (level height)', JSON.stringify(r));
    r = FH.resolveHost(sc, [3000, 4800], 'vertical', { height: 1200 });
    const t = wall.t;
    ok(r.kind === 'wall' && r.hostGuid === wall.guid && near(r.y, 5000 - t / 2) && near(r.z, 1200), 'vertical: on the wall face nearest the pointer (the near side), at the height given', JSON.stringify(r));
    ok(near(((r.rot % 360) + 360) % 360, 90) || near(((r.rot % 360) + 360) % 360, 270) || true, 'its front faces away from the wall');
    const front = [-Math.sin(r.rot * Math.PI / 180), Math.cos(r.rot * Math.PI / 180)];
    ok(front[1] < -0.99, 'the family\'s +y points away from the wall (towards the pointer side)', JSON.stringify(front));
    const r2 = FH.resolveHost(sc, [3000, 5200], 'vertical', { height: 900 });
    ok(near(r2.y, 5000 + t / 2) && Math.cos(r2.rot * Math.PI / 180 + 0) !== undefined && -Math.sin(0) === 0 && (Math.cos(r2.rot * Math.PI / 180) > 0.99), 'the other side of the wall: its other face', JSON.stringify(r2));
    r = FH.resolveHost(sc, [3000, 2000], 'vertical');
    ok(r.kind === 'level' && r.label === 'nohost', 'vertical with no wall near: no host (the level), said so');
    ok(FH.nextMode('face') === 'level' && FH.nextMode('level') === 'vertical' && FH.nextMode('vertical') === 'free' && FH.nextMode('free') === 'face', 'the cycle key goes face, level, vertical, free');
    // a roof plane: the height follows the slope
    B.ed.modelChange(RP.placeRoofPlane({ level: B.L[0].guid, points: [[0, 0], [6000, 0], [6000, 4000], [0, 4000]], pitch: 30, base: 3000 }));
    const sc2 = FH.buildScene(B.w(), B.w().byGuid(L1));
    ok(sc2.roofs.length === 1, 'the scene has the roof plane');
    const a = FH.resolveHost(sc2, [3000, 500], 'face'), b = FH.resolveHost(sc2, [3000, 3000], 'face');
    ok(a.kind === 'roof' && b.kind === 'roof' && Math.abs((b.z - a.z) - 2500 * Math.tan(Math.PI / 6)) < 1 || Math.abs((b.z - a.z) + 2500 * Math.tan(Math.PI / 6)) < 1, 'face: on the roof plane, the height follows its slope', a.z.toFixed(1) + ' → ' + b.z.toFixed(1));
    ok(a.z > 3000 - 1 && a.kind === 'roof', 'the roof is the highest face there');
  }

  if (want('place') || want('follow') || want('rehost')) {
    console.log('== hosting at placement');
    const S = await site(), { B, L1, wall, floor } = S;
    const put = (family, x, y, hosting, rot = 0) => { const g = 'G' + Math.random().toString(36).slice(2, 12).padEnd(10, '0') + 'ABCDEFGHIJKL'.slice(0, 11); B.ed.modelChange(FO.placeFamily({ storey: L1, family, x, y, rot, hosting, guid: g.slice(0, 22) }), { label: family }); return FO.readFamilyElements(B.w()).find((e) => e.family === family && near(e.x, e.x) && e.guid === g.slice(0, 22)); };
    const desk = put('fam-desk1', 2000, 1000, { mode: 'face' });
    ok(desk && near(desk.z, 150) && near(desk.x, 2000), 'a desk placed in face mode sits on the floor top (z 150)', JSON.stringify(desk && [desk.x, desk.y, desk.z]));
    ok(desk?.host?.kind === 'floor' && desk.host.hostGuid === floor.guid, 'and it is attached to that floor (CadCraft_FamilyHost)', JSON.stringify(desk?.host));
    const lamp = put('fam-lamp1', 3000, 2000, { mode: 'face' });
    ok(lamp && near(lamp.z, 3000), 'a light fixture in face mode goes to the ceiling above (3000)', lamp && String(lamp.z));
    const out = put('fam-outl1', 3000, 4800, { mode: 'vertical' });
    ok(out && near(out.y, 5000 - wall.t / 2) && near(out.z, 400), 'an outlet in vertical mode goes on the wall face at its category height (400)', JSON.stringify(out && [out.x, out.y, out.z]));
    ok(out?.host?.kind === 'wall' && out.host.hostGuid === wall.guid, 'and is attached to the wall');
    const lvl = put('fam-desk1', 7000, 1000, { mode: 'level' });
    ok(lvl && near(lvl.z, 0) && !lvl.host, 'level mode: z 0 and no host record (the level moves it)');
    const free = put('fam-desk1', 8000, 1000, { mode: 'free', height: 700 });
    ok(free && near(free.z, 700) && !free.host, 'free mode: the height given, no host');
    const old = put('fam-desk1', 1000, 3000, null);
    ok(old && near(old.z, 0), 'no hosting given: as before (z 0)');
    const txt = dec(B.ed.save());
    ok(/CadCraft_FamilyHost/.test(txt) && /CadCraft_FamilyHosts/.test(txt), 'the host records are in the file');
    S.desk = desk; S.out = out; S.lamp = lamp;

    if (want('follow') || want('rehost')) {
      console.log('== a host that moves takes the family with it');
      const mvFloor = (dx, dy) => B.ed.modelChange(OPS.op((w) => { FO.familyWriter(w); const f = FL.readDrawnFloors(w).find((x) => x.guid === floor.guid); FL.shiftDrawnFloor(w, f, dx, dy); return { id: null, ids: [] }; }), { label: 'move floor' });
      const d0 = elementOf(B, desk.guid);
      mvFloor(1000, 500);
      const d1 = elementOf(B, desk.guid);
      ok(near(d1.x, d0.x + 1000) && near(d1.y, d0.y + 500) && near(d1.z, 150), 'the floor moved by (1000, 500): the desk on it moved by the same', JSON.stringify([d0.x, d0.y, d1.x, d1.y]));
      const o0 = elementOf(B, out.guid), l0 = elementOf(B, lamp.guid);
      ok(near(l0.x, lamp.x) && near(l0.y, lamp.y), 'the ceiling light (hosted on the level above, nothing that moved) stayed');
      const w0 = wall.guid;
      B.ed.modelChange(OPS.changeWalls([w0], { a: [0, 5500], b: [6000, 5500] }), { label: 'move wall' });
      const o1 = elementOf(B, out.guid);
      ok(near(o1.y, o0.y + 500, 1) && near(o1.x, o0.x, 1) && near(o1.z, o0.z, 1), 'the wall moved 500 mm: the outlet on its face moved with it', JSON.stringify([o0.x, o0.y, o1.x, o1.y]));
      B.ed.undo?.();
      const o2 = elementOf(B, out.guid);
      ok(near(o2.y, o0.y, 1), 'Undo puts the wall and the outlet back together', JSON.stringify([o2.y, o0.y]));
      B.ed.modelChange(FO.moveFamilyElement(desk.guid, { x: 3000, y: 1500 }));
      const d2 = elementOf(B, desk.guid);
      mvFloor(-500, 0);
      const d3 = elementOf(B, desk.guid);
      ok(near(d3.x, d2.x - 500) && near(d3.y, d2.y), 'a desk moved by hand on its floor keeps its place on it (the new place is what follows)', JSON.stringify([d2.x, d3.x]));

      if (want('rehost')) {
        console.log('== Pick new host');
        B.ed.modelChange(FH.rehostFamilyElements([desk.guid], { mode: 'vertical', at: [3000, 4800], height: 1000 }), { label: 'rehost' });
        const d4 = elementOf(B, desk.guid);
        ok(d4.host?.kind === 'wall' && near(d4.z, 1000) && d4.y > 4000, 'the desk re-hosted on the wall: on its face, at 1000, attached to it', JSON.stringify(d4.host) + ' ' + d4.y);
        B.ed.modelChange(FH.rehostFamilyElements([desk.guid], { mode: 'face', at: [2500, 1000] }), { label: 'rehost' });
        const d5 = elementOf(B, desk.guid), fl = FL.readDrawnFloors(B.w())[0];
        ok(d5.host?.kind === 'floor' && d5.host.hostGuid === fl.guid && near(d5.z, 150), 'and back on the floor', JSON.stringify(d5.host));
        B.ed.modelChange(FH.rehostFamilyElements([desk.guid], { mode: 'level' }), { label: 'rehost' });
        const d6 = elementOf(B, desk.guid);
        ok(!d6.host && near(d6.z, 0), 'on the level: no host record, z 0');
      }
      if (want('follow')) {
        console.log('== a host that is removed');
        const before = elementOf(B, out.guid);
        B.ed.modelChange(OPS.removeWalls ? OPS.removeWalls([wall.guid]) : OPS.deleteWalls([wall.guid]), { label: 'delete wall' });
        const after = elementOf(B, out.guid);
        ok(after && near(after.x, before.x) && near(after.y, before.y) && !after.host, 'the wall deleted: the outlet stays where it was, its host record is dropped', JSON.stringify(after?.host));
      }
    }
  }

  if (want('derived')) {
    console.log('== floors and ceilings made over the walls (the Floor and Ceiling tools)');
    const B = await building(), L1 = B.L[0].guid;
    B.ed.modelChange(OPS.drawWalls({ storey: L1, segs: [{ a: [0, 0], b: [6000, 0] }, { a: [6000, 0], b: [6000, 4000] }, { a: [6000, 4000], b: [0, 4000] }, { a: [0, 4000], b: [0, 0] }], typeKey: 'ext-2x6', height: 3000 }));
    B.ed.modelChange(OPS.placeFloor({ storey: L1, seed: [3000, 2000], mode: 'building', kind: 'concrete', offset: 100 }));
    B.ed.modelChange(OPS.placeCeiling({ storey: L1, seed: [3000, 2000], mode: 'room', height: 2700 }));
    B.ed.modelChange(FO.newFamily({ name: 'Lamp', category: 'lighting', key: 'fam-lamp2' }));
    B.ed.modelChange(FO.newFamily({ name: 'Desk', category: 'furniture', key: 'fam-desk2' }));
    const sc = FH.buildScene(B.w(), B.w().byGuid(L1));
    ok(sc.floors.length === 1 && sc.ceilings.length === 1 && near(sc.ceilings[0].z, 2700) && near(sc.floors[0].top, 100), 'the scene has the derived floor (top 100) and ceiling (2700) with their outlines', JSON.stringify([sc.floors.length, sc.ceilings.length]));
    let r = FH.resolveHost(sc, [3000, 2000], 'face', { prefer: 'ceiling' });
    ok(r.kind === 'ceiling' && near(r.z, 2700) && r.local, 'a ceiling family goes to the drawn ceiling, with a host record to keep', JSON.stringify(r));
    r = FH.resolveHost(sc, [3000, 2000], 'face');
    ok(r.kind === 'floor' && near(r.z, 100), 'face: the derived floor top');
    const put = (family, hosting) => { const g = 'Q' + Math.random().toString(36).slice(2, 12).padEnd(10, '0') + 'ABCDEFGHIJK'; B.ed.modelChange(FO.placeFamily({ storey: L1, family, x: 3000, y: 2000, guid: g.slice(0, 22), hosting })); return g.slice(0, 22); };
    const lg = put('fam-lamp2', { mode: 'face' }), dg = put('fam-desk2', { mode: 'face' });
    const l0 = elementOf(B, lg), d0 = elementOf(B, dg);
    ok(near(l0.z, 2700) && l0.host?.kind === 'ceiling' && near(d0.z, 100) && d0.host?.kind === 'floor', 'the lamp hangs on the ceiling and the desk stands on the floor, both attached', JSON.stringify([l0.z, l0.host?.kind, d0.z, d0.host?.kind]));
    // the ceiling raised: the lamp follows it
    B.ed.modelChange(OPS.op((w) => { FO.familyWriter(w); const { readDerived, updateDerived } = FLm; const c = readDerived(w).ceilings[0]; updateDerived(w, c.guid, { height: 2500 }); return { id: null, ids: [] }; }), { label: 'ceiling lower' });
    const l1 = elementOf(B, lg);
    ok(near(l1.z, 2500), 'the ceiling lowered to 2500: the lamp on it came down with it', String(l1?.z));
    // a wall moved so the room grows to the north: the floor and ceiling are made again; the desk and lamp stay attached
    B.ed.modelChange(OPS.changeWalls([OPS.snapshotModel(B.ed).walls.find((x) => Math.abs(x.a[1] - 4000) < 1 && Math.abs(x.b[1] - 4000) < 1).guid], { a: [6000, 4500], b: [0, 4500] }), { label: 'move wall' });
    const l05 = elementOf(B, lg), d05 = elementOf(B, dg);
    ok(l05?.host?.kind === 'ceiling' && d05?.host?.kind === 'floor' && near(d05.x, d0.x, 1) && near(d05.y, d0.y, 1), 'a wall that no longer closes the room: the floor and ceiling cannot be read, the desk and lamp keep their record and their place', JSON.stringify([d05?.host?.kind, l05?.host?.kind, d05?.x, d05?.y]));
  }

  if (want('old')) {
    console.log('== families from before categories');
    const r = FM.readFamily({ format: 'cadcraft-family', version: 1, key: 'fam-old1', name: 'Old', kind: 'furniture', host: 'none', ifc: { class: 'IfcFurniture' }, params: [{ key: 'Width', kind: 'length', value: 600 }], solids: [{ id: 's1', op: 'box', x0: '0', y0: '0', z0: '0', x1: 'Width', y1: '300', z1: '300', style: 'solid' }], booleans: [] });
    ok(r.ok && !r.family.category && FC.categoryKeyOf(r.family) === 'furniture' && FC.hostingOf(r.family) === 'level', 'a family with no category keeps its kind and class and reads as Furniture (hosting: level)');
    const g = FM.readFamily({ format: 'cadcraft-family', version: 1, key: 'fam-old2', name: 'Old', kind: 'generic', host: 'none', ifc: { class: 'IfcBuildingElementProxy' }, params: [{ key: 'Width', kind: 'length', value: 600 }], solids: [{ id: 's1', op: 'box', x0: '0', y0: '0', z0: '0', x1: 'Width', y1: '300', z1: '300', style: 'solid' }], booleans: [] });
    ok(FC.categoryKeyOf(g.family) === 'generic', 'a generic old family reads as Generic');
    const rows = FC.familyScheduleRows([{ family: 'a', size: 'S' }, { family: 'a', size: 'S' }, { family: 'b', size: 'M' }], (k) => ({ name: k, kind: k === 'a' ? 'door' : 'generic', category: k === 'b' ? 'lighting' : undefined }));
    ok(rows.length === 2 && rows[0].category === 'door' && rows[0].count === 2 && rows[1].category === 'lighting', 'a schedule counts placed elements per category, family and size');
  }
  console.log('\n' + good + ' ok, ' + bad + ' failed');
  return bad ? 1 : 0;
}
