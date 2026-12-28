/* SPDX-License-Identifier: Apache-2.0 */
/**
 * queue.mjs — `cadcraft queue <folder>` (MW.1511): watches a folder of PartCraft files and writes each file's STEP, mesh,
 * print and drawing files by the rules kept in it (`exportOnSave`), on a machine of the person's own. Nothing is sent anywhere.
 *
 *   runQueue({ folder, out, once, every, state, dry, run, say, now, sleep, stop }) → exit code (0, or 2 when a file failed)
 *
 * What changed is told by the content's SHA-256, never by times from another machine. The state file and the log are
 * written to a temporary file and renamed. A lock file in the state folder stops a second queue on the same folder.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { load } from './headless/apps.mjs';
import { openDocument } from './queue-make.mjs';

export const STATE_DIR = '.cadcraft-queue';
export const LOG_KEPT = 500;
const SETTLE_MS = 2000;
const PART_FILE = /\.partcraft(-asm)?\.json$/i;

export class QueueProblem extends Error {}

let tmpN = 0;
export function writeAtomic(file, bytes) {
  const tmp = path.join(path.dirname(file), '.' + path.basename(file).slice(0, 100) + '.' + process.pid + '-' + (tmpN++) + '.tmp');
  try { fs.writeFileSync(tmp, bytes); fs.renameSync(tmp, file); }
  catch (e) { try { fs.unlinkSync(tmp); } catch { /* not made */ } throw e; }
}

const readJson = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } };

/** Part and assembly files under `folder`, not below `skip`; links to folders and dot folders are not followed. */
export function listFiles(folder, skip = null) {
  const out = [];
  const walk = (dir, depth) => {
    let list;
    try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const d of list) {
      if (d.name.startsWith('.') || d.name === 'node_modules') continue;
      const p = path.join(dir, d.name);
      if (d.isDirectory()) { if (depth < 16 && p !== skip) walk(p, depth + 1); }
      else if (d.isFile() && PART_FILE.test(d.name)) out.push(p);
    }
  };
  walk(folder, 0);
  return out.sort();
}

function alive(pid) { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } }

/** Take the lock in `dir` → release(). A lock of a process of this machine that is gone is taken over. */
function lock(dir, t, now) {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'queue.lock');
  const mine = { host: os.hostname(), pid: process.pid, at: new Date(now()).toISOString(), id: crypto.randomUUID() };
  for (let go = 0; go < 2; go++) {
    try {
      fs.writeFileSync(file, JSON.stringify(mine), { flag: 'wx' });
      return () => { try { if (readJson(file)?.id === mine.id) fs.unlinkSync(file); } catch { /* gone */ } };
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      let held = null;
      try { held = readJson(file); } catch { /* damaged: said below */ }
      if (held && held.host === mine.host && Number.isInteger(held.pid) && !alive(held.pid)) { fs.unlinkSync(file); continue; }
      throw new QueueProblem(t('queue.err.locked', { host: held?.host || '?', at: held?.at || '?', file }));
    }
  }
  throw new QueueProblem(t('queue.err.locked', { host: '?', at: '?', file }));
}

export async function runQueue({ folder, out = null, once = false, every = 5, state = null, dry = false, run = null, say = console.log, now = () => Date.now(), sleep = null, stop = null }) {
  const E = await load('partcraft', 'export-on-save.js'), { t } = await load('partcraft', 'i18n.js');
  if (run) { run = path.resolve(run); folder ||= path.dirname(run); }
  folder = path.resolve(folder);
  if (!fs.existsSync(folder) || !fs.statSync(folder).isDirectory()) throw new QueueProblem(t('queue.err.no_folder', { folder }));
  if (run && (!fs.existsSync(run) || !fs.statSync(run).isFile())) throw new QueueProblem(t('queue.err.no_file', { file: run }));
  const outDir = out ? path.resolve(out) : null;
  const stateFile = state ? path.resolve(state) : path.join(folder, STATE_DIR, 'state.json');
  const logFile = path.join(path.dirname(stateFile), 'queue.log.json');
  const keeps = !dry && !run;   // a run on demand and a dry run keep nothing: the watching queue's own record stays as it is
  const releases = [];
  const release = () => { while (releases.length) releases.pop()(); };
  if (keeps) {
    const dirs = new Set([path.join(folder, STATE_DIR), path.dirname(stateFile)]);
    try { for (const d of dirs) releases.push(lock(d, t, now)); } catch (e) { release(); throw e; }
  }
  try {
    let kept = null;
    try { kept = readJson(stateFile); } catch (e) { throw new QueueProblem(t('queue.err.state', { file: stateFile, reason: e.message })); }
    const memory = { files: kept?.files || {}, outputs: kept?.outputs || {} };
    const log = () => { try { return readJson(logFile)?.results || []; } catch { return []; } };
    const results = keeps ? log() : [];
    const unreadable = new Map();   // rel → hash already said (watching)
    const relOf = (file) => path.relative(folder, file).split(path.sep).join('/');

    const note = (entry) => {
      results.push({ at: new Date(now()).toISOString(), ...entry });
      while (results.length > LOG_KEPT) results.shift();
    };
    const keep = () => {
      if (!keeps) return;
      writeAtomic(stateFile, JSON.stringify({ format: 'cadcraft-queue-state', version: 1, ...memory }, null, 1));
      writeAtomic(logFile, JSON.stringify({ format: 'cadcraft-queue-log', version: 1, results }, null, 1));
    };

    /** One file. → 'skip' (unchanged), 'ok' or 'failed' */
    async function one(file, force) {
      const rel = relOf(file), t0 = now();
      let bytes;
      try { bytes = fs.readFileSync(file); } catch (e) { say(t('queue.line.failed', { file: rel, reason: e.message })); note({ file: rel, error: e.message }); return 'failed'; }
      const hash = crypto.createHash('sha256').update(bytes).digest('hex');
      const prev = memory.files[rel];
      if (!force && prev?.hash === hash) return 'skip';
      let doc;
      try { doc = await openDocument(bytes, path.basename(file)); }
      catch (e) {
        if (unreadable.get(rel) !== hash) { say(t('queue.line.failed', { file: rel, reason: e.message })); note({ file: rel, error: e.message }); }
        unreadable.set(rel, hash);
        return 'failed';
      }
      const at = new Date(now()).toISOString();
      const cfg = doc.cfg;
      if (!cfg || (!force && !cfg.on) || !cfg.formats.length) {
        say(t('queue.line.no_rules', { file: rel }));
        memory.files[rel] = { hash, status: doc.status, at, files: [] };
        return 'ok';
      }
      // a file seen for the first time counts as a save, not as a change of status
      const before = prev?.status ?? doc.status;
      const due = force ? { due: true } : E.dueNow(cfg, { statusBefore: before, statusNow: doc.status });
      if (!due.due) {
        say(t(due.why === 'not_released' ? 'queue.line.not_released' : 'queue.line.unchanged', { file: rel }));
        memory.files[rel] = { hash, status: doc.status, at, files: prev?.files || [] };
        return 'ok';
      }
      const dir = outDir ? path.join(outDir, path.dirname(rel)) : path.dirname(file);
      if (dry) { say(t('queue.line.dry', { file: rel, formats: cfg.formats.join(', ').toUpperCase(), folder: dir })); return 'ok'; }
      const res = await E.runExportOnSave(cfg, {
        name: doc.name, force, now,
        produce: (format) => doc.produce(format, cfg),
        write: async (name, data) => {
          const target = path.join(dir, name), owner = memory.outputs[target];
          if (owner && owner !== rel && fs.existsSync(path.join(folder, owner))) throw new Error(t('queue.err.taken', { other: owner }));
          fs.mkdirSync(dir, { recursive: true });
          writeAtomic(target, data);
          memory.outputs[target] = rel;
        },
      });
      const wrote = res.files.filter((f) => f.ok).map((f) => f.file);
      const errors = res.files.filter((f) => !f.ok).map((f) => t('eos.failed_one', { what: f.file || f.format.toUpperCase(), reason: f.error }));
      const ms = Math.max(0, now() - t0);
      if (wrote.length) say(t('queue.line.wrote', { file: rel, files: wrote.join(', '), secs: (ms / 1000).toFixed(1) }));
      for (const line of errors) say(t('queue.line.failed', { file: rel, reason: line }));
      for (const line of doc.notes) say(t('queue.line.note', { file: rel, note: line }));
      // nothing or not all was written: the status as it was is kept, so the next change of the file tries again
      memory.files[rel] = { hash, status: res.failed ? before : doc.status, at, files: wrote, ...(errors.length ? { refused: errors } : {}) };
      note({ file: rel, formats: cfg.formats, files: wrote, ms, ...(errors.length ? { error: errors.join(' ') } : {}), ...(doc.notes.length ? { notes: doc.notes } : {}) });
      return res.failed ? 'failed' : 'ok';
    }

    if (run) return (await one(run, true)) === 'failed' ? 2 : 0;

    let stopped = false;
    const wait = sleep || ((ms) => new Promise((res) => {
      const done = () => { clearTimeout(timer); process.off('SIGINT', onStop); process.off('SIGTERM', onStop); res(); };
      const onStop = () => { stopped = true; done(); };
      const timer = setTimeout(done, ms);
      process.on('SIGINT', onStop); process.on('SIGTERM', onStop);
    }));
    const onSignal = () => { stopped = true; };
    if (!once) { process.on('SIGINT', onSignal); process.on('SIGTERM', onSignal); say(t('queue.watching', { folder, seconds: every })); }
    try {
      for (;;) {
        let failed = 0;
        const list = listFiles(folder, outDir);
        for (const file of list) {
          if (stopped) break;
          if (!once) {
            let st;
            try { st = fs.statSync(file); } catch { continue; }
            if (Math.abs(Date.now() - st.mtimeMs) < SETTLE_MS) continue;   // still being written: the next pass takes it
          }
          let got;
          try { got = await one(file, false); }
          catch (e) { got = 'failed'; say(t('queue.line.failed', { file: relOf(file), reason: e.message })); note({ file: relOf(file), error: e.message }); }
          if (got === 'failed') failed++;
          if (got !== 'skip') keep();
        }
        keep();
        if (once) { if (!list.length) say(t('queue.empty', { folder })); return failed ? 2 : 0; }
        if (stopped || stop?.()) return 0;
        await wait(Math.max(1, every) * 1000);
        if (stopped || stop?.()) return 0;
      }
    } finally { process.off('SIGINT', onSignal); process.off('SIGTERM', onSignal); }
  } finally { release(); }
}
