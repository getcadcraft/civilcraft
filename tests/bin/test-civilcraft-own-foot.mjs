#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-own-foot.mjs — an IFC file or a drawing goes into a project in feet through the project's OWN foot: its coordinate system's
 * (international feet in Arizona, Michigan, Oregon …), else the US survey foot (terrain.js projectZUnit). A new project made from an IFC file has
 * no system yet: a file in feet of either kind keeps its numbers there. Each case goes through the window a
 * person uses (ifc-civil-ui.js, ifc-native-ui.js, gis-cad-ui.js) on a page of plain objects, and is worked out by hand:
 *
 *   the international foot is 0.3048 m, the US survey foot 1200/3937 m; the first is 0.999998 of the second (0.3048 × 3937 / 1200)
 *   609,600 m = 2,000,000 international feet = 1,999,996 US survey feet          213,360 m = 700,000 ft = 699,998.6 US survey feet
 *   2,000,000 US survey feet = 2,000,000 / 0.999998 = 2,000,004.000008 international feet
 *
 * The place is on NAD83 / Arizona Central near the top of its grid (E 700,000 N 2,000,000 ft), so 2 parts per million are 4 ft.
 *   node bin/test-civilcraft-own-foot.mjs [--build dev|x.y] [--verbose]
 */
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const APP = path.join(REPO, 'public_html/assets/apps/civilcraft', arg('--build') || 'dev');
const VERBOSE = process.argv.includes('--verbose');
const manifest = JSON.parse(fs.readFileSync(path.join(APP, 'manifest.json'), 'utf8'));
registerHooks({ resolve(spec, ctx, next) { const m = manifest.imports?.[spec]; if (m && spec !== 'three') return { url: pathToFileURL(path.join(REPO, 'public_html', m)).href, shortCircuit: true }; return next(spec, ctx); } });
const mod = (f) => import(pathToFileURL(path.join(APP, f)).href);
(await mod('i18n.js')).init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });

/** A page of plain objects: just enough of an element for the three windows. */
class Node {
  constructor(tag) { Object.assign(this, { tag, list: [], on: {}, parts: {}, value: '', style: {}, dataset: {} }); }
  append(...k) { this.list.push(...k.flat(9).filter((x) => x !== null && x !== undefined && x !== false)); }
  replaceChildren(...k) { this.list = []; this.append(...k); }
  addEventListener(e, f) { this.on[e] = f; }
  setAttribute(k, v) { this[k] = v; }
  querySelector(s) { return (this.parts[s] ||= new Node('part')); }
  get options() { return this.list; }
  get textContent() { return this.list.map((k) => (typeof k === 'string' ? k : k.textContent)).join(''); }
  set textContent(s) { this.list = [String(s)]; }
  find(attr, v) { for (const k of this.list) { if (typeof k === 'string') continue; if (attr in k && (v === undefined || k[attr] === v)) return k; const f = k.find(attr, v); if (f) return f; } return null; }
  showModal() {} close() { this.on.close?.(); } focus() {} remove() {} scrollIntoView() {}
}
const el = (tag, props = {}, ...kids) => { const n = Object.assign(new Node(tag), props); n.append(...kids); return n; };
globalThis.document = { createElement: (t) => new Node(t), getElementById: () => null };

const C = await mod('crs.js'), { Project } = await mod('project.js'), { CAD_TAG } = await mod('featureline.js');
C.setCatalog(JSON.parse(fs.readFileSync(path.join(APP, 'crs-db.json'), 'utf8')));
const crs = (code) => C.crsFromEntry(C.byCode(code));

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b, tol, m) => ok(Number.isFinite(a) && Math.abs(a - b) <= tol, `${m} (${a} vs ${b}, ±${tol})`);
const section = (s) => console.log('\n== ' + s);

const FT_IN_US = 0.999998;   // 0.3048 × 3937 / 1200, exactly
const FT = { x: 700000, y: 2000000 }, M = { x: 213360, y: 609600 };
/** A project with one alignment (tangent, curve, tangent) and its profile, and a small ground, from (x, y); `u` = one foot in its units. */
function site(units, system, at, u = 1) {
  const p = new Project();
  p.state.units = units; p.state.name = 'own foot'; p.state.crs = system;
  p.state.alignments.push({ id: p.nextId('a'), name: 'Main', start: 1000 * u, pis: [{ x: at.x, y: at.y, r: 0 }, { x: at.x + 500 * u, y: at.y, r: 400 * u }, { x: at.x + 900 * u, y: at.y + 300 * u, r: 0 }],
    pvis: [{ sta: 1000 * u, z: 5000 * u, L: 0 }, { sta: 1400 * u, z: 5010 * u, L: 100 * u }, { sta: 1800 * u, z: 5004 * u, L: 0 }] });
  const g = [[0, 0], [100, 0], [100, 100], [0, 100]].map(([x, y]) => ({ x: at.x + x * u, y: at.y + y * u, z: 5000 * u }));
  p.setTin('ground', { pts: g, faces: [[0, 1, 2], [0, 2, 3]], from: 'ifc' });
  return p;
}
const worst = (a, b, keys) => (a?.length === b.length ? Math.max(...b.map((q, i) => Math.max(...keys.map((k) => Math.abs((a[i][k] || 0) - (q[k] || 0)))))) : Infinity);

// ---------------------------------------------------------------- the IFC window
const { installIfc } = await mod('ifc-civil-ui.js');
function ifcWindow(p) {
  const root = new Node('root'), out = { files: {}, said: [], project: p, notes: () => root.querySelector('[data-ifc-in]').querySelector('[data-ifc-in-notes]').textContent };
  const ui = installIfc({ root, project: () => out.project, setProject: (n) => { out.project = n; }, say: (s) => out.said.push(s), busy() {}, download: (bytes, name) => { out.files[name] = bytes; }, fileStem: () => 'site',
    refresh() {}, fitAll() {}, refocus() {}, confirmDiscard: async () => true });
  /** Export IFC → the file's bytes. */
  out.save = async (schema) => { await ui.exportNow(schema); return Object.values(out.files).at(-1); };
  /** Open an .ifc, choose its ground as the existing one, press Import → the project the person now has. */
  out.open = async (bytes, eg = '0') => {
    await ui.importFile(new File([bytes], 'site.ifc'));
    const dlg = root.querySelector('[data-ifc-in]');
    dlg.querySelector('[data-ifc-in-eg]').value = eg; dlg.querySelector('[data-ifc-in-refs]').checked = true;
    await dlg.on.click({ target: { closest: (s) => s === '[data-ifc-in-ok]' } });
    await new Promise((r) => setTimeout(r));
    return out.project;
  };
  return out;
}

section('IFC: a project in international feet exports and reads its own file back');
for (const schema of ['IFC4X3_ADD2', 'IFC4', 'IFC2X3']) {
  const p = site('ft', crs(2223), FT), w = ifcWindow(p), want = p.state.alignments[0], bytes = await w.save(schema);
  ok(/IFCMEASUREWITHUNIT\(IFCLENGTHMEASURE\(0\.3048\)/.test(new TextDecoder().decode(bytes)), schema + ': the file says its unit is the foot of 0.3048 m');
  await w.open(bytes);
  const back = p.state.alignments[1];
  near(back?.pis[0].y, 2000000, 0.001, schema + ': the start comes back at N 2,000,000');
  near(worst(back?.pis, want.pis, ['x', 'y', 'r']), 0, 0.001, schema + ': every PI and radius comes back (largest difference, ft)');
  near(worst(back?.pvis, want.pvis, ['sta', 'z', 'L']), 0, 0.001, schema + ': every PVI comes back (largest difference, ft)');
  near(back?.start, 1000, 0.001, schema + ': the start station comes back');
  near(Math.min(...p.state.surface.tin.pts.map((q) => q.y)), 2000000, 0.001, schema + ': the ground comes back at N 2,000,000');
}

const metres = await ifcWindow(site('m', crs(26949), M, 0.3048)).save('IFC4X3_ADD2');       // the same place, from a project in meters
const intl = await ifcWindow(site('ft', crs(2223), FT)).save('IFC4X3_ADD2');               // in international feet
const survey = await ifcWindow(site('ft', crs(2277), FT)).save('IFC4X3_ADD2');             // in US survey feet (the numbers, not the place)
/** The file into a project that already holds something → the read alignment's first PI and first PVI. */
const into = async (bytes, units, system) => { const p = site(units, system, { x: 0, y: 0 }); await ifcWindow(p).open(bytes, '-1'); const a = p.state.alignments[1]; return { ...a.pis[0], z: a.pvis[0].z, r: a.pis[1].r }; };

section('IFC: files in other units into a project in international feet');
{
  let q = await into(metres, 'ft', crs(2223));
  near(q.y, 2000000, 1e-6, 'meters: 609,600 m is N 2,000,000'); near(q.x, 700000, 1e-6, 'meters: 213,360 m is E 700,000'); near(q.z, 5000, 1e-6, 'meters: 1,524 m is elevation 5,000'); near(q.r, 400, 1e-6, 'meters: a radius of 121.92 m is 400');
  q = await into(survey, 'ft', crs(2223));
  near(q.y, 2000004.000008, 1e-6, 'US survey feet: N 2,000,000 is N 2,000,004.000008 in international feet');
}

section('IFC: what does not change (US survey feet, no coordinate system, meters)');
for (const [name, system] of [['a project in US survey feet', crs(2277)], ['a project with no coordinate system', null]]) {
  let q = await into(metres, 'ft', system);
  near(q.y, 1999996, 1e-6, name + ': 609,600 m is N 1,999,996'); near(q.x, 699998.6, 1e-6, name + ': 213,360 m is E 699,998.6');
  q = await into(intl, 'ft', system);
  near(q.y, 1999996, 1e-6, name + ': 2,000,000 international feet are 1,999,996');
  q = await into(survey, 'ft', system);
  near(q.y, 2000000, 1e-6, name + ': 2,000,000 US survey feet stay');
}
{
  near((await into(intl, 'm', crs(26949))).y, 609600, 1e-6, 'a project in meters: 2,000,000 international feet are 609,600 m');
  near((await into(survey, 'm', crs(26949))).y, 609601.2192024384, 1e-6, 'a project in meters: 2,000,000 US survey feet are 609,601.219 m');
}

section('IFC: a file in feet opened in an empty project keeps its numbers, in either foot');
/** Open a file in an empty project (which is in meters, so that its own units cannot be the answer) → the window, with the new project. */
const fresh = async (bytes, eg) => { const empty = new Project(); empty.state.units = 'm'; const w = ifcWindow(empty); await w.open(bytes, eg); ok(w.project !== empty && !w.project.state.crs, 'a new project, with no coordinate system'); return w; };
const box = (pts) => [Math.min(...pts.map((q) => q.x)), Math.min(...pts.map((q) => q.y)), Math.max(...pts.map((q) => q.x)), Math.max(...pts.map((q) => q.y)), Math.max(...pts.map((q) => q.z))];
const sameBox = (pts, m) => near(Math.max(...box(pts).map((v, i) => Math.abs(v - [700000, 2000000, 700100, 2000100, 5000][i]))), 0, 1e-6, m);
for (const [foot, code] of [['international feet', 2223], ['US survey feet', 2277]]) for (const schema of ['IFC4X3_ADD2', 'IFC4', 'IFC2X3']) {
  const from = site('ft', crs(code), FT), want = from.state.alignments[0], bytes = await ifcWindow(from).save(schema), name = foot + ', ' + schema;
  const w = await fresh(bytes), p = w.project, a = p.state.alignments[0];
  ok(p.state.units === 'ft', name + ': the project is in feet');
  near(a?.pis[0].y, 2000000, 1e-6, name + ': the start stays at N 2,000,000');
  near(worst(a?.pis, want.pis, ['x', 'y', 'r']), 0, 1e-5, name + ': every PI and radius (largest difference, ft)');
  near(worst(a?.pvis, want.pvis, ['sta', 'z', 'L']), 0, 1e-5, name + ': every PVI (largest difference, ft)');
  near(a?.start, 1000, 1e-9, name + ': the start station');
  sameBox(p.state.surface.tin.pts, name + ': the existing ground');
  if (schema !== 'IFC2X3') ok(w.said.at(-1).includes('EPSG:' + code), name + ': the status line names the system to set: ' + w.said.at(-1));
  ok(!/international/.test(w.notes()), name + ': nothing is converted, and the window says nothing of it');
  sameBox(p2(await fresh(bytes, '-1')), name + ': the ground kept as an extra surface');
}
function p2(w) { return w.project.xtins.get(w.project.extraList()[0].id).pts; }
{
  // the ground as a pad's top: shown in 3D as reference
  const pad = new TextDecoder().decode(intl).replaceAll("'Existing ground'", "'Pad'");
  const w = await fresh(new TextEncoder().encode(pad), '-1'), ref = (w.project.ifcRefs || [])[0], pts = [];
  for (let i = 0; i < (ref?.positions.length || 0); i += 3) pts.push({ x: ref.positions[i], y: ref.positions[i + 1], z: ref.positions[i + 2] });
  ok(pts.length, 'a reference element is read'); if (pts.length) sameBox(pts, 'a reference element');
}
{
  // lengths in international feet, map coordinates in US survey feet (IfcProjectedCRS.MapUnit): the map's numbers stay too
  const text = new TextDecoder().decode(intl), us = new TextDecoder().decode(survey);
  const line = (s, re) => s.split(/\r?\n/).find((l) => re.test(l));
  const unit = line(text, /IFCCONVERSIONBASEDUNIT\(/), ratio = line(us, /IFCMEASUREWITHUNIT\(IFCLENGTHMEASURE\(0\.30480/), id = (l) => /^#\d+/.exec(l)[0], metre = id(line(text, /IFCSIUNIT\([^)]*\.METRE\./));
  const mixed = text.replace(/(IFCPROJECTEDCRS\(.*)#\d+(\);)/, '$1#900002$2').replace(unit, unit + '\n' + ratio.replace(/^#\d+/, '#900001').replace(/#\d+\);/, metre + ');') + '\n' + unit.replace(/^#\d+/, '#900002').replace(/'foot',#\d+/, "'US survey foot',#900001"));
  ok(/IFCPROJECTEDCRS\(.*#900002\);/.test(mixed) && /#900002= ?IFCCONVERSIONBASEDUNIT\(.*#900001\);/.test(mixed), 'a file in international feet whose map unit is the US survey foot');
  near((await fresh(new TextEncoder().encode(mixed))).project.state.alignments[0].pis[0].y, 2000000, 1e-6, 'its map coordinates stay at N 2,000,000');
}
{
  // the size of a foot as other programs write it: rounded, in single precision, or from millimeters
  const sized = (v) => new TextEncoder().encode(new TextDecoder().decode(intl).replace('IFCLENGTHMEASURE(0.3048)', 'IFCLENGTHMEASURE(' + v + ')'));
  for (const v of ['0.30480000376701355', '0.30479999999999996', '0.3048006096', '0.30480061', '0.3048006', '0.304801']) near((await fresh(sized(v))).project.state.alignments[0].pis[0].y, 2000000, 1e-6, 'a foot written as ' + v + ' m: N 2,000,000 stays');
  near((await fresh(sized('0.0254'))).project.state.alignments[0].pis[0].y, 2000000 / 12 * FT_IN_US, 1e-6, 'a file in inches is converted to feet as before');
  const w = ifcWindow(site('ft', null, { x: 0, y: 0 })); await w.open(sized('0.30480000376701355'), '-1');
  ok(/international feet.*no coordinate system/.test(w.notes()), 'an international foot in single precision, converted in a project that holds something: the window says so');
}
{
  const p = (await fresh(metres)).project;
  ok(p.state.units === 'm', 'a file in meters makes a project in meters'); near(p.state.alignments[0].pis[0].y, 609600, 1e-6, 'and keeps its numbers too');
}
{
  // the same file once more, now that the project holds something: converted as long as it has no coordinate system (and the window says so), on the first one when it has
  const w = await fresh(intl), p = w.project;
  await w.open(intl, '-1');
  near(p.state.alignments[1].pis[0].y, 1999996, 1e-6, 'the file again, with no coordinate system: in US survey feet, as Help says');
  ok(/international feet.*no coordinate system/.test(w.notes()), 'and the window says so: ' + w.notes());
  p.state.crs = crs(2223);
  await w.open(intl, '-1');
  near(p.state.alignments[2].pis[0].y, 2000000, 1e-6, 'the file again, with the system set: on the first one');
  ok(!/international/.test(w.notes()), 'with nothing said of it');
}

section('IFC: the property sets name the unit the file is in');
for (const schema of ['IFC4X3_ADD2', 'IFC4', 'IFC2X3']) for (const [units, system, at, unit] of [['ft', 2223, FT, 'foot'], ['ft', 2277, FT, 'US survey foot'], ['ft', null, FT, 'US survey foot'], ['m', 26949, M, 'metre']]) {
  const text = new TextDecoder().decode(await ifcWindow(site(units, system && crs(system), at, units === 'm' ? 0.3048 : 1)).save(schema)), said = [...text.matchAll(/'ProjectUnits',\$,IFCLABEL\('([^']*)'\)/g)].map((q) => q[1]);
  ok(said.length === 2 && said.every((q) => q === unit), `${schema}, ${system ? 'EPSG:' + system : 'no coordinate system'}: the site and the alignment say ${unit} (${said.join(', ')})`);
  if (units === 'ft') ok(text.includes("IFCCONVERSIONBASEDUNIT(") && new RegExp("\\.LENGTHUNIT\\.,'" + unit + "'").test(text), schema + ': the same words as its length unit');
}
{
  // the alignments put into another program's file (align-write.js): its unit, or nothing when it is none of the three
  const { IfcFile } = await mod('ifc/model.js'), { addAlignmentsToIfc43 } = await mod('ifc/align-write.js');
  for (const [name, m, want] of [['international feet', '0.3048', 'foot'], ['inches', '0.0254', undefined]]) {
    const f = IfcFile.open(new TextEncoder().encode(new TextDecoder().decode(intl).replace('IFCLENGTHMEASURE(0.3048)', 'IFCLENGTHMEASURE(' + m + ')')));
    const before = f.ofType('IFCPROPERTYSINGLEVALUE').length, { ids } = addAlignmentsToIfc43(f, [{ name: 'Added', start: 0, h: [{ type: 'LINE', x: 0, y: 0, dir: 0, r0: 0, r1: 0, len: 100 }] }], { units: 'm' });
    const added = f.ofType('IFCPROPERTYSINGLEVALUE').slice(before).find((q) => f.attr(q, 'Name') === 'ProjectUnits');
    ok(ids.length === 1 && (added === undefined ? undefined : f.attr(added, 'NominalValue').value) === want, 'an alignment added to a file in ' + name + ': ' + (want || 'the property is left out'));
  }
}

section('IFC: the file saved beside a project, changed by another program and opened alone');
{
  const NA = await mod('ifc-native.js'), { createNative } = await mod('ifc-native-ui.js');
  for (const [name, code, y] of [['international feet', 2223, 2000000], ['US survey feet', 2277, 2000000]]) {
    const pair = await NA.writePair(site('ft', crs(code), FT), { stem: 'site' });
    const changed = pair.ifcText.replaceAll("'Main'", "'Main street'"), opened = {};
    ok(changed !== pair.ifcText, name + ': the alignment is renamed in the IFC');
    const nat = createNative({ host: { kind: 'desktop' }, project: () => opened.p, openProjectText: async (text) => { opened.p = Project.fromJSON(JSON.parse(text)).project; return true; }, say: (s) => { opened.said = s; }, busy() {}, root: new Node('root') });
    await nat.openFiles([new File([changed], 'site.ifc')]);
    ok(/Main/.test(opened.said), name + ': its alignment is taken from the IFC: ' + opened.said);
    near(opened.p.state.alignments[0].pis[0].y, y, 0.001, name + ': and it stays at N 2,000,000');
    await nat.fix('ifcTake');
    const tin = opened.p.xtins.get(opened.p.extraList()[0]?.id);
    near(Math.min(...(tin?.pts || []).map((q) => q.y)), y, 0.001, name + ": and so does the ground taken from the IFC");
  }
}

// ---------------------------------------------------------------- the Linework window
/** A drawing: a line, a point block, and a feature line as CivilCraft writes them (a 3D polyline that carries its name). */
function dxf(ins, { x, y }, z) {
  const s = [0, 'SECTION', 2, 'HEADER', 9, '$INSUNITS', 70, ins, 0, 'ENDSEC', 0, 'SECTION', 2, 'BLOCKS', 0, 'BLOCK', 2, 'SHOT', 70, 0, 10, 0, 20, 0, 30, 0, 0, 'POINT', 8, '0', 10, 0, 20, 0, 30, 0, 0, 'ENDBLK', 0, 'ENDSEC',
    0, 'SECTION', 2, 'ENTITIES', 0, 'LINE', 8, 'EDGE', 10, x, 20, y, 30, z, 11, x + 100, 21, y, 31, z, 0, 'INSERT', 8, 'SHOTS', 2, 'SHOT', 10, x, 20, y, 30, z,
    0, 'POLYLINE', 8, 'FEAT', 66, 1, 70, 8, 10, 0, 20, 0, 30, 0, 1001, 'CADCRAFT', 1000, CAD_TAG, 1000, 'Curb', 1000, 'none|0|'];
  for (const dx of [0, 50]) s.push(0, 'VERTEX', 8, 'FEAT', 10, x + dx, 20, y, 30, z, 70, 32);
  s.push(0, 'SEQEND', 0, 'ENDSEC', 0, 'EOF');
  return s.join('\n') + '\n';
}
const { install } = await mod('gis-cad-ui.js'), { gisOf, featuresOf } = await mod('gis-layers.js');
/** Open a drawing, tick its block, press Add → where its line, its block's point and its feature line start, and the note under Drawing units. */
async function drawing(ins, at, z, units, system) {
  const p = new Project(); p.state.units = units; p.state.crs = system;
  const host = { reg: { openers: [], commands: new Map() }, el, project: p, root: new Node('root'), say: (s) => { host.said = s; }, busy() {}, refocus() {}, fitAll() {}, refresh() {} };
  await install(host);
  const done = host.cad.open([new File([dxf(ins, at, z)], 'site.dxf')]);
  let dlg = null;
  for (let i = 0; i < 400 && !(dlg = host.root.find('data-cad-dialog')); i++) await new Promise((r) => setTimeout(r, 5));
  const box = dlg.find('data-blk-pick'); box.checked = true; box.onchange();
  const note = dlg.find('data-cad-unit-note').textContent;
  dlg.find('data-cad-go').onclick();
  await done;
  const c = featuresOf(p, gisOf(p).layers.find((l) => /EDGE/.test(l.name)).id)[0].g.c[0][0], s = p.points[0], f = p.state.features[0].pts[0];
  return { line: c, point: [s.x, s.y, s.z], feature: [f.x, f.y, f.z], note };
}
const each = (r, want, tol, m) => { for (const k of ['line', 'point', 'feature']) near(Math.max(...want.map((v, i) => Math.abs(r[k][i] - v))), 0, tol, `${m}: the ${k} is at ${want.join(', ')}: ${r[k]}`); };

section('a drawing into a project in international feet');
{
  let r = await drawing(6, M, 30.48, 'ft', crs(2223));
  each(r, [700000, 2000000, 100], 1e-6, 'in meters'); ok(/by 3\.280839895 into international feet/.test(r.note), 'the note says into which feet: ' + r.note);
  r = await drawing(4, { x: M.x * 1000, y: M.y * 1000 }, 30480, 'ft', crs(2223));
  each(r, [700000, 2000000, 100], 1e-6, 'in millimeters');
  for (const [ins, name] of [[2, 'in feet'], [21, 'in US survey feet']]) {
    r = await drawing(ins, FT, 100, 'ft', crs(2223));
    each(r, [700000, 2000000, 100], 0, name + ', not scaled'); ok(/Read as international feet, the project.s units/.test(r.note), 'and the note says so: ' + r.note);
  }
  r = await drawing(0, FT, 100, 'ft', crs(2223));
  each(r, [700000, 2000000, 100], 0, 'that states no units'); ok(/its coordinates are read as international feet, the project's units/.test(r.note), 'and the note says so: ' + r.note);
  r = await drawing(1, { x: FT.x * 12, y: FT.y * 12 }, 1200, 'ft', crs(2223));
  each(r, [700000, 2000000, 100], 1e-6, 'in inches: 12 to the foot');
}

section('a drawing: what does not change');
for (const [name, system] of [['US survey feet', crs(2277)], ['no coordinate system', null]]) {
  let r = await drawing(6, M, 30.48, 'ft', system);
  each(r, [700000 * FT_IN_US, 2000000 * FT_IN_US, 100 * FT_IN_US], 1e-6, name + ', a drawing in meters'); ok(/by 3\.280833333 into US survey feet/.test(r.note), 'the note: ' + r.note);
  r = await drawing(2, FT, 100, 'ft', system);
  each(r, [700000, 2000000, 100], 0, name + ', a drawing in feet'); ok(/read as US survey feet, the project.s feet, without scaling/.test(r.note), 'the note: ' + r.note);
  r = await drawing(21, FT, 100, 'ft', system);
  each(r, [700000, 2000000, 100], 0, name + ', a drawing in US survey feet'); ok(/Read as US survey feet, the project.s units/.test(r.note), 'the note: ' + r.note);
}
each(await drawing(2, FT, 100, 'm', crs(26949)), [213360, 609600, 30.48], 1e-6, 'a project in meters, a drawing in feet');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
