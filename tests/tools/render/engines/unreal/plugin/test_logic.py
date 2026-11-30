# SPDX-License-Identifier: Apache-2.0
"""Plain-Python tests of cadcraft_link.py's maths (no Unreal): python3 -I test_logic.py"""
import json
import math
import os
import sys
import tempfile

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'Content', 'Python'))
import cadcraft_link as L  # noqa: E402

fails = 0


def ok(cond, what, detail=''):
    global fails
    if not cond:
        fails += 1
        print('FAIL', what, detail)


def near(a, b, e=1e-6):
    return all(abs(x - y) < e for x, y in zip(a, b))


ok(near(L.to_ue_point((1, 2, 3)), (100, -200, 300)), 'metres right-handed -> centimetres left-handed')
ok(near(L.look_rotation((1, 0, 0)), (0, 0, 0)), 'looking along +X: no rotation')
ok(near(L.look_rotation((0, 1, 0)), (0, -90, 0)), 'looking along +Y (CadCraft) is yaw -90 in Unreal (mirrored)')
ok(near(L.look_rotation((0, 0, -1), up=(1, 0, 0)), (-90, 0, 0)), 'looking straight down: pitch -90')
ok(near(L.look_rotation((0, 0, 1)), (90, 0, 0)), 'looking straight up: pitch 90')
ok(abs(L.look_rotation((1, 0, 0), up=(0, 1, 0))[2]) > 80, 'a camera with its head to the side is rolled')
ok(abs(L.focal_length(2 * math.degrees(math.atan(10.125 / 35))) - 35) < 1e-6, 'focal length from the vertical field of view on a 20.25 mm filmback')
m = {'format': 'cadcraft-render-1', 'scene': {'file': 'scene.usdc'}, 'camera': {'projection': 'perspective', 'fovY': 40, 'aspect': 1.5,
     'world': [1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 5, -20, 3, 1]},
     'sun': {'on': True, 'dir': [0.3, -0.5, 0.8], 'intensity': 3.2, 'tint': '#fff4e5'}, 'exposure': {'stops': 1.5},
     'lamps': [{'name': 'a', 'kind': 'spot', 'p': [1, 2, 3], 'dir': [0, 0, -1], 'lumens': 800, 'angle': 40}, {'name': 'b', 'kind': 'area', 'p': [0, 0, 3], 'dir': [0, 0, -1], 'lumens': 900, 'size': [0.6, 0.4]}]}
c = L.camera_params(m)
ok(near(c['location'], (500, 2000, 300)) and abs(c['sensor'][0] - 30.375) < 1e-9 and 'focal_length' in c, 'camera: position in Unreal, filmback at the picture\'s aspect')
ok(near(c['rotation'], (0, -90, 0)), 'camera looking along CadCraft +Y: yaw -90', str(c['rotation']))
s = L.sun_params(m)
ok(s and s['intensity'] == 3.2 and s['rotation'][0] < 0, 'sun shines down (pitch below the horizon)')
ok(L.sun_params({'sun': {'on': False}}) is None, 'no sun when it is down')
a, b = [L.lamp_params(x) for x in m['lamps']]
ok(a['outer_cone'] == 20.0 and near(a['location'], (100, -200, 300)) and b['source'] == (60.0, 40.0) and a['lumens'] == 800.0, 'spot cone is half the full angle; area size in cm; power in lumens')
ok(L.exposure_bias(m) == 1.5, 'exposure bias in stops')
ok(L.changed({}, {'a': (1, 2)}) == ['a'] and L.changed({'a': (1, 2)}, {'a': (1, 2)}) == [] and L.changed({'a': (1, 2)}, {'a': (3, 2), 'b': (1, 1)}) == ['a', 'b'], 'file watching: what changed')
d = tempfile.mkdtemp()
with open(os.path.join(d, 'cadcraft-render.json'), 'w') as f:
    json.dump(m, f)
ok(L.load_manifest(d)['exposure']['stops'] == 1.5, 'a good manifest loads')
for mutate, what in [(lambda x: x['scene'].update(file='../x'), 'a scene path that climbs'), (lambda x: x.update(format='nope'), 'another format'), (lambda x: x['camera'].update(world=[1]), 'a short camera matrix')]:
    bad = json.loads(json.dumps(m)); mutate(bad)
    with open(os.path.join(d, 'cadcraft-render.json'), 'w') as f:
        json.dump(bad, f)
    try:
        L.load_manifest(d)
        ok(False, what + ' must be refused')
    except ValueError:
        pass
print('%d failed' % fails if fails else 'cadcraft_link: all checks passed')
sys.exit(1 if fails else 0)
