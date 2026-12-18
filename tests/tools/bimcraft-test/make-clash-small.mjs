#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * make-clash-small.mjs: writes a tiny IFC4 model we own for the clash tests: one level, two long walls (A1, A2) crossed by
 * two short walls (B1, B2) = 4 known clashes (every B crosses every A). Millimetres. Plain STEP text.
 *   import { clashSmallIfc } from './make-clash-small.mjs'     or     node make-clash-small.mjs <out.ifc>
 */
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

export function clashSmallIfc() {
  const L = []; let n = 0;
  const line = (s) => { n++; L.push('#' + n + '=' + s + ';'); return '#' + n; };
  const num = (v) => (Number.isInteger(v) ? v + '.' : String(v));
  const list = (a) => '(' + a.join(',') + ')';
  const g = (k) => "'" + ('2mwClash' + String(k).padStart(14, '0')).slice(0, 22) + "'";   // 22 characters, GlobalId alphabet
  const pt = (x, y, z) => line('IFCCARTESIANPOINT(' + list(z === undefined ? [num(x), num(y)] : [num(x), num(y), num(z)]) + ')');
  const dir = (x, y, z) => line('IFCDIRECTION(' + list(z === undefined ? [num(x), num(y)] : [num(x), num(y), num(z)]) + ')');
  const ax3 = (x = 0, y = 0, z = 0, rx = 1, ry = 0) => line('IFCAXIS2PLACEMENT3D(' + pt(x, y, z) + ',' + dir(0, 0, 1) + ',' + dir(rx, ry, 0) + ')');
  const place = (rel, x = 0, y = 0, z = 0, rx = 1, ry = 0) => line('IFCLOCALPLACEMENT(' + (rel || '$') + ',' + ax3(x, y, z, rx, ry) + ')');
  const oh = line('IFCOWNERHISTORY($,$,$,.NOCHANGE.,$,$,$,0)');
  const units = line('IFCUNITASSIGNMENT(' + list([line('IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.)'), line('IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.)'),
    line('IFCSIUNIT(*,.VOLUMEUNIT.,$,.CUBIC_METRE.)'), line('IFCSIUNIT(*,.PLANEANGLEUNIT.,$,.RADIAN.)')]) + ')');
  const ctx = line("IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05," + ax3() + ',$)');
  const body = line("IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Body','Model',*,*,*,*," + ctx + ',$,.MODEL_VIEW.,$)');
  const project = line('IFCPROJECT(' + g(1) + ',' + oh + ",'Clash sample',$,$,$,$," + list([ctx]) + ',' + units + ')');
  const sitePl = place(null);
  const site = line('IFCSITE(' + g(2) + ',' + oh + ",'Site',$,$," + sitePl + ',$,$,.ELEMENT.,$,$,$,$,$)');
  const bldPl = place(sitePl);
  const building = line('IFCBUILDING(' + g(3) + ',' + oh + ",'Building',$,$," + bldPl + ',$,$,.ELEMENT.,$,$,$)');
  const stPl = place(bldPl);
  const st = line('IFCBUILDINGSTOREY(' + g(4) + ',' + oh + ",'Level 1',$,$," + stPl + ',$,$,.ELEMENT.,0.)');
  line('IFCRELAGGREGATES(' + g(5) + ',' + oh + ',$,$,' + project + ',' + list([site]) + ')');
  line('IFCRELAGGREGATES(' + g(6) + ',' + oh + ',$,$,' + site + ',' + list([building]) + ')');
  line('IFCRELAGGREGATES(' + g(7) + ',' + oh + ',$,$,' + building + ',' + list([st]) + ')');
  const walls = [];
  const wall = (k, name, x, y, len, rx, ry) => {
    const prof = line('IFCRECTANGLEPROFILEDEF(.AREA.,$,' + line('IFCAXIS2PLACEMENT2D(' + pt(len / 2, 0) + ',' + dir(1, 0) + ')') + ',' + num(len) + ',200.)');
    const solid = line('IFCEXTRUDEDAREASOLID(' + prof + ',' + ax3() + ',' + dir(0, 0, 1) + ',3000.)');
    const rep = line("IFCSHAPEREPRESENTATION(" + body + ",'Body','SweptSolid'," + list([solid]) + ')');
    const shape = line('IFCPRODUCTDEFINITIONSHAPE($,$,' + list([rep]) + ')');
    walls.push(line('IFCWALL(' + g(k) + ',' + oh + ",'" + name + "',$,$," + place(stPl, x, y, 0, rx, ry) + ',' + shape + ",'" + name + "',.STANDARD.)"));
  };
  wall(10, 'A1', 0, 0, 10000, 1, 0);          // along X at y = 0
  wall(11, 'A2', 0, 5000, 10000, 1, 0);       // along X at y = 5 m
  wall(12, 'B1', 3000, -1000, 7000, 0, 1);    // along Y at x = 3 m, crosses both
  wall(13, 'B2', 7000, -1000, 7000, 0, 1);    // along Y at x = 7 m, crosses both
  line('IFCRELCONTAINEDINSPATIALSTRUCTURE(' + g(20) + ',' + oh + ',$,$,' + list(walls) + ',' + st + ')');
  return 'ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION((\'ViewDefinition [CoordinationView]\'),\'2;1\');\nFILE_NAME(\'clash-small.ifc\',\'2026-12-09T00:00:00\',(\'\'),(\'\'),\'\',\'\',\'\');\nFILE_SCHEMA((\'IFC4\'));\nENDSEC;\nDATA;\n'
    + L.join('\n') + '\nENDSEC;\nEND-ISO-10303-21;\n';
}

/**
 * clashTouchIfc(): four beams 4 m long, 2 m apart in plan, each with a duct (a solid box, 300 wide, 200 high) at: resting flat on top
 * (a touch), sunk 20 mm into it (an overlap), lifted 5 mm clear (nothing) and sharing only an edge (nothing). Millimetres.
 */
export function clashTouchIfc() {
  const L = []; let n = 0;
  const line = (s) => { n++; L.push('#' + n + '=' + s + ';'); return '#' + n; };
  const num = (v) => (Number.isInteger(v) ? v + '.' : String(v));
  const list = (a) => '(' + a.join(',') + ')';
  const g = (k) => "'" + ('2mwTouch' + String(k).padStart(14, '0')).slice(0, 22) + "'";
  const pt = (...v) => line('IFCCARTESIANPOINT(' + list(v.map(num)) + ')');
  const dir = (...v) => line('IFCDIRECTION(' + list(v.map(num)) + ')');
  const ax3 = (x = 0, y = 0, z = 0) => line('IFCAXIS2PLACEMENT3D(' + pt(x, y, z) + ',' + dir(0, 0, 1) + ',' + dir(1, 0, 0) + ')');
  const place = (rel, x = 0, y = 0, z = 0) => line('IFCLOCALPLACEMENT(' + (rel || '$') + ',' + ax3(x, y, z) + ')');
  const oh = line('IFCOWNERHISTORY($,$,$,.NOCHANGE.,$,$,$,0)');
  const units = line('IFCUNITASSIGNMENT(' + list([line('IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.)'), line('IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.)'),
    line('IFCSIUNIT(*,.VOLUMEUNIT.,$,.CUBIC_METRE.)'), line('IFCSIUNIT(*,.PLANEANGLEUNIT.,$,.RADIAN.)')]) + ')');
  const ctx = line("IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05," + ax3() + ',$)');
  const body = line("IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Body','Model',*,*,*,*," + ctx + ',$,.MODEL_VIEW.,$)');
  const project = line('IFCPROJECT(' + g(1) + ',' + oh + ",'Touch sample',$,$,$,$," + list([ctx]) + ',' + units + ')');
  const sitePl = place(null);
  const site = line('IFCSITE(' + g(2) + ',' + oh + ",'Site',$,$," + sitePl + ',$,$,.ELEMENT.,$,$,$,$,$)');
  const bldPl = place(sitePl);
  const building = line('IFCBUILDING(' + g(3) + ',' + oh + ",'Building',$,$," + bldPl + ',$,$,.ELEMENT.,$,$,$)');
  const stPl = place(bldPl);
  const st = line('IFCBUILDINGSTOREY(' + g(4) + ',' + oh + ",'Level 1',$,$," + stPl + ',$,$,.ELEMENT.,0.)');
  line('IFCRELAGGREGATES(' + g(5) + ',' + oh + ',$,$,' + project + ',' + list([site]) + ')');
  line('IFCRELAGGREGATES(' + g(6) + ',' + oh + ',$,$,' + site + ',' + list([building]) + ')');
  line('IFCRELAGGREGATES(' + g(7) + ',' + oh + ',$,$,' + building + ',' + list([st]) + ')');
  const made = [];
  const box = (k, cls, name, x, y, z, len, w, h, tail) => {
    const prof = line('IFCRECTANGLEPROFILEDEF(.AREA.,$,' + line('IFCAXIS2PLACEMENT2D(' + pt(len / 2, w / 2) + ',' + dir(1, 0) + ')') + ',' + num(len) + ',' + num(w) + ')');
    const solid = line('IFCEXTRUDEDAREASOLID(' + prof + ',' + ax3() + ',' + dir(0, 0, 1) + ',' + num(h) + ')');
    const rep = line('IFCSHAPEREPRESENTATION(' + body + ",'Body','SweptSolid'," + list([solid]) + ')');
    const shape = line('IFCPRODUCTDEFINITIONSHAPE($,$,' + list([rep]) + ')');
    made.push(line(cls + '(' + g(k) + ',' + oh + ",'" + name + "',$,$," + place(stPl, x, y, z) + ',' + shape + ",'" + name + "'," + tail + ')'));
  };
  [['resting', 300, 0], ['sunk', 280, 0], ['lifted', 305, 0], ['edge', 300, 300]].forEach(([name, z, dy], i) => {
    box(10 + i, 'IFCBEAM', 'Beam ' + name, 0, i * 2000, 0, 4000, 300, 300, '.BEAM.');
    box(30 + i, 'IFCDUCTSEGMENT', 'Duct ' + name, 1000, i * 2000 + (dy || 20), z, 2000, 250, 200, '.RIGIDSEGMENT.');
  });
  line('IFCRELCONTAINEDINSPATIALSTRUCTURE(' + g(60) + ',' + oh + ',$,$,' + list(made) + ',' + st + ')');
  return 'ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION((\'ViewDefinition [CoordinationView]\'),\'2;1\');\nFILE_NAME(\'clash-touch.ifc\',\'2026-12-17T00:00:00\',(\'\'),(\'\'),\'\',\'\',\'\');\nFILE_SCHEMA((\'IFC4\'));\nENDSEC;\nDATA;\n'
    + L.join('\n') + '\nENDSEC;\nEND-ISO-10303-21;\n';
}

if (process.argv[1] === fileURLToPath(import.meta.url) && process.argv[2]) fs.writeFileSync(process.argv[2], clashSmallIfc());
