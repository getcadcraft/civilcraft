#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** test-copy-group.mjs — copying a group of history steps (clipboard.js), mesh kernel in Node. node tools/partcraft-test/test-copy-group.mjs */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const throws = (fn, re) => { try { fn(); return false; } catch (e) { if (re.test(e.message)) return true; console.log('  (said: ' + e.message + ')'); return false; } };
const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(path.join(DEV, 'lang/en.json'), 'utf8')) });
const P = await import(DEV + 'part.js'), S = await import(DEV + 'sketch.js'), K = await import(DEV + 'kernel.js'), C = await import(DEV + 'clipboard.js');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();
const run = (p) => K.regenerate(p, M);
const good = (p, ids) => { const r = run(p); return ids.every((id) => r.results.get(id).status === 'ok'); };
const near = (a, b) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b));
const front = { kind: 'base', name: 'front' };

// a boss 60 x 30 x 10, a blind hole in its top face, a linear pattern of the hole
function boss(name = 'Boss') {
  const part = P.newPart(name);
  const sk = S.newSketch(); S.addRect(sk, [0, 0], [60, 30]);
  const s1 = P.addFeature(part, 'sketch', { plane: front, sketch: sk });
  const e1 = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 10 });
  const hs = S.newSketch(); S.addPoint(hs, 10, 15);
  const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: hs });
  const h = P.addFeature(part, 'hole', { sketch: s2.id, d: 6, depth: 5, through: false });
  const pat = P.addFeature(part, 'lpattern', { seeds: [h.id], count: 3, spacing: 15 });
  return { part, s1, e1, s2, h, pat };
}

const a = boss();
const v0 = run(a.part).stats.volume;
ok(good(a.part, a.part.features.map((f) => f.id)), 'the original builds');
const all = a.part.features.map((f) => f.id);
const clip = C.copyFeatures(a.part, all);
ok(clip.features.length === 5 && clip.features.map((f) => f.type).join() === 'sketch,extrude,sketch,hole,lpattern', 'five steps in history order');
ok(C.copyFeatures(a.part, [a.pat.id, a.h.id, a.e1.id]).features.length === 5, 'picking the solids and the pattern brings their sketches');
ok(/Sketch1, Extrude1, Sketch2, Hole1 and LPattern1/.test(C.describeClip(clip)), 'named in a list: ' + C.describeClip(clip));
const back = C.readClip(JSON.stringify(clip));
ok(back.features.length === 5 && back.features[2].plane.feature === a.e1.id, 'a stored group reads back');

// into a new part: the links are remapped and it is the same solid
const fresh = P.newPart('Fresh');
const out = C.pasteFeatures(fresh, back);
const [ns1, ne1, ns2, nh, npat] = out.features;
ok(out.features.length === 5 && !out.note && !out.waiting.length, 'pasted with nothing to say');
ok(ne1.sketch === ns1.id && ns2.plane.feature === ne1.id && nh.sketch === ns2.id && npat.seeds.length === 1 && npat.seeds[0] === nh.id, 'sketch, face plane and pattern source point at the pasted steps');
ok(good(fresh, out.features.map((f) => f.id)) && near(run(fresh).stats.volume, v0), 'it builds the same volume');
ok(P.readPart(P.toJSON(fresh)).features.length === 5, 'the pasted part saves and opens');
const oneHole = v0 - 0;
nh.d = 8;
ok(run(fresh).stats.volume < oneHole - 100, 'editing the pasted hole size rebuilds all three holes');

// into the same part, then the original changes: the copy does not
const same = boss();
const c2 = C.copyFeatures(same.part, same.part.features.map((f) => f.id));
const hist = new P.History();
hist.push(same.part, 'Paste');
const o2 = C.pasteFeatures(same.part, c2);
ok(good(same.part, same.part.features.map((f) => f.id)) && same.part.features.length === 10, 'paste into the same part: all ten build');
ok(o2.features[4].seeds[0] === o2.features[3].id && o2.features[2].plane.feature === o2.features[1].id && new Set(same.part.features.map((f) => f.name)).size === 10, 'own links and new names');
same.h.d = 9;
ok(o2.features[3].d === 6, 'changing the original leaves the copy');
ok(hist.undo(same.part).part.features.length === 5, 'one undo takes the whole group back');

// a pattern without what it repeats
ok(throws(() => C.copyFeatures(a.part, [a.pat.id]), /LPattern1.*Hole1/), 'a pattern alone is refused and names its source');
ok(throws(() => C.copyFeatures(a.part, [a.s1.id, a.e1.id, a.pat.id]), /Hole1/), 'still refused with other steps picked');
const mir = P.addFeature(a.part, 'mirror', { seeds: [a.h.id], plane: { kind: 'base', name: 'right' } });
ok(throws(() => C.copyFeatures(a.part, [mir.id]), /Mirror1.*Hole1/), 'a mirror alone too');
ok(C.copyFeatures(a.part, [a.h.id, mir.id]).features.length === 3, 'a mirror with its source copies');
mir.seeds = 'body';
ok(throws(() => C.copyFeatures(a.part, [a.h.id, mir.id]), /Extrude1/), 'a whole-body mirror needs the solid steps');
a.part.features.pop();

// fillet, chamfer and shell: sizes kept, picks cleared
const ref = `${a.e1.id}.end`;
const fil = P.addFeature(a.part, 'fillet', { r: 1.5, edges: [{ faces: [ref, `${a.e1.id}.start`] }], edgeRule: 'x' });
const sh = P.addFeature(a.part, 'shell', { t: 1.2, faces: [{ name: ref }], faceRule: 'y' });
const ch = P.addFeature(a.part, 'chamfer', { d: 0.5, edges: [{ faces: [ref, `${a.e1.id}.start`] }] });
const fc = C.readClip(JSON.stringify(C.copyFeatures(a.part, [fil.id, sh.id, ch.id])));
ok(fc.features.every((f) => !(f.edges?.length || f.faces?.length) && f.edgeRule === undefined && f.faceRule === undefined) && !JSON.stringify(fc.features).includes(a.e1.id + '.'), 'no old face or edge name is kept');
const tgt = boss('Other');
const fo = C.pasteFeatures(tgt.part, fc);
ok(fo.waiting.length === 3 && fo.features[0].r === 1.5 && fo.features[1].t === 1.2 && fo.features[2].d === 0.5, 'they wait, with their sizes');
const rw = run(tgt.part);
ok(fo.features.every((f) => rw.results.get(f.id).status === 'error'), 'and show it in the history');

// a reference outside the group: kept where that same step still is, else replaced and said
const b = boss('Ref');
const ls = S.newSketch(); const line = S.addLine(ls, [0, 0], [10, 10]);
const lsk = P.addFeature(b.part, 'sketch', { plane: front, sketch: ls });
P.moveFeature(b.part, lsk.id, 0);
b.pat.dir = { kind: 'line', sketch: lsk.id, entity: line.id };
const oc = C.copyFeatures(b.part, [b.h.id, b.pat.id]);
ok(oc.features[2].dir.kind === 'world' && oc.outside.length === 1, 'the line direction is held beside the copy');
const o3 = C.pasteFeatures(b.part, C.readClip(JSON.stringify(oc)));
ok(o3.features[2].dir.kind === 'line' && o3.features[2].dir.sketch === lsk.id && o3.features[0].plane.feature === b.e1.id && !o3.note, 'same part: the line and the face are kept');
const other = boss('Ref2');
const o4 = C.pasteFeatures(other.part, C.readClip(JSON.stringify(oc)));
ok(o4.features[0].plane.kind === 'base' && o4.features[2].dir.kind === 'world' && /front plane/.test(o4.note) && /uses a default/.test(o4.note), 'another part with the same names: nothing old is matched: ' + o4.note);
// the same part after the outside step was edited: still the same step
b.e1.depth = 12;
const o5 = C.pasteFeatures(b.part, C.readClip(JSON.stringify(oc)));
ok(o5.features[0].plane.kind === 'face' && !o5.note, 'after an edit of the face’s step the paste still uses it');

// a projected curve of the sketch keeps no edge name
const q = boss();
q.part.features[0].sketch.entities[0].proj = { faces: [ref, ref], at: [0, 0, 0] };
ok(!JSON.stringify(C.copyFeatures(q.part, [q.s1.id])).includes('proj'), 'projection dropped');

// untrusted clips
const bad = (mut, m) => { const j = JSON.parse(JSON.stringify(clip)); mut(j); ok(throws(() => C.readClip(JSON.stringify(j)), /./), m); };
bad((j) => { j.features[4].seeds = ['f99999']; }, 'a source outside the clip');
bad((j) => { j.features[3].sketch = 'f99999'; }, 'a sketch outside the clip');
bad((j) => { j.features[1].type = 'import'; }, 'a type that does not copy');
bad((j) => { j.features.push(j.features[1]); }, 'a repeated step');
bad((j) => { j.features = []; }, 'no steps');
bad((j) => { j.outside = [{ i: 0, keys: { sketch: 'f1' } }]; }, 'a held key that is not a reference');
bad((j) => { j.features.push({ id: 'f999', type: 'fillet', name: 'F', r: 1, edges: [{ faces: ['f1.end', 'f1.start'] }] }); }, 'edges inside a clip');

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
