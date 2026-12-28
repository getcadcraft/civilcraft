---
title: Put a coordinate grid on the plan
summary: Lines of equal northing and easting, or small crosses where they meet, at a round or typed spacing, labeled at the edges, on screen, in PDF plots and in DXF and DWG.
section: tasks
order: 131
keywords: coordinate grid, northing, easting, grid lines, grid ticks, grid crosses, survey grid, graticule, labels, sheet grid
---

A coordinate grid lets anyone read a position off a sheet: lines of equal northing and easting, or a small cross at each meeting point, with the values written just outside. It is in the lab.

Open it with {{ui:Coordinate grid…}}: **Surface**, **More**, or the **Geometry** tab, **Points** group (with a command line you can also type `COORDGRID`).

## Set it up

1. Tick {{ui:Show the grid}}.
2. {{ui:Style}}: {{ui:Lines}} across the covered area, or {{ui:Crosses}} 4 mm wide at every meeting point.
3. {{ui:Spacing}}: with {{ui:Automatic spacing}} on, the spacing is 1, 2 or 5 times a power of ten that puts about 5 to 12 lines across the longer side. Clear it to type your own, in project units. A spacing that would make more than 400 lines one way is refused, and the message gives the smallest spacing for that area.
4. {{ui:Text height (mm on paper)}}: 2.5 mm to start with, 0.5 to 20 mm. Labels and crosses stay that size on paper at any zoom.
5. {{ui:Labels}}: `N 5000` / `E 2000`, or the number alone.
6. {{ui:Cover}}: {{ui:Project extents}} (the drawing, without the tables on the plan), or {{ui:A typed window}} from a lowest to a highest N and E.
7. Choose {{ui:OK}}.

Lines sit on whole multiples of the spacing (5000, 5100, 5200…). Each is labeled at both ends, outside the covered area: northings level at the left and right, eastings below and above, read from the right.

The values are the project's own northing and easting, the same as the status bar shows, including ground or local coordinates. A west and south system is labeled with those N and E values too, not with Y and X. The plan is not rotated, so the lines stay on true grid north and east of the project. Lines of latitude and longitude are not drawn.

## Show, hide and export

- The {{ui:Coordinate grid}} box under **Show** turns the whole grid off and on. Each change of the grid is one undo step, and it is saved in the project file.
- {{ui:Text and labels}} off hides the grid's labels, as it hides the tables on the plan; the lines and crosses stay.
- Zoom extents looks at the drawing only. A PDF plot of the whole project, and DWG and DXF, take the labels into account when they choose the scale, so the labels are on the sheet. A plot of the current view shows what the view shows.
- DXF and DWG hold lines and text on the layer `V-GRID-COOR` at true coordinates.

See also [Set the project's coordinate system](topic:coordinate-systems), [Plot the plan to PDF](topic:plot-pdf), [Export the plan to DXF](topic:dxf-export) and [Plan layers](topic:plan-layers).
