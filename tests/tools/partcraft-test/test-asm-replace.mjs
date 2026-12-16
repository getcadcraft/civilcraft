#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** test-asm-replace.mjs: MW.181 Replace part (asm-replace.js), mesh kernel. node tools/partcraft-test/test-asm-replace.mjs */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fixtures } from './mw181-fixtures.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
(await import(DEV + 'i18n.js')).init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const A = await import(DEV + 'assembly.js'), K = await import(DEV + 'kernel.js'), R = await import(DEV + 'asm-replace.js');
const PAT = await import(DEV + 'asm-pattern.js'), SUB = await import(DEV + 'asm-sub.js'), BOM = await import(DEV + 'bom.js');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();
const F = await fixtures(DEV);

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const throws = (f, re) => { try { f(); return false; } catch (e) { return re.test(e.message); } };
const near = (a, b, e = 1e-6) => a.every((v, i) => Math.abs(v - b[i]) < e);
const buildsOf = (asm) => new Map(Object.entries(asm.parts).map(([pid, p]) => [pid, K.regenerate(p.part, M)]));
const copy = (x) => JSON.parse(JSON.stringify(x));
const planFor = (asm, inst, part, opts = {}) => R.planReplace(asm, inst, { part }, { builds: buildsOf(asm), nextBuild: K.regenerate(part, M), ...opts });
const hard = (pl) => pl.problems.filter((x) => !x.free);
const counts = (p) => [p.kept.length, p.moved.length, p.lost.length].join('/');

// ---- the starting assembly: a base, two brackets (each a face joint and two hole joints) and a pin
const D = F.demo();
{
  const pl = A.placeAll(D.asm, buildsOf(D.asm));
  ok(!hard(pl).length, 'the starting assembly places and closes: ' + hard(pl).map((x) => x.message).join('; '));
  const w = pl.world.get(D.br1.id);
  ok(near([w[12], w[13], w[14]], [-60, 10, 0]), 'bracket 1 sits on the base at x = -60: ' + [w[12], w[13], w[14]]);
}

// a later version of the same part (a rib added): every joint holds
{
  const asm = copy(D.asm), before = JSON.stringify(asm);
  const p = planFor(asm, D.br1.id, F.bracket({ rib: true, name: 'Bracket rib' }), { all: true });
  ok(counts(p) === '6/0/0', 'later version, every copy: 6 hold: ' + counts(p));
  ok(JSON.stringify(asm) === before, 'planning changes nothing');
  R.applyReplace(asm, p);
  ok(Object.keys(asm.parts).length === 3 && asm.instances.find((i) => i.id === D.br1.id).part === D.br1.part, 'every copy: the part is replaced where it is (same part id)');
  ok(asm.parts[D.br1.part].name === 'Bracket' && asm.instances.find((i) => i.id === D.br1.id).name === D.br1.name, 'the old names are kept unless asked');
  ok(!hard(A.placeAll(asm, buildsOf(asm))).length, 'and the assembly still closes');
}

// one hole moved 2 mm, the other taken out and a new one made elsewhere, a rib: this copy
{
  const asm = copy(D.asm);
  const world = A.placeAll(asm, buildsOf(asm)).world;
  const p = planFor(asm, D.br1.id, F.bracketB());
  ok(counts(p) === '1/1/1', 'this copy: 1 holds, 1 moves, 1 lost: ' + counts(p));
  ok(p.moved[0]?.joint === D.joints[0][1] && Math.abs(p.moved[0].dist - 2) < 1e-9, 'the moved one is the first hole, by 2 mm');
  ok(p.lost[0]?.joint === D.joints[0][2], 'the lost one is the second hole');
  const places = asm.instances.map((i) => i.place.join());
  const nj = asm.joints.length;
  const r = R.applyReplace(asm, p, { world });
  ok(asm.joints.length === nj, 'no joint is deleted');
  ok(r.pid !== D.br1.part && asm.instances.find((i) => i.id === D.br2.id).part === D.br1.part, 'this copy: the other copy keeps the old part');
  ok(asm.instances.find((i) => i.id === D.br1.id).id === D.br1.id, 'the placed copy keeps its id');
  ok(near(asm.instances.find((i) => i.id === D.br2.id).place, world.get(D.br2.id)), 'and its place');
  ok(places.length === asm.instances.length, 'no copy added or removed');
  const pl = A.placeAll(asm, buildsOf(asm));
  ok(pl.problems.some((x) => x.joint === D.joints[0][2]), 'the lost joint shows as broken');
  const lostEnd = asm.joints.find((j) => j.id === D.joints[0][2]).b;
  ok(R.lostJoints(asm).map((j) => j.id).join() === D.joints[0][2] && R.isLostHole(lostEnd) && !R.isLostFace(lostEnd), 'and is listed as needing a hole, its face still known');
  // file round trip: still broken, still there
  const back = A.readAssembly(A.toJSON(asm));
  ok(back.joints.length === nj && R.lostJoints(back).length === 1, 'save and open again: every joint there, the lost one still marked');
  ok(A.placeAll(back, buildsOf(back)).problems.some((x) => x.joint === D.joints[0][2]), 'and still reported');
  // mending it: the end on the new hole
  const j = asm.joints.find((x) => x.id === D.joints[0][2]);
  const nb = F.bracketB();
  j.b = { inst: D.br1.id, plane: { kind: 'face', feature: nb.features[1].id, face: 'start' }, axis: { feature: nb.features.filter((f) => f.type === 'hole').pop().id, index: 0 } };
  const bm = buildsOf(asm).get(asm.instances.find((i) => i.id === D.br1.id).part);
  ok(!R.lostJoints(asm).length && !!A.mateFrame(j.b, bm, nb), 'a new place mends the reference');
}

// every copy
{
  const asm = copy(D.asm);
  const p = planFor(asm, D.br1.id, F.bracketB(), { all: true });
  ok(counts(p) === '2/2/2', 'every copy: ' + counts(p));
  R.applyReplace(asm, p, { takeName: true });
  ok(asm.instances.filter((i) => i.part === D.br1.part).length === 2 && asm.parts[D.br1.part].name === 'Bracket B', 'both are the new part');
  const names = asm.instances.filter((i) => i.part === D.br1.part).map((i) => i.name);
  ok(names.join() === 'Bracket B<1>,Bracket B<2>', 'take the name: ' + names.join());
  const rows = BOM.bomRows(asm, buildsOf(asm));
  ok(rows.find((x) => x.name === 'Bracket B')?.qty === 2 && !rows.some((x) => x.name === 'Bracket'), 'the parts list: new name, count 2');
}

// a hole drilled again as a new feature: one nearby of the same size = moved there; two = lost; another size = lost; too far = lost
const again = (points, d) => planFor(copy(D.asm), D.br1.id, F.redrilled(points, d));
{
  const one = again([[21, 0]]);
  ok(counts(one) === '2/1/0' && Math.abs(one.moved[0].dist - 1) < 1e-9, 'one new hole 1 mm away takes the joint: ' + counts(one));
  const twin = again([[21, 0], [19, 0]], 6);
  ok(counts(twin) === '2/0/1' && twin.lost[0].joint === D.joints[0][2], 'two candidates at the same distance: lost, never guessed: ' + counts(twin));
  const size = again([[21, 0]], 5);
  ok(counts(size) === '2/0/1', 'a hole of another diameter is not the same place: ' + counts(size));
  const far = again([[24, 0]]);
  ok(counts(far) === '2/0/1', 'a hole 4 mm away on a 60 mm part (over 5 %) is not taken: ' + counts(far));
  const same = again([[20, 0]]);
  ok(counts(same) === '3/0/0', 'drilled again at the same spot: holds: ' + counts(same));
}

// one hole feature with two holes; one removed: the numbers shift, the places do not
{
  const old = F.bracket({ together: true });
  const asm = A.newAssembly('One feature');
  const g = A.insertPart(asm, F.base()), b = A.insertPart(asm, old);
  const f = old.features;
  const end = (inst, n) => ({ inst, plane: { kind: 'face', feature: f[1].id, face: 'start' }, axis: { feature: f[3].id, index: n } });
  A.addJoint(asm, 'revolute', { inst: g.id, plane: { kind: 'face', feature: F.base().features[1].id, face: 'end' } }, end(b.id, 0));
  A.addJoint(asm, 'revolute', { inst: g.id, plane: { kind: 'face', feature: F.base().features[1].id, face: 'end' } }, end(b.id, 1));
  const p = planFor(asm, b.id, F.bracket({ together: true, only: 1 }));
  ok(counts(p) === '1/0/1' && p.kept[0].ends.b.axis.index === 0 && p.kept[0].joint === asm.joints[1].id, 'the remaining hole keeps its joint, the removed one is lost: ' + counts(p));
}

// a very different shape in place of the pin: nothing deleted
{
  const asm = copy(D.asm);
  const p = planFor(asm, D.pin.id, F.block());
  ok(p.lost.length === 1 && !p.kept.length, 'the pin by a block: its joint needs a new place: ' + counts(p));
  const n = asm.joints.length;
  R.applyReplace(asm, p, { world: A.placeAll(asm, buildsOf(asm)).world });
  ok(asm.joints.length === n && A.readAssembly(A.toJSON(asm)).joints.length === n, 'no joint deleted, the file opens');
}

// another part already in the assembly
{
  const asm = copy(D.asm);
  const p = R.planReplace(asm, D.pin.id, { pid: D.br1.part }, { builds: buildsOf(asm) });
  R.applyReplace(asm, p);
  ok(asm.instances.find((i) => i.id === D.pin.id).part === D.br1.part && !asm.parts[D.pin.part], 'a part already here takes its place; the unused part leaves the file');
}

// refused with words
{
  const asm = copy(D.asm);
  ok(throws(() => planFor(asm, D.br1.id, F.bracket()), /itself/), 'by itself (the same file) is refused');
  ok(throws(() => R.planReplace(asm, D.br1.id, { pid: D.br1.part }, { builds: new Map() }), /itself/), 'by itself (the same part here) is refused');
  ok(/sub-assembly/.test(R.replaceRefusal(asm, D.br1.id, { assembly: true }) || ''), 'by a sub-assembly is refused');
  const inner = A.newAssembly('Inner'); A.insertPart(inner, F.pin());
  const g = SUB.insertSub(asm, inner, { linked: true, file: 'inner.partcraft-asm.json' });
  const member = asm.instances.find((i) => i.sub === g.id);
  ok(/inner\.partcraft-asm\.json/.test(R.replaceRefusal(asm, member.id, { part: F.block() }) || ''), 'inside a linked sub-assembly is refused, naming the file');
  ok(/every copy|Every copy|copy/i.test(R.replaceRefusal(asm, D.pin.id, { part: F.block() }, { all: true }) || ''), 'every copy is refused when one is inside a linked sub-assembly');
  ok(R.replaceRefusal(asm, D.pin.id, { part: F.block() }) === null, 'this copy outside it is allowed');
}

// a pattern goes together
{
  const asm = copy(D.asm);
  const free = A.insertPart(asm, null, { pid: D.pin.part });
  PAT.addPattern(asm, free.id, { kind: 'linear', count: 3, spacing: 25 });
  const p = planFor(asm, free.id, F.block());
  ok(p.targets.length === 3 && p.viaPattern, 'a copy in a pattern takes the pattern with it');
  R.applyReplace(asm, p, { takeName: true });
  const back = A.readAssembly(A.toJSON(asm));
  ok(back.patterns.length === 1 && back.instances.filter((i) => back.parts[i.part].name === 'Block').length === 3, 'the pattern still reads from the file');
}

// ---- MW.854: a joint face that is no longer as it was is listed; nothing else is altered
{
  const holeOf = (part) => part.features.filter((f) => f.type === 'hole')[1];   // the base's 8 mm hole, the pin sits in it
  const again = (part) => P.readPart(JSON.parse(P.toJSON(part)));
  const P = await import(DEV + 'part.js');
  const basePid = D.base.part;
  const run = (edit) => { const asm = copy(D.asm), part = again(asm.parts[basePid].part); edit(part); return { asm, part, plan: planFor(asm, D.base.id, part, { all: true }) }; };
  const wider = run((p) => { holeOf(p).d = 6; });
  ok(wider.plan.changed.length === 1 && wider.plan.changed[0].joint === D.pinJoint, 'a smaller hole: the pin joint is listed, no other: ' + JSON.stringify(wider.plan.changed.map((r) => r.name)));
  const c = wider.plan.changed[0]?.changes;
  ok(c?.length === 1 && c[0].kind === 'radius' && Math.abs(c[0].from - 4) < R.RADIUS_TOL && Math.abs(c[0].to - 3) < R.RADIUS_TOL, 'radius 4 to 3: ' + JSON.stringify(c));
  ok(counts(wider.plan) === wider.plan.kept.length + '/0/0' && wider.plan.kept.some((r) => r.joint === D.pinJoint), 'the joint is kept as before');
  const slight = run((p) => { holeOf(p).d = 8.004; });
  ok(!slight.plan.changed.length, 'a radius within the tolerance says nothing');
  const rib = run((p) => { p.name = 'Base 2'; });
  ok(!rib.plan.changed.length, 'the faces as they were: nothing listed');
  const gone = run((p) => { const h = holeOf(p); p.features = p.features.filter((f) => f.id !== h.id && f.id !== h.sketch); });
  const g = gone.plan.changed.find((r) => r.joint === D.pinJoint);
  ok(g?.changes[0]?.kind === 'shape' && g.changes[0].from === 'round' && g.changes[0].to === 'flat' && Math.abs(g.changes[0].r - 4) < R.RADIUS_TOL, 'the hole taken out: was round (radius 4), now flat: ' + JSON.stringify(g?.changes));
  ok(gone.plan.lost.some((r) => r.joint === D.pinJoint), 'and still counted as needing a place');
  const flat = { shape: 'flat', n: [0, 0, 1] }, round = { shape: 'round', r: 5, d: [0, 0, 1], n: [0, 0, 1] };
  ok(R.faceChanges(flat, round)[0].kind === 'shape' && !R.faceChanges(null, round).length && !R.faceChanges(flat, null).length, 'shape is compared only when both sides are known');
  const tilt = (deg) => [0, Math.sin(deg * Math.PI / 180), Math.cos(deg * Math.PI / 180)];
  ok(!R.faceChanges(flat, { shape: 'flat', n: tilt(0.02) }).length && Math.abs(R.faceChanges(flat, { shape: 'flat', n: tilt(0.5) })[0].deg - 0.5) < 1e-9, 'a face turned 0.5 degrees is said, 0.02 is not');
  ok(!R.faceChanges(round, { ...round, d: [0, 0, -1] }).length, 'an axis the other way round is the same axis');
}

console.log(`test-asm-replace: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
