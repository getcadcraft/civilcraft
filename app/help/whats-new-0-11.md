---
title: What's new in 0.11 (earlier)
summary: Spirals between curves of different radii, circular vertical curves by radius, a table of an alignment's elements, a PVI table, station tables for corridors, junctions and pads that meet roads, pipe run profiles, drainage rule sets, utility networks, BCF issues, and more for swept paths and WaterWorks.
section: start
order: 6
keywords: whats new 0.11, earlier release, whats new, what's new, 0.11, release notes, changelog, changes, version, new features, clothoid, spiral, compound curve, reverse curve, vertical curve, radius, circcurve, landxml, alignment table, elements, stations, gisement, gons, french csv, pvi table, pick, slope, lock, corridor, named values, station table, widths, depths, cross slopes, pad corners, feature lines, breaklines, slope to a surface, junction, intersection, pipe run profile, hgl, drainage rule sets, rainfall, pipe materials, roughness, utility networks, openstreetmap, bcf, issues, profile, sections, measure, volumes, swept path, clearance, vehicle files, waterworks, scenarios, leakage, calibration, pump scheduling, land records, field walk, parcels, wastewater, french, dock, interface style, icons, theme
---

This is what changed in CivilCraft in CadCraft Studio 0.11, compared with 0.10. The big parts are alignments and profiles, corridors and grading that meet each other, pipe runs and drainage rules, utility networks and BCF issues.

## New

### Alignments and profiles

- **A spiral between two curves of different radii.** Compound and reverse curves can be joined by a clothoid. See [Lay out a horizontal alignment](topic:alignment).
- **Circular vertical curves by radius R.** LandXML CircCurve is read and written. See [Design a vertical profile](topic:profile).
- **A table of an alignment's elements:** stations, length, R, A and the bearing in gons (gisement), and a French CSV.
- **A PVI table** with pick, slope and lock, and zoom, snap and measuring in the profile and in sections. See [Sample lines and cross sections](topic:sections).

### Corridors and grading

- **Station tables in a corridor.** A named-values table by station (start, stop, start value, stop value) sets widths, depths and cross slopes. See [Sweep a road corridor](topic:corridor).
- **Roads, pads and paths that meet.** Roads that meet become a junction, a road arrives at a pad's level, and a path stops at a road's edge.
- **More grading tools:** pad corner elevations, feature line vertex picks, more snaps, design breaklines, slope to a surface and a longitudinal feature. See [Grade a building pad](topic:grading).
- **Volumes to component bottoms** in the corridor's quantities.

### Pipes and drainage

- **The profile of a pipe run:** ground, crown, invert, manholes and slopes, with the hydraulic grade line if you want it. See [Lay out a gravity pipe network](topic:pipe-network).
- **Named drainage rule sets:** rainfall coefficients by duration and return period, pipe materials with their roughness, and limits. See [Work out storm flows, pipe sizes and the hydraulic grade line](topic:storm-drainage).
- **Utility networks** for drainage, gas, power, water, hydrants and telecom on an OpenStreetMap base, georeferenced, with trenches, DWG and IFC. See [Utility networks and OpenStreetMap](topic:utility-networks).

### Issues

- **BCF issues in CivilCraft**, next to LandXML. See [Issues and BCF](topic:issues).

### Add-ons

These are add-ons: they are off until you add them from the Library.

- **Swept path:** clearance checks with warnings in Problems and a report, and exchange with other CAD (DXF and DWG layers, LandXML alignments in, vehicle files out). See [Vehicle swept paths](topic:swept-paths).
- **WaterWorks:** demand from parcels and customers, scenarios compared side by side, pressure-dependent demand and leakage, calibration against field readings, pipe sizing, pump scheduling and energy, emergency response, and boosters and control valves. See [WaterWorks: demands, fire flow, outages and water age](topic:waterworks).
- **Land records and field walk:** a record for each parcel, a plot sketched by walking it with a phone, the drawing compared with the record, and parcel proposals.
- **Wastewater treatment models** (ASM1, ASM2d, ASM3, anaerobic digestion, membrane units and chemical dosing), checked against the published BSM1 benchmark.

### Languages

- **French civil and road terms** from a road designer, 1,583 strings.

## Fixed

- The Swept path button was hidden inside the folded "Sample lines" block, and its outline drew stair-stepped on a long alignment.
- The Add-ons tab sat below the visible part of {{ui:Settings}} at 1600 x 900.
- A pickets fence wrote no pickets into IFC.
- The Properties palette was empty in seven interface styles.
- For assistants: `civil_calcs_set` and `civil_calcs_delete` answered `{result: false}` on success, and `landscape_grade` accepted a platform on a site with no ground surface.
- Studio Live: CivilCraft windows in one session end on the same model again.

## In every app

- **One dock manager.** A ribbon set becomes a palette and back, and any tool group docks to an edge of the drawing, tabs, floats or takes its own window. See [Dock a group of tools beside the drawing, and bring your windows back](common:dock-tool-groups).
- **Arrange by dragging** and save it as your own layout, and each app keeps its own layout. See [Arrange your own layout and save your setups](common:layout-own).
- **Interface style** is the one name in {{ui:Settings}} for the choice of arrangement. See [Pick an interface style](common:interface-styles).
- **The command line** can sit in the status strip, float, take its own window or hide.
- **One set of icons** in every layout, and **sun and moon** buttons for the light and dark theme. See [One set of icons in every layout](common:icons-one-set) and [Light and dark: the sun and the moon](common:theme-light-dark).
- A menu or pop-up no longer falls off an edge of its panel or the window.

## Said plainly

- The swept path vehicle figures have not been checked against their source yet.
- The wastewater models are a checking aid: no engineer has reviewed their constants, and their help is in English only.
- Opening and undo on big surveys were timed on a busy server only, so no number is claimed here.
- The new tools were checked by automated tests in a browser, not yet by a person on a real project.
- Languages beyond English are machine drafts, and some words new in 0.11 are still English only.

For the version before this one, see [What's new in 0.10](topic:whats-new-0-10).
