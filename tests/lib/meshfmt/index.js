/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — parse-failure diagnostics of a file-format reader: technical English that names the format's own fields and limits (0.14 fixup 2026-12-12, flagged for the owner) */
/**
 * index.js — one door to the mesh / scene readers (CVT.3 lane B). `readMeshFormat(name, bytes)` → scene (see core.js).
 * `MESH_EXTS` lists the extensions this module reads; each reader loads on first use.
 */
export { measure } from './core.js';
const READERS = {
  '3ds': () => import('./read-3ds.js').then((m) => m.read3ds),
  off: () => import('./read-off.js').then((m) => m.readOff),
  amf: () => import('./read-amf.js').then((m) => m.readAmf),
  wrl: () => import('./read-vrml.js').then((m) => m.readVrml),
  wrz: () => import('./read-vrml.js').then((m) => m.readVrml),
  x3d: () => import('./read-vrml.js').then((m) => m.readX3d),
  vtk: () => import('./read-vtk.js').then((m) => m.readVtk),
  vtu: () => import('./read-vtk.js').then((m) => m.readVtk),
  vtp: () => import('./read-vtk.js').then((m) => m.readVtk),
  splat: () => import('./read-splat.js').then((m) => m.readSplat),
  blend: () => import('./read-blend.js').then((m) => m.readBlend),
  scad: () => import('./read-scad.js').then((m) => m.readScad),
  csg: () => import('./read-scad.js').then((m) => m.readScad),   // 0.16 MW.1195: the same language, the files a script program saves its tree in
  u3d: () => import('./read-u3d.js').then((m) => m.readU3d),
  pdf: () => import('./read-pdf3d.js').then((m) => m.readPdf3d),
  spz: () => import('./read-splat.js').then((m) => m.readSpz),
  prisma: () => import('./read-prisma.js').then((m) => m.readPrisma),
  rlf: () => import('./read-rlf.js').then((m) => m.readRlf),
  b3d: () => import('./read-b3d.js').then((m) => m.readB3d),
  ksplat: () => import('./read-splat.js').then((m) => m.readKsplat),
};
export const MESH_EXTS = Object.keys(READERS);
export const extOf = (name) => { const m = /\.([a-z0-9_]+)(?:\.gz)?$/i.exec(String(name)); return m ? m[1].toLowerCase() : ''; };
export async function readMeshFormat(name, bytes, opts = {}) {
  const ext = extOf(name); const load = READERS[ext];
  if (!load) throw new Error('Not a mesh format this module reads: ' + ext);
  return (await load())(bytes, opts);
}
