---
title: Interior lighting design: outdoor work areas, glare and light past the boundary
summary: How to check a yard, a parking lot or a building site against an outdoor work-area row, read the glare rating, and limit the light that leaves the site.
section: reference
order: 6
keywords: outdoor work area, en 12464-2, glare rating, gr, obtrusive light, spill light, boundary, upward light ratio, environmental zone, curfew, parking, building site, add-on
---

## Outdoor work areas

Tick *Outdoors: site lighting* under *Room*. The outline is the area to light and also the site boundary. Under *Requirements* choose an *Outdoor work area*: walkways, traffic areas, building sites, filling stations, industrial sites and parking, 20 rows. The row fills in the mean lux, the uniformity, the glare rating limit and Ra. Under the row the panel says which table and reference number it is and where it was read.

**The rows were not read in EN 12464-2.** They are as licht.wissen 13, "Outdoor workplaces" (Fördergemeinschaft Gutes Licht, 2007) reproduces them from the draft of the standard. The standard was revised in 2014 and 2024 and those editions may differ. Each row carries the tag *Not checked against the standard*. Choose *Type my own* and type the numbers you work to.

Press *Calculate*. You get the mean, lowest and highest lux on the ground and the uniformity, as for any site, and a second block: *Glare and light past the boundary*.

## Glare rating

The glare rating compares two things: the veil of light the luminaires put on the eye, and the brightness of the lit ground.

- Veil from the luminaires: 10 times the sum, over the luminaires, of the lux each one puts on the eye divided by the square of the angle (in degrees) between it and the line of sight.
- Veil from the ground: 0.035 times the mean lux on the ground times the *Ground reflectance*, divided by pi.
- Glare rating: 27 plus 24 times the logarithm of the first over the second raised to the power 0.9.

A lower rating is better: about 10 is unnoticeable, 50 just admissible, 90 unbearable. An eye stands at each grid point (at most 120 of them) at the *Eye height* and looks in eight directions, 2 degrees below the horizon; the panel reports the highest rating and where it was found.

This is the method of CIE 112 as two public sources print it (the 2007 booklet above and a paper at the U.S. Department of Energy's 2016 solid-state lighting workshop). CIE 112 itself was not read. Where the eye stands and where it looks is our own choice, not taken from a standard.

## Light past the boundary

Under *Limit the light past the boundary* choose an environmental zone, from a protected dark place to urban, and *Before the curfew* or *After the curfew*. The limits fill in and can be typed over; *My own limits* starts from what is there. Three figures are checked:

- **Vertical lux at the boundary.** The light on a plane standing on the outline at the *Height at the boundary*, facing the site, every 2 m along each side.
- **Intensity towards the boundary.** The highest candela any luminaire sends towards one of those points.
- **Upward light.** The share of the luminaires' flux that leaves above the horizontal as they are aimed.

The zone limits are from Guidance Notes for the Reduction of Obtrusive Light GN01:2011 (Institution of Lighting Professionals), Table 2. That is a guidance note, not EN 12464-2: the standard's own table was not read. Its lux limit is written for light into a window; here it is compared with the light at the boundary, which is the stricter place when the windows stand further back.

## What it leaves out

Direct light only: light bounced off the ground, buildings and trees is not counted, so a measured value at the boundary will be a little higher. Boxes you list under *Furniture and partitions* shade the eye and the boundary. The glare rating ignores anything bright that is not one of your luminaires. Luminance of buildings and signs is not worked out.

How it was checked: a 1000 cd source 10 degrees off the line of sight over a 50 lx ground of reflectance 0.2 gives a glare rating of 47.1 by hand; a source in the middle of a 20 m square gives 10 lx at the middle of each side by hand; a luminaire aimed down sends no light up, one aimed at the horizon half (`lib/lightdesign/test/ec6.test.mjs`). Nobody has compared a result with another lighting program.

This is a design aid, not an approval or a certificate: the person responsible for the lighting design checks the result against the standard and the local rules.
