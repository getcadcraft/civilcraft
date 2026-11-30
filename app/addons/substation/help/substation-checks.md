---
title: Lightning, earthing and busbars: the checks
summary: What the earthing grid, separation distance and busbar force checks do, which values you give, and what is marked as not checked.
section: start
order: 2
keywords: earthing grid, tolerable voltage, surface layer, split factor, decrement factor, separation distance, kc, busbar, psi, swing angle, not checked against the standard
---

## Earthing grid

- Give the soil resistivity, an optional surface layer, the shock duration, the grid size, spacing, depth and conductor diameter, and either the earth fault current with a split and a decrement factor, or the grid current itself.
- The result lists the grid resistance, the ground potential rise, the mesh voltage and the step voltage next to the tolerable touch and step voltages for the body weight you chose.
- If the mesh voltage is over the limit the panel tries closer spacings and tells you the first one that passes.
- Rectangular grids only. The decrement factor and the split factor are yours: take them from your own table.

## Separation distance

Pick the number of down conductors and the material between, and give the length along the conductor. The panel gives s from the level's coefficient, kc and km.

## Busbars

- Rigid: the force between conductors, the bending and sub-conductor stresses against the yield stress, and the force on the supports. Without a frequency calculation the dynamic factors follow the simple rule and the result says so.
- Flexible: the pull during and after the short circuit, the swing angle and the swing-out. Psi and the largest swing angle are charts in the standard: give them, or the panel marks what it used instead.

## Marks

A line that says "not checked against the standard" means the value or rule was read only in a public document, or could not be found and a stated stand-in was used. Read it before you rely on the number.
