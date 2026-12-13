---
title: Merge and clip overlapping design objects
summary: Say which pad, corridor or feature line is on top where two overlap, cut objects to a shape with clip boundaries, and get volumes that count every piece of ground once.
section: tasks
order: 72
keywords: merge, merge order, overlap, overlapping, on top, priority, clip, clipping, clip boundary, clipping object, clipped boundary, exclude area, existing structure, skewed bridge, approach slab, intersection, pad meets ramp, pad meets corridor, double counting, volumes
---

A pad that meets a ramp, a pad beside a road, two roads at an intersection: their slopes run into each other. CivilCraft builds **one** proposed surface from all of them. Two things decide what that surface is where objects overlap: the **merge order**, and **clip boundaries**.

Open {{ui:Surface}} › {{ui:More}} › {{ui:Merge and clip}} (or type {{cmd:MERGE}}). The block is in the project's Properties; a pad's and a corridor's own Properties have a short version of it.

## Which object is on top

Every pad, corridor and closed design feature line has an **Order** number. Where two overlap, the one with the higher number is on top:

- it is graded last, against the ground with the lower object already in it, so its slopes meet the lower object's surface instead of the old ground;
- inside its daylight line it replaces the lower object;
- the lower object's slope lines and daylight line are no longer drawn where the upper object covers them.

The table lists the objects from the bottom up; the last row is marked "(on top)". Type a number, or use the two arrow buttons to bring an object to the top or send it to the bottom. Objects with the same number keep the usual sequence: corridors first, then feature lines, then pads, each in the order it was made. So with no numbers set, a pad drawn later is on top of a pad drawn earlier.

A ramp that should run into a pad: give the ramp the higher number. Its end sits on the pad's edge and its side slopes meet the pad's slopes.

## Clip boundaries

A clip boundary cuts design objects to a shape. The shape is a closed outline you already have in the drawing:

- a **closed feature line** (set its **Use** to {{ui:Only drawn}} so it is only a shape),
- a **parcel**, or
- another **pad's outline** (one object clipping another).

Click {{ui:Add a clip boundary}}. A new clip boundary is a **draft**: it takes no shape on its own, nothing is cut and nothing is rebuilt until you press {{ui:Apply}} (the button sits above {{ui:Add a clip boundary}}). The Properties say it is not applied yet and what is still missing. Then choose for it:

1. **Shape**: the outline to use. Pick it from the list, click the crosshair button and then the shape in the drawing (a click that finds no shape asks again; {{key:Esc}} cancels and changes nothing), or type its name in the field under the list: it completes as you type, takes an exact name, and says when no shape has that name. A project with more than 60 shapes fills the list only when you open it and gives it a filter box. Edit that outline later (move its corners, add corners) and the clip follows.
2. **Does**: {{ui:Cuts the shape out of the object}} leaves the ground as it is inside the shape, for example under an existing structure in one corner of a pad. {{ui:Keeps only what is inside the shape}} builds the object only inside the shape, for example a skewed bridge approach cut from a corridor that was modeled square.
3. **Applies to**: {{ui:Every design object}}, or one object.

To clip just one object, select it (a pad, a corridor or a closed design feature line) and click {{ui:Add a clip boundary for this object}} in its **Merge and clip** block. A small form opens in place: choose the **Shape** (the shapes that overlap the object are listed first and marked "overlaps it"; one marked "does not touch it" would cut nothing, and the form says so) and **Does**, then click {{ui:Add this clip}}. The object's block then says what it cut, and the plan, the surface, the contours and the earthwork all follow. {{key:Mod+Z}} takes the clip away in one step.

A change to a clip boundary that is already applied waits too: the Properties mark it, the plan keeps showing the applied clip, and {{ui:Apply}} makes all waiting changes in one undo step with one rebuild ({{ui:Discard changes}} drops them). Picking something else, pressing {{key:Esc}} or saving does not lose them: they are kept with the clip and come back when the file is opened. A new name is never held back. If you would rather have every change made at once, as in earlier versions, tick {{ui:Apply each change at once}} beside {{ui:Apply}} (or in Settings, CivilCraft); it is off by default and is a setting of your copy of the app.

Under each clip a line says what it did, for example "Pad 1: 572.5 sq ft clipped away, 1,717.5 sq ft left."

Along a clip edge the surface steps straight from the design down (or up) to the ground, like a wall 0.02 wide in plan. The edge is cut exactly on the shape's outline and carries a vertex only where the design or the ground changes direction along it, so it does not fan long thin triangles across the cut; with **Triangles** on, the step itself is not drawn, only the design on one side and the ground on the other. In the plan, everything that belongs to a clipped object is cut at the clip edge: its outline, its slope lines and daylight line, a clipped closed design line, and a corridor's lines and curb returns. Contours inside a cut-out follow the ground that is there.

If the shape is deleted or is no longer closed, the clip stops cutting and says so in red; choose another shape or remove the clip.

## Build the ground inside a shape a different way

A clip can also set how the **existing ground** inside its shape is built (see [Contours](topic:contours#build-one-area-with-its-own-method)). Click {{ui:Add a ground area}} for a clip that only does that, or choose a method under **Ground method inside** on any clip. The start, {{ui:The same as the whole surface}}, changes nothing. Only the methods that give a height are offered (not the counts, the error surface or the triangulation).

- {{ui:Only sets how the ground inside is built (cuts nothing)}} in **Does** makes the clip a ground area: it never cuts a pad or a corridor.
- Under **Ground method inside** pick the method, and where it has one the **Power or degree**, or **Smoothness** and **Accuracy**.
- The whole surface is built with its own method everywhere, the area again with its own, and inside the shape's edge the two blend over two grid steps. At the edge the surface is exactly the whole surface's, so there is no seam. The grid spacing is the whole surface's. Where areas overlap, the later one wins.
- When the whole surface is the triangulation, the rest of it is the triangulation read at the grid's nodes, so the area can join it; the report says so.
- The ground read from a LandXML file's triangulation has no points to rebuild, so an area is not used there.

The surface report under **Surface** says, for each area, which method it used and on how many grid nodes. Choosing or changing the method is one undo step.

## Volumes

- The total counts each piece of ground once, between the existing ground and the merged, clipped surface.
- Each object's row counts only the ground that object owns in the result: where two overlap, the ground is in the row of the one on top. The rows add up to the total.
- Ground cut away by a clip boundary is in no row and not in the total.

## Feature groups

A [feature group](topic:feature-groups) is ordered and clipped like a pad or a corridor: it is in the order table, a clip boundary can apply to it, and its outline can be the shape of a clip boundary.

## Things to know

- Order and clip boundaries are saved in the project file. Older CivilCraft builds open the file and ignore them.
- Every change is one step for {{key:Mod+Z}}.
- A clip cuts the surface and the earthwork. A clipped corridor's template component quantities (pavement, base) still run its full length.
- In the 3D view a clipped road's body ends at the last section inside the shape; the surface itself is cut exactly on the shape.
- Landscape platforms, berms and paths are graded after the other objects and take no order number yet; a clip that applies to every design object cuts them too.

## Feature groups and their lines

A clip aimed at a feature group also cuts the group's own design lines (closed or open), so the group reads as one clipped object. See [Feature groups](topic:feature-groups).
