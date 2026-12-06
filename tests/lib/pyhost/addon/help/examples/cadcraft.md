**1. See what is on offer**

```python
import cadcraft as cc
print(cc.app)
for t in cc.tools('read')[:6]:
    print(t['function'], '-', t['description'])
```

**2. Draw a square and a circle, then undo them together**

```python
import cadcraft as cc
for a, b in [("0,0", "100,0"), ("100,0", "100,100"), ("100,100", "0,100"), ("0,100", "0,0")]:
    cc.command_run(input=["LINE", a, b, ""])
cc.command_run(input=["CIRCLE", "50,50", "30"])
print(cc.objects_list()["objects"][0]["type"], "and more drawn")
```

One Undo takes the whole script back.

**3. Count the objects by type**

```python
import cadcraft as cc
from collections import Counter
objects = cc.objects_list()["objects"]
print(Counter(o["type"] for o in objects))
```
