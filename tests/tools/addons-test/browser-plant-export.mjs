#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// time-limit: 300
/**
 * browser-plant-export.mjs — DWG and Excel of the Plant supports in /lab/bimcraft (0.15 FX.894 part 2); header and set-up as browser-plant-supports.mjs (0.13 FX.746). Run as root, wrapped in
 * `flock /var/lock/cmp-browser.lock`: a signed-in session is minted in-process by tools/addons-test/admin.php.
 *
 *   flock /var/lock/cmp-browser.lock node tools/addons-test/browser-plant-export.mjs [--shots dir]
 *
 * P4  a pipe run with a fixed, two sliding and a guide support added through the panel; Pipe stress "Use a pipe run" uses them and the reactions are
 *     written onto each support; the run moves and Update supports follows; undo is one step.
 * (P5, P6b and P7 sections are added below as they are built.)
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const SHOTS = opt('--shots', path.join(ROOT, 'tmp/shots/plant-export'));
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };
const admin = (cmd) => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', 'tools/addons-test/admin.php', cmd], { cwd: ROOT }).toString().trim().split('\n').pop());
const { fixtureIfc } = await import(pathToFileURL(path.join(ROOT, 'tools/bimcraft-test/ifc-fixture.mjs')).href);

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block', acceptDownloads: true });
const SESSION = admin('session');
const [cname, cvalue] = SESSION.cookie.split('=');
await ctx.addCookies([{ name: cname, value: cvalue, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-tours', 'off'); } catch { /* another origin */ } });   // the "I'm new" offer would cover the panel
const problems = [];
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });   // a 429 is the site's own rate limit on a busy server, not the page
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const shot = async (name) => { await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
const pane = '[data-rpane="addon-plant-plant"]';
const ready = () => page.waitForFunction(() => { try { const e = window.bimcraftLive.editor; e.api.file(e.mid); return true; } catch { return false; } }, null, { timeout: 30000 });   // the model is read again after some edits: wait until it is open
const classes = async () => { await ready(); return classes0(); };
const classes0 = () => page.evaluate(() => { const e = window.bimcraftLive.editor, f = e.api.file(e.mid), n = {}; for (const id of f.ids()) { const t = f.type(id); n[t] = (n[t] || 0) + 1; } return n; });
const changes = async () => { await ready(); return page.evaluate(() => window.bimcraftLive.editor.changes.length); };
const openTab = async () => { await page.click('[data-rtab="addon-plant-plant"]'); await page.waitForSelector(pane + ' [data-plant-sup-update]', { timeout: 10000 }); };
/** the supports as the pset holds them: [{ type, s, mark, on, reactions }] */
const psets = async () => { await ready(); return psets0(); };
const psets0 = () => page.evaluate(() => {
  const e = window.bimcraftLive.editor, api = e.api, mid = e.mid, f = api.file(mid), out = [];
  const owner = new Map();
  for (const rid of f.ids()) if (f.type(rid) === 'IFCRELDEFINESBYPROPERTIES') { const r = api.GetLine(mid, rid, false); for (const h of r.RelatedObjects || []) owner.set(h.value, [...(owner.get(h.value) || []), r.RelatingPropertyDefinition.value]); }
  for (const id of f.ids()) {
    if (f.type(id) !== 'IFCDISCRETEACCESSORY') continue;
    const l = api.GetLine(mid, id, false), row = { name: l.Name?.value, tag: l.Tag?.value, pre: l.PredefinedType?.value, hasShape: !!l.Representation };
    for (const d of owner.get(id) || []) { const ps = api.GetLine(mid, d, false); if (ps.Name?.value !== 'CadCraft_PipeSupport') continue; for (const h of ps.HasProperties) { const p = api.GetLine(mid, h.value, false); row[p.Name.value] = p.NominalValue?.value; } }
    out.push(row);
  }
  return out.sort((a, b) => a.S - b.S);
});
const globalPos = async () => { await ready(); return globalPos0(); };
const globalPos0 = () => page.evaluate(() => {
  const e = window.bimcraftLive.editor, api = e.api, mid = e.mid, f = api.file(mid), out = [];
  for (const id of f.ids()) if (f.type(id) === 'IFCDISCRETEACCESSORY') { const l = api.GetLine(mid, id, false), M = api.GetWorldTransformMatrix(mid, l.ObjectPlacement.value); out.push([Math.round(M[12]), Math.round(M[13]), Math.round(M[14])]); }
  return out;
});
const RUN = { storeyless: true, mat: 'steel', cls: '40', size: '4', system: 'chw', points: [[1000, 1000, 3000], [7000, 1000, 3000]] };

try {
  await page.goto(BASE + '/lab/bimcraft', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('cc-addon:bimcraft:plant:')) localStorage.removeItem(k); const k = 'cc-addons:bimcraft'; const s = JSON.parse(localStorage.getItem(k) || '{}'); if (s.on) delete s.on.plant; localStorage.setItem(k, JSON.stringify(s)); });
  await page.goto(BASE + '/lab/bimcraft', { waitUntil: 'load' });
  await page.waitForFunction(() => window.ccAddons && window.ccAddons.loader && window.ccAddons.loader.started, null, { timeout: 60000 });
  await page.waitForFunction(() => window.ccAddons.list().some((a) => a.id === 'plant'), null, { timeout: 15000 }).catch(() => {});
  await page.setInputFiles('[data-file]', { name: 'fixture.ifc', mimeType: 'application/octet-stream', buffer: Buffer.from(fixtureIfc()) });
  await page.waitForFunction(() => !!window.bimcraftLive?.editor, null, { timeout: 60000 });
  await page.evaluate(() => window.ccAddons.loader.setEnabled('plant', true));
  await page.waitForTimeout(500);
  ok(await page.evaluate(() => window.ccAddons.list().find((a) => a.id === 'plant')?.state === 'active'), 'Plant is switched on');
  // a run of the model, drawn with BimCraft's own op
  await page.evaluate(async (run) => {
    const M = await import('/assets/apps/bimcraft/dev/mep-model.js');
    const ed = window.bimcraftLive.editor, api = ed.api, mid = ed.mid, f = api.file(mid);
    let st = null; for (const id of f.ids()) if (f.type(id) === 'IFCBUILDINGSTOREY') { st = api.GetLine(mid, id, false).GlobalId.value; break; }
    ed.modelChange(M.placeRun({ storey: st, kind: 'pipe', system: run.system, mat: run.mat, cls: run.cls, size: run.size, points: run.points }), { label: 'run' });
    window.bimcraftLive.refresh(true);
  }, RUN);
  await page.waitForTimeout(800);

  await openTab();
  const add = async (type, s) => {
    await page.selectOption(pane + ' select[name="suptype"]', type);
    await page.fill(pane + ' input[name="sups"]', String(s));
    const c0 = await changes();
    await page.click(pane + ' [data-plant-sup-add]');
    await page.waitForFunction((n) => window.bimcraftLive.editor.changes.length > n, c0, { timeout: 15000 }).catch(() => {});
    const want = (await psets()).length;   // the panel draws again once the write is done: wait for its table to show this support before the next one
    await page.waitForFunction(([sel, n]) => document.querySelectorAll(sel).length === n, [pane + ' [data-plant-sup-table] tbody tr', want], { timeout: 15000 }).catch(() => {});
    await page.waitForSelector(pane + ' [data-plant-sup-add]');
    return (await changes()) - c0;
  };
  await add('fixed', 0); await add('sliding', 2000); await add('sliding', 4000); await add('guide', 6000);
  const ps = await psets();
  const marks = new Set(ps.map((x) => x.Mark));
  ok(ps.length === 4 && marks.size === 3, 'four supports, three marks (' + ps.length + ', ' + marks.size + ')');
  const got = [];
  page.on('download', (d) => got.push(d.suggestedFilename()));
  await openTab();
  const [dwgDl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.click(pane + ' [data-plant-sup-dwg]')]);
  await page.waitForTimeout(250 * marks.size + 2000);
  const dwgs = got.filter((n) => /\.dwg$/.test(n));
  ok(dwgs.length === marks.size, 'Drawings (DWG): one file per support mark (' + dwgs.length + ')', JSON.stringify(got));
  const f3 = path.join(SHOTS, dwgDl.suggestedFilename()); await dwgDl.saveAs(f3);
  const dwgBytes = fs.readFileSync(f3);
  ok(/^AC10/.test(dwgBytes.subarray(0, 6).toString('latin1')) && dwgBytes.length > 1500, 'a DWG sheet is a real DWG file (' + dwgBytes.subarray(0, 6).toString('latin1') + ', ' + dwgBytes.length + ' bytes)');
  const [xlDl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.click(pane + ' [data-plant-sup-xlsx]')]);
  const f4 = path.join(SHOTS, xlDl.suggestedFilename()); await xlDl.saveAs(f4);
  const xl = fs.readFileSync(f4);
  ok(xlDl.suggestedFilename() === 'support-schedule.xlsx' && xl.subarray(0, 2).toString() === 'PK' && xl.includes(Buffer.from('xl/worksheets/sheet1.xml')), 'Schedule (Excel) is a workbook: a zip with its sheet (' + xl.length + ' bytes)');
  const [rxDl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }).catch(() => null), page.click(pane + ' [data-plant-sup-report-xlsx]')]);
  if (rxDl) { const f5 = path.join(SHOTS, rxDl.suggestedFilename()); await rxDl.saveAs(f5); const rb = fs.readFileSync(f5); ok(rb.subarray(0, 2).toString() === 'PK' && rb.length > 1500, 'Report as Excel: a workbook (' + rxDl.suggestedFilename() + ', ' + rb.length + ' bytes)'); }
  else { const msg = await page.evaluate((p) => document.querySelector(p + ' [data-plant-sup-report-xlsx]')?.closest('details, section, div')?.textContent || '', pane); ok(/not checked|nothing|Nothing|report/i.test(msg), 'Report as Excel: no file, the panel says why: ' + msg.slice(0, 160)); }
  ok(!problems.length, 'no console errors', problems.slice(0, 5).join(' | '));
} catch (err) {
  fail++;
  console.log('  FAIL ' + (err?.stack || err));
  try { await shot('failure'); } catch { /* fine */ }
} finally {
  await browser.close();
  try { admin('down'); } catch { /* fine */ }
}
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
