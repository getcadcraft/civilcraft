#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * apps.mjs — MW.1614: the plan and drawing views over stdio; MW.1650: the 3D model view. `node tools/mcp/test/apps.mjs` (bin/test-agents.mjs --only=apps).
 */
import fs from 'node:fs';
import path from 'node:path';
import { startServer } from './apps-host.mjs';
import { fixtures } from './apps-fixtures.mjs';
import { MAX_RESULT_BYTES } from '../core.mjs';

let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d).slice(0, 500) + ')' : '')); } };
const DIR = fixtures();
const servers = [];
try {
  const a = await startServer(DIR); servers.push(a);
  ok(a.init.capabilities.extensions['io.modelcontextprotocol/ui'].mimeTypes[0] === 'text/html;profile=mcp-app' && !!a.init.capabilities.resources, 'the server says it has views and resources', a.init.capabilities);

  const tools = (await a.request('tools/list', {})).result.tools;
  const t = (n) => tools.find((x) => x.name === n);
  ok(t('plan_show')._meta.ui.resourceUri === 'ui://cadcraft/plan-viewer.html' && t('drawing_show')._meta.ui.resourceUri === 'ui://cadcraft/drawing-viewer.html', 'tools/list: plan_show and drawing_show name their view');
  ok(JSON.stringify(t('view_data')._meta.ui.visibility) === '["app"]' && t('plan_show').annotations.readOnlyHint, 'view_data is for the view only; showing only reads');

  const list = (await a.request('resources/list', {})).result.resources.filter((r) => r.uri.startsWith('ui://'));
  ok(list.length === 3 && list.every((r) => r.mimeType === 'text/html;profile=mcp-app' && r._meta.ui.csp.connectDomains.length === 0), 'resources/list: the three pages, with a policy of no outside address', list);
  for (const r of list) {
    const c = (await a.request('resources/read', { uri: r.uri })).result.contents[0];
    const bare = c.text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[\s;{}(),])\/\/[^\n]*/g, '$1');
    const found = bare.match(/.{0,30}(https?:|wss?:|["'`(=]\s*\/\/|WebAssembly|\bimport\s*\(|\beval\s*\().{0,30}/g);
    ok(c.mimeType === r.mimeType && c.text.startsWith('<!DOCTYPE html>') && !found, r.uri + ' is read, ' + c.text.length + ' bytes, no outside address', found);
  }

  const call = async (s, name, args) => (await s.request('tools/call', { name, arguments: args })).result;
  const r = await call(a, 'plan_show', { file: 'house.ifc' });
  const d = r.structuredContent;
  ok(!r.isError && d.levels.length === 2 && d.levels[0].name === 'Level 1' && d.levels[0].height === 2800 && d.level === 'Level 1', 'plan_show: the levels, the lowest with rooms', d && d.levels);
  // the model's own room areas, computed apart from the tool
  const { IfcSession } = await import('../../cli/headless/ifc.mjs');
  const { load } = await import('../../cli/headless/apps.mjs');
  const ops = await load('bimcraft', 'model-ops.js');
  const s = await IfcSession.open(fs.readFileSync(path.join(DIR, 'house.ifc')), 'house.ifc');
  const ed = await s.editor();
  const own = ops.loopsOf(ed, ops.snapshotModel(ed).levels[0].id).rooms.map((x) => x.area / 1e6).sort((x, y) => x - y);
  const got = d.rooms.map((x) => x.area).sort((x, y) => x - y);
  ok(got.length === 5 && got.every((v, i) => Math.abs(v - own[i]) < 0.01) && d.rooms[0].number === '101' && d.rooms[0].name === 'Room 1', 'plan_show: 5 rooms, areas within 0.01 m² of the model\'s', [got, own]);
  ok(r.content[0].type === 'text' && /Level 1/.test(r.content[0].text) && /101 Room 1 46\.76 m²/.test(r.content[0].text) && /Doors: 7\. Windows: 9\./.test(r.content[0].text), 'plan_show: the summary', r.content[0].text);
  const png = Buffer.from(r.content[1].data, 'base64');
  ok(r.content[1].mimeType === 'image/png' && png.readUInt32BE(0) === 0x89504e47, 'plan_show: a PNG (' + png.readUInt32BE(16) + ' x ' + png.readUInt32BE(20) + ', ' + png.length + ' bytes)');
  ok(JSON.stringify(d).length < MAX_RESULT_BYTES && r._meta.ui.resourceUri === 'ui://cadcraft/plan-viewer.html', 'plan_show: ' + JSON.stringify(d).length + ' bytes of data, under the limit; _meta names the view');

  const second = await call(a, 'view_data', { token: d.view, what: { level: 'Level 2' } });
  ok(!second.isError && second.structuredContent.level === 'Level 2', 'view_data: the second level', second.content);
  const bad = await call(a, 'view_data', { token: '0'.repeat(32), what: {} });
  ok(bad.isError && /no longer known/.test(bad.content[0].text), 'view_data: a made-up token is refused');
  const nolevel = await call(a, 'plan_show', { file: 'house.ifc', level: 'Roof garden' });
  ok(nolevel.isError && /Level 1, 2 Level 2/.test(nolevel.content[0].text), 'plan_show: an unknown level is refused, naming them', nolevel.content);
  const out = await call(a, 'plan_show', { file: '/etc/hostname' });
  ok(out.isError, 'plan_show: a file outside the folders is refused');

  const dr = await call(a, 'drawing_show', { file: 'three.dxf', layers: ['Walls', 'Doors'] });
  const dd = dr.structuredContent;
  ok(!dr.isError && JSON.stringify(dd.layers) === '["Walls","Doors","Notes"]' && JSON.stringify(dd.off) === '[2]' && dd.extents.width === 6000 && dd.extents.height === 4000, 'drawing_show: three layers, extents, the layers asked for start ticked', dr.content);
  ok(/Layers: Walls, Doors, Notes\./.test(dr.content[0].text) && dr.content[1].mimeType === 'image/png' && dr._meta.ui.resourceUri === 'ui://cadcraft/drawing-viewer.html' && JSON.stringify(dd).length < MAX_RESULT_BYTES, 'drawing_show: summary, picture, view, ' + JSON.stringify(dd).length + ' bytes');

  const b = await startServer(DIR, { capabilities: {} }); servers.push(b);
  for (const [name, args, ui] of [['plan_show', { file: 'house.ifc' }, r], ['drawing_show', { file: 'three.dxf' }, dr]]) {
    const n = await call(b, name, args);
    ok(!n.isError && JSON.stringify(n.content) === JSON.stringify(ui.content) && !(n._meta && n._meta.ui) && !n.structuredContent.view && !n.structuredContent.g, name + ': a client with no views gets the same content, no drawing data, no view', n.content && n.content[0]);
  }

  // ---------------- MW.1650: the model in 3D
  const uiTool = t('model_show');
  ok(uiTool && uiTool._meta.ui.resourceUri === 'ui://cadcraft/model-viewer.html' && uiTool.title === 'Show a model in 3D' && uiTool.annotations.readOnlyHint, 'tools/list: model_show names its view and only reads', uiTool);
  const mr = await call(a, 'model_show', { file: 'house.ifc' });
  const md = mr.structuredContent;
  ok(!mr.isError && md.kind === 'model' && mr._meta.ui.resourceUri === 'ui://cadcraft/model-viewer.html' && JSON.stringify(md).length < MAX_RESULT_BYTES && md.simplified === 0, 'model_show: data under the limit, nothing simplified', mr.content);
  const png3 = Buffer.from(mr.content[1].data, 'base64');
  ok(mr.content[1].mimeType === 'image/png' && png3.readUInt32BE(0) === 0x89504e47, 'model_show: a PNG (' + png3.readUInt32BE(16) + ' x ' + png3.readUInt32BE(20) + ')');
  const records = [...md.g];
  for (let i = 1; i < md.tiles; i++) { const part = await call(a, 'view_data', { token: md.view, what: { tile: i } }); records.push(...part.structuredContent.g); }
  const { meshModel } = await import('../../cli/headless/ifc-mesh.mjs');
  const { PALETTE } = await import('../../cli/headless/ifc-raster.mjs');
  const V = await import('../views.mjs');
  const mesh = await meshModel(s);
  const solid = mesh.triangles.filter((x) => !/^Ifc(Space|OpeningElement)$/i.test(x.cls));
  const cell = (id, x, y, z) => id + ':' + x + ',' + y + ',' + z;
  const have = new Map();
  for (const rec of records) for (let i = 0; i < rec.p.length; i += 3) have.set(cell(rec.i, rec.p[i], rec.p[i + 1], rec.p[i + 2]), 1);
  let lost = 0, corners = 0;
  for (const x of solid) for (let i = 0; i < x.tri.length; i += 3) {
    const q = [0, 1, 2].map((c) => (x.tri[i + c] - md.origin[c]) * 1000);
    let found = false;
    for (let n = 0; n < 8 && !found; n++) { const at = q.map((v, c) => ((n >> c) & 1 ? Math.ceil(v) : Math.floor(v))); found = have.has(cell(x.id, ...at)) && Math.hypot(...at.map((v, c) => v - q[c])) <= 1; }
    corners++; if (!found) lost++;
  }
  const ids = new Set(records.map((x) => x.i));
  ok(md.tiles > 1 && solid.every((x) => ids.has(x.id)) && ids.size === solid.length && lost === 0, 'model_show: the ' + md.tiles + ' parts give every element of meshModel back (' + ids.size + '), each of ' + corners + ' corners within 1 mm', [lost, ids.size, solid.length]);
  const lvOf = (x) => { const i = mesh.M.storeys.findIndex((l) => l.id === x.storey); return i < 0 ? '' : mesh.M.storeys[i].name; };
  const kindOfTest = (x) => (/Roof/.test(x.cls) || (x.cls === 'IfcSlab' && s.attrText(x.id, 'PredefinedType') === 'ROOF') ? 'Roofs' : /^IfcWall/.test(x.cls) ? 'Walls' : x.cls === 'IfcSlab' ? 'Floors' : x.cls === 'IfcDoor' ? 'Doors' : x.cls === 'IfcWindow' ? 'Windows' : 'Other');
  const wrong = solid.filter((x) => records.filter((rec) => rec.i === x.id).some((rec) => md.levels[rec.l].name !== lvOf(x) || md.kinds[rec.k] !== kindOfTest(x)));
  ok(!wrong.length, 'model_show: each element has its level and kind', wrong.map((x) => x.cls));
  const counted = {};
  for (const x of solid) counted[kindOfTest(x)] = (counted[kindOfTest(x)] || 0) + 1;
  const said = Object.fromEntries([...mr.content[0].text.match(/Elements: ([^(]*)/)[1].matchAll(/(\w+) (\d+)/g)].map((m) => [m[1], +m[2]]));
  ok(Object.keys(counted).length === Object.keys(said).length && Object.entries(counted).every(([k, v]) => said[k] === v) && /2 levels \(Level 1, Level 2\)/.test(mr.content[0].text) && /Size: [\d.]+ x [\d.]+ m in plan, [\d.]+ m high/.test(mr.content[0].text), 'model_show: the summary has the levels, the model\'s counts per kind and its size', [said, counted]);
  ok(records.some((x) => x.r[3] < 250), 'model_show: the glass of windows keeps its see-through color');

  const elements = V.modelElements(mesh, PALETTE);
  for (const e of elements) Object.assign(e, { l: Math.max(0, mesh.M.storeys.findIndex((l) => l.id === e.storey)), k: 8, n: '', c: e.cls });
  const headT = { v: 1, kind: 'model', elements: solid.length };
  const small = V.modelParts(headT, elements, md.origin, { maxTiles: 3 });
  const smallRecs = small.tiles.flatMap((x) => x.g), boxes = new Set(smallRecs.filter((x) => x.b).map((x) => x.i));
  ok(small.tiles.length <= 3 && small.simplified > 0 && small.simplified === boxes.size && small.first.simplified === small.simplified && new Set(smallRecs.map((x) => x.i)).size === solid.length, 'a small limit of parts sends ' + small.simplified + ' elements as boxes, says so, and loses none', [small.tiles.length, small.simplified, boxes.size]);
  const chopped = V.modelParts(headT, elements, md.origin, { maxTiles: 400, budget: 12000 });
  ok(chopped.simplified === 0 && chopped.tiles.every((x) => JSON.stringify(x).length < 12000), 'a very detailed element is cut into pieces that each fit a part (' + chopped.tiles.length + ' parts)');
  ok(V.modelParts(headT, elements, md.origin, { maxTiles: 1, budget: 3000 }).tooLarge === true, 'when even boxes do not fit, it says so');

  const some = await call(a, 'model_show', { file: 'house.ifc', levels: [2], kinds: ['walls', 'Roofs'], view: 'top' });
  ok(JSON.stringify(some.structuredContent.startLevels) === '[1]' && JSON.stringify(some.structuredContent.startKinds) === '[0,2]' && some.structuredContent.start === 'top', 'levels, kinds and view set what starts shown', some.content);
  const nokind = await call(a, 'model_show', { file: 'house.ifc', kinds: ['Sofas'] });
  ok(nokind.isError && /Walls, Floors, Roofs/.test(nokind.content[0].text), 'an unknown kind is refused, naming them', nokind.content);
  const plain3 = await call(b, 'model_show', { file: 'house.ifc' });
  ok(!plain3.isError && JSON.stringify(plain3.content) === JSON.stringify(mr.content) && !(plain3._meta && plain3._meta.ui) && !plain3.structuredContent.view && !plain3.structuredContent.g, 'model_show: a client with no views gets the same content, no model data, no view', plain3.content && plain3.content[0]);
} finally { for (const s of servers) s.close(); fs.rmSync(DIR, { recursive: true, force: true }); }
console.log('\napps: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
