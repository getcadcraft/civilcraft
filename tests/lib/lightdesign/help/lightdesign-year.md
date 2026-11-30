---
title: Interior lighting design: daylight over a year
summary: Use a year of weather to see how often each point of a room has enough daylight, how useful the light is and where direct sun reaches.
section: reference
order: 8
keywords: daylight autonomy, annual daylight, spatial daylight autonomy, useful daylight illuminance, annual sunlight exposure, weather file, epw, climate, sun, windows, add-on
---

## Before you start

Add the windows under *Windows and daylight* and calculate the room, so there is a daylight factor to start from. Then scroll to *Daylight over a year*.

## Get the weather

Either switch on the **Weather files** add-on, choose a station there, and press *Use the Weather files station*; or press *Open an .epw file* and choose a weather file of your own. The panel names the place it read.

## Set the day

Say which way the top of your plan points (a compass bearing: 0 means plan up is north), the hours the room is used, the target in lux and the share of the room that must reach it. Tick *Count direct sun through the windows* to include the sun.

## What you get

- The **share of the room** that has the target for at least the share of hours you set.
- **Daylight autonomy**: for each point, the share of used hours at or over the target.
- **Useful light**: the share of hours between 100 and 2000 lux, and how much is under or over.
- **Direct sun**: the share of the room that gets at least 1000 lux of sun for more than 250 hours.
- The room's mean light by month and a month-by-hour picture.

## How it is worked out, and what it leaves out

For each hour the sky part is the daylight factor times that hour's diffuse light from the weather file (a standard overcast sky). The sun part follows the sun's ray from each point through the window openings. It does not bounce the sun further, and it knows nothing of buildings, trees or overhangs outside, or blinds and furniture inside. Every day of the file is counted as used. If the file has no light columns for some hours, they are worked out from irradiance at 110 lm/W, and the panel says so. It is a design aid, not a certificate: compare it with a full simulation before you rely on it.
