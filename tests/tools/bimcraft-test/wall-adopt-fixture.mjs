/* SPDX-License-Identifier: Apache-2.0 */
/**
 * wall-adopt-fixture.mjs — a small IFC4 file of our own for MW.767 (millimetres), written as another program might write it: two plain walls
 * meeting in a mitred corner (W-A with a door and a window) and one wall cut by a solid (W-C). Points, directions and Pset_WallCommon are shared.
 *   adoptFixture() → the STEP text · GUID(n) → the fixed GlobalIds: A 1, B 2, C 3, door 11, window 12
 * MW.807, adoptFixture({ tops: true }) adds walls with other tops, 200 thick on their own lines (every 8 m north of y 8000):
 *   G1 (21) a gable cut by two planes, with a door (31) and a window (32) · G2 (22) a gable cut by two bounded planes, mitred to G2b (23)
 *   · ST (24) a stepped top cut by bounded planes · EL (25) an elevation outline extruded sideways, with a door (33)
 *   refused: AC (26) a top that slopes across the thickness · VP (27) an upright cut · CU (28) a curved wall
 */
export const GUID = (n) => ('0AdoptFixture' + String(n).padStart(9, '0')).slice(0, 22);
export function adoptFixture({ butt = false, tops = false } = {}) {
  const L = [];
  let n = 0, g = 100;
  const line = (s) => { L.push('#' + (++n) + '=' + s + ';'); return '#' + n; };
  const r = (v) => (Number.isInteger(v) ? v + '.' : String(v));
  const list = (a) => '(' + a.join(',') + ')';
  const id = () => "'" + GUID(g++) + "'";
  const pt = (...c) => line('IFCCARTESIANPOINT((' + c.map(r).join(',') + '))');
  const dir = (...c) => line('IFCDIRECTION((' + c.map(r).join(',') + '))');
  const up = dir(0, 0, 1), east = dir(1, 0, 0), origin = pt(0, 0, 0);
  const ax = (x = 0, y = 0, z = 0, rd = east) => line('IFCAXIS2PLACEMENT3D(' + pt(x, y, z) + ',' + up + ',' + rd + ')');
  const place = (rel, x, y, z, rd) => line('IFCLOCALPLACEMENT(' + (rel || '$') + ',' + ax(x, y, z, rd) + ')');
  const oh = line('IFCOWNERHISTORY($,$,$,.NOCHANGE.,$,$,$,0)');
  const units = line('IFCUNITASSIGNMENT(' + list([line('IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.)'), line('IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.)'), line('IFCSIUNIT(*,.VOLUMEUNIT.,$,.CUBIC_METRE.)'), line('IFCSIUNIT(*,.PLANEANGLEUNIT.,$,.RADIAN.)')]) + ')');
  const ctx = line("IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05," + ax() + ',$)');
  const body = line("IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Body','Model',*,*,*,*," + ctx + ',$,.MODEL_VIEW.,$)');
  const axisCtx = line("IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Axis','Model',*,*,*,*," + ctx + ',$,.GRAPH_VIEW.,$)');
  const project = line('IFCPROJECT(' + id() + ',' + oh + ",'Adopt fixture',$,$,$,$," + list([ctx]) + ',' + units + ')');
  const sitePl = place(null, 0, 0, 0);
  const site = line('IFCSITE(' + id() + ',' + oh + ",'Site',$,$," + sitePl + ',$,$,.ELEMENT.,$,$,$,$,$)');
  const bPl = place(sitePl, 0, 0, 0);
  const building = line('IFCBUILDING(' + id() + ',' + oh + ",'Building',$,$," + bPl + ',$,$,.ELEMENT.,$,$,$)');
  const stPl = place(bPl, 0, 0, 0);
  const storey = line('IFCBUILDINGSTOREY(' + id() + ',' + oh + ",'Level 1',$,$," + stPl + ',$,$,.ELEMENT.,0.)');
  line('IFCRELAGGREGATES(' + id() + ',' + oh + ',$,$,' + project + ',(' + site + '))');
  line('IFCRELAGGREGATES(' + id() + ',' + oh + ',$,$,' + site + ',(' + building + '))');
  line('IFCRELAGGREGATES(' + id() + ',' + oh + ',$,$,' + building + ',(' + storey + '))');

  const rep = (c, ident, type, items) => line('IFCSHAPEREPRESENTATION(' + c + ",'" + ident + "','" + type + "'," + list(items) + ')');
  const shape = (reps) => line('IFCPRODUCTDEFINITIONSHAPE($,$,' + list(reps) + ')');
  const extrude = (pts, h, z = 0) => {
    const P = pts.map(([x, y]) => pt(x, y));
    const prof = line('IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,' + line('IFCPOLYLINE(' + list([...P, P[0]]) + ')') + ')');
    return line('IFCEXTRUDEDAREASOLID(' + prof + ',' + line('IFCAXIS2PLACEMENT3D(' + (z ? pt(0, 0, z) : origin) + ',$,$)') + ',' + up + ',' + r(h) + ')');
  };
  const axisRep = (len) => rep(axisCtx, 'Axis', 'Curve2D', [line('IFCPOLYLINE((' + pt(0, 0) + ',' + pt(len, 0) + '))')]);
  const walls = {}, solids = [];
  const wall = (key, no, x, y, rd, len, foot, clipped) => {
    const pl = place(stPl, x, y, 0, rd);
    let item = extrude(foot, 3000), type = 'SweptSolid';
    solids.push(item);
    if (clipped) {
      const plane = line('IFCPLANE(' + line('IFCAXIS2PLACEMENT3D(' + pt(0, 0, 2500) + ',' + dir(-0.19611613513818404, 0, 0.98058067569092) + ',' + dir(0.98058067569092, 0, 0.19611613513818404) + ')') + ')');
      void plane;   // (a half space is read since MW.807: this wall is cut by a solid)
      item = line('IFCBOOLEANRESULT(.DIFFERENCE.,' + item + ',' + extrude([[1000, -200], [1500, -200], [1500, 200], [1000, 200]], 500, 2500) + ')');
      type = 'Clipping';
    }
    const id_ = line("IFCWALL('" + GUID(no) + "'," + oh + ",'" + key + "',$,$," + pl + ',' + shape([axisRep(len), rep(body, 'Body', type, [item])]) + ",'" + key + "',.STANDARD.)");
    walls[key] = { id: id_, pl };
  };
  // W-A runs east from the origin, W-B north from its end (mitred corner), W-C clipped, on its own
  // butt: W-A ends square, W-B stands on its inner face with its axis on its own outer face (the body all to one side of the axis)
  if (butt) {
    wall('W-A', 1, 0, 0, east, 6000, [[0, -100], [6000, -100], [6000, 100], [0, 100]]);
    wall('W-B', 2, 6000, 100, dir(0, 1, 0), 3900, [[0, 0], [3900, 0], [3900, 200], [0, 200]]);
  } else {
    wall('W-A', 1, 0, 0, east, 6000, [[0, -100], [6100, -100], [5900, 100], [0, 100]]);
    wall('W-B', 2, 6000, 0, dir(0, 1, 0), 4000, [[-100, -100], [4000, -100], [4000, 100], [100, 100]]);
  }
  wall('W-C', 3, 0, 8000, east, 5000, [[0, -100], [5000, -100], [5000, 100], [0, 100]], true);
  // ---- MW.807: other tops ----
  const curved = [];
  if (tops) {
    const unit3 = (v) => { const l = Math.hypot(...v); return v.map((x) => x / l); };
    /** A half space taking away what is on the `n` side of the plane through `o`; `bound` = [s0, s1] limits it along the wall. */
    const half = (o, nv, bound, agree = false) => {
      const z = unit3(agree ? nv.map((v) => -v) : nv), x = unit3([z[2], 0, -z[0]]);
      const plane = line('IFCPLANE(' + line('IFCAXIS2PLACEMENT3D(' + pt(...o) + ',' + dir(...z) + ',' + dir(...(Math.hypot(z[2], z[0]) ? x : [0, 1, 0])) + ')') + ')');
      const flag = agree ? '.T.' : '.F.';
      if (!bound) return line('IFCHALFSPACESOLID(' + plane + ',' + flag + ')');
      const P = [[bound[0], -500], [bound[1], -500], [bound[1], 500], [bound[0], 500]].map((q) => pt(...q));
      return line('IFCPOLYGONALBOUNDEDHALFSPACE(' + plane + ',' + flag + ',' + line('IFCAXIS2PLACEMENT3D(' + origin + ',$,$)') + ',' + line('IFCPOLYLINE(' + list([...P, P[0]]) + ')') + ')');
    };
    const own = (key, no, y, foot, h, cuts, len = 6000, x = 0, rd = east, axis = null) => {
      const pl = place(stPl, x, y, 0, rd);
      let item = extrude(foot, h);
      solids.push(item);
      for (const c of cuts) item = line('IFCBOOLEANCLIPPINGRESULT(.DIFFERENCE.,' + item + ',' + half(...c) + ')');
      const w = line("IFCWALL('" + GUID(no) + "'," + oh + ",'" + key + "',$,$," + pl + ',' + shape([axis || axisRep(len), rep(body, 'Body', cuts.length ? 'Clipping' : 'SweptSolid', [item])]) + ",'" + key + "',.STANDARD.)");
      walls[key] = { id: w, pl };
    };
    const box = [[0, -100], [6000, -100], [6000, 100], [0, 100]];
    // gable: eaves 2500, apex 4000 in the middle (one plane written with AgreementFlag .T.)
    own('G1', 21, 16000, box, 4000, [[[0, 0, 2500], [-0.5, 0, 1]], [[6000, 0, 2500], [0.5, 0, 1], null, true]]);
    own('G2', 22, 24000, [[0, -100], [6100, -100], [5900, 100], [0, 100]], 4000, [[[0, 0, 2500], [-0.5, 0, 1], [-500, 3000]], [[6000, 0, 2500], [0.5, 0, 1], [3000, 6500]]]);
    own('G2b', 23, 24000, [[-100, -100], [4000, -100], [4000, 100], [100, 100]], 2500, [], 4000, 6000, dir(0, 1, 0));
    own('ST', 24, 32000, box, 4000, [[[0, 0, 2500], [0, 0, 1], [-200, 2000]], [[0, 0, 3200], [0, 0, 1], [2000, 4000]]]);
    // an elevation outline in the wall's x-z plane, extruded from the left face to the right one
    {
      const pl = place(stPl, 0, 40000, 0, east);
      const P = [[0, 0], [6000, 0], [6000, 2400], [4000, 2400], [4000, 3000], [3000, 3800], [0, 2400]].map((q) => pt(...q));
      const prof = line('IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,' + line('IFCPOLYLINE(' + list([...P, P[0]]) + ')') + ')');
      const pos = line('IFCAXIS2PLACEMENT3D(' + pt(0, 100, 0) + ',' + dir(0, -1, 0) + ',' + east + ')');
      const item = line('IFCEXTRUDEDAREASOLID(' + prof + ',' + pos + ',' + up + ',200.)');
      solids.push(item);
      walls.EL = { pl, id: line("IFCWALL('" + GUID(25) + "'," + oh + ",'EL',$,$," + pl + ',' + shape([axisRep(6000), rep(body, 'Body', 'SweptSolid', [item])]) + ",'EL',.STANDARD.)") };
    }
    own('AC', 26, 48000, box, 4000, [[[0, 0, 3000], [0, -0.5, 1]]]);
    own('VP', 27, 56000, box, 3000, [[[5000, 0, 0], [1, 0, 0]]]);
    const arc = rep(axisCtx, 'Axis', 'Curve2D', [line('IFCINDEXEDPOLYCURVE(' + line('IFCCARTESIANPOINTLIST2D(((0.,0.),(3000.,500.),(6000.,0.)))') + ',(IFCARCINDEX((1,2,3))),.F.)')]);
    own('CU', 28, 64000, box, 3000, [], 6000, 0, east, arc);
    curved.push('CU');
  }
  const all = Object.values(walls).map((w) => w.id);
  const brick = line("IFCSURFACESTYLE('Brick',.BOTH.,(" + line('IFCSURFACESTYLERENDERING(' + line('IFCCOLOURRGB($,0.7,0.3,0.2)') + ',0.,$,$,$,$,$,$,.NOTDEFINED.)') + '))');
  line('IFCSTYLEDITEM(' + solids[0] + ',(' + brick + '),$)');
  if (tops) line('IFCSTYLEDITEM(' + solids[3] + ',(' + brick + '),$)');   // G1's extrusion, under its cuts

  const opening = (no, key, host, at, w, h, sill) => {
    const opPl = place(walls[host].pl, at, 0, sill);
    const op = line('IFCOPENINGELEMENT(' + id() + ',' + oh + ",'Opening " + key + "',$,$," + opPl + ',' + shape([rep(body, 'Body', 'SweptSolid', [extrude([[0, -200], [w, -200], [w, 200], [0, 200]], h)])]) + ',$,.OPENING.)');
    line('IFCRELVOIDSELEMENT(' + id() + ',' + oh + ',$,$,' + walls[host].id + ',' + op + ')');
    return { op, opPl };
  };
  const leaf = (w, h) => shape([rep(body, 'Body', 'SweptSolid', [extrude([[0, -30], [w, -30], [w, 30], [0, 30]], h)])]);
  const o1 = opening(11, 'D-1', 'W-A', 1000, 900, 2100, 0), o2 = opening(12, 'N-1', 'W-A', 3500, 1200, 1200, 900);
  const door = line("IFCDOOR('" + GUID(11) + "'," + oh + ",'D-1',$,$," + place(o1.opPl, 0, 0, 0) + ',' + leaf(900, 2100) + ",'D-1',2100.,900.,.DOOR.,.SINGLE_SWING_LEFT.,$)");
  // the window is placed from the level, not from its opening
  const win = line("IFCWINDOW('" + GUID(12) + "'," + oh + ",'N-1',$,$," + place(stPl, 3500, 0, 900) + ',' + leaf(1200, 1200) + ",'N-1',1200.,1200.,.WINDOW.,.SINGLE_PANEL.,$)");
  line('IFCRELFILLSELEMENT(' + id() + ',' + oh + ',$,$,' + o1.op + ',' + door + ')');
  line('IFCRELFILLSELEMENT(' + id() + ',' + oh + ',$,$,' + o2.op + ',' + win + ')');
  const extra = [];
  if (tops) {
    const fill = (cls, no, key, host, at_, w_, h_, sill) => {
      const o = opening(no, key, host, at_, w_, h_, sill);
      const d = cls === 'IFCDOOR' ? line("IFCDOOR('" + GUID(no) + "'," + oh + ",'" + key + "',$,$," + place(o.opPl, 0, 0, 0) + ',' + leaf(w_, h_) + ",'" + key + "'," + r(h_) + ',' + r(w_) + ',.DOOR.,.SINGLE_SWING_LEFT.,$)')
        : line("IFCWINDOW('" + GUID(no) + "'," + oh + ",'" + key + "',$,$," + place(o.opPl, 0, 0, 0) + ',' + leaf(w_, h_) + ",'" + key + "'," + r(h_) + ',' + r(w_) + ',.WINDOW.,.SINGLE_PANEL.,$)');
      line('IFCRELFILLSELEMENT(' + id() + ',' + oh + ',$,$,' + o.op + ',' + d + ')');
      extra.push(d);
    };
    fill('IFCDOOR', 31, 'D-2', 'G1', 700, 900, 2100, 0);
    fill('IFCWINDOW', 32, 'N-2', 'G1', 2500, 1000, 1000, 900);
    fill('IFCDOOR', 33, 'D-3', 'EL', 1000, 900, 2100, 0);
  }
  line('IFCRELCONTAINEDINSPATIALSTRUCTURE(' + id() + ',' + oh + ',$,$,' + list([...all, door, win, ...extra]) + ',' + storey + ')');

  const prop = (name, v) => line("IFCPROPERTYSINGLEVALUE('" + name + "',$," + v + ',$)');
  const pset = (name, props) => line('IFCPROPERTYSET(' + id() + ',' + oh + ",'" + name + "',$," + list(props) + ')');
  const defines = (objs, def) => line('IFCRELDEFINESBYPROPERTIES(' + id() + ',' + oh + ',$,$,' + list(objs) + ',' + def + ')');
  defines(all, pset('Pset_WallCommon', [prop('IsExternal', 'IFCBOOLEAN(.T.)'), prop('Reference', "IFCIDENTIFIER('Shared')")]));
  for (const [k, w] of Object.entries(walls)) defines([w.id], pset('Maker_Data', [prop('Mark', "IFCLABEL('" + k + "')")]));
  const wallType = line('IFCWALLTYPE(' + id() + ',' + oh + ",'Concrete 200',$,$,$,$,$,$,.STANDARD.)");
  line('IFCRELDEFINESBYTYPE(' + id() + ',' + oh + ',$,$,' + list(all) + ',' + wallType + ')');
  const set = line('IFCMATERIALLAYERSET((' + line("IFCMATERIALLAYER(" + line("IFCMATERIAL('Concrete',$,$)") + ",200.,$,$,$,$,$)") + "),'Concrete 200',$)");
  line('IFCRELASSOCIATESMATERIAL(' + id() + ',' + oh + ',$,$,(' + wallType + '),' + set + ')');
  line('IFCRELASSOCIATESMATERIAL(' + id() + ',' + oh + ',$,$,' + list(all) + ',' + line('IFCMATERIALLAYERSETUSAGE(' + set + ',.AXIS2.,.POSITIVE.,-100.,$)') + ')');

  const head = ['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION(('ViewDefinition [DesignTransferView]'),'2;1');",
    "FILE_NAME('adopt-fixture.ifc','2026-12-13T00:00:00',('CadCraft'),('CadCraft'),'Fixture writer','Fixture writer','');", "FILE_SCHEMA(('IFC4'));", 'ENDSEC;', 'DATA;'];
  return [...head, ...L, 'ENDSEC;', 'END-ISO-10303-21;', ''].join('\n');
}
