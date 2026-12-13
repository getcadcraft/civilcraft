---
title: Civil input
summary: Type a point instead of clicking, as a station and offset or as a northing and easting, with an optional elevation, for any command that asks for a point.
section: tasks
order: 36
keywords: civil input, station offset, northing easting, coordinates, elevation, input, accudraw, type a point, bearing and distance, alignment, surveyor, place point, feature line, pad, parcel, drawing, line, arc, circle, STAOFFSETINPUT, CIVILINPUT, x y
---

**Civil input** (called Station and offset input before) is a switch. While it is on, a small panel takes a point you type, in place of a click on the plan. Whichever command is waiting for a point takes it exactly as it would take a click: Design point, Feature line, Pad, Parcel, Alignment, Ramp, Mass, Fence, Parking lot, every tool of the Drawing tab (line, polyline, arc, circle, rectangle, and the base, center and second points of move, copy, rotate and offset), and any Pick button.

## Use it

1. Start the command you want, for example **Design point**, **Line** or **Feature line**.
2. Choose {{ui:Civil input}} (Geometry tab, Points group; or type CIVILINPUT. STAOFFSETINPUT and SOINPUT still work). The panel opens.
3. At the top, choose how you will type the point: **Station and offset** or **Northing and easting**. The choice is remembered.
4. Type the point and press {{key:Enter}} or {{ui:Use this point}}. The command gets the point. As you type, a mark on the plan shows where it will be.
5. Type the next point. Press {{key:Enter}} in the plan to finish the line or shape as usual.

### Station and offset

Pick the alignment (the list, or {{ui:Pick}} and click it), then type the **Station** (10+50 or 1050.5) and the **Offset**. Offsets are measured square to the alignment, **right of the direction of travel is positive**: -3 is left, L 3 is 3 to the left, R 4 is 4 to the right. A station beyond either end of the alignment is refused. The panel reads the northing and easting the numbers make.

### Northing and easting

Type the **Northing** first, then the **Easting**, in the project's units (commas are fine: 1,250,400.25). If an alignment is chosen, the panel reads the station and offset of the point you typed, and says when it lies beyond the end of the alignment.

## Elevation

Check **Elevation** and type a value in the box beside it. The typed elevation goes with the point for the commands that keep an elevation:

- **Design point**: the point's elevation (this wins over the elevation box of the tool).
- **Feature line**: the vertex's elevation. **Breakline**: a typed place with an elevation is a vertex (without one it still needs a survey point).
- **Drawing tools**: each vertex of a line, polyline or arc; a circle takes the elevation of its center and a rectangle that of its first corner. Tracing a drawn shape as a feature line reads the ground again.
- **Pad**: the pad's level is the elevation of its first corner that has one.
- **Pipe**: the new structure's rim elevation.
- **Pick buttons** that ask for an elevation take it.

Parcel, Alignment, Ramp, Mass, Fence and Parking lot keep no elevation at their points and ignore it. **Unchecked**, every command uses its own rule (the ground, or its current setting), as always. If the box is checked but empty or not a number, nothing is placed and the panel says so.

## Bearing and distance for the next point

Open **Bearing and distance for the next point**. Type a **Bearing** (N 45-30-00 E, S 10 W, or AZ 135.5) and a **Distance**, then press {{ui:Next point}}. The point is that far from the last point entered or clicked. It works in both ways of typing, and the Elevation box applies to it too.

## Turn it off

Close the panel or choose the command again. Clicking on the plan works as before at any time while it is on.

## Good to know

- With no command waiting for a point (the Select tool and nothing else running), the panel says so and does nothing.
- The typed point is used exactly: it is not pulled onto a survey point or a snap near it, as a click is.
