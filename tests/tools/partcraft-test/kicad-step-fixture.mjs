/* SPDX-License-Identifier: Apache-2.0 */
/** kicad-step-fixture.mjs — small STEP files of our own for the board-models tests (MW.879): a box [lo..hi] in mm as an AP214 closed shell of six planes. */
export function boxStep(name, lo, hi) {
  const rec = []; let n = 0;
  const add = (s) => { rec.push(`#${++n} = ${s};`); return '#' + n; };
  const f = (x) => (Number.isInteger(x) ? x + '.' : String(x));
  const pt = (p) => add(`CARTESIAN_POINT('',(${p.map(f).join(',')}))`);
  const dir = (d) => add(`DIRECTION('',(${d.map(f).join(',')}))`);
  const appCtx = add("APPLICATION_CONTEXT('core data for automotive mechanical design processes')");
  const apd = add(`APPLICATION_PROTOCOL_DEFINITION('international standard','automotive_design',2000,${appCtx})`);
  void apd;
  const pctx = add(`PRODUCT_CONTEXT('',${appCtx},'mechanical')`);
  const prod = add(`PRODUCT('${name}','${name}','',(${pctx}))`);
  const form = add(`PRODUCT_DEFINITION_FORMATION('','',${prod})`);
  const dctx = add(`PRODUCT_DEFINITION_CONTEXT('part definition',${appCtx},'design')`);
  const pd = add(`PRODUCT_DEFINITION('design','',${form},${dctx})`);
  const pds = add(`PRODUCT_DEFINITION_SHAPE('','',${pd})`);
  const vtx = {}, corner = (i, j, k) => [i ? hi[0] : lo[0], j ? hi[1] : lo[1], k ? hi[2] : lo[2]];
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) for (let k = 0; k < 2; k++) vtx[[i, j, k]] = add(`VERTEX_POINT('',${pt(corner(i, j, k))})`);
  const edges = new Map();
  const edge = (a, b) => {   // → [edge id, forward?]
    const ka = a.join(), kb = b.join(), key = ka < kb ? ka + '|' + kb : kb + '|' + ka;
    if (!edges.has(key)) {
      const [p, q] = ka < kb ? [a, b] : [b, a];
      const P = corner(...p), Q = corner(...q), d = Q.map((x, i) => x - P[i]), len = Math.hypot(...d);
      const line = add(`LINE('',${pt(P)},${add(`VECTOR('',${dir(d.map((x) => x / len))},${f(len)})`)})`);
      edges.set(key, { id: add(`EDGE_CURVE('',${vtx[p]},${vtx[q]},${line},.T.)`), from: ka < kb ? ka : kb });
    }
    const e = edges.get(key);
    return [e.id, e.from === ka];
  };
  const faces = [];
  for (let a = 0; a < 3; a++) for (const s of [0, 1]) {
    const u = (a + 1) % 3, v = (a + 2) % 3;
    const at = (x, y) => { const c = [0, 0, 0]; c[a] = s; c[u] = x; c[v] = y; return c; };
    let loop = [at(0, 0), at(1, 0), at(1, 1), at(0, 1)];
    if (!s) loop = loop.reverse();   // outward normal is −axis: turn the other way
    const oe = loop.map((c, i) => { const [id, fw] = edge(c, loop[(i + 1) % 4]); return add(`ORIENTED_EDGE('',*,*,${id},${fw ? '.T.' : '.F.'})`); });
    const bound = add(`FACE_OUTER_BOUND('',${add(`EDGE_LOOP('',(${oe.join(',')}))`)},.T.)`);
    const nrm = [0, 0, 0]; nrm[a] = s ? 1 : -1;
    const ref = [0, 0, 0]; ref[u] = 1;
    const plane = add(`PLANE('',${add(`AXIS2_PLACEMENT_3D('',${pt(corner(...at(0, 0)))},${dir(nrm)},${dir(ref)})`)})`);
    faces.push(add(`ADVANCED_FACE('',(${bound}),${plane},.T.)`));
  }
  const shell = add(`CLOSED_SHELL('',(${faces.join(',')}))`);
  const solid = add(`MANIFOLD_SOLID_BREP('',${shell})`);
  const origin = add(`AXIS2_PLACEMENT_3D('',${pt([0, 0, 0])},${dir([0, 0, 1])},${dir([1, 0, 0])})`);
  const unit = add("(LENGTH_UNIT() NAMED_UNIT(*) SI_UNIT(.MILLI.,.METRE.))");
  const ang = add("(NAMED_UNIT(*) PLANE_ANGLE_UNIT() SI_UNIT($,.RADIAN.))");
  const sol = add("(NAMED_UNIT(*) SI_UNIT($,.STERADIAN.) SOLID_ANGLE_UNIT())");
  const unc = add(`UNCERTAINTY_MEASURE_WITH_UNIT(LENGTH_MEASURE(1.E-07),${unit},'distance_accuracy_value','confusion accuracy')`);
  const ctx = add(`(GEOMETRIC_REPRESENTATION_CONTEXT(3) GLOBAL_UNCERTAINTY_ASSIGNED_CONTEXT((${unc})) GLOBAL_UNIT_ASSIGNED_CONTEXT((${unit},${ang},${sol})) REPRESENTATION_CONTEXT('Context3D','3D Context with UNIT and UNCERTAINTY'))`);
  const rep = add(`ADVANCED_BREP_SHAPE_REPRESENTATION('',(${origin},${solid}),${ctx})`);
  add(`SHAPE_DEFINITION_REPRESENTATION(${pds},${rep})`);
  return `ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION(('PartCraft test model'),'2;1');\nFILE_NAME('${name}.step','2026-12-15T00:00:00',('PartCraft'),('PartCraft'),'PartCraft','PartCraft','');\nFILE_SCHEMA(('AUTOMOTIVE_DESIGN { 1 0 10303 214 1 1 1 1 }'));\nENDSEC;\nDATA;\n${rec.join('\n')}\nENDSEC;\nEND-ISO-10303-21;\n`;
}

/** A board of our own: R1 (top, turned 90°, offset), J1 (back side, model turned 90°), U1 (model only as .wrl), X1 (no model). Used by test-kicad.mjs and browser-kicad-models.mjs. */
export const MODEL_BOARD = `(kicad_pcb (version 20221018) (general (thickness 1.6))
  (gr_rect (start 0 0) (end 50 30) (layer "Edge.Cuts"))
  (footprint "Resistor_SMD:R_0805" (layer "F.Cu") (at 20 10 90)
    (property "Reference" "R1" (at 0 0)) (fp_rect (start -2 -1) (end 2 1) (layer "F.CrtYd"))
    (model "\${KICAD6_3DMODEL_DIR}/Resistor_SMD.3dshapes/R_0805.wrl" (offset (xyz 0.5 0 0)) (scale (xyz 1 1 1)) (rotate (xyz 0 0 0))))
  (footprint "Connector:Jack" (layer "B.Cu") (at 40 5)
    (property "Reference" "J1" (at 0 0)) (fp_rect (start -3 -2) (end 3 2) (layer "B.CrtYd"))
    (model "C:\\\\models\\\\Jack.STEP" (offset (xyz 0 0 0)) (rotate (xyz 0 0 90))))
  (footprint "Package_SO:SOIC-8" (layer "F.Cu") (at 35 20)
    (property "Reference" "U1" (at 0 0)) (fp_rect (start -3 -2) (end 3 2) (layer "F.CrtYd"))
    (model "\${KICAD6_3DMODEL_DIR}/soic8.wrl"))
  (footprint "Plain:NoModel" (layer "F.Cu") (at 10 20)
    (property "Reference" "X1" (at 0 0)) (fp_rect (start -1 -1) (end 1 1) (layer "F.CrtYd"))))`;

/** MW.1088: a VRML 97 file of our own: one box [lo..hi] in the file's own units (no unit is written), one diffuse color, as an IndexedFaceSet. `extra` is put after the shape (an Inline for the tests). */
export function boxVrml(lo, hi, rgb = [0.8, 0.1, 0.1], extra = '') {
  const c = [];
  for (let i = 0; i < 8; i++) c.push([i & 1 ? hi[0] : lo[0], i & 2 ? hi[1] : lo[1], i & 4 ? hi[2] : lo[2]].join(' '));
  const faces = [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]];
  return `#VRML V2.0 utf8\nShape { appearance Appearance { material Material { diffuseColor ${rgb.join(' ')} } } geometry IndexedFaceSet { ccw TRUE solid TRUE coord Coordinate { point [ ${c.join(', ')} ] } coordIndex [ ${faces.map((f) => f.join(',') + ',-1').join(' ')} ] } }\n${extra}\n`;
}
