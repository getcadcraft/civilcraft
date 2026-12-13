---
title: Scan to BIM: walls, floors and openings from a point cloud
summary: Open a point cloud in BimCraft and get proposed floors, walls, doors and windows, each with how far it sits from the scanned points. You accept, edit or reject them.
section: start
order: 1
keywords: scan, point cloud, scan to bim, walls, doors, windows, floors, phone scan, laser scan, e57, las, ply, proposals, deviation
---

## What it does

Scan to BIM reads a point cloud you have already opened and proposes a first model of the building: the floors, the walls on each floor (with thickness and height), the doors and windows in them, and a floor and a ceiling for every room the walls close. Nothing is drawn until you accept. It works in BimCraft, and it needs the Point clouds add-on.

## Steps

1. Open a model in BimCraft, switch on **Point clouds** in Settings, General, Add-ons, and build your cloud there (LAS, LAZ, E57, PLY, PCD, PTX, XYZ or PTS). Use the Point clouds tab to clean stray points first.
2. Switch on **Scan to BIM** and open its tab. It says which cloud is open and whether the cloud lines up with the model or is centered on it.
3. **Find the floors.** The add-on looks at the heights of all the points. Where many points lie on one level it finds a flat surface. The lowest is a floor. A surface at least 1.8 m above it is its ceiling. If it guessed wrong, type the floor and ceiling heights.
4. Choose a floor and press **Propose this floor**, or press **Propose every floor** to read the whole building at once. For walls it cuts a slice 1.2 m over the floor and finds the long thin runs of points, as the plan-trace in BimCraft's Scan menu does. For each wall it reads the rest of the storey's points to get its height and, when both faces were scanned, its thickness. Doors and windows are gaps in the wall's own points.
5. Look at the table. Untick what you do not want, type a new thickness, height, width or sill, then press **Show on the plan** to see the proposals on the level, or **Accept ticked** to draw them. Accepting is one undo step, also when it draws every floor. **Reject all** drops everything.

## Curved walls, stairs, pipes, ducts, steel and slopes

Propose also looks for these, and lists each kind in its own table.

- **Curved walls**: arcs of 0.8 to 30 m radius, at least 1.5 m long. A wall scanned from one face is taken as seen from the inside of the curve.
- **Stairs**: straight flights with at least three treads seen. Drawn up the number of risers shown, without railings.
- **Pipes and ducts**: round or rectangular sections at least 800 mm long. A pipe takes the nearest catalog size. A scan cannot tell what a pipe or duct carries, so choose the **system**.
- **Columns and beams**: I sections become steel columns and beams, with the nearest catalog section (choose another in the table). Solid-looking round or rectangular uprights become concrete columns.
- **Ramps and sloped ceilings**: flat sloping surfaces of at least 1.5 m².

Change **What** in the table when a duct is really a beam, or an upright pipe is really a column.

## How far from the points

Every proposal carries a number in millimeters: how far it sits from the scanned points, with the number of points it was measured on.

- A **wall**: the spread of the points that lie on its faces (within 60 mm), around the face. Points of other walls meeting it are not counted.
- A **door or window**: the gap between each proposed edge and the nearest point beside it, and the number of points left inside the opening.
- A **floor**: the spread of the floor points, away from the walls, around the floor level.

A small number says the points agree with the proposal. It does not say the building is that size: a scan has its own error, and the units and scale of the file are the file's.

Walls you accept in BimCraft keep their own evidence figures (coverage and distances) in the property set `CadCraft_Evidence`; the report, the 3D color and the refresh are described in the BimCraft help "The evidence behind an element".

## With an AI assistant

If you connect your own assistant (MCP), switch on this add-on's tools in Settings, Add-ons, **Assistant tools from add-ons**. The assistant can then read the scan and propose every floor, and draw the proposals when you ask it to. CadCraft has no AI of its own.

## What it cannot know

- A wall scanned from one side shows one face, so its thickness is **assumed** (the figure you type, 150 mm to start). A wall scanned from both sides has its thickness **measured**. Each wall says which.
- Straight walls are read when they are parallel to one of two perpendicular directions. A straight diagonal wall is not found.
- Stairs, pipes, ducts, columns, beams and ramps are read along those two directions and upright only.
- Anything within a few centimeters of a wall, floor or ceiling is taken as part of it.
- A shadow in the scan, where nothing could see, looks like an opening. Check each one against the building.
- Floor and ceiling are told apart by their distance (1.8 m or more). A mezzanine or a very low room can fool it.
- It has been tried on made-up clouds of a known room, and the error of each number is in the test log. A real phone scan with a tape-measured wall is still to be checked.

## Not built yet

- Turning stairs, spiral stairs, elbows and fittings between runs, domes and other double-curved surfaces.
- Openings in curved walls.
- Matching proposals to walls already in the model (proposals are new walls on the level).
- Window types and door swings: doors and windows are placed as plain openings you then change.
