# SPDX-License-Identifier: Apache-2.0
"""
test_script.py -- runs cc_blender_render.py against fake_bpy.py (no Blender) and prints what it did as JSON.
    python3 -I test_script.py <job folder> [--importer-fails] [--materials a,b] [--engines A,B]
The job folder holds cc-engine-job.json, cadcraft-render.json and the scene file (bin/test-engines.mjs makes it from a real package).
"""
import contextlib
import importlib.util
import io
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import fake_bpy  # noqa: E402

folder = sys.argv[1]
flags = sys.argv[2:]
out = {'linked': []}
if '--importer-fails' in flags:
    out['importer_fails'] = True
for f in flags:
    if f.startswith('--materials='):
        out['imported_materials'] = f.split('=', 1)[1].split(',')
    if f.startswith('--engines='):
        out['engines'] = f.split('=', 1)[1].split(',')
bpy, mu = fake_bpy.build(out)
sys.modules['bpy'], sys.modules['mathutils'] = bpy, mu
spec = importlib.util.spec_from_file_location('cc_blender_render', os.path.join(HERE, 'cc_blender_render.py'))
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)
buf = io.StringIO()
code = 0
with contextlib.redirect_stdout(buf):
    try:
        mod.main(['blender', '--', os.path.join(folder, 'cc-engine-job.json')])
    except SystemExit as e:
        code = e.code if isinstance(e.code, int) else 1
    except Exception as e:  # noqa: BLE001
        buf.write('EXC %s: %s\n' % (type(e).__name__, e))
        code = 99
sc = bpy.context.scene
cam = sc.camera
res = {
    'code': code, 'lines': buf.getvalue().splitlines(),
    'rendered': out.get('rendered', []), 'usd_import': {k: v for k, v in out.get('usd_import', {}).items() if k != 'filepath'},
    'usd_file': os.path.basename(out.get('usd_import', {}).get('filepath', '')),
    'resolution': [sc.render.resolution_x, sc.render.resolution_y], 'engine': sc.render.engine, 'exposure': sc.view_settings.exposure,
    'samples': sc.cycles.samples, 'denoise': sc.cycles.use_denoising, 'device': sc.cycles.device, 'format': sc.render.image_settings.file_format,
    'camera': None if cam is None else {'lens': getattr(cam.data, 'lens', None), 'type': getattr(cam.data, 'type', None), 'ortho': getattr(cam.data, 'ortho_scale', None), 'matrix': cam.matrix_world},
    'lights': [{'name': l.name, 'kind': l.kind, 'energy': l.energy} for l in bpy.data.lights],
    'objects': [{'name': o.name, 'aim': o.rotation_euler, 'loc': getattr(o.location, 'z', o.location)} for o in bpy.data.objects],
    'materials': {m.name: {n.type: {k: s.default_value for k, s in n.inputs.items()} for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'} for m in bpy.data.materials},
    'world_nodes': [n.type for w in bpy.data.worlds for n in w.node_tree.nodes],
    'frames_zip': sorted(__import__('zipfile').ZipFile(os.path.join(folder, 'out', 'frames.zip')).namelist()) if os.path.exists(os.path.join(folder, 'out', 'frames.zip')) else None,
}
print(json.dumps(res))
