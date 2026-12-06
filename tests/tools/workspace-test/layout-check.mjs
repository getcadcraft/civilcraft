#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * layout-check.mjs — measure ONE person's layout file for the layout checker (LayoutChecks, /developers/layout-check; owner 2026-12-03).
 * Runs tool-audit.mjs --file (the real pages, every app, with the app's other workspaces walked: --modes) and reduces its reading to what the
 * checker stores: per app, how many commands the app has and which of them nothing starts in this layout.
 *
 *   node tools/workspace-test/layout-check.mjs <layout.ccworkspace.json> <out.json> [--area lab|use] [--apps a,b]
 *
 * A missing command is the command map's "none" (make-command-coverage.mjs, the same rule in the same words): a command of the app's registry
 * that no tool of the layout carries, whose own control is not on screen, that no control of the same name stands in for ("name"), that is not
 * keyboard-only ("key") and that gets no tool in another workspace of the app ("mode").
 * Out: { format: 'cadcraft-layout-check', area, taken, apps: { slug: { ok, why?, build, commands, missing: [{id, name, group}], in_mode, by_name } } }
 * Run as root (Playwright), one at a time (the caller holds /var/lock/cmp-browser.lock). Exit 0 with a file = a reading; exit 1 = no reading.
 */
import { spawnSync } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url)), REPO = path.resolve(HERE, '../..');

/** The reduction, on its own so a test can feed it a recorded audit. */
export function reduce(audit, layoutKey, words = () => '') {
  const out = { format: 'cadcraft-layout-check', area: audit.area || '', taken: audit.taken || '', apps: {} };
  for (const [slug, R] of Object.entries(audit.apps || {})) {
    const L = R.layouts?.[layoutKey];
    if (!R.reg || !L) { out.apps[slug] = { ok: false, why: (R.errors || [])[0] ? 'The app did not open for the check.' : 'The layout was not offered in this app.', build: R.version || '', commands: (R.reg || []).length, missing: [], in_mode: 0, by_name: 0 }; continue; }
    if (L.skipped || !L.commands) { out.apps[slug] = { ok: false, why: 'The layout does not open in this app' + ((L.notes || []).length ? ': ' + L.notes.slice(0, 3).join('; ') : '') + '.', build: R.version || '', commands: R.reg.length, missing: [], in_mode: 0, by_name: 0 }; continue; }
    const reg = new Map(R.reg.map((c) => [c.id, c])), inMode = new Set(Object.keys(L.modes || {}));
    const named = (c) => { const n = c.text || (typeof c.label === 'string' ? c.label : '') || ''; return /^[a-z0-9_]+(\.[a-z0-9_-]+)+$/.test(n) ? words(slug, n) || words(slug, 'input.cmd.' + c.id) || n : n || words(slug, 'input.cmd.' + c.id) || c.id; };
    const missing = []; let mode = 0, byName = 0;
    for (const x of L.commands) {
      const c = reg.get(x.id); if (!c) continue;
      if (x.how === 'name') { byName++; continue; }
      if (x.how !== 'missing' || c.keyOnly) continue;
      if (inMode.has(x.id)) { mode++; continue; }
      missing.push({ id: c.id, name: named(c), group: c.group || '' });
    }
    out.apps[slug] = { ok: true, build: R.version || '', commands: R.reg.length, missing, in_mode: mode, by_name: byName };
  }
  return out;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [file, outFile] = process.argv.slice(2).filter((a, i, all) => !a.startsWith('--') && !(i > 0 && all[i - 1].startsWith('--')));
  const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
  if (!file || !outFile) { console.error('usage: layout-check.mjs <layout.ccworkspace.json> <out.json> [--area lab|use] [--apps a,b]'); process.exit(1); }
  const id = String(JSON.parse(fs.readFileSync(file, 'utf8')).id || '');
  const tmp = path.join(os.tmpdir(), 'layout-check-' + process.pid + '.json');
  const args = [path.join(HERE, 'tool-audit.mjs'), '--area', arg('--area', 'lab'), '--file', file, '--modes', '--out', tmp];
  if (arg('--apps', '')) args.push('--apps', arg('--apps', ''));
  const run = spawnSync(process.execPath, args, { encoding: 'utf8', timeout: 20 * 60 * 1000, maxBuffer: 64 * 1024 * 1024 });
  if (run.stdout) process.stdout.write(run.stdout.split('\n').filter((l) => l.trim()).slice(-24).join('\n') + '\n');
  if (run.status !== 0 || !fs.existsSync(tmp)) { console.error('no reading: ' + String(run.stderr || run.error || 'exit ' + run.status).slice(0, 400)); try { fs.unlinkSync(tmp); } catch { /* none */ } process.exit(1); }
  const audit = JSON.parse(fs.readFileSync(tmp, 'utf8')); fs.unlinkSync(tmp);
  const cache = {};
  const words = (slug, k) => { cache[slug] ||= (() => { try { return JSON.parse(fs.readFileSync(path.join(REPO, 'public_html/assets/apps', slug, 'dev/lang/en.json'), 'utf8')); } catch { return {}; } })(); return typeof cache[slug][k] === 'string' ? cache[slug][k] : ''; };
  const out = reduce(audit, 'file:' + id, words);
  fs.writeFileSync(outFile, JSON.stringify(out)); fs.chmodSync(outFile, 0o644);
  for (const [slug, a] of Object.entries(out.apps)) console.log(slug.padEnd(14) + (a.ok ? String(a.missing.length).padStart(4) + ' missing of ' + a.commands + (a.in_mode ? ' (' + a.in_mode + ' in another workspace)' : '') : 'not measured: ' + a.why));
}
