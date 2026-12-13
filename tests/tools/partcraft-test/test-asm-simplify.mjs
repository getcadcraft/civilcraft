#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-asm-simplify.mjs — 0.14 MW.154: Simplified copy (asm-simplify.js) and the extra arguments of the 3MF and STEP writers.
 * Hand-made meshes with known volumes: a closed box shell (100 × 100 × 100 with an 80 mm cube hollow) holding a small cube, and a pin
 * through one wall. The cube is hidden, the hollow is filled, the size does not change; with a window in the box the cube is seen.
 *   node tools/partcraft-test/test-asm-simplify.mjs   (or runAsmSimplifyTests() from bin/test-partcraft.mjs)
 */
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');

export async function runAsmSimplifyTests({ ok, section }) {
  section('MW.154: Simplified copy (asm-simplify.js)');
  const S = await import(DEV + 'asm-simplify.js');
  const X = await import(DEV + 'export.js');
  const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
  const M = await Module(); M.setup();
  const near = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol;

  const meshOf = (man) => {
    const g = man.getMesh(), n = g.numProp, pos = new Float32Array(g.vertProperties.length / n * 3);
    for (let v = 0; v < pos.length / 3; v++) for (let c = 0; c < 3; c++) pos[v * 3 + c] = g.vertProperties[v * n + c];
    return { positions: pos, indices: Uint32Array.from(g.triVerts) };
  };
  const cube = (x0, y0, z0, dx, dy, dz) => M.Manifold.cube([dx, dy, dz]).translate([x0, y0, z0]);
  const inst = (id, name, man, color = '#336699') => ({ id, partId: 'p-' + id, name, color, ...meshOf(man) });
  const volume = (m) => {
    let v = 0;
    const P = m.positions, I = m.indices;
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
      v += (P[a] * (P[b + 1] * P[c + 2] - P[b + 2] * P[c + 1]) + P[a + 1] * (P[b + 2] * P[c] - P[b] * P[c + 2]) + P[a + 2] * (P[b] * P[c + 1] - P[b + 1] * P[c])) / 6;
    }
    return v;
  };

  // 26 directions
  ok(S.DIRECTIONS.length === 26 && S.DIRECTIONS.every((d) => near(Math.hypot(...d), 1, 1e-12)), '26 directions, each of unit length');
  ok(new Set(S.DIRECTIONS.map((d) => d.map((x) => x.toFixed(6)).join())).size === 26, 'and all different');

  const pinHole = () => M.Manifold.cylinder(40, 5, 5, 24).rotate([0, 90, 0]).translate([75, 50, 50]);   // along +X from x = 75 to 115
  const shell = cube(0, 0, 0, 100, 100, 100).subtract(cube(10, 10, 10, 80, 80, 80)).subtract(pinHole());
  const closedShell = cube(0, 0, 0, 100, 100, 100).subtract(cube(10, 10, 10, 80, 80, 80));
  const inner = cube(40, 40, 40, 10, 10, 10);
  const box = inst('box', 'Box', closedShell), small = inst('cube', 'Inner cube', inner), pin = inst('pin', 'Pin', pinHole());
  const r = S.simplify([box, small, pin]);
  ok(r.left.length === 1 && r.left[0].id === 'cube' && r.left[0].why === 'hidden', 'the cube in the hollow cannot be seen: ' + JSON.stringify(r.left));
  ok(r.kept.map((k) => k.id).join() === 'box,pin', 'box and pin are kept');
  ok(r.stats.hollows === 1 && near(volume(r.kept[0]), 1e6, 1e-3), 'the hollow is filled: the box has the volume of its outside, ' + volume(r.kept[0]));
  ok(r.stats.trisAfter < r.stats.trisBefore && r.stats.partsBefore === 3 && r.stats.partsAfter === 2, 'parts 3 -> 2, triangles ' + r.stats.trisBefore + ' -> ' + r.stats.trisAfter);
  ok(r.stats.bboxBefore.size.every((x, k) => near(x, r.stats.bboxAfter.size[k], 1e-6)) && near(r.stats.bboxBefore.size[0], 115, 1e-5), 'the size is unchanged: ' + r.stats.bboxAfter.size);
  ok(near(r.stats.resolves, Math.hypot(115, 100, 100) / 512, 1e-9), 'the look resolves diagonal / 512: ' + r.stats.resolves);
  const unfilled = S.simplify([box, small, pin], { hollows: false });
  ok(unfilled.stats.hollows === 0 && near(volume(unfilled.kept[0]), 1e6 - 512000, 1e-3), 'Fill inner hollows off leaves the hollow');
  const all = S.simplify([box, small, pin], { hidden: false, hollows: false });
  ok(all.left.length === 0 && all.kept.length === 3 && !all.stats.looked, 'nothing ticked leaves everything');

  // a window bigger than a pixel
  const windowed = inst('box', 'Box', closedShell.subtract(cube(30, 30, 85, 40, 40, 30)));
  const w = S.simplify([windowed, small]);
  ok(w.left.length === 0 && w.kept.length === 2, 'through a window the cube is seen and kept');

  // smaller than
  const sm = S.simplify([box, small, pin], { smallerThan: 45 });   // the pin's box is 40 x 10 x 10, diagonal 42.4
  ok(sm.left.some((l) => l.id === 'pin' && l.why === 'small') && sm.left.some((l) => l.id === 'cube' && l.why === 'small') && sm.kept.length === 1, 'smaller than 45 mm leaves out the pin (and the cube): ' + JSON.stringify(sm.left));
  ok(near(sm.stats.bboxBefore.size[0] - sm.stats.bboxAfter.size[0], 15, 1e-5), 'and the size after says it is 15 mm shorter');

  // two instances of one part
  const out = inst('out', 'Inner cube', cube(140, 40, 40, 10, 10, 10)); out.partId = small.partId;
  const two = S.simplify([box, small, out]);
  ok(two.left.length === 1 && two.left[0].id === 'cube' && two.kept.some((k) => k.id === 'out'), 'of two copies only the inside one is left out');

  // a needle thinner than a pixel that alone holds the size
  const needle = inst('needle', 'Needle', cube(99, 50.01, 50.01, 61, 0.02, 0.02));
  const nd = S.simplify([box, needle]);
  ok(nd.kept.some((k) => k.id === 'needle') && near(nd.stats.bboxAfter.size[0], 160, 1e-4), 'a part that alone reaches the size is kept, however thin');

  // joined
  const lidded = [inst('tray', 'Tray', cube(0, 0, 0, 50, 30, 20).subtract(cube(5, 5, 5, 40, 20, 20))), inst('lid', 'Lid', cube(0, 0, 20, 50, 30, 4)), inst('peg', 'Peg', cube(20, 10, 22, 10, 10, 12))];
  const lr = S.simplify([...lidded, inst('loose', 'Loose', cube(10, 10, 8, 5, 5, 5))]);
  ok(lr.left.map((l) => l.id).join() === 'loose', 'a tray closed by a lid hides what is in it');
  const j = S.joined(M, lr.kept);
  const sum = lr.kept.reduce((s, k) => s + volume(k), 0);
  ok(j.ok && j.pieces === 1 && near(j.volume, 50 * 30 * 24 + 10 * 10 * 10, 1e-2), 'one closed solid with the cavity under the lid filled, volume ' + (j.ok && j.volume));
  ok(j.hollows === 1, 'the cavity made by the lid is filled in the one solid');
  const jh = S.joined(M, lr.kept, { hollows: false });
  ok(jh.ok && jh.pieces === 1 && near(jh.volume, j.volume - 40 * 20 * 15, 1e-2) && jh.volume < sum, 'with Fill inner hollows off the cavity stays; overlaps count once: ' + (jh.ok && jh.volume) + ' below the sum ' + sum);
  const withLoose = S.simplify([...lidded, inst('loose', 'Loose', cube(10, 10, 8, 5, 5, 5))], { hidden: false });
  const jl = S.joined(M, withLoose.kept);
  ok(jl.ok && jl.pieces === 1 && near(jl.volume, j.volume, 1e-2), 'a piece floating in a filled cavity is swallowed, not left overlapping');

  // points closer than 1 µm: joining them may fold two triangles back to back, and they must go
  const sliver = meshOf(cube(0, 0, 0, 10, 10, 10)), pos = [...sliver.positions], idx = [...sliver.indices];
  const [i0, i1, i2] = idx.slice(0, 3), extra = pos.length / 3;
  pos.push(pos[i0 * 3] + 4e-4, pos[i0 * 3 + 1], pos[i0 * 3 + 2]);
  idx.push(i0, i1, i2, i0, i2, i1, extra, i1, i2, extra, i2, i1);
  const wf = S.weld({ positions: pos, indices: idx });
  const uses = new Map();
  for (let t = 0; t < wf.indices.length; t += 3) for (let k = 0; k < 3; k++) { const x = wf.indices[t + k], y = wf.indices[t + (k + 1) % 3], key = Math.min(x, y) + '-' + Math.max(x, y); uses.set(key, (uses.get(key) || 0) + 1); }
  ok(wf.indices.length === 36 && [...uses.values()].every((n) => n === 2), 'back-to-back triangles cancel and every edge is used twice again: ' + wf.indices.length / 3);

  // an open mesh
  const m = meshOf(cube(200, 0, 0, 10, 10, 10)), opened = { id: 'open', partId: 'o', name: 'Open shell', color: null, positions: m.positions, indices: m.indices.slice(3) };
  const op = S.simplify([box, opened]);
  ok(op.stats.open === 1 && op.kept[1].indices.length === opened.indices.length && op.kept[1].positions === opened.positions, 'an open mesh is passed through untouched and counted');
  const bad = S.joined(M, op.kept);
  ok(!bad.ok && bad.code === 'not-solid' && bad.names.join() === 'Open shell', 'joined names the part that is not closed: ' + JSON.stringify(bad));

  // deterministic
  const a = S.simplify([box, small, pin]);
  ok(JSON.stringify([a.left, a.stats, a.kept.map((k) => [...k.positions])]) === JSON.stringify([r.left, r.stats, r.kept.map((k) => [...k.positions])]), 'the same input gives the same copy');
  const px = S.seenFrom([box, small, pin]);
  ok(px.pixels.get('cube') === 0 && px.pixels.get('box') > 10000 && px.seen.has('pin'), 'pixels: none for the cube, ' + px.pixels.get('box') + ' for the box');

  // the writers
  const pieces = r.kept.map((k) => ({ name: k.name, color: k.color, positions: k.positions, indices: k.indices }));
  const mf = new TextDecoder().decode(X.threeMf(null, 'Gear box', { objects: pieces }));
  ok((mf.match(/<object /g) || []).length === 2 && (mf.match(/<item /g) || []).length === 2 && mf.includes('name="Pin"') && mf.includes('displaycolor="#336699FF"'), '3MF: one named, colored object per piece');
  const st = X.stepFaceted(null, 'Gear box', { date: new Date(0), solids: pieces }).text;
  ok((st.match(/FACETED_BREP\(/g) || []).length === 2 && st.includes("FACETED_BREP('Pin'") && (st.match(/STYLED_ITEM\(/g) || []).length === 2, 'STEP: one named, colored solid per piece');
  const { readStep } = await import(DEV + 'step/read.js');
  const back = readStep(new TextEncoder().encode(st));
  ok(!!back, 'the STEP file reads back');
  const one = { positions: pieces[0].positions, indices: pieces[0].indices };
  const plain = X.stepFaceted(one, 'p', { date: new Date(0) }).text;
  ok(!plain.includes('STYLED_ITEM') && (plain.match(/FACETED_BREP\(/g) || []).length === 1, 'STEP for the other callers is as before');
  ok((new TextDecoder().decode(X.threeMf(one, 'p')).match(/<object id="1" type="model" name="p">/g) || []).length === 1, '3MF for the other callers is as before');

  // ---- MW.632: coarsen (envelope body engine)
  section('MW.632: coarsen to a detail size');
  {
    const vol = (m) => { let v = 0; const P = m.positions, I = m.indices; for (let t = 0; t < I.length; t += 3) { const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3; v += (P[a] * (P[b + 1] * P[c + 2] - P[b + 2] * P[c + 1]) - P[a + 1] * (P[b] * P[c + 2] - P[b + 2] * P[c]) + P[a + 2] * (P[b] * P[c + 1] - P[b + 1] * P[c])) / 6; } return v; };
    const edgesClosed = (m) => { const e = new Map(); for (let t = 0; t < m.indices.length; t += 3) for (let k = 0; k < 3; k++) { const a = m.indices[t + k], b = m.indices[t + (k + 1) % 3], key = a + ',' + b; e.set(key, (e.get(key) || 0) + 1); } for (const [k, c] of e) { const [a, b] = k.split(','); if (c !== 1 || e.get(b + ',' + a) !== 1) return false; } return true; };
    // 100 mm cube with a 4 mm hole through it along z
    const holed = meshOf(cube(0, 0, 0, 100, 100, 100).subtract(cube(48, 48, -1, 4, 4, 102)));
    const same = S.coarsen(holed, 0);
    ok(same.coarsened === false && same.indices === holed.indices, 'detail 0 leaves the mesh alone');
    const c10 = S.coarsen(holed, 10);
    ok(c10.coarsened && edgesClosed(c10), 'detail 10: closed (every edge shared by two opposite faces)');
    ok(near(vol(c10), 1e6, 1), 'detail 10: the 4 mm hole is filled, volume ' + vol(c10).toFixed(2));
    ok(c10.trisAfter < c10.trisBefore || c10.trisAfter === 12, 'detail 10: triangle count ' + c10.trisBefore + ' → ' + c10.trisAfter);
    // a 30 mm opening stays open at detail 10
    const wide = S.coarsen(meshOf(cube(0, 0, 0, 100, 100, 100).subtract(cube(35, 35, -1, 30, 30, 102))), 10);
    ok(edgesClosed(wide) && vol(wide) < 0.95e6 && vol(wide) > 0.85e6, 'a 30 mm opening is kept, volume ' + vol(wide).toFixed(0));
    // a hollow inside is filled, a pin 2 mm out of a face is dropped
    const hol = meshOf(cube(0, 0, 0, 100, 100, 100).subtract(cube(20, 20, 20, 60, 60, 60)).add(cube(100, 49, 49, 2, 2, 2)));
    const ch = S.coarsen(hol, 10);
    ok(edgesClosed(ch) && vol(ch) > 0.99e6 && vol(ch) < 1.03e6, 'hollow filled, 2 mm pin gone (no pin cell left standing), volume ' + vol(ch).toFixed(0));
    const bx = ch.positions; let mx = -1e9; for (let v = 0; v < bx.length; v += 3) mx = Math.max(mx, bx[v]);
    ok(near(mx, 102, 1e-6) && ch.trisAfter < 400, 'the box of the input (102 mm with the pin) is kept, triangles ' + ch.trisAfter);
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let pass = 0, fail = 0;
  const ok = (c, msg) => { if (c) pass++; else { fail++; console.log('  FAIL ' + msg); } };
  await runAsmSimplifyTests({ ok, section: (s) => console.log('== ' + s) });
  console.log(`${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
