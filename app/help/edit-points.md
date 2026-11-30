---
title: Edit a survey point
summary: Change one point's number, coordinates, elevation or description, or drag it to a new place on the plan.
section: tasks
order: 14
keywords: edit point, move point, change elevation, renumber, point number, description, drag, northing, easting, fix a point, bust
---

A busted shot, a wrong rod height, a description typed wrong: fix the one point, and the surface follows.

## Change a point's values

1. With {{ui:Select}}, click the point on the plan. **Properties** shows its number, easting, northing, elevation and description in boxes.
2. Type the new value and press {{key:Enter}} (or click away). Leave **Elevation** empty for a point with no elevation.
3. The surface, contours and everything built on them update at once.

Each change is one step: {{key:Mod+Z}} undoes it and {{key:Mod+Y}} redoes it. A value CivilCraft cannot use (a number another point already has, letters in a coordinate) is refused: the box is outlined and the status bar says why.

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

A design point is a point you place yourself, not one read from a survey file. Open **Surface**, **More**, **Design point** and click on the plan: the click snaps to survey and design points, feature-line vertices and edges, and pad or alignment corners (hold {{key:Alt}} for no snap). Its elevation is the one typed in the bar, else the snap's (a feature line's elevation there, a point's own), else the existing ground's. The number is the next free one, or the next one inside the design range you type in the bar (say 5000 to 5099). Each click is one undo step.

Design points are drawn as red diamonds with their number, elevation and description. They are edited, moved, deleted, selected, added to a terrain, snapped to, staked and exported exactly like survey points, and they are saved in the project file (an older build reads them as survey points). They are never used to build the existing ground.

## Point groups

**Surface**, **More**, **Point groups...** keeps named groups of points for reports, exports and bulk edits. A group is made by rules (the description code with `*` and `?`, the whole description, point numbers such as `1-100, 205`, survey or design, an elevation range) plus lists of points to include or exclude. Groups follow the points as they change. From a group you can show or hide its points on the plan, select its members, edit them together (set, add to or replace text in the description, raise or lower the elevation), open a report table, download it as CSV, export the points as PNEZD, or add them to a terrain. The automatic groups by description key work as before.
