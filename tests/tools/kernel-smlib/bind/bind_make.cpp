// SPDX-License-Identifier: Apache-2.0
// bind_make.cpp — CadCraft's binding to NVIDIA SMLib (KRN.1 phase 4): solids made from curves (extrude, revolve, sweep, loft).
// Ours (Apache-2.0).
//
// Curves come in as plain data (all vectors [x, y, z]; x and y unit and perpendicular):
//   { k: 'line', a, b }
//   { k: 'arc', c, x, y, r, sweep }            from c + r·x, counter-clockwise about x × y, through `sweep` radians (0 < sweep ≤ 2π)
//   { k: 'ellipse', c, x, y, a, b, t0, t1 }    C(t) = c + a cos t · x + b sin t · y, t0 < t1 ≤ t0 + 2π
//   { k: 'nurbs', degree, knots, cps: [[x, y, z]], w? }   the whole curve (knots = the full knot vector)
// A profile is a list of curves, head to tail; several closed loops may follow one another in one list.

#include "smlib_bind.h"

#include <SmPrimitiveCreation.h>

#include <algorithm>

namespace krn {

namespace {

const double TAU = 2 * PI;

std::string kindOf(const val& c) { val k = c["k"]; if (!k.isString()) refuse("krn.err.bad_curve", "curve"); return k.as<std::string>(); }

void frameOf(const val& c, V3& x, V3& y) {
  x = unit(vec3(c["x"], "curve")); y = unit(vec3(c["y"], "curve"));
  if (std::fabs(dot(x, y)) > 1e-9) refuse("krn.err.frame", "curve");
}

void curveEnds(const SmCurve* c, V3& a, V3& b) { SmPoint3d s, e; c->GetEnds(s, e); a = from(s); b = from(e); }
V3 curveAt(const SmCurve* c, double u) {
  SmExtent1d iv = c->GetNaturalInterval(); SmPoint3d p;
  if (c->EvaluatePoint(iv.GetMin() + (iv.GetMax() - iv.GetMin()) * u, p) != SM_SUCCESS) refuse("krn.err.bad_curve", "curve_at");
  return from(p);
}
double curveDist(const SmCurve* c, V3 p) { SmPoint3d q; double t = 0, d = 1e300; if (SmApiCurveClosestPoint(c, sm(p), q, t, d) != SM_SUCCESS) return 1e300; return d; }

bool isPlane(const SmFace* f) { return f->GetSurface()->IsKindOf(SmPlane_TYPE) == TRUE; }
V3 planeNormal(const SmFace* f) { SmPoint3d o; SmVector3d x, y; ((const SmPlane*)f->GetSurface())->GetPosition().GetCanonical(o, x, y); return unit(cross(from(x), from(y))); }

void requireSolid(SmBrep* b, const char* where) {
  SmBoolean s = FALSE;
  if (SmApiBrepIsManifoldSolid(b, s) != SM_SUCCESS || s != TRUE) { delete b; refuse("krn.err.not_solid", where); }
}

}   // namespace

SmCurve* curveFrom(const val& c) {
  std::string k = kindOf(c);
  if (k == "line") {
    V3 a = vec3(c["a"], "line"), b = vec3(c["b"], "line");
    if (!(len(b - a) > 0)) refuse("krn.err.bad_curve", "line");
    SmLine* l = nullptr; check(SmLine::CreateLineSegment(ctx(), 3, sm(a), sm(b), l), "line");
    return l;
  }
  if (k == "arc") {
    V3 o = vec3(c["c"], "arc"), x, y; frameOf(c, x, y);
    double r = num(c["r"], "arc"), sweep = num(c["sweep"], "arc");
    if (!(r > 0) || !(sweep > 0) || sweep > TAU * (1 + 1e-12)) refuse("krn.err.bad_curve", "arc");
    return new (ctx()) SmCircle(sm(o), sm(x), sm(y), SmExtent1d(0.0, std::min(360.0, sweep * DEG)), r, 3, &ctx());
  }
  if (k == "ellipse") {
    V3 o = vec3(c["c"], "ellipse"), x, y; frameOf(c, x, y);
    double a = num(c["a"], "ellipse"), b = num(c["b"], "ellipse"), t0 = num(c["t0"], "ellipse"), t1 = num(c["t1"], "ellipse");
    if (!(a > 0 && b > 0) || !(t1 > t0) || t1 - t0 > TAU * (1 + 1e-12)) refuse("krn.err.bad_curve", "ellipse");
    double s = std::fmod(t0, TAU); if (s + (t1 - t0) > TAU) s -= TAU;          // SMLib: −360° ≤ start ≤ end ≤ 360°
    return new (ctx()) SmEllipse(sm(o), sm(x), sm(y), SmExtent1d(s * DEG, (s + (t1 - t0)) * DEG), a, b, 3, &ctx());
  }
  if (k == "nurbs") {
    double deg = num(c["degree"], "nurbs"); std::vector<double> kn = nums(c["knots"], "nurbs"), w = nums(c["w"], "nurbs");
    val cps = c["cps"]; if (!cps.isArray()) refuse("krn.err.bad_curve", "nurbs");
    unsigned n = cps["length"].as<unsigned>();
    if (!(deg >= 1 && deg <= 17) || deg != std::floor(deg) || n < deg + 1 || kn.size() != n + (unsigned)deg + 1 || (!w.empty() && w.size() != n)) refuse("krn.err.bad_curve", "nurbs");
    SmTArray<SmPoint3d> pts; for (unsigned i = 0; i < n; i++) pts.Add(sm(vec3(cps[i], "nurbs")));
    SmTArray<double> uk, ww; SmTArray<ULONG> mult;
    for (size_t i = 0; i < kn.size(); i++) {
      if (i && kn[i] < kn[i - 1]) refuse("krn.err.bad_curve", "nurbs");
      if (i && kn[i] == kn[i - 1]) mult[mult.GetSize() - 1]++; else { uk.Add(kn[i]); mult.Add(1); }
    }
    for (double x : w) { if (!(x > 0)) refuse("krn.err.bad_curve", "nurbs"); ww.Add(x); }
    SmBSplineCurve* r = nullptr;
    check(SmApiCreateCanonicalCurve(pts, uk, mult, w.empty() ? nullptr : &ww, (ULONG)deg, SM_CF_UNSPECIFIED, r), "nurbs_curve");
    return r;
  }
  refuse("krn.err.bad_curve", "curve");
}

void curvesFrom(const val& list, Curves& out) {
  if (!list.isArray()) refuse("krn.err.bad_curve", "curves");
  unsigned n = list["length"].as<unsigned>();
  if (!n) refuse("krn.err.no_curves", "curves");
  for (unsigned i = 0; i < n; i++) out.a.Add(curveFrom(list[i]));
}

/// A prism: the profile's closed loops moved along `dir` by `dist`. Names: `<tag>.start` (the profile's plane), `<tag>.end`,
/// `<tag>.side:<i>` (the face swept by curve i of the list).
std::string opExtrude(val curves, val dir, double dist, std::string tag) {
  return runJson([&] {
    Curves cs; curvesFrom(curves, cs);
    V3 d = unit(vec3(dir, "extrude"));
    if (!(dist > 0)) refuse("krn.err.bad_size", "extrude");
    SmBrep* b = nullptr;
    check(SmApiCreateLinearSweep(cs.a, sm(d), dist, TRUE, b), "linear_sweep", "krn.err.extrude_failed");
    if (!b) refuse("krn.err.extrude_failed", "linear_sweep");
    requireSolid(b, "extrude");
    try {
      V3 a0, b0; curveEnds(cs.a[0], a0, b0);
      SmTArray<SmFace*> fs; faces(b, fs);
      const double tol = 1e-7 * (dist + len(b0 - a0) + 1);
      for (ULONG i = 0; i < fs.GetSize(); i++) {
        V3 p = insidePoint(fs[i]); double hgt = dot(p - a0, d);
        if (isPlane(fs[i]) && std::fabs(std::fabs(dot(planeNormal(fs[i]), d)) - 1) < 1e-9) { setName(fs[i], tagOf(tag, std::fabs(hgt) < tol ? "start" : "end")); continue; }
        V3 q = p - d * hgt; int best = 0; double bd = 1e300;
        for (ULONG k = 0; k < cs.a.GetSize(); k++) { double dd = curveDist(cs.a[k], q); if (dd < bd) { bd = dd; best = (int)k; } }
        setName(fs[i], tagOf(tag, "side:" + std::to_string(best)));
      }
      canon(b);
    } catch (...) { delete b; throw; }
    return solidJson(put(b));
  });
}

/// A solid of revolution: the profile turned about the axis (base, axis) through `angle` radians (2π = all the way round).
/// Names: `<tag>.side:<i>` (the face turned by curve i), and for a part turn `<tag>.start` (the profile's plane) and `<tag>.end`.
std::string opRevolve(val curves, val base, val axis, double angle, std::string tag) {
  return runJson([&] {
    Curves cs; curvesFrom(curves, cs);
    V3 o = vec3(base, "revolve"), z = unit(vec3(axis, "revolve"));
    if (!(angle > 0) || angle > TAU * (1 + 1e-12)) refuse("krn.err.bad_size", "revolve");
    bool full = angle >= TAU * (1 - 1e-12);
    SmBrep* b = nullptr;
    check(SmApiCreateRotationalSweep(cs.a, sm(o), sm(z), full ? 360.0 : angle * DEG, TRUE, b), "rotational_sweep", "krn.err.revolve_failed");
    if (!b) refuse("krn.err.revolve_failed", "rotational_sweep");
    requireSolid(b, "revolve");
    try {
      auto polar = [&](V3 p, double& rho, double& h) { V3 q = p - o; h = dot(q, z); rho = len(q - z * h); };
      // each curve as points (distance from the axis, height along it)
      const int N = 33; std::vector<std::vector<std::pair<double, double>>> prof(cs.a.GetSize());
      double size = 1;
      for (ULONG k = 0; k < cs.a.GetSize(); k++) for (int s = 0; s < N; s++) { double rho, h; polar(curveAt(cs.a[k], s / (N - 1.0)), rho, h); prof[k].push_back({ rho, h }); size = std::max(size, rho + std::fabs(h)); }
      V3 startPt = curveAt(cs.a[0], 0.37); V3 sq = startPt - o; V3 startDir = sq - z * dot(sq, z);   // the profile's own half-plane
      SmTArray<SmFace*> fs; faces(b, fs);
      for (ULONG i = 0; i < fs.GetSize(); i++) {
        V3 p = insidePoint(fs[i]);
        if (!full && isPlane(fs[i]) && std::fabs(dot(planeNormal(fs[i]), z)) < 1e-9) {
          V3 q = p - o; V3 e = q - z * dot(q, z); bool atStart = len(startDir) > 0 && len(e) > 0 && dot(unit(e), unit(startDir)) > 1 - 1e-9;
          setName(fs[i], tagOf(tag, atStart ? "start" : "end")); continue;
        }
        double rho, h; polar(p, rho, h); int best = 0; double bd = 1e300;
        for (size_t k = 0; k < prof.size(); k++) for (int s = 0; s + 1 < N; s++) {
          // distance from (rho, h) to the piece s … s + 1
          double ax = prof[k][s].first, ay = prof[k][s].second, bx = prof[k][s + 1].first, by = prof[k][s + 1].second;
          double ux = bx - ax, uy = by - ay, l2 = ux * ux + uy * uy, t = l2 > 0 ? std::max(0.0, std::min(1.0, ((rho - ax) * ux + (h - ay) * uy) / l2)) : 0;
          double dd = std::hypot(rho - ax - t * ux, h - ay - t * uy);
          if (dd < bd) { bd = dd; best = (int)k; }
        }
        setName(fs[i], tagOf(tag, "side:" + std::to_string(best)));
      }
      canon(b);
    } catch (...) { delete b; throw; }
    return solidJson(put(b));
  });
}

/// A profile moved along a path. The path is one or more curves head to tail lying in one plane (lines and arcs give exact
/// straight and bent pieces; a corner in the path is mitred), or one free 3-D curve (`nurbs`). The profile is given where the path
/// starts, in the plane square to the path there. Names: `<tag>.start`, `<tag>.end` (the two ends; none on a closed path),
/// `<tag>.side#<k>` (the swept faces, in the kernel's order: not tied to a profile curve, said plainly).
std::string opSweep(val profile, val path, std::string tag) {
  return runJson([&] {
    Curves pr, pa; curvesFrom(profile, pr); curvesFrom(path, pa);
    bool freeCurve = pa.a.GetSize() == 1 && kindOf(path[0]) == "nurbs";
    V3 p0, p1, pe0, pe1; curveEnds(pa.a[0], p0, p1); curveEnds(pa.a[pa.a.GetSize() - 1], pe0, pe1);
    V3 t0 = unit(curveAt(pa.a[0], 1e-6) - p0), t1 = unit(pe1 - curveAt(pa.a[pa.a.GetSize() - 1], 1 - 1e-6));
    SmBrep* b = nullptr; SmTArray<SmFace*> st, sd, en; bool lists = false;
    if (freeCurve) {
      SmSweepOptions so; so.bCapEndsArg = TRUE; so.bMoveToProfile = TRUE;                     // the profile turns with the path (SMLib's default) and is not moved
      check(SmApiCreateCurveSweep(pr.a, (SmBSplineCurve*)pa.a[0], nullptr, nullptr, &so, b, &st, &sd, &en), "curve_sweep", "krn.err.sweep_failed");
      lists = true;
    } else {
      // SMLib carries the profile with the centre of its bounding box on the path (bMoveProfile TRUE) or with its first point
      // there (FALSE); it has no "leave the profile where it is". The centre it is, and the check below refuses a result whose
      // start is not the profile as given, so a profile is never moved without the caller hearing of it.
      check(SmApiCreateSweepAlongPlanarPath(pr.a, pa.a, TRUE, 3, b), "sweep_along_planar_path", "krn.err.sweep_failed");
    }
    if (!b) refuse("krn.err.sweep_failed", "sweep");
    requireSolid(b, "sweep");
    {
      double reach = len(pe1 - p0) + len(p1 - p0) + 1;
      for (ULONG i = 0; i < pr.a.GetSize(); i++) for (double u : { 0.13, 0.5, 0.81 }) {
        SmPoint3d near; double d = 1e300;
        if (SmApiGetClosestPoint(b, sm(curveAt(pr.a[i], u)), near, d) != SM_SUCCESS || d > 1e-6 * reach) { delete b; refuse("krn.err.sweep_anchor", "sweep"); }
      }
    }
    try {
      SmTArray<SmFace*> fs; faces(b, fs);
      std::unordered_map<const SmFace*, std::string> named;
      if (lists) { for (ULONG i = 0; i < st.GetSize(); i++) named[st[i]] = "start"; for (ULONG i = 0; i < en.GetSize(); i++) named[en[i]] = "end"; }
      double size = len(pe1 - p0) + len(p1 - p0) + 1; int k = 0;
      for (ULONG i = 0; i < fs.GetSize(); i++) {
        auto it = named.find(fs[i]);
        if (it != named.end()) { setName(fs[i], tagOf(tag, it->second)); continue; }
        if (!lists && isPlane(fs[i])) {
          V3 n = planeNormal(fs[i]), p = insidePoint(fs[i]);
          if (std::fabs(std::fabs(dot(n, t0)) - 1) < 1e-9 && std::fabs(dot(p - p0, t0)) < 1e-7 * size) { setName(fs[i], tagOf(tag, "start")); continue; }
          if (std::fabs(std::fabs(dot(n, t1)) - 1) < 1e-9 && std::fabs(dot(p - pe1, t1)) < 1e-7 * size) { setName(fs[i], tagOf(tag, "end")); continue; }
        }
        setName(fs[i], tagOf(tag, "side#" + std::to_string(k++)));
      }
      canon(b);
    } catch (...) { delete b; throw; }
    return solidJson(put(b));
  });
}

/// A loft (skin) through two or more sections, each a list of curves head to tail forming one closed loop; `degree` is the degree
/// across the sections (1 = ruled between neighbours, 2, 3). Names: `<tag>.start` (the first section's cap), `<tag>.end`,
/// `<tag>.side:<k>` (the kernel's k-th side face).
std::string opLoft(val sections, int degree, std::string tag) {
  return runJson([&] {
    if (!sections.isArray()) refuse("krn.err.bad_curve", "loft");
    unsigned n = sections["length"].as<unsigned>();
    if (n < 2) refuse("krn.err.loft_sections", "loft");
    if (degree < 1 || degree > 3) refuse("krn.err.bad_degree", "loft");
    Curves all; SmTArray<ULONG> counts; SmTArray<const SmCurve*> flat;
    for (unsigned i = 0; i < n; i++) { ULONG before = all.a.GetSize(); curvesFrom(sections[i], all); counts.Add(all.a.GetSize() - before); }
    for (ULONG i = 0; i < all.a.GetSize(); i++) flat.Add(all.a[i]);
    SmBrep* b = nullptr; SmTArray<SmFace*> st, sd, en;
    check(SmApiCreateSkinPrimitive(counts, flat, (ULONG)std::min<unsigned>(degree, n - 1), TRUE, b, &st, &sd, &en), "skin", "krn.err.loft_failed");
    if (!b) refuse("krn.err.loft_failed", "skin");
    requireSolid(b, "loft");
    try {
      for (ULONG i = 0; i < st.GetSize(); i++) setName(st[i], tagOf(tag, st.GetSize() == 1 ? "start" : "start#" + std::to_string(i)));
      for (ULONG i = 0; i < en.GetSize(); i++) setName(en[i], tagOf(tag, en.GetSize() == 1 ? "end" : "end#" + std::to_string(i)));
      for (ULONG i = 0; i < sd.GetSize(); i++) setName(sd[i], tagOf(tag, "side:" + std::to_string(i)));
      SmTArray<SmFace*> fs; faces(b, fs); int k = 0;
      for (ULONG i = 0; i < fs.GetSize(); i++) if (!nameIdOf(fs[i])) setName(fs[i], tagOf(tag, "face#" + std::to_string(k++)));
      canon(b);
    } catch (...) { delete b; throw; }
    return solidJson(put(b));
  });
}

}   // namespace krn
