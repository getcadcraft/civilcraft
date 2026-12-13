// SPDX-License-Identifier: Apache-2.0
// SuperCad Studio, Build › Building in PRO-cad1 (2026-12-06, owner: "lab is wrong ... in Build": BimCraft's own Draw bar, View group and wall options drawn as a
// big block over the view). The real lab page as the shared test admin:
//   - in the ribbon layout BimCraft's in-view bar ([data-modelbar]) is not shown; its tools are the ribbon's
//   - the view controls (level, view, Plan / Split / 3D) are in a view bar under the Building, as standalone PRO-cad1 puts them under the drawing; the running
//     tool's row and the typed length are in Super's options strip; both at the bars' size, on one line
//   - a wall is drawn with them (two clicks in the plan, the app's own wall tool)
//   - another view puts them home; the classic layout shows BimCraft's own bar again with every row in it
//   node tools/super-test/build-options.mjs [--shots <dir>]
// Lab page, one Chromium, about 1 minute. Not run by run-all.mjs (it signs in): run it alone.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs'; import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const { chromium } = await import(path.join(ROOT, 'node_modules/playwright-core/index.mjs'));
const shots = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : null;
if (shots) fs.mkdirSync(shots, { recursive: true });
const admin = cmd => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(ROOT, 'tools/cadcraft-test/admin.php'), cmd, 'shots'], { encoding: 'utf8' }));
const cache = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cache).filter(d => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map(s => path.join(cache, build, s)).find(p => fs.existsSync(p));

let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const errors = [];
admin('up');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
try {
  const s = admin('session');
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 950 } });
  await ctx.addCookies([{ name: s.name, value: s.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-workspace', 'pro-cad1'); localStorage.setItem('cc-super-home', 'off'); localStorage.removeItem('cc-super-window'); } catch { /* no storage */ } });
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(String(e.message)));
  const shot = async n => { if (shots) await page.screenshot({ path: path.join(shots, n + '.png') }); };
  const kids = sel => page.evaluate(sel => [...(document.querySelector(sel)?.children || [])].map(c => c.dataset.mopts || (c.hasAttribute('data-mtyped-row') ? 'typed' : c.hasAttribute('data-model-layout-group') ? 'layout' : c.hasAttribute('data-ao-bar') ? 'annotations' : c.hasAttribute('data-sun-bar') ? 'sun' : c.hasAttribute('data-st-bar') ? 'structure' : c.classList.contains('bc-ao') ? 'filter' : c.classList.contains('bc-mb-right') ? 'aids' : c.querySelector('[data-model-level]') ? 'level' : c.querySelector('[data-model-viewkind]') ? 'viewkind' : c.tagName)), sel);
  const stripKids = () => kids('.sc-opt-app'), viewKids = () => kids('.sc-view-app');
  const viewBarShown = () => page.evaluate(() => { const b = document.querySelector('.sc-viewbar'); return !!b && !!b.getClientRects().length && !!b.closest('[data-panel="bim"], .sc-frame')?.querySelector('[data-panel="bim"]'); });
  const barShown = () => page.evaluate(() => !!document.querySelector('[data-panel="bim"] [data-modelbar]')?.getClientRects().length);

  await page.goto('https://getcadcraft.com/lab/supercadcraft#editor', { waitUntil: 'load' });
  await page.waitForFunction(() => window.superWindow && window.superWindow.ready, null, { timeout: 40000 }); await page.evaluate(() => window.superWindow.ready);
  await page.click('[data-ws-tab="build"]').catch(() => {});
  await page.click('[data-panel-tab="bim"]').catch(() => {});   // the test account's window arrangement is synced: an earlier run may have left another view in front
  await page.waitForFunction(() => document.querySelector('[data-panel="bim"]')?.dataset.mount === 'ready', null, { timeout: 90000 });
  await page.waitForTimeout(2000);
  // the Building view's own New building (the wall holds BimCraft's left panel); a first-run notice or the account's restored window may cover it for a moment
  await page.waitForSelector('.sc-wall-engine button:has-text("New building")', { timeout: 20000 }).catch(async () => { await shot('0-no-new-building'); console.log('wall:', (await page.evaluate(() => document.querySelector('.sc-wall-engine')?.innerText || '(no wall)')).slice(0, 300)); });
  await page.click('.nh-offer button:has-text("No thanks"), .tour-toast button:has-text("No thanks")', { timeout: 3000 }).catch(() => {});   // the first-run tour offer sits over the bar's right end
  ok(!(await viewBarShown()), 'no building open: the view bar waits (no levels yet)');
  await page.click('.sc-wall-engine button:has-text("New building")'); await page.waitForTimeout(800);
  await page.click('dialog[open] button:has-text("Create")'); await page.waitForTimeout(5000);
  await shot('1-building-empty');
  ok(!(await barShown()), 'Build › Building: BimCraft\'s own Draw bar is not drawn over the view');
  await page.waitForTimeout(800);
  // 2026-12-11: every filter group of the view comes (Annotations only, Sun shadows, Structure), each once, in the order of BimCraft's own bar. With only the first
  // one taken the bar swapped two of them on every frame (tools/super-test/viewbar-steady.mjs watches that).
  const VIEW_KIDS = ['level', 'viewkind', 'layout', 'annotations', 'sun', 'structure', 'aids'];
  ok(JSON.stringify(await viewKids()) === JSON.stringify(VIEW_KIDS), 'the view bar under the Building holds the level, the view, Plan / Split / 3D, the view\'s filter groups and the drawing aids (owner: option B): ' + JSON.stringify(await viewKids()));
  ok(await page.evaluate(() => { const b = document.querySelector('.sc-viewbar'); return b.getBoundingClientRect().height <= 34 && getComputedStyle(b).overflowX === 'auto'; }), 'one line, scrolling sideways when narrow');
  ok(await viewBarShown(), 'the view bar shows at the foot of the Building view');
  ok((await stripKids()).length === 0, 'the options strip holds no tool options while no tool runs');
  ok(await page.evaluate(() => { const b = [...document.querySelectorAll('.sc-view-app [data-model-layout]')]; return b.length === 3 && b.some(x => x.getAttribute('aria-pressed') === 'true'); }), 'Plan / Split / 3D (hidden with BimCraft\'s toolbar before) answer from the view bar');
  const stage = await page.evaluate(() => { const b = document.querySelector('[data-panel="bim"] [data-plan-canvas]').getBoundingClientRect(); const p = document.querySelector('[data-panel="bim"]').getBoundingClientRect(); return { canvasX: b.x, panelX: p.x }; });
  ok(Math.abs(stage.canvasX - stage.panelX) <= 2, 'the plan starts at the view\'s left edge (nothing pushes it right)');

  const geo = () => page.evaluate(() => { const r = s => { const b = document.querySelector(s)?.getBoundingClientRect(); return b ? [Math.round(b.x), Math.round(b.y), Math.round(b.width), Math.round(b.height)] : null; }; return JSON.stringify([r('.ws-options'), r('.sc-viewbar'), r('[data-panel="bim"] [data-plan-canvas]')]); });
  const geo0 = await geo();
  // the wall tool: the ribbon's Wall (the app's own tool behind it)
  await page.click('[data-ws-command][data-ws-block="ribbon"]:has-text("Wall") >> nth=0').catch(() => page.evaluate(() => document.querySelector('[data-mtool="wall"]').click()));
  await page.waitForTimeout(1000);
  ok(await page.evaluate(() => document.querySelector('[data-mtool="wall"]')?.getAttribute('aria-pressed') === 'true'), 'the wall tool runs');
  ok(JSON.stringify(await stripKids()) === JSON.stringify(['wall', 'typed']), 'its options and the typed length are in the options strip, alone: ' + JSON.stringify(await stripKids()));
  ok(JSON.stringify(await viewKids()) === JSON.stringify(VIEW_KIDS), 'the view controls stay in the view bar');
  ok((await geo()) === geo0, 'no layout shift when the tool starts (options strip, view bar and plan keep their boxes): ' + geo0 + ' / ' + (await geo()));
  ok(!(await barShown()), 'and nothing is drawn over the view');
  const sizes = await page.evaluate(() => [...document.querySelectorAll(':is(.sc-opt-app, .sc-view-app) select, .sc-opt-app input:not([type="checkbox"])')].filter(e => e.getClientRects().length).map(e => Math.round(e.getBoundingClientRect().height)));
  ok(sizes.length >= 5 && sizes.every(h => h <= 26), 'the controls are the strip\'s size (no field over 26 px high): ' + JSON.stringify(sizes));
  ok(await page.evaluate(() => { const o = document.querySelector('.ws-options'), b = o.getBoundingClientRect(); return b.height <= 40; }), 'the options strip stays one line high');
  await shot('2-building-wall');
  {
    const c = await page.evaluate(() => { const b = document.querySelector('[data-panel="bim"] [data-plan-canvas]').getBoundingClientRect(); return [b.x, b.y, b.width, b.height]; });
    // the plan's own picture: a wall drawn changes it (BimCraft's plan is a 2D canvas)
    const plan = () => page.evaluate(() => { const c = document.querySelector('[data-panel="bim"] [data-plan-canvas]'); try { return c.toDataURL().length + ':' + c.toDataURL().slice(-200); } catch { return ''; } });
    await page.mouse.move(c[0] + 5, c[1] + 5); await page.waitForTimeout(300);
    const before = await plan();
    await page.mouse.click(c[0] + c[2] * 0.3, c[1] + c[3] * 0.4); await page.waitForTimeout(400);
    await page.mouse.click(c[0] + c[2] * 0.7, c[1] + c[3] * 0.4); await page.waitForTimeout(600);
    await page.keyboard.press('Escape'); await page.waitForTimeout(600);
    await page.mouse.move(c[0] + 5, c[1] + 5); await page.waitForTimeout(400);
    ok(!!before && (await plan()) !== before, 'a wall is drawn with the options in the strip (the plan shows it)');
    await shot('3-building-drawn');
  }
  // the drawing aids in the view bar run the app's own handlers
  {
    const pressed = a => page.evaluate(a => document.querySelector(`.sc-view-app [${a}]`)?.getAttribute('aria-pressed'), a);
    const say = () => page.evaluate(() => document.querySelector('[data-panel="bim"] p.bc-status')?.textContent || '');
    for (const a of ['data-model-snap', 'data-model-ortho', 'data-model-osnap']) {
      const p0 = await pressed(a); await page.click(`.sc-view-app [${a}]`); await page.waitForTimeout(400);
      ok(p0 !== null && (await pressed(a)) !== p0, `${a}: a click in the view bar switches it in BimCraft (${p0} → ${await pressed(a)}): ${(await say()).slice(0, 60)}`);
      await page.click(`.sc-view-app [${a}]`); await page.waitForTimeout(300);
      ok((await pressed(a)) === p0, `${a}: and back`);
    }
    { const c = await page.evaluate(() => { const b = document.querySelector('[data-panel="bim"] [data-plan-canvas]').getBoundingClientRect(); return [b.x + b.width * .8, b.y + b.height * .8]; });
      await page.mouse.move(...c); const p0 = await pressed('data-model-ortho'); await page.keyboard.press('F8'); await page.waitForTimeout(400);
      ok((await pressed('data-model-ortho')) !== p0, 'F8 (BimCraft\'s key) still switches Ortho and the view bar shows it'); await page.keyboard.press('F8'); await page.waitForTimeout(300); }
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }).catch(() => null), page.click('.sc-view-app [data-model-print]')]);
    ok(!!dl && /\.pdf$/i.test(dl.suggestedFilename()), 'Print: BimCraft saves the plan as a PDF: ' + (dl ? dl.suggestedFilename() : 'nothing'));
    const dlg = async () => page.evaluate(() => [...document.querySelectorAll('dialog[open]')].map(d => d.getAttribute('aria-label') || d.querySelector('h2, h3')?.textContent || d.className).join(' | '));
    await page.click('.sc-view-app [data-model-cad]'); await page.waitForTimeout(800);
    ok(/DWG|DXF/.test(await dlg()), 'DWG / DXF: BimCraft\'s own export dialog opens: ' + await dlg());
    await page.evaluate(() => { for (const d of document.querySelectorAll('dialog[open]')) d.close(); });
    await page.click('.sc-view-app [data-res-sheetsopen]'); await page.waitForTimeout(800);
    ok(/Sheets/.test(await dlg()), 'Sheets: BimCraft\'s sheets open: ' + await dlg());
    await page.evaluate(() => { for (const d of document.querySelectorAll('dialog[open]')) d.close(); window.__opened = []; window.open = u => { window.__opened.push(String(u)); return null; }; });
    await page.click('.sc-view-app [data-res-takeoff]'); await page.waitForTimeout(800);
    ok(await page.evaluate(() => (window.__opened || []).some(u => /takeoffcraft\?handoff=/.test(u))), 'Takeoff: BimCraft hands the walls to TakeoffCraft (its own hand-off)');
    const c = await page.evaluate(() => { const b = document.querySelector('[data-panel="bim"] [data-plan-canvas]').getBoundingClientRect(); return [b.x + b.width * .5, b.y + b.height * .5]; });
    await page.mouse.move(...c); await page.mouse.wheel(0, 600); await page.waitForTimeout(500); await page.mouse.move(c[0], c[1] - 200);
    const before = await page.evaluate(() => document.querySelector('[data-panel="bim"] [data-plan-canvas]').toDataURL().length);
    await page.click('.sc-view-app [data-model-fit]'); await page.waitForTimeout(700); await page.mouse.move(c[0], c[1] - 200);
    ok((await page.evaluate(() => document.querySelector('[data-panel="bim"] [data-plan-canvas]').toDataURL().length)) !== before, 'Zoom to fit: the plan is fitted again');
    ok(await page.evaluate(() => [document.documentElement, document.body, document.querySelector('main.sc')].every(e => e.scrollTop === 0 && e.scrollLeft === 0)), 'the window did not scroll (no layout shift from the aids\' dialogs and downloads)');
    await shot('3b-view-bar-aids');
  }
  // another view: the rows go home
  await page.click('[data-panel-tab="cad"]');
  await page.waitForFunction(() => document.querySelector('[data-panel="cad"]')?.dataset.mount === 'ready', null, { timeout: 60000 }).catch(() => {}); await page.waitForTimeout(1500);
  ok((await stripKids()).length === 0 && (await viewKids()).length === 0 && await page.evaluate(() => !document.querySelector('.sc-viewbar')?.isConnected) && await page.evaluate(() => !!document.querySelector('[data-model-layout-group]')?.closest('[data-toolbar]') && !!document.querySelector('[data-modelbar] [data-mopts="wall"]') && !!document.querySelector('[data-modelbar] [data-model-level]') && !!document.querySelector('[data-modelbar] [data-mtyped-row]')), '2D drawing in front: the strip is empty and BimCraft\'s rows are home');
  ok(await page.evaluate(() => !!document.querySelector('[data-panel="cad"] .cc-tabs')?.getClientRects().length), 'the 2D drawing keeps its own Model / 3D tabs');
  await shot('4-2d-drawing');
  await page.click('[data-panel-tab="bim"]'); await page.waitForTimeout(1500);
  ok((await viewKids()).includes('level'), 'Building in front again: its view bar comes back with the level choice');
  // classic
  await page.evaluate(() => window.ccShellWorkspace?.set('standard')); await page.waitForTimeout(1500);
  ok(await page.evaluate(() => !!document.querySelector('[data-modelbar] [data-mopts="wall"]') && !!document.querySelector('[data-modelbar] [data-model-level]') && !!document.querySelector('[data-modelbar] [data-mtyped-row]') && !!document.querySelector('[data-model-layout-group]')?.closest('[data-toolbar]') && !!document.querySelector('[data-modelbar] .bc-mb-right') && !!document.querySelector('[data-modelbar] .bc-ao') && !document.querySelector('[data-sc-stand], .sc-bar-stand') && !document.querySelector('.sc-viewbar')?.isConnected), 'the classic layout: every row, Plan / Split / 3D, the annotation filter and the drawing aids are home in BimCraft\'s bars, no stand-in left, no view bar');
  ok(await barShown(), 'and BimCraft shows its own bar');
  await shot('5-classic');
  await page.evaluate(() => window.ccShellWorkspace?.set('pro-cad1')); await page.waitForTimeout(6000);   // the test account's layout choice syncs to the account: leave it on PRO-cad1, or the next run starts classic
} finally { await browser.close(); admin('down'); }
const bad = errors.filter(e => !/ResizeObserver|fetching the script/.test(e));
ok(!bad.length, 'no page errors: ' + bad.slice(0, 3).join(' / '));
console.log(`build-options: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
