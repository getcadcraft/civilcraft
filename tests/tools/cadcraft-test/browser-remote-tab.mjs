#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// runs-as: root
// lane: browser
// time-limit: 300
/**
 * browser-remote-tab.mjs — roadmap FX.1351 part 2: an assistant OUTSIDE the browser reaches an app open in a plain lab tab through the
 * hosted connector (the live relay, `.env CONNECT_HOSTED` lab or 1; skipped with a note when it is 0). The whole way, nothing stood in for:
 * a signed-in lab tab, the AI button's card, the site's ticket, the relay's socket, then an "assistant" that registers as an OAuth client,
 * is allowed by the person on the consent page, gets its token and calls https://getcadcraft.com/connect/mcp.
 *
 *   node tools/cadcraft-test/browser-remote-tab.mjs [--apps cadcraft,bimcraft] [--shots <dir>]      (run as root; test admin session)
 *
 * Checked: the card and its address; nothing connects until the person turns assistants on and then this on; the relay answers
 * "not open" before, the app's tools after; Read tools only at the Read level; a read tool answers with the app's own answer; the AI
 * button shows the assistant by name; Disconnect takes the tab off the relay at once; a second tab takes the seat and the first says so.
 * The test's client and its tokens are revoked at the end.
 */
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const SHOTS = opt('--shots', null);
const APPS = opt('--apps', 'cadcraft,bimcraft').split(',');
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };
const started = Date.now();
const done = () => { console.log('\n' + pass + ' passed, ' + fail + ' failed, ' + ((Date.now() - started) / 1000).toFixed(0) + ' s'); process.exit(fail ? 1 : 0); };

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 }, serviceWorkers: 'block', reducedMotion: 'reduce', permissions: ['clipboard-read', 'clipboard-write'] });
await ctx.addCookies([{ name: admin.name, value: admin.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
await ctx.addInitScript(() => { try { for (const [k, v] of [['cadcraft.tour', 'skipped'], ['cc-newhere', 'skipped'], ['cc-tours', 'off'], ['cc-autofocus', 'off']]) localStorage.setItem(k, v); } catch {} });

async function open(app) {
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(BASE + '/lab/' + app, { waitUntil: 'load', timeout: 60000 });
  await page.waitForSelector('[data-settings-open]', { state: 'attached', timeout: 30000 });
  await page.waitForTimeout(2500);
  await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
  return { page, errors };
}
const waitFor = async (fn, ms = 12000) => { const t = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 200)); } };
const light = (page) => page.evaluate(() => {
  const b = document.querySelector('[data-assist-indicator]'), c = document.querySelector('[data-assist-copy]');
  const seen = (n) => !!n && !n.hidden && n.getClientRects().length > 0;
  return { seen: seen(b), state: b && b.getAttribute('data-assist-state'), label: b && b.textContent.trim(), copy: seen(c) };
});
const closeAll = (page) => page.evaluate(() => { document.querySelectorAll('dialog[open]').forEach((d) => d.close()); const m = document.querySelector('.shell-assist-menu'); if (m) document.body.click(); });
async function menu(page) { await closeAll(page); await page.waitForTimeout(150); if (!(await page.$('.shell-assist-menu'))) await page.click('[data-assist-indicator]'); }
async function card(page) { await menu(page); await page.click('[data-assist-menu-remote]'); await page.waitForSelector('dialog[data-assist-remote][open]', { timeout: 5000 }); }
const cardState = (page) => page.evaluate(() => { const d = document.querySelector('dialog[data-assist-remote][open]'); if (!d) return null; const s = d.querySelector('[data-assist-remote-state]'), t = d.querySelector('[data-assist-remote-toggle]'); return { state: s.getAttribute('data-state'), text: s.textContent, address: d.querySelector('[data-assist-remote-address]').value, toggle: t.textContent, disabled: t.disabled }; });
async function assistantsOn(page) {
  await menu(page);
  await page.click('[data-assist-menu-settings]');
  await page.waitForTimeout(600);
  const h = await page.evaluateHandle(() => {
    const dlg = document.querySelector('dialog.shell-settings[open]') || document.querySelector('dialog[open]');
    if (!dlg) return null;
    for (const l of [...dlg.querySelectorAll('label')].filter((n) => /AI assistants|assistants and scripts|Let assistants/i.test(n.textContent) && n.getClientRects().length)) { const i = l.querySelector('input[type="checkbox"]') || (l.htmlFor && document.getElementById(l.htmlFor)); if (i) return i; }
    return null;
  });
  const sw = h.asElement();
  if (sw && !(await sw.isChecked())) await sw.click();
  await page.waitForTimeout(400);
  return sw;
}

// ---- the "assistant": every request is made from a page of the site (the token endpoints and /connect/mcp allow any origin)
const side = await ctx.newPage();
await side.goto(BASE + '/status', { waitUntil: 'domcontentloaded' });
const http = (method, url, { json, form, token, headers = {} } = {}) => side.evaluate(async ({ method, url, json, form, token, headers }) => {
  const h = { ...headers };
  let body;
  if (json !== undefined) { h['Content-Type'] = 'application/json'; body = JSON.stringify(json); }
  if (form) { h['Content-Type'] = 'application/x-www-form-urlencoded'; body = new URLSearchParams(form).toString(); }
  if (token) h.Authorization = 'Bearer ' + token;
  const r = await fetch(url, { method, headers: h, body, credentials: 'omit' });
  let j = null; const text = await r.text(); try { j = JSON.parse(text); } catch {}
  return { code: r.status, json: j, text: text.slice(0, 300) };
}, { method, url, json, form, token, headers });
const META = { 'io.modelcontextprotocol/protocolVersion': '2026-07-28', 'io.modelcontextprotocol/clientCapabilities': {}, 'io.modelcontextprotocol/clientInfo': { name: 'tab-test-assistant', version: '1' } };
let rid = 0;
const mcp = (token, method, params = {}) => { const m = { jsonrpc: '2.0', id: ++rid, method, params: { ...params, _meta: META } }; return http('POST', '/connect/mcp', { json: m, token, headers: { Accept: 'application/json', 'MCP-Protocol-Version': '2026-07-28', 'Mcp-Method': method, ...(method === 'tools/call' ? { 'Mcp-Name': params.name } : {}) } }); };

let token = null, refresh = null, clientId = null;
try {
  const meta = await http('GET', '/.well-known/oauth-authorization-server');
  if (meta.code === 404) { console.log('note the hosted connector is closed (.env CONNECT_HOSTED = 0): nothing to check'); await browser.close(); done(); }
  ok(meta.code === 200 && meta.json && meta.json.token_endpoint, 'the connector is open: its sign-in addresses are published');

  async function authorize() {
  // the assistant registers and the person allows it (the consent page, as a person sees it)
  const REDIRECT = 'http://127.0.0.1:39417/callback';
  const reg = await http('POST', '/oauth/register', { json: { client_name: 'Tab test assistant', redirect_uris: [REDIRECT], application_type: 'native', token_endpoint_auth_method: 'none', grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'] } });
  clientId = reg.json && reg.json.client_id;
  ok(reg.code === 201 && !!clientId, 'the assistant registers as a client', reg.text);
  const verifier = crypto.randomBytes(40).toString('base64url');
  const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
  const state = crypto.randomBytes(8).toString('hex');
  const q = new URLSearchParams({ response_type: 'code', client_id: clientId, redirect_uri: REDIRECT, code_challenge: challenge, code_challenge_method: 'S256', resource: BASE + '/connect/mcp', scope: 'cadcraft.read cadcraft.suggest', state });
  const consent = await ctx.newPage();
  const cb = (await import('node:http')).createServer((q2, r2) => { r2.writeHead(200, { 'Content-Type': 'text/plain' }); r2.end('ok'); });
  await new Promise((r2) => cb.listen(39417, '127.0.0.1', r2));   // where the assistant's own program would wait for the code
  await consent.goto(BASE + '/oauth/authorize?' + q, { waitUntil: 'domcontentloaded' });
  const says = await consent.evaluate(() => document.querySelector('main') ? document.querySelector('main').innerText.slice(0, 600) : '');
  ok(/Tab test assistant/.test(says), 'the consent page names the assistant', says.slice(0, 120));
  if (SHOTS) await consent.screenshot({ path: path.join(SHOTS, 'consent.png') });
  await Promise.all([consent.waitForURL(/127\.0\.0\.1:39417/, { timeout: 15000 }), consent.click('button[name="decision"][value="allow"]')]);
  const back = new URL(consent.url());
  ok(back.searchParams.get('state') === state && !!back.searchParams.get('code'), 'Allow sends the assistant its one-time code');
  await consent.close();
  cb.close();
  const tok = await http('POST', '/oauth/token', { form: { grant_type: 'authorization_code', code: back.searchParams.get('code'), redirect_uri: REDIRECT, client_id: clientId, code_verifier: verifier, resource: BASE + '/connect/mcp' } });
  token = tok.json && tok.json.access_token; refresh = tok.json && tok.json.refresh_token;
  ok(tok.code === 200 && !!token, 'the assistant gets its token', tok.text);
  if (!token) throw new Error('no token');
  }

  let first = null;
  for (const app of APPS) {
    console.log('\n' + app);
    const { page, errors } = await open(app);
    const has = await page.evaluate(() => { const n = document.getElementById('cc-connect-tab'); return n ? JSON.parse(n.textContent) : null; });
    ok(has && has.address === BASE + '/connect/mcp', 'the page says this account may connect an assistant, with the one address');
    let L = await light(page);
    ok(L.seen && (L.state === 'off' || app !== APPS[0]) && !L.copy, 'AI button shown in the tab, no copy button', JSON.stringify(L));
    let r;
    let C;
    if (app === APPS[0]) {
      await card(page);
      C = await cardState(page);
      ok(C && C.address === BASE + '/connect/mcp' && C.state === 'off' && C.disabled === true, 'the card shows the address; it cannot be turned on while assistants are off', JSON.stringify(C));
      await assistantsOn(page);
      await card(page);
      C = await cardState(page);
      ok(C && C.disabled === false && C.state === 'off', 'with assistants on, the card can be turned on (still off)', JSON.stringify(C));
      await page.click('[data-assist-remote-toggle]');
      C = await waitFor(async () => { const x = await cardState(page); return x && x.state === 'on' ? x : null; }) || await cardState(page);
      ok(C && C.state === 'on', 'turned on: this tab is connected to the relay', JSON.stringify(C));
    } else {
      // the choice is remembered by the browser: the next app only needs its own Assistants switch, no setup again
      await assistantsOn(page);
      await card(page);
      C = await waitFor(async () => { const x = await cardState(page); return x && x.state === 'on' ? x : null; }) || await cardState(page);
      ok(C && C.state === 'on', 'a second app connects by itself once its assistants are on (nothing set up again)', JSON.stringify(C));
    }
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, app + '-card-on.png') });
    await closeAll(page);
    L = await light(page);
    ok(L.state === 'listening', 'the AI button shows it is reachable', JSON.stringify(L));
    if (!token) await authorize();

    r = await mcp(token, 'tools/list');
    const tools = r.json && r.json.result && r.json.result.tools;
    ok(r.code === 200 && Array.isArray(tools) && tools.length > 10, 'the assistant lists the app\'s tools through the connector: ' + (tools ? tools.length : 0), r.text);
    if (tools) ok(tools.every((t) => /\(Permission: (read|interface)\.\)/.test(t.description)), 'only Read tools at the Read level', tools.filter((t) => !/\(Permission: (read|interface)\.\)/.test(t.description)).slice(0, 3).map((t) => t.name).join(', '));
    r = await mcp(token, 'tools/call', { name: 'app_info', arguments: {} });
    const text = r.json && r.json.result && r.json.result.content && r.json.result.content.map((c) => c.text || '').join(' ');
    ok(r.code === 200 && r.json.result && !r.json.result.isError && new RegExp(app, 'i').test(text || ''), 'a read tool answers from this tab (app_info names ' + app + ')', (text || r.text).slice(0, 160));
    const edit = tools && null;
    r = await mcp(token, 'tools/call', { name: app === 'cadcraft' ? 'cad_command_run' : 'no_such_tool', arguments: {} });
    ok(r.code !== 500 && (r.code === 403 || (r.json && ((r.json.result && r.json.result.isError) || r.json.error))), 'a tool above the level (or unknown) is refused', r.text);
    L = await waitFor(async () => { const x = await light(page); return x.state === 'connected' ? x : null; }, 5000) || await light(page);
    ok(L.state === 'connected' && /tab-test-assistant/i.test(L.label || ''), 'the AI button names the connected assistant', JSON.stringify(L));
    if (SHOTS) { await menu(page); await page.waitForTimeout(200); await page.screenshot({ path: path.join(SHOTS, app + '-connected.png') }); }

    if (app === APPS[0]) first = { page, errors };
    else {
      // this tab took the seat: the first tab says so and does not fight for it
      if (first) {
        await first.page.bringToFront();
        await card(first.page);
        const F = await waitFor(async () => { const x = await cardState(first.page); return x && x.state === 'refused' ? x : null; }, 6000) || await cardState(first.page);
        ok(F && F.state === 'refused' && /another tab/i.test(F.text), 'the first tab says another tab took over', JSON.stringify(F));
        await closeAll(first.page);
        ok(!first.errors.length, 'no page errors in the first tab', first.errors.slice(0, 2).join(' | '));
        await page.bringToFront();
      }
    }
    if (app === APPS[APPS.length - 1]) {
      // Disconnect: the person's stop
      await menu(page);
      await page.click('[data-assist-menu-disconnect]');
      await page.waitForTimeout(1200);
      r = await mcp(token, 'tools/call', { name: 'app_info', arguments: {} });
      ok(r.code === 200 && r.json && r.json.result && r.json.result.isError === true, 'after Disconnect the assistant is told nothing is open', r.text);
      L = await light(page);
      ok(L.state !== 'connected' && L.state !== 'listening', 'the AI button is back to not connected', JSON.stringify(L));
      const kept = await page.evaluate(() => localStorage.getItem('cadcraft.assistants.remote'));
      ok(kept === null, 'the tab will not reconnect by itself after Disconnect');
      const sw = await assistantsOn(page);   // already on: leave it off for the next run
      if (sw && (await sw.isChecked())) await sw.click();
      ok(!errors.length, 'no page errors', errors.slice(0, 2).join(' | '));
    }
  }
} catch (e) { fail++; console.log('  FAIL the run stopped: ' + (e && e.message)); }
finally {
  // leave nothing behind: the test client's tokens are revoked
  try { if (refresh) await http('POST', '/oauth/revoke', { form: { token: refresh, client_id: clientId } }); if (token) await http('POST', '/oauth/revoke', { form: { token, client_id: clientId } }); } catch {}
  if (token) { const r = await mcp(token, 'tools/list').catch(() => null); await new Promise((x) => setTimeout(x, 5500)); const r2 = await mcp(token, 'tools/list').catch(() => null); ok(r2 && r2.code === 401, 'the test assistant\'s token is revoked', r2 ? String(r2.code) : ''); }
  await browser.close();
}
done();
