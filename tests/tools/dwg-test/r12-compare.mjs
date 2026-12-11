/* SPDX-License-Identifier: Apache-2.0 */
/** r12-compare.mjs <r12.dwg> <truth.json> [TYPE]: our R12 read against the ODA File Converter DXF dumped by lib/dump.py (oracles.mjs runReader("oda")); per type: ours / matched / truth-only. */
import fs from 'fs';
import { readR12 } from '/var/www/CADCRAFT/getcadcraft.com/lib/dwg/read-r12.js';
import { fromModel } from '/var/www/CADCRAFT/getcadcraft.com/tools/dwg-test/lib/normalize.mjs';
const R = (n) => (typeof n === 'number' ? Math.round(n * 1e5) / 1e5 : n);
const flat = (v) => Array.isArray(v) ? v.map(flat) : (v && typeof v === 'object') ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, flat(x)])) : R(v);
const keys = { LINE: ['a', 'b'], POINT: ['p'], CIRCLE: ['c', 'r'], ARC: ['c', 'r', 'a0', 'a1'], TEXT: ['ins', 'h', 'text', 'rot'], ATTRIB: ['ins', 'h', 'text', 'tag'], ATTDEF: ['ins', 'h', 'text', 'tag', 'prompt'], INSERT: ['name', 'ins', 'sx', 'sy', 'sz', 'rot'], SOLID: ['v'], TRACE: ['v'], '3DFACE': ['v'], POLYLINE: ['pts', 'closed'], VIEWPORT: ['c', 'w', 'h'], DIMENSION: ['dimtype', 'defp'], SHAPE: [] };
const sig = (e) => {
  const t = e.t === 'LWPOLYLINE' ? 'POLYLINE' : e.t;
  const ks = keys[t] || [];
  const g = {}; for (const k of ks) g[k] = flat(e.g[k]);
  if (t === 'POLYLINE' && g.pts) g.pts = g.pts.map((p) => [p[0], p[1]]);
  return t + '|' + e.owner + '|' + e.layer.toUpperCase() + '|' + JSON.stringify(g);
};
const [f, truthJson, onlyType] = process.argv.slice(2);
const m = readR12(new Uint8Array(fs.readFileSync(f)));
const ours = fromModel(m).entities;
const truth = JSON.parse(fs.readFileSync(truthJson)).entities;
const bag = new Map();
for (const e of truth) { const s = sig(e); bag.set(s, (bag.get(s) || 0) + 1); }
const per = {};
const missO = [];
for (const e of ours) {
  const s = sig(e); const t = e.t;
  const p = per[t] ??= { ours: 0, matched: 0, truth: 0 };
  p.ours++;
  if (bag.get(s) > 0) { bag.set(s, bag.get(s) - 1); p.matched++; } else missO.push(s);
}
const left = [];
for (const [s, n] of bag) if (n > 0) { const t = s.split('|')[0]; (per[t] ??= { ours: 0, matched: 0, truth: 0 }).truth += n; for (let i = 0; i < n; i++) left.push(s); }
console.log(f.split('/').pop().slice(0, 30));
for (const [t, p] of Object.entries(per)) console.log(' ', t.padEnd(10), 'ours', p.ours, 'matched', p.matched, 'ours-only', p.ours - p.matched, 'truth-only', p.truth);
const show = (arr, label) => { const s = onlyType ? arr.filter((x) => x.startsWith(onlyType + '|')) : []; if (s.length) { console.log(label); s.slice(0, 4).forEach((x) => console.log('   ', x.slice(0, 260))); } };
show(missO, ' OURS-ONLY:'); show(left, ' TRUTH-ONLY:');
