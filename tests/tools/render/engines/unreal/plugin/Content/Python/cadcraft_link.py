# SPDX-License-Identifier: Apache-2.0
"""
cadcraft_link.py -- the Unreal side of CadCraft's "Send to Unreal" (0.8 RE.5; docs/spikes/RE.5.md).  DRAFT: the logic below the
"pure maths" line is tested in plain Python (test_logic.py); the Unreal calls have NOT been run in Unreal (no outside engine runs on
CadCraft's server) -- the owner's hand check is the first run.

CadCraft writes <project>/CadCraft/<name>/{scene.usdc, cadcraft-render.json, <name>.root.usda, <name>.user.usda}.  Only the scene and the
manifest are ever overwritten.  This script opens <name>.root.usda as a USD Stage (the person's own layer on top of CadCraft's scene),
applies the manifest (sun, sky, lamps, cameras as CineCameras, exposure) to actors tagged "cadcraft", and reloads when the scene file
changes (saving the person's layer first).  Actors the person tags "cadcraft-keep" are never touched.

Coordinates: CadCraft is right-handed, Z up, metres; Unreal is left-handed, Z up, centimetres (x forward): (x, y, z) -> (x, -y, z) * 100.
"""
import json
import math
import os

try:
    import unreal
except ImportError:   # plain Python: the tests
    unreal = None

TAG = 'cadcraft'
KEEP = 'cadcraft-keep'
FILMBACK_HEIGHT_MM = 20.25   # a 16:9 sensor 36 mm wide


# ---- pure maths (tested in test_logic.py) -------------------------------------------------------------------------

def rel_ok(name):
    return (isinstance(name, str) and name and not name.startswith('/') and '\\' not in name and ':' not in name
            and all(p not in ('', '.', '..') for p in name.split('/')))


def load_manifest(folder):
    with open(os.path.join(folder, 'cadcraft-render.json'), 'r', encoding='utf-8') as f:
        m = json.load(f)
    if m.get('format') != 'cadcraft-render-1':
        raise ValueError('bad_manifest')
    if not rel_ok((m.get('scene') or {}).get('file')):
        raise ValueError('bad_scene_file')
    if len((m.get('camera') or {}).get('world') or []) != 16:
        raise ValueError('bad_camera')
    return m


def to_ue_point(p):
    """CadCraft metres (right-handed, Z up) -> Unreal centimetres (left-handed, Z up)."""
    return (p[0] * 100.0, -p[1] * 100.0, p[2] * 100.0)


def to_ue_dir(d):
    return (d[0], -d[1], d[2])


def look_rotation(forward, up=(0, 0, 1)):
    """(pitch, yaw, roll) in degrees for an Unreal actor that looks along `forward` (CadCraft's right-handed vector) with its head toward `up`."""
    f = to_ue_dir(forward)
    n = math.sqrt(sum(x * x for x in f)) or 1.0
    f = tuple(x / n for x in f)
    yaw = math.degrees(math.atan2(f[1], f[0]))
    pitch = math.degrees(math.asin(max(-1.0, min(1.0, f[2]))))
    # roll: the angle between the actor's own up after yaw+pitch and the wanted up
    u = to_ue_dir(up)
    yr, pr = math.radians(yaw), math.radians(pitch)
    right = (-math.sin(yr), math.cos(yr), 0.0)                       # Unreal's +Y of the yawed frame
    head = (-math.sin(pr) * math.cos(yr), -math.sin(pr) * math.sin(yr), math.cos(pr))
    roll = math.degrees(math.atan2(sum(a * b for a, b in zip(u, right)), sum(a * b for a, b in zip(u, head))))
    return (pitch, yaw, roll)


def focal_length(fov_y_degrees, sensor_height=FILMBACK_HEIGHT_MM):
    return sensor_height / 2.0 / math.tan(math.radians(fov_y_degrees) / 2.0)


def camera_params(m):
    """What a CineCameraActor needs from the manifest camera."""
    c = m['camera']
    w = c['world']
    pos = to_ue_point((w[12], w[13], w[14]))
    fwd = (-w[8], -w[9], -w[10])
    up = (w[4], w[5], w[6])
    p = {'location': pos, 'rotation': look_rotation(fwd, up), 'projection': c.get('projection', 'perspective'), 'aspect': c.get('aspect', 16 / 9)}
    if p['projection'] == 'orthographic':
        p['ortho_width'] = float(c.get('orthoHeight', 10.0)) * 100.0 * p['aspect']
    else:
        p['focal_length'] = focal_length(float(c.get('fovY', 50.0)))
        p['sensor'] = (FILMBACK_HEIGHT_MM * p['aspect'], FILMBACK_HEIGHT_MM)
    return p


def sun_params(m):
    s = m.get('sun') or {}
    if not s.get('on'):
        return None
    d = s['dir']                                   # toward the sun; the light shines the other way
    return {'rotation': look_rotation((-d[0], -d[1], -d[2])), 'intensity': float(s.get('intensity', 3.2)), 'color': s.get('tint', '#ffffff')}


def lamp_params(lamp):
    kind = lamp.get('kind', 'point')
    p = {'kind': kind, 'location': to_ue_point(lamp.get('p', (0, 0, 0))), 'lumens': float(lamp.get('lumens', 0)), 'color': lamp.get('color', (1, 1, 1)), 'name': lamp.get('name', 'Lamp')}
    if kind in ('spot', 'area'):
        p['rotation'] = look_rotation(lamp.get('dir', (0, 0, -1)))
    if kind == 'spot':
        p['outer_cone'] = float(lamp.get('angle', 90)) / 2.0
    if kind == 'area':
        w, h = (lamp.get('size') or [0.5, 0.5])[:2]
        p['source'] = (w * 100.0, h * 100.0)
    if lamp.get('ies'):
        p['ies'] = lamp['ies']
    return p


def exposure_bias(m):
    """The manifest's exposure in stops, as the post-process exposure compensation (manual metering is left to the person)."""
    return float((m.get('exposure') or {}).get('stops', 0.0))


def changed(prev, now):
    """Which of the watched files changed: prev/now = {name: (mtime_ns, size)}."""
    return sorted(k for k in now if prev.get(k) != now[k])


# ---- Unreal side (not run in CI) ----------------------------------------------------------------------------------

def _tagged(label):
    return [a for a in unreal.EditorLevelLibrary.get_all_level_actors() if TAG in [str(t) for t in a.tags] and a.get_actor_label() == label and KEEP not in [str(t) for t in a.tags]]


def _actor(cls, label, loc):
    found = _tagged(label)
    if found:
        return found[0]
    a = unreal.EditorLevelLibrary.spawn_actor_from_class(cls, unreal.Vector(*loc))
    a.set_actor_label(label)
    a.tags = [TAG]
    return a


def apply_manifest(folder):
    """Create or update the actors the manifest describes.  Only the properties named here are set; the person's other tweaks stay."""
    m = load_manifest(folder)
    cam = camera_params(m)
    ca = _actor(unreal.CineCameraActor, 'CadCraft camera', cam['location'])
    ca.set_actor_location_and_rotation(unreal.Vector(*cam['location']), unreal.Rotator(roll=cam['rotation'][2], pitch=cam['rotation'][0], yaw=cam['rotation'][1]), False, False)
    comp = ca.get_cine_camera_component()
    if 'focal_length' in cam:
        comp.set_editor_property('current_focal_length', cam['focal_length'])
        fb = comp.get_editor_property('filmback')
        fb.sensor_width, fb.sensor_height = cam['sensor']
        comp.set_editor_property('filmback', fb)
    sun = sun_params(m)
    if sun:
        sa = _actor(unreal.DirectionalLight, 'CadCraft sun', (0, 0, 1000))
        sa.set_actor_rotation(unreal.Rotator(roll=sun['rotation'][2], pitch=sun['rotation'][0], yaw=sun['rotation'][1]), False)
        sa.get_component_by_class(unreal.DirectionalLightComponent).set_editor_property('intensity', sun['intensity'] * 10.0)
    for lamp in m.get('lamps') or []:
        p = lamp_params(lamp)
        cls = {'point': unreal.PointLight, 'spot': unreal.SpotLight, 'area': unreal.RectLight}[p['kind']]
        la = _actor(cls, 'CadCraft lamp ' + p['name'], p['location'])
        la.set_actor_location(unreal.Vector(*p['location']), False, False)
        lc = la.get_component_by_class(unreal.LocalLightComponent)
        lc.set_editor_property('intensity_units', unreal.LightUnits.LUMENS)
        lc.set_editor_property('intensity', p['lumens'])
    return m


def open_stage(root_layer):
    actors = [a for a in unreal.EditorLevelLibrary.get_all_level_actors() if isinstance(a, unreal.UsdStageActor)]
    actor = next((a for a in actors if TAG in [str(t) for t in a.tags]), None)
    if actor is None:
        actor = unreal.EditorLevelLibrary.spawn_actor_from_class(unreal.UsdStageActor, unreal.Vector(0, 0, 0))
        actor.tags = [TAG]
        actor.set_actor_label('CadCraft scene')
    actor.set_editor_property('root_layer', unreal.FilePath(root_layer))
    return actor


def reload_stage(actor):
    """Save the person's layer, then reload: the person's edits live in <name>.user.usda, which CadCraft never writes."""
    try:
        stage = actor.get_usd_stage()
        layers = [l for l in stage.GetLayerStack() if l.identifier.endswith('.user.usda')]
        for l in layers:
            l.Save()
    except Exception:   # noqa: BLE001 - a build without Python USD bindings: the stage editor's own reload still works
        pass
    unreal.UsdStageEditorLibrary.file_reload()


def render_camera(label, out_dir, width, height):
    """One still from a CineCamera through Movie Render Queue (PNG into out_dir)."""
    sub = unreal.get_editor_subsystem(unreal.MoviePipelineQueueSubsystem)
    q = sub.get_queue()
    job = q.allocate_new_job(unreal.MoviePipelineExecutorJob)
    job.map = unreal.SoftObjectPath(unreal.EditorLevelLibrary.get_editor_world().get_path_name())
    cfg = job.get_configuration()
    cfg.find_or_add_setting_by_class(unreal.MoviePipelineDeferredPassBase)
    cfg.find_or_add_setting_by_class(unreal.MoviePipelineImageSequenceOutput_PNG)
    out = cfg.find_or_add_setting_by_class(unreal.MoviePipelineOutputSetting)
    out.output_resolution = unreal.IntPoint(width, height)
    out.output_directory = unreal.DirectoryPath(out_dir)
    out.file_name_format = label.replace(' ', '_')
    return sub.render_queue_with_executor(unreal.MoviePipelinePIEExecutor)


_state = {'seen': {}, 'handle': None}


def _watch(folder, root_layer):
    names = ['scene.usdc', 'scene.usdz', 'scene.usda', 'cadcraft-render.json']
    now = {}
    for n in names:
        p = os.path.join(folder, n)
        if os.path.exists(p):
            st = os.stat(p)
            now[n] = (st.st_mtime_ns, st.st_size)
    if changed(_state['seen'], now):
        first = not _state['seen']
        _state['seen'] = now
        try:
            actor = open_stage(root_layer)
            if not first:
                reload_stage(actor)
            apply_manifest(folder)
        except Exception as e:   # noqa: BLE001
            unreal.log_warning('CadCraft link: ' + str(e))


def start():
    """Watch <project>/CadCraft/*: for each scene folder, open its root stage and follow the files."""
    if unreal is None:
        return
    base = os.path.join(unreal.SystemLibrary.get_project_directory(), 'CadCraft')
    if not os.path.isdir(base):
        return
    folders = [os.path.join(base, d) for d in sorted(os.listdir(base)) if os.path.isfile(os.path.join(base, d, d + '.root.usda'))]
    if not folders:
        return
    folder = folders[0]   # one scene at a time; the plug-in's panel (later) chooses
    root_layer = os.path.join(folder, os.path.basename(folder) + '.root.usda')
    _state['handle'] = unreal.register_slate_post_tick_callback(lambda dt: _watch(folder, root_layer))
