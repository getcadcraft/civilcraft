#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-load-bearing.mjs: MW.314 Load-bearing tick and Structure view, in the real page, /lab, headless:
 *   flock /var/lock/cmp-browser.lock nice -n 10 timeout 300 node tools/bimcraft-test/browser-load-bearing.mjs [--shots <dir>]      run as root
 * Steps: Properties of an inside wall (no), tick, undo; a type default; plan Structure Fade others and Hide others; the PDF.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d) + ')' : '')); } };
const shot = async (name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: false }); };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'bimloadbearing'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true, ignoreHTTPSErrors: true });
await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const scene = () => page.evaluate(() => { const s = window.bimcraftRes.api.pv().scene; return { walls: s.walls.length, faded: s.walls.filter((w) => w.faded).length, structure: s.structure || 'off' }; });
const grey = '0.788 0.804 0.824';
try {
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'LB house'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])');
  await page.waitForTimeout(1200);
  await page.evaluate(() => document.querySelector('.nh-offer [data-k="no"]')?.click());
  await page.evaluate(async () => {
    const OPS = await import('/assets/apps/bimcraft/dev/model-ops.js');
    const A = window.bimcraftRes.api, L = OPS.snapshotModel(A.ed()).levels[0];
    A.commit(OPS.drawWalls({ storey: L.guid, segs: [{ a: [0, 0], b: [6000, 0] }, { a: [6000, 0], b: [6000, 4000] }, { a: [6000, 4000], b: [0, 4000] }, { a: [0, 4000], b: [0, 0] }], typeKey: 'ext-2x6', height: 2700 }), { label: 'Walls' });
    A.commit(OPS.drawWalls({ storey: L.guid, segs: [{ a: [3000, 0], b: [3000, 4000] }], typeKey: 'int-2x4', height: 2700 }), { label: 'Wall' });
    A.commit(OPS.drawWalls({ storey: L.guid, segs: [{ a: [0, 2000], b: [3000, 2000] }], typeKey: 'int-2x4', height: 2700 }), { label: 'Wall' });
  });
  await page.waitForTimeout(1500);
  const base = await scene();
  ok(base.walls >= 6 && base.faded === 0 && base.structure === 'off', 'before: six walls, nothing faded', base);

  console.log('== 1 the tick on an inside wall');
  const pickWall = (typeKey) => page.evaluate((tk) => { const A = window.bimcraftRes.api; const w = A.S.data.walls.filter((x) => x.typeKey === tk); const k = A.pv().scene.walls.find((s) => s.guid === w[0].guid)?.key; A.host.select([k]); return w[0].guid; }, typeKey);
  const g1 = await pickWall('int-2x4');
  await page.waitForSelector('[data-mp-loadbearing]');
  ok((await page.$eval('[data-mp-loadbearing]', (s) => s.options[s.selectedIndex].textContent)) === 'No', 'Properties: Load-bearing: No');
  await shot('1-props');
  await page.selectOption('[data-mp-loadbearing]', 'yes');
  await page.waitForTimeout(600);
  ok((await page.$eval('[data-mp-loadbearing]', (s) => s.value)) === 'yes', 'ticked: Yes');
  await page.evaluate(() => window.bimcraftRes.api.ed().undo()); await page.evaluate(() => window.bimcraftRes.api.refresh?.());
  await page.waitForTimeout(600);
  const afterUndo = await page.evaluate(async () => { const LB = await import('/assets/apps/bimcraft/dev/load-bearing.js'), M = await import('/assets/apps/bimcraft/dev/model-write.js'); const A = window.bimcraftRes.api, e = A.ed(), w = new M.ModelWriter(e.W, e.api, e.mid); return LB.loadBearingOf(w, w.byGuid(document.__g)).value; }).catch(() => null);
  const undoVal = await page.evaluate(async (g) => { const LB = await import('/assets/apps/bimcraft/dev/load-bearing.js'), M = await import('/assets/apps/bimcraft/dev/model-write.js'); const e = window.bimcraftRes.api.ed(), w = new M.ModelWriter(e.W, e.api, e.mid); return LB.loadBearingOf(w, w.byGuid(g)).value; }, g1);
  ok(undoVal === false, 'undo: back to No', undoVal);

  console.log('== 2 a default on the type');
  await pickWall('int-2x4');
  await page.waitForSelector('[data-mp-lbtype]');
  await page.selectOption('[data-mp-loadbearing]', 'yes');   // by hand: yes (differs from nothing)
  await page.waitForTimeout(400);
  await pickWall('int-2x4');
  await page.selectOption('[data-mp-lbtype]', 'no');   // default no: the hand-set yes differs and keeps
  await page.waitForTimeout(500);
  await page.selectOption('[data-mp-lbtype]', 'yes');
  await page.waitForTimeout(500);
  const vals = await page.evaluate(async () => { const LB = await import('/assets/apps/bimcraft/dev/load-bearing.js'), M = await import('/assets/apps/bimcraft/dev/model-write.js'); const A = window.bimcraftRes.api, e = A.ed(), w = new M.ModelWriter(e.W, e.api, e.mid); return A.S.data.walls.map((x) => [x.typeKey, LB.loadBearingOf(w, w.byGuid(x.guid))]).map(([t, r]) => t + ':' + r.value + ':' + r.source); });
  ok(vals.filter((v) => v.startsWith('int-2x4:true')).length === 2 && vals.some((v) => v === 'int-2x4:true:type'), 'both inside walls show yes; one by type', vals);
  await page.selectOption('[data-mp-lbtype]', 'no');
  await page.waitForTimeout(500);
  // outside walls load-bearing: yes by hand, so the plan has structure to keep
  const ext = await page.evaluate(async () => { const A = window.bimcraftRes.api; const OPS = await import('/assets/apps/bimcraft/dev/load-bearing.js'); const gs = A.S.data.walls.filter((x) => x.typeKey === 'ext-2x6').map((x) => x.guid); A.commit(OPS.setLoadBearing(gs, true), { label: 'LB' }); return gs.length; });
  ok(ext === 4, 'four outside walls ticked as load-bearing');
  await page.waitForTimeout(600);

  console.log('== 3 plan: Structure');
  ok(!!(await page.$('[data-st-bar]')) && (await page.$$eval('[data-st-mode] option', (o) => o.map((x) => x.textContent))).join() === 'Off,Fade others,Hide others', 'the view bar offers Off, Fade others, Hide others');
  await page.selectOption('[data-st-mode]', 'fade');
  await page.waitForTimeout(900);
  const fade = await scene();
  ok(fade.structure === 'fade' && fade.walls === base.walls && fade.faded === 1, 'fade: the partition that follows its type (no) is pale; the hand-ticked partition and the four outside walls are drawn as usual', fade);
  await shot('3-fade');
  await page.selectOption('[data-st-mode]', 'hide');
  await page.waitForTimeout(900);
  const hide = await scene();
  ok(hide.walls === 5 && hide.faded === 0, 'hide: the pale partition is gone', hide);
  await shot('3-hide');

  console.log('== 4 the PDF');
  await page.selectOption('[data-st-mode]', 'fade');
  await page.waitForTimeout(700);
  const dl = page.waitForEvent('download', { timeout: 60000 });
  await page.click('[data-model-print]');
  await page.waitForTimeout(300);
  const d = await dl; await d.saveAs('/tmp/lb-fade.pdf');
  const pdf = fs.readFileSync('/tmp/lb-fade.pdf', 'latin1');
  ok(pdf.includes(grey + ' RG') && pdf.includes('0.55 g'), 'the PDF has the pale partitions and the poché of the outside walls');
  await page.selectOption('[data-st-mode]', 'off');
  await page.waitForTimeout(700);
  const off = await scene();
  ok(off.faded === 0 && off.structure === 'off', 'Off gives the plan back', off);
} catch (e) { fail++; console.log('  FAIL exception: ' + e.message); await shot('error').catch(() => {}); }
const real = problems.filter((p) => !/favicon|404|ERR_|Failed to load resource/.test(p));
ok(real.length === 0, 'no console errors', real.slice(0, 3));
await browser.close();
console.log(`${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
