---
title: Offset alignments
summary: Make an alignment that follows another one by station and offset in plan, and by station and cross slope or elevation in profile, for edges of pavement, lane changes, widenings and superelevation.
section: tasks
order: 69
keywords: offset alignment, edge of pavement, EOP, lane change, widening, taper, cross slope, superelevation, station and offset, parent alignment, offset table, profile table, point control, concentric offset
---

An **offset alignment** is an alignment linked to another alignment, its **parent**, by numbers. In plan it follows the parent by station and offset. In profile it has its own vertices, which are not the plan's: a cross slope or an elevation at a station. Because it follows the parent, it moves with it: edit the parent and the offset alignment is worked out again.

## Open the panel
Choose **Surface > Corridors > Offset alignment** (or type OFFSETALIGNMENT). With an alignment selected the panel opens on it; with none selected the prompt asks you to click the parent on the plan (Esc cancels). Everything you change there is one undo step, and the panel has Undo and Redo buttons.

## Make one
- **Constant offset.** Pick the parent, the side (left or right) and the distance, then **Add a constant offset**. It starts as one row in the plan table, so it runs the whole length of the parent at that distance. On a curve it is concentric: the offset of a circular arc is a circular arc with the same center, so a 12 ft offset to the outside of a 500 ft curve has a radius of 512 ft.
- **Edge of lane, both sides.** Shown when the parent has a corridor. It makes the left and right edges of the lane at the corridor's lane width, each with the corridor's lane cross slope.

## The plan table: station and offset
Each row is a station **of the parent** and the offset there. The offset is measured at right angles to the parent. **Right of the direction of stationing is +, left is -.**

- **Transition** says how the offset changes from the previous row to this one. **Taper** changes it in step with the station (the default; a straight taper on a straight parent, and still concentric round a curve). **Curve** is a smooth S that is level at both rows, for a lane shift. **Straight** is a straight line in plan between the two points.
- **Widen over** makes the row a widening, for a lane that is added or dropped: the offset keeps the previous row's value up to the station, then changes to this row's value over that length. The first row cannot widen.
- Before the first row and after the last the offset is held. **From station** and **To station** limit how much of the parent it covers. **Its first station** sets the number its own stationing starts at; it starts at the parent station where the line begins.

A row that would put the line past the center of a curve (an offset to the inside that is bigger than the radius) is refused with a message instead of drawing a loop.

## The profile table: cross slope and elevation
These rows are separate from the plan rows. A constant-offset alignment can have as many cross slope rows as you like and no more plan rows. The stations are the parent's.

- **Cross slope %** is rise over run **toward the right**. The elevation is the parent's profile elevation at that station plus the slope times the offset: **elevation = parent profile + slope x offset**, with the offset right + and left -. So a normal crown is **+2 %** on a left edge and **-2 %** on a right edge. The slope changes evenly between rows and is held before the first and after the last.
- **Elevation** is absolute. Two or more elevation rows make a profile of their own between the first and the last, with an optional **Vertical curve** length at a row. Where cross slope rows and elevation rows both cover a station, the elevation rows win.
- With no profile rows the line follows the parent's profile (a cross slope of 0). If the parent has no profile there are no elevations from slopes, and the panel says so.

## Worked example: the edge of pavement from lane changes
A street runs from station 0 to 1,000 ft and climbs 1 % from elevation 100 to 110. You want the right edge of pavement: 12 ft out, widening to 24 ft for a turn lane from station 500 (over 100 ft), back to 12 ft by station 900 in a smooth S, and falling away at 2 %, then 3 % in the turn lane.

Plan table (offset to the right):

| Station | Offset | Transition | Widen over |
|---|---|---|---|
| 0 | 12 | | |
| 500 | 24 | Taper | 100 |
| 800 | 24 | Taper | |
| 900 | 12 | Curve | |

Profile table (cross slope):

| Station | Cross slope |
|---|---|
| 0 | -2.00 % |
| 500 | -2.00 % |
| 600 | -3.00 % |
| 800 | -3.00 % |
| 900 | -2.00 % |

Check some numbers. At station 0 the line is 12 ft right and at elevation 100 - 0.02 x 12 = **99.76**. At 550 the widening is half done: **18 ft** right; the slope is half way between -2 % and -3 %, **-2.5 %**; the parent is at 105.5, so the edge is at 105.5 - 0.025 x 18 = **105.05**. At 600 the offset is 24 ft and the slope -3 %: 106 - 0.03 x 24 = **105.28**. The lane is held at 24 ft to station 800.

## See it and use it
- **In plan** the offset alignment is drawn with its own stationing. **Zoom** fits it.
- **In profile** the profile view's alignment list includes it ("name (offset of parent)"); it is read-only there, and the read-out under the pointer gives station, ground, design elevation and cross slope.
- **Ask it** for a station, an elevation or a point, like any alignment: it is listed in the Project browser under its parent and in the Corridors group.
- **Delete the parent** and CivilCraft asks first: the parent and all of its offset alignments go together, in one undo step. Cancel keeps everything.
- It is saved in the project file. Older versions of CivilCraft open such a file and read the parent as before.

## Stations, stroking and styles

The buttons beside **From station** and **To station** take the station from a click on the plan. **Stroking interval** sets how often the line gives a point to surfaces and templates. The element styles **Pavement edge**, **Pavement crown** and **Pavement seam** say what the line is for construction.
