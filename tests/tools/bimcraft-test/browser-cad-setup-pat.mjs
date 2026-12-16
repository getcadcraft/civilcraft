#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-cad-setup-pat.mjs — MW.658 in the lab build, as a person uses it: DWG / DXF export layer setups (the saved DWG opened in
 * lab CadCraft) and hatch patterns from .pat files (read, drawn, used in a hatch region and a wall material, printed to PDF,
 * edited, saved to .pat and read back). Small house (fixtures/bimcraft/small-house.ifc).
 *   tools/gpu-remote/run.sh --session mw658 --lab -- tools/bimcraft-test/browser-cad-setup-pat.mjs
 *   node tools/bimcraft-test/browser-cad-setup-pat.mjs [--shots <dir>]        (here)
 */
// gpu-with: fixtures/bimcraft/small-house.ifc
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { openLab, REPO, BASE, M } from './bk-page.mjs';
import * as gpu from '../gpu-remote/browser.mjs';

const OUT = gpu.remote ? path.join(REPO, 'tmp') : fs.mkdtempSync(path.join(os.tmpdir(), 'bc-mw658-'));
fs.mkdirSync(OUT, { recursive: true });
const PAT = '; office patterns\n*OFFICE45, diagonal\n45, 0,0, 0,3\n*OFFICEDASH, dashed and upright\n0, 0,0, 2,4, 6,-3\n90, 1,0, 0,8\n';
const patFile = path.join(OUT, 'office.pat');
fs.writeFileSync(patFile, PAT);
const L = await openLab({ tag: 'bimmw658', units: 'mm', viewport: { width: 1600, height: 1100 }, launcher: gpu.remote ? gpu : null });
const { page, ok } = L;
const shot = (p, name) => p.screenshot({ path: path.join(OUT, name + '.png') });
const download = async (sel, p = page) => {
  const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 180000 }), p.click(sel)]);
  const file = path.join(OUT, dl.suggestedFilename().replace(/[^\w.-]/g, '_'));
  await dl.saveAs(file);
  return { file, name: dl.suggestedFilename(), bytes: fs.readFileSync(file) };
};
const save = async (setup, to) => {
  await page.click('[data-model-cad]');
  await page.waitForSelector('dialog[data-cad-dlg][open]');
  await page.selectOption('[data-cad-format]', 'dwg');
  await page.selectOption('[data-cad-setup]', setup);
  const d = await download('[data-cad-save]');
  const file = path.join(OUT, to);
  fs.copyFileSync(d.file, file);
  return { ...d, file };
};
/** Layers and the layers of the wall polylines, read with BimCraft's own DWG reader in the page. */
const inspect = (bytes) => page.evaluate(async ([url, b64]) => {
  const { readDwg } = await import(url);
  const m = readDwg(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));
  const ents = m.blocks.find((b) => /^\*model_space$/i.test(b.name)).entities;
  const per = {};
  for (const e of ents) per[e.layer] = (per[e.layer] || 0) + 1;
  return { layers: m.tables.layers.map((l) => ({ name: l.name, color: l.color?.index, lw: l.lineweight })), per };
}, [M('dwg/read.js'), bytes.toString('base64')]);
/** How many straight strokes a PDF draws (its content streams, unpacked). */
const strokes = (buf) => {
  const s = buf.toString('latin1');
  let n = 0;
  for (const m of s.matchAll(/<<([^>]*(?:>(?!>)[^>]*)*)>>\s*stream\r?\n([\s\S]*?)\r?\nendstream/g)) {
    let body = Buffer.from(m[2], 'latin1');
    if (/FlateDecode/.test(m[1])) { try { body = zlib.inflateSync(body); } catch (e) { continue; } }
    n += (body.toString('latin1').match(/ l\b/g) || []).length;
  }
  return n;
};
const printPdf = async (name) => { const d = await download('[data-model-print]'); fs.copyFileSync(d.file, path.join(OUT, name)); return d.bytes; };

try {
  await page.setInputFiles('[data-file]', path.join(REPO, 'fixtures/bimcraft/small-house.ifc'));
  await L.waitStatus(/^Opened /, 120000);
  if (!(await page.evaluate(() => !!window.bimcraftPlan?.state?.on))) await page.click('[data-model-toggle]');
  await page.waitForFunction(() => window.bimcraftPlan?.state?.on && window.bimcraftPlan.state.data?.walls?.length > 0, null, { timeout: 120000 });
  await L.settled();

  console.log('== 1. a setup "Office": walls on WALLS, red');
  await page.click('[data-model-cad]');
  await page.waitForSelector('dialog[data-cad-dlg][open]');
  ok((await page.$$eval('[data-cad-setup] option', (o) => o.map((x) => x.textContent))).join() === 'Default layers', 'the save window has a layer setup list');
  await page.click('[data-cad-setups]');
  await page.waitForSelector('dialog[data-cadset-dlg][open]');
  ok((await page.inputValue('[data-cadset-name]')) === 'Office' && (await page.inputValue('[data-cadset-layer="A-WALL"]')) === 'A-WALL', 'a new setup starts from the default layers, named Office');
  await page.fill('[data-cadset-layer="A-WALL"]', 'bad/name');
  await page.click('[data-cadset-save]');
  ok(/layer name/i.test(await page.textContent('[data-cadset-error]')), 'a bad layer name is refused in words');
  await page.fill('[data-cadset-layer="A-WALL"]', 'WALLS');
  await page.fill('[data-cadset-color="A-WALL"]', '1');
  await page.fill('[data-cadset-layer="A-WALL-PATT"]', 'WALLS');
  await page.click('[data-cadset-save]');
  await L.settled();
  await shot(page, 'mw658-01-setup');
  const sf = await download('[data-cadset-export]');
  ok(/\.layers\.json$/.test(sf.name) && JSON.parse(sf.bytes.toString()).layers['A-WALL'].name === 'WALLS', 'Save setup file writes ' + sf.name);
  await page.click('[data-cadset-delete]');
  await L.settled();
  await page.setInputFiles('[data-cadset-file]', sf.file);
  await page.waitForFunction(() => document.querySelector('[data-cadset-layer="A-WALL"]')?.value === 'WALLS');
  await page.click('[data-cadset-save]');
  await L.settled();
  await page.click('[data-cadset-close]');
  await page.waitForFunction(() => !document.querySelector('[data-cadset-dlg]'));
  ok((await page.$$eval('[data-cad-setup] option', (o) => o.map((x) => x.textContent))).join() === 'Default layers,Office', 'deleted, read back from the file, saved: the list offers Office');
  await page.click('[data-cad-cancel]');
  const office = await save('Office', 'office.dwg');
  const oi = await inspect(office.bytes);
  const walls = oi.layers.find((l) => l.name === 'WALLS');
  ok(walls && walls.color === 1 && oi.per.WALLS > 0 && !oi.layers.some((l) => /^A-WALL(-PATT)?$/.test(l.name)), 'saved DWG: walls on WALLS (color ' + walls?.color + ', ' + oi.per.WALLS + ' objects), no A-WALL');

  console.log('== 2. the default is as before');
  const def = await save('', 'default.dwg');
  const di = await inspect(def.bytes);
  ok(di.layers.some((l) => l.name === 'A-WALL' && l.color === 7 && l.lw === 50) && !di.layers.some((l) => l.name === 'WALLS') && di.per['A-WALL'] > 0, 'Default layers: ' + di.layers.map((l) => l.name).join(' '));
  ok(Object.values(di.per).reduce((a, b) => a + b, 0) === Object.values(oi.per).reduce((a, b) => a + b, 0), 'the same number of objects in both files');

  console.log('== 1b. the Office DWG opened in lab CadCraft');
  const cc = await L.ctx.newPage();
  const ccErrors = [];
  cc.on('pageerror', (e) => ccErrors.push(e.message));
  await cc.goto(BASE + '/lab/cadcraft', { waitUntil: 'load', timeout: 120000 });
  await cc.waitForFunction(() => !!window.cadcraft, null, { timeout: 120000 });
  await cc.setInputFiles('[data-file]', office.file);
  await cc.waitForFunction(() => window.cadcraft.doc.layers.has('WALLS'), null, { timeout: 120000 });
  const got = await cc.evaluate(() => { const d = window.cadcraft.doc; return { layer: d.layers.get('WALLS'), n: d.all().filter((e) => e.layer === 'WALLS').length, names: [...d.layers.keys()] }; });
  ok(got.n > 0 && /^(#ff0000|1|aci:1)$/i.test(String(got.layer.color)), 'CadCraft: layer WALLS, color ' + JSON.stringify(got.layer.color) + ', ' + got.n + ' objects; layers ' + got.names.join(' '), JSON.stringify(got.layer));
  await cc.waitForTimeout(1500);
  await shot(cc, 'mw658-02-cadcraft');
  ok(!ccErrors.length, 'CadCraft: no page errors', ccErrors.join(' | '));
  await cc.close();
  await page.bringToFront();

  console.log('== 3. a .pat file with two patterns');
  await page.click('[data-model-layout="plan"]');   // the plan across the whole window, so its corners are on screen
  await L.settled();
  const before = strokes(await printPdf('plan-before.pdf'));
  await L.tool('dhatch');
  await page.waitForSelector('[data-dr-patterns]', { state: 'visible' });
  await page.click('[data-dr-patterns]');
  await page.waitForSelector('dialog[data-pat-dlg][open]');
  await page.selectOption('[data-pat-unit]', 'mm');
  await page.setInputFiles('[data-pat-file]', patFile);
  await page.waitForSelector('[data-pat-item="OFFICEDASH"]');
  await L.settled();
  const listed = await page.$$eval('[data-pat-item]', (b) => b.map((x) => [x.dataset.patItem, (x.querySelector('svg path')?.getAttribute('d') || '').split('M').length - 1]));
  ok(listed.length === 2 && listed.every(([, n]) => n > 3), 'both patterns listed and drawn: ' + JSON.stringify(listed));
  await page.click('[data-pat-item="OFFICE45"]');
  await shot(page, 'mw658-03-patterns');
  await page.click('[data-pat-close]');
  await page.waitForFunction(() => !document.querySelector('[data-pat-dlg]'));
  ok((await page.inputValue('[data-dr-pattern]')) === 'pat:OFFICE45', 'the pattern is picked in the hatch list');
  const scale = Number(await page.inputValue('[data-dr-scale]'));
  ok(scale >= 20, 'a paper-size pattern starts at the view\'s scale (' + scale + ')');
  // a region drawn beside the house: four corners, Enter
  const box = await page.evaluate(() => { const S = window.bimcraftPlan.state, w = S.data.walls.filter((x) => x.storey === S.level); const xs = w.flatMap((x) => [x.a[0], x.b[0]]), ys = w.flatMap((x) => [x.a[1], x.b[1]]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; });
  const [x0, y0] = [box[2] + 1500, box[1]], [x1, y1] = [box[2] + 4500, box[1] + 3000];
  await L.frame(box[0], box[1], x1 + 500, box[3]);
  for (const [x, y] of [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]) await L.mouseClick(x, y);
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press('Enter');
  await L.settled();
  await page.waitForFunction(() => window.bimcraftDrafting.state.items.some((d) => d.kind === 'hatch'), null, { timeout: 60000 });
  const hatch = await page.evaluate(() => { const d = window.bimcraftDrafting.state.items.find((x) => x.kind === 'hatch'); const s = window.bimcraftPlan.view.scene.drafting.find((x) => x.guid === d.guid); return { pattern: d.pattern, lines: d.patLines?.length, strokes: (s?.segs?.length || 0) / 4 }; });
  ok(hatch.pattern === 'pat:OFFICE45' && hatch.lines === 1 && hatch.strokes > 5, 'a hatch region in OFFICE45: ' + JSON.stringify(hatch));
  await L.tool('select');
  await shot(page, 'mw658-04-region');
  const after = strokes(await printPdf('plan-region.pdf'));
  ok(after - before >= hatch.strokes, 'the PDF prints it: ' + before + ' → ' + after + ' strokes (' + hatch.strokes + ' in the region)');

  console.log('== 3b. a wall material cut fill');
  await page.evaluate(() => { const S = window.bimcraftPlan.state; window.bimcraftViews.api.openRange(S.data.levels.find((l) => l.id === S.level).guid); });
  await page.waitForSelector('dialog[open] select[data-pv-detail]');
  await page.selectOption('dialog[open] select[data-pv-detail]', 'fine');
  await page.click('dialog[open] [data-pv-ok]');
  await L.settled();
  const used = await page.evaluate(() => { const w = window.bimcraftPlan.view.scene.walls.filter((x) => x.layers); return [...new Set(w.flatMap((x) => x.layers.filter((l) => l.fill !== 'none' && l.kind !== 'cavity').map((l) => l.materialName)))]; });
  ok(used.length > 0, 'the plan at fine detail draws wall layers: ' + used.join(', '));
  await page.evaluate(() => document.querySelector('[data-materials-menu]').click());
  await page.waitForSelector('dialog[data-material-library][open]');
  const mid = await page.evaluate((name) => { const sel = document.querySelector('[data-material-library] select'); const o = [...sel.options].find((x) => x.textContent === name); sel.value = o.value; sel.dispatchEvent(new Event('change')); return o.value; }, used[0]);
  const fill = '[data-material-library] select:has(option[value="pat:OFFICEDASH"])';
  await page.selectOption(fill, 'pat:OFFICEDASH');
  ok(await page.$eval('[data-material-swatch]', (e) => /data:image\/svg/.test(e.style.background)), 'the material swatch shows the pattern');
  await shot(page, 'mw658-05-material');
  await page.click('[data-material-save]');
  await L.settled();
  await page.waitForFunction(() => window.bimcraftPlan.view.scene.walls.some((w) => w.layers?.some((l) => l.patternLines && l.hatch.length)), null, { timeout: 60000 }).catch(() => {});
  const wallHatch = await page.evaluate(() => window.bimcraftPlan.view.scene.walls.flatMap((w) => w.layers || []).filter((l) => l.patternLines).reduce((n, l) => n + l.hatch.length / 4, 0));
  ok(wallHatch > 10, 'walls of that material are drawn with OFFICEDASH (' + wallHatch + ' strokes, material ' + mid + ')');
  await shot(page, 'mw658-06-walls');
  const walled = strokes(await printPdf('plan-walls.pdf'));
  ok(walled !== after && walled > 0, 'and the PDF of the plan changes with it: ' + after + ' → ' + walled + ' strokes');

  console.log('== 4. edit an angle, save to .pat, read it back');
  await page.evaluate(() => document.querySelector('[data-materials-menu]').click());
  await page.waitForSelector('dialog[data-material-library][open]');
  await page.click('[data-material-patterns]');
  await page.waitForSelector('dialog[data-pat-dlg][open]');
  await page.click('[data-pat-item="OFFICE45"]');
  await page.click('[data-pat-delete]');
  ok(/in use by hatch regions or materials \(1\)/.test(await page.textContent('[data-pat-error]')), 'a pattern in use is not deleted');
  await page.fill('[data-pat-angle="0"]', '30');
  await page.click('[data-pat-save]');
  await L.settled();
  const file = await download('[data-pat-export]');
  ok(/^30, 0, 0, 0, 3$/m.test(file.bytes.toString()) && /\*OFFICEDASH, dashed and upright\n0, 0, 0, 2, 4, 6, -3\n90, 1, 0, 0, 8/.test(file.bytes.toString()), 'the .pat file holds angle 30 and the other pattern: ' + file.bytes.toString().replace(/\n/g, ' | '));
  const rows = () => page.$$eval('[data-pat-dlg] tbody tr', (tr) => tr.map((r) => [...r.querySelectorAll('input')].map((i) => i.value).join(';')));
  const saved = await rows();
  await page.fill('[data-pat-angle="0"]', '75');
  await page.click('[data-pat-save]');
  await L.settled();
  await page.setInputFiles('[data-pat-file]', file.file);
  await page.waitForFunction(() => document.querySelector('[data-pat-angle="0"]')?.value === '30');
  await page.click('[data-pat-item="OFFICE45"]');
  ok(JSON.stringify(await rows()) === JSON.stringify(saved), 'read back: the same (' + saved.join(' / ') + ')');
  await L.settled();
  await page.click('[data-pat-close]');
  await page.click('[data-material-library] .bc-lib-actions button');
  await L.settled();
  const turned = await page.evaluate(() => window.bimcraftDrafting.state.items.find((x) => x.kind === 'hatch').patLines[0].angle);
  ok(turned === 30, 'the hatch region follows the edited pattern (angle ' + turned + ')');

  console.log('== kept in the saved model');
  const lib = await page.evaluate(async ([a, b, c]) => {
    const [{ readPatterns }, { readSetups }, { ModelWriter }] = await Promise.all([import(a), import(b), import(c)]);
    const e = window.bimcraftRes.api.ed(), w = new ModelWriter(e.W, e.api, e.mid);
    return { patterns: readPatterns(w).map((p) => p.name), setups: readSetups(w).map((s) => s.name) };
  }, [M('hatch-patterns.js'), M('export-setups.js'), M('model-write.js')]);
  ok(lib.patterns.join() === 'OFFICE45,OFFICEDASH' && lib.setups.join() === 'Office', 'the model holds them: ' + JSON.stringify(lib));
} catch (e) { ok(false, 'ran to the end', e.stack || e); await shot(page, 'mw658-fail').catch(() => {}); }
// the test machine's own request throttle (many runs share it) is not the build's error
for (let i = L.problems.length - 1; i >= 0; i--) if (/status of 429/.test(L.problems[i])) L.problems.splice(i, 1);
const code = L.done();
await L.close();
if (!gpu.remote) console.log('files in ' + OUT);
process.exit(code);
