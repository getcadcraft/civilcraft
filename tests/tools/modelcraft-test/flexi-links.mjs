#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * flexi-links.mjs — known answers for Flexi links (0.14 MW.150; flexi-links.js). Lengths in millimetres.
 *   node tools/modelcraft-test/flexi-links.mjs      on its own
 *   run({ok, close, section, APP})                  from bin/test-modelcraft.mjs
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export async function run({ ok, close, section, APP }) {
  const F = await import(pathToFileURL(path.join(APP, 'flexi-links.js')));
  const S = await import(pathToFileURL(path.join(APP, 'solids.js')));
  const M = await S.manifold(() => import(pathToFileURL(path.join(ROOT, 'public_html/assets/vendor/manifold-3d/current/manifold.js')).href));
  section('Flexi links (0.14 MW.150)');

  const key = (p) => p.map((x) => Math.round(x * 1e4)).join(',');
  const closed = (tris) => {
    const e = new Map();
    for (const [a, b, c] of tris) for (const [p, q] of [[a, b], [b, c], [c, a]]) { const k = key(p) + '>' + key(q); e.set(k, (e.get(k) || 0) + 1); }
    for (const [k, n] of e) { const [p, q] = k.split('>'); if (n !== 1 || e.get(q + '>' + p) !== 1) return false; }
    return true;
  };
  const vol = (tris, o = [0, 0, 0]) => { let v = 0; for (const t of tris) { const [a, b, c] = t.map((p) => [p[0] - o[0], p[1] - o[1], p[2] - o[2]]); v += (a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6; } return v; };
  // loose pieces of a triangle soup, by shared corners
  const pieces = (tris) => {
    const up = new Map();
    const find = (a) => { while (up.get(a) !== a) { up.set(a, up.get(up.get(a))); a = up.get(a); } return a; };
    for (const t of tris) {
      const ks = t.map(key);
      for (const k of ks) if (!up.has(k)) up.set(k, k);
      up.set(find(ks[1]), find(ks[0])); up.set(find(ks[2]), find(ks[0]));
    }
    const out = new Map();
    for (const t of tris) { const r = find(key(t[0])); if (!out.has(r)) out.set(r, []); out.get(r).push(t); }
    return [...out.values()].map((ts) => {
      const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
      for (const t of ts) for (const p of t) for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], p[k]); max[k] = Math.max(max[k], p[k]); }
      return { tris: ts, min, max };
    }).sort((a, b) => a.min[0] - b.min[0] || a.min[1] - b.min[1]);
  };
  // an outline in plan (counter-clockwise), pushed from z0 to z1
  const prism = (outline, z0, z1, at = [0, 0, 0]) => {
    const cs = new M.CrossSection([outline]), man = M.Manifold.extrude(cs, z1 - z0), g = man.getMesh(), out = [];
    for (let i = 0; i < g.triVerts.length; i += 3) out.push([0, 1, 2].map((k) => { const v = g.triVerts[i + k]; return [g.vertProperties[v * g.numProp] + at[0], g.vertProperties[v * g.numProp + 1] + at[1], g.vertProperties[v * g.numProp + 2] + z0 + at[2]]; }));
    man.delete(); cs.delete();
    return out;
  };
  const bar = (L, W, H, at) => prism([[0, 0], [L, 0], [L, W], [0, W]], 0, H, at);
  const bb = (L, W, H) => ({ min: [0, 0, 0], max: [L, W, H] });
  const D = F.DEFAULTS;

  // ---- the stations
  const p6 = F.planCuts(bb(120, 14, 8), { links: 6 });
  ok(p6.ok && p6.cuts.length === 5, '6 links: 5 cuts');
  const each = (120 - 5 * 0.6) / 6;
  ok(p6.ok && p6.cuts.every((c, i) => close(c, (i + 1) * each + i * 0.6, 1e-12)), 'evenly spaced: six links of the same length');
  ok(F.planCuts(bb(120, 14, 8), { linkLength: 19 }).cuts.length === 5, 'link length 19: five cuts, no link shorter than 19');
  ok(F.planCuts(bb(14, 120, 8), { axis: 'y', links: 6 }).cuts.every((c, i) => close(c, p6.cuts[i], 1e-12)), 'axis y takes its stations along Y');
  const tc = F.planCuts(bb(120, 14, 8), { links: 20 });
  ok(!tc.ok && tc.code === 'too-close' && Number.isFinite(tc.at), '20 links on 120: too close, with the station');
  const te = F.planCuts(bb(120, 14, 8), { at: [60, 115] });
  ok(!te.ok && te.code === 'too-close' && te.at === 115, 'a cut 5 from the end: too close');
  ok(F.planCuts(bb(120, 14, 8), { links: 1 }).code === 'no-cuts' && F.planCuts(bb(120, 14, 8), { linkLength: 100 }).code === 'no-cuts', 'one link: no cuts');

  // ---- the seat: the mouth is narrower than the head, with the neck's own width, clearance and swing
  for (const swing of [0, 10, 15, 25]) {
    const s = F.headSeat({ ...D, swing }), th = (swing * Math.PI) / 180;
    ok(s && s.mouth < D.head && s.mouth >= D.neck + 2 * D.clear - 1e-12 && s.mouth >= 2 * (s.d * Math.tan(th) + (D.neck / 2 + D.clear) / Math.cos(th)) - 1e-9,
      `swing ${swing}: mouth ${s?.mouth.toFixed(3)} at the face, head ${D.head}`);
  }
  ok(F.headSeat({ ...D }).d === D.head / 2 && F.headSeat({ ...D }).grip > 0.45, 'start values: the whole head sits inside the next link and holds by over 0.45 a side');
  ok(F.headSeat({ ...D, swing: 45 }) === null && F.headSeat({ ...D, neck: 4.8 }) === null, 'a mouth as wide as the head: no seat');

  // ---- the window's figures read back as they are (the app's own length format would show 0.35 mm as 0.3)
  const { show } = await import(pathToFileURL(path.join(APP, 'flexi-links-dialog.js')));
  const U = await import(pathToFileURL(path.join(APP, 'units.js')));
  ok(['mm', 'cm', 'm', 'um', 'mil', 'in', 'ft-in', 'ft'].every((u) => [D.gap, D.head, D.neck, D.clear, D.cover].every((v) => Math.abs(U.parseLength(show(v, u), u) * 1000 - v) <= v * 6e-4)) && show(D.clear, 'mm') === '0.35 mm',
    'every start value shown in the window reads back, in each unit');

  // ---- the bar
  const r = F.flexiLinks(M, bar(120, 14, 8), { axis: 'x', cuts: p6.cuts });
  ok(r.ok && r.links === 6 && r.joints.length === 5 && r.joints.every((j) => j.made), 'bar 120 x 14 x 8, 5 cuts: 6 links, 5 joints', JSON.stringify(r.joints ?? r));
  ok(r.ok && closed(r.tris) && r.stats.pieces === 6, 'closed, 6 loose pieces');
  const P = pieces(r.ok ? r.tris : []);
  ok(P.length === 6 && P.every((q) => closed(q.tris) && vol(q.tris) > 0), 'each of the 6 pieces is closed on its own');
  ok(r.ok && close(r.stats.thinnestWall, 1.2, 1e-9), 'thinnest wall 1.2 (the cover)');
  // volume: bar − gaps − pockets + heads, the pocket and head areas worked out here from the joint's own description
  {
    const seat = F.headSeat(D), R = D.head / 2, th = (D.swing * Math.PI) / 180, k0 = D.neck / 2 / Math.cos(th);
    const far = 10, wide = k0 + far * Math.tan(th), d = seat.d;   // coordinates from B's face; the head's centre at d
    const circle = M.CrossSection.circle(R, 96).translate([d, 0]);
    const clip = M.CrossSection.square([30, 30]).translate([0, -15]);
    const pocket = circle.add(new M.CrossSection([[[d, -k0], [d, k0], [d - far, wide], [d - far, -wide]]])).offset(D.clear, 'Round', 2, 96).intersect(clip).area();
    // the head and neck outside link A: from A's face (−gap) on
    const tongue = circle.add(new M.CrossSection([[[-D.gap - 0.5, -D.neck / 2], [d, -D.neck / 2], [d, D.neck / 2], [-D.gap - 0.5, D.neck / 2]]])).intersect(M.CrossSection.square([30, 30]).translate([-D.gap, -15])).area();
    const band = 8 - 2 * D.cover, headBand = band - 2 * D.clear;
    const want = 120 * 14 * 8 - 5 * D.gap * 14 * 8 - 5 * pocket * band + 5 * tongue * headBand;
    ok(r.ok && Math.abs(vol(r.tris) - want) / want < 3e-6, 'volume = bar − gaps − pockets + heads (to the 1 µm grid, 3e-6)', `${vol(r.tris)} vs ${want}`);
    ok(r.ok && close(r.stats.volume, vol(r.tris), 1e-6), 'stats.volume is the triangles’ own');
    // every head's box lies inside the next link's box
    let inside = P.length === 6;
    for (let i = 0; i < 5 && inside; i++) {
      const xb = p6.cuts[i] + D.gap, hx = xb + d, B = P[i + 1];
      inside = close(B.min[0], xb, 2e-3) && hx - R >= B.min[0] - 2e-3 && hx + R <= B.max[0] + 2e-3 && 7 - R >= B.min[1] && 7 + R <= B.max[1]
        && D.cover + D.clear >= B.min[2] && 8 - D.cover - D.clear <= B.max[2]
        && close(P[i].max[0], hx + R, 2e-3);   // and the link before reaches to the front of its head
    }
    ok(inside, 'every head lies inside the next link');
    // a real gap all round: the links moved against each other by less than the clearance still do not meet
    let free = true;
    const man = (ts) => { const key2 = new Map(), V = [], I = []; for (const t of ts) for (const p of t) { const k = p.join(); let i = key2.get(k); if (i === undefined) { i = V.length / 3; key2.set(k, i); V.push(p[0] - 60, p[1] - 7, p[2] - 4); } I.push(i); } const m = new M.Mesh({ numProp: 3, vertProperties: new Float32Array(V), triVerts: new Uint32Array(I) }); m.merge(); return new M.Manifold(m); };
    const L0 = man(P[0].tris), L1 = man(P[1].tris), c = D.clear * 0.9;
    for (const mv of [[c, 0, 0], [0, c, 0], [0, -c, 0], [0, 0, c], [0, 0, -c], [-c * 0.7, 0, 0]]) if (L0.intersect(L1.translate(mv)).volume() > 1e-6) free = false;
    ok(free, 'a link moves by 0.9 of the clearance every way without meeting the next');
    // pulled apart by more than the play, the head hits the mouth: it cannot come out
    // pulled apart: free for the play, then the head runs into the mouth all the way out
    ok([1, 1.5, 2, 3].every((v) => L0.intersect(L1.translate([v, 0, 0])).volume() > 1), 'pulled along the chain, the head runs into the mouth');
    L0.delete(); L1.delete();
  }
  const r25 = F.flexiLinks(M, bar(120, 14, 8), { cuts: p6.cuts, swing: 25 });
  ok(r25.ok && r25.stats.pieces === 6 && close(r25.stats.grip, 0.0845, 1e-3), 'swing 25: still 6 pieces, held by 0.08 a side');

  // ---- refused
  const narrow = F.flexiLinks(M, bar(120, 6, 8), { cuts: p6.cuts });
  ok(!narrow.ok && narrow.code === 'no-cuts' && narrow.joints.length === 5 && narrow.joints.every((j) => !j.made && j.why === 'narrow') && !narrow.tris, '6 wide: every joint narrow, nothing cut');
  const low = F.flexiLinks(M, bar(120, 14, 3), { cuts: p6.cuts });
  ok(!low.ok && low.joints.every((j) => j.why === 'low'), '3 high: low');
  ok(F.flexiLinks(M, bar(120, 14, 8), { cuts: p6.cuts, head: 9 }).ok, 'head 9 still fits a 14 wide bar (9 + 0.7 + 2.4 = 12.1)');
  const big = F.flexiLinks(M, bar(120, 14, 8), { cuts: p6.cuts, head: 11 });
  ok(!big.ok && big.joints.every((j) => j.why === 'narrow'), 'head 11 on a 14 wide bar: every cut narrow');
  ok(F.flexiLinks(M, bar(120, 14, 8), { cuts: p6.cuts, swing: 45 }).code === 'loose', 'swing 45: the head would pull out');
  ok(F.flexiLinks(M, bar(120, 14, 8), { cuts: p6.cuts, neck: 6 }).code === 'bad', 'neck wider than head: bad');
  ok(F.flexiLinks(M, bar(120, 14, 8).slice(1), { cuts: p6.cuts }).code === 'not-solid', 'an open shape: not-solid');
  ok(F.flexiLinks(M, [...bar(120, 14, 8), ...bar(120, 14, 8, [0, 30, 0])], { cuts: p6.cuts }).code === 'many-pieces', 'already two pieces: refused');
  ok(F.flexiLinks(M, bar(120, 14, 8), { cuts: [] }).code === 'no-cuts', 'no stations: no-cuts');
  ok(F.flexiLinks(M, new Array(200001).fill(bar(1, 1, 1)[0]), { cuts: [1] }).code === 'too-fine', 'over 200000 triangles: too-fine');

  // ---- a fish: wide in the middle, a thin tail stalk, a wider fin
  const fish = prism([[0, -4], [30, -12], [60, -10], [82, -3], [92, -3], [105, -10], [105, 10], [92, 3], [82, 3], [60, 10], [30, 12], [0, 4]], 0, 8);
  const fc = [22, 40, 58, 84];
  const f = F.flexiLinks(M, fish, { cuts: fc });
  ok(f.ok && f.joints.map((j) => (j.made ? 'made' : j.why)).join() === 'made,made,made,narrow' && f.links === 4, 'fish: joints where it is wide, the tail cut not made', JSON.stringify(f.joints ?? f));
  ok(f.ok && closed(f.tris) && pieces(f.tris).length === 4 && close(pieces(f.tris).at(-1).max[0], 105, 1e-3), 'the tail stays on its link');

  // ---- along Y is the same as along X on the turned bar
  const turned = bar(120, 14, 8).map((t) => t.map((p) => [-p[1], p[0], p[2]]));   // a quarter turn about Z: length along Y
  const ry = F.flexiLinks(M, turned, { axis: 'y', cuts: p6.cuts });
  ok(ry.ok && ry.links === 6 && closed(ry.tris) && Math.abs(ry.stats.volume - r.stats.volume) < 1e-3, 'axis y: the same volume and links', `${ry.stats?.volume} vs ${r.stats?.volume}`);
  const Py = pieces(ry.ok ? ry.tris : []).sort((a, b) => a.min[1] - b.min[1]);
  ok(Py.length === 6 && Py.every((q, i) => close(q.min[1], P[i].min[0], 2e-3) && close(q.max[1], P[i].max[0], 2e-3) && close(q.min[0], -P[i].max[1], 2e-3)), 'axis y: link for link the turned picture');

  // ---- far from the origin the sizes stay on the 1 µm grid
  const at = [1e6, 1e6, 0];
  const far = F.flexiLinks(M, bar(120, 14, 8, at), { cuts: p6.cuts.map((c) => c + 1e6) });
  ok(far.ok && far.stats.pieces === 6 && closed(far.tris), '1e6 mm out: 6 closed pieces');
  const Pf = pieces(far.ok ? far.tris : []);
  ok(Pf.length === 6 && Pf.every((q, i) => [0, 1, 2].every((k) => close(q.max[k] - q.min[k], P[i].max[k] - P[i].min[k], 1.5e-3))), '1e6 mm out: link sizes within 1.5 µm');
  ok(far.ok && Math.abs(far.stats.volume - r.stats.volume) / r.stats.volume < 1e-5, '1e6 mm out: the same volume', `${far.stats?.volume} vs ${r.stats?.volume}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  let pass = 0, fail = 0;
  const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' — ' + d : '')); } };
  await run({ ok, close: (a, b, t = 1e-9) => Math.abs(a - b) <= t, section: (s) => console.log('== ' + s), APP: path.join(ROOT, 'public_html/assets/apps/modelcraft/dev') });
  console.log(`${pass} ok, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
