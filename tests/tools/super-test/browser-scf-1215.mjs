// SPDX-License-Identifier: Apache-2.0
// 2026-12-15 lane scf (FX.1292 takeoff twice, FX.1294 Build tab 2D tools in the Building view). Real lab page, signed-in minted session (tag scf).
//   flock /var/lock/cmp-browser.lock node tools/super-test/browser-scf-1215.mjs [explore]
import { execFileSync } from 'node:child_process';
import fs from 'node:fs'; import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SHOTS = path.join(ROOT, 'tmp/shots/msg1215-scf'); fs.mkdirSync(SHOTS, { recursive: true });
const { chromium } = await import('playwright-core');
let pass = 0, fail = 0;
const ok = (c, m, x = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== '' ? ' - ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 300) : '')); } };
const cache = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cache).filter(d => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map(s => path.join(cache, build, s)).find(p => fs.existsSync(p));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--use-gl=swiftshader', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const t0 = Date.now();
execFileSync('sudo', ['-u', 'www-data', 'php', 'tools/cadcraft-test/admin.php', 'up', 'scf'], { cwd: ROOT });
try {
  const S = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', 'tools/cadcraft-test/admin.php', 'session', 'scf'], { cwd: ROOT }).toString());
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, serviceWorkers: 'block' });
  await ctx.addCookies([{ name: S.name, value: S.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'done'); localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-super-home', 'off'); } catch {} });
  const page = await ctx.newPage();
  const errs = []; page.on('pageerror', e => errs.push(e.message));
  const q = process.env.WS ? '?workspace=' + process.env.WS : '';
  await page.goto('https://getcadcraft.com/lab/supercadstudio' + q, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForFunction(() => window.superWindow && window.superWindow.ready, null, { timeout: 60000 });
  await page.evaluate(() => window.superWindow.ready);
  await page.waitForTimeout(3000);
  const shot = n => page.screenshot({ path: SHOTS + '/' + (process.env.WS || 'classic') + '-' + n + '.png' });
  const active = () => page.evaluate(() => window.superWindow.ctx().view);
  const explain = () => page.evaluate(() => [...document.querySelectorAll('dialog.ws-explain[open]')].map(d => d.textContent.trim()));
  // a building with quantities, opened as a person does (Open, the small house): it comes up in the Building view
  await page.setInputFiles('[data-sc-open-input]', path.join(ROOT, 'fixtures/bimcraft/small-house.ifc'));
  await page.waitForFunction(() => { try { return window.bimcraftQto && window.bimcraftColor.index() && [...window.bimcraftColor.index().values('cls').values()].filter(c => c === 'IfcWall').length === 5; } catch { return false; } }, null, { timeout: 120000 }).catch(async e => { await shot('00-setup-stalled'); throw e; });
  console.log('view after open', await active());
  await page.evaluate(() => { const sw = window.superWindow; sw.M.showPanel(sw.state, 'bim'); sw.M.setActiveTab(sw.state, 'bim'); sw.render(); });   // the open puts the file in the project; the person brings the Building view to the front
  // the Building view is in front: it is the active view and its panel has a size (the view bar of the classic layout sits inside the panel, the PRO layout's in .sc-view-app)
  await page.waitForFunction(() => { const p = document.querySelector('[data-panel="bim"]'); return window.superWindow.ctx().view === 'bim' && p && p.getBoundingClientRect().width > 200; }, null, { timeout: 40000 }).catch(async e => { await shot('00-setup-stalled'); throw e; });
  await page.waitForTimeout(3000);
  console.log('tabs', JSON.stringify(await page.evaluate(() => [...document.querySelectorAll('[role=tab]')].map(t => t.textContent.trim()).slice(0, 30))));
  console.log('view', await active());
  await shot('01-building');
  // FX.1292: the project link is on (default); the takeoff holds the building once and the hand-over leaves the Model takeoff window shut
  const linkVal = await page.evaluate(() => localStorage.getItem('cc-super-links'));
  ok(linkVal !== 'off', 'the project link is on', 'cc-super-links=' + linkVal);
  await page.evaluate(() => { window.__seen = []; const rec = () => { const n = document.querySelector('.sc-status'); const t = n ? n.textContent : ''; if (window.__seen[window.__seen.length - 1] !== t) window.__seen.push(t); }; rec(); new MutationObserver(rec).observe(document.body, { childList: true, characterData: true, subtree: true }); });   // the status line is repainted, so watch the page and read it each time
  await page.evaluate(() => { const sw = window.superWindow; sw.M.showPanel(sw.state, 'takeoff'); sw.M.setActiveTab(sw.state, 'takeoff'); sw.render(); });
  const wallRows = () => page.evaluate(() => { try { return window.takeoffcraft.estimate().rows.filter(x => x.kind === 'item' && /^Wall: length/.test(x.name)).map(x => [x.name, x.qty]); } catch { return null; } });
  await page.waitForFunction(() => { try { return window.takeoffcraft.estimate().rows.some(x => x.kind === 'item' && /^Wall: length/.test(x.name)); } catch { return false; } }, null, { timeout: 90000 }).catch(() => {});
  await page.waitForTimeout(8000);   // the hand-over runs about 1 s after TakeoffCraft comes to the front; give it time to (wrongly) open the window
  const rows1 = await wallRows(); console.log('wall rows', JSON.stringify(rows1));
  ok(rows1 && rows1.length === 1 && rows1[0][1] === 41, 'the takeoff holds the building once: one "Wall: length" row of 41 m', rows1);
  const hl = await page.evaluate(() => window.superWindow.handOver.log.filter(h => h.app === 'takeoffcraft').length);
  ok(hl === 0, 'the hand-over log has no delivery to TakeoffCraft while the link is on', hl);
  const win = await page.evaluate(() => { const m = window.takeoffcraft.modelTakeoff && window.takeoffcraft.modelTakeoff(); const d = [...document.querySelectorAll('dialog[open]')].map(x => x.textContent.slice(0, 60)); const f = document.querySelector('[data-panel="takeoff"] iframe'); const fd = f && f.contentDocument ? [...f.contentDocument.querySelectorAll('dialog[open]')].map(x => x.textContent.slice(0, 60)) : []; return { api: !!m, open: d, frame: fd }; });
  console.log('model takeoff window', JSON.stringify(win));
  ok(win.frame.length === 0 && win.open.length === 0, 'no Model takeoff window is open over the link\'s quantities', win);
  // what the guard does: the hand-over asked for directly, with the link on it holds back and says why; with the link off the same call delivers (the control)
  const held = await page.evaluate(() => window.superWindow.handOver.run('takeoffcraft').then(r => r && r.name || null));
  const seen2 = await page.evaluate(() => window.__seen);
  console.log('hand-over with link on ->', held);
  ok(held === null, 'handOver.run(takeoffcraft) with the link on delivers nothing', held);
  ok(seen2.some(m => /already keeps the quantities of .* in the takeoff/.test(m)), 'and the status line says why (sc.same.linked)', seen2.slice(-3));
  await shot('04-takeoff-linked');
  await page.evaluate(() => { const sw = window.superWindow; sw.M.showPanel(sw.state, 'bim'); sw.M.setActiveTab(sw.state, 'bim'); sw.render(); });
  // FX.1294: the Build tab, Wall rectangle of the 2D tools
  if (await page.isVisible('.sc-wstab[data-ws="build"]')) await page.click('.sc-wstab[data-ws="build"]');   // the Build tab of the workspace ribbon (the PRO layout already has it selected, without a tab strip)
  await page.waitForTimeout(1500);
  const nCmd = await page.evaluate(() => document.querySelectorAll('[data-ws-command]').length); console.log('ribbon commands in this layout', nCmd);
  const wr = await page.evaluate(() => [...document.querySelectorAll('[data-ws-command]')].map(b => b.dataset.wsCommand + '|' + (b.getAttribute('aria-label') || b.title || b.textContent).trim().slice(0, 40) + '|' + (b.dataset.wsBlock || '') + '|' + (b.getAttribute('aria-disabled') || '') + (b.disabled ? 'D' : '') + (b.getBoundingClientRect().width > 0 ? '' : 'H')).filter(x => /wall/i.test(x)));
  console.log('wall buttons', JSON.stringify(wr));
  await shot('02-build-tab');
  const key = (wr.find(x => /^cadcraft:.*\|Wall rectangle\|/.test(x)) || '').split('|')[0];
  if (!nCmd) console.log('  skip FX.1294 checks: this layout has no workspace ribbon (no [data-ws-command] at all), so the ribbon adapter is not in play here');
  else ok(!!key, 'the Build tab has the 2D Wall rectangle', wr);
  if (key) {
    ok(await active() === 'bim', 'before: the Building view is in front', await active());
    await page.evaluate(k => document.querySelector(`[data-ws-command="${k}"]`).click(), key);
    await page.waitForTimeout(2500);
    ok((await explain()).length === 0, 'no "needs the CadCraft panel" dialog', await explain());
    ok(await active() === 'cad', 'the 2D drawing view came to the front', await active());
    await page.waitForFunction(() => document.querySelector('[data-panel="cad"]')?.dataset.mount === 'ready', null, { timeout: 60000 }).catch(() => {});
    await page.waitForTimeout(1500);
    const st = await page.evaluate(() => ({ status: (document.querySelector('.sc-status') || {}).textContent || '', mount: document.querySelector('[data-panel="cad"]')?.dataset.mount || null, tool: (() => { try { return window.cadcraft.engine.activeCommand || window.cadcraft.engine.cmd || null; } catch { return 'n/a'; } })() }));
    console.log('after click', JSON.stringify(st));
    ok(!/needs the CadCraft panel/.test(st.status), 'the status line does not say "needs the CadCraft panel"', st.status);
    await shot('03-after-wallrect');
  }
  // control (a fresh page, the project link off from the start): the same hand-over does deliver the building to TakeoffCraft, so the held-back result above is the guard and not something else
  const ctx2 = await browser.newContext({ viewport: { width: 1600, height: 1000 }, serviceWorkers: 'block' });   // its own test account (scfctl): the link switch is a synced preference, it must not leak into the main run's account
  execFileSync('sudo', ['-u', 'www-data', 'php', 'tools/cadcraft-test/admin.php', 'up', 'scfctl'], { cwd: ROOT });
  const S2 = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', 'tools/cadcraft-test/admin.php', 'session', 'scfctl'], { cwd: ROOT }).toString());
  await ctx2.addCookies([{ name: S2.name, value: S2.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
  await ctx2.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'done'); localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-super-home', 'off'); } catch {} });
  const p2 = await ctx2.newPage(); p2.on('pageerror', e => errs.push('p2 ' + e.message));
  await p2.addInitScript(() => { try { localStorage.setItem('cc-super-links', 'off'); } catch {} });
  await p2.goto('https://getcadcraft.com/lab/supercadstudio' + q + '#editor', { waitUntil: 'domcontentloaded', timeout: 90000 });
  await p2.waitForFunction(() => window.superWindow && window.superWindow.ready, null, { timeout: 60000 }); await p2.evaluate(() => window.superWindow.ready); await p2.waitForTimeout(3000);
  await p2.setInputFiles('[data-sc-open-input]', path.join(ROOT, 'fixtures/bimcraft/small-house.ifc'));
  await p2.waitForFunction(() => { try { return window.bimcraftQto && window.bimcraftColor.index() && [...window.bimcraftColor.index().values('cls').values()].filter(c => c === 'IfcWall').length === 5; } catch { return false; } }, null, { timeout: 120000 });
  await p2.evaluate(() => { const sw = window.superWindow; sw.M.showPanel(sw.state, 'takeoff'); sw.M.setActiveTab(sw.state, 'takeoff'); sw.render(); });
  await p2.waitForFunction(() => window.superWindow.handOver.log.some(h => h.app === 'takeoffcraft'), null, { timeout: 30000 }).catch(() => {});
  const ctl = await p2.evaluate(() => ({ log: window.superWindow.handOver.log.filter(h => h.app === 'takeoffcraft').map(h => h.name), link: localStorage.getItem('cc-super-links') }));
  console.log('control, link off ->', JSON.stringify(ctl));
  ok(ctl.log.length === 1, 'control: with the project link off the hand-over delivers the building to TakeoffCraft', ctl);
  await p2.screenshot({ path: SHOTS + '/' + (process.env.WS || 'classic') + '-05-control-link-off.png' });
  console.log('errors', JSON.stringify(errs));
  ok(errs.length === 0, 'no page errors', errs);
} finally { await browser.close(); for (const t of ['scf', 'scfctl']) try { execFileSync('sudo', ['-u', 'www-data', 'php', 'tools/cadcraft-test/admin.php', 'down', t], { cwd: ROOT }); } catch {} console.log(`${pass} passed, ${fail} failed, ${(Date.now() - t0) / 1000}s`); }
