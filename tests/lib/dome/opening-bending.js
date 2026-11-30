/* SPDX-License-Identifier: Apache-2.0 */
/**
 * opening-bending.js — first estimates of what an opening does to the shell round it (0.12 DOME.7, lane openings). Host-free; kN, m, mm, MPa.
 *
 * membrane.js reports the membrane forces an opening INTERRUPTS. Membrane theory says nothing about the bending that appears round a hole. This file adds what a
 * textbook supports and no more, for ROUND domes on the membrane solution (an oval, a long plan, joined domes and a torus have no such solution here: absent, with a remark):
 *
 * 1. STRESS CONCENTRATION AT THE HOLE (Kirsch's solution of a circular hole in a large plate under two principal stresses S1 and S2, Timoshenko and Goodier, Theory of
 *    Elasticity, 3rd ed., section 64): the stress along the hole's edge at the angle θ from the axis of S1 is σθ = (S1 + S2) − 2 (S1 − S2) cos 2θ. Its two extremes are
 *    3 S2 − S1 (at θ = 0, the edge in line with S1) and 3 S1 − S2 (at θ = 90°). With S = N / t (N the membrane force per metre, t the thickness): edge stress
 *    (3 N2 − N1) / t and (3 N1 − N2) / t. N1 is the meridional force N_φ, N2 the hoop force N_θ at the opening's centre height, under the same heavier symmetric
 *    case membrane.js uses for its opening forces. The hole is the EQUIVALENT CIRCLE (the circle of the same area as the opening's outline: radius sqrt(A / π)); an
 *    opening is not a circle (a door is a rectangle with a round head: its corners concentrate more) and the shell is not a flat plate: the figures are the textbook
 *    starting point, valid for a hole small against the dome's radius.
 * 2. THE FRAME FORCE a thickened edge band must carry if it replaces the removed strip: the meridional force the opening interrupts (N_φ at its head × its width)
 *    goes round it, half down each side: N_φ w / 2 in each jamb (statics). With a steel stress typed, the area of steel is that force over the stress.
 * 3. THE LINTEL (flat heads only): the head band spans the width under the vertical load the interrupted meridional force carries to it, a line load q = |N_φ| sin φ
 *    (kN/m of span) on a straight beam fixed at both ends: M_end = q w² / 12 and M_mid = q w² / 24 (statics of a fixed-fixed beam under a uniform load: Roark's
 *    Formulas for Stress and Strain, table 8.1 case 1e; Timoshenko, Strength of Materials). It ignores the head band's curve on plan (torsion) and any arch action: an
 *    arched head carries the load by arch thrust and has no lintel figure; a curved fixed-ended beam is not given because no formula was available to test it.
 * Every figure is a FIRST ESTIMATE OF A LOCAL EFFECT, not a shell solution with the hole in it, and a licensed engineer must design and check it.
 */
import { midline, G } from './membrane.js';
import { thicknessAt } from './geometry.js';
import { profile } from './openings.js';

void G;
/** Kirsch's two edge stresses (MPa) for membrane forces N1 and N2 (kN/m) in a plate t mm thick: { a: 3 N1 − N2 over t (θ = 90° from N1's axis), b: 3 N2 − N1 over t (θ = 0) }. */
export const kirsch = (N1, N2, t) => ({ a: (3 * N1 - N2) / t, b: (3 * N2 - N1) / t });
/** Edge stress at the angle θ (radians from N1's axis): (S1 + S2) − 2 (S1 − S2) cos 2θ with S = N / t. */
export const kirschAt = (N1, N2, t, th) => (N1 + N2) / t - (2 * (N1 - N2) / t) * Math.cos(2 * th);
/** Fixed-fixed beam under a uniform load q (kN/m) on the span w (m): end moment q w² / 12, mid-span moment q w² / 24 (kN·m). */
export const fixedBeam = (q, w) => ({ end: (q * w * w) / 12, mid: (q * w * w) / 24 });

/**
 * → [{ n, kind, headKind, centreZ (mm), n1, n2 (kN/m), t (mm), radius (equivalent circle, mm), ratio (2 radius / the parallel's diameter), edge: { a, b, factor } (MPa),
 * frame: { force (kN each side), steel (mm²) | null }, lintel: { q (kN/m), span (m), end, mid (kN·m, per m of the band's... a beam of that load) } | null, remarks: [codes] }]
 * d = the resolved design, m = its meridian, kept = the placed openings, fo = membrane.js forces() result (its `openings` rows), ring = floors hung on the shell.
 */
export function openingBending(d, m, kept, fo, ring = [], steps = 2000) {
  const { pts, domeEnd } = midline(d, m, steps), last = pts.length - 1;
  const len = (i) => Math.hypot(pts[i].r - pts[i - 1].r, pts[i].z - pts[i - 1].z);
  const Wr = ring.length ? pts.map((k) => ring.reduce((t, f) => (f.z > k.z + 1e-9 ? t + f.weight + f.load : t), 0)) : null;
  const RMAX = m.tall ? Math.max(...pts.filter((k) => k.part === 'dome').map((k) => k.rf)) : 0;
  const snowR = (k) => (k.cos < -1e-9 ? RMAX : k.rf), snowAt = (i) => (pts[i].part === 'dome' ? snowR(pts[i]) : snowR(pts[domeEnd]));
  const Wd = [0];
  for (let i = 1; i <= last; i++) Wd.push(Wd[i - 1] + Math.PI * (pts[i - 1].q * pts[i - 1].r + pts[i].q * pts[i].r) * len(i));
  const gd = d.snow > 0 ? d.gammaDead : d.gammaDeadAlone, ps = d.snow > 0 ? d.snow * d.gammaSnow : 0;
  // the same symmetric membrane forces as membrane.js (its sym()): N_φ = −W / (2π r sin φ), N_φ / r1 + N_θ / r2 = −Z
  const sym = (i) => {
    const k = pts[i], W = gd * Wd[i] + (Wr ? gd * Wr[i] : 0) + ps * Math.PI * snowAt(i) ** 2;
    if (k.part === 'stem') return { nPhi: -W / (2 * Math.PI * k.r), nTheta: 0 };
    const Z = gd * k.q * k.cos + (k.cos > 0 ? ps * k.cos * k.cos : 0);
    if (k.r < 1e-9 || k.sin < 1e-9) { const n = -(gd * k.q + ps) * k.r2 / 2; return { nPhi: n, nTheta: n }; }
    const nPhi = -W / (2 * Math.PI * k.r * k.sin);
    return { nPhi, nTheta: -k.r2 * (Z + nPhi / k.r1) };
  };
  /** Forces, thickness, sin φ and the parallel's radius at the height z (m above the floor), interpolated along the midline (z falls from the crown to the floor). */
  const at = (zm) => {
    let i = 1; while (i < last && pts[i].z > zm) i++;
    const a = pts[i - 1], b = pts[i], fa = sym(i - 1), fb = sym(i), w = b.z === a.z ? 0 : clamp01((a.z - zm) / (a.z - b.z));
    return { nPhi: fa.nPhi + w * (fb.nPhi - fa.nPhi), nTheta: fa.nTheta + w * (fb.nTheta - fa.nTheta), sin: a.sin + w * (b.sin - a.sin), r: a.r + w * (b.r - a.r), t: a.t + w * (b.t - a.t) };
  };
  const fs = d.steelStress > 0 ? d.steelStress : null;
  return kept.map((o) => {
    const pr = profile(o), zc = (Math.max(0, o.sill) + o.head) / 2, remarks = [];
    const c = at(zc / 1000), h = at(o.head / 1000), row = fo && fo.openings ? fo.openings.find((x) => x.n === o.n) : null;
    const A = pr.area(), radius = Math.sqrt(A / Math.PI), t = c.t || thicknessAt(d, zc);
    const edge = kirsch(c.nPhi, c.nTheta, t);
    const sig = [edge.a, edge.b], worst = sig.reduce((p, q) => (Math.abs(q) > Math.abs(p) ? q : p));
    const far = Math.max(Math.abs(c.nPhi), Math.abs(c.nTheta)) / t;
    const ratio = c.r > 0 ? (2 * radius) / 1000 / (2 * c.r) : 1;
    if (ratio > 0.25) remarks.push('large');
    if (o.sill <= 0) remarks.push('floor');   // a door's edge is open to the floor: the hole is not whole there
    const along = row ? row.along : h.nPhi * (o.width / 1000);
    const frame = { force: Math.abs(along) / 2, steel: fs ? (Math.abs(along) / 2 * 1000) / fs : null };
    let lintel = null;
    if (!pr.arched) { const q = Math.abs(h.nPhi) * h.sin, span = o.width / 1000, M = fixedBeam(q, span); lintel = { q, span, end: M.end, mid: M.mid }; }
    else remarks.push('arch');
    return { n: o.n, kind: o.kind, headKind: pr.arched ? o.headKind : 'flat', centreZ: zc, n1: c.nPhi, n2: c.nTheta, t, radius, ratio, edge: { a: edge.a, b: edge.b, worst, factor: far > 1e-12 ? Math.abs(worst) / far : 0 }, frame, lintel, remarks };
  });
}
const clamp01 = (x) => Math.min(1, Math.max(0, x));

/**
 * The result table under the opening-forces table (panel.js): openingBendingBlocks({ r (a design() result), t, el, table, U, fx, shown, system }) → [nodes]. Host-free and
 * DOM-free like forcespanel.js; every string is a text key `dome.ob.*`. With no figures (an oval, a long plan, joined domes, a torus) it says so in one remark.
 */
export function openingBendingBlocks({ r, t, el, table, U, fx, shown, system }) {
  const ob = r.openingBending, out = [];
  if (!r.built.layout.kept || !r.built.layout.kept.length) return out;
  if (!ob) return [el('p', { className: 'dome-note', 'data-dome-ob-absent': '' }, t('dome.ob.absent'))];
  const u = (x) => shown(1, x, system).unit;
  out.push(el('h4', {}, t('dome.ob.title')));
  out.push(el('p', { className: 'dome-note dome-warn', 'data-dome-ob-notice': '' }, t('dome.ob.notice')));
  out.push(table([{ head: true, cells: [t('dome.o.kind'), t('dome.ob.n1', { u: u('kN/m') }), t('dome.ob.n2', { u: u('kN/m') }), t('dome.ob.edge', { u: u('MPa') }), t('dome.ob.frame', { u: u('kN') }), t('dome.ob.lintel', { u: u('kN·m') })] },
    ...ob.map((o) => ({ cells: [t('dome.opt.kind.' + o.kind) + ' ' + o.n, fx(shown(o.n1, 'kN/m', system).value, 2), fx(shown(o.n2, 'kN/m', system).value, 2),
      fx(shown(o.edge.a, 'MPa', system).value, system === 'imperial' ? 0 : 3) + ' / ' + fx(shown(o.edge.b, 'MPa', system).value, system === 'imperial' ? 0 : 3) + ' (x ' + fx(o.edge.factor, 1) + ')',
      fx(shown(o.frame.force, 'kN', system).value, 2) + (o.frame.steel !== null ? ' · ' + U(o.frame.steel, 'mm2', system === 'imperial' ? 2 : 0) : ''),
      o.lintel ? fx(shown(o.lintel.end, 'kN·m', system).value, 2) + ' / ' + fx(shown(o.lintel.mid, 'kN·m', system).value, 2) : t('dome.ob.noarch')] }))], 'dome-num'));
  out.push(el('p', { className: 'dome-note' }, t('dome.ob.how')));
  for (const code of new Set(ob.flatMap((o) => o.remarks))) out.push(el('p', { className: 'dome-note', 'data-dome-ob-remark': code }, t('dome.ob.remark.' + code)));
  return out;
}

/** The same as lines for the CSV report: report.js hands in its own `line` and `V`. */
export function openingBendingLines(result, t, line, V, system) {
  const ob = result.openingBending, out = [];
  if (!ob) return out;
  out.push('', line(t('dome.ob.title')), line(t('dome.ob.notice')));
  const u = (x) => V(1, x, 1)[1];
  out.push(line(t('dome.o.kind'), t('dome.ob.n1', { u: u('kN/m') }), t('dome.ob.n2', { u: u('kN/m') }), t('dome.ob.edge', { u: u('MPa') }), t('dome.ob.frame', { u: u('kN') }), t('dome.ob.lintel', { u: u('kN·m') })));
  for (const o of ob) out.push(line(t('dome.opt.kind.' + o.kind) + ' ' + o.n, V(o.n1, 'kN/m', 2)[0], V(o.n2, 'kN/m', 2)[0], V(o.edge.a, 'MPa', 3)[0] + ' / ' + V(o.edge.b, 'MPa', 3)[0], V(o.frame.force, 'kN', 2)[0], o.lintel ? V(o.lintel.end, 'kN·m', 2)[0] + ' / ' + V(o.lintel.mid, 'kN·m', 2)[0] : t('dome.ob.noarch')));
  out.push(line(t('dome.ob.how')));
  return out;
}
