/* SPDX-License-Identifier: Apache-2.0 */
/**
 * step-tree-fixture.mjs — STEP files written by hand from the schema (ISO 10303-42 csg_solid, boolean_result, block, right_circular_cylinder,
 * right_circular_cone, sphere, torus) for the tests of MW.1189. A tree is { op, a, b } or { shape, ...fields, at: [x,y,z], axis: [..], ref: [..], name }.
 *   csgStep([{ name, root }], { units: 'mm' | 'inch', deg: false }) → text
 */
export function csgStep(trees, { units = 'mm', deg = false, extra = '' } = {}) {
  const lines = [];
  let n = 0;
  const add = (text) => { n++; lines.push(`#${n}=${text};`); return n; };
  const pt = (p) => add(`CARTESIAN_POINT('',(${p.map((v) => +v.toFixed(12)).join(',')}))`);
  const dr = (d) => add(`DIRECTION('',(${d.join(',')}))`);
  const ax2 = (at = [0, 0, 0], axis, ref) => add(`AXIS2_PLACEMENT_3D('',#${pt(at)},${axis ? '#' + dr(axis) : '$'},${ref ? '#' + dr(ref) : '$'})`);
  const ax1 = (at = [0, 0, 0], axis) => add(`AXIS1_PLACEMENT('',#${pt(at)},${axis ? '#' + dr(axis) : '$'})`);
  const q = (s) => (s ? `'${s}'` : "''");
  const node = (t) => {
    if (t.op) {
      const a = node(t.a), b = node(t.b);
      return add(`BOOLEAN_RESULT('',.${t.op.toUpperCase()}.,#${a},#${b})`);
    }
    switch (t.shape) {
      case 'block': return add(`BLOCK(${q(t.name)},#${ax2(t.at, t.axis, t.ref)},${t.x},${t.y},${t.z})`);
      case 'cylinder': return add(`RIGHT_CIRCULAR_CYLINDER(${q(t.name)},#${ax1(t.at, t.axis)},${t.height},${t.radius})`);
      case 'cone': return add(`RIGHT_CIRCULAR_CONE(${q(t.name)},#${ax1(t.at, t.axis)},${t.height},${t.radius},${t.semi})`);
      case 'sphere': return add(`SPHERE(${q(t.name)},${t.radius},#${pt(t.at || [0, 0, 0])})`);
      case 'torus': return add(`TORUS(${q(t.name)},#${ax1(t.at, t.axis)},${t.major},${t.minor})`);
      case 'halfspace': { const p = add(`PLANE('',#${ax2(t.at || [0, 0, 0])})`); return add(`HALF_SPACE_SOLID('',#${p},.T.)`); }
      case 'ref': return t.id;
      default: throw new Error('fixture: ' + t.shape);
    }
  };
  const body = [];
  const lenUnit = units === 'inch' ? `(LENGTH_UNIT()NAMED_UNIT(*)SI_UNIT($,.METRE.))` : `(LENGTH_UNIT()NAMED_UNIT(*)SI_UNIT(.MILLI.,.METRE.))`;
  const roots = trees.map((t) => add(`CSG_SOLID('${t.name || ''}',#${node(t.root)})`));
  // units: inches as a conversion based unit of 25.4 millimetres
  let unitRefs;
  if (units === 'inch') {
    const mm = add(`(LENGTH_UNIT()NAMED_UNIT(*)SI_UNIT(.MILLI.,.METRE.))`);
    const mwu = add(`LENGTH_MEASURE_WITH_UNIT(LENGTH_MEASURE(25.4),#${mm})`);
    const dim = add(`DIMENSIONAL_EXPONENTS(1.,0.,0.,0.,0.,0.,0.)`);
    unitRefs = add(`(CONVERSION_BASED_UNIT('INCH',#${mwu})LENGTH_UNIT()NAMED_UNIT(#${dim}))`);
  } else unitRefs = add(lenUnit);
  let angleUnit;
  if (deg) {
    const rad = add(`(NAMED_UNIT(*)PLANE_ANGLE_UNIT()SI_UNIT($,.RADIAN.))`);
    const mwu = add(`PLANE_ANGLE_MEASURE_WITH_UNIT(PLANE_ANGLE_MEASURE(${Math.PI / 180}),#${rad})`);
    const dim = add(`DIMENSIONAL_EXPONENTS(0.,0.,0.,0.,0.,0.,0.)`);
    angleUnit = add(`(CONVERSION_BASED_UNIT('DEGREE',#${mwu})NAMED_UNIT(#${dim})PLANE_ANGLE_UNIT())`);
  } else angleUnit = add(`(NAMED_UNIT(*)PLANE_ANGLE_UNIT()SI_UNIT($,.RADIAN.))`);
  const solidAngle = add(`(NAMED_UNIT(*)SI_UNIT($,.STERADIAN.)SOLID_ANGLE_UNIT())`);
  const ctx = add(`(GEOMETRIC_REPRESENTATION_CONTEXT(3)GLOBAL_UNIT_ASSIGNED_CONTEXT((#${unitRefs},#${angleUnit},#${solidAngle}))REPRESENTATION_CONTEXT('c','3D'))`);
  const items = [...roots, ax2()].map((i) => '#' + i).join(',');
  add(`CSG_SHAPE_REPRESENTATION('csg',(${items}),#${ctx})`);
  void body;
  return `ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION(('csg test'),'2;1');\nFILE_NAME('t.stp','2026-12-19',(''),(''),'','','');\nFILE_SCHEMA(('AUTOMOTIVE_DESIGN { 1 0 10303 214 1 1 1 1 }'));\nENDSEC;\nDATA;\n${lines.join('\n')}\n${extra}ENDSEC;\nEND-ISO-10303-21;\n`;
}
