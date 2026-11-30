#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * sync.mjs — the shared renderer (0.5 RC.11, session `render`) lives in modelcraft/dev/render/; BimCraft carries a
 * byte-identical copy in bimcraft/dev/render/ and partcraft/dev/render/ (rule 3: one owner, copies never edited). Copies every .js file of the folder
 * and its sub-folders (0.7 RN.1: `pt/`, the path tracer), removes copied files the canonical folder no longer has, and copies
 * the dialog's `render.*` strings from ModelCraft's lang/en.json into each copy's app (replacing old values, dropping
 * `render.*` keys ModelCraft no longer has) and, from lang/es-MX.json (the draft), the `render.*` keys the copy's es-MX file
 * does not have yet (dropping those ModelCraft's English no longer has) (each app's es-MX draft was translated on its own: its wording is kept; other languages fall back to
 * English until translated). BimCraft's copy also carries `sun.js` (ModelCraft's dev/sun.js, which ModelCraft's adapter
 * imports from its own folder).
 *
 *   node tools/render/sync.mjs            copy where it differs, print what changed
 *   node tools/render/sync.mjs --check    compare only; exit 1 on any drift (bin/test-render.mjs runs this)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APPS = path.join(ROOT, 'public_html/assets/apps');
const SRC = path.join(APPS, 'modelcraft/dev/render');
const COPIES = ['bimcraft', 'partcraft'];   // ORS4.21: PartCraft's Render workspace mounts the same engine
const EXTRA = { 'sun.js': path.join(APPS, 'modelcraft/dev/sun.js') };   // copied beside the folder's own files
const LOCALES = ['en', 'es-MX'];
const check = process.argv.includes('--check');

/** Every .js file under dir, as paths relative to it ('pt/wgsl.js'), sorted. */
function walk(dir, rel = '') {
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
    if (d.isDirectory()) out.push(...walk(path.join(dir, d.name), rel + d.name + '/'));
    else if (d.name.endsWith('.js')) out.push(rel + d.name);
  }
  return out.sort();
}

export function drift() {
  const out = [];
  const files = walk(SRC).concat(Object.keys(EXTRA));
  const from = (f) => EXTRA[f] || path.join(SRC, f);
  const src = Object.fromEntries(LOCALES.map((l) => [l, JSON.parse(fs.readFileSync(path.join(APPS, 'modelcraft/dev/lang', l + '.json'), 'utf8'))]));
  for (const app of COPIES) {
    const dir = path.join(APPS, app, 'dev/render');
    for (const f of files) {
      const a = fs.readFileSync(from(f)), bp = path.join(dir, f);
      if (!fs.existsSync(bp) || !fs.readFileSync(bp).equals(a)) out.push({ app, kind: 'file', file: f, from: from(f), to: bp });
    }
    for (const f of walk(dir)) if (!files.includes(f)) out.push({ app, kind: 'extra', file: f, to: path.join(dir, f) });
    for (const loc of LOCALES) {
      const mine = src[loc], keys = Object.keys(mine).filter((k) => k.startsWith('render.'));
      const lp = path.join(APPS, app, 'dev/lang', loc + '.json');
      if (!fs.existsSync(lp)) continue;
      const theirs = JSON.parse(fs.readFileSync(lp, 'utf8'));
      if (loc !== 'en') {
        // keys ModelCraft's English no longer has (renamed or gone) leave the draft first; then the missing ones are added
        const gone = Object.keys(theirs).filter((k) => k.startsWith('render.') && !(k in src.en));
        if (gone.length) out.push({ app, kind: 'lang-drop', keys: gone, to: lp });
        const missing = keys.filter((k) => !(k in theirs));
        if (missing.length) out.push({ app, kind: 'lang-add', keys: missing, to: lp, from: mine });
        continue;
      }
      const bad = keys.filter((k) => JSON.stringify(theirs[k]) !== JSON.stringify(mine[k]))
        .concat(Object.keys(theirs).filter((k) => k.startsWith('render.') && !(k in mine)));
      if (bad.length) out.push({ app, kind: 'lang', keys: bad, to: lp, all: keys, from: mine });
    }
  }
  return { out };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { out } = drift();
  if (!out.length) { console.log('render: every copy is in step'); process.exit(0); }
  for (const d of out) {
    const rel = path.relative(ROOT, d.to);
    if (check) { console.log('differs  ' + rel + (d.kind === 'lang' ? ' (' + d.keys.length + ' render.* keys)' : d.kind === 'lang-add' ? ' (' + d.keys.length + ' render.* keys missing)' : d.kind === 'lang-drop' ? ' (' + d.keys.length + ' render.* keys gone from ModelCraft)' : d.kind === 'extra' ? ' (not in modelcraft/dev/render)' : '')); continue; }
    if (d.kind === 'file') { fs.mkdirSync(path.dirname(d.to), { recursive: true }); fs.copyFileSync(d.from, d.to); console.log('copied   ' + rel); }
    else if (d.kind === 'extra') {
      fs.unlinkSync(d.to); console.log('removed  ' + rel);
      const dir = path.dirname(d.to);
      if (dir !== path.join(APPS, d.app, 'dev/render') && !fs.readdirSync(dir).length) fs.rmdirSync(dir);
    }
    else if (d.kind === 'lang-drop') {
      // a text edit: those keys' lines go (a plural over several lines as a whole); the entry before the brace loses its comma
      const gone = new Set(d.keys);
      let inObj = false;
      const lines = fs.readFileSync(d.to, 'utf8').split('\n').filter((l) => {
        if (inObj) { if (/^  \},?\s*$/.test(l)) inObj = false; return false; }
        const m = /^  "([^"]*)": /.exec(l);
        if (!m || !gone.has(m[1])) return true;
        if (/:\s*\{\s*$/.test(l)) inObj = true;
        return false;
      });
      let end = lines.length - 1;
      while (end > 0 && lines[end].trim() !== '}') end--;
      let last = end - 1;
      while (last > 0 && !lines[last].trim()) last--;
      lines[last] = lines[last].replace(/,\s*$/, '');
      const text = lines.join('\n');
      JSON.parse(text);
      fs.writeFileSync(d.to, text);
      console.log('strings  ' + rel + ' (' + d.keys.length + ' render.* keys dropped)');
    }
    else if (d.kind === 'lang-add') {
      // the missing keys go before the closing brace; nothing else in the file changes
      const lines = fs.readFileSync(d.to, 'utf8').split('\n');
      let end = lines.length - 1;
      while (end > 0 && lines[end].trim() !== '}') end--;
      let last = end - 1;
      while (last > 0 && !lines[last].trim()) last--;
      if (!lines[last].trim().endsWith(',') && lines[last].trim() !== '{') lines[last] += ',';
      const v = (x) => (typeof x === 'string' ? JSON.stringify(x) : '{ ' + Object.entries(x).map(([a, b]) => JSON.stringify(a) + ': ' + JSON.stringify(b)).join(', ') + ' }');
      lines.splice(last + 1, 0, ...d.keys.map((k, i) => '  ' + JSON.stringify(k) + ': ' + v(d.from[k]) + (i < d.keys.length - 1 ? ',' : '')));
      const text = lines.join('\n');
      JSON.parse(text);
      fs.writeFileSync(d.to, text);
      console.log('strings  ' + rel + ' (' + d.keys.length + ' render.* keys added)');
    } else {
      // text edit, not a re-serialisation: each app's file keeps its own layout (BimCraft writes plurals on one line)
      // a plural written over several lines ("render.x": { … }) goes as a whole, up to its closing brace
      let inObj = false;
      const lines = fs.readFileSync(d.to, 'utf8').split('\n').filter((l) => {
        if (inObj) { if (/^  \},?\s*$/.test(l)) inObj = false; return false; }
        if (!/^  "render\.[^"]*": /.test(l)) return true;
        if (/:\s*\{\s*$/.test(l)) inObj = true;
        return false;
      });
      let end = lines.length - 1;
      while (end > 0 && lines[end].trim() !== '}') end--;
      let last = end - 1;
      while (last > 0 && !lines[last].trim()) last--;
      if (!lines[last].trim().endsWith(',') && lines[last].trim() !== '{') lines[last] += ',';
      const keys = d.all, en = d.from;
      const add = keys.map((k, i) => '  ' + JSON.stringify(k) + ': ' + (typeof en[k] === 'string' ? JSON.stringify(en[k])
        : '{ ' + Object.entries(en[k]).map(([a, b]) => JSON.stringify(a) + ': ' + JSON.stringify(b)).join(', ') + ' }') + (i < keys.length - 1 ? ',' : ''));
      lines.splice(last + 1, end - last - 1, ...add);
      const text = lines.join('\n');
      JSON.parse(text);   // still valid JSON, or nothing is written
      fs.writeFileSync(d.to, text);
      console.log('strings  ' + rel + ' (' + keys.length + ' render.* keys)');
    }
  }
  process.exit(check ? 1 : 0);
}
