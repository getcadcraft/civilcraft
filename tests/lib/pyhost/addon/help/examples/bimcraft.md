These start from a building: use File, New building first.

**1. Describe the model**

```python
import cadcraft as cc
m = cc.model_describe()
print(m["units"], [l["name"] for l in m["levels"]], m["walls"]["count"], "walls")
```

**2. Draw walls round a room**

```python
import cadcraft as cc
cc.walls_add(points=[[0, 0], [6000, 0], [6000, 4000], [0, 4000], [0, 0]], level="Level 1")
for w in cc.walls_list()["walls"]:
    print(w["length"], w["type"])
```

**3. Name the first wall**

```python
import cadcraft as cc
walls = cc.walls_list()["walls"]
if walls:
    print(cc.element_set(guid=walls[0]["guid"], attribute="Name", value="South wall"))
```
