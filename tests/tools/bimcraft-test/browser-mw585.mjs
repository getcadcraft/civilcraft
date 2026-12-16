#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw585.mjs — roads and paths from the map (0.14 MW.585): CivilCraft's Address to site, then the site file in BimCraft, in the lab with real clicks.
 *   tools/gpu-remote/run.sh --session mw585 --lab -- tools/bimcraft-test/browser-mw585.mjs [live]
 * The map answer is a saved one (page.route). With `live`, one extra first pass types a town address and asks the live address search and map service once.
 */
import fs from 'node:fs';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';
let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== undefined ? ' (' + JSON.stringify(d).slice(0, 500) + ')' : '')); } };
const LIVE = process.argv.includes('live');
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
fs.mkdirSync('tmp', { recursive: true });
const browser = await launch({ webgl: true });
const problems = [];
const watch = (page, tag) => {
  page.on('console', (m) => { if (m.type() === 'error' && !/429|favicon|Failed to load resource/.test(m.text())) problems.push(tag + ': ' + m.text()); });
  page.on('pageerror', (e) => problems.push(tag + ' pageerror: ' + e.message));
};
const context = async () => {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, serviceWorkers: 'block', acceptDownloads: true });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); } catch { /* */ } });
  await ctx.addCookies(labCookie());
  return ctx;
};
/** CivilCraft ready with the add-on(s) on and Address to site open. */
async function civil(ctx, addons, project) {
  const page = await ctx.newPage(); watch(page, 'civil');
  await page.goto(BASE + '/lab/civilcraft', { waitUntil: 'networkidle' });
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(150); }
  await page.waitForFunction(() => window.civilcraft?.project, null, { timeout: 60000 });
  if (project) { await page.evaluate(async (text) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(text, 'roads.civilcraft'); }, project); await page.waitForTimeout(800); }
  if (await page.$('.nh-offer [data-k="no"]')) await page.click('.nh-offer [data-k="no"]');
  await page.evaluate(() => { window.civilcraft.settings.internet = true; document.querySelector('[data-settings-open]')?.click(); });
  for (const id of addons) {
    await page.waitForSelector('[data-addon-toggle="' + id + '"]', { state: 'attached' });
    await page.evaluate((i) => { const c = document.querySelector('[data-addon-toggle="' + i + '"]'); if (!c.checked) c.click(); }, id);
    await page.waitForFunction((i) => document.querySelector('[data-addon="' + i + '"]')?.dataset.state === 'active', id, { timeout: 20000 });
  }
  await page.evaluate(() => { document.querySelectorAll('dialog[open]').forEach((x) => x.close()); window.civilcraft.command('eg-site'); });
  await page.waitForSelector('[data-eg-st-run]');
  return page;
}
const roadLayersOf = (page) => page.evaluate(() => { const P = window.civilcraft.project; return (P.state.gis?.layers || []).map((l) => ({ id: l.id, name: l.name, geom: l.geom, fill: !!l.symbology?.fill, n: P.gisFeatures.get(l.id).length })); });
/** Hover the middle of the first segment of the named street; → the tooltip's text. */
async function hoverName(page, name) {
  const at = await page.evaluate((nm) => { const P = window.civilcraft.project; for (const l of P.state.gis.layers) { if (l.geom !== 'ln') continue; const f = P.gisFeatures.get(l.id).find((x) => x.p.NAME === nm); if (f) { const c = f.g.c[0], a = c[0], b = c[1], s = window.civilcraft.toScreen(a[0] + (b[0] - a[0]) * 0.7, a[1] + (b[1] - a[1]) * 0.7); return s; } } return null; }, name);
  if (!at) return { at: null, text: '' };
  await page.mouse.move(at.x - 3, at.y); await page.mouse.move(at.x, at.y); await page.waitForTimeout(400);
  return { at, text: await page.evaluate(() => document.querySelector('[data-road-tip]')?.textContent || '') };
}
try {
  if (LIVE) {
    console.log('== the live services, once');
    const ctx = await context(), page = await civil(ctx, ['site-geocode-osm', 'site-osm-roads'], PROJ);
    await page.fill('#eg-st-addr', 'Marktplatz 1, Tübingen'); await page.dispatchEvent('#eg-st-addr', 'change');
    await page.click('[data-eg-st-src="geocode-osm"]');
    await page.waitForFunction(() => Math.abs(Number(document.querySelector('#eg-st-lat').value) - 48.5) < 0.2, null, { timeout: 40000 });
    await page.fill('#eg-st-rad', '100'); await page.dispatchEvent('#eg-st-rad', 'change');
    await page.click('[data-eg-st-src="osm-roads"]');
    await page.waitForFunction(() => window.civilcraft.project.state.gis?.layers?.length >= 1, null, { timeout: 60000 }).catch(() => {});
    const lay = await roadLayersOf(page);
    const names = await page.evaluate(() => { const P = window.civilcraft.project; return [...new Set((P.state.gis?.layers || []).filter((l) => l.geom === 'ln').flatMap((l) => P.gisFeatures.get(l.id).map((f) => f.p.NAME)).filter(Boolean))]; });
    ok(lay.length >= 2 && names.length > 0, 'a typed town address, the live map: streets with names', { lay, names, status: await page.evaluate(() => document.querySelector('[data-eg-st-fetch]')?.parentElement?.querySelector('[aria-live]')?.textContent) });
    console.log('   live: ' + lay.map((l) => l.name + ' ' + l.n).join(', ') + '; names: ' + names.slice(0, 6).join(', '));
    await ctx.close();
  }
  console.log('== CivilCraft, saved answer');
  const ctx = await context();
  await ctx.route('https://overpass-api.de/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: ANSWER }));
  const page = await civil(ctx, ['site-osm-roads'], PROJ);
  await page.fill('#eg-st-lat', String(LAT)); await page.fill('#eg-st-lon', String(LON)); await page.fill('#eg-st-rad', '150');
  for (const k of ['lat', 'lon', 'rad']) await page.dispatchEvent('#eg-st-' + k, 'change');
  await page.click('[data-eg-st-src="osm-roads"]');
  await page.waitForFunction(() => window.civilcraft.project.state.gis?.layers?.length >= 4 && window.civilcraft.project.state.gis.layers.some((l) => l.symbology?.fill), null, { timeout: 20000 }).catch(() => {});
  const lay = await roadLayersOf(page);
  ok(lay.length === 4 && lay[3].geom === 'pg' && lay[3].fill, 'layers by kind plus the filled surfaces', lay);
  await page.evaluate(() => { document.querySelectorAll('dialog[open]').forEach((x) => x.close()); window.civilcraft.view.fit({ minX: -120, minY: -140, maxX: 120, maxY: 140 }); window.civilcraft.setTool('select'); });
  await page.waitForTimeout(1200);
  const h = await hoverName(page, 'Elm Street');
  ok(h.text === 'Elm Street', 'hovering a street shows its name', h);
  await page.screenshot({ path: 'tmp/mw585-1-civil-hover.png' });
  await page.mouse.click(h.at.x, h.at.y); await page.waitForTimeout(500);
  const propsText = () => page.evaluate(() => document.body.innerText);
  ok(/ESTIMATED/.test(await propsText()) && /Elm Street/.test(await propsText()), 'the picked street lists its data in Properties');
  const lane = await hoverName(page, 'Main Road');
  await page.mouse.click(lane.at.x, lane.at.y); await page.waitForTimeout(500);
  const est = await page.evaluate(() => { const i = document.body.innerText.indexOf('ESTIMATED'); return document.body.innerText.slice(i, i + 40); });
  ok(/yes/.test(est), 'a street without a width tag says estimated (ESTIMATED yes) in Properties', est);
  await page.screenshot({ path: 'tmp/mw585-2-civil-props.png' });
  const nAl = await page.evaluate(() => window.civilcraft.project.state.alignments.length);
  await page.click('[data-gis-make-alignment]');
  await page.waitForSelector('[data-alfl-dialog]', { timeout: 8000 }).catch(() => {});
  if (await page.$('[data-alfl-ok]')) { await page.click('[data-alfl-ok]'); await page.waitForTimeout(800); }
  ok(await page.evaluate(() => window.civilcraft.project.state.alignments.length) === nAl + 1, 'Make alignment: an alignment follows the street');
  await page.evaluate(() => { document.querySelectorAll('dialog[open]').forEach((x) => x.close()); window.civilcraft.command('eg-site'); });
  await page.waitForSelector('[data-eg-st-run]'); await page.click('[data-eg-st-run]'); await page.waitForTimeout(500);
  if (await page.$('[data-eg-st-keep]')) { await page.click('[data-eg-st-keep]'); await page.waitForTimeout(500); }
  ok(/OpenStreetMap/.test(await page.evaluate(() => document.querySelector('[data-eg-st-kept]')?.textContent || '')), 'the map credit line is on the site');
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 10000 }), page.click('[data-eg-st-kept-save]')]);
  await dl.saveAs('tmp/mw585-site.ccsite.json');
  const text = fs.readFileSync('tmp/mw585-site.ccsite.json', 'utf8').replace(/^﻿/, ''), exp = JSON.parse(text);
  ok(exp.v === 2 && exp.items.filter((i) => i.kind === 'road').length === 4 && exp.attribution.some((a) => /OpenStreetMap/.test(a)), 'the saved site file: v2, 4 roads, the credit line', { v: exp.v, a: exp.attribution });
  await page.close();

  console.log('== BimCraft');
  const b = await ctx.newPage(); watch(b, 'bim');
  const settled = () => b.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 60000 });
  await b.goto(BASE + '/lab/bimcraft', { waitUntil: 'networkidle' });
  await b.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); for (const k of Object.keys(localStorage)) if (k.startsWith('bc.siteRoads.')) localStorage.removeItem(k); } catch { /* */ } });
  await b.reload({ waitUntil: 'networkidle' });
  while (await b.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await b.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await b.waitForTimeout(150); }
  await b.click('[data-empty] [data-new]'); await b.waitForSelector('dialog.bc-new');
  await b.fill('[data-new-name]', 'Roads'); await b.fill('[data-new-levels]', '2'); await b.fill('[data-new-height]', '3000 mm'); await b.click('[data-new-ok]');
  await b.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  const ifcText = () => b.evaluate(() => { const ed = window.bimcraftMass.api.ed(); return new TextDecoder().decode(ed.api.SaveModel(ed.mid)); });
  const before = await ifcText();
  await b.evaluate(async (t) => { await window.bimcraftSiteContext.receive(new File([t], 'site.ccsite.json', { type: 'application/json' })); }, text);
  await b.waitForSelector('[data-sitectx-dialog][open]');
  const dlg = await b.textContent('[data-sitectx-dialog]');
  ok(await b.isChecked('[data-sitectx-roads]') && /Roads and paths: 4/.test(dlg) && /OpenStreetMap/.test(dlg) && /not added to the IFC/.test(dlg), 'the box has one ticked line for the 4 roads and the credit', dlg.slice(0, 400));
  await b.screenshot({ path: 'tmp/mw585-3-bim-dialog.png' });
  await b.click('[data-sitectx-add]'); await b.waitForTimeout(1500); await settled();
  const st = await b.evaluate(() => ({ r: window.bimcraftSiteRoads.state(), pv: window.bimcraftPlan.view.scene?.siteRoads, v: null, status: document.querySelector('[data-status]')?.textContent }));
  ok(st.r && st.r.roads.length === 4 && st.r.hidden === false && st.pv?.rings?.length === 4 && /OpenStreetMap/.test(st.pv.credit), 'the plan holds 4 road surfaces and center lines with the credit', { status: st.status, n: st.pv?.rings?.length });
  const elm = st.r?.roads.find((r) => r.name === 'Elm Street');
  ok(elm && elm.width === 7500 && Math.abs(elm.line[0][0] + 100000) < 500 && Math.abs(elm.line[0][1]) < 500, 'Elm Street: 7.5 m wide, 100 m west of the origin', elm);
  const after = await ifcText(), n = (s) => (s.match(/^#\d+\s*=/gm) || []).length;
  ok(n(after) === n(before) && !/Elm Street|Park Path/.test(after), 'nothing about the roads is in the IFC file', { before: n(before), after: n(after) });
  const frame = () => b.evaluate(() => window.bimcraftPlan.view.fit({ x0: -130000, y0: -140000, x1: 130000, y1: 140000 }));
  await b.click('[data-model-layout="plan"]'); await b.waitForTimeout(1200); await frame(); await b.waitForTimeout(800);
  await b.screenshot({ path: 'tmp/mw585-4-bim-plan.png' });
  await b.click('[data-model-layout="3d"]'); await b.waitForTimeout(1000);
  // look down on the road surfaces (a new building holds nothing to frame yet)
  await b.evaluate(() => { const v = window.bimcraftRes.api.host.viewer(), g = v.overlays.get('site-roads').children[0].geometry; g.computeBoundingBox(); const c = g.boundingBox.min.clone().add(g.boundingBox.max).multiplyScalar(0.5); v.controls.target.copy(c); v.camera.position.set(c.x + 40, c.y + 260, c.z + 220); v.camera.near = 1; v.camera.far = 5000; v.camera.updateProjectionMatrix(); v.controls.update(); v.render(); });
  await b.waitForTimeout(1500);
  const ov = () => b.evaluate(() => { const v = window.bimcraftRes?.api?.host?.viewer?.() || null; return v ? [...(v.overlays?.keys() || [])] : null; });
  const has3d = await ov();
  if (has3d) ok(has3d.includes('site-roads') && has3d.includes('site-roads-lines'), 'the 3D view has the road surfaces and lines', has3d);
  else console.log('   (no viewer hook: the 3D view is judged from the picture)');
  await b.screenshot({ path: 'tmp/mw585-5-bim-3d.png' });
  await b.click('[data-model-layout="split"]'); await b.waitForTimeout(800); await frame();
  await b.click('[data-res-tools] > summary'); await b.click('[data-mtool="site"]'); await settled();
  ok(await b.isVisible('[data-site-roads-show]') && /OpenStreetMap/.test(await b.textContent('[data-site-roads-credit]')), "the Site tool's row has Show site roads and the credit");
  await b.uncheck('[data-site-roads-show]'); await b.waitForTimeout(600);
  ok(await b.evaluate(() => !window.bimcraftPlan.view.scene?.siteRoads && window.bimcraftSiteRoads.state().hidden === true), 'unticked: the roads leave the plan');
  if (has3d) ok(!(await ov()).some((k) => k.startsWith('site-roads')), 'and the 3D view', await ov());
  await b.screenshot({ path: 'tmp/mw585-6-bim-hidden.png' });
  await b.check('[data-site-roads-show]'); await b.waitForTimeout(600);
  ok(await b.evaluate(() => window.bimcraftPlan.view.scene?.siteRoads?.rings.length === 4), 'ticked again: they are back');
  ok(await b.evaluate(() => Object.keys(localStorage).some((k) => k.startsWith('bc.siteRoads.'))), 'the browser keeps the layer for the project');
  await b.click('[data-site-roads-remove]'); await b.waitForTimeout(600);
  ok(await b.evaluate(() => !window.bimcraftSiteRoads.state() && !window.bimcraftPlan.view.scene?.siteRoads) && !(await b.isVisible('[data-site-roads-show]')), 'Remove site roads takes the layer away');
  console.log('== ModelCraft');
  const m = await ctx.newPage(); watch(m, 'model');
  await m.goto(BASE + '/lab/modelcraft', { waitUntil: 'networkidle' });
  await m.waitForFunction(() => window.modelcraft?.ui?.stage, null, { timeout: 60000 });
  await m.evaluate(async (t) => { const dt = new DataTransfer(); dt.items.add(new File([t], 'site.ccsite.json', { type: 'application/json' })); window.modelcraft.ui.stage.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true })); }, text);
  await m.waitForSelector('[data-sitectx-dialog][open]');
  ok(!!(await m.$('[data-sitectx-roads]')), 'ModelCraft lists the Roads line');
  await m.click('[data-sitectx-add]'); await m.waitForTimeout(1500);
  await m.screenshot({ path: 'tmp/mw585-7-modelcraft.png' });
  ok(/Roads/.test(await m.evaluate(() => document.body.innerText)), 'ModelCraft holds a Roads component');
  console.log('   ' + await machine(b));
  ok(problems.length === 0, 'no console errors', problems.slice(0, 6));
} catch (e) { fail++; console.log('  FAIL ' + e.stack); } finally {
  await browser.close();
}
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
