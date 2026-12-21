// SPDX-License-Identifier: Apache-2.0
// bind_heal.cpp — CadCraft's binding to NVIDIA SMLib's own repair call (SmApiHealBrep: the kernel's healer sequence). Ours (Apache-2.0).
// heal(handle, optsJson): the repair runs on a COPY of the body; on success the copy is a new handle (the input is untouched), on
// failure the copy is freed and the kernel's status comes back as krn.err.failed. The repair takes no tolerance (it works inside the
// body's own tolerance model), so none is accepted or made up. valid(handle) and freeEdges(handle) read the body as it is.
#include "smlib_bind.h"

#include <SmApiHeal.h>

namespace krn {

namespace {
/// Edges that border fewer than two faces (an open seam), seams of one face (both sides the same face) not counted.
long freeEdgeCount(SmBrep* b) {
  SmTArray<SmEdge*> es; check(SmApiGetEdges(b, es), "get_edges");
  long n = 0;
  for (ULONG i = 0; i < es.GetSize(); i++) { SmTArray<SmFace*> ef; es[i]->GetFaces(ef); if (ef.GetSize() < 2) n++; }
  return n;
}
bool manifold(SmBrep* b) { SmBoolean s = FALSE; if (SmApiBrepIsManifoldSolid(b, s) != SM_SUCCESS) return false; return s == TRUE; }
std::string readBack(SmBrep* b) {
  long fe = freeEdgeCount(b); bool m = manifold(b);
  Json j; j.key("freeEdges").i(fe).comma().key("manifold").raw(m ? "true" : "false").comma().key("valid").raw(m && fe == 0 ? "true" : "false");
  return j.s;
}
}

std::string opValid(int h) { return runJson([&] { return readBack(get(h)); }); }
std::string opFreeEdges(int h) { return runJson([&] { Json j; j.key("freeEdges").i(freeEdgeCount(get(h))); return j.s; }); }

std::string opHeal(int h) {
  return runJson([&] {
    SmBrep* src = get(h);
    std::string before = readBack(src), statsBefore = statsJson(src);
    SmBrep* c = copyOf(src);
    SmApiStatus st = SmApiHealBrep(c);
    if (st != SM_SUCCESS) { delete c; throw Fail{ "krn.err.failed", (long)st, "heal" }; }
    std::string after = readBack(c), statsAfter = statsJson(c);
    int nh = put(c);
    Json j; j.key("solid").i(nh).comma().key("status").i((long)st).comma().key("before").raw("{").raw(before).raw(",\"stats\":{").raw(statsBefore).raw("}}")
      .comma().key("after").raw("{").raw(after).raw(",\"stats\":{").raw(statsAfter).raw("}}");
    return j.s;
  });
}

}   // namespace krn
