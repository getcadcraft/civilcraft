# SPDX-License-Identifier: Apache-2.0
"""
probe_usd_import.py -- RE.4 spike: what does this Blender's USD importer keep?  Run by the owner on each Blender version:

    blender --background --factory-startup --python probe_usd_import.py -- probe.usda > probe-<version>.json

Prints one JSON object (the last line of output): the version, whether wm.usd_import exists, its options, and what the probe file
(one cube with a material, a point, a rect and a distant light, a camera) became: objects by type, light kinds and power, the
camera's lens and sensor, the material's Principled inputs.  The engine does not depend on the answer for lights and cameras (the
manifest rebuilds them), so the lowest supported Blender is decided by the mesh and material import; see docs/spikes/RE.4.md.
"""
import json
import sys

import bpy

path = sys.argv[sys.argv.index('--') + 1]
out = {'version': '.'.join(str(x) for x in bpy.app.version), 'has_importer': hasattr(bpy.ops.wm, 'usd_import')}
if out['has_importer']:
    props = list(bpy.ops.wm.usd_import.get_rna_type().properties.keys())
    out['options'] = props
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    kw = {k: v for k, v in dict(filepath=path, import_cameras=True, import_lights=True, import_materials=True, import_usd_preview=True, import_meshes=True).items() if k in props}
    try:
        out['result'] = sorted(bpy.ops.wm.usd_import(**kw))
    except Exception as e:  # noqa: BLE001
        out['result'] = 'error: ' + str(e)[:200]
    out['objects'] = sorted({o.type for o in bpy.data.objects})
    out['count'] = {t: len([o for o in bpy.data.objects if o.type == t]) for t in out['objects']}
    out['lights'] = [{'name': o.name, 'type': o.data.type, 'energy': o.data.energy} for o in bpy.data.objects if o.type == 'LIGHT']
    out['cameras'] = [{'name': o.name, 'lens': o.data.lens, 'sensor_width': o.data.sensor_width, 'sensor_height': o.data.sensor_height, 'type': o.data.type,
                       'location': list(o.matrix_world.translation)} for o in bpy.data.objects if o.type == 'CAMERA']
    mats = {}
    for m in bpy.data.materials:
        node = next((n for n in (m.node_tree.nodes if m.use_nodes and m.node_tree else []) if n.type == 'BSDF_PRINCIPLED'), None)
        mats[m.name] = None if node is None else {'Roughness': node.inputs['Roughness'].default_value, 'Base Color': list(node.inputs['Base Color'].default_value)}
    out['materials'] = mats
    out['world'] = bpy.context.scene.world.name if bpy.context.scene.world else None
print(json.dumps(out))
