<!-- SPDX-License-Identifier: Apache-2.0 -->
# Freeform surfaces (NURBS)

*Draft for ModelCraft and PartCraft help (0.8 SU.747b, session `nurbs`). Each app's owner copies it into the app's help folder when the
Surfaces tools are mounted, and adjusts the menu names.*

The Surfaces tools make smooth curves and surfaces of the kind used for car bodies, product shells and boat hulls: NURBS, the same maths
other surface modellers use. Everything is measured on the exact surfaces, never on the triangles you see.

## Curves

- **Curve through points** passes through every point you click. **Curve by control points** follows a cage of points instead.
- **Insert knot**, **Raise degree** and **Lower degree** change how a curve is described without moving it (lowering refuses when the
  curve would move more than the tolerance). **Rebuild curve** gives it a new number of control points and says how far it moved.
- **Match curve** makes one curve's end meet another's with G0 (touching), G1 (same direction) or G2 (same curvature too).
  **Blend curve** adds a new curve between two ends, G1 or G2.

## Curve from formulas (0.14, in the lab)

**Curve from formulas** draws a 3D curve from the maths of it: type x(t), y(t) and z(t), the range of t and, if you like, named numbers, and the curve appears, ready to sweep along or loft through.

- Each box is a formula of **t**. Operators: `+ - * / ^` and brackets. Known: `pi`, `e`, your named numbers, and the functions `sin cos tan asin acos atan atan2 sqrt abs exp ln log min max`. **Angles are in radians.** Write decimals with a point; a comma separates the arguments of a function (`atan2(y, x)`). The range boxes take formulas too (`6*pi`).
- **Named numbers** are typed as `r = 30; k = 2` and may be used in all three boxes. Change one and run again: the curve is rebuilt in place.
- While you type, a preview line (after a short pause) says how many samples were checked, how many control points the curve needs and the largest distance between the curve and your formulas. The curve is refused if that distance would be over the **Tolerance** (default 0.01 mm).
- A formula that has no finite value somewhere in the range (such as `1/t` through 0), or that jumps, is refused with a message that names the value of t. Shorten the range to leave the gap out.
- A curve that ends where it starts comes out closed, with no gap.
- The curve keeps its formulas and its range, and they are saved in the file. **Double click** the curve in the list (or press **Edit formulas**) to open the boxes again.
- Example, a spring whose pitch grows: x = `20*cos(t)`, y = `20*sin(t)`, z = `2*t + 0.05*t^2`, t from `0` to `6*pi`. It starts at (20, 0, 0) and rises 55.46 mm. Draw a small circle at the start, square to the curve, and use **Sweep along one rail** to make the coil.
- A surface made earlier along the curve is **not rebuilt** when you change the curve: run the sweep again. Editing a curve's control points by hand (insert knot, raise degree and so on) turns it into an ordinary curve, and it no longer remembers its formulas.
- Not built: using a part's parameters by name inside the formulas.

## Surfaces

- **Loft** through two or more curves, **Ruled surface** between two, **Extrude curve**, **Revolve curve**.
- **Sweep along one rail** carries a profile along a path without twisting it; **Sweep along two rails** keeps the profile's ends on
  both rails. Sweeps are fitted: the result says how close it stayed to the true sweep.
- **Surface from a curve network** passes through a grid of curves (each one crossing each of the others once).
  **Patch from four edges** fills four curves that meet at their corners. Each edge has its own box, **Edge 1** to **Edge 4** (in the order you picked the curves), set to **Position**, **Tangent** or **Curvature**; the box in focus draws its curve bold in the view. Where a surface lies along an edge and the box says Tangent or Curvature, the patch is matched to it (opposite edges first, then the other pair) and stays linked: if you later change that surface, **Problems** lists the edge with a **Match** fix. The result line gives, edge by edge, what was asked and what was measured (gap, angle, curvature difference); an edge with no surface along it stays at Position and the line says so, and an edge that reached less than asked says that too. Four edges only; curvature on all four at once is not yet checked.
- **Match surface** makes a surface edge meet a neighbour with G0, G1 or G2; **Blend surface** adds a surface between two edges.
- **Offset surface**, **Extend surface** (the surface carries on as it was going), **Rebuild surface**.

## How a loft leaves its ends

In the lab (0.14): a loft through curves can leave its first and last curve in these ways. In the **Loft** card, **Start** and **End** each offer:

- **Free** (the default): no condition, the surface is the one you had before.
- **Square to the section**: the surface leaves straight out of the curve's plane, so a loft from a big circle to a small one becomes a bell instead of a cone. The curve must be flat; if it is not, the card says so.
- **Along a direction**: type the direction (x, y, z); the surface leaves the curve that way.
- **Tangent to a surface** or **Curvature with a surface**: the first curve must be an edge curve of a surface (use **Curve from edges** or **Isocurve** to get one). Pick that surface's edge when the card asks, and the loft runs on from the surface; with Curvature the bend matches as well. The card shows the largest angle, the gap and, for Curvature, the curvature difference, measured on the finished surfaces, and the join is listed in the continuity table.

**Strength** says how far the surface keeps its leaving direction: 1 is as far as the next curve is away, 2 twice that, 0 means Free. Not built: end conditions on the Loft feature of the PartCraft history, a loft that closes to a rounded point, conditions along the sides. Untested: closed lofts and lofts through more than 50 curves.

## Checking the quality

The **Shared edges** table lists every edge two surfaces share, with the gap (mm), the angle between them (°) and the curvature jump
(1/mm), and whether that makes it G0, G1 or G2. An edge that is worse than you asked for appears in **Problems** with a **Match** fix.
**Zebra** stripes and **curvature** colours come from the exact surface: stripes that run on unbroken across an edge mean G1; stripes
that also keep their width mean G2.

G0–G2 are measured, at 33 points per edge. **G3 and "class A" quality are not measured** and are not claimed.

## Trim a surface

The **Trim** group cuts a surface without changing its shape: the surface keeps all its control points, and only the part inside the outline is shown, counted and written. **Trim to a rectangle** and **Trim with a circle** work on a share (0 to 1) of the surface in each direction, so they need no picking in the view; **Trim by a curve** takes a closed curve that lies on the surface (it is projected into the surface, and refused in words when it is open or more than the tolerance away). Tick **Cut a hole** to remove the inside of the outline; leave it off to keep only the inside. A surface can have one kept outline and any number of holes; an outline that crosses another is refused. **Remove the trim** shows the whole surface again. The panel's Undo takes a trim back like any other step.

## Put a curve onto a surface

**Project curve onto surface** throws a curve onto a surface along a direction (X, Y, Z or their opposites, the way the view looks, or three typed numbers) and keeps what lands as a new curve named "Curve on Surface". **Pull curve onto surface** moves every point of the curve to the nearest point of the surface instead, so it does not need a direction. Both leave the curve and the surface as they were.

Pick a curve, then a surface; more curves or surfaces may follow, and every curve is put onto every surface. A curve that only partly lands on the surface gives an open piece that ends on the surface's border; a curve that lands in several places (or on the near and far side of a closed surface) gives one piece for each. Without **Both senses** only the nearest hit in the chosen direction counts; with it every hit along the line counts, in both senses. A part of the surface that was cut away by a trim takes no curve. Where the direction runs along the surface the place is ill-conditioned: the piece stops there and the card says so. The card shows how many pieces were made and the greatest measured distance of the new curves from the surface; a curve that does not reach the surface adds nothing and says so. The new curves can be used like any other: **Trim by a curve**, **Loft**, **Sweep**.

Not built: projecting onto faces of a solid outside the Surfaces workspace, a projected curve that follows later changes, curves in space as sketches. Untested: surfaces with a pole, more than 100 surfaces at once, a curve that runs along the direction.

STEP carries the trim as the face's bounds and reads it back. IGES holds the whole patches only: it says so when you save trimmed surfaces.

## Files

Export **STEP** (AP242) or **IGES** with the curves and surfaces exactly as they are (B-spline curves and surfaces, nothing turned into
triangles). Each surface is its own face (with its trim, if it has one): surfaces are not stitched together yet.

## Unroll a surface flat

**Unroll flat** lays a cylinder, a cone or any ruled surface flat at true size: the flat piece to cut, with its outline and fold lines.

1. Choose **Unroll flat**, pick the surface and, if you like, curves lying on it (they are carried to the flat piece).
2. Set **Fold line spacing** (0 draws none) and press **Make**. The flat piece appears beside the surface, on the ground plane, as curves: the outline, the fold lines and the carried curves.
3. The card says the size of the piece, the area on the flat piece and on the surface, and the largest **stretch**: how far any edge had to change length. A cylinder or cone gives 0 %.

A surface curved both ways (a sphere patch) cannot lie flat without stretching: Unroll refuses and says by how much. Tick **Flatten a doubly curved surface approximately** to flatten it anyway; the stretch is reported and the piece is marked as an approximation. A surface that closes on itself (a whole cylinder) is cut along its seam, and the card says so. A trimmed surface unrolls to its trim outline, holes included.

**Save the flat piece** writes the outline, fold lines and carried curves at 1:1 in the document unit: **DXF** (layers CUT, FOLD and MARK), **SVG** (the unit is stated in the file) or **PDF, tiled**: pages of the chosen sheet with an overlap, a cross at each corner and the page label, to print and join; the page size is chosen beside the button.

**Wrap back onto the surface** carries curves drawn on the flat piece back onto the surface: pick the surface, then the curves. The card of the result gives the largest distance of the new curve from the surface. A closed curve made this way can be used with **Trim by a curve** to cut a hole.

Not built: seam allowances and tabs, and a closed body unfolded into joined pieces. For a sheet metal part use the sheet metal tools instead.

## Not built yet

Trimming a surface by another surface, solid Booleans on trimmed surfaces, stitching surfaces into a closed body, thickening, fillets between surfaces, filling
holes with more than four sides.
