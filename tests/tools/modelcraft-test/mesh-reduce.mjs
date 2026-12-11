/* SPDX-License-Identifier: Apache-2.0 */
/**
 * mesh-reduce.mjs — Game engine set (0.14 MW.149): the triangle reducer (mesh-reduce.js), and the set itself (game-set.js):
 * names, levels, collision shapes, a second run, and what the FBX and glTF writers put in the file. Run from bin/test-modelcraft.mjs,
 * or on its own:   node tools/modelcraft-test/mesh-reduce.mjs
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export async function run({ ok, section, APP }) {
  const load = (f) => import(pathToFileURL(path.join(APP, f)).href);
  const { reduce } = await load('mesh-reduce.js');

  // ---- helpers
  const volume = (P, I) => {
    let v = 0;
    for (let t = 0; t < I.length; t += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => P.slice(I[t + k] * 3, I[t + k] * 3 + 3));
      v += a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
    }
    return v / 6;
  };
  const edgeUse = (I) => {
    const m = new Map();
    for (let t = 0; t < I.length; t += 3) for (let k = 0; k < 3; k++) { const a = I[t + k], b = I[t + ((k + 1) % 3)], key = a < b ? a + ',' + b : b + ',' + a; m.set(key, (m.get(key) || 0) + 1); }
    return m;
  };
  const closed = (I) => [...edgeUse(I).values()].every((n) => n === 2);
  // a sphere of 20 · 4^4 = 5,120 triangles (an icosahedron cut four times)
  const sphere = (levels = 4, r = 1) => {
    const f = (1 + Math.sqrt(5)) / 2;
    let V = [[-1, f, 0], [1, f, 0], [-1, -f, 0], [1, -f, 0], [0, -1, f], [0, 1, f], [0, -1, -f], [0, 1, -f], [f, 0, -1], [f, 0, 1], [-f, 0, -1], [-f, 0, 1]];
    let T = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
    const unit = (p) => { const l = Math.hypot(...p); return p.map((x) => (x / l) * r); };
    V = V.map(unit);
    for (let s = 0; s < levels; s++) {
      const mid = new Map(), m = (a, b) => { const k = Math.min(a, b) + ',' + Math.max(a, b); if (!mid.has(k)) { mid.set(k, V.length); V.push(unit([0, 1, 2].map((i) => V[a][i] + V[b][i]))); } return mid.get(k); };
      T = T.flatMap(([a, b, c]) => { const ab = m(a, b), bc = m(b, c), ca = m(c, a); return [[a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]]; });
    }
    return { positions: V.flat(), indices: T.flat() };
  };
  // a flat grid of n x n squares from o along u and v (two triangles a square); paint(x, y) and uv per corner optional
  const grid = (out, o, u, v, n, m, paint) => {
    const at = (i, j) => [0, 1, 2].map((k) => o[k] + (u[k] * i) / n + (v[k] * j) / m);
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
      for (const tri of [[[i, j], [i + 1, j], [i + 1, j + 1]], [[i, j], [i + 1, j + 1], [i, j + 1]]]) {
        for (const [a, b] of tri) { out.indices.push(out.positions.length / 3); out.positions.push(...at(a, b)); out.uvs.push(a / n, b / m); }
        out.paints.push(paint ? paint(...at((tri[0][0] + tri[1][0] + tri[2][0]) / 3, (tri[0][1] + tri[1][1] + tri[2][1]) / 3)) : null);
      }
    }
    return out;
  };
  const empty = () => ({ positions: [], indices: [], paints: [], uvs: [] });
  const box = (paint) => {
    const o = empty();
    for (const [p, u, v] of [[[0, 0, 0], [0, 1, 0], [1, 0, 0]], [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, 0], [1, 0, 0], [0, 0, 1]], [[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[1, 1, 0], [-1, 0, 0], [0, 0, 1]], [[0, 1, 0], [0, -1, 0], [0, 0, 1]]]) grid(o, p, u, v, 10, 10, paint);
    delete o.uvs;
    return o;
  };

  section('Game engine set (MW.149): the triangle reducer');
  {
    const S = sphere();
    const r = reduce(S, { share: 0.25 });
    ok(r.ok && r.stats.before === 5120, 'sphere of 5,120 triangles reduced', JSON.stringify(r.stats));
    ok(Math.abs(r.stats.after - 1280) <= 2, 'to 25 %: count within 2 of 1,280', r.stats.after);
    ok(closed(r.indices), 'still closed: every edge shared by two faces');
    const dv = volume(r.positions, r.indices) / volume(S.positions, S.indices) - 1;
    ok(Math.abs(dv) < 0.03, 'volume within 3 %', (dv * 100).toFixed(3) + ' %');
    ok(r.stats.deviation > 0 && r.stats.deviation < 0.02, 'strays by under 2 % of the radius', r.stats.deviation);
    const again = reduce(S, { share: 0.25 });
    ok(JSON.stringify(again) === JSON.stringify(r), 'deterministic: two runs the same');
    const coarse = reduce(S, { share: 0.12 });
    ok(coarse.ok && closed(coarse.indices) && coarse.stats.after < r.stats.after && coarse.stats.deviation > r.stats.deviation, 'a coarser level has fewer faces and strays further', JSON.stringify(coarse.stats));
  }
  {
    const B = box();
    const r = reduce(B, { triangles: 12 });
    ok(r.ok && r.stats.before === 1200 && r.stats.after === 12, 'a box of 200 triangles a face comes down to 12', JSON.stringify(r.stats || r));
    ok(r.ok && closed(r.indices) && Math.abs(volume(r.positions, r.indices) - 1) < 1e-9 && r.stats.deviation < 1e-9, 'the same box: closed, volume 1, strays by nothing', r.ok && volume(r.positions, r.indices));
  }
  {
    const G = grid(empty(), [0, 0, 0], [2, 0, 0], [0, 1, 0], 20, 20);
    const r = reduce(G, { share: 0.05 });
    const border = r.ok ? [...edgeUse(r.indices)].filter(([, n]) => n === 1).map(([k]) => k.split(',').map(Number)) : [];
    const onOutline = border.every((e) => e.every((v) => { const [x, y] = r.positions.slice(v * 3, v * 3 + 2); return Math.abs(x) < 1e-9 || Math.abs(x - 2) < 1e-9 || Math.abs(y) < 1e-9 || Math.abs(y - 1) < 1e-9; }));
    const len = border.reduce((s, [a, b]) => s + Math.hypot(r.positions[a * 3] - r.positions[b * 3], r.positions[a * 3 + 1] - r.positions[b * 3 + 1]), 0);
    ok(r.ok && r.stats.after < 60 && onOutline && Math.abs(len - 6) < 1e-9, 'an open plane: the border keeps its outline', r.ok && r.stats.after + ' triangles, border length ' + len);
    ok(r.ok && r.uvs.length === r.indices.length * 2 && r.uvs.every((x) => x >= 0 && x <= 1), 'UVs stay inside 0..1');
    const fits = r.ok && r.indices.every((v, c) => Math.abs(r.uvs[c * 2] - r.positions[v * 3] / 2) < 0.2 && Math.abs(r.uvs[c * 2 + 1] - r.positions[v * 3 + 1]) < 0.2);
    ok(fits, 'each corner keeps a UV near its place');
  }
  {
    const B = box((x) => (x < 0.5 ? '#cc0000' : '#0000cc'));
    const r = reduce(B, { share: 0.1 });
    const side = r.ok && [...Array(r.indices.length / 3).keys()].every((t) => {
      const xs = [0, 1, 2].map((k) => r.positions[r.indices[t * 3 + k] * 3]);
      return r.paints[t] === '#cc0000' ? xs.every((x) => x <= 0.5 + 1e-9) : xs.every((x) => x >= 0.5 - 1e-9);
    });
    ok(r.ok && new Set(r.paints).size === 2 && side, 'a box painted half and half: both colors, the border a straight line at the middle', r.ok && r.stats.after);
    ok(r.ok && closed(r.indices) && Math.abs(volume(r.positions, r.indices) - 1) < 1e-9, 'and it is still the box');
  }
  {
    const tet = { positions: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1], indices: [0, 2, 1, 0, 1, 3, 1, 2, 3, 0, 3, 2] };
    ok(reduce(tet, { share: 0.5 }).code === 'too-small', 'fewer than 8 triangles: too-small');
    ok(reduce(sphere(1), { share: 1 }).code === 'too-small', 'a target not below the count: too-small');
    ok(reduce({ positions: [0, 0, NaN], indices: [0, 0, 0] }, { share: 0.5 }).code === 'bad' && reduce(sphere(1), {}).code === 'bad' && reduce({ positions: [0, 0, 0], indices: [0, 1, 2] }, { share: 0.5 }).code === 'bad', 'bad input: bad');
  }

  section('Game engine set (MW.149): names, levels, collision shapes, files');
  {
    const M = await load('model.js'), V = await load('vec.js');
    const G = await load('game-set.js');
    const { exportFbx } = await load('io/fbx-export.js');
    const { exportGltf } = await load('io/gltf-write.js');
    const { Model, meshDef } = M;
    const gltfNames = (bytes) => { const dv = new DataView(bytes.buffer, bytes.byteOffset); return JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + dv.getUint32(12, true)))).nodes.map((n) => n.name); };
    const polys = (S, shift = [0, 0, 0]) => { const out = []; for (let t = 0; t < S.indices.length; t += 3) out.push([0, 1, 2].map((k) => S.positions.slice(S.indices[t + k] * 3, S.indices[t + k] * 3 + 3).map((x, i) => x + shift[i]))); return out; };
    const model = new Model();
    let iid;
    model.change('ball', (m) => { const d = meshDef(m, polys(sphere(3)), 'My ball', 'group'); iid = m.place(m.root, d.id, V.translation([1, 2, 3])); });
    const nameOf = (i) => model.def(model.root.insts.get(i).def).name;
    const names = () => [...model.root.insts.keys()].map(nameOf).sort();
    const opts = { shares: [0.5, 0.25, 0.12], collision: 'hull', lodTag: 'Levels of detail', colTag: 'Collision', label: 'set' };
    const plan = G.planSet(model, [], [{ t: 'i', id: iid }]);
    ok(plan.ok && plan.items[0].base === 'My_ball' && plan.items[0].renamed && plan.items[0].tris.indices.length / 3 === 1280, 'the plan: the base name keeps letters, digits and _', plan.ok && plan.items[0].base);
    const w = G.workOut(plan, opts);
    ok(w.ok && w.items[0].levels.map((l) => l.stats.after).every((n, i, a) => !i || n < a[i - 1]), 'three levels with falling counts', w.ok && w.items[0].levels.map((l) => l.stats.after).join(' '));
    G.makeSet(model, [], w, opts);
    ok(names().join() === 'My_ball_LOD0,My_ball_LOD1,My_ball_LOD2,My_ball_LOD3,UCX_My_ball_01', 'the names', names().join());
    ok(model.tag('Levels of detail')?.hidden === true && model.tag('Collision')?.hidden === true, 'both tags exist and are hidden');
    ok([...model.root.insts.values()].every((i) => i.m[12] === 1 && i.m[13] === 2 && i.m[14] === 3), 'every copy stands where the object stands');
    const fbxHas = (o) => { const text = Buffer.from(exportFbx(model, { name: 'x', ...o }).bytes).toString('latin1'); return ['My_ball_LOD0', 'My_ball_LOD1', 'My_ball_LOD3', 'UCX_My_ball_01'].map((n) => text.includes(n)); };
    ok(fbxHas({ gameSet: true }).every(Boolean), 'FBX with the set: every name');
    ok(fbxHas({ gameSet: false }).join() === 'true,false,false,false' && fbxHas({}).join() === 'true,false,false,false', 'FBX without it: the object only');
    const withSet = gltfNames(exportGltf(model, { gameSet: true }).bytes), without = gltfNames(exportGltf(model).bytes);
    ok(['My_ball_LOD0', 'My_ball_LOD1', 'My_ball_LOD2', 'My_ball_LOD3', 'UCX_My_ball_01'].every((n) => withSet.includes(n)), 'glTF with the set: every name');
    ok(without.includes('My_ball_LOD0') && !without.includes('My_ball_LOD1') && !without.includes('UCX_My_ball_01'), 'glTF without it (and as a hidden tag shows): the object only');
    model.setTagHidden('Collision', false);
    ok(gltfNames(exportGltf(model).bytes).includes('UCX_My_ball_01') && !gltfNames(exportGltf(model, { gameSet: false }).bytes).includes('UCX_My_ball_01'), 'a shown set tag is written as shown, and left out when asked');
    ok(G.planSet(model, [], [{ t: 'i', id: [...model.root.insts.keys()].find((i) => nameOf(i) === 'My_ball_LOD2') }]).code === 'member', 'a level of a set is refused: pick the object itself');
    ok(G.planSet(model, [], [{ t: 'f', id: 1 }]).code === 'loose' && G.planSet(model, [], []).code === 'none', 'loose faces and nothing are refused');
    const two = { ...opts, shares: [0.5, 0.25] };
    const p2 = G.planSet(model, [], [{ t: 'i', id: iid }]);
    ok(p2.ok && p2.items[0].base === 'My_ball' && p2.items[0].old.length === 4, 'a second run finds the set by its names');
    G.makeSet(model, [], G.workOut(p2, two), two);
    ok(names().join() === 'My_ball_LOD0,My_ball_LOD1,My_ball_LOD2,UCX_My_ball_01', 'and replaces it: LOD3 is gone', names().join());
    model.undo();
    ok(names().length === 5, 'one Undo brings the earlier set back');
    model.undo();
    ok(names().join() === 'My ball' && !model.tags.length, 'a second Undo removes it all and gives the old name', names().join());
    model.redo();
    const json = model.toJSON();
    const back = new Model();
    back.load(JSON.parse(JSON.stringify(json)));
    ok([...back.root.insts.values()].map((i) => back.def(i.def).name).length === 5 && back.hiddenTags().size === 2, 'saved and loaded: the set and the hidden tags stay');

    // box and a hull for each loose piece
    const m2 = new Model();
    const cube = (o) => polys(box(), o);
    let pair;
    m2.change('pair', (m) => { const d = meshDef(m, [...cube([0, 0, 0]), ...cube([3, 0, 0])], 'Pair', 'group'); pair = m.place(m.root, d.id, V.translation([0, 0, 0])); });
    const o2 = { ...opts, shares: [], collision: 'pieces' };
    const w2 = G.workOut(G.planSet(m2, [], [{ t: 'i', id: pair }]), o2);
    G.makeSet(m2, [], w2, o2);
    const n2 = [...m2.root.insts.values()].map((i) => m2.def(i.def).name).sort().join();
    ok(w2.ok && n2 === 'Pair_LOD0,UCX_Pair_01,UCX_Pair_02', 'two separate cubes: two hulls', n2);
    const o3 = { ...opts, shares: [], collision: 'box' };
    G.makeSet(m2, [], G.workOut(G.planSet(m2, [], [{ t: 'i', id: pair }]), o3), o3);
    const n3 = [...m2.root.insts.values()].map((i) => m2.def(i.def).name).sort().join();
    ok(n3 === 'Pair_LOD0,UBX_Pair_01', 'Box: one UBX shape, the hulls gone', n3);
    const many = [];
    for (let k = 0; k < 33; k++) many.push(...polys(sphere(0, 0.4), [k * 2, 0, 0]));
    let mid;
    m2.change('many', (m) => { const d = meshDef(m, many, 'Many', 'group'); mid = m.place(m.root, d.id, V.translation([0, 5, 0])); });
    ok(G.workOut(G.planSet(m2, [], [{ t: 'i', id: mid }]), { ...opts, shares: [], collision: 'pieces' }).code === 'pieces', 'more than 32 loose pieces: refused');
    // a component placed twice: the chosen one gets its own copy, the other keeps its name
    const m3 = new Model();
    let a, b;
    m3.change('twice', (m) => { const d = meshDef(m, polys(sphere(2)), 'Knob', 'component'); a = m.place(m.root, d.id, V.translation([0, 0, 0])); b = m.place(m.root, d.id, V.translation([4, 0, 0])); });
    const p3 = G.planSet(m3, [], [{ t: 'i', id: a }]);
    ok(p3.ok && p3.items[0].shared === 2, 'the plan says the component is placed twice');
    G.makeSet(m3, [], G.workOut(p3, opts), opts);
    ok(m3.def(m3.root.insts.get(a).def).name === 'Knob_LOD0' && m3.def(m3.root.insts.get(b).def).name === 'Knob', 'its own copy takes the name; the other keeps it');
    const p4 = G.planSet(m3, [], [{ t: 'i', id: b }]);
    ok(p4.ok && p4.items[0].base === 'Knob_2', 'a name another set has is not taken again', p4.ok && p4.items[0].base);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
  let pass = 0, fail = 0;
  await run({
    APP: path.join(ROOT, 'public_html/assets/apps/modelcraft/dev'),
    section: (s) => console.log('== ' + s),
    ok: (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' — ' + d : '')); } },
  });
  console.log(`${pass} ok, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
