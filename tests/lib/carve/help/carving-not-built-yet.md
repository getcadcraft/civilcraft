---
title: Router carving: what it does not do yet
summary: The things people ask a CAM program for that Router carving does not do yet, so you know before you start.
section: tasks
order: 5
keywords: not built, limits, 5 axis, lathe, tool library, simulation, nesting, text, fonts
---

## Not built

- **Letters from text.** Router carving carves outlines, and CadCraft has no command to turn text into outlines yet, so text in a drawing is not carved. Bring letters in as outlines (for example a DXF or SVG where the text was converted to curves in the program that made it) or draw them.
- **Picture to outline.** It does not trace a picture into vector shapes; for a picture use a relief.
- **Inlays with an end mill, and inlays over a curved surface.** Inlay works with a V-bit on a flat board: straight-sided inlays cut with an end mill and inlays on a curved surface are not built.
- **Tiles for an inlay, and a tile edge that goes round the shapes.** Inlays are not tiled, and a tile is cut straight at its edge.
- **A depth map from a part, and undercuts.** A depth map is made from a picture, an STL or OBJ file or the 3D solids of the open drawing; only what is seen from the chosen side is carved. A 16-bit PNG is read with all its levels; other pictures, and interlaced 16-bit PNGs, with 256 levels of gray.
- **The picture inside the drawing.** A relief keeps its settings in the drawing but not its picture, which stays on the computer that made it; on another computer you choose the picture file again. A job of several cuts is kept in the drawing; an inlay is not kept, and sending the job to a machine is not built.
- **A texture over a relief or a curved surface, patterns of your own.** Texture marks a flat background inside outlines with the five ready patterns; it does not follow a relief or a curved surface, and you cannot draw a pattern of your own.
- **A tool library.** You type the bit each time; the settings are kept.
- **Running or jogging the machine from the panel.** The bit-change lines are written into the file; the panel does not move the machine, so you jog and press resume on your controller.
- **A fixed tool setter, and probing X and Y.** Only a touch plate for Z, set again at each bit change; stored bit lengths and finding an edge or a corner are not built.
- **Real machine limits.** The preview and the check model the cutter's shape and the program's text, not your machine's acceleration, spindle power or the tip radius of a real V-bit.
- **Two-sided work, 4 and 5 axis, lathe.** Not built.
- **Tabs and holding down, lead-in and lead-out arcs, ramping.** Cuts plunge at the plunge feed.
- **Arcs in the G-code.** Paths are short straight lines.
- **Other apps.** It is in CadCraft. PartCraft, ModelCraft and SuperCad Studio come later through the same engine.

Tell us what you need first.
