---
title: Grade a building pad
summary: Draw a flat pad, set its elevation and cut and fill slopes, and let CivilCraft daylight it to the existing ground and add it to the proposed surface.
section: tasks
order: 70
keywords: retaining wall, retaining walls, vertical side, wall instead of slope, side slope per side, embankment, grading, pad, building pad, daylight, feature line, grading group, cut slope, fill slope, finished grade, proposed surface, site grading
---

A pad is a flat area at one elevation. From its edge, CivilCraft grades outward at your cut slope where the ground is higher than the pad and at your fill slope where it is lower, until the slope meets the existing ground. That meeting line is the daylight line. The pad and its slopes replace the existing ground inside the daylight line to make the proposed surface.

## Draw the pad

You need an existing ground surface first.

1. Press {{key:G}}, or click {{ui:Pad}} (Site tab, Site design group; in the classic layout, the **Design** group).
   The hint says "Pad: click its corners. Enter or double-click finishes, Backspace drops the last, Esc cancels."
2. Click the corners of the pad in order, either way round. A blue outline follows the pointer.
3. Press {{key:Enter}} after the last corner (at least three).
   The pad is drawn and selected. It starts at the ground elevation at its middle, rounded to 0.1, with a 2 : 1 cut slope and a 3 : 1 fill slope. The status bar says, for example, "Pad 1 at elevation 254.3 (the ground at its middle), cut 2:1, fill 3:1. Change them in Properties."

:::warning
Finish with {{key:Enter}}. Double-clicking also finishes, but in this build it drops the corner you double-clicked. Click the last corner once, then press {{key:Enter}}.
:::

The pad outline must not cross itself ("The pad outline crosses itself.").

## Set elevation and slopes

With the pad selected, the right panel shows **Pad**:

1. **Name**.
2. **Elevation**: the pad's flat elevation. If corners carry their own elevations (the corner table, or a ramp), changing it raises or lowers the whole pad: every corner moves by the same amount. A pad and its corners lie between -1,000,000 and 1,000,000.
3. **Cut slope** and **Fill slope**, as H:V (2 means 2 : 1), from 0.01 to 100. For a vertical side use a retaining wall (below).
4. **Pad area** and **Corners** are shown for reference.

Press {{key:Enter}} after each value. The daylight line, the proposed surface and the volumes update at once.

Under the fields, a line reads for example "Daylight line: 48 slope lines (20 in cut, 28 in fill), farthest 31.20 ft out." The plan shows the daylight line and the slope lines in magenta.

## How the daylight is found

- Slope lines leave each edge square to it, about every twentieth of the pad's size.
- At outside corners they fan out every 10°, so the slope wraps round the corner.
- At inside corners one line runs along the bisector, where the slopes from the two edges meet.
- Each line climbs at the cut slope or falls at the fill slope until it reaches the ground.

## Slopes per side and retaining walls

Under **Sides and retaining walls** in the Properties of a pad, a platform or a berm, each side can be graded its own way. Side 1 runs from the first corner you clicked to the second, side 2 from the second to the third, and so on.

- **All sides**: **Sloped** uses the cut and fill slopes above on every side; **Vertical: retaining walls** puts a wall on every side.
- Per side: **Slopes above**, **Its own slopes** (type a cut and a fill slope for that side) or **Vertical (retaining wall)**.
- Type a slope as `3` or `3:1` (horizontal to 1 vertical), `33%` or `18.4°`, from 0.01 to 100 to 1; it is shown as H:1. The pad's own **Cut slope** and **Fill slope** take the same.
- A vertical side has no embankment: a retaining wall runs along the edge, from the pad down to the existing ground (in fill) or from the ground down to the pad (in cut). **Wall thickness** (0.3 m or 1 ft to start with) is how far the ground steps from the pad edge to the existing ground; it can be 0.001 to 100. Cut and fill volumes leave out the embankment that side no longer has.
- Where a wall meets a sloped side, the slope wraps round the end of the wall; two walls meet in a miter.
- Under the fields: the walls' length, exposed face (height × length), tallest and average height.

The plan draws each wall's outer face with short ticks across it and its height at both ends and at its tallest (on the retaining walls layer, which also goes into DXF and DWG). The 3D view shows the walls as solids (Show › Retaining walls), and GLB, OBJ and USD exports include them. Sections across the edge show the step.

**Warnings** (in Properties, and in the Problems panel): a wall higher than **Warn above a wall height of** (1.0 m or 3.3 ft to start with) "may need an engineered wall or a permit; check local rules", and, when you type the **Steepest slope the soil stands**, any side whose cut or fill slope is steeper than that. They are warnings: the grading still builds. Every change is one step for {{key:Mod+Z}}.

## Move corners

Select the pad, then drag a square grip at a corner. Each drag is one undo step. An easting or northing typed in the **Corners** table lies between -100,000,000 and 100,000,000. Adding or removing a corner is not available yet: delete the pad and draw it again.

## When it does not grade

The status bar says what is wrong as soon as a change is applied or a corner is moved, and a red box under **Earthwork** names the pad and the problem:

| Message | What to do |
|---|---|
| "3 slope lines run off the surface before meeting it: the pad is too close to the surface's edge or too high/low." | Move the pad in from the edge of the surface, or bring its elevation nearer the ground. |
| "The daylight line crosses itself (slopes from different sides of the pad run into each other). Reshape the pad or change the slopes." | Typical for narrow or L-shaped pads in deep cut or high fill. Widen the pad, flatten the difference, or steepen the slopes. |
| "The pad outline crosses itself." | Redraw the corners in order around the pad. |

A pad with a problem is left out of the proposed surface and the volumes until it is fixed.

## See the result

1. In the project browser, under **Site surfaces**, click {{ui:Proposed (graded)}}. (In the classic layout, set **Surface** to it under **Display**.)
   The contours now run flat across the pad and follow the slopes out to the daylight line.
2. Move the pointer over the pad: the status bar shows **Ground** and **Graded** elevations.
3. Read cut and fill under **Earthwork**; see [Earthwork volumes](topic:volumes).

A change to a pad's elevation, slopes or walls waits for {{ui:Apply}} and re-grades once (see [Pads and corridors wait for Apply too](topic:build-surface)).

Pads are graded after corridors, in the order they were drawn. A later pad replaces anything earlier inside its own daylight line.

## Delete a pad

Select it and press {{key:Delete}} (on a Mac, Fn and delete), or click {{ui:Delete}}.

## Not built yet

Pads are flat: sloped pads, feature lines with varying grade, benches, and grading to a distance or elevation target are not available yet. See [Not built yet](topic:not-built-yet).
