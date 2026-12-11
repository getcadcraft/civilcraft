/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — file-format reader. */
/**
 * gencad.js — GenCAD 1.4 board files (.cad, the text interchange format of PCB layout tools) drawn as the board outline, placed component outlines and pads, routed
 * tracks (with their widths) and vias. Written from the section structure seen in sample files and the public GenCAD description: $HEADER (UNITS), $BOARD (LINE,
 * ARC, CIRCLE, RECTANGLE), $PADS (PAD name shape drill with ROUND / RECTANGULAR / POLYGON primitives), $PADSTACKS (a pad per layer), $SHAPES (SHAPE, LINE, ARC, CIRCLE, RECTANGLE, PIN name padstack x y layer
 * rotation mirror), $COMPONENTS (PLACE, LAYER, ROTATION, SHAPE), $TRACKS (widths), $ROUTES (ROUTE net, TRACK, LAYER, LINE, ARC, VIA).
 * Not drawn: text, nets as names, mechanical / fiducial items beyond the shapes above, artwork, test points and any unit other than INCH, THOU, MM, MILS, USER.
 *   readGencad(bytes) → { svg, notes, stats, empty }
 */
import { Canvas } from './svg.js';

const circ = (cx, cy, r, n = 20) => { const p = []; for (let k = 0; k < n; k++) { const t = 2 * Math.PI * k / n; p.push([cx + r * Math.cos(t), cy + r * Math.sin(t)]); } return p; };
const stad = (a, b, w) => { const r = w / 2, ang = Math.atan2(b[1] - a[1], b[0] - a[0]), pts = []; for (let i = 0; i <= 6; i++) { const t = ang - Math.PI / 2 + Math.PI * i / 6; pts.push([b[0] + r * Math.cos(t), b[1] + r * Math.sin(t)]); } for (let i = 0; i <= 6; i++) { const t = ang + Math.PI / 2 + Math.PI * i / 6; pts.push([a[0] + r * Math.cos(t), a[1] + r * Math.sin(t)]); } return pts; };
const tok = (l) => { const out = []; const re = /"([^"]*)"|(\S+)/g; let m; while ((m = re.exec(l))) out.push(m[1] !== undefined ? m[1] : m[2]); return out; };

export function readGencad(bytes) {
  const text = new TextDecoder('latin1').decode(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes));
  if (!/^\s*\$HEADER[\s\S]{0,200}GENCAD/i.test(text.slice(0, 400))) throw new Error('Not a GenCAD file (no $HEADER / GENCAD line)');
  const lines = text.split(/\r?\n/);
  let unit = 25.4; const um = { INCH: 25.4, THOU: 0.0254, MILS: 0.0254, MM: 1 };
  const cv = new Canvas({ mm: 1 }), stats = { board: 0, parts: 0, pads: 0, tracks: 0, vias: 0, arcs: 0 }, notes = [];
  const pads = new Map(), stacks = new Map(), shapes = new Map(), trackW = new Map(), comps = [];
  let sec = '', cur = null, route = null, routeLayer = 'Top', routeW = 0;
  const arcPts = (x1, y1, x2, y2, xc, yc) => { const r = Math.hypot(x1 - xc, y1 - yc); let a0 = Math.atan2(y1 - yc, x1 - xc), a1 = Math.atan2(y2 - yc, x2 - xc); while (a1 <= a0) a1 += 2 * Math.PI; const n = Math.max(3, Math.ceil((a1 - a0) / (Math.PI / 24))), out = [[x1, y1]]; for (let k = 1; k <= n; k++) { const t = a0 + (a1 - a0) * k / n; out.push([xc + r * Math.cos(t), yc + r * Math.sin(t)]); } return out; };
  const prim = (t, list) => {   // a LINE / ARC / CIRCLE / RECTANGLE record → { kind, pts } in file units
    const n = t.slice(1).map(Number); if (n.some((v) => !Number.isFinite(v))) return;
    if (t[0] === 'LINE' && n.length >= 4) list.push({ pts: [[n[0], n[1]], [n[2], n[3]]], closed: false });
    else if (t[0] === 'ARC' && n.length >= 6) list.push({ pts: arcPts(...n), closed: false });
    else if (t[0] === 'CIRCLE' && n.length >= 3) list.push({ pts: circ(n[0], n[1], n[2]), closed: true });
    else if (t[0] === 'RECTANGLE' && n.length >= 4) list.push({ pts: [[n[0], n[1]], [n[0] + n[2], n[1]], [n[0] + n[2], n[1] + n[3]], [n[0], n[1] + n[3]]], closed: true });
  };
  for (const raw of lines) {
    const l = raw.trim(); if (!l) continue;
    let m;
    if ((m = /^\$(\w+)/.exec(l))) { sec = /^END/.test(m[1]) ? '' : m[1].toUpperCase(); cur = null; continue; }
    const t = tok(l);
    if (sec === 'HEADER') { if (t[0] === 'UNITS') unit = um[(t[1] || 'INCH').toUpperCase()] ?? unit; continue; }
    if (sec === 'BOARD') { const list = []; prim(t, list); for (const p of list) { cv.poly('Board outline', p.pts.map(([x, y]) => [x * unit, y * unit]), { closed: p.closed, stroke: '#000000' }); stats.board++; } continue; }
    if (sec === 'PADS') { if (t[0] === 'PAD') { cur = { name: t[1], prims: [] }; pads.set(t[1], cur); } else if (cur) prim(t, cur.prims); continue; }
    if (sec === 'PADSTACKS') { if (t[0] === 'PADSTACK') { cur = []; stacks.set(t[1], cur); } else if (cur && t[0] === 'PAD') cur.push({ pad: t[1], layer: t[2] || 'ALL' }); continue; }
    if (sec === 'SHAPES') { if (t[0] === 'SHAPE') { cur = { name: t[1], prims: [], pins: [] }; shapes.set(t[1], cur); } else if (cur && t[0] === 'PIN') cur.pins.push({ pad: t[2], x: +t[3], y: +t[4], layer: t[5], rot: +t[6] || 0, mirror: +t[7] || 0 }); else if (cur) prim(t, cur.prims); continue; }
    if (sec === 'COMPONENTS') { if (t[0] === 'COMPONENT') { cur = { name: t[1], x: 0, y: 0, layer: 'TOP', rot: 0, shape: '', mirror: 0 }; comps.push(cur); } else if (cur) { if (t[0] === 'PLACE') { cur.x = +t[1]; cur.y = +t[2]; } else if (t[0] === 'LAYER') cur.layer = t[1]; else if (t[0] === 'ROTATION') cur.rot = +t[1] || 0; else if (t[0] === 'SHAPE') { cur.shape = t[1]; cur.mirror = +t[2] || 0; } } continue; }
    if (sec === 'TRACKS') { if (t[0] === 'TRACK') trackW.set(t[1], +t[2]); continue; }
    if (sec === 'ROUTES') {
      if (t[0] === 'ROUTE') { route = t[1]; continue; }
      if (t[0] === 'TRACK') { routeW = trackW.get(t[1]) || 0; continue; }
      if (t[0] === 'LAYER') { routeLayer = /BOTTOM/i.test(t[1]) ? 'Bottom' : /TOP/i.test(t[1]) ? 'Top' : t[1]; continue; }
      const col = routeLayer === 'Top' ? '#cc0000' : '#0000cc';
      if (t[0] === 'LINE' && t.length >= 5) { const a = [+t[1] * unit, +t[2] * unit], b = [+t[3] * unit, +t[4] * unit]; cv.poly(routeLayer, routeW > 0 ? stad(a, b, routeW * unit) : [a, b], { closed: routeW > 0, stroke: col }); stats.tracks++; }
      else if (t[0] === 'ARC' && t.length >= 7) { const p = arcPts(...t.slice(1, 7).map(Number)).map(([x, y]) => [x * unit, y * unit]); cv.poly(routeLayer, p, { stroke: col }); stats.arcs++; }
      else if (t[0] === 'VIA' && t.length >= 4) { const d = +t[5] || 0.02; cv.circle('Vias', +t[2] * unit, +t[3] * unit, d * unit / 2 + 0.0001, { stroke: '#00a0a0' }); stats.vias++; }
      continue;
    }
  }
  // placed components: outline primitives and pads
  for (const c of comps) {
    const sh = shapes.get(c.shape); if (!sh) continue;
    const bottom = /BOTTOM/i.test(c.layer), a = c.rot * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a), mir = bottom !== !!c.mirror;
    const T = ([x, y]) => { if (bottom) x = -x; return [(c.x + x * ca - y * sa) * unit, (c.y + x * sa + y * ca) * unit]; };
    stats.parts++;
    for (const p of sh.prims) cv.poly(bottom ? 'Silkscreen bottom' : 'Silkscreen top', p.pts.map(T), { closed: p.closed, stroke: bottom ? '#806000' : '#b8a000' });
    for (const pin of sh.pins) {
      const st = stacks.get(pin.pad), ent = st && (st.find((q) => /^(ALL|TOP)$/i.test(q.layer) && pads.has(q.pad)) || st.find((q) => pads.has(q.pad))), pd = ent ? pads.get(ent.pad) : pads.get(pin.pad); if (!pd) continue;
      const pa = pin.rot * Math.PI / 180, cpa = Math.cos(pa), spa = Math.sin(pa);
      const PT = ([x, y]) => T([pin.x + x * cpa - y * spa, pin.y + x * spa + y * cpa]);
      for (const p of pd.prims) cv.poly('Pads', p.pts.map(PT), { closed: p.closed, stroke: '#808080' });
      stats.pads++;
    }
  }
  notes.push(stats.parts + ' parts placed, ' + stats.pads + ' pads, ' + stats.tracks + ' tracks, ' + stats.arcs + ' arc tracks, ' + stats.vias + ' vias, ' + stats.board + ' outline pieces.');
  notes.push('Text, net names, artwork and test points are not carried over; pad shapes are the file\'s own primitives; the pad hole is not drawn.');
  return { svg: cv.toSvg(), notes, stats, empty: cv.empty };
}
