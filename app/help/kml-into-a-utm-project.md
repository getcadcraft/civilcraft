---
title: Bring a KML from a map program into a UTM project
summary: Step by step for a new project: import a KML or KMZ saved from a map program, accept the proposed UTM zone, find the points and lines in the drawing, read their latitude and longitude, measure in meters and export KML again.
section: tasks
order: 139
keywords: kml, kmz, earth, map program, utm, zone, wgs 84, latitude, longitude, points, polylines, lines, placemarks, import, measure, meters, outside plant, osp, telecom, route, coordinate system, source of truth, export
---

This is the whole way from a KML saved in a map program to points and lines you can measure in meters, with latitude and longitude kept. You do not need to know anything about coordinate systems first: CivilCraft proposes one.

## 1. Start a new project

Open CivilCraft. A new project is empty and in **US feet** with no coordinate system. Leave it that way: the import changes both for you in the next step. (You can see the units under **Site** in the left panel.)

## 2. Import the file

1. Click {{ui:Import}} in the **GIS** group (in the PRO layouts it is on the **Geometry** tab, **Import GIS data…**). You can also drop the `.kml` or `.kmz` file on the plan.
2. Choose your KML or KMZ file.
3. The **Import GIS data** dialog lists a layer for every folder in the file, split into points, lines and polygons.

## 3. Accept the proposed zone

Under **Coordinate system** the dialog says, for example, **Use WGS 84 / UTM zone 51N, the UTM zone this data falls in, as the project's coordinate system**. UTM zones are strips of the earth 6 degrees wide; the zone is worked out from the middle of your data. WGS 84 is the system a KML is always in, so nothing shifts.

- Because the project is empty and in feet, the dialog also says that it **changes to meters** together with the system, in the same undo step. UTM is always in meters.
- A file that crosses a zone line says so ("it spans UTM zones 51 and 52") and proposes the zone at its middle. Distances stay good across a zone line, but if the work is mostly in the other zone, choose **Pick another system for the project**.
- Choose **Pick another system** at any time to use a different system.

Leave **Put the points and lines in the drawing as well** ticked, then click {{ui:Import}}. The whole import is one step: {{key:Mod+Z}} takes everything back, including the units and the system.

## 4. Where the points and lines are

- Every point placemark is a **survey point**, listed under **Points** in the left panel. The placemark's name is the point's description.
- Every line, path and polygon outline is a **drawn polyline** with the placemark's name (a ring that closes is a closed polyline; a hole inside a polygon is a closed polyline named "(hole 1)"). Select them with {{ui:Select}}, move or copy them with the **Drawing** tab tools, and measure them.
- The GIS layers stay too, under **GIS layers** in the left panel, with every folder and every attribute (description and extended data) of the file.

## 5. Read latitude and longitude

With a coordinate system set:

- Move the pointer over the plan: the status bar at the bottom shows its **latitude and longitude**. A setting in Settings chooses degrees-minutes-seconds or decimal degrees.
- Select a survey point: **Properties** shows **Latitude** and **Longitude** in decimal degrees, as a map program shows them.

The latitude and longitude of the file stay true: they are computed from the project's coordinates, and exporting returns the same numbers (see step 7).

## 6. Measure

Click {{ui:Measure}} and click two points. The distance is in **meters**, along the UTM grid. Over a kilometer it agrees with the true distance on the earth to a few parts in ten thousand (UTM stretches distances by up to 0.04 percent from the middle of its zone); for exact survey distances choose **Ground** in the Coordinate system dialog: see [Ground and local coordinates](topic:ground-and-local-coordinates). A drawn polyline's length is in Properties.

## 7. Export KML again

1. Click {{ui:Export}} in the **GIS** group (PRO layouts: **Geometry** tab, **Export GIS data…**).
2. Tick **Survey points**, **Drawn lines and polylines** and **Drawn closed shapes (as polygons)**, and the format **KML** (or KMZ).
3. Click the export button. The file holds latitude and longitude to 9 decimals, the same positions you imported.

## If the dialog says the project is in feet

Pick a system in **GIS > Coordinates** that is in meters, such as **WGS 84 / UTM zone 51N**, in a project that is still empty: the dialog shows **Change the project to meters and use this system**. In one click both are set. For a project that already holds drawing data the dialog does not change the units for you (changing units only relabels numbers, it never converts them), and says where to change them: left panel, **Site**, **Units**. See [Coordinate systems](topic:coordinate-systems).
