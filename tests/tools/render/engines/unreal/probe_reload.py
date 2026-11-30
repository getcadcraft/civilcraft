# SPDX-License-Identifier: Apache-2.0
"""
probe_reload.py -- RE.5 spike, run by the owner in Unreal's Python console (docs/spikes/RE.5.md):

    py "<path>/probe_reload.py"

Builds a probe stage in <project>/Saved/CadCraftProbe/, opens it with a USD Stage Actor, makes three edits (session layer, the user layer,
a level actor), rewrites the scene file, reloads the stage, and prints one line per edit: whether it survived.  Not run anywhere yet.
"""
import os

import unreal

ROOT = os.path.join(unreal.Paths.project_saved_dir(), 'CadCraftProbe')
os.makedirs(ROOT, exist_ok=True)


def write(name, text):
    p = os.path.join(ROOT, name)
    with open(p, 'w', encoding='utf-8') as f:
        f.write(text)
    return p


def scene(radius):
    return ('#usda 1.0\n(\n    defaultPrim = "World"\n    upAxis = "Z"\n    metersPerUnit = 1\n)\n'
            'def Xform "World"\n{\n    def Sphere "Ball"\n    {\n        double radius = %s\n    }\n}\n' % radius)


scene_path = write('probe.usda', scene(1))
user_path = write('probe.user.usda', '#usda 1.0\n(\n    defaultPrim = "World"\n)\n')
root_path = write('probe.root.usda', '#usda 1.0\n(\n    defaultPrim = "World"\n    subLayers = [@./probe.user.usda@, @./probe.usda@]\n)\n')

actor = unreal.EditorLevelLibrary.spawn_actor_from_class(unreal.UsdStageActor, unreal.Vector(0, 0, 0))
actor.set_editor_property('root_layer', unreal.FilePath(root_path))
print('CCPROBE stage opened:', actor.get_name())
level_actor = unreal.EditorLevelLibrary.spawn_actor_from_class(unreal.PointLight, unreal.Vector(0, 0, 300))
level_actor.set_actor_label('CadCraftProbeLevelLight')

# edit 1: the session layer (what an edit without an edit target does); edit 2: the user layer
try:
    from pxr import Usd, UsdGeom  # the plug-in's bundled USD, when it has Python bindings
    stage = actor.get_usd_stage()
    ball = UsdGeom.Sphere(stage.GetPrimAtPath('/World/Ball'))
    with Usd.EditContext(stage, stage.GetSessionLayer()):
        ball.GetRadiusAttr().Set(2.0)
    print('CCPROBE edit 1 made in the session layer')
    from pxr import Sdf, Vt, Gf
    ulayer = Sdf.Layer.FindOrOpen(user_path)
    with Usd.EditContext(stage, Usd.EditTarget(ulayer)):
        UsdGeom.Gprim(ball.GetPrim()).CreateDisplayColorAttr().Set(Vt.Vec3fArray([Gf.Vec3f(1, 0, 0)]))
    ulayer.Save()   # the plug-in saves the user layer before every reload
    print('CCPROBE edit 2 made in the user layer (saved)')
except Exception as e:  # noqa: BLE001
    print('CCPROBE edit 1 not possible here:', e)

# the scene file is rewritten, as CadCraft does
write('probe.usda', scene(5))
unreal.UsdStageEditorLibrary.file_reload()
print('CCPROBE scene rewritten and the stage reloaded')

survived = {
    'session layer edit': None, 'user layer edit': None,
    'level actor': any(a.get_actor_label() == 'CadCraftProbeLevelLight' for a in unreal.EditorLevelLibrary.get_all_level_actors()),
}
try:
    stage = actor.get_usd_stage()
    r = UsdGeom.Sphere(stage.GetPrimAtPath('/World/Ball')).GetRadiusAttr().Get()
    survived['scene reloaded (radius should be 5 or the session value 2)'] = r
    survived['session layer edit'] = (r == 2.0)
    survived['user layer edit'] = list(UsdGeom.Gprim(stage.GetPrimAtPath('/World/Ball')).GetDisplayColorAttr().Get() or []) == [Gf.Vec3f(1, 0, 0)]
except Exception as e:  # noqa: BLE001
    survived['read back'] = str(e)
for k, v in survived.items():
    print('CCPROBE', k, '->', v)
