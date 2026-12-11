#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * contact-sets-test.mjs — 0.14 MW.448: contact sets (asm-contactset.js) on a real assembly (two flanges from fixtures.mjs, mesh kernel).
 *   - a slider between two flanges: the discs touch where the offset is 0 (the gap is the offset), so the first touch moving 25 → -5 is 0 mm
 *   - the set off, or not holding the pair: no stop; pairs touching at the start are left out and listed; rigidly joined pairs never stop
 *   - sets round trip through the file; deleting a part drops the set that needs it; a set is limited to parts it names
 *   node tools/partcraft-test/contact-sets-test.mjs
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');

export async function runContactSetTests({ ok, section, M = null }) {
  const F = await import(path.join(HERE, 'fixtures.mjs'));
  const [A, K, V, CS] = await Promise.all(['assembly.js', 'kernel.js', 'vec.js', 'asm-contactset.js'].map((f) => import(DEV + f)));
  if (!M) { const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js')); M = await Module(); M.setup(); }
  const code = (fn) => { try { fn(); return ''; } catch (e) { return e.code || 'plain'; } };
  const fl = F.flange();
  const bottom = { kind: 'face', feature: fl.ids.revolve, face: 'side', entity: fl.lines[0] };
  const setup = (type, values = {}, n = 2) => {
    const asm = A.newAssembly('Sets');
    const i1 = A.insertPart(asm, fl.part);
    const insts = [i1];
    for (let k = 1; k < n; k++) insts.push(A.insertPart(asm, fl.part, { pid: i1.part, place: V.translation([300 * k, 0, 0]) }));
    const builds = new Map([[i1.part, K.regenerate(asm.parts[i1.part].part, M)]]);
    const j = A.addJoint(asm, type, { inst: insts[0].id, plane: bottom }, { inst: insts[1].id, plane: bottom }, values);
    return { asm, builds, j, insts };
  };

  section('MW.448 contact sets: first touch on a slide');
  {
    const s = setup('slider', { offset: 25 }, 3);
    const [i1, i2, i3] = s.insts;
    const set = CS.newSet(s.asm, 'Slide', [i1.id, i2.id]);
    ok(set.id === 'c1' && set.on === true && set.parts.length === 2, 'a set has an id, is on, and keeps its two parts');
    const t = CS.firstTouch(s.asm, s.builds, M, { joint: s.j.id, from: 25, to: -5 });
    ok(t.stopped && Math.abs(t.value - 0) < 2e-3 && t.value >= 0, `first touch at the offset 0 (read ${t.value.toFixed(5)})`);
    ok([t.a, t.b].sort().join() === [i1.id, i2.id].sort().join(), 'the pair named is the two parts of the set');
    ok(s.j.offset === 25, 'the joint value is put back');
    const off = CS.firstTouch(s.asm, s.builds, M, { joint: s.j.id, from: 25, to: -5, sets: [{ ...set, on: false }] });
    ok(!off.stopped && off.value === -5, 'a set that is off does not stop the move');
    const other = CS.newSet(s.asm, 'Other', [i2.id, i3.id]);
    const only = CS.firstTouch(s.asm, s.builds, M, { joint: s.j.id, from: 25, to: -5, sets: [other] });
    ok(!only.stopped, 'a pair outside the set (the first and second part) does not stop it');
    const rest = CS.firstTouch(s.asm, s.builds, M, { joint: s.j.id, from: 0, to: -5, sets: [set] });
    ok(!rest.stopped && rest.resting.length === 1, 'a pair already touching at the start is left out and listed once');
    ok(CS.firstTouch(s.asm, s.builds, M, { joint: s.j.id, from: 25, to: -5, sets: [set], budgetMs: -1 }).timedOut, 'a search past its time budget says so');
    ok(code(() => CS.newSet(s.asm, 'x', [i1.id])) === 'contactset.need_two', 'one part is not a set');
  }

  section('MW.448 contact sets: pairs, files, checks');
  {
    const s = setup('slider', { offset: 25 }, 3);
    const [i1, i2, i3] = s.insts;
    const all = CS.newSet(s.asm, 'All', null);
    ok(CS.setMembers(s.asm, all).length === 3 && all.parts === null, 'All parts is every instance');
    ok(CS.setIgnore(s.asm).length === 0, 'with All on, no pair is held out');
    s.asm.joints.push({ id: 'jx', type: 'rigid', a: { inst: i2.id }, b: { inst: i3.id } });
    const ig = CS.setIgnore(s.asm).map((p) => p.slice().sort().join('|'));
    ok(ig.length === 1 && ig[0] === [i2.id, i3.id].sort().join('|'), 'a rigidly joined pair never stops');
    s.asm.joints.pop();
    CS.setSetOn(s.asm, all.id, false);
    ok(CS.setIgnore(s.asm).length === 0 && CS.activeSets(s.asm).length === 0, 'off: nothing is checked');
    CS.setSetOn(s.asm, all.id, true);
    CS.newSet(s.asm, 'Pair', [i1.id, i2.id]);
    ok(CS.setsOf(s.asm, i1.id).length === 2 && CS.setsOf(s.asm, i3.id).length === 1, 'a part lists the sets it is in');
    // file round trip
    const back = A.readAssembly(JSON.parse(A.toJSON(s.asm)));
    ok(back.contactSets?.length === 2 && back.contactSets[0].parts === null && back.contactSets[1].name === 'Pair' && back.contactSets[1].parts.length === 2, 'sets round trip through the file');
    ok(JSON.parse(A.toJSON(s.asm)).version === A.fileVersion(s.asm), 'the file version does not change');
    const bad = CS.readContactSets([{ id: 'c1', parts: ['nope', 'i1'] }, { id: '../x', parts: null }, { id: 'c2', parts: 'x' }, 7], new Set(['i1']));
    ok(bad.length === 0, 'a file with a set that names parts that are gone, a bad id or a bad list drops it');
    CS.renameSet(s.asm, 'c2', '  Hinge\u0000 leaves ');
    ok(s.asm.contactSets[1].name === 'Hinge leaves', 'rename cleans the name');
    A.removeInstance(s.asm, i2.id);
    ok(s.asm.contactSets.length === 1 && s.asm.contactSets[0].id === 'c1', 'removing a part drops the set that needs it');
    CS.deleteSet(s.asm, 'c1');
    ok(!s.asm.contactSets, 'deleting the last set removes the key');
    // checks limited to a set
    const t = setup('slider', { offset: 0 }, 3);
    const set = CS.newSet(t.asm, 'Two', [t.insts[0].id, t.insts[1].id]);
    ok(CS.setMembers(t.asm, set).join() === [t.insts[0].id, t.insts[1].id].join(), 'a check limited to a set sees only its parts');
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let pass = 0, fail = 0;
  await runContactSetTests({ ok: (c, m) => { c ? pass++ : fail++; console.log((c ? 'ok   ' : 'FAIL ') + m); }, section: (s) => console.log('\n' + s) });
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
