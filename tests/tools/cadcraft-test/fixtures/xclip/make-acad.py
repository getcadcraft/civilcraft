# SPDX-License-Identifier: Apache-2.0
"""make-acad.py — FX.782 fixture: clips stored the way AutoCAD stores them (xclip-acad.dxf; the ODA File Converter saved
xclip-acad-2000.dwg and xclip-acad-2018.dwg from it, as make-dwg.sh does for xclip.dxf). Every clip is the block rectangle
(10, 10)-(60, 60): boundary points in the clip's own space, the reference's inverse matrix, and the clip transform
(world -> clip space). Run: python make-acad.py xclip-acad.dxf"""
import math, sys, ezdxf, ezdxf.xclip as X
from ezdxf.math import Matrix44
doc = ezdxf.new('R2018')
blk = doc.blocks.new('PLAN')
blk.add_lwpolyline([(0, 0), (100, 0), (100, 100), (0, 100)], close=True)
blk.add_line((0, 50), (100, 50))
blk.add_circle((50, 50), 30)
blk.add_attdef('TAG', (5, 5), dxfattribs={'height': 4})
msp = doc.modelspace()
RECT = [(10, 10), (60, 10), (60, 60), (10, 60)]
def acad(ref, T=None, two=False, off=False, base=None):
    """As AutoCAD stores it: points in the clip's own space, the reference's inverse matrix, the clip transform."""
    c = X.XClip(ref); c.set_block_clipping_path(RECT)
    sf = c.get_spatial_filter(); m = ref.matrix44()
    if base: m = Matrix44.translate(-base[0], -base[1], 0) @ m
    inv = m.copy(); inv.inverse()
    T = T or Matrix44()
    src = [RECT[0], RECT[2]] if two else RECT
    sf.set_boundary_vertices([T.transform(m.transform((x, y, 0))) for x, y in src])
    sf.set_inverse_insert_matrix(inv); sf.set_transform_matrix(T)
    if off: sf.dxf.is_clipping_enabled = 0
# A world clip on a moved, scaled, turned reference (4 points)
acad(msp.add_blockref('PLAN', (1000, 500), dxfattribs={'xscale': 2, 'yscale': 2, 'rotation': 30}))
# B a rectangle (2 points) drawn in a UCS turned with the reference: the clip transform is world → that UCS
acad(msp.add_blockref('PLAN', (2000, 500), dxfattribs={'xscale': 2, 'yscale': 2, 'rotation': 30}), T=Matrix44.z_rotate(math.radians(-30)), two=True)
# C a UCS moved and turned
acad(msp.add_blockref('PLAN', (3000, 500), dxfattribs={'rotation': 45}), T=Matrix44.z_rotate(math.radians(-45)) @ Matrix44.translate(-77, 31, 0), two=True)
# D with attributes
r = msp.add_blockref('PLAN', (4000, 500)); r.add_auto_attribs({'TAG': 'HELLO'}); acad(r, two=True)
# E an array reference (MINSERT)
acad(msp.add_blockref('PLAN', (5000, 500), dxfattribs={'column_count': 2, 'row_count': 2, 'column_spacing': 150, 'row_spacing': 150}))
# F clip switched off
acad(msp.add_blockref('PLAN', (6000, 500)), off=True)
# G mirrored reference
acad(msp.add_blockref('PLAN', (7000, 500), dxfattribs={'xscale': -1}), two=True)
# H nested: a clipped reference inside another block
outer = doc.blocks.new('OUTER'); acad(outer.add_blockref('PLAN', (200, 0), dxfattribs={'rotation': 90})); msp.add_blockref('OUTER', (8000, 500))
# I on a sheet
acad(doc.layouts.get('Layout1').add_blockref('PLAN', (50, 50), dxfattribs={'xscale': 0.5, 'yscale': 0.5}))
# J a reference mirrored the AutoCAD way (extrusion 0,0,-1)
acad(msp.add_blockref('PLAN', (-9000, 500), dxfattribs={'extrusion': (0, 0, -1), 'rotation': 20}))
# K a block with a base point
b2 = doc.blocks.new('BASED', base_point=(40, 40)); b2.add_lwpolyline([(0, 0), (100, 0), (100, 100), (0, 100)], close=True); b2.add_line((0, 0), (100, 100))
acad(msp.add_blockref('BASED', (10000, 500), dxfattribs={'rotation': 30}), base=(40, 40))
doc.saveas(sys.argv[1])
