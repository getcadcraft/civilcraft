# Compare contouring methods on the sample site

app: civilcraft
version: 0.15
status: ready
license: Apache-2.0

## What it does

CivilCraft 0.13 lets you choose how the ground surface is made from the points: the default triangulation keeps every point exactly, while kriging, minimum curvature, natural neighbor and others fit a smooth grid first. The surface report says how far each surface is from your points: its RMS and its worst miss. This example imports the built-in sample site and compares three methods by that number.

No file is needed: the sample site comes with the app (276 points, US feet). `contouring-methods.civilcraft` is the project saved after these steps, set to kriging (made in CivilCraft itself, free to use); you do not need it to follow along.

## Run it

1. Open CivilCraft (in the browser at https://getcadcraft.com/use/civilcraft, or in CadCraft Studio). On the "Start with survey points" card press **Try a sample file**, then **Import**.
2. In the lower left panel open the **Site** tab. Drag the divider above it upward so the panel is tall, and scroll to **Surface**. Read the facts.
3. Under **Contouring method** choose **Natural neighbor** and press **Apply** (a change to the surface settings waits for it). Wait for the surface to rebuild and read the report line above the method.
4. Choose **Minimum curvature** and press **Apply**, then **Kriging** and **Apply**, and read the report line each time.

## What you should see

With the default triangulation the surface facts say 546 triangles, elevations 245.20 to 264.09, mean 253.80, 2D area 128,250 sq ft. Then, in the surface report:

```
Natural neighbor, grid spacing 10.78. At your 244 points the surface is off by 0.454 (RMS) and 3.324 at most.
Minimum curvature, grid spacing 10.78. At your 244 points the surface is off by 0.242 (RMS) and 0.665 at most.
Kriging, grid spacing 10.78. At your 244 points the surface is off by 0.163 (RMS) and 0.545 at most.
Kriging variogram fitted: spherical, range 166.9, sill 13.612.
```

On this site kriging stays closest to the points. With kriging the surface facts read 1,107 points, 2,076 triangles, elevations 245.42 to 263.80, mean 254.09, 2D area 120,583 sq ft (the gridded surface is trimmed to the points' outline).

![The kriging surface report in CivilCraft 0.15](screenshot.png)
