#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer messages. */
/**
 * capabilities.mjs — AC.21: studio_capabilities and cadcraft://capabilities on the hub (host.js createControlRelay, mounted beside the packs by
 * packs.mjs mountPacks through `more`). Built from what the apps' tools and the packs already declare. Needs studio/hub/channel.js (skipped without).
 *   node tools/mcp/test/capabilities.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const CHANNEL_JS = process.env.CADCRAFT_STUDIO ? path.join(process.env.CADCRAFT_STUDIO, 'hub/channel.js') : '/var/www/CADCRAFT/studio/hub/channel.js';
if (!fs.existsSync(CHANNEL_JS)) { console.log('capabilities: skipped (no ' + CHANNEL_JS + ')'); process.exit(0); }
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m, x === undefined ? '' : JSON.stringify(x).slice(0, 600)); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const imp = (p) => import(pathToFileURL(path.join(ROOT, p)).href);
const { openChannel } = await import(pathToFileURL(CHANNEL_JS).href);
const H = await imp('public_html/assets/scripts/host.js');
const { mountPacks } = await imp('tools/mcp/packs.mjs');
const { createLiveServer } = await imp('tools/mcp/live-server.mjs');
const { PACKS } = await imp('public_html/assets/scripts/skill-packs.js');

const obj = (p = {}, req = []) => ({ type: 'object', properties: p, required: req, additionalProperties: false });
const T = (name, group, description, extra = {}) => ({ name, group, title: name, description, run: async () => ({ ok: true }), ...extra });
const makeWindow = (app, id, tools, groups, info) => {
  const ch = openChannel({ app, id, storage: null });
  const host = H.createHost({ app, window: null, document: null, indexedDB: null, desktop: null });
  for (const t of tools) host.control.tool(t);
  host.control.configure({ enabled: true, groups, title: app === 'cadcraft' ? 'CadCraft' : 'BimCraft', channel: ch, document: () => 'plan.dwg', ...(info ? { info } : {}) });
  return { ch, host };
};
const cad = makeWindow('cadcraft', 'cadcraft-1', [
  T('objects_list', 'read', 'List the objects of the drawing, filtered and paged. Long second sentence that should not appear in the line.'),
  T('drawing_check', 'read', 'Check the drawing against rules.', { kind: 'check', after: [] }),
  T('layers_validate', 'read', 'Validate the layer names.'),
  T('command_run', 'edit', 'Run a command as typed.', { after: ['drawing_check'], preview: async () => ({}) }),
  T('drawing_save', 'save', 'Save the drawing.'),
  T('drawing_plot', 'export', 'Plot to PDF.'),
  T('addon_pool_pool_make', 'edit', 'Make a pool (add-on).', { preview: async () => ({}) }),
  T('addon_pool_pool_list', 'read', 'List pools (add-on).'),
], ['read', 'edit', 'save', 'export'], () => ({ units: 'millimetres', objects: 12 }));
const bim = makeWindow('bimcraft', 'bimcraft-1', [T('walls_list', 'read', 'Walls of the model.'), T('pipes_check', 'read', 'Check pipes.')], ['read']);
const hubCh = openChannel({ app: 'studio', id: 'studio-hub', storage: null });
const relay = H.createControlRelay({ channel: hubCh, packs: PACKS, mount: (d, o) => mountPacks(d, { packs: PACKS, enabled: o.enabled, more: o.more }) });
const srv = createLiveServer({ port: 0, forward: (m, s) => relay.handle(m, s) });
const { url, token } = await srv.start();
await sleep(250);

const META = { 'io.modelcontextprotocol/protocolVersion': '2026-07-28', 'io.modelcontextprotocol/clientCapabilities': {}, 'io.modelcontextprotocol/clientInfo': { name: 'test', version: '1' } };
let n = 0;
const rpc = async (method, params = {}) => {
  const h = { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', Accept: 'application/json', 'MCP-Protocol-Version': '2026-07-28', 'Mcp-Method': method };
  if (method === 'tools/call') h['Mcp-Name'] = params.name;
  if (method === 'resources/read') h['Mcp-Name'] = params.uri;
  const r = await fetch(url, { method: 'POST', headers: h, body: JSON.stringify({ jsonrpc: '2.0', id: ++n, method, params: { ...params, _meta: META } }) });
  return { status: r.status, body: await r.json() };
};
const cap = async (args = {}) => (await rpc('tools/call', { name: 'studio_capabilities', arguments: args })).body.result;

// the tool is on the list, a read tool, and the instructions say to call it first
let r = await rpc('tools/list');
const def = r.body.result.tools.find((t) => t.name === 'studio_capabilities');
ok(def && def._meta['com.getcadcraft/tool'].group === 'read' && def.annotations.readOnlyHint === true, 'studio_capabilities is listed, a read tool', def);
const ini = await (await fetch(url, { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'legacy' } } }) })).json();
ok(/Call studio_capabilities first/.test(ini.result.instructions) && ini.result.capabilities.resources, 'the instructions tell an assistant to call it first; resources are announced', ini.result.instructions);

// the summary
let res = await cap();
let sc = res.structuredContent;
ok(!res.isError && sc.apps.length === 2 && sc.apps.map((a) => a.key).join() === 'cad,bim' && sc.apps[0].title === 'CadCraft', 'without app: every open app that takes assistants, summarised', sc.apps && sc.apps.map((a) => a.app));
const sc0 = sc.apps[0];
ok(sc0.allowed.join() === 'read,edit,save,export' && sc0.units === 'millimetres' && sc0.toolCounts.read === 3 && sc0.toolCounts.edit === 1 && sc0.toolCounts.save === 1 && sc0.toolCounts.export === 1, 'allowed levels, units from the app, tool counts per group (add-on tools counted apart)', sc0);
ok(sc0.checks.includes('cad_drawing_check') && sc0.checks.includes('cad_layers_validate') && !sc0.checks.includes('cad_objects_list'), 'checks: the declared one and the one named like a check', sc0.checks);
ok(sc0.addons.length === 1 && sc0.addons[0].id === 'pool' && sc0.addons[0].tools === 2, 'an add-on\'s tools are listed under the add-on, not among the app\'s', sc0.addons);
ok(!sc0.tools && sc.next[0] && sc.resource === 'cadcraft://capabilities', 'the summary carries no tool lines and says how to ask for them');
ok(sc.notOpen === undefined || !sc.notOpen.some((a) => a.app === 'cadcraft'), 'an app that is open is not in notOpen');
const sc1 = sc.apps[1];
ok(sc1.allowed.join() === 'read' && sc1.units === undefined && sc1.checks.join() === 'bim_pipes_check', 'an app that cannot say its units says nothing; its check is found', sc1);
ok(sc0.packs.length >= 1 && sc0.packs.every((p) => PACKS.find((x) => x.id === p.id).app === 'cadcraft') && sc1.packs.every((p) => PACKS.find((x) => x.id === p.id).app === 'bimcraft'), 'each app lists its own packs and workflows (from the packs themselves)', { cad: sc0.packs.map((p) => p.id), bim: sc1.packs.map((p) => p.id) });
ok(sc.notOpen.some((a) => a.app === 'modelcraft' && a.open === false), 'apps that are not open are named, in one line each');

// one app, by key or by name
res = await cap({ app: 'cad' });
sc = res.structuredContent;
const one = sc.apps[0];
ok(sc.apps.length === 1 && one.app === 'cadcraft' && one.tools.read.find((t) => t.name === 'cad_objects_list').does === 'List the objects of the drawing, filtered and paged.', 'with app: its tools grouped, one line each (first sentence, no permission note)', one.tools.read[0]);
ok(one.tools.edit[0].name === 'cad_command_run' && one.tools.save[0].name === 'cad_drawing_save' && one.tools.export[0].name === 'cad_drawing_plot' && !one.tools.edit.some((t) => /pool/.test(t.name)), 'edit, save and export tools in their groups; add-on tools apart');
ok(one.addons[0].tools.map((t) => t.name).sort().join() === 'cad_addon_pool_pool_list,cad_addon_pool_pool_make' && one.addons[0].tools.find((t) => /make/.test(t.name)).group === 'edit', 'the add-on\'s tools with their group', one.addons);
ok(one.goesTogether.some((x) => /preview: true/.test(x.rule || '')) && one.goesTogether.some((x) => x.after === 'cad_command_run' && x.run.join() === 'cad_drawing_check') && one.goesTogether.some((x) => /run a check/.test(x.rule || '') && x.run.includes('cad_drawing_check')), 'what goes together: preview first, a tool\'s own "after", checks after an edit', one.goesTogether);
ok(one.packs[0].workflows.length > 0 && one.packs[0].workflows[0].prompt.includes('.'), 'workflows name their prompt', one.packs[0]);
res = await cap({ app: 'cadcraft' });
ok(res.structuredContent.apps[0].app === 'cadcraft', 'the app name works as well as its key');
res = await cap({ app: 'nonsense' });
ok(res.isError && res.structuredContent.error.code === 'invalid_argument' && /one of/.test(res.content[0].text), 'an unknown app is refused with the list', res.structuredContent);
res = await cap({ app: 'model' });
ok(!res.isError && res.structuredContent.apps.length === 0 && res.structuredContent.notOpen[0].app === 'modelcraft', 'an app that is not open: empty, named in notOpen');
// an app that does not take assistants anymore leaves the answer
bim.host.control.configure({ enabled: false });
await sleep(100);
res = await cap();
ok(res.structuredContent.apps.length === 1 && res.structuredContent.notOpen.some((a) => a.app === 'bimcraft' && a.open === true && a.assistants === false), 'an app that stopped taking assistants is in notOpen, with open: true, assistants: false', res.structuredContent.notOpen);
bim.host.control.configure({ enabled: true });
await sleep(100);

// the resource
r = await rpc('resources/list');
ok(r.body.result.resources.some((x) => x.uri === 'cadcraft://capabilities' && x.mimeType === 'application/json') && r.body.result.resources.some((x) => x.uri === 'cadcraft://packs/index'), 'resources/list: the capabilities beside the packs', r.body.result.resources.map((x) => x.uri));
r = await rpc('resources/read', { uri: 'cadcraft://capabilities' });
const doc = JSON.parse(r.body.result.contents[0].text);
ok(doc.apps.length === 2 && doc.apps[0].key === 'cad' && doc.resource === 'cadcraft://capabilities', 'resources/read gives the same summary', doc.apps && doc.apps.length);
r = await rpc('resources/read', { uri: 'cadcraft://nope' });
ok(r.body.error && r.body.error.code === -32602, 'an unknown resource is still -32602');

// size: an app with hundreds of tools, long descriptions: still under the limit, with fewer words
const many = [];
for (let i = 0; i < 700; i++) many.push(T('thing_' + i + '_do', i % 5 === 0 ? 'edit' : 'read', 'Does the number ' + i + ' thing with the long description that goes on and on to fill up space in the answer, ' + 'x'.repeat(100) + '.'));
const big = makeWindow('civilcraft', 'civilcraft-1', many, ['read', 'edit']);
await sleep(150);
res = await cap({ app: 'civil' });
const bytes = JSON.stringify(res.structuredContent, null, 1).length;
ok(!res.isError && bytes < 64 * 1024 && res.structuredContent.apps[0].tools.read.length === 560 && res.structuredContent.apps[0].tools.edit.length === 140, 'one app with 700 tools fits under the limit (' + bytes + ' bytes), every tool still named', { bytes, isError: res.isError });
res = await cap();
ok(!res.isError && JSON.stringify(res.structuredContent).length < 64 * 1024, 'the summary of everything fits too');
big.ch.close();

// an app window from before the list carried its group: the group is read from the description
{
  const old = openChannel({ app: 'markupcraft', id: 'markupcraft-1', storage: null });
  const defs = [{ name: 'markups_list', description: 'Markups. (Permission: read.)', inputSchema: obj(), annotations: { readOnlyHint: true } }, { name: 'markups_export', description: 'Export them. (Permission: export.)', inputSchema: obj(), annotations: { readOnlyHint: false } }];
  const status = (to) => old.post('control.status', { app: 'markupcraft', title: 'MarkupCraft', enabled: true, groups: ['read', 'export'], tools: 2, focusedAt: 1, document: 'a.pdf' }, to);
  old.on('control.who', (d, env) => status(env.from));
  old.on('control.request', (d, env) => old.post('control.response', { rid: d.rid, answer: { jsonrpc: '2.0', id: d.message.id, result: d.message.method === 'tools/list' ? { tools: defs } : {} } }, env.from));
  status();
  await sleep(200);
  res = await cap({ app: 'markup' });
  const m = res.structuredContent.apps[0];
  ok(m && m.tools.read[0].name === 'markup_markups_list' && m.tools.export[0].name === 'markup_markups_export', 'an older window (no _meta): the group comes from its "(Permission: …)" note', m && m.tools);
  old.close();
}

await srv.close();
relay.close();
cad.ch.close(); bim.ch.close();
console.log(`\ncapabilities: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
