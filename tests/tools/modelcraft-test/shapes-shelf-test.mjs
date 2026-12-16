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
    ok(sizes.length > 0 && sizes.every((q) => (q.min > 0 || q.choices || q.auto) && q.min <= q.def && q.def <= q.max), `${d.id}: size list with default inside limits`);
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

  // 0.15 MW.865: the grated deck, checked by hand
  {
    section('Grated deck (0.15 MW.865)');
    const bare = { ...S.defaultSizes('gratedDeck'), railfront: 0, railback: 0, railleft: 0, railright: 0, toefront: 0, toeback: 0, toeleft: 0, toeright: 0, ladder: 0 };
    // 2 x 1 m, frame 50 mm, bars 8 mm, gap 30 mm: inside 0.9 m, floor((0.9 - 0.03) / 0.038) = 22 bars, gaps (0.9 - 22 x 0.008) / 23
    const q = S.gratedDeckPlan(bare);
    ok(q.bars === 22 && !q.capped, `22 bars along the length (got ${q.bars})`);
    close(q.gap, (0.9 - 0.176) / 23, 1e-12, 'the gaps are spread evenly');
    const flat = 2 * 1 - 1.9 * 0.9, open = S.solidCheck(S.makeShape('gratedDeck', bare));
    close(open.volume, (flat + 22 * 1.9 * 0.008) * 0.03, 1e-9, 'open deck volume = (frame + 22 bars) x thickness');
    close(open.bbox.max[0] - open.bbox.min[0], 2, 1e-12, 'length');
    close(open.bbox.max[1] - open.bbox.min[1], 1, 1e-12, 'width');
    close(open.bbox.max[2], 0.03, 1e-12, 'thickness');
    close(vol('gratedDeck', { ...bare, deckstyle: 1 }), 2 * 0.015 + (flat + 22 * 1.9 * 0.008) * 0.015, 1e-9, 'relief: a plate of half the thickness with the frame and bars on it');
    ok(S.gratedDeckPlan({ ...bare, bar: 0.02 }).bars === 17 && S.gratedDeckPlan({ ...bare, gap: 0.01 }).bars === 49, 'bar and gap change the number of bars (17, 49)');
    // bars across: inside 1.9 m, floor((1.9 - 0.03) / 0.038) = 49 bars
    ok(S.gratedDeckPlan({ ...bare, bars: 1 }).bars === 49, 'bars across the deck: 49');
    close(vol('gratedDeck', { ...bare, bars: 1 }), (flat + 49 * 0.9 * 0.008) * 0.03, 1e-9, 'volume with the bars across');
    const many = S.gratedDeckPlan({ ...bare, length: 100, width: 100, bar: 0.0001, gap: 0.0001 });
    ok(many.bars === 400 && many.capped, 'at most 400 bars');
    // one toe plate on the back edge: 2 m x 8 mm x 100 mm on top
    close(vol('gratedDeck', { ...bare, toeback: 1 }) - open.volume, 2 * 0.008 * 0.1, 1e-9, 'a toe plate adds length x bar x height');
    // one railing on the back: posts at both ends and the middle (spacing 1 m: 1.96 m between centres makes 2 spans), 2 rails
    const s = 0.04, rail = vol('gratedDeck', { ...bare, railback: 1 }) - open.volume;
    close(rail, 3 * s * s * 1 + 2 * (2 - 3 * s) * s * s, 1e-9, 'railing: three posts and two rails between them');
    // a 0.6 m opening in a front railing with toe plate: the toe plate loses exactly that
    close(vol('gratedDeck', { ...bare, toefront: 1, ladder: 1 }) - open.volume, (2 - 0.6) * 0.008 * 0.1, 1e-9, 'ladder opening cuts 0.6 m out of the toe plate');
    const full = S.defaultSizes('gratedDeck'), sol = S.makeShape('gratedDeck', full), c = S.solidCheck(sol);
    ok(c.errors.length === 0, 'the default deck is one closed outward solid');
    close(c.bbox.max[2], 0.03 + 1, 1e-12, 'railing top = thickness + railing height');
    ok(S.gratedDeckThin(full).length === 0, 'the default has nothing thinner than 0.8 mm');
    ok(S.gratedDeckThin({ ...full, bar: 0.0004 }).map((x) => x.part).join() === 'bar', 'a 0.4 mm bar is thin');
    ok(S.gratedDeckThin({ ...full, railsize: 0.0005 }).map((x) => x.part).join() === 'rail', 'thin rail');
    ok(S.gratedDeckThin({ ...full, bar: 0.0008 }).length === 0, 'exactly the smallest size is not thin');
    // one piece in the print check, both styles, every bar direction and ladder edge
    const PM = await import(pathToFileURL(path.join(APP, 'print3d.js')));
    const check = (sizes) => {
      const so = S.makeShape('gratedDeck', sizes), tris = [];
      for (const f of so.faces) for (let i = 1; i + 1 < f.length; i++) tris.push({ p: [f[0], f[i], f[i + 1]].map((k) => so.pts[k].map((v) => v * 1000)) });
      return PM.printCheck(PM.meshFromTriangles(tris));
    };
    for (const [deckstyle, bars, ladder, more] of [[0, 0, 1, {}], [1, 0, 1, {}], [0, 1, 4, {}], [1, 1, 2, { railback: 1, toeback: 1 }], [0, 0, 3, { bar: 0.0004 }], [0, 0, 1, { toeh: 0.48, railh: 1, railsize: 0.04 }]]) {
      const r = check({ ...full, deckstyle, bars, ladder, ...more });
      ok(r.ok && r.shells === 1 && !r.open && !r.nonManifold && !r.selfIntersections, `print check: style ${deckstyle} bars ${bars} ladder ${ladder} ${JSON.stringify(more)}: ok ${r.ok}, shells ${r.shells}, open ${r.open}, problems ${r.problems.map((x) => x.kind).join()}, warnings ${r.warnings.map((x) => x.kind).join()}`);
    }
    // saved and reopened, the recipe is still there with every size
    const MDl = await import(pathToFileURL(path.join(APP, 'model.js'))), Pl = await import(pathToFileURL(path.join(APP, 'shapes-shelf-place.js')));
    const model = new MDl.Model(), sizes = S.clampSizes('gratedDeck', { ...full, bar: 0.0125, ladder: 2 }), I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    model.change('deck', (m) => { const d = m.newMeshDef(Pl.shapeMesh(S.makeShape('gratedDeck', sizes)), 'Grated deck'); d.shape = Pl.recipeOf('gratedDeck', sizes, d.mesh); return m.place(m.context([]).def, d.id, I); });
    const back = new MDl.Model();
    back.load(JSON.parse(JSON.stringify(model.toJSON())));
    const md = [...back.defs.values()].find((d) => d.shape);
    ok(md?.shape.id === 'gratedDeck' && JSON.stringify(md.shape.sizes) === JSON.stringify(sizes) && md.shape.sig === Pl.meshSig(md.mesh), 'saved and reopened: the sizes are still editable');
  }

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
  // 0.15 MW.837: Recently used
  const rs = mem(); rs.removeItem = (k) => { delete rs.d[k]; };
  ok(X.loadRecent(rs).length === 0 && X.loadRecent(null).length === 0, 'recent: nothing placed reads as an empty list');
  X.noteRecent(rs, 'shape', 'box', S.defaultSizes('box'));
  X.noteRecent(rs, 'shape', 'star', { ...S.defaultSizes('star'), points: 7 });
  X.noteRecent(rs, 'letter', 'Q', { height: 0.3, depth: 0.05 });
  const keys = () => X.loadRecent(rs).map((e) => e.kind + ':' + e.id).join(' ');
  ok(keys() === 'letter:Q shape:star shape:box' && X.loadRecent(rs)[1].sizes.points === 7, `recent: newest first, sizes kept (${keys()})`);
  X.noteRecent(rs, 'shape', 'star', { points: 9 });
  ok(keys() === 'shape:star letter:Q shape:box' && X.loadRecent(rs)[0].sizes.points === 9, 'recent: the same thing moves to the front and is listed once');
  ok(X.noteRecent(rs, 'shape', 'nope').error === 'unknown' && X.noteRecent(rs, 'mine', 's9').error === 'unknown' && keys().split(' ').length === 3, 'recent: an unknown thing is not noted');
  for (let i = 0; i < 14; i++) X.noteRecent(rs, 'letter', X.LETTERS[i]);
  ok(X.loadRecent(rs).length === X.RECENT_MAX && X.RECENT_MAX === 12 && X.loadRecent(rs)[0].id === 'N', 'recent: 12 are kept, the newest first');
  rs.d[X.RECENT_KEY] = JSON.stringify([{ kind: 'shape', id: 'star', sizes: { points: 1e9, thickness: 'x', size: 0.2, evil: 1 }, html: '<b>' }, { kind: 'shape', id: 'gone' }, { kind: 'x', id: 'box' }, { kind: 'letter', id: 5 }, null, 7, { kind: 'starter', id: 'pot', sizes: { a: 1 } }, { kind: 'starter', id: 'pot' }]);
  const rc = X.loadRecent(rs);
  ok(JSON.stringify(rc) === JSON.stringify([{ kind: 'shape', id: 'star', sizes: { size: 0.2 } }, { kind: 'starter', id: 'pot' }]), `recent: what is read back is cleaned (${JSON.stringify(rc)})`);
  for (const bad of ['{broken', '"text"', '{"a":1}', '[' + ' '.repeat(30000) + ']']) { rs.d[X.RECENT_KEY] = bad; ok(X.loadRecent(rs).length === 0, `recent: a broken or oversized value reads as empty (${bad.slice(0, 8)})`); }
  delete rs.d[X.RECENT_KEY];
  const mk = X.keepMine(rs, 'foot', clip);
  X.noteRecent(rs, 'mine', mk.id);
  X.renameMine(rs, mk.id, 'leg');
  ok(keys() === 'mine:' + mk.id, 'recent: a kept shape stays after a rename');
  X.deleteMine(rs, mk.id);
  ok(keys() === '' && !(X.RECENT_KEY in rs.d), 'recent: a deleted kept shape is taken off the list and out of the store');
  ok(X.keepMine(rs, 'new', clip).id === mk.id && keys() === '', 'recent: a new shape with the old id is not listed');
  X.noteRecent(rs, 'starter', 'pot');
  ok(X.clearRecent(rs).ok && keys() === '' && !(X.RECENT_KEY in rs.d), 'recent: clear empties the list and the store');
  const no = { getItem: () => null, setItem: () => { throw new Error('quota'); }, removeItem: () => { throw new Error('no'); } };
  ok(X.noteRecent(no, 'starter', 'pot').error === 'store' && X.loadRecent(no).length === 1, 'recent: a store that refuses keeps the list in memory');
  X.noteRecent(no, 'letter', 'A');
  ok(X.loadRecent(no).map((e) => e.id).join() === 'A,pot' && X.clearRecent(no).error === 'store' && X.loadRecent(no).length === 0, 'recent: in memory it orders and clears too');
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
  // ---- 0.15 MW.682: the entry stair ----
  section('Shapes shelf entry stair (0.15 MW.682)');
  {
    const P = await import(pathToFileURL(path.join(APP, 'shapes-shelf-place.js'))), PR = await import(pathToFileURL(path.join(APP, 'print3d.js'))), MD = await import(pathToFileURL(path.join(APP, 'model.js')));
    const base = S.defaultSizes('entryStair'), plan = (sz) => S.entryStairPlan({ ...base, ...sz });
    ok(plan({ height: 0.6 }).steps === 4 && plan({ height: 0.6 }).treads === 3, '0.6 m up: 4 steps, 3 treads under the landing');
    ok(plan({ height: 0.6, rise: 0.15 }).steps === 4 && plan({ height: 0.7 }).steps === 4 && plan({ height: 0.71 }).steps === 5, 'steps come from the highest step, no extra step from rounding');
    ok(plan({ height: 0.6, steps: 6 }).steps === 6 && Math.abs(plan({ height: 0.6, steps: 6 }).rise - 0.1) < 1e-12, 'a typed number of steps wins');
    close(plan({ height: 0.6 }).length, 3 * 0.28 + 1.2, 1e-12, 'length = treads + landing');
    close(S.solidCheck(S.makeShape('entryStair', { ...base, rails: 0 })).volume, 1.2 * (0.28 * (0.15 + 0.3 + 0.45) + 1.2 * 0.6), 1e-9, 'solid stair without rails: section x width');
    const shells = (sz) => { const m = P.shapeMesh(S.makeShape('entryStair', { ...base, ...sz })), tris = [];
      const s = S.makeShape('entryStair', { ...base, ...sz }), d = new MD.Model();
      d.change('p', (mm) => { const md = mm.newMeshDef(m, 'Stair'); mm.place(mm.context([]).def, md.id, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); });
      return { s, tris, model: d }; };
    const PM = await import(pathToFileURL(path.join(APP, 'print-mc.js')));
    const report = (sz) => PR.printCheck(PR.meshFromTriangles(PM.printTriangles(shells(sz).model).tris));
    ok(report({ rails: 0 }).shells === 1 && report({ rails: 0 }).ok && report({ rails: 0 }).warnings.length === 0, 'solid, no handrails: one shell, print check clean');
    const count = (sz) => report(sz).shells;
    const posts = (count({ rails: 1 }) - 1) - 1;
    ok(posts >= 3 && count({ rails: 2 }) === count({ rails: 1 }) && count({ rails: 3 }) === 1 + 2 * (posts + 1), `handrails: one rail and ${posts} posts a side`);
    ok(count({ style: 1, rails: 0 }) === 2 + 3 + 1 + 2, 'open: 2 stringers, 3 treads, the landing, 2 legs');
    for (const style of [0, 1]) for (const rails of [0, 1, 2, 3]) for (const sz of [{}, { height: 0.05, width: 0.3, deck: 0.2 }, { height: 3, tread: 0.1, rise: 0.5, raildia: 0.2, width: 0.3 }, { height: 0.15 }, { steps: 40 }]) {
      const r = report({ ...sz, style, rails });
      ok(r.ok, `print check passes: style ${style} rails ${rails} ${JSON.stringify(sz)} ${r.problems.map((q) => q.kind + ' ' + q.n).join()}`);
      ok(S.solidCheck(S.makeShape('entryStair', { ...base, ...sz, style, rails })).errors.length === 0, `closed: style ${style} rails ${rails} ${JSON.stringify(sz)}`);
    }
    const sz = { ...base, height: 1 };
    ok(P.handleSizes('entryStair').map((q) => q.k).join() === 'height,width,deck', 'handles: height, width, landing depth');
    close(P.handlePoint('entryStair', sz, 'deck')[0], S.entryStairPlan(sz).length / 2, 1e-12, 'the landing handle is at the door end');
    close(P.sizeFromDrag('entryStair', 'deck', sz, [0.25, 0, 0]), 1.7, 1e-12, 'drag the door end 0.25: the landing grows 0.5');
    const m = new MD.Model();
    const iid = m.change('place', (mm) => { const d = mm.newMeshDef(P.shapeMesh(S.makeShape('entryStair', base)), 'Stair'); d.shape = P.recipeOf('entryStair', base, d.mesh); return mm.place(mm.context([]).def, d.id, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); });
    const m2 = new MD.Model(); m2.load(JSON.parse(JSON.stringify(m.toJSON())));
    const d2 = m2.def(m2.context([]).def.insts.get(iid).def);
    ok(d2.shape?.sizes.rails === 3 && d2.shape.sizes.steps === 0 && d2.shape.sizes.deck === 1.2 && P.meshSig(d2.mesh) === d2.shape.sig, 'the recipe comes back from a saved file');
  }
  // ---- 0.15 MW.751: a name and a logo on the name tag ----
  section('Shapes shelf name tag letters and logo (0.15 MW.751)');
  {
    const imp = (f) => import(pathToFileURL(path.join(APP, f)));
    const NT = await imp('shapes-shelf-nametag.js'), SL = await imp('solids.js'), T3 = await imp('text3d.js'), MD = await imp('model.js'), R = await imp('raster/index.js');
    const M = await SL.manifold(() => import(pathToFileURL(path.join(ROOT, 'public_html/assets/vendor/manifold-3d/current/manifold.js')).href));
    const enc = (t) => new TextEncoder().encode(t);
    const bounds = (cs) => { const b = cs.bounds(); return { x0: b.min[0], y0: b.min[1], w: b.max[0] - b.min[0], h: b.max[1] - b.min[1] }; };
    const code = async (fn) => { try { await fn(); return ''; } catch (e) { return e.message; } };
    // SVG: a 20 x 10 rect with a white 4 x 4 hole, a ring as two arcs, a stroke-only line and an open path
    const svg = enc('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 10"><rect width="20" height="10"/><rect x="3" y="3" width="4" height="4" fill="#fff"/>' +
      '<path d="M30,0 A5,5 0 0 0 30,10 A5,5 0 0 0 30,0 Z M30,3 A2,2 0 0 1 30,7 A2,2 0 0 1 30,3 Z"/><line x1="0" y1="0" x2="40" y2="10" stroke="red" fill="none"/><path d="M22,0 L24,5"/></svg>');
    ok(NT.sniffLogo(svg) === 'svg' && NT.sniffLogo(enc('hello')) === null, 'an SVG is told from other text');
    const logo = await NT.readLogo(svg);
    const cs = NT.logoCross(M, logo, 0.012), b = bounds(cs);
    close(b.h, 0.012, 1e-6, 'the logo comes out at the typed height');
    ok(Math.abs(b.x0) < 1e-9 && Math.abs(b.y0) < 1e-9, 'its lower left corner is at 0, 0');
    close(b.w, 0.012 * 35 / 10, 2e-3, 'width follows the drawing (rect to the circle: 35 by 10)');
    const u = 0.012 / 10;
    close(cs.area() / (u * u), 200 - 16 + Math.PI * 25 - Math.PI * 4, 3e-3, 'area: rect minus the white hole plus the ring');
    ok(logo.left === 2, `the line and the open path are left out and counted (${logo.left})`);
    cs.delete();
    ok(await code(() => NT.readLogo(enc('<svg xmlns="http://www.w3.org/2000/svg"><path d="M0,0 L9,9" fill="none" stroke="#000"/></svg>'))) === 'logo.empty', 'an SVG with strokes only says there is nothing to raise');
    ok(await code(() => NT.readLogo(enc('nope'))) === 'logo.type', 'another file is refused');
    ok(await code(() => NT.readLogo(enc('<svg>' + ' '.repeat(NT.MAX_SVG) + '</svg>'))) === 'logo.big', 'an SVG over 1 MB is refused');
    let bomb = '<svg xmlns="http://www.w3.org/2000/svg"><defs><g id="a0"><rect width="1" height="1"/></g>';
    for (let i = 1; i < 8; i++) bomb += `<g id="a${i}">${`<use href="#a${i - 1}"/>`.repeat(12)}</g>`;
    ok(await code(() => NT.readLogo(enc(bomb + '</defs><use href="#a7"/></svg>'))) === 'logo.detail', 'references that multiply are refused');
    ok(await code(() => NT.readLogo(enc('<svg xmlns="http://www.w3.org/2000/svg"><polygon points="' + Array.from({ length: 25000 }, (_, i) => `${Math.round(Math.cos(i / 3979) * 999)},${Math.round(Math.sin(i / 3979) * 999) + (i % 2)}`).join(' ') + '"/></svg>'))) === 'logo.detail', 'too many points are refused');
    // PNG: a dark frame 80 x 40 with a light middle, on a white sheet 120 x 60
    const data = new Uint8Array(120 * 60).fill(255);
    for (let y = 10; y < 50; y++) for (let x = 20; x < 100; x++) if (!(y >= 20 && y < 40 && x >= 40 && x < 80)) data[y * 120 + x] = 0;
    const png = await R.writePng({ w: 120, h: 60, data });
    const pl = await NT.readLogo(png), pc = NT.logoCross(M, pl, 0.02), pb = bounds(pc);
    close(pb.h, 0.02, 1e-6, 'PNG logo at the typed height (white margins trimmed)');
    close(pb.w, 0.04, 1e-3, 'PNG logo width');
    close(pc.area(), 0.0008 - 0.0002, 5e-3, 'PNG logo area keeps the hole');
    ok(pc.toPolygons().reduce((n, l) => n + l.length, 0) <= 12, 'the outlines are simple');
    pc.delete();
    ok(await code(async () => NT.readLogo(await R.writePng({ w: 8, h: 8, data: new Uint8Array(64).fill(255) }))) === 'logo.empty', 'a blank picture says there is nothing to raise');
    const huge = png.slice(); new DataView(huge.buffer).setUint32(16, 20000); new DataView(huge.buffer).setUint32(20, 20000);
    ok(await code(() => NT.readLogo(huge)) === 'logo.pixels', 'a picture with too many pixels is refused before it is opened');
    // layout
    const lay = NT.tagLayout({ w: 0.03, h: 0.012 }, { w: 0.012, h: 0.012 }, 'left');
    ok(lay.w === 0.09 && lay.h === 0.05 && lay.logo[0] < lay.name[0], 'small content keeps the plain plate, logo left of the name');
    ok(NT.tagLayout({ w: 0.03, h: 0.012 }, { w: 0.012, h: 0.012 }, 'right').logo[0] > 0, 'logo right');
    const ab = NT.tagLayout({ w: 0.03, h: 0.012 }, { w: 0.012, h: 0.06 }, 'above');
    ok(ab.logo[1] > ab.name[1] + 0.012 && Math.abs(ab.h - (0.012 + 0.06 + 0.004 + 0.012)) < 1e-12, 'logo above: the plate grows in height');
    const wide = NT.tagLayout({ w: 0.15, h: 0.012 }, null, 'left');
    ok(Math.abs(wide.w - 0.162) < 1e-12 && Math.abs(wide.name[0] + 0.075) < 1e-12, 'a long name widens the plate and stays centered');
    // the pieces and their solids
    const q = NT.tagPieces(M, { name: 'ANNA 7', logo: pl, logoHeight: 0.012, side: 'left' });
    ok(q.name && q.logo && q.missing === 0, 'name and logo pieces');
    ok(bounds(q.logo).x0 + bounds(q.logo).w < bounds(q.name).x0, 'logo and name do not overlap');
    ok(q.ring.at[0] + 0.008 > -q.w / 2, 'the ring overlaps the plate');
    const model = new MD.Model();
    model.change('solids', (m) => {
      for (const [k, c] of [['name', q.name], ['logo', q.logo]]) {
        const d = T3.crossDef(M, m, c, { depth: 0.001, name: k }), info = MD.solidInfo(d);
        ok(info.closed, `${k}: a closed solid`);
        close(info.volume, c.area() * 0.001, 1e-2, `${k}: volume = outline area x raise`);
      }
    });
    q.name.delete(); q.logo.delete();
    // a kept copy placed in another model, or after Undo, where new ids are the copied ones again, is filled all the same
    const src = new MD.Model(), I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    const q2 = NT.tagPieces(M, { name: 'Bo' });
    const iid = src.change('tag', (m) => { const g = m.newDef('group', 'tag'); m.place(g, T3.crossDef(M, m, q2.name, { depth: 0.001, name: 'Bo' }).id, I); return m.place(m.context([]).def, g.id, I); });
    q2.name.delete();
    const clip = src.copyClip([], [{ t: 'i', id: iid }]);
    const filled = (mm) => { const g = mm.def([...mm.context([]).def.insts.values()][0].def); return g.insts.size === 1 && mm.def([...g.insts.values()][0].def).faces.size > 0; };
    const other = new MD.Model();
    other.change('paste', (m) => m.pasteClip([], clip, I));
    ok(filled(other), 'pasted into another model: the group has its letters');
    src.undo();
    src.change('paste', (m) => m.pasteClip([], clip, I));
    ok(filled(src), 'placed again after Undo: the group has its letters');
    const only = NT.tagPieces(M, { name: '  Bo  ' });
    ok(only.name && !only.logo && only.w === 0.09 && only.h === 0.05, 'a name alone on the plain plate size');
    only.name.delete();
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
