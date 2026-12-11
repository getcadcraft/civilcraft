#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-quality.mjs — how finely curved faces of other programs' 3D solids are drawn (MW.88), in the lab, headless:
 *
 *   flock /var/lock/cmp-browser.lock node tools/acis/browser-quality.mjs [--shots <dir>]
 *
 * CadCraft: open fixtures/showcase/cadcraft-acis-solids.dwg (the open options ask; Normal), the 3D tab's triangle count; Draw
 * solids again at Fine (more) and Coarse (fewer), Custom angle 5°, sag alone, longest edge alone; plan lines follow; STL
 * export has the chosen triangle count; a very fine Custom setting reports the limit; Settings keeps the choice after a
 * reload. ModelCraft: the same file imported at Coarse and at Fine: two counts. Run as root (test admin via admin.php).
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const args = process.argv.slice(2);
const si = args.indexOf('--shots');
const SHOTS = si >= 0 ? args[si + 1] : path.join(REPO, 'tmp/shots/acis-quality');
fs.mkdirSync(SHOTS, { recursive: true });
const FILE = path.join(REPO, 'fixtures/showcase/cadcraft-acis-solids.dwg');
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const adminPhp = path.join(REPO, 'tools/cadcraft-test/admin.php');
const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'up'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block', acceptDownloads: true });
const problems = [];
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const num = (s) => +String(s).replace(/[^0-9.]/g, '');

try {
  await page.goto(BASE + '/admin/login', { waitUntil: 'domcontentloaded' });
  await page.fill('input[name="email"]', admin.email);
  await page.fill('input[name="password"]', admin.password);
  await Promise.all([page.waitForNavigation(), page.click('form button[type="submit"]')]);

  console.log('\n== CadCraft');
  await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.removeItem('cadcraft.settings'));
  await page.reload({ waitUntil: 'networkidle' });
  if (!(await page.evaluate(() => !!window.cadcraft))) throw new Error('CadCraft did not start');
  await page.setInputFiles('[data-file]', FILE);
  await page.waitForSelector('[data-acis-open-quality]', { timeout: 30000 });
  ok(true, 'open options ask how finely the solids are drawn');
  const est = await page.waitForFunction(() => /About [\d,]+ triangles/.test(document.querySelector('[data-acis-open-quality] [data-acis-quality-estimate]')?.textContent || ''), null, { timeout: 30000 }).then(() => page.textContent('[data-acis-open-quality] [data-acis-quality-estimate]'));
  const estNormal = num(est.match(/[\d,]+/)[0]);
  console.log('  (' + est.trim() + ')');
  await page.screenshot({ path: path.join(SHOTS, 'cadcraft-open-options.png') });
  await page.click('dialog [data-key="go"]');
  await page.waitForFunction(() => window.cadcraft.doc.solids?.length > 0, null, { timeout: 30000 });
  await page.click('[data-tabs] [role="tab"]:has-text("3D")');
  await page.waitForFunction(() => window.cadcraft.host.ws3d?.view3d?.solidGroup?.children.length > 0, null, { timeout: 30000 });
  const tris = () => page.evaluate(() => window.cadcraft.host.ws3d.solidMeshes().triangles);
  const meshTris = () => page.evaluate(() => window.cadcraft.host.ws3d.view3d.solidGroup.children.filter((o) => o.isMesh).reduce((n, m) => n + m.geometry.index.count / 3, 0));
  const normal = await tris();
  ok(Math.abs(normal - estNormal) <= normal * 0.2, `Normal: ${normal} triangles on the 3D tab (the options said about ${estNormal})`);
  ok((await meshTris()) === normal, 'the drawn meshes hold the same count');
  await page.evaluate(() => window.cadcraft.host.ws3d.fit());
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(SHOTS, 'cadcraft-3d-normal.png') });

  const planSegs = () => page.evaluate(async () => {
    const m = await import(new URL('acis-plan.js', [...document.querySelectorAll('script[type="module"]')].map((s) => s.src).find((s) => /cadcraft/.test(s))).href);
    return doc_segs(m);
    function doc_segs(mod) { let n = 0; for (const s of window.cadcraft.doc.solids) { const w = mod.wireOf(s); n += w?.n || 0; } return n; }
  });
  const again = async (preset, custom) => {
    await page.click('[data-solids-again]');
    await page.waitForSelector('[data-solids-again-dialog]');
    await page.selectOption('[data-solids-again-dialog] select', preset);
    if (custom) for (const [k, v] of Object.entries(custom)) await page.fill(`[data-solids-again-dialog] input[name="acisQuality${k[0].toUpperCase() + k.slice(1)}"]`, String(v));
    await page.waitForTimeout(300);
    const e = (await page.textContent('[data-solids-again-dialog] [data-acis-quality-estimate]')) || '';
    await page.click('[data-solids-again-apply]');
    await page.waitForFunction(() => /drawn again/.test(document.querySelector('[data-solids-again-result]')?.textContent || ''), null, { timeout: 120000 });
    const said = await page.textContent('[data-solids-again-result]');
    await page.click('[data-solids-again-close]');
    await page.waitForTimeout(300);
    return { said, est: e };
  };
  const segsNormal = await planSegs();
  const f = await again('fine');
  const fine = await tris(); const fine0 = fine;
  await page.waitForFunction((n) => window.cadcraft.host.ws3d.view3d.solidGroup.children.filter((o) => o.isMesh).reduce((a, m) => a + m.geometry.index.count / 3, 0) === n, fine0, { timeout: 30000 }).catch(() => {});
  ok(fine > normal * 2 && (await meshTris()) === fine, `Fine: ${normal} → ${fine} triangles, shown ("${f.said.trim()}"; meshes hold ${await meshTris()})`);
  await page.screenshot({ path: path.join(SHOTS, 'cadcraft-3d-fine.png') });
  const segsFine = await planSegs();
  ok(segsFine > segsNormal, `plan lines follow: ${segsNormal} → ${segsFine} segments`);
  // STL export has the Fine count
  const stl = async () => {
    const dl = page.waitForEvent('download', { timeout: 60000 });
    await page.evaluate(() => window.cadcraft.engine?.text ? window.cadcraft.engine.text('STLOUT') : null);
    const d = await dl;
    const p = path.join(SHOTS, 'out.stl'); await d.saveAs(p);
    const b = fs.readFileSync(p);
    return b.readUInt32LE(80);
  };
  let stlN = null;
  try { stlN = await stl(); } catch (e) { console.log('  (STL export not captured: ' + e.message.split('\n')[0] + ')'); }
  ok(stlN === fine, `STL export holds the Fine count (${stlN} of ${fine})`);
  const c = await again('coarse');
  const coarse = await tris();
  ok(coarse < normal, `Coarse: ${coarse} < Normal ${normal} ("${c.said.trim()}")`);
  const segsCoarse = await planSegs();
  ok(segsCoarse < segsNormal, `plan lines at Coarse: ${segsCoarse} < ${segsNormal}`);
  await page.screenshot({ path: path.join(SHOTS, 'cadcraft-3d-coarse.png') });
  const a5 = await again('custom', { angle: 5, sag: 0, maxEdge: 0 }); const nA5 = await tris();
  const sg = await again('custom', { angle: 90, sag: 0.01, maxEdge: 0 }); const nSag = await tris();
  const ed = await again('custom', { angle: 90, sag: 0, maxEdge: 1 }); const nEdge = await tris();
  console.log(`  (custom: angle 5° ${nA5}; sag 0.01 ${nSag}; longest edge 1 ${nEdge})`);
  ok(nA5 > normal && nSag !== nA5 && nEdge !== nSag && nA5 !== coarse, 'Custom: angle, sag and longest edge each change the mesh');
  // the limit
  // the solids here are small: a smaller limit (per solid, test hook) stands for a very big file
  await page.evaluate(() => { window.ccAcisMaxTriangles = 3000; });
  const lim = await again('custom', { angle: 1, sag: 0, maxEdge: 0 });
  ok(/Limit reached/.test(lim.said), 'a very fine Custom setting says the limit was reached', lim.said);
  const nLim = await tris();
  const drawnAll = await page.evaluate(() => { const sm = window.cadcraft.host.ws3d.solidMeshes(); return { solids: sm.solids, meshes: window.cadcraft.host.ws3d.view3d.solidGroup.children.filter((o) => o.isMesh).length, nd: sm.notDrawn.size }; });
  ok(nLim > 0 && drawnAll.solids === 7 && drawnAll.nd === 0, `…and drew every solid at a coarser setting (${nLim} triangles; ${JSON.stringify(drawnAll)})`);
  await page.screenshot({ path: path.join(SHOTS, 'cadcraft-limit.png') });
  await page.evaluate(() => { window.ccAcisMaxTriangles = 0; });
  // Settings keeps the choice after a reload
  await again('custom', { angle: 5, sag: 0, maxEdge: 0 });
  await page.reload({ waitUntil: 'networkidle' });
  const kept = await page.evaluate(() => JSON.parse(localStorage.getItem('cadcraft.settings') || '{}').acisQuality);
  ok(kept?.preset === 'custom' && kept.angle === 5, 'Settings keeps the choice after a reload ' + JSON.stringify(kept));
  await page.evaluate(() => localStorage.removeItem('cadcraft.settings'));

  console.log('\n== ModelCraft');
  const counts = {};
  for (const preset of ['coarse', 'fine']) {
    await page.goto(BASE + '/lab/modelcraft', { waitUntil: 'networkidle' });
    await page.evaluate(() => localStorage.removeItem('modelcraft.settings'));
    await page.reload({ waitUntil: 'networkidle' });
    // the status line is replaced quickly: keep what it said
    await page.evaluate(() => { window.__said = ''; new MutationObserver(() => { const m = document.body.innerText.match(/Curved faces drawn at [A-Za-z]+: [\d,]+ triangles[^\n]*/); if (m) window.__said = m[0]; }).observe(document.body, { subtree: true, childList: true, characterData: true }); });
    await page.setInputFiles('[data-file-import]', FILE);
    await page.waitForSelector('[data-acis-import-quality]', { timeout: 30000 });
    await page.selectOption('[data-acis-import-quality] select', preset);
    await page.waitForFunction(() => /About [\d,]+ triangles/.test(document.querySelector('[data-acis-import-quality] [data-acis-quality-estimate]')?.textContent || ''), null, { timeout: 30000 });
    const e = await page.textContent('[data-acis-import-quality] [data-acis-quality-estimate]');
    if (preset === 'fine') await page.screenshot({ path: path.join(SHOTS, 'modelcraft-import-options.png') });
    await page.click('dialog [data-key="go"]');
    await page.waitForFunction(() => !!window.__said, null, { timeout: 120000 });
    const said = await page.evaluate(() => window.__said);
    counts[preset] = num(said.match(/: ([\d,]+) triangles/)[1]);
    console.log(`  (${preset}: ${said}; options said: ${e.trim()})`);
    ok(Math.abs(counts[preset] - num(e.match(/[\d,]+/)[0])) <= counts[preset] * 0.2, `${preset}: the import count ${counts[preset]} matches the estimate`);
    const st = await page.evaluate(() => JSON.parse(localStorage.getItem('modelcraft.settings') || '{}').acisQuality?.preset);
    ok(st === preset, `${preset}: the choice is kept in the settings`);
  }
  ok(counts.coarse < counts.fine, `Coarse ${counts.coarse} < Fine ${counts.fine}`);
  await page.screenshot({ path: path.join(SHOTS, 'modelcraft-fine.png') });
  ok(!problems.length, 'no console errors', problems.slice(0, 5).join(' | '));
} catch (e) {
  fail++;
  console.log('  FAIL ' + (e?.stack || e));
  await page.screenshot({ path: path.join(SHOTS, 'error.png') }).catch(() => {});
} finally {
  await browser.close();
  execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'down']);
}
console.log(`\n${pass} passed, ${fail} failed (shots: ${SHOTS})`);
process.exit(fail ? 1 : 0);
