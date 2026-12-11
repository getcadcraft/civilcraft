#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-fx852.mjs — FX.852 in the real /lab/detailcraft page: a plate drawn by clicking and by typing, its points edited,
 * undo, save and reopen, the tapered welded beam and its sizes, copy of the assembly, cut list, shop drawing, NC, DXF and IFC
 * downloads, the customer-style IFC imports through the Import button, the steel-files add-on keeping an NC1 contour, help,
 * and the commands in the PRO-cad1 ribbon a person sees. Run as root, under the shared browser lock:
 *   flock /var/lock/cmp-browser.lock node tools/detailcraft-test/browser-fx852.mjs [--out <shots>]
 * Signs in once (test admin of admin.php, disabled again at the end). Fails on any console error.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = arg('--out', path.join(REPO, 'tmp/shots/detailcraft-fx852'));
fs.mkdirSync(OUT, { recursive: true });
const DL = fs.mkdtempSync(path.join(os.tmpdir(), 'dc-fx852-'));
const FX = path.join(REPO, 'testfiles/detailcraft/fx852');

let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const adminPhp = path.join(REPO, 'tools/detailcraft-test/admin.php');
const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'up'], { encoding: 'utf8' }));

const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
await ctx.addInitScript(() => { window.showOpenFilePicker = undefined; try { if (!localStorage.getItem('cc-newhere')) localStorage.setItem('cc-newhere', 'skipped'); } catch (e) { /* none */ } });
const page = await ctx.newPage();
const problems = [];
// the shared network throttles of the site's telemetry endpoints can answer 429 on a busy test day: named, not counted as an app fault
const throttled = new Set();
const watch = (p) => { p.on('response', (r) => { if (r.status() === 429) throttled.add(r.url()); else if (r.status() >= 400) problems.push(r.status() + ' ' + r.url()); }); p.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); }); p.on('pageerror', (e) => problems.push('pageerror: ' + e.message)); p.on('dialog', (d) => { problems.push('native dialog: ' + d.message()); d.dismiss(); }); };
watch(page);
const dc = (fn, a) => page.evaluate(fn, a);
const settle = () => page.waitForTimeout(200);
const status = () => page.textContent('[data-status]');
const shot = (n) => page.screenshot({ path: path.join(OUT, n + '.png') });
async function act(a) {
  const b = page.locator('.dc-tools [data-act="' + a + '"]').first();
  if (!(await b.isVisible())) await page.locator('.dc-tools details:has([data-act="' + a + '"]) > summary').click();
  await b.click();
}
async function download(action) {
  const [d] = await Promise.all([page.waitForEvent('download'), action()]);
  const f = path.join(DL, d.suggestedFilename());
  await d.saveAs(f);
  return f;
}
async function clickModel(p) {
  const s = await dc((pt) => window.detailcraft.nodeScreen(pt), p);
  const box = await page.locator('[data-canvas]').boundingBox();
  await page.mouse.move(box.x + s.x, box.y + s.y);
  await settle();
  await page.mouse.click(box.x + s.x, box.y + s.y);
  await settle();
}
const parts = () => dc(() => window.detailcraft.built.parts.map((p) => ({ id: p.id, mark: window.detailcraft.marks.partMark.get(p.id), asm: window.detailcraft.marks.asmMark.get(window.detailcraft.marks.asmOf.get(p.id)), profile: p.profileName, kg: p.weight, shaped: !!p.outline, material: p.material })));
/** Answer the "unsaved changes" question when it is asked (after New, and after a file is chosen). */
async function discard(wait = 300) {
  const b = page.locator('dialog[open] button[data-key="discard"]');
  await b.waitFor({ timeout: wait }).catch(() => {});
  if (await b.count()) await b.click();
}
async function importFile(file) {
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), act('import')]);
  await chooser.setFiles(file);
  await discard(8000);
}

try {
  await page.goto(BASE + '/lab/detailcraft?space=paper', { waitUntil: 'domcontentloaded' });
  if (/\/(admin\/)?login\b/.test(page.url())) {
    await page.goto(BASE + '/admin/login', { waitUntil: 'domcontentloaded' });
    await page.fill('input[name="email"]', admin.email);
    await page.fill('input[name="password"]', admin.password);
    await Promise.all([page.waitForNavigation(), page.click('form button[type="submit"]')]);
    await page.goto(BASE + '/lab/detailcraft?space=paper', { waitUntil: 'domcontentloaded' });
  }
  await page.waitForFunction(() => window.detailcraft && window.detailcraft.view, null, { timeout: 45000 });
  ok(page.url().includes('/lab/detailcraft'), 'lab page opens with the 3D view');
  const rows = await dc(() => new Set([...document.querySelectorAll('.dc-tools .dc-tool-group')].map((g) => Math.round(g.getBoundingClientRect().top))).size);
  console.log('  (toolbar rows at 1440 px: ' + rows + ')');

  // ---- a plate by typed points ----
  await act('tool:shape');
  ok((await page.textContent('[data-props-h]')) === 'Draw a plate', 'Place > More > Plate by outline opens its panel');
  await page.fill('#dc-shape-type', '0, 0; @1000, 0; @0, 200; @-1000, -100');
  await page.click('[data-shape-type] button[type="submit"]');
  ok((await page.locator('[data-shape-points] li').count()) === 4, 'four points listed');
  await page.click('[data-shape-finish]');
  let p = await parts();
  ok(p.length === 1 && p[0].shaped && p[0].kg.toFixed(2) === '14.13' && p[0].profile === 'PL12x200' && p[0].mark === 'p1', 'typed points make the trapezoid: PL12x200, 14.13 kg, p1', JSON.stringify(p));
  ok((await status()).includes('14.13 kg'), 'the status line says so');

  // ---- a plate by clicking in the plan view ----
  ok(await dc(() => window.detailcraft.tool === 'shape'), 'the tool stays for the next plate');
  await settle();
  for (const q of [[6000, 2000, 0], [9000, 2000, 0], [9000, 3000, 0], [7500, 4500, 0], [6000, 3000, 0]]) await clickModel(q);
  const picked = await page.locator('[data-shape-points] li').allTextContents();
  ok(picked.length === 5, 'five clicks, five points', picked.join(' | '));
  await shot('01-drawing-a-plate');
  await page.keyboard.press('Backspace');
  await settle();
  ok((await page.locator('[data-shape-points] li').count()) === 4, 'Backspace takes the last point off');
  await clickModel([6000, 3000, 0]);
  await clickModel([6000, 2000, 0]);   // the first point again closes it
  p = await parts();
  ok(p.length === 2 && p[1].shaped, 'clicking the first point again makes the plate', JSON.stringify(p));
  const pent = await dc(() => window.detailcraft.model.state.members[1]);
  ok(pent.profile === 'PL12x2500' || pent.profile === 'PL12x3000', 'the picked pentagon is 3000 x 2500', pent.profile);
  await page.keyboard.press('Escape');
  await dc(() => window.detailcraft.setTool('select'));

  // ---- select and edit its points ----
  await page.click('.dc-viewbar [data-view="3d"]').catch(() => {});
  const first = p[0].id;
  await dc((id) => window.detailcraft.setSelection([{ kind: 'member', id }]), first);
  await settle();
  ok((await page.locator('[data-outline] tbody tr').count()) === 4, 'the outline table lists four corners');
  const kg0 = (await parts())[0].kg;
  await page.fill('#dc-pt-4y', '150');
  await page.press('#dc-pt-4y', 'Tab');
  await settle();
  let now = (await parts())[0];
  ok(Math.abs(now.kg - (175000 * 12 * 7850) / 1e9) < 0.001, 'moving corner 4 up to 150 changes the weight to 16.49 kg', String(now.kg));
  await act('undo');
  ok(Math.abs((await parts())[0].kg - kg0) < 1e-9, 'undo puts it back');
  await act('redo'); await act('undo');
  await page.click('[data-add-point="3"]');
  await settle();
  ok((await page.locator('[data-outline] tbody tr').count()) === 5, 'a point added after corner 3 stays in the list');
  await page.click('[data-remove-point="4"]');
  await settle();
  ok((await page.locator('[data-outline] tbody tr').count()) === 4, 'and can be removed');
  await shot('02-edit-points');

  // ---- holes, move, save and reopen ----
  const form = page.locator('[data-props] form', { has: page.locator('button', { hasText: 'Add' }) }).filter({ hasText: 'Diameter' });
  if (await form.count()) { await form.locator('input').nth(0).fill('500'); await form.locator('input').nth(1).fill('-20'); await form.locator('button[type="submit"]').click(); await settle(); }
  ok(await dc((id) => window.detailcraft.built.byId.get(id).holes.length === 1, first), 'a round hole added through the Holes form');
  const saved = await download(() => act('save'));
  const text = fs.readFileSync(saved, 'utf8');
  ok(JSON.parse(text).version === 3 && JSON.parse(text).members.filter((m) => m.outline).length === 2, 'Save writes version 3 with both outlines');
  await act('new'); await discard(); await settle();
  ok((await parts()).length === 0, 'New: empty');
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), act('open')]);
  await chooser.setFiles(saved);
  await discard(8000);
  await page.waitForFunction(() => window.detailcraft.built.parts.length === 2);
  ok((await parts()).every((q) => q.shaped), 'Open brings both shaped plates back');

  // ---- the tapered beam ----
  await act('new'); await discard(); await settle();
  await act('tool:taper');
  ok((await page.inputValue('#dc-tp-d0')) === '100' && (await page.inputValue('#dc-tp-d1')) === '200' && (await page.inputValue('#dc-tp-L')) === '1000', 'Tapered beam starts at 100 to 200 over 1000');
  await page.click('[data-by-grid] button[type="submit"]');
  await settle();
  p = await parts();
  ok(p.length === 3 && p.every((q) => q.asm === 'B1') && p.map((q) => q.kg.toFixed(2)).sort().join() === '11.30,11.36,14.13', 'Add by grid places web and flanges as B1', JSON.stringify(p));
  await dc(() => window.detailcraft.setTool('select'));
  const web = p.find((q) => q.shaped).id;
  await dc((id) => window.detailcraft.setSelection([{ kind: 'member', id }]), web);
  await dc(() => window.detailcraft.view.fit());
  await settle();
  ok((await page.locator('[data-builtup]').count()) === 1 && (await page.locator('[data-assembly]').count()) === 1, 'the web shows the beam sizes and its assembly');
  await page.fill('#dc-bu-d1', '250');
  await page.click('[data-builtup-apply]');
  await settle();
  ok(await dc((id) => window.detailcraft.built.byId.get(id).profileName === 'PL12x250', web), 'Apply sizes: the web now ends 250 deep');
  await act('undo');
  await dc((id) => window.detailcraft.setSelection([{ kind: 'member', id }]), web);
  await page.click('[data-asm-select]');
  await settle();
  ok((await dc(() => window.detailcraft.selected.length)) === 3, 'Select the whole assembly: three parts');
  await page.keyboard.press('Control+d');
  await settle();
  const asm = await dc(() => window.detailcraft.marks.assemblies.map((a) => a.mark + ' x' + a.count));
  ok(asm.join() === 'B1 x2', 'Duplicate makes a second B1', asm.join());
  await act('undo');
  await dc(() => window.detailcraft.view.fit());
  // click the web in 3D, as a person would
  await dc(() => window.detailcraft.setSelection([]));
  await clickModel([500, 0, 60]);
  ok(await dc(() => window.detailcraft.selected.length === 1), 'a click in the 3D view picks a plate of the beam');
  await page.waitForTimeout(400);
  await dc(() => window.detailcraft.view.focusPoint([500, 0, 120], 1400));   // close up: a 1 m beam is small on 12 m grids
  await dc((id) => window.detailcraft.setSelection([{ kind: 'member', id }]), web);
  await page.waitForTimeout(600);
  await shot('03-tapered-beam');

  // ---- cut list, drawings, files ----
  await page.click('[data-tab="nest"], [data-tab="cut"]').catch(async () => { await page.locator('.dc-tabs [data-tab]', { hasText: 'Cut list' }).click(); });
  await settle();
  ok((await page.locator('[data-report]').textContent()).includes('Plates to cut') && (await page.locator('[data-report]').textContent()).includes('Shaped'), 'Cut list tab lists the plates, the web as Shaped');
  await dc((id) => window.detailcraft.setSelection([{ kind: 'member', id }]), web);
  await act('shop');
  await page.waitForSelector('[data-shop][open]');
  await page.waitForTimeout(500);
  await shot('04-shop-drawing-web');
  const pdf = await download(() => page.click('[data-shop-pdf]'));
  const pt = execFileSync('/usr/bin/pdftotext', ['-layout', pdf, '-'], { encoding: 'utf8' });
  ok(pt.includes('Outline points') && pt.includes('14.1 kg') && pt.includes('B1'), 'shop drawing PDF of the web: point table, 14.1 kg, B1');
  await page.keyboard.press('Escape');
  await act('drawings');
  await page.waitForSelector('[data-dwg][open]');
  const names = await page.$$eval('[data-dwg-sheet] option', (o) => o.map((x) => x.textContent));
  const at = names.findIndex((n) => n.startsWith('A-B1'));
  ok(at >= 0, 'Drawings lists Assembly B1', names.join(' / '));
  await page.selectOption('[data-dwg-sheet]', String(at));
  await page.waitForTimeout(500);
  await shot('05-assembly-drawing');
  await page.keyboard.press('Escape');
  const nc = await download(() => act('nc'));
  const webNc = execFileSync('/usr/bin/unzip', ['-p', nc, 'p3.nc1'], { encoding: 'utf8' });
  ok(/AK\r\n {2}v\s+0\.00\s+0\.00\s+0\.00\r\n {2}v\s+1000\.00\s+0\.00\s+0\.00\r\n {2}v\s+1000\.00\s+200\.00\s+0\.00\r\n {2}v\s+0\.00\s+100\.00/.test(webNc), 'NC download: the web\'s true contour', webNc.slice(-300));
  const dxf = await download(() => act('cutdxf'));
  const list = execFileSync('/usr/bin/unzip', ['-l', dxf], { encoding: 'utf8' });
  ok(['p1 t12 S355 x1.dxf', 'p2 t12 S355 x1.dxf', 'p3 t12 S355 x1.dxf'].every((n) => list.includes(n)), 'Cutting files (DXF): one per plate mark', list);
  const ifc = await download(() => act('ifc').then(async () => { const b = page.locator('dialog[open] button[data-key="IFC4"]'); await b.waitFor({ timeout: 5000 }).catch(() => {}); if (await b.count()) await b.click(); }));
  ok(/IFCARBITRARYCLOSEDPROFILEDEF/.test(fs.readFileSync(ifc, 'utf8')) && /IFCELEMENTASSEMBLY/.test(fs.readFileSync(ifc, 'utf8')), 'IFC download: the web as an arbitrary profile, in an assembly');

  // ---- the customer's two files through Import IFC, and our own export back ----
  if (fs.existsSync(FX)) {
    await importFile(path.join(FX, 'independent-tilted.ifc'));
    await page.waitForFunction(() => window.detailcraft.built.parts.length === 1, null, { timeout: 60000 });
    p = await parts();
    ok(p[0].shaped && p[0].kg.toFixed(2) === '14.13' && p[0].material === 'S355' && p[0].mark === 'p1', 'Import IFC: the tilted trapezoid, 14.13 kg S355', JSON.stringify(p));
    await page.waitForTimeout(500);
    await shot('06-import-tilted');
    await page.keyboard.press('Escape');
    await importFile(path.join(FX, 'tapered-beam-group.ifc'));
    await page.waitForFunction(() => window.detailcraft.built.parts.length === 3, null, { timeout: 60000 });
    p = await parts();
    ok(p.every((q) => q.asm === 'P1' && q.material === 'S355') && p.map((q) => q.mark).sort().join() === 'p1,p2,p3', 'Import IFC: the three-plate group as P1', JSON.stringify(p));
    await page.waitForTimeout(500);
    await shot('07-import-group');
    await page.keyboard.press('Escape');
    await dc(() => window.detailcraft.view.fit());
    await page.waitForTimeout(400);
    await shot('08-group-in-3d');
  }
  await importFile(ifc);
  await page.waitForFunction(() => window.detailcraft.built.parts.length === 3, null, { timeout: 60000 });
  await settle();
  ok((await parts()).every((q) => q.asm === 'B1'), 'our own export imports again as B1');
  await page.keyboard.press('Escape');

  // ---- help ----
  await page.keyboard.press('F1');
  await page.waitForTimeout(1500);
  const panel = page.locator('[data-help-panel]'), search = panel.locator('input.help-search');
  await search.waitFor({ timeout: 15000 }).catch(() => {});
  for (const [q, title] of [['tapered beam', 'Tapered welded beam'], ['plate outline', 'Plates of any shape']]) {
    await search.fill(q).catch(() => {});
    await page.waitForTimeout(1500);
    const body = await panel.textContent();
    ok(body.includes(title), 'F1 help finds "' + title + '"', body.slice(0, 300));
  }
  await shot('09-help');
  await page.keyboard.press('Escape');

  // ---- the steel-files add-on keeps an NC1 plate's contour ----
  const DIR = path.join(REPO, 'addons/steel-files');
  const walk = (d, pre = '') => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name), pre + e.name + '/') : [pre + e.name]));
  const manifest = JSON.parse(fs.readFileSync(path.join(DIR, 'addon.json'), 'utf8'));
  const files = Object.fromEntries(walk(DIR).map((f) => [f, fs.readFileSync(path.join(DIR, f)).toString('base64')]));
  fs.writeFileSync(path.join(DL, 'web.nc1'), webNc);
  await dc(() => localStorage.setItem('cc-addons-dev', '1'));
  const inst = await dc(async ([manifest, b64]) => {
    const files = {};
    for (const [f, v] of Object.entries(b64)) { const bin = atob(v), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); files[f] = /\.(js|json|md|txt)$/.test(f) || f === 'LICENSE' ? new TextDecoder().decode(u) : new Blob([u]); }
    const cfg = JSON.parse((document.getElementById('cc-addons') || document.getElementById('cc-addons-account')).textContent);
    const mod = await import(new URL('addons.js', new URL(cfg.build, location.href)).href);
    return new mod.AddonLoader({ app: 'detailcraft', apiVersion: '1.5', appName: 'DetailCraft', packages: mod.packageStore(), fetchJson: async () => null }).installPackage({ manifest, files, signature: null, source: 'test:fx852' });
  }, [manifest, files]);
  ok(inst && inst.ok, 'steel-files ' + manifest.version + ' installs from source (developer mode)', JSON.stringify(inst));
  await act('new'); await discard();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.detailcraft && (window.ccAddons?.list?.() || []).some((a) => a.id === 'steel-files' && a.state === 'active'), null, { timeout: 70000 });
  await discard();
  await page.setInputFiles('[data-file]', path.join(DL, 'web.nc1'));
  await discard(8000);
  await page.waitForFunction(() => window.detailcraft.built.parts.length === 1, null, { timeout: 30000 });
  p = await parts();
  ok(p[0].shaped && p[0].kg.toFixed(2) === '14.13', 'opening that NC file gives the trapezoid, not a rectangle', JSON.stringify(p));
  ok(!(await status()).includes('not a plain rectangle'), 'no "outline lost" note', await status());

  // ---- what a person sees: the PRO-cad1 ribbon ----
  const pro = await ctx.newPage();
  watch(pro);
  await pro.goto(BASE + '/lab/detailcraft?space=paper&workspace=pro-cad1', { waitUntil: 'domcontentloaded' });
  await pro.waitForFunction(() => window.detailcraft && document.querySelector('main')?.classList.contains('ws-on'), null, { timeout: 60000 });
  await pro.waitForTimeout(2500);
  const inRibbon = async (label) => (await pro.getByRole('button', { name: label }).filter({ visible: true }).count()) > 0;
  const tabs = await pro.getByRole('tab').filter({ visible: true }).allTextContents();
  console.log('  (ribbon tabs: ' + tabs.map((s) => s.trim()).join(', ') + ')');
  await pro.screenshot({ path: path.join(OUT, '10-ribbon.png') });
  const found = {};
  for (const label of ['Plate by outline', 'Tapered beam', 'Cutting files (DXF)']) {
    for (const t of ['', ...tabs.map((s) => s.trim()).filter(Boolean)]) {
      if (t) await pro.getByRole('tab', { name: t, exact: true }).first().click().catch(() => {});
      await pro.waitForTimeout(200);
      if (await inRibbon(label)) { found[label] = t || '(open tab)'; break; }
    }
  }
  console.log('  (found in the ribbon: ' + JSON.stringify(found) + ')');
  ok(Object.keys(found).length === 3, 'PRO-cad1 ribbon has Plate by outline, Tapered beam and Cutting files (DXF)', JSON.stringify(found));
  if (found['Tapered beam']) {
    await pro.getByRole('tab', { name: found['Tapered beam'] === '(open tab)' ? 'Modeling' : found['Tapered beam'], exact: true }).first().click();
    await pro.getByRole('button', { name: 'Tapered beam' }).filter({ visible: true }).first().click();
    await pro.waitForTimeout(800);
    ok(await pro.evaluate(() => window.detailcraft.tool === 'taper'), 'the ribbon button starts the tool');
    await pro.screenshot({ path: path.join(OUT, '11-ribbon-taper.png') });
  }
} catch (err) {
  fail++;
  console.log('  FAIL ' + (err.stack || err.message));
  await shot('error').catch(() => {});
} finally {
  if (throttled.size) console.log('  (429 from: ' + [...throttled].join(' ') + ')');
  ok(problems.length === 0, 'no console errors, no native dialogs', problems.slice(0, 6).join(' | '));
  await browser.close();
  execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'down'], { encoding: 'utf8' });
  fs.rmSync(DL, { recursive: true, force: true });
}
console.log('\n' + pass + ' passed, ' + fail + ' failed (screenshots in ' + OUT + ')');
process.exit(fail ? 1 : 0);
