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
  // 0.16 MW.1718: the stud pieces reach 0.2 mm below z = 0, so that a cut or union leaves no skin
  const sunk = (id) => (['studHoles', 'studUnder', 'studsOnly'].includes(id) ? -0.0002 : 0);
  ok(S.SHAPES.length >= 64, `at least 64 recipes built (${S.SHAPES.length})`);
  ok(new Set(S.SHAPES.map((d) => d.id)).size === S.SHAPES.length, 'recipe ids are unique');
  ok(S.GROUPS.every((g) => S.SHAPES.some((d) => d.group === g)) && S.SHAPES.every((d) => S.GROUPS.includes(d.group)), 'every recipe is in a known group, every group has recipes');
  for (const d of S.SHAPES) {
    const sizes = S.shapeSizes(d.id), def = S.defaultSizes(d.id);
    ok(sizes.length > 0 && sizes.every((q) => (q.min > 0 || q.choices || q.auto || q.zero) && q.min <= q.def && q.def <= q.max), `${d.id}: size list with default inside limits`);
    const cases = { default: def, smallest: Object.fromEntries(sizes.map((q) => [q.k, q.min])), largest: Object.fromEntries(sizes.map((q) => [q.k, q.max])) };
    for (const [name, sz] of Object.entries(cases)) {
      const s = S.makeShape(d.id, sz), c = S.solidCheck(s);
      ok(c.errors.length === 0, `${d.id} ${name}: closed outward solid${c.errors.length ? ' ' + c.errors.join(',') : ''}`);
      ok(Math.abs(c.bbox.min[2] - sunk(d.id)) < 1e-9, `${d.id} ${name}: stands on the ground (z min ${c.bbox.min[2]})`);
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

  // 0.16 MW.997: the trapezohedron
  {
    section('Trapezohedron (0.16 MW.997)');
    const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const len = (a) => Math.hypot(...a);
    const def = S.defaultSizes('trapezohedron'), d0 = S.makeShape('trapezohedron', def), c0 = S.solidCheck(d0);
    ok(JSON.stringify(def) === '{"sides":5,"width":1,"depth":1,"height":1}', 'defaults: five sides, 1 x 1 x 1');
    ok(c0.errors.length === 0 && d0.pts.length === 12 && d0.faces.length === 10, 'defaults: closed, 12 points, 10 faces');
    for (let k = 0; k < 3; k++) close(c0.bbox.max[k] - c0.bbox.min[k], 1, 1e-9, `defaults: box side ${k}`);
    close(c0.bbox.min[2], 0, 1e-9, 'defaults: stands on z = 0');
    for (const sides of [3, 4, 5, 8, 13, 24]) {
      for (const [width, depth, height] of [[1, 1, 1], [2, 0.5, 3]]) {
        const s = S.makeShape('trapezohedron', { sides, width, depth, height }), c = S.solidCheck(s);
        ok(c.errors.length === 0 && s.faces.length === 2 * sides && s.pts.length === 2 * sides + 2, `${sides} sides: closed, ${2 * sides} faces`);
        [width, depth, height].forEach((w, k) => close(c.bbox.max[k] - c.bbox.min[k], w, 1e-9, `${sides} sides: box side ${k}`));
        let off = 0; const areas = [], edges = [];
        for (const f of s.faces) {
          const [a, b, cc, dd] = f.map((i) => s.pts[i]), n = cross(sub3(b, a), sub3(cc, a));
          off = Math.max(off, f.length === 4 ? Math.abs(n.reduce((t, v, k) => t + v * (dd[k] - a[k]), 0)) / len(n) : 1);
          areas.push((len(n) + len(cross(sub3(cc, a), sub3(dd, a)))) / 2);
          edges.push([len(sub3(b, a)), len(sub3(cc, b)), len(sub3(dd, cc)), len(sub3(a, dd))].sort((x, y) => x - y));
        }
        ok(off < 1e-9, `${sides} sides ${width}x${depth}x${height}: four-corner faces, flat (${off})`);
        if (width === depth) {
          ok(Math.max(...areas) - Math.min(...areas) < 1e-9, `${sides} sides: all faces have the same area`);
          ok(edges.every((e) => e.every((v, k) => Math.abs(v - edges[0][k]) < 1e-9)), `${sides} sides: all faces have the same edges`);
        }
      }
    }
    // three sides: six rhombs (four equal edges); a cube standing on a corner when height = 3 x ring radius / sqrt 2
    for (const height of [1, 3 / (Math.SQRT2 * 2 * Math.cos(Math.PI / 12))]) {
      const r = S.makeShape('trapezohedron', { sides: 3, width: 1, depth: 1, height });
      const el = r.faces.flatMap((f) => f.map((i, k) => len(sub3(r.pts[i], r.pts[f[(k + 1) % 4]]))));
      ok(r.faces.length === 6 && Math.max(...el) - Math.min(...el) < 1e-9, `3 sides, height ${height}: 6 rhombs with equal edges`);
    }
    const cl = (sides) => S.clampSizes('trapezohedron', { sides }).sides;
    ok(cl(2) === 3 && cl(25) === 24 && cl(4.6) === 5 && cl('text') === 5, 'sides are clamped: 2, 25, 4.6, text');
  }

  // 0.16 MW.906: the brick arch, checked from angles and radii
  {
    section('Brick arch (0.16 MW.906)');
    const def = S.defaultSizes('brickArch');
    const sol = (sz) => S.makeShape('brickArch', { ...def, ...sz });
    const zc0 = 0, D = def.depth, rk = def.rake, J = def.joint;
    const plan = S.brickArchPlan(def), s0 = sol({});
    ok(S.solidCheck(s0).errors.length === 0, 'defaults: closed solid');
    // span 1 half round: underside radius 0.5, ring k from 0.5 + k x 0.225; odd nearest to mid arc / 0.075
    ok(plan.rings.length === 2 && plan.rings[0].bricks === 25 && plan.rings[1].bricks === 35 && plan.total === 60, `25 and 35 bricks, 60 in all (got ${plan.rings.map((q) => q.bricks).join()})`);
    close(plan.radius, 0.5, 1e-12, 'underside radius');
    const radiusOf = (p, zc) => Math.hypot(p[0], p[2] - zc), rOuter = 0.5 + 2 * 0.225 - 0.01;
    const radii = s0.pts.map((p) => radiusOf(p, zc0));
    close(Math.max(...radii), rOuter, 1e-9, 'outer arc radius');
    close(Math.min(...radii), 0.5, 1e-9, 'underside arc radius');
    // the middle brick of each ring is symmetric about the vertical
    let vol = 0;
    plan.rings.forEach((q, k) => {
      const a = 0.5 + k * 0.225, b = a + 0.215, joint = J / a, brick = (Math.PI - (q.bricks - 1) * joint) / q.bricks;
      close(q.tFoot, a * brick, 1e-12, `ring ${k + 1} thickness at the underside`);
      close(q.tApex, b * brick, 1e-12, `ring ${k + 1} thickness at the top`);
      const front = s0.pts.filter((p) => Math.abs(p[1] + D / 2) < 1e-9 && Math.abs(radiusOf(p, zc0) - a) < 1e-9).map((p) => Math.atan2(p[0], p[2] - zc0));
      const lo = Math.max(...front.filter((t) => t < 0 && Math.abs(t + brick / 2) < 1e-6)), hi = Math.min(...front.filter((t) => t > 0 && Math.abs(t - brick / 2) < 1e-6));
      ok(Math.abs(lo + hi) < 1e-6 && Math.abs(hi - lo - brick) < 1e-6, `ring ${k + 1}: the key brick is centred on x = 0`);
      vol += ((b * b - a * a) / 2) * (Math.PI * D - (q.bricks - 1) * joint * 2 * rk);
    });
    vol += (((0.725 ** 2 - 0.715 ** 2) / 2) * Math.PI) * (D - 2 * rk);
    close(S.solidCheck(s0).volume / vol, 1, 0.005, 'volume = band less the joint grooves');
    // rise 0.5: underside through (+-0.5, springing) and (0, springing + 0.25); joints point at the centre
    const flat = sol({ rise: 0.5 }), Ri = (0.25 + 0.0625) / 0.5, zc = 0.25 - Ri;
    ok(flat.pts.some((p) => Math.abs(p[0] - 0.5) < 1e-9 && Math.abs(p[2]) < 1e-9) && flat.pts.some((p) => Math.abs(p[0] + 0.5) < 1e-9 && Math.abs(p[2]) < 1e-9), 'rise 0.5: springing points at x = +-0.5');
    ok(flat.pts.some((p) => Math.abs(p[0]) < 1e-9 && Math.abs(p[2] - 0.25) < 1e-9), 'rise 0.5: the underside reaches 0.25 at the crown');
    const phi = Math.atan2(0.5, Ri - 0.25), q0 = S.brickArchPlan({ ...def, rise: 0.5 }).rings[0];
    const brick = (2 * phi - (q0.bricks - 1) * (J / Ri)) / q0.bricks;
    for (const i of [1, 5]) {
      const t = -phi + i * brick + (i - 1) * (J / Ri);
      const on = (r) => flat.pts.some((p) => Math.abs(p[0] - r * Math.sin(t)) < 1e-4 && Math.abs(p[2] - zc - r * Math.cos(t)) < 1e-4);
      ok(on(Ri) && on(Ri + def.brickl), `joint ${i} runs towards the centre of the arc`);
    }
    // legs: jamb courses under the springing, half round and segmental, down to the ground
    for (const rise of [1, 0.5]) {
      const c = S.solidCheck(sol({ rise, legs: 0.6 }));
      ok(c.errors.length === 0 && Math.abs(c.bbox.min[2]) < 1e-9, `legs 0.6, rise ${rise}: closed, on the ground${c.errors.join()}`);
    }
    // the opening piece: its arc is on the underside radius, and its volume is the half disc (plus the legs)
    const op = sol({ piece: 1 }), oc = S.solidCheck(op);
    ok(oc.errors.length === 0, 'opening: closed solid');
    ok(op.pts.every((p) => Math.abs(p[2]) < 1e-9 || Math.abs(Math.hypot(p[0], p[2]) - 0.5) < 1e-9), 'opening: arc points on the underside radius');
    close(oc.volume / ((Math.PI * 0.25 / 2) * (D + 0.002)), 1, 0.005, 'opening volume = half disc x (depth + 2 mm)');
    close(S.solidCheck(sol({ piece: 1, legs: 0.5 })).volume / ((Math.PI * 0.25 / 2 + 0.5) * (D + 0.002)), 1, 0.005, 'opening with legs');
    close(oc.bbox.max[2], 0.5, 1e-12, 'opening: the crown is exactly at half the span');
    const inner = new Set(s0.pts.filter((p) => Math.abs(radiusOf(p, 0) - 0.5) < 1e-9).map((p) => p[0].toFixed(8) + ' ' + p[2].toFixed(8)));
    ok(op.pts.filter((p) => Math.abs(Math.hypot(p[0], p[2]) - 0.5) < 1e-9).every((p) => inner.has(p[0].toFixed(8) + ' ' + p[2].toFixed(8))), 'opening and arch share every point of the underside');
    for (const rings of [1, 2, 3]) ok(S.solidCheck(sol({ rings })).errors.length === 0 && S.brickArchPlan({ ...def, rings }).rings.length === rings, `${rings} ring(s): closed`);
    const many = { ...def, span: 5, brickt: 0.02, rings: 3 };
    const t0 = Date.now(), ms = S.makeShape('brickArch', many), took = Date.now() - t0, mp = S.brickArchPlan(many);
    ok(S.solidCheck(ms).errors.length === 0 && mp.capped && mp.rings.every((q) => q.bricks <= 199) && ms.faces.length < 60000, `span 5, 20 mm bricks: capped at 199, ${ms.faces.length} faces, ${took} ms`);
    ok(S.brickArchPlan(def).uneven.length === 0 && S.brickArchPlan({ ...def, brickl: 0.9, span: 0.3 }).uneven.length > 0, 'uneven bricks are reported, not refused');
  }

  // 0.16 MW.907: the brick capping, checked by hand
  {
    section('Brick capping (0.16 MW.907)');
    const def = S.defaultSizes('brickCap');
    const sol = (sz) => S.makeShape('brickCap', { ...def, ...sz }), plan = (sz) => S.brickCapPlan({ ...def, ...sz });
    const box = (sz) => { const c = S.solidCheck(sol(sz)); ok(c.errors.length === 0, `capping ${JSON.stringify(sz)}: closed ${c.errors.join()}`); return c.bbox; };
    const size = (b, w, m) => [0, 1, 2].forEach((a) => close(b.max[a] - b.min[a], w[a], 1e-9, `${m} size ${'xyz'[a]}`));
    size(box({}), [2, 0.215, 2 * 0.075 + 0.1025], 'defaults');
    const q = plan({});
    ok(q.courses.length === 2 && q.courses[0].whole === 8 && q.courses[0].cut === 1 && q.courses[1].whole === 8 && q.courses[1].cut === 2 && q.edge.whole === 26 && q.edge.cut === 1 && !q.limited, `courses of 9 and 10, 27 on edge, 4 cut (${JSON.stringify(q)})`);
    // joint positions on the front face (y = -W/2): the x of every corner of a course's bricks
    const s = sol({}), front = (z) => [...new Set(s.pts.filter((p) => Math.abs(p[1] + 0.1075) < 1e-9 && Math.abs(p[2] - z) < 1e-9).map((p) => +(p[0] + 1).toFixed(7)))].sort((x, y) => x - y);
    const c0 = front(0), c1 = front(0.14);
    ok(c0.includes(0.215) && c0.includes(0.225) && c1.includes(0.1025) && c1.includes(0.1125), `second course shifted by half a brick and half a joint (${c0.slice(0, 4)} / ${c1.slice(0, 4)})`);
    ok(s.pts.every((p) => Math.abs(p[0]) <= 1 + 1e-12) && s.pts.filter((p) => Math.abs(Math.abs(p[0]) - 1) < 1e-9).length >= 8, 'both ends flat at the typed length');
    ok(s.pts.some((p) => Math.abs(p[1] + 0.1075 - 0.004) < 1e-9) && s.pts.some((p) => Math.abs(p[2] - (0.2525 - 0.004)) < 1e-9), 'the mortar is rake behind the face and under the top');
    ok(s.pts.every((p) => p[2] > -1e-12), 'flat bottom');
    // volume by hand for one course on edge: core 2 x (0.215 - 0.008) x (0.1025 - 0.004) plus the brick parts outside it
    const bricks = 26 * 0.065 + 0.05, one = 2 * 0.207 * 0.0985 + bricks * (0.215 * 0.1025 - 0.207 * 0.0985);
    close(S.solidCheck(sol({ courses: 0 })).volume, one, 1e-9, 'courses 0: core plus bricks on edge');
    size(box({ courses: 0, edge: 0 }), [2, 0.215, 0.1025], 'courses 0, edge no (edge forced)');
    size(box({ courses: 3, edge: 0 }), [2, 0.215, 3 * 0.075 - 0.01], 'three courses without the edge');
    ok(plan({ courses: 3, edge: 0 }).edge.whole === 0, 'no bricks on edge counted');
    size(box({ wall: 0.1 }), [2, 0.1, 0.2525], 'wall thinner than a brick');
    size(box({ wall: 0.33 }), [2, 0.33, 0.2525], 'wall 0.33');
    ok(sol({ wall: 0.33, courses: 0 }).pts.some((p) => Math.abs(p[1] - (-0.165 + 0.215)) < 1e-9) && plan({ wall: 0.33, courses: 0 }).total === 54, 'wall 0.33: a part brick behind a joint');
    for (const length of [0.05, 0.226, 0.45, 2.00000001]) size(box({ length }), [length, 0.215, 0.2525], `length ${length}`);
    box({ bond: 0 }); box({ bond: 0.25, courses: 6 });
    const many = { length: 100, brickh: 0.02, joint: 0.001 };
    ok(plan(many).limited && plan(many).edge.whole + plan(many).edge.cut === 1500, 'at most 1500 bricks on edge');
    const t0 = Date.now(), ten = sol({ length: 10 });
    ok(S.solidCheck(ten).errors.length === 0, `length 10: ${ten.faces.length} faces in ${Date.now() - t0} ms`);
  }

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

  // which tabs the shelf shows
  const all = ['basic', 'flat', 'building', 'recent', 'mine'], hs = mem(); hs.removeItem = (k) => { delete hs.d[k]; };
  ok(X.loadHiddenTabs(hs, all).length === 0 && X.loadHiddenTabs(null, all).length === 0, 'tabs: nothing stored, or no store, hides nothing');
  ok(X.saveHiddenTabs(hs, ['mine', 'building'], all) && X.loadHiddenTabs(hs, all).join() === 'building,mine', 'tabs: the hidden ones come back, in the row order');
  hs.d[X.HIDDEN_KEY] = JSON.stringify(['flat', 'nope', 3, null, 'flat']);
  ok(X.loadHiddenTabs(hs, all).join() === 'flat', 'tabs: unknown names and other types are dropped');
  for (const bad of ['{broken', '"basic"', '7', 'null', '{"basic":1}', '["x","y"]', JSON.stringify(all), JSON.stringify([...all, 'x']), '[' + ' '.repeat(3000) + '"basic"]']) {
    hs.d[X.HIDDEN_KEY] = bad;
    ok(X.loadHiddenTabs(hs, all).length === 0, `tabs: a bad stored value shows every tab (${bad.slice(0, 14)})`);
  }
  delete hs.d[X.HIDDEN_KEY];
  ok(!X.saveHiddenTabs(hs, all, all) && !(X.HIDDEN_KEY in hs.d), 'tabs: a list that hides every tab is not stored');
  ok(X.saveHiddenTabs(hs, ['flat'], all) && X.saveHiddenTabs(hs, [], all) && !(X.HIDDEN_KEY in hs.d), 'tabs: showing all leaves nothing stored');
  const blocked = { getItem: () => { throw new Error('no'); }, setItem: () => { throw new Error('no'); }, removeItem: () => { throw new Error('no'); } };
  ok(X.loadHiddenTabs(blocked, all).length === 0 && X.saveHiddenTabs(blocked, ['flat'], all) === false && X.saveHiddenTabs(null, ['flat'], all) === false, 'tabs: a blocked store reads as nothing hidden and saving says false');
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
      if (c.errors.length || Math.abs(c.bbox.min[2] - sunk(d.id)) > 1e-9) bad++;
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
  // ---- 0.16 MW.1570: the name tag as a cable label (millimetres in the checks, metres in the code) ----
  section('Shapes shelf name tag cable label (0.16 MW.1570)');
  {
    const imp = (f) => import(pathToFileURL(path.join(APP, f)));
    const NT = await imp('shapes-shelf-nametag.js'), SL = await imp('solids.js'), MD = await imp('model.js'), P = await imp('shapes-shelf-place.js'), PR = await imp('print3d.js'), PM = await imp('print-mc.js');
    const M = await SL.manifold(() => import(pathToFileURL(path.join(ROOT, 'public_html/assets/vendor/manifold-3d/current/manifold.js')).href));
    const cable = { diameter: 0.005, grip: 20 };
    const q = NT.tagPieces(M, { name: 'USB-C', cable, ring: false });
    ok(q.body && !q.plate && !q.ring && q.name, 'USB-C: one body for plate and clip, no ring');
    const c = S.solidCheck(q.body);
    ok(c.closed && !c.errors.length, 'plate and clip: one closed solid ' + c.errors.join());
    ok(c.bbox.min[2] === 0, 'lowest point at z = 0');
    close(q.top, c.bbox.max[2], 1e-9, 'letters stand on the top of the plate');
    close(c.bbox.max[2] - q.lift, 0.003, 1e-9, 'the plate is 3 mm');
    ok(Math.abs(c.bbox.max[0] - c.bbox.min[0] - q.w) < 1e-9 && Math.abs(c.bbox.max[1] - c.bbox.min[1] - q.h) < 1e-9, 'plate size as for the plain tag');
    // as one triangle mesh: one shell
    const model = new MD.Model();
    model.change('p', (m) => { const d = m.newMeshDef(P.shapeMesh(q.body), 'Cable label'); m.place(m.context([]).def, d.id, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); });
    const mesh = PR.meshFromTriangles(PM.printTriangles(model).tris), rep = PR.printCheck(mesh);
    ok(rep.ok && rep.shells === 1, `print check: one shell, closed ${rep.problems.map((x) => x.kind).join()}`);
    // section across the tag: bore and opening, read from the solid itself
    const man = SL.toManifold(M, SL.defTris(model, model.context([]).def, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]), [0, 0, 0], 'label');
    const zc = q.section.center, loop = q.section.loop;
    const inBore = loop.filter(([u, z]) => Math.abs(Math.hypot(u, z - zc) - 0.0026) < 1e-9);
    ok(inBore.length > 40, `the bore is 5.2 mm across (${inBore.length} points on it)`);
    close(Math.max(...inBore.map((p) => p[0])) - Math.min(...inBore.map((p) => p[0])), 0.0052, 1e-3, 'bore width 5.2 mm');
    // the narrowest gap: points of the lips below the cable's middle
    const lips = loop.filter(([u, z]) => z < zc && Math.abs(u) < 0.004);
    const right = Math.min(...lips.filter((p) => p[0] > 0).map((p) => p[0])), left = Math.max(...lips.filter((p) => p[0] < 0).map((p) => p[0]));
    close(right - left, 0.004, 0.005, `opening 4.0 mm (${((right - left) * 1000).toFixed(3)})`);
    // a 5 mm rod along the tag: free in the bore, grips when pushed out through the opening
    const rod = (z) => M.Manifold.cylinder(q.w * 1.2, 0.0025, 0.0025, 96, true).rotate([0, 90, 0]).translate([0, 0, z]);
    const hit = (z) => { const r = rod(z), x = man.intersect(r); const v = x.isEmpty() ? 0 : x.volume(); const parts = x.isEmpty() ? 0 : x.decompose().length; r.delete(); x.delete(); return { v, parts }; };
    ok(hit(zc).v === 0, 'a 5 mm cable in the bore overlaps nothing');
    const lipZ = zc - (0.0026 + 0.0008) * Math.cos(Math.asin((0.002 + 0.0008) / 0.0034));
    ok(hit(lipZ).v > 1e-10 && hit(lipZ).parts === 2, `pushed through the opening it overlaps both lips (${hit(lipZ).parts})`);
    man.delete(); q.name.delete();
    // the smallest and largest cable
    for (const d of [0.002, 0.015]) {
      const s = NT.tagPieces(M, { cable: { diameter: d, grip: 20 }, ring: false }), r = S.solidCheck(s.body);
      ok(!r.errors.length && r.bbox.min[2] === 0 && !s.name, `cable ${d * 1000} mm: built without a name ${r.errors.join()}`);
      close(s.section.mouth, d * 0.8, 1e-9, 'opening = cable less grip');
    }
    for (const grip of [5, 40]) ok(!S.solidCheck(NT.tagPieces(M, { cable: { diameter: 0.002, grip } }).body).errors.length, `grip ${grip} on 2 mm: closed`);
    ok(NT.cableProblem(0.0019, 20) === 'small' && NT.cableProblem(0.016, 20) === 'big' && NT.cableProblem(0.002, 60) === 'mouth' && NT.cableProblem(0.005, 41) === 'grip', 'size, opening and grip are refused with codes');
    ok(NT.cableProblem(0.015, 20, 0.0223) === 'narrow' && NT.cableProblem(0.015, 20, 0.05) === '' && NT.cableProblem(0.015, 20, 0.0224) === '', 'the plate must be 4 mm wider than the clip (22.4 mm for 15 mm)');
    let code = ''; try { NT.tagPieces(M, { cable: { diameter: 0.016, grip: 20 } }); } catch (e) { code = e.message; }
    ok(code === 'cable.big', 'a 16 mm cable is refused');
    const tall = NT.tagPieces(M, { logo: { kind: 'svg', layers: [{ loops: [[[0, 0], [1, 0], [1, 8], [0, 8]]], rule: 'EvenOdd', cut: false }], tol: 0.001 }, logoHeight: 0.12, cable, ring: false });
    ok(tall.h > tall.w && !S.solidCheck(tall.body).errors.length && S.solidCheck(tall.body).bbox.max[1] - S.solidCheck(tall.body).bbox.min[1] > 0.1, 'a tall plate: the clip runs along its long middle line');
    tall.logo.delete();
    // off: the pieces as before
    const off = NT.tagPieces(M, { name: 'Bo' });
    ok(off.body === null && off.lift === 0 && off.top === 0.003 && off.plate.sizes.corner > 0 && off.ring.at.join() === [-0.052, 0, 0].join(), 'Cable label off: plate and ring as before');
    off.name.delete();
    ok(NT.tagPieces(M, { cable, ring: true }).ring.at[2] > 0.006, 'with the cord ring it sits at plate height');
    // printing without supports: the pose named in the help is standing on a short end
    const poses = { end: (p) => [p[2], p[1], -p[0]], edge: (p) => [p[0], -p[2], p[1]], up: (p) => p };
    const over = (turn) => PR.printCheck({ positions: Float64Array.from(mesh.positions, (v, i) => turn([mesh.positions[i - (i % 3)], mesh.positions[i - (i % 3) + 1], mesh.positions[i - (i % 3) + 2]])[i % 3]), indices: mesh.indices }, { faces: true });
    ok(over(poses.end).overhangArea === 0 && over(poses.end).overhangFaces.length === 0, 'on a short end: nothing over 45 degrees');
    ok(over(poses.edge).overhangArea > 0 && over(poses.up).overhangArea > 0, 'on a long edge or name up it would need support');
    // and with the name on: the print check gives no overhang warning on the end pose
    const full = new MD.Model(), T3 = await imp('text3d.js'), I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    const w = NT.tagPieces(M, { name: 'USB-C', cable, ring: false });
    full.change('p', (m) => { m.place(m.context([]).def, m.newMeshDef(P.shapeMesh(w.body), 'Cable label').id, I); m.place(m.context([]).def, T3.crossDef(M, m, w.name, { depth: 0.001, name: 'n' }).id, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, w.top, 1]); });
    w.name.delete();
    const fm = PR.meshFromTriangles(PM.printTriangles(full).tris);
    const fr = PR.printCheck({ positions: Float64Array.from(fm.positions, (v, i) => poses.end([fm.positions[i - (i % 3)], fm.positions[i - (i % 3) + 1], fm.positions[i - (i % 3) + 2]])[i % 3]), indices: fm.indices });
    ok(!fr.warnings.some((x) => x.kind === 'overhang'), `with the name, on its end: no overhang warning (${fr.overhangArea})`);
    const stl = PR.stlBinary(fm);
    ok(stl.length > 84 && new DataView(stl.buffer, stl.byteOffset).getUint32(80, true) === fm.indices.length / 3, 'STL written');
  }
  section('Head form (0.16 MW.998)');
  {
    const def = S.defaultSizes('headForm'), solid = (sz) => S.makeShape('headForm', { ...def, ...sz });
    const basic = S.SHAPES.filter((d) => d.group === 'basic');
    ok(basic.at(-1).id === 'headForm', 'the head form is the last of the basic solids');
    const box = (s) => S.solidCheck(s).bbox, span = (s, z, a) => { const v = s.pts.filter((q) => Math.abs(q[2] - z) < 1e-9).map((q) => q[a]); return Math.max(...v) - Math.min(...v); };
    const s = solid({}), c = S.solidCheck(s), bb = c.bbox;
    ok(c.closed && !c.errors.length && c.volume > 0, 'defaults: closed, no errors, volume ' + c.volume);
    [0.155, 0.195, 0.29].forEach((w, a) => close(bb.max[a] - bb.min[a], w, 1e-6, `defaults: box ${a}`));
    close(bb.min[2], 0, 1e-12, 'lowest point z = 0');
    close(bb.min[0] + bb.max[0], 0, 1e-9, 'centered in x'); close(bb.min[1] + bb.max[1], 0, 1e-9, 'centered in y');
    const mirrored = (m) => m.pts.every((q) => m.pts.some((r) => Math.abs(r[0] + q[0]) < 1e-9 && Math.abs(r[1] - q[1]) < 1e-9 && Math.abs(r[2] - q[2]) < 1e-9));
    ok(mirrored(s), 'left and right are mirror images');
    const zs = [...new Set(s.pts.map((q) => q[2]))].sort((a, b) => a - b), plan = S.headFormPlan(def);
    ok(zs.every((z) => span(s, z, 0) <= def.width + 1e-9 && span(s, z, 1) <= def.depth + 1e-9), 'no ring wider than the width or deeper than the depth');
    const widest = zs.reduce((a, z) => (span(s, z, 0) > span(s, a, 0) ? z : a), zs[0]), bi = zs.findIndex((z) => Math.abs(z - plan.browZ) < 1e-9);
    ok(Math.abs(zs.indexOf(widest) - bi) <= 1, 'the widest ring is at the brow');
    close(plan.browZ, 0.06 + 0.23 * 0.62, 1e-12, 'brow height');
    close(span(s, 0.06, 0), 0.6 * 0.155, 0.02, 'chin ring is jaw x width');
    ok(zs.filter((z) => z > plan.browZ - 1e-9).length >= 25 && zs.filter((z) => z >= 0.06 - 1e-9 && z < plan.browZ).length >= 12 && zs.filter((z) => z < 0.06).length >= 4, 'rings: cranium, jaw, neck');
    ok(plan.round > Math.PI * 0.172 && plan.round < 0.6, 'the way round the brow ' + plan.round);
    ok(S.headFormPlan({ ...def, width: 0.175 }).round > plan.round, 'it grows with the width');
    const flat = solid({ flat: 0.2 }), top = 0.06 + 0.8 * 0.23;
    close(box(flat).max[2], top, 1e-12, 'flat 0.2: the top is at neck + 0.8 x height');
    ok(flat.faces.filter((f) => f.every((i) => Math.abs(flat.pts[i][2] - top) < 1e-9)).length === 1, 'flat 0.2: one flat polygon on top');
    const bare = solid({ neck: 0, flat: 0.1 });
    close(box(bare).max[2], 0.23 * 0.9, 1e-12, 'no neck: height x (1 - flat)');
    close(span(bare, 0, 0), 0.6 * 0.155, 0.02, 'no neck: the bottom is the chin');
    ok(bare.faces.filter((f) => f.every((i) => Math.abs(bare.pts[i][2]) < 1e-9)).length === 1, 'no neck: one flat bottom');
    // every size at its least and its most, one at a time and all at once; and the flat cut against a high brow
    const sizes = S.shapeSizes('headForm'), all = (k) => Object.fromEntries(sizes.map((q) => [q.k, q[k]]));
    const cases = [all('min'), all('max'), { flat: 0.3, brow: 0.2 }, ...sizes.flatMap((q) => [{ [q.k]: q.min }, { [q.k]: q.max }])];
    ok(cases.every((sz) => {
      const m = solid(sz), r = S.solidCheck(m), w = { ...def, ...sz };
      return !r.errors.length && Math.abs(r.bbox.max[0] - r.bbox.min[0] - w.width) < 1e-9 && Math.abs(r.bbox.max[1] - r.bbox.min[1] - w.depth) < 1e-9 && mirrored(m);
    }), `${cases.length} extreme cases: closed, the box as typed, mirrored`);
    close(S.headFormPlan({ brow: 0.2, flat: 0.3 }).flat, 0.18, 1e-12, 'the flat cut stays above the brow');
  }

  {
    const { touchDrag } = await import(pathToFileURL(path.join(APP, 'shapes-shelf-touch.js')));
    section('Shapes shelf touch drag (0.16 MW.1091)');
    let d = touchDrag();
    ok(d.down(0, 0, 0) === 'wait' && d.move(2, 3, 50) === 'wait', 'a small move before the hold waits');
    ok(d.move(0, 60, 100) === 'scroll' && d.up(0, 60, 120) === 'none', 'a move beyond the slop before the hold is a scroll, and the lift places nothing');
    d = touchDrag(); d.down(5, 5, 1000);
    ok(d.move(7, 6, 1300) === 'drag' && d.move(200, 100, 1320) === 'drag' && d.up(200, 100, 1340) === 'drop', 'held 300 ms: armed, then every move drags and the lift drops');
    d = touchDrag(); d.down(5, 5, 0);
    ok(d.arm(100) === false && d.arm(250) === true && d.move(90, 90, 260) === 'drag', 'the timer arms after the hold time');
    ok(d.cancel() === 'none' && d.move(1, 1, 300) === 'none' && d.up(1, 1, 310) === 'none', 'cancel ends it: no drag, no drop');
    d = touchDrag(); d.down(5, 5, 0);
    ok(d.up(5, 5, 80) === 'none', 'a quick tap is not a drop');
    d = touchDrag({ holdMs: 100, slop: 30 }); d.down(0, 0, 0);
    ok(d.move(20, 0, 50) === 'wait' && d.move(21, 0, 120) === 'drag', 'holdMs and slop can be set');
  }
  // ---- 0.16 MW.1565: the curved arrow (millimetres worked out by hand, in metres here) ----
  section('Shapes shelf curved arrow (0.16 MW.1565)');
  {
    const P = await import(pathToFileURL(path.join(APP, 'shapes-shelf-place.js')));
    const base = { radius: 0.04, sweep: 120, shaft: 0.008, headw: 0.02, headl: 0.018, thickness: 0.003 };
    const mm = (v) => +(v * 1000).toFixed(3), rad = (d) => (d * Math.PI) / 180;
    // one head: x from the inner shaft end (36 cos 60 = 18) to the outer shaft at angle 0 (44); y from -44 sin 60 to the tip 40 sin 60
    // both ends: x from the tips (40 cos 60 = 20) to 44; y to the tips, +-40 sin 60
    for (const [heads, x0, x1, y0, y1] of [[0, 18, 44, -44 * Math.sin(rad(60)), 40 * Math.sin(rad(60))], [1, 20, 44, -40 * Math.sin(rad(60)), 40 * Math.sin(rad(60))]]) {
      const n = heads ? 'both ends' : 'one end', sol = S.makeShape('curvedArrow', { ...base, heads }), c = S.solidCheck(sol);
      const size = [0, 1, 2].map((i) => mm(c.bbox.max[i] - c.bbox.min[i]));
      ok(c.errors.length === 0 && c.bbox.min[2] === 0, `curved arrow ${n}: closed solid on the ground`);
      ok(Math.abs(size[0] - (x1 - x0)) < 0.002 && Math.abs(size[1] - (y1 - y0)) < 0.002 && size[2] === 3, `curved arrow ${n}: box ${size} mm, want ${x1 - x0} x ${(y1 - y0).toFixed(3)} x 3`);
      // shaft: width x (arc - heads x head length); each head: head width x head length / 2
      const h = heads ? 2 : 1, vol = 3 * (8 * (40 * rad(120) - h * 18) + (h * 20 * 18) / 2);
      close(c.volume * 1e9, vol, 0.01, `curved arrow ${n}: volume in mm³`);
      // the circle's centre is where the box puts it: the tips are 40 mm from it, at +-60 degrees
      // (the first point of the outline is the outer shaft's start)
      const a0 = -rad(60) + (heads ? 18 / 40 : 0), cx = sol.pts[0][0] - 0.044 * Math.cos(a0), cy = sol.pts[0][1] - 0.044 * Math.sin(a0);
      ok(Math.abs(cx + (x0 + x1) / 2000) < 1e-7 && Math.abs(cy + (y0 + y1) / 2000) < 1e-7, `curved arrow ${n}: the box is centred on the shape`);
      for (const sign of heads ? [1, -1] : [1]) {
        const want = [cx + 0.04 * Math.cos(rad(60)), cy + sign * 0.04 * Math.sin(rad(60))];
        const near = sol.pts.reduce((a, q) => { const d = Math.hypot(q[0] - want[0], q[1] - want[1]); return d < a.d ? { d, q } : a; }, { d: Infinity });
        ok(near.d < 0.00006 && Math.abs(Math.hypot(near.q[0] - cx, near.q[1] - cy) - 0.04) < 0.00006, `curved arrow ${n}: a tip 40 mm from the centre`);
      }
      // no chord more than 0.05 mm off: the middle of every edge along an arc of the shaft
      const bottom = sol.faces[0].map((i) => sol.pts[i]);
      let worst = 0, arcs = 0;
      bottom.forEach((a, i) => {
        const b = bottom[(i + 1) % bottom.length];
        for (const r of [0.044, 0.036]) {
          if (Math.abs(Math.hypot(a[0] - cx, a[1] - cy) - r) < 2e-5 && Math.abs(Math.hypot(b[0] - cx, b[1] - cy) - r) < 2e-5) { arcs++; worst = Math.max(worst, r - Math.hypot((a[0] + b[0]) / 2 - cx, (a[1] + b[1]) / 2 - cy)); }
        }
      });
      ok(arcs >= 16 && worst <= 0.00007, `curved arrow ${n}: ${arcs} shaft chords, at most ${mm(worst)} mm off`);
    }
    const round = S.makeShape('curvedArrow', { radius: 0.006, sweep: 340, shaft: 0.004, headw: 0.0118, headl: 0.008, thickness: 0.002, heads: 1 }), rc = S.solidCheck(round);
    ok(rc.errors.length === 0, 'curved arrow 340 degrees, small radius: one closed body');
    const near = (sg) => round.pts.filter((q) => Math.sign(q[1]) === sg);
    let gap = Infinity;
    const tips = (sg) => near(sg).filter((q) => q[0] > 0);
    for (const a of tips(1)) for (const b of tips(-1)) gap = Math.min(gap, Math.hypot(a[0] - b[0], a[1] - b[1]));
    ok(gap > 0.0001, `curved arrow 340 degrees: the ends do not touch (${mm(gap)} mm apart)`);
    const cut = S.clampSizes('curvedArrow', { ...base, sweep: 30, headl: 0.5, headw: 0.001, shaft: 0.008, heads: 1 });
    close(cut.headl, 0.9 * 0.04 * rad(30) / 2, 1e-9, 'curved arrow: two heads leave a tenth of the arc');
    close(cut.headw, 0.0085, 1e-9, 'curved arrow: the head is at least a step wider than the shaft');
    const wide = S.clampSizes('curvedArrow', { ...base, radius: 0.005, shaft: 0.05, headw: 0.05 });
    ok(wide.headw / 2 < wide.radius && wide.shaft < wide.headw, `curved arrow: half the head stays inside the radius (${mm(wide.headw)}, shaft ${mm(wide.shaft)})`);
    for (const sz of [cut, wide]) ok(S.solidCheck(S.makeShape('curvedArrow', sz)).errors.length === 0, 'curved arrow: closed after the limits');
    ok(JSON.stringify(S.clampSizes('curvedArrow', cut)) === JSON.stringify(cut), 'curved arrow: the limits settle at once');
    ok(P.handleSizes('curvedArrow').map((q) => q.k).join() === 'radius,thickness', 'curved arrow handles: radius and thickness');
    const def = S.defaultSizes('curvedArrow'), hp = P.handlePoint('curvedArrow', def, 'radius'), box = S.solidCheck(S.makeShape('curvedArrow', def)).bbox;
    ok(Math.abs(hp[0] - box.max[0]) < 1e-3 && hp[0] > 0, 'curved arrow: the radius handle is on the outer side');
    close(P.sizeFromDrag('curvedArrow', 'radius', def, [0.2, 0, 0]), def.radius + 0.2, 1e-12, 'curved arrow: dragging out adds to the radius');
    ok(S.SHAPES.findIndex((q) => q.id === 'curvedArrow') === S.SHAPES.findIndex((q) => q.id === 'arrow') + 1, 'curved arrow: beside the arrow');
  }
  // 0.16 MW.1717: the model house roof
  {
    section('House roof (0.16 MW.1717)');
    const P = await import(pathToFileURL(path.join(APP, 'shapes-shelf-place.js')));
    const T = Math.tan((35 * Math.PI) / 180);
    const base = { ...S.defaultSizes('houseRoof'), walllength: 60, wallwidth: 40, overhang: 3, roofpitch: 35, eaves: 1, upperpitch: 20, seatdepth: 2, seatclear: 0.2 };
    const solid = (sz) => { const s = S.makeShape('houseRoof', sz), c = S.solidCheck(s); return { s, c }; };
    ok(S.SHAPES.length >= 76 && S.shapeSizes('houseRoof')[0].choices.join() === 'gable,hip,halfhip,gambrel,mansard,shed', 'house roof: a new shape, the six forms in their stored order');
    ok(S.shapeSizes('roof').map((q) => q.k).join() === 'width,length,height', 'the old Roof piece keeps its sizes');
    for (const [name, sz] of [['base', base], ['narrow', { ...base, walllength: 30 }], ['square', { ...base, walllength: 40 }], ['equal pitches', { ...base, upperpitch: 35 }], ['seat', { ...base, seat: 1 }], ['steep short', { ...base, roofpitch: 75, upperpitch: 5, walllength: 10, breakat: 0.1, hipped: 0.9 }], ['no overhang', { ...base, overhang: 0 }]]) {
      for (let form = 0; form < 6; form++) {
        const { c } = solid({ ...sz, form });
        ok(c.errors.length === 0 && Math.abs(c.bbox.min[2]) < 1e-9, `house roof ${name}, form ${form}: closed solid on the ground ${c.errors.join()}`);
      }
    }
    const g = solid(base), H = 23 * T;
    close(g.c.bbox.max[0] - g.c.bbox.min[0], 66, 1e-12, 'gable: 66 over the eaves');
    close(g.c.bbox.max[1] - g.c.bbox.min[1], 46, 1e-12, 'gable: 46 over the eaves');
    close(g.c.bbox.max[2], H + 1, 1e-12, 'gable: ridge height tan 35 x 23 plus the edge');
    close(S.houseRoofPlan(base).height, H + 1, 1e-12, 'the plan says the same ridge height');
    close(g.c.volume, 66 * 46 * 1 + 66 * 23 * H, 1e-9, 'gable volume');
    close(solid({ ...base, form: 1 }).c.volume, 66 * 46 + (H * 46 * (2 * 66 + 20)) / 6, 1e-9, 'hip volume');
    close(solid({ ...base, form: 5 }).c.volume, 66 * 46 + (66 * 46 * 46 * T) / 2, 1e-9, 'shed volume');
    // the number of slopes: faces less the underside and the four sides
    const slopes = (form) => solid({ ...base, form }).s.faces.length - 5;
    ok([0, 1, 2, 3, 4, 5].map(slopes).join() === '2,4,4,4,8,1', 'slopes: gable 2, hip 4, half-hip 4, gambrel 4, mansard 8, shed 1 (' + [0, 1, 2, 3, 4, 5].map(slopes) + ')');
    ok(S.houseRoofPlan({ ...base, form: 1, walllength: 30 }).pyramid && !S.houseRoofPlan({ ...base, form: 1 }).pyramid, 'a hip too short for a ridge is a pyramid');
    close(solid({ ...base, form: 1, walllength: 30 }).c.bbox.max[2], H + 1, 1e-12, 'the pyramid keeps the ridge height');
    // the seat: a recess of the walls plus the clearance
    const q = solid({ ...base, seat: 1 }), under = q.s.pts.filter((p) => Math.abs(p[2] - 2) < 1e-12);
    ok(under.length === 4, 'seat: four corners at the seat depth');
    close(Math.max(...under.map((p) => p[0])) * 2, 60.2, 1e-12, 'seat 60.2 long');
    close(Math.max(...under.map((p) => p[1])) * 2, 40.2, 1e-12, 'seat 40.2 wide');
    close(g.c.volume - q.c.volume, 60.2 * 40.2 * 2, 1e-9, 'seat volume taken out');
    // refusals
    ok(S.shapeProblem('houseRoof', base) === null && S.shapeProblem('houseRoof', { ...base, seat: 1 }) === null, 'good sizes are not refused');
    ok(S.shapeProblem('houseRoof', { ...base, form: 3, upperpitch: 50 }) === 'upper' && S.shapeProblem('houseRoof', { ...base, form: 0, upperpitch: 50 }) === null, 'an upper pitch steeper than the lower is refused for gambrel and mansard only');
    ok(S.shapeProblem('houseRoof', { ...base, seat: 1, seatdepth: 20 }) === 'deep', 'a seat through the slope is refused');
    ok(S.shapeProblem('houseRoof', { ...base, seat: 1, overhang: 0 }) === 'rim', 'a seat with no rim is refused');
    ok(S.clampSizes('houseRoof', { ...base, breakat: 2, hipped: 0 }).breakat === 0.9 && S.clampSizes('houseRoof', { ...base, hipped: 0 }).hipped === 0.1, 'break and hipped part stay within 0.1 to 0.9');
    ok(S.clampSizes('houseRoof', { ...base, roofpitch: 80 }).roofpitch === 75 && S.shapeSizes('houseRoof').find((x) => x.k === 'roofpitch').angle, 'the pitch is an angle, 5 to 75');
    // handles
    ok(P.handleSizes('houseRoof').map((x) => x.k).join() === 'walllength,wallwidth,overhang,roofpitch', 'handles: length, width, overhang, pitch');
    const hp = P.handlePoint('houseRoof', base, 'roofpitch');
    ok(hp[0] === 0 && hp[1] === 0 && Math.abs(hp[2] - H - 1) < 1e-9, 'the pitch handle is at the ridge');
    close(P.sizeFromDrag('houseRoof', 'roofpitch', base, [0, 0, 23 - H]), 45, 1e-9, 'dragging the ridge up to the half width gives 45 degrees');
    for (let form = 0; form < 6; form++) {
      const from = { ...base, form }, to = P.sizeFromDrag('houseRoof', 'roofpitch', from, [0, 0, 1.5]);
      close(S.houseRoofPlan({ ...from, roofpitch: to }).rise - S.houseRoofPlan(from).rise, 1.5, 1e-9, `form ${form}: the ridge follows the handle`);
    }
    close(P.sizeFromDrag('houseRoof', 'overhang', base, [1, 0, 0]), 4, 1e-12, 'overhang handle moves one to one');
    // the assistant tools
    const A = await import(pathToFileURL(path.join(APP, 'shapes-shelf-agent.js')));
    const MD = await import(pathToFileURL(path.join(APP, 'model.js')));
    const m = new MD.Model(); m.units = 'mm';
    const call = (fn, x) => m.change('Assistant: x', (mm) => fn(mm, x, 'mm'));
    const got = call(A.addShape, { shape: 'houseRoof', fields: { form: 'gambrel', wallLength: 60, wallWidth: 40, overhang: 3, pitch: 35 }, at: [0, 0] });
    ok(got.made.form === 'gambrel' && got.made.pitch === 35 && got.size[0] === '66 mm' && got.size[1] === '46 mm', 'shape_add: a gambrel roof ' + JSON.stringify(got.size));
    const listed = A.shapeList('mm').find((x) => x.shape === 'houseRoof').fields.find((f) => f.field === 'pitch');
    ok(listed.type === 'angle' && listed.unit === 'degrees' && listed.default === 35 && listed.min === 5 && listed.max === 75, 'shapes_list: the pitch in degrees');
    const refused = (x, re) => { let msg = ''; try { call(A.resizeShape, x); } catch (e) { msg = e.message; } ok(re.test(msg), 'refused: ' + msg); };
    refused({ id: got.id, fields: { pitch: 80 } }, /pitch goes from 5 to 75/);
    refused({ id: got.id, fields: { upperPitch: 50 } }, /upper pitch cannot be steeper/);
    refused({ id: got.id, fields: { seat: 'yes', seatDepth: 90 } }, /too deep/);
    ok(call(A.resizeShape, { id: got.id, fields: { pitch: '50 deg', form: 'half-hip' } }).made.form === 'half-hip', 'shape_resize takes half-hip and degrees');
  }

  // 0.16 MW.1719: the egg as a shell and as two halves
  {
    section('Egg halves, joints, base, hole, crack (0.16 MW.1719)');
    const E = await import(pathToFileURL(path.join(APP, 'shapes-shelf-egg.js')));
    const A = await import(pathToFileURL(path.join(APP, 'shapes-shelf-agent.js')));
    const def = S.defaultSizes('egg'), base = { ...def, radius: 0.021, height: 0.06 };
    const old = [];
    for (let i = 0; i < 25; i++) { const t = -Math.PI / 2 + (Math.PI * i) / 24, r = i === 0 || i === 24 ? 0 : 0.021 * Math.cos(t) * (1 - 0.22 * Math.sin(t)), z = (0.06 * (1 + Math.sin(t))) / 2; for (let k = 0; k < (r ? 48 : 1); k++) old.push(r ? [r * Math.cos((2 * Math.PI * k) / 48), r * Math.sin((2 * Math.PI * k) / 48), z] : [0, 0, z]); }
    ok(JSON.stringify(S.makeShape('egg', base).pts) === JSON.stringify(old), 'egg: the default is the old mesh, point for point');
    ok(JSON.stringify(S.makeShape('egg', { radius: 0.021, height: 0.06 }).pts) === JSON.stringify(old), 'egg: a saved recipe with only radius and height is the old egg');
    const shells = (s) => { const up = s.pts.map((_, i) => i), f = (i) => (up[i] === i ? i : (up[i] = f(up[i]))); for (const x of s.faces) for (const v of x) up[f(v)] = f(x[0]); return new Set(s.faces.map((x) => f(x[0]))).size; };
    // every combination at three sizes
    let tried = 0; const broken = [];
    for (const [radius, height] of [[0.021, 0.06], [0.35, 1], [0.012, 0.034]]) {
      for (const make of [0, 1]) for (const hollow of make ? [0] : [0, 1]) for (const joint of make ? [0, 1, 2] : [0]) for (const edge of make ? [0, 1] : [0]) for (const bs of [0, 1]) for (const hole of [0, 1]) {
        const p = { ...base, radius, height, make, hollow, joint, edge, base: bs, hole }, q = E.eggPlan(p);
        if (q.problem) { if (!(q.problem.code === 'threadcrack' && joint === 2 && edge)) broken.push(JSON.stringify([p, q.problem])); continue; }
        tried++;
        const s = S.makeShape('egg', p), c = S.solidCheck(s), n = make ? 2 : hollow && !hole ? 2 : 1;
        if (c.errors.length || shells(s) !== n || Math.abs(c.bbox.min[2]) > 1e-9) broken.push(JSON.stringify([p, c.errors, shells(s), c.bbox.min[2]]));
      }
    }
    ok(!broken.length && tried === 3 * 28, `egg: every combination of make, joint, edge, base and hole at three sizes is closed, outward and on the ground (${tried}; ${broken.slice(0, 3).join(' ')})`);
    // volumes against worked figures: the outline integrated finely
    const R = 0.021, H = 0.06, w = 0.0016, rz = (z) => { const u = (2 * z) / H - 1; return R * Math.sqrt(Math.max(0, 1 - u * u)) * (1 - 0.22 * u); };
    const outline = Array.from({ length: 3001 }, (_, i) => { const t = -Math.PI / 2 + (Math.PI * i) / 3000, z = (H * (1 + Math.sin(t))) / 2; return [rz(z), z]; });
    let inside = 0; const N = 800;
    for (let i = 0; i < N; i++) { const z = (H * (i + 0.5)) / N; let r = Infinity; for (const [a, b] of outline) { const d = z - b; if (Math.abs(d) <= w) r = Math.min(r, a - Math.sqrt(w * w - d * d)); } if (Number.isFinite(r) && r > 0) inside += (Math.PI * r * r * H) / N; }
    const sides = (48 / (2 * Math.PI)) * Math.sin((2 * Math.PI) / 48), vol = (p) => S.solidCheck(S.makeShape('egg', p)).volume;
    const outerV = vol(base);
    close(vol({ ...base, hollow: 1 }), outerV - inside * sides, outerV * 0.004, 'egg: hollow, wall 1.6 mm: outer less inner');
    ok(vol({ ...base, hole: 1 }) < outerV && vol({ ...base, hole: 1 }) > outerV - Math.PI * 0.0015 ** 2 * H * 1.2, 'egg: the string hole takes its cylinder from a solid egg');
    const based = S.solidCheck(S.makeShape('egg', { ...base, base: 1 }));
    close(Math.max(...S.makeShape('egg', { ...base, base: 1 }).pts.filter((q) => q[2] < 1e-9).map((q) => Math.hypot(q[0], q[1]))) / Math.max(...old.map((q) => Math.hypot(q[0], q[1]))), 0.4, 0.004, 'egg: flat base 0.4 of the widest');
    ok(based.bbox.max[2] < H - 1e-4, 'egg: the flat base cuts the bottom off');
    // the two halves, put back together: {lower, upper} triangles in the egg's own axes
    const parts = (p) => {
      const s = S.makeShape('egg', p), up = s.pts.map((_, i) => i), f = (i) => (up[i] === i ? i : (up[i] = f(up[i])));
      for (const x of s.faces) for (const v of x) up[f(v)] = f(x[0]);
      const q = E.eggPlan(p), dx = p.radius * 1.03 + Math.max(0.003, 0.2 * p.radius) / 2;
      const zTop = p.base ? Math.max(...s.pts.filter((v) => v[0] > 0).map((v) => v[2])) : p.height;
      const upperTop = p.base ? (() => { let a = p.height * 0.7, b = p.height; const want = Math.max(p.hole ? p.holed + 0.002 : 0, 0.003) / 2; for (let i = 0; i < 60; i++) { const m = (a + b) / 2, u = (2 * m) / p.height - 1; if (p.radius * Math.sqrt(1 - u * u) * (1 - 0.22 * u) > want) a = m; else b = m; } return a; })() : p.height;
      const out = { lower: [], upper: [], q, zTop };
      for (const x of s.faces) {
        const isUp = s.pts[x[0]][0] > 0;
        const v = x.map((i) => { const [a, b, c] = s.pts[i]; return isUp ? [a - dx, -b, upperTop - c] : [a + dx, b, c + (q.zBase || 0)]; });
        for (let i = 1; i + 1 < v.length; i++) out[isUp ? 'upper' : 'lower'].push([v[0], v[i], v[i + 1]]);
      }
      return out;
    };
    // the section of triangles by the half plane at angle a, as segments in (r, z)
    const cut = (tris, a) => {
      const n = [-Math.sin(a), Math.cos(a)], u = [Math.cos(a), Math.sin(a)], segs = [];
      for (const t of tris) {
        const d = t.map((v) => v[0] * n[0] + v[1] * n[1]), hit = [];
        for (let i = 0; i < 3; i++) { const j = (i + 1) % 3; if ((d[i] < 0) !== (d[j] < 0)) { const k = d[i] / (d[i] - d[j]), q = [0, 1, 2].map((m) => t[i][m] + (t[j][m] - t[i][m]) * k); hit.push([q[0] * u[0] + q[1] * u[1], q[2]]); } }
        if (hit.length === 2 && hit[0][0] > 0 && hit[1][0] > 0) segs.push(hit);
      }
      return segs;
    };
    const dPS = (p, [a, b]) => { const x = b[0] - a[0], y = b[1] - a[1], k = Math.max(0, Math.min(1, ((p[0] - a[0]) * x + (p[1] - a[1]) * y) / (x * x + y * y || 1))); return Math.hypot(p[0] - a[0] - k * x, p[1] - a[1] - k * y); };
    // the least distance between the two sections above height z
    const gap = (g, a, z) => {
      const clip = (segs) => segs.flatMap(([p, q]) => { if (p[1] < z && q[1] < z) return []; if (p[1] >= z && q[1] >= z) return [[p, q]]; const k = (z - p[1]) / (q[1] - p[1]), m = [p[0] + (q[0] - p[0]) * k, z]; return [p[1] < z ? [m, q] : [p, m]]; });
      const L = clip(cut(g.lower, a)), U = clip(cut(g.upper, a));
      let best = Infinity;
      for (const s of L) for (const t of U) for (const p of s) best = Math.min(best, dPS(p, t));
      for (const s of U) for (const t of L) for (const p of s) best = Math.min(best, dPS(p, t));
      return best;
    };
    const angles = [0.011, 1.583, 3.155, 4.9];   // (270 degrees is one of the bead's slits)
    for (const [joint, name, wall, clearance] of [[0, 'slip fit', 0.0016, 0.0002], [0, 'slip fit, thick wall', 0.003, 0.0004], [1, 'click bead', 0.0016, 0.0002], [2, 'thread', 0.0016, 0.0002], [2, 'thread, thick wall', 0.0025, 0.0003]]) {
      const p = { ...base, make: 1, joint, wall, clearance }, g = parts(p);
      const found = angles.map((a) => gap(g, a, g.q.split + 0.00005));
      ok(found.every((d) => d > clearance * 0.96 && d < clearance * 1.04), `egg ${name}: collar and recess are ${(clearance * 1000).toFixed(2)} mm apart at four angles (${found.map((d) => (d * 1000).toFixed(3)).join(' ')})`);
      const rim = (tris, pick) => pick(...cut(tris, 0.011).flat().filter((v) => Math.abs(v[0] - (g.q.ro + g.q.depth + g.q.bead + clearance + 0.0004)) < 0.0004 && Math.abs(v[1] - g.q.split) < 0.001).map((v) => v[1]));
      const lowRim = Math.max(...g.lower.flat().filter((v) => Math.hypot(v[0], v[1]) > g.q.ro + g.q.depth + g.q.bead + clearance).map((v) => v[2])), upRim = Math.min(...g.upper.flat().map((v) => v[2]));
      ok(Math.abs(lowRim - g.q.split) < 1e-9 && Math.abs(upRim - g.q.split) < 1e-9 && rim, `egg ${name}: the two rims meet at the split plane (${lowRim} ${upRim})`);
    }
    // the thread: a ridge at one and a half turns
    {
      const g = parts({ ...base, make: 1, joint: 2 }), { ro, depth, split, pitch, top } = g.q;
      close(top - split, 1.5 * pitch, 1e-12, 'egg thread: the collar is one and a half pitches high');
      let turns = 0;
      for (let k = 0; k < 4; k++) { const segs = cut(g.lower, 0.011 + (k * Math.PI) / 2); turns += segs.flat().some((v) => v[1] > split && v[1] < top && v[0] > ro + depth * 0.98 && v[0] < ro + depth * 1.02) ? 1 : 0; }
      ok(turns === 4, 'egg thread: a full-depth crest in each of four sections');
      close(pitch, 0.0032, 1e-12, 'egg thread: pitch 2 x wall');
    }
    // the slits
    {
      const g = parts({ ...base, make: 1, joint: 1 }), h = g.q.split + 0.003;
      let gaps = 0, was = false;
      for (let i = 0; i < 960; i++) { const none = !cut(g.lower, (2 * Math.PI * (i + 0.37)) / 960).some(([a, b]) => Math.max(a[1], b[1]) > h); if (none && !was) gaps++; was = none; }
      ok(gaps === 3, `egg click bead: three slits in the collar (${gaps})`);
      const g2 = parts({ ...base, make: 1, joint: 1, wall: 0.0012 });
      ok(Array.from({ length: 96 }, (_, i) => cut(g2.lower, (2 * Math.PI * (i + 0.5)) / 96)).every((s) => s.some(([a, b]) => Math.max(a[1], b[1]) > g2.q.split + 0.002)), 'egg click bead: no slits up to a 1.5 mm wall');
    }
    // the cracked edge: the same zigzag on both, the upper one the clearance higher
    for (const joint of [0, 1]) {
      const p = { ...base, make: 1, joint, edge: 1 }, g = parts(p), line = E.crackLine(12, 0.004);
      let worst = 0; const seen = [];
      for (const [a] of line) {
        const out = (tris) => tris.flat().filter((v) => Math.abs(((Math.atan2(v[1], v[0]) - a) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI) < 1e-6 && Math.abs(Math.hypot(v[0], v[1]) - (() => { const u = (2 * v[2]) / H - 1; return R * Math.sqrt(1 - u * u) * (1 - 0.22 * u); })()) < 1e-9 && Math.abs(v[2] - g.q.split) < 0.0026);
        const lo = Math.max(...out(g.lower).map((v) => v[2])), hi = Math.min(...out(g.upper).map((v) => v[2]));
        worst = Math.max(worst, Math.abs(hi - lo - 0.0002)); seen.push(lo - g.q.split);
      }
      ok(line.length === 24 && worst < 1e-8, `egg cracked (joint ${joint}): the two edges are one zigzag, the clearance apart (${worst})`);
      close(Math.max(...seen) - Math.min(...seen) > 0.003 ? 1 : 0, 1, 0, 'egg cracked: the teeth are about the typed depth');
      ok(angles.every((a) => Math.abs(gap(g, a, g.q.zHi + 0.001) - 0.0002) < 0.00001), 'egg cracked: the collar, above the lowest teeth, is the clearance from its recess');
    }
    ok(JSON.stringify(S.makeShape('egg', { ...base, make: 1, edge: 1 })) === JSON.stringify(S.makeShape('egg', { ...base, make: 1, edge: 1 })), 'egg cracked: the same each time');
    // refusals, each with the size that works
    const why = (p) => S.shapeProblem('egg', p);
    const bw = why({ ...base, hollow: 1, wall: 0.008 });
    ok(bw.code === 'wall' && Math.abs(bw.size - 0.024) < 1e-12 && !why({ ...base, radius: bw.size, hollow: 1, wall: 0.008 }), 'egg refusal: a wall over a third of the radius, with the radius that works');
    const small = why({ ...base, radius: 0.00525, height: 0.015, make: 1, joint: 2 });
    ok(small.code === 'small' && small.size > 0.015 && !why({ ...base, radius: 0.00525 * (small.size / 0.015) * 1.001, height: small.size * 1.001, make: 1, joint: 2 }) && why({ ...base, radius: 0.00525 * (small.size / 0.015) * 0.99, height: small.size * 0.99, make: 1, joint: 2 }), `egg refusal: too small for the thread, smallest height ${(small.size * 1000).toFixed(2)} mm`);
    const sp = why({ ...base, make: 1, split: 0.95 });
    ok(sp.code === 'split' && !why({ ...base, make: 1, split: sp.high / 100 }) && !why({ ...base, make: 1, split: sp.low / 100 }), `egg refusal: split too high, ${sp.low} to ${sp.high} %`);
    ok(why({ ...base, make: 1, joint: 2, edge: 1 }).code === 'threadcrack', 'egg refusal: a thread with a cracked edge');
    ok(why({ ...base, hole: 1, holed: 0.012 }).code === 'hole', 'egg refusal: a hole wider than half the radius');
    // the assistant
    const list = A.shapeList('mm').find((x) => x.shape === 'egg').fields.map((f) => f.field);
    ok(['make', 'hollow', 'wall', 'splitHeight', 'joint', 'clearance', 'edge', 'teeth', 'toothDepth', 'base', 'baseWidth', 'hole', 'holeDiameter'].every((k) => list.includes(k)), 'egg: the assistant lists the new fields');
    const { Model } = await import(pathToFileURL(path.join(APP, 'model.js')));
    const m = new Model(); let got = null;
    m.change('shape', () => { got = A.addShape(m, { shape: 'egg', fields: { make: 'halves', joint: 'clickbead', radius: '21 mm', height: '60 mm' } }, 'mm'); });
    ok(got.made.make === 'halves' && got.made.joint === 'clickbead', 'egg: shape_add makes the two halves with a bead');
    let said = '';
    try { m.change('shape', () => A.addShape(m, { shape: 'egg', fields: { make: 'halves', joint: 'thread', radius: '5.25 mm', height: '15 mm' } }, 'mm')); } catch (e) { said = e.message; }
    ok(/height of at least \d/.test(said), 'egg: the assistant is told the smallest height: ' + said);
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
