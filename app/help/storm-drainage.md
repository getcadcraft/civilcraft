---
title: Work out storm flows, pipe sizes and the hydraulic grade line
summary: Draw the catchments that drain to each structure, add up the flows down the network with the rational method, size the pipes by Manning's equation, and see where the hydraulic grade line runs full or reaches the surface.
section: tasks
order: 92
keywords: storm drainage, catchment, drainage area, rational method, runoff coefficient, time of concentration, rainfall intensity, idf, manning, pipe sizing, hydraulic grade line, hgl, energy grade line, egl, surcharge, flooding, tailwater
---

Storm drainage works on the [pipe network](topic:pipe-network): draw the network first, then the areas that drain into it. Everything appears under **Storm drainage** in the right panel when nothing is selected.

## Draw a catchment

1. Click **Draw a catchment** under **Storm drainage**.
2. Click the corners of the area that drains to one structure. {{key:Enter}} or a double-click finishes; {{key:Backspace}} takes back the last corner, {{key:Esc}} stops.
3. The catchment drains to a structure inside it, else the nearest one. Its **Properties** open: set its name, the **Runoff coefficient C** (the share of the rain that runs off, 0 to 1), the **Time of concentration** in minutes, and which structure it **Drains to**.

**Draw another catchment** in its Properties starts the next one. Click inside a catchment on the plan to select it; {{key:Delete}} removes it. Each change is one step: {{key:Mod+Z}} undoes it.

## Set the design storm

The rainfall intensity is i = a ÷ (tc + b) to the power c, in inches per hour for a feet project and millimeters per hour for a meter project. Fit **Intensity a**, **b** and **c** to your own intensity-duration-frequency curve for the return period you design for.

:::warning
The starting intensity curve, Manning n (0.013) and junction loss (0.5) are placeholders, not a standard. Set them from your own rainfall data and design criteria.
:::

- **Shortest time of concentration**: no pipe is worked out at a shorter time (10 minutes to start).
- **Manning n**: the roughness of the pipes. A pipe given a {{ui:Material}} from the rule set in force uses that material's n instead: in the table, the sizing, the grade lines and {{ui:Route the storm}}.
- **Junction loss**: the head lost in each structure, as a share of the velocity head V²/2g of the pipe leaving it.
- **Water level at the outlet**: the tailwater, where the last pipe empties. Leave it empty when the outlet runs free.

## How the flows add up

Each pipe carries every catchment above it. Q = C × i × A, where C × A is summed down the network and i is the intensity at the longest time of concentration of the water arriving: a catchment's own time, or the time from an upstream catchment plus the travel time through the pipes (length ÷ the velocity flowing full). A catchment with C = 0 and a pipe that carries no water do not count. Q is in cubic feet per second (A in acres) or cubic meters per second (A in hectares).

## Size the pipes

The table under **Flows and grade lines** shows, for each pipe, the flow, what it carries flowing full at its slope, the velocity, the hydraulic grade at its top and foot, and how deep it flows.

**Size the pipes for these flows** gives each pipe the smallest standard size that carries its flow at its own slope (12 to 72 in, or 300 to 1800 mm). It is one step. The inverts stay where they are: if sizes change, use **Set every invert from the rules** to keep the cover, then check the table again.

## Read the grade lines

The hydraulic grade line (HGL) is worked out from the outlet upstream:

- A pipe flowing part full has its HGL at the water surface: the invert plus the normal depth.
- When the water below is higher than its crown, or it carries more than it can flowing full, it flows full (surcharged) and its HGL rises by the friction slope over its length.
- At each structure the HGL is the leaving pipe's top HGL plus the junction loss.
- The energy grade line (EGL) is the HGL plus the velocity head.

A pipe that flows full is listed, and so is any structure where the HGL is above the rim: water reaches the surface there, and the structure is ringed in red on the plan. Select a pipe or a structure to see its flow, depth, velocity and both grade lines in its Properties.

## Route a storm

The rational method gives one peak for each pipe. {{ui:Route the storm}} (under the results, in the network's Properties) works out the whole storm instead: each catchment's runoff over time, carried down the pipes with their travel time and storage, and added where they meet.

1. Leave {{ui:Rain lasts}} and {{ui:Rain intensity}} empty to use the longest time of concentration and the rainfall curve above, or type your own.
2. Press {{ui:Route the storm}}. The table lists, for each pipe, the highest flow in and out, how much lower the outgoing peak is, how much of the pipe's full capacity it uses, and the minute it peaks.
3. Each outlet gets a small flow-over-time chart and {{ui:Download the hydrograph (CSV)}}.

A catchment sends out the rain averaged over its time of concentration, so a storm shorter than that peaks lower than C × i × A. Each pipe is routed with the Muskingum–Cunge method, using the flow-depth the rational method already found. Two branches with different times of concentration do not peak together, so their sum is lower than the sum of their peaks.

This does not model surcharge, backwater, storage in structures or flooding. A pipe whose routed peak is above its full capacity is listed, and its water is passed on as if it fitted. Use it to see timing and attenuation, not to size the pipe. It is a calculation aid: an engineer checks it.

## Inlets and gutter spread (0.14, in the lab)

Select a structure of a storm network and choose {{ui:Inlet}}: {{ui:Grate}}, {{ui:Curb opening}}, {{ui:Slotted drain}} or {{ui:Combined (curb opening and grate)}}. Set whether it is on a grade or in a sag (a low point), its sizes, the street's cross slope, grade and gutter n, optional depressed-gutter width and depth, and a clogging share.

1. The water that arrives is the structure's own catchments (C × i × A) plus any bypass sent to it.
2. Properties show how far the water spreads into the lane, the depth at the kerb, how much the inlet captures, how much runs on (the bypass) and the efficiency. Captured plus bypass is always the arriving flow.
3. Name another structure under {{ui:Bypass goes to}} to send the bypass there; it adds to that structure's arriving flow. A link that would go round in a loop is refused. The pipe downstream is sized from what was captured.
4. In a sag the inlet takes all of it, and the ponded depth and spread are shown with whether the weir or the orifice form ruled.
5. Type a {{ui:Spread limit}} in the Drainage block: an inlet whose spread is wider is marked in the inlet table and on the plan (a ring with its spread; no kerb line is drawn).

Method: gutter flow by the integrated Manning form (a uniform cross slope or a depressed gutter), then the equations of the federal urban drainage manual (HEC-22): a grate takes its frontal flow, reduced above the splash-over velocity, plus part of the side flow; a curb opening or slotted drain by its length for total interception; a combined inlet of equal lengths no more than its grate; in a sag a weir and an orifice form, the smaller ruling.

Limits: the splash-over velocity is the value you type (the manual's curves for named grate kinds are not built in), the clear opening share of a grate is yours too, and a combined inlet in a sag adds its two parts. Clogging only lowers the capture. Inlet spacing is not worked out for you, and median and ditch inlets are not built: see [Not built yet](topic:not-built-yet). A network without inlets is worked out exactly as before. It is a calculation aid: an engineer checks it.

## Saved with the project

Catchments and the storm settings are saved in the project file. They are not yet in the PDF plot, the DWG or DXF, or LandXML: see [Not built yet](topic:not-built-yet).
