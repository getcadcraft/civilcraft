// SPDX-License-Identifier: Apache-2.0
// bind_topo.cpp — CadCraft's binding to NVIDIA SMLib (KRN.1 phase 4): a solid's exact topology as plain data (JSON text).
// Ours (Apache-2.0). The shape is the one lib/nurbs/brep.js already uses, with two more surface kinds and one more curve kind:
//
//   { vertices: [[x, y, z]],
//     edges:    [{ c: curve record | null, t: [t0, t1], v: [start, end], faces: [face index …], len, mid }],
//     faces:    [{ name, s: surface record, out: 1 | −1 | 0, loops: [[co-edge]], area, at: [x, y, z] }] }
//
//   surface records (x, y, z unit, x ⟂ y, z = x × y):
//     plane { kind, o, x, y, n }                natural normal n = x × y
//     cylinder { kind, o, x, y, z, r }          natural normal away from the axis
//     cone { kind, o (apex), x, y, z, a }       P = o + s (cos a · z + sin a · e(θ)), s ≥ 0; natural normal cos a · e − sin a · z
//     sphere { kind, o, x, y, z, r }            natural normal outward
//     torus { kind, o, x, y, z, R, r }          natural normal away from the tube's centre circle
//     nurbs { kind, du, dv, nu, nv, ku, kv, cps: [x, y, z …], w?: […], type }   natural normal dS/du × dS/dv; type = SMLib's own
//                                               class of the surface
//     other { kind, type }                      a surface SMLib holds in a form this binding does not write out (said, not hidden)
//   out = 1: the solid's outward normal is the record's natural normal; −1: the opposite; 0: not a solid's face.
//   curve records: line { kind, p, d } (t = length) · circle | ellipse { kind, c, x, y, a, b } (C(t) = c + a cos t · x + b sin t · y)
//     · nurbs { kind, degree, knots, cps: [x, y, z …], w?: […], type } (t = the curve's own parameter)
//     · other { kind, type, pts: [x, y, z …] } (17 points along the edge; NOT exact, said so)
//   An edge runs from v[0] to v[1] as t goes t0 → t1 (t0 < t1); a closed circle has t1 = t0 + 2π and one vertex twice.
//   A co-edge is ±(edge index + 1), minus = against the edge; every loop runs counter-clockwise about the OUTWARD normal.
//   SMLib keeps a seam edge on a closed face (a full cylinder's side has one line used twice, once each way); it is written as it
//   is. An edge with no curve has c = null.
//
// RECOGNITION. SMLib keeps some planes, cylinders, cones, spheres and tori as a surface of revolution or extrusion or as a
// B-spline surface, and some lines and circles as B-spline curves. The record written is the analytic one only where that is
// PROVED from the kernel's own data, never fitted or matched within a tolerance of the shape:
//   a B-spline curve whose control points all lie on one line IS a segment of that line (convex hull);
//   a degree-2 B-spline curve is a conic on each knot span, and a conic through five points of a circle IS that circle: five
//     points on every span are tested;
//   a B-spline surface whose control points all lie in one plane IS in that plane (convex hull);
//   a surface of revolution IS a cylinder, cone, plane, sphere or torus when its generator is (by the two rules above) a line or
//     a circle placed so; a surface of extrusion of a line is a plane, of a circle square to the direction a cylinder.
// "On one line", "in one plane", "on the circle" mean within ROUND (1e-11) of the object's size: 64-bit rounding of numbers the
// kernel computed, four orders below anything a fit would leave. Where a generator sits against its axis is allowed PLACED
// (1e-9 mm, the brief's own line for "exact") on top of that. Everything else is written as `nurbs` or `other`.

#include "smlib_bind.h"

#include <SmShell.h>
#include <SmSurfOfExtrusion.h>
#include <SmSurfOfRevolution.h>

namespace krn {

namespace {

const double TAU = 2 * PI;
const double ROUND = 1e-11;
/// How far a generator may sit from where the analytic surface wants it (mm): SMLib places the profile of a swept bend to about
/// 4e-10 mm (measured: the circle of a pipe elbow lay 3.98e-10 mm off the plane through the bend's axis). 1e-9 mm is the brief's
/// own line for "exact" (docs/0.12-KERNEL-SPEC.md § 7), so a surface that is the analytic one to within it is written as it.
const double PLACED = 1e-9;

double wrap(double a) { a = std::fmod(a, TAU); return a < 0 ? a + TAU : a; }

// ------------------------------------------------------------------------------------------------ curves

struct CurveRec {
  enum Kind { NONE, LINE, CONIC, NURBS, OTHER } kind = NONE;
  V3 p{ 0, 0, 0 }, d{ 0, 0, 1 };                 // line: through p along unit d
  V3 c{ 0, 0, 0 }, x{ 1, 0, 0 }, y{ 0, 1, 0 };   // conic: centre and frame
  double a = 0, b = 0;                           // conic: radii
};

/// Is this B-spline curve (degree, full knot vector) a circle between t0 and t1? Only for degree 2 (see the header): five points
/// on every span are tested against the circle through three of its points.
bool splineCircle(const SmCurve* c, ULONG deg, const std::vector<double>& knots, double t0, double t1, double size, CurveRec& r) {
  if (deg != 2 || !(t1 > t0)) return false;
  auto at = [&](double t, V3& out) { SmPoint3d p; if (c->EvaluatePoint(t, p) != SM_SUCCESS) return false; out = from(p); return true; };
  V3 A, B, C; double span = t1 - t0;
  if (!at(t0 + span * 0.07, A) || !at(t0 + span * 0.41, B) || !at(t0 + span * 0.83, C)) return false;
  V3 ab = B - A, ac = C - A, n = cross(ab, ac); double n2 = dot(n, n);
  if (!(n2 > 1e-20 * std::pow(len(ab) * len(ac), 2))) return false;                           // three points in a row: not a circle
  V3 centre = A + (cross(n, ab) * dot(ac, ac) + cross(ac, n) * dot(ab, ab)) * (1 / (2 * n2));  // circumcentre
  double rad = len(A - centre); n = unit(n);
  if (!(rad > 0) || rad > 1e6 * size) return false;
  const double tol = ROUND * (rad + size);
  for (size_t i = deg; i + 1 < knots.size() - deg; i++) {
    double lo = std::max(knots[i], t0), hi = std::min(knots[i + 1], t1);
    if (!(hi > lo)) continue;
    for (int k = 0; k < 5; k++) {
      V3 q; if (!at(lo + (hi - lo) * (k + 0.5) / 5, q)) return false;
      V3 w = q - centre;
      if (std::fabs(dot(w, n)) > tol || std::fabs(len(w) - rad) > tol) return false;
    }
  }
  r.kind = CurveRec::CONIC; r.c = centre; r.x = unit(A - centre); r.y = cross(n, r.x); r.a = r.b = rad;
  return true;
}

/// The curve's class between t0 and t1 (its geometry; the parametrisation is not carried for a line or a conic).
CurveRec classify(const SmCurve* c, double t0, double t1, double size) {
  CurveRec r;
  if (!c) return r;
  if (c->IsKindOf(SmLine_TYPE)) {
    const SmLine* l = (const SmLine*)c; r.kind = CurveRec::LINE; r.p = from(l->GetLinePoint()); r.d = unit(from(l->GetLineVector())); return r;
  }
  if (c->IsKindOf(SmEllipse_TYPE)) {
    const SmEllipse* el = (const SmEllipse*)c; SmPoint3d po; SmVector3d px, py; el->GetPosition().GetCanonical(po, px, py);
    r.kind = CurveRec::CONIC; r.c = from(po); r.x = unit(from(px)); r.y = unit(from(py)); r.a = el->GetXRadius(); r.b = el->GetYRadius(); return r;
  }
  if (c->IsKindOf(SmBSplineCurve_TYPE)) {
    ULONG dim = 0, deg = 0; SmTArray<SmPoint3d> cps; SmBSplineCurveForm form; SmTArray<ULONG> m; SmTArray<double> k, w; SmKnotType kt;
    if (((const SmBSplineCurve*)c)->GetCanonical(dim, deg, cps, form, m, k, kt, w) == SM_SUCCESS && cps.GetSize() >= 2) {
      // every control point on the line from the first to the one furthest from it
      V3 a = from(cps[0]), far = from(cps[cps.GetSize() - 1]); double best = len(far - a);
      for (ULONG i = 1; i < cps.GetSize(); i++) { double l = len(from(cps[i]) - a); if (l > best) { best = l; far = from(cps[i]); } }
      if (best > 0) {
        V3 d = (far - a) * (1 / best); bool straight = true;
        for (ULONG i = 0; i < cps.GetSize() && straight; i++) { V3 q = from(cps[i]) - a; if (len(q - d * dot(q, d)) > ROUND * (best + size)) straight = false; }
        if (straight) { r.kind = CurveRec::LINE; r.p = a; r.d = d; return r; }
      }
      std::vector<double> knots; for (ULONG i = 0; i < k.GetSize(); i++) for (ULONG q = 0; q < m[i]; q++) knots.push_back(k[i]);
      if (splineCircle(c, deg, knots, t0, t1, size, r)) return r;
      r.kind = CurveRec::NURBS; return r;
    }
  }
  r.kind = CurveRec::OTHER; return r;
}

void knotsOut(Json& j, const char* key, const SmTArray<double>& u, const SmTArray<ULONG>& m) {
  j.key(key).raw("["); bool first = true;
  for (ULONG i = 0; i < u.GetSize(); i++) for (ULONG k = 0; k < m[i]; k++) { if (!first) j.comma(); first = false; j.n(u[i]); }
  j.raw("]");
}
void pointsOut(Json& j, const char* key, const SmTArray<SmPoint3d>& p) {
  j.key(key).raw("[");
  for (ULONG i = 0; i < p.GetSize(); i++) { if (i) j.comma(); j.n(p[i].x).comma().n(p[i].y).comma().n(p[i].z); }
  j.raw("]");
}
void weightsOut(Json& j, const SmTArray<double>& w) {
  if (!w.GetSize()) return;
  j.comma().key("w").raw("["); for (ULONG i = 0; i < w.GetSize(); i++) { if (i) j.comma(); j.n(w[i]); } j.raw("]");
}

/// The curve record of an edge and its parameter range.
void edgeJson(Json& j, const SmEdge* e, V3 S, V3 E, bool closed, double size) {
  const SmCurve* c = e->GetCurve();
  if (!c) { j.key("c").raw("null").comma().key("t").raw("[0,0]"); return; }
  double t0 = 0, t1 = 0; check(SmApiEdgeParameterRange(e, t0, t1), "edge_range");
  auto at = [&](double u) { SmPoint3d p; if (c->EvaluatePoint(t0 + (t1 - t0) * u, p) != SM_SUCCESS) refuse("krn.err.edge_curve", "edge"); return from(p); };
  CurveRec r = classify(c, t0, t1, size);
  if (r.kind == CurveRec::LINE) {
    V3 d = E - S; double l = len(d);
    if (l > 0) { j.key("c").raw("{").key("kind").str("line").comma().key("p").v3(S).comma().key("d").v3(d * (1 / l)).raw("}").comma().key("t").raw("[0,").n(l).raw("]"); return; }
  }
  if (r.kind == CurveRec::CONIC) {
    V3 o = r.c, x = r.x, y = r.y; double a = r.a, b = r.b;
    auto ang = [&](V3 p) { V3 q = p - o; return std::atan2(dot(q, y) / b, dot(q, x) / a); };
    double aS = ang(S), aQ = ang(at(0.25));
    if (wrap(aQ - aS) > PI) { y = y * -1; aS = ang(S); }          // the edge runs clockwise in this frame: turn the frame over
    double sweep = closed ? TAU : wrap(ang(E) - aS);
    if (!closed && sweep < 1e-12) sweep = TAU;
    j.key("c").raw("{").key("kind").str(std::fabs(a - b) <= 1e-12 * (a + b) ? "circle" : "ellipse").comma().key("c").v3(o).comma().key("x").v3(x).comma().key("y").v3(y)
      .comma().key("a").n(a).comma().key("b").n(b).raw("}").comma().key("t").raw("[").n(aS).comma().n(aS + sweep).raw("]");
    return;
  }
  if (r.kind == CurveRec::NURBS || r.kind == CurveRec::LINE) {
    ULONG dim = 0, deg = 0; SmTArray<SmPoint3d> cps; SmBSplineCurveForm form; SmTArray<ULONG> m; SmTArray<double> k, w; SmKnotType kt;
    if (c->IsKindOf(SmBSplineCurve_TYPE) && ((const SmBSplineCurve*)c)->GetCanonical(dim, deg, cps, form, m, k, kt, w) == SM_SUCCESS) {
      j.key("c").raw("{").key("kind").str("nurbs").comma().key("degree").i(deg).comma(); knotsOut(j, "knots", k, m); j.comma(); pointsOut(j, "cps", cps); weightsOut(j, w);
      j.comma().key("type").str(c->GetClassString()).raw("}").comma().key("t").raw("[").n(t0).comma().n(t1).raw("]");
      return;
    }
  }
  j.key("c").raw("{").key("kind").str("other").comma().key("type").str(c->GetClassString()).comma().key("pts").raw("[");
  for (int i = 0; i <= 16; i++) { V3 p = at(i / 16.0); if (i) j.comma(); j.n(p.x).comma().n(p.y).comma().n(p.z); }
  j.raw("]}").comma().key("t").raw("[").n(t0).comma().n(t1).raw("]");
}

// ------------------------------------------------------------------------------------------------ surfaces

struct SurfRec {
  enum Kind { PLANE, CYLINDER, CONE, SPHERE, TORUS, NURBS, OTHER } kind = OTHER;
  V3 o{ 0, 0, 0 }, x{ 1, 0, 0 }, y{ 0, 1, 0 }, z{ 0, 0, 1 };
  double r = 0, R = 0, a = 0;
  bool analytic() const { return kind <= TORUS; }
};

void setFrame(SurfRec& r, V3 o, V3 z) { r.o = o; r.z = unit(z); r.x = perp(r.z); r.y = cross(r.z, r.x); }
void setFrame(SurfRec& r, const SmAxis2Placement& pl) {
  SmPoint3d po; SmVector3d px, py; pl.GetCanonical(po, px, py);
  r.o = from(po); r.x = unit(from(px)); r.y = unit(from(py)); r.z = cross(r.x, r.y);
}

/// A surface of revolution about (o, z) whose generator is a line or a circle (classified by the rules of the header).
bool revolved(const CurveRec& g, V3 o, V3 z, V3 p, double size, SurfRec& r) {
  const double tol = PLACED + ROUND * size, ang = 1e-11;
  if (g.kind == CurveRec::LINE) {
    V3 q = g.p - o; double along = std::fabs(dot(g.d, z));
    V3 off = q - z * dot(q, z);                                                  // from the axis to the line's point
    if (len(cross(g.d, z)) < ang) { double rad = len(off); if (!(rad > tol)) return false; r.kind = SurfRec::CYLINDER; setFrame(r, o, z); r.r = rad; return true; }
    if (along < ang) { r.kind = SurfRec::PLANE; setFrame(r, o + z * dot(q, z), z); return true; }
    V3 zd = cross(z, g.d);
    if (std::fabs(dot(q, zd)) > tol * len(zd)) return false;                     // the line misses the axis: a hyperboloid
    V3 dPerp = g.d - z * dot(g.d, z); double s = -dot(off, dPerp) / dot(dPerp, dPerp);   // where the line meets the axis
    V3 apex = g.p + g.d * s;
    V3 zc = dot(p - apex, z) >= 0 ? z : z * -1.0;
    r.kind = SurfRec::CONE; setFrame(r, apex, zc); r.a = std::acos(std::min(1.0, along));
    return true;
  }
  if (g.kind == CurveRec::CONIC && std::fabs(g.a - g.b) <= 1e-12 * (g.a + g.b)) {
    V3 n = cross(g.x, g.y), q = g.c - o; V3 off = q - z * dot(q, z); double R = len(off);
    if (std::fabs(dot(n, z)) > ang) return false;                                // the circle's plane must hold the axis direction
    if (R <= tol) { r.kind = SurfRec::SPHERE; setFrame(r, g.c, z); r.r = g.a; return true; }
    if (std::fabs(dot(n, off)) > tol || !(R > g.a * (1 + 1e-9))) return false;       // … and the axis itself; a ring torus only
    r.kind = SurfRec::TORUS; setFrame(r, o + z * dot(q, z), z); r.R = R; r.r = g.a;
    return true;
  }
  return false;
}

double sizeOfCurve(const SmCurve* c) {
  SmPoint3d a, b, m; c->GetEnds(a, b); SmExtent1d iv = c->GetNaturalInterval();
  if (c->EvaluatePoint((iv.GetMin() + iv.GetMax()) / 2, m) != SM_SUCCESS) m = a;
  return len(from(a) - from(m)) + len(from(b) - from(m)) + 1e-9;
}

/// The class of a face's surface. p: a point of the face (which nappe of a cone the face is on).
SurfRec classifySurface(const SmSurface* s, V3 p) {
  SurfRec r;
  if (s->IsKindOf(SmPlane_TYPE)) { r.kind = SurfRec::PLANE; setFrame(r, ((const SmPlane*)s)->GetPosition()); return r; }
  if (s->IsKindOf(SmCone_TYPE)) {
    SmAxis2Placement pl; double rad = 0, semi = 0; check(((const SmCone*)s)->GetCanonical(pl, rad, semi), "cone_canonical");
    setFrame(r, pl);
    if (std::fabs(semi) < 1e-12) { r.kind = SurfRec::CYLINDER; r.r = rad; return r; }
    r.kind = SurfRec::CONE; r.a = std::fabs(semi) / DEG;
    if (semi < 0) { r.z = r.z * -1.0; r.y = r.y * -1.0; }                        // the record's axis runs from the apex into the cone
    r.o = r.o - r.z * (rad / std::tan(r.a));
    return r;
  }
  if (s->IsKindOf(SmSphere_TYPE)) { SmAxis2Placement pl; double rad = 0; check(((const SmSphere*)s)->GetCanonical(pl, rad), "sphere_canonical"); r.kind = SurfRec::SPHERE; setFrame(r, pl); r.r = rad; return r; }
  if (s->IsKindOf(SmTorus_TYPE)) { SmAxis2Placement pl; double R = 0, rad = 0; check(((const SmTorus*)s)->GetCanonical(pl, R, rad), "torus_canonical"); r.kind = SurfRec::TORUS; setFrame(r, pl); r.R = R; r.r = rad; return r; }
  if (s->IsKindOf(SmSurfOfRevolution_TYPE)) {
    const SmSurfOfRevolution* rev = (const SmSurfOfRevolution*)s; const SmBSplineCurve* g = rev->GetGenCurve();
    if (g) {
      SurfRec ax; setFrame(ax, rev->GetPosition()); SmExtent1d iv = g->GetNaturalInterval(); double size = sizeOfCurve(g) + len(p - ax.o);
      if (revolved(classify(g, iv.GetMin(), iv.GetMax(), size), ax.o, ax.z, p, size, r)) return r;
    }
  } else if (s->IsKindOf(SmSurfOfExtrusion_TYPE)) {
    const SmSurfOfExtrusion* ex = (const SmSurfOfExtrusion*)s; const SmBSplineCurve* g = ex->GetGenCurve();
    if (g) {
      V3 dir = from(ex->GetExtrusionVector()); double dl = len(dir);
      if (dl > 0) {
        dir = dir * (1 / dl); SmExtent1d iv = g->GetNaturalInterval(); double size = sizeOfCurve(g);
        CurveRec c = classify(g, iv.GetMin(), iv.GetMax(), size);
        if (c.kind == CurveRec::LINE && len(cross(c.d, dir)) > 1e-9) { V3 n = unit(cross(c.d, dir)); r.kind = SurfRec::PLANE; r.o = c.p; r.x = c.d; r.y = cross(n, c.d); r.z = n; return r; }
        if (c.kind == CurveRec::CONIC && std::fabs(c.a - c.b) <= 1e-12 * (c.a + c.b) && len(cross(cross(c.x, c.y), dir)) < 1e-11) { r.kind = SurfRec::CYLINDER; setFrame(r, c.c, dir); r.r = c.a; return r; }
      }
    }
  }
  if (s->IsKindOf(SmBSplineSurface_TYPE)) {
    ULONG du = 0, dv = 0; SmTArray<SmPoint3d> cps; SmBSplineSurfaceForm form; SmTArray<ULONG> mu, mv; SmTArray<double> ku, kv, w; SmKnotType kt;
    if (((const SmBSplineSurface*)s)->GetCanonical(du, dv, cps, form, mu, mv, ku, kv, kt, w) == SM_SUCCESS && cps.GetSize() >= 3) {
      // every control point in the plane of the first, the one furthest from it and the one furthest from that line
      V3 a = from(cps[0]), b = a, c = a; double best = 0;
      for (ULONG i = 1; i < cps.GetSize(); i++) { double l = len(from(cps[i]) - a); if (l > best) { best = l; b = from(cps[i]); } }
      double area = 0;
      for (ULONG i = 1; i < cps.GetSize(); i++) { double q = len(cross(b - a, from(cps[i]) - a)); if (q > area) { area = q; c = from(cps[i]); } }
      if (best > 0 && area > 1e-9 * best * best) {
        V3 n = unit(cross(b - a, c - a)); bool flat = true;
        for (ULONG i = 0; i < cps.GetSize() && flat; i++) if (std::fabs(dot(from(cps[i]) - a, n)) > ROUND * best) flat = false;
        if (flat) { r.kind = SurfRec::PLANE; r.o = a; r.x = unit(b - a); r.z = n; r.y = cross(n, r.x); return r; }
      }
      r.kind = SurfRec::NURBS; return r;
    }
  }
  r.kind = SurfRec::OTHER; return r;
}

struct SurfAt { V3 n, du, dv; bool ok; };
SurfAt surfaceAt(const SmSurface* s, V3 p) {
  SurfAt r{ { 0, 0, 0 }, { 0, 0, 0 }, { 0, 0, 0 }, false };
  SmTArray<SmPoint2d> uvs; SmPoint3d c; double d = 0;
  if (SmApiSurfaceClosestPoint(s, sm(p), c, uvs, d) != SM_SUCCESS || !uvs.GetSize()) return r;
  SmVector3d n, q, du, dv;
  if (SmApiEvaluateSurfaceNormal(s, uvs[0], n) != SM_SUCCESS) return r;
  r.n = from(n);
  if (SmApiEvaluateSurfaceDerivatives(s, uvs[0], q, du, dv) == SM_SUCCESS) { r.du = from(du); r.dv = from(dv); }
  r.ok = true; return r;
}

/// Which way the solid's outside is, as a sign on SMLib's own surface normal: the face use that bounds the outside region (the
/// unbounded one, or a void) is the outward side. 0 when the face is not between material and outside (a sheet).
int outwardSign(const SmFace* f) {
  SmFaceuse* a = nullptr; SmFaceuse* b = nullptr; f->GetFaceuses(a, b);
  auto outside = [](SmFaceuse* u) { if (!u) return false; SmRegion* r = u->GetRegion(); return r && (r->IsInfiniteRegion() == TRUE || r->IsVoid() == TRUE); };
  bool oa = outside(a), ob = outside(b);
  if (oa == ob) return 0;
  SmFaceuse* u = oa ? a : b;
  return u->GetOrientation() == SM_OT_SAME ? 1 : -1;
}

/// Are two records one and the same surface in space (whatever frame each was written in)?
bool sameSurface(const SurfRec& a, const SurfRec& b) {
  if (a.kind != b.kind || !a.analytic()) return false;
  const double eps = 1e-9;
  auto par = [](V3 u, V3 v) { return len(cross(u, v)) < 1e-10; };
  auto onAxis = [&](V3 p, V3 o, V3 z) { return len(cross(p - o, z)) <= eps; };
  switch (a.kind) {
    case SurfRec::PLANE: return par(a.z, b.z) && std::fabs(dot(b.o - a.o, a.z)) <= eps;
    case SurfRec::CYLINDER: return par(a.z, b.z) && onAxis(b.o, a.o, a.z) && std::fabs(a.r - b.r) <= eps;
    case SurfRec::CONE: return len(a.o - b.o) <= eps && par(a.z, b.z) && dot(a.z, b.z) > 0 && std::fabs(a.a - b.a) <= 1e-12;
    case SurfRec::SPHERE: return len(a.o - b.o) <= eps && std::fabs(a.r - b.r) <= eps;
    case SurfRec::TORUS: return len(a.o - b.o) <= eps && par(a.z, b.z) && std::fabs(a.R - b.R) <= eps && std::fabs(a.r - b.r) <= eps;
    default: return false;
  }
}

double sizeOfBody(const SmBrep* b) { SmPoint3d lo, hi; if (SmApiBrepBoundingBox(b, FALSE, lo, hi) != SM_SUCCESS) return 1; return std::max(1e-9, len(from(hi) - from(lo))); }

}   // namespace

/// The surface record of a face (JSON) and `out` (see the header of this file).
std::string surfaceJson(const SmFace* f, int& out) {
  const SmSurface* s = f->GetSurface();
  V3 p = insidePoint(f);
  SurfRec r = classifySurface(s, p);
  SurfAt at = surfaceAt(s, p);
  V3 natural = at.n;
  Json j; j.raw("{");
  auto fr = [&] { j.key("o").v3(r.o).comma().key("x").v3(r.x).comma().key("y").v3(r.y).comma().key("z").v3(r.z); };
  auto radial = [&](V3 from0) { V3 q = p - from0; V3 e = q - r.z * dot(q, r.z); return len(e) > 0 ? unit(e) : r.x; };
  switch (r.kind) {
    case SurfRec::PLANE: j.key("kind").str("plane").comma(); fr(); j.comma().key("n").v3(r.z); natural = r.z; break;
    case SurfRec::CYLINDER: j.key("kind").str("cylinder").comma(); fr(); j.comma().key("r").n(r.r); natural = radial(r.o); break;
    case SurfRec::CONE: j.key("kind").str("cone").comma(); fr(); j.comma().key("a").n(r.a); natural = radial(r.o) * std::cos(r.a) - r.z * std::sin(r.a); break;
    case SurfRec::SPHERE: j.key("kind").str("sphere").comma(); fr(); j.comma().key("r").n(r.r); natural = unit(p - r.o); break;
    case SurfRec::TORUS: j.key("kind").str("torus").comma(); fr(); j.comma().key("R").n(r.R).comma().key("r").n(r.r); natural = unit(p - (r.o + radial(r.o) * r.R)); break;
    case SurfRec::NURBS: {
      ULONG du = 0, dv = 0; SmTArray<SmPoint3d> cps; SmBSplineSurfaceForm form; SmTArray<ULONG> mu, mv; SmTArray<double> ku, kv, w; SmKnotType kt;
      check(((const SmBSplineSurface*)s)->GetCanonical(du, dv, cps, form, mu, mv, ku, kv, kt, w), "surface_canonical");
      ULONG nKu = 0, nKv = 0; for (ULONG i = 0; i < mu.GetSize(); i++) nKu += mu[i]; for (ULONG i = 0; i < mv.GetSize(); i++) nKv += mv[i];
      j.key("kind").str("nurbs").comma().key("du").i(du).comma().key("dv").i(dv).comma().key("nu").i((long)nKu - du - 1).comma().key("nv").i((long)nKv - dv - 1).comma();
      knotsOut(j, "ku", ku, mu); j.comma(); knotsOut(j, "kv", kv, mv); j.comma(); pointsOut(j, "cps", cps); weightsOut(j, w);
      j.comma().key("type").str(s->GetClassString());
      natural = cross(at.du, at.dv);
      break;
    }
    default: j.key("kind").str("other").comma().key("type").str(s->GetClassString());
  }
  j.raw("}");
  int side = outwardSign(f);
  double agree = dot(at.n, natural);
  out = at.ok && side != 0 && agree != 0 ? (agree > 0 ? side : -side) : 0;
  return j.s;
}

/// measures = false leaves `len` and `area` out (each is an integral the kernel takes time over).
std::string topologyJson(SmBrep* b, bool measures) {
  SmTArray<SmFace*> fs; faces(b, fs);
  SmTArray<SmEdge*> es; check(SmApiGetEdges(b, es), "get_edges");
  SmTArray<SmVertex*> vs; b->GetVertices(vs);
  const double size = sizeOfBody(b);
  std::unordered_map<const void*, long> vi, ei, fi;
  for (ULONG i = 0; i < vs.GetSize(); i++) vi[vs[i]] = (long)i;
  for (ULONG i = 0; i < es.GetSize(); i++) ei[es[i]] = (long)i;
  for (ULONG i = 0; i < fs.GetSize(); i++) fi[fs[i]] = (long)i;
  Json j;
  j.key("vertices").raw("[");
  for (ULONG i = 0; i < vs.GetSize(); i++) { if (i) j.comma(); j.v3(from(vs[i]->GetPoint())); }
  j.raw("],").key("edges").raw("[");
  for (ULONG i = 0; i < es.GetSize(); i++) {
    const SmEdge* e = es[i]; if (i) j.comma();
    SmVertex* a = e->GetStartVertex(); SmVertex* z = e->GetEndVertex();
    if (!a || !z || !vi.count(a) || !vi.count(z)) refuse("krn.err.edge_vertices", "topology");
    j.raw("{"); edgeJson(j, e, from(a->GetPoint()), from(z->GetPoint()), a == z, size);
    j.comma().key("v").raw("[").i(vi[a]).comma().i(vi[z]).raw("],").key("faces").raw("[");
    SmTArray<SmFace*> ef; e->GetFaces(ef);
    for (ULONG k = 0; k < ef.GetSize(); k++) { if (k) j.comma(); j.i(fi.count(ef[k]) ? fi[ef[k]] : -1); }
    j.raw("]");
    if (measures) { double l = 0; if (!e->GetCurve() || SmApiEdgeComputeLength(e, 1e-9, l) != SM_SUCCESS) l = 0; j.comma().key("len").n(l); }
    if (e->GetCurve()) { double t0 = 0, t1 = 0; SmPoint3d m; if (SmApiEdgeParameterRange(e, t0, t1) == SM_SUCCESS && e->GetCurve()->EvaluatePoint((t0 + t1) / 2, m) == SM_SUCCESS) j.comma().key("mid").v3(from(m)); }
    j.raw("}");
  }
  j.raw("],").key("faces").raw("[");
  for (ULONG i = 0; i < fs.GetSize(); i++) {
    SmFace* f = fs[i]; if (i) j.comma();
    int out = 0; std::string rec = surfaceJson(f, out);
    j.raw("{").key("name").str(nameOf(f)).comma().key("s").raw(rec).comma().key("out").i(out).comma().key("loops").raw("[");
    SmTArray<ULONG> counts; SmTArray<SmEdge*> le; SmTArray<SmOrientType> lo;
    check(SmApiFaceGetBoundaryLoops(f, counts, le, lo), "face_loops");
    // SMLib's loops run counter-clockwise about its own surface normal; ours run about the outward normal
    int side = outwardSign(f);
    ULONG at = 0; bool firstLoop = true;
    for (ULONG l = 0; l < counts.GetSize(); l++) {
      ULONG n = counts[l];
      if (n == 0) continue;                                        // a vertex-only loop bounds nothing
      if (!firstLoop) j.comma(); firstLoop = false;
      j.raw("[");
      for (ULONG k = 0; k < n; k++) {
        ULONG q = side < 0 ? at + n - 1 - k : at + k;
        long idx = ei.count(le[q]) ? ei[le[q]] : -1; if (idx < 0) refuse("krn.err.loop_edge", "topology");
        bool fwd = lo[q] == SM_OT_SAME; if (side < 0) fwd = !fwd;
        if (k) j.comma(); j.i(fwd ? idx + 1 : -(idx + 1));
      }
      j.raw("]"); at += n;
    }
    j.raw("]");
    if (measures) { double area = 0; if (SmApiFaceComputeArea(f, 1e-9, area) != SM_SUCCESS) area = 0; j.comma().key("area").n(area); }
    j.comma().key("at").v3(insidePoint(f)).raw("}");
  }
  j.raw("]");
  SmBoolean solid = FALSE; SmApiBrepIsManifoldSolid(b, solid);
  j.comma().key("solid").raw(solid == TRUE ? "true" : "false");
  return j.s;
}

/// Counts for a Result, cheap (no integration): faces, edges, vertices, loops, shells of material, the Euler number
/// V − E + F − (L − F), and whether the solid's geometry is all analytic: every face a plane, cylinder, cone, sphere or torus and
/// every edge that BOUNDS something a line, circle or ellipse. A seam (one face on both sides) and a cut between two pieces of one
/// named face on one surface bound nothing: their curves are not counted. splineFaces / splineEdges: how many are not analytic.
std::string statsJson(SmBrep* b) {
  SmTArray<SmFace*> fs; faces(b, fs);
  SmTArray<SmEdge*> es; check(SmApiGetEdges(b, es), "get_edges");
  SmTArray<SmVertex*> vs; b->GetVertices(vs);
  const double size = sizeOfBody(b);
  long loops = 0, splineFaces = 0, splineEdges = 0, seams = 0;
  for (ULONG i = 0; i < fs.GetSize(); i++) {
    SmTArray<ULONG> counts; SmTArray<SmEdge*> le; SmTArray<SmOrientType> lo;
    if (SmApiFaceGetBoundaryLoops(fs[i], counts, le, lo) == SM_SUCCESS) for (ULONG l = 0; l < counts.GetSize(); l++) if (counts[l]) loops++;
    const SmSurface* s = fs[i]->GetSurface();
    bool native = s->IsKindOf(SmPlane_TYPE) || s->IsKindOf(SmCone_TYPE) || s->IsKindOf(SmSphere_TYPE) || s->IsKindOf(SmTorus_TYPE);
    if (!native && !classifySurface(s, insidePoint(fs[i])).analytic()) splineFaces++;
  }
  for (ULONG i = 0; i < es.GetSize(); i++) {
    const SmCurve* c = es[i]->GetCurve();
    SmTArray<SmFace*> ef; es[i]->GetFaces(ef);
    bool between = ef.GetSize() >= 2 && ef[0] != ef[1];
    if (!between) { seams++; continue; }
    if (!c || c->IsKindOf(SmLine_TYPE) || c->IsKindOf(SmEllipse_TYPE)) continue;
    double t0 = 0, t1 = 0; if (SmApiEdgeParameterRange(es[i], t0, t1) != SM_SUCCESS) { splineEdges++; continue; }
    CurveRec r = classify(c, t0, t1, size);
    if (r.kind == CurveRec::LINE || r.kind == CurveRec::CONIC) continue;
    if (ef.GetSize() == 2 && nameIdOf(ef[0]) == nameIdOf(ef[1]) && outwardSign(ef[0]) * outwardSign(ef[1]) != 0
        && sameSurface(classifySurface(ef[0]->GetSurface(), insidePoint(ef[0])), classifySurface(ef[1]->GetSurface(), insidePoint(ef[1])))) { seams++; continue; }
    splineEdges++;
  }
  SmTArray<SmShell*> sh; b->GetShells(sh); long shells = 0;
  for (ULONG i = 0; i < sh.GetSize(); i++) { SmRegion* r = sh[i]->GetRegion(); if (r && r->IsInfiniteRegion() != TRUE && r->IsVoid() != TRUE) shells++; }
  SmBoolean solid = FALSE; SmApiBrepIsManifoldSolid(b, solid);
  long F = fs.GetSize(), E = es.GetSize(), V = vs.GetSize(), euler = V - E + F - (loops - F);
  Json j; j.key("faces").i(F).comma().key("edges").i(E).comma().key("vertices").i(V).comma().key("loops").i(loops).comma().key("shells").i(shells)
    .comma().key("euler").i(euler).comma().key("analytic").raw(splineFaces + splineEdges == 0 ? "true" : "false").comma().key("splineFaces").i(splineFaces)
    .comma().key("splineEdges").i(splineEdges).comma().key("seams").i(seams)
    .comma().key("solid").raw(solid == TRUE ? "true" : "false").comma().key("tol").n((double)b->GetTolerance());
  return j.s;
}

}   // namespace krn
