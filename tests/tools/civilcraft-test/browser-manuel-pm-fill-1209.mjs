#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** request #2593 lane 4: the Earthwork block of the lab page, a sloping site with a pad and topsoil on the natural terrain: fill is not 0, and the same figures
 *  as project.volumes(). Control: the released page (/use) shows fill 0 for the same file.   flock /var/lock/cmp-browser.lock timeout 200 node tools/civilcraft-test/browser-manuel-pm-fill-1209.mjs */
import { execFileSync } from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SHOTS = path.join(REPO, 'tmp/shots/msg1209-civ-manuel-pm'); fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0; const ok = (c, m, x) => { c ? pass++ : fail++; console.log((c ? '  ok   ' : '  FAIL ') + m + (!c && x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 300) : '')); };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = (c) => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), c, 'civmpm1209'], { encoding: 'utf8' }) || '{}');
const t0 = Date.now(); admin('up'); const sess = admin('session');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--disable-blink-features=AutomationControlled', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const pts = []; { let n = 1; for (let x = 0; x <= 200; x += 10) for (let y = 0; y <= 200; y += 10) pts.push([String(n++), x, y, 100 + 0.1 * x, 'G']); }
const FILE = (tpl) => JSON.stringify({ format: 'civilcraft-project', version: 1, name: 'fill1209', units: 'ft', points: pts, seq: 900, alignments: [], features: [],
  pads: [{ id: 'p1', name: 'House', pts: [{ x: 40, y: 60 }, { x: 70, y: 60 }, { x: 70, y: 80 }, { x: 40, y: 80 }], z: 105.5, cut: 2, fill: 2 }], ...(tpl || {}) });
async function visit(label, url) {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); } catch { /* */ } });
  await ctx.addCookies([{ name: sess.name, value: sess.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  const page = await ctx.newPage();
  await page.goto('https://getcadcraft.com' + url, { waitUntil: 'networkidle' });
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(150); }
  await page.waitForFunction(() => window.civilcraft?.project);
  // topsoil template: take the app's own example through the Terrain templates state
  await page.evaluate(async (f) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(f, 'f.civilcraft.json'); }, FILE());
  await page.waitForTimeout(1000);
  await page.evaluate(async () => {
    const m = await import(Object.keys(window).includes('x') ? '' : new URL('./templates.js', [...document.scripts].map((s) => s.src).find((s) => /civilcraft\.js/.test(s))).href);
    const t = m.exampleTemplates('ft').find((x) => x.kind === 'terrain' && /topsoil/.test(x.name));
    window.civilcraft.project.change('topsoil', (s) => { s.templates = [{ ...m.cleanTemplate(JSON.parse(JSON.stringify(t)), 'ft'), id: 'tp1', source: 'project' }]; s.terrainTemplates = [{ id: 'tt1', name: 'Topsoil', tpl: 'tp1', surface: 'eg', clip: null }]; });
  });
  await page.waitForTimeout(1200);
  const r = await page.evaluate(() => { const v = window.civilcraft.project.volumes(1); return { cut: v.cut, fill: v.fill, cutT: document.querySelector('[data-vol-cut]')?.textContent, fillT: document.querySelector('[data-vol-fill]')?.textContent }; });
  console.log('  ' + label + ' ' + JSON.stringify(r));
  await page.screenshot({ path: path.join(SHOTS, label + '-earthwork.png') });
  await ctx.close(); return r;
}
try {
  const use = await visit('05-use', '/use/civilcraft?workspace=pro-cad1');
  ok(use.fill === 0 && use.cut > 500, 'released page: fill 0 (the report), cut ' + use.cut.toFixed(1), use);
  const lab = await visit('06-lab', '/lab/civilcraft?workspace=pro-cad1');
  ok(lab.fill > 500 && Math.abs(lab.fill - lab.cut) < 1e-6, 'lab: fill ' + lab.fill.toFixed(1) + ' = cut ' + lab.cut.toFixed(1) + ' (net 0 on this balanced pad)', lab);
  ok(lab.fillT && !/^\s*0(\.0+)?\b/.test(lab.fillT), 'the Earthwork block shows the fill: "' + lab.fillT + '"', lab);
} finally { await browser.close(); admin('down'); }
console.log(`\n${pass} passed, ${fail} failed, ${(Date.now() - t0) / 1000}s`); process.exit(fail ? 1 : 0);
