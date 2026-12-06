#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: a stand-alone Node script that Studio (or the person) starts outside any page; it has no language catalog, and its sentences go to its own log files and result record. */
/**
 * cc-openmodelica-run.mjs: the OpenModelica link's run script (FX.761). Studio runs it with Node through engines.rs's add-on run
 * (`engine.run`, docs/ADDONS-SPEC.md § 16), the same contract as lib/firmware/driver/cc-firmware-run.mjs:
 *     node <folder>/engine/cc-openmodelica-run.mjs <folder>/cc-engine-job.json
 * The script reads <folder>/openmodelica-job.json, copies the job's Modelica files into <folder>/work/, builds the .mos script ITSELF
 * (strict names and numbers, see om-script.js: the job never carries script text), runs the person's own `omc` on it, and hands the
 * result back as one stored zip (`CCRESULT out/result.zip`): out/result.csv (or .mat), out/omc-log.txt, out/<name>.fmu when asked, and
 * cc-run.json, the record of the run. Progress lines: `CCPROGRESS 0.4`. `CCERROR <code>` only when the job itself is unusable
 * (a bad job file): a missing OpenModelica is NOT an error dump, it is a finished job whose record says `code: "openmodelica_not_found"`
 * and `message` (what to get and where).
 * By hand:  unzip run.zip -d run && node run/engine/cc-openmodelica-run.mjs run/openmodelica-job.json
 *
 * Which program: the FIRST of these that is a working OpenModelica (`omc --version` answers "OpenModelica x.y.z"):
 *   1. job.managedDir   a folder of a managed copy (omc inside it, or in bin/, usr/bin/, root/usr/bin/). FX.771: when the job gives none and Studio passed the add-on's own
 *                       folder (the third argument, `{data}`), it is the copy cc-openmodelica-get.mjs keeps there (<data>/openmodelica/current.json names it).
 *                       job.prefer = "own" moves this copy to the END of the list (the person's own install is used first when both exist);
 *   2. job.programPath  the program (or its folder) the person chose;
 *   3. the search path (PATH);
 *   4. the OPENMODELICAHOME environment variable;
 *   5. the usual install folders (Windows: Program Files\OpenModelica*; Linux: /usr/bin, /usr/local/bin, /opt/openmodelica; macOS: /opt/openmodelica, /Applications).
 * The record always says which copy ran: `program`, `source` (managed | chosen | path | openmodelicahome | usual) and `version`.
 *
 * Starts exactly one program: the `omc` file found (its base name must be omc or omc.exe), `shell: false`, with a time limit and an
 * output size limit. omc itself starts the C compiler and make it needs; that is OpenModelica's business, not a shell of ours.
 * Honest limit: a Modelica model is code and can call external programs; this script is not a sandbox. Self-contained on purpose
 * (no imports beyond Node's own), so it runs from any folder with any Node 18+.
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

export const PROGRAMS = ['omc'];
export const JOB_FILE = 'openmodelica-job.json';
export const MESSAGE_NOT_FOUND = 'OpenModelica was not found on this computer. Get it free from https://openmodelica.org/download/ and add it again, or choose the omc program in the add-on.';

// ---------------------------------------------------------------- the script builder (a copy of om-script.js; a test checks they agree)
const METHODS = ['dassl', 'ida', 'cvode', 'euler', 'heun', 'rungekutta', 'impeuler', 'trapezoid', 'radau1', 'radau3', 'radau5', 'lobatto2', 'lobatto4', 'lobatto6', 'irksco', 'dopri45'];
const OUTPUT_FORMATS = ['csv', 'mat'], FMU_TYPES = ['me', 'cs', 'me_cs'], FMU_VERSIONS = ['2.0'];
const IDENT = /^[A-Za-z_][A-Za-z0-9_]{0,63}$/;
const REL = /^[A-Za-z0-9_][A-Za-z0-9_.+-]{0,60}(\/[A-Za-z0-9_][A-Za-z0-9_.+-]{0,60}){0,6}$/;
const KEYWORDS = new Set(['algorithm', 'and', 'annotation', 'block', 'break', 'class', 'connect', 'connector', 'constant', 'constrainedby', 'der', 'discrete', 'each', 'else', 'elseif', 'elsewhen', 'encapsulated', 'end', 'enumeration', 'equation', 'expandable', 'extends', 'external', 'false', 'final', 'flow', 'for', 'function', 'if', 'import', 'impure', 'in', 'initial', 'inner', 'input', 'loop', 'model', 'not', 'operator', 'or', 'outer', 'output', 'package', 'parameter', 'partial', 'protected', 'public', 'pure', 'record', 'redeclare', 'replaceable', 'return', 'stream', 'then', 'true', 'type', 'when', 'while', 'within']);
const isClassName = (s) => typeof s === 'string' && s.length <= 200 && s.split('.').every((p) => IDENT.test(p) && !KEYWORDS.has(p));
const isRelPath = (s) => typeof s === 'string' && s.length <= 300 && REL.test(s) && !s.split('/').some((p) => p === '..' || p === '.' || p.endsWith('.'));
const isPrefix = (s) => typeof s === 'string' && IDENT.test(s) && !KEYWORDS.has(s);
function moString(s) {
  const t = String(s);
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(t)) return null;
  return '"' + t.replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
}
const num = (x) => typeof x === 'number' && Number.isFinite(x);
export function buildMos(job) {
  const problems = [];
  const bad = (code, text) => problems.push({ code, severity: 'error', text });
  if (!job || typeof job !== 'object') return { ok: false, text: '', problems: [{ code: 'mos.job', severity: 'error', text: 'The job is not an object.' }] };
  const action = job.action === undefined ? 'simulate' : job.action;
  if (action !== 'simulate' && action !== 'fmu') bad('mos.action', 'The action must be "simulate" or "fmu".');
  const files = Array.isArray(job.files) ? job.files : [];
  if (!files.length || files.length > 20) bad('mos.files', 'The job needs 1 to 20 Modelica files.');
  for (const f of files) if (!isRelPath(f) || !/\.mo$/.test(f)) bad('mos.path', 'A file name must be a plain relative name ending in .mo.');
  if (!isClassName(job.className)) bad('mos.className', 'The class name must be a Modelica name such as Package.Model.');
  const prefix = job.prefix === undefined ? 'result' : job.prefix;
  if (!isPrefix(prefix)) bad('mos.prefix', 'The result file prefix must be a plain identifier.');
  let simText = '', fmuText = '';
  if (action === 'simulate') {
    const t0 = job.startTime === undefined ? 0 : job.startTime;
    if (!num(t0) || t0 < 0 || t0 > 1e9) bad('mos.time', 'startTime must be a number of seconds from 0 to 1e9.');
    if (!num(job.stopTime) || job.stopTime <= (num(t0) ? t0 : 0) || job.stopTime > 1e9) bad('mos.time', 'stopTime must be a number of seconds above startTime and at most 1e9.');
    const tol = job.tolerance === undefined ? 1e-6 : job.tolerance;
    if (!num(tol) || !(tol >= 1e-14 && tol <= 0.1)) bad('mos.tolerance', 'tolerance must be a number from 1e-14 to 0.1.');
    const method = job.method === undefined ? 'dassl' : job.method;
    if (!METHODS.includes(method)) bad('mos.method', 'The method must be one of: ' + METHODS.join(', ') + '.');
    const intervals = job.intervals === undefined ? 500 : job.intervals;
    if (!Number.isInteger(intervals) || intervals < 1 || intervals > 5e6) bad('mos.intervals', 'intervals must be a whole number from 1 to 5000000.');
    const fmt = job.outputFormat === undefined ? 'csv' : job.outputFormat;
    if (!OUTPUT_FORMATS.includes(fmt)) bad('mos.format', 'outputFormat must be "csv" or "mat".');
    if (!problems.length) simText = `simulate(${job.className}, startTime=${t0}, stopTime=${job.stopTime}, numberOfIntervals=${intervals}, tolerance=${tol}, method=${moString(method)}, outputFormat=${moString(fmt)}, fileNamePrefix=${moString(prefix)});`;
  } else {
    const f = job.fmu || {};
    const version = f.version === undefined ? '2.0' : f.version, type = f.type === undefined ? 'me' : f.type;
    if (!FMU_VERSIONS.includes(version)) bad('mos.fmu', 'The FMI version must be 2.0.');
    if (!FMU_TYPES.includes(type)) bad('mos.fmu', 'The FMU type must be "me", "cs" or "me_cs".');
    if (!problems.length) fmuText = `buildModelFMU(${job.className}, version=${moString(version)}, fmuType=${moString(type)}, fileNamePrefix=${moString(prefix)});`;
  }
  if (problems.length) return { ok: false, text: '', problems };
  const lines = ['// CadCraft OpenModelica job (generated, see lib/fluidpower/om-script.js)'];
  for (const f of files) lines.push(`loadFile(${moString(f)});`);
  lines.push('getErrorString();', action === 'simulate' ? simText : fmuText, 'getErrorString();', '');
  return { ok: true, text: lines.join('\n'), problems };
}

// ---------------------------------------------------------------- stored zip (the same format as lib/chip/run/zip.js)
let TABLE = null;
function crc32(b) {
  if (!TABLE) { TABLE = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; TABLE[n] = c >>> 0; } }
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = TABLE[(c ^ b[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
export function zipStored(files) {
  const parts = [], central = [];
  let off = 0;
  for (const [name, data] of files) {
    const nb = Buffer.from(name, 'utf8'), crc = crc32(data);
    const h = Buffer.alloc(30 + nb.length);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt32LE(crc, 14); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(nb.length, 26); nb.copy(h, 30);
    const c = Buffer.alloc(46 + nb.length);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt32LE(crc, 16); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(nb.length, 28); c.writeUInt32LE(off, 42); nb.copy(c, 46);
    parts.push(h, data); central.push(c); off += h.length + data.length;
  }
  const cs = central.reduce((s, c) => s + c.length, 0), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(central.length, 8); end.writeUInt16LE(central.length, 10); end.writeUInt32LE(cs, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...parts, ...central, end]);
}

// ---------------------------------------------------------------- finding OpenModelica
const isFile = (p) => { try { return fs.statSync(p).isFile(); } catch { return false; } };
const isDir = (p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };
const OMC_NAMES = (platform) => (platform === 'win32' ? ['omc.exe'] : ['omc']);

/** the usual install folders (full paths of folders that may hold bin/omc), newest OpenModelica first on Windows */
export function usualFolders(platform = process.platform, env = process.env, list = (d) => { try { return fs.readdirSync(d); } catch { return []; } }) {
  if (platform === 'win32') {
    const roots = [env.ProgramFiles || 'C:\\Program Files', env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'C:\\'];
    const out = [];
    for (const r of roots) {
      const names = list(r).filter((n) => /^OpenModelica/i.test(n)).sort().reverse();
      for (const n of names) out.push(r.replace(/[\\/]+$/, '') + '\\' + n + '\\bin');
    }
    return out;
  }
  if (platform === 'darwin') return ['/opt/openmodelica/bin', '/usr/local/bin', '/opt/homebrew/bin', '/Applications/OpenModelica/bin'];
  return ['/usr/bin', '/usr/local/bin', '/opt/openmodelica/bin', '/opt/openmodelica/usr/bin'];
}

/** the omc files a folder or a program path can mean (a folder: itself, bin/, usr/bin/, root/usr/bin/, a Windows layout) */
function candidatesIn(p, platform) {
  const names = OMC_NAMES(platform);
  const out = [];
  if (isFile(p)) return [p];
  if (!isDir(p)) return out;
  for (const sub of ['', 'bin', 'usr/bin', 'root/usr/bin']) for (const n of names) { const f = path.join(p, sub, n); if (isFile(f)) out.push(f); }
  return out;
}

/** → { program, source, version, versionText, tried[] } or { program: null, tried[] } */
export async function findOpenModelica(job, { env = process.env, platform = process.platform, run = probe } = {}) {
  const tried = [];
  const order = [];
  const add = (source, list) => { for (const f of list) order.push({ source, file: f }); };
  const managedFirst = job.prefer !== 'own';
  const late = [];   // job.prefer = "own": the managed copy is tried after the person's own
  let managedN = 0;
  const addManaged = (list) => { for (const f of list) { (managedFirst ? order : late).push({ source: 'managed', file: f }); managedN++; } };
  if (job.managedDir) { if (path.isAbsolute(job.managedDir)) addManaged(candidatesIn(job.managedDir, platform)); else tried.push({ source: 'managed', path: String(job.managedDir), why: 'the managed folder must be a full path' }); if (!managedN) tried.push({ source: 'managed', path: String(job.managedDir), why: 'no omc in that folder' }); }
  const n0 = order.length;
  if (job.programPath) { if (path.isAbsolute(job.programPath)) add('chosen', candidatesIn(job.programPath, platform)); else tried.push({ source: 'chosen', path: String(job.programPath), why: 'the program must be a full path' }); if (order.length === n0) tried.push({ source: 'chosen', path: String(job.programPath), why: 'no omc there' }); }
  for (const d of String(env.PATH || '').split(path.delimiter)) if (d) for (const n of OMC_NAMES(platform)) { const f = path.join(d, n); if (isFile(f)) order.push({ source: 'path', file: f }); }
  if (env.OPENMODELICAHOME) add('openmodelicahome', candidatesIn(env.OPENMODELICAHOME, platform));
  for (const d of usualFolders(platform, env)) add('usual', candidatesIn(d, platform));
  order.push(...late);
  const seen = new Set();
  for (const c of order) {
    const key = path.resolve(c.file);
    if (seen.has(key)) continue;
    seen.add(key);
    if (!OMC_NAMES(platform).includes(path.basename(c.file))) { tried.push({ source: c.source, path: c.file, why: 'not a file named omc' }); continue; }
    const r = await run(c.file, c.source, env);
    if (r.ok) return { program: c.file, source: c.source, version: r.version, versionText: r.text, tried };
    tried.push({ source: c.source, path: c.file, why: r.why });
  }
  return { program: null, source: null, version: '', versionText: '', tried };
}

/** the environment omc needs when it comes from a folder of its own (a managed copy, a user-space unpack): libraries, headers, OPENMODELICAHOME */
export function omcEnv(program, baseEnv = process.env, platform = process.platform) {
  const env = { ...baseEnv, LC_ALL: 'C', LANG: 'C' };
  const home = path.dirname(path.dirname(program));
  if (platform === 'win32') { if (!env.OPENMODELICAHOME) env.OPENMODELICAHOME = home; return env; }
  if (['/usr', '/usr/local', '/'].includes(home)) return env;
  const libs = [path.join(home, 'lib', 'x86_64-linux-gnu'), path.join(home, 'lib', 'x86_64-linux-gnu', 'omc'), path.join(home, 'lib', 'aarch64-linux-gnu'), path.join(home, 'lib', 'aarch64-linux-gnu', 'omc'), path.join(home, 'lib', 'omc'), path.join(home, 'lib'), path.join(path.dirname(home), 'linklibs')].filter(isDir);
  const add = (name, list) => { if (list.length) env[name] = [...list, ...(env[name] ? [env[name]] : [])].join(path.delimiter); };
  add('LD_LIBRARY_PATH', libs); add('LIBRARY_PATH', libs);
  if (platform === 'darwin') add('DYLD_LIBRARY_PATH', libs);
  add('C_INCLUDE_PATH', [path.join(home, 'include')].filter(isDir));
  if (isDir(path.join(home, 'lib', 'omc')) || isDir(path.join(home, 'lib', 'x86_64-linux-gnu', 'omc'))) env.OPENMODELICAHOME = home;
  add('PATH', [path.dirname(program)]);
  return env;
}

function spawnCollect(program, args, { cwd, env, seconds, maxBytes = 4e6 }) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    let out = '', killed = false, over = false;
    const ch = spawn(program, args, { cwd, env, shell: false, windowsHide: true, detached: process.platform !== 'win32' });
    const take = (d) => { out += d; if (out.length > maxBytes) { out = out.slice(-Math.floor(maxBytes / 2)); over = true; } };
    ch.stdout.on('data', take); ch.stderr.on('data', take);
    const kill = () => { try { process.platform === 'win32' ? ch.kill() : process.kill(-ch.pid, 'SIGKILL'); } catch { try { ch.kill('SIGKILL'); } catch { /* gone */ } } };
    const timer = setTimeout(() => { killed = true; kill(); }, seconds * 1000);
    ch.on('error', (e) => { clearTimeout(timer); resolve({ code: 127, out: String(e.message || e), ms: Date.now() - t0, killed: false, over }); });
    ch.on('close', (code) => { clearTimeout(timer); resolve({ code: killed ? 124 : code ?? 1, out: killed ? out + '\n(stopped: omc ran longer than ' + seconds + ' s)' : out, ms: Date.now() - t0, killed, over }); });
  });
}
export async function probe(file, source, baseEnv) {
  const r = await spawnCollect(file, ['--version'], { cwd: path.dirname(file), env: omcEnv(file, baseEnv), seconds: 30, maxBytes: 20000 });
  const text = r.out.split(/\r?\n/).find((l) => /OpenModelica/i.test(l));
  if (r.code !== 0 || !text) return { ok: false, why: r.code === 127 ? 'could not be started: ' + r.out.slice(0, 120) : 'did not answer as OpenModelica (exit ' + r.code + ')' };
  const m = /OpenModelica\s+v?([0-9][0-9A-Za-z.+~_-]*)/i.exec(text);
  return { ok: true, version: m ? m[1] : '', text: text.trim().slice(0, 120) };
}

// ---------------------------------------------------------------- the job
const SAFE_NAME = /^[A-Za-z0-9_][A-Za-z0-9_.+-]*$/;
const MAX_COPY = 50 * 1024 * 1024;
const LIMITS = { timeLimitSeconds: [10, 6 * 3600, 1800], maxOutputBytes: [1e6, 2e9, 3e8] };
function limit(job, key) { const [lo, hi, def] = LIMITS[key]; const v = Number(job[key]); return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : def; }
const errorsOf = (text) => text.split(/\r?\n/).filter((l) => /(^|\W)(error|Error:|failed)\b/i.test(l) && l.trim()).map((l) => l.trim().slice(0, 300)).slice(0, 20);

/** FX.771: the folder of the managed copy the get script keeps in the add-on's own folder (`<data>/openmodelica/current.json` -> its `dir`), or ''. Only a plain folder name inside it is believed. */
export function managedDirOf(dataDir) {
  if (!dataDir || !path.isAbsolute(dataDir)) return '';
  try {
    const cur = JSON.parse(fs.readFileSync(path.join(dataDir, 'openmodelica', 'current.json'), 'utf8'));
    if (cur && cur.format === 'cadcraft-openmodelica-current' && typeof cur.dir === 'string' && /^[A-Za-z0-9][A-Za-z0-9._+-]{0,80}$/.test(cur.dir) && !cur.dir.includes('..')) {
      const d = path.join(dataDir, 'openmodelica', cur.dir);
      return isDir(d) ? d : '';
    }
  } catch { /* none kept */ }
  return '';
}

export async function runJob(dir, { log = (s) => process.stdout.write(s + '\n'), env = process.env, platform = process.platform, dataDir = '' } = {}) {
  const job = JSON.parse(fs.readFileSync(path.join(dir, JOB_FILE), 'utf8'));
  if (job.format !== 'cadcraft-openmodelica-job' || job.version !== 1) throw new Error('not an OpenModelica job');
  if (!job.managedDir) { const m = managedDirOf(dataDir); if (m) job.managedDir = m; }
  const mos = buildMos(job);
  if (!mos.ok) throw new Error('the job is refused: ' + mos.problems.map((p) => p.text).join(' '));
  const action = job.action === undefined ? 'simulate' : job.action;
  const prefix = job.prefix === undefined ? 'result' : job.prefix;
  const seconds = limit(job, 'timeLimitSeconds'), maxOut = limit(job, 'maxOutputBytes');
  const work = path.join(dir, 'work'), out = path.join(dir, 'out');
  fs.mkdirSync(work, { recursive: true }); fs.mkdirSync(out, { recursive: true });
  const record = { format: 'cadcraft-openmodelica-run', version: 1, ok: false, action, className: job.className, started: new Date().toISOString(), platform, program: '', source: '', programVersion: '', tried: [], files: [], steps: [] };
  const finish = (extra = {}) => {
    Object.assign(record, extra);
    record.ended = new Date().toISOString();
    const files = []; let total = 0;
    for (const n of fs.readdirSync(out).sort()) {
      if (n === 'result.zip') continue;
      const f = path.join(out, n), st = fs.statSync(f);
      if (!st.isFile()) continue;
      if (total + st.size > maxOut) { record.cut = true; record.cutFile = n; continue; }
      total += st.size; files.push(['out/' + n, fs.readFileSync(f)]); record.files.push({ name: 'out/' + n, bytes: st.size });
    }
    files.push(['cc-run.json', Buffer.from(JSON.stringify(record, null, 2))]);
    fs.writeFileSync(path.join(out, 'result.zip'), zipStored(files));
    log('CCPROGRESS 1');
    log('CCRESULT out/result.zip');
    return record;
  };
  log('CCPROGRESS 0.05');
  const found = await findOpenModelica(job, { env, platform });
  record.tried = found.tried;
  if (!found.program) {
    fs.writeFileSync(path.join(out, 'omc-log.txt'), MESSAGE_NOT_FOUND + '\n' + found.tried.map((t) => `looked at ${t.path} (${t.source}): ${t.why}`).join('\n') + '\n');
    return finish({ ok: false, code: 'openmodelica_not_found', message: MESSAGE_NOT_FOUND });
  }
  Object.assign(record, { program: found.program, source: found.source, programVersion: found.version, programVersionText: found.versionText });
  log('running ' + found.program + ' ' + found.versionText + ' (' + found.source + ')');
  log('CCPROGRESS 0.15');
  // the job's Modelica files go into work/ (plain names only; a file the job names but did not bring is a refusal)
  for (const f of job.files) {
    const src = path.join(dir, f), dst = path.join(work, f);
    if (!isFile(src)) return finish({ ok: false, code: 'file_missing', message: 'The job names ' + f + ', which is not in the package.' });
    if (fs.statSync(src).size > MAX_COPY) return finish({ ok: false, code: 'file_too_big', message: f + ' is larger than 50 MB.' });
    fs.mkdirSync(path.dirname(dst), { recursive: true }); fs.copyFileSync(src, dst);
  }
  fs.writeFileSync(path.join(work, 'run.mos'), mos.text);
  const res = await spawnCollect(found.program, ['run.mos'], { cwd: work, env: omcEnv(found.program, env, platform), seconds });
  fs.writeFileSync(path.join(out, 'omc-log.txt'), res.out);
  record.steps.push({ tool: 'omc', args: ['run.mos'], code: res.code, ms: res.ms, killed: res.killed, logTruncated: res.over });
  log('CCPROGRESS 0.9');
  const errs = errorsOf(res.out);
  let ok = res.code === 0 && !res.killed;
  const names = fs.readdirSync(work);
  if (action === 'simulate') {
    const fmt = job.outputFormat === 'mat' ? 'mat' : 'csv', want = `${prefix}_res.${fmt}`;
    if (names.includes(want)) fs.copyFileSync(path.join(work, want), path.join(out, 'result.' + fmt)); else ok = false;
    if (/The simulation finished successfully/.test(res.out) === false) ok = false;
  } else {
    const fmu = names.filter((n) => n.endsWith('.fmu'));
    if (!fmu.length) ok = false;
    for (const n of fmu) if (SAFE_NAME.test(n)) fs.copyFileSync(path.join(work, n), path.join(out, n));
  }
  return finish({ ok, errors: errs, ...(ok ? {} : { code: res.killed ? 'time_limit' : 'omc_failed', message: res.killed ? 'OpenModelica ran longer than the time limit and was stopped.' : 'OpenModelica did not finish the job; see omc-log.txt.' }) });
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  const arg = process.argv[2];
  if (!arg) { console.log('usage: node cc-openmodelica-run.mjs <job folder>/openmodelica-job.json [<add-on data folder>]   (Studio passes <job folder>/cc-engine-job.json and {data})'); process.exit(2); }
  const dir = fs.existsSync(arg) && fs.statSync(arg).isDirectory() ? path.resolve(arg) : path.dirname(path.resolve(arg));
  runJob(dir, { dataDir: process.argv[3] || '' }).then(() => process.exit(0), (e) => { console.log('CCERROR job_failed'); console.error(String(e.stack || e)); process.exit(3); });
}
