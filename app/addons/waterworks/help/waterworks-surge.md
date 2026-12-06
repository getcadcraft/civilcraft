---
title: WaterWorks: water hammer and surge
summary: See what a valve closing, a pump tripping or starting, or a demand cut does to the pressure along every main, and what a surge tank, an air chamber, an air valve or a relief valve does about it.
section: tasks
order: 103
keywords: waterworks, water hammer, surge, transient, pump trip, valve closure, surge tank, air chamber, air valve, relief valve, check valve, wave speed, vapour pressure, column separation, joukowsky, method of characteristics, vapor pressure
---

Add the add-on first. Draw or open a water network with the Water mains tools; the run starts from the steady state the water solver finds for it.

:::warning
A calculation aid only. It was checked against closed forms (Joukowsky, the Thoma surge-tank rise and period), against an exact traveling-wave solution and against a rigid-column integration, not against a measured transient in a real pipeline. A water engineer must check every result, and a real design needs the pipe's own wave speed, the pump's own inertia and curve, and a check of the vapor-pressure result by someone who knows column separation.
:::

## Run a transient

1. Open {{ui:Water hammer and surge}}.
2. In {{ui:Events and devices}} type what happens, one line each (the grammar is printed above the box):
   - `VALVE NODE 22 CLOSE OVER 3 AT 10` closes the end valve of a line that discharges to the air at junction 22, over 3 seconds, starting at 10 s. `VALVE PIPE 11 B CLOSE OVER 5` closes a valve inside the line at the downstream end of pipe 11. `VALVE NODE 22 CURVE 0:1 2:0.4 6:0` is a closure curve you type; the number is the valve's effective flow-area ratio, 1 open and 0 shut.
   - `PUMP 9 TRIP AT 2 INERTIA 500` is a power failure at 2 s: the pump slows by its inertia (kg·m², or lb·ft² in a project in feet) and a check valve in series stops reverse flow. `PUMP 9 START AT 0 RAMP 10` starts a pump from rest over 10 s.
   - `DEMAND NODE 12 TO 0 AT 2 OVER 1` cuts a junction's demand to a fraction of its steady value.
   - Devices: `TANK NODE 11 AREA 30 ORIFICE 8` (an open surge tank; add `ONEWAY` for one that only feeds), `CHAMBER NODE 11 VOLUME 5 ORIFICE 6` (an air chamber), `AIRVALVE NODE 7 INFLOW 4`, `RELIEF NODE 7 SET 120 DIAMETER 3`.
3. Type the wave speed for the pipes, or leave it blank and pick the pipe material (the Korteweg formula, from starting values for the material and wall: type your own when you know them). Set how long to run and how fine the grid is.
4. Type the ids of the nodes to plot over time, then press {{ui:Run}}.

## Read the answer

- A line says how many time steps and cells the run needed, and by how much the wave speeds were adjusted so every pipe holds a whole number of cells.
- Findings in red: a node whose head falls to vapor pressure, a node below atmospheric pressure, a pipe with a vapor cavity along it, and anything over the pressure rating you typed.
- The node table gives the highest and lowest head and pressure at each junction and when the highest came.
- Pick a pipe to see the highest (red) and lowest (blue) head along its length, and a node to see its head over time.
- {{ui:Save as CSV}} writes the node table, the envelope along every pipe and the time series.

## What it assumes

Friction is the steady-flow friction of the starting run. Pipes are straight between nodes. Tanks and reservoirs hold their level. A pump works in its normal zone with a check valve at a constant efficiency. A check valve closes at zero flow; slam is not modeled. Where the head reaches vapor pressure the water is allowed to separate (discrete vapor cavities), which overstates the spikes after a cavity collapses. At nodes with a pump, valve or device the head is only flagged. The list is printed under every result.
