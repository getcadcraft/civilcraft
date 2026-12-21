#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-cam-materials.mjs — PartCraft's cutting materials of your own (cam-materials.js; 0.16 MW.1038): the reader's limits, the file,
 * merge, the store on a fake storage, materialOf, speeds with a key and with a record (flat mill, drill, HSS tool, lathe tool), and the
 * part file (written only when used, an older build reads the base, a part without it saves the same).
 *   node tools/partcraft-test/test-cam-materials.mjs [--verbose]
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEV = path.join(HERE, '../../public_html/assets/apps/partcraft/dev/');

export async function runCamMaterialTests({ ok, section, near }) {
  const M = await import(DEV + 'cam-materials.js');
  const T = await import(DEV + 'cam-tools.js');
  const C = await import(DEV + 'cam.js');
  const mem = () => { const o = {}; return { getItem: (k) => (k in o ? o[k] : null), setItem: (k, v) => { o[k] = String(v); }, o }; };
  const fails = (fn) => { try { fn(); return false; } catch { return true; } };

  section('cutting materials: reader');
  const al = M.newMaterial('aluminum', '7075 our mill');
  ok(al.name === '7075 our mill' && al.base === 'aluminum' && al.vc === 200 && al.fzk === 0.005 && al.drillVc === 0.6 && al.note === '', 'new from aluminum copies the ready numbers under the name');
  ok(JSON.stringify(M.readMaterial(al)) === JSON.stringify(al), 'a record reads back as it is');
  const no = (over) => M.readMaterial({ ...al, ...over }) === null;
  ok(no({ name: '  ' }) && no({ name: '\u0001\u0002' }) && no({ base: 'titanium' }) && no({ vc: 0.5 }) && no({ vc: 2001 }) && no({ vc: NaN }) && no({ vc: '200' }) && no({ fzk: 0.00001 }) && no({ fzk: 0.2 })
    && no({ fzMin: 0.0001 }) && no({ fzMax: 3 }) && no({ fzMin: 0.2, fzMax: 0.1 }) && no({ drillVc: 0.01 }) && no({ drillVc: 2.5 }) && no({ frk: 0.0005 }) && no({ frk: 0.3 }), 'each value outside its limit gives null');
  ok(M.readMaterial(null) === null && M.readMaterial([]) === null && M.readMaterial('x') === null && M.readMaterial({ ...al, base: '__proto__' }) === null && M.readMaterial({ ...al, base: 'toString' }) === null, 'not a record, or a base that is not a ready key: null');
  ok(M.readMaterial({ ...al, name: 'a'.repeat(100), note: 'n'.repeat(500) }).name.length === 60 && M.readMaterial({ ...al, note: 'n'.repeat(500) }).note.length === 200 && M.readMaterial({ ...al, name: 'a\u0007b' }).name === 'ab', 'name cut at 60, note at 200, control characters out');
  ok(M.readMaterial({ ...al, vc: 1 }).vc === 1 && M.readMaterial({ ...al, vc: 2000 }).vc === 2000 && M.readMaterial({ ...al, fzMin: 0.1, fzMax: 0.1 }) !== null, 'the limits themselves are allowed');
  ok(M.newMaterial('steel', '', ['Steel (mine)']).name !== 'Steel (mine)' && M.newMaterial('nope').base === 'aluminum', 'a free name is found; an unknown base falls to aluminum');

  section('cutting materials: file, merge, store');
  const st7 = M.newMaterial('steel', 'Tool steel');
  const text = M.exportMaterials([al, st7], 'Shop');
  const back = M.readMaterials(text);
  ok(back.list.length === 2 && JSON.stringify(back.list[0]) === JSON.stringify(al) && back.skipped === 0 && !back.cut && JSON.parse(text).format === 'partcraft-cutting-materials', 'a file round-trips every material');
  const edit = (fn) => { const x = JSON.parse(text); fn(x); return JSON.stringify(x); };
  ok(fails(() => M.readMaterials('{nope')) && fails(() => M.readMaterials('x'.repeat(M.CUTMAT_BYTES + 1))) && fails(() => M.readMaterials(edit((x) => { x.format = 'tools'; }))) && fails(() => M.readMaterials(edit((x) => { x.version = 2; })))
    && fails(() => M.readMaterials(edit((x) => { x.version = 0; }))) && fails(() => M.readMaterials(edit((x) => { x.materials = 'a'; }))) && fails(() => M.readMaterials('null')) && fails(() => M.readMaterials(7)), 'a file that is not ours, too big, newer or without a list is refused in words');
  const hi = M.readMaterials(edit((x) => { x.materials[0].vc = 5000; delete x.materials[1].name; x.materials.push({ ...x.materials[0], vc: 300, name: 'ok' }); }));
  ok(hi.list.length === 1 && hi.list[0].name === 'ok' && hi.skipped === 2, 'a too-high speed or a missing name is refused entry by entry, the rest is read');
  const many = M.readMaterials(edit((x) => { x.materials = Array.from({ length: 300 }, (_, i) => ({ ...x.materials[0], name: 'm' + i })); }));
  ok(many.list.length === 200 && many.cut === true, '300 entries are cut at 200 and say so');
  const mg = M.mergeMaterials([al, st7], [{ ...al, vc: 320 }, M.newMaterial('brass', 'Brass')]);
  ok(mg.materials.length === 3 && mg.materials[0].vc === 320 && mg.added.length === 1 && mg.replaced.length === 1, 'merge by name: a clash replaces, a new one is added');
  {
    const s = mem();
    ok(M.savedMaterials(s).length === 0 && M.saveMaterial(al, '', s) && M.savedMaterials(s).length === 1 && 'partcraft.cutmaterials' in s.o, 'save to my materials under partcraft.cutmaterials');
    M.saveMaterial({ ...al, vc: 320 }, '', s);
    ok(M.savedMaterials(s).length === 1 && M.savedMaterials(s)[0].vc === 320, 'the same name replaces');
    M.saveMaterial({ ...al, name: 'Renamed' }, al.name, s);
    ok(M.savedMaterials(s).length === 1 && M.savedMaterials(s)[0].name === 'Renamed', 'a rename takes the old name out');
    ok(!M.saveMaterial({ ...al, vc: 99999 }, '', s) && M.savedMaterials(s).length === 1, 'a bad record is not saved');
    ok(M.removeMaterial('Renamed', s) && M.savedMaterials(s).length === 0 && !M.removeMaterial('Renamed', s), 'delete');
    s.setItem('partcraft.cutmaterials', '{broken'); ok(M.savedMaterials(s).length === 0, 'a broken store reads as empty');
    ok(M.savedMaterials(null).length === 0 && M.saveMaterial(al, '', null) === false, 'no storage: empty, and save says no');
    const full = { getItem: () => null, setItem: () => { throw new Error('quota'); } };
    ok(M.saveMaterial(al, '', full) === false, 'a full store says no, never throws');
  }

  section('cutting materials: materialOf and speeds');
  const flat = T.newTool('flat', { d: 6, flutes: 3 }), drill = T.newTool('drill', { d: 8 }), hss = T.newTool('flat', { d: 10, flutes: 2, material: 'hss' }), turn = T.newTool('turn'), rpmTool = T.newTool('flat', { d: 6, flutes: 3, rpm: 5000 });
  const fixed = (sp) => JSON.stringify({ ...sp, source: 0 });
  for (const k of Object.keys(T.MATERIALS)) {
    const copy = M.newMaterial(k);
    for (const tl of [flat, drill, hss, rpmTool]) ok(fixed(T.speeds(tl, copy, { maxRpm: 12000 })) === fixed(T.speeds(tl, k, { maxRpm: 12000 })), `${k}: an unchanged copy gives the same speeds as the key (${tl.kind}${tl.material === 'hss' ? ' hss' : ''})`);
    ok(fixed(T.latheSpeeds(turn, copy, { maxRpm: 4000 }, 40)) === fixed(T.latheSpeeds(turn, k, { maxRpm: 4000 }, 40)), `${k}: lathe speeds the same`);
  }
  ok(JSON.stringify(T.speeds(flat, 'steel', {})) === JSON.stringify(T.speeds(flat, T.MATERIALS.steel, {})) && T.speeds(flat, 'nope', {}).rpm === T.speeds(flat, 'aluminum', {}).rpm, 'a key, the ready record and an unknown key behave as before');
  const mine = { ...al, vc: 320 }, a0 = T.speeds(flat, 'aluminum', { maxRpm: 24000 }), a1 = T.speeds(flat, mine, { maxRpm: 24000 });
  ok(near(a1.rpm / a0.rpm, 1.6, 0.002) && near(a1.feed / a0.feed, 1.6, 0.002) && near(a1.vc, 320, 1), 'cutting speed 320 against 200: the spindle speed and the feed rise by 1.6');
  const lim = T.speeds(flat, mine, { maxRpm: 12000 });
  ok(lim.rpm === 12000 && lim.clamped === 'max' && near(lim.feed, 12000 * 3 * lim.fz, 0.1), 'the machine maximum still clamps and the feed follows');
  ok(T.speeds(rpmTool, mine, {}).rpm === 5000 && T.speeds(T.newTool('flat', { d: 6, vc: 100 }), mine, {}).rpm === T.speeds(T.newTool('flat', { d: 6, vc: 100 }), 'steel', {}).rpm, 'a typed rpm, or a typed cutting speed, wins over the material');
  ok(T.speeds(drill, mine, {}).rpm > T.speeds(drill, 'aluminum', {}).rpm && near(T.speeds(hss, mine, {}).vc, 320 * T.HSS_FACTOR, 0.5), 'a drill and an HSS tool follow the material\'s vc too');
  const lt = T.latheSpeeds(turn, mine, { maxRpm: 4000 }, 40);
  ok(lt.css === 320 && T.latheSpeeds(turn, 'aluminum', { maxRpm: 4000 }, 40).css === 200, 'a lathe tool: the surface speed follows vc');
  const lo = M.readMaterial({ ...al, name: 'Slow', fzk: 0.001, fzMin: 0.002, fzMax: 0.004 });
  ok(near(T.speeds(flat, lo, {}).fz, 0.004) && T.speeds(drill, { ...al, frk: 0.05 }, {}).fz === 0.05 * 8, 'the chip load clamps to its own min and max; a drill feed uses frk');
  ok(T.speeds(flat, mine, {}).source.includes('mfg.cutmat.source') || T.speeds(flat, mine, {}).source.includes('7075'), 'the source text names the person\'s material');
  ok(T.speeds(flat, 'aluminum', {}).source === T.speedsSource() && T.speeds(flat, T.MATERIALS.steel, {}).source === T.speedsSource(), 'a ready material keeps the published starting-values text');
  ok(M.materialOf({ material: 'steel' }) === T.MATERIALS.steel && M.materialOf({}) === T.MATERIALS.aluminum && M.materialOf({ material: 'steel', materialOwn: mine }).vc === 320 && M.materialOf({ material: 'steel', materialOwn: { ...mine, vc: 99999 } }) === T.MATERIALS.steel, 'materialOf: own copy, else the ready one (a bad copy is ignored)');
  ok(M.materialLabel(mine) === '7075 our mill' && M.materialLabel(T.MATERIALS.steel) === T.MATERIALS.steel.label, 'one function gives the label for both');

  section('cutting materials: the part file');
  const study0 = C.newStudy();
  const old = JSON.stringify(C.readStudy(JSON.parse(JSON.stringify(study0))));
  ok(!old.includes('materialOwn') && JSON.stringify(C.readStudy(JSON.parse(old))) === old, 'a part without a material of its own reads and saves the same, with no new field');
  const own = JSON.parse(JSON.stringify(study0)); own.setup.materialOwn = { ...mine, base: 'aluminum' };
  const r1 = C.readStudy(JSON.parse(JSON.stringify(own)));
  ok(r1.setup.materialOwn && r1.setup.materialOwn.vc === 320 && r1.setup.material === 'aluminum' && JSON.stringify(C.readStudy(JSON.parse(JSON.stringify(r1)))) === JSON.stringify(r1), 'a material of your own survives a read and a second read');
  const evil = JSON.parse(JSON.stringify(study0)); evil.setup.materialOwn = { ...mine, vc: 99999 };
  ok(!('materialOwn' in C.readStudy(evil).setup), 'a copy outside the limits is dropped, not thrown');
  const clean = JSON.parse(JSON.stringify(study0)); clean.setup.materialOwn = { ...mine, note: 'x'.repeat(900), junk: 1 };
  ok(C.readStudy(clean).setup.materialOwn.note.length === 200 && !('junk' in C.readStudy(clean).setup.materialOwn), 'the copy is cleaned: note cut, extra fields out');
  const steel = JSON.parse(JSON.stringify(r1)); steel.setup.material = 'steel'; delete steel.setup.materialOwn;
  const sj = JSON.stringify(C.readStudy(steel));
  ok(!sj.includes('materialOwn') && T.speeds(flat, M.materialOf(C.readStudy(steel).setup), {}).rpm === T.speeds(flat, 'steel', {}).rpm, 'picking Steel leaves no materialOwn in the saved file and today\'s steel speeds');
  const older = JSON.parse(JSON.stringify(r1)); delete older.setup.materialOwn;   // what an older build does with the part: it ignores the field
  ok(T.speeds(flat, M.materialOf(C.readStudy(older).setup), {}).rpm === a0.rpm && M.materialOf(C.readStudy(older).setup) === T.MATERIALS.aluminum, 'an older build (field ignored) cuts with the base material');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const VERBOSE = process.argv.includes('--verbose');
  let pass = 0, fail = 0;
  const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
  const section = (t) => console.log('\n== ' + t);
  const near = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol;
  await runCamMaterialTests({ ok, section, near });
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
