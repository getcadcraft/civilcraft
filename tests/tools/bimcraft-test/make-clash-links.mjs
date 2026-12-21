#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * make-clash-links.mjs: writes two tiny IFC4 models we own for the linked-sets clash test (MW.1122). Millimetres, plain STEP text.
 *   ownIfc():  a floor slab (0..4000 x 0..4000, 300 thick), a pump (3500..4500 x 1000..2000, 1000 high: stands 500 mm inside the slab's edge)
 *              and a room.
 *   linkIfc(): a floor slab next to it (4000..8000 x 0..4000, 300 thick: the pump stands 500 mm into it too), a roof and a ceiling covering
 *              high above (clear of the pump), and a room.
 *   import { ownIfc, linkIfc } from './make-clash-links.mjs'     or     node make-clash-links.mjs <own.ifc> <link.ifc>
 */
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

function build(title, tag, parts) {
  const L = []; let n = 0;
  const line = (s) => { n++; L.push('#' + n + '=' + s + ';'); return '#' + n; };
  const num = (v) => (Number.isInteger(v) ? v + '.' : String(v));
  const list = (a) => '(' + a.join(',') + ')';
  const g = (k) => "'" + (tag + String(k).padStart(14, '0')).slice(0, 22) + "'";
  const pt = (...v) => line('IFCCARTESIANPOINT(' + list(v.map(num)) + ')');
  const dir = (...v) => line('IFCDIRECTION(' + list(v.map(num)) + ')');
  const ax3 = (x = 0, y = 0, z = 0) => line('IFCAXIS2PLACEMENT3D(' + pt(x, y, z) + ',' + dir(0, 0, 1) + ',' + dir(1, 0, 0) + ')');
  const place = (rel, x = 0, y = 0, z = 0) => line('IFCLOCALPLACEMENT(' + (rel || '$') + ',' + ax3(x, y, z) + ')');
  const oh = line('IFCOWNERHISTORY($,$,$,.NOCHANGE.,$,$,$,0)');
  const units = line('IFCUNITASSIGNMENT(' + list([line('IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.)'), line('IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.)'),
    line('IFCSIUNIT(*,.VOLUMEUNIT.,$,.CUBIC_METRE.)'), line('IFCSIUNIT(*,.PLANEANGLEUNIT.,$,.RADIAN.)')]) + ')');
  const ctx = line("IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05," + ax3() + ',$)');
  const body = line("IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Body','Model',*,*,*,*," + ctx + ',$,.MODEL_VIEW.,$)');
  const project = line('IFCPROJECT(' + g(1) + ',' + oh + ",'" + title + "',$,$,$,$," + list([ctx]) + ',' + units + ')');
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
  parts.forEach(([cls, name, x, y, z, dx, dy, dz, tail], i) => {
    const prof = line('IFCRECTANGLEPROFILEDEF(.AREA.,$,' + line('IFCAXIS2PLACEMENT2D(' + pt(dx / 2, dy / 2) + ',' + dir(1, 0) + ')') + ',' + num(dx) + ',' + num(dy) + ')');
    const solid = line('IFCEXTRUDEDAREASOLID(' + prof + ',' + ax3() + ',' + dir(0, 0, 1) + ',' + num(dz) + ')');
    const rep = line('IFCSHAPEREPRESENTATION(' + body + ",'Body','SweptSolid'," + list([solid]) + ')');
    const shape = line('IFCPRODUCTDEFINITIONSHAPE($,$,' + list([rep]) + ')');
    const head = cls + '(' + g(10 + i) + ',' + oh + ",'" + name + "',$,$," + place(stPl, x, y, z) + ',' + shape + ',';
    made.push(line(head + (cls === 'IFCSPACE' ? "'" + name + "'," + tail : "'" + name + "'," + tail) + ')'));
  });
  line('IFCRELCONTAINEDINSPATIALSTRUCTURE(' + g(60) + ',' + oh + ',$,$,' + list(made) + ',' + st + ')');
  return 'ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION((\'ViewDefinition [CoordinationView]\'),\'2;1\');\nFILE_NAME(\'' + tag + '.ifc\',\'2026-12-19T00:00:00\',(\'\'),(\'\'),\'\',\'\',\'\');\nFILE_SCHEMA((\'IFC4\'));\nENDSEC;\nDATA;\n'
    + L.join('\n') + '\nENDSEC;\nEND-ISO-10303-21;\n';
}

export const ownIfc = () => build('Own model', '2mwOwn', [
  ['IFCSLAB', 'Own slab', 0, 0, 0, 4000, 4000, 300, '.FLOOR.'],
  ['IFCPUMP', 'Pump', 3500, 1000, 0, 1000, 1000, 1000, '.NOTDEFINED.'],
  ['IFCSPACE', 'Own room', 0, 0, 0, 3000, 3000, 2500, '.ELEMENT.,.INTERNAL.,$'],
]);
export const linkIfc = () => build('Linked model', '2mwLnk', [
  ['IFCSLAB', 'Link slab', 4000, 0, 0, 4000, 4000, 300, '.FLOOR.'],
  ['IFCROOF', 'Link roof', 0, 0, 5000, 8000, 4000, 300, '.FLAT_ROOF.'],
  ['IFCCOVERING', 'Link ceiling', 0, 0, 4500, 8000, 4000, 100, '.CEILING.'],
  ['IFCSPACE', 'Link room', 4000, 0, 0, 3000, 3000, 2500, '.ELEMENT.,.INTERNAL.,$'],
]);

if (process.argv[1] === fileURLToPath(import.meta.url) && process.argv[3]) { fs.writeFileSync(process.argv[2], ownIfc()); fs.writeFileSync(process.argv[3], linkIfc()); }
