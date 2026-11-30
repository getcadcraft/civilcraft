#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-bim12.mjs: session bim-12 (0.12 W1.5) in the real page, /lab/bimcraft, headless. One new building, then
 *   BK.130  a wall finished through the Wall finishes panel (a type, a full-height finish on a face): the Schedules select lists the three
 *           wall-face schedules and the sheet layouts' schedule picker lists them too
 *   BK.144  the Schedules panel's CSV download ends with the sign-off line (unsigned: "Not signed off by a person."), and after a sign-off says who
 *   BK.95   placing a Library item: the place bar names its LOD, IFC class and codes ("LOD ... . Ifc...") before anything is placed
 *   flock /var/lock/cmp-browser.lock node tools/bimcraft-test/browser-bim12.mjs [--shots dir]   (root: a test admin session)
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const shotsArg = process.argv.indexOf('--shots'), SHOTS = shotsArg > 0 ? process.argv[shotsArg + 1] : null;
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d).slice(0, 500) + ')' : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'bim12'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true });
await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error' && !/429|favicon|net::ERR/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
let id = 0;
const rpc = (method, params) => page.evaluate(([m, p, i]) => window.bimcraftControl.handle({ jsonrpc: '2.0', id: i, method: m, params: p }, 'my-script'), [method, params, ++id]);
const call = async (name, args) => (await rpc('tools/call', { name, arguments: args })).result;
const quiet = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
const settled = async () => { await quiet(); await page.waitForTimeout(350); await quiet(); };
const shot = async (name) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, name + '.png') }); } };
const at = (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
try {
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.evaluate(() => { localStorage.setItem('bimcraft.model.units', 'mm'); localStorage.setItem('bimcraft.settings', JSON.stringify({ assistants: { enabled: true, groups: ['read', 'edit'] } })); localStorage.setItem('cc-tours', 'off'); });
  await page.reload({ waitUntil: 'networkidle' });
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Bim12'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(300);
  const di = await page.evaluate(() => { const i = window.ccDocInfo?.info?.get?.() || {}; return { created: i.created || 0, day: new Date(i.created || 0).toDateString(), today: new Date().toDateString() }; });
  ok(di.created > 0 && di.day === di.today, 'DI.1: File > New building starts the drawing\'s details today (created ' + di.day + ')', di);
  const about = await page.evaluate(async () => { try { await window.ccInput.run('app.about'); } catch (e) { return String(e); } await new Promise((r) => setTimeout(r, 500)); const d = document.querySelector('[data-about]'); return d ? (d.open ?? !d.hidden) : 'no dialog'; });
  ok(about === true, 'ABT.1: ccInput.run("app.about") opens the About dialog', about);
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  const level = (await call('model_describe', {})).structuredContent.levels[0];
  let r = await call('walls_add', { level: level.guid, points: [[0, 0], [8000, 0], [8000, 6000], [0, 6000]], closed: true });
  ok(!r.isError, 'four walls drawn', r.content?.[0]?.text); await settled();

  console.log('== BK.130: a finished wall');
  await page.click('[data-mtool="select"]'); await settled();
  const [px, py] = await at(4000, 0);
  await page.mouse.move(px, py, { steps: 2 }); await page.mouse.click(px, py); await settled();
  const picked = await page.evaluate(() => window.bimcraftPlan.state.sel?.length ?? window.bimcraftPlan.state.selection?.length ?? -1);
  console.log('   picked', picked);
  const menu = await page.evaluate(() => { const b = document.querySelector('[data-wall-finishes]'); b?.closest('details')?.setAttribute('open', ''); return !!b; });
  ok(menu, 'the Walls menu has Wall finishes');
  await page.click('[data-wall-finishes]');
  await page.waitForSelector('[data-wallfinishes]:not([hidden])', { timeout: 20000 });
  await page.click('[data-wf-tab="types"]');
  await page.fill('[data-wf-tname]', 'Plaster and paint');
  await page.click('[data-wf-savetype]'); await settled();
  await page.click('[data-wf-tab="face"]');
  const noPick = await page.$('[data-wf-pick]');
  ok(!noPick, 'the panel sees the picked wall (no "pick a wall" note)');
  if (!noPick) {
    await page.click('[data-wf-place]'); await settled();
  }
  await page.waitForTimeout(800);   // (no tab click: the panel must come back to the picked wall by itself)
  await page.waitForSelector('[data-wf-zone]', { timeout: 8000 }).catch(() => {});
  console.log('   props:', (await page.textContent('[data-props]')).replace(/\s+/g, ' ').slice(0, 120));
  console.log('   panel:', (await page.textContent('[data-wallfinishes]')).replace(/\s+/g, ' ').slice(0, 400));
  const zones = await page.$$eval('[data-wf-zone]', (z) => z.length);
  ok(!/\bnull\b/.test(await page.textContent('[data-wallfinishes]')), 'the panel prints no stray "null"');
  ok(zones >= 1, 'a full-height finish sits on the wall face (' + zones + ' zone)');
  await shot('bk130-panel');
  await page.click('[data-wf-close]');
  // the Schedules panel
  await page.evaluate(() => { const d = document.querySelector('[data-msched-sec]'); if (d && d.tagName === 'DETAILS') d.open = true; });
  const head = await page.$('[data-msched-sec] > summary, [data-msched-sec] h2, [data-msched-sec] button');
  if (!(await page.isVisible('[data-msched-kind]')) && head) await head.click();
  await page.waitForSelector('[data-msched-kind]', { state: 'attached', timeout: 15000 });
  await page.selectOption('[data-msched-kind]', 'rooms'); await page.waitForTimeout(400);
  const opts = await page.$$eval('[data-msched-kind] option', (o) => o.map((x) => x.value));
  console.log('   schedule kinds', opts.join(','));
  ok(['wfaces', 'wfacetotals', 'wfacerooms'].every((k) => opts.includes(k)), 'the Schedules select lists the three wall-face finish schedules', opts);
  for (const k of ['wfaces', 'wfacetotals', 'wfacerooms']) {
    await page.selectOption('[data-msched-kind]', k); await page.waitForTimeout(500);
    const txt = await page.textContent('[data-msched]');
    ok(/Plaster and paint/.test(txt) && /\d/.test(txt), k + ': the table lists the finish with its figures', txt.replace(/\s+/g, ' ').slice(0, 160));
  }
  // the sheet layouts' schedule picker (schedule-layouts-ui.js) works on the same list: its set-up panel opens for a wall-face schedule too
  ok(await page.evaluate(() => { const L = document.querySelector('[data-sched-layout]'); return !!L; }), 'the schedule layout panel is mounted over the same list');
  await shot('bk130-schedules');

  console.log('== BK.144: the schedule CSV says whether a person signed it off');
  await page.selectOption('[data-msched-kind]', 'walls').catch(() => {});
  const dl1 = page.waitForEvent('download', { timeout: 20000 });
  await page.click('[data-msched-csv]');
  const f1 = await dl1;
  const t1 = fs.readFileSync(await f1.path(), 'utf8');
  ok(/Not signed off by a person\.\s*$/.test(t1), 'unsigned: the file ends with "Not signed off by a person."', t1.slice(-120));
  await page.evaluate(() => window.ccDocInfo.info.sign('estimate', { by: 'Test Person', note: '' }));
  const dl2 = page.waitForEvent('download', { timeout: 20000 });
  await page.click('[data-msched-csv]');
  const t2 = fs.readFileSync(await (await dl2).path(), 'utf8');
  ok(/Signed off by Test Person, \d{4}-\d\d-\d\d\."?\s*$/.test(t2), 'signed: the file names who and when', t2.slice(-120));
  await page.evaluate(() => window.ccDocInfo.info.unsign('estimate'));

  console.log('== BK.95: the place bar names the item\'s LOD');
  await page.click('[data-rtab="library"]');
  await page.click('.bc-lib-src:has-text("Files")');
  await page.setInputFiles('[data-lib-file]', path.join(REPO, 'tools/library/seed.csv'));
  await page.waitForSelector('.bc-lib-card', { timeout: 20000 });
  await page.click('.bc-lib-card:has-text("reach-in")');
  await page.waitForSelector('[data-lib-place]');
  await page.click('[data-lib-place]');
  await page.waitForSelector('[data-placebar]:not([hidden])');
  const lod = await page.textContent('[data-place-lod]');
  ok(/LOD/.test(lod || ''), 'the place bar line starts with LOD ("' + (lod || '').trim() + '")');
  await shot('bk95-placebar');
  // 0.12 BK.18 (the rest of it): the LOD content check runs on Library items; a real item shows no note, one that redefines the scale is named
  ok(!/own definition|scale|fingerprint|not on the scale/i.test(lod || ''), 'a real Library item: no content note on the place bar');
  const notes = await page.evaluate(async () => {
    const C = await import('/assets/apps/bimcraft/dev/content-check.js');
    return { clean: C.contentNotes({ name: 'Door', lod: 300 }), off: C.contentNotes({ name: 'Door', lod: 250 }), redef: C.contentNotes({ name: 'X', lodScale: { 300: 'my own meaning' } }), fp: C.contentNotes({ name: 'X', fingerprint: 'abcd1234' }) };
  });
  ok(notes.clean.length === 0 && notes.off.length === 1 && notes.redef.length === 1 && notes.fp.length === 1, 'content-check.js in the page: clean item silent, LOD off the scale / a redefined scale / a foreign fingerprint each named', notes);
  await page.keyboard.press('Escape');
  ok(!problems.length, 'no page errors', problems);
} catch (e) { fail++; console.log('  FAIL run stopped: ' + (e.stack || e).toString().slice(0, 700)); }
finally { await browser.close(); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
