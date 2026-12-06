// SPDX-License-Identifier: Apache-2.0
// bind_import.cpp — CadCraft's binding to NVIDIA SMLib (KRN.1 phase 4): a solid handed over as plain data becomes an SMLib solid
// with the same exact surfaces and edges and the same face names. Ours (Apache-2.0).
//
// In: the shape bind_topo.cpp writes (and lib/nurbs/brep.js keeps), faces carrying their surface records:
//   { vertices: [[x, y, z]], edges: [{ c: curve record, t: [t0, t1], v: [a, b] }], faces: [{ name, s: record, out, loops: [[co-edge]] }] }
// Every face is built on its own exact surface (an SmPlane, SmCylinder, SmCone, SmSphere, SmTorus or a B-spline surface made from
// the record: never a fitted or tessellated stand-in) and trimmed by its own edges' exact curves (SmLine, SmCircle, SmEllipse,
// B-spline curve); the faces are then put in one body and their edges joined (SMLib's merge + stitch-into-solid).
// A face with no loops (a whole sphere or torus, as lib/nurbs writes it) is built as the kernel's own primitive face.

#include "smlib_bind.h"

#include <SmTrimmingTools.h>

#include <algorithm>

namespace krn {

namespace {

const double TAU = 2 * PI;
bool isObj(const val& v) { return !v.isNull() && v.typeOf().as<std::string>() == "object"; }

struct Rec { std::string kind; val v; };
struct Edge { val c; std::string kind; double t0, t1; };

/// A point of an edge. A spline edge (taken whole) answers for its two ENDS only: the first or last control point of a curve
/// whose knots are clamped there (the point the curve starts or ends at); anything else of a spline is refused, never guessed.
V3 pointOn(const Edge& e, double t) {
  if (e.kind == "line") return vec3(e.c["p"], "import") + vec3(e.c["d"], "import") * t;
  if (e.kind == "nurbs") {
    double deg = num(e.c["degree"], "import"); std::vector<double> kn = nums(e.c["knots"], "import"), f = nums(e.c["cps"], "import");
    size_t n = f.size() / 3, p = (size_t)deg;
    if (!(deg >= 1) || f.size() % 3 || n < p + 1 || kn.size() != n + p + 1) refuse("krn.err.import_edge", "import_nurbs");
    bool atStart = t == e.t0, atEnd = t == e.t1;
    if ((!atStart && !atEnd) || (atStart && kn[0] != kn[p]) || (atEnd && kn[n] != kn[n + p])) refuse("krn.err.import_edge", "import_nurbs_end");
    size_t i = atStart ? 0 : n - 1;
    return { f[i * 3], f[i * 3 + 1], f[i * 3 + 2] };
  }
  V3 c = vec3(e.c["c"], "import"), x = vec3(e.c["x"], "import"), y = vec3(e.c["y"], "import");
  return c + x * (num(e.c["a"], "import") * std::cos(t)) + y * (num(e.c["b"], "import") * std::sin(t));
}

/// The 3-D curve of the piece ta … tb of an edge, run forwards or backwards (a new curve; the caller hands it to the kernel).
/// A spline edge is only ever taken whole.
SmCurve* curveOf(const Edge& e0, double ta, double tb, bool fwd) {
  Edge e = e0; e.t0 = ta; e.t1 = tb;
  if (e.kind == "line") {
    V3 a = pointOn(e, e.t0), b = pointOn(e, e.t1); if (!fwd) std::swap(a, b);
    SmLine* l = nullptr; check(SmLine::CreateLineSegment(ctx(), 3, sm(a), sm(b), l), "import_line"); return l;
  }
  if (e.kind == "circle" || e.kind == "ellipse") {
    V3 c = vec3(e.c["c"], "import"), x = unit(vec3(e.c["x"], "import")), y = unit(vec3(e.c["y"], "import"));
    double a = num(e.c["a"], "import"), b = num(e.c["b"], "import"), sweep = e.t1 - e.t0;
    if (!(a > 0 && b > 0) || !(sweep > 0) || sweep > TAU * (1 + 1e-12)) refuse("krn.err.import_edge", "import_arc");
    double deg = std::min(360.0, sweep * DEG);
    if (std::fabs(a - b) <= 1e-12 * (a + b)) {
      // a circle: turn the frame so the piece starts on its x axis (backwards: start at the far end and turn the other way)
      double s = fwd ? e.t0 : e.t1; V3 x2 = x * std::cos(s) + y * std::sin(s), y2 = (y * std::cos(s) - x * std::sin(s)) * (fwd ? 1.0 : -1.0);
      return new (ctx()) SmCircle(sm(c), sm(x2), sm(y2), SmExtent1d(0.0, deg), a, 3, &ctx());
    }
    double s = fwd ? e.t0 : -e.t1; V3 y2 = fwd ? y : y * -1.0;
    s = std::fmod(s, TAU); if (s + sweep > TAU) s -= TAU; if (s < -TAU) s += TAU;
    return new (ctx()) SmEllipse(sm(c), sm(x), sm(y2), SmExtent1d(s * DEG, s * DEG + deg), a, b, 3, &ctx());
  }
  if (e.kind == "nurbs") {
    double deg = num(e.c["degree"], "import"); std::vector<double> kn = nums(e.c["knots"], "import"), flat = nums(e.c["cps"], "import"), w = nums(e.c["w"], "import");
    size_t n = flat.size() / 3;
    if (!(deg >= 1 && deg <= 17) || flat.size() % 3 || n < deg + 1 || kn.size() != n + (size_t)deg + 1 || (!w.empty() && w.size() != n)) refuse("krn.err.import_edge", "import_nurbs");
    if (std::fabs(e.t0 - kn[(size_t)deg]) > 1e-12 * (1 + std::fabs(e.t0)) || std::fabs(e.t1 - kn[n]) > 1e-12 * (1 + std::fabs(e.t1))) refuse("krn.err.import_edge_span", "import_nurbs");
    if (!fwd) {
      double lo = kn.front(), hi = kn.back(); std::vector<double> k2(kn.size()), f2(flat.size());
      for (size_t i = 0; i < kn.size(); i++) k2[i] = lo + hi - kn[kn.size() - 1 - i];
      for (size_t i = 0; i < n; i++) for (int q = 0; q < 3; q++) f2[i * 3 + q] = flat[(n - 1 - i) * 3 + q];
      std::reverse(w.begin(), w.end()); kn = k2; flat = f2;
    }
    SmTArray<SmPoint3d> pts; for (size_t i = 0; i < n; i++) pts.Add(SmPoint3d(flat[i * 3], flat[i * 3 + 1], flat[i * 3 + 2]));
    SmTArray<double> uk, ww; SmTArray<ULONG> mult;
    for (size_t i = 0; i < kn.size(); i++) { if (i && kn[i] == kn[i - 1]) mult[mult.GetSize() - 1]++; else { uk.Add(kn[i]); mult.Add(1); } }
    for (double x : w) ww.Add(x);
    SmBSplineCurve* r = nullptr; check(SmApiCreateCanonicalCurve(pts, uk, mult, w.empty() ? nullptr : &ww, (ULONG)deg, SM_CF_UNSPECIFIED, r), "import_nurbs");
    return r;
  }
  refuse("krn.err.import_edge", "import_curve");
}

/// Where the piece t0 … t1 of an edge crosses the half-plane through the axis (o, z) on the side of the unit vector xs (ys = z × xs):
/// the parameters strictly inside the piece, in order. Lines and conics only (a spline edge is left to the kernel).
std::vector<double> seamCrossings(const Edge& e, V3 o, V3 xs, V3 ys) {
  std::vector<double> out;
  if (e.kind == "nurbs") return out;
  auto w = [&](double t) { return dot(pointOn(e, t) - o, ys); };
  auto u = [&](double t) { return dot(pointOn(e, t) - o, xs); };
  const int N = 96; const double span = e.t1 - e.t0, eps = 1e-9 * span;
  double ta = e.t0, wa = w(ta);
  for (int i = 1; i <= N; i++) {
    double tb = e.t0 + span * i / N, wb = w(tb);
    if ((wa < 0 && wb > 0) || (wa > 0 && wb < 0)) {
      double lo = ta, hi = tb, wl = wa;
      for (int k = 0; k < 80; k++) { double m = (lo + hi) / 2, wm = w(m); if ((wl < 0) == (wm < 0)) { lo = m; wl = wm; } else hi = m; }
      double t = (lo + hi) / 2;
      if (u(t) > 0 && t > e.t0 + eps && t < e.t1 - eps) out.push_back(t);
    } else if (wb == 0 && i < N && u(tb) > 0) out.push_back(tb);
    ta = tb; wa = wb;
  }
  return out;
}

/// Points along an edge that bound it well enough to size a surface patch (ends and 16 steps; a spline's control points).
void samples(const Edge& e, std::vector<V3>& out) {
  if (e.kind == "nurbs") { std::vector<double> f = nums(e.c["cps"], "import"); for (size_t i = 0; i + 2 < f.size(); i += 3) out.push_back({ f[i], f[i + 1], f[i + 2] }); return; }
  int n = e.kind == "line" ? 1 : 16;
  for (int i = 0; i <= n; i++) out.push_back(pointOn(e, e.t0 + (e.t1 - e.t0) * i / n));
}

/// The exact surface of a face record, as large as the face needs (pts: points on the face's edges).
SmSurface* surfaceOf(const val& s, const std::vector<V3>& pts, double size, bool oneLoop, const V3* fx, const V3* fz, const double* lat) {
  std::string kind = s["kind"].as<std::string>();
  V3 o = vec3(s["o"].isUndefined() ? val::array(std::vector<double>{ 0, 0, 0 }) : s["o"], "import");
  if (kind == "nurbs") {
    double du = num(s["du"], "import"), dv = num(s["dv"], "import"); std::vector<double> ku = nums(s["ku"], "import"), kv = nums(s["kv"], "import"), f = nums(s["cps"], "import"), w = nums(s["w"], "import");
    size_t nu = ku.size() - (size_t)du - 1, nv = kv.size() - (size_t)dv - 1;
    if (f.size() != nu * nv * 3 || (!w.empty() && w.size() != nu * nv)) refuse("krn.err.import_face", "import_nurbs_surface");
    SmTArray<SmPoint3d> pts2; for (size_t i = 0; i + 2 < f.size(); i += 3) pts2.Add(SmPoint3d(f[i], f[i + 1], f[i + 2]));
    auto split = [](const std::vector<double>& k, SmTArray<double>& u, SmTArray<ULONG>& m) { for (size_t i = 0; i < k.size(); i++) { if (i && k[i] == k[i - 1]) m[m.GetSize() - 1]++; else { u.Add(k[i]); m.Add(1); } } };
    SmTArray<double> uu, vv, ww; SmTArray<ULONG> mu, mv; split(ku, uu, mu); split(kv, vv, mv); for (double x : w) ww.Add(x);
    SmBSplineSurface* b = new (ctx()) SmBSplineSurface();
    SmStatus st = b->SetCanonical((ULONG)du, (ULONG)dv, pts2, SM_SF_UNSPECIFIED, mu, mv, uu, vv, SM_KT_UNSPECIFIED, w.empty() ? nullptr : &ww);
    if (st != SM_SUCCESS) { delete b; check(st, "import_nurbs_surface"); }
    return b;
  }
  V3 x = unit(vec3(s["x"], "import")), y = unit(vec3(s["y"], "import")), z = cross(x, y);
  if (std::fabs(dot(x, y)) > 1e-9) refuse("krn.err.frame", "import_surface");
  if (fz) z = *fz;
  if (fx) x = *fx; else if (fz) x = perp(z);                                  // the kernel's seam is where the frame's x points
  if (fx || fz) y = cross(z, x);
  double pad = 0.02 * size + 1e-3;
  if (kind == "plane") {
    double u0 = 1e300, u1 = -1e300, v0 = 1e300, v1 = -1e300;
    for (const V3& p : pts) { double u = dot(p - o, x), v = dot(p - o, y); u0 = std::min(u0, u); u1 = std::max(u1, u); v0 = std::min(v0, v); v1 = std::max(v1, v); }
    if (!(u1 > u0) || !(v1 > v0)) refuse("krn.err.import_face", "import_plane");
    u0 -= pad; v0 -= pad; u1 += pad; v1 += pad;
    SmPlane* pl = nullptr; check(SmApiCreatePlane(SmVector3d(0, 0, 0), u1 - u0, v1 - v0, pl), "import_plane");
    SmAxis2Placement at; at.SetCanonical(sm(o + x * u0 + y * v0), sm(x), sm(y));
    SmApiStatus st = SmApiTransform(pl, at); if (st != SM_SUCCESS) { delete pl; check(st, "import_plane"); }
    return pl;
  }
  if (kind == "cylinder" || kind == "cone") {
    double h0 = 1e300, h1 = -1e300;
    for (const V3& p : pts) { double h = dot(p - o, z); h0 = std::min(h0, h); h1 = std::max(h1, h); }
    if (kind == "cone" && oneLoop) h0 = 0;                                   // one loop round a cone: the face runs to the apex
    if (!(h1 > h0)) refuse("krn.err.import_face", "import_revolved");
    if (kind == "cylinder") {
      double r = num(s["r"], "import"); h0 -= pad; h1 += pad;
      return new (ctx()) SmCylinder(sm(o + z * h0), sm(x), sm(y), r, 0.0, 360.0, h1 - h0, FALSE, FALSE, FALSE, &ctx());
    }
    double a = num(s["a"], "import"), t = std::tan(a);
    if (!(a > 0 && a < PI / 2)) refuse("krn.err.import_face", "import_cone");
    h0 = std::max(0.0, h0 - pad); h1 += pad;                               // h = height from the apex along the axis
    SmAxis2Placement at; at.SetCanonical(sm(o + z * h0), sm(x), sm(y));
    SmCone* cone = nullptr; double hgt = h1 - h0;
    check(SmCone::CreateCanonical(ctx(), at, h0 * t, a * DEG, cone, &hgt), "import_cone");
    return cone;
  }
  if (kind == "sphere") {
    double r = num(s["r"], "import"), lo = lat ? lat[0] : -90.0, hi = lat ? lat[1] : 90.0;
    return new (ctx()) SmSphere(sm(o), sm(x), sm(y), SmExtent2d(0.0, lo, 360.0, hi), r, FALSE, FALSE, nullptr, &ctx());
  }
  if (kind == "torus") return new (ctx()) SmTorus(sm(o), sm(x), sm(y), SmExtent2d(0.0, 0.0, 360.0, 360.0), num(s["R"], "import"), num(s["r"], "import"), FALSE, FALSE, nullptr, &ctx());
  refuse("krn.err.import_surface_kind", "import_surface");
}

}   // namespace

std::string opImport(val data) {
  return runJson([&]() -> std::string {
    if (!isObj(data)) refuse("krn.err.import_data", "import");
    val ve = data["edges"], vf = data["faces"];
    if (!ve.isArray() || !vf.isArray()) refuse("krn.err.import_data", "import");
    unsigned ne = ve["length"].as<unsigned>(), nf = vf["length"].as<unsigned>();
    // data.seams = 'clear' (0.12 phase 3c): a cylinder or cone face that does not go all the way round gets its seam in the middle
    // of the widest angle the face leaves free, so that none of its edges lies on the seam (the default puts the seam through the
    // start of the face's first curve, which every face that goes all the way round needs)
    const bool clearSeams = has(data, "seams") && data["seams"].isString() && data["seams"].as<std::string>() == "clear";
    if (!nf) refuse("krn.err.import_data", "import");
    std::vector<Edge> edges(ne);
    V3 lo{ 1e300, 1e300, 1e300 }, hi{ -1e300, -1e300, -1e300 };
    for (unsigned i = 0; i < ne; i++) {
      val e = ve[i]; edges[i].c = e["c"];
      if (!isObj(edges[i].c)) refuse("krn.err.import_edge", "import");
      edges[i].kind = edges[i].c["kind"].as<std::string>();
      std::vector<double> t = nums(e["t"], "import"); if (t.size() != 2 || !(t[1] > t[0])) refuse("krn.err.import_edge", "import");
      edges[i].t0 = t[0]; edges[i].t1 = t[1];
      std::vector<V3> ps; samples(edges[i], ps);
      for (const V3& p : ps) { lo = { std::min(lo.x, p.x), std::min(lo.y, p.y), std::min(lo.z, p.z) }; hi = { std::max(hi.x, p.x), std::max(hi.y, p.y), std::max(hi.z, p.z) }; }
    }
    double size = ne ? len(hi - lo) : 1; if (!(size > 0)) size = 1;
    // The tolerance the faces are trimmed at becomes the body's own tolerance, and SMLib fits its 2-D trim curves (which its
    // measures integrate over) within it. Exact data (lines, circles, ellipses on analytic surfaces) is trimmed at 1e-7 mm:
    // measured on the crossing cylinders, the volume is then right to 3e-10 where SMLib's own Boolean (default 1e-5) gives 3e-8.
    // Data holding spline edges was fitted by a kernel at about 1e-5 and does not close at 1e-7 (measured), so the tolerance is
    // loosened ten-fold at a time until the faces join; the result says which one held (`tol`).
    bool allAnalytic = true;
    for (const Edge& e : edges) if (e.kind == "nurbs") allAnalytic = false;
    for (unsigned fi = 0; fi < nf; fi++) { val k = vf[fi]["s"]["kind"]; if (k.isString() && k.as<std::string>() == "nurbs") allAnalytic = false; }
    ULONG stitched = 0; double vg = 0, eg = 0, usedTol = 0; long reseamed = 0;
    auto build = [&](double tol) -> SmBrep* {
    reseamed = 0;
    SmTArray<SmBrep*> sheets;
      auto drop = [&] { for (ULONG i = 0; i < sheets.GetSize(); i++) delete sheets[i]; sheets.ReSet(); };
      try {
        for (unsigned fi = 0; fi < nf; fi++) {
          val f = vf[fi], s = f["s"], loops = f["loops"];
          if (!isObj(s) || !loops.isArray()) refuse("krn.err.import_face", "import");
          std::string name = f["name"].isString() ? f["name"].as<std::string>() : std::string();
          std::string kind = s["kind"].as<std::string>();
          int out = (int)num(f["out"], "import"); if (out != 1 && out != -1) refuse("krn.err.import_face", "import");
          unsigned nl = loops["length"].as<unsigned>();
          SmBrep* sheet = nullptr;
          if (nl == 0) {
            // a whole closed surface: the kernel's own primitive, turned into the record's frame
            V3 o = vec3(s["o"], "import"), x = unit(vec3(s["x"], "import")), y = unit(vec3(s["y"], "import"));
            if (kind == "sphere") check(SmApiCreateSphere(SmVector3d(0, 0, 0), num(s["r"], "import"), sheet), "import_sphere");
            else if (kind == "torus") check(SmApiCreateTorus(SmVector3d(0, 0, 0), num(s["R"], "import"), num(s["r"], "import"), sheet), "import_torus");
            else refuse("krn.err.import_face", "import_whole");
            SmAxis2Placement at; at.SetCanonical(sm(o), sm(x), sm(y));
            SmApiStatus st = SmApiTransform(sheet, at); if (st != SM_SUCCESS) { delete sheet; check(st, "import_whole"); }
            if (out < 0) { delete sheet; refuse("krn.err.import_void_shell", "import_whole"); }
          } else {
            std::vector<V3> pts; SmTArray<ULONG> counts; std::vector<std::vector<std::pair<unsigned, bool>>> order(nl);
            for (unsigned l = 0; l < nl; l++) {
              val loop = loops[l]; unsigned n = loop["length"].as<unsigned>(); if (!n) refuse("krn.err.import_face", "import_loop");
              for (unsigned k = 0; k < n; k++) {
                double ce = num(loop[k], "import"); long idx = (long)std::fabs(ce) - 1;
                if (ce == 0 || ce != std::floor(ce) || idx < 0 || idx >= (long)ne) refuse("krn.err.import_face", "import_loop");
                order[l].push_back({ (unsigned)idx, ce > 0 }); samples(edges[idx], pts);
              }
            }
            // A closed surface has a seam in the kernel (where its frame's x points). It is put through the start of the face's
            // first curve, and every other curve that crosses it is cut there, so that no curve handed over crosses a seam.
            bool turned = kind == "cylinder" || kind == "cone" || kind == "sphere" || kind == "torus";
            V3 so{ 0, 0, 0 }, sx{ 1, 0, 0 }, sy{ 0, 1, 0 }, rz{ 0, 0, 1 }; bool seam = false, ownAxis = false; double lat[2] = { -90.0, 90.0 };
            if (turned) {
              so = vec3(s["o"], "import"); V3 rx = unit(vec3(s["x"], "import")), ry = unit(vec3(s["y"], "import")); rz = cross(rx, ry);
              if (kind == "sphere") {
                // A sphere has no axis of its own. When every loop is one whole circle about one common axis (a zone, a cap), that
                // axis is taken and the surface is the zone the face covers, so that no pole lies on or beside the face's edges.
                bool rings = true; V3 n0{ 0, 0, 0 }; double a0 = 90, a1 = -90, turn0 = 0; const double r = num(s["r"], "import");
                for (unsigned l = 0; l < nl && rings; l++) {
                  if (order[l].size() != 1) { rings = false; break; }
                  const Edge& e = edges[order[l][0].first];
                  if (e.kind != "circle" || std::fabs(e.t1 - e.t0 - TAU) > 1e-9) { rings = false; break; }
                  V3 n = unit(cross(vec3(e.c["x"], "import"), vec3(e.c["y"], "import")));
                  if (l == 0) n0 = n; else if (std::fabs(std::fabs(dot(n, n0)) - 1) > 1e-10) { rings = false; break; }
                  double a = std::asin(std::max(-1.0, std::min(1.0, dot(vec3(e.c["c"], "import") - so, n0) / r))) * DEG; a0 = std::min(a0, a); a1 = std::max(a1, a);
                  if (l == 0) turn0 = (dot(n, n0) > 0 ? 1.0 : -1.0) * (order[l][0].second ? 1.0 : -1.0);   // which way loop 0 turns about n0
                }
                if (rings) {
                  ownAxis = true; rz = n0;
                  if (nl == 1) { bool north = turn0 * out > 0; lat[0] = north ? std::max(-90.0, a0 - 2.0) : -90.0; lat[1] = north ? 90.0 : std::min(90.0, a1 + 2.0); }
                  else { lat[0] = std::max(-90.0, a0 - 2.0); lat[1] = std::min(90.0, a1 + 2.0); }
                }
              }
              const Edge& e0 = edges[order[0][0].first]; V3 start = pointOn(e0, order[0][0].second ? e0.t0 : e0.t1) - so; V3 rad = start - rz * dot(start, rz);
              // (a spline first curve: its end point, see pointOn. Spline edges that cross the seam are not cut here: the caller
              // hands them over already cut there — lib/kernel-smlib/convert.js cutAtSeams works out this same seam)
              if (len(rad) > 1e-9 * size) { sx = unit(rad); sy = cross(rz, sx); seam = true; }
              if (clearSeams && (kind == "cylinder" || kind == "cone")) {
                // the angles about the axis at which the face's edges were sampled (every conic in 16 steps, so a face that goes
                // all the way round leaves no gap wider than 22.5 degrees): a gap of 30 degrees or more is free of the face
                V3 px = perp(rz), py = cross(rz, px); std::vector<double> ang;
                for (const V3& p : pts) { V3 d = p - so; double u = dot(d, px), v = dot(d, py); if (std::hypot(u, v) > 1e-9 * size) ang.push_back(std::atan2(v, u)); }
                std::sort(ang.begin(), ang.end());
                double best = 0, mid = 0;
                for (size_t i = 0; i < ang.size(); i++) { double a = ang[i], b = i + 1 < ang.size() ? ang[i + 1] : ang[0] + TAU; if (b - a > best) { best = b - a; mid = (a + b) / 2; } }
                if (best >= PI / 6) { sx = px * std::cos(mid) + py * std::sin(mid); sy = cross(rz, sx); seam = true; reseamed++; }
              }
            }
            SmSurface* srf = surfaceOf(s, pts, size, nl == 1, seam ? &sx : nullptr, ownAxis ? &rz : nullptr, kind == "sphere" ? lat : nullptr);
            SmTArray<SmCurve*> curves; SmTArray<SmOrientType> same; SmTArray<SmPoint3d> none;
            try {
              for (unsigned l = 0; l < nl; l++) {
                ULONG before = curves.GetSize();
                for (auto& oe : order[l]) {
                  const Edge& e = edges[oe.first];
                  std::vector<double> cut{ e.t0 };
                  if (seam) for (double t : seamCrossings(e, so, sx, sy)) cut.push_back(t);
                  cut.push_back(e.t1);
                  if (oe.second) for (size_t q = 0; q + 1 < cut.size(); q++) curves.Add(curveOf(e, cut[q], cut[q + 1], true));
                  else for (size_t q = cut.size() - 1; q > 0; q--) curves.Add(curveOf(e, cut[q - 1], cut[q], false));
                }
                counts.Add(curves.GetSize() - before);
              }
              for (ULONG i = 0; i < curves.GetSize(); i++) same.Add(SM_OT_SAME);
            } catch (...) { for (ULONG i = 0; i < curves.GetSize(); i++) delete curves[i]; delete srf; throw; }
            // the surface and the curves are consumed by the kernel from here on, also when it fails (its own contract)
            SmStatus st = SmTrimmingTools::TrimSurfaceWithModelSpaceCurves(ctx(), tol, counts, curves, same, none, srf, srf->GetNaturalUVDomain(),
              out > 0 ? SM_OT_SAME : SM_OT_OPPOSITE, TRUE, TRUE, TRUE, sheet);
            if (st != SM_SUCCESS || !sheet) throw Fail{ "krn.err.import_trim", (long)st, "face " + std::to_string(fi) };
          }
          sheets.Add(sheet);
          SmTArray<SmFace*> made; faces(sheet, made);
          for (ULONG i = 0; i < made.GetSize(); i++) setName(made[i], name);
        }
      } catch (...) { drop(); throw; }
      SmBrep* body = nullptr;
      if (sheets.GetSize() == 1) { body = sheets[0]; sheets.ReSet(); }
      else {
        SmApiStatus st = SmApiMergeBreps(sheets, SM_BO_MERGE, body);
        if (st != SM_SUCCESS || !body) { throw Fail{ "krn.err.import_merge", (long)st, "merge" }; }    // consumed after validation: not ours to free
      }
      SmBoolean solid = FALSE; stitched = 0; vg = 0; eg = 0;
      SmApiStatus st = SmApiStitchIntoSolid(body, solid, stitched, vg, eg);
      if (st != SM_SUCCESS) { delete body; throw Fail{ "krn.err.import_stitch", (long)st, "stitch" }; }
      SmBoolean ok = FALSE; SmApiBrepIsManifoldSolid(body, ok);
      if (ok != TRUE) {
        SmTArray<SmEdge*> es; SmApiGetEdges(body, es); long lamina = 0; for (ULONG i = 0; i < es.GetSize(); i++) if (es[i]->IsLamina() == TRUE) lamina++;
        SmTArray<SmFace*> bf; SmApiGetFaces(body, bf);
        std::string where = "stitch: " + std::to_string(bf.GetSize()) + " faces, " + std::to_string(lamina) + " open edges of " + std::to_string(es.GetSize()) + ", " + std::to_string((long)stitched) + " stitched";
        delete body; throw Fail{ "krn.err.import_open", 0, where };
      }
      return body;
    };
    SmBrep* body = nullptr; Fail last{ "krn.err.import_trim", 0, "import" }; std::vector<std::string> firstTrace;
    for (double tol : { 1e-7, 1e-6, 1e-5 }) {
      if (!allAnalytic && tol < 1e-5) continue;
      try { body = build(tol); usedTol = tol; break; } catch (const Fail& f) { last = f; if (firstTrace.empty()) firstTrace = traceCopy(); }
    }
    if (!body) throw last;
    Json j; j.key("solid").i(put(body)).comma().key("tol").n(usedTol).comma().key("stitched").i((long)stitched).comma().key("vertexGap").n(vg).comma().key("edgeGap").n(eg).comma().key("reseamed").i(reseamed);
    return j.s;
  });
}

}   // namespace krn
