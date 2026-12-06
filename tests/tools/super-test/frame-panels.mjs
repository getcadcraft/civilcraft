// SPDX-License-Identifier: Apache-2.0
// SuperCad Studio's framed app (ModelCraft, the one app in an <iframe>: mounts.inc) and the panel wall, 2026-12-06 (owner: "panels should be in the left
// panel space"). The real lab page (/supercad/app#editor) as the shared test admin, layout PRO-cad1, the Model workspace's 3D model view:
//   - the app's left panel (Entity info, Browser / Outliner) is drawn in the host's left wall, over the wall's stand-in; its column is the drawing's
//   - the frame has no second title bar, ribbon, options line or status bar
//   - the frame takes the pointer only over the view and the stand-in (the host's Properties under it stays the host's)
//   - a pick in the canvas fills the panel's Entity info; Browser / Outliner switch; the wall torn off to a window and back keeps it working
//   - another view gives the panel back; the classic layout leaves nothing behind
//   node tools/super-test/frame-panels.mjs [--shots <dir>]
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
  const box = (sel, f = page) => f.evaluate(s => { const e = document.querySelector(s); if (!e || !e.getClientRects().length) return null; const b = e.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height }; }, sel);
  const near = (a, b, d = 2) => !!a && !!b && Math.abs(a.x - b.x) <= d && Math.abs(a.y - b.y) <= d && Math.abs(a.w - b.w) <= d && Math.abs(a.h - b.h) <= d;
  const frame = () => page.frames().find(f => /modelcraft/.test(f.url()));
  /** a box inside the frame, in the page's coordinates */
  const inFrame = async sel => { const fb = await box('iframe[data-sc-frame="model"]'), b = await box(sel, frame()); return fb && b ? { x: fb.x + b.x, y: fb.y + b.y, w: b.w, h: b.h } : null; };
  const hit = (x, y) => page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return e ? (e.matches('iframe[data-sc-frame]') ? 'frame' : 'host') : null; }, [x, y]);
  const adopted = () => page.evaluate(() => { const f = document.querySelector('iframe[data-sc-frame="model"]'); try { return f.contentDocument.documentElement.classList.contains('sc-wall-out') && !!document.querySelector('.ws-properties [data-sc-wall-frame="model"]'); } catch { return false; } });

  await page.goto('https://getcadcraft.com/supercad/app#editor', { waitUntil: 'load' });
  await page.waitForFunction(() => window.superWindow && window.superWindow.ready, null, { timeout: 40000 }); await page.evaluate(() => window.superWindow.ready);
  ok(await page.evaluate(() => document.body.classList.contains('ws-layout-pro-cad1')), 'the window is in PRO-cad1');
  // Project browser › Model › 3D model (the test account's window is synced: when an earlier run left Model off the list, the window's own call)
  if (await page.locator('[data-pb-panel="model"]').count()) await page.click('[data-pb-panel="model"]'); else await page.evaluate(() => { const w = window.superWindow; w.M.showPanel(w.state, 'model'); w.M.setActiveTab(w.state, 'model'); w.render(); });
  await page.waitForFunction(() => document.querySelector('[data-panel="model"]')?.dataset.mount === 'ready', null, { timeout: 90000 });
  await page.waitForFunction(() => { const f = document.querySelector('iframe[data-sc-frame="model"]'); try { return !!f.contentWindow.modelcraft && f.contentDocument.documentElement.classList.contains('sc-wall-out'); } catch { return false; } }, null, { timeout: 40000 }).catch(() => {});
  await page.waitForTimeout(1500);
  await shot('1-3d-model');

  // ---- the panel is in the wall, not in the view
  const stand = await box('.ws-properties [data-sc-wall-frame="model"]'), aside = await inFrame('main aside[data-sc-wall-panel]'), slot = await box('[data-panel="model"]');
  ok(await adopted(), 'the frame\'s page is told its panel is in the wall (html.sc-wall-out) and the wall holds the stand-in');
  ok(near(stand, aside), `the app's left panel is drawn exactly over the wall's stand-in: ${JSON.stringify(stand)} vs ${JSON.stringify(aside)}`);
  ok(!!aside && !!slot && aside.x + aside.w <= slot.x + 1, 'and it is left of the view, not inside it');
  ok(await frame().evaluate(() => getComputedStyle(document.querySelector('main')).gridTemplateColumns.split(' ')[0] === '0px'), 'its column in the app is given to the drawing');
  const canvas = await inFrame('canvas.mc-canvas');
  ok(!!canvas && Math.abs(canvas.x - slot.x) <= 2, 'the canvas starts at the view\'s left edge: no gap');
  ok(await page.evaluate(() => [...document.querySelectorAll('[data-sc-wall-engine] > .sc-wall-note')].every(n => n.hidden)), 'no "stays inside the view" note while the panel is in the wall');
  ok(await frame().evaluate(() => !!document.querySelector('aside.mc-left .ws-palettes')), 'the panel holds the layout\'s palettes (Entity info over Browser)');

  // ---- nothing doubled
  ok(await frame().evaluate(() => ['.ws-ribbon', '.ws-titlebar', '.ws-optionsbar', '.ws-statusbar', '.ws-menubar', 'body > .app-bar'].every(s => [...document.querySelectorAll(s)].every(e => !e.getClientRects().length))), 'the frame has no second title bar, ribbon, options line, menu bar or status bar');
  ok(await page.evaluate(() => document.querySelectorAll('.ws-properties [data-sc-wall-frame]').length === 1), 'the wall holds the panel once');

  // ---- the pointer: the frame only over the view and the stand-in
  const props = await box('[data-sc-wall-props]');
  ok(!!stand && await hit(stand.x + stand.w / 2, stand.y + 40) === 'frame', 'a click on the panel reaches the app');
  ok(!!props && props.h > 0 ? await hit(props.x + props.w / 2, Math.min(props.y + 10, 940)) === 'host' : true, 'a click on the host\'s Properties under it stays the host\'s');
  const tabs = await box('.ws-palettes .ws-lower-tabs, .sc-pb, [data-sc-browser]');
  ok(!!tabs && await hit(tabs.x + 20, tabs.y + 5) === 'host' || !tabs, 'the host\'s Project browser stays the host\'s');

  // ---- a pick in the canvas fills the panel's Entity info (the app's own rectangle tool and select tool, by mouse and keys)
  {
    const c = await inFrame('canvas.mc-over');
    const at = (fx, fy) => [c.x + c.w * fx, c.y + c.h * fy];
    await page.mouse.click(...at(0.5, 0.9)); await page.keyboard.press('Escape');
    await page.keyboard.press('r');
    await page.mouse.click(...at(0.35, 0.6)); await page.waitForTimeout(200);
    await page.mouse.click(...at(0.6, 0.75)); await page.waitForTimeout(400);
    await page.keyboard.press('Space'); await page.waitForTimeout(300);
    await page.mouse.click(...at(0.48, 0.68)); await page.waitForTimeout(800);
    const picked = await frame().evaluate(() => window.modelcraft.host.sel.length);
    const txt = await frame().evaluate(() => document.querySelector('aside[data-sc-wall-panel] .ws-palettes')?.innerText || '');
    ok(picked === 1, 'the face drawn in the canvas is picked: ' + picked);
    ok(/Area/.test(txt) && /sq ft|m²|ft²/.test(txt), 'the wall\'s panel shows the pick\'s Entity info (its area): ' + txt.slice(0, 80).replace(/\n/g, ' | '));
    // and the text is really where the wall is: the app's element at the stand-in's spot is inside its panel
    const st = await box('.ws-properties [data-sc-wall-frame="model"]'), fb = await box('iframe[data-sc-frame="model"]');
    ok(await frame().evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest('aside[data-sc-wall-panel]'), [st.x - fb.x + st.w / 2, st.y - fb.y + 30]), 'the panel is what shows at the wall\'s place');
    await shot('2-picked');
  }

  // ---- Browser / Outliner switch (clicked where the wall shows them)
  const tabAt = async name => { const b = await frame().evaluate(n => { const t = [...document.querySelectorAll('aside[data-sc-wall-panel] [role="tab"], aside[data-sc-wall-panel] [data-ws-lower]')].find(e => e.textContent.trim() === n); if (!t) return null; const r = t.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, name); const fb = await box('iframe[data-sc-frame="model"]'); return b && fb ? [fb.x + b.x, fb.y + b.y] : null; };
  const selected = name => frame().evaluate(n => { const t = [...document.querySelectorAll('aside[data-sc-wall-panel] [role="tab"], aside[data-sc-wall-panel] [data-ws-lower]')].find(e => e.textContent.trim() === n); return !!t && (t.getAttribute('aria-selected') === 'true' || t.classList.contains('is-on')); }, name);
  {
    const o = await tabAt('Outliner');
    ok(!!o, 'the Outliner tab is in the wall\'s panel');
    if (o) { await page.mouse.click(...o); await page.waitForTimeout(300); }
    ok(await selected('Outliner'), 'a click on Outliner in the wall opens it');
    const b = await tabAt('Browser'); if (b) { await page.mouse.click(...b); await page.waitForTimeout(300); }
    ok(await selected('Browser'), 'and Browser opens again');
  }

  // ---- the wall torn off to a window of its own and back
  {
    await page.click('.sc-aside [data-ws-grip="wall"] .ws-popout-menu');
    const [win] = await Promise.all([page.waitForEvent('popup', { timeout: 15000 }), page.click('.shell-panel-menu [role="menuitem"]')]);
    await win.waitForTimeout(1200);
    ok(!(await adopted()), 'the wall in another window: the frame\'s panel goes home in the view (a frame cannot follow it there)');
    ok(await frame().evaluate(() => getComputedStyle(document.querySelector('main')).gridTemplateColumns.split(' ')[0] !== '0px' && !!document.querySelector('aside.mc-left')?.getClientRects().length), 'and takes its column again');
    ok(await win.evaluate(() => { const n = document.querySelector('.sc-wall-note'); return !!n && !n.hidden && /window of its own/.test(n.textContent); }), 'the torn-off wall says the panel stays inside the view');
    ok(await frame().evaluate(() => /Area/.test(document.querySelector('aside.mc-left .ws-palettes')?.innerText || '')), 'the panel kept the pick');
    await shot('3-wall-away');
    await page.click('.sc-wall-away'); await page.waitForTimeout(800);
    ok(win.isClosed() && await adopted(), '"Panel away" brings the wall home and the panel into it again');
    const st = await box('.ws-properties [data-sc-wall-frame="model"]'), as = await inFrame('main aside[data-sc-wall-panel]');
    ok(near(st, as), 'back over the stand-in');
    ok(await frame().evaluate(() => /Area/.test(document.querySelector('aside[data-sc-wall-panel] .ws-palettes')?.innerText || '')), 'with the pick still shown');
    const o = await tabAt('Outliner'); if (o) { await page.mouse.click(...o); await page.waitForTimeout(300); }
    ok(await selected('Outliner'), 'and its tabs still answer');
    const b = await tabAt('Browser'); if (b) { await page.mouse.click(...b); await page.waitForTimeout(200); }
  }

  // ---- scrolling the wall: the panel moves with it and is cut where the wall is cut
  {
    const sc = await page.evaluate(() => { const st = document.querySelector('[data-sc-wall-frame="model"]'); let p = st.parentElement; while (p && !/(auto|scroll)/.test(getComputedStyle(p).overflowY)) p = p.parentElement; if (!p || p.scrollHeight <= p.clientHeight) return false; p.scrollTop = 60; return true; });
    if (sc) {
      await page.waitForTimeout(300);
      const st = await box('.ws-properties [data-sc-wall-frame="model"]'), as = await inFrame('main aside[data-sc-wall-panel]');
      ok(near(st, as), 'a scrolled wall: the panel follows its stand-in');
      await page.evaluate(() => { const st = document.querySelector('[data-sc-wall-frame="model"]'); let p = st.parentElement; while (p && !/(auto|scroll)/.test(getComputedStyle(p).overflowY)) p = p.parentElement; p.scrollTop = 0; });
    }
  }

  // ---- another view gives the panel back; the 3D model takes it again
  await page.evaluate(() => { const w = window.superWindow; w.M.showPanel(w.state, 'part'); w.M.setActiveTab(w.state, 'part'); w.render(); });
  await page.waitForFunction(() => { const f = document.querySelector('iframe[data-sc-frame="model"]'); try { return !f.contentDocument.documentElement.classList.contains('sc-wall-out'); } catch { return true; } }, null, { timeout: 20000 }).catch(() => {});
  ok(!(await adopted()) && await page.evaluate(() => !document.querySelector('[data-sc-wall-frame]')), 'another view in front: the frame gives the wall back');
  await page.evaluate(() => { const w = window.superWindow; w.M.showPanel(w.state, 'model'); w.M.setActiveTab(w.state, 'model'); w.render(); });
  await page.waitForFunction(() => { const f = document.querySelector('iframe[data-sc-frame="model"]'); try { return f.contentDocument.documentElement.classList.contains('sc-wall-out'); } catch { return false; } }, null, { timeout: 20000 }).catch(() => {});
  ok(await adopted(), 'the 3D model in front again: its panel is back in the wall');

  // ---- the classic layout leaves nothing behind
  await page.evaluate(() => window.ccShellWorkspace?.set('standard')); await page.waitForTimeout(1200);
  ok(!(await adopted()) && await page.evaluate(() => { const f = document.querySelector('iframe[data-sc-frame="model"]'); return !document.querySelector('[data-sc-wall-frame]') && !f.style.clipPath && !f.classList.contains('is-wall'); }), 'the classic layout: no stand-in, no clip, the frame is the view\'s alone');
  ok(await frame().evaluate(() => !!document.querySelector('aside.mc-left')?.getClientRects().length && getComputedStyle(document.querySelector('main')).gridTemplateColumns.split(' ')[0] !== '0px'), 'and the app shows its own panel in the view');
  await shot('4-classic');
  await page.evaluate(() => window.ccShellWorkspace?.set('pro-cad1')); await page.waitForTimeout(6000);   // the test account's layout choice syncs to the account: leave it on PRO-cad1, or the next run starts classic
} finally { await browser.close(); admin('down'); }
const bad = errors.filter(e => !/ResizeObserver|fetching the script/.test(e));
ok(!bad.length, 'no page errors: ' + bad.slice(0, 3).join(' / '));
console.log(`frame-panels: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
