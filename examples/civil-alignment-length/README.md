# An alignment from typed points

app: civilcraft
version: 0.13
status: ready
license: Apache-2.0

## What it does

Lays out a road alignment on the built-in sample site, then types the exact coordinates of its three points of intersection (PIs) and a curve radius, and reads its length and end station. A tangent, a 100 ft curve and a tangent: the length can be checked by hand.

No file is needed: the sample site comes with the app. `alignment-length.civilcraft` is the project saved from these steps (made in CivilCraft itself, free to use); you do not need it to follow along.

## Run it

1. Open CivilCraft (in the browser at https://getcadcraft.com/use/civilcraft, or in CadCraft Studio). On the "Start with survey points" card press **Try a sample file**, then **Import**.
2. Open the **Geometry** tab, press **Alignment**, click three points across the site, one after another, and press Enter.
3. In the left panel, under **PIs**, type these values, pressing Enter after each: PI 1 easting `6150050`, northing `2080050`; PI 2 easting `6150200`, northing `2080200`; PI 3 easting `6150350`, northing `2080050`; and a radius of `100` for PI 2. (Press **Fit** under the plan to see all of it.)
4. Click **Alignment 1** in the Project browser (lower left) so the panel reads the alignment again, then read **Length** and **End station** at the top of the Properties.

## What you should see

```
Length       381.34 ft
End station  3+81.34
```

Check: each tangent is the distance from (6150050, 2080050) to (6150200, 2080200), 212.13 ft; the turn is 90 degrees, so a 100 ft radius takes 100 ft off each tangent and adds a quarter circle of 157.08 ft: 2 × 112.13 + 157.08 = 381.34.

![The alignment and its length in CivilCraft 0.13](screenshot.png)
