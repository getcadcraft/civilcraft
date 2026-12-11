#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * sheet.mjs: the before / after contact sheet of a staged family, for a person to review.
 *
 *   node tools/library/upgrade/sheet.mjs <family>
 *
 * Writes storage/library-upgrade/review/<family>/{index.html, sheet.png, img/*.png}. index.html shows every variant (name, triangles, gate
 * result); sheet.png is before | after for up to 12 variants spread over the sizes.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { STORE, stagingDir, triangles } from './queue.mjs';
import { view, planView, grid, Img } from '../detail/lib/render.mjs';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const read = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };

export function contactSheet(family) {
  const dir = stagingDir(family), out = path.join(STORE, 'review', family);
  const brief = read(path.join(dir, 'brief.json')), gate = read(path.join(dir, 'gate.json'));
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(path.join(out, 'img'), { recursive: true });
  const rows = [], pairs = [];
  const size = (v) => (v.params.width || 1) * (v.params.depth || 1) * (v.params.height || 1);
  const variants = [...brief.variants].sort((a, b) => size(a) - size(b));
  const picked = new Set(variants.length <= 12 ? variants.map((v) => v.slug) : Array.from({ length: 12 }, (_, i) => variants[Math.round((i * (variants.length - 1)) / 11)].slug));
  for (const v of variants) {
    const before = read(v.current), after = read(path.join(dir, v.slug + '.item.json')), parts = read(path.join(dir, 'parts', v.slug + '.json'));
    const blank = () => new Img(320, 320);
    const b = before ? view(before, null, 35, 28, 320, 320) : blank(), a = after ? view(after, parts, 35, 28, 320, 320) : blank();
    fs.writeFileSync(path.join(out, 'img', v.slug + '.png'), grid([b, before ? planView(before, 320, 320) : blank(), a, after ? planView(after, 320, 320) : blank()], 4).png());
    if (picked.has(v.slug)) pairs.push(b, a);
    const g = gate?.items.find((x) => x.id === v.id);
    rows.push(`<h2>${esc(v.name)}</h2><p>${v.triangles} → ${triangles(after)} triangles · ${g?.bytes ? Math.round(g.bytes / 1024) + ' KB · ' : ''}${g?.warnings?.length ? 'warning: ' + esc(g.warnings.join('; ')) + ' · ' : ''}${g ? (g.ok ? 'gate passed' : 'GATE FAILED: ' + esc(g.errors.join('; '))) : 'not gated'}${g?.basic ? ' · basic object: ' + esc(g.basic) : ''}</p><img src="img/${v.slug}.png" alt="before and after">`);
  }
  if (pairs.length) fs.writeFileSync(path.join(out, 'sheet.png'), grid(pairs, 2).png());
  fs.writeFileSync(path.join(out, 'index.html'), `<!doctype html><meta charset="utf-8"><title>${esc(family)}</title><style>body{font:14px system-ui;margin:16px}img{max-width:100%;height:auto}</style><h1>${esc(brief.title)} (${esc(brief.category)})</h1><p>Each picture: before, before plan, after, after plan. ${gate ? gate.passed + ' of ' + gate.total + ' passed the gate.' : ''}</p>${rows.join('\n')}\n`);
  return out;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) console.log(contactSheet(process.argv[2]));
