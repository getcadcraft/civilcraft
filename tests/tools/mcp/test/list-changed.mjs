#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer messages. */
/**
 * list-changed.mjs — AC.20: the tool list updates by itself. The hub's fingerprint of its tool list (host.js createControlRelay: `toolsRevision`,
 * `onListChanged`, the light method `cadcraft/tools/revision`, `toolsRevision` in studio_apps_list) and the stdio bridge that watches it
 * (tools/mcp/bridge.mjs) and sends notifications/tools/list_changed only when the list really changed. Needs studio/hub/channel.js (skipped without).
 *   node tools/mcp/test/list-changed.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const CHANNEL_JS = process.env.CADCRAFT_STUDIO ? path.join(process.env.CADCRAFT_STUDIO, 'hub/channel.js') : '/var/www/CADCRAFT/studio/hub/channel.js';
if (!fs.existsSync(CHANNEL_JS)) { console.log('list-changed: skipped (no ' + CHANNEL_JS + ')'); process.exit(0); }
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m, x === undefined ? '' : JSON.stringify(x).slice(0, 500)); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const { openChannel } = await import(pathToFileURL(CHANNEL_JS).href);
const H = await import(pathToFileURL(path.join(ROOT, 'public_html/assets/scripts/host.js')).href);
const { createLiveServer } = await import(pathToFileURL(path.join(ROOT, 'tools/mcp/live-server.mjs')).href);
const { runBridge } = await import(pathToFileURL(path.join(ROOT, 'tools/mcp/bridge.mjs')).href);

const obj = (p = {}, req = []) => ({ type: 'object', properties: p, required: req, additionalProperties: false });
const tool = (name, group = 'read', extra = {}) => ({ name, group, title: name, description: 'Tool ' + name + '.', run: async () => ({ ok: true }), ...extra });
const makeWindow = (app, id, tools, groups = ['read', 'edit']) => {
  const ch = openChannel({ app, id, storage: null });
  const host = H.createHost({ app, window: null, document: null, indexedDB: null, desktop: null });
  for (const t of tools) host.control.tool(t);
  host.control.configure({ enabled: true, groups, title: app, channel: ch, document: () => 'plan.dwg' });
  return { ch, host };
};
const cad = makeWindow('cadcraft', 'cadcraft-1', [tool('objects_list'), tool('item_add', 'edit', { rollbackPreview: false, preview: async () => ({}) })]);
const hubCh = openChannel({ app: 'studio', id: 'studio-hub', storage: null });
const relay = H.createControlRelay({ channel: hubCh });
const srv = createLiveServer({ port: 0, forward: (m, s) => relay.handle(m, s) });
const { url, token } = await srv.start();
await sleep(200);

const META = { 'io.modelcontextprotocol/protocolVersion': '2026-07-28', 'io.modelcontextprotocol/clientCapabilities': {}, 'io.modelcontextprotocol/clientInfo': { name: 'test', version: '1' } };
let n = 0;
const rpc = async (method, params = {}) => {
  const h = { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', Accept: 'application/json', 'MCP-Protocol-Version': '2026-07-28', 'Mcp-Method': method };
  if (method === 'tools/call') h['Mcp-Name'] = params.name;
  const r = await fetch(url, { method: 'POST', headers: h, body: JSON.stringify({ jsonrpc: '2.0', id: ++n, method, params: { ...params, _meta: META } }) });
  return { status: r.status, body: await r.json() };
};

// ---- the fingerprint
const r0 = relay.toolsRevision();
ok(/^[0-9a-f]{16}$/.test(r0) && relay.toolsRevision() === r0, 'the fingerprint is stable while nothing changes', r0);
let viaMethod = await rpc('cadcraft/tools/revision');
ok(viaMethod.body.result && viaMethod.body.result.revision === r0, 'the light method answers it (no tools/list, no client noted)', viaMethod.body);
ok(!relay.clients().some((c) => c.name === 'unknown'), 'the light method does not add a client to "who connected"', relay.clients());
let viaApps = await rpc('tools/call', { name: 'studio_apps_list', arguments: {} });
ok(viaApps.body.result.structuredContent.toolsRevision === r0, 'studio_apps_list carries it too', viaApps.body.result.structuredContent.toolsRevision);
const ini = await fetch(url, { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'legacy', version: '1' } } }) });
ok((await ini.json()).result.capabilities.tools.listChanged === false, 'the hub itself (HTTP, no stream) still says listChanged false: it cannot push');

// ---- each real change moves it, once
const seen = [];
const off = relay.onListChanged((rev) => seen.push(rev));
await sleep(30);
const unreg = cad.host.control.tool(tool('extra_tool'));
await sleep(60);
ok(seen.length === 1 && seen[0] !== r0, 'a tool added in a window (an add-on granted): one change', seen);
const r1 = relay.toolsRevision();
unreg();
await sleep(60);
ok(seen.length === 2 && relay.toolsRevision() === r0, 'the tool taken away again: one more change, back to the first fingerprint', seen);
cad.host.control.configure({ groups: ['read'] });
await sleep(60);
ok(seen.length === 3 && relay.toolsRevision() !== r0, 'the person lowers what is allowed (edit tools leave the list): a change', seen);
cad.host.control.configure({ groups: ['read', 'edit'] });
await sleep(60);
ok(seen.length === 4 && relay.toolsRevision() === r0, 'and allows it again: a change back', seen);
// the same status again, a new document name, a focus: no change
relay.refresh();
await sleep(60);
ok(seen.length === 4, 'asking the windows again changes nothing', seen);
// an app window that takes assistants opens
const bim = makeWindow('bimcraft', 'bimcraft-1', [tool('walls_list')], ['read']);
await sleep(80);
ok(seen.length === 5, 'a window of another app opens and takes assistants: a change', seen);
const rBim = relay.toolsRevision();
bim.host.control.configure({ enabled: false });
await sleep(60);
ok(seen.length === 6 && relay.toolsRevision() !== rBim, 'assistants switched off for that app: a change', seen);
bim.host.control.configure({ enabled: true });
await sleep(60);
ok(seen.length === 7, 'switched on again: a change', seen);
bim.ch.close();
await sleep(80);
ok(seen.length === 7, 'the window closes: the app\'s tools stay listed (a call says it is not open), so the list did not change', seen);
off();
cad.host.control.tool(tool('after_off'));
await sleep(60);
ok(seen.length === 7, 'after unsubscribing nothing is sent');

// ---- the bridge
const mkBridge = (opts = {}) => {
  const input = new PassThrough(), output = new PassThrough();
  const out = [];
  let buf = '';
  output.on('data', (c) => { buf += c; let i; while ((i = buf.indexOf('\n')) >= 0) { try { out.push(JSON.parse(buf.slice(0, i))); } catch { /* */ } buf = buf.slice(i + 1); } });
  const done = runBridge({ input, output, read: () => ({ url, token }), watchMs: 40, pollMs: 40, retryMs: [], ...opts });
  const send = (m) => input.write(JSON.stringify(m) + '\n');
  return { send, out, end: async () => { input.end(); await done; }, done };
};
const lc = (b) => b.out.filter((m) => m.method === 'notifications/tools/list_changed').length;
const b = mkBridge();
b.send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'assistant', version: '1' } } });
await sleep(200);
const init = b.out.find((m) => m.id === 1);
ok(init && init.result && init.result.capabilities.tools.listChanged === true, 'the bridge announces tools.listChanged: true (it can deliver it)', init);
b.send({ jsonrpc: '2.0', method: 'notifications/initialized' });
await sleep(200);
ok(lc(b) === 0, 'no change, no notification (several looks)', b.out);
const un2 = cad.host.control.tool(tool('another_tool'));
await sleep(250);
ok(lc(b) === 1, 'a tool appears: the AI app is told once', b.out.filter((m) => m.method));
await sleep(250);
ok(lc(b) === 1, 'and not again while nothing else changes');
un2();
await sleep(250);
ok(lc(b) === 2, 'the tool goes: told again', lc(b));
b.send({ jsonrpc: '2.0', id: 2, method: 'server/discover', params: { _meta: META } });
await sleep(100);
const disc = b.out.find((m) => m.id === 2);
ok(disc && disc.result.capabilities.tools.listChanged === false, 'the 2026-07-28 server/discover answer is left as the hub gives it (false)', disc && disc.result.capabilities);
await b.end();
const after = b.out.length;
cad.host.control.tool(tool('late_tool'));
await sleep(150);
ok(b.out.length === after, 'the bridge stops watching with its input (nothing is written after it ended)');

// ---- an older Studio without the light method: the bridge hashes tools/list instead
let listCalls = 0, revCalls = 0, tools = [{ name: 'a', description: 'A', inputSchema: {} }];
const fake = async (u, o) => {
  const m = JSON.parse(o.body);
  const reply = (result, error) => new Response(JSON.stringify({ jsonrpc: '2.0', id: m.id, ...(error ? { error } : { result }) }), { status: 200, headers: { 'content-type': 'application/json' } });
  if (m.method === 'cadcraft/tools/revision') { revCalls++; return reply(null, { code: -32601, message: 'Method not found: ' + m.method }); }
  if (m.method === 'tools/list') { listCalls++; return reply({ tools }); }
  if (m.method === 'initialize') return reply({ protocolVersion: '2025-11-25', capabilities: { tools: { listChanged: false } }, serverInfo: { name: 'old' } });
  return reply({});
};
const b2 = mkBridge({ doFetch: fake });
b2.send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'assistant' } } });
await sleep(250);
ok(lc(b2) === 0 && revCalls === 1 && listCalls >= 2, 'an older Studio (no light method): asked once, then tools/list is hashed', { revCalls, listCalls });
tools = [...tools, { name: 'b', description: 'B', inputSchema: {} }];
await sleep(200);
ok(lc(b2) === 1, 'and its change is told too', lc(b2));
await b2.end();

await srv.close();
relay.close();
cad.ch.close();
console.log(`\nlist-changed: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
