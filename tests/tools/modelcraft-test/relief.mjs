/* SPDX-License-Identifier: Apache-2.0 */
/**
 * relief.mjs — known answers for the Relief modifier (MW.130), run by mesh.mjs (bin/test-modelcraft.mjs § mesh), or alone:
 *   node tools/modelcraft-test/relief.mjs
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export async function run({ ok, section, APP }) {
  const I = (f) => import(path.join(APP, f));
  const R = await I('mesh/relief.js'), MD = await I('mesh/modifiers.js'), PR = await I('mesh/primitives.js'), M = await I('model.js');
  const ME = await I('mesh/mod-eval.js'), { subdivide } = await I('mesh/subdiv.js');
  section('relief modifier (MW.130)');

  // a picture 4 × 2: top row 0, 255, 0, 255; bottom row 51 everywhere
  const img = { w: 4, h: 2, data: Uint8Array.from([0, 255, 0, 255, 51, 51, 51, 51]) };
  for (const pat of R.PATTERNS) {
    const [pu, pv0] = R.PERIOD[pat], pv = pat === 'picture' ? img.h / img.w : pv0;
    let inside = true, tiles = true, same = true, lo = 1, hi = 0;
    for (let k = 0; k < 4000; k++) {
      const u = (k % 80) * 0.0913 - 3.1, v = Math.floor(k / 80) * 0.1177 - 2.7;
      for (const sharp of [0, 0.8]) {
        const o = { sharp, seed: 7, image: img }, h = R.height(pat, u, v, o);
        if (!(h >= 0 && h <= 1)) inside = false;
        if (Math.abs(R.height(pat, u + pu, v, o) - h) > 1e-6 || Math.abs(R.height(pat, u, v - pv, o) - h) > 1e-6) tiles = false;
        if (R.height(pat, u, v, o) !== h) same = false;
        lo = Math.min(lo, h); hi = Math.max(hi, h);
      }
    }
    ok(inside && tiles && same && lo < 0.1 && hi > 0.9, `${pat}: in 0…1, repeats after its period, the same twice (${lo.toFixed(2)}…${hi.toFixed(2)})`);
  }
  { const a = [], b = []; for (let k = 0; k < 50; k++) { a.push(R.height('cells', k * 0.37, k * 0.21, { seed: 1 })); b.push(R.height('cells', k * 0.37, k * 0.21, { seed: 2 })); }
    ok(a.some((x, i) => Math.abs(x - b[i]) > 0.05), 'cells: another seed, another pattern'); }
  // the picture sampler: pixel centres are exact, between them half way, white is high, the top row is at the top
  { const s = (u, v) => R.samplePicture(img, u, v), tall = 0.5;
    ok(Math.abs(s(0.125, tall * 0.75)) < 1e-12 && Math.abs(s(0.375, tall * 0.75) - 1) < 1e-12 && Math.abs(s(0.375, tall * 0.25) - 0.2) < 1e-12, 'picture: pixel centres give the pixel, the top row at the top');
    ok(Math.abs(s(0.25, tall * 0.75) - 0.5) < 1e-12 && Math.abs(s(0.375, tall * 0.5) - 0.6) < 1e-12, 'picture: bilinear between pixels'); }

  const mod = (params, type = 'relief') => Object.assign(MD.newMod(type), { params: MD.MODS[type].clean({ ...MD.MODS[type].defaults, ...params }) });
  const run1 = (mesh, params, ref) => MD.evaluate(mesh, [mod(params)], { refs: new Map(ref ? [[0, ref]] : []) });
  const maxMove = (a, b) => { let m = 0; for (let v = 0; v < a.nv; v++) m = Math.max(m, Math.hypot(b.P[v * 3] - a.P[v * 3], b.P[v * 3 + 1] - a.P[v * 3 + 1], b.P[v * 3 + 2] - a.P[v * 3 + 2])); return m; };
  // flat subdivision keeps the shape
  const box = PR.makePrimitive('cube', { size: 0.04 }), fine = subdivide(box, 5, { flat: true });
  ok(fine.faceCount === 6144 && Math.abs(fine.info().volume - 0.04 ** 3) < 1e-15 && fine.info().closed, 'subdivision keeping the shape: 6,144 faces, the same box, closed');
  // every pattern on the box, both signs, both lays: closed, repeatable, within the depth, out or in
  for (const pat of R.PATTERNS) for (const lay of ['box', 'uv']) {
    const p = { pattern: pat, size: 0.008, depth: 0.0005, lay }, ref = pat === 'picture' ? { image: img } : null;
    const a = run1(fine, p, ref).mesh, b = run1(fine, p, ref).mesh, c = run1(fine, { ...p, depth: -0.0005 }, ref).mesh;
    const va = a.info(), vc = c.info(), moved = maxMove(fine, a);
    ok(va.closed && vc.closed && a.faceCount === fine.faceCount && moved > 0.0002 && moved <= 0.0005 + 1e-12 && va.volume > 0.04 ** 3 && vc.volume < 0.04 ** 3
      && a.P.slice(0, a.nv * 3).every((x, i) => x === b.P[i]), `${pat}, ${lay}: closed, the same twice, out by at most 0.5 mm (${(moved * 1000).toFixed(3)}), in when the depth is negative`);
  }
  // a knurled cylinder 40 mm across: the side stands out in diamonds, between the radius and radius + depth
  { const cyl = subdivide(PR.makePrimitive('cylinder', { r: 0.02, h: 0.02 }), 5, { flat: true }), k = run1(cyl, { size: 0.002, depth: 0.0005 }).mesh;
    let lo = 1, hi = 0; for (let v = 0; v < k.nv; v++) { const z = k.P[v * 3 + 2]; if (z > 0.005 && z < 0.015) { const r = Math.hypot(k.P[v * 3], k.P[v * 3 + 1]); lo = Math.min(lo, r); hi = Math.max(hi, r); } }
    ok(k.info().closed && lo < 0.02001 && hi > 0.02040 && hi <= 0.02050001, `knurled cylinder: side radius ${(lo * 1000).toFixed(3)}…${(hi * 1000).toFixed(3)} mm, closed`); }
  // two on one stack both show; one off takes its own away only
  { const one = mod({ pattern: 'grooves', size: 0.008 }), two = mod({ pattern: 'bumps', size: 0.006 });
    const both = MD.evaluate(fine, [one, two]).mesh, first = MD.evaluate(fine, [one]).mesh, off = MD.evaluate(fine, [one, { ...two, on: false }]).mesh;
    ok(maxMove(first, both) > 0.0002 && maxMove(first, off) === 0 && maxMove(fine, off) > 0.0002, 'two Relief modifiers: both show; turning one off leaves the other'); }
  // coarse, and how many levels put it right
  { const r = run1(box, { size: 0.002 });
    const L = R.levelsFor(r.info[0].longest, 'knurl', 0.002, 24);
    ok(r.info[0].coarse === true && Math.abs(r.info[0].edge - 0.04) < 1e-12 && L === 6, `a coarse box says so; ${L} levels asked`);
    ok(run1(subdivide(box, L, { flat: true }), { size: 0.002 }).info[0].coarse === false, 'after those levels it is not coarse'); }
  // nothing to do or nothing to use
  { const r = run1(fine, { pattern: 'picture', image: 'abc' });
    const noUV = run1((await I('mesh.js')).Mesh.fromLists([[0, 0, 0], [1, 0, 0], [0, 1, 0]], [[0, 1, 2]]), { lay: 'uv' });
    ok(r.notes.includes('relief_picture') && maxMove(fine, r.mesh) === 0 && noUV.notes.includes('relief_uv') && !run1(fine, { pattern: 'picture' }, { loading: true }).notes.length, 'no picture or no UVs: the mesh as it is, with a note (no note while it is being read)');
    ok(maxMove(fine, run1(fine, { depth: 0 }).mesh) === 0, 'depth 0 changes nothing'); }
  // the clean function (untrusted files)
  { const c = MD.cleanMods([{ type: 'relief', params: { pattern: 'wood', size: -1, depth: 1e9, sharp: 7, angle: NaN, lay: 'wavy', seed: 1.6, image: '../x' } }, { type: 'relief' }, { type: 'subsurf', params: { flat: 'yes' } }]);
    const p = c[0].params;
    ok(p.pattern === 'knurl' && p.size === 1e-6 && p.depth === 1000 && p.sharp === 1 && p.angle === 0 && p.lay === 'box' && MD.cleanMods([{ type: 'relief', params: { lay: 'ball' } }])[0].params.lay === 'ball' && p.seed === 2 && p.image === '' && c[1].params.size === 0.005 && c[2].params.flat === false, 'clean: wrong pattern, lay and picture name, out of range numbers');
    ok(MD.refsOf([mod({ pattern: 'picture', image: 'tabc' }), mod({ pattern: 'knurl', image: 'tabc' })]).length === 1, 'only a Picture relief needs its picture'); }
  // MW.475, Evenly on a ball: one pattern size from pole to pole
  { const R0 = 0.02, size = 0.003, periods = Math.round((R0 * Math.PI) / 2 / size), sz = (R0 * Math.PI) / 2 / periods;
    // the pattern's peaks per area of ball, counted on a fine grid of a patch round the direction c (steps in a plane of the face, area-weighted by solid angle)
    const spacing = (d) => 1 / Math.sqrt(d); const density = (c, pat = 'knurl') => {
      const k = [0, 1, 2].reduce((q, i) => (Math.abs(c[i]) > Math.abs(c[q]) ? i : q), 0), sg = Math.sign(c[k]);
      const e1 = [0, 0, 0], e2 = [0, 0, 0]; e1[(k + 1) % 3] = 1; e2[(k + 2) % 3] = 1;
      // tilt the patch frame towards c so c is its middle: d = c + x e1 + y e2 (c has the face's sign)
      const n = 140, span = 0.3, step = (2 * span) / n, H = [];
      for (let j = 0; j <= n; j++) { const row = []; for (let i = 0; i <= n; i++) {
        const x = -span + i * step, y = -span + j * step, d = [c[0] + x * e1[0] + y * e2[0], c[1] + x * e1[1] + y * e2[1], c[2] + x * e1[2] + y * e2[2]];
        const [X, Y] = R.ballFace(d[0], d[1], d[2], k, sg, R0);
        row.push({ h: R.height(pat, X / sz, Y / sz, {}), w: Math.abs(d[k]) / Math.hypot(d[0], d[1], d[2]) ** 3 }); } H.push(row); }
      let peaks = 0, area = 0;
      for (let j = 2; j < n - 1; j++) for (let i = 2; i < n - 1; i++) {
        const h = H[j][i].h; area += H[j][i].w * step * step * R0 * R0;
        if (h < 0.8) continue;
        let top = true; for (let dj = -2; dj <= 2 && top; dj++) for (let di = -2; di <= 2; di++) if ((di || dj) && H[j + dj][i + di].h > h) { top = false; break; }
        if (top) peaks += 1;
      }
      return peaks / area;
    };
    const eq = density([1, 0, 0]), lat75 = density([Math.cos(Math.PI * 75 / 180) * Math.cos(0.4), Math.cos(Math.PI * 75 / 180) * Math.sin(0.4), Math.sin(Math.PI * 75 / 180)]), pole = density([0, 0, 1]);

    ok(eq > 0 && Math.abs(spacing(lat75) / spacing(eq) - 1) < 0.15 && Math.abs(spacing(pole) / spacing(eq) - 1) < 0.15, `ball lay: peak spacing at 75° and at the pole within 15% of the equator (${(spacing(eq) * 1000).toFixed(2)}, ${(spacing(lat75) * 1000).toFixed(2)}, ${(spacing(pole) * 1000).toFixed(2)} mm)`);
    // the same count on a UV-sphere lat/lon lay would crowd: the UV lay's pole spacing is far smaller (the old result)
    const ball = subdivide(PR.makePrimitive('uvsphere', { r: R0, segs: 48, rings: 24 }), 2), P0 = { pattern: 'knurl', size, depth: 0.0004 };
    const rb = run1(ball, { ...P0, lay: 'ball' }), mb = rb.mesh, mbi = mb.info(), moved = maxMove(ball, mb);
    ok(mbi.closed && mb.faceCount === ball.faceCount && moved > 0.0002 && moved <= 0.0004 + 1e-12 && mbi.volume > ball.info().volume, `ball lay on a ball: closed, same faces, out by at most the depth (${(moved * 1000).toFixed(3)} mm)`);
    ok(maxMove(ball, run1(ball, { ...P0, lay: 'ball' }).mesh) === maxMove(ball, mb) && rb.info[0].ball.far === false && Math.abs(rb.info[0].ball.adjust) < 0.1 && rb.info[0].ball.periods === periods,
      `ball lay: the same twice; a ball is round; ${periods} repeats across a face, size adjusted by ${(rb.info[0].ball.adjust * 100).toFixed(1)}%`);
    // no step across the map's edges: neighbours on either side of an edge differ no more than neighbours inside a face
    { const Pm = ball.P, ctr = [0, 0, 0], faceOf = (v) => { const x = Pm[v * 3], y = Pm[v * 3 + 1], z = Pm[v * 3 + 2], ax = Math.abs(x), ay = Math.abs(y), az = Math.abs(z); return ax >= ay && ax >= az ? 0 : ay >= az ? 1 : 2; };
      const disp = (v) => Math.hypot(mb.P[v * 3] - Pm[v * 3], mb.P[v * 3 + 1] - Pm[v * 3 + 1], mb.P[v * 3 + 2] - Pm[v * 3 + 2]);
      let inside = 0, across = 0; void ctr;
      for (let h = 0; h < ball.nh; h++) { if (ball.heDead(h) || ball.edgeOf(h) !== h) continue; const a = ball.hV[h], b = ball.head(h), dh = Math.abs(disp(a) - disp(b));
        if (faceOf(a) === faceOf(b)) inside = Math.max(inside, dh); else across = Math.max(across, dh); }
      ok(across > 0 && across <= inside * 1.1 + 1e-9, `ball lay: no step across the edges of the map (largest height change of an edge: ${(across * 1e6).toFixed(0)} µm across, ${(inside * 1e6).toFixed(0)} µm inside a face)`); }
    for (const pat of ['bumps', 'honeycomb']) { const f2 = subdivide(PR.makePrimitive('uvsphere', { r: R0, segs: 48, rings: 24 }), 3), m2 = run1(f2, { pattern: pat, size, depth: 0.0004, lay: 'ball' }).mesh;
      ok(m2.info().closed && maxMove(f2, m2) > 0.0002, `ball lay, ${pat}: closed and shaped`); }
    // not round: a long bar and a box say so, a ball does not; a tiny size change is not reported
    const bar = subdivide(PR.makePrimitive('cube', { size: 1 }), 1, { flat: true });
    const infoOf = (mesh, p) => run1(mesh, { ...P0, lay: 'ball', ...p }).info[0].ball;
    ok(infoOf(bar, {}).far === true && infoOf(ball, {}).far === false, 'ball lay: a cube-like shape is "not round", a ball is round');
    const bars = bar.clone(); for (let v = 0; v < bars.nv; v++) { bars.P[v * 3] *= 0.2; bars.P[v * 3 + 1] *= 0.02; bars.P[v * 3 + 2] *= 0.02; }
    ok(infoOf(bars, { size: 0.01 }).far === true, 'ball lay: a bar 200 × 20 × 20 says it suits round shapes only');
    ok(run1(ball, { ...P0, size: 0.04, lay: 'ball' }).info[0].ball.adjust > 0.05 && run1(ball, { ...P0, size: 0.00314, lay: 'ball' }).info[0].ball.adjust < 0.05, 'ball lay: a size that has to change by over 5% is reported, a small change is not'); }
  // the file keeps the picture; saved and opened gives the same shape
  { const model = new M.Model(), id = model.addImage({ name: 'g.png', mime: 'image/png', data: 'AAAA' });
    const d = model.change('add', (mm) => { const x = mm.newMeshDef(fine.clone(), 'Plaque'); mm.place(mm.root, x.id, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); return x; });
    model.change('relief', (mm) => { mm.def(d.id).mods = [mod({ pattern: 'picture', image: id, size: 0.04, depth: 0.001 })]; }, [d.id]);
    ok(model.imagesJSON().some((x) => x.id === id), 'the picture of a Relief is kept with the file');
    let ready;
    const done = new Promise((res) => { ready = res; });
    const ev = new ME.ModEval(model, { decode: async () => img, onReady: () => ready() });
    ok(!ev.picturesReady(model.def(d.id)), 'Apply waits while the picture is read');
    await done;
    const shaped = ev.now(model.def(d.id)).mesh;
    ok(ev.picturesReady(model.def(d.id)) && maxMove(fine, shaped) > 0.0005, 'then the picture shapes the mesh');
    M.setMeshHooks({ clean: MD.cleanMods });
    const back = new M.Model();
    back.load(JSON.parse(JSON.stringify(model.toJSON())));
    const bd = [...back.defs.values()].find((x) => x.mods?.length);
    ok(bd.mods[0].params.image === id && bd.mods[0].params.size === 0.04, 'saved and opened: the settings are in the file'); }
  // MW.843: on part of the surface only — a mask object, Inside or Outside, with a fade
  { const MK = await I('mesh/mask.js');
    const tris = (lists) => { const pos = [], tri = [], parts = [];
      for (const [p, t] of lists) { const b = pos.length / 3; pos.push(...p); tri.push(...t.map((i) => i + b)); parts.push(tri.length / 3); }
      return { pos: Float64Array.from(pos), tri: Uint32Array.from(tri), parts }; };
    const boxAt = (x0, y0, z0, x1, y1, z1) => [[x0, y0, z0, x1, y0, z0, x1, y1, z0, x0, y1, z0, x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1],
      [0, 3, 2, 0, 2, 1, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7]];
    const tube = (R, r, h, n) => { const p = [], t = [];
      for (let i = 0; i < n; i++) { const a = (2 * Math.PI * i) / n, c = Math.cos(a), s = Math.sin(a); p.push(R * c, R * s, 0, R * c, R * s, h, r * c, r * s, h, r * c, r * s, 0); }
      for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) { const a = i * 4 + k, b = ((i + 1) % n) * 4 + k, c = ((i + 1) % n) * 4 + ((k + 1) % 4), d = i * 4 + ((k + 1) % 4); t.push(a, b, c, a, c, d); }
      return [p, t]; };
    const B = MK.maskSolid(tris([boxAt(0, 0, 0, 1, 1, 1)])), T = MK.maskSolid(tris([tube(3, 2, 2, 48)]));
    ok(B.parts.length === 1 && !B.open && MK.inside(B.parts[0], [0.5, 0.5, 0.5]) && MK.inside(B.parts[0], [1, 0.5, 0.5]) && MK.inside(B.parts[0], [0, 0, 0]) && !MK.inside(B.parts[0], [1.001, 0.5, 0.5]) && !MK.inside(B.parts[0], [0.5, 0.5, -0.001]),
      'mask: inside and outside of a box; a point on its surface counts as inside');
    let wrong = 0;
    for (let i = -4; i <= 8; i++) for (let j = -4; j <= 8; j++) for (let k = -4; k <= 8; k++) {
      const p = [i / 4, j / 4, k / 4];
      if (MK.inside(B.parts[0], p) !== p.every((x) => x >= 0 && x <= 1)) wrong++;
    }
    ok(wrong === 0, 'mask: a grid of points level with the faces, edges and corners of the box, none miscounted (' + wrong + ')');
    ok(MK.inside(T.parts[0], [2.5, 0, 1]) && MK.inside(T.parts[0], [0, -2.5, 0.5]) && !MK.inside(T.parts[0], [0, 0, 1]) && !MK.inside(T.parts[0], [1.5, 0, 1]) && !MK.inside(T.parts[0], [3.5, 0, 1]) && !MK.inside(T.parts[0], [2.5, 0, 2.5]),
      'mask: a tube with a hole through it; a point on its axis is outside');
    const open = MK.maskSolid(tris([[boxAt(0, 0, 0, 1, 1, 1)[0], boxAt(0, 0, 0, 1, 1, 1)[1].slice(6)]]));
    ok(!open.parts.length && open.open === 1, 'mask: a box without a side is not closed');
    const two = MK.maskSolid(tris([boxAt(0, 0, 0, 2, 1, 1), boxAt(1, 0, 0, 3, 1, 1)]));
    const any = (p) => two.parts.some((S) => MK.inside(S, p));
    ok(two.parts.length === 2 && any([0.5, 0.5, 0.5]) && any([1.5, 0.5, 0.5]) && any([2.5, 0.5, 0.5]) && !any([3.5, 0.5, 0.5]), 'mask: two meshes: inside any of them is inside, the overlap too');

    // the knob: a cylinder of radius 20 and height 20 mm, knurled, against a box over its upper half
    const knob = subdivide(PR.makePrimitive('cylinder', { r: 0.02, h: 0.02 }), 4, { flat: true }), zlo = knob.bounds().min[2], mid = zlo + 0.01;
    const up = tris([boxAt(-0.03, -0.03, mid, 0.03, 0.03, zlo + 0.03)]);
    const P0 = { pattern: 'knurl', size: 0.002, depth: 0.0005 };
    const go = (p, data) => MD.evaluate(knob, MD.cleanMods([{ type: 'relief', params: { ...P0, ...p } }]), { refs: new Map(data ? [[0, { mask: data }]] : []) });
    const full = go({}).mesh;
    { let h = 0x811c9dc5; const u = new Uint8Array(full.P.buffer, full.P.byteOffset, full.nv * 24); for (let i = 0; i < u.length; i++) h = Math.imul(h ^ u[i], 16777619) >>> 0;
      ok(knob.faceCount === 12288 && full.nv === 12290 && h === 2446388072, 'mask: with none, the same vertex positions as before this build (' + h + ')'); }
    const moved = (m, v) => Math.hypot(m.P[v * 3] - knob.P[v * 3], m.P[v * 3 + 1] - knob.P[v * 3 + 1], m.P[v * 3 + 2] - knob.P[v * 3 + 2]);
    const want = (m, f) => { let bad = 0, n = 0; for (let v = 0; v < m.nv; v++) { const z = knob.P[v * 3 + 2], w = f(z); n += moved(m, v) > 1e-9; if (Math.abs(moved(m, v) - moved(full, v) * w) > 1e-12) bad++; } return { bad, n }; };
    const ins = go({ mask: 'd9' }, up), a = want(ins.mesh, (z) => (z >= mid - 1e-12 ? 1 : 0));
    ok(a.bad === 0 && a.n > 1000 && ins.mesh.info().closed && ins.mesh.faceCount === knob.faceCount && ins.info[0].mask === undefined, `mask Inside: the upper half only, the lower smooth, closed (${a.n} vertices moved)`);
    const outs = go({ mask: 'd9', maskSide: 'outside' }, up), b = want(outs.mesh, (z) => (z >= mid - 1e-12 ? 0 : 1));
    ok(b.bad === 0 && b.n > 1000 && outs.mesh.info().closed, `mask Outside: the lower half only (${b.n} vertices moved)`);
    // fade 3 mm: the distance from the box is the distance from its lower face (its sides are far off the knob)
    const s = (d) => { const x = Math.max(0, Math.min(1, d / 0.003)); return x * x * (3 - 2 * x); };
    const fin = go({ mask: 'd9', maskFade: 0.003 }, up), c = want(fin.mesh, (z) => (z >= mid - 1e-12 ? s(z - mid) : 0));
    const fout = go({ mask: 'd9', maskFade: 0.003, maskSide: 'outside' }, up), e = want(fout.mesh, (z) => (z >= mid - 1e-12 ? 0 : s(mid - z)));
    ok(c.bad === 0 && e.bad === 0 && fin.mesh.info().closed, `mask fade 3 mm: rises smoothly from nothing at the edge to full depth, inside and outside (${c.bad}, ${e.bad})`);
    const gone = go({ mask: 'd9' }, null), op = go({ mask: 'd9' }, tris([[up.pos, [...up.tri].slice(6)]]));
    ok(want(gone.mesh, () => 1).bad === 0 && gone.info[0].mask === 'gone' && want(op.mesh, () => 1).bad === 0 && op.info[0].mask === 'open', 'mask gone or open: not used, and said so');
    ok(MD.cleanMods([{ type: 'relief', params: {} }])[0].params.mask === '' && MD.cleanMods([{ type: 'relief', params: { mask: 'x', maskSide: 'no', maskFade: -1 } }])[0].params.maskFade === 0 && MD.refsOf(MD.cleanMods([{ type: 'relief', params: { mask: 'd4' } }]))[0].kind === 'mask',
      'mask: an older file has none; bad values are cleaned; refsOf lists it');

    // in a model: a group of two boxes as the mask, moved and turned; a deleted mask
    const model = new M.Model(), I4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    const meshOf = ([p, t]) => { const v = []; for (let i = 0; i < p.length; i += 3) v.push([p[i], p[i + 1], p[i + 2]]); const f = []; for (let i = 0; i < t.length; i += 3) f.push([t[i], t[i + 1], t[i + 2]]); return knob.constructor.fromLists(v, f); };
    const made = model.change('add', (mm) => {
      const k = mm.newMeshDef(knob.clone(), 'Knob'); mm.place(mm.root, k.id, I4);
      const g = mm.newMeshDef(meshOf(boxAt(-0.03, -0.03, 0, 0.03, 0.03, 0.004)), 'Low'); const h = mm.newMeshDef(meshOf(boxAt(-0.03, -0.03, 0, 0.03, 0.03, 0.004)), 'High');
      const G = mm.newDef('group', 'Both');
      { mm.place(G, g.id, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, zlo, 1]); mm.place(G, h.id, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, zlo + 0.016, 1]); mm.place(mm.root, G.id, I4); }
      return { k: k.id, G: G?.id };
    });
    ok(!!made.G, 'mask: a group of two boxes');
    model.change('relief', (mm) => { mm.def(made.k).mods = MD.cleanMods([{ type: 'relief', params: { ...P0, mask: made.G } }]); }, [made.k]);
    const ev = new ME.ModEval(model), got = ev.now(model.def(made.k)).mesh;
    const g = want(got, (z) => (z <= zlo + 0.004 + 1e-12 || z >= zlo + 0.016 - 1e-12 ? 1 : 0));
    ok(g.bad === 0 && g.n > 500, `mask: a group: the pattern in both places and nowhere else (${g.bad} wrong of ${got.nv})`);
    model.change('del', (mm) => { for (const [iid, i] of mm.root.insts) if (i.def === made.G) mm.root.insts.delete(iid); });
    const after = ev.now(model.def(made.k));
    ok(want(after.mesh, () => 1).bad === 0 && after.info[0].mask === 'gone', 'mask deleted: the whole surface again, and it says the mask is gone'); }
  // MW.1158: wood grain: the same seed the same shape, another seed another; a pattern part: closed, body untouched
  { const pts = (seed) => { const a = []; for (let k = 0; k < 200; k++) a.push(R.height('woodgrain', k * 0.071, k * 0.0313, { seed })); return a; };
    const a = pts(3), b = pts(3), c = pts(4);
    ok(a.every((x, i) => x === b[i]) && a.some((x, i) => Math.abs(x - c[i]) > 0.05), 'woodgrain: the same seed gives the same shape, another seed another');
    let maxStep = 0; for (let k = 0; k <= 400; k++) { const v = k / 400; maxStep = Math.max(maxStep, Math.abs(R.height('woodgrain', 0, v, { seed: 5 }) - R.height('woodgrain', R.PERIOD.woodgrain[0], v, { seed: 5 }))); }
    ok(maxStep < 1e-9, 'woodgrain: no step where copies meet along u (' + maxStep + ')');
    // lines run along u: the height changes far less along u than across it, away from knots
    let du = 0, dv = 0; for (let k = 0; k < 300; k++) { const u = k * 0.013, v = 0.02 + (k % 7) * 0.001; du += Math.abs(R.height('woodgrain', u + 0.05, v, { seed: 5 }) - R.height('woodgrain', u, v, { seed: 5 })); dv += Math.abs(R.height('woodgrain', u, v + 0.05, { seed: 5 }) - R.height('woodgrain', u, v, { seed: 5 })); }
    ok(dv > 1.5 * du, `woodgrain: long lines along u (change along ${du.toFixed(2)}, across ${dv.toFixed(2)})`);
    const geo = (s) => run1(fine, { pattern: 'woodgrain', size: 0.02, depth: 0.0004, seed: s, part: true, partColor: '#8a5a2b' }).mesh;
    const body0 = fine.toArrays(), g = geo(2), g2 = geo(2), arr = g.toArrays();
    ok(arr.p.length > body0.p.length && arr.nf > body0.nf, 'pattern part: the shown mesh holds a second part');
    // the body's points stay, in place and in order
    ok(body0.p.every((x, i) => arr.p[i] === x), 'pattern part: the body\'s points do not move');
    ok(g.P.slice(0, g.nv * 3).every((x, i) => x === g2.P[i]), 'pattern part: the same twice');
    const painted = []; for (let f = 0; f < g.nf; f++) if (!g.faceDead(f) && g.facePaint(f) === '#8a5a2b') painted.push(f);
    const PI = await I('mesh/pieces.js'), part = PI.takeFaces(g, painted), pi = part.info();
    ok(painted.length > 100 && painted.length < g.faceCount && pi.closed && pi.volume > 0, `pattern part: ${painted.length} faces in its color, closed (no open edge), volume ${(pi.volume * 1e9).toFixed(1)} mm³`);
    const top = Math.max(...Array.from({ length: part.nv }, (_, v) => part.P[v * 3 + 2])), bz = Math.max(...Array.from({ length: fine.nv }, (_, v) => fine.P[v * 3 + 2]));
    ok(top > bz + 0.0003 && top <= bz + 0.0004 + 1e-12, `pattern part: stands up to the depth (${((top - bz) * 1000).toFixed(3)} mm) and touches the body`);
    const off = run1(fine, { pattern: 'woodgrain', size: 0.02, depth: 0.0004, part: false }).mesh;
    ok(off.faceCount === fine.faceCount && maxMove(fine, off) > 0.0002, 'pattern part off: as before, the body carries the pattern');
    const into = run1(fine, { pattern: 'woodgrain', size: 0.02, depth: -0.0004, part: true }).mesh;
    ok(into.faceCount === fine.faceCount && into.info().closed, 'pattern part on with the depth in: no part, the pattern is cut in as before');
    const old = MD.MODS.relief.clean({ pattern: 'bricks', size: 0.01 });
    ok(old.part === false && old.partColor === '#8a5a2b', 'a file from before: the new settings take their defaults'); }
  // the worker's job: the same result with the pixels passed as data
  { const job = await I('mesh/mod-job.js'), arr = fine.toArrays(), m1 = mod({ pattern: 'picture', image: 'tabc', size: 0.04 });
    const out = job.evaluate({ mesh: arr, mods: [m1], refs: [[0, structuredClone({ image: img })]] });
    const here = MD.evaluate(fine, [m1], { refs: new Map([[0, { image: img }]]) }).mesh.toArrays();
    ok(out.mesh.p.length === here.p.length && out.mesh.p.every((x, i) => x === here.p[i]) && out.info[0].coarse === false, 'in the worker: the same positions'); }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
  let pass = 0, fail = 0;
  await run({ ok: (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } }, section: (s) => console.log(s), APP: path.join(root, 'public_html/assets/apps/modelcraft/dev') });
  console.log(`${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
