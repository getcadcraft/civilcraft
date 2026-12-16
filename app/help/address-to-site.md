---
title: Address to site
summary: Turn an address into what a site needs to know: the parcel, buildings round it, water and green areas, zoning, soil and flood zone, from open data you ask for by button or bring as files, and hand them to BimCraft as suggestions.
section: tasks
order: 60
keywords: address, geocode, site, parcel, buildings, roads, streets, paths, width, water, lake, river, stream, park, garden, grass, woods, forest, meadow, green areas, zoning, soil, flood, open data, openstreetmap, fema, ssurgo, usgs, context, ccsite, bimcraft
---

## What it does

Surface › More › Address to site (on a ribbon: the {{ui:Site}} tab, under the arrow of the {{ui:Site design}} group) answers, for a point: which parcel it is in, the buildings round it, the streets and paths, the water and green areas, the zoning, the soil and the flood zone. The data are open: files you add (GeoJSON, shapefile, KML, GeoPackage) and, when you switch the add-ons on, buttons that ask one open service each.

## How to use it

1. Type an address and press the address-search button (the add-on "Address search"), or type the latitude and longitude.
2. Add layers: files with "Add data files…", or the other source buttons (flood zone, buildings, soil, ground height, county parcels). A service is asked only when you press its button; nothing is fetched at start.
3. Press the run button for the answer in words, with a CSV.
4. "Save the site as a file" or "Send to BimCraft as suggestions" gives the outlines to BimCraft or ModelCraft; they list them and add only what you tick.

## Roads and paths

Switch on the add-on "Roads, water and green areas (OpenStreetMap)" and press its roads button: the streets, roads and paths inside the box come onto the drawing at once, as one layer of center lines for each kind (main roads, local streets, paths) and one layer of flat road surfaces, so any of them can be hidden in the layers list. The center lines take the ground's height when the project has a ground surface; the street names show on the plan and when you point at a street, and a picked center line lists in Properties its name, kind (HIGHWAY), lanes, width, the one-way flag and where the width came from.

| Width | How it is found |
|---|---|
| Tagged | The map says the width: WIDTH_FROM is `tag`, ESTIMATED is `no`. |
| From lanes | No width, but lanes: lanes times a usual lane width for the kind (for example 3.5 m on a primary road). ESTIMATED is `yes`. |
| From the kind | Neither: a usual width for the kind (for example 6 m for a residential street, 2 m for a footway). ESTIMATED is `yes`. |

Estimated widths are a guess to design on, not a survey: check the ones that matter. Bridges and tunnels come in flat, like any other road. Pressing the roads button again replaces the road layers. Kerbs, sidewalks, parking and road markings are not brought in from the map. To make an alignment, select a center line and run Alignment from a line. Roads go into the saved site file too (a file that holds roads is a newer file version: an older build says it cannot read it); ModelCraft draws them as one flat Roads component you can hide, and BimCraft draws them round the building as context. The road surfaces are filled with a tint under the lines.

## Water and green areas

The same add-on has a second button, for water and green areas. It is in the lab.

1. Switch on "Roads, water and green areas (OpenStreetMap)" in Settings › Add-ons.
2. Open Address to site and give the point: an address, or the latitude and longitude. Set "Look this far around" (in meters).
3. Press "Ask: OpenStreetMap water and green areas (Overpass)". The map service is public and can take about a minute to answer.
4. The line under the buttons says how many water and green areas came in, and how many water courses got an estimated width.

One press brings the lakes, ponds, rivers, parks, gardens, grass, woods, forests, meadows and recreation grounds in the box as filled areas on two layers, "Water" and "Green areas", which sit under the roads and can each be hidden. They are cut at the edge of the box, their outlines take the ground's height when the project has a ground surface, and pointing at one says its name when the map has one. Islands in a lake and clearings in a wood stay open. Pressing again replaces the two layers, and one Undo takes a press back.

A river, stream, canal, drain or ditch that the map draws as a single line comes in as a strip of its width: the width the map gives, or else a usual one for its kind (river 10 m, canal 8 m, stream 2 m, ditch and drain 1 m), marked ESTIMATED in Properties. Water in culverts and tunnels is left out. An area so large that none of its edge comes near the box is not returned by the map service, so check an address in the middle of a big forest or lake. The map service also limits how much it sends for one press, so choose a smaller distance in a very busy place.

The areas go into the saved site file too. A file that holds them is a newer file version again (an older build says it cannot read it). ModelCraft draws them as flat components called Water and Green areas, which you can hide; BimCraft says how many there are and does not draw them.

## The kept site on the plan

Keep the site in the file stores the buildings and parcels with the project. Pressing it also draws them on the plan, on two layers of their own, "Kept site: buildings" and "Kept site: parcels" (each building carries its height and where the height came from; a height from levels is an assumption). A file you open later shows them from the layers it saved; if a file holds a kept site but nothing is drawn, open Address to site and press Draw on the plan. Keeping again replaces the drawn layers, and Forget the kept site removes them with the stored records. Streets and paths have their own layers (see above). Before a coordinate system is set the address point is the origin; with one set, the outlines sit where the system puts them.

## What to know

- The address search goes through getcadcraft.com, which asks OpenStreetMap's Nominatim for you (one request a second at most, answers kept 90 days so the same address is never asked twice; only a hash of the address is stored, never who asked). The other buttons go straight from your browser to their service.
- Each source has its own license (OpenStreetMap is ODbL: keep the credit line).
- The layers are as good as the open data in your place. Check what matters against a survey.
