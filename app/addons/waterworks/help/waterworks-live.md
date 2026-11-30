---
title: WaterWorks: live data, sensors and SCADA, change and leak finding
summary: Read pressure, flow and tank readings from a SCADA or historian export (or a file or web address you keep reading), set them against the model, see which sensor has moved away from it, work out a zone's night flow and get a shortlist of junctions where a leak would explain it.
section: tasks
order: 103
keywords: waterworks, live data, scada, historian, sensors, readings, csv, telemetry, anomaly, leak, leak detection, night flow, minimum night flow, dma, district metered area, leak location, polling, residual
---

Add the add-on first. These readings are set against the Water mains of the project, run through the control rules you give.

:::warning
A calculation aid only. It was proved on made-up readings (EPA's Example Network 1 with a known leak, noise added), not on a real utility's SCADA export. Compare what it says with your own records before you act on it, and send a crew to a shortlist, not to a point.
:::

## Describe the sensors

Open {{ui:Live data: sensors and SCADA}}. In {{ui:Sensors and zones}} write one line for each sensor, with the tag exactly as the export names it:

```
PT101 = pressure 12 psi sigma=0.3
FT1 = flow 9 gpm sigma=5
LT2 = level 2 ft
zone North inlets 9 -110 night 2-4
```

- What it measures: `pressure` (at a junction), `head` (at any node), `level` (a tank, the depth above its floor) or `flow` (in a pipe or pump; positive means from the pipe's first node to its second).
- The unit is read from the line, else from the column heading (`PT101 (bar)`) or a unit column; with none the project's own is used and the table says so. psi, kPa, bar, mbar, MPa, kgf/cm2, mH2O for pressure; gpm, L/s, L/min, m3/h, m3/d, MGD, ML/d, cfs for flow; ft, m, cm, mm, in for levels.
- `sigma` is what the sensor is good to; `scale`, `offset`, `min` and `max` correct or limit it.
- A zone line names the pipes where water enters the zone (a leading minus means the flow in that pipe's direction leaves it) and optionally the junctions it feeds and its night window. With no junctions it is every junction. Keep tanks outside a zone, or meter their pipe.

## Give it the readings

The export can be a CSV (commas, semicolons, tabs or bars; a comma as the decimal mark when the separator is not a comma; quoted cells; lines before the header are skipped):

- **Wide**: a time column and one column per tag.
- **Long**: a time column, a tag column, a value column, and optionally quality and unit columns (the shape of most historian exports).
- Times can be ISO 8601 (with or without a zone), month/day/year or day/month/year with a 12 or 24 hour clock, Unix seconds or milliseconds, or plain hours from the start. A time with no zone is taken as the clock written; only the differences matter. A clock that jumps back (the end of summer time) is flagged, never quietly reordered.

Paste the text, choose a file, drop one on the fold, or type a web address, then press {{ui:Read and compare}}. Whatever was left out is counted and named: values that are not numbers ("Bad Input", empty, NaN), readings with a bad or uncertain quality flag, values outside a range you set, a pressure stuck at one value for 12 readings, two readings at one time, rows too short, gaps. Nothing is filled in.

## What it shows

1. Every sensor against the model: the typical gap and the average gap. The model is run with your control rules on the clock of the readings; where a tank level or a pump flow is measured, the model's tank and pump follow the measurement, so what is left is about the pipes.
2. Changes. Each sensor's gap from the model is scaled by its own normal spread (taken from the first hours you name, or the whole record) and watched with a running sum (CUSUM). A single reading far out is a spike and never an alarm on its own. A change counts as **confirmed** when two sensors agree; the zone's total inflow counts as one. These are changes against the model: a model that is wrong by a steady amount raises nothing.
3. Night flow of each zone: the lowest inflow in the night window, the customer use the model expects at that hour, and the difference, which is mostly leakage, with a plus or minus (meters 2 %, customer use 15 %). The demand table is a starting value: use your utility's own for a number you can rely on.
4. When a change is confirmed, a shortlist of the five junctions where a leak fits the changes best, with the leak flow that fits and the share of the change explained. The ranking is drawn on the plan: a red ring on the first, orange on the next two. Untick {{ui:Show the candidates on the drawing}} to hide them.

The shortlist is where to look, not a position. Junctions next to each other, or that no sensor feels, cannot be told apart, and sensors near the leak sharpen it more than any others.

## Live

Choose a file or type a web address, set how often (at least every 5 seconds), and press {{ui:Start live}}. The source is read again at every poll; when its text has not changed nothing is recomputed. A file chosen through the browser's file picker is read fresh each time; a web address needs to allow the request (CORS) or be on the same site as this page. Nothing from your project goes with the request, and the add-on sends nothing anywhere else. {{ui:Stop live}} stops it, and closing the tab does too.

For another add-on that has a live feed, `window.ccWaterworks.live.feed(text)` (or rows of `{ time, tag, value }`) and the DOM event `ccwaterworks:readings` give the readings to the same analysis. The Digital twin add-on is a ModelCraft add-on and cannot share the page with this one today, so nothing provides this hook yet.

## Save the tables

Every table has a Save as CSV button: the gaps from the model, the alarms, the night flows and the leak candidates.
