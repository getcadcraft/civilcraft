#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-mw551-nopick.mjs — Not pickable on sketches and placed parts (0.14 MW.551): kept in the part and assembly files as an optional key
 * (no version change, a bad value dropped, nothing written when absent), several sketches together, copies of a pattern / mirror /
 * hole set answer like their source, Reset, one undo step. No geometry kernel.
 *   node tools/partcraft-test/test-mw551-nopick.mjs [--verbose]
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
await import('./fixtures.mjs');
const [P, S, N, A, PT] = await Promise.all(['part.js', 'sketch.js', 'nopick.js', 'assembly.js', 'asm-pattern.js'].map((f) => import(DEV + f)));
const VERBOSE = process.argv.includes('--verbose');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };

// ---- sketches
const part = P.newPart('Plate');
const draw = (fn) => { const sk = S.newSketch(); fn(sk); return P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk }); };
const a = draw((sk) => S.addRect(sk, [0, 0], [40, 20]));
const b = draw((sk) => S.addCircle(sk, [10, 10], 3));
const plain = P.toJSON(P.readPart(P.toJSON(part)));
ok(!plain.includes('nopick'), 'a part with no such sketch writes no nopick key');
const one = P.readPart(plain);
ok(N.setSketchNoPick(one.features, [a.id], true, true) === 1 && P.toJSON(one) === plain, 'a dry run counts and changes nothing');
ok(N.setSketchNoPick(one.features, [a.id], true) === 1 && one.features[0].nopick === true, 'the switch is set');
ok(N.setSketchNoPick(one.features, [a.id], true) === 0, 'the same again is no change (no undo step)');
const text = P.toJSON(one);
ok(JSON.parse(text).version === JSON.parse(plain).version, 'no new file version');
const back = P.readPart(text);
ok(back.features[0].nopick === true && !('nopick' in back.features[1]), 'open again: only the first is not pickable');
ok(P.toJSON(back) === text, 'a round trip writes the same text');
ok(N.sketchNoPick(back.features).join() === a.id, 'the list of not pickable sketches');
ok(N.setSketchNoPick(back.features, [a.id], false) === 1 && P.toJSON(back) === plain, 'switching back takes the key away: the text is as before');
for (const bad of [false, 'true', 1, null, {}, [true]]) {
  const j = JSON.parse(plain); j.features[0].nopick = bad;
  let opened = null;
  try { opened = P.readPart(JSON.stringify(j)); } catch { opened = null; }
  ok(opened && !('nopick' in opened.features[0]), 'a bad value is dropped and the part opens: ' + JSON.stringify(bad));
}
const feats = [...one.features, { id: 'f9', type: 'extrude', sketch: a.id }];
ok(N.sketchTargets(feats, a.id, [a.id, b.id, 'f9']).join() === [a.id, b.id].join(), 'several selected sketches take it together; steps that are no sketch do not');
ok(N.sketchTargets(feats, 'f9', []).length === 0, 'a step that is no sketch has no targets');
const hist = new P.History(), live = P.readPart(plain);
hist.push(live, 'Not pickable'); N.setSketchNoPick(live.features, [a.id, b.id], true);
const un = hist.undo(live);
ok(un.part.features.every((f) => !f.nopick), 'undo clears both in one step');
ok(hist.redo(un.part).part.features.every((f) => f.nopick === true), 'redo sets both again');

// ---- placed parts
const asm = A.newAssembly('Box and cover');
const box = A.insertPart(asm, part), cover = A.insertPart(asm, P.newPart('Cover'), { place: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 5, 0, 1] });
const aplain = A.toJSON(A.readAssembly(JSON.parse(A.toJSON(asm))));
ok(!aplain.includes('nopick'), 'an assembly with no such part writes no nopick key');
ok(N.setInstNoPick(asm, [cover.id], true, true) === 1 && !JSON.stringify(asm).includes('nopick'), 'dry run changes nothing');
ok(N.setInstNoPick(asm, [cover.id], true) === 1 && N.isInstNoPick(asm, cover.id) && !N.isInstNoPick(asm, box.id), 'the cover is not pickable, the box is');
ok(N.setInstNoPick(asm, [cover.id], true) === 0, 'the same again is no change');
const atext = A.toJSON(asm), aback = A.readAssembly(JSON.parse(atext));
ok(JSON.parse(atext).version === JSON.parse(aplain).version, 'no new assembly file version');
ok(N.isInstNoPick(aback, cover.id) && !N.isInstNoPick(aback, box.id), 'open again: the cover is still not pickable');
const at2 = A.toJSON(aback);
ok(A.toJSON(A.readAssembly(JSON.parse(at2))) === at2 && at2.includes('"nopick": true') && !aplain.includes('nopick'), 'a second round trip writes the same text, with the key');
ok([...N.noPickInstances(aback)].join() === cover.id, 'the set the view takes');
for (const bad of [false, 'true', 1, null, {}]) {
  const j = JSON.parse(atext); j.instances[1].nopick = bad;
  let opened = null;
  try { opened = A.readAssembly(j); } catch { opened = null; }
  ok(opened && !N.isInstNoPick(opened, cover.id), 'a bad value is dropped and the assembly opens: ' + JSON.stringify(bad));
}
// copies follow their source
const pat = PT.addPattern(asm, cover.id, { kind: 'linear', count: 3, spacing: 20, dir: [1, 0, 0] });
const copies = pat.copies;
ok(copies.length === 2 && copies.every((id) => N.isInstNoPick(asm, id)), 'copies of a pattern answer like their source (not pickable)');
ok(copies.every((id) => !('nopick' in asm.instances.find((i) => i.id === id))), 'nothing is stored on a copy');
ok(N.noPickInstances(asm).size === 3, 'the view gets the source and both copies');
ok(N.setInstNoPick(asm, [copies[0]], false) === 1 && !N.isInstNoPick(asm, cover.id) && copies.every((id) => !N.isInstNoPick(asm, id)), 'switching a copy back sets its source: all follow');
ok(N.setInstNoPick(asm, [cover.id, ...copies], true) === 1 && N.noPickInstances(asm).size === 3, 'a source and its copies together count once');
const m = { id: 'm1', source: box.id, copy: 'i99', plane: {}, mode: 'hand' };
asm.instances.push({ id: 'i99', part: box.part, name: 'Mirror', place: box.place.slice(), mir: 'm1' }); asm.mirrors = [m];
N.setInstNoPick(asm, [box.id], true);
ok(N.isInstNoPick(asm, 'i99'), 'a mirror copy follows its source');
asm.holeSets = [{ id: 'h1', inst: box.id, items: [] }];
asm.instances.push({ id: 'i98', part: box.part, name: 'Screw', place: box.place.slice(), hs: 'h1' });
ok(N.isInstNoPick(asm, 'i98'), 'a hole set fastener follows the part with the holes');
ok(N.instNoPickCount(asm) === 2, 'Reset counts the two switches set by hand');
ok(N.resetInstNoPick(asm) === 2 && N.noPickInstances(asm).size === 0, 'Reset puts everything back');
console.log(`test-mw551-nopick: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
