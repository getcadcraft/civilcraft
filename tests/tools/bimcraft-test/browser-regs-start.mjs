// lane: browser
// time-limit: 300
// gpu-with: public_html/assets/apps/bimcraft/dev/addons/regs/packs/gb-eng-building-regs.json
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-regs-start.mjs — MW.1084 in the lab: a new railing and a new ramp start from the figures of the ticked regulation packs.
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw1084 --lab --timeout 600 -- tools/bimcraft-test/browser-regs-start.mjs
 * Steps (brief acceptance 1 to 6): no pack = the built-in start; the made-up pack (fixtures/regs-start-sample.json) = guard 1100, gap <= 100,
 * From line, placed guard 1100; wheelchair ramp 1:20, landing 1500, width 1200, Your own, passes; driveway as before; England alone = its
 * gradient only, no From line on the railing; two packs = the flatter; a typed slope stays; unticked = built-in again; placed elements unchanged.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' (' + d + ')' : '')); } };
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch (e) { /* none */ } });
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const waitStatus = (re, timeout = 60000) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout });
const settled = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
const at = async (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
const planClick = async (x, y) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 2 }); await page.mouse.click(px, py); };
const frame = (x0, y0, x1, y1) => page.evaluate((b) => { const pv = window.bimcraftPlan.view, c = pv.canvas.getBoundingClientRect(), bar = document.querySelector('[data-modelbar]').getBoundingClientRect(); pv.padTop = Math.max(0, bar.bottom - c.top) + 12; pv.fit(b); pv.render(); }, { x0, y0, x1, y1 });
const setAddon = async (on) => { await page.evaluate((v) => window.ccAddons.loader.setEnabled('regs', v), on); await page.waitForFunction((v) => window.ccAddons.list().find((x) => x.id === 'regs')?.state === (v ? 'active' : 'off'), on, { timeout: 15000 }); };
const openSettings = async () => {
  await page.click('[data-settings-open]'); await page.waitForSelector('dialog[data-app-settings][open]');
  const tab = await page.$('dialog[data-app-settings] [data-settings-tab="app"]'); if (tab) await tab.click();
  await page.click('dialog[data-app-settings] .shell-sec-nav button:text-is("Building regulations")');
  await page.waitForSelector('[data-addon-settings]:has([data-regs-tree]):not(.shell-sec-off)', { timeout: 5000 });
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
const railTool = async () => { await page.click('[data-res-tools] > summary'); await page.click('[data-mtool="railing"]'); await page.waitForTimeout(200); };
const rampTool = async () => { await page.click('[data-stair-ramp-tools] summary'); await page.click('[data-mtool="ramp"]'); await page.waitForTimeout(200); };
const rail = () => page.evaluate(() => { const r = window.bimcraftRes.state.rail, f = document.querySelector('[data-res-rail-from]'); return { height: r.height, gap: r.gap, kind: r.kind, input: document.querySelector('[data-res-rlheight]').value, from: f && !f.hidden ? f.textContent : '' }; });
const ramp = () => page.evaluate(() => { const r = window.bimcraftFloors.state.ramp, f = document.querySelector('[data-ramp-from]'); return { slope: r.slope, width: r.width, ruleSet: r.ruleSet, landing: r.landing, kind: r.kind, input: document.querySelector('[data-ramp-slope]').value, rules: document.querySelector('[data-ramp-rules]').value, from: f && !f.hidden ? f.textContent : '' }; });
const placedRamps = () => page.evaluate(() => window.bimcraftFloors.state.ramps.map((r) => ({ id: r.id, kind: r.kind, ruleSet: r.ruleSet, own: r.own, width: Math.round(r.width), slope: r.slope, landing: Math.round(r.landing || 0) })));
const placedRails = () => page.evaluate(() => window.bimcraftRes.state.rails.map((r) => ({ height: Math.round(r.height), gap: r.gap ? Math.round(r.gap) : 0 })));
const stairRamp = async (fn) => { await fn(); };
void stairRamp;
const sample = fs.readFileSync(path.join(REPO, 'tools/bimcraft-test/fixtures/regs-start-sample.json'));
const BUILT_H = 36 * 25.4;

try {
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle', timeout: 120000 });
  await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); localStorage.removeItem('cc-addons:bimcraft'); ['pack', 'on', 'mode', 'own'].forEach((k) => localStorage.removeItem('cc-addon:bimcraft:regs:' + k)); localStorage.removeItem('cc-regs:library'); } catch (e) { /* none */ } });
  await page.reload({ waitUntil: 'networkidle', timeout: 120000 });
  await page.click('[data-empty] [data-new]'); await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Start1084'); await page.fill('[data-new-levels]', '2'); await page.fill('[data-new-height]', '3000 mm'); await page.click('[data-new-ok]');
  await waitStatus(/^New building Start1084/); await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(300);
  await frame(-2500, -3000, 16500, 6500);
  const kb = await page.evaluate(() => window.bimcraftRes.api.kb());

  console.log('== 1. no pack: the tools start as built in');
  await railTool();
  let r0 = await rail();
  ok(Math.abs(r0.height - BUILT_H) < 0.01 && !r0.gap && r0.from === '', 'Railing: height 36 in (' + r0.input + '), no gap set, no From line', JSON.stringify(r0));
  await rampTool();
  let p0 = await ramp();
  ok(p0.slope === 12 && p0.input === '1:12' && p0.ruleSet === 'us' && Math.abs(p0.width - 48 * 25.4) < 0.01 && p0.from === '', 'Ramp: 1:12, rule set us, width 48 in, no From line', JSON.stringify(p0));
  const baseline = { r0, p0 };

  console.log('== 2. the sample pack ticked');
  await setAddon(true);
  await page.waitForSelector('[data-regs-on]', { state: 'attached', timeout: 10000 });
  await openSettings();
  await page.setInputFiles('[data-regs-upload]', { name: 'start.json', mimeType: 'application/json', buffer: sample });
  await page.waitForSelector('[data-regs-pack="us-sample-start-values"]');
  ok(/Added and ticked/.test(await page.textContent('[data-regs-upload-msg]')), 'the made-up pack is added and ticked');
  await closeSettings();
  await pickPack('us-sample-start-values');
  await railTool();
  let r1 = await rail();
  ok(r1.height === 1100 && r1.gap > 0 && r1.gap <= 100 && /^From: .*Sample: tool start values/.test(r1.from), 'Railing starts at 1100 mm, gap ' + r1.gap + ', with a From line', JSON.stringify(r1));
  for (const [x, y] of [[1000, 4500], [3000, 4500]]) await planClick(x, y);
  await page.keyboard.press('Enter'); await settled();
  let rails = await placedRails();
  ok(rails.length === 1 && rails[0].height === 1100 && rails[0].gap === 100, 'the placed guard measures 1100 with its gap 100', JSON.stringify(rails));
  await rampTool();
  let p1 = await ramp();
  ok(p1.slope === 20 && p1.input === '1:20' && p1.rules === 'own' && p1.width === 1200 && p1.landing === 1500 && /^From: /.test(p1.from), 'Ramp starts 1:20, Your own, width 1200, landing 1500, From line', JSON.stringify(p1));
  await page.selectOption('[data-ramp-top]', 'rise'); await page.fill('[data-ramp-rise]', '600'); await page.press('[data-ramp-rise]', 'Enter');
  await planClick(0, 0); await planClick(12000, 0); await settled();
  let ramps = await placedRamps();
  ok(ramps.length === 1 && ramps[0].ruleSet === 'own' && ramps[0].own?.landing === 1500 && ramps[0].own?.width === 1200 && ramps[0].width === 1200 && ramps[0].slope === 20, 'the placed ramp is Your own: slope 20, width 1200, landing 1500', JSON.stringify(ramps));
  await page.evaluate((k) => window.bimcraftRes.api.host.select([k]), kb + ramps[0].id);
  await page.waitForSelector('[data-mp-rpverdict]');
  ok((await page.getAttribute('[data-mp-rpverdict]', 'data-mp-rpverdict')) === 'pass', 'its checks pass against those figures', await page.textContent('[data-mp-rpverdict]'));
  await rampTool();
  await page.selectOption('[data-ramp-kind]', 'driveway');
  let pd = await ramp();
  ok(pd.slope === 8 && pd.from === '' && pd.width !== 1200, 'a driveway ramp starts as before (1:8, no From line)', JSON.stringify(pd));
  await page.selectOption('[data-ramp-kind]', 'wheelchair');
  ok((await ramp()).slope === 20, 'back to wheelchair: 1:20 again');

  console.log('== 3. England alone');
  await pickPack('gb-eng-building-regs');
  const gbPct = JSON.parse(fs.readFileSync(path.join(REPO, 'public_html/assets/apps/bimcraft/dev/addons/regs/packs/gb-eng-building-regs.json'), 'utf8')).rules.find((x) => x.id === 'access.ramp.gradient.max').value;
  const gbRun = Math.round(10000 / gbPct) / 100;
  await railTool();
  let r2 = await rail();
  ok(Math.abs(r2.height - BUILT_H) < 0.01 && !r2.gap && r2.from === '', 'England: the railing starts as built in, no From line', JSON.stringify(r2));
  await rampTool();
  let p2 = await ramp();
  ok(p2.slope === gbRun && p2.input === '1:' + gbRun && /^From: /.test(p2.from) && Math.abs(p2.width - 48 * 25.4) < 0.01, 'England: the ramp starts at its gradient 1:' + gbRun + ', width back to built in, From line', JSON.stringify(p2));

  console.log('== 4. two packs; a typed slope stays');
  await pickPack('gb-eng-building-regs', 'us-sample-start-values');
  await rampTool();
  ok((await ramp()).slope === 20, 'two packs ticked: the flatter gradient (1:20) is used');
  await page.fill('[data-ramp-slope]', '1:15'); await page.press('[data-ramp-slope]', 'Enter');
  ok((await ramp()).slope === 15, 'typed 1:15');
  await pickPack('gb-eng-building-regs');
  let p3 = await ramp();
  ok(p3.slope === 15, 'another pack ticked: the typed slope stays', JSON.stringify(p3));

  console.log('== 5. every pack unticked');
  await pickPack();
  await railTool();
  let r3 = await rail();
  ok(Math.abs(r3.height - BUILT_H) < 0.01 && !r3.gap && r3.from === '', 'Railing back to the built-in start', JSON.stringify(r3));
  await rampTool();
  let p4 = await ramp();
  ok(p4.slope === 15 && p4.ruleSet === 'us' && Math.abs(p4.width - 48 * 25.4) < 0.01 && p4.from === '', 'Ramp: built-in rule set and width; the typed 1:15 is still the person\'s', JSON.stringify(p4));
  ok(JSON.stringify((await placedRails())) === JSON.stringify(rails) && JSON.stringify(await placedRamps()) === JSON.stringify(ramps), 'nothing already placed changed at any step');
  ok(baseline.r0.height === r3.height && baseline.p0.width === p4.width, 'built-in numbers equal the ones before any pack');
} catch (e) { fail++; console.log('  FAIL exception: ' + e.message); }
console.log(problems.length ? 'problems:\n  ' + problems.join('\n  ') : 'no console errors');
if (problems.length) fail++;
await browser.close();
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
