#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** MW.684: view-active.js without a browser. node tools/bimcraft-test/view-active-test.mjs */
import * as V from '../../public_html/assets/apps/bimcraft/dev/view-active.js';
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) pass++; else { fail++; console.log('FAIL ' + m + (d !== '' ? ' ' + JSON.stringify(d) : '')); } };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
// the model was loaded moved by (−10, 0, +20) m in the scene (Y up)
const C = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -10, 0, 20, 1];
const M = V.sceneToModel(I, C);
ok(eq(M.point([-10, 0, 20]), [0, 0, 0]), 'the model\'s origin', M.point([-10, 0, 20]));
ok(eq(M.point([-9, 3, 18]), [1000, 2000, 3000]), 'scene Y up → model Z up, mm', M.point([-9, 3, 18]));
ok(eq(M.direction([0, 1, 0]), [0, 0, 1]), 'up is model Z', M.direction([0, 1, 0]));

const v3 = (x, y, z) => ({ x, y, z });
const vis = { hidden: new Set(), isolated: null, ghost: false };
const viewer = { camera: { position: v3(-10, 5, 20), up: v3(0, 1, 0), fov: 45 }, controls: { target: v3(-9, 0, 20) }, section: null, vis, layers: new Map() };
const three = { viewer, matrix: I, coordination: C, keyBase: 0 };
const guidOf = (k) => 'G' + k;
let s = V.threeState(three, guidOf);
ok(eq(s.camera.eye, [0, 0, 5000]) && eq(s.camera.target, [1000, 0, 0]) && eq(s.camera.up, [0, 0, 1]) && s.camera.projection === 'perspective' && s.camera.fieldOfViewDeg === 45, 'camera', s.camera);
ok(!('hidden' in s) && !('isolated' in s) && !('sectionBox' in s), 'nothing hidden, isolated or cut');
vis.isolated = new Set([3, 4]); vis.hidden.add(9); vis.hidden.add(2 ** 26 + 1);
s = V.threeState(three, guidOf);
ok(eq(s.isolated, ['G3', 'G4']) && s.isolatedCount === 2 && s.others === 'hidden' && eq(s.hidden, ['G9']) && s.hiddenCount === 2, 'isolated and hidden (a linked model\'s key has no GlobalId)', s);
viewer.section = { axis: 'box', box: { min: [0, 0, 0], max: [1, 2, 3] } };
viewer.ifcPoint = (p) => v3(-10 + p[0], p[2], 20 - p[1]);
s = V.threeState(three, guidOf);
ok(eq(s.sectionBox, { min: [0, 0, 0], max: [1000, 2000, 3000] }), 'section box in model mm', s.sectionBox);
viewer.section = { axis: 'top', flip: false, plane: { normal: v3(0, -1, 0), constant: 2.5 } };
s = V.threeState(three, guidOf);
ok(eq(s.sectionPlane.point.map(Math.round), [10000, 20000, 2500]) || s.sectionPlane.point[2] === 2500, 'section plane height', s.sectionPlane);
ok(eq(s.sectionPlane.keepsSide, [0, 0, -1]), 'the side that stays', s.sectionPlane);

const host = {
  isOpen: () => true, plan: () => ({ on: true, layout: 'plan', levelId: 7, kind: 'plan', callout: null, evKey: null }),
  levels: () => [{ id: 7, name: 'Level 1', guid: 'L1', elevation: 0 }], info: () => ({ key: 'plan:L1', name: 'Level 1 floor plan' }),
  range: () => ({ cut: 1200, top: null, bottom: 0, depth: 50, hiddenClasses: new Set(), hiddenGuids: new Set() }), sheet: () => null,
  scales: () => [{ ratio: 50, label: '1:50' }], three: () => three, guidOf, levelName: () => null,
};
let a = V.activeView(host);
ok(a.kind === 'plan' && a.level.name === 'Level 1' && a.scale.ratio === null && a.viewRange.cut === 1200 && a.viewRange.top === null && !('beside3D' in a) && !('crop' in a), 'a plan', a);
host.levels = () => [{ id: 7, name: 'Level 1', guid: 'L1', elevation: 0, height: 3000 }];
ok(V.activeView(host).viewRange.top === 3000, 'a plan with no top of its own reaches the level height');
host.range = () => ({ cut: 1200, top: 2700, bottom: 0, depth: 0, scale: 50, crop: [0, 0, 5000, 4000], hiddenClasses: new Set(['IfcColumn']) });
host.plan = () => ({ on: true, layout: 'split', levelId: 7, kind: 'rcp' });
a = V.activeView(host);
ok(a.kind === 'ceiling plan' && a.scale.label === '1:50' && eq(a.crop, [0, 0, 5000, 4000]) && eq(a.hiddenClasses, ['IfcColumn']) && a.beside3D.camera, 'a ceiling plan in the split layout', a);
host.plan = () => ({ on: true, layout: '3d', levelId: 7, kind: 'plan' });
a = V.activeView(host);
ok(a.kind === '3D' && a.camera && a.isolated.length === 2, '3D layout', a);
host.plan = () => ({ on: false, layout: 'split' });
ok(V.activeView(host).kind === '3D', 'drawing off: the 3D view');
host.plan = () => ({ on: true, layout: 'plan', evKey: 'section:abc' }); host.info = () => ({ name: 'Section A', kind: 'section', settings: { scale: 100, detail: 'fine', crop: null } });
a = V.activeView(host);
ok(a.kind === 'section' && a.name === 'Section A' && a.scale.ratio === 100 && !('crop' in a), 'a section', a);
host.plan = () => ({ on: true, layout: 'plan', evKey: 'elevation:north' }); host.info = () => ({ name: 'North elevation', settings: { scale: 0 } });
ok(V.activeView(host).kind === 'elevation', 'an elevation');
host.sheet = () => ({ number: 'A-501', title: 'New sheet', paper: 'a3' });
a = V.activeView(host);
ok(a.kind === 'sheet' && a.name === 'A-501 New sheet' && a.paper === 'a3', 'the sheet editor', a);
host.isOpen = () => false;
ok(V.activeView(host) === null, 'no model');
const tool = V.viewActiveTool(host, { ToolError: class extends Error { constructor(code, m) { super(m); this.code = code; } } });
ok(tool.group === 'read' && tool.untrusted && await tool.run({}).then(() => false, (e) => e.code === 'not_open'), 'not_open');
console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
