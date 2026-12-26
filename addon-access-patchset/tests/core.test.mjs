import test from 'node:test';
import assert from 'node:assert/strict';
import { ADDON_CATALOG, catalogById, allActions } from '../src/addon-catalog.js';
import { numberAddons, numberedLabel, findAddonByRef } from '../src/numbering.js';
import { baseId, withStableKeys, resolveControl } from '../src/ui-keys.js';
import { dependencyOrder, skippedIds, bulkSetEnabled } from '../src/bulk-toggle.js';
import { createAddonToolsHub, validateArgs } from '../src/addon-tools-hub.js';
import { createIsolatedProject, selftestAllowed } from '../src/isolated-project.js';

const rows = () => numberAddons(ADDON_CATALOG.map((a) => ({
  id: a.id, name: a.name, version: a.version, state: 'active',
  permissions: a.panel ? ['panel'] : [],
})));

test('T10: catalog has all 26 add-ons with sequential numbering and exact lookup', () => {
  const r = rows();
  assert.equal(r.length, 26);
  assert.deepEqual(r.map((x) => x.index), Array.from({ length: 26 }, (_, i) => i + 1));
  assert.equal(r.filter((x) => x.hasPanel).length, 12);
  assert.equal(r.filter((x) => !x.hasPanel).length, 14);
  assert.equal(numberedLabel(r[16]), '17. Land rules: City of Los Angeles 0.11.3');
  assert.equal(findAddonByRef(r, 17).id, 'land-rules-us-ca-la');
  assert.equal(findAddonByRef(r, 'model-edit-demo').index, 26);
  assert.equal(findAddonByRef(r, 99), null);
});

test('T3: every add-on has at least one action with a stable key and schema', () => {
  assert.equal(allActions().length > 40, true);
  for (const a of ADDON_CATALOG) {
    assert.ok(a.actions.length > 0, `no actions for ${a.id}`);
    for (const act of a.actions) {
      assert.match(act.key, /^[a-z0-9_]+$/);
      assert.ok(['read', 'edit', 'save', 'export'].includes(act.group));
      assert.equal(act.inputSchema.type, 'object');
    }
  }
  assert.ok(catalogById('model-edit-demo'));
});

test('T5: stable UI keys do not depend on positional suffixes', () => {
  assert.equal(baseId('button:Run~11'), 'button:Run');
  const a = withStableKeys([{ id: 'button:Run~11', role: 'button', label: 'Run' }, { id: 'button:Run~12', role: 'button', label: 'Run' }]);
  const b = withStableKeys([{ id: 'button:Run', role: 'button', label: 'Run' }, { id: 'button:Run~2', role: 'button', label: 'Run' }]);
  assert.deepEqual(a.map((c) => c.key), b.map((c) => c.key));
  assert.equal(resolveControl(a, a[0].key).id, 'button:Run~11');
  assert.throws(() => resolveControl(withStableKeys([
    { id: 'button:Run~2', role: 'button', label: 'Add' }, { id: 'button:Run~3', role: 'button', label: 'Remove' },
  ]), 'button:Run'), (e) => e.code === 'ambiguous_control');
});

test('T11: dependency order enables dependencies first and disables in reverse', () => {
  const entries = [
    { id: 'parent', manifest: { needs: ['engine'] } },
    { id: 'engine', manifest: {} },
    { id: 'solo', manifest: {} },
  ];
  const on = dependencyOrder(entries, true).map((e) => e.id);
  const off = dependencyOrder(entries, false).map((e) => e.id);
  assert.ok(on.indexOf('engine') < on.indexOf('parent'));
  assert.deepEqual(off, on.slice().reverse());
  const skip = skippedIds([
    { id: 'engine', state: 'active', manifest: {} },
    { id: 'parent', state: 'active', manifest: { needs: ['engine'] } },
    { id: 'bad', state: 'refused', reason: 'unsigned', manifest: {} },
  ], false, new Set(['engine', 'parent']));
  assert.equal(skip.get('engine'), 'required-by: parent');
  assert.match(skip.get('bad'), /refused/);
});

test('T11: Disable all turns off dependencies whose dependents were disabled in the same pass', async () => {
  const state = new Map([
    ['land-records', 'active'], ['land-rules-us-ca', 'active'], ['land-rules-us-ca-la', 'active'],
    ['land-rules-tr', 'active'], ['lightdesign', 'active'], ['lightdesign-catalogue-generic', 'active'],
  ]);
  const entries = [
    { id: 'land-records', manifest: {} },
    { id: 'land-rules-us-ca', manifest: { needs: ['land-records'] } },
    { id: 'land-rules-us-ca-la', manifest: { needs: ['land-records', 'land-rules-us-ca'] } },
    { id: 'land-rules-tr', manifest: { needs: ['land-records'] } },
    { id: 'lightdesign', manifest: {} },
    { id: 'lightdesign-catalogue-generic', manifest: { needs: ['lightdesign'] } },
  ].map((e) => ({ ...e, get state() { return state.get(e.id); } }));
  const loader = {
    list: () => entries,
    setEnabled: async (id, on) => { state.set(id, on ? 'active' : 'off'); return true; },
  };
  const report = await bulkSetEnabled(loader, { enabled: false, confirm: true });
  assert.equal(report.ok, true);
  assert.equal(report.skipped.length, 0);
  assert.equal(report.done.length, 6);
  for (const id of state.keys()) assert.equal(state.get(id), 'off', `${id} stayed active`);
});

test('T11: bulkSetEnabled previews without confirm, respects failures and order', async () => {
  const calls = [];
  const loader = {
    list: () => [
      { id: 'parent', state: 'off', manifest: { needs: ['engine'] } },
      { id: 'engine', state: 'off', manifest: {} },
      { id: 'broken', state: 'off', manifest: {} },
      { id: 'bad', state: 'refused', reason: 'unsigned', manifest: {} },
    ],
    setEnabled: async (id, on) => {
      calls.push(id + ':' + on);
      if (id === 'broken') throw new Error('activation timeout');
      return true;
    },
  };
  const preview = await bulkSetEnabled(loader, { enabled: true });
  assert.equal(preview.preview, true);
  assert.deepEqual(calls, []);
  const report = await bulkSetEnabled(loader, { enabled: true, confirm: true });
  assert.equal(calls[0], 'engine:true');
  assert.ok(calls.indexOf('engine:true') < calls.indexOf('parent:true'));
  assert.equal(report.ok, false);
  assert.equal(report.failed[0].id, 'broken');
  assert.equal(report.skipped[0].id, 'bad');
});

test('T1/T2/T3/T4/T7/T8/T10/T11: hub tool definitions, validation, delegates, confirm and probe', async () => {
  const delegated = [];
  const hub = createAddonToolsHub({
    getLoader: () => ({
      list: () => ADDON_CATALOG.map((a) => ({ id: a.id, state: 'active', manifest: { permissions: a.hasPanel ? ['panel'] : [] } })),
      setEnabled: async () => true,
    }),
    callTool: async (name, args) => { delegated.push(name); return { ok: true, values: args, units: { pressure: 'kPa' } }; },
    allowedPath: (p) => p.startsWith('/allowed/'),
    getProject: () => ({ state: { name: 'isolated' } }),
  });
  const defs = hub.toolDefinitions();
  for (const name of ['civil_addon_list', 'civil_addon_describe', 'civil_addon_invoke', 'civil_addon_probe',
    'civil_addon_selftest', 'civil_addon_set', 'civil_addon_set_all']) {
    assert.ok(defs.some((d) => d.name === name), 'missing service tool ' + name);
  }
  assert.ok(defs.some((d) => d.name === 'civil_addon_model_edit_demo_create'), 'hyphen id tool name');
  assert.equal(defs.find((d) => d.name === 'civil_addon_list').run().total, 26);

  delegated.length = 0;
  const solved = await hub.invoke('waterworks', 'solve', {});
  assert.equal(solved.ok, true);
  assert.equal(solved.delegate, 'civil_water_solve');
  assert.equal(delegated[0], 'civil_water_solve');

  const denied = await hub.invoke('pointcloud', 'open', { path: '/etc/passwd' });
  assert.equal(denied.status, 'path-denied');
  const unconfirmed = await hub.invoke('model-edit-demo', 'create', {});
  assert.equal(unconfirmed.status, 'confirmation-required');
  const badArgs = await hub.invoke('waterworks', 'fire_flow', {});
  assert.equal(badArgs.status, 'invalid_arguments');
  assert.throws(() => validateArgs({ type: 'object', properties: {}, additionalProperties: false }, { extra: 1 }), (e) => e.code === 'invalid_arguments');

  const pr = await hub.probe();
  assert.equal(pr.addons.length, 26);
  assert.ok(Object.keys(pr.counts).length > 0);
  const st = await hub.selftest();
  assert.equal(st.ok, true);
  assert.equal(st.documentUntouched, true);
  const prev = await hub.setAll(false);
  assert.equal(prev.preview, true);
});

test('browser-hub: control attached after boot delegates tool calls', async () => {
  globalThis.window = {};
  const { ensureHub, registerHubTools } = await import('../src/browser-hub.js');
  ensureHub({ app: 'civilcraft' });   // app-addons.js boot, before fileHost.control exists
  const calls = [];
  const control = {
    tool: () => {},
    handle: async (m) => {
      calls.push(m.params.name);
      return { result: { content: [{ type: 'text', text: JSON.stringify({ ok: true, values: { nodes: 2 } }) }] } };
    },
  };
  const h = registerHubTools(control);   // app/civilcraft.js registration
  const r = await h.invoke('waterworks', 'describe', {});
  assert.equal(r.ok, true);
  assert.equal(calls[0], 'water_describe');
  delete globalThis.window;
});

test('T8: isolated project snapshot never mutates the original', () => {
  const project = { state: { name: 'user-site', points: [{ n: 1 }] } };
  const store = new Map();
  const iso = createIsolatedProject(project, store);
  iso.state().points.push({ n: 2 });
  assert.equal(project.state.points.length, 1);
  iso.dispose();
  assert.equal(store.size, 0);
  assert.equal(selftestAllowed({ group: 'read', destructive: false, needsNetwork: false, needsFile: false }), true);
  assert.equal(selftestAllowed({ group: 'edit', destructive: false }), false);
});
