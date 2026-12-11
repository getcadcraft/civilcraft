# SPDX-License-Identifier: Apache-2.0
"""MW.46 test: add recesses to an IFC the way another program would (IfcOpenShell), without CadCraft_Niche.
usage: niche_foreign.py in.ifc out.ifc
The first wall must run from the origin along +x, 150 thick. Lengths below are mm.
  A  500 x 250 x 70, sill 900, from 700 along, left face: a rectangle profile pushed into the face (not upward)
  B  400 x 600 x 50, sill 300, from 2500, right face: a polyline profile pushed upward, placed on its own (not on the wall)
  C  a three-cornered prism (not a box)    D  a box turned 10 degrees    (both must stay what they were)
"""
import math
import sys
import ifcopenshell
import ifcopenshell.guid
import ifcopenshell.util.placement
import ifcopenshell.util.unit

f = ifcopenshell.open(sys.argv[1])
k = 0.001 / ifcopenshell.util.unit.calculate_unit_scale(f)   # file units per mm
wall = (f.by_type('IfcWall'))[0]
body = next(c for c in f.by_type('IfcGeometricRepresentationSubContext') if c.ContextIdentifier == 'Body')
zdir = f.createIfcDirection((0.0, 0.0, 1.0))   # shared on purpose, as exporters do


def pt(*v):
    return f.createIfcCartesianPoint([float(x) * k for x in v])


def place(rel, xyz):
    return f.createIfcLocalPlacement(rel, f.createIfcAxis2Placement3D(pt(*xyz), None, None))


def recess(name, placement, solid):
    rep = f.createIfcShapeRepresentation(body, 'Body', 'SweptSolid', [solid])
    op = f.createIfcOpeningElement(ifcopenshell.guid.new(), wall.OwnerHistory, name, None, None, placement,
                                   f.createIfcProductDefinitionShape(None, None, [rep]), None, 'RECESS')
    f.createIfcRelVoidsElement(ifcopenshell.guid.new(), wall.OwnerHistory, None, None, wall, op)


def prism(points, height, direction=zdir):
    line = f.createIfcPolyline([pt(*p) for p in points + [points[0]]])
    return f.createIfcExtrudedAreaSolid(f.createIfcArbitraryClosedProfileDef('AREA', None, line), None, direction, height * k)


# A: the profile lies in the face (its x along the wall, its y up) and is pushed 80 into the wall from 10 in front of it
prof = f.createIfcRectangleProfileDef('AREA', None, f.createIfcAxis2Placement2D(pt(250, 125), None), 500 * k, 250 * k)
pos = f.createIfcAxis2Placement3D(pt(0, 85, 0), f.createIfcDirection((0.0, -1.0, 0.0)), f.createIfcDirection((1.0, 0.0, 0.0)))
recess('A', place(wall.ObjectPlacement, (700, 0, 900)), f.createIfcExtrudedAreaSolid(prof, pos, zdir, 80 * k))
# B: placed in world terms (the wall stands at the origin on the ground level)
z0 = ifcopenshell.util.placement.get_local_placement(wall.ObjectPlacement)[2][3] / k
recess('B', place(None, (2500, 0, z0 + 300)), prism([(0, -85), (400, -85), (400, -25), (0, -25)], 600))
recess('C', place(wall.ObjectPlacement, (1500, 0, 1800)), prism([(0, 0), (300, 0), (150, 75)], 200))
a = math.radians(10)
corners = [(0, 0), (300, 0), (300, 100), (0, 100)]
turned = [(x * math.cos(a) - y * math.sin(a), x * math.sin(a) + y * math.cos(a)) for x, y in corners]
recess('D', place(wall.ObjectPlacement, (3400, 0, 1800)), prism(turned, 200))
f.write(sys.argv[2])
