/* SPDX-License-Identifier: Apache-2.0 */
/**
 * preview3d.js — a small 3D preview of the dome inside the panel (0.12 DOME.7, hosts-finish). Host-free: every host and SuperCad Studio with no app mounted get the
 * same picture. Plain 2D canvas, no library: the pieces become triangles (tess.js, thinned to a few thousand), turned and projected (orthographic), the
 * back faces dropped, the rest drawn far to near with one light from above. Drag to turn, "Cut away the front" removes the half nearest the start view so the floors
 * and the inside show. Work is light: nothing is built while the section is closed, and a change redraws once, 250 ms after the last one.
 *
 *   projectItems(items, { yaw, pitch, cut }, w, h) → [{ pts: [x0,y0,x1,y1,x2,y2], z, color, alpha, shade }]   pure (tested in Node)
 *   mountPreview({ t, el }) → { node, schedule(result), draw(), view }                                         DOM: the section's contents
 */
import { tessElements } from './tess.js';

const MAX_TRIANGLES = 6000;

/** "#rrggbb" → [r, g, b]. */
const rgb = (hex) => { const m = /^#?([0-9a-f]{6})$/i.exec(String(hex)); const n = m ? parseInt(m[1], 16) : 0xb8b8b0; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };

/** The triangles of the items turned by yaw (about the vertical, radians) and pitch (looking down, radians), fitted into w × h, sorted far to near. Back faces are dropped. cut: drop triangles whose centre has y < 0. */
export function projectItems(items, { yaw = -0.6, pitch = 0.5, cut = false, zoom = 1 } = {}, w = 300, h = 220, frame = null) {
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  // view axes: x right, y up on screen, z toward the viewer. Turn about z by yaw, then tip by pitch.
  const V = (x, y, z) => { const a = x * cy - y * sy, b = x * sy + y * cy; return [a, b * sp + z * cp, -b * cp + z * sp]; };   // [screen x, screen y (up), depth (away from the viewer is smaller... see below)]
  const out = [];
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  const light = [0.35, -0.45, 0.82], ll = Math.hypot(...light);
  for (const it of items) {
    const P = it.mesh.positions, I = it.mesh.indices;
    const [r, g, b] = rgb(it.color);
    for (let k0 = 0; k0 < I.length; k0 += 3) {
      // the cut is clean: a triangle across the plane y = 0 is clipped to the part with y >= 0 (a fan of up to two triangles), so the edge is straight, not stair-stepped by whole triangles
      let tris = [[[P[I[k0] * 3], P[I[k0] * 3 + 1], P[I[k0] * 3 + 2]], [P[I[k0 + 1] * 3], P[I[k0 + 1] * 3 + 1], P[I[k0 + 1] * 3 + 2]], [P[I[k0 + 2] * 3], P[I[k0 + 2] * 3 + 1], P[I[k0 + 2] * 3 + 2]]]];
      if (cut) {
        // the picture keeps the whole dome's scale and place, so ticking the cut takes the front away without the rest growing or moving
        for (const q of tris[0]) { const s = V(q[0], q[1], q[2]); if (s[0] < x0) x0 = s[0]; if (s[0] > x1) x1 = s[0]; if (s[1] < y0) y0 = s[1]; if (s[1] > y1) y1 = s[1]; }
        const [A0, B0, C0] = tris[0], poly = [];
        const corners = [A0, B0, C0];
        for (let i = 0; i < 3; i++) { const p = corners[i], q = corners[(i + 1) % 3]; if (p[1] >= 0) poly.push(p); if ((p[1] >= 0) !== (q[1] >= 0)) { const t = p[1] / (p[1] - q[1]); poly.push([p[0] + t * (q[0] - p[0]), 0, p[2] + t * (q[2] - p[2])]); } }
        tris = poly.length < 3 ? [] : poly.length === 3 ? [poly] : [[poly[0], poly[1], poly[2]], [poly[0], poly[2], poly[3]]];
      }
      for (const T of tris) {
      const pa = T[0], pb = T[1], pc = T[2];
      // normal in model space (outward by the winding)
      const ux = pb[0] - pa[0], uy = pb[1] - pa[1], uz = pb[2] - pa[2], vx = pc[0] - pa[0], vy = pc[1] - pa[1], vz = pc[2] - pa[2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const nl = Math.hypot(nx, ny, nz); if (!(nl > 0)) continue;
      nx /= nl; ny /= nl; nz /= nl;
      const nv = V(nx, ny, nz);
      if (nv[2] <= 0) continue;   // facing away from the viewer
      const A = V(pa[0], pa[1], pa[2]), B = V(pb[0], pb[1], pb[2]), C = V(pc[0], pc[1], pc[2]);
      for (const q of [A, B, C]) { if (q[0] < x0) x0 = q[0]; if (q[0] > x1) x1 = q[0]; if (q[1] < y0) y0 = q[1]; if (q[1] > y1) y1 = q[1]; }
      const shade = 0.35 + 0.65 * Math.max(0, (nx * light[0] + ny * light[1] + nz * light[2]) / ll);
      out.push({ A, B, C, M: [pa, pb, pc], z: (A[2] + B[2] + C[2]) / 3, color: [r, g, b], alpha: it.alpha ?? 1, shade });
      }
    }
  }
  if (!out.length) return [];
  // fitted to the width and the height each (a wide preview is filled); `frame` gets the numbers of this fit, so a tool can go from the screen back to the model (placetool.js)
  const bw = Math.max(x1 - x0, 1), bh = Math.max(y1 - y0, 1), k = 0.92 * Math.min(w / bw, h / bh) * (zoom > 0 ? zoom : 1), mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
  if (frame) Object.assign(frame, { k, mx, my, w, h, yaw, pitch });
  out.sort((p, q) => p.z - q.z);   // nearer (larger z) last
  return out.map((t) => ({ pts: [w / 2 + (t.A[0] - mx) * k, h / 2 - (t.A[1] - my) * k, w / 2 + (t.B[0] - mx) * k, h / 2 - (t.B[1] - my) * k, w / 2 + (t.C[0] - mx) * k, h / 2 - (t.C[1] - my) * k], z: t.z, color: t.color, alpha: t.alpha, shade: t.shade, model: t.M, zs: [t.A[2], t.B[2], t.C[2]] }));
}

/**
 * 0.12.1 DOME.17: the same triangles painted with a depth buffer into `px` (RGBA, w × h × 4), for the large preview: the layers of a shell lie close together, and drawing whole
 * triangles far to near then shows blotches of the layer underneath. Solid triangles first (nearest wins at every dot), then the see-through ones far to near over what is behind
 * them. `tris` = projectItems()'s list (already sorted far to near), `scale` = dots per unit of its points. Pure.
 */
export function rasterize(tris, px, w, h, scale = 1) {
  const depth = new Float32Array(w * h).fill(-Infinity);
  const paint = (tr, solid) => {
    const p = tr.pts, x0 = p[0] * scale, y0 = p[1] * scale, x1 = p[2] * scale, y1 = p[3] * scale, x2 = p[4] * scale, y2 = p[5] * scale;
    const area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
    if (!area) return;
    const z = tr.zs, r = Math.min(255, tr.color[0] * tr.shade), g = Math.min(255, tr.color[1] * tr.shade), b = Math.min(255, tr.color[2] * tr.shade), a = solid ? 1 : tr.alpha;
    const lo = Math.max(0, Math.floor(Math.min(y0, y1, y2))), hi = Math.min(h - 1, Math.ceil(Math.max(y0, y1, y2)));
    const left = Math.max(0, Math.floor(Math.min(x0, x1, x2))), right = Math.min(w - 1, Math.ceil(Math.max(x0, x1, x2)));
    for (let y = lo; y <= hi; y++) {
      const cy = y + 0.5;
      for (let x = left; x <= right; x++) {
        const cx = x + 0.5;
        const u = ((x1 - cx) * (y2 - cy) - (x2 - cx) * (y1 - cy)) / area, v = ((x2 - cx) * (y0 - cy) - (x0 - cx) * (y2 - cy)) / area, q = 1 - u - v;
        if (u < -1e-3 || v < -1e-3 || q < -1e-3) continue;
        const i = y * w + x, d = u * z[0] + v * z[1] + q * z[2];
        if (d <= depth[i]) continue;
        const o = i * 4;
        if (solid) { depth[i] = d; px[o] = r; px[o + 1] = g; px[o + 2] = b; px[o + 3] = 255; }
        else { const under = px[o + 3] / 255, out = a + under * (1 - a); px[o] = (r * a + px[o] * under * (1 - a)) / out; px[o + 1] = (g * a + px[o + 1] * under * (1 - a)) / out; px[o + 2] = (b * a + px[o + 2] * under * (1 - a)) / out; px[o + 3] = out * 255; }
      }
    }
  };
  for (const tr of tris) if (tr.alpha >= 1) paint(tr, true);
  for (const tr of tris) if (tr.alpha < 1) paint(tr, false);
}

/** 0.12.1 DOME.19: a model point on the screen, with the numbers of a projectItems() fit (`frame`). → [x, y]. */
export function projectPoint(frame, q) {
  const a = q[0] * Math.cos(frame.yaw) - q[1] * Math.sin(frame.yaw), b = q[0] * Math.sin(frame.yaw) + q[1] * Math.cos(frame.yaw), up = b * Math.sin(frame.pitch) + q[2] * Math.cos(frame.pitch);
  return [frame.w / 2 + (a - frame.mx) * frame.k, frame.h / 2 - (up - frame.my) * frame.k];
}
/** The point of the level plane at height z that shows at screen point (sx, sy) → [x, y, z], or null when the view is too flat to say (looking along the plane). */
export function planePoint(frame, sx, sy, z = 0) {
  const sp = Math.sin(frame.pitch);
  if (Math.abs(sp) < 0.12) return null;
  const a = (sx - frame.w / 2) / frame.k + frame.mx, up = (frame.h / 2 - sy) / frame.k + frame.my, b = (up - z * Math.cos(frame.pitch)) / sp, cy = Math.cos(frame.yaw), sn = Math.sin(frame.yaw);
  return [a * cy + b * sn, -a * sn + b * cy, z];
}
/** The model point of the surface seen at screen point (sx, sy): the nearest triangle of projectItems()'s list that covers it → [x, y, z] or null. */
export function surfacePoint(tris, sx, sy) {
  let best = null, bz = -Infinity;
  for (const tr of tris) {
    const p = tr.pts, area = (p[2] - p[0]) * (p[5] - p[1]) - (p[4] - p[0]) * (p[3] - p[1]);
    if (!area) continue;
    const u = ((p[2] - sx) * (p[5] - sy) - (p[4] - sx) * (p[3] - sy)) / area, v = ((p[4] - sx) * (p[1] - sy) - (p[0] - sx) * (p[5] - sy)) / area, w = 1 - u - v;
    if (u < -1e-6 || v < -1e-6 || w < -1e-6) continue;
    const z = u * tr.zs[0] + v * tr.zs[1] + w * tr.zs[2];
    if (z > bz) { bz = z; best = [0, 1, 2].map((k) => u * tr.model[0][k] + v * tr.model[1][k] + w * tr.model[2][k]); }
  }
  return best;
}

const css = (c, s) => 'rgb(' + c.map((v) => Math.round(Math.min(255, v * s))).join(',') + ')';

export function mountPreview({ t, el }) {
  const SMALL_W = 320, SMALL_H = 230;
  let W = SMALL_W, H = SMALL_H, large = false;
  const canvas = el('canvas', { width: W * 2, height: H * 2, className: 'dome-3d', 'data-dome-3d': '', role: 'img', 'aria-label': t('dome.view3d.label') });
  canvas.style.cssText = 'width:100%;max-width:' + W + 'px;aspect-ratio:' + W + '/' + H + ';touch-action:none;cursor:grab;display:block;border:1px solid rgba(128,128,128,.35);border-radius:.4rem;background:rgba(128,128,128,.07)';
  const cutBox = el('input', { type: 'checkbox', 'data-dome-3d-cut': '' });
  const view = { yaw: -0.6, pitch: 0.5, cut: false, zoom: 1 };
  const note = el('p', { className: 'dome-note', 'data-dome-3d-note': '' }, t('dome.view3d.help'));
  const node = el('div', { className: 'dome-3d-wrap' }, note, canvas, el('label', { className: 'dome-note' }, cutBox, ' ', t('dome.view3d.cut')));
  let items = null, last = null, timer = 0, open = () => true;
  function draw() {
    const ctx = canvas.getContext && canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!items) return;
    if (large) {   // 0.12.1 DOME.17: the step window's preview, with a depth buffer
      const img = ctx.createImageData(canvas.width, canvas.height);
      rasterize(projectItems(items, view, W, H), img.data, canvas.width, canvas.height, canvas.width / W);
      ctx.putImageData(img, 0, 0);
      canvas.setAttribute('data-dome-3d-depth', '1');
      return;
    }
    canvas.removeAttribute('data-dome-3d-depth');
    ctx.save(); ctx.scale(canvas.width / W, canvas.height / H); ctx.lineJoin = 'round';
    for (const tr of projectItems(items, view, W, H)) {
      const c = css(tr.color, tr.shade);
      ctx.globalAlpha = tr.alpha; ctx.fillStyle = c; ctx.strokeStyle = c; ctx.lineWidth = 0.6;
      ctx.beginPath(); ctx.moveTo(tr.pts[0], tr.pts[1]); ctx.lineTo(tr.pts[2], tr.pts[3]); ctx.lineTo(tr.pts[4], tr.pts[5]); ctx.closePath(); ctx.fill(); ctx.stroke();
    }
    ctx.restore();
  }
  function build() {
    timer = 0;
    if (!last || !open()) return;
    try {
      const r = tessElements(last.built.elements.filter((e) => e.key !== 'membrane' && e.material !== 'membrane'), { maxTriangles: large ? MAX_TRIANGLES * 2 : MAX_TRIANGLES, segments: large ? 72 : 48 });
      items = r.items;
      canvas.setAttribute('data-dome-3d-triangles', String(r.triangles));
    } catch { items = null; }
    draw();
  }
  let drag = null;
  canvas.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, yaw: view.yaw, pitch: view.pitch }; try { canvas.setPointerCapture(e.pointerId); } catch { /* a synthetic event */ } canvas.style.cursor = 'grabbing'; });
  canvas.addEventListener('pointermove', (e) => { if (!drag) return; view.yaw = drag.yaw + (e.clientX - drag.x) * 0.01; view.pitch = Math.max(-0.2, Math.min(1.45, drag.pitch + (e.clientY - drag.y) * 0.01)); draw(); });
  const up = () => { drag = null; canvas.style.cursor = 'grab'; };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  cutBox.addEventListener('change', () => { view.cut = cutBox.checked; draw(); });
  /** 0.12.1 DOME.17: the canvas takes the size of the place it is shown in (the step window), in screen pixels; fit(0, 0) gives the side tab its small canvas back. */
  function fit(w, h) {
    const nw = w > 0 && h > 0 ? Math.round(w) : SMALL_W, nh = w > 0 && h > 0 ? Math.round(h) : SMALL_H, was = large;
    large = w > 0 && h > 0;
    if (nw === W && nh === H && was === large) return;
    W = nw; H = nh;
    // more dots than screen dots smooths the edges; held to about 5 million so that turning stays quick on a wide screen
    const dpr = large ? Math.max(1, Math.min(2, Math.max(1.5, (typeof devicePixelRatio === 'number' && devicePixelRatio) || 1), Math.sqrt(5e6 / (W * H)))) : 2;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    if (was !== large && last) build(); else draw();
  }
  return {
    node, view, draw, fit,
    /** The result changed: rebuild the triangles 250 ms after the last change, and only while the section is open. */
    schedule(result, isOpen) { last = result; if (typeof isOpen === 'function') open = isOpen; clearTimeout(timer); timer = setTimeout(build, 250); },
    now(result) { last = result; build(); },
  };
}
