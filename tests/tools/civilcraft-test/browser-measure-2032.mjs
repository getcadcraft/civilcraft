#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-measure-2032.mjs — CivilCraft 0.12 SU.2032 (suggestion #2032) in the real /lab page: Measure on the main toolbar (View group) and the
 * View group's More menu; the 3D measure (two clicks, the window's values, Copy as text); station / offset / elevation along an alignment and a
 * feature line; point, station-offset and slope labels placed by clicks (in the project file, on the plan scene, one undo step each); the Labels
 * window switching a value off; the Civil ribbon's Home › Measure group; the toolbar still one row at 1440 px. Screenshots to tmp/measure-2032/.
 *   Run as root: flock /var/lock/cadcraft-browser.lock timeout 600 node tools/civilcraft-test/browser-measure-2032.mjs
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(REPO, 'tmp/measure-2032'); fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 500) : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = (cmd) => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), cmd, 'cv2032'], { encoding: 'utf8' }) || '{}');
admin('up'); const sess = admin('session');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const t0 = Date.now();
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'https://getcadcraft.com' });
  await ctx.addCookies([{ name: sess.name, value: sess.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-hw-share', 'off'); localStorage.removeItem('civilcraft.input'); } catch { /* */ } });
  const page = await ctx.newPage();
  const problems = [];
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text().slice(0, 300)); });
  await page.goto('https://getcadcraft.com/lab/civilcraft', { waitUntil: 'networkidle' });
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(150); }
  await page.waitForFunction(() => window.civilcraft?.project);

  // a sloping site: z = 100 + x/50 (2 % up to the east), an alignment along y = 2050 from x 1000 (station 0), a feature line with its own elevations
  await page.evaluate(() => {
    const p = window.civilcraft.project;
    const pts = []; for (let i = 0; i < 21; i++) for (let j = 0; j < 21; j++) { const x = 1000 + i * 10, y = 2000 + j * 10; pts.push({ n: String(i * 21 + j + 1), x, y, z: 100 + (x - 1000) / 50, d: 'GND' }); }
    p.setPoints(pts, 'measure2032');
    p.change('seed', (s) => {
      s.alignments.push({ id: 'a900', name: 'Road', start: 0, pis: [{ x: 1000, y: 2050, r: 0 }, { x: 1200, y: 2050, r: 0 }], pvis: [] });
      s.features.push({ id: 'f901', name: 'Curb', pts: [{ x: 1020, y: 2150, z: 120 }, { x: 1180, y: 2150, z: 124 }], closed: false, use: 'off', daylight: false, cut: 2, fill: 3 });
    });
    window.civilcraft.setTool('select'); window.civilcraft.command('fit');
  });
  await page.waitForTimeout(400);
  // the result windows are not modal and the shell lets a person drag them by the title (it remembers where): park them over the right panel
  const park = async (id) => { const h = await page.$('#' + id + ' .cv-dlg-head'); if (!h) return; const b = await h.boundingBox(); await page.mouse.move(b.x + 40, b.y + b.height / 2); await page.mouse.down(); await page.mouse.move(1120, 230, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(100); };
  const scr = (x, y) => page.evaluate(([x, y]) => window.civilcraft.toScreen(x, y), [x, y]);
  const clickAt = async (x, y) => { const s = await scr(x, y); await page.mouse.move(s.x, s.y); await page.waitForTimeout(60); await page.mouse.click(s.x, s.y); await page.waitForTimeout(150); };

  console.log('\n== the main toolbar');
  const bar = await page.evaluate(() => {
    const g = document.querySelector('.cv-tools [aria-label="View"]');
    const btn = g?.querySelector(':scope > .cv-tool-row > [data-cmd="measure"]');
    const more = g?.querySelector('[data-group-menu="View"]');
    const items = more ? [...more.querySelectorAll('[data-cmd]')].map((b) => b.dataset.cmd) : [];
    const rows = () => new Set([...document.querySelectorAll('.cv-tools > .cv-tool-group')].filter((x) => x.offsetParent).map((x) => Math.round(x.getBoundingClientRect().top))).size;
    const withMine = rows(); btn.hidden = true; more.hidden = true; const before = rows(); btn.hidden = false; more.hidden = false;
    return { btn: !!btn, label: btn?.textContent.trim(), items, rows: withMine, before, surfaceStill: !!document.querySelector('.cv-tools [aria-label="Surface"] [data-cmd="measure"]') };
  });
  ok(bar.btn && bar.label === 'Measure', 'Measure is a button on the main toolbar (View group)', bar);
  ok(['measure-3d', 'measure-sta', 'label-soe', 'label-point', 'label-slope', 'labels'].every((c) => bar.items.includes(c)), 'View › More holds 3D measure, Station and offset, the three label tools and Labels', bar.items);
  ok(bar.surfaceStill, 'Measure is still in Surface › More too');
  ok(bar.rows === bar.before, 'the toolbar keeps its rows at 1440 px (' + bar.before + ')', bar);
  await page.click('.cv-tools [aria-label="View"] > .cv-tool-row > [data-cmd="measure"]');
  ok(await page.evaluate(() => window.civilcraft.tool) === 'measure', 'the toolbar button starts the Measure tool');
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
  await page.click('[data-group-menu="View"] > summary');
  await page.waitForTimeout(150);
  await page.screenshot({ path: path.join(OUT, '1-view-more.png') });

  console.log('\n== 3D measure');
  await page.click('[data-group-menu="View"] [data-cmd="measure-3d"]');
  await page.waitForTimeout(150);
  await clickAt(1050, 2100); await clickAt(1150, 2100);   // two survey points 100 apart, z 101 → 103
  const m = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('#cv-mt-measure [data-mt-v]')].map((d) => [d.dataset.mtV, d.textContent])));
  ok(m.h === '100.00 ft' && m.dz === '2.00 ft' && m.grade === '+2.00%' && m.ratio === '50.00:1', 'the window: 100.00 ft across, +2.00 ft, +2.00 %, 50.00:1', m);
  ok(m.slope === (Math.hypot(100, 2)).toFixed(2) + ' ft' && /^N 90°00'00" E$|^S 90°00'00" E$/.test(m.bearing), 'slope distance and bearing', m);
  const ends = await page.evaluate(() => document.querySelector('#cv-mt-measure [data-mt-ends]')?.innerText || '');
  ok(/2100\.00\s+1050\.00\s+101\.00/.test(ends) && /2100\.00\s+1150\.00\s+103\.00/.test(ends), 'start and end northing, easting, elevation', ends);
  await page.screenshot({ path: path.join(OUT, '2-3d-measure.png') });
  await park('cv-mt-measure');
  await page.click('#cv-mt-measure [data-mt-copy]');
  await page.waitForTimeout(200);
  const clip = await page.evaluate(() => navigator.clipboard.readText().catch((e) => 'ERR ' + e.message));
  ok(clip.startsWith('3D measure (ft)') && clip.includes('Horizontal distance\t100.00 ft') && clip.includes('Grade\t+2.00%') && clip.includes('Start\tN 2100.00, E 1050.00, El 101.00'), 'Copy as text puts the values on the clipboard', clip);
  await page.click('#cv-mt-measure [data-mt-addslope]');
  let L = await page.evaluate(() => (window.civilcraft.project.state.labels || []).map((l) => l.kind));
  ok(L.length === 1 && L[0] === 'slope', 'Add a slope label: one slope label in the project', L);

  console.log('\n== station, offset and elevation');
  await page.evaluate(() => window.civilcraft.command('measure-sta'));
  await clickAt(1100, 2050.4);    // the alignment
  await clickAt(1120, 2030);      // 120 along, 20 right (south of an eastbound line)
  let s = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('#cv-mt-measure [data-mt-v]')].map((d) => [d.dataset.mtV, d.textContent])));
  ok(s.sta === '1+20.00' && s.off === '20.00 ft right' && s.z === '102.40 (snapped)', 'alignment Road: station 1+20.00, 20.00 ft right, elevation 102.40 (the survey point snapped to)', s);
  await clickAt(1060, 2080);      // still picking on the same line
  s = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('#cv-mt-measure [data-mt-v]')].map((d) => [d.dataset.mtV, d.textContent])));
  ok(s.sta === '0+60.00' && s.off === '30.00 ft left', 'the next click on the same line: 0+60.00, 30.00 ft left', s);
  await page.screenshot({ path: path.join(OUT, '3-station.png') });
  await page.click('#cv-mt-measure [data-mt-addlabel]');
  await page.keyboard.press('Escape');
  await page.evaluate(() => window.civilcraft.command('measure-sta'));
  await clickAt(1100, 2150.3);    // the feature line (any linear element)
  await clickAt(1100, 2140);
  s = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('#cv-mt-measure [data-mt-v]')].map((d) => [d.dataset.mtV, d.textContent])));
  ok(s.line === 'Curb (feature line)' && s.sta === '0+80.00' && s.off === '10.00 ft right', 'a feature line as the alignment: 0+80.00 from its first vertex, 10.00 ft right', s);
  await page.keyboard.press('Escape');

  console.log('\n== labels');
  await page.evaluate(() => window.civilcraft.command('label-point'));
  await page.waitForSelector('#cv-mt-labels');
  await park('cv-mt-labels');
  await clickAt(1100, 2100); await clickAt(1200, 2200);
  await page.keyboard.press('Escape');
  await page.evaluate(() => window.civilcraft.command('label-soe'));
  await clickAt(1100, 2050.4); await clickAt(1150, 2070);
  await page.keyboard.press('Escape');
  await page.evaluate(() => window.civilcraft.command('label-slope'));
  await clickAt(1010, 2010); await clickAt(1010, 2190);
  await page.keyboard.press('Escape');
  L = await page.evaluate(() => (window.civilcraft.project.state.labels || []).map((l) => l.kind));
  ok(JSON.stringify(L) === JSON.stringify(['slope', 'soe', 'point', 'point', 'soe', 'slope']), 'labels placed by clicks: slope, soe (from the window), 2 points, soe, slope', L);
  const scene = await page.evaluate(() => { const c = window.civilcraft.view.sceneCache; return c ? c.scene.items.filter((i) => i.layer === 'C-ANNO-LABL' && i.kind === 'text').map((i) => i.text) : null; });
  ok(scene && scene.includes('N 2100.00') && scene.includes('E 1100.00') && scene.includes('EL 102.00') && scene.includes('STA 1+50.00') && scene.includes('20.00 LT'), 'the labels are on the plan scene (layer C-ANNO-LABL)', scene);
  const table = await page.evaluate(() => document.querySelectorAll('#cv-mt-labels [data-mt-row]').length);
  ok(table === 6, 'the Labels window lists them', table);
  // switch the easting off on the first point label (an undo step), then undo it
  const depth0 = await page.evaluate(() => window.civilcraft.project.undoStack.length);
  await page.evaluate(() => { const r = [...document.querySelectorAll('#cv-mt-labels [data-mt-row]')][2]; r.querySelector('[data-mt-show="e"]').click(); });
  await page.waitForTimeout(150);
  let pl = await page.evaluate(() => window.civilcraft.project.state.labels[2].show);
  ok(pl.e === false && pl.n === true && pl.z === true, 'a point label: easting switched off', pl);
  ok(await page.evaluate(() => window.civilcraft.project.undoStack.length) === depth0 + 1, 'one undo step');
  await page.screenshot({ path: path.join(OUT, '4-labels.png') });
  await page.evaluate(() => window.civilcraft.command('undo'));
  pl = await page.evaluate(() => window.civilcraft.project.state.labels[2].show);
  ok(pl.e === true, 'Undo brings it back', pl);
  const file = await page.evaluate(() => JSON.stringify(window.civilcraft.project.toJSON({ light: true }).labels || null));
  ok(file && JSON.parse(file).length === 6, 'the labels are in the project file');
  await page.evaluate(() => { document.querySelector('#cv-mt-labels')?.close(); document.querySelector('#cv-mt-measure')?.close(); window.civilcraft.command('fit'); });
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(OUT, '5-plan-labels.png') });

  console.log('\n== the Civil ribbon');
  const rib = await page.evaluate(async () => {
    const I = window.ccInput; if (!I) return { why: 'no ccInput' };
    const st = I.styles?.ribbon || null;
    try { await I.setStyle?.('ribbon'); } catch (e) { return { why: e.message }; }
    await new Promise((r) => setTimeout(r, 500));
    const txt = document.querySelector('.ccr-ribbon, [data-ribbon], .ai-ribbon')?.innerText || document.body.innerText;
    return { has: /3D measure/.test(txt) && /Station and offset/.test(txt), st: !!st };
  });
  ok(rib.has, 'Ribbon style: Home › Measure shows 3D measure and Station and offset', rib);
  await page.screenshot({ path: path.join(OUT, '6-ribbon.png') });
  await page.evaluate(async () => { try { await window.ccInput?.setStyle?.('civilcraft'); } catch { /* */ } });

  ok(!problems.length, 'no page errors', problems);
} finally {
  await browser.close();
}
console.log(`\n${pass} passed, ${fail} failed (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
process.exit(fail ? 1 : 0);
