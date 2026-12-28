#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test.mjs — run this app's tests from a clean clone (`npm test`; 0.4 item 0.8, docs/DEVSHELL.md). Node 20.19+
 * (the app's .js files are ES modules without a "type": "module", so Node must detect them).
 *
 *   npm test                       every tests/bin/test-*.mjs, Node only (no browser, no website)
 *   npm test -- --only test-x.mjs  one file, installing only the tool folders it uses;   -- --offline  never download;   -- --no-python;   -- --list
 *   npm test -- --oracles          also the copyleft reference readers some checks compare against (LibreDWG, web-ifc,
 *                                  occt-import-js; test-only black boxes, never part of the app — PROVENANCE.md)
 *
 * Steps: (1) the libraries the app and its tests use, by exact version (devshell/fetch-vendor.mjs, sha256-checked);
 * (2) .cc-test/ — a copy of tests/ laid out like the getcadcraft.com repo the tests were written in, with the app,
 * the libraries, the shared shell and fixtures/ linked in, so the tests run unchanged; (3) npm packages a test folder
 * declares (tools/<x>/package.json, installed once into .cc-test) and Python packages (tools/<x>/requirements.txt →
 * tools/<x>/venv; --no-python skips); (4) each test file in turn; a summary; exit 1 if any failed. LibreOffice and the
 * ODA converter are not installed here: the tests say what they skip.
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { fetchVendor } from './fetch-vendor.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const MIRROR = path.join(ROOT, '.cc-test');
const META = JSON.parse(fs.readFileSync(path.join(HERE, 'app.json'), 'utf8'));
const SLUG = META.app.slug;
const args = process.argv.slice(2);
const opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
const OFFLINE = args.includes('--offline');
const ORACLES = args.includes('--oracles');
/** npm packages that are copyleft reference readers: installed only with --oracles (0.4 part 2, L.5). */
const COPYLEFT_NPM = { 'web-ifc': 'MPL-2.0', 'occt-import-js': 'LGPL-2.1', '@mlightcad/libredwg-web': 'GPL-3.0' };

function copyTree(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const n of fs.readdirSync(from)) {
    const a = path.join(from, n), b = path.join(to, n);
    if (fs.statSync(a).isDirectory()) copyTree(a, b);
    else if (!fs.existsSync(b) || fs.statSync(b).mtimeMs < fs.statSync(a).mtimeMs || fs.statSync(b).size !== fs.statSync(a).size) fs.copyFileSync(a, b);
  }
}
function link(target, at) {
  fs.mkdirSync(path.dirname(at), { recursive: true });
  try { fs.rmSync(at, { recursive: true, force: true }); } catch {}
  try { fs.symlinkSync(path.relative(path.dirname(at), target), at); }
  catch (e) {
    // Windows without Developer Mode may not make symlinks: a junction for a folder, a copy for a file
    if (e.code !== 'EPERM' || process.platform !== 'win32') throw e;
    const abs = path.resolve(path.dirname(at), target);
    if (fs.statSync(abs).isDirectory()) fs.symlinkSync(abs, at, 'junction'); else fs.copyFileSync(abs, at);
  }
}

export function buildMirror() {
  const vj = JSON.parse(fs.readFileSync(path.join(HERE, 'vendor.json'), 'utf8'));
  const vend = { ...vj.libs, ...(ORACLES ? vj.oracles || {} : {}) };
  for (const d of ['bin', 'tools', 'lib']) if (fs.existsSync(path.join(ROOT, 'tests', d))) copyTree(path.join(ROOT, 'tests', d), path.join(MIRROR, d));
  // The app is copied, not linked: modules that find vendor/ by a relative path from their own location
  // (../../../vendor/…) must resolve inside the mirror, and Node follows symlinks to the real file.
  const appDir = path.join(MIRROR, 'public_html/assets/apps', SLUG, 'dev');
  fs.rmSync(appDir, { recursive: true, force: true });
  copyTree(path.join(ROOT, 'app'), appDir);
  for (const d of fs.readdirSync(path.join(HERE, 'site/assets'))) {
    if (d === 'vendor') continue;
    link(path.join(HERE, 'site/assets', d), path.join(MIRROR, 'public_html/assets', d));
  }
  // The full repo keeps the shared scripts in assets/scripts; an app's repo ships them as assets/js. Tests written there name the first.
  const js = path.join(HERE, 'site/assets/js');
  if (fs.existsSync(js) && !fs.existsSync(path.join(HERE, 'site/assets/scripts'))) link(js, path.join(MIRROR, 'public_html/assets/scripts'));
  link(path.join(HERE, 'site/core'), path.join(MIRROR, 'public_html/core'));
  // Some tests reach the shared files where the website keeps them now (assets/scripts, assets/styles/css).
  for (const [from, at] of [['js', 'scripts'], ['css', 'styles/css']]) if (fs.existsSync(path.join(HERE, 'site/assets', from))) link(path.join(HERE, 'site/assets', from), path.join(MIRROR, 'public_html/assets', at));
  for (const f of fs.readdirSync(path.join(HERE, 'site'))) if (/^favicon/.test(f)) link(path.join(HERE, 'site', f), path.join(MIRROR, 'public_html', f));
  for (const [lib, v] of Object.entries(vend)) {
    const dir = path.join(HERE, 'vendor', lib, v.version);
    fs.mkdirSync(dir, { recursive: true });
    link(dir, path.join(MIRROR, 'public_html/assets/vendor', lib, v.version));
    const cur = path.join(MIRROR, 'public_html/assets/vendor', lib, 'current');   // current → "<version>", as on the site
    try { fs.rmSync(cur, { recursive: true, force: true }); } catch {}
    link(path.join(path.dirname(cur), v.version), cur);
  }
  if (fs.existsSync(path.join(ROOT, 'fixtures'))) link(path.join(ROOT, 'fixtures'), path.join(MIRROR, 'fixtures'));
  fs.mkdirSync(path.join(MIRROR, 'tmp'), { recursive: true });
}

/**
 * The tool folders (tests/tools/<x>) these test files use, followed through relative imports and the paths they name: with --only, only
 * their npm packages and Python environments are installed (GitHub detailcraft#24).
 */
export function toolsNeeded(tests, root = MIRROR) {
  const need = new Set(), seen = new Set(), queue = tests.map((t) => path.join(root, 'bin', t));
  const inTools = (abs) => { const r = path.relative(path.join(root, 'tools'), abs).split(path.sep); return r[0] && r[0] !== '..' ? r[0] : null; };
  const follow = (abs) => {
    const tool = inTools(abs);
    if (tool) need.add(tool);
    if (/\.(m?js|cjs|py|sh)$/.test(abs) && !abs.includes(`${path.sep}node_modules${path.sep}`)) queue.push(abs);
  };
  while (queue.length) {
    const file = queue.shift();
    if (seen.has(file) || !fs.existsSync(file) || !fs.statSync(file).isFile()) continue;
    seen.add(file);
    const text = fs.readFileSync(file, 'utf8').replace(/^\s*(?:\/\/|\*|\/\*).*$/gm, '');
    for (const m of text.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)(['"])(\.\.?\/[^'"\n]+)\1/g)) follow(path.resolve(path.dirname(file), m[2]));
    // 'tools/x-test/read.py', `${ROOT}/tools/x-test/venv`, path.join(ROOT, 'tools', 'x-test', 'read.py')
    const joined = text.replace(/(['"`])tools\1\s*,\s*(['"`])/g, '$2tools/').replace(/(tools\/[\w-]+)(['"`])\s*,\s*\2/g, '$1/');
    for (const m of joined.matchAll(/\btools\/([a-z0-9-]+)((?:\/[\w.-]+)*)/g)) {
      need.add(m[1]);
      if (m[2]) follow(path.join(root, 'tools', m[1], m[2]));
    }
    for (const m of text.matchAll(/(['"`])(\.\.?\/[\w./-]+)\1/g)) {       // a neighbour: '../x-test', './worker.mjs'
      const abs = path.resolve(path.dirname(file), m[2]);
      if (inTools(abs) && fs.existsSync(abs)) follow(abs);
    }
    for (const m of text.matchAll(/(['"`])([\w-]+\.(?:m?js|py|sh))\1/g)) follow(path.join(path.dirname(file), m[2]));   // 'worker.mjs' beside it
  }
  return need;
}

function npmInstall(only) {
  const tools = path.join(MIRROR, 'tools');
  if (!fs.existsSync(tools)) return [];
  const out = [];
  for (const d of fs.readdirSync(tools)) {
    if (only && !only.has(d)) continue;
    const dir = path.join(tools, d);
    if (!fs.existsSync(path.join(dir, 'package.json')) || fs.existsSync(path.join(dir, 'node_modules'))) continue;
    if (OFFLINE) { out.push(`${d}: npm packages not installed (--offline)`); continue; }
    const pj = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
    const cl = Object.keys({ ...pj.dependencies, ...pj.devDependencies }).filter((n) => COPYLEFT_NPM[n]);
    if (cl.length && !ORACLES) { out.push(`${d}: not installed — needs ${cl.map((n) => `${n} (${COPYLEFT_NPM[n]})`).join(', ')}, a test-only reference reader; run npm test -- --oracles to include it`); continue; }
    console.log(`npm install in tests/tools/${d} …`);
    const lock = fs.existsSync(path.join(dir, 'package-lock.json'));
    const r = spawnSync('npm', [lock ? 'ci' : 'install', '--no-audit', '--no-fund', '--loglevel=error'], { cwd: dir, stdio: 'inherit' });
    if (r.status !== 0) out.push(`${d}: npm ${lock ? 'ci' : 'install'} failed`);
  }
  return out;
}

/** tools/<x>/requirements.txt → tools/<x>/venv (python3 -m venv + pip install -r), once. --no-python skips. */
function pythonVenvs(only) {
  const tools = path.join(MIRROR, 'tools');
  if (!fs.existsSync(tools) || args.includes('--no-python')) return [];
  const out = [];
  for (const d of fs.readdirSync(tools)) {
    if (only && !only.has(d)) continue;
    const dir = path.join(tools, d), req = path.join(dir, 'requirements.txt');
    if (!fs.existsSync(req) || fs.existsSync(path.join(dir, 'venv/bin/python'))) continue;
    if (OFFLINE) { out.push(`${d}: Python packages not installed (--offline)`); continue; }
    console.log(`python venv in tests/tools/${d} …`);
    const mk = spawnSync('python3', ['-m', 'venv', path.join(dir, 'venv')], { stdio: 'inherit' });
    if (mk.status !== 0) { out.push(`${d}: python3 -m venv failed (install python3-venv), its checks are skipped`); continue; }
    const pip = spawnSync(path.join(dir, 'venv/bin/pip'), ['install', '-q', '-r', req], { stdio: 'inherit' });
    if (pip.status !== 0) out.push(`${d}: pip install -r requirements.txt failed`);
  }
  return out;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const tests = fs.existsSync(path.join(ROOT, 'tests/bin')) ? fs.readdirSync(path.join(ROOT, 'tests/bin')).filter((f) => /^test-.*\.mjs$/.test(f)).sort() : [];
  const only = opt('--only');
  const run = only ? tests.filter((t) => t === only || t === only + '.mjs') : tests;
  if (args.includes('--list')) { console.log(run.join('\n') || '(no tests)'); process.exit(0); }
  if (!run.length) { console.log('No tests in tests/bin.'); process.exit(only ? 1 : 0); }

  const problems = [];
  if (!OFFLINE) {
    const v = await fetchVendor({ quiet: false, oracles: ORACLES });
    console.log(`libraries: ${v.fetched} fetched, ${v.kept} already here`);
    for (const f of v.failed) problems.push('library: ' + f);
  }
  buildMirror();
  const needed = only ? toolsNeeded(run) : null;   // a plain `npm test` prepares everything
  if (needed) console.log(`tool folders these tests use: ${[...needed].sort().join(', ') || 'none'}`);
  problems.push(...npmInstall(needed));
  problems.push(...pythonVenvs(needed));

  // Node 22+ warns on stderr for every app module without a "type" (detected as ES by its syntax, on purpose — see
  // pack.php's package.json); tests that check for "no errors logged" would count that warning.
  const nodeOptions = [process.env.NODE_OPTIONS, '--disable-warning=MODULE_TYPELESS_PACKAGE_JSON'].filter(Boolean).join(' ');
  const results = [];
  for (const t of run) {
    console.log(`\n▶ ${t}`);
    const t0 = Date.now();
    const r = spawnSync(process.execPath, [path.join(MIRROR, 'bin', t)], { cwd: MIRROR, stdio: 'inherit', env: { ...process.env, CC_DEVSHELL: '1', NODE_OPTIONS: nodeOptions } });
    results.push({ t, code: r.status ?? 1, s: ((Date.now() - t0) / 1000).toFixed(1) });
  }
  console.log('\n' + results.map((r) => `${r.code === 0 ? 'pass' : 'FAIL'}  ${r.t}  (${r.s} s)`).join('\n'));
  for (const p of problems) console.log('note  ' + p);
  const failed = results.filter((r) => r.code !== 0).length;
  console.log(`${results.length - failed} of ${results.length} test files passed`);
  process.exit(failed ? 1 : 0);
}
