#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-edge-profile.mjs — the Edge profile (0.15 MW.335): the bit outlines, the router bits kept with the tool library, and the
 * feature on the mesh kernel (volumes against the closed form, miters, depth, refusals, the file). node tools/partcraft-test/test-edge-profile.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
let pass = 0, bad = 0;
const ok = (c, m) => { if (c) { pass++; if (process.argv.includes('--verbose')) console.log('  ok   ' + m); } else { bad++; console.log('  FAIL ' + m); } };
const near = (a, b, t) => Math.abs(a - b) <= t;
const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const E = await import(DEV + 'edgeprofile.js'), P = await import(DEV + 'part.js'), S = await import(DEV + 'sketch.js'), K = await import(DEV + 'kernel.js');
const T = await import(DEV + 'cam-tools.js'), BR = await import(DEV + 'brep.js');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();

// ---- outlines
const A = (k, s) => E.areaOf(E.outlineOf(k, s, 256));
ok(near(A('roundover', { r: 6 }), 36 - Math.PI * 9, 0.01), 'roundover = corner minus quarter disc');
ok(near(A('cove', { r: 6 }), Math.PI * 9, 0.01), 'cove = quarter disc');
ok(near(A('ogee', { r1: 3, r2: 3 }), 18, 0.01) && near(A('romanogee', { r1: 3, r2: 3 }), 18, 0.01), 'ogee and Roman ogee = half their square');
ok(A('rabbet', { w: 10, d: 6 }) === 60, 'rabbet 10 x 6');
ok(near(A('chamfer', { a: 45, h: 4 }), 8, 1e-9) && near(A('chamfer', { a: 30, h: 6 }), 18 * Math.tan(Math.PI / 6), 1e-9), 'chamfers');
ok(near(A('vgroove', { a: 90, d: 4 }), 8, 1e-9), 'V-groove 90° x 4');
ok(near(A('bead', { r: 4, s: 2 }), 36 - Math.PI * 4 - 0, 0.01) || near(A('bead', { r: 4, s: 2 }), (2 * 6 + 2 * 4) + (16 - 4 * Math.PI), 0.01), 'bead area');
for (const b of E.starterBits()) {
  const l = E.cuttingLine(b), o = E.cutRegion(b).poly;
  const xs = o.map((p) => p[0]), ys = o.map((p) => p[1]);
  ok(near(Math.max(...xs), l.W, 1e-9) && near(Math.max(...ys), l.H, 1e-9) && Math.min(...xs) > -1e-9 && Math.min(...ys) > -1e-9 && E.areaOf(o) > 0, b.kind + ': closed outline of the right size');
  ok(l.pieces.every((p, i) => !i || Math.hypot(p.a[0] - l.pieces[i - 1].b[0], p.a[1] - l.pieces[i - 1].b[1]) < 1e-9), b.kind + ': the pieces join');
}
const half = E.cutRegion({ kind: 'roundover', r: 6 }, 3, 64);
ok(near(half.side, 3, 1e-12) && near(half.top, 6 - Math.sqrt(36 - 9), 0.01), 'round-over at half depth: 3 down the side, ' + half.top.toFixed(3) + ' across the face');
for (const [k, s] of [['rabbet', { w: 0, d: 1 }], ['roundover', { r: -2 }], ['bogus', {}], ['ogee', { r1: 3 }], ['bead', { r: 3, s: 0 }]]) { let t = false; try { E.outlineOf(k, s); } catch { t = true; } ok(t, 'refused ' + k); }
ok(E.bitName({ kind: 'roundover', r: 6 }) === 'Round-over 6' && E.bitName({ kind: 'rabbet', w: 10, d: 6 }) === 'Rabbet 10 × 6', 'auto names');

// ---- the library
const mem = () => { const o = {}; return { getItem: (k) => (k in o ? o[k] : null), setItem: (k, v) => { o[k] = v; } }; };
const st = mem();
ok(E.savedBits(st).length === E.starterBits().length && E.ownBits(st).length === 0, 'the starting list before anything is saved');
const mine = [...E.savedBits(st), { id: 'mine1', kind: 'roundover', name: 'My 8', r: 8, s: 0, shank: 12 }];
ok(E.storeBits(mine, st) && E.savedBits(st).at(-1).name === 'My 8' && E.savedBits(st).at(-1).shank === 12, 'a bit of one’s own is kept');
const tools = T.starterLibrary();
const v1 = T.exportLibrary(tools), v2 = E.libraryWithBits(v1, E.ownBits(st));
ok(JSON.parse(v1).version === 1 && E.libraryWithBits(v1, []) === v1 && JSON.parse(v2).version === 2, 'version 2 only with router bits');
ok(T.readLibrary(v2).length === tools.length && T.readLibrary(v1).length === tools.length, 'this build reads the milling tools of both versions');
ok(E.readBits(v2).length === mine.length && E.readBits(v1).length === 0, 'bits come back from a version 2 file');
const st2 = mem();
ok(E.importBits(v2, st2) === 1 && E.savedBits(st2).at(-1).name === 'My 8', 'import adds only the new bit');

// ---- the feature
const prism = (pts, depth) => {
  const part = P.newPart('Board'), sk = S.newSketch();
  const ids = pts.map(([x, y]) => S.addPoint(sk, x, y));
  ids.forEach((id, i) => S.addLine(sk, id, ids[(i + 1) % ids.length]));
  const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
  P.addFeature(part, 'extrude', { sketch: s.id, depth });
  return part;
};
const board = (L = 200) => prism([[0, 0], [L, 0], [L, 100], [0, 100]], 18);
const edgesAt = (r, y) => r.edges.filter((e) => e.type === 'line' && near(e.a[1], y, 1e-4) && near(e.b[1], y, 1e-4));
const add = (part, edges, bit, more = {}) => P.addFeature(part, 'edgeprofile', { edges: edges.map(BR.edgeRef), bit: { name: '', ...bit }, ...more });
const VOL = 200 * 100 * 18;
const build = (part) => K.regenerate(part, M);

const base = build(board());
ok(near(base.stats.volume, VOL, 1e-3) && edgesAt(base, 18).length === 4, 'board 200 × 100 × 18, four top edges');
const quarter = 16;   // resolution 64
const expected = (bit, len, perims, miters, depth = 0) => { const p = E.cutRegion(bit, depth, quarter).poly, a = E.areaOf(p); return a * len - 2 * miters * a * E.centroidX(p); };

// one edge
{
  const part = board(), long = edgesAt(base, 18).find((e) => near(e.len, 200, 1e-4));
  const f = add(part, [long], { kind: 'roundover', r: 6 });
  const r = build(part), res = r.results.get(f.id);
  const removed = VOL - r.stats.volume;
  ok(res.status === 'ok' && near(removed, (36 - Math.PI * 9) * 200, 12), `round-over on one edge removes the corner less a quarter disc × length: ${removed.toFixed(3)} (${res.message || ''})`);
  ok(near(removed, expected({ kind: 'roundover', r: 6 }, 200, 1, 0), 0.05), 'and exactly the drawn outline × length');
  ok(r.faces.some((x) => x.name?.startsWith(f.id + '.blend:') && x.type === 'cylinder' && near(x.r, 6, 1e-6)), 'the round face is named, radius 6');
}
// four edges, mitered; every kind
for (const bit of E.starterBits()) {
  const part = board(), f = add(part, edgesAt(base, 18), E.cleanBit(bit));
  const r = build(part), res = r.results.get(f.id);
  const removed = VOL - r.stats.volume, want = expected(bit, 600, 4, 4);
  ok(res.status === 'ok' && near(removed, want, Math.max(0.05, want * 2e-4)), `four top edges, ${E.bitName(bit)}: removed ${removed.toFixed(2)} of ${want.toFixed(2)} (${res.message || ''})`);
}
// nothing of the old corners stays behind (a paper-thin fin at a miter has no volume, so the sums above cannot see it)
for (const [bit, more] of [[{ kind: 'roundover', r: 6 }, {}], [{ kind: 'roundover', r: 8 }, {}], [{ kind: 'ogee', r1: 4, r2: 4 }, {}], [{ kind: 'roundover', r: 6 }, { depth: 3 }]]) {
  const part = board(); add(part, edgesAt(base, 18), bit, more);
  const at = build(part).mesh.positions;
  let left = 0;
  for (let i = 0; i < at.length; i += 3) if (at[i + 1] > 17.9 && (Math.min(at[i], 200 - at[i]) < 0.5 || Math.min(-at[i + 2], 100 + at[i + 2]) < 0.5)) left++;
  ok(!left, `no fin left at the corners: ${bit.kind} ${bit.r || ''} ${more.depth ? 'depth ' + more.depth : ''} (${left} points)`);
}
// half depth, rabbet on a bottom edge, flip, deeper than the bit
{
  const part = board(), f = add(part, edgesAt(base, 18), { kind: 'roundover', r: 6 }, { depth: 3 });
  const r = build(part);
  ok(r.results.get(f.id).status === 'ok' && near(VOL - r.stats.volume, expected({ kind: 'roundover', r: 6 }, 600, 4, 4, 3), 0.1), 'half depth');
  const p2 = board(), long = edgesAt(base, 0).find((e) => near(e.len, 200, 1e-4));
  const g = add(p2, [long], { kind: 'rabbet', w: 10, d: 6 });
  let r2 = build(p2);
  ok(r2.results.get(g.id).status === 'ok' && near(VOL - r2.stats.volume, 10 * 6 * 200, 0.01), 'rabbet 10 × 6 on a bottom edge');
  ok(r2.faces.some((x) => x.type === 'plane' && near(x.n[1], -1, 1e-6) && near(x.area, 200 * 90, 0.1)), 'the base of the rabbet is the big face: it is 10 narrower');
  g.flip = true; r2 = build(p2);
  ok(r2.results.get(g.id).status === 'ok' && r2.faces.some((x) => x.type === 'plane' && near(x.n[1], -1, 1e-6) && near(x.area, 200 * 94, 0.1)), 'flip: the base is the side face, 6 off the bottom');
  const p3 = board(), h = add(p3, [edgesAt(base, 18).find((e) => near(e.len, 200, 1e-4))], { kind: 'roundover', r: 6 }, { depth: 9 });
  const r3 = build(p3);
  ok(r3.results.get(h.id).status === 'ok' && near(VOL - r3.stats.volume, expected({ kind: 'roundover', r: 6 }, 200, 1, 0, 9), 0.1) && near(expected({ kind: 'roundover', r: 6 }, 200, 1, 0, 9), (36 - Math.PI * 9 + 18) * 200, 12), 'deeper than the bit: a step on the face');
}
// an inside corner of an L-shaped board: all six top edges, five outside miters and one inside
{
  const part = prism([[0, 0], [100, 0], [100, 40], [40, 40], [40, 100], [0, 100]], 18);
  const b0 = build(part);
  const f = add(part, edgesAt(b0, 18), { kind: 'roundover', r: 6 });
  const r = build(part), res = r.results.get(f.id);
  const want = expected({ kind: 'roundover', r: 6 }, 400, 6, 5 - 1);
  ok(res.status === 'ok' && near(b0.stats.volume - r.stats.volume, want, 0.1), `L-shaped board, six edges mitered (${(b0.stats.volume - r.stats.volume).toFixed(3)} of ${want.toFixed(3)}) ${res.message || ''}`);
}
// refusals, naming the edge
{
  const run = (bit, edges, more) => { const part = board(), f = add(part, edges, bit, more); return build(part).results.get(f.id); };
  const long = edgesAt(base, 18).find((e) => near(e.len, 200, 1e-4));
  let res = run({ kind: 'roundover', r: 20 }, [long]);
  ok(res.status === 'error' && /Edge 1/.test(res.message) && /20/.test(res.message) && /18/.test(res.message), 'a bit taller than the side face: ' + res.message);
  res = run({ kind: 'rabbet', w: 150, d: 3 }, [long]);
  ok(res.status === 'error' && /Edge 1/.test(res.message) && /150/.test(res.message), 'a bit wider than the face: ' + res.message);
  res = run({ kind: 'roundover', r: 6 }, []);
  ok(res.status === 'error', 'no edges');
  const cyl = P.newPart('Disc'), sk = S.newSketch();
  S.addCircle(sk, S.addPoint(sk, 0, 0), 30);
  const s = P.addFeature(cyl, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
  P.addFeature(cyl, 'extrude', { sketch: s.id, depth: 10 });
  const rim = build(cyl).edges.find((e) => e.type === 'circle');
  const g = add(cyl, [rim], { kind: 'roundover', r: 3 });
  res = build(cyl).results.get(g.id);
  ok(res.status === 'error' && /curved/.test(res.message), 'a round rim: ' + res.message);
  const L = prism([[0, 0], [100, 0], [100, 40], [40, 40], [40, 100], [0, 100]], 18);
  const inner = build(L).edges.find((e) => e.type === 'line' && near(e.len, 18, 1e-4) && near(e.a[0], 40, 1e-4) && near(e.a[2], -40, 1e-4));
  const h = add(L, [inner], { kind: 'cove', r: 3 });
  res = build(L).results.get(h.id);
  ok(res.status === 'error' && /inside corner/.test(res.message), 'an inside edge: ' + res.message);
}
// follows the board, the file, parameters
{
  const part = board(), f = add(part, edgesAt(base, 18), { kind: 'ogee', r1: 4, r2: 4, s: 0 });
  build(part);
  part.features[0].sketch.entities.filter((e) => e.type === 'point' && near(e.x, 200, 1e-9)).forEach((e) => { e.x = 300; });
  const r = build(part), want = expected({ kind: 'ogee', r1: 4, r2: 4 }, 800, 4, 4);
  ok(r.results.get(f.id).status === 'ok' && near(300 * 100 * 18 - r.stats.volume, want, 0.2), 'a longer board: the profile follows');
  const json = P.toJSON(part), back = P.readPart(JSON.parse(json));
  ok(JSON.parse(json).version === 116 && near(build(back).stats.volume, r.stats.volume, 1e-6), 'saved and opened again, file version 116 (the first that knows the step)');
  const broken = JSON.parse(json); broken.features.at(-1).bit.r1 = -1;
  let threw = false; try { P.readPart(broken); } catch { threw = true; }
  ok(threw, 'a file with a bad bit is refused');
}

// ---- 0.16 MW.1112 Outward: a foot or brim added along the picked edges
{
  const BOXV = 60 * 40 * 30, bx = () => prism([[0, 0], [60, 0], [60, 40], [0, 40]], 30), b0 = build(bx());
  const closedMesh = (mesh) => { const I = mesh.indices, use = new Map(); for (let i = 0; i < I.length; i += 3) for (let k = 0; k < 3; k++) { const a = I[i + k], b = I[i + (k + 1) % 3], key = a < b ? a + ',' + b : b + ',' + a; const u = use.get(key) || [0, 0]; u[a < b ? 0 : 1]++; use.set(key, u); } return [...use.values()].every(([x, y]) => x === 1 && y === 1); };
  const box3 = (mesh) => { const P3 = mesh.positions, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < P3.length; i += 3) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], P3[i + k]); hi[k] = Math.max(hi[k], P3[i + k]); } return [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]]; };
  const sec = (bit) => { const o = E.outwardShape(bit, 256), a = Math.abs(E.areaOf(o.poly)); return { a, c: Math.abs(E.centroidX(o.poly)) }; };
  const out = (part, edges, bit, more = {}) => add(part, edges, bit, { outward: true, ...more });
  ok(near(b0.stats.volume, BOXV, 1e-3) && edgesAt(b0, 0).length === 4 && edgesAt(b0, 30).length === 4, 'box 60 x 40 x 30, four bottom and four top edges');
  for (const [bit, label] of [[{ kind: 'cove', r: 5 }, 'Cove 5'], [{ kind: 'chamfer', a: 45, h: 5 }, 'Wedge 5 at 45']]) {
    for (const [y, where] of [[0, 'bottom (a foot)'], [30, 'top (a brim)']]) {
      const part = bx(), f = out(part, edgesAt(b0, y), bit), r = build(part), res = r.results.get(f.id), q = sec(bit);
      const want = q.a * (200 + 8 * q.c), got = r.stats.volume - BOXV;
      ok(res.status === 'ok' && near(got, want, 0.01 * want), `${label} on the four ${where} edges: added ${got.toFixed(2)} of ${want.toFixed(2)} (${res.message || ''})`);
      const [bw, bh, bd] = box3(r.mesh);
      ok(near(bw, 70, 0.02) && near(bd, 50, 0.02) && near(bh, 30, 0.02) && closedMesh(r.mesh), `${label} ${where}: 70 x 50 x 30 and one closed solid`);
      ok(r.faces.some((x) => x.type === 'plane' && near(Math.abs(x.n[1]), 1, 1e-6) && near(x.area, 70 * 50, 1) && x.name === r.faces.find((z) => z.type === 'plane' && near(z.n[1], y ? 1 : -1, 1e-6) && z.area > 3000)?.name), `${label} ${where}: the base face grew to 70 x 50 and keeps one name`);
      if (bit.kind === 'cove') ok(r.faces.some((x) => x.name?.startsWith(f.id + '.blend:') && x.type === 'cylinder' && near(x.r, 5, 1e-6)), 'the cove face is named, radius 5');
      else ok(r.faces.some((x) => x.name?.startsWith(f.id + '.bevel:') && x.type === 'plane'), 'the slope face is named');
    }
  }
  // the slope is 45 degrees: a section through the foot's middle (x = 30): the wedge face's normal
  {
    const part = bx(), f = out(part, edgesAt(b0, 0), { kind: 'chamfer', a: 45, h: 5 }), r = build(part);
    const sl = r.faces.find((x) => x.name?.startsWith(f.id + '.bevel:'));
    ok(sl && near(Math.abs(sl.n[1]), Math.SQRT1_2, 1e-6), 'wedge: the slope leans 45 degrees');
  }
  // one edge only: the ends are square
  {
    const part = bx(), long = edgesAt(b0, 0).find((e) => near(e.len, 60, 1e-4)), f = out(part, [long], { kind: 'cove', r: 5 }), r = build(part), q = sec({ kind: 'cove', r: 5 });
    ok(r.results.get(f.id).status === 'ok' && near(r.stats.volume - BOXV, q.a * 60, 0.01 * q.a * 60) && closedMesh(r.mesh), 'one edge alone: the foot is its section x its length (ends square)');
  }
  // two edges meeting at an outside corner: mitered
  {
    const part = bx(), es = edgesAt(b0, 0), long = es.find((e) => near(e.len, 60, 1e-4)), short = es.find((e) => near(e.len, 40, 1e-4) && (V3(e.a, long.a) || V3(e.a, long.b) || V3(e.b, long.a) || V3(e.b, long.b)));
    const f = out(part, [long, short], { kind: 'cove', r: 5 }), r = build(part), q = sec({ kind: 'cove', r: 5 });
    const want = q.a * (100 + 2 * q.c);
    ok(r.results.get(f.id).status === 'ok' && near(r.stats.volume - BOXV, want, 0.01 * want) && closedMesh(r.mesh), `two edges at an outside corner: ${(r.stats.volume - BOXV).toFixed(2)} of ${want.toFixed(2)}`);
  }
  // flip: a collar on the wall
  {
    const part = bx(), f = out(part, edgesAt(b0, 0), { kind: 'cove', r: 5 }, { flip: true }), r = build(part);
    ok(r.results.get(f.id).status === 'ok' && r.stats.volume > BOXV + 100 && closedMesh(r.mesh) && !near(box3(r.mesh)[1], 30, 0.5), 'flip: the other face is the base, the part grows the other way');
  }
  // an L-shaped block: five outside corners and one inside
  {
    const part = prism([[0, 0], [100, 0], [100, 40], [40, 40], [40, 100], [0, 100]], 18), l0 = build(part), LV = l0.stats.volume;
    const f = out(part, edgesAt(l0, 0), { kind: 'cove', r: 4 }), r = build(part), q = sec({ kind: 'cove', r: 4 }), want = q.a * (400 + 8 * q.c);
    ok(r.results.get(f.id).status === 'ok' && near(r.stats.volume - LV, want, 0.012 * want) && closedMesh(r.mesh), `L block, six bottom edges (one inside corner): ${(r.stats.volume - LV).toFixed(2)} of ${want.toFixed(2)}`);
    // the concave vertical edge refuses Outward, in words that point to Fillet
    const inside = l0.edges.find((e) => e.type === 'line' && near(e.len, 18, 1e-4) && near(e.a[0], 40, 1e-4) && near(Math.abs(e.a[2]), 40, 1e-4));
    const p2 = prism([[0, 0], [100, 0], [100, 40], [40, 40], [40, 100], [0, 100]], 18), g = out(p2, [inside], { kind: 'cove', r: 4 }), r2 = build(p2), m = r2.results.get(g.id);
    ok(m.status === 'error' && /Use Fillet/.test(m.message), 'an inside edge with Outward is refused, pointing to Fillet: ' + m.message);
  }
  // a shape that is not Cove or Wedge, a bad flag
  {
    const part = bx(), f = out(part, edgesAt(b0, 0), { kind: 'cove', r: 5 });
    f.bit = { name: '', kind: 'roundover', r: 5, s: 0 };
    const r = build(part);
    ok(r.results.get(f.id).status === 'error' && /Cove or a Wedge/.test(r.results.get(f.id).message), 'Outward on a round-over is refused in words: ' + r.results.get(f.id).message);
    const json = JSON.parse(P.toJSON(part)); let threw = false; try { P.readPart(json); } catch { threw = true; }
    ok(threw, 'a file with Outward on a round-over is refused');
  }
  // the file
  {
    const part = bx(), f = out(part, edgesAt(b0, 0), { kind: 'cove', r: 5 }), r = build(part), json = P.toJSON(part), back = P.readPart(JSON.parse(json));
    ok(JSON.parse(json).version === 153 && back.features.at(-1).outward === true && near(build(back).stats.volume, r.stats.volume, 1e-6), 'saved and opened again: version 153 (an older PartCraft would cut), same volume');
    const cut = bx(); add(cut, edgesAt(b0, 0), { kind: 'cove', r: 5 });
    ok(JSON.parse(P.toJSON(cut)).version === 116 && !/outward/.test(P.toJSON(cut)), 'a step without Outward still writes version 116 and no key');
    const c = build(cut);
    ok(near(BOXV - c.stats.volume, sec({ kind: 'cove', r: 5 }).a * 0 + E.areaOf(E.outlineOf('cove', { r: 5 }, 16)) * 200 - 8 * E.areaOf(E.outlineOf('cove', { r: 5 }, 16)) * E.centroidX(E.outlineOf('cove', { r: 5 }, 16)), 0.1), 'the cut Cove is unchanged');
    // the radius typed as 8: the foot grows to 76 x 56
    f.bit.r = 8; const r8 = build(part), [w8, , d8] = box3(r8.mesh);
    ok(r8.results.get(f.id).status === 'ok' && near(w8, 76, 0.02) && near(d8, 56, 0.02), `Cove 8 rebuilds the foot at ${w8.toFixed(2)} x ${d8.toFixed(2)}`);
  }
}
{
  // a negative Fillet radius or Chamfer distance names where the outward one is
  const part = prism([[0, 0], [60, 0], [60, 40], [0, 40]], 30), b = build(part), e = edgesAt(b, 0)[0];
  for (const [type, key] of [['fillet', 'r'], ['chamfer', 'd']]) {
    const f = P.addFeature(part, type, { edges: [BR.edgeRef(e)], [key]: 2 }); f[key] = -2;
    const m = build(part).results.get(f.id);
    ok(m.status === 'error' && /Edge profile › Outward/.test(m.message) && /more than zero/.test(m.message), `${type} with ${key} -2: ${m.message}`);
    part.features.pop();
  }
}
function V3(p, q) { return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 1e-4; }
console.log(bad ? `edge-profile: ${bad} failed, ${pass} passed` : `edge-profile: all ${pass} passed`);
process.exit(bad ? 1 : 0);
