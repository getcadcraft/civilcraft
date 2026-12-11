---
title: Lightning protection: draw the system on the roof
summary: In BimCraft, draw air terminals, roof and down conductors, test joints and earth electrodes on the building, check them with the rolling sphere and save a parts table.
section: start
order: 3
keywords: lightning protection, air terminal, rod, roof conductor, mesh, down conductor, test joint, earth electrode, ring electrode, rolling sphere, spacing, parts table, CSV, plan symbols
---

## Draw the system on the roof

This part is in BimCraft. Open a model, then the **Lightning, earthing and busbars** tab and **Draw the system on the roof**.

1. Pick the **Plan the drawing is on** (the top level to begin with) and check the **Ground level**.
2. Give a **Rod height**, press **Draw rods** and click on the roof. A click near a corner, an edge or a ridge lands on it. Esc ends.
3. For roof conductors press **Draw a roof conductor**, click points along the roof and click the last point again (or press **Finish**). **Mesh over a roof** covers one roof face; leave the mesh size empty to use the mesh width of the chosen class.
4. For down conductors give a number (or a largest spacing) and press **Space evenly** (it replaces the down conductors already drawn; a largest spacing, when filled in, sets the number), or press **Draw down conductors** and click at the edge of the roof. With the switch on, each gets a test joint and an earth electrode at its foot. A down conductor drops straight from the roof edge. **Ring electrode** runs one round the outline, in place of an earlier ring.
5. Press **Check with the rolling sphere**. The drawn rods and roof conductors are the air terminals, in place of the typed list. Crosses on the plan show where the sphere can touch, and the same places are listed.

Pick the protection level under **Lightning protection of a structure**.

## Plan symbols

- Circle with a dot: rod. Dashed line: roof conductor or ring electrode.
- Triangle: down conductor. Square beside it: test joint. Earth mark: earth electrode.

## What is written into the model

- Each part is a thin solid in the model, and the symbols are drafting lines on the chosen level. Each change is two undo steps: the parts, then the symbols.
- A check writes the crosses; switch **Mark touched places on the plan** off to leave the model alone. Changing the drawing removes the crosses.
- Save the model to keep the drawing. Change a position or a height in the list in the panel, and remove a part with its x. A part deleted in the model leaves the list too.

## Down conductors and the table

The panel compares the drawn down conductors with the class: the least number for the length of the outline, and the typical distance between them. It names each gap that is longer. The outline is the edge of the largest roof, so on a building with several separate roofs check the others yourself. These rules are marked as not checked against the standard.

**Counts and lengths** lists each kind; **CSV file** in the same section saves the totals and every part.

## Limits

Roofs are read as flat faces. A down conductor drops straight from the roof edge, so where a wall stands out past that edge it is drawn inside the wall. The parts are saved as generic elements, not as typed electrical parts, and bonding bars are not drawn. Curved roofs, pitched roofs and several separate roofs have not been tried in the app.
