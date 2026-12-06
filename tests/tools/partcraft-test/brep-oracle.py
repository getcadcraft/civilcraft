#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
"""
brep-oracle.py — OpenCASCADE (cadquery-ocp, tools/partcraft-test/venv) as a black-box oracle for MW.3 (the .brep reader and writer
in public_html/assets/apps/partcraft/dev/brep-file/). Test-only, never shipped: OpenCASCADE is LGPL and PartCraft is Apache 2.0.

  brep-oracle.py make <dir>          write one .brep per sample shape (and <name>.json: the oracle's volume, area, bounding box, counts)
  brep-oracle.py check <file>...     read each .brep (the ones OUR writer made): valid (BRepCheck_Analyzer), solids, shells, faces, volume,
                                     area, bounding box, face surface types; prints a JSON list on stdout
"""
import sys, json, os, math
from OCP.BRepPrimAPI import BRepPrimAPI_MakeBox, BRepPrimAPI_MakeCylinder, BRepPrimAPI_MakeSphere, BRepPrimAPI_MakeTorus, BRepPrimAPI_MakeCone, BRepPrimAPI_MakePrism, BRepPrimAPI_MakeRevol
from OCP.BRepAlgoAPI import BRepAlgoAPI_Cut, BRepAlgoAPI_Fuse
from OCP.BRepFilletAPI import BRepFilletAPI_MakeFillet
from OCP.BRepOffsetAPI import BRepOffsetAPI_ThruSections
from OCP.BRepBuilderAPI import BRepBuilderAPI_MakeEdge, BRepBuilderAPI_MakeWire, BRepBuilderAPI_MakeFace, BRepBuilderAPI_Transform
from OCP.BRepTools import BRepTools
from OCP.BRepMesh import BRepMesh_IncrementalMesh
from OCP.BRep import BRep_Builder
from OCP.TopoDS import TopoDS, TopoDS_Compound
from OCP.TopExp import TopExp_Explorer
from OCP.TopAbs import TopAbs_EDGE, TopAbs_FACE, TopAbs_SOLID, TopAbs_SHELL
from OCP.TopLoc import TopLoc_Location
from OCP.gp import gp_Pnt, gp_Dir, gp_Vec, gp_Ax2, gp_Ax1, gp_Trsf, gp_Circ, gp_Elips
from OCP.GProp import GProp_GProps
from OCP.BRepGProp import BRepGProp
from OCP.Bnd import Bnd_Box
from OCP.BRepBndLib import BRepBndLib
from OCP.BRepCheck import BRepCheck_Analyzer
from OCP.BRepAdaptor import BRepAdaptor_Surface
from OCP.GeomAbs import GeomAbs_Plane, GeomAbs_Cylinder, GeomAbs_Cone, GeomAbs_Sphere, GeomAbs_Torus, GeomAbs_BSplineSurface, GeomAbs_BezierSurface, GeomAbs_SurfaceOfRevolution, GeomAbs_SurfaceOfExtrusion
from OCP.TColgp import TColgp_Array1OfPnt, TColgp_HArray1OfPnt
from OCP.GeomAPI import GeomAPI_PointsToBSpline, GeomAPI_Interpolate
from OCP.GeomAbs import GeomAbs_C2
from OCP.Geom import Geom_BSplineCurve

SURF = {GeomAbs_Plane: 'plane', GeomAbs_Cylinder: 'cylinder', GeomAbs_Cone: 'cone', GeomAbs_Sphere: 'sphere', GeomAbs_Torus: 'torus',
        GeomAbs_BSplineSurface: 'bspline', GeomAbs_BezierSurface: 'bezier', GeomAbs_SurfaceOfRevolution: 'revolution', GeomAbs_SurfaceOfExtrusion: 'extrusion'}

def props(sh):
    g = GProp_GProps(); BRepGProp.VolumeProperties_s(sh, g)
    a = GProp_GProps(); BRepGProp.SurfaceProperties_s(sh, a)
    b = Bnd_Box(); BRepBndLib.AddOptimal_s(sh, b, False, False)
    lo = b.CornerMin(); hi = b.CornerMax()
    return {'volume': g.Mass(), 'area': a.Mass(), 'bbox': [lo.X(), lo.Y(), lo.Z(), hi.X(), hi.Y(), hi.Z()]}

def count(sh, kind):
    n = 0; seen = set(); ex = TopExp_Explorer(sh, kind)
    while ex.More():
        h = ex.Current().__hash__()
        n += 1; ex.Next()
    return n

def surf_types(sh):
    out = {}; ex = TopExp_Explorer(sh, TopAbs_FACE)
    while ex.More():
        f = TopoDS.Face_s(ex.Current()); t = SURF.get(BRepAdaptor_Surface(f).GetType(), 'other'); out[t] = out.get(t, 0) + 1; ex.Next()
    return out

def info(sh):
    d = props(sh)
    d['faces'] = count(sh, TopAbs_FACE); d['solids'] = count(sh, TopAbs_SOLID); d['shells'] = count(sh, TopAbs_SHELL); d['surfaces'] = surf_types(sh)
    d['valid'] = bool(BRepCheck_Analyzer(sh).IsValid())
    return d

def move(sh, x, y, z, ang=0.0):
    t = gp_Trsf(); t.SetRotation(gp_Ax1(gp_Pnt(0, 0, 0), gp_Dir(0, 0, 1)), ang)
    t2 = gp_Trsf(); t2.SetTranslation(gp_Vec(x, y, z))
    t2.Multiply(t)
    return sh.Moved(TopLoc_Location(t2))

def samples():
    S = {}
    S['box'] = BRepPrimAPI_MakeBox(10, 20, 30).Shape()
    S['cylinder'] = BRepPrimAPI_MakeCylinder(5, 20).Shape()
    S['cyl_hole'] = BRepAlgoAPI_Cut(BRepPrimAPI_MakeCylinder(10, 15).Shape(), move(BRepPrimAPI_MakeCylinder(4, 15).Shape(), 2, 1, 0)).Shape()
    S['box_hole'] = BRepAlgoAPI_Cut(BRepPrimAPI_MakeBox(40, 30, 10).Shape(), move(BRepPrimAPI_MakeCylinder(6, 10).Shape(), 20, 15, 0)).Shape()
    S['sphere'] = BRepPrimAPI_MakeSphere(7).Shape()
    S['torus'] = BRepPrimAPI_MakeTorus(10, 3).Shape()
    S['cone'] = BRepPrimAPI_MakeCone(6, 2, 10).Shape()
    S['cone_apex'] = BRepPrimAPI_MakeCone(5, 0, 12).Shape()
    # a filleted box: edge fillets (cylinders) and the corner blends between them
    b = BRepPrimAPI_MakeBox(20, 20, 10).Shape(); fb = BRepFilletAPI_MakeFillet(b); ex = TopExp_Explorer(b, TopAbs_EDGE); n = 0
    while ex.More() and n < 6:
        fb.Add(2, TopoDS.Edge_s(ex.Current())); ex.Next(); n += 1
    S['fillet_box'] = fb.Shape()
    # a loft between a circle and an ellipse: B-spline faces
    def wire_of(edge): return BRepBuilderAPI_MakeWire(edge).Wire()
    c1 = BRepBuilderAPI_MakeEdge(gp_Circ(gp_Ax2(gp_Pnt(0, 0, 0), gp_Dir(0, 0, 1)), 8)).Edge()
    e2 = BRepBuilderAPI_MakeEdge(gp_Elips(gp_Ax2(gp_Pnt(2, 0, 20), gp_Dir(0, 0, 1)), 6, 4)).Edge()
    ts = BRepOffsetAPI_ThruSections(True, False); ts.AddWire(wire_of(c1)); ts.AddWire(wire_of(e2)); ts.Build()
    S['loft'] = ts.Shape()
    # a prism of a closed B-spline profile: surface of extrusion on a (periodic) B-spline curve
    pts = TColgp_HArray1OfPnt(1, 6)
    for i, (x, y) in enumerate([(0, 0), (10, -2), (16, 6), (10, 14), (0, 16), (-6, 8)]): pts.SetValue(i + 1, gp_Pnt(x, y, 0))
    ip = GeomAPI_Interpolate(pts, True, 1e-6); ip.Perform()
    ed = BRepBuilderAPI_MakeEdge(ip.Curve()).Edge()
    fc = BRepBuilderAPI_MakeFace(BRepBuilderAPI_MakeWire(ed).Wire()).Face()
    S['spline_prism'] = BRepPrimAPI_MakePrism(fc, gp_Vec(0, 0, 9)).Shape()
    # a revolved B-spline profile: surface of revolution
    pp = TColgp_Array1OfPnt(1, 5)
    for i, (x, z) in enumerate([(0, 0), (6, 2), (9, 8), (5, 14), (0, 16)]): pp.SetValue(i + 1, gp_Pnt(x, 0, z))
    bs = GeomAPI_PointsToBSpline(pp, 3, 5).Curve()
    prof = BRepBuilderAPI_MakeWire(BRepBuilderAPI_MakeEdge(bs).Edge(), BRepBuilderAPI_MakeEdge(gp_Pnt(0, 0, 16), gp_Pnt(0, 0, 0)).Edge()).Wire()
    pf = BRepBuilderAPI_MakeFace(prof).Face()
    S['revolved'] = BRepPrimAPI_MakeRevol(pf, gp_Ax1(gp_Pnt(0, 0, 0), gp_Dir(0, 0, 1))).Shape()
    # a solid with a closed void
    outer = BRepPrimAPI_MakeBox(30, 30, 30).Shape(); inner = move(BRepPrimAPI_MakeBox(10, 10, 10).Shape(), 10, 10, 10)
    S['box_void'] = BRepAlgoAPI_Cut(outer, inner).Shape()
    # a compound of placed copies (locations) and a fused pair
    bx = BRepPrimAPI_MakeBox(10, 10, 5).Shape(); cm = BRep_Builder(); comp = TopoDS_Compound(); cm.MakeCompound(comp)
    cm.Add(comp, bx); cm.Add(comp, move(bx, 30, 0, 0, 0.5)); cm.Add(comp, move(BRepPrimAPI_MakeCylinder(3, 8).Shape(), 0, 30, 0, 1.0))
    S['compound'] = comp
    # the same shapes with their triangulations (the file then holds Polygon3D / PolygonOnTriangulations / Triangulations records)
    mb = BRepPrimAPI_MakeBox(2, 3, 4).Shape(); BRepMesh_IncrementalMesh(mb, 0.5, False, 0.5, False); S['box_meshed'] = mb
    mc = BRepPrimAPI_MakeCylinder(5, 10).Shape(); BRepMesh_IncrementalMesh(mc, 0.5, False, 0.5, False); S['cylinder_meshed'] = mc
    S['fused'] = BRepAlgoAPI_Fuse(BRepPrimAPI_MakeBox(20, 20, 10).Shape(), move(BRepPrimAPI_MakeCylinder(5, 25).Shape(), 10, 10, 0)).Shape()
    return S

if __name__ == '__main__':
    cmd = sys.argv[1]
    if cmd == 'make':
        out = sys.argv[2]; os.makedirs(out, exist_ok=True)
        for name, sh in samples().items():
            BRepTools.Write_s(sh, os.path.join(out, name + '.brep'))
            json.dump(info(sh), open(os.path.join(out, name + '.json'), 'w'), indent=1)
            print(name, file=sys.stderr)
    elif cmd == 'check':
        res = []
        for f in sys.argv[2:]:
            from OCP.TopoDS import TopoDS_Shape
            sh = TopoDS_Shape()
            ok = BRep_Builder()
            try:
                if not BRepTools.Read_s(sh, f, ok): res.append({'file': f, 'read': False}); continue
            except Exception as e:
                res.append({'file': f, 'read': False, 'error': str(e)}); continue
            d = info(sh); d['file'] = f; d['read'] = True; res.append(d)
        print(json.dumps(res))

def diag(f):
    """What BRepCheck finds wrong: the kind of each invalid sub-shape and the check statuses (a debugging aid for the tests)."""
    from OCP.TopoDS import TopoDS_Shape
    from OCP.TopAbs import TopAbs_VERTEX, TopAbs_WIRE
    sh = TopoDS_Shape(); BRepTools.Read_s(sh, f, BRep_Builder())
    a = BRepCheck_Analyzer(sh)
    out = []
    for kind, nm in ((TopAbs_VERTEX, 'vertex'), (TopAbs_EDGE, 'edge'), (TopAbs_WIRE, 'wire'), (TopAbs_FACE, 'face'), (TopAbs_SHELL, 'shell'), (TopAbs_SOLID, 'solid')):
        ex = TopExp_Explorer(sh, kind); i = 0
        while ex.More():
            s = ex.Current()
            if not a.IsValid(s):
                r = a.Result(s)
                st = []
                try:
                    for x in r.Status(): st.append(str(x).split('.')[-1])
                except Exception as e: st.append('?')
                out.append((nm, i, st))
            i += 1; ex.Next()
    return out

if __name__ == '__main__' and sys.argv[1] == 'diag':
    for f in sys.argv[2:]:
        for d in diag(f)[:40]: print(f, d)
