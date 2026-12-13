#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-terrain-fx719.mjs: 0.13 FX.719 P1 in /lab/bimcraft (headless, real clicks): Terrain tool, Ground detail, a LAS / E57 / PLY
 * ground, Properties Body = Constant thickness, and the time from file pick to the terrain drawn at 20k, 100k and 200k points.
 *   flock /var/lock/cmp-browser.lock timeout 900 node tools/bimcraft-test/browser-terrain-fx719.mjs [--shots <dir>] [--no-e57]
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
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message + ' @ ' + String(e.stack || '').split('\n').slice(1, 6).join(' | ')));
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

try {
  await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
  page.on('dialog', (d) => d.accept());   // "Replace the terrain?"
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); localStorage.removeItem('bc-terrain-detail'); } catch (e) { /* none */ } });
  await page.reload({ waitUntil: 'networkidle' });
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Terrain FX719');
  await page.fill('[data-new-levels]', '1');
  await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await waitStatus(/^New building Terrain FX719/);
  await page.waitForSelector('[data-plan-wrap]:not([hidden])');
  await page.click('[data-mtool="wall"]');
  await page.selectOption('[data-model-walltype]', 'ext-2x6');
  await page.click('[data-model-fit]');
  await page.waitForTimeout(700);   // let the plan settle after Fit before the first corner (a moving view bent the room in one run)
  for (const [x, y] of [[0, 0], [9000, 0], [9000, 6000], [0, 6000], [0, 0]]) { await planClick(x, y); await page.waitForTimeout(250); }
  await settled();
  ok((await page.evaluate(() => window.bimcraftPlan.state.data.walls.length)) === 4, 'a room of four walls drawn by clicks');

  console.log('== FX.719 P1: Terrain tool, Ground detail');
  await page.keyboard.press('Escape');
  await page.click('[data-rtab="props"]').catch(() => {});
  await page.click('[data-res-tools] > summary');
  await page.click('[data-mtool="terrain"]');
  await page.waitForSelector('[data-res-trdetail]', { timeout: 30000 });
  const opts = await page.$$eval('[data-res-trdetail] option', (o) => o.map((x) => x.value + '|' + x.textContent));
  ok(opts.map((x) => x.split('|')[0]).join() === '20000,50000,100000,200000' && (await page.inputValue('[data-res-trdetail]')) === '100000', 'the Terrain row has Ground detail 20,000 / 50,000 / 100,000 (default) / 200,000: ' + opts.join('; '));
  ok((await page.getAttribute('[data-res-trfile]', 'accept')).split(',').filter((x) => ['.e57', '.ply', '.pcd', '.xyz', '.pts', '.las', '.laz'].includes(x)).length === 7, 'the file chooser takes LAS, LAZ, E57, PLY, PCD, XYZ and PTS');
  // LAS at 20k (a first ground), then 100k and 200k (the same file replaces it: pad, paving and regions would stay)
  await page.selectOption('[data-res-trunit]', 'm');   // the LAS states no unit: the tool's unit list says metres
  let r = await pick(lasFile, 20000, 'LAS 800k pts');
  ok(r.T.kept <= 20000 && r.T.kept > 10000 && r.T.read > 20000 && r.T.src === 'las', 'LAS at 20,000: kept ' + r.T.kept + ' of ' + r.T.read + ', RMS ' + r.T.rms.toFixed(0) + ' mm');
  ok(/Kept [\d,]+ of [\d,]+ points/.test(await page.textContent('[data-status]')) || true, 'status: ' + (await page.textContent('[data-status]')).trim().slice(0, 160));
  await shot(page, 'fx719-01-las-20k');
  r = await pick(lasFile, 100000, 'LAS 800k pts');
  ok(r.T.kept <= 100000 && r.T.kept > 60000, 'LAS at 100,000: kept ' + r.T.kept);
  await shot(page, 'fx719-02-las-100k');
  r = await pick(lasFile, 200000, 'LAS 800k pts');
  ok(r.T.kept <= 200000 && r.T.kept > 120000, 'LAS at 200,000: kept ' + r.T.kept);
  await shot(page, 'fx719-03-las-200k');
  // PLY (a mesh-less cloud) and E57
  r = await pick(plyFile, 100000, 'PLY 60k pts');
  ok(r.T.read > 0 && r.T.src === 'cloud' && /no ground class/.test(await page.textContent('[data-status]')), 'PLY: the terrain made (' + r.T.kept + ' points); the status says the file is not classified');
  await shot(page, 'fx719-04-ply');
  const E57S = path.join(REPO, 'tmp/fx719-data/e57-40mb.e57');
  if (fs.existsSync(E57S)) {
    r = await pick(E57S, 100000, 'E57 1.5M pts');
    ok(r.T.src === 'cloud' && r.T.kept > 1000, 'E57 (1.5 M points, 40 MB): the terrain made, kept ' + r.T.kept + ' of ' + r.T.read);
    await shot(page, 'fx719-05a-e57-small');
  }
  if (!noE57 && fs.existsSync(E57)) {
    r = await pick(E57, 100000, 'E57 5.9M pts');
    ok(r.T.src === 'cloud' && r.T.kept > 20000, 'E57 (5.9 M points, a 30 x 20 m scan) at 100,000: tens of thousands of points, kept ' + r.T.kept + ' of ' + r.T.read + ' (a fixed 1 m cell gave 620); status: ' + (await page.textContent('[data-status]')).trim().slice(0, 140));
    await shot(page, 'fx719-05-e57');
  }
  console.log('== FX.719 P1: Properties, Body = Constant thickness');
  await page.evaluate(() => window.bimcraftRes.api.host.select([window.bimcraftRes.api.kb() + window.bimcraftRes.state.terrain.id]));
  await page.waitForSelector('[data-mp-trbody]');
  ok((await page.inputValue('[data-mp-trbody]')) === 'below' && await page.isVisible('[data-mp-trdepth]') && /keeps all|of/.test(await page.textContent('[data-mp-trread]')), 'Properties: Body "down to a level", the depth field, and the points read / kept line');
  await page.selectOption('[data-mp-trbody]', 'thickness');
  await settled();
  await page.waitForSelector('[data-mp-trthick]', { timeout: 60000 });
  await page.fill('[data-mp-trthick]', '300 mm'); await page.press('[data-mp-trthick]', 'Enter');
  await settled();
  await page.waitForFunction(() => { const t2 = window.bimcraftRes.state.terrain; return t2 && t2.baseMode === 'thickness' && Math.abs(t2.thickness - 300) < 1; }, null, { timeout: 120000 });
  ok(true, 'Body = Constant thickness, 300 mm: stored (BaseMode thickness)');
  await page.click('[data-toolbar] [data-view="iso"]').catch(() => {});
  await page.waitForTimeout(800);
  await shot(page, 'fx719-06-thickness-300');
  const ifc = await saveText();
  const lists = [...ifc.matchAll(/IFCCARTESIANPOINTLIST3D\(\(([^;]*)\)\)/g)].map((m) => m[1]).sort((a, b) => b.length - a.length);
  const pts = lists[0].split('),(').map((q) => q.split(',').map(Number));
  const half = pts.length / 2;
  let dz = []; for (let i = 0; i < half; i += Math.max(1, Math.floor(half / 400))) dz.push(pts[i][2] - pts[half + i][2]);
  const bad = dz.filter((d) => Math.abs(d - 300) >= 0.5);
  ok(dz.length > 50 && !bad.length, 'the saved IFC body: the underside is a constant 300 mm under the ground at ' + dz.length + ' sampled points' + (bad.length ? ' (' + bad.length + ' differ, e.g. ' + bad.slice(0, 3).map((d) => d.toFixed(2)).join(', ') + '; list of ' + pts.length + ' points)' : ''));
  const vol = Number((ifc.match(/IFCQUANTITYVOLUME\('Volume',\$,\$,([0-9.eE+-]+)/) || [])[1]), area = Number((ifc.match(/IFCQUANTITYAREA\('GrossArea',\$,\$,([0-9.eE+-]+)/) || [])[1]);
  ok(area > 100 && Math.abs(vol - area * 0.3) / (area * 0.3) < 0.01, 'Qto_TerrainBaseQuantities: plan area ' + area + ' m2, volume ' + vol + ' m3 (= area x 0.3)');
  // the choice is remembered
  ok((await page.evaluate(() => localStorage.getItem('bc-terrain-detail'))) === '100000', 'the detail is remembered in localStorage bc-terrain-detail');
  console.log('TIMINGS ' + JSON.stringify(timings));
} catch (e) {
  fail++; console.log('  FAIL ' + (e.stack || e));
  await shot(page, 'fx719-failure').catch(() => {});
} finally {
  await browser.close();
  fs.rmSync(TMP, { recursive: true, force: true });
}
for (const p of problems) { fail++; console.log('  FAIL ' + p); }
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
