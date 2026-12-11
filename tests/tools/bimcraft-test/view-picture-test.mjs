#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** MW.572: view-picture.js, the parts that need no canvas. node tools/bimcraft-test/view-picture-test.mjs */
import * as V from '../../public_html/assets/apps/bimcraft/dev/view-picture.js';
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) pass++; else { fail++; console.log('FAIL ' + m + (d !== '' ? ' ' + JSON.stringify(d) : '')); } };
const throws = (f, re, m) => { try { f(); ok(false, m + ' (no throw)'); } catch (e) { ok(re.test(e.message), m, e.message); } };
ok(V.cleanMaxSize(undefined) === 1200 && V.cleanMaxSize(50) === 200 && V.cleanMaxSize(9999) === 1600 && V.cleanMaxSize('800') === 800, 'maxSize clamps');
ok(JSON.stringify(V.pictureSize(400, 200, 1000)) === '[1000,500]' && JSON.stringify(V.pictureSize(100, 400, 800)) === '[200,800]', 'long side is maxSize');
ok(JSON.stringify(V.pictureSize(0, 0, 500)) === '[500,500]', 'empty box');
ok(JSON.stringify(V.cleanRegion([5, 9, 1, 2])) === '{"x0":1,"y0":2,"x1":5,"y1":9}', 'region corners any order');
ok(V.cleanRegion(null) === null, 'no region');
throws(() => V.cleanRegion([1, 2, 3]), /four numbers/, 'region needs four');
throws(() => V.cleanRegion([1, 1, 1, 5]), /no area/, 'region area');
const bb = { x0: -500, y0: -500, x1: 9500, y1: 7500 }, box = [20, 30, 120, 110];   // 1:100
const s = V.modelToSheet(bb, box, 100, { x0: 0, y0: 0, x1: 1000, y1: 1000 });
ok(Math.abs(s.x0 - 25) < 1e-9 && Math.abs(s.y0 - 35) < 1e-9 && Math.abs(s.x1 - 35) < 1e-9, 'model to sheet', s);
const back = V.sheetToModel(bb, box, 100, s);
ok(Math.abs(back.x0) < 1e-9 && Math.abs(back.y1 - 1000) < 1e-9, 'round trip', back);
ok(V.clipBox({ x0: -9, y0: 0, x1: 5, y1: 5 }, { x0: 0, y0: 0, x1: 10, y1: 10 }).x0 === 0 && V.clipBox({ x0: 11, y0: 0, x1: 12, y1: 5 }, { x0: 0, y0: 0, x1: 10, y1: 10 }) === null, 'clip');
const svg = '<svg xmlns="x" viewBox="0 0 420 297" width="420mm" height="297mm"><rect/></svg>';
ok(V.cropSvg(svg, 297, { x0: 10, y0: 20, x1: 110, y1: 70 }, 800, 400).includes('viewBox="10 227 100 50" width="800" height="400"'), 'crop svg');
throws(() => V.cropSvg('<svg></svg>', 297, { x0: 0, y0: 0, x1: 1, y1: 1 }, 1, 1), /shape/, 'unknown svg');
const input = { plans: [{ ref: 'g1', title: 'Plan Level 1' }, { ref: 'g2', title: 'Plan Level 2' }], sections: [{ ref: 's1', title: 'Section A' }], elevations: [{ ref: 'north', title: 'North elevation' }, { ref: 'south', title: 'South elevation' }] };
const host = { levels: () => [{ name: 'Level 1', guid: 'g1' }, { name: 'Level 2', guid: 'g2' }], sections: () => [{ name: 'A', ref: 's1' }], sheets: () => [{ id: 'sheet-1', number: 'A-101', title: 'Ground floor' }] };
const names = V.viewNames(input, host);
ok(names.levels.length === 2 && names.sections[0].name === 'A' && names.sheets[0].name === 'A-101', 'names');
ok(V.resolveView({ level: 'level 1' }, names).entry.ref === 'g1', 'level any case');
ok(V.resolveView({ sheet: 'A-101' }, names).entry.ref === 'sheet-1' && V.resolveView({ sheet: 'ground' }, names).entry.ref === 'sheet-1', 'sheet by number or title');
ok(V.resolveView({ elevation: 'north' }, names).entry.ref === 'north', 'elevation by part');
ok(V.resolveView({}, names, 'g2').entry.ref === 'g2', 'on screen');
throws(() => V.resolveView({ level: 'Roof' }, names), /No level called "Roof"\. The levels that exist: Level 1, Level 2/, 'wrong name lists names');
throws(() => V.resolveView({ elevation: 'elevation' }, names), /No elevation/, 'ambiguous part is not a match');
throws(() => V.resolveView({ level: 'Level 1', sheet: 'A-101' }, names), /Name one view/, 'two views');
throws(() => V.resolveView(undefined, names, null), /No plan is on screen/, 'nothing on screen');
// the tools with a stub host
const defs = V.viewPictureTools({}, { ...host, input: () => input, opts: () => ({}), issues: () => [{ guid: 'i1', title: 'Crack', status: 'Open', viewpoints: [{ selection: ['gA'], snapshot: new Uint8Array([0x89, 0x50, 1, 2]) }, { selection: [] }] }] }, { toolResult: (c, st) => ({ c, st }) });
ok(defs.map((d) => d.name).join() === 'views_list,view_picture,issue_picture' && defs.every((d) => d.group === 'read' && d.untrusted), 'three read tools, untrusted');
const tool = (n) => defs.find((d) => d.name === n);
const r = await tool('issue_picture').run({ issue: 1 });
ok(r.c[0].type === 'image' && r.c[0].mimeType === 'image/png' && r.st.issue.title === 'Crack' && r.st.elements[0] === 'gA' && r.st.stored === true, 'issue picture', r.st);
const r2 = await tool('issue_picture').run({ issue: 'i1', view: 1 });
ok(r2.st.view.of === 2, 'by guid');
for (const [a, re] of [[{ issue: 7 }, /No issue 7\. Issues: 1 Crack \[i1\]/], [{ issue: 1, view: 2 }, /no stored snapshot/], [{ issue: 1, view: 3 }, /does not exist/]]) {
  try { await tool('issue_picture').run(a); ok(false, 'throws ' + JSON.stringify(a)); } catch (e) { ok(re.test(e.message), 'issue error ' + JSON.stringify(a), e.message); }
}
const vl = await tool('views_list').run({});
ok(vl.sheets[0].title === 'Ground floor' && vl.levels.length === 2, 'views_list');
try { await tool('view_picture').run({ view: { section: 'Z' } }); ok(false, 'section wrong name'); } catch (e) { ok(/No section called "Z"\. The sections that exist: A\./.test(e.message), 'wrong section sentence', e.message); }
console.log(fail ? 'FAILED ' + fail + ' of ' + (pass + fail) : 'ok ' + pass);
process.exit(fail ? 1 : 0);
