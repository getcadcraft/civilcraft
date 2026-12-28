---
title: Build and refine the surface
summary: How CivilCraft triangulates the existing ground, and how to shape it with breakline groups, drawn breaklines, an outer boundary and the longest outside edge.
section: tasks
order: 20
keywords: tin, surface, triangulation, breakline, boundary, existing ground, eg, create surface, delaunay, triangles, max edge, outer boundary, offset surface, lower surface, raise surface, strip topsoil, copy surface, OFFSETSURFACE
---

CivilCraft has one existing ground surface per project. It is a TIN (triangulated irregular network) built from your points, and it rebuilds automatically every time an input changes. There is no "rebuild" command and no out-of-date surface.

## What goes into the surface

- Every point with an elevation in a group set to {{ui:Points}}.
- Every group set to {{ui:Breakline}}, joined in point-number order.
- Every breakline you draw with the {{ui:Breakline}} tool.
- The outer boundary, if you draw one.
- The **Longest outside edge** setting.

Triangles never cross a breakline: the surface is forced to follow it, then made as even as possible around it (Delaunay everywhere else).

## Make coded lines into breaklines

1. In the left panel under **Points**, find the group (for example FL).
2. Set its **Surface** choice to {{ui:Breakline}}.
   The surface rebuilds, the line is drawn in orange (with {{ui:Breaklines}} on under **Display**), and **Breaklines** in the surface facts goes up by one.
3. Check the line on the plan. It must run point to point in the order the line was shot. If it zig-zags, the group holds more than one line, or the points are not numbered in order: set the group back to {{ui:Points}} and draw the lines by hand (next section).

## Draw a breakline through points

1. Press {{key:B}}, or click {{ui:Breakline}} in the **Surface** group.
   The hint says "Breakline: click survey points in order (it takes their elevations). Enter finishes."
2. Move the pointer near a point. A small orange square marks the point it will take.
3. Click the points of the line one after another. Each click names the point and its elevation in the status bar.
4. Press {{key:Enter}} to finish.
   The status bar says "Breakline 1 added; the surface was rebuilt."

Clicks must land on a survey point that has an elevation; a click elsewhere is refused with "Click a survey point with an elevation: a breakline takes the points’ elevations." {{key:Backspace}} drops the last point; {{key:Esc}} cancels the whole line.

:::warning
Finish with {{key:Enter}}. Double-clicking also finishes, but in this build it drops the point you double-clicked. Click the last point once, then press {{key:Enter}}.
:::

To remove every drawn breakline at once, click {{ui:Remove drawn breaklines}} in the **Surface** section. To remove only the last one, use {{key:Mod+Z}}. Drawn breaklines cannot be selected or edited one by one yet.

## Draw the outer boundary

A boundary trims the surface to the area you trust, for example the survey limits, so that long triangles across unsurveyed corners go away.

1. Press {{key:O}}, or click {{ui:Boundary}}.
2. Click the corners in order around the area. A dashed line shows the shape.
3. Press {{key:Enter}}.
   The status bar says "Boundary set; triangles outside it are gone." **Boundary** in the surface facts says "Yes" and the number of corners.

Things to know:

- There is one boundary. Drawing another replaces it. {{ui:Remove the boundary}} takes it away.
- It can only take away: a boundary that reaches past the points is cut back to their outline, with the note "The boundary reaches past the points; it was cut back to their outline."
- Its corners take their elevations from the surface, so the edge follows the ground exactly.
- Hide (inner) boundaries are not available yet.
- To change a boundary you have drawn, see **Change the boundary** below.

## Change the boundary

Choose {{ui:Edit boundary}} (Surfaces tab, Edit surface group), or click the boundary line itself with the Select tool. The boundary is drawn heavy and each corner is a square with its number.

- **Move a corner:** drag it. Or type new easting and northing values for the corner in **Properties**.
- **Add a corner:** in **Properties** click {{ui:Add a corner}}, then click on a side of the boundary. The corner lands on that side, where you clicked. Click again for more, and press {{key:Esc}} to stop.
- **Take a corner out:** click the small X on its row in **Properties**. A boundary keeps at least 3 corners.

A move or a removal that would make the boundary cross itself is refused, and the corner stays where it was. Each change is one undo step ({{key:Mod+Z}}), and the surface follows the new outline at once.

To change the triangles inside the boundary, see **Edit the surface triangles**.

## Remove the boundary, or make one from the surface's edge

- {{ui:Remove boundary}} (Surfaces tab, or type {{cmd:REMOVEBOUNDARY}}) takes the boundary off the existing ground. The surface is triangulated again to its own limits, in one undo step. Saved surface edits that no longer fit stay saved and are listed in the Edit surface panel, as they were when the boundary cut them off.
- {{ui:Extract boundary}} (type {{cmd:EXTRACTBOUNDARY}}) works only on a surface with **no** boundary; with one present it says so and does nothing (use Remove boundary first). It makes a boundary from the outer edge of the surface as it is triangulated now: the true outer loop of the triangles, not a box round it, so an L-shaped site or a site trimmed by the longest triangle edge gets its own shape. Corners that lie on a straight side are left out. The surface does not change. Then {{ui:Edit boundary}} moves, adds and takes out corners. One undo step.
- A surface in several separate pieces: a boundary is one outline, so the command asks first and uses the largest piece (the others would be cut off). Holes inside the surface are not part of a boundary.
- If the edge has a great many corners, the boundary's Properties show **Fewer corners within**: type a distance and a corner goes only when it is within that distance of the line between its neighbors and the new side stays inside the triangles. It is off until you type a distance.
- On a terrain, the Terrains explorer menu has the same two items: Extract boundary makes a closed feature line from the terrain's outer edge and sets it as the terrain's boundary; Remove boundary takes the boundary off the terrain and leaves the line in the drawing. A surface read from a file as triangles has no boundary of its own.

## Trim long outside triangles

Without a boundary, the surface fills the whole outline of the points, including long thin triangles across concave edges.

1. In **Surface**, type a length in **Longest outside edge** and press {{key:Enter}}. Start with about two or three times your typical shot spacing.
2. Outside triangles whose outer edge is longer than that are removed, working inward until every outer edge is short enough. An edge that is a breakline is never peeled.
3. Type 0 to keep every triangle again.

## Read the surface report

Under the surface facts, a box lists what the builder did. With an ochre bar on its left it is information; with a red bar it holds an error and there is no surface.

| Message | Meaning |
|---|---|
| "3 points were at the same place as another and joined it." | Points closer than 0.0001 in plan became one vertex (the first one kept). |
| "2 places have two different elevations …" | Points on top of each other, or breaklines crossing, disagree in height. The breakline's elevation wins, then the first one. |
| "1 breakline piece could not be forced into the surface." | A very short or nearly overlapping breakline piece did not fit; check that spot. |
| "A surface needs at least three points with elevations." | Too few points: check the column order and the groups. |
| "The points are all on one line: no triangles." | The points have no width, for example a single traverse line. |
| "The boundary does not overlap the points." | The boundary is somewhere else, often a units or coordinate mix-up. |
| "No triangles are left inside the boundary." | The boundary is too small or misplaced. |

## Surface settings wait for Apply

The surface settings (**Longest outside edge**, the ground method, **Grid step** and the method's own values) rebuild the whole existing ground. So a change to them waits: the box keeps what you typed, a note says "Changes waiting", and the surface, contours and every figure stay as they were. Press {{ui:Apply}} to make all the waiting changes in one undo step and one rebuild; {{ui:Discard changes}} drops them. Turn on **Apply each change at once** (here or in Settings) to rebuild on every change, as before. Waiting changes are kept only for this session: closing the project forgets them.

## Pads and corridors wait for Apply too

The same step covers a **pad** and a **corridor**, because each change to them re-grades or rebuilds the proposed surface:

- **Pad:** its **Elevation**, **Cut slope**, **Fill slope** and its side slopes and retaining walls. The panel keeps what you typed and says "Changes waiting"; the plan, the contours and the earthwork keep the applied pad. Press {{ui:Apply}} to re-grade once, in one undo step, or {{ui:Discard changes}} to drop them. A pad's name and its corners (typed in the corner table or dragged on the plan) are never held back.
- **Corridor:** its start and end stations, the lane and shoulder widths, the slopes, the section step and the templates by station (in the Corridors panel and in the alignment's Properties). Press {{ui:Apply}} to rebuild once.

What is waiting is saved in the file and is there when you open it again. **Apply each change at once** brings back the old behavior for pads and corridors as well.

## A surface read from LandXML

When you open LandXML, its first TIN surface is used as it is: the **Surface** heading says "Surface (from LandXML)" and **Longest outside edge** is grayed out. While that surface is in use, breakline groups, drawn breaklines and a new boundary do not change it. To build the surface from the file's points instead, click {{ui:Rebuild the surface from the points}}. {{key:Mod+Z}} brings the LandXML surface back.

## Offset a surface

{{ui:Offset surface}} makes a copy of a surface moved **vertically** (straight up or down) by a height you type, and keeps it with the project as a named extra surface. Use it for the ground after topsoil is stripped (0.30 lower), the underside of a pavement or a slab (the proposed ground, lowered by its thickness), or a fill to a set depth above a surface.

1. Choose {{ui:Offset surface}} on the **Surfaces** tab (the **Analyze** group, under its arrow) or in **Surface > More**. In a menu style with a command line you can type OFFSETSURFACE.
2. **Surface** is what is copied: the existing ground, the proposed ground, or one of the extra surfaces.
3. **Height** is a length in the project's unit. A minus lowers (-0.30), a plus raises. 0 makes a plain copy.
4. **Name** is filled in from the surface and the height; type over it if you like. A name already in use gets a number after it.
5. **Stay inside** is optional: the surface boundary, a parcel or a closed feature line. The triangles are cut at the outline, so the copy covers exactly the inside.
6. Press {{ui:Make}}. The copy appears under **Extra surfaces**, shown, and the status line says how many points and triangles it has.

The offset is vertical: every point keeps its place on the plan and only its elevation changes. It is not measured square to a slope.

The copy is of that moment. The existing ground is copied as it is shown, with its surface edits and boundary; the proposed ground with its pads and corridors as they stand. When the source changes afterwards, the copy does **not** change; make a new one. One Undo removes the copy. It can be used like any other extra surface: compared in [Volume between two surfaces](topic:volume-between-surfaces), shown in 3D, exported, or made the existing ground.

## Related

- [Read contours, elevations and slopes](topic:contours).
- [Import survey points](topic:import-points).
