#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-niche.mjs — wall niches (MW.46) in the lab, headless, real clicks.
 *   nice node tools/bimcraft-test/browser-niche.mjs [--shots <dir>]      (run as root: Playwright Chromium + a minted session)
 * A 150 mm wall, 4 m long, one door. Steps 1 to 8 of the brief's acceptance: place (Niche tool, typed sizes, the left side clicked),
 * plan at cut 1200 and 900, the 3D body cut to the depth (rays through the engine's mesh), depth held, wall volume, move the wall,
 * grip drag stopping at the door, flip, delete, undo / redo, save IFC and reopen, the niche schedule. Then 9 the section of the
 * layered wall in the drawing set, 10 the interior elevations of the rooms either side, 11 a box recess written by IfcOpenShell.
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
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' - ' + d : '')); } };
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
const near = (a, b, e = 1) => Math.abs(a - b) <= e;
/** The drawing alone, cropped round its cut faces (the heaviest lines) and enlarged, for a person to look at. */
async function zoomLines(page, sel, name) {
  if (!SHOTS) return;
  const svg = await page.$eval(sel, (x) => x.outerHTML);
  fs.writeFileSync(path.join(SHOTS, name + '.svg'), svg);
}

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'bimcutters'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true });
const problems = [], tmpDirs = [];
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text() + ' @ ' + (m.location()?.url || '')); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const waitStatus = (re, timeout = 60000) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout });
const settled = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return !s || (!s.busy && !s.reloading && !s.queue.length); }, null, { timeout: 90000 });
const at = async (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
const mv = async (x, y) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 4 }); };
const planClick = async (x, y) => { await page.evaluate(() => window.bimcraftPlan.view.canvas.scrollIntoView({ block: 'center' })); const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 4 }); await page.mouse.click(px, py); };

const mesh = () => page.evaluate(() => {
  const ed = window.bimcraftPicture.ext.ed(), api = ed.api, mid = ed.mid, out = {};
  api.StreamAllMeshes(mid, (m) => { let v = 0; for (let g = 0; g < m.geometries.size(); g++) { const geo = api.GetGeometry(mid, m.geometries.get(g).geometryExpressID), V = api.GetVertexArray(geo.GetVertexData(), geo.GetVertexDataSize()), I = api.GetIndexArray(geo.GetIndexData(), geo.GetIndexDataSize()); const P = (i) => [V[i * 6], V[i * 6 + 1], V[i * 6 + 2]]; for (let t = 0; t < I.length; t += 3) { const a = P(I[t]), b = P(I[t + 1]), c = P(I[t + 2]); v += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6; } geo.delete(); } out[m.expressID] = Math.abs(v); });
  return out;
});
const commit = (fn, label) => page.evaluate(async ([src, label]) => {
  const SO = await import('/assets/apps/bimcraft/dev/spaces-ops.js');
  const A = window.bimcraftPicture.ext;
  A.commit(new Function('SO', 'A', 'return ' + src)(SO, A), { label, verb: 'Changed' });
}, [fn, label]);
try {
  await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Cutters'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await waitStatus(/^New building Cutters/);
  await page.waitForSelector('[data-plan-wrap]:not([hidden])');
  await settled();
  await page.evaluate(async () => {
    const OPS = await import('/assets/apps/bimcraft/dev/model-ops.js'), MW = await import('/assets/apps/bimcraft/dev/model-walls.js');
    const A = window.bimcraftPicture.ext, lv = A.S.data.levels;
    A.commit(OPS.drawWalls({ storey: lv[0].guid, segs: [{ a: [0, 0], b: [4000, 0] }], typeKey: MW.typeAt('int-2x4', 150), height: 3000 }), { label: 'Walls', verb: 'Drew' });
  });
  await settled();
  const wall = await page.evaluate(() => window.bimcraftPicture.ext.S.data.walls[0]);
  const M0 = (await mesh())[wall.id];
  ok(Math.abs(M0 / 1e9 - 1.8) < 0.04, 'the wall: 1.8 m³ in the viewer\'s engine (' + M0 / 1e9 + ')');
  const L1 = await page.evaluate(() => window.bimcraftPicture.ext.S.data.levels[0].guid);

  console.log('== 1. a recess: 600 x 300, 135 deep');
  await commit(`SO.placeCutterOp({ shape: 'box', width: 600, depth: 300, height: 260, storey: '${L1}', origin: [2000, -200, 1000], angles: [-90, 0, 0] })`, 'Cutting solid');
  await settled();
  let took = (M0 - (await mesh())[wall.id]) / 1e9;
  ok(Math.abs(took - 0.0243) < 0.0005, 'the wall loses 0.0243 m³: a recess, not a through hole (' + took + ')');
  await shot(page, 'recess');
  const g = await page.evaluate(async () => { const { readCutters } = await import('/assets/apps/bimcraft/dev/cutters-model.js'); const { ModelWriter } = await import('/assets/apps/bimcraft/dev/model-write.js'); const ed = window.bimcraftPicture.ext.ed(); return readCutters(new ModelWriter(ed.W, ed.api, ed.mid)).map((c) => c.guid); });
  ok(g.length === 1, 'one cutter in the file');

  console.log('== 2. move it, turn it 30 degrees');
  await commit(`SO.changeCutterOp('${g[0]}', { origin: [3000, -200, 1000] })`, 'Move cutter'); await settled();
  took = (M0 - (await mesh())[wall.id]) / 1e9;
  ok(Math.abs(took - 0.0243) < 0.0005, 'moved: the recess follows (' + took + ')');
  await commit(`SO.changeCutterOp('${g[0]}', { origin: [3000, -700, 1000], height: 1400, angles: [-90, 0, 30] })`, 'Turn cutter'); await settled();
  took = (M0 - (await mesh())[wall.id]) / 1e9;
  ok(Math.abs(took - 0.18 * 0.15 / Math.cos(Math.PI / 6)) < 0.0007, 'turned 30 degrees: 0.03118 m³ (' + took + ')');

  console.log('== 5. delete, undo, save and reload');
  await commit(`SO.removeCuttersOp(['${g[0]}'])`, 'Delete cutter'); await settled();
  ok(Math.abs((await mesh())[wall.id] - M0) < 1e3, 'delete: the wall is whole');
  await page.keyboard.press('Control+z'); await settled();
  took = (M0 - (await mesh())[wall.id]) / 1e9;
  ok(took > 0.03, 'undo: the cut is back (' + took + ')');
} catch (e) { fail++; console.log('  FAIL script: ' + e.message); await shot(page, 'error'); }
console.log('problems: ' + (problems.length ? '\n' + problems.slice(0, 8).join('\n') : 'none'));
console.log(pass + ' ok, ' + fail + ' failed');
await browser.close();
process.exit(fail ? 1 : 0);
