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

Click {{ui:Add a clip boundary}}, then choose for it:

1. **Shape**: the outline to use. Edit that outline later (move its corners, add corners) and the clip follows.
2. **Does**: {{ui:Cuts the shape out of the object}} leaves the ground as it is inside the shape, for example under an existing structure in one corner of a pad. {{ui:Keeps only what is inside the shape}} builds the object only inside the shape, for example a skewed bridge approach cut from a corridor that was modeled square.
3. **Applies to**: {{ui:Every design object}}, or one object.

To clip just one object, select it (a pad, a corridor or a closed design feature line) and click {{ui:Add a clip boundary for this object}} in its **Merge and clip** block. A small form opens in place: choose the **Shape** (the shapes that overlap the object are listed first and marked "overlaps it"; one marked "does not touch it" would cut nothing, and the form says so) and **Does**, then click {{ui:Add this clip}}. The object's block then says what it cut, and the plan, the surface, the contours and the earthwork all follow. {{key:Mod+Z}} takes the clip away in one step.

Under each clip a line says what it did, for example "Pad 1: 572.5 sq ft clipped away, 1,717.5 sq ft left."

Along a clip edge the surface steps straight from the design down (or up) to the ground, like a wall 0.02 wide in plan. Slope lines and daylight lines are drawn only round what is left.

If the shape is deleted or is no longer closed, the clip stops cutting and says so in red; choose another shape or remove the clip.

## Volumes

- The total counts each piece of ground once, between the existing ground and the merged, clipped surface.
- Each object's row counts only the ground that object owns in the result: where two overlap, the ground is in the row of the one on top. The rows add up to the total.
- Ground cut away by a clip boundary is in no row and not in the total.

## Things to know

- Order and clip boundaries are saved in the project file. Older CivilCraft builds open the file and ignore them.
- Every change is one step for {{key:Mod+Z}}.
- A clip cuts the surface and the earthwork. A clipped corridor's template component quantities (pavement, base) still run its full length.
- In the 3D view a clipped road's body ends at the last section inside the shape; the surface itself is cut exactly on the shape.
- Landscape platforms, berms and paths are graded after the other objects and take no order number yet; a clip that applies to every design object cuts them too.
