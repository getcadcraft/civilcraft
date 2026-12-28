/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — every word a person reads comes from the add-on (api.t). */
/**
 * civilcraft-analysis.js — the reading and drawing part of api.civil that an add-on needs to check a design (add-on API 1.6). DOM-free.
 *   vehicles() → the app's own design vehicles (placeholder sizes, swept.js)      sweep(vehicle, path) → { wheels, corners, loops, problems, maxSteer }
 *   addSwept(label, name, vehicle, path) → id     the path as a construction line and a swept path on it
 *   addLines(label, [{ name, pts, closed }]) → ids            construction feature lines (one undo step)
 *   groundZ(x, y) → the existing ground there, or null
 *   analysis(corridor) → { units, plan, ring [{x,y,z}], surface { area2d, area3d, minZ, maxZ } | null, problems, lows [{x,y,z}],
 *                          lines { role: length }, layers [{ name, material, volume, planArea, t }], earth { cut, fill, area } | null }
 */
import { VEHICLES, cleanVehicle, simulate, envelope, cleanSwept } from '../swept.js';
import { cleanFeature } from '../featureline.js';

const fin = (v) => typeof v === 'number' && Number.isFinite(v);

/** Inside the surface: a vertex lower than every neighbor, where water would stand. */
function lowPoints(S, tol) {
  const near = new Map(), edges = new Map();
  for (let i = 0; i < S.tris.length; i += 3) for (let k = 0; k < 3; k++) {
    const a = S.tris[i + k], b = S.tris[i + ((k + 1) % 3)], key = a < b ? a + ':' + b : b + ':' + a;
    edges.set(key, (edges.get(key) || 0) + 1);
    for (const [p, q] of [[a, b], [b, a]]) { if (!near.has(p)) near.set(p, new Set()); near.get(p).add(q); }
  }
  const border = new Set();
  for (const [key, n] of edges) if (n === 1) for (const v of key.split(':')) border.add(Number(v));
  const out = [];
  for (const [v, set] of near) if (!border.has(v) && [...set].every((q) => S.Z[q] > S.Z[v] + tol)) out.push({ x: S.X[v] + S.ox, y: S.Y[v] + S.oy, z: S.Z[v] });
  return out;
}

export function analysisApi(host, P, group) {
  const units = () => (P().state.units === 'm' ? 'm' : 'ft');
  const addLine = (s, p, name, pts, closed) => {
    const f = cleanFeature({ id: 'f1', name, closed, use: 'off', construction: true, pts: pts.map((q) => ({ x: q.x, y: q.y, z: fin(q.z) ? q.z : 0 })) });
    if (!f) return null;
    f.id = p.nextId('f'); (s.features ||= []).push(f); return f.id;
  };
  return {
    vehicles: () => VEHICLES(units()),
    sweep(vehicle, path) {
      const v = cleanVehicle(vehicle, units());
      if (!v) return null;
      const sim = simulate(v, path), env = sim.frames.length ? envelope(sim, v) : { loops: [] };
      return { wheels: sim.wheels, corners: sim.corners, loops: env.loops, problems: sim.problems, maxSteer: sim.maxSteer };
    },
    addSwept(label, name, vehicle, path) {
      let id = null;
      const p = P();
      p.change(String(label), (s) => {
        const line = addLine(s, p, String(name), path, false), rec = line && cleanSwept({ name, vehicle, mode: 'forward', from: { kind: 'feature', id: line } }, units());
        if (!rec) return;
        rec.id = p.nextId('w'); (s.swept ||= []).push(rec); id = rec.id;
      });
      return id;
    },
    addLines(label, list) {
      const p = P(), ids = [];
      p.change(String(label), (s) => { for (const q of list) { const id = addLine(s, p, String(q.name), q.pts, q.closed === true); if (id) ids.push(id); } });
      return ids;
    },
    groundZ(x, y) { const z = P().eg().surface?.elevationAt(x, y); return fin(z) ? z : null; },
    analysis(id) {
      const p = P(), g = group(id);
      if (!g) return null;
      const made = g.def.made || {}, B = p.groupBuilt(g), S = B.surface, lines = {};
      for (const [role, oid] of Object.entries(made)) {
        if (/^(oa|rt)/.test(oid)) { const r = p.lineRef(oid); if (r?.ok) lines[role] = r.end - r.start; }
      }
      const tt = made.template ? p.terrainResults().find((r) => r.id === made.template) : null;
      let earth = null;
      const eg = S && p.eg().surface;
      if (eg) {
        const b = S.bounds, cell = Math.max(units() === 'm' ? 0.5 : 2, Math.sqrt(((b.maxX - b.minX) * (b.maxY - b.minY)) / 40000));
        let cut = 0, fill = 0, area = 0;
        for (let x = b.minX + cell / 2; x < b.maxX; x += cell) for (let y = b.minY + cell / 2; y < b.maxY; y += cell) {
          const z = S.elevationAt(x, y), z0 = z === null || z === undefined ? null : eg.elevationAt(x, y);
          if (!fin(z) || !fin(z0)) continue;
          const d = (z - z0) * cell * cell; area += cell * cell; if (d > 0) fill += d; else cut -= d;
        }
        if (area) earth = { cut, fill, area };
      }
      return { units: units(), plan: g.plan === true, ring: B.outer || p.ixParts(g).extra.find((f) => f.name === g.name && f.closed)?.pts || null,
        surface: S ? { area2d: B.stats.area2d, area3d: B.stats.area3d, minZ: B.stats.minZ, maxZ: B.stats.maxZ } : null, problems: B.problems || [],
        lows: S ? lowPoints(S, units() === 'm' ? 0.001 : 0.003) : [], lines, layers: tt?.q?.ok ? tt.q.layers.map((l) => ({ name: l.name, material: l.material, volume: l.volume, planArea: l.planArea, t: l.t })) : [], earth };
    },
  };
}
