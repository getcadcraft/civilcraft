---
title: Intersection grading and curve returns
summary: Round a corner between two roads with one, two or three centers, and gather the feature lines of an intersection into one surface that is ordered, cut and layered like a feature group.
section: tasks
order: 68
keywords: intersection, junction, curve return, curb return, kerb return, multicenter curve, compound curve, three-centered curve, corner radius, intersection grading, intersection corridor, island, tee, crossroads, ruled line, CURBRETURN, offset alignment
---

## Round a corner

1. Choose **Surface › More › Curve return** (on a ribbon: the {{ui:Corridors}} group; or type CURBRETURN).
2. Click the first line near the corner, then the second line at the same corner. A line can be an alignment or an offset alignment, such as an edge of pavement.
3. The curve is selected. Set its radius in Properties, or drag the square at its middle.

A curve return follows its two lines when they move. In Properties you can choose **Two centers** or **Three centers**: a flat curve beside the line, then the tight one. The shift is how far the tight curve is moved in from the line.

Designer is responsible for confirming values, such as the radius a new curve starts with.

Its ends always have the elevation of the two lines. Between them the profile leaves and meets the lines at their own grades. Add or change a point in Properties to make the profile yours, or choose **Back to automatic**. **Add a point** puts one in the middle of the longest stretch without a point, and shortens a vertical curve that would reach over it. If the points or curve lengths do not fit, Properties says why and keeps them there, so you can change them. It draws in the Offset alignment element styles, and it opens in the profile view.

## One surface for the intersection

Grade an intersection with feature lines. The offset alignments and curve returns stay as they are: they are the plan you build the lines on, and they are not put in terrains, surfaces or feature groups.

1. Choose **Surface › More › Intersection grading** (or type INTERSECTIONCORRIDOR), then **New grading**. An intersection grading is a feature group, so it also shows in the {{ui:Feature groups}} panel.
2. Open it and choose **Create longitudinal feature**, then click an offset alignment, a curve return or an alignment. The line it makes joins the grading. {{ui:Stepped offset}} and {{ui:Quick drape element}} make lines the same way; add those with **Add a feature line**. See [Feature lines](topic:feature-lines).

- The edge is the outside of its lines. If the lines do not close, the panel says so: add a line across the open end, or choose a closed line as the edge.
- While the panel is open, an opened grading shows its triangles and edge on the plan.
- A small gap between two of its lines (up to 3 ft, or 1 m) is closed, and the panel says so. A larger one is reported with its place.
- **Line across** draws a feature line between two offset alignments, alignments or curve returns: click one, then the other. Its ends stay at those stations and take the elevations there, so it follows when they move. If a line has no elevation at that place, no line is made and the status line names it: the design profile of its alignment has to reach there first.
- **Cut out an island** takes a closed feature line out of the surface.
- **Add a terrain template** puts pavement layers inside its edge. **Cut the roads here** cuts the corridors of its roads at the edge. **Make a terrain** makes a terrain from it.

Merge and clip lists it beside pads, corridors and feature groups.

An intersection corridor made before keeps its offset alignments, alignments and curve returns, and works as it did.

## Templates along an edge

Select a curve return or an offset alignment and use **Feature templates** in Properties: a pavement, curb or sidewalk template then runs along it, on its own profile. Open **Along the line** under it:

- **No end condition**: the template stops at its own outer edge and does not slope to the ground. Ticking or clearing it works at once, without {{ui:Apply}}.
- **Interval**: how often a section is placed. Empty uses the stroking interval of the line.
- **Key station**: type a station, or pick it on the plan, and a section is placed exactly there.
- **Point controls by station**: between two stations, move a template point (such as the edge of pavement) to a width you give, or make it follow another line.

Each template along a line is its own surface, listed in Merge and clip with the other corridors.

## Stroking, styles and picking

- A curve return and an offset alignment have a **Stroking interval** in Properties: how often the line gives a point to surfaces and templates.
- A curve return has its own **Element style** list (**Curve returns** under Alignment): **Default**, **Curve Return** colors, and **Pavement edge**, **Pavement crown** and **Pavement seam** to name these lines for construction.
- Feature lines snap to offset alignments and curve returns.
- Click a line or a terrain template on the plan to see its Properties. **Alt+click** again on the same place to take the next object under it.

## Drawing it from two roads

The **Intersections** add-on draws all of this from your roads and the number of lanes. Add it in {{ui:Settings}} › {{ui:Add-ons}}. Without it, the lines it made stay ordinary lines that you can edit.
