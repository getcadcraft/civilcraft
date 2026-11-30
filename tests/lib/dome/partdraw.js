/* SPDX-License-Identifier: Apache-2.0 */
/**
 * partdraw.js: the plan and the sections of a PARTIAL ring (0.12.1 DOME.13, lane partial-torus), as plain 2D entities (the list drawings.js describes). Host-free; mm, y up.
 *  - plan: the C shape. Faces and layers as arcs over the swept angles (broken where a door stands), the two ends (rounded: half circles at the layers' radii; flat: the wall's
 *    rectangle, the form's end line and the footing's cross strip; open: the end lines), the footings, the tube's centre line, the floors' edges, the courtyard, the opening's angle.
 *  - section A-A: across the tube (the section of the ring turned to stand on its own centre line), with its footings, slab and floors.
 *  - section B-B: lengthwise along the centre line through the end (the tube's crown strip running into the end dome's meridian, or the end wall), set to the right of A-A.
 */
import { clipZ } from './geometry.js';
import { msg } from './words.js';
import { profile } from './openings.js';

const TAU = 2 * Math.PI;
const m1 = (mm) => (mm / 1000).toFixed(2);
const len = (d, mm) => (d.units === 'imperial' ? (mm / 304.8).toFixed(2) + ' ft' : m1(mm) + ' m');
const sq = (d, mm2) => (d.units === 'imperial' ? (mm2 / (304.8 * 304.8)).toFixed(0) + ' ft²' : (mm2 / 1e6).toFixed(1) + ' m²');

export function partPlanEnts(result, words = {}) {
  const d = result.design, { layout, metrics: M } = result.built, P = layout.torus.part, out = [];
  const W = { floor: 'floor', headroom: 'headroom', door: 'Door', window: 'Window', upper: 'Floor', courtyard: 'Courtyard', opening: 'Opening', porch: msg('dome.w.porch'), porchwall: msg('dome.w.porchwall'), porchdeep: msg('dome.w.porchdeep'), ...words };
  const tor = layout.torus, A = P.A, R0 = P.R0, a = layout.a, tb = d.shell + d.thicken, tf = d.foam, T = tb;
  const text = (at, s, h = 150, ha = 'center') => out.push({ type: 'text', layer: 'DOME-TEXT', at, h, s: String(s), ha });
  const arc = (layer, r, a0, a1, c = [0, 0]) => { if (r > 0 && a1 > a0 + 1e-9) out.push({ type: 'arc', layer, c, r, a0, a1 }); };
  const line = (layer, p, q) => out.push({ type: 'line', layer, a: p, b: q });
  const ptAt = (th, r) => [r * Math.cos(th), r * Math.sin(th)];
  // an arc of radius r over the swept angles, broken where a DOOR (sill 0) of that face stands
  const face = (layer, r, which) => {
    const doors = layout.kept.filter((o) => o.face === which && o.sill === 0).sort((p, q) => p.a0 - q.a0);
    let pos = P.t0;
    for (const o of doors) { arc(layer, r, pos, o.a0); pos = o.a1; }
    arc(layer, r, pos, P.t1);
  };
  const rOut2 = tor.inner.rOut, rIn2 = tor.inner.rIn, ai = tor.inner.form;
  face('DOME-SKIN', a, 'outer'); if (tf > 0) face('DOME-SHELL', layout.rOut, 'outer'); face('DOME-SHELL', layout.rIn, 'outer');
  face('DOME-SKIN', ai, 'inner'); if (tf > 0) face('DOME-SHELL', rOut2, 'inner'); face('DOME-SHELL', rIn2, 'inner');
  for (const r of [...layout.footing, ...tor.inner.footing]) arc('DOME-BASE', r, P.t0, P.t1);
  arc('DOME-CLEAR', R0, P.t0, P.t1);   // the tube's centre line
  // the ends
  const f0 = layout.footing[0], f1 = layout.footing[1], g0 = tor.inner.footing[0], g1 = tor.inner.footing[1];
  const fr = P.endFrames;
  for (const e of fr) {
    if (P.ends === 'dome') {
      // 0.12 DOME.16: a porch's two arches are doors: the end's lines stop at them
      const gaps = (e.arches || []).slice().sort((p, q) => p.a0 - q.a0);
      const endArc = (layer, r) => { let pos = e.a0; for (const g of gaps) { arc(layer, r, pos, g.a0, e.at); pos = g.a1; } arc(layer, r, pos, e.a1, e.at); };
      endArc('DOME-SKIN', A); if (tf > 0) endArc('DOME-SHELL', A - tf); endArc('DOME-SHELL', A - tf - tb);
      for (const g of gaps) for (const ang of [g.a0, g.a1]) line('DOME-OPENING', [e.at[0] + (A - tf - tb) * Math.cos(ang), e.at[1] + (A - tf - tb) * Math.sin(ang)], [e.at[0] + A * Math.cos(ang), e.at[1] + A * Math.sin(ang)]);
      const lo = Math.max(0, f0 - R0), hi = f1 - R0;
      arc('DOME-BASE', lo, e.a0, e.a1, e.at); arc('DOME-BASE', hi, e.a0, e.a1, e.at);
      line('DOME-BASE', ptAt(e.theta, R0 + lo), ptAt(e.theta, R0 + hi)); line('DOME-BASE', ptAt(e.theta, R0 - lo), ptAt(e.theta, R0 - hi));
    }
    if (P.ends === 'wall') {
      const x0 = P.x0, ex = Math.cos(e.theta + (e.side === 'start' ? -Math.PI / 2 : Math.PI / 2)), ey = Math.sin(e.theta + (e.side === 'start' ? -Math.PI / 2 : Math.PI / 2)), nx = Math.cos(e.theta), ny = Math.sin(e.theta);
      const at = (u, L) => [e.at[0] + u * nx + L * ex, e.at[1] + u * ny + L * ey];
      out.push({ type: 'poly', layer: 'DOME-SHELL', pts: [at(-x0, 0), at(x0, 0), at(x0, -T), at(-x0, -T)], closed: true });
      out.push({ type: 'poly', layer: 'DOME-SKIN', pts: [at(-A, 0), at(A, 0), at(A, tf), at(-A, tf)], closed: true });
      const hiE = f0 - R0;
      out.push({ type: 'poly', layer: 'DOME-BASE', pts: [at(-hiE, 0), at(hiE, 0), at(hiE, -fw(d)), at(-hiE, -fw(d))], closed: true });
    }
    if (P.ends === 'open') line('DOME-CLEAR', ptAt(e.theta, R0 - A), ptAt(e.theta, R0 + A));
  }
  // 0.12 DOME.16: the porches: the framed wall as it stands across the tube, and the words
  for (const q of P.porches || []) {
    const { cx, cy, ex, ey, nx, ny } = q.frame, at = (u, L) => [cx + u * nx + L * ex, cy + u * ny + L * ey], w = q.wallThickness;
    out.push({ type: 'poly', layer: 'DOME-OPENING', pts: [at(-q.half, -w / 2), at(q.half, -w / 2), at(q.half, w / 2), at(-q.half, w / 2)], closed: true });
    const mid = q.theta + ((q.side === 'start' ? 1 : -1) * q.back) / 2 / R0;
    text(ptAt(mid, R0 + 90), W.porch + ' ' + q.n + ': ' + sq(d, q.floorArea), 120);
    text(ptAt(mid, R0 - 120), W.porchwall + ', ' + len(d, q.depth) + ' ' + W.porchdeep, 100);
    for (const g of q.arches) { const c = [q.at[0] + (A + 420) * Math.cos(g.az), q.at[1] + (A + 420) * Math.sin(g.az)]; text(c, (W.arch || 'Arch') + ' ' + len(d, q.archWidth) + ' x ' + len(d, q.archHeight), 100); }
  }
  // the ends' numbers, as the panel's boxes call them
  if (!P.full && fr.length === 2) fr.forEach((e, i) => { const sg = i ? 1 : -1, c = [e.at[0] + sg * (A + 900) * -Math.sin(e.theta), e.at[1] + sg * (A + 900) * Math.cos(e.theta)]; text(c, (W.end || 'End') + ' ' + (i + 1), 150); });
  // floors: each floor's edge, closed round the ends, and its stair hole
  const ups = (M.floors || []).filter((f) => f.used);
  ups.forEach((f, i) => {
    const e0 = f.radius, e1 = f.loRadius, x = (e0 - e1) / 2, t0 = P.t0 + P.floorCut0, t1 = P.t1 - P.floorCut1;
    arc('DOME-FLOOR', e0, t0, t1); arc('DOME-FLOOR', e1, t0, t1);
    [t0, t1].forEach((th, k) => { if (P.ends === 'dome' && P.caps[k]) arc('DOME-FLOOR', x, fr[k].a0, fr[k].a1, fr[k].at); else line('DOME-FLOOR', ptAt(th, e1), ptAt(th, e0)); });
    if (f.hole) {
      const az = (f.hole.az * Math.PI) / 180, c = Math.cos(az), sn = Math.sin(az), L = f.hole.length / 2, Wd = f.hole.width / 2;
      const at = (u, v) => [f.hole.offset * c + u * c - v * sn, f.hole.offset * sn + u * sn + v * c];
      out.push({ type: 'poly', layer: 'DOME-FLOOR', pts: [at(-L, Wd), at(L, Wd), at(L, -Wd), at(-L, -Wd)], closed: true });
    }
    const mid = (P.t0 + P.t1) / 2, rr = R0;
    text([rr * Math.cos(mid) * 0.9, rr * Math.sin(mid) * 0.9 - i * 330], W.upper + ' ' + f.n + ' ' + len(d, f.level) + ': ' + sq(d, f.area), 110);
  });
  // openings: radial sides across the wall, a label outside the face they are on
  for (const o of layout.kept) {
    const inner = o.face === 'inner', rA = inner ? rIn2 : layout.rIn, rB = inner ? ai : a;
    if (o.sides !== 'parallel') for (const ang of [o.a0, o.a1]) line('DOME-OPENING', ptAt(ang, rA), ptAt(ang, rB));
    const c = (o.a0 + o.a1) / 2, rt = inner ? ai - 350 : a + 350;
    text(ptAt(c, rt), (o.kind === 'door' ? W.door : W.window) + ' ' + o.n + ' ' + len(d, o.width) + ' x ' + len(d, o.height), 110);
  }
  // the opening of the ring: its angle, the courtyard, the words
  if (!P.full) {
    const az = (P.openAz * Math.PI) / 180;
    arc('DOME-DIMS', ai * 0.55, az - (P.open * Math.PI) / 360, az + (P.open * Math.PI) / 360);
    text(ptAt(az, ai * 0.55 + 260), W.opening + ' ' + P.open.toFixed(0) + '°', 150);
  }
  text([0, 0], W.courtyard + ' ' + sq(d, P.courtyardArea), 160);
  const k = Math.min(400, a / 8);
  line('DOME-TEXT', [-k, 0], [k, 0]); line('DOME-TEXT', [0, -k], [0, k]);
  text([0, a + 1000], d.name, 250);
  text([0, a + 620], 'Ø ' + len(d, d.diameter) + ' · ' + len(d, 2 * A) + ' tube', 180);
  text([0, -(a + 1000)], W.floor + ' ' + sq(d, M.floorArea), 140);
  out.push({ type: 'dim', layer: 'DOME-DIMS', p1: [-a, 0], p2: [a, 0], loc: [0, -(a + 700)], rot: 0 });
  return out;
}
const fw = (d) => d.footingWidth;

/** The section across the tube (A-A, at the middle of the sheet) and lengthwise through an end (B-B, to its right): x across / along, level up, set down by `drop`. */
export function partSectionEnts(result, drop = 0, words = {}) {
  const d = result.design, { layout, metrics: M } = result.built, P = layout.torus.part, out = [];
  const W = { section: 'Section', upper: 'Floor', clear: msg('dome.lib.clear'), porch: msg('dome.w.porch'), porchend: msg('dome.w.porchend'), ...words };
  const tor = layout.torus, hs = d.stem, A = P.A, R0 = P.R0, a = layout.a, tb = d.shell + d.thicken, tf = d.foam, tm = d.membrane, y = (z) => z - drop;
  const poly = (layer, pts, ox = 0) => out.push({ type: 'poly', layer, pts: pts.map(([x, z]) => [x + ox, y(z)]), closed: true });
  const sh = (pts) => pts.map(([r, z]) => [r - R0, z]);   // across the tube: r about the centre line
  const up = (pts) => pts.map(([r, z]) => [r, z + hs]);
  const band = (o, i) => up(clipZ([...o, ...i.slice().reverse()], 0, 'above'));
  const ai = tor.inner.form, [f0, f1] = layout.footing, [g0, g1] = tor.inner.footing;
  // ---- A-A
  poly('DOME-SHELL', sh(band(layout.concOut, layout.concIn)));
  if (tf > 0) poly('DOME-SKIN', sh(band(layout.form, layout.concOut)));
  if (hs > 0) {
    poly('DOME-SHELL', sh([[a - tf - tb, 0], [a - tf, 0], [a - tf, hs], [a - tf - tb, hs]])); poly('DOME-SHELL', sh([[ai + tf, 0], [ai + tf + tb, 0], [ai + tf + tb, hs], [ai + tf, hs]]));
    if (tf > 0) { poly('DOME-SKIN', sh([[a - tf, 0], [a, 0], [a, hs], [a - tf, hs]])); poly('DOME-SKIN', sh([[ai, 0], [ai + tf, 0], [ai + tf, hs], [ai, hs]])); }
  }
  poly('DOME-BASE', sh([[f0, -d.footingDepth], [f1, -d.footingDepth], [f1, 0], [f0, 0]])); poly('DOME-BASE', sh([[g0, -d.footingDepth], [g1, -d.footingDepth], [g1, 0], [g0, 0]]));
  if (d.slab > 0 && f0 > g1) poly('DOME-BASE', sh([[g1, -d.slab], [f0, -d.slab], [f0, 0], [g1, 0]]));
  for (const f of (M.floors || []).filter((x) => x.used)) {
    poly('DOME-FLOOR', sh([[f.loRadius, f.level - f.thickness], [f.radius, f.level - f.thickness], [f.radius, f.level], [f.loRadius, f.level]]));
    out.push({ type: 'text', layer: 'DOME-TEXT', at: [0, y(f.level + 140)], h: 120, s: W.upper + ' ' + f.n, ha: 'center' });
  }
  const top = hs + d.height, xl = a - R0;
  out.push({ type: 'line', layer: 'DOME-BASE', a: [-(xl + 1500), y(0)], b: [xl + 1500, y(0)] });
  out.push({ type: 'dim', layer: 'DOME-DIMS', p1: [-xl, y(0)], p2: [xl, y(0)], loc: [0, y(-d.footingDepth - 700)], rot: 0 });
  out.push({ type: 'dim', layer: 'DOME-DIMS', p1: [xl, y(0)], p2: [xl, y(top)], loc: [xl + 900, y(top / 2)], rot: 90 });
  out.push({ type: 'text', layer: 'DOME-TEXT', at: [0, y(top + 500)], h: 200, s: W.section + ' A-A', ha: 'center' });
  out.push({ type: 'text', layer: 'DOME-TEXT', at: [0, y(Math.max(600, (top - tf - d.shell) / 2))], h: 140, s: len(d, M.clearHeight), ha: 'center', short: W.clear, tip: msg('dome.lib.clear.tip', { len: len(d, M.clearHeight) }) });
  // ---- B-B through the end at the start of the tube (lengthwise: x along the tube, the end at +x)
  if (P.ends === 'open') return out;
  const ox = 2 * xl + 2600 + A + 2600, Lt = Math.max(1200, 1.2 * A);
  const half = (c) => c.slice(0, (c.length - 1) / 2 + 1);
  const layerPoly = (outer, inner) => {   // outer spring -> crown, the strip along the tube, back down the inner curve
    const o = half(outer).map(([r, z]) => [Math.abs(r - R0) < 1e-6 ? 0 : r - R0, z + hs]), i = half(inner).map(([r, z]) => [Math.abs(r - R0) < 1e-6 ? 0 : r - R0, z + hs]);
    return [...(hs > 0 ? [[o[0][0], 0]] : []), ...o, [-Lt, o[o.length - 1][1]], [-Lt, i[i.length - 1][1]], ...i.slice().reverse(), ...(hs > 0 ? [[i[0][0], 0]] : [])];
  };
  if (P.ends === 'dome') {
    poly('DOME-SHELL', layerPoly(layout.concOut, layout.concIn), ox);
    if (tf > 0) poly('DOME-SKIN', layerPoly(layout.form, layout.concOut), ox);
  } else {
    const hi = half(layout.concIn), crownIn = hi[hi.length - 1][1] + hs, T = tb, ho = half(layout.concOut), crownOut = ho[ho.length - 1][1] + hs, hf = half(layout.form), crownForm = hf[hf.length - 1][1] + hs;
    poly('DOME-SHELL', [[-Lt, crownIn], [-Lt, crownOut], [0, crownOut], [0, 0], [-T, 0], [-T, crownIn]], ox);
    if (tf > 0) poly('DOME-SKIN', [[-Lt, crownOut], [-Lt, crownForm], [tf, crownForm], [tf, 0], [0, 0], [0, crownOut]], ox);
  }
  // 0.12 DOME.16: B-B goes through a porch end when there is one: the framed wall stands back from the tip (the section runs between the two arches, through the pier left there)
  const porch = (P.porches || [])[0];
  if (porch) {
    const x1 = -porch.back, x0w = x1 - porch.wallThickness, hi = half(layout.concIn), crownIn = hi[hi.length - 1][1] + hs;
    poly('DOME-OPENING', [[x0w, 0], [x1, 0], [x1, crownIn], [x0w, crownIn]], ox);
    out.push({ type: 'text', layer: 'DOME-TEXT', at: [ox + (x1 + A - tf - tb) / 2, y(500)], h: 120, s: W.porch + ' ' + porch.n, ha: 'center' });
    out.push({ type: 'dim', layer: 'DOME-DIMS', p1: [ox + x1, y(0)], p2: [ox + A, y(0)], loc: [ox + (x1 + A) / 2, y(-d.footingDepth - 700)], rot: 0 });
  }
  const slabTo = P.ends === 'dome' ? layout.footing[0] - R0 : 0;
  if (d.slab > 0) poly('DOME-BASE', [[-Lt, -d.slab], [slabTo, -d.slab], [slabTo, 0], [-Lt, 0]], ox);
  out.push({ type: 'line', layer: 'DOME-BASE', a: [ox - Lt - 600, y(0)], b: [ox + A + 800, y(0)] });
  const ofWidth = Lt + A;
  out.push({ type: 'text', layer: 'DOME-TEXT', at: [ox - Lt / 2, y(top + 500)], h: 200, s: W.section + ' B-B' + (porch ? ' (' + (W.end || 'End') + ' ' + porch.n + ')' : ''), ha: 'center' });
  if (porch) out.push(...porchElevation(result, porch, ox + A + 800 + A + 1600 + 0 * ofWidth, drop, W));
  return out;
}

/**
 * 0.12 DOME.16: a porch end seen from outside, along the tube: the outline of the end and its two arches as they project (each side of an arch is radial to the end's own
 * upright axis, so the arches lean away with the curve).
 */
function porchElevation(result, porch, ox, drop, W) {
  const d = result.design, { layout } = result.built, P = layout.torus.part, out = [], A = P.A, R0 = P.R0, hs = d.stem, y = (z) => z - drop;
  const form = layout.form.slice(0, (layout.form.length - 1) / 2 + 1).map(([r, z]) => [Math.abs(r - R0) < 1e-6 ? 0 : r - R0, z + hs]).filter((p) => p[1] >= -1e-6);
  const side = [...(hs > 0 ? [[A, 0]] : []), ...form];
  out.push({ type: 'poly', layer: 'DOME-SKIN', pts: [...side.map(([r, z]) => [ox + r, y(z)]), ...side.slice().reverse().map(([r, z]) => [ox - r, y(z)])], closed: true });
  const rAt = (z) => { if (z <= hs) return A; for (let i = 1; i < form.length; i++) if (form[i][1] >= z) { const [r0, z0] = form[i - 1], [r1, z1] = form[i]; return r0 + ((z - z0) / (z1 - z0 || 1)) * (r1 - r0); } return 0; };
  const pr = profile({ width: porch.archWidth, sill: 0, head: porch.archHeight, headKind: porch.archHead, rise: porch.archRise });
  const frame = P.endFrames[porch.n - 1], mid = (frame.a0 + frame.a1) / 2;
  for (const arch of porch.arches) {
    const rel = arch.az - mid, pt = (t, z) => [ox + rAt(z) * Math.sin(rel + Math.asin(Math.max(-1, Math.min(1, t / A)))), y(z)], pts = [];
    for (let i = 0; i <= 12; i++) pts.push(pt(-pr.hw, (pr.zs * i) / 12));
    for (const [t, z] of pr.headPath(32)) pts.push(pt(t, z));
    for (let i = 0; i <= 12; i++) pts.push(pt(pr.hw, pr.zs * (1 - i / 12)));
    out.push({ type: 'poly', layer: 'DOME-OPENING', pts, closed: false });
  }
  const xl = form.reduce((m, p) => Math.max(m, p[0]), hs > 0 ? A : 0), top = hs + d.height;
  out.push({ type: 'line', layer: 'DOME-BASE', a: [ox - xl - 500, y(0)], b: [ox + xl + 500, y(0)] });
  out.push({ type: 'text', layer: 'DOME-TEXT', at: [ox, y(top + 500)], h: 200, s: W.porchend + ' ' + porch.n, ha: 'center' });
  return out;
}
