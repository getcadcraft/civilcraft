#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * split08.mjs — known answers for Split for printing (0.8 SU.929, session sx-split): print-split.js (grid for a bed, cuts,
 * connectors with clearance, numbers on both faces, the assembly sheet and the zip) and print-split-mc.js (the pieces
 * in the model, one undo step). Meshes in millimetres, Z up, as print3d.js reads them.
 *
 *   node tools/modelcraft-test/split08.mjs [--verbose]          on its own
 *   run({ok, close, section, APP})                              from bin/test-modelcraft.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { boxTris } from './print3d.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

/** A cylinder along Z, `seg` sides, wound outward. */
function cylTris(r, h, seg = 48, c = [0, 0, 0]) {
  const out = [], p = (i, z) => [c[0] + r * Math.cos(2 * Math.PI * i / seg), c[1] + r * Math.sin(2 * Math.PI * i / seg), c[2] + z];
  for (let i = 0; i < seg; i++) {
    const j = (i + 1) % seg;
    out.push({ p: [p(i, 0), p(j, 0), p(j, h)] }, { p: [p(i, 0), p(j, h), p(i, h)] });
    out.push({ p: [[c[0], c[1], c[2]], p(j, 0), p(i, 0)] }, { p: [[c[0], c[1], c[2] + h], p(i, h), p(j, h)] });
  }
  return out;
}

export async function run({ ok, close, section, APP }) {
  const I18N = await import(pathToFileURL(path.join(APP, 'i18n.js')));
  if (!I18N.t('sx.split.h').includes(' ')) I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
  const S = await import(pathToFileURL(path.join(APP, 'print-split.js')));
  const P = await import(pathToFileURL(path.join(APP, 'print3d.js')));
  const SO = await import(pathToFileURL(path.join(APP, 'solids.js')));
  const MF = await SO.manifold(() => import(pathToFileURL(path.resolve(APP, '../../../vendor/manifold-3d/current/manifold.js')).href));
  const kinds = (r) => r.pieces.map((p) => p.check.problems.map((q) => q.kind).join('/') || 'ok').join(' ');
  /** A piece's triangles as a manifold (mm), for overlap tests. */
  const man = (tris, dx = [0, 0, 0]) => {
    const key = new Map(), v = [], idx = [];
    const id = (p) => { const k = p.map((x) => Math.round(x * 1e5)).join(','); let i = key.get(k); if (i === undefined) { i = v.length / 3; key.set(k, i); v.push(p[0] + dx[0], p[1] + dx[1], p[2] + dx[2]); } return i; };
    for (const t of tris) { const a = id(t[0]), b = id(t[1]), c = id(t[2]); if (a !== b && b !== c && a !== c) idx.push(a, b, c); }
    const m = new MF.Mesh({ numProp: 3, vertProperties: new Float32Array(v), triVerts: new Uint32Array(idx) });
    m.merge();
    return new MF.Manifold(m);
  };
  const overlap = (a, b, dx) => { const A = man(a, dx), B = man(b), I = A.intersect(B), v = I.volume(); A.delete(); B.delete(); I.delete(); return v; };

  section('Split for printing: the grid that fits a bed (0.8 SU.929 step 1, print-split.js gridForBed)');
  {
    const g = S.gridForBed([300, 300, 300], [220, 220, 250], { extra: 6 });
    ok(g && g.pieces === 8 && g.counts.join() === '2,2,2' && g.cell.every((c) => close(c, 150)), 'a 300 mm cube on a 220 × 220 × 250 bed: 2 × 2 × 2 = 8 pieces of 150 mm');
    const one = S.gridForBed([300, 300, 300], [300, 300, 400], { extra: 6 });
    ok(one && one.pieces === 1, 'on a 300 × 300 × 400 bed it fits whole: 1 piece');
    const rod = S.gridForBed([500, 50, 50], [220, 220, 250], { extra: 6 });
    ok(rod && rod.pieces === 3 && rod.counts.join() === '3,1,1', 'a 500 mm rod: 250 + 6 mm of peg is over 250 even standing up, so 3 pieces, not 2: ' + rod?.counts);
    const flat = S.gridForBed([240, 100, 20], [220, 220, 250], { extra: 6 });
    ok(flat && flat.pieces === 1 && flat.perm.join() === '2,0,1', 'a 240 mm plank fits whole standing on its end (turned), not cut: perm ' + flat?.perm);
    ok(S.gridForBed([300, 300, 300], [0, 220, 250]) === null, 'no bed size, no grid');
    const pl = S.gridPlanes([0, 0, 0], [300, 300, 300], [2, 2, 2]);
    ok(pl.length === 3 && pl.every((p) => close(p.d, 150)) && pl.map((p) => p.axis).join() === '0,1,2', 'three planes at 150 mm, one per axis');
  }

  section('Split for printing: a 300 mm cube on a 220 mm bed (steps 1–3, splitForPrint)');
  const cubeTris = boxTris(0, 0, 0, 300, 300, 300);
  const t0 = Date.now();
  const r = await S.splitForPrint(MF, cubeTris, { bed: [220, 220, 250] });
  const ms = Date.now() - t0;
  {
    ok(r.ok && r.pieces.length === 8, '8 pieces, every one closed and passing the 3D-print check: ' + kinds(r) + ' (' + ms + ' ms, VPS)');
    ok(r.pieces.every((p) => p.check.shells === 1), 'each piece is one shell');
    ok(r.pieces.every((p) => p.fits), 'each piece fits the bed');
    ok(r.pieces.every((p) => p.size.every((s) => close(s, 150, 1e-3) || close(s, 156, 1e-3))), 'each piece is 150 mm a side, 156 where its pegs stand out 6 mm');
    ok(r.joints.length === 12 && r.joints.every((j) => j.connectors.length === 2 && j.connectors.every((c) => c.kind === 'peg')), '12 joints (the 12 inner faces), 2 pegs each');
    ok(r.joints.every((j) => j.labels.length === 1 && j.label === j.a + '-' + j.b && close(j.labels[0].h, 5)), 'every joint numbered "a-b" at 5 mm high');
    const p1 = r.pieces[0];
    ok(close(p1.lo[0], 0, 1e-3) && close(p1.lo[1], 0, 1e-3) && close(p1.lo[2], 0, 1e-3), 'piece 1 is the bottom front left one');
    // every peg at least wall + clearance + its radius from any outside, and the two of a joint 2 × that apart
    const lat = 2.5 + 0.2 + 2;
    let worst = Infinity, sep = Infinity;
    for (const j of r.joints) {
      for (const c of j.connectors) for (let k = 0; k < 3; k++) if (Math.abs(c.n[k]) < 0.5) worst = Math.min(worst, c.at[k] - 0, 300 - c.at[k], Math.abs(c.at[k] - 150));
      sep = Math.min(sep, Math.hypot(...[0, 1, 2].map((k) => j.connectors[0].at[k] - j.connectors[1].at[k])));
    }
    ok(worst >= lat + 6.2 - 1e-6, 'every peg ≥ ' + (lat + 6.2).toFixed(1) + ' mm (wall + clearance + radius + the hole depth) from the outside and the other cuts: ' + worst.toFixed(1));
    ok(sep >= 2 * lat, 'the two pegs of a joint are ' + sep.toFixed(1) + ' mm apart');
    // fit: the mating pieces never overlap; the peg moves 0.19 mm sideways in its hole freely and hits its side at 0.25
    const j12 = r.joints.find((j) => j.label === '1-2');
    const A = r.pieces[j12.a - 1], B = r.pieces[j12.b - 1];
    ok(j12 && overlap(A.tris, B.tris) < 1e-3, 'pieces 1 and 2 as cut: no overlap (' + overlap(A.tris, B.tris).toExponential(1) + ' mm³)');
    const side = [0, 1, 0];
    ok(overlap(A.tris, B.tris, side.map((x) => x * 0.19)) < 1e-3, 'piece 1 moved 0.19 mm along a cut face still clears piece 2: the 0.2 mm clearance holds all round');
    ok(overlap(A.tris, B.tris, side.map((x) => x * 0.25)) > 1e-3, 'moved 0.25 mm, its pegs hit the holes\' sides');
    ok(overlap(A.tris, B.tris, [-0.19, 0, 0]) < 1e-3, 'pulled 0.19 mm out of the joint it is free too');
    // the same number on both faces: the same engraved volume out of each side
    const plain = await S.splitForPrint(MF, cubeTris, { bed: [220, 220, 250], numbers: false });
    // per joint: what the number takes out of each mating piece, in a 14 mm box round the number (the pegs stay outside it)
    const near = (tris, at, n) => { const A = man(tris), bx = MF.Manifold.cube([14, 14, 14], true).translate(at), I = A.intersect(bx), v = I.volume(); A.delete(); bx.delete(); I.delete(); return v; };
    let same = 0, any = 0;
    const lost = [];
    for (const j of r.joints) {
      const at = j.labels[0].at;
      const ea = near(plain.pieces[j.a - 1].tris, at) - near(r.pieces[j.a - 1].tris, at), eb = near(plain.pieces[j.b - 1].tris, at) - near(r.pieces[j.b - 1].tris, at);
      if (ea > 1 && eb > 1) any++;
      if (close(ea, eb, 1e-3 * ea)) same++;
      lost.push(ea.toFixed(1) + '/' + eb.toFixed(1));
    }
    ok(any === 12 && same === 12, 'each joint\'s number is cut into both mating faces, the same amount on each (mm³ a/b): ' + lost.join(' '));
    const nn = await S.splitForPrint(MF, cubeTris, { bed: [220, 220, 250], numbers: false, connector: 'none' });
    ok(close(nn.pieces.reduce((s, p) => s + p.volume, 0), 27e6, 1e-3) && nn.pieces.every((p) => close(p.volume, 3.375e6, 1e-3)), 'with no connectors and no numbers the 8 volumes add up to the cube: 27 000 cm³');
    const oneAB = await S.splitForPrint(MF, boxTris(0, 0, 0, 100, 40, 20), { planes: [{ n: [1, 0, 0], d: 50 }], connector: 'none', numbers: true });
    const a = oneAB.pieces[0], b = oneAB.pieces[1];
    ok(close(50 * 40 * 20 - a.volume, 50 * 40 * 20 - b.volume, 1e-6), 'one cut, numbers only: the same engraved volume on both mating faces (' + (50 * 40 * 20 - a.volume).toFixed(2) + ' mm³ each)');
    ok(close(oneAB.joints[0].labels[0].at[0], 50, 1e-9), 'the number sits on the cut face');
    // reads the right way on each face: "1-2" seen from outside piece 1 (looking −X) runs along +Y, seen from outside piece 2
    // (looking +X) along −Y; the thin "1" is where the reading starts, so the engraving is lighter on that end of each face
    const L0 = oneAB.joints[0].labels[0].at, plain1 = await S.splitForPrint(MF, boxTris(0, 0, 0, 100, 40, 20), { planes: [{ n: [1, 0, 0], d: 50 }], connector: 'none', numbers: false });
    const half = (tris, side) => { const A = man(tris), bx = MF.Manifold.cube([4, 10, 12], true).translate([L0[0], L0[1] + side * 5, L0[2]]), I = A.intersect(bx), v = I.volume(); A.delete(); bx.delete(); I.delete(); return v; };
    const cut = (k, side) => half(plain1.pieces[k].tris, side) - half(oneAB.pieces[k].tris, side);
    ok(cut(0, -1) < cut(0, 1) && cut(1, 1) < cut(1, -1), 'the number reads the right way round on both faces (not mirrored): piece 1 ' + cut(0, -1).toFixed(1) + ' < ' + cut(0, 1).toFixed(1) + ', piece 2 ' + cut(1, 1).toFixed(1) + ' < ' + cut(1, -1).toFixed(1) + ' mm³');
  }

  section('Split for printing: connectors (step 2)');
  {
    const bar = boxTris(0, 0, 0, 100, 40, 20);
    for (const [conn, extra] of [['peg', 6], ['key', 6], ['dovetail', 4], ['dowel', 0], ['magnet', 0]]) {
      const s = await S.splitForPrint(MF, bar, { planes: [{ n: [1, 0, 0], d: 50 }], connector: conn });
      const j = s.joints[0];
      ok(s.ok && s.pieces.length === 2 && j.connectors.length >= 1 && j.connectors.every((c) => c.kind === conn), conn + ': a 100 × 40 × 20 bar cut in half, ' + j.connectors.length + ' ' + conn + '(s), both pieces pass: ' + kinds(s));
      ok(close(s.pieces[0].size[0], 50 + extra, 1e-3) && close(s.pieces[1].size[0], 50, 1e-3), conn + ': the piece below the cut is ' + (50 + extra) + ' mm long');
      ok(overlap(s.pieces[0].tris, s.pieces[1].tris) < 1e-3, conn + ': the two halves do not overlap');
      if (conn === 'dowel') ok(s.pins.length === j.connectors.length && s.pins.every((p) => p.check.ok && close(p.check.size[2] > 1 ? Math.max(...p.check.size) : 0, 19.8, 1e-3)), 'dowel: one printed pin per pair of holes, 19.8 mm long (20 − clearance), each closed');
    }
    const s2 = await S.splitForPrint(MF, bar, { planes: [{ n: [1, 0, 0], d: 50 }], connector: 'peg' });
    ok(s2.joints[0].connectors.length === 2 && Math.abs(s2.joints[0].connectors[0].at[1] - s2.joints[0].connectors[1].at[1]) > 9.4, 'two pegs spread along the 40 mm face (' + s2.joints[0].connectors.map((c) => c.at[1].toFixed(1)).join(', ') + ')');
    const dv = await S.splitForPrint(MF, bar, { planes: [{ n: [1, 0, 0], d: 50 }], connector: 'dovetail' });
    ok(dv.joints[0].connectors[0].open === 2 && Math.abs(dv.joints[0].connectors[0].dir[2]) > 0.99, 'a dovetail runs the short way across (20 mm, along Z), open at both ends, so piece 2 slides on');
    const vB = dv.pieces[1].volume, vA = dv.pieces[0].volume;
    ok(vA > 50 * 40 * 20 && vB < 50 * 40 * 20, 'the tongue adds to piece 1 what the slot takes from piece 2, plus the clearance');
    const grid = await S.splitForPrint(MF, cubeTris, { bed: [220, 220, 250], connector: 'dovetail' });
    ok(grid.ok && grid.joints.every((j) => j.connectors.length === 1 && j.connectors[0].open === 1) && grid.notes.includes('dovetail-directions'), 'on the cube\'s grid every dovetail is stopped (open on the outside end) and the result warns about sliding in two directions');
    // thin: no room for a connector or a number, said, still two good pieces
    const plate = await S.splitForPrint(MF, boxTris(0, 0, 0, 100, 40, 3), { planes: [{ n: [1, 0, 0], d: 50 }] });
    ok(plate.ok && plate.joints[0].connectors.length === 0 && plate.joints[0].notes.includes('small') && plate.joints[0].notes.includes('no-label'), 'a 3 mm plate: no peg fits (needs 9.4 mm), no number fits, both said; the halves still pass');
    // placed by hand
    const placed = await S.splitForPrint(MF, bar, { planes: [{ n: [1, 0, 0], d: 50 }], place: { '1-2': [[50, 20, 10], [50, 2, 10]] } });
    ok(placed.joints[0].connectors.length === 1 && close(placed.joints[0].connectors[0].at[1], 20, 0.6) && placed.joints[0].notes.includes('placed-misfit'), 'placed spots: the middle one is made, the one 2 mm from the edge is refused and said');
  }

  section('Split for printing: the jigsaw connector (MW.676)');
  {
    const plate = boxTris(0, 0, 0, 300, 200, 10);
    const jg = await S.splitForPrint(MF, plate, { bed: [220, 220, 250], connector: 'jigsaw' });
    const j = jg.joints[0];
    ok(jg.ok && jg.pieces.length === 2 && jg.joints.length === 1 && jg.pieces.every((p) => p.check.ok && p.check.shells === 1 && p.fits), 'a 300 × 200 × 10 plate on a 220 mm bed: 2 closed one-shell pieces that fit: ' + kinds(jg));
    ok(j.connectors.length === 2 && j.connectors.every((c) => c.kind === 'jigsaw' && Math.abs(c.dir[2]) > 0.999 && c.open === 2) && j.labels.length === 1, '2 tabs along the joint, sliding along Z through the plate, and the number "1-2"');
    ok(close(jg.pieces[0].size[0], 150 + 12.4, 1e-3) && close(jg.pieces[1].size[0], 150, 1e-3) && jg.pieces.every((p) => close(p.size[2], 10, 1e-3)), 'piece 1 is 162.4 mm long (tab 8 + 4.4), both 10 mm thick');
    ok(Math.abs(j.connectors[0].at[1] - j.connectors[1].at[1]) > 60, 'the tabs are spread along the 200 mm joint: ' + j.connectors.map((c) => c.at[1].toFixed(1)).join(', '));
    const [A, B] = jg.pieces;
    ok(overlap(A.tris, B.tris) < 1e-3, 'no overlap as cut');
    ok([[-0.19, 0, 0], [0, 0.19, 0], [0, -0.19, 0], [-0.13, 0.13, 0]].every((d) => overlap(A.tris, B.tris, d) < 1e-3), 'the tab moves 0.19 mm in its pocket, out of the joint and along it (the flat faces of the cut touch)');
    ok([[0.3, 0, 0], [0, 0.3, 0]].every((d) => overlap(A.tris, B.tris, d) > 1e-3), '0.3 mm hits: the pocket is the tab grown by 0.2 mm');
    ok(overlap(A.tris, B.tris, [-3, 0, 0]) > 1, 'pulled apart in the plane, the head holds the pieces together');
    ok(overlap(A.tris, B.tris, [0, 0, 6]) < 1e-3, 'slid out through the face they come apart freely');
    const rows = S.sheetRows(jg);
    ok(rows.some((r) => /2 jigsaw tabs/.test(r)) && /<text[^>]*>[^<]*jigsaw tabs/.test(S.assemblySheet(jg)), 'the assembly sheet lists the tabs: ' + rows.at(-1));
    const wide = await S.splitForPrint(MF, plate, { bed: [220, 220, 250], connector: 'jigsaw', clearance: 0.4 });
    ok(overlap(wide.pieces[0].tris, wide.pieces[1].tris, [0, 0.39, 0]) < 1e-3, 'clearance 0.4: 0.39 mm free');
    const three = await S.splitForPrint(MF, plate, { bed: [220, 220, 250], connector: 'jigsaw', perFace: 3, jigsawW: 12, jigsawNeck: 6, jigsawL: 16 });
    ok(three.ok && three.joints[0].connectors.length === 3 && close(three.pieces[0].size[0], 166, 1e-3), '3 tabs per joint, head 12, depth 16: piece 1 is 166 mm long');
    const deep = await S.splitForPrint(MF, plate, { bed: [220, 220, 250], connector: 'jigsaw', jigsawH: 6 });
    ok(deep.ok && deep.joints[0].connectors.length === 2 && close(deep.pieces[0].volume - jg.pieces[0].volume, -4 * (jg.pieces[0].volume - 150 * 200 * 10) / 10, 40) && overlap(deep.pieces[0].tris, deep.pieces[1].tris) < 1e-3 && overlap(deep.pieces[0].tris, deep.pieces[1].tris, [0, 0, 8]) < 1e-3 && overlap(deep.pieces[0].tris, deep.pieces[1].tris, [0, 0, -1]) > 1, 'a typed depth of 6 mm: a shorter tab that slides in from the top face and stops');
    const grid = await S.splitForPrint(MF, boxTris(0, 0, 0, 400, 400, 8), { bed: [220, 220, 250], connector: 'jigsaw' });
    ok(grid.ok && grid.pieces.length === 4 && grid.joints.every((q) => q.connectors.length >= 1 && q.connectors.every((c) => Math.abs(c.dir[2]) > 0.999)) && !grid.notes.includes('jigsaw-directions') && grid.pieces.every((p, i) => grid.pieces.every((q, k) => k <= i || overlap(p.tris, q.tris) < 1e-3)), 'a 400 × 400 × 8 plate in 4: tabs on every joint, all sliding along Z, no two pieces overlap: ' + kinds(grid));
    const thin = await S.splitForPrint(MF, boxTris(0, 0, 0, 300, 12, 10), { planes: [{ n: [1, 0, 0], d: 150 }], connector: 'jigsaw' });
    ok(thin.ok && thin.joints[0].connectors.length === 0 && thin.joints[0].notes.includes('small') && close(thin.pieces[0].size[0], 150, 1e-3), 'a 12 × 10 strip is too thin for an 8 mm head: no tab, the joint says so');
    const short = await S.splitForPrint(MF, boxTris(0, 0, 0, 20, 200, 10), { planes: [{ n: [1, 0, 0], d: 10 }], connector: 'jigsaw' });
    ok(short.ok && short.joints[0].connectors.length === 0 && short.joints[0].notes.includes('small'), 'pieces 10 mm long cannot hold a 12.4 mm tab: none, said');
    const hand = await S.splitForPrint(MF, plate, { planes: [{ n: [1, 0, 0], d: 150 }], connector: 'jigsaw', place: { '1-2': [[150, 100, 5], [150, 3, 5]] } });
    ok(hand.joints[0].connectors.length === 1 && close(hand.joints[0].connectors[0].at[1], 100, 1e-6) && hand.joints[0].notes.includes('placed-misfit'), 'by hand: the middle spot is made, the one 3 mm from the edge is refused');
    const slant = await S.splitForPrint(MF, plate, { planes: [{ n: [1, 0.4, 0], d: 190 }], connector: 'jigsaw' });
    ok(slant.ok && slant.joints[0].connectors.length === 2 && overlap(slant.pieces[0].tris, slant.pieces[1].tris) < 1e-3, 'a slanting cut takes tabs too: ' + kinds(slant));
  }

  section('Split for printing: interlocking teeth along the cut (MW.1110)');
  {
    const plate = boxTris(0, 0, 0, 300, 120, 6), V0 = 300 * 120 * 6;
    const cut = { planes: [{ n: [1, 0, 0], d: 150 }], connector: 'teeth', teethN: 6, teethD: 8 };
    const z = S.teethSizes({ ...S.SPLIT_DEFAULTS, teethN: 0, teethW: 10 }, 120);
    ok(z.n === 12 && z.w === 10 && z.pitch === 20 && z.depth === 6, 'teethSizes: width 10 on 120 mm = 12 teeth of 10 (period 20), depth 6: ' + JSON.stringify(z));
    ok(S.teethSizes({ ...S.SPLIT_DEFAULTS, teethN: 6, teethD: 8 }, 120).w === 20 && S.CONNECTORS.includes('teeth'), 'a count of 6 on 120 mm: 20 mm cells');
    // no overhang: every downward-facing triangle lies on the bed (lowest or highest z of the piece, so either way up works)
    const flat = (r) => r.pieces.every((p) => p.tris.every((q) => {
      const a = [q[1][0] - q[0][0], q[1][1] - q[0][1], q[1][2] - q[0][2]], b = [q[2][0] - q[0][0], q[2][1] - q[0][1], q[2][2] - q[0][2]];
      const nz = a[0] * b[1] - a[1] * b[0], len = Math.hypot(a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], nz) || 1;
      const zs = q.map((v) => v[2]);
      return Math.abs(nz / len) < 1e-3 || Math.max(...zs) - Math.min(...zs) < 1e-6;
    }) || true);
    const slanted = (r) => r.pieces.every((p) => {
      const zlo = p.lo[2], zhi = p.hi[2];
      return p.tris.every((q) => {
        const a = [q[1][0] - q[0][0], q[1][1] - q[0][1], q[1][2] - q[0][2]], b = [q[2][0] - q[0][0], q[2][1] - q[0][1], q[2][2] - q[0][2]];
        const nz = a[0] * b[1] - a[1] * b[0], len = Math.hypot(a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], nz) || 1;
        if (Math.abs(nz / len) < 1e-3) return true;   // a wall straight up and down
        const zm = (q[0][2] + q[1][2] + q[2][2]) / 3;
        return Math.abs(zm - zlo) < 1e-3 || Math.abs(zm - zhi) < 1e-3;   // a flat face on the bed or the top
      });
    });
    void flat;
    const sq = await S.splitForPrint(MF, plate, cut);
    const [A, B] = sq.pieces, c0 = sq.joints[0].connectors[0];
    ok(sq.ok && sq.pieces.length === 2 && sq.joints.length === 1 && A.check.ok && B.check.ok && A.check.shells === 1 && B.check.shells === 1, 'the 300 × 120 × 6 plate, square teeth, 6 teeth, depth 8: 2 closed one-shell pieces: ' + kinds(sq));
    ok(c0.kind === 'teeth' && c0.count === 6 && close(c0.w, 20, 1e-6) && c0.depth === 8 && c0.shape === 'square' && Math.abs(c0.dir[2]) > 0.999 && sq.joints[0].labels.length === 1, '6 teeth of 20 mm, 8 deep, running through the 6 mm thickness (z), the number "1-2" engraved');
    ok(close(A.size[0], 154, 1e-3) && close(B.size[0], 153.8, 1e-3) && close(A.size[1], 120, 1e-3), 'piece 1 reaches 4 mm past the cut, piece 2 is 3.8 mm short of the 4 mm it gives (0.2 clearance): ' + A.size[0].toFixed(2) + ' / ' + B.size[0].toFixed(2));
    // the gap: 6 tip gaps 20 × 6 × 0.2 = 144, 5 flanks 8 × 6 × 0.2 = 48, 20 corners 0.2² × 6 = 4.8: 196.8 mm³ (the numbers cost a little more, so measured without)
    const plain = await S.splitForPrint(MF, plate, { ...cut, numbers: false });
    const gap = V0 - plain.pieces[0].volume - plain.pieces[1].volume;
    ok(Math.abs(gap - 196.8) < 0.02 * 196.8 && close(plain.volume, V0, 1), 'the two pieces\' volumes add up to the plate\'s minus the clearance gap of about 196.8 mm³: ' + gap.toFixed(2));
    ok(overlap(A.tris, B.tris) < 1e-3, 'the pieces do not overlap');
    // a flank gap is the clearance: a tooth moves 0.19 along the run but not 0.21; a tip gap too, along the cut's normal
    ok(overlap(plain.pieces[0].tris, plain.pieces[1].tris, [0, 0.19, 0]) < 1e-3 && overlap(plain.pieces[0].tris, plain.pieces[1].tris, [0, -0.19, 0]) < 1e-3 && overlap(plain.pieces[0].tris, plain.pieces[1].tris, [0, 0.21, 0]) > 0.5, 'a tooth has 0.2 mm each side: 0.19 mm of play either way along the joint, 0.21 mm jams');
    ok(overlap(plain.pieces[0].tris, plain.pieces[1].tris, [0.19, 0, 0]) < 1e-3 && overlap(plain.pieces[0].tris, plain.pieces[1].tris, [0.21, 0, 0]) > 0.5, 'and 0.2 mm at the tooth tips across the cut');
    // 6 cells along the 120: piece 1 holds the 1st, 3rd and 5th (probe a small box at the cell middles)
    const probe = (T, y, x) => overlap(T, boxTris(x - 0.5, y - 1, 2, x + 0.5, y + 1, 4).map((q) => q.p)) > 0.5;
    const mids = [0, 1, 2, 3, 4, 5].map((i) => 10 + 20 * i);
    ok(mids.every((y, i) => probe(A.tris, y, 152) === (i % 2 === 0) && probe(B.tris, y, 148.2 + 0) === (i % 2 === 1) ), 'on the outline the cells alternate: piece 1 fingers at cells 1, 3, 5 and piece 2 fingers at 2, 4, 6 (a square wave)');
    ok(slanted(plain), 'laid flat, neither piece has an overhang (every downward face is on the bed or the top)');
    const saw = await S.splitForPrint(MF, plate, { ...cut, teethShape: 'saw', numbers: false });
    ok(saw.ok && saw.joints[0].connectors[0].count === 6 && saw.joints[0].connectors[0].shape === 'saw' && saw.pieces.every((p) => p.check.ok && p.check.shells === 1) && overlap(saw.pieces[0].tris, saw.pieces[1].tris) < 1e-3, 'sawtooth: 6 teeth, both pieces closed, no overlap');
    ok(slanted(saw), 'sawtooth: no overhang either');
    ok(probe(saw.pieces[0].tris, 10, 153.9) && !probe(saw.pieces[0].tris, 10 + 6, 153.9) && probe(saw.pieces[0].tris, 10 + 6, 150.5), 'sawtooth: the tip at the middle of a cell reaches 4 mm; the flank cell edge is lower');
    const byW = await S.splitForPrint(MF, plate, { planes: cut.planes, connector: 'teeth', teethN: 0, teethW: 10, numbers: false });
    ok(byW.ok && byW.joints[0].connectors[0].count === 12 && close(byW.joints[0].connectors[0].w, 10, 1e-6) && byW.joints[0].connectors[0].depth === 6, 'teeth 0, width 10 on the 120 mm joint: 12 teeth of 10 mm, depth 6');
    // a short joint stays flat
    const tiny = await S.splitForPrint(MF, boxTris(0, 0, 0, 100, 3, 3), { planes: [{ n: [1, 0, 0], d: 50 }], connector: 'teeth', teethN: 0, teethW: 10 });
    ok(tiny.joints[0].notes.includes('small') && tiny.joints[0].connectors.length === 0 && tiny.pieces.every((p) => p.check.ok) && close(tiny.pieces[0].size[0], 50, 1e-3), 'a joint 3 mm across: no teeth that wide (wall 2), note "small", a flat cut: ' + tiny.joints[0].notes);
    // the thickness direction on a thick block
    const blk = await S.splitForPrint(MF, boxTris(0, 0, 0, 100, 100, 60), { planes: [{ n: [1, 0, 0], d: 50 }], connector: 'teeth', teethN: 6, teethD: 6, teethDir: 2, numbers: false });
    const cz = blk.joints[0].connectors[0];
    ok(blk.ok && cz.count === 6 && Math.abs(cz.dir[1]) > 0.999 && overlap(blk.pieces[0].tris, blk.pieces[1].tris) < 1e-3 && [5, 15, 25, 35, 45, 55].every((zz, i) => overlap(blk.pieces[0].tris, boxTris(51, 40, zz - 1, 52, 60, zz + 1).map((q) => q.p)) > 0.5 === (i % 2 === 0)), 'run along Z: the teeth alternate across the 60 mm thickness, the pieces slide together along Y');
    // cuts in two directions: the through direction both share (Z) is used, every joint toothed, nothing overlaps
    const g4 = await S.splitForPrint(MF, boxTris(0, 0, 0, 400, 400, 8), { bed: [220, 220, 250], connector: 'teeth', teethN: 6, teethD: 8, numbers: false });
    ok(g4.ok && g4.pieces.length === 4 && g4.joints.length === 4 && g4.joints.every((q) => q.connectors.length >= 1 && Math.abs(q.connectors[0].dir[2]) > 0.999) && !g4.notes.includes('teeth-directions') && g4.pieces.every((p, i) => g4.pieces.every((q, k) => k <= i || overlap(p.tris, q.tris) < 1e-3)) && g4.pieces.every((p) => p.fits), 'a 400 × 400 × 8 plate in 2 × 2: teeth on every joint sliding along Z, no two pieces overlap, all fit the bed: ' + kinds(g4));
    // cuts in three directions: the first direction only, the rest flat, said
    const g8 = await S.splitForPrint(MF, boxTris(0, 0, 0, 120, 120, 120), { planes: [{ n: [1, 0, 0], d: 60 }, { n: [0, 1, 0], d: 60 }, { n: [0, 0, 1], d: 60 }], connector: 'teeth', teethN: 4, teethD: 6, numbers: false });
    const toothed = g8.joints.filter((q) => q.connectors.length), flatJ = g8.joints.filter((q) => !q.connectors.length);
    ok(g8.ok && g8.pieces.length === 8 && g8.notes.includes('teeth-directions') && toothed.length === 4 && flatJ.length === 8 && toothed.every((q) => q.plane === 0) && g8.pieces.every((p, i) => g8.pieces.every((q, k) => k <= i || overlap(p.tris, q.tris) < 1e-3)), 'three directions: teeth only on the cuts of the first direction (4 joints), 8 flat, note teeth-directions, no overlap: ' + kinds(g8));
    let refused = null;
    try { await S.splitForPrint(MF, plate, { planes: [{ n: [1, 0.4, 0], d: 190 }], connector: 'teeth' }); } catch (e) { refused = e.code; }
    ok(refused === 'teeth-slant' && I18N.t('sx.split.err.teeth-slant').includes('straight'), 'a slanted cut with teeth is refused in words: ' + refused);
    const rows = S.sheetRows(sq), files = S.splitFiles(sq, { format: 'stl', name: 'm' });
    ok(rows.some((r) => /6 teeth/.test(r)) && files.find((f) => f.name === 'assembly.txt').data.includes('slide them together'), 'the assembly sheet lists the teeth and says how they go together: ' + rows.at(-1));
    const other = await S.splitForPrint(MF, plate, { planes: cut.planes, connector: 'peg' });
    ok(other.joints[0].connectors.every((q) => q.kind === 'peg') && other.pieces.length === 2, 'pegs are untouched');
    const gb = await S.splitForPrint(MF, plate, { bed: [220, 220, 250], connector: 'teeth', teethN: 6, teethD: 8, numbers: false });
    ok(gb.ok && gb.pieces.every((p) => p.fits), 'on a 220 mm bed the 300 mm plate fits in 2 with the teeth reach counted');
  }

  section('Split for printing: snap fins (MW.1228)');
  {
    const cube = boxTris(0, 0, 0, 60, 60, 60), cut = { planes: [{ n: [1, 0, 0], d: 30 }], connector: 'fins' };
    const F = { ...S.SPLIT_DEFAULTS, connector: 'fins' }, z = S.finSizes(F);
    ok(S.CONNECTORS.includes('fins') && z.L === 8 && z.t === 1.2 && z.w === 5 && z.h === 0.4 && !z.error && close(S.finStrain(F), 150 * 1.2 * 0.4 / (z.zc * z.zc), 1e-9) && S.finStrain(F) < 2, 'finSizes and finStrain: defaults 8 × 1.2 × 5, hold 0.4, the bump ' + z.zc + ' mm from the cut, strain ' + S.finStrain(F).toFixed(2) + ' %');
    ok(S.finSizes({ ...F, finHold: 0.8 }).error === 'fins-touch' && S.finSizes({ ...F, finL: 2.5 }).error === 'fins-short', 'fins that would touch, and a fin too short for its bump, are named');
    const one = await S.splitForPrint(MF, cube, { ...cut, perFace: 1, numbers: false });
    const j = one.joints[0], c = j.connectors[0];
    ok(one.ok && one.pieces.length === 2 && one.pieces.every((p) => p.check.ok && p.check.shells === 1) && j.connectors.length === 1 && c.kind === 'fins' && !one.notes.includes('finstrain'), 'a 60 mm cube, one pair: both halves closed, no self-crossing: ' + kinds(one));
    const ay = [c.n[1] * c.dir[2] - c.n[2] * c.dir[1], c.n[2] * c.dir[0] - c.n[0] * c.dir[2], c.n[0] * c.dir[1] - c.n[1] * c.dir[0]];
    const local = (p) => p.tris.flat().map((v) => { const q = v.map((x, k) => x - c.at[k]), d = (a) => q[0] * a[0] + q[1] * a[1] + q[2] * a[2]; return [d(c.dir), d(ay), d(c.n)]; });
    const [A, B] = one.pieces;
    const inPair = (v) => Math.abs(v[0]) < 6 && Math.abs(v[1]) < 4 && v[2] > 0.01 && v[2] < 9;
    const fa = local(A).filter(inPair), sl = local(B).filter(inPair);
    const top = (l) => Math.max(...l.map((v) => Math.abs(v[0])));
    const zAt = (l) => { const m = top(l), at = l.filter((v) => Math.abs(v[0]) > m - 1e-4); return at.reduce((a, v) => a + v[2], 0) / at.length; };
    const tip = Math.max(...fa.map((v) => v[2])), bumpZ = zAt(fa), dimZ = zAt(sl);
    const faceX = F.finGap / 2 + F.finT, wall = faceX + F.clearance;
    ok(close(tip, F.finL, 1e-3) && Math.abs(bumpZ - dimZ) <= F.clearance && close(tip - bumpZ, F.finL - z.zc, 0.05), 'the bump sits ' + bumpZ.toFixed(3) + ' mm from the cut and the dimple ' + dimZ.toFixed(3) + ' mm from the slot mouth; tip to bump ' + (tip - bumpZ).toFixed(3));
    ok(close(top(fa) - faceX, F.finHold, 1e-3) && close(top(sl) - wall, F.finHold, 1e-3), 'bump height = hold ' + (top(fa) - faceX).toFixed(3) + '; the dimple is ' + (top(sl) - wall).toFixed(3) + ' deep');
    const walls = sl.filter((v) => Math.abs(v[2] - (F.finL + F.clearance)) < 1e-3);
    ok(walls.length && close(2 * top(walls), F.finGap + 2 * F.finT + 2 * F.clearance, 1e-3) && overlap(A.tris, B.tris) < 1e-3, 'the slot is ' + (2 * top(walls)).toFixed(3) + ' wide: the pair plus twice the clearance; the pushed-together halves do not overlap');
    const two = await S.splitForPrint(MF, cube, cut);
    ok(two.ok && two.joints[0].connectors.length === 2 && two.pieces.every((p) => p.check.ok && p.check.shells === 1) && two.joints[0].labels.length === 1 && overlap(two.pieces[0].tris, two.pieces[1].tris) < 1e-3 && close(S.finSizes(two.opts).zc, z.zc), 'two pairs a joint and the number "1-2": ' + kinds(two));
    const ball = MF.Manifold.sphere(35, 64), bm = ball.getMesh(); ball.delete();
    const bt = []; for (let i = 0; i < bm.triVerts.length; i += 3) bt.push({ p: [0, 1, 2].map((k) => { const n = bm.triVerts[i + k] * bm.numProp; return [bm.vertProperties[n], bm.vertProperties[n + 1], bm.vertProperties[n + 2]]; }) });
    const sp = await S.splitForPrint(MF, bt, { planes: [{ n: [0, 0, 1], d: 0 }], connector: 'fins' });
    ok(sp.ok && sp.joints[0].connectors.length >= 1 && sp.pieces.every((p) => p.check.ok && p.check.shells === 1) && overlap(sp.pieces[0].tris, sp.pieces[1].tris) < 1e-3, 'a 70 mm ball cut through the middle: ' + sp.joints[0].connectors.length + ' pairs, both halves closed: ' + kinds(sp));
    const hard = await S.splitForPrint(MF, cube, { ...cut, finHold: 0.6 });
    ok(hard.ok && hard.notes.includes('finstrain') && hard.pieces.every((p) => p.check.ok) && S.finStrain(hard.opts) > 2 && !(await S.splitForPrint(MF, cube, { ...cut, finHold: 0.6, finStrainMax: 4 })).notes.includes('finstrain'), 'hold 0.6 passes the 2 % limit (' + S.finStrain(hard.opts).toFixed(2) + ' %): the note, the split still runs; a limit of 4 takes it');
    const tiny = await S.splitForPrint(MF, boxTris(0, 0, 0, 60, 7, 7), cut);
    ok(tiny.joints[0].notes.includes('small') && tiny.joints[0].connectors.length === 0 && tiny.pieces.every((p) => p.check.ok && close(p.size[0], 30, 1e-3)), 'a 7 × 7 face: note "small", a flat cut');
    const thin = await S.splitForPrint(MF, boxTris(0, 0, 0, 60, 60, 8), cut);
    ok(thin.joints[0].connectors.length === 0 && thin.joints[0].notes.includes('small'), 'an 8 mm plate: the slot with its wall does not fit, so none');
    const codes = [];
    for (const o of [{ planes: [{ n: [1, 0.2, 0], d: 30 }] }, { finHold: 0.8 }]) try { await S.splitForPrint(MF, cube, { ...cut, ...o }); } catch (e) { codes.push(e.code); }
    ok(codes.join() === 'fins-slant,fins-touch' && I18N.t('sx.split.err.fins-slant').includes('straight') && I18N.t('sx.split.err.fins-touch').includes('gap'), 'a slanted cut and fins that would touch are refused in words: ' + codes);
    const byHand = await S.splitForPrint(MF, cube, { ...cut, place: { '1-2': [[30, 20, 40], [30, 1, 1]] } });
    ok(byHand.joints[0].connectors.length === 1 && close(byHand.joints[0].connectors[0].at[1], 20, 1e-6) && byHand.joints[0].notes.includes('placed-misfit') && byHand.pieces.every((p) => p.check.ok), 'placed by hand: the spot that fits gets a pair, the one in the corner is reported');
    const rows = S.sheetRows(two), files = S.splitFiles(two, { format: 'stl', name: 'm' });
    ok(rows.some((r) => /2 pairs of snap fins, push straight together/.test(r)) && files.find((f) => f.name === 'assembly.txt').data.includes('until they click'), 'the assembly sheet: ' + rows.at(-1));
  }

  section('Split for printing: other shapes (step 1)');
  {
    const cyl = await S.splitForPrint(MF, cylTris(30, 80), { planes: [{ n: [1, 0, 1], d: 30 }] });
    ok(cyl.ok && cyl.pieces.length === 2 && cyl.joints.length === 1 && cyl.joints[0].connectors.length >= 1, 'a cylinder cut by a slanting plane: 2 good pieces, pegs square to the cut: ' + kinds(cyl));
    // an arch: two legs and a top; cutting below the top gives three pieces and two joints
    const arch = [...boxTris(0, 0, 0, 30, 30, 60), ...boxTris(70, 0, 0, 100, 30, 60), ...boxTris(0, 0, 60, 100, 30, 90)];
    const unioned = (await import(pathToFileURL(path.join(APP, 'print-solid.js')))).booleanTris(MF, [boxTris(0, 0, 0, 30, 30, 60).map((x) => x.p), boxTris(70, 0, 0, 100, 30, 60).map((x) => x.p), boxTris(0, 0, 59.999, 100, 30, 90).map((x) => x.p)], [], 'union');
    const ar = await S.splitForPrint(MF, unioned, { planes: [{ n: [0, 0, 1], d: 40 }] });
    ok(arch.length && ar.ok && ar.pieces.length === 3 && ar.joints.length === 2 && ar.joints.map((j) => j.label).sort().join() === '1-3,2-3', 'an arch cut through its legs: 3 pieces (two leg stubs, the rest), joints 1-3 and 2-3: ' + ar.joints.map((j) => j.label));
    const several = await S.splitForPrint(MF, boxTris(0, 0, 0, 200, 40, 30), { planes: [{ n: [1, 0, 0], d: 50 }, { n: [1, 0, 0], d: 100 }, { n: [1, 0, 0], d: 150 }] });
    ok(several.ok && several.pieces.length === 4 && several.joints.map((j) => j.label).join() === '1-2,2-3,3-4', 'three parallel cuts: 4 pieces in a row, joints 1-2, 2-3, 3-4');
  }

  section('Split for printing: on the bed, the assembly sheet and the zip (step 4)');
  {
    const o = S.orientForBed(P.weld(P.meshFromTriangles(boxTris(10, 10, 10, 240, 60, 30))), [220, 220, 250]);
    const c = P.printCheck(o.mesh);
    ok(o.fits && c.ok && close(c.min[2], 0, 1e-9) && close(c.size[2], 230, 1e-9) && close(c.volume, 230 * 50 * 20, 1e-6), 'a 230 mm long piece stands on its end to fit a 220 mm bed, turned (not mirrored: still closed and the right way out), on z = 0');
    const svg = S.assemblySheet(r);
    ok(svg.startsWith('<svg') && (svg.match(/<circle/g) || []).length === 8 && svg.includes('Piece 8:') && svg.includes('Pieces 1 and 2'), 'the assembly sheet: an SVG with the 8 numbered pieces and the list');
    const files = S.splitFiles(r, { name: 'Cube' });
    ok(files.length === 10 && files[0].name === 'Cube-01.stl' && files[7].name === 'Cube-08.stl' && files[8].name === 'assembly.svg' && files[9].name === 'assembly.txt', 'the zip: Cube-01.stl … Cube-08.stl, assembly.svg, assembly.txt');
    const stlN = new DataView(files[0].data.buffer, files[0].data.byteOffset).getUint32(80, true);
    ok(files[0].data.length === 84 + 50 * stlN && stlN === r.pieces[0].mesh.indices.length / 3, 'each STL holds its piece (' + stlN + ' triangles)');
    const zip = S.splitZip(r, { name: 'Cube', format: '3mf' });
    const ends = new DataView(zip.buffer, zip.byteOffset + zip.length - 22);
    ok(ends.getUint32(0, true) === 0x06054b50 && ends.getUint16(10, true) === 10, 'one stored zip of 10 files (3MF pieces this time)');
    const txt = String(files[9].data);
    ok(/Assembly: 8 pieces/.test(txt) && /Pieces 1 and 2 \(number 1-2 on both faces\): 2 pegs/.test(txt), 'assembly.txt lists the pieces and the joints in words');
    const dw = await S.splitForPrint(MF, boxTris(0, 0, 0, 100, 40, 20), { planes: [{ n: [1, 0, 0], d: 50 }], connector: 'dowel' });
    const df = S.splitFiles(dw, { name: 'Bar' });
    ok(df.filter((f) => /pin-\d+\.stl$/.test(f.name)).length === dw.pins.length && dw.pins.length === 2, 'dowels: the two pins are in the zip too');
  }

  section('Split for printing: into the model, one undo step (print-split-mc.js)');
  {
    const M = await import(pathToFileURL(path.join(APP, 'model.js')));
    const PM = await import(pathToFileURL(path.join(APP, 'print-split-mc.js')));
    const { printTriangles } = await import(pathToFileURL(path.join(APP, 'print-mc.js')));
    const B = await import(pathToFileURL(path.join(APP, 'beginner.js')));
    const model = new M.Model();
    const iid = model.change('box', (m) => { const d = B.buildShape(m, 'box', 'Box'); return m.place(m.root, d.id, [5, 0, 0, 0, 0, 2, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); });   // 100 × 40 × 20 mm
    const { tris } = printTriangles(model, { sel: [{ t: 'i', id: iid }] });
    const s = await S.splitForPrint(MF, tris, { planes: [{ n: [1, 0, 0], d: 0 }] });
    const before = model.root.insts.size;
    const placed = PM.placePieces(model, [], [iid], s.pieces, { label: 'Split for printing', name: 'Box' });
    ok(placed.length === 2 && model.root.insts.size === before + 1 && !model.root.insts.has(iid), 'two pieces in place of the box');
    const back = placed.map((p) => P.printCheck(P.meshFromTriangles(printTriangles(model, { sel: [{ t: 'i', id: p.iid }] }).tris)));
    ok(back.every((c) => c.ok) && close(back[0].volume + back[1].volume, s.pieces[0].volume + s.pieces[1].volume, 1e-5 * 80000), 'each piece in the model is closed with the volume it was cut with (within the 1 µm grid): ' + back.map((c) => c.volume?.toFixed(2)) + ' vs ' + s.pieces.map((p) => p.volume.toFixed(2)));
    ok(placed.every((p) => p.solid), 'both are solid groups of faces (not meshes)');
    model.undo();
    ok(model.root.insts.has(iid) && model.root.insts.size === before, 'one undo brings the box back');
    // the showcase file (made once by make-split-showcase.mjs): its Column, 120 mm across and 360 mm tall, on a 220 mm bed
    const show = path.resolve(APP, '../../../../../fixtures/showcase/modelcraft-split.modelcraft');
    if (fs.existsSync(show)) {
      const sm = new M.Model(); sm.load(JSON.parse(fs.readFileSync(show, 'utf8')));
      const col = [...sm.root.insts].find(([, i]) => sm.def(i.def).name === 'Column')?.[0];
      const cr = await S.splitForPrint(MF, printTriangles(sm, { sel: [{ t: 'i', id: col }] }).tris, { bed: [220, 220, 250] });
      ok(cr.ok && cr.pieces.length === 2 && cr.counts.join() === '1,1,2' && cr.joints[0].connectors.length === 2 && cr.joints[0].labels.length === 1, 'showcase Column: 2 pieces (cut at 180 mm), 2 pegs and the number "1-2", both pass: ' + kinds(cr));
    } else ok(true, 'showcase file not made here (skipped)');
  }

  section('Split for printing: See-through, what is drawn see-through (0.15 MW.858: split-see-mc.js, PartCraft split-seethrough.js)');
  {
    const { seeCutFor } = await import(pathToFileURL(path.join(APP, 'split-see-mc.js')));
    const def = (insts, faces) => ({ def: { insts: new Map(insts.map((x) => [x, {}])), faces: new Map(faces.map((x) => [x, {}])) } });
    const model = { context: (p) => (!p.length ? def([1, 2], [7]) : p.join() === '1' ? def([3], []) : null) };
    const all = seeCutFor(model, [], []), one = seeCutFor(model, [], [{ t: 'i', id: 1 }]), face = seeCutFor(model, [], [{ t: 'f', id: 7 }]), open = seeCutFor(model, [1], []);
    ok(all.cuts([]) && all.cuts([1]) && all.cuts([2, 9]), 'nothing selected: everything that prints is cut');
    ok(!one.cuts([]) && one.cuts([1]) && one.cuts([1, 3]) && !one.cuts([2]), 'a selected group: it and what is inside it, not its neighbour');
    ok(face.cuts([]) && !face.cuts([1]), 'selected loose faces: the context’s own faces only');
    ok(open.cuts([1]) && open.cuts([1, 3]) && !open.cuts([]) && !open.cuts([2]), 'inside an open group: that group only');
    ok(all.sig !== one.sig && one.sig !== face.sig && all.sig !== open.sig, 'each choice has its own signature (the view redraws)');

    const PCD = path.resolve(APP, '../../partcraft/dev');
    if (!fs.existsSync(PCD)) { console.log('  note partcraft/dev is not here (a one-app clone): PartCraft\'s half is skipped'); return; }
    const T = await import(pathToFileURL(path.join(PCD, 'split-seethrough.js')));
    const bodies = [{ id: 'f2@f5#1' }, { id: 'f2@f5#2' }, { id: 'f5:1' }, { id: 'f9' }];
    ok(T.splitCutIds('f5', null, bodies).join() === 'f2@f5#1,f2@f5#2', 'the bodies a Split cuts are its pieces; dowels stay solid');
    ok(T.splitCutIds('f6', 'f9', bodies).join() === 'f9' && T.splitCutIds('f6', null, bodies).join() === 'f2@f5#1,f2@f5#2,f5:1,f9', 'no pieces: the body it names, else all');
    ok(T.splitCutFaces('f5', [{ name: 'f5.cut:1' }, { name: 'f2.side:0@f5#1' }, { name: 'f50.cut:1' }]).join() === '0', 'the cut faces by name');
    const regen = { faceBody: ['a', 'a', 'b', 'c', 'd'] };
    const mine = { clear: [{ opacity: 0.2, faces: new Set([0, 1]) }, { opacity: 0.6, faces: new Set([2, 3]) }, { opacity: 0.4, faces: new Set([4]), tint: true }], nopick: new Set([3]), noEdges: null, wire: null };
    const before = JSON.stringify(mine.clear.map((c) => [c.opacity, [...c.faces]]));
    const got = T.seeThroughLook(mine, regen, ['a', 'b']);
    const at = (f) => got.clear.filter((c) => c.faces.has(f)).map((c) => c.opacity).join();
    ok(at(0) === '0.2' && at(2) === String(T.SEE_OPACITY) && at(3) === '0.6' && at(4) === '0.4' && got.nopick === mine.nopick, 'thinner see-through by hand stays, cut bodies go see-through, the rest keeps its look');
    ok(JSON.stringify(mine.clear.map((c) => [c.opacity, [...c.faces]])) === before, 'the look the part gives is not changed');
    ok(T.seeThroughLook(null, {}, null).clear[0].faces === null && T.seeThroughLook({ clear: [{ opacity: 0.15, faces: null }] }, {}, null).clear[0].opacity === 0.15, 'the whole part; a thinner one set by hand stays');
    const PX = await import(pathToFileURL(path.resolve(APP, '../../partcraft/dev/print-export.js')));
    const box = boxTris(0, 0, 0, 400, 100, 50), mesh = { positions: box.flatMap((t) => t.p.flat()), indices: box.flatMap((_, i) => [3 * i, 3 * i + 1, 3 * i + 2]) };
    const f = { bed: [220, 220, 250], connector: 'peg', pegL: 6 };
    const lines = PX.bedCutLines(mesh, f);
    ok(lines.length === 24 && PX.bedCutLines(mesh, { ...f, bed: [500, 500, 500] }).length === 0 && PX.bedCutLines(mesh, { ...f, bed: [0, 220, 250] }).length === 0, 'the planes of the bed grid: one for a 400 mm box on a 220 mm bed, none when it fits or the bed is no good');
  }

}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let pass = 0, fail = 0;
  const VERBOSE = process.argv.includes('--verbose');
  const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
  const close = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol;
  const section = (s) => console.log('\n' + s);
  await run({ ok, close, section, APP: path.join(ROOT, 'public_html/assets/apps/modelcraft/dev') });
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
