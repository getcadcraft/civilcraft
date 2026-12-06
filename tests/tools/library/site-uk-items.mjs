#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * site-uk-items.mjs (0.13 FX.720 P8, lane site-pointcloud) — generic site items for parking areas: wheel stops, a cycle stand, a parking bay sign on a post and three
 * kerb / curb profiles with US and UK names. Seed JSON only; nothing is published by this tool.
 *
 *   node tools/library/site-uk-items.mjs [--check]
 *
 * Output (all sizes in millimetres, the item format has no unit setting):
 *   tools/library/seed/site/<key>.item.json   + tools/library/seed/site/site-manifest.json  [{key, name, file, sha256, changelog}]  (like seed/site-metric)
 *   tools/library/blocks/site-uk.csv                                                        the rows that create the items (read by bin/library-seed.php)
 * Every size is a typical one. NOTHING was read against a printed standard (BS 7263, BS EN 1340, BS 8300, TSRGD, Manual for Streets were not read), so every item says
 * "unchecked" in its description and its remarks, and a profile's sizes are marked not read. No maker or model is invented.
 * Already in the Library, so NOT made again: bollards ("Generic bollard, 6 in" and its metric sibling), EV charging posts ("Generic charging bollard, ..." and "Generic EV
 * charging stall"), the loop bike rack, "Generic parking regulation sign, 12 x 18 in, on post".
 * Import (the lead runs it; see the lane log): sudo -u www-data php bin/library-seed.php --dry-run, then without --dry-run.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const OUT = path.join(HERE, 'seed/site'), CSV = path.join(HERE, 'blocks/site-uk.csv');
const check = process.argv.includes('--check');
const L = await import(pathToFileURL(path.join(REPO, 'public_html/assets/apps/bimcraft/dev/libitem.js')).href);

const UNCHECKED = ' Typical sizes: unchecked, not read against a printed standard; check the one you design to.';
const box = (x0, y0, z0, x1, y1, z1) => ({ p: [x0, y0, z0, x1, y0, z0, x1, y1, z0, x0, y1, z0, x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1],
  i: [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 2, 3, 7, 2, 7, 6, 1, 2, 6, 1, 6, 5, 0, 4, 7, 0, 7, 3] });
const mesh = (boxes) => { const positions = [], indices = []; for (const b of boxes) { const o = positions.length / 3; positions.push(...b.p); indices.push(...b.i.map((k) => k + o)); } return { type: 'mesh', positions, indices }; };
const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const layer = (n, c = 7) => ({ name: n, color: c });
const poly = (l, pts, closed = true) => ({ type: 'poly', layer: l, color: null, closed, pts });
const circle = (l, x, y, r) => ({ type: 'circle', layer: l, color: null, x, y, r });
const line = (l, x1, y1, x2, y2) => ({ type: 'line', layer: l, color: null, x1, y1, x2, y2 });
const base = (name, description, plan, body, W, D, H, remarks, cat = 'site/landscape') => ({ format: 'cadcraft-library-item', format_version: 1, name, kind: 'symbol', category: cat, description, maker: '', model: '',
  ifc: { class: 'IfcBuildingElementProxy', predefined: 'NOTDEFINED' }, plan, body, clearances: [], params: { width: W, depth: D, height: H, remarks }, source_attrs: {} });

const items = [];
/** Wheel stops: a rectangle in plan with two fixing holes; the body is a low block (a rubber one has a rounded-off look in plan by its two end chamfers). */
for (const [key, name, W, D, H, material] of [['wheel-stop-concrete-1800', 'Generic wheel stop, concrete, 1800 mm', 1800, 150, 100, 'precast concrete'], ['wheel-stop-rubber-900', 'Generic wheel stop, rubber, 900 mm', 900, 150, 100, 'recycled rubber']]) {
  const hx = W / 2, holes = [-hx + 250, hx - 250].map((x) => circle('SITE-DETAIL', x, -D / 2, 10));
  items.push({ key, item: base(name, 'A ' + material + ' wheel stop laid across a parking bay: a low block with two fixing holes. Unchecked.',
    { layers: [layer('SITE'), layer('SITE-DETAIL', 8)], entities: [poly('SITE', rect(-hx, -D, hx, 0)), ...holes] }, mesh([box(-hx, -D, 0, hx, 0, H)]), W, D, H,
    'Generic symbol; ' + material + ', ' + W + ' x ' + D + ' x ' + H + ' mm.' + UNCHECKED), changelog: 'First drawn version: plan with fixing holes and a low block body.' });
}
/** Cycle stand, Sheffield type: an inverted U of tube; plan = the footprint with the two feet, body = two legs and a top bar. */
{
  const W = 750, H = 800, D = 60, t = 48, hx = W / 2;
  items.push({ key: 'cycle-stand-sheffield-750', item: base('Generic cycle stand, Sheffield type, 750 mm',
    'A Sheffield-type cycle stand: an inverted U of steel tube set in the ground, holding two bicycles. Unchecked.',
    { layers: [layer('SITE'), layer('SITE-DETAIL', 8)], entities: [poly('SITE', rect(-hx, -D, hx, 0)), circle('SITE-DETAIL', -hx + t / 2, -D / 2, t / 2), circle('SITE-DETAIL', hx - t / 2, -D / 2, t / 2), line('SITE-DETAIL', -hx + t / 2, -D / 2, hx - t / 2, -D / 2)] },
    mesh([box(-hx, -D / 2 - t / 2, 0, -hx + t, -D / 2 + t / 2, H), box(hx - t, -D / 2 - t / 2, 0, hx, -D / 2 + t / 2, H), box(-hx, -D / 2 - t / 2, H - t, hx, -D / 2 + t / 2, H)]), W, D, H,
    'Generic symbol; ' + W + ' mm wide, ' + H + ' mm high, tube about ' + t + ' mm.' + UNCHECKED), changelog: 'First drawn version: plan footprint and an inverted-U body.' });
}
/** Parking bay sign: a plain plate on a post; no legend and no standard sign face is drawn (none was read). */
{
  const PW = 600, PH = 450, post = 76, top = 2100, hx = PW / 2;
  items.push({ key: 'parking-bay-sign-600x450', item: base('Generic parking bay sign on post, 600 x 450 mm',
    'A parking bay sign: a plain plate on a round steel post. The sign face and legend are not drawn. Unchecked.',
    { layers: [layer('SITE'), layer('SITE-DETAIL', 8)], entities: [poly('SITE', rect(-hx, -30, hx, 0)), circle('SITE-DETAIL', 0, -post / 2 - 30, post / 2)] },
    mesh([box(-post / 2, -30 - post, 0, post / 2, -30, top), box(-hx, -30, top - PH, hx, -20, top)]), PW, 30 + post, top,
    'Generic symbol; plate ' + PW + ' x ' + PH + ' mm, top of the plate ' + top + ' mm above the ground. Sign legend, plate colours and mounting height are not read against any traffic signs regulation.' + UNCHECKED), changelog: 'First drawn version: plate on a post.' });
}
/** Kerb / curb profiles: the cross-section drawn in the plan layers (x across the road, y up), no 3D body of their own beyond an extruded block of one metre. The sizes are NOT read. */
function profile(key, name, usName, ukName, pts, W, H, extra) {
  const ent = [poly('SITE', pts), ...(extra || [])];
  return { key, item: { ...base(name, 'Cross-section of a ' + usName + ' (UK: ' + ukName + '), drawn in section for details and the road section. Typical sizes, marked not read against BS 7263, BS EN 1340 or a US standard. Unchecked.',
    { layers: [layer('SITE'), layer('SITE-DETAIL', 8)], entities: ent }, mesh([box(-W / 2, -H, 0, W / 2, 0, 1000)]), W, 1000, H,
    'Profile symbol: US name "' + usName + '", UK name "' + ukName + '". Sizes read: false.' + UNCHECKED), ifc: { class: 'IfcBuildingElementProxy', predefined: 'NOTDEFINED' } }, changelog: 'First drawn version: kerb profile in section.' };
}
items.push(profile('curb-profile-vertical-150', 'Generic curb profile, vertical, 150 mm face (UK kerb)', 'vertical curb', 'upstand kerb',
  [[-75, -300], [75, -300], [75, 0], [-75, 0]], 150, 300));
items.push(profile('curb-profile-mountable-rolled', 'Generic curb profile, mountable (UK dropped kerb)', 'mountable curb', 'dropped kerb or half-batter kerb',
  [[-100, -300], [100, -300], [100, -80], [40, 0], [-100, 0]], 200, 300));
items.push(profile('curb-and-gutter-profile-600', 'Generic curb and gutter profile, 600 mm (UK kerb and channel)', 'curb and gutter', 'kerb and channel',
  [[-300, -300], [300, -300], [300, -120], [150, -120], [150, 0], [0, 0], [-300, -20]], 600, 300));

const csvCell = (v) => (/[",\n\r]/.test(String(v)) ? '"' + String(v).replace(/"/g, '""') + '"' : String(v));
const manifest = [], rows = [];
if (!check) { fs.mkdirSync(OUT, { recursive: true }); for (const f of fs.readdirSync(OUT)) if (f.endsWith('.item.json') || f === 'site-manifest.json') fs.unlinkSync(path.join(OUT, f)); }
let bad = 0;
for (const { key, item, changelog } of items) {
  const v = L.validateItem(item, { partial: true });
  if (!v.ok) { bad++; console.log('INVALID ' + item.name + ': ' + JSON.stringify(v.errors || v).slice(0, 400)); continue; }
  const text = JSON.stringify(item), file = key + '.item.json';
  manifest.push({ key, name: item.name, file, sha256: crypto.createHash('sha256').update(text).digest('hex'), changelog });
  rows.push([item.name, item.category, item.kind, item.description, item.params.width, item.params.depth, item.params.height, 0, item.params.remarks]);
  if (!check) fs.writeFileSync(path.join(OUT, file), text);
}
if (!check && !bad) {
  fs.writeFileSync(path.join(OUT, 'site-manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  fs.writeFileSync(CSV, [['name', 'category', 'kind', 'description', 'width (mm)', 'depth (mm)', 'height (mm)', 'z (mm)', 'remarks'].join(','), ...rows.map((r) => r.map(csvCell).join(','))].join('\n') + '\n');
}
console.log((bad ? 'FAILED: ' + bad + ' invalid; ' : '') + manifest.length + ' items' + (check ? ' (checked, nothing written)' : ' written to ' + path.relative(REPO, OUT) + ' and ' + path.relative(REPO, CSV)));
process.exit(bad ? 1 : 0);
