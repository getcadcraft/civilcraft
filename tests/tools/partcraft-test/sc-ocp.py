# sc-ocp.py: exact numbers of STEP files from native OpenCascade 7.9 (cadquery-ocp, LGPL, test-only), for test-ors4-sc.mjs.
import sys, json
from OCP.STEPControl import STEPControl_Reader
from OCP.BRepCheck import BRepCheck_Analyzer
from OCP.GProp import GProp_GProps
from OCP.BRepGProp import BRepGProp
from OCP.TopAbs import TopAbs_SOLID, TopAbs_FACE
from OCP.TopTools import TopTools_IndexedMapOfShape
from OCP.TopExp import TopExp
from OCP.Bnd import Bnd_Box
from OCP.BRepBndLib import BRepBndLib
out = []
for f in sys.argv[1:]:
    r = STEPControl_Reader()
    if r.ReadFile(f) != 1:
        out.append({'read': False}); continue
    r.TransferRoots()
    sh = r.OneShape()
    g = GProp_GProps(); BRepGProp.VolumeProperties_s(sh, g, 1e-9, False, False)
    a = GProp_GProps(); BRepGProp.SurfaceProperties_s(sh, a, 1e-9, False)
    fm = TopTools_IndexedMapOfShape(); TopExp.MapShapes_s(sh, TopAbs_FACE, fm)
    sm = TopTools_IndexedMapOfShape(); TopExp.MapShapes_s(sh, TopAbs_SOLID, sm)
    b = Bnd_Box(); BRepBndLib.AddOptimal_s(sh, b, False, False)
    out.append({'read': True, 'valid': bool(BRepCheck_Analyzer(sh).IsValid()), 'solids': sm.Extent(), 'faces': fm.Extent(), 'volume': g.Mass(), 'area': a.Mass(), 'bbox': list(b.Get())})
print(json.dumps(out))
