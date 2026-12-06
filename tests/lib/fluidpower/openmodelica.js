/* SPDX-License-Identifier: Apache-2.0 */
/**
 * openmodelica.js: the small API the OpenModelica link add-on calls (FX.761). DOM-free, no packages. Works WITHOUT Studio for everything
 * that needs no program: write the .mo, read a result file a person ran themselves. The part that runs OpenModelica goes through
 * CadCraft Studio (`engine.run`) exactly like the Firmware add-on (lib/firmware/run.js): a stored zip with the job, the Modelica files and
 * the run script goes in, a stored zip with the result comes back.
 *
 *   prepareJob(circuit | moText, opts)  -> { ok, problems, files, job, mos, map }     files: { name: text } to put into the job folder / package
 *   makePackage({ files, script })      -> Uint8Array   the stored zip Studio runs (adds engine/cc-openmodelica-run.mjs)
 *   resultOf(zipBytes)                  -> { files, record }
 *   readJob(files, map)                 -> { ok, result, record, log, fmu, problems }     files: the result zip's files (or any { name: bytes | text })
 *   studioRunner(bridge)                -> { available(), run(pkg, { signal, onProgress }) -> { files, record } }
 *   firmwareBridge(win)                 -> the bridge or null (browser, tablet, Studio without engines)
 *   handReadme(job)                     -> text: how to run the job by hand with `omc` (no Studio)
 * opts of prepareJob: { name (package name), action 'simulate' | 'fmu', className, stopTime, startTime, tolerance, method, intervals, outputFormat,
 *   fmu: { version, type }, managedDir, programPath, timeLimitSeconds, maxOutputBytes, extraFiles: { 'lib.mo': text } }.
 * Studio manifest the add-on needs: permission `engine.run`; engine declaration DECL below (programs ['node'], the script under engine/).
 */
import { zipStored, unzipStored } from '../chip/run/zip.js';
import { toModelica } from './modelica-out.js';
import { msg } from './messages.js';
import { readResultCsv, readResultMat } from './om-results.js';
import { buildMos, isClassName, isRelPath, isPrefix, METHODS, OUTPUT_FORMATS, FMU_TYPES } from './om-script.js';

export const SCRIPT = 'engine/cc-openmodelica-run.mjs';
export const JOB_FILE = 'openmodelica-job.json';
export const JOB_FORMAT = 'cadcraft-openmodelica-job';
export const DECL = Object.freeze({ addon: 'modelicalink', name: 'OpenModelica link', programs: ['node'], script: SCRIPT, args: ['{script}', '{job}'] });
export const MODEL_FILE = 'model.mo';
export { METHODS, OUTPUT_FORMATS, FMU_TYPES };

const SRC = { kind: 'engine', name: 'cc-fluidpower-modelica' };
const prob = (code, text, vars = {}, severity = 'error') => ({ id: 'fpm:' + code, code, severity, text, about: [], source: SRC, vars });
const dec = new TextDecoder();
const asText = (v) => (v instanceof Uint8Array ? dec.decode(v) : String(v));

export function prepareJob(input, opts = {}) {
  const problems = [];
  let moText = '', map = null, className = opts.className;
  const action = opts.action === undefined ? 'simulate' : opts.action;
  let tEnd, tolerance = opts.tolerance, intervals = opts.intervals;
  if (typeof input === 'string') {
    moText = input;
    if (!moText.trim()) return { ok: false, problems: [prob('job.empty', msg('modelicalink.say.job.empty'))], files: {}, job: null, mos: '', map: null };
    if (moText.length > 20e6) return { ok: false, problems: [prob('job.size', msg('modelicalink.say.job.size'))], files: {}, job: null, mos: '', map: null };
  } else {
    const w = toModelica(input, { name: opts.name, tolerance, interval: opts.interval });
    problems.push(...w.problems);
    if (!w.ok) return { ok: false, problems, files: {}, job: null, mos: '', map: null };
    moText = w.text; map = w.map; className = className || w.map.model;
    tEnd = w.map.experiment.stopTime;
    if (intervals === undefined) intervals = Math.max(1, Math.min(5e6, Math.round(w.map.experiment.stopTime / w.map.experiment.interval)));
    if (tolerance === undefined) tolerance = w.map.experiment.tolerance;
  }
  const extra = opts.extraFiles && typeof opts.extraFiles === 'object' ? opts.extraFiles : {};
  const files = { [MODEL_FILE]: moText };
  for (const [name, text] of Object.entries(extra)) {
    if (!isRelPath(name) || !/\.mo$/.test(name) || name === MODEL_FILE) { problems.push(prob('job.extraFile', msg('modelicalink.say.job.extra_file'), { file: String(name).slice(0, 80) })); continue; }
    files[name] = String(text);
  }
  const job = {
    format: JOB_FORMAT, version: 1, action, className, files: Object.keys(files), prefix: opts.prefix === undefined ? 'result' : opts.prefix,
    startTime: opts.startTime === undefined ? 0 : opts.startTime, stopTime: opts.stopTime === undefined ? tEnd : opts.stopTime, tolerance, method: opts.method,
    intervals, outputFormat: opts.outputFormat, fmu: opts.fmu, managedDir: opts.managedDir || '', programPath: opts.programPath || '',
    timeLimitSeconds: opts.timeLimitSeconds, maxOutputBytes: opts.maxOutputBytes,
  };
  for (const k of Object.keys(job)) if (job[k] === undefined) delete job[k];
  if (job.managedDir === '') delete job.managedDir;
  if (job.programPath === '') delete job.programPath;
  const m = buildMos(job);
  if (!m.ok) { problems.push(...m.problems); return { ok: false, problems, files: {}, job, mos: '', map }; }
  files[JOB_FILE] = JSON.stringify(job, null, 2);
  files['run.mos'] = m.text;
  return { ok: !problems.some((p) => p.severity === 'error'), problems, files, job, mos: m.text, map };
}

export function handReadme(job) {
  return [
    'CadCraft OpenModelica job',
    '',
    // i18n-ignore: text written into the job package's README.txt
    'Without CadCraft Studio you can run the job yourself with your own OpenModelica (https://openmodelica.org/download/):',
    '',
    // i18n-ignore: a command line written into the README.txt
    '    omc run.mos',
    '',
    // i18n-ignore: text written into the job package's README.txt
    job && job.action === 'fmu' ? 'It writes a .fmu file next to the script.' : 'It writes ' + ((job && job.prefix) || 'result') + '_res.' + ((job && job.outputFormat) || 'csv') + ' next to the script; open that file in the OpenModelica link add-on.',
    '',
  ].join('\n');
}

/** The stored zip Studio runs: the job files plus the run script (the caller reads cc-openmodelica-run.mjs and passes its bytes). */
export function makePackage({ files = {}, script } = {}) {
  if (!(script instanceof Uint8Array) || !script.length) throw new Error('makePackage: the run script is missing') // i18n-ignore: developer assertion;
  const own = {};
  for (const [k, v] of Object.entries(files)) { if (k.startsWith('engine/') || k.startsWith('out/') || k.startsWith('work/')) continue; own[k] = v; }
  let job = null; try { job = JSON.parse(own[JOB_FILE]); } catch { job = null; }
  return zipStored({ ...own, [SCRIPT]: script, 'README.txt': handReadme(job) });
}

export function resultOf(bytes) {
  const files = unzipStored(bytes);
  let record = null;
  if (files['cc-run.json']) { try { record = JSON.parse(dec.decode(files['cc-run.json'])); } catch { record = null; } delete files['cc-run.json']; }
  return { files, record };
}

/** Reads what a run returned (or what a person ran by hand: result.csv / result.mat / <x>_res.csv). `map` is prepareJob's map; without it every column is a series. */
export function readJob(files, map = null) {
  const problems = [];
  const names = Object.keys(files || {});
  const pick = (re) => names.find((n) => re.test(n));
  const logName = pick(/(^|\/)omc-log\.txt$/);
  const recName = pick(/(^|\/)cc-run\.json$/);
  let record = null;
  if (recName) { try { record = JSON.parse(asText(files[recName])); } catch { problems.push(prob('read.record', msg('modelicalink.say.job.record'), {}, 'warning')); } }
  const log = logName ? asText(files[logName]) : '';
  const fmuName = pick(/\.fmu$/);
  const fmu = fmuName ? { name: fmuName.split('/').pop(), bytes: files[fmuName] instanceof Uint8Array ? files[fmuName] : new TextEncoder().encode(String(files[fmuName])) } : null;
  const csv = pick(/(^|\/)(result|[A-Za-z0-9_]+_res)\.csv$/), mat = pick(/(^|\/)(result|[A-Za-z0-9_]+_res)\.mat$/);
  let result = null;
  if (csv) result = readResultCsv(files[csv], map);
  else if (mat) result = readResultMat(files[mat] instanceof Uint8Array ? files[mat] : new TextEncoder().encode(String(files[mat])), map);
  if (result) problems.push(...result.problems);
  if (record && record.ok === false) problems.push(prob(record.code || 'run.failed', record.message || msg('modelicalink.say.job.not_finished'), { program: record.program || '', source: record.source || '' }));
  if (!result && !fmu && !(record && record.ok === false)) problems.push(prob('read.nothing', msg('modelicalink.say.job.nothing')));
  const ok = !!((result && result.ok) || fmu) && !(record && record.ok === false);
  return { ok, result, record, log, fmu, problems };
}

/* ------------------------------------------------------------------ Studio bridge (the same calls as lib/firmware/run.js studioRunner) */
const sleep = (ms, signal) => new Promise((res) => { const t = setTimeout(res, ms); signal?.addEventListener('abort', () => { clearTimeout(t); res(); }, { once: true }); });
const fail = (code, message = code) => Object.assign(new Error(message), { code });
const codeOf = (e) => { const m = /^([a-z0-9_]+):/.exec(String((e && e.message) || e || '')); return m ? m[1] : (e && e.code) || 'bridge'; };

export function firmwareBridge(win = globalThis) {
  const b = win && win.cadcraftDesktop && win.cadcraftDesktop.engines;
  return b && typeof b.addonStart === 'function' && typeof b.status === 'function' ? b : null;
}
export function studioRunner(bridge, { name = DECL.name, addon = DECL.addon } = {}) {
  const decl = { ...DECL, name, addon, programs: DECL.programs.slice(), args: DECL.args.slice() };
  return {
    kind: 'studio', decl,
    async available() {
      if (!bridge) return { ok: false, why: 'studio_only' };
      try { const r = await bridge.addonFind(decl); return r && r.found ? { ok: true, program: r.program || 'node', allowed: !!r.allowed } : { ok: false, why: 'no_node' }; } catch (e) { return { ok: false, why: codeOf(e) === 'unsupported' ? 'studio_only' : 'unavailable' }; }
    },
    async run(pkg, { signal = null, onProgress = null, pollMs = 300 } = {}) {
      if (!bridge) throw fail('studio_only');
      const found = await bridge.addonFind(decl).catch(() => null);
      if (!found || !found.found) { const picked = await bridge.addonPick(decl).catch(() => null); if (!picked) throw fail('no_node'); }
      let job;
      try { job = await bridge.addonStart(decl, pkg, {}); } catch (e) { throw fail(codeOf(e), String((e && e.message) || e)); }
      for (;;) {
        if (signal?.aborted) { try { await bridge.cancel(job); } catch { /* finished already */ } throw fail('cancelled'); }
        let s;
        try { s = await bridge.status(job); } catch (e) { throw fail('bridge', String((e && e.message) || e)); }
        onProgress?.(Math.max(0, Math.min(1, Number(s.progress) || 0)), s.log || []);
        if (s.state === 'done') return resultOf(await bridge.result(job));
        if (s.state === 'failed' || s.state === 'cancelled') throw fail(s.error || s.state, (s.log || []).slice(-5).join('\n'));
        await sleep(pollMs, signal);
      }
    },
  };
}
void isClassName; void isPrefix;
