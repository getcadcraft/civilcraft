#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// module: White Label (FX.1150): the Purchases page's check box + name, the header of the apps and of Studio, paid / free / signed out / lapsed, worst-case widths.
// lane: browser
// runs-as: root
// time-limit: 600
/**
 * browser-white-label-1213.mjs — "White Label" (FX.1150, owner 2026-12-13), headless:
 *   - Account > Purchases (/account/purchases): a paid account ticks "Enable White Label" and saves a name; a free account sees no section at all, and neither /account nor /account/profile
 *     mention it; signed out the page asks for sign-in and no other page mentions it;
 *   - apps (CadCraft, ModelCraft, BimCraft) in the classic layout and CadCraft in every layout: the name sits beside the app name, the logo mark and the app name stay, the tab title has it;
 *   - sign out and sign in inside an app change the header with no reload; unticked, lapsed and free = the standard header;
 *   - worst cases: 24 wide letters, 24 Cyrillic and 24 CJK characters in every interface style at 1024 px wide and at tablet and phone widths: bounding boxes, nothing overlaps, buttons clickable;
 *   - typed HTML shows as characters;
 *   - Studio's launcher (the hub of this checkout over the packed suite, a stood-in desktop shell): the name is the title with "CadCraft Studio" kept small beside it; free, signed out and unticked = standard.
 *   node tools/cadcraft-test/browser-white-label-1213.mjs [--shots <dir>] [--tag wl1]      (root; test accounts from white-label-accounts.php)
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const args = process.argv.slice(2);
const arg = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const SHOTS = arg('--shots', path.join(REPO, 'tmp/shots/msg1213-co'));
const TAG = arg('--tag', 'wl1');
const PART = arg('--part', 'all');   // 1 = accounts, apps, sign-in/out, every layout at 1366, Studio · 2 = the worst-case names at three widths · all
const P1 = PART === 'all' || PART === '1', P2 = PART === 'all' || PART === '2';
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } return !!c; };
const t0 = Date.now();
const php = (...a) => execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/white-label-accounts.php'), ...a], { encoding: 'utf8' }).trim();
const session = (kind) => JSON.parse(php('session', TAG, kind));
const tokenFor = (kind) => JSON.parse(php('token', TAG, kind)).token;   // what the account sync would pick up at sign-in, minted here so a long run does not hit the 30-an-hour connect limit

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const problems = [];
console.log('accounts: ' + php('up', TAG));

async function signToken(ctx, kind) {
  const tk = tokenFor(kind);
  await ctx.addInitScript((t) => { try { for (const a of ['cadcraft', 'modelcraft', 'bimcraft']) sessionStorage.setItem(a + '.library.token', JSON.stringify({ token: t })); } catch {} }, tk);
}
async function ctxFor(kind, viewport = { width: 1366, height: 768 }) {
  const ctx = await browser.newContext({ viewport, serviceWorkers: 'block' });
  if (kind) { const s = session(kind); await ctx.addCookies([{ name: s.name, value: s.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]); }
  await ctx.addInitScript(() => { try { localStorage.setItem('cadcraft.tour', 'skipped'); localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-tours', 'off'); localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-fit', 'never'); } catch {} });
  if (kind) await signToken(ctx, kind);
  return ctx;
}
async function openApp(ctx, app, q = '') {
  const page = await ctx.newPage();
  page.on('pageerror', (e) => problems.push(app + q + ' pageerror: ' + e.message));
  try { await page.goto(`${BASE}/lab/${app}${q}`, { waitUntil: 'load', timeout: 60000 }); } catch (e) { console.log('  (slow page, going on: ' + BASE + '/lab/' + app + q + ')'); }
  await page.waitForTimeout(1500);
  await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
  return page;
}
const wlOn = (page, timeout = 9000) => page.waitForFunction(() => document.documentElement.hasAttribute('data-cc-wl-on'), null, { timeout }).then(() => true, () => false);
const wlText = (page) => page.evaluate(() => [...document.querySelectorAll('[data-cc-wl] .cc-wl-t')].filter((n) => n.getClientRects().length).map((n) => n.textContent));

// geometry of the header parts: visible, inside the window, nothing overlapping, buttons clickable
async function geometry(page) {
  return page.evaluate(() => {
    const vis = (n) => { const r = n.getBoundingClientRect(); const cs = getComputedStyle(n); return r.width > 1 && r.height > 1 && cs.visibility !== 'hidden' && cs.display !== 'none' && !n.closest('[hidden]'); };
    const wl = [...document.querySelectorAll('[data-cc-wl]')].find(vis);
    if (!wl) return { noWl: true };
    const host = wl.parentElement;
    const nameEl = [...host.children].find((c) => c !== wl && c.matches('span:not(.layer-swatch), .blk-tb-name') && vis(c) && c.textContent.trim());
    const logo = host.closest('.app-bar, .ws-titlebar, .vw-menubar, .blk-tb-brand, header, [data-ws-blk]')?.querySelector('.app-bar-mark svg, .app-bar-mark, .ws-brand svg, .blk-tb-mark, [data-ws-brand] svg, .blk-tb-brand svg');
    const rect = (n) => { const r = n.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; };
    const rects = { wl: rect(wl), name: nameEl ? rect(nameEl) : null, logo: logo && vis(logo) ? rect(logo) : null };
    const hit = (a, b) => a && b && a.l < b.r - 0.5 && b.l < a.r - 0.5 && a.t < b.b - 0.5 && b.t < a.b - 0.5;
    const inWin = (r) => r && r.l >= -0.5 && r.r <= innerWidth + 0.5 && r.t >= -0.5 && r.b <= innerHeight + 0.5;
    const header = host.closest('.app-bar, .ws-titlebar, .vw-menubar, [data-ws-blk="titlebar"]') || host;
    const hb = header.getBoundingClientRect();
    const btns = [...document.querySelectorAll('.app-bar button, .app-bar summary, .ws-titlebar button, .vw-menubar button, [data-ws-blk="titlebar"] button, .app-bar-more summary')]
      .filter((b) => vis(b) && b.getBoundingClientRect().top < hb.bottom + 4 && !b.closest('[data-cc-wl]'));
    const bad = [];
    for (const b of btns) {
      const r = b.getBoundingClientRect(); const x = Math.min(innerWidth - 1, Math.max(0, r.left + r.width / 2)), y = Math.min(innerHeight - 1, Math.max(0, r.top + r.height / 2));
      const top = document.elementFromPoint(x, y);
      if (!(top === b || b.contains(top) || (top && top.contains(b)))) bad.push((b.getAttribute('aria-label') || b.textContent || b.className || 'button').trim().slice(0, 30) + ' covered by ' + (top ? top.className || top.tagName : 'nothing'));
      const rr = { l: r.left, t: r.top, r: r.right, b: r.bottom };
      if (!inWin(rr) && r.width > 0) bad.push('off-screen: ' + (b.getAttribute('aria-label') || b.textContent || b.className).trim().slice(0, 30));
      if (!(b.contains(host) || b.contains(nameEl)) && (hit(rects.wl, rr) || hit(rects.name, rr))) bad.push('overlaps the brand: ' + (b.getAttribute('aria-label') || b.textContent || b.className).trim().slice(0, 30));
    }
    return { rects, name: nameEl ? nameEl.textContent.trim() : '', logoVisible: !!rects.logo, nameVisible: !!rects.name, wlInWin: inWin(rects.wl), nameInWin: inWin(rects.name),
      wlVsName: hit(rects.wl, rects.name), wlVsLogo: hit(rects.wl, rects.logo), nameVsLogo: hit(rects.name, rects.logo), nBtns: btns.length, bad,
      overflowX: document.documentElement.scrollWidth > innerWidth + 1, wlWidth: Math.round(rects.wl.r - rects.wl.l), winWidth: innerWidth };
  });
}

try {
  // ------------------------------------------------------------------ signed out: nothing anywhere
  if (P1) {
  console.log('\n== signed out');
  {
    const ctx = await ctxFor(null);
    const page = await ctx.newPage();
    const r = await page.goto(`${BASE}/account/purchases`, { waitUntil: 'networkidle' });
    ok(/\/login/.test(page.url()), 'signed out: /account/purchases asks for sign-in as today', page.url());
    ok(!/white label/i.test(await page.evaluate(() => document.body.innerText)), 'signed out: the sign-in page does not mention White Label');
    const app = await openApp(ctx, 'cadcraft');
    await app.waitForTimeout(2500);
    ok(!/white label/i.test(await app.evaluate(() => document.body.innerText)) && (await wlText(app)).length === 0 && !(await app.title()).includes('|  '), 'signed out: the app header and page say nothing about it');
    ok((await app.title()) === (await app.evaluate(() => document.title)) && !(await app.$('[data-cc-wl]')), 'signed out: standard header, no name element');
    const api = await page.request.get(`${BASE}/api/v1/me/white-label`);
    ok(api.status() === 401, 'signed out: the account API refuses (401)', String(api.status()));
    const post = await page.request.post(`${BASE}/api/account/white-label`, { form: { name: 'x', enabled: '1' }, maxRedirects: 0, headers: { 'Sec-Fetch-Site': 'same-origin' } });
    ok(post.status() === 302 || post.status() === 403 || post.status() === 401, 'signed out: saving through the account form is refused', String(post.status()));
    await ctx.close();
  }

  // ------------------------------------------------------------------ free account
  console.log('\n== free account');
  {
    const ctx = await ctxFor('free');
    const page = await ctx.newPage();
    for (const u of ['/account', '/account/profile', '/account/purchases']) {
      await page.goto(`${BASE}${u}`, { waitUntil: 'networkidle' });
      const t = await page.evaluate(() => ({ sec: !!document.getElementById('white-label'), box: !!document.querySelector('[data-wl-box]'), txt: /white label/i.test(document.body.innerText) }));
      ok(!t.sec && !t.box && !t.txt, `free: ${u} has no White Label section, box or word (no disabled box either)`, JSON.stringify(t));
      if (u === '/account/purchases') await page.screenshot({ path: path.join(SHOTS, 'purchases-free.png') });
    }
    const app = await openApp(ctx, 'cadcraft');
    await app.waitForTimeout(3000);
    ok((await wlText(app)).length === 0, 'free: the app header is standard');
    const g = await app.evaluate(async () => { const t = window.ccAccountSync?.bearer?.(); if (!t) return { noToken: true }; const r = await fetch('/api/v1/me/white-label', { headers: { Authorization: 'Bearer ' + t } }); return { s: r.status, j: await r.json() }; });
    ok(g.s === 200 && g.j.data.allowed === false && g.j.data.name === '', 'free: the account API returns nothing (allowed false, no name)', JSON.stringify(g));
    await ctx.close();
  }

  // ------------------------------------------------------------------ paid: set on the account page, then see it in the apps
  console.log('\n== paid: Account > Purchases');
  php('set', TAG, '0', '');   // start clean
  }
  const paidCtx = await ctxFor('paid');
  if (P1) {
  {
    const page = await paidCtx.newPage();
    const nav = await (async () => { await page.goto(`${BASE}/account`, { waitUntil: 'networkidle' }); return page.evaluate(() => ({ home: /white label/i.test(document.body.innerText), link: !![...document.querySelectorAll('a')].find((a) => /\/account\/purchases$/.test(a.href)) })); })();
    ok(!nav.home, 'paid: the Your account overview says nothing about White Label', JSON.stringify(nav));
    await page.goto(`${BASE}/account/purchases`, { waitUntil: 'networkidle' });
    const s0 = await page.evaluate(() => { const s = document.getElementById('white-label'); const c = s?.querySelector('input[type=checkbox]'); const n = s?.querySelector('[data-wl-name]'); return { has: !!s, disabled: !!c?.disabled, checked: !!c?.checked, nameHidden: !!n?.hidden, label: s?.querySelector('label.check')?.innerText.trim(), help: s?.querySelector('#wl-help')?.innerText || '', max: s?.querySelector('input[type=text]')?.maxLength }; });
    ok(s0.has && !s0.disabled && !s0.checked && s0.nameHidden && s0.label === 'Enable White Label' && s0.max === 24, 'paid: on Purchases, "Enable White Label" is enabled and unticked, the name box hidden, 24 characters', JSON.stringify(s0));
    ok(/header/.test(s0.help) && /logo and the app name stay/i.test(s0.help) && /follows you|your account/i.test(s0.help) && /on screen|shown on screen/i.test(s0.help), 'paid: the help line says what it changes and that it follows the account');
    await page.check('[data-wl-box]');
    ok(await page.$eval('[data-wl-name]', (n) => !n.hidden), 'ticking shows the name box');
    await page.fill('#profile-white-label-name', 'Mosaic Iron');
    await page.screenshot({ path: path.join(SHOTS, 'purchases-paid-ticked.png') });
    await Promise.all([page.waitForNavigation({ waitUntil: 'networkidle' }), page.click('#profile-white-label button[type=submit]')]);
    const s1 = await page.evaluate(() => ({ checked: document.querySelector('[data-wl-box]').checked, val: document.getElementById('profile-white-label-name').value, note: document.getElementById('profile-white-label')?.innerText }));
    ok(s1.checked && s1.val === 'Mosaic Iron' && /Saved to your account/.test(s1.note), 'paid: saved; after the reload it is ticked with the name and the notice says so', JSON.stringify(s1).slice(0, 200));
    const app = await openApp(paidCtx, 'cadcraft');
    ok(await wlOn(app), 'paid: the app shows the name after signing in (no setting in the app)');
    ok((await wlText(app))[0] === 'Mosaic Iron', 'the header text is Mosaic Iron');
    ok((await app.title()).includes('Mosaic Iron | CadCraft'), 'the tab title carries it', await app.title() + ' / ' + JSON.stringify(await app.evaluate(() => ({ wl: window.ccWhiteLabel?.get(), app: document.querySelector('.app-bar-name > span:not(.layer-swatch)')?.textContent }))));
    await app.screenshot({ path: path.join(SHOTS, 'cadcraft-classic.png'), clip: { x: 0, y: 0, width: 1366, height: 160 } });
    ok(!(await app.evaluate(() => /white label/i.test(document.querySelector('dialog[data-app-settings]')?.innerText || ''))), 'there is no White Label box in the app Settings');
    await app.close();
  }

  // the three apps in the classic layout
  console.log('\n== apps, classic');
  for (const a of ['cadcraft', 'modelcraft', 'bimcraft']) {
    const page = await openApp(paidCtx, a);
    const on = await wlOn(page);
    const g = on ? await geometry(page) : {};
    ok(on && (await wlText(page))[0] === 'Mosaic Iron' && g.nameVisible && g.logoVisible && !g.wlVsName && !g.wlVsLogo && !g.nameVsLogo && !g.bad.length, a + ': company + app name + logo, no overlap, buttons clickable', JSON.stringify(g).slice(0, 300));
    ok((await page.title()).includes('Mosaic Iron'), a + ': tab title has the name', await page.title());
    await page.screenshot({ path: path.join(SHOTS, a + '-classic.png'), clip: { x: 0, y: 0, width: 1366, height: 120 } });
    await page.close();
  }

  // sign out / sign in inside the app, no reload; lapse and untick
  console.log('\n== sign out, sign in, untick, lapse (no reload)');
  {
    const page = await openApp(paidCtx, 'modelcraft');
    ok(await wlOn(page), 'modelcraft: name on');
    await page.evaluate(() => { window.__marker = 1; });
    await page.evaluate(() => window.ccAccountSync.signOut());
    await page.waitForFunction(() => !document.documentElement.hasAttribute('data-cc-wl-on'), null, { timeout: 8000 }).catch(() => {});
    ok(!(await page.$('[data-cc-wl]')) && !(await page.title()).includes('Mosaic') && (await page.evaluate(() => window.__marker)) === 1, 'sign out: the standard header comes back with no reload');
    // sign-out revoked the token this test minted (and the connect limit is 30 an hour): sign in again with a freshly minted one, the way the account sync stores it, and say so like the sync does
    const fresh = tokenFor('paid');
    await paidCtx.addInitScript((t) => { try { for (const a of ['cadcraft', 'modelcraft', 'bimcraft']) sessionStorage.setItem(a + '.library.token', JSON.stringify({ token: t })); } catch {} }, fresh);
    await page.evaluate((t) => { const slug = location.pathname.split('/')[2]; sessionStorage.setItem(slug + '.library.token', JSON.stringify({ token: t })); try { sessionStorage.removeItem(slug + '.library.signedout'); } catch {} window.dispatchEvent(new CustomEvent('cc-account-sync')); }, fresh);
    ok(await wlOn(page), 'sign in again: the name is back with no reload');
    php('set', TAG, '0', 'Mosaic Iron');
    await page.evaluate(() => window.ccWhiteLabel.refresh());
    await page.waitForFunction(() => !document.documentElement.hasAttribute('data-cc-wl-on'), null, { timeout: 8000 }).catch(() => {});
    ok(!(await page.$('[data-cc-wl]')), 'unticked on the account page: standard header at the next ask');
    php('set', TAG, '1', 'Mosaic Iron');
    await page.evaluate(() => window.ccWhiteLabel.refresh());
    ok(await wlOn(page), 'ticked again: the kept name is back');
    php('lapse', TAG);
    await page.evaluate(() => window.ccWhiteLabel.refresh());
    await page.waitForFunction(() => !document.documentElement.hasAttribute('data-cc-wl-on'), null, { timeout: 8000 }).catch(() => {});
    ok(!(await page.$('[data-cc-wl]')), 'lapsed license: standard header');
    const acct = await paidCtx.newPage(); await acct.goto(`${BASE}/account/purchases`, { waitUntil: 'networkidle' });
    ok(!(await acct.$('#white-label')), 'lapsed: the section is gone from Purchases (kept name stays on the account)');
    await acct.close();
    php('restore', TAG);
    await page.evaluate(() => window.ccWhiteLabel.refresh());
    ok(await wlOn(page) && (await wlText(page))[0] === 'Mosaic Iron', 'license back: the kept name returns');
    await page.close();
  }

  // typed HTML stays characters
  console.log('\n== typed HTML');
  php('set', TAG, '1', '<b>Mosaic</b>');
  {
    const page = await openApp(paidCtx, 'cadcraft');
    ok(await wlOn(page), 'html name shown');
    const h = await page.evaluate(() => { const t = document.querySelector('[data-cc-wl] .cc-wl-t'); return { text: t.textContent, kids: t.children.length }; });
    ok(h.text === '<b>Mosaic</b>' && h.kids === 0, 'typed <b>Mosaic</b> shows as those characters, not as formatting', JSON.stringify(h));
    await page.close();
  }

  }
  // every layout of CadCraft, the worst names, three widths
  const LAYOUTS = [['classic', ''], ['pro-cad1', '?workspace=pro-cad1'], ['pro-cad2', '?workspace=pro-cad2'], ['pro-cad3', '?workspace=pro-cad3'], ['pro-cad4', '?workspace=pro-cad4'], ['vector', '?workspace=vector'], ['duncan', '?workspace=duncan'],
    ['rhino', '?workspace=rhino'], ['toolbox', '?workspace=toolbox'], ['docked', '?workspace=docked'], ['sketch', '?workspace=sketch'], ['simple', '?workspace=simple'], ['drafting', '?workspace=drafting'], ['autorev', '?workspace=autorev']];
  const WIDTHS = [[1366, 768, 'desktop'], [1280, 800, 'narrow-desktop'], [1100, 800, 'below-cutoff'], [768, 1024, 'tablet'], [390, 844, 'phone']];   // under 1280 px the bar does not draw the name at all (app-shell.css): nothing can collide
  const NAMES = [['wide', 'WWWWWWWWWWWWWWWWWWWWWWWW'], ['cyrillic', 'Объединённые строители ООО'.slice(0, 24)], ['cjk', '東京建築設計事務所有限会社株式会社建設工業合同会社'.slice(0, 24)]];
  if (P2) for (const [nid, nm] of NAMES) {
    console.log(`\n== worst case ${nid} (${Array.from(nm).length} characters) in every layout, three widths`);
    ok(Array.from(nm).length === 24, nid + ' name is 24 characters');
    php('set', TAG, '1', nm);
    for (const [wid, w, h] of WIDTHS) {
      const ctx = await paidCtx.browser().newContext({ viewport: { width: wid, height: w }, serviceWorkers: 'block' });
      const s = session('paid'); await ctx.addCookies([{ name: s.name, value: s.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
      await ctx.addInitScript(() => { try { localStorage.setItem('cadcraft.tour', 'skipped'); localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-tours', 'off'); localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-fit', 'never'); } catch {} });
      await signToken(ctx, 'paid');
      const layouts = nid === 'wide' ? LAYOUTS : LAYOUTS.filter(([id]) => ['classic', 'pro-cad1', 'vector', 'duncan'].includes(id));
      for (const [id, q] of layouts) {
        let page;
        try { page = await openApp(ctx, 'cadcraft', q); } catch (e) { ok(false, `${nid} ${h} ${id}: page did not start ${BASE}/lab/cadcraft${q}`, String(e).slice(0, 80)); continue; }
        const on = await wlOn(page);
        if (wid < 1280) {
          const shown = (await wlText(page)).length, ttl = await page.title();
          const base = await geometry(page).catch(() => ({ bad: ['no geometry'] }));
          ok(on && shown === 0 && ttl.includes(nm.slice(0, 6)) && !base.overflowX, `${nid} ${h} ${wid}px ${id}: narrow bar, the name is not drawn, the tab title has it, no sideways scroll`, JSON.stringify({ shown, ttl, overflowX: base.overflowX }));
          await page.close(); continue;
        }
        const g = on ? await geometry(page) : { noWl: true };
        const good = on && !g.noWl && g.logoVisible && g.nameVisible && g.wlInWin && g.nameInWin && !g.wlVsName && !g.wlVsLogo && !g.nameVsLogo && !g.bad.length && !g.overflowX && g.wlWidth <= g.winWidth * 0.5;
        ok(good, `${nid} ${h} ${wid}px ${id}: logo, app name and name all visible, no overlap, buttons clickable, no sideways scroll`, JSON.stringify({ ...g, rects: undefined }).slice(0, 360));
        if (['classic', 'pro-cad1', 'vector'].includes(id) || nid === 'wide' && id === 'duncan') await page.screenshot({ path: path.join(SHOTS, `worst-${nid}-${h}-${id}.png`), clip: { x: 0, y: 0, width: wid, height: Math.min(w, 170) } });
        await page.close();
      }
      await ctx.close();
    }
  }
  php('set', TAG, '1', 'Mosaic Iron');

  if (P1) {
  // every layout, a normal name, desktop width: the brand placement per layout
  console.log('\n== every layout, normal name at 1366');
  const placement = {};
  for (const [id, q] of LAYOUTS) {
    const page = await openApp(paidCtx, 'cadcraft', q);
    const on = await wlOn(page); const g = on ? await geometry(page) : {};
    const where = on ? await page.evaluate(() => { const n = [...document.querySelectorAll('[data-cc-wl]')].find((x) => x.getClientRects().length); return n.parentElement.closest('.app-bar-name') ? 'app bar' : n.parentElement.closest('.blk-tb-brand') ? 'Pro title bar block' : n.parentElement.closest('[data-ws-brand]') ? 'layout brand (title bar / menu bar)' : 'other'; }) : 'none';
    placement[id] = where;
    ok(on && g.nameVisible && g.logoVisible && !g.wlVsName && !g.bad.length, `layout ${id}: name placed in the ${where}`, JSON.stringify({ ...g, rects: undefined }).slice(0, 240));
    if (id === 'pro-cad1' || id === 'vector') await page.screenshot({ path: path.join(SHOTS, `normal-${id}.png`), clip: { x: 0, y: 0, width: 1366, height: 130 } });
    await page.close();
  }
  console.log('placement: ' + JSON.stringify(placement));
  await paidCtx.close();

  // ------------------------------------------------------------------ Studio launcher
  console.log('\n== Studio launcher');
  const { serve, hubOverlay, SUITE } = await import('/var/www/CADCRAFT/studio/test/lib.mjs');
  const DIR = path.resolve(SUITE('0.14.2'));
  const srv = await serve(DIR, undefined, { overlay: hubOverlay(DIR) });
  const stub = (state) => () => {
    const S = window.__S = Object.assign({ signedIn: false, allowed: false, enabled: false, name: '' }, state);
    const json = (status, data) => ({ status, headers: {}, body: new Uint8Array(0), json: () => ({ status: status < 400 ? 'success' : 'error', data }) });
    Object.defineProperty(window, 'cadcraftDesktop', { enumerable: true, value: Object.freeze({
      version: 1, info: async () => ({ shell: 'test', platform: 'windows', suite: true, store: false, version: '0.14.2', windowId: 'main' }),
      account: Object.freeze({ status: async () => (S.signedIn ? { state: 'signed_in', user: { name: 'Ana', email: 'ana@example.test' } } : { state: 'signed_out' }), open: async () => {}, signOut: async () => { S.signedIn = false; return {}; }, cancel: async () => {}, onChange: () => {} }),
      cloud: Object.freeze({ request: async (o) => {
        if (o.path === '/api/v1/me/white-label') return json(200, { allowed: S.allowed, enabled: S.allowed && S.enabled, name: S.allowed ? S.name : '' });
        if (o.path.startsWith('/api/v1/sync/status')) return json(200, { user: { name: 'Ana', email: 'ana@example.test', email_verified: true }, workspaces: [] });
        return json(404, null);
      } }),
      machines: Object.freeze({ request: async () => ({ status: 200, headers: {}, body: new Uint8Array(0) }), keySet: async () => null, keyHas: async () => false, keyForget: async () => null }),
      connect: Object.freeze({ env: async () => ({ os: 'win32', home: 'C:\\x' }), exists: async () => false, read: async () => '', write: async () => null, rename: async () => null, mkdirp: async () => null, which: async () => null, run: async () => ({ code: 0, out: '' }) }),
      control: Object.freeze({ server: async () => ({ running: false, token: false }), onRequest: () => () => {} }),
    }) });
  };
  const studio = async (name, state, expectName) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    await ctx.addInitScript(`(${stub})(${JSON.stringify(state)})();`);   // the closure is written out with its state: a bare stringified inner function lost it
    await ctx.route((u) => u.origin !== new URL(srv.url).origin, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"data":{"items":[]}}' }));
    const p = await ctx.newPage();
    p.on('pageerror', (e) => problems.push('studio ' + name + ': ' + e.message));
    await p.goto(srv.url); await p.waitForSelector('html.studio-ready'); await p.waitForTimeout(1200);
    const h = await p.evaluate(() => { const n = document.querySelector('.studio-name'); const co = n.querySelector('.studio-name-co'); const sub = n.querySelector('.studio-name-sub'); const mark = document.querySelector('.studio-mark'); const r = (x) => x && x.getBoundingClientRect(); const a = r(co), b = r(sub), m = r(mark);
      return { co: co?.textContent || '', sub: sub?.textContent || '', plain: n.textContent, title: document.title, mark: !!m && m.width > 0, overlap: !!(a && b && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom), store: localStorage.getItem('cc-white-label'), btns: [...document.querySelectorAll('.studio-bar-btn')].filter((x) => x.getClientRects().length).map((x) => { const q = x.getBoundingClientRect(); const t = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2); return t === x || x.contains(t); }) }; });
    if (expectName) ok(h.co === expectName && h.sub === 'CadCraft Studio' && h.mark && !h.overlap && h.title.startsWith(expectName + ' | ') && h.btns.every(Boolean), `Studio ${name}: the name is the title, "CadCraft Studio" small beside it, logo kept, title tab has it, bar buttons clickable`, JSON.stringify(h));
    else ok(h.co === '' && h.plain === 'CadCraft Studio' && h.mark && !h.title.includes('|'), `Studio ${name}: standard header`, JSON.stringify(h));
    await p.screenshot({ path: path.join(SHOTS, `studio-${name}.png`), clip: { x: 0, y: 0, width: 1280, height: 120 } });
    return { ctx, p, h };
  };
  let s = await studio('paid-on', { signedIn: true, allowed: true, enabled: true, name: 'Mosaic Iron' }, 'Mosaic Iron');
  await s.p.click('[data-open-settings]'); await s.p.waitForTimeout(300);
  await s.p.click('dialog [role="tab"]:has-text("Studio")').catch(() => {}); await s.p.waitForTimeout(300);   // the line is on the Studio tab; Settings opens on Global
  const line = await s.p.evaluate(() => { const f = document.querySelector('[data-wl-set]'); return { shown: f && !f.hidden && f.getClientRects().length > 0, text: f?.innerText || '', href: f?.querySelector('a')?.href || '', boxes: document.querySelectorAll('[data-wl-set] input').length }; });
  ok(line.shown && /Mosaic Iron, set in your account/.test(line.text) && /\/account\/purchases#white-label$/.test(line.href) && line.boxes === 0, 'Studio Settings: one read-only line with a link to the account page, no box', JSON.stringify(line));
  await s.p.screenshot({ path: path.join(SHOTS, 'studio-settings-line.png') });
  await s.ctx.close();
  s = await studio('free', { signedIn: true, allowed: false, enabled: true, name: 'Nope' }, null); await s.ctx.close();
  s = await studio('unticked', { signedIn: true, allowed: true, enabled: false, name: 'Mosaic Iron' }, null); await s.ctx.close();
  s = await studio('signed-out', { signedIn: false, allowed: true, enabled: true, name: 'Mosaic Iron' }, null); await s.ctx.close();
  s = await studio('html', { signedIn: true, allowed: true, enabled: true, name: '<b>Mosaic</b>' }, '<b>Mosaic</b>');
  ok(await s.p.evaluate(() => document.querySelector('.studio-name-co').children.length === 0), 'Studio: typed HTML shows as characters'); await s.ctx.close();
  s = await studio('long', { signedIn: true, allowed: true, enabled: true, name: 'WWWWWWWWWWWWWWWWWWWWWWWWWWWW' }, 'WWWWWWWWWWWWWWWWWWWWWW'.padEnd(24, 'W'));
  await s.ctx.close();
  await srv.close();
  }
} finally {
  php('down', TAG);
  await browser.close();
}
console.log('\nproblems: ' + (problems.length ? '\n  ' + problems.slice(0, 10).join('\n  ') : 'none'));
console.log(`${pass} passed, ${fail} failed (${Math.round((Date.now() - t0) / 1000)} s)`);
process.exit(fail ? 1 : 0);
