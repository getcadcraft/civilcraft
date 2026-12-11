---
title: Create points
summary: Make design points from a bearing and distance, the crossing of two directions or distances, a station and offset, or points spaced between two points.
section: tasks
order: 37
keywords: create points, cogo, bearing and distance, angle turned, intersection, two bearings, two distances, station and offset, interval, between two points, design point, survey, preview
---

**Create points** places design points from survey arithmetic instead of a click. Every way shows the points on the plan, and in the panel with the numbers they will get, before you accept. The points are design points: they are numbered from the design range (or the next point number), appear in the point table and can be edited, moved, grouped and exported like any point.

## Use it

1. Choose {{ui:Create points}} (Geometry tab, Points group; or type CREATEPOINTS). A panel opens.
2. Pick the **Way** and fill its boxes. A point is a **point number** in this file, or **x, y** (easting, northing). A bearing is N 45-30-00 E, S 10 W or AZ 135.5.
3. Read the points in the panel and on the plan (an orange cross for each).
4. Press {{ui:Accept}} (or {{key:Enter}} in a box). All the points go in as **one undo step**.

## The ways

- **Bearing and distance**: from a point, along a bearing, a distance.
- **Angle turned from a backsight**: from a point, the angle turned from the line to a backsight point, to the right (clockwise) or to the left, and a distance.
- **Crossing of two bearings**: where a bearing from the first point meets a bearing from the second. Parallel bearings (closer than 1e-9 to parallel) never cross and are refused. The lines are taken as unending, so a crossing behind a point is found.
- **Crossing of two distances**: where a circle about each point meet. There are **two answers**: both are marked on the plan, and **Answer** chooses the first (to the left of the line from the first point to the second) or the second. Circles that only touch (within 1e-9 of their size) give one answer; circles that are too far apart, or one inside the other, give none.
- **Crossing of a bearing and a distance**: where a bearing from the first point is the distance from the second point. Two answers, nearer first along the bearing, or one when it only touches.
- **Station and offset**: on an alignment; right of the direction of travel is positive (L 3 is 3 to the left).
- **Every interval between two stations**: a point at each interval from the first station, the last one at the end station exactly (a shorter last step is kept).
- **Between two points**: a number of points spaced evenly, or a spacing from the first point (a shorter gap is left at the second). The end points themselves are not made.

## Elevation

Type a number for every point, or a slope such as **2.5%** (bearing and distance, and angle turned only: it is taken over the horizontal distance from the first point, which needs an elevation). Left empty, a station on an alignment takes the elevation from the alignment's design profile, points between two points are interpolated when both have an elevation, and otherwise the point takes the existing ground's elevation, or none when there is no ground.

## Numbers and limits

Calculations use 64-bit numbers. Two lines or circles are called parallel or touching when they are within 1e-9 (of the size involved) of it; nothing is compared for exact equality. Distances are in the file's units. A set is limited to 5,000 points. Not built: points on the ellipsoid (geodetic distances), points along a curve by chord or arc length, points from a slope and a daylight line; bearings in grads and very large coordinates are untested.
