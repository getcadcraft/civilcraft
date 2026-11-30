/* SPDX-License-Identifier: Apache-2.0 */
/**
 * stepout.js (0.12 EC.4) — a board as a STEP file (ISO 10303-21 text, schema AUTOMOTIVE_DESIGN = AP214): the slab and every component box as
 * exact boundary solids (MANIFOLD_SOLID_BREP of ADVANCED_FACE). Own writer; nothing is tessellated. DOM-free. Millimetres.
 *
 * Geometry: flat faces are PLANE, the walls of round drilled holes are CYLINDRICAL_SURFACE (one face per hole with a seam edge), outline and
 * cut-out edges are LINE, hole rims are full CIRCLE edges. Board top face at z = 0, bottom at z = -thickness (enclosure.js conventions).
 * Entity use follows ISO 10303-42 (topology: every edge is used once in each direction; an outer bound runs counter-clockwise seen from outside,
 * an inner bound clockwise) and the usual AP214 product frame (PRODUCT … SHAPE_DEFINITION_REPRESENTATION, ADVANCED_BREP_SHAPE_REPRESENTATION).
 * The entity names were written from working knowledge of those parts and checked by reading the file back with our own reader (lib/step) and
 * comparing the volume with the closed form; the file was NOT opened in another program, and the standard's text was not re-read this round.
 *
 * What it is not: one product holding several solids (no assembly tree, no product per component), no colours, no copper, no 3-D part models:
 * a component is its courtyard box at its height (a stand-in height where the part has none; see enclosure.js).
 */
import { polyArea } from './geom.js';
import { boardLoops, partHeight } from './enclosure.js';

const num = (v) => { const r = Math.abs(v) < 5e-13 ? 0 : v; let s = String(+r.toPrecision(15)); if (/e/i.test(s)) s = r.toFixed(12).replace(/0+$/, ''); if (!/\./.test(s)) s += '.'; return s; };
const str = (s) => "'" + String(s ?? '').replace(/[^\x20-\x7e]/g, '_').replace(/'/g, "''") + "'";

class Step {
  constructor() { this.lines = []; this.dirs = new Map(); }
  add(text) { this.lines.push(text); return '#' + this.lines.length; }
  pt(x, y, z) { return this.add('CARTESIAN_POINT(\'\',(' + num(x) + ',' + num(y) + ',' + num(z) + '))'); }
  dir(x, y, z) { const k = num(x) + ',' + num(y) + ',' + num(z); let d = this.dirs.get(k); if (!d) { d = this.add('DIRECTION(\'\',(' + k + '))'); this.dirs.set(k, d); } return d; }
  axis(o, z, x) { return this.add('AXIS2_PLACEMENT_3D(\'\',' + this.pt(...o) + ',' + this.dir(...z) + ',' + this.dir(...x) + ')'); }
  vertex(p) { return this.add('VERTEX_POINT(\'\',' + this.pt(...p) + ')'); }
  lineEdge(va, vb, a, b) { const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d); return this.add('EDGE_CURVE(\'\',' + va + ',' + vb + ',' + this.add('LINE(\'\',' + this.pt(...a) + ',' + this.add('VECTOR(\'\',' + this.dir(d[0] / l, d[1] / l, d[2] / l) + ',1.)') + ')') + ',.T.)'); }
  circleEdge(v, c, r) { return this.add('EDGE_CURVE(\'\',' + v + ',' + v + ',' + this.add('CIRCLE(\'\',' + this.axis(c, [0, 0, 1], [1, 0, 0]) + ',' + num(r) + ')') + ',.T.)'); }
  loop(edges) { return this.add('EDGE_LOOP(\'\',(' + edges.map(([e, fwd]) => this.add('ORIENTED_EDGE(\'\',*,*,' + e + ',' + (fwd ? '.T.' : '.F.') + ')')).join(',') + '))'); }
  face(surface, sameSense, outer, inner = []) { return this.add('ADVANCED_FACE(\'\',(' + [this.add('FACE_OUTER_BOUND(\'\',' + outer + ',.T.)'), ...inner.map((l) => this.add('FACE_BOUND(\'\',' + l + ',.T.)'))].join(',') + '),' + surface + ',' + (sameSense ? '.T.' : '.F.') + ')'); }
}

/** One prism (loops[0] counter-clockwise outline, further loops clockwise cut-outs, rounds = round through holes) between z0 < z1 → the solid's id. */
function prism(S, name, loops, rounds, z0, z1) {
  const faces = [], topB = [], botB = [];
  loops.forEach((L) => {
    const n = L.length, vb = L.map((p) => S.vertex([p[0], p[1], z0])), vt = L.map((p) => S.vertex([p[0], p[1], z1]));
    const eb = [], et = [], ev = [];
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; eb.push(S.lineEdge(vb[i], vb[j], [L[i][0], L[i][1], z0], [L[j][0], L[j][1], z0])); et.push(S.lineEdge(vt[i], vt[j], [L[i][0], L[i][1], z1], [L[j][0], L[j][1], z1])); ev.push(S.lineEdge(vb[i], vt[i], [L[i][0], L[i][1], z0], [L[i][0], L[i][1], z1])); }
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, dx = L[j][0] - L[i][0], dy = L[j][1] - L[i][1], l = Math.hypot(dx, dy);
      const pl = S.add('PLANE(\'\',' + S.axis([L[i][0], L[i][1], z0], [dy / l, -dx / l, 0], [dx / l, dy / l, 0]) + ')');
      faces.push(S.face(pl, true, S.loop([[eb[i], true], [ev[j], true], [et[i], false], [ev[i], false]])));
    }
    topB.push(S.loop(et.map((e) => [e, true])));
    botB.push(S.loop(eb.map((e) => [e, false]).reverse()));
  });
  for (const h of rounds) {
    const vb = S.vertex([h.x + h.r, h.y, z0]), vt = S.vertex([h.x + h.r, h.y, z1]);
    const cb = S.circleEdge(vb, [h.x, h.y, z0], h.r), ct = S.circleEdge(vt, [h.x, h.y, z1], h.r), seam = S.lineEdge(vb, vt, [h.x + h.r, h.y, z0], [h.x + h.r, h.y, z1]);
    const cyl = S.add('CYLINDRICAL_SURFACE(\'\',' + S.axis([h.x, h.y, z0], [0, 0, 1], [1, 0, 0]) + ',' + num(h.r) + ')');
    faces.push(S.face(cyl, false, S.loop([[cb, false], [seam, true], [ct, true], [seam, false]])));   // the wall faces the axis: against the cylinder's own normal
    topB.push(S.loop([[ct, false]])); botB.push(S.loop([[cb, true]]));
  }
  const o = loops[0][0];
  faces.push(S.face(S.add('PLANE(\'\',' + S.axis([o[0], o[1], z1], [0, 0, 1], [1, 0, 0]) + ')'), true, topB[0], topB.slice(1)));
  faces.push(S.face(S.add('PLANE(\'\',' + S.axis([o[0], o[1], z0], [0, 0, -1], [1, 0, 0]) + ')'), true, botB[0], botB.slice(1)));
  return S.add('MANIFOLD_SOLID_BREP(' + str(name) + ',' + S.add('CLOSED_SHELL(\'\',(' + faces.join(',') + '))') + ')');
}
const ccw = (p) => (polyArea(p) >= 0 ? p.slice() : p.slice().reverse());

/**
 * board → { text, name, solids: [{ name, kind, volume }], notes: [{ code, vars }] }. opts: date (ISO text, default a fixed date so output repeats),
 * parts (true: one box per component), name. Volumes are the closed forms (area × height) so a reader's result can be compared.
 */
export function writeStepBoard(board, opts = {}) {
  const S = new Step(), L = boardLoops(board), t = board.thickness, name = String(opts.name || board.name || 'board'), solids = [], ids = [], notes = [];
  const area = Math.abs(polyArea(L.outer)) - L.cutouts.reduce((s, c) => s + Math.abs(polyArea(c)), 0) - L.rounds.reduce((s, h) => s + Math.PI * h.r * h.r, 0);
  ids.push(prism(S, name, [L.outer, ...L.cutouts], L.rounds, -t, 0)); solids.push({ name, kind: 'board', volume: area * t });
  const stand = [];
  if (opts.parts !== false) for (const p of board.parts) {
    const box = ccw(board.courtyardWorld(p)), a = Math.abs(polyArea(box)); if (a < 1e-9) continue;
    const { h, placeholder } = partHeight(p); if (placeholder) stand.push(p.ref);
    ids.push(p.side === 'bottom' ? prism(S, p.ref, [box], [], -t - h, -t) : prism(S, p.ref, [box], [], 0, h)); solids.push({ name: p.ref, kind: 'part', volume: a * h, placeholder });
  }
  if (stand.length) notes.push({ code: 'placeholder', vars: { n: stand.length, refs: stand.slice(0, 12).join(', ') } });
  const ctx = S.add("APPLICATION_CONTEXT('core data for automotive mechanical design processes')");
  S.add("APPLICATION_PROTOCOL_DEFINITION('international standard','automotive_design',2000," + ctx + ')');
  const prod = S.add('PRODUCT(' + str(name) + ',' + str(name) + ",''," + '(' + S.add("PRODUCT_CONTEXT(''," + ctx + ",'mechanical')") + '))');
  S.add("PRODUCT_RELATED_PRODUCT_CATEGORY('part',$,(" + prod + '))');
  const pd = S.add("PRODUCT_DEFINITION('design',''," + S.add("PRODUCT_DEFINITION_FORMATION('',''," + prod + ')') + ',' + S.add("PRODUCT_DEFINITION_CONTEXT('part definition'," + ctx + ",'design')") + ')');
  const pds = S.add("PRODUCT_DEFINITION_SHAPE('',''," + pd + ')');
  const lu = S.add('(LENGTH_UNIT() NAMED_UNIT(*) SI_UNIT(.MILLI.,.METRE.))'), au = S.add('(NAMED_UNIT(*) PLANE_ANGLE_UNIT() SI_UNIT($,.RADIAN.))'), su = S.add('(NAMED_UNIT(*) SI_UNIT($,.STERADIAN.) SOLID_ANGLE_UNIT())');
  const unc = S.add('UNCERTAINTY_MEASURE_WITH_UNIT(LENGTH_MEASURE(1.E-6),' + lu + ",'distance_accuracy_value','')");
  const gctx = S.add('(GEOMETRIC_REPRESENTATION_CONTEXT(3) GLOBAL_UNCERTAINTY_ASSIGNED_CONTEXT((' + unc + ')) GLOBAL_UNIT_ASSIGNED_CONTEXT((' + lu + ',' + au + ',' + su + ")) REPRESENTATION_CONTEXT('',''))");
  const rep = S.add('ADVANCED_BREP_SHAPE_REPRESENTATION(' + str(name) + ',(' + [S.axis([0, 0, 0], [0, 0, 1], [1, 0, 0]), ...ids].join(',') + '),' + gctx + ')');
  S.add('SHAPE_DEFINITION_REPRESENTATION(' + pds + ',' + rep + ')');
  const file = name.replace(/[^A-Za-z0-9_.-]/g, '_') + '.step';
  const text = ['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION(('Board with component boxes'),'2;1');", 'FILE_NAME(' + str(file) + ',' + str(opts.date || '1970-01-01T00:00:00') + ",(''),(''),'CadCraft lib-pcb','CadCraft','');", "FILE_SCHEMA(('AUTOMOTIVE_DESIGN { 1 0 10303 214 1 1 1 1 }'));", 'ENDSEC;', 'DATA;', ...S.lines.map((l, i) => '#' + (i + 1) + '=' + l + ';'), 'ENDSEC;', 'END-ISO-10303-21;', ''].join('\n');
  return { text, name: file, solids, notes };
}
