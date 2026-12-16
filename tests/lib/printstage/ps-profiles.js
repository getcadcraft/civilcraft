/* SPDX-License-Identifier: Apache-2.0 */
/**
 * ps-profiles.js — what a print is made with (roadmap PS.1): printers, materials and qualities as data, and cleanJob(), which keeps
 * every number inside what a machine can safely be asked for. Imports nothing, no DOM.
 *
 *   PRINTERS, MATERIALS, QUALITIES   the choices; a person can edit the bed size and the start and end G-code of their printer
 *     a printer may carry its own `start` / `end` G-code (data, PS.10); one that does not uses the generic START / END
 *   defaultStart(printer) · defaultEnd(printer)   the G-code a printer starts from (the panel follows it until the person edits it)
 *   job.brim                         0 = off, else the width in mm (0 to 20) of loops round the first layer; old saved jobs have none
 *   DEFAULT_JOB                      the settings of a new job
 *   cleanJob(any) → job              always whole and in range; never throws
 *   startLines(job) · endLines(job)  the job's start and end G-code, {bed_temp} {nozzle_temp} {max_z} filled in
 *   job.vase · job.pauses [mm] · job.pauseGcode · job.regions [{ walls, infill, min, max } | { walls, infill, tris }]   (MW.647)
 *   effective(job)                   what is really printed: vase mode is one wall, no top, no infill, no supports
 *   layerGrid(job) → { h, first, top(l), cut(l), count(height) }     the heights of our slicer's layers, also written for other slicers
 *   pauseLayers(job, height) → { at: [{ layer, z, height }], outside: n }    a pause goes before the first layer whose middle is at or above it
 *   pauseLines(job) · defaultPause(printer)
 */
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const START = ['G90', 'M83', 'M140 S{bed_temp}', 'M104 S{nozzle_temp}', 'G28', 'M190 S{bed_temp}', 'M109 S{nozzle_temp}', 'G92 E0', 'G1 Z5 F600'].join('\n');
const END = ['M104 S0', 'M140 S0', 'M107', 'G91', 'G1 E-2 F1800', 'G1 Z10 F600', 'G90', 'M84'].join('\n');

// Named machines (PS.10). The start G-code is the one these printers' own slicers or the community's usual profiles begin with, cut down to
// commands the firmware family documents; each is written as data and has NOT been run on the machine itself (PS.5 is the owner's real print).
// Every move stays inside the bed: a purge line along the front edge, never outside it (checkGcode would refuse the plate).
const ENDER3_START = ['G90', 'M83', 'M140 S{bed_temp}', 'M104 S{nozzle_temp}', 'G28', 'G1 Z2 F3000', 'M190 S{bed_temp}', 'M109 S{nozzle_temp}', 'G92 E0',
  'G1 X0.4 Y20 Z0.3 F5000', 'G1 X0.4 Y200 Z0.3 F1500 E15', 'G1 X0.7 Y200 Z0.3 F5000', 'G1 X0.7 Y20 Z0.3 F1500 E30', 'G92 E0', 'G1 Z2 F3000'].join('\n');
const MK4_START = ['G90', 'M83', 'M140 S{bed_temp}', 'M104 S170', 'G28', 'M190 S{bed_temp}', 'G29', 'M109 S{nozzle_temp}', 'G92 E0',
  'G1 X10 Y1 Z0.3 F4000', 'G1 X110 Y1 Z0.3 F1000 E14', 'G1 X110 Y1.6 Z0.3 F1000', 'G1 X10 Y1.6 Z0.3 F1000 E14', 'G92 E0', 'G1 Z2 F1200'].join('\n');
const KLIPPER_START = ['G90', 'M83', 'M140 S{bed_temp}', 'M104 S150', 'G28', 'M190 S{bed_temp}', 'M109 S{nozzle_temp}', 'G92 E0',
  'G1 X10 Y1 Z0.3 F6000', 'G1 X110 Y1 Z0.3 F1500 E12', 'G92 E0', 'G1 Z3 F1200'].join('\n');
export const PRINTERS = {
  small: { bed: [180, 180, 180], nozzle: 0.4, filament: 1.75 },
  medium: { bed: [220, 220, 250], nozzle: 0.4, filament: 1.75 },
  large: { bed: [256, 256, 256], nozzle: 0.4, filament: 1.75 },
  xl: { bed: [300, 300, 400], nozzle: 0.4, filament: 1.75 },
  ender3: { bed: [220, 220, 250], nozzle: 0.4, filament: 1.75, start: ENDER3_START },
  mk4: { bed: [250, 210, 220], nozzle: 0.4, filament: 1.75, start: MK4_START },
  klipper250: { bed: [250, 250, 250], nozzle: 0.4, filament: 1.75, start: KLIPPER_START, pause: 'PAUSE' },
};
export const defaultStart = (printer) => (has(PRINTERS, printer) && PRINTERS[printer].start) || START;
export const defaultEnd = (printer) => (has(PRINTERS, printer) && PRINTERS[printer].end) || END;
export const defaultPause = (printer) => (has(PRINTERS, printer) && PRINTERS[printer].pause) || 'M601';
export const MAX_PAUSES = 20, MAX_REGIONS = 8;
export const MATERIALS = {
  pla: { nozzle_temp: 205, bed_temp: 60, fan: 100, density: 1.24, retract: 0.8 },
  petg: { nozzle_temp: 235, bed_temp: 80, fan: 40, density: 1.27, retract: 1 },
  abs: { nozzle_temp: 245, bed_temp: 100, fan: 0, density: 1.04, retract: 0.8 },
  tpu: { nozzle_temp: 225, bed_temp: 45, fan: 60, density: 1.21, retract: 0 },
};
export const QUALITIES = {
  draft: { layer: 0.28, walls: 2, top: 3, bottom: 3, speed: 60 },
  normal: { layer: 0.2, walls: 2, top: 4, bottom: 3, speed: 50 },
  fine: { layer: 0.12, walls: 3, top: 6, bottom: 5, speed: 40 },
};
export const DEFAULT_JOB = { printer: 'medium', material: 'pla', quality: 'normal', infill: 15, supports: false, supportStyle: 'columns', skirt: true, brim: 0, bridges: true, seam: 'aligned', bed: null, start: START, end: END };

const num = (v, lo, hi, d) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
/** G-code a person typed: plain ASCII lines only, a sane length. */
const lines = (v, d) => (typeof v === 'string' && v.length < 8000 ? v.replace(/[^\x20-\x7e\n]/g, '').replace(/\r/g, '') : d);

const cleanPauses = (v) => (Array.isArray(v) ? [...new Set(v.map(Number).filter((n) => Number.isFinite(n) && n > 0 && n <= 2000).map((n) => Math.round(n * 1000) / 1000))].sort((a, b) => a - b).slice(0, MAX_PAUSES) : []);
const point = (p) => Array.isArray(p) && p.length === 3 && p.every((v) => Number.isFinite(v));
function cleanRegions(v) {
  const out = [];
  for (const r of Array.isArray(v) ? v : []) {
    if (!r || typeof r !== 'object' || out.length >= MAX_REGIONS) continue;
    const walls = Math.round(num(r.walls, 1, 20, 4)), infill = num(r.infill, 0, 100, 40);
    if (Array.isArray(r.tris)) { if (r.tris.length) out.push({ walls, infill, tris: r.tris }); }
    else if (point(r.min) && point(r.max) && r.min.every((x, k) => r.max[k] > x)) out.push({ walls, infill, min: r.min.slice(), max: r.max.slice() });
  }
  return out;
}

export function cleanJob(j) {
  const o = j && typeof j === 'object' ? j : {};
  const printer = typeof o.printer === 'string' && has(PRINTERS, o.printer) ? o.printer : DEFAULT_JOB.printer;
  const material = typeof o.material === 'string' && has(MATERIALS, o.material) ? o.material : DEFAULT_JOB.material;
  const quality = typeof o.quality === 'string' && has(QUALITIES, o.quality) ? o.quality : DEFAULT_JOB.quality;
  const P = PRINTERS[printer], M = MATERIALS[material], Q = QUALITIES[quality];
  const bed = Array.isArray(o.bed) && o.bed.length === 3 ? o.bed.map((v, i) => num(v, 50, 2000, P.bed[i])) : P.bed.slice();
  return {
    printer, material, quality, bed,
    infill: num(o.infill, 0, 100, DEFAULT_JOB.infill), supports: !!o.supports, supportStyle: o.supportStyle === 'tree' ? 'tree' : 'columns', skirt: o.skirt !== false, brim: num(o.brim, 0, 20, 0), bridges: o.bridges !== false, seam: o.seam === 'nearest' ? 'nearest' : 'aligned',
    start: lines(o.start, defaultStart(printer)), end: lines(o.end, defaultEnd(printer)),
    nozzle: num(o.nozzle, 0.1, 1.2, P.nozzle), filament: num(o.filament, 1, 3, P.filament),
    nozzle_temp: Math.round(num(o.nozzle_temp, 150, 300, M.nozzle_temp)), bed_temp: Math.round(num(o.bed_temp, 0, 120, M.bed_temp)),
    fan: num(o.fan, 0, 100, M.fan), density: M.density, retract: num(o.retract, 0, 8, M.retract),
    layer: num(o.layer, 0.05, 0.8, Q.layer), walls: Math.round(num(o.walls, 1, 8, Q.walls)), top: Math.round(num(o.top, 0, 20, Q.top)), bottom: Math.round(num(o.bottom, 0, 20, Q.bottom)),
    speed: num(o.speed, 5, 300, Q.speed),
    vase: o.vase === true, pauses: cleanPauses(o.pauses), pauseGcode: lines(o.pauseGcode, defaultPause(printer)), regions: cleanRegions(o.regions),
  };
}

const fill = (text, job) => String(text).replace(/\{(bed_temp|nozzle_temp|max_z)\}/g, (_, k) => String(k === 'max_z' ? job.bed[2] : job[k]))
  .split('\n').map((l) => l.trim()).filter(Boolean);
export const startLines = (job) => fill(job.start, job);
export const endLines = (job) => fill(job.end, job);
export const pauseLines = (job) => fill(job.pauseGcode, job);
export const effective = (job) => (job.vase ? { ...job, walls: 1, top: 0, bottom: Math.max(1, job.bottom), infill: 0, supports: false, regions: [] } : job);

export function layerGrid(job) {
  const h = job.layer, first = Math.max(h, Math.min(0.3, job.nozzle * 0.75));
  const top = (l) => first + l * h;
  return { h, first, top, cut: (l) => top(l) - (l === 0 ? first : h) / 2, count: (height) => Math.max(1, Math.ceil((height - first) / h - 1e-6) + 1) };
}

export function pauseLayers(job, height) {
  const g = layerGrid(job), n = g.count(height), at = [];
  let outside = 0;
  for (const z of job.pauses || []) {
    let l = Math.max(0, Math.floor((z - g.first) / g.h) - 1);
    while (l < n && g.cut(l) < z - 1e-6) l++;
    if (l < 1 || l >= n) { outside++; continue; }
    if (!at.some((a) => a.layer === l)) at.push({ layer: l, z: Math.round(g.top(l) * 1000) / 1000, height: z });
  }
  return { at, outside };
}
