# CivilCraft examples

Small things you can run in CivilCraft in a minute, then read and change. Each one is a folder in [`examples/`](examples/) with the file to open or load, the steps, and what you should see when it works.

| [![An alignment from typed points, in CivilCraft](examples/civil-alignment-length/screenshot.png)](examples/civil-alignment-length/) | [![Compare contouring methods on the sample site, in CivilCraft](examples/civil-contouring-methods/screenshot.png)](examples/civil-contouring-methods/) | [![Lower a detention basin and read the earthwork, in CivilCraft](examples/civil-detention-earthwork/screenshot.png)](examples/civil-detention-earthwork/) |
|---|---|---|
| **[An alignment from typed points](examples/civil-alignment-length/)** | **[Compare contouring methods on the sample site](examples/civil-contouring-methods/)** | **[Lower a detention basin and read the earthwork](examples/civil-detention-earthwork/)** |

## Run one now

Nothing to install: CivilCraft runs in the browser, and your files stay on your computer. This is **[An alignment from typed points](examples/civil-alignment-length/)**.

1. Open CivilCraft (in the browser at https://getcadcraft.com/use/civilcraft, or in CadCraft Studio). On the "Start with survey points" card press **Try a sample file**, then **Import**.
2. Open the **Geometry** tab, press **Alignment**, click three points across the site, one after another, and press Enter.
3. In the left panel, under **PIs**, type these values, pressing Enter after each: PI 1 easting `6150050`, northing `2080050`; PI 2 easting `6150200`, northing `2080200`; PI 3 easting `6150350`, northing `2080050`; and a radius of `100` for PI 2. (Press **Fit** under the plan to see all of it.)
4. Click **Alignment 1** in the Project browser (lower left) so the panel reads the alignment again, then read **Length** and **End station** at the top of the Properties.

```
Length       381.34 ft
End station  3+81.34
```

Check: each tangent is the distance from (6150050, 2080050) to (6150200, 2080200), 212.13 ft; the turn is 90 degrees, so a 100 ft radius takes 100 ft off each tangent and adds a quarter circle of 157.08 ft: 2 × 112.13 + 157.08 = 381.34.

## The examples

| Example | What it shows |
|---|---|
| [An alignment from typed points](examples/civil-alignment-length/) | Lays out a road alignment on the built-in sample site, then types the exact coordinates of its three points of intersection (PIs) and a curve radius, and reads its length and end station. |
| [Compare contouring methods on the sample site](examples/civil-contouring-methods/) | CivilCraft 0.13 lets you choose how the ground surface is made from the points: the default triangulation keeps every point exactly, while kriging, minimum curvature, natural neighbor and others fit a smooth grid first. |
| [Lower a detention basin and read the earthwork](examples/civil-detention-earthwork/) | Opens a small subdivision with a road corridor and a detention basin (a pad), lowers the basin's elevation by typing a new number, and reads how the cut and fill totals change. |

Every example was run on CivilCraft 0.13 in the browser, and its page quotes what the app showed.

## More, outside this repository

The [examples repository](https://github.com/getcadcraft/examples) holds the examples of all eight apps, with recipes for the command line and for your own AI assistant.

## Add your own

An example is a folder with a `README.md` (what it does, how to run it, what you should see), the file to open or load and a `screenshot.png`. Open a pull request, or send it to us at [getcadcraft.com/suggest](https://getcadcraft.com/suggest). Examples here are Apache-2.0, like the rest of the repository.
