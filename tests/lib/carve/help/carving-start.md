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

## A job of several cuts

Above {{ui:What to cut}} the list **Cuts in this job** holds the cuts of one job. Each cut has its own shapes, kind (V-carve, Engrave or Texture), bit and depth.

1. Set the panel below for the first cut (kind, bit, depth).
2. Under {{ui:Shapes for the new cut}} choose the selection now, every shape, or one layer, and press {{ui:Add cut}}. The shapes of a selection are remembered by the drawing, not the selection itself.
3. Change the panel for the next cut and add it. Rename a cut in its name box; move it with the arrows; {{ui:Remove}} takes it out; {{ui:Use its settings}} puts a cut's settings back in the panel, and {{ui:Update from panel}} saves the panel's settings into that cut.
4. {{ui:Make toolpaths}} runs every cut, in list order, into one block and one program. When the tick boxes under Bit change are on, a bit change is written between the cuts. The program check reads the whole program. Above the preview, {{ui:Show the block after}} chooses every cut or just one of them.
5. {{ui:Draw toolpaths in the drawing}} keeps the list in the drawing: save and open it, and the cuts are in the list again with their settings.

With no cuts in the list, Make toolpaths cuts what the panel says, as before. **Tiles take one cut**: with Tiles on, the panel says so and Make toolpaths asks you to remove the other cuts. A relief and an inlay are jobs of their own and ignore the list. Shapes a cut was made for must still be in the drawing: if they were erased, that cut says so.

The commands {{cmd:CARVE}}, {{cmd:CARVEDRAW}} and {{cmd:CARVEGCODE}} do steps 5 and 6 with the settings in the panel.

## Always air-cut the first run

The program is a starting point. Different machines read G-code differently, so check the post-processor against your machine's manual, set the zero where your program expects it, and run it above the material first.

## What it is not

It does not drive your machine, simulate chip loads or spindle limits, or know your bit's real geometry. See [what it does not do yet](topic:carving-not-built-yet).
