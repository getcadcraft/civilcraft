/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — file-format reader. */
/**
 * hpgl.js — HP-GL / HP-GL/2 plot files (.plt .hpgl) drawn as lines and arcs. Written from the public HP-GL/2 command descriptions
 * (the plotter language: two-letter commands ended by ";", PU/PD/PA/PR, AA/AR, CI, EA/ER/RA/RR/EW, polygon mode PM/EP/FP, PE
 * polyline encoded, SP/PC/NP/CR pens, IP/SC scaling, plus the PJL / PCL wrapper that plot drivers put around HP-GL/2).
 * Drawn: pen-down moves, arcs, circles, rectangles, wedges (as outlines), filled polygons (FP, as filled paths), one layer per pen.
 * Not drawn: text (LB), line types and widths, fill patterns (a filled polygon is solid), rotation (RO), pen-down scale details
 * beyond IP/SC, raster commands. Units: plotter units 0.025 mm, or the scaling from IP/SC.
 *   readHpgl(bytes) → { svg, notes: [...], stats: { pens, lines, arcs, fills, text } }
 */
import { Canvas, PEN_COLORS } from './svg.js';

const latin = (u8) => { let s = ''; const C = 0x8000; for (let i = 0; i < u8.length; i += C) s += String.fromCharCode.apply(null, u8.subarray(i, i + C)); return s; };

/** Decode a PE (polyline encoded) body (string without the PE and the ";") → ops list. */
function peDecode(str, st) {
  const out = []; let base = 64, frac = 0, i = 0, relative = true, penUp = false, sevenBit = false;
  const isVal = (c) => (sevenBit ? c >= 63 && c <= 126 : (c >= 63 && c <= 126) || (c >= 191 && c <= 254));
  const num = () => {
    let v = 0, shift = 0; const bits = base === 32 ? 5 : 6;
    for (;;) {
      if (i >= str.length) return null;
      const c = str.charCodeAt(i++); let d;
      const term = base === 32 ? (c >= 95 && c <= 126) : (c >= 191 && c <= 254);
      if (base === 32) d = term ? c - 95 : c - 63; else d = term ? c - 191 : c - 63;
      if (d < 0) return null;
      v += d * Math.pow(2, shift); shift += bits;
      if (term) break;
    }
    const neg = v % 2 === 1; v = Math.floor(v / 2); return neg ? -v : v;
  };
  while (i < str.length) {
    const c = str.charCodeAt(i);
    if (c === 58) { i++; num(); out.push({ pen: true }); continue; }                 // ':' select pen (number follows)
    if (c === 60) { i++; penUp = true; continue; }                                    // '<' pen up
    if (c === 62) { i++; const f = num(); if (f !== null) frac = f; continue; }       // '>' fraction bits
    if (c === 61) { i++; relative = false; continue; }                                // '=' absolute
    if (c === 55) { i++; sevenBit = true; base = 32; continue; }                      // '7' 7-bit mode
    if (c === 54 || c === 52) { i++; base = 64; sevenBit = false; continue; }
    if (!isVal(c)) { i++; continue; }
    const x = num(), y = num(); if (x === null || y === null) break;
    const k = Math.pow(2, frac);
    out.push({ x: x / k, y: y / k, rel: relative, up: penUp }); penUp = false; relative = true;
  }
  return out;
}

export function readHpgl(bytes) {
  const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const text = latin(u), notes = []; const stats = { pens: new Set(), lines: 0, arcs: 0, fills: 0, text: 0 };
  // HP-GL/2 starts at ESC % n B (n = 0 PCL, 1 HP-GL/2); anything before the first "ESC%1B" / "ESC%0B" is PJL / PCL. Plain HP-GL has none.
  let start = 0; const m = /\x1b%-?\d+B/.exec(text); if (m) start = m.index + m[0].length;
  let body = text.slice(start);
  // inside a PCL stream HP-GL/2 can switch back to PCL: cut each "ESC%0A" / "ESC%-12345X" and the PCL between a leave and the next enter
  body = body.replace(/\x1b%-?\d+[AX][\s\S]*?(?=\x1b%-?\d*B|$)/g, ';').replace(/\x1b%-?\d+B/g, ';').replace(/\x1b[^;A-Z]*[A-Za-z]/g, ';');
  const cv = new Canvas({ mm: 0.025 });
  let x = 0, y = 0, down = false, rel = false, pen = 1, scaleK = 0.025;
  let ip = null, sc = null;
  const palette = new Map(); let polyMode = false, poly = [], subs = [], cur = null, crRange = 255;
  const penName = () => 'Pen ' + pen, penColor = () => palette.get(pen) || PEN_COLORS[pen % PEN_COLORS.length];
  const tx = (X, Y) => {
    if (!sc) return [X, Y];
    const [xmin, xmax, ymin, ymax] = sc, [p1x, p1y, p2x, p2y] = ip || [0, 0, 10000, 7000];
    return [p1x + (X - xmin) * (p2x - p1x) / (xmax - xmin), p1y + (Y - ymin) * (p2y - p1y) / (ymax - ymin)];
  };
  const pts = [];   // the polyline being drawn with the pen down
  const flush = () => { if (pts.length > 1) { cv.poly(penName(), pts.slice(), { stroke: penColor() }); stats.lines += pts.length - 1; stats.pens.add(pen); } pts.length = 0; };
  const moveTo = (nx, ny, isDown) => {
    if (polyMode) { if (!isDown || !cur) { cur = [[nx, ny]]; subs.push(cur); } else cur.push([nx, ny]); x = nx; y = ny; return; }
    if (isDown) { if (!pts.length) pts.push([x, y]); pts.push([nx, ny]); } else flush();
    x = nx; y = ny;
  };
  const arcAbout = (cx, cy, sweepDeg, chordDeg = 5) => {
    const r = Math.hypot(x - cx, y - cy); if (!(r > 0)) return;
    const a0 = Math.atan2(y - cy, x - cx) * 180 / Math.PI;
    if (polyMode || down === false && false) { /* handled below */ }
    const n = Math.max(2, Math.ceil(Math.abs(sweepDeg) / Math.max(chordDeg, 1)));
    const pp = [];
    for (let k = 1; k <= n; k++) { const a = (a0 + sweepDeg * k / n) * Math.PI / 180; pp.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); }
    if (!polyMode && down) { flush(); cv.arc(penName(), cx, cy, r, a0, a0 + sweepDeg, { ccw: sweepDeg > 0, stroke: penColor() }); stats.arcs++; stats.pens.add(pen); const e = pp[pp.length - 1]; x = e[0]; y = e[1]; return; }
    for (const p of pp) moveTo(p[0], p[1], down);
  };
  const rect = (x0, y0, x1, y1) => { const r = [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]; if (polyMode) { subs.push(r.slice()); cur = null; } else { flush(); cv.poly(penName(), r, { closed: true, stroke: penColor() }); stats.lines += 4; stats.pens.add(pen); } };
  const cmds = body.split(/;|\n|\r/);
  // labels (LB ... \x03) hold text with ';' inside: strip them first
  const clean = body.replace(/LB[^\x03]*\x03/g, () => { stats.text++; return ';'; }).replace(/\bLB[^;\n]*[;\n]/g, () => { stats.text++; return ';'; });
  const tokens = clean.split(/[;\n\r]+/);
  let i = 0;
  for (let ti = 0; ti < tokens.length; ti++) {
    let t = tokens[ti].trim(); if (!t) continue;
    // plain HP-GL has commands run together without ";": split "PU0,0PD1,1" at each 2-letter code
    const parts = t.match(/(?:PE[^;]*|[A-Za-z]{2}[-+0-9.,\s]*)/g) || [];
    for (const part of parts) {
      const op = part.slice(0, 2).toUpperCase(), arg = part.slice(2).trim();
      const nums = arg.length ? arg.split(/[,\s]+/).filter(Boolean).map(Number) : [];
      switch (op) {
        case 'IN': case 'DF': flush(); down = false; rel = false; sc = null; break;
        case 'SP': flush(); pen = nums.length ? Math.max(0, Math.round(nums[0])) : 0; if (pen === 0) pen = 1; break;
        case 'PC': if (nums.length >= 4) palette.set(Math.round(nums[0]), '#' + [1, 2, 3].map((k) => Math.max(0, Math.min(255, Math.round(nums[k] * 255 / crRange))).toString(16).padStart(2, '0')).join('')); break;
        case 'CR': if (nums.length >= 6) crRange = Math.max(nums[1], nums[3], nums[5]) || 255; break;
        case 'IP': ip = nums.length >= 4 ? nums.slice(0, 4) : [0, 0, 10000, 7000]; break;
        case 'SC': if (nums.length >= 4 && nums[1] !== nums[0] && nums[3] !== nums[2]) sc = nums.slice(0, 4); else sc = null; break;
        case 'PA': rel = false; if (nums.length) for (let k = 0; k + 1 < nums.length; k += 2) { const p = tx(nums[k], nums[k + 1]); moveTo(p[0], p[1], down); } break;
        case 'PR': rel = true; for (let k = 0; k + 1 < nums.length; k += 2) { const o = sc ? tx(nums[k] + sc[0], nums[k + 1] + sc[2]) : [nums[k], nums[k + 1]]; const d = sc ? [o[0] - tx(sc[0], sc[2])[0], o[1] - tx(sc[0], sc[2])[1]] : o; moveTo(x + d[0], y + d[1], down); } break;
        case 'PU': down = false; flush(); for (let k = 0; k + 1 < nums.length; k += 2) { if (rel) { moveTo(x + nums[k], y + nums[k + 1], false); } else { const p = tx(nums[k], nums[k + 1]); moveTo(p[0], p[1], false); } } break;
        case 'PD': down = true; for (let k = 0; k + 1 < nums.length; k += 2) { if (rel) { moveTo(x + nums[k], y + nums[k + 1], true); } else { const p = tx(nums[k], nums[k + 1]); moveTo(p[0], p[1], true); } } if (!nums.length && !polyMode && !pts.length) pts.push([x, y]); break;
        case 'AA': case 'AR': if (nums.length >= 3) { const c = op === 'AR' ? [x + nums[0], y + nums[1]] : tx(nums[0], nums[1]); arcAbout(c[0], c[1], nums[2], nums[3] || 5); } break;
        case 'CI': if (nums.length >= 1) { const r = nums[0]; if (polyMode) { const p = []; for (let k = 0; k <= 72; k++) p.push([x + r * Math.cos(k * Math.PI / 36), y + r * Math.sin(k * Math.PI / 36)]); subs.push(p); cur = null; } else { flush(); cv.circle(penName(), x, y, r, { stroke: penColor() }); stats.arcs++; stats.pens.add(pen); } } break;
        case 'EA': if (nums.length >= 2) { const p = tx(nums[0], nums[1]); rect(x, y, p[0], p[1]); } break;
        case 'ER': if (nums.length >= 2) rect(x, y, x + nums[0], y + nums[1]); break;
        case 'RA': case 'RR': if (nums.length >= 2) { const p = op === 'RR' ? [x + nums[0], y + nums[1]] : tx(nums[0], nums[1]); const r = [[x, y], [p[0], y], [p[0], p[1]], [x, p[1]]]; flush(); cv.poly(penName(), r, { closed: true, fill: penColor(), stroke: null }); stats.fills++; stats.pens.add(pen); } break;
        case 'EW': case 'WG': if (nums.length >= 3) { const r = nums[0], a0 = nums[1], sw = nums[2]; const p = [[x, y]]; const n = Math.max(2, Math.ceil(Math.abs(sw) / 5)); for (let k = 0; k <= n; k++) { const a = (a0 + sw * k / n) * Math.PI / 180; p.push([x + r * Math.cos(a), y + r * Math.sin(a)]); } flush(); cv.poly(penName(), p, op === 'WG' ? { closed: true, fill: penColor(), stroke: null } : { closed: true, stroke: penColor() }); stats.lines += p.length; stats.pens.add(pen); } break;
        case 'PM': if (nums[0] === 0 || nums.length === 0) { flush(); polyMode = true; subs = []; cur = null; } else if (nums[0] === 1) { cur = null; } else if (nums[0] === 2) { polyMode = false; } break;
        case 'FP': if (subs.length) { cv.polys(penName(), subs, { closed: true, fill: penColor(), stroke: null }); stats.fills++; stats.pens.add(pen); } break;
        case 'EP': if (subs.length) { for (const s of subs) cv.poly(penName(), s, { closed: false, stroke: penColor() }); stats.lines += subs.length; stats.pens.add(pen); } break;
        case 'PE': {
          flush();
          for (const o of peDecode(part.slice(2), {})) {
            if (o.pen) { flush(); continue; }
            const nx = o.rel ? x + o.x : o.x, ny = o.rel ? y + o.y : o.y;
            if (o.up) { flush(); down = false; }
            else if (!down && !pts.length) down = true;
            moveTo(nx, ny, !o.up && true);
          }
          break;
        }
        default: break;
      }
    }
  }
  flush();
  stats.pens = stats.pens.size;
  if (stats.text) notes.push('Text (LB labels) not drawn: ' + stats.text);
  notes.push('Line widths, line types and fill patterns are not carried over (filled areas are solid).');
  return { svg: cv.toSvg(), notes, stats, empty: cv.empty };
}
