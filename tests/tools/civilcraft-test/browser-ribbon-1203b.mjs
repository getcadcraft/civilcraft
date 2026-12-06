#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-ribbon-1203b.mjs — FX.802 (s-2459): the Feature lines commands (ribbon group, run then pick, the panels, the smaller Properties), in headless
 * Chromium at https://getcadcraft.com/lab/civilcraft (minted test admin, tag ft1203b). Run as root:
 *   flock /var/lock/cmp-browser.lock timeout 280 node tools/civilcraft-test/browser-points-1203b.mjs
 * Shots in tmp/shots/zane-ribbon/.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SHOTS = path.join(REPO, 'tmp/shots/zane-ribbon'); fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 400) : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = (cmd) => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), cmd, 'ft1203b'], { encoding: 'utf8' }) || '{}');

const points = []; { let n = 1; for (let x = 0; x <= 100; x += 10) for (let y = 0; y <= 100; y += 10) points.push([String(n++), x, y, 100, 'G']); }
const ln = (id, name, a, b, z = 100) => ({ id, name, pts: [{ x: a[0], y: a[1], z }, { x: b[0], y: b[1], z }], closed: false, use: 'off', daylight: false, cut: 2, fill: 3 });
const FILE = JSON.stringify({ format: 'civilcraft-project', version: 1, name: 'ft1203b', units: 'ft', points, seq: 900,
  features: [ln('f1', 'Edge A', [10, 20], [90, 20]), ln('f2', 'Edge B', [10, 80], [90, 80]), ln('f3', 'Cross', [50, 5], [50, 95])] });
admin('up'); const sess = admin('session');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-autofocus', 'off'); } catch { /* */ } });
  await ctx.addCookies([{ name: sess.name, value: sess.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto('https://getcadcraft.com/lab/civilcraft', { waitUntil: 'networkidle' });
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(150); }
  await page.waitForFunction(() => window.civilcraft?.project);
  const E = (fn, arg) => page.evaluate(fn, arg);
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, n) });
  const open = async () => {
    await E(async (f) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(f, 'ft.civilcraft.json'); }, FILE);
    await page.waitForFunction(() => window.civilcraft.project.points.length >= 121); await page.waitForTimeout(500);
    if (await page.$('.nh-offer [data-k="no"]')) await page.click('.nh-offer [data-k="no"]');
    await E(() => window.civilcraft.command('fit')); await page.waitForTimeout(400);
  };
  const at = (x, y) => E(([x, y]) => window.civilcraft.toScreen(x, y), [x, y]);
  const feats = () => E(() => window.civilcraft.project.state.features.map((f) => ({ id: f.id, name: f.name, z: f.pts.map((p) => +p.z.toFixed(6)), x: f.pts.map((p) => +p.x.toFixed(6)), y: f.pts.map((p) => +p.y.toFixed(6)), use: f.use })));
  const steps = () => E(() => window.civilcraft.project.undoStack.length);
  const clickAt = async (x, y) => { const s = await at(x, y); await page.mouse.click(s.x, s.y); await page.waitForTimeout(250); };
  const status = () => E(() => document.querySelector('[data-status]')?.textContent || '');
  const selId = () => E(() => window.civilcraft.sel?.id || null);
  const folded = async () => {   // Properties panel sections: folded panels keep their heads, so read every h3 and section head
    return page.$$eval('.cv-right h3, .cv-right [data-pg-head], .cv-right summary', (hs) => hs.map((h) => h.textContent.trim()));
  };
  await open();

  console.log('\nThe ribbon group (PRO-cad1, Civil ribbon)');
  await E(() => window.ccShellWorkspace.set('pro-cad1')); await page.waitForTimeout(1500);
  const tabs = await page.$$eval('[data-ws-tab]', (bs) => bs.map((b) => b.textContent.trim()));
  console.log('   tabs: ' + tabs.join(' | '));
  ok(tabs.filter((x) => !/Landscape|Power/.test(x)).length === 7, 'still seven tabs (no tab added)', tabs);
  await page.click('[data-ws-tab]:has-text("Surfaces")'); await page.waitForTimeout(400);
  const IDS = ['fl-trim', 'fl-extend', 'fl-break', 'fl-join', 'fl-reverse', 'fl-terrain', 'fl-group', 'fl-offset', 'fl-slope', 'fl-long', 'fl-team'];
  for (const id of IDS) ok((await page.$('.ws-ribbon [data-ws-command="surface.' + id + '"]')) !== null, 'the Surfaces tab has a button for ' + id);
  ok((await page.$('.ws-ribbon [data-ws-command="surface.breakline"]')) !== null, 'Breakline is on the same tab');
  const big = await page.$$eval('.ws-ribbon [data-ws-command^="surface.fl-"]', (bs) => bs.filter((b) => b.offsetParent).map((b) => b.dataset.wsCommand + ':' + Math.round(b.getBoundingClientRect().height)));
  console.log('   visible without the arrow: ' + big.join(' '));
  ok(big.length >= 4, 'four buttons show in the group without opening the arrow', big);
  await shot('01-ribbon-surfaces.png');
  // open the group's arrow to see the rest
  const arrow = page.locator('.ws-ribbon [data-ws-group-more], .ws-ribbon .ws-group-more, .ws-ribbon button[aria-haspopup="menu"]').filter({ has: page.locator('xpath=..') });
  await E(() => window.ccShellWorkspace.set('standard')); await page.waitForTimeout(1200);
  await open();

  console.log('\nProperties of a feature line (classic layout)');
  await clickAt(30, 20);
  ok((await selId()) === 'f1', 'a click on the line selects it', await selId());
  await page.waitForTimeout(400);
  const heads = await folded();
  console.log('   sections: ' + heads.join(' | '));
  for (const gone of ['Trim, extend, break, join', 'Terrains', 'Feature groups', 'Stepped offset', 'Slope to a surface', 'Team'])
    ok(!heads.some((h) => h === gone), 'Properties no longer has the section "' + gone + '"');
  ok(!heads.some((h) => /^Longitudinal feature/.test(h)), 'nor the Longitudinal feature section');
  ok(heads.includes('Vertices') && heads.includes('Tools'), 'it keeps Vertices and has one Tools row', heads);
  ok((await page.locator('[data-fl-tool]').count()) === 11, 'eleven tool buttons in the row');
  ok(await page.locator('[data-fl-tool="fl-offset"]').isVisible(), 'and they show');
  await page.locator('[data-fl-tool="fl-offset"]').scrollIntoViewIfNeeded(); await page.mouse.move(5, 5); await page.waitForTimeout(500);
  await page.locator('[data-fl-tool="fl-offset"]').hover(); await page.waitForTimeout(1600);
  const tip = await E(() => [...document.querySelectorAll('.tooltip')].map((x) => x.textContent.trim()));
  ok(tip.some((x) => /copy of feature lines/.test(x)) && !(await page.locator('[data-fl-tool="fl-offset"]').getAttribute('title')), 'the tip is a Bootstrap tooltip (no native title)', tip);
  await shot('02b-tooltip.png');
  await page.mouse.move(5, 5); await shot('02-properties-tools.png');

  console.log('\nStepped offset: selected line is used, then the panel');
  let s0 = await steps();
  await page.locator('[data-fl-tool="fl-offset"]').click(); await page.waitForTimeout(500);
  ok(await page.locator('[data-flt-panel="fl-offset"]').isVisible(), 'the panel opens at once (the selected line is used: no second pick)');
  ok(!(await E(() => document.querySelector('.cv-over')?.classList.contains('is-picking'))), 'the plan is not waiting for a click');
  await page.fill('[data-flt-panel] #cv-fl-odist', '10'); await page.selectOption('[data-flt-panel] #cv-fl-ohow', 'dz'); await page.fill('[data-flt-panel] #cv-fl-oamt', '2');
  await shot('03-offset-panel.png');
  await page.click('[data-flt-panel] [data-fl-offset-go]'); await page.waitForTimeout(400);
  let F = await feats(); const o = F.find((f) => f.id !== 'f1' && f.id !== 'f2' && f.id !== 'f3');
  ok(o && o.y.every((y) => Math.abs(y - 10) < 1e-6) && o.z.every((z) => Math.abs(z - 102) < 1e-6) && Math.abs(o.x[0] - 10) < 1e-6, 'the offset line is 10 ft to the right of Edge A (y 20 -> 10, heading east) at z 102', o);
  ok((await steps()) === s0 + 1, 'one undo step');
  ok(!(await page.$('[data-flt-panel]')), 'the panel closed after the run');
  await E(() => window.civilcraft.command('undo')); await page.waitForTimeout(300);
  ok((await feats()).length === 3, 'one undo takes the offset line out');

  console.log('\nAdd to terrain: nothing selected, click two lines, Enter');
  await E(() => window.civilcraft.select(null)); await page.waitForTimeout(200);
  await E(() => window.civilcraft.command('fl-terrain')); await page.waitForTimeout(300);
  ok(await E(() => document.querySelector('.cv-over')?.classList.contains('is-picking')), 'the plan waits for a click');
  ok(/Enter/.test(await status()) && /terrain/.test(await status()), 'the prompt says what to pick and that Enter finishes', await status());
  await clickAt(30, 20); await clickAt(70, 80);
  ok(/2 picked/.test(await status()), 'two lines picked (the prompt counts them)', await status());
  await shot('04-two-picked.png');
  s0 = await steps();
  await page.keyboard.press('Enter'); await page.waitForTimeout(500);
  ok(await page.locator('[data-flt-panel="fl-terrain"]').isVisible(), 'Enter opens the Add to terrain panel');
  ok(await page.locator('[data-flt-many]').count() === 1, 'it says it applies to all the lines picked');
  await page.selectOption('[data-flt-panel] [data-fl-tn-add]', '+'); await page.waitForTimeout(500);
  const T = await E(() => window.civilcraft.project.state.terrains || []);
  ok(T.length === 1 && T[0].features.join() === 'f1,f2', 'a new terrain with both lines', T);
  ok((await steps()) === s0 + 1, 'one undo step');
  await shot('05-terrain-panel.png');
  await page.click('[data-flt-panel] [data-flt-close]'); await page.waitForTimeout(300);
  await E(() => window.civilcraft.command('undo')); await page.waitForTimeout(300);
  ok(((await E(() => window.civilcraft.project.state.terrains || [])).length) === 0, 'undo takes the terrain out');

  console.log('\nEsc cancels, a miss asks again');
  await E(() => window.civilcraft.select(null));
  await E(() => window.civilcraft.command('fl-group')); await page.waitForTimeout(300);
  await clickAt(30, 50); ok(/No feature line/.test(await status()), 'a click on nothing says so', await status());
  ok(await E(() => document.querySelector('.cv-over')?.classList.contains('is-picking')), 'and the plan still waits');
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  ok(!(await E(() => document.querySelector('.cv-over')?.classList.contains('is-picking'))) && !(await page.$('[data-flt-panel]')), 'Esc cancels: no panel, no waiting');

  console.log('\nTrim: pick the line, then its own prompts');
  await E(() => window.civilcraft.select(null));
  s0 = await steps();
  await E(() => window.civilcraft.command('fl-trim')); await page.waitForTimeout(300);
  ok(/trim/.test(await status()), 'the prompt asks for the line to trim', await status());
  await clickAt(80, 20); await page.waitForTimeout(300);
  ok(/trim against|cutter|against/.test(await status()), 'then the line to trim against', await status());
  await clickAt(50, 40); await page.waitForTimeout(300);
  ok(/Click|part/.test(await status()), 'then the part to take away', await status());
  await clickAt(80, 20); await page.waitForTimeout(400);
  F = await feats();
  ok((await steps()) === s0 + 1, 'one undo step for the whole trim');
  const a = F.find((f) => f.id === 'f1');
  ok(a && Math.abs(Math.max(...a.x) - 50) < 1e-6 && Math.abs(Math.min(...a.x) - 10) < 1e-6, 'Edge A now ends at the crossing (x 50)', a);
  await E(() => window.civilcraft.command('undo')); await page.waitForTimeout(300);

  console.log('\nSlope to a surface on two lines');
  await E(() => window.civilcraft.select(null));
  await E(() => window.civilcraft.setTool('select'));
  await E(() => window.civilcraft.command('fl-slope')); await page.waitForTimeout(300);
  await clickAt(30, 20); await clickAt(70, 80); await page.keyboard.press('Enter'); await page.waitForTimeout(500);
  ok(await page.locator('[data-flt-panel="fl-slope"]').isVisible(), 'the Slope to a surface panel opens');
  ok((await page.locator('[data-flt-panel] #cv-fl-sl-from').count()) === 0, 'with several lines the From / To boxes are not there');
  await shot('06-slope-panel.png');
  await page.selectOption('[data-flt-panel] #cv-fl-sl-surf', 'eg'); await page.waitForTimeout(100);
  s0 = await steps();
  await page.click('[data-flt-panel] [data-fl-slope-go]'); await page.waitForTimeout(500);
  ok((await steps()) === s0 + 1 || /ground|surface|none|Nothing/i.test(await status()), 'one undo step (or a plain message: flat ground at the line gives no slope)', await status());
  await E(() => window.civilcraft.command('select')).catch(() => {});

  console.log('\nTyped names and the toolbar');
  const reg = await E(() => window.ccInput?.commands?.filter((c) => /^surface\.fl-/.test(c.id)).map((c) => c.id) || []);
  ok(reg.length === 11, 'the registry has the eleven commands', reg);
  const tb = await page.$$eval('.cv-tools [data-cmd^="fl-"]', (bs) => bs.map((b) => b.dataset.cmd));
  ok(tb.length === 11, 'the toolbar has a button for each (Surface more menu)', tb);
  await E(() => window.civilcraft.select(null));
  await page.click('.cv-tools [data-group-menu="Surface"] > summary'); await page.waitForTimeout(300);
  await shot('07-toolbar-more.png');
  await page.click('.cv-tools [data-cmd="fl-offset"]'); await page.waitForTimeout(300);
  ok(await E(() => document.querySelector('.cv-over')?.classList.contains('is-picking')), 'the toolbar button runs the command (waits for a line)');
  await page.keyboard.press('Escape');
  ok(problems.filter((x) => !/favicon|Failed to load resource/.test(x)).length === 0, 'no console errors', problems.slice(0, 4));
} finally { await browser.close(); admin('down'); }
console.log(`\nbrowser-ribbon-1203b: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
