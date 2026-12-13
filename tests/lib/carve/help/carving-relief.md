---
title: Carving a relief from a picture or a 3D model, and engraving
summary: Turn a gray picture, an STL or OBJ model or the 3D solids of your drawing into a 3D relief with a ball, flat or V cutter and a roughing pass, or follow lines at a depth.
section: tasks
order: 3
keywords: relief, from this drawing, 3d solids, depth map, heightmap, grey picture, 3d carving, ball nose, roughing, stepover, scallop, engraving, engrave, gray picture, stl, obj, 3d model, levels, gamma, smoothing, draft, normal, fine, 16-bit
---

## A relief from a picture

1. Under {{ui:What to cut}} choose {{ui:Relief}} and pick a picture. A gray picture works best: white stays at the top of the material and black is cut to the full depth (tick {{ui:Black is the top}} to turn that round).
2. Set the **width** of the relief (the height follows from the picture) and the **depth**, and where its lower left corner goes.
3. Choose the cutter: ball nose (the usual finishing bit), flat end mill, or V-bit. A ball nose leaves a small ridge between lines; the result panel tells you how high.
4. Leave **Rough first** ticked to clear most of the material with a flat mill in layers first, leaving a little (default 0.3 mm) for the finishing pass.
5. {{ui:Make toolpaths}}.

The picture is resampled to at most 1200 pixels on its long side. The size of a pixel on the relief limits how fine the lines can be: a V-bit needs fine lines, so use a smaller relief or a larger picture. A 16-bit PNG is read with all its levels; other pictures have 256 levels of gray.

## A relief from a 3D model

You do not need a second program to make the gray picture first.

1. Under {{ui:What to cut}} choose {{ui:Relief}}, then {{ui:Open a 3D model…}} and pick an STL (binary or text) or OBJ file. You can also drop the file on the panel.
2. The add-on makes the **depth map**: the model as seen from the chosen side, lighter where it is nearer to you. Where there is no model the map is black, the floor. A small shaded picture of the model stands beside the map.
3. Choose {{ui:Seen from}}: Top, Bottom, Front, Back, Left or Right. The model's Z axis is up; Front looks along Y. {{ui:Turn about X}}, {{ui:Turn about Y}} and {{ui:Turn about Z}} turn the model in degrees, in that order, before it is looked at.
4. Set the **width**. The height follows from the model. The **depth** is the distance from the nearest point of the model to its farthest, so you can make a relief flatter or deeper than the model. The panel says which depth keeps the model's own proportions. The file's own units do not matter.
5. {{ui:Make toolpaths}}.

Only what you can see from the chosen side is carved: an undercut is hidden by what is over it. The map has about one cell for each 0.075 mm of the relief, from 200 up to 1200 cells on the long side. A model file can be up to 200 MB and 3 million triangles.

The file is not kept. The add-on remembers its name, the view, the turns and the adjustments; open the file again after reloading.

## A relief from the 3D solids of this drawing

You can carve what you drew without saving an STL first.

1. Draw solids on the drawing's 3D tab.
2. Under {{ui:What to cut}} choose {{ui:Relief}}. Choose {{ui:All solids}} or {{ui:Only the picked solids}} (pick them on the 3D tab first), then press {{ui:From this drawing}}.
3. The view, the turns, the width, the depth, the adjustments and the finish work as for a model file. The map is made from the solids as they are now.
4. After you change the solids, press {{ui:Read again}}. The map does not follow the 3D tab by itself.

When the drawing has no 3D solids the choice is off and the panel says why. The triangles are not kept in the drawing, only the settings; a relief made this way is read again from the solids when you reopen it. Solids from other programs are read too, but only with {{ui:All solids}}; they cannot be picked.

## Changing a relief later

When you draw a relief, the add-on keeps it in the drawing under the picture's file name. The panel lists the reliefs of the drawing with their width and depth.

- **Edit** on a relief (or **Edit relief of the selected line** after you select one of its toolpath lines) brings every relief setting back into the panel. Change what you want, then press **Update this relief in the drawing**. Only the lines of that relief are replaced, and one Undo brings the old lines back with the old settings.
- **Erase** removes only that relief's lines. **New relief** leaves editing, so the next Draw adds another relief.
- The settings are in the drawing, so they travel with the file. The picture is not: it stays on the computer that made the relief, in this add-on's own storage (at most 8 pictures, each reduced to 256 on its long side when larger; the panel says when the kept picture is coarser than the one you first used). On another computer, or after the storage was cleared, the panel names the picture and asks for the file; the same file is taken without a word, another picture only after a plain warning that it is not the same one.
- A relief made from a 3D model comes back with its settings and the model's name; the model file is always asked for again.
- Toolpaths drawn by V-carve, engrave or inlay are not part of a relief; drawing them leaves the reliefs alone.

## Adjust the map

These work on a picture and on a model, and change what is carved. The map shown in the panel follows, and toolpaths you have already made are made again.

- {{ui:Black point}} and {{ui:White point}} (percent): heights at or below the black point go to the floor, at or above the white point to the top, and what lies between is stretched over the whole depth. The white point must be above the black point.
- {{ui:Gamma}}: above 1 lifts the middle heights, below 1 lowers them.
- {{ui:Smoothing}}: a radius in millimeters that softens steps and noise.
- {{ui:Black is the top}} turns the map over. It is applied before the levels and gamma.

{{ui:Reset adjustments}} puts the points, gamma and smoothing back. They are remembered, so they also apply to the next picture or model.

## Finish: Draft, Normal, Fine

With a ball nose or a flat end mill, {{ui:Finish}} sets the {{ui:Stepover}}, the distance between finishing lines as a share of the bit's diameter: Draft 20 %, Normal 10 %, Fine 5 %. These are our own starting values. Closer lines leave a smaller ridge and take longer; toolpaths you have already made are made again, so you see the new time at once. If you type another stepover the choice reads {{ui:Custom}}. Lines sit on whole cells of the map, so the result gives the spacing that is really cut, and a coarse picture can give the same lines for Normal and Fine.

## Save the depth map

This part is in the lab build of CadCraft (the Router carving add-on, 0.9.4).

Under the relief settings, choose what {{ui:Depth map as}} should write and press {{ui:Save depth map}}. The button wakes once a picture or a model is loaded. You get the map as it is carved: resampled, adjusted, and turned over if {{ui:Black is the top}} is ticked. White is always the top of the material and black the full depth. You do not need to make toolpaths first, and the toolpaths are not changed. Your choice is remembered with the other carving settings.

- **16-bit PNG** or **8-bit PNG**: one gray picture. The line beside the choice gives its size in pixels, the millimeters per pixel and the depth that black stands for. Type those into the program you open it with, as a PNG does not carry them for you. The files are called `carving-depth16.png` and `carving-depth8.png`.
- **Masks per layer (zip)**: one black and white picture for each layer, as thick as {{ui:Layer}} says, for cutting the relief as stacked layers, on a laser for instance. White is where that layer takes material away: everywhere the relief is below the level above. `masks.txt` in the zip gives the size, the depth, the step down and the levels of each layer. {{ui:Layer}} is the same setting roughing uses (with {{ui:Rough first}} off it appears beside the choice); at most 100 layers. The zip is `carving-masks.zip`, and its pictures are named by layer and depth: `layer-02-z-3.00.png` is the second layer, which goes down to 3 mm.

The roughing toolpaths use the same levels but cover less than the masks: a flat mill has a width, and roughing leaves a little material for the finishing pass. Roughing can also stop one level before the last mask.

For example: load a gray picture, set the width to 128 mm and the depth to 3 mm, choose {{ui:Masks per layer (zip)}}, type 1.5 in {{ui:Layer}} and press {{ui:Save depth map}}. The zip holds two masks and `masks.txt`. The first mask is white wherever anything is carved; the second only where the relief goes deeper than 1.5 mm.

A 3D model and a 16-bit PNG give the 16-bit file all its levels. Other pictures are read with 256 levels of gray, so the 16-bit file holds those levels spread over the 16-bit range. The saved map has the adjustments in it.

## It does not cut into the picture

The cutter is dropped onto the surface: at every point its tip goes as low as it can without the body of the cutter touching the relief. The tests cut the paths into a simulated block and check that finishing never goes below the picture, with a ball nose, a flat mill and a V-bit. A round tool cannot reach a corner narrower than itself, so a deep corner is left rounded, and the border of the picture within a tool radius is left as it is.

## Engraving

Choose {{ui:Engrave}} to follow lines and outlines at a depth, in passes of at most the depth you set. Open lines and closed shapes are both followed. A V-bit's line is as wide at the top as it is deep: the result panel gives the width.
