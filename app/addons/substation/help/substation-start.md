---
title: Lightning, earthing and busbars: getting started
summary: Roll a lightning sphere over a structure, check an earthing grid's step and touch voltages, and work out short-circuit forces on busbars. A calculation aid, not an approval.
section: start
order: 1
keywords: lightning, rolling sphere, protection angle, air terminal, down conductor, separation distance, earthing, grounding, step voltage, touch voltage, ground potential rise, busbar, short circuit force, rigid, flexible, add-on
---

## What you'll do

1. Switch the add-on on in {{ui:Settings}} › {{ui:Add-ons}}, then open the **Lightning, earthing and busbars** tab.
2. Open **Lightning protection of a structure**. Pick the protection level and type a box (or, in BimCraft, choose the open model and press **Read the open model**). Press **Rods at the corners**, then **Roll the sphere**.
3. Open **Earthing grid**, press **Load the first published example**, then **Check the grid**. Change the spacing and check again.
4. Open **Busbar short-circuit forces**, pick **Rigid** or **Flexible**, load the published example and press **Calculate**.
5. Open **Sources and marks** to see where each value was read and what is not checked against the standard.

In BimCraft you can also draw the terminals on the roof of the open model: see **Lightning protection: draw the system on the roof**.

## Reading the sphere result

- Red points in the plan are places the sphere can touch the structure. Add a rod or a conductor near them and roll again.
- The result says how fine the grid was. A smaller step is closer but slower.
- The protection angle is listed per rod. Between the printed heights it is a straight line, marked as interpolated.

## An aid, not an approval

Every result is for an engineer to check. Values from the standards were read in public documents that quote them, never in the standards themselves, and the panel marks what is not checked against the standard.
