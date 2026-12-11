/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — file-format reader. */
/**
 * odb.js — ODB++ job archives (.tgz, .tar, .tar.gz, .zip) drawn layer by layer. Written from the public ODB++ Design Format Specification
 * structure: matrix/matrix (STEP and LAYER arrays), steps/<step>/profile and steps/<step>/layers/<layer>/features with the symbol table
 * ("$n name": r<d>, s<s>, rect<w>x<h>, oval<w>x<h>, di, oct, hex, donut_r …), feature records L (line), P (pad), A (arc), S ... SE (surface with OB / OS / OC
 * / OE contours), units from the "U" line (inch with symbols in mils, or mm with symbols in microns), the drill layers' pads as holes.
 * Drawn: the profile, every board layer (copper, mask, paste, silk, drill, document), pads and lines as outlines, surfaces as filled contours.
 * Not drawn: component layers and packages, nets / EDA data, text and barcodes (T, B), user-defined symbols (a small circle marks the place),
 * negative polarity cut-outs, step-and-repeat of child steps, compressed .Z layer files.
 *   readOdb(bytes) → Promise<{ svg, notes, stats, empty }>
 */
import { Canvas } from './svg.js';
import { unzip } from './zip.js';

const MAX = 400 * 1024 * 1024;
async function gunzip(u) {
  const ds = new DecompressionStream('gzip'), w = ds.writable.getWriter();
  w.write(u).catch(() => {}); w.close().catch(() => {});
  const r = ds.readable.getReader(), chunks = []; let n = 0;
  for (;;) { const { done, value } = await r.read(); if (done) break; n += value.length; if (n > MAX) throw new Error('The archive is larger than the 400 MB safety limit'); chunks.push(value); }
  const out = new Uint8Array(n); let o = 0; for (const c of chunks) { out.set(c, o); o += c.length; }
  return out;
}
function tarFiles(t) {
  const files = new Map(); const dec = new TextDecoder(); let o = 0, longName = null;
  const str = (a, b) => dec.decode(t.subarray(a, b)).replace(/\0.*$/, '');
  while (o + 512 <= t.length) {
    if (t[o] === 0) break;
    let name = str(o, o + 100); const prefix = str(o + 345, o + 500); if (prefix) name = prefix + '/' + name;
    const size = parseInt(str(o + 124, o + 136).trim() || '0', 8), type = String.fromCharCode(t[o + 156] || 48);
    const data = t.subarray(o + 512, o + 512 + size);
    if (type === 'L') longName = dec.decode(data).replace(/\0.*$/, '');
    else if (type === '0' || type === '\0') { files.set(longName || name, data); longName = null; }
    else longName = null;
    o += 512 + Math.ceil(size / 512) * 512;
  }
  return files;
}
const COLORS = { SIGNAL: '#b36b00', POWER_GROUND: '#b36b00', MIXED: '#b36b00', SOLDER_MASK: '#007a33', SOLDER_PASTE: '#7a7a7a', SILK_SCREEN: '#003399', DRILL: '#cc0000', ROUT: '#cc0000', DOCUMENT: '#555555', COMPONENT: '#555555' };
let PADN_G = 24;
const circ = (cx, cy, r, n = 24, a0 = 0) => { const p = []; for (let k = 0; k < n; k++) { const t = a0 + 2 * Math.PI * k / n; p.push([cx + r * Math.cos(t), cy + r * Math.sin(t)]); } return p; };
function symPoly(sym, unit) {   // → polygons around (0,0) in mm, or null
  const k = unit; let m;
  if ((m = /^r([\d.]+)$/.exec(sym))) return [circ(0, 0, +m[1] * k / 2, PADN_G)];
  if ((m = /^s([\d.]+)$/.exec(sym))) { const h = +m[1] * k / 2; return [[[-h, -h], [h, -h], [h, h], [-h, h]]]; }
  if ((m = /^rect([\d.]+)x([\d.]+)/.exec(sym))) { const w = +m[1] * k / 2, h = +m[2] * k / 2; return [[[-w, -h], [w, -h], [w, h], [-w, h]]]; }
  if ((m = /^oval([\d.]+)x([\d.]+)/.exec(sym))) { const w = +m[1] * k, h = +m[2] * k, r = Math.min(w, h) / 2, pts = []; if (w >= h) { const d = (w - h) / 2; for (let i = 0; i <= 8; i++) { const t = -Math.PI / 2 + Math.PI * i / 8; pts.push([d + r * Math.cos(t), r * Math.sin(t)]); } for (let i = 0; i <= 8; i++) { const t = Math.PI / 2 + Math.PI * i / 8; pts.push([-d + r * Math.cos(t), r * Math.sin(t)]); } } else { const d = (h - w) / 2; for (let i = 0; i <= 8; i++) { const t = Math.PI * i / 8; pts.push([r * Math.cos(t), d + r * Math.sin(t)]); } for (let i = 0; i <= 8; i++) { const t = Math.PI + Math.PI * i / 8; pts.push([r * Math.cos(t), -d + r * Math.sin(t)]); } } return [pts]; }
  if ((m = /^di([\d.]+)x([\d.]+)/.exec(sym))) { const w = +m[1] * k / 2, h = +m[2] * k / 2; return [[[-w, 0], [0, -h], [w, 0], [0, h]]]; }
  if ((m = /^hex_l([\d.]+)x([\d.]+)/.exec(sym)) || (m = /^hex_s([\d.]+)x([\d.]+)/.exec(sym))) return [circ(0, 0, +m[1] * k / 2, 6)];
  if ((m = /^oct([\d.]+)x([\d.]+)/.exec(sym))) return [circ(0, 0, +m[1] * k / 2, 8, Math.PI / 8)];
  if ((m = /^donut_r([\d.]+)x([\d.]+)/.exec(sym))) return [circ(0, 0, +m[1] * k / 2), circ(0, 0, +m[2] * k / 2)];
  if ((m = /^donut_s([\d.]+)x([\d.]+)/.exec(sym))) { const a = +m[1] * k / 2, b = +m[2] * k / 2; return [[[-a, -a], [a, -a], [a, a], [-a, a]], [[-b, -b], [b, -b], [b, b], [-b, b]]]; }
  return null;
}
const arcPts = (xs, ys, xe, ye, xc, yc, cw) => {
  const r = Math.hypot(xs - xc, ys - yc); let a0 = Math.atan2(ys - yc, xs - xc), a1 = Math.atan2(ye - yc, xe - xc);
  if (cw) { while (a1 >= a0) a1 -= 2 * Math.PI; } else { while (a1 <= a0) a1 += 2 * Math.PI; }
  if (Math.abs(xs - xe) < 1e-9 && Math.abs(ys - ye) < 1e-9) a1 = a0 + (cw ? -1 : 1) * 2 * Math.PI;
  const n = Math.max(3, Math.ceil(Math.abs(a1 - a0) / (Math.PI / 24))), out = []; for (let k = 1; k <= n; k++) { const t = a0 + (a1 - a0) * k / n; out.push([xc + r * Math.cos(t), yc + r * Math.sin(t)]); } return out;
};

export async function readOdb(bytes, fileName = '') {
  let u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let files;
  if (u[0] === 0x50 && u[1] === 0x4b) { const z = unzip(u); files = new Map(); for (const [k, v] of z) if (!k.endsWith('/')) files.set(k, await v.bytes()); }
  else { if (u[0] === 0x1f && u[1] === 0x8b) u = await gunzip(u); files = tarFiles(u); }
  const dec = new TextDecoder();
  const paths = [...files.keys()];
  const mpath = paths.find((p) => /(^|\/)matrix\/matrix$/.test(p));
  if (!mpath) throw new Error('Not an ODB++ archive: no matrix/matrix file found');
  const root = mpath.replace(/matrix\/matrix$/, '');
  const text = (p) => (files.has(p) ? dec.decode(files.get(p)) : null);
  const blocks = (t, kind) => { const out = []; const re = new RegExp(kind + '\\s*\\{([^}]*)\\}', 'g'); let m; while ((m = re.exec(t))) { const o = {}; for (const l of m[1].split(/\r?\n/)) { const q = /^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/.exec(l); if (q) o[q[1]] = q[2]; } out.push(o); } return out; };
  const matrix = text(mpath), steps = blocks(matrix, 'STEP'), layers = blocks(matrix, 'LAYER').sort((a, b) => +a.ROW - +b.ROW);
  const stepName = (steps[0] && steps[0].NAME || 'pcb').toLowerCase();
  const base = root + 'steps/' + stepName + '/';
  const info = text(root + 'misc/info') || '', hdr = text(base + 'stephdr') || '';
  const unitOf = (t) => (/UNITS\s*=\s*MM/i.test(t) ? 'MM' : /UNITS\s*=\s*INCH/i.test(t) ? 'INCH' : null);
  let jobUnit = unitOf(hdr) || unitOf(info) || 'INCH';
  const cv = new Canvas({ mm: 1 }), notes = [], stats = { layers: 0, pads: 0, lines: 0, arcs: 0, surfaces: 0, userSymbols: 0, skippedText: 0 };
  // one feature file → drawing
  let CAP = 8, PADN = 24;   // round caps / circles: segments; lowered for big jobs so SVGIN's 50,000-shape limit holds
  const draw = (layerName, ftext, color, unitIn) => {
    let unit = unitIn; const syms = [];
    const lines = ftext.split(/\r?\n/); let surf = null, contour = null, contours = null;
    const K = () => (unit === 'MM' ? 1 : 25.4), SK = () => (unit === 'MM' ? 0.001 : 0.0254);   // coordinates → mm, symbol size → mm
    let uniqueSyms = new Set();
    for (const raw of lines) {
      const l = raw.trim(); if (!l || l[0] === '#' || l[0] === '@' || l[0] === '&') continue;
      let m;
      if ((m = /^U\s+(MM|INCH)/i.exec(l))) { unit = m[1].toUpperCase(); continue; }
      if (l[0] === '$') { const q = /^\$(\d+)\s+(\S+)/.exec(l); if (q) syms[+q[1]] = q[2]; continue; }
      if (/^UNITS\s*=/.test(l) || /^ID\s*=/.test(l)) continue;
      const t = l.split(';')[0].trim().split(/\s+/);
      const op = t[0];
      if (op === 'S') { contours = []; surf = true; continue; }
      if (op === 'OB') { contour = { pts: [[+t[1] * K(), +t[2] * K()]], hole: t[3] === 'H' }; contours.push(contour); continue; }
      if (op === 'OS' && contour) { contour.pts.push([+t[1] * K(), +t[2] * K()]); continue; }
      if (op === 'OC' && contour) { const last = contour.pts[contour.pts.length - 1]; contour.pts.push(...arcPts(last[0], last[1], +t[1] * K(), +t[2] * K(), +t[3] * K(), +t[4] * K(), t[5] === 'Y')); continue; }
      if (op === 'OE') { contour = null; continue; }
      if (op === 'SE') { if (contours && contours.length) { cv.polys(layerName, contours.filter((c) => c.pts.length > 2).map((c) => c.pts), { closed: true, fill: color, stroke: color }); stats.surfaces++; } surf = null; contours = null; continue; }
      if (op === 'L') { const a = [+t[1] * K(), +t[2] * K()], b = [+t[3] * K(), +t[4] * K()], sy = syms[+t[5]] || ''; const w = (/^r([\d.]+)$/.exec(sy) ? +RegExp.$1 : /^s([\d.]+)$/.exec(sy) ? +RegExp.$1 : 0) * SK(); if (w > 1e-6) { const ang = Math.atan2(b[1] - a[1], b[0] - a[0]), r = w / 2, pts = []; if (CAP > 0) { for (let i = 0; i <= CAP; i++) { const q = ang - Math.PI / 2 + Math.PI * i / CAP; pts.push([b[0] + r * Math.cos(q), b[1] + r * Math.sin(q)]); } for (let i = 0; i <= CAP; i++) { const q = ang + Math.PI / 2 + Math.PI * i / CAP; pts.push([a[0] + r * Math.cos(q), a[1] + r * Math.sin(q)]); } cv.poly(layerName, pts, { closed: true, stroke: color }); } else cv.poly(layerName, [a, b], { stroke: color }); } else cv.poly(layerName, [a, b], { stroke: color }); stats.lines++; continue; }
      if (op === 'A') { const xs = +t[1] * K(), ys = +t[2] * K(), xe = +t[3] * K(), ye = +t[4] * K(), xc = +t[5] * K(), yc = +t[6] * K(), cw = t[t.length - 1] === 'Y'; const r = Math.hypot(xs - xc, ys - yc), a0 = Math.atan2(ys - yc, xs - xc) * 180 / Math.PI, a1 = Math.atan2(ye - yc, xe - xc) * 180 / Math.PI; cv.arc(layerName, xc, yc, r, a0, a1, { ccw: !cw, stroke: color }); stats.arcs++; continue; }
      if (op === 'P') {
        const x = +t[1] * K(), y = +t[2] * K(), sy = syms[+t[3]] || '', orient = +(t[6] ?? 0) || 0, ang = +(t[7] ?? 0) || 0;
        PADN_G = PADN; const polys = symPoly(sy, SK());
        if (!polys) { stats.userSymbols++; cv.circle(layerName, x, y, 0.15, { stroke: color }); stats.pads++; continue; }
        let rotDeg = orient >= 8 ? ang : (orient % 4) * 90; const mir = orient >= 4 && orient < 8;
        const c = Math.cos(rotDeg * Math.PI / 180), s = Math.sin(rotDeg * Math.PI / 180);
        for (const poly of polys) cv.poly(layerName, poly.map(([px, py]) => { const qx = mir ? -px : px; return [x + qx * c - py * s, y + qx * s + py * c]; }), { closed: true, stroke: color });
        stats.pads++; continue;
      }
      if (op === 'T' || op === 'B') { stats.skippedText++; continue; }
    }
  };
  // detail: count the line and pad records first
  { let nL = 0, nP = 0, nS = 0; for (const L of layers) { const ft = text(base + 'layers/' + L.NAME.toLowerCase() + '/features'); if (!ft) continue; nL += (ft.match(/^L /gm) || []).length; nP += (ft.match(/^P /gm) || []).length; nS += (ft.match(/^O[SBC] /gm) || []).length; }
    const cost = (cap, pn) => nL * (cap > 0 ? 2 * cap + 2 : 2) + nP * (pn + 1) + nS;
    for (const [cap, pn] of [[8, 24], [3, 12], [0, 8], [0, 4]]) { CAP = cap; PADN = pn; if (cost(cap, pn) < 44000) break; }
    if (CAP < 8) notes.push('Big job: track widths are drawn as centerlines and round pads with fewer sides, so the drawing stays under CadCraft\'s shape limit.'); }
  // the profile
  const prof = text(base + 'profile');
  if (prof) draw('Profile', prof, '#000000', jobUnit);
  for (const L of layers) {
    if (L.TYPE === 'COMPONENT') continue;
    const name = L.NAME.toLowerCase(); const ft = text(base + 'layers/' + name + '/features');
    if (!ft) continue;
    stats.layers++;
    draw(L.NAME, ft, COLORS[L.TYPE] || '#000000', jobUnit);
  }
  notes.push('Step "' + stepName + '", ' + stats.layers + ' layers: ' + stats.pads + ' pads, ' + stats.lines + ' lines, ' + stats.arcs + ' arcs, ' + stats.surfaces + ' surfaces' + (stats.userSymbols ? ', ' + stats.userSymbols + ' pads with user symbols (marked by a small circle)' : '') + '.');
  if (stats.skippedText) notes.push('Text and barcodes not drawn: ' + stats.skippedText + '.');
  notes.push('Component layers, nets, packages, negative-polarity cut-outs and child-step repeats are not carried over.');
  return { svg: cv.toSvg(), notes, stats, empty: cv.empty };
}
