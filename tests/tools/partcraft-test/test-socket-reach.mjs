#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-socket-reach.mjs — 0.14 MW.121: Socket reach (socket-reach.js), mesh kernel.
 *
 * Worked by hand. An 80 × 80 × 12 plate with an Ø9 hole, an M8 hex screw seated on its top (no washer): across the flats 13,
 * head 5.3 high, so the head's top is at y = 17.3. Starting estimate: socket 1.35 × 13 + 3 = 20.55, length max(25, 20.8) = 25.
 *   - A wall whose face is 3 mm beside a flat (x = 6.5 + 3 = 9.5): the socket's radius 10.275 passes it, an Ø18 socket
 *     (radius 9) clears it by 0.5.
 *   - Swing, that wall 60 wide (z = ±30) and tall, wrench head Ø18, handle 150 × 12 square: the bar's near edge reaches x = 9.5
 *     inside |z| ≤ 30 while 30·cot θ + 6/sin θ ≥ 9.5, that is |θ| ≤ 83.4°. Every 2°: −82 … 82 blocked (83 of 180), 97 free,
 *     (97 − 1) × 2 = 192°.
 *   - Swing, one 4 × 4 post at 60 from the axis: the bar (half width 6) meets its corners while |θ| < asin(6 / 58.03) + atan(2 / 58)
 *     = 7.91°. −6 … 6 blocked (7), 173 free, 344°.
 *   - A roof 20 above the head's top: depth 20.
 *   node tools/partcraft-test/test-socket-reach.mjs   (or runSocketReachTests() from bin/test-partcraft.mjs)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeKit } from './test-ors4-fasten.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');

export async function runSocketReachTests({ ok, section, M = null }) {
  const I18N = await import(DEV + 'i18n.js');
  I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
  const K = await import(DEV + 'kernel.js'), P = await import(DEV + 'part.js'), S = await import(DEV + 'sketch.js'), A = await import(DEV + 'assembly.js');
  const R = await import(DEV + 'socket-reach.js'), F = await import(DEV + 'fastener-stack.js');
  const { addPolygon } = await import(DEV + 'sketch-tools.js');
  if (!M) { const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js')); M = await Module(); M.setup(); }
  const { plate, shaft, V } = await makeKit();
  const near = (a, b, e = 1e-3) => Math.abs(a - b) <= e;
  const nearV = (a, b, e = 1e-3) => a.every((v, k) => near(v, b[k], e));
  const placed = (asm) => { const builds = new Map(Object.entries(asm.parts).map(([pid, p]) => [pid, K.regenerate(P.readPart(p.part), M, { checkpoints: false })])); return { builds, ...A.placeAll(asm, builds) }; };

  /** The plate with an M8 screw (and nut) fastened in its hole; `more` adds parts: [part, [x, y, z]]. */
  const scene = (more = [], { washers = false } = {}) => {
    const asm = A.newAssembly('Reach');
    const base = A.insertPart(asm, plate('Plate', 80, 80, 12, { kind: 'simple', d: 9, through: true }).part);
    let st = placed(asm);
    const hole = F.holeAt(asm, st.builds, st.world, { inst: base.id, point: [8, 12, 0], normal: [0, 1, 0] });
    const plan = F.planStack(asm, st.builds, st.world, hole, { headWasher: washers, nutWasher: washers });
    F.placeStack(asm, st.builds, st.world, plan);
    const added = more.map(([part, at]) => A.insertPart(asm, part, { place: V.translation(at) }));
    st = placed(asm);
    const std = (re) => asm.instances.find((i) => re.test(asm.parts[i.part].part.stdPart?.family || ''));
    return { asm, ...st, base, added, screw: std(/iso4017/), nut: std(/iso4032/) };
  };
  const at = (s, inst, extra = {}) => R.fastenerAt(s.asm, s.builds, s.world, { inst: inst.id, ...extra });
  const go = (s, f, typed = {}, opts) => R.reach(s.asm, s.builds, s.world, f, R.toolFor(f.af, typed), opts);
  const wall = (h) => [plate('Side plate', 4, 60, h).part, [11.5, 12, 0]];

  section('MW.121: which fastener, and the starting sizes');
  const s0 = scene();
  const f = at(s0, s0.screw);
  ok(!f.error && f.from === 'standard' && f.kind === 'screw' && near(f.af, 13) && near(f.headTop, 5.3) && nearV(f.o, [0, 12, 0]) && nearV(f.n, [0, 1, 0]), 'an M8 screw from its record: 13 across, head 5.3, axis up from the seat: ' + JSON.stringify(f));
  const t0 = R.toolFor(13);
  ok(near(t0.socketD, 20.55) && t0.socketL === 25 && near(t0.extD, 12.33) && t0.extL === 75 && near(t0.headD, 41.1) && t0.headH === 12 && t0.handle === 150, 'the estimate for 13 across: ' + JSON.stringify(t0));
  ok(near(R.toolFor(13, { socketD: 18 }).headD, 36) && R.toolFor(13, { socketD: 18, headD: 18 }).headD === 18, 'what is typed wins, and the rest follows the socket');
  const fn = at(s0, s0.nut);
  ok(!fn.error && fn.kind === 'nut' && near(fn.headTop, 6.8) && nearV(fn.n, [0, -1, 0]) && nearV(fn.o, [0, 0, 0]) && !fn.notes.length, 'the nut under the plate is tried from below: ' + JSON.stringify(fn));

  section('MW.121: free, from the side, from above');
  const free = go(s0, f);
  ok(free.reaches && free.beyond && free.clearance === R.LOOK && free.swing === 360 && !free.blocks.length, 'a screw on an open plate: reaches, nothing within 100 mm, 360°: ' + JSON.stringify(free));
  const freeNut = go(s0, fn);
  ok(freeNut.reaches && freeNut.notes.some((n) => n.key === 'sreach.note.past' && n.vars.mm > 0), 'the nut too, its screw left out and how far it stands past said: ' + JSON.stringify(freeNut.notes));
  const s1 = scene([wall(30)]);
  const f1 = at(s1, s1.screw);
  const side = go(s1, f1);
  ok(!side.reaches && side.blocks.length === 1 && side.blocks[0].name === 'Side plate<1>' && side.blocks[0].depth === 0 && near(side.clearance, 9.5 - 10.275), 'a wall 3 mm beside the head is in the way of the Ø20.55 socket: ' + JSON.stringify(side));
  const slim = go(s1, f1, { socketD: 18 });
  ok(slim.reaches && near(slim.clearance, 0.5) && slim.at.where === 'socket' && slim.swing === 360, 'an Ø18 socket clears it by 0.5; the handle passes over the short wall: ' + JSON.stringify(slim));
  const s2 = scene([wall(150)]);
  const f2 = at(s2, s2.screw);
  const tall = go(s2, f2, { socketD: 18 });
  ok(!tall.reaches && tall.blocks[0].where === 'head' && near(tall.blocks[0].depth, 100), 'a tall wall meets the wrench head Ø36 at 100: ' + JSON.stringify(tall.blocks));
  const both = go(s2, f2, { socketD: 18, headD: 18 });
  ok(both.reaches && near(both.clearance, 0.5) && both.swing === 192, 'with an Ø18 wrench head: 0.5 clear and a 192° swing (worked by hand): ' + both.swing);
  const post = scene([[plate('Post', 4, 4, 150).part, [60, 12, 0]]]);
  const swung = go(post, at(post, post.screw));
  ok(swung.reaches && swung.swing === 344, 'one post 60 away: 344° (worked by hand): ' + swung.swing);
  const s3 = scene([[plate('Roof', 40, 40, 3).part, [0, 37.3, 0]]]);
  const f3 = at(s3, s3.screw);
  const roof = go(s3, f3);
  ok(!roof.reaches && roof.blocks[0].name === 'Roof<1>' && near(roof.blocks[0].depth, 20), 'a roof 20 above the head: blocked at depth 20: ' + JSON.stringify(roof.blocks));
  ok(go(s3, f3, {}, { skip: [s3.added[0].id] }).reaches, 'a part on the skip list is not tried');
  const s4 = scene([wall(30)], { washers: true });
  const w4 = go(s4, at(s4, s4.screw), { socketD: 18 });
  ok(w4.reaches && w4.blocks.length === 0 && near(w4.clearance, 0.5), 'washers under the head and nut are not obstacles: ' + JSON.stringify(w4));
  ok(go(s0, f, { socketD: 14 }).tooSmall, 'a socket narrower than the head’s corners is said to be too small');

  section('MW.121: a turned assembly, an enclosing part');
  const turned = scene([wall(30)]);
  const q = V.basisMatrix([0, 1, 0], [-1, 0, 0], [0, 0, 1], [100, 50, 20]);
  for (const [id, W] of turned.world) turned.world.set(id, V.matMul(q, W));
  const ft = at(turned, turned.screw);
  const tt = go(turned, ft, { socketD: 18 });
  ok(nearV(ft.n, [-1, 0, 0]) && tt.reaches && near(tt.clearance, 0.5), 'turned 90° and moved: the same 0.5: ' + JSON.stringify([ft.n, tt.clearance]));
  const box = scene([[plate('Block', 300, 300, 300).part, [0, -50, 0]]]);
  const enclosed = go(box, at(box, box.screw));
  ok(!enclosed.reaches && enclosed.blocks.some((b) => b.name === 'Block<1>'), 'a part that holds the whole tool is in the way');

  section('MW.121: heads and bosses on other parts');
  const boss = A.newAssembly('Boss');
  const bi = A.insertPart(boss, shaft('Knob', 40, 5, 12, 8).part);
  const sb = { asm: boss, ...placed(boss) };
  const bb = sb.builds.get(bi.part);
  const cyl = bb.faces.findIndex((x) => x.type === 'cylinder' && near(x.r, 6));
  const fb = at(sb, bi, { face: cyl, point: [6, 9, 0], normal: [1, 0, 0] });
  ok(!fb.error && fb.from === 'face' && fb.shape === 'round' && near(fb.af, 12) && near(fb.headTop, 8) && nearV(fb.o, [0, 5, 0]) && nearV(fb.n, [0, 1, 0]) && fb.notes[0].key === 'sreach.note.round', 'a round boss: Ø12, 8 high, size from the round face: ' + JSON.stringify(fb));
  const topFace = bb.faces.findIndex((x) => x.type === 'plane' && x.n[1] > 0.99 && near(x.o[1], 13));
  const fbt = at(sb, bi, { face: topFace, point: [2, 13, 1], normal: [0, 1, 0] });
  ok(!fbt.error && near(fbt.af, 12) && near(fbt.headTop, 8), 'the same from its flat end: ' + JSON.stringify(fbt));
  ok(go(sb, fb).reaches, 'and it is checked: reaches');
  const hexPart = plate('Hex', 40, 40, 5);
  const hs = S.newSketch(); addPolygon(hs, [0, 0], [10 / Math.sqrt(3), 0], 6);
  const sk = P.addFeature(hexPart.part, 'sketch', { plane: { kind: 'face', feature: hexPart.e, face: 'end' }, sketch: hs });
  P.addFeature(hexPart.part, 'extrude', { sketch: sk.id, depth: 7 });
  const hex = A.newAssembly('Hex');
  const hi = A.insertPart(hex, hexPart.part);
  const sh = { asm: hex, ...placed(hex) };
  const hb = sh.builds.get(hi.part);
  const hexTop = hb.faces.findIndex((x) => x.type === 'plane' && x.n[1] > 0.99 && near(x.o[1], 12));
  const fh = at(sh, hi, { face: hexTop, point: [0, 12, 0], normal: [0, 1, 0] });
  ok(!fh.error && fh.shape === 'hex' && near(fh.af, 10) && near(fh.headTop, 7), 'a six-sided prism from its top: 10 across the flats, 7 high: ' + JSON.stringify(fh));
  const flat = hb.faces.findIndex((x) => x.type === 'plane' && Math.abs(x.n[1]) < 0.01 && Math.hypot(...x.o.filter((_, k) => k !== 1)) < 8);
  const fhs = at(sh, hi, { face: flat, point: hb.faces[flat].at || hb.faces[flat].o, normal: hb.faces[flat].n });
  ok(!fhs.error && near(fhs.af, 10) && near(fhs.headTop, 7), 'and from one of its sides: ' + JSON.stringify(fhs));
  const slab = hb.faces.findIndex((x) => x.type === 'plane' && x.n[1] < -0.99);
  ok(at(sh, hi, { face: slab, point: [1, 0, 1], normal: [0, -1, 0] }).error === 'sreach.err.shape', 'a rectangle face is refused');

  section('MW.121: all standard fasteners and the CSV');
  const s5 = scene([wall(30)]);
  const before = A.toJSON(s5.asm);
  const rows = R.reachMany(s5.asm, s5.builds, s5.world, null, null);
  ok(rows.length === 2 && rows.every((r) => r.result) && !rows[0].result.reaches !== !rows[1].result.reaches, 'one row per screw and nut; the wall stops the screw side only: ' + JSON.stringify(rows.map((r) => [r.name, r.result.reaches])));
  ok(A.toJSON(s5.asm) === before, 'the assembly is not changed');
  const words = { head: ['Fastener', 'AF', 'Result', 'In the way', 'Clearance', 'Swing', 'Socket'], yes: 'Reaches', no: 'No', more: (n) => 'more than ' + n, unknown: (k) => k };
  const csv = R.reachCsv(rows, words).trim().split('\r\n');
  ok(csv.length === 3 && csv[1].startsWith('ISO 4017') && csv[1].includes(',No,Side plate<1>,,,20.55') && csv[2].includes(',Reaches,,more than 100,360,20.55'), 'the CSV has the same lines: ' + JSON.stringify(csv));
  ok(R.reachCsv([{ name: '=cmd', error: 'x' }], words).includes("'=cmd"), 'a name that looks like a formula is quoted');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let bad = 0, n = 0;
  const verbose = process.argv.includes('--verbose');
  await runSocketReachTests({ ok: (c, m) => { n++; if (!c) { bad++; console.log('  FAIL ' + m); } else if (verbose) console.log('  ok   ' + m); }, section: (s) => console.log('\n== ' + s) });
  console.log(`\n${n - bad} of ${n} checks passed`);
  process.exit(bad ? 1 : 0);
}
