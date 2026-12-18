#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-ui.mjs — the window tools (ui_list, ui_run, ui_type, ui_press, ui_screenshot; MW.939) in the /lab apps, through the
 * reference server (tools/mcp/live-server.mjs) and createControlRelay, with Studio's window channel stood in for.
 *
 *   tools/gpu-remote/run.sh --session mw939 --lab --with public_html/assets/scripts -- tools/mcp/test/browser-ui.mjs [cadcraft bimcraft partcraft …]
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { launch, labCookie, BASE } from '../../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const H = await import(pathToFileURL(path.join(REPO, 'public_html/assets/scripts/host.js')).href);
const { createLiveServer } = await import(pathToFileURL(path.join(REPO, 'tools/mcp/live-server.mjs')).href);
const APPS = process.argv.slice(2).length ? process.argv.slice(2) : ['cadcraft', 'bimcraft', 'partcraft'];
const SHOTS = 'tmp/mw939-shots';
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' — ' + JSON.stringify(d).slice(0, 900) : '')); } };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await launch({ webgl: true });
try {
  for (const app of APPS) {
    console.log('\n== ' + app);
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
    await ctx.addCookies(labCookie());
    const page = await ctx.newPage();
    const problems = [];
    page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
    page.on('response', (r) => { if (r.status() >= 400) console.log('       http ' + r.status() + ' ' + r.url().replace(/\?.*/, '')); });
    page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
    const hubHandlers = new Map();
    const WIN = app + '-ui1';
    await page.exposeBinding('__ccStudioPost', (_s, json) => { const { type, data, to } = JSON.parse(json); for (const fn of hubHandlers.get(type) || []) { try { fn(data, { from: WIN, app, to: to || null, type }); } catch (e) { problems.push('hub: ' + e.message); } } });
    await page.addInitScript(([win, a]) => {
      const handlers = new Map();
      window.__ccStudioDeliver = (type, data, env) => { for (const fn of handlers.get(type) || []) { try { fn(data, env); } catch { /* */ } } };
      window.cadcraftStudio = Object.freeze({ id: win, app: a, hub() {}, post: (type, data, to) => { window.__ccStudioPost(JSON.stringify({ type, data, to })); return 'm'; }, on: (type, fn) => { if (!handlers.has(type)) handlers.set(type, new Set()); handlers.get(type).add(fn); return () => handlers.get(type).delete(fn); } });
      if (!sessionStorage.getItem('mw939')) { sessionStorage.setItem('mw939', '1'); localStorage.setItem('cadcraft.assistants.' + a, JSON.stringify({ enabled: true, groups: ['read'] })); }
    }, [WIN, app]);
    const channel = {
      id: 'studio-hub',
      on(type, fn) { if (!hubHandlers.has(type)) hubHandlers.set(type, new Set()); hubHandlers.get(type).add(fn); return () => hubHandlers.get(type).delete(fn); },
      post(type, data) { page.evaluate(([t, d]) => window.__ccStudioDeliver && window.__ccStudioDeliver(t, d, { from: 'studio-hub', app: 'studio', type: t }), [type, data]).catch(() => {}); return 'm'; },
    };
    let srv = null;
    try {
      await page.goto(BASE + '/lab/' + app, { waitUntil: 'networkidle', timeout: 90000 });
      if (await page.waitForSelector('[data-autosave-dialog][open] [data-autosave-discard-all]', { timeout: 3000 }).catch(() => null)) await page.click('[data-autosave-dialog][open] [data-autosave-discard-all]');
      await wait(3000);
      const relay = H.createControlRelay({ channel, onDisconnect: () => {} });
      srv = createLiveServer({ port: 0, forward: (m, s) => relay.handle(m, s) });
      await srv.start();
      let sid = null, n = 0;
      const rpc = async (method, params) => {
        const res = await fetch(srv.url, { method: 'POST', headers: { Authorization: 'Bearer ' + srv.token, 'Content-Type': 'application/json', ...(sid ? { 'Mcp-Session-Id': sid } : {}) }, body: JSON.stringify({ jsonrpc: '2.0', id: ++n, method, params }) });
        sid = res.headers.get('mcp-session-id') || sid;
        return res.json();
      };
      await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'mw939-test', version: '1' } });
      let names = [];
      const listNames = async () => { names = ((await rpc('tools/list', {})).result?.tools || []).map((t) => t.name); return names; };
      const full = (t) => names.find((x) => x === t || x.endsWith('_' + t)) || t;
      const call = async (t, args = {}) => { const r = await rpc('tools/call', { name: full(t), arguments: args }); return r.result || { isError: true, content: [{ type: 'text', text: JSON.stringify(r.error) }] }; };
      const text = (r) => r.content?.find((c) => c.type === 'text')?.text || '';
      const picture = async (name, args = {}) => {
        const r = await call('ui_screenshot', args);
        const img = r.content?.find((c) => c.type === 'image');
        if (img) fs.writeFileSync(path.join(SHOTS, app + '-' + name + '.png'), Buffer.from(img.data, 'base64'));
        ok(!!img && Buffer.from(img.data, 'base64').subarray(1, 4).toString() === 'PNG', 'ui_screenshot ' + name + ': a PNG (' + (r.structuredContent ? r.structuredContent.width + '×' + r.structuredContent.height : '') + ')', text(r));
      };

      const OWN = { bimcraft: 'bcAssist', civilcraft: 'cvAssist' }[app];
      const tick = (name) => page.evaluate((n) => { const c = document.querySelector('input[name="' + n + '"]'); if (c && !c.checked) c.click(); return !!c; }, name);
      if (OWN) { await tick(OWN); await wait(600); }
      // off: every call is refused with one sentence
      await listNames();
      ok(!names.some((x) => /(^|_)ui_/.test(x)), 'permission off: no ui_ tool is listed', names.filter((x) => /ui_/.test(x)));
      for (const [t, args] of [['ui_list', {}], ['ui_run', { command: 'line' }], ['ui_type', { text: '0,0' }], ['ui_press', { id: '#x' }], ['ui_screenshot', {}]]) {
        const r = await call(t, args);
        ok(r.isError && /Press buttons and take pictures of the window/.test(text(r)), 'off: ' + t + ' refused, saying how to switch it on', text(r));
        if (t === 'ui_list') console.log('       "' + text(r) + '"');
      }
      // switched on in Settings, as a person does it
      if (OWN) await tick(OWN + 'Interface');
      else await page.evaluate(() => { const c = document.querySelector('[data-assist-group="interface"]'); if (c) c.click(); });
      await wait(600);
      const label = await page.evaluate((n) => (n ? document.querySelector('input[name="' + n + 'Interface"]')?.closest('label')?.textContent : document.querySelector('[data-assist-group-label="interface"]')?.textContent), OWN || null);
      ok(/take pictures/.test(label || ''), 'Settings › Assistants has the switch, in words', label);
      await listNames();
      ok(['ui_list', 'ui_run', 'ui_type', 'ui_press', 'ui_screenshot'].every((t) => names.includes(full(t))), 'on: the five tools are listed', names.filter((x) => /ui_/.test(x)));

      let r = await call('ui_list', {});
      const list = r.structuredContent || {};
      const line = (list.commands || []).find((c) => /^line\b/i.test(c));
      ok(!!line, 'ui_list names the Line command: ' + line + ' (' + list.commands_total + ' commands, ' + list.controls_total + ' controls)', text(r).slice(0, 600));
      ok(!(list.controls || []).some((c) => /assist/i.test(c.id)), 'the Assistants switches are not among the controls');
      r = await call('ui_press', { id: 'data-assist-group=edit' });
      ok(r.isError, 'ui_press cannot reach the permission switches');

      if (['cadcraft', 'bimcraft', 'partcraft'].includes(app)) {
      const count = () => page.evaluate(async (a) => {
        if (a === 'cadcraft') return window.cadcraft.doc.count();
        return null;
      }, app);
      const before = await count();
      if (app === 'bimcraft') {   // the lab opens with no model: press the sample button by its id
        r = await call('ui_list', { filter: 'sample' });
        const s = (r.structuredContent?.controls || []).find((c) => /sample/i.test(c.label));
        ok(!!s, 'ui_list names the sample button', r.structuredContent?.controls);
        r = await call('ui_press', { id: s?.id || '#x' });
        ok(!r.isError, 'ui_press ' + s?.id, text(r));
        await page.waitForFunction(() => /^Opened /.test(document.querySelector('[data-status]')?.textContent || ''), null, { timeout: 60000 }).catch(() => {});
        await wait(2000);
      }
      r = await call('ui_run', { command: 'line' });
      ok(!r.isError, 'ui_run line', text(r));
      await wait(800);
      const pts = app === 'cadcraft' ? ['0,0', '100,60'] : app === 'bimcraft' ? ['1000,1000', '6000,4000'] : ['0,0', '40,25'];
      for (const p of pts) { r = await call('ui_type', { text: p }); ok(!r.isError, 'ui_type ' + p + ': ' + text(r).slice(0, 200), text(r)); await wait(500); }
      if (app === 'cadcraft') { ok(await count() === before + 1, 'a line is in the drawing', { before, after: await count() }); await page.evaluate(() => { window.cadcraft.engine.escape(); window.cadcraft.view.zoomExtents?.(); }); }
      if (app === 'bimcraft') { r = await call('app_info', {}); ok(r.structuredContent?.unsaved === true, 'BimCraft says the model changed (the line is in it)', r.structuredContent); }
      if (app === 'partcraft') { const lines = await page.evaluate(() => { const f = window.partcraft.part.features.find((x) => x.type === 'sketch'); return { lines: f?.sketch.entities.filter((e) => e.type === 'line').length, chip: document.querySelector('.pc-chip')?.textContent, all: f?.sketch.entities.map((e) => e.type) }; }); ok(lines.lines === 1, 'a line is in the sketch', lines); }
      await wait(800);
      }
      await picture('window');
      await picture('view', { target: 'view', maxSize: 1200 });
      await page.screenshot({ path: path.join(SHOTS, app + '-real.png') });
      console.log('       status: ' + await page.evaluate(() => document.querySelector('[data-status]')?.textContent || ''));
      // pressing a control: open Settings by its id
      r = await call('ui_list', { filter: 'settings' });
      const s = (r.structuredContent?.controls || []).find((c) => c.role === 'button');
      if (s) { r = await call('ui_press', { id: s.id }); ok(!r.isError, 'ui_press ' + s.id + ' (' + s.label + ')', text(r)); await wait(500); await picture('dialog'); }
      ok(!problems.filter((p) => !/status of 429/.test(p)).length, 'no console or page errors (429 rate limiting aside)', problems.slice(0, 6));
    } catch (e) {
      ok(false, app + ' stopped: ' + e.message, problems.slice(0, 6));
    } finally {
      srv?.close();
      await ctx.close();
    }
  }
} finally {
  await browser.close();
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
}
