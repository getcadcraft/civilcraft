/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — parse-failure diagnostics of a file-format reader: technical English that names the format's own fields and limits (0.14 fixup 2026-12-12, flagged for the owner) */
/**
 * read-unity.js — Unity asset packages (.unitypackage; CVT.3). A gzip-compressed tar: one folder per asset named by its GUID, holding
 * `asset` (the file's bytes), `asset.meta`, `pathname` (the path inside the project) and often `preview.png`. This lists the assets;
 * the app opens the model files among them (FBX, OBJ, glTF / GLB, Collada, 3ds, Blender) with its own readers.
 *   unpackUnity(bytes) → async { assets: [{ path, bytes }], models: [{ path, bytes }], others: n, textures: [{ path, bytes }] }
 */
import { u8, inflate, isGzip, bad, LIMITS } from './core.js';

const MODEL = /\.(fbx|obj|dae|glb|gltf|3ds|blend|stl|ply|off|wrl|x3d)$/i, TEX = /\.(png|jpe?g|tga|bmp|gif|tif?f)$/i;
export async function unpackUnity(input) {
  let b = u8(input); if (!isGzip(b)) throw bad('Unity package', 'it is not a gzip-compressed tar');
  b = u8(await inflate(b, 'gzip'));
  const dec = new TextDecoder(); const folders = new Map(); let o = 0;
  while (o + 512 <= b.length) {
    const h = b.subarray(o, o + 512); if (h.every((x) => x === 0)) break;
    let nameEnd = 0; while (nameEnd < 100 && h[nameEnd]) nameEnd++; const name = dec.decode(h.subarray(0, nameEnd));
    const sz = parseInt(dec.decode(h.subarray(124, 136)).replace(/\0.*$/, '').trim() || '0', 8); const type = String.fromCharCode(h[156] || 48);
    if (!(sz >= 0) || sz > LIMITS.bytes) throw bad('Unity package', 'a tar entry has an impossible size');
    const data = b.subarray(o + 512, o + 512 + sz); o += 512 + Math.ceil(sz / 512) * 512;
    if (type !== '0' && type !== '\0') continue;
    const m = /^(?:\.\/)?([^/]+)\/(asset|pathname)$/.exec(name); if (!m) continue;
    const f = folders.get(m[1]) || {}; f[m[2]] = data; folders.set(m[1], f);
  }
  const assets = [], models = [], textures = []; let others = 0;
  for (const f of folders.values()) {
    if (!f.asset || !f.pathname) continue; const path = dec.decode(f.pathname).split('\n')[0].trim(); const a = { path, bytes: f.asset };
    assets.push(a); if (MODEL.test(path)) models.push(a); else if (TEX.test(path)) textures.push(a); else others++;
  }
  if (!assets.length) throw bad('Unity package', 'it holds no assets');
  return { assets, models, textures, others };
}
