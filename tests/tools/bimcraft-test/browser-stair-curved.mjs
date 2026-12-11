#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-stair-curved.mjs — the Curved stair kind (0.14 MW.523) in the lab, headless, real clicks.
 *   on the VPS:   flock /var/lock/cadcraft-browser.lock node tools/bimcraft-test/browser-stair-curved.mjs [--shots <dir>]
 *   on ws11a:     CC_COOKIE='name=value' CC_PW=/home/richard/cvt-b/node_modules/playwright-core CC_PUBLIC=1 node browser-stair-curved.mjs
 *                 (the cookie from `sudo -u www-data php tools/cadcraft-test/admin.php session <name>` on the VPS)
 * Two levels 3 m apart; Draw > Stair > Curved with three clicks; Properties (risers, going on the walk line, narrow end, inner radius);
 * a tighter arc and what is said about it; a landing; undo and redo; save, reopen; the IFC text.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d).slice(0, 500) + ')' : '')); } };
const near = (a, b, e = 1) => Math.abs(a - b) <= e;
const PW = await import(process.env.CC_PW ? path.join(process.env.CC_PW, 'index.js') : 'playwright-core');
const chromium = PW.chromium || PW.default.chromium;
let exe;
if (process.env.CC_CHROME) exe = process.env.CC_CHROME;
else {
  const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
  const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
  exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
}
const minted = process.env.CC_COOKIE ? { name: process.env.CC_COOKIE.split('=')[0], value: process.env.CC_COOKIE.slice(process.env.CC_COOKIE.indexOf('=') + 1) }
  : JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'bimcurved'], { encoding: 'utf8' }));
const args = ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', ...(process.env.CC_PUBLIC ? [] : ['--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'])];
const browser = await chromium.launch({ executablePath: exe, args });
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch (e) { /* none */ } });
const page = await ctx.newPage();
page.setDefaultTimeout(30000);
page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
page.on('dialog', (d) => d.accept());
const shot = async (name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
const waitStatus = (re, timeout = 60000) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout });
const settled = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
const at = (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
const hover = async (x, y) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 3 }); };
const planClick = async (x, y) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 2 }); await page.mouse.click(px, py); };
const frame = (x0, y0, x1, y1) => page.evaluate((b) => { const pv = window.bimcraftPlan.view, c = pv.canvas.getBoundingClientRect(), bar = document.querySelector('[data-modelbar]').getBoundingClientRect(); pv.padTop = Math.max(0, bar.bottom - c.top) + 12; pv.fit(b); pv.render(); }, { x0, y0, x1, y1 });
const tool = async (name) => { if (name === 'stair') { await page.click('[data-stair-ramp-tools] > summary'); await page.click('[data-stair-ramp-tools] [data-mtool="stair"]'); await page.waitForTimeout(300); return; }
   const b = await page.$('[data-mtool="' + name + '"]'); if (!(await b.isVisible())) await page.click('[data-res-tools] summary').catch(() => {}); await page.click('[data-mtool="' + name + '"]'); await page.waitForTimeout(150); };
const hud = () => page.evaluate(() => window.bimcraftPlan.view.overlay?.hud?.text || '');
const status = () => page.evaluate(() => document.querySelector('[data-status]')?.textContent || '');
const stairs = () => page.evaluate(() => window.bimcraftRes.state.stairs.map((s) => ({ guid: s.guid, kind: s.kind, parts: s.parts.length, n: s.layout?.n, treads: s.layout?.treads, going: s.layout?.tread, narrow: s.layout?.curved?.narrow, inner: s.layout?.curved?.inner, checks: s.layout?.checks, land: s.land })));
const saveText = () => page.evaluate(() => new TextDecoder().decode(window.bimcraftLive.editor.save()));
const undo = async () => { await page.click('[data-act="undo"]'); await settled(); await page.waitForTimeout(700); };
const redo = async () => { await page.click('[data-act="redo"]'); await settled(); await page.waitForTimeout(700); };
const drawCurved = async (a, b, c) => { await tool('stair'); await page.selectOption('[data-res-stkind]', 'curved'); await planClick(...a); await hover(...b); await planClick(...b); await hover(...c); await planClick(...c); await settled(); await page.waitForTimeout(900); };
const pickStair = async (i = 0) => { await page.evaluate((i) => { const A = window.bimcraftRes.api, st = window.bimcraftRes.state.stairs[i]; A.host.select([A.kb() + st.id]); }, i); await page.waitForTimeout(500); };
const rows = () => page.evaluate(() => ({ risers: document.querySelector('[data-mp-strisers]')?.textContent || '', going: document.querySelector('[data-mp-stgoing]')?.textContent || '', narrow: document.querySelector('[data-mp-stnarrow]')?.textContent || '', inner: document.querySelector('[data-mp-stinner]')?.textContent || '', checks: document.querySelector('[data-mp-stchecks]')?.textContent || '', kind: document.querySelector('[data-mp-stkind]')?.value || '' }));

try {
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); } catch (e) { /* none */ } });
  await page.reload({ waitUntil: 'networkidle' });
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Curved'); await page.fill('[data-new-levels]', '2'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await waitStatus(/^New building Curved/);
  await page.waitForSelector('[data-plan-wrap]:not([hidden])');
  await settled();
  await page.click('[data-model-layout="plan"]');
  await frame(-5000, -1500, 5000, 5000);

  console.log('== 1: Draw > Stair > Curved, three clicks');
  await tool('stair');
  await page.selectOption('[data-res-stkind]', 'curved');
  ok(/walk line/i.test(await page.evaluate(() => document.querySelector('[data-model-hint]')?.textContent || '')), 'the hint names the three clicks: ' + await page.evaluate(() => document.querySelector('[data-model-hint]')?.textContent));
  await planClick(3000, 0);
  await hover(0, 3000);
  ok(/walk line/i.test(await hud()), 'after the first click the cursor text asks for a point on the walk line: ' + await hud());
  await planClick(0, 3000);
  await hover(-3000, 0);
  ok(/risers/i.test(await hud()) || (await hud()).length > 0, 'before the third click the steps follow the pointer: ' + await hud());
  await shot('1-preview');
  await planClick(-3000, 0);
  await settled(); await page.waitForTimeout(900);
  let s = await stairs();
  ok(s.length === 1 && s[0].kind === 'curved' && s[0].parts >= 3, 'one curved stair, a flight and two handrails', s);
  ok(s[0].n === 16 && s[0].treads === 15 && near(s[0].going, Math.PI * 3000 / 15, 0.5), 'risers 16 (196.85 default), 15 treads, going on the walk line = arc / treads', s[0]);
  await shot('1-plan');
  await pickStair(0);
  let r = await rows();
  console.log('       properties: ' + JSON.stringify(r));
  ok(r.kind === 'curved' && /16/.test(r.risers) && /\d/.test(r.going) && /\d/.test(r.narrow) && near(parseFloat(r.inner), 2695.2, 40), 'Properties shows risers, going on the walk line, narrow end and inner radius 2695', r);
  await page.click('[data-model-layout="3d"]'); await page.waitForTimeout(3000); await shot('1-3d');
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(800);

  console.log('== 2: a tighter arc breaks the narrow end');
  await frame(-5000, -1500, 9000, 5000);
  await drawCurved([7600, 1000], [6500, 2100], [5400, 1000]);
  s = await stairs();
  ok(s.length === 2, 'a second curved stair, walk radius 1100', s.length + ' ' + await status());
  const tight = s.find((x) => x.checks && x.checks.narrow === false);
  ok(tight && tight.checks.tread === false, 'its narrow end and its going on the walk line are outside the labeled limits', s.map((x) => x.checks));
  await pickStair(1);
  r = await rows();
  ok(/narrow end/i.test(r.checks), 'Properties lists it in words: ' + r.checks);
  const dc = await page.evaluate(async () => {
    const DR = await import('/assets/apps/bimcraft/dev/design-read.js'), DC = await import('/assets/apps/bimcraft/dev/design-checks.js'), I = await import('/assets/apps/bimcraft/dev/i18n.js');
    const res = DC.runDesignChecks(DR.readDesignInput(window.bimcraftRes.api.ed(), { t: I.t }), {});
    return res.findings.filter((f) => f.kind === 'treadnarrow').map((f) => I.t('dc.f.treadnarrow.title', f.vars));
  });
  ok(dc.length === 1 && /narrow end/.test(dc[0]), 'Check design lists it in words: ' + dc.join('|'));
  await shot('2-tight');

  console.log('== landing, undo, redo');
  await pickStair(0);
  const land = await page.$('[data-mp-stland]');
  ok(!!land, 'Properties has Landing after risers for a curved stair');
  await land.fill('6'); await land.press('Enter'); await settled(); await page.waitForTimeout(900);
  s = await stairs();
  ok(s[0].land === 6 && s[0].parts >= 4, 'a landing after 6 risers adds a part', s[0]);
  await shot('3-landing');
  await undo();
  s = await stairs();
  ok(s[0].land === 0, 'undo takes the landing away', s[0]);
  await redo();
  s = await stairs();
  ok(s[0].land === 6, 'redo brings it back', s[0]);
  await undo(); await undo();
  s = await stairs();
  ok(s.length === 1, 'undo takes the tight stair away', s.length);
  await redo();

  console.log('== save, reopen, IFC');
  const text = await saveText();
  ok(/CURVED_RUN_STAIR/.test(text) && /IFCSTAIRFLIGHT\([^;]*\.CURVED\./.test(text), 'the saved IFC has a CURVED_RUN_STAIR and CURVED flights', (text.match(/IFCSTAIR\(/g) || []).length);
  const bytes = await page.evaluate(() => Array.from(window.bimcraftLive.editor.save()));
  await page.setInputFiles('[data-file]', { name: 'Curved.ifc', mimeType: 'application/x-step', buffer: Buffer.from(bytes) });
  const ask = await page.waitForSelector('dialog[open] button[value="discard"]', { timeout: 4000 }).catch(() => null);
  if (ask) await ask.click();
  await waitStatus(/^Opened Curved/, 120000);
  await settled(); await page.waitForTimeout(1200);
  s = await stairs();
  ok(s.length === 2 && s.every((x) => x.kind === 'curved') && s[0].n === 16, 'reopened: both curved stairs are there', s);
  await shot('4-reopened');
} catch (e) {
  fail++; console.log('  FAIL script: ' + e.message.split('\n')[0]);
  await shot('error');
} finally {
  ok(problems.length === 0, 'no console errors', problems.slice(0, 5));
  await browser.close();
}
console.log(`\n${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
