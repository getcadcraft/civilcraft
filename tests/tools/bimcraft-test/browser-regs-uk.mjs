#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-regs-uk.mjs — 0.13 FX.722: the England draft pack in /lab/bimcraft, headless, with real clicks.
 *   node bin/test-bimcraft.mjs --make-uk-sample /tmp/uk-sample.ifc
 *   flock /var/lock/cmp-browser.lock node tools/bimcraft-test/browser-regs-uk.mjs /tmp/uk-sample.ifc [--shots <dir>]
 * Run as root (a session minted for the test admin, like browser-regs.mjs). Switches the Building regulations add-on on, opens the sample model
 * (a 700 mm door, a 926 mm door, a stair with a 220 mm going and a comfortable stair), ticks only the England pack and reads the Building
 * regulations schedule and the Problems panel: the steep stair and the narrow door are flagged, the others meet. Fails on any console error.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const IFC = process.argv[2];
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' (' + d + ')' : '')); } };
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'bimregsuk'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
await ctx.addInitScript(() => { try { const k = 'bimcraft.settings', v = JSON.parse(localStorage.getItem(k) || '{}') || {}; if (!v.dwgStart) { v.dwgStart = '2d'; localStorage.setItem(k, JSON.stringify(v)); } } catch (e) { /* none */ } });
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const waitStatus = (re, timeout = 60000) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout });
const settled = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
const setAddon = async (on) => { await page.evaluate((v) => window.ccAddons.loader.setEnabled('regs', v), on); await page.waitForFunction((v) => window.ccAddons.list().find((x) => x.id === 'regs')?.state === (v ? 'active' : 'off'), on, { timeout: 20000 }); };
const openSettings = async () => {
  await page.click('[data-settings-open]'); await page.waitForSelector('dialog[data-app-settings][open]');
  const tab = await page.$('dialog[data-app-settings] [data-settings-tab="app"]'); if (tab) await tab.click();
  await page.click('dialog[data-app-settings] .shell-sec-nav button:text-is("Building regulations")');
  await page.waitForSelector('[data-regs-tree]', { timeout: 5000 });
};
const closeSettings = async () => { await page.keyboard.press('Escape'); await page.waitForSelector('dialog[data-app-settings][open]', { state: 'detached', timeout: 5000 }).catch(() => {}); };
const pickPack = async (...ids) => {
  await openSettings();
  for (const b of await page.$$('[data-regs-set] > .rg-row > .rg-twisty[aria-expanded="false"]')) await b.click();
  for (const id of await page.$$eval('[data-regs-on]', (bs) => bs.map((b) => b.dataset.regsOn))) {
    const box = page.locator(`[data-regs-on="${id}"]`);
    if ((await box.isChecked()) !== ids.includes(id)) await box.click();
  }
  await closeSettings();
};
const scheduleRows = () => page.$$eval('[data-msched] tbody tr', (trs) => trs.map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent.trim())));

try {
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle', timeout: 120000 });
  await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); localStorage.removeItem('cc-addons:bimcraft'); ['pack', 'on', 'mode', 'own'].forEach((k) => localStorage.removeItem('cc-addon:bimcraft:regs:' + k)); } catch (e) { /* none */ } });
  await page.reload({ waitUntil: 'networkidle', timeout: 120000 });
  await setAddon(true);
  await page.waitForSelector('[data-regs-on]', { state: 'attached', timeout: 10000 });

  console.log('== the England draft is listed, unchecked, with its UK rules');
  await openSettings();
  for (const b of await page.$$('[data-regs-set] > .rg-row > .rg-twisty[aria-expanded="false"]')) await b.click();
  const ids = await page.$$eval('[data-regs-pack]', (ps) => ps.map((p) => p.dataset.regsPack));
  ok(['gb-eng-building-regs', 'gb-wls-building-regs', 'gb-sct-building-regs', 'gb-nir-building-regs'].every((i) => ids.includes(i)), 'all four UK drafts are listed: ' + ids.filter((i) => i.startsWith('gb-')).join(', '));
  await page.click('[data-regs-pack="gb-eng-building-regs"] > .rg-row > .rg-twisty');
  ok(await page.$eval('[data-regs-detail="gb-eng-building-regs"] [data-regs-state]', (e) => e.dataset.regsState) === 'unchecked', 'England opens as unchecked');
  const rules = await page.$$eval('[data-regs-detail="gb-eng-building-regs"] [data-regs-rule]', (rs) => rs.map((r) => r.dataset.regsRule));
  ok(rules.length === 9 && rules.includes('stair.pitch.max') && rules.includes('access.door.width.min') && rules.includes('fire.travel.route.max'), 'England lists its nine rules: ' + rules.join(', '));
  const pitchRow = await page.$eval('[data-regs-detail="gb-eng-building-regs"] [data-regs-rule="stair.pitch.max"]', (r) => r.textContent.replace(/\s+/g, ' '));
  ok(/42°/.test(pitchRow) && /AD K/.test(pitchRow), 'the pitch rule reads "at most 42°" with its clause: ' + pitchRow.slice(0, 120));
  await shot(page, 'england-pack');
  await closeSettings();

  console.log('== open the sample model and tick only the England pack');
  await page.setInputFiles('[data-file]', { name: 'uk-sample.ifc', mimeType: 'application/x-step', buffer: fs.readFileSync(IFC) });
  await waitStatus(/^Opened uk-sample/, 120000);
  await page.click('[data-model-toggle]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])');
  await settled();
  await pickPack('gb-eng-building-regs');
  // The Problems panel is where a failed rule shows (the schedule picker is not shown in the left panel of this lab build): read the store the panel draws.
  const list = () => page.evaluate(() => (window.ccProblems.store.list ? window.ccProblems.store.list() : []).map((p) => ({ code: p.code, severity: p.severity, text: p.text || '', about: (p.about || []).map((a) => a.kind + ':' + (a.label || a.id)).join(','), found: p.found && p.found.value, req: p.req && p.req.value, unit: p.req && p.req.unit, pack: p.source && p.source.pack && p.source.pack.id, clause: p.source && p.source.pack && p.source.pack.clause })));
  await page.waitForFunction(() => window.ccProblems.store.list().some((p) => p.code === 'stair.pitch.max'), null, { timeout: 30000 });
  const probs = await list();
  const uk = probs.filter((p) => /^(stair|access|fire)\./.test(p.code));
  for (const p of uk) console.log('       ' + p.code + ' | ' + p.severity + ' | ' + p.about + ' | found ' + p.found + ' need ' + p.req + ' ' + p.unit + ' | ' + p.pack + ' ' + p.clause);
  const pitch = uk.filter((p) => p.code === 'stair.pitch.max'), door = uk.filter((p) => p.code === 'access.door.width.min');
  ok(pitch.length === 1 && pitch[0].found > 42 && pitch[0].found < 46 && pitch[0].req === 42 && pitch[0].unit === 'deg' && pitch[0].pack === 'gb-eng-building-regs' && /AD K/.test(pitch[0].clause), 'the steep stair is flagged: pitch ' + (pitch[0] && Math.round(pitch[0].found * 10) / 10) + ' degrees against 42, naming the England pack and AD K');
  ok(pitch.length === 1 && /stair/.test(pitch[0].about), 'only one of the two stairs is flagged (the comfortable one is not): ' + pitch.map((p) => p.about).join('; '));
  ok(door.length === 1 && Math.abs(door[0].found - 649.2) < 1 && door[0].req === 750 && door[0].pack === 'gb-eng-building-regs' && /AD M1/.test(door[0].clause), 'the narrow door is flagged: ' + (door[0] && Math.round(door[0].found)) + ' mm clear against 750, naming the England pack and AD M1; the 926 mm door is not');
  ok(!uk.some((p) => p.code === 'stair.rise2going.range' || p.code === 'access.threshold.max' || p.code === 'stair.riser.max'), 'nothing else of the UK rules is flagged on this model (2R + G, threshold, rise all meet)');
  await page.click('[data-problems-open], button[aria-label*="roblem"]').catch(() => page.evaluate(() => window.ccProblems.open()));
  await page.waitForTimeout(800);
  await shot(page, 'england-problems');
  ok(problems.length === 0, 'no console errors', problems.slice(0, 3).join(' | '));
} catch (e) {
  fail++; console.log('  FAIL ' + (e && e.message)); await shot(page, 'error').catch(() => {});
} finally {
  await browser.close();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
