#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-recent-opening.mjs — FX.646 (owner 2026-11-28): a recent file being opened says "Opening…" until the app has opened it.
 * In the real /lab/modelcraft page, the shell's own mountRecent (the page's host.js) is mounted with a stand-in host whose app
 * takes 2 s to open a file and records it as opened at once (as Host.deliver does). The row must say "Opening…" with a turning
 * icon and three dots that light up in turn the whole time, never "Opened now", then "Opened now" once the open has finished. Also a refused file: the row comes back
 * with the shell's "did not allow it" line. And Host.deliver itself returns a promise that waits for an app's async handler.
 * MW.670: then the tiles with pictures, in /lab/partcraft and /lab/bimcraft: two files opened through the browser's picker (stubbed
 * with real private-storage file handles), saved at different views, reload, two tiles with pictures; the list switch is kept;
 * Forget removes the picture; no request carries a picture. Screenshots in tmp/mw670/.
 * Then the one-line description on a tile (add, reload, list view, open and save again, remove) in PartCraft and in CadCraft,
 * CivilCraft, DetailCraft, MarkupCraft, ModelCraft and TakeoffCraft, with their pictures. Arguments name the apps to run
 * (none = the FX.646 checks and all of them).
 *   flock /var/lock/cadcraft-browser.lock nice -n 10 node tools/shell-test/browser-recent-opening.mjs
 */
import fs from 'node:fs';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const browser = await launch({ webgl: true });

// ------------------------------------------------------------------ MW.670: the person's description of a recent file
const WORDS = 'Rev 2 <b>brace</b> & cover';
const entries = (page, app) => page.evaluate((app) => new Promise((res) => {
  const q = indexedDB.open('cadcraft-host', 1);
  q.onsuccess = () => { const all = q.result.transaction('recent').objectStore('recent').getAll(); all.onsuccess = () => { q.result.close(); res(all.result.filter((e) => e.app === app).map((e) => ({ name: e.name, handle: !!e.handle, note: e.note || '', picture: e.picture ? e.picture.size : 0 }))); }; };
}), app);
const card = (page, name) => page.locator('[data-recent-files] .shell-recent-row', { has: page.locator('.shell-recent-name', { hasText: name }) });
const noteOn = (page, name) => card(page, name).evaluate((li) => { const b = li.querySelector('[data-recent-note]'), r = b.getBoundingClientRect(); return { text: b.textContent, markup: b.children.length, shown: r.width > 0 && r.height > 0, tiles: !!li.closest('.shell-recent-tiles') }; }, null, { timeout: 30000 });

/** Add a description to `name`'s tile, reload, list view, open and save again, remove the entry. */
async function describe(page, app, name, ready, reopen) {
  await card(page, name).locator('[data-recent-note]').click();
  await page.fill('[data-recent-files] [data-recent-note-input]', WORDS);
  await page.press('[data-recent-files] [data-recent-note-input]', 'Enter');
  await page.waitForTimeout(600);
  await ready();
  let n = await noteOn(page, name);
  ok(n.tiles && n.shown && n.text === WORDS && n.markup === 0, `${app}: the description is on the tile after a reload, as text (${JSON.stringify(n)})`);
  fs.mkdirSync('tmp/mw670', { recursive: true });
  await page.locator('[data-recent-files]').screenshot({ path: `tmp/mw670/${app}-note-tiles.png` }).catch(() => {});
  await page.click('[data-recent-files] [data-recent-view="list"]');
  await page.waitForTimeout(400);
  n = await noteOn(page, name);
  ok(!n.tiles && n.shown && n.text === WORDS && n.markup === 0, `${app}: and in the list (${JSON.stringify(n)})`);
  await page.locator('[data-recent-files]').screenshot({ path: `tmp/mw670/${app}-note-list.png` }).catch(() => {});
  await page.click('[data-recent-files] [data-recent-view="tiles"]');
  await page.waitForTimeout(400);
  await reopen();
  let e = (await entries(page, app)).find((x) => x.handle && x.name === name);
  ok(e && e.note === WORDS && e.picture > 0, `${app}: after opening and saving again it stays, with the picture (${JSON.stringify(e)})`);
  await ready();
  n = await noteOn(page, name);
  ok(n.text === WORDS, `${app}: and is shown after a reload`);
  await card(page, name).locator('[data-recent-remove]').click();
  await page.waitForTimeout(800);
  const left = await entries(page, app);
  ok(await card(page, name).count() === 0 && !left.some((x) => (x.handle && x.name === name) || x.note), `${app}: removing the entry takes the description with it`);
}

// ------------------------------------------------------------------ MW.670: the other apps, one file each
const OTHERS = { cadcraft: ['sample-house.dxf', 'one.dxf'], civilcraft: [null, 'one.civilcraft'], detailcraft: [null, 'one.detailcraft'], markupcraft: ['markupcraft-sample.pdf', 'one.pdf'], modelcraft: ['modelcraft-house.modelcraft', 'one.modelcraft'], takeoffcraft: ['kitchen-bid.takeoff.json', 'one.takeoff.json'] };
async function other(app) {
  console.log(`== /lab/${app}`);
  const [sample, name] = OTHERS[app];
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, acceptDownloads: true });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => { window.showOpenFilePicker = async (o) => { window.__types = Object.values(o?.types?.[0]?.accept || {}).flat(); return [await (await navigator.storage.getDirectory()).getFileHandle(window.__pick)]; }; });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 200)));
  const ready = async () => { await page.goto(`${BASE}/lab/${app}`, { waitUntil: 'load', timeout: 120000 }); await page.waitForFunction((a) => !!window[a] && !!document.querySelector('[data-recent-files]'), app, { timeout: 90000 }); await page.waitForTimeout(5000); };
  const save = async () => { const dl = page.waitForEvent('download', { timeout: 60000 }); await page.keyboard.press('Control+s'); const d = await dl; await page.waitForTimeout(2500); return d; };
  const put = (file, bytes) => page.evaluate(async ({ file, bytes }) => { const w = await (await (await navigator.storage.getDirectory()).getFileHandle(file, { create: true })).createWritable(); await w.write(new Uint8Array(bytes)); await w.close(); }, { file, bytes });
  const get = (file) => page.evaluate(async (u) => [...new Uint8Array(await (await fetch(u)).arrayBuffer())], `/assets/apps/${app}/dev/samples/${file}`);
  const pick = (file) => page.evaluate((n) => { window.__pick = n; }, file);
  // TakeoffCraft's picture is its sheet: the takeoff's PDF is opened beside it
  const openPdf = async () => { if (app !== 'takeoffcraft') return; await pick('plan.pdf'); await page.keyboard.press('Control+o'); await page.waitForTimeout(8000); };
  try {
    await ready();
    if (sample) await put(name, await get(sample));
    else {
      await page.click(app === 'civilcraft' ? '[data-sample]' : '[data-sample-open]');
      await page.waitForTimeout(8000);
      if (app === 'civilcraft') { await page.keyboard.press('Enter'); await page.waitForTimeout(8000); }
      const d = await save();
      await put(name, [...fs.readFileSync(await d.path())]);
      await ready();
    }
    if (app === 'takeoffcraft') await put('plan.pdf', await get('kitchen-plan-sheet.pdf'));
    await pick(name);
    if (app === 'takeoffcraft') await page.evaluate(() => document.querySelector('[data-act="open-project"]').click());
    else if (app === 'markupcraft') await page.evaluate(() => document.querySelector('[data-act="open"]').click());
    else await page.keyboard.press('Control+o');
    await page.waitForTimeout(8000);
    if (app === 'civilcraft') {   // the picker offers what the plain file input takes, each in the form Chrome accepts
      const [types, input] = await page.evaluate(() => [window.__types || [], document.querySelector('[data-file]').accept.split(',')]);
      ok(input.every((x) => types.includes(x)) && types.every((x) => /^\.[A-Za-z0-9+.]{1,15}$/.test(x)), `${app}: Open offers every type the file input takes (${types.length} of ${input.length})`);
    }
    await openPdf();
    await save();
    const e = (await entries(page, app)).find((x) => x.handle && x.name === name);
    ok(e && e.picture > 300 && e.picture <= 96 * 1024, `${app}: opened in the browser and saved: a stored picture (${JSON.stringify(await entries(page, app))})`);
    await ready();
    const pics = await card(page, name).evaluate(async (li) => { const i = li.querySelector('.shell-recent-thumb img'); if (!i) return null; await i.decode(); const c = document.createElement('canvas'); c.width = i.naturalWidth; c.height = i.naturalHeight; const g = c.getContext('2d'); g.drawImage(i, 0, 0); const d = g.getImageData(0, 0, c.width, c.height).data, seen = new Set(); for (let k = 0; k < d.length; k += 16) seen.add((d[k] >> 3) + ',' + (d[k + 1] >> 3) + ',' + (d[k + 2] >> 3)); return { w: c.width, h: c.height, colors: seen.size }; }, null, { timeout: 30000 });
    ok(pics && pics.colors > 3 && pics.w <= 240 && pics.h <= 180, `${app}: after a reload the tile shows it (${JSON.stringify(pics)})`);
    await page.screenshot({ path: `tmp/mw670/${app}-tiles.png` }).catch(() => {});
    await describe(page, app, name, ready, async () => { await card(page, name).locator('[data-recent-open]').click(); await page.waitForTimeout(8000); await openPdf(); await save(); });
  } catch (e) {
    ok(false, `${app}: stopped: ${e.message.slice(0, 400)}`);
    fs.mkdirSync('tmp/mw670', { recursive: true });
    await page.screenshot({ path: `tmp/mw670/${app}-stopped.png` }).catch(() => {});
  }
  ok(errors.length === 0, `${app}: no page errors` + (errors.length ? ': ' + errors.join(' | ') : ''));
  await ctx.close();
}

// ------------------------------------------------------------------ MW.670: tiles with a small picture of each file
async function tiles(app) {
  console.log(`== tiles: /lab/${app}`);
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, acceptDownloads: true });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => {
    window.showOpenFilePicker = async () => [await (await navigator.storage.getDirectory()).getFileHandle(window.__pick)];
  });
  const page = await ctx.newPage();
  const errors = [], sent = [];
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 200)));
  page.on('request', (r) => { if (r.url().startsWith('blob:') || r.url().startsWith('data:')) return; const body = r.postDataBuffer(); if (r.method() !== 'GET' || /data%3Aimage|data:image/.test(r.url())) sent.push({ m: r.method(), url: r.url().slice(0, 160), picture: !!body && (body.includes('WEBP') || body.includes('PNG') || body.includes('data:image')) }); });
  const ready = async () => { await page.goto(`${BASE}/lab/${app}`, { waitUntil: 'load', timeout: 120000 }); await page.waitForFunction((a) => !!(a === 'bimcraft' ? window.bimcraftTree && window.bimcraftVis : window[a]) && !!document.querySelector('[data-file]'), app, { timeout: 90000 }); await page.waitForTimeout(1500); };
  await ready();
  const bim = app === 'bimcraft';
  const names = bim ? ['house-one.ifc', 'house-two.ifc'] : ['bracket-one.partcraft.json', 'bracket-two.partcraft.json'];
  await page.evaluate(async ({ app, names }) => {
    const url = `/assets/apps/${app}/dev/samples/` + (app === 'bimcraft' ? 'sample-house.ifc' : 'sample-bracket.partcraft.json');
    const bytes = await (await fetch(url)).arrayBuffer();
    const dir = await navigator.storage.getDirectory();
    for (const n of names) { const w = await (await dir.getFileHandle(n, { create: true })).createWritable(); await w.write(bytes); await w.close(); }
  }, { app, names });

  const stored = () => page.evaluate(() => new Promise((res) => {
    const q = indexedDB.open('cadcraft-host', 1);
    q.onsuccess = () => { const all = q.result.transaction('recent').objectStore('recent').getAll(); all.onsuccess = () => { q.result.close(); res(all.result.map((e) => ({ name: e.name, app: e.app, handle: !!e.handle, picture: e.picture ? { size: e.picture.size, type: e.picture.type } : null }))); }; };
  }));
  const canvas = bim ? '[data-canvas]' : '[data-gl]';
  for (const [i, name] of names.entries()) {
    await page.evaluate((n) => { window.__pick = n; }, name);
    if (bim) await page.evaluate(() => document.querySelector('[data-file]').click());
    else await page.evaluate(() => document.querySelector('[data-cmd="open"]').click());
    await page.waitForFunction((b) => /Opened /.test(document.querySelector('[data-status]')?.textContent || ''), bim, { timeout: 90000 }).catch(async () => { console.log('  status: ' + await page.evaluate(() => document.querySelector('[data-status]')?.textContent)); });
    await page.waitForTimeout(2500);
    // the two files are saved at clearly different views
    const box = await page.locator(canvas).first().boundingBox();
    if (i === 1) {
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      for (let k = 0; k < 4; k++) await page.mouse.wheel(0, -240);
      await page.waitForTimeout(800);
    }
    if (bim) {   // Save as IFC writes only a changed model: one element deleted
      const key = await page.evaluate(() => { for (const [k, n] of window.bimcraftTree().tree.byKey) if (/^IfcWall/.test(n.cls)) return k; return null; });
      await page.evaluate((k) => window.bimcraftVis.pick([k]), key);
      await page.waitForTimeout(600);
      await page.keyboard.press('Delete');
      await page.waitForFunction((k) => !window.bimcraftTree().tree.byKey.has(k), key, { timeout: 30000 });
    }
    await page.waitForTimeout(800);
    const dl = page.waitForEvent('download', { timeout: 60000 });
    await page.keyboard.press('Control+s');
    await dl;
    await page.waitForTimeout(1500);
  }
  let rows = (await stored()).filter((e) => e.app === app && e.handle);
  ok(rows.length === 2 && rows.every((e) => e.picture && e.picture.size > 300 && e.picture.size <= 96 * 1024), 'two entries with a stored picture: ' + JSON.stringify(rows.map((e) => [e.name, e.picture])));

  const look = () => page.evaluate(async () => {
    const root = document.querySelector('[data-recent-files]');
    const imgs = [...root.querySelectorAll('.shell-recent-thumb img')];
    await Promise.all(imgs.map((i) => i.decode().catch(() => {})));
    const colors = imgs.map((i) => { const c = document.createElement('canvas'); c.width = i.naturalWidth; c.height = i.naturalHeight; const g = c.getContext('2d'); g.drawImage(i, 0, 0); const d = g.getImageData(0, 0, c.width, c.height).data, seen = new Set(); let sum = 0; for (let k = 0; k < d.length; k += 16) { seen.add((d[k] >> 3) + ',' + (d[k + 1] >> 3) + ',' + (d[k + 2] >> 3)); sum += d[k] + d[k + 1] * 3 + d[k + 2] * 7; } return { w: c.width, h: c.height, colors: seen.size, sum }; });
    const r = root.getBoundingClientRect();
    return { hidden: root.hidden, shown: r.width > 0 && r.height > 0, width: Math.round(r.width), tiles: !!root.querySelector('.shell-recent-tiles'), rows: root.querySelectorAll('.shell-recent-row').length, colors, names: [...root.querySelectorAll('.shell-recent-name')].map((n) => n.textContent), pressed: [...root.querySelectorAll('[data-recent-view]')].map((b) => b.getAttribute('data-recent-view') + '=' + b.getAttribute('aria-pressed')) };
  });
  await ready();
  let v = await look();
  ok(v.shown && v.tiles && v.rows === 2 && v.colors.length === 2, 'after a reload: two tiles with pictures (' + JSON.stringify(v) + ')');
  ok(v.colors.every((c) => c.colors > 3 && c.w <= 240 && c.h <= 180), 'the pictures are small and not blank');
  ok(v.colors.length === 2 && v.colors[0].sum !== v.colors[1].sum, 'each tile shows its own view');
  fs.mkdirSync('tmp/mw670', { recursive: true });
  await page.screenshot({ path: `tmp/mw670/${app}-tiles.png` });
  await page.locator('[data-recent-files]').screenshot({ path: `tmp/mw670/${app}-tiles-card.png` }).catch(() => {});

  await page.click('[data-recent-files] [data-recent-view="list"]');
  await page.waitForTimeout(400);
  v = await look();
  ok(!v.tiles && v.rows === 2 && v.colors.length === 0 && v.pressed.join() === 'tiles=false,list=true', 'the plain list: ' + v.pressed.join());
  await ready();
  v = await look();
  ok(!v.tiles && v.rows === 2, 'the choice is kept after a reload');
  await page.locator('[data-recent-files]').screenshot({ path: `tmp/mw670/${app}-list-card.png` }).catch(() => {});
  await page.click('[data-recent-files] [data-recent-view="tiles"]');
  await page.waitForTimeout(400);
  const gone = await page.evaluate(() => document.querySelector('[data-recent-files] .shell-recent-name').textContent);
  await page.click('[data-recent-files] [data-recent-remove]');
  await page.waitForTimeout(800);
  v = await look();
  rows = await stored();
  ok(v.rows === 1 && v.colors.length === 1 && !rows.some((e) => e.name === gone && e.handle), 'Forget: the tile and its stored picture are gone (' + gone + ')');
  // a tile opens its file, and the picture stays
  await page.click('[data-recent-files] [data-recent-open]');
  await page.waitForFunction(() => /Opened /.test(document.querySelector('[data-status]')?.textContent || ''), null, { timeout: 90000 });
  ok((await stored()).some((e) => e.handle && e.picture), 'the tile opens its file; its picture is still there');
  if (!bim) {
    await ready();
    await describe(page, app, names.find((n) => n !== gone), ready, async () => {
      await card(page, names.find((n) => n !== gone)).locator('[data-recent-open]').click();
      await page.waitForFunction(() => /Opened /.test(document.querySelector('[data-status]')?.textContent || ''), null, { timeout: 90000 });
      await page.waitForTimeout(3000);
      const dl = page.waitForEvent('download', { timeout: 60000 });
      await page.keyboard.press('Control+s');
      await dl;
      await page.waitForTimeout(2000);
    });
  }
  ok(!sent.some((r) => r.picture), 'no request carried a picture (non-GET requests: ' + JSON.stringify(sent.map((r) => r.m + ' ' + r.url)) + ')');
  ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await ctx.close();
}
const only = process.argv[2] ? process.argv[2].split(',') : null;
try {
  if (!only) {
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 } });   // smaller windows get the shell's window-size notice, which blocks the click
  await ctx.addCookies(labCookie());
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 200)));
  await page.goto(`${BASE}/lab/modelcraft`, { waitUntil: 'load', timeout: 120000 });
  await page.waitForFunction(() => window.modelcraft?.model, null, { timeout: 60000 });

  const setUp = (mode) => page.evaluate(async (mode) => {
    const H = await import(new URL('/assets/apps/modelcraft/dev/host.js', location.origin).href);
    const now = Date.now();
    let entries = [{ id: 'r1', name: 'engine.sc', path: '/files/engine.sc', reopen: true, openedAt: now - 3 * 86400000, savedAt: 0 }];
    const on = {};
    const host = {
      now: () => Date.now(),
      on: (k, fn) => { (on[k] ||= []).push(fn); },
      recent: {
        list: async () => entries.map((e) => ({ ...e })),
        open: async () => (mode === 'denied' ? { error: 'denied' } : { name: 'engine.sc' }),
        remove: async () => {},
      },
      deliver(files) {   // as Host.deliver: record it as opened (re-render), then the app's own open
        entries = entries.map((e) => ({ ...e, openedAt: Date.now() }));
        (on.recent || []).forEach((fn) => fn());
        window.__opened = false;
        return new Promise((r) => setTimeout(() => { window.__opened = true; r(); }, 2000));
      },
    };
    const box = document.createElement('div'); box.id = 'zz-recent'; box.setAttribute('data-max', '8');
    document.querySelector('#zz-recent')?.remove(); document.body.append(box);
    H.mountRecent(host, box);
    await new Promise((r) => setTimeout(r, 200));
    return !!box.querySelector('[data-recent-open]');
  }, mode);
  const row = () => page.evaluate(() => { const b = document.querySelector('#zz-recent [data-recent-open]'), m = document.querySelector('#zz-recent .shell-recent-msg');
    return b ? { when: b.querySelector('.shell-recent-when').textContent, dots: b.querySelectorAll('.shell-recent-when .shell-dots > span').length, dotAnim: (() => { const d = b.querySelector('.shell-dots > span'); return d ? getComputedStyle(d).animationName : ''; })(), busy: b.getAttribute('aria-busy'), spin: b.querySelector('.bi').classList.contains('shell-recent-spin'), msg: m?.textContent || '', opened: window.__opened } : null; });

  ok(await setUp('ok'), 'the list shows the recent file');
  ok(/Opened/.test((await row()).when), 'before: ' + (await row()).when);
  await page.click('#zz-recent [data-recent-open]');
  const seen = [];
  const t = Date.now();
  while (Date.now() - t < 3500) { seen.push(await row()); await page.waitForTimeout(100); }
  const during = seen.filter((s) => s && !s.opened), after = seen.filter((s) => s && s.opened);
  ok(during.length > 5 && during.every((s) => s.when === 'Opening...' && s.dots === 3 && s.dotAnim === 'shell-dot' && s.busy === 'true' && s.spin), `while the app opens it: "Opening" + three animated dots, busy, turning icon (${during.length} looks)`);
  ok(!during.some((s) => /Opened now/.test(s.when)), 'never "Opened now" while it is still opening');
  await page.waitForTimeout(300);
  const end = await row();
  ok(end && /Opened now/.test(end.when) && !end.busy && !end.spin, 'after the open: ' + end?.when);

  ok(await setUp('denied'), 'a refused file');
  await page.click('#zz-recent [data-recent-open]');
  await page.waitForTimeout(400);
  const den = await row();
  ok(den && /Opened/.test(den.when) && !den.busy && !den.spin && /did not allow/.test(den.msg), 'refused: the row is back, with "' + den?.msg + '"');

  // the real Host.deliver waits for an app's async onOpenFiles handler
  const waited = await page.evaluate(async () => {
    const H = await import(new URL('/assets/apps/modelcraft/dev/host.js', location.origin).href);
    const fake = { openHandlers: [async () => { await new Promise((r) => setTimeout(r, 600)); }], launchQueue: [], recent: { add: () => {} } };
    const t0 = performance.now();
    await H.Host.prototype.deliver.call(fake, [{ name: 'x' }]);
    return performance.now() - t0;
  }).catch((e) => -1);
  ok(waited >= 550, `Host.deliver waits for the app's open (${Math.round(waited)} ms)`);
  ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await ctx.close();
  }
  for (const app of ['partcraft', 'bimcraft']) if (!only || only.includes(app)) await tiles(app).catch((e) => ok(false, `${app}: stopped: ${e.message.slice(0, 400)}`));
  for (const app of Object.keys(OTHERS)) if (!only || only.includes(app)) await other(app);
} finally { await browser.close(); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
