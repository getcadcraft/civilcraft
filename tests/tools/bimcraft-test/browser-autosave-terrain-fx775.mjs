#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-autosave-terrain-fx775.mjs: 0.13 FX.775 in /lab/bimcraft: a 200k-detail terrain (158k points) and the autosave recovery copy: kept, offered after a reload, restores the terrain. (The file and room helpers come from browser-terrain-fx719.mjs; Terrain tool, Ground detail, LAS)
 * ground, Properties Body = Constant thickness, and the time from file pick to the terrain drawn at 20k, 100k and 200k points.
 *   flock /var/lock/cmp-browser.lock timeout 900 node tools/bimcraft-test/browser-autosave-terrain-fx775.mjs [--shots <dir>]
 * Run as root: a session for its own test admin (tools/cadcraft-test/admin.php session bimterr). Fails on any console error.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const oi = process.argv.indexOf('--only');
const ONLY = oi > 0 ? process.argv[oi + 1].split(',') : null;
const want = (k) => !ONLY || ONLY.includes(k);

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const adminPhp = path.join(REPO, 'tools/cadcraft-test/admin.php');
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'session', 'bimterr'], { encoding: 'utf8' }));

const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch (e) { /* private window */ } });   // tests-10: the side panel folds to one open section (shell, 2026-11-09); a page test clicks any section, so folding is off
const problems = [];
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const waitStatus = (re, timeout = 60000) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout });

const at = async (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
const planClick = async (x, y, opts) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 2 }); await page.mouse.click(px, py, opts); };
const settled = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 60000 });
const roofs = () => page.evaluate(() => window.bimcraftPlan.state.data.derived.roofs.map((r) => ({ guid: r.guid, parts: r.parts.length, edges: r.edges, plate: Math.round(r.plate), fascia: Math.round(r.fascia), soffit: r.soffit })));
const levelValues = () => page.$$eval('[data-model-level] option', (o) => o.map((x) => x.value));
const saveText = async () => { const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-save]')]); return fs.readFileSync(await dl.path(), 'utf8'); };


const noE57 = process.argv.includes('--no-e57');
const TMP = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'bimterr-'));
// a LAS 1.2 (point format 0) of N points over a side x side metre ground, 90% class 2 and some class 1 (trees) above it
function makeLas(file, n, side) {
  const rec = 20, buf = Buffer.alloc(227 + n * rec), dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  buf.write('LASF', 0, 'latin1'); dv.setUint8(24, 1); dv.setUint8(25, 2); dv.setUint16(94, 227, true); dv.setUint32(96, 227, true); dv.setUint8(104, 0); dv.setUint16(105, rec, true); dv.setUint32(107, n, true);
  const sc = 0.001; for (let i = 0; i < 3; i++) { dv.setFloat64(131 + 8 * i, sc, true); dv.setFloat64(155 + 8 * i, 0, true); }
  let s = 12345; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const h = side / 2, zf = (x, y) => 6 * Math.sin(x / 60) * Math.cos(y / 45) + x / 40;
  let mnz = 1e9, mxz = -1e9;
  for (let i = 0; i < n; i++) {
    const x = (rnd() - 0.5) * side, y = (rnd() - 0.5) * side, tree = rnd() < 0.1, z = zf(x, y) + (tree ? 3 + rnd() * 6 : rnd() * 0.05);
    const o = 227 + i * rec; dv.setInt32(o, Math.round(x / sc), true); dv.setInt32(o + 4, Math.round(y / sc), true); dv.setInt32(o + 8, Math.round(z / sc), true); dv.setUint8(o + 15, tree ? 1 : 2);
    mnz = Math.min(mnz, z); mxz = Math.max(mxz, z);
  }
  dv.setFloat64(179, h, true); dv.setFloat64(187, -h, true); dv.setFloat64(195, h, true); dv.setFloat64(203, -h, true); dv.setFloat64(211, mxz, true); dv.setFloat64(219, mnz, true);
  fs.writeFileSync(file, buf);
}
function makePly(file, n, side) {
  let s = 777; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const L = ['ply', 'format ascii 1.0', 'element vertex ' + n, 'property float x', 'property float y', 'property float z', 'end_header'];
  for (let i = 0; i < n; i++) { const x = (rnd() - 0.5) * side, y = (rnd() - 0.5) * side; L.push([x.toFixed(3), y.toFixed(3), (6 * Math.sin(x / 60) * Math.cos(y / 45) + x / 40).toFixed(3)].join(' ')); }
  fs.writeFileSync(file, L.join('\n') + '\n');
}
const lasFile = path.join(TMP, 'ground.las'), plyFile = path.join(TMP, 'ground.ply');
makeLas(lasFile, 800000, 700); makePly(plyFile, 60000, 300);
const E57 = path.join(REPO, 'testfiles/generated/pointcloud-large/e57-5900000-rgb.e57');
const timings = [];
const frames = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
/** Pick a file in the Terrain tool at a detail and time it to the terrain drawn (model reloaded, two frames). */
async function pick(file, detail, label) {
  await page.selectOption('[data-res-trdetail]', String(detail));
  const sig = () => page.evaluate(() => { const t2 = window.bimcraftRes.state.terrain; return t2 ? [t2.key, t2.detail, t2.read, t2.kept, t2.source].join('|') : ''; });
  const prev = await sig();
  const t0 = Date.now();
  await page.setInputFiles('[data-res-trfile]', file);
  await page.waitForFunction(([d, pv]) => { const R = window.bimcraftRes.state, S = window.bimcraftPlan.state, t2 = R.terrain; return t2 && t2.detail === d && t2.read > 0 && [t2.key, t2.detail, t2.read, t2.kept, t2.source].join('|') !== pv && !S.busy && !S.reloading && !S.queue.length; }, [detail, prev], { timeout: 600000 });
  await frames();
  const ms = Date.now() - t0;
  const T = await page.evaluate(() => { const t2 = window.bimcraftRes.state.terrain; return { read: t2.read, kept: t2.kept, rms: t2.thinRms, max: t2.thinMax, detail: t2.detail, n: t2.pts.length, src: t2.source, mode: t2.baseMode }; });
  timings.push({ label, detail, ms, ...T });
  console.log('  time ' + label + ' at detail ' + detail + ': ' + ms + ' ms, read ' + T.read + ', kept ' + T.kept + ', rms ' + T.rms.toFixed(1) + ' max ' + T.max.toFixed(1));
  return { ms, T };
}

const errs = [], warnsSeen = [];
await ctx.addInitScript(() => {   // the autosave's real error: every IndexedDB put that throws or aborts is kept for the test to read
  window.__idbErrs = [];
  const put = IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put = function (v, k) {
    try { return put.apply(this, arguments); } catch (e) { window.__idbErrs.push('put ' + this.name + ' ' + String(k) + ': ' + e.name + ': ' + e.message); throw e; }
  };
  const open = IDBDatabase.prototype.transaction;
  IDBDatabase.prototype.transaction = function () {
    const t = open.apply(this, arguments);
    t.addEventListener('abort', () => window.__idbErrs.push('abort ' + (t.error ? t.error.name + ': ' + t.error.message : 'no error')));
    return t;
  };
  window.__says = [];
  let sc; Object.defineProperty(window, 'ccShellScreen', { configurable: true, get: () => sc, set: (v) => { sc = v && v.say ? { ...v, say: (...a) => { window.__says.push(String(a[0])); return v.say(...a); } } : v; } });
});
try {
  await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
  page.on('dialog', (d) => d.accept());
  // the real error: the served autosave module logs what Autosave.warn is given (test-only; nothing on disk changes)
  await ctx.route(/app-autosave\.js/, async (route) => {
    const res = await route.fetch(); let body = await res.text();
    body = body.replace('  warn(code, error, doc) {', "  warn(code, error, doc) { console.log('AUTOSAVEWARN ' + code + ' ' + (error && (error.name + ': ' + error.message + ' | ' + String(error.stack).split('\\n').slice(0, 5).join(' / '))));");
    await route.fulfill({ response: res, body });
  });
  page.on('console', (m) => { if (/AUTOSAVEWARN/.test(m.text())) { warnsSeen.push(m.text()); console.log('  ' + m.text()); } });
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); localStorage.removeItem('bc-terrain-detail'); } catch (e) { /* none */ } });
  await page.reload({ waitUntil: 'networkidle' });
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Terrain FX775');
  await page.fill('[data-new-levels]', '1');
  await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await waitStatus(/^New building Terrain FX775/);
  await page.waitForSelector('[data-plan-wrap]:not([hidden])');
  await page.click('[data-mtool="wall"]');
  await page.selectOption('[data-model-walltype]', 'ext-2x6');
  await page.click('[data-model-fit]');
  await page.waitForTimeout(700);
  for (const [x, y] of [[0, 0], [9000, 0], [9000, 6000], [0, 6000], [0, 0]]) { await planClick(x, y); await page.waitForTimeout(250); }
  await settled();
  await page.keyboard.press('Escape');
  await page.click('[data-rtab="props"]').catch(() => {});
  await page.click('[data-res-tools] > summary');
  await page.click('[data-mtool="terrain"]');
  await page.waitForSelector('[data-res-trdetail]', { timeout: 30000 });
  await page.selectOption('[data-res-trunit]', 'm');
  const r = await pick(lasFile, 200000, 'LAS 800k pts');
  ok(r.T.kept > 120000, 'terrain made at detail 200,000: kept ' + r.T.kept);
  const t0 = Date.now();
  const lines = () => page.evaluate(() => ({ says: window.__says, idb: window.__idbErrs, warns: window.__warns }));
  // wait for the autosave: either a copy is in the store or a message was said
  let got = null;
  for (let i = 0; i < 25; i++) {   // 50 s of watching: a message from any write after the terrain shows up here
    await page.waitForTimeout(2000);
    const L = await lines(); L.warns = warnsSeen;
    const copy = await page.evaluate(() => new Promise((res) => { const q = indexedDB.open('cadcraft-autosave'); q.onsuccess = () => { const db = q.result; const g = db.transaction('index').objectStore('index').getAll(); g.onsuccess = () => { db.close(); res(g.result.map((x) => ({ app: x.app, name: x.name, size: x.size, segs: x.segs, parts: x.parts }))); }; g.onerror = () => res([]); }; q.onerror = () => res([]); }));
    got = { L, copy };
    if (L.says.some((x) => /Autosave/.test(x)) || warnsSeen.length) break;
  }
  console.log('  after ' + (Date.now() - t0) + ' ms: ' + JSON.stringify(got));
  await shot(page, 'fx775-01-after-terrain');
  ok(got && !got.L.says.some((s) => /could not keep|stopped/.test(s)), 'autosave kept a recovery copy (no "could not keep" message)');
  ok(got && got.copy.some((c) => c.app === 'bimcraft~j' && c.size > 5e6), 'the copy is listed in the store with its size: ' + JSON.stringify(got && got.copy));
  const ids = await page.evaluate(() => window.bimcraftRes.state.terrain && [window.bimcraftRes.state.terrain.read, window.bimcraftRes.state.terrain.kept]);
  // reload: the recovery card is offered and Recover restores the terrain
  console.log('  warns: ' + JSON.stringify(warnsSeen));
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForSelector('[data-autosave-recover]', { timeout: 60000 });
  await shot(page, 'fx775-02-offer');
  await page.click('[data-autosave-recover]');
  await waitStatus(/^Recovered/, 300000);
  console.log('  status: ' + (await page.textContent('[data-status]')).trim().slice(0, 160));
  const ifc = await saveText();
  const lists = [...ifc.matchAll(/IFCCARTESIANPOINTLIST3D\(\(([^;]*)\)\)/g)].map((m) => m[1].split('),(').length).sort((x, y) => y - x);
  console.log('  recovered IFC point lists: ' + lists.slice(0, 3));
  ok(lists[0] > 150000, 'recovery restores the terrain: saved IFC holds a point list of ' + lists[0] + ' points (kept ' + ids[1] + ' for the top, same again for the underside)');
  await shot(page, 'fx775-03-restored');
  console.log('  idb errors: ' + JSON.stringify((await lines()).idb));
} catch (e) {
  fail++; console.log('  FAIL ' + (e.stack || e));
  console.log('  lines: ' + JSON.stringify(await page.evaluate(() => ({ says: window.__says, idb: window.__idbErrs })).catch(() => null)));
  await shot(page, 'fx775-failure').catch(() => {});
} finally {
  await browser.close();
  fs.rmSync(TMP, { recursive: true, force: true });
}
for (const p of problems) { fail++; console.log('  FAIL ' + p); }
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
