#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-survey-cloud.mjs — Progress from surveys: a LAS survey lands in the project's coordinates and units, or is not used (survey-cloud.js,
 * and the window itself, eg-ui.js, on a page of plain objects). LAS files are written here, byte by byte, from the ASPRS LAS specification.
 *
 * By hand. Colorado Central (state plane) is one projection with two units: EPSG 26954 in meters, EPSG 2232 in US survey feet, both with their false
 * origin at the same place (914401.8289 m = 3,000,000 ft; 304800.6096 m = 1,000,000 ft). So a place in 2232 is its place in 26954 × 3937/1200.
 * The site: 100 × 100 ft of flat ground at 5000 ft, designed 2 ft lower: 20,000 ft³ to cut. A survey at 4999 ft has cut half: 10,000 ft³, 50 %.
 * UTM: the zone's origin (37°50' N, 105°30' W) is 3,000,000 / 1,000,000 ft in 2232; its UTM 13 N place comes from Snyder's series (USGS Professional
 * Paper 1395, eq. 3-21, 8-9, 8-10), written out below, not from the app.
 *   node bin/test-civilcraft-survey-cloud.mjs [--build dev|x.y]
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
const C = await mod('crs.js'), PJ = await mod('project.js'), EG = await mod('eg-ui.js');
C.setCatalog(JSON.parse(fs.readFileSync(path.join(APP, 'crs-db.json'), 'utf8')));
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const near = (a, b, tol, m) => ok(Number.isFinite(a) && Math.abs(a - b) <= tol, `${m}: ${a} vs ${b} (±${tol})`);
const crs = (code) => C.crsFromEntry(C.byCode(code));
const FT = 1200 / 3937, SF = 3937 / 1200;   // the US survey foot in meters, and back

// ------------------------------------------------------------------ LAS files
/** pts [[x, y, z, class]] → a LAS 1.2 file (format 0) with GeoKeys, or LAS 1.4 (format 6) with a WKT. keys { id: value }. */
function las(name, pts, { keys = null, wkt = null, scale = 0.0001 } = {}) {
  const v14 = !!wkt, head = v14 ? 375 : 227, rec = v14 ? 30 : 20, sc = Array.isArray(scale) ? scale : [scale, scale, scale];
  let body = null, id = 0;
  if (wkt) { body = Buffer.from(wkt + '\0'); id = 2112; }
  else if (keys) { const e = Object.entries(keys); body = Buffer.alloc(8 + 8 * e.length); [1, 1, 0, e.length].forEach((v, i) => body.writeUInt16LE(v, 2 * i)); e.forEach(([k, v], i) => [Number(k), 0, 1, v].forEach((n, j) => body.writeUInt16LE(n, 8 + 8 * i + 2 * j))); id = 34735; }
  const at = head + (body ? 54 + body.length : 0), b = Buffer.alloc(at + rec * pts.length);
  b.write('LASF', 0); b[24] = 1; b[25] = v14 ? 4 : 2; b.writeUInt16LE(head, 94); b.writeUInt32LE(at, 96); b.writeUInt32LE(body ? 1 : 0, 100); b[104] = v14 ? 6 : 0; b.writeUInt16LE(rec, 105);
  b.writeUInt32LE(v14 ? 0 : pts.length, 107); if (v14) b.writeBigUInt64LE(BigInt(pts.length), 247);
  const lo = [0, 1, 2].map((i) => Math.min(...pts.map((p) => p[i]))), hi = [0, 1, 2].map((i) => Math.max(...pts.map((p) => p[i]))), off = lo.map((v) => Math.floor(v));
  for (let i = 0; i < 3; i++) { b.writeDoubleLE(sc[i], 131 + 8 * i); b.writeDoubleLE(off[i], 155 + 8 * i); b.writeDoubleLE(hi[i], 179 + 16 * i); b.writeDoubleLE(lo[i], 187 + 16 * i); }
  if (body) { b.write('LASF_Projection', head + 2); b.writeUInt16LE(id, head + 18); b.writeUInt16LE(body.length, head + 20); body.copy(b, head + 54); }
  pts.forEach((p, n) => { const o = at + rec * n; for (let i = 0; i < 3; i++) b.writeInt32LE(Math.round((p[i] - off[i]) / sc[i]), o + 4 * i); if (v14) b[o + 16] = p[3] ?? 1; else b[o + 15] = p[3] ?? 1; });
  return new File([b], name, { lastModified: 1 });
}
const PCS = 3072, GCS = 2048, MODEL = 1024, VUNIT = 4099, M = 9001, INTL = 9002, US = 9003;
// the site in the state plane, US survey feet; the cloud covers 30 ft more on every side, a point every 3 ft
const X0 = 3100000, Y0 = 1700000, Z = 5000, grid = (z, step = 3) => { const out = []; for (let x = -30; x <= 130; x += step) for (let y = -30; y <= 130; y += step) out.push([X0 + x, Y0 + y, z]); return out; };
const inM = (p) => [p[0] * FT, p[1] * FT, p[2] * FT];
const cloudM = (keys = {}, name = 'flight-m.las') => las(name, grid(Z - 1).map(inM), { keys: { [MODEL]: 1, [PCS]: 26954, [VUNIT]: M, ...keys } });

// ------------------------------------------------------------------ the window, on a page of plain objects
const kids = (list) => list.flat(9).filter((k) => k !== null && k !== undefined && k !== false);
class Node { constructor(tag, props = {}) { Object.assign(this, { tag, props, list: [], on: {}, value: props.value ?? '', files: null }); if (props.onclick) this.on.click = props.onclick; }
  append(...k) { this.list.push(...kids(k)); } replaceChildren(...k) { this.list = kids(k); } addEventListener(e, f) { this.on[e] = f; } setAttribute(k, v) { this.props[k] = v; } removeAttribute(k) { delete this.props[k]; } remove() {} show() {} close() {} click() {}
  get textContent() { return this.list.map((k) => (typeof k === 'string' ? k : k.textContent)).join(''); } set textContent(s) { this.list = [String(s)]; }
  all(f) { const out = []; const go = (n) => { if (typeof n === 'string') return; if (f(n)) out.push(n); n.list.forEach(go); }; go(this); return out; }
  getContext() { return { clearRect() {}, fillRect() {} }; } }
globalThis.document ??= { getElementById: () => null };
const flat = (z) => ({ elevationAt: (x, y) => (x >= X0 && x <= X0 + 100 && y >= Y0 && y <= Y0 + 100 ? z : null), stats: () => ({ bounds: { minX: X0, minY: Y0, maxX: X0 + 100, maxY: Y0 + 100 } }) });
/** The person's part: open the window, choose the file, press Compare. answer: what they say when asked for units (undefined: no dialog on the page). */
async function person(file, { crs: pc, units = 'ft', answer, spacing, ground } = {}) {
  const project = new PJ.Project(); project.state.units = units; project.state.crs = pc ? crs(pc) : null;
  const root = new Node('root'), asked = [], said = []; let pick = null;   // the file box is never on the page: the button opens it
  if (answer === undefined) delete globalThis.ccImportUnits;
  else globalThis.ccImportUnits = { MM_PER: {}, resolve: async (q) => { asked.push(q); const a = Array.isArray(answer) ? answer[asked.length - 1] : answer; return a ? { unit: a, text: a } : null; } };
  const eg = EG.createEg({ el: (tag, props, ...k) => { const n = new Node(tag, props || {}); n.append(...k); if (n.props.type === 'file') pick = n; return n; }, root, project: () => project, units: () => project.state.units, say: (s) => said.push(s), ground: () => flat(Z), graded: () => ({ surface: flat(Z - 2), regions: [] }), fileStem: () => 'x', download() {} });
  eg.command('eg-progress');
  const body = () => root.list.at(-1), find = (k) => body().all((n) => k in n.props);
  find('data-eg-pg-clear')[0].on.click();
  if (spacing) { const i = body().all((n) => n.props.id === 'eg-pg-sp')[0]; i.value = String(spacing); i.on.change(); }
  if (ground) { const g = body().all((n) => n.props.id === 'eg-pg-gr')[0]; if (g) { g.value = ground; g.on.change(); } }
  pick.files = [file]; await pick.on.change();
  const status = body().textContent, rows = find('data-eg-pg-surveys').flatMap((n) => n.all((x) => x.tag === 'tr')).length - 1;
  find('data-eg-pg-run')[0].on.click();
  return { status, how: find('data-eg-pg-how').map((n) => n.textContent).join(' | '), added: Math.max(0, rows), row: project.state.progress?.[0] || null, asked, said, after: body().textContent };
}
const half = (r, m) => { ok(r.added === 1 && !!r.row, m + ': added and compared' + (r.row ? '' : ' — ' + r.after.slice(-200))); near(r.row?.cutDone, 10000, 5, m + ': 10,000 ft³ of the 20,000 are cut'); near(r.row?.pct, 50, 0.05, m + ': 50 %'); near(r.row?.covered, 1, 1e-9, m + ': the whole site is covered'); };

{ // meters into feet: one projection, two units
  const r = await person(cloudM(), { crs: 2232, answer: 'ft' });
  half(r, 'a cloud in meters in a project in US survey feet');
  ok(!r.asked.length, 'a file that says everything is not asked about');
  ok(/Converted from NAD83 \/ Colorado Central \(EPSG:26954\) to the project’s NAD83 \/ Colorado Central \(ftUS\) \(EPSG:2232\)/.test(r.how) && /Elevations converted from meters \(× 3\.2808333\)/.test(r.how), 'the window says what was converted: ' + r.how);
}
{ // heights in another unit than the plan
  half(await person(las('mixed.las', grid(Z - 1).map((p) => [p[0], p[1], p[2] * FT]), { keys: { [MODEL]: 1, [PCS]: 2232, [VUNIT]: M } }), { crs: 2232 }), 'plan in US survey feet, heights in meters');
  half(await person(las('mixed2.las', grid(Z - 1).map((p) => [p[0] * FT, p[1] * FT, p[2]]), { keys: { [MODEL]: 1, [PCS]: 26954, [VUNIT]: US } }), { crs: 2232 }), 'plan in meters, heights in US survey feet');
}
{ // heights the file does not state are asked about, and only they
  const f = () => las('noheights.las', grid(Z - 1).map(inM), { keys: { [MODEL]: 1, [PCS]: 26954 } });
  const r = await person(f(), { crs: 2232, answer: 'm' });
  half(r, 'heights answered as meters');
  ok(r.asked.length === 1 && r.asked[0].suggest === 'm' && r.asked[0].choices.join() === 'ft,usft,m' && r.asked[0].stated === null && /elevation/.test(r.asked[0].format), 'one question, about the elevations, with the plan’s unit suggested');
  const no = await person(f(), { crs: 2232, answer: null });
  ok(no.added === 0 && no.row === null && /noheights\.las was not used: its units were not given/.test(no.status), 'cancelled: nothing is added, and that is said');
  const g = await person(f(), { crs: 2232 });
  half(g, 'no units dialog on the page: heights as the plan'); ok(/does not say which unit its elevations are in: they are taken as meters/.test(g.how), 'and that is said: ' + g.how);
  const again = await person(f(), { crs: 2232, answer: ['mm', 'm'] });
  half(again, 'a remembered answer that is no survey unit'); ok(again.asked.length === 2 && again.asked[1].again === true, 'is asked again');
}
{ // a project with no coordinate system
  const r = await person(cloudM(), {});
  ok(r.added === 0 && r.row === null && /flight-m\.las is in NAD83 \/ Colorado Central \(EPSG:26954\), not in feet, and the project has no coordinate system/.test(r.status), 'a cloud in meters, a project in feet with no system: not used, and why: ' + r.status.slice(-300));
  const d = await person(las('deg.las', [[-105.5, 37.8, 1500], [-105.4, 37.8, 1500], [-105.4, 37.9, 1500]], { keys: { [MODEL]: 2, [GCS]: 4269, [VUNIT]: M }, scale: 1e-7 }), {});
  ok(d.added === 0 && /deg\.las is in NAD83 \(EPSG:4269\), not in feet/.test(d.status), 'a cloud in degrees: not used, and why');
  const s = await person(las('same-unit.las', grid(Z - 1), { keys: { [MODEL]: 1, [PCS]: 2232, [VUNIT]: US } }), {});
  half(s, 'a cloud in feet, a project in feet with no system'); ok(/The project has no coordinate system: the file’s coordinates \(NAD83 \/ Colorado Central \(ftUS\) \(EPSG:2232\)\) are used as they are/.test(s.how), 'and that is said');
}
{ // a file with no coordinate system
  const feet = () => las('plain.las', grid(Z - 1)), meters = () => las('plain-m.las', grid(Z - 1).map(inM));
  const m = await person(meters(), { answer: 'm' });
  half(m, 'no system anywhere, answered meters'); ok(m.asked.length === 1 && m.asked[0].suggest === 'ft' && /Converted from meters to US survey feet/.test(m.how), 'asked once for the whole file, and said');
  for (const a of ['ft', 'usft']) { const r = await person(feet(), { answer: a }); half(r, 'no system anywhere, answered ' + a); ok(/numbers are used as they are/.test(r.how), 'a foot is the project’s foot: nothing moves'); }
  half(await person(feet()), 'no system, no units dialog: the numbers as they are');
  const p = await person(feet(), { crs: 2232, answer: 'usft' });
  half(p, 'the project has a system in US survey feet'); ok(p.asked[0]?.suggest === 'usft' && /taken as the project’s/.test(p.how), 'its own foot is suggested, and the coordinates are taken as the project’s');
  const c = await person(feet(), { answer: null }); ok(c.added === 0 && c.row === null, 'cancelled: nothing is added');
}
{ // the thinning distance is typed in project units: 6 ft, not 6 m
  const r = await person(cloudM(), { crs: 2232, spacing: 6 });
  const n = Number(/Points\D*[\d-]*?flight-m\.las(\d+)/.exec(r.after.replace(/\s/g, ''))?.[1]);
  half(r, 'thinned to 6 ft'); near(n, 27 * 27, 60, 'one point in each 6 × 6 ft of 160 × 160 ft');
}

// ------------------------------------------------------------------ a cloud with ground points (class 2): those are the ground
const KEYS = { keys: { [MODEL]: 1, [PCS]: 2232, [VUNIT]: US } }, G = Z - 1, W = { crs: 2232 };
const cloud = (f, name = 'classified.las') => las(name, grid(G).flatMap(([x, y]) => f(x - X0, y - Y0).map(([z, c]) => [x, y, z, c])), KEYS);   // the cells of grid(): 54 × 54 = 2,916
const inside = (x, y) => x >= 30 && x <= 70 && y >= 30 && y <= 70, OWN = /The file’s own ground points \(class 2\) were used: ([\d,]+) of the ([\d,]+) thinning cells with points have one/;
{ // a building 40 ft wide, 12 ft high: 14 × 14 = 196 of the points (30, 33 … 69 ft) are its roof. Under it the ground runs straight
  const roof = (c) => cloud((x, y) => (inside(x, y) ? [[G + 12, 6]] : [[G, c]]));
  const r = await person(roof(2), W);
  half(r, 'a classified building is not ground'); ok(OWN.exec(r.how)?.slice(1).join() === '2,720,2,916', 'the window says whose ground it is, and in how many cells: ' + r.how);
  const find = await person(roof(2), { ...W, ground: 'find' }), none = await person(roof(1), W);
  ok(find.row.cutDone === none.row.cutDone && find.row.pct === none.row.pct && !/class 2/.test(find.how + none.how), 'Ground set to Find the ground myself: as a file with no ground points, ' + find.row.pct + ' vs ' + none.row.pct);
}
{ // other classes under and over the ground: returns left in class 1, water, key points and overlap are as little ground as a plant is
  for (const [c, dz] of [[1, -0.5], [9, -1], [8, -0.8], [12, -0.3], [3, 0.7]]) half(await person(cloud((x, y) => [[G, 2], ...((x + y) % 9 ? [] : [[G + dz, c]])]), W), `class ${c}, ${dz} ft from the ground`);
  half(await person(cloud((x, y) => ((x + y) % 9 ? [[G + 0.7, 3]] : [[G, 2]])), W), 'plants 0.7 ft high over two thirds of the ground');
}
{ // ground points in the west half only, x up to 48 ft of 100: no ground is made up for the east
  const r = await person(cloud((x) => [[G, x < 50 ? 2 : 1]]), W);
  near(r.row?.covered, 0.48, 0.006, 'ground points over part of the site: the rest is not covered'); near(r.row?.cutDone, 4800, 60, 'and not counted'); ok(OWN.exec(r.how)?.slice(1).join() === '1,458,2,916', 'and how much of the cloud has them is said: ' + r.how);
}
{ // one or two ground points make no surface: the whole cloud is used, as of a file with none
  const r = await person(cloud((x, y) => [[G, y === 0 && (x === 0 || x === 3) ? 2 : 1]]), W);
  half(r, 'two ground points'); ok(/Thinning cells with ground points \(class 2\): 2, too few for a surface\. The ground was found from all the points instead/.test(r.how), 'and that is said: ' + r.how);
}

{ // control points in class 2, 12 of them, the rest not classified; the middle, 40 × 40 ft, not dug yet: the window says how few they are and what to do
  const at = (x, y) => [-30, 30, 90, 129].includes(x) && [-30, 60, 129].includes(y), f = () => cloud((x, y) => [[inside(x, y) ? Z : G, at(x, y) ? 2 : 1]]);
  const r = await person(f(), W), find = await person(f(), { ...W, ground: 'find' }), HINT = /That is less than half.* set Ground to “Find the ground myself \(drone clouds, no ground class\)” and add the survey again/;
  ok(/used: 12 of the 2,916 /.test(r.how) && HINT.test(r.how), 'a few classified points: that is said, and what to do: ' + r.how); ok(!HINT.test(find.how), 'and not once it is done');
  near(find.row?.cutDone, 8233, 15, 'and that gives the right volume: 10,000 less what still stands, 1 ft high, 39 × 39 ft on top and 45 × 45 at its foot: (1,521 + 2,025 + 1,755) ÷ 3 = 1,767');
  const line = await person(cloud((x, y) => [[G, y === 0 && x % 30 === 0 ? 2 : 1]]), W);
  ok(line.added === 0 && /A surface could not be made from those points\./.test(line.status) && HINT.test(line.status), 'ground points in one line: not added, and what to do is said: ' + line.status.slice(-300));
}

// ------------------------------------------------------------------ the module: where a point belongs
const S = await mod('survey-cloud.js').catch(() => null);
ok(!!S, 'survey-cloud.js is there');
if (S) {
  const read = (file, o) => S.readSurveyCloud(file, { units: 'ft', crs: null, ...o });
  { // ground points need no lowest one: that would sit under the ground by the scatter of the measurement. One cell of 10 ft: the point nearest its center
    const { points } = await read(las('near.las', [[X0 + 5, Y0 + 5, 300, 2], [X0 + 1, Y0 + 1, 299.8, 2], [X0 + 5, Y0 + 5.1, 298, 1], [X0 + 15, Y0 + 5, 300.1, 2], [X0 + 25, Y0 + 5, 300.2, 2], [X0 + 35, Y0 + 5, 305, 6]], KEYS), { ...W, crs: crs(2232), spacing: 10 });
    ok(JSON.stringify(points.map((p) => [p.x - X0, Math.round(p.z * 1000) / 1000, p.cls])) === '[[5,300,2],[15,300.1,2],[25,300.2,2]]', 'one ground point per cell, the nearest to its center: ' + JSON.stringify(points));
  }
  { // one point in meters: x 944881.88976378 m is 3,100,000 US survey feet
    const { points } = await read(las('one.las', [[944881.8898, 518161.0363, 1524.0030]], { keys: { [MODEL]: 1, [PCS]: 26954, [VUNIT]: M } }), { crs: crs(2232), spacing: 10 });
    near(points[0].x, 3100000, 0.001, 'easting in US survey feet'); near(points[0].y, 1700000, 0.001, 'northing'); near(points[0].z, 5000, 0.001, 'height');
  }
  { // and the other way: a cloud in feet, a project in meters
    const { points } = await read(las('feet.las', [[X0, Y0, Z]], { keys: { [MODEL]: 1, [PCS]: 2232, [VUNIT]: US } }), { units: 'm', crs: crs(26954), spacing: 10 });
    near(points[0].x, 944881.88976, 0.001, 'easting in meters'); near(points[0].y, 518161.03632, 0.001, 'northing'); near(points[0].z, 1524.00305, 0.0001, 'height');
  }
  { // UTM, by Snyder's series on GRS 80
    const a = 6378137, f = 1 / 298.257222101, e2 = 2 * f - f * f, ep2 = e2 / (1 - e2), rad = Math.PI / 180, lat = 37.8333333333333 * rad;
    const N = a / Math.sqrt(1 - e2 * Math.sin(lat) ** 2), T = Math.tan(lat) ** 2, Cc = ep2 * Math.cos(lat) ** 2, A = -0.5 * rad * Math.cos(lat);
    const Mm = a * ((1 - e2 / 4 - 3 * e2 ** 2 / 64 - 5 * e2 ** 3 / 256) * lat - (3 * e2 / 8 + 3 * e2 ** 2 / 32 + 45 * e2 ** 3 / 1024) * Math.sin(2 * lat) + (15 * e2 ** 2 / 256 + 45 * e2 ** 3 / 1024) * Math.sin(4 * lat) - (35 * e2 ** 3 / 3072) * Math.sin(6 * lat));
    const x = 500000 + 0.9996 * N * (A + (1 - T + Cc) * A ** 3 / 6 + (5 - 18 * T + T * T + 72 * Cc - 58 * ep2) * A ** 5 / 120);
    const y = 0.9996 * (Mm + N * Math.tan(lat) * (A * A / 2 + (5 - T + 9 * Cc + 4 * Cc * Cc) * A ** 4 / 24 + (61 - 58 * T + T * T + 600 * Cc - 330 * ep2) * A ** 6 / 720));
    const { points, notes } = await read(las('utm.las', [[x, y, 100]], { keys: { [MODEL]: 1, [PCS]: 26913, [VUNIT]: US } }), { crs: crs(2232), spacing: 10 });
    near(points[0].x, 3000000, 0.01, 'the zone’s origin from UTM: easting'); near(points[0].y, 1000000, 0.01, 'northing'); near(points[0].z, 100, 1e-9, 'a height in US survey feet stays');
    ok(!/shift/.test(notes.join()), 'one datum: no word about a shift');
    const w = await read(las('wgs.las', [[x, y, 100]], { keys: { [MODEL]: 1, [PCS]: 32613, [VUNIT]: M } }), { crs: crs(2232), spacing: 10 });
    ok(/The shift between WGS 84 and NAD83 is known to a few meters/.test(w.notes.join(' ')), 'WGS 84 to NAD83: how well the shift is known is said');
  }
  { // degrees, with a project system to convert them to
    const { points } = await read(las('deg2.las', [[-105.5, 37.8333333, 1524.003]], { keys: { [MODEL]: 2, [GCS]: 4269, [VUNIT]: M }, scale: [1e-7, 1e-7, 1e-4] }), { crs: crs(2232), spacing: 10 });
    near(points[0].x, 3000000, 0.05, 'longitude and latitude: easting'); near(points[0].y, 1000000, 0.05, 'northing'); near(points[0].z, 5000, 0.001, 'height');
  }
  { // international feet are not US survey feet: 2 millionths, 10 ft in 5 million
    const { points } = await read(las('intl.las', [[X0, Y0, 5000000 / 1000]], { keys: { [MODEL]: 1, [PCS]: 2232, [VUNIT]: INTL } }), { crs: crs(2232), spacing: 10 });
    ok(points[0].x === X0 && points[0].y === Y0, 'one system: the plan is untouched'); near(points[0].z, 5000 * 0.3048 / FT, 1e-6, 'a height in international feet: 4999.99');
  }
  { // a file with no system: feet of either kind are the project's feet (2 ppm of 3,100,000 ft is 6.2 ft), meters go through the project's own foot
    const plain = (p) => las('plain1.las', [p]), us = [X0 * FT, Y0 * FT, Z * FT], intl = [X0 * 0.3048, Y0 * 0.3048, Z * 0.3048], feet = [X0, Y0, Z];
    for (const [m, p, answer, o, want] of [
      ['a project in US survey feet, answered feet', feet, 'ft', { crs: crs(2232) }, feet], ['a project in US survey feet, answered US survey feet', feet, 'ftUS', { crs: crs(2232) }, feet],
      ['a project in international feet, answered US survey feet', feet, 'ftUS', { crs: crs(2256) }, feet], ['a project in feet with no system, answered feet', feet, 'ft', {}, feet],
      ['meters, a project in feet with no system', us, 'm', {}, feet], ['meters, a project in US survey feet', us, 'm', { crs: crs(2232) }, feet], ['meters, a project in international feet', intl, 'm', { crs: crs(2256) }, feet],
      ['a project in meters, answered feet', feet, 'ft', { units: 'm' }, intl], ['a project in meters, answered US survey feet', feet, 'ftUS', { units: 'm', crs: crs(26954) }, us],
    ]) {
      const { points: [q], notes } = await read(plain(p), { ...o, spacing: 10, ask: async () => answer });
      ok(Math.max(Math.abs(q.x - want[0]), Math.abs(q.y - want[1]), Math.abs(q.z - want[2])) < 0.001, `no system in the file, ${m}: ${[q.x, q.y, q.z]} vs ${want}`);
      ok(/Converted from/.test(notes.join()) === (p !== want), m + ': said only when it was converted: ' + notes.join(' '));
    }
    const { points: [h] } = await read(las('zonly.las', [feet], { keys: { [MODEL]: 1, [VUNIT]: INTL } }), { crs: crs(2232), spacing: 10, ask: async () => 'ftUS' });
    near(h.z, Z, 1e-6, 'heights the file states in feet, no system: the project’s feet too');
  }
  { // LAS 1.4 with a compound system: horizontal and vertical in one text
    const h = 'PROJCS["NAD83 / Colorado Central",GEOGCS["NAD83",DATUM["North_American_Datum_1983",SPHEROID["GRS 1980",6378137,298.257222101]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]],PROJECTION["Lambert_Conformal_Conic_2SP"],PARAMETER["standard_parallel_1",39.75],PARAMETER["standard_parallel_2",38.45],PARAMETER["latitude_of_origin",37.8333333333333],PARAMETER["central_meridian",-105.5],PARAMETER["false_easting",914401.8289],PARAMETER["false_northing",304800.6096],UNIT["metre",1],AUTHORITY["EPSG","26954"]]';
    const wkt = `COMPD_CS["NAD83 / Colorado Central [m] + NAVD88 height (ftUS)",${h},VERT_CS["NAVD88 height (ftUS)",VERT_DATUM["North American Vertical Datum 1988",2005],UNIT["US survey foot",0.304800609601219],AXIS["Up",UP]]]`;
    half(await person(las('compound.las', grid(Z - 1).map((p) => [p[0] * FT, p[1] * FT, p[2]]), { wkt }), { crs: 2232 }), 'a compound system: plan in meters, heights in US survey feet, both read from the file');
    ok(C.crsFromPrj(h).crs.code === 26954 && C.crsFromPrj(wkt).crs.code === 26954, 'its horizontal part is the system itself');
  }
  { // already in the project's system and unit: to the bit what it was (the thinning written out as the window had it)
    const { readLasHeader, scanPoints } = await mod('las.js'), { Thinner } = await mod('thin.js');
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, pts = Array.from({ length: 20000 }, () => [1100000 + 900 * rnd(), Y0 + 700 * rnd(), Z + 40 * rnd(), rnd() < 0.05 ? 7 : 1]);
    const file = las('same.las', pts, { keys: { [MODEL]: 1, [PCS]: 2232, [VUNIT]: US }, scale: 0.01 }), h = await readLasHeader(file);
    for (const spacing of [0, 25]) {
      const cell = spacing || Math.max(0.5, Math.sqrt(((h.max[0] - h.min[0]) * (h.max[1] - h.min[1])) / 400000) || 1), th = new Thinner({ cell, mode: 'lowest', max: 2e6 });
      await scanPoints(file, h, (x, y, z, c) => { if (c !== 7 && c !== 18) th.add(x, y, z, c); });
      const r = await read(file, { crs: crs(2232), spacing });
      ok(r.cell === cell && r.points.length > 500 && JSON.stringify(r.points) === JSON.stringify(th.points()), `the project’s own system and unit: the same ${th.count} points, spacing ${spacing}`);
    }
  }
  { // the automatic cell comes from the cloud's size in the project: 1000 × 1000 m is 3280.83 ft square, so a cell of 5.19 ft
    const { cell } = await read(las('km.las', [[900000, 500000, 0], [901000, 501000, 0]], { keys: { [MODEL]: 1, [PCS]: 26954, [VUNIT]: M } }), { crs: crs(2232) });
    near(cell, 1000 * SF / Math.sqrt(400000), 0.001, 'automatic cell, in feet');
  }
  { // California zone 5: eastings of 6.5 million feet, fine cells: more than 2,097,152 cells from 0,0 the thinning cannot number them, and dropped every point
    const far = grid(300).map(([x, y, z]) => [x - X0 + 6500000, y - Y0 + 1850000, z]);
    const { points } = await read(las('ca5.las', far, { keys: { [MODEL]: 1, [PCS]: 2229, [VUNIT]: US } }), { crs: crs(2229) });
    near(points.length, far.length, 0, 'far from 0,0 every point is kept');
    // a header whose box was left empty, or is no number, or is stretched by one stray point: the points are there all the same
    const box = async (f, v) => { const b = Buffer.from(await f.arrayBuffer()); for (let o = 179; o < 227; o += 8) b.writeDoubleLE(v, o); return new File([b], f.name, { lastModified: 1 }); };
    const own = las('ca5.las', far, { keys: { [MODEL]: 1, [PCS]: 2229, [VUNIT]: US } }), other = cloudM();
    for (const v of [0, NaN]) {
      near((await read(await box(own, v), { crs: crs(2229), spacing: 0.5 })).points.length, far.length, 0, 'header box of ' + v + ', in the project’s system: every point');
      near((await read(await box(other, v), { crs: crs(2232), spacing: 0.5 })).points.length, far.length, 0, 'header box of ' + v + ', converted: every point');
    }
    const stray = await read(las('stray.las', [...far, [-9e6, 1850000, 300]], { keys: { [MODEL]: 1, [PCS]: 2229, [VUNIT]: US }, scale: 0.01 }), { crs: crs(2229), spacing: 2 });
    ok(stray.points.length === far.length && stray.points.every((p) => p.x > 0), 'one stray point far to the west: the rest is kept, ' + stray.points.length);
  }
  { // the project's own system does not suit its units (they were switched after it was set)
    let why = ''; try { await read(cloudM(), { crs: crs(26954) }); } catch (e) { why = e.message; }
    ok(/The project is in feet but this system is in meters/.test(why), 'a project whose system and units disagree: said, not converted twice');
  }
}
{ // too large for the spacing typed: 90 × 90 single points 100 ft apart. At 1 ft their square is 8,901² = 79 million cells, at 1.5 ft 5,934² = 35 million; the most is 40 million
  const wide = []; for (let i = 0; i < 90; i++) for (let j = 0; j < 90; j++) wide.push([X0 + 100 * i, Y0 + 100 * j, Z]);
  const r = await person(las('wide.las', wide, { keys: { [MODEL]: 1, [PCS]: 2232, [VUNIT]: US }, scale: 0.01 }), { crs: 2232, spacing: 0.5 });
  ok(!r.added && r.status.includes('Could not read the survey: The survey is too large to find the ground in it at this spacing. Type at least 1.50 ft in Cloud thinning.'), 'too large for the spacing: said in words, with a spacing that would do: ' + r.status.slice(-240));
}
console.log(`survey cloud: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
