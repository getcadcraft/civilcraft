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

Under Terrain templates each template has a list of shapes. Every shape is **Exterior (lies inside)** or **Interior (a hole)**. The template lies inside any exterior shape and outside every interior shape. With no exterior shape it covers the whole terrain, so one interior shape alone means "everywhere except here". Shapes can be parcels, pads, closed lines, feature groups, a terrain's boundary, or a pad's top or side slopes. Use **Add a shape** and the cross to remove one. The same shape can be a hole in one template and an exterior in another, so a gravel area and the topsoil round it never overlap. Sections, 3D and the plan show every layer.

## Feature templates

In a feature line's Properties, **Apply template to this line** lays one corridor template along it: station 0 is the line's start, the plan comes from the line (arcs too) and the vertical from its own elevations. Choose both sides, left or right. It is a separate object: select, rename, or remove it without touching the line, and put several on one line. It lies into the proposed surface like a corridor and is counted in the materials. To use it in a feature group, pick the group in the same block and choose **Add to group**.

The line needs elevations on at least two points. A template that cannot be worked out says why under its name.
