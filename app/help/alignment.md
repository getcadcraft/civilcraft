---
title: Lay out a horizontal alignment
summary: Draw an alignment by its PIs or make it from a line, set curve radii and the start station, move PIs, and read the curve data and station and offset.
section: tasks
order: 40
keywords: alignment, alignment from a line, from a polyline, feature line to alignment, compound curve, reverse curve, no solution, curve does not fit, largest radius, smallest radius, minimum radius, design speed, overlap, centerline, pi, horizontal curve, radius, stationing, tangent, create alignment, alignment layout, pc, pt, station offset
---

An alignment in CivilCraft is a chain of tangents through points of intersection (PIs), with a circular curve at any interior PI that has a radius. It is stationed from a start station you choose. A project can hold many alignments.

## Draw the alignment

1. Press {{key:A}}, or click {{ui:Alignment}} in the **Design** group.
   The hint says "Alignment: click the PIs in order. Enter or double-click finishes, Backspace drops the last, Esc cancels."
2. Click the first PI (the start of the alignment).
3. Click each following PI in order. A red line follows the pointer and shows the length and bearing of the tangent you are drawing, for example "212.40 ft  N 63°12'05" E".
4. Click the last PI (the end of the alignment).
5. Press {{key:Enter}}.
   The alignment is drawn with stationing and is selected. The status bar says, for example, "Alignment 1: 386.36 ft, curves of 100 ft radius where they fit. Edit radii in Properties; Profile (R) to design its grade."

While drawing: {{key:Backspace}} removes the last PI, {{key:Esc}} cancels, and dragging on empty space pans without adding a PI.

:::warning
Finish with {{key:Enter}}. Double-clicking also finishes, but in this build it drops the PI you double-clicked. Click the last PI once, then press {{key:Enter}}.
:::

Every interior PI gets a curve of 100 ft (30 m in a meter project), or the largest whole radius that fits in half of each tangent if 100 ft does not fit. Very sharp or straight-through PIs get no curve.

## From a line you already have

When the centerline is already drawn (a feature line, or a line of a DWG or DXF you opened as linework), make the alignment from it instead of clicking the PIs again. This is in the lab.

1. Select the feature line, or select nothing.
2. Run {{ui:Alignment from a line…}}: **Surface › More**, the **Geometry** tab's Alignments group in the ribbon layouts, or command search (typed ALIGNMENTFROMLINE). With nothing selected, click the line on the plan.
3. In the dialog set the **Start station**, tick **Reverse direction** to station from the other end, and leave **Keep the original line** ticked unless you want the feature line removed. Removing a feature line also changes any ground it shapes. A line of a drawing layer is always kept.
4. Press {{ui:Make alignment}}. The new alignment is selected and the status bar says its length and how many curves it has. It is one undo step.

Straight pieces become tangents (pieces in one line are joined), a sharp corner becomes a PI with no radius, and a curve becomes the radius of the PI where its two tangents meet. From then on it is an ordinary alignment: PI table, profile, corridor and offset alignments work as for a drawn one. It does not follow the line afterwards.

If something needs a look, a list of **places to check** opens, in station order, with a **Zoom** button and the distance between the line and the alignment at each:

- a curve that is not tangent to what is next to it (a corner is kept there);
- two curves with no straight between them (compound or reverse): their two PIs share one tangent point, so a bigger radius at either one needs a PI moved;
- a line that starts or ends with a curve;
- a curve of 175° or more, held as several curves of the same radius;
- anywhere the alignment leaves the line by more than 0.01 ft or m. A joint that turns by 0.1° or less counts as tangent.

A closed line is refused: an alignment has a start and an end. Spirals are not read from a line; add them in the PI table.

:::note
A drawing layer keeps a curve as short straight pieces, so CivilCraft reads the curve back from them (equal pieces turning equally). A curve that turns 5° or less is a single piece in the layer and arrives as two slight corners: give that PI its radius in the table.
:::

## Set radii and coordinates

With the alignment selected, the right panel shows **Alignment**:

1. **Name** and **Start station**. Type a station as `10+00` (feet) or `0+500` (meters), or as a plain number. See [Units, stations and number formats](topic:units-and-stations).
   A new start station moves everything stationed on the alignment with it, so the road keeps its place: the design profile, the corridors' station ranges and what they hold by station, the offset alignments that follow it, and the pavement marking gaps, signs and rail turnouts on it. It is one undo step.
2. **Length** and **End station** are worked out for you.
3. The **PIs** table lists each PI's **Easting** and **Northing**, and a **Radius** for each interior PI. Type a new value and press {{key:Enter}}.
   - A radius of 0 makes an angle point with no curve.
   - The first and last PI never have a radius.
   - The small x at the end of a row removes that PI (an alignment keeps at least two).
4. Read the **Curves** list: for each curve, its PC and PT stations, radius R, deflection Δ and direction (left or right), length L, tangent T, external E and chord.
5. The line under the curves gives the bearing of the first tangent.

## When a curve does not fit

If curves need more tangent than there is between their PIs, the alignment has no solution: it is not drawn correctly until you fix it, and it is left out of LandXML exports. A red box says why, in numbers, and offers what would fit:

- "The curves at PI 2 and PI 3 need 240.00 ft of tangent between them (130.00 + 110.00), but the PIs are 180.00 ft apart." — or, when only one of them has a curve, "The curve at PI 2 needs 240.00 ft of tangent towards PI 1 …".
- A button for each PI sets **the largest radius that fits** there with the other curve kept as it is (it also has to fit the PI's other tangent). Where both PIs have curves, **Both** shrinks the two radii in proportion so they just meet.
- When one curve alone is longer than the tangent, the box says no curve at the other PI can fit while it is that big.
- A PI that turns straight back cannot take a curve; the box offers **No curve at PI n**.

Each button is one step: {{key:Mod+Z}} puts the radii back. Radii offered are rounded down to 0.01 so they always fit.

### A design minimum radius

Type a **Design minimum radius** (for example from your design speed) to have every curve checked against it; leave it empty for none. A curve under it is listed with a button for **the smallest radius that meets the minimum**, when that radius fits. When it does not fit, the box says so and gives the largest radius the tangents allow, so you know to move a PI or lower the minimum.

## Move PIs on the plan

The PI table in the alignment's Properties shows every column in the panel: Easting, Northing (with its pick button), Radius, the spiral lengths and the remove button.

1. With {{ui:Select}} active, click the alignment to select it. Square grips appear at its PIs.
2. Drag a grip. The alignment, its stationing, profile and corridor follow. The grip snaps like a drawing tool does (see [Draw with snaps](topic:draft-with-snaps)); hold {{key:Alt}} to move it freely.
3. Release. The move is one undo step.

Adding a PI between two existing ones is not available yet: remove the alignment and draw it again, or type new coordinates for the PIs you have.

## Read station and offset

Move the pointer over the plan. The status bar shows the nearest alignment (or the selected one) with the station and the offset, **L** or **R** looking up-station, for example "Alignment 1: Sta 2+15.30, offset 18.42 R". Beyond either end it adds "(beyond the end)".

## What is drawn

On the plan, in DXF and in PDF: the centerline (tangents as lines, curves as true arcs), a tick every 50 ft (20 m) with a longer tick and a station label every 100 units, and PC and PT ticks labeled with their stations.

## Delete an alignment

Select it and press {{key:Delete}}, or click {{ui:Delete}} in the toolbar or in the right panel, above the headings. Its profile and corridor go with it. {{key:Mod+Z}} brings it back.

:::mac
On a Mac keyboard, the key labeled **delete** is {{key:Backspace}} to the browser and does not delete a selection. Press {{key:Delete}} (Fn and delete), or use the {{ui:Delete}} button.
:::

## Next

- [Design a vertical profile](topic:profile).
## Roadway

Not every alignment is a road: walls, ditches and baselines for grading or utilities are alignments too. Under the alignment's Properties, **Roadway** has the switch **This alignment is a roadway**. Turn it on for a road: the design speed, the design class and **Check against a national standard** then show below it (they stay out of the way on a wall or a ditch). It is off for a new alignment. A project saved before this switch opens with it on for every alignment that already has a design speed, a design class, a national standard or a corridor, so nothing changes in an older project. Turning it off keeps what you typed; a standard is not checked on an alignment that is not a roadway. The railway switch below it works the same way for tracks.

## Design speed and class

Under the alignment's Properties, once **This alignment is a roadway** is on, **Design speed** (km/h or mph) and **Design class** are kept with the alignment, saved in the project and written to IFC (Pset_RoadDesignCriteriaCommon). They are not checked by themselves: to check an alignment against a national standard, use **Check against a national standard** (next section), or set **Minimum radius** from your own design standard.

## Spirals

A curve can have a clothoid spiral at either end: tangent, spiral, curve, spiral, tangent. In the PI table, type a length in **Spiral in** and **Spiral out** for a PI that has a radius. The PI stays where it is; the curve moves in to make room, so the tangent distance grows by the spiral's offset. The two lengths can differ, and a PI with only one length gets a spiral at that end only.

The curve list then reads TS, SC, CS and ST (tangent to spiral, spiral to curve, curve to spiral, spiral to tangent) with the spiral angle θs, the tangent distances and the external distance. Stations run along the spirals like everywhere else. Spirals that together turn more than the curve does are refused with the PI named; a spiral longer than the tangent allows is an overlap, as for any curve. Superelevation uses the spiral as its runoff (see [Corridor](topic:corridor)).

## Check against a national standard

Under the alignment's Properties (a roadway), **Check against a national standard** lets you choose a standard and one of its categories. CivilCraft then checks the alignment's plan and design profile and lists each finding in Problems and in that block, naming the number and where it is printed (document, edition, page, table or section).

What is checked, where the standard gives a value: a radius under the minimum, a curve below the transition threshold with no transition or one that is too short, the radius ratio and the straight length between successive curves, the maximum grade, and crest and sag curve radii (a radius under the normal radius is a note, under the minimum a warning).

Sources, each entered from the document its publisher issues, on 2026-11-25:

- **ICTAAL**, edition 2015 with the 2021 update (Cerema): categories L1 and L2 for the main carriageway, and the branch and ramp classes of chapter 5.
- **ICTAVRU**, March 2009 reissue (Certu, now Cerema): categories A 80, A 100, U 60 and U 80.
- **ARP 1994**: no value is entered. The 1994 edition is not available as a document from its publisher, and values are never taken from other copies.

The block also lists every number used for the chosen category with its page, and what was not entered. Each standard says it was entered from the published document and **not yet checked by a road engineer**. This is a check against entered tables, not a compliance statement: the registered professional decides, with the printed standard in hand. Cross-fall in the standard's own terms is used only to size the transitions. The structure holds other countries' tables in the same shape.
