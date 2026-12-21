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

// MW.1056: one hand tool for every holder: the finder lists dims, marks, series, symbols and leader notes by id
{
  const d = clone(drawing);
  const ser = DD.addOrdinate(d, { view: 'top', axis: 'x', origin: st(corner), side: -1, offset: 14 });
  DD.addOrdPoint(d, ser, st(ctr));
  d.notes.push({ id: 'g1', kind: 'finish', view: 'top', at: [0, 0], ref: st(corner) });
  d.notes.push({ id: 'g2', kind: 'datum', view: 'top', at: [50, 20] });                 // no ref yet: it can gain one
  d.notes.push({ id: 'g3', kind: 'edge', general: true });
  d.items = [{ id: 'a1', kind: 'leader', view: 'top', at: [0, 0], ref: st(corner), off: [5, 5], s: 'x', h: 3.5, head: 'arrow' }, { id: 'a2', kind: 'note', sheet: 's1', at: [10, 10], s: 'free', h: 3.5 }];
  ok(RA.holderById(d, dDia)?.list === 'dims' && RA.holderById(d, ser)?.list === 'ordinates' && RA.holderById(d, 'g1')?.list === 'notes' && RA.holderById(d, 'a1')?.list === 'items', 'holderById finds a dimension, a series, a symbol and a leader note by id');
  ok(RA.holderById(d, 'g2')?.get()[0] === undefined && !RA.holderById(d, 'g3') && !RA.holderById(d, 'a2') && !RA.holderById(d, 'nope'), 'a symbol with no anchor is held (it gains one), the sheet-wide edge symbol, a free note and an unknown id are not');
  const hs = RA.holderById(d, ser);
  ok(hs.get().length === 2 && hs.get()[0].k === corner.anchor.k, 'a series lists its origin first, then its points');
  const mv = build(moved, d);
  ok(mv.sheet.ordinates.find((q) => q.id === ser).lostRefs.join() === '1', 'the moved hole loses the series point (index 1) only');
  const before = JSON.stringify(RA.holderById(d, ser).item.origin), at35 = A.pickAnchor(A.viewCandidates(mv.model.ix, mv.maps.top.basis), [35, 20], 0.4, ['point']);
  RA.holderById(d, ser).set(1, st(at35));
  const mv2 = build(moved, d), so = mv2.sheet.ordinates.find((q) => q.id === ser);
  ok(!so.lost && JSON.stringify(d.ordinates[0].origin) === before && so.numbers[1].value > 34.9 && so.numbers[1].value < 35.1, 'set(1, anchor) by hand: the series is whole, the origin untouched, the number reads 35');
  ok(RA.reattachLost(clone(d), mv.data, mv.model, mv.maps).left >= 0, 'the all-at-once repair still runs over the same lists');
  const sym = RA.holderById(d, 'g2'); sym.set(0, st(corner), [0, 0]);
  ok(d.notes[1].ref.k === st(corner).k && d.notes[1].at.join() === '0,0', 'a symbol with no anchor gains one with its new view point (a leader keeps its offset)');
  RA.holderById(d, 'a1').set(0, st(ctr), [30, 20]);
  ok(d.items[0].ref.k === st(ctr).k && d.items[0].at.join() === '30,20' && d.items[0].off.join() === '5,5', 'a leader note takes a new anchor and view point, its offset and text stay');
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
