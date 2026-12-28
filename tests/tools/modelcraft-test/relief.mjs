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
  const PROC = R.PATTERNS.filter((x) => x !== 'material');   // MW.1787: From the material has no formula of its own (below)
  for (const pat of PROC) {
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
  for (const pat of PROC) for (const lay of ['box', 'uv']) {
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
    // two known hashes, one per math library: 622056189 on x86-64 Linux with Node 22, the same for 0.15, 0.16 and this build
    { let h = 0x811c9dc5; const u = new Uint8Array(full.P.buffer, full.P.byteOffset, full.nv * 24); for (let i = 0; i < u.length; i++) h = Math.imul(h ^ u[i], 16777619) >>> 0;
      ok(knob.faceCount === 12288 && full.nv === 12290 && [2446388072, 622056189].includes(h), 'mask: with none, the same vertex positions as before this build (' + h + ')'); }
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
  // MW.1699: roof tiles, and the lay Down the slope
  { const { Mesh } = await I('mesh.js'), COURSE = 1.4, size = 0.02, depth = 0.003;
    ok(R.PATTERNS.includes('rooftiles') && R.PERIOD.rooftiles[0] === 1 && R.PERIOD.rooftiles[1] === COURSE, 'roof tiles: listed, a course 1.4 tile widths long');
    const h = (u, v, sharp = 0) => R.height('rooftiles', u, v, { sharp });
    ok([0.5, 1].every((sh) => Array.from({ length: 400 }, (_, k) => h(k * 0.0137, k * 0.0311, sh) === h(k * 0.0137, k * 0.0311)).every(Boolean)), 'roof tiles: Sharpness 0, 0.5 and 1 give the same S and lap');
    // v is up: going down (v falling) the height rises to the lap edge, then steps down onto the course below
    const top = h(0.82, -COURSE * 0.959), low = h(0.82, -COURSE * 1.001), pan = h(0.32, -0.001), crest = h(0.82, -0.001);
    ok(top - low > 0.23 && Math.abs((top - low) / (crest - pan) - 1 / 3) < 0.02, `roof tiles: the lap step (${(top - low).toFixed(3)}) is a third of the roll's height (${(crest - pan).toFixed(3)})`);
    ok([0.1, 0.4, 0.7].every((v) => h(0.82, -v * COURSE - 0.02) > h(0.82, -v * COURSE)), 'roof tiles: within a course the height rises toward the eave');
    { let a = 0; for (let k = 0; k < 2000; k++) { const u = k / 2000; if (h(u, -0.3) < h(0.32, -0.3) + 0.5 * 0.75) a++; } ok(a / 2000 > 0.55, `roof tiles: a wide pan and a narrower roll (${(a / 20).toFixed(0)}% of the width below half the roll)`); }

    // a slab on a slope: pitch in degrees, its top face running `len` up from the eave, `w` wide; turned by `turn` about z
    const slab = (deg, len, w, t, turn = 0) => {
      const a = (deg * Math.PI) / 180, c = Math.cos(a), sn = Math.sin(a), zr = len * sn, yr = len * c;
      const rot = ([x, y, z]) => { const q = (turn * Math.PI) / 180; return [x * Math.cos(q) - y * Math.sin(q), x * Math.sin(q) + y * Math.cos(q), z]; };
      const nn = [0, -sn * t, c * t], top = [[-w / 2, -yr, 0], [w / 2, -yr, 0], [w / 2, 0, zr], [-w / 2, 0, zr]];
      const pts = [...top.map((p) => [p[0] - nn[0], p[1] - nn[1], p[2] - nn[2]]), ...top].map(rot);
      return { pts, faces: [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]] };
    };
    const join = (parts) => { const pts = [], faces = []; for (const p of parts) { const b = pts.length; pts.push(...p.pts); faces.push(...p.faces.map((f) => f.map((i) => i + b))); } const m = Mesh.fromLists(pts, faces); for (let i = 0; i < m.nh; i++) m.hFl[i] |= 8; return m; };
    const gable = (deg) => join([slab(deg, 0.12, 0.1, 0.004), slab(deg, 0.12, 0.1, 0.004, 180)]);
    const go = (mesh, p) => MD.evaluate(mesh, MD.cleanMods([{ type: 'relief', params: { pattern: 'rooftiles', size, depth, lay: 'slope', ...p } }]));
    // sample the shown height (moved along the normal / depth) on the top face of a slope, along the slope, at level position x
    const profile = (fine, out, turn, deg, x, len = 0.12, D = depth) => {
      const q = (turn * Math.PI) / 180, a = (deg * Math.PI) / 180, nrm = [Math.sin(q) * Math.sin(a), -Math.cos(q) * Math.sin(a), Math.cos(a)], dn = [Math.sin(q) * Math.cos(a), -Math.cos(q) * Math.cos(a), -Math.sin(a)], ax = [Math.cos(q), Math.sin(q), 0];
      const pts = [];
      // one column of vertices: the one nearest x
      let col = Infinity; for (let v = 0; v < fine.nv; v++) { const u = fine.P[v * 3] * ax[0] + fine.P[v * 3 + 1] * ax[1]; if (Math.abs(u - x) < Math.abs(col - x)) col = u; }
      for (let v = 0; v < fine.nv; v++) {
        const p = [fine.P[v * 3], fine.P[v * 3 + 1], fine.P[v * 3 + 2]], u = p[0] * ax[0] + p[1] * ax[1], along = p[0] * dn[0] + p[1] * dn[1] + p[2] * dn[2];
        const onTop = p[0] * nrm[0] + p[1] * nrm[1] + p[2] * nrm[2], eaveZ = p[2];
        const own = p[0] * -ax[1] + p[1] * ax[0];   // how far up its own slab's side of the ridge (the other slab meets it on the ridge line)
        if (Math.abs(u - col) > 1e-9 || Math.abs(onTop - onTopOf(deg, len)) > 1e-9 || eaveZ < -1e-9 || own > -0.0045) continue;   // (the other slab's end face, 4 mm thick, lies in this plane at 45°)
        const moved = (out.P[v * 3] - p[0]) * nrm[0] + (out.P[v * 3 + 1] - p[1]) * nrm[1] + (out.P[v * 3 + 2] - p[2]) * nrm[2];
        pts.push([along, moved / D]);
      }
      return pts.sort((m, n) => m[0] - n[0]);
    };
    // the top plane of a slab goes through (0, −len·cos, 0): its distance along the normal
    const onTopOf = (deg, len) => len * Math.cos((deg * Math.PI) / 180) * Math.sin((deg * Math.PI) / 180);
    // the lap edges: where the height falls sharply going downhill → [position, width of the fall]
    const steps = (pr) => {
      const out = [];
      for (let i = 1; i < pr.length; i++) if (pr[i][1] < pr[i - 1][1] - 1e-4) {
        let j = i; while (j + 1 < pr.length && pr[j + 1][1] < pr[j][1] - 1e-4) j++;
        if (pr[i - 1][1] - pr[j][1] > 0.15) out.push([pr[i - 1][0], pr[j][0] - pr[i - 1][0]]);
        i = j;
      }
      return out;
    };
    for (const deg of [30, 45, 15]) {
      const fine = subdivide(gable(deg), 8, { flat: true }), res = go(fine, {}), out = res.mesh, lens = [];
      let good = true, lapW = 0, whole = true;
      for (const turn of [0, 180]) {
        const pr = profile(fine, out, turn, deg, 0.0062), st = steps(pr), eave = pr[pr.length - 1];
        // rising toward the eave within a course
        let up = 0, down = 0; for (let i = 1; i < pr.length; i++) { const d = pr[i][1] - pr[i - 1][1]; if (d > 1e-4) up++; else if (d < -1e-4) down++; }
        for (let i = 1; i < st.length; i++) lens.push(st[i][0] - st[i - 1][0]);
        for (const s of st) lapW = Math.max(lapW, s[1]);
        // the lowest course is whole: the eave is a lap edge (full height), and the last step is one course above it
        if (!(st.length >= 3 && up > 3 * down && Math.abs(eave[0] - st[st.length - 1][0] - COURSE * size) < 0.0015)) good = false;
        const full = pr.reduce((m, p) => Math.max(m, p[1]), 0); if (!(eave[1] > full - 0.06)) whole = false;
      }
      const lo = Math.min(...lens), hi = Math.max(...lens), mean = lens.reduce((a, b) => a + b, 0) / lens.length;
      ok(good && Math.abs(mean / (COURSE * size) - 1) < 0.02 && hi / lo < 1.06, `gable ${deg}°: laps step downhill on both slopes, course ${(mean * 1000).toFixed(2)} mm along the slope (${(lo * 1000).toFixed(2)}…${(hi * 1000).toFixed(2)})`);
      ok(whole, `gable ${deg}°: a lap edge sits on each eave (the lowest course is a whole tile)`);
      ok(lapW > 0 && lapW <= (COURSE * size) / 5, `gable ${deg}°: the step is ${(lapW * 1000).toFixed(2)} mm, under a fifth of the course`);
      if (deg === 30) {
        // rolls in line: the crest's x at several places up the slope
        const xs = [];
        for (const along of [0.25, 0.5, 0.75]) {
          let best = null;
          const a = (deg * Math.PI) / 180;
          for (let v = 0; v < fine.nv; v++) {
            const x = fine.P[v * 3], y = fine.P[v * 3 + 1], z = fine.P[v * 3 + 2];
            if (y > 0 || Math.abs(-y * Math.sin(a) + z * Math.cos(a) - onTopOf(deg, 0.12)) > 1e-9 || Math.abs(z - 0.12 * Math.sin(a) * along) > 0.0005 || x < 0 || x > size) continue;
            const moved = Math.hypot(out.P[v * 3] - x, out.P[v * 3 + 1] - y, out.P[v * 3 + 2] - z);
            if (!best || moved > best[1]) best = [x, moved];
          }
          xs.push(best?.[0]);
        }
        ok(xs.every((x) => x !== undefined) && Math.max(...xs) - Math.min(...xs) <= size / 10, `gable: a roll's crest keeps its place from ridge to eave (${xs.map((x) => (x * 1000).toFixed(2))} mm)`);
      }
    }
    { const base = subdivide(gable(30), 6, { flat: true });
      for (const lay of ['box', 'uv', 'slope', 'ball']) for (const d of [depth, -depth]) { const r = go(base, { lay, depth: d }); if (!(r.mesh.info().closed && r.mesh.faceCount === base.faceCount)) ok(false, `roof tiles ${lay} ${d}: closed`); }
      ok(true, 'roof tiles: closed with From three sides, UVs, ball and Down the slope, out and in');
      // the default size (5 mm) on a plain roof slab 40 x 30 mm: the levels the button asks for, and the step they give
      const one = join([slab(30, 0.03, 0.04, 0.002)]), L = R.levelsFor(R.edgeLengths(one).longest, 'rooftiles', 0.005, 24), fine = subdivide(one, L, { flat: true }), res = go(fine, { size: 0.005, depth: 0.0005 });
      const st = steps(profile(fine, res.mesh, 0, 30, 0.0012, 0.03, 0.0005)), lapW = Math.max(...st.map((x) => x[1]));
      ok(go(one, { size: 0.005 }).info[0].coarse === true && res.info[0].coarse === false && st.length >= 3 && lapW <= (COURSE * 0.005) / 5 && res.mesh.info().closed && res.mesh.faceCount * 2 < 320000,
        `roof tiles 5 mm on a 40 x 30 mm slab: ${L} levels, then not coarse; step ${(lapW * 1000).toFixed(2)} mm of a ${COURSE * 5} mm course, ${res.mesh.faceCount * 2} triangles`); }
    // a hip roof: a square pyramid, each face laps downhill from its own eave
    { const s = 0.06, zt = 0.04, m = Mesh.fromLists([[-s, -s, 0], [s, -s, 0], [s, s, 0], [-s, s, 0], [0, 0, zt]], [[0, 3, 2, 1], [0, 1, 4], [1, 2, 4], [2, 3, 4], [3, 0, 4]]);
      for (let i = 0; i < m.nh; i++) m.hFl[i] |= 8;
      const fine = subdivide(m, 7, { flat: true }), out = go(fine, { size: 0.012 }).mesh, len = Math.hypot(s, zt), sl = [];
      for (const q of [0, 90, 180, 270]) {
        const a = (q * Math.PI) / 180, outw = [Math.sin(a), -Math.cos(a)], nrm = [(outw[0] * zt) / len, (outw[1] * zt) / len, s / len], dn = [(outw[0] * s) / len, (outw[1] * s) / len, -zt / len], pr = [];
        for (let v = 0; v < fine.nv; v++) {
          const p = [fine.P[v * 3], fine.P[v * 3 + 1], fine.P[v * 3 + 2]];
          const lat = p[0] * Math.cos(a) + p[1] * Math.sin(a), up = p[2];
          if (Math.abs(lat) > 0.0004 || Math.abs(p[0] * nrm[0] + p[1] * nrm[1] + p[2] * nrm[2] - (s * zt) / len) > 1e-9 || up < 1e-9 || up > zt * 0.95) continue;
          pr.push([p[0] * dn[0] + p[1] * dn[1] + p[2] * dn[2], ((out.P[v * 3] - p[0]) * nrm[0] + (out.P[v * 3 + 1] - p[1]) * nrm[1] + (out.P[v * 3 + 2] - p[2]) * nrm[2]) / 0.003]);
        }
        pr.sort((x, y) => x[0] - y[0]);
        let up = 0, down = 0; for (let i = 1; i < pr.length; i++) { const d = pr[i][1] - pr[i - 1][1]; if (d > 1e-4) up++; else if (d < -1e-4) down++; }
        const st = steps(pr);
        for (let i = 1; i < st.length; i++) sl.push(st[i][0] - st[i - 1][0]);
        if (!(up > 3 * down && st.length >= 2)) sl.push(NaN);
      }
      ok(out.info().closed && sl.length >= 4 && sl.every((x) => Math.abs(x / (COURSE * 0.012) - 1) < 0.05), `hip roof: all four slopes lap downhill, courses ${sl.map((x) => (x * 1000).toFixed(1)).join(', ')} mm`); }
    // other patterns: the other lays give what they gave; Down the slope works with them too
    { const base = subdivide(gable(30), 5, { flat: true });
      const hash = (m) => { let h = 0x811c9dc5; const u = new Uint8Array(m.P.buffer, m.P.byteOffset, m.nv * 24); for (let i = 0; i < u.length; i++) h = Math.imul(h ^ u[i], 16777619) >>> 0; return h; };
      for (const pat of ['bricks', 'woodgrain', 'knurl']) { const a = go(base, { pattern: pat }).mesh; ok(a.info().closed && maxMove(base, a) > 0.001 && hash(a) !== hash(go(base, { pattern: pat, lay: 'box' }).mesh), `${pat} Down the slope: shaped and closed`); }
      const lvl = subdivide(PR.makePrimitive('cube', { size: 0.04 }), 4, { flat: true }), a = go(lvl, { pattern: 'bricks' }).mesh;
      ok(a.info().closed && maxMove(lvl, a) > 0.001, 'Down the slope on a box: level faces take the plan view, walls run down'); }
    ok(MD.cleanMods([{ type: 'relief', params: { pattern: 'rooftiles', lay: 'slope' } }])[0].params.lay === 'slope' && MD.cleanMods([{ type: 'relief', params: { pattern: 'rooftiles', lay: 'slope' } }])[0].params.pattern === 'rooftiles', 'roof tiles and the lay survive the clean rule of a file');
    { const model = new M.Model(), p = { pattern: 'rooftiles', size, depth, lay: 'slope' };
      const d = model.change('add', (mm) => { const x = mm.newMeshDef(subdivide(gable(30), 4, { flat: true }), 'Roof'); mm.place(mm.root, x.id, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); return x; });
      model.change('relief', (mm) => { mm.def(d.id).mods = MD.cleanMods([{ type: 'relief', params: p }]); }, [d.id]);
      M.setMeshHooks({ clean: MD.cleanMods });
      const back = new M.Model(); back.load(JSON.parse(JSON.stringify(model.toJSON())));
      const bd = [...back.defs.values()].find((x) => x.mods?.length);
      ok(bd.mods[0].params.pattern === 'rooftiles' && bd.mods[0].params.lay === 'slope', 'roof tiles: saved and opened the same'); } }
  // the worker's job: the same result with the pixels passed as data
  { const job = await I('mesh/mod-job.js'), arr = fine.toArrays(), m1 = mod({ pattern: 'picture', image: 'tabc', size: 0.04 });
    const out = job.evaluate({ mesh: arr, mods: [m1], refs: [[0, structuredClone({ image: img })]] });
    const here = MD.evaluate(fine, [m1], { refs: new Map([[0, { image: img }]]) }).mesh.toArrays();
    ok(out.mesh.p.length === here.p.length && out.mesh.p.every((x, i) => x === here.p[i]) && out.info[0].coarse === false, 'in the worker: the same positions'); }

  // MW.1381: a person's own start for new Reliefs, kept in the browser store
  { const D = await I('mesh/mod-defaults.js'), held = new Map(), was = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    const fake = { getItem: (k) => held.get(k) ?? null, setItem: (k, v) => { held.set(k, String(v)); }, removeItem: (k) => { held.delete(k); } };
    const use = (value) => Object.defineProperty(globalThis, 'localStorage', { value, configurable: true, writable: true });
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b), std = structuredClone(MD.MODS.relief.defaults);
    try {
      use(fake);
      ok(D.savedDefaults('relief') === null && same(D.startMod('relief'), MD.newMod('relief')), 'no default saved: the standard start');
      const mine = { ...std, pattern: 'honeycomb', size: 0.003, depth: -0.0008, angle: 30, sharp: 0.5, lay: 'ball', seed: 9, part: true, partColor: '#112233', image: 'tabc', mask: 'd7', maskSide: 'outside', maskFade: 0.003 };
      ok(D.saveDefaults('relief', mine) === true, 'saving says it did');
      const kept = JSON.parse(held.get(D.DEFAULTS_KEY)).relief;
      ok(['image', 'mask', 'maskSide', 'maskFade'].every((k) => !(k in kept)), 'the picture and the mask settings are not written');
      const a = D.startMod('relief'), b = D.startMod('relief');
      ok(same(a.params, { ...mine, image: '', mask: '', maskSide: 'inside', maskFade: 0 }) && a.params !== b.params, 'a new Relief starts from the saved settings, each with its own copy');
      ok(same(MD.newMod('relief').params, std) && same(MD.MODS.relief.defaults, std), 'newMod and the standard are unchanged');
      held.set(D.DEFAULTS_KEY, JSON.stringify({ relief: { pattern: 'plaid', size: '3', depth: 5000, sharp: 2, angle: null, lay: 'spiral', seed: 1.5, part: 'yes', partColor: 'red', extra: 1, image: 'tabc', mask: 'd7' } }));
      ok(same(D.savedDefaults('relief'), std), 'a bad pattern, text for a number, numbers out of range, unknown keys, picture and mask: the standard value for each');
      held.set(D.DEFAULTS_KEY, '{broken');
      ok(D.savedDefaults('relief') === null && same(D.startMod('relief').params, std), 'a broken entry reads as none');
      D.saveDefaults('relief', mine);
      ok(D.clearDefaults('relief') === true && D.savedDefaults('relief') === null && !held.has(D.DEFAULTS_KEY), 'reset: nothing saved any more');
      ok(D.saveDefaults('scale', {}) === false && D.savedDefaults('toString') === null, 'only a type that has a default is kept');
      use({ getItem: () => null, setItem: () => { throw new Error('full'); }, removeItem: () => { throw new Error('full'); } });
      ok(D.saveDefaults('relief', mine) === false, 'a store that cannot be written: saving says it did not');
    } finally { if (was) Object.defineProperty(globalThis, 'localStorage', was); else delete globalThis.localStorage; } }

  // ---- MW.1787: From the material ----
  section('relief From the material (MW.1787)');
  { const RM = await I('mesh/relief-material.js'), MAT = await I('render/materials.js'), { makeTexture } = await I('render/textures.js');
    // rows run bottom-up, as the material's textures: an asymmetric field
    const f2 = { data: Float32Array.from([0, 0, 1, 1]), w: 2, h: 2 };   // row 0 (v = 0…0.5) low, row 1 high
    ok(RM.sampleField(f2, 0.25, 0.25) === 0 && RM.sampleField(f2, 0.25, 0.75) === 1, 'the height field: its first row is at v = 0 (no flip of the drawn material)');
    const nz = RM.normalise(Float32Array.from([0.55, 0.7, 0.625]));
    ok(nz[0] === 0 && Math.abs(nz[1] - 1) < 1e-6 && Math.abs(nz[2] - 0.5) < 1e-6 && RM.normalise(Float32Array.from([0.4, 0.4])) === null, 'a narrow span is stretched to 0…1; a flat one is no height');
    const oak = RM.heightField('mat:wood-oak'), t = makeTexture(MAT.material('wood-oak').tex, 512);
    ok(oak && oak.w === t.w && oak.h === t.h && oak.tile[0] === 2.4 && oak.tile[1] === 0.84 && oak.data.every((x) => x >= 0 && x <= 1), 'oak: the texture\'s height, its tile');
    ok(!RM.heightField('mat:metal-steel') && !RM.heightField('#ff0000') && !RM.heightField('img:abc|1,0,0,0,0,1,0,0') && !RM.heightField('mat:nothing'), 'no height: a plain finish, a color, a picture, an unknown material');
    // a model: a 100 mm block with no UVs, placed with brick paint, material scale 0.1
    const model = new M.Model(), mesh = PR.makePrimitive('cube', { size: 0.1 });
    mesh.removeAttr('uv');
    const d = model.newMeshDef(subdivide(mesh, 6, { flat: true }), 'Block');
    d.texScale = 0.1;
    const iid = model.place(model.root, d.id, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
    const inst = model.root.insts.get(iid);
    inst.color = 'mat:brick-red';
    const P = { pattern: 'material', depth: 0.0006, material: 'mat:wood-oak' };
    const go = (data = RM.materialData(model, d, P.material)) => MD.evaluate(d.mesh, [mod(P)], { refs: new Map([[0, { material: data }]]) });
    ok(RM.materialData(model, d, P.material).paint === 'mat:brick-red', 'one placement: its paint, not the one kept with the modifier');
    const r = go(), out = r.mesh;
    ok(out.info().closed && r.info[0].material.found && maxMove(d.mesh, out) > 0.0005 && maxMove(d.mesh, out) <= 0.0006 + 1e-12, 'brick: closed, raised by at most the depth');
    ok(Math.abs(r.info[0].material.detail - 0.06) < 1e-12, 'the detail is the smaller side of the drawn tile (0.6 m × 0.1)');
    // top face: each point stands as high as the brick texture is where the view draws it
    const F = RM.heightField('mat:brick-red'), uv = out.attrArray('uv');
    let worst = 0, n = 0, joint = 0, brick = 0;
    const up = [0, 0, 0];
    for (let h = 0; h < out.nh; h++) {
      if (out.heDead(h)) continue;
      const v = out.hV[h], z0 = d.mesh.P[v * 3 + 2];
      if (Math.abs(z0 - 0.1) > 1e-9 || Math.abs(d.mesh.P[v * 3]) > 0.045 || Math.abs(d.mesh.P[v * 3 + 1]) > 0.045) continue;
      const q = MAT.planarUV([d.mesh.P[v * 3], d.mesh.P[v * 3 + 1], z0], [0, 0, 1]), U = q[0] / 0.9 / 0.1, V = q[1] / 0.6 / 0.1, want = 0.0006 * RM.sampleField(F, U, V), got = out.P[v * 3 + 2] - z0;
      worst = Math.max(worst, Math.abs(got - want), Math.abs(uv[h * 2] - q[0] / 0.9) * 0.001, Math.abs(uv[h * 2 + 1] - q[1] / 0.6) * 0.001); n++;
      if (got < 0.0002) joint++; else if (got > 0.00045) brick++;
    }
    ok(n > 100 && worst < 1e-7 && joint > 0 && brick > joint, `top face: height and written UVs follow the drawn brick (${n} corners, ${joint} in joints)`);
    // the cache key: the placement's paint, the Material scale, the material
    const sig = () => RM.signature(model, d, P.material);
    const a = sig(); inst.color = 'mat:wood-oak'; const b = sig(); d.texScale = 0.2; const c = sig();
    ok(a !== b && b !== c, 'the key changes with the placement\'s paint and the Material scale');
    const key = () => new ME.ModEval(model).keyOf(Object.assign(d, { mods: [mod(P)] }));
    const k1 = key(); inst.color = 'mat:brick-red'; const k2 = key(); d.texScale = 0.1; const k3 = key(); d.mods = [];
    ok(k1 !== k2 && k2 !== k3, 'ModEval\'s key changes too');
    // two placements painted differently: the one kept with the modifier
    const i2 = model.place(model.root, d.id, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0.3, 0, 0, 1]);
    model.root.insts.get(i2).color = 'mat:wood-oak';
    ok(RM.materialData(model, d, 'mat:wood-oak').paint === 'mat:wood-oak' && RM.materialData(model, d, 'mat:brick-red').paint === 'mat:brick-red', 'placements that differ: the paint kept with the modifier');
    model.root.insts.delete(i2);
    // no height: nothing happens
    inst.color = '#3366cc';
    const none = go();
    ok(maxMove(d.mesh, none.mesh) === 0 && none.info[0].material.found === false && !none.mesh.hasAttr('uv') && !none.info[0].coarse, 'a plain color: nothing is raised and it says so');
    // a face painted with its own material takes its own
    const two = d.mesh.clone(), oakId = two.paintIndex('mat:wood-oak'), nn = [0, 0, 0];
    ok([...two.fMat.slice(0, two.nf)].every((x) => x === -1), 'a new mesh has no paint on any face, so painting one face paints only it');
    for (let f = 0; f < two.nf; f++) if (!two.faceDead(f) && two.faceNormal(f, nn)[2] > 0.9) two.setFaceMat(f, oakId);
    const def2 = { mesh: two, texScale: 0.1 }, data2 = { paint: '#3366cc', scale: 0.1, fields: new Map([['mat:wood-oak', RM.heightField('mat:wood-oak')]]) };
    const o2 = MD.evaluate(two, [mod(P)], { refs: new Map([[0, { material: data2 }]]) }).mesh;
    let topMoved = 0, sideMoved = 0;
    for (let v = 0; v < two.nv; v++) { const x = two.P[v * 3], y = two.P[v * 3 + 1], z = two.P[v * 3 + 2], m = Math.hypot(o2.P[v * 3] - x, o2.P[v * 3 + 1] - y, o2.P[v * 3 + 2] - z);
      if (Math.abs(z - 0.1) < 1e-9 && Math.abs(x) < 0.04 && Math.abs(y) < 0.04) topMoved = Math.max(topMoved, m); if (z > 0.01 && z < 0.09) sideMoved = Math.max(sideMoved, m); }
    ok(def2 && topMoved > 0.0003 && sideMoved === 0, 'one face painted oak on a plain block: that face takes oak, the sides stay flat');
    // Material scale of a mesh goes through the file
    { const m2 = new M.Model(), g = m2.newMeshDef(PR.makePrimitive('cube', { size: 0.1 }), 'B'); g.texScale = 0.1; m2.place(m2.root, g.id, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
      const x = new M.Model(); x.load(JSON.parse(JSON.stringify(m2.toJSON())));
      ok([...x.defs.values()].some((q) => q.mesh && q.texScale === 0.1), 'a mesh keeps its Material scale through the file'); }
    ok(MD.MODS.relief.clean({ pattern: 'material', material: 'mat:wood-oak' }).material === 'mat:wood-oak' && MD.MODS.relief.clean({ material: 'javascript:1' }).material === '', 'the kept paint is cleaned');
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
  let pass = 0, fail = 0;
  await run({ ok: (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } }, section: (s) => console.log(s), APP: path.join(root, 'public_html/assets/apps/modelcraft/dev') });
  console.log(`${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
