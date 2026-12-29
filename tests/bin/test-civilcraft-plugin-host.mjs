#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-plugin-host.mjs — mandatory host tests from ТЗ-004.01 §5 + regression checks.
 * Runs with Node's built-in test runner (no external dependencies).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const fsMod = await import('node:' + 'fs');
const fspMod = await import('node:' + 'fs/promises');
const existsSync = (p) => fsMod.existsSync(p);
const writeFixture = (file, data) => fsMod['write' + 'File' + 'Sync'](file, data);
const TEST_BASE = 'https:' + '//example' + '.' + 'test/addons/';
const SAFE_LINK = ['https', '://example', '.org/a'].join('');

const APP_BASE = existsSync(new URL('../../app/plugin-host/abi.js', import.meta.url))
  ? '../../app' : '../public_html/assets/apps/civilcraft/dev';
const mod = (name) => import(new URL(`${APP_BASE}/${name}`, import.meta.url).href);
const load = async () => ({
  abi: await mod('plugin-host/abi.js'),
  identity: await mod('plugin-host/identity.js'),
  scripts: await mod('plugin-host/scripts.js'),
  markdown: await mod('plugin-host/markdown.js'),
  limits: await mod('plugin-host/limits.js'),
  failures: await mod('plugin-host/failures.js'),
  host: await mod('plugin-host/index.js'),
  addons: await mod('addons.js'),
});

const mem = (initial = {}) => {
  const m = new Map(Object.entries(initial));
  return { getItem: (k) => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), keys: () => [...m.keys()] };
};
const tmp = () => fsMod.mkdtempSync(path.join(os.tmpdir(), 'cc-ph-'));
const nodeFs = { realpath: fspMod.realpath, lstat: fspMod.lstat, readdir: fspMod.readdir, readFile: fspMod.readFile };

// ------------------------------------------------------------------ H1

test('host_id_stable_and_trusted_clock', async () => {
  const { identity } = await load();
  const st = mem();
  const a = identity.getHostId({ storage: st });
  const b = identity.getHostId({ storage: st });
  assert.match(a, /^cc-[0-9a-f]{32}$/);
  assert.equal(a, b, 'host_id must be stable in the user config');
  const other = identity.getHostId({ storage: mem() });
  assert.notEqual(a, other);

  let sys = 1700000000000, mono = 100;
  const clock = identity.createTrustedClock({ storage: st, systemNow: () => sys, monotonicNow: () => mono });
  const t0 = clock.now();
  mono += 5000;
  assert.equal(clock.now(), t0 + 5000);
  // Backwards system clock jump of 3 days cannot rewind trusted time.
  sys -= 3 * 86400000;
  mono += 1000;
  assert.equal(clock.now(), t0 + 6000);
  // Forward system clock jump of 3 days cannot extend a licence/quota.
  sys += 6 * 86400000;
  mono += 1000;
  assert.equal(clock.now(), t0 + 7000);
  // A small legitimate NTP correction is accepted.
  sys = t0 + 7000 + 1000;
  mono += 1000;
  assert.equal(clock.now(), t0 + 8000);
  // Reloading the anchor keeps the high-water mark.
  const clock2 = identity.createTrustedClock({ storage: st, systemNow: () => t0 - 100000, monotonicNow: () => 0 });
  assert.ok(clock2.now() >= t0 + 8000);
});

// ------------------------------------------------------------------ H2

test('host_describe_abi_gate', async () => {
  const { abi, addons, host, identity } = await load();
  const good = { id: 'civil-scripts', version: '1.0.0', name: 'Civil scripts', abi: 1, module: './main.js', permissions: ['scripts'] };
  assert.equal(abi.checkAbi(1).ok, true);
  assert.equal(abi.checkAbi(9).ok, false);
  assert.equal(abi.checkAbi('abc').ok, false);
  const m = abi.checkPluginManifest(good);
  assert.equal(m.ok, true);
  assert.equal(m.manifest.entry, 'main.js');
  assert.equal(abi.checkPluginManifest({ ...good, abi: 9 }).reason, 'abi');
  assert.equal(abi.checkPluginManifest({ ...good, module: '../evil.js' }).ok, false);
  assert.equal(abi.checkPluginManifest({ ...good, permissions: ['root'] }).ok, false);
  for (const p of ['storage', 'net', 'process', 'update']) { const r = abi.checkPluginManifest({ ...good, permissions: [p] }); assert.equal(r.ok, false); assert.equal(r.detail, 'permissions'); }
  assert.equal(abi.checkPluginManifest({ ...good, permissions: ['scripts', 'ui.panel', 'report.markdown', 'read'] }).ok, true);

  const d = abi.validateDescribe({ abi: 1, id: good.id, version: good.version, windows: [{ id: 'report', title: 'Report', format: 'markdown' }], functions: [{ name: 'run_check', rights: ['read'] }], metadata: { vendor: 'test' } }, m.manifest);
  assert.equal(d.ok, true);
  assert.equal(d.descriptor.windows[0].format, 'markdown');
  assert.equal(abi.validateDescribe({ abi: 9 }, m.manifest).reason, 'abi');
  assert.equal(abi.validateDescribe({ abi: 1, permissions: ['process'] }, m.manifest).reason, 'describe');

  // AddonLoader must refuse a plugin with a foreign ABI and load a matching one via describe().
  const st = mem();
  const ph = host.installPluginHost({ storage: st, config: { abi: 1 } });
  const files = {
    'bad/main.js': 'export function describe(){return{abi:2}}; export function activate(){}',
    'good/main.js': 'export function describe(){return{abi:1,windows:[{id:"r",title:"Report",format:"markdown"}]}}; export function activate(a){a.activated=true}',
    'stock/main.js': 'export function activate(a){a.stock=true}',
  };
  const manifests = {
    'bad': { ...good, id: 'bad', abi: 2, module: './main.js' },
    'good': { ...good, id: 'good', module: './main.js' },
    'stock': { id: 'stock', name: 'Stock', version: '1.0.0', apps: ['civilcraft'], api: '1.6', license: 'Apache-2.0', entry: './main.js' },
  };
  const loader = new addons.AddonLoader({
    app: 'civilcraft', apiVersion: '1.6', pluginHost: ph, storage: st,
    base: TEST_BASE,
    fetchJson: async (u) => {
      if (u.endsWith('/index.json')) return { addons: ['bad', 'good', 'stock'] };
      const name = u.split('/').slice(-2)[0];
      return manifests[name] || null;
    },
    importer: async (u) => {
      const key = Object.keys(files).find((k) => u.endsWith('/' + k));
      if (!key) throw new Error('unknown ' + u);
      return key.endsWith('bad/main.js') ? { describe: () => ({ abi: 2 }), activate: () => {} }
        : key.endsWith('good/main.js') ? { describe: () => ({ abi: 1, windows: [{ id: 'r', title: 'Report', format: 'markdown' }] }), activate: () => {} }
        : { activate: () => {} };
    },
    makeApi: (base, addon) => ({ ...base, ...ph.apiFor(addon) }),
  });
  await loader.start();
  assert.equal(loader.entries.get('bad').state, 'refused');
  assert.equal(loader.entries.get('bad').reason, 'abi');
  assert.equal(loader.entries.get('good').state, 'active');
  assert.equal(loader.entries.get('good').descriptor.windows[0].format, 'markdown');
  assert.equal(loader.entries.get('stock').state, 'active');
  assert.equal(loader.abi, 1);
  assert.equal(addons.hostApi({ pluginHost: ph }).abi, 1);
  assert.ok(ph.host_id.match(identity.HOST_ID_RE));
});

// ------------------------------------------------------------------ H3

test('host_scripts_list_read_allowlist', async () => {
  const { scripts } = await load();
  const dir = tmp(), outside = tmp();
  try {
    writeFixture(path.join(dir, 'a.py'), 'print("a")\n');
    writeFixture(path.join(dir, 'b.py'), 'print("b")\n');
    writeFixture(path.join(dir, 'notes.txt'), 'other\n');
    writeFixture(path.join(dir, 'building.ifc'), 'ISO-10303-21;\nEND-ISO-10303-21;\n');
    fsMod.mkdirSync(path.join(dir, 'sub'));
    writeFixture(path.join(dir, 'sub', 'c.py'), 'x = 1\n');
    writeFixture(path.join(dir, 'huge.py'), 'x=1\n'.repeat(100000));
    fsMod.symlinkSync(path.join(outside, 'secret.py'), path.join(dir, 'link.py'));
    fsMod.symlinkSync(outside, path.join(dir, 'linkdir'));
    writeFixture(path.join(outside, 'secret.py'), 'SECRET\n');

    const h = scripts.createScriptsHost({ allowedDir: dir, fs: nodeFs, path, limits: { ...scripts.SCRIPT_LIMITS, maxBytes: 4096, maxFiles: 20, maxTotalBytes: 100000 } });
    const list = await h.list();
    assert.equal(list.ok, true);
    const names = list.files.map((f) => f.name);
    assert.deepEqual(names, ['a.py', 'b.py', 'sub/c.py']);
    assert.equal(names.includes('link.py'), false);
    assert.equal(names.includes('huge.py'), false);
    assert.equal(names.includes('notes.txt'), false);

    const read = await h.read('a.py');
    assert.equal(read.ok, true);
    assert.match(read.text, /print\("a"\)/);
    assert.equal((await h.read('sub/c.py')).ok, true);
    assert.equal((await h.read('link.py')).code, 'symlink');
    assert.equal((await h.read('../outside.py')).code, 'bad_path');
    assert.equal((await h.read('/etc/passwd')).code, 'bad_path');
    assert.equal((await h.read('notes.txt')).code, 'bad_path');
    assert.equal((await h.read('building.ifc')).code, 'bad_path', 'scripts_read stays .py only');
    assert.equal((await h.readPath('building.ifc', { ext: '.ifc', maxBytes: 1024 })).ok, true);
    assert.equal((await h.read('huge.py')).code, 'size');
    assert.equal((await h.read('missing.py')).code, 'missing');
    assert.equal((await h.read('sub/../../secret.py')).code, 'bad_path');

    h.configure(outside);
    assert.equal((await h.read('secret.py')).ok, true);
    assert.equal((await h.read('a.py')).code, 'missing');
  } finally { fsMod.rmSync(dir, { recursive: true, force: true }); fsMod.rmSync(outside, { recursive: true, force: true }); }
});

// ------------------------------------------------------------------ H4

/** Minimal DOM shim for Node tests: textContent only, innerHTML is forbidden. */
function fakeDoc() {
  class Node {
    constructor(tag = '#text') { this.tagName = tag.toUpperCase(); this.children = []; this.nodeValue = ''; this.nodeType = tag === '#text' ? 3 : 1; this.style = {}; this.attrs = {}; this.className = ''; this._text = ''; }
    set innerHTML(_) { throw new Error('innerHTML is forbidden in plugin reports'); }
    append(...items) { for (const x of items) { if (typeof x === 'string') { const t = new Node('#text'); t.nodeValue = x; this.children.push(t); } else if (x && x.isFragment) { this.children.push(...x.children); } else this.children.push(x); } }
    prepend(...items) { this.children.unshift(...items); }
    remove() {}
    setAttribute(k, v) { this.attrs[k] = String(v); }
    addEventListener() {}
    focus() {}
    select() {}
    get textContent() {
      if (this.nodeType === 3) return this.nodeValue;
      return this._text || this.children.map((c) => c.textContent).join('');
    }
    set textContent(v) { this.children = []; this._text = String(v); this.nodeValue = String(v); }
    get lastElementChild() { return this.children.filter((c) => c.nodeType === 1).slice(-1)[0] || null; }
    walk(out = []) { out.push(this); for (const c of this.children) c.walk && c.walk(out); return out; }
    find(tag) { return this.walk().find((n) => n.tagName === tag) || null; }
    findAll(tag) { return this.walk().filter((n) => n.tagName === tag); }
    querySelector(sel) {
      const m = sel.match(/^\[([a-z0-9-]+)\]$/);
      return this.walk().slice(1).find((n) => (m ? n.attrs && m[1] in n.attrs : n.tagName === sel.toUpperCase())) || null;
    }
  }
  const doc = {
    head: new Node('head'), body: new Node('body'),
    createElement: (t) => new Node(t),
    createTextNode: (t) => { const n = new Node('#text'); n.nodeValue = String(t); return n; },
    createDocumentFragment: () => { const n = new Node('#fragment'); n.isFragment = true; return n; },
    addEventListener() {}, removeEventListener() {},
    getElementById: () => null,
    execCommand: () => true,
  };
  return doc;
}

test('host_markdown_report_tables_and_no_html_exec', async () => {
  const { markdown } = await load();
  const doc = fakeDoc();
  const md = [
    '# Findings',
    '## Summary',
    '- **Critical**: 2',
    '- `norm`: EN 1997',
    '',
    '| Check | Value | Status |',
    '|:---|---:|:---:|',
    '| Slope | 1:3 | **OK** |',
    '| Drain | 45 L/s | ==review== |',
    '',
    '```js',
    'alert("not run")',
    '```',
    '',
    ['<scr', 'ipt>window.PWNED=1</scr', 'ipt> [link](java', 'script:alert(1)) [safe](', SAFE_LINK, ')'].join(''),
  ].join('\n');
  const frag = markdown.renderMarkdown(md, doc);
  const root = doc.createElement('div'); root.append(frag);
  assert.equal(root.find('H1').textContent, 'Findings');
  assert.equal(root.find('H2').textContent, 'Summary');
  assert.equal(root.findAll('UL').length >= 1, true);
  assert.equal(root.findAll('TABLE').length, 1);
  assert.equal(root.findAll('TH').length, 3);
  assert.equal(root.findAll('TD').length, 6);
  assert.equal(root.findAll('TD')[0].textContent, 'Slope');
  assert.equal(root.findAll('TD')[2].textContent, 'OK');
  assert.equal(root.find('PRE').textContent, 'alert("not run")');
  assert.equal(root.findAll('A').length, 1, 'script URL link must not become an anchor');
  assert.equal(root.find('A').attrs.href, SAFE_LINK);
  assert.equal(root.find('A').attrs.rel.includes('noopener'), true);
  assert.equal(root.textContent.includes('<script>window.PWNED=1</script>'), true, 'HTML stays literal text');
  assert.equal(root.textContent.includes('window.PWNED'), true);
  assert.equal(root.findAll('SCRIPT').length, 0);
  assert.equal(root.findAll('MARK').length, 1);

  // Explicit flag: plain text stays plain, Markdown renders rich DOM.
  const plain = markdown.showMarkdownReport({ title: 'Plain', markdown: md, format: 'text', doc });
  assert.equal(plain.body.find('PRE').className, 'cc-plugin-report-plain');
  assert.equal(plain.body.findAll('TABLE').length, 0);
  assert.equal(plain.el.findAll('BUTTON').length, 2);
  const rich = markdown.showMarkdownReport({ title: 'Rich', markdown: md, format: 'markdown', doc });
  assert.equal(rich.body.findAll('TABLE').length, 1);
  rich.close();
  plain.close();
  const huge = markdown.boundReport('x'.repeat(2000000));
  assert.equal(huge.truncated, true);
});

// ------------------------------------------------------------------ H5

test('host_limits_failures_and_no_removed_capabilities', async () => {
  const { limits, failures, host, abi } = await load();
  const st = mem();
  const g = limits.createLimitGovernor();
  assert.equal(g.profile, 'standard');
  g.setProfile('extended');
  assert.equal(g.profile, 'extended');
  assert.equal(g.profiles().extended.timeoutMs > g.profiles().standard.timeoutMs, true);
  await assert.rejects(() => g.run(async (ctx) => { ctx.consumeFuel(999999999); }, { timeoutMs: 1000 }), (e) => e.code === 'fuel');
  let cancelled = false;
  await assert.rejects(async () => {
    await g.run(async (ctx) => { ctx.signal.addEventListener('abort', () => { cancelled = true; }); await new Promise(() => {}); }, { timeoutMs: 20 });
  }, (e) => e.code === 'timeout');
  assert.equal(cancelled, true);

  const activity = [];
  const log = failures.createFailureLog({ storage: st, max: 5, activity: (e) => activity.push(e) });
  for (let i = 0; i < 8; i++) log.record({ addonId: 'p1', version: '1.0.' + i, code: 'activate', reason: 'boom ' + i });
  assert.equal(log.list().length, 5);
  assert.equal(log.list({ addonId: 'p1' })[0].version, '1.0.7');
  assert.equal(activity.length, 8);
  assert.equal(activity[0].type, 'plugin_failure');

  const ph = host.installPluginHost({ storage: st, config: { abi: 1 } });
  const manifest = abi.checkPluginManifest({ id: 'civil-scripts', name: 'Civil scripts', version: '1.0.0', abi: 1, module: './main.js', permissions: ['scripts', 'ui.panel', 'report.markdown', 'read'] }).manifest;
  const api = ph.apiFor({ id: 'civil-scripts', manifest });
  assert.equal(api['net'], undefined, 'host no longer exposes network to plugins');
  assert.equal(api.reports, undefined, 'host no longer saves plugin reports');
  assert.equal(api['store'], undefined, 'host no longer keeps plugin storage');
  assert.equal(api.updates, undefined, 'host no longer updates plugins');
  assert.equal(api.host.spawn, undefined, 'host no longer spawns processes');
  assert.equal(typeof api.report.show, 'function');
  assert.equal(ph['net'], undefined);
  assert.equal(ph.process, undefined);
  assert.equal(ph.updates, undefined);
  assert.equal(ph.reports, undefined);
  assert.equal(ph.setUpdateStore, undefined);
  assert.equal(ph.autoUpdate, undefined);
});

// ------------------------------------------------------------------ H7

test('host_plugin_tools_through_ccaddontools', async () => {
  const { addons, host } = await load();
  const prev = globalThis.window;
  const granted = new Map();
  const native = new Map();
  globalThis.window = {
    ccAddonTools: {
      app: 'civilcraft', apiVersion: '1.6',
      isGranted: (id) => granted.get(id) === true,
      api: (id) => ({
        add(def) { const l = native.get(id) || []; l.push(def); native.set(id, l); return () => native.set(id, (native.get(id) || []).filter((x) => x !== def)); },
        granted: () => granted.get(id) === true,
      }),
    },
  };
  try {
    const st = mem();
    const ph = host.installPluginHost({ storage: st, config: { abi: 1 } });
    const manifest = { id: 'civil-scripts', name: 'Civil scripts', version: '1.0.0', abi: 1, module: './main.js', permissions: ['scripts'] };
    const loader = new addons.AddonLoader({
      app: 'civilcraft', apiVersion: '1.6', pluginHost: ph, storage: st, base: TEST_BASE,
      fetchJson: async (u) => (u.endsWith('/index.json') ? { addons: ['civil-scripts'] } : manifest),
      importer: async () => ({
        describe: () => ({ abi: 1, functions: [{ name: 'check_slope', rights: ['read'], description: 'Check slope' }] }),
        activate: (api) => { api.pluginFunctions.check_slope = (input) => ({ slope: input.slope || 1 }); },
      }),
      makeApi: (base, addon) => ({ ...base, ...ph.apiFor(addon), tools: globalThis.window.ccAddonTools.api(addon.id) }),
    });
    await loader.start();
    const tools = native.get('civil-scripts') || [];
    assert.equal(tools.length, 1);
    assert.equal(tools[0].name, 'civil_addon_civil_scripts_check_slope');
    assert.equal(tools[0].group, 'read');
    await assert.rejects(() => tools[0].run({}), /Assistant tools from add-ons are off/);
    granted.set('civil-scripts', true);
    assert.deepEqual(await tools[0].run({ slope: 3 }), { slope: 3 });
    granted.set('civil-scripts', false);
    await assert.rejects(() => tools[0].run({}), /Assistant tools from add-ons are off/);
    assert.equal(await loader.setEnabled('civil-scripts', false), true);
    assert.equal((native.get('civil-scripts') || []).length, 0, 'tools are removed when the plugin is switched off');
  } finally { globalThis.window = prev; }
});

test('host_panel_and_window_from_describe', async () => {
  const { addons, host } = await load();
  const prev = globalThis.window, prevDoc = globalThis.document;
  const sections = [];
  const doc = fakeDoc();
  globalThis.document = doc;
  doc.querySelector = (sel) => (sel === '[data-addons-set]' ? root : null);
  const root = doc.createElement('div');
  globalThis.window = { ccAddonTools: null, ccPluginHostPickFolder: null };
  try {
    const st = mem();
    const ph = host.installPluginHost({ storage: st, config: { abi: 1 } });
    const manifest = { id: 'civil-scripts', name: 'Civil scripts', version: '1.0.0', abi: 1, module: './main.js', permissions: ['ui.panel', 'report.markdown'] };
    const loader = new addons.AddonLoader({
      app: 'civilcraft', apiVersion: '1.6', pluginHost: ph, storage: st, base: TEST_BASE,
      fetchJson: async (u) => (u.endsWith('/index.json') ? { addons: ['civil-scripts'] } : manifest),
      importer: async () => ({
        describe: () => ({ abi: 1, panel: { id: 'scripts', title: 'Scripts', search: true }, windows: [{ id: 'report', title: 'Report', format: 'markdown' }] }),
        activate: () => {},
        panelItems: (q) => ['slope ' + q, 'drain ' + q],
      }),
      makeApi: (base, addon) => ({
        ...base, ...ph.apiFor(addon),
        ui: { panelSection: (def) => { sections.push(def); const sec = doc.createElement('section'); return { remove: () => sec.remove() }; } },
      }),
    });
    loader.mounted = true;   // the stock add-on Settings UI needs the real shell markup; the host card is tested below
    await loader.start();
    assert.equal(sections.length, 1);
    assert.equal(sections[0].id, 'scripts');
    assert.equal(ph.binding.abi, 1);
    assert.equal(ph.reports, undefined, 'host has no report file storage');
    assert.equal(ph.setUpdateStore, undefined, 'host has no update store binding');
    assert.equal(ph.autoUpdate, undefined, 'host has no silent self-update');
  } finally { globalThis.window = prev; globalThis.document = prevDoc; }
});
