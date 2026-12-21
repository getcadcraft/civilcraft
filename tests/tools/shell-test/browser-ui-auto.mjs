#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// lane: browser
/**
 * browser-ui-auto.mjs: Settings > General > Interface size > Automatic, in the real lab pages (public_html/assets/scripts/app-ui-auto.js + app-settings.js).
 *   Part 1  four emulated displays (1280 at 1, 1920 at 1, 3840 at 1, 3840 at 2): the size chosen and the line under the list; a change of the display with
 *           Automatic on changes the size with no reload; a fixed size and the default are untouched; the shared entry (ui stays a plain number);
 *           a second open app follows; an app opened later starts sized before its first paint; zoom pauses it; the desktop hand-over stub; Reset.
 *   Part 2  the measuring run: at 100 %, 140 % and Automatic on 3840 at 1 (130 %) the bars, panels, Settings, About and every dialog reachable from the
 *           menus, and (touch emulated) the touch toolbar, are measured; every element whose font size and height did not change with the setting is
 *           listed ("NOFOLLOW app state key size"), and Automatic is compared with the fixed 130 % it should equal.
 *
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw1211 --lab --timeout 600 -- tools/shell-test/browser-ui-auto.mjs [--apps cadcraft,partcraft] [--part 1|2]
 * Ends with one line "N passed, M failed".
 */
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const apps = (arg('--apps', 'cadcraft,partcraft')).split(',');
const part = arg('--part', 'all');
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? '  [' + d + ']' : '')); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await launch({});

async function open(slug, { storage = {}, touch = false, display = null, ctx = null } = {}) {
  if (!ctx) {
    ctx = await browser.newContext({ viewport: touch ? { width: 1920, height: 1080 } : { width: 1280, height: 800 }, serviceWorkers: 'block', hasTouch: touch, isMobile: touch });
    await ctx.addCookies(labCookie());
  }
  await ctx.addInitScript(([storage]) => {
    try {
      if (sessionStorage.getItem('uiauto-set')) return;
      sessionStorage.setItem('uiauto-set', '1');
      localStorage.setItem('cc-fit', 'never'); localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-tours', 'off');
      for (const [k, v] of Object.entries(storage)) localStorage.setItem(k, v);
    } catch (e) { /* private */ }
    // when the page first carries the interface size: still parsing (the inline script in the head) or later (a script)?
    new MutationObserver((l, o) => { if (document.documentElement.classList.contains('shell-ui-sized')) { window.__sizedAt = document.readyState; o.disconnect(); } }).observe(document, { attributes: true, subtree: true });
  }, [storage]);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror ' + e.message));
  const cdp = await ctx.newCDPSession(page);
  const o = { ctx, page, cdp, errors, slug };
  if (display) await show(o, display);
  await page.goto(BASE + '/lab/' + slug, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!document.querySelector('[data-app-settings]'), null, { timeout: 20000 }).catch(() => {});
  await sleep(1200);
  return o;
}
/** The emulated display: screen width in points and device pixel ratio (the window as wide as the screen). */
async function show(o, [w, dpr]) {
  await o.cdp.send('Emulation.setDeviceMetricsOverride', { width: w, height: 900, deviceScaleFactor: dpr, mobile: false, screenWidth: w, screenHeight: 900 });
}
const rootInfo = (p) => p.evaluate(() => {
  const r = document.documentElement, base = (() => { const pv = r.style.getPropertyValue('--shell-ui'), had = r.classList.contains('shell-ui-sized'); r.style.removeProperty('--shell-ui'); r.classList.remove('shell-ui-sized'); const b = parseFloat(getComputedStyle(r).fontSize); if (pv) r.style.setProperty('--shell-ui', pv); if (had) r.classList.add('shell-ui-sized'); return b; })(), g = JSON.parse(localStorage.getItem('cc-settings-global') || 'null');
  return { base, fs: parseFloat(getComputedStyle(r).fontSize), v: r.style.getPropertyValue('--shell-ui'), sized: r.classList.contains('shell-ui-sized'), g, line: document.querySelector('[data-ui-auto-line]')?.textContent || '', lineHidden: document.querySelector('[data-ui-auto-line]')?.hidden, sel: document.querySelector('select[name="ui"]')?.value, sw: screen.width, dpr: devicePixelRatio };
});
const setSel = (p, v) => p.evaluate((v) => { const s = document.querySelector('select[name="ui"]'); s.value = v; s.dispatchEvent(new Event('change', { bubbles: true })); }, v);
const settle = async (p, want, ms = 4000, lineRe = null) => { const t = Date.now(); while (Date.now() - t < ms) { const i = await rootInfo(p); if (Math.abs(i.fs - i.base * want) < 0.05 && (!lineRe || lineRe.test(i.line))) return i; await sleep(150); } return rootInfo(p); };
const near = (i, want) => Math.abs(i.fs - i.base * want) < 0.05;
const closeAll = async (p) => { for (let i = 0; i < 3; i++) { await p.keyboard.press('Escape'); await sleep(80); } await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close())).catch(() => {}); };

/** The EXPECTED rows: the rule of Build 1 (the page also holds the text of the line). */
const DISPLAYS = [[1280, 1, 0.9], [1920, 1, 1], [3840, 1, 1.3], [3840, 2, 1.3]];

async function part1(slug) {
  console.log('== part 1: ' + slug);
  const o = await open(slug, { display: [1920, 1] });
  const { page } = o;
  const opt = await page.evaluate(() => [...document.querySelectorAll('select[name="ui"] option')].map((x) => x.value));
  ok(opt[opt.length - 1] === 'auto' && opt.slice(0, 7).join() === '0.8,0.9,1,1.1,1.2,1.3,1.4', 'Automatic is the last entry, the others keep their order', opt.join());
  let i = await rootInfo(page);
  ok(!i.sized && !i.v && near(i, 1), 'default for a new person: 100 %');
  await setSel(page, 'auto');
  for (const [w, dpr, want] of DISPLAYS) {
    await show(o, [w, dpr]);
    await page.evaluate(() => { window.dispatchEvent(new Event('resize')); });
    i = await settle(page, want, 4500, new RegExp(w + ' points wide at ' + dpr + ' pixel'));
    ok(near(i, want), w + ' at ' + dpr + ': size ' + Math.round(want * 100) + ' % (no reload)', 'root ' + i.fs + ' px');
    ok(i.g && i.g.uiAuto === true && i.g.ui === want, 'shared entry holds uiAuto and the plain number', JSON.stringify(i.g));
    const wantLine = 'Automatic: this display is ' + w + ' points wide at ' + dpr + ' pixel' + (dpr === 1 ? '' : 's') + ' per point: ' + Math.round(want * 100) + ' %';
    ok(i.line === wantLine && !i.lineHidden, 'the line says so', i.line);
    ok(i.sel === 'auto', 'the list shows Automatic');
    await sleep(1100);
  }
  // a second app, open now, follows; one opened later starts sized before its first paint
  await show(o, [3840, 1]); await page.evaluate(() => window.dispatchEvent(new Event('resize'))); await settle(page, 1.3);
  const other = slug === 'cadcraft' ? 'partcraft' : 'cadcraft';
  const o2 = await open(other, { ctx: o.ctx, display: [3840, 1] });
  const a = await rootInfo(o2.page);
  ok(near(a, 1.3) && a.g && a.g.uiAuto === true, other + ' opened later: 130 % (shared)', a.fs + ' ' + JSON.stringify(a.g));
  const early = await o2.page.evaluate(() => window.__sizedAt);
  ok(early === 'loading', 'applied by the inline script of the head, before the first paint', String(early));
  await o2.page.evaluate(() => { document.querySelector('[data-settings-open]')?.click(); }); await sleep(500);
  const a2 = await rootInfo(o2.page);
  ok(a2.sel === 'auto' && /3840 points wide/.test(a2.line), other + ' Settings shows Automatic and the line');
  await closeAll(o2.page);
  // the other app's window is on a 1920 display: its own size, and the first window's is not overwritten while it is not in front
  await show(o2, [1920, 1]); await o2.page.evaluate(() => window.dispatchEvent(new Event('resize')));
  const b = await settle(o2.page, 1.0, 4500);
  ok(near(b, 1), 'a window on another display applies its own size (100 %)', String(b.fs));
  await sleep(1500);
  const c = await rootInfo(page);
  ok(near(c, 1.3), 'the first window keeps 130 % (no ping-pong)', String(c.fs));
  await o2.page.close();
  // zoom: the window is as wide as the screen but the page is twice as narrow: the size is left alone
  await page.evaluate(() => { window.__ow = Object.getOwnPropertyDescriptor(window, 'outerWidth'); window.__iw = Object.getOwnPropertyDescriptor(window, 'innerWidth'); Object.defineProperty(window, 'outerWidth', { configurable: true, get: () => 3840 }); Object.defineProperty(window, 'innerWidth', { configurable: true, get: () => 1920 }); });
  await show(o, [1920, 1]); await page.evaluate(() => window.dispatchEvent(new Event('resize'))); await sleep(2500);
  i = await rootInfo(page);
  ok(near(i, 1.3) && /paused/.test(i.line), 'zoomed page: the size stays and the line says Automatic is paused', i.fs + ' ' + i.line);
  await page.evaluate(() => { Object.defineProperty(window, 'outerWidth', window.__ow); Object.defineProperty(window, 'innerWidth', window.__iw); });
  // a percent clears Automatic
  await setSel(page, '1.2'); i = await settle(page, 1.2);
  ok(i.g.uiAuto === false && i.g.ui === 1.2 && near(i, 1.2) && i.lineHidden, 'choosing a percent clears Automatic', JSON.stringify(i.g));
  await show(o, [3840, 1]); await page.evaluate(() => window.dispatchEvent(new Event('resize'))); await sleep(2200);
  i = await rootInfo(page);
  ok(near(i, 1.2), 'a fixed size does not move with the display');
  // Reset puts it back to 100 %
  await setSel(page, 'auto'); await settle(page, 1.3);
  await page.evaluate(() => document.querySelector('[data-settings-reset]').click()); await sleep(600);
  i = await rootInfo(page);
  ok(i.g.ui === 1 && !i.g.uiAuto && near(i, 1), 'Reset in Settings: 100 % and Automatic off', JSON.stringify(i.g));
  // Reset the layout leaves it
  await setSel(page, 'auto'); await settle(page, 1.3);
  await page.evaluate(() => document.querySelector('[data-layout-reset]')?.click()); await sleep(600);
  await page.evaluate(() => { for (const b of document.querySelectorAll('dialog[open] button')) if (/reset|yes|ok/i.test(b.textContent) && !b.hasAttribute('data-settings-reset') && !b.hasAttribute('data-layout-reset')) { b.click(); break; } }); await sleep(500);
  i = await rootInfo(page);
  ok(i.g.uiAuto === true && near(i, 1.3), 'Reset the layout leaves Interface size', JSON.stringify(i.g));
  ok(o.errors.length === 0, 'no page errors', o.errors.join(' | '));
  await o.ctx.close();

  // a stored fixed size (120 %) is untouched, with Automatic never chosen; and with the older entry that has no uiAuto at all
  const f = await open(slug, { display: [3840, 1], storage: { 'cc-settings-global': JSON.stringify({ ui: 1.2 }) } });
  await sleep(2500);
  i = await rootInfo(f.page);
  ok(near(i, 1.2) && !(i.g && i.g.uiAuto) && i.g.ui === 1.2, 'a stored 120 % is unchanged on a 3840 display', JSON.stringify(i.g) + ' fs ' + i.fs + ' base ' + i.base);
  await f.ctx.close();
  // a phone: Automatic gives 100 % (the phone layout has its own)
  const pctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
  await pctx.addCookies(labCookie());
  const ph = await open(slug, { ctx: pctx, storage: { 'cc-settings-global': JSON.stringify({ ui: 1, uiAuto: true }) } });
  await sleep(1500);
  i = await rootInfo(ph.page);
  ok(i.g && i.g.ui === 1 && near(i, 1) && i.g.uiAuto === true, 'a phone (390 wide, touch) with Automatic on: 100 %', JSON.stringify(i.g) + ' fs ' + i.fs + ' base ' + i.base);
  await pctx.close();
  // the desktop hand-over (read only): a stub gives 125 % on a 1920 display at one pixel per point -> 1.3 (nearest step of 1.25 rounds to 1.3)
  const dctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
  await dctx.addCookies(labCookie());
  await dctx.addInitScript(() => { window.cadcraftDesktop = { displayScale: () => Promise.resolve(1.2) }; });
  const d = await open(slug, { ctx: dctx, display: [1920, 1], storage: { 'cc-settings-global': JSON.stringify({ ui: 1, uiAuto: true }) } });
  i = await settle(d.page, 1.2, 5000);
  ok(near(i, 1.2) && i.g && i.g.ui === 1.2, 'desktop display scale (stub 120 %) is used', JSON.stringify(i.g));
  await d.page.evaluate(() => document.querySelector('[data-settings-open]')?.click()); await sleep(500);
  i = await rootInfo(d.page);
  ok(/desktop reports a display scale of 120 %/.test(i.line), 'the line names the desktop scale', i.line);
  await dctx.close();
}

// ---------------------------------------------------------------------------------------------- part 2: the measuring run
const SKIP = /print|plot|export|download|save|exit|close|log ?out|quit|new\b|open|import|share|publish|purge|delete|erase|reset|upload|email|mail/i;
/** Measure every visible element under `scope` (a selector list); returns { key: [fontSize, height] }. */
const MEASURE = (scope) => {
  const out = {}, seen = {};
  const roots = scope === 'page' ? [document.body] : [...document.querySelectorAll(scope)];
  for (const r of roots) {
    const nodes = r === document.body ? [...r.querySelectorAll('*')].filter((e) => !e.closest('dialog,[role=dialog]')) : [r, ...r.querySelectorAll('*')];
    for (const e of nodes) {
      if (e.closest('canvas,svg,img,video,picture') && e.tagName !== 'svg') continue;
      if (['SCRIPT', 'STYLE', 'CANVAS', 'SVG', 'IMG', 'PATH', 'LINK', 'META', 'BR', 'OPTION', 'SOURCE'].includes(e.tagName.toUpperCase())) continue;
      const rc = e.getBoundingClientRect(), cs = getComputedStyle(e);
      if (rc.width < 2 || rc.height < 2 || cs.visibility === 'hidden' || cs.display === 'none') continue;
      const own = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
      const isCtl = /^(BUTTON|INPUT|SELECT|TEXTAREA|SUMMARY)$/.test(e.tagName);
      if (!own && !isCtl) continue;
      let k = e.tagName.toLowerCase() + (typeof e.className === 'string' && e.className ? '.' + e.className.trim().split(/\s+/).slice(0, 2).join('.') : '') + '|' + (e.getAttribute('data-cmd') || e.getAttribute('name') || e.id || (own ? e.textContent.trim().slice(0, 18) : ''));
      seen[k] = (seen[k] || 0) + 1; k += '#' + seen[k];
      out[k] = [Math.round(parseFloat(cs.fontSize) * 100) / 100, Math.round(rc.height * 10) / 10];
    }
  }
  return out;
};
/** Every dialog reachable from the menus of the toolbars (details.cc-menu): open the menu, click each item, measure what opened. */
async function crawl(page, label, snap, limit) {
  const menus = await page.evaluate(() => [...document.querySelectorAll('details.cc-menu, details.pc-menu')].filter((d) => d.getBoundingClientRect().width > 0).map((d, i) => { d.setAttribute('data-uiauto-menu', i); return { i, items: [...d.querySelectorAll('[role=menuitem]')].map((b, j) => ({ j, t: (b.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 30), c: b.getAttribute('data-cmd') || '' })) }; }));
  let n = 0;
  for (const m of menus) for (const it of m.items) {
    if (n >= limit) return n;
    if (SKIP.test(it.t) || SKIP.test(it.c)) continue;
    n++;
    await closeAll(page);
    await page.evaluate(([i]) => { document.querySelectorAll('details.cc-menu[open], details.pc-menu[open]').forEach((d) => d.removeAttribute('open')); document.querySelector('[data-uiauto-menu="' + i + '"]').setAttribute('open', ''); }, [m.i]);
    const clicked = await page.evaluate(([i, j]) => { const b = document.querySelectorAll('[data-uiauto-menu="' + i + '"] [role=menuitem]')[j]; if (!b || b.getBoundingClientRect().width < 1) return false; b.click(); return true; }, [m.i, it.j]).catch(() => false);
    if (!clicked) continue;
    await sleep(350);
    const keys = await page.evaluate(() => [...document.querySelectorAll('dialog[open],[role=dialog]:not([hidden])')].filter((d) => d.getBoundingClientRect().width > 20).map((d, i) => { d.setAttribute('data-uiauto-dlg', i); return i; }));
    for (const dk of keys) {
      const meas = await page.evaluate(`(${MEASURE.toString()})('[data-uiauto-dlg="${dk}"]')`);
      const title = await page.evaluate((dk) => (document.querySelector('[data-uiauto-dlg="' + dk + '"]').getAttribute('aria-label') || document.querySelector('[data-uiauto-dlg="' + dk + '"] h1,[data-uiauto-dlg="' + dk + '"] h2,[data-uiauto-dlg="' + dk + '"] .modal-title')?.textContent || 'dialog').trim().slice(0, 30), dk);
      snap['dlg:' + m.i + '.' + it.j + ' ' + it.t + ' > ' + title] = meas;
    }
    await closeAll(page);
  }
  return n;
}
async function snapshotAll(o, label, limit) {
  const { page } = o, snap = {};
  await closeAll(page);
  snap.page = await page.evaluate(`(${MEASURE.toString()})('page')`);
  await page.evaluate(() => document.querySelector('[data-settings-open]')?.click()); await sleep(600);
  snap['dlg:Settings'] = await page.evaluate(`(${MEASURE.toString()})('dialog[open]')`);
  await closeAll(page);
  const about = await page.evaluate(() => { const b = document.querySelector('[data-about-open],[data-open-about]'); if (b) { b.click(); return true; } return false; });
  if (about) { await sleep(600); snap['dlg:About'] = await page.evaluate(`(${MEASURE.toString()})('dialog[open]')`); await closeAll(page); }
  const n = await crawl(page, label, snap, limit);
  return { snap, menuItems: n };
}
function compare(a, b, ratio) {   // a at 100 %, b at the bigger size: elements that did not change
  const out = [];
  for (const group of Object.keys(a)) for (const k of Object.keys(a[group])) {
    const y = b[group] && b[group][k]; if (!y) continue;
    const x = a[group][k];
    const sameF = Math.abs(y[0] - x[0]) < 0.01, sameH = Math.abs(y[1] - x[1]) < 0.5;
    if (sameF || sameH) out.push([group, k, (sameF ? 'font ' : '') + (sameH ? 'height ' : '') + x[0] + 'px/' + x[1] + 'px']);
  }
  return out;
}
async function part2(slug, touch) {
  const tag = slug + (touch ? ' (touch)' : '');
  console.log('== part 2: ' + tag);
  const o = await open(slug, { touch, display: touch ? [2560, 1] : [3840, 1], storage: { 'cc-settings-global': JSON.stringify({ ui: 1 }) } });
  if (touch) {
    const t = await o.page.evaluate(() => ({ cls: document.documentElement.className, coarse: matchMedia('(pointer: coarse)').matches }));
    ok(t.coarse && /cc-touch|cc-phone/.test(t.cls), 'touch emulated: html.cc-touch', JSON.stringify(t));
  }
  const limit = touch ? 0 : parseInt(arg('--limit', '70'), 10);
  const at = async (v) => { await setSel(o.page, v); await sleep(900); return snapshotAll(o, v, limit); };
  const s1 = await at('1');
  const s14 = await at('1.4');
  const sa = await (async () => { await setSel(o.page, 'auto'); await sleep(2200); return snapshotAll(o, 'auto', limit); })();
  const s13 = await at(touch ? '1.2' : '1.3');
  const count = (s) => Object.values(s.snap).reduce((n, g) => n + Object.keys(g).length, 0);
  console.log('  measured: ' + count(s1) + ' elements, ' + Object.keys(s1.snap).length + ' groups (bars, panels, Settings, About, ' + s1.menuItems + ' menu items tried)');
  ok(count(s1) > 40, 'something was measured');
  const dialogs = Object.keys(s1.snap).filter((k) => k.startsWith('dlg:'));
  console.log('  dialogs reached: ' + dialogs.map((d) => d.replace(/^dlg:/, '')).join(' | '));
  const flat = compare(s1.snap, s14.snap);
  const byGroup = {};
  for (const [g, k, v] of flat) (byGroup[g] = byGroup[g] || []).push(k + ' ' + v);
  for (const g of Object.keys(byGroup)) { console.log('  NOFOLLOW ' + tag + ' ' + g + ' (' + byGroup[g].length + ')'); for (const k of byGroup[g].slice(0, 40)) console.log('    NOFOLLOW ' + k); }
  ok(true, 'elements that did not follow 100 % -> 140 %: ' + flat.length);
  // Automatic on 3840 at 1 is the fixed 130 %: the same sizes element by element
  let diff = 0, cmp = 0; const ex = [];
  for (const g of Object.keys(s13.snap)) for (const k of Object.keys(s13.snap[g])) {
    const x = s13.snap[g][k], y = sa.snap[g] && sa.snap[g][k]; if (!y) continue;
    cmp++; if (Math.abs(x[0] - y[0]) > 0.02) { diff++; if (ex.length < 6) ex.push(g + ' ' + k + ' ' + x[0] + ' vs ' + y[0]); }
  }
  ok(cmp > 20 && diff === 0, 'Automatic on 3840 at 1 gives the same font sizes as the fixed size its rule says (' + (touch ? '2560 at 1 = 120 %' : '3840 at 1 = 130 %') + ', ' + cmp + ' compared)', ex.join(' | '));
  ok(o.errors.length === 0, 'no page errors', o.errors.join(' | '));
  await o.ctx.close();
}

try {
  for (const slug of apps) {
    if (part !== '2') await part1(slug);
    if (part !== '1') { await part2(slug, false); await part2(slug, true); }
  }
} finally { await browser.close(); }
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
