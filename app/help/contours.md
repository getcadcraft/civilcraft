---
title: Read contours, elevations and slopes
summary: Set the contour interval and major contours, show elevation bands, aspect, slope arrows and triangles, and read ground elevations under the pointer.
section: tasks
order: 30
keywords: contours, contour interval, major contours, labels, elevation bands, slope arrows, triangles, spot elevation, surface analysis, elevation analysis, slope analysis, aspect, aspect analysis, slope direction, which way slopes face, north facing, south facing, orientation
---

The surface is shown with contours as soon as it exists. Everything in this topic is set under **Display** in the left panel. Display settings change only what you see (and what you export); they are not undo steps.

## Set the contour interval

1. Under **Display**, choose a value in **Contours every**.
   - In feet: 0.25, 0.5, 1, 2, 5, 10 or 20 ft.
   - In meters: 0.1, 0.25, 0.5, 1, 2, 5 or 10 m.
2. Choose **Major every**: the 2nd, 4th, 5th or 10th contour.
   Major contours are drawn heavier and labeled with their elevation. They fall on whole multiples of the major spacing (with 1 ft contours and every 5th major: 245, 250, 255 …).
3. Turn {{ui:Contour labels}} off if the labels crowd a small plot.

A new project starts at 1 unit with every 5th contour major. Contours bend at breaklines; if they cut straight across a flowline or ridge, that line is not a breakline yet (see [Build and refine the surface](topic:build-surface)).

:::note
Contours are drawn only when there are no more than 2,000 levels between the lowest and highest point. On a site with a lot of relief and a very small interval, the plan shows no contours at all: choose a larger interval.
:::

## Smooth the contours

Contours are traced as straight pieces, one across each triangle of the surface, so they turn a small corner at every triangle edge. **Contour smoothing** under **Display** rounds those corners:

- **None (straight pieces)**: the traced lines as they are. This is what a new or older drawing shows.
- **Light**: corners rounded a little. A line never moves more than 10% of the way toward the next contour, and never farther from its straight piece than one sixth of that piece's length.
- **Strong**: a flowing curve. A line never moves more than 25% of the way toward the next contour, and never farther from its straight piece than one third of that piece's length.

With either choice a smoothed contour still crosses every triangle edge at the same point as the traced one, stays inside the triangle each piece crosses, and so can never cross or touch another contour. Where a contour crosses a breakline or the boundary it keeps its sharp bend. The smoothed lines are the ones plotted and exported (DXF, DWG, PDF, GIS and 3D), with more vertices than the traced lines.

Smoothing changes only the drawn lines. Elevations, volumes, profiles and sections are still read from the surface itself. A contour that passes exactly through survey points (a point at 250.00 on the 250 contour) keeps a small corner at each such point.

## How the surface behind the contours is made

Contours follow the surface, and the surface follows the **Contouring method** under **Surface** in the left panel. The default, **Triangulation with linear interpolation**, joins your points into triangles and keeps every point and breakline exactly. The other methods fit a regular grid to the points first (kriging, minimum curvature, natural neighbor, inverse distance and others), which gives rounder contours between points but does not pass exactly through every point; the surface report under **Surface** says how far off the result is at your points.

**ABOS (approximation based on smoothing)** is one of the gridded methods. It has two settings of its own: **Smoothness** (0.5 to start; lower is smoother) and **Accuracy** (1 to start: the surface is brought to within 1% of the site's height range at your points; type a smaller number for a closer fit). If it cannot reach the accuracy on the grid it has, the surface report says so: type a smaller **Grid spacing**.

**Cokriging (the height helped by a second reading)** is also a gridded method. It is for ground with a second number measured on some of the points (a depth, a thickness, a level) that follows the height: when you add points from a drawing's blocks you can keep a block attribute as the point's **Second reading** (see [Open a DWG or DXF drawing](topic:open-dwg-dxf)). A point may carry a second reading with no height at all; such a point only helps the estimate and is never a ground point. The method uses one spherical structure for the heights, the second reading and the way the two move together, and gives the surface report's cross-correlation and the number of points that carry a second reading. It needs a second reading on at least 8 points and at least 8 of those with a height; with fewer, or none, it is kriging and the surface report says so. A point gets a second reading from a block attribute (see above), from a column of the file you import ([Import a point list](topic:import-points#give-points-a-second-reading)), or typed in its **Second reading** box under **Properties** ([Edit points](topic:edit-points#change-a-points-values)); points from a survey file with no such column, from a cloud or made by a design tool carry none. If the second reading does not follow the height, cokriging is no better than kriging and can be slightly worse: compare the RMS in the surface report.

## Build one area with its own method

One method for the whole site is the start. To build part of the ground a different way (kriging in a pond, inverse distance on a hillside), draw or pick a closed outline, then in **Properties** with nothing selected open **Merge and clip** and click {{ui:Add a ground area}}. Choose the **Shape**, then under **Ground method inside** the method for that area and its own **Power** or **Smoothness** and **Accuracy** where the method has them (see [Merge and clip](topic:merge-and-clip#build-the-ground-inside-a-shape-a-different-way)).

The surface is built with the whole-site method everywhere and again with the area's method; inside the area's edge the two blend over two grid steps, so there is no step in the surface at the edge. The grid spacing is the whole surface's. The surface report has a line for each area, naming the method it used. The start, {{ui:The same as the whole surface}}, builds the area like the rest.

## Read an elevation anywhere

Move the pointer over the plan. The status bar shows:

- **E** and **N** under the pointer
- **Ground** and the existing ground elevation there, interpolated on the triangle under the pointer
- **Graded** and the proposed elevation, where a pad or corridor has changed the ground
- "Off the surface" outside the surface

To read a survey point exactly, choose {{ui:Select}} and click the point: the right panel shows its number, easting, northing, elevation, description and group.

## Show elevation bands

1. Tick {{ui:Elevation bands}}.
   The surface is filled with color from low (blue-green) to high (ochre-brown). A legend under the checkboxes lists each band's elevation range.
2. Choose how many bands in **Bands**: 5, 8, 10 or 12. The bands split the range from the lowest to the highest elevation into equal steps.

Bands are for looking only. They are not exported to DXF or plotted to PDF.

## Show slope arrows

Tick {{ui:Slope arrows}}. A short arrow on each triangle large enough to hold one points downhill. Flat triangles get no arrow. Arrows are a quick check for drainage direction; the slope value itself is not labeled yet.

## Show which way slopes face

Tick {{ui:Aspect}}. Each triangle of the surface is filled with the color of the compass direction its ground falls toward: north, northeast, east, southeast, south, southwest, west or northwest. Gray is flat ground. A north-facing slope falls to the north, the same way its slope arrow points.

The legend under the checkboxes lists the nine directions with their color, plan area and percent of the surface, and the total. The areas use the area unit of your settings.

- **Flat below** is a slope in percent, 2 to start. Ground less steep than this counts as flat.
- {{ui:Save CSV}} saves direction, area (in the project's unit, sq ft or sq m) and percent.
- {{ui:Elevation bands}} and {{ui:Aspect}} both fill the surface, so ticking one unticks the other. Contours, slope arrows and triangles draw over the colors. While the cut and fill map is shown, it takes their place.
- The colors follow the surface the plan shows, existing or proposed.
- Directions are measured from grid north (the project's Y axis), not true north.
- The colors are in the plan view; the 3D view does not show them. Like the bands, they are not exported to DXF or plotted to PDF.

## Show triangles, points and edges

- {{ui:Triangles}} draws the TIN's edges. Turn it on to check how the surface connects the points, especially along breaklines and at the outside.
- {{ui:Points}} draws each survey point; {{ui:Point labels}} adds its number, elevation and description (or less: see **Point labels** in [CivilCraft settings](topic:settings)).
- {{ui:Breaklines}} draws breaklines (and the boundary) in orange.
- {{ui:Surface edge}} draws the outline of the surface.

## Existing or proposed

Once a pad or corridor grades without problems, **Surface** under **Display** offers {{ui:Proposed (graded)}}. The contours, bands and arrows then show the graded surface, so you can see the new ground and the daylight around it. Switch back to {{ui:Existing ground}} to see the survey.

## What gets exported

DXF and PDF output follow these settings: what you have turned off is not written, and the contours are those of the surface shown. Elevation bands are never exported.
