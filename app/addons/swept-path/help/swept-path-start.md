---
title: Swept path: drive a vehicle along a path
summary: Pick a road vehicle, an aircraft or a light rail car, run it along a line or an alignment, or drive it with the cursor, and see the ground it sweeps and what it comes close to.
section: start
order: 1
keywords: swept path, turning, vehicle, truck, bus, fire engine, trailer, reversing, tractrix, aircraft, taxiway, light rail, roundabout, parking, clearance, kerb, drive, envelope, add-on
---

## What you'll do

1. Switch the add-on on in {{ui:Settings}} › {{ui:Add-ons}}, then open the **Swept path** tab in CivilCraft.
2. Under **Vehicle**, pick a class from a pack, or paste your own vehicle as a small JSON description. The packs hold rounded sizes of common classes, marked unverified: set a vehicle from the design vehicle your jurisdiction names before you rely on a result.
3. Draw the path as a line, or use an alignment, and draw any kerbs or buildings as lines or parcels.
4. Under **Run along a path**, pick the vehicle's path and press **Run**. Drag the slider to watch it move. A road vehicle or an aircraft's nose gear follows the path with its front axle; reversing follows with the last axle. A light rail car keeps both bogies on the track.

## Drive with the cursor

Under **Drive with the cursor**, press **Drive**, click on the plan where the front axle starts, then steer with the pointer: the vehicle follows the pointer's trail and the swath builds behind it. R switches between forward and reversing, Backspace takes the last bit of the trail back, a second click or Enter ends the run, and Esc drops it. A turn tighter than the vehicle can make is flagged in the table. The finished run can be stamped into the project like any other run.

## Heights from the profile

A run along an alignment takes the heights of its design profile (the ground on its centre line where it has no profile); a run along a line takes the line's own heights. The Run table shows the elevation at the start and at the end and the steepest grade, and **Draw it** puts the lines into the project at those heights instead of level at zero. The solver itself still moves the vehicle on a plane.

## Junctions

With the add-on on, a junction in a corridor's Properties has **Check turns with the swept path**. It drives the vehicle picked in the Swept path tab round each curb return of that junction (right-hand traffic, a nominal lane of 12 ft or 3.6 m concentric with the return) and checks it against the curb line. A turn that does not clear says how far out of the lane's centre the vehicle must swing, or that the return needs to be larger; the worst turn is drawn on the plan and the turns that do not clear go to **Problems**.

## Clearance

Under **Clearance**, tick what the vehicle must not touch, set a margin and press **Check the run**. The first step that comes within the margin of a kerb, a building or any line is reported, and each conflict goes to **Problems**. Press **Draw it** to keep the envelope, the wheel, wing tip or bogie tracks and the start and end bodies in the project as ordinary lines; they export to DXF and DWG, and one Undo takes them back.

## Roundabout and parking

**Roundabout** draws a roundabout from a circle, a lane and its legs, and runs every entry and exit of the chosen vehicle through it. **Parking** lays out bays inside a closed line, counts them and checks how a vehicle pulls in.

## What to keep in mind

This is a planning aid. An engineer decides, and the figures follow the vehicle you chose. A vehicle that needs more than its steering lock or its hitch limit allows is flagged.
