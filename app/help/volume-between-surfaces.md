---
title: Volume between two surfaces
summary: Work out cut, fill and net between any two surfaces by triangle prisms or by grid cells, keep the difference as a volume surface colored by depth, and save the table as CSV.
section: tasks
order: 81
keywords: crossing lines, intersection of two surfaces, where surfaces meet, terrain, volume between surfaces, surface to surface, cut and fill, two surfaces, triangle prisms, grid method, volume surface, depth map, shrink, swell, stockpile, survey comparison, csv
---

Cut and fill do not have to be between the existing ground and the grading. {{ui:Volume between surfaces}} compares **any two surfaces of the project**: the existing ground, the proposed ground, each terrain, and every other surface you hold, such as a survey of another date, a stockpile or the top of rock ([Extra surfaces](topic:build-surface)).

## Work out a volume

1. Choose {{ui:Volume between surfaces}} on the **Surfaces** tab (the **Analyze** group, under its arrow) or in **Surface > More**. A panel opens.
2. **Base surface** is what is there. **Compared with** is what you compare it to. Where the compared surface is higher the difference is **fill**; where it is lower it is **cut**.
3. **Stay inside** limits the volume to an outline: the surface boundary, a parcel, or a closed feature line. Leave it as it is to count everywhere both surfaces exist.
4. Choose the method (below).

The result gives **Cut**, **Fill** and **Net** (fill minus cut, with "fill" or "cut" after it), the **area of cut** and the **area of fill**, and the **largest depth of cut** and **largest height of fill**. Volumes are in cubic yards in a feet project and cubic meters in a meter project. Only the ground where both surfaces (and the outline) exist is counted; the result line says so when the surfaces overlap only in part.

**Example: topsoil to be stripped.** Make a copy of the existing ground 0.30 lower with [Offset surface](topic:build-surface), then compare the existing ground (base) with it: the cut is the plan area times 0.30.

## The two methods

- **Triangle prisms** lays one surface over the other, splits the triangles where they cross and where the surfaces pass through each other (the line where the difference is zero), and adds up exact prisms. Every breakline and edge counts fully, because the triangles themselves are used, not samples. This is the exact method and the one to use for a quantity you will be held to.
- **Grid cells** reads both surfaces at the center of square cells, the way the Earthwork block does. Type a **Cell size** in project units (5, or 2.5), or leave it empty for an automatic size of about 250,000 cells. A size that would need more than 4 million cells is raised, and the result line says so. Smaller cells follow edges more closely.

The result line names the method and, for the grid, the cell size and number of cells. For the same two surfaces the two methods agree to within the grid's cell size; a pyramid or a pair of planes you can work out by hand gives the prism method's answer exactly.

## Shrink and swell

Type **Shrink** (the percent of the cut lost when it is compacted into fill) and **Swell** (the percent a cut grows when it is dug). Three more lines appear: **Cut usable after shrink**, **Net after shrink** (usable cut minus fill: "spare cut" to take away, or "short" to bring in) and **Cut as loose volume**. Cut and fill themselves stay volumes in place; the factors change only these lines.

## Keep it as a volume surface

{{ui:Keep as volume surface}} stores the comparison with a name you give it (one undo step; it is saved in the project file). The kept volume surface:

- is listed with the other surfaces (**Extra surfaces**, in the Surface section), with its cut and fill, a **Show** box, **Open** and **Remove**;
- is drawn on the plan **colored by depth**: warm colors for cut, cool colors for fill, darker for deeper, with a **legend** in the corner and a dashed line where there is **no cut and no fill**;
- can have **spot depths** written on the plan (+ is fill, − is cut) with the box in the panel;
- is **worked out again whenever either surface changes**, so the numbers and colors follow an edit to the ground, the grading or a survey.

Only the definition (the two surfaces, the outline, the method, the factors) is saved, so old files and other builds are not affected. If one of its two surfaces is removed, the row says so and keeps the definition. **Open** brings a kept volume surface back into the panel; change what you need and choose **Update**.

## Keep the lines where the surfaces cross

The dashed line on the plan is where one surface passes through the other. {{ui:Keep crossing lines}}, beside {{ui:Keep as volume surface}}, adds it to the project as **feature lines** you can select, edit and export.

- Each line is **3D**: every vertex lies on both surfaces and takes its elevation from them. A crossing that closes on itself becomes a closed line; an open one ends where the surfaces stop overlapping, or stop differing.
- The lines are named **Crossing: base / compared**, numbered when there are several, and the first one is selected. The line under the buttons says how many were added and their total length, measured in plan.
- One {{ui:Undo}} removes all the lines of one press.
- The lines are a **snapshot**. They do not follow later edits, and pressing again **adds a fresh set**; it does not update or replace the earlier one. Delete the old lines yourself.
- They change no surface: their use is set to none. Change that in the line's properties if you want one as a breakline.
- In DXF and DWG they are 3D polylines with the elevations.
- If one surface is wholly above the other, you are told that the surfaces do not cross and nothing is added. A very long crossing is split into parts of at most 10,000 vertices, and you are told.
- It needs **Triangle prisms**; with **Grid cells** the button is off, because grid cells have no crossing line.
- A crossing that runs **exactly along an edge shared by two triangles** of a surface is not found (the dashed line does not show it either), so that stretch is missing. Draw it as a feature line if you need it.
- A side slope of the grading can leave a short end piece where it meets the ground: look at the ends and trim what you do not want.

Terrains can be chosen as the base or compared surface too (a kept volume surface that uses a terrain is drawn on the plan, not colored in the 3D view).

## Save the table

{{ui:Save as CSV}} writes a file with the surfaces, the outline, the method, every number above with its unit in its own column, and the shrink and swell used. Open it in a spreadsheet to send with a quantity statement.

## Things to know

- The colors are drawn on the plan only for now; the volume surface is not shown in the 3D scene.
- Surfaces of several million points are slow: the prism method has to lay millions of triangles over each other. Use an outline to limit the area. The plan draws up to 400,000 pieces; the numbers always count all of them.
- A face that stands straight up has no plan area and adds nothing. Volumes by layers of soil and a report by station along an alignment are not part of this tool.
- To compare the existing ground with the grading as the Earthwork block does, choose **Existing ground** and **Proposed ground**; the proposed ground is offered once a pad or corridor grades without problems.
