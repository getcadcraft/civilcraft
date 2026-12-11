#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-plant-hangers.mjs — duct supports and shared hangers (FX.855) in /lab/bimcraft, PRO-cad1. Run as root, wrapped in
 * `flock /var/lock/cmp-browser.lock`: a signed-in session is minted in-process by tools/addons-test/admin.php.
 *
 *   flock /var/lock/cmp-browser.lock node tools/addons-test/browser-plant-hangers.mjs [--shots dir]
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const SHOTS = opt('--shots', path.join(ROOT, 'tmp/shots/plant-hangers'));
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };
const admin = (cmd) => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', 'tools/addons-test/admin.php', cmd], { cwd: ROOT }).toString().trim().split('\n').pop());
// an empty two-level building, so the hangers can be seen in the 3D view
const N = await import(pathToFileURL(path.join(ROOT, 'public_html/assets/apps/bimcraft/dev/new-model.js')).href);
const MODEL = N.newBuilding({ name: 'Hangers', levels: N.stackLevels(2, 3000, (i) => 'Level ' + (i + 1)), fileName: 'hangers.ifc', now: new Date('2026-12-07T12:00:00Z') });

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
const openTab = async () => { await page.click('[data-rtab="addon-plant-plant"]'); await page.waitForSelector(pane + ' [data-plant-hg-place]', { timeout: 10000 }); };
const URL_ = BASE + '/lab/bimcraft?workspace=pro-cad1';
const hangers = async () => { await ready(); return page.evaluate(async () => {
  const e = window.bimcraftLive.editor;
  const { ModelWriter } = await import('/assets/apps/bimcraft/dev/model-write.js');
  const H = await import('/assets/apps/bimcraft/dev/addons/plant/lib/hanger-model.js');
  const w = new ModelWriter(e.W, e.api, e.mid);
  return H.readHangers(w).sort((a, b) => a.def.s - b.def.s).map((h) => ({ guid: h.guid, arr: h.def.arr, runs: h.def.runs.length, mark: h.def.mark, parts: h.parts.length, orphan: h.orphan }));
}); };
const rows = () => page.$$eval(pane + ' [data-plant-hg-table] tbody tr', (r) => r.map((x) => ({ state: x.dataset.hgState, text: x.textContent })));
const lines = () => page.$$eval(pane + ' [data-plant-hg-lines] li', (r) => r.map((x) => x.textContent));
const out = () => page.textContent(pane + ' [data-plant-hg-out]');
const fold = async (k) => { const s = pane + ` [data-plant-hg-fold="${k}"]`; if (!(await page.$eval(s, (d) => d.open))) await page.click(s + ' summary'); };
const set = async (name, value) => { const s = pane + ` [name="hg-${name}"]`; await page.fill(s, String(value)); await page.press(s, 'Tab'); };
const step = async (fn) => { const c0 = await changes(); await fn(); await page.waitForFunction((n) => window.bimcraftLive.editor.changes.length > n, c0, { timeout: 15000 }).catch(() => {}); await page.waitForTimeout(900); return (await changes()) - c0; };
const run = (spec) => page.evaluate(async (spec) => {
  const M = await import('/assets/apps/bimcraft/dev/mep-model.js');
  const ed = window.bimcraftLive.editor, api = ed.api, mid = ed.mid, f = api.file(mid);
  let st = null; for (const id of f.ids()) if (f.type(id) === 'IFCBUILDINGSTOREY') { st = api.GetLine(mid, id, false).GlobalId.value; break; }
  ed.modelChange(M.placeRun({ storey: st, ...spec }), { label: 'run' });
  window.bimcraftLive.refresh(true);
}, spec);

try {
  await page.goto(URL_, { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('cc-addon:bimcraft:plant:')) localStorage.removeItem(k); const k = 'cc-addons:bimcraft'; const s = JSON.parse(localStorage.getItem(k) || '{}'); if (s.on) delete s.on.plant; localStorage.setItem(k, JSON.stringify(s)); });
  await page.goto(URL_, { waitUntil: 'load' });
  await page.waitForFunction(() => window.ccAddons && window.ccAddons.loader && window.ccAddons.loader.started, null, { timeout: 90000 });
  await page.waitForFunction(() => window.ccAddons.list().some((a) => a.id === 'plant'), null, { timeout: 15000 }).catch(() => {});
  await page.setInputFiles('[data-file]', { name: 'hangers.ifc', mimeType: 'application/octet-stream', buffer: Buffer.from(MODEL) });
  await page.waitForFunction(() => !!window.bimcraftLive?.editor, null, { timeout: 90000 });
  await page.evaluate(() => window.ccAddons.loader.setEnabled('plant', true));
  await page.waitForTimeout(500);
  ok(await page.evaluate(() => window.ccAddons.list().find((a) => a.id === 'plant')?.state === 'active'), 'Plant is switched on');
  await run({ kind: 'pipe', system: 'chw', mat: 'steel', cls: '40', size: '4', points: [[1000, 1000, 2600], [9000, 1000, 2600]] });
  await run({ kind: 'pipe', system: 'hhw', mat: 'steel', cls: '40', size: '2', points: [[1000, 1300, 2600], [9000, 1300, 2600]] });
  await run({ kind: 'duct', system: 'supply', shape: 'rect', w: 600, h: 300, points: [[1000, 2000, 2700], [9000, 2000, 2700]] });
  await page.waitForTimeout(1200);
  await openTab();
  const layout = await page.evaluate(() => document.documentElement.dataset.workspace || document.body.dataset.workspace || document.querySelector('[data-workspace]')?.getAttribute('data-workspace') || '');
  const status = await page.evaluate(() => document.body.innerText.includes('PRO-cad1'));
  ok(/pro-cad1/i.test(layout) || status, 'the page is in the PRO-cad1 layout', layout);
  await page.$eval(pane + ' [data-plant-hg-runs]', (e) => e.scrollIntoView());
  const runText = await page.$$eval(pane + ' [data-hg-run]', (r) => r.map((x) => x.textContent));
  ok(runText.length === 3 && /24\.2\d kg\/m/.test(runText[0]) && /duct sheet thickness/.test(runText[2]), 'three runs listed: the pipe weight shown, the duct waits for its sheet thickness', JSON.stringify(runText));

  // ---- 1. a duct support on its own
  await fold('weights'); await set('sheetT', 0.8);
  ok(/11\.30 kg\/m/.test((await page.$$eval(pane + ' [data-hg-run]', (r) => r.map((x) => x.textContent)))[2]), 'the duct weighs 11.30 kg/m once the sheet is typed');
  await page.check(pane + ' [data-hg-run]:nth-child(3) input[name="hg-run"]');
  await page.click(pane + ' [data-plant-hg-place]');
  await page.waitForTimeout(800);
  ok(/spacing/.test(await out()) && (await hangers()).length === 0, 'without a duct spacing nothing is placed and it says why', await out());
  await fold('limits'); await set('ductSpacing', 2500);
  let n = await step(() => page.click(pane + ' [data-plant-hg-place]'));
  let hs = await hangers();
  ok(n === 1 && hs.length >= 4 && hs.every((h) => h.arr === 'trapeze' && h.runs === 1), 'duct supports placed in one undo step: ' + hs.length, JSON.stringify(hs));
  await shot('01-duct-supports');
  await page.evaluate(() => window.bimcraftLive.editor.undo());
  await page.waitForTimeout(1200);
  ok((await hangers()).length === 0, 'undo takes them away');

  // ---- 2. shared trapezes
  await page.check(pane + ' [data-hg-run]:nth-child(1) input[name="hg-run"]');
  await page.check(pane + ' [data-hg-run]:nth-child(2) input[name="hg-run"]');
  n = await step(() => page.click(pane + ' [data-plant-hg-place]'));
  hs = await hangers();
  ok(n === 1 && hs.length >= 4 && hs.every((h) => h.arr === 'trapeze' && h.runs === 3 && h.mark && h.parts >= 10), 'trapezes shared by two pipes and a duct: ' + hs.length, JSON.stringify(hs) + ' ' + (await out()));
  let r = await rows();
  ok(r.length === hs.length && r.every((x) => x.state === 'open' && /not all checked/.test(x.text) && /kN/.test(x.text)), 'each row has its load and is not reported as passing while values are missing', JSON.stringify(r[0]));
  await page.click(pane + ' [data-hg-show]');
  let ls = await lines();
  ok(ls.some((x) => /Channel bending/.test(x) && /not typed/.test(x)) && ls.some((x) => /anchor/i.test(x) && /type your anchor/.test(x)) && ls.some((x) => /Rod M10 4\.6/.test(x) && /%/.test(x)), 'the details show stresses and say what is not checked', JSON.stringify(ls));

  // ---- 4/5. values typed: the checks run
  await set('fy', 235); await set('deflRatio', 200); await set('anchorN', 4); await set('anchorV', 3); await set('connCap', 5);
  r = await rows();
  ok(r.every((x) => x.state === 'ok' && /passes/.test(x.text)), 'with the values typed every hanger passes', JSON.stringify(r));
  await set('anchorN', 0.2);
  r = await rows();
  ok(r.every((x) => x.state === 'over'), 'a weak anchor fails them', JSON.stringify(r[0]));
  await page.click(pane + ' [data-plant-hg-check]');
  ok(/problems with the hangers/.test(await out()), 'Check the hangers reports them', await out());
  await set('anchorN', 4);
  await page.$eval(pane + ' [data-plant-hg-detail]', (e) => e.scrollIntoView({ block: 'center' }));
  await shot('02-trapeze-checks');
  // the 3D view
  await page.evaluate(() => window.bimcraftLive.refresh(true));
  await page.waitForTimeout(800);
  const closeReceipt = page.getByText('Close', { exact: true }).first();
  if (await closeReceipt.isVisible().catch(() => false)) await closeReceipt.click();
  await page.getByText('Zoom to Fit', { exact: true }).first().click().catch(() => {});
  await page.waitForTimeout(2500);
  await shot('03-view');

  // ---- drawings and lists
  const grab = async (sel, count = 1) => { const got = []; const on = (d) => got.push(d); page.on('download', on); await page.click(pane + ' ' + sel); for (let i = 0; i < 80 && got.length < count; i++) await page.waitForTimeout(150); await page.waitForTimeout(500); page.off('download', on); const res = []; for (const d of got) { const p = path.join(SHOTS, d.suggestedFilename()); await d.saveAs(p); res.push({ name: d.suggestedFilename(), text: fs.readFileSync(p, 'utf8') }); } return res; };
  const marks = new Set((await hangers()).map((h) => h.mark)).size;
  const svg = await grab('[data-plant-hg-svg]', marks);
  ok(svg.length === marks && svg.every((f) => f.text.startsWith('<svg') && /Hanger H\d/.test(f.text) && !/>[^<]*\bhg\.[a-z]/.test(f.text)), 'one SVG sheet per mark: ' + marks, svg.map((f) => f.name).join());
  const dxf = await grab('[data-plant-hg-dxf]', marks);
  ok(dxf.length === marks && dxf.every((f) => /ENTITIES/.test(f.text) && /EOF/.test(f.text)), 'one DXF per mark');
  const parts = await grab('[data-plant-hg-parts]');
  ok(parts.length === 1 && /threaded rod,M10 4\.6,/.test(parts[0].text) && /channel,/.test(parts[0].text), 'the parts list', parts[0]?.text.slice(0, 200));
  const sched = await grab('[data-plant-hg-csv]');
  ok(sched.length === 1 && sched[0].text.trim().split('\r\n').length === (await hangers()).length + 1, 'the schedule has a row per hanger');
  if (svg[0]) { const p2 = await ctx.newPage(); await p2.setViewportSize({ width: 1600, height: 1130 }); await p2.setContent(svg[0].text.replace('width="420mm" height="297mm"', 'width="1600" height="1130"')); await p2.screenshot({ path: path.join(SHOTS, '04-sheet.png') }); await p2.close(); }

  // ---- a run moves: the hangers follow
  const before = (await hangers()).map((h) => h.guid).join();
  await page.waitForTimeout(1000);
  await page.evaluate(async () => {
    const M = await import('/assets/apps/bimcraft/dev/mep-model.js');
    const { ModelWriter } = await import('/assets/apps/bimcraft/dev/model-write.js');
    const ed = window.bimcraftLive.editor, rn = M.readRuns(new ModelWriter(ed.W, ed.api, ed.mid)).find((x) => x.kind === 'duct');
    ed.modelChange(M.changeRun(rn.guid, { points: [[1000, 2400, 2700], [9000, 2400, 2700]] }), { label: 'move duct' });
    window.bimcraftLive.refresh(true);
    window.ccAddons.loader.changed?.('edit');
  });
  await page.waitForTimeout(3000);
  await page.click(pane + ' [data-plant-hg-update]');
  await page.waitForTimeout(1500);
  hs = await hangers();
  ok(hs.map((h) => h.guid).join() === before && hs.every((h) => !h.orphan), 'after the duct moved the hangers are rebuilt and keep their identity', await out());

  // ---- wall bracket and floor frame, one at a distance
  for (const arr of ['wall', 'floor']) {
    await page.selectOption(pane + ' select[name="hg-arr"]', arr);
    await page.fill(pane + ' input[name="hg-s"]', arr === 'wall' ? '1500' : '5000');
    n = await step(() => page.click(pane + ' [data-plant-hg-add]'));
    hs = await hangers();
    ok(n === 1 && hs.some((h) => h.arr === arr), `a ${arr} support added in one step`, await out());
  }
  const mark = (a) => hs.find((h) => h.arr === a)?.guid;
  await page.click(pane + ` [data-hg-show="${mark('wall')}"]`);
  ls = await lines();
  ok(ls.some((x) => /At the wall: moment/.test(x)) && ls.some((x) => /Most loaded anchor: tension [1-9\d]*\.\d\d kN, shear/.test(x)), 'the wall bracket shows its wall moment and anchor loads', JSON.stringify(ls));
  await page.click(pane + ` [data-hg-show="${mark('floor')}"]`);
  ls = await lines();
  ok(ls.some((x) => /Post: .* in compression/.test(x)), 'the floor frame shows its posts', JSON.stringify(ls));
  await shot('05-wall-floor');
  const x0 = await changes();
  await page.click(pane + ` [data-hg-remove="${mark('floor')}"]`);
  await page.waitForTimeout(1200);
  ok((await hangers()).every((h) => h.arr !== 'floor') && (await changes()) === x0 + 1, 'a hanger removed in one step');
  // one rod on a lone pipe, and the pipe supports section counts the hangers
  await page.uncheck(pane + ' [data-hg-run]:nth-child(2) input[name="hg-run"]');
  await page.uncheck(pane + ' [data-hg-run]:nth-child(3) input[name="hg-run"]');
  await page.selectOption(pane + ' select[name="hg-arr"]', 'rod');
  await page.fill(pane + ' input[name="hg-s"]', '4000');
  n = await step(() => page.click(pane + ' [data-plant-hg-add]'));
  hs = await hangers();
  ok(n === 1 && hs.some((h) => h.arr === 'rod' && h.runs === 1), 'a one-rod hanger on a lone pipe', await out());
  await page.click(pane + ` [data-hg-show="${mark('rod')}"]`);
  ls = await lines();
  ok(ls.some((x) => /clamp's resistance/.test(x)), 'it asks for the clamp resistance', JSON.stringify(ls));
  await page.click(pane + ' [data-plant-sup-check]');
  ok(/No gap between supports/.test(await page.textContent(pane + ' [data-plant-sup-out]')), 'the pipe supports span check is clean with only hangers in the model');
  const keys = await page.$eval(pane, (p) => (p.innerText.match(/\b(hg|sup)\.[a-z]+(\.[a-zA-Z]+)*/g) || []).join());
  ok(!keys, 'no language key shows in the panel', keys);
} catch (e) {
  ok(false, 'run failed: ' + e.message);
  await shot('zz-failed');
}
ok(!problems.length, 'no console errors', problems.slice(0, 5).join(' | '));
await browser.close();
try { admin('down'); } catch { /* fine */ }
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
