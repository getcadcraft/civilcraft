#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-open-link.mjs: 0.14 MW.292 (open from a link) on https://getcadcraft.com/lab/partcraft. Headless Chromium; a second "site" is
 * answered by the test (page.route) with and without a permission header. Steps: the question and the open; Cancel; "do not ask
 * again" for one site and not another; &view=top; a site without permission; http: and javascript: refused before any fetch;
 * File › Open from a web address; the parameter leaves the address bar.
 *   node tools/partcraft-test/browser-open-link.mjs [--state <file>] [--out <dir>]
 */
import http from 'node:http';
import { startHarness, cliArgs } from './browser-harness.mjs';

const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ok, pc, shot, problems } = h;
const cube = (() => {
  const v = [[0,0,0],[10,0,0],[10,10,0],[0,10,0],[0,0,10],[10,0,10],[10,10,10],[0,10,10]];
  const f = [[0,2,1],[0,3,2],[4,5,6],[4,6,7],[0,1,5],[0,5,4],[1,2,6],[1,6,5],[2,3,7],[2,7,6],[3,0,4],[3,4,7]];
  return 'solid c\n' + f.map((t) => ' facet normal 0 0 0\n  outer loop\n' + t.map((i) => '   vertex ' + v[i].join(' ')).join('\n') + '\n  endloop\n endfacet').join('\n') + '\nendsolid c\n';
})();
const hits = { allowed: 0, silent: 0 };
await page.route('https://files-ok.example/**', (r) => { hits.allowed++; r.fulfill({ status: 200, contentType: 'model/stl', headers: { 'access-control-allow-origin': '*' }, body: cube }); });
// a real server on this machine that sends NO permission header (a fulfilled route would skip the browser's CORS check)
const silent = http.createServer((req, res) => { hits.silent++; res.writeHead(200, { 'content-type': 'model/stl' }); res.end(cube); });
await new Promise((r) => silent.listen(0, '127.0.0.1', r));
const SILENT = `http://127.0.0.1:${silent.address().port}/a.stl`;
const OK = 'https://files-ok.example/parts/cube.stl';
const link = (a, extra = '') => '/lab/partcraft?open=' + encodeURIComponent(a) + extra;
const status = () => h.statusText();
const asks = () => page.locator('dialog.pc-dialog[open]');
const bodies = () => pc(() => (window.partcraft?.part?.features || []).length);
// the mesh reader's own question (import as a solid body) is the normal open path: answer it with its main button
const modelIn = async () => {
  for (let i = 0; i < 60; i++) {
    if (await bodies() > 0) return;
    const d = page.locator('dialog.pc-dialog[open]:has-text("as a solid body") button.is-primary');
    if (await d.count()) await d.first().click();
    await page.waitForTimeout(500);
  }
  throw new Error('no model opened');
};

try {
  console.log('\n== MW.292: open from a link');
  await pc(() => localStorage.removeItem('partcraft.openLinkSites'));
  // 1: the question names the address and the site; nothing fetched before the answer; Open shows the model; the address loses the parameter
  hits.allowed = 0;
  await page.goto(h.BASE + link(OK), { waitUntil: 'networkidle' });
  await page.waitForSelector('dialog.pc-dialog[open] [data-open-link-address]', { timeout: 30000 });
  ok(await page.textContent('[data-open-link-address]') === OK, 'the question shows the full address');
  ok(await page.textContent('[data-open-link-site]') === 'https://files-ok.example', 'the question shows the site');
  ok(hits.allowed === 0, 'nothing fetched before the answer');
  ok(!/[?&]open=/.test(page.url()), 'the parameter is gone from the address bar while the question is open');
  await shot('open-link-question');
  await page.click('dialog.pc-dialog button[data-key="open"]');
  await modelIn();
  ok(hits.allowed === 1, 'fetched once after Open');
  ok(await pc(() => !window.partcraft.saveTarget), 'no save target is kept');
  await shot('open-link-opened');
  // 2: Cancel leaves the app as it was
  hits.allowed = 0;
  await page.goto(h.BASE + link(OK), { waitUntil: 'networkidle' });
  await page.waitForSelector('dialog.pc-dialog[open] [data-open-link-address]', { timeout: 30000 });
  await page.click('dialog.pc-dialog button[data-key="cancel"]');
  await page.waitForTimeout(500);
  ok(hits.allowed === 0 && await bodies() === 0 && !/[?&]open=/.test(page.url()), 'Cancel: no fetch, nothing opened, parameter gone');
  // tick "do not ask again": the next time the same site opens at once, another site asks
  await page.goto(h.BASE + link(OK), { waitUntil: 'networkidle' });
  await page.waitForSelector('dialog.pc-dialog[open] [data-open-link-address]', { timeout: 30000 });
  await page.check('dialog.pc-dialog input[name="ol-trust"]');
  await page.click('dialog.pc-dialog button[data-key="open"]');
  await modelIn();
  await page.goto(h.BASE + link(OK), { waitUntil: 'networkidle' });
  await modelIn();
  ok(await asks().count() === 0, 'a trusted site opens with no question');
  // 3: &view=top
  await page.goto(h.BASE + link(OK, '&view=top'), { waitUntil: 'networkidle' });
  await modelIn();
  await page.waitForTimeout(800);
  const cam = await pc(() => window.partcraft.view.camState());
  const dir = cam.target.map((x, i) => x - cam.eye[i]);
  ok(Math.abs(dir[1]) > 10 * Math.max(Math.abs(dir[0]), Math.abs(dir[2])), 'view=top looks along the vertical axis');
  // another site asks again, and a site that sends no permission header says so
  hits.silent = 0;
  await page.goto(h.BASE + link(SILENT), { waitUntil: 'networkidle' });
  await page.waitForSelector('dialog.pc-dialog[open] [data-open-link-address]', { timeout: 30000 });
  ok(await page.textContent('[data-open-link-site]') === new URL(SILENT).origin, 'another site asks again');
  await page.click('dialog.pc-dialog button[data-key="open"]');
  await page.waitForFunction(() => /did not allow/.test(document.querySelector('[data-status]')?.textContent || ''), null, { timeout: 30000 });
  ok(/did not allow/.test(await status()), 'no permission header: the message says the site did not allow it');
  await shot('open-link-blocked');
  // 4: http and javascript refused before any fetch
  const seen = []; page.on('request', (r) => { if (new URL(r.url()).hostname === 'insecure.example') seen.push(r.url()); });
  await page.goto(h.BASE + link('http://insecure.example/a.stl'), { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 30000 });
  await page.waitForFunction(() => /https/.test(document.querySelector('[data-status]')?.textContent || ''), null, { timeout: 15000 });
  ok(seen.length === 0 && await asks().count() === 0, 'http: refused, no question, no request');
  await page.goto(h.BASE + link('javascript:alert(1)'), { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 30000 });
  await page.waitForFunction(() => /https/.test(document.querySelector('[data-status]')?.textContent || ''), null, { timeout: 15000 });
  ok(await asks().count() === 0, 'javascript: refused');
  // 5: File > Open from a web address (a new site: asked in the menu's own way)
  await pc(() => localStorage.removeItem('partcraft.openLinkSites'));
  await h.open('/lab/partcraft');
  await pc(() => { document.querySelector('[data-cmd="open-link"]').click(); });   // the File menu's own command (not awaited: it waits for the dialog)
  await page.waitForSelector('dialog.pc-dialog[open] [data-open-link-field]');
  await page.fill('[data-open-link-field]', OK);
  await page.click('dialog.pc-dialog button[data-key="go"]');
  await page.waitForSelector('dialog.pc-dialog[open] [data-open-link-site]', { timeout: 15000 });
  await page.click('dialog.pc-dialog button[data-key="open"]');
  await modelIn();
  ok(true, 'the menu command opens the same way');
  ok(await page.locator('[data-cmd="open-link"]').count() > 0, 'File menu has the command');
  const bad = problems.filter((p) => !/429|Too Many Requests|Failed to load resource|CORS|ERR_FAILED|blocked by CORS/.test(p));
  ok(bad.length === 0, 'no console errors' + (bad.length ? ': ' + bad.slice(0, 5).join(' / ') : ''));
} catch (e) { await h.failed(e); }
silent.close();
await h.finish();
