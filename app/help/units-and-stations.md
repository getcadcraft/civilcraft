---
title: Units, stations and number formats
summary: Feet and meter projects, how stations, grades, side slopes, bearings, areas, volumes and pipe sizes are written and typed, and what changing units does.
section: reference
order: 40
keywords: type a length, arithmetic, calculator, sum, fraction, feet and inches, 4+7/16, units, feet, us survey feet, metres, meters, metric, imperial, station format, stationing, grade, percent, side slope, h:v, bearing, cubic yards, diameter
---

## Project units

A project is in **US feet** or **meters** (**Units** in the left panel). Every coordinate, elevation, length and station in the project is in that unit.

:::warning
Changing **Units** changes the labels, the station format, the defaults and how files are written. It does **not** convert any number. A site surveyed in feet and switched to meters keeps the same numbers, now read as meters. The status bar says "Units are now meters. Coordinates were not converted." Set the units to match your data before you design.
:::

What depends on the units:

| | US feet | Meters |
|---|---|---|
| Station format | `12+34.56` (100 ft stations) | `1+234.567` (1000 m stations) |
| Contour intervals offered | 0.25 to 20 ft | 0.1 to 10 m |
| Area | sq ft | sq m |
| Volume | cu yd | cu m |
| Pipe and structure diameter | inches | millimeters |
| Default curve radius | 100 ft | 30 m |
| Stationing ticks on the plan | every 50 ft, labels every 100 ft | every 20 m, labels every 100 m |
| Plot scales | 1" = 5' to 1" = 1000' | 1:50 to 1:10000 |
| LandXML linear unit | USSurveyFoot | meter |

A new project starts in feet, or in meters when the length unit starred in {{ui:Settings}} › {{ui:General}} › {{ui:Units}} is a metric one. The **Units** list shows the units turned on there, and always the project's own. With an area or volume unit starred there (acres, hectares, acre-feet …), areas and volumes are reported in it instead of the column above. See [Units, typed values and the unit lists](common:unit-lists).

When you open LandXML, the project takes the file's units. A file in international feet opens as a feet project; the numbers are not changed.

## Typing lengths and sums

Any box that takes a length or an elevation reads more than a plain number: press {{key:Enter}} and the box shows the result in the project's units.

| You type | In a feet project | In a meter project |
|---|---|---|
| `12.5` | 12.5 ft | 12.5 m |
| `12'6"`, `12' 6 1/2"`, `6"`, `3 ft 6 in` | 12.5 ft, 12.54 ft, 0.5 ft, 3.5 ft | the same lengths in meters |
| `4 7/16`, `4-7/16` | 4.4375 ft | 4.4375 m |
| `450 mm`, `1.2 m`, `90 cm` | in feet | 0.45 m, 1.2 m, 0.9 m |
| `10 US ft`, `3 ch`, `2 rd`, `0.5 mi`, `1 km` | 10 ft, and the others in US survey feet | the same lengths in meters |
| `4+7/16`, `12'6" + 3/4"`, `(24'-0")/3`, `2*450mm` | the sum, in feet | the sum, in meters |

Any length mark from the shared unit table works, with its exact size: a project's feet are US survey feet, so `10 US ft` is 10 and `3 ch` (the international-foot chain) is 197.9996. Use `+ - * /` and brackets, and `abs`, `round`, `ceil` and `floor`. A dash written into a length is part of it (`24'-6"`, `6-1/2`); with spaces round it, it subtracts (`24' - 6"` = 23.5 ft). A plain number multiplies or divides a length, and is a length in the project's units when it is added to one. If CivilCraft can't read what you typed, the box is marked and the status bar says where.

A decimal comma reads as a point: `1,5` is 1.5, never 15. Commas in groups of three are thousands (`1,250,400.25`); a single group such as `1,200` is 1200, or 1.2 where CivilCraft's language writes a decimal comma. A length with any other comma, such as `1,2,3`, is not read.

Stations are not sums: `10+00` in a station box is station 10+00. Grades in percent, point numbers and descriptions are read as they are.

## Stations

A station is a distance along an alignment, written with a plus sign:

- Feet: the part before the plus is hundreds of feet. `12+34.56` is 1,234.56 ft.
- Meters: the part before the plus is thousands of meters. `1+234.567` is 1,234.567 m.
- Negative stations keep the sign in front: `-0+50.00`.

Wherever you type a station (**Start station**, a PVI's **Station**), you can type it with the plus (`12+34.56`) or as a plain number (`1234.56`). Spaces are ignored.

## Grades and slopes

- **Grades** (profiles, pipes, lane and shoulder slopes) are in percent: `+1.25%` rises up-station, `-0.50%` falls.
- **Side slopes** (pad cut and fill, corridor cut and fill) are horizontal to vertical: `3` means 3 : 1, three across for one up or down.
- **K** for a vertical curve is its length divided by the change in grade in percent.

## Bearings and angles

Bearings are quadrant bearings in degrees, minutes and seconds: `N 63°12'05" E`. Curve deflections (Δ) use the same degrees, minutes and seconds, with "left" or "right".

## Offsets

Offsets from an alignment are distances square to it, marked **L** (left) or **R** (right) looking up-station.

## Number display

- Coordinates and elevations show 2 decimals in panels and the status bar (3 for a selected survey point).
- Areas and volumes are grouped by thousands: `128,250 sq ft`, `454.9 cu yd`.
- Coordinates are never grouped, so they can be copied as they are.

## Coordinates

CivilCraft works in a flat plane: easting to the right, northing up. Design work always happens in projected coordinates (state plane, UTM or a local grid). You can tell CivilCraft which coordinate system they are in, and whether they are grid, ground or local coordinates; it then shows latitude and longitude and places GIS files and map layers, but it never changes units or moves your coordinates by itself. See [Set the project's coordinate system](topic:coordinate-systems) and [Ground and local coordinates](topic:ground-and-local-coordinates). Large state plane values (millions of feet) are fine; CivilCraft works relative to the site internally to keep precision.
