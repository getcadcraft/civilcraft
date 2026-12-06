---
title: Tiles: a job larger than the table
summary: Cut a job that is bigger than your machine's table into pieces that each fit, one G-code file for each, with optional registration holes.
section: tasks
order: 7
keywords: tiles, tiling, larger than the table, oversize, big sign, pieces, registration holes, pins, overlap, margin, zip
---

## When to use it

Use Tiles when the job is bigger than your table: a 800 × 300 mm sign on a 300 × 300 mm router, for example. Type the table size ({{ui:Table width}} and {{ui:Table depth}}), tick {{ui:Tiles}} and choose {{ui:Make toolpaths}}. You get one G-code file for each piece, named A1, A2, A3 … The row is a letter counted from the bottom and the column is a number counted from the left. Each file fits the table and starts from its own corner.

If you make toolpaths for a job that is outside the table and Tiles is off, the check says so and points you to Tiles.

## Margin and overlap

{{ui:Margin}} is the strip of the table left unused on every side, for clamps or screws. The usable size is the table less the margin on both sides, and must be at least 20 mm. {{ui:Overlap}} is how far neighboring tiles share: both files cut the overlap, so the pieces can be lined up by eye. With an overlap of 0 the cut lines of all the files add up exactly to the untiled job. The overlap must be less than half the usable table, and a job of more than 100 tiles is refused (the message gives the number).

## Registration holes

Tick {{ui:Registration holes}} to drill small holes along every line two tiles share, at the {{ui:Hole spacing}} and {{ui:Hole depth}} you set. The holes are at the same place on the board in both files. Put pins in the holes of the piece you have cut, and set the next piece of board over them. Only tiles that both have something to cut get holes between them. Make the holes shallow enough not to go through the board.

## The order to cut in

Cut bottom row first, from left to right. After each piece, slide the board along: the zero of each tile is listed in `tiles.txt` in the zip, measured from the job's lower left corner. A tile with nothing in it is left out and counted in the list and in the file.

## Downloading

The list shows each tile's size, lines and time. Choose a tile's name to see it alone in the preview, {{ui:Download}} on its row to save that file, or {{ui:Download all (zip)}} for one zip with every G-code file and `tiles.txt`. The commands CARVE and CARVEGCODE report the number of tiles; CARVEGCODE saves the zip.

## What it does not do

Inlays are not tiled. A tile edge does not follow round the shapes: the cut is simply stopped at the edge and the cutter lifts, then the next tile starts at the same line at the plunge feed. How well the pieces line up depends on your machine and how carefully you set the board: always air-cut the first piece.
