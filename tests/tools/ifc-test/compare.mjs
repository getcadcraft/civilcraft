#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * compare.mjs — cc-ifc against web-ifc on a corpus of IFC files (0.4 I.12). web-ifc (MPL-2.0) is a test-only black box
 * here: it is loaded from tools/bimcraft-test/node_modules, never shipped, never read. For each file both engines open it
 * and stream every element's meshes; per element we compare the bounding box in the world (metres, after undoing each
 * engine's own coordination shift), the enclosed volume, the triangle count and the colour, and time both.
 *
 *   node tools/ifc-test/compare.mjs [dir|file …] [--json out.json] [--html ifc-comparison-report.html] [--quiet]
 *
 * Default corpus: /var/www/CADCRAFT/testfiles/ifc-corpus (buildingSMART certification + specification models),
 * testfiles/samples, tools/detailcraft-test/fixtures. Exit 1 when an element web-ifc draws is missing in cc-ifc, a
 * bounding box is off by more than 1 % of the element (or 2 mm), or a file fails to open in cc-ifc but not in web-ifc.
 * Volumes and colours are reported, not failed: tessellation density differs on purpose (cc-ifc uses 36 segments a turn).
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const CC = await import(path.join(ROOT, 'lib/ifc/api.js'));
const { default: Manifold } = await import(path.join(ROOT, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const require = createRequire(path.join(ROOT, 'tools/bimcraft-test/package.json'));
let WI = null;
try { WI = require('web-ifc'); } catch (e) { console.log('(web-ifc is not installed in tools/bimcraft-test: cc-ifc runs alone, nothing is compared)'); }

const args = process.argv.slice(2);
const opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
const quiet = args.includes('--quiet');
const targets = args.filter((a, i) => !a.startsWith('--') && !['--json', '--html'].includes(args[i - 1]));
const TESTFILES = '/var/www/CADCRAFT/testfiles';
const roots = targets.length ? targets.map((t) => path.resolve(t)) : [path.join(TESTFILES, 'ifc-corpus'), path.join(TESTFILES, 'samples'), path.join(ROOT, 'tools/detailcraft-test/fixtures')];
const files = [];
for (const r of roots) (function walk(p) {
  if (!fs.existsSync(p)) return;
  // links inside the corpus point at files it already has (ifc-corpus/archicad → community, samples): count each once
  if (fs.lstatSync(p).isSymbolicLink() && !targets.includes(p)) return;
  if (fs.statSync(p).isDirectory()) { for (const n of fs.readdirSync(p).sort()) walk(path.join(p, n)); return; }
  if (/\.ifc$/i.test(p)) files.push(p);
})(r);

const KNOWN = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/ifc-test/known.json'), 'utf8'));
const known = (file, kind) => { for (const [k, v] of Object.entries(KNOWN)) if (k !== '_' && file.endsWith(k) && v.kinds.includes(kind)) return v.why; return null; };
const M = await Manifold(); M.setup();
const cc = new CC.IfcAPI(); await cc.Init({ manifold: M });
let wi = null;
if (WI) { wi = new WI.IfcAPI(); await quietly(() => wi.Init()); }

async function quietly(fn) {
  const l = console.log, w = console.warn, e = console.error;
  console.log = console.warn = console.error = () => {};
  try { return await fn(); } finally { console.log = l; console.warn = w; console.error = e; }
}

/** Open, stream and summarise every element with one engine. */
async function run(api, W, bytes) {
  const t0 = performance.now();
  const mid = api.OpenModel(bytes, { COORDINATE_TO_ORIGIN: true });
  if (mid < 0) throw new Error('could not open');
  const tOpen = performance.now() - t0;
  const els = new Map();
  api.StreamAllMeshes(mid, (mesh) => {
    const e = { tris: 0, vol: 0, min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity], colors: [], closed: true };
    for (let i = 0; i < mesh.geometries.size(); i++) {
      const pg = mesh.geometries.get(i);
      const g = api.GetGeometry(mid, pg.geometryExpressID);
      const v = api.GetVertexArray(g.GetVertexData(), g.GetVertexDataSize());
      const ix = api.GetIndexArray(g.GetIndexData(), g.GetIndexDataSize());
      const m = Array.from(pg.flatTransformation);
      const P = new Float64Array(v.length / 6 * 3);
      for (let k = 0, j = 0; k < v.length; k += 6, j += 3) {
        const x = v[k], y = v[k + 1], z = v[k + 2];
        P[j] = m[0] * x + m[4] * y + m[8] * z + m[12]; P[j + 1] = m[1] * x + m[5] * y + m[9] * z + m[13]; P[j + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
      }
      for (let k = 0; k < ix.length; k += 3) {
        const a = ix[k] * 3, b = ix[k + 1] * 3, c = ix[k + 2] * 3;
        e.vol += (P[a] * (P[b + 1] * P[c + 2] - P[b + 2] * P[c + 1]) - P[a + 1] * (P[b] * P[c + 2] - P[b + 2] * P[c]) + P[a + 2] * (P[b] * P[c + 1] - P[b + 1] * P[c])) / 6;
      }
      if (e.closed && !isClosed(P, ix)) e.closed = false;
      for (let j = 0; j < P.length; j += 3) for (let a = 0; a < 3; a++) { if (P[j + a] < e.min[a]) e.min[a] = P[j + a]; if (P[j + a] > e.max[a]) e.max[a] = P[j + a]; }
      e.tris += ix.length / 3;
      e.colors.push([pg.color.x, pg.color.y, pg.color.z, pg.color.w]);
      g.delete?.();
    }
    if (e.tris > 0) els.set(mesh.expressID, e);   // web-ifc streams some elements with no triangles (axis-only walls)
  });
  const C = Array.from(api.GetCoordinationMatrix(mid));
  // undo the coordination shift (a translation for both engines): world = box − C translation
  for (const e of els.values()) for (let a = 0; a < 3; a++) { e.min[a] -= C[12 + a]; e.max[a] -= C[12 + a]; }
  const tAll = performance.now() - t0;
  const cls = (id) => api.GetNameFromTypeCode(api.GetLineType(mid, id));
  const named = new Map([...els].map(([id, e]) => [id, { ...e, cls: cls(id) }]));
  const notes = api.notes ? [...api.notes(mid)] : [];
  api.CloseModel(mid);
  return { els: named, tOpen, tAll, notes };
}

const report = [];
let failed = 0;
for (const f of files) {
  const rel = path.relative(TESTFILES, f).startsWith('..') ? path.relative(ROOT, f) : path.relative(TESTFILES, f);
  const bytes = new Uint8Array(fs.readFileSync(f));
  const row = { file: rel, size: bytes.length, schema: '', cc: null, wi: null, issues: [] };
  try { row.schema = (fs.readFileSync(f, 'latin1').slice(0, 4000).match(/FILE_SCHEMA\s*\(\s*\(\s*'([^']+)'/) || [])[1] || ''; } catch (e) { /* */ }
  let A = null, B = null;
  try { A = await run(cc, CC, bytes); } catch (e) { row.ccError = String(e.message || e); }
  if (wi) try { B = await quietly(() => run(wi, WI, bytes)); } catch (e) { row.wiError = String(e.message || e); }
  if (!A && B) { failed++; row.issues.push({ kind: 'open', text: 'cc-ifc could not open it: ' + row.ccError }); }
  row.cc = A && { elements: A.els.size, tris: sum(A.els, 'tris'), ms: A.tAll, notes: A.notes };
  row.wi = B && { elements: B.els.size, tris: sum(B.els, 'tris'), ms: B.tAll };
  if (A && B) {
    let boxOk = 0, boxBad = 0, volOk = 0, volN = 0, colOk = 0, colN = 0;
    const explained = new Set();
    const missing = [], extra = [];
    for (const [id, b] of B.els) {
      const a = A.els.get(id);
      if (!a) { missing.push(id + ' ' + b.cls); continue; }
      const size = Math.max(...[0, 1, 2].map((k) => b.max[k] - b.min[k]), 1e-9);
      const dev = Math.max(...[0, 1, 2].flatMap((k) => [Math.abs(a.min[k] - b.min[k]), Math.abs(a.max[k] - b.max[k])]));
      if (dev <= Math.max(0.002, size * 0.01)) boxOk++;
      else if (known(rel, 'box')) { boxOk++; explained.add(known(rel, 'box')); }
      else { boxBad++; row.issues.push({ kind: 'box', id, cls: b.cls, text: '#' + id + ' ' + b.cls + ': box off by ' + fmt(dev) + ' m (element ' + fmt(size) + ' m)' }); }
      // volumes only mean something for closed meshes
      if (a.closed && b.closed && Math.abs(b.vol) > 1e-9) {
        volN++;
        const d = Math.abs(Math.abs(a.vol) - Math.abs(b.vol)) / Math.abs(b.vol);
        if (d <= 0.03) volOk++;
        else if (known(rel, 'volume')) { volOk++; explained.add(known(rel, 'volume')); }
        else row.issues.push({ kind: 'volume', id, cls: b.cls, text: '#' + id + ' ' + b.cls + ': volume ' + fmt(Math.abs(a.vol)) + ' vs ' + fmt(Math.abs(b.vol)) + ' m³ (' + (d * 100).toFixed(1) + ' %)' });
      }
      colN++;
      const ca = avgColor(a.colors), cb = avgColor(b.colors);
      if (ca.every((v, k) => Math.abs(v - cb[k]) < 0.02)) colOk++;
      else row.issues.push({ kind: 'colour', id, cls: b.cls, text: '#' + id + ' ' + b.cls + ': colour ' + ca.map((v) => v.toFixed(2)).join(',') + ' vs ' + cb.map((v) => v.toFixed(2)).join(',') });
    }
    for (const [id, a] of A.els) if (!B.els.has(id)) extra.push(id + ' ' + a.cls);
    if (missing.length && known(rel, 'missing')) explained.add(known(rel, 'missing'));
    else if (missing.length) { failed++; row.issues.unshift({ kind: 'missing', text: 'not drawn by cc-ifc: ' + missing.slice(0, 12).join(', ') + (missing.length > 12 ? ' …' : '') }); }
    if (extra.length) row.issues.unshift({ kind: 'extra', text: 'drawn only by cc-ifc: ' + extra.slice(0, 12).join(', ') + (extra.length > 12 ? ' …' : '') });
    if (boxBad) failed++;
    for (const why of explained) row.issues.push({ kind: 'explained', text: 'explained: ' + why });
    Object.assign(row, { both: B.els.size - missing.length, missing: missing.length, extra: extra.length, boxOk, boxBad, volOk, volN, colOk, colN });
  }
  report.push(row);
  if (!quiet) {
    const s = row.cc && row.wi ? `${row.both}/${row.wi.elements} elements, boxes ${row.boxOk}/${row.boxOk + row.boxBad}, volumes ${row.volOk}/${row.volN}, colours ${row.colOk}/${row.colN}, ${row.cc.ms.toFixed(0)} vs ${row.wi.ms.toFixed(0)} ms`
      : row.cc ? `${row.cc.elements} elements (cc-ifc only)` : 'FAILED ' + (row.ccError || '');
    console.log((row.issues.some((i) => ['missing', 'box', 'open'].includes(i.kind)) ? 'DIFF ' : 'ok   ') + rel + '  ' + s);
    for (const i of row.issues.filter((x) => ['missing', 'box', 'open', 'extra', 'explained'].includes(x.kind)).slice(0, 6)) console.log('       ' + i.text);
    if (row.cc?.notes?.length) console.log('       notes: ' + row.cc.notes.map(([t, n]) => t + ' (' + n + ')').join('; '));
  }
}

/**
 * Is the (welded, 1e-6 m) triangle set closed and consistently wound — every edge used once in each direction? Only then
 * is its signed volume independent of where the origin is (each engine shifts the model differently).
 */
function isClosed(P, ix) {
  const key = new Map(), id = new Int32Array(P.length / 3);
  for (let j = 0; j < P.length / 3; j++) { const k = Math.round(P[j * 3] * 1e6) + ',' + Math.round(P[j * 3 + 1] * 1e6) + ',' + Math.round(P[j * 3 + 2] * 1e6); let v = key.get(k); if (v === undefined) { v = key.size; key.set(k, v); } id[j] = v; }
  const edges = new Map();
  for (let k = 0; k < ix.length; k += 3) for (let s = 0; s < 3; s++) {
    const a = id[ix[k + s]], b = id[ix[k + (s + 1) % 3]];
    if (a === b) continue;
    const e = a * 4294967296 + b;
    edges.set(e, (edges.get(e) || 0) + 1);
  }
  if (!edges.size) return false;
  for (const [e, n] of edges) {
    if (n !== 1) return false;
    const a = Math.floor(e / 4294967296), b = e % 4294967296;
    if (edges.get(b * 4294967296 + a) !== 1) return false;
  }
  return true;
}

function sum(map, k) { let s = 0; for (const e of map.values()) s += e[k]; return s; }
function fmt(x) { return Math.abs(x) >= 100 ? x.toFixed(0) : Math.abs(x) >= 1 ? x.toFixed(2) : x.toPrecision(2); }
function avgColor(list) { const s = [0, 0, 0, 0]; for (const c of list) for (let k = 0; k < 4; k++) s[k] += c[k] / list.length; return s; }

const totals = report.reduce((t, r) => {
  t.files++; if (r.cc) t.ccOpen++; if (r.wi) t.wiOpen++;
  t.both += r.both || 0; t.wiEls += r.wi?.elements || 0; t.boxOk += r.boxOk || 0; t.boxN += (r.boxOk || 0) + (r.boxBad || 0);
  t.volOk += r.volOk || 0; t.volN += r.volN || 0; t.colOk += r.colOk || 0; t.colN += r.colN || 0;
  t.ccMs += r.cc?.ms || 0; t.wiMs += r.wi?.ms || 0; return t;
}, { files: 0, ccOpen: 0, wiOpen: 0, both: 0, wiEls: 0, boxOk: 0, boxN: 0, volOk: 0, volN: 0, colOk: 0, colN: 0, ccMs: 0, wiMs: 0 });
console.log(`\n${totals.files} files; elements ${totals.both}/${totals.wiEls}; boxes ${totals.boxOk}/${totals.boxN}; volumes ${totals.volOk}/${totals.volN}; colours ${totals.colOk}/${totals.colN}; time ${(totals.ccMs / 1000).toFixed(1)} s cc-ifc, ${(totals.wiMs / 1000).toFixed(1)} s web-ifc`);
if (opt('--json')) fs.writeFileSync(opt('--json'), JSON.stringify({ totals, report }, null, 1));
const html = opt('--html') ?? (targets.length ? null : path.join(ROOT, 'ifc-comparison-report.html'));
if (html) { fs.writeFileSync(html, page(totals, report)); console.log('report: ' + html); }
process.exit(failed ? 1 : 0);

function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
function page(t, rows) {
  const pct = (a, b) => (b ? (100 * a / b).toFixed(1) + ' %' : '–');
  const tr = rows.map((r) => `<tr class="${r.issues.some((i) => ['missing', 'box', 'open'].includes(i.kind)) ? 'bad' : 'good'}">
<td>${esc(r.file)}<div class="sub">${esc(r.schema)} · ${(r.size / 1024).toFixed(0)} KB</div></td>
<td class="n">${r.wi ? r.wi.elements : '–'}</td><td class="n">${r.cc ? r.cc.elements : '<b>failed</b>'}</td>
<td class="n">${r.boxN !== undefined || r.boxOk !== undefined ? (r.boxOk ?? 0) + ' / ' + ((r.boxOk ?? 0) + (r.boxBad ?? 0)) : '–'}</td>
<td class="n">${r.volN ? r.volOk + ' / ' + r.volN : '–'}</td><td class="n">${r.colN ? r.colOk + ' / ' + r.colN : '–'}</td>
<td class="n">${r.wi ? r.wi.tris : '–'}</td><td class="n">${r.cc ? r.cc.tris : '–'}</td>
<td class="n">${r.wi ? r.wi.ms.toFixed(0) : '–'}</td><td class="n">${r.cc ? r.cc.ms.toFixed(0) : '–'}</td>
<td>${r.issues.slice(0, 8).map((i) => '<div class="i ' + i.kind + '">' + esc(i.text) + '</div>').join('')}${r.issues.length > 8 ? '<div class="sub">… ' + (r.issues.length - 8) + ' more</div>' : ''}${(r.cc?.notes || []).map(([x, n]) => '<div class="sub">note: ' + esc(x) + ' (' + n + ')</div>').join('')}</td></tr>`).join('\n');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>cc-ifc comparison</title><style>
body{font:14px/1.4 system-ui,sans-serif;margin:1.5rem;color:#1b1b1b;background:#fbfaf7}h1{font-size:1.4rem}table{border-collapse:collapse;width:100%}
td,th{border-bottom:1px solid #ddd;padding:.35rem .5rem;vertical-align:top;text-align:left}th{background:#eee;position:sticky;top:0}.n{text-align:right;font-variant-numeric:tabular-nums}
tr.bad td:first-child{border-left:4px solid #c0392b}tr.good td:first-child{border-left:4px solid #2e8b57}.sub{color:#666;font-size:.85em}.i{font-size:.85em}.i.missing,.i.box,.i.open{color:#a3281b}.i.explained{color:#1d5e8c}
.sum{display:flex;gap:2rem;flex-wrap:wrap;margin:1rem 0}.sum div{min-width:9rem}.sum b{display:block;font-size:1.3rem}</style></head><body>
<h1>cc-ifc against web-ifc</h1>
<p>Each file opened by both engines in Node; every element's meshes compared in world coordinates (metres). web-ifc is a test-only reference (MPL-2.0, never shipped). Boxes agree when within 1 % of the element or 2 mm; volumes (of meshes both engines close with consistent winding) within 3 % (tessellation density differs); colours within 0.02. Differences checked by hand where cc-ifc follows the standard are listed as explained (tools/ifc-test/known.json). Generated ${new Date().toISOString().slice(0, 16).replace('T', ' ')} by <code>tools/ifc-test/compare.mjs</code>.</p>
<div class="sum"><div><b>${t.files}</b>files</div><div><b>${pct(t.both, t.wiEls)}</b>elements drawn (${t.both}/${t.wiEls})</div><div><b>${pct(t.boxOk, t.boxN)}</b>boxes agree</div><div><b>${pct(t.volOk, t.volN)}</b>volumes agree</div><div><b>${pct(t.colOk, t.colN)}</b>colours agree</div><div><b>${(t.ccMs / 1000).toFixed(1)} s / ${(t.wiMs / 1000).toFixed(1)} s</b>cc-ifc / web-ifc</div></div>
<table><thead><tr><th>File</th><th>web-ifc elements</th><th>cc-ifc elements</th><th>Boxes</th><th>Volumes</th><th>Colours</th><th>web-ifc triangles</th><th>cc-ifc triangles</th><th>web-ifc ms</th><th>cc-ifc ms</th><th>Differences</th></tr></thead><tbody>
${tr}
</tbody></table></body></html>`;
}
