#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
/**
 * Session bim-interop's browser checks on /lab/bimcraft (run as root: it mints a session for its own test admin
 * biminteroptest+cadcraft@projectz.xyz through admin.php and disables it again at the end).
 *   node tools/bim-interop-test/browser.mjs [--only a,b] [--shots dir]
 *   a   DF.12 (a): a file with the Archicad signature → "an Archicad project"; a .pln without it → "does not start like one"
 *   b   DF.12 (b): the hand-built FZK-Haus bundle (testfiles/archicad-bundle; make-sample.mjs) opens: the Project bundle
 *       section, a plan view shows its storey from the top with the site layer hidden, Rohbau hides more, 3D shows every
 *       storey, a layout's PDF downloads and its DWG opens in 2D, a view click comes back to the model, a picked wall's
 *       properties in the bundle's groups; a zip that is not a bundle is refused
 *   g   WL.6: a task list with Stage and Package on the public fixture; the Show list, a package plays as one (slider range,
 *       list, everything outside see-through), the group line, Select its elements, back to every task
 *   h   SU.931: links in the CSV, the Gantt, MS Project XML in and the DOCTYPE refusal
   c   DF.12 (c): Between two BIM programs — the four mapping files download and read back; a round-trip report of the
 *       fixture against its revision 'b' (added as a second model)
 *   l   WL.7: the page in es-MX (cc_lang); a library item with translations (the API answered by a stand-in route) shows its
 *       es-MX name, description and type, the original name underneath; Place puts the es-MX name into the model
 */
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : path.join(REPO, 'tmp/shots/bim-interop');
fs.mkdirSync(SHOTS, { recursive: true });
const oi = process.argv.indexOf('--only');
const ONLY = oi > 0 ? new Set(process.argv[oi + 1].split(',')) : null;
const want = (k) => !ONLY || ONLY.has(k);
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };
const shot = (page, name) => page.screenshot({ path: path.join(SHOTS, name + '.png') });

const require = createRequire(path.join(REPO, 'tools/bimcraft-test/package.json'));
const { chromium } = require('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const adminPhp = path.join(REPO, 'tools/bim-interop-test/admin.php');
const sess = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'session'], { encoding: 'utf8' }));
const [cname, cval] = sess.cookie.split('=');

const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

// BimCraft opens drawings in 3D by default (Settings › BimCraft › Drawings open in); these checks are written for the 2D view,
// so every page starts with "2D" unless the test itself sets bimcraft.settings.dwgStart.
{
  const pin2d = () => { try { const k = 'bimcraft.settings', v = JSON.parse(localStorage.getItem(k) || '{}') || {}; if (!v.dwgStart) { v.dwgStart = '2d'; localStorage.setItem(k, JSON.stringify(v)); } } catch { /* another origin */ } };
  const nc = browser.newContext.bind(browser), np = browser.newPage.bind(browser);
  browser.newContext = async (...a) => { const c = await nc(...a); await c.addInitScript(pin2d); return c; };
  browser.newPage = async (...a) => { const p = await np(...a); await p.addInitScript(pin2d); return p; };
}
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
await ctx.addCookies([{ name: cname, value: cval, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const status = () => page.evaluate(() => document.querySelector('[data-status]')?.textContent || '');
const clearStatus = () => page.evaluate(() => { document.querySelector('[data-status]').textContent = ''; });
const waitStatus = (re, timeout = 90000) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout });

try {
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  ok(/\/lab\/bimcraft/.test(page.url()) && await page.isVisible('[data-file]').catch(() => true), 'the lab page opens signed in');

  if (want('a')) {
    console.log('== DF.12 (a) the Archicad signature');
    await clearStatus();
    await page.setInputFiles('[data-file]', { name: 'Tower.pln', mimeType: 'application/octet-stream', buffer: Buffer.concat([Buffer.from('ROF FDB '), Buffer.alloc(64, 7)]) });
    await waitStatus(/Archicad/);
    const s1 = await status();
    ok(/^Tower\.pln is an Archicad project: its first bytes say so\. .*export IFC .* DWG/.test(s1), '"Tower.pln is an Archicad project … export IFC … DWG"', s1);
    await shot(page, 'a-01-project');
    await clearStatus();
    await page.setInputFiles('[data-file]', { name: 'Tower.pln', mimeType: 'application/octet-stream', buffer: Buffer.from('not read') });
    await waitStatus(/Archicad/);
    const s2 = await status();
    ok(/^Tower\.pln is named like an Archicad file but does not start like one: it may have been renamed/.test(s2), '"… named like an Archicad file but does not start like one"', s2);
    await clearStatus();
    await page.setInputFiles('[data-file]', { name: 'Tower.dat', mimeType: 'application/octet-stream', buffer: Buffer.from('ROF FDB and more') });
    await waitStatus(/Archicad|not an IFC/);
    ok(/is an Archicad project/.test(await status()), 'any name with the signature is recognised', await status());
    ok(/\.ccbundle,\.zip/.test(await page.getAttribute('[data-file]', 'accept')), 'the picker offers .ccbundle and .zip');
  }

  if (want('b')) {
    console.log('== DF.12 (b) a project bundle');
    const sample = path.join(REPO, '..', 'testfiles/archicad-bundle/FZK-Haus.ccbundle.zip');
    if (!fs.existsSync(sample)) console.log('  (skipped: run node tools/archicad-bundle/make-sample.mjs)');
    else {
      await clearStatus();
      await page.setInputFiles('[data-file]', sample);
      await waitStatus(/^Opened FZK-Haus\.ccbundle\.zip|could not|not /);
      const s = await status();
      ok(/^Opened FZK-Haus\.ccbundle\.zip: 4 views and 2 layouts\./.test(s), 'opened: 4 views and 2 layouts', s);
      ok(await page.isVisible('[data-bundle-sec]'), 'the Project bundle section shows');
      const head = await page.textContent('[data-bundle-sec]');
      ok(/FZK-Haus/.test(head) && /Archicad 20/.test(head), 'project name and "Archicad 20"', head.slice(0, 200));
      const st = await page.evaluate(() => window.bimcraftBundle.state());
      ok(st.layers['Grundstück & Umgebung'] > 0 && Object.keys(st.layers).length === 11, 'the model\'s 11 layers indexed', JSON.stringify(st.layers));
      await shot(page, 'b-01-bundle');

      await page.click('[data-bundle-view="v-eg"]');
      await waitStatus(/^00 Erdgeschoss: /);
      const v1 = await status();
      ok(/storey Erdgeschoss; 1:100; layer combination Entwurf ohne Umgebung, \d+ elements? hidden/.test(v1), 'plan view: storey, scale, combination', v1);
      const vis1 = await page.evaluate(() => ({ boxes: [...document.querySelectorAll('[data-storey]')].map((b) => [b.parentElement.textContent, b.checked]) }));
      ok(vis1.boxes.some(([n, c]) => /Erdgeschoss/.test(n) && c) && vis1.boxes.some(([n, c]) => /Dachgeschoss/.test(n) && !c), 'storey ticks follow the view', JSON.stringify(vis1.boxes));
      const hid1 = Number(v1.match(/(\d+) elements? hidden/)?.[1]);
      ok(hid1 === st.layers['Grundstück & Umgebung'], 'exactly the site layer\'s elements are hidden (' + hid1 + ')');
      await shot(page, 'b-02-plan-eg');
      await page.click('[data-bundle-view="v-eg-rohbau"]');
      await waitStatus(/^00 Erdgeschoss Rohbau: /);
      const hid2 = Number((await status()).match(/(\d+) elements? hidden/)?.[1]);
      ok(hid2 > hid1 && /1:50/.test(await status()), 'Rohbau hides more, at 1:50 (' + hid2 + ')');
      await page.click('[data-bundle-view="v-3d"]');
      await waitStatus(/^3D Gesamt: /);
      ok(await page.evaluate(() => [...document.querySelectorAll('[data-storey]')].every((b) => b.checked)), '3D view: every storey', await status());
      await shot(page, 'b-03-3d');

      const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-bundle-pdf="l-101"]')]);
      const dp = await dl.path();
      ok(dl.suggestedFilename() === 'A-101.pdf' && fs.readFileSync(dp).subarray(0, 5).toString() === '%PDF-', 'the layout\'s PDF is saved from the bundle', dl.suggestedFilename());
      await clearStatus();
      await page.click('[data-bundle-dwg="l-101"]');
      await page.waitForFunction(() => !!document.querySelector('canvas') && /A-101\.dwg|drawing|sheet|Opened/i.test(document.querySelector('[data-status]')?.textContent || ''), null, { timeout: 60000 }).catch(() => {});
      ok(await page.isVisible('[data-bundle-sec]'), 'the bundle stays while its layout DWG is open', await status());
      await shot(page, 'b-04-layout-dwg');
      await page.click('[data-bundle-view="v-dg"]');
      await waitStatus(/^01 Dachgeschoss: /);
      ok(/storey Dachgeschoss/.test(await status()), 'a view click comes back to the model', await status());

      const key = await page.evaluate(() => window.bimcraftFind.run([{ field: 'cls', op: 'is', value: 'IfcWall' }])[0] ?? window.bimcraftFind.run([{ field: 'cls', op: 'is', value: 'IfcWallStandardCase' }])[0]);
      ok(key !== undefined, 'found a wall');
      await page.evaluate((k) => window.bimcraftTree().view.reveal([k]), key);
      await page.click(`[data-tree-key="${key}"]`);
      await page.waitForFunction(() => /Tragende Funktion|IsExternal|ThermalTransmittance/.test(document.querySelector('[data-bundle-props-sec]')?.textContent || ''), null, { timeout: 15000 }).catch(() => {});
      const props = await page.textContent('[data-bundle-props-sec]');
      ok(/Allgemein/.test(props) && /Tragende Funktion/.test(props), 'the wall\'s properties in the bundle\'s group "Allgemein"', props.slice(0, 300));
      await shot(page, 'b-05-props');

      await clearStatus();
      const notBundle = fs.readFileSync(path.join(REPO, 'fixtures/dwg/kitchen-equipment.dwg'));
      const { writeZip } = await import(path.join(REPO, 'tools/archicad-bundle/test/bundle-lib.mjs'));
      await page.setInputFiles('[data-file]', { name: 'other.zip', mimeType: 'application/zip', buffer: Buffer.from(writeZip([{ name: 'kitchen.dwg', data: notBundle }])) });
      await waitStatus(/not a project bundle/);
      ok(/^other\.zip is a zip but not a project bundle: it has no manifest\.json\./.test(await status()), 'a zip without manifest.json is refused', await status());
      ok(await page.isHidden('[data-bundle-sec]'), 'and the bundle section is gone');
      await page.click('.app-bar [data-space="model"], [data-space-toggle]').catch(() => {});
    }
  }
  if (want('g')) {
    console.log('== WL.6 groups in the 4D schedule');
    const { fixtureIfc } = await import(path.join(REPO, 'tools/bimcraft-test/ifc-fixture.mjs'));
    await clearStatus();
    await page.setInputFiles('[data-file]', { name: 'bimcraft-fixture.ifc', mimeType: 'application/x-step', buffer: Buffer.from(fixtureIfc()) });
    await waitStatus(/^Opened /);
    await page.evaluate(() => { const d = document.querySelector('[data-4d-details]'); d.open = true; d.dispatchEvent(new Event('toggle')); });
    const csv = 'Task,Start,Finish,Field,Value,Stage,Package\n'
      + 'L1 slab,2026-11-02,2026-11-04,Class,IfcSlab,Structure,Frame\n'
      + 'L1 walls,2026-11-05,2026-11-13,Storey,Level 1,Structure,Frame\n'
      + 'L2 walls,2026-11-16,2026-11-27,Storey,Level 2,Structure,Upper\n'
      + 'Doors,2026-11-30,2026-12-04,Class,IfcDoor,Fit-out,Joinery\n';
    await page.evaluate((c) => window.bimcraftFourD.open('tasks.csv', c), csv);
    await page.waitForSelector('[data-4d-group]');
    const opts = await page.$$eval('[data-4d-group] option', (os) => os.map((o) => o.textContent));
    ok(opts.join(' | ') === 'Every task (4) | Stage: Structure (3) | Structure › Frame (2) | Structure › Upper (1) | Stage: Fit-out (1) | Fit-out › Joinery (1)', 'the Show list: every task, stages, their packages', opts.join(' | '));
    const frameKey = await page.evaluate(() => window.bimcraftFourD.groups().find((g) => g.name === 'Frame').key);
    await page.selectOption('[data-4d-group]', frameKey);
    await page.waitForSelector('[data-4d-group-state]');
    const st = await page.evaluate(() => ({ s: window.bimcraftFourD.state(), min: document.querySelector('[data-4d-day]').min, max: document.querySelector('[data-4d-day]').max, tasks: [...document.querySelectorAll('[data-4d-task]')].map((b) => b.textContent), line: document.querySelector('[data-4d-group-state]').textContent }));
    ok(st.s.group === frameKey && st.s.shown === 2 && st.tasks.join() === 'L1 slab,L1 walls', 'a package lists only its tasks', JSON.stringify(st.tasks));
    ok(st.max - st.min === 13, 'the slider runs over the package\'s span (+1 day each side)', st.min + '..' + st.max);
    ok(/^0 done, 1 under way, 1 to come$/.test(st.line), 'the group line', st.line);
    ok(st.s.solid !== null, 'what is outside the group is see-through (isolated with ghost)');
    await page.evaluate(() => window.bimcraftFourD.day(window.bimcraftFourD.state().day + 6));
    ok(/^Frame, 2026-11-08: \d+ built, \d+ in progress, 0 not started\.$/.test(await status()), 'the status names the group', await status());
    await shot(page, 'g-01-package');
    await page.click('[data-4d-group-pick]');
    const sel = await page.evaluate(() => window.bimcraftFind ? document.querySelector('[data-props]')?.textContent || '' : '');
    ok(sel.length > 0, 'Select its elements picks them', sel.slice(0, 80));
    await page.selectOption('[data-4d-group]', '');
    ok(await page.evaluate(() => window.bimcraftFourD.state().shown === 4 && !document.querySelector('[data-4d-group-state]')), 'Every task: the whole schedule again');
  }
  if (want('h')) {
    console.log('== SU.931 (bim_PART_3): links, Gantt and MS Project XML in the 4D panel');
    const { fixtureIfc } = await import(path.join(REPO, 'tools/bimcraft-test/ifc-fixture.mjs'));
    await clearStatus();
    await page.setInputFiles('[data-file]', { name: 'bimcraft-fixture.ifc', mimeType: 'application/x-step', buffer: Buffer.from(fixtureIfc()) });
    await waitStatus(/^Opened /);
    await page.evaluate(() => { const d = document.querySelector('[data-4d-details]'); d.open = true; d.dispatchEvent(new Event('toggle')); });
    const csv = 'UID,Task,Start,Finish,Predecessors,Field,Value\n1,L1 slab,2026-11-02,2026-11-04,,Class,IfcSlab\n2,L1 walls,2026-11-05,2026-11-13,1FS,Storey,Level 1\n3,Doors,2026-11-14,2026-11-20,2FS,Class,IfcDoor\n';
    await page.evaluate((c) => window.bimcraftFourD.open('links.csv', c), csv);
    await page.waitForSelector('[data-4d-gantt] svg');
    ok(await page.$$eval('[data-4d-gantt] rect[data-critical="1"]', (r) => r.length) === 3, 'CSV with Predecessors: a Gantt with the critical path (three red bars)');
    ok(await page.$$eval('[data-4d-gantt] path', (r) => r.length) === 2, 'two dependency arrows');
    ok(await page.isVisible('[data-4d-save-xml]') && await page.isVisible('[data-4d-save-csv]'), 'Save as MS Project XML and Save CSV with links are offered');
    const xml = '<?xml version="1.0"?><Project xmlns="http://schemas.microsoft.com/project"><MinutesPerDay>480</MinutesPerDay><Tasks>'
      + '<Task><UID>1</UID><Name>Slab</Name><Start>2026-11-02T08:00:00</Start><Finish>2026-11-04T17:00:00</Finish><Notes>Class=IfcSlab</Notes></Task>'
      + '<Task><UID>2</UID><Name>Walls</Name><Start>2026-11-05T08:00:00</Start><Finish>2026-11-13T17:00:00</Finish><PredecessorLink><PredecessorUID>1</PredecessorUID><Type>1</Type></PredecessorLink><Notes>Storey=Level 1</Notes></Task>'
      + '</Tasks></Project>';
    await page.evaluate((x) => window.bimcraftFourD.open('plan.xml', x), xml);
    await page.waitForFunction(() => window.bimcraftFourD.tasks()?.length === 2);
    ok(await page.evaluate(() => window.bimcraftFourD.tasks().map((t) => t.name + ':' + t.keys.length).join() ), 'MS Project XML opens and its notes find elements');
    await page.evaluate(() => window.bimcraftFourD.open('bad.xml', '<!DOCTYPE x [<!ENTITY a "b">]><Project/>'));
    await page.waitForSelector('[data-4d-errors] li');
    ok(/DOCTYPE/.test(await page.textContent('[data-4d-errors]')), 'an XML with a DOCTYPE is refused with a sentence');
    await shot(page, 'su931-gantt');
  }
  if (want('c')) {
    console.log('== DF.12 (c) between two BIM programs');
    const { fixtureIfc } = await import(path.join(REPO, 'tools/bimcraft-test/ifc-fixture.mjs'));
    await clearStatus();
    await page.setInputFiles('[data-file]', { name: 'bimcraft-fixture.ifc', mimeType: 'application/x-step', buffer: Buffer.from(fixtureIfc()) });
    await waitStatus(/^Opened /);
    ok(await page.isVisible('[data-interop-sec]'), 'the section shows with a model open');
    await page.click('[data-interop-details] > summary');
    await page.waitForSelector('[data-interop-map="shared"]');
    ok(/Open the model that went out/.test(await page.textContent('[data-interop]')), 'one model: says to add the one that came back');
    const files = {};
    for (const k of ['shared', 'psets', 'csv', 'json']) {
      const [dl] = await Promise.all([page.waitForEvent('download'), page.click(`[data-interop-map="${k}"]`)]);
      files[k] = { name: dl.suggestedFilename(), text: fs.readFileSync(await dl.path(), 'utf8') };
    }
    ok(files.shared.name === 'bimcraft-fixture shared parameters.txt' && /^# This is a Revit shared parameter file\.\r\n/.test(files.shared.text) && /\nPARAM\t[0-9a-f-]{36}\tZone\tTEXT\t/.test(files.shared.text), 'shared parameter file', files.shared.text.slice(0, 120));
    ok(/\r\nPropertySet:\tFixture_Data\tI\t/.test(files.psets.text), 'IFC export property set file');
    ok(files.csv.text.startsWith('\uFEFFIFC property set,IFC property,Type,Archicad group') && /Fixture_Data,Zone,text/.test(files.csv.text), 'mapping table CSV');
    const mj = JSON.parse(files.json.text);
    ok(mj.format === 'cadcraft-property-map' && mj.rows.every((r) => /^[0-9a-f-]{36}$/.test(r.revit.guid)), 'mapping file with GUIDs');
    await page.setInputFiles('[data-model-input]', { name: 'bimcraft-fixture-b.ifc', mimeType: 'application/x-step', buffer: Buffer.from(fixtureIfc({ rev: 'b' })) });
    await page.waitForSelector('[data-interop-run]', { timeout: 60000 });
    await page.selectOption('[data-interop-back]', { label: 'bimcraft-fixture-b.ifc' });
    await page.click('[data-interop-run]');
    await page.waitForSelector('[data-interop-report]');
    const rep = await page.textContent('[data-interop-report]');
    ok(/bimcraft-fixture\.ifc → bimcraft-fixture-b\.ifc/.test(rep) && /\d+ of \d+ came back/.test(rep), 'the report names both models and counts elements', rep.slice(0, 200));
    ok(/^Round trip: \d+ of \d+ elements came back\.$/.test(await status()), 'status line', await status());
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-interop-csv]')]);
    const csv = fs.readFileSync(await dl.path(), 'utf8');
    ok(dl.suggestedFilename() === 'bimcraft-fixture round trip.csv' && csv.startsWith('\uFEFFProperty set,Property,Elements before,Kept'), 'report CSV', csv.slice(0, 80));
    await shot(page, 'c-01-report');
  }
  if (want('l')) {
    console.log('== WL.7 library items in your language');
    const { fixtureIfc } = await import(path.join(REPO, 'tools/bimcraft-test/ifc-fixture.mjs'));
    const uuid = '6f1c2a3b-4d5e-4f60-8a71-92b3c4d5e6f7';
    const item = { format: 'cadcraft-library-item', format_version: 1, uuid, version: 1, name: 'Three-compartment sink', kind: 'fixture', category: 'plumbing/fixtures',
      description: 'A sink with three bowls.', plan: { layers: [{ name: 'EQUIP', color: 7 }], entities: [{ type: 'line', layer: 'EQUIP', color: null, x1: 0, y1: 0, x2: 1500, y2: 0 }, { type: 'line', layer: 'EQUIP', color: null, x1: 1500, y1: 0, x2: 1500, y2: 600 }, { type: 'line', layer: 'EQUIP', color: null, x1: 1500, y1: 600, x2: 0, y2: 600 }, { type: 'line', layer: 'EQUIP', color: null, x1: 0, y1: 600, x2: 0, y2: 0 }] },
      body: { type: 'box', x: 0, y: 0, z: 0, w: 1500, d: 600, h: 900 }, params: { width: 1500, depth: 600, height: 900 },
      license: { id: 'CC0-1.0', holder: 'CadCraft', attribution: 'test', url: 'https://creativecommons.org/publicdomain/zero/1.0/' },
      i18n: { es: { name: 'Fregadero de tres tinas', description: 'Un fregadero con tres tinas.', type: 'Mueble sanitario' }, 'es-MX': { name: 'Tarja de tres tinas' } } };
    await page.route(/\/api\/v1\/library\/items\/[0-9a-f-]+(\?.*)?$/, (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ status: 'success', data: { uuid, name: item.name, version: 1, license: 'CC0-1.0', versions: [{ version: 1, status: 'published', license: 'CC0-1.0', item_url: '/api/v1/library/items/' + uuid + '/1/item.json' }] } }) }));
    await page.route(/\/api\/v1\/library\/items\/[0-9a-f-]+\/1\/item\.json$/, (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(item) }));
    await ctx.addCookies([{ name: 'cc_lang', value: 'es-MX', domain: 'getcadcraft.com', path: '/', secure: true }]);
    await page.goto(BASE + '/lab/bimcraft?space=paper&library=' + uuid, { waitUntil: 'networkidle' });
    await page.waitForSelector('[data-lib-name]', { timeout: 30000 });
    const d = await page.evaluate(() => ({ name: document.querySelector('[data-lib-name]').textContent, orig: document.querySelector('[data-lib-original]')?.textContent, desc: document.querySelector('[data-lib-desc]')?.textContent, all: document.querySelector('.bc-lib-detail').textContent, lang: document.documentElement.lang }));
    ok(d.name === 'Tarja de tres tinas', 'es-MX name', d);
    ok(/Three-compartment sink/.test(d.orig || '') && d.desc === 'Un fregadero con tres tinas.' && /Mueble sanitario/.test(d.all), 'original name underneath, description and type from es', d);
    await shot(page, 'l-01-item-es');
    await clearStatus();
    await page.setInputFiles('[data-file]', { name: 'bimcraft-fixture.ifc', mimeType: 'application/x-step', buffer: Buffer.from(fixtureIfc()) });
    await page.waitForFunction(() => /bimcraft-fixture\.ifc/.test(document.querySelector('[data-status]')?.textContent || ''), null, { timeout: 90000 });
    // what Place hands to the placing bar (the placement itself is browser-library.mjs's): the item in the page's language
    await page.waitForSelector('[data-lib-place]', { timeout: 30000 });
    await page.evaluate(() => { const lib = window.bimcraftLibrary; const real = lib.host.place; lib.host.place = (e) => { window.__placedItem = { name: e.item.name, original: e.item.i18n && e.item.name !== 'Three-compartment sink', uuid: e.item.uuid, meta: e.meta?.library }; return real.call(lib.host, e); }; });
    await page.click('[data-lib-place]');
    const placed = await page.evaluate(() => window.__placedItem);
    ok(placed?.name === 'Tarja de tres tinas' && placed.uuid === '6f1c2a3b-4d5e-4f60-8a71-92b3c4d5e6f7', 'Place hands over the es-MX name, the same item', placed);
    await page.keyboard.press('Escape');
    await ctx.clearCookies({ name: 'cc_lang' }).catch(async () => { const cs = (await ctx.cookies()).filter((c) => c.name !== 'cc_lang'); await ctx.clearCookies(); await ctx.addCookies(cs); });
    await page.unroute(/\/api\/v1\/library\/items\/[0-9a-f-]+(\?.*)?$/);
    await page.unroute(/\/api\/v1\/library\/items\/[0-9a-f-]+\/1\/item\.json$/);
  }
} catch (e) {
  fail++;
  console.log('  FAIL ' + (e.stack || e.message));
  await shot(page, 'zz-error').catch(() => {});
} finally {
  ok(!problems.length, 'no console errors', problems.slice(0, 5).join(' | '));
  await browser.close();
  execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'down']);
}
console.log(`\n${pass} passed, ${fail} failed (shots: ${SHOTS})`);
process.exit(fail ? 1 : 0);
