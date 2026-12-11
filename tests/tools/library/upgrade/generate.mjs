#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * generate.mjs: plain code makes every variant of a family from its one builder (no model).
 *
 *   node tools/library/upgrade/generate.mjs <family> [--render]
 *
 * Reads storage/library-upgrade/staging/<family>/brief.json and tools/library/detail/families/<family>.mjs, whose contract is
 *   export function build(variant) -> item JSON      (use finish() from ../lib/item.mjs)
 *   export const changelog = 'text' | (variant) => 'text'
 *   export const basic = null | 'reason' | (variant) => 'reason' | null      (only for a truly basic object under 500 triangles)
 *   export const overCap = null | 'reason' | (variant) => 'reason' | null    (only when the object truly needs more than the cap)
 * variant = the brief row plus {current (the live item), w, d, h (params, mm), z0 (bottom of the live body), x0,y0,x1,y1 (its footprint), detail {cap, level, seg}}.
 * Writes <slug>.item.json, manifest.json [{id, name, file, changelog, basic?}], parts/<slug>.json, and with --render
 * renders/<slug>.png for the smallest, middle and largest.
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { stagingDir, FAMILIES, filePath } from './queue.mjs';
import { detail } from '../detail/lib/level.mjs';
import { sheet } from '../detail/lib/render.mjs';

export async function generate(family, { render = false } = {}) {
  const dir = stagingDir(family);
  const brief = JSON.parse(fs.readFileSync(path.join(dir, 'brief.json'), 'utf8'));
  const file = path.join(FAMILIES, family + '.mjs');
  const mod = await import(pathToFileURL(file).href + '?t=' + fs.statSync(file).mtimeMs);
  if (typeof mod.build !== 'function') throw new Error('the builder exports no build(variant)');
  const call = (x, v) => (typeof x === 'function' ? x(v) : x);
  fs.mkdirSync(path.join(dir, 'parts'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'renders'), { recursive: true });
  const manifest = [], report = [];
  for (const row of brief.variants) {
    // after publishing, the staged copy is gone; the version it was made from stays in storage/library for good
    const current = JSON.parse(fs.readFileSync(fs.existsSync(row.current) ? row.current : filePath(row.sha), 'utf8'));
    const [x0, y0, z0, x1, y1] = row.bbox;
    const variant = { ...row, current, w: row.params.width ?? x1 - x0, d: row.params.depth ?? y1 - y0, h: row.params.height ?? row.bbox[5] - z0, x0, y0, z0, x1, y1, detail: detail() };
    const item = mod.build(variant);
    const name = row.slug + '.item.json';
    fs.writeFileSync(path.join(dir, name), JSON.stringify(item));
    fs.writeFileSync(path.join(dir, 'parts', row.slug + '.json'), JSON.stringify(item._parts || []));
    const why = call(mod.basic, variant), more = call(mod.overCap, variant);
    manifest.push({ id: row.id, name: row.name, file: name, changelog: String(call(mod.changelog, variant) || '').slice(0, 1000), ...(why ? { basic: String(why).slice(0, 300) } : {}), ...(more ? { over_cap: String(more).slice(0, 300) } : {}) });
    report.push({ slug: row.slug, parts: (item._parts || []).length, triangles: (item.body?.indices?.length || 0) / 3 });
    if (render && brief.samples.includes(row.slug)) fs.writeFileSync(path.join(dir, 'renders', row.slug + '.png'), sheet(item).png());
  }
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest, null, 1));
  return { dir, manifest, report };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const family = process.argv[2];
  if (!family) { console.error('usage: generate.mjs <family> [--render]'); process.exit(2); }
  const r = await generate(family, { render: process.argv.includes('--render') });
  for (const x of r.report) console.log(`${x.slug}: ${x.parts} parts, ${x.triangles} triangles`);
  console.log(`${r.manifest.length} item(s) staged in ${r.dir}`);
}
