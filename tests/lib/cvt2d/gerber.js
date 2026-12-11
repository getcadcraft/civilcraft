/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — file-format reader. */
/**
 * gerber.js — Gerber (RS-274X, X1 and X2) fabrication layers and Excellon drill files drawn as outlines and filled regions, in millimeters.
 * Written from the public Gerber Layer Format Specification and the Excellon drill file conventions: %FS / %MO / %AD / %AM, the aperture shapes
 * C R O P and macros (primitives 1, 20, 21, 22, 4, 5, 7 with $-variables and arithmetic), D01 / D02 / D03, G01 / G02 / G03 with G74 / G75, regions
 * G36 / G37, step and repeat %SR, legacy G70 / G71 / G90 / G91, TF.FileFunction for the layer name; Excellon M48 headers, T tools, X Y holes,
 * G85 slots, routed slots (M15 / M16), INCH / METRIC, LZ / TZ and decimal coordinates.
 * Drawn: a track as the outline of its stroke (width kept), a flash as the outline of its aperture, regions as filled polygons, arcs as arc
 * tracks (centerline), drill holes as circles (slots as stadium outlines). One layer per file (named from its function or extension).
 * Not drawn: clear polarity (LPC) objects are dropped and counted, aperture rotation / mirror (LR / LM / LS) is read but only rotation of
 * macros is applied, X2 net / component attributes are not shown.
 *   readGerber(bytes, name) → { svg, notes, stats, empty }
 */
import { Canvas } from './svg.js';

const latin = (u8) => { let s = ''; const C = 0x8000; for (let i = 0; i < u8.length; i += C) s += String.fromCharCode.apply(null, u8.subarray(i, i + C)); return s; };
const EXT_NAMES = { gtl: 'Top copper', gbl: 'Bottom copper', gto: 'Top silkscreen', gbo: 'Bottom silkscreen', gts: 'Top solder mask', gbs: 'Bottom solder mask', gtp: 'Top paste', gbp: 'Bottom paste', gko: 'Board outline', gm1: 'Mechanical 1', gm2: 'Mechanical 2', gml: 'Board outline', gpt: 'Top pad master', gpb: 'Bottom pad master', g1: 'Inner 1', g2: 'Inner 2', g3: 'Inner 3', g4: 'Inner 4', gbr: 'Layer', ger: 'Layer', art: 'Layer', pho: 'Layer', grb: 'Layer', drl: 'Drill', xln: 'Drill', ncd: 'Drill', exc: 'Drill', drd: 'Drill' };
const COLORS = { copper: '#b36b00', silk: '#003399', mask: '#007a33', paste: '#7a7a7a', outline: '#000000', drill: '#cc0000', other: '#000000' };
let CAPN = 8;
const stadium = (x0, y0, x1, y1, w) => {
  const r = w / 2, a = Math.atan2(y1 - y0, x1 - x0), pts = [], n = Math.max(CAPN, 1);
  for (let k = 0; k <= n; k++) { const t = a - Math.PI / 2 + Math.PI * k / n; pts.push([x1 + r * Math.cos(t), y1 + r * Math.sin(t)]); }
  for (let k = 0; k <= n; k++) { const t = a + Math.PI / 2 + Math.PI * k / n; pts.push([x0 + r * Math.cos(t), y0 + r * Math.sin(t)]); }
  return pts;
};
const circlePts = (cx, cy, r, n = 24, a0 = 0) => { const p = []; for (let k = 0; k < n; k++) { const t = a0 + 2 * Math.PI * k / n; p.push([cx + r * Math.cos(t), cy + r * Math.sin(t)]); } return p; };
const rot = (pts, deg, cx = 0, cy = 0) => { if (!deg) return pts; const c = Math.cos(deg * Math.PI / 180), s = Math.sin(deg * Math.PI / 180); return pts.map(([x, y]) => [cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c]); };

// ---- macro expressions: numbers, $n, + - x / ( )
function evalExpr(src, vars) {
  const s = src.replace(/\s+/g, '').replace(/\$(\d+)/g, (m, n) => '(' + (vars[+n] ?? 0) + ')').replace(/x/gi, '*');
  if (!/^[-+*/().\d eE]*$/.test(s)) return 0;
  let i = 0;
  const num = () => { const m = /^[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/.exec(s.slice(i)); if (!m) return 0; i += m[0].length; return parseFloat(m[0]); };
  const prim = () => { if (s[i] === '(') { i++; const v = add(); i++; return v; } if (s[i] === '-') { i++; return -prim(); } if (s[i] === '+') { i++; return prim(); } return num(); };
  const mul = () => { let v = prim(); while (s[i] === '*' || s[i] === '/') { const o = s[i++], w = prim(); v = o === '*' ? v * w : (w ? v / w : 0); } return v; };
  const add = () => { let v = mul(); while (s[i] === '+' || s[i] === '-') { const o = s[i++], w = mul(); v = o === '+' ? v + w : v - w; } return v; };
  try { const v = add(); return Number.isFinite(v) ? v : 0; } catch { return 0; }
}
/** A macro's primitives for given parameters → [{ exposure, pts }] in the unit of the file (polygons). */
function macroShapes(body, params) {
  const vars = [0, ...params]; const out = [];
  for (const raw of body) {
    const t = raw.trim(); if (!t || t[0] === '0' && /^0[\s]/.test(t) && !/^0,/.test(t)) continue;
    if (t[0] === '$') { const m = /^\$(\d+)\s*=(.*)$/.exec(t); if (m) vars[+m[1]] = evalExpr(m[2], vars); continue; }
    const a = t.split(',').map((x) => x.trim()); const code = +a[0]; const v = (k) => evalExpr(a[k] ?? '0', vars);
    const exp = v(1) !== 0;
    switch (code) {
      case 1: { const d = v(2), cx = v(3), cy = v(4), r = v(5); out.push({ exp, pts: rot(circlePts(cx, cy, d / 2, 32), r) }); break; }
      case 20: { const w = v(2), x1 = v(3), y1 = v(4), x2 = v(5), y2 = v(6), r = v(7); const a2 = Math.atan2(y2 - y1, x2 - x1), nx = -Math.sin(a2) * w / 2, ny = Math.cos(a2) * w / 2; out.push({ exp, pts: rot([[x1 + nx, y1 + ny], [x2 + nx, y2 + ny], [x2 - nx, y2 - ny], [x1 - nx, y1 - ny]], r) }); break; }
      case 21: { const w = v(2), h = v(3), cx = v(4), cy = v(5), r = v(6); out.push({ exp, pts: rot([[cx - w / 2, cy - h / 2], [cx + w / 2, cy - h / 2], [cx + w / 2, cy + h / 2], [cx - w / 2, cy + h / 2]], r) }); break; }
      case 22: { const w = v(2), h = v(3), x = v(4), y = v(5), r = v(6); out.push({ exp, pts: rot([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], r) }); break; }
      case 4: { const n = Math.max(0, Math.round(v(2))); const pts = []; for (let k = 0; k <= n; k++) pts.push([v(3 + 2 * k), v(4 + 2 * k)]); out.push({ exp, pts: rot(pts.slice(0, n > 0 ? n + 1 : 0), v(3 + 2 * (n + 1))) }); break; }
      case 5: { const n = Math.max(3, Math.round(v(2))), cx = v(3), cy = v(4), d = v(5), r = v(6); out.push({ exp, pts: rot(circlePts(cx, cy, d / 2, n), r) }); break; }
      case 7: { const cx = v(2), cy = v(3), od = v(4), id = v(5), r = v(8); out.push({ exp, pts: rot(circlePts(cx, cy, od / 2, 32), r) }); out.push({ exp: false, pts: rot(circlePts(cx, cy, id / 2, 32), r) }); break; }
      default: break;
    }
  }
  return out;
}

function readExcellon(text, name, cv, stats, notes) {
  let metric = false, lz = null, dec = null, tools = {}, cur = null, body = false, inRout = false, mode = 'drill';
  let x = 0, y = 0, fmtInt = null; const holes = [], slots = []; let routePath = [];
  const lines = text.split(/\r?\n/);
  if (!/(LZ|TZ)/.test(text.slice(0, 3000))) {   // not stated: leading zeros omitted unless the digit strings are all full length
    const toks = text.match(/[XY]-?\d+(?=[XYGM\s]|$)/g) || [], full = toks.filter((q) => q.replace(/^[XY]-?/, '').length >= 6).length;
    lz = toks.length > 0 && full / toks.length > 0.9;
  }
  const val = (s) => {
    if (s === undefined) return null;
    if (s.includes('.')) return parseFloat(s);
    const neg = s[0] === '-', digits = s.replace(/^[-+]/, '');
    const total = metric ? 6 : 6, d = metric ? 3 : 4;   // 3.3 / 2.4 default
    let p = digits;
    if (lz !== false) p = digits.padEnd(total, '0'); else p = digits.padStart(total, '0');
    let v = parseInt(p.slice(0, total - d) + p.slice(total - d), 10) / Math.pow(10, d);
    return neg ? -v : v;
  };
  const toMm = (v) => (metric ? v : v * 25.4);
  for (let ln of lines) {
    ln = ln.trim(); if (!ln || ln[0] === ';') continue;
    if (!body) {
      if (/^M48/.test(ln)) continue;
      if (/^(METRIC|INCH)/.test(ln)) { metric = ln.startsWith('METRIC'); if (/LZ/.test(ln)) lz = true; if (/TZ/.test(ln)) lz = false; continue; }
      if (/^FMAT/.test(ln)) continue;
      const t = /^T(\d+)(?:.*?C([\d.]+))/.exec(ln); if (t) { tools[+t[1]] = parseFloat(t[2]); continue; }
      if (ln === '%' || ln === 'M95') { body = true; continue; }
      continue;
    }
    if (/^(M30|M00)/.test(ln)) break;
    if (/^(METRIC|INCH)/.test(ln)) { metric = ln.startsWith('METRIC'); if (/LZ/.test(ln)) lz = true; if (/TZ/.test(ln)) lz = false; continue; }
    if (/^M71/.test(ln)) { metric = true; continue; } if (/^M72/.test(ln)) { metric = false; continue; }
    if (/^G90|^G91|^G05|^G93|^%/.test(ln) && !/X|Y/.test(ln)) continue;
    let m;
    if ((m = /^T(\d+).*?C([\d.]+)/.exec(ln)) && !/X|Y/.test(ln)) { tools[+m[1]] = parseFloat(m[2]); continue; }
    if ((m = /^T(\d+)$/.exec(ln))) { cur = +m[1]; continue; }
    if (/^M15/.test(ln)) { inRout = true; routePath = [[x, y]]; continue; }
    if (/^M16|^M17/.test(ln)) { if (inRout && routePath.length > 1 && cur) slots.push({ d: tools[cur] ?? 0, pts: routePath.slice() }); inRout = false; continue; }
    if (/^G0[01]|^G00|^G01/.test(ln) && !/^G0[23]/.test(ln)) { m = /X(-?[\d.]+)?Y(-?[\d.]+)?/.exec(ln); if (m) { if (m[1] !== undefined) x = toMm(val(m[1])); if (m[2] !== undefined) y = toMm(val(m[2])); if (inRout) routePath.push([x, y]); } if (/^G00/.test(ln) && inRout) routePath = [[x, y]]; continue; }
    if ((m = /^X(-?[\d.]+)?(?:Y(-?[\d.]+)?)?(?:G85X(-?[\d.]+)?(?:Y(-?[\d.]+)?)?)?/.exec(ln)) || (m = /^Y(-?[\d.]+)/.exec(ln) && null)) {
      if (m[1] !== undefined) x = toMm(val(m[1])); if (m[2] !== undefined) y = toMm(val(m[2]));
      if (m[3] !== undefined || /G85/.test(ln)) { const x2 = m[3] !== undefined ? toMm(val(m[3])) : x, y2 = m[4] !== undefined ? toMm(val(m[4])) : y; slots.push({ d: tools[cur] ?? 0, pts: [[x, y], [x2, y2]] }); x = x2; y = y2; }
      else if (!inRout && cur) holes.push({ x, y, d: tools[cur] ?? 0 });
      else if (inRout) routePath.push([x, y]);
      continue;
    }
    if ((m = /^Y(-?[\d.]+)/.exec(ln))) { y = toMm(val(m[1])); if (!inRout && cur) holes.push({ x, y, d: tools[cur] ?? 0 }); }
  }
  const layer = 'Drill';
  const dmm = (d) => toMm(d);
  for (const h of holes) cv.circle(layer, h.x, h.y, Math.max(dmm(h.d) / 2, 0.01), { stroke: COLORS.drill });
  for (const s of slots) { const w = Math.max(dmm(s.d), 0.02); const pts = s.pts; for (let k = 0; k + 1 < pts.length; k++) cv.poly(layer, stadium(pts[k][0], pts[k][1], pts[k + 1][0], pts[k + 1][1], w), { closed: true, stroke: COLORS.drill }); }
  stats.holes = holes.length; stats.slots = slots.length;
  notes.push('Drill file: ' + holes.length + ' holes, ' + slots.length + ' slots, ' + Object.keys(tools).length + ' tools; coordinates read as ' + (metric ? 'millimeters' : 'inches') + (lz !== false ? ' (leading zeros kept)' : ' (leading zeros omitted)') + '.');
}

export function readGerber(bytes, fileName = '') {
  const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const text = latin(u);
  const cv = new Canvas({ mm: 1 }), notes = [], stats = { tracks: 0, flashes: 0, regions: 0, arcs: 0, clearDropped: 0, holes: 0, slots: 0 };
  const ext = (String(fileName).match(/\.([A-Za-z0-9]+)$/)?.[1] || '').toLowerCase();
  if (/^\s*(;[^\n]*\n\s*)*M48/m.test(text.slice(0, 2000)) && !/%FS/.test(text.slice(0, 4000))) { readExcellon(text, fileName, cv, stats, notes); return { svg: cv.toSvg(), notes, stats, empty: cv.empty }; }
  if (!/%FS|%MO|G04|D0[123]/.test(text.slice(0, 5000))) throw new Error('Not a Gerber (RS-274X) or Excellon drill file');
  // ---- split into extended (%...%) and data (...*) blocks
  const blocks = []; let i = 0; const n = text.length;
  while (i < n) {
    const c = text[i];
    if (c === '%') { const j = text.indexOf('%', i + 1); const body = text.slice(i + 1, j < 0 ? n : j); for (const b of body.split('*')) if (b.trim()) blocks.push({ ext: true, t: b.trim() }); i = j < 0 ? n : j + 1; }
    else if (c === '*' || c <= ' ') i++;
    else { const j = text.indexOf('*', i); const t = text.slice(i, j < 0 ? n : j).replace(/\s+/g, ''); if (t) blocks.push({ ext: false, t }); i = j < 0 ? n : j + 1; }
  }
  let fs = { zero: 'L', abs: true, xi: 2, xd: 4, yi: 2, yd: 4 }, mm = 1, apertures = {}, macros = {};
  let x = 0, y = 0, cur = null, interp = 1, quad = 'multi', polarity = 'D', inRegion = false, region = null, regionContours = [];
  let fileFunction = '', objs = [];   // objs: { type, ...} recorded for step-repeat
  let sr = null, srStart = 0; const macroDefs = new Map();
  const coord = (s, ints, decs) => {
    if (s === undefined || s === '') return null;
    const neg = s[0] === '-'; const dg = s.replace(/^[-+]/, '');
    if (dg.includes('.')) return parseFloat(s);
    const total = ints + decs; let p = dg;
    if (fs.zero === 'L') p = dg.padStart(total, '0'); else p = dg.padEnd(total, '0');
    const v = parseInt(p, 10) / Math.pow(10, decs); return neg ? -v : v;
  };
  const emit = (o) => { if (polarity === 'C') { stats.clearDropped++; return; } objs.push(o); };
  const apShape = (ap, cx, cy) => {
    if (!ap) return null;
    const s = mm;
    if (ap.t === 'C') { return { pts: circlePts(cx, cy, ap.p[0] * s / 2, 24), hole: ap.p[1] ? ap.p[1] * s / 2 : 0, cx, cy }; }
    if (ap.t === 'R') { const w = ap.p[0] * s, h = (ap.p[1] ?? ap.p[0]) * s; return { pts: [[cx - w / 2, cy - h / 2], [cx + w / 2, cy - h / 2], [cx + w / 2, cy + h / 2], [cx - w / 2, cy + h / 2]], hole: ap.p[2] ? ap.p[2] * s / 2 : 0, cx, cy }; }
    if (ap.t === 'O') { const w = ap.p[0] * s, h = (ap.p[1] ?? ap.p[0]) * s; const r = Math.min(w, h) / 2, pts = []; if (w >= h) { const d = (w - h) / 2; for (let k = 0; k <= 8; k++) { const t = -Math.PI / 2 + Math.PI * k / 8; pts.push([cx + d + r * Math.cos(t), cy + r * Math.sin(t)]); } for (let k = 0; k <= 8; k++) { const t = Math.PI / 2 + Math.PI * k / 8; pts.push([cx - d + r * Math.cos(t), cy + r * Math.sin(t)]); } } else { const d = (h - w) / 2; for (let k = 0; k <= 8; k++) { const t = Math.PI * k / 8; pts.push([cx + r * Math.cos(t), cy + d + r * Math.sin(t)]); } for (let k = 0; k <= 8; k++) { const t = Math.PI + Math.PI * k / 8; pts.push([cx + r * Math.cos(t), cy - d + r * Math.sin(t)]); } } return { pts, hole: ap.p[2] ? ap.p[2] * s / 2 : 0, cx, cy }; }
    if (ap.t === 'P') { const d = ap.p[0] * s, nn = Math.max(3, Math.round(ap.p[1] || 3)), r = ap.p[2] || 0; return { pts: rot(circlePts(cx, cy, d / 2, nn), r, cx, cy), hole: ap.p[3] ? ap.p[3] * s / 2 : 0, cx, cy }; }
    const mac = macros[ap.t]; if (mac) { const sh = macroShapes(mac, ap.p); const dark = sh.filter((q) => q.exp).map((q) => q.pts.map(([px, py]) => [cx + px * s, cy + py * s])); return { multi: dark, cx, cy }; }
    return null;
  };
  const flash = (px, py) => {
    const ap = apertures[cur]; const sh = apShape(ap, px, py); if (!sh) return;
    if (sh.multi) for (const p of sh.multi) emit({ type: 'poly', pts: p }); else { emit({ type: 'poly', pts: sh.pts }); if (sh.hole) emit({ type: 'circle', cx: px, cy: py, r: sh.hole }); }
    stats.flashes++;
  };
  const arcTo = (nx, ny, I, J, cw) => {
    // centre: I, J are offsets from the start (signed in multi-quadrant mode; unsigned in G74: try the four sign choices)
    let cands;
    if (quad === 'multi') cands = [[x + I, y + J]]; else cands = [[x + I, y + J], [x - I, y + J], [x + I, y - J], [x - I, y - J]];
    let best = null;
    for (const [cx, cy] of cands) { const r1 = Math.hypot(x - cx, y - cy), r2 = Math.hypot(nx - cx, ny - cy); const err = Math.abs(r1 - r2); if (!best || err < best.err) best = { cx, cy, err, r: (r1 + r2) / 2 }; }
    const a0 = Math.atan2(y - best.cy, x - best.cx) * 180 / Math.PI; let a1 = Math.atan2(ny - best.cy, nx - best.cx) * 180 / Math.PI;
    let sweep = a1 - a0; if (cw) { while (sweep >= 0) sweep -= 360; } else { while (sweep <= 0) sweep += 360; }
    if (Math.abs(x - nx) < 1e-9 && Math.abs(y - ny) < 1e-9) sweep = cw ? -360 : 360;
    return { cx: best.cx, cy: best.cy, r: best.r, a0, sweep };
  };
  for (const b of blocks) {
    const t = b.t;
    if (b.ext) {
      let m;
      if ((m = /^FS([LTD])([AI])X(\d)(\d)Y(\d)(\d)/.exec(t))) { fs = { zero: m[1] === 'T' ? 'T' : 'L', abs: m[2] === 'A', xi: +m[3], xd: +m[4], yi: +m[5], yd: +m[6] }; }
      else if ((m = /^MO(MM|IN)/.exec(t))) mm = m[1] === 'MM' ? 1 : 25.4;
      else if ((m = /^ADD(\d+)([A-Za-z_][\w.$]*),?(.*)$/.exec(t))) apertures['D' + +m[1]] = { t: m[2], p: m[3] ? m[3].split('X').map((v) => parseFloat(v) || 0) : [] };
      else if ((m = /^AM(.+)$/.exec(t))) { const nm = m[1]; macros[nm] = []; macroDefs.set(nm, macros[nm]); /* body follows as the following blocks */ macros.__cur = nm; }
      else if ((m = /^LP([DC])/.exec(t))) polarity = m[1];
      else if ((m = /^TF\.FileFunction,(.*)$/.exec(t))) fileFunction = m[1].split(',').slice(0, 3).join(' ').replace(/Copper,L(\d+),(\w+)/, 'Copper L$1 $2');
      else if ((m = /^SR(?:X(\d+))?(?:Y(\d+))?(?:I([-\d.]+))?(?:J([-\d.]+))?$/.exec(t))) {
        if (sr) { // close the previous block: replicate
          for (let ix = 0; ix < sr.x; ix++) for (let iy = 0; iy < sr.y; iy++) { if (!ix && !iy) continue; for (const o of objs.slice(srStart)) objs.push(shift(o, ix * sr.i * mm, iy * sr.j * mm)); }
          sr = null;
        }
        if (m[1] || m[2]) { sr = { x: +m[1] || 1, y: +m[2] || 1, i: parseFloat(m[3]) || 0, j: parseFloat(m[4]) || 0 }; srStart = objs.length; }
      }
      else if (macros.__cur && /^[0-9$]/.test(t)) macros[macros.__cur].push(t);
      continue;
    }
    macros.__cur = null;
    let m;
    if (/^G04/.test(t)) continue;
    if (t === 'M02' || t === 'M00') break;
    if (t === 'G70') { mm = 25.4; continue; } if (t === 'G71') { mm = 1; continue; } if (t === 'G90') { fs.abs = true; continue; } if (t === 'G91') { fs.abs = false; continue; }
    if (t === 'G74') { quad = 'single'; continue; } if (t === 'G75') { quad = 'multi'; continue; }
    if (t === 'G36') { inRegion = true; region = null; regionContours = []; continue; }
    if (t === 'G37') { if (region && region.length > 2) regionContours.push(region); if (regionContours.length) { emit({ type: 'region', contours: regionContours }); stats.regions++; } inRegion = false; region = null; regionContours = []; continue; }
    if ((m = /^D(\d+)$/.exec(t)) && +m[1] >= 10) { cur = 'D' + +m[1]; continue; }
    if ((m = /^(?:G0?([123]))?(?:X(-?[\d.]+))?(?:Y(-?[\d.]+))?(?:I(-?[\d.]+))?(?:J(-?[\d.]+))?(?:D0?([123]))?$/.exec(t)) && (m[2] !== undefined || m[3] !== undefined || m[6] !== undefined || m[1] !== undefined)) {
      if (m[1]) interp = +m[1];
      const nxv = coord(m[2], fs.xi, fs.xd), nyv = coord(m[3], fs.yi, fs.yd), Iv = coord(m[4], fs.xi, fs.xd), Jv = coord(m[5], fs.yi, fs.yd), d = m[6];
      const nx = nxv === null ? x : (fs.abs ? nxv * mm : x + nxv * mm), ny = nyv === null ? y : (fs.abs ? nyv * mm : y + nyv * mm);
      if (d === '2') { if (inRegion) { if (region && region.length > 2) regionContours.push(region); region = [[nx, ny]]; } x = nx; y = ny; continue; }
      if (d === '3') { flash(nx, ny); x = nx; y = ny; continue; }
      if (d === '1' || (d === undefined && (m[2] !== undefined || m[3] !== undefined))) {
        if (interp === 1) {
          if (inRegion) { if (!region) region = [[x, y]]; region.push([nx, ny]); }
          else { const ap = apertures[cur]; const w = ap && (ap.t === 'C' || ap.t === 'R' || ap.t === 'O') ? ap.p[0] * mm : 0; emit({ type: 'track', a: [x, y], b: [nx, ny], w }); stats.tracks++; }
        } else {
          const arc = arcTo(nx, ny, (Iv ?? 0) * mm, (Jv ?? 0) * mm, interp === 2);
          if (inRegion) { if (!region) region = [[x, y]]; const nseg = Math.max(2, Math.ceil(Math.abs(arc.sweep) / 6)); for (let k = 1; k <= nseg; k++) { const a = (arc.a0 + arc.sweep * k / nseg) * Math.PI / 180; region.push([arc.cx + arc.r * Math.cos(a), arc.cy + arc.r * Math.sin(a)]); } }
          else { emit({ type: 'arc', ...arc }); stats.arcs++; }
        }
        x = nx; y = ny; continue;
      }
      x = nx; y = ny; continue;
    }
  }
  if (sr) for (let ix = 0; ix < sr.x; ix++) for (let iy = 0; iy < sr.y; iy++) { if (!ix && !iy) continue; for (const o of objs.slice(srStart)) objs.push(shift(o, ix * sr.i * mm, iy * sr.j * mm)); }
  { const nT = objs.filter((o) => o.type === 'track').length, nO = objs.length - nT; CAPN = 8; for (const c of [8, 3, 0]) { CAPN = c; if (nT * (c > 0 ? 2 * c + 2 : 2) + nO * 20 < 44000) break; } if (CAPN === 0) notes.push('Big layer: track widths are drawn as centerlines to stay under CadCraft\'s shape limit.'); }
  const nameOf = fileFunction || EXT_NAMES[ext] || (String(fileName).replace(/\.[^.]+$/, '') || 'Gerber');
  const kind = /copper/i.test(nameOf) ? 'copper' : /silk|legend/i.test(nameOf) ? 'silk' : /mask/i.test(nameOf) ? 'mask' : /paste/i.test(nameOf) ? 'paste' : /outline|profile|edge/i.test(nameOf) ? 'outline' : 'other';
  const color = COLORS[kind], layer = nameOf;
  for (const o of objs) {
    if (o.type === 'track') { if (o.w > 1e-6 && CAPN > 0) cv.poly(layer, stadium(o.a[0], o.a[1], o.b[0], o.b[1], o.w), { closed: true, stroke: color }); else cv.poly(layer, [o.a, o.b], { stroke: color }); }
    else if (o.type === 'poly') cv.poly(layer, o.pts, { closed: true, stroke: color });
    else if (o.type === 'circle') cv.circle(layer, o.cx, o.cy, o.r, { stroke: color });
    else if (o.type === 'arc') cv.arc(layer, o.cx, o.cy, o.r, o.a0, o.a0 + o.sweep, { ccw: o.sweep > 0, stroke: color });
    else if (o.type === 'region') cv.polys(layer, o.contours, { closed: true, fill: color, stroke: color });
  }
  if (stats.clearDropped) notes.push('Clear-polarity objects dropped: ' + stats.clearDropped + ' (they cut the copper in the file; here the dark objects are drawn without the cut-outs).');
  notes.push(stats.tracks + ' tracks, ' + stats.flashes + ' pads, ' + stats.regions + ' regions, ' + stats.arcs + ' arcs. Tracks and pads are drawn as outlines, regions as fills; track widths are kept, arc tracks are centerlines; aperture rotation / mirror and net attributes are not applied.');
  return { svg: cv.toSvg(), notes, stats, empty: cv.empty };
}
function shift(o, dx, dy) {
  if (o.type === 'track') return { ...o, a: [o.a[0] + dx, o.a[1] + dy], b: [o.b[0] + dx, o.b[1] + dy] };
  if (o.type === 'poly') return { ...o, pts: o.pts.map(([x, y]) => [x + dx, y + dy]) };
  if (o.type === 'circle') return { ...o, cx: o.cx + dx, cy: o.cy + dy };
  if (o.type === 'arc') return { ...o, cx: o.cx + dx, cy: o.cy + dy };
  if (o.type === 'region') return { ...o, contours: o.contours.map((c) => c.map(([x, y]) => [x + dx, y + dy])) };
  return o;
}
