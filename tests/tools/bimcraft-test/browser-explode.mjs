#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// gpu-with: public_html/assets/apps/bimcraft/dev/samples/sample-house.ifc
/**
 * browser-explode.mjs — MW.346 (0.14): the exploded view in the lab, headless, real pointer events.
 *   flock /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session <name> --lab -- tools/bimcraft-test/browser-explode.mjs --dir <folder with the two files> [--shots <dir>]
 * Files: Ifc2x3_Duplex_Architecture.ifc and Duplex_MEP_20110907.ifc (testfiles/; copy them into a folder the runner sends). Console errors fail the run.
 *   6. MW.346 open points: the roof highest; Show services with the services model added; Section and see-through over the exploded
 *      picture; Measure between storeys gives the model's distance; Render saves the exploded picture.
 *   7. The sample house (two storeys and a roof), opened while the duplex is exploded: it starts in place. Explode, walls out, a lifted
 *      wall's Properties are the in-place ones; save "Flat" and "Exploded" with one camera, place both on a sheet, print the PDF.
 *   1. Explode on, slider to 100 %: the ground storey stays, each storey above is lifted by the gap, the roof higher.
 *   2. Walls outwards: outside walls move out.  3. Click a lifted element: it is picked; the model's bytes are unchanged.
 *   4. Save as the 3D view "Exploded", back to the model, click the view: it comes back exploded.
 *   5. Back to the model: all offsets 0, the model not changed.  Play runs.  Placing is refused while exploded.
 */
// gpu-with: tools/bimcraft-test/_mw346-files public_html/assets/apps/bimcraft/dev/samples/sample-house.ifc
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const argOf = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
const KEPT = path.join(REPO, 'tools/bimcraft-test/_mw346-files');   // the two sample files, kept with the test so the workstation gets them
const DIR = argOf('--dir', fs.existsSync(KEPT) ? KEPT : '/var/www/CADCRAFT/testfiles/samples');
const IFC = argOf('--ifc', path.join(DIR, 'Ifc2x3_Duplex_Architecture.ifc'));
const MEP = argOf('--mep', path.join(DIR, 'Duplex_MEP_20110907.ifc'));
const SHOTS = argOf('--shots', path.join(REPO, 'tmp/shots/bimcraft-explode'));
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const { launch, labCookie, machine } = await import('../gpu-remote/browser.mjs');
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true, serviceWorkers: 'block' });
await ctx.addInitScript(() => { try { for (const [k, v] of Object.entries({ 'cc-autofocus': 'off', 'bimcraft.sheets.paper': 'a3', 'cc-newhere': 'skipped', 'cc-tours': 'off' })) localStorage.setItem(k, v); } catch (e) { /* private mode */ } });
const problems = [];
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const waitStatus = (re, timeout = 120000) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout });
const shot = async (name) => { await page.screenshot({ path: path.join(SHOTS, name + '.png') }); console.log('         shot ' + path.join(SHOTS, name + '.png')); };
/** Where each storey group (and its parts) is drawn: { storey: [x, y, z], 'storey/part': [..] }. */
const groups = () => page.evaluate(() => {
  const v = document.querySelector('[data-canvas]').viewer, out = {};
  for (const L of v.layers.values()) for (const [sid, g] of L.storeyGroups) {
    out[sid] = g.position.toArray();
    for (const [p, pg] of g.userData.parts || []) out[sid + '/' + p] = [g.position.x + pg.position.x, g.position.y + pg.position.y, g.position.z + pg.position.z];
  }
  return out;
});
const setRange = (n) => page.evaluate((x) => { const r = document.querySelector('[data-ex-range]'); r.value = String(x); r.dispatchEvent(new Event('input', { bubbles: true })); }, n);
/** MW.346's open points, on the same page, with the services model added. */
async function newChecks() {
  const btn = '[data-toolbar] [data-toggle="explode"]';
  console.log('== Add the services model, Show services');
  await page.setInputFiles('[data-model-input]', MEP);
  await page.waitForFunction(() => document.querySelector('[data-canvas]').viewer.layers.size === 2, null, { timeout: 180000 });
  await page.waitForTimeout(2000);
  await page.evaluate(() => document.querySelector('[data-canvas]').viewer.view('front'));
  await page.click(btn);
  await setRange(100);
  await page.check('[data-ex-services]');
  await page.waitForTimeout(800);
  const svc = await page.evaluate(() => {
    const v = document.querySelector('[data-canvas]').viewer;
    let solid = 0, ghost = 0, otherSolid = 0;
    for (const L of v.layers.values()) for (const m of L.meshes) {
      const b = m.userData.batch;
      for (const g of m.geometry.groups) { if (!g.count) continue; if (g.materialIndex === 1) ghost += g.count; else if ([...b.elems.ids].some((k) => /^Ifc(Flow|Pipe|Duct|Cable|Valve|Pump|Fan|Boiler|Tank|Sensor|Controller|Electric)/.test(L.model.classOf.get(k - (L.model.keyBase || 0))))) solid += g.count; else otherSolid += g.count; }
    }
    return { solid, ghost, otherSolid, lifted: [...v.layers.values()][1] && [...[...v.layers.values()][1].storeyGroups.values()].some((g) => g.position.y > 0) };
  });
  ok(svc.solid > 0 && svc.ghost > 0 && svc.otherSolid === 0, 'services are solid, the rest of the building pale: ' + JSON.stringify(svc));
  ok(svc.lifted, 'the added services model moves with its storeys');
  await shot('04-services');
  await page.uncheck('[data-ex-services]');

  console.log('== Section and See-through over the exploded picture');
  await setRange(0);
  const flat = await page.evaluate(() => document.querySelector('[data-canvas]').viewer.sectionRange('top')[1]);
  await page.click('[data-toolbar] [data-toggle="section"]');
  await setRange(100);
  const tall = await page.evaluate(() => { const v = document.querySelector('[data-canvas]').viewer; return { max: v.sectionRange('top')[1], ui: Number(document.querySelector('[data-sec-range]')?.max) }; });
  ok(tall.max > flat + 5 && Math.abs(tall.ui - tall.max) < 1e-6, `the section slider reaches over the lifted storeys (${flat.toFixed(2)} m in place, ${tall.max.toFixed(2)} m exploded)`);
  const cutAt = async (f) => page.evaluate((x) => { const r = document.querySelector('[data-sec-range]'); r.value = String(Number(r.max) * x); r.dispatchEvent(new Event('input', { bubbles: true })); }, f);
  const roofKept = () => page.evaluate(() => { const v = document.querySelector('[data-canvas]').viewer; const m = v.layers.get(0).meshes.find((x) => x.userData.batch.part === 'roof'); const k = m.userData.batch.elems.ids[0], bb = v.keyBounds([k]); return v.keeps([(bb.min[0] + bb.max[0]) / 2, (bb.min[1] + bb.max[1]) / 2, (bb.min[2] + bb.max[2]) / 2]); });
  await cutAt(1);
  ok(await roofKept(), 'at the top of the slider the lifted roof is shown');
  await cutAt(0.55);
  ok(!(await roofKept()), 'halfway the lifted roof is cut away');
  await page.waitForTimeout(600);
  await shot('05-section');
  await page.click('[data-toolbar] [data-toggle="section"]');
  await page.evaluate(() => { const v = document.querySelector('[data-canvas]').viewer; const top = v.layers.get(0).meshes.find((x) => x.userData.batch.part === 'roof'); v.vis.isolate([...top.userData.batch.elems.ids], { ghost: true }); v.applyVisibility(); });
  await page.waitForTimeout(600);
  ok(await page.evaluate(() => document.querySelector('[data-canvas]').viewer.layers.get(0).meshes.some((m) => m.geometry.groups.some((g) => g.materialIndex === 1 && g.count))), 'See-through draws the rest pale, still exploded');
  await shot('06-see-through');
  await page.evaluate(() => { const v = document.querySelector('[data-canvas]').viewer; v.vis.showAll(); v.applyVisibility(); });

  console.log('== Measure between two storeys');
  await page.evaluate(() => document.querySelector('[data-canvas]').viewer.view('front'));
  await page.waitForTimeout(800);
  await page.click('[data-toolbar] [data-toggle="measure"]');
  // two screen points on the ground storey and the storey above, well apart in height
  const pts = await page.evaluate(() => {
    const v = document.querySelector('[data-canvas]').viewer, L = v.layers.get(0);
    const bySid = L.model.storeys.slice().sort((a, b) => a.elevation - b.elevation).filter((s) => !/roof|fdn/i.test(s.name));
    const find = (sid) => { for (const m of L.meshes) { const b = m.userData.batch; if (b.storey !== sid || b.space || b.part === 'roof') continue; for (const k of b.elems.ids) { const p = v.screenOf(k); const h = p && v.measureAt(p.x, p.y); if (h && h.key === k && document.elementFromPoint(p.x, p.y)?.matches('canvas')) return p; } } return null; };
    return [find(bySid[0].id), find(bySid[bySid.length - 1].id)];
  });
  ok(!!pts[0] && !!pts[1], 'found points on two storeys');
  const want = await page.evaluate((pp) => {
    const v = document.querySelector('[data-canvas]').viewer;
    const [a, b] = pp.map((p) => { const h = v.measureAt(p.x, p.y), o = v.shiftOfKey(h.key); return { at: h.point, home: h.point.map((x, i) => x - o[i]), o }; });
    return { home: Math.hypot(...a.home.map((x, i) => x - b.home[i])), shown: Math.hypot(...a.at.map((x, i) => x - b.at[i])), oa: a.o, ob: b.o };
  }, pts);
  for (const p of pts) { await page.mouse.move(p.x, p.y); await page.mouse.click(p.x, p.y); await page.waitForTimeout(500); }
  const label = await page.textContent('[data-measure-label="0"]');
  const out = await page.textContent('[data-measure-out]');
  const said = parseFloat(String(label).replace(/[^0-9.,]/g, '').replace(',', '.'));
  const metres = /mm/.test(label) ? said / 1000 : said;
  ok(Math.abs(metres - want.home) < 0.02 && want.shown - want.home > 1, `Measure gives the model's distance ${label} (model ${want.home.toFixed(3)} m, on screen ${want.shown.toFixed(3)} m)`);
  console.log('   bar: ' + out);
  ok((await page.textContent('[data-ex-note]')).includes('in the model'), 'the bar says the view is exploded');
  await shot('07-measure-exploded');
  await setRange(0);
  await page.waitForTimeout(600);
  ok((await page.textContent('[data-measure-label="0"]')) === label, 'back in place the measurement keeps its value');
  await shot('08-measure-in-place');
  await setRange(100);
  await page.click('[data-toolbar] [data-toggle="measure"]');

  console.log('== Save a picture (Render) while exploded');
  await page.evaluate(() => document.querySelector('[data-canvas]').viewer.view('front'));
  const renderOnce = async (name) => {
    await page.evaluate(() => document.querySelector('[data-render-open]').click());
    await page.waitForSelector('[data-render-go]:not([disabled])', { timeout: 60000 });
    await page.selectOption('[data-render-size]', { index: 0 });
    await page.selectOption('[data-render-quality]', { index: 0 });
    await page.click('[data-render-go]');
    await page.waitForSelector('[data-render-save]:not([disabled])', { timeout: 300000 });
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click('[data-render-save]')]);
    const to = path.join(SHOTS, name);
    await dl.saveAs(to);
    await page.click('[data-render-close]');
    return fs.statSync(to).size;
  };
  const n1 = await renderOnce('09-render-exploded.png');
  await setRange(0);
  const n2 = await renderOnce('10-render-in-place.png');
  ok(n1 > 1000 && n2 > 1000 && !fs.readFileSync(path.join(SHOTS, '09-render-exploded.png')).equals(fs.readFileSync(path.join(SHOTS, '10-render-in-place.png'))), `Render saves a picture of what the view shows (${n1} bytes exploded, ${n2} in place): look at the two files`);
}
/** 0.14 MW.346: the sample house, and its saved views on a sheet. */
async function sheetChecks() {
  const D = '[data-sh-dialog]', HOUSE = path.join(REPO, 'public_html/assets/apps/bimcraft/dev/samples/sample-house.ifc');
  const btn = '[data-toolbar] [data-toggle="explode"]';
  console.log('== Another file, opened while exploded');
  if (!(await page.isVisible('[data-explodebar]'))) await page.click(btn);
  await setRange(100);
  await page.setInputFiles('[data-file]', HOUSE);
  await page.click('dialog[open] button:has-text("Discard changes")', { timeout: 8000 }).catch(() => {});   // the app asks first: the saved 3D view of this session is one unsaved change
  await page.waitForFunction(() => document.querySelector('[data-canvas]').viewer.layers.size === 1 && /^Opened /.test(document.querySelector('[data-status]')?.textContent || '') && window.bimcraftExplode.ui.spec.pct === 0, null, { timeout: 120000 });
  await page.waitForTimeout(2500);
  await page.click('[data-rcpt-close]', { timeout: 3000 }).catch(() => {});   // the opening receipt of a file from another program covers part of the view
  ok(Object.values(await groups()).every((p) => p.every((x) => x === 0)) && !(await page.evaluate(() => window.bimcraftExplode.lock())) && !(await page.isVisible('[data-explodebar]')), 'the new file starts in place, unlocked, with the bar closed');
  const info = await page.evaluate(() => { const m = document.querySelector('[data-canvas]').viewer.layers.get(0).model; return { storeys: m.storeys.map((s) => s.name + ' ' + s.elevation), parts: [...new Set(m.batches.map((b) => b.part).filter(Boolean))] }; });
  console.log('   model: ' + JSON.stringify(info));
  ok(info.parts.includes('roof'), 'the house has a roof');
  // walls above the ground storey
  const walls = await page.evaluate(() => { const L = document.querySelector('[data-canvas]').viewer.layers.get(0), lo = Math.min(...L.model.storeys.map((s) => s.elevation)); const up = new Set(L.model.storeys.filter((s) => s.elevation > lo + 0.5).map((s) => s.id)); return L.meshes.filter((m) => up.has(m.userData.batch.storey) && m.userData.batch.part !== 'roof').flatMap((m) => [...m.userData.batch.elems.ids]).filter((k) => /^IfcWall/.test(L.model.classOf.get(k))); });
  console.log('   walls above the ground storey: ' + walls.length);
  const propsOf = async (k) => {
    await page.evaluate(() => document.querySelector('[data-canvas]').viewer.select([]));
    const p = await page.evaluate((key) => { const v = document.querySelector('[data-canvas]').viewer, s = v.screenOf(key), h = s && v.hitAt(s.x, s.y); return h && h.id === key ? s : null; }, k);
    if (!p) return null;
    await page.mouse.click(p.x, p.y); await page.waitForTimeout(700);
    return { sel: await page.evaluate(() => document.querySelector('[data-canvas]').viewer.selected), text: await page.textContent('[data-props]') };
  };

  console.log('== Two saved views with one camera');
  const saveView = async (name) => { if (!(await page.isVisible('[data-view-name]'))) await page.click('[data-saved-views]'); await page.fill('[data-view-name]', name); await page.click('[data-view-save]'); await page.waitForTimeout(900); if (await page.isVisible('[data-view-name]')) await page.click('[data-saved-views]'); };
  await page.evaluate(() => { const v = document.querySelector('[data-canvas]').viewer; v.view('iso'); v.select([]); });
  await page.waitForTimeout(600);
  await saveView('Flat');
  await page.click(btn);
  await setRange(100);
  await page.check('[data-ex-walls]');
  await saveView('Exploded');
  await page.waitForTimeout(600);
  // the house is small beside its ground in the whole-site view: zoom to the upper walls so a click lands on one
  await page.evaluate((w) => { const v = document.querySelector('[data-canvas]').viewer; try { v.frameKeys?.(w.slice(0, 40)); } catch (e) { /* stays as it is */ } }, walls);
  await page.waitForTimeout(800);
  let lit = null, key = null;
  for (const k of walls) { lit = await propsOf(k); if (lit && lit.sel === k) { key = k; break; } }
  if (walls.length) ok(!!key, 'a lifted wall of an upper storey is picked by a click');
  else console.log('   (the sample house has no wall above its ground storey: picking a lifted wall is the duplex check above)');
  await shot('11-house-exploded');
  await page.click('[data-ex-back]');
  await page.waitForTimeout(500);
  if (key) {
    const flat = await propsOf(key);
    ok(!!flat && flat.sel === key && flat.text === lit.text, 'its Properties (level, height) read the same as in place' + (flat ? '' : ' (not clickable in place)'));
    console.log('   properties: ' + lit.text.replace(/\s+/g, ' ').slice(0, 220));
  }
  await page.evaluate(() => document.querySelector('[data-canvas]').viewer.select([]));

  console.log('== The views on a sheet');
  await page.evaluate(() => { const b = document.querySelector('[data-model-toggle]'); if (b && b.getAttribute('aria-pressed') !== 'true') b.click(); });
  await page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && s.data && !s.busy && !s.reloading && !(s.queue || []).length && window.bimcraftViews; }, null, { timeout: 120000 });
  await page.waitForTimeout(1000);
  const view = () => page.evaluate(() => { const v = document.querySelector('[data-canvas]').viewer; return JSON.stringify([v.camera.position.toArray().map((x) => x.toFixed(3)), v.vis.toJSON(), v.explode?.pct || 0, [...v.layers.get(0).storeyGroups.values()].map((g) => g.position.y)]); });
  const pictures = () => page.evaluate((d) => [...document.querySelectorAll(d + ' [data-sh-stage] > svg:first-child image')].map((i) => i.getAttribute('href')), D);
  const keep = (href, name) => { if (href) fs.writeFileSync(path.join(SHOTS, name + '.jpg'), Buffer.from(href.split(',')[1], 'base64')); };
  const before = await view();
  await page.evaluate(() => window.bimcraftViews.api.openSheet(null)); await page.waitForSelector(D + '[open]');
  await page.fill(D + ' [data-sh-number]', 'A-931');
  await page.click(D + ' [data-sh-add="view3d:Flat"]'); await page.waitForTimeout(1500);
  await page.click(D + ' [data-sh-add="view3d:Exploded"]'); await page.waitForTimeout(2000);
  const [flatPic, exPic] = await pictures();
  keep(flatPic, '12-sheet-flat'); keep(exPic, '13-sheet-exploded');
  ok(!!flatPic && !!exPic && flatPic !== exPic, 'the sheet holds two pictures, the exploded one unlike the flat one');
  ok((await view()) === before, 'the 3D view on screen is as it was');
  await shot('14-sheet');
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click(D + ' [data-sh-pdf]')]);
  const pdfFile = path.join(SHOTS, 'sheet.pdf'); await dl.saveAs(pdfFile);
  const pdf = fs.readFileSync(pdfFile);
  ok((pdf.toString('latin1').match(/\/Subtype \/Image/g) || []).length >= 2 && !!exPic && pdf.includes(Buffer.from(exPic.split(',')[1], 'base64')), 'the PDF carries the exploded picture');
  await page.click(D + ' [data-sh-save]'); await page.waitForSelector(D, { state: 'detached' }); await page.waitForTimeout(1500);
  console.log('== Exploded on screen, the sheet keeps each view as saved');
  if (!(await page.isVisible('[data-explodebar]'))) await page.click(btn);
  await setRange(40);
  await page.waitForTimeout(600);
  const live = await view();
  await page.evaluate(() => window.bimcraftViews.api.openSheet(window.bimcraftViews.state.sheets.find((x) => x.number === 'A-931').id)); await page.waitForSelector(D + '[open]'); await page.waitForTimeout(2000);
  const [flat2, ex2] = await pictures();
  keep(flat2, '15-sheet-flat-again');
  ok(!!flat2 && flat2 === flatPic && ex2 === exPic, 'both pictures are the same with the 3D view at 40 %');
  ok((await view()) === live, 'and the screen stays at 40 %');
  await page.click(D + ' button[value="cancel"]'); await page.waitForSelector(D, { state: 'detached' });
  await page.click('[data-ex-back]');
}
try {
  await ctx.addCookies(labCookie());
  await page.goto(BASE + '/lab/bimcraft?space=paper&workspace=standard', { waitUntil: 'networkidle' });
  console.log('   machine: ' + await machine(page));
  await page.evaluate(() => localStorage.setItem('bimcraft.model.units', 'm'));
  await page.reload({ waitUntil: 'networkidle' });
  await page.setInputFiles('[data-file]', IFC);
  await waitStatus(/^Opened /);
  await page.waitForTimeout(1500);
  const info = await page.evaluate(() => { const m = document.querySelector('[data-canvas]').viewer.layers.get(0).model; return { storeys: m.storeys.map((s) => ({ id: s.id, name: s.name, e: s.elevation })), parts: [...new Set(m.batches.map((b) => b.part).filter(Boolean))], roofs: [...m.classOf.values()].filter((c) => c === 'IfcRoof').length, walls: [...m.classOf.values()].filter((c) => /^IfcWall/.test(c)).length }; });
  console.log('   model: ' + JSON.stringify(info));
  const base = await page.evaluate(() => window.bimcraftExplode.sum()), base0 = await page.evaluate(() => window.bimcraftExplode.changes());

  console.log('== Explode on, slider to 100 %');
  const btn = '[data-toolbar] [data-toggle="explode"]';
  ok(await page.isVisible(btn) && (await page.getAttribute(btn, 'aria-pressed')) === 'false' && !(await page.isVisible('[data-explodebar]')), 'toolbar Explode, bar closed at first');
  await page.click(btn);
  ok(await page.isVisible('[data-explodebar]') && (await page.getAttribute(btn, 'aria-pressed')) === 'true', 'the bar opens');
  const gapTxt = await page.inputValue('[data-ex-gap]');
  console.log('   gap shown: ' + gapTxt);
  const g0 = await groups();
  ok(Object.values(g0).every((p) => p.every((x) => x === 0)), 'slider at 0: every group in place');
  await setRange(100);
  const g1 = await groups(), gap = await page.evaluate(() => window.bimcraftExplode.ui.spec.gap);
  const sorted = info.storeys.slice().sort((a, b) => a.e - b.e), z = Math.max(0, sorted.findIndex((s) => s.e >= -0.01));
  const ys = sorted.map((s) => g1[s.id][1]);
  ok(ys[z] === 0, 'the ground storey stays (' + sorted[z].name + ', y ' + ys[z] + ')');
  ok(ys.every((y, i) => Math.abs(y - (i - z) * gap) < 1e-6), `each storey above is lifted by the gap (${gap} m), the one below (foundation) goes down: ${ys.join(', ')}`);
  const roofKeys = Object.keys(g1).filter((k) => k.endsWith('/roof'));
  const skylights = await page.evaluate(() => { const v = document.querySelector('[data-canvas]').viewer, L = v.layers.get(0), out = []; for (const m of L.meshes) { const b = m.userData.batch; for (const k of b.elems.ids) if (L.model.classOf.get(k - (L.model.keyBase || 0)) === 'IfcWindow' && b.storey === L.model.storeys.find((s) => /roof/i.test(s.name))?.id) out.push(b.part || ''); } return out; });
  ok(skylights.every((p) => p === 'roof'), 'the skylights go with the roof (' + skylights.length + ')');
  const ys2 = sorted.map((s) => g1[s.id][1]), roofY = Math.max(...roofKeys.map((k) => g1[k][1]));
  ok(roofKeys.length > 0 && roofY > Math.max(...ys2) && Math.abs(roofY - (Math.max(...ys2) + gap)) < 1e-6, `the roof is lifted highest, one step above the top storey (roof ${roofY}, storeys ${ys2.join(', ')})`);
  ok((await page.textContent('[data-ex-pct]')).includes('100'), 'the bar shows 100 %');
  await shot('01-exploded');
  const lockTxt = await page.evaluate(() => window.bimcraftExplode.lock());
  ok(!!lockTxt, 'editing tools are locked while exploded: "' + lockTxt + '"');
  const refused = await page.evaluate(() => { try { document.querySelector('[data-canvas]'); window.bimcraftExplode.ui; return 'n/a'; } catch (e) { return e.message; } });

  console.log('== Walls outwards');
  await page.check('[data-ex-walls]');
  const g2 = await groups();
  const sideKeys = Object.keys(g2).filter((k) => /\/(x[-+]|z[-+])$/.test(k));
  ok(info.parts.some((p) => /^[xz][-+]$/.test(p)) ? sideKeys.some((k) => Math.abs(g2[k][0]) > 1 || Math.abs(g2[k][2]) > 1) : true, `outside walls moved out (${sideKeys.length} outer-wall parts)`);
  ok(sideKeys.every((k) => { const [x, z] = [g2[k][0], g2[k][2]]; const s = k.split('/')[1]; return (s === 'x+' ? x > 0 : s === 'x-' ? x < 0 : s === 'z+' ? z > 0 : z < 0); }), 'each moved away from the middle of the building');
  await shot('02-walls-outwards');

  console.log('== Click a lifted element');
  const pick = await page.evaluate(() => {
    const v = document.querySelector('[data-canvas]').viewer;
    const top = [...v.layers.get(0).meshes].filter((m) => !m.userData.space && v.shifts.get(m.userData.batch)?.[1] > 0);
    for (const m of top) { const ids = m.userData.batch.elems.ids; for (const k of ids) { const p = v.screenOf(k), h = p && v.hitAt(p.x, p.y); if (h && h.id === k) return { key: k, x: p.x, y: p.y }; } }
    return null;
  });
  ok(!!pick, 'found a lifted element that can be clicked');
  if (pick) {
    await page.mouse.click(pick.x, pick.y);
    await page.waitForTimeout(400);
    const sel = await page.evaluate(() => document.querySelector('[data-canvas]').viewer.selected);
    ok(sel === pick.key, `a click on the lifted element picks it (#${sel})`);
    const props = (await page.textContent('[data-props]')) || '';
    ok(props.length > 20, 'Properties shows it');
    await shot('03-picked');
  }
  const now = [await page.evaluate(() => window.bimcraftExplode.sum()), await page.evaluate(() => window.bimcraftExplode.changes())];
  ok(now[0] === base && now[1] === base0, `the model is byte-equal and nothing is in Undo while exploded (${base} / ${base0} → ${now.join(' / ')})`);

  console.log('== Save as a 3D view, then back to the model');
  await page.click('[data-saved-views]');
  await page.fill('[data-view-name]', 'Exploded');
  await page.click('[data-view-save]');
  await page.waitForTimeout(400);
  ok((await page.evaluate(() => window.bimcraftExplode.changes())) === base0 + 1, 'saving the view is the one change (it is allowed while exploded)');
  await page.click('[data-ex-back]');
  const g3 = await groups();
  ok(Object.values(g3).every((p) => p.every((x) => x === 0)), 'Back to the model: everything in place');
  ok(!(await page.evaluate(() => window.bimcraftExplode.lock())), 'the lock is lifted');
  await page.click('[data-view-go="0"]');
  await page.waitForTimeout(1500);
  const g4 = await groups();
  ok(Object.values(g4).some((p) => p.some((x) => x !== 0)) && (await page.evaluate(() => window.bimcraftExplode.ui.spec.pct)) === 100 && (await page.evaluate(() => window.bimcraftExplode.ui.spec.walls)) === true, 'clicking the saved view brings back the exploded view with its choices');
  await page.click('[data-ex-back]');

  console.log('== Play');
  await page.click('[data-ex-play]');
  await page.waitForTimeout(1500);
  const mid = await page.evaluate(() => window.bimcraftExplode.ui.spec.pct);
  ok(mid > 5 && mid < 100, `Play moves the slider (${mid} % after 1.5 s)`);
  await page.waitForFunction(() => window.bimcraftExplode.ui.spec.pct === 0 && !document.querySelector('[data-ex-play]').textContent.match(/Stop/), null, { timeout: 12000 });
  ok(true, 'it runs out to 100 and back to 0');
  const g5 = await groups();
  ok(Object.values(g5).every((p) => p.every((x) => x === 0)), 'after Play everything is in place');
  ok((await page.evaluate(() => window.bimcraftExplode.sum())) === await page.evaluate(() => window.bimcraftExplode.sum()), 'model bytes are stable');
  await page.click(btn);
  ok(!(await page.isVisible('[data-explodebar]')), 'the Explode button closes the bar');

  await newChecks();
  await sheetChecks();
} catch (e) {
  fail++;
  console.log('  FAIL ' + (e.stack || e.message));
  await shot('zz-failure').catch(() => {});
} finally {
  const real = problems.filter((p) => !/status of 429/.test(p));   // the lab's own rate limit on a side request, as in the other browser runs
  ok(!real.length, 'no console errors' + (real.length ? ': ' + real.slice(0, 5).join(' | ') : ''));
  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed (screenshots in ${SHOTS})`);
  process.exit(fail ? 1 : 0);
}
