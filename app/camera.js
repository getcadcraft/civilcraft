/* SPDX-License-Identifier: Apache-2.0 */
/**
 * camera.js — the ModelCraft camera. No DOM, no three.js: the view hands its matrices to three.js,
 * and picking/inference use the same matrices, so what you click is what you see.
 *
 *   cam.setSize(w, h)                     the drawing area in CSS pixels
 *   cam.view() / proj() / viewProj()      4×4 column-major (OpenGL clip space, like three.js)
 *   cam.project(p) → [x, y, depth] | null screen pixels from the top-left; null behind the eye
 *   cam.ray(x, y) → {o, d}                the pick ray through a pixel (d unit)
 *   cam.orbit(dx, dy, pivot?, style?) · pan(dx, dy, at?) · zoomAt(factor, x, y, pivot?) · fit(bbox) · standard(name)
 *   cam.orbitSpeed / panSpeed               1 = as before; the app's settings scale drags with them
 *   cam.toJSON() / set(json)              {eye, target, fov, persp, height} (scenes)
 *   cam.orbitStyle 'upright' (default) | 'free' | 'vertical' (MW.1782): how a drag turns the view
 * Z is up. Parallel projection shows the same area the perspective view shows at the target.
 */
import { add, sub, mul, dot, cross, len, norm, dist, mmul, rayPlane } from './vec.js';

export const VIEWS = {
  iso: [1, -1.15, 0.85],
  top: [0, -1e-4, 1],
  bottom: [0, -1e-4, -1],
  front: [0, -1, 0],
  back: [0, 1, 0],
  left: [-1, 0, 0],
  right: [1, 0, 0],
};
export const VIEW_LABELS = { iso: 'Iso', top: 'Top', bottom: 'Bottom', front: 'Front', back: 'Back', left: 'Left', right: 'Right' };

export class Camera {
  constructor() {
    this.eye = [9, -12, 8];
    this.target = [0, 0, 1];
    this.fov = 35;            // vertical, degrees
    this.persp = true;
    this.w = 800; this.h = 600;
    this.near = 0.05; this.far = 5000;
    this.sceneRadius = 20;
    this.orbitSpeed = 1;      // 0.7.1: how far a drag turns / slides the view (the viewer's setting, not saved with scenes)
    this.panSpeed = 1;
    this.up = null;           // MW.23: optional camera up (a rolled view matched to a photo); null = blue up, as always
    this.orbitStyle = 'upright';   // MW.1782: the viewer's setting, not saved with scenes
  }
  setSize(w, h) { this.w = Math.max(1, w); this.h = Math.max(1, h); }
  get aspect() { return this.w / this.h; }
  get distance() { return dist(this.eye, this.target); }
  /** Height of the parallel view (m): what the perspective view shows at the target distance. */
  get height() { return 2 * this.distance * Math.tan((this.fov * Math.PI) / 360); }
  axes() {
    const z = norm(sub(this.eye, this.target));
    let x = cross(this.up || [0, 0, 1], z);
    if (len(x) < 1e-9) x = [1, 0, 0];
    x = norm(x);
    return { x, y: cross(z, x), z };
  }
  /** Near/far planes from the model's size so nothing clips and depth stays precise. */
  clip(radius = this.sceneRadius) {
    this.sceneRadius = Math.max(radius, 1);
    const d = this.distance;
    this.far = d + this.sceneRadius * 4 + 100;
    this.near = Math.max(this.far / 1e5, Math.min(d * 0.01, 0.05));
  }
  view() {
    const { x, y, z } = this.axes(), e = this.eye;
    return [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, e), -dot(y, e), -dot(z, e), 1];
  }
  proj() {
    const n = this.near, f = this.far;
    if (this.persp) {
      const t = 1 / Math.tan((this.fov * Math.PI) / 360);
      return [t / this.aspect, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, (2 * f * n) / (n - f), 0];
    }
    const hh = this.height / 2, hw = hh * this.aspect, nn = -f;
    return [1 / hw, 0, 0, 0, 0, 1 / hh, 0, 0, 0, 0, -2 / (f - nn), 0, 0, 0, -(f + nn) / (f - nn), 1];
  }
  viewProj() { return mmul(this.proj(), this.view()); }
  project(p, vp = this.viewProj()) {
    const x = vp[0] * p[0] + vp[4] * p[1] + vp[8] * p[2] + vp[12];
    const y = vp[1] * p[0] + vp[5] * p[1] + vp[9] * p[2] + vp[13];
    const z = vp[2] * p[0] + vp[6] * p[1] + vp[10] * p[2] + vp[14];
    const w = vp[3] * p[0] + vp[7] * p[1] + vp[11] * p[2] + vp[15];
    if (w <= 1e-9) return null;
    return [(x / w + 1) * this.w / 2, (1 - y / w) * this.h / 2, z / w];
  }
  ray(sx, sy) {
    const { x, y, z } = this.axes();
    const nx = (2 * sx) / this.w - 1, ny = 1 - (2 * sy) / this.h;
    const th = Math.tan((this.fov * Math.PI) / 360);
    if (this.persp) {
      return { o: this.eye.slice(), d: norm(add(add(mul(x, nx * th * this.aspect), mul(y, ny * th)), mul(z, -1))) };
    }
    const hh = this.height / 2, hw = hh * this.aspect;
    const o = add(add(add(this.eye, mul(x, nx * hw)), mul(y, ny * hh)), mul(z, this.far * 0.5));
    return { o, d: mul(z, -1) };
  }
  /** Meters per pixel at a point's depth (for pixel tolerances in model units). */
  pixelSize(p = this.target) {
    const depth = this.persp ? Math.max(dot(sub(p, this.eye), mul(this.axes().z, -1)), 1e-6) : this.distance;
    return (2 * depth * Math.tan((this.fov * Math.PI) / 360)) / this.h;
  }

  /**
   * Turn the view by a drag of dx, dy pixels (× orbitSpeed). With a `pivot` (0.7.1: the point under the cursor) the view
   * turns about that point, so it stays where it is on screen; without one it turns about the target (the view centre).
   */
  orbit(dx, dy, pivot = null, style = this.orbitStyle) {
    if (style === 'free') { this.orbitFree(dx, dy, pivot); return; }
    if (style === 'vertical') { this.orbitVertical(dx, pivot); return; }
    if (!(style && typeof style === 'object' && style.keepUpright === false)) this.up = null;   // Keep Scene Upright
    const k = 0.008 * this.orbitSpeed;
    const off = sub(this.eye, this.target);
    const r = len(off);
    const pitch0 = Math.acos(Math.max(-1, Math.min(1, off[2] / r)));
    let pitch = pitch0 - dy * k;
    pitch = Math.max(0.001, Math.min(Math.PI - 0.001, pitch));
    if (!pivot) {
      const yaw = Math.atan2(off[1], off[0]) - dx * k;
      this.eye = add(this.target, [r * Math.sin(pitch) * Math.cos(yaw), r * Math.sin(pitch) * Math.sin(yaw), r * Math.cos(pitch)]);
      return;
    }
    // the same turn as a rigid rotation of eye and target about the pivot: first about the blue axis, then about the
    // view's level side axis (a positive turn about up × view direction tips the view direction down)
    let e = sub(this.eye, pivot), tg = sub(this.target, pivot);
    const yawR = (v) => turnAbout(v, [0, 0, 1], -dx * k);
    e = yawR(e); tg = yawR(tg);
    let side = cross([0, 0, 1], sub(e, tg));
    side = len(side) < 1e-12 * r ? this.axes().x : norm(side);
    e = turnAbout(e, side, pitch - pitch0); tg = turnAbout(tg, side, pitch - pitch0);
    this.eye = add(pivot, e);
    this.target = add(pivot, tg);
  }
  /**
   * MW.1782 free turning: about the view's own side and up axes, one turn about the axis at right angles to the drag.
   * No pole to stop at, and the roll a curved drag makes is kept in `up`.
   */
  orbitFree(dx, dy, pivot = null) {
    const angle = 0.008 * this.orbitSpeed * Math.hypot(dx, dy);
    if (!(angle > 0)) return;
    const { x, y } = this.axes();
    const axis = norm(add(mul(x, -dy), mul(y, -dx)));
    const c = pivot || this.target;
    if (pivot) this.target = add(c, turnAbout(sub(this.target, c), axis, angle));
    this.eye = add(c, turnAbout(sub(this.eye, c), axis, angle));
    this.up = squareTo(turnAbout(y, axis, angle), norm(sub(this.eye, this.target)));
  }
  /** MW.1782 around the vertical only: the sideways part of the drag turns about blue; heights and the tilt stay. */
  orbitVertical(dx, pivot = null) {
    const a = -dx * 0.008 * this.orbitSpeed;
    if (!a) return;
    const c = pivot || this.target, cs = Math.cos(a), sn = Math.sin(a);
    const spin = (p) => { const u = p[0] - c[0], v = p[1] - c[1]; return [c[0] + cs * u - sn * v, c[1] + sn * u + cs * v, p[2]]; };
    this.eye = spin(this.eye);
    if (pivot) this.target = spin(this.target);
    if (this.up) this.up = [cs * this.up[0] - sn * this.up[1], sn * this.up[0] + cs * this.up[1], this.up[2]];
  }
  /** Slide the view by dx, dy pixels (× panSpeed); `at` (0.7.1: the point under the cursor) moves with the cursor, else the target does. */
  pan(dx, dy, at = null) {
    const { x, y } = this.axes(), s = this.pixelSize(at || this.target) * this.panSpeed;
    const mv = add(mul(x, -dx * s), mul(y, dy * s));
    this.eye = add(this.eye, mv);
    this.target = add(this.target, mv);
  }
  /** factor < 1 zooms in, keeping `pivot` (or the point under the cursor on the target plane) still. */
  zoomAt(factor, sx = this.w / 2, sy = this.h / 2, pivot = null) {
    let P = pivot;
    if (!P) {
      const r = this.ray(sx, sy), z = this.axes().z;
      const hit = rayPlane(r.o, r.d, { n: z, d: dot(z, this.target) });
      P = hit ? hit.p : this.target;
    }
    const d0 = this.distance;
    const nd = d0 * factor;
    if (nd < 1e-3 || nd > 1e6) return;
    if (this.persp) {
      this.eye = add(P, mul(sub(this.eye, P), factor));
      this.target = add(P, mul(sub(this.target, P), factor));
    } else {
      // parallel: shrink the view about P, keep the eye's distance proportional
      const { z } = this.axes();
      const tgt = add(P, mul(sub(this.target, P), factor));
      const along = dot(sub(tgt, this.target), z);
      const t2 = sub(tgt, mul(z, along));
      this.target = t2;
      this.eye = add(t2, mul(z, nd));
    }
  }
  /** Roll the camera around its view axis by `angle` radians (SteeringWheels Orbit + Shift). */
  roll(angle) {
    const { z, y } = this.axes();
    const cur = this.up ? norm(sub(this.up, mul(z, dot(this.up, z)))) : y;
    this.up = norm(turnAbout(len(cur) > 1e-9 ? cur : y, z, angle));
  }
  /** Swivel the view direction from the eye without moving the eye (SteeringWheels Look). */
  look(dx, dy, k = 0.006) {
    const off = sub(this.target, this.eye), r = len(off);
    if (!(r > 1e-9)) return;
    const { x, y } = this.axes();
    let dir = norm(add(add(off, mul(x, dx * k)), mul(y, -dy * k)));
    this.target = add(this.eye, mul(dir, r));
  }
  /** Slide eye and target along world Z (SteeringWheels Up/Down). */
  upDown(dz) { this.eye = [this.eye[0], this.eye[1], this.eye[2] + dz]; this.target = [this.target[0], this.target[1], this.target[2] + dz]; }
  /** Centre of a bounding box, for use as an orbit pivot. */
  static pivotOf(bb) { return bb ? mul(add(bb.min, bb.max), 0.5) : null; }

  /** Look at a bounding box from the current direction (or `dir`). */
  fit(bb, dir = null) {
    const d = norm(dir || sub(this.eye, this.target));
    const c = bb ? mul(add(bb.min, bb.max), 0.5) : [0, 0, 0];
    const r = bb ? Math.max(dist(bb.min, bb.max) / 2, 0.01) : 5;
    const fovMin = Math.min(this.fov, this.fov * this.aspect) * Math.PI / 360;
    const dd = (r / Math.sin(fovMin)) * 1.08;
    this.target = c;
    this.eye = add(c, mul(d, dd));
    this.clip(r);
  }
  standard(name, bb) { this.up = null; this.fit(bb, VIEWS[name] || VIEWS.iso); }
  toJSON() { return { eye: this.eye.slice(), target: this.target.slice(), fov: this.fov, persp: this.persp, height: this.height, ...(this.up ? { up: this.up.slice() } : {}) }; }
  set(j) {
    this.eye = j.eye.slice(); this.target = j.target.slice();
    this.up = Array.isArray(j.up) && j.up.length === 3 && j.up.every(Number.isFinite) ? j.up.slice() : null;
    if (j.fov) this.fov = j.fov;
    this.persp = j.persp !== false;
  }
}

/** v turned by angle a (radians) about the unit axis u (Rodrigues). */
function turnAbout(v, u, a) {
  const c = Math.cos(a), s = Math.sin(a);
  return add(add(mul(v, c), mul(cross(u, v), s)), mul(u, dot(u, v) * (1 - c)));
}

/** v made square to the unit view axis z (unit length); v itself when it lies along z. */
function squareTo(v, z) {
  const w = sub(v, mul(z, dot(v, z)));
  return len(w) < 1e-9 ? v.slice() : norm(w);
}

/** The screen-up direction of a camera given as {eye, target, up?}. */
function screenUp(j) {
  const c = new Camera();
  c.eye = j.eye; c.target = j.target; c.up = j.up || null;
  return c.axes().y;
}

/**
 * MW.1782 Level view: brings a rolled camera back to blue up, the eye and the target held. → null when the camera holds
 * no roll of its own, else step(k) for k from 0 to 1 (k = 1 drops `up`).
 */
export function levelSteps(cam) {
  if (!cam.up) return null;
  const { y, z } = cam.axes();
  const level = screenUp({ eye: cam.eye, target: cam.target });
  const angle = Math.atan2(dot(cross(y, level), z), dot(y, level));
  return (k) => { cam.up = k >= 1 ? null : turnAbout(y, z, angle * k); };
}

/** Camera halfway between two saved cameras (scene transitions): eye and target move in straight lines. */
export function lerpCam(a, b, t) {
  const s = t * t * (3 - 2 * t);
  const l = (p, q) => add(p, mul(sub(q, p), s));
  const out = { eye: l(a.eye, b.eye), target: l(a.target, b.target), fov: a.fov + (b.fov - a.fov) * s, persp: s < 0.5 ? a.persp : b.persp };
  // MW.1782: a rolled camera at either end keeps its roll: `up` turns by the shortest arc from one end to the other
  if (s >= 1) { if (b.up) out.up = b.up.slice(); }
  else if (a.up || b.up) {
    const ua = screenUp(a), ub = screenUp(b), view = norm(sub(out.eye, out.target));
    let axis = cross(ua, ub);
    const angle = Math.atan2(len(axis), dot(ua, ub));
    axis = len(axis) < 1e-9 ? view : norm(axis);
    out.up = squareTo(turnAbout(ua, axis, angle * s), view);
  }
  return out;
}
