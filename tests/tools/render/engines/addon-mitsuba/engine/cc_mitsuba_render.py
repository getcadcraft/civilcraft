# SPDX-License-Identifier: Apache-2.0
"""
cc_mitsuba_render.py -- the render-mitsuba add-on's script (0.8 RE.7).  Run by Studio as
    python cc_mitsuba_render.py <manifest> <out folder> <width> <height> <samples>
inside the temporary job folder that holds the package: cadcraft-render.json (the manifest) and scene.glb (the scene as glTF, Y up).
Reads the glTF itself (no extra packages), builds a Mitsuba 3 scene from the manifest's sun, sky, lamps and camera, renders, and prints
    CCPROGRESS 0.42 | CCRESULT out/result.png | CCERROR <code>
Mitsuba (`pip install mitsuba`) is imported only when it is needed, so a missing install is one clear error (`mitsuba_missing`).
"""
import json
import math
import os
import struct
import sys


def say(line):
    sys.stdout.write(line + '\n')
    sys.stdout.flush()


def fail(code):
    say('CCERROR ' + code)
    raise SystemExit(2)


# ---- glTF (.glb) reader: positions, indices, materials, the node tree -------------------------------------------------

def read_glb(path):
    with open(path, 'rb') as f:
        data = f.read()
    if len(data) < 20 or data[:4] != b'glTF':
        fail('bad_glb')
    total = struct.unpack_from('<I', data, 8)[0]
    if total > len(data) or total > 1 << 31:
        fail('bad_glb')
    off, js, binary = 12, None, b''
    while off + 8 <= total:
        n, kind = struct.unpack_from('<II', data, off)
        chunk = data[off + 8: off + 8 + n]
        if kind == 0x4E4F534A:
            js = json.loads(chunk.decode('utf-8'))
        elif kind == 0x004E4942 and not binary:
            binary = chunk
        off += 8 + n + (-n % 4)
    if js is None:
        fail('bad_glb')
    return js, binary


_FMT = {5120: ('b', 1), 5121: ('B', 1), 5122: ('h', 2), 5123: ('H', 2), 5125: ('I', 4), 5126: ('f', 4)}
_COUNT = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}


def accessor(js, binary, index):
    a = js['accessors'][index]
    view = js['bufferViews'][a['bufferView']]
    fmt, size = _FMT[a['componentType']]
    comps = _COUNT[a['type']]
    stride = view.get('byteStride') or size * comps
    start = view.get('byteOffset', 0) + a.get('byteOffset', 0)
    out = []
    for i in range(a['count']):
        out.append(struct.unpack_from('<' + fmt * comps, binary, start + i * stride))
    return out


def mat_mul(a, b):
    return [sum(a[r + 4 * k] * b[k + 4 * c] for k in range(4)) for c in range(4) for r in range(4)]


def node_matrix(n):
    if 'matrix' in n:
        return list(n['matrix'])
    t = n.get('translation', [0, 0, 0])
    q = n.get('rotation', [0, 0, 0, 1])
    s = n.get('scale', [1, 1, 1])
    x, y, z, w = q
    r = [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 0,
         2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 0,
         2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y), 0, 0, 0, 0, 1]
    for c in range(3):
        for k in range(3):
            r[c * 4 + k] *= s[c]
    r[12], r[13], r[14] = t
    return r


def y_up_to_z_up(p):
    """glTF is Y up, right-handed; the manifest is Z up, right-handed: (x, y, z) -> (x, -z, y)."""
    return (p[0], -p[2], p[1])


def meshes_from_glb(js, binary):
    """-> [{positions: [(x, y, z) in the manifest's Z-up metres], indices: [i…], material: {...}}] with every node's transform applied."""
    out = []
    mats = js.get('materials', [])

    def visit(i, parent):
        n = js['nodes'][i]
        m = mat_mul(parent, node_matrix(n))
        if 'mesh' in n:
            for prim in js['meshes'][n['mesh']]['primitives']:
                if prim.get('mode', 4) != 4 or 'POSITION' not in prim['attributes']:
                    continue
                pos = accessor(js, binary, prim['attributes']['POSITION'])
                world = [y_up_to_z_up((m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14])) for p in pos]
                idx = [t[0] for t in accessor(js, binary, prim['indices'])] if 'indices' in prim else list(range(len(world)))
                det = (m[0] * (m[5] * m[10] - m[6] * m[9]) - m[4] * (m[1] * m[10] - m[2] * m[9]) + m[8] * (m[1] * m[6] - m[2] * m[5]))
                if det < 0:   # a mirrored placement flips the triangles' winding
                    idx = [v for t in range(0, len(idx), 3) for v in (idx[t], idx[t + 2], idx[t + 1])]
                mat = mats[prim['material']] if 'material' in prim and prim['material'] < len(mats) else {}
                out.append({'positions': world, 'indices': idx, 'material': mat_params(mat)})
        for c in n.get('children', []):
            visit(c, m)
    root = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
    for s in js.get('scenes', [{'nodes': list(range(len(js.get('nodes', []))))}])[js.get('scene', 0):][:1]:
        for i in s.get('nodes', []):
            visit(i, root)
    return out


def mat_params(m):
    pbr = m.get('pbrMetallicRoughness', {})
    base = pbr.get('baseColorFactor', [0.8, 0.8, 0.8, 1.0])
    trans = (m.get('extensions', {}).get('KHR_materials_transmission', {}) or {}).get('transmissionFactor', 0.0)
    return {'base_color': [float(x) for x in base[:3]], 'metallic': float(pbr.get('metallicFactor', 0.0)), 'roughness': float(pbr.get('roughnessFactor', 1.0)),
            'spec_trans': float(trans), 'opacity': float(base[3]) if len(base) > 3 else 1.0}


# ---- the Mitsuba scene from the manifest ---------------------------------------------------------------------------

def hex_to_rgb(h, default=(0.8, 0.8, 0.8)):
    try:
        n = int(str(h)[1:7], 16)
    except ValueError:
        return list(default)

    def c(v):
        v /= 255.0
        return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4
    return [c((n >> 16) & 255), c((n >> 8) & 255), c(n & 255)]


def vsub(a, b):
    return [a[i] - b[i] for i in range(3)]


def build_scene_dict(m, meshes, width, height, samples, mi, ply_dir):
    """A Mitsuba scene dictionary.  `mi` is the mitsuba module (a stand-in in the tests); meshes come from meshes_from_glb() and are
    written as PLY files into ply_dir, which Mitsuba's `ply` plugin loads."""
    c = m['camera']
    pos, fwd, up = c['position'], c['forward'], c['up']
    stops = float((m.get('exposure') or {}).get('stops', 0.0))
    gain = 2.0 ** stops   # the picture's exposure compensation as a gain on every light
    d = {
        'type': 'scene',
        'integrator': {'type': 'path', 'max_depth': 8},
        'sensor': {
            'type': 'perspective', 'fov': float(c.get('fovY', 50.0)), 'fov_axis': 'y', 'near_clip': 0.05, 'far_clip': 20000.0,
            'to_world': mi.ScalarTransform4f.look_at(origin=pos, target=[pos[i] + fwd[i] for i in range(3)], up=up),
            'sampler': {'type': 'independent', 'sample_count': int(samples)},
            'film': {'type': 'hdrfilm', 'width': int(width), 'height': int(height), 'pixel_format': 'rgb', 'rfilter': {'type': 'gaussian'}},
        },
    }
    sky = m.get('sky') or {}
    sun = m.get('sun') or {}
    horizon = hex_to_rgb(sky.get('horizon', '#c4d6e8'))
    k = float(sky.get('intensity', 0.45)) * gain
    d['sky'] = {'type': 'constant', 'radiance': {'type': 'rgb', 'value': [x * k for x in horizon]}}
    if sun.get('on'):
        tint = hex_to_rgb(sun.get('tint', '#ffffff'), (1, 1, 1))
        e = float(sun.get('intensity', 3.2)) * gain
        d['sun'] = {'type': 'directional', 'direction': [-x for x in sun['dir']], 'irradiance': {'type': 'rgb', 'value': [x * e for x in tint]}}
    for i, L in enumerate(m.get('lamps') or []):
        col = L.get('color', [1, 1, 1])
        w = float(L.get('lumens', 0)) * 0.02 / (4 * math.pi) * gain   # candela in the render's own scale (looks.js lampCandela)
        if L.get('kind') == 'area':
            sx, sy = (L.get('size') or [0.5, 0.5])[:2]
            d['lamp%d' % i] = {'type': 'rectangle', 'to_world': mi.ScalarTransform4f.look_at(origin=L['p'], target=[L['p'][j] + L['dir'][j] for j in range(3)], up=[0, 0, 1]) @ mi.ScalarTransform4f.scale([sx / 2, sy / 2, 1]),
                               'emitter': {'type': 'area', 'radiance': {'type': 'rgb', 'value': [x * w * 4 / (sx * sy) for x in col]}}}
        elif L.get('kind') == 'spot':
            d['lamp%d' % i] = {'type': 'spot', 'to_world': mi.ScalarTransform4f.look_at(origin=L['p'], target=[L['p'][j] + L['dir'][j] for j in range(3)], up=[0, 0, 1]),
                               'cutoff_angle': float(L.get('angle', 90)) / 2.0, 'intensity': {'type': 'rgb', 'value': [x * w for x in col]}}
        else:
            d['lamp%d' % i] = {'type': 'point', 'position': L['p'], 'intensity': {'type': 'rgb', 'value': [x * w for x in col]}}
    for i, mesh in enumerate(meshes):
        p = mesh['material']
        bsdf = {'type': 'principled', 'base_color': {'type': 'rgb', 'value': p['base_color']}, 'metallic': p['metallic'], 'roughness': max(0.02, p['roughness']), 'spec_trans': p['spec_trans']}
        if p['opacity'] < 0.999:
            bsdf = {'type': 'mask', 'opacity': {'type': 'rgb', 'value': [p['opacity']] * 3}, 'material': bsdf}
        f = os.path.join(ply_dir, 'mesh%d.ply' % i)
        write_ply(f, mesh['positions'], mesh['indices'])
        d['mesh%d' % i] = {'type': 'ply', 'filename': f, 'bsdf': bsdf}
    if m.get('ground') and m['scene'].get('groundZ') is not None:
        z = m['scene']['groundZ']
        d['ground'] = {'type': 'rectangle', 'to_world': mi.ScalarTransform4f.translate([0, 0, z]) @ mi.ScalarTransform4f.scale([4000, 4000, 1]), 'bsdf': {'type': 'diffuse', 'reflectance': {'type': 'rgb', 'value': [0.6, 0.58, 0.52]}}}
    return d


def write_ply(path, positions, indices):
    """A binary little-endian PLY (vertices as floats, triangles as uchar count + uint indices): Mitsuba's own `ply` mesh reads it."""
    head = ('ply\nformat binary_little_endian 1.0\nelement vertex %d\nproperty float x\nproperty float y\nproperty float z\n'
            'element face %d\nproperty list uchar uint vertex_indices\nend_header\n' % (len(positions), len(indices) // 3)).encode('ascii')
    body = b''.join(struct.pack('<3f', *p) for p in positions) + b''.join(struct.pack('<B3I', 3, indices[t], indices[t + 1], indices[t + 2]) for t in range(0, len(indices) - 2, 3))
    with open(path, 'wb') as f:
        f.write(head + body)


def render(manifest_path, out_dir, width, height, samples):
    folder = os.path.dirname(os.path.abspath(manifest_path))
    with open(manifest_path, 'r', encoding='utf-8') as f:
        m = json.load(f)
    if m.get('format') != 'cadcraft-render-1':
        fail('bad_manifest')
    glb = os.path.join(folder, 'scene.glb')
    if not os.path.isfile(glb):
        fail('no_glb')
    say('CCPROGRESS 0.05')
    js, binary = read_glb(glb)
    meshes = meshes_from_glb(js, binary)
    if not meshes:
        fail('empty_scene')
    try:
        import mitsuba as mi
    except ImportError:
        fail('mitsuba_missing')
    try:
        mi.set_variant('llvm_ad_rgb')
    except Exception:  # noqa: BLE001 - no LLVM: the scalar variant
        mi.set_variant('scalar_rgb')
    say('CCPROGRESS 0.1')
    d = build_scene_dict(m, meshes, width, height, samples, mi, folder)
    say('CCINFO lamps=%d sun=%d' % (len(m.get('lamps') or []), 1 if (m.get('sun') or {}).get('on') else 0))   # what was made, for the cross-engine check (RE.8)
    scene = mi.load_dict(d)
    say('CCPROGRESS 0.15')
    total, done, chunk = int(samples), 0, max(1, int(samples) // 8)
    acc = None
    while done < total:
        n = min(chunk, total - done)
        img = mi.render(scene, spp=n, seed=done)
        acc = img * n if acc is None else acc + img * n
        done += n
        say('CCPROGRESS %.4f' % (0.15 + 0.8 * done / total))
    os.makedirs(out_dir, exist_ok=True)
    path = os.path.join(out_dir, 'result.png')
    mi.util.write_bitmap(path, acc / total)
    if not os.path.isfile(path):
        fail('no_picture')
    say('CCPROGRESS 1')
    say('CCRESULT out/result.png')


if __name__ == '__main__':
    if len(sys.argv) != 6:
        fail('bad_job')
    try:
        render(sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4]), int(sys.argv[5]))
    except SystemExit:
        raise
    except Exception as e:  # noqa: BLE001
        say('CCERROR script_failed')
        say(type(e).__name__ + ': ' + str(e)[:300])
        raise SystemExit(3)
