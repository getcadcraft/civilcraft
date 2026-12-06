#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * site-metric.mjs (0.13 FX.721) — metric-sized versions of the Library's site/landscape symbols that are named and sized in feet and inches.
 *
 *   node tools/library/site-metric.mjs [--out tools/library/seed/site-metric] [--csv tools/library/blocks/site-metric.csv] [--check]
 *
 * The item format keeps every size in millimetres and has no unit setting, so "unit-aware" is not possible: an item is one size. For each
 * site/landscape item whose NAME carries a size in ft or in, this makes a sibling item with the size in the common metric series
 * (1, 1.2, 1.5, 1.8, 2, 2.5, 3, 3.5, 4, 4.5, 5, 6, 7, 7.5, 8, 9 x 10^k mm: 24 in -> 600 mm, 36 in -> 900 mm, 20 ft -> 6 m), the plan and the
 * 3D body scaled axis by axis to the rounded sizes, and the name and description rewritten in mm and m. Nothing about a real maker is invented.
 *
 * The existing items are read from tools/library/seed/detail (their drawn plan and body) and tools/library/blocks/site*.csv. Output:
 *   <out>/<key>.item.json + <out>/site-metric-manifest.json  [{key, name, file, sha256, changelog}]  (like tools/library/seed/detail)
 *   <csv>                                                      the rows that create the items (width (mm) ... columns), read by bin/library-seed.php
 * Import (the owner runs it; this tool publishes nothing):   sudo -u www-data php bin/library-seed.php --dry-run   then without --dry-run
 *
 * One more thing it finds: a few imperial items were entered with FEET in the CSV's (in) columns (the "shade tree, 25 ft crown" is drawn
 * 25 in across). The metric sibling takes the size from the name in that case and says so in its changelog; the report lists them.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const args = process.argv.slice(2);
const arg = (k, d) => { const i = args.indexOf(k); return i >= 0 ? path.resolve(args[i + 1]) : d; };
const OUT = arg('--out', path.join(HERE, 'seed/site-metric'));
const CSV = arg('--csv', path.join(HERE, 'blocks/site-metric.csv'));
const check = args.includes('--check');

const L = await import(pathToFileURL(path.join(REPO, 'public_html/assets/apps/bimcraft/dev/libitem.js')).href);

// ---- sizes ----
const SERIES = [1, 1.2, 1.5, 1.8, 2, 2.5, 3, 3.5, 4, 4.5, 5, 6, 7, 7.5, 8, 9, 10];
/** A size in mm → the nearest size of the metric series (nearest by ratio). */
export function snapMm(v) {
  if (!(v > 0)) return v;
  const dec = Math.pow(10, Math.floor(Math.log10(v)) - 0);
  let best = null;
  for (const k of [dec / 10, dec]) for (const s of SERIES) { const c = s * k; if (best === null || Math.abs(Math.log(c / v)) < Math.abs(Math.log(best / v))) best = c; }
  return Math.round(best * 1e6) / 1e6;
}
const trim = (n) => String(Math.round(n * 100) / 100).replace(/\.0+$/, '');
/** mm → "750 mm" / "1.2 m". */
export const sizeLabel = (mm) => (mm >= 1000 ? trim(mm / 1000) + ' m' : trim(mm) + ' mm');
const MM = { ft: 304.8, in: 25.4 };

/** "Generic fountain, 8 x 8 ft" → "Generic fountain, 2.5 x 2.5 m"; every number with ft or in in it is rewritten. */
export function metricText(s) {
  const num = '\\d+(?:\\.\\d+)?';
  // a run "A x B [x C] unit" shares one unit; "A unit" alone
  return String(s).replace(new RegExp(`(${num})((?:\\s*(?:x|by)\\s*${num})*)\\s*-?\\s*(ft|in)\\b(?!\\w)`, 'g'), (m, a, rest, unit) => {
    const nums = [a, ...[...rest.matchAll(new RegExp(num, 'g'))].map((x) => x[0])].map((x) => snapMm(Number(x) * MM[unit]));
    const big = Math.max(...nums), useM = big >= 1000, fmt = (v) => trim(useM ? v / 1000 : v);
    const seps = [...rest.matchAll(/\s*(x|by)\s*/g)].map((x) => x[1]);
    return nums.map((v, i) => fmt(v) + (i < nums.length - 1 ? ' ' + seps[i] + ' ' : '')).join('') + (useM ? ' m' : ' mm');
  });
}
const tokens = (s) => [...String(s).matchAll(/(\d+(?:\.\d+)?)\s*-?\s*(ft|in)\b(?!\w)/g)].map((m) => ({ n: Number(m[1]), unit: m[2], mm: Number(m[1]) * MM[m[2]] }));
export const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

// ---- read ----
function parseCsv(text) {
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); cell = ''; if (row.length > 1 || row[0] !== '') rows.push(row); row = []; }
    else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  const head = rows.shift();
  return rows.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
}
const csvCell = (v) => (/[",\n\r]/.test(String(v)) ? '"' + String(v).replace(/"/g, '""') + '"' : String(v));

const blocks = path.join(HERE, 'blocks');
const rows = fs.readdirSync(blocks).filter((f) => /^site(-\d+)?\.csv$/.test(f)).sort().flatMap((f) => parseCsv(fs.readFileSync(path.join(blocks, f), 'utf8')).map((r) => ({ ...r, _file: f })));
const land = rows.filter((r) => r.category === 'site/landscape');
const detailDir = path.join(HERE, 'seed/detail'), byName = new Map();
for (const f of fs.readdirSync(detailDir)) {
  if (!f.endsWith('.item.json')) continue;
  const t = fs.readFileSync(path.join(detailDir, f), 'utf8');
  if (!t.includes('"category":"site/landscape"')) continue;
  const d = JSON.parse(t); byName.set(d.name, d);
}

// ---- make ----
const scaleItem = (item, sx, sy, sz, note) => {
  const out = JSON.parse(JSON.stringify(item));
  const r4 = (v) => Math.round(v * 10000) / 10000, avg = (sx + sy) / 2;
  if (Math.abs(sx - sy) > 0.03 * Math.max(sx, sy) && (out.plan?.entities || []).some((e) => e.type === 'circle' || e.type === 'arc')) note.circle = true;
  for (const e of out.plan?.entities || []) {
    if (e.type === 'line') { e.x1 = r4(e.x1 * sx); e.x2 = r4(e.x2 * sx); e.y1 = r4(e.y1 * sy); e.y2 = r4(e.y2 * sy); }
    else if (e.type === 'poly') e.pts = e.pts.map(([x, y, b]) => (b ? [r4(x * sx), r4(y * sy), b] : [r4(x * sx), r4(y * sy)]));
    else if (e.type === 'circle' || e.type === 'arc') { e.x = r4(e.x * sx); e.y = r4(e.y * sy); e.r = r4(e.r * avg); }
    else if (e.type === 'text') { e.x = r4(e.x * sx); e.y = r4(e.y * sy); }
  }
  if (out.body?.positions) { const P = out.body.positions; for (let i = 0; i + 2 < P.length; i += 3) { P[i] = r4(P[i] * sx); P[i + 1] = r4(P[i + 1] * sy); P[i + 2] = r4(P[i + 2] * sz); } }
  out.clearances = (out.clearances || []).map((c) => ({ ...c, x: r4(c.x * sx), y: r4(c.y * sy), z: r4((c.z || 0) * sz), w: r4(c.w * sx), d: r4(c.d * sy), h: r4(c.h * sz) }));
  return out;
};

const made = [], report = { fixed: [], skipped: [], collisions: [], circle: [] };
const seen = new Set();
for (const r of land) {
  const tk = tokens(r.name);
  if (!tk.length) continue;
  const it = byName.get(r.name);
  if (!it) { report.skipped.push(r.name + ' (no drawn item)'); continue; }
  const { width: w0, depth: d0, height: h0 } = it.params;
  // feet entered as inches: a size in the name is N ft, and one of the item's own sizes is N in
  // (and none of its sizes is anywhere near N ft: a gate "12 ft opening" drawn 13 ft wide and 12 in deep is right)
  const mislabelled = tk.some((t) => t.unit === 'ft' && [w0, d0, h0].some((v) => Math.abs(v - t.n * 25.4) < 0.02 * t.n * 25.4 + 0.5) && ![w0, d0, h0].some((v) => Math.abs(v / (t.n * 304.8) - 1) < 0.25));
  const k = mislabelled ? 12 : 1;
  const W = snapMm(w0 * k), D = snapMm(d0 * k), H = snapMm(h0 * k);
  const name = metricText(r.name);
  if (seen.has(name.toLowerCase())) { report.collisions.push(r.name + ' -> ' + name); continue; }
  seen.add(name.toLowerCase());
  const note = {};
  const item = scaleItem(it, W / w0, D / d0, H / h0, note);
  item.name = name;
  item.description = metricText(it.description || r.description || '');
  item.params = { ...it.params, width: W, depth: D, height: H, remarks: (it.params.remarks || '') + ' Metric size of "' + r.name + '": the sizes are rounded to common metric sizes.' };
  const v = L.validateItem(item, { partial: true });
  if (!v.ok) { report.skipped.push(r.name + ': ' + JSON.stringify(v.errors || v).slice(0, 200)); continue; }
  if (mislabelled) report.fixed.push(r.name + ': drawn ' + trim(w0) + ' x ' + trim(d0) + ' x ' + trim(h0) + ' mm in the imperial item, ' + W + ' x ' + D + ' x ' + H + ' mm here');
  if (note.circle) report.circle.push(name);
  made.push({ name, item, row: r, W, D, H, mislabelled, from: r.name });
}

if (!check) {
  fs.mkdirSync(OUT, { recursive: true });
  for (const f of fs.readdirSync(OUT)) if (f.endsWith('.item.json') || f === 'site-metric-manifest.json') fs.unlinkSync(path.join(OUT, f));
}
const manifest = [];
for (const m of made) {
  const key = slug(m.name), file = key + '.item.json', text = JSON.stringify(m.item) + '\n';
  manifest.push({ key, name: m.name, file, sha256: crypto.createHash('sha256').update(text).digest('hex'),
    changelog: 'Metric-sized version of "' + m.from + '": sizes rounded to the metric series, plan and 3D scaled to them' + (m.mislabelled ? '; the size taken from the name (the imperial item was drawn in inches where its name says feet)' : '') + '.' });
  if (!check) fs.writeFileSync(path.join(OUT, file), text);
}
const header = ['name', 'category', 'kind', 'description', 'width (mm)', 'depth (mm)', 'height (mm)', 'z (mm)', 'remarks'];
const zOf = (m) => { const P = m.item.body?.positions; if (!P) return 0; let z = Infinity; for (let i = 2; i < P.length; i += 3) z = Math.min(z, P[i]); return Number.isFinite(z) ? Math.max(0, Math.round(z)) : 0; };
const csv = [header.join(','), ...made.map((m) => [m.name, 'site/landscape', m.row.kind || 'symbol', m.item.description, m.W, m.D, m.H, zOf(m), m.item.params.remarks].map(csvCell).join(','))].join('\n') + '\n';
if (!check) { fs.writeFileSync(path.join(OUT, 'site-metric-manifest.json'), JSON.stringify(manifest, null, 2) + '\n'); fs.writeFileSync(CSV, csv); }
console.log(`site-metric: ${made.length} metric items from ${land.length} site/landscape items (${land.filter((r) => tokens(r.name).length).length} sized in ft or in)`);
console.log(`  imperial items drawn in inches where the name says feet: ${report.fixed.length}`);
for (const s of report.fixed.slice(0, 40)) console.log('    ' + s);
if (report.skipped.length) { console.log('  skipped: ' + report.skipped.length); for (const s of report.skipped.slice(0, 10)) console.log('    ' + s); }
if (report.collisions.length) { console.log('  name collisions (second one dropped): ' + report.collisions.length); for (const s of report.collisions.slice(0, 10)) console.log('    ' + s); }
if (report.circle.length) console.log('  circles scaled by the mean of x and y where the two differ: ' + report.circle.length);
if (!check) console.log(`  wrote ${OUT} and ${CSV}`);
