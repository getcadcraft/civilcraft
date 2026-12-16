#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// runs-as: root
// time-limit: 300
/**
 * browser-addon-calls.mjs — lane VX.8 (add-on API 1.8: calls add-ons were missing) in the lab page https://getcadcraft.com/lab/cadcraft, in the classic
 * style and in PRO-cad1, reduced motion on. What reading the code leaves open: the real key listener (bare letters with an add-on layout on, ":"
 * to the command line, a Ctrl key), the nested tool column (press and hold, right-click, ArrowRight, Escape), the zero point with no undo step,
 * and a dashed stroke on the real canvas. The test add-on tools/addons-test/addon-calls/calls goes into THIS throwaway browser only. Shots: tmp/vx/api-gaps/.
 *   flock -w 3600 /var/lock/vx-browser.lock timeout 300 node tools/addons-test/browser-addon-calls.mjs [--layouts standard,pro-cad1]
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const FIX_ROOT = path.join(ROOT, 'tools/addons-test/addon-calls');
const SHOTS = path.join(ROOT, 'tmp/vx/api-gaps'); fs.mkdirSync(SHOTS, { recursive: true });
const argv = process.argv.slice(2);
const LAYOUTS = (argv.includes('--layouts') ? argv[argv.indexOf('--layouts') + 1] : 'standard,pro-cad1').split(',');
const ID = 'test.calls';
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const b = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((x, y) => parseInt(y.split('-')[1]) - parseInt(x.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, b, s)).find((p) => fs.existsSync(p));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const { cookie } = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', 'tools/addons-test/admin.php', 'session'], { cwd: ROOT }).toString());
const errors = [];

async function runLayout(layout) {
  console.log('\n== ' + layout);
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1100 }, serviceWorkers: 'block', reducedMotion: 'reduce' });
  const [cn, cv] = cookie.split('=');
  await ctx.addCookies([{ name: cn, value: cv, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(layout + ': ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/429/.test(m.text())) errors.push(layout + ' console: ' + m.text().slice(0, 200)); });
  const FIXED = new Set(['index.json', ...fs.readdirSync(FIX_ROOT).filter((d) => fs.statSync(path.join(FIX_ROOT, d)).isDirectory())]);
  await page.route(/\/assets\/apps\/cadcraft\/dev\/addons\/([^?]+)(\?.*)?$/, async (route) => {
    const rel = decodeURIComponent(new URL(route.request().url()).pathname.replace(/^.*\/dev\/addons\//, ''));
    if (!FIXED.has(rel.split('/')[0])) return route.continue();
    const f = path.join(FIX_ROOT, rel);
    if (!f.startsWith(FIX_ROOT + path.sep) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return route.fulfill({ status: 404, body: 'not found' });
    await route.fulfill({ status: 200, contentType: f.endsWith('.json') ? 'application/json' : 'text/javascript', body: fs.readFileSync(f) });
  });
  // the style is the person's stored choice (not the ?workspace= pin: a pinned style cannot be switched away from by an add-on's layout)
  const url = 'https://getcadcraft.com/lab/cadcraft';
  await page.goto(url, { waitUntil: 'load', timeout: 40000 });
  await page.evaluate((lay) => { for (const k of ['cc-addons:cadcraft', 'cc-workspace', 'cc-workspace-app', 'cc-workspace-files', 'cc-workspace-every']) localStorage.removeItem(k); localStorage.setItem('cc-newhere', 'done'); localStorage.setItem('cc-tours', 'off'); localStorage.setItem('cc-workspace', lay); }, layout);
  await page.reload({ waitUntil: 'load', timeout: 40000 });
  await page.waitForFunction(() => window.ccAddons && window.cadcraft && window.ccAddons.list().some((a) => a.id === 'test.calls' && a.state === 'active') && window.__testCalls && window.__callsHandle, null, { timeout: 40000 }).catch(() => {});
  const st = await page.evaluate(() => window.ccAddons?.list().find((a) => a.id === 'test.calls') || null);
  for (let i = 0; i < 4; i++) { const d = await page.$('[data-autosave-discard]:visible'); if (!d) break; await d.click().catch(() => {}); await page.waitForTimeout(150); }
  ok(st?.state === 'active', 'the test add-on is active on API 1.8', JSON.stringify(st));
  if (st?.state !== 'active') { await ctx.close(); return; }
  await page.waitForTimeout(1200);
  const over = await page.evaluate(() => { const r = document.querySelector('canvas[data-over]').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
  const cmdValue = () => page.evaluate(() => document.querySelector('[data-cmd-input]')?.value ?? null);
  const clearLine = () => page.evaluate(() => { const i = document.querySelector('[data-cmd-input]'); if (i) { i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); i.blur(); } });
  const hover = () => page.mouse.move(over.x + over.w / 2, over.y + over.h / 2);

  // --- keys (the real listener). Before the add-on's layout is on, a bare letter is the command line's.
  await page.evaluate(() => { window.__hits = []; const k = window.__testCalls.keys; window.__offQ = k.bind({ key: 'q', layout: true, label: 'Q key', run: () => window.__hits.push('q') }); window.__offK = k.bind({ key: 'Ctrl+Shift+K', label: 'Chord', run: () => window.__hits.push('ctrl-shift-k') }); window.__offF = k.bind({ key: 'F6', when: 'canvas', label: 'F six', run: () => window.__hits.push('f6') }); });
  ok(await page.evaluate(() => typeof window.__offQ === 'function' && typeof window.__offK === 'function' && typeof window.__offF === 'function'), 'a bare letter (layout: true), a Ctrl chord and F6 were all bound');
  await hover(); await page.keyboard.press('q');
  ok(await page.evaluate(() => window.__hits.length) === 0 && (await cmdValue()) === 'q', 'layout not on: "q" goes to the command line as before', await cmdValue());
  await clearLine(); await page.waitForTimeout(150);
  await hover(); await page.keyboard.press('Control+Shift+K');
  ok((await page.evaluate(() => window.__hits.join())) === 'ctrl-shift-k', 'Ctrl+Shift+K runs the add-on\'s function', await page.evaluate(() => JSON.stringify({ hits: window.__hits, active: document.activeElement?.tagName + '.' + document.activeElement?.className, dlg: !!document.querySelector('dialog[open]'), bound: window.__testCalls.keys.list?.().length })));
  await page.keyboard.press('F6');
  ok((await page.evaluate(() => window.__hits.join())) === 'ctrl-shift-k,f6', 'F6 with the pointer over the drawing runs (when: canvas)');
  await page.mouse.move(over.x + over.w + 5 > 1590 ? 5 : over.x + over.w + 5, 5);
  await page.keyboard.press('F6');
  ok((await page.evaluate(() => window.__hits.length)) === 2, 'F6 with the pointer away from the drawing does nothing');
  await page.evaluate(() => { window.__hits.length = 0; });

  // --- the layout on
  const used = await page.evaluate(() => window.__callsHandle.use());
  ok(used === true, 'the add-on\'s layout is used (' + layout + ' before it)', JSON.stringify(await page.evaluate(() => ({ why: window.__callsHandle.why?.(), pinned: window.ccWorkspaceEngine?.pinned?.() }))));
  await page.waitForFunction((k) => window.ccWorkspaceEngine?.layout === k, await page.evaluate(() => window.__callsHandle.key), { timeout: 10000 }).catch(() => {});
  await page.waitForTimeout(900);
  await hover(); await page.keyboard.press('q');
  ok((await page.evaluate(() => window.__hits.join())) === 'q' && (await cmdValue()) === '', 'layout on: "q" runs the add-on\'s function and the command line stays empty', await cmdValue());
  await page.keyboard.press(':'); await page.keyboard.type('q'); 
  ok((await page.evaluate(() => window.__hits.length)) === 1 && (await cmdValue()) === 'q', '":" then "q": the letter reaches the command line, the key does not run', await cmdValue());
  await clearLine(); await page.waitForTimeout(150);
  await hover(); await page.keyboard.press('q');
  ok((await page.evaluate(() => window.__hits.length)) === 2, 'after Escape the letter is the add-on\'s again');
  await page.screenshot({ path: path.join(SHOTS, 'calls-layout-' + layout + '.png') });

  // --- the nested tool column
  const nest = await page.evaluate(() => { const m = document.querySelector('.ws-addon-nest-main'); const r = m?.getBoundingClientRect(); return m ? { label: m.getAttribute('aria-label'), haspopup: m.getAttribute('aria-haspopup'), x: r.x + r.width / 2, y: r.y + r.height / 2, fly: document.querySelector('.ws-addon-fly')?.hidden, plain: document.querySelectorAll('.ws-addon-tool').length } : null; });
  ok(nest && nest.label === 'Tool A' && nest.haspopup === 'true' && nest.fly === true, 'the nested group is one button showing the first tool, fly-out closed', JSON.stringify(nest));
  ok(await page.evaluate(() => document.querySelector('.ws-addon-nest-main').title) === 'Tool A (A)', 'the button\'s tooltip names the tool and its key');
  await page.mouse.click(nest.x, nest.y); await page.waitForTimeout(200);
  ok((await page.evaluate(() => window.__callsRan.join())) === 'CALLA', 'a click runs the tool shown');
  await page.mouse.move(nest.x, nest.y); await page.mouse.down(); await page.waitForTimeout(650); await page.mouse.up(); await page.waitForTimeout(250);
  ok(await page.evaluate(() => !document.querySelector('.ws-addon-fly').hidden) && (await page.evaluate(() => window.__callsRan.join())) === 'CALLA', 'press and hold opens the fly-out and does not run the tool');
  const rowsInfo = await page.evaluate(() => [...document.querySelectorAll('.ws-addon-fly .ws-addon-row')].map((r) => ({ name: r.querySelector('.ws-addon-name')?.textContent, key: r.querySelector('.ws-addon-key')?.textContent || '', icon: !!r.querySelector('svg, .bi, i') })));
  ok(rowsInfo.length === 4 && rowsInfo[0].name === 'Tool A' && rowsInfo[0].key === 'A' && rowsInfo[2].key === '' && rowsInfo[3].key === 'W' && rowsInfo.every((r) => r.icon), 'the fly-out lists each tool with icon, name and key', JSON.stringify(rowsInfo));
  const flyBox = await page.evaluate(() => { const f = document.querySelector('.ws-addon-fly'), r = f.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, vw: innerWidth, vh: innerHeight, pos: getComputedStyle(f).position, note: f.querySelector('.ws-addon-note')?.textContent || '' }; });
  ok(flyBox.pos === 'fixed' && flyBox.x >= 0 && flyBox.y >= 0 && flyBox.x + flyBox.w <= flyBox.vw && flyBox.y + flyBox.h <= flyBox.vh && flyBox.x > nest.x, 'the fly-out sits beside the column, whole inside the window', JSON.stringify(flyBox));
  ok(flyBox.note === 'Keys work over the drawing.', 'the note line is under the list');
  await page.screenshot({ path: path.join(SHOTS, 'calls-flyout-' + layout + '.png'), clip: { x: Math.max(0, nest.x - 80), y: Math.max(0, nest.y - 40), width: 420, height: 260 } });
  await page.keyboard.press('Escape'); await page.waitForTimeout(150);
  ok(await page.evaluate(() => document.querySelector('.ws-addon-fly').hidden && document.activeElement === document.querySelector('.ws-addon-nest-main')), 'Escape closes it and focus is back on the button');
  await page.keyboard.press('ArrowRight'); await page.waitForTimeout(150);
  ok(await page.evaluate(() => !document.querySelector('.ws-addon-fly').hidden && document.activeElement?.getAttribute('aria-label') === 'Tool A' && !!document.activeElement.closest('.ws-addon-fly')), 'ArrowRight opens it, focus on the tool in use');
  console.log('       focus after ArrowRight: ' + await page.evaluate(() => document.activeElement?.className + ' in ' + (document.activeElement?.closest('.ws-addon-fly') ? 'fly' : 'column')));
  await page.keyboard.press('ArrowDown');
  console.log('       focus after ArrowDown: ' + await page.evaluate(() => document.activeElement?.getAttribute('aria-label') + ' in ' + (document.activeElement?.closest('.ws-addon-fly') ? 'fly' : 'column')));
  await page.keyboard.press('Enter'); await page.waitForTimeout(250);
  const after = await page.evaluate(() => ({ label: document.querySelector('.ws-addon-nest-main').getAttribute('aria-label'), hidden: document.querySelector('.ws-addon-fly').hidden, ran: window.__callsRan.join(), focus: document.activeElement === document.querySelector('.ws-addon-nest-main') }));
  ok(after.label === 'Tool B' && after.hidden && after.ran === 'CALLA,CALLB' && after.focus, 'arrow + Enter runs the second tool, closes, and the button now shows it', JSON.stringify(after));
  await page.mouse.click(nest.x, nest.y, { button: 'right' }); await page.waitForTimeout(200);
  ok(await page.evaluate(() => !document.querySelector('.ws-addon-fly').hidden), 'right-click opens it');
  await page.mouse.click(over.x + over.w / 2, over.y + over.h / 2); await page.waitForTimeout(150);
  ok(await page.evaluate(() => document.querySelector('.ws-addon-fly').hidden), 'a click elsewhere closes it');
  await page.keyboard.press('Escape');


  // --- VX.8c: follows a tool started another way, setActive, remembered between sessions, two columns in a short window
  await page.evaluate(() => window.__callsWait.start()); await page.waitForTimeout(400);
  ok(await page.evaluate(() => window.__callsCol.active('shapes')) === 'wait' && await page.evaluate(() => document.querySelector('.ws-addon-nest-main').getAttribute('aria-label')) === 'Tool Wait', 'a tool started from code (not a click) moves the group button to it');
  await page.evaluate(() => window.cadcraft.engine ? window.cadcraft.engine.escape() : 0); await page.waitForTimeout(300);
  ok(await page.evaluate(() => window.__callsCol.setActive('c') === true && window.__callsCol.active('shapes') === 'c' && window.__callsCol.setActive('zzz') === false), 'column.setActive(id) says the tool by hand; an unknown id is false');
  ok(await page.evaluate(() => window.__callsRan.join()) === 'CALLA,CALLB', 'setActive and following run nothing');
  await page.evaluate(() => window.__callsCol.setActive('b'));
  await page.screenshot({ path: path.join(SHOTS, 'calls-short-1280x720-' + layout + '.png'), clip: { x: 0, y: 0, width: 640, height: 720 } }).catch(() => {});
  await page.setViewportSize({ width: 1280, height: 720 }); await page.waitForTimeout(600);
  const two = await page.evaluate(() => { const g = document.querySelector('.ws-addon-group:nth-child(3)'), n = document.querySelector('.ws-addon-tools'), cols = getComputedStyle(g).gridTemplateColumns.split(' ').length; const bs = [...g.querySelectorAll('.ws-addon-tool')].map((b) => Math.round(b.getBoundingClientRect().x)); const st = n.closest('.ws-stage-left'); return { cols, xs: [...new Set(bs)].length, navW: Math.round(n.getBoundingClientRect().width), clipped: [...document.querySelectorAll('.ws-addon-tools button')].some((b) => { const r = b.getBoundingClientRect(); return r.right > st.getBoundingClientRect().right + 1; }), scroll: st.scrollHeight > st.clientHeight, over: st.scrollHeight, h: st.clientHeight }; });
  ok(two.cols === 2 && two.xs === 2 && !two.clipped, '1280x720: the column flows into two columns, nothing clipped sideways', JSON.stringify(two));
  await page.screenshot({ path: path.join(SHOTS, 'calls-720-' + layout + '.png') });
  await page.setViewportSize({ width: 1280, height: 420 }); await page.waitForTimeout(600);
  const short = await page.evaluate(() => { const st = document.querySelector('.ws-addon-tools').closest('.ws-stage-left'); const g = document.querySelector('.ws-addon-group:nth-child(3)'); const before = st.scrollTop; st.scrollTop = 99999; const moved = st.scrollTop > before; const last = [...document.querySelectorAll('.ws-addon-tools button')].at(-1).getBoundingClientRect(), box = st.getBoundingClientRect(); return { cols: getComputedStyle(g).gridTemplateColumns.split(' ').length, can: st.scrollHeight > st.clientHeight, moved, lastIn: last.bottom <= box.bottom + 1 && last.top >= box.top - 1 }; });
  ok(short.cols === 2 && short.can && short.moved && short.lastIn, '420 px high: two columns, the column scrolls to its last tool', JSON.stringify(short));
  await page.mouse.click(0, 0); await page.evaluate(() => window.scrollTo(0, 0));
  const nm = await page.evaluate(() => { const m = document.querySelector('.ws-addon-nest-main'); m.scrollIntoView({ block: 'center' }); const r = m.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  await page.mouse.click(nm.x, nm.y, { button: 'right' }); await page.waitForTimeout(250);
  const f420 = await page.evaluate(() => { const f = document.querySelector('.ws-addon-fly'), r = f.getBoundingClientRect(); return { hidden: f.hidden, top: r.top, bottom: r.bottom, left: r.left, right: r.right, vw: innerWidth, vh: innerHeight }; });
  ok(!f420.hidden && f420.top >= 0 && f420.bottom <= f420.vh && f420.right <= f420.vw, '420 px high: the fly-out opens whole inside the window', JSON.stringify(f420));
  await page.screenshot({ path: path.join(SHOTS, 'calls-420-' + layout + '.png') });
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 1600, height: 1100 }); await page.waitForTimeout(500);
  // remembered between sessions: Tool B was set last; a new page load starts on it
  await page.reload({ waitUntil: 'load', timeout: 40000 });
  await page.waitForFunction(() => window.ccAddons && window.cadcraft && window.ccAddons.list().some((a) => a.id === 'test.calls' && a.state === 'active') && window.__callsHandle, null, { timeout: 40000 }).catch(() => {});
  for (let i = 0; i < 4; i++) { const d = await page.$('[data-autosave-discard]:visible'); if (!d) break; await d.click().catch(() => {}); await page.waitForTimeout(150); }
  await page.waitForTimeout(800);
  await page.evaluate(() => { if (!window.__callsHandle.isOn()) window.__callsHandle.use(); }); await page.waitForTimeout(1200);
  ok((await page.evaluate(() => document.querySelector('.ws-addon-nest-main')?.getAttribute('aria-label') || null)) === 'Tool B', 'a new session: the group button starts on the tool used last (Tool B), not the first');

  // --- the zero point with no undo step
  const r0 = await page.evaluate(() => { const d = window.cadcraft.doc, n = d.undoStack.length; window.__testCalls.rulers.setOrigin({ x: 12, y: 34 }, { undo: false }); return { n, n2: d.undoStack.length, o: d.meta.guides?.origins?.model, dirty: d.dirty }; });
  ok(r0.n === r0.n2 && r0.o && r0.o.x === 12 && r0.o.y === 34, 'setOrigin with { undo: false }: no undo step', JSON.stringify(r0));
  await page.evaluate(() => window.__testCalls.rulers.setOrigin(null, { undo: false }));

  // --- a dashed stroke on the real canvas
  const dash = await page.evaluate(() => {
    const { doc, view } = window.cadcraft;
    let id; doc.change('t', () => { id = doc.add({ type: 'line', layer: '0', x1: 0, y1: 0, x2: 100, y2: 0 }).id; });
    window.__testCalls.strokes.set([id], { cap: 'butt', dash: [8, 8] });
    view.fit(); return id;
  });
  await page.waitForTimeout(700);
  const runs = await page.evaluate(() => {
    const { view } = window.cadcraft, p = view.toScreen ? view.toScreen(50, 0) : null;
    const cs = [...document.querySelectorAll('canvas')].filter((c) => c.width > 300);
    let best = 0;
    for (const c of cs) {
      const g = c.getContext('2d'); if (!g) continue;
      const k = c.width / c.getBoundingClientRect().width, y = Math.round((p ? p.y : c.height / 2 / k) * k);
      let data; try { data = g.getImageData(0, Math.max(0, y - 1), c.width, 3).data; } catch { continue; }
      let n = 0, on = false; const bg = [data[0], data[1], data[2]];
      for (let x = 0; x < c.width; x++) { const i = (1 * c.width + x) * 4, d = Math.abs(data[i] - bg[0]) + Math.abs(data[i + 1] - bg[1]) + Math.abs(data[i + 2] - bg[2]); const hit = d > 120; if (hit && !on) n++; on = hit; }
      best = Math.max(best, n);
    }
    return best;
  });
  ok(runs >= 4, 'the line is drawn dashed on the real canvas (' + runs + ' dashes counted along it)', String(runs));
  await page.screenshot({ path: path.join(SHOTS, 'calls-dash-' + layout + '.png'), clip: { x: over.x, y: over.y, width: over.w, height: Math.min(over.h, 500) } });

  // --- switched off: the keys go
  await page.evaluate(() => { window.__hits = []; window.__testCalls.keys.bind({ key: 'Ctrl+Shift+K', label: 'Chord', run: () => window.__hits.push('ctrl-shift-k') }); });   // the page was reloaded above: bind again
  await hover(); await page.keyboard.press('Control+Shift+K');
  ok((await page.evaluate(() => window.__hits.join())) === 'ctrl-shift-k', 'after the reload the bound chord runs again');
  await page.evaluate(() => { window.__hits.length = 0; });
  await page.evaluate((id) => window.ccAddons.loader.setEnabled(id, false), ID);
  await page.waitForTimeout(600);
  await hover(); await page.keyboard.press('Control+Shift+K');
  ok((await page.evaluate(() => window.__hits.includes('ctrl-shift-k'))) === false, 'switched off: Ctrl+Shift+K no longer runs the add-on\'s function');
  await ctx.close();
}

try { for (const l of LAYOUTS) await runLayout(l); }
finally { await browser.close(); }
console.log('\npage errors: ' + (errors.length ? '\n  ' + errors.slice(0, 12).join('\n  ') : 'none'));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
