/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: cc-sldprt is a standalone library; its errors are codes (the app words them). */
/**
 * xt.js — a reader for Parasolid XT transmit files in the neutral binary form (0.12 ORS4.17). Our own code, written from
 * the published "Parasolid XT Format Reference" (October 2006) and from the bytes of real files. No vendor SDK and no
 * other reader's code.
 *
 * A neutral binary stream is "PS\0\0", the modeller version, the schema name, (for a schema name with a base number) the
 * highest node type, the user field size, then nodes in any order and a terminator. Everything is big endian. A node is
 * its type, (the first time a type appears, when the schema has a base number) how its fields differ from the base
 * schema 13006, (for variable-length types) a length, its index and its fields. Pointers are node indices.
 *
 *   readTransmit(bytes) → { version, schema, nodes: Map(index → node), counts, end }
 *     node = { type, name, i, <field name>: value }; a pointer is the target's index (0 = none); an unset double is null
 * Throws XtError { code, params }. All sizes are bounded by the bytes that are really there.
 */

export class XtError extends Error {
  constructor(code, params = {}) { super(code + ' ' + JSON.stringify(params)); this.code = code; this.params = params; }
}
export const MAX_NODES = 2000000;
const MAX_FIELDS = 200, MAX_NEW_TYPES = 300;

// ---- base schema 13006: the fields of each node type in file order ----------------------------------------------------
// "name:t" a scalar of type t, "name:tN" N values, "name:t*" the variable-length field (always last).
// Types: u byte, c char, l logical, n short, w unicode short, d int, p pointer, f double, i interval, v vector,
// b box, h intersection point (position only).
const G = 'node_id:d attributes_groups:p owner:p next:p previous:p geometric_owner:p sense:c';   // all curves and surfaces
export const BASE = {   // exported for the tests that write their own made-up transmit files
  10: ['ASSEMBLY', 'highest_node_id:d attributes_groups:p attribute_chains:p list:p surface:p curve:p point:p key:p res_size:f res_linear:f ref_instance:p next:p previous:p state:u owner:p type:u sub_instance:p'],
  11: ['INSTANCE', 'node_id:d attributes_groups:p type:u part:p transform:p assembly:p next_in_part:p prev_in_part:p next_of_part:p prev_of_part:p'],
  12: ['BODY', 'highest_node_id:d attributes_groups:p attribute_chains:p surface:p curve:p point:p key:p res_size:f res_linear:f ref_instance:p next:p previous:p state:u owner:p body_type:u nom_geom_state:u shell:p boundary_surface:p boundary_curve:p boundary_point:p region:p edge:p vertex:p'],
  13: ['SHELL', 'node_id:d attributes_groups:p body:p next:p face:p edge:p vertex:p region:p front_face:p'],
  14: ['FACE', 'node_id:d attributes_groups:p tolerance:f next:p previous:p loop:p shell:p surface:p sense:c next_on_surface:p previous_on_surface:p next_front:p previous_front:p front_shell:p'],
  15: ['LOOP', 'node_id:d attributes_groups:p fin:p face:p next:p'],
  16: ['EDGE', 'node_id:d attributes_groups:p tolerance:f fin:p previous:p next:p curve:p next_on_curve:p previous_on_curve:p owner:p'],
  17: ['FIN', 'attributes_groups:p loop:p forward:p backward:p vertex:p other:p edge:p curve:p next_at_vx:p sense:c'],
  18: ['VERTEX', 'node_id:d attributes_groups:p fin:p previous:p next:p point:p tolerance:f owner:p'],
  19: ['REGION', 'node_id:d attributes_groups:p body:p next:p previous:p shell:p type:c'],
  29: ['POINT', 'node_id:d attributes_groups:p owner:p next:p previous:p pvec:v'],
  30: ['LINE', `${G} pvec:v direction:v`],
  31: ['CIRCLE', `${G} centre:v normal:v x_axis:v radius:f`],
  32: ['ELLIPSE', `${G} centre:v normal:v x_axis:v major_radius:f minor_radius:f`],
  38: ['INTERSECTION', `${G} surface:p2 chart:p start:p end:p`],
  40: ['CHART', 'base_parameter:f base_scale:f chart_count:d chordal_error:f angular_error:f parameter_error:f2 hvec:h*'],
  41: ['LIMIT', 'type:c hvec:h*'],
  45: ['BSPLINE_VERTICES', 'vertices:f*'],
  50: ['PLANE', `${G} pvec:v normal:v x_axis:v`],
  51: ['CYLINDER', `${G} pvec:v axis:v radius:f x_axis:v`],
  52: ['CONE', `${G} pvec:v axis:v radius:f sin_half_angle:f cos_half_angle:f x_axis:v`],
  53: ['SPHERE', `${G} centre:v radius:f axis:v x_axis:v`],
  54: ['TORUS', `${G} centre:v axis:v major_radius:f minor_radius:f x_axis:v`],
  56: ['BLENDED_EDGE', `${G} blend_type:c surface:p2 spine:p range:f2 thumb_weight:f2 boundary:p2 start:p end:p`],
  59: ['BLEND_BOUND', `${G} boundary:n blend:p`],
  60: ['OFFSET_SURF', `${G} check:c true_offset:l surface:p offset:f scale:f`],
  67: ['SWEPT_SURF', `${G} section:p sweep:v scale:f`],
  68: ['SPUN_SURF', `${G} profile:p base:v axis:v start:v end:v start_param:f end_param:f x_axis:v scale:f`],
  70: ['LIST', 'node_id:d owner:p next:p previous:p list_type:d list_length:d block_length:d size_of_entry:d list_block:p finger_block:p finger_index:d notransmit:l'],
  74: ['POINTER_LIS_BLOCK', 'n_entries:d next_block:p entries:p*'],
  79: ['ATT_DEF_ID', 'string:c*'],
  80: ['ATTRIB_DEF', 'next:p identifier:p type_id:d actions:u8 field_names:p legal_owners:l14 fields:u*'],
  81: ['ATTRIBUTE', 'node_id:d definition:p owner:p next:p previous:p next_of_type:p previous_of_type:p fields:p*'],
  82: ['INT_VALUES', 'values:d*'],
  83: ['REAL_VALUES', 'values:f*'],
  84: ['CHAR_VALUES', 'values:c*'],
  85: ['POINT_VALUES', 'values:v*'],
  86: ['VECTOR_VALUES', 'values:v*'],
  87: ['AXIS_VALUES', 'values:v*'],
  88: ['TAG_VALUES', 'values:d*'],
  89: ['DIRECTION_VALUES', 'values:v*'],
  90: ['GROUP', 'node_id:d attributes_groups:p owner:p next:p previous:p type:u first_member:p'],
  91: ['MEMBER_OF_GROUP', 'dummy_node_id:d owning_group:p owner:p next:p previous:p next_member:p previous_member:p'],
  98: ['UNICODE_VALUES', 'values:w*'],
  99: ['FIELD_NAMES', 'names:p*'],
  100: ['TRANSFORM', 'node_id:d owner:p next:p previous:p rotation_matrix:f9 translation_vector:v scale:f flag:d perspective_vector:v'],
  101: ['WORLD', 'assembly:p attribute:p body:p transform:p surface:p curve:p point:p alive:l attrib_def:p highest_id:d current_id:d'],
  102: ['KEY', 'string:c*'],
  124: ['B_SURFACE', `${G} nurbs:p data:p`],
  125: ['SURFACE_DATA', 'original_uint:i original_vint:i extended_uint:i extended_vint:i self_int:u original_u_start:c original_u_end:c original_v_start:c original_v_end:c extended_u_start:c extended_u_end:c extended_v_start:c extended_v_end:c analytic_form_type:c swept_form_type:c spun_form_type:c blend_form_type:c analytic_form:p swept_form:p spun_form:p blend_form:p'],
  126: ['NURBS_SURF', 'u_periodic:l v_periodic:l u_degree:n v_degree:n n_u_vertices:d n_v_vertices:d u_knot_type:u v_knot_type:u n_u_knots:d n_v_knots:d rational:l u_closed:l v_closed:l surface_form:u vertex_dim:n bspline_vertices:p u_knot_mult:p v_knot_mult:p u_knots:p v_knots:p'],
  127: ['KNOT_MULT', 'mult:n*'],
  128: ['KNOT_SET', 'knots:f*'],
  133: ['TRIMMED_CURVE', `${G} basis_curve:p point_1:v point_2:v parm_1:f parm_2:f`],
  134: ['B_CURVE', `${G} nurbs:p data:p`],
  135: ['CURVE_DATA', 'self_int:u analytic_form:p'],
  136: ['NURBS_CURVE', 'degree:n n_vertices:d vertex_dim:n n_knots:d knot_type:u periodic:l closed:l rational:l curve_form:u bspline_vertices:p knot_mult:p knots:p'],
  137: ['SP_CURVE', `${G} surface:p b_curve:p original:p tolerance_to_original:f`],
  141: ['GEOMETRIC_OWNER', 'owner:p next:p previous:p shared_geometry:p'],
  // the two helix records: which number has which of the two printed layouts was settled by the bytes of real files
  163: ['HELIX_SU_FORM', 'axis_pt:v axis_dir:v hand:c turns:i pitch:f gap:f tol:f'],
  184: ['HELIX_CU_FORM', 'axis_pt:v axis_dir:v point:v hand:c turns:i pitch:f tol:f'],
};

const SIZE = { u: 1, c: 1, l: 1, n: 2, w: 2, d: 4, p: 2, f: 8, i: 16, v: 24, b: 48, h: 24 };

const parseField = (s) => {
  const [name, t] = s.split(':');
  return { name, type: t[0], n: t.length === 1 ? 0 : t[1] === '*' ? 1 : Number(t.slice(1)) };
};
const baseFields = (type) => (BASE[type] ? BASE[type][1].split(' ').map(parseField) : null);

class Cursor {
  constructor(b) { this.b = b; this.o = 0; this.v = new DataView(b.buffer, b.byteOffset, b.byteLength); }
  need(n) { if (n < 0 || this.o + n > this.b.length) throw new XtError('ccsw.err.xt_short', { at: this.o }); }
  u8() { this.need(1); return this.b[this.o++]; }
  i16() { this.need(2); const x = this.v.getInt16(this.o); this.o += 2; return x; }
  u16() { this.need(2); const x = this.v.getUint16(this.o); this.o += 2; return x; }
  i32() { this.need(4); const x = this.v.getInt32(this.o); this.o += 4; return x; }
  f64() {
    this.need(8); const x = this.v.getFloat64(this.o); this.o += 8;
    if (x === -3.14158e13) return null;                                   // the format's "no value"
    if (!Number.isFinite(x)) throw new XtError('ccsw.err.xt_number', { at: this.o - 8 });
    return x;
  }
  ptr() {                                                                 // small indices in one short, large ones in two
    let r = this.i16(), q = 0;
    if (r < 0) { q = this.i16(); r = -r; }
    const i = q * 32767 + r - 1;
    if (i < 0) throw new XtError('ccsw.err.xt_pointer', { at: this.o });
    return i;
  }
  str(n) { this.need(n); let s = ''; for (let k = 0; k < n; k++) s += String.fromCharCode(this.b[this.o + k]); this.o += n; return s; }
  short() { return this.str(this.u8()); }
}

function value(c, type) {
  switch (type) {
    case 'u': return c.u8();
    case 'c': return String.fromCharCode(c.u8());
    case 'l': return c.u8() !== 0;
    case 'n': return c.i16();
    case 'w': return c.u16();
    case 'd': return c.i32();
    case 'p': return c.ptr();
    case 'f': return c.f64();
    case 'v': case 'h': { const x = c.f64(), y = c.f64(), z = c.f64(); return x === null ? null : [x, y, z]; }
    case 'i': return [c.f64(), c.f64()];
    case 'b': return [c.f64(), c.f64(), c.f64(), c.f64(), c.f64(), c.f64()];
    default: throw new XtError('ccsw.err.xt_type', { type });
  }
}

/** One field description as the file spells it (for inserted fields and for node types the base schema lacks). */
function readField(c) {
  const name = c.short(), cls = c.u16(), n = c.ptr();
  const type = cls ? 'p' : c.short();
  // the "transmitted" flag is written only for variable-length fields (the specification: omitted when n_elts != 1)
  const xmt = n === 1 ? c.u8() !== 0 : true;
  if (!SIZE[type] || n > 100000) throw new XtError('ccsw.err.xt_schema', { field: name, type });
  return { name, type, n, xmt };
}

/** The fields of a type as this file lays them out (read where the type first appears). */
function readLayout(c, type) {
  const base = baseFields(type);
  if (!base) {
    // a node type newer than the base schema: its whole description follows
    const count = c.u8(), name = c.short();
    c.short();                                                            // description
    if (count > MAX_FIELDS) throw new XtError('ccsw.err.xt_schema', { type });
    const fields = [];
    for (let k = 0; k < count; k++) fields.push(readField(c));
    return { name, fields: fields.filter((f) => f.xmt) };
  }
  const flag = c.u8();
  if (flag === 255) return { name: BASE[type][0], fields: base };
  const fields = [];
  let at = 0;
  for (let steps = 0; ; steps++) {
    if (steps > 2 * MAX_FIELDS) throw new XtError('ccsw.err.xt_schema', { type });
    const op = String.fromCharCode(c.u8());
    if (op === 'Z') break;
    if (op === 'C' || op === 'D') {
      if (at >= base.length) throw new XtError('ccsw.err.xt_schema', { type });
      if (op === 'C') fields.push(base[at]);
      at++;
    } else if (op === 'I' || op === 'A') {
      const f = readField(c);
      if (f.xmt) fields.push(f);
    } else throw new XtError('ccsw.err.xt_schema', { type });
  }
  if (fields.length !== flag) throw new XtError('ccsw.err.xt_schema', { type, expected: flag, got: fields.length });
  return { name: BASE[type][0], fields };
}

export function readTransmit(bytes) {
  const c = new Cursor(bytes);
  if (c.str(4) !== 'PS\0\0') throw new XtError('ccsw.err.xt_not_binary');
  const version = c.str(c.u16());
  const schema = c.str(c.i32());
  if (!/^SCH_\d+_\d+(_\d+)?$/.test(schema)) throw new XtError('ccsw.err.xt_schema', { schema: schema.slice(0, 60) });
  const parts = schema.split('_');
  const embedded = parts.length === 4;                                     // SCH_<version>_<schema>_<base schema>
  if (embedded && parts[3] !== '13006') throw new XtError('ccsw.err.xt_base', { base: parts[3] });
  if (!embedded) throw new XtError('ccsw.err.xt_base', { base: parts[2] });
  c.u16();                                                                 // highest node type
  const userSize = c.i32();
  if (userSize < 0 || userSize > 16) throw new XtError('ccsw.err.xt_schema', { userSize });
  const layouts = new Map(), nodes = new Map(), counts = {};
  let newTypes = 0;
  for (;;) {
    const type = c.u16();
    if (type === 1) { c.ptr(); break; }                                    // terminator
    let L = layouts.get(type);
    if (!L) {
      if (++newTypes > MAX_NEW_TYPES) throw new XtError('ccsw.err.xt_schema', { type });
      try { L = readLayout(c, type); } catch (e) { if (e.params) e.params.nodeType = type; throw e; }
      L.variable = L.fields.some((f) => f.n === 1);
      layouts.set(type, L);
    }
    let length = 0;
    if (L.variable) {
      length = c.i32();
      if (length < 0 || length > bytes.length) throw new XtError('ccsw.err.xt_length', { type, length });
    }
    const i = c.ptr();
    const node = { type, name: L.name, i };
    for (const f of L.fields) {
      if (f.n === 0) node[f.name] = value(c, f.type);
      else {
        const n = f.n === 1 ? length : f.n;
        c.need(n * SIZE[f.type]);
        const a = new Array(n);
        for (let k = 0; k < n; k++) a[k] = value(c, f.type);
        node[f.name] = f.type === 'c' ? a.join('') : a;
      }
    }
    for (let k = 0; k < userSize; k++) c.i32();
    nodes.set(i, node);
    counts[L.name] = (counts[L.name] || 0) + 1;
    if (nodes.size > MAX_NODES) throw new XtError('ccsw.err.too_big', {});
  }
  return { version, schema, nodes, counts, layouts, end: c.o };
}
