---
title: Terrains from feature lines
summary: Build each part of the proposed surface as its own terrain, a set of feature lines and points triangulated together, with an exterior boundary, interior boundaries and an explorer to manage them.
section: tasks
order: 66
keywords: make a terrain from a pad, terrain from corridor, object is name filter, design object filter, terrains only, proposed surface made from, export terrain, dxf 3d faces, terrain, stand alone, own contours, contractor, landxml of one terrain, cut and fill between terrains, filter, tag, add by filter, update terrain, stroking, proposed surface, proposed terrain, design surface, breakline, feature line, triangulate, tin, exterior boundary, interior boundary, hole, explorer, pond, parking lot, merged terrain, complex terrain, empty terrain, add to terrain
---

A proposed surface is a collection of lines with elevations, triangulated. In CivilCraft each such collection is a **terrain**: a pond bottom, its side slopes, a parking lot, a pad, a ditch. You draw the feature lines, put them in a terrain, and the terrain is their triangulation. A site has as many terrains as you need, and the ones you tick are laid together into the one proposed surface that the contours, sections, volumes and the 3D view use.

Pads and corridors are still there. A terrain is for everything they cannot describe: grading that ties into a road on one side and a curb on another, a pond with an access ramp, a lot with islands.

## Make a terrain

1. Draw the feature lines: the edges, the toes and tops of slopes, the flow lines, each with its elevations (see [Feature lines](topic:feature-lines)).
2. Choose **Surface** › {{ui:More}} › {{ui:Terrains…}} (on a ribbon: the {{ui:Surfaces}} tab, {{ui:Terrains}} group). The explorer opens beside the plan and the plan stays usable.
3. Choose {{ui:New terrain}}. With a feature line selected, {{ui:New terrain from}} starts one with that line in it.
4. Add the lines (below). As soon as the terrain has three points that are not in one line it is triangulated, and its row shows its triangles, plan area and lowest and highest elevation.

## The explorer and its menu

Each terrain is a row: its name, then on a line of its own under the name its triangles, plan area and lowest and highest elevation. Open it to see its exterior boundary, its interior boundaries, its feature lines and its points. **Right-click** a terrain, or use the three dots at the end of its row, for its menu:

| Menu item | What it does |
|---|---|
| {{ui:Add the selected feature line}} | Puts the line selected on the plan into the terrain. |
| {{ui:Add lines by clicking them}} | Click one line after another on the plan; {{key:Esc}} ends. |
| {{ui:Draw new lines into it}} | Starts the Feature line tool. Every line you draw from now on goes straight into this terrain. Choose it again to stop. |
| {{ui:Add the selected points}} | Adds the survey points selected on the plan as spot elevations. |
| {{ui:Selected line as exterior boundary}} | The terrain ends exactly on that closed line, at the line's elevations. |
| {{ui:Selected line as interior boundary}} | No terrain inside that closed line. |
| {{ui:Move up}}, {{ui:Move down}} | Where two terrains overlap, the one lower in the list lies on top. |
| {{ui:Zoom to it}} | Shows the whole terrain on the plan. |
| {{ui:Terrain template…}} | Lays a terrain template on this terrain: the shape is the terrain's exterior boundary (kept by the terrain itself, so it follows if the boundary line changes), on the proposed surface. It is added in **Properties** under Terrain templates, where you change the template. Choosing it again shows the one already there. With no exterior boundary the panel says so. |
| {{ui:Add by filter…}} | Opens the Terrain filters panel for this terrain: tick saved filters and add every line that matches (see below). |
| {{ui:Update from its filters}} | Adds the lines drawn since that match the filters that fed this terrain, and none twice. One undo step. Off until a filter has fed the terrain. |
| {{ui:Filters…}} | The Terrain filters panel: list, new, edit, delete, export and import. |
| {{ui:Export LandXML (this terrain only)}} | A LandXML file with this terrain alone: one surface, its lines as breaklines and its boundary. No ground, no points, no other terrain. |
| {{ui:Cut and fill to}} (one item for each other terrain) | The cut and fill going from this terrain to that one over the plan area both cover, worked out on a fine grid (fill where the other is higher). The answer is a sentence in the panel. |
| {{ui:Rename}} | Type a new name in the row's box. {{key:Enter}} or clicking elsewhere keeps it, {{key:Esc}} leaves the name as it was. One step for {{key:Mod+Z}}. |
| {{ui:Empty it}} | Takes every line, point and boundary out of the terrain. The lines stay in the drawing. |
| {{ui:Delete the terrain}} | Removes the terrain. Its lines stay in the drawing. |

Right-click a line inside a terrain (or use its three dots) to select it on the plan, remove it from the terrain, or make it the exterior or an interior boundary. A click on its name selects it on the plan.

While the explorer is open, the terrain you last pointed at is drawn on the plan: its triangles, its edge (dashed while it has no exterior boundary) and its interior boundaries.

The command {{ui:Add to terrain}} (typed FLTERRAIN; the Feature lines group on the Site tab) takes one or several feature lines and puts them into a terrain, or into a new terrain, in one step. A line's own **Properties** says which terrains it is in.

## Moving and docking the panel

Drag the **Terrains** header to move the panel; it stays on screen and remembers where you left it. The three buttons in the header dock it to the left edge of the plan, float it, or dock it to the right edge. A docked panel is a side panel: the plan gives up that room, and gets it back when you float or close the panel. With the header focused, the arrow keys move a floating panel and {{key:Alt}}+arrow left, right or down docks and floats it. The panel never blocks the plan: keys and clicks on the plan work beside it.

## Boundaries

- **Without an exterior boundary** a terrain ends at the outline round its lines and points, which can cut across corners you did not mean to fill. Give it one.
- **The exterior boundary** is a closed feature line. The terrain's edge is that line, at its elevations, so draw it where the terrain should meet what is beside it and give it the elevations it should have there.
- **An interior boundary** is a closed feature line inside the terrain. There are no triangles inside it, and in the proposed surface the ground that was there shows through.
- A line that runs past the exterior boundary is cut at the boundary exactly; the part outside is not used.

## The proposed surface

The box at the start of a terrain's row puts it into the proposed surface or takes it out. A terrain that is out keeps its own surface and figures.

Inside its exterior boundary a terrain replaces what was there. At the boundary the surface steps from the boundary's elevations to the ground beside it, so draw the boundary where the design meets the ground (a daylight line: see **Slope to a surface** in [Feature lines](topic:feature-lines)).

Where terrains overlap, the one lower in the list wins. A terrain lies on top of the pads and corridors it overlaps.

## A terrain on its own

A terrain does not need any existing ground, and the merged proposed surface does not have to be what you hand a contractor. Open a terrain in the explorer and use **Shown on its own**:

- **Contours on the plan** draws this terrain's own contours at the interval and smoothing the plan uses. The plan's DWG and DXF carry them too.
- **In the 3D view** draws this terrain's own surface and contours in the 3D view (with the 3D bar's {{ui:Terrains}} switch). With no existing ground the terrain is the whole picture.
- **Export LandXML (this terrain only)** in its menu saves the terrain alone.
- The row shows its triangles, plan area and lowest and highest elevation.

None of this changes the merged proposed surface. Where there is an existing ground the proposed surface is still the ground with the terrains laid into it.

:::note
Sections, the corridor and pad volumes, and the cut and fill map still use the proposed surface, which is built on the existing ground. A terrain on its own has its own contours, 3D, export and its cut and fill to another terrain.
:::

## Tags and filters

Give a feature line a **Tag** in its Properties (free text, for example *Pond 1*). Then pick lines by rule instead of one by one: **Add by filter…** in a terrain's menu opens **Terrain filters**.

1. {{ui:New filter}}. Fill in what you want: the tag, part of the line's name, a range of elevations, and a place (inside a box you click out on the plan, or inside a closed feature line). A line matches when every condition you fill in holds. Tag and name match any part of the text in any case unless you tick **Exactly**. Elevation and place use the whole line: every vertex must be inside. Feature lines have no layers, so there is no layer condition.
2. Choose the terrain, tick the filters, and press {{ui:Add filter to terrain}}. Each filter shows how many lines match and how many are not yet in the terrain. A line already in the terrain is never added twice.
3. The terrain remembers which filters fed it. Later, **Update from its filters** in its menu, or {{ui:Update terrain}} in the Terrain filters panel, adds the lines you have drawn since that match. One undo step for each add or update.

Filters are saved in the project, so they come back when you open the file. **Export filters** writes a small JSON file you can **Import** into another project; **Save to my library** and **Add from my library** do the same through this browser, without a file. A filter that was only "inside a closed line" does not carry over, because that line belongs to its own project. Deleting a filter takes it off the terrains it fed.

## A terrain from a pad, a corridor or a feature group

The proposed surface is made of terrains, and a pad or a corridor is an object that makes one. Select a pad, a corridor, a closed design line (Properties, at the bottom) or open a feature group in its panel, and press **Make a terrain**. CivilCraft makes a terrain with the object's name, fed by a filter called "Object is <name>". The terrain holds the object's own surface: its top, its slopes and its daylight line, worked out against the existing ground as the proposed surface does it. It follows every change you make to the object, so there is nothing to update. Making it is one undo step. Press **Open terrain** to see it in the explorer, and **Export LandXML** to hand it to a contractor.

To put an object into a terrain you already have, select it and choose **Add selected object** in the terrain's menu, or make a filter (**Design object kind** and **Design object name**, whole text or part of it) and press **Add filter to terrain**. **Update terrain** picks up objects made since.

**Pick objects in a filter.** In **Terrain filters**, press **New filter**. Right under the name is the **Objects** box: every pad, feature group, corridor and closed design line in the drawing, each with its kind and name. Type in the small search box to narrow the list, tick the ones you want (or press **Select all** or **Select none**; they work on the objects the search shows), give the filter a name and save it. Then choose the terrain and press **Add filter to terrain**: the terrain holds every line of each ticked object, as its own surface. If you used a clip boundary on an object (Merge and clip), it is held: the cut-out stays cut out of the terrain, and it follows if you move the clip shape. For single lines use the other filter fields instead. The filter keeps your ticks by object, so renaming an object changes nothing, and an object you delete simply stops matching. A filter that has only ticked objects stays in this project: it is not carried into another project by Export or the library, because the objects are not there. The list says "No pads, feature groups or corridors yet." until you draw one.

### Proposed surface made from

At the top of the explorer: **Design objects (as before)** is how every older project works: the pads, corridors and design lines are in the proposed surface and the terrains that are on are laid in too. A terrain made of design objects only is then not laid in a second time, because its objects already are. **Terrains only** makes the proposed surface from the terrains that are on and nothing else. A design object that is in no terrain is not in the proposed surface, and the explorer lists those objects by name. They still work out their own sections, slope lines and quantities. Changing the setting is one undo step; a terrain switched off leaves the ground showing where it was.

### Giving a terrain to a contractor

Right-click a terrain (or its three dots) and choose **Export LandXML**: one surface with its points and faces, its breaklines and its boundary, which other civil design programs read, and which CivilCraft reads back. **Export as DXF 3D faces** writes one 3D face for every triangle, with the breaklines as 3D polylines. An object's terrain exports its graded surface: for a pad, the top and the slopes out to the daylight line; for a corridor, the road and its side slopes.

## What a terrain is used for

Every terrain has a **Use** in the Terrains list. It says which surface the terrain belongs to.

| Use | What it does | Contours, sections and volumes |
|---|---|---|
| **Graded into the design** (the default, and what every older file does) | The terrain is laid into the proposed surface inside its outer edge. | The proposed surface shows it. Cut and fill compare it with the existing ground. |
| **Added to existing ground** | The terrain is merged into the existing ground inside its outer edge: areas already built (as-built modeling), earlier phases, assumed construction that was not surveyed. | The existing ground reads the terrain inside its edge, so its contours and its section line follow it, and earthwork volumes compare the design with that ground. The terrain is not part of the proposed surface. Only its own lines and points are added; the design objects of a terrain made from objects are graded against this ground, not added to it. |
| **Independent** | The terrain is in neither surface. | Nothing else changes. It keeps its own surface, contours and 3D view, can be exported (LandXML, DXF 3D faces) and sectioned, and can still carry a terrain template. |

The Use is saved with the project, changing it is one undo step, and the list shows a tag next to a terrain that is not graded into the design. Triangles on the plan: switch on **Triangles** (Surfaces tab, or the Show list) to see the triangle edges of the surface that is shown and of the terrains it does not hold.

## Which feature lines

Any feature line can be in a terrain, and in more than one. The terrain uses the line whatever its **Use** says. A line that was a breakline of the existing ground is changed to **Only drawn** when you add it, so it is not in both surfaces; the message says so.

Curves go in as short straight pieces within 0.01 of the true curve. When you trim, extend, break or join a line, the terrain follows at once, and a piece cut off stays in the same terrains.

## Ground fetched for an address

In the United States, the add-on **Ground surface (USGS)** draws the ground round an address as the existing ground surface, without a file. See [Address to site](topic:address-to-site).

## What is not built

- A mesh surface file other than LandXML and DXF 3D faces, and cut and fill between a terrain and the existing ground. Sections and the cut and fill map still use the proposed surface.
- A layer condition in a filter: feature lines have no layers.
- Points in a terrain by description key or point group. Points are added by selecting them.
