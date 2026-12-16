# Lower a detention basin and read the earthwork

app: civilcraft
version: 0.15
status: ready
license: Apache-2.0

## What it does

Opens a small subdivision with a road corridor and a detention basin (a pad), lowers the basin's elevation by typing a new number, and reads how the cut and fill totals change. CivilCraft grades the pad into the ground, finds the daylight line and works out the volumes again as soon as you press Enter.

`civilcraft-subdivision.civilcraft.json` is a public sample project ("Meadow Run subdivision", 66 KB, US feet). It is free to use.

## Run it

1. Open CivilCraft (in the browser at https://getcadcraft.com/use/civilcraft, or in CadCraft Studio). Press **Open…** in the Home tab and choose `civilcraft-subdivision.civilcraft.json`.
2. In the left panel click **Pads**. It lists **Detention basin · EL 296.70** and the **Earthwork** block under it. Read the numbers.
3. Click **Detention basin**. In Properties type `295` in **Elevation (ft)**, press Enter, then press **Apply** (the change waits for it). Wait a moment while the volumes are worked out again.
4. Click an empty spot of the plan (left of the site) to select nothing, and open **Pads** again if it has folded. Read **Earthwork**.

## What you should see

At the start (basin at 296.70 ft):

```
Cut   10,725.7 cu yd
Fill  494.2 cu yd
Net   10,231.5 cu yd cut
Detention basin: cut 9,540.5 cu yd, fill 0.0 cu yd
```

After typing 295 (the plan now reads "Detention basin EL 295.00"):

```
Cut   13,348.2 cu yd
Fill  494.2 cu yd
Net   12,854.0 cu yd cut
Meadow Run Drive corridor: cut 1,185.3 cu yd, fill 494.2 cu yd
Detention basin: cut 12,162.9 cu yd, fill 0.0 cu yd
```

The road corridor's numbers do not move; only the basin's cut does.

![Earthwork after the basin is lowered to 295 ft in CivilCraft 0.15](screenshot.png)
