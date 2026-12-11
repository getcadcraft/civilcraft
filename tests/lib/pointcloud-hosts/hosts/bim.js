/* SPDX-License-Identifier: Apache-2.0 */
/**
 * hosts/bim.js — the BimCraft adapter of the Point clouds add-on (0.9 PC.11; copied to bimcraft/dev/addons/pointcloud/host.js by tools/pointcloud-adapters/sync.mjs).
 * BimCraft's 3D view is Viewer3D (viewer3d.js): Y up, metres, OrbitControls; the page keeps it on its canvas as `canvas.viewer` (created with the first model). This adapter
 * presents it to the shared cloud view in the Z-up frame the engine uses: a camera that reads/writes the viewer's camera, a wrapper group turned Z-up → Y-up that the cloud hangs
 * under in the viewer's `root`, and the viewer's render() wrapped so the cloud is selected and loaded every frame.
 *   engineDeps() → { las, thin, groundClassify, groundSurface }   the app's own LAS reader; the ground modules are CivilCraft's, copied next to this file (sync.mjs) because BimCraft has none
 *   readers() → the app's pointcloud.js (E57, PLY, PCD, PTX, XYZ, PTS)      accept      ground = true: the Classify fold shows
 *   app(ctx) → { show3D, view3d } | null (no viewer yet: open a model first)    placementOf(ctx) → { T, how, M, F, turn }
 *   mountTurnFold(ctx) → the "Which way is up" fold (cloud-turn.js, shared with BimCraft's own point cloud bar)
 *
 * Frames (0.14): the engine's scene is file point − cloud.origin + T (metres, the file's own axes). M takes it to the viewer: it carries the model's
 * re-centering (viewer.modelMatrix · coordination matrix, so a registered scan lies on a model that sits far from the origin) and the turn.
 * F takes a FILE point (metres) to the model's coordinates (Z up, metres): what Scan to BIM draws in.
 */
import * as THREE from 'three';
import * as las from '../../las.js';
import * as thin from './thin.js';
import * as groundClassify from './ground-classify.js';
import * as groundSurface from './ground-surface.js';
import { placement } from './common.js';
import { mul4, inv4, apply4 as at4 } from '../../ifc-util.js';
const apply4 = (m, p) => at4(m, p[0], p[1], p[2]);
import { turnMatrix, turnControls, loadTurn, saveTurn, turnKey } from '../../cloud-turn.js';

export const ground = true;
export const accept = '.las,.laz,.e57,.ply,.obj,.usdz,.usdc,.glb,.pcd,.ptx,.xyz,.pts';
export const engineDeps = () => ({ las, thin, groundClassify, groundSurface });
export const readers = () => import('../../pointcloud.js');
export const e57 = () => import('../../e57.js');   // 0.10 PERF.25: its e57Detail reads the XML section for the page-by-page reader

/**
 * 0.13 FX.719: "Make terrain" (terrain-ui.js) hands the cleaned ground to the page's Terrain tool, window.ccBimTerrain.fromPoints (set by rsu-terrain.js), so the unit, system,
 * datum and "Replace the terrain?" steps stay in one place. spec = { points [{x,y,z}] (file coordinates, metres), unit, detail, baseMode, thickness, source }.
 */
export const makeTerrain = (spec) => {
  const hook = window.ccBimTerrain;
  if (!hook || typeof hook.fromPoints !== 'function') return Promise.reject(Object.assign(new Error('res.err.notyet'), { code: 'no_terrain_tool' }));
  return hook.fromPoints(spec);
};

const YUP = [1, 0, 0, 0, 0, 0, -1, 0, 0, 1, 0, 0, 0, 0, 0, 1];   // Z up → Y up: (x, y, z) → (x, z, −y)
const toZ = (v) => [v.x, -v.z, v.y];
const tr = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
/** The box of a box's eight corners taken through a 4 × 4. */
function boxThrough(M, b) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < 8; i++) {
    const p = apply4(M, [(i & 1 ? b.max : b.min)[0], (i & 2 ? b.max : b.min)[1], (i & 4 ? b.max : b.min)[2]]);
    for (let k = 0; k < 3; k++) { if (p[k] < min[k]) min[k] = p[k]; if (p[k] > max[k]) max[k] = p[k]; }
  }
  return { min, max };
}
/** The model's coordinates (Z up, metres) → the viewer. Without a model: Z up → Y up. */
const modelFrame = (v) => (v && v.refC && v.layers && v.layers.size ? mul4(mul4(v.modelMatrix(0), v.refC), YUP) : YUP);
const find = () => { for (const c of document.querySelectorAll('canvas')) if (c.viewer && c.viewer.renderer) return c.viewer; return null; };

let current = null;   // { v, host, wrap }
function build(v, ctx) {
  const wrap = new THREE.Group();
  const area = v.canvas.closest('[data-canvas-wrap]'); if (area) area.setAttribute('data-view3d', '');   // the shared lasso finds the 3D area by this attribute (removed on dispose)
  wrap.name = 'pointcloud-zup'; wrap.matrixAutoUpdate = false;
  const M = () => (ctx.cloud ? placementOf(ctx).M : YUP);   // the engine's scene → the viewer
  const refresh = () => { wrap.matrix.fromArray(M()); wrap.matrixWorldNeedsUpdate = true; };
  refresh();
  const toE = (p) => apply4(inv4(M()), [p.x, p.y, p.z]);
  const fromE = (p) => new THREE.Vector3(...apply4(M(), p));
  const dirTo = (m, d) => [0, 1, 2].map((r) => m[r] * d[0] + m[4 + r] * d[1] + m[8 + r] * d[2]);
  const cam = {
    get eye() { return toE(v.camera.position); }, set eye(p) { v.camera.position.copy(fromE(p)); v.controls.update(); },
    get target() { return toE(v.controls.target); }, set target(p) { v.controls.target.copy(fromE(p)); v.controls.update(); },
    get fov() { return v.camera.fov; }, persp: true,
    get w() { return Math.max(1, v.canvas.clientWidth); }, get h() { return Math.max(1, v.canvas.clientHeight); },
    get height() { return 2 * v.camera.position.distanceTo(v.controls.target) * Math.tan((v.camera.fov * Math.PI) / 360); },
    viewProj() { v.camera.updateMatrixWorld(true); return new THREE.Matrix4().multiplyMatrices(v.camera.projectionMatrix, v.camera.matrixWorldInverse).multiply(new THREE.Matrix4().fromArray(M())).toArray(); },
    clip(r) {
      const d = v.camera.position.distanceTo(v.controls.target), need = d + r * 4 + 100;
      if (v.camera.far < need) { v.camera.far = need; v.camera.updateProjectionMatrix(); }
    },
    ray(sx, sy) {
      v.camera.updateMatrixWorld(true);
      const p = new THREE.Vector3((2 * sx) / cam.w - 1, 1 - (2 * sy) / cam.h, 0.5).unproject(v.camera), o = v.camera.position, d = p.sub(o).normalize();
      return { o: toE(o), d: dirTo(inv4(M()), [d.x, d.y, d.z]) };
    },
    fit(bb, dir = null) {   // bb and dir are in the engine's scene; the camera is placed in the viewer
      const m = M(), c = fromE([(bb.min[0] + bb.max[0]) / 2, (bb.min[1] + bb.max[1]) / 2, (bb.min[2] + bb.max[2]) / 2]), r = Math.max(Math.hypot(bb.max[0] - bb.min[0], bb.max[1] - bb.min[1], bb.max[2] - bb.min[2]) / 2, 0.01);
      // a given direction is meant with the vertical up (a standard view): taken as Z up in the viewer, whatever the turn
      let d = dir ? [dir[0], dir[2], -dir[1]] : v.camera.position.clone().sub(v.controls.target).toArray();
      const l = Math.hypot(...d) || 1; d = d.map((x) => x / l);
      const fovMin = (Math.min(v.camera.fov, v.camera.fov * v.camera.aspect) * Math.PI) / 360, dd = (r / Math.sin(fovMin)) * 1.08;
      v.controls.target.copy(c); v.camera.position.set(c.x + d[0] * dd, c.y + d[1] * dd, c.z + d[2] * dd);
      cam.clip(r); v.controls.update();
    },
    orbit(dx) { const t = v.controls.target, a = (dx * Math.PI) / 360, o = v.camera.position.clone().sub(t).applyAxisAngle(new THREE.Vector3(0, 1, 0), a); v.camera.position.copy(t).add(o); v.controls.update(); },
  };
  const bound = v.render.bind(v);
  let busy = false, radiusFn = null;
  const host = {
    id: 'bim', cam, renderer: v.renderer, canvas: v.canvas, frames: 0,
    scene: { add: (g) => { if (!wrap.parent) v.root.add(wrap); wrap.add(g); }, remove: (g) => { wrap.remove(g); if (!wrap.children.length) wrap.removeFromParent(); } },
    get data() { const o = ctx.cloud ? ctx.cloud.origin : [0, 0, 0], T = ctx.cloud ? placementOf(ctx).T : [0, 0, 0]; return { origin: { x: o[0] - T[0], y: o[1] - T[1], z: o[2] - T[2] }, exag: 1 }; },
    get draw() { return bound; },
    set draw(fn) {
      if (fn === bound) { delete v.render; return; }
      v.render = function () { if (busy) return bound(); busy = true; try { refresh(); fn(); } finally { busy = false; } };
    },
    get radius() { return radiusFn || (() => Math.max(20, v.box && !v.box.isEmpty() ? v.box.getSize(new THREE.Vector3()).length() / 2 : 20)); },
    set radius(fn) { radiusFn = fn; },
    invalidate: () => v.render(),
  };
  return { v, host, wrap };
}

export function app(ctx) {
  const v = find();
  if (!v) { current = null; return null; }
  return {
    show3D: async () => {},
    get view3d() { const cv = find(); if (!cv) return null; if (!current || current.v !== cv) current = build(cv, ctx); return { view: current.host }; },
  };
}

/** The model's box turned Z-up (x, −z, y), or null while no model is open. */
function hostBox() {
  const v = find(), b = v && v.box;
  if (!b || b.isEmpty()) return null;
  return { min: [b.min.x, -b.max.z, b.min.y], max: [b.max.x, -b.min.z, b.max.y] };
}
const cache = new Map();
export function placementOf(ctx) {
  const c = ctx.cloud;
  if (!c) return { T: [0, 0, 0], how: 'centre', M: YUP, F: tr(0, 0, 0) };
  const v = find(), turn = loadTurn(c.name || c.id);
  const key = [c.id, turnKey(turn), (v && v.docTag) || 0].join('|');   // kept while editing; worked out again for another model or another turn
  if (!cache.has(key)) cache.set(key, work(c, v, turn));
  return cache.get(key);
}
function work(c, v, turn) {
  const R = turnMatrix(turn, c.bounds.min, c.bounds.max), Q = modelFrame(v), hb = hostBox();
  const u = boxThrough(R, c.bounds);   // the turned cloud
  let how = 'centre', T = c.origin.slice(), A;   // A: file point → viewer
  if (hb) {
    const vb = v.box, mb = boxThrough(inv4(Q), { min: [vb.min.x, vb.min.y, vb.min.z], max: [vb.max.x, vb.max.y, vb.max.z] });   // the model's box in its own coordinates
    how = placement(c.origin, u, mb).how;
  }
  if (how === 'model') A = mul4(Q, R);
  else {
    const mid = (b, k) => (b.min[k] + b.max[k]) / 2;
    const d = [(hb ? mid(hb, 0) : 0) - mid(u, 0), (hb ? mid(hb, 1) : 0) - mid(u, 1), (hb ? hb.min[2] : 0) - u.min[2]];
    A = mul4(YUP, mul4(tr(...d), R));
    T = [c.origin[0] - mid(c.bounds, 0), c.origin[1] - mid(c.bounds, 1), c.origin[2] - c.bounds.min[2]];
  }
  const M = mul4(A, tr(c.origin[0] - T[0], c.origin[1] - T[1], c.origin[2] - T[2]));
  return { T, how, M, F: mul4(inv4(Q), A), turn };
}
/** "Which way is up" for the open cloud: the same turn BimCraft's own point cloud bar sets, remembered per file name. */
export function mountTurnFold(ctx) {
  const ui = turnControls({
    t: (k) => ctx.t('pcx.turn.' + k),
    onChange: (turn) => {
      if (!ctx.cloud) return;
      saveTurn(ctx.cloud.name || ctx.cloud.id, turn);
      clearSample();
      const view = ctx.view;
      view.setCloud(ctx.cloud).then(() => { ctx.emit('turned', turn); }, () => {});
    },
  });
  const box = document.createElement('details');
  box.className = 'pc-fold'; box.open = true; box.setAttribute('data-pcx-turn', '');
  const sum = document.createElement('summary'); sum.textContent = ctx.t('pcx.turn.title');
  const note = document.createElement('p'); note.className = 'pc-note'; note.textContent = ctx.t('pcx.turn.note');
  box.append(sum, ui.el, note);
  const sync = () => { box.hidden = !ctx.cloud; if (ctx.cloud) ui.show(loadTurn(ctx.cloud.name || ctx.cloud.id)); };
  ctx.on('cloud', sync); sync();
  return box;
}
export function dispose() { document.querySelectorAll('[data-canvas-wrap][data-view3d]').forEach((e) => e.removeAttribute('data-view3d')); current = null; cache.clear(); }

// ------------------------------------------------------------------ Compare with model (0.10 SU.1809)
/**
 * The model's elements as triangles in the cloud's Z-up scene (metres): every batch of every model layer of the viewer, the layer's matrix applied,
 * then Y up → Z up (x, −z, y). `key` is the viewer's element key (the one the app's selection, schedules and Verification use); the name and
 * GlobalId come from window.bimcraftKeyInfo(key) when the app offers it, else the key stands for the name.
 */
export function model(ctx) {
  const v = find(), sceneM = ctx && ctx.cloud ? placementOf(ctx).M : YUP;
  if (!v || !v.layers || !v.layers.size) return null;
  const by = new Map(), info = typeof window.bimcraftKeyInfo === 'function' ? window.bimcraftKeyInfo : null;
  const e = new THREE.Vector3(), toScene = new THREE.Matrix4().fromArray(inv4(sceneM));   // the viewer → the engine's scene
  for (const L of v.layers.values()) {
    const M = L.group.matrix;
    for (const b of L.batches) {
      const P = b.positions, I = b.indices, ids = b.triIds;
      if (!P || !I || !ids) continue;
      const W = new Float64Array(P.length);   // the batch's vertices, in the viewer's world, turned Z up
      for (let i = 0; i < P.length; i += 3) { e.set(P[i], P[i + 1], P[i + 2]).applyMatrix4(M).applyMatrix4(toScene); W[i] = e.x; W[i + 1] = e.y; W[i + 2] = e.z; }
      for (let t = 0; t < I.length / 3; t++) {
        const key = ids[t];
        let a = by.get(key); if (!a) by.set(key, a = []);
        for (let k = 0; k < 3; k++) { const o = 3 * I[3 * t + k]; a.push(W[o], W[o + 1], W[o + 2]); }
      }
    }
  }
  const elements = [];
  for (const [key, a] of by) { const i = info ? info(key) || {} : {}; elements.push({ key, name: i.name || '', guid: i.guid || '', tris: Float32Array.from(a) }); }
  return elements.length ? { elements } : null;
}
export function modelBounds(ctx) {
  const v = find(), b = v && v.box;
  if (!b || b.isEmpty()) return null;
  return boxThrough(inv4(ctx && ctx.cloud ? placementOf(ctx).M : YUP), { min: [b.min.x, b.min.y, b.min.z], max: [b.max.x, b.max.y, b.max.z] });
}

let sampleLayer = null;
export function clearSample() {
  if (!sampleLayer) return;
  sampleLayer.removeFromParent(); sampleLayer.geometry.dispose(); sampleLayer.material.dispose(); sampleLayer = null;
  const v = find(); if (v) v.render();
}
/** The compared points, coloured by band, hung under the cloud's Z-up group so they sit where the cloud and the model are. */
export function showSample(ctx, report, rgb) {
  clearSample();
  const v = find(); if (!v || !current || current.v !== v) { const ap = app(ctx); void (ap && ap.view3d); }
  if (!v || !current) return;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(report.sample.pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(Float32Array.from(rgb, (c) => c / 255), 3));
  const m = new THREE.PointsMaterial({ size: 3, sizeAttenuation: false, vertexColors: true, depthTest: true });
  sampleLayer = new THREE.Points(g, m); sampleLayer.frustumCulled = false; sampleLayer.name = 'pointcloud-compare';
  if (!current.wrap.parent) v.root.add(current.wrap);
  current.wrap.add(sampleLayer);
  v.render();
}
export function select(keys) {
  const v = find();
  if (!v || !keys.length) return;
  v.select(keys);
  v.render();
}
/** BK.49: elements the scan matched within tolerance become field-verified, method scan, through the app's own Verification (verify-ui.js). */
export function verify(keys, { note = '' } = {}) {
  const api = window.bimcraftVerify;
  if (!api || typeof api.fromScan !== 'function') return null;
  const r = api.fromScan(keys, { note });
  return Array.isArray(r) ? r.length : (typeof r === 'number' ? r : keys.length);
}
