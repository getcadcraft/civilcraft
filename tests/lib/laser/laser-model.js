/* SPDX-License-Identifier: Apache-2.0 */
/**
 * laser-model.js — the settings of a laser job (0.7 SU.772, session `make-07`): which drawing layer is cut, scored, engraved as
 * lines, filled or engraved as a picture, with what power, speed and passes, and the machine it is for. DOM-free, import-free.
 * Plain data, saved with the project file; `cleanJob` is what every untrusted copy (a file, the clipboard) goes through.
 *
 *   job = { format: 'cadcraft-laser', version: 1, machine, layers: [layer], origin }
 *   machine = { sMax (the controller's maximum S value, GRBL $30; 1000 default), rapid (mm/min), bedW, bedH (mm, 0 = unknown),
 *               dynamic (M4: power follows speed through corners; false = M3 constant power), air (M8 … M9 around the job),
 *               setLaserMode (send $32=1 first), framePower (percent for "frame the job"; 0 = laser off while the head traces
 *               the box), tol (arc sag in mm) }
 *   MW.98: machine.zAxis (true only when set) with zFeed (mm/min, 300), zMin (−50) and zMax (50) in mm; a layer or `more` op may carry zOffset (mm) and zStep (mm ≥ 0, the head goes down
 *             this much before each pass after the first); Z 0 is where the person set the work zero, negative is down; none of these is written at its start value
 *   MW.99: machine.kind 'laser' (the start; NOT written) or 'plasma' (a plasma cutter: torch on and off, no power words). For plasma the machine also carries travelZ (20), pierceZ (3.8), cutZ (1.5) (mm),
 *             pierceTime (s, 0.5), endPause (s, 0), touchOff { on (false), distance (mm, 30), feed (mm/min, 200), offset (mm, 0) }, and zFeed, zMin, zMax as MW.98; these are OUR starting values to test on scrap
 *   MW.103: machine.rotary (only when ticked, never for plasma) = { kind 'roller' | 'chuck', axis 'y' | 'x' (the axis the attachment replaces, the one that turns the work), mmPerTurn (controller mm for one turn of the roller
 *             or chuck, 360), rollerDia (mm, 30), objectDia (mm, 80; a roller may leave it 0 = unknown) }; the G-code scales that axis by rotaryScale(machine), see laser-rotary.js
 *   MW.38: a cut, score, engrave or fill layer may carry `more: [op]` (≤ 3, each { mode (cut score engrave fill), power, speed, passes, + that mode's own settings }), run on the same shapes after the
 *             main operation; `together: true` (only with `more`) runs all of the layer's operations before the next layer's.
 *   layer = { name, mode, power (0–100 %), speed (mm/min), passes (1–50), + for fill and image: interval (mm between lines),
 *             angle (deg), bidirectional, overscan (mm), crosshatch (fill), and for image: dither, threshold, gamma, invert,
 *             levels, minPower (%, the power of the lightest burnt level), skipGap (mm of blank crossed by a fast move) }
 *   MW.34, cut and score layers, each written only when set: leadIn, leadOut { kind: 'line' | 'arc', length (mm) }, pierce (s of laser-on dwell
 *             at the start), overcut (mm past the start before the lead-out), perf { cut, skip } (mm burnt, mm skipped; closed or open; acts when both are above 0)
 *   job.starts (only when any): [{ layer, at: [x, y], dir: 'drawn' | 'cw' | 'ccw', free? }] where a closed outline of that layer starts and
 *             runs; matched to the loop nearest `at` (drawing mm); `free` = only the direction is chosen, the start stays automatic
 *   origin: 'job' (the job's lower left corner is X0 Y0, the usual "start from here") | 'drawing' (the drawing's own coordinates)
 *
 * The starting values below are placeholders to be tested on scrap, never recommendations for a material: the app ships no
 * material table (what a laser does to a material depends on its power, optics, focus, air and the material itself).
 *
 *   MODES, ORDER, DEFAULTS, defaultMachine(), newLayer(name, mode), cleanJob(untrusted) → job, jobFor(job, layerNames) → job
 *   sValue(machine, percent) → the integer S for a power in percent
 */
export const FORMAT = 'cadcraft-laser';
export const VERSION = 1;
export const MODES = ['off', 'cut', 'score', 'engrave', 'fill', 'image'];
/** What goes first when nothing else says: engraving before scoring before cutting, so a cut-out part does not move. */
export const ORDER = { image: 1, fill: 2, engrave: 3, score: 4, cut: 5, off: 99 };
/** MW.38: a layer may carry up to this many extra operations; they may be of these modes (never image or off). */
export const MAX_MORE = 3;
export const MORE_MODES = ['cut', 'score', 'engrave', 'fill'];
export const LEADS = ['none', 'line', 'arc'];
export const DIRS = ['drawn', 'cw', 'ccw'];
export const DITHER_NAMES = ['threshold', 'floyd', 'atkinson', 'bayer', 'gray'];

export const DEFAULTS = Object.freeze({
  cut: { power: 100, speed: 300, passes: 1 },
  score: { power: 20, speed: 1500, passes: 1 },
  engrave: { power: 30, speed: 3000, passes: 1 },
  fill: { power: 25, speed: 4000, passes: 1, interval: 0.1, angle: 0, bidirectional: true, overscan: 2, crosshatch: false },
  image: { power: 60, speed: 4000, passes: 1, interval: 0.1, angle: 0, bidirectional: true, overscan: 2, dither: 'floyd', threshold: 128, gamma: 1, invert: false, levels: 16, minPower: 0, skipGap: 2 },
  off: { power: 0, speed: 1000, passes: 1 },
});

export const defaultMachine = () => ({ sMax: 1000, rapid: 6000, bedW: 0, bedH: 0, dynamic: true, air: false, setLaserMode: true, framePower: 0, tol: 0.01 });

export function newLayer(name, mode = 'off') {
  const m = MODES.includes(mode) ? mode : 'off';
  return { name: String(name), mode: m, ...DEFAULTS[m] };
}

const fin = (v, lo, hi, d) => { const n = Number(v); return typeof v !== 'boolean' && v !== null && v !== '' && Number.isFinite(n) && n >= lo && n <= hi ? n : d; };
const txt = (s, max = 80) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);

/** One operation's settings (a layer's own, or one of its `more`), cleaned: the one place the per-mode rules live. `allowed` = the modes it may take (else off). */
function cleanOp(l, allowed) {
  const mode = allowed.includes(l.mode) ? l.mode : 'off', d = DEFAULTS[mode];
  const out = { mode, power: fin(l.power, 0, 100, d.power), speed: fin(l.speed, 1, 100000, d.speed), passes: Math.round(fin(l.passes, 1, 50, 1)) };
  if (mode === 'fill' || mode === 'image') {
    out.interval = fin(l.interval, 0.005, 10, d.interval); out.angle = fin(l.angle, -360, 360, 0);
    out.bidirectional = l.bidirectional !== false; out.overscan = fin(l.overscan, 0, 50, d.overscan);
  }
  if (mode === 'fill') out.crosshatch = l.crosshatch === true;
  if (mode === 'image') {
    out.dither = DITHER_NAMES.includes(l.dither) ? l.dither : d.dither; out.threshold = fin(l.threshold, 0, 255, 128); out.gamma = fin(l.gamma, 0.1, 10, 1);
    out.invert = l.invert === true; out.levels = Math.round(fin(l.levels, 2, 256, 16)); out.minPower = fin(l.minPower, 0, 100, 0); out.skipGap = fin(l.skipGap, 0, 1000, d.skipGap);
    const mk = txt(l.mask?.layer);                                  // MW.42: a mask is written only when a layer is named, so an old job comes back unchanged
    if (mk) out.mask = { layer: mk, side: l.mask.side === 'outside' ? 'outside' : 'inside', feather: fin(l.mask.feather, 0, 20, 0) };
    const steps = Math.round(fin(l.depth?.steps, 0, 32, 0));      // MW.50: depth passes, written only when steps >= 2, so an old job comes back unchanged
    if (steps >= 2) out.depth = { steps, deep: l.depth.deep === 'light' ? 'light' : 'dark', power0: fin(l.depth.power0, 0, 100, out.power), power1: fin(l.depth.power1, 0, 100, out.power), pause: fin(l.depth.pause, 0, 600, 0) };
  }
  const zo = fin(l.zOffset, -1000, 1000, 0), zs = fin(l.zStep, 0, 1000, 0);   // MW.98: focus offset and step down (mm), written only when set, so an old job comes back unchanged
  if (zo !== 0) out.zOffset = zo;
  if (zs > 0) out.zStep = zs;
  if (mode === 'cut' || mode === 'score') {                       // MW.34: written only when set, so an old job comes back unchanged
    for (const k of ['leadIn', 'leadOut']) {
      const v = l[k], kind = v && LEADS.includes(v.kind) ? v.kind : 'none', length = fin(v?.length, 0, 1000, 0);
      if (kind !== 'none' && length > 0) out[k] = { kind, length };
    }
    const pierce = fin(l.pierce, 0, 60, 0), overcut = fin(l.overcut, 0, 1000, 0);
    if (pierce > 0) out.pierce = pierce;
    if (overcut > 0) out.overcut = overcut;
    const cut = fin(l.perf?.cut, 0, 100000, 0), skip = fin(l.perf?.skip, 0, 100000, 0);
    if (cut > 0 || skip > 0) out.perf = { cut, skip };          // both are kept while one is typed; it perforates when both are above 0
  }
  return out;
}

export function cleanJob(obj) {
  const o = obj && typeof obj === 'object' ? obj : {};
  const dm = defaultMachine(), m = o.machine && typeof o.machine === 'object' ? o.machine : {};
  const machine = {
    sMax: Math.round(fin(m.sMax, 1, 100000, dm.sMax)), rapid: fin(m.rapid, 100, 100000, dm.rapid), bedW: fin(m.bedW, 0, 100000, 0), bedH: fin(m.bedH, 0, 100000, 0),
    dynamic: m.dynamic !== false, air: m.air === true, setLaserMode: m.setLaserMode !== false, framePower: fin(m.framePower, 0, 100, 0), tol: fin(m.tol, 0.001, 1, dm.tol),
  };
  if (m.zAxis === true) {                                         // MW.98: written only when the machine has a Z axis
    machine.zAxis = true; machine.zFeed = fin(m.zFeed, 1, 100000, 300);
    machine.zMin = fin(m.zMin, -1000, 0, -50); machine.zMax = fin(m.zMax, 0, 1000, 50);
  }
  if (m.kind === 'plasma') {                                      // MW.99: written only for a plasma cutter, so an old job comes back as a laser job
    const to = m.touchOff && typeof m.touchOff === 'object' ? m.touchOff : {};
    machine.kind = 'plasma';
    machine.travelZ = fin(m.travelZ, -1000, 1000, 20); machine.pierceZ = fin(m.pierceZ, -1000, 1000, 3.8); machine.cutZ = fin(m.cutZ, -1000, 1000, 1.5);
    machine.pierceTime = fin(m.pierceTime, 0, 60, 0.5); machine.endPause = fin(m.endPause, 0, 60, 0);
    machine.touchOff = { on: to.on === true, distance: fin(to.distance, 0.1, 1000, 30), feed: fin(to.feed, 1, 100000, 200), offset: fin(to.offset, -1000, 1000, 0) };
    machine.zFeed = fin(m.zFeed, 1, 100000, 300); machine.zMin = fin(m.zMin, -1000, 0, -50); machine.zMax = fin(m.zMax, 0, 1000, 50);
  }
  const ro = m.rotary && typeof m.rotary === 'object' ? m.rotary : null;
  if (ro && m.kind !== 'plasma') {                                // MW.103: written only when ticked (never for a plasma cutter), so an old job comes back unchanged
    const chuck = ro.kind === 'chuck';
    machine.rotary = { kind: chuck ? 'chuck' : 'roller', axis: ro.axis === 'x' ? 'x' : 'y', mmPerTurn: fin(ro.mmPerTurn, 0.001, 1e6, 360), rollerDia: fin(ro.rollerDia, 0.1, 10000, 30), objectDia: fin(ro.objectDia, chuck ? 0.1 : 0, 10000, 80) };
  }
  const layers = [], seen = new Set();
  for (const l of (Array.isArray(o.layers) ? o.layers : []).slice(0, 500)) {
    const name = txt(l?.name);
    if (!name || seen.has(name)) continue;
    seen.add(name);
    const out = { name, ...cleanOp(l, MODES) };
    if (out.mode !== 'off' && out.mode !== 'image' && Array.isArray(l.more)) {          // MW.38: up to three more operations on the layer's shapes, written only when there is one
      const more = [];
      for (const q of l.more) { if (more.length >= MAX_MORE) break; if (q && typeof q === 'object' && MORE_MODES.includes(q.mode)) more.push(cleanOp(q, MORE_MODES)); }
      if (more.length) { out.more = more; if (l.together === true) out.together = true; }
    }
    layers.push(out);
  }
  const out = { format: FORMAT, version: VERSION, machine, layers, origin: o.origin === 'drawing' ? 'drawing' : 'job' };
  const starts = [];
  for (const s of (Array.isArray(o.starts) ? o.starts : []).slice(0, 2000)) {
    const layer = txt(s?.layer), x = Number(s?.at?.[0]), y = Number(s?.at?.[1]);
    if (!layer || !Array.isArray(s?.at) || typeof s.at[0] === 'boolean' || !Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x) > 1e9 || Math.abs(y) > 1e9) continue;
    starts.push({ layer, at: [x, y], dir: DIRS.includes(s.dir) ? s.dir : 'drawn', ...(s.free === true ? { free: true } : {}) });
  }
  if (starts.length) out.starts = starts;
  return out;
}

/** The job with an entry for every drawing layer name (new ones are `off`), keeping the order of `names`. */
export function jobFor(job, names) {
  const have = new Map(job.layers.map((l) => [l.name, l]));
  const layers = names.map((n) => have.get(n) || newLayer(n, 'off'));
  for (const l of job.layers) if (!names.includes(l.name)) layers.push(l);          // settings of a layer that is gone are kept
  return { ...job, layers };
}

export const sValue = (machine, percent) => Math.max(0, Math.min(machine.sMax, Math.round(machine.sMax * percent / 100)));

/** MW.103: the scale on the turning axis: mmPerTurn / (π × d), d = the roller's diameter (roller) or the workpiece's (chuck); 1 when there is no rotary attachment. */
export function rotaryScale(machine) {
  const r = machine && machine.rotary;
  if (!r) return 1;
  const d = r.kind === 'chuck' ? r.objectDia : r.rollerDia;
  return d > 0 ? r.mmPerTurn / (Math.PI * d) : 1;
}
/** MW.103: the way round the workpiece, π × its diameter (mm); 0 when there is none or it is unknown. */
export const rotaryCircumference = (machine) => (machine && machine.rotary && machine.rotary.objectDia > 0 ? Math.PI * machine.rotary.objectDia : 0);

/** MW.38: every operation of a layer, main first: [{ mode, power, speed, passes, … }]. */
export function layerOps(layer) {
  const { name, more, together, ...main } = layer;
  return [main, ...(Array.isArray(more) ? more : [])];
}
/** The layer with these operations (the first becomes the layer's own settings); the name and `together` stay. cleanJob drops what is not allowed. */
export function setLayerOps(layer, ops) {
  const out = { name: layer.name, ...ops[0] };
  if (ops.length > 1) { out.more = ops.slice(1); if (layer.together) out.together = true; }
  return out;
}
