---
title: Measure distances, areas and slopes
summary: Measure on the plan by clicking points — each side's length and bearing, the running total, the length along the ground, the slope, and the area and perimeter of a closed shape — and between two points on a power line's profile.
section: tasks
order: 21
keywords: measure, measuring, distance, length, area, perimeter, bearing, slope, grade, ruler, tape, along the ground, profile, height difference
---

{{ui:Measure}} is on the main toolbar in the {{ui:View}} group (also {{ui:Surface}} › {{ui:More}} › {{ui:Measure}}, the Power lines workspace's {{ui:More}} menu, or press {{key:M}}) and measures without adding anything to the project. The {{ui:View}} group's {{ui:More}} menu holds the [3D measure](topic:measure#3d-measure-between-two-points), [station and offset](topic:measure#station-offset-and-elevation) and the [plan labels](topic:measure#labels-on-the-plan). On the ribbon styles they are in {{ui:Home}} › {{ui:Measure}}.

## On the plan

1. Choose {{ui:Measure}}, then click points. A click near a survey point takes its place and elevation.
2. The status line reads the number of points and the total length, the last side's length and bearing, its slope where the ground is known under both ends, and the length along the ground. Beside the pointer, the side being drawn and the running total.
3. Click the first point again to close the shape: the status line adds its **area** and **perimeter**. The next click starts a new measurement.
4. {{key:Enter}} ends the measurement and keeps its numbers in the status line; {{key:Backspace}} takes back the last point; {{key:Esc}} clears it, and {{key:Esc}} again goes back to {{ui:Select}}.

Lengths are in the project's unit and areas in its square unit. The slope and the length along the ground use the proposed surface where there is one, else the existing ground; off the surface they are left out.

## On a power line's profile

In the [line profile](topic:overhead-line#the-line-profile), {{ui:Measure}} in the profile's bar takes two clicks and reads the distance across, the height difference, the straight distance and the slope between them. A click near the ground, the conductor or a support's top snaps to it. Click {{ui:Measure}} again to stop.

## 3D measure between two points

1. Choose {{ui:View}} › {{ui:More}} › {{ui:3D measure}}, then click the first point and the second. Each click snaps (to a survey point, a corner, a vertex or a line); {{key:Alt}} turns snapping off and {{key:Esc}} cancels.
2. A small window opens beside the plan with the **horizontal distance**, the **slope distance**, the **slope** as H:1 (horizontal per one vertical), the **grade** in %, the **elevation difference** (second point minus first), the bearing, and the northing, easting and elevation of both ends.
3. {{ui:Copy as text}} puts every value on the clipboard, one per line, ready to paste into a text editor. {{ui:Measure again}} starts the next measurement; {{ui:Add a slope label}} keeps the slope on the plan as a label.

An elevation comes from the point snapped to when it has one (a survey point, a feature line), else from the proposed surface where there is one, else the existing ground. When an end has no elevation, only the horizontal values are shown.

## Station, offset and elevation

1. Choose {{ui:View}} › {{ui:More}} › {{ui:Station and offset}}, then click the line to measure along: an alignment, a feature line, a breakline, a pad, a parcel, a building mass or a saved section line.
2. Click points. For each, the window shows the station, the offset (left or right of the line's direction) and the elevation, with its northing and easting. Keep clicking; {{key:Esc}} ends.
3. An alignment keeps its own stations; any other line starts at station 0 at its first vertex. {{ui:Add a label here}} keeps the last point as a label; {{ui:Pick another line}} changes the line by clicking one in the plan. The **Measure along** list in the window does the same without a click: choose another alignment (or any other line) and the last point is measured on it, and the next clicks follow that line.

## Labels on the plan

Labels are text on the plan. They are saved in the project file, can be undone, and go into PDF, DXF and DWG exports on layer C-ANNO-LABL.

- {{ui:Label station and offset}}: click a line, then points. Each label reads the station, the offset and, when it is ticked, the elevation. If the line moves, the label follows it; if the line is deleted, the label keeps what it said.
- {{ui:Label a point}}: click points. Each label reads the northing, easting and elevation; untick any of them in {{ui:Labels}} first (for example to show elevations only).
- {{ui:Label a slope}}: click two points. The label shows the grade and the H:1 slope, with an arrow pointing downhill.

Each tool keeps placing labels until {{key:Esc}}. All clicks snap like the drawing tools. {{ui:View}} › {{ui:More}} › {{ui:Labels}} opens the list: what new labels show, the decimals, the text height on paper, and every label with its values to switch off, a link to zoom to it and a button to delete it.
