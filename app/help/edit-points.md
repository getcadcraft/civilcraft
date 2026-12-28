---
title: Edit a survey point
summary: Change one point's number, coordinates, elevation or description, or drag it to a new place on the plan.
section: tasks
order: 14
keywords: point marker, symbol, point style, triangle, circle, marker size, edit point, move point, change elevation, renumber, point number, description, drag, northing, easting, fix a point, bust, point table, coordinate table, schedule, northing easting table
---

A busted shot, a wrong rod height, a description typed wrong: fix the one point, and the surface follows.

## Change a point's values

1. With {{ui:Select}}, click the point on the plan. **Properties** shows its number, easting, northing, elevation and description in boxes.
2. Type the new value and press {{key:Enter}} (or click away). Leave **Elevation** empty for a point with no elevation.
3. The surface, contours and everything built on them update at once.

Each change is one step: {{key:Mod+Z}} undoes it and {{key:Mod+Y}} redoes it. A value CivilCraft cannot use (a number another point already has, letters in a coordinate) is refused: the box is outlined and the status bar says why.

**Second reading** is an optional number for the point (used only by the Cokriging contouring method, see [Contours](topic:contours)). Type one, or leave the box empty for none. A point made from a block or read from a column can carry one too.

A new description code makes a new point group, as an import does (see [Build a surface](topic:build-surface)).

## Move a point on the plan

1. Select the point (it gets a ring).
2. Drag the ring. The status bar shows the easting and northing where it will go.
3. Let go to move it; its elevation stays. Press {{key:Esc}} before letting go to put it back.

## Breaklines follow the point

A breakline drawn with the {{ui:Breakline}} tool copies the points it goes through. When you move a point or change its elevation, the breakline corners on it move with it, in the same step. Breakline groups made from descriptions are always rebuilt from the points.

:::note
A surface read from a LandXML file keeps its own triangles: point edits change it only after {{ui:Rebuild the surface from the points}}.
:::

## Design points

A design point is a point you place yourself, not one read from a survey file. Open the **Geometry** tab (in the toolbar layout: **Surface**, **More**), choose **Design point** and click on the plan: the click snaps to survey and design points, feature-line vertices and edges, and pad or alignment corners (hold {{key:Alt}} for no snap). Its elevation is the one typed in the bar, else the snap's (a feature line's elevation there, a point's own), else the existing ground's. The number is the next free one, or the next one inside the design range you type in the bar (say 5000 to 5099). Each click is one undo step.

Design points are drawn as red diamonds with their number, elevation and description. They are edited, moved, deleted, selected, added to a terrain, snapped to, staked and exported exactly like survey points, and they are saved in the project file (an older build reads them as survey points). They are never used to build the existing ground.

To place design points by a bearing and distance, at a crossing, by station and offset or spaced between two points, use [Create points](topic:create-points).

## Point groups

**Surface**, **More**, **Point groups...** keeps named groups of points for reports, exports and bulk edits. A group is made by rules (the description code with `*` and `?`, the whole description, point numbers such as `1-100, 205`, survey or design, an elevation range) plus lists of points to include or exclude. Groups follow the points as they change. From a group you can show or hide its points on the plan, select its members, edit them together (set, add to or replace text in the description, raise or lower the elevation), open a report table, download it as CSV, export the points as PNEZD, or add them to a terrain. The automatic groups by description key work as before.

### A marker for a group's points

Every point is drawn as a small cross until a group gives it a marker. Open a group in **Point groups...** and choose under **Marker**: an upright or diagonal cross, a circle (plain or with a cross), a solid dot, a square, a triangle or a diamond. Set its size in millimetres on paper (0.5 to 20) and its color. The preview shows it, and each change is one **Undo** step. **Plain cross (standard)** takes the marker away.

- A point in several groups takes the first group in the list that has a marker.
- The plan, the PDF plot and plan sheets draw the marker at its paper size.
- DXF and DWG files keep each point as a point and add the marker as lines and circles around it on the point layer (V-NODE), sized for the export scale, in the nearest standard drawing color. A dot is written there as rings.
- The marker is saved in the project.

## A point table on the plan

**Add a point table** (under **Points** in the left panel, or **Surface**, **More**) lists points with their number, northing, easting, elevation and description. Choose all points, a point group, the selected points, point numbers you type (such as `1-8, 12`) or the corners of the selected line, parcel or pad (select it first; they are numbered from 1), and after how many rows the table goes on in a new block of columns to the right (40 to start with). Click where the top left corner goes.

A table holds at most 2,000 rows; a line under it says how many points are not shown. It follows the points and the group as you edit them. A table of **selected points** keeps the points you had selected when you placed it, found by their numbers: one you renumber afterwards leaves the table. Click a table to select it, drag it to move it, and change the text height, the rows per block or the columns in the right panel. {{key:Delete}} removes it, and each change is one undo step. Switching off **Text and labels** hides it. The tables are saved in the project file and go into the PDF plot and the DWG and DXF exports on the layer `V-NODE-TABL`. A table much larger than the sheet is cut off at the edge of a plot.

## Geometry tab, Pick buttons and the point buttons

On the ribbon, the **Geometry** tab holds the tools every discipline starts from: **Points** (Design point, Point groups), **Alignments**, **Profiles**, **Sections** and **Import and export** (LandXML, Import GIS data, Export GIS data). Points are not always part of a surface: property corners, right-of-way markers, survey control, as-built points, high-water marks and temporary design points all live here.

Select one point and its Properties show a **Pick** button beside **Easting**, **Northing** and **Elevation**. Press it, then click the plan. The click snaps (hold {{key:Alt}} for no snap). Easting and Northing both take the snapped place. Elevation takes the elevation of what you snapped to (a survey point, a vertex or corner, or a line at that spot), else the ground there; the status line says which. Each pick is one undo step.

Dragging a point on the plan snaps too, to points, vertices, corners and lines, but never to the point itself.

Under the fields is a row of buttons for the point shortcuts: add points to the selection, remove points from it, box select, copy, duplicate, delete and select none. Add, remove and box select stay on until you press the button again or press {{key:Esc}}; while one is on, a plain click (or a plain drag for the box) does what {{key:Shift}}+click and {{key:Shift}}+drag do. The shortcuts still work once you have clicked the plan: {{key:Shift}}+click, {{key:Shift}}+drag a box, {{key:Mod+C}}, {{key:Mod+D}} (the copies follow the pointer until you click to place them), {{key:Delete}} and {{key:Esc}}.
