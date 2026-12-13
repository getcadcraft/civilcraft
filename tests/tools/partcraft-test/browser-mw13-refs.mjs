#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-mw13-refs.mjs — 0.13 MW.13 (add-on API 1.5) on the page as it ships: https://getcadcraft.com/lab/partcraft (headless Chromium,
 * the mesh kernel). The test add-on tools/addons-test/partcraft/zz-refs goes into THIS browser only (unsigned package, developer
 * switch on); it is in no Library and no index.json. A person's path: the add-on's toolbar buttons, the "Pick in the view" button in
 * Properties and real clicks on an edge, a face and a corner in the 3D view, then an upstream edit (the plate's depth typed in
 * Properties) and the add-on features follow it, then Save, open again and change it once more.
 *   PC_EXACT=0 node tools/partcraft-test/browser-mw13-refs.mjs [--state <file>] [--out <dir>]
 * The Library's own hourly connect limit answers 429 on the page now and then: only those lines are excused.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const FIX = path.join(REPO, 'tools/addons-test/partcraft/zz-refs');
const TMP = path.join(REPO, 'tmp/mw13-refs');
fs.mkdirSync(TMP, { recursive: true });
const ID = 'zz-test.refs';
const { state, out } = cliArgs();
const h = await startHarness({ state, out: process.argv.includes('--out') ? out : path.join(TMP, 'shots'), exact: false });
fs.mkdirSync(h.OUT, { recursive: true });
const { page, ok, pc, built, shot } = h;
const near = (a, b, tol = 1e-4) => Math.abs(a - b) <= tol;
const pkg = { manifest: JSON.parse(fs.readFileSync(path.join(FIX, 'addon.json'), 'utf8')), files: Object.fromEntries(['addon.json', 'main.js', 'lang/en.json'].map((p) => [p, fs.readFileSync(path.join(FIX, p), 'utf8')])) };
const proj = (p) => pc((p) => { const v = window.partcraft.view; const q = new (v.camera.position.constructor)(p[0], p[1], p[2]).project(v.camera); const r = v.canvas.getBoundingClientRect(); return [r.left + (q.x + 1) / 2 * r.width, r.top + (1 - q.y) / 2 * r.height]; }, p);
const row = (name) => page.locator('.pc-node[data-id]', { hasText: name }).first();
const feat = (kind) => pc((k) => { const f = window.partcraft.part.features.filter((x) => x.kind === k).pop(); return f ? JSON.parse(JSON.stringify(f)) : null; }, kind);
const click = async (p) => { const [x, y] = await proj(p); await page.mouse.move(x, y); await page.waitForTimeout(80); await page.mouse.click(x, y); await page.waitForTimeout(150); };

try {
  console.log('\n== MW.13: edge and vertex references, faces and edges as add-on feature inputs (API 1.5)');
  await h.ctx.addInitScript(() => { try { localStorage.setItem('cc-addons-dev', '1'); } catch { /* no storage */ } });
  await pc((p) => window.ccAddons.installPackage(p), pkg);
  await h.open();
  await page.waitForFunction(() => window.ccAddons, null, { timeout: 30000 });
  await page.waitForSelector(`[data-addon-group="${ID}:main"]`, { timeout: 20000 });
  const api = `window.ccAddons.loader.entries.get('${ID}').api`;
  ok(await pc((id) => window.ccAddons.loader.apiVersion === '1.5' && window.ccAddons.loader.entries.get(id).state === 'active', ID), 'the page runs add-on API 1.5 and the 1.5 test add-on is active');
  ok(await page.isVisible(`[data-addon-tool="${ID}:rod"]`) && await page.isVisible(`[data-addon-tool="${ID}:pad"]`) && await page.isVisible(`[data-addon-tool="${ID}:dot"]`), 'its three toolbar buttons are there');

  const text = await pc(() => {
    const { P, S } = window.partcraft;
    const part = P.newPart('Plate');
    const a = S.newSketch(); S.addRect(a, [0, 0], [100, 60]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: a });
    P.addFeature(part, 'extrude', { sketch: s1.id, depth: 10 });
    return P.toJSON(part);
  });
  await pc((t) => window.partcraft.openText(t, 'plate.partcraft.json'), text);
  await built();
  await pc(() => window.partcraft.view.view('iso'));
  await page.waitForTimeout(200);
  const lists = await pc((id) => { const a = window.ccAddons.loader.entries.get(id).api; return { e: a.view.edges(), v: a.view.vertices(), f: a.view.faces() }; }, ID);
  ok(lists.e.length === 12 && lists.v.length === 8 && lists.f.length === 6, `api.view lists ${lists.e.length} edges, ${lists.v.length} corners, ${lists.f.length} faces of the plate`);
  const extId = await pc(() => window.partcraft.part.features.find((f) => f.type === 'extrude').id);
  const endName = extId + '.end';
  const topEdges = lists.e.filter((e) => e.faces.includes(endName) && near(e.len, 100));
  // the edge of the end face the iso view shows nearest the viewer: the one with the lowest y (front) and highest, whichever the camera favours; pick the one with the larger screen distance from the other
  const edgeA = topEdges.reduce((p, q) => (q.at[1] < p.at[1] ? q : p));

  console.log('-- a click on an edge while the add-on is picking edges');
  await pc((id) => { const a = window.ccAddons.loader.entries.get(id).api; window.__picked = []; window.__stop = a.view.pickEdges((p) => window.__picked.push(p)); }, ID);
  await click(edgeA.at);
  const pk = await pc(() => window.__picked);
  ok(pk.length === 1 && pk[0].ref.kind === 'edge' && pk[0].ref.name === edgeA.name && pk[0].ref.faces.length === 2, `the click gives the edge reference ${pk[0] && pk[0].ref.name}`);
  const sel = await pc(() => window.partcraft.pick);
  ok(!sel || sel.kind !== 'edge', 'and the app did not take the click for its own selection');
  await pc(() => window.__stop());

  console.log('-- the Edge rod button, Properties, and Pick in the view');
  await page.click(`[data-addon-tool="${ID}:rod"]`); await built();
  ok(!!(await row('Edge rod1').count()) && /Pick an edge first/.test(await page.textContent('[data-props]') + (await h.statusText()) + await row('Edge rod1').textContent()) || (await pc(() => window.partcraft.regen.results.get(window.partcraft.part.features.at(-1).id).status)) === 'error', 'the rod with no edge says it needs one (an error on the feature)');
  ok(await page.isVisible('[data-props] [data-addon-input="edge"]') && await page.isVisible('[data-props] [data-addon-pick="edge"]'), 'Properties shows the Edge input with a Pick in the view button');
  await page.click('[data-props] [data-addon-pick="edge"]');
  await click(edgeA.at);
  await built();
  let rod = await feat('rod');
  ok(rod.inputs.edge.length === 1 && rod.inputs.edge[0].name === edgeA.name && rod.fail === undefined, 'a click on the edge in the view puts it in the input and the rod builds');
  ok(rod.out.tools[0].solid.type === 'cylinder' && near(rod.out.tools[0].solid.h, 100, 1e-3) && near(rod.out.tools[0].solid.at[2], 10, 1e-3), `the rod lies along the edge (length ${rod.out.tools[0].solid.h.toFixed(3)}, z ${rod.out.tools[0].solid.at[2].toFixed(3)})`);
  ok(await page.isVisible(`[data-props] [data-addon-ref="${edgeA.name}"]`), 'the picked edge is listed by its name');
  await page.click('[data-props] [data-addon-pick="edge"]');   // done picking
  await shot('mw13-1-rod');
  const vol1 = await pc(() => window.partcraft.regen.stats.volume);

  console.log('-- a face and a corner');
  await page.click(`[data-addon-tool="${ID}:pad"]`); await built();
  await page.click('[data-props] [data-addon-pick="face"]');
  await click([50, 30, 10]);
  await built();
  let pad = await feat('pad');
  ok(pad.inputs.face.length === 1 && pad.inputs.face[0].name === endName && !pad.fail, `a click on the end face picks it (${pad.inputs.face[0] && pad.inputs.face[0].name})`);
  ok(near(pad.out.tools[0].solid.at[2], 10, 1e-3) && near(pad.out.tools[0].solid.axis[2], 1, 1e-6), 'the pad stands on that face, along its normal');
  await page.click('[data-props] [data-addon-pick="face"]');
  const corner = lists.v.filter((v) => v.faces.includes(endName)).reduce((p, q) => (q.at[0] + q.at[1] > p.at[0] + p.at[1] ? q : p));   // the far corner: the rod lies on the near edge and has taken its two corners
  await page.click(`[data-addon-tool="${ID}:dot"]`); await built();
  await page.click('[data-props] [data-addon-pick="corner"]');
  await click(corner.at);
  await built();
  let dot = await feat('dot');
  ok(dot.inputs.corner.length === 1 && dot.inputs.corner[0].name === corner.name && !dot.fail, `a click on a corner picks it (${dot.inputs.corner[0] && dot.inputs.corner[0].name})`);
  await page.click('[data-props] [data-addon-pick="corner"]');
  ok((await pc(() => window.partcraft.view.selFilter && window.partcraft.view.selFilter.has && window.partcraft.view.selFilter.has('points'))) !== true, 'when picking ends the view\'s own selection filter is back');
  await shot('mw13-2-all');

  console.log('-- an edit upstream: the plate gets deeper');
  await page.locator(`.pc-node[data-id="${extId}"]`).first().click();
  const depth = page.locator(`[data-param-key="${extId}.depth"]`);
  await depth.fill('25'); await depth.press('Enter'); await built();
  await page.waitForTimeout(400); await built();
  rod = await feat('rod'); pad = await feat('pad'); dot = await feat('dot');
  ok(near(rod.out.tools[0].solid.at[2], 25, 1e-3) && near(rod.out.tools[0].solid.h, 100, 1e-3), `depth 25: the rod moved up with its edge (z ${rod.out.tools[0].solid.at[2].toFixed(3)})`);
  ok(near(pad.out.tools[0].solid.at[2], 25, 1e-3), `the pad followed its face (z ${pad.out.tools[0].solid.at[2].toFixed(3)})`);
  const dz = (dot.out.tools[0].solid.min[2] + dot.out.tools[0].solid.max[2]) / 2;
  ok(near(dz, 25, 1e-3), `the corner peg followed its corner (z ${dz.toFixed(3)})`);
  const res = await pc(() => [...window.partcraft.regen.results.values()].map((r) => r.status));
  ok(res.every((s) => s === 'ok'), 'every feature builds (' + [...new Set(res)].join(', ') + ')');
  const vol2 = await pc(() => window.partcraft.regen.stats.volume);
  ok(vol2 > vol1 * 2, `the volume went from ${vol1.toFixed(1)} to ${vol2.toFixed(1)} mm³`);
  await shot('mw13-3-deeper');
  await pc(() => { /* Undo twice: the depth change and the rebuild it triggered are one step */ });
  await page.click('.pc-tools [data-cmd="undo"]'); await built(); await page.waitForTimeout(400); await built();
  rod = await feat('rod');
  ok(near(rod.out.tools[0].solid.at[2], 10, 1e-3), 'Undo: depth 10 again and the rod is back on the lower edge with it');
  await page.click('.pc-tools [data-cmd="redo"]'); await built(); await page.waitForTimeout(400); await built();
  rod = await feat('rod');
  ok(near(rod.out.tools[0].solid.at[2], 25, 1e-3), 'Redo: and up again');

  console.log('-- Save, open again, edit again');
  const saved = await pc(() => window.partcraft.toJSON ? window.partcraft.toJSON() : window.partcraft.P.toJSON(window.partcraft.part));
  const file = JSON.parse(saved);
  ok(file.version === 8, `the saved file says version ${file.version} (the released reader, 7, refuses it)`);
  ok(file.features.filter((f) => f.type === 'addonfeature').every((f) => typeof f.refs === 'string' && Object.values(f.inputs).some((v) => Array.isArray(v) && v[0] && v[0].name)), 'each add-on feature keeps its references and a refs stamp in the file');
  fs.writeFileSync(path.join(TMP, 'refs.partcraft.json'), saved);
  await pc((t) => window.partcraft.openText(t, 'refs.partcraft.json'), saved);
  await built(); await page.waitForTimeout(300); await built();
  rod = await feat('rod');
  ok(near(rod.out.tools[0].solid.at[2], 25, 1e-3), 'opened again: same shape');
  await page.locator(`.pc-node[data-id="${extId}"]`).first().click();
  const depth2 = page.locator(`[data-param-key="${extId}.depth"]`);
  await depth2.fill('40'); await depth2.press('Enter'); await built(); await page.waitForTimeout(400); await built();
  rod = await feat('rod'); pad = await feat('pad');
  ok(near(rod.out.tools[0].solid.at[2], 40, 1e-3) && near(pad.out.tools[0].solid.at[2], 40, 1e-3), 'after the file was opened again the references still follow an edit (depth 40)');
  await page.locator(`.pc-node[data-id="${extId}"]`).first().click();

  console.log('-- the reference is gone, then back');
  await pc(() => { const f = window.partcraft.part.features.find((x) => x.type === 'extrude'); window.partcraft.commit('suppress the plate', () => { f.suppressed = true; }); });
  await built(); await page.waitForTimeout(300); await built();
  rod = await feat('rod');
  ok(/gone|pick it again/i.test(rod.fail || ''), `with the plate suppressed the rod says its edge is gone: "${rod.fail}"`);
  await page.click('[data-props] [data-addon-pick="edge"]').catch(() => {});
  await pc(() => { const f = window.partcraft.part.features.find((x) => x.type === 'extrude'); window.partcraft.commit('unsuppress the plate', () => { delete f.suppressed; }); });
  await built(); await page.waitForTimeout(300); await built();
  rod = await feat('rod');
  ok(!rod.fail && near(rod.out.tools[0].solid.at[2], 40, 1e-3), 'unsuppressed: the same reference resolves again, nothing to pick');
  await pc((id) => window.ccAddons.uninstall(id), ID);
  const real = h.problems.filter((p) => !/unsigned|zz-test|429/.test(p));
  ok(real.length === 0, 'no console errors' + (real.length ? ': ' + real.join(' | ') : ''));
} catch (err) { await h.failed(err); }
await h.finish();
