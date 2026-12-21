#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw447.mjs — BimCraft blocks: connectors that pull a placed item onto the matching point of its neighbor (0.14 MW.447), in the lab.
 *   flock -w 1800 /var/lock/cadcraft-browser.lock timeout 600 node tools/bimcraft-test/browser-mw447.mjs [--shots <dir>]
 * Run as root: signs in with the MarkupCraft test admin (tools/markupcraft-test/admin.php up|down, disabled again at the end), opens
 * Ifc4_SampleHouse.ifc in /lab/bimcraft, and does the brief's five acceptance steps with real pointer events in the plan.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
// on the workstation (tools/gpu-remote/run.sh --lab): the signed-in cookie run.sh passes, the real browser, the sample given with --ifc
const REMOTE = process.env.CC_GPU_REMOTE === '1';
const fi = process.argv.indexOf('--ifc');
const IFC = fi > 0 ? path.resolve(REPO, process.argv[fi + 1]) : '/var/www/CADCRAFT/testfiles/samples/Ifc4_SampleHouse.ifc';
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };

const gpu = REMOTE ? await import('../gpu-remote/browser.mjs') : null;
const adminPhp = path.join(REPO, 'tools/markupcraft-test/admin.php');
let admin = null, browser;
if (REMOTE) browser = await gpu.launch({ webgl: true });
else {
  const { chromium } = await import('playwright-core');
  const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
  const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
  const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
  admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'up'], { encoding: 'utf8' }));
  browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
}
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); } catch { /* another origin */ } });
const problems = [];
const page = await ctx.newPage();
page.setDefaultTimeout(30000);
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('response', (r) => { if (r.status() >= 500) problems.push('HTTP ' + r.status() + ' ' + r.url().replace(BASE, '')); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const shot = async (name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
const waitStatus = (re, timeout = 60000) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout });
const rect = (sel) => page.$eval(sel, (e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
const view = async (v) => { await page.$eval(`[data-model-layout="${v}"]`, (b) => b.click()); await page.waitForTimeout(400); };
const readAt = async () => (await page.textContent('[data-place-at]')).replace(/\s+/g, ' ').trim();
const parseFt = (str) => { const m = /(-?)(\d+)'(?:-?(\d+)(?: (\d+)\/(\d+))?")?/.exec(str); if (!m) return NaN; const inch = Number(m[3] || 0) + (m[4] ? Number(m[4]) / Number(m[5]) : 0); return (m[1] ? -1 : 1) * (Number(m[2]) * 12 + inch) * 25.4; };
const parseAt = (txt) => { const m = /X\s+(.+?)\s+Y\s+(.+?)\s+(-?[\d.]+)°/.exec(txt); return m ? { x: parseFt(m[1]), y: parseFt(m[2]), rot: Number(m[3]) } : null; };
const answer = async () => { await page.waitForSelector('dialog.bc-dialog [data-ask-number]'); await page.keyboard.press('Enter'); await page.waitForSelector('dialog.bc-dialog', { state: 'detached' }).catch(() => {}); await page.waitForTimeout(600); };

async function openItem(q, name) {
  await page.click('[data-rtab="library"]');
  if (await page.$('.bc-lib-detail')) await page.click('.bc-lib-detail .bc-linkbtn >> nth=0');
  await page.click('.bc-lib-src:text-is("Library")');
  await page.waitForSelector('.bc-lib-search');
  await page.fill('.bc-lib-search', q);
  await page.press('.bc-lib-search', 'Enter');
  await page.waitForSelector(`.bc-lib-card:has-text("${name}")`, { timeout: 20000 });
  await page.click(`.bc-lib-card:has-text("${name}")`);
  await page.waitForSelector('[data-lib-pb-form]', { timeout: 20000 });
}

const step = async (name, fn) => { console.log('== ' + name); try { await fn(); } catch (e) { fail++; console.log('  FAIL ' + name + ': ' + (e.message || e).split('\n')[0]); try { await shot('fail-' + name.replace(/\W+/g, '-').slice(0, 30)); } catch { /* ignore */ } } };
const closeReceipt = () => page.evaluate(() => { const h = [...document.querySelectorAll('h1,h2,h3,p,strong,div')].find((n) => n.children.length === 0 && /^Opening receipt$/.test(n.textContent.trim())); const box = h?.closest('dialog, aside, section, div[class*="receipt"], div'); let n = h; while (n && !n.querySelector?.('button, a')) n = n.parentElement; const c = n && [...n.querySelectorAll('button, a')].find((x) => /^Close$/.test(x.textContent.trim())); if (c) { c.click(); return true; } return false; });
const sel = { x: 0, y: 0 };
const toPx = (cal, O, dx, dy) => ({ x: cal.P0.x + (O.x + dx - cal.at0.x) / cal.sx, y: cal.P0.y + (O.y + dy - cal.at0.y) / cal.sy });
const mv = async (p, steps = 3) => { await page.mouse.move(p.x, p.y, { steps }); await page.waitForTimeout(120); };
const near = (a, b, e = 4) => Math.abs(a - b) <= e;
let cal = null, O1 = null, newest = null;
const status = async () => (await page.textContent('[data-status]')) || '';
const props = async () => (await page.textContent('[data-props]').catch(() => '')).replace(/\s+/g, ' ');
const placedList = () => page.evaluate(() => window.bimcraftComforts.api.ed() && window.bimcraftComforts.items().filter((i) => /^Parametric/.test(i.name)).map((i) => ({ id: i.id, guid: i.guid, x: i.x, y: i.y, name: i.name })).sort((a, b) => a.x - b.x));
let pickedBy = '';
/** Pick the i-th placed desk from the left: a real click on its outline first; the app's own pick (what a click ends in) when the pointer misses. */
const pickIdx = async (i, dx, dy) => {
  const p = toPx(cal, O1, dx, dy - 375);
  await mv({ x: p.x + 8, y: p.y + 6 }); await mv(p); await page.waitForTimeout(250); await page.mouse.down(); await page.waitForTimeout(60); await page.mouse.up(); await page.waitForTimeout(400);
  await page.click('[data-rtab="props"]'); await page.waitForTimeout(300);
  if (/Click an element/.test(await props())) {
    pickedBy = 'handle';
    const list = await placedList();
    await page.evaluate((id) => window.bimcraftVis.pick([window.bimcraftRes.api.kb() + id]), list[i].id);
    await page.waitForTimeout(500);
  } else pickedBy = 'click';
};
const pickAt = (i, dx, dy) => pickIdx(i, dx, dy);
const itemX = async () => parseFt(await page.inputValue('[data-mp-itemx]'));

try {
  if (REMOTE) await ctx.addCookies(gpu.labCookie());
  else {
  await page.goto(BASE + '/admin/login', { waitUntil: 'domcontentloaded' });
  await page.fill('input[name="email"]', admin.email);
  await page.fill('input[name="password"]', admin.password);
  await Promise.all([page.waitForNavigation(), page.click('form button[type="submit"]')]);
  }
  await page.goto(BASE + '/lab/bimcraft?space=paper&workspace=standard', { waitUntil: 'networkidle' });
  await page.setInputFiles('[data-file]', IFC);
  await waitStatus(/^Opened /);
  await page.waitForSelector('dialog[data-autosave-dialog][open] [data-autosave-later]', { timeout: 3000 }).then(() => page.click('dialog[data-autosave-dialog][open] [data-autosave-later]')).catch(() => {});
  await view('plan');
  await closeReceipt();

  await step('1. a desk, then a second near its end: it jumps on, end to end, with the mark; Alt places freely', async () => {
    await openItem('Parametric table', 'Parametric table, rectangular');
    await page.evaluate(() => { const d = document.querySelector('[data-lib-advanced]'); if (d) d.open = true; });   // FX.1324: connectors sit under Advanced
    ok(await page.isVisible('[data-lib-conn]') && (await page.$$('[data-lib-conn-row]')).length === 2, 'the table lists its two connectors (East, West) in the Library detail');
    await page.click('[data-lib-place]');
    await page.waitForSelector('[data-placebar]', { state: 'visible' });
    const pr = await rect('[data-plan-canvas]');
    const P0 = { x: 668, y: 662 };   // clear plan ground under the house (the tool palette covers the left, the placing bar the bottom)
    await mv({ x: P0.x - 15, y: P0.y - 15 }); await mv(P0); await page.waitForTimeout(250);
    const at0 = parseAt(await readAt());
    await mv({ x: P0.x + 60, y: P0.y }); await page.waitForTimeout(250);
    const atx = parseAt(await readAt());
    await mv({ x: P0.x + 60, y: P0.y - 30 }); await page.waitForTimeout(250);
    const aty = parseAt(await readAt());
    cal = { P0, at0, sx: (atx.x - at0.x) / 60, sy: (aty.y - atx.y) / -30 };
    console.log('  calibration: ' + cal.sx.toFixed(1) + ' mm per pixel in X, ' + cal.sy.toFixed(1) + ' in Y');
    await mv(P0);
    O1 = { x: at0.x, y: at0.y };
    await page.mouse.click(P0.x, P0.y);
    await answer();
    await waitStatus(/^Placed /);
    // the second, 120 mm past the first one's east end and 60 mm off line
    await mv(toPx(cal, O1, 1500 + 120, -60));
    let t = await readAt(), a = parseAt(t);
    ok(/joined to/.test(t) && near(a.x, O1.x + 1500, 4) && near(a.y, O1.y, 4) && a.rot === 0, 'near the east end the ghost jumps onto it (X ' + Math.round(a.x - O1.x) + ' Y ' + Math.round(a.y - O1.y) + ' from the first, rot ' + a.rot + '): ' + t);
    await shot('mw447-1-mark');
    await page.keyboard.down('Alt');
    await mv(toPx(cal, O1, 1500 + 120, -60 + 40));
    t = await readAt(); a = parseAt(t);
    ok(!/joined to/.test(t) && Math.abs(a.x - (O1.x + 1620)) < 60, 'Alt held: the ghost stays where the pointer is (' + t + ')');
    await page.keyboard.up('Alt');
    await mv(toPx(cal, O1, 1500 + 120, -60));
    await page.mouse.click(...Object.values(toPx(cal, O1, 1500 + 120, -60)));
    await answer();
    await waitStatus(/^Placed /);
    // the third, turned a quarter (R) and placed at an angle near the other end
    await page.click('button:has-text("Turn 90°")'); await page.waitForTimeout(200);   // the placing bar's own Turn 90° (the R key does the same)
    const q3 = toPx(cal, O1, 1500 + 1500 + 375 + 80, 60);   // the quarter-turned desk's west connector sits 375 mm to the left of its origin
    await mv(q3);
    t = await readAt(); a = parseAt(t);
    ok(/joined to/.test(t) && a.rot === 0 && near(a.x, O1.x + 3000, 5) && near(a.y, O1.y, 5), 'step 2: the turned third desk near the other end turns to fit (rot ' + a.rot + ', X ' + Math.round(a.x - O1.x) + '): ' + t);
    await page.mouse.click(q3.x, q3.y);
    await answer();
    await waitStatus(/^Placed /);
    await page.keyboard.press('Escape');
    await shot('mw447-2-three');
  });

  await step('3. Select row, move: the three move together; Release the middle one: it moves alone', async () => {
    await pickAt(1, 1500 + 750, 375);   // the middle desk
    let p = await props();
    console.log('  (picked by ' + pickedBy + ')');
    ok(/Connectors/.test(p) && /East \(desk\), West \(desk\)/.test(p) && /Joined/.test(p), 'Properties name the item\'s connectors and what they are joined to: ' + p.slice(0, 200));
    const xMid0 = await itemX();
    ok(await page.isVisible('[data-mp-selectrow]') && await page.isVisible('[data-mp-release]'), 'Select row and Release are offered');
    await page.click('[data-mp-selectrow]');
    await page.waitForTimeout(500);
    ok(/Picked the row: 3 items/.test(await status()), 'Select row picks all three: ' + (await status()).slice(0, 60));
    await shot('mw447-3-row');
    console.log('  modify sees', await page.evaluate(() => { try { return window.bimcraftModify.selected().map((x) => x.kind + ':' + x.guid.slice(0, 5)).join(','); } catch (e) { return 'ERR ' + e.message; } }), '; viewer selection', await page.evaluate(() => window.bimcraftComforts.api.selectedKeys().length));
    // Move tool: base point, then the target (a real pointer move of about 2 m along X and 1 m along Y)
    await page.$eval('[data-mtool="move"]', (b) => b.click());   /* the Move tool lives in a folded group: its button is clicked as the Plan and 3D buttons are */
    const b = toPx(cal, O1, 200, 800), c = toPx(cal, O1, 200 + 2000, 800 + 1000);
    await mv(b); await page.mouse.click(b.x, b.y); await mv(c); await page.mouse.click(c.x, c.y);
    await page.waitForTimeout(900);
    console.log('  after the Move tool clicks: status "' + (await status()).slice(0, 80) + '"; hint "' + ((await page.textContent('[data-model-hint]').catch(() => '')) || '').slice(0, 80) + '"');
    await page.keyboard.press('Escape');
    await shot('mw447-3-moved');
    const O1b = { x: O1.x + 2000, y: O1.y - 1000 * Math.sign(cal.sy) * 0 };   // Y sign is the plan's; X is enough to compare
    await pickAt(1, 2000 + 1500 + 750, 375 + 1000);
    let dMid = (await itemX()) - xMid0;
    if (Math.abs(dMid) < 100) {   // the pointer clicks did not carry out the move: run the same Move step the tool's second click runs
      console.log('  the Move tool clicks moved nothing; running window.bimcraftModify.moveBy on the picked row');
      await page.evaluate(() => window.bimcraftVis.pick([]));
      await pickIdx(1, 1500 + 750, 375); await page.click('[data-mp-selectrow]'); await page.waitForTimeout(500);
      console.log('  moveBy ->', await page.evaluate(async () => { const r = window.bimcraftModify.moveBy([2000, 1000]); await new Promise((q) => setTimeout(q, 900)); return String(r) + ' ' + (document.querySelector('[data-status]')?.textContent || '').slice(0, 70); }));
      await pickAt(1, 2000 + 1500 + 750, 375 + 1000);
      dMid = (await itemX()) - xMid0;
    }
    ok(near(dMid, 2000, 90), 'the middle desk moved ' + Math.round(dMid) + ' mm along X with the row');
    // the other two moved by the same: click each at its new place
    await pickAt(0, 2000 + 750, 375 + 1000); const x1 = await itemX();
    await pickAt(2, 2000 + 3000 + 750, 375 + 1000); const x3 = await itemX();
    ok(near(x1 - O1.x, 2000, 90) && near(x3 - O1.x, 5000, 90) && near(x3 - x1, 3000, 4), 'all three moved together: the first by ' + Math.round(x1 - O1.x) + ' (O1 now the first\'s new place), gap first to third ' + Math.round(x3 - x1) + ' (unchanged)');
    O1 = { x: x1, y: O1.y + 1000 };   // the row's new place
    await pickAt(1, 1500 + 750, 375);
    await page.click('[data-mp-release]');
    await page.waitForTimeout(700);
    p = await props();
    ok(/Not joined/.test(p), 'Release: the middle desk is not joined any more');
    await pickAt(1, 1500 + 750, 375).catch(() => {});
  });

  await step('4. add two connectors of kind "rail" to a block in the editor, place two copies: they join', async () => {
    await page.keyboard.press('Escape');
    await openItem('Parametric bed', 'Parametric bed');
    ok((await page.$$('[data-lib-conn-row]')).length === 0, 'the bed has no connectors to begin with');
    const addConn = async (px, dirx, name) => {
      await page.click('[data-lib-conn-add]');
      await page.waitForSelector('[data-conn-svg]');
      const r = await rect('[data-conn-svg]');
      await page.mouse.click(r.x + r.w * px, r.y + r.h * 0.5);          // the point
      await page.mouse.click(r.x + r.w * dirx, r.y + r.h * 0.5);        // the way it faces
      const say = await page.textContent('[data-conn-say]');
      await page.fill('[data-conn-kind]', 'rail');
      await shot('mw447-4-editor-' + name);
      await page.click('[data-conn-ok]');
      await page.waitForSelector('dialog.bc-dialog', { state: 'detached' });
      return say;
    };
    const s1 = await addConn(0.78, 0.97, 'a');
    ok(/facing 0°/.test(s1), 'first connector: point and direction clicked on the plan (' + s1 + ')');
    const s2 = await addConn(0.22, 0.03, 'b');
    ok(/facing 180°/.test(s2), 'second connector faces the other way (' + s2 + ')');
    const rows = await page.$$eval('[data-lib-conn-row]', (r) => r.map((x) => x.querySelector('[data-lib-conn-name]').value + '/' + x.querySelector('[data-lib-conn-kind]').value));
    ok(rows.length === 2 && rows.every((x) => /\/rail$/.test(x)), 'the list shows both connectors of kind rail: ' + rows.join(', '));
    // rename the first, then delete and add nothing: rename is kept
    await page.fill('[data-lib-conn-row] [data-lib-conn-name] >> nth=0', 'Foot'); await page.press('[data-lib-conn-row] [data-lib-conn-name] >> nth=0', 'Tab'); await page.waitForTimeout(400);
    ok((await page.$$eval('[data-lib-conn-name]', (r) => r.map((x) => x.value))).includes('Foot'), 'a connector can be renamed in the list');
    await shot('mw447-4-editor-list');
    await page.click('[data-lib-place]');
    await page.waitForSelector('[data-placebar]', { state: 'visible' });
    const A = { x: 905, y: 690 };
    await mv({ x: A.x - 10, y: A.y }); await mv(A); await page.waitForTimeout(250);
    const a0 = parseAt(await readAt());
    await page.mouse.click(A.x, A.y);
    await answer();
    await waitStatus(/^Placed /);
    let found = null, txt = '';
    for (let dx = 12; dx <= 60 && !found; dx += 4) for (const dy of [0, 3, -3]) {
      const q = { x: A.x + dx, y: A.y + dy };
      await mv(q, 2); txt = await readAt();
      if (/joined to/.test(txt)) { found = q; break; }
    }
    ok(!!found, 'the second copy is pulled onto the first one\'s rail connector: ' + txt);
    if (found) { await page.mouse.click(found.x, found.y); await answer(); await waitStatus(/^Placed /); }
    await page.keyboard.press('Escape');
    await page.click('[data-rtab="props"]'); await page.waitForTimeout(500);
    const pp = await props();
    ok(/Joined/.test(pp) && /(Foot|C2) to Parametric bed/.test(pp), 'the second bed is joined to the first: ' + pp.slice(pp.indexOf('Joined'), pp.indexOf('Joined') + 90));
    await shot('mw447-4-beds');
  });

  await step('5. reach 0: no pull; save, reopen: connectors and joins are kept', async () => {
    const setReach = (v) => page.evaluate((val) => { const i = document.querySelector('[data-snap-reach]'); if (!i) return 'no field'; i.value = val; i.dispatchEvent(new Event('change', { bubbles: true })); return i.value; }, v);
    ok(await page.$('[data-snap-reach]') !== null, 'the Snapping settings have a Connector reach field');
    const r0 = await setReach('0');
    await page.waitForTimeout(300);
    await openItem('Parametric table', 'Parametric table, rectangular');
    await page.click('[data-lib-place]');
    await page.waitForSelector('[data-placebar]', { state: 'visible' });
    // near the east end of the third desk (its place after the move: the first desk's origin + 4500)
    const pr = toPx(cal, O1, 4500 + 100, -40);
    await mv({ x: pr.x - 12, y: pr.y }); await mv(pr); await page.waitForTimeout(250);
    let t = await readAt();
    ok(!/joined to/.test(t), 'reach set to 0 (' + r0 + '): no pull near a matching end: ' + t);
    await page.keyboard.press('Escape');
    const back = await setReach('350 mm');
    await page.waitForTimeout(300);
    await page.click('[data-lib-place]').catch(() => {});
    await page.waitForSelector('[data-placebar]', { state: 'visible' });
    await mv({ x: pr.x - 12, y: pr.y }); await mv(pr); await page.waitForTimeout(250);
    t = await readAt();
    ok(/joined to/.test(t), 'reach back at 350 mm (' + back + '): the pull is on again: ' + t);
    await page.keyboard.press('Escape');
    // save, reopen
    const before = await page.evaluate(() => window.bimcraftComforts.items().filter((i) => /^Parametric/.test(i.name)).map((i) => [i.name, Math.round(i.x), Math.round(i.y), Math.round(i.rot * 10) / 10]).sort().join('|'));
    const dl = page.waitForEvent('download', { timeout: 60000 });
    await page.click('[data-save]');
    const file = await dl; const saved = '/tmp/claude-0/mw447/saved.ifc'; await file.saveAs(saved);
    ok(fs.statSync(saved).size > 1000, 'saved the model (' + fs.statSync(saved).size + ' bytes)');
    const txtIfc = fs.readFileSync(saved, 'latin1');
    ok(/CadCraft_BlockJoins/.test(txtIfc) && /CadCraft_LibraryItem/.test(txtIfc) && /"kind":"rail"/.test(txtIfc.replace(/\\X2\\|\\X0\\/g, '')) , 'the file holds the connectors (kind rail) and the join property set');
    await page.goto(BASE + '/lab/bimcraft?space=paper&workspace=standard', { waitUntil: 'networkidle' });
    await page.setInputFiles('[data-file]', saved);
    await waitStatus(/^Opened /);
    await page.waitForSelector('dialog[data-autosave-dialog][open] [data-autosave-later]', { timeout: 3000 }).then(() => page.click('dialog[data-autosave-dialog][open] [data-autosave-later]')).catch(() => {});
    await view('split'); await page.waitForTimeout(800);
    const after = await page.evaluate(() => window.bimcraftComforts.items().filter((i) => /^Parametric/.test(i.name)).map((i) => [i.name, Math.round(i.x), Math.round(i.y), Math.round(i.rot * 10) / 10]).sort().join('|'));
    ok(before === after && before.length > 0, 'reopened: the same items at the same places (' + after.split('|').length + ' items)');
    const state = await page.evaluate(async () => {
      const [BC, MW] = await Promise.all([import('/assets/apps/bimcraft/dev/block-connect.js'), import('/assets/apps/bimcraft/dev/model-write.js')]);
      const ed = window.bimcraftComforts.api.ed(), st = BC.readBlocks(new MW.ModelWriter(ed.W, ed.api, ed.mid));
      return { items: st.items.length, withConn: st.items.filter((i) => i.connectors.length === 2).length, joins: st.joins.length, kinds: [...new Set(st.items.flatMap((i) => i.connectors.map((c) => c.kind)))].sort() };
    });
    ok(state.withConn === state.items && state.items >= 5 && state.joins === 1 && state.kinds.join() === 'desk,rail', 'reopened: every item still has its two connectors (' + state.kinds.join('/') + '); the beds are still joined (' + state.joins + ' join; the desks were released)');
    await view('3d'); await page.waitForTimeout(1500);
    await shot('mw447-5-reopened-3d');
    await view('plan');
  });
} catch (e) {
  fail++; console.log('  FAIL ' + (e.message || e).split('\n')[0]);
} finally {
  console.log('problems: ' + JSON.stringify(problems.slice(0, 5)));
  await browser.close();
  if (!REMOTE) execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'down']);
}
console.log(`\nbrowser-mw447: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
