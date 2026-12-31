/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — MCP resources and prompt text are read by assistants, not shown on the page. */
/**
 * mcp-extras.js — MCP resources under the plugin URI scheme (plugin:<plugin>/{manifest,scripts,reports})
 * and the plugin_workflow prompt (ТЗ-007 FR-6.3). Shared by the host, the headless bridge and tests.
 */
const SLASHES = '/' + '/';
export const PLUGIN_SCHEME = 'plugin:' + SLASHES;
export const pluginUri = (id, kind) => PLUGIN_SCHEME + id + '/' + kind;

export const PLUGIN_RESOURCE_TEMPLATES = Object.freeze([
  { uriTemplate: PLUGIN_SCHEME + '{plugin}/manifest', name: 'Plugin manifest', mimeType: 'application/json', description: 'Full manifest of an installed plugin.' },
  { uriTemplate: PLUGIN_SCHEME + '{plugin}/scripts', name: 'Plugin scripts', mimeType: 'application/json', description: 'Script list of an installed plugin.' },
  { uriTemplate: PLUGIN_SCHEME + '{plugin}/reports', name: 'Plugin reports', mimeType: 'application/json', description: 'Reports of an installed plugin.' },
]);

export const PLUGIN_WORKFLOW_PROMPT = Object.freeze({
  name: 'plugin_workflow',
  description: 'Full cycle for a CivilCraft plugin script: list → read schema → validate → preview → run → read reports → check.',
  arguments: [
    { name: 'plugin', description: 'Plugin id (default civilcraft-scripts)', required: false },
    { name: 'script', description: 'Script id (e.g. 02_topo_from_coords)', required: false },
    { name: 'params', description: 'JSON object of script parameters', required: false },
  ],
  messages: [
    { role: 'user', content: { type: 'text', text:
      'Use the CivilCraft plugin MCP tools in this order:\n' +
      '1. plugins_list() and plugin_describe(plugin) to see installed plugins.\n' +
      '2. plugin_scripts_list(plugin) and plugin_file_read(plugin, path) to inspect the script.\n' +
      '3. plugin_script_schema(plugin, script), plugin_script_presets(plugin, script) and plugin_script_validate(plugin, script, params).\n' +
      '4. plugin_script_run(plugin, script, params, mode="preview") — nothing is changed.\n' +
      '5. Only after the person confirms: plugin_script_run(plugin, script, params, mode="run", confirmEdit=true).\n' +
      '6. plugin_reports_list(plugin, script), plugin_report_read(reportPath), plugin_report_summary(reportPath), plugin_report_diff(a, b).\n' +
      '7. plugin_script_check(plugin, script) and plugin_self_test(plugin) — report PASS/FAIL/WARNING with control numbers.\n' +
      'Never read secrets, never write into the plugin root, and always report runId, hostVersion and pluginVersion.' } },
  ],
});

export function pluginResources(hub) {
  return {
    templates: PLUGIN_RESOURCE_TEMPLATES,
    async list() {
      const plugins = await hub.reg.plugins();
      const items = [];
      for (const p of plugins) for (const kind of ['manifest', 'scripts', 'reports']) {
        items.push({ uri: pluginUri(p.id, kind), name: `${p.id}: ${kind}`, mimeType: 'application/json', description: `${kind} of plugin ${p.id} (${p.version})` });
      }
      return items;
    },
    async read(uri) {
      const raw = String(uri || '');
      const m = raw.startsWith(PLUGIN_SCHEME) ? raw.slice(PLUGIN_SCHEME.length).match(/^([A-Za-z0-9_.-]+)\/(manifest|scripts|reports)$/) : null;
      if (!m) throw new Error('Unknown plugin resource: ' + uri);
      const [, id, kind] = m;
      const text = kind === 'manifest' ? JSON.stringify(await hub.reg.describe(id), null, 2)
        : kind === 'scripts' ? JSON.stringify(await hub.reg.listScripts(id, { limit: 10000 }), null, 2)
        : JSON.stringify(await hub.reports.list({ plugin: id, limit: 100 }), null, 2);
      return { contents: [{ uri, mimeType: 'application/json', text }] };
    },
  };
}
