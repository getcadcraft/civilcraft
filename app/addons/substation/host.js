/* SPDX-License-Identifier: Apache-2.0 */
/**
 * host.js — the Lightning, earthing and busbars adapter for CivilCraft (copied from tools/substation/src/substation/hosts/civilcraft.js by
 * tools/substation/sync.mjs). 0.12 EC.13.2. Read-only: it reads the open project's existing-ground surface so the line-routing tool can take its cost
 * from the slope of the ground, and writes nothing into the project. Without a surface the routing tool still works from the typed zones, and the other
 * folds (earthing, busbars, soil, risk, tower statics, the 3-D layout) need no project at all. No 3-D model in CivilCraft: the lightning sphere is
 * rolled over a typed box or over the 3-D layout fold, as in CadCraft.
 */
export function makeHost(api) {
  const surface = () => {
    try { const cc = window.civilcraft, p = cc && cc.project, s = p && typeof p.eg === 'function' ? p.eg().surface : null; return s && typeof s.elevationAt === 'function' ? s : null; } catch { return null; }
  };
  return {
    id: 'civilcraft', notes: [api.t('substation.civil.note')], actions: [],
    /** { minX, minY, maxX, maxY, z(x, y) → number | null } of the existing ground, in project units; null when there is none. */
    terrain: () => {
      const s = surface(); if (!s) return null;
      let b = null; try { b = s.bounds; } catch { b = null; }
      if (!b || !(b.maxX > b.minX) || !(b.maxY > b.minY)) return null;
      return { minX: b.minX, minY: b.minY, maxX: b.maxX, maxY: b.maxY, z: (x, y) => { const z = s.elevationAt(x, y, 1e-6); return Number.isFinite(z) ? z : null; } };
    },
  };
}
