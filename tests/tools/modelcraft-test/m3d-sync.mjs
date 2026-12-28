#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * m3d-sync.mjs — ModelCraft's kernel (canonical in modelcraft/dev) copied byte-identical into an app's dev/m3d/
 * (0.7 M3D-DRIFT; owner: session `mesh`). Until 0.7 the copy was made by hand and fell behind (CadCraft's was
 * ModelCraft 0.5's).
 *
 *   node tools/modelcraft-test/m3d-sync.mjs [--check] [app…]      (default app: cadcraft)
 *
 * The kernel = ENTRY plus every module they import with a static relative import ('./x.js'), found by reading them, so
 * a new dependency (bvh.js, mesh.js) comes along by itself. i18n.js is not copied here: it is the language shell's copy
 * (tools/lang/sync.mjs). Files in m3d/ that are no longer part of the kernel are removed. The list is written to
 * tools/modelcraft-test/m3d-files.json (bin/test-cadcraft-3d.mjs checks the copy against it). After copying, the
 * kernel's words are brought over with m3d-keys.mjs. --check only reports (exit 1 on any difference).
 * Only one level of folders below a build is mapped by the site (AppBuilds), so the kernel stays flat in dev/. The one exception is the
 * arcs import (OWNED_ELSEWHERE, REWRITES above): tools.js reads lib/arcs from dev/arcs/, kept by tools/arcs/sync.mjs. The other: io.js's
 * './render/lamp-photometry.js' (0.14 MW.394) is copied flat into m3d/ as lamp-photometry.js with the import line rewritten (FLATTENED above).
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APPS = path.join(ROOT, 'public_html/assets/apps');
const MC = path.join(APPS, 'modelcraft/dev');
export const ENTRY = ['vec.js', 'model.js', 'earcut.js', 'camera.js', 'infer.js', 'tools.js', 'collide.js', 'sun.js', 'units.js', 'view3d.js', 'io.js', 'xml.js', 'strokefont.js', 'viewcube.js', 'viewcube-camera.js', 'viewimage.js'];
export const NOT_OURS = new Set(['i18n.js']);
// Files one app keeps in its m3d/ beyond the shared kernel (FX.1106 lane note 2026-12-11: a sync removed BimCraft's viewcube-three.js, which its
// bimcraft.js and ifc-open-ui.js import, and the lab page and SuperCad's Building panel stopped loading). Copied like the kernel, not in m3d-files.json.
export const APP_EXTRA = { bimcraft: ['viewcube-three.js'] };
// Imports of a folder that another sync tool owns (tools/arcs/sync.mjs puts lib/arcs in <app>/dev/arcs/). In ModelCraft the kernel imports
// './arcs/arcs.js'; from dev/m3d/ the same file is '../arcs/arcs.js' (one level deep, so the released builds' import map still holds it).
// The copy differs from the original by exactly that import line (0.10 FX.143: this was why the tool refused to run).
export const OWNED_ELSEWHERE = new Set(['arcs/arcs.js']);
// A kernel import of ONE file in a subfolder of modelcraft/dev (0.14 MW.394: io.js imports './render/lamp-photometry.js', a small pure module of the
// shared renderer, kept in dev/render/ by tools/render/sync.mjs; CadCraft's dev/ has no render/). Only one level of folders below a build is mapped,
// so m3d/ holds it FLAT under the new name and the importing line is rewritten (io.js: './render/lamp-photometry.js' -> './lamp-photometry.js').
// FLATTENED: import path -> name in m3d/; the source stays at modelcraft/dev/<import path>. Like the arcs line, this is the tool's doing: the
// copy differs from the original by exactly that import line (and the flat file is byte-identical to its source).
export const FLATTENED = { 'render/lamp-photometry.js': 'lamp-photometry.js', 'render/materials.js': 'materials.js', 'io/view-pens.js': 'view-pens.js', 'io/view-cut.js': 'view-cut.js', 'render/light-tune.js': 'light-tune.js' };   // materials.js: view3d.js section hatch (no imports of its own)
export const REWRITES = {
  'tools.js': [["from './arcs/arcs.js'", "from '../arcs/arcs.js'"]],
  'io.js': [["from './render/lamp-photometry.js'", "from './lamp-photometry.js'"]],
  'model.js': [["from './io/view-pens.js'", "from './view-pens.js'"]],   // 0.16: line-drawing pens (FX.1162: the sync refused to run once model.js imported io/)
  'view3d.js': [["from './render/materials.js'", "from './materials.js'"], ["from './render/light-tune.js'", "from './light-tune.js'"]],
  'view-cut.js': [["from '../earcut.js'", "from './earcut.js'"]],   // 0.16 MW.1442: section-layers.js cuts with it
  'section-layers.js': [["from './io/view-cut.js'", "from './view-cut.js'"]],
};
const SOURCE = Object.fromEntries(Object.entries(FLATTENED).map(([src, flat]) => [flat, src]));   // flat name -> path below modelcraft/dev
/** What the copy of `f` must hold: ModelCraft's file with the REWRITES applied. */
export function kernelBytes(f, from = MC) {
  let text = fs.readFileSync(path.join(from, SOURCE[f] || f), 'utf8');
  for (const [a, b] of REWRITES[f] || []) { if (!text.includes(a)) throw new Error(`modelcraft/dev/${f}: expected ${a}`); text = text.split(a).join(b); }
  return Buffer.from(text, 'utf8');
}

/** The kernel's files (sorted): ENTRY and what they import, relative to modelcraft/dev. */
export function kernelFiles() {
  const seen = new Set(), todo = [...ENTRY];
  while (todo.length) {
    const f = todo.pop();
    if (seen.has(f) || NOT_OURS.has(f)) continue;
    const file = path.join(MC, SOURCE[f] || f);
    if (!fs.existsSync(file)) throw new Error('kernel file missing: modelcraft/dev/' + (SOURCE[f] || f));
    seen.add(f);
    const src = fs.readFileSync(file, 'utf8');
    for (const m of src.matchAll(/(?:^|\n)\s*(?:import|export)\s[^;'"]*?from\s*['"]\.\/([^'"]+)['"]|(?:^|\n)\s*import\s*['"]\.\/([^'"]+)['"]/g)) {
      const dep = path.posix.normalize(m[1] || m[2]);
      if (OWNED_ELSEWHERE.has(dep)) continue;
      if (FLATTENED[dep]) { todo.push(FLATTENED[dep]); continue; }
      if (dep.includes('/')) throw new Error(`modelcraft/dev/${f} imports ./${dep}: the kernel must stay flat (one folder level is mapped)`);
      todo.push(dep);
    }
  }
  return [...seen].sort();
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = process.argv.slice(2), check = args.includes('--check');
  const apps = args.filter((a) => !a.startsWith('--'));
  if (!apps.length) apps.push('cadcraft');
  const files = kernelFiles();
  const listFile = path.join(ROOT, 'tools/modelcraft-test/m3d-files.json');
  const list = JSON.stringify({ note: 'written by tools/modelcraft-test/m3d-sync.mjs: the m3d kernel copy (i18n.js is the language shell\'s)', files }, null, 2) + '\n';
  let bad = 0;
  if (!fs.existsSync(listFile) || fs.readFileSync(listFile, 'utf8') !== list) {
    if (check) { console.log('m3d-files.json is not up to date'); bad++; } else fs.writeFileSync(listFile, list);
  }
  for (const app of apps) {
    const dir = path.join(APPS, app, 'dev/m3d');
    if (!fs.existsSync(dir)) { console.log(`${app}: no dev/m3d — skipped`); continue; }
    const mine = files.concat(APP_EXTRA[app] || []);
    const changed = mine.filter((f) => !fs.existsSync(path.join(dir, f)) || !fs.readFileSync(path.join(dir, f)).equals(kernelBytes(f)));
    const extra = fs.readdirSync(dir).filter((f) => f.endsWith('.js') && !mine.includes(f) && !NOT_OURS.has(f));
    if (!changed.length && !extra.length) { console.log(`${app}: m3d/ in step (${files.length} files)`); continue; }
    bad++;
    console.log(`${app}: ${changed.length} to copy (${changed.join(', ')})${extra.length ? `, ${extra.length} to remove (${extra.join(', ')})` : ''}`);
    if (check) continue;
    for (const f of changed) fs.writeFileSync(path.join(dir, f), kernelBytes(f));
    for (const f of extra) fs.unlinkSync(path.join(dir, f));
    console.log(`${app}: re-copied`);
  }
  if (!check) execFileSync(process.execPath, [path.join(ROOT, 'tools/modelcraft-test/m3d-keys.mjs'), ...apps], { stdio: 'inherit' });
  else try { execFileSync(process.execPath, [path.join(ROOT, 'tools/modelcraft-test/m3d-keys.mjs'), '--check', ...apps], { stdio: 'inherit' }); } catch { bad++; }
  process.exit(check && bad ? 1 : 0);
}
