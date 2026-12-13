#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test. MW.622: the look of a linked model in a section, an elevation, the 3D view and DXF, in the real /lab/bimcraft page, headless: the small house is linked to a new
 * model with a wall of its own, a section and an elevation are drawn with the link's look (as is, pale, one pen, weights by kind, hidden), the plan keeps its own look, the 3D view
 * hides or fades the link, the DXF of the set has the link on layers of its own with the weights, the looks are kept in the saved file.
 *   flock /var/lock/cadcraft-browser.lock nice -n 10 timeout 290 node tools/bimcraft-test/browser-link-look-views.mjs   (as root; shots in tmp/shots/mw-bim-1209/) */
import fs from 'node:fs';
import path from 'node:path';
import { start, ROOT } from './mw-bim-harness.mjs';
const T = await start('mwbim622', 'mw622');
const { page, ok, shot } = T;
page.setDefaultTimeout(90000);
const E = '/assets/apps/bimcraft/dev/';
const SEC = '0LinkSection0000000001';
try {
  await T.newPlan();
  await page.evaluate(async (E) => {
    const OPS = await import(E + 'model-ops.js'), A = window.bimcraftRes.api, L = OPS.snapshotModel(A.ed()).levels[0];
    A.commit(OPS.drawWalls({ storey: L.guid, segs: [{ a: [-6000, -3000], b: [-1000, -3000] }], typeKey: 'ext-2x6', height: 3000 }), { label: 'Wall' });
  }, E);
  await T.settled();
  const file = fs.readFileSync(path.join(ROOT, 'fixtures/bimcraft/small-house.ifc'), 'utf8');
  await page.evaluate(([text, name]) => { window.__linkFile = new File([text], name, { lastModified: 1000 }); window.showOpenFilePicker = async () => [{ kind: 'file', name, getFile: async () => window.__linkFile }]; }, [file, 'small-house.ifc']);
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(300);
  await page.click('[data-link-add]');
  await page.waitForFunction(() => window.bimcraftLinks?.state.loaded.size === 1, null, { timeout: 90000 });
  await T.settled(); await page.waitForTimeout(1500);
  const segs = await page.evaluate(() => { const g = window.bimcraftLinks.api.groups(); const s = g.flatMap((x) => x.segs); const xs = [], ys = []; for (let i = 0; i + 3 < s.length; i += 2) { xs.push(s[i]); ys.push(s[i + 1]); } return { n: s.length / 4, x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) }; });
  console.log('   the link on the plan: ' + JSON.stringify(segs));
  ok(segs.n > 3, 'the small house is linked and drawn on the plan (' + segs.n + ' segments)');
  const cx = (segs.x0 + segs.x1) / 2;
  await page.evaluate(async ([E, SEC, cx, y0, y1]) => {
    const OPS = await import(E + 'model-ops.js'), RS = await import(E + 'res-sheets.js'), A = window.bimcraftRes.api, L = OPS.snapshotModel(A.ed()).levels[0];
    A.commit(RS.placeSectionLine({ guid: SEC, level: L.guid, a: [cx, y0 - 2000], b: [cx, y1 + 2000] }), { label: 'Section' });
  }, [E, SEC, cx, segs.y0, segs.y1]);
  await T.settled(); await page.waitForTimeout(1000);
  const setLook = (key, look) => page.evaluate(async ([E, key, look]) => { const LK = await import(E + 'link-look.js'); window.bimcraftRes.api.commit(LK.setLinkLook(key, 'link-1', look), { label: 'Look' }); }, [E, key, look]);
  const groups = () => page.evaluate(() => [...document.querySelectorAll('[data-ev-svg] .ev-link')].map((n) => ({ kind: n.dataset.evLinkKind, stroke: n.style.stroke, w: n.style.strokeWidth, tag: n.tagName })));
  const open = async (key) => { await page.evaluate((k) => { window.bimcraftRes.api.ask('sheetInput'); window.bimcraftElevEdit.open(k); }, key); await page.waitForSelector('[data-ev-dialog] [data-ev-svg]'); await page.waitForFunction(() => document.querySelectorAll('[data-ev-svg] path, [data-ev-svg] polygon').length > 0, null, { timeout: 60000 }).catch(() => {}); await page.waitForTimeout(1500); };
  const close = async () => { await page.evaluate(() => window.bimcraftElevEdit.close()); await page.waitForTimeout(500); };
  const redraw = async () => { await page.evaluate(() => window.bimcraftElevEdit.draw()); await page.waitForTimeout(1200); };

  console.log('== 1. a section with the link as it is');
  await open('section:' + SEC);
  let g0 = await groups();
  ok(g0.length >= 1 && g0.some((x) => x.tag === 'path'), 'the section draws the linked model\'s lines (' + g0.length + ' groups)', g0);
  await shot('1-section-asis');
  console.log('== 2. pale in the section; the plan keeps its own look');
  await setLook('section:' + SEC, { style: 'pale' }); await T.settled(); await redraw();
  const g1 = await groups();
  ok(g1.length >= 1 && g1.every((x) => /201, 205, 210|c9cdd2/i.test(x.stroke)), 'pale: the link is thin and grey in the section', g1.map((x) => x.stroke));
  const planLook = await page.evaluate(() => window.bimcraftLinks.api.look('link-1'));
  ok(planLook && planLook.style === 'asis', 'the plan keeps its own look (as is)', planLook);
  console.log('== 3. one pen, and weights by kind');
  await setLook('section:' + SEC, { style: 'pen', color: '#cc0000', pen: 0.7 }); await T.settled(); await redraw();
  const g2 = await groups();
  ok(g2.length >= 1 && g2.every((x) => /204, 0, 0|cc0000/i.test(x.stroke) && parseFloat(x.w) > 2), 'one pen: red and heavier', g2);
  await setLook('section:' + SEC, { style: 'asis', weights: 'table', table: { wall: { cut: 0.8, view: 0.4 }, slab: { cut: 0.5, view: 0.2 } } }); await T.settled(); await redraw();
  const g3 = await groups();
  ok(new Set(g3.map((x) => x.kind)).size >= 2 && g3.some((x) => x.kind === 'wall'), 'weights by kind: the link\'s walls and its other kinds are separate groups', g3.map((x) => x.kind));
  await shot('2-section-table');
  console.log('== 4. hidden');
  await setLook('section:' + SEC, { show: false }); await T.settled(); await redraw();
  ok((await groups()).length === 0, 'hidden: the section draws nothing of the link');
  await setLook('section:' + SEC, { style: 'pale' }); await T.settled();
  await close();

  console.log('== 5. an elevation');
  await setLook('elevation:south', { style: 'color', color: '#00aa00' }); await T.settled();
  await open('elevation:south');
  const e1 = await groups();
  ok(e1.length >= 1 && e1.every((x) => /0, 170, 0|00aa00/i.test(x.stroke)), 'the south elevation draws the link in the color set for that view', e1.map((x) => x.stroke));
  await shot('3-elevation');
  await close();

  console.log('== 6. the 3D view');
  const mi = await page.evaluate(() => [...window.bimcraftLinks.state.loaded.values()][0].ent.mi);
  await setLook('3d', { show: false }); await T.settled(); await page.waitForTimeout(800);
  ok(await page.evaluate((mi) => document.querySelector('[data-canvas]').viewer.hiddenModels.has(mi), mi), '3D: Hidden leaves the link out of the view');
  await setLook('3d', { style: 'pale', seeThrough: 80 }); await T.settled(); await page.waitForTimeout(800);
  const see = await page.evaluate((mi) => { const v = document.querySelector('[data-canvas]').viewer; const L = v.layers.get(mi); return { hidden: v.hiddenModels.has(mi), k: L.seeThrough, minOpacity: (() => { let m = 1; L.group.traverse((o) => { for (const x of [].concat(o.material || [])) if (x) m = Math.min(m, x.opacity); }); return m; })() }; }, mi);
  ok(!see.hidden && see.k >= 0.79 && see.minOpacity < 0.5, 'Pale with 80 % see-through: shown, faint', see);
  await setLook('3d', null); await T.settled(); await page.waitForTimeout(800);
  const back = await page.evaluate((mi) => { const v = document.querySelector('[data-canvas]').viewer; const L = v.layers.get(mi); return { hidden: v.hiddenModels.has(mi), k: L.seeThrough }; }, mi);
  ok(!back.hidden && back.k === 0, 'no look for 3D: back as drawn', back);

  console.log('== 7. DXF with the link on layers of its own');
  await setLook('section:' + SEC, { style: 'asis', weights: 'table', table: { wall: { cut: 0.7, view: 0.7 } } }); await T.settled();
  const dxf = await page.evaluate(async (E) => { const PC = await import(E + 'plan-cad.js'), A = window.bimcraftRes.api, input = A.ask('sheetInput'); const f = PC.cadFile(PC.setCad(input, { units: 'mm' }), 'dxf'); return new TextDecoder().decode(f.bytes); }, E);
  const layers = [...new Set([...dxf.matchAll(/LINK-[A-Z0-9_-]+/g)].map((m) => m[0]))];
  console.log('   link layers: ' + layers.join(', '));
  ok(layers.length >= 1 && layers.some((l) => /SMALL-HOUSE/.test(l)), 'the DXF has layers LINK-SMALL-HOUSE-<kind>', layers);
  ok(/LINK-SMALL-HOUSE-WALL\r?\n370\r?\n70\r?\n/.test(dxf), 'the wall layer is drawn at the 0.7 mm set (lineweight 70)');
  console.log('== 8. saved: the looks are kept');
  const bytes = await page.evaluate(() => Array.from(window.bimcraftRes.api.ed().save()));
  const text = Buffer.from(bytes).toString('latin1');
  ok(/CadCraft_LinkLooks/.test(text) && /section:0LinkSection0000000001/.test(text) && /elevation:south/.test(text), 'the saved IFC keeps the looks of the section and the elevation');
} catch (e) { ok(false, 'threw ' + String(e.stack || e.message || e).slice(0, 600)); }
await T.finish();
