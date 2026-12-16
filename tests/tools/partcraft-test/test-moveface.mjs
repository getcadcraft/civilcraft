#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-moveface.mjs — MW.790: the Move face feature (moveface.js, moveface-mesh.js) on the mesh kernel, in Node with manifold-3d.
 * Box 40 x 30 x 20 top 10 along its own direction and along X, a pocket floor 3 deeper (with a later step), a picked straight edge, a face cut
 * in two, a boss that rides on the face, the refusals, a parameter, suppress, save and open, the script round trip and damaged files.
 *   node tools/partcraft-test/test-moveface.mjs [--verbose]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const VERBOSE = process.argv.includes('--verbose');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const section = (t) => console.log('\n== ' + t);
const near = (a, b, tol = 1e-2) => Math.abs(a - b) <= tol;
const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const K = await import(DEV + 'kernel.js'), P = await import(DEV + 'part.js'), B = await import(DEV + 'brep.js'), SC = await import(DEV + 'script.js');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();
const build = (part) => K.regenerate(part, M);
const closed = (mesh) => {
  const e = new Map(); const I = mesh.indices;
  for (let i = 0; i < I.length; i += 3) for (let k = 0; k < 3; k++) { const key = I[i + k] + ':' + I[i + (k + 1) % 3]; e.set(key, (e.get(key) || 0) + 1); }
  for (const [key, n] of e) { const [a, b] = key.split(':'); if (n !== 1 || e.get(b + ':' + a) !== 1) return false; }
  return true;
};
const shape = (part, kind, props = {}) => P.addFeature(part, 'shape', { kind, ...props });
const okAll = (r) => [...r.results.values()].every((x) => x.status === 'ok');
const why = (r) => [...r.results.values()].filter((x) => x.status !== 'ok').map((x) => x.status + ': ' + x.message).join(' | ') || 'ok';
const face = (r, name) => r.faces.find((f) => f.name === name);
const refOf = (r, name) => B.faceRef(face(r, name));
const height = (r) => { const Pp = r.mesh.positions; let lo = 1e9, hi = -1e9; for (let i = 1; i < Pp.length; i += 3) { lo = Math.min(lo, Pp[i]); hi = Math.max(hi, Pp[i]); } return hi - lo; };
const box = () => { const part = P.newPart('Box'); const b = shape(part, 'box', { length: 40, width: 30, height: 20 }); return { part, b, r: build(part) }; };
const move = (part, r, name, props) => P.addFeature(part, 'moveface', { faces: [refOf(r, name)], ...props });
const t0 = Date.now();

section('1. Top of a 40 x 30 x 20 box, 10 along its own direction');
{
  const { part, b, r: r0 } = box();
  ok(near(r0.stats.volume, 24000), 'the box is 24000 mm³');
  const mf = move(part, r0, `${b.id}.end`, { distance: 10 });
  ok(mf.name === 'MoveFace1' && mf.dir === 'normal', 'a new step is MoveFace1, straight out');
  let r = build(part);
  ok(okAll(r), why(r));
  ok(near(r.stats.volume, 36000) && near(height(r), 30) && closed(r.mesh), `30 high, volume ${r.stats.volume}`);
  const top = face(r, `${b.id}.end`);
  ok(top && top.type === 'plane' && near(top.n[1], 1, 1e-9) && near(top.o[1], 30, 1e-6) && near(top.area, 1200), 'the moved face keeps its name, a plane at 30');
  ok(r.faces.filter((f) => /\.side:/.test(f.name) && f.type === 'plane' && near(f.n[1], 0, 1e-9)).length === 4, 'four walls, upright planes');
  const sk = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: b.id, face: 'end' } });
  r = build(part); ok(r.results.get(sk.id).status === 'ok', 'a sketch on the moved face builds');
  ok(near(r.frames.get(sk.id).o[1], 30, 1e-6), 'and sits at the new height: ' + JSON.stringify(r.frames.get(sk.id).o));
  mf.distance = -5; r = build(part); ok(near(r.stats.volume, 18000) && near(height(r), 15), 'edit to -5: 15 high');
  mf.suppressed = true; r = build(part); ok(near(r.stats.volume, 24000), 'suppressed: the box');
  mf.suppressed = false; part.features.splice(part.features.indexOf(mf), 1); r = build(part); ok(near(r.stats.volume, 24000), 'deleted: the box');
}

section('2. The same face along X: the top slides');
{
  const { part, b, r: r0 } = box();
  move(part, r0, `${b.id}.end`, { dir: 'x', distance: 10 });
  const r = build(part);
  ok(okAll(r) && near(r.stats.volume, 24000) && near(height(r), 20) && closed(r.mesh), 'volume stays 24000: ' + r.stats.volume + ' ' + why(r));
  const sides = r.faces.filter((f) => /\.side:/.test(f.name));
  ok(sides.length === 4 && sides.every((f) => f.type === 'plane') && sides.filter((f) => Math.abs(f.n[1]) > 0.1).length === 2, 'the two walls across X lean, the two along it stay upright: ' + sides.map((f) => f.n.map((x) => x.toFixed(2)).join(',')).join(' | '));
  const top = face(r, `${b.id}.end`); ok(top && top.type === 'plane' && near(top.at[0], 10, 1e-6), 'the top slid 10');
}

section('A picked straight edge is the direction');
{
  const { part, b, r: r0 } = box();
  const up = r0.edges.find((e) => e.type === 'line' && near(Math.abs(e.b[1] - e.a[1]), 20));
  const mf = move(part, r0, `${b.id}.end`, { dir: { edge: B.edgeRef(up) }, distance: 4 });
  const r = build(part);
  ok(okAll(r) && near(r.stats.volume, 28800), 'along an upright edge: 4 higher, ' + r.stats.volume + ' ' + why(r));
  ok([...P.dependsOn(mf)].includes(b.id), 'the step depends on the edge\'s feature');
  const back = P.readPart(P.toJSON(part)); ok(near(build(back).stats.volume, 28800), 'reopened with the edge');
  const sc = SC.partToScript(part), rd = SC.scriptToPart(typeof sc === 'string' ? sc : sc.text), r3 = build(rd.part || rd);
  ok(near(r3.stats.volume, 28800), 'script round trip with the edge: ' + why(r3));
  mf.dir = { edge: { faces: [`${b.id}.end`, 'f99.side:1'] } }; const rz = build(part).results.get(mf.id);
  ok(rz.status !== 'ok', 'a missing edge is refused: ' + rz.message);
}

section('3. A pocket floor 3 deeper, a later step still builds');
{
  const part = P.newPart('Pocket'); const b = shape(part, 'box', { length: 40, width: 30, height: 20 });
  const c = shape(part, 'box', { length: 10, width: 10, height: 8, op: 'cut', plane: { kind: 'face', feature: b.id, face: 'end' } });
  const r0 = build(part);
  ok(okAll(r0) && near(r0.stats.volume, 24000 - 800), 'block with a pocket 8 deep: ' + r0.stats.volume + ' ' + why(r0));
  const floor = r0.faces.find((f) => f.type === 'plane' && near(f.at[1], 12, 1e-6) && f.name.startsWith(c.id + '.'));
  ok(!!floor, 'the floor: ' + (floor && floor.name) + ' normal ' + (floor && floor.n));
  const mf = move(part, r0, floor.name, { distance: -3 });
  const sk = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: c.id, face: floor.name.split('.')[1] } });
  let r = build(part);
  ok(okAll(r) && near(r.stats.volume, 24000 - 1100) && closed(r.mesh), 'pocket 11 deep: ' + r.stats.volume + ' ' + why(r));
  ok(face(r, floor.name) && near(face(r, floor.name).at[1], 9, 1e-6) && r.frames.get(sk.id) && near(r.frames.get(sk.id).o[1], 9, 1e-6), 'the floor keeps its name and the later sketch follows it to 9');
  mf.distance = -25; r = build(part);
  ok(r.results.get(mf.id).status === 'error' && /cut through/.test(r.results.get(mf.id).message) && near(r.stats.volume, 23200), 'floor pushed out of the bottom is refused: ' + r.results.get(mf.id).message);
  mf.distance = -12; r = build(part);
  ok(r.results.get(mf.id).status === 'error', 'floor exactly on the bottom is refused: ' + r.results.get(mf.id).message);
}

section('A sketch before the step stays; a leaning wall takes its sketch with it');
{
  const { part, b, r: r0 } = box();
  const early = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: b.id, face: 'end' } });
  move(part, r0, `${b.id}.end`, { dir: 'x', distance: 10 });
  const late = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: b.id, face: 'end' } });
  const r = build(part);
  ok(okAll(r) && near(r.frames.get(early.id).o[0], r0 && 0, 1e-6) && near(r.frames.get(late.id).o[0], 10, 1e-6), 'before: at 0, after: slid 10: ' + r.frames.get(early.id).o + ' / ' + r.frames.get(late.id).o);
  ok(near(build(part).frames.get(late.id).o[0], 10, 1e-6), 'the same on a second build');
}

section('A round hole in the face: along the axis it stays a cylinder');
{
  const part = P.newPart('Hole'); const b = shape(part, 'box', { length: 40, width: 30, height: 20 });
  const c = shape(part, 'cylinder', { diameter: 10, height: 8, op: 'cut', plane: { kind: 'face', feature: b.id, face: 'end' } });
  const r0 = build(part);
  move(part, r0, `${b.id}.end`, { distance: 5 });
  const r = build(part);
  ok(okAll(r), why(r));
  ok(face(r, `${c.id}.side`)?.type === 'cylinder', 'the hole wall is still a cylinder: ' + face(r, `${c.id}.side`)?.type);
  ok(near(height(r), 25) && near(r.stats.volume - r0.stats.volume, (1200 - face(r, `${b.id}.end`).area) * 0 + face(r, `${b.id}.end`).area * 5, 0.05), `25 high, ${r.stats.volume.toFixed(2)} from ${r0.stats.volume.toFixed(2)}`);
}

section('A second face in the same plane stays (a top cut in two)');
{
  const part = P.newPart('Slot'); const b = shape(part, 'box', { length: 40, width: 30, height: 20 });
  shape(part, 'box', { length: 6, width: 40, height: 5, op: 'cut', plane: { kind: 'face', feature: b.id, face: 'end' } });
  const r0 = build(part);
  const tops = r0.faces.filter((f) => f.name === `${b.id}.end`);
  ok(tops.length === 2, 'the slot leaves two tops of one name: ' + tops.length);
  const mf = P.addFeature(part, 'moveface', { faces: [B.faceRef(tops[0])], distance: 3 });
  let r = build(part);
  ok(okAll(r) && near(r.stats.volume, r0.stats.volume + tops[0].area * 3), `only one half rose: ${r.stats.volume} ${why(r)}`);
  const after = r.faces.filter((f) => f.name === `${b.id}.end`);
  ok(after.length === 2 && after.every((f) => f.type === 'plane') && near(Math.max(...after.map((f) => f.o[1])), 23, 1e-6) && near(Math.min(...after.map((f) => f.o[1])), 20, 1e-6), 'both halves keep the name, at 23 and 20: ' + after.map((f) => f.o[1]));
  ok(mf.faces.length === 1, 'one face');
}

section('Refusals');
{
  const { part, b, r: r0 } = box();
  const bad = (props) => { const q = JSON.parse(JSON.stringify(part)); const f = P.addFeature(q, 'moveface', props); const rr = build(q); return { ...rr.results.get(f.id), vol: rr.stats.volume }; };
  const top = refOf(r0, `${b.id}.end`);
  let z = bad({ faces: [top], distance: 0 }); ok(z.status === 'error' && /zero/.test(z.message), 'zero: ' + z.message);
  z = bad({ faces: [top], distance: -25 }); ok(z.status === 'error' && near(z.vol, 24000), 'top through the bottom, nothing changes: ' + z.message);
  z = bad({ faces: [top], distance: -20 }); ok(z.status === 'error', 'top onto the bottom: ' + z.message);
  z = bad({ faces: [], distance: 5 }); ok(z.status === 'error' && /Pick/.test(z.message), 'no face: ' + z.message);
  z = bad({ faces: [top], dir: 'w', distance: 5 }); ok(z.status === 'error', 'a bad direction');
  const pc = P.newPart('Cyl'); const c = shape(pc, 'cylinder', { diameter: 20, height: 10 }); const rc = build(pc);
  const cz = move(pc, rc, `${c.id}.side`, { distance: 2 }); const rz = build(pc).results.get(cz.id);
  ok(rz.status === 'error' && /not flat/.test(rz.message), 'a cylinder wall: ' + rz.message);
}

section('Parameter, save and open, script, damaged files');
{
  const { part, b, r: r0 } = box();
  const sf = move(part, r0, `${b.id}.end`, { distance: 10 });
  const PP = await import(DEV + 'params-part.js');
  part.params = { vars: [{ name: 'k', expr: '2' }], links: [{ target: `${sf.id}.distance`, expr: 'k*3' }] };
  PP.applyPartParams(part);
  let r = build(part); ok(sf.distance === 6 && near(r.stats.volume, 31200), `equation k*3: ${sf.distance}, ${r.stats.volume}`);
  part.params = { vars: [], links: [] }; sf.distance = 10; sf.dir = 'z'; r = build(part);
  const v = r.stats.volume;
  const j = JSON.parse(P.toJSON(part));
  ok(j.version === 106 && P.VERSION >= 106, `file version ${j.version}`);
  ok(near(build(P.readPart(JSON.stringify(j))).stats.volume, v, 1e-6), 'reopened');
  const sc = SC.partToScript(part), text = typeof sc === 'string' ? sc : sc.text;
  ok(/moveface/.test(text), 'the script writes the step');
  const rd = SC.scriptToPart(text), p3 = rd.part || rd, g = p3.features.find((x) => x.type === 'moveface');
  ok(near(build(p3).stats.volume, v, 1e-6) && g.dir === 'z' && g.distance === 10, 'script read back');
  for (const [what, edit] of [['direction', (f) => { f.dir = 'w'; }], ['distance', (f) => { f.distance = 'x'; }], ['face name', (f) => { f.faces = [{ name: '../x' }]; }], ['two faces', (f) => { f.faces = [f.faces[0], f.faces[0]]; }], ['edge', (f) => { f.dir = { edge: { faces: ['f1.end'] } }; }]]) {
    const badj = JSON.parse(JSON.stringify(j)); edit(badj.features.find((f) => f.type === 'moveface'));
    let msg = ''; try { P.readPart(JSON.stringify(badj)); } catch (e) { msg = e.message; }
    ok(msg.length > 0, `a bad ${what} is refused when opening ("${msg}")`);
  }
  ok(P.fileVersion(box().part) === 8, 'a part without the step is written as before');
}
section('Exact Solids: the rule');
{
  const KB = await import(DEV + 'krn-build.js');
  ok(!KB.KRN_BUILT.has('moveface'), 'moveface is not in KRN_BUILT: Exact Solids builds the part with the default kernel and says so');
}
console.log(`\n${pass} passed, ${fail} failed (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
process.exit(fail ? 1 : 0);
