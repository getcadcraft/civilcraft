#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test. */
/**
 * browser-bim-fx-1209.mjs — FX.891 and FX.894 in the real /lab/bimcraft page (2026-12-09 clean-up, lane bim-fx). Run as root:
 *   flock /var/lock/cmp-browser.lock nice -n 10 timeout 290 node tools/bimcraft-test/browser-bim-fx-1209.mjs
 * Shots go to tmp/shots/fx-bim-1209/. A signed-in session is minted for its own test admin (tag bimfx1209) and taken down at the end.
 *
 * FX.891  the assistant's tools on the open model: a narrow duct gets a proposal no flatter than 4:1 that goes straight back into runs_sizes_set (named run);
 *         a size the fittings cannot hold is refused naming the run and both sizes, not mep.err.short.at.
 * FX.894  Plant: a copper run gets the beam span with copper's own values (panel says so) and a typed E moves it; supports placed and checked; the calculation
 *         report for the model and for one run (a page with the clauses, the pass or fail and the signature line); the out-of-date notices (report, hanger
 *         drawings); the design values are in the saved file and survive a reopen with the browser's own copy cleared.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const SHOTS = path.join(ROOT, 'tmp/shots/fx-bim-1209'); fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + (typeof d === 'string' ? d : JSON.stringify(d)) + ')' : '')); } };
const t0 = Date.now();
const TAG = 'bimfx1209';
const { fixtureIfc } = await import(pathToFileURL(path.join(ROOT, 'tools/bimcraft-test/ifc-fixture.mjs')).href);
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(ROOT, 'tools/cadcraft-test/admin.php'), 'session', TAG], { encoding: 'utf8' }).trim().split('\n').pop());
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block', acceptDownloads: true });
await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-tours', 'off'); } catch { /* another origin */ } });
const problems = [];
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const shot = (n) => page.screenshot({ path: path.join(SHOTS, n + '.png') });
const pane = '[data-rpane="addon-plant-plant"]';
const ready = () => page.waitForFunction(() => { try { const e = window.bimcraftLive.editor; e.api.file(e.mid); return true; } catch { return false; } }, null, { timeout: 30000 });
const changes = async () => { await ready(); return page.evaluate(() => window.bimcraftLive.editor.changes.length); };
const openTab = async () => { await page.click('[data-rtab="addon-plant-plant"]'); await page.waitForSelector(pane + ' [data-plant-sup-update]', { timeout: 10000 }); };
const placeRun = async (spec) => { await ready(); await page.waitForTimeout(500); await ready(); return placeRun0(spec); };
const placeRun0 = (spec) => page.evaluate(async (spec) => {
  const M = await import('/assets/apps/bimcraft/dev/mep-model.js');
  const ed = window.bimcraftLive.editor, api = ed.api, mid = ed.mid, f = api.file(mid);
  let st = null; for (const id of f.ids()) if (f.type(id) === 'IFCBUILDINGSTOREY') { st = api.GetLine(mid, id, false).GlobalId.value; break; }
  ed.modelChange(M.placeRun({ storey: st, ...spec }), { label: 'run' });
  window.bimcraftLive.refresh(true);
}, spec);
const load = async (bytes, name) => {
  await page.goto(BASE + '/lab/bimcraft', { waitUntil: 'load' });
  await page.waitForFunction(() => window.ccAddons && window.ccAddons.loader && window.ccAddons.loader.started, null, { timeout: 90000 });
  await page.waitForFunction(() => window.ccAddons.list().some((a) => a.id === 'plant'), null, { timeout: 15000 }).catch(() => {});
  await page.setInputFiles('[data-file]', { name, mimeType: 'application/octet-stream', buffer: Buffer.from(bytes) });
  await page.waitForFunction(() => !!window.bimcraftLive?.editor, null, { timeout: 90000 });
  await page.evaluate(() => window.ccAddons.loader.setEnabled('plant', true));
  await page.waitForTimeout(600);
};
const spanText = () => page.textContent(pane + ' [data-plant-sup-span]');
const outText = () => page.textContent(pane + ' [data-plant-sup-out]');
const field = async (name, v) => { const s = pane + ` input[name="${name}"]`; await page.fill(s, String(v)); await page.press(s, 'Tab'); await page.waitForTimeout(500); };
const stale = (key) => page.evaluate((k) => { const b = document.querySelector(`${'[data-rpane="addon-plant-plant"]'} [data-cc-stale="plant.${k}"]`); return b ? !b.hidden : null; }, key);

try {
  // ---------------------------------------------------------------------------------------------- FX.891 on the open model
  await page.goto(BASE + '/lab/bimcraft', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('cc-addon:bimcraft:plant:')) localStorage.removeItem(k); const k = 'cc-addons:bimcraft'; const s = JSON.parse(localStorage.getItem(k) || '{}'); if (s.on) delete s.on.plant; localStorage.setItem(k, JSON.stringify(s)); });
  await load(fixtureIfc(), 'fixture.ifc');
  ok(await page.evaluate(() => window.ccAddons.list().find((a) => a.id === 'plant')?.state === 'active'), 'Plant is switched on');

  console.log('== FX.891: the assistant tools');
  await placeRun({ kind: 'duct', system: 'supply', shape: 'rect', w: 200, h: 100, points: [[1000, 8000, 3000], [9000, 8000, 3000]] });
  await placeRun({ kind: 'duct', system: 'exhaust', shape: 'rect', w: 200, h: 200, points: [[1000, 10000, 3000], [3000, 10000, 3000], [3000, 10500, 3000], [5000, 10500, 3000]] });
  await page.waitForTimeout(1000);
  const tool = await page.evaluate(async () => {
    const AG = await import('/assets/apps/bimcraft/dev/mep-agents.js');
    const ed = window.bimcraftLive.editor;
    const env = { ed: () => ed, apply: async (label, op) => ed.modelChange(op, { label: 'Assistant: ' + label }) };
    const T = Object.fromEntries(AG.mepTools(env).map((x) => [x.name, x]));
    const dk = T.ducts_check.run({ system: 'supply', source: [1000, 8000, 3000], terminals: [{ key: 'x', p: [9000, 8000, 3000], lps: 500 }] });
    const out = { proposals: dk.proposals };
    const ME = await import('/assets/apps/bimcraft/dev/mep-model.js');
    const w = new (await import('/assets/apps/bimcraft/dev/model-write.js')).ModelWriter(ed.W, ed.api, ed.mid);
    const runs = ME.readRuns(w);
    out.narrow = runs.find((r) => r.h === 100 && r.system === 'supply')?.guid;
    out.bendy = runs.find((r) => r.system === 'exhaust')?.guid;
    try { out.applied = await T.runs_sizes_set.run({ changes: dk.proposals }); } catch (e) { out.applyErr = String(e.message); }
    try { await T.runs_sizes_set.run({ changes: [{ run: out.bendy, w: 600, h: 200 }] }); out.refused = null; } catch (e) { out.refused = String(e.message); out.refusedCode = e.code; }
    const after = ME.readRuns(new (await import('/assets/apps/bimcraft/dev/model-write.js')).ModelWriter(ed.W, ed.api, ed.mid));
    out.now = after.filter((r) => r.kind === 'duct').map((r) => [r.guid === out.narrow ? 'narrow' : 'bendy', Math.round(r.w), Math.round(r.h)]);
    return out;
  });
  const p0 = tool.proposals.find((p) => p.run === tool.narrow);
  ok(tool.proposals.length >= 1 && tool.proposals.every((p) => typeof p.run === 'string' && p.guid === undefined), 'ducts_check names the run "run" in its proposals', tool.proposals);
  ok(p0 && Math.max(p0.w, p0.h) / Math.min(p0.w, p0.h) <= 4 + 1e-9 && p0.check?.ok === true, 'the proposal for the 200 x 100 duct is ' + (p0 && p0.w + ' x ' + p0.h) + ', no flatter than 4:1, and carries its check', p0);
  ok(tool.applied?.changed === tool.proposals.length, 'the proposals went straight back into runs_sizes_set', tool.applyErr || tool.applied);
  ok(tool.refused && !/mep\.err\./.test(tool.refused) && /200 x 200 mm/.test(tool.refused) && /600 x 200 mm/.test(tool.refused) && /exhaust duct/.test(tool.refused) && /too short/.test(tool.refused), 'a size the elbows cannot hold is refused in words naming the run and both sizes', tool.refused);
  ok(tool.now.find((x) => x[0] === 'bendy')?.[1] === 200, 'the refused run kept its old size', tool.now);
  console.log('     refusal: ' + tool.refused);

  // ---------------------------------------------------------------------------------------------- FX.894 Plant
  console.log('== FX.894: copper span, supports, design values, report');
  await placeRun({ kind: 'pipe', system: 'chw', mat: 'steel', cls: '40', size: '4', points: [[1000, 1000, 3000], [7000, 1000, 3000]] });
  await placeRun({ kind: 'pipe', system: 'cw', mat: 'copper', cls: 'L', size: '1', points: [[1000, 3000, 3000], [7000, 3000, 3000]] });
  await placeRun({ kind: 'pipe', system: 'san', mat: 'pvc', cls: '40', size: '2', points: [[1000, 5000, 3000], [7000, 5000, 3000]] });
  await page.waitForTimeout(1200);
  await openTab();
  const runOptions = await page.$$eval(pane + ' select[name="suprun"] option', (o) => o.map((x) => ({ v: x.value, t: x.textContent })));
  const pick = async (re) => { const o = runOptions.find((x) => re.test(x.t)); await page.selectOption(pane + ' select[name="suprun"]', o.v); await page.waitForTimeout(400); return o; };
  ok(runOptions.length === 3, 'three pipe runs listed', runOptions);
  await pick(/ 4" /);
  let line = await spanText();
  ok(/Longest span for this pipe: \d+ mm/.test(line) && !/values for this span/.test(line) && await page.isHidden(pane + ' [data-plant-sup-mat]'), 'steel: the span line, no material note, no material fields', line);
  await pick(/ 1" /);
  line = await spanText();
  const mCu = /Longest span for this pipe: (\d+) mm \(([a-z ]+) governs/.exec(line);
  ok(mCu && /Copper tube values for this span: E 117000 MPa, Sh 41 MPa/.test(line) && await page.isVisible(pane + ' [data-plant-sup-mat]'), 'copper: the span line says it used the copper values and the material fields show', line);
  const cuSpan = Number(mCu && mCu[1]);
  ok(cuSpan > 1500 && cuSpan < 3500, 'a full 1 inch copper tube spans ' + cuSpan + ' mm (the plumbing codes allow about 1.8 m): same order');
  await shot('01-copper-span');
  await field('supMatE', 90000);
  const line2 = await spanText();
  const cuSpan2 = Number(/Longest span for this pipe: (\d+) mm/.exec(line2)[1]);
  ok(cuSpan2 < cuSpan && /your values/.test(line2), 'a typed E of 90000 shortens it to ' + cuSpan2 + ' mm and the note says your values', line2);
  await field('supMatE', '');
  ok(Number(/Longest span for this pipe: (\d+) mm/.exec(await spanText())[1]) === cuSpan, 'clearing the box returns the starting value');
  await pick(/ 2" /);
  line = await spanText();
  ok(/PVC values for this span/.test(line) && /temperature/.test(line), 'PVC: its values, and the temperature warning', line);
  await shot('02-pvc-span');
  // supports on the copper run: automatic placement and the span check
  await pick(/ 1" /);
  let c0 = await changes();
  await page.click(pane + ' [data-plant-sup-place]');
  await page.waitForFunction((n) => window.bimcraftLive.editor.changes.length > n, c0, { timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(1200);
  const placed = await page.$$eval(pane + ' [data-plant-sup-table] tbody tr', (r) => r.length);
  ok(placed >= 2 && placed <= 4, 'supports placed along the 6 m copper run by its own span (about 2.6 m): ' + placed);
  await page.click(pane + ' [data-plant-sup-check]');
  await page.waitForTimeout(500);
  ok(/No gap between supports is over the span/.test(await outText()), 'Check the spans: clean', await outText());

  console.log('== design values in the model file');
  await field('supContents', 997);
  await field('supSh', 150);
  const inFile = await page.evaluate(async () => {
    const DS = await import('/assets/apps/bimcraft/dev/addons/plant/lib/design-store.js');
    const { ModelWriter } = await import('/assets/apps/bimcraft/dev/model-write.js');
    const e = window.bimcraftLive.editor;
    return DS.readDesign(new ModelWriter(e.W, e.api, e.mid));
  });
  ok(inFile.sup && inFile.sup.contents === 997 && inFile.sup.Sh === 150, 'the values are in the model (CadCraft_PlantDesign on the project)', inFile);
  // one undo step for each value
  c0 = await changes();
  await field('supContents', 990);
  ok((await changes()) - c0 === 1, 'a changed value is ONE undo step', (await changes()) - c0);
  await field('supContents', 997);

  console.log('== the calculation report');
  const dl = page.waitForEvent('download', { timeout: 20000 });
  await page.click(pane + ' [data-plant-sup-report]');
  const d1 = await dl, f1 = path.join(SHOTS, 'support-report.html'); await d1.saveAs(f1);
  const html = fs.readFileSync(f1, 'utf8');
  ok(/Supports calculation report: whole model/.test(html) && /Largest gap between supports/.test(html) && /Longest span of .* by deflection/.test(html), 'the report downloads as a page: title, spans and gaps');
  ok(/Engineer of record/.test(html) && /not a certified design/.test(html) && /@media print/.test(html), 'it has the blank signature line, the disclaimer and a print style');
  ok(/Copper tube: E 117000 MPa/.test(html.replace(/&#39;/g, "'")) || /copper tube: E 117000/.test(html), 'it states the copper values it used', html.slice(html.indexOf('Material values'), html.indexOf('Material values') + 200));
  const msg1 = await outText();
  ok(/Report made: \d+ results, \d+ not meeting their limit, \d+ not checked/.test(msg1), 'the panel says what it made', msg1);
  // the page itself, as a person sees it
  const rp = await ctx.newPage();
  await rp.setViewportSize({ width: 1100, height: 900 });
  await rp.goto(pathToFileURL(f1).href);
  await rp.screenshot({ path: path.join(SHOTS, '03-report-top.png') });
  await rp.evaluate(() => document.querySelector('h2:nth-of-type(3)')?.scrollIntoView());
  await rp.screenshot({ path: path.join(SHOTS, '04-report-results.png') });
  await rp.close();
  const dl2 = page.waitForEvent('download', { timeout: 20000 });
  await page.click(pane + ' [data-plant-sup-report-run]');
  const d2 = await dl2, f2 = path.join(SHOTS, 'support-report-run.html'); await d2.saveAs(f2);
  const html2 = fs.readFileSync(f2, 'utf8');
  ok(html2.length < html.length && /Supports calculation report: Pipe/.test(html2), 'the report for the selected run is shorter and carries the run\'s name', [html.length, html2.length]);
  await page.$eval(pane + ' [data-plant-sup-report]', (e) => e.scrollIntoView({ block: 'center' }));
  await shot('05-report-buttons');

  console.log('== out of date');
  const s1 = await stale('report');
  ok(s1 === false, 'the report notice is hidden while the report matches the model', s1);
  await pick(/ 1" /);
  await page.selectOption(pane + ' select[name="suptype"]', 'guide');
  await page.fill(pane + ' input[name="sups"]', '1500');
  c0 = await changes();
  await page.click(pane + ' [data-plant-sup-add]');
  await page.waitForFunction((n) => window.bimcraftLive.editor.changes.length > n, c0, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(2200);
  ok(await stale('report') === true, 'after a support is added the report shows the out-of-date notice');
  await page.$eval(pane + ' [data-cc-stale="plant.report"]', (e) => e.scrollIntoView({ block: 'center' }));
  await shot('06-report-stale');
  const dl3 = page.waitForEvent('download', { timeout: 20000 });
  await page.click(pane + ' [data-cc-stale="plant.report"] button');
  await dl3;
  await page.waitForTimeout(600);
  ok(await stale('report') === false, 'its button makes the report again and the notice goes');

  // hangers: drawings made, then a limit typed
  await page.check(pane + ' [data-hg-run]:nth-child(3) input[name="hg-run"]');   // the steel 4 inch pipe
  await page.click(pane + ' [data-plant-hg-fold="where"] summary');
  await field('hg-top', 4500);   // the structure above the 3 m services
  c0 = await changes();
  await page.click(pane + ' [data-plant-hg-place]');
  await page.waitForFunction((n) => window.bimcraftLive.editor.changes.length > n, c0, { timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(1500);
  const hrows = await page.$$eval(pane + ' [data-plant-hg-table] tbody tr', (r) => r.length);
  ok(hrows >= 1, 'hangers placed on the steel run: ' + hrows, await page.textContent(pane + ' [data-plant-hg-out]'));
  const dl4 = page.waitForEvent('download', { timeout: 20000 });
  await page.click(pane + ' [data-plant-hg-csv]');
  await dl4;
  await page.waitForTimeout(600);
  const hs0 = await stale('hgschedule');
  ok(hs0 === false, 'the hanger schedule notice exists and is hidden right after the schedule is made', hs0);
  await page.click(pane + ' [data-plant-hg-fold="limits"] summary');
  await field('hg-fy', 235);
  await page.waitForTimeout(2500);
  ok(await stale('hgschedule') === true, 'typing a hanger limit marks the schedule out of date', { sched: await stale('hgschedule'), draw: await stale('hgdrawings') });
  await page.$eval(pane + ' [data-cc-stale="plant.hgschedule"]', (e) => e.scrollIntoView({ block: 'center' })).catch(() => {});
  await shot('07-hanger-stale');

  console.log('== saved, reopened with the browser copy cleared');
  const bytes = await page.evaluate(() => Array.from(window.bimcraftLive.editor.save()));
  await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('cc-addon:bimcraft:plant:')) localStorage.removeItem(k); });
  await load(Buffer.from(bytes), 'saved.ifc');
  await openTab();
  const vals = await page.evaluate((p) => ({ contents: document.querySelector(p + ' input[name="supContents"]')?.value, sh: document.querySelector(p + ' input[name="supSh"]')?.value }), pane);
  ok(vals.contents === '997' && vals.sh === '150', 'reopened with no browser copy: the contents and Sh are the file\'s', vals);
  await page.click(pane + ' [data-plant-hg-fold="limits"] summary').catch(() => {});
  const fy = await page.inputValue(pane + ' input[name="hg-fy"]').catch(() => null);
  ok(fy === '235', 'and the hanger limit fy too', fy);
  await shot('08-reopened');
  // an old file: nothing in it, the panel opens with the starting values
  await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('cc-addon:bimcraft:plant:')) localStorage.removeItem(k); });
  await load(fixtureIfc(), 'old.ifc');
  await openTab();
  const old = await page.inputValue(pane + ' input[name="supSh"]');
  ok(old === '138', 'a file without design values opens with the starting values (Sh 138)', old);
} catch (e) {
  fail++; console.log('  FAIL ' + (e.stack || e.message));
  await shot('error').catch(() => {});
} finally {
  await browser.close();
  try { execFileSync('sudo', ['-u', 'www-data', 'php', path.join(ROOT, 'tools/cadcraft-test/admin.php'), 'down', TAG]); } catch { /* already down */ }
}
ok(problems.length === 0, 'no console errors', problems.slice(0, 5));
console.log(`browser-bim-fx-1209: ${pass} passed, ${fail} failed, ${Math.round((Date.now() - t0) / 1000)} s`);
process.exit(fail ? 1 : 0);
