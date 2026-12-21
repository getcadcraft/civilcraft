#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-serve-events.mjs — MW.1065 and MW.1156: the event stream of `cadcraft serve` read by a real page. The packed tarball is installed in a scratch folder,
 * `cadcraft serve --cors <the page's origin>` is started, a page on that origin reads /events with fetch and a bearer header (EventSource cannot send
 * one), a tool is called with curl, and the page sees call.start, progress and call.end with the call id the answer's X-Call-Id gave; a cut and a catch-up
 * with Last-Event-ID. Then the help section is read in /lab/cadcraft. Pack first:
 *   node tools/mcp/pack.mjs --out tmp/mw1156/pkg --tgz
 *   tools/gpu-remote/run.sh --session mw1156 --lab --with tmp/mw1156 -- tools/mcp/test/browser-serve-events.mjs
 */
// gpu-with: tools/bimcraft-test public_html/assets/apps/bimcraft/dev/samples fixtures/dwg/base-plan.dxf
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn, spawnSync } from 'node:child_process';
import { launch, labCookie, BASE } from '../../gpu-remote/browser.mjs';

const SHOTS = 'tmp/mw1156-shots';
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d).slice(0, 600) + ')' : '')); } };

const tgz = fs.readdirSync('tmp/mw1156').find((f) => f.endsWith('.tgz'));
const PROJ = fs.mkdtempSync(path.join(os.tmpdir(), 'mw1065-'));
const DATA = path.join(PROJ, 'data');
fs.mkdirSync(DATA);
fs.writeFileSync(path.join(PROJ, 'package.json'), '{ "name": "scratch", "private": true }\n');
fs.copyFileSync(path.join('tmp/mw1156', tgz), path.join(PROJ, tgz));
const inst = spawnSync('npm install ./' + tgz + ' --omit=optional --offline --no-audit --no-fund', { cwd: PROJ, shell: true, encoding: 'utf8', timeout: 120000 });
ok(inst.status === 0, 'the tarball installs in a scratch folder', inst.stderr);
fs.copyFileSync('fixtures/dwg/base-plan.dxf', path.join(DATA, 'plan.dxf'));
fs.copyFileSync('public_html/assets/apps/bimcraft/dev/samples/sample-house.ifc', path.join(DATA, 'house.ifc'));
const CLI = path.join(PROJ, 'node_modules/@getcadcraft/mcp/cli/cadcraft.mjs');

// the page's own origin: a tiny static server on another port
const PAGE = '<!doctype html><meta charset="utf-8"><title>events</title><body>events</body>';
const web = http.createServer((q, r) => { r.writeHead(200, { 'Content-Type': 'text/html' }); r.end(PAGE); });
await new Promise((r) => web.listen(0, '127.0.0.1', r));
const ORIGIN = 'http://127.0.0.1:' + web.address().port;

const start = () => new Promise((resolve, reject) => {
  const p = spawn(process.execPath, [CLI, 'serve', '--port', '0', '--print-token', '--root', DATA, '--allow', 'read,edit,save', '--cors', ORIGIN], { env: { ...process.env, CADCRAFT_SERVE_TOKEN: '' } });
  let text = '', err = '';
  const t = setTimeout(() => { p.kill(); reject(new Error('serve did not start: ' + text + err)); }, 60000);
  p.stderr.on('data', (d) => { err += d; });
  p.stdout.on('data', (d) => { text += d; const u = /Listening on (\S+)/.exec(text), k = /Token: (\S+)/.exec(text); if (u && k && /Stop with/.test(text)) { clearTimeout(t); resolve({ p, url: u[1], token: k[1] }); } });
});
const curl = (srv, args) => {
  const r = spawnSync('curl', ['-s', '-D', '-', '-H', 'Authorization: Bearer ' + srv.token, ...args.map((a) => (a.startsWith('/') ? srv.url + a : a))], { encoding: 'utf8', timeout: 90000 });
  const i = r.stdout.indexOf('\r\n\r\n');
  return { head: r.stdout.slice(0, i), body: r.stdout.slice(i + 4), callId: (/x-call-id: (\S+)/i.exec(r.stdout) || [])[1] };
};
const post = (srv, route, body) => curl(srv, ['-H', 'Content-Type: application/json', '-d', JSON.stringify(body), route]);

const srv = await start();
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
await ctx.addCookies(labCookie());
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
try {
  await page.goto(ORIGIN + '/', { waitUntil: 'load' });
  // the page reads the stream with fetch and a bearer header, as the help says
  await page.evaluate(({ url, token }) => {
    window.__ev = []; window.__call = null;
    window.__read = async (headers) => {
      const ac = new AbortController(); window.__ac = ac;
      const r = await fetch(url + '/events', { headers: { Authorization: 'Bearer ' + token, ...headers }, signal: ac.signal });
      window.__status = r.status;
      const rd = r.body.getReader(), dec = new TextDecoder(); let buf = '';
      (async () => { try { for (;;) { const { value, done } = await rd.read(); if (done) break; buf += dec.decode(value, { stream: true }); let i; while ((i = buf.indexOf('\n\n')) >= 0) { const f = buf.slice(0, i); buf = buf.slice(i + 2); if (f.startsWith(':')) continue; const e = {}; for (const l of f.split('\n')) { const m = /^(\w+): ?(.*)$/.exec(l); if (m) e[m[1]] = m[2]; } window.__ev.push({ id: e.id, event: e.event, data: JSON.parse(e.data) }); } } } catch (x) { /* cut */ } })();
    };
    window.__call = async (path, body) => { const r = await fetch(url + path, { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); return { status: r.status, callId: r.headers.get('x-call-id') }; };
  }, { url: srv.url, token: srv.token });
  await page.evaluate(() => window.__read({}));
  ok(await page.evaluate(() => window.__status) === 200, 'a page on the named --cors origin opens /events with fetch and a bearer header');
  // a call from a terminal (curl)
  const open = post(srv, '/tools/drawing_open', { path: 'plan.dxf' });
  const doc = JSON.parse(open.body).result.doc;
  const chk = post(srv, '/tools/drawing_check', { doc, rules: { layers: { allowed: ['0'], required: ['ZZ'] }, objects: { colorByLayer: true }, blocks: { noUnused: true } } });
  await page.waitForFunction((c) => window.__ev.some((e) => e.event === 'call.end' && e.data.call === c), chk.callId, { timeout: 20000 });
  const mine = await page.evaluate((c) => window.__ev.filter((e) => e.data.call === c).map((e) => e.event + ':' + JSON.stringify(e.data)), chk.callId);
  const kinds = mine.map((x) => x.split(':')[0]);
  ok(kinds[0] === 'call.start' && kinds.includes('progress') && kinds[kinds.length - 1] === 'call.end' && /"ok":true/.test(mine[mine.length - 1]), 'the page sees call.start, progress and call.end (ok) for the curl call, matched by X-Call-Id', mine);
  ok(!(await page.evaluate(() => JSON.stringify(window.__ev))).includes('plan.dxf'), 'no argument or result text reached the page');
  // a cut and a catch-up
  const last = await page.evaluate(() => { window.__ac.abort(); return window.__ev[window.__ev.length - 1].id; });
  post(srv, '/tools/drawing_open', { path: 'plan.dxf' }); post(srv, '/tools/drawing_open', { path: 'plan.dxf' });
  await page.evaluate(() => { window.__ev.length = 0; });
  await page.evaluate((id) => window.__read({ 'Last-Event-ID': id }), last);
  await page.waitForFunction(() => window.__ev.length >= 4, null, { timeout: 20000 });
  const ids = await page.evaluate(() => window.__ev.map((e) => Number(e.id)));
  ok(ids.length >= 4 && ids[0] === Number(last) + 1 && ids.every((n, i) => n === ids[0] + i), 'after the cut, Last-Event-ID brings the missed events first, in order, none twice', ids);
  await page.evaluate(() => window.__ac.abort());
  await page.screenshot({ path: path.join(SHOTS, 'page.png') });

  // MW.1156: the page hears that a model file changed (an edit made with curl) and reads the model again
  await page.evaluate(() => { window.__ev.length = 0; return window.__read({}); });
  const hOpen = JSON.parse(post(srv, '/tools/ifc_open', { path: 'house.ifc' }).body).result.doc;
  await page.evaluate(({ url, token, doc }) => {
    window.__reads = [];
    window.__again = async () => { const r = await fetch(url + '/tools/ifc_query', { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify({ doc, class: 'IfcWall' }) }); const j = await r.json(); window.__reads.push(JSON.stringify(j.result ?? j).length); };
    window.__ev.push = function (e) { Array.prototype.push.call(this, e); if (e.event === 'change') window.__again(); return this.length; };
    window.__again();
  }, { url: srv.url, token: srv.token, doc: hOpen });
  await page.waitForFunction(() => window.__reads.length >= 1, null, { timeout: 20000 });
  const edit = post(srv, '/tools/walls_add', { doc: hOpen, points: [[0, 0], [9000, 0], [9000, 7000], [0, 7000]], closed: true });
  await page.waitForFunction((c) => window.__ev.some((e) => e.event === 'change' && e.data.call === c), edit.callId, { timeout: 20000 });
  await page.waitForFunction(() => window.__reads.length >= 2, null, { timeout: 20000 });
  const chg = await page.evaluate((c) => window.__ev.find((e) => e.event === 'change' && e.data.call === c).data, edit.callId);
  const reads = await page.evaluate(() => window.__reads);
  ok(chg.file === 'house.ifc' && chg.kind === 'edited' && chg.group === 'edit' && chg.tool === 'walls_add' && chg.n === 1 && Object.keys(chg).sort().join() === 'call,file,group,kind,n,tool', 'the page sees change (house.ifc, edited, n 1) after a curl edit', chg);
  ok(reads.length >= 2 && reads[reads.length - 1] > reads[0], 'on change the page reads the model again and gets more than before (more walls)', reads);
  const sv = post(srv, '/tools/ifc_save', { doc: hOpen });
  await page.waitForFunction((c) => window.__ev.some((e) => e.event === 'change' && e.data.call === c), sv.callId, { timeout: 20000 });
  ok(await page.evaluate((c) => { const e = window.__ev.find((x) => x.event === 'change' && x.data.call === c).data; return e.kind === 'saved' && e.n === 2; }, sv.callId), 'a save sends saved with n 2');
  ok(!/[\\/](tmp|var)[\\/]/.test(await page.evaluate(() => JSON.stringify(window.__ev.filter((e) => e.event === 'change')))), 'no absolute path on the page');
  await page.evaluate(() => window.__ac.abort());

  // the help section, in the lab
  await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'networkidle' });
  if (await page.waitForSelector('[data-autosave-dialog][open] [data-autosave-discard-all]', { timeout: 3000 }).catch(() => null)) await page.click('[data-autosave-dialog][open] [data-autosave-discard-all]');
  await page.waitForFunction(() => window.cadcraftHelp, null, { timeout: 60000 });
  await page.evaluate(() => window.cadcraftHelp.open('use-with-ai-assistants'));
  const h = page.locator('strong', { hasText: 'Watch the calls' }).first();
  await h.waitFor({ timeout: 15000 });
  await h.scrollIntoViewIfNeeded();
  ok(await h.isVisible() && /\/events/.test(await page.locator('li', { hasText: 'Watch the calls' }).first().innerText()), '/lab/cadcraft Help shows "Watch the calls" with the two curl lines');
  ok(/change/.test(await page.locator('li', { hasText: 'Know when a model file changed' }).first().innerText()), '/lab/cadcraft Help names the change event');
  await page.screenshot({ path: path.join(SHOTS, 'help.png') });
} catch (e) { ok(false, 'browser run', e.message); await page.screenshot({ path: path.join(SHOTS, 'error.png') }).catch(() => {}); }
ok(!problems.length, 'no console or page errors', problems.slice(0, 5));
await browser.close();
srv.p.kill(); web.close();
fs.rmSync(PROJ, { recursive: true, force: true });
console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
