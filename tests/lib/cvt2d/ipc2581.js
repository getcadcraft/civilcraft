/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — file-format reader. */
/**
 * ipc2581.js — IPC-2581 (revisions B and C, XML; .xml / .cvg) board data drawn as the profile, pads, lines, arcs, polylines, contours, holes and
 * slots, one layer per IPC layer. Written from the public structure of the standard: Content dictionaries (DictionaryStandard: Circle, RectCenter,
 * RectCorner, RectRound, Oval, Ellipse, Donut, Hexagon, Octagon, Triangle, Contour; DictionaryUser: UserSpecial; DictionaryLineDesc), Ecad / CadData /
 * Step (Profile, LayerFeature layerRef, Set, Pad / Hole / SlotCavity / Line / Arc / Polyline / Contour with Location, Xform), units MILLIMETER / INCH / MICRON.
 * Not drawn: components and packages (assembly), the bill of materials, stackup, net names, thermal / special primitives (outlined as circles), text.
 *   readIpc2581(bytes) → { svg, notes, stats, empty }
 */
import { Canvas } from './svg.js';
import { parseXml, kids, kid, num, all } from './xml.js';

const UNIT = { MILLIMETER: 1, INCH: 25.4, MICRON: 0.001, MILS: 0.0254 };
const circlePts = (cx, cy, r, n = 28) => { const p = []; for (let k = 0; k < n; k++) { const t = 2 * Math.PI * k / n; p.push([cx + r * Math.cos(t), cy + r * Math.sin(t)]); } return p; };
const COLORS = ['#b36b00', '#003399', '#007a33', '#7a7a7a', '#cc0000', '#7a007a', '#007a7a'];

export function readIpc2581(bytes) {
  const text = new TextDecoder('utf-8').decode(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes));
  if (!/<IPC-2581/.test(text.slice(0, 4000))) throw new Error('Not an IPC-2581 XML file');
  const root = parseXml(text);
  const cv = new Canvas({ mm: 1 }), notes = [], stats = { pads: 0, lines: 0, arcs: 0, holes: 0, contours: 0, layers: 0 };
  const hdr = all(root, 'CadHeader')[0]; let unit = UNIT[(hdr && hdr.attrs.units) || 'MILLIMETER'] ?? 1;
  // dictionaries (each with its own units)
  const std = new Map(), usr = new Map(), lines = new Map();
  for (const d of all(root, 'DictionaryStandard')) { const k = UNIT[d.attrs.units] ?? unit; for (const e of kids(d, 'EntryStandard')) std.set(e.attrs.id, { n: e.children[0], k }); }
  for (const d of all(root, 'DictionaryUser')) { const k = UNIT[d.attrs.units] ?? unit; for (const e of kids(d, 'EntryUser')) usr.set(e.attrs.id, { n: e, k }); }
  for (const d of all(root, 'DictionaryLineDesc')) { const k = UNIT[d.attrs.units] ?? unit; for (const e of kids(d, 'EntryLineDesc')) { const ld = kid(e, 'LineDesc'); if (ld) lines.set(e.attrs.id, num(ld.attrs.lineWidth) * k); } }
  const layerSide = new Map(); for (const l of all(root, 'Layer')) layerSide.set(l.attrs.name, l.attrs);
  const lw = (n, k) => { const ref = kid(n, 'LineDescRef'), ld = kid(n, 'LineDesc'); if (ref) return lines.get(ref.attrs.id) ?? 0; if (ld) return num(ld.attrs.lineWidth) * k; return 0; };
  const xf = (node) => { const x = kid(node, 'Xform'); return x ? { rot: num(x.attrs.rotation), mir: x.attrs.mirror === 'true', sc: num(x.attrs.scale, 1) || 1 } : { rot: 0, mir: false, sc: 1 }; };
  const tf = (p, t, ox, oy) => { let x = p[0] * t.sc, y = p[1] * t.sc; if (t.mir) x = -x; const a = t.rot * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); return [ox + x * c - y * s, oy + x * s + y * c]; };
  const polyPts = (poly, k) => { // PolyBegin / PolyStepSegment / PolyStepCurve → points (curves as chords of 12)
    const pts = []; let cx = null, cy = null;
    for (const s of poly.children) {
      const x = num(s.attrs.x) * k, y = num(s.attrs.y) * k;
      if (s.name === 'PolyBegin') { pts.push([x, y]); cx = x; cy = y; }
      else if (s.name === 'PolyStepSegment') { pts.push([x, y]); cx = x; cy = y; }
      else if (s.name === 'PolyStepCurve') {
        const ccx = num(s.attrs.centerX) * k, ccy = num(s.attrs.centerY) * k, cw = s.attrs.clockwise === 'true';
        let a0 = Math.atan2(cy - ccy, cx - ccx), a1 = Math.atan2(y - ccy, x - ccx), r = Math.hypot(cx - ccx, cy - ccy);
        if (cw) { while (a1 >= a0) a1 -= 2 * Math.PI; } else { while (a1 <= a0) a1 += 2 * Math.PI; }
        const n = Math.max(3, Math.ceil(Math.abs(a1 - a0) / (Math.PI / 18)));
        for (let q = 1; q <= n; q++) { const t = a0 + (a1 - a0) * q / n; pts.push([ccx + r * Math.cos(t), ccy + r * Math.sin(t)]); }
        cx = x; cy = y;
      }
    }
    return pts;
  };
  const contourPolys = (c, k) => { const out = []; const pg = kid(c, 'Polygon'); if (pg) out.push(polyPts(pg, k)); for (const cu of kids(c, 'Cutout')) out.push(polyPts(cu, k)); return out; };
  // a primitive as polygons around (0,0), in mm
  const primPolys = (node, k, depth = 0) => {
    if (!node) return [];
    const a = node.attrs;
    switch (node.name) {
      case 'Circle': return [circlePts(0, 0, num(a.diameter) * k / 2)];
      case 'RectCenter': { const w = num(a.width) * k / 2, h = num(a.height) * k / 2; return [[[-w, -h], [w, -h], [w, h], [-w, h]]]; }
      case 'RectCorner': return [[[num(a.lowerLeftX) * k, num(a.lowerLeftY) * k], [num(a.upperRightX) * k, num(a.lowerLeftY) * k], [num(a.upperRightX) * k, num(a.upperRightY) * k], [num(a.lowerLeftX) * k, num(a.upperRightY) * k]]];
      case 'RectRound': { const w = num(a.width) * k / 2, h = num(a.height) * k / 2; return [[[-w, -h], [w, -h], [w, h], [-w, h]]]; }
      case 'Oval': { const w = num(a.width) * k, h = num(a.height) * k, r = Math.min(w, h) / 2, pts = []; if (w >= h) { const d = (w - h) / 2; for (let i = 0; i <= 8; i++) { const t = -Math.PI / 2 + Math.PI * i / 8; pts.push([d + r * Math.cos(t), r * Math.sin(t)]); } for (let i = 0; i <= 8; i++) { const t = Math.PI / 2 + Math.PI * i / 8; pts.push([-d + r * Math.cos(t), r * Math.sin(t)]); } } else { const d = (h - w) / 2; for (let i = 0; i <= 8; i++) { const t = Math.PI * i / 8; pts.push([r * Math.cos(t), d + r * Math.sin(t)]); } for (let i = 0; i <= 8; i++) { const t = Math.PI + Math.PI * i / 8; pts.push([r * Math.cos(t), -d + r * Math.sin(t)]); } } return [pts]; }
      case 'Ellipse': { const w = num(a.width) * k / 2, h = num(a.height) * k / 2; return [circlePts(0, 0, 1).map(([x, y]) => [x * w, y * h])]; }
      case 'Donut': return [circlePts(0, 0, num(a.outerDiameter) * k / 2), circlePts(0, 0, num(a.innerDiameter) * k / 2)];
      case 'Hexagon': return [circlePts(0, 0, num(a.diameter || a.length) * k / 2, 6)];
      case 'Octagon': return [circlePts(0, 0, num(a.diameter || a.length) * k / 2, 8)];
      case 'Triangle': { const b = num(a.base) * k / 2, h = num(a.height) * k; return [[[-b, 0], [b, 0], [0, h]]]; }
      case 'Contour': return contourPolys(node, k);
      case 'Thermal': return [circlePts(0, 0, num(a.outerDiameter) * k / 2)];
      case 'UserSpecial': { const out = []; for (const c of node.children) { if (c.name === 'Contour') out.push(...contourPolys(c, k)); else if (c.name === 'Line') out.push([[num(c.attrs.startX) * k, num(c.attrs.startY) * k], [num(c.attrs.endX) * k, num(c.attrs.endY) * k]]); else if (/^(Circle|Oval|RectCenter)$/.test(c.name)) out.push(...primPolys(c, k)); } return out; }
      default: return [];
    }
  };
  const refPolys = (n) => {
    const s = kid(n, 'StandardPrimitiveRef'), u = kid(n, 'UserPrimitiveRef'), inl = n.children.find((c) => /^(Circle|RectCenter|RectCorner|RectRound|Oval|Ellipse|Donut|Hexagon|Octagon|Triangle|Contour|Thermal|UserSpecial)$/.test(c.name));
    if (s) { const e = std.get(s.attrs.id); return e ? primPolys(e.n, e.k) : []; }
    if (u) { const e = usr.get(u.attrs.id); return e ? primPolys(kid(e.n, 'UserSpecial') || e.n.children[0], e.k) : []; }
    if (inl) return primPolys(inl, unit);
    return [];
  };
  const stepNodes = all(root, 'Step');
  for (const step of stepNodes) {
    const prof = kid(step, 'Profile');
    if (prof) { const pg = kid(prof, 'Polygon'); if (pg) { const p = polyPts(pg, unit); if (p.length > 2) { cv.poly('Board profile', p, { closed: true, stroke: '#000000' }); stats.contours++; } } }
    for (const lf of kids(step, 'LayerFeature')) {
      const lname = lf.attrs.layerRef || 'Layer'; const li = stats.layers; if (!layerSide.has('__seen' + lname)) { layerSide.set('__seen' + lname, 1); stats.layers++; }
      const color = COLORS[[...layerSide.keys()].filter((q) => q.startsWith('__seen')).indexOf('__seen' + lname) % COLORS.length] || '#000000';
      const walk = (node) => {
        for (const c of node.children) {
          switch (c.name) {
            case 'Pad': case 'SlotCavity': case 'Hole': case 'Fiducial': case 'Target': {
              const loc = kid(c, 'Location'); const ox = loc ? num(loc.attrs.x) * unit : num(c.attrs.x) * unit, oy = loc ? num(loc.attrs.y) * unit : num(c.attrs.y) * unit; const t = xf(c);
              if (c.name === 'Hole') { cv.circle(lname + ' (holes)', ox, oy, num(c.attrs.diameter) * unit / 2, { stroke: '#cc0000' }); stats.holes++; break; }
              const polys = refPolys(c); if (!polys.length) { cv.circle(lname, ox, oy, 0.2, { stroke: color }); stats.pads++; break; }
              for (const p of polys) cv.poly(c.name === 'SlotCavity' ? lname + ' (slots)' : lname, p.map((q) => tf(q, t, ox, oy)), { closed: true, stroke: c.name === 'SlotCavity' ? '#cc0000' : color });
              stats.pads++; break;
            }
            case 'Line': { const w = lw(c, unit); const a = [num(c.attrs.startX) * unit, num(c.attrs.startY) * unit], b = [num(c.attrs.endX) * unit, num(c.attrs.endY) * unit]; if (w > 1e-6) { const ang = Math.atan2(b[1] - a[1], b[0] - a[0]), r = w / 2, pts = []; for (let i = 0; i <= 8; i++) { const t = ang - Math.PI / 2 + Math.PI * i / 8; pts.push([b[0] + r * Math.cos(t), b[1] + r * Math.sin(t)]); } for (let i = 0; i <= 8; i++) { const t = ang + Math.PI / 2 + Math.PI * i / 8; pts.push([a[0] + r * Math.cos(t), a[1] + r * Math.sin(t)]); } cv.poly(lname, pts, { closed: true, stroke: color }); } else cv.poly(lname, [a, b], { stroke: color }); stats.lines++; break; }
            case 'Arc': { const sx = num(c.attrs.startX) * unit, sy = num(c.attrs.startY) * unit, ex = num(c.attrs.endX) * unit, ey = num(c.attrs.endY) * unit, cx = num(c.attrs.centerX) * unit, cy = num(c.attrs.centerY) * unit, cw = c.attrs.clockwise === 'true'; const r = Math.hypot(sx - cx, sy - cy), a0 = Math.atan2(sy - cy, sx - cx) * 180 / Math.PI, a1 = Math.atan2(ey - cy, ex - cx) * 180 / Math.PI; cv.arc(lname, cx, cy, r, a0, a1, { ccw: !cw, stroke: color }); stats.arcs++; break; }
            case 'Polyline': { const pts = polyPts(c, unit); if (pts.length > 1) cv.poly(lname, pts, { stroke: color }); stats.lines++; break; }
            case 'Contour': { const polys = contourPolys(c, unit); if (polys.length) { cv.polys(lname, polys.filter((p) => p.length > 2), { closed: true, fill: color, stroke: color }); stats.contours++; } break; }
            case 'Features': {
              if (kid(c, 'Location') && (kid(c, 'UserPrimitiveRef') || kid(c, 'StandardPrimitiveRef'))) {   // a placed primitive: Xform + Location + reference
                const loc = kid(c, 'Location'), t = xf(c), ox = num(loc.attrs.x) * unit, oy = num(loc.attrs.y) * unit;
                for (const p of refPolys(c)) cv.poly(lname, p.map((q) => tf(q, t, ox, oy)), { closed: true, stroke: color });
                stats.pads++;
              } else walk(c);
              break;
            }
            case 'Set': case 'Layer': walk(c); break;
            default: break;
          }
        }
      };
      walk(lf);
    }
  }
  notes.push(stats.layers + ' layers: ' + stats.pads + ' pads, ' + stats.lines + ' lines, ' + stats.arcs + ' arcs, ' + stats.contours + ' contours/profile, ' + stats.holes + ' holes.');
  notes.push('Components, bill of materials, stackup, net names, text and thermal/special primitives are not carried over.');
  return { svg: cv.toSvg(), notes, stats, empty: cv.empty };
}
