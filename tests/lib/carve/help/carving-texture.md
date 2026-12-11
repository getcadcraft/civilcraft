---
title: Texture: a pattern of tool marks inside an outline
summary: Give a flat background a hand-worked look with waves, scallops, hammered dimples, crosshatch or ripples, carved inside a closed outline and checked before you cut.
section: tasks
order: 4
keywords: texture, pattern, waves, scallops, hammered, crosshatch, ripples, background, sign, tray, door panel, ball nose, seed, irregularity
---

## A texture inside an outline

Texture fills the flat background of a sign, a door panel or a tray with marks made by the bit, in a pattern you choose. It works inside closed outlines: a shape drawn inside another is an island and stays smooth.

1. Draw the outline (for example a rectangle, with a circle inside it for an island), then under {{ui:What to cut}} choose {{ui:Texture}}.
2. Pick a pattern from the row of small drawings:
   - **Waves**: parallel lines at the angle you set, whose depth swells and fades along each line.
   - **Scallops**: rows of short scoops that overlap, every second row shifted by half a scoop.
   - **Hammered**: dimples scattered at random, never closer than the spacing.
   - **Crosshatch**: two sets of lines crossing at right angles, at one depth.
   - **Ripples**: rings round a point (the middle of the outline, or one you type), shallower further out.
3. Choose the bit (ball nose or V), the **depth** (the deepest the bit goes), the **spacing**, the **angle** where it applies, and the **irregularity** from 0 to 100 %: 0 is regular, higher varies the length, phase and depth of the marks.
4. {{ui:Make toolpaths}}. The preview shows the marks, the result shows how many there are, and the check reads the program back. The deepest Z in the file is the depth you typed.
5. {{ui:Draw toolpaths in the drawing}} keeps the texture with its settings and its seed. It appears in the list of textures, where you can open it, change it and update it in place.

## The seed

The marks that look random are not: they follow from the **seed**, a whole number. The same seed and the same numbers give the same marks on every computer, so typing a seed again brings the same scatter back. {{ui:New seed}} picks the next one and makes the job again.

## Where the marks stop

Marks stay a bit radius inside every outline, so no cut reaches an edge. A V-bit gets wider as it goes deeper, so its margin is the width at the largest depth. An outline too small for the bit gives an error, not an empty job.

## Long programs

Paths are short straight lines, and a large area with a small spacing makes a very long program. The panel warns above about a quarter of a million points and refuses a job past one and a half million: widen the spacing or texture a smaller area.

Like the other jobs, it is a starting point: air-cut the first run, and check the program against your machine.
