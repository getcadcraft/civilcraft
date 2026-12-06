**1. See what is on offer**

```python
import cadcraft as cc
print(cc.app)
for t in cc.tools():
    print(t['group'], t['function'])
```

**2. Call the first read function that needs no arguments**

```python
import cadcraft as cc
import inspect
for t in cc.tools('read'):
    f = getattr(cc, t['function'])
    if all(p.default is not inspect.Parameter.empty for p in inspect.signature(f).parameters.values()):
        print(t['function'], '->', str(f())[:300])
        break
```

**3. Read the help of a function**

```python
import cadcraft as cc
first = cc.tools('read')[0]['function']
help(getattr(cc, first))
```
