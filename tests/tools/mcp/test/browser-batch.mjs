#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer messages. */
/**
 * browser-batch.mjs — MW.1721: the built-in `batch` tool in real /lab windows (PartCraft, BimCraft, CadCraft).
 *
 *   node tools/mcp/test/browser-batch.mjs [--app cadcraft] [--names] [--verbose]     (run as root)
 *
 * The window's handle() is what every browser-tab transport calls (the connect tab too); it is driven here by Studio stood in
 * (studio-stand-in.mjs). The connect tab's own gate (hosted-client.mjs) is run in front of the same window for its limits and
 * per-call checks. Own test admin (tools/mcp/test/admin.php up|down).
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..', '..');
const imp = (p) => import(pathToFileURL(path.join(REPO, p)).href);
const { studioStandIn } = await imp('tools/mcp/test/studio-stand-in.mjs');
const { createHostedClient } = await imp('tools/mcp/hosted-client.mjs');
const { showSetting } = await imp('tools/shell-test/show-setting.mjs');
const BASE = 'https://getcadcraft.com';
const args = process.argv.slice(2);
const opt = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : null; };
const NAMES = args.includes('--names'), VERBOSE = args.includes('--verbose');
const APPS = opt('--app') ? [opt('--app')] : ['partcraft', 'bimcraft', 'cadcraft'];

let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m + (extra !== '' ? ' — ' + JSON.stringify(extra).slice(0, 200) : '')); } else { fail++; console.log('  FAIL ' + m + (extra !== '' ? ' — ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 900) : '')); } };

const DEV = pathToFileURL(path.join(REPO, 'public_html/assets/apps/partcraft/dev/')).href;
const I = await import(DEV + 'i18n.js'); I.init({ strings: JSON.parse(fs.readFileSync(new URL('lang/en.json', DEV), 'utf8')) });
const STD = await import(DEV + 'stdparts.js'), PJ = await import(DEV + 'part.js');
const TID = STD.TEMPLATES[0].id;
const SCREW = PJ.toJSON(STD.makeTemplate(TID, STD.templateSizes(TID)[2]));

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const adminPhp = path.join(REPO, 'tools/mcp/test/admin.php');
const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'up'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'cc-batch-'));

/** Per app: what a batch of six is made of, and how the person's own undo is pressed. */
const PLAN = {
  cadcraft: { read: ['drawing_describe', {}], edit: (i) => ['command_run', { input: ['LINE', '0,' + i * 10, '100,' + i * 10, ''] }], bad: ['objects_list', { limit: 'ten' }, 'limit'], picture: ['view_screenshot', {}],
    state: () => window.cadcraft.doc.count(), },
  partcraft: { read: ['part_describe', {}], edit: (i) => ['param_set', { name: 'l', value: 60 + i * 10 }], bad: ['features_list', { wrong: 1 }, 'wrong'], picture: ['view_screenshot', {}],
    state: () => { const b = window.partcraft.regen.stats.bbox; return Math.round((b.max[1] - b.min[1]) * 1000) / 1000; } },
  bimcraft: { read: ['model_describe', {}], edit: (i) => ['levels_add', { elevations: [9000 + i * 3000] }], bad: ['walls_list', { wrong: 1 }, 'wrong'], picture: ['view_screenshot', {}],
    state: async () => JSON.stringify((await window.__ctl.call('model_describe', {})).structuredContent.levels || null) },
};

try {
  for (const app of APPS) {
    console.log('\n== ' + app);
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
    const problems = [];
    const page = await ctx.newPage();
    page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) problems.push('console: ' + m.text()); });
    page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
    page.on('response', (r) => { if (r.status() >= 400 && r.status() !== 429 && !/\/host\.json$/.test(r.url())) problems.push('http ' + r.status() + ' ' + r.url()); });
    const S = await studioStandIn(page, { app, folder: TMP, desktop: false });
    await page.addInitScript(() => performance.setResourceTimingBufferSize(20000));
    await page.goto(BASE + '/admin/login', { waitUntil: 'domcontentloaded' });
    await page.fill('input[name="email"]', admin.email);
    await page.fill('input[name="password"]', admin.password);
    await Promise.all([page.waitForNavigation(), page.click('form button[type="submit"]')]);
    await page.goto(BASE + '/lab/' + app + '?space=paper', { waitUntil: 'domcontentloaded', timeout: 90000 });
    // BimCraft's Settings dialog is not driven here: its switch is written where Settings keeps it
    await page.evaluate((a) => { try { if (a === 'bimcraft') localStorage.setItem('cadcraft.assistants.' + a, JSON.stringify({ enabled: true, groups: ['read', 'edit'] })); else localStorage.removeItem('cadcraft.assistants.' + a); } catch { /* fine */ } }, app);
    await page.reload({ waitUntil: 'load', timeout: 90000 });
    if (app !== 'bimcraft') await page.waitForFunction((a) => !!window[a], app, { timeout: 90000 });
    else { await page.waitForSelector('[data-settings-open]', { timeout: 90000 }); await page.waitForTimeout(8000); }   // BimCraft has no window.bimcraft: give it time to mount its tools
    if (app === 'partcraft') {
      await page.evaluate(() => window.partcraft.ready);
      await page.evaluate((t) => window.partcraft.openText(t, 'screw.partcraft.json'), SCREW);
      await page.waitForFunction(() => window.partcraft.part.features.length === 4 && !!window.partcraft.regen?.mesh, null, { timeout: 30000 });
    }
    if (app === 'bimcraft') {
      await page.setInputFiles('[data-file]', '/var/www/CADCRAFT/testfiles/samples/Ifc4_SampleHouse.ifc');
      await page.waitForFunction(() => /^Opened /.test(document.querySelector('[data-status]')?.textContent || ''), null, { timeout: 90000 });
    }
    // Settings › Assistants, as a person turns it on
    const flip = async (sels) => {
      await page.click('[data-settings-open]');
      await page.waitForSelector('[data-app-settings][open]');
      const tab = await page.$('[data-app-settings] [role="tab"]');
      if (tab) await tab.click();
      await showSetting(page, '[data-assist-on]');
      for (const sel of sels) await page.click(sel);
      await page.waitForTimeout(400);
      await page.keyboard.press('Escape');
    };
    if (app !== 'bimcraft') await flip(['[data-assist-on]', '[data-assist-group="edit"]']);
    // the window's own control (the same module instance the app loaded)
    await page.evaluate(async (a) => {
      const url = performance.getEntriesByType('resource').map((e) => e.name).find((n) => /\/host\.js(\?|$)/.test(n) && n.includes('/' + a + '/'));
      window.__ctl = (await import(url)).getHost({ app: a }).control;
    }, app);

    if (app === 'bimcraft') { await page.evaluate(() => window.__ctl.configure({ enabled: true, groups: ['read', 'edit'] })); await page.waitForTimeout(1500); }
    const la = await S.rpc('tools/list', {});
    if (!la.result) console.log(JSON.stringify(la), await page.evaluate(() => [window.__ctl.enabled, window.__ctl.groups, localStorage.getItem('cadcraft.assistants.bimcraft')]));
    const listed = la.result.tools;
    if (NAMES) { console.log(listed.map((t) => t.name + ':' + t._meta['com.getcadcraft/tool'].group).join(' ')); await ctx.close(); continue; }
    const batch = (calls, extra = {}) => S.call('batch', { calls, ...extra });
    const sc = (r) => (r && r.structuredContent) || {};
    ok(listed.some((t) => t.name === 'batch'), 'tools/list shows batch', listed.length);
    let r = await batch(Array.from({ length: 50 }, () => ({ name: 'app_info' })));
    ok(!r.isError && sc(r).done === 50 && sc(r).results.every((x, i) => x.index === i && x.result.app === app), '50 read calls: 50 results in order', [sc(r).done, sc(r).failed]);
    r = await batch(Array.from({ length: 51 }, () => ({ name: 'app_info' })));
    ok(r.isError && /at most 50/.test(r.content[0].text), '51 calls refused', r.content[0].text);
    r = await batch([{ name: 'batch', arguments: { calls: [{ name: 'app_info' }] } }, { name: 'app_info' }]);
    ok(!sc(r).results[0].ok && /another batch/.test(sc(r).results[0].error.message) && sc(r).results[1].ok, 'a batch inside a batch is refused', sc(r).results);

    const P = PLAN[app];
    if (P.edit) {
      const state = () => page.evaluate(P.state);
      const s0 = await state();
      const logged = await page.evaluate(() => window.__ctl.log.length);
      const [e1n, e1a] = P.edit(1), [e2n, e2a] = P.edit(2);
      r = await batch([{ name: P.read[0], arguments: P.read[1] }, { name: e1n, arguments: e1a }, { name: P.bad[0], arguments: P.bad[1] }, { name: 'no_such_tool' }, { name: P.picture[0], arguments: P.picture[1] }, { name: e2n, arguments: e2a }]);
      const res = sc(r).results || [];
      ok(sc(r).done === 4 && sc(r).failed === 2 && res.map((x) => x.ok).join() === 'true,true,false,false,true,true', 'mixed batch of six: four ok, two errors', res);
      ok(res[2] && JSON.stringify(res[2].error).includes(P.bad[2]) && res[3] && /no_such_tool/.test(res[3].error.message), 'the errors name the field and the unknown tool', [res[2] && res[2].error.message, res[3] && res[3].error.message]);
      ok(r.content.filter((c) => c.type === 'image').length === 1, 'the picture came with the answer');
      const lines = await page.evaluate((n) => window.__ctl.log.slice(n).map((e) => e.tool), logged);
      ok(lines.length === 6 && !lines.includes('batch'), 'the activity list shows six lines', lines);
      const s2 = await state();
      ok(s2 !== s0, 'the model holds both edits', [s0, s2]);
      let u = await batch([{ name: 'undo' }]);
      const s1 = await state();
      ok(sc(u).done === 1 && s1 !== s2 && s1 !== s0, 'undo once removes the second edit only', [sc(u), s1]);
      u = await batch([{ name: 'undo' }]);
      ok(sc(u).done === 1 && (await state()) === s0, 'undo again removes the first', [s0, await state()]);

      r = await batch([{ name: e1n, arguments: e1a }, { name: P.bad[0], arguments: P.bad[1] }, { name: e2n, arguments: e2a }, { name: 'app_info' }], { stopOnError: true });
      ok(sc(r).done === 1 && sc(r).failed === 1 && sc(r).notRun === 2 && sc(r).results[3].notRun === true, 'stopOnError ends at the bad argument', sc(r));
      await batch([{ name: 'undo' }]);

      // cancel after the third of ten slow edits (a slow tool added for this check)
      const c = await page.evaluate(async () => {
        let ran = 0;
        const off = window.__ctl.tool({ name: 'slow_probe', group: 'edit', title: 'Slow', description: 'Waits a moment (test only).', run: async () => { await new Promise((q) => setTimeout(q, 300)); ran++; if (ran === 3) window.__ctl.handle({ jsonrpc: '2.0', method: 'notifications/cancelled', params: { requestId: 77 } }, 'cx'); return { ran }; } });
        const a = await window.__ctl.handle({ jsonrpc: '2.0', id: 77, method: 'tools/call', params: { name: 'batch', arguments: { calls: Array.from({ length: 10 }, () => ({ name: 'slow_probe' })) } } }, 'cx');
        const after = await window.__ctl.handle({ jsonrpc: '2.0', id: 78, method: 'tools/call', params: { name: 'app_info', arguments: {} } }, 'cx');
        off();
        return { s: a && a.result && a.result.structuredContent, ran, usable: !!(after && after.result && !after.result.isError), acting: window.__ctl.acting };
      });
      ok(c.s && c.s.done === 3 && c.s.notRun === 7 && c.ran === 3 && c.usable && c.acting === null, 'cancel after the third of ten: three done, seven not run, app usable', c);
    }

    // pictures past the limit: the calls run, the oversize results say to ask alone
    r = await batch(Array.from({ length: 14 }, () => ({ name: P.picture[0], arguments: P.picture[1] })));
    const over = (sc(r).results || []).filter((x) => !x.ok);
    ok(over.length >= 2 && over.every((x) => x.ran === true && x.error.code === 'result_too_large' && /alone/.test(x.error.message)) && r.content.filter((c) => c.type === 'image').length <= 12, '14 pictures: at most 12 carried, the rest ran and say to ask alone', [over.length, over[0]]);

    // the connect tab's gate in front of the same window: its levels, its limits, its question before a save or export
    const asked = [];
    let levels = ['read'];
    const hc = createHostedClient({ site: 'x', deviceToken: () => 'x', hub: () => ({ url: 'tab', token: 'tab' }), cap: () => ({ on: true, levels, askForSaveExport: true }), confirm: async (q) => { asked.push(q.level); return false; }, home: '',
      doFetch: async (_u, init) => { const m = JSON.parse(init.body); const a = await S.rpc(m.method, m.params); return { ok: true, status: 200, json: async () => ({ ...a, id: m.id }) }; } });
    let n = 0;
    const viaTab = (calls) => hc.handleReq({ id: 'h' + ++n, client: { name: 'outside' }, levels, msg: { jsonrpc: '2.0', id: n, method: 'tools/call', params: { name: 'batch', arguments: { calls } } } });
    const editTool = P.edit ? P.edit(3) : [listed.find((t) => t._meta['com.getcadcraft/tool'].group === 'edit').name, {}];
    let a = await viaTab([{ name: editTool[0], arguments: editTool[1] }, { name: 'app_info' }, { name: editTool[0], arguments: editTool[1] }]);
    let q = a.result.structuredContent;
    ok(q.done === 1 && q.results[0].error.code === 'permission_needed' && q.results[2].error.code === 'permission_needed' && q.results[1].ok, 'a Read sign-in: the edits are refused one by one, the read answers', q.results.map((x) => x.ok || x.error.code));
    a = await viaTab(Array.from({ length: 4 }, () => ({ name: P.picture[0], arguments: P.picture[1] })));
    ok(Buffer.byteLength(JSON.stringify(a)) <= 64 * 1024 && a.result.structuredContent.results.length === 4, 'the connect tab keeps a batch of pictures under the relay\'s 64 KB', Buffer.byteLength(JSON.stringify(a)));
    // Read only in the window itself
    if (app !== 'bimcraft') await flip(['[data-assist-group="edit"]']);
    else await page.evaluate(() => window.__ctl.configure({ groups: ['read'] }));
    r = await batch([{ name: editTool[0], arguments: editTool[1] }, { name: 'app_info' }]);
    ok(sc(r).results[0].error.code === 'permission_needed' && sc(r).results[1].ok, 'Read only in Settings: the edit is refused, the read answers', sc(r).results);
    ok(!problems.length, 'no console errors', problems.slice(0, 5));
    await ctx.close();
  }
} catch (e) {
  fail++; console.log('  FAIL ' + (e && e.stack || e));
} finally {
  await browser.close();
  try { execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'down']); } catch { /* fine */ }
  fs.rmSync(TMP, { recursive: true, force: true });
}
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
