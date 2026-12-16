#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-tool-hub.mjs — MW.599: assistant tools from add-ons in PartCraft and ModelCraft, without a browser.
 *
 *   node tools/addons-test/test-tool-hub.mjs
 *
 * The hub copy of each app (grant, version change asks again, revoke), ModelCraft's host (addon-tools-mc.js: an edit tool that makes
 * several changes is one undo step, on a real Model) and the opt-in in the shared loader (api.tools and API 1.6 only with a tool host).
 */
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok  ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };
const APPS = '../../public_html/assets/apps/';

const store = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }; };
const control = () => { const tools = new Map(); return { tools, tool(d) { tools.set(d.name, d); return () => tools.delete(d.name); } }; };

for (const app of ['partcraft', 'modelcraft']) {
  console.log(app + ': the hub');
  const { makeToolHub, makeToolsApi } = await import(APPS + app + '/dev/addons/tool-hub.js');
  const c = control(), storage = store(), a = { name: 'Demo', version: '1.0.0', signed: true };
  const hub = makeToolHub({ control: c, storage, grantsKey: app + '.addonToolGrants', info: () => a });
  makeToolsApi({ id: 'demo', toolHub: hub, track: () => {} }).add({ name: 'count', group: 'read', description: 'Counts.', run: () => ({ n: 1 }) });
  ok(c.tools.size === 0 && hub.list()[0].tools[0] === 'addon_demo_count', 'no grant: listed for the person, not offered');
  hub.grant('demo');
  ok(c.tools.get('addon_demo_count')?.untrusted === true, 'granted: offered, marked untrusted');
  a.version = '1.0.1'; hub.refresh();
  ok(c.tools.size === 0 && hub.list()[0].granted === false, 'a new version asks again');
  hub.grant('demo'); hub.revoke('demo');
  ok(c.tools.size === 0, 'revoked: gone at once');
}

console.log('modelcraft: the app’s host');
const { Model } = await import(APPS + 'modelcraft/dev/model.js');
const { makeAddonToolHost } = await import(APPS + 'modelcraft/dev/addon-tools-mc.js');
const { placeBodies } = await import(APPS + 'modelcraft/dev/addon-bodies-mc.js');
const model = new Model(), c = control();
const host = makeAddonToolHost({ getModel: () => model, control: c, storage: store() });
host.loader({ list: () => [{ id: 'demo', name: 'Demo', version: '1', state: 'active', reason: '' }], on: () => {} });
const api = host.api('demo', () => {});
const place = (group) => placeBodies(model, { owner: 'demo', ownerName: 'Demo', group, bodies: [{ box: [0, 0, 0, 100, 100, 100] }] });
api.add({ name: 'two_boxes', title: 'Two boxes', group: 'edit', description: 'Adds two boxes.', run: async () => { place('a'); await null; place('b'); return { done: true }; } });
api.add({ name: 'half', group: 'edit', description: 'Fails half way.', run: async () => { place('c'); place('d'); throw new Error('no'); } });
host.hub.grant('demo');
place('before');
const depth = model.undoStack.length, count = () => model.root.insts.size;
const r = await c.tools.get('addon_demo_two_boxes').run({});
ok(r.done && count() === 3 && model.undoStack.length === depth + 1, 'an edit tool with two changes is one undo step', count() + ' / ' + model.undoStack.length);
ok(model.undo() === 'Assistant: Two boxes' && count() === 1, 'one Undo takes back both, and only them', String(count()));
ok(model.redo() === 'Assistant: Two boxes' && count() === 3, 'one Redo brings both back');
await c.tools.get('addon_demo_half').run({}).catch(() => {});
ok(model.undoStack.length === depth + 2 && count() === 5, 'a tool that fails half way still leaves one step');
model.undo();
ok(count() === 3, 'and one Undo takes it back');

console.log('the shared loader');
const { AddonLoader, sharedApi } = await import(APPS + 'modelcraft/dev/addons.js');
const mk = () => new AddonLoader({ app: 'modelcraft', apiVersion: '1.5', base: 'https://x.invalid/addons/', storage: store(), packages: {} });
const base = (v) => ({ version: v, app: { slug: 'modelcraft' }, addon: { id: 'demo' }, onDeactivate: () => {}, url: () => '', log: () => {} });
const addon = { id: 'demo', manifest: { name: 'Demo', permissions: [] } };
ok(mk().apiVersion === '1.5' && sharedApi(base('1.5'), addon, {}).tools === undefined, 'a page without a tool host: API 1.5, no api.tools');
const c2 = control(), h2 = makeAddonToolHost({ getModel: () => model, control: c2, storage: store() });
let subscribed = 0; const real = h2.loader; h2.loader = (l) => { real(l); subscribed += l.listeners.size; };
globalThis.window = globalThis; globalThis.ccAddonTools = h2;
mk();
ok(subscribed === 1, 'the host is given the loader and follows its changes');
ok(mk().apiVersion === '1.6' && typeof sharedApi(base('1.6'), addon, {}).tools?.add === 'function', 'with ModelCraft’s tool host: API 1.6 and api.tools');
globalThis.ccAddonTools.app = 'other';
ok(mk().apiVersion === '1.5' && sharedApi(base('1.5'), addon, {}).tools === undefined, 'a tool host of another app changes nothing');

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
