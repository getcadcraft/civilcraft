---
title: Draw parcels and write their legal descriptions
summary: Draw a parcel by its corners or enter the calls from a deed or plat, check how well the calls close, label bearings and distances on the plan, make any course a curve, and copy a draft legal description.
section: tasks
order: 95
keywords: right of way, ROW, road reserve, strip, corridor width, parcels, lots, property lines, boundary, deed, plat, metes and bounds, bearing, distance, closure, misclosure, precision, legal description, point of beginning, curve, radius, area, acres, parcel table, course table, schedule, line table, curve table, parcel style, hatch, fill, pattern, easement, shading, open space, tint
---

Parcels sit on the plan with the bearing and distance along each straight course (a curve shows its radius, length and central angle) and their name and area in the middle. They go into the PDF plot and the DWG and DXF exports, on the layers `V-PROP` (lines) and `V-PROP-TEXT` (labels), unless a parcel style puts them elsewhere (see **Parcel styles and hatching** below). Everything is under **Parcels** in the right panel when nothing is selected.

## Draw a parcel

1. Click **Draw a parcel**.
2. Click the corners, starting at the point of beginning. A click near a survey point takes that point's exact place.
3. Click the first corner again, or press {{key:Enter}}, to finish. {{key:Backspace}} takes back the last corner; {{key:Esc}} drops the corners so far; press it again to leave the tool.

## Enter the calls from a deed

1. Click **Enter deed calls**.
2. Say where the calls start: a survey point's number, or a northing and easting.
3. Type or paste the calls, one a line:
   - a line: a bearing and a distance, such as `N 45°30'15" E 125.50`. `N45-30-15E`, `N 45 30 15 E`, `N 45.5 E` and azimuths (`AZ 45°30'15"`) work too, and "thence", "feet" and commas between the words are ignored; a comma inside a number belongs to it (`125,50` is 125.50).
   - a curve: `C R 300 L 52.36 right` (radius and arc length), or `C R 300 D 10°00'00" left` (radius and central angle). A curve follows on from the course before it; when it does not, add its chord bearing: `C R 300 L 52.36 right CB N 50 00 00 E`.
   - `#` starts a comment line.
4. As you type, the dialog shows the length of the calls, the **misclosure** (how far from the start they end, and in which direction), the **precision** (the length divided by the misclosure, 1 : 10,000 and so on) and the area. Lines it cannot read are listed with their line numbers.
5. **Add the parcel**. When the calls do not close, the parcel closes with a straight course across the gap: check the calls against the deed. To spread a field traverse's error over its courses, adjust it first.

## Lot numbers and renumbering

**Renumber** (under **Parcels** in the right panel, and in a parcel's Properties) names parcels in a series, such as Lot 101, Lot 102. It is in the lab.

1. Choose **Ticked parcels** or **All parcels**.
2. Type the **Prefix**, the **First number** and the **Step**. A space goes between the prefix and the number, unless the prefix ends in punctuation such as `A-`.
3. Choose the **Order**: **As listed**, **Left to right** (by the middle of each parcel, then top to bottom), or **Along a picked line** (press **Pick the line**, click its start and then its end).
4. The dialog shows the first and last name it will give, and says when a parcel outside the renumbering already has one of them. Press **Renumber**.

It is one step: {{key:Mod+Z}} puts the old names back. Labels on the plan, parcel tables and the Land records lists show the new names at once.

A parcel you draw or enter next takes the next free number: after Lot 101 to 104 it is Lot 105. The series is the one you last renumbered; in a drawing opened again it is the prefix most parcels share.

## A right of way along an alignment

A right of way is the strip of land along a road. **Right of way** (under **Parcels** in the right panel, or **Geometry**, **Alignments**; you can also type `RIGHTOFWAY`; a parcel's Properties have the button too) makes it as one parcel from an alignment. It is in the lab. The plan needs an alignment first ([Lay out a horizontal alignment](topic:alignment)).

1. Choose the **Alignment**. The one that is selected is chosen for you.
2. Type **Width left** and **Width right**, as seen looking along increasing stations. The first one you type fills the other too, until you type that one. One of them may be zero.
3. Leave **Start station** and **End station** empty for the whole alignment, or type the stations where the strip starts and ends, such as `10+00`.
4. The outline shows on the plan as you type, and the panel shows its area.
5. Click **Make** (or press {{key:Enter}} in a box). One parcel is added, named after the alignment; a second one from the same alignment gets a number after the name. {{key:Mod+Z}} takes it away in one step. {{key:Esc}} closes the panel without adding anything.

For example, a width of 10 on each side of a whole alignment gives a strip 20 wide, and its area is 20 times the length of the alignment where the alignment is made of straights and circular curves.

The strip is straight where the alignment is straight. Along a circular curve of radius R its sides are curves of radius R less the width on the inside and R plus the width on the outside. Both ends are square across the alignment. A spiral is followed by short straight courses that stay within the **Spiral tolerance** of the true line (0.01 project units to start with), and the panel says how many stand for each spiral. A smaller tolerance gives more courses; a parcel holds at most 5,000 corners.

At an angle point (two straights with no curve between them) each side of the strip meets in a corner.

Some strips are refused, and nothing is added: a width that is not smaller than the radius on the inside of a curve, a width too large for the straights beside an angle point, an angle point that turns more than 170 degrees or meets a curve directly (give it a curve), and a strip that would cross over itself. The panel says which, and names the station where there is one.

The parcel is then an ordinary parcel, with courses, labels and a legal description, and it is in the PDF plot and the DWG and DXF exports. It does not follow the alignment: after you change the alignment, delete the parcel and make a new one.

Widths that change along the way, rounded corners where two roads meet, cutting the parcels the strip crosses, and takings or easements beside it are not part of this tool.

**Widths that change.** Open **Widths that change along the alignment** and type a table for a side: one line for each place, a station and an offset. The offset changes evenly between lines and follows the alignment. Add the word `straight` after a line to run one straight line to it from the line before. Two lines at the same station make a step. A side with no table keeps its one width.

**Leave the ends open** draws no lines across the road at the first and last station. **Make a parcel for each side** makes a left and a right parcel, bounded on the alignment side by the alignment (that side is not drawn). The panel shows the area of each side either way. Free-hand lines and arcs that are not tied to the alignment are not part of this tool: enter them as deed calls, or draw them on the Drawing tab.

## Curves

In a parcel's **Properties**, each course has a **Radius**. Type one to make that course a curve through the same two corners (a radius smaller than half the distance between the corners cannot reach, so it is refused), and choose **Right** or **Left** in **Curves**: a curve to the right has its center to the right of the direction of travel, as in a deed. Clear the radius to make it straight again. A curve may turn more than 180°, as around the end of a cul-de-sac: enter it as a deed call, such as `C R 50 D 270°00'00" left`. It keeps going the long way round when you change its radius or its side. Each change is one step: {{key:Mod+Z}} undoes it.

## The legal description

A parcel's Properties end with its legal description, written from the drawing:

- "Beginning at" the **Point of beginning** you type (for example "the northeast corner of Lot 4"), else the first corner's northing and easting, or the survey point the calls started from.
- "thence" each course: a bearing and a distance, or a curve with its radius, arc length, central angle, and chord bearing and distance.
- "Containing" its area in square feet and acres (square meters and hectares in a meter project).

**Copy** puts it on the clipboard; **Download as text** saves it as a `.txt` file.

:::warning
The legal description is a draft from the drawing, not a survey. A licensed surveyor has to check it against the record and sign it before anyone relies on it.
:::

## Parcel styles and hatching

A parcel style is a fill, a hatch pattern with its angle and spacing, and line and label settings, kept by name and given to parcels. Parcel styles are in the lab. Every parcel starts on **Standard**, which looks as parcels always have. Four more are ready: **Lot** (a light tint), **Right of way** (dashed lines), **Easement** (lines at 45°) and **Open space** (small crosses).

### Give parcels a style

- Under **Parcels** in the right panel, each parcel has a list of styles under its name. A parcel's **Properties** have the same list in the **Style** row.
- To set several at once, hold {{key:Shift}} and click the parcels on the plan, or tick one parcel's box in the list and then {{key:Shift}}+click the others on the plan. The list gives way to the Properties of the selected parcels: choose the **Style** there once. It is one step to undo, and {{key:Delete}} removes all the selected parcels. **Clear the selection** brings the list back.
- **New parcels take** says which style the next parcel you make gets. It starts on Standard each time you open the app.

### Make and change styles

Click **Styles**. The panel lists the styles, each with a preview and the number of parcels that have it. **New**, **Copy**, **Rename** and **Delete** work on the list; the settings below it belong to the chosen style, and every parcel with that style follows at once. Each change is one step: {{key:Mod+Z}} undoes it.

| Setting | What it does |
|---|---|
| **Boundary color**, **Line weight** | The outline and the labels. Tick **The layer's color** and leave the weight empty for the usual look. |
| **Layer** | The layer the outline and labels go to. Hatch lines go to the same name with `-PATT` after it. Letters, digits, `$`, `_` and `-`, up to 26. |
| **Fill** | **None**, **Solid tint** (a color and its strength, 5 to 100%) or **Hatch**. |
| **Pattern** | Lines, crossed lines, dashed lines, dots, double lines, blocks or small crosses. |
| **Angle**, **Spacing** | The angle in degrees, counterclockwise from east. The spacing is in mm on paper at the plot scale, 0.3 to 100, in feet and meter projects alike. On screen it keeps the same size as you zoom. |
| **Labels** | Draw the bearings, distances, name and area, or only the outline and fill. |

**Standard** cannot be deleted. Deleting a style that parcels have asks which style they should get. A project holds at most 200 styles.

### In the files

Styles and each parcel's style are saved in the project file. A project from before this opens with every parcel on Standard.

- **PDF** has the tint and the hatch lines, in the style's colors and line weights. The tint prints as an opaque light color, so it covers a map picture under that parcel.
- **DXF** and **DWG** have the hatch as ordinary lines on the style's `-PATT` layer, and the outline and labels on the style's layer. A solid tint and line weights are not written; layer colors are the nearest basic color.

One parcel is drawn with at most 20,000 hatch lines or dashes, and all parcels together with about 100,000. Past that the lines are drawn farther apart than set, and a note under the parcel (or the plot or export message) says so. This happens with a fine spacing on a very large parcel: zoomed far in, or at a large plot scale.

Not part of this: pattern files from other programs, gradient fills, a hatch that stops around the labels in the files, and styles for alignments, surfaces or points.

## Add or remove corners and sides

A parcel's corners can be dragged (select the parcel first). To change how many it has, **right-click** on the plan:

- on a side: **Add a corner here** puts a corner at the click, on the side. A curved side becomes two arcs of the same circle, so both halves keep the radius and the area does not change. **Remove this side** runs the two sides next to it on until they meet, and the corners at both ends of the side become one.
- on a corner: **Remove this corner** joins its two sides into one straight side.

The same three are buttons in the parcel's Properties (**Add a corner**, **Remove a corner**, **Remove a side**): click one, then click the side or the corner on the plan. For **Add a corner** you can first type a **distance from the side's first corner** (along the curve on a curved side) and then click anywhere near that side.

A change that cannot be made is refused, with the reason in the status line: a parcel keeps at least three corners; **Remove this side** needs straight neighbors that are not parallel and that meet beyond the side, not behind it (a rectangle has none); and no change may make the outline cross itself. Each is one undo step. The outline keeps its direction, so the legal description still runs the same way round. It starts at the first corner; if that corner is removed it starts at the next one, and a point of beginning you typed in words for the old corner is cleared.

## Join parcels and take them apart

Two lots that share a boundary can be shown as one holding without losing either. Tick or Shift-click two or more parcels and choose **Join, keeping the parcels**. The result is one parcel: its outline is the lots run together along the sides they share (a shared run may be only part of a side), it is named by the lowest lot number of the series the lots share ("Lot 101"; otherwise the names joined with a plus), and it takes the style of the first parcel picked. The lots stay inside it as its members, with their own names, numbers and styles.

A joined parcel is labeled as one: its name, the **total area**, a line such as **2 parcels**, and the courses of the **outer outline** only. The lines between the members are drawn dashed at half the weight of the outline and, when the style shows labels, each member's own name is written small at its middle. In the parcel list and in a parcel table it is one row, with **(2 parcels)** after the name. Its area, perimeter, legal description and the files you export (LandXML, DXF and DWG, the PDF plot) are those of the outer outline.

Parcels that do not share a boundary, that only touch at a point, that overlap, or that would close a hole inside are refused with the reason. Joining a joined parcel with another keeps all the members in one parcel (members are never nested), and one joined parcel holds at most 200.

A joined parcel's corners cannot be dragged, added or removed: choose **Take apart** (in its Properties, or by right-click) and the member parcels come back as they were, with their names, ids and styles. Join and Take apart are one undo step each. The members are saved in the project file. An older version of the app (0.15 or before) that opens the file shows the joined outline and drops the members.

## A parcel table on the plan

**Add a parcel table** (under **Parcels** in the right panel, or **Surface**, **More**) lists the parcels with their name, area and perimeter. Choose **All parcels** (parcels you draw later join the table) or tick the ones to list, then click where the top left corner goes.

**Add a course table** lists the courses of one parcel: the course number, then bearing and distance for a straight course, or radius, length and central angle for a curve. The figures are the ones the labels show. Both buttons are also in a parcel's Properties, where that parcel is chosen already.

A joined parcel is one row, with the number of its parcels after the name, for example **Lot 101 (2 parcels)**; its area and perimeter are those of the outer outline. A table follows its parcels: rename one or move a corner and its row changes; delete one and its row goes. Click a table to select it, drag it to move it, and change the text height (mm on paper, like the labels) or switch columns off in the right panel. {{key:Delete}} removes it. Each change is one undo step. Tables are saved in the project file and go into the PDF plot and the DWG and DXF exports on the layer `V-PROP-TABL`. Switching off **Text and labels** hides them. The text height is 2 mm to start with and can be 0.5 to 20 mm. A table lists at most 2,000 rows, with a line under it saying how many are not shown, and a project holds at most 100 tables.

Click inside a parcel on the plan to select it ({{key:Shift}}+click adds it to the selection); drag a corner to move it, or press {{key:Delete}} to remove it. Parcels are saved in the project file.
