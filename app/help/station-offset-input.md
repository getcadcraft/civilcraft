---
title: Station and offset input
summary: Type a station and offset (or a bearing and distance) instead of clicking, for the next point of any command that asks for one.
section: tasks
order: 36
keywords: station offset, input, accudraw, type a point, bearing and distance, alignment, place point, feature line, pad, parcel, alignment, ramp, mass, fence, parking, coordinates, x y
---

**Station and offset input** is a switch. While it is on, a small panel takes a station and an offset along an alignment in place of an easting and northing. Whichever command is waiting for a point (Design point, Feature line, Pad, Parcel, Alignment, Ramp, Mass, Fence, Parking lot, or a Pick button) takes the point exactly as it would take a click.

## Use it

1. Start the command you want, for example **Design point** or **Feature line**.
2. Choose {{ui:Station and offset input}} (Geometry tab, Points group; or type STAOFFSETINPUT). The panel opens, with the selected alignment, or the first one.
3. To use another alignment, choose it in the list or press {{ui:Pick}} and click it on the plan.
4. Type the **Station** (10+50 or 1050.5) and the **Offset**, then press {{key:Enter}} or {{ui:Use this point}}. The command gets the point. As you type, a mark on the plan shows where the point will be, and the panel reads its easting and northing.
5. Type the next station and offset for the next point. Press {{key:Enter}} in the plan to finish the line or shape as usual.

Offsets are measured square to the alignment, **right of the direction of travel is positive**. You can type a sign (-3 is left), or a letter: L 3 is 3 to the left, R 4 is 4 to the right. On a curve the offset is measured square to the curve.

A station beyond either end of the alignment is refused, and so is an alignment that could not be built.

## Bearing and distance for the next point

Open **Bearing and distance for the next point** in the panel. Type a **Bearing** (N 45-30-00 E, S 10 W, or AZ 135.5) and a **Distance**, then press {{ui:Next point}}. The point is that far from the last point entered or clicked, along that bearing.

## Turn it off

Close the panel or choose the command again. Clicking on the plan works as before at any time while it is on.

## Good to know

- With no command waiting for a point (the Select tool and nothing else running), the panel says so and does nothing.
- The typed point is used exactly: it is not pulled onto a survey point near it, as a click is.
