/* SPDX-License-Identifier: Apache-2.0 */
/** report.js — the safety file's tables as CSV and one report page as Markdown (0.12 EC.22). DOM-free. Formula-looking cells get a leading quote. */
import { msg } from './messages.js';
const cell = (v) => { let s = v === null || v === undefined ? '' : String(v); if (/^[=+\-@\t\r]/.test(s) && !/^-?\d/.test(s)) s = "'" + s; return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
export const csv = (rows) => rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
const n = (v, sig = 6) => (v === null || v === undefined || !Number.isFinite(v) ? '' : Number(v.toPrecision(sig)));
const FIT = 1e-9;

export const fmeaCsv = (r) => csv([[msg('safety.csv.id'), msg('safety.csv.item'), msg('safety.csv.failure-mode'), msg('safety.csv.effect'), msg('safety.csv.cause'), msg('safety.csv.control'), 'S', 'O', 'D', 'RPN', msg('safety.csv.rank'), msg('safety.csv.flags'), msg('safety.csv.action')], ...r.rows.map((x) => [x.id, x.item, x.mode, x.effect, x.cause, x.control, x.S, x.O, x.D, x.rpn, x.rank ?? '', (x.flags || []).join(' '), x.action])]);
export function cutSetsCsv(T, res) {
  const rows = [[msg('safety.csv.fault-tree'), T.id, T.name], [msg('safety.csv.top-event-probability-exact'), n(res.top, 10)], [msg('safety.csv.sum-of-cut-sets-rare-event'), n(res.rareEvent, 10)], [msg('safety.csv.min-cut-upper-bound'), n(res.minCutUpperBound, 10)], [], [msg('safety.csv.minimal-cut-set'), msg('safety.csv.order'), msg('safety.csv.probability')]];
  res.cutSets.forEach((s, i) => rows.push([s.join(' '), s.length, n(res.cutSetProbabilities[i], 10)]));
  rows.push([], [msg('safety.csv.event'), msg('safety.csv.probability'), msg('safety.csv.birnbaum'), msg('safety.csv.criticality'), msg('safety.csv.fussell-vesely-cut-sets'), msg('safety.csv.risk-achievement-worth'), msg('safety.csv.risk-reduction-worth')]);
  for (const [id, v] of Object.entries(res.importance)) rows.push([id, n(v.p, 10), n(v.birnbaum, 10), n(v.criticality, 10), n((res.fvCutSets || {})[id], 10), n(v.raw, 10), v.rrw === null ? 'infinite' : n(v.rrw, 10)]);
  return csv(rows);
}
export function fmedaCsv(r, D) {
  const u = { fit: 1e-9, 'per-hour': 1, 'per-1e6h': 1e-6 }[r.unit] || 1e-9, f = (v) => (v === null || v === undefined ? '' : n(v / u, 8));
  const rows = [[msg('safety.csv.id'), msg('safety.csv.part'), msg('safety.csv.failure-rate-unit', { unit: r.unit }), msg('safety.csv.failure-mode'), msg('safety.csv.share'), msg('safety.csv.safety-related'), msg('safety.csv.can-violate-the-goal'), msg('safety.csv.coverage-violation'), msg('safety.csv.multi-point'), msg('safety.csv.coverage-latent'), msg('safety.csv.single-point-or-residual'), msg('safety.csv.latent-multi-point'), msg('safety.csv.detected-multi-point'), msg('safety.csv.class')],
    ...r.rows.map((x) => [x.id, x.part, f(x.lambda), x.mode, x.share, x.safety === false ? 'no' : 'yes', x.violates ? 'yes' : 'no', x.dcResidual, x.multipoint ? 'yes' : 'no', x.dcLatent, f(x.spfRf), f(x.latent), f(x.detected), x.kind])];
  rows.push([], [msg('safety.csv.metric'), msg('safety.csv.value'), msg('safety.csv.your-target'), msg('safety.csv.standard-and-clause'), msg('safety.csv.read-in'), msg('safety.csv.checked-against-the-standard')]);
  const R = r.refs, T = (D && D.targets) || {}, line = (name, v, tg, k) => rows.push([name, v, tg ?? '', R[k].standard + ' ' + R[k].clause, R[k].read, R[k].checked ? 'yes' : 'no']);
  line(msg('safety.csv.single-point-fault-metric'), r.iso.spfm === null ? '' : n(r.iso.spfm * 100, 8), T.spfm, 'spfm'); line(msg('safety.csv.latent-fault-metric'), r.iso.lfm === null ? '' : n(r.iso.lfm * 100, 8), T.lfm, 'lfm');
  line(msg('safety.csv.pmhf-estimate-fit'), r.iso.pmhf === null ? '' : n(r.iso.pmhf / FIT, 8), T.pmhf, 'pmhf'); line(msg('safety.csv.safe-failure-fraction'), r.iec.sff === null ? '' : n(r.iec.sff * 100, 8), T.sff, 'sff');
  line(msg('safety.csv.pfdavg-one-channel'), n(r.iec.pfdAvg, 8), T.pfd, 'pfd'); line(msg('safety.csv.pfh-one-channel-per-hour'), n(r.iec.pfh, 8), '', 'pfh');
  return csv(rows);
}
export const partsCsv = (r) => csv([[msg('safety.csv.reference'), msg('safety.csv.part'), msg('safety.csv.quantity'), msg('safety.csv.rate'), msg('safety.csv.unit'), msg('safety.csv.duty'), msg('safety.csv.group'), msg('safety.csv.failure-rate-fit'), msg('safety.csv.share')], ...r.rows.map((x) => [x.ref, x.part, x.qty, x.rate, x.unit, x.duty, x.group, x.lambda === null ? '' : n(x.lambda / FIT, 8), x.share === null ? '' : n(x.share, 6)]),
  [], [msg('safety.csv.total-fit'), n(r.fit, 10)], [msg('safety.csv.total-per-hour'), n(r.lambda, 10)], [msg('safety.csv.mtbf-hours'), n(r.mtbf, 10)], [msg('safety.csv.mission-hours'), r.mission ?? ''], [msg('safety.csv.reliability-over-the-mission'), n(r.reliability, 10)], [msg('safety.csv.parts-with-a-rate'), msg('safety.csv.of', { a: r.rated, b: r.parts })], [msg('safety.csv.left-out-no-rate'), r.missing.join(' ')]]);
export function taraCsv(r, S) {
  const L = (a, i) => (i === null || i === undefined ? '' : a[i]);
  return csv([[msg('safety.csv.threat-scenario'), msg('safety.csv.description'), msg('safety.csv.damage-scenario'), msg('safety.csv.impact'), msg('safety.csv.impact-category'), msg('safety.csv.attack-paths'), msg('safety.csv.feasibility'), msg('safety.csv.risk-value'), msg('safety.csv.treatment'), msg('safety.csv.cybersecurity-goal'), msg('safety.csv.cybersecurity-claim')],
    ...r.threats.map((x) => [x.id, x.text, x.damage, L(S.impact, x.impact), x.impactCategory || '', x.paths.map((p) => p.id).join(' '), L(S.feasibility, x.feasibility), x.risk ?? '', x.treatment, x.goal, x.claim]),
    [], [msg('safety.csv.risk-matrix-the-project-s-own'), ...S.feasibility], ...S.impact.map((name, i) => [name, ...S.matrix[i]])]);
}
export const historyCsv = (p) => csv([[msg('safety.csv.entry'), msg('safety.csv.time-utc'), msg('safety.csv.who'), msg('safety.csv.what'), msg('safety.csv.detail'), msg('safety.csv.previous-hash'), msg('safety.csv.hash')], ...p.history.map((e) => [e.n, e.at, e.who, e.what, e.detail, e.prev, e.hash]),
  [], [msg('safety.csv.baseline'), msg('safety.csv.name'), msg('safety.csv.time-utc'), msg('safety.csv.who'), msg('safety.csv.history-entry'), msg('safety.csv.digest')], ...p.baselines.map((b) => [b.id, b.name, b.at, b.who, b.n, b.digest])]);

/** One page that says where the safety file stands. `res` = the panel's results(); `t` words the fixed lines. */
export function reportMd(p, res, t = (k) => k) {
  const pc = (v) => (v === null || v === undefined ? msg('safety.rep.na') : (v * 100).toFixed(2) + ' %'), o = [];
  o.push('# ' + (p.name || msg('safety.rep.title')), '', t('safety.aid'), '');
  o.push('## ' + msg('safety.rep.h.requirements'), '', msg('safety.rep.cover', { n: res.vee.requirements, design: pc(res.vee.stages.design.share), implementation: pc(res.vee.stages.implementation.share), test: pc(res.vee.stages.test.share), result: pc(res.vee.stages.result.share), passed: pc(res.vee.stages.passed.share), complete: pc(res.vee.complete.share) }), '');
  if (res.vee.gaps.length) { o.push(msg('safety.rep.gaps'), ''); for (const g of res.vee.gaps.slice(0, 200)) o.push('- ' + g.text); o.push(''); }
  o.push('## ' + msg('safety.rep.h.fmea'), '', msg('safety.rep.rows', { n: res.fmea.rows.length }), '', msg('safety.rep.fmeahead'), '|---|---|---|---|---|---|---|---|', ...res.fmea.ranked.slice(0, 50).map((x) => `| ${x.rank} | ${x.id} | ${x.item} | ${x.mode} | ${x.S} | ${x.O} | ${x.D} | ${x.rpn} |`), '');
  o.push('## ' + msg('safety.rep.h.trees'), '');
  for (const T of res.trees) { o.push('### ' + T.id + (T.name ? ' ' + T.name : ''), ''); if (T.res && T.res.ok) { o.push(msg('safety.rep.top', { top: n(T.res.top, 8), rare: n(T.res.rareEvent, 8), count: T.res.cutSets.length }), '', ...T.res.cutSets.slice(0, 100).map((s, i) => `- ${s.join(' · ')} (${n(T.res.cutSetProbabilities[i], 6)})`), ''); } else o.push(msg('safety.rep.notsolved', { reasons: [...T.logic.problems, ...((T.res && T.res.problems) || []).map((x) => x.text)].join(' ') }), ''); }
  const f = res.fmeda;
  o.push('## ' + msg('safety.rep.h.hardware'), '', msg('safety.rep.hw', { spfm: pc(f.iso.spfm), spfmref: `${f.refs.spfm.standard} ${f.refs.spfm.clause}`, lfm: pc(f.iso.lfm), lfmref: `${f.refs.lfm.standard} ${f.refs.lfm.clause}`, pmhf: f.iso.pmhf === null ? msg('safety.rep.na') : n(f.iso.pmhf / FIT, 6) + ' FIT', sff: pc(f.iec.sff), sffref: `${f.refs.sff.standard} ${f.refs.sff.clause}`, pfd: f.iec.pfdAvg === null ? msg('safety.rep.na') : n(f.iec.pfdAvg, 6) }), '', msg('safety.rep.formulas'), '');
  o.push('## ' + msg('safety.rep.h.rates'), '', msg('safety.rep.rates' + (res.parts.mtbf ? '.mtbf' : '') + (res.parts.missing.length ? '.missing' : ''), { fit: n(res.parts.fit, 8), rated: res.parts.rated, parts: res.parts.parts, mtbf: res.parts.mtbf ? n(res.parts.mtbf, 6) : '', list: res.parts.missing.join(', ') }), '');
  o.push('## ' + msg('safety.rep.h.threats'), '', msg('safety.rep.threathead'), '|---|---|---|', ...res.tara.threats.map((x) => `| ${x.id} | ${x.risk ?? ''} | ${x.treatment} |`), '', msg('safety.rep.threatscales'), '');
  extraMd(p, res, o);
  o.push('## ' + msg('safety.rep.h.history'), '', res.history.ok ? msg('safety.rep.chain.ok', { n: p.history.length, head: res.history.head }) : msg('safety.rep.chain.broken', { n: p.history.length, entry: res.history.firstBad }), '', ...p.baselines.map((b) => msg('safety.rep.baseline', { id: b.id, name: b.name, at: b.at, who: b.who || msg('safety.rep.noname'), digest: b.digest })), '');
  return o.join('\n');
}

/** Round 2 sections (0.12 EC.22.2): packs, reviews, zones and conduits, the handbook parts count. Pushed only when the file holds something. */
function extraMd(p, res, o) {
  if (res.packs && res.packs.length) {
    o.push('## ' + msg('safety.rep.h.packs'), '', msg('safety.rep.packnote'), '');
    for (const s of res.packs) o.push(msg(s.doneNoEvidence.length ? 'safety.rep.pack.flag' : 'safety.rep.pack', { name: s.pack.name, done: s.done, na: s.na, open: s.open, total: s.total, ids: s.doneNoEvidence.map((i) => i.id).join(', ') }));
    o.push('');
  }
  if (p.reviews && p.reviews.length) {
    o.push('## ' + msg('safety.rep.h.reviews'), '', msg('safety.rep.reviewhead'), '|---|---|---|---|');
    for (const r of p.reviews) { const st = (res.reviews || []).find((x) => x.id === r.id); o.push(`| ${r.id} ${r.name} | ${r.scope} (${r.digest.slice(0, 12)}) | ${st ? (st.current ? msg('safety.rep.revcurrent', { state: st.state }) : st.stale ? msg('safety.rep.revstale', { state: st.state }) : st.state) : ''} | ${r.decisions.map((d) => d.who + ' ' + d.state).join('; ')} |`); }
    o.push('', msg('safety.rep.revnote'), '');
  }
  if (res.zones && (p.zones.zones.length || p.zones.conduits.length)) {
    o.push('## ' + msg('safety.rep.h.zones'), '', msg('safety.rep.zones', { zones: p.zones.zones.length, conduits: p.zones.conduits.length, assets: p.zones.assets.length, gaps: res.zones.gapCount, weak: res.zones.weakCount }), '');
    for (const q of res.zones.problems.filter((x) => x.severity !== 'info').slice(0, 100)) o.push('- ' + q.text);
    o.push('');
  }
  if (res.mil217 && p.mil217.rows.length) {
    o.push('## ' + msg('safety.rep.h.mil217'), '', msg(res.mil217.mtbf ? 'safety.rep.mil.mtbf' : 'safety.rep.mil', { env: p.mil217.env, total: n(res.mil217.total, 6), fit: n(res.mil217.fit, 6), mtbf: res.mil217.mtbf ? n(res.mil217.mtbf, 6) : '' }), '');
  }
}

/** The handbook parts count (0.12 EC.22.2) as CSV. */
export const mil217Csv = (r) => csv([[msg('safety.csv.reference'), msg('safety.csv.part-class-or-your-own-rate'), msg('safety.csv.quantity'), msg('safety.csv.quality'), msg('safety.csv.generic-rate-per-million-hours'), msg('safety.csv.quality-factor'), msg('safety.csv.rate-used-per-million-hours'), msg('safety.csv.source'), msg('safety.csv.share')],
  ...r.rows.map((x) => [x.ref, x.cls || '', x.qty, x.quality || '', x.lambdaG ?? '', x.piQ ?? '', x.lambda === null ? '' : n(x.lambda, 8), x.source === 'yours' ? msg('safety.csv.own-rate') : x.source === 'handbook' ? msg('safety.csv.handbook-source') : '', x.share === null ? '' : n(x.share, 6)]),
  [], [msg('safety.csv.environment'), r.env], [msg('safety.csv.total-failures-per-million-hours'), n(r.total, 10)], [msg('safety.csv.total-fit'), n(r.fit, 10)], [msg('safety.csv.mtbf-hours'), n(r.mtbf, 10)], [msg('safety.csv.source'), msg('safety.csv.mil-hdbk-217f-2-december-1991-appendix-a-public-domain-rows-for-resistors-and-capacitors-not-compared-with-notice-2')]]);
