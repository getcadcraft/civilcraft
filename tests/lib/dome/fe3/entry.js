/* SPDX-License-Identifier: Apache-2.0 */
/**
 * entry.js: an entry's tunnel and flat front wall as shell elements of the shell analysis (0.12.1 DOME.13, lane fe3-mesh). Host-free, millimetres.
 *
 * An entry (openings.js: an opening with `entry` > 0 and no sill) is a tunnel of the opening's outline standing out from the dome along the opening's axis to a FLAT front wall. Its concrete
 * walls are `entryThick` (else the dome's base thickness) thick. In the shell model:
 *   - the dome has a hole of the outline pushed out by half the wall thickness (mesh.js uses `entryBand` with T / 2 as the cut), so the dome's cut edge is on the tunnel's mid-surface;
 *   - the TUNNEL is a grid over (path along the outline pushed out by T / 2, distance along the axis): from the dome's mid-surface (the ray root of each path point) to the front wall's mid-plane
 *     (L0 - T / 2, L0 = rRef + entry); its back row is tied to the dome's cut edge;
 *   - the FRONT WALL is a flat plate in that mid-plane, cut to the same outline; the door or window of the entry (`fill` 'door' | 'window', openings.js `FILL_START` sizes) is a rectangular hole
 *     in it; its outer boundary is tied to the tunnel's front row;
 *   - the feet (z = 0) of the tunnel and the front wall are base nodes, so the strip footing under them (builder: "a strip footing under the two side walls and the front wall") is the same edge beam
 *     as the dome's stem wall's when the base is `ring`.
 * The foam and the membrane are not in the model (see beam.js header). Not modelled: the arched door's spandrels in the front wall (it carries a rectangular hole of the door's full height).
 */
import { frameOf, profile, outlinePath, outlineValue, rayRoot, FILL_START } from '../openings.js';
import { gridMesh } from './gridmesh.js';

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
export const TAG = { none: 0, back: 1, front: 2, plate: 3 };

/** The wall thickness of an entry (mm). */
export const entryThickness = (d, o) => (o.entryThick > 0 ? o.entryThick : d.shell + d.thicken);

/**
 * Append the entry's nodes and facets. ctx = { d, units, h0, hmax, ref }, o = the placed opening, nodes = the mesh's growing arrays (X, XF, th, kind, opening, unit, part, u, s, tag, foot, entry),
 * tris / triInfo as in mesh.js. → { ok, why?, nodes (count), tunnel: { path, rows }, plate (count) }.
 */
export function entryPieces(ctx, o, ko, nodes, tris, triInfo) {
  const { d, units, h0, hmax } = ctx, main = units[0], f = frameOf(main, o), pr = profile(o), tb0 = d.shell + d.thicken, T = entryThickness(d, o), off = T / 2, L0 = o.rRef + o.entry, Lw = L0 - off;
  const ho = Math.max(h0 / ctx.ref, clamp(Math.min(o.width, o.head) / 8, h0, hmax) / ctx.ref), hT = clamp(1.3 * ho, 60, 700);
  const zTopApprox = outlinePath(pr, off, 2, 4).zTop, w = pr.hw + off;
  const ns = clamp(Math.ceil(zTopApprox / hT), 4, 60), na = clamp(Math.ceil((pr.arched ? Math.PI * pr.R * 0.7 : 2 * w) / hT), 6, 90);
  const path = outlinePath(pr, off, ns, na), P = path.path, J = P.length - 1;
  const midDepth = (z) => d.foam + (d.shell + d.thicken * (1 - clamp((z - main.hs) / main.H, 0, 1))) / 2;
  const l0 = P.map(([t, z]) => rayRoot(main, f, t, z, midDepth(z)));
  if (l0.some((v) => v === null || !(v < Lw - 1))) return { ok: false, why: 'roots' };
  const at = (l, t, z) => [f.cx + l * f.ex + t * f.nx, f.cy + l * f.ey + t * f.ny, z];
  const zA = path.zTop / 2, outward = (t, z) => { const a = t, b = z - zA, l = Math.hypot(a, b) || 1; return [(a / l), (b / l)]; };
  const base = nodes.X.length / 3;
  const push = (p, xf, tag, kind, foot) => { nodes.X.push(...p); nodes.XF.push(...xf); nodes.th.push(T); nodes.kind.push(kind); nodes.opening.push(-1); nodes.unit.push(0); nodes.part.push(2); nodes.u.push(0); nodes.s.push(0); nodes.tag.push(tag); nodes.foot.push(foot); nodes.entry.push(ko); return nodes.X.length / 3 - 1; };
  // ---- the tunnel: (path point j, step k) ; the back row k = 0 on the dome, the front row k = nS at the front wall's mid-plane
  const nS = clamp(Math.ceil((Lw - Math.min(...l0)) / hT), 2, 50), id = (j, k) => base + j * (nS + 1) + k;
  for (let j = 0; j <= J; j++) {
    const [t, z] = P[j], [ot, oz] = outward(t, z);
    for (let k = 0; k <= nS; k++) {
      const l = l0[j] + (k / nS) * (Lw - l0[j]), p = at(l, t, z), xf = [p[0] + off * ot * f.nx, p[1] + off * ot * f.ny, p[2] + off * oz];
      const foot = z < 1e-6;
      push(p, xf, k === 0 ? TAG.back : k === nS ? TAG.front : TAG.none, foot && k > 0 ? 1 : 0, foot ? 1 : 0);
    }
  }
  let nt = 0;
  for (let j = 0; j < J; j++) for (let k = 0; k < nS; k++) { const a = id(j, k), b = id(j + 1, k), c = id(j + 1, k + 1), e = id(j, k + 1); tris.push(a, b, c, a, c, e); triInfo.push(4, 4); nt += 2; }
  // ---- the front wall: a plate in the plane l = Lw over (t, z), cut to the outline pushed out by T / 2 (the plate's keep value is -outlineValue), minus the door or window
  const margin = 0.6 * hT, tMin = -(w + margin), tMax = w + margin, zRange = path.zTop + margin;
  let hole = null;
  if (o.fill === 'door' || o.fill === 'window') {
    const fw = o.fillWidth > 0 ? o.fillWidth : o.fill === 'window' ? Math.max(300, Math.min(FILL_START.window, 2 * pr.hw - 400)) : Math.min(FILL_START.door, 2 * pr.hw - FILL_START.doorMargin);
    const sillF = o.fill === 'window' ? Math.max(0, Math.min(FILL_START.windowSill, path.zTop - 300 - 150)) : 0;
    const fh = Math.max(300, Math.min(o.fillHeight > 0 ? o.fillHeight : o.fill === 'window' ? FILL_START.windowHigh : FILL_START.doorHigh, path.zTop - sillF - 100)), fwC = Math.min(fw, 2 * pr.hw - 100);
    hole = { hw: fwC / 2, z0: sillF, z1: sillF + fh };
  }
  const holeVal = hole ? (t, z) => Math.max(Math.abs(t) - hole.hw, hole.z0 - z, z - hole.z1) : null;   // negative inside the hole
  const keep = (u, v) => { const t = tMin + u * (tMax - tMin) * 1.02, z = v * zRange; const out = -outlineValue(pr, off, t, z); return holeVal ? Math.min(out, holeVal(t, z)) : out; };
  const cols = new Set([tMin, tMax, -w, w]); for (let t = -w; t < w; t += hT) cols.add(t); if (hole) { cols.add(-hole.hw); cols.add(hole.hw); }
  const rws = new Set([0, zRange, path.zTop]); for (let z = 0; z < path.zTop; z += hT) rws.add(z); if (hole) { rws.add(hole.z0); rws.add(hole.z1); }
  const dedupe = (a) => a.sort((p, q) => p - q).filter((v, i, arr) => i === 0 || v - arr[i - 1] > 1e-6 * hT + 1e-9);
  const cl = dedupe([...cols]), rw = dedupe([...rws]);
  const nodesU = cl.map((t) => (t - tMin) / ((tMax - tMin) * 1.02)).concat([1]), rows = rw.map((z) => z / zRange);
  const G = gridMesh(nodesU, rows, keep, (u, v) => at(Lw, tMin + u * (tMax - tMin) * 1.02, v * zRange));
  // boundary edges of the plate, to tell the outer boundary (tied to the tunnel's front row) from the door's hole and the foot row
  const ek = (a, b) => (a < b ? a * 4294967296 + b : b * 4294967296 + a), em = new Map();
  for (let e = 0; e < G.tris.length / 3; e++) for (let k = 0; k < 3; k++) { const a = G.tris[3 * e + k], b = G.tris[3 * e + (k + 1) % 3], key = ek(a, b); em.set(key, (em.get(key) || 0) + 1); }
  const onB = new Uint8Array(G.n); for (const [key, c] of em) if (c === 1) { onB[Math.floor(key / 4294967296)] = 1; onB[key % 4294967296] = 1; }
  const pbase = nodes.X.length / 3;
  for (let m = 0; m < G.n; m++) {
    const p = [G.pos[3 * m], G.pos[3 * m + 1], G.pos[3 * m + 2]], q = { t: (p[0] - f.cx) * f.nx + (p[1] - f.cy) * f.ny, z: p[2] };
    const xf = [p[0] + off * f.ex, p[1] + off * f.ey, p[2]], tol = 1e-3 * hT + 0.5;
    const outer = onB[m] && Math.abs(outlineValue(pr, off, q.t, q.z)) < tol, foot = p[2] < 1e-6;
    // an outer-boundary node is a slave of the tunnel's front row (tag plate), a foot-row node elsewhere is held (base)
    push(p, xf, outer ? TAG.plate : TAG.none, !outer && foot ? 1 : 0, foot ? 1 : 0);
  }
  for (let k = 0; k < G.tris.length; k += 3) { tris.push(pbase + G.tris[k], pbase + G.tris[k + 1], pbase + G.tris[k + 2]); triInfo.push(4); }
  return { ok: true, nodes: nodes.X.length / 3 - base, tunnelFacets: nt, plateFacets: G.tris.length / 3, rows: nS + 1, path: J + 1, hole: hole ? { width: 2 * hole.hw, height: hole.z1 - hole.z0 } : null, T };
}
