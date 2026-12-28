---
title: Template point controls
summary: Place a point of a corridor template by an offset alignment or another alignment, and take the height of the pavement edges from a super elevation table with its own rate for each lane.
section: tasks
order: 70
keywords: point control, template point, control alignment, offset alignment, edge of pavement, EOP, super elevation, superelevation, cross slope, rate per lane, progressive super, crown, super table, transition, corridor by templates
---

A corridor built **by templates** places every template point from the point before it, by a width and a slope or a rise. A **point control** takes one point out of that chain and places it by something else. Every point after it that is placed from it follows it, and the controlled point goes into the sections, the volumes, the 3D view and the cross-section view like any other point.

Controls belong to the corridor's use of a template (one side of one region), not to the template itself, because a control alignment belongs to this project. Open the **Corridors** panel (Surface > Corridors), choose **Corridor settings** on the alignment, find **Corridor - by templates**, and under a template use open **Point controls**. A corridor with no controls builds exactly as it did before.

## Signs
Everything uses the same rule as an offset alignment: **right of the direction of stationing is +, left is -.** A **cross slope is rise over run toward the right**, so a normal crown is **+2 % on the left side and -2 % on the right side**. The elevation of a point is the elevation of its reference point plus the cross slope times the point's offset from that reference (right +, left -). A template's own slope is unchanged: it is still rise per run outward.

## 1. Follow a control alignment
Tick **Follow a control alignment** on a point and choose:

- **Control alignment.** This corridor's own alignment (plain station and offset from it, the default), any other alignment, or any offset alignment. An offset alignment of this corridor's alignment is read at the same station; any other line is cut by the section line, square to this corridor's alignment, and the point sits where they meet. The crosshair button beside the list picks one by a click on the plan (an alignment or an offset alignment; Esc cancels).
- **Horizontal**, **Vertical** or both. Horizontal puts the point in plan on the control alignment; it keeps the template's own slope outward from the point before it. Vertical gives the point the control alignment's elevation there; the point keeps its template offset.
- **Horizontal offset** and **Vertical offset**, 0 by default. The horizontal offset is measured along the section line, right +. With the corridor's own alignment these are the plain station-and-offset entries: a point 10 left and 0.5 below the profile is a horizontal offset of -10 and a vertical offset of -0.5.

Example: the left edge of pavement follows an offset alignment that tapers from 14 ft to 20 ft left and carries a +3 % cross slope. With horizontal and vertical ticked, a horizontal offset of +1 and a vertical offset of +0.1, at the station where the offset alignment is 17 ft left the edge sits 16 ft left, at the profile elevation plus 0.03 x (-17) + 0.1.

### Where the control does not reach
If the control alignment does not reach a station, has no elevation there, is missing, or would put the point on the other side of the centerline, the point **falls back to the template's own position at that station**. Nothing jumps without a word: the corridor's facts list every control used, how many sections followed it and the first stations where it fell back, and why.

## 2. Super elevation control
Mark the points the table may control in **Corridor templates > Edit > Controls** (the edges of pavement, the crown). A mark changes nothing by itself: the corridor lists marked points first. Tick **Super elevation control** on a point and choose:

- **Rate**, a rate from the corridor's **Super elevation table**.
- **Cross slope from**: the centerline (the crown at the profile, the default), this template's starting point, or an earlier point of the same template. With the centerline this is crown plus cross slope times offset. With another point it links the cross slope **between two chosen points** to the table.

### The super elevation table
Under the regions, **Add a rate** makes one rate for each marked point or lane. A row is a station and a cross slope in %. Between two rows the cross slope changes **linearly** with the station (the default); a row can instead change by a **smooth S curve** (level at both rows) or **hold** the last value to its station and then step. Before the first row and after the last the value is held. A section stands on every row.

Progressive freeway supers need a different rate for each lane: give lane 1 its own rate from the centerline, then lane 2 its own rate from lane 1's edge point (Cross slope from: this template's starting point, on the second use of a pavement template). Example: left lane 1 at +2 % to -6 % over 200 ft; at the middle the cross slope is -2 % and a 12 ft lane's edge sits 12 x 0.02 = 0.24 ft above the crown.

**Several corridors on one alignment.** When another corridor on the same alignment has a table, pick it under this table and press {{ui:Copy its table}}: this corridor's rates are replaced by a copy (one undo step). It is a copy, so a later change in one corridor does not reach the other. To start from a table kept in another project file, reference that file's alignment with its corridors (see **Corridors**): the referenced corridors come with their tables.

**One table for the alignment.** Tick {{ui:Use the alignment's shared table (every corridor that uses it follows)}} to keep the table with the alignment instead of the corridor. The table you already have becomes the shared one; every corridor of the alignment with the box ticked reads it and follows each change at once (a change to it does not wait for Apply). Untick it and the corridor gets its own copy again. An alignment referenced from another file brings its shared table, and **Reload** refreshes it. {{ui:Save table to a file}} and {{ui:Load table from a file}} keep the table as a CSV file of its own (rate, name, station, slope in %, transition), for other drawings or a spreadsheet.

If a point has both controls, the alignment control gives its position and the super table gives its height (the table wins where both set a height).

## See it
A controlled point shows as a **diamond** on the cross-section view, and on the plan a small cross with its name where its first controlled section stands. Where templates and regions already carry a cross slope per lane, the controls take over only the points they control.

## Saved with the file
The table is stored with the corridor and each control with its template use, not with an offset alignment. Older builds open the file and ignore both. Every change is one undo step.
