#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-plugin-mcp.mjs — ТЗ-007 acceptance checks (FR-1..FR-6), DOM-free in Node.
 * Runs the 18 plugin tools through host.js's real dispatcher on an isolated copy of the fixtures.
 *
 *   node bin/test-civilcraft-plugin-mcp.mjs [--verbose]
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { registerHooks } from 'node:module';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const BUILD = arg('--build') || 'dev';
const VERBOSE = process.argv.includes('--verbose');
const APP = path.join(REPO, 'public_html/assets/apps/civilcraft', BUILD);
const manifest = JSON.parse(await fs.readFile(path.join(APP, 'manifest.json'), 'utf8'));
registerHooks({
  resolve(spec, ctx, next) {
    const m = manifest.imports?.[spec];
    if (m) return { url: new URL(path.join(REPO, 'public_html', m), 'file://').href, shortCircuit: true };
    return next(spec, ctx);
  },
});
const mod = (f) => import(new URL(path.join(APP, f), 'file://').href);
const { createDispatcher } = await mod('host.js');
const { createPluginHub, matchGlob, isDenied, parseCsv, compareNumbers, pluginResources, PLUGIN_WORKFLOW_PROMPT } = await mod('plugin-mcp/index.js');

let pass = 0, fail = 0, last = null;
const ok = (c, m) => {
  if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); }
  else { fail++; console.log('  FAIL ' + m); if (last) console.log('       -> ' + last.name + ': ' + last.text.slice(0, 900)); }
};
const section = (s) => console.log('\n== ' + s);
const sha256 = (b) => createHash('sha256').update(b).digest('hex');

const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'cc-plugin-mcp-'));
const home = path.join(tmp, 'home');
const addons = path.join(home, '.config', 'civilcraft', 'addons');
const pluginRoot = path.join(addons, 'civilcraft-scripts');
const reportsDir = path.join(home, 'Documents', 'civilcraft-scripts-report');
const fixtureRoot = path.join(REPO, 'fixtures', 'plugin-mcp');
const copy = async (a, b) => {
  await fs.mkdir(b, { recursive: true });
  for (const e of await fs.readdir(a, { withFileTypes: true })) {
    const x = path.join(a, e.name), y = path.join(b, e.name);
    if (e.isDirectory()) await copy(x, y); else await fs.copyFile(x, y);
  }
};
await copy(path.join(fixtureRoot, 'plugin'), pluginRoot);
await copy(path.join(fixtureRoot, 'reports'), reportsDir);
// origin.json lives in ~/.config/civilcraft-scripts-plugin, next to addons
await fs.mkdir(path.join(home, '.config', 'civilcraft-scripts-plugin'), { recursive: true });
await fs.writeFile(path.join(home, '.config', 'civilcraft-scripts-plugin', 'origin.json'), JSON.stringify({ origin: 'https://civilcraft-scripts.pages.dev' }));
await fs.writeFile(path.join(pluginRoot, '.env'), 'LICENSE_KEY=FIXTURE_ONLY\n');
await fs.writeFile(path.join(pluginRoot, 'update-key.pem'), '-----BEGIN PRIVATE KEY-----\nFIXTURE-ONLY-NOT-A-REAL-KEY\n-----END PRIVATE KEY-----\n');
await fs.writeFile(path.join(pluginRoot, 'billing-secrets.sh'), '#!/bin/sh\nBILLING_TOKEN=FIXTURE_ONLY\n');
await fs.mkdir(path.join(pluginRoot, 'backups'), { recursive: true });
await fs.writeFile(path.join(pluginRoot, 'backups', 'old.json'), '{"backup": true}\n');
await fs.writeFile(path.join(pluginRoot, 'scripts', 'big.py'), Buffer.alloc(2 * 1024 * 1024 + 10, 7));
await fs.symlink(path.join(home, 'outside.txt'), path.join(pluginRoot, 'link.py'));
await fs.writeFile(path.join(home, 'outside.txt'), 'secret outside the plugin root');

let allowEdit = false, undoSteps = [], currentPreview = null, timeoutMode = false;
const executor = async ({ plugin, script, params, mode, runId }) => {
  if (timeoutMode) return await new Promise((resolve) => setTimeout(() => resolve({ ok: true, stdout: 'late' }), 5000));
  const expected = JSON.parse(await fs.readFile(path.join(pluginRoot, 'tests', 'fixtures', '02_topo_from_coords', 'expected.json'), 'utf8'));
  const stdout = 'pointCount=' + expected.pointCount + '\nelevationM=' + expected.elevationM + '\nvolumeM3=' + expected.volumeM3 + '\nrunId=' + runId;
  const reportPath = path.join(reportsDir, script.id + (mode === 'preview' ? '.preview.md' : '.md'));
  if (mode === 'run') {
    await fs.writeFile(reportPath, '<!-- runId: ' + runId + ' -->\n**Script:** ' + script.id + '\n| Point count | 4 |\n| Elevation M | 12.34 |\n| Volume M3 | 0.0 |\n');
    return { ok: true, stdout, stderr: '', artifacts: [reportPath], reportPath };
  }
  currentPreview = { plugin: plugin.id, script: script.id, params };
  return { ok: true, stdout, stderr: '', artifacts: [], reportPath: null };
};

const hub = createPluginHub({
  fs, path, sha256, home: () => home, pluginRoots: [], hostVersion: '0.16.0', ttlMs: 0,
  hasEdit: () => allowEdit,
  step: async (label, fn) => { undoSteps.push(label); const r = await fn(); return r; },
  executor,
  writeFile: (p, bytes) => fs.writeFile(String(p), bytes),
});
const d = createDispatcher({ server: { name: 'civilcraft', title: 'CivilCraft', version: '0.16.0' } });
for (const def of hub.tools) d.tool(def);
const call = async (name, args = {}) => {
  const r = await d.call(name, args);
  const out = { r, v: r.structuredContent, text: r.content?.[0]?.text || '' };
  last = { name, args, text: out.text, v: out.v };
  return out;
};

section('FR-1: registry, describe, scripts list, tree');
const pluginDefs = d.list().filter((t) => t.name !== 'batch');
ok(pluginDefs.length === 18 && pluginDefs.every((t) => t.name.startsWith('plugin')), '18 plugin tools registered (plus the built-in batch)');
let x = await call('plugins_list');
ok(x.v.ok && x.v.plugins.length === 1 && x.v.plugins[0].id === 'civilcraft-scripts' && x.v.plugins[0].version === '1.0.37'
  && x.v.plugins[0].origin === 'https://civilcraft-scripts.pages.dev' && x.v.plugins[0].hostVersion === '0.16.0',
  'plugins_list shows version, origin, path, scriptsCount, reportsDir and hostVersion');
ok(x.v.plugins[0].scriptsCount === 4 && x.v.plugins[0].reportsDir === reportsDir, 'scriptsCount includes auto-detected files; reportsDir expanded');
x = await call('plugin_describe', { plugin: 'civilcraft-scripts' });
ok(x.v.ok && x.v.policies.readOnlyPluginFiles && x.v.policies.denyRead.includes('update-key.pem') && x.v.updateStatus.origin,
  'plugin_describe returns manifest, policies and update status');
x = await call('plugin_scripts_list', { plugin: 'civilcraft-scripts' });
const byId = Object.fromEntries((x.v.scripts || []).map((s) => [s.id, s]));
ok(x.v.ok && byId['02_topo_from_coords'] && byId['02_topo_from_coords'].hasSchema && byId['02_topo_from_coords'].hasTests
  && byId['02_topo_from_coords'].sha256 && byId['02_topo_from_coords'].language === 'python',
  'full script list with language, sha256, hasSchema and hasTests');
ok(byId['03_house_on_surface'] && byId['04_bridge_check'] && byId['big'], 'auto-discovered scripts (04_bridge_check, big)');
x = await call('plugin_scripts_list', { plugin: 'civilcraft-scripts', tag: 'road' });
ok(x.v.scripts.length === 2 && x.v.scripts.every((s) => s.tags.includes('road')), 'tag filter');
x = await call('plugin_scripts_list', { plugin: 'civilcraft-scripts', extension: 'py', folder: 'scripts', recursive: false });
ok(x.v.scripts.length > 0 && x.v.scripts.every((s) => s.relativePath.startsWith('scripts/')), 'folder/extension/recursive filters');
x = await call('plugin_directory_tree', { plugin: 'civilcraft-scripts', maxDepth: 2 });
const treePaths = JSON.stringify(x.v.entries);
ok(x.v.ok && treePaths.includes('scripts') && !treePaths.includes('update-key.pem') && !treePaths.includes('backups'),
  'directory tree omits secrets and backups');

section('FR-2: read, search, info, denyRead, path guards');
x = await call('plugin_file_read', { plugin: 'civilcraft-scripts', path: 'scripts/02_topo_from_coords.py' });
ok(x.v.ok && x.v.content.includes('1: # Topography from coordinates') && x.v.lines === 6 && x.v.encoding === 'utf-8' && x.v.sha256,
  'plugin_file_read returns numbered lines, size, lines, encoding and sha256');
x = await call('plugin_file_read', { plugin: 'civilcraft-scripts', path: 'scripts/02_topo_from_coords.py', startLine: 2, endLine: 4 });
ok(x.v.ok && x.v.content.includes('2: import math') && x.v.content.includes('4: def build') && !x.v.content.includes('    1: #'), 'line range');
x = await call('plugin_file_read', { plugin: 'civilcraft-scripts', path: pluginRoot + '/plugin.json' });
ok(x.v.ok && x.v.path === 'plugin.json', 'absolute path inside the plugin root accepted');
for (const bad of ['update-key.pem', 'billing-secrets.sh', '.env', 'backups/old.json', '../outside.txt', 'link.py']) {
  x = await call('plugin_file_read', { plugin: 'civilcraft-scripts', path: bad });
  ok(!x.v.ok && ['denied', 'outside', 'symlink', 'binary'].includes(x.v.code), 'refused ' + bad + ' (' + x.v.code + ')');
}
x = await call('plugin_file_read', { plugin: 'civilcraft-scripts', path: 'scripts/big.py' });
ok(!x.v.ok && x.v.code === 'binary', '2 MB binary file refused with metadata (' + x.v.size + ' bytes)');
x = await call('plugin_file_search', { plugin: 'civilcraft-scripts', query: 'elevationM', glob: '*.py' });
ok(x.v.ok && x.v.results.length > 0 && x.v.results[0].line && x.v.results[0].snippet, 'plugin_file_search returns path, line and snippet');
x = await call('plugin_file_info', { plugin: 'civilcraft-scripts', path: 'schemas/02_topo_from_coords.json' });
ok(x.v.ok && x.v.size > 0 && x.v.sha256 && x.v.modified, 'plugin_file_info returns size, mtime, lines, hash and type');
ok(matchGlob('backups/old.json', 'backups/*') && isDenied('billing-secrets.sh') && !isDenied('scripts/02_topo_from_coords.py'), 'glob denyRead matcher');

section('FR-3: schema, validate, presets, preview/run, undo, timeout');
x = await call('plugin_script_schema', { plugin: 'civilcraft-scripts', script: '02_topo_from_coords' });
ok(x.v.ok && x.v.schema.properties.pointsFile && x.v.schema.properties.units.enum.includes('m'), 'valid parameter JSON Schema');
x = await call('plugin_script_schema', { plugin: 'civilcraft-scripts', script: '04_bridge_check' });
ok(!x.v.ok && x.v.code === 'no_schema', 'script without schema reports no_schema');
x = await call('plugin_script_validate', { plugin: 'civilcraft-scripts', script: '02_topo_from_coords', params: { pointsFile: '~/Documents/ArtCraft/Agents/points.csv', units: 'meters', smooth: 9 } });
ok(!x.v.ok && x.v.errors.some((e) => e.field === 'units') && x.v.errors.some((e) => e.field === 'smooth'), 'validate catches bad enum and range before launching');
x = await call('plugin_script_validate', { plugin: 'civilcraft-scripts', script: '03_house_on_surface', params: { widthM: { value: 10, unit: 'ft' }, lengthM: 12 } });
ok(!x.v.ok && x.v.errors.some((e) => e.field === 'widthM'), 'validate catches wrong unit');
x = await call('plugin_script_presets', { plugin: 'civilcraft-scripts', script: '02_topo_from_coords' });
ok(x.v.ok && x.v.presets.length === 2 && x.v.presets[0].params.crs === 'EPSG:32646', 'saved presets');
const params = { pointsFile: '~/Documents/ArtCraft/Agents/points.csv', units: 'm', crs: 'EPSG:32646', smooth: 0 };
undoSteps = [];
x = await call('plugin_script_run', { plugin: 'civilcraft-scripts', script: '02_topo_from_coords', params, mode: 'preview' });
ok(x.v.ok && x.v.mode === 'preview' && x.v.applied === false && x.v.plan.length >= 3 && x.v.undoStep === null && currentPreview?.params.units === 'm',
  'preview returns a plan and does not apply changes');
x = await call('plugin_script_run', { plugin: 'civilcraft-scripts', script: '02_topo_from_coords', params, mode: 'run', confirmEdit: false });
ok(!x.v.ok && x.v.code === 'edit_confirmation_required', 'run without edit permission requires confirmEdit=true');
allowEdit = true;
x = await call('plugin_script_run', { plugin: 'civilcraft-scripts', script: '02_topo_from_coords', params, mode: 'run' });
ok(x.v.ok && x.v.applied === true && x.v.runId && x.v.reportPath && x.v.stdout.includes('elevationM=12.34')
  && undoSteps.length === 1 && undoSteps[0] === 'Assistant: run civilcraft-scripts.02_topo_from_coords',
  'run creates ONE undo step with the required label and returns reportPath/runId');
const runId = x.v.runId;
x = await call('plugin_file_read', { plugin: 'civilcraft-scripts', path: 'scripts/02_topo_from_coords.py' });
ok(x.v.ok, 'plugin sources remain readable after run');
timeoutMode = true;
x = await call('plugin_script_run', { plugin: 'civilcraft-scripts', script: '02_topo_from_coords', params, mode: 'preview', timeoutSec: 1 });
ok(!x.v.ok && x.v.code === 'timeout' && x.v.timedOut, 'timeout interrupts a hanging script');
timeoutMode = false;

section('FR-4: reports list, read, summary, diff, runId binding');
x = await call('plugin_reports_list', { plugin: 'civilcraft-scripts', script: '02_topo_from_coords' });
const runReport = (x.v.reports || []).find((r) => r.runId === runId);
ok(x.v.ok && runReport && runReport.format === 'markdown', 'reports_list reports the runId of the run');
x = await call('plugin_report_read', { path: reportsDir + '/02_topo_from_coords.md' });
ok(x.v.ok && x.v.text.includes('Point count') && x.v.runId === runId && x.v.fields.elevation_m === '12.34',
  'plugin_report_read returns text, parsed fields and runId');
x = await call('plugin_report_read', { path: '02_topo_from_coords.csv', offset: 1, limit: 2 });
ok(x.v.ok && x.v.format === 'csv' && x.v.header[0] === 'point' && x.v.totalRows === 4 && x.v.rows.length === 2,
  'CSV header and paged rows');
x = await call('plugin_report_summary', { path: '03_house_on_surface.md' });
ok(x.v.ok && x.v.warnings.length === 1 && x.v.problems.length === 1 && x.v.controlNumbers.elevation_m === 12.34,
  'summary has control numbers, warnings and Problems');
x = await call('plugin_report_diff', { a: reportsDir + '/02_topo_from_coords.md', b: reportsDir + '/03_house_on_surface.md' });
ok(x.v.ok && x.v.fields.some((f) => f.field === 'elevation_m' && Math.abs(f.delta) < 1e-6) && x.v.fields.some((f) => f.field === 'widthm' && f.a === null && f.b === 10),
  'report_diff computes numeric deltas');
ok(parseCsv('a,b\r\n1,"two, three"\r\n').rows[0].b === 'two, three', 'RFC-4180 CSV parser');

section('FR-5: script_check, self_test, check_history');
x = await call('plugin_script_check', { plugin: 'civilcraft-scripts', script: '02_topo_from_coords' });
ok(x.v.status === 'PASS' && x.v.checks.some((c) => c.name === 'control_numbers' && c.status === 'PASS'),
  'fixture check PASS with control numbers within tolerance');
x = await call('plugin_script_check', { plugin: 'civilcraft-scripts', script: '03_house_on_surface' });
ok(x.v.status === 'WARNING' && x.v.reason === 'No fixture', 'missing fixture gives WARNING, not PASS');
x = await call('plugin_script_check', { plugin: 'civilcraft-scripts', script: '04_bridge_check' });
ok(x.v.status === 'WARNING' && x.v.checks.some((c) => c.name === 'params_schema' && c.detail === 'No params schema'),
  'missing params schema gives WARNING: no params schema');
ok(compareNumbers({ elevationM: 12.35 }, { elevationM: 12.34 }, { elevationM: 0.01 }).passed
  && !compareNumbers({ elevationM: 12.4 }, { elevationM: 12.34 }, { elevationM: 0.01 }).passed, 'tolerance-based comparison');
x = await call('plugin_self_test', { plugin: 'civilcraft-scripts' });
ok(x.v.ok && x.v.summary.pass === 1 && x.v.summary.warning === 3 && x.v.summary.fail === 0,
  'self_test returns PASS/WARNING table per script');
x = await call('plugin_check_history', { plugin: 'civilcraft-scripts', script: '02_topo_from_coords' });
ok(x.v.entries.length >= 1 && x.v.entries[0].version === '1.0.37' && x.v.entries[0].hostVersion === '0.16.0' && x.v.entries[0].sha256,
  'check_history records plugin/host versions and script sha256');
ok(hub.reg.state.audit.length >= 30 && hub.reg.state.audit.every((a) => a.hostVersion === '0.16.0' && a.tool),
  'audit journal records every read, run and check with host version');

section('FR-6: plugin:// resources and plugin_workflow prompt');
const res = pluginResources(hub);
const resources = await res.list();
ok(resources.some((r) => r.uri === 'plugin://civilcraft-scripts/manifest')
  && resources.some((r) => r.uri === 'plugin://civilcraft-scripts/scripts')
  && resources.some((r) => r.uri === 'plugin://civilcraft-scripts/reports'), 'plugin:// resources listed');
ok(JSON.parse((await res.read('plugin://civilcraft-scripts/manifest')).contents[0].text).id === 'civilcraft-scripts', 'plugin:// manifest resource readable');
ok(PLUGIN_WORKFLOW_PROMPT.name === 'plugin_workflow' && PLUGIN_WORKFLOW_PROMPT.messages.length === 1, 'plugin_workflow prompt available');

console.log('\n' + pass + ' passed, ' + fail + ' failed');
await fs.rm(tmp, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
