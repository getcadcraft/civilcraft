#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-curve-return-profile.mjs — the profile of a curve return in Properties: Add a point always gives a profile that fits, a typed
 * curve length stays as typed, points that do not fit can be put right, and the profile view can read the curve under the pointer. The panel's own
 * code runs with a small stand-in for its elements; every edit here is a press of one of its buttons or a value typed into one of its boxes.
 *   node bin/test-civilcraft-curve-return-profile.mjs [--build dev]
 */
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const APP = path.join(REPO, 'public_html/assets/apps/civilcraft', arg('--build') || 'dev');
const manifest = JSON.parse(fs.readFileSync(path.join(APP, 'manifest.json'), 'utf8'));
registerHooks({ resolve(spec, ctx, next) { const m = manifest.imports?.[spec]; return m ? { url: pathToFileURL(path.join(REPO, 'public_html', m)).href, shortCircuit: true } : next(spec, ctx); } });
const imp = (f) => import(pathToFileURL(path.join(APP, f)).href);
(await imp('i18n.js')).init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const { Project } = await imp('project.js');
const { cleanCurveReturn } = await imp('curve-return.js');
const { createIntersections } = await imp('intersection-ui.js');
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 500) : '')); } };
const near = (a, b, e = 1e-6) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= e;

// ------------------------------------------------------------------ a stand-in for the page's elements
const el = (tag, props = {}, ...kids) => {
  const { onclick, ...rest } = props, n = { tag, ...rest, attrs: {}, heard: {}, kids: kids.flat().filter((k) => k !== '' && k !== null && k !== undefined) };
  for (const [k, v] of Object.entries(rest)) if (k.includes('-')) n.attrs[k] = String(v);
  n.setAttribute = (k, v) => { n.attrs[k] = String(v); }; n.removeAttribute = (k) => { delete n.attrs[k]; };
  n.addEventListener = (k, f) => { (n.heard[k] ||= []).push(f); }; n.append = (...a) => n.kids.push(...a);
  n.click = () => onclick?.({ preventDefault() {}, stopPropagation() {} });
  n.type = (v) => { n.value = v; for (const f of n.heard.change || []) f({ target: n }); };
  return n;
};
const all = (nodes, test, out = []) => { for (const n of [nodes].flat()) if (n && typeof n === 'object') { if (test(n)) out.push(n); all(n.kids || [], test, out); } return out; };
const text = (n) => (typeof n === 'string' ? n : (n?.kids || []).map(text).join(''));

/** Two roads, the edge of each, and a return of 25 ft in the corner between them. gMain, gOak: their grades. */
function open(gMain, gOak) {
  const p = new Project(); p.state.units = 'ft';
  p.change('roads', (s) => {
    s.alignments.push({ id: 'a1', name: 'Main', pis: [{ x: 0, y: 0 }, { x: 1000, y: 0 }], start: 0, pvis: [{ sta: 0, z: 100 }, { sta: 1000, z: 100 + 1000 * gMain }] },
      { id: 'a2', name: 'Oak', pis: [{ x: 500, y: 0 }, { x: 500, y: -400 }], start: 0, pvis: [{ sta: 0, z: 100 + 500 * gMain }, { sta: 400, z: 100 + 500 * gMain + 400 * gOak }] });
    s.offsetAlignments = [{ id: 'oa1', name: 'Main edge', parent: 'a1', hz: [{ sta: 0, off: 12 }] }, { id: 'oa2', name: 'Oak edge', parent: 'a2', hz: [{ sta: 0, off: -12 }] }];
    s.curveReturns = [cleanCurveReturn({ id: 'rt1', name: 'Return', a: 'oa1', sa: 'R', b: 'oa2', sb: 'L', kind: 1, r: [25], near: { x: 512, y: -12 } })]; s.seq = 20;
  });
  const ui = createIntersections({ root: null, el, project: () => p, units: () => 'ft', say: () => {}, select: () => {}, command: () => {}, fit: () => {}, tol: () => 5 });
  const props = () => ui.props({ kind: 'offalign', id: 'rt1' });
  const box = (row, col) => all(all(props(), (n) => 'data-rt-vt' in n.attrs), (n) => n.tag === 'tbody')[0]?.kids[row]?.kids[col]?.kids[0];
  return { p, ui, props, box, rec: () => p.state.curveReturns[0], cr: () => p.curveReturn(p.state.curveReturns[0]), press: (k) => all(props(), (n) => k in n.attrs)[0]?.click(),
    rows: () => all(all(props(), (n) => 'data-rt-vt' in n.attrs), (n) => n.tag === 'tbody')[0]?.kids.length || 0, problem: () => all(props(), (n) => 'data-rt-problem' in n.attrs).map(text)[0] || null };
}

console.log('\nAdd a point');
for (const [g, o, what] of [[0.01, 0.02, 'one long vertical curve'], [-0.03, -0.03, 'one vertical curve in the middle'], [0.02, -0.03, 'a reverse pair'], [0, 0, 'no point yet']]) {
  const j = open(g, o), before = j.cr(), n = j.rows();
  j.press('data-rt-vt-add');
  const c = j.cr();
  ok(c.ok && j.rows() === n + 1, what + ': the profile takes one more point', [c.errors, n, j.rows()]);
  ok(c.ok && near(c.profile.gradeAt(c.start), before.profile.gradeAt(before.start), 1e-9) && near(c.profile.gradeAt(c.end), before.profile.gradeAt(before.end), 1e-9), what + ': it still leaves and meets the two lines at their own grades', c.ok && [c.profile.gradeAt(c.start), before.profile.gradeAt(before.start), c.profile.gradeAt(c.end), before.profile.gradeAt(before.end)]);
  for (let i = 0; i < 4; i++) j.press('data-rt-vt-add');
  ok(j.cr().ok && j.rows() === n + 5 && new Set(j.rec().vt.map((q) => q.sta.toFixed(4))).size === n + 5, what + ': and four more, each at a place of its own', [j.cr().errors, j.rows()]);
}

console.log('\nA typed value');
{
  const j = open(0.02, -0.03);
  j.box(0, 2).type('12'); j.box(1, 1).type('109.25'); j.box(1, 1).type('109.2'); j.box(1, 2).type('15');
  ok(j.cr().ok && j.rec().vt[0].L === 12 && j.rec().vt[1].L === 15 && j.rec().vt[1].z === 109.2, 'a curve length stays as typed when another box changes', j.rec().vt);
}

console.log('\nPoints that do not fit');
{
  const j = open(0.02, -0.03);
  j.box(0, 2).type('80');
  ok(!j.cr().ok && /80\.00/.test(j.problem() || ''), 'a curve length that does not fit is reported', j.problem());
  ok(j.rows() === 2 && j.box(0, 2)?.value === '80' && all(j.props(), (n) => 'data-rt-vt-auto' in n.attrs).length === 1, 'its points and Back to automatic are still in Properties', j.rows());
  const q = j.cr().al?.pointAt(20) || { x: 0, y: 0 };
  ok(j.ui.sceneAlignments().length === 1 && j.ui.pick(q, 1)?.id === 'rt1', 'the curve stays on the plan and can be selected');
  ok(!j.p.lineRef('rt1').ok && !j.p.lineAsFeature('rt1'), 'nothing takes elevations from it meanwhile');
  j.press('data-rt-vt-add'); ok(j.cr().ok && j.rows() === 3, 'Add a point cuts the long curve to fit', j.cr().errors);
  j.box(0, 2)?.type('10'); ok(j.cr().ok && j.problem() === null && j.rec().vt[0].L === 10, 'a shorter length puts it right', j.cr().errors);
}
{
  const j = open(0.02, -0.03);
  j.box(0, 2).type('19'); all(j.props(), (n) => n.attrs['data-rt-r'] === '0')[0].type('12');
  ok(!j.cr().ok && j.rows() === 2, 'a radius that leaves no room for its points: the points can still be reached', [j.cr().errors, j.rows()]);
  j.press('data-rt-vt-auto'); ok(j.cr().ok && !j.rec().vt, 'Back to automatic');
}

console.log('\nThe profile view');
{
  const j = open(0.02, -0.03), d = j.ui.profileData('rt1'), s = d.al.start + 10;
  let read = null; try { read = [d.o.elevationAt(s), d.o.slopeAtParent(d.o.parentStationOf(s))]; } catch (e) { read = e.message; }   // what the read-out under the pointer asks (profile-ui.js)
  ok(Array.isArray(read) && near(read[0], j.cr().z(s)) && read[1] === null, 'the elevation under the pointer; a curve return has no cross slope of its own', read);
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
