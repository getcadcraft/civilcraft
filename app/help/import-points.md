---
title: Import survey points
summary: Open a CSV or text point file, check the column order in the Import points dialog, fix rows that cannot be read, and sort the points into groups.
section: tasks
order: 10
keywords: import points, jobxml, jxl, survey file, total station, field book, raw shots, csv, txt, pnezd, penzd, point file, survey, cogo points, point groups, columns, northing easting
---

A point file is a text file with one point per line: point number, northing, easting, elevation and description in some order, separated by commas, tabs, semicolons or spaces. CivilCraft reads it in the browser and builds a surface from it at once.

## Before you start

- Know the file's column order if you can (PNEZD and PENZD look the same to a computer).
- Know its units. CivilCraft does not convert: set **Units** in the left panel to match the file (see [Units, stations and number formats](topic:units-and-stations)).
- Coordinates can be large (state plane northings and eastings in the millions are fine).

## Import the file

1. Click {{ui:Open}} in the toolbar, or press {{key:Mod+O}}, and choose the file. You can also drag it onto the plan.
   The **Import points** dialog opens with the file name, a **Columns** list set to {{ui:Detect}}, a summary line and the first six points.
2. Read the summary line. It says how many points were read, in which column order, how that order was found, and what separates the columns. The three ways the order is found:
   - "from the header row": the first line names its columns (Point, Northing, Easting, Elevation, Description, or X, Y, Z …). This is the safest.
   - "as chosen": you picked an order in **Columns**.
   - "guessed from the column count and your point row setting (PNEZD) — check that northing and easting are not swapped": there was no usable header. If your files are usually easting first, set **Point rows** to P, E, N, Z, D in [CivilCraft settings](topic:settings).
3. Check the preview table. Its columns are always **Point**, **Northing**, **Easting**, **Elevation**, **Description**, whatever order the file uses. Northings and eastings of a real site are usually clearly different sizes: if they look swapped, the guess was wrong.
4. If the order is wrong, choose the right one in **Columns** (for example {{ui:PENZD — point, easting, northing, elevation, description}}). The summary and preview update at once.
5. Look under the preview for **Rows not read**. Each line names the file line number, the reason and the start of the row. See [Rows that are not read](topic:import-points#rows-that-are-not-read).
6. Click {{ui:Import}}.
   The points appear on the plan, the view zooms to them and the surface is built. The status bar says, for example, "Imported 276 points from site.csv; surface: 546 triangles."

If the project had no name yet, it takes the file's name.

## Open a JobXML survey file

{{ui:Open}} (or dragging it onto the plan) also takes a JobXML survey file, named `.jxl` or `.xml`. CivilCraft tells it from LandXML by what is inside, so a LandXML `.xml` still opens as LandXML. The same **Import points** dialog opens, with no **Columns** list, and shows the number, northing, easting, elevation and code of the first 12 points.

Two kinds of point come in, and the summary counts them apart:

- **Stored coordinates**: records that already hold a northing and easting, such as keyed-in control points.
- **Reduced from shots**: total station observations (horizontal circle, vertical circle, slope distance, instrument and target height), worked out from the station's coordinates and the backsight. The setups are taken in file order, so a point worked out from one setup can be the station or backsight of the next.

**Units.** JobXML stores lengths in metres whatever units the job shows, so **Units in the file** starts at {{ui:Metres}}, and the points are converted to the project's unit. The dialog also says which unit the file says the job shows. If the preview is wrong by a factor of about 3.28, choose feet.

**What is left out** is listed under **Not imported**:

- a record with a missing value or one that is not a number (the other records still import);
- every shot of a station that has no coordinates, or no named backsight with coordinates and a circle reading. Those shots are not placed at 0,0 or in a guessed direction.

A shot to a point that already has stored coordinates does not move it. Of two shots to one name the first is kept; there is no averaging of rounds. A shot with no target height is taken with 0 and counted. Records marked deleted are passed over.

{{ui:Import}} puts the points in place of the ones in the project, and one **Undo** brings the earlier points back.

:::warning
This reader has only been tried on files made for testing it, none from an instrument yet. Check the points against your job's own report. Only the field book is read (not a separate section of reduced points), and no prism constant, atmosphere, curvature or grid scale correction is applied. CivilCraft does not write JobXML, and does not draw lines or surfaces from field codes beyond what a point file does.
:::

To adjust the same observations by least squares instead, use [Survey adjustment](topic:soils-roads-survey-mines-links).

## Give points a second reading

If the file has a column after the point columns that holds another number measured at each point (a depth, a thickness, a level), the dialog shows **Second reading (for cokriging)** under **Columns**. It starts on {{ui:None}}: nothing is guessed. Choose the column (named by the file's first line when it has one) and the summary adds how many points carry a reading and how many had none that is a number (an empty cell or a word). The reading is kept with each point and used only by the **Cokriging** contouring method ([Contours](topic:contours)). Put the column after the description, separated by commas, tabs or semicolons; with spaces between columns the description must be one word.

## Check the groups

Every point belongs to a group named by the **first word of its description**, in capitals: "GRD", "FL 12" and "fl" are groups GRD, FL and FL. Points with no description go in "(no description)".

1. Look at the table under **Points** in the left panel: group, number of points and a **Surface** choice.
2. Every group starts as {{ui:Points}}. Change flowlines, edges of pavement, tops and toes of slope, ridges and similar coded lines to {{ui:Breakline}}. Set groups that should not shape the ground (control points, tree tops, utility poles shot at the top) to {{ui:Left out}}.
3. Click a point on the plan (with {{ui:Select}}) to see its number, coordinates, elevation, description and group in the right panel.

:::warning
A breakline group joins **all** its points into **one** line, in point-number order. That works when each coded line was shot in order with its own code. Two separate flowlines both coded "FL" become one line zig-zagging between them. If your codes are shared, use the {{ui:Breakline}} tool to click the points of each line instead (see [Build and refine the surface](topic:build-surface)).
:::

## Rows that are not read

| Reason shown | What it means | What to do |
|---|---|---|
| "northing or easting is not a number" | A coordinate column holds text | Check the column order, or a stray text row in the middle of the file |
| "elevation is not a number" | The elevation column holds text | Wrong column order, or a description in the elevation column |
| "no point number" | The point column is empty | Number the point, or choose an order without P (NEZD, NEZ …): points are then numbered 1, 2, 3 … |
| "point 12 appears twice (the first one is kept)" | Two rows share a number | Renumber one of them in the file if both are real shots |
| "3 columns, expected 5 (PNEZD)" | The row is short | A broken line, or the wrong column order |

A point with an empty elevation is kept, but it is not used in the surface. The **Points** facts show how many points have an elevation.

Lines starting with `#`, `;` or `//` are comments and are skipped. Blank lines are skipped.

## Replace or add points

Importing again **replaces** all the points; it does not add to them. Your alignments, pads, pipes, drawn breaklines and boundary stay. For a point file the undo history is cleared (a JobXML file is instead one undo step), so save the project first if you may want the old points back. To combine two files, join them in a text editor or spreadsheet before importing (watch for repeated point numbers).

To fix one point without importing again, see [Edit a survey point](topic:edit-points).

## Related

- [Point file formats](topic:point-file-formats): every column order and how headers are recognized.
- [Build and refine the surface](topic:build-surface).
