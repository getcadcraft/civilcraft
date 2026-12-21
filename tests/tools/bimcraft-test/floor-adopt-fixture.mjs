/* SPDX-License-Identifier: Apache-2.0 */
/**
 * floor-adopt-fixture.mjs — a small IFC4 file of our own for MW.1097: the wall fixture (wall-adopt-fixture.mjs) plus slabs written the way another
 * program writes them. Millimeters by default; { metres: true } makes the length unit metres (the slabs' numbers are written in metres).
 *   floorFixture(opts) → the STEP text · GUID(n) → the fixed GlobalIds
 * Taken: R (51) a rectangle profile, placed 300 below the level and pushed up · L (52) an L-shaped polyline profile on a placement turned 90 degrees,
 *   with a square hole (an opening element 53 right through) · V (54) a profile with a void, pushed down · B (55) a slab with a base slab type
 * Left alone: SL (61) sloped · AR (62) an arc edge · OB (63) an opening that is not right through · RF (64) a roof slab · CL (65) a body cut by a solid ·
 *   NB (66) no body · BT (67) a bow-tie outline · NL (68) not on a level · PA (69) made of parts · WL (70) a wall-sized slab with a faceted body (a profile that is not an extrusion)
 */
import { adoptFixture, GUID } from './wall-adopt-fixture.mjs';
export { GUID };
export function floorFixture({ metres = false, walls = true } = {}) {
  let text = adoptFixture();
  const k = metres ? 0.001 : 1;
  if (metres) text = text.replace('IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.)', 'IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.)');
  void walls;
  const lines = text.split('\n');
  let n = 0;
  for (const l of lines) { const m = /^#(\d+)=/.exec(l); if (m) n = Math.max(n, +m[1]); }
  const find = (re) => { const l = lines.find((x) => re.test(x)); return l ? '#' + /^#(\d+)=/.exec(l)[1] : '$'; };
  const oh = find(/IFCOWNERHISTORY/), storey = find(/IFCBUILDINGSTOREY\(/), body = find(/IFCGEOMETRICREPRESENTATIONSUBCONTEXT\('Body'/);
  const stPl = /IFCBUILDINGSTOREY\([^#]*,(#\d+),\$,\$,\.ELEMENT\./.exec(lines.find((x) => /IFCBUILDINGSTOREY\(/.test(x)))?.[1];
  const out = [];
  let g = 400;
  const line = (s) => { out.push('#' + (++n) + '=' + s + ';'); return '#' + n; };
  const r = (v) => { const x = v * k; return Number.isInteger(x) ? x + '.' : String(Math.round(x * 1e9) / 1e9); };
  const list = (a) => '(' + a.join(',') + ')';
  const id = () => "'" + GUID(g++) + "'";
  const pt = (...c) => line('IFCCARTESIANPOINT((' + c.map(r).join(',') + '))');
  const dir = (...c) => line('IFCDIRECTION((' + c.join(',') + '))');
  const up = dir(0, 0, 1), east = dir(1, 0, 0);
  const ax = (x = 0, y = 0, z = 0, rd = east, zd = up) => line('IFCAXIS2PLACEMENT3D(' + pt(x, y, z) + ',' + zd + ',' + rd + ')');
  const place = (rel, x, y, z, rd) => line('IFCLOCALPLACEMENT(' + (rel || '$') + ',' + ax(x, y, z, rd) + ')');
  const rep = (ident, type, items) => line('IFCSHAPEREPRESENTATION(' + body + ",'" + ident + "','" + type + "'," + list(items) + ')');
  const shape = (reps) => line('IFCPRODUCTDEFINITIONSHAPE($,$,' + list(reps) + ')');
  const poly = (pts) => { const P = pts.map(([x, y]) => pt(x, y)); return line('IFCPOLYLINE(' + list([...P, P[0]]) + ')'); };
  const closed = (pts) => line('IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,' + poly(pts) + ')');
  const solid = (prof, z, depth, { dz = 1, axis } = {}) => line('IFCEXTRUDEDAREASOLID(' + prof + ',' + (axis || line('IFCAXIS2PLACEMENT3D(' + pt(0, 0, z) + ',$,$)')) + ',' + dir(0, 0, dz) + ',' + r(depth) + ')');
  const rectProf = (cx, cy, w, h) => line('IFCRECTANGLEPROFILEDEF(.AREA.,$,' + line('IFCAXIS2PLACEMENT2D(' + pt(cx, cy) + ',$)') + ',' + r(w) + ',' + r(h) + ')');
  const slabs = [], extra = [];
  const slab = (no, key, pl, rep_, type = '.FLOOR.') => {
    const s = line("IFCSLAB('" + GUID(no) + "'," + oh + ",'" + key + "',$,$," + pl + ',' + (rep_ || '$') + ",'" + key + "'," + type + ')');
    slabs.push(s); return s;
  };
  const opening = (no, key, host, pl, prof, z, depth) => {
    const o = line('IFCOPENINGELEMENT(' + "'" + GUID(no) + "'," + oh + ",'" + key + "',$,$," + pl + ',' + shape([rep('Body', 'SweptSolid', [solid(prof, z, depth)])]) + ',$,.OPENING.)');
    line('IFCRELVOIDSELEMENT(' + id() + ',' + oh + ',$,$,' + host + ',' + o + ')');
    return o;
  };
  const body1 = (item, type = 'SweptSolid') => shape([rep('Body', type, [item])]);
  // R: 6000 x 4000 about (3000, 2000), placed at z -300, pushed up 300: top at 0
  const prR = place(stPl, 0, 0, -300);
  slab(51, 'S-R', prR, body1(solid(rectProf(3000, 2000, 6000, 4000), 0, 300)));
  // L: placement turned 90 degrees at (20000, 0, -250); the outline in the slab's own axes
  const prL = place(stPl, 20000, 0, -250, dir(0, 1, 0));
  const sL = slab(52, 'S-L', prL, body1(solid(closed([[0, 0], [6000, 0], [6000, 3000], [3000, 3000], [3000, 6000], [0, 6000]]), 0, 250)));
  opening(53, 'Hole', sL, place(prL, 0, 0, 0), closed([[500, 500], [1500, 500], [1500, 1500], [500, 1500]]), -50, 400);
  // V: a profile with a void, pushed down from the level
  const withVoid = line('IFCARBITRARYPROFILEDEFWITHVOIDS(.AREA.,$,' + poly([[0, 0], [4000, 0], [4000, 4000], [0, 4000]]) + ',' + list([poly([[1500, 1500], [2500, 1500], [2500, 2500], [1500, 2500]])]) + ')');
  slab(54, 'S-V', place(stPl, 30000, 0, 0), body1(solid(withVoid, 0, 250, { dz: -1 })));
  slab(55, 'S-B', place(stPl, 0, 10000, -200), body1(solid(closed([[0, 0], [5000, 0], [5000, 5000], [0, 5000]]), 0, 200)), '.BASESLAB.');
  // ---- left alone
  const tilt = line('IFCAXIS2PLACEMENT3D(' + pt(0, 0, 0) + ',' + dir(0, -0.0998, 0.995) + ',' + east + ')');
  slab(61, 'S-Sloped', place(stPl, 0, 20000, 0), body1(solid(closed([[0, 0], [4000, 0], [4000, 4000], [0, 4000]]), 0, 200, { axis: tilt })));
  const pl2 = line('IFCCARTESIANPOINTLIST2D(' + '(' + [[0, 0], [4000, 0], [5000, 1000], [4000, 2000], [0, 2000]].map(([x, y]) => '(' + r(x) + ',' + r(y) + ')').join(',') + '))');
  const arcCurve = line('IFCINDEXEDPOLYCURVE(' + pl2 + ',' + list(['IFCLINEINDEX((1,2))', 'IFCARCINDEX((2,3,4))', 'IFCLINEINDEX((4,5,1))']) + ',$)');
  slab(62, 'S-Arc', place(stPl, 10000, 20000, 0), body1(solid(line('IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,' + arcCurve + ')'), 0, 200)));
  const pOB = place(stPl, 20000, 20000, 0);
  const sOB = slab(63, 'S-Blind', pOB, body1(solid(closed([[0, 0], [4000, 0], [4000, 4000], [0, 4000]]), -200, 200)));
  opening(65 + 100, 'Blind', sOB, place(pOB, 0, 0, 0), closed([[1000, 1000], [2000, 1000], [2000, 2000], [1000, 2000]]), -100, 100);
  slab(64, 'S-Roof', place(stPl, 30000, 20000, 0), body1(solid(closed([[0, 0], [4000, 0], [4000, 4000], [0, 4000]]), -200, 200)), '.ROOF.');
  const cut = line('IFCBOOLEANRESULT(.DIFFERENCE.,' + solid(closed([[0, 0], [4000, 0], [4000, 4000], [0, 4000]]), -200, 200) + ',' + solid(closed([[1000, 1000], [2000, 1000], [2000, 2000], [1000, 2000]]), -300, 400) + ')');
  slab(65, 'S-Cut', place(stPl, 40000, 20000, 0), body1(cut, 'Clipping'));
  slab(66, 'S-NoBody', place(stPl, 50000, 20000, 0), null);
  slab(67, 'S-Bowtie', place(stPl, 60000, 20000, 0), body1(solid(closed([[0, 0], [4000, 4000], [4000, 0], [0, 4000]]), -200, 200)));
  const sNL = slab(68, 'S-NoLevel', place(stPl, 70000, 20000, 0), body1(solid(closed([[0, 0], [4000, 0], [4000, 4000], [0, 4000]]), -200, 200)));
  slabs.pop();   // NL is not contained in the level
  const sPA = slab(69, 'S-Parts', place(stPl, 80000, 20000, 0), body1(solid(closed([[0, 0], [4000, 0], [4000, 4000], [0, 4000]]), -200, 200)));
  const part = line("IFCSLAB('" + GUID(80) + "'," + oh + ",'S-Part',$,$," + place(stPl, 80000, 20000, 0) + ',$,$,.FLOOR.)');
  line('IFCRELAGGREGATES(' + id() + ',' + oh + ',$,$,' + sPA + ',' + list([part]) + ')');
  slab(70, 'S-Brep', place(stPl, 90000, 20000, 0), body1(line('IFCFACETEDBREP(' + line('IFCCLOSEDSHELL(' + list([]) + ')') + ')'), 'Brep'));
  void sNL;
  line('IFCRELCONTAINEDINSPATIALSTRUCTURE(' + id() + ',' + oh + ',$,$,' + list(slabs) + ',' + storey + ')');
  const prop = (name, v) => line("IFCPROPERTYSINGLEVALUE('" + name + "',$," + v + ',$)');
  const pset = (name, props) => line('IFCPROPERTYSET(' + id() + ',' + oh + ",'" + name + "',$," + list(props) + ')');
  const defines = (objs, d) => line('IFCRELDEFINESBYPROPERTIES(' + id() + ',' + oh + ',$,$,' + list(objs) + ',' + d + ')');
  defines([...slabs, sNL], pset('Pset_SlabCommon', [prop('IsExternal', 'IFCBOOLEAN(.F.)'), prop('Reference', "IFCIDENTIFIER('Shared')")]));
  slabs.concat(sNL).forEach((s, i) => defines([s], pset('Maker_Data', [prop('Mark', "IFCLABEL('F" + i + "')")])));
  const mat = line("IFCMATERIAL('Concrete',$,$)");
  line('IFCRELASSOCIATESMATERIAL(' + id() + ',' + oh + ',$,$,' + list([...slabs, sNL]) + ',' + mat + ')');
  const at = lines.lastIndexOf('ENDSEC;');
  lines.splice(at, 0, ...out);
  return lines.join('\n');
}
