/* SPDX-License-Identifier: Apache-2.0 */
/**
 * cpu-raster.js (lib/safegfx; canonical, copied into apps by tools/safegfx/sync.mjs — edit HERE): MW.1618, our own small triangle, line and
 * point rasteriser with a depth and a stencil buffer, for the 3D view drawn by the processor. It takes plain data (no three.js, no DOM), so the
 * same file runs on the page, in a module worker (this file started as a worker) and in Node tests.
 *
 *   geometry  { pos: Float32Array xyz, index: Uint32Array | null, color: Float32Array (sRGB 0..255 per vertex) | null }
 *   job       { w, h, clear: [r, g, b, a 0..255], proj: 16 numbers (column-major), items: [item] }
 *   item      { g: geometry key, kind: 'tri' | 'line' | 'point', mode: 'soup' | 'strip' | 'loop' (lines), mv: view × model, model: (only with
 *               planes), planes: [[nx, ny, nz, c]] (world; kept where n·p + c ≥ 0), any: true = kept where ANY plane keeps it, start, count,
 *               color: [r, g, b], opacity, vc (use the geometry's colours), lit, side: 0 front 1 back 2 both, flip (mirrored), width (lines and
 *               points, in pixels), depthTest, depthWrite, colorWrite, stencil: { func, ref, mask, fail, zfail, zpass } | null, clearStencil }
 *   rasterize(job, geometries, buffers, step) → a generator: yields every `step` primitives (time slices), returns { w, h, data }.
 */
const KEEP = 7680, ZERO = 0, REPLACE = 7681, INCR = 7682, DECR = 7683, INCR_WRAP = 34055, DECR_WRAP = 34056;
const stencilPass = (f, ref, v) => (f === 519 ? true : f === 517 ? ref !== v : f === 514 ? ref === v : f === 512 ? false : f === 513 ? ref < v : f === 515 ? ref <= v : f === 516 ? ref > v : f === 518 ? ref >= v : true);
const stencilDo = (op, ref, v) => (op === KEEP ? v : op === ZERO ? 0 : op === REPLACE ? ref : op === INCR ? Math.min(255, v + 1) : op === DECR ? Math.max(0, v - 1) : op === INCR_WRAP ? (v + 1) & 255 : op === DECR_WRAP ? (v - 1) & 255 : v);

export function makeBuffers() { return { w: 0, h: 0, data: null, depth: null, stencil: null }; }
function sized(b, w, h) {
  if (b.w !== w || b.h !== h || !b.data) { b.w = w; b.h = h; b.data = new Uint8ClampedArray(w * h * 4); b.depth = new Float64Array(w * h); b.stencil = new Uint8Array(w * h); }
  return b;
}

export function* rasterize(job, geometries, buffers = makeBuffers(), step = 4000) {
  const { w, h } = job, B = sized(buffers, w, h), data = B.data, depth = B.depth, sten = B.stencil;
  const [cr, cg, cb, ca] = job.clear;
  for (let i = 0; i < data.length; i += 4) { data[i] = cr; data[i + 1] = cg; data[i + 2] = cb; data[i + 3] = ca; }
  depth.fill(Infinity); sten.fill(0);
  const P = job.proj, ortho = P[15] === 1;
  let done = 0, clip = new Float64Array(0), view = new Float64Array(0), dist = new Float64Array(0);
  const A = new Float64Array(7), Bv = new Float64Array(7), C = new Float64Array(7);   // the corners of a triangle that needs no cutting

  // one pixel of the current item
  let it, alpha, st;
  const put = (at, z, r, g, b) => {
    if (st) {
      const v = sten[at];
      if (!stencilPass(st.func, st.ref & st.mask, v & st.mask)) { sten[at] = stencilDo(st.fail, st.ref, v); return; }
      if (it.depthTest && !(z <= depth[at])) { sten[at] = stencilDo(st.zfail, st.ref, v); return; }
      sten[at] = stencilDo(st.zpass, st.ref, v);
    } else if (it.depthTest && !(z <= depth[at])) return;
    if (!it.colorWrite) { if (it.depthWrite && it.depthTest) depth[at] = z; return; }
    const o = at * 4;
    if (alpha >= 1) { data[o] = r; data[o + 1] = g; data[o + 2] = b; data[o + 3] = 255; if (it.depthWrite) depth[at] = z; }
    else {
      const under = data[o + 3] / 255, out = alpha + under * (1 - alpha), k = under * (1 - alpha);
      data[o] = (r * alpha + data[o] * k) / out; data[o + 1] = (g * alpha + data[o + 1] * k) / out; data[o + 2] = (b * alpha + data[o + 2] * k) / out; data[o + 3] = out * 255;
    }
  };

  // a clip-space point → screen: x, y in pixels (y down), z = depth, w kept
  const sx = (x, iw) => (x * iw * 0.5 + 0.5) * w, sy = (y, iw) => (0.5 - y * iw * 0.5) * h;

  function triangle(a, b, c, col, vc) {   // a, b, c = [cx, cy, cz, cw, r, g, b] in clip space, all in front of the near plane
    const ia = 1 / a[3], ib = 1 / b[3], ic = 1 / c[3];
    const x0 = sx(a[0], ia), y0 = sy(a[1], ia), x1 = sx(b[0], ib), y1 = sy(b[1], ib), x2 = sx(c[0], ic), y2 = sy(c[1], ic);
    let area = (x1 - x0) * (y2 - y0) - (y1 - y0) * (x2 - x0);
    if (!area || !Number.isFinite(area)) return;
    const front = (area < 0) !== !!it.flip;   // counter-clockwise with y up is clockwise here
    if (it.side === 0 && !front) return;
    if (it.side === 1 && front) return;
    // only the pixels whose centre can lie inside (most triangles of a fine mesh cover none and stop here)
    let minx = Math.max(0, Math.ceil(Math.min(x0, x1, x2) - 0.5)), maxx = Math.min(w - 1, Math.floor(Math.max(x0, x1, x2) - 0.5));
    let miny = Math.max(0, Math.ceil(Math.min(y0, y1, y2) - 0.5)), maxy = Math.min(h - 1, Math.floor(Math.max(y0, y1, y2) - 0.5));
    if (minx > maxx || miny > maxy) return;
    const z0 = a[2] * ia, z1 = b[2] * ib, z2 = c[2] * ic, inv = 1 / area;
    const e0x = (y1 - y2) * inv, e0y = (x2 - x1) * inv, e1x = (y2 - y0) * inv, e1y = (x0 - x2) * inv;
    let r = col[0], g = col[1], bl = col[2];
    for (let y = miny; y <= maxy; y++) {
      const py = y + 0.5, px = minx + 0.5;
      let l0 = e0x * (px - x2) + e0y * (py - y2), l1 = e1x * (px - x2) + e1y * (py - y2), row = y * w, seen = false;
      for (let x = minx; x <= maxx; x++, l0 += e0x, l1 += e1x) {
        const l2 = 1 - l0 - l1;
        if (l0 >= -1e-9 && l1 >= -1e-9 && l2 >= -1e-9) {
          seen = true;
          if (vc) { r = col[0] * (l0 * a[4] + l1 * b[4] + l2 * c[4]); g = col[1] * (l0 * a[5] + l1 * b[5] + l2 * c[5]); bl = col[2] * (l0 * a[6] + l1 * b[6] + l2 * c[6]); }
          put(row + x, l0 * z0 + l1 * z1 + l2 * z2, r, g, bl);
        } else if (seen) break;
      }
    }
  }

  // how much nearer than a face a line or point counts, so an edge of a face is not swallowed by it: about 1.5 pixels of depth
  const bias = (cw) => (ortho ? Math.abs(P[10]) * 3 / (Math.abs(P[0]) * w) : 3 * Math.abs(P[14]) / (Math.abs(cw) * Math.abs(P[0]) * w));

  function dot(x, y, z, size, r, g, b) {
    const s = Math.max(1, Math.round(size)), x0 = Math.round(x - s / 2), y0 = Math.round(y - s / 2);
    for (let j = Math.max(0, y0); j < Math.min(h, y0 + s); j++) for (let i = Math.max(0, x0); i < Math.min(w, x0 + s); i++) put(j * w + i, z, r, g, b);
  }
  function segment(a, b, col, vc) {
    const ia = 1 / a[3], ib = 1 / b[3];
    let x0 = sx(a[0], ia), y0 = sy(a[1], ia), x1 = sx(b[0], ib), y1 = sy(b[1], ib), z0 = a[2] * ia - bias(a[3]), z1 = b[2] * ib - bias(b[3]);
    // cut to the picture (a little outside, for wide lines), so a long line costs only what shows
    let t0 = 0, t1 = 1;
    const dx = x1 - x0, dy = y1 - y0, m = it.width;
    for (const [p, q] of [[-dx, x0 + m], [dx, w + m - x0], [-dy, y0 + m], [dy, h + m - y0]]) {
      if (p === 0) { if (q < 0) return; continue; }
      const t = q / p;
      if (p < 0) { if (t > t1) return; if (t > t0) t0 = t; } else { if (t < t0) return; if (t < t1) t1 = t; }
    }
    const len = Math.max(Math.abs(dx), Math.abs(dy)) * (t1 - t0), n = Math.max(1, Math.ceil(len));
    if (!Number.isFinite(n) || n > (w + h) * 4) return;
    for (let i = 0; i <= n; i++) {
      const t = t0 + (t1 - t0) * (i / n);
      let r = col[0], g = col[1], bl = col[2];
      if (vc) { r *= a[4] + (b[4] - a[4]) * t; g *= a[5] + (b[5] - a[5]) * t; bl *= a[6] + (b[6] - a[6]) * t; }
      dot(x0 + dx * t, y0 + dy * t, z0 + (z1 - z0) * t, it.width, r, g, bl);
    }
  }

  const lerp = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  /** Sutherland–Hodgman: the part of a polygon (or segment) where f ≥ 0, and with `rest` also the part below. */
  function cut(poly, f, closed, rest) {
    const inside = [], out = [], n = poly.length;
    for (let i = 0; i < n; i++) {
      const a = poly[i], fa = f(a);
      (fa >= 0 ? inside : out).push(a);
      if (!closed && i === n - 1) break;
      const b = poly[(i + 1) % n], fb = f(b);
      if ((fa >= 0) !== (fb >= 0)) { const p = lerp(a, b, fa / (fa - fb)); inside.push(p); out.push(p); }
    }
    return rest ? [inside, out] : inside;
  }

  for (const item of job.items) {
    it = item;
    if (it.clearStencilBefore) sten.fill(0);
    const G = geometries.get(it.g);
    if (!G) continue;
    st = it.stencil || null;
    alpha = it.opacity;
    const nv = G.pos.length / 3, M = it.mv, planes = it.planes || null, K = planes ? planes.length : 0;
    if (clip.length < nv * 4) { clip = new Float64Array(nv * 4); view = new Float64Array(nv * 3); }
    if (K && dist.length < nv * K) dist = new Float64Array(nv * K);
    for (let i = 0; i < nv; i++) {
      const x = G.pos[i * 3], y = G.pos[i * 3 + 1], z = G.pos[i * 3 + 2];
      const vx = M[0] * x + M[4] * y + M[8] * z + M[12], vy = M[1] * x + M[5] * y + M[9] * z + M[13], vz = M[2] * x + M[6] * y + M[10] * z + M[14];
      view[i * 3] = vx; view[i * 3 + 1] = vy; view[i * 3 + 2] = vz;
      clip[i * 4] = P[0] * vx + P[4] * vy + P[8] * vz + P[12]; clip[i * 4 + 1] = P[1] * vx + P[5] * vy + P[9] * vz + P[13];
      clip[i * 4 + 2] = P[2] * vx + P[6] * vy + P[10] * vz + P[14]; clip[i * 4 + 3] = P[3] * vx + P[7] * vy + P[11] * vz + P[15];
      if (K) {
        const W = it.model;
        const wx = W[0] * x + W[4] * y + W[8] * z + W[12], wy = W[1] * x + W[5] * y + W[9] * z + W[13], wz = W[2] * x + W[6] * y + W[10] * z + W[14];
        for (let k = 0; k < K; k++) { const p = planes[k]; dist[i * K + k] = p[0] * wx + p[1] * wy + p[2] * wz + p[3]; }
      }
    }
    const vert = (i) => {
      const v = [clip[i * 4], clip[i * 4 + 1], clip[i * 4 + 2], clip[i * 4 + 3], 1, 1, 1];
      if (it.vc && G.color) { v[4] = G.color[i * 3] / 255; v[5] = G.color[i * 3 + 1] / 255; v[6] = G.color[i * 3 + 2] / 255; }
      for (let k = 0; k < K; k++) v.push(dist[i * K + k]);
      return v;
    };
    const near = (v) => v[2] + v[3];
    const into = (o, i) => {
      o[0] = clip[i * 4]; o[1] = clip[i * 4 + 1]; o[2] = clip[i * 4 + 2]; o[3] = clip[i * 4 + 3];
      if (it.vc && G.color) { o[4] = G.color[i * 3] / 255; o[5] = G.color[i * 3 + 1] / 255; o[6] = G.color[i * 3 + 2] / 255; } else o[4] = o[5] = o[6] = 1;
      return o;
    };
    /** The pieces of a polygon that the section planes and the near plane leave. */
    const pieces = (poly, closed) => {
      let out = [poly];
      if (K) {
        if (it.any) { let left = poly; out = []; for (let k = 0; k < K && left.length > 1; k++) { const [a, b] = cut(left, (v) => v[7 + k], closed, true); if (a.length > 1) out.push(a); left = b; } }
        else { let left = poly; for (let k = 0; k < K && left.length > 1; k++) left = cut(left, (v) => v[7 + k], closed); out = [left]; }
      }
      return out.map((p) => (p.length > 1 ? cut(p, near, closed) : p));
    };
    const index = G.index, total = index ? index.length : nv;
    const from = Math.min(total, it.start || 0), to = Math.min(total, from + (it.count ?? total));
    const at = (i) => (index ? index[i] : i);
    const vc = !!(it.vc && G.color);

    if (it.kind === 'tri') {
      for (let i = from; i + 2 < to; i += 3) {
        const a = at(i), b = at(i + 1), c = at(i + 2);
        if (++done % step === 0) yield done;
        // wholly outside the picture: nothing to do
        const wa = clip[a * 4 + 3], wb = clip[b * 4 + 3], wc = clip[c * 4 + 3];
        if ((clip[a * 4] > wa && clip[b * 4] > wb && clip[c * 4] > wc) || (clip[a * 4] < -wa && clip[b * 4] < -wb && clip[c * 4] < -wc)
          || (clip[a * 4 + 1] > wa && clip[b * 4 + 1] > wb && clip[c * 4 + 1] > wc) || (clip[a * 4 + 1] < -wa && clip[b * 4 + 1] < -wb && clip[c * 4 + 1] < -wc)) continue;
        let col = it.color;
        if (it.lit) {   // one light from the camera and a little all round: flat, from the triangle's own normal
          const ux = view[b * 3] - view[a * 3], uy = view[b * 3 + 1] - view[a * 3 + 1], uz = view[b * 3 + 2] - view[a * 3 + 2];
          const vx = view[c * 3] - view[a * 3], vy = view[c * 3 + 1] - view[a * 3 + 1], vz = view[c * 3 + 2] - view[a * 3 + 2];
          const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
          const lx = ortho ? 0 : view[a * 3], ly = ortho ? 0 : view[a * 3 + 1], lz = ortho ? 1 : view[a * 3 + 2];
          const len = Math.sqrt((nx * nx + ny * ny + nz * nz) * (lx * lx + ly * ly + lz * lz));
          const k = 0.42 + 0.58 * (len ? Math.abs(nx * lx + ny * ly + nz * lz) / len : 1);
          col = [col[0] * k, col[1] * k, col[2] * k];
        }
        if (!K && clip[a * 4 + 2] >= -wa && clip[b * 4 + 2] >= -wb && clip[c * 4 + 2] >= -wc) { triangle(into(A, a), into(Bv, b), into(C, c), col, vc); continue; }
        for (const p of pieces([vert(a), vert(b), vert(c)], true)) for (let j = 2; j < p.length; j++) triangle(p[0], p[j - 1], p[j], col, vc);
      }
    } else if (it.kind === 'line') {
      const soup = it.mode !== 'strip' && it.mode !== 'loop', last = it.mode === 'loop' ? to : to - 1;
      for (let i = from; i < last; i += soup ? 2 : 1) {
        if (++done % step === 0) yield done;
        const p = pieces([vert(at(i)), vert(at(i + 1 < to ? i + 1 : from))], false);
        for (const s of p) for (let j = 1; j < s.length; j++) segment(s[j - 1], s[j], it.color, vc);
      }
    } else {
      for (let i = from; i < to; i++) {
        if (++done % step === 0) yield done;
        const v = vert(at(i));
        if (near(v) < 0 || v[3] <= 0) continue;
        if (K && !(it.any ? v.slice(7).some((d) => d >= 0) : v.slice(7).every((d) => d >= 0))) continue;
        const iw = 1 / v[3];
        dot(sx(v[0], iw), sy(v[1], iw), v[2] * iw - bias(v[3]), it.width, it.color[0] * v[4], it.color[1] * v[5], it.color[2] * v[6]);
      }
    }
    if (it.clearStencil) sten.fill(0);
  }
  return { w, h, data };
}

/** The whole job at once. */
export function rasterizeNow(job, geometries, buffers) {
  const g = rasterize(job, geometries, buffers, Infinity);
  let r = g.next();
  while (!r.done) r = g.next();
  return r.value;
}

// ---------------------------------------------------------------- as a worker (this file is the worker's script)
if (typeof WorkerGlobalScope !== 'undefined' && typeof self !== 'undefined' && self instanceof WorkerGlobalScope) {
  // one job at a time, in slices, so a newer one is heard: a job marked `drop` (a full picture) is then abandoned
  const geometries = new Map(), buffers = makeBuffers(), turn = new MessageChannel();
  let now = null;
  const slice = () => {
    if (!now) return;
    const { m, it } = now, s0 = performance.now();
    try {
      let r = it.next();
      while (!r.done && performance.now() - s0 < 25) r = it.next();
      now.ms += performance.now() - s0;
      if (!r.done) { turn.port2.postMessage(0); return; }
      const copy = r.value.data.slice(), ms = now.ms;
      now = null;
      self.postMessage({ seq: m.seq, w: r.value.w, h: r.value.h, data: copy, ms }, [copy.buffer]);
    } catch (e) { now = null; self.postMessage({ seq: m.seq, error: String(e && e.message || e) }); }
  };
  turn.port1.onmessage = slice;
  self.onmessage = ({ data: m }) => {
    if (m.drop) for (const id of m.drop) geometries.delete(id);
    if (m.add) for (const [id, g] of m.add) geometries.set(id, g);
    if (!m.job) return;
    const running = !!now;
    now = { m, it: rasterize(m.job, geometries, buffers, 1500), ms: 0 };
    if (!running) slice();
  };
}
