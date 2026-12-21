#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * MW.1197: CadCraft in a frame, by real clicks on /lab/embed (the lab's stand-in for another site): look frame (one tag), edit frame (one script line),
 * the messages in the log, Fit / Zoom / Layers / Open my file / Switch mode / Get the drawing / Save and Saved, a sandboxed frame that must be ignored,
 * the plain app and Studio's ?embed=1 window as before, a 390 px frame.
 * Run: flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw1197 --lab --timeout 600 -- tools/cadcraft-test/browser-embed.mjs
 */
import path from 'node:path';
import { start, ok, finish, REPO } from './msg1206-harness.mjs';
// gpu-with: fixtures/cad fixtures/dwg
const H = await start('mw1197', 'embed');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
try {
  const T = await H.open({ lunits: 0 });   // the lab app page first: it carries the signed-in session for the new page
  const page = await T.ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  let downloads = 0; page.on('download', () => { downloads++; });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('https://getcadcraft.com/lab/embed', { waitUntil: 'load' });
  const log = () => page.evaluate(() => window.embedLab.log.slice());
  const waitLog = (fn, ms = 40000) => page.waitForFunction((src) => window.embedLab.log.some(eval(src)), fn.toString(), { timeout: ms });
  const logText = () => page.locator('#em-log').textContent();
  const frameOf = (needle) => page.frames().find((f) => f.url().includes(needle));
  const f1 = () => frameOf('embed=view'), f2 = () => frameOf('embed=edit');

  console.log('== 1: both frames say ready and opened');
  await waitLog((l) => l.frame === 1 && l.type === 'ready');
  await waitLog((l) => l.frame === 1 && l.type === 'opened');
  await waitLog((l) => l.frame === 2 && l.type === 'ready');
  await waitLog((l) => l.frame === 2 && l.type === 'opened');
  let L = await log();
  const r1 = L.find((l) => l.frame === 1 && l.type === 'ready').m, o1 = L.find((l) => l.frame === 1 && l.type === 'opened').m, r2 = L.find((l) => l.frame === 2 && l.type === 'ready').m;
  ok(r1.v === 1 && r1.mode === 'view' && r2.mode === 'edit', 'ready carries the protocol number and the mode', JSON.stringify([r1, r2]));
  ok(o1.name === 'base-plan.dxf' && Array.isArray(o1.layouts) && o1.layers > 0 && o1.extents && o1.extents.maxX > o1.extents.minX, 'opened: name, layouts, layer count, extents', JSON.stringify(o1));
  await page.screenshot({ path: path.join(H.SHOTS, '1-page.png') });

  console.log('== 2: the look frame');
  const a = f1();
  const info = await a.evaluate(() => ({
    look: document.body.classList.contains('embed-look'), embedded: document.body.classList.contains('app-embedded'),
    tools: getComputedStyle(document.querySelector('.cc-tools')).display, cmd: getComputedStyle(document.querySelector('.cc-cmd')).display, left: getComputedStyle(document.querySelector('.cc-left')).display,
    appbar: document.querySelector('body > .app-bar') ? getComputedStyle(document.querySelector('body > .app-bar')).display : 'none',
    bar: !!document.querySelector('.cc-embed-bar') && getComputedStyle(document.querySelector('.cc-embed-bar')).display !== 'none', tabs: !!document.querySelector('.cc-tabs'),
    active: document.activeElement?.tagName, name: document.querySelector('[data-embed-name]')?.textContent }));
  ok(info.look && !info.embedded, 'look-mode body class of its own, not app-embedded', JSON.stringify(info));
  ok(info.tools === 'none' && info.cmd === 'none' && info.left === 'none' && info.appbar === 'none', 'bars, command line, panels hidden', JSON.stringify(info));
  ok(info.bar && info.tabs && info.name === 'base-plan.dxf', 'its own small bar with the name; layout tabs stay', JSON.stringify(info));
  ok(info.active !== 'INPUT' && info.active !== 'TEXTAREA', 'a framed app takes no focus on load', info.active);
  ok(await page.evaluate(() => window.scrollY) === 0, 'the page around did not jump');
  const fixedBits = await a.evaluate(() => [...document.querySelectorAll('body *')].filter((e) => getComputedStyle(e).display !== 'none' && getComputedStyle(e).position === 'fixed' && e.getBoundingClientRect().width > 0).map((e) => e.tagName + '.' + String(e.className).slice(0, 60) + ' "' + (e.textContent || '').trim().slice(0, 12) + '"'));
  console.log('   fixed-position bits in the look frame: ' + JSON.stringify(fixedBits));
  ok(await a.evaluate(() => !document.querySelector('.shell-phone-bar') || getComputedStyle(document.querySelector('.shell-phone-bar')).display === 'none'), 'no phone bar in the look frame');
  const before = await a.evaluate(() => ({ n: window.cadcraft.doc.count(), undo: window.cadcraft.doc.undoStack.length, dirty: window.cadcraft.doc.dirty }));
  const refusals = [];
  for (const cmd of ['LINE', 'ERASE', 'MOVE', 'UNDO', 'PASTECLIP', 'LAYER', 'SAVE']) {
    await a.evaluate((c) => window.cadcraft.engine.run(c), cmd);
    refusals.push(await a.evaluate(() => ({ busy: window.cadcraft.engine.busy, msg: document.querySelector('[data-embed-msg]')?.textContent })));
  }
  ok(refusals.every((r) => !r.busy && /open to look at/.test(r.msg || '')), 'commands that change the drawing do nothing and say it is open to look at', JSON.stringify(refusals[0]));
  const after = await a.evaluate(() => ({ n: window.cadcraft.doc.count(), undo: window.cadcraft.doc.undoStack.length, dirty: window.cadcraft.doc.dirty }));
  ok(JSON.stringify(before) === JSON.stringify(after) && after.undo === 0 && !after.dirty, 'drawing unchanged, undo history empty', JSON.stringify([before, after]));
  await a.evaluate(() => { window.cadcraft.engine.run('DIST'); }); await wait(300); ok(await a.evaluate(() => window.cadcraft.engine.busy), 'Measure (DIST) runs'); await a.evaluate(() => window.cadcraft.engine.escape());
  await a.evaluate(() => { const dt = new DataTransfer(); dt.items.add(new File(['x'], 'a.dxf')); document.querySelector('[data-embed-msg]').textContent = ''; window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, cancelable: true, bubbles: true })); });
  ok(/open to look at/.test(await a.locator('[data-embed-msg]').textContent()) && (await a.evaluate(() => window.cadcraft.doc.meta.name)) !== 'a', 'a dropped file is refused');

  console.log('== 3: Fit, Layers, Zoom from the page');
  await page.locator('#em-fit').click(); await wait(500);
  const z0 = await a.evaluate(() => window.cadcraft.view.zoom);
  await page.locator('#em-z1').fill('0'); await page.locator('#em-z2').fill('0'); await page.locator('#em-z3').fill('10'); await page.locator('#em-z4').fill('10');
  await page.locator('#em-zoom').click();
  await page.waitForFunction((z) => true, z0);
  await wait(400);
  const z1 = await a.evaluate(() => window.cadcraft.view.zoom);
  ok(z1 > z0 * 2, 'Zoom to window zoomed in', z0 + ' → ' + z1);
  await page.locator('#em-fit').click(); await wait(300);
  ok(Math.abs((await a.evaluate(() => window.cadcraft.view.zoom)) - z0) / z0 < 0.01, 'Fit brings the zoom back', String(z0));
  await page.locator('#em-layers-btn').click();
  await page.locator('#em-layers input').first().waitFor();
  const layerName = await page.locator('#em-layers input').first().getAttribute('data-layer');
  const nLayers = await page.locator('#em-layers input').count();
  ok(nLayers === o1.layers, 'the layer list comes back to the page', nLayers + ' vs ' + o1.layers);
  await page.locator('#em-layers input').first().uncheck();
  await wait(400);
  ok((await a.evaluate((n) => window.cadcraft.doc.layers.get(n).on, layerName)) === false && !(await a.evaluate(() => window.cadcraft.doc.dirty)), 'a tick switches one layer off in the frame, without marking it changed', layerName);
  await a.locator('[data-embed-layers]').click();
  ok(await a.locator('[data-embed-list] input').count() === nLayers && !(await a.locator('[data-embed-list] input').first().isChecked()), 'the frame\'s own layer list agrees');
  await a.locator('[data-embed-layers]').click();
  await a.locator('[data-embed-measure]').click(); await wait(300); ok(await a.evaluate(() => window.cadcraft.engine.busy), 'the bar\'s Measure starts measuring'); await a.evaluate(() => window.cadcraft.engine.escape());
  await page.screenshot({ path: path.join(H.SHOTS, '3-look.png') });

  console.log('== 4: Open my file (bytes from the page, nothing uploaded)');
  const reqs = []; page.on('request', (r) => { if (r.method() === 'POST') reqs.push(r.url()); });
  await page.locator('#em-file').setInputFiles(path.join(REPO, 'fixtures/cad/geometry-measure.dxf'));
  await waitLog((l) => l.frame === 1 && l.type === 'opened' && l.m.name === 'geometry-measure.dxf');
  ok(reqs.length === 0, 'no upload (no POST from the page)', reqs.join());
  ok((await a.evaluate(() => window.cadcraft.doc.count())) > 0, 'the frame shows the page\'s file');

  console.log('== 5: Get the drawing is refused in look mode, allowed in edit');
  const n0 = (await log()).length;
  await page.locator('#em-get').click(); await wait(600);
  ok(/page error: this drawing is open to look at/.test(await logText()) && await page.locator('#em-download').isHidden(), 'refused without download=1');
  await page.locator('input[name=em-which][value="2"]').check();
  await page.locator('#em-get').click();
  await page.locator('#em-download').waitFor({ state: 'visible', timeout: 30000 });
  ok(/Download .*\((\d+) bytes\)/.test(await page.locator('#em-download').textContent()), 'edit frame: bytes come back and the page offers a download', await page.locator('#em-download').textContent());

  console.log('== 6: edit frame: draw a line, changed, Ctrl+S → save, Saved clears the mark');
  const b = f2();
  const bi = await b.evaluate(() => ({ edit: document.body.classList.contains('embed-edit'), tools: getComputedStyle(document.querySelector('.cc-tools')).display, dirty: window.cadcraft.doc.dirty, name: window.cadcraft.doc.meta.name }));
  ok(bi.edit && bi.tools !== 'none' && !bi.dirty, 'edit frame: the full editor, nothing changed yet', JSON.stringify(bi));
  await b.locator('[data-cmd-input]').click();
  for (const s of ['LINE', '0,0', '100,100']) { await page.keyboard.type(s); await page.keyboard.press('Enter'); await wait(150); }
  await page.keyboard.press('Enter'); await wait(300);
  await waitLog((l) => l.frame === 2 && l.type === 'changed' && l.m.dirty === true);
  ok(true, 'the log shows changed');
  await page.keyboard.press('Control+s');
  await waitLog((l) => l.frame === 2 && l.type === 'save', 60000);
  L = await log();
  const sv = L.find((l) => l.frame === 2 && l.type === 'save').m;
  ok(sv.size > 100 && /dwg|dxf/.test(sv.format) && sv.name, 'save: name, format, bytes size', JSON.stringify(sv));
  await wait(500); ok(downloads === 0, 'no download happened');
  ok(await b.evaluate(() => window.cadcraft.doc.dirty), 'still marked unsaved until the page answers');
  await page.locator('#em-saved').click();
  await b.waitForFunction(() => !window.cadcraft.doc.dirty, null, { timeout: 10000 });
  await waitLog((l) => l.frame === 2 && l.type === 'changed' && l.m.dirty === false);
  ok(true, 'Saved answers; the frame\'s unsaved mark clears');

  console.log('== 7: Switch to edit / look');
  await page.locator('input[name=em-which][value="1"]').check();
  await page.locator('#em-mode').click();
  await a.waitForFunction(() => document.body.classList.contains('embed-edit'));
  ok(/Switch to look/.test(await page.locator('#em-mode').textContent()) && await a.evaluate(() => getComputedStyle(document.querySelector('.cc-tools')).display !== 'none'), 'frame 1 is now the editor');
  await page.locator('#em-mode').click();
  await a.waitForFunction(() => document.body.classList.contains('embed-look'));
  ok(true, 'and back to look');

  console.log('== 8: a page that is not allowed is ignored');
  const nBefore = (await log()).length, nameBefore = await a.evaluate(() => window.cadcraft.doc.meta.name);
  await page.locator('#em-intruder').click();
  await page.waitForFunction(() => /sandboxed frame: (sent|failed)/.test(document.querySelector('#em-log').textContent), null, { timeout: 10000 });
  await wait(1500);
  ok(/sandboxed frame: sent/.test(await logText()), 'the sandboxed frame did post');
  ok((await log()).length === nBefore && (await a.evaluate(() => window.cadcraft.doc.meta.name)) === nameBefore, 'nothing happened in frame 1 and no answer reached the page', nameBefore);

  console.log('== 9: the app as before');
  const plain = await T.ctx.newPage();
  await plain.goto('https://getcadcraft.com/lab/cadcraft', { waitUntil: 'load' }); await plain.waitForFunction(() => !!window.cadcraft?.commands);
  ok(await plain.evaluate(() => !document.querySelector('.cc-embed-bar') && !document.body.classList.contains('embed-look') && getComputedStyle(document.querySelector('.cc-tools')).display !== 'none' && !document.getElementById('cc-embed')), 'no embed: no bar, no reduced view, no embed block');
  const top = await T.ctx.newPage();
  await top.goto('https://getcadcraft.com/lab/cadcraft?embed=view', { waitUntil: 'load' }); await top.waitForFunction(() => !!window.cadcraft?.commands);
  ok(await top.evaluate(() => !!document.querySelector('.cc-embed-note') && !document.body.classList.contains('embed-look') && getComputedStyle(document.querySelector('.cc-tools')).display !== 'none'), 'top-level window with embed=view: a one-line note, the app as usual');
  const one = await T.ctx.newPage();
  await one.goto('https://getcadcraft.com/lab/cadcraft?embed=1', { waitUntil: 'load' }); await one.waitForFunction(() => !!window.cadcraft?.commands);
  ok(await one.evaluate(() => document.body.classList.contains('app-embedded') && !document.body.classList.contains('app-embed-frame') && !document.querySelector('.cc-embed-bar') && !document.getElementById('cc-embed')), '?embed=1: app-embedded as before, no new class, no listener block');
  const hdr = await one.evaluate(() => fetch('/lab/cadcraft?embed=view', { credentials: 'same-origin' }).then((r) => r.headers.get('x-frame-options') + '|' + r.headers.get('content-security-policy')));
  ok(/^SAMEORIGIN\|/i.test(hdr), 'with EMBED_ORIGINS unset the header stays X-Frame-Options: SAMEORIGIN', hdr);
  const studio = await T.ctx.newPage();
  await studio.goto('https://getcadcraft.com/lab/supercadstudio', { waitUntil: 'load' });
  await studio.waitForFunction(() => [...document.querySelectorAll('iframe')].some((f) => /embed=1/.test(f.src)) || true, null, { timeout: 5000 }).catch(() => {});
  // open the CadCraft panel the way Studio's own page does for a person: bring the 2D view to the front
  await studio.waitForFunction(() => window.superWindow && window.superWindow.ready, null, { timeout: 60000 }).catch(() => {});
  await wait(4000);
  await studio.evaluate(() => { const sw = window.superWindow; if (sw && sw.M) { sw.M.showPanel(sw.state, 'cad'); sw.M.setActiveTab(sw.state, 'cad'); sw.render(); } }).catch(() => {});
  await studio.waitForFunction(() => { const p = document.querySelector('[data-panel="cad"]'); return !!window.cadcraft?.commands && !!p && p.getBoundingClientRect().width > 200; }, null, { timeout: 60000 }).catch(() => {});
  await wait(3000);
  const withCad = [];
  for (const f of studio.frames()) { const has = await f.evaluate(() => !!window.cadcraft?.commands && !document.body.classList.contains('embed-look')).catch(() => false); if (has) withCad.push(f.url().replace('https://getcadcraft.com', '') || '(studio page)'); }
  console.log('   Studio: frames with CadCraft started: ' + JSON.stringify(withCad));
  ok(withCad.length > 0, 'SuperCad Studio\'s CadCraft panel still starts (no listener, no reduced bars)', JSON.stringify(withCad));
  const embFrames = studio.frames().filter((f) => /embed=1/.test(f.url()));
  const embOk = [];
  for (const f of embFrames) embOk.push(await f.evaluate(() => document.body.classList.contains('app-embedded') && !document.getElementById('cc-embed') && !document.body.classList.contains('app-embed-frame')).catch(() => false));
  console.log('   Studio: frames with embed=1: ' + embFrames.map((f) => f.url().replace('https://getcadcraft.com', '')).join(', '));
  ok(embOk.every(Boolean), 'every embed=1 frame of Studio is as before', JSON.stringify(embOk));

  console.log('== 10: the frame at 390 px');
  const narrow = await T.ctx.newPage();
  await narrow.setViewportSize({ width: 390, height: 800 });
  await narrow.goto('https://getcadcraft.com/lab/embed', { waitUntil: 'load' });
  await narrow.waitForFunction(() => window.embedLab.log.some((l) => l.frame === 1 && l.type === 'opened'), null, { timeout: 40000 });
  const fb = await narrow.locator('#frame1').boundingBox();
  const nf = narrow.frames().find((f) => f.url().includes('embed=view'));
  const nm = await nf.evaluate(() => { const c = document.querySelector('[data-base]').getBoundingClientRect(); const bar = document.querySelector('.cc-embed-bar').getBoundingClientRect(); return { cw: c.width, ch: c.height, bar: bar.width, over: document.documentElement.scrollWidth > innerWidth + 1 }; });
  ok(fb.width <= 390 && nm.cw > 150 && nm.ch > 150 && !nm.over, '390 px: the drawing area fits the frame, no sideways scroll', JSON.stringify([fb, nm]));
  await narrow.screenshot({ path: path.join(H.SHOTS, '10-narrow.png') });
  ok(errors.length === 0, 'no page errors on the lab page', errors.join(' | '));
} finally { await H.done(); }
finish();
