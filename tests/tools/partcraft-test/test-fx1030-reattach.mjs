#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-fx1030-reattach.mjs — 0.14 FX.1030: dimensions left "(?)" after a feature is replaced are re-attached to what stands where the old one did,
 * or removed in one step. A 100 × 50 × 20 plate with a Ø6 hole; the hole is replaced by a new one in the same place (new face names): its
 * dimensions are lost; Re-attach finds them. A hole moved 5 mm finds nothing; Remove takes them out.
 *   node tools/partcraft-test/test-fx1030-reattach.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const K = await import(DEV + 'kernel.js'), P = await import(DEV + 'part.js'), S = await import(DEV + 'sketch.js'), D = await import(DEV + 'drawing.js');
const A = await import(DEV + 'drawing-anchors.js'), DD = await import(DEV + 'drawing-dims.js'), RA = await import(DEV + 'drawing-reattach.js');
const I18N = await import(DEV + 'i18n.js');
I18N.init({ strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();
const mk = (hx) => {
  const part = P.newPart('Plate'), sk = S.newSketch(); S.addRect(sk, [0, 0], [100, 50]);
  const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
  const e1 = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 20 });
  const a = S.newSketch(); S.addPoint(a, hx, 20);
  const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: a });
  const hole = P.addFeature(part, 'hole', { sketch: s2.id, d: 6, through: true });
  return { part, hole, s2 };
};
const date = new Date('2026-12-10T00:00:00Z');
const build = (part, drawing) => {
  const regen = K.regenerate(part, M);
  const data = D.meshViews(regen.mesh, { M, section: drawing.section, drawing });
  const model = DD.dimModel(part, regen, D.partHoles(part, regen));
  const sheets = D.composeSheets(data, { name: 'T', date, drawing, model });
  return { regen, data, model, sheets, maps: Object.assign({}, ...sheets.map((s) => s.maps)), sheet: sheets[0] };
};
const pick = (b, uv, want) => A.pickAnchor(A.viewCandidates(b.model.ix, b.maps.top.basis), uv, 0.4, want);
const clone = (x) => JSON.parse(JSON.stringify(x));

const { part, hole, s2 } = mk(30);
const drawing = { section: null, detail: null, notes: [], sheet: 'a3', scale: 1 };
let b = build(part, drawing);
const rim = pick(b, [33, 20], ['circle']), ctr = pick(b, [30, 20], ['point']), corner = pick(b, [0, 0], ['point']);
const st = (h) => A.stored(h.anchor);
const dDia = DD.addDim(drawing, { view: 'top', type: 'diameter', refs: [st(rim)], off: [14, 12] });
const dX = DD.addDim(drawing, { view: 'top', type: 'h', refs: [st(corner), st(ctr)], off: [0, -12] });
b = build(part, drawing);
ok(b.sheet.dims.every((q) => !q.lost) && b.sheet.dims.length === 2, 'two dimensions on the plate, attached');

// the hole replaced by a new one in the same place
const swap = (p, hx) => {
  const q = clone(p);
  P.deleteFeatures(q, [hole.id]);
  const s = P.featureById(q, s2.id); S.addPoint(s.sketch, hx, 20) && 0;
  P.addFeature(q, 'hole', { sketch: s2.id, d: 6, through: true });
  return q;
};
const same = swap(part, 30);
// remove the old point when it was moved: keep one point only
for (const q of [same]) { const s = P.featureById(q, s2.id).sketch; s.entities = s.entities.filter((e, i, l) => e.type !== 'point' || l.findIndex((x) => x.type === 'point') === i); }
let r = build(same, drawing);
ok([...r.regen.results.values()].every((x) => x.status === 'ok'), 'the part with the replaced hole builds');
const lostIds = r.sheet.dims.filter((q) => q.lost).map((q) => q.id);
ok(lostIds.includes(dDia) && lostIds.includes(dX) && r.sheet.dims.find((q) => q.id === dDia).text.endsWith('(?)'), 'after the replacement the hole dimensions are "(?)": ' + r.sheet.dims.map((q) => q.text).join(' | '));
{
  const d = clone(drawing);
  const res = RA.reattachLost(d, r.data, r.model, r.maps);
  ok(res.attached === 2 && res.left === 0, 'Re-attach finds the new hole for both: ' + JSON.stringify(res));
  const r2 = build(same, d);
  ok(r2.sheet.dims.every((q) => !q.lost) && r2.sheet.dims.find((q) => q.id === dX).value > 29.9 && r2.sheet.dims.find((q) => q.id === dX).value < 30.1, 'and they read 30 and Ø6 again: ' + r2.sheet.dims.map((q) => q.text).join(' | '));
}
// a hole 5 mm along finds nothing at the old place
const moved = clone(part); P.deleteFeatures(moved, [hole.id]);
{ const s = P.featureById(moved, s2.id).sketch; s.entities.find((e) => e.type === 'point').x = 35; P.addFeature(moved, 'hole', { sketch: s2.id, d: 6, through: true }); }
const m = build(moved, drawing);
{
  const d = clone(drawing);
  const res = RA.reattachLost(d, m.data, m.model, m.maps);
  ok(res.attached === 0 && res.left === 2, 'a hole moved 5 mm: nothing stands where the old one was, both stay "(?)" ' + JSON.stringify(res));
  const rm = RA.removeLost(d, m.data, m.model, m.maps);
  const m2 = build(moved, d);
  ok(rm.removed >= 1 && m2.sheet.dims.every((q) => !q.lost), 'Remove takes out what is left: ' + JSON.stringify(rm) + ' -> ' + m2.sheet.dims.length + ' left');
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
