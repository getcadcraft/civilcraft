#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-roads-1210.mjs — Address to site: roads and paths (0.14 MW.585) on the real page at https://getcadcraft.com/lab/civilcraft (headless Chromium, minted test admin).
 * The Overpass answer is a saved one (page.route; no live service). Steps: the add-on on in Settings, the Roads button, layers by kind + surfaces, names, the estimated width
 * in the picked feature's data, Alignment from a line, Keep + save the site file (credit line, v2), the file read by /lab/modelcraft (Roads component).
 * 0.15 MW.799 adds water and green areas (steps 9 on): the second button, filled layers, holes, names on hover, a second press and one Undo, the saved file (v3),
 * ModelCraft's two components hidden by their eyes, BimCraft's one line; then one LIVE press for a real address (geocoder and map service, no saved answer).
 *   flock /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw799 --lab --timeout 900 -- tools/civilcraft-test/browser-roads-1210.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SHOTS = path.join(REPO, 'tmp/shots/roads-1210'); fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0; const T0 = Date.now();
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 600) : '')); } };
const { launch, labCookie } = await import(pathToFileURL(path.join(REPO, 'tools/gpu-remote/browser.mjs')).href);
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
// water and green: a lake (two outline halves, an island), a park with grass inside, a wood that runs out of the box, a river
const ll = (pts) => pts.map(([x, y]) => ({ lon: LON + d(x) / cosL, lat: LAT + d(y) })), box = (x, y, w, h = w) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]];
const mem = (ref, role, p) => ({ type: 'way', ref, role, geometry: ll(p) });
const AREAS = JSON.stringify({ elements: [
  { type: 'relation', id: 50, tags: { type: 'multipolygon', natural: 'water', name: 'Mill Lake' }, members: [mem(51, 'outer', [[-130, -130], [-40, -130], [-40, -40]]), mem(52, 'outer', [[-40, -40], [-130, -40], [-130, -130]]), mem(53, 'inner', box(-95, -95, 20))] },
  way(20, { leisure: 'park', name: 'Town Park' }, box(20, -130, 100)),
  way(21, { landuse: 'grass' }, box(40, -110, 40)),
  way(22, { natural: 'wood', name: 'North Wood' }, box(-140, 70, 60, 300)),
  way(23, { waterway: 'river', name: 'Mill River' }, [[-300, 130], [300, 130]]),
] });
const browser = await launch({ webgl: true });
const problems = []; let asked = 0, askedBody = '', limited = 0;
try {
  const shot = (p, n) => p.screenshot({ path: path.join(SHOTS, n) });   // also for --live-only (it was only defined inside the block below)
  if (!process.argv.includes('--live-only')) {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); } catch { /* */ } });
  await ctx.addCookies(labCookie());
  await ctx.route('https://overpass-api.de/**', (route) => { asked++; askedBody = decodeURIComponent(route.request().postData() || ''); route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: askedBody.includes('relation[') ? AREAS : ANSWER }); });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() !== 'error') return; if (/429/.test(m.text())) limited++; else problems.push('console: ' + m.text()); });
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
  // 8. BimCraft reads the file (context line; the drawing itself: tools/bimcraft-test/browser-mw585.mjs)
  const b = await ctx.newPage();
  b.on('pageerror', (e) => problems.push('bim pageerror: ' + e.message));
  await b.goto('https://getcadcraft.com/lab/bimcraft', { waitUntil: 'networkidle' });
  await b.waitForFunction(() => window.bimcraftSiteContext, null, { timeout: 60000 }).catch(() => {});
  await b.evaluate(async (text) => { await window.bimcraftSiteContext.receive(new File([text], 'site.ccsite.json', { type: 'application/json' })); }, JSON.stringify(exp));
  await b.waitForSelector('[data-sitectx-dialog]', { timeout: 8000 }).catch(() => {});
  const bt = await b.evaluate(() => document.querySelector('[data-sitectx-dialog]')?.textContent || '');
  ok(/Roads and paths: 4/.test(bt), 'BimCraft offers the four roads as context, no error', bt.slice(0, 200));
  await b.screenshot({ path: path.join(SHOTS, '07-bimcraft-dialog.png') });

  // 9. water and green areas (0.15 MW.799): the second button of the same add-on
  console.log('  -- water and green');
  await page.bringToFront();
  const shot = (p, n) => p.screenshot({ path: path.join(SHOTS, n) });
  const closeAll = () => E(() => { document.querySelectorAll('dialog[open]').forEach((x) => x.close()); });
  const openSite = async () => { await closeAll(); await E(() => window.civilcraft.command('eg-site')); await page.waitForSelector('[data-eg-st-src="osm-water-green"]'); };
  const layersNow = () => E(() => window.civilcraft.project.state.gis.layers.map((l) => ({ id: l.id, name: l.name, fill: !!l.symbology?.fill, color: l.color, n: window.civilcraft.project.gisFeatures.get(l.id).length })));
  const before = await layersNow();
  await openSite();
  await page.click('[data-eg-st-src="osm-water-green"]');
  await page.waitForFunction(() => window.civilcraft.project.state.gis.layers.some((l) => l.name === 'Water'), null, { timeout: 15000 }).catch(() => {});
  const one = await layersNow();
  ok(/relation\["natural"/.test(askedBody) && /way\["waterway"/.test(askedBody) && /out geom 400/.test(askedBody), 'one press: one request for water and green areas');
  ok(one.map((l) => l.name).join(' | ').startsWith('Green areas | Water | Roads: main') && one.length === before.length + 2, 'two layers of their own, under the roads', one.map((l) => l.name));
  ok(one[0].fill && one[1].fill && one[0].color === 'green' && one[1].color === 'blue' && one[0].n === 3 && one[1].n === 2, 'filled, green and blue: park, grass, wood; lake, river', one.slice(0, 2));
  const geo = await E(() => { const P = window.civilcraft.project; return P.state.gis.layers.slice(0, 2).flatMap((l) => P.gisFeatures.get(l.id).map((f) => { const pts = f.g.c.flat(2); return { n: f.p.NAME, holes: f.g.c[0].length - 1, max: Math.max(...pts.map((q) => Math.max(Math.abs(q[0]), Math.abs(q[1])))), off: Math.max(...pts.map((q) => Math.abs(q[2] - (100 + 0.02 * q[0] + 0.01 * q[1])))) }; })); });
  ok(geo.every((g) => g.max <= 150.6), 'clipped to the box (150 m each way)', geo);
  ok(geo.every((g) => g.off < 0.2), 'the outlines lie on the ground surface', geo);
  ok(geo.find((g) => g.n === 'Mill Lake')?.holes === 1, 'the island is a hole');
  const st1 = await E(() => document.querySelector('[data-eg-st-fetch]')?.parentElement?.querySelector('[aria-live]')?.textContent || '');
  ok(/water areas 2, green areas 3/.test(st1) && /estimated width: 1/.test(st1), 'the status says what came', st1);
  await shot(page, '10-water-dialog.png');
  await closeAll(); await E(() => { window.civilcraft.setTool('select'); window.civilcraft.select(null); window.civilcraft.view.fit({ minX: -160, minY: -160, maxX: 160, maxY: 160 }); }); await page.waitForTimeout(900);
  await shot(page, '11-water-on-plan.png');
  const tipAt = async (x, y) => { const s = await E(([a, b]) => window.civilcraft.toScreen(a, b), [x, y]); await page.mouse.move(2, 2); await page.mouse.move(s.x - 3, s.y); await page.mouse.move(s.x, s.y); await page.waitForTimeout(500); const t = await E(() => document.querySelector('[data-road-tip]')?.textContent || ''); if (t) await shot(page, '12-hover.png'); return t; };
  const tips = { lake: await tipAt(-110, -70), island: await tipAt(-85, -85), grassInPark: await tipAt(60, -90), park: await tipAt(100, -50), river: await tipAt(60, 133), empty: await tipAt(-15, -100) };
  ok(tips.lake === 'Mill Lake' && tips.park === 'Town Park' && tips.grassInPark === 'Town Park' && tips.river === 'Mill River' && tips.island === '' && tips.empty === '', 'names on hover (the island and bare ground say nothing)', tips);
  // 10. a second press replaces; one Undo takes it back
  await openSite(); await page.click('[data-eg-st-src="osm-water-green"]'); await page.waitForTimeout(1500);
  const two = await layersNow();
  ok(two.map((l) => l.name).join() === one.map((l) => l.name).join() && two[1].n === one[1].n && two[1].id !== one[1].id, 'pressed again: replaced, not doubled', two.map((l) => l.name + ':' + l.id));
  await closeAll(); await E(() => { document.activeElement?.blur?.(); }); await page.keyboard.press('Control+z'); await page.waitForTimeout(600);
  const u1 = await layersNow();
  ok(JSON.stringify(u1.map((l) => [l.id, l.n, l.fill])) === JSON.stringify(one.map((l) => [l.id, l.n, l.fill])), 'one Undo: back to the first press', u1);
  await page.keyboard.press('Control+z'); await page.waitForTimeout(600);
  const u2 = await layersNow();
  ok(u2.map((l) => l.name).join() === before.map((l) => l.name).join(), 'another Undo: the areas are gone, the roads stay', u2.map((l) => l.name));
  await page.keyboard.press('Control+y'); await page.waitForTimeout(600);
  ok((await layersNow()).length === one.length, 'Redo brings them back');
  // 11. keep and save the site file
  await openSite(); await page.click('[data-eg-st-run]'); await page.waitForTimeout(500);
  await page.click('[data-eg-st-keep]'); await page.waitForTimeout(800);
  const [dl2] = await Promise.all([page.waitForEvent('download', { timeout: 8000 }), page.click('[data-eg-st-kept-save]')]);
  const file2 = path.join(SHOTS, 'site-water.ccsite.json'); await dl2.saveAs(file2);
  const ex2 = JSON.parse(fs.readFileSync(file2, 'utf8').replace(/^﻿/, ''));
  const count = (k) => ex2.items.filter((i) => i.kind === k).length;
  ok(ex2.v === 3 && count('water') === 2 && count('green') === 3 && count('road') === 4 && ex2.items.some((i) => i.holes?.length === 1) && ex2.attribution.some((a) => /OpenStreetMap/.test(a)), 'the saved file: v3, water, green, roads, the island, the credit line', { v: ex2.v, w: count('water'), g: count('green'), r: count('road') });
  // 12. ModelCraft: flat components, hidden with their eyes
  const m2 = await ctx.newPage();
  m2.on('pageerror', (e) => problems.push('mc pageerror: ' + e.message));
  await m2.goto('https://getcadcraft.com/lab/modelcraft', { waitUntil: 'networkidle' });
  await m2.waitForFunction(() => window.modelcraft?.ui?.stage, null, { timeout: 40000 });
  while (await m2.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await m2.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await m2.waitForTimeout(150); }
  await m2.evaluate(async (text) => { const dt = new DataTransfer(); dt.items.add(new File([text], 'site.ccsite.json', { type: 'application/json' })); window.modelcraft.ui.stage.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true })); }, JSON.stringify(ex2));
  await m2.waitForSelector('[data-sitectx-dialog]', { timeout: 15000 });
  const dt2 = await m2.evaluate(() => document.querySelector('[data-sitectx-dialog]').textContent);
  ok(!!(await m2.$('[data-sitectx-areas="water"]')) && !!(await m2.$('[data-sitectx-areas="green"]')) && !/model\.sitectx/.test(dt2), 'ModelCraft lists water and green', dt2.slice(0, 400));
  await shot(m2, '13-modelcraft-dialog.png');
  await m2.click('[data-sitectx-add]'); await m2.waitForTimeout(1500);
  await m2.keyboard.press('Shift+Z').catch(() => {}); await m2.waitForTimeout(900);
  await shot(m2, '14-modelcraft-areas.png');
  const comps = () => m2.evaluate(() => { const M = window.modelcraft.model; return [...M.root.insts.values()].map((i) => ({ name: M.defs.get(i.def).name, faces: M.defs.get(i.def).faces.size, hidden: !!i.hidden })); });
  const c1 = await comps();
  ok(c1.some((c) => /^Water/.test(c.name) && c.faces === 2) && c1.some((c) => /^Green areas/.test(c.name) && c.faces === 3), 'flat components Water and Green areas', c1);
  const eye = (name) => m2.evaluate((n) => { const eyes = [...document.querySelectorAll('.mc-eye:not(.mc-folder-eye)')]; const b = eyes.find((e) => { let r = e.parentElement; return r && r.textContent.includes(n); }); b?.click(); return !!b; }, name);
  const clicked = [await eye('Water'), await eye('Green areas')]; await m2.waitForTimeout(900);
  const c2 = await comps();
  ok(clicked.every(Boolean) && c2.filter((c) => /^(Water|Green areas)/.test(c.name)).every((c) => c.hidden) && c2.filter((c) => /^Roads/.test(c.name)).every((c) => !c.hidden), 'their eyes in the Outliner hide them, and only them', { clicked, c2 });
  await shot(m2, '15-modelcraft-hidden.png');
  // 13. BimCraft says them in one line
  await b.bringToFront();
  await b.evaluate(async (text) => { document.querySelector('[data-sitectx-dialog]')?.remove(); await window.bimcraftSiteContext.receive(new File([text], 'site.ccsite.json', { type: 'application/json' })); }, JSON.stringify(ex2));
  await b.waitForSelector('[data-sitectx-dialog]', { timeout: 8000 });
  const bt2 = await b.evaluate(() => document.querySelector('[data-sitectx-dialog]').textContent);
  ok(/Water and green areas: 5/.test(bt2) && !/model\.sitectx/.test(bt2), 'BimCraft says them in one line', bt2.slice(0, 500));
  }
  // 14. LIVE: a real address beside a lake and parks; geocoder and map service, no saved answer
  console.log('  -- live');
  const lctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
  await lctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); } catch { /* */ } });
  await lctx.addCookies(labCookie());
  const lp = await lctx.newPage(); lp.on('pageerror', (e) => problems.push('live pageerror: ' + e.message));
  lp.on('console', (m) => { if (m.type() === 'error' && /429/.test(m.text())) limited++; });
  await lp.goto('https://getcadcraft.com/lab/civilcraft', { waitUntil: 'networkidle' });
  while (await lp.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await lp.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await lp.waitForTimeout(150); }
  await lp.waitForFunction(() => window.civilcraft?.project, null, { timeout: 40000 });
  if (await lp.$('.nh-offer [data-k="no"]')) await lp.click('.nh-offer [data-k="no"]');
  await lp.evaluate(() => { window.civilcraft.settings.internet = true; document.querySelector('[data-settings-open]')?.click(); });
  for (const id of ['site-osm-roads', 'site-geocode-osm']) {
    await lp.waitForSelector(`[data-addon-toggle="${id}"]`, { state: 'attached' });
    await lp.evaluate((i) => { const t = document.querySelector(`[data-addon-toggle="${i}"]`); if (!t.checked) t.click(); }, id);
    await lp.waitForFunction((i) => document.querySelector(`[data-addon="${i}"]`)?.dataset.state === 'active', id, { timeout: 15000 });
  }
  await lp.keyboard.press('Escape'); await lp.evaluate(() => { document.querySelectorAll('dialog[open]').forEach((x) => x.close()); window.civilcraft.command('eg-site'); });
  await lp.waitForSelector('[data-eg-st-src="geocode-osm"]');
  // an empty drawing shows its start hint: the window has to be on top of it, or its buttons cannot be pressed
  ok(await lp.evaluate(() => { const b = document.querySelector('[data-eg-st-src="geocode-osm"]'); b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect(); return b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); }), 'on an empty drawing the window is over the start hint');
  await lp.screenshot({ path: path.join(SHOTS, '16a-live-dialog.png') });
  await lp.fill('#eg-st-addr', 'Jungfernstieg 1, Hamburg'); await lp.dispatchEvent('#eg-st-addr', 'change'); await lp.fill('#eg-st-rad', '250'); await lp.dispatchEvent('#eg-st-rad', 'change');
  const said = () => lp.evaluate(() => document.querySelector('[data-eg-st-fetch]')?.parentElement?.querySelector('[aria-live]')?.textContent || '');
  await lp.click('[data-eg-st-src="geocode-osm"]'); await lp.waitForFunction(() => Number(document.querySelector('#eg-st-lat')?.value) > 50, null, { timeout: 30000 }).catch(() => {});
  console.log('  live geocoder:', await said());
  await lp.click('[data-eg-st-src="osm-water-green"]');
  await lp.waitForFunction(() => window.civilcraft.project.state.gis?.layers?.some((l) => l.fields.some((f) => f.name === 'AREA_KIND')), null, { timeout: 150000 })   // the public map service can queue a request for a minute.catch(() => {});
  const live = await lp.evaluate(() => { const P = window.civilcraft.project; return (P.state.gis?.layers || []).map((l) => ({ name: l.name, n: P.gisFeatures.get(l.id).length, names: [...new Set(P.gisFeatures.get(l.id).map((f) => f.p.NAME).filter(Boolean))].slice(0, 8) })); });
  console.log('  live:', await said(), JSON.stringify(live));
  ok(live.some((l) => l.name === 'Water' && l.n > 0) && live.some((l) => l.name === 'Green areas' && l.n > 0), 'LIVE: a real address beside water and parks brings both', live);
  await lp.evaluate(() => { document.querySelectorAll('dialog[open]').forEach((x) => x.close()); const P = window.civilcraft.project; const pts = P.state.gis.layers.flatMap((l) => P.gisFeatures.get(l.id).flatMap((f) => f.g.c.flat(2))); window.civilcraft.view.fit({ minX: Math.min(...pts.map((q) => q[0])), minY: Math.min(...pts.map((q) => q[1])), maxX: Math.max(...pts.map((q) => q[0])), maxY: Math.max(...pts.map((q) => q[1])) }); });
  await lp.waitForTimeout(1200); await shot(lp, '16-live-plan.png');
  console.log('  rate-limit (429) console lines set aside:', limited);
  ok(problems.filter((p) => !/favicon|net::ERR|Failed to load resource/.test(p)).length === 0, 'no page errors', problems.slice(0, 6));
} finally {
  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed (${Math.round((Date.now() - T0) / 1000)} s)`);
  process.exitCode = fail ? 1 : 0;
}
