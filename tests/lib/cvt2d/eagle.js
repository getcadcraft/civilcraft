/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — file-format reader. */
/**
 * eagle.js — EAGLE boards (.brd) and schematics (.sch), the XML form, drawn as wires, arcs, circles, rectangles, polygons, pads, SMD pads, vias and
 * holes, one drawing layer per EAGLE layer (Top, Bottom, Dimension, tPlace, tDocu, Nets …). Written from the public EAGLE XML structure
 * (eagle.dtd: <layers>, <plain>, <libraries> with packages / symbols / devicesets, <elements>, <signals>, <parts>, <sheets> / <instances> / <nets>).
 * Placement follows the file: element x / y / rot (R0..R270, MR0.. mirrored), wire `curve` angles become arcs, pad / via drills are circles.
 * Not drawn: text and its fonts, attributes, net names, design rules, the binary pre-XML format (EAGLE 5 and older).
 *   readEagle(bytes) → { svg, notes, stats, empty }
 */
import { Canvas } from './svg.js';
import { parseXml, kids, kid, num } from './xml.js';

const COLORS = ['#000000', '#233bdb', '#23b523', '#17b5b5', '#b52323', '#b523b5', '#b57a23', '#9a9a9a', '#5a5a5a', '#5a5aff', '#5aff5a', '#5affff', '#ff5a5a', '#ff5aff', '#bfb000', '#505050'];
const mat = (rotStr) => { const m = /^(S?)(M?)R(-?\d+(?:\.\d+)?)$/.exec(rotStr || 'R0') || [0, '', '', '0']; const a = +m[3] * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), mir = m[2] === 'M'; return { c, s, mir }; };
const place = (p, r, tx, ty) => { let x = p[0], y = p[1]; if (r.mir) x = -x; return [x * r.c - y * r.s + tx, x * r.s + y * r.c + ty]; };

export function readEagle(bytes) {
  const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const text = new TextDecoder('utf-8').decode(u);
  if (!/<eagle[\s>]/.test(text.slice(0, 4000))) throw new Error('Not an EAGLE XML file (the binary format of EAGLE 5 and older is not read)');
  const root = parseXml(text);
  const eagle = root.name === 'eagle' ? root : kid(root, 'eagle');
  const drawing = kid(eagle, 'drawing');
  const layerNames = new Map();
  const ld = kid(drawing, 'layers'); if (ld) for (const l of kids(ld, 'layer')) layerNames.set(l.attrs.number, { name: l.attrs.name, color: +l.attrs.color });
  const cv = new Canvas({ mm: 1 });
  const stats = { wires: 0, arcs: 0, pads: 0, vias: 0, holes: 0, polygons: 0, elements: 0, text: 0, instances: 0 };
  const col = (ln) => { const l = layerNames.get(ln); return COLORS[((l && l.color) || +ln || 0) % COLORS.length]; };
  const lay = (ln) => { const l = layerNames.get(ln); return l ? l.name : 'Layer ' + ln; };
  const T = (node) => ({ m: null });
  const wire = (w, rm, tx, ty) => {
    const a = place([num(w.attrs.x1), num(w.attrs.y1)], rm, tx, ty), b = place([num(w.attrs.x2), num(w.attrs.y2)], rm, tx, ty);
    const L = lay(w.attrs.layer), c = col(w.attrs.layer), curve = num(w.attrs.curve, 0);
    if (Math.abs(curve) > 0.01) {
      const th = (rm.mir ? -curve : curve) * Math.PI / 180, ch = Math.hypot(b[0] - a[0], b[1] - a[1]); if (ch < 1e-9) return;
      const r = ch / (2 * Math.sin(Math.abs(th) / 2)), mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, d = Math.sqrt(Math.max(r * r - ch * ch / 4, 0)), nx = -(b[1] - a[1]) / ch, ny = (b[0] - a[0]) / ch;
      const sgn = (th > 0 ? 1 : -1) * (Math.abs(th) > Math.PI ? -1 : 1);
      const cx = mx - nx * d * sgn, cy = my - ny * d * sgn;
      const a0 = Math.atan2(a[1] - cy, a[0] - cx) * 180 / Math.PI, a1 = Math.atan2(b[1] - cy, b[0] - cx) * 180 / Math.PI;
      cv.arc(L, cx, cy, r, a0, a1, { ccw: th > 0, stroke: c }); stats.arcs++;
    } else { cv.poly(L, [a, b], { stroke: c }); stats.wires++; }
  };
  const circle = (e, rm, tx, ty) => { const p = place([num(e.attrs.x), num(e.attrs.y)], rm, tx, ty); cv.circle(lay(e.attrs.layer), p[0], p[1], num(e.attrs.radius), { stroke: col(e.attrs.layer) }); stats.wires++; };
  const rect = (e, rm, tx, ty) => { const x1 = num(e.attrs.x1), y1 = num(e.attrs.y1), x2 = num(e.attrs.x2), y2 = num(e.attrs.y2); const r2 = mat(e.attrs.rot); const cx = (x1 + x2) / 2, cy = (y1 + y2) / 2; const loc = [[x1, y1], [x2, y1], [x2, y2], [x1, y2]].map(([x, y]) => { const dx = x - cx, dy = y - cy; return [cx + dx * r2.c - dy * r2.s, cy + dx * r2.s + dy * r2.c]; }); cv.poly(lay(e.attrs.layer), loc.map((p) => place(p, rm, tx, ty)), { closed: true, stroke: col(e.attrs.layer) }); stats.wires++; };
  const polygon = (e, rm, tx, ty) => { const v = kids(e, 'vertex').map((q) => place([num(q.attrs.x), num(q.attrs.y)], rm, tx, ty)); if (v.length > 2) { cv.poly(lay(e.attrs.layer), v, { closed: true, stroke: col(e.attrs.layer) }); stats.polygons++; } };
  const hole = (e, rm, tx, ty) => { const p = place([num(e.attrs.x), num(e.attrs.y)], rm, tx, ty); cv.circle('Holes', p[0], p[1], num(e.attrs.drill) / 2, { stroke: '#cc0000' }); stats.holes++; };
  const pad = (e, rm, tx, ty) => { const p = place([num(e.attrs.x), num(e.attrs.y)], rm, tx, ty), dr = num(e.attrs.drill); const dia = num(e.attrs.diameter) || dr * 1.8; cv.circle('Pads', p[0], p[1], dia / 2, { stroke: '#b57a23' }); if (dr > 0) cv.circle('Pads', p[0], p[1], dr / 2, { stroke: '#cc0000' }); stats.pads++; };
  const smd = (e, rm, tx, ty) => { const x = num(e.attrs.x), y = num(e.attrs.y), dx = num(e.attrs.dx) / 2, dy = num(e.attrs.dy) / 2, r2 = mat(e.attrs.rot); const pts = [[-dx, -dy], [dx, -dy], [dx, dy], [-dx, dy]].map(([px, py]) => place([x + px * r2.c - py * r2.s, y + px * r2.s + py * r2.c], rm, tx, ty)); cv.poly(lay(e.attrs.layer), pts, { closed: true, stroke: col(e.attrs.layer) }); stats.pads++; };
  const via = (e, rm, tx, ty) => { const p = place([num(e.attrs.x), num(e.attrs.y)], rm, tx, ty), dr = num(e.attrs.drill); cv.circle('Vias', p[0], p[1], Math.max(num(e.attrs.diameter) / 2, dr * 0.9), { stroke: '#17b5b5' }); cv.circle('Vias', p[0], p[1], dr / 2, { stroke: '#cc0000' }); stats.vias++; };
  const plainLike = (node, rm, tx, ty) => {
    for (const c of node.children) {
      switch (c.name) {
        case 'wire': wire(c, rm, tx, ty); break;
        case 'circle': circle(c, rm, tx, ty); break;
        case 'rectangle': rect(c, rm, tx, ty); break;
        case 'polygon': polygon(c, rm, tx, ty); break;
        case 'hole': hole(c, rm, tx, ty); break;
        case 'pad': pad(c, rm, tx, ty); break;
        case 'smd': smd(c, rm, tx, ty); break;
        case 'via': via(c, rm, tx, ty); break;
        case 'text': stats.text++; break;
        case 'frame': { const x1 = num(c.attrs.x1), y1 = num(c.attrs.y1), x2 = num(c.attrs.x2), y2 = num(c.attrs.y2); cv.poly(lay(c.attrs.layer), [[x1, y1], [x2, y1], [x2, y2], [x1, y2]].map((p) => place(p, rm, tx, ty)), { closed: true, stroke: col(c.attrs.layer) }); break; }
        default: break;
      }
    }
  };
  const ID = { c: 1, s: 0, mir: false };
  const libs = new Map();
  const libsNode = kid(drawing, 'libraries') || kid(kid(drawing, 'schematic') || { children: [] }, 'libraries') || kid(kid(drawing, 'board') || { children: [] }, 'libraries');
  const board = kid(drawing, 'board'), schematic = kid(drawing, 'schematic');
  const libsHolder = (board && kid(board, 'libraries')) || (schematic && kid(schematic, 'libraries'));
  if (libsHolder) for (const l of kids(libsHolder, 'library')) libs.set(l.attrs.name, l);
  if (board) {
    const plain = kid(board, 'plain'); if (plain) plainLike(plain, ID, 0, 0);
    const els = kid(board, 'elements');
    if (els) for (const e of kids(els, 'element')) {
      const lib = libs.get(e.attrs.library), pk = lib && kid(lib, 'packages') && kids(kid(lib, 'packages'), 'package').find((p) => p.attrs.name === e.attrs.package);
      stats.elements++;
      if (!pk) continue;
      const rm = mat(e.attrs.rot); plainLike(pk, rm, num(e.attrs.x), num(e.attrs.y));
    }
    const sigs = kid(board, 'signals');
    if (sigs) for (const s of kids(sigs, 'signal')) plainLike(s, ID, 0, 0);
  }
  if (schematic) {
    const parts = new Map(); const pn = kid(schematic, 'parts'); if (pn) for (const p of kids(pn, 'part')) parts.set(p.attrs.name, p);
    const symbolOf = (part, gate) => {
      const lib = libs.get(part.attrs.library), ds = lib && kid(lib, 'devicesets') && kids(kid(lib, 'devicesets'), 'deviceset').find((d) => d.attrs.name === part.attrs.deviceset);
      const g = ds && kid(ds, 'gates') && kids(kid(ds, 'gates'), 'gate').find((q) => q.attrs.name === gate); if (!g) return null;
      const sy = kid(lib, 'symbols') && kids(kid(lib, 'symbols'), 'symbol').find((q) => q.attrs.name === g.attrs.symbol);
      return sy ? { sy, gx: num(g.attrs.x), gy: num(g.attrs.y) } : null;
    };
    const sheets = kid(schematic, 'sheets'); let yOff = 0;
    if (sheets) for (const sh of kids(sheets, 'sheet')) {
      const plain = kid(sh, 'plain'); if (plain) plainLike(plain, ID, 0, yOff);
      const ins = kid(sh, 'instances');
      if (ins) for (const i of kids(ins, 'instance')) {
        stats.instances++;
        const part = parts.get(i.attrs.part); const sy = part && symbolOf(part, i.attrs.gate); if (!sy) continue;
        const rm = mat(i.attrs.rot);
        plainLike(sy.sy, rm, num(i.attrs.x), num(i.attrs.y) + yOff);
        for (const p of kids(sy.sy, 'pin')) { const len = { point: 0, short: 2.54, middle: 5.08, long: 7.62 }[p.attrs.length || 'long'] ?? 7.62; const pr = mat(p.attrs.rot); const a = [num(p.attrs.x), num(p.attrs.y)], b = [a[0] + len * pr.c, a[1] + len * pr.s]; cv.poly('Symbols', [place(a, rm, num(i.attrs.x), num(i.attrs.y) + yOff), place(b, rm, num(i.attrs.x), num(i.attrs.y) + yOff)], { stroke: '#8b0000' }); stats.wires++; }
      }
      const nets = kid(sh, 'nets');
      if (nets) for (const n of kids(nets, 'net')) for (const sg of kids(n, 'segment')) { for (const w of kids(sg, 'wire')) wire(w, ID, 0, yOff); for (const j of kids(sg, 'junction')) { const p = [num(j.attrs.x), num(j.attrs.y) + yOff]; cv.circle('Nets', p[0], p[1], 0.5, { stroke: col('91') }); } }
      const b = cv.b; yOff = Number.isFinite(b[1]) ? b[1] - 20 : yOff;
    }
  }
  const notes = [];
  notes.push((board ? 'Board: ' + stats.elements + ' parts placed, ' : 'Schematic: ' + stats.instances + ' symbols, ') + stats.wires + ' lines, ' + stats.arcs + ' arcs, ' + stats.pads + ' pads, ' + stats.vias + ' vias, ' + stats.holes + ' holes, ' + stats.polygons + ' polygons.');
  if (stats.text) notes.push('Text not drawn (' + stats.text + ' items in the file).');
  notes.push('Pad, via and SMD shapes are drawn simply (round / rectangle); rounded corners, thermals, net names and design rules are not carried over.');
  return { svg: cv.toSvg(), notes, stats, empty: cv.empty };
}
