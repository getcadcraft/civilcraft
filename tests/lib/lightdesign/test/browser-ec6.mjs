#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-ec6.mjs — 0.12 EC.6 in the real page: emergency lighting by kind and outdoor work areas in the Interior lighting design add-on, /lab/cadcraft (and any
 * other host with --apps). Run as root, alone, under the browser lock:
 *   flock /var/lock/cadcraft-browser.lock nice -n 10 timeout 600 node lib/lightdesign/test/browser-ec6.mjs [--shots dir] [--apps cadcraft,civilcraft]
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const BASE = 'https://getcadcraft.com';
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const SHOTS = opt('--shots', path.join(ROOT, 'tmp/shots/lightdesign-ec6'));
fs.mkdirSync(SHOTS, { recursive: true });

let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra !== '' ? ' — ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 500) : '')); } };
const admin = (cmd) => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', 'tools/addons-test/admin.php', cmd], { cwd: ROOT }).toString());

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, serviceWorkers: 'block', acceptDownloads: true });
const SESSION = admin('session');
const [cname, cvalue] = SESSION.cookie.split('=');
await ctx.addCookies([{ name: cname, value: cvalue, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch { /* */ } });
const problems = [];
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const ld = (k) => `[data-ld="${k}"]`;
const set = async (k, v) => { await page.fill(ld(k), String(v)); await page.keyboard.press('Tab'); await page.waitForTimeout(80); };
const closeDialogs = () => page.evaluate(() => { for (const d of document.querySelectorAll('dialog[open].shell-fit')) { try { d.close(); } catch { /* */ } } for (const e of document.querySelectorAll('.nh-offer, .tour-toast')) { try { e.hidePopover(); } catch { /* */ } e.remove(); } });
const enable = async (app) => {
  await page.goto(BASE + '/lab/' + app, { waitUntil: 'domcontentloaded' });
  await page.evaluate((a) => { for (const k of Object.keys(localStorage)) if (k.startsWith('cc-addon:' + a + ':lightdesign:')) localStorage.removeItem(k); }, app);
  await page.goto(BASE + '/lab/' + app, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.ccAddons, null, { timeout: 30000 });
  await page.waitForFunction(() => window.ccAddons.list().some((a) => a.id === 'lightdesign' && a.state !== 'loading'), null, { timeout: 20000 }).catch(() => {});
  await page.evaluate(() => window.ccAddons.loader.setEnabled('lightdesign', true));
  await page.waitForFunction(() => window.ccAddons.list().find((a) => a.id === 'lightdesign')?.state === 'active', null, { timeout: 20000 });
  for (let k = 0; k < 20 && !(await page.isVisible('[data-ld-root]').catch(() => false)); k++) {
    await page.evaluate(() => { const b = [...document.querySelectorAll('button.bc-rtab, [role=tab], button')].find((x) => /^\s*Lighting design\s*$/.test(x.textContent || '') && x.offsetParent); if (b) b.click(); });
    await page.waitForTimeout(600);
    if (!(await page.isVisible('[data-ld-root]').catch(() => false))) { const head = page.locator('[data-af="closed"]', { hasText: 'Lighting design' }); if (await head.count()) await head.first().click().catch(() => {}); }
  }
};
const texts = (sel) => page.$$eval(sel, (r) => r.map((x) => x.textContent));
const keys = (sel, attr) => page.$$eval(sel, (r, a) => r.map((x) => x.getAttribute(a)), attr);

const run = async (app) => {
  console.log('\n' + app);
  const t0 = Date.now();
  await enable(app);
  await closeDialogs();
  ok(await page.isVisible('[data-ld-root]'), 'the lighting design panel is open');

  // ---------------------------------------------------------------- emergency lighting by kind, in a 6 × 4 m room
  await page.fill(ld('outline'), '0, 0\n6000, 0\n6000, 4000\n0, 4000'); await page.keyboard.press('Tab');
  await page.click('[data-ld-mode="grid"]');
  await set('nx', 3); await set('ny', 2);
  await page.check(ld('emOn'));
  await page.waitForSelector('[data-ld-em-req]');
  const kinds = await texts('[data-ld-em-req] [data-ld-em-kind]');
  ok(kinds.length === 3 && kinds.every((r) => /EN 1838, 4\.[234]/.test(r) && /Not checked against the standard/.test(r)), 'the three kinds are listed with standard, clause, where read and the not-checked tag', kinds);
  ok(/1 lx on the center line, 0\.5 lx over the central half/.test(kinds[0]) && /0\.5 lx on the floor, a 500 mm border/.test(kinds[1]) && /10 % of the task's own lux and at least 15 lx/.test(kinds[2]), 'each row says what it asks for', kinds);
  ok(/not checked against the standard/.test(await page.textContent('[data-ld-em-note]')) && /engineer/.test(await page.textContent('[data-ld-em-note]')), 'the note under them says the values were not checked');
  await set('emEvery', 1);
  await page.fill(ld('emRoute'), '500, 2000\n5500, 2000'); await page.keyboard.press('Tab');
  await set('emRouteWidth', 2000);
  await page.fill(ld('emTasks'), '2000, 1000, 4000, 3000, 500'); await page.keyboard.press('Tab');
  await page.click(ld('calc'));
  await page.waitForSelector('[data-ld-emres]', { timeout: 60000 });
  const em = await texts('[data-ld-emres] tr');
  ok(em.some((r) => /Route central band, lowest \/ highest\d/.test(r)) && em.some((r) => /High-risk task area 1 \(needs 50\.0 lx\)/.test(r)), 'the result lists the central band and the task area with the 50 lx it needs', em);
  const ek = await keys('[data-ld-emcheck]', 'data-ld-emcheck');
  ok(['e.route.min', 'e.route.ratio', 'e.band.min', 'e.open.min', 'e.open.ratio', 'e.task.min', 'e.task.ratio'].every((k) => ek.some((x) => x.startsWith(k + ':'))), 'every check by kind is on the page', ek);
  const same = await page.evaluate(() => { const e = window.ccLightDesign.result.result.emergency, row = [...document.querySelectorAll('[data-ld-emres] tr')].find((r) => /High-risk/.test(r.textContent)).textContent; return { page: row, min: e.tasks[0].min.toFixed(2), max: e.tasks[0].max.toFixed(2), band: e.band.min, pts: e.band.points.length }; });
  ok(same.page.includes(same.min + ' / ' + same.max + ' lx') && same.band > 0 && same.pts >= 20, 'the page prints the engine\'s own task-area figures', same);
  // at 2 % output the task area cannot reach 50 lx
  await set('emShare', 2);
  await page.click(ld('calc'));
  await page.waitForSelector('[data-ld-emres]', { timeout: 60000 });
  ok((await keys('[data-ld-emcheck]', 'data-ld-emcheck')).includes('e.task.min:fail'), 'at 2 % output the high-risk task area fails');
  await page.locator('[data-ld-em-req]').scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(SHOTS, app + '-emergency.png') });

  // ---------------------------------------------------------------- an outdoor work area: a 30 × 20 m parking lot
  await page.uncheck(ld('emOn'));
  await page.fill(ld('outline'), '0, 0\n30000, 0\n30000, 20000\n0, 20000'); await page.keyboard.press('Tab');
  await page.check(ld('outdoor'));
  await page.waitForSelector(ld('owArea'));
  ok(await page.$(ld('preset')) === null, 'outdoors the room presets give way to outdoor work areas');
  const areas = await page.$$eval('[data-ld="owArea"] option', (o) => o.map((x) => x.value));
  ok(areas.length === 21 && areas.includes('5.9.2') && areas.includes('5.3.1'), '20 outdoor work-area rows and Type my own', areas.length);
  await page.selectOption(ld('owArea'), '5.9.2');
  await page.waitForSelector('[data-ld-ow-cite]');
  const filled = { em: await page.inputValue(ld('em')), uo: await page.inputValue(ld('uo')), grl: await page.inputValue(ld('owGrl')), ra: await page.inputValue(ld('ra')) };
  ok(filled.em === '10' && filled.uo === '0.25' && filled.grl === '50' && filled.ra === '20', 'picking medium-traffic parking fills 10 lx, 0.25, glare rating 50, Ra 20', filled);
  const cite = await page.textContent('[data-ld-ow-cite]');
  ok(/EN 12464-2, Table 5\.9, ref\. 5\.9\.2/.test(cite) && /licht\.wissen 13/.test(cite) && /Not checked against the standard/.test(cite), 'the row says its table, where it was read and that it was not checked', cite);
  ok(/not checked against the standard/.test(await page.textContent('[data-ld-ow-note]')), 'and so does the note');
  await page.selectOption(ld('owZone'), 'E3');
  await page.waitForSelector(ld('owEv'));
  const z = { ev: await page.inputValue(ld('owEv')), i: await page.inputValue(ld('owInt')), ulr: await page.inputValue(ld('owUlr')) };
  ok(z.ev === '10' && z.i === '10000' && z.ulr === '5', 'a suburban zone before the curfew: 10 lx, 10000 cd, 5 % upward', z);
  await page.selectOption(ld('owCurfew'), 'post');
  await page.waitForTimeout(200);
  ok((await page.inputValue(ld('owEv'))) === '2' && (await page.inputValue(ld('owInt'))) === '1000', 'after the curfew: 2 lx, 1000 cd');
  ok(/GN01:2011, Table 2/.test(await page.textContent('[data-ld-ow-zonecite]')) && /not EN 12464-2/.test(await page.textContent('[data-ld-ow-zonecite]')), 'the zone limits say they are a guidance note, not the standard');
  await page.click('[data-ld-mode="grid"]');
  await set('nx', 3); await set('ny', 2);
  await page.click(ld('calc'));
  await page.waitForSelector('[data-ld-ow]', { timeout: 60000 });
  const ow = await texts('[data-ld-ow] tr');
  const gr = Number((ow.find((r) => /Glare rating, highest/.test(r)) || '').match(/highest(\d+\.\d)/)?.[1]);
  ok(gr > 10 && gr < 90, 'the glare rating is on the page, on the 10 to 90 scale', ow[0]);
  const eng = await page.evaluate(() => { const w = window.ccLightDesign.result.result.outdoorWork; return { gr: w.gr.gr, ev: w.spill.evMax, i: w.spill.iMax, ulr: w.ulr, n: w.gr.observers, em: window.ccLightDesign.result.result.em }; });
  ok(Math.abs(eng.gr - gr) < 0.051 && ow.some((r) => r.includes(eng.ev.toFixed(2) + ' lx')) && ow.some((r) => r.includes(Math.round(eng.i) + ' cd')) && ow.some((r) => /Upward light.*0\.0 %/.test(r)), 'the page prints the engine\'s figures: glare rating, vertical lux and intensity at the boundary, upward light', { eng, ow });
  const ck = await keys('[data-ld-owcheck]', 'data-ld-owcheck');
  ok(['ow.gr', 'ow.ra', 'ow.ev', 'ow.int', 'ow.ulr'].every((k) => ck.some((x) => x.startsWith(k + ':'))) && ck.includes('ow.ulr:ok') && ck.includes('ow.ra:ok'), 'glare, Ra and the three boundary limits are checked', ck);
  const main = await keys('[data-ld-check]', 'data-ld-check');
  ok(main.some((x) => x.startsWith('em:')) && main.some((x) => x.startsWith('uo:')), 'mean lux and uniformity are checked against the row', main);
  ok(/CIE 112 itself was not read/.test(await page.textContent('[data-ld-root]')) && /not an approval or a certificate/.test(await page.textContent('[data-ld-root]')), 'the notes say what was not read and that it is an aid');
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.click(ld('report'))]);
  const f = path.join(SHOTS, app + '-' + dl.suggestedFilename()); await dl.saveAs(f);
  const html = fs.readFileSync(f, 'utf8');
  ok(/Glare and light past the boundary/.test(html) && /Glare rating, highest/.test(html) && /Not checked against the standard/.test(html) && !/ow\.r\.|chk\.ow/.test(html), 'the report page carries the outdoor block in words');
  await page.locator('[data-ld-ow]').scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(SHOTS, app + '-outdoor-result.png') });
  await page.locator(ld('owArea')).scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(SHOTS, app + '-outdoor-inputs.png') });
  // back indoors: the outdoor block goes away
  await page.uncheck(ld('outdoor'));
  await page.waitForSelector(ld('preset'));
  ok(await page.$(ld('owArea')) === null, 'unticking Outdoors brings the room presets back');
  console.log('       (' + app + ': ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s)');
};

try {
  for (const a of opt('--apps', 'cadcraft').split(',')) await run(a);
} catch (e) {
  fail++;
  console.log('  FAIL ' + (e.stack || e));
  await page.screenshot({ path: path.join(SHOTS, 'ec6-error.png') }).catch(() => {});
}
const real = problems.filter((p) => !/favicon|ERR_ABORTED/.test(p));
ok(!real.length, 'no console errors', real.slice(0, 5).join(' | '));
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
