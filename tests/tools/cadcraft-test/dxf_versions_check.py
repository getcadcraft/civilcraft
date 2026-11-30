# dxf_versions_check.py — bin/test-cmp-dxf.mjs: ezdxf (a strict, independent reader) opens each DXF given and audits it.
#   python dxf_versions_check.py file.dxf ...   → one JSON object { path: { opened, version, model, auditErrors, auditMessages, texts, gradients, xrecords, tolerances } }
import sys, json
import ezdxf

out = {}
for f in sys.argv[1:]:
    r = {'opened': False}
    try:
        doc = ezdxf.readfile(f)
        aud = doc.audit()
        ms = doc.modelspace()
        types = [e.dxftype() for e in ms]
        texts = [e.dxf.text for e in ms if e.dxftype() == 'TEXT']
        grads = 0
        for e in ms:
            if e.dxftype() == 'HATCH' and getattr(e, 'gradient', None) is not None:
                grads += 1
        xr = sum(1 for o in doc.objects if o.dxftype() == 'XRECORD')
        r.update(opened=True, version=doc.acad_release and doc.dxfversion, model=len(types), auditErrors=len(aud.errors),
                 auditMessages=[str(e.message)[:160] for e in aud.errors[:5]], texts=texts, gradients=grads,
                 xrecords=xr, tolerances=sum(1 for t in types if t == 'TOLERANCE') + sum(1 for b in doc.blocks for e in b if e.dxftype() == 'TOLERANCE') + sum(1 for l in doc.layouts for e in l if e.dxftype() == 'TOLERANCE'))
    except Exception as ex:
        r['error'] = str(ex)[:300]
    out[f] = r
print(json.dumps(out))
