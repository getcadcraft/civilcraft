/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — every word here is an MCP tool definition or a diagnostic read by an assistant. */
/**
 * index.js — ТЗ-007 plugin access through MCP: registry, read-only file access, parameter schemas,
 * execution with preview/undo, reports and verification. All tools are pure and DOM-free; mount them
 * on host.control in civilcraft.js or on any MCP dispatcher (headless server, tests).
 */
import { createRegistry, cleanRelative, GuardError } from './registry.js';
import { createFileTools } from './files.js';
import { createParamTools, findScript } from './params.js';
import { createReportTools } from './reports.js';
import { createRunner } from './runner.js';
import { createVerifyTools } from './verify.js';

export * from './registry.js';
export * from './files.js';
export * from './params.js';
export * from './reports.js';
export * from './runner.js';
export * from './verify.js';
export * from './mcp-extras.js';

const STR = { type: 'string' };
const BOOL = { type: 'boolean' };
const INT = { type: 'integer' };
const PARAMS = { type: 'object', description: 'Parameters for the script (see plugin_script_schema).' };

/** Wrap a tool body: convert GuardError / thrown errors into structured, assistant-readable results. */
const wrap = (hub, name, fn) => async (args = {}, ctx = {}) => {
  const a = args || {};
  const plugin = typeof a.plugin === 'string' ? a.plugin : null;
  let script = typeof a.script === 'string' ? a.script : null;
  try {
    const res = await fn(a, ctx);
    const status = res && res.ok === false ? String(res.code || 'fail') : 'ok';
    try {
      let version = null, sha256 = null;
      if (plugin && script && hub.reg) {
        const p = await hub.reg.get(plugin);
        const s = await findScript(hub.reg, plugin, script);
        version = p.version; sha256 = s.sha256; script = s.id;
      } else if (plugin && hub.reg) {
        version = (await hub.reg.get(plugin)).version;
      }
      hub.reg.noteAudit({ tool: name, plugin, script, status, version, sha256 });
    } catch { /* audit never breaks the answer */ }
    return res;
  } catch (e) {
    const code = e instanceof GuardError ? e.code : 'failed';
    const message = e && e.message ? e.message : String(e);
    try { hub.reg.noteAudit({ tool: name, plugin, script, status: code }); } catch { /* audit */ }
    return { ok: false, code, message, hostVersion: hub.reg.hostVersion };
  }
};

/** The 18 MCP tool definitions from ТЗ-007 (FR-1..FR-5). */
export function pluginTools(hub) {
  const reg = hub.reg;
  const read = (name, title, description, properties, required, fn, extra = {}) => ({
    name, group: 'read', untrusted: true, looksOnly: true, title, description,
    inputSchema: { type: 'object', properties, required: required || [], additionalProperties: false },
    run: wrap(hub, name, fn), ...extra,
  });
  const P = { plugin: { ...STR, description: 'Installed plugin id, e.g. civilcraft-scripts.' } };
  const S = { script: { ...STR, description: 'Script id, name or entry path in the plugin.' } };
  return [
    read('plugins_list', 'List installed plugins',
      'Installed CivilCraft plugins with id, name, version, origin, path, enabled, scriptsCount, reportsDir and hostVersion.',
      {}, [], async () => {
        const plugins = await reg.plugins();
        return { ok: true, hostVersion: reg.hostVersion, plugins, ...(plugins.length ? {} : { diagnostics: await reg.diagnostics() }) };
      }),

    read('plugin_describe', 'Describe a plugin',
      'Full plugin manifest: description, version, scripts, access policies, reportsDir, dependencies, origin and update status.',
      { ...P }, ['plugin'], async (a) => ({ ok: true, ...await reg.describe(a.plugin) })),

    read('plugin_scripts_list', 'List plugin scripts',
      'All scripts of a plugin (manifest and auto-detected) with id, name, relativePath, language, entryPoint, version, hasSchema, hasTests, lastRunAt, lastStatus and sha256.',
      { ...P, folder: { ...STR, description: 'Only scripts under this folder (relative to the plugin root).' },
        extension: { ...STR, description: 'Filter by extension, e.g. py or .py.' },
        tag: { ...STR, description: 'Filter by a manifest tag.' },
        recursive: { ...BOOL, default: true, description: 'false = only files directly inside folder.' },
        limit: { ...INT, minimum: 1, maximum: 10000, default: 200 } },
      ['plugin'], async (a) => {
        const p = await reg.get(a.plugin);
        const all = await reg.listScripts(a.plugin, a);
        const base = a.folder ? cleanRelative(a.folder) : '';
        const scripts = a.recursive === false ? all.filter((s) => !s.relativePath.slice(base ? base.length + 1 : 0).includes('/')) : all;
        const out = scripts.slice(0, Math.min(10000, Number(a.limit) || 200));
        return { ok: true, plugin: p.id, version: p.version, hostVersion: reg.hostVersion,
          total: out.length, truncated: out.length < scripts.length, scripts: out };
      }),

    read('plugin_directory_tree', 'Plugin directory tree',
      'Directory tree of a plugin, excluding secrets, backups, .git and symlinks.',
      { ...P, folder: { ...STR, description: 'Subfolder to start from (relative to the plugin root).' },
        maxDepth: { ...INT, minimum: 1, maximum: 6, default: 3 } },
      ['plugin'], async (a) => ({ ok: true, ...await reg.tree(a.plugin, a) })),

    read('plugin_file_read', 'Read a plugin file',
      'Read a UTF-8 text file inside a plugin with 1-based line numbers and metadata (size, lines, encoding, sha256). Secrets and paths outside the root are refused.',
      { ...P, path: { ...STR, description: 'Path relative to the plugin root, or an absolute path inside it.' },
        startLine: { ...INT, minimum: 1 }, endLine: { ...INT, minimum: 1 },
        maxChars: { ...INT, minimum: 100, maximum: 200000, default: 60000 } },
      ['plugin', 'path'], async (a) => hub.files.read(a.plugin, a.path, a)),

    read('plugin_file_search', 'Search plugin files',
      'Search file contents inside a plugin; returns path, line and snippet. Secrets are never searched.',
      { ...P, query: STR, folder: STR, glob: STR, regex: { ...BOOL, default: false },
        limit: { ...INT, minimum: 1, maximum: 200, default: 50 } },
      ['plugin', 'query'], async (a) => hub.files.search(a.plugin, a.query, a)),

    read('plugin_file_info', 'Plugin file info',
      'Size, modification time, line count, sha256, type and encoding of a file inside a plugin.',
      { ...P, path: STR }, ['plugin', 'path'], async (a) => hub.files.fileInfo(a.plugin, a.path)),

    read('plugin_script_schema', 'Script parameter schema',
      'JSON Schema of a script: fields, types, required, defaults, units, enums and descriptions.',
      { ...P, ...S }, ['plugin', 'script'], async (a) => hub.params.schema(a.plugin, a.script)),

    read('plugin_script_validate', 'Validate script parameters',
      'Check parameter values against the script schema before running, including units and CRS; returns field-level errors and warnings.',
      { ...P, ...S, params: PARAMS }, ['plugin', 'script', 'params'],
      async (a) => hub.params.validate(a.plugin, a.script, a.params)),

    read('plugin_script_presets', 'Script parameter presets',
      'Saved parameter presets (profiles) of a script from the manifest or plugin config.',
      { ...P, ...S }, ['plugin', 'script'], async (a) => hub.params.presets(a.plugin, a.script)),

    {
      name: 'plugin_script_run', group: 'read', untrusted: true, looksOnly: false,
      title: 'Run a plugin script',
      description: 'Run a registered plugin script through the CivilCraft host. mode="preview" changes nothing and returns a plan; mode="run" creates one undo step, tags the report with runId and returns stdout, artifacts and reportPath. confirmEdit=true is required when edit permission is not allowed.',
      inputSchema: { type: 'object', additionalProperties: false, required: ['plugin', 'script'],
        properties: { ...P, ...S, params: { ...PARAMS, default: {} },
          mode: { type: 'string', enum: ['preview', 'run'], default: 'preview' },
          timeoutSec: { ...INT, minimum: 1, maximum: 600, default: 120 },
          confirmEdit: { ...BOOL, default: false } } },
      run: wrap(hub, 'plugin_script_run', (a, ctx) => hub.runner.run(a.plugin, a.script, a.params || {}, a, ctx)),
    },

    read('plugin_reports_list', 'List plugin reports',
      'Reports in the reportsDir of one or all plugins: path, script, runId, format, size, createdAt, status.',
      { ...P, script: STR, since: { ...STR, description: 'ISO date/time: only reports modified since then.' },
        limit: { ...INT, minimum: 1, maximum: 1000, default: 100 } },
      [], async (a) => hub.reports.list(a)),

    read('plugin_report_read', 'Read a plugin report',
      'Read a .md/.txt/.json/.csv/.pdf report: text and key fields; CSV returns header and paged rows.',
      { path: { ...STR, description: 'Absolute report path or path relative to the plugin reportsDir.' },
        offset: { ...INT, minimum: 0, default: 0 }, limit: { ...INT, minimum: 1, maximum: 5000, default: 200 } },
      ['path'], async (a) => hub.reports.read(a.path, a)),

    read('plugin_report_summary', 'Summarize a plugin report',
      'Status, control numbers (cut/fill volumes, area, point counts), warnings and Problems.',
      { path: STR }, ['path'], async (a) => hub.reports.summary(a.path)),

    read('plugin_report_diff', 'Compare two plugin reports',
      'Compare numeric fields and CSV rows of two reports; returns deltas.',
      { a: STR, b: STR }, ['a', 'b'], async (x) => hub.reports.diff(x.a, x.b)),

    read('plugin_script_check', 'Check a plugin script',
      'Verify a script: entry file, schema, local dependencies and (when present) fixture control numbers with tolerance. Returns PASS, FAIL or WARNING with checks and journal.',
      { ...P, ...S, fixture: { description: 'Optional fixture name/path or inline { params, expected }.' } },
      ['plugin', 'script'], async (a) => hub.verify.check(a.plugin, a.script, a.fixture)),

    read('plugin_self_test', 'Run plugin self-test',
      'Check every script of a plugin and return PASS/FAIL/WARNING/SKIPPED with checks, deviation, reason and version.',
      { ...P }, ['plugin'], async (a) => hub.verify.selfTest(a.plugin, a)),

    read('plugin_check_history', 'Script check history',
      'Verification history with plugin version, host version, script sha256, status and deviation.',
      { ...P, ...S, limit: { ...INT, minimum: 1, maximum: 200, default: 50 } },
      ['plugin'], async (a) => hub.verify.history(a.plugin, a.script, a.limit)),
  ];
}

/** Build the complete hub. Options are injected so the same code runs in browser, desktop, headless and Node tests. */
export function createPluginHub(opts = {}) {
  const reg = createRegistry(opts);
  const files = createFileTools(reg);
  const params = createParamTools(reg);
  const reports = createReportTools(reg);
  const runner = createRunner(reg, { ...opts, validate: opts.validate === undefined ? params.validate : opts.validate });
  const verify = createVerifyTools(reg, { runner, paramTools: params });
  const hub = { reg, files, params, reports, runner, verify, refresh: () => reg.refresh(), tools: [] };
  hub.tools = pluginTools(hub);
  return hub;
}
