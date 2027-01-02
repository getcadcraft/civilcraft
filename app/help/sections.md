---
title: Sample lines and cross sections
summary: Cut sections square to an alignment, see the ground, the design and the cut and fill at each station, and get volumes by average end areas.
section: tasks
order: 55
keywords: mass haul, mass diagram, balance point, shrink, swell, haul distance, borrow, waste, section sheets, cross section sheets, sections pdf, sections, cross sections, sample lines, section view, cut, fill, areas, average end area, end area volumes, earthwork, station, offset, csv
---

A cross section shows the road the way it will be built: across the alignment at one station, the existing ground, the design (the corridor or pad graded in) and the cut and fill between them.

## Add sample lines

1. Choose **Geometry > Sections > Sample lines...** (or type SAMPLELINES). With an alignment selected the panel opens on it; otherwise click an alignment on the plan (Esc cancels). In the panel click {{ui:Add sample lines}}. The alignment's Properties shows the spacing in one line with an **Open Sample lines** button.
2. Set **Every** (the spacing: 50 ft or 20 m to start), **Left width** and **Right width** (how far each section reaches from the centerline).
3. To cut a section at a particular station, type it in **Add a station** (for example `2+35`) and press {{key:Enter}}.

Sections are cut at every whole multiple of the spacing, at both ends of the alignment, at the start and end of every curve (PC and PT), and at the stations you add. When that would be more than 2,000 sections, the ends, the curve points and your added stations stay, the others are cut at the smallest whole multiple of the spacing that fits (every 10 ft instead of every 5 ft, for example), and the panel, the section view and the CSV files say so. The sample lines show on the plan as gray lines across the alignment; they also go out in DXF, DWG and PDF on layer C-ROAD-SCTN. Every change is one step: {{key:Mod+Z}} undoes it.

## The section view

Open it with {{ui:Section view}} in the alignment's **Properties**, {{ui:Sections}} under **Surface** › {{ui:More}}, or {{key:X}}. It takes the place of the profile view under the plan.

- Step through the sections with the arrows in its bar, the station list, or {{key:Left}} and {{key:Right}} with the section view focused ({{key:Home}} and {{key:End}} for the first and last).
- The gray line is the existing ground, the red line the design. Cut is shaded orange, fill green. Corridor points are marked: CL (centerline), EOP (edge of pavement), SH (shoulder) and DL (daylight).
- The header gives the station, this section's cut and fill areas and the vertical exaggeration. **Fit** fills the panel; choose 1× to see the section true to scale.
- The thick line on the plan shows which section is on screen.
- **Larger:** the arrows button in the bar makes the section view fill the drawing area ({{key:Esc}} or the button brings it back), and dragging the thin edge above it sets your own height (see [Design a vertical profile](topic:profile)).
- **Zoom and pan:** the wheel zooms about the pointer, and dragging moves the view. {{ui:Fit}} (or {{key:F}}, or a double click) fits the whole section again.

Where a parcel side, or a line with a right of way or property line style, crosses a sample line, the section shows a tick on the existing ground with **R/W** or **P/L** above it, in the view and on section sheets. A parcel made by **Right of way** shows R/W; other parcels show P/L, and easement parcels show nothing. To change it, select the parcel and set **In cross sections** in Properties. An existing ground surface is needed.

## Measure in a section

1. Click {{ui:Measure}} in the section bar, or press {{key:M}}. The hint says "Click the first point, then the second."
2. Click two points. Each one snaps to the end of a line or a corridor point (CL, EOP, SH, DL); hold {{key:Alt}} for a free point.
3. The readout gives the horizontal distance (ΔH), the vertical distance (ΔV), the slope in percent with its ratio, and the straight length, in the project's units.

Click again to start a new measurement. {{key:Esc}} clears it, and {{key:M}} turns Measure off.

## Section sheets

{{ui:Section sheets (PDF)}} under **Sample lines** puts every section on PDF pages, in rows from left to right and top to bottom in station order. Choose the **Paper**, the **Plan scale** (the horizontal scale of the sections) and the **Profile exaggeration** (1×, 2×, 5× or 10×); the dialog says how many sections fit on a page and how many pages that makes.

Each section shows a grid with offsets and elevations, the ground (dashed), the design, cut and fill shaded (orange and green), the corridor points, and under it its station and its cut and fill areas. Every section on the sheets is drawn the same size, tall enough for the biggest one; when that does not fit the page at your exaggeration, CivilCraft uses the largest one that does and says so. The title strip names the alignment, the stations on that page, the scales and "Sheet 1 of 3".

## What cut and fill are measured to

A corridor can have layers under the pavement: pavement courses, template components, track. The select **Volumes measured to** in the section bar chooses what cut and fill run to:

- **Bottom surface** (the start): to the bottom of those components, so the cut includes the depth of the pavement build-up. The bottom of a terrain template's layers counts the same way (topsoil on a pad, base under a parking lot), and the earthwork totals follow it too.
- **Top surface**: to the top of the design only, as before components counted.

A terrain template that lies on the **natural terrain** (topsoil under the ground, to be stripped) works the other way round. Its layers are removed first, and that depth counts as cut. The design is then compared with the stripped ground, so fill over stripped topsoil counts as fill: with a pad raised 2 above the ground and 0.5 of topsoil, the bottom surface shows 0.5 more cut and 0.5 more fill than the top surface, and the net (fill less cut) is the same in both. Earlier builds capped the design at the stripped ground there and showed a fill of 0 wherever such a template lay; the Earthwork block and the volume figures now show the fill. To see cut and fill without the strip, set **Volumes measured to** to Top surface.

The areas in the header, the volumes below, the CSV and the mass haul all follow this choice, and it is saved with the project.

## Volumes by average end areas

Between two neighboring sections, the volume is the average of their two areas times the distance between their stations. The bar shows the totals for the alignment, and {{ui:CSV}} downloads every section's areas and volumes with running totals (cubic yards for feet projects, cubic meters for metric ones).

**Properties** shows the same totals next to the grid-method volumes from [Earthwork volumes](topic:volumes). The two are different approximations: closer sections bring them closer, and on a straight road on flat ground they are the same.

:::note
Cut and fill are counted only inside the graded areas (a corridor's or a pad's daylight lines), as the grid method does. Without a corridor or pad the design is the ground, so a section shows no cut or fill.
:::

## Mass haul

**Mass haul** under **Sample lines** draws the mass-haul diagram from the same end-area volumes: along the stations, the running total of cut less fill.

- **Shrink (−) or swell (+) of the cut** says what a cubic yard of cut makes once it is placed as fill: −10 % (the starting value, a placeholder) means it shrinks to 0.9; rock that swells might be +5 %. Use your geotechnical report's figure.
- Where the line rises the road is in cut; where it falls, in fill. Above zero (shaded orange) earth moves up station; below zero (green), down station.
- **Balance points** are where the line crosses zero: between two of them the cut and fill balance. The table lists each balanced stretch, the volume moved (its highest or lowest point) and the average haul distance (the shaded area divided by that volume).
- Where the line ends off zero, what is left over is **waste** (above) or **borrow** (below). In that last stretch only the earth beyond the level it ends on counts as moved.

**CSV** saves the mass ordinate at every section, the stretches and the factor.


## Cross sections in a file of their own
Sample lines belong to the file you are in, also on an alignment referenced from another file (see Corridors). A file made for cross sections gets its ground and corridor by referencing the alignment with **Also bring the source file's ground** and **Also bring the corridors on that alignment** ticked (see Corridors): the panel then says that its sections cut the brought ground and corridors, and the areas equal the source file's. Without them the file needs its own ground (open or import the survey points or a surface) and a corridor on the alignment; the Sample lines panel says when the ground is missing.
