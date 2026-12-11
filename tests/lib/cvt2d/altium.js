/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — file-format reader. */
/**
 * altium.js — Altium / Protel .PcbDoc and .SchDoc drawn as geometry. The files read here come in two containers with the same text records:
 *   - the ASCII form: one record per line, "|RECORD=Track|LAYER=TOP|X1=1986.77mil|…" (boards) and "|RECORD=13|LOCATION.X=500|…" (schematics);
 *   - the OLE compound file: a schematic keeps the same records, length-prefixed, in its FileHeader stream (read here with cfb.js).
 * Written from the records in sample files and the public description of the record parameters. Boards: outline (Board vertices), Track (stadium
 * outlines), Arc, Pad (round, rectangle, octagon, with drill), Via, Region and Polygon (outlines), Fill, one layer per Altium layer. Schematics (units
 * of 10 mil): wires, polylines, polygons, rectangles, round rectangles, lines, arcs, ellipses, pins, junctions and power ports; text is not drawn.
 * NOT read: the binary board streams of an OLE .PcbDoc (Board6, Tracks6, Pads6 …): the container opens, the streams are listed, nothing is drawn;
 * text, 3D bodies, rules, nets, library parts and any parameter not listed above.
 *   readAltium(bytes, name) → { svg, notes, stats, empty }
 */
import { Canvas } from './svg.js';
import { readCfb } from './cfb.js';

const MIL = 0.0254;
const LAYERS = { TOP: 'Top Layer', BOTTOM: 'Bottom Layer', TOPOVERLAY: 'Top Overlay', BOTTOMOVERLAY: 'Bottom Overlay', TOPSOLDER: 'Top Solder', BOTTOMSOLDER: 'Bottom Solder', TOPPASTE: 'Top Paste', BOTTOMPASTE: 'Bottom Paste', KEEPOUT: 'Keep-Out', MULTILAYER: 'Multi-Layer', DRILLGUIDE: 'Drill Guide', DRILLDRAWING: 'Drill Drawing' };
const layerName = (s) => { if (!s) return 'Layer'; const u = s.toUpperCase(); if (LAYERS[u]) return LAYERS[u]; let m; if ((m = /^MID(\d+)$/.exec(u))) return 'Mid-Layer ' + m[1]; if ((m = /^MECHANICAL(\d+)$/.exec(u))) return 'Mechanical ' + m[1]; if ((m = /^PLANE(\d+)$/.exec(u))) return 'Internal Plane ' + m[1]; return s; };
const COL = { 'Top Layer': '#cc0000', 'Bottom Layer': '#0000cc', 'Top Overlay': '#b8a000', 'Bottom Overlay': '#806000', 'Multi-Layer': '#808080', 'Keep-Out': '#cc00cc', 'Top Solder': '#7a007a', 'Bottom Solder': '#7a007a' };
const val = (s) => { if (s === undefined) return 0; const n = parseFloat(s); if (!Number.isFinite(n)) return 0; return /mm\s*$/i.test(s) ? n : n * MIL; };   // board values: mil unless "mm"
const circ = (cx, cy, r, n = 24) => { const p = []; for (let k = 0; k < n; k++) { const t = 2 * Math.PI * k / n; p.push([cx + r * Math.cos(t), cy + r * Math.sin(t)]); } return p; };
const stad = (a, b, w) => { const r = w / 2, ang = Math.atan2(b[1] - a[1], b[0] - a[0]), pts = []; for (let i = 0; i <= 6; i++) { const t = ang - Math.PI / 2 + Math.PI * i / 6; pts.push([b[0] + r * Math.cos(t), b[1] + r * Math.sin(t)]); } for (let i = 0; i <= 6; i++) { const t = ang + Math.PI / 2 + Math.PI * i / 6; pts.push([a[0] + r * Math.cos(t), a[1] + r * Math.sin(t)]); } return pts; };

function parseLine(l) { const o = {}; for (const part of l.split('|')) { const i = part.indexOf('='); if (i > 0) o[part.slice(0, i).trim()] = part.slice(i + 1).trim(); } return o; }
const rotPts = (pts, deg, cx, cy) => { if (!deg) return pts; const c = Math.cos(deg * Math.PI / 180), s = Math.sin(deg * Math.PI / 180); return pts.map(([x, y]) => [cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c]); };

function pcb(recs, cv, notes) {
  const st = { tracks: 0, arcs: 0, pads: 0, vias: 0, regions: 0, fills: 0, text: 0, skipped: 0 };
  const contour = (r, prefix = '') => {   // Board / Region / Polygon vertices VX0.. with KIND 0 line / 1 arc
    const pts = []; let n = parseInt(r.MAINCONTOURVERTEXCOUNT || '0', 10); if (!n) { while (r['VX' + n] !== undefined) n++; }
    let prev = null;
    for (let i = 0; i < n; i++) {
      const x = val(r['VX' + i]), y = val(r['VY' + i]);
      if (r['KIND' + i] === '1' && prev) {   // an arc segment: centre CX / CY, start / end angles SA / EA, radius R
        const cx = val(r['CX' + i]), cy = val(r['CY' + i]), rad = val(r['R' + i]); let a0 = +r['SA' + i], a1 = +r['EA' + i];
        if (a1 < a0) a1 += 360; const nn = Math.max(4, Math.ceil((a1 - a0) / 8));
        for (let k = 0; k <= nn; k++) { const t = (a0 + (a1 - a0) * k / nn) * Math.PI / 180; pts.push([cx + rad * Math.cos(t), cy + rad * Math.sin(t)]); }
      } else pts.push([x, y]);
      prev = [x, y];
    }
    return pts;
  };
  for (const r of recs) {
    const L = layerName(r.LAYER), col = COL[L] || '#555555';
    switch (r.RECORD) {
      case 'Board': { const p = contour(r); if (p.length > 2) cv.poly('Board outline', p, { closed: true, stroke: '#000000' }); break; }
      case 'Track': { const a = [val(r.X1), val(r.Y1)], b = [val(r.X2), val(r.Y2)], w = val(r.WIDTH) || 0; cv.poly(L, w > 1e-4 ? stad(a, b, w) : [a, b], { closed: w > 1e-4, stroke: col }); st.tracks++; break; }
      case 'Arc': { const cx = val(r['LOCATION.X']), cy = val(r['LOCATION.Y']), rad = val(r.RADIUS); const a0 = +r.STARTANGLE || 0, a1 = +r.ENDANGLE || 0; if (rad > 0) { if (Math.abs(a1 - a0) >= 360 || a0 === a1) cv.circle(L, cx, cy, rad, { stroke: col }); else cv.arc(L, cx, cy, rad, a0, a1, { ccw: true, stroke: col }); st.arcs++; } break; }
      case 'Pad': { const x = val(r.X), y = val(r.Y), w = val(r.XSIZE || r.TOPXSIZE) || 0.5, h = val(r.YSIZE || r.TOPYSIZE) || w, rot = +r.ROTATION || 0, hole = val(r.HOLESIZE); let poly; const sh = (r.SHAPE || 'ROUND').toUpperCase();
        if (sh === 'RECTANGLE') poly = [[x - w / 2, y - h / 2], [x + w / 2, y - h / 2], [x + w / 2, y + h / 2], [x - w / 2, y + h / 2]]; else if (sh === 'OCTAGONAL') poly = circ(x, y, Math.max(w, h) / 2, 8).map(([px, py]) => [px, py]); else if (w === h) poly = circ(x, y, w / 2); else { const rr = Math.min(w, h) / 2, d = Math.abs(w - h) / 2; poly = []; const horiz = w > h; for (let i = 0; i <= 8; i++) { const t = (horiz ? -Math.PI / 2 : 0) + Math.PI * i / 8; poly.push(horiz ? [x + d + rr * Math.cos(t), y + rr * Math.sin(t)] : [x + rr * Math.cos(t), y + d + rr * Math.sin(t)]); } for (let i = 0; i <= 8; i++) { const t = (horiz ? Math.PI / 2 : Math.PI) + Math.PI * i / 8; poly.push(horiz ? [x - d + rr * Math.cos(t), y + rr * Math.sin(t)] : [x + rr * Math.cos(t), y - d + rr * Math.sin(t)]); } }
        cv.poly(L, rotPts(poly, rot, x, y), { closed: true, stroke: col }); if (hole > 0) cv.circle('Drill', x, y, hole / 2, { stroke: '#cc0000' }); st.pads++; break; }
      case 'Via': { const x = val(r.X), y = val(r.Y), d = val(r.DIAMETER) || 0.6, h = val(r.HOLESIZE); cv.circle('Via', x, y, d / 2, { stroke: '#00a0a0' }); if (h > 0) cv.circle('Drill', x, y, h / 2, { stroke: '#cc0000' }); st.vias++; break; }
      case 'Region': case 'Polygon': { const p = contour(r); if (p.length > 2) { cv.poly(L, p, { closed: true, stroke: col, fill: r.RECORD === 'Region' && /COPPER|TOP|BOTTOM/i.test(r.LAYER || '') && r.KIND === '0' && false ? col : null }); st.regions++; } break; }
      case 'Fill': { const x1 = val(r.X1), y1 = val(r.Y1), x2 = val(r.X2), y2 = val(r.Y2); cv.poly(L, rotPts([[x1, y1], [x2, y1], [x2, y2], [x1, y2]], +r.ROTATION || 0, (x1 + x2) / 2, (y1 + y2) / 2), { closed: true, stroke: col }); st.fills++; break; }
      case 'Text': st.text++; break;
      default: break;
    }
  }
  notes.push('Board: ' + st.tracks + ' tracks, ' + st.arcs + ' arcs, ' + st.pads + ' pads, ' + st.vias + ' vias, ' + st.regions + ' regions / polygon outlines, ' + st.fills + ' fills.' + (st.text ? ' Text not drawn (' + st.text + ').' : ''));
  notes.push('Pours are outlines (no hatch or clearance), component bodies, 3D, rules and nets are not read.');
  return st;
}

function sch(recs, cv, notes) {
  const st = { wires: 0, shapes: 0, pins: 0, junctions: 0, text: 0, ports: 0 };
  const U = (r, k) => (parseFloat(r[k]) || 0) * 10 * MIL + (parseFloat(r[k + '_FRAC']) || 0) / 100000 * 10 * MIL;
  const pts = (r) => { const n = +r.LOCATIONCOUNT || 0, out = []; for (let i = 1; i <= n; i++) out.push([U(r, 'X' + i), U(r, 'Y' + i)]); return out; };
  for (const r of recs) {
    const owned = r.OWNERINDEX !== undefined && r.OWNERINDEX !== '' && r.OWNERINDEX !== '-1';
    const layer = owned ? 'Symbols' : 'Sheet drawing';
    switch (r.RECORD) {
      case '27': { const p = pts(r); if (p.length > 1) { cv.poly('Wires', p, { stroke: '#006400' }); st.wires++; } break; }
      case '6': { const p = pts(r); if (p.length > 1) { cv.poly(layer, p, { stroke: '#8b0000' }); st.shapes++; } break; }
      case '7': { const p = pts(r); if (p.length > 2) { cv.poly(layer, p, { closed: true, stroke: '#8b0000' }); st.shapes++; } break; }
      case '13': cv.poly(layer, [[U(r, 'LOCATION.X'), U(r, 'LOCATION.Y')], [U(r, 'CORNER.X'), U(r, 'CORNER.Y')]], { stroke: '#8b0000' }); st.shapes++; break;
      case '14': case '10': { const x1 = U(r, 'LOCATION.X'), y1 = U(r, 'LOCATION.Y'), x2 = U(r, 'CORNER.X'), y2 = U(r, 'CORNER.Y'); cv.poly(layer, [[x1, y1], [x2, y1], [x2, y2], [x1, y2]], { closed: true, stroke: '#8b0000' }); st.shapes++; break; }
      case '12': { const cx = U(r, 'LOCATION.X'), cy = U(r, 'LOCATION.Y'), rad = U(r, 'RADIUS'), a0 = +r.STARTANGLE || 0, a1 = +r.ENDANGLE || 360; if (rad > 0) { cv.arc(layer, cx, cy, rad, a0, a1, { ccw: true, stroke: '#8b0000' }); st.shapes++; } break; }
      case '8': { const cx = U(r, 'LOCATION.X'), cy = U(r, 'LOCATION.Y'), rx = U(r, 'RADIUS'), ry = r.SECONDARYRADIUS ? U(r, 'SECONDARYRADIUS') : rx; if (rx > 0) { cv.poly(layer, circ(0, 0, 1, 48).map(([x, y]) => [cx + x * rx, cy + y * ry]), { closed: true, stroke: '#8b0000' }); st.shapes++; } break; }
      case '2': { const x = U(r, 'LOCATION.X'), y = U(r, 'LOCATION.Y'), len = U(r, 'PINLENGTH'), o = (parseInt(r.PINCONGLOMERATE || '0', 10)) & 3; const d = [[1, 0], [0, 1], [-1, 0], [0, -1]][o]; cv.poly('Pins', [[x, y], [x + d[0] * len, y + d[1] * len]], { stroke: '#8b0000' }); st.pins++; break; }
      case '29': { const x = U(r, 'LOCATION.X'), y = U(r, 'LOCATION.Y'); cv.circle('Wires', x, y, 0.4, { stroke: '#006400' }); st.junctions++; break; }
      case '17': { const x = U(r, 'LOCATION.X'), y = U(r, 'LOCATION.Y'), o = (+r.ORIENTATION || 0) & 3; const d = [[0, 1], [-1, 0], [0, -1], [1, 0]][o]; cv.poly('Power ports', [[x, y], [x + d[0] * 5, y + d[1] * 5]], { stroke: '#8b0000' }); cv.poly('Power ports', [[x + d[0] * 5 - d[1] * 2.5, y + d[1] * 5 + d[0] * 2.5], [x + d[0] * 5 + d[1] * 2.5, y + d[1] * 5 - d[0] * 2.5]], { stroke: '#8b0000' }); st.ports++; break; }
      case '4': case '25': case '34': case '41': case '28': case '31': st.text++; break;
      default: break;
    }
  }
  notes.push('Schematic: ' + st.wires + ' wires, ' + st.shapes + ' graphic primitives, ' + st.pins + ' pins, ' + st.junctions + ' junctions, ' + st.ports + ' power ports. Text is not drawn (' + st.text + ' items).');
  return st;
}

export function readAltium(bytes, fileName = '') {
  const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const cv = new Canvas({ mm: 1 }), notes = [];
  let stats, recs = [], kind = /schdoc$/i.test(fileName) ? 'sch' : 'pcb';
  const head = new TextDecoder('latin1').decode(u.subarray(0, 64));
  if (u[0] === 0xd0 && u[1] === 0xcf) {   // OLE
    const f = readCfb(u); const fh = f.get('FileHeader');
    if (fh && /\.schdoc$/i.test(fileName) || fh && !f.has('Board6/Data')) {
      kind = 'sch'; const dec = new TextDecoder('utf-8'); let o = 0;
      while (o + 4 <= fh.length) { const len = (fh[o] | fh[o + 1] << 8 | fh[o + 2] << 16) >>> 0, flag = fh[o + 3]; o += 4; if (len === 0 || o + len > fh.length) break; if (flag === 0) recs.push(parseLine(dec.decode(fh.subarray(o, o + len)).replace(/\0.*$/, ''))); o += len; }
    } else {
      const names = [...f.keys()].filter((k) => /\/Data$/.test(k)).slice(0, 12).join(', ');
      throw new Error('This is an OLE (binary) Altium board: its streams (' + names + ' …) are not decoded yet. Save the board as ASCII (File > Save As > PCB ASCII File) to open it.');
    }
  } else {
    if (!/^\|(RECORD|HEADER)=/.test(head)) throw new Error('Not an Altium / Protel ASCII file or OLE container');
    const text = new TextDecoder('latin1').decode(u);
    for (const l of text.split(/\r?\n/)) { if (l[0] === '|') recs.push(parseLine(l)); }
    kind = /HEADER=Protel for Windows - Schematic/i.test(head) || recs.some((r) => /^\d+$/.test(r.RECORD || '')) ? 'sch' : 'pcb';
  }
  stats = kind === 'sch' ? sch(recs, cv, notes) : pcb(recs, cv, notes);
  return { svg: cv.toSvg(), notes, stats, empty: cv.empty };
}
