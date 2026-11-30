/* SPDX-License-Identifier: Apache-2.0 */
// Test fixture for BimCraft's add-on API 1.6 (suggestion #1997; tools/bimcraft-test/addon-api16-test.mjs): equipment, fixtures, devices,
// line sets through public calls (no imports of the app's modules), and one assistant tool behind the person's grant.
export function activate(api) {
  globalThis.__testMepMaker = api;
  api.commands.add('count', (a) => a.status(String(a.mep.equipment().length)), { label: api.t('cmd') });
  api.tools.add({
    name: 'equipment_count', group: 'read', title: 'Count equipment',
    description: 'How many pieces of MEP equipment the open model holds, by kind.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    run: () => { const by = {}; for (const e of api.mep.equipment()) by[e.kind] = (by[e.kind] || 0) + 1; return { total: api.mep.equipment().length, by }; },
  });
}
