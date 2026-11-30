# SPDX-License-Identifier: Apache-2.0
"""
test_script.py -- runs cc_mitsuba_render.py against a stand-in `mitsuba` module (no Mitsuba here) and prints what it did as JSON.
    python3 -I test_script.py <job folder> <width> <height> <samples> [--no-mitsuba]
The job folder holds cadcraft-render.json and scene.glb.
"""
import contextlib
import importlib.util
import io
import json
import os
import sys
import types

HERE = os.path.dirname(os.path.abspath(__file__))
folder, w, h, spp = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), int(sys.argv[4])
calls = {'renders': [], 'loaded': None}


class T:
    """ScalarTransform4f stand-in: remembers how it was made."""
    def __init__(self, kind, **kw):
        self.kind, self.kw = kind, kw

    def __matmul__(self, o):
        return T('matmul', a=self, b=o)

    def desc(self):
        return {'kind': self.kind, **{k: (v.desc() if isinstance(v, T) else v) for k, v in self.kw.items()}}


class ScalarTransform4f:
    look_at = staticmethod(lambda **kw: T('look_at', **kw))
    translate = staticmethod(lambda v: T('translate', v=v))
    scale = staticmethod(lambda v: T('scale', v=v))


class Img:
    def __init__(self, n):
        self.n = n

    def __mul__(self, k):
        return Img(self.n * k)

    def __add__(self, o):
        return Img(self.n + o.n)

    def __truediv__(self, k):
        return Img(self.n / k)


fake = types.ModuleType('mitsuba')
fake.ScalarTransform4f = ScalarTransform4f
fake.set_variant = lambda v: calls.setdefault('variant', v)
fake.load_dict = lambda d: calls.__setitem__('loaded', d) or 'scene'


def render(scene, spp, seed):
    calls['renders'].append([spp, seed])
    return Img(1.0)


def write_bitmap(path, img):
    with open(path, 'wb') as f:
        f.write(b'\x89PNG fake')


fake.render = render
fake.util = types.SimpleNamespace(write_bitmap=write_bitmap)
if '--no-mitsuba' not in sys.argv:
    sys.modules['mitsuba'] = fake
else:
    sys.modules['mitsuba'] = None   # import raises ImportError
spec = importlib.util.spec_from_file_location('cc_mitsuba_render', os.path.join(HERE, 'cc_mitsuba_render.py'))
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)
buf = io.StringIO()
code = 0
with contextlib.redirect_stdout(buf):
    try:
        mod.render(os.path.join(folder, 'cadcraft-render.json'), os.path.join(folder, 'out'), w, h, spp)
    except SystemExit as e:
        code = e.code if isinstance(e.code, int) else 1
d = calls['loaded']


def desc(v):
    if isinstance(v, T):
        return v.desc()
    if isinstance(v, dict):
        return {k: desc(x) for k, x in v.items()}
    if isinstance(v, list):
        return [desc(x) for x in v]
    return v


print(json.dumps({'code': code, 'lines': buf.getvalue().splitlines(), 'renders': calls['renders'], 'variant': calls.get('variant'), 'scene': desc(d) if d else None,
                  'plys': sorted(f for f in os.listdir(folder) if f.endswith('.ply')), 'png': os.path.exists(os.path.join(folder, 'out', 'result.png'))}))
