#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * apply.mjs — apply the independent ТЗ-003 patch set to a stock CivilCraft 0.16 root.
 * Usage: node apply.mjs --target /path/to/civilcraft-0.16 [--check] [--dry-run]
 *
 * Nothing is copied from other local trees: only files in this directory (patches/ and src/) are installed.
 * Every patch is verified with `patch --dry-run` before anything is written; originals are backed up once.
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const MARKER = '.civilcraft-003-applied.json';
const args = process.argv.slice(2);
const getArg = (flag, fallback = null) => {
  const i = args.indexOf(flag);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const target = getArg('--target');
const checkOnly = args.includes('--check') || args.includes('--dry-run');

if (!target) {
  console.error('Usage: node apply.mjs --target <stock CivilCraft 0.16 root> [--check]');
  process.exit(2);
}
const root = path.resolve(target);
if (!fs.existsSync(path.join(root, 'app', 'addons.js')) || !fs.existsSync(path.join(root, 'devshell', 'render.php'))) {
  console.error('ERROR: target is not a CivilCraft source root (app/addons.js or devshell/render.php missing): ' + root);
  process.exit(2);
}
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const ver = String(pkg.version || '');
if (ver && !/^0\.16\b/.test(ver)) {
  console.error(`ERROR: expected CivilCraft 0.16, found ${ver} in ${root}/package.json`);
  process.exit(2);
}

const patches = fs.readdirSync(path.join(HERE, 'patches')).filter((f) => f.endsWith('.patch')).sort();
const runPatch = (file, dry) => {
  const cmd = ['-p1', '--forward', '--batch', '--no-backup-if-mismatch'];
  if (dry) cmd.push('--dry-run');
  cmd.push('-i', path.join(HERE, 'patches', file));
  return spawnSync('patch', cmd, { cwd: root, encoding: 'utf8' });
};

// Phase 1: verify every patch against the (possibly already-patched) target without writing.
let clean = true;
for (const file of patches) {
  const r = runPatch(file, true);
  if (r.status === 0) console.log(`VERIFY OK   ${file} (applies cleanly)`);
  else if (/Reversed \( Previously applied \) patch|previously applied/i.test(r.stdout + r.stderr)) console.log(`VERIFY SKIP ${file} (already applied)`);
  else { console.error(`VERIFY FAIL ${file}\n${r.stdout}\n${r.stderr}`); clean = false; }
}
if (!clean) { console.error('VERIFICATION FAILED: nothing was written.'); process.exit(1); }

const srcFiles = fs.readdirSync(path.join(HERE, 'src')).filter((f) => f.endsWith('.js')).sort();
if (checkOnly) {
  console.log(`VERIFICATION OK: ${patches.length} patches, ${srcFiles.length} independent modules, target ${root}`);
  process.exit(0);
}

// Phase 2: backup originals once and install modules.
const backupDir = path.join(root, '.civilcraft-003-backup');
const manifestPath = path.join(root, MARKER);
if (fs.existsSync(manifestPath)) {
  console.log('Already applied (marker present). Re-running patch check only; no files changed.');
  process.exit(0);
}
fs.mkdirSync(backupDir, { recursive: true });
const touched = new Set();
for (const file of patches) {
  const text = fs.readFileSync(path.join(HERE, 'patches', file), 'utf8');
  for (const line of text.split('\n')) {
    const m = /^\+\+\+ b\/(.+)$/.exec(line);
    if (m) touched.add(m[1]);
  }
}
for (const rel of touched) {
  const src = path.join(root, rel), dst = path.join(backupDir, rel);
  if (!fs.existsSync(src)) continue;
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.copyFileSync(src, dst);
}
const modDir = path.join(root, 'app', 'addon-tools');
fs.mkdirSync(modDir, { recursive: true });
for (const f of srcFiles) fs.copyFileSync(path.join(HERE, 'src', f), path.join(modDir, f));

// Phase 3: apply patches.
for (const file of patches) {
  const r = runPatch(file, false);
  if (r.status !== 0 && !/previously applied/i.test(r.stdout + r.stderr)) {
    console.error(`APPLY FAILED ${file}: ${r.stdout}\n${r.stderr}`);
    process.exit(1);
  }
  console.log('APPLIED      ' + file);
}
fs.writeFileSync(manifestPath, JSON.stringify({
  appliedAt: new Date().toISOString(),
  targetVersion: ver || '0.16',
  patches, modules: srcFiles, backup: '.civilcraft-003-backup',
}, null, 2));
console.log(`VERIFICATION OK: ${patches.length} patches applied, ${srcFiles.length} modules installed in app/addon-tools/, backups in .civilcraft-003-backup/`);
