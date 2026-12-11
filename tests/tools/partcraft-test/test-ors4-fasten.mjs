#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-ors4-fasten.mjs — 0.12 ORS4 build, lane fasten, ORS4.16 (log docs/0.12-sessions/ors4-fasten.md), mesh kernel.
 *   - the fastener stack: plates built as parts, the hole picked by its face or its wall; sizes and lengths against sums worked
 *     by hand from the standard-part tables; the parts' places after placeAll; tapped, counterbored, gapped, blind and
 *     too-small holes; inch; save and open;
 *   - parts that remember how they mate: the templates' rules, places found, snap, a rule taken from a joint;
 *   - structural members: the cope choice at a two-member corner.
 *   node tools/partcraft-test/test-ors4-fasten.mjs [--verbose]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');

export async function makeKit() {
  const S = await import(DEV + 'sketch.js'), P = await import(DEV + 'part.js'), V = await import(DEV + 'vec.js');
  /** A w × d block `h` high on the top plane (its bottom at y = 0), with an optional hole feature at the middle of its top face. */
  const plate = (name, w, d, h, hole = null) => {
    const part = P.newPart(name);
    const sk = S.newSketch(); S.addRect(sk, [-w / 2, -d / 2], [w / 2, d / 2]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
    const e = P.addFeature(part, 'extrude', { sketch: s1.id, depth: h });
    let hf = null;
    if (hole) {
      const hs = S.newSketch(); S.addPoint(hs, 0, 0);
      const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e.id, face: 'end' }, sketch: hs });
      hf = P.addFeature(part, 'hole', { sketch: s2.id, ...hole });
    }
    return { part, e: e.id, hole: hf?.id || null };
  };
  /** A disk Ø`D` `H` high with a shaft Ø`d` `L` long standing on it. */
  const shaft = (name, D, H, d, L) => {
    const part = P.newPart(name);
    const sk = S.newSketch(); S.addCircle(sk, [0, 0], D / 2);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
    P.addFeature(part, 'extrude', { sketch: s1.id, depth: H });
    const sk2 = S.newSketch(); S.addCircle(sk2, [0, 0], d / 2);
    const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk2 });
    P.addFeature(part, 'extrude', { sketch: s2.id, depth: H + L });
    return { part };
  };
  return { plate, shaft, V };
}

export async function runOrs4FastenTests({ ok, section, M = null }) {
  const I18N = await import(DEV + 'i18n.js');
  I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
  const K = await import(DEV + 'kernel.js'), P = await import(DEV + 'part.js'), S = await import(DEV + 'sketch.js'), A = await import(DEV + 'assembly.js');
  const F = await import(DEV + 'fastener-stack.js'), MR = await import(DEV + 'mate-rules.js'), SP = await import(DEV + 'stdparts.js'), BOM = await import(DEV + 'bom.js');
  if (!M) { const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js')); M = await Module(); M.setup(); }
  const { plate, shaft, V } = await makeKit();
  const near = (a, b, e = 1e-3) => Math.abs(a - b) <= e;
  const nearV = (a, b, e = 1e-3) => a.every((v, k) => near(v, b[k], e));
  const buildsOf = (asm) => new Map(Object.entries(asm.parts).map(([pid, p]) => [pid, K.regenerate(P.readPart(p.part), M, { checkpoints: false })]));
  const at = (m) => [m[12], m[13], m[14]];
  const placed = (asm) => { const builds = buildsOf(asm); return { builds, ...A.placeAll(asm, builds) }; };
  /** The top face of instance `inst` clicked at p (world), through holeAt. */
  const topPick = (asm, st, inst, y, x = 8) => {
    const W = st.world.get(inst.id), inv = A.rigidInverse(W);
    return F.holeAt(asm, st.builds, st.world, { inst: inst.id, point: V.applyMat(inv, [x, y, 0]), normal: V.applyDir(inv, [0, 1, 0]) });
  };
  const two = (upper, lower, y = 12) => {
    const asm = A.newAssembly('Joint');
    const lo = A.insertPart(asm, lower.part);
    const up = A.insertPart(asm, upper.part, { place: V.translation([0, y, 0]) });
    return { asm, lo, up };
  };
  const hole11 = { kind: 'simple', d: 11, through: true };

  section('ORS4.16 round holes of a built part, and the hole a click means');
  const pa = plate('Upper', 60, 60, 8, hole11), pb = plate('Lower', 80, 80, 12, hole11);
  {
    const b = K.regenerate(pa.part, M);
    const r = F.roundsOf(b);
    ok(r.length === 1 && r[0].inner && near(r[0].r, 5.5) && near(r[0].t1 - r[0].t0, 8), 'an 8 mm plate with an Ø11 hole has one inner round, 8 long: ' + JSON.stringify(r.map((q) => [q.r, q.inner, q.t0, q.t1])));
    const sh = F.roundsOf(K.regenerate(shaft('Shaft', 30, 10, 12, 25).part, M));
    ok(sh.length === 2 && sh.every((q) => !q.inner) && near(sh.find((q) => q.r === 6).t1 - sh.find((q) => q.r === 6).t0, 25), 'a shaft on a disk has two outer rounds');
  }
  const { asm, lo, up } = two(pa, pb);
  let st = placed(asm);
  const h = topPick(asm, st, up, 20);
  ok(!h.error && nearV(h.n, [0, 1, 0]) && near(h.r, 5.5) && near(h.o[1], 20), 'a click on the upper plate\'s top face finds the hole, head upward: ' + JSON.stringify(h));
  const bu = st.builds.get(up.part), wallFace = bu.faces.findIndex((f) => f.type === 'cylinder');
  const hw = F.holeAt(asm, st.builds, st.world, { inst: up.id, face: wallFace, point: [5.5, 4, 0], normal: [-1, 0, 0], toward: [100, 300, 100] });
  ok(!hw.error && nearV(hw.n, [0, 1, 0]), 'a click on the hole\'s wall, seen from above, puts the head above');
  const hb = F.holeAt(asm, st.builds, st.world, { inst: up.id, face: wallFace, point: [5.5, 4, 0], normal: [-1, 0, 0], toward: [100, -300, 100] });
  ok(!hb.error && nearV(hb.n, [0, -1, 0]), 'seen from below, the head goes below');
  ok(F.holeAt(asm, st.builds, st.world, { inst: up.id, point: [30, 4, 0], normal: [1, 0, 0] }).error === 'asm.fasten.err.no_hole_face', 'a side face with no hole through it says so');

  section('ORS4.16 the stack: size and length from the tables');
  const plan = F.planStack(asm, st.builds, st.world, h);
  ok(plan.ok, 'the plan is complete: ' + JSON.stringify(plan.blocks));
  ok(plan.layers.length === 2 && plan.layers[0].inst === up.id && plan.layers[1].inst === lo.id && near(plan.grip, 20), 'two parts, 20 mm of grip: ' + plan.grip);
  ok(plan.size === 'M10', 'an Ø11 hole takes M10 (M12 is larger than the hole): ' + plan.size);
  // 20 grip + 2 + 2 washers (ISO 7089, size 10) + 8.4 nut (ISO 4032 M10) + 2 × 1.5 past the nut = 35.4 → the next listed length is 36
  ok(near(plan.need, 35.4) && plan.length === 36, 'needs 35.4 mm, takes the listed 36: ' + plan.need + ' ' + plan.length);
  ok(plan.items.map((i) => i.role).join() === 'washer-head,screw,washer-nut,nut' && plan.items[1].name === 'ISO 4017 M10 × 36', 'washer, screw, washer, nut: ' + plan.items.map((i) => i.name).join('; '));
  ok(F.planStack(asm, st.builds, st.world, h, { past: 0 }).length === 35, 'with nothing past the nut: 32.4 needed, 35 listed');
  ok(near(F.planStack(asm, st.builds, st.world, h, { headWasher: false, nutWasher: false }).need, 31.4), 'without washers the need drops by 4');
  const small = F.planStack(asm, st.builds, st.world, h, { size: 'M8' });
  ok(small.ok && small.size === 'M8' && small.sizes.find((z) => z.size === 'M12').fits === false, 'a smaller size can be chosen; M12 is marked as not fitting');
  const big = F.planStack(asm, st.builds, st.world, h, { size: 'M12' });
  ok(!big.ok && big.blocks.some((b) => b.key === 'asm.fasten.block.too_big'), 'a size larger than the hole is refused');
  const partly = F.planStack(asm, st.builds, st.world, h, { screw: 'iso4014' });
  ok(!partly.ok || partly.items[1].family === 'iso4014', 'the partly threaded bolt is either planned or refused with a reason: ' + JSON.stringify([partly.ok, partly.length, partly.blocks]));
  if (partly.ok) ok(partly.length - (2 * 10 + 6) <= 20 + 4 + 1e-9, 'its thread reaches back to where the nut sits');
  const inch = F.planStack(asm, st.builds, st.world, h, { series: 'inch' });
  ok(inch.ok && inch.size === '3/8' && inch.items.map((i) => i.role).join() === 'screw,nut' && inch.notes.some((n) => n.key === 'asm.fasten.note.no_inch_washer'), 'inch: Ø11 takes 3/8, no washer (no inch washer table), said: ' + inch.size + ' ' + inch.items.map((i) => i.role));

  const placedStack = F.placeStack(asm, st.builds, st.world, plan);
  ok(placedStack.instances.length === 4 && placedStack.joints.length === 4 && placedStack.instances.every((i) => !i.sub) && placedStack.joints.every((j) => !j.sub && j.type === 'rigid'), 'four plain parts and four rigid joints, none marked as a sub-assembly\'s');
  ok(Object.keys(asm.parts).length === 5, 'the two washers share one part definition');
  st = placed(asm);
  const [w1, sc, w2, nut] = placedStack.instances;
  ok(!st.problems.some((p) => !p.free), 'no joint problem: ' + JSON.stringify(st.problems));
  // seat at y = 20 (12 + 8): washer 20..22, screw's underside at 22; far face y = 0: washer -2..0, nut -10.4..-2
  const lowest = (i) => at(st.world.get(i.id));
  ok(nearV(lowest(w1), [0, 20, 0]) && nearV(lowest(sc), [0, 22, 0]) && nearV(lowest(w2), [0, -2, 0]) && nearV(lowest(nut), [0, -10.4, 0]), 'each part stands where it belongs: ' + JSON.stringify(placedStack.instances.map(lowest)));
  ok(placedStack.instances.every((i) => nearV(V.applyDir(st.world.get(i.id), [0, 1, 0]), [0, 1, 0])), 'all along the hole, head up');
  {
    const all = A.interference(asm, st.builds, st.world, M);
    ok(all.every((c) => c.volume < 0.5), 'no part runs into another: ' + JSON.stringify(all.map((c) => [c.a, c.b, c.volume])));
  }
  {
    // free parts stand right too: ground the screw's stack elsewhere and the places hold
    const free = JSON.parse(JSON.stringify(asm));
    free.joints = [];
    const w = A.placeAll(free, st.builds).world;
    ok(placedStack.instances.every((i) => nearV(at(w.get(i.id)), at(st.world.get(i.id)))), 'their stored places match the joints');
    // move a plate by moving the grounded one: the stack goes with it
    asm.instances[0].place = V.translation([100, 0, 0]);
    const moved = A.placeAll(asm, st.builds).world;
    ok(nearV(at(moved.get(nut.id)), [100, -10.4, 0]), 'the stack moves with the part it is jointed to');
    asm.instances[0].place = V.translation([0, 0, 0]);
  }
  const rows = BOM.bomRows(asm, st.builds);
  ok(rows.some((r) => r.number === 'ISO 7089 10' && r.qty === 2) && rows.some((r) => r.number === 'ISO 4017 M10 × 36' && r.qty === 1 && r.material === 'Steel') && rows.some((r) => r.number === 'ISO 4032 M10'), 'the parts list: ' + JSON.stringify(rows.map((r) => [r.number, r.qty, r.material])));
  const again = F.planStack(asm, st.builds, st.world, topPick(asm, st, up, 20, 12));
  ok(!again.ok && again.blocks.some((b) => b.key === 'asm.fasten.block.occupied'), 'a hole with a fastener in it is not filled twice: ' + JSON.stringify(again.blocks));
  const text = A.toJSON(asm);
  ok(JSON.parse(text).version === 8, 'saved as assembly version 8');
  const back = A.readAssembly(text);
  const bw = placed(back).world;
  ok(back.instances.length === 6 && Object.values(back.parts).filter((p) => p.part.stdPart && p.part.mate).length === 3 && placedStack.instances.every((i) => nearV(at(bw.get(i.id)), at(st.world.get(i.id)))), 'opened again: the same places; the standard parts keep what they are and how they mate');
  ok(SP.makeTemplate('iso4017', 'M10').stdPart === undefined, 'a standard part opened from the File menu is an ordinary part');

  section('ORS4.16 tapped, counterbored, gap, blind, too small');
  {
    const lower = plate('Block', 60, 60, 30, { kind: 'tapped', size: 'M10', d: 8.5, depth: 25, through: false, threadDepth: 20 });
    const t = two(pa, lower, 30);
    const s = placed(t.asm);
    const pl = F.planStack(t.asm, s.builds, s.world, topPick(t.asm, s, t.up, 38));
    // 8 plate + 2 washer = 10 from under the head to the tapped face; + 1 × 10 engaged = 20
    ok(pl.ok && pl.size === 'M10' && pl.tapped?.d === 10 && pl.items.map((i) => i.role).join() === 'washer-head,screw' && pl.length === 20 && near(pl.engagement, 10), 'a tapped hole: its thread size, no nut, 20 long with 10 mm engaged: ' + JSON.stringify([pl.size, pl.length, pl.engagement, pl.blocks]));
    const deep = F.planStack(t.asm, s.builds, s.world, topPick(t.asm, s, t.up, 38), { engage: 5 });
    ok(deep.ok && deep.length <= 30 + 1e-9 && deep.notes.some((n) => n.key === 'asm.fasten.note.engage' || n.key === 'asm.fasten.note.short_engage'), 'asking for more than the thread is deep never bottoms: ' + deep.length);
    const wrong = F.planStack(t.asm, s.builds, s.world, topPick(t.asm, s, t.up, 38), { size: 'M8' });
    ok(!wrong.ok && wrong.blocks.some((b) => b.key === 'asm.fasten.block.wrong_thread'), 'another size than the thread is refused');
    F.placeStack(t.asm, s.builds, s.world, pl);
    const s2 = placed(t.asm);
    const clash = A.interference(t.asm, s2.builds, s2.world, M);
    ok(clash.every((c) => c.kind === 'thread' || c.volume < 0.5), 'the screw in the tapped hole reads as a threaded fit: ' + JSON.stringify(clash.map((c) => [c.kind, c.volume])));
    // 0.14 MW.569: the card of the placed screw (fastener-check-asm.js): preload, torque, thread engagement, and the file form
    const CA = await import(DEV + 'fastener-check-asm.js'), CK = await import(DEV + 'fastener-check.js');
    const screwInst = t.asm.instances.find((i) => t.asm.parts[i.part].part.stdPart?.length);
    const c1 = CA.checkInstance(t.asm, s2.builds, s2.world, screwInst.id);
    const As10 = Math.PI / 4 * (10 - 0.9382 * 1.5) ** 2;
    ok(!!c1 && !!c1.tapped && c1.res.cls === '8.8' && c1.res.cond === 'dry' && near(c1.res.preload, 0.75 * 0.9 * 640 * As10, 1e-6 * 1e5), 'MW.569 the placed M10 screw reads as 8.8, dry, preload from the formula: ' + JSON.stringify(c1 && [c1.res.cls, c1.res.preload]));
    ok(near(c1.res.torque, 0.2 * 10 * c1.res.preload / 1000, 1e-9) && near(c1.res.engagement.there, 10), 'MW.569 torque is K d F and the engaged length is the 10 mm of the plan: ' + JSON.stringify([c1.res.torque, c1.res.engagement.there]));
    ok(c1.res.engagement.state === 'unknown', 'MW.569 a block with no material: engagement unknown until steel, aluminium or plastic is chosen');
    CA.setCheck(t.asm, screwInst.part, { cls: '12.9', cond: 'oiled', tap: 'steel' });
    const c2 = CA.checkInstance(t.asm, s2.builds, s2.world, screwInst.id);
    ok(c2.res.cls === '12.9' && c2.res.cond === 'oiled' && c2.res.preload > c1.res.preload && near(c2.res.torque, 0.15 * 10 * c2.res.preload / 1000, 1e-9) && c2.res.engagement.state !== 'unknown', 'MW.569 class 12.9, oiled: preload rises, torque follows K d F, steel row read: ' + c2.res.engagement.state);
    const lowerId = t.asm.instances.find((i) => !t.asm.parts[i.part].part.stdPart && t.asm.parts[i.part].name === 'Block');
    t.asm.parts[lowerId.part].material = { name: 'PLA', density: 1.24 };
    const c3 = CA.checkInstance(t.asm, s2.builds, s2.world, screwInst.id);
    ok(c3.res.engagement.tapYield === 60 && c3.res.engagement.needed > c2.res.engagement.needed && c3.res.engagement.state === 'short', 'MW.569 a plastic block: the needed engagement grows and the 10 mm there is short: ' + JSON.stringify(c3.res.engagement));
    const back = A.readAssembly(A.toJSON(t.asm));
    const sp = back.parts[screwInst.part].part.stdPart;
    ok(sp.check?.cls === '12.9' && sp.check.cond === 'oiled' && sp.check.tap === 'steel', 'MW.569 class and condition are saved and opened: ' + JSON.stringify(sp.check));
    const plain = JSON.parse(A.toJSON(t.asm)); delete plain.parts[screwInst.part].part.stdPart.check;
    const old = A.readAssembly(JSON.stringify(plain));
    ok(old.parts[screwInst.part].part.stdPart.check === undefined && CA.checkInstance(old, s2.builds, s2.world, screwInst.id).res.cls === '8.8', 'MW.569 a file without the field opens as 8.8, dry');
    const rows = CA.annotateRows(t.asm, s2.builds, s2.world, BOM.bomRows(t.asm, s2.builds));
    const csv = BOM.bomCsv(rows);
    ok(csv.split('\r\n')[0].endsWith('Class,Torque (N m),Engagement ok') && rows.some((r) => r.check?.engage === 'short'), 'MW.569 the parts list CSV has the three columns');
  }
  {
    const cb = plate('Counterbored', 60, 60, 20, { kind: 'cbore', d: 11, through: true, cboreD: 22, cboreDepth: 11 });
    const t = two(cb, pb);
    const s = placed(t.asm);
    for (const x of [15, 8]) {
      const hh = topPick(t.asm, s, t.up, x === 15 ? 32 : 21, x);
      const pl = F.planStack(t.asm, s.builds, s.world, hh);
      ok(pl.ok && near(pl.grip, 21) && pl.notes.some((n) => n.key === 'asm.fasten.note.cbore'), `counterbored (${x === 15 ? 'top face' : 'floor'} clicked): the head sits on the floor, grip 9 + 12: ` + JSON.stringify([pl.grip, pl.blocks, pl.notes.map((n) => n.key)]));
    }
  }
  {
    const t = two(pa, pb, 17);   // 5 mm apart
    const s = placed(t.asm);
    const pl = F.planStack(t.asm, s.builds, s.world, topPick(t.asm, s, t.up, 25));
    ok(pl.ok && pl.layers.length === 1 && near(pl.grip, 8) && pl.notes.some((n) => n.key === 'asm.fasten.note.gap'), 'a gap ends the stack, and it is said: ' + JSON.stringify([pl.layers.length, pl.grip]));
    const lowerTop = F.holeAt(t.asm, s.builds, s.world, { inst: t.lo.id, point: [8, 12, 0], normal: [0, 1, 0] });
    ok(F.planStack(t.asm, s.builds, s.world, lowerTop).layers.length === 1, 'and from the lower plate only it is fastened');
  }
  {
    const three = two(pa, pb);
    A.insertPart(three.asm, plate('Shim', 40, 40, 3, hole11).part, { place: V.translation([0, 20, 0]) });
    const s = placed(three.asm);
    const bw3 = s.builds.get(three.up.part).faces.findIndex((f) => f.type === 'cylinder');
    const hh = F.holeAt(three.asm, s.builds, s.world, { inst: three.up.id, face: bw3, point: [5.5, 4, 0], normal: [-1, 0, 0], toward: [0, 500, 50] });
    const pl = F.planStack(three.asm, s.builds, s.world, hh);
    ok(pl.layers.length === 3 && near(pl.grip, 23), 'a click on the middle part\'s wall takes in what lies on it: ' + pl.grip);
  }
  {
    const nohole = plate('Solid', 80, 80, 12);
    const t = two(pa, nohole);
    const s = placed(t.asm);
    const pl = F.planStack(t.asm, s.builds, s.world, topPick(t.asm, s, t.up, 20));
    ok(!pl.ok && pl.blocks.some((b) => b.key === 'asm.fasten.block.no_hole_in' && b.vars.name.startsWith('Solid')), 'a part under the hole with no hole of its own: refused by name');
    const blind = plate('Blind', 80, 80, 12, { kind: 'simple', d: 11, depth: 6, through: false });
    const t2 = two(pa, blind);
    const s2 = placed(t2.asm);
    ok(F.planStack(t2.asm, s2.builds, s2.world, topPick(t2.asm, s2, t2.up, 20)).blocks.some((b) => b.key === 'asm.fasten.block.blind'), 'a blind hole without a thread: refused');
    const tiny = plate('Tiny', 60, 60, 8, { kind: 'simple', d: 4, through: true });
    const t3 = two(tiny, plate('Tiny2', 60, 60, 12, { kind: 'simple', d: 4, through: true }));
    const s3 = placed(t3.asm);
    ok(F.planStack(t3.asm, s3.builds, s3.world, topPick(t3.asm, s3, t3.up, 20)).blocks.some((b) => b.key === 'asm.fasten.block.no_size'), 'a hole under the smallest size in the table: refused, no size invented');
  }
  {
    // a cut made with a sketched circle (no hole feature, no axis): the stack still lands on the hole's centre
    const cut = (name, h) => {
      const q = plate(name, 60, 60, h);
      const cs = S.newSketch(); S.addCircle(cs, [14, 6], 4.5);
      const s2 = P.addFeature(q.part, 'sketch', { plane: { kind: 'face', feature: q.e, face: 'end' }, sketch: cs });
      P.addFeature(q.part, 'extrude', { sketch: s2.id, op: 'cut', end: 'through' });
      return q;
    };
    const t = two(cut('CutUp', 8), cut('CutLo', 12));
    const s = placed(t.asm);
    const hh = F.holeAt(t.asm, s.builds, s.world, { inst: t.up.id, point: [20, 8, -6], normal: [0, 1, 0] });
    const pl = F.planStack(t.asm, s.builds, s.world, hh);
    ok(pl.ok && pl.size === 'M8', 'a cut Ø9 hole takes M8: ' + JSON.stringify([pl.size, pl.blocks, hh.error]));
    if (pl.ok) {
      const made = F.placeStack(t.asm, s.builds, s.world, pl);
      const s2 = placed(t.asm);
      ok(made.joints[0].a.at && !made.joints[0].a.axis && made.instances.every((i) => near(at(s2.world.get(i.id))[0], 14) && near(at(s2.world.get(i.id))[2], -6)), 'joined at the picked point of the face: ' + JSON.stringify(made.instances.map((i) => at(s2.world.get(i.id)))));
      const r2 = A.readAssembly(A.toJSON(t.asm));
      ok(r2.joints[0].a.at?.length === 3, 'the point is saved');
    }
  }

  section('ORS4.16 parts that remember how they mate');
  {
    const screw = SP.makeTemplate('iso4017', 'M8');
    ok(screw.mate?.into === 'hole' && near(screw.mate.dmin, 7.999) && near(screw.mate.dmax, 9.999) && screw.mate.thread === 8, 'an M8 screw goes into holes from 8 up to (not) 10, and M8 threads');
    ok(P.readPart(P.toJSON(screw)).mate?.dmax === screw.mate.dmax, 'the rule is saved in the part file');
    ok(P.readPart(JSON.stringify({ ...JSON.parse(P.toJSON(screw)), mate: { into: 'wall' } })).mate === undefined, 'a rule that cannot be read is left out');
    const t = two(pa, pb);
    A.insertPart(t.asm, plate('Small', 30, 30, 5, { kind: 'simple', d: 9, through: true }).part, { place: V.translation([100, 0, 0]) });
    const sc = A.insertPart(t.asm, screw, { place: V.translation([100, 40, 0]) });
    let s = placed(t.asm);
    const places = MR.targetsFor(t.asm, s.builds, s.world, sc.id);
    ok(places.length === 2 && places.every((q) => near(q.diameter, 9)), 'only the Ø9 hole is a place for it, from either side: ' + JSON.stringify(places.map((q) => [q.name, q.diameter, q.n])));
    const target = MR.nearest(places, at(s.world.get(sc.id)));
    ok(target && nearV(target.point, [100, 5, 0]) && nearV(target.n, [0, 1, 0]), 'the nearest place is the top of that hole');
    ok(MR.nearest(places, [500, 500, 500], { within: MR.snapReach(s.builds.get(sc.part)) }) === null, 'dropped far from every place it does not snap');
    const j = MR.snapTo(t.asm, s.builds, s.world, sc.id, target);
    ok(j.type === 'rigid' && !j.sub && nearV(at(sc.place), [100, 5, 0]), 'snapped: joined, underside on the face');
    s = placed(t.asm);
    ok(nearV(at(s.world.get(sc.id)), [100, 5, 0]) && nearV(V.applyDir(s.world.get(sc.id), [0, 1, 0]), [0, 1, 0]), 'and it stays there');
    const sc2 = A.insertPart(t.asm, null, { pid: sc.part, place: V.translation([100, -40, 0]) });
    s = placed(t.asm);
    const left = MR.targetsFor(t.asm, s.builds, s.world, sc2.id);
    ok(left.filter((q) => q.taken).length === 1 && MR.nearest(left, [100, 6, 0], { within: 3 }) === null, 'the used place is taken; the other side is free');
    let threw = '';
    try { MR.snapTo(t.asm, s.builds, s.world, sc.id, left.find((q) => !q.taken)); } catch (e) { threw = e.message; }
    ok(/joint/.test(threw), 'a part already joined is not snapped again: ' + threw);
  }
  {
    // a bearing (6001: bore 12) onto a shaft with a shoulder
    const t = { asm: A.newAssembly('Spindle') };
    A.insertPart(t.asm, shaft('Spindle', 30, 10, 12, 25).part);
    const br = A.insertPart(t.asm, SP.makeTemplate('iso15', '6001'), { place: V.translation([60, 0, 0]) });
    let s = placed(t.asm);
    const places = MR.targetsFor(t.asm, s.builds, s.world, br.id);
    ok(places.length === 1 && nearV(places[0].point, [0, 10, 0]) && nearV(places[0].n, [0, 1, 0]), 'its one place is the shoulder of the Ø12 shaft: ' + JSON.stringify(places));
    const j = MR.snapTo(t.asm, s.builds, s.world, br.id, places[0]);
    s = placed(t.asm);
    ok(j.type === 'revolute' && nearV(at(s.world.get(br.id)), [0, 10, 0]), 'it turns on the shaft, against the shoulder');
    ok(A.interference(t.asm, s.builds, s.world, M).every((c) => c.volume < 0.5), 'without running into it');
    // a rule taken from a joint made by hand, on a part that had none
    const u = A.newAssembly('Own');
    const base = A.insertPart(u, pb.part);
    const collar = plate('Boss', 20, 20, 4, { kind: 'simple', d: 11, through: true });
    const bs = A.insertPart(u, collar.part);
    const su = placed(u);
    const a = F.faceEnd(u, su.builds, su.world, base.id, [0, 12, 0], [0, 1, 0]);
    const b = F.faceEnd(u, su.builds, su.world, bs.id, [0, 0, 0], [0, -1, 0]);
    const jj = A.addJoint(u, 'rigid', a, b);
    const s3 = placed(u);
    const rule = MR.ruleFromJoint(u, s3.builds, s3.world, jj, 'b');
    ok(rule.into === 'hole' && near(rule.dmin, 10.95) && near(rule.dmax, 11.05) && rule.joint === 'rigid', 'taken from the joint: it goes at an Ø11 hole, rigid: ' + JSON.stringify(rule));
    u.parts[bs.part].part.mate = rule;
    const other = A.insertPart(u, plate('Far', 40, 40, 6, { kind: 'simple', d: 11, through: true }).part, { place: V.translation([150, 0, 0]) });
    const copy = A.insertPart(u, null, { pid: bs.part, place: V.translation([150, 40, 0]) });
    const s4 = placed(u);
    const target = MR.nearest(MR.targetsFor(u, s4.builds, s4.world, copy.id), at(s4.world.get(copy.id)), { inst: other.id });
    ok(!!target, 'a copy finds the other Ø11 hole');
    MR.snapTo(u, s4.builds, s4.world, copy.id, target);
    ok(nearV(at(placed(u).world.get(copy.id)), [150, 6, 0]), 'and sits on it');
    ok(A.readAssembly(A.toJSON(u)).parts[bs.part].part.mate?.into === 'hole' && JSON.parse(A.toJSON(u)).version === 8, 'saved and opened with the rule');
  }

  section('ORS4.16 structural members: cope at a corner');
  {
    const W = await import(DEV + 'weldment.js');
    const frame = (section2, corner) => {
      const part = P.newPart('Frame');
      const sk = S.newSketch(); const r = S.addRect(sk, [0, 0], [500, 300]);
      const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
      P.addFeature(part, 'member', { segs: r.lines.map((l) => ({ sketch: s.id, line: l })), section: section2, corner });
      return part;
    };
    ok(W.CORNERS.join() === 'miter,butt,cope', 'three corner choices');
    const bt = K.regenerate(frame('W8X31', 'butt'), M), cp = K.regenerate(frame('W8X31', 'cope'), M);
    const info = (b) => [...b.results.values()].find((x) => x.info?.cutList || x.info?.members)?.info;
    ok(cp.mesh && cp.stats.volume > bt.stats.volume + 1000, 'on a wide-flange section a coped frame holds more steel than a butted one: the web reaches in between the flanges (' + Math.round(bt.stats.volume) + ' → ' + Math.round(cp.stats.volume) + ' mm³)');
    const ci = info(cp);
    ok(!!ci && ci.members.some((m) => m.ends.includes('fit')), 'the cut list says the coped ends are cut to fit: ' + JSON.stringify(ci?.members.map((m) => [m.length, m.ends])));
    ok(P.readPart(P.toJSON(frame('W8X31', 'cope'))).features[1].corner === 'cope', 'saved and opened');
  }
  return {};
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let pass = 0, fail = 0;
  const verbose = process.argv.includes('--verbose');
  await runOrs4FastenTests({ ok: (c, m) => { if (c) { pass++; if (verbose) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } }, section: (s) => console.log('\n== ' + s) });
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
