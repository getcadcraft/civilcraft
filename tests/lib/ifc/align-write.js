/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: cc-ifc is a standalone library; its problem texts are English (an app translates what it shows). */
/**
 * align-write.js — IFC 4.3 alignments, written: IfcAlignment with IfcAlignmentHorizontal / Vertical / Cant segments and their IfcCurveSegment
 * geometry (FootPrint composite curve, Axis gradient curve, IfcSegmentedReferenceCurve for cant), the station and superelevation IfcReferents
 * and the CadCraft_Alignment property set; for IFC4 / IFC2x3 a stand-in element with polylines. DOM-free; imports only cc-ifc files.
 * Moved out of CivilCraft's ifc-civil-align.js (2026-11), unchanged: CivilCraft's output is byte-identical.
 *
 * The alignment data model is the neutral one described in align-read.js (name, start station, pis, pvis, h / v layout, cant, design speed, ...).
 *
 *   writeIfcAlignments(ctx) → { put, MPS, designProps, alOut }   the writer's body as writeCivilIfc() calls it: ctx carries what its closure shares
 *     (w: a writer.js W, units, X4 (4.3?), lx / ly / lz (local coordinates), um (metres per file unit), counts, root(cls, tag, attrs), O2, X2D, ax2d0,
 *     cAxis, cFoot, pset, place, shape, element, site, projectKids, contain, model { alignments }). It is the ONE code path for alignments.
 *   addAlignmentsToIfc43(file, alignments, { units, now, origin, seed }) → { ids, problems }
 *     the app-neutral entry: appends the alignments to an EXISTING IFC4X3 IfcFile (cc-ifc model.js) through file.add(), aggregated to its IfcProject,
 *     by running writeIfcAlignments on a writer that puts every line into the file. `alignments` = the neutral model (align-read.js; only name,
 *     start and h are needed; al / prof / poly / end / length are derived from h and v when missing, which is within a millimetre for line / arc /
 *     clothoid layouts). `units` 'm' | 'ft' = the units of the model's numbers (converted to the file's length unit), `origin` {x, y, z} is subtracted
 *     from the coordinates (the file's local origin; default none; no map conversion is applied), `now` is accepted for symmetry (4.3 needs no
 *     owner history), `seed` makes the GlobalIds (default: from the project's GlobalId and the alignments already there).
 *     ids: the step ids of the IfcAlignments, in order. problems: [{ code, severity, text }] (nothing is added for a file it cannot extend).
 *   parabolaLength(B, C, Lh) the length of y = A + Bx + Cx² over 0 … Lh
 *   Limits: an alignment without h is skipped (problem); the file needs a Model geometric context and IFC4X3 as its schema; cant needs the neutral
 *   `cant` object (rail.js cantPlan shape) and is written like CivilCraft writes it; the existing elements of the file are not touched.
 */

import { stepList as L, stepString as S, parseParams } from './step.js';
import { GeoCtx } from './geo-ctx.js';
import { W, R, E, fin, guid, PROP_T, makePset } from './writer.js';
import { modelFromLayout, segPoint, elevationOn } from './align-read.js';

/** Length of y = A + Bx + Cx² over 0 … L (closed form; a straight line when C = 0). */
export function parabolaLength(B, C, Lh) {
  if (Math.abs(C) < 1e-15) return Lh * Math.hypot(1, B);
  const F = (x) => { const d = B + 2 * C * x, r = Math.hypot(1, d); return (d * r + Math.asinh(d)) / (4 * C); };
  return F(Lh) - F(0);
}

export function writeIfcAlignments(ctx) {
  const { w, X4, lx, ly, lz, um, counts, root, O2, X2D, ax2d0, cAxis, cFoot, pset, place, shape, element, site, projectKids, contain, model } = ctx;

  const put = (container, el) => { if (!contain.has(container)) contain.set(container, []); contain.get(container).push(el); };

  // 0.7.1 71.24: an alignment's design speed (with its unit, and in m/s for IFC's IfcLinearVelocityMeasure) and class
  const MPS = { 'km/h': 1 / 3.6, mph: 0.44704 };
  const designProps = (d) => (d ? [['DesignSpeed', fin(d.speed) ? d.speed + ' ' + d.unit : null, 'label'], ['DesignSpeedValue', fin(d.speed) ? d.speed : null, 'real'], ['DesignSpeedUnit', fin(d.speed) ? d.unit : null, 'label'], ['DesignClass', d.cls || null, 'label']] : []);

  /**
   * 0.7.1 71.26 / B: IfcAlignmentCant — rail.js cantPlan's segments (each rail's height over the profile, left / right looking up-station;
   * RailHeadDistance = rail.js baseOf, the rail-centre distance) with the zero-length end, Pset_AlignmentCantSegmentCommon on a curve's constant
   * cant (equilibrium and deficiency), and its geometry: an IfcSegmentedReferenceCurve over the gradient curve, the segments mapped as
   * IfcOpenShell (the reference implementation) maps them — the curve's ordinate is the mean height of the two rails, its parent curve the
   * cant's own shape (IfcLine, IfcClothoid for the linear ramp, the Bloss / Helmert / cosine / sine spirals), the placement's Axis leaning by the
   * rails' difference over the rail head distance.
   */
  function cantLayout(a, tag, grad, layouts) {
    const C = a.cant, mmU = (v) => v / 1000 / um, base = mmU(C.base), segs = [], curve = [];
    const axis = (half) => { const dy = 2 * half, dz = Math.sqrt(Math.max(0, base * base - dy * dy)); return w.dir([0, dy / base, dz / base]); };
    const lineP = () => w.one('IfcLine', { Pnt: O2, Dir: w.one('IfcVector', { Orientation: X2D, Magnitude: '1.' }) });
    const P2 = (x, y) => w.ent('IfcAxis2Placement2D', { Location: w.pt([x, y]), RefDirection: X2D });
    const smooth = (q) => q && q.type !== 'LINEARTRANSITION';   // zero slope at both ends (constant, Bloss, Helmert, cosine, sine)
    C.segments.forEach((q, i) => {
      const nx = C.segments[i + 1], d0 = q.start - a.start, Lh = q.length;
      const sl = mmU(q.startLeft), sr = mmU(q.startRight), el = mmU(q.endLeft), er = mmU(q.endRight);
      const Ds = (sl + sr) / 2, De = (el + er) / 2, f = De - Ds, half = (sr - sl) / 2;
      const T = (a2, n, p) => (a2 ? R(Lh ** p * Math.abs(a2) ** (-1 / n) * Math.sign(a2), 9) : null);
      // (codes as IfcOpenShell works them out on the 3D curve: smooth cant ends meet with the same curvature)
      const trans = !nx ? (smooth(q) ? '.CONTSAMEGRADIENTSAMECURVATURE.' : '.CONTSAMEGRADIENT.') : smooth(q) && smooth(nx) ? '.CONTSAMEGRADIENTSAMECURVATURE.' : '.CONTINUOUS.';
      const seg = (start, len, parent, at, dir = 0) => curve.push(w.ent('IfcCurveSegment', { Transition: trans, Placement: w.ent('IfcAxis2Placement3D', { Location: w.pt(at), Axis: axis(half), RefDirection: w.dir([Math.cos(dir), Math.sin(dir), 0]) }),
        SegmentStart: 'IFCLENGTHMEASURE(' + R(start) + ')', SegmentLength: 'IFCLENGTHMEASURE(' + R(len) + ')', ParentCurve: parent }));
      if (q.type === 'CONSTANTCANT' || !f) seg(0, Lh, lineP(), [d0, Ds, 0]);
      else if (q.type === 'LINEARTRANSITION') { const A1 = Lh ** 1.5 * Math.abs(f) ** -0.5 * Math.sign(f); seg(0, Lh, w.ent('IfcClothoid', { Position: P2(0, 0), ClothoidConstant: R(A1, 9) }), [d0, Ds, 0], Math.atan((A1 * Lh * Lh) / Math.abs(A1 ** 3))); }
      else if (q.type === 'BLOSSCURVE') seg(0, Lh, w.ent('IfcThirdOrderPolynomialSpiral', { Position: P2(0, 0), CubicTerm: T(-2 * f, 4, 5 / 4), QuadraticTerm: T(3 * f, 3, 4 / 3), ConstantTerm: T(Ds, 1, 2) }), [d0, Ds, 0]);
      else if (q.type === 'COSINECURVE') seg(0, Lh, w.ent('IfcCosineSpiral', { Position: P2(0, 0), CosineTerm: T(-0.5 * f, 1, 2), ConstantTerm: T(Ds + 0.5 * f, 1, 2) }), [d0, Ds, 0]);
      else if (q.type === 'SINECURVE') seg(0, Lh, w.ent('IfcSineSpiral', { Position: P2(0, 0), SineTerm: T(-f / (2 * Math.PI), 1, 2), LinearTerm: T(f, 2, 1.5), ConstantTerm: T(Ds, 1, 2) }), [d0, Ds, 0]);
      else if (q.type === 'HELMERTCURVE') {
        // IfcOpenShell's Helmert cant works on the SUM of the rails' heights (its halves start at sum / 2)
        const Ss = sl + sr, Se = el + er, F2 = Se - Ss, A2a = T(4 * F2, 3, 4 / 3);
        seg(0, Lh / 2, w.ent('IfcSecondOrderPolynomialSpiral', { Position: P2(0, 0), QuadraticTerm: A2a, ConstantTerm: T(2 * Ss, 1, 2) }), [d0, Ss / 2, 0]);
        const slope = (Lh / 2) ** 2 * ((2 * (Lh / 2)) / (+A2a) ** 3);
        seg(Lh / 2, Lh / 2, w.ent('IfcSecondOrderPolynomialSpiral', { Position: P2(0, 0), QuadraticTerm: T(-4 * F2, 3, 4 / 3), LinearTerm: T(8 * F2, 2, 1.5), ConstantTerm: T(-2 * F2 + 2 * Ss, 1, 2) }), [d0 + Lh / 2, Ss / 2 + F2 / 4, 0], Math.atan(slope));
      } else seg(0, Lh, lineP(), [d0, Ds, 0]);
      const dp = w.ent('IfcAlignmentCantSegment', { StartDistAlong: R(d0), HorizontalLength: R(Lh), StartCantLeft: R(sl), EndCantLeft: R(el), StartCantRight: R(sr), EndCantRight: R(er), PredefinedType: E(q.type) });
      const sgEl = root('IfcAlignmentSegment', tag + '|c|' + i, { DesignParameters: dp });
      segs.push(sgEl);
      counts.segments++;
      const mid = q.start + Lh / 2, cv = q.type === 'CONSTANTCANT' && (q.startCant || 0) !== 0 ? C.curves.find((k) => k.sc <= mid && mid <= k.cs) : null;
      if (cv) pset([sgEl], 'Pset_AlignmentCantSegmentCommon', [['CantEquilibrium', fin(cv.eq) ? mmU(cv.eq) : null, 'len'], ['CantDeficiency', fin(cv.deficiency) ? mmU(cv.deficiency) : null, 'len']], tag + '|c|' + i);
    });
    const last = C.segments[C.segments.length - 1], dE = last.start + last.length - a.start, l2 = mmU(last.endLeft), r2 = mmU(last.endRight);
    segs.push(root('IfcAlignmentSegment', tag + '|c|end', { DesignParameters: w.ent('IfcAlignmentCantSegment', { StartDistAlong: R(dE), HorizontalLength: '0.', StartCantLeft: R(l2), EndCantLeft: R(l2), StartCantRight: R(r2), EndCantRight: R(r2), PredefinedType: '.CONSTANTCANT.' }) }));
    curve.push(w.ent('IfcCurveSegment', { Transition: '.DISCONTINUOUS.', Placement: w.ent('IfcAxis2Placement3D', { Location: w.pt([dE, (l2 + r2) / 2, 0]), Axis: axis((r2 - l2) / 2), RefDirection: w.dir([1, 0, 0]) }), SegmentStart: 'IFCLENGTHMEASURE(0.)', SegmentLength: 'IFCLENGTHMEASURE(0.)', ParentCurve: lineP() }));
    const cantEl = root('IfcAlignmentCant', tag + '|cant', { RailHeadDistance: R(base) });
    root('IfcRelNests', tag + '|nest-c', { RelatingObject: cantEl, RelatedObjects: L(segs) });
    layouts.push(cantEl);
    return w.ent('IfcSegmentedReferenceCurve', { Segments: L(curve), SelfIntersect: '.F.', BaseCurve: grad });
  }

  // ---- alignments
  const alOut = new Map();   // alignment id → { el (IfcAlignment / its stand-in), curve (basis curve, 4.3) }
  const unitName = [['metre', 1], ['foot', 0.3048], ['US survey foot', M_PER.ft]].find(([, m]) => Math.abs(um - m) < 1e-9)?.[0];   // the file's own unit; in any other, the property is left out
  for (const a of model.alignments) {
    const tag = 'al|' + a.id;
    counts.alignments++;
    // i18n-ignore: IFC file data (pset values)
    const props = [['StartStation', a.start, 'len'], ['EndStation', a.end, 'len'], ['Length', a.length, 'len'], ['ProjectUnits', unitName, 'label'],
      ['PIs', a.pis.map((p) => [...[p.x, p.y, p.r || 0, p.ls1 || p.ls || 0, p.ls2 || p.ls || 0].map((v) => +(+v).toFixed(6)), ...(p.tr || p.cant ? [p.tr || '', +(+(p.cant || 0)).toFixed(3)] : [])].join(',')).join(';'), 'text'],   // + transition kind and cant (mm): 71.26 / B
      ['PVIs', a.pvis.map((p) => [p.sta, p.z, p.L || 0].map((v) => +(+v).toFixed(6)).join(',')).join(';'), 'text'],
      ['CurveCount', a.h.filter((s) => s.type !== 'LINE').length, 'int'], ...designProps(a.design), ['RailSettings', a.rail ? JSON.stringify(a.rail) : null, 'text']];
    if (!X4) {
      // IFC4 / IFC2x3: an element with the 3D centreline as a polyline (and the PI / PVI tables in its pset)
      const p3 = a.poly.filter((q) => fin(q.z)), reps = [];
      if (p3.length >= 2) reps.push([cAxis, 'Axis', 'Curve3D', [w.ent('IfcPolyline', { Points: L(p3.map((q) => w.pt([lx(q.x), ly(q.y), lz(q.z)]))) })]]);
      reps.push([cFoot, 'FootPrint', 'Curve2D', [w.ent('IfcPolyline', { Points: L(a.poly.map((q) => w.pt([lx(q.x), ly(q.y)]))) })]]);
      if (p3.length < 2) reps.push([cAxis, 'Axis', 'Curve2D', [w.ent('IfcPolyline', { Points: L(a.poly.map((q) => w.pt([lx(q.x), ly(q.y)]))) })]]);
      const el = element({ cls: 'IfcAlignment', name: a.name, label: 'Alignment', tag, rep: shape(reps) });   // i18n-ignore: IFC file data
      put(site, el);
      if (a.superEvents.length) props.push(['Superelevation', a.superEvents.map((e) => [e.sta, -e.L, -e.R].map((v) => +v.toFixed(6)).join(',')).join(';'), 'text']);
      pset([el], 'CadCraft_Alignment', props, tag);
      alOut.set(a.id, { el });
      continue;
    }
    // ---- IFC 4.3: the layouts (business logic) and their geometry
    // horizontal
    const hSegs = [], curveSegs = [], H = a.h;
    const curv = (r) => (r ? 1 / r : 0);
    const endOf = () => { const q = a.poly[a.poly.length - 1]; const e = a.al.pointAt(a.end); return { x: q.x, y: q.y, dir: e.dir }; };
    H.forEach((s, i) => {
      const nx = H[i + 1];
      const dirEnd = fin(s.dir1) ? s.dir1 : s.type === 'LINE' ? s.dir : s.type === 'CIRCULARARC' ? s.dir + s.len / s.r0 : s.dir + (s.len * (curv(s.r0) + curv(s.r1))) / 2;
      // the cubic parabola's true curvature at its curve end is not exactly 1/R (y'' / (1 + y'²)^1.5): never "same curvature" there
      const kEnd = s.kind === 'cubic' && s.r1 ? NaN : curv(s.r1), kNext = nx?.kind === 'cubic' && nx.r0 ? NaN : curv(nx?.r0 || 0);
      const sameDir = (d1, d2) => Math.abs(Math.atan2(Math.sin(d1 - d2), Math.cos(d1 - d2))) < 1e-7;
      let trans;
      if (!nx) trans = Math.abs(kEnd) < 1e-12 ? '.CONTSAMEGRADIENTSAMECURVATURE.' : '.CONTSAMEGRADIENT.';
      else if (!sameDir(dirEnd, nx.dir)) trans = '.CONTINUOUS.';
      else trans = Math.abs(kEnd - kNext) < 1e-9 ? '.CONTSAMEGRADIENTSAMECURVATURE.' : '.CONTSAMEGRADIENT.';
      const plc = w.ent('IfcAxis2Placement2D', { Location: w.pt([lx(s.x), ly(s.y)]), RefDirection: w.dir([Math.cos(s.dir), Math.sin(s.dir)]) });
      let parent, start = 0, len = s.len;
      // 0.7.1 71.26 / B: rail transitions. Their parents follow IFC 4.3's spiral definitions as IfcOpenShell (the reference
      // implementation) maps them: the curvature over u = s / L is κ·L = a0 + Σ aᵢ·uⁱ (a0 = L/R0, f = L/R1 − L/R0), each term written
      // as Aᵢ = L·|aᵢ|^(−1/(i+1))·sign aᵢ (cosine and sine terms: L / a) — Bloss 3f u² − 2f u³ (third order), Helmert 2f u² then
      // −f + 4f u − 2f u² (two second-order halves), the sine half-wave ½f − ½f cos πu (IfcCosineSpiral), the sine
      // f u − f/2π · sin 2πu (IfcSineSpiral). Each is symmetric, so a spiral out of a curve is the same formula with f < 0.
      const term = (a, n) => (a ? R(s.len * Math.abs(a) ** (-1 / n) * Math.sign(a), 9) : null);
      const fK = s.len * curv(s.r1) - s.len * curv(s.r0), a0 = s.len * curv(s.r0);
      const extra = [];   // Helmert: its second half
      if (s.type === 'LINE') parent = w.one('IfcLine', { Pnt: O2, Dir: w.one('IfcVector', { Orientation: X2D, Magnitude: '1.' }) });
      else if (s.type === 'CIRCULARARC') { parent = w.ent('IfcCircle', { Position: ax2d0, Radius: R(Math.abs(s.r0)) }); len = s.len * Math.sign(s.r0); }
      else if (s.type === 'CUBIC') {
        // the cubic parabola y = x³ / (6·R·Lp), Lp along the tangent (CivilCraft's as typed); the segment runs `len` ALONG the curve
        // (IfcOpenShell's kernel reads a polynomial segment's length as arc length), a spiral out of a curve from −len to 0
        const A3 = s.r1 ? 1 / (6 * s.r1 * s.Lp) : -1 / (6 * s.r0 * s.Lp);
        parent = w.ent('IfcPolynomialCurve', { Position: ax2d0, CoefficientsX: L(['0.', '1.']), CoefficientsY: L(['0.', '0.', '0.', R(A3, 15)]) });
        start = s.r1 ? 0 : -s.len;
      } else if (s.type === 'BLOSSCURVE') parent = w.ent('IfcThirdOrderPolynomialSpiral', { Position: ax2d0, CubicTerm: term(-2 * fK, 4), QuadraticTerm: term(3 * fK, 3), ConstantTerm: term(a0, 1) });
      else if (s.type === 'COSINECURVE') parent = w.ent('IfcCosineSpiral', { Position: ax2d0, CosineTerm: term(-0.5 * fK, 1), ConstantTerm: term(0.5 * fK + a0, 1) });
      else if (s.type === 'SINECURVE') parent = w.ent('IfcSineSpiral', { Position: ax2d0, SineTerm: term(-fK / (2 * Math.PI), 1), LinearTerm: term(fK, 2), ConstantTerm: term(a0, 1) });
      else if (s.type === 'HELMERTCURVE') {
        parent = w.ent('IfcSecondOrderPolynomialSpiral', { Position: ax2d0, QuadraticTerm: term(2 * fK, 3), ConstantTerm: term(a0, 1) });
        len = s.len / 2;
        const mid = a.al.pointAt(s.sta + s.len / 2);
        extra.push(w.ent('IfcCurveSegment', { Transition: trans, Placement: w.ent('IfcAxis2Placement2D', { Location: w.pt([lx(mid.x), ly(mid.y)]), RefDirection: w.dir([Math.cos(mid.dir), Math.sin(mid.dir)]) }),
          SegmentStart: 'IFCLENGTHMEASURE(' + R(s.len / 2) + ')', SegmentLength: 'IFCLENGTHMEASURE(' + R(s.len / 2) + ')',
          ParentCurve: w.ent('IfcSecondOrderPolynomialSpiral', { Position: ax2d0, QuadraticTerm: term(-2 * fK, 3), LinearTerm: term(4 * fK, 2), ConstantTerm: term(a0 - fK, 1) }) }));
      } else {
        // the clothoid (ifcopenshell's mapping): A = L / √|f| · sign f; a spiral out of a curve runs −L … 0
        const A = (s.len / Math.sqrt(Math.abs(fK))) * Math.sign(fK);
        parent = w.ent('IfcClothoid', { Position: ax2d0, ClothoidConstant: R(A, 9) });
        start = s.cs ? (curv(s.r0) * s.len * s.len) / fK : s.r1 === 0 ? -s.len : 0;   // 0.11 SU.1944: a spiral between two curves starts where the Euler spiral's curvature is its start's
      }
      curveSegs.push(w.ent('IfcCurveSegment', { Transition: extra.length ? '.CONTSAMEGRADIENTSAMECURVATURE.' : trans, Placement: plc, SegmentStart: 'IFCLENGTHMEASURE(' + R(start) + ')', SegmentLength: 'IFCLENGTHMEASURE(' + R(len) + ')', ParentCurve: parent }));
      curveSegs.push(...extra);   // Helmert's second half after its first
      const dp = w.ent('IfcAlignmentHorizontalSegment', { StartPoint: w.pt([lx(s.x), ly(s.y)]), StartDirection: R(Math.atan2(Math.sin(s.dir), Math.cos(s.dir)), 12), StartRadiusOfCurvature: R(s.r0), EndRadiusOfCurvature: R(s.r1), SegmentLength: R(s.len), PredefinedType: E(s.type) });
      hSegs.push(root('IfcAlignmentSegment', tag + '|h|' + i, { DesignParameters: dp }));
      counts.segments++;
    });
    const end = endOf();
    hSegs.push(root('IfcAlignmentSegment', tag + '|h|end', { DesignParameters: w.ent('IfcAlignmentHorizontalSegment', { StartPoint: w.pt([lx(end.x), ly(end.y)]), StartDirection: R(Math.atan2(Math.sin(end.dir), Math.cos(end.dir)), 12), StartRadiusOfCurvature: '0.', EndRadiusOfCurvature: '0.', SegmentLength: '0.', PredefinedType: '.LINE.' }) }));
    curveSegs.push(w.ent('IfcCurveSegment', { Transition: '.DISCONTINUOUS.', Placement: w.ent('IfcAxis2Placement2D', { Location: w.pt([lx(end.x), ly(end.y)]), RefDirection: w.dir([Math.cos(end.dir), Math.sin(end.dir)]) }), SegmentStart: 'IFCLENGTHMEASURE(0.)', SegmentLength: 'IFCLENGTHMEASURE(0.)', ParentCurve: w.one('IfcLine', { Pnt: O2, Dir: w.one('IfcVector', { Orientation: X2D, Magnitude: '1.' }) }) }));
    const comp = w.ent('IfcCompositeCurve', { Segments: L(curveSegs), SelfIntersect: '.F.' });
    const horiz = root('IfcAlignmentHorizontal', tag + '|h', {});
    root('IfcRelNests', tag + '|nest-h', { RelatingObject: horiz, RelatedObjects: L(hSegs) });
    const layouts = [horiz], reps = [];
    // vertical
    if (a.v?.length) {
      const vSegs = [], vCurve = [], V = a.v;
      V.forEach((s, i) => {
        const nx = V[i + 1], d0 = s.sta - a.start;
        const flat = (q) => !q || q.type === 'CONSTANTGRADIENT';   // curvature 0 (the zero-length end segment too)
        const trans = nx && Math.abs(s.g1 - nx.g0) >= 1e-9 ? '.CONTINUOUS.' : flat(s) && flat(nx) ? '.CONTSAMEGRADIENTSAMECURVATURE.' : '.CONTSAMEGRADIENT.';
        const th = Math.atan(s.g0), plc = w.ent('IfcAxis2Placement2D', { Location: w.pt([d0, s.z0]), RefDirection: w.dir([Math.cos(th), Math.sin(th)]) });
        let parent, len;
        if (s.type === 'CONSTANTGRADIENT') { parent = w.one('IfcLine', { Pnt: O2, Dir: w.one('IfcVector', { Orientation: X2D, Magnitude: '1.' }) }); len = s.len / Math.cos(th); }
        else { const C = (s.g1 - s.g0) / (2 * s.len); parent = w.ent('IfcPolynomialCurve', { Position: ax2d0, CoefficientsX: L(['0.', '1.']), CoefficientsY: L([R(s.z0), R(s.g0, 12), R(C, 15)]) }); len = parabolaLength(s.g0, C, s.len); }
        vCurve.push(w.ent('IfcCurveSegment', { Transition: trans, Placement: plc, SegmentStart: 'IFCLENGTHMEASURE(0.)', SegmentLength: 'IFCLENGTHMEASURE(' + R(len) + ')', ParentCurve: parent }));
        vSegs.push(root('IfcAlignmentSegment', tag + '|v|' + i, { DesignParameters: w.ent('IfcAlignmentVerticalSegment', { StartDistAlong: R(d0), HorizontalLength: R(s.len), StartHeight: R(s.z0), StartGradient: R(s.g0, 12), EndGradient: R(s.g1, 12), PredefinedType: E(s.type) }) }));
        counts.segments++;
      });
      const last = V[V.length - 1], dEnd = last.sta + last.len - a.start, zEnd = last.z0 + (last.g0 + last.g1) / 2 * last.len;
      vSegs.push(root('IfcAlignmentSegment', tag + '|v|end', { DesignParameters: w.ent('IfcAlignmentVerticalSegment', { StartDistAlong: R(dEnd), HorizontalLength: '0.', StartHeight: R(zEnd), StartGradient: R(last.g1, 12), EndGradient: R(last.g1, 12), PredefinedType: '.CONSTANTGRADIENT.' }) }));
      const thE = Math.atan(last.g1);
      vCurve.push(w.ent('IfcCurveSegment', { Transition: '.DISCONTINUOUS.', Placement: w.ent('IfcAxis2Placement2D', { Location: w.pt([dEnd, zEnd]), RefDirection: w.dir([Math.cos(thE), Math.sin(thE)]) }), SegmentStart: 'IFCLENGTHMEASURE(0.)', SegmentLength: 'IFCLENGTHMEASURE(0.)', ParentCurve: w.one('IfcLine', { Pnt: O2, Dir: w.one('IfcVector', { Orientation: X2D, Magnitude: '1.' }) }) }));
      const vert = root('IfcAlignmentVertical', tag + '|v', {});
      root('IfcRelNests', tag + '|nest-v', { RelatingObject: vert, RelatedObjects: L(vSegs) });
      layouts.push(vert);
      const grad = w.ent('IfcGradientCurve', { Segments: L(vCurve), SelfIntersect: '.F.', BaseCurve: comp });
      const cantCurve = a.cant && X4 ? cantLayout(a, tag, grad, layouts) : null;   // 0.7.1 71.26 / B: a railway's cant
      reps.push([cFoot, 'FootPrint', 'Curve2D', [comp]], [cAxis, 'Axis', 'Curve3D', [cantCurve || grad]]);
    } else reps.push([cAxis, 'Axis', 'Curve2D', [comp]]);
    const alEl = root('IfcAlignment', tag, { Name: S(a.name), ObjectPlacement: place(null), Representation: shape(reps), PredefinedType: '.NOTDEFINED.' });
    projectKids.push(alEl);
    root('IfcRelNests', tag + '|nest', { RelatingObject: alEl, RelatedObjects: L(layouts) });
    // referents: the start station, then the superelevation events (each side)
    const refs = [], at = (d) => w.ent('IfcLinearPlacement', { RelativePlacement: w.ent('IfcAxis2PlacementLinear', { Location: w.ent('IfcPointByDistanceExpression', { DistanceAlong: 'IFCLENGTHMEASURE(' + R(d) + ')', BasisCurve: comp }) }),
      CartesianPosition: (() => { const p = a.al.pointAt(a.start + d), z = a.prof?.ok ? a.prof.elevationAt(a.start + d) : null; return w.ent('IfcAxis2Placement3D', { Location: w.pt([lx(p.x), ly(p.y), fin(z) ? lz(z) : 0]), RefDirection: w.dir([Math.cos(p.dir), Math.sin(p.dir), 0]), Axis: w.dir([0, 0, 1]) }); })() });
    const st = root('IfcReferent', tag + '|sta', { Name: S(String(+a.start.toFixed(3))), ObjectPlacement: at(0), PredefinedType: '.STATION.' });
    pset([st], 'Pset_Stationing', [['Station', a.start, 'len']], tag + '|sta');
    refs.push(st); counts.referents++;
    a.superEvents.forEach((e, k) => {
      for (const [side, v] of [['LEFT', e.L], ['RIGHT', e.R]]) {
        const r = root('IfcReferent', tag + '|se|' + k + side, { Name: S(side + ' ' + (+e.sta.toFixed(3))), ObjectPlacement: at(e.sta - a.start), PredefinedType: '.SUPERELEVATIONEVENT.' });
        // Superelevation: the lane's cross slope, + rising away from the centreline (a normal crown is −2 %)
        pset([r], 'Pset_Superelevation', [['Side', side, 'label'], ['Superelevation', -v, 'ratio'], ['TransitionSuperelevation', 'LINEAR', 'label']], tag + '|se|' + k + side);   // i18n-ignore: IFC enumerated words
        refs.push(r); counts.referents++;
      }
    });
    root('IfcRelNests', tag + '|nest-ref', { RelatingObject: alEl, RelatedObjects: L(refs) });
    pset([alEl], 'CadCraft_Alignment', props, tag);
    alOut.set(a.id, { el: alEl, curve: comp });
  }

  return { put, MPS, designProps, alOut };
}


// ---------------------------------------------------------------------------- into an existing IFC 4.3 file

const enc = new TextEncoder();
const M_PER = { m: 1, ft: 1200 / 3937 };

/** A writer whose lines go into an IfcFile (file.add) instead of a text list; entity ids continue the file's. */
class FileWriter extends W {
  constructor(file) { super('IFC4X3_ADD2'); this.file = file; this.n = file.maxId; }
  add(s) {
    const i = s.indexOf('('), bytes = enc.encode(s.slice(i));
    this.n = this.file.add(s.slice(0, i), parseParams(bytes, 0, bytes.length));
    return '#' + this.n;
  }
}

/** The model with its lengths multiplied by k (stations, coordinates, radii, heights: everything but angles, gradients and mm of cant). */
function scaled(a, k) {
  if (Math.abs(k - 1) < 1e-12) return a;
  const sc = (o, keys) => { const c = { ...o }; for (const key of keys) if (fin(c[key])) c[key] *= k; return c; };
  return {
    ...a, start: a.start * k, end: a.end * k, length: a.length * k,
    h: a.h.map((s) => sc(s, ['x', 'y', 'r0', 'r1', 'len', 'sta', 'Lp'])), v: a.v ? a.v.map((s) => sc(s, ['sta', 'len', 'z0'])).map((s) => ({ ...s, g0: s.g0, g1: s.g1 })) : null,
    pis: (a.pis || []).map((p) => sc(p, ['x', 'y', 'r', 'ls1', 'ls2'])), pvis: (a.pvis || []).map((p) => sc(p, ['sta', 'z', 'L'])),
    poly: (a.poly || []).map((q) => sc(q, ['x', 'y', 'z', 'sta'])), superEvents: (a.superEvents || []).map((e) => sc(e, ['sta'])),
    cant: a.cant ? { ...a.cant, segments: a.cant.segments.map((q) => sc(q, ['start', 'length'])), curves: (a.cant.curves || []).map((q) => sc(q, ['sc', 'cs'])) } : null,
  };
}

export function addAlignmentsToIfc43(file, alignments, { units = 'm', now = new Date(), origin = null, seed = null } = {}) {
  void now;
  const problems = [], ids = [], bad = (code, text) => problems.push({ code, severity: 'error', text });
  if (file.schemaName !== 'IFC4X3') { bad('schema', 'The file is ' + file.schemaName + ', not IFC4X3: alignments are added to IFC 4.3 files only.'); return { ids, problems }; }
  const project = file.ofType('IFCPROJECT')[0];
  if (project === undefined) { bad('project', 'The file has no IfcProject to aggregate the alignments to.'); return { ids, problems }; }
  const ctxs = file.ofType('IFCGEOMETRICREPRESENTATIONCONTEXT'), subs = file.ofType('IFCGEOMETRICREPRESENTATIONSUBCONTEXT');
  const model3 = ctxs.find((c) => String(file.attr(c, 'ContextType')).toLowerCase() === 'model') ?? ctxs[0];
  if (model3 === undefined) { bad('context', 'The file has no geometric representation context to put the alignment curves in.'); return { ids, problems }; }
  const fileUnit = new GeoCtx(file).lengthUnit, mk = (M_PER[units] ?? 1) / fileUnit, uName = Math.abs(fileUnit - 1) < 1e-9 ? 'm' : 'ft';
  const list = [];
  for (const [i, a0] of (alignments || []).entries()) {
    if (!a0 || !Array.isArray(a0.h || a0.layout?.h) || !(a0.h || a0.layout.h).length) { bad('layout', 'Alignment ' + (a0?.name || i + 1) + ' has no horizontal layout (h): it was not added.'); continue; }
    const m = scaled(modelFromLayout({ ...a0, id: a0.id ?? 'a' + (i + 1) }), mk);
    const poly = m.poly, hs = m.h, vs = m.v;
    m.al = { ok: true, start: m.start, end: m.end, length: m.length, pointAt: (sta) => { const s = hs.find((q) => sta <= q.sta + q.len + 1e-9) || hs[hs.length - 1]; return segPoint(s, Math.max(0, Math.min(s.len, sta - s.sta))); } };
    m.prof = vs?.length ? { ok: true, elevationAt: (sta) => elevationOn(vs, sta) } : null;
    void poly;
    list.push(m);
  }
  if (!list.length) return { ids, problems };
  const w = new FileWriter(file), o = { x: 0, y: 0, z: 0, ...(origin || {}) }, ref = (id) => '#' + id;
  const found = (ident) => subs.find((c) => String(file.attr(c, 'ContextIdentifier')) === ident);
  const sub = (ident, view) => found(ident) !== undefined ? ref(found(ident)) : w.ent('IfcGeometricRepresentationSubContext', { ContextIdentifier: S(ident), ContextType: S('Model'), ParentContext: ref(model3), TargetView: view });
  const cAxis = sub('Axis', '.GRAPH_VIEW.'), cFoot = sub('FootPrint', '.PLAN_VIEW.');
  const O3 = w.pt([0, 0, 0]), O2 = w.pt([0, 0]), X2D = w.dir([1, 0]), ax2d0 = w.one('IfcAxis2Placement2D', { Location: O2, RefDirection: X2D });
  const ax0 = w.ent('IfcAxis2Placement3D', { Location: O3 });
  const counts = { alignments: 0, segments: 0, referents: 0, psets: 0, quantities: 0, elements: 0 };
  const gid0 = String(file.attr(project, 'GlobalId') ?? 'project'), tagN = file.ofType('IFCALIGNMENT').length;
  const sd = seed ?? gid0 + '|add' + tagN;
  const root = (cls, tag, a) => w.ent(cls, { GlobalId: S(guid(sd + '|' + tag)), ...a });
  const place = (rel, at = null) => w.ent('IfcLocalPlacement', { PlacementRelTo: rel, RelativePlacement: at || ax0 });
  const shape = (reps) => w.ent('IfcProductDefinitionShape', { Representations: L(reps.map(([c, ident, type, items]) => w.ent('IfcShapeRepresentation', { ContextOfItems: c, RepresentationIdentifier: S(ident), RepresentationType: S(type), Items: L(items) }))) });
  const pset = makePset(w, root, counts);
  const projectKids = [];
  const { alOut } = writeIfcAlignments({
    w, units: uName === 'm' ? 'm' : 'ft', X4: true, lx: (x) => x - o.x, ly: (y) => y - o.y, lz: (z) => z - o.z, um: fileUnit, counts, root, O2, X2D, ax2d0, cAxis, cFoot, pset, place, shape,
    element: () => { throw new Error('IFC 4.3 alignments need no stand-in element'); }, site: null, projectKids, contain: new Map(), model: { alignments: list },
  });
  if (projectKids.length) root('IfcRelAggregates', 'rel-add', { RelatingObject: ref(project), RelatedObjects: L(projectKids) });
  for (const m of list) { const r = alOut.get(m.id); if (r) ids.push(Number(String(r.el).slice(1))); }
  return { ids, problems };
}
