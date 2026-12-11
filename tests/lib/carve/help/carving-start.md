---
title: Router carving: getting started
summary: What the Router carving add-on does, how to switch it on, and how to go from a drawing, a picture or a 3D model to G-code for a router in a few steps.
section: start
order: 1
keywords: carving, router, cnc, v-carve, vcarve, engraving, relief, depth map, g-code, gcode, sign, lettering, inlay, texture, grbl, add-on
---

## What it is

Router carving turns drawn shapes, a gray picture or a 3D model into G-code for a CNC router (or any machine that follows G-code). It does four things:

- **V-carve**: closed outlines such as letters and logos are carved with a V-bit that follows the middle of each shape, going deeper where the shape is wider, so the walls of the cut meet the edge of the outline exactly.
- **Engrave**: lines and outlines are followed at a depth.
- **Relief**: a gray picture, or an STL or OBJ model, becomes a 3D relief. White (or the part of the model nearest you) stays at the top and black is cut to the full depth. See [a relief from a picture or a model](topic:carving-relief).
- **Texture**: a pattern of tool marks (waves, scallops, hammered, crosshatch, ripples) inside a closed outline, for a hand-worked background. See [Texture](topic:carving-texture).
- **Inlay**: a pocket and a matching plug from one outline and one V-bit (see [Inlay: a pocket and a plug that fit](topic:carving-inlay)).
- **Tiles**: a job larger than the table, cut into pieces that each fit (see [Tiles: a job larger than the table](topic:carving-tiles)).

It is an add-on, not another app. It is free and off until you switch it on in {{ui:Settings}} › {{ui:General}} › {{ui:Add-ons}} › {{ui:Router carving}}. Its tab, {{ui:Carving}}, is then in the right panel.

## Your first V-carve

1. Draw closed outlines, or open a drawing whose letters are outlines (text is not outlines: see [what it does not do yet](topic:carving-not-built-yet)), or select the ones you want.
2. In the {{ui:Carving}} tab, under {{ui:Shapes}}, choose {{ui:Whole drawing}} or {{ui:Selection}}. The line under it says how many closed shapes and open lines it found.
3. Under {{ui:What to cut}}, choose {{ui:V-carve}}. Set the **bit angle** (60° and 90° are usual) and the **deepest cut**.
4. Under {{ui:Machine}}, set the feeds, the spindle speed and the heights for your machine.
5. Choose {{ui:Make toolpaths}}. The preview shows the block as it would be cut, darker where deeper, and the program is checked.
6. {{ui:Download G-code}}, or {{ui:Draw toolpaths in the drawing}} to see them on the CARVE layers first.

## Turn the carved block in 3D

After {{ui:Make toolpaths}}, the switch **View** above the preview changes it from {{ui:Flat}} to {{ui:3D}}. The block is drawn as a lit surface: drag to turn it, scroll to zoom, and {{ui:Reset view}} brings it back. The note under the view says how coarse it is drawn (a large block is drawn every few cells so a turn stays smooth) and how much the depth is stretched so shallow grooves can be seen. With tiles on, the preview stays flat.

The commands {{cmd:CARVE}}, {{cmd:CARVEDRAW}} and {{cmd:CARVEGCODE}} do steps 5 and 6 with the settings in the panel.

## Always air-cut the first run

The program is a starting point. Different machines read G-code differently, so check the post-processor against your machine's manual, set the zero where your program expects it, and run it above the material first.

## What it is not

It does not drive your machine, simulate chip loads or spindle limits, or know your bit's real geometry. See [what it does not do yet](topic:carving-not-built-yet).
