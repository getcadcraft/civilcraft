/* SPDX-License-Identifier: Apache-2.0 */
/**
 * measure.js — cc-sc: what a triangle mesh holds: volume (signed, outward positive), area, bounding box, and whether it
 * is closed (every edge shared by exactly two triangles that run it opposite ways).
 */
export function measureMesh(P, I) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) { const x = P[i + k]; if (x < min[k]) min[k] = x; if (x > max[k]) max[k] = x; }
  const o = P.length ? [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2] : [0, 0, 0];
  let volume = 0, area = 0;
  for (let i = 0; i < I.length; i += 3) {
    const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3;
    const ax = P[a] - o[0], ay = P[a + 1] - o[1], az = P[a + 2] - o[2];
    const bx = P[b] - o[0], by = P[b + 1] - o[1], bz = P[b + 2] - o[2];
    const cx = P[c] - o[0], cy = P[c + 1] - o[1], cz = P[c + 2] - o[2];
    volume += (ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx)) / 6;
    const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az;
    area += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
  }
  return { volume, area, min, max };
}

/** → { open, over: edges used more than twice or twice the same way, closed } */
export function watertight(I, nv) {
  const seen = new Map();
  let over = 0;
  for (let i = 0; i < I.length; i += 3) for (let k = 0; k < 3; k++) {
    const a = I[i + k], b = I[i + (k + 1) % 3];
    const key = a < b ? a * nv + b : b * nv + a, dir = a < b ? 1 : 1000;
    seen.set(key, (seen.get(key) || 0) + dir);
  }
  let open = 0;
  for (const v of seen.values()) { if (v === 1001) continue; if (v === 1 || v === 1000) open++; else over++; }
  return { open, over, closed: open === 0 && over === 0 && I.length > 0 };
}
