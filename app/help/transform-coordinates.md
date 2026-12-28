---
title: Transform coordinates (Helmert, affine, polynomial)
summary: Fit a transformation to control points known in both systems, read the residuals, and move survey points and a line or parcel from the source system to the target one.
section: tasks
order: 15
keywords: transform, transformation, helmert, affine, polynomial, least squares, residuals, rms, control points, source, target, local to grid, rubber sheet, georeference, best fit, scale, rotation, shift
---

## What it does

You give control points whose position you know in both systems: where each one is now (source) and where it should be (target). The method is fitted to them by least squares, and then moves your survey points with it. Heights are not changed. It is a calculation aid: a transformation that matters is checked by a surveyor.

## Steps

1. To move a line or a parcel along with the points, select it first.
2. Type `TRANSFORM` (or **Transform coordinates** on the Geometry tab).
3. Type one control pair a line, easting then northing:
   - `101 201`: point 101 goes to where point 201 is;
   - `101 5000 3000`: point 101 goes to easting 5000, northing 3000;
   - `10 20 5000 3000`: all four values.
4. Choose the method and read the table: **dE** and **dN** are what is left at each control point (target minus fitted), with the RMS and the standard error under it. A large residual points to a wrong pair: correct or remove that line, and the fit is made again as you type.
5. Choose the survey points to move (the selected ones or all) and press **Transform**. It is one undo step. **Save report** downloads the parameters and residuals as a text file.

## The methods

| Method | What it can do | Pairs needed |
|---|---|---|
| Helmert | shift, turn and one scale (tick **Hold the scale at 1** to keep distances) | 2 |
| Affine | a scale of its own in each direction and a skew too | 3 |
| Polynomial, 2nd order | bends | 6 |
| Polynomial, 3rd order | bends more | 10 |

With only the pairs needed, the fit passes through all of them and the residuals check nothing: give more. A polynomial holds only inside the area the control points cover. A line or parcel with curves can be moved by Helmert only.

:::note
Only the survey points and the line or parcel you chose move. Alignments, breaklines drawn as coordinates and other objects stay where they are.
:::
