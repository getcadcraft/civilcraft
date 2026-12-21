#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// runs-as: root
// lane: browser
// time-limit: 300
/**
 * browser-webmcp.mjs — roadmap item 22403 (suggestion 3095): an app open in a plain browser tab offers its tools to the browser's own
 * assistant (WebMCP, document.modelContext) while Settings › Assistants is on. Every lab app, in the default layout.
 *
 * The browser's side is stood in for by a small document.modelContext that keeps what the page registers (the real one is an origin trial
 * in Chrome and Edge and differs by version); `--real` also starts Chromium with its own testing switch and says what it found.
 *
 *   node tools/cadcraft-test/browser-webmcp.mjs [--apps a,b] [--shots <dir>] [--real]      (run as root; test admin session)
 *
 * Checked per app: nothing is offered and the AI button shows "off" while the switch is off; switching on (the person's own click in
 * Settings) registers the tools of the allowed levels only; a read tool answers; an edit tool is not there at Read level; the button and
 * the Settings line say so; Disconnect takes every tool away and the tab stays disconnected; switching off and on offers them again.
 * Without document.modelContext (CadCraft app only) the tab shows no AI button, as before.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const SHOTS = opt('--shots', null);
const REAL = args.includes('--real');
const APPS = opt('--apps', 'cadcraft,bimcraft,modelcraft,markupcraft,takeoffcraft,civilcraft,detailcraft,partcraft').split(',');
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };
const started = Date.now();

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session'], { encoding: 'utf8' }));
const launch = (extra = []) => chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', ...extra] });

/** The stand-in for the browser's side: keeps each registered tool until its signal aborts. */
const STUB = () => {
  const tools = new Map();
  const ctx = {
    registerTool(def, o) {
      if (!def || !/^[A-Za-z0-9_.-]{1,128}$/.test(def.name)) throw new TypeError('bad tool name');
      if (tools.has(def.name)) throw new DOMException('duplicate tool', 'InvalidStateError');
      tools.set(def.name, def);
      if (o && o.signal) o.signal.addEventListener('abort', () => { if (tools.get(def.name) === def) tools.delete(def.name); });
      return Promise.resolve();
    },
  };
  Object.defineProperty(Document.prototype, 'modelContext', { configurable: true, get() { return ctx; } });
  window.__wm = { names: () => [...tools.keys()], def: (n) => { const t = tools.get(n); return t ? { description: t.description, annotations: t.annotations, schema: !!t.inputSchema } : null; },
    call: async (n, a) => { const t = tools.get(n); if (!t) return { gone: true }; try { return { text: await t.execute(a || {}, {}) }; } catch (e) { return { error: String(e && e.message) }; } } };
};

async function open(browser, app, stub) {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 }, serviceWorkers: 'block', reducedMotion: 'reduce' });
  await ctx.addCookies([{ name: admin.name, value: admin.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  await ctx.addInitScript(() => { try { for (const [k, v] of [['cadcraft.tour', 'skipped'], ['cc-newhere', 'skipped'], ['cc-tours', 'off'], ['cc-autofocus', 'off']]) localStorage.setItem(k, v); } catch {} });
  if (stub) await ctx.addInitScript(STUB);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(BASE + '/lab/' + app, { waitUntil: 'load', timeout: 60000 });
  await page.waitForSelector('[data-settings-open]', { state: 'attached', timeout: 30000 });
  await page.waitForTimeout(2500);
  await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
  return { ctx, page, errors };
}
const light = (page) => page.evaluate(() => {
  const b = document.querySelector('[data-assist-indicator]'), c = document.querySelector('[data-assist-copy]');
  const seen = (n) => !!n && !n.hidden && n.getClientRects().length > 0;
  return { there: !!b, seen: seen(b), state: b && b.getAttribute('data-assist-state'), via: b && b.getAttribute('data-assist-via'), title: b && (b.title || b.getAttribute('data-bs-original-title') || b.getAttribute('data-bs-title') || ''), copy: seen(c) };
});
/** Open Settings at Assistants through the AI button, as a person does, and return the switch. */
async function toSwitch(page) {
  if (!(await page.$('.shell-assist-menu'))) await page.click('[data-assist-indicator]');
  await page.click('[data-assist-menu-settings]');
  await page.waitForTimeout(600);
  const h = await page.evaluateHandle(() => {
    const dlg = document.querySelector('dialog.shell-settings[open]') || document.querySelector('dialog[open]');
    if (!dlg) return null;
    const labels = [...dlg.querySelectorAll('label')].filter((n) => /AI assistants|assistants and scripts|Let assistants/i.test(n.textContent) && n.getClientRects().length);
    for (const l of labels) { const i = l.querySelector('input[type="checkbox"]') || (l.htmlFor && document.getElementById(l.htmlFor)); if (i) return i; }
    return null;
  });
  return h.asElement();
}
const statusLine = (page) => page.evaluate(() => { const s = document.querySelector('dialog[open] [data-assist-status]'); return s ? { text: s.textContent.trim(), link: s.getAttribute('data-assist-link') } : null; });
const names = (page) => page.evaluate(() => window.__wm.names());
const waitFor = async (fn, ms = 4000) => { const t = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 150)); } };

const browser = await launch();
try {
  // Without the browser feature nothing changes: a plain tab shows no AI button.
  if (APPS.includes('cadcraft')) {
    console.log('\ncadcraft, a browser without the feature');
    const { ctx, page, errors } = await open(browser, 'cadcraft', false);
    const has = await page.evaluate(() => !!(document.modelContext || navigator.modelContext));
    const L = await light(page);
    if (has) console.log('  note this Chromium has the feature itself; skipped');
    else if (await page.evaluate(() => !!document.getElementById('cc-connect-tab'))) ok(L.seen && L.state === 'off' && !L.copy, 'this account may connect an outside assistant (FX.1351 part 2), so the AI button shows, off, without the copy button', JSON.stringify(L));
    else ok(L.there && !L.seen && !L.copy, 'no AI button in a tab whose browser has no assistant of its own', JSON.stringify(L));
    ok(!errors.length, 'no page errors', errors.slice(0, 2).join(' | '));
    await ctx.close();
  }
  for (const app of APPS) {
    console.log('\n' + app);
    const t0 = Date.now();
    const { ctx, page, errors } = await open(browser, app, true);
    try {
      let L = await light(page);
      ok(L.seen && L.state === 'off' && L.via === 'browser' && !L.copy, 'AI button shown, off, no copy button', JSON.stringify(L));
      ok((await names(page)).length === 0, 'nothing is offered while the switch is off');
      const sw = await toSwitch(page);
      ok(!!sw, 'the AI button leads to the Assistants switch');
      if (!sw) continue;
      ok(!(await sw.isChecked()), 'the switch is off until the person turns it on');
      await sw.click();
      const offered = await waitFor(async () => { const n = await names(page); return n.length ? n : null; });
      ok(!!offered && offered.length > 0, 'switching on offers the tools: ' + (offered ? offered.length : 0));
      if (!offered) continue;
      const defs = await page.evaluate((ns) => ns.map((n) => ({ n, ...window.__wm.def(n) })), offered);
      const notRead = defs.filter((d) => !/\(Permission: (read|interface)\.\)/.test(d.description));
      ok(notRead.length === 0, 'only Read tools at the default level', notRead.slice(0, 3).map((d) => d.n).join(', '));
      ok(defs.every((d) => d.schema && d.annotations && d.annotations.untrustedContentHint === true), 'each tool has a schema and its hints');
      const st = await statusLine(page);
      if (st) ok(st.link === 'web' && /\d+ tools/.test(st.text) && !/Studio/.test(st.text), 'Settings says the tools are offered to the browser\'s assistant', JSON.stringify(st));
      else console.log('  note ' + app + ' has its own Assistants card (no shared status line)');
      // a call, as the browser's assistant would make it
      const info = offered.find((n) => /(^|_)info$/.test(n)) || offered.find((n) => /info|status|list/.test(n)) || offered[0];
      const r = await page.evaluate((n) => window.__wm.call(n, {}), info);
      ok(r && typeof r.text === 'string' && r.text.length > 0, 'a read tool answers (' + info + ')', JSON.stringify(r).slice(0, 160));
      L = await waitFor(async () => { const x = await light(page); return x.state === 'connected' ? x : null; }) || await light(page);
      ok(L.state === 'connected', 'the AI button shows the assistant as connected', JSON.stringify(L));
      if (SHOTS) { await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close())); await page.click('[data-assist-indicator]'); await page.waitForTimeout(200); await page.screenshot({ path: path.join(SHOTS, app + '-connected.png') }); await page.keyboard.press('Escape'); }
      // Disconnect: the person's stop
      await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
      if (!(await page.$('.shell-assist-menu'))) await page.click('[data-assist-indicator]');
      await page.click('[data-assist-menu-disconnect]');
      const gone = await waitFor(async () => ((await names(page)).length === 0 ? true : null));
      ok(gone === true, 'Disconnect takes every tool away');
      const after = await page.evaluate((n) => window.__wm.call(n, {}), info);
      ok(after && after.gone === true, 'the tool cannot be called after Disconnect');
      await page.waitForTimeout(700);
      ok((await names(page)).length === 0, 'it stays disconnected');
      L = await light(page);
      ok(L.seen && L.state === 'waiting' && /disconnected/i.test(L.title || ''), 'the AI button says it was disconnected', JSON.stringify(L));
      // off and on again: the person's way back
      const sw2 = await toSwitch(page);
      if (sw2) {
        const st2 = await statusLine(page);
        if (st2) ok(st2.link === 'web-paused', 'Settings says disconnected', JSON.stringify(st2));
        await sw2.click();
        await page.waitForTimeout(500);
        ok((await names(page)).length === 0, 'switched off: nothing offered');
        await sw2.click();
        const again = await waitFor(async () => { const n = await names(page); return n.length ? n : null; });
        ok(!!again && again.length === offered.length, 'switched on again: the same tools are offered');
        await sw2.click();   // leave it off
      }
      ok(!errors.length, 'no page errors', errors.slice(0, 2).join(' | '));
    } finally { await ctx.close(); }
    console.log('  (' + ((Date.now() - t0) / 1000).toFixed(1) + ' s)');
  }
} finally { await browser.close(); }

if (REAL) {
  console.log('\nChromium\'s own feature (' + build + ')');
  const b = await launch(['--enable-features=WebMCPTesting', '--enable-experimental-web-platform-features']);
  try {
    const { ctx, page } = await open(b, APPS[0], false);
    const found = await page.evaluate(() => ({ doc: !!document.modelContext, nav: !!navigator.modelContext, testing: !!navigator.modelContextTesting }));
    console.log('  note found ' + JSON.stringify(found));
    if (found.doc || found.nav) {
      const sw = await toSwitch(page);
      if (sw) await sw.click();
      await page.waitForTimeout(1500);
      const listed = await page.evaluate(async () => { try { const t = navigator.modelContextTesting; const l = t && t.listTools ? await t.listTools() : null; return l ? l.length : null; } catch (e) { return 'error: ' + e.message; } });
      console.log('  note the browser lists ' + listed + ' tools');
      const L = await light(page);
      ok(L.seen && L.via === 'browser', 'with the browser\'s own feature the AI button is shown', JSON.stringify(L));
      if (typeof listed === 'number') ok(listed > 0, 'the browser itself lists the tools: ' + listed);
      if (sw) await sw.click();
    }
    await ctx.close();
  } finally { await b.close(); }
}

console.log('\n' + pass + ' passed, ' + fail + ' failed, ' + ((Date.now() - started) / 1000).toFixed(0) + ' s');
process.exit(fail ? 1 : 0);
