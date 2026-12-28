/* SPDX-License-Identifier: Apache-2.0 */
/**
 * ifc-frames.mjs: frames and a film of an IFC model with no window (MW.1377; `cadcraft bim --frames / --movie` and the tool
 * ifc_render_frames). A turntable, a camera path, the file's saved 3D views or a saved walk, a build-up (by level, by the 4D
 * schedule in the file, or in file order), in one of four styles. Pictures by ifc-raster.mjs, films by movie-write.mjs.
 *
 *   renderFrames(session, opts, io) -> { frames, wrote, kept, fps, from, to, width, height, style, msPerFrame, folder?, movie?, elements, notes }
 *   opts   the names of the command line's flags in camelCase (see OPTIONS below); cameraPath = [{ t, eye, target, up?, fov? }]
 *   io     { folder, movie, check(file) -> the real path to write, or throws; write(file, bytes); progress(done, of, ms), maxFrames }
 *
 * Points and directions that a person gives or reads (around, camera path keys, frames.json) are in the file's own axes, Z up,
 * in metres; the drawing code works with Y up (scene() and world() change between them).
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { load } from './apps.mjs';
import { meshModel } from './ifc-mesh.mjs';
import { renderView, encodePng, STYLES, VIEWS } from './ifc-raster.mjs';
import { apngBytes, aviBytes, decodePng, jpegBytes } from './movie-write.mjs';

export const MOVIE_TYPES = ['gif', 'png', 'apng', 'avi'];
export const BUILD_UPS = ['level', 'schedule', 'order'];
export const OPTIONS = ['turntable', 'turns', 'elevation', 'around', 'cameraPath', 'views', 'walk', 'view', 'hold', 'move', 'buildUp', 'fps', 'seconds', 'width', 'height', 'style', 'from', 'to', 'every', 'overwrite', 'loop'];
const MAX_KEYS = 2000, FIT_FOV = 35;
const lerp = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
const unit = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };
const scene = (p) => [p[0], p[2], -p[1]];          // file axes (Z up) → drawing axes (Y up)
const world = (p) => [p[0], -p[2], p[1]];
const r6 = (p) => p.map((v) => Math.round(v * 1e6) / 1e6 || 0);
const ease = (f) => (f < 0.5 ? 4 * f * f * f : 1 - Math.pow(-2 * f + 2, 3) / 2);

const fail = (m) => { const e = new Error(m); e.usage = true; return e; };
function number(o, key, { min, max, dflt, int = false }) {
  if (o[key] === undefined || o[key] === null) return dflt;
  const n = typeof o[key] === 'number' ? o[key] : (String(o[key]).trim() === '' ? NaN : Number(o[key]));
  if (!Number.isFinite(n) || n < min || n > max || (int && !Number.isInteger(n))) throw fail(key + ' is ' + (int ? 'a whole number' : 'a number') + ' from ' + min + ' to ' + max + '.');
  return n;
}
const triple = (v, what) => { const a = (Array.isArray(v) ? v : String(v).split(',')).map(Number); if (a.length !== 3 || !a.every((x) => Number.isFinite(x) && Math.abs(x) < 1e7)) throw fail(what + ' is three numbers x,y,z in metres.'); return a; };

/** The camera keys of a path file: times rising from the first, eye and target in file axes. Untrusted. */
export function readKeys(j) {
  const list = Array.isArray(j) ? j : j?.keys;
  if (!Array.isArray(list) || !list.length || list.length > MAX_KEYS) throw fail('A camera path is a list of 1 to ' + MAX_KEYS + ' keys { "t", "eye": [x, y, z], "target": [x, y, z] }.');
  let last = -Infinity;
  return list.map((k, i) => {
    const t = Number(k?.t);
    if (!Number.isFinite(t) || t < 0 || t > 86400 || t <= last) throw fail('Camera path key ' + (i + 1) + ': "t" is seconds, 0 or more, later than the key before.');
    last = t;
    const eye = triple(k.eye ?? '', 'Camera path key ' + (i + 1) + ' "eye"'), target = triple(k.target ?? '', 'Camera path key ' + (i + 1) + ' "target"');
    if (Math.hypot(eye[0] - target[0], eye[1] - target[1], eye[2] - target[2]) < 1e-6) throw fail('Camera path key ' + (i + 1) + ': the eye and the target are the same point.');
    const up = k.up === undefined ? [0, 0, 1] : triple(k.up, 'Camera path key ' + (i + 1) + ' "up"');
    const fov = k.fov === undefined ? 45 : Number(k.fov);
    if (!(fov >= 5 && fov <= 150)) throw fail('Camera path key ' + (i + 1) + ': "fov" is 5 to 150 degrees, up and down.');
    return { t, eye: scene(eye), target: scene(target), up: scene(up), fov };
  });
}
/** Catmull-Rom through the keys, timed by their t: passes through every key; two keys give a straight move. */
export function pathAt(keys, t) {
  const n = keys.length;
  if (t <= keys[0].t) return keys[0];
  if (t >= keys[n - 1].t) return keys[n - 1];
  let i = 1;
  while (keys[i].t < t) i++;
  const a = keys[i - 1], b = keys[i], d = b.t - a.t, u = (t - a.t) / d, u2 = u * u, u3 = u2 * u;
  const slope = (j, key) => { const p = keys[Math.max(0, j - 1)], q = keys[Math.min(n - 1, j + 1)]; return p[key].map((v, c) => (q[key][c] - v) / (q.t - p.t)); };
  const curve = (key) => { const m0 = slope(i - 1, key), m1 = slope(i, key); return a[key].map((v, c) => (2 * u3 - 3 * u2 + 1) * v + (u3 - 2 * u2 + u) * d * m0[c] + (-2 * u3 + 3 * u2) * b[key][c] + (u3 - u2) * d * m1[c]); };
  return { eye: curve('eye'), target: curve('target'), up: unit(lerp(a.up, b.up, u)), fov: a.fov + (b.fov - a.fov) * u };
}

/** The camera that shows the whole model from direction `dir`: far enough that its ball fits the narrower side. */
function fitted(dir, center, radius, width, height) {
  const half = FIT_FOV * Math.PI / 360, narrow = Math.min(half, Math.atan(Math.tan(half) * width / height));
  const d = radius / Math.sin(narrow) * 1.02, u = unit(dir);
  return { eye: center.map((v, i) => v + u[i] * d), target: center, up: Math.abs(u[1]) > 0.999 ? [0, 0, -1] : [0, 1, 0], fov: FIT_FOV };
}
/** A saved view or walk sample { pos, dir, fov } (file axes) as a camera. */
const fromView = (v, fov) => { const eye = scene(v.pos), dir = unit(scene(v.dir)); return { eye, target: eye.map((x, i) => x + dir[i]), up: [0, 1, 0], fov: v.fov || fov || 60 }; };

async function savedViews(session) {
  const { readViews, viewAt } = await load('bimcraft', 'views-bim.js');
  await session.editor();
  return { ...readViews(session.ifc, session.mid), viewAt };
}

/** When each element appears: visible(i, n) → the Set of element ids shown at frame i of n. */
async function buildUp(mode, session, m, list) {
  if (!mode) { const all = new Set(list.map((t) => t.id)); return () => all; }
  if (!BUILD_UPS.includes(mode)) throw fail('--build-up is ' + BUILD_UPS.join(', ') + '.');
  if (mode === 'order') {
    const ids = list.map((t) => t.id).sort((a, b) => a - b);
    return (i, n) => new Set(ids.slice(0, i >= n - 1 ? ids.length : Math.max(1, Math.round((i + 1) * ids.length / n))));
  }
  if (mode === 'level') {
    const elevation = new Map(m.M.storeys.map((s) => [s.id, s.elevation]));
    const lowest = m.M.storeys.length ? m.M.storeys[0].elevation : 0;
    const of = (t) => (elevation.has(t.storey) ? elevation.get(t.storey) : lowest);   // in no level: with the lowest
    const levels = [...new Set(list.map(of))].sort((a, b) => a - b);
    return (i, n) => {
      const shown = i >= n - 1 && n > 1 ? levels.length : Math.min(levels.length, 1 + Math.floor(i * levels.length / n));
      const top = levels[shown - 1];
      return new Set(list.filter((t) => of(t) <= top).map((t) => t.id));
    };
  }
  await session.editor();
  const { readPlanIfc } = await load('bimcraft', 'cost5d-ifc.js');
  const plan = readPlanIfc(session.ifc, session.mid);
  const starts = new Map();
  for (const task of plan.tasks) for (const row of task.rows) {
    const id = session.byGuid(row.value);
    if (id !== null && (!starts.has(id) || task.start < starts.get(id))) starts.set(id, task.start);
  }
  // an element made of parts (a stair, a curtain wall) takes the date its whole has
  const own = list.filter((t) => starts.has(t.id));
  if (!plan.hasSchedule || !own.length) throw new Error(plan.hasSchedule ? 'The 4D schedule in this file names none of the elements that can be drawn, so there is no build-up by schedule. Use --build-up level or order.' : 'This file has no 4D schedule (IfcTask with dates), so there is no build-up by schedule. Use --build-up level or order.');
  const first = Math.min(...plan.tasks.map((t) => t.start)), last = Math.max(...own.map((t) => starts.get(t.id)));
  const untasked = list.length - own.length;
  if (untasked) m.notes.push(untasked + ' elements are in no task of the schedule: they show from the first frame.');
  return (i, n) => {
    const day = n <= 1 || i >= n - 1 ? Infinity : first + Math.floor((last - first) * i / (n - 1));
    return new Set(list.filter((t) => !starts.has(t.id) || starts.get(t.id) <= day).map((t) => t.id));
  };
}

/** The motion asked for: { frames: how many in all, loop: may --to go past the end, camera(k) }. */
async function motion(session, o, box, fps, width, height) {
  const kinds = [o.turntable && 'turntable', o.cameraPath && 'path', o.views && 'views', o.walk && 'walk'].filter(Boolean);
  if (kinds.length > 1) throw fail('Give one motion: --turntable, --path, --views or --walk.');
  if (o.view && kinds.length) throw fail('--view is a still camera: it does not go with --' + kinds[0] + '.');
  if (!kinds.length && !o.buildUp) throw fail('Say what moves: --turntable, --path <keys.json>, --views <names|all>, --walk <name> or --build-up level|schedule|order.');
  if (!o.turntable && ['turns', 'elevation', 'around'].some((k) => o[k] !== undefined)) throw fail('--turns, --elevation and --around go with --turntable.');
  if (!o.views && ['hold', 'move'].some((k) => o[k] !== undefined)) throw fail('--hold and --move go with --views.');
  const seconds = number(o, 'seconds', { min: 0.01, max: 3600, dflt: null });
  if (o.turntable) {
    const turns = number(o, 'turns', { min: -100, max: 100, dflt: 1 }), elev = number(o, 'elevation', { min: -89, max: 89, dflt: 20 }) * Math.PI / 180;
    const center = o.around === undefined ? box.center : scene(triple(o.around, '--around'));
    const radius = o.around === undefined ? box.radius : box.radius + Math.hypot(...center.map((v, i) => v - box.center[i]));
    const n = Math.max(1, Math.round((seconds ?? 10) * fps));
    return { frames: n, loop: true, camera: (k) => { const az = Math.PI / 4 + 2 * Math.PI * ((turns * k / n) % 1); return fitted([Math.cos(elev) * Math.sin(az), Math.sin(elev), Math.cos(elev) * Math.cos(az)], center, radius, width, height); } };
  }
  const timed = (dur, at) => {   // a motion with its own length; --seconds stretches or shortens it
    const len = seconds ?? dur, n = Math.floor(len * fps + 1e-9) + 1;
    return { frames: n, camera: (k) => at(len > 0 ? Math.min(dur, k / fps * dur / len) : 0) };
  };
  if (o.cameraPath) {
    const keys = readKeys(o.cameraPath), t0 = keys[0].t;
    return timed(keys[keys.length - 1].t - t0, (t) => pathAt(keys, t0 + t));
  }
  if (o.walk) {
    const { walks, viewAt } = await savedViews(session);
    const w = walks.find((x) => x.name.toLowerCase() === String(o.walk).trim().toLowerCase());
    if (!w) throw new Error(walks.length ? 'This file has no walk named "' + o.walk + '". Its walks: ' + walks.map((x) => x.name).join(', ') + '.' : 'This file has no saved walk (BimCraft records one and keeps it in the file).');
    const t0 = w.pts[0].t;
    return timed(w.pts[w.pts.length - 1].t - t0, (t) => fromView(viewAt(w, t0 + t), 60));
  }
  if (o.views) {
    const { views } = await savedViews(session);
    if (!views.length) throw new Error('This file has no saved 3D views (BimCraft saves them in the file).');
    const names = String(Array.isArray(o.views) ? o.views.join(',') : o.views).trim();
    const list = names.toLowerCase() === 'all' ? views : names.split(',').map((x) => x.trim()).filter(Boolean).map((name) => {
      const v = views.find((x) => x.name.toLowerCase() === name.toLowerCase());
      if (!v) throw new Error('This file has no saved view named "' + name + '". Its views: ' + views.map((x) => x.name).join(', ') + '.');
      return v;
    });
    if (!list.length) throw fail('--views takes view names separated by commas, or all.');
    const hold = number(o, 'hold', { min: 0, max: 600, dflt: 2 }), move = number(o, 'move', { min: 0, max: 600, dflt: 2 }), step = hold + move;
    const dur = list.length * hold + (list.length - 1) * move;
    return timed(dur, (t) => {
      const i = step > 0 ? Math.min(list.length - 1, Math.floor(t / step + 1e-9)) : list.length - 1;
      const into = t - i * step, a = list[i], b = list[i + 1];
      if (!b || into <= hold + 1e-9 || !(move > 0)) return fromView(a);
      const f = ease(Math.min(1, (into - hold) / move));
      return fromView({ pos: lerp(a.pos, b.pos, f), dir: unit(lerp(a.dir, b.dir, f)), fov: a.fov + (b.fov - a.fov) * f });
    });
  }
  const view = o.view || 'iso';
  if (!VIEWS[view]) throw fail('--view is ' + Object.keys(VIEWS).join(', ') + '.');
  const cam = fitted(VIEWS[view], box.center, box.radius, width, height);
  return { frames: Math.max(2, Math.round((seconds ?? 10) * fps)), camera: () => cam };
}

export async function renderFrames(session, o, io) {
  const fps = number(o, 'fps', { min: 0.1, max: 120, dflt: 24 }), every = number(o, 'every', { min: 1, max: 100000, dflt: 1, int: true });
  const width = number(o, 'width', { min: 16, max: 4000, dflt: 1280, int: true }), height = number(o, 'height', { min: 16, max: 4000, dflt: 720, int: true });
  const style = o.style || 'shaded';
  if (!STYLES.includes(style)) throw fail('--style is ' + STYLES.join(', ') + '.');
  const movieType = io.movie ? path.extname(io.movie).slice(1).toLowerCase() : null;
  if (io.movie && !MOVIE_TYPES.includes(movieType)) throw fail('A film is written as .gif, .png (an animated PNG) or .avi (Motion JPEG). MP4 and WebM are not written.');
  if (!io.folder && !io.movie) throw fail('Say what to write: --frames <folder> or --movie <file>.');
  if (o.loop !== undefined && !(movieType && movieType !== 'avi')) throw fail('--loop goes with a .gif or .png film.');
  const plays = o.loop === undefined ? 0 : String(o.loop) === 'once' ? 1 : number(o, 'loop', { min: 0, max: 65535, dflt: 0, int: true });

  await session.editor();
  const m = await meshModel(session);
  const list = m.triangles.filter((t) => !/^IfcSpace$/i.test(t.cls));
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (const t of list) for (let i = 0; i < t.tri.length; i++) { const a = i % 3; if (t.tri[i] < mn[a]) mn[a] = t.tri[i]; if (t.tri[i] > mx[a]) mx[a] = t.tri[i]; }
  if (!(mx[0] >= mn[0])) throw new Error('The model has no geometry the engine could mesh, so there is nothing to draw.');
  const center = mn.map((v, i) => (v + mx[i]) / 2);
  let radius = 0.1;
  for (const t of list) for (let i = 0; i < t.tri.length; i += 3) radius = Math.max(radius, Math.hypot(t.tri[i] - center[0], t.tri[i + 1] - center[1], t.tri[i + 2] - center[2]));

  const mo = await motion(session, o, { center, radius }, fps, width, height);
  const visibleAt = await buildUp(o.buildUp, session, m, list);
  const from = number(o, 'from', { min: 0, max: 86400, dflt: 0 }), to = number(o, 'to', { min: 0, max: 86400, dflt: null });
  const k0 = Math.round(from * fps);
  let k1 = to === null ? mo.frames - 1 : Math.round(to * fps);
  if (!mo.loop) k1 = Math.min(k1, mo.frames - 1);
  const picks = [];
  for (let k = Math.ceil(k0 / every) * every; k <= k1; k += every) { picks.push(k); if (picks.length > (io.maxFrames || 36000)) throw new Error('More than ' + (io.maxFrames || 36000) + ' frames in one run: render a part of the time with from and to (seconds), or take every n-th frame.'); }
  if (!picks.length) throw fail('There are no frames between --from and --to: the whole motion is ' + Math.round((mo.frames - 1) / fps * 1000) / 1000 + ' seconds.');

  // what the frames of a folder were made from: a changed model or setting never counts as "already there"
  const hash = crypto.createHash('sha1');
  for (const t of list) { hash.update(t.id + ' ' + t.cls + ' ' + t.color.join(',')); hash.update(new Uint8Array(t.tri.buffer, t.tri.byteOffset, t.tri.byteLength)); }
  const source = hash.digest('hex');
  const digits = Math.max(4, String(picks[picks.length - 1] + 1).length);
  const name = (k) => 'frame-' + String(k + 1).padStart(digits, '0') + '.png';
  const listFile = io.folder ? path.join(io.folder, 'frames.json') : null;
  const had = new Map();
  if (listFile && fs.existsSync(listFile)) {
    let j = null;
    try { j = JSON.parse(fs.readFileSync(io.check(listFile), 'utf8')); } catch { /* not ours */ }
    if (j?.format === 'cadcraft-frames 1' && Array.isArray(j.frames)) { for (const e of j.frames) if (e && typeof e.file === 'string') had.set(e.file, e); }
    else if (!o.overwrite) throw new Error('There is a frames.json in the folder that these tools did not write. Use another folder, or --overwrite to replace it.');
  }
  if (io.movie && fs.existsSync(io.movie) && !o.overwrite) throw new Error(path.basename(io.movie) + ' already exists. Add --overwrite to replace it.');
  const record = () => {
    if (!listFile) return;
    io.write(io.check(listFile), Buffer.from(JSON.stringify({ format: 'cadcraft-frames 1', source: session.name && path.basename(session.name), modelSha1: source, fps, style, width, height, options: Object.fromEntries(OPTIONS.filter((k) => o[k] !== undefined && k !== 'cameraPath').map((k) => [k, o[k]])), frames: [...had.values()].sort((a, b) => a.n - b.n) }, null, 1) + '\n'));
  };
  if (io.movie) io.check(io.movie);
  const stills = [];
  let wrote = 0, kept = 0, drawnMs = 0, drawn = 0, savedAt = Date.now();
  try {
    for (let j = 0; j < picks.length; j++) {
      const k = picks[j], n = mo.frames, at = Math.min(k, n - 1);
      const cam = mo.camera(k), shown = visibleAt(at, n);
      const camera = { eye: r6(world(cam.eye)), target: r6(world(cam.target)), up: r6(world(cam.up || [0, 1, 0])), fov: Math.round(cam.fov * 1e4) / 1e4 };
      const entry = { n: k + 1, file: name(k), time: Math.round(k / fps * 1e6) / 1e6, camera, visibleElements: shown.size, shownSha1: crypto.createHash('sha1').update([...shown].sort((a, b) => a - b).join(',')).digest('hex').slice(0, 16), style, width, height, sourceSha1: source };
      const file = io.folder ? path.join(io.folder, entry.file) : null;
      const size = file && fs.existsSync(file) ? fs.statSync(file).size : null;
      const old = had.get(entry.file);
      const same = old && size !== null && old.bytes === size && ['style', 'width', 'height', 'sourceSha1', 'shownSha1'].every((x) => old[x] === entry[x]) && JSON.stringify(old.camera) === JSON.stringify(camera);
      let png;
      if (same && !o.overwrite) { kept++; png = io.movie ? new Uint8Array(fs.readFileSync(io.check(file))) : null; }
      else {
        const started = Date.now();
        const pic = renderView(list.filter((t) => shown.has(t.id)), cam, { width, height, style });
        png = encodePng(pic.rgb, width, height);
        drawnMs += Date.now() - started; drawn++;
        if (file) {
          const real = io.check(file);
          const identical = size !== null && size === png.length && Buffer.from(png).equals(fs.readFileSync(real));
          if (size !== null && !identical && !o.overwrite) throw new Error(entry.file + ' is already in the folder and is not this frame (other settings or another model). Use another folder, or --overwrite to replace the frames.');
          if (identical && !o.overwrite) kept++; else { io.write(real, png); wrote++; }
        }
        entry.coveredPixels = pic.covered; entry.bytes = png.length;
        if (file) had.set(entry.file, entry);
        if (Date.now() - savedAt > 1000) { record(); savedAt = Date.now(); }
      }
      if (io.movie) stills.push(png);
      io.progress?.(j + 1, picks.length, drawn ? Math.round(drawnMs / drawn) : 0);
    }
  } finally { record(); }

  let movie;
  if (io.movie) {
    const delayMs = 1000 * every / fps;
    let bytes;
    if (movieType === 'gif') {
      const G = await load('bimcraft', 'gif-write.js');
      const rgba = (png) => { const { rgb } = decodePng(png), out = new Uint8Array(width * height * 4).fill(255); for (let i = 0; i < width * height; i++) { out[i * 4] = rgb[i * 3]; out[i * 4 + 1] = rgb[i * 3 + 1]; out[i * 4 + 2] = rgb[i * 3 + 2]; } return out; };
      const some = Math.min(12, stills.length);
      const palette = G.gifPalette(Array.from({ length: some }, (_, i) => rgba(stills[some > 1 ? Math.round(i * (stills.length - 1) / (some - 1)) : 0])));
      // gif-write counts repeats: null plays once, 0 for ever, n = that many more times
      const enc = G.gifEncoder({ w: width, h: height, palette, delayMs, loop: plays === 1 ? null : plays === 0 ? 0 : plays - 1 });
      for (const png of stills) enc.add(rgba(png));
      bytes = enc.finish();
    } else if (movieType === 'avi') bytes = aviBytes(stills.map((png) => jpegBytes(decodePng(png).rgb, width, height, 92)), { w: width, h: height, fps: fps / every });
    else bytes = apngBytes(stills, { delayMs, plays });
    const real = io.check(io.movie);
    io.write(real, bytes);
    movie = { file: real, type: movieType === 'png' || movieType === 'apng' ? 'animated PNG' : movieType === 'avi' ? 'AVI (Motion JPEG)' : 'GIF', bytes: bytes.length, frames: stills.length, framesPerSecond: Math.round(fps / every * 1000) / 1000 };
  }
  return { frames: picks.length, wrote, kept, fps, from: picks[0] / fps, to: picks[picks.length - 1] / fps, width, height, style, msPerFrame: drawn ? Math.round(drawnMs / drawn) : 0, ...(io.folder ? { folder: io.folder } : {}), ...(movie ? { movie } : {}), elements: list.length, notes: m.notes };
}
