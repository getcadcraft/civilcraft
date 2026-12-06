#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-pkg-sw.mjs — PERF.58 part 2 (2026-12-05): an installed add-on package served from stable URLs /addons/pkg/<key>/<path> by the site's service
 * worker (public_html/sw.js rule 5), in the REAL /lab pages (cadcraft and bimcraft), with the worker allowed. Run as root, one browser at a time:
 *
 *   flock /var/lock/cmp-browser.lock nice -n 10 node tools/addons-test/browser-pkg-sw.mjs [--apps cadcraft,bimcraft]
 *
 * A test add-on (modules with relative imports, a host: import, a job module, lang, help and data files) is signed with a THROWAWAY Ed25519 key; the
 * page's loader class is told to trust that key for this page (real Ed25519 + sha256 verification, only the trust anchor is the test's: Playwright cannot
 * rewrite trust.js while a service worker handles the page's requests). Per app, in order:
 *   1. install, reload (the worker controls the page), start a loader: modules come from /addons/pkg/<key>/…, the add-on activates (command, strings, data,
 *      help, an api.jobs job in a worker whose fetches also go through the worker), one cache "cc-addon-pkg:<key>" with its marker, IndexedDB holds bytes,
 *      the server itself answers 404 for the same URL (it has no such route), a wrong key is a 404 from the worker, never the network
 *   2. reload again: nothing is written to the cache
 *   3. update (another version): another key, the old cache goes (retired first, deleted after the grace)
 *   4. roll back: the first key again, the update's cache goes
 *   5. remove: its cache goes at once
 *   6. a context with service workers BLOCKED: the same add-on works through blob: URLs, no cache is made
 * No console errors or page errors throughout.
 */
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import { openLab, PUB } from '../shell-test/lab-page.mjs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const APPS = opt('--apps', 'cadcraft,bimcraft').split(',');
const T0 = Date.now();
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };

// ---- the test package, signed with a throwaway key
const trust = await import(pathToFileURL(path.join(PUB, 'assets/apps/cadcraft/dev/addons/trust.js')).href);
const { privateKey, publicKey } = crypto.generateKeyPairSync('ed25519');
const PUB_B64 = Buffer.from(publicKey.export({ format: 'jwk' }).x, 'base64url').toString('base64');
const KEY_ID = 'cc-test-throwaway';
const mkPackage = async (app, version) => {
  const manifest = { id: 'pkgsw', name: 'Package URL test', version, apps: ['cadcraft', 'bimcraft'], api: '1.0', license: 'Apache-2.0', entry: 'main.js', permissions: ['commands', 'jobs.run'], lang: 'lang/', help: 'help/help.js', imports: { host: ['geom-vec.js'] } };
  const te = (s) => new TextEncoder().encode(s);
  const files = {
    'addon.json': te(JSON.stringify(manifest)),
    'main.js': te(`import { shout } from './lib/a.js';\nimport { total } from './lib/b.js';\nexport async function activate(api) {\n  const cmd = 'pkgsw' + api.addon.version.replace(/\\W/g, '');\n  let hasCmd = null;\n  if (api.commands && api.commands.add) { try { api.commands.add(cmd, [], () => {}, { help: () => 'x' }); } catch (e) { api.commands.add(cmd, () => {}); } hasCmd = api.commands.has ? api.commands.has(cmd) : true; }\n  globalThis.__pkgsw = { version: api.addon.version, hello: api.t('pkgsw.hi'), shout: shout('ok'), total: total(), cmd, hasCmd, hasUi: !!api.ui, hasJobs: !!(api.jobs && api.jobs.run), dataUrl: api.url('data/info.json'), langUrl: api.url('lang/en.json'), helpUrl: api.url('help/help.js'), jobUrl: api.url('jobs/work.js'), api: api };\n}\n`),
    'lib/a.js': te(`import { total } from './b.js';\nexport const shout = (s) => s.toUpperCase() + total();\n`),
    'lib/b.js': te(`import { dot3 } from 'host:geom-vec.js';\nexport const total = () => dot3([1, 2, 3], [1, 1, 1]) + ${version === '1.0.1' ? 100 : 0};\n`),
    'jobs/work.js': te(`import { total } from '../lib/b.js';\nexport async function sum(args, ctx) {\n  ctx.progress(0.5, 'half');\n  const r = /^https?:/.test(import.meta.url) ? await fetch(new URL('../data/info.json', import.meta.url)) : null;   // a blob: module has no folder to be relative to\n  return { sum: args.reduce((a, b) => a + b, 0), total: total(), status: r && r.status, cc: r && r.headers.get('cache-control'), nosniff: r && r.headers.get('x-content-type-options'), url: import.meta.url };\n}\n`),
    'lang/en.json': te(JSON.stringify({ 'pkgsw.hi': 'Hello from the package ' + version })),
    'data/info.json': te(JSON.stringify({ version, n: 3 })),
    'help/help.js': te(`export default { name: 'Package URL test', topics: [{ slug: 'start', title: 'Package help', summary: 's', html: '<p>x</p>', text: 'x' }] };\n`),
  };
  const sig = crypto.sign(null, Buffer.from(await trust.packageDigest({ manifest, files })), privateKey).toString('base64');
  return { manifest, files: Object.fromEntries(Object.entries(files).map(([p, b]) => [p, Buffer.from(b).toString('base64')])), signature: { alg: 'Ed25519', key: KEY_ID, sig } };
};

// ---- in the page: a loader of its own (the page's own makeApi, so the add-on gets the app's real API), trusting the throwaway key
const HELPER = ([PUBK, KEYID]) => {
  const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  window.__pk = {
    pkg: (p) => ({ manifest: p.manifest, files: Object.fromEntries(Object.entries(p.files).map(([k, v]) => [k, unb64(v)])), signature: p.signature }),
    async loader(opts = {}) {
      const pl = window.ccAddons.loader, C = pl.constructor;
      const T = await import(new URL('trust.js', pl.base).href);
      C.verify = async (pkg) => (await T.verifyPackage(pkg, { keys: { [KEYID]: PUBK } })).ok;
      const L = new C({ app: pl.app, appName: pl.appName, apiVersion: pl.apiVersion, base: pl.base, makeApi: pl.makeApi, fetchJson: async (u) => { if (/index\.json$/.test(u)) return null; try { const r = await fetch(u, { cache: 'no-cache' }); return r.ok ? await r.json() : null; } catch { return null; } }, storage: pl.storage, locale: 'en', ...opts });
      L.mounted = true;   // the app's own Settings list stays the page loader's
      window.__L = L;
      return L;
    },
    caches: async () => (await caches.keys()).filter((k) => k.startsWith('cc-addon-pkg:')).map((k) => k.slice(13)),
  };
};
const INIT_COUNT = () => { try { performance.setResourceTimingBufferSize(20000); window.__puts = 0; const o = Cache.prototype.put; Cache.prototype.put = function (...a) { window.__puts++; return o.apply(this, a); }; } catch (e) { /* no Cache */ } };

const lab = await openLab('pkgsw');
const problems = [];
const watch = (page, tag) => {
  page.on('console', (m) => { if (m.type() === 'error') problems.push(tag + ' console: ' + m.text().slice(0, 300)); });
  page.on('pageerror', (e) => problems.push(tag + ' pageerror: ' + e.message.slice(0, 300)));
};
const boot = async (page, app) => {
  await page.waitForFunction(() => !!window.ccAddons && window.ccAddons.loader && window.ccAddons.loader.started, null, { timeout: 90000 });
  await page.waitForFunction(() => window.ccAddons.list().every((a) => a.state !== 'ready'), null, { timeout: 90000 });
  await page.evaluate(HELPER, [PUB_B64, KEY_ID]);
};
const reload = async (page, app) => { await page.reload({ waitUntil: 'networkidle' }); await boot(page, app); };
const startOwn = (page, opts = {}) => page.evaluate(async (opts) => {
  const L = await window.__pk.loader(opts);
  await L.start();
  const e = L.entries.get('pkgsw');
  const out = { state: e && e.state, reason: e && e.reason, detail: e && String(e.detail || '').slice(0, 200), source: e && e.source, key: e && e.linked && e.linked.key || null, pending: e && e.linked && e.linked.pendingKey || null,
    main: e && e.linked ? e.linked.urls['main.js'] : null, putsActive: window.__puts, controller: !!navigator.serviceWorker.controller };
  await Promise.all(L.pkgWrites);   // the idle cache write of a start that had no cache yet
  out.puts = window.__puts;
  out.k = out.key || out.pending;
  return out;
}, opts);
const describeApp = (page) => page.evaluate(async () => {
  const s = globalThis.__pkgsw;
  const out = { state: s && { version: s.version, hello: s.hello, shout: s.shout, total: s.total, cmd: s.cmd, hasCmd: s.hasCmd, hasUi: s.hasUi, hasJobs: s.hasJobs } };
  if (!s) return out;
  const get = async (u) => { try { const r = await fetch(u); return { status: r.status, cc: r.headers.get('cache-control'), type: r.headers.get('content-type'), nosniff: r.headers.get('x-content-type-options'), body: (await r.text()).slice(0, 80) }; } catch (e) { return { err: String(e) }; } };
  out.data = await get(s.dataUrl); out.lang = await get(s.langUrl); out.help = await get(s.helpUrl);
  try { const h = await import(s.helpUrl); out.helpName = h.default && h.default.name; } catch (e) { out.helpErr = String(e); }
  out.urls = { data: s.dataUrl, jobs: s.jobUrl };
  try { out.job = await s.api.jobs.run('jobs/work.js', 'sum', [1, 2, 3], { onProgress: () => {} }); } catch (e) { out.jobErr = e.code + ' ' + e.message; }
  out.resources = performance.getEntriesByType('resource').map((r) => r.name).filter((n) => /\/addons\/pkg\//.test(n)).map((n) => n.replace(location.origin, ''));
  return out;
});
const serverStatus = (key) => execFileSync('curl', ['-sk', '--resolve', 'getcadcraft.com:443:127.0.0.1', '-o', '/dev/null', '-w', '%{http_code}', 'https://getcadcraft.com/addons/pkg/' + key + '/main.js']).toString();

try {
  for (const app of APPS) {
    console.log('— ' + app);
    const P1 = await mkPackage(app, '1.0.0'), P2 = await mkPackage(app, '1.0.1');
    const { ctx, page } = await lab.page(app, { serviceWorkers: 'allow', prepare: false, init: INIT_COUNT });
    watch(page, app);
    await boot(page, app);
    ok(await page.evaluate(async () => { await navigator.serviceWorker.ready; return true; }), app + ': the site worker is registered');

    // 1. install, reload, start
    const inst = await page.evaluate(async (p) => { const L = await window.__pk.loader(); const r = await L.installPackage(window.__pk.pkg(p)); const rec = await L.packages.get('pkgsw'); return { r, bytes: rec.files['main.js'] instanceof Uint8Array, kinds: [...new Set(Object.values(rec.files).map((v) => v && v.constructor && v.constructor.name))] }; }, P1);
    ok(inst.r.ok && inst.bytes, app + ': installed; IndexedDB holds bytes, not base64 strings (' + inst.kinds.join(',') + ')', JSON.stringify(inst));
    await reload(page, app);
    // start 1: no cache for this key yet: blob URLs, the cache is written after the add-on is active
    const s1 = await startOwn(page);
    ok(s1.controller, app + ': after the reload the service worker controls the page');
    ok(s1.state === 'active' && s1.source === 'installed' && /^blob:/.test(s1.main || '') && !s1.key && /^[0-9a-f]{64}$/.test(s1.pending || ''), app + ': start 1 (no cache for the key yet): active through blob: URLs, exactly as before', JSON.stringify(s1));
    ok(s1.putsActive === 0 && s1.puts === 9, app + ': nothing was written while linking and activating; the 8 files and the marker are written afterwards (puts ' + s1.putsActive + ' then ' + s1.puts + ')');
    const d0 = await describeApp(page);
    ok(d0.state && d0.state.version === '1.0.0' && d0.state.hello === 'Hello from the package 1.0.0' && d0.state.total === 6 && d0.job && d0.job.sum === 6, app + ': the blob start works (modules, strings, a job)', JSON.stringify(d0.state));
    const mk = await page.evaluate(async (key) => { const c = await caches.open('cc-addon-pkg:' + key); const m = await c.match('/addons/pkg-marker/' + key); const j = m ? await m.json() : null; const n = (await c.keys()).length; return { j, n }; }, s1.k);
    ok(mk.j && mk.j.key === s1.k && mk.j.files === 8 && mk.n === 9, app + ': the cache holds the 8 files and the marker', JSON.stringify(mk));
    const c1 = await page.evaluate(() => window.__pk.caches());
    ok(c1.length === 1 && c1[0] === s1.k, app + ': exactly one cache, cc-addon-pkg:<key>', JSON.stringify(c1));

    // start 2: the marker is there: stable URLs, nothing written
    await reload(page, app);
    const s2 = await startOwn(page);
    ok(s2.state === 'active' && s2.key === s1.k && s2.puts === 0 && (s2.main || '').startsWith('https://getcadcraft.com/addons/pkg/' + s2.key + '/'), app + ': start 2: the add-on is active from /addons/pkg/<key>/ URLs, same key, nothing written to the cache (puts ' + s2.puts + ')', JSON.stringify(s2));
    const d1 = await describeApp(page);
    ok(d1.state && d1.state.version === '1.0.0' && d1.state.hello === 'Hello from the package 1.0.0' && d1.state.shout === 'OK6' && d1.state.total === 6, app + ': it works: relative imports, a host: import, its own strings', JSON.stringify(d1.state));
    ok(d1.state.hasCmd === true || (d1.state.hasCmd === null && d1.state.hasUi), app + ': a command of it exists (' + d1.state.cmd + ', hasCmd=' + d1.state.hasCmd + ', ui=' + d1.state.hasUi + ')');
    const want = ['main.js', 'lib/a.js', 'lib/b.js'].map((p) => '/addons/pkg/' + s2.key + '/' + p);
    ok(want.every((u) => d1.resources.includes(u)), app + ': the modules were fetched from the stable URLs (resource entries: ' + d1.resources.length + ')', JSON.stringify(d1.resources));
    for (const k of ['data', 'lang', 'help']) ok(d1[k].status === 200 && d1[k].cc === 'public, max-age=31536000, immutable' && d1[k].nosniff === 'nosniff', app + ': ' + k + ' file URL fetches 200 with immutable headers (' + d1[k].type + ')', JSON.stringify(d1[k]));
    ok(d1.helpName === 'Package URL test', app + ': the help module imports from its stable URL');
    ok(d1.job && d1.job.sum === 6 && d1.job.total === 6 && d1.job.status === 200 && d1.job.cc === 'public, max-age=31536000, immutable' && /\/addons\/pkg\//.test(d1.job.url), app + ': an api.jobs job ran in a worker from the stable URL, and the worker\'s own fetch of a package file went through the service worker', JSON.stringify(d1.job || d1.jobErr));
    const miss = await page.evaluate(async () => (await fetch('/addons/pkg/' + 'a'.repeat(64) + '/main.js')).status);
    ok(miss === 404 && serverStatus(s2.key) === '404', app + ': a key with no cache is a 404 from the worker, and the server itself answers 404 for the real key (no such route)');
    await reload(page, app);
    const s2b = await startOwn(page);
    ok(s2b.state === 'active' && s2b.key === s1.k && s2b.puts === 0, app + ': start 3: same key, still nothing written (puts ' + s2b.puts + ')');

    // 3. update
    const upd = await page.evaluate(async (p) => { const L = window.__L; const prev = await L.packages.get('pkgsw'); const r = await L.installPackage(window.__pk.pkg(p)); return { ok: r.ok, prevAt: prev.installedAt }; }, P2);
    ok(upd.ok, app + ': update installed');
    await reload(page, app);
    const s3 = await startOwn(page);
    const d3 = await describeApp(page);
    ok(s3.state === 'active' && /^blob:/.test(s3.main || '') && s3.k && s3.k !== s1.k && d3.state.version === '1.0.1' && d3.state.total === 106, app + ': after the update the key is another one and the new code runs (total ' + d3.state.total + ')', JSON.stringify(s3));
    let now = await page.evaluate(() => window.__pk.caches());
    ok(now.includes(s1.k) && now.includes(s3.k), app + ': the old cache is still there at first (retired, a second tab may still use it)', JSON.stringify(now));
    await page.evaluate(async () => { window.__L.pkgGraceMs = 0; await window.__L.pkgCleanup; await window.__L.cleanPackageCaches(); });
    now = await page.evaluate(() => window.__pk.caches());
    ok(now.length === 1 && now[0] === s3.k, app + ': after the grace the old key\'s cache is dropped, the new one stays', JSON.stringify(now));
    // persisted: the update must survive the loader of another page load as well
    // 4. roll back (what the account's Roll back does: put the old record back)
    // The old record was read BEFORE the update; keep it through a reload via the first package's own installedAt.
    await page.evaluate(async ([p, at]) => { const L = window.__L; const rec = window.__pk.pkg(p); await L.packages.put({ id: 'pkgsw', manifest: rec.manifest, files: rec.files, signature: rec.signature, source: null, installedAt: at }); }, [P1, upd.prevAt]);
    await reload(page, app);
    const s4 = await startOwn(page);
    ok(s4.state === 'active' && s4.k === s1.k, app + ': after the roll back the first key is back (blob start, cache rewritten after)', JSON.stringify(s4));
    await page.evaluate(async () => { window.__L.pkgGraceMs = 0; await window.__L.pkgCleanup; await window.__L.cleanPackageCaches(); });
    now = await page.evaluate(() => window.__pk.caches());
    ok(now.length === 1 && now[0] === s1.k, app + ': the update\'s cache is dropped after the roll back', JSON.stringify(now));

    // 5. remove
    await page.evaluate(async () => { await window.__L.uninstall('pkgsw'); });
    now = await page.evaluate(() => window.__pk.caches());
    ok(now.length === 0 && (await page.evaluate(async () => (await window.__L.packages.list()).length)) === 0, app + ': Remove takes the package and its cache at once', JSON.stringify(now));
    await ctx.close();

    // 6. service workers blocked: the blob path
    const b = await lab.page(app, { serviceWorkers: 'block', prepare: false, init: INIT_COUNT });
    watch(b.page, app + '(sw blocked)');
    await boot(b.page, app);
    const bi = await b.page.evaluate(async (p) => { const L = await window.__pk.loader(); return (await L.installPackage(window.__pk.pkg(p))).ok; }, P1);
    await reload(b.page, app);
    const sb = await startOwn(b.page);
    const db = await describeApp(b.page);
    ok(bi && !sb.controller && sb.state === 'active' && /^blob:/.test(sb.main || '') && sb.key === null && sb.pending === null, app + ': with service workers blocked the add-on takes the blob path', JSON.stringify(sb));
    ok(db.state && db.state.total === 6 && db.state.hello === 'Hello from the package 1.0.0' && db.data.status === 200 && db.job && db.job.sum === 6 && /^blob:/.test(db.job.url), app + ': and works the same: modules, strings, data, a job in a worker', JSON.stringify(db.state));
    ok((await b.page.evaluate(() => window.__pk.caches())).length === 0 && sb.puts === 0, app + ': no cache is made without a controller');
    await b.ctx.close();
  }
} finally {
  await lab.close();
}
const real = problems.filter((p) => !/favicon|Failed to load resource: the server responded with a status of 40[134]/.test(p));
ok(real.length === 0, 'no console errors or page errors', real.slice(0, 5).join(' | '));
console.log((fail ? `FAILED ${fail} of ${pass + fail}` : `passed ${pass}`) + ` (${((Date.now() - T0) / 1000).toFixed(1)} s)`);
process.exit(fail ? 1 : 0);
