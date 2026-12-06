/* SPDX-License-Identifier: Apache-2.0 */
/**
 * laser-testgrid.js — test grids to burn on scrap and find the numbers for a new material (MW.29). DOM-free; imports laser-model.js.
 * The grid is a job of its own, in exactly the shapes plan(job, input) of laser-plan.js takes; it never reads or changes the
 * drawing's job. The app ships no material values: every range and setting starts empty and is typed by the person.
 *
 *   cleanGrid(untrusted) → spec, with spec.clamped (names of fields that were out of range and were limited), spec.missing
 *     (names of values still to type); the limits are the ones cleanJob uses (power 0–100 %, speed 1–100000 mm/min)
 *   gridJob(spec, machine) → { job, input, info }
 *     kinds: 'material' (rows = power, columns = speed or passes; each cell a square, cut / scored / filled),
 *            'interval' (filled squares, line spacing stepped), 'kerf' (a strip of slots and a strip of tabs, widths stepped
 *            around a nominal), 'focus' (numbered parallel lines, `pause` on each so the head can be moved by hand; MW.98: with a Z axis and spec.zBy, line n burns at Z (n−1) × zStep instead)
 *     info: { w, h (mm, with labels), cells, values: [..], missing, clamped, kind }
 *   glyphPaths(text, x, y, h) → [path] the stroke digits (0-9 . % / - and P S F T K) as open polylines, our own drawing
 */
import { cleanJob, newLayer } from './laser-model.js';

export const KINDS = ['material', 'interval', 'kerf', 'focus'];
export const CELL_MODES = ['cut', 'score', 'fill'];

// ---- stroke glyphs: a 2 × 4 box, y up; each glyph is a list of polylines ----
const G = {
  '0': [[[0, 0], [2, 0], [2, 4], [0, 4], [0, 0]]],
  '1': [[[0.5, 3], [1, 4], [1, 0]]],
  '2': [[[0, 4], [2, 4], [2, 2], [0, 2], [0, 0], [2, 0]]],
  '3': [[[0, 4], [2, 4], [2, 0], [0, 0]], [[0.4, 2], [2, 2]]],
  '4': [[[0, 4], [0, 2], [2, 2]], [[2, 4], [2, 0]]],
  '5': [[[2, 4], [0, 4], [0, 2], [2, 2], [2, 0], [0, 0]]],
  '6': [[[2, 4], [0, 4], [0, 0], [2, 0], [2, 2], [0, 2]]],
  '7': [[[0, 4], [2, 4], [0.7, 0]]],
  '8': [[[0, 0], [2, 0], [2, 4], [0, 4], [0, 0]], [[0, 2], [2, 2]]],
  '9': [[[2, 2], [0, 2], [0, 4], [2, 4], [2, 0], [0, 0]]],
  '.': [[[0.8, 0], [1.2, 0], [1.2, 0.4], [0.8, 0.4], [0.8, 0]]],
  '-': [[[0.2, 2], [1.8, 2]]],
  '/': [[[0, 0], [2, 4]]],
  '%': [[[0, 0], [2, 4]], [[0, 3], [0.6, 3], [0.6, 4], [0, 4], [0, 3]], [[1.4, 0], [2, 0], [2, 1], [1.4, 1], [1.4, 0]]],
  'P': [[[0, 0], [0, 4], [2, 4], [2, 2], [0, 2]]],
  'S': [[[2, 4], [0, 4], [0, 2], [2, 2], [2, 0], [0, 0]]],
  'F': [[[2, 4], [0, 4], [0, 0]], [[0, 2], [1.6, 2]]],
  'T': [[[0, 4], [2, 4]], [[1, 4], [1, 0]]],
  'K': [[[0, 0], [0, 4]], [[2, 4], [0, 1.6]], [[0.6, 2.2], [2, 0]]],
};
const ADV = 3;     // advance of one character in glyph units (2 wide + 1 gap)

/** Width in mm of `text` at height h. */
export const textWidth = (text, h) => Math.max(0, String(text).length * ADV - 1) * h / 4;

/** Open polylines [{x,y}] for `text`, its lower left corner at x, y, character height h (mm). */
export function glyphPaths(text, x, y, h) {
  const k = h / 4, out = [];
  let cx = x;
  for (const ch of String(text).toUpperCase()) {
    for (const st of G[ch] || []) out.push(st.map(([gx, gy]) => ({ x: cx + gx * k, y: y + gy * k })));
    cx += ADV * k;
  }
  return out;
}

// ---- cleaning ----
const num = (v) => { if (v === '' || v === null || v === undefined || typeof v === 'boolean') return undefined; const n = Number(String(v).replace(',', '.')); return Number.isFinite(n) ? n : undefined; };
const r4 = (v) => Math.round(v * 1e4) / 1e4;

export function cleanGrid(untrusted) {
  const o = untrusted && typeof untrusted === 'object' ? untrusted : {};
  const clamped = [], missing = [];
  const lim = (name, v, lo, hi, d, { int = false, need = false } = {}) => {
    let n = num(v);
    if (n === undefined) { if (need) missing.push(name); return d; }
    if (int) n = Math.round(n);
    if (n < lo || n > hi) { clamped.push(name); n = Math.min(hi, Math.max(lo, n)); }
    return r4(n);
  };
  const kind = KINDS.includes(o.kind) ? o.kind : 'material';
  const s = { kind };
  if (kind === 'material') {
    s.rows = lim('rows', o.rows, 1, 20, 5, { int: true });
    s.cols = lim('cols', o.cols, 1, 20, 5, { int: true });
    s.colAxis = o.colAxis === 'passes' ? 'passes' : 'speed';
    s.powerMin = lim('powerMin', o.powerMin, 0, 100, undefined, { need: true });
    s.powerMax = lim('powerMax', o.powerMax, 0, 100, undefined, { need: true });
    if (s.colAxis === 'passes') {
      s.passesMin = lim('passesMin', o.passesMin, 1, 50, undefined, { int: true, need: true });
      s.passesMax = lim('passesMax', o.passesMax, 1, 50, undefined, { int: true, need: true });
      s.speed = lim('speed', o.speed, 1, 100000, undefined, { need: true });
    } else {
      s.speedMin = lim('speedMin', o.speedMin, 1, 100000, undefined, { need: true });
      s.speedMax = lim('speedMax', o.speedMax, 1, 100000, undefined, { need: true });
    }
    s.cellMode = CELL_MODES.includes(o.cellMode) ? o.cellMode : 'cut';
    s.size = lim('size', o.size, 1, 200, 10);
    s.gap = lim('gap', o.gap, 0, 50, 3);
    if (s.cellMode === 'fill') s.interval = lim('interval', o.interval, 0.005, 10, 0.1);
  } else if (kind === 'interval') {
    s.cols = lim('cols', o.cols, 1, 20, 6, { int: true });
    s.intervalMin = lim('intervalMin', o.intervalMin, 0.005, 10, undefined, { need: true });
    s.intervalMax = lim('intervalMax', o.intervalMax, 0.005, 10, undefined, { need: true });
    s.power = lim('power', o.power, 0, 100, undefined, { need: true });
    s.speed = lim('speed', o.speed, 1, 100000, undefined, { need: true });
    s.size = lim('size', o.size, 1, 200, 10);
    s.gap = lim('gap', o.gap, 0, 50, 3);
  } else if (kind === 'kerf') {
    s.cols = lim('cols', o.cols, 1, 20, 7, { int: true });
    s.nominal = lim('nominal', o.nominal, 0.1, 50, undefined, { need: true });
    s.step = lim('step', o.step, 0.001, 5, undefined, { need: true });
    s.power = lim('power', o.power, 0, 100, undefined, { need: true });
    s.speed = lim('speed', o.speed, 1, 100000, undefined, { need: true });
    s.height = lim('height', o.height, 3, 100, 10);
  } else {
    s.cols = lim('cols', o.cols, 1, 20, 9, { int: true });
    s.power = lim('power', o.power, 0, 100, undefined, { need: true });
    s.speed = lim('speed', o.speed, 1, 100000, undefined, { need: true });
    s.length = lim('length', o.length, 5, 200, 30);
    s.pitch = lim('pitch', o.pitch, 2, 50, 6);
    if (o.zBy === true) { s.zBy = true; s.zStep = lim('zStep', o.zStep, -50, 50, 1); }       // MW.98: written only when ticked
  }
  s.labels = o.labels !== false;
  // the label setting: starts as the lowest power and speed of the ranges
  const lowP = kind === 'material' ? s.powerMin : s.power, lowS = kind === 'material' ? (s.colAxis === 'passes' ? s.speed : s.speedMin) : s.speed;
  s.labelPower = lim('labelPower', o.labelPower, 0, 100, lowP);
  s.labelSpeed = lim('labelSpeed', o.labelSpeed, 1, 100000, lowS);
  s.clamped = clamped;
  s.missing = missing;
  return s;
}

const steps = (a, b, n) => Array.from({ length: n }, (_, i) => r4(n === 1 ? a : a + (b - a) * i / (n - 1)));
const fmtv = (v) => String(r4(v));

/** Grid job: { job, input, info } for plan(job, input). machine = the drawing's machine settings (any shape; cleaned). */
export function gridJob(specIn, machineIn) {
  const spec = specIn && Array.isArray(specIn.clamped) && Array.isArray(specIn.missing) ? specIn : cleanGrid(specIn);
  const machine = cleanJob({ machine: machineIn }).machine;
  const layers = [], shapes = [];
  const info = { kind: spec.kind, w: 0, h: 0, cells: 0, values: [], missing: spec.missing.slice(), clamped: spec.clamped.slice() };
  const add = (name, mode, o) => { layers.push({ ...newLayer(name, mode), ...o, name, mode }); };
  const sq = (x, y, w, h) => [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }];
  const labelLayer = 'Labels';
  const labels = [];
  const label = (text, x, y, h, anchor = 'left') => {
    const w = textWidth(text, h);
    const x0 = anchor === 'right' ? x - w : anchor === 'center' ? x - w / 2 : x;
    for (const p of glyphPaths(text, x0, y, h)) labels.push(p);
  };
  const finish = () => {
    if (spec.labels && labels.length) {
      add(labelLayer, 'score', { power: spec.labelPower, speed: spec.labelSpeed, passes: 1 });
      shapes.push({ layer: labelLayer, loops: labels, closed: false });
    }
    const job = { format: 'cadcraft-laser', version: 1, machine, layers, origin: 'job' };
    // size with labels: the bounds of every shape point
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const sh of shapes) for (const lp of sh.loops) for (const p of lp) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
    if (x0 <= x1) { info.w = r4(x1 - x0); info.h = r4(y1 - y0); }
    return { job, input: { shapes, pictures: [] }, info };
  };
  if (spec.missing.length) return finish();

  if (spec.kind === 'material' || spec.kind === 'interval') {
    const mat = spec.kind === 'material';
    const rows = mat ? spec.rows : 1, cols = spec.cols, pitch = spec.size + spec.gap;
    const rowVals = mat ? steps(spec.powerMin, spec.powerMax, rows) : [spec.power];
    const colVals = mat ? (spec.colAxis === 'passes' ? steps(spec.passesMin, spec.passesMax, cols).map(Math.round) : steps(spec.speedMin, spec.speedMax, cols)) : steps(spec.intervalMin, spec.intervalMax, cols);
    const lh = Math.min(2.5, spec.size * 0.3);
    info.values = colVals.slice();
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = c * pitch, y = (rows - 1 - r) * pitch;
        const name = 'T r' + (r + 1) + ' c' + (c + 1);
        if (mat) {
          const o = { power: rowVals[r], speed: spec.colAxis === 'passes' ? spec.speed : colVals[c], passes: spec.colAxis === 'passes' ? colVals[c] : 1 };
          if (spec.cellMode === 'fill') add(name, 'fill', { ...o, interval: spec.interval, angle: 0, bidirectional: true, overscan: 0, crosshatch: false });
          else add(name, spec.cellMode, o);
        } else add(name, 'fill', { power: spec.power, speed: spec.speed, passes: 1, interval: colVals[c], angle: 0, bidirectional: true, overscan: 0, crosshatch: false });
        shapes.push({ layer: name, loops: [sq(x, y, spec.size, spec.size)], closed: true });
        info.cells++;
      }
    }
    if (spec.labels) {
      const top = rows * pitch - spec.gap;
      for (let c = 0; c < cols; c++) label(fmtv(colVals[c]), c * pitch + spec.size / 2, top + 1.5, Math.min(lh, spec.size * 0.9 / Math.max(1, textWidth(fmtv(colVals[c]), 1) / 1)), 'center');
      if (mat) for (let r = 0; r < rows; r++) label(fmtv(rowVals[r]), -2, (rows - 1 - r) * pitch + spec.size / 2 - lh / 2, lh, 'right');
    }
    return finish();
  }

  if (spec.kind === 'kerf') {
    const n = spec.cols, H = spec.height, half = (n - 1) / 2;
    const widths = Array.from({ length: n }, (_, i) => r4(Math.max(0.05, spec.nominal + (i - half) * spec.step)));
    info.values = widths;
    const maxW = Math.max(...widths), pitch = maxW + 4, W = 4 + n * pitch, stripH = H + 6;
    add('T strip', 'cut', { power: spec.power, speed: spec.speed, passes: 1 });
    const loops = [sq(0, 0, W, stripH)];
    widths.forEach((w, i) => loops.push(sq(4 + i * pitch, 3, w, H)));
    shapes.push({ layer: 'T strip', loops, closed: true });
    // tabs: a bar with n tabs of the nominal width, placed above the strip
    const ty = stripH + 6, barH = 4;
    add('T tabs', 'cut', { power: spec.power, speed: spec.speed, passes: 1 });
    const poly = [{ x: 0, y: ty }, { x: W, y: ty }, { x: W, y: ty + barH }];
    for (let i = n - 1; i >= 0; i--) { const x = 4 + i * pitch; poly.push({ x: x + spec.nominal, y: ty + barH }, { x: x + spec.nominal, y: ty + barH + H }, { x, y: ty + barH + H }, { x, y: ty + barH }); }
    poly.push({ x: 0, y: ty + barH });
    shapes.push({ layer: 'T tabs', loops: [poly], closed: true });
    info.cells = n;
    if (spec.labels) {
      const lh = Math.min(2.5, pitch * 0.3);
      for (let i = 0; i < n; i++) label(String(i + 1), 4 + i * pitch + widths[i] / 2, stripH + 1.5, lh, 'center');
      for (let i = 0; i < n; i++) label(String(i + 1), 4 + i * pitch + spec.nominal / 2, ty + barH + H + 1.5, lh, 'center');
    }
    return finish();
  }

  // focus: numbered parallel lines, a pause before each
  const n = spec.cols;
  info.cells = n;
  for (let i = 0; i < n; i++) {
    const name = 'T line ' + (i + 1), y = (n - 1 - i) * spec.pitch;
    const zBy = spec.zBy && machine.zAxis;               // MW.98: with a Z axis each line burns at its own Z (line 1 at Z 0, then step × n) instead of a pause
    add(name, 'score', { power: spec.power, speed: spec.speed, passes: 1, ...(zBy ? (i > 0 ? { zOffset: r4(i * spec.zStep) } : {}) : { pause: true }) });
    shapes.push({ layer: name, loops: [[{ x: 0, y }, { x: spec.length, y }]], closed: false });
    if (spec.labels) label(String(i + 1), -2, y - 1, 2, 'right');
  }
  return finish();
}
