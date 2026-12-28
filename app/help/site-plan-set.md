---
title: Site plan set
summary: One PDF of numbered sheets with one title block: a cover with the index, then site, grading, utility, erosion control, planting and exterior lighting plans, drawn from the model.
section: tasks
order: 121
keywords: site plan set, sheet set, C-100, cover sheet, index, title block, revision, match line, tiles, grading plan, utility plan, erosion control plan, planting plan, lighting plan, drawing set, construction documents
---

The site plan set makes the whole set of civil sheets in one go. Each sheet is drawn from the model: nothing on it is drawn by hand.

## Make a set

1. Click **PDF** in the **Export** group (or press {{key:Mod+P}}), then **Site plan set…**. It is also in the command palette.
2. Fill in the **Title block** once: project, client, site address, date, drawn by and checked by. An empty date prints today; an empty project prints the project's name. **Add a revision row** for each issue (number, date, note); the latest six rows print.
3. Tick the **Sheets**. A sheet with nothing to show is greyed with the reason, is left out of the PDF and is listed on the index as "not in this set".
4. Set the **Number prefix** and **Start number** (C- and 100 to start), the **Paper** (ARCH D for feet, A1 for meters) and the **Scale**.
5. Look at the **Preview**, then click **Plot PDF**. **PDF and DWGs (zip)** adds a DWG of each plan sheet's linework.

Everything you set is kept in the project file and comes back when you open it. Each change can be undone.

To try it, click **Open the sample site** in the window.

## The sheets

- **Cover and index**: the project name, a key plan of the site, the index of sheets, your general notes and the sentence "Designer is responsible for confirming values".
- **Site plan**: lot lines with bearings and lengths, setback lines from the lot's zoning, buildings and pads with names, roads, parking with stall counts, and paving.
- **Grading plan**: existing contours thin and dashed, proposed contours solid where the ground changes, heavier index contours labelled with their height, spot elevations at pad corners and pad finished heights.
- **Utility plan**: the storm or sanitary pipe network, water mains and utility lines, each with its own line style and letter, pipe size and slope, and a table of structures. A project holds one gravity pipe network (storm or sanitary); a second gravity system can be drawn as utility lines.
- **Erosion and sediment control plan**: the measures of [Erosion and sediment control](topic:erosion-control) with their legend and schedule, the disturbed area, and a table of detention ponds (ponds have no place on the plan).
- **Planting plan**: plants, beds and hedges with the plant schedule, over the paving.
- **Exterior lighting plan**: luminaires, light levels at grid points, lines of equal light level, the fixture schedule and the smallest, largest and average level. It needs the **Lighting design** add-on: add it, choose a site area of this project in it (it is then outdoors) and click **Calculate**. The sheet reads that layout; change the layout in the add-on and plot again.

## Large sites: tiles and match lines

If the site does not fit the sheet at the scale you choose, pick what happens: **Use a smaller scale that fits**, or **Tiles with match lines**. With tiles each plan sheet becomes several (C-101.1, C-101.2 …). Every cut side carries a match line that names the neighbouring sheet, and a small key map shades the tile. Each label is drawn on one tile only.

## Limits

- Sheets are landscape, on the papers Plot to PDF offers.
- Text uses the PDF's built-in Helvetica. Characters outside the Western European set (Windows-1252) print as "?", and the message after plotting counts them.
- The set has no stamp or signature (a space is left for one), no detail sheets and no profile sheets: for profiles use [plan and profile sheets](topic:plan-profile-sheets).
- Values on the sheets come from the model. The designer is responsible for confirming them.
