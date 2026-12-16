#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-cv-1213b.mjs — lane cv of the 2026-12-13 afternoon pass, in headless Chromium at https://getcadcraft.com/lab/civilcraft, in the
 * classic layout AND with ?workspace=pro-cad1, from an empty new project, the way a person does it (real clicks, the import's file picker):
 *   (a) FX.1211  Coordinate system > search "UTM 84 51" > pick zone 51N > the offer shows > one click > the project is in meters with that
 *                system; Undo puts both back; Save and reopen keeps both; the mirror (a feet system in a meters project) and a project with
 *                content (no button, the place is named)
 *   (b) FX.1212  empty feet project > Import > the KML > the proposal names zone 51N and meters > yes > points and lines are in the drawing;
 *                the status bar and Properties show latitude and longitude that match the file; a KMZ by drop; a southern file; a file across
 *                two zones; one undo step
 *   (c)          Measure between two placemarks (meters)    (d) GIS > Export KML and compare every coordinate with the original (1e-7°)
 *   node tools/civilcraft-test/browser-cv-1213b.mjs [--layout classic|pro-cad1|both] [--shots <dir>]   (run as root, under flock /var/lock/cmp-browser.lock)
 * Own test admin: tools/cadcraft-test/admin.php session|down cv1213b. Shots: tmp/shots/msg1213b-cv/.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const BASE = 'https://getcadcraft.com';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = arg('--shots', path.join(REPO, 'tmp/shots/msg1213b-cv'));
const LAYOUTS = arg('--layout', 'both') === 'both' ? ['classic', 'pro-cad1'] : [arg('--layout', 'both')];
const FXD = path.join(HERE, 'fixtures/kml');
fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync('/tmp/cv1213b-');
const t0 = Date.now();

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const note = (s) => console.log('  note ' + s);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const adminSession = () => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'cv1213b'], { encoding: 'utf8' }));
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const minted = adminSession();
const [cname, ...crest] = minted.cookie.split('=');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];

async function newPage(layout) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block', acceptDownloads: true });
  await ctx.addCookies([{ name: cname, value: crest.join('='), domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
  await ctx.addInitScript(() => { try { localStorage.setItem('cadcraft.tour', 'skipped'); localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-tours', 'off'); localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-fit', 'never'); } catch { /* */ } });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) problems.push(layout + ' console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push(layout + ' pageerror: ' + e.message));
  return { ctx, page };
}
const url = (layout) => BASE + '/lab/civilcraft' + (layout === 'pro-cad1' ? '?workspace=pro-cad1' : '');
const shot = (page, layout, name) => page.screenshot({ path: path.join(OUT, `${layout}-${name}.png`) });
const E = (page, f, a) => page.evaluate(f, a);
async function start(page, layout) {
  const r = await page.goto(url(layout), { waitUntil: 'networkidle' });
  if (r.status() !== 200) throw new Error('did not start: ' + url(layout) + ' ' + r.status());
  await page.waitForFunction(() => !!window.civilcraft?.project);
  await wait(500);
  await closeStartCard(page);
}
/** Open GIS > Coordinate system the way a person does: its button (the GIS group, or the layout's ribbon). */
async function openCrs(page) {
  let b = await page.$('[data-cmd="crs"]:visible');
  if (!b) {   // PRO-cad1: the Geolocation tab of the ribbon
    await page.getByRole('tab', { name: 'Geolocation', exact: true }).first().click();
    await wait(300);
    b = page.locator('button:visible', { hasText: /Coordinate system/ }).first();
  }
  await b.click();
  await page.waitForSelector('dialog[data-crs-dialog][open]');
}
/** Type a word in the layout's command line (the PRO layouts have no Import or Export button on the ribbon). */
async function typeCommand(page, word) {
  const box = await E(page, () => { const i = [...document.querySelectorAll('input')].find((x) => x.offsetParent && x.getBoundingClientRect().top > 850 && x.getBoundingClientRect().width > 150); if (!i) return null; const r = i.getBoundingClientRect(); return { x: r.left + 20, y: r.top + r.height / 2 }; });
  if (!box) throw new Error('no command line on screen');
  await page.mouse.click(box.x, box.y);
  await page.keyboard.type(word);
  await page.keyboard.press('Enter');
}
async function closeStartCard(page) { const x = await page.$('.cv-hint-close:visible'); if (x) await x.click().catch(() => {}); await wait(200); }

try {
  for (const layout of LAYOUTS) {
    console.log(`\n######## ${layout}`);
    const { ctx, page } = await newPage(layout);
    await start(page, layout);
    ok(await E(page, () => window.civilcraft.project.state.units === 'ft' && !window.civilcraft.project.state.crs), 'a new project starts in feet with no coordinate system');
    await shot(page, layout, '00-new-project');

    console.log('\n== (a) FX.1211: Coordinate system, UTM zone 51N, in a feet project');
    await openCrs(page);
    await page.fill('dialog[data-crs-dialog][open] input[type="search"]', 'UTM 84 51');
    await page.waitForSelector('dialog[data-crs-dialog][open] [data-crs-code="32651"]');
    await page.click('dialog[data-crs-dialog][open] [data-crs-code="32651"]');
    await page.waitForSelector('[data-crs-offer] [data-crs-switch]', { state: 'visible' });
    const offerText = await page.textContent('[data-crs-offer]');
    ok(/meters/.test(offerText) && /feet/.test(offerText) && /empty/.test(offerText) && /Change the project to meters and use this system/.test(offerText), 'the offer replaces the refusal: ' + offerText.replace(/\s+/g, ' ').trim().slice(0, 170));
    ok(await E(page, () => document.querySelector('.cv-crs-problem')?.hidden !== false), 'no red refusal is shown');
    await shot(page, layout, '01-offer');
    const steps0 = await E(page, () => window.civilcraft.project.undoStack.length);
    await page.click('[data-crs-switch]');
    await page.waitForSelector('dialog[data-crs-dialog]', { state: 'detached' });
    ok(await E(page, () => window.civilcraft.project.state.units === 'm' && window.civilcraft.project.state.crs?.code === 32651), 'one click: the project is in meters with WGS 84 / UTM zone 51N');
    ok(await E(page, (n) => window.civilcraft.project.undoStack.length === n + 1, steps0), 'ONE undo step');
    ok(await E(page, () => document.querySelector('[data-units]').value === 'm'), 'the Units list in the Site panel reads meters');
    await shot(page, layout, '02-after-switch');
    // save, then open it again
    const [dl] = await Promise.all([page.waitForEvent('download'), E(page, () => window.civilcraft.command('save'))]);
    const saved = path.join(TMP, layout + '-' + dl.suggestedFilename()); await dl.saveAs(saved);
    const sj = JSON.parse(fs.readFileSync(saved, 'utf8'));
    ok(sj.units === 'm' && sj.crs?.code === 32651, 'the saved file holds meters and EPSG:32651');
    await E(page, () => window.civilcraft.project.undo());
    ok(await E(page, () => window.civilcraft.project.state.units === 'ft' && window.civilcraft.project.state.crs === null), 'Undo puts both back (feet, no system)');
    await E(page, () => window.civilcraft.project.redo());
    ok(await E(page, () => window.civilcraft.project.state.units === 'm' && window.civilcraft.project.state.crs?.code === 32651), 'Redo brings both again');
    await start(page, layout);   // a fresh load = a new project
    ok(await E(page, () => window.civilcraft.project.state.units === 'ft' && !window.civilcraft.project.state.crs), 'reloaded: empty again');
    await page.setInputFiles('[data-file]', saved);
    await page.waitForFunction(() => window.civilcraft.project.state.crs?.code === 32651, null, { timeout: 20000 });
    ok(await E(page, () => window.civilcraft.project.state.units === 'm' && document.querySelector('[data-units]').value === 'm'), 'Save and reopen keeps both (meters, EPSG:32651)');

    console.log('\n== (a2) a project WITH content: no button, the place is named; the mirror in a meters project');
    await start(page, layout);
    await E(page, () => window.civilcraft.project.change('a', (s) => { s.alignments.push({ id: 'a1', name: 'Main', start: 0, pis: [{ x: 0, y: 0 }, { x: 100, y: 0 }], pvis: [], corridor: null }); }));
    await openCrs(page);
    await page.fill('dialog[data-crs-dialog][open] input[type="search"]', 'UTM 84 51');
    await page.waitForSelector('dialog[data-crs-dialog][open] [data-crs-code="32651"]');
    await page.click('dialog[data-crs-dialog][open] [data-crs-code="32651"]');
    await wait(300);
    const has = await page.textContent('.cv-crs-problem');
    ok(/already has drawing data/.test(has) && /left panel, Site, Units/.test(has) && !(await page.$('[data-crs-switch]:visible')), 'with content: no button, the message says where: ' + has.slice(0, 200));
    await shot(page, layout, '03-with-content');
    await page.click('dialog[data-crs-dialog][open] button[data-close]');
    await start(page, layout);
    await E(page, () => window.civilcraft.project.change('u', (s) => { s.units = 'm'; }));
    await openCrs(page);
    await page.fill('dialog[data-crs-dialog][open] input[type="search"]', '2277');
    await page.waitForSelector('dialog[data-crs-dialog][open] [data-crs-code="2277"]');
    await page.click('dialog[data-crs-dialog][open] [data-crs-code="2277"]');
    await page.waitForSelector('[data-crs-switch]', { state: 'visible' });
    ok(/Change the project to feet and use this system/.test(await page.textContent('[data-crs-offer]')), 'the mirror: a feet system in an empty meters project offers "Change the project to feet..."');
    await page.click('[data-crs-switch]');
    await page.waitForSelector('dialog[data-crs-dialog]', { state: 'detached' });
    ok(await E(page, () => window.civilcraft.project.state.units === 'ft' && window.civilcraft.project.state.crs?.code === 2277), 'the mirror works (feet, EPSG:2277)');

    console.log('\n== (b) FX.1212: Import the KML into an empty new project');
    await start(page, layout);
    let chooser;
    {
      let b = await page.$('[data-cmd="gis-import"]:visible');
      if (!b) { await page.getByRole('tab', { name: 'Geometry', exact: true }).first().click(); await wait(300); b = page.locator('button:visible', { hasText: /Import GIS/ }).first(); }   // PRO-cad1: Geometry tab, Exchange group
      const tip = await E(page, () => document.querySelector('[data-cmd="gis-import"]')?.getAttribute('title') || document.querySelector('[data-cmd="gis-import"]')?.getAttribute('data-bs-original-title') || '');
      if (layout === 'classic') ok(/KML/.test(tip) && /KMZ/.test(tip), 'the Import button\'s tooltip names KML and KMZ: ' + tip.slice(0, 80));
      [chooser] = await Promise.all([page.waitForEvent('filechooser'), b.click()]);
    }
    ok(/\.kml/.test(await E(page, () => document.querySelector('input[type=file][accept*=".geojson"]:not([data-file])')?.accept || '')) && /\.kmz/.test(await E(page, () => document.querySelector('input[type=file][accept*=".geojson"]:not([data-file])')?.accept || '')), 'the file picker accepts .kml and .kmz');
    await chooser.setFiles(path.join(FXD, 'osp-zone51n.kml'));
    await page.waitForSelector('dialog[open] [data-gisv-layers]');
    const crsText = await page.textContent('dialog[open] [data-gisv-crs]');
    ok(/WGS 84 \/ UTM zone 51N/.test(crsText) && /meters/.test(crsText) && /changes to meters/.test(crsText), 'the proposal names the zone and the unit: ' + crsText.replace(/\s+/g, ' ').trim().slice(0, 240));
    ok(await E(page, () => !!document.querySelector('dialog[open] [data-gisv-draw]:checked')), 'the "put the points and lines in the drawing" box is on for a KML');
    await shot(page, layout, '04-import-proposal');
    const steps1 = await E(page, () => window.civilcraft.project.undoStack.length);
    await page.click('dialog[open] [data-gisv-go]');
    await page.waitForFunction(() => window.civilcraft.project.state.gis.layers.length >= 4 && window.civilcraft.project.points.length === 3);
    ok(await E(page, () => window.civilcraft.project.state.units === 'm' && window.civilcraft.project.state.crs?.code === 32651), 'imported: meters and UTM zone 51N');
    ok(await E(page, (n) => window.civilcraft.project.undoStack.length === n + 1, steps1), 'the whole import is ONE undo step');
    const counts = await E(page, () => ({ pts: window.civilcraft.project.points.length, lines: window.civilcraft.project.state.features.length, layers: window.civilcraft.project.state.gis.layers.length }));
    ok(counts.pts === 3 && counts.lines === 7, `drawing points ${counts.pts}, drawn lines ${counts.lines}, GIS layers ${counts.layers}`);
    await wait(700);
    await shot(page, layout, '05-imported');

    console.log('\n== latitude and longitude: status bar and Properties');
    const A = await E(page, () => { const p = window.civilcraft.project; const q = [...p.points].find((x) => x.d === 'Cabinet A'); return { n: q.n, scr: window.civilcraft.toScreen(q.x, q.y) }; });
    await page.mouse.move(A.scr.x, A.scr.y);
    await wait(300);
    const sb = await E(page, () => document.querySelector('[data-latlon]')?.textContent || '');
    if (!/14°36′/.test(sb)) note('latlon element: ' + JSON.stringify(await E(page, () => { const o = document.querySelector('[data-latlon]'); return o ? { hidden: o.hidden, text: o.textContent, display: getComputedStyle(o).display, parent: o.parentElement?.className, rect: o.getBoundingClientRect().width, coords: document.querySelector('[data-coords]')?.textContent } : null; })));
    ok(/14°36′/.test(sb) && /121°00′/.test(sb), 'the status bar reads the pointer\'s latitude and longitude: ' + sb);
    await E(page, () => window.civilcraft.pick([[...window.civilcraft.project.points].find((x) => x.d === 'Cabinet A').n]));
    await wait(600);
    const props = await E(page, () => document.querySelector('[data-props]')?.innerText || '');
    const m = props.match(/Latitude\s*(-?\d+\.\d{7})[\s\S]*?Longitude\s*(-?\d+\.\d{7})/);   // two rows, so a narrow panel cuts neither value
    ok(!!m && Math.abs(+m[1] - 14.6) < 1e-6 && Math.abs(+m[2] - 121.0) < 1e-6, 'Properties of the selected point show Latitude and Longitude: ' + (m ? m[1] + ', ' + m[2] : props.replace(/\s+/g, ' ').slice(0, 120)));
    await shot(page, layout, '06-point-properties');

    console.log('\n== (c) Measure between two placemarks');
    const AB = await E(page, () => { const p = window.civilcraft.project; const a = [...p.points].find((x) => x.d === 'Cabinet A'), b = [...p.points].find((x) => x.d === 'Cabinet B'); return { a: window.civilcraft.toScreen(a.x, a.y), b: window.civilcraft.toScreen(b.x, b.y), gridDist: Math.hypot(b.x - a.x, b.y - a.y) }; });
    await E(page, () => window.civilcraft.pick([]));
    let mb = await page.$('[data-cmd="measure"]:visible');
    if (!mb) await page.getByRole('tab', { name: 'Home', exact: true }).first().click();
    if (!mb) mb = page.locator('button:visible', { hasText: /^\s*Measure\s*$/ }).first();
    if (await mb.count?.() === 0) await E(page, () => window.civilcraft.setTool('measure')); else await mb.click();
    await wait(200);
    await page.mouse.click(AB.a.x, AB.a.y); await wait(150);
    await page.mouse.move(AB.b.x, AB.b.y); await wait(150);
    await page.mouse.click(AB.b.x, AB.b.y); await wait(500);
    const mtext = await E(page, () => [document.querySelector('[data-status]')?.innerText, document.querySelector('[data-props]')?.innerText, document.querySelector('[data-toolhint]')?.innerText].join(' | '));
    const md = mtext.match(/(\d{3}(?:\.\d+)?)\s*m\b/g) || [];
    note('measure text: ' + mtext.replace(/\s+/g, ' ').slice(0, 220));
    const dist = md.map((x) => parseFloat(x)).find((v) => Math.abs(v - AB.gridDist) < 1) ?? null;
    ok(dist !== null && /\bm\b/.test(mtext) && !/ft\b/.test(mtext.match(/Distance[^|]*/)?.[0] || ''), `Measure reads ${dist} m between Cabinet A and B (grid distance ${AB.gridDist.toFixed(3)} m; geodesic 969.730 m)`);
    await shot(page, layout, '07-measure');
    await E(page, () => window.civilcraft.setTool('select'));

    console.log('\n== (d) export KML and compare with the original');
    let eb = await page.$('[data-cmd="gis-export"]:visible');
    if (!eb) { await page.getByRole('tab', { name: 'Geometry', exact: true }).first().click(); await wait(300); eb = page.locator('button:visible', { hasText: /Export GIS/ }).first(); }
    await eb.click();
    await page.waitForSelector('dialog[open] [data-gisv-kinds]');
    for (const k of ['points', 'drawing', 'drawing-closed']) { const bx = page.locator(`dialog[open] [data-gisv-kinds] input[value="${k}"]`); if (await bx.count()) await bx.check(); else ok(false, 'export kind ' + k + ' is offered'); }
    await page.check('dialog[open] [data-gisv-fmts] input[value="kml"]');
    await shot(page, layout, '08-export-dialog');
    const [dl2] = await Promise.all([page.waitForEvent('download'), page.click('dialog[open] [data-gisv-xgo]')]);
    const kmlOut = path.join(TMP, layout + '-out.kml'); await dl2.saveAs(kmlOut);
    const nums = (txt) => [...txt.matchAll(/<coordinates>([^<]*)<\/coordinates>/g)].flatMap((m2) => m2[1].trim().split(/\s+/).map((c) => c.split(',').slice(0, 2).map(Number)));
    const orig = nums(fs.readFileSync(path.join(FXD, 'osp-zone51n.kml'), 'utf8')), back = nums(fs.readFileSync(kmlOut, 'utf8'));
    let worst = 0, missing = 0;
    for (const a of orig) { let best = Infinity; for (const b of back) best = Math.min(best, Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]))); if (best > 1e-7) missing++; worst = Math.max(worst, best); }
    ok(missing === 0, `the exported KML holds every original coordinate: ${orig.length} positions, worst difference ${worst.toExponential(2)} degrees, ${missing} off by more than 1e-7`);
    await page.click('dialog[open] .cv-dlg-foot .btn-line');

    console.log('\n== a KMZ dropped on the drawing, a southern file, a file across two zones');
    for (const [file, want, say] of [['osp-zone51n.kmz', /UTM zone 51N/, 'KMZ'], ['south-zone56s.kml', /UTM zone 56S/, 'southern file'], ['spans-zones51-52.kml', /UTM zone 52N/, 'file across two zones']]) {
      await start(page, layout);
      if (file.endsWith('.kmz') || file.startsWith('south')) {
        // a real drop on the plan
        const buf = fs.readFileSync(path.join(FXD, file)).toString('base64');
        await E(page, async ([name, b64]) => {
          const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
          const dt = new DataTransfer(); dt.items.add(new File([bin], name));
          const target = document.querySelector('[data-plan], .cv-plan') || document.querySelector('canvas');
          target.dispatchEvent(new DragEvent('dragenter', { dataTransfer: dt, bubbles: true, cancelable: true }));
          target.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
        }, [file, buf]);
      } else {
        await page.setInputFiles('[data-file]', path.join(FXD, file));
      }
      await page.waitForSelector('dialog[open] [data-gisv-layers]');
      const ct = await page.textContent('dialog[open] [data-gisv-crs]');
      ok(want.test(ct), `${say}: the proposal is ${ct.replace(/\s+/g, ' ').trim().slice(0, 90)}`);
      if (/two zones/.test(say)) { ok(await E(page, () => !!document.querySelector('[data-gisv-spans]')), 'it says the file spans two zones: ' + ((await page.textContent('[data-gisv-spans]')) || '').slice(0, 130)); await shot(page, layout, '09-two-zones'); }
      if (/southern/.test(say)) await shot(page, layout, '10-south');
      await page.click('dialog[open] [data-gisv-go]');
      await page.waitForFunction(() => window.civilcraft.project.state.gis.layers.length > 0);
    }
    await ctx.close();
  }
} catch (e) {
  fail++; console.log('  FAIL exception: ' + e.stack);
}
ok(problems.length === 0, 'no console errors' + (problems.length ? ': ' + problems.slice(0, 3).join(' | ') : ''));
await browser.close();
try { execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'down', 'cv1213b']); } catch { /* */ }
console.log(`\n${pass} passed, ${fail} failed (wall clock ${Math.round((Date.now() - t0) / 1000)} s)`);
process.exit(fail ? 1 : 0);
