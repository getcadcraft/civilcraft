---
title: Inlay: a pocket and a plug that fit
summary: Cut a pocket in one board and a matching plug in another from one outline and one V-bit, glue the plug in and saw its back off. The four numbers, what the panel checks and what it refuses.
section: tasks
order: 3
keywords: inlay, pocket, plug, glue gap, saw gap, start depth, margin, mirror, v-bit, fit, wood
---

## What an inlay is

Inlay is in the lab build of Router carving (0.13). An inlay is a shape cut into a board (the **pocket**) and filled with a piece of another wood (the **plug**) that was cut from the same outline. Choose **Inlay** in Router carving, select the outline (a circle, a leaf, a ring), set the numbers and press Make toolpaths. You get two programs: the pocket and the plug.

## The four numbers

A V-bit leaves walls that lean. The pocket is widest at the surface and narrower toward its floor. The plug is cut the other way round: narrow at its carved face and wider toward its back. Glued face down, the leaning walls meet and the plug wedges in.

- **Pocket depth**: how deep the pocket floor is.
- **Plug start depth**: how far the plug's face sits below the board's surface when it is seated. At that distance from its face the plug is exactly as wide as the pocket's opening at the surface, so the plug's face is cut smaller than the outline by that depth times the tangent of half the bit angle (1.44 mm per side for 2.5 mm and a 60° bit).
- **Glue gap (least)**: the room wanted under the plug for glue. The panel reports the gap you get, which is the pocket depth minus the start depth, and refuses less than you asked for. With a pocket 3 mm deep, a start depth of 2.5 mm and a glue gap of 0.5 mm the fit lines read: glue gap 0.5 mm, saw gap 2.5 mm.
- **Margin round the plug**: how much stock round the plug is cut away. It must be wide enough for the plug's wall to be cut to full height; the panel says how much.

The **saw gap** is the start depth: the plug's face sits that far below the surface, so you saw or plane the plug's back off flush with the board.

## Mirror, and what to cut where

The plug is cut face down, so its outline is mirrored left to right about the middle of the outline and it is cut in the same place as the pocket. Put the plug's stock on the machine face up; the plug program is cut to the start depth plus 1 mm, so the stock must be thicker than that. The Pocket and Plug buttons show each preview, and the two download buttons save `<name>-pocket` and `<name>-plug`.

A shape with a hole (a ring) gives a ring pocket and a ring plug. Both programs go through the same post and the same check as every other carving.

## What is refused

- A start depth deeper than the pocket: the plug would bottom out before it seats.
- Less room under the plug than the glue gap you asked for, or a negative glue gap.
- A margin too thin to cut the plug's wall.
- A shape too small to leave any face at that start depth.

A part of the shape narrower than the bit can enter at that depth is not refused. It is named with a point and its width: the pocket is shallower there and the plug has no material there, and the rest is planned.

## Not tested here

A real machine and real wood. Wood moves with the weather, bits have a tip radius, and a plug should always be test-fitted in scrap with your own bit before the real board. The fit is worked out for the cutter's ideal shape.
