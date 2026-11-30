#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-extra-surfaces.mjs — civilcraft#6 and #7 in headless Chromium at https://getcadcraft.com/lab/civilcraft:
 *  #6  a LandXML file with three surfaces opens with two extra surfaces in the Surface panel; Use as existing ground switches; the project
 *      saved and reopened keeps them; Export › LandXML and Export › IFC (4.3) write all three; an IFC file with three terrain surfaces
 *      opened through the file chooser keeps two as extra surfaces (and the 3D scene has meshes for them).
 *  #7  the demo project's design profile (950 / 1300 / 1700 / 1898.885 / 2068.885, past both ends of the alignment) exported to IFC 4.3
 *      and opened again gives the same PVIs.
 *   node tools/civilcraft-test/browser-extra-surfaces.mjs [--out <dir>]      Run as root (minted session, tag cwl).
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const OUT = (() => { const i = process.argv.indexOf('--out'); return i > 0 ? process.argv[i + 1] : path.join(REPO, 'tmp/shots/civilcraft-extra-surfaces'); })();
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' - ' + JSON.stringify(x).slice(0, 300) : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = (cmd) => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), cmd, 'cwl'], { encoding: 'utf8' }) || '{}');
admin('up');
const sess = admin('session');

function grid(x0, y0, n, z0, slope = 0.01, step = 10) {
  const pts = [], faces = [];
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) pts.push({ x: x0 + i * step, y: y0 + j * step, z: z0 + slope * i * step });
  const at = (i, j) => j * (n + 1) + i;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { faces.push([at(i, j), at(i + 1, j), at(i + 1, j + 1)]); faces.push([at(i, j), at(i + 1, j + 1), at(i, j + 1)]); }
  return { pts, faces };
}
const lx = (name, g) => `<Surface name="${name}"><Definition surfType="TIN"><Pnts>${g.pts.map((p, i) => `<P id="${i + 1}">${p.y} ${p.x} ${p.z}</P>`).join('')}</Pnts><Faces>${g.faces.map((f) => `<F>${f.map((i) => i + 1).join(' ')}</F>`).join('')}</Faces></Definition></Surface>`;
const xml = `<?xml version="1.0"?><LandXML xmlns="http://www.landxml.org/schema/LandXML-1.2" version="1.2"><Units><Metric areaUnit="squareMeter" linearUnit="meter" volumeUnit="cubicMeter" temperatureUnit="celsius" pressureUnit="milliBars"/></Units><Project name="Three surfaces"/><Surfaces>${[lx('Existing ground', grid(1000, 2000, 6, 100)), lx('Stripped', grid(1000, 2000, 6, 95)), lx('Stockpile', grid(1010, 2010, 3, 98, 0.02))].join('')}</Surfaces></LandXML>`;

const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true });
  await ctx.addCookies([{ name: sess.name, value: sess.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message + ' ' + (e.stack || '').split('\n').slice(1, 3).join(' ')));
  await page.goto(BASE + '/lab/civilcraft', { waitUntil: 'networkidle' });
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(150); }
  await page.waitForFunction(() => window.civilcraft?.project && window.civilcraft.openText, null, { timeout: 20000 }).catch(() => { console.log('page did not start; problems: ' + problems.join(' || ')); process.exit(2); });
  const fresh = async () => { await page.evaluate(() => { try { localStorage.clear(); } catch { /* */ } }); await page.goto(BASE + '/lab/civilcraft', { waitUntil: 'networkidle' }); while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(150); } await page.waitForFunction(() => window.civilcraft?.project && window.civilcraft.openText); if (await page.evaluate(() => window.civilcraft.project.extraList().length || window.civilcraft.project.state.alignments.length)) throw new Error('not a fresh project'); };
  const extras = () => page.evaluate(() => window.civilcraft.project.extraList().map((m) => m.name));

  console.log('== #6 LandXML with three surfaces');
  await page.evaluate((x) => { window.__open = window.civilcraft.openText(x, 'three.xml'); window.__open.catch?.((e) => { window.__err = String(e); }); }, xml);
  await page.waitForFunction(() => window.civilcraft.project.extraList().length === 2 || window.__err, null, { timeout: 15000 }).catch(async () => { await page.screenshot({ path: path.join(OUT, 'stuck.png') }); throw new Error('open did not finish: ' + await page.evaluate(() => (document.querySelector('[data-status]')?.textContent || '') + ' | ' + (window.__err || '') + ' | dialogs ' + [...document.querySelectorAll('dialog[open]')].map((d) => d.className + d.textContent.slice(0, 80)).join(';'))); });
  ok((await extras()).join('|') === 'Stripped|Stockpile', 'opened: two extra surfaces named as in the file', await extras());
  const heading = await page.evaluate(() => window.civilcraft.project.state.surface.name);
  ok(heading === 'Existing ground', 'the first is the existing ground');
  const rows = async () => page.$$eval('[data-xsurfaces] [data-xs]', (r) => r.map((x) => x.textContent.replace(/\s+/g, ' ').trim()));
  const panel = await rows();
  ok(panel.length === 2 && /Stripped/.test(panel[0]) && /49 points, 72 triangles/.test(panel[0]) && /Stockpile/.test(panel[1]), 'the Surface panel lists them with their sizes', panel);
  ok(await page.$eval('[data-xsurfaces]', (e) => !e.hidden), 'the Extra surfaces block is shown');
  const note = await page.evaluate(() => (window.civilcraft.project && document.querySelector('[data-surface-report]')?.textContent) || '');
  await page.screenshot({ path: path.join(OUT, '1-landxml-open.png') });

  console.log('== save, reopen');
  const file = await page.evaluate(() => JSON.stringify(window.civilcraft.project.toJSON()));
  ok(JSON.parse(file).surfaces?.length === 2, 'the project file carries `surfaces`');
  await page.evaluate((f) => window.civilcraft.openText(f, 'three.civilcraft.json'), file);
  await page.waitForFunction(() => window.civilcraft.project.extraList().length === 2);
  ok((await rows()).length === 2, 'reopened: both rows are in the panel');

  console.log('== use as existing ground (the panel button)');
  await page.click('[data-xs] button:has-text("Use as existing ground")');
  ok((await page.evaluate(() => window.civilcraft.project.state.surface.name)) === 'Stripped' && (await extras()).sort().join('|') === 'Existing ground|Stockpile', 'Stripped is the ground; the old ground is an extra', await extras());
  ok(/^Stripped|Surface/.test(await page.$eval('[data-surface-h]', (e) => e.textContent)) && (await page.evaluate(() => window.civilcraft.project.eg().surface.stats().minZ)) === 95, 'the surface section shows the new ground (lowest elevation 95)');
  await page.evaluate(() => window.civilcraft.command('undo'));
  ok((await page.evaluate(() => window.civilcraft.project.state.surface.name)) === 'Existing ground', 'Undo switches back');
  await page.screenshot({ path: path.join(OUT, '2-after-switch.png') });

  console.log('== export LandXML');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('.cv-tools [aria-label="Export"] [data-cmd="landxml"]')]);
  const lxFile = path.join(OUT, 'export.xml'); await dl.saveAs(lxFile);
  const lxText = fs.readFileSync(lxFile, 'utf8');
  const names = [...lxText.matchAll(/<Surface name="([^"]*)"/g)].map((m) => m[1]);
  ok(names.join('|') === 'Existing ground|Stripped|Stockpile', 'LandXML export has three surfaces', names);

  console.log('== export IFC 4.3');
  await page.click('.cv-tools [aria-label="Export"] [data-cmd="ifc"]');
  await page.waitForSelector('[data-ifc][open]');
  await page.selectOption('[data-ifc-schema]', 'IFC4X3_ADD2');
  const [dl2] = await Promise.all([page.waitForEvent('download'), page.click('[data-ifc-go]')]);
  const ifcFile = path.join(OUT, 'export.ifc'); await dl2.saveAs(ifcFile);
  const ifcText = fs.readFileSync(ifcFile, 'utf8');
  const terr = [...ifcText.matchAll(/IFCGEOGRAPHICELEMENT\([^;]*?'([^']*)'[^;]*\.TERRAIN\.\);/g)].map((m) => m[1]);
  ok((ifcText.match(/\.TERRAIN\./g) || []).length === 3 && /Stripped/.test(ifcText) && /Stockpile/.test(ifcText), 'IFC export has three terrain elements (ground and two extras)', terr);
  await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));

  console.log('== IFC import with three terrain surfaces');
  await fresh();   // a new project to import into
  await page.setInputFiles('[data-file]', ifcFile);
  await page.waitForSelector('[data-ifc-in][open]');
  const opts = await page.$$eval('[data-ifc-in-eg] option', (o) => o.map((x) => x.textContent));
  ok(opts.length >= 4, 'the import dialog offers the three surfaces (and "keep the ground")', opts);
  await page.selectOption('[data-ifc-in-eg]', { index: 1 });
  await page.click('[data-ifc-in-ok]');
  await page.waitForFunction(() => window.civilcraft.project.extraList().length >= 2);
  const st = await page.evaluate(() => ({ extras: window.civilcraft.project.extraList().length, from: window.civilcraft.project.extraList().map((m) => m.from), tin: !!window.civilcraft.project.state.surface.tin, refsSurf: (window.civilcraft.project.ifcRefs || []).filter((x) => x.cls === 'surface').length, undo: window.civilcraft.project.undoStack.length }));
  ok(st.extras === 2 && st.from.every((f) => f === 'ifc') && st.tin && st.refsSurf === 0, 'import: one surface is the ground, two are kept as extra surfaces, none left as reference only', st);
  const msg = await page.$eval('[data-status]', (e) => e.textContent);
  ok(/extra surfaces 2/.test(msg), 'the status line says so', msg);
  ok((await rows()).length === 2, 'the Surface panel lists them');
  const scene = await page.evaluate(async () => { const m = await import('/assets/apps/civilcraft/dev/site3d.js'); const sc = m.buildSite3D(m.siteInput(window.civilcraft.project), {}); return sc.meshes.map((x) => x.key); });
  ok(scene.filter((k) => /^xs:/.test(k)).length === 2, '3D scene has a mesh for each extra', scene);
  await page.screenshot({ path: path.join(OUT, '3-ifc-import.png') });
  const file2 = await page.evaluate(() => JSON.stringify(window.civilcraft.project.toJSON()));
  await page.evaluate((f) => window.civilcraft.openText(f, 'after-ifc.civilcraft.json'), file2);
  await page.waitForFunction(() => window.civilcraft.project.extraList().length === 2);
  ok(true, 'the imported extras survive save and reopen');

  console.log('== #7 the IFC 4.3 round trip of a profile that runs past the alignment');
  const demo = JSON.parse(fs.readFileSync(path.join(REPO, 'tools/civilcraft-test/fixtures/ifc/demo.civilcraft.json'), 'utf8'));
  demo.alignments[0].pvis = [[950, 101, 0], [1300, 110, 120], [1700, 114, 0], [1898.885, 117, 80], [2068.885, 116, 0]].map(([sta, z, L]) => ({ sta, z, L }));
  await page.evaluate((j) => window.civilcraft.openText(j, 'demo.civilcraft.json'), JSON.stringify(demo));
  await page.waitForFunction(() => window.civilcraft.project.state.alignments.length === 1 && window.civilcraft.project.state.alignments[0].pvis.length === 5);
  await page.click('.cv-tools [aria-label="Export"] [data-cmd="ifc"]');
  await page.waitForSelector('[data-ifc][open]');
  await page.selectOption('[data-ifc-schema]', 'IFC4X3_ADD2');
  const [dl3] = await Promise.all([page.waitForEvent('download'), page.click('[data-ifc-go]')]);
  const demoIfc = path.join(OUT, 'demo-profile.ifc'); await dl3.saveAs(demoIfc);
  await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
  await fresh();
  await page.setInputFiles('[data-file]', demoIfc);
  await page.waitForSelector('[data-ifc-in][open]');
  await page.click('[data-ifc-in-ok]');
  await page.waitForFunction(() => window.civilcraft.project.state.alignments.length === 1);
  const pv = await page.evaluate(() => window.civilcraft.project.state.alignments[0].pvis.map((p) => [p.sta, p.z, p.L || 0].map((v) => +v.toFixed(3))));
  const want = [[950, 101, 0], [1300, 110, 120], [1700, 114, 0], [1898.885, 117, 80], [2068.885, 116, 0]];
  ok(JSON.stringify(pv) === JSON.stringify(want), 'IFC 4.3 read back in the browser: the same five PVIs', pv);
  await page.screenshot({ path: path.join(OUT, '4-profile.png') });
  void note;
} finally { await browser.close(); }
console.log(problems.length ? '\nconsole problems:\n  ' + [...new Set(problems)].join('\n  ') : '\n(no console errors)');
ok(!problems.some((p) => !/favicon|manifest|404|Failed to load resource/.test(p)), 'no page errors');
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
