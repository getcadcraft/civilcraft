#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-roads-1210.mjs — Address to site: roads and paths (0.14 MW.585) on the real page at https://getcadcraft.com/lab/civilcraft (headless Chromium, minted test admin).
 * The Overpass answer is a saved one (page.route; no live service). Steps: the add-on on in Settings, the Roads button, layers by kind + surfaces, names, the estimated width
 * in the picked feature's data, Alignment from a line, Keep + save the site file (credit line, v2), the file read by /lab/modelcraft (Roads component).
 *   flock /var/lock/cmp-browser.lock timeout 280 node tools/civilcraft-test/browser-roads-1210.mjs
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SHOTS = path.join(REPO, 'tmp/shots/roads-1210'); fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0; const T0 = Date.now();
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 600) : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = (cmd) => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), cmd, 'roads1210'], { encoding: 'utf8' }) || '{}');
const LAT = 48, LON = 9, d = (m) => m / 111320, cosL = Math.cos(LAT * Math.PI / 180);
const way = (id, tags, pts) => ({ type: 'way', id, tags, geometry: pts.map(([x, y]) => ({ lon: LON + d(x) / cosL, lat: LAT + d(y) })) });
const ANSWER = JSON.stringify({ elements: [
  way(1, { highway: 'residential', name: 'Elm Street', width: '7.5', surface: 'asphalt' }, [[-100, 0], [100, 0]]),
  way(2, { highway: 'primary', name: 'Main Road', lanes: '4' }, [[0, -120], [0, -60], [30, 0], [30, 120]]),
  way(3, { highway: 'footway', name: 'Park Path' }, [[40, 40], [90, 90]]),
  way(4, { highway: 'residential', name: 'Long Street' }, [[-400, 60], [400, 60]]),
] });
const pts = []; { let n = 1; for (let x = -300; x <= 300; x += 50) for (let y = -300; y <= 300; y += 50) pts.push([String(n++), x, y, 100 + 0.02 * x + 0.01 * y, 'G']); }
const PROJ = JSON.stringify({ format: 'civilcraft-project', version: 1, name: 'roads', units: 'm', points: pts, seq: 900, alignments: [], pads: [], features: [] });
admin('up'); const sess = admin('session');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = []; let asked = 0, askedBody = '';
try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); } catch { /* */ } });
  await ctx.addCookies([{ name: sess.name, value: sess.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  await ctx.route('https://overpass-api.de/**', (route) => { asked++; askedBody = decodeURIComponent(route.request().postData() || ''); route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: ANSWER }); });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto('https://getcadcraft.com/lab/civilcraft', { waitUntil: 'networkidle' });
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(150); }
  await page.waitForFunction(() => window.civilcraft?.project, null, { timeout: 40000 });
  const E = (f, a) => page.evaluate(f, a);
  await E(async (text) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(text, 'roads.civilcraft'); }, PROJ);
  await page.waitForFunction(() => window.civilcraft.project.points.length >= 100); await page.waitForTimeout(600);
  if (await page.$('.nh-offer [data-k="no"]')) await page.click('.nh-offer [data-k="no"]');
  await E(() => { window.civilcraft.settings.internet = true; });
  // 1. the add-on
  await E(() => document.querySelector('[data-settings-open]')?.click());
  await page.waitForSelector('[data-addon-toggle="site-osm-roads"]', { state: 'attached' }).catch(() => {});
  ok(!!(await page.$('[data-addon-toggle="site-osm-roads"]')), 'the Roads add-on is listed in Settings > Add-ons');
  ok(await E(() => !document.querySelector('[data-addon-toggle="site-osm-roads"]')?.checked), 'it is off by default');
  await E(async () => { document.querySelector('[data-addon-toggle="site-osm-roads"]').click(); await new Promise((r) => setTimeout(r, 500)); });
  await page.waitForFunction(() => document.querySelector('[data-addon="site-osm-roads"]')?.dataset.state === 'active', null, { timeout: 15000 }).catch(() => {});
  const stt = await E(() => ({ s: document.querySelector('[data-addon="site-osm-roads"]')?.dataset.state, t: document.querySelector('[data-addon="site-osm-roads"]')?.textContent?.slice(-260) }));
  ok(stt.s === 'active', 'switched on: state active', { stt, problems });
  await page.keyboard.press('Escape'); await E(() => document.querySelectorAll('dialog[open]').forEach((x) => x.close()));
  // 2. Address to site: the Roads button
  await E(() => window.civilcraft.command('eg-site')); await page.waitForSelector('[data-eg-st-run]');
  ok(await E(() => !!document.querySelector('[data-eg-st-src="osm-roads"]')), 'Address to site has a Roads button');
  await page.fill('#eg-st-lat', String(LAT)); await page.fill('#eg-st-lon', String(LON)); await page.fill('#eg-st-rad', '150');
  await page.dispatchEvent('#eg-st-lat', 'change'); await page.dispatchEvent('#eg-st-lon', 'change'); await page.dispatchEvent('#eg-st-rad', 'change');
  await page.click('[data-eg-st-src="osm-roads"]');
  await page.waitForFunction(() => window.civilcraft.project.state.gis?.layers?.length >= 3, null, { timeout: 15000 }).catch(() => {});
  const lay = await E(() => window.civilcraft.project.state.gis.layers.map((l) => ({ id: l.id, name: l.name, geom: l.geom, n: window.civilcraft.project.gisFeatures.get(l.id).length, label: l.label || null })));
  ok(asked === 1 && /way\["highway"\]/.test(askedBody) && /out geom 400/.test(askedBody), 'one request to the map service, highway ways, same limit as buildings', { asked, askedBody });
  ok(lay.map((l) => l.name).join(' | ') === 'Roads: main | Roads: local streets | Roads: paths | Road surfaces', 'layers by kind and the surfaces', lay);
  ok(lay[0].n === 1 && lay[1].n === 2 && lay[2].n === 1 && lay[3].n === 4, 'features per layer: 1 main, 2 local, 1 path, 4 surfaces (the box clip kept the long street)', lay);
  const status = await E(() => document.querySelector('[data-eg-st-fetch]')?.parentElement?.querySelector('[aria-live]')?.textContent || '');
  ok(/4 streets and paths/.test(status) && /3 with an estimated width/.test(status), 'status says how many and how many estimated', status);
  const f = await E(() => { const P = window.civilcraft.project, id = P.state.gis.layers[1].id; return P.gisFeatures.get(id).map((x) => ({ p: x.p, c: x.g.c[0].slice(0, 2) })); });
  const elm = f.find((x) => x.p.NAME === 'Elm Street');
  ok(elm && elm.p.WIDTH === 7.5 && elm.p.ESTIMATED === 'no' && Math.abs(elm.c[0][0] + 100) < 0.5 && Math.abs(elm.c[0][2] - (100 + 0.02 * -100)) < 0.2, 'Elm Street: width 7.5 m from the tag, 100 m west of the point, on the ground (z)', elm);
  const main = await E(() => { const P = window.civilcraft.project; return P.gisFeatures.get(P.state.gis.layers[0].id)[0].p; });
  ok(main.ESTIMATED === 'yes' && main.WIDTH_FROM === 'lanes' && main.WIDTH === 14, 'Main Road: width estimated from 4 lanes', main);
  await page.screenshot({ path: path.join(SHOTS, '00-dialog.png') });
  await page.click('[aria-label="Close"], .cv-win-x, dialog[open] button.cv-x').catch(() => {}); await E(() => { document.querySelectorAll('dialog[open]').forEach((x) => x.close()); });
  await E(() => window.civilcraft.view.fit({ minX: -120, minY: -140, maxX: 120, maxY: 140 })); await page.waitForTimeout(600);
  const dbg = await E(async () => { const GL = await import('/assets/apps/civilcraft/dev/gis-layers.js'); const P = window.civilcraft.project; const sc = GL.gisScene(P, 0.3); return { layers: sc.layers, n: sc.items.length, kinds: [...new Set(sc.items.map((i) => i.kind || i.type))], first: JSON.stringify(sc.items[0]).slice(0, 200), vis: P.state.gis.layers.map((l) => l.visible) }; });
  console.log('  scr', JSON.stringify(await E(() => ({ o: window.civilcraft.toScreen(0, 0), e: window.civilcraft.toScreen(100, 0), zoom: window.civilcraft.view.zoom }))));
  await E(() => { window.civilcraft.view.invalidate(); }); await page.waitForTimeout(900);
  await page.screenshot({ path: path.join(SHOTS, '01-roads-on-plan.png') });
  // 3. pick a center line: Properties lists the data, "estimated" included
  await E(() => { document.querySelectorAll('dialog[open]').forEach((x) => x.close()); window.civilcraft.setTool('select'); });
  const at = await E(() => { const P = window.civilcraft.project, f0 = P.gisFeatures.get(P.state.gis.layers[0].id)[0]; const a = f0.g.c[0][0], b = f0.g.c[0][1]; return window.civilcraft.toScreen((a[0] + b[0]) / 2, (a[1] + b[1]) / 2); });
  await page.mouse.click(at.x, at.y); await page.waitForTimeout(500);
  const props = await E(() => document.querySelector('[data-props], .cv-props-panel, #props')?.textContent || document.body.textContent);
  ok(/Main Road/.test(props) && /ESTIMATED/.test(props) && /lanes/i.test(props), 'the picked center line lists its name and ESTIMATED in Properties', props.slice(0, 300));
  await page.screenshot({ path: path.join(SHOTS, '02-properties.png') });
  // 4. alignment from the picked line
  const nAl = await E(() => window.civilcraft.project.state.alignments.length);
  ok(!!(await page.$('[data-gis-make-alignment]')), 'Properties of a center line has Make alignment');
  await page.click('[data-gis-make-alignment]');
  await page.waitForSelector('[data-alfl-dialog]', { timeout: 6000 }).catch(() => {});
  ok(!!(await page.$('[data-alfl-dialog]')), 'Alignment from a line opens on the picked center line');
  if (await page.$('[data-alfl-ok]')) { await page.click('[data-alfl-ok]'); await page.waitForTimeout(800); }
  const al = await E(() => window.civilcraft.project.state.alignments.map((a) => a.pis.length));
  ok(al.length === nAl + 1 && al[al.length - 1] >= 3, 'an alignment follows the street (' + al.join(',') + ' PIs)', al);
  await page.screenshot({ path: path.join(SHOTS, '03-alignment.png') });
  // 5. hide a layer
  await E(() => { const P = window.civilcraft.project; P.editGis ? null : null; });
  // 6. keep in the file, save the site file
  await E(() => window.civilcraft.command('eg-site')).catch(() => {}); await page.waitForSelector('[data-eg-st-run]');
  await page.click('[data-eg-st-run]'); await page.waitForTimeout(500);
  const keepBtn = await page.$('[data-eg-st-keep]');
  if (keepBtn) { await keepBtn.click(); await page.waitForTimeout(500); }
  const site = await E(() => window.civilcraft.project.state.site && { v: window.civilcraft.project.state.site.v, roads: window.civilcraft.project.state.site.items.filter((i) => i.kind === 'road').length, attr: window.civilcraft.project.state.site.attribution, src: window.civilcraft.project.state.site.sources.map((s) => s.id) });
  ok(site && site.v === 2 && site.roads === 4 && site.attr.some((a) => /OpenStreetMap contributors/.test(a)) && site.src.includes('osm-roads'), 'the site kept in the file: v2, 4 roads, the map credit line, the source', site);
  const kept = await E(() => document.querySelector('[data-eg-st-kept]')?.textContent || '');
  ok(/ODbL/.test(kept) && /OpenStreetMap/.test(kept), 'the credit line is shown on the site', kept.slice(0, 300));
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 8000 }), page.click('[data-eg-st-kept-save]')]);
  const file = path.join(SHOTS, 'site.ccsite.json'); await dl.saveAs(file);
  const exp = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  ok(exp.v === 2 && exp.items.filter((i) => i.kind === 'road').length === 4 && exp.attribution.some((a) => /OpenStreetMap/.test(a)), 'the exported file: v2, 4 roads, credit line', { v: exp.v, a: exp.attribution });
  ok(exp.items.find((i) => i.name === 'Main Road')?.estimated === true && exp.items.find((i) => i.name === 'Elm Street')?.width === 7.5, 'widths and the estimate flag are in the file');
  await page.screenshot({ path: path.join(SHOTS, '04-site-kept.png') });
  // 7. ModelCraft reads the file
  const m = await ctx.newPage();
  m.on('pageerror', (e) => problems.push('mc pageerror: ' + e.message));
  await m.goto('https://getcadcraft.com/lab/modelcraft', { waitUntil: 'networkidle' });
  await m.waitForFunction(() => window.modelcraftSiteContext, null, { timeout: 40000 }).catch(() => {}); console.log('  mc', JSON.stringify(await m.evaluate(() => ({ has: !!window.modelcraftSiteContext, keys: Object.keys(window).filter((k) => /modelcraft|mc[A-Z]/i.test(k)).slice(0, 12) }))), problems.slice(-3));
  await m.waitForFunction(() => window.modelcraft?.ui?.stage, null, { timeout: 30000 });
  await m.evaluate(async (text) => { const dt = new DataTransfer(); dt.items.add(new File([text], 'site.ccsite.json', { type: 'application/json' })); window.modelcraft.ui.stage.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true })); }, JSON.stringify(exp));
  await m.waitForSelector('[data-sitectx-dialog]', { timeout: 8000 }).catch(() => {});
  ok(!!(await m.$('[data-sitectx-roads]')), 'ModelCraft lists the Roads row');
  await m.screenshot({ path: path.join(SHOTS, '05-modelcraft-dialog.png') });
  if (await m.$('[data-sitectx-add]')) { await m.click('[data-sitectx-add]'); await m.waitForTimeout(1000); }
  const made = await m.evaluate(() => document.body.textContent.match(/Added[^.]*\./)?.[0] || '');
  ok(/Added/.test(made), 'ModelCraft adds the ticked ones: ' + made);
  await m.screenshot({ path: path.join(SHOTS, '06-modelcraft-roads.png') });
  // 8. BimCraft reads the file (information list)
  const b = await ctx.newPage();
  b.on('pageerror', (e) => problems.push('bim pageerror: ' + e.message));
  await b.goto('https://getcadcraft.com/lab/bimcraft', { waitUntil: 'networkidle' });
  await b.waitForFunction(() => window.bimcraftSiteContext, null, { timeout: 60000 }).catch(() => {});
  await b.evaluate(async (text) => { await window.bimcraftSiteContext.receive(new File([text], 'site.ccsite.json', { type: 'application/json' })); }, JSON.stringify(exp));
  await b.waitForSelector('[data-sitectx-dialog]', { timeout: 8000 }).catch(() => {});
  const bt = await b.evaluate(() => document.querySelector('[data-sitectx-dialog]')?.textContent || '');
  ok(/Road or path/.test(bt), 'BimCraft lists the roads as information, no error', bt.slice(0, 200));
  await b.screenshot({ path: path.join(SHOTS, '07-bimcraft-dialog.png') });
  ok(problems.filter((p) => !/favicon|net::ERR|Failed to load resource/.test(p)).length === 0, 'no page errors', problems.slice(0, 6));
} finally {
  await browser.close();
  try { admin('down'); } catch { /* */ }
  console.log(`\n${pass} passed, ${fail} failed (${Math.round((Date.now() - T0) / 1000)} s)`);
  process.exitCode = fail ? 1 : 0;
}
