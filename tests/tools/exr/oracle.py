# SPDX-License-Identifier: Apache-2.0
"""
oracle.py — the second EXR reader/writer for tools/exr/test.mjs: OpenEXR's own Python bindings (BSD-3), run from a venv
outside every repo (default /var/www/CADCRAFT/oracles/exr-venv; `python3 -m venv … && …/pip install OpenEXR numpy opencv-python-headless`).
A test oracle only: never shipped, never imported by app code.

  python -I oracle.py dump <file.exr> <outdir>     → <outdir>/meta.json + p<part>_<n>.bin (float32 or uint32, row-major)
  python -I oracle.py write <spec.json>            → writes spec["out"] from raw channel files (see test.mjs)
  python -I oracle.py hdr-read <file.hdr> <out.f32> → RGB float32 rows top-down (OpenCV, Apache-2.0); prints {width, height}
  python -I oracle.py hdr-write <in.f32> <w> <h> <out.hdr>
"""
import json
import os
import sys

import numpy as np
import OpenEXR

COMP = {
    'none': OpenEXR.NO_COMPRESSION, 'rle': OpenEXR.RLE_COMPRESSION, 'zips': OpenEXR.ZIPS_COMPRESSION,
    'zip': OpenEXR.ZIP_COMPRESSION, 'piz': OpenEXR.PIZ_COMPRESSION, 'pxr24': OpenEXR.PXR24_COMPRESSION,
    'b44': OpenEXR.B44_COMPRESSION, 'dwaa': OpenEXR.DWAA_COMPRESSION,
}


def dump(path, out):
    os.makedirs(out, exist_ok=True)
    f = OpenEXR.File(path, separate_channels=True)
    parts = []
    for pi, p in enumerate(f.parts):
        chans = []
        for ci, (name, c) in enumerate(sorted(p.channels.items(), key=lambda kv: kv[0].encode('utf-8'))):
            px = c.pixels
            if px.dtype == np.float16:
                arr, dt = px.astype(np.float32), 'half'
            elif px.dtype == np.float32:
                arr, dt = px, 'float'
            else:
                arr, dt = px.astype(np.uint32), 'uint'
            fn = 'p%d_%d.bin' % (pi, ci)
            np.ascontiguousarray(arr).tofile(os.path.join(out, fn))
            chans.append({'name': name, 'type': dt, 'shape': list(px.shape), 'file': fn,
                          'xSampling': c.xSampling, 'ySampling': c.ySampling})
        dw = p.header.get('dataWindow')
        parts.append({'name': p.name() if hasattr(p, 'name') else None, 'channels': chans,
                      'dataWindow': [int(x) for x in np.concatenate(dw)] if dw is not None else None})
    with open(os.path.join(out, 'meta.json'), 'w') as fh:
        json.dump({'parts': parts}, fh)


def write(spec_path):
    spec = json.load(open(spec_path))
    h, w = spec['height'], spec['width']
    arrays = {}
    for c in spec['channels']:
        raw = np.fromfile(c['file'], dtype=np.uint32 if c['type'] == 'uint' else np.float32).reshape(h, w)
        arrays[c['name']] = raw.astype(np.float16) if c['type'] == 'half' else raw
    chans = dict(arrays)
    header = {'compression': COMP[spec['compression']]}
    if spec.get('tiles'):
        header['type'] = OpenEXR.tiledimage
        t = OpenEXR.TileDescription()
        t.xSize, t.ySize = spec['tiles'][0], spec['tiles'][1]
        t.mode = OpenEXR.MIPMAP_LEVELS if spec.get('mipmap') else OpenEXR.ONE_LEVEL
        t.roundingMode = OpenEXR.ROUND_DOWN
        header['tiles'] = t
    else:
        header['type'] = OpenEXR.scanlineimage
    if spec.get('lineOrder') == 'decreasing':
        header['lineOrder'] = OpenEXR.DECREASING_Y
    if spec.get('origin'):
        ox, oy = spec['origin']
        header['dataWindow'] = (np.array([ox, oy], dtype=np.int32), np.array([ox + w - 1, oy + h - 1], dtype=np.int32))
        header['displayWindow'] = header['dataWindow']
    if spec.get('parts'):
        parts = [OpenEXR.Part(header, chans, name=spec['parts'][0])]
        for nm in spec['parts'][1:]:
            parts.append(OpenEXR.Part(dict(header), {k: (v * 2).astype(v.dtype) for k, v in arrays.items()}, name=nm))
        OpenEXR.File(parts).write(spec['out'])
    else:
        OpenEXR.File(header, chans).write(spec['out'])


def hdr_read(path, out):
    import cv2
    img = cv2.imread(path, cv2.IMREAD_UNCHANGED)
    rgb = np.ascontiguousarray(img[:, :, ::-1].astype(np.float32))
    rgb.tofile(out)
    print(json.dumps({'width': int(rgb.shape[1]), 'height': int(rgb.shape[0])}))


def hdr_write(raw, w, h, out):
    import cv2
    rgb = np.fromfile(raw, dtype=np.float32).reshape(int(h), int(w), 3)
    cv2.imwrite(out, np.ascontiguousarray(rgb[:, :, ::-1]))


if __name__ == '__main__':
    if sys.argv[1] == 'hdr-read':
        hdr_read(sys.argv[2], sys.argv[3])
    elif sys.argv[1] == 'hdr-write':
        hdr_write(*sys.argv[2:6])
    elif sys.argv[1] == 'dump':
        dump(sys.argv[2], sys.argv[3])
    elif sys.argv[1] == 'write':
        write(sys.argv[2])
    else:
        sys.exit('usage: oracle.py dump|write …')
