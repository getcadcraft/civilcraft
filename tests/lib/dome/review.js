/* SPDX-License-Identifier: Apache-2.0 */
/**
 * review.js: the review file for an engineer (0.12.1 DOME.6, lane regs2). Host-free; every string is a text key `dome.review.*` (and the report's own keys).
 *
 * The file is the maker's own description of what the add-on calculates, NOT a review: it says so at its top. Two parts:
 *   reviewNotes(t)            the method notes for every calculation the add-on prints (method, formula or element with its published source, assumptions, units, what it
 *                             leaves out, the test that proves it, the benchmark numbers) and an empty sign-off table: the same text as docs/dome/ENGINEER-REVIEW.md,
 *                             which tools/dome/make-review.mjs writes from these keys.
 *   reviewFile(result, t, system)   a review for ONE dome: this dome's inputs, the governed figures and where each came from, the spec lines in force (with the
 *                             person's own clause text for a spec of their own), the checks raised and the whole report as CSV, then the method notes.
 */
import { citation } from './spec.js';
import { shown, toShown, fieldUnit } from './units.js';
import { reportCsv } from './report.js';
import { msg } from './words.js';

/** The calculations, in the order the notes are printed. `tests`: [file, section name as bin/test-dome*.mjs writes it | null]. A test holds every name here to a real section. */
export const REVIEW_SECTIONS = [
  // i18n-ignore: the name of a test section, as written in the test file
  { id: 'quantities', tests: [['bin/test-dome.mjs', 'Surface, volume and concrete (closed forms)'], ['bin/test-dome.mjs', 'Layers, stem wall, ring beam'], ['bin/test-dome.mjs', 'Openings'], ['bin/test-dome.mjs', 'free shapes (DOME.7): the surfaces against independent quadrature and closed forms']] },
  // i18n-ignore: the name of a test section, as written in the test file
  { id: 'membrane', tests: [['bin/test-dome.mjs', 'Membrane forces (textbook formulas)'], ['bin/test-dome.mjs', 'Wind and earthquake (statics of a cos θ load)'], ['bin/test-dome.mjs', 'Membrane theory of the sphere past 90 degrees'], ['bin/test-dome.mjs', 'The ring-shaped dome (torus)']] },
  // i18n-ignore: the name of a test section, as written in the test file
  { id: 'bending', tests: [['bin/test-dome.mjs', 'Shell solver (closed forms that do not depend on it)'], ['bin/test-dome.mjs', 'Bending in the dome']] },
  // i18n-ignore: the name of a test section, as written in the test file
  { id: 'harmonic', tests: [['bin/test-dome.mjs', 'Bending under wind, earthquake and uneven snow (first harmonic; lane forces, DOME.7)']] },
  { id: 'shell', tests: [['bin/test-dome-shell.mjs', null], ['bin/test-dome-fe3.mjs', null], ['bin/test-dome.mjs', 'DOME.11 fe3: the general shell analysis (lib/dome/fe3/; its proofs live in bin/test-dome-fe3.mjs, which runs alone too)']] },
  // i18n-ignore: the name of a test section, as written in the test file
  { id: 'buckling', tests: [['bin/test-dome-shell.mjs', null], ['bin/test-dome.mjs', 'Buckling, opening forces, frames, bars'], ['bin/test-dome.mjs', 'DOME.11 forces-axi: a buckling figure for the ring']] },
  // i18n-ignore: the name of a test section, as written in the test file
  { id: 'cracking', tests: [['bin/test-dome-shell.mjs', null], ['bin/test-dome.mjs', 'Creep and cracked stiffness (lane forces, DOME.7)']] },
  // i18n-ignore: the name of a test section, as written in the test file
  { id: 'temperature', tests: [['bin/test-dome.mjs', 'DOME.11 forces-axi: temperature and shrinkage as initial strains (closed forms)'], ['bin/test-dome-fe3.mjs', null]] },
  // i18n-ignore: the name of a test section, as written in the test file
  { id: 'openings', tests: [['bin/test-dome.mjs', 'openings (DOME.7): the bending round an opening against the hand formulas'], ['bin/test-dome.mjs', 'openings (DOME.7): what an opening removes, on a stem wall (a cylinder) and on the dome']] },
  // i18n-ignore: the name of a test section, as written in the test file
  { id: 'bars', tests: [['bin/test-dome.mjs', 'Bars as elements, the schedule, laps, the ring beam cage, dowels (lane bars-spray, DOME.7)'], ['bin/test-dome.mjs', 'rebar (DOME.11): bend allowances and hooks against the hand formulas'], ['bin/test-dome.mjs', 'rebar (DOME.11): laps lie side by side'], ['bin/test-dome.mjs', 'rebar (DOME.11): an oval, against independent quadrature'], ['bin/test-dome-rebar.mjs', null]] },
  // i18n-ignore: the name of a test section, as written in the test file
  { id: 'ramps', tests: [['bin/test-dome.mjs', 'Floors inside the dome'], ['bin/test-dome.mjs', 'DOME.11 finish: "Floors every" (floorsEvery in floors.js), the coarse bar layout while typing, the panel never prints null'], ['bin/test-dome-ramps.mjs', null]] },
  { id: 'checks', tests: [['bin/test-dome-pitfalls.mjs', null]] },
];
export const REVIEW_FIELDS = ['method', 'source', 'assumptions', 'units', 'leaves', 'tests', 'bench'];

const md = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
const testsText = (sec) => sec.tests.map(([file, name]) => (name ? msg('dome.lib.review.section', { file, name }) : msg('dome.lib.review.whole', { file }))).join('; ');

/** The method notes of every calculation, then the empty sign-off table, as Markdown lines. */
export function reviewNotes(t, level = '##') {
  const out = [];
  for (const sec of REVIEW_SECTIONS) {
    out.push(level + ' ' + t('dome.review.sec.' + sec.id + '.title'), '');
    for (const f of REVIEW_FIELDS) {
      out.push('**' + t('dome.review.h.' + f) + '.** ' + (f === 'tests' ? testsText(sec) : t('dome.review.sec.' + sec.id + '.' + f)), '');
    }
  }
  out.push(level + ' ' + t('dome.review.h.signoff'), '');
  out.push('| ' + [t('dome.review.signoff.item'), t('dome.review.signoff.by'), t('dome.review.signoff.date'), t('dome.review.signoff.finding')].join(' | ') + ' |');
  out.push('|---|---|---|---|');
  for (const sec of REVIEW_SECTIONS) out.push('| ' + md(t('dome.review.sec.' + sec.id + '.title')) + ' | | | |');
  out.push('');
  return out;
}

/** The text of docs/dome/ENGINEER-REVIEW.md (written by tools/dome/make-review.mjs; a test holds the file equal to this). */
export function reviewDoc(t) {
  return ['# ' + t('dome.review.title'), '', '> ' + t('dome.review.notreview'), '', t('dome.review.how'), '', ...reviewNotes(t)].join('\n').replace(/\n{3,}/g, '\n\n').trimEnd() + '\n';
}

const n4 = (v) => (Number.isFinite(v) ? String(Number(Number(v).toFixed(4))) : '');
/**
 * A review for one dome → Markdown text. `result` is what design() returned (the panel's current result), `t` the words, `system` metric | imperial.
 * The figures are the report's own: reportCsv(result) is included whole, so nothing the add-on printed is left out.
 */
export function reviewFile(result, t = (k) => k, system = result.design.units, made = new Date().toISOString().slice(0, 10)) {
  const d = result.design, s = result.spec, out = [];
  out.push('# ' + t('dome.review.title') + ': ' + d.name, '', '> ' + t('dome.review.notreview'), '', t('dome.review.how'), '');
  out.push('## ' + t('dome.review.h.case'), '', t('dome.review.f.made') + ': ' + made, '');
  out.push('### ' + t('dome.review.h.inputs'), '', '| ' + [t('dome.review.f.figure'), t('dome.review.f.value')].join(' | ') + ' |', '|---|---|');
  out.push('| ' + md(t('dome.f.shape')) + ' | ' + md(t('dome.opt.shape.' + d.shape)) + ' |');
  const keys = ['diameter', 'height', 'stem', 'thicken', 'foam', 'membrane', 'footingWidth', 'footingDepth', 'slab', 'density', 'finishLoad', 'snow', 'wind', 'seismic', 'modulus', 'poisson', 'knockdown', 'steelStress'];
  for (const k of keys) if (d[k] !== undefined && d[k] !== null) out.push('| ' + md(t('dome.f.' + k)) + ' | ' + n4(toShown(k, d[k], system)) + ' ' + md(fieldUnit(k, system, t('dome.unit.' + k))) + ' |');
  out.push('');
  out.push('### ' + t('dome.review.h.figures'), '');
  out.push('| ' + [t('dome.review.f.figure'), t('dome.review.f.value'), t('dome.review.f.from'), t('dome.review.f.source'), t('dome.review.f.read')].join(' | ') + ' |', '|---|---|---|---|---|');
  for (const [k, b] of Object.entries(result.basis || {})) {
    const src = b.from === 'spec' && b.source ? citation(s, b.source) : '';
    out.push('| ' + md(t('dome.f.' + k)) + ' | ' + n4(toShown(k, b.value, system)) + ' ' + md(fieldUnit(k, system, t('dome.unit.' + k))) + ' | ' + md(t('dome.from.' + b.from)) + ' | ' + md(src) + ' | ' + (b.from === 'spec' && b.source ? md(t('dome.read.' + b.source.read)) : '') + ' |');
  }
  out.push('');
  out.push('### ' + t('dome.review.h.spec'), '');
  if (!s) out.push(t('dome.review.nospec'), '');
  else {
    out.push('**' + md(s.name) + '**' + (s.origin === 'yours' ? ': ' + t('dome.review.yours') : ''), '');
    out.push('| ' + [t('dome.review.f.rule'), t('dome.review.f.value'), t('dome.review.f.clause'), t('dome.review.f.read')].join(' | ') + ' |', '|---|---|---|---|');
    for (const v of [...Object.values(s.values), ...Object.values(s.more || {})]) {
      if (v.read === 'none') continue;
      out.push('| ' + md(t('dome.rule.' + v.rule)) + ' | ' + md(v.label) + (v.note && s.origin === 'yours' ? ' (' + md(v.note) + ')' : '') + ' | ' + md(citation(s, v)) + ' | ' + md(t('dome.read.' + v.read)) + ' |');
    }
    for (const v of Object.values(s.patterns || {})) if (v.read !== 'none' && v.value) out.push('| ' + md(t('dome.rule.' + v.rule)) + ' | ' + md(v.value) + ' | ' + md(citation(s, v)) + ' | ' + md(t('dome.read.' + v.read)) + ' |');
    out.push('');
  }
  out.push('### ' + t('dome.review.h.checks'), '');
  if (!result.checks || !result.checks.length) out.push(s ? t('dome.check.none') : t('dome.spec.nonecheck'), '');
  else {
    out.push('| ' + [t('dome.review.f.sev'), t('dome.review.f.text'), t('dome.review.f.source'), t('dome.review.f.read')].join(' | ') + ' |', '|---|---|---|---|');
    for (const r of result.checks) {
      const text = r.key === 'dome.issue.read' ? t('dome.rule.' + r.vars.rule) + ': ' + r.vars.text : t(r.key, { ...r.vars, what: r.vars.what ? t('dome.f.' + r.vars.what) : '' });
      out.push('| ' + md(t('dome.sev.' + r.severity)) + ' | ' + md(text) + ' | ' + md(r.cite || '') + ' | ' + (r.read ? md(t('dome.read.' + r.read)) : '') + ' |');
    }
    out.push('');
  }
  out.push('### ' + t('dome.review.h.report'), '', '```csv', reportCsv(result, t, system).trimEnd(), '```', '');
  out.push('# ' + t('dome.review.h.method'), '', ...reviewNotes(t, '##'));
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd() + '\n';
}
export { shown };
