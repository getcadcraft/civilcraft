#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-jobxml.mjs — Open a JobXML survey file as points, against /lab/civilcraft (the dev build).
 *   flock /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw852 --lab --timeout 900 -- tools/civilcraft-test/browser-jobxml.mjs
 * Reads fixtures/jobxml-sample.jxl beside it. Screenshots in $CC_SHOTS, else tmp/ beside the run.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SHOTS = process.env.CC_SHOTS || path.resolve('tmp/shots/civilcraft-jobxml');
fs.mkdirSync(SHOTS, { recursive: true });
const JXL = fs.readFileSync(path.join(HERE, 'fixtures/jobxml-sample.jxl'));
const LANDXML = '<?xml version="1.0"?><LandXML xmlns="http://www.landxml.org/schema/LandXML-1.2" version="1.2"><Units><Metric linearUnit="meter" areaUnit="squareMeter" volumeUnit="cubicMeter" temperatureUnit="celsius" pressureUnit="HPA"/></Units><CgPoints><CgPoint name="L1">100 200 10</CgPoint><CgPoint name="L2">110 210 11</CgPoint><CgPoint name="L3">120 190 12</CgPoint></CgPoints></LandXML>';
const s60 = 50 * Math.sin(Math.PI / 3);
const WANT = [['STN1', 5000, 2000, 100], ['BS1', 5300, 2400, 102], ['T1', 5060, 2080, 100], ['T2', 5000 - 0.8 * s60, 2000 + 0.6 * s60, 124.5], ['T3', 5160, 1880, 99.7]];   // hand calculation: point, northing, easting, elevation (m)
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 900) : '')); } };
const browser = await launch({ webgl: true });
const problems = [], refused = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); } catch { /* */ } delete window.showSaveFilePicker; delete window.showOpenFilePicker; });
  await ctx.addCookies(labCookie());
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('response', (r) => { if (r.status() >= 400) refused.push(r.status() + ' ' + r.url().replace(BASE, '')); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  page.on('dialog', (d) => d.accept());
  const E = (fn, arg) => page.evaluate(fn, arg);
  const wait = (ms = 350) => page.waitForTimeout(ms);
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, n + '.png') });
  const fresh = async () => {
    await E(() => { if (window.civilcraft) window.civilcraft.project.saved = window.civilcraft.project.version; }).catch(() => {});
    await page.goto(BASE + '/lab/civilcraft', { waitUntil: 'networkidle' });
    await wait(800);
    while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await wait(150); }
    await page.waitForFunction(() => window.civilcraft?.project);
    if (await page.$('.nh-offer [data-k="no"]')) { await page.click('.nh-offer [data-k="no"]'); await wait(200); }
  };
  // the app's own Open file box
  const open = async (name, buffer) => { await page.setInputFiles('input[type=file][data-file]', { name, mimeType: 'application/octet-stream', buffer: Buffer.from(buffer) }); await wait(900); };
  const dlg = () => E(() => { const d = document.querySelector('[data-import]'), vis = (s) => { const n = d.querySelector(s); return !!n && n.getClientRects().length > 0; };
    return { open: d.open, title: d.querySelector('h2').textContent, file: d.querySelector('[data-imp-file]').textContent, summary: d.querySelector('[data-imp-summary]').textContent, bad: d.querySelector('[data-imp-bad]').textContent, rows: [...d.querySelectorAll('[data-imp-preview] tbody tr')].map((r) => [...r.cells].map((c) => c.textContent)), columns: vis('[data-imp-format]'), units: vis('[data-imp-unit]'), disabled: d.querySelector('[data-imp-ok]').disabled }; });
  const points = () => E(() => window.civilcraft.project.points.map((p) => ({ n: p.n, x: p.x, y: p.y, z: p.z, d: p.d })));
  const metres = () => E(() => { window.civilcraft.project.change('units', (s) => { s.units = 'm'; }); });
  const num = (s) => Number(String(s).replace(/,/g, ''));

  console.log('\n1. a JobXML file in a metre project');
  await fresh(); await metres();
  await open('job.jxl', JXL);
  let d = await dlg(); await shot('1-dialog');
  ok(d.open && d.title === 'Import points' && d.file === 'job.jxl', 'the Import points dialog opens', d);
  ok(/: 5 \(stored coordinates: 2; reduced from shots: 3\)/.test(d.summary), 'says two stored, three reduced', d.summary);
  ok(/Assumed: the lengths in the file are in metres/.test(d.summary) && /shows distances as: Metres/.test(d.summary), 'says the units assumed', d.summary);
  ok(/only been tried on files made here/.test(d.summary), 'says it has only been tried on our files');
  ok(/BAD1/.test(d.bad) && /BAD2/.test(d.bad), 'the two damaged records are listed', d.bad);
  ok(!d.columns && d.units && !d.disabled, 'no column order list; a units list', d);
  ok(d.rows.length === 5 && WANT.every(([id, n, e, z]) => d.rows.some((r) => r[0] === id && Math.abs(num(r[1]) - n) < 0.001 && Math.abs(num(r[2]) - e) < 0.001 && Math.abs(num(r[3]) - z) < 0.001)), 'preview within 1 mm of the hand calculation', d.rows);
  await page.click('[data-imp-ok]'); await wait(900);
  let p = await points(); await shot('2-imported');
  ok(p.length === 5 && WANT.every(([id, n, e, z]) => { const q = p.find((k) => k.n === id); return q && Math.abs(q.y - n) < 0.001 && Math.abs(q.x - e) < 0.001 && Math.abs(q.z - z) < 0.001; }), 'five points within 1 mm', p);
  ok(p.find((q) => q.n === 'T2')?.d === 'TREE', 'codes kept');
  await E(() => window.civilcraft.command('undo')); await wait(600);
  ok((await points()).length === 0, 'one Undo removes the imported points', await points()); await shot('3-undone');

  console.log('\n2. the same file in a feet project; .xml name; the units list');
  await fresh();
  await open('job.xml', JXL);
  d = await dlg();
  const ft = 3937 / 1200, t1 = d.rows.find((r) => r[0] === 'T1');
  ok(d.open && t1 && Math.abs(num(t1[1]) - 5060 * ft) < 0.001 && Math.abs(num(t1[2]) - 2080 * ft) < 0.001, 'converted to US survey feet, the .xml name is read as JobXML', d);
  await page.selectOption('[data-imp-unit]', 'usft'); await wait(200);
  d = await dlg(); await shot('4-units');
  ok(Math.abs(num(d.rows.find((r) => r[0] === 'T1')[1]) - 5060) < 0.001 && /as chosen/.test(d.summary), 'file units chosen as US survey feet', d);
  await page.click('[data-import] .cv-dlg-foot [data-close]'); await wait(300);
  ok((await points()).length === 0, 'Cancel imports nothing');

  console.log('\n3. a point file and a LandXML file after it');
  await open('pts.csv', 'Point,Northing,Easting,Elevation,Description\n1,10,20,1,GRD\n2,30,40,2,GRD\n3,50,10,3,GRD\n');
  d = await dlg();
  ok(d.open && d.columns && !d.units, 'the dialog is itself again for a point file', d);
  await page.click('[data-import] .cv-dlg-foot [data-close]'); await wait(300);
  await fresh();
  await open('site.xml', LANDXML);
  p = await points(); d = await dlg(); await shot('5-landxml');
  ok(!d.open && p.length === 3 && p.some((q) => q.n === 'L1' && q.y === 100 && q.x === 200), 'a LandXML .xml still opens as LandXML', { p, open: d.open });

  console.log('\n4. shots without station coordinates');
  await fresh();
  await open('nostation.jxl', String(JXL).replace(/<PointRecord ID="[12]">.*\n/g, ''));
  d = await dlg(); await shot('6-refused');
  ok(d.open && d.disabled && /No points can be imported/.test(d.summary) && /Station STN1 has no coordinates/.test(d.bad) && !d.rows.length, 'refused in words, nothing placed', d);
  await page.click('[data-import] .cv-dlg-foot [data-close]'); await wait(300);

  console.log('\n5. Survey adjustment reads the same file');
  await E(() => window.civilcraft.command('geo-survey')); await wait(900);
  const has = await page.$('[data-geo-import]');
  ok(!!has, 'the Survey adjustment window with Import');
  if (has) {
    const chooser = page.waitForEvent('filechooser');
    await has.click();
    await (await chooser).setFiles({ name: 'job.jxl', mimeType: 'application/octet-stream', buffer: JXL });
    await wait(900); await shot('7-adjust');
    const got = await E(() => [...document.querySelectorAll('textarea')].map((a) => a.value.split('\n').filter(Boolean)));
    const [pts, obs] = [got.find((a) => /^STN1,/.test(a[0] || '')) || [], got.find((a) => /^(dir|dist),/.test(a[0] || '')) || []];
    ok(pts.length === 5 && pts.filter((l) => /fixed/.test(l)).length === 2 && pts.some((l) => /^T1, 2080, 5060/.test(l)) && obs.length === 7, 'it imports the job: two fixed and three free points, seven measurements', got);
  }

  console.log('\n6. help');
  await fresh();
  const help = await E(async () => (await (await fetch('/assets/apps/civilcraft/dev/help/help.js', { cache: 'reload' })).text()).includes('JobXML survey file'));
  ok(help, 'the help has the JobXML section');
  const limited = refused.filter((l) => l.startsWith('429 '));
  if (refused.length) console.log('  requests answered with an error:', JSON.stringify(refused.slice(0, 20)));
  const real = problems.filter((l) => !(limited.length && /status of 429/.test(l)));
  ok(!real.length, 'no console errors (rate-limit answers to the test\'s repeated page loads are listed apart: ' + limited.length + ')', real);
} catch (e) { fail++; console.log('  FAIL threw — ' + e.stack); }
finally { await browser.close(); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
