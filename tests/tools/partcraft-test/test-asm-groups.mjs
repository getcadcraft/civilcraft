#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-asm-groups.mjs — MW.366 rigid groups (asm-groups.js; hooks in assembly.js, asm-sub.js, asm-tree.js).
 *   grouping freezes relative placement; a joint to a member moves all; inner joints are skipped and come back on dissolve; one group
 *   per part; file round trip and a file without the key; states; removing a member; a set of joined parts dragged with nothing
 *   fixed; a group made inside a sub-assembly keeps its members together when that sub-assembly is inserted again.
 *   node tools/partcraft-test/test-asm-groups.mjs     (or runAsmGroupTests() from bin/test-partcraft.mjs)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');

export async function runAsmGroupTests({ ok, section, M = null }) {
  (await import(DEV + 'i18n.js')).init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
  const A = await import(DEV + 'assembly.js'), P = await import(DEV + 'part.js'), K = await import(DEV + 'kernel.js'), V = await import(DEV + 'vec.js');
  const G = await import(DEV + 'asm-groups.js'), ST = await import(DEV + 'asm-states.js'), SUB = await import(DEV + 'asm-sub.js'), T = await import(DEV + 'asm-tree.js');
  if (!M) { const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js')); M = await Module(); M.setup(); }
  const throws = (f, re) => { try { f(); return false; } catch (e) { return re.test(e.message); } };
  const near = (a, b, e = 1e-6) => a.every((v, i) => Math.abs(v - b[i]) < e);
  const buildsOf = (asm) => new Map(Object.entries(asm.parts).map(([pid, p]) => [pid, K.regenerate(p.part, M)]));
  const place = (asm) => A.placeAll(asm, buildsOf(asm));
  const front = { kind: 'base', name: 'front' };
  const at = (x, y = 0, z = 0) => V.translation([x, y, z]);
  const rel = (w, a, b) => V.matMul(A.rigidInverse(w.get(a)), w.get(b));   // b in a's frame

  section('MW.366 rigid groups');
  const make = () => {
    const asm = A.newAssembly('G');
    const part = P.newPart('Box');
    const first = A.insertPart(asm, part);
    const ids = [first.id];
    for (let k = 1; k < 5; k++) ids.push(A.insertPart(asm, part, { pid: first.part }).id);
    asm.instances.forEach((i, k) => { i.name = ['Motor', 'Bracket', 'Screw', 'Washer', 'Plate'][k]; i.place = V.matMul(at(100 * k, 10 * k, 0), V.rotationAbout([0, 0, 0], [0, 0, 1], 15 * k)); });
    return { asm, ids, [Symbol.iterator]: null };
  };
  const { asm, ids } = make();
  const [a, b, c, d, e] = ids;
  const inst = (id) => asm.instances.find((i) => i.id === id);
  const w0 = place(asm).world;
  const rBC = rel(w0, b, c), rBD = rel(w0, b, d);

  // 1. a group freezes the relative placement; a part is in one group only
  const g = G.makeGroup(asm, [b, c, d], w0);
  ok(g.name === 'Group 1' && g.parts.join() === [b, c, d].join() && /^k\d+$/.test(g.id), 'a group with three parts, named Group 1');
  ok(throws(() => G.makeGroup(asm, [d, e], w0), /already in/), 'a part is in at most one group');
  ok(throws(() => G.makeGroup(asm, [e], w0), /at least two/), 'one part is not a group');
  ok(near(g.rel[c], rBC) && near(g.rel[d], rBD), 'the relative placements are the ones they had when grouped');
  ok(A.freeIds(asm).has(b) && A.freeIds(asm).has(c), 'a group nothing is joined to is free (no fixed part in it)');

  // 2. dragging one member of a free group moves all three; the other two parts stay
  const before = Object.fromEntries(asm.instances.map((i) => [i.id, [...i.place]]));
  A.moveInstance(asm, c, V.matMul(at(7, -3, 2), inst(c).place));
  ok(near(inst(b).place, V.matMul(at(7, -3, 2), before[b])) && near(inst(d).place, V.matMul(at(7, -3, 2), before[d])), 'moving one member moves the three');
  ok(near(inst(e).place, before[e]) && near(inst(a).place, before[a]), 'the two other parts stay');
  const w1 = place(asm).world;
  ok(near(rel(w1, b, c), rBC) && near(rel(w1, b, d), rBD), 'the group is still rigid after the move');

  // 3. a revolute joint from the fixed part to one member turns all three about it; grouping of an old placed set holds
  const j = A.addJoint(asm, 'revolute', { inst: a, plane: front }, { inst: b, plane: front }, { angle: 0 });
  const wj0 = place(asm);
  ok(!wj0.problems.some((p) => p.inst === c || p.inst === d), 'members are placed by the joint to one of them, not reported as not joined');
  j.angle = 40;
  const wj = place(asm).world;
  ok(near(rel(wj, b, c), rBC) && near(rel(wj, b, d), rBD), 'turning the joint keeps the three rigid');
  ok(!near(wj.get(c), wj0.world.get(c), 1e-3), 'and all three moved');
  ok(!A.freeIds(asm).has(c), 'a member of a group joined to the fixed part is held (not free)');
  ok(throws(() => A.moveInstance(asm, c, at(1, 1, 1)), /joints|grounded|placed/i), 'it cannot be dragged by hand');

  // 4. a joint between two members is kept but skipped; it comes back on dissolve
  const inner = A.addJoint(asm, 'revolute', { inst: c, plane: front }, { inst: d, plane: front }, { angle: 55 });
  ok(G.heldJointIds(asm).has(inner.id) && !G.heldJointIds(asm).has(j.id), 'the joint inside the group is held by the group');
  const wi = place(asm);
  ok(near(rel(wi.world, b, d), rBD) && !wi.problems.some((p) => p.joint === inner.id), 'and is skipped: no change, no problem');
  ok(A.loopJoints(asm, asm.joints.filter((x) => !G.heldJointIds(asm).has(x.id))).onLoop.size === 0, 'counted as one body: no loop from the inner joint');

  // 5. states keep working through the parts
  const s1 = ST.captureState(asm, 'Turned');
  j.angle = 0;
  ST.applyState(asm, s1.id);
  ok(j.angle === 40 && near(rel(place(asm).world, b, c), rBC), 'a state stores the joint value; the group follows it');

  // 6. file round trip; an older file; a file with groups opened without them
  const text = A.toJSON(asm);
  const back = A.readAssembly(text);
  ok(back.groups?.length === 1 && back.groups[0].parts.join() === g.parts.join() && near(back.groups[0].rel[c], g.rel[c], 1e-12), 'groups survive save and open');
  ok(near(rel(place(back).world, b, d), rBD) && back.version === A.fileVersion(asm), 'placements are the same after the round trip; the version needs no bump');
  const raw = JSON.parse(text); delete raw.groups;
  ok(!A.readAssembly(raw).groups, 'a file without groups opens unchanged');
  raw.groups = [{ id: 'k9', name: 'X', parts: [b, 'i999'], rel: {} }];
  ok(throws(() => A.readAssembly(raw), /group/i), 'a group naming a part the file lacks is refused');
  const raw2 = JSON.parse(text); raw2.groups[0].rel[c] = [1, 2];
  ok(throws(() => A.readAssembly(raw2), /group/i), 'a bad matrix is refused');

  // 7. remove one part: it no longer follows; the group's other parts stay together
  G.removeFromGroup(asm, g.id, [d], place(asm).world);
  ok(g.parts.join() === [b, c].join() && !g.rel[d] && !G.groupOf(asm, d), 'a part removed from the group is out of it');
  ok(!G.heldJointIds(asm).has(inner.id), 'the joint to it is live again');
  // 8. dissolve: the parts stay where they are
  const shown = place(asm).world;
  G.dissolveGroup(asm, g.id, shown);
  ok(!asm.groups && near(inst(b).place, shown.get(b)) && near(inst(c).place, shown.get(c)), 'dissolve: no group left, parts where they were shown');

  // 9. the parts list still sees every part; removing a member shrinks the group, one left dissolves it
  const { asm: asm2, ids: i2 } = make();
  const g2 = G.makeGroup(asm2, i2.slice(1, 4), place(asm2).world);
  ok(asm2.instances.length === 5, 'five parts in the assembly (and so in its parts list)');
  A.removeInstance(asm2, i2[1]);
  ok(asm2.groups[0].parts.join() === i2.slice(2, 4).join() && near(asm2.groups[0].rel[i2[3]], rel(place(asm2).world, i2[2], i2[3]), 1e-6), 'removing the reference part: the group measures from the next one and keeps its shape');
  A.removeInstance(asm2, i2[3]);
  ok(!asm2.groups, 'a group left with one part is gone');

  // 10. tree: one line with the parts under it
  {
    const { asm: t5, ids: t } = make();
    const grp = G.makeGroup(t5, [t[1], t[2], t[3]], place(t5).world);
    const rows = T.asmRows(SUB.treeRows(t5), (k, id) => (k === 'rigid' ? G.groupById(t5, id).name : t5.instances.find((i) => i.id === id).name), { groups: t5.groups });
    const r = rows.find((x) => x.kind === 'rigid');
    ok(r && r.name === 'Group 1' && r.insts.length === 3 && rows.filter((x) => x.depth === 1).length === 3 && rows.length === 6, 'the tree shows Group 1 with three parts under it');
    ok(grp.id === r.id, 'the line carries the group id');
  }

  // 11. a set joined by joints with nothing fixed is dragged as one, the slider value unchanged
  {
    const { asm: s5, ids: t } = make();
    const sl = A.addJoint(s5, 'slider', { inst: t[2], plane: front }, { inst: t[3], plane: front }, { offset: 12 });
    ok(A.freeIds(s5).has(t[2]) && A.freeIds(s5).has(t[3]), 'two parts joined by a slider, neither fixed, are free');
    const was = Object.fromEntries(s5.instances.map((i) => [i.id, [...i.place]]));
    const to = V.matMul(at(5, 6, 7), s5.instances[2].place);
    A.moveInstance(s5, t[2], to);
    const mv = V.matMul(to, A.rigidInverse(was[t[2]]));
    ok(near(s5.instances[3].place, V.matMul(mv, was[t[3]])), 'dragging one moves both by the same motion');
    ok(sl.offset === 12 && near(s5.instances[1].place, was[t[1]]) && near(s5.instances[4].place, was[t[4]]), 'the slider value is unchanged and the others stay');
    ok(G.freeSet(s5, t[2]).size === 2, 'freeSet answers the joined pair');
  }

  // 11b. the assistant's description lists the groups
  {
    const LOOK = await import(DEV + 'look-tools.js');
    const { asm: d5, ids: t } = make();
    G.makeGroup(d5, [t[1], t[2]], place(d5).world);
    const r = LOOK.describeAssembly(d5, place(d5), {});
    ok(r.rigidGroups?.length === 1 && r.rigidGroups[0].name === 'Group 1' && r.rigidGroups[0].parts.map((x) => x.name).join() === 'Bracket,Screw', 'assembly_describe lists the rigid groups with their part names');
  }

  // 12. a group made inside a sub-assembly keeps its members together when that sub-assembly is inserted in another assembly
  {
    const { asm: src, ids: t } = make();
    A.addJoint(src, 'revolute', { inst: t[0], plane: front }, { inst: t[1], plane: front }, { angle: 0 });
    G.makeGroup(src, [t[1], t[2]], place(src).world);
    const top = A.newAssembly('Top');
    const base = A.insertPart(top, P.newPart('Base'));
    const sub1 = SUB.insertSub(top, A.readAssembly(A.toJSON(src)), { at: at(500, 0, 0) });
    const sub2 = SUB.insertSub(top, A.readAssembly(A.toJSON(src)), { at: at(0, 500, 0) });
    ok(top.groups?.length === 2 && top.groups.every((x) => x.parts.length === 2), 'the group comes with each inserted occurrence');
    ok(new Set(top.groups.flatMap((x) => x.parts)).size === 4, 'each occurrence has its own parts in its own group');
    const m = SUB.subMembers(top, sub1.id).map((i) => i.id);
    ok(top.groups.some((x) => x.parts.every((p) => m.includes(p))), 'the group is inside the sub-assembly it came from');
    const x1 = place(top);
    const gr = top.groups[0];
    ok(near(rel(x1.world, gr.parts[0], gr.parts[1]), gr.rel[gr.parts[1]], 1e-6), 'its members stay together inside the sub-assembly');
    const out = SUB.extractSub(top, sub1.id);
    ok(out.groups?.length === 1 && out.groups[0].parts.length === 2, 'taking the sub-assembly out again keeps the group');
    ok(!!base, 'the top assembly keeps its own part');
  }
}

// 0.14 MW.366: the assistant's tool makes, changes and dissolves a group (group-tools.js)
export async function runAsmGroupToolTests({ ok, section, M = null }) {
  (await import(DEV + 'i18n.js')).init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
  const A = await import(DEV + 'assembly.js'), P = await import(DEV + 'part.js'), K = await import(DEV + 'kernel.js'), V = await import(DEV + 'vec.js');
  const G = await import(DEV + 'asm-groups.js'), GT = await import(DEV + 'group-tools.js');
  if (!M) { const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js')); M = await Module(); M.setup(); }
  section('MW.366 assistant tool assembly_group');
  const asm = A.newAssembly('G'), part = P.newPart('Box'), first = A.insertPart(asm, part);
  for (let k = 1; k < 4; k++) A.insertPart(asm, part, { pid: first.part });
  asm.instances.forEach((i, k) => { i.name = ['Motor', 'Bracket', 'Screw', 'Washer'][k]; i.place = V.translation([100 * k, 0, 0]); });
  const builds = new Map(Object.entries(asm.parts).map(([pid, p]) => [pid, K.regenerate(p.part, M)]));
  const stack = [];
  const ctx = { prefix: 'Assistant: ', asm: async () => asm, liveAsm: () => asm, world: () => A.placeAll(asm, builds).world, commit: (l, fn) => { stack.push(l); fn(); } };
  const tool = GT.GROUP_TOOL_DEFS.find((d) => d.name === 'assembly_group');
  const run = (a) => tool.exec(ctx, a);
  const fails = async (a, re) => { try { await run(a); return false; } catch (e) { return re.test(e.message); } };
  ok(tool.group === 'edit' && tool.inputSchema.required.includes('action'), 'the tool is an edit tool with a required action');
  const r = await run({ action: 'make', parts: ['Motor', 'Bracket'], name: 'Drive' });
  ok(r.done === 'made' && r.group.name === 'Drive' && r.group.parts.length === 2 && asm.groups.length === 1 && stack[0] === 'Assistant: make rigid group', 'make: two parts by name, named, one undo step');
  ok(await fails({ action: 'make', parts: ['Screw'] }, /two or more/), 'make with one part is refused in words');
  ok(await fails({ action: 'make', parts: ['Bracket', 'Screw'] }, /./), 'a part that is in a group already is refused');
  ok(await fails({ action: 'make', parts: ['Nope', 'Screw'] }, /There is no part "Nope"/), 'an unknown part says so');
  const a = await run({ action: 'add', group: 'Drive', parts: [asm.instances[2].id] });
  ok(a.group.parts.length === 3, 'add: a third part by id');
  const rn = await run({ action: 'rename', group: String(asm.groups[0].id), name: 'Drive unit' });
  ok(rn.group.name === 'Drive unit', 'rename: the group by its id');
  const rm = await run({ action: 'remove', group: 'Drive unit', parts: ['Screw'] });
  ok(rm.group.parts.length === 2, 'remove: back to two parts');
  const rm2 = await run({ action: 'remove', group: 'Drive unit', parts: ['Bracket'] });
  ok(rm2.group === null && !asm.groups, 'remove below two parts dissolves the group');
  await run({ action: 'make', parts: ['Motor', 'Screw', 'Washer'] });
  const place0 = A.placeAll(asm, builds).world.get(asm.instances[2].id).slice();
  await run({ action: 'dissolve', group: asm.groups[0].name });
  ok(!asm.groups && asm.instances[2].place.every((v, i) => Math.abs(v - place0[i]) < 1e-6), 'dissolve: the parts stay where they were');
  ok(await fails({ action: 'dissolve', group: 'Ghost' }, /no rigid group/), 'an unknown group says so');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let pass = 0, fail = 0;
  const o = { ok: (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } }, section: (s) => console.log(s) };
  await runAsmGroupTests(o);
  await runAsmGroupToolTests(o);
  console.log(`test-asm-groups: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
