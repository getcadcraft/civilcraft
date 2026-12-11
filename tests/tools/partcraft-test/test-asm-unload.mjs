#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** test-asm-unload.mjs: MW.575 unload parts (asm-unload.js, assembly.js read/place). node tools/partcraft-test/test-asm-unload.mjs */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const DEV = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/partcraft/dev/');

export async function runAsmUnloadTests({ ok, section }) {
  section('MW.575: unload parts (asm-unload.js)');
  (await import(DEV + '/i18n.js')).init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + '/lang/en.json', 'utf8')) });
  const A = await import(DEV + '/assembly.js'), P = await import(DEV + '/part.js'), U = await import(DEV + '/asm-unload.js');
  const front = { kind: 'base', name: 'front' };
  const make = () => {
    const asm = A.newAssembly('U'), box = P.newPart('Box'), pin = P.newPart('Pin');
    const a = A.insertPart(asm, box), b = A.insertPart(asm, box, { pid: a.part }), c = A.insertPart(asm, pin);
    const j1 = A.addJoint(asm, 'rigid', { inst: a.id, plane: front }, { inst: b.id, plane: front });
    const j2 = A.addJoint(asm, 'rigid', { inst: a.id, plane: front }, { inst: c.id, plane: front });
    return { asm, a, b, c, j1, j2 };
  };
  const { asm, a, b, c } = make();
  ok(U.unload(asm, [b.id]) === 1 && b.unloaded === true && U.unload(asm, [b.id]) === 0, 'unload marks a copy once');
  ok(!U.skipsPart(asm, a.part), 'a part with a loaded copy is still built (shared build)');
  U.unload(asm, [a.id]);
  ok(U.skipsPart(asm, a.part) && !U.skipsPart(asm, c.part), 'a part is skipped only when ALL its copies are unloaded');
  ok(U.load(asm, [a.id]) === 1 && !('unloaded' in a), 'load clears the mark');
  ok(U.loadAll(asm) === 1 && U.unloadedCount(asm) === 0, 'loadAll');
  ok(U.unloadAllBut(asm, [c.id]) === 2 && U.unloadedCount(asm) === 2 && !c.unloaded, 'unloadAllBut keeps the chosen loaded');
  ok(U.waitingJoints(asm) === 2, 'both joints wait');
  // frozen place
  const w = new Map([[a.id, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 7, 8, 9, 1]]]);
  U.loadAll(asm); U.unload(asm, [a.id], w);
  ok(a.place[12] === 7 && a.place[13] === 8 && a.place[14] === 9, 'unload freezes the last solved place');
  U.load(asm, [a.id]);
  // box: never a zero box
  ok(U.boxOf(asm, a.id) === null, 'no build, no box (null, not zeros)');
  ok(U.recordBox(asm, a.part, { stats: { bbox: { min: [0, 0, 0], max: [10, 20, 30] } } }) && asm.parts[a.part].box.join() === '0,0,0,10,20,30', 'recordBox keeps the box of a build');
  const bx = U.boxOf(asm, a.id, w);
  ok(bx.min.join() === '7,8,9' && bx.max.join() === '17,28,39' && bx.name === a.name, 'boxOf moves it to the frozen place');
  ok(!U.recordBox(asm, a.part, { stats: {} }) && !U.recordBox(asm, 'p999', { stats: { bbox: { min: [0, 0, 0], max: [1, 1, 1] } } }), 'no bbox or no part: nothing kept');
  ok(U.readBox([0, 0, 0, 1, 1, 1]) && !U.readBox([2, 0, 0, 1, 1, 1]) && !U.readBox([NaN, 0, 0, 1, 1, 1]) && !U.readBox('x'), 'readBox accepts only a sane box');
  // placing: joints wait, frozen place, one note
  const builds = new Map(), bb = (p) => ({ mesh: { positions: [], indices: [] }, stats: { bbox: { min: [0, 0, 0], max: [10, 10, 10] } }, src: p });
  U.loadAll(asm); U.unload(asm, [b.id]);
  for (const [pid, p] of Object.entries(asm.parts)) if (!U.skipsPart(asm, pid)) builds.set(pid, bb(p.part));
  let r; try { r = A.placeAll(asm, builds); } catch (e) { r = { error: e.message }; }
  ok(!r.error, 'placing with an unloaded part does not throw ' + (r.error || ''));
  const notes = (r.problems || []).filter((x) => x.waiting);
  ok(notes.length === 1 && notes[0].waiting === 1 && /1 joints wait for unloaded parts/.test(notes[0].message), 'one note: "N joints wait for unloaded parts"');
  ok(r.world.get(b.id).join() === b.place.join(), 'the unloaded copy stays at its frozen place');
  // file round trip
  asm.parts[a.part].box = [0, 0, 0, 10, 20, 30];
  const text = A.toJSON(asm), back = A.readAssembly(text);
  const bb2 = back.instances.find((i) => i.id === b.id);
  ok(bb2.unloaded === true && !back.instances.find((i) => i.id === a.id).unloaded && back.parts[a.part].box.join() === '0,0,0,10,20,30', 'save and read back keeps marks and boxes');
  ok(JSON.parse(text).version === A.fileVersion(asm) && A.fileVersion(asm) === 2, 'no file version change for unloaded marks');
  // an older reader ignores the keys: marks absent -> all loaded
  const j = JSON.parse(text); for (const i of j.instances) delete i.unloaded; for (const p of Object.values(j.parts)) delete p.box;
  const old = A.readAssembly(JSON.stringify(j));
  ok(U.unloadedCount(old) === 0 && !old.parts[a.part].box, 'a file without marks reads everything loaded');
  // offer rule
  ok(U.offerOpen(back) && !U.offerOpen(old), 'the opening offer: marks yes, small file no');
  const big = { instances: Array.from({ length: U.COPIES_OFFER + 1 }, (_, k) => ({ id: 'i' + k })) };
  ok(U.offerOpen(big), 'more than the constant copies: offer');
  // saving report line
  const rep = { rows: [{ id: a.part, heavy: true, buildMs: 40, trisAll: 500 }, { id: c.part, heavy: false, buildMs: 5, trisAll: 10 }] };
  const sv = U.unloadSaving(rep, old);
  ok(sv.parts.length === 1 && sv.ms === 40 && sv.tris === 500, 'unloading the heaviest would save their build time and triangles');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  let pass = 0, fail = 0;
  await runAsmUnloadTests({ ok: (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } }, section: (s) => console.log(s) });
  console.log(pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
}
