#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-list-units.mjs — a list of points that states its unit (or whose unit was answered) lands where it belongs: Import points
 * (files-ui.js), a survey list in Progress from surveys (eg-ui.js) and a JobXML field book (jobxml-import.js), each through its own window on a
 * page of plain objects. The rule is the Help's for drawings (open-dwg-dxf.md): in a project in feet, feet of either kind are not scaled.
 *
 * By hand. The US survey foot is 1200/3937 m, the international one 0.3048 m: 2 ppm apart, 4 ft at 2,000,000 ft. The point E 2,000,000,
 * N 1,000,000, Z 5,000 US survey feet is, times 1200/3937, E 609,601.21920 N 304,800.60960 Z 1,524.00305 m. In international feet it would
 * be E 609,600 N 304,800 Z 1,524 m.
 *   node bin/test-civilcraft-list-units.mjs [--build dev|x.y]
 */
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const APP = path.join(REPO, 'public_html/assets/apps/civilcraft', arg('--build') || 'dev');
const manifest = JSON.parse(fs.readFileSync(path.join(APP, 'manifest.json'), 'utf8'));
registerHooks({ resolve(spec, ctx, next) { const m = manifest.imports?.[spec]; if (m && spec !== 'three') return { url: pathToFileURL(path.join(REPO, 'public_html', m)).href, shortCircuit: true }; return next(spec, ctx); } });
const mod = (f) => import(pathToFileURL(path.join(APP, f)).href);
(await mod('i18n.js')).init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });

const kids = (list) => list.flat(9).filter((k) => k !== null && k !== undefined && k !== false);
class Node { constructor(tag, props = {}) { Object.assign(this, { tag, props, list: [], on: {}, dataset: {}, style: {}, value: props.value ?? '', options: [], files: null }); if (props.onclick) this.on.click = props.onclick; }
  append(...k) { this.list.push(...kids(k)); } replaceChildren(...k) { this.list = kids(k); } addEventListener(e, f) { this.on[e] = f; } setAttribute(k, v) { this.props[k] = v; } removeAttribute(k) { delete this.props[k]; } remove() {} show() {} showModal() {} close() {} click() {} focus() {}
  get textContent() { return this.list.map((k) => (typeof k === 'string' ? k : k.textContent)).join(''); } set textContent(s) { this.list = [String(s)]; }
  all(f) { const out = []; const go = (n) => { if (typeof n === 'string') return; if (f(n)) out.push(n); n.list.forEach(go); }; go(this); return out; }
  querySelector(s) { return ((this.parts ||= {})[s] ||= new Node('part')); } querySelectorAll() { return []; }
  getContext() { return { clearRect() {}, fillRect() {} }; } }
globalThis.document = { getElementById: () => null, createElement: (t) => new Node(t), createTextNode: (s) => String(s) };

const C = await mod('crs.js'), PJ = await mod('project.js'), EG = await mod('eg-ui.js'), { mountFiles } = await mod('files-ui.js');
const IU = await import(pathToFileURL(path.join(REPO, 'public_html/assets/js/import-units.js')).href);
C.setCatalog(JSON.parse(fs.readFileSync(path.join(APP, 'crs-db.json'), 'utf8')));
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const at = (p, [x, y, z], tol, m) => ok(!!p && Math.abs(p.x - x) <= tol && Math.abs(p.y - y) <= tol && Math.abs(p.z - z) <= tol, `${m}: ${p && [p.x, p.y, p.z]} vs ${[x, y, z]} (±${tol})`);
const FT = 1200 / 3937, E = 2000000, N = 1000000, Z = 5000, site = [[E, N], [E + 100, N], [E + 100, N + 100], [E, N + 100]];
/** The shell's units question (app-import-units.js): what the list states is used, else the person's answer; its words are the shell's. */
const NAMES = { m: 'Meters', ft: 'Feet', usft: 'US survey feet', mm: 'Millimeters', cm: 'Centimeters', in: 'Inches' };
const dialog = (answer, asked) => { globalThis.ccImportUnits = { statedInText: IU.statedInText, MM_PER: IU.MM_PER, resolve: async ({ file, stated, say }) => {
  if (!stated) asked.push(file);
  const unit = stated || answer; if (!unit) return null;
  const text = `${file.name || file} states its units: ${NAMES[unit]}.`; say(text); return { unit, text };
} }; };
const project = ({ units = 'ft', crs = null } = {}) => { const p = new PJ.Project(); p.state.units = units; p.state.crs = crs ? C.crsFromEntry(C.byCode(crs)) : null; return p; };

/** Import points: open the file, press Import. → the project's points and the last status line. */
async function importList(text, name, { answer = null, ...o } = {}) {
  const p = project(o), said = [], asked = [], imp = new Node('dialog');
  imp.querySelector('[data-imp-second]').options = [0]; dialog(answer, asked);
  const ctx = { ui: { imp }, project: p, view: { fit() {}, invalidateScene() {} }, settings: { order: 'PNEZD' }, picked: new Set(), say: (s) => said.push(s), refresh() {}, refocus() {}, rebind() {}, eg: () => ({}), gisReg: { extents: [] } };
  await mountFiles(ctx).openText(text, name);
  if (o.unit) { imp.querySelector('[data-imp-unit]').value = o.unit; imp.querySelector('[data-imp-unit]').onchange(); }
  const summary = imp.querySelector('[data-imp-summary]').textContent;
  await imp.querySelector('[data-imp-ok]').onclick();
  return { pts: p.points, status: said.at(-1), summary, asked };
}
const list = (head, k, order = 'Point,Northing,Easting,Elevation,Description') => head + '\n' + order + '\n' + site.map(([x, y], i) => [i + 1, y * k, x * k, Z * k, 'GR'].join(',')).join('\n') + '\n';
const HAND = [E, N, Z], M = [609601.2192024, 304800.6096012, 1524.0030480];

{ // Import points, a project in feet with no coordinate system
  for (const [unit, head] of [['usft', '# units: US survey feet'], ['ft', '# units: feet']]) {
    const r = await importList(list(head, 1), 'feet.csv');
    at(r.pts[0], HAND, 0, `a list that states ${unit}: not moved at all`);
    ok(!r.asked.length && r.status.endsWith(`feet.csv states its units: ${NAMES[unit]}. The file’s numbers are used as they are.`), 'and the status line says so: ' + r.status);
  }
  const a = await importList(list('# job 12', 1), 'plain.csv', { answer: 'usft' });
  at(a.pts[2], [E + 100, N + 100, Z], 0, 'answered US survey feet: not moved'); ok(a.asked.length === 1, 'asked once');
  const m = await importList(list('# units: meters', FT), 'meters.csv');
  at(m.pts[0], HAND, 1e-6, 'a list in meters: by the US survey foot');
  ok(m.status.endsWith('meters.csv states its units: Meters. The file’s coordinates are multiplied by 3.280833333 into US survey feet.'), 'and the status line says what was done: ' + m.status);
  at((await importList(list('# units: mm', FT * 1000), 'mm.csv')).pts[0], HAND, 1e-6, 'a list in millimeters: the same place');
  at((await importList(list('# units: inches', 12), 'in.csv')).pts[0], HAND, 1e-6, 'a list in inches: 12 to the project’s foot, as in a drawing');
  const none = await importList('# units: meters\nPoint,Northing,Easting,Elevation,Description\n1,304800.6096012,609601.2192024,,GR\n', 'flat.csv');
  ok(none.pts[0].z === null && Math.abs(none.pts[0].x - E) < 1e-6, 'a point without an elevation stays without one');
}
{ // the project's coordinate system says which foot
  at((await importList(list('# units: meters', FT), 'm.csv', { crs: 2232 })).pts[0], HAND, 1e-6, 'a system in US survey feet, a list in meters');
  const i = await importList(list('# units: meters', 0.3048), 'm.csv', { crs: 2256 });
  at(i.pts[0], HAND, 1e-6, 'a system in international feet: 609,600 m is 2,000,000 ft'); ok(/multiplied by 3\.280839895 into feet\.$/.test(i.status), 'said: ' + i.status);
  for (const [crs, head] of [[2232, '# units: feet'], [2256, '# units: US survey feet'], [2256, '# units: feet']]) at((await importList(list(head, 1), 'f.csv', { crs })).pts[0], HAND, 0, `EPSG ${crs}, "${head}": not moved`);
}
{ // a project in meters: each foot by its own size
  at((await importList(list('# units: US survey feet', 1), 'us.csv', { units: 'm' })).pts[0], M, 1e-6, 'US survey feet into meters');
  at((await importList(list('# units: feet', 1), 'intl.csv', { units: 'm' })).pts[0], [609600, 304800, 1524], 1e-6, 'feet into meters');
  const r = await importList(list('# units: meters', 1), 'm.csv', { units: 'm' }); at(r.pts[0], HAND, 0, 'meters into meters'); ok(r.status.endsWith('used as they are.'), 'said');
}

{ // Progress from surveys: the list covers the 100 × 100 ft site exactly, one foot down where the design is two: 50 %, all of the site covered
  const flat = (z) => ({ elevationAt: (x, y) => (x >= E && x <= E + 100 && y >= N && y <= N + 100 ? z : null), stats: () => ({ bounds: { minX: E, minY: N, maxX: E + 100, maxY: N + 100 } }) });
  const compare = async (head, k) => {
    const p = project(), root = new Node('root'), said = [], asked = []; let pick = null; dialog(null, asked);
    const eg = EG.createEg({ el: (tag, props, ...c) => { const n = new Node(tag, props || {}); n.append(...c); if (n.props.type === 'file') pick = n; return n; }, root, project: () => p, units: () => p.state.units, say: (s) => said.push(s), ground: () => flat(Z), graded: () => ({ surface: flat(Z - 2), regions: [] }), fileStem: () => 'x', download() {} });
    eg.command('eg-progress'); const find = (key) => root.list.at(-1).all((n) => key in n.props)[0];
    find('data-eg-pg-clear').on.click();
    const rows = []; for (let x = 0; x <= 100; x += 10) for (let y = 0; y <= 100; y += 10) rows.push([(E + x) * k, (N + y) * k, (Z - 1) * k].join(','));
    pick.files = [new File([head + '\n' + rows.join('\n')], 'survey.csv', { lastModified: 1 })]; await pick.on.change();
    find('data-eg-pg-run').on.click();
    return { row: p.state.progress?.[0], said: said.at(-1) };
  };
  for (const [head, k, words] of [['units: US survey feet', 1, 'used as they are.'], ['units: feet', 1, 'used as they are.'], ['units: meters', FT, 'multiplied by 3.280833333 into US survey feet.']]) {
    const { row, said } = await compare(head, k);
    ok(row?.covered === 1 && Math.abs(row.cutDone - 10000) < 5 && Math.abs(row.pct - 50) < 0.05, `a survey list, "${head}": covers the whole site, 50 % done: ${JSON.stringify(row)}`);
    ok(said.endsWith(words), 'and the status line says what was done: ' + said);
  }
}
{ // a JobXML field book: meters unless the person says otherwise
  const job = (k) => `<?xml version="1.0"?><JOBFile><FieldBook><PointRecord><Name>1</Name><Grid><North>${N * k}</North><East>${E * k}</East><Elevation>${Z * k}</Elevation></Grid></PointRecord></FieldBook></JOBFile>`;
  at((await importList(job(FT), 'job.jxl', { unit: 'm' })).pts[0], HAND, 1e-6, 'a field book in meters: by the US survey foot, as before');
  at((await importList(job(0.3048), 'job.jxl', { unit: 'm', crs: 2256 })).pts[0], HAND, 1e-6, 'and by the international foot when the project’s system is in it');
  const f = await importList(job(1), 'job.jxl', { unit: 'ft' }); at(f.pts[0], HAND, 0, 'chosen as international feet: not moved'); ok(/The file’s numbers are used as they are\./.test(f.summary), 'and the window says so: ' + f.summary);
  at((await importList(job(1), 'job.jxl', { unit: 'usft', units: 'm' })).pts[0], M, 1e-6, 'US survey feet into a project in meters');
}
console.log(`list units: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
