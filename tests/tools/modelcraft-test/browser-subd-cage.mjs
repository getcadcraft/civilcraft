#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-subd-cage.mjs — 0.9 D9.8 in ModelCraft's real page, headless Chromium at /lab/modelcraft (rule 49; session model-part-12,
 * 2026-11-28): the Mesh workspace's Add › Grid makes a 10 x 10 quad mesh; back in the model, the grid selected, Surfaces ›
 * SubD cage › "SubD cage to exact surfaces" makes 64 exact bicubic surfaces (the inner quads) and names the 36 border quads;
 * with nothing selected it says to select a mesh; the panel's Export › STEP writes the result, which is read back by cc-nurbs and
 * (test only) by OpenCascade: 64 B-spline faces. The grid is then bent (its vertices moved in the page) and run again: the
 * surfaces follow the cage. No console errors.
 *   node tools/modelcraft-test/browser-subd-cage.mjs [--out <dir>]      (root; take /var/lock/cmp-browser.lock with flock)
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(arg('--out', path.join(REPO, 'tmp/shots/subd-cage')));
fs.mkdirSync(OUT, { recursive: true });

let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' — ' + d : '')); } };

const N = await import(pathToFileURL(path.join(REPO, 'public_html/assets/apps/modelcraft/dev/nurbs/index.js')).href);
const { chromium } = createRequire(path.join(REPO, 'tools/modelcraft-test/package.json'))('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

async function signedInContext(opts) {
  const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session'], { encoding: 'utf8' }));
  const c = await browser.newContext(opts);
  await c.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
  return c;
}

/** OpenCascade (tools/partcraft-test/venv, test only) reads the STEP: faces and how many are B-spline surfaces. */
function occRead(file) {
  const py = path.join(REPO, 'tools/partcraft-test/venv/bin/python');
  if (!fs.existsSync(py)) return null;
  const code = [
    'import sys', 'from OCP.STEPControl import STEPControl_Reader', 'from OCP.TopExp import TopExp_Explorer', 'from OCP.TopAbs import TopAbs_FACE',
    'from OCP.BRepAdaptor import BRepAdaptor_Surface', 'from OCP.GeomAbs import GeomAbs_BSplineSurface', 'from OCP.TopoDS import TopoDS',
    'r = STEPControl_Reader(); st = r.ReadFile(sys.argv[1]); r.TransferRoots(); s = r.OneShape()',
    'e = TopExp_Explorer(s, TopAbs_FACE); n = b = 0',
    'while e.More():\n  n += 1\n  b += BRepAdaptor_Surface(TopoDS.Face_s(e.Current())).GetType() == GeomAbs_BSplineSurface\n  e.Next()',
    'print(int(st), n, b)',
  ].join('\n');
  const out = execFileSync(py, ['-I', '-c', code, file], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim().split('\n').at(-1).split(' ').map(Number);
  return { status: out[0], faces: out[1], bspline: out[2] };
}

const problems = [];
try {
  const ctx = await signedInContext({ viewport: { width: 1600, height: 1000 }, locale: 'en-US', ignoreHTTPSErrors: true, serviceWorkers: 'block', acceptDownloads: true });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch { /* none */ } });   // every Properties section open
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/WebGL|GPU stall|GL_|status of 429/i.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.addInitScript(() => { window.showOpenFilePicker = undefined; window.showSaveFilePicker = undefined; });
  await page.goto(BASE + '/lab/modelcraft?space=model', { waitUntil: 'load' });
  await page.waitForFunction(() => window.modelcraft?.model, null, { timeout: 60000 });
  await page.evaluate(() => { const h = document.querySelector('[data-hint]'); if (h) h.hidden = true; });

  console.log('== Mesh workspace › Add › Grid');
  await page.selectOption('[data-workspace]', 'mesh');
  await page.waitForTimeout(300);
  await page.click('[data-mesh-add="grid"]');
  await page.waitForFunction(() => [...window.modelcraft.model.defs.values()].some((d) => d.mesh), null, { timeout: 15000 });
  const grid = await page.evaluate(() => { const d = [...window.modelcraft.model.defs.values()].find((x) => x.mesh); return { faces: d.mesh.info().faces, name: d.name }; });
  ok(grid.faces === 100, 'a 10 x 10 grid mesh: ' + JSON.stringify(grid));
  await page.selectOption('[data-workspace]', 'model');
  await page.waitForTimeout(300);
  for (let k = 0; k < 3 && !(await page.isVisible('[data-nurbs-open]')); k++) { await page.keyboard.press('Escape'); await page.waitForTimeout(250); }
  ok(await page.evaluate(() => window.modelcraft.workspace === 'model' && window.modelcraft.tools.name !== 'meshedit'), 'back in the Model workspace, the grid closed for editing (' + await page.evaluate(() => window.modelcraft.tools.name) + ')');
  await page.screenshot({ path: path.join(OUT, '0-model.png') });
  const selectGrid = () => page.evaluate(() => { const m = window.modelcraft.model; const iid = [...m.root.insts.keys()].at(-1); window.modelcraft.host.setSel([{ t: 'i', id: iid }]); });

  console.log('== Surfaces › SubD cage');
  await page.evaluate(() => document.querySelector('[data-nurbs-open]').scrollIntoView());
  await page.click('[data-nurbs-open]');
  await page.waitForSelector('[data-nurbs-panel]');
  const groups = await page.$$eval('[data-nurbs-start^="cage."]', (b) => b.map((x) => x.dataset.nurbsStart + ': ' + x.textContent.trim()));
  ok(groups.length === 1 && /cage\.surfaces: SubD cage to exact surfaces/.test(groups[0]), 'the panel has the SubD cage command — ' + groups.join());
  const note = () => page.evaluate(() => [...document.querySelectorAll('[data-nurbs-panel] .nui-note[aria-live]')].map((e) => e.textContent).join(' '));
  const items = () => page.evaluate(() => window.modelcraft.surfaces.session.doc.items.filter((i) => i.surface || i.kind === 'surface').length);

  await page.evaluate(() => window.modelcraft.host.setSel([]));
  await page.click('[data-nurbs-start="cage.surfaces"]');
  await page.click('[data-nurbs-run]');
  await page.waitForSelector('[data-nurbs-error]');
  const err = await page.textContent('[data-nurbs-error]');
  ok(/Select a mesh first/.test(err), 'nothing selected: it says to select a mesh — ' + err);
  await page.click('[data-nurbs-cancel]');

  await selectGrid();
  await page.click('[data-nurbs-start="cage.surfaces"]');
  await page.click('[data-nurbs-run]');
  await page.waitForFunction(() => window.modelcraft.surfaces.session.doc.items.length > 0, null, { timeout: 30000 });
  const l1 = await note();
  ok(/Made 64 exact surfaces from 100 cage quads/.test(l1) && /36 quads on the cage's border/.test(l1), 'the grid: 64 exact surfaces, 36 border quads named — ' + l1.slice(0, 240));
  ok(await items() === 64, '64 surfaces in the patch set');
  await page.screenshot({ path: path.join(OUT, '1-flat-grid.png') });

  console.log('== Export › STEP');
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.click('[data-nurbs-export="step"]')]);
  const stepFile = path.join(OUT, 'subd-cage.step');
  await dl.saveAs(stepFile);
  const text = fs.readFileSync(stepFile, 'utf8');
  ok(/^ISO-10303-21;/.test(text) && (text.match(/B_SPLINE_SURFACE/g) || []).length >= 64, `a STEP file (${dl.suggestedFilename()}, ${text.length} bytes): ${(text.match(/B_SPLINE_SURFACE/g) || []).length} B_SPLINE_SURFACE entries`);
  const back = N.step.readStep(text);
  ok(N.doc.surfaces(back).length === 64, 'cc-nurbs reads it back: ' + N.doc.surfaces(back).length + ' surfaces');
  const occ = occRead(stepFile);
  if (occ) ok(occ.status === 1 && occ.faces === 64 && occ.bspline === 64, 'OpenCascade reads it (test only): ' + JSON.stringify(occ));
  else console.log('  skip OpenCascade check (no venv)');

  console.log('== a bent cage: the surfaces follow it');
  await page.evaluate(() => window.modelcraft.surfaces.session.load(null));
  await page.evaluate(() => {
    const mc = window.modelcraft, d = [...mc.model.defs.values()].find((x) => x.mesh), me = d.mesh;
    mc.model.change('bend', () => { for (let v = 0; v < me.nv; v++) { const x = me.P[v * 3], y = me.P[v * 3 + 1]; me.P[v * 3 + 2] = 0.2 * (x * x + y * y); } });
    mc.host.changed();
  });
  await selectGrid();
  await page.click('[data-nurbs-start="cage.surfaces"]');
  await page.click('[data-nurbs-run]');
  await page.waitForFunction(() => window.modelcraft.surfaces.session.doc.items.length > 0, null, { timeout: 30000 });
  const bent = await page.evaluate(() => {
    const s = window.modelcraft.surfaces.session.doc.items.filter((i) => i.surface);
    let zmin = Infinity, zmax = -Infinity;
    const walk = (x) => { if (Array.isArray(x) && typeof x[0] === 'number') { zmin = Math.min(zmin, x[2]); zmax = Math.max(zmax, x[2]); } else if (Array.isArray(x)) x.forEach(walk); };
    for (const it of s) walk(it.surface.cvs);
    return { n: s.length, zmin, zmax };
  });
  ok(bent.n === 64 && bent.zmax > bent.zmin + 1, 'the bent cage: 64 surfaces, no longer flat (z ' + bent.zmin.toFixed(1) + ' … ' + bent.zmax.toFixed(1) + ' mm)');
  await page.screenshot({ path: path.join(OUT, '2-bent-grid.png') });
} catch (e) {
  fail++; console.log('  FAIL threw: ' + (e && e.stack || e));
} finally {
  for (const p of problems) { fail++; console.log('  FAIL ' + p); }
  await browser.close();
  console.log((fail ? 'FAILED' : 'ok') + ' - ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
}
