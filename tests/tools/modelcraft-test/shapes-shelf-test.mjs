#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * shapes-shelf-test.mjs — known answers for the Shapes shelf recipes (0.14 MW.445, lane 1; shapes-shelf.js).
 *   node tools/modelcraft-test/shapes-shelf-test.mjs      on its own
 *   run({ok, close, section, APP})                         from bin/test-modelcraft.mjs
 * Later lanes add: a placed shape's round trip in the file, the My shapes store, letters and digits.
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APP0 = path.join(ROOT, 'public_html/assets/apps/modelcraft/dev');

export async function run({ ok, close, section, APP = APP0 }) {
  const S = await import(pathToFileURL(path.join(APP, 'shapes-shelf.js')));
  section('Shapes shelf recipes (0.14 MW.445)');
  ok(S.SHAPES.length >= 64, `at least 64 recipes built (${S.SHAPES.length})`);
  ok(new Set(S.SHAPES.map((d) => d.id)).size === S.SHAPES.length, 'recipe ids are unique');
  ok(S.GROUPS.every((g) => S.SHAPES.some((d) => d.group === g)) && S.SHAPES.every((d) => S.GROUPS.includes(d.group)), 'every recipe is in a known group, every group has recipes');
  for (const d of S.SHAPES) {
    const sizes = S.shapeSizes(d.id), def = S.defaultSizes(d.id);
    ok(sizes.length > 0 && sizes.every((q) => q.min > 0 && q.min <= q.def && q.def <= q.max), `${d.id}: size list with default inside limits`);
    const cases = { default: def, smallest: Object.fromEntries(sizes.map((q) => [q.k, q.min])), largest: Object.fromEntries(sizes.map((q) => [q.k, q.max])) };
    for (const [name, sz] of Object.entries(cases)) {
      const s = S.makeShape(d.id, sz), c = S.solidCheck(s);
      ok(c.errors.length === 0, `${d.id} ${name}: closed outward solid${c.errors.length ? ' ' + c.errors.join(',') : ''}`);
      ok(Math.abs(c.bbox.min[2]) < 1e-9, `${d.id} ${name}: stands on the ground (z min ${c.bbox.min[2]})`);
    }
  }
  // known volumes
  const vol = (id, sz) => S.solidCheck(S.makeShape(id, sz)).volume;
  close(vol('box', { width: 2, depth: 3, height: 4 }), 24, 1e-9, 'box 2 x 3 x 4 = 24');
  close(vol('wedge', { width: 2, depth: 3, height: 4 }), 12, 1e-9, 'wedge = half the box, 12');
  close(vol('roof', { width: 2, length: 3, height: 4 }), 12, 1e-9, 'roof (triangle section) 12');
  close(vol('pyramid', { width: 3, height: 2 }), 6, 1e-9, 'square pyramid 3 x 3 base, height 2 = 6');
  close(vol('cylinder', { radius: 1, height: 1 }), (48 / 2) * Math.sin((2 * Math.PI) / 48), 1e-9, 'cylinder volume is the 48-sided prism');
  close(vol('sphere', { radius: 1 }), (4 / 3) * Math.PI, 0.02, 'sphere r 1 close to 4/3 pi');
  close(vol('torus', { radius: 1, ratio: 0.25 }), 2 * Math.PI * Math.PI * 0.75 * 0.25 * 0.25, 0.03, 'torus close to 2 pi^2 R r^2');
  close(vol('stairs', { steps: 4, width: 1, run: 4, height: 4 }), 1 + 2 + 3 + 4, 1e-9, 'stairs 4 steps 4 x 4, width 1: volume 10');
  // sizes
  const cl = S.clampSizes('star', { points: 7.4, size: -3, inner: 'x' });
  ok(cl.points === 7 && cl.size === 0.001 && cl.inner === S.defaultSizes('star').inner, 'sizes are clamped, rounded for counts, and fall back to the default');
  ok(S.makeShape('star', { points: 7 }).pts.length === 28, 'a star with 7 points has 7 tips and 7 notches, two layers');
  ok(S.makeShape('nope') === null && S.shapeSizes('nope') === null, 'an unknown id gives null');
  ok(JSON.stringify(S.makeShape('gear', { teeth: 12 })) === JSON.stringify(S.makeShape('gear', { teeth: 12 })), 'a recipe is deterministic');

  // lane 2: the placing maths and the meshes the panel makes (shapes-shelf-place.js)
  const P = await import(pathToFileURL(path.join(APP, 'shapes-shelf-place.js')));
  section('Shapes shelf placing (0.14 MW.445)');
  const up = P.placeMatrix([1, 2, 3], [0, 0, 1], [1, 0, 0]);
  ok(up.join() === '1,0,0,0,0,1,0,0,0,0,1,0,1,2,3,1', 'on the ground a shape stands straight, at the point');
  const wall = P.placeMatrix([0, 0, 0], [1, 0, 0], [1, 0, 0]);
  ok(Math.abs(wall[8] - 1) < 1e-9 && Math.abs(wall[0] * wall[8] + wall[1] * wall[9] + wall[2] * wall[10]) < 1e-9, 'on a wall face the shape stands along the face normal, axes at right angles');
  const det = (m) => m[0] * (m[5] * m[10] - m[9] * m[6]) - m[4] * (m[1] * m[10] - m[9] * m[2]) + m[8] * (m[1] * m[6] - m[5] * m[2]);
  ok(Math.abs(det(wall) - 1) < 1e-9 && Math.abs(det(P.placeMatrix([0, 0, 0], [0.3, -0.5, 0.8])) - 1) < 1e-9, 'placing never mirrors a shape (determinant 1)');
  let meshOk = true, icons = true;
  for (const d of S.SHAPES) {
    const sol = S.makeShape(d.id, S.defaultSizes(d.id)), m = P.shapeMesh(sol);
    if (m.nf !== sol.faces.length) meshOk = false;
    const f = P.iconFaces(sol);
    if (!f.length || f.some((q) => q.loop.some(([x, y]) => x < -1e-9 || x > 1 + 1e-9 || y < -1e-9 || y > 1 + 1e-9))) icons = false;
  }
  ok(meshOk, 'every recipe makes a mesh with all its faces');
  ok(icons, 'every recipe has a picture of faces inside the unit square');
  const ts = P.typedSizes('cylinder', { radius: '0.25', height: 'abc', nope: '1' }, (t) => (Number.isNaN(Number(t)) ? null : Number(t)));
  ok(ts.sizes.radius === 0.25 && ts.errors.join() === 'height' && ts.sizes.height === S.defaultSizes('cylinder').height, 'typed sizes: a number is read, an unreadable one is named and the default kept');
  ok(P.typedSizes('cylinder', { radius: '1e9' }, Number).sizes.radius === 1000, 'a typed size is held to its limit');

  // lane 3: letters, starter models, My shapes (shapes-shelf-extra.js)
  const X = await import(pathToFileURL(path.join(APP, 'shapes-shelf-extra.js')));
  section('Shapes shelf letters, starter models, My shapes (0.14 MW.445)');
  ok(X.LETTERS.length === 36 && X.LETTERS.slice(0, 26).join('') === 'ABCDEFGHIJKLMNOPQRSTUVWXYZ' && X.LETTERS.slice(26).join('') === '0123456789', 'letters A to Z and digits 0 to 9 (36)');
  ok(X.LETTER_SIZES.every((q) => q.min > 0 && q.min <= q.def && q.def <= q.max), 'letter sizes: height and depth, default inside limits');
  ok(X.STARTERS.length === 5 && ['nameTag', 'keyRing', 'phoneStand', 'smallHouse', 'pot'].every((id) => X.STARTERS.some((q) => q.id === id)), 'five starter models');
  for (const st of X.STARTERS) {
    const parts = X.startParts(st.id);
    ok(parts.length >= 2 && parts.every((q) => S.solidCheck(q.solid).errors.length === 0), `${st.id}: every part is a closed outward solid (${parts.length} parts)`);
    const whole = X.startSolid(st.id), c = S.solidCheck(whole);
    ok(Math.abs(c.bbox.min[2]) < 1e-9 && c.bbox.max[2] > 0, `${st.id}: stands on the ground (z ${c.bbox.min[2]} .. ${c.bbox.max[2]})`);
    ok(c.errors.length === 0, `${st.id}: as one picture solid it is closed (${c.errors.join(',')})`);
  }
  ok(X.startParts('nope') === null && X.startSolid('nope') === null, 'an unknown starter gives null');
  close(S.solidCheck(X.startSolid('phoneStand')).bbox.max[2], 0.083, 1e-9, 'phone stand: back rest ends 83 mm up (8 mm base + 75 mm)');
  const sq = X.hull2([[0, 0], [1, 0], [1, 1], [0, 1], [0.5, 0.5], [0.2, 0.9]]);
  ok(sq.length === 4, 'hull of a square with inner points is its 4 corners');
  const mem = () => { const d = {}; return { getItem: (k) => (k in d ? d[k] : null), setItem: (k, v) => { d[k] = String(v); }, d }; };
  const clip = { format: 'modelcraft-clip', version: 1, units: 'm', top: { id: 'd1' }, defs: [], box: { min: [0, 0, 0], max: [1, 1, 1] } };
  const st = mem();
  ok(X.loadMine(st).length === 0, 'an empty store has no kept shapes');
  const k1 = X.keepMine(st, '  foot  ', clip, [[0, 0], [1, 0], [1, 1]]);
  ok(k1.ok && k1.list.length === 1 && k1.list[0].name === 'foot', 'a kept shape is stored under a trimmed name');
  ok(X.loadMine(st)[0].name === 'foot' && X.loadMine(st)[0].clip.format === 'modelcraft-clip' && X.loadMine(st)[0].pic.length === 3, 'it is read back after a "reload" (a new read of the store)');
  ok(X.keepMine(st, '', clip).error === 'emptyName' && X.keepMine(st, 'x', { format: 'nope' }).error === 'noClip', 'no name and no clip are refused with codes');
  ok(X.keepMine(st, 'big', { ...clip, junk: 'x'.repeat(1600000) }).error === 'tooBig', 'a shape over 1.5 MB is refused');
  const k2 = X.keepMine(st, 'hand<b>', clip);
  ok(k2.ok && k2.list[1].id !== k1.id && !/[<>]/.test(k2.list[1].name), 'a second one gets its own id, angle brackets are taken out of the name');
  ok(X.renameMine(st, k1.id, 'leg').list[0].name === 'leg' && X.renameMine(st, 'nope', 'a').error === 'gone' && X.renameMine(st, k1.id, ' ').error === 'emptyName', 'rename works, an unknown id and an empty name are refused');
  ok(X.deleteMine(st, k1.id).list.length === 1 && X.loadMine(st).length === 1, 'delete removes one');
  st.d[X.MINE_KEY] = JSON.stringify([{ id: 's1', name: 'ok', clip }, { id: 'bad', name: 'x', clip }, { id: 's2', name: '', clip }, { id: 's3', name: 'y', clip: { format: 'other' } }, null, 5]);
  ok(X.loadMine(st).length === 1 && X.loadMine(st)[0].id === 's1', 'damaged or foreign entries in the store are dropped, never thrown');
  st.d[X.MINE_KEY] = '{not json';
  ok(X.loadMine(st).length === 0 && X.keepMine(st, 'again', clip).ok, 'a damaged store reads empty and can be written again');
  const full = mem();
  for (let i = 0; i < X.MINE_MAX; i++) X.keepMine(full, 'n' + i, clip);
  ok(X.keepMine(full, 'one more', clip).error === 'full', `the store holds ${X.MINE_MAX} and then says full`);
  ok(X.keepMine({ getItem: () => null, setItem: () => { throw new Error('quota'); } }, 'q', clip).error === 'store', 'a browser that refuses to store gives the code store');
  // 0.15 MW.608: random size sets, the 22 new recipes, directions and the handle maths
  const NEW = ['egg', 'paraboloid', 'halfTube', 'roundWedge', 'pencil', 'hourglass', 'vase', 'squareFrustum', 'domeShell', 'squareRing', 'gearBlank', 'hexNut', 'plus', 'doubleArrow', 'slot', 'triangle', 'rightTriangle', 'parallelogram', 'arcBand', 'ramp', 'quarterPipe', 'gable'];
  ok(NEW.length === 22 && NEW.every((id) => S.shapeSizes(id)), 'the 22 new recipes are all there');
  ok(S.GROUPS.includes('signs'), 'the signs group exists');
  let seed = 12345; const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
  for (const d of S.SHAPES) {
    let bad = 0;
    for (let r = 0; r < 3; r++) {
      const sz = Object.fromEntries(S.shapeSizes(d.id).map((q) => [q.k, q.int ? Math.round(q.min + rnd() * (q.max - q.min)) : q.min + rnd() * Math.min(q.max - q.min, 5)]));
      const c = S.solidCheck(S.makeShape(d.id, sz));
      if (c.errors.length || Math.abs(c.bbox.min[2]) > 1e-9) bad++;
    }
    ok(bad === 0, `${d.id}: three random size sets are closed solids standing on the ground`);
  }
  for (const id of NEW) { const c = S.solidCheck(S.makeShape(id, S.defaultSizes(id))); ok(c.volume > 0, `${id}: positive volume at defaults`); }
  close(S.solidCheck(S.makeShape('ramp', { width: 2, run: 4, height: 1, landing: 0.25 })).volume, 2 * 1 * (4 * 0.25 + 4 * 0.75 / 2), 1e-9, 'ramp volume = section x width');
  close(S.solidCheck(S.makeShape('triangle', { width: 2, height: 3, thickness: 1 })).volume, 3, 1e-9, 'triangle 2 x 3, thickness 1 = 3');
  const A = S.shapeSizes('arch');
  ok(['width', 'height', 'depth'].every((k) => A.find((q) => q.k === k)?.dir), 'arch: width, height, depth have a direction');
  ok(S.shapeSizes('cylinder').find((q) => q.k === 'radius').dir === 'r', 'cylinder: radius is radial');
  const P2 = await import(pathToFileURL(path.join(APP, 'shapes-shelf-place.js')));
  ok(P2.handleSizes('arch').map((q) => q.k).join() === 'width,height,depth', 'arch handles: width, height, depth (the ratio stays in the panel)');
  const from = S.defaultSizes('arch');
  close(P2.sizeFromDrag('arch', 'height', from, [0, 0, 0.5]), 3, 1e-12, 'drag up 0.5: height 2.5 -> 3');
  close(P2.sizeFromDrag('arch', 'width', from, [0.5, 0, 0]), 3, 1e-12, 'width is measured across: drag 0.5 sideways = +1');
  close(P2.sizeFromDrag('arch', 'height', from, [0, 0, 0.26], 0.25), 2.75, 1e-12, 'snapped to the step');
  close(P2.sizeFromDrag('arch', 'height', from, [0, 0, 1e9]), 1000, 1e-9, 'clamped to the upper limit');
  close(P2.sizeFromDrag('arch', 'height', from, [0, 0, -1e9]), 0.001, 1e-12, 'clamped to the lower limit');
  ok(P2.sizeFromDrag('arch', 'opening', from, [1, 0, 0]) === null, 'a size without a direction has no handle');
  const M = P2.placeMatrix([5, 5, 0], [0, 0, 1], [Math.cos(Math.PI / 6), Math.sin(Math.PI / 6), 0]);   // turned 30 degrees
  const ld = P2.localDrag([Math.cos(Math.PI / 6), Math.sin(Math.PI / 6), 0], M);
  close(ld[0], 1, 1e-12, 'a world drag along the turned x axis is 1 in the shape\'s x'); close(ld[1], 0, 1e-12, '... and 0 across');
  const hp = P2.handlePoint('arch', from, 'width');
  ok(hp[0] === 1 && hp[1] === 0 && hp[2] === 1.25, 'width handle at the right edge, half way up');
  ok(P2.handlePoint('arch', from, 'height')[2] === 2.5, 'height handle at the top');
  // ---- 0.15 MW.608: the recipe kept with a placed shape (model file), its signature ----
  section('Shapes shelf recipe kept in the model file (0.15 MW.608)');
  {
    const P = await import(pathToFileURL(path.join(APP, 'shapes-shelf-place.js'))), MD = await import(pathToFileURL(path.join(APP, 'model.js')));
    const sizes = { ...S.defaultSizes('arch'), height: 3 };
    const m = new MD.Model();
    const iid = m.change('place', (mm) => { const d = mm.newMeshDef(P.shapeMesh(S.makeShape('arch', sizes)), 'Arch'); d.shape = P.recipeOf('arch', sizes, d.mesh); return mm.place(mm.context([]).def, d.id, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); });
    const m2 = new MD.Model(); m2.load(JSON.parse(JSON.stringify(m.toJSON())));
    const d2 = m2.def(m2.context([]).def.insts.get(iid).def);
    ok(d2.shape && d2.shape.id === 'arch' && d2.shape.sizes.height === 3, 'the recipe and sizes come back from a saved file');
    ok(d2.shape && P.meshSig(d2.mesh) === d2.shape.sig, 'the signature of the read-back mesh still matches');
    const j = JSON.parse(JSON.stringify(m.toJSON())); j.defs.find((x) => x.shape).shape = { id: 'a b', sizes: { x: 'q' }, sig: 's' };
    const m3 = new MD.Model(); m3.load(j);
    ok(m3.defs.size > 0 && [...m3.defs.values()].every((x) => !x.shape), 'a bad recipe in a file is dropped, the shape stays');
    const v0 = P.meshSig(d2.mesh); d2.mesh.begin(); d2.mesh.addVertex(9, 9, 9); d2.mesh.end();
    ok(P.meshSig(d2.mesh) !== v0, 'a mesh edited afterwards has another signature (its handles are gone)');
    const cp = m.copyClip([], [{ t: 'i', id: iid }]);
    ok(cp && cp.defs.some((x) => x.shape && x.shape.id === 'arch'), 'a copied shape keeps its recipe');
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let pass = 0, fail = 0;
  const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
  const close = (a, b, t, m) => ok(Math.abs(a - b) <= t * Math.max(1, Math.abs(b)), `${m} (got ${a}, want ${b})`);
  await run({ ok, close, section: (s) => console.log('==', s) });
  console.log(`${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
