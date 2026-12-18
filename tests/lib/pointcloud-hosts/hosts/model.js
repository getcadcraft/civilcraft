/* SPDX-License-Identifier: Apache-2.0 */
/**
 * hosts/model.js — the ModelCraft adapter of the Point clouds add-on (MW.974; copied to modelcraft/dev/addons/pointcloud/host.js by
 * tools/pointcloud-adapters/sync.mjs). ModelCraft's view is Z up in metres with its own Camera (window.modelcraft), so the glue is:
 *   the view      the cloud hangs in view.scene under a group scaled by the cloud file's unit; view.draw() is wrapped so tiles are picked each frame;
 *                 the model's section cut and section box cut the cloud too
 *   the picking   snapExtra on the tools' host: a scan point (or a plane fitted to the points around the pointer) as an inference
 *   the file      openScan(file): what File > Import and drag-and-drop call for scan files
 *   the model     a link to the open cloud and its place is kept in the model file (window.ccDocData('pointcloud')), and reopened with it;
 *                 by the person's choice the scan file itself too (compressed), so another computer can rebuild the cloud from the model file
 * The file readers ModelCraft does not have are the add-on's own copies in app/. No ground classification here (ground = false).
 */
import * as THREE from 'three';
import * as las from './app/las.js';
import { setT } from './app/i18n.js';
import { placement } from './common.js';
import { pickCloud, fitPlane, squareUp } from './snap.js';
import { boxContains } from '../../section-box.js';
import { mmul, invert, apply, translation, rotation, scaling } from '../../vec.js';

export const ground = false;
export const noteKey = 'pcx.note.model';
export const accept = '.las,.laz,.e57,.ply,.obj,.usdz,.usdc,.glb,.pcd,.ptx,.xyz,.pts';
export const engineDeps = () => ({ las });
export const readers = () => import('./app/pointcloud.js');
export const e57 = () => import('./app/e57.js');

const UNIT_M = { m: 1, ft: 0.3048, ftUS: 1200 / 3937, usft: 1200 / 3937 };
/** Metres in one unit of the open cloud (what its file states, or what was answered when it was built). */
const unitOf = (c) => (c && c.meta && UNIT_M[c.meta.unit]) || 1;
const mc = () => window.modelcraft || null;

let current = null;   // { view, host }
let link = null;      // the model file's saved link: { id, file, T, how, unit }
const cache = new Map();

// ------------------------------------------------------------------ where the person put the scan
const PLACE0 = Object.freeze({ x: 0, y: 0, z: 0, turn: 0, scale: 1, hidden: false });
let place = { ...PLACE0 };
/** A saved or typed adjustment, made safe. */
function cleanPlace(p) {
  const n = (v, d) => (Number.isFinite(Number(v)) && Math.abs(Number(v)) < 1e9 ? Number(v) : d);
  return { x: n(p?.x, 0), y: n(p?.y, 0), z: n(p?.z, 0), turn: n(p?.turn, 0), scale: n(p?.scale, 1) > 0 ? n(p?.scale, 1) : 1, hidden: !!p?.hidden };
}
/** Engine scene (file units) → model meters: the file's unit, then the person's scale and turn about the middle of the scan, then their move. */
function sceneMatrix(ctx) {
  const c = ctx.cloud, k = unitOf(c);
  if (!c) return scaling(k);
  const T = placementOf(ctx).T;
  const mid = [0, 1, 2].map((i) => k * ((c.bounds.min[i] + c.bounds.max[i]) / 2 - c.origin[i] + T[i]));
  const turned = mmul(rotation([0, 0, 1], (place.turn * Math.PI) / 180, mid), scaling(place.scale, mid));
  return mmul(translation([place.x, place.y, place.z]), mmul(turned, scaling(k)));
}

/** ModelCraft's camera as the engine sees it: every point and length taken back through M. */
function engineCamera(cam, ctx) {
  const M = sceneMatrix(ctx), inv = invert(M), k = unitOf(ctx.cloud) * place.scale;
  const down = (p) => apply(inv, p), up = (p) => apply(M, p);
  return {
    get eye() { return down(cam.eye); }, set eye(p) { cam.eye = up(p); },
    get target() { return down(cam.target); }, set target(p) { cam.target = up(p); },
    get fov() { return cam.fov; }, get persp() { return cam.persp; }, get w() { return cam.w; }, get h() { return cam.h; },
    get height() { return cam.height / k; },
    viewProj() { return mmul(cam.viewProj(), M); },
    clip(r) { cam.clip(Math.max(r * k, current?.view.radius || 20)); },
    ray(x, y) { const r = cam.ray(x, y), o = down(r.o), q = down([r.o[0] + r.d[0], r.o[1] + r.d[1], r.o[2] + r.d[2]]), d = [q[0] - o[0], q[1] - o[1], q[2] - o[2]], l = Math.hypot(...d) || 1; return { o, d: d.map((v) => v / l) }; },
    fit(bb, dir) {
      const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < 8; i++) {
        const p = up([(i & 1 ? bb.max : bb.min)[0], (i & 2 ? bb.max : bb.min)[1], (i & 4 ? bb.max : bb.min)[2]]);
        for (let a = 0; a < 3; a++) { min[a] = Math.min(min[a], p[a]); max[a] = Math.max(max[a], p[a]); }
      }
      cam.fit({ min, max }, dir);
    },
    orbit(dx, dy) { cam.orbit(dx, dy || 0); },
  };
}

const group = () => current && current.view.scene.children.find((o) => o.name === 'pointcloud-units');

/** The cloud's own shader learns the view's clipping planes (the section cut and the section box). */
function clipMaterial(m, planes) {
  if (!m.userData.ccClip) {
    m.userData.ccClip = true;
    m.vertexShader = '#include <clipping_planes_pars_vertex>\n' + m.vertexShader.replace(/vec4 mv = modelViewMatrix \* vec4\(position, 1\.0\);/, 'vec4 mv = modelViewMatrix * vec4(position, 1.0); vec4 mvPosition = mv;\n    #include <clipping_planes_vertex>\n   ');
    m.fragmentShader = '#include <clipping_planes_pars_fragment>\n' + m.fragmentShader.replace('void main(){', 'void main(){\n    #include <clipping_planes_fragment>\n    ');
    m.clipping = true;
    m.needsUpdate = true;
  }
  m.clippingPlanes = planes;
}

function build(app, ctx) {
  const view = app.view, bound = view.draw.bind(view);
  const wrap = new THREE.Group(); wrap.name = 'pointcloud-units';
  let radiusFn = null;
  wrap.matrixAutoUpdate = false;
  const refresh = () => { wrap.matrix.fromArray(sceneMatrix(ctx)); wrap.matrixWorldNeedsUpdate = true; wrap.visible = !place.hidden; wrap.updateMatrixWorld(true); };
  const host = {
    id: 'model', renderer: view.renderer, canvas: view.gl, frames: 0,
    get cam() { refresh(); return engineCamera(app.cam, ctx); },
    scene: { add: (g) => { if (!wrap.parent) view.scene.add(wrap); wrap.add(g); }, remove: (g) => { wrap.remove(g); if (!wrap.children.length) wrap.removeFromParent(); } },
    get data() { const o = ctx.cloud ? ctx.cloud.origin : [0, 0, 0], T = ctx.cloud ? placementOf(ctx).T : [0, 0, 0]; return { origin: { x: o[0] - T[0], y: o[1] - T[1], z: o[2] - T[2] }, exag: 1 }; },
    get draw() { return bound; },
    set draw(fn) {
      if (fn === bound) { delete view.draw; return; }
      view.draw = function () {
        if (radiusFn && ctx.cloud) view.radius = Math.max(view.radius || 20, radiusFn() * unitOf(ctx.cloud));
        refresh();
        wrap.traverse((o) => { if (o.isPoints) clipMaterial(o.material, view.clip); });
        fn();
      };
    },
    get radius() { return radiusFn || (() => (view.radius || 20) / unitOf(ctx.cloud)); },
    set radius(fn) { radiusFn = fn === host._r0 ? null : fn; },
    invalidate: () => view.invalidate(),
  };
  host._r0 = host.radius;
  return { view, host };
}

export function app(ctx) {
  const a = mc();
  if (!a || !a.view) return null;   // no WebGL: ModelCraft has no 3D view to draw in
  return {
    show3D: async () => {},
    get view3d() {
      if (!current || current.view !== a.view) {
        current = build(a, ctx);
        a.view.gl.parentElement?.setAttribute('data-view3d', '');   // the add-on's lasso and box tools look for the 3D area by this
      }
      return { view: current.host };
    },
  };
}

/** The model's box in the cloud's units, or null while it is empty. */
function hostBox(k) {
  const b = mc()?.model.bbox();
  return b && b.min && Number.isFinite(b.min[0]) && b.max[0] >= b.min[0] ? { min: b.min.map((v) => v / k), max: b.max.map((v) => v / k) } : null;
}
export function placementOf(ctx) {
  const c = ctx.cloud;
  if (!c) return { T: [0, 0, 0], how: 'centre' };
  if (!cache.has(c.id)) {
    // a model that already knows where this scan sits keeps it there, whatever has been drawn since
    const kept = link && (link.id === c.id || link.file === (c.meta?.name || c.id)) && Array.isArray(link.T) && link.T.every(Number.isFinite);
    cache.set(c.id, kept ? { T: link.T.slice(), how: link.how === 'model' ? 'model' : 'centre' } : placement(c.origin, c.bounds, hostBox(unitOf(c))));
  }
  return cache.get(c.id);
}

// ------------------------------------------------------------------ snapping
const MODEL_KINDS = new Set(['end', 'mid', 'center', 'guidept', 'origin', 'edge', 'guide']);   // the model's own points and lines win
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

function tiles() {
  const g = group(), out = [];
  if (!g) return out;
  g.traverseVisible((o) => {
    if (!o.isPoints) return;
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    const b = o.geometry.boundingBox;
    out.push({ pos: o.geometry.attributes.position.array, m: o.matrixWorld.elements, box: { min: [b.min.x, b.min.y, b.min.z], max: [b.max.x, b.max.y, b.max.z] } });
  });
  return out;
}

/** What the section cut or box leaves of the model is what can be snapped to. */
function keeper() {
  const m = mc().model, box = m.activeBox?.(), cut = m.activeCut?.();
  return box ? (p) => boxContains(box, p, 1e-6) : cut ? (p) => dot(sub(p, cut.p), cut.n) <= 1e-9 : null;
}

/**
 * The inference at pixel (ev.x, ev.y) with the scan taken into account: `r` is what the model alone gave. A scan point under the
 * pointer is a point snap; with none close enough but a flat patch of points around, the plane through them is.
 */
function snap(ctx, ev, r, opts) {
  const a = mc();
  if (!ctx.cloud || !a || MODEL_KINDS.has(r.kind)) return r;
  const cam = a.cam, radius = opts.radius || 12;
  const got = pickCloud(tiles(), cam.viewProj(), cam.w, cam.h, ev.x, ev.y, radius, keeper());
  if (!got) return r;
  const ray = cam.ray(ev.x, ev.y), depth = (p) => dot(sub(p, ray.o), ray.d);
  let p = got.point, kind = 'cloud';
  const around = p || got.near[0], reach = 3 * radius * cam.pixelSize(around);
  const fit = fitPlane(got.near.filter((q) => Math.hypot(...sub(q, around)) <= reach));
  const flat = fit && fit.flatness < 0.2 ? squareUp(fit.n) : null;
  if (!p) {
    if (!flat) return r;
    const den = dot(ray.d, flat);
    if (Math.abs(den) < 0.05) return r;
    const s = dot(sub(fit.c, ray.o), flat) / den;
    if (!(s > 0)) return r;
    p = [ray.o[0] + ray.d[0] * s, ray.o[1] + ray.d[1] * s, ray.o[2] + ray.d[2] * s];
    kind = 'cloudplane';
  }
  if (r.kind === 'face' && depth(p) > depth(r.p) * 1.001 + 0.01) return r;   // behind a face of the model: hidden
  const n = flat || null, face = n ? { n, plane: { n, d: dot(n, p) }, tris: [] } : undefined;
  if (r.kind === 'lock' && opts.from && r.dir) {
    const s = dot(sub(p, opts.from), r.dir);
    return { ...r, p: [opts.from[0] + r.dir[0] * s, opts.from[1] + r.dir[1] * s, opts.from[2] + r.dir[2] * s] };
  }
  return { p, kind, tip: ctx.t(kind === 'cloud' ? 'pcx.snap.point' : 'pcx.snap.plane'), face };
}

// ------------------------------------------------------------------ opening a scan, and the model's link to it
/** Read a scan file, tile it into this browser's storage and show it. */
export async function openScan(ctx, file) {
  const info = await ctx.PC.inspect(file);
  let unit = info.unit || (info.crs && info.crs.unit && info.crs.unit !== 'deg' ? info.crs.unit : null);
  if (!unit && /\.e57$/i.test(file.name)) unit = 'm';   // the format is in metres
  if (!unit && window.ccImportUnits) {
    const a = await window.ccImportUnits.resolve({ file, format: ctx.t('pc.units.format'), stated: null, choices: ['m', 'ft', 'usft'], suggest: 'm', say: (s) => ctx.status(s) });
    if (!a) return null;
    unit = a.unit === 'usft' ? 'ftUS' : a.unit;
  }
  const id = 'c' + Date.now().toString(36), name = file.name;
  ctx.status(ctx.t('pc.progress.start'));
  await ctx.PC.buildCloud(file, ctx.getStore(), { id, name, unit: unit || null, progress: (f) => ctx.status(Math.round(f * 100) + ' %') });
  const cloud = await ctx.PC.openCloud(ctx.getStore(), id);
  await ctx.setCloud(cloud);
  ctx.status(ctx.t('pc.opened', { name, count: cloud.count.toLocaleString('en-US') }) + ' ' + ctx.t('pc.opened.units', { unit: ctx.unitWord() }));
  ctx.refreshCloudList?.();
  return cloud;
}

/** Write the link and the place into the model file (an unchanged link changes nothing). */
function keep(ctx) {
  const c = ctx.cloud, doc = window.ccDocData?.('pointcloud');
  if (!c || !doc) return;
  const at = placementOf(ctx);
  link = { id: c.id, file: c.meta?.name || c.id, T: at.T.slice(), how: at.how, place: { ...place } };
  doc.setData('link', link);
}

// ------------------------------------------------------------------ keeping the scan itself in the model file (by choice)
/** What the model file has room for: the scan compressed and written as text (an add-on's data in a .modelcraft file ends at 8 MB). */
export const KEEP_MAX = 8 * 1000 * 1000;
const UNPACK_MAX = 200 * 1024 * 1024;   // a model file is untrusted: stop unpacking here
const files = new Map();   // cloud id → the scan file it was built from, while this page is open

/** Bytes of `blob` through a gzip stream; null when the result passes `max`. */
async function through(blob, stream, max) {
  const reader = blob.stream().pipeThrough(stream).getReader(), parts = [];
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    n += value.length;
    if (n > max) { reader.cancel().catch(() => {}); return null; }
    parts.push(value);
  }
  return new Blob(parts);
}
/** A file as the text kept in the model, or null when it does not fit. */
export async function packScan(file, max = KEEP_MAX) {
  const z = await through(file, new CompressionStream('gzip'), Math.floor(max / 4) * 3);
  if (!z) return null;
  const b = new Uint8Array(await z.arrayBuffer());
  let bin = '';
  for (let i = 0; i < b.length; i += 0x8000) bin += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
  return btoa(bin);
}
/** The kept text back as the file, or null when it is not readable. */
export async function unpackScan(data, name) {
  try {
    if (typeof data !== 'string' || data.length > KEEP_MAX) return null;
    const out = await through(new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))]), new DecompressionStream('gzip'), UNPACK_MAX);
    return out ? new File([out], name) : null;
  } catch { return null; }
}
const docData = () => window.ccDocData?.('pointcloud') || null;
/** The kept scan of this cloud, or null. */
function keptFor(c) {
  const k = docData()?.data('scan');
  return k && typeof k.name === 'string' && c && (k.id === c.id || k.name === (c.meta?.name || c.id)) ? k : null;
}
function pickScanFile() {
  return new Promise((done) => {
    const i = document.createElement('input'); i.type = 'file'; i.accept = accept; i.setAttribute('data-pcx-keepfile', ''); i.hidden = true;
    i.addEventListener('change', () => { i.remove(); done(i.files[0] || null); });
    i.addEventListener('cancel', () => { i.remove(); done(null); });
    document.body.append(i); i.click();
  });
}
/** Put the open cloud's scan file into the model file. → true when it is there. */
export async function keepScan(ctx, given) {
  const c = ctx.cloud, doc = docData();
  if (!c || !doc) return false;
  const name = c.meta?.name || c.id;
  const file = given || files.get(c.id) || await pickScanFile();
  if (!file) return false;
  if (file.name !== name) { ctx.status(ctx.t('pcx.keep.other', { file: name })); return false; }
  const data = await packScan(file);
  if (ctx.cloud !== c) return false;
  if (!data || !doc.setData('scan', { id: c.id, name, unit: c.meta?.unit || null, data })) { ctx.status(ctx.t('pcx.keep.big', { file: name })); return false; }
  ctx.status(ctx.t('pcx.keep.done', { file: name, size: (data.length / 1e6).toFixed(1) }));
  return true;
}

/** "Place the scan": show or hide it, move, turn about the vertical and scale it. The panel puts this among its folds. */
export function mountTurnFold(ctx) {
  const box = document.createElement('details');
  box.className = 'pc-fold'; box.open = true; box.setAttribute('data-pcx-place', '');
  const sum = document.createElement('summary'); sum.textContent = ctx.t('pcx.place.title'); box.append(sum);
  const row = (key, input) => { const l = document.createElement('label'); l.className = 'pc-field'; const s = document.createElement('span'); s.className = 'pc-field-l'; s.textContent = ctx.t('pcx.place.' + key); l.append(s, input); box.append(l); };
  const changed = () => { keep(ctx); current?.view.invalidate(); };
  const show = document.createElement('input'); show.type = 'checkbox'; show.setAttribute('data-pcx-show', '');
  show.addEventListener('change', () => { place.hidden = !show.checked; changed(); });
  row('show', show);
  const inputs = {};
  for (const key of ['x', 'y', 'z', 'turn', 'scale']) {
    const i = document.createElement('input'); i.type = 'number'; i.step = 'any'; i.setAttribute('data-pcx-' + key, '');
    i.addEventListener('change', () => { place = cleanPlace({ ...place, [key]: i.value === '' ? PLACE0[key] : i.value }); sync(); changed(); });
    inputs[key] = i; row(key, i);
  }
  const reset = document.createElement('button'); reset.type = 'button'; reset.className = 'btn-line'; reset.setAttribute('data-pcx-reset', ''); reset.textContent = ctx.t('pcx.place.reset');
  reset.addEventListener('click', () => { place = { ...PLACE0 }; sync(); changed(); });
  box.append(reset);
  const kept = document.createElement('input'); kept.type = 'checkbox'; kept.setAttribute('data-pcx-keep', '');
  kept.addEventListener('change', async () => {
    if (!kept.checked) { docData()?.setData('scan', null); return; }
    kept.disabled = true;
    try { await keepScan(ctx); } catch (e) { ctx.status(ctx.err(e)); }
    kept.disabled = false; sync();
  });
  row('keep', kept);
  const note = document.createElement('p'); note.className = 'pc-note'; note.textContent = ctx.t('pcx.keep.note'); box.append(note);
  function sync() { box.hidden = !ctx.cloud; kept.checked = !!keptFor(ctx.cloud); show.checked = !place.hidden; for (const [k, i] of Object.entries(inputs)) i.value = String(place[k]); }
  ctx.on('cloud', sync); ctx.on('placed', sync); sync();
  return box;
}

/** Called once when the add-on goes on. */
export function attach(ctx, api) {
  const a = mc();
  if (!a) return;
  setT(api.t);
  // the panel's Build button and openScan both come through here: remember the file, in case it is to be kept in the model
  const build0 = ctx.PC;
  ctx.PC = { ...build0, buildCloud: async (file, store, o) => { const out = await build0.buildCloud(file, store, o); if (o?.id && typeof file?.name === 'string') files.set(o.id, file); return out; } };
  ctx.openScan = (file) => openScan(ctx, file).catch((e) => { ctx.status(ctx.err(e)); a.host.print?.(ctx.err(e)); return null; });
  a.host.snapExtra = (ev, r, opts) => snap(ctx, ev, r, opts);
  const doc = window.ccDocData ? window.ccDocData('pointcloud') : null;
  let loading = false;
  ctx.on('cloud', (c) => {
    if (!c) return;
    // a scan that is not the one the model knows starts where it lies
    const name = c.meta?.name || c.id;
    if (!link || (link.id !== c.id && link.file !== name)) place = { ...PLACE0 };
    keep(ctx);
    // the model file keeps one scan: another one opened takes the first out, and says so
    const held = doc?.data('scan');
    if (held && !keptFor(c)) { doc.setData('scan', null); ctx.status(ctx.t('pcx.keep.dropped', { file: String(held.name).slice(0, 200) })); ctx.emit('placed'); }
  });
  const reopen = async () => {
    const saved = doc.data('link');
    cache.clear();
    if (!saved || typeof saved.id !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(saved.id)) {
      link = null; place = { ...PLACE0 };
      if (ctx.cloud) await ctx.setCloud(null);
      return;
    }
    link = { id: saved.id, file: String(saved.file || '').slice(0, 200), T: saved.T, how: saved.how, place: cleanPlace(saved.place) };
    place = { ...link.place };
    ctx.emit('placed');
    if (ctx.cloud && ctx.cloud.id === link.id) { current?.view.invalidate(); return; }
    if (loading) return;
    loading = true;
    try {
      if (ctx.cloud) await ctx.setCloud(null);
      const meta = await ctx.getStore().get('cct/' + link.id + '/cloud.json');
      if (!meta) {   // not in this browser: build it again from the scan the model file keeps, if it does
        const k = doc.data('scan');
        const file = k && k.id === link.id ? await unpackScan(k.data, link.file) : null;
        if (!file) throw new Error('missing');   // i18n-ignore: caught below
        ctx.status(ctx.t('pc.progress.start'));
        await ctx.PC.buildCloud(file, ctx.getStore(), { id: link.id, name: link.file, unit: typeof k.unit === 'string' && Object.hasOwn(UNIT_M, k.unit) ? k.unit : null });
      }
      const cloud = await ctx.PC.openCloud(ctx.getStore(), link.id);
      await ctx.view.attach();
      await ctx.setCloud(cloud);
    } catch (e) {
      const msg = ctx.t('pcx.link.missing', { file: link.file });
      ctx.status(msg); a.host.print?.(msg);
    } finally { loading = false; }
  };
  if (doc) { ctx.api.onDeactivate(doc.onOpen(() => { reopen(); })); if (doc.data('link')) reopen(); }
}

export function dispose() {
  const a = mc();
  if (a) delete a.host.snapExtra;
  group()?.removeFromParent();
  a?.view?.gl.parentElement?.removeAttribute('data-view3d');
  current = null; link = null; place = { ...PLACE0 }; cache.clear(); files.clear();
}
