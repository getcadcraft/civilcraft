#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-lidar-ground-ui.mjs — the LiDAR import's "Find the ground myself" when it cannot be done or is cancelled: what the dialog says, and
 * that its boxes come back as they were. The real dialog (gis-terrain-ui.js) on a page of plain objects, with a LAS file written here.
 *
 * By hand: 36 points on a 20,000 × 20,000 m square, thinned to 1 m, with a largest object of 5,000 m: every window reaches across the square, which is
 * 20,001 × 20,001 = 400 million cells, and 20 million are held at once. At 4 m it is 5,001 × 5,001 = 25 million, at 5 m 4,001 × 4,001 = 16 million.
 *   node bin/test-civilcraft-lidar-ground-ui.mjs [--build dev|x.y]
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
const { Project } = await mod('project.js'), { install } = await mod('gis-terrain-ui.js');
let pass = 0, fail = 0;
const ok = (c, m, got) => { if (c) pass++; else { fail++; console.log('FAIL', m, got === undefined ? '' : '— got ' + JSON.stringify(got)); } };

/** pts [[x, y, z]] → a LAS 1.2 file, point format 0, class 1 (unclassified), no coordinate system. */
function las(name, pts, scale = 0.01) {
  const b = Buffer.alloc(227 + 20 * pts.length), ax = [0, 1, 2];
  b.write('LASF', 0); b[24] = 1; b[25] = 2; b.writeUInt16LE(227, 94); b.writeUInt32LE(227, 96); b.writeUInt16LE(20, 105); b.writeUInt32LE(pts.length, 107);
  for (const i of ax) { b.writeDoubleLE(scale, 131 + 8 * i); b.writeDoubleLE(pts.reduce((m, p) => Math.max(m, p[i]), -Infinity), 179 + 16 * i); b.writeDoubleLE(pts.reduce((m, p) => Math.min(m, p[i]), Infinity), 187 + 16 * i); }
  pts.forEach((p, n) => { for (const i of ax) b.writeInt32LE(Math.round(p[i] / scale), 227 + 20 * n + 4 * i); b[227 + 20 * n + 15] = 1; });
  return new File([b], name, { lastModified: 1 });
}
class Node {
  constructor(tag, props) { this.tag = tag; this.list = []; this.on = {}; this.disabled = false; this.value = ''; this.classList = { toggle() {} }; Object.assign(this, props); }
  append(...k) { this.list.push(...k.flat(9).filter((c) => c !== null && c !== undefined && c !== false)); }
  replaceChildren(...k) { this.list = []; this.append(...k); }
  addEventListener(e, f) { this.on[e] = f; }
  get textContent() { return this.list.map((c) => (c instanceof Node ? c.textContent : String(c))).join(''); }
  set textContent(s) { this.list = [String(s)]; }
  all() { return this.list.flatMap((c) => (c instanceof Node ? [c, ...c.all()] : [])); }
  showModal() {} focus() {} remove() {} close() { this.closed = true; this.on.close?.(); }
}
globalThis.document ??= { body: null, querySelectorAll: () => [] }; globalThis.MutationObserver ??= class { observe() {} };
const project = new Project(); project.state.units = 'm';
const reg = { openers: [], commands: new Map(), crsChange: [], pickCrs: null }, root = new Node('root', {}), said = [], reports = [];
const host = { reg, root, project, el: (tag, props, ...k) => { const n = new Node(tag, props || {}); n.append(...k); return n; }, view: { viewBounds: () => null }, extentsAll: () => null, busy() {}, say: (s) => said.push(s), report: (n) => reports.push(n), refocus() {}, refresh() {}, fitAll() {} };
await install(host);

// each point 3,000 times: the file is read in pieces of 2 MB, and Cancel is heard between two pieces
const pts = []; for (let k = 0; k < 3000; k++) for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) pts.push([i * 4000, j * 4000, 100 + i]);
await reg.openers[0].open([las('wide.las', pts)]);
const { dlg, st } = host.terrain.dialog, box = (k) => dlg.all().find((n) => n.id === 'cv-ter-' + k), button = (s) => dlg.all().find((n) => n.tag === 'button' && n.textContent === s);
const idle = async () => { for (let i = 0; i < 2000 && st.job; i++) await new Promise((r) => setTimeout(r, 5)); };
const type = (k, v) => { const b = box(k); b.value = String(v); (b.oninput || b.onchange)(); };
const KEYS = ['area', 'margin', 'spacing', 'mode', 'z', 'ground', 'object', 'slope'], off = () => KEYS.filter((k) => box(k).disabled);
await idle();
ok(st.ground === 'find' && box('ground').value === 'find', 'a file without a ground class starts on Find the ground myself');
type('z', 'm'); type('spacing', 1); type('object', 5000);
const before = off();
ok(before.join() === 'margin,mode', 'the margin (whole file) and the point kept per square (the lowest) are off, the rest is on', before);

button('Import').onclick();
ok(off().length === KEYS.length, 'while it reads, every box is off', off());
await idle();
ok(dlg.textContent.includes('Could not import: The area is too large to find the ground in it at this spacing. Thin to at least 5.00 m, or pick a smaller area.'), 'too large: said in words, with a spacing that would do', dlg.textContent.slice(-220));
ok(off().join() === before.join(), 'after the failure the boxes are as they were: the object size can be changed, the point kept stays off', off());
ok(!project.points.length && !dlg.closed, 'nothing was imported and the dialog stays open');

button('Import').onclick(); button('Cancel').onclick();
await idle();
ok(!dlg.closed && said.length === 1, 'Cancel stops the reading and leaves the dialog open', said);
ok(off().join() === before.join(), '... with the boxes as they were', off());

type('object', 0); button('Import').onclick();   // 20 cells
await idle();
ok(dlg.closed && project.points.length === 36, 'with a smaller object the same file comes in', [dlg.closed, project.points.length]);
ok(/36 points kept as ground/.test(reports[0]?.join(' ')), 'and the report says how many points are ground', reports[0]);

{ // the ground class is chosen: the object size and the slope are off, before and after
  await reg.openers[0].open([las('wide.las', pts)]);
  const d = host.terrain.dialog;
  for (let i = 0; i < 2000 && d.st.job; i++) await new Promise((r) => setTimeout(r, 5));
  const b = (k) => d.dlg.all().find((n) => n.id === 'cv-ter-' + k), states = () => KEYS.filter((k) => b(k).disabled).join();
  b('z').value = 'm'; b('z').onchange(); b('ground').value = 'class'; b('ground').onchange();
  const was = states();
  d.dlg.all().find((n) => n.tag === 'button' && n.textContent === 'Import').onclick(); d.dlg.all().find((n) => n.tag === 'button' && n.textContent === 'Cancel').onclick();
  for (let i = 0; i < 2000 && d.st.job; i++) await new Promise((r) => setTimeout(r, 5));
  ok(was === 'margin,object,slope' && states() === was, 'the ground class chosen: the boxes are as they were after Cancel', [was, states()]);
}
console.log(`lidar ground dialog: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
