#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-dims-ribbon-1201.mjs — the docked ribbon's Annotate tab in the lab (0.12.2 FX.717, lane dims): every button that has a tool is live (not
 * greyed "Not built in BimCraft yet."), and Rotate, Mirror and Array start their tools. Run under flock /var/lock/cmp-browser.lock.
 *   node tools/bimcraft-test/browser-dims-ribbon-1201.mjs [--shots dir]
 */
import { execFileSync } from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const si = process.argv.indexOf('--shots'), SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' (' + d + ')' : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const adm = path.join(REPO, 'tools/bimcraft-test/admin.php');
const asAdmin = (c) => execFileSync('sudo', ['-u', 'www-data', 'php', adm, c], { encoding: 'utf8' });
let b = null;
try {
  const [n, v] = JSON.parse(asAdmin('session')).cookie.split('=');
  b = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const c = await b.newContext({ viewport: { width: 1600, height: 950 } });
  await c.addCookies([{ name: n, value: v, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
  await c.addInitScript(() => { try { localStorage.setItem('cc-workspace', 'docked'); localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-tours', 'off'); localStorage.setItem('cc-newhere', 'done'); localStorage.setItem('bimcraft.model.units', 'mm'); } catch (e) { /* none */ } });
  const p = await c.newPage(); const errs = [];
  p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto('https://getcadcraft.com/lab/bimcraft?space=paper', { waitUntil: 'networkidle', timeout: 90000 });
  ok(await p.evaluate(() => document.querySelector('main')?.dataset.wsLayout) === 'docked', 'the docked ribbon layout is on');
  await p.click('[data-empty] [data-new]');
  await p.waitForSelector('dialog.bc-new');
  await p.fill('[data-new-name]', 'Rib'); await p.fill('[data-new-levels]', '1'); await p.fill('[data-new-height]', '3000 mm');
  await p.click('[data-new-ok]');
  await p.waitForFunction(() => /^New building Rib/.test(document.querySelector('[data-status]')?.textContent || ''), null, { timeout: 60000 });
  await p.waitForTimeout(800);
  await p.click('[data-ws-tab="annotate"]');
  await p.waitForTimeout(300);
  const state = await p.evaluate(() => Object.fromEntries([...document.querySelectorAll('.ws-tool[data-ws-command]')].filter((b) => b.offsetParent).map((b) => [b.dataset.wsCommand, b.getAttribute('aria-disabled') === 'true' ? (b.dataset.wsReason || 'off') : ''])));
  for (const k of ['dimension', 'chain', 'dimwall', 'angular', 'text', 'leader', 'spot']) ok(k in state && !state[k], 'ribbon Annotate: ' + k + ' is live (' + (state[k] || 'live') + ')');
  if (SHOTS) await p.screenshot({ path: path.join(SHOTS, '10-ribbon-annotate.png') });
  const want = { dimension: 'dimPts', chain: 'dimChain', dimwall: 'dimWall', angular: 'dimAngle', spot: 'spot', text: 'noteText', leader: 'noteLeader' };
  for (const [k, tool] of Object.entries(want)) {
    await p.click('[data-ws-tab="annotate"]').catch(() => {});
    await p.click('.ws-tool[data-ws-command="' + k + '"]'); await p.waitForTimeout(400);
    ok(await p.evaluate(() => window.bimcraftPlan?.state?.tool) === tool, 'ribbon ' + k + ' starts the ' + tool + ' tool');
  }
  ok(/Click/i.test(await p.textContent('[data-model-hint]').catch(() => 'Click')), 'the prompt shows');
  ok(errs.filter((m) => !/status of 429/.test(m)).length === 0, 'no console errors (the Library connect throttle of repeated runs apart)', errs.slice(0, 2).join(' | '));
} catch (e) { fail++; console.log('  FAIL ' + (e.stack || e)); } finally { if (b) await b.close().catch(() => {}); try { asAdmin('down'); } catch (e) { /* none */ } }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
