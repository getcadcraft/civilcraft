// SPDX-License-Identifier: Apache-2.0
// smlib_bind.h — shared pieces of CadCraft's binding to NVIDIA SMLib (KRN.1 phase 4). Ours (Apache-2.0); it calls SMLib through its
// public headers and copies none of its algorithms. Rule of the boundary: only plain data crosses (numbers, strings, typed arrays,
// JSON text); a solid is an integer handle; C++ objects never leave the module and every handle is freed by `dispose`.
#pragma once

#include <SmApiBrep.h>
#include <SmApiCurves.h>
#include <SmApiFillets.h>
#include <SmApiGeneral.h>
#include <SmApiPolygons.h>
#include <SmApiPrimitives.h>
#include <SmApiQueries.h>
#include <SmApiSurfaces.h>
#include <SmApiTessellationParams.h>
#include <SmApiTrimmedSurfaces.h>
#include <SmAttribute.h>
#include <SmAxis2Placement.h>
#include <SmBSplineCurve.h>
#include <SmBSplineSurface.h>
#include <SmBrep.h>
#include <SmCircle.h>
#include <SmCone.h>
#include <SmContext.h>
#include <SmCylinder.h>
#include <SmEdge.h>
#include <SmEllipse.h>
#include <SmFace.h>
#include <SmFaceuse.h>
#include <SmLine.h>
#include <SmMessages.h>
#include <SmPlane.h>
#include <SmPoly.h>
#include <SmRegion.h>
#include <SmSphere.h>
#include <SmSurface.h>
#include <SmTorus.h>
#include <SmVector3d.h>
#include <SmVertex.h>

#include <emscripten/bind.h>
#include <emscripten/val.h>

#include <cmath>
#include <cstdio>
#include <functional>
#include <string>
#include <unordered_map>
#include <vector>

namespace krn {

using emscripten::val;

const double PI = 3.14159265358979323846;
const double DEG = 180.0 / PI;

/// A refusal: `code` is a neutral key (krn.err.*), `status` SMLib's own status when it came from the kernel (0 otherwise).
struct Fail { std::string code; long status; std::string where; };
inline void check(SmApiStatus s, const char* where, const char* code = "krn.err.kernel") { if (s != SM_SUCCESS) throw Fail{ code, (long)s, where }; }
[[noreturn]] inline void refuse(const char* code, const char* where = "") { throw Fail{ code, 0, where }; }

struct V3 { double x, y, z; };
inline V3 operator+(V3 a, V3 b) { return { a.x + b.x, a.y + b.y, a.z + b.z }; }
inline V3 operator-(V3 a, V3 b) { return { a.x - b.x, a.y - b.y, a.z - b.z }; }
inline V3 operator*(V3 a, double s) { return { a.x * s, a.y * s, a.z * s }; }
inline double dot(V3 a, V3 b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
inline V3 cross(V3 a, V3 b) { return { a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x }; }
inline double len(V3 a) { return std::sqrt(dot(a, a)); }
inline V3 unit(V3 a) { double l = len(a); if (!(l > 0)) refuse("krn.err.zero_vector"); return a * (1 / l); }
inline V3 from(const SmVector3d& p) { return { p.x, p.y, p.z }; }
inline SmVector3d sm(V3 p) { return SmVector3d(p.x, p.y, p.z); }
/// A unit vector perpendicular to the unit vector d, chosen the same way every time (from the world axis d leans on least).
inline V3 perp(V3 d) {
  double ax = std::fabs(d.x), ay = std::fabs(d.y), az = std::fabs(d.z);
  V3 h = ax <= ay && ax <= az ? V3{ 1, 0, 0 } : (ay <= az ? V3{ 0, 1, 0 } : V3{ 0, 0, 1 });
  return unit(h - d * dot(h, d));
}

// --- plain data in (emscripten::val), checked
double num(const val& v, const char* where);
V3 vec3(const val& v, const char* where);
std::vector<double> nums(const val& v, const char* where);
bool has(const val& o, const char* key);

// --- JSON out
struct Json {
  std::string s;
  Json& raw(const std::string& t) { s += t; return *this; }
  Json& key(const char* k) { s += '"'; s += k; s += "\":"; return *this; }
  Json& n(double v) { char b[40]; if (std::isfinite(v)) snprintf(b, sizeof b, "%.17g", v); else snprintf(b, sizeof b, "null"); s += b; return *this; }
  Json& i(long v) { s += std::to_string(v); return *this; }
  Json& str(const std::string& t);
  Json& v3(V3 p) { s += '['; n(p.x); s += ','; n(p.y); s += ','; n(p.z); s += ']'; return *this; }
  Json& comma() { s += ','; return *this; }
};

// --- handles and names (bind_core.cpp)
int put(SmBrep* b);
SmBrep* get(int h);
long intern(const std::string& name);
const std::string& nameText(long id);
void setName(SmFace* f, const std::string& name);
long nameIdOf(const SmFace* f);
std::string nameOf(const SmFace* f);
const SmContext& ctx();
void faces(SmBrep* b, SmTArray<SmFace*>& out);
V3 insidePoint(const SmFace* f);
SmBrep* copyOf(const SmBrep* b);
std::string runJson(const std::function<std::string()>& f);   // one exported call: clears the trace, turns a Fail into JSON
std::string tagOf(const std::string& tag, const std::string& rest);
double distToFace(SmFace* f, V3 p);
std::string solidJson(int h);
std::vector<std::string> traceCopy();     // the kernel's error trail so far in this call
void canon(SmBrep*& b);                 // the kernel's own recognition of analytic surfaces and lines (see bind_core.cpp)

// --- curves from plain data (bind_make.cpp)
SmCurve* curveFrom(const val& c);
struct Curves { SmTArray<SmCurve*> a; ~Curves() { for (ULONG i = 0; i < a.GetSize(); i++) delete a[i]; } };
void curvesFrom(const val& list, Curves& out);

// --- topology as JSON (bind_topo.cpp)
std::string topologyJson(SmBrep* b, bool measures);
std::string surfaceJson(const SmFace* f, int& out);
std::string statsJson(SmBrep* b);

}   // namespace krn
