#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-apply-1211.mjs — FX.1070 (s-2670): the Apply pattern for terrain templates and clip boundaries. DOM-free.
 *   node bin/test-civilcraft-apply-1211.mjs [--build dev]
 * A new one is a draft: the model computes NOTHING from it (the rebuild counter of the template quantities and of the graded surface stays where it was)
 * until Apply, which is ONE rebuild. A change to an applied one waits on a pending copy; the model keeps working from the applied state.
 * Flat ground z = 100 (x 0..200, y 0..160), a pad 40 x 40 at 110.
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
const I18N = await imp('i18n.js');
I18N.init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const { Project, cleanTTDraft } = await imp('project.js');
const TP = await imp('templates.js');
const AD = await imp('apply-draft.js');
const SM = await imp('surface-merge.js');
const SP = await imp('shape-pick-ui.js');
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const near = (a, b, e = 1e-6) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= e;
const section = (s) => console.log('\n' + s);
const EX = TP.exampleTemplates('ft');
const tpl = (id, nid) => ({ ...JSON.parse(JSON.stringify(EX.find((x) => x.id === 'ex-' + id))), id: nid, source: 'project' });
function site() {
  const p = new Project(), pts = []; let n = 1;
  for (let x = 0; x <= 200; x += 10) for (let y = 0; y <= 160; y += 10) pts.push({ n: String(n++), x, y, z: 100, d: 'G' });
  p.setPoints(pts, 'ground');
  p.change('pad', (s) => { s.pads.push({ id: 'pd1', name: 'Pad A', pts: [[40, 40], [80, 40], [80, 80], [40, 80]].map(([x, y]) => ({ x, y, z: 110 })), z: 110, cut: 2, fill: 3 }); s.templates = [tpl('gravel', 'tp1')]; });
  return p;
}
// the rebuild counter: every time the model really recomputes a memo (the function runs), by key
const runs = {};
const realMemo = Project.prototype.memo;
Project.prototype.memo = function (key, deps, f) { return realMemo.call(this, key, deps, () => { runs[key] = (runs[key] || 0) + 1; return f(); }); };
const n = (k) => runs[k] || 0;

section('the pure pieces');
{
  const list = [{ id: 'a', x: 1 }, { id: 'b', draft: true, x: 2 }, { id: 'c', x: 3, pend: { x: 9 } }];
  const ap = AD.applied(list);
  ok(ap.length === 2 && ap[0] === list[0] && ap[1].x === 3 && !('pend' in ap[1]), 'applied(): the draft is left out, a pending copy is not in it');
  ok(AD.applied([{ id: 'a' }]).length === 1, 'nothing waiting: the same list');
  const x = { id: 'a', x: 1, y: { k: 1 } };
  AD.edit(x, (w) => { w.x = 2; });
  ok(x.x === 1 && x.pend.x === 2 && AD.changedFields(x).join() === 'x', 'an edit waits on a pending copy; the applied value is untouched', x);
  AD.edit(x, (w) => { w.x = 1; });
  ok(!x.pend, 'edited back to the applied value: nothing waits any more', x);
  AD.edit(x, (w) => { w.x = 5; w.y.k = 7; });
  AD.commit(x);
  ok(x.x === 5 && x.y.k === 7 && !x.pend && !x.draft, 'commit: the pending copy is the object', x);
  const d = { id: 'd', draft: true };
  AD.edit(d, (w) => { w.q = 1; }, { auto: true });
  ok(d.q === 1 && d.draft, 'a draft is edited in place (and stays a draft)');
  const a = { id: 'e', v: 1 }; AD.edit(a, (w) => { w.v = 2; }, { auto: true });
  ok(a.v === 2 && !a.pend, 'Apply each change at once: the change is made at once');
  ok(SP.matchName([{ v: 'pad:p1', name: 'Pad A', label: 'Pad: Pad A' }, { v: 'pad:p2', name: 'Pad AB', label: 'Pad: Pad AB' }], ' pad a ').exact.length === 1, 'typed name: exact match ignores case and spaces');
  const m = SP.matchName([{ v: 'pad:p1', name: 'Pad A', label: 'Pad: Pad A' }, { v: 'pad:p2', name: 'Pad AB', label: 'Pad: Pad AB' }], 'pad a');
  ok(m.exact.length === 1 && m.partial.length === 1, 'typed name: Pad A is exact, Pad AB is a completion');
  ok(SP.matchName([{ v: 'x', name: 'Lot 1', label: 'Parcel: Lot 1' }], 'zzz').exact.length === 0, 'a name no shape has matches nothing');
}

section('terrain template: a draft computes nothing, Apply is one rebuild');
{
  const p = site();
  p.terrainResults(); p.graded();
  const t0 = n('terrain-tpl'), g0 = n('graded');
  p.change('draft', (s) => { (s.terrainTemplates ||= []).push({ id: 'tt1', name: 'New', tpl: 'tp1', draft: true }); });
  ok(p.terrainResults().length === 0 && p.ttApplied().length === 0, 'a draft is in the project but not in the results');
  AD.edit; for (const step of [(z) => { z.surface = 'fg'; }, (z) => { z.shapes = [{ hole: false }]; }, (z) => { z.shapes = [{ hole: false, clip: { kind: 'pad', id: 'pd1' } }]; z.clip = { kind: 'pad', id: 'pd1' }; }]) {
    p.change('edit', (s) => { AD.edit(s.terrainTemplates[0], step, { st: s }); }); p.terrainResults(); p.graded(); p.volumes?.(1);
  }
  ok(n('terrain-tpl') === t0 && n('graded') === g0, 'three edits of the draft: 0 rebuilds of the quantities and of the graded surface', [n('terrain-tpl') - t0, n('graded') - g0]);
  ok(p.state.terrainTemplates[0].draft === true, 'still a draft');
  p.change('apply', (s) => { const z = s.terrainTemplates[0]; AD.commit(z); });
  const r = p.terrainResults();
  ok(n('terrain-tpl') === t0 + 1, 'Apply: one rebuild of the quantities', n('terrain-tpl') - t0);
  ok(r.length === 1 && !r[0].problem && near(r[0].q.planArea, 1600, 100), 'the template is worked out on the pad: ' + (r[0]?.q?.planArea));
  ok(p.undo() && p.state.terrainTemplates[0].draft === true && p.terrainResults().length === 0, 'one undo puts it back to the draft');
  p.redo();
  // a pending change
  const base = n('terrain-tpl');
  p.change('pend', (s) => { AD.edit(s.terrainTemplates[0], (w) => { w.params = { t: 1 }; w.surface = 'eg'; }, { st: s }); });
  p.terrainResults();
  ok(n('terrain-tpl') === base && p.state.terrainTemplates[0].pend && p.terrainResults()[0].surface === 'fg', 'a pending change: no rebuild, the plan keeps the applied surface');
  // the file
  const j = JSON.parse(JSON.stringify(p.toJSON()));
  ok(!('terrainTemplateDrafts' in j) && j.terrainTemplates[0].pend?.surface === 'eg', 'saved: the pending change rides in its template');
  const back = Project.fromJSON(JSON.parse(JSON.stringify(j))).project;
  ok(back.state.terrainTemplates[0].pend?.surface === 'eg' && !back.state.terrainTemplates[0].draft, 'reopened: still pending');
  p.change('draft2', (s) => { s.terrainTemplates.push({ id: 'tt2', name: 'Second', tpl: 'tp1', draft: true, surface: 'fg', shapes: [{ hole: false }, { hole: true, clip: { kind: 'pad', id: 'pd1' } }] }); });
  const j2 = JSON.parse(JSON.stringify(p.toJSON()));
  ok(j2.terrainTemplates.length === 1 && j2.terrainTemplateDrafts?.length === 1 && !('draft' in j2.terrainTemplateDrafts[0]), 'saved: the draft has its own key, so an older build never sees it', Object.keys(j2).filter((k) => /errain/.test(k)));
  const back2 = Project.fromJSON(JSON.parse(JSON.stringify(j2))).project;
  const d2 = back2.state.terrainTemplates.find((x) => x.id === 'tt2');
  ok(d2?.draft === true && d2.shapes.length === 2 && !('clip' in d2.shapes[0]) && d2.shapes[1].hole, 'reopened: the draft is back as a draft (a row with no shape stays empty)', [d2, j2.terrainTemplateDrafts]);
  ok(back2.terrainResults().length === 1, 'reopened: only the applied one is worked out');
  // an older build reads only terrainTemplates: the draft is not there; the applied one has no draft
  ok(!j2.terrainTemplates.some((x) => x.draft), 'the older key holds no draft');
  // untrusted data
  const bad = Project.fromJSON({ format: 'civilcraft-project', version: 1, units: 'ft', points: [], terrainTemplateDrafts: [null, 5, { id: 'zz', tpl: 'nope' }, { id: 'tt9', tpl: 'tp1', surface: 'x', shapes: [{ clip: { kind: 'evil', id: '<b>' } }, 3, { hole: 1, clip: null }] }], templates: [tpl('gravel', 'tp1')], mergeDrafts: [{ id: 'cl1', shape: { kind: 'zz', id: 'q' } }, { id: 'bad id' }, { id: 'cl2', mode: 'in', shape: { kind: 'pad', id: 'p1' } }] }).project;
  const dd = bad.state.terrainTemplates || [];
  ok(dd.length === 1 && dd[0].draft && !('surface' in dd[0]) && dd[0].shapes.length === 2 && dd[0].shapes[1].clip === null && !('clip' in dd[0].shapes[0]), 'hostile draft data is cleaned', dd);
  ok((bad.state.merge?.clips || []).length === 2 && bad.state.merge.clips.every((c) => c.draft && /^cl\d+$/.test(c.id)), 'hostile clip drafts are cleaned', bad.state.merge);
}

section('clip boundary: a draft cuts nothing, Apply is one rebuild');
{
  const p = site();
  p.change('pads', (s) => { s.pads.push({ id: 'pd2', name: 'Pad B', pts: [[100, 40], [140, 40], [140, 80], [100, 80]].map(([x, y]) => ({ x, y, z: 110 })), z: 110, cut: 2, fill: 3 }); });
  const full = p.graded().items.map((i) => i.clip ? 1 : 0).join('');
  const g0 = n('graded');
  p.change('add', (s) => { s.merge = { order: {}, clips: [{ id: 'cl1', name: 'Clip 1', draft: true, mode: 'out', targets: null }] }; });
  p.graded();
  ok(n('graded') === g0 && !(p.mergeApplied()?.clips.length), 'a draft clip boundary: no rebuild, nothing cut');
  p.change('shape', (s) => { AD.edit(s.merge.clips[0], (w) => { w.shape = { kind: 'pad', id: 'pd2' }; }, { st: s }); });
  p.graded();
  ok(n('graded') === g0, 'its shape chosen: still no rebuild');
  const before = p.graded().items.map((i) => i.clip ? 1 : 0).join('');
  ok(before === full, 'nothing is cut');
  const g1 = n('graded');
  p.change('apply', (s) => { for (const c of s.merge.clips) AD.commit(c); });
  const after = p.graded();
  ok(n('graded') === g1 + 1, 'Apply: one rebuild of the graded surface', n('graded') - g1);
  ok(after.items.some((i) => i.clip), 'the clip cuts pad A now');
  // pending change: the mode
  const g2 = n('graded');
  p.change('pend', (s) => { AD.edit(s.merge.clips[0], (w) => { w.mode = 'in'; }, { st: s }); });
  p.graded();
  ok(n('graded') === g2 && p.state.merge.clips[0].pend?.mode === 'in' && p.mergeApplied().clips[0].mode === 'out', 'a pending mode change: no rebuild, the applied mode still works');
  const j = JSON.parse(JSON.stringify(p.toJSON()));
  ok(j.merge.clips[0].pend?.mode === 'in', 'saved with its pending change');
  const back = Project.fromJSON(JSON.parse(JSON.stringify(j))).project;
  ok(back.state.merge.clips[0].pend?.mode === 'in' && back.state.merge.clips[0].mode === 'out', 'reopened: still pending, applied mode kept');
  p.change('draft', (s) => { s.merge.clips.push({ id: 'cl2', name: 'Clip 2', draft: true, mode: 'out', targets: null, shape: { kind: 'pad', id: 'pd1' } }); });
  const j2 = JSON.parse(JSON.stringify(p.toJSON()));
  ok(j2.merge.clips.length === 1 && j2.mergeDrafts?.length === 1 && j2.mergeDrafts[0].shape.id === 'pd1', 'saved: the draft clip has its own key', Object.keys(j2).filter((k) => /erge/.test(k)));
  const old = Project.fromJSON(JSON.parse(JSON.stringify({ ...j2, mergeDrafts: undefined }))).project;
  ok(old.state.merge.clips.length === 1, 'an older build (which ignores the key) sees only the applied clip');
  const back2 = Project.fromJSON(JSON.parse(JSON.stringify(j2))).project;
  ok(back2.state.merge.clips.find((c) => c.id === 'cl2')?.draft === true && back2.mergeApplied().clips.length === 1, 'reopened: the draft is back');
}
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
