These run in the Model workspace. The Script workspace and its own `cs` object stay as they were; this panel adds the `cadcraft` module beside them.

**1. Describe the part**

```python
import cadcraft as cc
d = cc.part_describe()
print(d["name"], d["units"], d["features"], "features")
```

**2. Make a bracket from a generator**

```python
import cadcraft as cc
r = cc.design_make(generator="bracket", material="aluminium", force=50, force_unit="N", arm=100, length_unit="mm", replace=True)
print(sorted(r.keys()))
print(cc.mass_properties()["volume"])
```

**3. Double a number and watch the volume**

```python
import cadcraft as cc
nums = cc.params_list()["numbers"]
depth = [n for n in nums if "depth" in n["key"].lower()]
if depth:
    before = cc.mass_properties()["volume"]
    cc.param_set(name=depth[0]["key"], value=depth[0]["value"] * 2)
    print(before, "to", cc.mass_properties()["volume"])
```

### Add and edit features

In PartCraft a script does not only read: it can build the part. Features are added and changed through the edit tools, and `cadcraft.part` wraps them in short helpers.

- **Add.** `cc.part.add(kind, ...)` adds a feature to the history, at the rollback bar if one is set, else at the end. The kinds include extrude (add or cut; blind, mid, through and the other end types), revolve, hole, fillet, chamfer, shell, linear and circular patterns, mirror, and reference planes, axes and points. `cc.feature_kinds()` lists every kind with its fields and defaults. A sketch is added with `cc.part.sketch(plane)`, a builder with `line`, `rect`, `circle`, `arc`, `point`, `polyline`, `dim` and `constrain`, then `finish()`.
- **Edit.** `cc.part.edit(feature, ...)` changes a feature's inputs, `rename` renames it, `suppress` turns it off or on, `move` reorders it, `delete` removes it, and `rollback(to)` moves the rollback bar (`rollback()` with no argument rolls forward to the end). A feature is named by its name or its id.
- **Parameters.** `cc.part.param(name, value)` reads or sets a parameter, adding it when it does not exist, and rebuilds. `equations={'depth': 'plate_t'}` on `add` or `edit` drives a number from the parameters.
- **A change that would break the part is undone.** If an add, edit or suppress leaves a feature failing to build that was building before, the change is undone and the function raises `cadcraft.ToolError` with the reason. Pass `allow_failure=True` to keep such a change; the failing feature is then listed in the result.
- **Refusals give the reason.** `move` is refused when a feature would come before one it needs. `delete` is refused, and lists the features that need it, unless you pass `cascade=True`, which deletes those too. `suppress` is refused when a feature that needs the suppressed one would fail.
- **One run is one undo step**, named "Python script", however many features the script added or changed.

The next five add and change features. They use `cadcraft.part`, small helpers over the same tools an assistant has (`help(cadcraft.part)` lists them). Run each in a new, empty part. Everything one run changes is one undo step named "Python script".

**4. A plate with holes, from two parameters**

```python
import cadcraft as cc
p = cc.part
p.param("plate_w", 80)       # parameters: add them, or set them when they exist
p.param("plate_t", 6)
s = p.sketch("front")
s.rect([0, 0], [80, 50], name="r")
s.constrain("coincident", "r.p1", "O")      # pin the corner to the sketch origin
s.dim("hdistance", "r.p1", "r.p2", equation="plate_w")
s.dim("vdistance", "r.p1", "r.p4", value=50)
plate = s.finish()["feature"]["name"]
p.add("extrude", sketch=plate, depth=6, equations={"depth": "plate_t"})
top = cc.faces_list(facing=[0, 0, 1])["faces"][0]["handle"]    # the top face, chosen by where it points
h = p.sketch(top)
h.circle([10, 10], 5, name="a")
h.circle([70, 10], 5, name="b")
h.dim("diameter", "a", value=10)
h.dim("diameter", "b", value=10)
h.dim("hdistance", "O", "a.center", value=10)
h.dim("hdistance", "O", "b.center", equation="plate_w - 10")
h.dim("vdistance", "O", "a.center", value=10)
h.dim("vdistance", "O", "b.center", value=10)
holes = h.finish()["feature"]["name"]
p.add("extrude", sketch=holes, op="cut", end="through")
print("volume", round(p.volume(), 1), "mm3")      # 80 x 50 x 6 less two 10 mm holes
p.param("plate_w", 100)                            # one number changes the width and the second hole follows
print("volume", round(p.volume(), 1), "mm3")
```

**5. A bracket from a sketch, an extrude, a fillet and a mirror**

```python
import cadcraft as cc
p = cc.part
s = p.sketch("front")
s.polyline([[0, 0], [60, 0], [60, 5], [5, 5], [5, 40], [0, 40]], closed=True)
sk = s.finish()["feature"]["name"]
p.add("extrude", sketch=sk, depth=30, name="Bracket")
# the inside corner of the L is the edge along the depth at x = 5, y = 5
edges = cc.edges_list(type="line")["edges"]
corner = [e for e in edges if e["direction"] and abs(abs(e["direction"][2]) - 1) < 1e-9
          and abs(e["midpoint"][0] - 5) < 1e-6 and abs(e["midpoint"][1] - 5) < 1e-6][0]
p.add("fillet", edges=[corner["handle"]], r=4, name="Inside round")
p.add("mirror", seeds="body", plane="right", name="Both sides")
for f in p.features():
    print(f["index"], f["name"], f["state"])
print("volume", round(p.volume(), 1), "mm3")
```

Undo once and the sketch, the extrude, the round and the mirror all go.

**6. Change a parameter and read the new volume**

```python
import cadcraft as cc
p = cc.part
p.param("w", 40)
s = p.sketch("front")
s.rect([0, 0], [40, 20], name="r")
s.constrain("coincident", "r.p1", "O")
s.dim("hdistance", "r.p1", "r.p2", equation="w")
name = s.finish()["feature"]["name"]
p.add("extrude", sketch=name, depth=10)
before = p.volume()
p.param("w", 60)
print(before, "to", p.volume())      # 8000 to 12000
```

**7. Suppress a feature and compare the mass**

```python
import cadcraft as cc
p = cc.part
s = p.sketch("front")
s.rect([0, 0], [40, 20], name="r")
base = p.add("extrude", sketch=s.finish()["feature"]["name"], depth=10)["feature"]["name"]
top = cc.faces_list(facing=[0, 0, 1])["faces"][0]["handle"]
h = p.sketch(top)
h.circle([20, 10], 6, name="c")
cut = p.add("extrude", sketch=h.finish()["feature"]["name"], op="cut", end="through")["feature"]["name"]
steel = 7.85e-3                    # grams per cubic millimeter (steel, 7.85 g/cm3)
with_hole = p.volume() * steel
p.suppress(cut)
print("with the hole", round(with_hole, 1), "g; without", round(p.volume() * steel, 1), "g")
p.suppress(cut, False)             # and back on
```

**8. A family of sizes, each exported**

```python
import cadcraft as cc
p = cc.part
p.param("size", 20)
s = p.sketch("front")
s.rect([0, 0], [20, 20], name="r")
s.constrain("coincident", "r.p1", "O")
s.dim("hdistance", "r.p1", "r.p2", equation="size")
s.dim("vdistance", "r.p1", "r.p4", equation="size")
name = s.finish()["feature"]["name"]
p.add("extrude", sketch=name, depth=5, equations={"depth": "size / 4"})
for size in (20, 30, 40):
    p.param("size", size)
    print(size, "mm:", round(p.volume(), 1), "mm3")
    cc.part_export(format="stl")      # in Studio add path="cube-%d.stl" % size to write a file; in the browser each one downloads
```

### Motion studies from a script

In the lab build (0.15). With an assembly open, a script can run the study of the **Motion** card for any settings and read the numbers, so trying twenty lengths or ranges is a loop. The block below needs an assembly with a joint.

```
import cadcraft as cc
j = cc.assembly_joints()["joints"][0]            # id, name, type, and each value with its limits
for to in (30, 60, 90):
    r = cc.assembly_motion_study(joint=j["id"], from_=0, to=to, duration=2, steps=45,
                                 follow={"part": j["parts"][1]})
    print(r["summary"]["text"])                  # first clash with its time, least gap, top speed
    for row in r["rows"][:3]:
        print(row["time"], row["value"], row["point"], row["speed"], row["clashes"])

cc.assembly_joint_set(joint=j["id"], value=45)   # the parts move there
cc.assembly_motion_show(joint=j["id"], from_=0, to=90)   # the Motion card opens and plays
```

- **The settings** are those of the card: `joint`, `key` (which value, for a joint with several), `from_` and `to` (Python takes `from` for itself, so the name has an underscore; in Lua it is `from`), `duration`, `steps` (up to 400), `law` (`linear`, `ease`, `sine`, `round-trip`), `follow` (one point: `part`, and `point` in the part's own millimeters, else its middle), `clearance`, `minGap` and `stop` (end where parts touch). A range past the joint's limits is held inside them.
- **What comes back** is `rows` (time, value, the followed point with its speed and acceleration, the clashing parts, the least gap) and `summary` (`firstClash`, `minGap`, `peak`, and `text` to print). The numbers are the card's. A study changes nothing in the assembly. One call returns up to 300 rows; `offset` gets the rest.
- **Setting a value** changes the assembly. All the changes of one run are one undo step. A value past the joint's limits, one a coupling or a formula drives, and a joint that does not exist are refused with the reason (`cc.ToolError`). Contact sets do not stop it.
- **Showing** opens the Motion card with the settings and plays the study; {{ui:Save video}} on the card writes it as a file, and so does `cc.assembly_motion_video` below.
- An assistant you connect has the same four tools.

### Exploded views and videos from a script

In the lab build (0.15). With an assembly open, a script can turn an exploded view into the animation of its manual, play it, and save it or a motion study as a video. The block below needs an assembly with an exploded view and a joint.

```
import cadcraft as cc
for v in cc.assembly_explodes()["views"]:
    print(v["name"], len(v["steps"]), "steps")
cc.animation_record_explode(view="Exploded view 1", step=1.5)   # leave view out when there is only one
cc.animation_play()                                             # the parts move apart in Illustrate
print(cc.animation_video(kind="webm", width=1280))              # or "mp4", or "png" (frames in a ZIP)
j = cc.assembly_joints()["joints"][0]
cc.assembly_motion_video(joint=j["id"], from_=0, to=90, duration=2, fps=24)   # or format="mp4", "gif", "png"
```

- **Recording** does what {{ui:Record the exploded view}} in Illustrate does: it opens the Illustrate workspace, makes the manual from the open assembly when none is open, and adds one key per step after what is there (`start` sets another time). A manual with changes that are not saved is never thrown away: the script is refused instead. Save the manual to keep the animation. All the changes of one run are one undo step of the manual.
- **Reading, clearing, playing:** `cc.animation_get()` gives the length, the key times and how far each part ends from where it started; `cc.animation_clear()` removes the keys; `cc.animation_play()` plays, with `loop=True` to repeat.
- **Saving:** `cc.animation_video` takes `kind` (`webm`, `mp4`, `png`) and `width`, and saves up to 10000 frames at the animation's own rate. `cc.assembly_motion_video` takes the settings of the study, plus `format` (`webm`, `mp4`, `gif`, `png`), `width` (1280, 1920, or 0 for the view's own), `fps` and `text`, and saves up to 4000 frames. A kind your browser cannot encode is refused with the ones to use instead.
- **Where the file goes:** in the browser it downloads. In CadCraft Studio give `path=`; an existing file is replaced only with `overwrite=True`. An assistant you connect has these tools too, and needs the Export permission to save a video.

Faces and edges are reached by name: `part.face('Extrude1.end')`, `part.edge('Extrude1.end', 'Extrude1.side:L1')`, `part.faces()`, `part.edges()`, `part.bodies()` and, in an assembly, `part.part('name')`. Give what they return to a feature: `part.fillet(part.edge('Extrude1.end', 'Extrude1.side:L1'), 2)`, `part.sketch(part.face('Extrude1.end'))`. The names are the ones the view shows when the pointer rests on a face or an edge.

