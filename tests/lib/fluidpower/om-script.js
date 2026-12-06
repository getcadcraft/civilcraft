/* SPDX-License-Identifier: Apache-2.0 */
/**
 * om-script.js: builds the OpenModelica script (.mos) of a job (FX.761). DOM-free, no packages.
 *
 *   buildMos(job) -> { ok, text, problems }
 *
 * job: { files: ['model.mo', ...], className: 'Pkg.Circuit', action: 'simulate' | 'fmu', startTime, stopTime, tolerance, method,
 *        intervals, outputFormat: 'csv' | 'mat', prefix: 'result', fmu: { version: '2.0', type: 'me' | 'cs' | 'me_cs' } }
 *
 * NO text of a person is ever pasted into the script as code. Every name is checked against a strict pattern (a dotted Modelica
 * identifier for a class, a plain relative path of letters, digits and _ . + - for a file, an allow-list for the method, the output
 * format and the FMU type), every number must be a finite number inside a range, and everything that goes in is then written as a
 * quoted string with `\` and `"` escaped (a character below 0x20 is refused outright). A refusal is an error problem and no script.
 * The runner (driver/cc-openmodelica-run.mjs) carries a copy of this file's code and a test checks the two give the same text.
 * Honest limit: the script loads the person's own Modelica files, and Modelica code can call external programs: this is not a sandbox.
 */

const SRC = { kind: 'engine', name: 'cc-fluidpower-modelica' };
import { msg } from './messages.js';
const prob = (code, text, vars = {}) => ({ id: 'fpm:' + code, code, severity: 'error', text, about: [], source: SRC, vars });

export const METHODS = Object.freeze(['dassl', 'ida', 'cvode', 'euler', 'heun', 'rungekutta', 'impeuler', 'trapezoid', 'radau1', 'radau3', 'radau5', 'lobatto2', 'lobatto4', 'lobatto6', 'irksco', 'dopri45']);
export const OUTPUT_FORMATS = Object.freeze(['csv', 'mat']);
export const FMU_TYPES = Object.freeze(['me', 'cs', 'me_cs']);
export const FMU_VERSIONS = Object.freeze(['2.0']);
const IDENT = /^[A-Za-z_][A-Za-z0-9_]{0,63}$/;
const REL = /^[A-Za-z0-9_][A-Za-z0-9_.+-]{0,60}(\/[A-Za-z0-9_][A-Za-z0-9_.+-]{0,60}){0,6}$/;
const KEYWORDS = new Set(['algorithm', 'and', 'annotation', 'block', 'break', 'class', 'connect', 'connector', 'constant', 'constrainedby', 'der', 'discrete', 'each', 'else', 'elseif', 'elsewhen', 'encapsulated', 'end', 'enumeration', 'equation', 'expandable', 'extends', 'external', 'false', 'final', 'flow', 'for', 'function', 'if', 'import', 'impure', 'in', 'initial', 'inner', 'input', 'loop', 'model', 'not', 'operator', 'or', 'outer', 'output', 'package', 'parameter', 'partial', 'protected', 'public', 'pure', 'record', 'redeclare', 'replaceable', 'return', 'stream', 'then', 'true', 'type', 'when', 'while', 'within']);

/** a dotted Modelica class name: Pkg.Sub.Model, every part an identifier that is not a keyword */
export const isClassName = (s) => typeof s === 'string' && s.length <= 200 && s.split('.').every((p) => IDENT.test(p) && !KEYWORDS.has(p));
/** a plain relative file name inside the job folder: no full path, no `..`, no drive, no leading dash, no spaces */
export const isRelPath = (s) => typeof s === 'string' && s.length <= 300 && REL.test(s) && !s.split('/').some((p) => p === '..' || p === '.' || p.endsWith('.'));
export const isPrefix = (s) => typeof s === 'string' && IDENT.test(s) && !KEYWORDS.has(s);

/** a Modelica string literal, or null when the text holds a control character */
export function moString(s) {
  const t = String(s);
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(t)) return null;
  return '"' + t.replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
}
const num = (x) => typeof x === 'number' && Number.isFinite(x);

export function buildMos(job) {
  const problems = [];
  const bad = (code, text, vars) => problems.push(prob(code, text, vars));
  if (!job || typeof job !== 'object') return { ok: false, text: '', problems: [prob('mos.job', msg('modelicalink.say.mos.job'))] };
  const action = job.action === undefined ? 'simulate' : job.action;
  if (action !== 'simulate' && action !== 'fmu') bad('mos.action', msg('modelicalink.say.mos.action'), { action: String(action).slice(0, 40) });
  const files = Array.isArray(job.files) ? job.files : [];
  if (!files.length) bad('mos.files', msg('modelicalink.say.mos.files'));
  if (files.length > 20) bad('mos.files', msg('modelicalink.say.mos.files_max'), { count: files.length });
  for (const f of files) if (!isRelPath(f) || !/\.mo$/.test(f)) bad('mos.path', msg('modelicalink.say.mos.path'), { file: String(f).slice(0, 80) });
  if (!isClassName(job.className)) bad('mos.className', msg('modelicalink.say.mos.class'), { className: String(job.className).slice(0, 80) });
  const prefix = job.prefix === undefined ? 'result' : job.prefix;
  if (!isPrefix(prefix)) bad('mos.prefix', msg('modelicalink.say.mos.prefix'), { prefix: String(prefix).slice(0, 80) });
  let simText = '', fmuText = '';
  if (action === 'simulate') {
    const t0 = job.startTime === undefined ? 0 : job.startTime;
    if (!num(t0) || t0 < 0 || t0 > 1e9) bad('mos.time', msg('modelicalink.say.mos.start'), { startTime: String(job.startTime).slice(0, 40) });
    if (!num(job.stopTime) || job.stopTime <= (num(t0) ? t0 : 0) || job.stopTime > 1e9) bad('mos.time', msg('modelicalink.say.mos.stop'), { stopTime: String(job.stopTime).slice(0, 40) });
    const tol = job.tolerance === undefined ? 1e-6 : job.tolerance;
    if (!num(tol) || !(tol >= 1e-14 && tol <= 0.1)) bad('mos.tolerance', msg('modelicalink.say.mos.tolerance'), { tolerance: String(job.tolerance).slice(0, 40) });
    const method = job.method === undefined ? 'dassl' : job.method;
    if (!METHODS.includes(method)) bad('mos.method', msg('modelicalink.say.mos.method', { methods: METHODS.join(', ') }), { method: String(method).slice(0, 40) });
    const intervals = job.intervals === undefined ? 500 : job.intervals;
    if (!Number.isInteger(intervals) || intervals < 1 || intervals > 5e6) bad('mos.intervals', msg('modelicalink.say.mos.intervals'), { intervals: String(job.intervals).slice(0, 40) });
    const fmt = job.outputFormat === undefined ? 'csv' : job.outputFormat;
    if (!OUTPUT_FORMATS.includes(fmt)) bad('mos.format', msg('modelicalink.say.mos.format'), { outputFormat: String(fmt).slice(0, 20) });
    if (!problems.length) simText = `simulate(${job.className}, startTime=${t0}, stopTime=${job.stopTime}, numberOfIntervals=${intervals}, tolerance=${tol}, method=${moString(method)}, outputFormat=${moString(fmt)}, fileNamePrefix=${moString(prefix)});`;
  } else {
    const f = job.fmu || {};
    const version = f.version === undefined ? '2.0' : f.version, type = f.type === undefined ? 'me' : f.type;
    if (!FMU_VERSIONS.includes(version)) bad('mos.fmu', msg('modelicalink.say.mos.fmi'), { version: String(version).slice(0, 20) });
    if (!FMU_TYPES.includes(type)) bad('mos.fmu', msg('modelicalink.say.mos.fmu_type'), { type: String(type).slice(0, 20) });
    if (!problems.length) fmuText = `buildModelFMU(${job.className}, version=${moString(version)}, fmuType=${moString(type)}, fileNamePrefix=${moString(prefix)});`;
  }
  if (problems.length) return { ok: false, text: '', problems };
  const lines = ['// CadCraft OpenModelica job (generated, see lib/fluidpower/om-script.js)'];
  for (const f of files) lines.push(`loadFile(${moString(f)});`);
  lines.push('getErrorString();', action === 'simulate' ? simText : fmuText, 'getErrorString();', '');
  return { ok: true, text: lines.join('\n'), problems };
}
