---
title: Edit the surface triangles
summary: Delete a triangle, add, remove, move or re-elevate a point, flip an edge or delete the triangles a line passes through, with every edit kept in the file and made again whenever the surface is triangulated again.
section: tasks
order: 21
keywords: edit surface, delete triangle, add point, remove point, move point, modify point, elevation, flip edge, flip face, delete by line, remove edits, retriangulate, tin edit, surface edits, boundary
---

The existing ground is a TIN that rebuilds by itself whenever a point, line or boundary changes. **Edit surface** lets you change its triangles by hand where the survey needs it: a triangle that spans a pond or a building, a point you do not trust, an edge that crosses the wrong way.

Each edit is **kept in the file** and **made again each time the surface is triangulated again**. Add survey points, move the boundary, change a breakline: your edits are still there. You never have to repeat them, and nothing is lost when the surface is triangulated again.

## The tools

Open them from the **Surfaces** tab (the **Edit surface** group, more under its arrow) or **Surface > More**. Choosing one opens the **Edit surface** panel, which lists the tools and every edit. Each tool stays on until you press {{key:Esc}}, choose it again, or choose another.

- {{ui:Delete triangle}}: click a triangle and it is taken out of the surface. Where it was stays empty even if the surface is triangulated again.
- {{ui:Add point}}: click where the new surface point goes. Its elevation is the one typed in the panel, or, with the box empty, the surface's own height there.
- {{ui:Remove point}}: click a survey point of the surface to leave it out of the triangles. The point stays in the project, in the point list and on the plan. A point that belongs to a breakline or the boundary stays: edit the line instead.
- {{ui:Move point}}: drag a `+` vertex of the surface to its new position, or click a vertex and then click the new place — **the second click applies the move immediately, no OK button is needed** (or type easting and northing, or a station and offset with **Civil input**). The survey point stays where it was; the move is kept as an edit and made again whenever the surface is triangulated again. {{key:Backspace}} drops the first click, {{key:Esc}} ends the tool.
- {{ui:Elevation point}}: click a vertex of the surface — its current elevation is filled into the **Elevation for Add / Elevation point** box and selected; type the new value and press {{key:Enter}} (or give an elevation with **Civil input**). Picking another vertex always fills in that vertex's own current elevation. The survey point stays untouched.
- {{ui:Flip edge}}: click near an edge to swap it for the other diagonal of the two triangles that share it. Click the same place again to put it back. An edge on the outside of the surface, a breakline or boundary edge, or an edge whose two triangles do not make a convex four-sided shape cannot be swapped, and the status bar says why.
- {{ui:Delete by line}}: click the points of a line, then press {{key:Enter}} (or double-click). Every triangle the line passes through is deleted. A line that only runs along edges deletes nothing.

Each one is one undo step ({{key:Mod+Z}}).

## Edit a single surface point

With **Points** ticked under **Display** in the left panel's **Site** tab, and the **Edit surface** panel open (or one of its point tools active), the vertices of the triangles are drawn as small `+` marks. Click one with **Select** (or use **Select by ID**), and Properties shows its easting, northing and elevation together with where the point came from (survey, added, or an edit):

- Change **X**, **Y** or **Z** in Properties: each field makes one `Move point` or `Elevation point` edit and triangulates the surface again.
- Drag the vertex on the plan to move it in plan; hold {{key:Alt}} while dragging to change its elevation instead. One drag is one edit and one undo step; dragging the same vertex twice makes two edits.
- A vertex on a breakline or the boundary cannot be moved or re-elevated here: edit the line instead.

## See and remove edits

{{ui:Remove edits}} draws every edit in **red**: a deleted triangle filled, a line, a plus for an added point, a circled cross for a removed point, a red edge for a flip, an arrow for a moved point and a ring for a changed elevation. These are **edits already applied and saved in the file**, shown so you can find and remove them — the surface itself already uses them; no OK button is needed. Click one on the plan to take it back, or use the X on its row in the panel (pointing at a row makes its edit heavier on the plan). Use **Show edits on plan / Hide edits on plan** at the bottom of the panel to switch the red marks on or off whenever you like (they are on by default).

An edit drawn **dashed** no longer fits the surface, for example a flip whose edge is not there any more or a point outside the boundary. It is kept, so it comes back into force if the surface changes back, and you can remove it.

{{ui:Retriangulate}} (or **Retriangulate and remove all edits** in the panel) triangulates the surface again from its points and lines and drops every edit. It asks first, and {{key:Mod+Z}} puts them back.

## Good to know

- The **Surface** facts in the left panel show **Edited by hand** and the number of edits, so anyone who opens the file can see the surface was changed.
- Edits apply to a surface made by triangulating points and lines, and to a surface read from a LandXML file (delete triangle and delete by line there; the other edits need points). A surface made by a grid method (the other methods in **Surface**) is not changed by them: they are kept and say so.
- The graded (proposed) surface is built from the points of the existing ground, so the edits show in the existing ground and its contours, sections and volumes, not in the new triangles under a pad.
- Civil input works with these tools too: type a station and offset, or a northing and easting, for Add point.
