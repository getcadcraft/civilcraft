# SPDX-License-Identifier: Apache-2.0
"""
fake_bpy.py -- a stand-in for Blender's `bpy` and `mathutils` so cc_blender_render.py can be run and checked where Blender is not
(0.8 RE.4: outside engines never run on the VPS).  It records what the script set; it does not render.  Used by test_script.py.
Not shipped in Studio.
"""
import math
import os
import sys
import types


class Sock:
    def __init__(self, v=0.0):
        self.default_value = v


class Sockets(dict):
    pass


class Node:
    def __init__(self, type_, names=()):
        self.type = type_
        self.inputs = Sockets({n: Sock() for n in names})
        self.outputs = Sockets({n: Sock() for n in ('BSDF', 'Color', 'Background', 'Fac')})
        self.settings = {}

    def __setattr__(self, k, v):
        object.__setattr__(self, k, v)


class Nodes(list):
    def new(self, kind):
        names = {
            'ShaderNodeBsdfPrincipled': ['Base Color', 'Metallic', 'Roughness', 'IOR', 'Specular IOR Level', 'Transmission Weight', 'Coat Weight',
                                         'Coat Roughness', 'Sheen Weight', 'Alpha', 'Subsurface Weight', 'Emission Color', 'Emission Strength'],
            'ShaderNodeBackground': ['Color', 'Strength'], 'ShaderNodeOutputMaterial': ['Surface'], 'ShaderNodeOutputWorld': ['Surface'],
            'ShaderNodeTexSky': [], 'ShaderNodeTexIES': [], 'ShaderNodeEmission': ['Strength'],
        }.get(kind, [])
        n = Node({'ShaderNodeBsdfPrincipled': 'BSDF_PRINCIPLED', 'ShaderNodeOutputMaterial': 'OUTPUT_MATERIAL', 'ShaderNodeEmission': 'EMISSION'}.get(kind, kind), names)
        n.kind = kind
        self.append(n)
        return n

    def remove(self, n):
        list.remove(self, n)


class Tree:
    def __init__(self):
        self.nodes = Nodes()
        self.links = types.SimpleNamespace(new=lambda a, b: None)


class Item:
    """Anything a Blender data block is: attributes are remembered."""
    def __init__(self, name, **kw):
        self.name = name
        self.node_tree = None
        self.use_nodes = False
        self.materials = []
        self.__dict__.update(kw)

    def from_pydata(self, v, e, f):
        self.verts = v


class Coll(list):
    def __init__(self, maker):
        super().__init__()
        self.maker = maker

    def new(self, name, *a):
        it = self.maker(name, *a)
        self.append(it)
        return it

    def get(self, name):
        return next((x for x in self if x.name == name), None)

    def remove(self, it):
        list.remove(self, it)


class Vector(list):
    def __init__(self, v=(0, 0, 0)):
        super().__init__(float(x) for x in v)

    def __neg__(self):
        return Vector(-x for x in self)

    def to_track_quat(self, track, up):
        return Quat(self, track, up)


class Quat:
    def __init__(self, v, track, up):
        self.v, self.track, self.up = v, track, up

    def to_euler(self):
        # the aim only matters to the test through `aims`: keep the vector the object was told to look along
        return ('aim', tuple(self.v), self.track)


class Matrix(list):
    def __init__(self, rows):
        super().__init__([list(map(float, r)) for r in rows])


def build(scene_out):
    """→ (bpy, mathutils) modules; `scene_out` collects what the script did."""
    bpy = types.ModuleType('bpy')
    mu = types.ModuleType('mathutils')
    mu.Vector, mu.Matrix = Vector, Matrix
    objects = Coll(lambda name, data=None: Item(name, data=data, rotation_euler=None, location=types.SimpleNamespace(z=0), matrix_world=None))
    lights = Coll(lambda name, kind: Item(name, kind=kind, energy=0, color=None))
    cameras = Coll(lambda name: Item(name))
    materials = Coll(lambda name: Item(name))
    meshes = Coll(lambda name: Item(name))
    worlds = Coll(lambda name: Item(name))
    for c in (lights, materials, worlds):
        pass

    def make_node_tree(it):
        it.node_tree = Tree()
        return it

    old_new = materials.new
    materials.new = lambda name: make_node_tree(old_new(name))
    world_new = worlds.new
    worlds.new = lambda name: make_node_tree(world_new(name))
    light_new = lights.new

    def new_light(name, kind):
        it = light_new(name, kind)
        tree = Tree()
        em = tree.nodes.new('ShaderNodeEmission')
        em.type = 'EMISSION'
        it.node_tree = tree
        return it
    lights.new = new_light
    bpy.data = types.SimpleNamespace(objects=objects, lights=lights, cameras=cameras, materials=materials, meshes=meshes, worlds=worlds)
    render = types.SimpleNamespace(engine='', resolution_x=0, resolution_y=0, resolution_percentage=0, film_transparent=True, fps=24, filepath='',
                                   image_settings=types.SimpleNamespace(file_format='', color_depth='', color_mode=''))
    scene = types.SimpleNamespace(
        render=render, camera=None, world=None, frame_current=1,
        view_settings=types.SimpleNamespace(view_transform='', exposure=0.0),
        cycles=types.SimpleNamespace(device='', samples=0, use_denoising=False),
        eevee=types.SimpleNamespace(taa_render_samples=0),
        collection=types.SimpleNamespace(objects=types.SimpleNamespace(link=lambda o: scene_out['linked'].append(o))),
    )
    scene.frame_set = lambda f: setattr(scene, 'frame_current', f)
    prefs = types.SimpleNamespace(compute_device_type='', devices=[], get_devices=lambda: None)
    bpy.context = types.SimpleNamespace(scene=scene, preferences=types.SimpleNamespace(addons={'cycles': types.SimpleNamespace(preferences=prefs)}))

    class Op:
        def __init__(self, fn, props=()):
            self.fn, self.props = fn, props

        def __call__(self, **kw):
            return self.fn(**kw)

        def get_rna_type(self):
            return types.SimpleNamespace(properties=types.SimpleNamespace(keys=lambda: list(self.props)))

    def usd_import(**kw):
        scene_out['usd_import'] = kw
        if scene_out.get('importer_fails'):
            return {'CANCELLED'}
        for name in scene_out.get('imported_materials', []):
            m = materials.new(name)
            m.node_tree.nodes.new('ShaderNodeBsdfPrincipled')
        return {'FINISHED'}

    def render_op(**kw):
        p = render.filepath
        os.makedirs(os.path.dirname(p), exist_ok=True)
        with open(p, 'wb') as f:
            f.write(b'\x89PNG fake')
        scene_out.setdefault('rendered', []).append(os.path.basename(p))
        return {'FINISHED'}

    bpy.ops = types.SimpleNamespace(
        object=types.SimpleNamespace(select_all=lambda **k: None, delete=lambda: None),
        wm=types.SimpleNamespace(usd_import=Op(usd_import, ['filepath', 'import_cameras', 'import_lights', 'import_materials', 'import_usd_preview', 'set_material_blend', 'import_meshes'])),
        render=types.SimpleNamespace(render=render_op),
    )
    enum = [types.SimpleNamespace(identifier=i) for i in scene_out.get('engines', ['BLENDER_EEVEE_NEXT', 'CYCLES'])]
    bpy.types = types.SimpleNamespace(RenderSettings=types.SimpleNamespace(bl_rna=types.SimpleNamespace(properties={'engine': types.SimpleNamespace(enum_items=enum)})))
    return bpy, mu
