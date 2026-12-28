#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-element-styles.mjs: CivilCraft element styles (s-3037; element-styles.js, element-scene.js), DOM-free, in Node.
 *
 *   node bin/test-civilcraft-element-styles.mjs [--build dev|x.y] [--verbose]
 *
 * The ready standard holds every type and name of the requester's workbook (typos fixed); defaults leave a drawing as it
 * was; changes are kept as differences; CSV goes out and comes back under the workbook's headings; the plan scene takes
 * color, weight, dashes, layers and fills; DXF, DWG and PDF get them; the project file keeps them and ignores junk.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const APP = path.join(REPO, 'public_html/assets/apps/civilcraft', arg('--build') || 'dev');
const VERBOSE = process.argv.includes('--verbose');
const manifest = JSON.parse(fs.readFileSync(path.join(APP, 'manifest.json'), 'utf8'));
registerHooks({ resolve(spec, ctx, next) { const m = manifest.imports?.[spec]; return m ? { url: pathToFileURL(path.join(REPO, 'public_html', m)).href, shortCircuit: true } : next(spec, ctx); } });
const mod = (f) => import(pathToFileURL(path.join(APP, f)).href);
const I18N = await mod('i18n.js');
I18N.init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const ES = await mod('element-styles.js');
const AP = await mod('element-scene.js');
const SC = await mod('scene.js');
const PL = await mod('plot.js');
const DXF = await mod('dxf.js');
const DWG = await mod('dwg-write.js');
const PS = await mod('parcel-styles.js');
const PJ = await mod('project.js');
const DK = await mod('desckeys.js');
const TP = await mod('templates.js');
const PR = await mod('profiles.js');
const TN = await mod('terrains.js');

let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' ' + JSON.stringify(x)?.slice(0, 400) : '')); } };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m, a);
const section = (s) => console.log('\n== ' + s);

section('the ready standard');
const R = ES.readyStyles();
ok(R.length > 280, 'about 300 styles', R.length);
const xlsx = path.join(REPO, 'docs/element-styles-2026-12-17/Element styles.xlsx');
if (fs.existsSync(xlsx)) {
  const dump = execFileSync('python3', ['-I', path.join(path.dirname(xlsx), 'read-xlsx.py'), xlsx], { encoding: 'utf8' });
  const rows = [], heads = [];
  for (const line of dump.split('\n')) {
    const m = /^(\d+) (.*)$/.exec(line);
    if (!m) continue;
    const cells = Object.fromEntries(m[2].split(' | ').map((c) => [c.slice(0, c.indexOf(':')), c.slice(c.indexOf(':') + 1)]));
    if (m[1] === '1') { if (!heads.length) heads.push(...Object.values(cells)); } else if (cells.A && cells.B) rows.push([cells.A, cells.B]);
  }
  const csv = ['Element type,Name', ...rows.map((r) => r.join(','))].join('\n');
  const got = ES.fromCsv(csv);
  const missing = got.rows.filter((x) => !R.some((r) => r.type === x.record.type && r.name === x.record.name)).map((x) => x.record.type + ' / ' + x.record.name);
  eq(missing, [], 'every type and name of the workbook is in the ready standard (' + rows.length + ' rows)');
  eq(heads.filter((h) => !ES.CSV_HEAD.map((c) => c.toLowerCase()).includes(h.toLowerCase())), [], 'every column heading of the workbook is one we read (' + heads.length + ')');
} else console.log('  (the workbook is not here: its comparison is skipped)');
ok(!R.some((r) => /elevaton|lable|tranverse|fibre|stabilised/i.test(r.type + r.name)), 'the misprints are fixed');
ok(R.filter((r) => r.name === 'Default').every((r) => ES.VIEWS.every((v) => !Object.keys(r.design[v]).length)), 'every Default design side is blank');
ok(ES.VIEWS.every((v) => !Object.keys(ES.findStyle(R, 'Surface triangles', 'Default').existing[v]).length), 'the existing ground keeps its look');
const ex = ES.viewOf(R, 'Linear feature', 'Curb top face', true);
ok(ex.color === '#808080' && ex.linetype === 'dashed' && ex.weight < ES.viewOf(R, 'Linear feature', 'Curb top face', false).weight, 'existing = gray, lighter, dashed', ex);
eq(ES.viewOf(R, 'Linear feature', 'no such name', false), {}, 'an unknown name falls back to Default');
ok(ES.ownershipType(R, 'Section line') === 'Ownership sections' && ES.ownershipType(R, '') === 'Ownership parcel', 'ownership types by name');
ok(ES.namesOf(R, 'Point node').includes('Survey point'), 'names of a type');

section('changes are differences');
const st = {};
ES.setStyle(st, { type: 'Linear feature', name: 'Curb top face', design: { plan: { color: '#ff0000' } } });
eq(st.elementStyles.length, 1, 'one change, one record');
eq(ES.viewOf(ES.stylesOf(st), 'Linear feature', 'Curb top face', false).color, '#ff0000', 'and it is used');
ES.setStyle(st, ES.findStyle(R, 'Linear feature', 'Curb top face'));
ok(!('elementStyles' in st), 'set back to ready = nothing kept');
ok(!ES.deleteStyle(st, 'Linear feature', 'Default'), 'a Default stays');
ES.deleteStyle(st, 'Linear feature', 'DNC');
ok(!ES.namesOf(ES.stylesOf(st), 'Linear feature').includes('DNC') && st.elementStyles[0].gone, 'a ready style taken out');
ES.resetAll(st);
ok(!('elementStyles' in st), 'reset to ready');
ES.setStyle(st, { type: 'Linear feature', name: 'Our kerb', design: { plan: { weight: 9, color: 'red', linetype: 'Centre', pointScale: -4, textFont: 'Ar"ial;}' } } });
const mine = ES.findStyle(ES.stylesOf(st), 'Linear feature', 'Our kerb').design.plan;
eq([mine.weight, mine.color, mine.linetype, mine.textFont], [2, '#ff0000', 'center', 'Arial'], 'untrusted values are bounded');
eq(ES.cleanElementStyles([null, 7, { type: 'x' }, { type: 'a', name: 'b' }, { type: 'A', name: 'B' }]).length, 1, 'junk and doubles dropped');

section('CSV');
const full = {};
ES.setStyle(full, { type: 'Surface triangles', name: 'Surface A', design: { section: { color: '#112233', more: { 'text justification': 'left' } } }, existing: { view3d: { transparency: 0, color: '#445566' } } });
const csv = ES.toCsv(ES.stylesOf(full));
ok(csv.startsWith('Element type,Name,Classification for export,Plan layer,Plan color,Plan line type,Plan line weight') && csv.includes('Existing Cross section line type') && csv.includes('Existing 3d color'), 'the workbook\'s headings');
const back = ES.fromCsv(csv);
const offered = [...new Set(R.map((r) => r.type))].reduce((n, ty) => n + ES.namesOf(ES.stylesOf({}), ty).length, 0);
ok(back.ok && back.rows.length === offered, 'every offered record comes back', back.rows?.length);
const to = {};
ES.importRows(to, back.rows);
eq(to.elementStyles, full.elementStyles, 'export then import into the ready standard gives the same differences');
const semi = ES.fromCsv('\uFEFFElement type;Name;Plan color;Plan line type;Plan point node symbol\r\nLinear feature;Tranverse line;5;Wiggly;star\r\nMy type;"A; b";#00FF00;;\r\n');
ok(semi.ok && semi.rows[0].record.name === 'Transverse line' && semi.rows[0].record.design.plan.color === '#0000ff', 'semicolons, color numbers, the misprint');
eq(semi.notes.map((n) => n.value), ['Wiggly', 'star'], 'what cannot be read is listed');
eq(semi.rows[0].record.design.plan.more, { 'line type': 'Wiggly', 'point node symbol': 'star' }, 'and carried as text');
ok(ES.toCsv([semi.rows[0].record]).includes('Wiggly'), 'and goes out again');
const names = {};
const n1 = ES.importRows(names, ES.fromCsv('Element type,Name,Plan color\nLinear feature,Curb top face,\nLinear feature,Company curb,').rows);
eq([n1.added, n1.same, names.elementStyles.length], [1, 1, 1], 'rows with only type and name change no existing style');
eq(ES.fromCsv('a,b\n1,2').why, 'head', 'a file without the two headings is refused');
ok(ES.toCsv([ES.cleanRecord({ type: 'T', name: '=HYPERLINK(1)' })]).includes("'=HYPERLINK"), 'no formulas in the export');
eq(ES.fromCsv(ES.toCsv([ES.cleanRecord({ type: 'T', name: '=x' })])).rows[0].record.name, '=x', 'and the name comes back');

section('the plan scene');
const line = (o) => ({ layer: 'C-GRAD-FEAT', kind: 'poly', pts: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }], closed: false, ...o });
const scene = () => ({ layers: SC.LAYERS, items: [line(), line({ st: { type: 'Linear feature', name: '', existing: false } }), line({ st: { type: 'Linear feature', name: 'Curb top face', existing: false } }),
  line({ st: { type: 'Linear feature', name: 'Curb top face', existing: true } })] });
const a = AP.applyElementStyles(scene(), ES.stylesOf({}), { mmPerUnit: 0.5 });
eq(a.items[1], { ...line(), st: a.items[1].st }, 'a Default design item is left as it was');
ok(a.items[2].layer === 'C-CURB-TOPF' && a.items[2].color && a.items[2].width === 0.35, 'design: layer, color, weight', a.items[2]);
ok(a.items[3].layer === 'X-CURB-TOPF' && a.items[3].color === '#808080' && a.items[3].dash.length === 2, 'existing: gray, dashed, its own layer', a.items[3]);
ok(a.layers.some((l) => l.name === 'C-CURB-TOPF' && l.token === 'green'), 'new layers are added', a.layers.length);
ok(PS.isStyled(a.items[3]) && !PS.isStyled(a.items[0]), 'styled items are painted by paintStyled');
const sheet = PL.planSheet(a, { extents: { minX: 0, minY: 0, maxX: 10, maxY: 10 }, paper: 'a3', scale: PL.scalesFor('m')[3], title: 't', units: 'm' });
const pdf = await PL.toPdf(sheet, {});
const text = Buffer.from(pdf.bytes).toString('latin1');
const body = [...text.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)].map((m) => { try { return zlib.inflateSync(Buffer.from(m[1], 'latin1')).toString('latin1'); } catch { return m[1]; } }).join('\n');
ok(/\[3 1\.5\] 0 d/.test(body), 'the PDF has the dashes');
const dx = DXF.writeDxf({ units: 'm', linetypes: AP.dxfLinetypes(0.5), layers: a.layers.map((l) => ({ name: l.name, color: l.aci })), entities: SC.toDxfEntities(a, 0.5) }).text.split('\r\n').map((s) => s.trim());
const pairs = []; for (let i = 0; i + 1 < dx.length; i += 2) pairs.push(dx[i] + ':' + dx[i + 1]);
ok(pairs.includes('2:DASHED') && pairs.includes('6:DASHED') && pairs.includes('49:6') && pairs.includes('49:-3'), 'DXF: the line type in drawing units and on the entity');
ok(pairs.includes('2:X-CURB-TOPF') && pairs.includes('62:8'), 'DXF: layer and color');
ok(!pairs.includes('2:PHANTOM'), 'only the line types used');
const RD = await mod('dwg/read.js');
const dwg = DWG.writeDwg({ units: 'm', linetypes: AP.dxfLinetypes(0.5), layers: a.layers.map((l) => ({ name: l.name, color: l.aci })), entities: SC.toDxfEntities(a, 0.5), version: 'AC1015' });
const model = (RD.readDwg || RD.read)(dwg.bytes);
const m = model.model || model;
ok((m.tables.linetypes || []).some((l) => /dashed/i.test(l.name)), 'DWG: the line type is in the file', (m.tables.linetypes || []).map((l) => l.name));
const msp = m.blocks.find((b) => /model_space/i.test(b.name)).entities;
ok(msp.some((e) => /dashed/i.test(e.linetype || '') && e.color?.index === 8), 'DWG: and on the entity', msp.map((e) => [e.linetype, e.color?.index]));

section('points, pads, alignments, surfaces');
const key = DK.pointStyler(DK.cleanDescKeys([{ code: 'CP*', es: 'Control point' }, { code: 'EX', existing: true }, { code: 'X' }]));
eq([key({ d: 'CP1 nail' }), key({ d: 'X' })], [{ type: 'Point node', name: 'Control point', existing: false }, null], 'a description key styles its points');
ok(DK.pointStyler(DK.cleanDescKeys([{ code: 'EP' }])) === null, 'keys without styles cost nothing');
const points = [{ n: '1', x: 1, y: 1, z: 0, d: 'CP1' }, { n: '2', x: 2, y: 2, z: 0, d: 'other' }];
const ps = AP.applyElementStyles(SC.planScene({ units: 'm', points, pointStyle: key, breaklines: [] }, { mmPerUnit: 1 }), ES.stylesOf({}), { mmPerUnit: 1 });
const marks = ps.items.filter((i) => i.kind === 'markers');
ok(marks.length === 1 && marks[0].marker.kind === 'triangle' && ps.items.filter((i) => i.kind === 'point').length === 1, 'the styled point is drawn as its marker', ps.items);
const pads = [{ name: 'A', z: 1, pts: [{ x: 0, y: 0 }, { x: 9, y: 0 }, { x: 9, y: 9 }], daylight: [{ x: -1, y: -1 }, { x: 10, y: -1 }, { x: 10, y: 10 }], rays: [], st: { top: 'Pad top concrete', day: 'Pad daylight dashed', existing: false } }];
const pd = AP.applyElementStyles(SC.planScene({ units: 'm', points: [], pads }, { mmPerUnit: 1 }), ES.stylesOf({}), { mmPerUnit: 1 });
ok(pd.items.find((i) => i.kind === 'poly' && i.layer === 'C-PAD').color && pd.items.find((i) => i.layer === 'C-PAD-DAYL').dash, 'pad top and daylight each by its style', pd.items);
const items = [{ layer: 'C-TOPO-MAJR', kind: 'poly', pts: [] }, { layer: 'V-NODE', kind: 'point', x: 0, y: 0, z: 0 }, { layer: 'C-GRAD-PADS', kind: 'poly', pts: [] }];
AP.tagSurface(items, { contours: 'X' }, true);
eq([items[0].st, items[1].st.existing, items[2].st], [{ type: 'Surface contour major', name: 'X', existing: true }, false, undefined], 'surface tags; points stay unless picked');

section('the project file');
const p = new PJ.Project();
const before = JSON.stringify(p.toJSON());
ok(!/elementStyles|"es"|existing/.test(before), 'a new drawing writes none of it');
const obj = p.toJSON();
obj.elementStyles = [{ type: 'Linear feature', name: 'Mine', design: { plan: { color: '#010203' } } }, 'junk'];
obj.display = { ...obj.display, es: { contours: 'Default', nope: 'x' } };
obj.features = [{ id: 'f1', name: 'l', pts: [{ x: 0, y: 0 }, { x: 1, y: 1 }], es: 'Mine', existing: true }];
obj.parcels = [{ id: 'r2', name: 'p', pts: [{ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 5, y: 5 }], es: 'Property line' }];
obj.pads = [{ id: 'p3', name: 'pad', pts: obj.parcels[0].pts, z: 1, es: 'Pad', esDay: 'Pad', esWall: 'Wall', existing: true }];
obj.alignments = [{ id: 'a4', name: 'al', pis: [{ x: 0, y: 0 }, { x: 100, y: 0 }], es: 'Alignment A', existing: true, profEs: 'Alignment B', profiles: [{ id: 'p2', name: 'two', pvis: [], es: 'Alignment C' }] }];
obj.surface.descKeys = [{ code: 'CP', es: 'Control point', existing: true }];
obj.surface.lineCodes = { on: true, pc: ['PC'], pt: ['PT'] };
const q = PJ.Project.fromJSON(obj);
const s = (q.project || q).state;
eq(s.elementStyles.map((r) => r.name), ['Mine'], 'the standard\'s changes');
eq(s.display.es, { contours: 'Default' }, 'the surface dropdowns');
eq([s.features[0].es, s.features[0].existing, s.parcels[0].es, s.pads[0].esDay, s.pads[0].esWall, s.pads[0].existing], ['Mine', true, 'Property line', 'Pad', 'Wall', true], 'features, parcels, pads');
eq([s.alignments[0].es, s.alignments[0].existing, s.alignments[0].profEs, s.alignments[0].profiles[0].es], ['Alignment A', true, 'Alignment B', 'Alignment C'], 'alignment and its profiles');
eq(s.surface.descKeys[0], { code: 'CP', group: '', use: '', label: '', es: 'Control point', existing: true }, 'description keys');
const al = s.alignments[0];
PR.setActive(al, 'p2', 'Design');
eq([al.profEs, al.profiles[0].es], ['Alignment C', 'Alignment B'], 'changing the active profile takes the style along');
const tpl = TP.cleanTemplate({ name: 't', points: [{ code: 'A', from: '0', kind: 'delta', dx: 1, es: 'Road edge', existing: true }, { code: 'B', from: 'A', kind: 'delta', dx: 1 }], components: [{ name: 'c', pts: ['0', 'A', 'B'], es: 'Base', existing: true }] }, 'm');
eq([tpl?.points[0].es, tpl?.points[0].existing, tpl?.components[0]?.es], ['Road edge', true, 'Base'], 'template points and components');
eq(AP.lineStyle(AP.codeStyles([tpl]), 'A2_L.1')?.name, 'Road edge', 'a repeated point takes its style');
const tn = TN.cleanTerrain({ id: 'tn1', name: 't', features: [], points: [], existing: true, interval: 2, major: 4, triangles: true, labels: false, es: { contours: 'Default' } });
eq([tn.existing, tn.interval, tn.major, tn.triangles, tn.labels, tn.es], [true, 2, 4, true, false, { contours: 'Default' }], 'a terrain\'s own');

section('curve codes (PC, PT)');
const lc = DK.cleanLineCodes({ pc: 'PC', pt: 'PT' });
eq([lc.pc, lc.pt, 'pc' in DK.cleanLineCodes({})], [['PC'], ['PT'], false], 'only kept when given');
const on = (deg, d) => ({ n: String(deg), x: 100 * Math.cos(deg * Math.PI / 180), y: 100 * Math.sin(deg * Math.PI / 180), z: deg / 10, d });
const arc = DK.figures([on(0, 'EP PC'), on(30, 'EP'), on(60, 'EP'), on(90, 'EP PT')], { lineCodes: lc })[0];
const drawn = DK.figureLine(arc);
ok(arc.coded && arc.pts.length === 4 && drawn.length > 12 && drawn.every((q) => Math.abs(Math.hypot(q.x, q.y) - 100) < 1e-6), 'PC to PT is a curve through its points', drawn.length);
eq(DK.figureLine(DK.figures([on(0, 'EP PC'), on(90, 'EP PT')], { lineCodes: lc })[0]).length, 2, 'two points alone stay straight');
eq(DK.parseDesc('EP PC B north', lc), { code: 'EP', ctrl: 'begin', curve: 'pc', rest: 'north' }, 'with a line code');
eq(DK.parseDesc('EP PC'), { code: 'EP', ctrl: null, rest: 'PC' }, 'without curve codes PC is a word as before');

section('the other views, preferences, code list, description key files');
const std = ES.readyStyles();
const changed = ES.stylesOf({ elementStyles: [{ type: 'Linear feature', name: 'Default', design: { profile: { color: '#112233', weight: 0.5, linetype: 'dashed' }, view3d: { color: '#445566' } }, existing: {} }] });
ok(AP.profileLooks({ features: [{ id: 'f1' }] }, std, {}).features.f1 === null, 'an unchanged design line keeps the view\'s own look');
const look = AP.profileLooks({ features: [{ id: 'f1' }] }, changed, {}).features.f1;
eq([look.color, look.weight, look.dash], ['#112233', 0.5, [3, 1.5]], 'profile takes color, weight and dashes');
eq(AP.strokeOf(null, 'red', 2, [1]), ['red', 2, [1]], 'no look: the view\'s own stroke');
const lines = [{ key: 'feature', name: 'f', color: '#000000', positions: new Float32Array(12), owners: [{ kind: 'feature', id: 'f1' }, { kind: 'feature', id: 'f2' }], segOwner: new Uint32Array([0, 1]) }];
const split = AP.styleLines3D(lines, { features: [{ id: 'f1' }, { id: 'f2', es: 'nothing' }] }, changed);
ok(split.every((l) => l.positions.length === l.segOwner.length * 6) && split.some((l) => l.color === '#445566'), '3D lines split by color keep their owners', split.map((l) => l.color));
const mem = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }; };
const PF = await mod('element-prefs.js'), CL = await mod('element-codelist.js'), CU = await mod('codes-ui.js'), UI = await mod('element-styles-ui.js');
const store = mem();
ok(PF.savePref('surface', 'Default', { interval: 2 }, store) && PF.defaultPref('surface', store).interval === 2 && PF.defaultPref('terrain', store) === null, 'a saved preference named Default is the default');
PF.deletePref('surface', 'Default', store);
ok(PF.defaultPref('surface', store) === null && !PF.savePref('surface', '__proto__', {}, store), 'deleted; a bad name is refused');
eq(CL.cleanCodeList([{ code: 'ep1', es: 'Road edge', existing: true }, { code: 'ep1' }, { code: '1x' }]), [{ code: 'EP1', es: 'Road edge', existing: true }], 'code list: cleaned, no repeats');
const keys = DK.cleanDescKeys([{ code: 'EP*', group: 'EP', use: 'breakline', label: 'Edge, "paved"', es: 'Road edge', existing: true }, { code: 'TOPO', group: '', use: '', label: '=1' }]);
eq(CU.keysFromCsv(CU.keysToCsv(keys)), keys, 'description keys go out and come back');
eq(CU.keysFromCsv('Code,Group\nMH,MH\n')[0].existing, true, 'a key from a file with no Existing column is existing');
eq(UI.terrainPrefs({ id: 'x', name: 'n', interval: 2, es: { contours: 'a' } }), { interval: 2, es: { contours: 'a' } }, 'a terrain preference holds display settings only');
for (const types of Object.values(UI.PART_TYPES)) for (const ty of types) ok(ES.TYPES.includes(ty), 'the display dropdown type exists: ' + ty);

section('the revised standard (s-3194)');
const offer = (ty) => ES.namesOf(ES.stylesOf({}), ty);
ok(offer('Alignment line').includes('Alignment Ochre') && !offer('Alignment line').includes('Alignment A'), 'alignment styles by color; the letters are not offered', offer('Alignment line'));
ok(offer('Profile line').includes('Profile Violet') && !offer('Offset alignment').includes('Offset Alignment A'), 'profile and offset alignment too');
ok(ES.viewOf(ES.stylesOf({}), 'Alignment line', 'Alignment A', false).color && ES.viewOf(ES.stylesOf({}), 'Linear feature', 'Wall face top', false).color, 'a retired style still draws an older drawing');
ok(!offer('Linear feature').includes('Right-of-way line') && offer('Linear feature').includes('Pond top') && offer('Ownership right-of-way').includes('Right-of-way line'), 'right of way stays under Ownership');
eq(offer('Template feature').length, 60, '60 template feature styles');
eq(offer('Pad wall'), ['Default', 'Wall'], 'the pad wall type');
eq(offer('Point symbol').length, 265, 'the point symbol styles');
eq(ES.cleanRecord({ type: 'Surface profile display', name: 'Surface A' }).type, 'Surface profile and section display', 'an old type is read under its new name');
const joined = ES.cleanElementStyles([{ type: 'Terrain cross section display', name: 'Surface A', design: { section: { color: '#111111' } } }, { type: 'Terrain profile display', name: 'Surface A', design: { profile: { color: '#222222' } } }]);
eq([joined.length, joined[0].design.section.color, joined[0].design.profile.color], [1, '#111111', '#222222'], 'two old changes of a joined type keep both views');
const older = ES.stylesOf({ elementStyles: [{ type: 'Linear feature', name: 'Curb top back', design: { plan: { color: '#abcdef' } } }, { type: 'Linear feature', name: 'Mine', design: { plan: { color: '#fedcba' } } }] });
ok(ES.viewOf(older, 'Template feature', 'Curb top back', false).color === '#abcdef' && ES.viewOf(older, 'Template feature', 'Mine', false).color === '#fedcba' && ES.viewOf(older, 'Pad wall', 'Mine', false).color === '#fedcba', 'what an older drawing gave a template point or a wall still applies');
eq([ES.defaultClass('Template feature', 'Curb lip of gutter'), ES.defaultClass('Alignment line', 'Alignment Red'), ES.defaultClass('Pad wall', 'Wall'), ES.defaultClass('Cross section grid tick', 'Default')],
  ['Civil-Site-TemplateFeature-CurbLipOfGutter', 'Civil-Site-Alignment-Line-Red', 'Civil-Site-Wall', 'Civil-Site-CrossSection-Grid-Line-Tick'], 'ready classifications');
const cl = {};
ES.importRows(cl, ES.fromCsv('Element type,Style name,Classification for export\nOwnership parcel,Parcel line,Our-Parcel\nOwnership property,Property line,Civil-Site-Ownership-PropertyLine').rows);
eq([cl.elementStyles.length, ES.classOf(ES.findStyle(ES.stylesOf(cl), 'Ownership parcel', 'Parcel line'))], [1, 'Our-Parcel'], 'a CSV row sets a classification (and the workbook heading Style name is read)');
eq([ES.colorOf('191.0'), ES.colorOf('15'), ES.colorOf('5'), ES.layerName('C-ALGN-RED~')], ['#bf80ff', '#814141', '#0000ff', 'C-ALGN-RED'], 'color numbers and layer padding');
eq([TP.kindOfStyle('Subbase type B'), TP.kindOfStyle('Topsoil'), TP.kindOfStyle('Surface course'), TP.kindOfStyle('Structural steel'), TP.kindOfStyle(''), TP.kindOfStyle('Ours')], ['subbase', 'topsoil', 'surface', 'structure_steel', null, null], 'a component style says its kind');
ok(ES.namesOf(ES.stylesOf({}), 'Template Component').filter((n) => TP.kindOfStyle(n)).length > 45, 'most component styles name a kind');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
