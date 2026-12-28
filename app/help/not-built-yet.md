---
title: Not built yet
summary: What this build of CivilCraft does not do yet, and what to do instead today.
section: trouble
order: 20
keywords: missing, limitations, roadmap, not available, spirals, widening, dwg, dxf, inlets, detention, cross sections, coming later, limits
---

CivilCraft is early. This page lists what the current build does not do, so you do not look for it. Nothing here is promised for a date.

## Points

| Not built yet | Instead, today |
|---|---|
| Adding a second point file to the first | Join the files in a text editor or spreadsheet first |
| Exporting a point text file | Export LandXML (points go out as CgPoints), use GIS {{ui:Export}} (points with P, N, E, Z and D fields), or {{ui:Copy}} the points into a spreadsheet |
| Point label styles, symbols per description key, curves (arcs) from line codes, a description key file to share between projects | Labels show the number, elevation and description, or less ([CivilCraft settings](topic:settings)); keys are kept in the project file |
| Unit conversion | Convert the file before importing; **Units** only relabels |

## Surfaces

| Not built yet | Instead, today |
|---|---|
| More than one surface built from points | One project per surface |
| Hide (inner) boundaries | Use **Longest outside edge** or an outer boundary |
| Selecting or editing one drawn breakline | {{key:Mod+Z}}, or {{ui:Remove drawn breaklines}} and redraw |
| Editing a surface read from LandXML (breaklines, boundary) | {{ui:Rebuild the surface from the points}} |
| Editing a surface made from an elevation grid | Import the grid again with other choices |
| Converting a surface read from LandXML when the coordinate system changes | {{ui:Rebuild the surface from the points}} first |
| Labeled spot elevations and slope values | Read them in the status bar, or color the surface by slope with **Slope analysis** in the Landscape workspace ([Grading for landscape](topic:landscape-grading#grading-checks)) |

## Alignments and profiles

| Not built yet | Instead, today |
|---|---|
| Spirals other than clothoid; a spiral between two curves (compound transitions) | Clothoid spirals at the ends of a curve are available; the others are named and skipped on LandXML import |
| Inserting a PI between two others | Redraw the alignment, or retype PI coordinates |
| An alignment that follows the line it was made from; an alignment made from a parcel or a pipe run | Make it once from a feature line or a DWG/DXF layer line ([From a line you already have](topic:alignment#from-a-line-you-already-have)), or draw it by PIs |
| Typing K for a vertical curve | Type L (K is shown) |
| Circular and unsymmetrical vertical curves | Symmetric parabolic curves only |
| More than one design profile per alignment | One alignment per variant |
| Zooming the profile view, profile bands under the profile | The profile view fits the whole alignment; plot it on [plan and profile sheets](topic:plan-profile-sheets) |
| Sections in DWG or LandXML | Section sheets as PDF; {{ui:CSV}} of the areas and volumes |
| Sample lines at an angle, or of different widths along the road | One width each side for the whole alignment |

## Corridors

| Not built yet | Instead, today |
|---|---|
| Medians, barriers and a superelevation that rotates templates | Draw them as templates ([Corridor templates](topic:corridor-templates)); templates by station do not take superelevation yet |
| A gradual change between two regions' templates (transitions, tapers) | Change the template at a station, or give a point a width target to a line drawn as the taper |
| Rotation about an edge, superelevation in LandXML | Superelevation rotates about the centerline on circular curves; widen a lane with a width target to a feature line |
| Targets for the side slopes (daylight to a line or a surface), corridor surfaces of their own | Targets move the edges of pavement and shoulders ([Corridors](topic:corridor)); the corridor is graded into the proposed surface |
| Curb returns, turning lanes and islands graded into a junction; a side road's end cut to the main road's edge on a skew; a path joined to a road in the plan, in its length and area | Roads that meet are joined square, with the main road's edge opened and the side road eased to it ([Where roads meet](topic:corridor#where-roads-meet-roads-pads-and-paths)); a path stops at the road's edge in the proposed surface and in 3D |
| Corridors exported as LandXML roadways; a second corridor on an alignment in the IFC export | The proposed surface is exported |
| Terrain templates that change the proposed surface | They give areas and volumes of each layer and are drawn in sections and in 3D ([Terrain templates](topic:corridor-templates#terrain-templates), [Cut a section through the model](topic:model-cut)) |
| Swept paths with speed, tire slip, steering time, steering trailers or body clearance; a library of standard design vehicles; a swept path drawn by dragging the vehicle | Low-speed swept paths along a feature line or an alignment, with your own vehicle sizes ([Vehicle swept paths](topic:swept-paths)) |

## Grading and volumes

| Not built yet | Instead, today |
|---|---|
| Benches, open feature lines graded into the design, grading to a feature line from elsewhere | Close the feature line ([Feature lines](topic:feature-lines)), or use it as a breakline of the existing ground |
| Inserting or removing a feature line vertex | Draw the line again, or make a stepped offset of it |
| Arcs in drawn breaklines (through survey points), spirals in feature lines | Draw a feature line with arcs and use it as a breakline of the existing ground |
| Grading to a distance, elevation or another surface | Daylight to existing ground only |
| Adding or removing a pad corner | Delete the pad and draw it again |
| In the Earthwork block: triangle prisms and a typed grid cell size | [Volume between two surfaces](topic:volume-between-surfaces) has both |
| Swell and shrink, topsoil, pavement depths | Apply factors to the reported numbers yourself |
| Free-haul and overhaul costs, haul across different alignments, borrow pits and waste sites placed on the plan | The mass-haul diagram with balance points, volumes moved and average haul distances |

## Erosion and sediment control

| Not built yet | Instead, today |
|---|---|
| Sizing of sediment basins and traps, soil-loss estimates, standard details or rules of an authority, a written prevention plan, IFC elements for the measures | [Erosion and sediment control](topic:erosion-control) draws the measures and counts them; size and check them by your authority's method |
| Selecting or dragging a measure on the plan, showing the measures in the 3D view, an assistant tool for them | Change them in the panel's list; draw a measure again to move it |

## Pipe networks

| Not built yet | Instead, today |
|---|---|
| More than one network per project | Separate projects for storm and sanitary |
| Water mains: water quality and age, rule-based controls, other valve types (flow control, throttle, sustaining), pumps given by power, demand that depends on pressure, a Darcy–Weisbach option, a pipe catalog with wall thicknesses and pressure classes. The rest of pressure networks is in the lab: [Water mains](topic:water-mains) | Check those in water distribution software; sanitary design flows are in [Sanitary design flows](topic:sanitary-design) |
| Sewer flows over time (hydrographs, dynamic routing, storage, pumps, overflows) | [Sanitary design flows](topic:sanitary-design) gives the steady peak flow a design sheet uses |
| Inlet spacing worked out for you, median and ditch inlets, detention routing, hydrographs, energy losses other than one junction coefficient | Check them in other software; flows, sizes, the grade lines and inlets with gutter spread are in [Storm drainage](topic:storm-drainage) |
| Catchments in the PDF plot, DWG, DXF or LandXML; catchments from the surface (watersheds) | Draw catchments by hand; they are saved in the project file |
| Pipe catalogs, non-round pipes, structures that are not upright boxes or cylinders (cones, steps, benching), a drainage category in the library | Structure types from parameters ([Pipe network](topic:pipe-network)); pipes with a diameter |
| Pipes in the profile view, curved pipes | Read inverts and cover in the right panel |

## Parcels

| Not built yet | Instead, today |
|---|---|
| Laying out lots by area or frontage, parcels from the lines around them | Draw each parcel by its corners, or enter its calls |
| Right-of-way widths that change along the way, rounded corners where two roads meet, cutting the parcels a right of way crosses, takings and easements | A right of way of one width each side is built ([A right of way along an alignment](topic:parcels#a-right-of-way-along-an-alignment)); draw the rest as parcels |
| One curve table or line table across several parcels, number tags on the courses; labels moved by hand | Add a course table for each parcel ([A parcel table on the plan](topic:parcels#a-parcel-table-on-the-plan)); every course is labeled along itself |
| Parcels in LandXML | Parcels are saved in the project file and go to the PDF, DWG and DXF |

## Traverses

| Not built yet | Instead, today |
|---|---|
| Least-squares adjustment, the transit rule, weighting angles against distances | The compass rule |
| Deflection angles, zenith angles and slope distances, elevations by trigonometric leveling | Reduce to horizontal distances and angles right, or bearings |
| Side shots and raw data files from data collectors in the traverse tool | [Open a JobXML survey file](topic:import-points#open-a-jobxml-survey-file) as points, use [Survey adjustment](topic:soils-roads-survey-mines-links) (RW5, GSI, JobXML, CSV), or import a point file |

## Staking

| Not built yet | Instead, today |
|---|---|
| Offset stakes (reference points set back from the stake), slope stakes at the catch point | Stake at the offsets you need, including past the shoulder |
| Sending stakes straight to a data collector's own format | The CSV opens in the office software of most data collectors |
| Staking pipes, pads and parcels | Use survey points near an alignment, or the parcel's courses |

## Files and output

| Not built yet | Instead, today |
|---|---|
| Text, hatches and dimensions from DWG or DXF; paper space; linked drawings (xrefs); binary DXF | Linework from model space opens ([Open a DWG or DXF as linework](topic:open-dwg-dxf)); open linked drawings on their own |
| Moving several points at once by dragging | Cut and paste them, or edit them one at a time |
| Portrait sheets, title blocks of your own, viewports you arrange, plan and profile sheets in DWG | One landscape plan sheet per PDF, or plan and profile sheets along an alignment (PDF) |
| Plotting elevation bands and profiles | Bands are screen only; take a screenshot if you need them |
| Changing layer names, colors or label styles | Change them in a CAD program after DXF export |
| Cloud saving and version history | Save `.civilcraft` files and keep them backed up; to work on one project together, use a live session in CadCraft Studio ([Design one site together, live](topic:work-live)) |
| CadCraft Studio for iPad and iPhone, and from Google Play | Use CivilCraft in the browser on the device; on Android, CadCraft Studio installs from its APK on getcadcraft.com/download |
| Opening several point or project files at once | One file per open (GIS files that belong together, such as a shapefile's parts, open together) |

## Landscape

| Not built yet | Instead, today |
|---|---|
| Manufacturers' heads and nozzles | Generic heads, or add your own heads from a file; makers' data comes in as they give permission |
| Maximum lateral lengths for drip lines, flows over time, pumps, looped pipe networks | Keep drip runs to the maker's published length; the check needs a branching network |
| The exact outline of a concave freeform object; its below-ground volume measured exactly | The convex hull is graded and the below-ground volume is an estimate (said in Properties) |
| Plants in BimCraft's and ModelCraft's own Place from library | Export landscape IFC and open it in BimCraft beside the building |
| Detailed plant models (leaves, branches, seasons) in the 3D view; freeform objects and irrigation in the 3D view | Plants show in 3D as simple forms sized from the plant list ([View the site in 3D](topic:site-3d)); ModelCraft's scatter makes planting pictures |
| Hardscape walls that retain a graded level behind them on the surface | Give a platform or pad vertical sides: they are retaining walls on the surface ([Grading](topic:grading)) |
| SVG transforms in your own symbols; textures and colors of your own GLB plant models; compressed GLB geometry | Flatten transforms in your drawing program first; models are drawn in the plant's color; export the GLB without compression ([Plant graphics](topic:plant-graphics)) |
| Your own plant list kept in your Library account (edited in the app) | Edit the project's own list in the Plant table and save it as a plants file |
| The landscape tools for assistants without the window (the file server and the command line) | They work with the CivilCraft window open ([Let an AI assistant work with your site](topic:assistants)) |

## Power lines

| Not built yet | Instead, today |
|---|---|
| A country's standard built in (load cases, clearances, factors) | Set your standard's values in {{ui:Load cases and limits…}} and save them, with your library, as a pack to reuse and share ([Packs](topic:sag-and-tension#packs-rules-and-a-library-for-a-country)) |
| The sideways distance from a conductor to a tree crown or a wall beside the line | The clearance straight up over plants and walls the line crosses ([Power-line checks](topic:power-line-checks#clearances)) |
| Conductor creep and the stretch of a new conductor | Allow for them through the temperatures in the stringing table |
| Thermal rating of buried cables (current rating from how they are laid) | Enter your supplier's current rating on the cable item |
| Short-circuit, protection and earthing studies | Use a dedicated electrical program; CivilCraft gives the network's lengths and cables |
| Lattice towers designed member by member, and stay anchors in the soil | Supports are checked by their nominal load; stays by their rated load |
| A `.DON` study file checked in the program that reads it | Check the file there; send us a sample so we can test against a real one |
| Power lines in the 3D view and in IFC | The plan, the line profile, the sheets and GIS layers |
| The power-line tools for assistants without the window | They work with the CivilCraft window open ([Let an AI assistant work with your site](topic:assistants)) |

## Building masses

| Not built yet | Instead, today |
|---|---|
| A library of zoning codes or any city's rules | Type the limits from your own ordinance ([Zoning limits](topic:zoning-limits)) |
| Sky light on the walls (facade daylight), wind | [Sun hours](topic:sun-hours) counts direct sun only |
| Shade from trees, plants or anything not drawn as a mass | Draw neighboring buildings as masses |
| Roof shapes on masses | Flat-topped masses |
| Openings, roofs and wall types when a mass is developed in BimCraft | BimCraft builds plain exterior walls on every level and a floor; add the rest there |

## GIS and coordinate systems

| Not built yet | Instead, today |
|---|---|
| File Geodatabase; KML styles, icons, ground overlays and network links | Convert to GeoPackage, shapefile or GeoJSON first; KML placemarks are read without their styles |
| Editing GIS features or their attributes | Edit them in a GIS program and import again. The Analyze panel makes new layers (buffer, overlay, join, selection) and adds area and length fields, but it does not edit a feature in place |
| Network and raster analysis, buffers with flat or square ends and one-sided buffers, adding or deleting rows and changing a field's type in the attribute table, manual class colors, a style legend in plots | Use Select to pick features and make a layer from them; flat ends are not offered. Coloring by attribute and the attribute table are built: see [Style a layer by an attribute](topic:gis-symbology) and [Work with a layer's attribute table](topic:gis-table) |
| Label styles (size, placement) and labels that avoid each other | Labels are one size and may overlap where features are dense |
| Vertical datums and geoid models | Elevations are used as the file gives them; check the vertical datum yourself |
| Grid shifts other than to NAD83 from NAD27 suggested by area (OSTN15, NTv2 for other datums work when you add the file), several grids at once, vertical grids | Add the grid file for your datum yourself; one grid a project |
| Map layers in the DXF or in 3D exports | Map layers go into the PDF plot, and beside the DWG as a picture |
| Map servers that need a sign-in, key or token | Use public services, or a georeferenced image file |
| Writing LAS or LAZ files from a surface, the ground model or the elevation-grid and LiDAR tools | Export surfaces as a GeoTIFF elevation grid. The [Point clouds](topic:point-clouds) add-on writes a cleaned cloud as LAS 1.4 or LAZ |
| LiDAR intensity, color and returns; elevation grids with several bands; grid or LiDAR files over 200 MB | LiDAR is filtered by class only, grids use their first band; cut large files into tiles first |

## Input

| Not built yet | Instead, today |
|---|---|
| Box selection by touch (it needs {{key:Shift}}) | Long-press each survey point to add it |
| Typed coordinates or distances while drawing | Draw roughly, then type exact PI coordinates in the alignment's PI table |
| Typing coordinates for pad corners and structures | Drag their grips; zoom in for precision and watch E and N in the status bar |
| Snapping to objects (other than survey points for breaklines) | Zoom in and watch the status bar |

## 3D view

| Not built yet | Instead, today |
|---|---|
| Drawing or editing in the 3D view | Draw and edit in the plan; the 3D view follows every edit |
| Selecting corridor feature lines or GIS features by clicking in 3D | Click them in the plan |
| Exporting the exaggerated view or in feet | Exports are true scale in meters; see [Export the site in 3D](topic:export-3d) |
| Labels in GLB or OBJ exports, label sizes and styles in 3D | Labels show in the 3D view only, one size; see [View the site in 3D](topic:site-3d) |
| Textures from photos, recording a drive as video, shadows from beyond the site, sun hours shown in the 3D view | Map layers draped on the surfaces; drive and the sun's position at one time; [sun hours](topic:sun-hours) for a day or a season on the plan |

## Address to site

| Not built yet | Instead, today |
|---|---|
| Kerbs, sidewalks, parking and road markings from the map | Roads come in as center lines and flat surfaces with a width; draw the rest in the plan |
| Water and green areas filled in the 3D view, on PDF sheets and in DXF | They are filled on the plan; 3D and exports show their outlines |
