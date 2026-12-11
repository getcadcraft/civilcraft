# SPDX-License-Identifier: Apache-2.0
"""oda-fixture.py — put cc-acis' hand-made SAT (tools/acis/fixtures.mjs, written out by oda-fixture.sh) into the
3DSOLIDs of one R2000 DXF, one solid per file, so the ODA File Converter (a black box) can read and re-save them.

    python -I oda-fixture.py sat-dir dxf-dir
    python -I oda-fixture.py sat-dir out.dxf --one     all of them in one drawing (millimetres), each on its own layer
                                                       named after its file, colours 1, 2, 3 … (make-showcase.mjs)
"""
import os
import sys

import ezdxf


def main(src, out):
    os.makedirs(out, exist_ok=True)
    for name in sorted(os.listdir(src)):
        if not name.endswith('.sat'):
            continue
        with open(os.path.join(src, name), encoding='latin-1') as f:
            lines = [l.rstrip('\n') for l in f if l.strip()]
        doc = ezdxf.new('R2000')
        msp = doc.modelspace()
        # a REGION must be flat (the converter drops a curved one): the spline sheet goes in as a BODY
        e = msp.add_region() if name.startswith('region') else msp.add_body() if name.startswith('splinePatch') else msp.add_3dsolid()
        e.sat = lines
        doc.saveas(os.path.join(out, name[:-4] + '.dxf'))


def one(src, out):
    doc = ezdxf.new('R2000')
    doc.header['$INSUNITS'] = 4
    msp = doc.modelspace()
    for k, name in enumerate(sorted(n for n in os.listdir(src) if n.endswith('.sat'))):
        with open(os.path.join(src, name), encoding='latin-1') as f:
            lines = [l.rstrip('\n') for l in f if l.strip()]
        layer = name[:-4].split('-', 1)[-1]
        doc.layers.add(layer, color=k % 6 + 1)
        e = msp.add_3dsolid(dxfattribs={'layer': layer})
        e.sat = lines
    doc.saveas(out)


if __name__ == '__main__':
    if len(sys.argv) > 3 and sys.argv[3] == '--one':
        one(sys.argv[1], sys.argv[2])
    else:
        main(sys.argv[1], sys.argv[2])
