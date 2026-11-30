/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: cc-sc is a standalone library; its errors are codes (the app words them). */
/**
 * step.js — cc-sc: the exact bodies of a .sc design written as STEP (AP242, millimeters): the stored record maps onto
 * STEP's own B-rep entities one for one, with its numbers as they are (64-bit, written in full). Planes, cylinders, cones,
 * spheres and tori without a spline form are written as such; a face or edge the file holds in a spline form is written
 * as that spline (the form its trimming is defined on). An edge on part of a spline is cut there by knot insertion (the
 * same curve). Nothing is fitted: a body with a curve or surface STEP cannot hold exactly (a procedural intersection
 * curve, a revolution without a spline form, a mesh body) is left out and named.
 *
 *   writeStep(design, { name, skipHidden = false, time }) → { text, bodies, skipped: [{ name, why: { key, vars } }] }
 */
import { decodeBody } from './body.js';
import { ScError, fail, sub, cross, unit, dot, len } from './eval.js';
import { real, str } from '../nurbs/step.js';
import { segment } from '../nurbs/curve.js';

const refs = (a) => '(' + a.map((i) => '#' + i).join(',') + ')';

function knotLists(U) {
  const knots = [], mults = [];
  for (const k of U) { if (knots.length && k === knots[knots.length - 1]) mults[mults.length - 1]++; else { knots.push(k); mults.push(1); } }
  return { knots: '(' + knots.map(real).join(',') + ')', mults: '(' + mults.join(',') + ')' };
}

/** Points and directions through a body's placement (rigid ones only; checked by the caller). */
function placer(m) {
  if (!m) return { p: (x) => x, v: (x) => x };
  const v = (x) => [m[0] * x[0] + m[4] * x[1] + m[8] * x[2], m[1] * x[0] + m[5] * x[1] + m[9] * x[2], m[2] * x[0] + m[6] * x[1] + m[10] * x[2]];
  return { v, p: (x) => { const q = v(x); return [q[0] + m[12], q[1] + m[13], q[2] + m[14]]; } };
}
function rigid(m) {
  if (!m) return true;
  const c = [[m[0], m[1], m[2]], [m[4], m[5], m[6]], [m[8], m[9], m[10]]];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) if (Math.abs(dot(c[i], c[j]) - (i === j ? 1 : 0)) > 1e-9) return false;
  return dot(c[0], cross(c[1], c[2])) > 0;
}

export function writeStep(design, { name = design.name || 'design', skipHidden = false, time = null } = {}) {
  const lines = [];
  let next = 1;
  const add = (body) => { const id = next++; lines.push('#' + id + '=' + body + ';'); return id; };
  const ctxApp = add("APPLICATION_CONTEXT('managed model based 3d engineering')");
  add("APPLICATION_PROTOCOL_DEFINITION('international standard','ap242_managed_model_based_3d_engineering',2014,#" + ctxApp + ')');
  const pctx = add("PRODUCT_CONTEXT('',#" + ctxApp + ",'mechanical')");
  const prod = add('PRODUCT(' + str(name) + ',' + str(name) + ",'',(#" + pctx + '))');
  const pdf = add("PRODUCT_DEFINITION_FORMATION('','',#" + prod + ')');
  const pdc = add("PRODUCT_DEFINITION_CONTEXT('part definition',#" + ctxApp + ",'design')");
  const pd = add("PRODUCT_DEFINITION('design','',#" + pdf + ',#' + pdc + ')');
  const pds = add("PRODUCT_DEFINITION_SHAPE('','',#" + pd + ')');
  const uLen = add('(LENGTH_UNIT()NAMED_UNIT(*)SI_UNIT(.MILLI.,.METRE.))');
  const uAng = add('(NAMED_UNIT(*)PLANE_ANGLE_UNIT()SI_UNIT($,.RADIAN.))');
  const uSol = add('(NAMED_UNIT(*)SI_UNIT($,.STERADIAN.)SOLID_ANGLE_UNIT())');
  const unc = add('UNCERTAINTY_MEASURE_WITH_UNIT(LENGTH_MEASURE(1.E-05),#' + uLen + ",'distance_accuracy_value','')");
  const ctx = add('(GEOMETRIC_REPRESENTATION_CONTEXT(3)GLOBAL_UNCERTAINTY_ASSIGNED_CONTEXT((#' + unc + '))GLOBAL_UNIT_ASSIGNED_CONTEXT((#' + uLen + ',#' + uAng + ',#' + uSol + "))REPRESENTATION_CONTEXT('',''))");
  const origin = add("CARTESIAN_POINT('',(0.,0.,0.))");
  const world = add("AXIS2_PLACEMENT_3D('',#" + origin + ',$,$)');

  const solids = [], styled = [], skipped = [], styles = new Map();
  const style = (color, itemId) => {
    const key = color.join(',');
    let s = styles.get(key);
    if (!s) {
      const c = add("COLOUR_RGB(''," + color.map((x) => real(x / 255)).join(',') + ')');
      const fc = add("FILL_AREA_STYLE_COLOUR('',#" + c + ')');
      const fs = add("FILL_AREA_STYLE('',(#" + fc + '))');
      const sfa = add('SURFACE_STYLE_FILL_AREA(#' + fs + ')');
      const side = add("SURFACE_SIDE_STYLE('',(#" + sfa + '))');
      const use = add('SURFACE_STYLE_USAGE(.BOTH.,#' + side + ')');
      s = add('PRESENTATION_STYLE_ASSIGNMENT((#' + use + '))');
      styles.set(key, s);
    }
    styled.push(add("STYLED_ITEM('color',(#" + s + '),#' + itemId + ')'));
  };

  let bodies = 0;
  for (const b of design.bodies) {
    if (skipHidden && b.hidden) continue;
    const from = lines.length, was = next, styledWas = styled.length, stylesWas = new Map(styles);
    try {
      const body = decodeBody(b.bytes);
      if (body.form !== 'brep') fail('ccsc.step.mesh');
      if (!rigid(b.matrix)) fail('ccsc.step.placement');
      const made = writeBody(body.solid, placer(b.matrix), b, add);
      const color = b.color || (body.color ? body.color.map((x) => Math.round(x * 255)) : null);
      for (const id of made.solids) { solids.push(id); if (color) style(color, id); }
      for (const fc of [...(body.paint?.faces || []).map((f) => ({ face: f.face, color: f.color.map((x) => Math.round(x * 255)) })), ...(b.faceColors || [])]) {
        if (made.faces[fc.face]) style(fc.color, made.faces[fc.face]);
      }
      bodies++;
    } catch (e) {
      lines.length = from; next = was; styled.length = styledWas;
      styles.clear(); for (const [k, v] of stylesWas) styles.set(k, v);
      skipped.push({ name: b.name, why: { key: e instanceof ScError ? e.code : 'ccsc.step.failed', vars: e instanceof ScError ? e.vars : {} } });
    }
  }
  const rep = add('ADVANCED_BREP_SHAPE_REPRESENTATION(' + str(name) + ',' + refs([world, ...solids]) + ',#' + ctx + ')');
  add('SHAPE_DEFINITION_REPRESENTATION(#' + pds + ',#' + rep + ')');
  if (styled.length) add("MECHANICAL_DESIGN_GEOMETRIC_PRESENTATION_REPRESENTATION(''," + refs(styled) + ',#' + ctx + ')');

  const stamp = (time || new Date().toISOString()).slice(0, 19);
  const text = [
    'ISO-10303-21;', 'HEADER;',
    "FILE_DESCRIPTION(('Exact solids of a design file'),'2;1');",
    'FILE_NAME(' + str(name) + ',' + str(stamp) + ",(''),(''),'CadCraft cc-sc','CadCraft','');",
    "FILE_SCHEMA(('AP242_MANAGED_MODEL_BASED_3D_ENGINEERING_MIM_LF { 1 0 10303 442 1 1 4 }'));",
    'ENDSEC;', 'DATA;', ...lines, 'ENDSEC;', 'END-ISO-10303-21;', '',
  ].join('\n');
  return { text, bodies, skipped };
}

function writeBody(solid, at, info, add) {
  const point = (p) => { const q = at.p(p); return add("CARTESIAN_POINT('',(" + q.map(real).join(',') + '))'); };
  const direction = (d) => add("DIRECTION('',(" + unit(at.v(d)).map(real).join(',') + '))');
  const axis = (o, z, x) => add("AXIS2_PLACEMENT_3D('',#" + point(o) + ',#' + direction(z) + ',#' + direction(x) + ')');
  const verts = solid.vertices.map((v) => add("VERTEX_POINT('',#" + point(v.point) + ')'));

  const bspline = (deg, knots, ids, weights) => {
    const k = knotLists(knots);
    if (!weights) return add("B_SPLINE_CURVE_WITH_KNOTS(''," + deg + ',' + refs(ids) + ',.UNSPECIFIED.,.F.,.F.,' + k.mults + ',' + k.knots + ',.UNSPECIFIED.)');
    return add('(BOUNDED_CURVE()B_SPLINE_CURVE(' + deg + ',' + refs(ids) + ',.UNSPECIFIED.,.F.,.F.)B_SPLINE_CURVE_WITH_KNOTS(' + k.mults + ',' + k.knots
      + ",.UNSPECIFIED.)CURVE()GEOMETRIC_REPRESENTATION_ITEM()RATIONAL_B_SPLINE_CURVE((" + weights.map(real).join(',') + "))REPRESENTATION_ITEM(''))");
  };
  const curve = (c, interval) => {
    switch (c.kind) {
      case 'line': {
        const d = sub(c.end, c.start);
        const vec = add("VECTOR('',#" + direction(d) + ',' + real(len(d)) + ')');
        return add("LINE('',#" + point(c.start) + ',#' + vec + ')');
      }
      case 'circle': return add("CIRCLE('',#" + axis(c.frame.origin, cross(c.frame.x_axis, c.frame.y_axis), c.frame.x_axis) + ',' + real(c.radius) + ')');
      case 'ellipse': return add("ELLIPSE('',#" + axis(c.frame.origin, cross(c.frame.x_axis, c.frame.y_axis), c.frame.x_axis) + ',' + real(c.radii[0]) + ',' + real(c.radii[1]) + ')');
      case 'polyline': {
        const n = c.points.length;
        return bspline(1, [0, ...Array.from({ length: n }, (_, i) => i), n - 1], c.points.map(point), null);
      }
      case 'spline': case 'rational_spline': {
        const rat = c.kind === 'rational_spline', rows = rat ? c.homogeneous : c.points;
        let s = { deg: c.knots.length - rows.length - 1, knots: c.knots, cvs: rat ? rows.map((h) => [h[0] / h[3], h[1] / h[3], h[2] / h[3]]) : rows, w: rat ? rows.map((h) => h[3]) : null };
        const U = s.knots, p = s.deg, clamped = U[0] === U[p] && U[U.length - 1] === U[U.length - 1 - p];
        // only the part the edge covers, so a reader cannot take the wrong way round a closed curve
        const a = U[p], b = U[rows.length], slack = 1e-9 * (b - a);
        if (clamped && (interval[0] > a + slack || interval[1] < b - slack)) s = segment(s, Math.max(a, interval[0]), Math.min(b, interval[1]));
        return bspline(s.deg, s.knots, s.cvs.map(point), s.w);
      }
      default: return fail('ccsc.step.curve', { kind: c.kind });
    }
  };

  const surface = (f) => {
    const s = f.nurbs || f.surface;
    switch (s.kind) {
      case 'plane': case 'plane_through': {
        const a = s.kind === 'plane' ? s.u_axis : sub(s.u_point, s.origin), b = s.kind === 'plane' ? s.v_axis : sub(s.v_point, s.origin);
        return add("PLANE('',#" + axis(s.origin, cross(a, b), a) + ')');
      }
      case 'cylinder': return add("CYLINDRICAL_SURFACE('',#" + axis(s.frame.origin, cross(s.frame.x_axis, s.frame.y_axis), s.frame.x_axis) + ',' + real(s.radius) + ')');
      case 'sphere': return add("SPHERICAL_SURFACE('',#" + axis(s.frame.origin, cross(s.frame.x_axis, s.frame.y_axis), s.frame.x_axis) + ',' + real(s.radius) + ')');
      case 'torus': return add("TOROIDAL_SURFACE('',#" + axis(s.frame.origin, cross(s.frame.x_axis, s.frame.y_axis), s.frame.x_axis) + ',' + real(s.major_radius) + ',' + real(s.minor_radius) + ')');
      case 'cone': {
        if (!(s.radius_at_origin >= 0)) fail('ccsc.step.surface', { kind: 'cone' });
        let z = cross(s.frame.x_axis, s.frame.y_axis), h = s.half_angle;
        if (h < 0) { z = z.map((x) => -x); h = -h; }   // STEP's cone widens along its axis
        return add("CONICAL_SURFACE('',#" + axis(s.frame.origin, z, s.frame.x_axis) + ',' + real(s.radius_at_origin) + ',' + real(h) + ')');
      }
      case 'spline': case 'rational_spline': {
        const rat = s.kind === 'rational_spline', g = rat ? s.homogeneous : s.points;
        const ids = '(' + g.map((row) => refs(row.map((h) => point(rat ? [h[0] / h[3], h[1] / h[3], h[2] / h[3]] : h)))).join(',') + ')';
        const du = s.u_knots.length - g.length - 1, dv = s.v_knots.length - g[0].length - 1;
        const ku = knotLists(s.u_knots), kv = knotLists(s.v_knots);
        const tail = ku.mults + ',' + kv.mults + ',' + ku.knots + ',' + kv.knots + ',.UNSPECIFIED.';
        if (!rat) return add("B_SPLINE_SURFACE_WITH_KNOTS(''," + du + ',' + dv + ',' + ids + ',.UNSPECIFIED.,.F.,.F.,.F.,' + tail + ')');
        return add('(BOUNDED_SURFACE()B_SPLINE_SURFACE(' + du + ',' + dv + ',' + ids + ',.UNSPECIFIED.,.F.,.F.,.F.)B_SPLINE_SURFACE_WITH_KNOTS(' + tail
          + ')GEOMETRIC_REPRESENTATION_ITEM()RATIONAL_B_SPLINE_SURFACE((' + g.map((row) => '(' + row.map((h) => real(h[3])).join(',') + ')').join(',') + "))REPRESENTATION_ITEM('')SURFACE())");
      }
      default: return fail('ccsc.step.surface', { kind: s.kind });
    }
  };

  const edges = solid.edges.map((e) => null);
  const edge = (i) => {
    if (!edges[i]) { const e = solid.edges[i]; edges[i] = add("EDGE_CURVE('',#" + verts[e.vertices[0]] + ',#' + verts[e.vertices[1]] + ',#' + curve(e.nurbs || e.curve, e.interval) + ',.T.)'); }
    return edges[i];
  };
  const surfaces = solid.faces.map(surface);
  const bounds = solid.faces.map((f) => f.loops.map((l) => {
    if (l.kind === 'vertex') return add("VERTEX_LOOP('',#" + verts[l.vertex] + ')');
    const uses = l.edges.map((u) => add("ORIENTED_EDGE('',*,*,#" + edge(u.edge) + ',' + (u.forward ? '.T.' : '.F.') + ')'));
    return add("EDGE_LOOP(''," + refs(uses) + ')');
  }));
  const faces = new Array(solid.faces.length);
  const makeFace = (i, forward) => {
    // the loops are stored about the surface's own normal; a face used against it says so, and its bounds with it
    const sense = forward ? '.T.' : '.F.';
    const bs = bounds[i].map((loop, k) => add((k === 0 ? 'FACE_OUTER_BOUND' : 'FACE_BOUND') + "('',#" + loop + ',' + sense + ')'));
    const label = info.faceNames?.[i] || '';
    faces[i] = add('ADVANCED_FACE(' + str(label) + ',' + refs(bs) + ',#' + surfaces[i] + ',' + sense + ')');
    return faces[i];
  };
  const shellOf = (si, flip) => {
    const sh = solid.shells[si];
    if (sh.kind !== 'faces') fail('ccsc.step.shell');
    return add("CLOSED_SHELL(''," + refs(sh.faces.map((o) => makeFace(o.face, flip ? !o.forward : o.forward))) + ')');
  };
  const solids = [];
  for (let r = 1; r < solid.regions.length; r++) {
    const region = solid.regions[r];
    if (region.void) continue;
    const outer = shellOf(region.shells[0], false);
    const voids = region.shells.slice(1).map((si) => add("ORIENTED_CLOSED_SHELL('',*,#" + shellOf(si, true) + ',.F.)'));
    solids.push(voids.length ? add('BREP_WITH_VOIDS(' + str(info.name) + ',#' + outer + ',' + refs(voids) + ')') : add('MANIFOLD_SOLID_BREP(' + str(info.name) + ',#' + outer + ')'));
  }
  if (!solids.length) fail('ccsc.step.shell');
  return { solids, faces };
}
