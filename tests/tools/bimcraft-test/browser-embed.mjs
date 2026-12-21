#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * MW.1214: BimCraft in a frame, by real clicks on /lab/embed-model (the lab's stand-in for another site): the one-tag frame and the script-line frame,
 * ready / opened, a clicked wall, the page's buttons (Fit, Select, Hide, Isolate, Show all, Views, Get / Set camera, Open my file), the frame's own bar,
 * refusals (keys, drop, edits, assistant tools), a sandboxed frame that must be ignored, errors, and the full app and Studio's ?embed=1 as before.
 * Run: flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw1214 --lab --timeout 280 -- tools/bimcraft-test/browser-embed.mjs
 */
import path from 'node:path';
import { start, ok, finish, REPO } from '../cadcraft-test/msg1206-harness.mjs';
// gpu-with: fixtures/bimcraft fixtures/cad tools/cadcraft-test
const H = await start('mw1214', 'embed-model');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = 'https://getcadcraft.com';
let browserCtx;
try {
  const admin = await H.browser.newContext({ viewport: { width: 1440, height: 1100 }, serviceWorkers: 'block' });
  browserCtx = admin;
  const { remote, labCookie } = await import('../gpu-remote/browser.mjs');
  const c = remote ? labCookie()[0] : null;
  if (c) await admin.addCookies([{ name: c.name, value: c.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  await admin.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-tours', 'off'); } catch {} });
  const page = await admin.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (/embed (open|post)/.test(m.text())) console.log('   console: ' + m.text().slice(0, 200)); });
  const posts = []; page.on('request', (r) => { if (r.method() !== 'GET') posts.push(r.method() + ' ' + r.url()); });
  await page.goto(BASE + '/lab/embed-model', { waitUntil: 'load' });
  const log = () => page.evaluate(() => window.embedLab.log.slice());
  const last = (frame, type) => page.evaluate(([f, t]) => window.embedLab.log.filter((l) => l.frame === f && l.type === t).pop()?.m || null, [frame, type]);
  const count = (frame, type) => page.evaluate(([f, t]) => window.embedLab.log.filter((l) => l.frame === f && l.type === t).length, [frame, type]);
  const next = async (frame, type, fn, ms = 40000) => { const n = await count(frame, type); if (fn) await fn(); await page.waitForFunction(([f, t, k]) => window.embedLab.log.filter((l) => l.frame === f && l.type === t).length > k, [frame, type, n], { timeout: ms }); return last(frame, type); };
  const logText = () => page.locator('#em-log').textContent();

  console.log('== 1-3: both frames say ready and opened');
  await page.waitForFunction(() => [1, 2].every((f) => ['ready', 'opened'].every((t) => window.embedLab.log.some((l) => l.frame === f && l.type === t))), null, { timeout: 90000 }).catch(async (e) => { console.log(await logText()); await page.screenshot({ path: path.join(H.SHOTS, '0-fail.png') }); throw e; });
  const r1 = await last(1, 'ready'), o1 = await last(1, 'opened'), o2 = await last(2, 'opened');
  ok(r1.v === 1 && r1.mode === 'view', 'ready: protocol number and mode', JSON.stringify(r1));
  ok(o1.name === 'sample-house.ifc' && o1.elements > 10 && o1.levels.length >= 1 && o1.views.length === 2, 'opened: name, element count, levels, saved views', JSON.stringify(o1));
  ok(o2.name === 'small-house.ifc' && o2.views.length === 0, 'frame 2 (script line) opened', JSON.stringify(o2));
  const a = page.frames().find((f) => f.url().includes('embed=view') && f.url().includes('sample-house'));
  const b = page.frames().find((f) => f.url().includes('embed=view') && f !== a);
  await wait(1500);
  const info = await a.evaluate(() => {
    const vis = (s) => { const e = document.querySelector(s); return !!e && e.getBoundingClientRect().width > 0 && getComputedStyle(e).display !== 'none' && getComputedStyle(e).visibility !== 'hidden'; };
    return { look: document.body.classList.contains('embed-look'), appbar: vis('body > .app-bar'), left: vis('.bc-left'), right: vis('.bc-right'), toolbar: vis('.bc-stage > .bc-toolbar'), empty: vis('.bc-empty'), plan: vis('.bc-plan'),
      ribbon: vis('[class*=ribbon]'), canvas: (() => { const r = document.querySelector('[data-canvas]').getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; })(), bar: vis('.bc-embed-bar'), dialogs: document.querySelectorAll('dialog[open]').length,
      active: document.activeElement?.tagName, name: document.querySelector('[data-embed-name]')?.textContent,
      fixed: [...document.querySelectorAll('body *')].filter((e) => getComputedStyle(e).display !== 'none' && getComputedStyle(e).position === 'fixed' && e.getBoundingClientRect().width > 0 && e.getBoundingClientRect().height > 0 && getComputedStyle(e).visibility !== 'hidden').map((e) => e.tagName + '.' + String(e.className).slice(0, 50)) };
  });
  console.log('   ' + JSON.stringify(info));
  ok(info.look && !info.appbar && !info.left && !info.right && !info.toolbar && !info.empty && !info.plan && !info.ribbon, 'no app bar, ribbon, toolbar or panels; no start page', JSON.stringify(info));
  ok(info.bar && info.canvas[0] > 300 && info.canvas[1] > 250 && info.dialogs === 0, 'its own bar and the 3D view; no dialog', JSON.stringify(info));
  ok(info.active !== 'INPUT' && info.active !== 'TEXTAREA' && await page.evaluate(() => document.activeElement?.tagName !== 'IFRAME'), 'takes no focus on load', info.active);
  const fits = await a.evaluate(() => ({ dbg: ((b) => [b.getBoundingClientRect().width, b.getBoundingClientRect().height, getComputedStyle(b).flexWrap, getComputedStyle(b).display, getComputedStyle(b).overflow, b.scrollWidth, document.querySelector('.bc').getBoundingClientRect().width, [...b.children].map((c) => Math.round(c.getBoundingClientRect().left) + ':' + Math.round(c.getBoundingClientRect().width) + ':' + Math.round(c.getBoundingClientRect().top))])(document.querySelector('.bc-embed-bar')), w: innerWidth, out: [...document.querySelectorAll('.bc-embed-bar button')].filter((x) => x.getBoundingClientRect().right > innerWidth + 1).map((x) => x.textContent) }));
  ok(fits.out.length === 0, 'every button of the bar is inside the frame', JSON.stringify(fits));
  await page.screenshot({ path: path.join(H.SHOTS, '1-page.png') });

  console.log('== 4: click a wall, click empty space');
  const canvas = a.locator('[data-canvas]');
  const box = await canvas.boundingBox();
  let wall = null;
  for (let gy = 0.3; gy <= 0.8 && !wall; gy += 0.08) for (let gx = 0.25; gx <= 0.75 && !wall; gx += 0.08) {
    await page.mouse.click(box.x + box.width * gx, box.y + box.height * gy); await wait(250);
    const s = await last(1, 'selection');
    if (s && s.class === 'IfcWall' || s && /IfcWall/.test(s.class)) wall = s;
  }
  ok(!!wall && wall.ids.length === 1 && wall.ids[0].length === 22, 'selection: GlobalId, class and name of the clicked wall', JSON.stringify(wall));
  await wait(600);
  const card = await a.evaluate(() => ({ shown: !document.querySelector('[data-embed-card]').hidden, text: document.querySelector('[data-embed-card]').textContent.replace(/\s+/g, ' ').slice(0, 400), inert: !!document.querySelector('[data-embed-card] [inert]') || [...document.querySelector('[data-embed-card]').children].some((e) => e.inert) }));
  console.log('   card: ' + card.text);
  ok(card.shown && !!wall && card.text.includes(wall.ids[0]) && await a.locator('[data-embed-card] input, [data-embed-card] select, [data-embed-card] button:not([data-embed-card-close])').count() === 0, 'the properties card shows the element, to read only', card.text.slice(0, 200));
  await page.screenshot({ path: path.join(H.SHOTS, '4-wall.png') });
  const empty = await next(1, 'selection', () => page.mouse.click(box.x + 8, box.y + box.height - 8));
  ok(empty.ids.length === 0 && empty.count === 0, 'empty space: an empty selection', JSON.stringify(empty));

  console.log('== 5: the page\'s buttons');
  const state = () => a.evaluate(() => { const v = window.bimcraftLive.viewer; return { hidden: v.vis.hidden.size, iso: v.vis.isolated ? v.vis.isolated.size : 0, sel: v.selection.size, pos: v.camera.position.toArray().map((n) => Math.round(n * 1000) / 1000) }; });
  await page.locator('#em-ids').fill(wall.ids[0]);
  const s1 = await next(1, 'selection', () => page.locator('#em-select').click());
  await wait(600);
  const sc = await a.evaluate(() => ({ sel: window.bimcraftLive.viewer.selection.size, msg: document.querySelector('[data-embed-msg]').textContent }));
  ok(s1.ids[0] === wall.ids[0] && sc.sel >= 1 && await a.locator('[data-embed-card]').isVisible(), 'Select by id: highlighted, card shown', JSON.stringify([s1.ids, sc]));
  await page.screenshot({ path: path.join(H.SHOTS, '5-select.png') });
  await next(1, 'ack', () => page.locator('#em-hide').click());
  ok((await state()).hidden === 1, 'Hide by id', JSON.stringify(await state()));
  await next(1, 'ack', () => page.locator('#em-showall').click());
  ok((await state()).hidden === 0, 'Show all from the page');
  await next(1, 'ack', () => page.locator('#em-isolate').click());
  ok((await state()).iso === 1, 'Isolate by id', JSON.stringify(await state()));
  await a.locator('[data-embed-showall]').click(); await wait(300);
  ok((await state()).iso === 0, 'the frame\'s own Show all brings everything back');
  await next(1, 'ack', () => page.locator('#em-fit').click());
  await wait(500);
  const fitted = await state();
  await next(1, 'camera', () => page.locator('#em-getcam').click());
  const got = await last(1, 'camera');
  ok(got.eye.length === 3 && got.target.length === 3 && got.upAxis === 'z' && Math.abs(got.up[2]) > 0.3, 'Get camera: eye, target, up in the model\'s coordinates', JSON.stringify(got));
  await canvas.scrollIntoViewIfNeeded(); await wait(300);
  const shot0 = await canvas.screenshot();
  const box2 = await canvas.boundingBox();   // the page scrolled when its buttons were clicked
  Object.assign(box, box2);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.down(); await page.mouse.move(box.x + box.width / 2 + 180, box.y + box.height / 2 + 60, { steps: 8 }); await page.mouse.up(); await wait(600);
  ok(JSON.stringify((await state()).pos) !== JSON.stringify(fitted.pos), 'orbit moves the camera');
  await next(1, 'ack', () => page.locator('#em-setcam').click());
  await wait(700);
  const back = await state();
  ok(await a.locator('[data-embed-msg]').textContent().then((m) => !/open to look at/.test(m)), 'looking about says nothing is refused', await a.locator('[data-embed-msg]').textContent());
  ok(back.pos.every((n, i) => Math.abs(n - fitted.pos[i]) < 0.02), 'Set camera: the same place again', JSON.stringify([fitted.pos, back.pos]));
  const shot1 = await canvas.screenshot();
  console.log('   canvas picture bytes before / after set camera: ' + shot0.length + ' / ' + shot1.length + (shot0.equals(shot1) ? ' (identical)' : ''));
  await next(1, 'views', () => page.locator('#em-views-btn').click());
  ok(await page.locator('#em-views button').count() === 2, 'Views: the list comes back');
  const ev = await next(1, 'view', () => page.locator('#em-views button', { hasText: 'Ground floor cut' }).click());
  await wait(1800);
  const cut = await a.evaluate(() => window.bimcraftSection?.get() || null);
  ok(ev.view === 'Ground floor cut' && !!cut && cut.axis === 'top', 'a click goes to the view, section cut and all; the log shows view', JSON.stringify([ev, cut]));
  await page.screenshot({ path: path.join(H.SHOTS, '5-view-cut.png') });
  const n0 = posts.length;
  const opened = await next(1, 'opened', () => page.locator('#em-file').setInputFiles(path.join(REPO, 'fixtures/bimcraft/small-house.ifc')));
  ok(opened.name === 'small-house.ifc' && posts.length === n0, 'Open my file: bytes handed to the frame, nothing uploaded', JSON.stringify([opened.name, posts.slice(n0)]));

  console.log('== the frame\'s own bar');
  await a.locator('[data-embed-levels]').click();
  const lv = a.locator('[data-embed-levels-list] input');
  ok(await lv.count() >= 1, 'Levels list');
  await lv.first().uncheck(); await wait(300);
  const off = await a.evaluate(() => ({ real: document.querySelector('[data-storey-list] input').checked }));
  ok(off.real === false, 'a level off switches the app\'s own level box');
  await lv.first().check(); await a.locator('[data-embed-levels]').click();
  await a.locator('[data-embed-views]').click(); ok(/no saved views/.test(await a.locator('[data-embed-views-list]').textContent()), 'Views list of a model without views says so'); await a.locator('[data-embed-views]').click();
  await a.locator('[data-embed-section]').click(); await wait(500);
  ok(await a.evaluate(() => !!window.bimcraftSection?.get() && document.querySelector('[data-sectionbar]').getBoundingClientRect().height > 0), 'Section: the app\'s section bar shows');
  await a.locator('[data-embed-section]').click();
  await a.locator('[data-embed-measure]').click(); await wait(400);
  ok(await a.evaluate(() => !!window.bimcraftLive.viewer.measuring && document.querySelector('[data-measurebar]').getBoundingClientRect().height > 0), 'Measure starts');
  await canvas.scrollIntoViewIfNeeded(); await wait(300);
  const mb = await canvas.boundingBox();
  await page.mouse.click(mb.x + mb.width * 0.45, mb.y + mb.height * 0.42); await wait(300);
  await page.mouse.click(mb.x + mb.width * 0.62, mb.y + mb.height * 0.5); await wait(500);
  const measured = await a.evaluate(() => document.querySelector('[data-measure-out]').textContent.trim());
  ok(/\d/.test(measured), 'Measure: two clicks on the model give a distance', measured);
  console.log('   measured: ' + measured.replace(/\s+/g, ' '));
  await page.screenshot({ path: path.join(H.SHOTS, '6-measure.png') });
  await a.locator('[data-embed-measure]').click(); await wait(200);
  await a.locator('[data-embed-hide]').click(); await wait(300);
  ok((await a.locator('[data-embed-msg]').textContent()).length > 0, 'Hide with nothing picked says why', await a.locator('[data-embed-msg]').textContent());

  console.log('== refusals');
  await next(1, 'selection', () => page.locator('#em-ids').fill(wall.ids[0]).then(() => page.locator('#em-select').click()));
  const before = await a.evaluate(() => ({ n: window.bimcraftLive.editor.changes.length, dirty: window.bimcraftLive.editor.dirty }));
  await a.locator('[data-embed-fit]').focus();
  for (const k of ['Delete', 'Control+z', 'Control+x', 'w', 'Control+v']) { await a.evaluate(() => { document.querySelector('[data-embed-msg]').textContent = ''; }); await page.keyboard.press(k); await wait(200); ok(/open to look at/.test(await a.locator('[data-embed-msg]').textContent()), k + ': "This model is open to look at"'); }
  const tried = await a.evaluate(() => {
    const ed = window.bimcraftLive.editor, out = {};
    for (const m of ['modelChange', 'setAttribute', 'setProperty', 'removeElements', 'placeItem', 'undo']) { try { ed[m](); out[m] = 'ran'; } catch (e) { out[m] = e.code || e.message; } }
    return out;
  });
  ok(Object.values(tried).every((v) => v === 'refused'), 'the model editor refuses every change', JSON.stringify(tried));
  ok(JSON.stringify(before) === JSON.stringify(await a.evaluate(() => ({ n: window.bimcraftLive.editor.changes.length, dirty: window.bimcraftLive.editor.dirty }))) && !before.dirty, 'model unchanged', JSON.stringify(before));
  await a.evaluate(() => { document.querySelector('[data-embed-msg]').textContent = ''; const dt = new DataTransfer(); dt.items.add(new File(['x'], 'a.ifc')); window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, cancelable: true, bubbles: true })); });
  ok(/open to look at/.test(await a.locator('[data-embed-msg]').textContent()), 'a dropped file is refused');
  const tools = await a.evaluate(async () => {
    let map = {}; try { map = JSON.parse(document.querySelector('script[type=importmap]').textContent).imports || {}; } catch { /* none */ }
    const url = map['/assets/apps/bimcraft/dev/host.js'] || Object.entries(map).find(([k]) => /bimcraft\/dev\/host\.js$/.test(k))?.[1] || '/assets/apps/bimcraft/dev/host.js';
    const { getHost } = await import(url);
    const control = getHost({ app: 'bimcraft' }).control;
    const fresh = typeof control.configure !== 'function';
    control.configure({ enabled: true, groups: ['read', 'suggest', 'edit', 'save', 'export', 'interface'] });   // as if the person had switched everything on
    const list = control.list ? control.list() : [];
    return { url, fresh, groups: control.groups, n: list.length, writing: list.filter((t) => t.annotations && t.annotations.readOnlyHint === false).map((t) => t.name).slice(0, 5) };
  });
  ok(Array.isArray(tools.groups) && tools.groups.every((g) => g === 'read') && tools.writing.length === 0, 'assistant tools: only the reading group, even when all are switched on', JSON.stringify(tools));
  const db = await a.evaluate(async () => (indexedDB.databases ? (await indexedDB.databases()).map((d) => d.name) : []));
  console.log('   IndexedDB databases on this origin: ' + db.join(', '));

  console.log('== 6-7: strangers and errors');
  const nBefore = (await log()).length;
  await page.locator('#em-intruder').click();
  await page.waitForFunction(() => /sandboxed frame: (sent|failed)/.test(document.querySelector('#em-log').textContent), null, { timeout: 10000 });
  await wait(1500);
  ok(/sandboxed frame: sent/.test(await logText()) && (await log()).length === nBefore && (await a.locator('[data-embed-name]').textContent()) === 'small-house.ifc', 'a page that is not allowed is ignored without an answer');
  ok((await next(1, 'error', () => page.locator('#em-unknown').click())).code === 'unknown', 'unknown type → error unknown');
  ok((await next(1, 'error', () => page.locator('#em-version').click())).code === 'version', 'wrong version → error version');
  await page.locator('#em-ids').fill('0000000000000000000000');
  const hid = (await state()).hidden;
  ok((await next(1, 'error', () => page.locator('#em-hide').click())).code === 'bad' && (await state()).hidden === hid, 'an id not in the model → error bad, nothing changes');
  const e1 = await next(1, 'error', () => page.locator('#em-badurl').click());
  ok(e1.code === 'fetch', 'a missing address → error fetch', JSON.stringify(e1));
  await wait(200); ok(/could not be fetched/.test(await a.locator('[data-embed-msg]').textContent()), 'and the frame says so');
  const e2 = await next(1, 'error', () => page.locator('#em-badfile').click());
  ok(e2.code === 'format', 'not a model → error format', JSON.stringify(e2));
  await wait(400);
  const after = await a.evaluate(() => ({ msg: document.querySelector('[data-embed-msg]').textContent, keys: window.bimcraftLive.viewer.meshes.length, name: document.querySelector('[data-embed-name]').textContent, canvas: document.querySelector('[data-canvas]').getBoundingClientRect().height }));
  ok(/not a model/.test(after.msg) && after.keys > 0 && after.canvas > 200, 'the frame says so in words and the model stays', JSON.stringify(after));
  const still = await next(1, 'levels', () => page.locator('#em-levels').click());
  ok(still.levels.length >= 1, 'the frame still answers');
  await page.screenshot({ path: path.join(H.SHOTS, '7-errors.png') });

  console.log('== 8: the app as before');
  const probe = () => ({ bar: !!document.querySelector('.bc-embed-bar'), look: document.body.classList.contains('embed-look'), cfg: !!document.getElementById('cc-embed'), emb: document.body.classList.contains('app-embedded'), frameCls: document.body.classList.contains('app-embed-frame'), left: !!document.querySelector('.bc-left') && getComputedStyle(document.querySelector('.bc-left')).display !== 'none' });
  for (const [url, label] of [['/lab/bimcraft', 'no embed'], ['/lab/bimcraft?embed=1', 'embed=1'], ['/lab/bimcraft?embed=view', 'embed=view in a top window'], ['/lab/bimcraft?embed=edit', 'embed=edit']]) {
    const p = await admin.newPage();
    const errs = []; p.on('pageerror', (e) => errs.push(e.message));
    await p.goto(BASE + url, { waitUntil: 'load' }); await wait(2500);
    const s = await p.evaluate(probe);
    ok(!s.bar && !s.look && s.left && errs.length === 0 && (url.endsWith('embed=1') ? s.emb && !s.cfg && !s.frameCls : true), label + ': the app as before', JSON.stringify([s, errs]));
    if (url === '/lab/bimcraft') { await p.locator('[data-sample-open]').first().click().catch(() => {}); await wait(5000); await p.screenshot({ path: path.join(H.SHOTS, '8-full-app.png') });
      ok(await p.evaluate(() => !document.querySelector('.bc-embed-bar, .bc-embed-card') && !!window.bimcraftLive?.editor), 'full app opens a model; no frame bar or card'); }
    await p.close();
  }
  ok(errors.length === 0, 'no page errors on the lab page', errors.join(' | '));
} catch (e) { ok(false, 'run stopped: ' + e.message.split('\n')[0]); } finally { await H.done(); }
finish();
