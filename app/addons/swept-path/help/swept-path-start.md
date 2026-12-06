---
title: Swept path: drive a vehicle along a path
summary: Pick a road vehicle, an aircraft or a light rail car, run it along a line or an alignment, or drive it with the cursor, and see the ground it sweeps and what it comes close to.
section: start
order: 1
keywords: swept path, turning, vehicle, truck, bus, fire engine, trailer, reversing, tractrix, aircraft, taxiway, light rail, roundabout, parking, clearance, kerb, drive, envelope, add-on, curb
---

## What you'll do

1. Switch the add-on on in {{ui:Settings}} › {{ui:Add-ons}}, then open the **Swept path** tab in CivilCraft.
2. Under **Vehicle**, pick a class from a pack, or paste your own vehicle as a small JSON description. The packs hold rounded sizes of common classes, marked unverified: set a vehicle from the design vehicle your jurisdiction names before you rely on a result.
3. Draw the path as a line, or use an alignment, and draw any curbs or buildings as lines or parcels.
4. Under **Run along a path**, pick the vehicle's path and press **Run**. Drag the slider to watch it move. A road vehicle or an aircraft's nose gear follows the path with its front axle; reversing follows with the last axle. A light rail car keeps both bogies on the track.

## Drive with the cursor

Under **Drive with the cursor**, press **Drive**, click on the plan where the front axle starts, then steer with the pointer: the vehicle follows the pointer's trail and the swath builds behind it. R switches between forward and reversing, Backspace takes the last bit of the trail back, a second click or Enter ends the run, and Esc drops it. A turn tighter than the vehicle can make is flagged in the table. The finished run can be stamped into the project like any other run.

## Fit between two poses

Under **Fit between two poses**, type where the vehicle's rear axle starts and where it must end, each as x, y and a heading in degrees (0 is east, 90 is north), and press **Find the sequence**. Fit looks for the shortest way to get there with forward and reverse pieces: arcs at 95 % of the steering lock joined by straights, with a gear change wherever the direction flips. The table lists each piece and the gear; the run is drawn and goes in the Run table, and it can be checked against obstacles and stamped like any other run. The pieces are driven through the same solver as every other run, and the note says how far from the end pose it actually ended. Fit plans the vehicle alone, with no trailer, and does not look at the ground: check clearance afterwards. It searches arc-straight-arc and arc-arc-arc sequences, so a very tight space can need a longer way than it finds.

## Heights from the profile

A run along an alignment takes the heights of its design profile (the ground on its center line where it has no profile); a run along a line takes the line's own heights. The Run table shows the elevation at the start and at the end and the steepest grade, and **Draw it** puts the lines into the project at those heights instead of level at zero. The solver itself still moves the vehicle on a plane.

## Junctions

With the add-on on, a junction in a corridor's Properties has **Check turns with the swept path**. It drives the vehicle picked in the Swept path tab round each curb return of that junction (right-hand traffic, a nominal lane of 12 ft or 3.6 m concentric with the return) and checks it against the curb line. A turn that does not clear says how far out of the lane's center the vehicle must swing, or that the return needs to be larger; the worst turn is drawn on the plan and the turns that do not clear go to **Problems**.

## Clearance

Under **Clearance**, tick what the vehicle must not touch, set a margin and press **Check the run**. The first step that comes within the margin of a curb, a building or any line is reported, and each conflict goes to **Problems**. Press **Draw it** to keep the envelope, the wheel, wing tip or bogie tracks and the start and end bodies in the project as ordinary lines; they export to DXF and DWG, and one Undo takes them back.

## Roundabout and parking

**Roundabout** draws a roundabout from a circle, a lane and its legs, and runs every entry and exit of the chosen vehicle through it. **Parking** lays out bays inside a closed line, counts them and checks how a vehicle pulls in. Set **Stall angle to the aisle** below 90 degrees (down to 30) for angled stalls: the width is the distance across a stall, the length is along its axis, both rows lean the same way for a one-way aisle, and the pull-in check drives in along the stall's own axis.

### Check against the FHWA roundabout guide

Under the roundabout, **Check entry and sight distance** measures the radii of each through movement (R1 entering, R2 round the island, R3 leaving) and the stopping sight distance along it, against *Roundabouts: An Informational Guide* (FHWA-RD-00-067, 2000). Each finding names the section and page of the guide. Speeds come only from the radius and speed pairs the guide prints in Exhibit 6-13, so they are estimates, and there is none between 28 m and 54 m. The sight check is in plan only, against the central island: eye and object heights are not modeled. The movements are the smoothed lane-center paths this tool draws, not the fastest path a driver would take (draw that path as a line and the radii change). This is the first edition; check each figure against NCHRP Report 672 before you rely on it.

## Taxiway edges, tug and platform

For an aircraft, give the vehicle a **cmg** (cockpit to main gear) and **mgw** (outer-to-outer main gear width) in meters in its description. Run it along a taxiway center line (the nose gear follows the line, as the standard assumes), tick the pavement edges under **Clearance**, and press **Check the pavement edges**. The table says how close the outer edge of the main gear comes to each edge, and whether it comes closer than the Taxiway Edge Safety Margin of FAA Advisory Circular 150/5300-13B Change 1 (Table 4-2, page 4-10) for the aircraft's Taxiway Design Group (Table 1-4, page 1-15). Without cmg and mgw you get distances only. A fillet is checked by drawing its edge as a line; fillet dimensions are not generated.

**Add the tug to this run** adds a tow bar and tug body to an aircraft run (reverse the run for a pushback), reports the largest nose wheel angle, and flags where it passes a limit you type from the aircraft's own tow documents. The bar lies along the nose wheel's direction and the tug sits in line with it, a simplification.

For a light rail run, tick a platform edge line under Clearance and press **Gap to the platform**: it reports the smallest and largest gap from the car body, with no limit applied.

## What to keep in mind

This is a planning aid. An engineer decides, and the figures follow the vehicle you chose. A vehicle that needs more than its steering lock or its hitch limit allows is flagged.
