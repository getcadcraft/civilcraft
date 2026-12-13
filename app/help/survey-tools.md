---
title: Survey tools
summary: Label lines with a bearing or azimuth, inverse between two points, and fit a line or a curve through survey points.
section: tasks
order: 38
keywords: curve label, radius, arc length, delta, tangent, chord, chord bearing, mid-ordinate, external, label fields, CURVELABEL, bearing, azimuth, label, line label, inverse, bearing and distance, best fit, line of best fit, curve fit, arc fit, circle fit, least squares, residual, outlier, center line, centerline, survey points, property, BEARINGLABEL, INVERSE, BESTFIT, FITLINE, FITCURVE
---

Three tools for the surveyor. All three work on survey points and drawn lines; none of them changes a point.

## Line and curve labels

{{ui:Label line or curve}} (Home tab, Measure group, or the Geometry tab; typed BEARINGLABEL) puts a label on each straight piece of a line you click. The label reads along the line, beside it: `N 45°30'15" E  125.50'`, or an azimuth, `Az 135°00'00"  125.50'`, with or without the distance.

1. Choose the tool. The Labels window opens: pick **Bearing** or **Azimuth**, whether to show the distance, and whether a click labels every straight piece of that line.
2. Click a piece of a feature line, a drawn line, a breakline, a pad, parcel or mass edge, a section line or an alignment tangent. Click as many as you like; {{key:Esc}} ends.

The label is tied to its line. Move the line or edit a vertex and the label reads the new bearing and distance, and turns with the line. If the line is deleted the label keeps what it said. 
**Curves.** Click a drawn arc, a circle, a parcel, pad, mass or feature-line curve, or an alignment curve and it gets a curve label tied to that curve in the same way: it follows the curve when it moves or is reshaped, and sits on the outside (convex side) of the curve, turned to read from the left. A spiral is not labeled (its circular part is).

**Choose what the label shows.** In the Labels window press {{ui:Edit}} on a label. Tick the fields to show, each on its own line, and move them up or down with the arrows. A curve has Radius, Arc length, Delta angle, Tangent length, Chord bearing (or azimuth, following the Bearing or Azimuth setting), Chord length, Curve direction (left or right), External and Mid-ordinate. A straight line has Bearing and Distance. One click presets: {{ui:Radius, arc length, delta}} (the usual set), {{ui:Chord bearing, chord length, radius}} and {{ui:All}}. {{ui:Put the text on the other side of the line or curve}} flips the text. Angles are written in the angle unit starred in General, Units. The set you pick is kept in this browser and starts the next label of that kind. A curve of 180 degrees or more has no tangent or external, so those lines are left out.

The angle format follows the angle unit you star in General, Units: degrees, minutes and seconds (the default), decimal degrees, gons or radians. The Labels window lists every label with its Distance and Azimuth switches.

## Inverse

{{ui:Inverse}} (Geometry tab, Points group; typed INVERSE) reports the bearing, azimuth, horizontal distance, slope distance, elevation difference, grade and the northing and easting differences between two points.

1. Pick the first point, then the second. A click that snaps to a survey point takes that point with its elevation; any other place takes the ground's elevation when there is a surface. Or type a point number, or `easting, northing`, in the boxes and press {{key:Enter}}. With two survey points already selected, the panel opens on them.
2. With **Chain** on, the end of each leg is the start of the next: keep picking points and the panel lists every leg. {{key:Esc}} stops picking.
3. {{ui:Place label}} puts the leg on the plan as a bearing label (one undo step). {{ui:Copy}} copies the numbers as text.

## Best fit

{{ui:Best fit}} (Geometry tab, Points group; typed BESTFIT) fits a line or a circular curve through survey points.

1. Select survey points and press {{ui:Use selected points}}, type numbers and ranges (`1-8, 12`), or press {{ui:Pick points}} and click survey points.
2. Choose **Line** or **Curve**. The fit is orthogonal (least squares on the distances measured square to the line or the curve), so a line running north fits as well as one running east. The panel shows the bearing and length of a line; the radius, center, delta, length, chord and tangent of a curve.
3. Read the offset of each point from the fit, the largest offset, the RMS offset and the worst point. Untick a point's **Use** box to leave it out; the fit is worked again at once. {{ui:Leave out the worst point}} does it for you.
4. {{ui:Draw line}} or {{ui:Draw arc}} adds the result as drawn linework (a feature line, one undo step), with a bearing label tied to a line if the box is ticked. {{ui:Make alignment}} makes an alignment through the fit; a curve keeps its radius. A curve of 180 degrees or more is drawn but not made an alignment.

The fit needs two points for a line and three for a curve. Points that run straight cannot fit a curve, and the panel says so.
