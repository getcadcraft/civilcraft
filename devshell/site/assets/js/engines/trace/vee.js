/* SPDX-License-Identifier: Apache-2.0 */
/**
 * vee.js — the V of a development, down and back (0.12 EC.22): requirement → design → implementation on the way down, test → result on the way back.
 *
 * It reads a Spec (model.js) and nothing else. The stages are item kinds and link types the model already has:
 *   requirement                                      kind 'requirement'
 *   design          —satisfies→ requirement          kind 'design' (or the older 'element')
 *   implementation  —satisfies→ design (or directly a requirement)   kind 'implementation'
 *   test            —verifies→  requirement          kind 'test'
 *   result          the newest recorded outcome of a test (spec.latest)
 * A requirement that is decomposed into children is covered through them: each stage holds when every live child holds it (the same
 * weakest-child rule as checks.js rollup), so a parent never needs links of its own.
 *
 * Coverage is counting, in the sense of the "bidirectional traceability" that process models ask for (for example Automotive SPICE's
 * traceability base practices, or ISO 26262-8 clause 6 on the management of safety requirements, neither read here; nothing in this file is
 * taken from them). It shows what is linked. It does not show that a design is right or a test is good enough (checks.js DISCLAIMER).
 */
import { problem, msg } from './model.js';

export const VEE_STAGES = ['design', 'implementation', 'test', 'result'];
const DESIGN_KINDS = new Set(['design', 'element']);
const about = (kind, id) => [{ kind, id }];

/**
 * One row per live, not rejected requirement:
 *   { id, title, status, parent, leaf, designs[], implementations[], tests[{ id, outcome, at }], has: { design, implementation, test, result },
 *     passed (every linked test's newest outcome is pass, at least one), failed (a newest outcome is fail), complete (all four stages and passed) }
 */
export function veeRows(spec) {
  const reqs = spec.requirements().filter((r) => r.status !== 'rejected');
  const ids = new Set(reqs.map((r) => r.id));
  const kidsOf = new Map();
  for (const r of reqs) {
    const parents = [r.parent, ...spec.related(r.id, 'derives', 'out').filter((p) => p.kind === 'requirement').map((p) => p.id)].filter((p) => p && ids.has(p));
    for (const p of new Set(parents)) { if (!kidsOf.has(p)) kidsOf.set(p, []); kidsOf.get(p).push(r.id); }
  }
  const own = new Map();
  for (const r of reqs) {
    const sat = spec.related(r.id, 'satisfies', 'in');
    const designs = sat.filter((i) => DESIGN_KINDS.has(i.kind));
    const impl = new Map();
    for (const i of sat) if (i.kind === 'implementation') impl.set(i.id, i);
    for (const d of designs) for (const i of spec.related(d.id, 'satisfies', 'in')) if (i.kind === 'implementation') impl.set(i.id, i);
    const tests = spec.related(r.id, 'verifies', 'in').filter((t) => t.kind === 'test').map((t) => { const l = spec.latest(t.id); return { id: t.id, title: t.title, outcome: l ? l.outcome : 'not-run', at: l ? l.at : null }; });
    const ran = tests.filter((t) => t.outcome !== 'not-run');
    own.set(r.id, { designs: designs.map((d) => d.id), implementations: [...impl.keys()], tests,
      has: { design: designs.length > 0, implementation: impl.size > 0, test: tests.length > 0, result: tests.length > 0 && ran.length === tests.length },
      passed: tests.length > 0 && tests.every((t) => t.outcome === 'pass'), failed: tests.some((t) => t.outcome === 'fail') });
  }
  // parents take every stage from their children (all of them), unless they carry links of their own for that stage
  const memo = new Map();
  const roll = (id, seen) => {
    if (memo.has(id)) return memo.get(id);
    const o = own.get(id), kids = (kidsOf.get(id) || []).filter((k) => !seen.has(k));
    if (!kids.length) { memo.set(id, o); return o; }
    seen.add(id);
    const ks = kids.map((k) => roll(k, seen));
    const has = {}; for (const s of VEE_STAGES) has[s] = o.has[s] || ks.every((k) => k.has[s]);
    const out = { ...o, has, passed: (o.tests.length ? o.passed : true) && ks.every((k) => k.passed), failed: o.failed || ks.some((k) => k.failed) };
    memo.set(id, out); return out;
  };
  return reqs.map((r) => {
    const v = roll(r.id, new Set()), leaf = !(kidsOf.get(r.id) || []).length;
    return { id: r.id, title: r.title, status: r.status, parent: r.parent, leaf, children: kidsOf.get(r.id) || [], designs: v.designs, implementations: v.implementations, tests: v.tests,
      has: v.has, passed: v.passed, failed: v.failed, complete: VEE_STAGES.every((s) => v.has[s]) && v.passed };
  });
}

/**
 * Coverage of each stage as counts and shares of the requirements, and the gaps, down the V and back up:
 *   down: a requirement with no design, a design with no implementation, a requirement with no test, a test never run, a failed or blocked test;
 *   back: a design or implementation that satisfies nothing, a test that verifies nothing, a result recorded for a test that is not there.
 * → { requirements, stages: { design: { n, share }, … , passed: { n, share } }, complete: { n, share }, gaps: [problem], rows }
 */
export function veeCoverage(spec) {
  const rows = veeRows(spec), n = rows.length, share = (k) => (n ? k / n : 0);
  const stages = {};
  for (const s of VEE_STAGES) { const k = rows.filter((r) => r.has[s]).length; stages[s] = { n: k, share: share(k) }; }
  const passed = rows.filter((r) => r.passed).length, complete = rows.filter((r) => r.complete).length;
  stages.passed = { n: passed, share: share(passed) };
  const gaps = [], live = spec.live();
  for (const r of rows) {
    if (!r.leaf) continue;
    if (!r.has.design) gaps.push(problem('vee-no-design', 'warning', msg('cctrace.vee.nodesign', { id: r.id }), about('requirement', r.id), { stage: 'design' }));
    if (!r.has.test) gaps.push(problem('vee-no-test', 'warning', msg('cctrace.vee.notest', { id: r.id }), about('requirement', r.id), { stage: 'test' }));
    for (const t of r.tests) {
      if (t.outcome === 'not-run') gaps.push(problem('vee-no-result', 'warning', msg('cctrace.vee.noresult', { test: t.id, id: r.id }), about('test', t.id), { stage: 'result' }));
      else if (t.outcome === 'fail') gaps.push(problem('vee-failed', 'error', msg('cctrace.vee.failed', { test: t.id, id: r.id }), about('test', t.id), { stage: 'result' }));
      else if (t.outcome === 'blocked') gaps.push(problem('vee-blocked', 'warning', msg('cctrace.vee.blocked', { test: t.id, id: r.id }), about('test', t.id), { stage: 'result' }));
    }
  }
  const reqOrDesign = (i) => i.kind === 'requirement' || DESIGN_KINDS.has(i.kind);
  for (const i of live) {
    if (DESIGN_KINDS.has(i.kind)) {
      const up = spec.related(i.id, 'satisfies', 'out').filter((x) => x.kind === 'requirement');
      if (!up.length) gaps.push(problem('vee-design-orphan', 'warning', msg('cctrace.vee.designorphan', { id: i.id }), about(i.kind, i.id), { stage: 'design', back: true }));
      else if (i.kind === 'design' && !spec.related(i.id, 'satisfies', 'in').some((x) => x.kind === 'implementation')) gaps.push(problem('vee-no-implementation', 'warning', msg('cctrace.vee.noimpl', { id: i.id }), about('design', i.id), { stage: 'implementation' }));
    } else if (i.kind === 'implementation') {
      if (!spec.related(i.id, 'satisfies', 'out').some(reqOrDesign)) gaps.push(problem('vee-implementation-orphan', 'warning', msg('cctrace.vee.implorphan', { id: i.id }), about('implementation', i.id), { stage: 'implementation', back: true }));
    } else if (i.kind === 'test') {
      if (!spec.related(i.id, 'verifies', 'out').some((x) => x.kind === 'requirement')) gaps.push(problem('vee-test-orphan', 'warning', msg('cctrace.vee.testorphan', { id: i.id }), about('test', i.id), { stage: 'test', back: true }));
    }
  }
  // a requirement whose only designs are older 'element' items still needs an implementation of its own to count: say which requirement
  for (const r of rows) if (r.leaf && r.has.design && !r.has.implementation && !r.designs.some((d) => spec.get(d)?.kind === 'design')) gaps.push(problem('vee-no-implementation', 'warning', msg('cctrace.vee.designnoimpl', { id: r.id }), about('requirement', r.id), { stage: 'implementation' }));
  const seenTests = new Set(live.filter((i) => i.kind === 'test').map((i) => i.id));
  for (const id of new Set(spec.results.map((x) => x.test))) if (!seenTests.has(id)) gaps.push(problem('vee-result-orphan', 'warning', msg('cctrace.vee.resultorphan', { id }), about('result', id), { stage: 'result', back: true }));
  return { requirements: n, stages, complete: { n: complete, share: share(complete) }, gaps, rows };
}

const cell = (v) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
/** The V as a CSV table, one line per requirement (formula-looking cells get a leading quote). */
export function veeCsv(spec) {
  const lines = [['requirement', 'title', 'status', 'design', 'implementation', 'test', 'result', 'complete'].map((k) => msg('cctrace.csv.' + k)).join(',')];
  for (const r of veeRows(spec)) lines.push([r.id, r.title, r.status, r.designs.join('; '), r.implementations.join('; '), r.tests.map((t) => t.id).join('; '), r.tests.map((t) => t.id + '=' + t.outcome).join('; '), r.complete ? 'yes' : 'no'].map(cell).join(','));
  return lines.join('\r\n') + '\r\n';
}
