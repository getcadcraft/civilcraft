#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: a stand-alone Node script that Studio (or the person) starts outside any page; it has no language catalog, and its sentences go to its own log files. */
/**
 * cc-firmware-run.mjs — the Firmware add-on's run script (0.12 EC.17). Studio runs it with Node through engines.rs's add-on run
 * (`engine.run`, docs/ADDONS-SPEC.md § 16): Studio unpacks the run package into a fresh folder, asks the person once, and starts
 *     node <folder>/engine/cc-firmware-run.mjs <folder>/cc-engine-job.json
 * The script then starts the person's OWN programs (make, CMake, Ninja, a C compiler, git, a flashing program) one after another as
 * separate programs — never a shell — reading the steps from <folder>/firmware-job.json, and hands the logs and the files it was asked
 * for back as one stored zip (`CCRESULT out/result.zip`). Nothing is bundled: a program that is not on this computer fails its step with
 * "not found". Same protocol and shape as the Chip design add-on's run script (lib/chip/run/driver/cc-chip-run.mjs).
 * By hand:  unzip run.zip -d run && node run/engine/cc-firmware-run.mjs run/firmware-job.json
 *
 * firmware-job.json: { format: 'cadcraft-firmware-job', version: 1, projectDir: '' | '/home/me/blinky', toolsDir: '' | '/opt/arm/bin',
 *                      steps: [{ tool, args: [..], label?, optional?, stdout?: 'out/x.txt' }], collect: ['build/', 'app.map'], stepSeconds? }
 *   projectDir  a full path the person typed: the steps run THERE (their own project folder, with its own version-control state).
 *               Empty: the steps run in the job folder, on the files the person opened in the panel (they are in the package).
 *   tool        one of PROGRAMS (looked for in toolsDir, toolsDir/bin, then the search path).
 *   args        plain strings; `{tools}/…` becomes a path under the tools folder, `{job}/…` a path inside the job folder; any other
 *               full path or `..` step is refused, so an argument cannot point outside the project. git takes only the read-only
 *               argument lists in GIT_READS.
 *   collect     files (exact names) and folders (ending in `/`) inside the folder the steps ran in; from a folder only files the run
 *               made or changed with a build-output ending (COLLECT_EXT) come back, as project/<path> in the result.
 * Honest limit: make, CMake and the compilers are full programs, and a Makefile can run anything: this script is not a sandbox. It runs
 * what the person's own project says, in the person's own folder, exactly as typing the command there would.
 * Self-contained on purpose (no imports beyond Node's own), so it runs from any folder with any Node 18+.
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

export const PROGRAMS = ['make', 'gmake', 'cmake', 'ninja', 'gcc', 'clang', 'arm-none-eabi-gcc', 'arm-none-eabi-size', 'arm-none-eabi-objcopy', 'arm-none-eabi-nm', 'git', 'openocd', 'pyocd', 'st-flash', 'dfu-util', 'west', 'gdb', 'gdb-multiarch', 'arm-none-eabi-gdb', 'kas'];
export const GIT_READS = [['status', '--porcelain=v2', '--branch'], ['log', '-1', '--format=%H%x09%an%x09%aI%x09%s'], ['rev-parse', '--show-toplevel'], ['describe', '--always', '--dirty'], ['--version']];
export const COLLECT_EXT = ['.map', '.hex', '.bin', '.elf', '.axf', '.lst', '.txt', '.log', '.json', '.uf2', '.dfu'];
const SAFE_REL = /^[A-Za-z0-9_.][A-Za-z0-9_.+-]*(\/[A-Za-z0-9_.][A-Za-z0-9_.+-]*)*\/?$/;
const MAX_COLLECT = 200 * 1024 * 1024;

// ---------------------------------------------------------------- stored zip (the same format as lib/chip/run/zip.js)
let TABLE = null;
function crc32(b) {
  if (!TABLE) { TABLE = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; TABLE[n] = c >>> 0; } }
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = TABLE[(c ^ b[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function zipStored(files) {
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

// ---------------------------------------------------------------- checks
export function checkArg(a, job, dir = '') {
  if (typeof a !== 'string' || a.length > 4000 || /[\u0000]/.test(a)) throw new Error('bad argument');
  const jm = /^([\w.-]*=)?\{job\}\/(.*)$/.exec(a);
  if (jm) { if (!dir || !SAFE_REL.test(jm[2]) || jm[2].split('/').includes('..')) throw new Error('bad {job} path: ' + a); return (jm[1] || '') + path.join(dir, jm[2]); }
  if (a.startsWith('{tools}/')) { if (!job.toolsDir) throw new Error('no tools folder for ' + a); if (a.split('/').includes('..')) throw new Error('bad {tools} path: ' + a); return path.join(job.toolsDir, a.slice(8)); }
  // a path-like word must stay inside the folder the step runs in: no full paths, no `..` steps (inside -I… -D…=… values too)
  for (const part of a.split(/[=,; ]/)) {
    const bare = part.replace(/^-(isystem|include|iquote|idirafter|[ILDUoTBWlfm])/, '').replace(/^["']/, '');
    if (/^([A-Za-z]:[\\/]|[\\/])/.test(bare) || bare.split(/[\\/]/).includes('..')) throw new Error('argument leaves the project folder: ' + a);
  }
  return a;
}
export function checkGit(args) {
  if (!GIT_READS.some((g) => g.length === args.length && g.every((x, i) => x === args[i]))) throw new Error('git is only asked to read: ' + args.join(' '));
}

function findProgram(tool, job) {
  if (!PROGRAMS.includes(tool)) throw new Error('not a program this script may start: ' + tool);
  const names = process.platform === 'win32' ? [tool + '.exe', tool + '.bat', tool + '.cmd', tool] : [tool];
  const dirs = [];
  if (job.toolsDir) dirs.push(job.toolsDir, path.join(job.toolsDir, 'bin'));
  for (const d of String(process.env.PATH || '').split(path.delimiter)) if (d) dirs.push(d);
  for (const d of dirs) for (const n of names) { const p = path.join(d, n); try { if (fs.statSync(p).isFile()) return p; } catch { /* next */ } }
  return null;
}

function runOne(program, args, cwd, env, seconds, stdoutPath) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    let out = '', killed = false;
    const ch = spawn(program, args, { cwd, env, shell: false, windowsHide: true, detached: process.platform !== 'win32' });
    const sink = stdoutPath ? fs.createWriteStream(stdoutPath) : null;
    const take = (d) => { out += d; if (out.length > 4e6) out = out.slice(-2e6); };
    ch.stdout.on('data', (d) => { take(d); if (sink) sink.write(d); });
    ch.stderr.on('data', take);
    const timer = setTimeout(() => { killed = true; try { process.platform === 'win32' ? ch.kill() : process.kill(-ch.pid, 'SIGKILL'); } catch { ch.kill('SIGKILL'); } }, seconds * 1000);
    ch.on('error', (e) => { clearTimeout(timer); if (sink) sink.end(); resolve({ code: 127, out: String(e.message || e), ms: Date.now() - t0 }); });
    ch.on('close', (code) => { clearTimeout(timer); const done = () => resolve({ code: killed ? 124 : code ?? 1, out: killed ? out + '\n(stopped: the step ran longer than ' + seconds + ' s)' : out, ms: Date.now() - t0 }); if (sink) sink.end(done); else done(); });
  });
}

function walk(dir, rel, out, depth = 0) {
  const full = rel ? path.join(dir, rel) : dir;
  let st;
  try { st = fs.lstatSync(full); } catch { return; }
  if (st.isSymbolicLink()) return;
  if (st.isDirectory()) { if (depth > 12 || path.basename(full) === '.git') return; for (const n of fs.readdirSync(full).sort()) walk(dir, rel ? rel + '/' + n : n, out, depth + 1); return; }
  if (st.isFile()) out.push([rel, st.size, st.mtimeMs]);
}

export async function runJob(dir, { log = (s) => process.stdout.write(s + '\n') } = {}) {
  const job = JSON.parse(fs.readFileSync(path.join(dir, 'firmware-job.json'), 'utf8'));
  if (job.format !== 'cadcraft-firmware-job' || job.version !== 1) throw new Error('not a firmware job');
  if (job.toolsDir && !path.isAbsolute(job.toolsDir)) throw new Error('the tools folder must be a full path');
  let cwd = dir;
  if (job.projectDir) {
    if (!path.isAbsolute(job.projectDir)) throw new Error('the project folder must be a full path');
    let st = null; try { st = fs.statSync(job.projectDir); } catch { st = null; }
    if (!st || !st.isDirectory()) throw new Error('the project folder is not there: ' + job.projectDir);
    cwd = path.resolve(job.projectDir);
  }
  fs.mkdirSync(path.join(dir, 'out'), { recursive: true });
  const env = { ...process.env, LC_ALL: 'C', LANG: 'C' };   // messages in the form buildlog.js reads
  if (job.toolsDir) env.PATH = [job.toolsDir, path.join(job.toolsDir, 'bin'), env.PATH].join(path.delimiter);
  const steps = Array.isArray(job.steps) ? job.steps.slice(0, 40) : [];
  const record = { format: 'cadcraft-firmware-run', version: 1, ok: true, steps: [], started: new Date().toISOString(), platform: process.platform, inProject: !!job.projectDir };
  const t0 = Date.now() - 2000;
  for (let i = 0; i < steps.length; i++) {
    const st = steps[i];
    log('CCPROGRESS ' + (i / Math.max(1, steps.length)).toFixed(3));
    const label = String(st.label || st.tool).replace(/[^\w.+ -]/g, '').slice(0, 40) || 'step';
    const logName = 'out/log-' + String(i + 1).padStart(2, '0') + '-' + label.replace(/\s+/g, '-') + '.txt';
    const r = { tool: String(st.tool), label, args: [], code: 0, ms: 0, log: logName, program: '' };
    try {
      if (st.stdout && (!SAFE_REL.test(st.stdout) || !st.stdout.startsWith('out/') || st.stdout.includes('..'))) throw new Error('stdout must be a file under out/');
      const args = (Array.isArray(st.args) ? st.args : []).slice(0, 400).map((a) => checkArg(a, job, dir));
      if (r.tool === 'git') checkGit(args);
      const program = findProgram(r.tool, job);
      r.args = args;
      if (!program) { r.code = 127; fs.writeFileSync(path.join(dir, logName), r.tool + ': not found on this computer' + (job.toolsDir ? ' (looked in ' + job.toolsDir + ' and on the search path)' : ' (looked on the search path)') + '\n'); }
      else {
        r.program = program;
        log('running ' + r.tool + ' ' + args.join(' ').slice(0, 300));
        const res = await runOne(program, args, cwd, env, Math.min(Number(job.stepSeconds) || 1800, 6 * 3600), st.stdout ? path.join(dir, st.stdout) : null);
        r.code = res.code; r.ms = res.ms;
        fs.writeFileSync(path.join(dir, logName), res.out);
      }
    } catch (e) { r.code = 126; fs.writeFileSync(path.join(dir, logName), String(e.message || e) + '\n'); }
    record.steps.push(r);
    if (r.code !== 0 && !st.optional) { record.ok = false; record.failed = i; break; }
  }
  record.ended = new Date().toISOString();
  const files = []; let total = 0;
  const take = (name, full, size) => { if (total + size > MAX_COLLECT) { record.cut = true; return; } total += size; files.push([name, fs.readFileSync(full)]); };
  { const l = []; walk(path.join(dir, 'out'), '', l); for (const [rel, size] of l) if (rel !== 'result.zip') take('out/' + rel, path.join(dir, 'out', rel), size); }
  const collect = (Array.isArray(job.collect) ? job.collect : []).filter((c) => typeof c === 'string' && SAFE_REL.test(c) && !c.split('/').includes('..')).slice(0, 40);
  const got = new Set();
  for (const c of collect) {
    if (!c.endsWith('/')) { const full = path.join(cwd, c); try { const st = fs.lstatSync(full); if (st.isFile() && !got.has(c)) { got.add(c); take('project/' + c, full, st.size); } } catch { /* not made */ } continue; }
    if (cwd === dir && (c === 'out/' || c === 'engine/')) continue;
    const l = []; walk(path.join(cwd, c), '', l);
    for (const [rel, size, mtime] of l) { const name = c + rel; if (got.has(name) || mtime < t0 || !COLLECT_EXT.includes(path.extname(rel).toLowerCase())) continue; got.add(name); take('project/' + name, path.join(cwd, c, rel), size); }
  }
  files.push(['cc-run.json', Buffer.from(JSON.stringify(record, null, 2))]);
  fs.writeFileSync(path.join(dir, 'out/result.zip'), zipStored(files));
  log('CCPROGRESS 1');
  log('CCRESULT out/result.zip');
  return record;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  const arg = process.argv[2];
  if (!arg) { console.log('usage: node cc-firmware-run.mjs <job folder>/firmware-job.json   (Studio passes <job folder>/cc-engine-job.json)'); process.exit(2); }
  const dir = fs.existsSync(arg) && fs.statSync(arg).isDirectory() ? path.resolve(arg) : path.dirname(path.resolve(arg));
  runJob(dir).then(() => process.exit(0), (e) => { console.log('CCERROR job_failed'); console.error(String(e.stack || e)); process.exit(3); });
}
