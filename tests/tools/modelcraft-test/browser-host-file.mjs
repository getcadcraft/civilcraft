#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-host-file.mjs: the host file (MW.1685) on the real /lab pages of ModelCraft and PartCraft. The lab never holds a
 * host.json: this test answers the request for it (and for the profile) itself.
 *   node tools/modelcraft-test/browser-host-file.mjs [modelcraft|partcraft|both] [hide|held]
 */
import fs from 'node:fs';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' - ' + extra : '')); } };
const only = ['modelcraft', 'partcraft'].includes(process.argv[2]) ? process.argv[2] : '';
const part = process.argv[3] || '';   // 'hide' = only MW.1813's part, 'held' = only MW.1685's
const OUT = 'tmp/shots/host-file';
fs.mkdirSync(OUT, { recursive: true });
// ip=<the server holding this lab>: the workstation's browser goes there when the public name points elsewhere
const ip = process.argv.find((x) => x.startsWith('ip='))?.slice(3);
const browser = await launch({ webgl: true, ...(ip ? { args: ['--host-resolver-rules=MAP getcadcraft.com ' + ip, '--ignore-certificate-errors'] } : {}) });
const LINE = 'Set by the host of this copy';

async function session() {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block', acceptDownloads: true });
  await ctx.addCookies(labCookie());
  const files = {};   // name → body; absent = the server's own answer (404 in the lab)
  await ctx.route(/\/lab\/(host|school[\w.-]*)\.json(\?.*)?$/, (route) => {
    const name = new URL(route.request().url()).pathname.split('/').pop();
    if (files[name] === undefined) return route.continue();
    return route.fulfill({ status: 200, contentType: 'application/json', body: files[name] });
  });
  await ctx.route(/\/api\/(account\/library-session|v1\/)/, (route) => route.abort());
  const page = await ctx.newPage();
  page.setDefaultTimeout(30000);
  page.setDefaultNavigationTimeout(90000);
  const errors = [], warns = [];
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) errors.push(m.text()); if (/host\.json|school/.test(m.text())) warns.push(m.text()); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  return { ctx, page, files, errors, warns };
}
const go = async (page, app, query = '') => {
  await page.goto(BASE + '/lab/' + app + query, { waitUntil: 'load' });
  await page.waitForFunction((a) => window[a] && window.ccInput && window.ccHost?.done, app, { timeout: 90000 });
  await page.waitForTimeout(1200);
  await page.click('[data-autosave-discard-all]', { timeout: 500 }).catch(() => {});
};
const record = (page) => page.evaluate(() => Object.fromEntries(Object.keys(localStorage).filter((k) => /^(modelcraft\.(settings|input)|partcraft\.(settings|input)|cc-input-family|cc-workspace(-app)?|cc-mc-(my-shapes|hidden-tabs|size-from-middle))$/.test(k)).sort()
  .map((k) => [k, Object.getOwnPropertyDescriptor(Storage.prototype, 'getItem') && localStorage[k]])));
const canon = (v) => (typeof v === 'string' && v.startsWith('{') ? canon(JSON.parse(v)) : v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon(v[k])])) : v);
const sameRecord = (before, after) => Object.keys(before).every((k) => JSON.stringify(canon(before[k])) === JSON.stringify(canon(after[k])));
const openSettings = async (page, app) => {
  await page.evaluate(() => { const d = document.querySelector('dialog[data-app-settings]'); if (!d.open) { const b = document.querySelector('[data-settings-open]'); b.click(); } });
  await page.waitForSelector('dialog[data-app-settings][open]');
  await page.waitForTimeout(600);
};
const closeSettings = (page) => page.evaluate(() => document.querySelector('dialog[data-app-settings]').close());
const control = (page, sel) => page.evaluate((q) => { const els = [...document.querySelectorAll('dialog[data-app-settings] ' + q)]; return { n: els.length, disabled: els.length && els.every((e) => e.disabled), line: [...document.querySelectorAll('[data-host-line]')].map((p) => p.dataset.hostLine) }; }, sel);
/** Try the change the way a person would, even though the control is held: set it and send the event. */
const force = (page, sel, value) => page.evaluate(([q, v]) => { const e = document.querySelector('dialog[data-app-settings] ' + q); if (e.type === 'checkbox') e.checked = v; else e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); }, [sel, value]);
const said = (page) => page.evaluate(() => (document.querySelector('[data-msg]') || document.querySelector('[data-status]'))?.textContent || '');

async function modelcraft() {
  const { ctx, page, files, errors, warns } = await session();
  // (b) no file
  await go(page, 'modelcraft');
  const none = await page.evaluate(() => ({ cls: document.documentElement.getAttribute('data-cc-class'), problems: window.ccHost.problems.length, ms: window.ccHost.ms, wait: document.documentElement.classList.contains('cc-host-wait') }));
  ok(!none.cls && none.problems === 0 && !none.wait, 'b: no file, the app as usual and nothing said (answered in ' + none.ms + ' ms)', JSON.stringify(none));
  ok(warns.length === 0, 'b: no console words about it', warns.join(' | '));
  // the person's own settings
  await page.evaluate(() => window.ccInput.setStyle('modeler'));
  await openSettings(page, 'modelcraft');
  await force(page, 'select[name="mcScroll"], input[name="mcScroll"][value="trackpad"]', 'trackpad');
  await force(page, 'input[name="mcNewGrid"]', false);
  await closeSettings(page);
  await page.evaluate(() => localStorage.setItem('cc-workspace', 'standard'));
  await page.waitForTimeout(500);
  const before = await record(page);
  ok(/"style":"modeler"/.test(before['modelcraft.input'] || ''), 'set up: the person has the Modeler style stored', JSON.stringify(before));

  // (a) the class
  files['host.json'] = JSON.stringify({ modelcraft: { class: 'beginner' } });
  await go(page, 'modelcraft', '?class=off');
  await page.waitForTimeout(4000);
  const s = await page.evaluate(() => ({ style: window.ccInput.current().id, cls: document.documentElement.getAttribute('data-cc-class'), note: document.querySelector('[data-class-note]')?.textContent || '',
    dialogs: [...document.querySelectorAll('dialog[open]')].length, offer: !!document.querySelector('.nh-offer, [data-newhere-offer]')?.offsetParent,
    away: [...document.querySelectorAll('a[href]')].filter((a) => a.getClientRects().length && getComputedStyle(a).visibility !== 'hidden' && !a.getAttribute('href').startsWith('#') && (new URL(a.href).origin !== location.origin || a.target === '_blank')).map((a) => a.href) }));
  ok(s.style === 'beginner' && s.cls === 'beginner' && s.note === LINE, 'a: the plain address (even with ?class=off) opens in the Beginner style', JSON.stringify(s));
  ok(s.dialogs === 0 && !s.offer && s.away.length === 0, 'a: nothing opens at start and no link leaves the app', JSON.stringify(s));
  await page.screenshot({ path: OUT + '/mc-class.png' });
  await openSettings(page, 'modelcraft');
  await page.waitForSelector('[data-input-held]');
  const held = await page.evaluate(() => ({ line: document.querySelector('[data-input-held]').textContent, radios: [...document.querySelectorAll('input[name="ccInputStyle"]')].every((r) => r.disabled), copy: !!document.querySelector('[data-class-copy]') }));
  ok(held.line === LINE && held.radios && !held.copy, 'a: Settings shows the style held with the host line', JSON.stringify(held));
  ok(await page.evaluate(() => window.ccInput.setStyle('modeler') === false && window.ccInput.current().id === 'beginner'), 'a: the style cannot be changed by a command');
  await page.locator('[data-input-held]').scrollIntoViewIfNeeded();
  await page.screenshot({ path: OUT + '/mc-class-settings.png' });
  await closeSettings(page);

  // (c) broken
  files['host.json'] = '{ "modelcraft": ';
  await go(page, 'modelcraft');
  await page.waitForTimeout(3500);
  const b = await page.evaluate(() => ({ style: window.ccInput.current().id, list: (window.ccProblems?.store?.list?.({}) || []).filter((p) => p.id.startsWith('host.file')).map((p) => p.text), shown: !document.documentElement.classList.contains('cc-host-wait') }));
  ok(b.style === 'modeler' && b.shown && b.list.length === 1 && /host\.json/.test(b.list[0]), 'c: a broken file: the app as usual and one line naming it', JSON.stringify(b));
  ok(warns.filter((w) => /not readable/.test(w)).length === 1, 'c: and once on the console', warns.join(' | '));

  // the profile fills what a person has never stored
  const fresh = await session();
  fresh.files['school.json'] = JSON.stringify({ format: 'modelcraft-settings', version: 1, app: 'modelcraft', values: { cursor: 'large', corner: 'axes', menuStyle: 'modeler' } });
  fresh.files['host.json'] = JSON.stringify({ modelcraft: { profile: 'school.json' } });
  await fresh.ctx.addInitScript(() => { if (!sessionStorage.getItem('once')) { sessionStorage.setItem('once', '1'); for (const k of ['modelcraft.settings', 'modelcraft.input', 'cc-input-family']) localStorage.removeItem(k); } });
  await go(fresh.page, 'modelcraft');
  const f = await fresh.page.evaluate(() => ({ cursor: window.modelcraft.settings.cursor, corner: window.modelcraft.settings.corner, style: window.ccInput.current().id }));
  ok(f.cursor === 'large' && f.corner === 'axes' && f.style === 'modeler', 'e: a person with nothing stored starts with the profile', JSON.stringify(f));
  await fresh.ctx.close();

  // (e) a profile with fixed options, one unknown name
  files['school.modelcraft-settings.json'] = JSON.stringify({ format: 'modelcraft-settings', version: 1, app: 'modelcraft', values: { scroll: 'mouse', snap: false, corner: 'axes', cursor: 'large', menuStyle: 'modelcraft' } });
  files['host.json'] = JSON.stringify({ modelcraft: { profile: 'school.modelcraft-settings.json', fixed: ['scroll', 'snap', 'nosuch'] } });
  await go(page, 'modelcraft');
  await page.waitForTimeout(2500);
  let v = await page.evaluate(() => ({ ...window.modelcraft.settings, style: window.ccInput.current().id, list: (window.ccProblems?.store?.list?.({}) || []).filter((p) => p.id.startsWith('host.file')).map((p) => p.text) }));
  ok(v.scroll === 'mouse' && v.snap === false, 'e: the fixed values come from the profile', JSON.stringify([v.scroll, v.snap]));
  ok(v.cursor === 'medium' && v.corner === 'cube', 'e: what the person has stored is not taken over', JSON.stringify([v.cursor, v.corner]));
  ok(v.style === 'modeler' && v.newGrid === false, 'e: the person’s own stored style and option stay', JSON.stringify([v.style, v.newGrid]));
  ok(v.list.length === 1 && /nosuch/.test(v.list[0]), 'e: an unknown name is reported, the rest holds', v.list.join(' | '));
  await openSettings(page, 'modelcraft');
  let c = await control(page, '[name="mcScroll"]');
  ok(c.disabled && c.line.includes('scroll'), 'e: scroll is shown held with the line', JSON.stringify(c));
  c = await control(page, '[name="mcSnap"]');
  ok(c.disabled && c.line.includes('snap'), 'e: snapping is shown held with the line', JSON.stringify(c));
  await page.screenshot({ path: OUT + '/mc-fixed.png' });
  await force(page, '[name="mcSnap"]', true);
  await page.waitForTimeout(200);
  ok(await page.evaluate(() => window.modelcraft.settings.snap) === false && (await said(page)) === LINE, 'e: Settings is refused with the host line', await said(page));
  await force(page, 'select[name="mcCursor"], input[name="mcCursor"][value="small"]', 'small');
  await closeSettings(page);
  await page.evaluate(() => { document.querySelector('[data-msg], [data-status]').textContent = ''; });
  const keys = await page.evaluate(() => window.ccInput.keysOf?.('view.snap') || window.ccInput.keysOf?.('view.snapping') || []);
  await page.evaluate(() => document.querySelector('[data-mc-toggle="snap"]').click());
  await page.waitForTimeout(200);
  ok(await page.evaluate(() => window.modelcraft.settings.snap) === false && (await said(page)) === LINE, 'e: the command is refused with the host line (keys of it: ' + JSON.stringify(keys) + ')', await said(page));
  await page.evaluate(() => { localStorage.setItem('modelcraft.settings', JSON.stringify({ ...window.modelcraft.settings, scroll: 'trackpad' })); window.modelcraft.reloadSettings(); });
  ok(await page.evaluate(() => window.modelcraft.settings.scroll) === 'mouse', 'e: settings coming in from outside cannot change it');
  await go(page, 'modelcraft');
  v = await page.evaluate(() => ({ ...window.modelcraft.settings }));
  ok(v.cursor === 'small' && v.snap === false, 'e: a change to an option that is not fixed is kept over a reload', JSON.stringify([v.cursor, v.snap]));
  await openSettings(page, 'modelcraft');
  await page.waitForSelector('[data-settings-export]');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.evaluate(() => document.querySelector('[data-settings-export]').click())]);
  const exp = JSON.parse(fs.readFileSync(await dl.path(), 'utf8'));
  ok(exp.format === 'modelcraft-settings' && exp.values.cursor === 'small' && exp.values.menuStyle === 'modeler', 'e: Export settings writes a file a profile can be', JSON.stringify([dl.suggestedFilename(), exp.values.menuStyle]));
  await closeSettings(page);

  // menu style fixed
  files['host.json'] = JSON.stringify({ modelcraft: { profile: 'school.modelcraft-settings.json', profileWins: true, fixed: ['menuStyle'] } });
  await go(page, 'modelcraft');
  v = await page.evaluate(() => ({ style: window.ccInput.current().id, set: window.ccInput.setStyle('modeler'), cursor: window.modelcraft.settings.cursor, scroll: window.modelcraft.settings.scroll }));
  ok(v.style === 'modelcraft' && v.set === false, 'e: a fixed menu style holds', JSON.stringify(v));
  ok(v.cursor === 'large' && v.scroll === 'mouse', 'e: profileWins: the profile beats what is stored at each start', JSON.stringify(v));

  // (f) take the host file away
  delete files['host.json'];
  await go(page, 'modelcraft');
  const after = await record(page);
  ok(sameRecord(before, after), 'f: without the host file the person’s stored settings are back, every value', JSON.stringify({ before, after }));
  v = await page.evaluate(() => ({ style: window.ccInput.current().id, scroll: window.modelcraft.settings.scroll, newGrid: window.modelcraft.settings.newGrid }));
  ok(v.style === 'modeler' && v.scroll === 'trackpad' && v.newGrid === false, 'f: and in use', JSON.stringify(v));
  ok(errors.length === 0, 'no console errors', errors.join(' | '));
  await ctx.close();
}

async function partcraft() {
  const { ctx, page, files, errors } = await session();
  await ctx.addInitScript(() => { try { localStorage.removeItem('partcraft.exactKernel'); } catch { /* none */ } });
  await go(page, 'partcraft');
  await openSettings(page, 'partcraft');
  await force(page, 'input[name="pcOrbit"][value="left"]', 'left');
  await closeSettings(page);
  // the person's own key for the base planes, so a fixed option can be tried with a key
  await page.evaluate(async () => { const M = await import('/assets/scripts/app-input.js'); const reg = await import('/assets/apps/partcraft/dev/input-partcraft.js');
    let st = M.readState(localStorage.getItem('partcraft.input'), reg);
    st = M.addCustom(st, { format: M.FORMAT, version: M.VERSION, name: 'Own keys', base: reg.STYLE_ORDER[0], keys: { 'view.planes': ['Shift+L'] } }).state;
    st.style = st.custom[st.custom.length - 1].id; localStorage.setItem('partcraft.input', M.writeState(st)); });
  await go(page, 'partcraft');
  await page.waitForTimeout(400);
  const before = await record(page);
  files['school.partcraft-settings.json'] = JSON.stringify({ format: 'partcraft-settings', version: 1, app: 'partcraft', profiles: [{ name: 'School', values: { scroll: 'mouse', planes: false, corner: 'axes' } }] });
  files['host.json'] = JSON.stringify({ partcraft: { profile: 'school.partcraft-settings.json', fixed: ['scroll', 'planes'] } });
  await go(page, 'partcraft');
  const now = () => page.evaluate(() => JSON.parse(localStorage.getItem('partcraft.settings') || '{}'));
  let v = await now();
  ok(v.scroll === 'mouse' && v.planes === false, 'd: the profile is in use', JSON.stringify([v.scroll, v.planes, v.corner]));
  await openSettings(page, 'partcraft');
  let c = await control(page, '[name="pcScroll"]');
  ok(c.disabled && c.line.includes('scroll'), 'd: scroll is shown held with the line', JSON.stringify(c));
  await page.screenshot({ path: OUT + '/pc-fixed.png' });
  await force(page, 'input[name="pcScroll"][value="trackpad"]', 'trackpad');
  await page.waitForTimeout(200);
  ok((await now()).scroll === 'mouse' && (await said(page)) === LINE, 'd: Settings is refused with the host line', await said(page));
  await force(page, 'input[name="pcCorner"][value="none"], select[name="pcCorner"]', 'none');
  await closeSettings(page);
  await page.evaluate(() => { document.querySelector('[data-msg], [data-status]').textContent = ''; });
  await page.evaluate(() => { document.activeElement?.blur(); });
  await page.keyboard.press('Shift+L');
  await page.waitForTimeout(500);
  ok((await now()).planes === false && (await said(page)) === LINE, 'd: a key (Shift+L, the base planes) is refused with the host line', await said(page));
  await page.evaluate(() => { document.querySelector('[data-status]').textContent = ''; window.ccInput.run('view.planes'); });
  await page.waitForTimeout(500);
  ok((await now()).planes === false && (await said(page)) === LINE, 'd: the command is refused with the host line', await said(page));
  // an imported profile
  await openSettings(page, 'partcraft');
  await page.evaluate(() => { const i = document.querySelector('[data-pc-prof-file]'); const dt = new DataTransfer(); dt.items.add(new File([JSON.stringify({ format: 'partcraft-settings', version: 1, app: 'partcraft', profiles: [{ name: 'Mine', values: { scroll: 'trackpad', planes: true, wallMin: 1.5 } }] })], 'mine.json')); i.files = dt.files; i.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.waitForSelector('[data-pc-prof-act="apply"]', { state: 'attached' });
  await page.evaluate(() => { document.querySelector('[data-pc-prof-act="apply"]').click(); document.querySelector('[data-pc-prof-go]').click(); });
  await page.waitForTimeout(400);
  v = await now();
  const msg = await page.textContent('[data-pc-prof-msg]');
  ok(v.scroll === 'mouse' && v.planes === false && v.wallMin === 1.5 && msg.includes(LINE), 'd: an imported profile cannot change the fixed ones, and says so', JSON.stringify([v.scroll, v.planes, v.wallMin, msg]));
  await page.evaluate(() => { window.__n = null; document.querySelector('[data-pc-prof-name]').value = 'Kept'; document.querySelector('[data-pc-prof-save]').click(); });
  const [dl] = await Promise.all([page.waitForEvent('download'), page.evaluate(() => [...document.querySelectorAll('[data-pc-prof-id]')].find((li) => li.textContent.includes('Kept')).querySelector('[data-pc-prof-act="export"]').click())]);
  const exp = JSON.parse(fs.readFileSync(await dl.path(), 'utf8')).profiles[0].values;
  ok(typeof exp.menuStyle === 'string', 'd: an exported profile carries the menu style', exp.menuStyle + ' ' + exp.layout);
  await closeSettings(page);
  await go(page, 'partcraft');
  v = await now();
  ok(v.corner === 'none' && v.wallMin === 1.5 && v.scroll === 'mouse', 'd: changes to options that are not fixed are kept over a reload', JSON.stringify([v.corner, v.wallMin, v.scroll]));
  // layout fixed: the ribbon choice
  files['school.partcraft-settings.json'] = JSON.stringify({ format: 'partcraft-settings', version: 1, app: 'partcraft', profiles: [{ name: 'School', values: { layout: 'docked', menuStyle: 'partcraft' } }] });
  files['host.json'] = JSON.stringify({ partcraft: { profile: 'school.partcraft-settings.json', fixed: ['layout', 'menuStyle'] } });
  await go(page, 'partcraft', '?workspace=rhino');
  await page.waitForTimeout(2000);
  let w = await page.evaluate(() => ({ ws: window.ccWorkspaceEngine?.current?.()?.key ?? window.ccWorkspaceEngine?.current?.(), get: window.ccShellWorkspace.get(), style: window.ccInput.current().id }));
  ok(w.get === 'docked' && (!w.ws || w.ws === 'docked'), 'd: a fixed layout holds against ?workspace=', JSON.stringify(w));
  await openSettings(page, 'partcraft');
  c = await control(page, 'input[name="workspace"]');
  ok(c.disabled, 'd: the layout choice is shown held', JSON.stringify(c));
  await page.screenshot({ path: OUT + '/pc-layout.png' });
  await closeSettings(page);
  delete files['host.json'];
  await go(page, 'partcraft');
  const after = await record(page);
  ok(sameRecord(before, after), 'f: without the host file the person’s stored settings are back, every value', JSON.stringify({ before, after }));
  ok(errors.length === 0, 'no console errors', errors.join(' | '));
  await ctx.close();
}

// ---- MW.1813: hidden tools and named setups ----
const IDS = { modelcraft: ['draw.circle', 'modify.push', 'modify.tape'], partcraft: ['view.measure', 'view.section', 'feature.extrude'] };
const KEY = { modelcraft: { id: 'draw.circle', key: 'c', on: () => window.modelcraft.tools.name === 'circle' }, partcraft: { id: 'view.measure', key: 'm', on: () => window.partcraft.tool === 'measure' } };
/** Per id: the buttons of it in the page (outside dialogs): all, those not marked by the host, those a person sees. */
const buttons = (page, ids) => page.evaluate((list) => Object.fromEntries(list.map((id) => {
  const own = window.ccInput.commands.find((c) => c.id === id)?.sel;
  const sel = ['data-cmd', 'data-ws-command', 'data-tbx-tool'].map((a) => `[${a}="${id}"]`).concat(own ? [own] : []).join(',');
  const els = [...document.querySelectorAll(sel)].filter((e) => !e.closest('dialog, table, [data-host-list]'));
  return [id, { all: els.length, open: els.filter((e) => !e.closest('[data-host-hidden]')).length, seen: els.filter((e) => e.checkVisibility() && e.getClientRects().length).length }];
})), ids);
/** The ids of every command with a button a person sees (the app's own, a menu style's or a layout's). */
const shownIds = (page) => page.evaluate(() => {
  const see = (e) => !e.closest('dialog, table') && e.checkVisibility() && e.getClientRects().length > 0;
  const ids = new Set([...document.querySelectorAll('[data-cmd], [data-ws-command], [data-tbx-tool]')].filter(see).map((e) => e.dataset.wsCommand || e.dataset.tbxTool || e.dataset.cmd));
  for (const c of window.ccInput.commands) { if (!c.sel) continue; try { if ([...document.querySelectorAll(c.sel)].some(see)) ids.add(c.id); } catch (e) { /* a selector of another page */ } }
  return [...ids].filter((x) => x.includes('.') && !x.includes(':')).sort();
});
const problems = (page) => page.evaluate(() => (window.ccProblems?.store?.list?.({}) || []).filter((p) => p.id.startsWith('host.file')).map((p) => p.text));
const host = (page) => page.evaluate(() => ({ setup: window.ccHost.setup(), hidden: [...window.ccHost.hidden()], apart: window.ccHost.apart, url: location.search }));

async function hiding(app) {
  const { ctx, page, files, errors } = await session();
  const ids = IDS[app], section = (o) => JSON.stringify({ [app]: o });
  const views = app === 'modelcraft'
    ? [['standard', '', null], ['Beginner', '', 'beginner'], ['docked layout', '?workspace=docked', null], ['toolbox', '?workspace=toolbox', null]]
    : [['standard', '', null], ['docked layout', '?workspace=docked', null], ['toolbox', '?workspace=toolbox', null]];
  const see = async (query, style) => {
    await go(page, app, query);
    if (app === 'modelcraft') await page.evaluate((s) => window.ccInput.setStyle(s || 'modelcraft'), style);
    await page.waitForTimeout(2000);
  };
  const base = {};
  await go(page, app);
  const before = await record(page);
  for (const [name, q, st] of views) {
    await see(q, st);
    base[name] = { at: await buttons(page, ids), shown: await shownIds(page) };
    ok(ids.every((i) => base[name].at[i].open > 0), app + ' ' + name + ': without a host file the three tools are there', JSON.stringify(base[name].at));
  }
  // 1
  files['host.json'] = section({ hide: ids });
  for (const [name, q, st] of views) {
    await see(q, st);
    const at = await buttons(page, ids), shown = await shownIds(page);
    ok(ids.every((i) => at[i].open === 0 && at[i].seen === 0), app + ' 1 ' + name + ': the three buttons are gone', JSON.stringify(at));
    const lost = base[name].shown.filter((i) => !shown.includes(i) && !ids.includes(i));
    ok(lost.length === 0 && shown.length > 10, app + ' 1 ' + name + ': every other tool is there (' + shown.length + ' seen)', lost.join(' '));
    await page.screenshot({ path: OUT + '/' + app + '-hide-' + name.replace(/\W+/g, '-') + '.png' });
  }
  ok((await host(page)).apart === false, app + ': only hidden tools: nothing is held apart, account sync stays on');
  await openSettings(page, app);
  const line = await page.evaluate(() => { const d = document.querySelector('dialog[data-app-settings] [data-host-list]'); if (!d) return null; d.querySelector('summary').click(); return { head: d.querySelector('summary').textContent, items: [...d.querySelectorAll('li')].map((l) => l.textContent), open: d.open }; });
  ok(line && line.head === 'The host of this copy has hidden 3 tools' && line.items.length === 3 && line.open && line.items.every((t) => t && !t.includes('input.cmd')), app + ' 1: Settings names the three', JSON.stringify(line));
  await page.screenshot({ path: OUT + '/' + app + '-hide-settings.png' });
  await closeSettings(page);
  // 5: the key still runs it
  await see('', null);
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press(KEY[app].key);
  await page.waitForTimeout(600);
  ok(await page.evaluate(KEY[app].on), app + ' 5: the key of a hidden tool still runs it');
  files['host.json'] = section({ hide: ids, fixed: ['hide:' + KEY[app].id] });
  await see('', null);
  await page.evaluate(() => { document.activeElement?.blur(); const m = document.querySelector('[data-msg], [data-status]'); if (m) m.textContent = ''; });
  await page.keyboard.press(KEY[app].key);
  await page.waitForTimeout(600);
  ok(!(await page.evaluate(KEY[app].on)) && (await said(page)) === LINE, app + ' 5: with hide:<id> fixed the key is refused with the host line', JSON.stringify([await page.evaluate(KEY[app].on), await said(page), await page.evaluate(() => [...document.querySelectorAll('[data-msg], [data-status], [data-input-msg], .cc-in-cmdmsg')].map((e) => e.textContent))]));
  ok(await page.evaluate((id) => window.ccInput.run(id), KEY[app].id) === false, app + ' 5: and the command is refused');
  ok((await problems(page)).length === 0, app + ' 5: nothing reported', (await problems(page)).join(' | '));
  // 6
  files['host.json'] = section({ hide: [...ids, 'no.such'] });
  await see('', null);
  let p = await problems(page), at = await buttons(page, ids);
  ok(p.length === 1 && p[0].includes('no.such') && ids.every((i) => at[i].open === 0), app + ' 6: one problem line for an unknown id, the rest applied', p.join(' | '));
  // 3, 4
  const prof = app === 'modelcraft' ? { format: 'modelcraft-settings', version: 1, app, values: { cursor: 'large' } } : { format: 'partcraft-settings', version: 1, app, profiles: [{ name: 'S', values: { scroll: 'mouse' } }] };
  files['school-short.json'] = JSON.stringify(prof);
  files['host.json'] = section({ hide: [ids[0]], setups: { short: { hide: ids, profile: 'school-short.json' }, full: { hide: [] } } });
  const value = () => page.evaluate((a) => (a === 'modelcraft' ? window.modelcraft.settings.cursor : JSON.parse(localStorage.getItem('partcraft.settings') || '{}').scroll), app);
  const want = app === 'modelcraft' ? 'large' : 'mouse';
  await see('?host=short', null);
  let h = await host(page); at = await buttons(page, ids);
  ok(h.setup === 'short' && ids.every((i) => at[i].open === 0) && (await value()) === want, app + ' 3: ?host=short: the short tool set and its profile value', JSON.stringify([h, await value()]));
  await page.evaluate(() => window.ccInput.run('file.new'));
  await page.waitForTimeout(1500);
  h = await host(page); at = await buttons(page, ids);
  ok(h.setup === 'short' && h.url.includes('host=short') && ids.every((i) => at[i].open === 0), app + ' 3: a second file opened from the short page is still short', JSON.stringify(h));
  await see('?host=full', null);
  h = await host(page); at = await buttons(page, ids);
  ok(h.setup === 'full' && h.hidden.length === 0 && ids.every((i) => at[i].open > 0), app + ' 3: ?host=full: all tools', JSON.stringify([h, at]));
  await see('', null);
  h = await host(page); at = await buttons(page, ids);
  ok(h.setup === null && h.hidden.join() === ids[0] && at[ids[0]].open === 0 && at[ids[1]].open > 0 && (await value()) !== want, app + ' 3: no name: the section’s own setup', JSON.stringify([h, await value()]));
  await see('?host=nosuch', null);
  h = await host(page); p = await problems(page);
  ok(h.setup === null && h.hidden.join() === ids[0] && p.length === 1 && p[0].includes('nosuch'), app + ' 4: an unknown setup: the copy’s own, and the line names it', JSON.stringify([h, p]));
  // 2
  delete files['host.json'];
  for (const [name, q, st] of views) {
    await see(q, st);
    const now = await buttons(page, ids);
    ok(ids.every((i) => now[i].open === base[name].at[i].open), app + ' 2 ' + name + ': without the host file the tools are back', JSON.stringify(now));
  }
  if (app === 'modelcraft') await page.evaluate(() => window.ccInput.setStyle('modelcraft'));
  await page.evaluate(() => window.ccShellWorkspace?.set?.('standard'));
  await go(page, app);
  const after = await record(page);
  const keys = [app + '.settings', 'cc-mc-my-shapes', 'cc-mc-hidden-tabs'].filter((k) => before[k]);
  ok(keys.every((k) => JSON.stringify(canon(before[k])) === JSON.stringify(canon(after[k]))), app + ' 2: the person’s own settings are as before', JSON.stringify({ before, after }));
  ok(errors.length === 0, app + ': no console errors', errors.join(' | '));
  await ctx.close();
}

try {
  if (part !== 'hide') {
  if (!only || only === 'modelcraft') { console.log('ModelCraft'); await modelcraft(); }
  if (!only || only === 'partcraft') { console.log('PartCraft'); await partcraft(); }
  }
  if (part !== 'held') for (const app of ['modelcraft', 'partcraft']) if (!only || only === app) { console.log(app + ': hidden tools'); await hiding(app); }
} catch (e) {
  fail++;
  console.log('  FAIL the run stopped: ' + e.message.split('\n').slice(0, 4).join(' / '));
} finally {
  await browser.close();
}
console.log(`browser-host-file: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
