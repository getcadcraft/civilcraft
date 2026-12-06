// SPDX-License-Identifier: Apache-2.0
// naming.cpp — the face-naming check of KRN.1 phase 4 (docs/spikes/D7.45.md "the open risk"): does a name put on each face of a
// box and a cylinder survive SMLib's operations? Each input face carries one SmLongAttribute (id SM_AI_USER_1 + 7, behaviour COPY);
// after each operation every result face is listed with its surface type, the name it carries (0 = none), its area and a point.
// Stand-alone program: tools/kernel-smlib/build.sh probe tools/kernel-smlib/probe/naming.cpp, then node <build>/probe/naming.mjs
// Prints one JSON line per operation. Nothing ships from here.
//
// Names: box 1 = x-min, 2 = x-max, 3 = y-min, 4 = y-max, 5 = z-min, 6 = z-max; cylinder 11 = side, 12 = bottom cap, 13 = top cap.
//        a second box: 21..26 the same way.

#include <SmApiBrep.h>
#include <SmApiFillets.h>
#include <SmApiGeneral.h>
#include <SmApiPrimitives.h>
#include <SmApiQueries.h>
#include <SmAttribute.h>
#include <SmBrep.h>
#include <SmContext.h>
#include <SmEdge.h>
#include <SmFace.h>
#include <SmSurface.h>
#include <SmVector3d.h>

#include <cmath>
#include <cstdio>
#include <functional>
#include <string>
#include <vector>

namespace {

const ULONG NAME_ID = SM_AI_USER_1 + 7;
struct Fail { std::string what; long status; };
void check(SmApiStatus s, const char* what) { if (s != SM_SUCCESS) throw Fail{ what, (long)s }; }

void setName(SmFace* f, long name) {
  SmAttribute* old = f->FindAttribute(NAME_ID);
  if (old) f->RemoveAttribute(old);
  f->AddAttribute(new (*SmApiGetOrCreateContext()) SmLongAttribute(NAME_ID, name, SM_AB_COPY));
}
long nameOf(const SmFace* f) {
  SmAttribute* a = f->FindAttribute(NAME_ID);
  if (!a || !a->IsKindOf(SmLongAttribute_TYPE)) return a ? -1 : 0;
  return ((SmLongAttribute*)a)->GetValue();
}

SmBrep* box(double x, double y, double z, double dx, double dy, double dz, long base) {
  SmBrep* b = nullptr; check(SmApiCreateBox(SmVector3d(x, y, z), dx, dy, dz, b), "create_box");
  SmTArray<SmFace*> faces; check(SmApiGetFaces(b, faces), "get_faces");
  for (ULONG i = 0; i < faces.GetSize(); i++) {
    SmPoint3d p; check(SmApiFaceInternalPoint(faces[i], p), "internal_point");
    long n = 0; const double e = 1e-6;
    if (std::fabs(p.x - x) < e) n = 1; else if (std::fabs(p.x - x - dx) < e) n = 2;
    else if (std::fabs(p.y - y) < e) n = 3; else if (std::fabs(p.y - y - dy) < e) n = 4;
    else if (std::fabs(p.z - z) < e) n = 5; else if (std::fabs(p.z - z - dz) < e) n = 6;
    setName(faces[i], base + n);
  }
  return b;
}
SmBrep* cyl(double x, double y, double z, double r, double h, long base) {
  SmBrep* b = nullptr; check(SmApiCreateCylinder(SmVector3d(x, y, z), r, h, b), "create_cylinder");
  SmTArray<SmFace*> faces; check(SmApiGetFaces(b, faces), "get_faces");
  for (ULONG i = 0; i < faces.GetSize(); i++) {
    SmPoint3d p; check(SmApiFaceInternalPoint(faces[i], p), "internal_point");
    long n = 1; const double e = 1e-6;
    if (std::fabs(std::hypot(p.x - x, p.y - y) - r) > e) n = std::fabs(p.z - z) < e ? 2 : 3;
    setName(faces[i], base + n);
  }
  return b;
}
SmTArray<SmEdge*> edgesAt(SmBrep* b, const std::vector<SmPoint3d>& pts) {
  SmTArray<SmEdge*> all, out; check(SmApiGetEdges(b, all), "get_edges");
  for (const auto& p : pts) { ULONG idx = 0; double t = 0; check(SmApiFindEdge(b, p, idx, t), "find_edge"); out.Add(all[idx]); }
  return out;
}

void report(const char* op, SmBrep* b) {
  SmTArray<SmFace*> faces; check(SmApiGetFaces(b, faces), "get_faces");
  SmBoolean solid = FALSE; SmApiBrepIsManifoldSolid(b, solid);
  printf("{\"op\":\"%s\",\"solid\":%s,\"faces\":[", op, solid == TRUE ? "true" : "false");
  for (ULONG i = 0; i < faces.GetSize(); i++) {
    SmFace* f = faces[i];
    double area = 0; SmApiFaceComputeArea(f, 1e-6, area);
    SmPoint3d p; SmApiFaceInternalPoint(f, p);
    SmTArray<SmAttribute*> attrs; f->GetAttributes(attrs);
    std::string ids;
    for (ULONG k = 0; k < attrs.GetSize(); k++) { if (k) ids += ","; ids += std::to_string(attrs[k]->GetAttributeID()); }
    printf("%s{\"i\":%lu,\"surf\":\"%s\",\"name\":%ld,\"area\":%.6f,\"at\":[%.4f,%.4f,%.4f],\"attrs\":[%s]}", i ? "," : "", i,
      f->GetSurface()->GetTypeString(), nameOf(f), area, p.x, p.y, p.z, ids.c_str());
  }
  printf("]}\n"); fflush(stdout);
}

struct Op { const char* name; std::function<SmBrep*()> make; };

SmBrep* boolean(SmBrep* a, SmBrep* b, SmBooleanOperationType t) { SmBrep* r = nullptr; check(SmApiBoolean(a, b, t, r), "boolean"); return r; }
SmBrep* shell(SmBrep* c, const SmPoint3d& openAt, double d) {
  SmFace* top = nullptr; check(SmApiFindFaces(c, openAt, top), "find_face");
  SmTArray<const SmFace*> open; open.Add(top); SmBrep* r = nullptr;
  check(SmApiShellBrepFull(c, d, TRUE, TRUE, FALSE, open, r), "shell"); return r;
}

std::vector<Op> ops() {
  return {
    { "box", [] { return box(0, 0, 0, 50, 50, 50, 0); } },
    { "cylinder", [] { return cyl(25, 25, 0, 10, 30, 10); } },
    { "copy(box)", [] { SmBrep* a = box(0, 0, 0, 50, 50, 50, 0); SmBrep* c = nullptr; check(SmApiBrepCopy(a, c), "copy"); delete a; return c; } },
    // union: the cylinder stands in the box's top face and sticks out (top face of the box gets a hole; the cylinder's side is cut)
    { "union(box, cylinder through top)", [] { return boolean(box(0, 0, 0, 50, 50, 50, 0), cyl(25, 25, 40, 10, 30, 10), SM_BO_UNION); } },
    // union with a coplanar face: a box standing on the top face (the tool's bottom face disappears into the top face)
    { "union(box, box standing on top)", [] { return boolean(box(0, 0, 0, 60, 40, 10, 0), box(10, 10, 10, 20, 20, 30, 20), SM_BO_UNION); } },
    // union with faces that become one: two boxes side by side, sharing a whole side (flush top, bottom, front, back)
    { "union(box, box flush beside it)", [] { return boolean(box(0, 0, 0, 30, 40, 10, 0), box(30, 0, 0, 30, 40, 10, 20), SM_BO_UNION); } },
    // subtract: a through hole (cut wall = the cylinder's side; top and bottom of the box get holes)
    { "subtract(box, cylinder through)", [] { return boolean(box(0, 0, 0, 50, 50, 50, 0), cyl(25, 25, -5, 10, 60, 10), SM_BO_DIFFERENCE); } },
    // subtract: a blind hole (cut walls = the cylinder's side and its bottom cap)
    { "subtract(box, cylinder blind)", [] { return boolean(box(0, 0, 0, 50, 50, 50, 0), cyl(25, 25, 30, 10, 60, 10), SM_BO_DIFFERENCE); } },
    // subtract that splits a face: a slot right across the top (the top face becomes two faces)
    { "subtract(box, slot across top)", [] { return boolean(box(0, 0, 0, 50, 50, 50, 0), box(20, -5, 40, 10, 60, 20, 20), SM_BO_DIFFERENCE); } },
    { "intersect(box, cylinder)", [] { return boolean(box(0, 0, 0, 50, 50, 50, 0), cyl(25, 25, 40, 10, 30, 10), SM_BO_INTERSECTION); } },
    { "fillet(one edge r5)", [] { SmBrep* c = box(0, 0, 0, 50, 50, 50, 0); auto e = edgesAt(c, { SmPoint3d(25, 0, 0) });
        check(SmApiFilletEdges(c, e, 5.0, 1, 1, 1.0), "fillet"); return c; } },
    { "chamfer(one edge 5)", [] { SmBrep* c = box(0, 0, 0, 50, 50, 50, 0); auto e = edgesAt(c, { SmPoint3d(25, 0, 0) });
        check(SmApiFilletEdges(c, e, 5.0, 0, 1, 1.0), "chamfer"); return c; } },
    { "fillet(chain: four top edges r5)", [] { SmBrep* c = box(0, 0, 0, 50, 50, 50, 0);
        auto e = edgesAt(c, { SmPoint3d(25, 0, 50), SmPoint3d(50, 25, 50), SmPoint3d(25, 50, 50), SmPoint3d(0, 25, 50) });
        check(SmApiFilletEdges(c, e, 5.0, 1, 1, 1.0), "fillet"); return c; } },
    { "fillet(three edges at a corner r5)", [] { SmBrep* c = box(0, 0, 0, 50, 50, 50, 0);
        auto e = edgesAt(c, { SmPoint3d(25, 0, 50), SmPoint3d(0, 25, 50), SmPoint3d(0, 0, 25) });
        check(SmApiFilletEdges(c, e, 5.0, 1, 1, 1.0), "fillet"); return c; } },
    { "fillet(cylinder top rim r3)", [] { SmBrep* c = cyl(0, 0, 0, 10, 30, 10); auto e = edgesAt(c, { SmPoint3d(0, 10, 30) });   // not (10, 0, 30): that is also an end of the seam edge
        check(SmApiFilletEdges(c, e, 3.0, 1, 1, 1.0), "fillet"); return c; } },
    // a chain of fillet OPERATIONS: one edge, the new face named 90 by us, then a second edge that ends on the first round
    { "fillet, name the round 90, fillet a neighbour edge", [] { SmBrep* c = box(0, 0, 0, 50, 50, 50, 0); auto e = edgesAt(c, { SmPoint3d(25, 0, 0) });
        check(SmApiFilletEdges(c, e, 5.0, 1, 1, 1.0), "fillet"); SmTArray<SmFace*> fs; check(SmApiGetFaces(c, fs), "get_faces");
        for (ULONG i = 0; i < fs.GetSize(); i++) if (!nameOf(fs[i])) setName(fs[i], 90);
        auto e2 = edgesAt(c, { SmPoint3d(0, 25, 0) }); check(SmApiFilletEdges(c, e2, 3.0, 1, 1, 1.0), "fillet 2"); return c; } },
    { "fillet, name the round 90, hole through the round", [] { SmBrep* c = box(0, 0, 0, 50, 50, 50, 0); auto e = edgesAt(c, { SmPoint3d(25, 0, 0) });
        check(SmApiFilletEdges(c, e, 5.0, 1, 1, 1.0), "fillet"); SmTArray<SmFace*> fs; check(SmApiGetFaces(c, fs), "get_faces");
        for (ULONG i = 0; i < fs.GetSize(); i++) if (!nameOf(fs[i])) setName(fs[i], 90);
        SmBrep* h = cyl(25, 2, -5, 1, 20, 10); return boolean(c, h, SM_BO_DIFFERENCE); } },
    { "fillet after union (boss on plate, concave r2)", [] { SmBrep* b = boolean(box(0, 0, 0, 100, 60, 10, 0), cyl(50, 30, 10, 10, 20, 10), SM_BO_UNION);
        auto e = edgesAt(b, { SmPoint3d(60, 30, 10) }); check(SmApiFilletEdges(b, e, 2.0, 1, 1, 1.0), "fillet"); return b; } },
    { "shell(box, top open, 2 in)", [] { SmBrep* c = box(0, 0, 0, 50, 50, 30, 0); SmBrep* r = shell(c, SmPoint3d(25, 25, 30), -2.0); delete c; return r; } },
    { "shell(cylinder, top open, 2 in)", [] { SmBrep* c = cyl(0, 0, 0, 20, 30, 10); SmBrep* r = shell(c, SmPoint3d(0, 0, 30), -2.0); delete c; return r; } },
    { "shell(filleted box, top open, 2 in)", [] { SmBrep* c = box(0, 0, 0, 50, 50, 30, 0);
        auto e = edgesAt(c, { SmPoint3d(25, 0, 30), SmPoint3d(50, 25, 30), SmPoint3d(25, 50, 30), SmPoint3d(0, 25, 30) });
        check(SmApiFilletEdges(c, e, 5.0, 1, 1, 1.0), "fillet"); SmBrep* r = shell(c, SmPoint3d(25, 25, 30), -2.0); delete c; return r; } },
    { "offset(box, 2 out)", [] { SmBrep* c = box(0, 0, 0, 50, 50, 30, 0); SmBrep* r = nullptr; check(SmApiOffsetBrepFull(c, 2.0, TRUE, TRUE, r), "offset"); delete c; return r; } },
    { "translate + rotate(box)", [] { SmBrep* c = box(0, 0, 0, 50, 50, 50, 0); check(SmApiTranslate(c, SmVector3d(10, 0, 0)), "translate");
        check(SmApiRotate(c, SmVector3d(0, 0, 0), SmVector3d(0, 0, 1), 30.0), "rotate"); return c; } },
    { "turn_to_nurbs(cylinder)", [] { SmBrep* c = cyl(0, 0, 0, 10, 30, 10); check(SmApiTurnToNurbs(c), "turn_to_nurbs"); return c; } },
  };
}

}   // namespace

int main() {
  SmApiCreateContext();
  for (const auto& o : ops()) {
    try { SmBrep* b = o.make(); report(o.name, b); delete b; }
    catch (const Fail& f) { printf("{\"op\":\"%s\",\"fail\":\"%s status %ld\"}\n", o.name, f.what.c_str(), f.status); }
    catch (...) { printf("{\"op\":\"%s\",\"fail\":\"exception\"}\n", o.name); }
    fflush(stdout);
  }
  return 0;
}
