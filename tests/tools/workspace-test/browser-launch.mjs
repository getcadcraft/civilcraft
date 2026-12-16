#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// gpu-with: tools/partcraft-test/fixtures.mjs fixtures/pdf/kitchen-plan-sheet.pdf fixtures/dwg/kitchen-equipment.dwg fixtures/cad/kitchen-count.dwg
/**
 * browser-launch.mjs — the Rail and Focus layouts (the toolrail and toolwheel blocks, app-launch.js) in the lab, as a person uses them:
 * picked in Settings, tools chosen from a fly-out and from the wheel, the pin, Properties on a picked object, command search, Show all
 * tools, reload, the keyboard, and a 390 px screen. Every app gets the short run; --apps narrows it.
 *   tools/gpu-remote/run.sh --session <name> --lab -- tools/workspace-test/browser-launch.mjs [--apps cadcraft,bimcraft]
 * Screenshots: tmp/shots/launch/. Console errors are listed; 429 (rate limit) lines are counted apart.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url)), REPO = path.resolve(HERE, '../..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const APPS = arg('--apps', 'cadcraft,bimcraft,partcraft,modelcraft,markupcraft,takeoffcraft,civilcraft,detailcraft').split(',');
const SHOTS = path.join(REPO, 'tmp/shots/launch'); fs.mkdirSync(SHOTS, { recursive: true });
/** The tool each app's person picks: Line, Wall, Sketch, Box / Rectangle (the first of these the app has). */
const PICK = { cadcraft: ['draw.line'], bimcraft: ['wall'], partcraft: ['sketch.new'], modelcraft: ['draw.rect'] };
let pass = 0, fail = 0, rate = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m + (d !== '' ? ' [' + d + ']' : '')); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + d + ')' : '')); } };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await launch({ webgl: true });
for (const slug of APPS) {
  console.log('== ' + slug);
  const errors = [];
  const hooks = await import(pathToFileURL(path.join(HERE, 'apps', slug + '.mjs')).href).catch(() => ({}));
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, locale: 'en-US' }); await ctx.addCookies(labCookie());
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push('pageerror ' + e.message));
  page.on('console', (m) => { if (m.type() !== 'error') return; if (/429/.test(m.text())) rate++; else errors.push(m.text().slice(0, 200) + ' ' + (m.location()?.url || '')); });
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, slug + '-' + n + '.png') }).catch(() => {});
  const layout = () => page.evaluate(() => document.querySelector('main')?.dataset.wsLayout || 'standard');
  const mounted = async (key) => { await page.waitForFunction((k) => (document.querySelector('main')?.dataset.wsLayout || 'standard') === k && !document.documentElement.hasAttribute('data-cc-ws-boot'), key, { timeout: 30000 }).catch(() => {}); await wait(700); return layout(); };
  const noRecover = async () => { for (let i = 0; i < 8; i++) { const d = await page.$('[data-autosave-discard]:visible'); if (!d) break; await d.click().catch(() => {}); await wait(150); } };
  const boot = async () => { await page.waitForFunction(() => !!window.ccWorkspaceEngine && !!window.ccShellWorkspace && !!window.ccInput, null, { timeout: 60000 }).catch(() => {}); await wait(1200); await noRecover(); };
  const viaSettings = async (value) => {
    await page.evaluate(() => document.querySelector('[data-settings-open]').click());
    await page.waitForSelector('[data-ws-trigger]', { state: 'attached', timeout: 10000 });
    await page.evaluate(() => { const b = document.querySelector('[data-settings-pane="general"]'), t = b && document.getElementById(b.getAttribute('aria-labelledby')); t?.click(); });
    await page.click('[data-ws-trigger]'); await wait(300);
    const info = await page.evaluate((v) => { const r = document.querySelector('[data-ws-set] input[value="' + v + '"]'), l = r?.closest('label'); return r ? { disabled: r.disabled, name: l.querySelector('.shell-ws-name')?.textContent.trim(), hint: l.querySelector('.shell-ws-hint')?.textContent.trim(), icon: !!l.querySelector('i.bi') } : null; }, value);
    if (value === 'rail') await shot('settings');
    await page.click('[data-ws-set] input[value="' + value + '"]'); await wait(300);
    await page.evaluate(() => document.querySelector('[data-app-settings]')?.close?.());
    return info;
  };
  const toolNow = () => (hooks.toolNow ? hooks.toolNow(page) : page.evaluate(() => 'select'));
  const box = (sel) => page.evaluate((s) => { const n = document.querySelector(s); if (!n) return null; const r = n.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; }, sel);
  const shownAsides = () => page.evaluate(() => [...document.querySelectorAll('main aside')].filter((a) => a.getBoundingClientRect().width > 0 && getComputedStyle(a).display !== 'none').length);
  /** The rail button of the set that holds a tool: open sets until the tool shows. */
  const openSetOf = async (ids) => {
    for (const key of await page.$$eval('[data-launch^="set:"]', (bs) => bs.map((b) => b.dataset.launch))) {
      if (!(await page.$('.ws-launch-fly:not([hidden])')) || (await page.getAttribute('[data-launch="' + key + '"]', 'aria-expanded')) !== 'true') await page.click('[data-launch="' + key + '"]');
      await wait(200);
      for (const id of ids) if (await page.$('.ws-launch-fly [data-ws-command="' + id + '"]')) return { key, id };
    }
    return null;
  };
  const picked = () => page.evaluate(() => { const s = window.ccState?.get?.('selection.count') ?? window.ccWorkspaceEngine?.inspect?.()?.selection ?? null; return typeof s === 'number' ? s : s?.selection?.count ?? s?.count ?? 0; });
  const escapes = async () => { await page.mouse.move(700, 500); await page.keyboard.press('Escape'); await wait(200); await page.keyboard.press('Escape'); await wait(300); };
  /** The wheel: open it, walk the sets (and their pages) until the tool shows, press it. */
  const wheelPick = async (id) => {
    await page.click('.ws-wheel-btn'); await wait(250);
    for (const set of await page.$$eval('[data-launch-set]', (bs) => bs.map((b) => b.dataset.launchSet))) {
      await page.evaluate((v) => document.querySelector('[data-launch-set="' + CSS.escape(v) + '"]')?.click(), set); await wait(150);
      for (let i = 0; i < 8; i++) {
        const t = await page.$('.ws-wheel [data-ws-command="' + id + '"]:not([aria-disabled="true"])');
        if (t) { await t.click(); await wait(500); return true; }
        const next = await page.$('[data-launch-next]'); if (!next) break; await next.click(); await wait(100);
      }
    }
    await page.keyboard.press('Escape'); return false;
  };
  /** BimCraft draws its own wall across the plan (two clicks at height y), leaves the tool and picks it. */
  const wallAt = async (y) => { await page.mouse.click(600, y); await wait(400); await page.mouse.click(900, y); await wait(900); await escapes();
    if ((await toolNow()) !== 'select') ok((await wheelPick('select')) && (await toolNow()) === 'select', "the wheel's Select ends the Wall tool", await toolNow());
    await page.mouse.click(750, y); await wait(700); };
  /** File from the rail or the wheel: the engine's menu, on screen, with New / Open / Save among its lines. */
  const fileCheck = async (sel, from) => {
    await page.click(sel); await wait(400);
    const m = await page.evaluate(() => { const b = document.querySelector('.ws-file-menu'); if (!b) return null; const r = b.getBoundingClientRect(); return { n: b.querySelectorAll('[role="menuitem"]').length, inside: r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight + 1 && r.right <= innerWidth + 1, text: [...b.querySelectorAll('.ws-file-label')].map((x) => x.textContent).slice(0, 6).join(', ') }; });
    ok(m && m.n >= 3 && m.inside, 'File from ' + from + ' opens the menu', JSON.stringify(m));
    await page.keyboard.press('Escape'); await wait(250);
  };
  try {
    await page.goto(BASE + '/lab/' + slug, { waitUntil: 'load', timeout: 90000 }); await boot();
    await page.evaluate(() => { localStorage.setItem('cc-newhere', 'done'); localStorage.setItem('cc-tours', 'off'); localStorage.setItem('cc-autofocus', 'off'); window.ccShellWorkspace.set('duncan'); });
    ok((await mounted('duncan')) === 'duncan', 'starts in another ready layout (the way back)');
    await noRecover();
    if (hooks.prepare) await hooks.prepare(page).catch((e) => errors.push('prepare ' + e.message));
    await wait(800);
    /** Where the running tool and any open dialog stand (printed, to tell an app's own behaviour from the layout's). */
    const stand = async (when) => console.log('       ' + when + ': tool ' + (await toolNow()) + ', dialogs ' + JSON.stringify(await page.evaluate(() => [...document.querySelectorAll('dialog[open]')].map((d) => d.className + (d.matches(':modal') ? ' (modal)' : ' (floating)')))));
    if (slug === 'bimcraft') {   // the same Wall-then-Esc in an existing layout, to compare
      const b = await page.$('[data-ws-command="wall"]:visible, [data-tbx-tool="wall"]:visible');
      if (b) { await b.click(); await wait(600); await stand('duncan, Wall chosen'); await escapes(); await stand('duncan, after Esc Esc'); await escapes(); }
      else console.log('       duncan: no visible Wall button to compare with');
      await page.evaluate(() => window.ccShellWorkspace.set('docked')); await mounted('docked'); await noRecover();
      const d = await page.$('.ws-ribbon [data-ws-command="wall"]:visible');
      if (d) { await d.click(); await wait(600); await stand('docked, Wall chosen'); await escapes(); await stand('docked, after Esc Esc'); await escapes(); await stand('docked, after four Esc');
        const s = await page.$('.ws-ribbon [data-ws-command="select"]:visible'); if (s) { await s.click(); await wait(400); } await stand('docked, after its Select button'); }
      else console.log('       docked: no visible Wall button to compare with');
      await page.evaluate(() => window.ccShellWorkspace.set('duncan')); await mounted('duncan');
    }

    // ---------------- Rail ----------------
    const info = await viaSettings('rail');
    ok(info && !info.disabled && info.name === 'Rail' && info.hint.length > 20 && info.icon, '1 Settings lists Rail with a name, a hint and a picture', JSON.stringify(info && [info.name, info.icon]));
    ok((await mounted('rail')) === 'rail', 'Rail is on');
    await wait(500); await shot('rail');
    const rail = await box('.ws-launch-rail'), stageFill = await page.evaluate(() => { const s = document.querySelector('main.ws-stage, main .ws-stage, .ws-stage').getBoundingClientRect(); return { x: Math.round(s.x), w: Math.round(s.width), vw: innerWidth }; });
    ok(rail && rail.x <= 2 && rail.w <= 80, '1 one icon column at the left', JSON.stringify(rail));
    ok((await shownAsides()) === 0 && stageFill.w >= stageFill.vw - 4, '1 the drawing fills the rest (no side panel)', JSON.stringify(stageFill) + ' asides ' + (await shownAsides()));
    const brand = await box('[data-ws-brand]'); ok(!!brand && brand.w > 0, 'the app mark and name stay');
    const sets = await page.$$eval('[data-launch^="set:"]', (bs) => bs.map((b) => b.getAttribute('aria-label')));
    ok(sets.length >= 2, '2 one icon per tool set', sets.join(', '));
    const want = PICK[slug] || [];
    if (!want.length) { const first = await page.$('[data-launch^="set:"]'); await first.click(); await wait(300); want.push(await page.$$eval('.ws-launch-fly [data-ws-command]:not([aria-disabled="true"])', (bs) => bs.map((b) => b.dataset.wsCommand).find((c) => c !== 'select'))); await page.keyboard.press('Escape'); }
    const found = await openSetOf(want);
    ok(!!found, '2 a rail icon opens its tools', found ? found.key + ' holds ' + found.id : want.join());
    await shot('rail-flyout');
    if (found) {
      await page.click('.ws-launch-fly [data-ws-command="' + found.id + '"]'); await wait(900);
      ok(!(await page.$('.ws-launch-fly:not([hidden])')), '2 choosing a tool closes the fly-out');
      const bar = await page.evaluate(() => document.querySelector('.ws-options')?.textContent.trim().slice(0, 90));
      if (PICK[slug]) ok((await toolNow()) !== 'select', '2 the tool runs', (await toolNow()) + ' | options bar: ' + bar);
      else console.log('       options bar: ' + bar);
      await shot('rail-tool');
      if (slug === 'bimcraft') { await page.mouse.click(600, 380); await wait(400); await page.mouse.click(900, 380); await wait(900); }
      await page.mouse.move(700, 500); await page.keyboard.press('Escape'); await wait(200); await page.keyboard.press('Escape'); await wait(300);
      // pin
      await page.click('[data-launch="' + found.key + '"]'); await wait(200); await page.click('.ws-launch-fly [data-launch-pin]');
      await page.click('.ws-launch-fly [data-ws-command="' + found.id + '"]'); await wait(900);
      ok(!!(await page.$('.ws-launch-fly:not([hidden])')), '2 a pinned fly-out stays');
      await page.keyboard.press('Escape'); await wait(300);
      ok(!(await page.$('.ws-launch-fly:not([hidden])')), '2 Esc closes it');
      await page.mouse.move(700, 500); await page.keyboard.press('Escape'); await wait(200); await page.keyboard.press('Escape'); await wait(300);
      // outside click
      await page.click('[data-launch="' + found.key + '"]'); await wait(200); await page.mouse.click(900, 500); await wait(300);
      ok(!(await page.$('.ws-launch-fly:not([hidden])')), '2 a click outside closes it');
      await page.keyboard.press('Escape'); await wait(200); await page.keyboard.press('Escape'); await wait(200);
    }
    await fileCheck('[data-launch="file"]', 'the rail');
    // keyboard: the rail and its fly-out
    await page.focus('[data-launch^="set:"]'); await page.keyboard.press('ArrowDown');
    const at = await page.evaluate(() => document.activeElement?.dataset?.launch);
    await page.keyboard.press('Enter'); await wait(250);
    const inFly = await page.evaluate(() => document.activeElement?.dataset?.wsCommand || '');
    await page.keyboard.press('ArrowRight'); const next = await page.evaluate(() => document.activeElement?.dataset?.wsCommand || '');
    await page.keyboard.press('Escape'); await wait(200);
    const back = await page.evaluate(() => document.activeElement?.dataset?.launch);
    ok(at && /^set:/.test(at) && inFly && next && next !== inFly && back === at, 'arrow keys and Enter walk the rail; Esc returns', [at, inFly, next, back].join(' '));

    // Properties with an object picked
    await page.evaluate(() => window.ccInput.commands.some((c) => c.id === 'edit.select-all') && window.ccInput.run('edit.select-all'));
    if (slug === 'partcraft') await page.evaluate(() => document.querySelector('[data-pc-tree] [role="treeitem"], .pc-tree li button, .pc-tree [data-feature]')?.click());
    if (slug === 'bimcraft') await page.evaluate(() => { const d = window.bimcraftPlan?.state?.data; });
    if (slug === 'bimcraft') { await escapes(); await stand('rail, before picking'); if ((await toolNow()) !== 'select') {   // Esc leaves the Wall tool on in Docked too: a person presses Select
      const at = await openSetOf(['select']); if (at) { await page.click('.ws-launch-fly [data-ws-command="select"]'); await wait(400); }
      ok(!!at && (await toolNow()) === 'select', "the rail's Select ends the Wall tool", await toolNow()); } await page.evaluate(() => window.ccInput.run('edit.select-all')); }   // the Esc above cleared the selection select-all made: pick again (a click at a fixed spot hit nothing in the plan)
    await wait(700);
    if (slug === 'cadcraft' || slug === 'bimcraft') ok((await picked()) >= 1, '3 an object is picked', await picked());
    if (await page.$('[data-launch="pal:properties"]')) {
      await page.click('[data-launch="pal:properties"]'); await wait(400);
      const p = await page.evaluate(() => { const a = document.querySelector('main aside.ws-launch-open'); if (!a) return null; const f = [...a.querySelectorAll('input:not([type="hidden"]), select, textarea')].filter((x) => x.getBoundingClientRect().width > 0); return { w: Math.round(a.getBoundingClientRect().width), fields: f.length, editable: f.filter((x) => !x.disabled && !x.readOnly).length, text: a.textContent.replace(/\s+/g, ' ').trim().slice(0, 100) }; });
      ok(p && p.w > 150 && p.text.length > 0, '3 Properties opens from the rail', JSON.stringify(p));
      await shot('rail-properties');
      if (slug === 'cadcraft' || slug === 'bimcraft') {   // change a value: the first number field that takes it and keeps it
        const fields = () => page.$$('main aside.ws-launch-open input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([type="color"])');
        const tried = [];
        let changed = '';
        for (let i = 0; i < (await fields()).length && !changed && tried.length < 10; i++) {
          const h = (await fields())[i]; if (!h || !(await h.isVisible()) || !(await h.isEditable())) continue;
          const v = await h.inputValue(); const m = /^(-?\d+(?:\.\d+)?)(\s*[A-Za-z\u00b0"']{0,4})$/.exec(v.trim()); if (!m) continue;   // a number, or a number with its unit
          const to = String(Math.round(Number(m[1])) + 7) + m[2]; tried.push(v);
          await h.fill(to); await h.press('Enter'); await wait(900);
          const now = await (await fields())[i]?.inputValue().catch(() => '');
          if (Math.abs(parseFloat(now) - parseFloat(to)) < 1e-6) changed = v + ' -> ' + now;
        }
        ok(!!changed, '3 a value can be changed there', changed || 'tried ' + tried.join(', '));
        await shot('rail-properties-changed');
      }
      await page.keyboard.press('Escape'); await wait(300);
      ok((await shownAsides()) === 0, '3 Esc puts Properties away');
    } else ok(false, '3 the rail has a Properties button');
    for (const k of await page.$$eval('[data-launch^="pal:"], [data-launch="other"]', (bs) => bs.map((b) => b.dataset.launch))) {
      await page.click('[data-launch="' + k + '"]'); await wait(300);
      const w = await page.evaluate(() => document.querySelector('main aside.ws-launch-open')?.textContent.trim().length || 0);
      ok(w > 0, 'the rail opens ' + k, w); await page.click('[data-launch="' + k + '"]'); await wait(150);
    }
    await page.click('[data-launch="settings"]'); await wait(300);
    ok(await page.evaluate(() => !!document.querySelector('[data-app-settings][open]')), 'Settings from the rail');
    await page.evaluate(() => document.querySelector('[data-app-settings]')?.close?.());
    if (slug === 'civilcraft') {   // Landscape's tools are a set of their own while that workspace is on, as its ribbon tab is
      const before = await page.$$eval('[data-launch^="set:"]', (bs) => bs.length);
      await page.click('[data-launch^="set:"]'); await wait(300);
      await page.click('.ws-launch-fly [data-ws-command="ws.landscape"]'); await wait(1200);
      const names = await page.$$eval('[data-launch^="set:"]', (bs) => bs.map((b) => b.getAttribute('aria-label')));
      ok(names.length === before + 1 && names.includes('Landscape'), 'CivilCraft: switching to Landscape adds its tool set', names.join(', '));
      await page.click('[data-launch^="set:"]'); await wait(300);
      await page.click('.ws-launch-fly [data-ws-command="ws.civil"]'); await wait(900);
    }

    // ---------------- reload, Show all tools ----------------
    await page.reload({ waitUntil: 'load' }); await boot();
    ok((await mounted('rail')) === 'rail', '5 reload keeps Rail'); await noRecover();
    await page.click('[data-launch="all"]'); ok((await mounted('duncan')) === 'duncan', '5 Show all tools returns to the layout used before', await layout());
    ok((await shownAsides()) >= 1, '5 its panels are back');
    ok(!(await page.$('.ws-launch-rail, .ws-launch-fly, .ws-launch-panel-head')), 'nothing of the rail is left behind');

    // ---------------- Focus ----------------
    await noRecover(); if (hooks.prepare) await hooks.prepare(page).catch(() => {}); await wait(500);
    const fi = await viaSettings('focus');
    ok(fi && !fi.disabled && fi.name === 'Focus' && fi.hint.length > 20 && fi.icon, '1 Settings lists Focus with a name, a hint and a picture', fi && fi.name);
    ok((await mounted('focus')) === 'focus', 'Focus is on'); await wait(500);
    const chrome = await page.evaluate(() => ['.app-bar', '.ws-titlebar', '.ws-options', '.ws-statusbar', '.ws-launch-rail', 'main > [role="toolbar"]'].filter((s) => [...document.querySelectorAll(s)].some((n) => n.getBoundingClientRect().height > 0 && getComputedStyle(n).display !== 'none' && getComputedStyle(n).visibility !== 'hidden')));
    ok(!chrome.length && !!(await page.$('.ws-wheel-btn')) && (await shownAsides()) === 0, '4 only the drawing and one round button', chrome.join() + ' asides ' + (await shownAsides()));
    ok(!!(await box('.ws-launch-brand'))?.w && (await page.$$('.ws-launch-shell button')).length === 4, 'the app mark and the four shell buttons stay');
    await shot('focus');
    await page.click('.ws-wheel-btn'); await wait(300);
    const wsets = await page.$$eval('[data-launch-set]', (bs) => bs.map((b) => b.getAttribute('aria-label')));
    ok(wsets.length >= 2, '4 the wheel shows the tool sets', wsets.join(', '));
    await shot('focus-wheel');
    const small = await page.$$eval('.ws-wheel button', (bs) => bs.filter((b) => { const r = b.getBoundingClientRect(); return r.width < 44 || r.height < 44; }).length);
    ok(!small, '4 every target in the wheel is 44 px or more', small);
    await page.click('.ws-wheel-btn'); await wait(200); ok(!(await page.isVisible('.ws-wheel')), '4 a second tap closes the wheel');
    await page.click('.ws-wheel-btn'); await wait(200); await page.keyboard.press('Escape'); await wait(200); ok(!(await page.isVisible('.ws-wheel')), '4 Esc closes the wheel');
    const want2 = found ? found.id : want[0];
    await page.click('.ws-wheel-btn'); await wait(250);
    let got = false;
    for (const id of await page.$$eval('[data-launch-set]', (bs) => bs.map((b) => b.dataset.launchSet))) {
      await page.click('[data-launch-set="' + id + '"]'); await wait(150);
      for (let i = 0; i < 8 && !got; i++) { got = !!(await page.$('.ws-wheel [data-ws-command="' + want2 + '"]')); if (got) break; const n = await page.$('[data-launch-next]'); if (!n) break; await n.click(); await wait(100); }
      if (got) break;
    }
    ok(got, '4 pick a set, then a tool', want2);
    await shot('focus-wheel-tools');
    if (got) {
      await page.click('.ws-wheel [data-ws-command="' + want2 + '"]'); await wait(900);
      ok(!(await page.isVisible('.ws-wheel')), '4 choosing a tool closes the wheel');
      if (PICK[slug]) ok((await toolNow()) !== 'select', '4 the tool runs', (await toolNow()) + ' | hint: ' + (await page.evaluate(() => document.querySelector('.ws-launch-hint:not([hidden])')?.textContent.trim().slice(0, 80) || '')));
      await shot('focus-tool');
      if (slug === 'cadcraft') {   // draw with it: two clicks make a line
        const before = await page.evaluate(() => window.cadcraft.doc.count());
        await page.mouse.click(600, 450); await wait(300); await page.mouse.click(800, 560); await wait(300); await page.keyboard.press('Escape'); await wait(400);
        const after = await page.evaluate(() => window.cadcraft.doc.count());
        ok(after > before, '4 a line is drawn', before + ' -> ' + after);
      }
      if (slug === 'bimcraft') {
        await wallAt(300);
        ok((await picked()) >= 1 && !!(await page.$('main aside.ws-launch-open')), '4 a wall is drawn and, picked, Properties slides in', await picked());
        await shot('focus-properties');
      }
      await escapes();
    }
    // Properties slides in on a selection, goes when nothing is picked
    await page.evaluate(() => window.ccInput.commands.some((c) => c.id === 'edit.select-all') && window.ccInput.run('edit.select-all'));
    await wait(700);
    const sel = await page.evaluate(() => window.ccState?.get?.('selection.count') ?? window.ccWorkspaceEngine?.inspect?.()?.selection ?? null);
    const slid = !!(await page.$('main aside.ws-launch-open'));
    if (slug === 'cadcraft') { ok(slid, '4 Properties slides in on a selection', 'selected ' + JSON.stringify(sel)); await shot('focus-properties');
      await page.evaluate(() => window.cadcraft && window.ccInput.run('edit.select-none')); await wait(700);
      ok(!(await page.$('main aside.ws-launch-open')), '4 and goes when nothing is picked'); }
    else console.log('       after select-all: selection ' + JSON.stringify(sel) + ', Properties slid in: ' + slid);
    await page.click('.ws-wheel-btn'); await wait(250);
    await fileCheck('[data-launch-file]', 'the wheel');
    // command search from the middle; Undo and Redo and Show all tools in the wheel
    await page.click('.ws-wheel-btn'); await wait(250);
    ok((await page.$$('.ws-wheel [data-launch-act]')).length === 3, '4 Undo, Redo and Show all tools are in the wheel');
    await page.click('[data-launch-search]'); await page.keyboard.type('line'); await wait(600);
    const hits = await page.evaluate(() => { const d = document.querySelector('.shell-palette[open], dialog.shell-palette, dialog[open]'); return d ? { q: d.querySelector('input')?.value, n: d.querySelectorAll('[role="option"]').length } : null; });
    ok(hits && hits.q === 'line' && hits.n > 0, '4 typing in the middle searches the commands', JSON.stringify(hits));
    await shot('focus-search');
    await page.keyboard.press('Escape'); await wait(300);
    // keyboard: the wheel
    await page.focus('.ws-wheel-btn'); await page.keyboard.press('Enter'); await wait(250);
    const s1 = await page.evaluate(() => document.activeElement?.dataset?.launchSet || '');
    await page.keyboard.press('ArrowRight'); const s2 = await page.evaluate(() => document.activeElement?.dataset?.launchSet || '');
    await page.keyboard.press('Enter'); await wait(200);
    const t1 = await page.evaluate(() => document.activeElement?.dataset?.wsCommand || '');
    await page.keyboard.press('ArrowRight'); const t2 = await page.evaluate(() => document.activeElement?.dataset?.wsCommand || '');
    await page.keyboard.press('Escape'); await wait(200);
    ok(s1 && s2 && s1 !== s2 && t1 && t2 !== t1 && !(await page.isVisible('.ws-wheel')), 'arrow keys and Enter walk the wheel', [s1, s2, t1, t2].join(' '));
    await escapes();
    if (got) {   // Enter on a tool runs it (an app with a command line must not take the key)
      await page.focus('.ws-wheel-btn'); await page.keyboard.press('Enter'); await wait(250);
      for (const id of await page.$$eval('[data-launch-set]', (bs) => bs.map((b) => b.dataset.launchSet))) {
        await page.focus('[data-launch-set="' + id + '"]'); await page.keyboard.press('Enter'); await wait(150);
        if (await page.$('.ws-wheel [data-ws-command="' + want2 + '"]')) break;
      }
      const there = !!(await page.$('.ws-wheel [data-ws-command="' + want2 + '"]'));
      if (there) { await page.focus('.ws-wheel [data-ws-command="' + want2 + '"]'); await page.keyboard.press('Enter'); await wait(900); }
      ok(there && !(await page.isVisible('.ws-wheel')) && (!PICK[slug] || (await toolNow()) !== 'select'), 'Enter on a tool in the wheel runs it', await toolNow());
      await escapes();
    }
    await page.reload({ waitUntil: 'load' }); await boot();
    ok((await mounted('focus')) === 'focus', '5 reload keeps Focus'); await noRecover();

    // ---------------- 390 px ----------------
    await page.setViewportSize({ width: 390, height: 800 }); await wait(1200);
    const wide = () => page.evaluate(() => ({ doc: document.documentElement.scrollWidth, bars: [...document.querySelectorAll('.app-bar, .ws-titlebar, .ws-options, .ws-statusbar, .ws-launch-rail, .ws-launch-fly, .ws-launch-shell, .ws-launch-brand, .ws-wheel, .ws-wheel-btn, main aside.ws-launch-open, [data-phone-bar], main > [role="toolbar"], main > footer')]
      .filter((n) => { const r = n.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(n).visibility !== 'hidden' && (r.right > 391 || r.left < -1); }).map((n) => n.className + ' ' + Math.round(n.getBoundingClientRect().left) + '..' + Math.round(n.getBoundingClientRect().right)) }));
    ok((await layout()) === 'focus', '6 Focus stays on at 390 px');
    await page.click('.ws-wheel-btn'); await wait(300);
    await page.click('[data-launch-set]'); await wait(250);
    let w = await wide(); await shot('phone-focus-wheel');
    ok(w.doc <= 390 && !w.bars.length, '6 Focus: nothing wider than the screen, wheel open', JSON.stringify(w));
    await page.keyboard.press('Escape');
    await page.evaluate(() => window.ccShellWorkspace.set('rail')); ok((await mounted('rail')) === 'rail', '6 Rail is on at 390 px'); await wait(500);
    w = await wide(); await shot('phone-rail');
    ok(w.doc <= 390 && !w.bars.length, '6 Rail: no bar wider than the screen', JSON.stringify(w));
    await page.click('[data-launch^="set:"]'); await wait(300); w = await wide(); await shot('phone-rail-flyout');
    ok(w.doc <= 390 && !w.bars.length && !!(await page.$('.ws-launch-fly:not([hidden])')), '6 Rail: a fly-out fits', JSON.stringify(w));
    await page.keyboard.press('Escape'); await wait(200);
    await page.click('[data-launch="pal:properties"]').catch(() => {}); await wait(300); w = await wide();
    ok(w.doc <= 390 && !w.bars.length, '6 Rail: Properties fits', JSON.stringify(w));
    await page.keyboard.press('Escape');
    await page.setViewportSize({ width: 1400, height: 900 });
    await page.evaluate(() => window.ccShellWorkspace.set('standard')); await wait(800);
    ok((await layout()) === 'standard' && !(await page.$('.ws-launch-rail, .ws-wheel-btn')) && (await shownAsides()) >= 1, 'leaving puts the classic page back');
    // the "I'm new" card's style list (the first-start choice there is)
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('cc-newhere-open'))); await wait(600);
    for (let i = 0; i < 8 && !(await page.$('#nh-layout')); i++) { if (!(await page.isVisible('[data-newhere-next]'))) break; await page.click('[data-newhere-next]'); await wait(300); }
    const offered = await page.$$eval('#nh-layout option', (o) => o.map((x) => x.value));
    ok(offered.includes('rail') && offered.includes('focus'), 'the "I\'m new" card lists Rail and Focus', offered.join(', '));
    await shot('newhere');
    await page.evaluate(() => document.querySelector('[data-newhere-close]')?.click());
  } catch (e) { ok(false, 'the run', e.message.split('\n').slice(0, 7).join(' / ')); await shot('failed'); }
  ok(!errors.length, 'no console errors', errors.slice(0, 4).join(' | '));
  await ctx.close();
}
await browser.close();
console.log(pass + ' passed, ' + fail + ' failed; rate-limit (429) console lines set aside: ' + rate);
process.exit(fail ? 1 : 0);
