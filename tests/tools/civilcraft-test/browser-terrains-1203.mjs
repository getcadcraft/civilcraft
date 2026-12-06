#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-terrains-1203.mjs — FX.778 (s-2408): terrains made of design objects, terrains-only proposed surface, export, in headless Chromium at https://getcadcraft.com/lab/civilcraft
 * (minted test admin, tag tn1203; a project opened from text). Run as root:
 *   flock /var/lock/cmp-browser.lock timeout 280 node tools/civilcraft-test/browser-terrains-1203.mjs
 * Shots in tmp/shots/s2408-terrains/.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const SHOTS = path.join(REPO, 'tmp/shots/s2408-terrains'); fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 500) : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = (cmd) => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), cmd, 'fg1203'], { encoding: 'utf8' }) || '{}');
const points = []; { let n = 1; for (let x = 0; x <= 200; x += 10) for (let y = 0; y <= 160; y += 10) points.push([String(n++), x, y, 100, 'G']); }
const sq = (id, name, x0, y0, x1, y1, z) => ({ id, name, pts: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => ({ x, y, z })), closed: true, use: 'off', daylight: false, cut: 2, fill: 3 });
const padO = (id, name, x0, y0, x1, y1, z) => ({ id, name, pts: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => ({ x, y, z })), z, cut: 2, fill: 3 });
const FILE = JSON.stringify({ format: 'civilcraft-project', version: 1, name: 'tn1203', units: 'ft', points, seq: 900,
  alignments: [{ id: 'a1', name: 'Main St', start: 0, pis: [{ x: 20, y: 140, r: 0 }, { x: 180, y: 140, r: 0 }], pvis: [{ sta: 0, z: 103, L: 0 }, { sta: 160, z: 103, L: 0 }], corridor: { on: true, lane: 3.5, laneSlope: 0.02, shoulder: 1, shoulderSlope: 0.04, cut: 2, fill: 3, step: 5 } }],
  pads: [padO('pd1', 'Pad A', 40, 40, 80, 80, 110), padO('pd2', 'Pad B', 120, 60, 150, 90, 108)],
  features: [sq('f1', 'Lot edge', 100, 10, 120, 30, 102)], featureGroups: [{ id: 'fg1', name: 'Lot', on: true, members: [{ kind: 'line', id: 'f1' }], boundary: 'f1' }] });
admin('up'); const sess = admin('session');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); } catch { /* */ } });
  await ctx.addCookies([{ name: sess.name, value: sess.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  page.on('dialog', (d) => d.accept());
  await page.goto(BASE + '/lab/civilcraft', { waitUntil: 'networkidle' });
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(150); }
  await page.waitForFunction(() => window.civilcraft?.project);
  const E = (fn, arg) => page.evaluate(fn, arg);
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, n) });
  const st = (fn) => E((src) => { const s = window.civilcraft.project.state; return (0, eval)('(' + src + ')')(s); }, fn.toString());
  const zAt = (x, y) => E(([x, y]) => { const p = window.civilcraft.project; return (p.graded().surface || p.eg().surface)?.elevationAt(x, y) ?? null; }, [x, y]);
  const open = async (text = FILE) => {
    await E(async (f) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(f, 'tn1203.civilcraft.json'); }, text);
    await page.waitForFunction(() => window.civilcraft.project.points.length >= 300); await page.waitForTimeout(500);
    if (await page.$('.nh-offer [data-k="no"]')) { await page.click('.nh-offer [data-k="no"]'); await page.waitForTimeout(200); }
  };
  const sel = (x) => E((i) => { document.activeElement?.blur?.(); window.civilcraft.select(i); }, x).then(() => page.waitForTimeout(400));
  await open();
  const near = (a, b, e = 1e-6) => a !== null && Math.abs(a - b) <= e;

  console.log('\nMake a terrain from a pad');
  await sel({ kind: 'pad', id: 'pd1' });
  ok(await page.locator('[data-obj-terrain="pd1"]').count() === 1, "the pad's Properties have Make a terrain");
  await E(() => document.querySelector('[data-obj-terrain]')?.scrollIntoView({ block: 'center' })); await page.waitForTimeout(200);
  await shot('01-pad-properties.png');
  const v0 = await st((s) => s.terrains?.length || 0), ver0 = await E(() => window.civilcraft.project.version);
  await page.click('[data-obj-terrain="pd1"]'); await page.waitForTimeout(400);
  ok(await st((s) => s.terrains.length) === 1 && await st((s) => s.terrains[0].name) === 'Pad A', 'a terrain named after the pad');
  ok(await st((s) => JSON.stringify(s.terrains[0].objects)) === '[{"kind":"pad","id":"pd1"}]', 'fed by the pad');
  ok(await st((s) => s.terrainFilters?.[0]?.match?.object?.name) === 'Pad A' && await st((s) => s.terrains[0].filters?.length) === 1, 'with the filter "object is Pad A"');
  await E(() => window.civilcraft.project.undo()); await page.waitForTimeout(300);
  ok(await st((s) => (s.terrains || []).length + (s.terrainFilters || []).length) === 0, 'ONE undo step takes the terrain and its filter away');
  await E(() => window.civilcraft.project.redo()); await page.waitForTimeout(400);
  ok(await st((s) => s.terrains.length) === 1, 'redo brings it back');
  await sel({ kind: 'pad', id: 'pd1' });
  ok(await page.locator('[data-obj-tn-open]').count() === 1 && await page.locator('[data-obj-tn-export]').count() === 1, 'the pad now shows Open terrain and Export LandXML');
  await E(() => document.querySelector('[data-obj-tn-open]')?.scrollIntoView({ block: 'center' })); await page.waitForTimeout(200);
  await shot('02-pad-terrain.png');

  console.log('\nThe terrains explorer');
  await E(() => window.civilcraft.command('terrains')); await page.waitForSelector('[data-tn-explorer]');
  await page.click('[data-tn="tn900"] summary, [data-tn] summary', { position: { x: 200, y: 8 } }).catch(() => {}); await page.waitForTimeout(300);
  const tid = await st((s) => s.terrains[0].id);
  await page.evaluate((id) => { document.querySelector(`[data-tn="${id}"]`).open = true; }, tid); await page.waitForTimeout(300);
  ok(await page.locator('[data-tn-object]').count() === 1, 'the terrain lists the pad as a design object');
  ok(/triangles/.test(await page.locator(`[data-tn-stats="${tid}"]`).textContent()), 'its figures line shows triangles: ' + await page.locator(`[data-tn-stats="${tid}"]`).textContent());
  ok(await page.locator('[data-tn-redundant]').count() === 1, 'it says the pad is already in the proposed surface (not laid in twice)');
  ok(await page.locator('[data-tn-from]').count() === 1, 'the setting "Proposed surface made from" is there');
  await shot('03-explorer.png');

  console.log('\nTerrains only');
  const z0 = [await zAt(60, 60), await zAt(135, 75), await zAt(25, 60)];
  ok(near(z0[0], 110) && near(z0[1], 108) && near(z0[2], 105), 'design objects mode: pad A 110, pad B 108, slope 105', z0);
  await page.selectOption('[data-tn-from]', 'terrains'); await page.waitForTimeout(600);
  ok(await st((s) => s.proposedFrom) === 'terrains', 'the setting is on');
  const z1 = [await zAt(60, 60), await zAt(135, 75), await zAt(25, 60)];
  ok(near(z1[0], 110) && near(z1[1], 100) && near(z1[2], 105), 'terrains only: pad A (in its terrain) 110, pad B (in no terrain) 100', z1);
  ok(await page.locator('[data-tn-outside]').count() === 1 && /Pad B/.test(await page.locator('[data-tn-outside]').textContent()), 'the explorer lists Pad B as not in the proposed surface: ' + await page.locator('[data-tn-outside]').textContent());
  await shot('04-terrains-only.png');
  await E(() => window.civilcraft.project.undo()); await page.waitForTimeout(400);
  ok(await st((s) => s.proposedFrom) === undefined && near(await zAt(135, 75), 108), 'one undo: back to design objects (pad B 108)');
  await E(() => window.civilcraft.project.redo()); await page.waitForTimeout(400);

  console.log('\nFilter: object is <name>');
  await page.click(`[data-tn-menu="${tid}"]`); await page.click('[data-tn-act="filters"]'); await page.waitForSelector('[data-tf-dialog]');
  await page.click('[data-tf-new]'); await page.waitForSelector('[data-tf-obj-name]');
  await page.fill('[data-tf-name]', 'Pad B only'); await page.selectOption('[data-tf-obj-kind]', 'pad'); await page.fill('[data-tf-obj-name]', 'Pad B'); await page.check('[data-tf-obj-exact]');
  await shot('05-filter-editor.png');
  await page.click('[data-tf-save]'); await page.waitForTimeout(400);
  const fid = await st((s) => s.terrainFilters.find((f) => f.name === 'Pad B only')?.id);
  ok(!!fid && await st((s) => s.terrainFilters.find((f) => f.name === 'Pad B only').match.object.exact) === true, 'the filter is saved: ' + fid);
  ok(/design object/.test(await page.locator(`[data-tf-desc="${fid}"]`).textContent()) && /1/.test(await page.locator(`[data-tf-count="${fid}"]`).textContent()), 'its row says what it picks and counts 1: ' + await page.locator(`[data-tf-desc="${fid}"]`).textContent());
  await page.selectOption('[data-tf-target]', tid); await page.waitForTimeout(200);
  await page.check(`[data-tf-use="${fid}"]`); await page.click('[data-tf-add]'); await page.waitForTimeout(500);
  ok(await st((s) => s.terrains[0].objects.length) === 2, 'Add filter to terrain: Pad B is in the terrain too');
  ok(near(await zAt(135, 75), 108), 'terrains only: Pad B is in the proposed surface again (108)');
  await shot('06-filter-added.png');
  await page.click('[data-tf-close]'); await page.waitForTimeout(200);

  console.log('\nA corridor and a feature group');
  await page.click('[data-tn-close]'); await page.waitForTimeout(200);
  await sel({ kind: 'alignment', id: 'a1' });
  ok(await page.locator('[data-obj-terrain="a1"]').count() === 1, "the corridor's Properties have Make a terrain");
  await E(() => document.querySelector('[data-obj-terrain]')?.scrollIntoView({ block: 'center' })); await page.waitForTimeout(200);
  await shot('07-corridor-properties.png');
  await page.click('[data-obj-terrain="a1"]'); await page.waitForTimeout(800);
  ok(await st((s) => s.terrains.length) === 2 && await st((s) => s.terrains[1].name) === 'Main St', 'a terrain named after the corridor');
  ok(near(await zAt(100, 140), 103, 1e-3), 'terrains only: the road reads its design level 103');
  const tri = await E(() => window.civilcraft.project.terrainBuilt(window.civilcraft.project.state.terrains[1]).stats?.triangles);
  ok(tri > 50, 'the corridor terrain has triangles: ' + tri);
  await E(() => window.civilcraft.command('feature-groups')); await page.waitForSelector('[data-fg-explorer]');
  await page.evaluate(() => { document.querySelector('[data-fg="fg1"]').open = true; }); await page.waitForTimeout(300);
  ok(await page.locator('[data-fg-make-terrain="fg1"]').count() === 1, "the group's panel has Make a terrain");
  await page.click('[data-fg-make-terrain="fg1"]'); await page.waitForTimeout(600);
  ok(await st((s) => s.terrains.length) === 3 && await st((s) => s.terrains[2].name) === 'Lot', 'a terrain named after the feature group');
  ok(near(await zAt(110, 20), 102, 1e-6), 'terrains only: the group reads 102 through its terrain');
  await page.click('[data-fg-close]'); await page.waitForTimeout(200);
  ok(await st((s) => JSON.stringify(s.terrains[0].objects.map((o) => o.id))) === '["pd1","pd2"]', 'the first terrain still holds both pads');
  await E(() => window.civilcraft.command('terrains')); await page.waitForSelector('[data-tn-explorer]');
  for (const id of await st((s) => s.terrains.map((x) => x.id))) await page.evaluate((i) => { const d = document.querySelector(`[data-tn="${i}"]`); if (d) d.open = true; }, id);
  await page.waitForTimeout(300); await shot('08-three-terrains.png');

  console.log('\nExport');
  const t1 = await st((s) => s.terrains[0].id);
  await page.click(`[data-tn-menu="${t1}"]`); await page.waitForSelector('[data-tn-popup]');
  await shot('09-menu.png');
  const [dl1] = await Promise.all([page.waitForEvent('download'), page.click('[data-tn-act="export"]')]);
  const xmlPath = path.join(SHOTS, 'export.xml'); await dl1.saveAs(xmlPath);
  const xml = fs.readFileSync(xmlPath, 'utf8');
  ok(/<Surface name="Pad A"/.test(xml) && (xml.match(/<F>/g) || []).length > 100 && /<Breakline /.test(xml), 'LandXML downloaded: a Surface with faces and breaklines (' + (xml.match(/<F>/g) || []).length + ' faces)');
  const back = await E((text) => { return import('/assets/apps/civilcraft/dev/landxml.js').then((m) => { const r = m.readLandXml(text, { fast: false }); return { n: r.surfaces.length, faces: r.surfaces[0].faces.length, bnd: r.surfaces[0].boundary?.length }; }); }, xml);
  ok(back.n === 1 && back.faces === (xml.match(/<F>/g) || []).length, 'our own reader reads it back: ' + JSON.stringify(back));
  await page.click(`[data-tn-menu="${t1}"]`); await page.waitForSelector('[data-tn-popup]');
  const [dl2] = await Promise.all([page.waitForEvent('download'), page.click('[data-tn-act="export-dxf"]')]);
  const dxfPath = path.join(SHOTS, 'export.dxf'); await dl2.saveAs(dxfPath);
  const dxf = fs.readFileSync(dxfPath, 'utf8');
  ok((dxf.match(/\n3DFACE\r/g) || []).length > 100, 'DXF downloaded: ' + (dxf.match(/\n3DFACE\r/g) || []).length + ' 3D faces');
  await page.click('[data-tn-close]'); await page.waitForTimeout(200);
  await sel({ kind: 'pad', id: 'pd1' });
  const [dl3] = await Promise.all([page.waitForEvent('download'), page.click('[data-obj-tn-export]')]);
  ok(/\.xml$/.test(dl3.suggestedFilename()), "the pad's own Export LandXML button downloads: " + dl3.suggestedFilename());

  console.log('\nFollows the pad; save and reopen');
  await E(() => window.civilcraft.project.change('lift', (s) => { const p = s.pads.find((x) => x.id === 'pd1'); p.z = 112; p.pts.forEach((q) => { q.z = 112; }); }));
  await page.waitForTimeout(400);
  ok(near(await zAt(60, 60), 112, 1e-6), 'terrains only: lift the pad to 112 and the proposed surface follows through its terrain');
  const json = await E(() => JSON.stringify(window.civilcraft.project.toJSON()));
  await open(json); await page.waitForTimeout(500);
  ok(await st((s) => s.proposedFrom) === 'terrains' && await st((s) => s.terrains.length) === 3, 'saved and reopened: the setting and the three terrains are back');
  ok(near(await zAt(60, 60), 112, 1e-6) && near(await zAt(135, 75), 108, 1e-6), 'and read the same (112, 108)');
  await shot('10-reopened.png');
  ok(problems.length === 0, 'no page errors', problems);
} finally { await browser.close(); admin('down'); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
