---
title: Gravel on a pad, topsoil on its slopes
summary: Put different materials on a pad's top and its side slopes, give a terrain template several shapes (outside or hole), and lay a template along a feature line.
section: tasks
order: 68
keywords: terrain template shapes, interior shape, hole, exterior, pad top, side slopes, gravel, topsoil, feature template, apply template to feature, curb, retaining wall, noise wall, ditch
---

## Layers on a pad

Select a pad (or a closed design line) and open its Properties. Under **Layers on this object** choose **Gravel on top, topsoil on the slopes**. CivilCraft adds two terrain templates on the proposed surface: gravel inside the pad's edge, topsoil from the edge out to the daylight line. Each follows the pad when you move or resize it. One undo removes both. Quantities per material are listed under Earthwork, Materials.

## Several shapes in one terrain template

Under Terrain templates each template has a list of shapes. Every shape is **Exterior (lies inside)** or **Interior (a hole)**. The template lies inside any exterior shape and outside every interior shape. With no exterior shape it covers the whole terrain, so one interior shape alone means "everywhere except here". Shapes can be parcels, pads, closed lines, feature groups, a terrain's boundary, or a pad's top or side slopes. Use **Add a shape** and the cross to remove one. A new shape row takes no shape on its own: choose it from the list (long lists fill when opened and have a filter box), click the crosshair button and then the shape in the drawing, or type its name. A new terrain template is a **draft** with no surface and no shape: nothing is worked out until you set the surface, the shapes and press {{ui:Apply}} (under {{ui:Add a shape}}). The Properties say what is missing. Later changes to it wait for {{ui:Apply}} as well, and the plan keeps showing the applied one meanwhile; {{ui:Discard changes}} drops them. Tick {{ui:Apply each change at once}} to bring back the old behavior (a new template on the existing ground, each change made as you make it). The same shape can be a hole in one template and an exterior in another, so a gravel area and the topsoil round it never overlap. Sections, 3D and the plan show every layer.

## A whole terrain, or a site surface

Each terrain template has a **Surface / Terrain** list. It offers the site surfaces (**Surface: Existing ground**, **Surface: Proposed surface**) and every terrain in the project (**Terrain: Pond 1**). Choose a terrain and the template lies on that terrain's own surface inside its outline: no shape is needed, and it works whatever the terrain's Use is, an independent terrain included. A shape can still narrow it.

The shape list names each shape with its kind first (**Pad: Pad 1**, **Feature line: Lot edge**, **Terrain: Pond 1 (its exterior boundary)**) and the zones of a pad as **Pad 1: Pad top** and **Pad 1: Pad slopes**. The pointer button beside a shape picks it on the plan: click a pad, a closed feature line, a parcel, a feature group or a terrain outline (the smallest one under the click is taken). Picking a value in the panel keeps it where it was scrolled.

## Feature templates

In a feature line's Properties, **Add a template to this line** lays one corridor template along it: station 0 is the line's start, the plan comes from the line (arcs too) and the vertical from its own elevations. Choose both sides, left or right. It is a separate object: select, rename, or remove it without touching the line, and put several on one line. It lies into the proposed surface like a corridor and is counted in the materials. To use it in a feature group, pick the group in the same block and choose **Add to group**.

A new feature template starts as a draft: you choose its template and side, nothing is worked out, and the proposed ground does not change. Press {{ui:Apply}} under the templates to make it; a later change to an applied one waits the same way until you press {{ui:Apply}} ({{ui:Discard changes}} drops it). **Apply each change at once** brings the old behavior back (a new one takes the first pavement template at once).

**Where the template is drawn along the line.** A section of the template is made every stroking interval of the line (the line's own **Stroking interval** in its Properties; with none, or 0, every 10 ft, or 3 m in a metric project), and at every vertex of the line: each corner, and the start and end of each arc (PC and PT), so corners and curve ends are exact. Two sections closer than 0.01 ft (0.003 m) are made one. A very small interval on a long line is held to about 4,000 sections. A file saved before this opens as before; the proposed surface along a line with corners or arcs gains the extra sections (in the check lines the fill figure moved by 0.7 to 2.3 percent), and a line that has a stroking interval of its own now follows it.

The line needs elevations on at least two points. A template that cannot be worked out says why under its name.
