/* SPDX-License-Identifier: Apache-2.0 */
/**
 * sequence.js — test sequences: steps, limits, pass or fail, and a printable report (0.12 EC.21). DOM-free; imports ./analysis.js.
 *
 * A sequence is { name, unit under test?, steps: [step] }. A step is one of
 *   { kind: 'write',   instrument, command }                        send a command, expect no answer
 *   { kind: 'measure', instrument, command, low?, high?, unit? }    send a query; the answer's first number is the value; limits are
 *                                                                   inclusive (low ≤ value ≤ high); a side left out is not checked
 *   { kind: 'compute', expr, low?, high?, unit? }                   a value from earlier steps by name (analysis.evalExpr), e.g. "V1 * I1"
 *   { kind: 'wait',    ms }                                         wait (a simulated bench only moves its clock)
 * Each step has an `id` (the name other steps use) and a `name` (what the report shows). A step that errors fails. A measure or
 * compute step with no limits is recorded and neither passes nor fails. The run passes when no step failed.
 * onFail: 'continue' (default) runs every step; 'stop' ends at the first failure and marks the rest skipped.
 *
 *   checkSequence(seq, instruments) → [{ step, code }]
 *   runSequence(seq, { transports: { name: { query(cmd) } }, wait?(ms), now?() }) → Promise<result>
 *   judge(value, low, high) → true | false | null
 *   reportHtml(result, words) → a complete HTML page (prints on one sheet per ~40 steps)      reportCsv(result, words) → text
 *   SAMPLE_SEQUENCE   a sequence for the simulated bench; sampleSequence() gives it with its names in the page's language
 */
import { evalExpr } from './analysis.js';
import { msg } from './messages.js';

export const KINDS = ['write', 'measure', 'compute', 'wait'];
const code = (c) => Object.assign(new Error(c), { code: c });
export const judge = (value, low, high) => {
  const lo = low === null || low === undefined || low === '' ? null : Number(low), hi = high === null || high === undefined || high === '' ? null : Number(high);
  if (lo === null && hi === null) return null;
  if (!Number.isFinite(value)) return false;
  return (lo === null || value >= lo) && (hi === null || value <= hi);
};
/** The first number in an instrument's answer ("+5.000000E+00", "5.0 V", "1,2,3" → 1). */
export const firstNumber = (text) => { const m = /[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/.exec(String(text ?? '')); return m ? Number(m[0]) : NaN; };

/** → [{ step (1-based, 0 = the whole sequence), code }] ; codes: empty kind id id_twice needs_command not_query is_query needs_expr needs_ms limits */
export function checkSequence(seq, instruments = []) {
  const out = [], ids = new Set();
  if (!seq || !Array.isArray(seq.steps) || !seq.steps.length) return [{ step: 0, code: 'empty' }];
  seq.steps.forEach((s, i) => {
    const bad = (code) => out.push({ step: i + 1, code });
    if (!KINDS.includes(s.kind)) bad('kind');
    if (s.id) { if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(s.id)) bad('id'); if (ids.has(s.id)) bad('id_twice'); ids.add(s.id); }
    if ((s.kind === 'write' || s.kind === 'measure') && (!s.command || !instruments.includes(s.instrument))) bad('needs_command');
    else if (s.kind === 'measure' && !String(s.command || '').includes('?')) bad('not_query');
    else if (s.kind === 'write' && String(s.command || '').includes('?')) bad('is_query');
    if (s.kind === 'compute' && !s.expr) bad('needs_expr');
    if (s.kind === 'wait' && !(Number(s.ms) >= 0)) bad('needs_ms');
    if (s.low !== undefined && s.low !== null && s.low !== '' && s.high !== undefined && s.high !== null && s.high !== '' && Number(s.low) > Number(s.high)) bad('limits');
  });
  return out;
}

export async function runSequence(seq, { transports = {}, wait = async () => {}, now = () => new Date().toISOString(), onStep = null } = {}) {
  const values = {}, steps = [], onFail = seq.onFail === 'stop' ? 'stop' : 'continue';
  let stopped = false;
  const startedAt = now();
  for (let i = 0; i < seq.steps.length; i++) {
    const s = seq.steps[i], r = { index: i + 1, id: s.id || '', name: s.name || s.id || s.command || s.expr || s.kind, kind: s.kind, instrument: s.instrument || '', command: s.command || s.expr || (s.kind === 'wait' ? String(s.ms) : ''), low: s.low ?? null, high: s.high ?? null, unit: s.unit || '', value: null, answer: null, pass: null, error: null, detail: '', skipped: false };
    if (stopped) { r.skipped = true; steps.push(r); continue; }
    try {
      if (s.kind === 'write' || s.kind === 'measure') {
        const t = transports[s.instrument];
        if (!t) throw code('no_instrument');
        const a = await t.query(s.command);
        if (s.kind === 'measure') { if (a === null || a === undefined) throw code('no_answer'); r.answer = typeof a === 'string' ? a.slice(0, 200) : msg('ccbench.sequence.block_of', { n: a.length }); r.value = typeof a === 'string' ? firstNumber(a) : NaN; if (!Number.isFinite(r.value)) throw code('no_number'); r.pass = judge(r.value, s.low, s.high); }
      } else if (s.kind === 'compute') { const v = evalExpr(s.expr, values); if (typeof v !== 'number') throw code('not_one_number'); r.value = v; r.pass = judge(v, s.low, s.high); } else if (s.kind === 'wait') await wait(Number(s.ms) || 0);
      else throw code('kind');
      if (s.id && r.value !== null) values[s.id] = r.value;
    } catch (e) { r.error = (e && e.code) || (s.kind === 'compute' ? 'expr' : 'failed'); r.detail = e && e.code ? '' : String((e && e.message) || e); r.pass = false; }
    steps.push(r);
    if (onStep) onStep(r);
    if (r.pass === false && onFail === 'stop') stopped = true;
  }
  const failed = steps.filter((x) => x.pass === false).length, passed = steps.filter((x) => x.pass === true).length;
  return { name: seq.name || '', unitUnderTest: seq.unitUnderTest || '', startedAt, finishedAt: now(), steps, passed, failed, skipped: steps.filter((x) => x.skipped).length, pass: failed === 0 && !stopped };
}

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const show = (v) => (v === null || v === undefined || v === '' ? '' : typeof v === 'number' ? String(Number(v.toPrecision(7))) : String(v));
const errText = (r, W) => ((W.errors && W.errors[r.error]) || r.error) + (r.detail ? ' (' + r.detail + ')' : '');
const verdict = (r, W) => (r.skipped ? W.skipped : r.pass === true ? W.pass : r.pass === false ? W.fail : '');
/** words: { title, sequence, unit, started, finished, result, pass, fail, skipped, step, name, instrument, command, value, low, high, unitCol, verdict, note, error, summary, errors: { code: text } } */
export function reportHtml(res, W) {
  const rows = res.steps.map((r) => `<tr class="${r.pass === false ? 'f' : r.pass === true ? 'p' : ''}"><td>${r.index}</td><td>${esc(r.name)}</td><td>${esc(r.instrument)}</td><td class="m">${esc(r.command)}</td><td class="n">${esc(show(r.value))}</td><td class="n">${esc(show(r.low))}</td><td class="n">${esc(show(r.high))}</td><td>${esc(r.unit)}</td><td class="v">${esc(verdict(r, W))}${r.error ? ' <small>' + esc(errText(r, W)) + '</small>' : ''}</td></tr>`).join('\n');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${esc(W.title)}: ${esc(res.name)}</title>
<style>
body{font:11pt/1.35 system-ui,Segoe UI,Helvetica,Arial,sans-serif;color:#111;margin:18mm 14mm}
h1{font-size:16pt;margin:0 0 4mm}
dl{display:grid;grid-template-columns:max-content 1fr;gap:1mm 6mm;margin:0 0 5mm}
dt{font-weight:600}dd{margin:0}
table{border-collapse:collapse;width:100%;font-size:9.5pt}
th,td{border:1px solid #777;padding:1mm 1.5mm;text-align:left;vertical-align:top}
td.n{text-align:right;font-variant-numeric:tabular-nums}td.m{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:8.5pt}
tr.f td.v{font-weight:700;color:#b91c1c}tr.p td.v{color:#15803d}
.big{font-size:14pt;font-weight:700}.big.f{color:#b91c1c}.big.p{color:#15803d}
p.note{font-size:8.5pt;color:#444;margin-top:5mm}
@media print{body{margin:0}tr{break-inside:avoid}thead{display:table-header-group}}
</style></head><body>
<h1>${esc(W.title)}</h1>
<dl><dt>${esc(W.sequence)}</dt><dd>${esc(res.name)}</dd><dt>${esc(W.unit)}</dt><dd>${esc(res.unitUnderTest)}</dd><dt>${esc(W.started)}</dt><dd>${esc(res.startedAt)}</dd><dt>${esc(W.finished)}</dt><dd>${esc(res.finishedAt)}</dd>
<dt>${esc(W.result)}</dt><dd class="big ${res.pass ? 'p' : 'f'}">${esc(res.pass ? W.pass : W.fail)}</dd><dt>${esc(W.summary)}</dt><dd>${res.passed} ${esc(W.pass)}, ${res.failed} ${esc(W.fail)}, ${res.skipped} ${esc(W.skipped)}</dd></dl>
<table><thead><tr><th>${esc(W.step)}</th><th>${esc(W.name)}</th><th>${esc(W.instrument)}</th><th>${esc(W.command)}</th><th>${esc(W.value)}</th><th>${esc(W.low)}</th><th>${esc(W.high)}</th><th>${esc(W.unitCol)}</th><th>${esc(W.verdict)}</th></tr></thead>
<tbody>
${rows}
</tbody></table>
<p class="note">${esc(W.note)}</p>
</body></html>
`;
}
const cell = (v) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s) && !/^[+-]?(\d+([.,]\d+)?|\.\d+)([eE][+-]?\d+)?$/.test(s)) s = "'" + s; return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
export function reportCsv(res, W) {
  const L = [[W.step, W.name, W.instrument, W.command, W.value, W.low, W.high, W.unitCol, W.verdict, W.error].map(cell).join(',')];
  for (const r of res.steps) L.push([r.index, r.name, r.instrument, r.command, show(r.value), show(r.low), show(r.high), r.unit, verdict(r, W), r.error ? errText(r, W) : ''].map(cell).join(','));
  L.push([W.result, res.pass ? W.pass : W.fail].map(cell).join(','));
  return L.join('\n') + '\n';
}

/** For the simulated bench (10 Ω load): 5 V with a 1 A limit gives 5 V, 0.5 A, 2.5 W; the scope's source reads 1 kHz. */
export const SAMPLE_SEQUENCE = { name: 'Supply and load check', unitUnderTest: 'Simulated 10 ohm load', onFail: 'continue', steps: [
  { kind: 'write', instrument: 'psu', name: 'Set 5 V', command: 'VOLT 5' }, // i18n-ignore: the stored English; the names are read through sampleSequence()
  { kind: 'write', instrument: 'psu', name: 'Limit 1 A', command: 'CURR 1' }, // i18n-ignore: the stored English; the names are read through sampleSequence()
  { kind: 'write', instrument: 'psu', name: 'Output on', command: 'OUTP ON' }, // i18n-ignore: the stored English; the names are read through sampleSequence()
  { kind: 'wait', name: 'Settle', ms: 100 }, // i18n-ignore: the stored English; the names are read through sampleSequence()
  { kind: 'measure', instrument: 'dmm', id: 'V1', name: 'Load voltage', command: 'MEAS:VOLT:DC?', low: 4.9, high: 5.1, unit: 'V' }, // i18n-ignore: the stored English; the names are read through sampleSequence()
  { kind: 'measure', instrument: 'dmm', id: 'I1', name: 'Load current', command: 'MEAS:CURR:DC?', low: 0.45, high: 0.55, unit: 'A' }, // i18n-ignore: the stored English; the names are read through sampleSequence()
  { kind: 'compute', id: 'P1', name: 'Load power', expr: 'V1 * I1', low: 2.3, high: 2.7, unit: 'W' }, // i18n-ignore: the stored English; the names are read through sampleSequence()
  { kind: 'measure', instrument: 'scope', id: 'F1', name: 'Signal frequency', command: 'MEAS:FREQ?', low: 990, high: 1010, unit: 'Hz' }, // i18n-ignore: the stored English; the names are read through sampleSequence()
  { kind: 'measure', instrument: 'scope', id: 'VPP', name: 'Signal peak to peak', command: 'MEAS:VPP?', low: 1.9, high: 2.1, unit: 'V' }, // i18n-ignore: the stored English; the names are read through sampleSequence()
  { kind: 'write', instrument: 'psu', name: 'Output off', command: 'OUTP OFF' }, // i18n-ignore: the stored English; the names are read through sampleSequence()
] };
/** The example sequence with its names (and the unit under test) in the page's language; the ids, commands and numbers are as in SAMPLE_SEQUENCE. */
const SAMPLE_STEP_KEYS = ['volt', 'limit', 'on', 'settle', 'v1', 'i1', 'p1', 'f1', 'vpp', 'off'];
export function sampleSequence() {
  const s = JSON.parse(JSON.stringify(SAMPLE_SEQUENCE));
  s.name = msg('ccbench.sample.name'); s.unitUnderTest = msg('ccbench.sample.unit');
  s.steps.forEach((st, i) => { st.name = msg('ccbench.sample.step.' + SAMPLE_STEP_KEYS[i]); });
  return s;
}
