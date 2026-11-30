---
title: WaterWorks: sewer and storm, design and dynamic flow
summary: Size a gravity sewer or storm drain for its peak flow, run a storm, dry weather or rain-derived inflow down the pipes and manholes with surcharge and flooding, add a pumped lift station, draw the hydraulic grade line, and read or write an EPA SWMM file.
section: tasks
order: 103
keywords: waterworks, sewer, storm drain, gravity sewer, manning, part full, velocity, cover, invert, drop, peaking factor, rational method, time of concentration, design storm, rdii, inflow and infiltration, unit hydrograph, kinematic wave, dynamic wave, surcharge, flooding, manhole, lift station, wet well, pump, hgl, profile, swmm, inp
---

Add the add-on first. The section is at the end of the WaterWorks tab, "Sewer and storm". It works on the pipe network you drew with CivilCraft's Drainage and Sewer tools (structures, pipes, catchments, the people and area on a structure), or on a SWMM file you read in.

:::warning
A calculation aid only. It was checked against closed forms (Manning part-full flow, the rational method, time of concentration, RTK unit hydrographs, steady uniform flow, a wet well cycling) and against the results of EPA SWMM 5's example networks (Example 1 and the Extran manual's examples 1, 2, 6 and 7). Kinematic wave and the subcatchment runoff match SWMM's within 1 to 2 percent on Example 1. Dynamic wave on Example 1 is within 0.3 percent of the peak; in the surcharged, flooding Extran networks pipe flow series are within 2 percent of the peak on average and 5 percent in the worst pipe, and the flooded volume within 2 percent. A drainage engineer must check every result against the agency's own standard.
:::

## Check one pipe

Open {{ui:Check one pipe}}. Type a diameter, a slope in percent, a flow and Manning's n, then press {{ui:Check the pipe}}. The table gives the full-flow capacity and velocity, how deep the pipe runs at your flow (as a share of the diameter) and the velocity there, and whether it meets the limits below.

## Design a run

1. Open {{ui:Design a gravity sewer or storm drain}}.
2. Choose where the design flow comes from. Sanitary: the people and area on the structures, with the peaking factor and the infiltration from the Sewer window. Storm: the rational method on the catchments.
3. Set the limits: Manning n, the smallest and largest velocity at the peak, the deepest flow, the smallest cover, the smallest drop through a manhole, the smallest pipe, and how pipes meet at a manhole (crowns, 0.8 of the depth, or by dropping the invert). They are starting values; use your agency's.
4. Press {{ui:Check}}. Every pipe gets the smallest standard size that carries the peak within the depth and velocity limits, a slope between the self-cleansing minimum and the largest velocity (the ground slope when it fits in that band), and inverts from the top of the run down: the first invert at the smallest cover, then crowns matched through each manhole with at least the smallest drop. A pipe never gets smaller going down. Problems are named in the last column: cover, depth, velocity, no fall.
5. {{ui:Put into the network}} writes the diameters and inverts into the project. Undo takes them back.

## Run a storm, dry weather or wet weather

Open {{ui:Storm, wet weather and dynamic flow}}.

- {{ui:What flows}}: a storm, dry weather (people and infiltration, at the average or the peaking factor), or both.
- A design storm: from the project's rainfall curve (alternating blocks or a Chicago storm) or one steady intensity, and how long it lasts. Each catchment's runoff is CivilCraft's time-area hydrograph.
- Rain-derived inflow and infiltration: one sewershed a line, `node, area, R, T, K` and up to three triangles. R is the share of the rain that gets into the sewer, T the hours to the peak, K the recession as a multiple of T. A steady rain gives A times R times the intensity.
- Pumped pipes: a pipe named here becomes a pump from its upper manhole (the wet well, with the well area you give) to its lower one. `p2, fixed, 1.5, 3, 0.5` is a pump of 1.5 flow units that starts at 3 deep and stops at 0.5. Pump curves can be a step by depth or well volume, a line by depth, or by head.
- {{ui:Flow routing}}: dynamic wave (pipes can run full, back water up, reverse; manholes flood), kinematic wave (no surcharge, no backwater: whatever a pipe cannot carry is lost at its upper manhole), or steady flow.

Press {{ui:Run}}. The result is the mass balance, a table of the manholes that flooded (hours, volume) and the conduits that ran full, and every pipe's peak flow, time of peak, peak velocity and share of its full flow. Four CSV files: nodes, links, and flows or depths over time. Each says an engineer checks it.

## Hydraulic grade line

After a run, choose a start and an end manhole in {{ui:Hydraulic grade line along a path}} and press {{ui:Draw the profile}}: the rim, the crown, the invert and the water level at each manhole's peak, and a table that says which manholes surcharged or flooded.

## A SWMM file

{{ui:SWMM file}} reads an EPA SWMM 5 .inp and runs it with the same engine, or writes the network as one. Supported: junctions, outfalls, storage, circular, rectangular, trapezoidal and triangular conduits, pumps, rain gages with time series, subcatchments with Horton infiltration, inflows, dry-weather flow and RDII. Orifices, weirs, outlets, dividers, pollutants, LIDs, groundwater and snow are listed as not supported.

## What it does not do

No water quality, no snow, groundwater or LIDs, no orifices, weirs or outlets, no irregular sections, no Green-Ampt or curve-number infiltration, no long continuous records, and no force-main friction other than Manning. A pump curve on the wet-well volume is only as good as the well area you give. In a SWMM file whose wet well is a plain junction, the well is taken as SWMM takes it: a prism whose full volume is the curve's last volume.
