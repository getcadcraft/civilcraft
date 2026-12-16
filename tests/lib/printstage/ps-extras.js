/* SPDX-License-Identifier: Apache-2.0 */
/**
 * ps-extras.js — vase mode, pauses at a height and stronger regions (MW.647): what the card keeps, plate by plate, and what the
 * slicer and the 3MF get from it. No DOM apart from the canvas the panel passes to the plan view; millimetres, Z up.
 *
 *   cleanExtras(any) → { vase, pauses: [mm], regions: [box | body] }
 *     box:  { kind: 'box', x, y (middle), z (bottom), w, d, h, walls, infill }      body: { kind: 'body', id, walls, infill }
 *   boxTris(box) → 12 triangles                  regionBox(box) → { min, max }
 *   prepare(tris, extras, objects, objectTris) → { tris (printed), regions: [{ walls, infill, name, min, max } | { walls, infill, name, tris }], gone }
 *     a body that marks a region is taken out of what prints
 *   planView(ctx, { bed, width, height, objects, regions, current, ink, accent }) → { toBed(px, py), hit(px, py) → { i, mode } | null }
 *     the bed from above with the region boxes and their grips (corners size, inside moves)
 *   dragBox(start box, mode, dx, dy, bed) → box
 */
export const MIN_SIZE = 1;
const num = (v, lo, hi, d) => { const n = Number(v); return v !== '' && v !== null && Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
const r2 = (v) => Math.round(v * 100) / 100;

export function cleanExtras(x) {
  const o = x && typeof x === 'object' ? x : {};
  const pauses = [...new Set((Array.isArray(o.pauses) ? o.pauses : []).map(Number).filter((n) => Number.isFinite(n) && n > 0 && n <= 2000).map((n) => Math.round(n * 1000) / 1000))].sort((a, b) => a - b).slice(0, 20);
  const regions = [];
  for (const r of Array.isArray(o.regions) ? o.regions : []) {
    if (!r || typeof r !== 'object' || regions.length >= 8) continue;
    const walls = Math.round(num(r.walls, 1, 20, 4)), infill = num(r.infill, 0, 100, 40);
    if (r.kind === 'body') { if (r.id !== undefined && r.id !== null) regions.push({ kind: 'body', id: r.id, walls, infill }); continue; }
    regions.push({ kind: 'box', x: num(r.x, -5000, 5000, 0), y: num(r.y, -5000, 5000, 0), z: num(r.z, 0, 2000, 0), w: num(r.w, MIN_SIZE, 2000, 20), d: num(r.d, MIN_SIZE, 2000, 20), h: num(r.h, 0.1, 2000, 10), walls, infill });
  }
  return { vase: o.vase === true, pauses, regions };
}

export const regionBox = (b) => ({ min: [b.x - b.w / 2, b.y - b.d / 2, b.z], max: [b.x + b.w / 2, b.y + b.d / 2, b.z + b.h] });

export function boxTris(b) {
  const { min: a, max: c } = regionBox(b), v = [];
  for (const z of [a[2], c[2]]) v.push([a[0], a[1], z], [c[0], a[1], z], [c[0], c[1], z], [a[0], c[1], z]);
  const F = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7], out = [];
  for (let i = 0; i < F.length; i += 3) out.push([v[F[i]], v[F[i + 1]], v[F[i + 2]]]);
  return out;
}

const key = (t) => t.map((p) => Math.round(p[0] * 1000) + ',' + Math.round(p[1] * 1000) + ',' + Math.round(p[2] * 1000)).sort().join(';');

export function prepare(tris, extras, objects, objectTris) {
  const out = { tris, regions: [], gone: 0 }, taken = new Map();
  for (const r of cleanExtras(extras).regions) {
    if (r.kind === 'box') { out.regions.push({ walls: r.walls, infill: r.infill, name: 'region', ...regionBox(r) }); continue; }
    const o = objects.find((x) => String(x.id) === String(r.id)), own = o ? objectTris(o.id) : [];
    if (!own.length) { out.gone++; continue; }
    for (const t of own) { const k = key(t); taken.set(k, (taken.get(k) || 0) + 1); }
    out.regions.push({ walls: r.walls, infill: r.infill, name: o.name, tris: own });
  }
  if (taken.size) out.tris = tris.filter((t) => { const k = key(t), n = taken.get(k); if (!n) return true; taken.set(k, n - 1); return false; });
  return out;
}

const GRIP = 7;
export function planView(ctx, { bed, width, height, objects = [], regions = [], current = 0, ink = '#223', accent = '#d9822b' }) {
  const [bx, by] = bed, pad = 8, k = Math.min((width - 2 * pad) / bx, (height - 2 * pad) / by);
  const X = (v) => pad + v * k, Y = (v) => height - pad - v * k;   // Y up, like the bed
  const rect = (min, max) => [X(min[0]), Y(max[1]), (max[0] - min[0]) * k, (max[1] - min[1]) * k];
  ctx.clearRect(0, 0, width, height);
  ctx.strokeStyle = ink; ctx.lineWidth = 1; ctx.globalAlpha = 0.5; ctx.setLineDash([4, 3]); ctx.strokeRect(...rect([0, 0], [bx, by])); ctx.setLineDash([]);
  ctx.globalAlpha = 0.12; ctx.fillStyle = ink; for (const o of objects) ctx.fillRect(...rect(o.min, o.max));
  ctx.globalAlpha = 0.7; for (const o of objects) ctx.strokeRect(...rect(o.min, o.max));
  const boxes = regions.map((r, i) => ({ r, i })).filter((q) => q.r.kind === 'box');
  for (const { r, i } of boxes) {
    const b = regionBox(r), at = rect(b.min, b.max);
    ctx.globalAlpha = 0.2; ctx.fillStyle = accent; ctx.fillRect(...at);
    ctx.globalAlpha = 1; ctx.strokeStyle = accent; ctx.lineWidth = i === current ? 2.5 : 1.5; ctx.strokeRect(...at);
    ctx.fillStyle = accent; for (const [cx, cy] of [[b.min[0], b.min[1]], [b.max[0], b.min[1]], [b.max[0], b.max[1]], [b.min[0], b.max[1]]]) ctx.fillRect(X(cx) - GRIP / 2, Y(cy) - GRIP / 2, GRIP, GRIP);
  }
  ctx.globalAlpha = 1;
  return {
    scale: k,
    hit(px, py) {
      // the current box first, then the newest
      const order = boxes.slice().sort((a, b) => (a.i === current ? -1 : b.i === current ? 1 : b.i - a.i));
      for (const { r, i } of order) {
        const b = regionBox(r);
        for (const [cx, cy, mode] of [[b.min[0], b.min[1], 'sw'], [b.max[0], b.min[1], 'se'], [b.max[0], b.max[1], 'ne'], [b.min[0], b.max[1], 'nw']]) if (Math.abs(px - X(cx)) <= GRIP && Math.abs(py - Y(cy)) <= GRIP) return { i, mode };
        if (px >= X(b.min[0]) && px <= X(b.max[0]) && py >= Y(b.max[1]) && py <= Y(b.min[1])) return { i, mode: 'move' };
      }
      return null;
    },
  };
}

export function dragBox(start, mode, dx, dy, bed) {
  const b = { ...start };
  if (mode === 'move') { b.x = r2(Math.min(bed[0], Math.max(0, start.x + dx))); b.y = r2(Math.min(bed[1], Math.max(0, start.y + dy))); return b; }
  let { min, max } = regionBox(start);
  min = min.slice(); max = max.slice();
  if (mode[1] === 'w') min[0] = Math.min(max[0] - MIN_SIZE, min[0] + dx); else max[0] = Math.max(min[0] + MIN_SIZE, max[0] + dx);
  if (mode[0] === 's') min[1] = Math.min(max[1] - MIN_SIZE, min[1] + dy); else max[1] = Math.max(min[1] + MIN_SIZE, max[1] + dy);
  return { ...b, x: r2((min[0] + max[0]) / 2), y: r2((min[1] + max[1]) / 2), w: r2(max[0] - min[0]), d: r2(max[1] - min[1]) };
}
