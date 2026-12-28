---
title: Erosion and sediment control
summary: Silt fence, fibre rolls, inlet protection, a stabilised entrance, seeding and the other measures on the plan, with a legend and a schedule of quantities by phase.
section: tasks
order: 67
keywords: erosion, sediment, silt fence, fibre roll, fiber roll, inlet protection, construction entrance, check dam, sediment trap, washout, seeding, mulch, matting, stockpile, limit of disturbance, schedule, legend, quantities
---

Show on the plan how soil is kept on the site while it is built, and count what is needed.

## Open the panel

**Surface, More, Erosion control...** (on a ribbon: the {{ui:Site}} tab, {{ui:Site design}} group, under the arrow).

## Add a measure

Choose the **Measure** and its **Phase** (before, during or after construction), then:

| Measure | Type | How to add it |
|---|---|---|
| Silt fence, fibre roll, diversion berm, limit of disturbance | Line | **Draw on the plan** (click the points) or **On a line** (a feature line, alignment, parcel or pad: the selected one, or click it) |
| Inlet protection, stabilised entrance, check dam, sediment trap, concrete washout | Point | **Place on the plan**, then click each place |
| Erosion matting, seeding, mulch, stockpile | Area | **Draw the outline**, or **From a closed line** |

While drawing, {{key:Enter}} or **Finish** ends, clicking the first point again closes the line, and {{key:Esc}} drops it.

A measure put on a line follows that line when you move it. If the line is deleted, the measure stays in the list with a note and is not counted.

Each measure in the list has its phase, a name, a note and **Drawn and counted** (off: it is neither on the plan nor in the quantities). A point symbol can be turned. To add a kind of your own, give it a name, a type (line, point or area), a colour and a look under **Your own kinds**.

Measures are chosen and changed in the panel's list, not by clicking them on the plan.

## Phases

**Phase shown** hides the other phases on the plan, and so in PDF, DXF and DWG too. Use it to make a sheet for one phase. The schedule always has every phase. The choice is not saved with the project.

## Quantities

The schedule has one row for each phase and measure: the count, the length of the line measures and the area of the area measures. The **Length is** column says which length it is:

- **the line's own 3D length**: the measure follows a feature line, so its elevations are used;
- **along the ground**: the line is laid on the proposed surface (the existing ground when there is no proposed one), sampled every 1 ft or 0.25 m;
- **plan length**: some of the line is off the surface, or there is no surface;
- **mixed**: the row adds lengths of different sorts.

Areas are plan areas, as **Measure** gives for the same outline, not the area of the slope's face.

**Total disturbed area** is the sum of the areas inside the limit of disturbance outlines. It says "not closed" while one of them does not come back to its start. Outlines that overlap are counted twice.

## Legend, schedule and files

**Place legend** and **Place schedule** put each table on the plan where you click its top left corner; they stay up to date and go out with the plan. **Save CSV** writes the same numbers as a file.

The measures are saved in the project file. In DXF and DWG each kind is on a layer of its own, named EC- and the kind (EC-SILT-FENCE, EC-SEEDING and so on; the tables are on EC-LEGEND and EC-SCHEDULE). Patterns and symbols go out as plain polylines and text, not as linetypes, hatches or blocks. Their size follows the plot scale of the export.

## Try it on the sample site

You end up with a fence, a site entrance, three inlet protections, a seeded area, a legend and a schedule. The sample site is in US feet. Your lengths and areas depend on where you click; the counts do not.

### Open the sample and the panel

1. Click {{ui:Try a sample file}} in the box on the plan, then {{ui:Import}}. The plan fills with points and contours.
2. Open **Erosion control...** (on a ribbon: the {{ui:Site}} tab, {{ui:Site design}} group, under the arrow). Dock the panel at the right with the buttons at its top, so it does not cover the plan.

### Fence the site

1. Set **Measure** to **Limit of disturbance** and **Phase** to **Before construction**.
2. Click **Draw on the plan**, click four corners of a large rectangle inside the survey, then click the first corner again. The outline closes, and **Total disturbed area** under the schedule shows its area.
3. Set **Measure** to **Silt fence**, click **Draw on the plan**, click a few points from left to right just inside the bottom of the rectangle, and press {{key:Enter}}. The fence is listed with its length **along the ground**.

### Add the rest

1. Set **Measure** to **Stabilised entrance**, click **Place on the plan**, click once on the right side of the rectangle and press {{key:Enter}}.
2. Set **Measure** to **Inlet protection** and **Phase** to **During construction**. Click **Place on the plan**, click three places above the fence and press {{key:Enter}}.
3. Set **Measure** to **Seeding** and **Phase** to **After construction**. Click **Draw the outline**, click four corners inside the rectangle and press {{key:Enter}}.

### Put the tables on the plan

1. Under the schedule, click **Place legend**, then click to the right of the survey.
2. Click **Place schedule**, then click below the survey.
3. Click {{ui:Fit}}. Click it again if a table is still partly off the screen. The schedule shows one silt fence, one limit of disturbance, one stabilised entrance, three inlet protections and one seeding area, by phase.
4. To make a drawing of the first phase only, set **Phase shown** to **Before construction**. Set it back to **All phases** when you are done.

## What is not done

No sizing of sediment basins or traps, no soil-loss estimates, no standard details and no rules of any authority: the plan and the counts are yours to check against what applies to your site. See [Not built yet](topic:not-built-yet).

These are also sheets of the [site plan set](topic:site-plan-set), with one title block and an index.
