#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-web-page.mjs — 0.14 MW.157 (Save as a web page) in PartCraft, headless Chromium, mesh kernel, on /lab/partcraft: the
 * dialog (count, estimate, refusals), the downloaded page opened from disk in a browser context that is offline (view, orbit,
 * zoom, Fit, sliders, size line, "cannot be built", the three downloads), the downloads opened again in PartCraft, configurations,
 * and the choices coming back with the saved part. No console errors.
 *   node tools/partcraft-test/browser-web-page.mjs [--state <file>] [--out dir]
 */
import fs from 'node:fs';
import path from 'node:path';
import { startHarness, cliArgs } from './browser-harness.mjs';
import { boxWithHole } from './web-page-fixture.mjs';

const h = await startHarness({ ...cliArgs(), exact: false });
const { page, ok } = h;
const DEV = new URL('../../public_html/assets/apps/partcraft/dev/', import.meta.url);
try {
  const P = await import(new URL('part.js', DEV).href);
  const { part } = await boxWithHole();
  // a reload after unsaved work offers to recover it: that is not what is under test here
  const reload = async () => {
    await h.open();
    await page.waitForTimeout(1500);
    await page.evaluate(() => document.querySelector('dialog[data-autosave-dialog]')?.close());
  };
  const openPart = async (p) => {
    await page.evaluate(async (txt) => { await window.partcraft.openText(txt, 'box.partcraft.json'); await window.partcraft.built(); }, typeof p === 'string' ? p : P.toJSON(p));
  };
  const openDialog = async () => {
    await page.click('#pc-tab-params');
    await page.click('[data-web-page-open]');
    await page.waitForSelector('dialog [data-web-page]');
  };
  const slider = async (n, name, min, max, steps) => {
    await page.selectOption(`dialog [data-web-param="${n}"]`, name);
    await page.fill(`dialog [data-web-min="${n}"]`, String(min));
    await page.fill(`dialog [data-web-max="${n}"]`, String(max));
    await page.fill(`dialog [data-web-steps="${n}"]`, String(steps));
  };
  const info = () => page.textContent('dialog [data-web-info]');
  const warn = () => page.textContent('dialog [data-web-warn]');
  const make = async (file) => {
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 90000 }), page.click('dialog button[data-key="make"]')]);
    const at = path.join(h.OUT, file);
    await dl.saveAs(at);
    return { dl, at };
  };
  const partText = () => page.evaluate(() => { const { webPage, ...rest } = window.partcraft.part; return JSON.stringify(rest); });

  console.log('\n== 1. the dialog');
  await openPart(part);
  const before = await partText();
  await openDialog();
  const offered = await page.$$eval('dialog [data-web-param="0"] option', (o) => o.map((x) => x.value).filter(Boolean));
  ok(offered.join() === 'width,height,hole', 'the dialog lists the three parameters: ' + offered.join(', '));
  await slider(0, 'width', 20, 60, 5);
  await slider(1, 'hole', 4, 10, 4);
  ok(/^20 parts, a file of about [\d.]+ MB\./.test(await info()), 'it says: ' + (await info()));
  await h.shot('web-page-dialog');
  const first = await make('web-page.html');
  ok(first.dl.suggestedFilename() === 'Box with hole.html', 'one .html is downloaded: ' + first.dl.suggestedFilename());
  await page.waitForFunction(() => /Saved/.test(document.querySelector('[data-status]')?.textContent || ''));
  ok(/20 parts/.test(await h.statusText()), 'the status line: ' + (await h.statusText()).trim());
  ok((await partText()) === before, 'the part in PartCraft is unchanged (apart from the kept choices)');

  console.log('\n== 2. the page, from disk, offline');
  const off = await h.browser.newContext({ offline: true, acceptDownloads: true, viewport: { width: 1200, height: 750 } });
  const asked = [], errs = [];
  const openPage = async (at) => {
    const vp = await off.newPage();
    vp.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning' && /Content Security|Refused/.test(m.text())) errs.push(m.text()); });
    vp.on('pageerror', (e) => errs.push(String(e)));
    vp.on('request', (r) => { if (!/^(file|blob|data):/.test(r.url())) asked.push(r.url()); });
    await vp.goto('file://' + at);
    await vp.waitForFunction(() => window.webPage, null, { timeout: 30000 });
    return vp;
  };
  const vp = await openPage(first.at);
  // the part's drawn extent in pixels
  const drawn = (v) => v.evaluate(() => new Promise((res) => requestAnimationFrame(() => {
    const c = document.querySelector('#stage canvas'), d = document.createElement('canvas'); d.width = c.width; d.height = c.height;
    const g = d.getContext('2d'); g.drawImage(c, 0, 0);
    const px = g.getImageData(0, 0, d.width, d.height).data;
    let x0 = Infinity, x1 = -1, n = 0;
    for (let i = 3, k = 0; i < px.length; i += 4, k++) if (px[i] > 0) { const x = k % d.width; if (x < x0) x0 = x; if (x > x1) x1 = x; n++; }
    res({ wide: x1 - x0, n });
  })));
  const sizeLine = (v) => v.textContent('[data-size]');
  const d0 = await drawn(vp);
  ok(d0.n > 5000, `the part is drawn (${d0.n} pixels)`);
  const labels = await vp.$$eval('.axis', (a) => a.map((x) => `${x.querySelector('label').textContent}=${x.querySelector('output').textContent}|${x.querySelector('input').getAttribute('aria-valuetext')}`));
  ok(labels.join() === 'width=40 mm|40 mm,hole=6 mm|6 mm', 'two sliders with names, values and units: ' + labels.join(', '));
  await vp.screenshot({ path: path.join(h.OUT, 'web-page-page.png') });
  const cam0 = await vp.evaluate(() => window.webPage.camera());
  const box = await vp.locator('#stage canvas').boundingBox();
  const mid = [box.x + box.width / 2, box.y + box.height / 2];
  await vp.mouse.move(...mid); await vp.mouse.down(); await vp.mouse.move(mid[0] + 150, mid[1] + 60, { steps: 5 }); await vp.mouse.up();
  const cam1 = await vp.evaluate(() => window.webPage.camera());
  ok(cam1.position.some((x, i) => Math.abs(x - cam0.position[i]) > 1), 'a drag turns the view');
  await vp.mouse.wheel(0, -600);
  await vp.waitForTimeout(300);
  const cam2 = await vp.evaluate(() => window.webPage.camera());
  ok(cam2.zoom > cam1.zoom * 1.05, `the wheel zooms (${cam1.zoom.toFixed(2)} → ${cam2.zoom.toFixed(2)})`);
  await vp.click('#fit');
  const cam3 = await vp.evaluate(() => window.webPage.camera());
  ok(cam3.zoom === 1 && cam3.half < cam0.half, `Fit brings it back and frames the part shown (the opening view framed every position: ${cam0.half.toFixed(1)} → ${cam3.half.toFixed(1)})`);
  await vp.reload();
  await vp.waitForFunction(() => window.webPage);

  console.log('\n== 3. the sliders');
  const s40 = await sizeLine(vp), v40 = await vp.textContent('[data-volume]'), w40 = await drawn(vp);
  await vp.focus('#axis0'); await vp.keyboard.press('End');
  const s60 = await sizeLine(vp), w60 = await drawn(vp);
  const edge = await vp.evaluate(() => document.querySelector('#stage canvas').width);
  ok(/width 40 /.test(s40) && /width 60 × depth 20 × height 10 mm/.test(s60) && w60.wide > w40.wide && w60.wide < edge - 4, `width to the last step: "${s40}" → "${s60}", drawn ${w40.wide} → ${w60.wide} px wide`);
  const picture = () => vp.evaluate(() => document.querySelector('#stage canvas').toDataURL());
  const v60 = await vp.textContent('[data-volume]'), pic6 = await picture();
  await vp.focus('#axis1'); await vp.keyboard.press('End');
  const vHole = await vp.textContent('[data-volume]');
  ok(v60 !== v40 && parseFloat(vHole) < parseFloat(v60) && (await picture()) !== pic6, `hole to 10: the drawing changes and the volume goes ${v60} → ${vHole}`);
  await vp.screenshot({ path: path.join(h.OUT, 'web-page-wide.png') });

  console.log('\n== 4. the downloads, opened again in PartCraft');
  const shownSize = (await sizeLine(vp)).match(/[\d.]+/g).map(Number);
  const got = [];
  for (const kind of ['stl', '3mf', 'step']) {
    const [dl] = await Promise.all([vp.waitForEvent('download'), vp.click(`[data-download="${kind}"]`)]);
    const at = path.join(h.OUT, 'web-download.' + kind);
    await dl.saveAs(at);
    got.push({ kind, at, name: dl.suggestedFilename() });
  }
  ok(got.map((g) => g.name).join() === 'Box with hole width 60 hole 10.stl,Box with hole width 60 hole 10.3mf,Box with hole width 60 hole 10.step', 'three files: ' + got.map((g) => g.name).join(', '));
  for (const g of got) {
    await h.open();
    await page.setInputFiles('[data-file]', g.at);
    await page.waitForSelector('dialog[open] button[data-key="new"]', { timeout: 30000 });
    await page.click('dialog[open] button[data-key="new"]');
    await page.waitForFunction(() => window.partcraft.part.features.some((f) => f.type === 'import'), null, { timeout: 30000 });
    await h.built();
    const size = await page.evaluate(() => { const P = window.partcraft.regen.mesh.positions, I = window.partcraft.regen.mesh.indices, a = [Infinity, Infinity, Infinity], b = [-Infinity, -Infinity, -Infinity]; for (const v of I) for (let k = 0; k < 3; k++) { a[k] = Math.min(a[k], P[v * 3 + k]); b[k] = Math.max(b[k], P[v * 3 + k]); } return b.map((x, k) => x - a[k]); });
    const sorted = (x) => [...x].sort((p, q) => p - q);
    ok(sorted(size).every((x, i) => Math.abs(x - sorted(shownSize)[i]) < 1e-3), `${g.kind}: opened in PartCraft at ${size.map((x) => x.toFixed(3)).join(' × ')}; the page showed ${shownSize.join(' × ')}`);
  }
  await vp.close();

  console.log('\n== 5. positions that cannot be built');
  await reload();
  await openPart(part);
  await openDialog();
  await slider(0, 'width', 20, 60, 5);
  await slider(1, 'hole', 6, 30, 3);
  const second = await make('web-page-cannot.html');
  await page.waitForFunction(() => /cannot be built/.test(document.querySelector('[data-status]')?.textContent || ''));
  ok(true, 'the status line: ' + (await h.statusText()).trim());
  const cp = await openPage(second.at);
  await cp.focus('#axis0'); await cp.keyboard.press('Home');
  await cp.focus('#axis1'); await cp.keyboard.press('End');
  const msg = await cp.textContent('#cannot');
  ok(/cannot be built/.test(msg) && (await cp.$$eval('[data-download]', (b) => b.every((x) => x.disabled))), `width 20, hole 30: "${msg}", downloads off`);
  await cp.screenshot({ path: path.join(h.OUT, 'web-page-cannot.png') });
  await cp.focus('#axis1'); await cp.keyboard.press('Home');
  ok((await cp.textContent('#cannot')) === '' && (await cp.$$eval('[data-download]', (b) => b.every((x) => !x.disabled))), 'hole back to 6: the part and its downloads again');
  await cp.close();

  console.log('\n== 6. refusals');
  await openDialog();
  await slider(0, 'width', 20, 60, 12);
  await slider(1, 'height', 5, 20, 12);
  await slider(2, 'hole', 2, 12, 12);
  ok(/150 at most/.test(await warn()) && (await page.isDisabled('dialog button[data-key="make"]')), '12 × 12 × 12: ' + (await warn()));
  // Cancel while it builds: nothing is downloaded
  await page.selectOption('dialog [data-web-param="2"]', '');
  await slider(0, 'width', 41, 60, 12);   // ranges that leave the part's own values out: 12 × 12 = 144 parts
  await slider(1, 'height', 11, 20, 12);
  ok(/^144 parts/.test(await info()), '144 parts are allowed: ' + (await info()));
  let downloads = 0;
  const count = () => { downloads++; };
  page.on('download', count);
  await page.click('dialog button[data-key="make"]');
  await page.click('dialog:has([data-web-progress]) button[data-key="cancel"]');
  await page.waitForFunction(() => /was not made/.test(document.querySelector('[data-status]')?.textContent || ''), null, { timeout: 30000 });
  await page.waitForTimeout(500);
  ok(downloads === 0 && !(await page.$('dialog[open]')), 'Cancel: ' + (await h.statusText()).trim());
  page.off('download', count);
  const bare = structuredClone(part); delete bare.params; bare.name = 'Plain';
  await openPart(bare);
  await page.click('#pc-tab-params');
  await page.click('[data-web-page-open]');
  await page.waitForFunction(() => /web page needs a parameter/.test(document.querySelector('[data-status]')?.textContent || ''));
  ok(!(await page.$('dialog[open]')), 'a part with no parameters: a message and no dialog');

  console.log('\n== 7. configurations');
  const cfg = structuredClone(part);
  cfg.configs = { rows: [{ name: 'Small', values: { width: 20, height: 10, hole: 4 } }, { name: 'Wide', values: { width: 60, height: 10, hole: 8 } }, { name: 'Tall <b>', values: { width: 40, height: 25, hole: 6 } }], active: null };
  await openPart(cfg);
  await openDialog();
  await page.check('dialog [data-web-mode="configs"]');
  ok(/^3 parts/.test(await info()), 'configurations: ' + (await info()));
  const third = await make('web-page-configs.html');
  const tp = await openPage(third.at);
  const names = await tp.$$eval('select option', (o) => o.map((x) => x.textContent));
  ok(names.join() === 'Small,Wide,Tall <b>', 'the page has a list of the three names: ' + names.join(', '));
  await tp.selectOption('select', '2');
  ok(/height 25 mm/.test(await sizeLine(tp)), 'choosing the third: ' + (await sizeLine(tp)));
  await tp.emulateMedia({ colorScheme: 'dark' });
  await tp.screenshot({ path: path.join(h.OUT, 'web-page-configs-dark.png') });
  await tp.close();

  console.log('\n== 8. the choices come back with the saved part');
  await openPart(part);
  await openDialog();
  await slider(0, 'hole', 4, 9, 3);
  await make('web-page-kept.html');
  const saved = await page.evaluate(() => window.partcraft.P.toJSON(window.partcraft.part));
  await reload();
  await openPart(saved);
  await openDialog();
  const back = await page.evaluate(() => ['web-param', 'web-min', 'web-max', 'web-steps'].map((k) => document.querySelector(`dialog [data-${k}="0"]`).value));
  ok(back.join() === 'hole,4,9,3' && (await page.inputValue('dialog [data-web-param="1"]')) === '', 'saved, reloaded, opened: ' + back.join(', '));
  await page.click('dialog button[data-key="cancel"]');
  ok(asked.length === 0 && errs.length === 0, 'the saved pages asked for nothing and logged no errors' + (asked.length || errs.length ? ': ' + [...asked, ...errs].slice(0, 4).join('; ') : ''));
  await off.close();
  const mine = h.problems.filter((p) => !/429/.test(p));
  ok(mine.length === 0, 'no console errors in PartCraft' + (mine.length ? ': ' + mine.slice(0, 4).join(' | ') : ''));
  await h.finish();
} catch (e) { await h.failed(e); await h.finish(); }
