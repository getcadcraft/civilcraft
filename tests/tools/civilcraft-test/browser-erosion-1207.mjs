#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-erosion-1207.mjs — MW.139: erosion and sediment control measures in https://getcadcraft.com/lab/civilcraft, then the saved DXF
 * in /lab/cadcraft. Real clicks on the panel and the plan, real downloads (headless Chromium, minted test admin, tag ec1207). Run as root:
 *   flock /var/lock/cmp-browser.lock timeout 280 node tools/civilcraft-test/browser-erosion-1207.mjs
 * Shots in tmp/shots/mw139-erosion/.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const SHOTS = path.join(REPO, 'tmp/shots/mw139-erosion'); fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 600) : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = (cmd) => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), cmd, 'ec1207'], { encoding: 'utf8' }) || '{}');

// ground rising 5 % to the east, metres; two feature lines and a parcel
const points = []; { let n = 1; for (let x = 0; x <= 200; x += 20) for (let y = 0; y <= 140; y += 20) points.push([String(n++), x, y, 50 + 0.05 * x, 'G']); }
const OLD = JSON.stringify({ format: 'civilcraft-project', version: 1, name: 'ec1207', units: 'm', points, seq: 900, alignments: [], pads: [],
  features: [{ id: 'f1', name: 'Low side', pts: [{ x: 10, y: 10, z: 50.5 }, { x: 90, y: 14, z: 56.5 }, { x: 170, y: 10, z: 58.5 }], closed: false },
    { id: 'f2', name: 'Swale', pts: [{ x: 10, y: 128, z: 51 }, { x: 170, y: 128, z: 59 }], closed: false }],
  parcels: [{ id: 'r1', name: 'Site', pts: [{ x: 5, y: 5 }, { x: 175, y: 5 }, { x: 175, y: 135 }, { x: 5, y: 135 }] }] });
const LINE3D = Math.hypot(80, 4, 6) + Math.hypot(80, 4, 2);

admin('up'); const sess = admin('session');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); } catch { /* */ } });
  await ctx.addCookies([{ name: sess.name, value: sess.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message + ' ' + String(e.stack).split('\n').slice(1, 7).join(' < ')));
  page.on('dialog', (d) => d.accept());
  const E = (fn, arg) => page.evaluate(fn, arg);
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, n) });
  const wait = (ms = 250) => page.waitForTimeout(ms);
  const load = async () => {
    await page.goto(BASE + '/lab/civilcraft', { waitUntil: 'networkidle' });
    while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await wait(150); }
    await page.waitForFunction(() => window.civilcraft?.project);
  };
  const open = async (text) => {
    await E(async (f) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(f, 'ec1207.civilcraft.json'); }, text);
    await page.waitForFunction(() => window.civilcraft.project.points.length >= 80); await wait(600);
    if (await page.$('.nh-offer [data-k="no"]')) { await page.click('.nh-offer [data-k="no"]'); await wait(); }
  };
  const openPanel = async () => {
    await E(() => document.querySelector('[data-cmd="erosion"]').click()); await page.waitForSelector('[data-ec-panel]');
    await page.click('[data-ec-panel] [data-fp-dock="right"]'); await wait(300);   // docked, so the panel does not cover the plan
    await E(() => window.civilcraft.command('fit')); await wait(500);
  };
  const clickAt = async (x, y) => { const s = await E(([a, b]) => window.civilcraft.toScreen(a, b), [x, y]); await page.mouse.click(s.x, s.y); await wait(200); };
  const enter = async () => { await page.keyboard.press('Enter'); await wait(350); };
  const kind = async (k, phase) => { await page.selectOption('[data-ec-kind]', k); await wait(150); if (phase) await page.selectOption('[data-ec-newphase]', phase); };
  const state = () => E(() => JSON.parse(JSON.stringify({ erosion: window.civilcraft.project.state.erosion || [], kinds: window.civilcraft.project.state.erosionKinds || [], place: window.civilcraft.project.state.erosionPlace || null })));
  const table = () => E(() => [...document.querySelectorAll('[data-ec-schedule] tbody tr')].map((tr) => [...tr.children].map((c) => c.textContent)));
  const rowOf = async (name) => (await table()).find((r) => r[1] === name);
  const facts = (id) => page.textContent(`[data-ec-facts="${id}"]`);
  const drawn = () => E(() => { window.civilcraft.view.scene(); return [...window.civilcraft.view.paths.byLayer.keys()].filter((k) => k.startsWith('EC-')).sort(); });

  await load();
  await open(OLD);
  console.log('\nAn older project');
  const before = await E(() => Object.keys(window.civilcraft.project.toJSON()).filter((k) => k.startsWith('erosion')));
  ok(before.length === 0 && (await drawn()).length === 0, 'opens with no erosion keys and no EC layers', before);
  await openPanel();
  ok(await page.locator('[data-ec-panel]').isVisible(), 'the Erosion control command opens the panel');

  await page.click('[data-ec-help]'); await wait(1200);
  const help = await E(() => document.body.innerText);
  ok(/Erosion and sediment control/.test(help) && /Add a measure/.test(help), 'Help opens the erosion control topic');
  await shot('00-help.png');
  await load(); await open(OLD); await openPanel();

  console.log('\n1. Silt fence on a feature line');
  await kind('silt-fence', 'before');
  await E(() => window.civilcraft.select({ kind: 'feature', id: 'f1' })); await wait();
  await page.click('[data-ec-online]'); await wait(400);
  let s = await state();
  ok(s.erosion.length === 1 && s.erosion[0].geom.line === 'f1', 'added on the selected line', s.erosion);
  const sf = await rowOf('Silt fence');
  ok(sf && sf[3] === LINE3D.toFixed(2) && /3D length/.test(sf[5]), 'schedule length = the line’s 3D length ' + LINE3D.toFixed(2), sf);
  ok((await drawn()).includes('EC-SILT-FENCE'), 'drawn on EC-SILT-FENCE');

  console.log('\n2. Fibre roll by clicks');
  await E(() => window.civilcraft.select(null));
  await kind('fibre-roll', 'during');
  await page.click('[data-ec-draw]'); await wait();
  await clickAt(33, 47); await clickAt(93, 53); await clickAt(147, 47); await enter();
  s = await state();
  const fr = s.erosion.find((r) => r.kind === 'fibre-roll');
  ok(fr && fr.geom.pts.length === 3 && !fr.geom.closed, 'three points, open', fr);
  ok(fr && /along the ground/.test(await facts(fr.id)), 'listed with its ground length', fr && await facts(fr.id));

  console.log('\n3. Three inlet protections and one entrance');
  await kind('inlet');
  await page.click('[data-ec-draw]'); await wait();
  await clickAt(33, 73); await clickAt(67, 73); await clickAt(107, 73); await enter();
  await kind('entrance', 'before');
  await page.click('[data-ec-draw]'); await wait();
  await clickAt(153, 73); await enter();
  ok((await rowOf('Inlet protection'))?.[2] === '3' && (await rowOf('Stabilised entrance'))?.[2] === '1', 'counts 3 and 1', await table());

  console.log('\n4. Seeding area against Measure');
  const outline = [[33, 93], [87, 93], [87, 113], [33, 113]];
  await kind('seeding', 'after');
  await page.click('[data-ec-draw]'); await wait();
  for (const p of outline) await clickAt(...p);
  await enter();
  s = await state();
  const sd = s.erosion.find((r) => r.kind === 'seeding');
  const area = (await rowOf('Seeding'))?.[4];
  await E(() => window.civilcraft.setTool('measure')); await wait();
  for (const p of [...outline, outline[0]]) await clickAt(...p);
  const said = await E(() => [...document.querySelectorAll('[role="status"], [data-status], .cv-status')].map((e) => e.textContent).join(' | '));
  await E(() => window.civilcraft.setTool('select')); await wait();
  ok(!!sd && !!area && said.replace(/[,   ]/g, '').includes(area), 'Measure on the same outline says ' + area + ' m²', said.slice(-300));

  console.log('\nLimit of disturbance and an own kind');
  await kind('limit', 'before');
  await E(() => window.civilcraft.select({ kind: 'parcel', id: 'r1' })); await wait();
  await page.click('[data-ec-online]'); await wait(300);
  ok((await page.textContent('[data-ec-disturbed]')).includes('22100.00'), 'disturbed area 170 × 130 = 22100.00', await page.textContent('[data-ec-disturbed]'));
  await E(() => window.civilcraft.select(null));
  await page.fill('[data-ec-own-name]', 'Gravel bags'); await page.click('[data-ec-own-add]'); await wait(300);
  await page.selectOption('[data-ec-newphase]', 'during');
  await page.click('[data-ec-draw]'); await wait();
  await clickAt(113, 107); await clickAt(163, 107); await enter();
  ok((await rowOf('Gravel bags'))?.[2] === '1', 'own kind added, drawn and scheduled', await table());

  console.log('\n5. Phases');
  const all = await drawn();
  const phases = (await table()).map((r) => r[0]);
  ok(phases.join() === [...phases].sort((a, b) => ['Before', 'During', 'After'].findIndex((x) => a.startsWith(x)) - ['Before', 'During', 'After'].findIndex((x) => b.startsWith(x))).join(), 'schedule grouped by phase', phases);
  await shot('01-all-phases.png');
  await page.selectOption('[data-ec-filter]', 'before'); await wait(400);
  const only = await drawn();
  ok(all.includes('EC-INLET') && only.includes('EC-SILT-FENCE') && only.includes('EC-ENTRANCE') && !only.includes('EC-INLET') && !only.includes('EC-SEEDING'), 'Phase shown = before hides the others on the plan', { all, only });
  await shot('02-before-only.png');
  await page.selectOption('[data-ec-filter]', ''); await wait(300);

  console.log('\n6. Legend, schedule on the plan, CSV');
  await page.click('[data-ec-place-legend]'); await wait();
  await clickAt(181, 135);
  await page.click('[data-ec-place-schedule]'); await wait();
  await clickAt(5, -8);
  await E(() => window.civilcraft.command('fit')); await wait(700);
  s = await state();
  ok(s.place?.legend && s.place?.schedule, 'both placed', s.place);
  const on = await drawn();
  ok(on.includes('EC-LEGEND') && on.includes('EC-SCHEDULE'), 'both drawn', on);
  await shot('03-legend-schedule.png');
  const panel = await table();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-ec-csv]')]);
  const csv = fs.readFileSync(await dl.path(), 'utf8').replace(/^﻿/, '').trim().split('\r\n').map((l) => l.split(','));
  const mism = panel.filter((r) => !csv.some((c) => c[0] === r[0] && c[1] === r[1] && c[2] === r[2] && c[3] === r[3] && c[4] === r[4]));
  ok(panel.length >= 6 && !mism.length, 'CSV has the same numbers as the schedule (' + panel.length + ' rows)', { mism, csv });
  const planText = await E(() => window.civilcraft.view.paths.texts.filter((t) => t.layer === 'EC-SCHEDULE').map((t) => t.text));
  ok(panel.every((r) => [r[1], r[3], r[4]].filter(Boolean).every((v) => planText.includes(v))), 'the schedule on the plan has them too', planText);

  console.log('\n7. Save, reload, DXF');
  const saved = await E(() => JSON.stringify(window.civilcraft.project.toJSON()));
  const kept = await state();
  await load(); await open(saved);
  const again = await state();
  ok(JSON.stringify(again) === JSON.stringify(kept) && again.erosion.length === 9, 'save and reload keeps the ' + kept.erosion.length + ' measures, the own kind and the places', again);
  ok((await drawn()).length === on.length, 'and draws the same layers', await drawn());
  const [dx] = await Promise.all([page.waitForEvent('download'), E(() => window.civilcraft.command('dxf'))]);
  const dxfFile = path.join(SHOTS, 'ec1207.dxf'); await dx.saveAs(dxfFile);
  const [dw] = await Promise.all([page.waitForEvent('download'), (async () => { await E(() => window.civilcraft.command('dwg')); await wait(400); await E(() => { const d = document.querySelector('[data-dwg-format]'); d.value = 'AC1032'; d.closest('dialog').querySelector('[data-dwg-go], .btn-plot').click(); }); })()]);
  ok(/\.dwg$/.test(dw.suggestedFilename()), 'DWG saved: ' + dw.suggestedFilename());

  const cad = await ctx.newPage();
  cad.on('pageerror', (e) => problems.push('cad pageerror: ' + e.message));
  await cad.goto(BASE + '/lab/cadcraft', { waitUntil: 'networkidle' });
  while (await cad.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await cad.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await cad.waitForTimeout(150); }
  await cad.waitForFunction(() => window.cadcraft?.doc);
  await cad.evaluate(() => window.cadcraft.doc.markSaved());
  await cad.setInputFiles('[data-file]', dxfFile);
  await cad.waitForFunction(() => window.cadcraft.doc.model.size > 100, null, { timeout: 60000 });
  await cad.waitForTimeout(800);
  const got = await cad.evaluate(() => { const by = {}; for (const e of window.cadcraft.doc.all()) if (String(e.layer).startsWith('EC-')) { by[e.layer] ||= {}; by[e.layer][e.type] = (by[e.layer][e.type] || 0) + 1; } return by; });
  const want = ['EC-ENTRANCE', 'EC-FIBRE-ROLL', 'EC-GRAVEL-BAGS', 'EC-INLET', 'EC-LEGEND', 'EC-LIMIT', 'EC-SCHEDULE', 'EC-SEEDING', 'EC-SILT-FENCE'];
  ok(want.every((l) => got[l] && Object.values(got[l]).reduce((a, b) => a + b, 0) > 0), 'CadCraft opens the DXF with the EC- layers: lines and symbols', got);
  await cad.screenshot({ path: path.join(SHOTS, '04-cadcraft-dxf.png') });
  await cad.close();

  ok(!problems.length, 'no console or page errors', problems);
} catch (e) {
  fail++; console.log('  FAIL stopped: ' + String(e.message || e).split('\n')[0]); console.log(problems);
  for (const pg of browser.contexts()[0]?.pages() || []) await pg.screenshot({ path: path.join(SHOTS, 'failed.png') }).catch(() => {});
} finally { await browser.close(); admin('down'); }
console.log('\nbrowser-erosion-1207: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
