/* SPDX-License-Identifier: Apache-2.0 */
/** node tools/library/detail/fxcheck.mjs <slice> <scratch-dir>  - for every name in fx-lists/<slice>.json: is a builder matched, triangles, geometry inside the body box; writes <scratch>/slugs.txt (one sample per builder pattern group) for front.mjs --only. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fixDetail } from './fixes.mjs';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const [slice, out] = process.argv.slice(2);
const names = JSON.parse(fs.readFileSync(path.join(HERE, 'fx-lists', slice + '.json'), 'utf8'));
const BLOCKS = path.join(HERE, '..', 'blocks');
const dim = new Map();
const parse = (t) => { const rows = []; let row = [], cur = '', q = false; for (let i = 0; i < t.length; i++) { const c = t[i]; if (q) { if (c === '"') { if (t[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; } else if (c === '"') q = true; else if (c === ',') { row.push(cur); cur = ''; } else if (c === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; } else cur += c; } if (cur || row.length) { row.push(cur); rows.push(row); } return rows; };
for (const f of fs.readdirSync(BLOCKS).filter((x) => x.endsWith('.csv'))) {
  const rows = parse(fs.readFileSync(path.join(BLOCKS, f), 'utf8')), head = rows[0].map((h) => h.toLowerCase());
  const col = (re) => head.findIndex((h) => re.test(h)), cw = col(/^width/), cd = col(/^depth/), ch = col(/^height/), cz = col(/^z /), mm = /\(mm\)/.test(head[cw] || '');
  for (const r of rows.slice(1)) if (r[0] && cw >= 0) { const k = mm ? 1 : 25.4; dim.set(r[0], { w: r[cw] * k, d: r[cd] * k, h: r[ch] * k, z: (r[cz] || 0) * k }); }
}
let norow = 0, miss = 0, bad = 0; const slugs = [];
fs.mkdirSync(out, { recursive: true });
for (const n of names) {
  const s = dim.get(n); if (!s) { norow++; console.log('NO ROW', n); continue; }
  const base = { name: n, category: '', body: { x: -s.w / 2, y: -s.d, z: s.z, w: s.w, d: s.d, h: s.h } };
  const r = fixDetail(base);
  if (!r) { miss++; console.log('NO BUILDER', n); continue; }
  let x0 = 1e18, x1 = -1e18, y0 = 1e18, y1 = -1e18, z0 = 1e18, z1 = -1e18;
  for (const t of r.tris) for (const p of t) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); z0 = Math.min(z0, p[2]); z1 = Math.max(z1, p[2]); }
  const b = base.body, tol = Math.max(b.w, b.d, b.h) * 0.06 + 40;
  const leak = x0 < b.x - tol || x1 > b.x + b.w + tol || y0 < b.y - tol || y1 > tol || z0 < b.z - tol || z1 > b.z + b.h + tol;
  if (leak) { bad++; console.log('LEAKS BOX', n, [x0, x1, y0, y1, z0, z1].map(Math.round).join(' ')); }
  if (r.tris.length < 500) console.log('LOW TRIS (<500)', r.tris.length, n);
  if (r.tris.length > 10000) console.log('HIGH TRIS (>10000)', r.tris.length, n);
  slugs.push(n.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''));
}
fs.writeFileSync(path.join(out, 'slugs-all.txt'), slugs.join('\n') + '\n');
console.log(`${names.length - miss - norow}/${names.length} matched, ${bad} leak the body box. Preview: node tools/library/detail/detail.mjs --out ${out}/items && node tools/library/detail/front.mjs ${out}/items ${out}/front --only ${out}/slugs-all.txt`);
