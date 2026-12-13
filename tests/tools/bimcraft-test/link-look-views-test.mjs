/* SPDX-License-Identifier: Apache-2.0 */
/** link-look-views-test.mjs: MW.622: a linked model's look in a section or elevation (linkViewGroups), on its sheet (viewItems), and on layers of its own in DXF
 *  (a plan, an elevation and a section).   node bin/test-bimcraft.mjs --linkviews */
import path from 'node:path';

export async function linkViewsMode({ APP }) {
  let bad = 0;
  const ok = (c, m, d = '') => { if (!c) bad++; console.log((c ? '  ok   ' : '  FAIL ') + m + (!c && d !== '' ? ' (' + JSON.stringify(d).slice(0, 300) + ')' : '')); };
  const imp = (f) => import(path.join(APP, f));
  const LL = await imp('link-look.js'), RS = await imp('res-sheets.js'), PC = await imp('plan-cad.js');
  const link = { id: 'link-1', name: 'Structure.ifc' };
  const classOf = new Map([[10, 'IfcWall'], [11, 'IfcBeam'], [12, 'IfcDoor']]);
  const view = { lines: [[0, 0, 1000, 0, 10], [0, 500, 1000, 500, 11], [-500, 0, 500, 0, 12], [5000, 5000, 6000, 5000, 10]], cuts: [{ key: 10, cls: 'IfcWall', loops: [[[0, 0], [100, 0], [100, 300], [0, 300]]] }], bounds: { x0: -100, y0: -100, x1: 1500, y1: 1000 } };
  const g = (look) => LL.linkViewGroups(link, LL.cleanLook(look), view, { classOf, keyBase: 0, bounds: view.bounds });

  console.log('== the groups by look');
  const asis = g({ style: 'asis' });
  ok(asis.lines.length === 1 && asis.lines[0].lines.length === 3 && asis.cuts.length === 1, 'as is, line weights of the model: one group; a line outside the view box is left out, one is cut to it', asis.lines.map((x) => x.lines.length));
  ok(asis.lines[0].lines[2][0] === -100 && asis.lines[0].lines[2][2] === 500, 'a line that runs past the box edge is cut to it');
  const pale = g({ style: 'pale' });
  ok(pale.lines[0].pale === true && pale.cuts[0].pale === true && pale.lines[0].color, 'pale: groups marked pale, with a pale color');
  const color = g({ style: 'color', color: '#ff0000' });
  ok(color.lines[0].color === '#ff0000' && color.cuts[0].color === '#ff0000', 'one color: every group has it');
  const pen = g({ style: 'pen', color: '#0000ff', pen: 0.7 });
  ok(pen.lines[0].mm === 0.7 && pen.cuts[0].mm === 0.7 && pen.lines[0].color === '#0000ff', 'one pen: the weight and color of the pen');
  const table = g({ style: 'asis', weights: 'table', table: { wall: { cut: 0.5, view: 0.25 }, column: { cut: 0.4, view: 0.2 } } });
  const wallLines = table.lines.find((x) => x.kind === 'wall'), colLines = table.lines.find((x) => x.kind === 'column'), doorLines = table.lines.find((x) => x.kind === 'door');
  ok(wallLines.mm === 0.25 && colLines.mm === 0.2 && doorLines.mm === null, 'weights by kind: walls 0.25 seen, beams (column kind) 0.2, doors the model\'s own', [wallLines.mm, colLines.mm, doorLines.mm]);
  ok(table.cuts[0].kind === 'wall' && table.cuts[0].mm === 0.5, 'the cut outline of a wall takes the wall\'s cut weight');
  const hidden = g({ show: false });
  ok(hidden.lines.length === 0 && hidden.cuts.length === 0, 'hidden: nothing drawn');

  console.log('== the sheet');
  const sheetView = { ...view, linkLines: table.lines, linkCuts: table.cuts };
  const items = RS.viewItems(sheetView, (p) => p, 0.02);
  const lines = items.filter((i) => i.t === 'line');
  ok(lines.some((i) => i.w === 0.25) && lines.some((i) => i.w === 0.5 && i.pts.length === 5), 'viewItems draws the link\'s lines at the table weights and its cut as an outline (not filled)');
  const palev = RS.viewItems({ ...view, linkLines: pale.lines, linkCuts: pale.cuts }, (p) => p, 0.02).filter((i) => i.t === 'line' && i.g === 0.7);
  ok(palev.length >= 4, 'a pale link is drawn thin and grey on the sheet (' + palev.length + ' lines)');
  const col = RS.viewItems({ ...view, linkLines: color.lines, linkCuts: color.cuts }, (p) => p, 0.02).filter((i) => i.color === '#ff0000');
  ok(col.length >= 4, 'a one-color link is drawn in that color');

  console.log('== DXF layers');
  ok(LL.linkLayerName('Structure.ifc', 'wall') === 'LINK-STRUCTURE-WALL' && LL.linkLayerName('Our model (v2).ifc', 'other') === 'LINK-OUR-MODEL-V2-OTHER', 'layer names: LINK-<NAME>-<KIND>', [LL.linkLayerName('Our model (v2).ifc', 'other')]);
  const input = { plans: [], elevations: [{ ref: 'north', title: 'North', view: { ...sheetView, scale: 50 } }], sections: [{ ref: 's', title: 'Section A', view: { ...sheetView, scale: 50 } }] };
  const dxf = new TextDecoder().decode(PC.cadFile(PC.setCad(input, { units: 'mm' }), 'dxf').bytes);
  ok(/LINK-STRUCTURE-WALL/.test(dxf) && /LINK-STRUCTURE-COLUMN/.test(dxf) && /LINK-STRUCTURE-DOOR/.test(dxf), 'the DXF of an elevation and a section has a layer for each kind of the link');
  const n = dxf.split('LINK-STRUCTURE-WALL').length - 1;
  ok(n >= 3, 'the layer is in the layer table and on the entities of both views (' + n + ' mentions)');
  const plan = PC.planCad({ walls: [], below: [{ key: -2, segs: [0, 0, 1000, 0], link: { name: 'Structure.ifc', kind: 'wall' }, ll: { pale: false, color: '#00aa00', mm: 0.6 } }, { key: -2, segs: [0, 100, 1000, 100] }], symbols: [], cut: [] }, { units: 'mm' });
  const pdxf = new TextDecoder().decode(PC.cadFile(plan, 'dxf').bytes);
  ok(/LINK-STRUCTURE-WALL/.test(pdxf) && /A-BELOW/.test(pdxf), 'a plan puts the link on its own layer; what is ours stays on A-BELOW');
  console.log(bad ? 'FAILED ' + bad : 'all ok');
  return bad ? 1 : 0;
}
