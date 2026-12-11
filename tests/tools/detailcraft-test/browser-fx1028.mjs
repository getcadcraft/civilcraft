#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-fx1028.mjs: 0.14 FX.1028, the assistant's model_export takes path and overwrite. In the browser (no Studio folders) a path is refused with a plain
 * reason, no Save As window and no download; without a path the export downloads as before; the tool text says when a window would open.
 *   flock /var/lock/cmp-browser.lock nice -n 10 timeout 280 node tools/detailcraft-test/browser-fx1028.mjs      run as root
 */
/**
 * browser-agent-edit.mjs — the assistant's edit tools in the real app page (0.13 contributor tools): connection_get, connection_set, connection_delete, member_set, member_delete,
 * footing_add, footing_set, bolt_add, called through the page's own dispatcher (window.detailcraftControl.call, Settings › Assistants set to Edit in localStorage), each one undo step
 * "Assistant: …", bad input refused with nothing changed, and the app's own Undo (act('undo')) walking back to the start state; the changed base plate is read off the Details panel.
 *
 *   node tools/detailcraft-test/browser-agent-edit.mjs [--shots <dir>]
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const lab = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/shell-test/admin.php'), 'session'], { encoding: 'utf8' })).cookie.split('=');   // a signed-in lab session: no password login (the sign-in is throttled)
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error') { const loc = m.location() && m.location().url; problems.push('console: ' + m.text().slice(0, 300) + (loc ? ' @ ' + loc : '')); } });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
page.on('response', (r) => { if (r.status() === 429) problems.push('429 (rate limit, not the app): ' + r.url()); });
const dc = (fn, arg) => page.evaluate(fn, arg);
const shot = async (n) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, n + '.png') }); };
/** A tool call through the page's dispatcher → { err, sc, text }. */
const call = (name, args) => dc(async ([n, a]) => {
  const r = await window.detailcraftControl.call(n, a, { client: { name: 'test' }, apply: true });
  return { err: !!r.isError, sc: r.structuredContent || null, text: (r.content || []).map((c) => c.text || '').join(' ').slice(0, 400) };
}, [name, args]);
try {
  await page.context().addCookies([{ name: lab[0], value: lab.slice(1).join('='), domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
  await page.addInitScript(() => { try { localStorage.setItem('cadcraft.assistants.detailcraft', JSON.stringify({ enabled: true, groups: ['edit', 'export', 'save'] })); } catch (e) { /* none */ } });
  await page.goto(BASE + '/lab/detailcraft?space=paper', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.detailcraft && window.detailcraftControl, null, { timeout: 20000 });
  await dc(() => window.detailcraft.act('sample'));
  await page.waitForFunction(() => window.detailcraft.model.state.members.length > 5);
  const list = await dc(() => window.detailcraftControl.list ? window.detailcraftControl.list().find((t) => t.name === 'model_export') : null);
  const sch = list && list.inputSchema && list.inputSchema.properties;
  ok(sch && sch.path && sch.overwrite && sch.format, 'model_export has format, path and overwrite in its schema', sch && Object.keys(sch));
  ok(list && /Save As/.test(list.description) && /path/.test(list.description), 'the tool text says when a window would open', list && list.description.slice(0, 120));
  const r1 = await call('model_export', { format: 'bom', path: '/tmp/x/bom.csv' });
  ok(r1.err && /only in CadCraft Studio/.test(r1.text), 'a path in the browser: refused with a reason, nothing opens', r1.text);
  const r2 = await call('model_export', { format: 'bom' });
  ok(!r2.err && r2.sc && r2.sc.exported === 'bom', 'without a path the export runs as before', r2);
  const r3 = await call('model_export', { format: 'nope' });
  ok(r3.err, 'an unknown format is refused');
} catch (e) { ok(false, 'ran: ' + e.message); }
const real = problems.filter((p) => !/429|Failed to load resource/.test(p));
ok(real.length === 0, 'no console errors', real.slice(0, 3));
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
