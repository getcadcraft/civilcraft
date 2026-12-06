#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * lowvoltage-items.mjs (0.13 LVS.7, lane schedules) — generic Library items for low-voltage systems: cameras, card readers, door hardware (electric strike, door contact,
 * exit button), a door controller, an intercom station, a ceiling speaker, an amplifier, a network video recorder, network switches, a patch panel, a programmable
 * controller and a relay module. Seed JSON only; nothing is published by this tool.
 *
 *   node tools/library/lowvoltage-items.mjs [--check]
 *
 * Output (all sizes in millimetres, the item format has no unit setting):
 *   tools/library/seed/lowvoltage/<key>.item.json  + tools/library/seed/lowvoltage/lowvoltage-manifest.json  [{key, name, file, sha256, changelog}]  (like seed/site)
 *   tools/library/blocks/lowvoltage.csv                                                                      the rows that create the items (read by bin/library-seed.php)
 *
 * HOW A PLACED ITEM BECOMES A DEVICE. Each item carries one source attribute, CC-SYSCABLING-TYPE = a device type id of lib/syscabling/catalog.js (the same table the Systems
 * cabling add-on places devices from), and CC-SYSCABLING-PORTS, the ports that type has, as text. BimCraft writes the source attributes of a placed item into the
 * CadCraft_SourceAttributes property set; the add-on (lib/syscabling/schedule-libitems.js) finds those elements and gives each one its ports. The item's IFC class and
 * PredefinedType are the catalogue type's, so the element is already the right class in any IFC program. The names and types come from LIBRARY_ITEMS in that file: one list.
 *
 * Every size and port count is a typical, generic one from the add-on catalogue: no maker or model, nothing read from a data sheet. Each item says so in its remarks.
 * The origin of every body is the device point (the middle of its back for a wall device, its centre for a ceiling device): place the item at its mounting height.
 * Import (the lead runs it; see the lane log): sudo -u www-data php bin/library-seed.php --dry-run, then without --dry-run (after the manifest line is added, see the log).
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const OUT = path.join(HERE, 'seed/lowvoltage'), CSV = path.join(HERE, 'blocks/lowvoltage.csv');
const check = process.argv.includes('--check');
const L = await import(pathToFileURL(path.join(REPO, 'public_html/assets/apps/bimcraft/dev/libitem.js')).href);
const S = await import(pathToFileURL(path.join(REPO, 'lib/syscabling/catalog.js')).href);
const { LIBRARY_ITEMS, ITEM_ATTR } = await import(pathToFileURL(path.join(REPO, 'lib/syscabling/schedule-libitems.js')).href);

const IFC = { IFCAUDIOVISUALAPPLIANCE: 'IfcAudioVisualAppliance', IFCCOMMUNICATIONSAPPLIANCE: 'IfcCommunicationsAppliance', IFCSENSOR: 'IfcSensor', IFCACTUATOR: 'IfcActuator', IFCALARM: 'IfcAlarm', IFCCONTROLLER: 'IfcController', IFCUNITARYCONTROLELEMENT: 'IfcUnitaryControlElement', IFCTRANSFORMER: 'IfcTransformer' };
const GENERIC = ' Generic symbol: typical size and port count from the Systems cabling add-on, no maker or model, not read from a data sheet. Type the real figures on the device in the model.';

// ---- geometry (mm). Boxes and prisms as { p, i } meshes; the body is the union.
const box = (x0, y0, z0, x1, y1, z1) => ({ p: [x0, y0, z0, x1, y0, z0, x1, y1, z0, x0, y1, z0, x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1],
  i: [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 2, 3, 7, 2, 7, 6, 1, 2, 6, 1, 6, 5, 0, 4, 7, 0, 7, 3] });
/** An n-sided prism standing on z0, radius r about (cx, cy). */
function prism(n, cx, cy, r, z0, z1) {
  const p = [], i = [];
  for (let k = 0; k < n; k++) { const a = 2 * Math.PI * k / n; p.push(cx + r * Math.cos(a), cy + r * Math.sin(a), z0); }
  for (let k = 0; k < n; k++) { const a = 2 * Math.PI * k / n; p.push(cx + r * Math.cos(a), cy + r * Math.sin(a), z1); }
  for (let k = 1; k < n - 1; k++) { i.push(0, k + 1, k); i.push(n, n + k, n + k + 1); }
  for (let k = 0; k < n; k++) { const a = k, b = (k + 1) % n; i.push(a, b, n + b, a, n + b, n + a); }
  return { p, i };
}
const mesh = (parts) => { const positions = [], indices = []; for (const b of parts) { const o = positions.length / 3; positions.push(...b.p.map((v) => Math.round(v * 100) / 100)); indices.push(...b.i.map((k) => k + o)); } return { type: 'mesh', positions, indices }; };
const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const layer = (n, c = 7) => ({ name: n, color: c });
const poly = (l, pts, closed = true) => ({ type: 'poly', layer: l, color: null, closed, pts });
const circle = (l, x, y, r) => ({ type: 'circle', layer: l, color: null, x, y, r });
const line = (l, x1, y1, x2, y2) => ({ type: 'line', layer: l, color: null, x1, y1, x2, y2 });
const ticks = (l, x0, x1, y0, y1, n) => Array.from({ length: n }, (_, k) => { const x = x0 + (x1 - x0) * (k + 0.5) / n; return line(l, x, y0, x, y1); });

/** The shapes by catalogue type: plan entities, body parts, and the footprint (w, d, h) in mm. Wall devices have their back on y = 0 (depth toward -y); the others are centred. */
function shape(typeId, [W, D, H]) {
  const hx = W / 2, hy = D / 2, LV = 'LV-DEVICE', DT = 'LV-DETAIL';
  const wall = (extra = []) => ({ plan: [poly(LV, rect(-hx, -D, hx, 0)), ...extra], body: [box(-hx, -D, 0, hx, 0, H)] });
  const centred = (extra = []) => ({ plan: [poly(LV, rect(-hx, -hy, hx, hy)), ...extra], body: [box(-hx, -hy, 0, hx, hy, H)] });
  switch (typeId) {
    case 'cam-ip-dome': return { plan: [circle(LV, 0, 0, hx), circle(DT, 0, 0, hx * 0.4)], body: [prism(16, 0, 0, hx, 0, H * 0.4), prism(16, 0, 0, hx * 0.55, H * 0.4, H)] };
    case 'cam-ip-ptz': return { plan: [circle(LV, 0, 0, hx), circle(DT, 0, 0, hx * 0.6), circle(DT, 0, 0, hx * 0.25)], body: [prism(16, 0, 0, hx, 0, H * 0.25), prism(16, 0, 0, hx * 0.6, H * 0.25, H)] };
    case 'cam-analog': return { plan: [poly(LV, rect(-hx, -hy, hx, hy)), circle(DT, 0, 0, hx * 0.35)], body: [box(-hx * 0.45, -hy * 0.45, H * 0.55, hx * 0.45, hy * 0.45, H), box(-hx, -hy, 0, hx, hy, H * 0.55)] };
    case 'speaker-ceiling': return { plan: [circle(LV, 0, 0, hx), circle(DT, 0, 0, hx * 0.7), circle(DT, 0, 0, hx * 0.2)], body: [prism(16, 0, 0, hx, 0, H)] };
    case 'reader-card': return wall([circle(DT, 0, -D / 2, Math.min(W, D * 2) * 0.12)]);
    case 'exit-button': return wall([circle(DT, 0, -D / 2, Math.min(W, H) * 0.3)]);
    case 'intercom-ip': return wall([circle(DT, 0, -D / 2, W * 0.25), line(DT, -hx * 0.6, -D / 2, hx * 0.6, -D / 2)]);
    case 'lock-strike': case 'contact-door': return wall([line(DT, -hx * 0.5, -D / 2, hx * 0.5, -D / 2)]);
    case 'door-controller': return wall([...ticks(DT, -hx * 0.8, hx * 0.8, -D, -D * 0.4, 8)]);
    case 'amp-4ch': return centred([...ticks(DT, -hx * 0.8, hx * 0.8, hy * 0.2, hy * 0.7, 4)]);
    case 'nvr-16': return centred([line(DT, -hx * 0.8, 0, hx * 0.8, 0), circle(DT, hx * 0.8, -hy * 0.6, 6)]);
    case 'switch-poe-24': case 'switch-24': return centred([...ticks(DT, -hx * 0.85, hx * 0.3, -hy, -hy * 0.6, 24), ...ticks(DT, hx * 0.5, hx * 0.85, -hy, -hy * 0.6, 4)]);
    case 'switch-poe-8': return centred([...ticks(DT, -hx * 0.85, hx * 0.4, -hy, -hy * 0.6, 8), ...ticks(DT, hx * 0.55, hx * 0.85, -hy, -hy * 0.6, 2)]);
    case 'patch-24': return centred([...ticks(DT, -hx * 0.85, hx * 0.85, -hy, hy, 24)]);
    case 'plc-small': return wall([...ticks(DT, -hx * 0.85, hx * 0.85, -D, -D * 0.5, 16)]);
    case 'relay-8': return wall([...ticks(DT, -hx * 0.85, hx * 0.85, -D, -D * 0.5, 8)]);
    default: return centred();
  }
}
const portsText = (ty) => (ty.ports || []).map((g) => g.count + ' ' + g.kind + (g.name ? ' ' + String(g.name).replace('{n}', 'n') : '')).join('; ');

const items = [];
for (const li of LIBRARY_ITEMS) {
  const ty = S.deviceType(li.typeId);
  if (!ty) { console.log('NO TYPE ' + li.typeId); process.exit(1); }
  const [W, D, H] = ty.size, sh = shape(li.typeId, ty.size);
  const label = li.name.replace(/^Generic cabled /, '');
  const desc = label + ', a generic device that comes with its ports (' + portsText(ty) + '). Placed in a BimCraft model with the Systems cabling add-on on, it becomes a device the add-on wires.';
  items.push({
    key: li.key, changelog: 'First drawn version: plan symbol and body, IFC class, and the device type and ports for Systems cabling.',
    item: {
      format: 'cadcraft-library-item', format_version: 1, name: li.name, kind: 'equipment', category: 'electrical/equipment', description: desc, maker: '', model: '',
      ifc: { class: IFC[ty.ifc], predefined: ty.predefined || 'NOTDEFINED' },
      plan: { layers: [layer('LV-DEVICE'), layer('LV-DETAIL', 8)], entities: sh.plan }, body: mesh(sh.body), clearances: [],
      params: { width: W, depth: D, height: H, remarks: 'Ports: ' + portsText(ty) + '.' + GENERIC },
      source_attrs: { [ITEM_ATTR]: li.typeId, 'CC-SYSCABLING-PORTS': portsText(ty) },
    },
  });
}

const csvCell = (v) => (/[",\n\r]/.test(String(v)) ? '"' + String(v).replace(/"/g, '""') + '"' : String(v));
const manifest = [], rows = [];
if (!check) { fs.mkdirSync(OUT, { recursive: true }); for (const f of fs.readdirSync(OUT)) if (f.endsWith('.item.json') || f === 'lowvoltage-manifest.json') fs.unlinkSync(path.join(OUT, f)); }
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
  fs.writeFileSync(path.join(OUT, 'lowvoltage-manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  fs.writeFileSync(CSV, [['name', 'category', 'kind', 'description', 'width (mm)', 'depth (mm)', 'height (mm)', 'z (mm)', 'remarks'].join(','), ...rows.map((r) => r.map(csvCell).join(','))].join('\n') + '\n');
}
console.log((bad ? 'FAILED: ' + bad + ' invalid; ' : '') + manifest.length + ' items' + (check ? ' (checked, nothing written)' : ' written to ' + path.relative(REPO, OUT) + ' and ' + path.relative(REPO, CSV)));
process.exit(bad ? 1 : 0);
