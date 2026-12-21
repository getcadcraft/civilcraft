// SPDX-License-Identifier: Apache-2.0
// bind_core.cpp — CadCraft's binding to NVIDIA SMLib (KRN.1 phase 4): handles, face names, errors, primitives, Booleans, fillets,
// chamfers, shells, measures, tessellation. Ours (Apache-2.0). See smlib_bind.h for the rule of the boundary.
//
// Every exported function returns JSON text: {"ok":true, …} or {"ok":false,"code":"krn.err.…","status":<SMLib status>,
// "where":"<step>","trace":[…SMLib's own error trail…]}. Nothing is thrown across the boundary on purpose (a kernel crash is a
// WebAssembly trap; the JS engine treats it as fatal for this instance).
//
// FACE NAMES. A name is a string kept per face as one SmLongAttribute (id NAME_ID, behaviour COPY) whose value indexes a table of
// strings in this module. Measured in tools/kernel-smlib/probe/naming.cpp: the attribute survives copy, transform, union,
// subtract, intersect (both operands), a split (every piece keeps the name), a merge (one name survives), fillets and chamfers
// (the faces that stay), shell and offset (the offset copy carries its source's name). Faces an operation CREATES carry nothing,
// so this file names them from what they touch: see nameBlends() and opShell().

#include "smlib_bind.h"

#include <algorithm>
#include <set>

namespace krn {

namespace {

const ULONG NAME_ID = SM_AI_USER_1 + 7;
std::unordered_map<int, SmBrep*> g_solids;
int g_next = 1;
std::vector<std::string> g_names{ "" };
std::unordered_map<std::string, long> g_nameIds;
std::vector<std::string> g_trace;
bool g_ready = false;

void onKernelError(SmStatus s, const TCHAR* const file, ULONG line, const TCHAR* const message) {
  if (g_trace.size() >= 24) return;
  std::string f = file ? file : "";
  size_t cut = f.find_last_of("/\\"); if (cut != std::string::npos) f = f.substr(cut + 1);
  g_trace.push_back(std::to_string((long)s) + " " + f + ":" + std::to_string(line) + (message && *message ? std::string(" ") + message : ""));
}

void ready() {
  if (g_ready) return;
  SmApiCreateContext();
  smos_SetErrorCallback(onKernelError);
  g_ready = true;
}

template <class F> std::string run(F f) {
  ready();
  g_trace.clear();
  Json j;
  try {
    std::string body = f();
    j.raw("{\"ok\":true"); if (!body.empty()) j.raw(",").raw(body); j.raw("}");
    return j.s;
  } catch (const Fail& e) { j.raw("{\"ok\":false,").key("code").str(e.code).comma().key("status").i(e.status).comma().key("where").str(e.where);
  } catch (const std::exception& e) { j.raw("{\"ok\":false,").key("code").str("krn.err.exception").comma().key("status").i(0).comma().key("where").str(e.what());
  } catch (...) { j.raw("{\"ok\":false,").key("code").str("krn.err.exception").comma().key("status").i(0).comma().key("where").str("");
  }
  j.comma().key("trace").raw("[");
  for (size_t i = 0; i < g_trace.size(); i++) { if (i) j.comma(); j.str(g_trace[i]); }
  j.raw("]}");
  return j.s;
}

std::string handleJson(int h) { Json j; j.key("solid").i(h); return j.s; }

V3 edgePoint(const SmEdge* e, double u) {
  double t0 = 0, t1 = 0; check(SmApiEdgeParameterRange(e, t0, t1), "edge_range");
  SmPoint3d p; if (!e->GetCurve() || e->GetCurve()->EvaluatePoint(t0 + (t1 - t0) * u, p) != SM_SUCCESS) refuse("krn.err.edge_curve", "edge_point");
  return from(p);
}
double faceDist(SmFace* f, V3 p) { SmPoint3d c; double d = 1e300; if (SmApiFaceClosestPoint(f, sm(p), c, d) != SM_SUCCESS) return 1e300; return d; }
double sizeOf(const SmBrep* b) { SmPoint3d lo, hi; if (SmApiBrepBoundingBox(b, FALSE, lo, hi) != SM_SUCCESS) return 1; return std::max(1e-9, len(from(hi) - from(lo))); }

void edgesOf(SmBrep* b, SmTArray<SmEdge*>& out) { check(SmApiGetEdges(b, out), "get_edges"); }

std::string joined(std::vector<std::string> names) {
  std::sort(names.begin(), names.end()); names.erase(std::unique(names.begin(), names.end()), names.end());
  std::string s; for (size_t i = 0; i < names.size(); i++) { if (i) s += '|'; s += names[i]; } return s;
}
std::string tagged(const std::string& tag, const std::string& rest) { return tag.empty() ? rest : tag + "." + rest; }

/// The edge of `b` that is the copy of edge `e` (index `idx` in its own solid): the same index when the copy kept the order
/// (checked by the edge's middle), else the nearest edge to that middle.
SmEdge* sameEdge(SmBrep* b, const SmTArray<SmEdge*>& mine, const SmEdge* e, ULONG idx, double tol) {
  V3 m = edgePoint(e, 0.5), q = edgePoint(e, 0.23);
  auto fits = [&](const SmEdge* c) { return len(edgePoint(c, 0.5) - m) < tol && len(edgePoint(c, 0.23) - q) < tol; };
  if (idx < mine.GetSize() && fits(mine[idx])) return mine[idx];
  for (ULONG i = 0; i < mine.GetSize(); i++) if (mine[i]->GetCurve() && fits(mine[i])) return mine[i];
  refuse("krn.err.edge_lost", "same_edge");
}

struct BlendEdge { std::string a, b; V3 s[3]; };
struct BlendCorner { V3 p; std::vector<std::string> names; int edges; };

/// Names for the faces a fillet or chamfer created (they carry no name). A new face that touches both faces of a rounded edge is
/// that edge's blend: `<tag>.<word>:<A>|<B>` (nearest edge wins when several fit). Any other new face is a corner patch, named
/// from the faces that met at the nearest corner where two or more rounded edges ended: `<tag>.corner:<A>|<B>|<C>`.
void nameBlends(SmBrep* b, const std::vector<BlendEdge>& edges, const std::vector<BlendCorner>& corners, const std::string& tag, const char* word) {
  SmTArray<SmFace*> fs; faces(b, fs);
  std::vector<SmFace*> fresh;
  for (ULONG i = 0; i < fs.GetSize(); i++) if (nameIdOf(fs[i]) == 0) fresh.push_back(fs[i]);
  std::vector<std::pair<SmFace*, std::string>> give;
  int other = 0;
  for (SmFace* f : fresh) {
    std::set<std::string> near;
    SmTArray<SmEdge*> es; f->GetEdges(es);
    for (ULONG k = 0; k < es.GetSize(); k++) { SmTArray<SmFace*> nf; es[k]->GetFaces(nf); for (ULONG q = 0; q < nf.GetSize(); q++) if (nf[q] != f && nameIdOf(nf[q])) near.insert(nameOf(nf[q])); }
    int best = -1; double bd = 1e300;
    for (size_t e = 0; e < edges.size(); e++) {
      if (!near.count(edges[e].a) || !near.count(edges[e].b)) continue;
      double d = 1e300; for (const V3& p : edges[e].s) d = std::min(d, faceDist(f, p));
      if (d < bd) { bd = d; best = (int)e; }
    }
    if (best >= 0) { give.push_back({ f, tagged(tag, std::string(word) + ":" + joined({ edges[best].a, edges[best].b })) }); continue; }
    int bc = -1; bd = 1e300;
    for (size_t c = 0; c < corners.size(); c++) { if (corners[c].edges < 2) continue; double d = faceDist(f, corners[c].p); if (d < bd) { bd = d; bc = (int)c; } }
    if (bc >= 0) give.push_back({ f, tagged(tag, "corner:" + joined(corners[bc].names)) });
    else give.push_back({ f, tagged(tag, std::string(word) + "#" + std::to_string(other++)) });
  }
  for (auto& g : give) setName(g.first, g.second);
}

void place(SmBrep* b, V3 o, V3 d) {
  d = unit(d);
  if (d.x == 0 && d.y == 0 && d.z == 1) { if (o.x != 0 || o.y != 0 || o.z != 0) check(SmApiTranslate(b, sm(o)), "translate"); return; }
  V3 x = perp(d), y = cross(d, x);
  SmAxis2Placement pl; if (pl.SetCanonical(sm(o), sm(x), sm(y)) != SM_SUCCESS) refuse("krn.err.frame", "place");
  check(SmApiTransform(b, pl), "transform");
}

void nameByPlace(SmBrep* b, const std::string& tag, double r0, double r1, double h) {
  SmTArray<SmFace*> fs; faces(b, fs);
  for (ULONG i = 0; i < fs.GetSize(); i++) {
    const char* n = "side";
    if (fs[i]->GetSurface()->IsKindOf(SmPlane_TYPE)) n = std::fabs(insidePoint(fs[i]).z) < 1e-9 * (1 + h) ? "start" : "end";
    setName(fs[i], tagged(tag, n));
  }
}

}   // namespace

// ------------------------------------------------------------------------------------------------ shared helpers

double num(const val& v, const char* where) { if (!v.isNumber()) refuse("krn.err.bad_number", where); double d = v.as<double>(); if (!std::isfinite(d)) refuse("krn.err.bad_number", where); return d; }
V3 vec3(const val& v, const char* where) { if (!v.isArray() || v["length"].as<unsigned>() != 3) refuse("krn.err.bad_point", where); return { num(v[0], where), num(v[1], where), num(v[2], where) }; }
std::vector<double> nums(const val& v, const char* where) {
  if (v.isUndefined() || v.isNull()) return {};
  unsigned n = v["length"].as<unsigned>(); std::vector<double> out(n);
  for (unsigned i = 0; i < n; i++) out[i] = num(v[i], where);
  return out;
}
bool has(const val& o, const char* key) { val v = o[key]; return !v.isUndefined() && !v.isNull(); }

Json& Json::str(const std::string& t) {
  s += '"';
  for (unsigned char c : t) {
    if (c == '"' || c == '\\') { s += '\\'; s += (char)c; }
    else if (c < 0x20) { char b[8]; snprintf(b, sizeof b, "\\u%04x", c); s += b; }
    else s += (char)c;
  }
  s += '"'; return *this;
}

const SmContext& ctx() { ready(); return *SmApiGetOrCreateContext(); }
int put(SmBrep* b) { int h = g_next++; g_solids[h] = b; return h; }
SmBrep* get(int h) { auto it = g_solids.find(h); if (it == g_solids.end()) refuse("krn.err.handle", "get"); return it->second; }
long intern(const std::string& name) {
  if (name.empty()) return 0;
  auto it = g_nameIds.find(name); if (it != g_nameIds.end()) return it->second;
  long id = (long)g_names.size(); g_names.push_back(name); g_nameIds[name] = id; return id;
}
const std::string& nameText(long id) { return id > 0 && id < (long)g_names.size() ? g_names[id] : g_names[0]; }
void setName(SmFace* f, const std::string& name) {
  SmAttribute* old = f->FindAttribute(NAME_ID);
  if (old) f->RemoveAttribute(old);
  long id = intern(name);
  if (id) f->AddAttribute(new (ctx()) SmLongAttribute(NAME_ID, id, SM_AB_COPY));
}
long nameIdOf(const SmFace* f) {
  SmAttribute* a = f->FindAttribute(NAME_ID);
  return a && a->IsKindOf(SmLongAttribute_TYPE) ? ((SmLongAttribute*)a)->GetValue() : 0;
}
std::string nameOf(const SmFace* f) { return nameText(nameIdOf(f)); }
void faces(SmBrep* b, SmTArray<SmFace*>& out) { check(SmApiGetFaces(b, out), "get_faces"); }
V3 insidePoint(const SmFace* f) { SmPoint3d p; check(SmApiFaceInternalPoint(f, p), "face_point"); return from(p); }
SmBrep* copyOf(const SmBrep* b) { SmBrep* c = nullptr; check(SmApiBrepCopy(b, c), "copy"); return c; }

/// SMLib builds some results on B-spline forms of surfaces that are planes, cylinders, cones, spheres or tori (a loft's flat
/// sides, a surface of revolution of a line, a round on a circular edge) and some straight edges as B-spline curves. Its own
/// copy constructor recognises them (bAddAnalytics) and ConvertCurvesToAnalytics does the lines; this runs both, and keeps the
/// recognised copy only when the kernel reports the copy complete and still a manifold solid. The names ride along (a copy keeps
/// attributes). It is the kernel's recognition at the kernel's tolerance, not ours: stated in the log.
void canon(SmBrep*& b) {
  SmBrep* c = new (ctx()) SmBrep(*b, nullptr, nullptr, TRUE, TRUE);
  SmBoolean solid = FALSE;
  if (!c || c->GetCopyStatus() != SM_SUCCESS || SmApiBrepIsManifoldSolid(c, solid) != SM_SUCCESS || solid != TRUE) { delete c; return; }
  SmTArray<SmFace*> a, z; if (SmApiGetFaces(b, a) != SM_SUCCESS || SmApiGetFaces(c, z) != SM_SUCCESS || a.GetSize() != z.GetSize()) { delete c; return; }
  ULONG n3 = 0, nuv = 0; c->ConvertCurvesToAnalytics(n3, nuv);
  delete b; b = c;
}

// ------------------------------------------------------------------------------------------------ handles

std::string opDispose(int h) { return run([&] { auto it = g_solids.find(h); if (it == g_solids.end()) refuse("krn.err.handle", "dispose"); delete it->second; g_solids.erase(it); return std::string(); }); }
int liveCount() { return (int)g_solids.size(); }
std::string opCopy(int h) { return run([&] { return handleJson(put(copyOf(get(h)))); }); }
std::string version() { return "{\"binding\":1,\"smlib\":\"1.0.2\"}"; }

// ------------------------------------------------------------------------------------------------ primitives

std::string opBox(val o, double dx, double dy, double dz, std::string tag) {
  return run([&] {
    V3 p = vec3(o, "box");
    if (!(dx > 0 && dy > 0 && dz > 0)) refuse("krn.err.bad_size", "box");
    SmBrep* b = nullptr; check(SmApiCreateBox(SmVector3d(0, 0, 0), dx, dy, dz, b), "create_box");
    SmTArray<SmFace*> fs; faces(b, fs);
    for (ULONG i = 0; i < fs.GetSize(); i++) {
      V3 q = insidePoint(fs[i]); const char* n = "";
      const double e = 1e-9 * (dx + dy + dz);
      if (std::fabs(q.x) < e) n = "xmin"; else if (std::fabs(q.x - dx) < e) n = "xmax";
      else if (std::fabs(q.y) < e) n = "ymin"; else if (std::fabs(q.y - dy) < e) n = "ymax";
      else if (std::fabs(q.z) < e) n = "zmin"; else if (std::fabs(q.z - dz) < e) n = "zmax";
      setName(fs[i], tagged(tag, n));
    }
    if (p.x != 0 || p.y != 0 || p.z != 0) check(SmApiTranslate(b, sm(p)), "translate");
    return handleJson(put(b));
  });
}
std::string opCylinder(val o, val axis, double r, double h, std::string tag) {
  return run([&] {
    V3 p = vec3(o, "cylinder"), d = vec3(axis, "cylinder");
    if (!(r > 0 && h > 0)) refuse("krn.err.bad_size", "cylinder");
    SmBrep* b = nullptr; check(SmApiCreateCylinder(SmVector3d(0, 0, 0), r, h, b), "create_cylinder");
    nameByPlace(b, tag, r, r, h); place(b, p, d);
    return handleJson(put(b));
  });
}
std::string opCone(val o, val axis, double r0, double r1, double h, std::string tag) {
  return run([&] {
    V3 p = vec3(o, "cone"), d = vec3(axis, "cone");
    if (!(r0 >= 0 && r1 >= 0 && r0 + r1 > 0 && h > 0)) refuse("krn.err.bad_size", "cone");
    SmBrep* b = nullptr; check(SmApiCreateCone(SmVector3d(0, 0, 0), r0, r1, h, b), "create_cone");
    nameByPlace(b, tag, r0, r1, h); place(b, p, d);
    return handleJson(put(b));
  });
}
std::string opSphere(val c, double r, std::string tag) {
  return run([&] {
    V3 p = vec3(c, "sphere");
    if (!(r > 0)) refuse("krn.err.bad_size", "sphere");
    SmBrep* b = nullptr; check(SmApiCreateSphere(sm(p), r, b), "create_sphere");
    SmTArray<SmFace*> fs; faces(b, fs);
    for (ULONG i = 0; i < fs.GetSize(); i++) setName(fs[i], tagged(tag, fs.GetSize() == 1 ? "surface" : "surface#" + std::to_string(i)));
    return handleJson(put(b));
  });
}
std::string opTorus(val c, val axis, double R, double r, std::string tag) {
  return run([&] {
    V3 p = vec3(c, "torus"), d = vec3(axis, "torus");
    if (!(r > 0 && R > r)) refuse("krn.err.bad_size", "torus");
    SmBrep* b = nullptr; check(SmApiCreateTorus(SmVector3d(0, 0, 0), R, r, b), "create_torus");
    SmTArray<SmFace*> fs; faces(b, fs);
    for (ULONG i = 0; i < fs.GetSize(); i++) setName(fs[i], tagged(tag, fs.GetSize() == 1 ? "surface" : "surface#" + std::to_string(i)));
    place(b, p, d);
    return handleJson(put(b));
  });
}

// ------------------------------------------------------------------------------------------------ moves

std::string opMove(int h, val o, val x, val y) {
  return run([&] {
    V3 p = vec3(o, "move"), ax = unit(vec3(x, "move")), ay = unit(vec3(y, "move"));
    if (std::fabs(dot(ax, ay)) > 1e-12) refuse("krn.err.frame", "move");
    SmBrep* b = copyOf(get(h));
    SmAxis2Placement pl; if (pl.SetCanonical(sm(p), sm(ax), sm(ay)) != SM_SUCCESS) { delete b; refuse("krn.err.frame", "move"); }
    SmApiStatus s = SmApiTransform(b, pl); if (s != SM_SUCCESS) { delete b; check(s, "transform"); }
    return handleJson(put(b));
  });
}

// ------------------------------------------------------------------------------------------------ Booleans

/// op: 0 union, 1 subtract (a − b), 2 intersect. consume: a's handle becomes the result and b's handle is freed (no copies).
std::string opBoolean(int ha, int hb, int op, bool consume) {
  return run([&] {
    if (ha == hb) refuse("krn.err.bool_same", "boolean");
    if (op < 0 || op > 2) refuse("krn.err.bool_op", "boolean");
    SmBrep* a = get(ha); SmBrep* b = get(hb);
    SmBooleanOperationType t = op == 0 ? SM_BO_UNION : (op == 1 ? SM_BO_DIFFERENCE : SM_BO_INTERSECTION);
    if (!consume) { a = copyOf(a); try { b = copyOf(b); } catch (...) { delete a; throw; } }
    SmBrep* r = nullptr;
    SmApiStatus s = SmApiBoolean(a, b, t, r);
    if (s != SM_SUCCESS || !r) {
      // SMLib: on failure both operands stay allocated but may be modified. Copies are ours to free; consumed inputs are no longer
      // trustworthy, so their handles are freed too and the caller is told (code bool_failed, the handles are gone).
      if (consume) { g_solids.erase(ha); g_solids.erase(hb); }
      delete a; delete b;
      throw Fail{ consume ? "krn.err.bool_failed_consumed" : "krn.err.bool_failed", (long)s, "boolean" };
    }
    SmTArray<SmFace*> fs; faces(r, fs);
    if (fs.GetSize() == 0) { if (consume) { g_solids.erase(ha); g_solids.erase(hb); } delete r; refuse("krn.err.bool_empty", "boolean"); }
    if (consume) { g_solids[ha] = r; g_solids.erase(hb); return handleJson(ha); }
    return handleJson(put(r));
  });
}

// ------------------------------------------------------------------------------------------------ fillet and chamfer

/// kind: 1 = round (circular cross-section, rolling ball of `radius`), 0 = chamfer (the straight cross-section between the two
/// contact lines of that same ball: on a 90° edge it comes back `radius` on each face). edges: indices into this solid's edge list.
/// radius2 > 0 (rounds only, 0.12 phase 3c): the radius runs linearly from `radius` at each edge's start to `radius2` at its end
/// (SmApiVariableRadiusFillet; which end of an edge is its start is the kernel's own edge direction).
static std::string filletImpl(int h, val edgeIdx, double radius, double radius2, int kind, std::string tag) {
  return run([&] {
    SmBrep* src = get(h);
    std::vector<double> idx = nums(edgeIdx, "fillet");
    if (idx.empty()) refuse("krn.err.no_edges", "fillet");
    if (!(radius > 0)) refuse("krn.err.bad_size", "fillet");
    if (kind != 0 && kind != 1) refuse("krn.err.bad_kind", "fillet");
    SmTArray<SmEdge*> es; edgesOf(src, es);
    SmBrep* b = copyOf(src);
    try {
      SmTArray<SmEdge*> ec, sel; edgesOf(b, ec);
      const double tol = 1e-7 * sizeOf(src);
      std::vector<BlendEdge> rec; std::vector<BlendCorner> corners; std::unordered_map<const SmVertex*, int> cornerOf;
      for (double di : idx) {
        if (!(di >= 0) || di != std::floor(di) || di >= es.GetSize()) refuse("krn.err.bad_edge", "fillet");
        SmEdge* e = sameEdge(b, ec, es[(ULONG)di], (ULONG)di, tol);
        bool dup = false; for (ULONG k = 0; k < sel.GetSize(); k++) if (sel[k] == e) dup = true;
        if (dup) continue;
        sel.Add(e);
        SmTArray<SmFace*> ef; e->GetFaces(ef);
        if (ef.GetSize() != 2) refuse("krn.err.edge_not_between_two_faces", "fillet");
        BlendEdge be{ nameOf(ef[0]), nameOf(ef[1]), { edgePoint(e, 0.25), edgePoint(e, 0.5), edgePoint(e, 0.75) } };
        rec.push_back(be);
        for (const SmVertex* v : { (const SmVertex*)e->GetStartVertex(), (const SmVertex*)e->GetEndVertex() }) {
          if (!v) continue;
          auto it = cornerOf.find(v);
          if (it == cornerOf.end()) { cornerOf[v] = (int)corners.size(); corners.push_back({ from(v->GetPoint()), {}, 0 }); it = cornerOf.find(v); }
          BlendCorner& c = corners[it->second]; c.edges++; c.names.push_back(be.a); c.names.push_back(be.b);
        }
      }
      if (radius2 > 0 && kind != 1) refuse("krn.err.bad_kind", "fillet");
      SmApiStatus s = radius2 > 0 ? SmApiVariableRadiusFillet(b, sel, radius, radius2, 1, 1) : SmApiFilletEdges(b, sel, radius, (ULONG)kind, 1, 1.0);
      if (s != SM_SUCCESS) throw Fail{ kind ? "krn.err.fillet_failed" : "krn.err.chamfer_failed", (long)s, "fillet_edges" };
      nameBlends(b, rec, corners, tag, kind ? "fillet" : "chamfer");
      canon(b);
    } catch (...) { delete b; throw; }
    return handleJson(put(b));
  });
}

std::string opFillet(int h, val edgeIdx, double radius, int kind, std::string tag) { return filletImpl(h, edgeIdx, radius, 0, kind, tag); }
std::string opFilletVar(int h, val edgeIdx, double radius, double radius2, std::string tag) {
  if (!(radius2 > 0)) return run([&]() -> std::string { refuse("krn.err.bad_size", "fillet"); });
  return filletImpl(h, edgeIdx, radius, radius2, 1, tag);
}

// ------------------------------------------------------------------------------------------------ shell

/// A hollow solid: the faces in `openIdx` (indices into this solid's face list) are removed and the rest keeps a wall of
/// `thickness` (inward when thickness > 0, outward when < 0). Names: a face that was there keeps its name; its offset copy is
/// `<tag>.inner:<name>` (`.outer:` for an outward shell); what is left of an opened face is `<tag>.rim:<name>`; any other new face
/// is `<tag>.rim#<k>`.
std::string opShell(int h, val openIdx, double thickness, std::string tag) {
  std::string note;
  return run([&] {
    SmBrep* src = get(h);
    if (!(thickness != 0) || !std::isfinite(thickness)) refuse("krn.err.bad_size", "shell");
    SmTArray<SmFace*> fs; faces(src, fs);
    SmTArray<const SmFace*> open; std::set<long> openNames;
    for (double di : nums(openIdx, "shell")) {
      if (!(di >= 0) || di != std::floor(di) || di >= fs.GetSize()) refuse("krn.err.bad_face", "shell");
      open.Add(fs[(ULONG)di]); openNames.insert(nameIdOf(fs[(ULONG)di]));
    }
    // SMLib KNOWN_ISSUES "shell_brep and offset_brep fail on some solids": the workaround is the other extended-offset setting.
    SmBrep* r = nullptr; int extended = 1;
    SmApiStatus s = SmApiShellBrepFull(src, -thickness, TRUE, TRUE, FALSE, open, r);
    if (s != SM_SUCCESS || !r) { std::vector<std::string> first = g_trace; r = nullptr; extended = 0; s = SmApiShellBrepFull(src, -thickness, FALSE, TRUE, FALSE, open, r); if (s != SM_SUCCESS || !r) g_trace.insert(g_trace.begin(), first.begin(), first.end()); }
    if (s != SM_SUCCESS || !r) throw Fail{ "krn.err.shell_failed", (long)s, "shell_brep" };
    try {
      SmTArray<SmFace*> rf; faces(r, rf);
      const double tol = 1e-7 * sizeOf(src);
      std::vector<std::pair<SmFace*, std::string>> give; int k = 0;
      for (ULONG i = 0; i < rf.GetSize(); i++) {
        long id = nameIdOf(rf[i]);
        if (!id) { give.push_back({ rf[i], tagged(tag, "rim#" + std::to_string(k++)) }); continue; }
        if (openNames.count(id)) { give.push_back({ rf[i], tagged(tag, "rim:" + nameText(id)) }); continue; }
        V3 p = insidePoint(rf[i]); double d = 1e300;
        for (ULONG q = 0; q < fs.GetSize(); q++) if (nameIdOf(fs[q]) == id) d = std::min(d, faceDist(fs[q], p));
        if (d > tol) give.push_back({ rf[i], tagged(tag, std::string(thickness > 0 ? "inner:" : "outer:") + nameText(id)) });
      }
      for (auto& g : give) setName(g.first, g.second);
      canon(r);
    } catch (...) { delete r; throw; }
    Json j; j.key("solid").i(put(r)).comma().key("extendedOffset").raw(extended ? "true" : "false");
    return j.s;
  });
}

// ------------------------------------------------------------------------------------------------ measures

/// Volume, area and centroid from the exact faces (SMLib's integrals, not triangles). `accuracy` is the relative accuracy asked
/// for. SMLib's integration does not always converge at a tight setting (a whole sphere stops at 1e-9; measured), and then
/// returns an error and no number: the request is then loosened ten-fold at a time, down to 1e-6, and the result says which
/// accuracy it was computed at (`accuracy`) and what was asked (`asked`).
std::string opMeasure(int h, double accuracy) {
  return run([&] {
    SmBrep* b = get(h);
    if (!(accuracy > 0)) accuracy = 1e-9;
    SmBoolean solid = FALSE; check(SmApiBrepIsManifoldSolid(b, solid), "is_manifold_solid");
    double area = 0, volume = 0, mass = 0; SmPoint3d c(0, 0, 0); SmVector3d mi(0, 0, 0), pi(0, 0, 0);
    Json j; j.key("solid").raw(solid == TRUE ? "true" : "false");
    double used = accuracy; SmApiStatus st = SM_ERR;
    for (; used <= 1.0000001e-6 || used == accuracy; used *= 10) {
      st = solid == TRUE ? SmApiBrepComputeMassProperties(b, used, 1.0, SmPoint3d(0, 0, 0), area, volume, mass, c, mi, pi) : SmApiBrepComputeArea(b, used, area);
      if (st == SM_SUCCESS) break;
    }
    check(st, solid == TRUE ? "mass_properties" : "area", "krn.err.measure_failed");
    if (solid == TRUE) j.comma().key("volume").n(volume).comma().key("area").n(area).comma().key("centroid").v3(from(c));
    else j.comma().key("area").n(area);
    j.comma().key("accuracy").n(used).comma().key("asked").n(accuracy);
    SmPoint3d lo, hi; check(SmApiBrepBoundingBox(b, TRUE, lo, hi), "bounding_box");
    j.comma().key("box").raw("[").v3(from(lo)).comma().v3(from(hi)).raw("]");
    return j.s;
  });
}

// ------------------------------------------------------------------------------------------------ tessellation

/// The mesh the page draws. chord: largest distance from a triangle to the true surface (0 = not used); angle: degrees a curve or
/// surface may turn within one step (0 = SMLib's default 25). Result: { ok, positions: Float64Array (x y z …), indices: Uint32Array
/// (triangles), triFace: Int32Array (the face index of each triangle, −1 = not known), watertight, volume }.
val opTessellate(int h, double chord, double angle, double maxEdge) {
  val out = val::object();
  std::string res = run([&] {
    SmBrep* b = get(h);
    SmTessellationParams p;
    if (chord > 0) p.dChordHeightTol = chord;
    if (angle > 0) { p.dCurveAngleTolDeg = angle; p.dSurfaceAngleTolDeg = angle; }
    if (maxEdge > 0) p.dMaxEdgeLength = maxEdge;
    SmPolyBrep* pb = nullptr;
    check(SmApiTessellate(b, pb, p), "tessellate", "krn.err.tessellate_failed");
    if (!pb) refuse("krn.err.tessellate_failed", "tessellate");
    Json j;
    try {
      SmTArray<SmFace*> fs; faces(b, fs);
      std::unordered_map<const SmFace*, int> faceIx; for (ULONG i = 0; i < fs.GetSize(); i++) faceIx[fs[i]] = (int)i;
      SmTArray<SmPolyVertex*> vs; pb->GetPolyVertices(vs);
      std::unordered_map<const SmPolyVertex*, unsigned> vix; std::vector<double> pos; pos.reserve(vs.GetSize() * 3);
      for (ULONG i = 0; i < vs.GetSize(); i++) { vix[vs[i]] = (unsigned)i; SmPoint3d q = ((const SmPolyVertex*)vs[i])->GetPoint(); pos.push_back(q.x); pos.push_back(q.y); pos.push_back(q.z); }
      SmTArray<SmPolyFace*> pf; pb->GetPolyFaces(pf);
      std::vector<unsigned> ind; std::vector<int> tf; ind.reserve(pf.GetSize() * 3); tf.reserve(pf.GetSize());
      for (ULONG i = 0; i < pf.GetSize(); i++) {
        SmTArray<SmPolyVertex*> fv; pf[i]->GetPolyVertices(fv);
        auto it = faceIx.find(pf[i]->GetOriginalFace()); int fi = it == faceIx.end() ? -1 : it->second;
        for (ULONG k = 1; k + 1 < fv.GetSize(); k++) { ind.push_back(vix[fv[0]]); ind.push_back(vix[fv[k]]); ind.push_back(vix[fv[k + 1]]); tf.push_back(fi); }
      }
      SmBoolean w = FALSE; SmApiPolyBrepIsManifoldSolid(pb, w);
      double vol = 0; if (w == TRUE) SmApiPolyBrepComputeVolume(pb, vol);
      out.set("positions", val::global("Float64Array").new_(emscripten::typed_memory_view(pos.size(), pos.data())));
      out.set("indices", val::global("Uint32Array").new_(emscripten::typed_memory_view(ind.size(), ind.data())));
      out.set("triFace", val::global("Int32Array").new_(emscripten::typed_memory_view(tf.size(), tf.data())));
      j.key("watertight").raw(w == TRUE ? "true" : "false").comma().key("volume").n(vol);
    } catch (...) { delete pb; throw; }
    delete pb;
    return j.s;
  });
  out.set("result", res);
  return out;
}

// ------------------------------------------------------------------------------------------------ names and lookups

std::string opSetFaceName(int h, int face, std::string name) {
  return run([&] { SmTArray<SmFace*> fs; faces(get(h), fs); if (face < 0 || (ULONG)face >= fs.GetSize()) refuse("krn.err.bad_face", "set_face_name"); setName(fs[face], name); return std::string(); });
}
/// The names of a solid's faces, in face order (0.12 phase 3c: what a Boolean kept and lost, without the whole topology).
std::string opFaceNames(int h) {
  return run([&] {
    SmTArray<SmFace*> fs; faces(get(h), fs);
    Json j; j.key("names").raw("[");
    for (ULONG i = 0; i < fs.GetSize(); i++) { if (i) j.comma(); j.str(nameOf(fs[i])); }
    j.raw("]"); return j.s;
  });
}
std::string opTopology(int h, bool measures) { return run([&] { return topologyJson(get(h), measures); }); }
std::string opStats(int h) { return run([&] { return statsJson(get(h)); }); }
/// The volume alone (SMLib's own volume integral), for a caller that needs nothing else.
std::string opVolume(int h, double accuracy) {
  return run([&] {
    if (!(accuracy > 0)) accuracy = 1e-9;
    double v = 0, used = accuracy; SmApiStatus st = SM_ERR;
    for (; used <= 1.0000001e-6 || used == accuracy; used *= 10) { st = SmApiBrepComputeVolume(get(h), used, v); if (st == SM_SUCCESS) break; }
    check(st, "volume", "krn.err.measure_failed");
    Json j; j.key("volume").n(v).comma().key("accuracy").n(used).comma().key("asked").n(accuracy); return j.s;
  });
}
/// The index of the edge nearest a point, with the distance (so a caller can refuse a point that is on no edge). Only edges
/// between two faces are looked at: a seam is not an edge anybody can round (SMLib's own SmApiFindEdge returns a seam when the
/// point is at its end; measured in probe/naming.cpp).
std::string opEdgeAt(int h, val point) {
  return run([&] {
    SmBrep* b = get(h); V3 p = vec3(point, "edge_at");
    SmTArray<SmEdge*> es; edgesOf(b, es);
    int best = -1; double bd = 1e300;
    for (ULONG i = 0; i < es.GetSize(); i++) {
      if (!es[i]->GetCurve()) continue;
      SmTArray<SmFace*> ef; es[i]->GetFaces(ef); if (ef.GetSize() < 2 || ef[0] == ef[1]) continue;
      SmPoint3d c; double t = 0, d = 1e300;
      if (SmApiEdgeClosestPoint(es[i], sm(p), c, t, d) == SM_SUCCESS && d < bd) { bd = d; best = (int)i; }
    }
    if (best < 0) refuse("krn.err.no_edges", "edge_at");
    Json j; j.key("edge").i(best).comma().key("distance").n(bd); return j.s;
  });
}
std::string opFaceAt(int h, val point) {
  return run([&] {
    SmBrep* b = get(h); V3 p = vec3(point, "face_at");
    SmTArray<SmFace*> fs; faces(b, fs);
    int best = -1; double bd = 1e300;
    for (ULONG i = 0; i < fs.GetSize(); i++) { double d = faceDist(fs[i], p); if (d < bd) { bd = d; best = (int)i; } }
    if (best < 0) refuse("krn.err.no_faces", "face_at");
    Json j; j.key("face").i(best).comma().key("distance").n(bd); return j.s;
  });
}

// declared in bind_make.cpp
std::string opExtrude(val curves, val dir, double dist, std::string tag);
std::string opRevolve(val curves, val base, val axis, double angle, std::string tag);
std::string opSweep(val profile, val path, std::string tag);
std::string opLoft(val sections, int degree, std::string tag);
std::string opImport(val data);
std::string opHeal(int h);
std::string opValid(int h);
std::string opFreeEdges(int h);

std::string runJson(const std::function<std::string()>& f) { return run(f); }
std::string tagOf(const std::string& tag, const std::string& rest) { return tagged(tag, rest); }
double distToFace(SmFace* f, V3 p) { return faceDist(f, p); }
std::string solidJson(int h) { return handleJson(h); }
std::vector<std::string> traceCopy() { return g_trace; }

}   // namespace krn

EMSCRIPTEN_BINDINGS(cadcraft_smlib) {
  using namespace emscripten;
  function("version", &krn::version);
  function("liveCount", &krn::liveCount);
  function("dispose", &krn::opDispose);
  function("copy", &krn::opCopy);
  function("box", &krn::opBox);
  function("cylinder", &krn::opCylinder);
  function("cone", &krn::opCone);
  function("sphere", &krn::opSphere);
  function("torus", &krn::opTorus);
  function("move", &krn::opMove);
  function("boolean", &krn::opBoolean);
  function("fillet", &krn::opFillet);
  function("filletVar", &krn::opFilletVar);
  function("shell", &krn::opShell);
  function("measure", &krn::opMeasure);
  function("tessellate", &krn::opTessellate);
  function("setFaceName", &krn::opSetFaceName);
  function("faceNames", &krn::opFaceNames);
  function("topology", &krn::opTopology);
  function("stats", &krn::opStats);
  function("volume", &krn::opVolume);
  function("edgeAt", &krn::opEdgeAt);
  function("faceAt", &krn::opFaceAt);
  function("extrude", &krn::opExtrude);
  function("revolve", &krn::opRevolve);
  function("sweep", &krn::opSweep);
  function("loft", &krn::opLoft);
  function("importSolid", &krn::opImport);
  function("heal", &krn::opHeal);
  function("valid", &krn::opValid);
  function("freeEdges", &krn::opFreeEdges);
}
