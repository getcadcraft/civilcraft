/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-site-progress.mjs: MW.510, progress marked on site against the 4D schedule, and the baseline, on the real /lab page.
 * Run as root: node tools/bimcraft-test/browser-site-progress.mjs [--shots <dir>] [--phone-only]   (heavy browser runs: tools/gpu-remote/run.sh --lab)
 * Cases of the brief: 1 mark and undo/redo, 2 As recorded and Difference, 3 ahead, 4 baseline and shift, 5 CSV and the file reload (marks, baseline).
 * Phone (MW.766): a 390 x 844 touch page and the desktop page in one live session (the local session server of tools/live-test, needs its built binary).
 * On ws11a: tools/gpu-remote/run.sh --session mw766 --lab -- tools/bimcraft-test/browser-site-progress.mjs (Windows Chrome; the Linux session server runs through wsl.exe).
 */
// gpu-with: fixtures/showcase/bimcraft-house.ifc tools/live-test/server/target/release/live-server
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { spawn } from 'node:child_process';
import { openLab, REPO, BASE, M } from './bk-page.mjs';
import * as gpu from '../gpu-remote/browser.mjs';

const HOUSE = path.join(REPO, 'fixtures/showcase/bimcraft-house.ifc');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'bim-site-'));
// the workstation's Chrome stops a public page from reaching a server on 127.0.0.1: off for this test's browser, which needs the session server
const ws = gpu.remote ? { launch: () => gpu.launch({ args: ['--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests'] }), labCookie: gpu.labCookie } : null;
const L = await openLab({ tag: 'bimsite', units: 'mm', viewport: { width: 1600, height: 1200 }, launcher: ws });
const { page, ok } = L;
const SHOTS = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : null;
if (process.argv.includes('--stacks')) page.on('pageerror', (e) => console.log('  STACK ' + String(e.stack).slice(0, 1200)));
const noOffer = () => page.evaluate(() => document.querySelector('.nh-offer [data-k="no"]')?.click());
const download = async (fn) => { await noOffer(); const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 90000 }), fn()]); const f = path.join(TMP, dl.suggestedFilename()); await dl.saveAs(f); return { name: dl.suggestedFilename(), file: f }; };
const iso = (off) => new Date(Date.now() + off * 86400000).toISOString().slice(0, 10);
const csvOf = (names, fin1) => 'Task,Start,Finish,Field,Value\r\n' + names.map((n, i) => (i === 0 ? `${n},${iso(-20)},${iso(fin1)},Storey,${n}` : `${n},${iso(30)},${iso(40)},Storey,${n}`)).join('\r\n') + '\r\n';
const fd = () => page.evaluate(() => { const d = document.querySelector('[data-4d-details]'); if (d && !d.open) d.open = true; });
const sumOf = () => page.evaluate(() => { const e = document.querySelector('[data-4d-recorded-sum]'); return e ? { behind: Number(e.dataset.behind), ahead: Number(e.dataset.ahead), text: e.textContent } : null; });
const diffRows = () => page.evaluate(() => [...document.querySelectorAll('[data-4d-diff-task]')].map((li) => ({ name: li.getAttribute('data-4d-diff-task'), flag: li.dataset.flag, days: Number(li.dataset.days) })));
const setShow = async (v) => { await page.selectOption('[data-4d-show]', v); await page.waitForTimeout(300); };

/** Join this page to the session server: the app's own live adapter, as joinFromPage wires it (live.js). */
const goLive = (p, url, name, extra) => p.evaluate(async ([u, n, x, lm, cm]) => {
  const [Lv, C] = await Promise.all([import(lm), import(cm)]);
  let on;
  const adapter = Lv.createLiveAdapter({ host: { live: { on: (f) => { on = f; return () => {}; } } } });
  const c = new C.LiveClient({ transport: C.webSocketTransport(u), adapter, name: n, device: 'test', secure: false, ...x });
  on(c); c.connect(); window.__live = c;
}, [url, name, extra, M('live.js'), M('live-client.js')]);
const liveStatus = (p) => p.waitForFunction(() => window.__live?.status === 'live', null, { timeout: 90000 });
const marksOf = (p) => p.evaluate(() => [...window.bimcraftSite.marks().values()].map((m) => m.state));

async function phoneCase() {
  const BIN = path.join(REPO, 'tools/live-test/server/target/release/live-server'), TOKEN = 'site-' + Date.now().toString(36);
  const args = ['--bind', '127.0.0.1:0', '--app', 'bimcraft', '--token', TOKEN, '--plain', '--auto-approve'];
  // on the workstation this is Windows Node: the server is a Linux binary, so WSL runs it (Windows reaches its 127.0.0.1)
  const wslBin = BIN.replace(/\\/g, '/').replace(/^([A-Za-z]):/, (_, d) => '/mnt/' + d.toLowerCase());
  const srv = process.platform === 'win32' ? spawn('wsl.exe', ['-e', wslBin, ...args], { stdio: ['pipe', 'pipe', 'inherit'] }) : spawn(BIN, args, { stdio: ['pipe', 'pipe', 'inherit'] });
  let phoneCtx = null;
  try {
    const url = 'ws://' + JSON.parse(await new Promise((r) => readline.createInterface({ input: srv.stdout }).once('line', r))).addr + '/live';
    // WSL's relay to Windows shows the port a moment after the server has printed it: wait until a connection gets through
    const port = Number(new URL(url).port);
    let up = false;
    for (let i = 0; i < 60 && !up; i++) {
      up = await new Promise((r) => { const s = net.connect({ host: '127.0.0.1', port }, () => { s.destroy(); r(true); }); s.on('error', () => r(false)); });
      if (!up) await new Promise((r) => setTimeout(r, 500));
    }
    console.log('  session server ' + (up ? 'reachable' : 'NOT reachable') + ' on port ' + port);
    await page.reload({ waitUntil: 'networkidle' });
    await page.setInputFiles('[data-file]', HOUSE);
    await L.waitStatus(/^Opened /, 120000);
    await goLive(page, url, 'Desk Dana', { role: 'host', token: TOKEN });
    await liveStatus(page);
    phoneCtx = await L.ctx.browser().newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
    await phoneCtx.addCookies(await L.ctx.cookies());
    const ph = await phoneCtx.newPage(), errs = [];
    ph.on('pageerror', (e) => errs.push(e.message));
    await ph.goto(BASE + '/lab/bimcraft', { waitUntil: 'networkidle', timeout: 90000 });
    await goLive(ph, url, 'Phone Pia', {});
    await liveStatus(ph);
    const diag = async (what) => { console.log('  STATE ' + what + ': ' + JSON.stringify(await ph.evaluate(() => ({ site: typeof window.bimcraftSite, ed: !!window.bimcraftRes?.api?.ed?.(), plan: window.bimcraftPlan?.state?.data?.walls?.length ?? null, toggle: document.querySelector('[data-model-toggle]')?.getAttribute('aria-pressed') ?? null, status: document.querySelector('[data-status]')?.textContent, live: window.__live?.status })))); if (SHOTS) await ph.screenshot({ path: path.join(SHOTS, 'phone-' + what + '.png') }); };
    await ph.waitForFunction(() => typeof window.bimcraftSite === 'object' && window.bimcraftRes?.api?.ed?.(), null, { timeout: 120000 }).catch(() => {});
    await ph.waitForTimeout(2000);
    await diag('00-joined');
    /** Tap a command the way a person does: the menu's title when it is in a closed menu, then the entry. */
    const tapCmd = async (sel) => {
      const via = await ph.evaluate((q) => {
        document.querySelectorAll('[data-t-sum], [data-t-item]').forEach((e) => { e.removeAttribute('data-t-sum'); e.removeAttribute('data-t-item'); });
        const vis = (e) => { const r = e.getBoundingClientRect(); return e.checkVisibility({ visibilityProperty: true }) && r.width > 0 && r.right > 0 && r.left < innerWidth; };
        const all = [...document.querySelectorAll(q)];
        const direct = all.find(vis);
        if (direct) { direct.setAttribute('data-t-item', ''); return { menu: null }; }
        for (const it of all) { const s = it.closest('details')?.querySelector(':scope > summary'); if (s && vis(s)) { s.setAttribute('data-t-sum', ''); it.setAttribute('data-t-item', ''); return { menu: s.textContent.trim() || s.getAttribute('aria-label') }; } }
        return { none: [...document.querySelectorAll('summary')].filter(vis).map((s) => (s.textContent.trim() || s.getAttribute('aria-label') || '').slice(0, 30)), items: all.length };
      }, sel);
      if (via.none) return via;
      try {
        if (via.menu !== null) await ph.tap('[data-t-sum]', { timeout: 10000 });
        await ph.tap('[data-t-item]', { timeout: 10000 });
      } catch (e) { return { none: [String(e.message).slice(0, 200)], via }; }
      return via;
    };
    await ph.evaluate(() => document.querySelector('.nh-offer [data-k="no"]')?.click());   // the first-visit tour offer lies over the bottom of the screen
    // the phone has no menu bar: the bottom bar's Tools button opens the toolbar, a row that scrolls sideways, and Site progress is a button in it (tapped; Playwright scrolls the row to it)
    let via;
    try {
      const tb = ph.locator('[data-phone-tools]');
      if ((await tb.getAttribute('aria-pressed')) !== 'true') await tb.tap({ timeout: 10000 });
      await ph.waitForTimeout(500);
      await ph.locator('[data-tb-site]').tap({ timeout: 10000 });
      via = { menu: 'bottom bar Tools tab, then the Site progress button' };
    } catch (e) { via = { none: [String(e.message).slice(0, 200)] }; }
    console.log('  phone menu: ' + JSON.stringify(via));
    await ph.waitForTimeout(500);
    ok(!via.none && await ph.locator('.bc-site-card').count() === 1, 'phone 1: Site progress opens from the menu', JSON.stringify(via));
    if (!(await ph.locator('.bc-site-card').count())) await ph.evaluate(() => document.querySelector('[data-site-open]').click());
    await ph.waitForSelector('.bc-site-card [data-site-set="done"]');
    await ph.waitForFunction(() => window.bimcraftPlan?.state?.data?.walls?.length > 0, null, { timeout: 60000 }).catch(() => {});
    await ph.waitForTimeout(2000);
    await diag('01-open');
    const box = await ph.evaluate(() => { const c = document.querySelector('.bc-site-card').getBoundingClientRect(), v = window.bimcraftPlan.view.canvas.getBoundingClientRect(); return { top: c.top, bottom: c.bottom, w: c.width, planTop: v.top, planBottom: v.bottom }; });
    ok(844 - box.bottom >= -1 && 844 - box.bottom <= 8 && box.w >= 374 && box.top > 844 * 0.5 && box.top - box.planTop > 200, 'phone 1: the card sits at the bottom and the plan stays above it', JSON.stringify(box));
    // nothing floating (the help button, a tour offer) lies over the state buttons
    const covered = await ph.evaluate(() => [...document.querySelectorAll('[data-site-set]')].flatMap((b) => { const r = b.getBoundingClientRect(); return [[0.1, 0.15], [0.9, 0.15], [0.5, 0.5], [0.9, 0.85]].map(([fx, fy]) => document.elementFromPoint(r.left + r.width * fx, r.top + r.height * fy)).filter((e) => e && !b.contains(e) && !e.closest('.bc-site-card')).map((e) => b.dataset.siteSet + ': ' + (e.className || e.tagName)); }));
    ok(!covered.length, 'phone 1: nothing lies over the three state buttons', covered.join(' | '));
    if (SHOTS) await ph.screenshot({ path: path.join(SHOTS, 'phone-01-card.png') });
    // two walls: points on their lines that the plan itself picks, above the card
    const pts = await ph.evaluate((top) => {
      const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), kb = window.bimcraftRes.api.kb(), out = [];
      for (const w of window.bimcraftPlan.state.data.walls) {
        for (const f of [0.5, 0.3, 0.7, 0.15, 0.85]) {
          const s = pv.toScreen([w.a[0] + (w.b[0] - w.a[0]) * f, w.a[1] + (w.b[1] - w.a[1]) * f]), x = r.left + s.x, y = r.top + s.y;
          if (y > r.top + 60 && y < top - 20 && x > 20 && x < 370 && document.elementFromPoint(x, y) === pv.canvas && pv.hit(x, y) === kb + w.id) { out.push([x, y]); break; }
        }
        if (out.length === 2) break;
      }
      return out;
    }, box.top);
    ok(pts.length === 2, 'phone 2: two walls can be reached above the card', JSON.stringify(pts));
    const count = () => ph.evaluate(() => Number(document.querySelector('[data-site-picked]').dataset.count));
    await ph.touchscreen.tap(...pts[0]); await ph.waitForTimeout(600);
    ok(await count() === 1, 'phone 2: a tap adds a wall', await count());
    await ph.touchscreen.tap(...pts[1]); await ph.waitForTimeout(600);
    ok(await count() === 2, 'phone 2: a second tap adds the other: the card counts 2', await count());
    await ph.touchscreen.tap(...pts[1]); await ph.waitForTimeout(600);
    ok(await count() === 1, 'phone 2: tapping it again drops it', await count());
    await ph.touchscreen.tap(...pts[1]); await ph.waitForTimeout(600);
    await ph.evaluate(() => document.querySelector('.nh-offer [data-k="no"]')?.click());
    await ph.tap('[data-site-set="done"]');
    await ph.waitForFunction(() => window.bimcraftSite.marks().size === 2, null, { timeout: 30000 }).catch(() => {});
    await ph.waitForTimeout(1000);
    ok((await marksOf(ph)).join() === 'done,done' && await count() === 2, 'phone 2: Done marks both (the card still counts 2)', [await marksOf(ph), await count(), await ph.textContent('.bc-site-card')]);
    if (SHOTS) await ph.screenshot({ path: path.join(SHOTS, 'phone-02-done.png') });
    const fills = (p2) => p2.evaluate(() => { const lg = window.bimcraftPlan?.view?.lookOf?.(); return lg?.look === 'site' ? [...lg.colorOf.values()] : []; });
    ok((await fills(ph)).join() === '#5cb874,#5cb874', 'phone 2: both walls take the Done color in the plan', await fills(ph));
    await page.waitForFunction(() => window.bimcraftSite.marks().size === 2, null, { timeout: 60000 }).catch(() => {});
    const seen = await page.evaluate(() => { window.bimcraftSite.marks(); const keys = [...window.bimcraftSite.marks().keys()]; window.bimcraftVis.pick([keys[0]]); return { n: keys.length, props: '' }; });
    await page.waitForTimeout(1500);
    const props = await page.evaluate(async ([mw, mm]) => {
      const [W, Mo] = await Promise.all([import(mw), import(mm)]);
      const ed = window.bimcraftRes.api.ed(), w = new W.ModelWriter(ed.W, ed.api, ed.mid);
      return Mo.readSiteProgress(w).map((x) => x.record.by).join();
    }, [M('model-write.js'), M('site-progress-model.js')]);
    const by = props.split(',');
    ok(seen.n === 2 && by.length === 2 && by[0] !== '' && by[0] === by[1], 'phone 3: the desktop has both marks, each carrying the name of the person who made them (the account name here: the live name is the fallback)', [seen.n, props]);
    await page.evaluate(() => { if (document.querySelector('[data-model-toggle]')?.getAttribute('aria-pressed') !== 'true') document.querySelector('[data-model-toggle]')?.click(); });
    await page.waitForTimeout(2500);
    await page.evaluate(() => window.bimcraftSite.open());
    await page.waitForTimeout(800);
    ok((await fills(page)).join() === '#5cb874,#5cb874', 'phone 3: the desktop plan shows the same color', await fills(page));
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'phone-03-desktop.png') });
    // one Undo on the phone
    await ph.evaluate(() => document.querySelector('[data-undo]').click());   // Undo sits in the Changes panel, not in the toolbar; reaching that panel by touch is not what this row asks
    await ph.waitForFunction(() => window.bimcraftSite.marks().size === 0, null, { timeout: 30000 }).catch(() => {});
    await page.waitForFunction(() => window.bimcraftSite.marks().size === 0, null, { timeout: 30000 }).catch(() => {});
    ok(await ph.evaluate(() => window.bimcraftSite.marks().size) === 0 && await page.evaluate(() => window.bimcraftSite.marks().size) === 0, 'phone 3: one Undo on the phone takes both marks off for both');
    // 4: desktop width, the panel as before
    await page.evaluate(() => window.bimcraftSite.open());
    ok(await page.locator('[data-site] [data-site-state]').count() === 1 && await page.locator('[data-site] [data-site-on]').count() === 1 && await page.locator('[data-site].bc-site-card').count() === 0, 'phone 4: at desktop width the panel is as before');
    ok(!errs.length, 'phone: no page errors', errs.slice(0, 3).join(' | '));
  } finally { if (phoneCtx) await phoneCtx.close(); srv.stdin.end(); srv.kill(); }
}

try {
  if (!process.argv.includes('--phone-only')) {
  await page.setInputFiles('[data-file]', HOUSE);
  await L.waitStatus(/^Opened /, 120000);
  await page.waitForFunction(() => typeof window.bimcraftSite === 'object' && typeof window.bimcraftFourD === 'object', null, { timeout: 60000 });
  await fd();
  await page.waitForSelector('[data-4d-template]');
  const tpl = await download(() => page.click('[data-4d-template]'));   // the 4D template CSV: one task per storey
  const lv = fs.readFileSync(tpl.file, 'utf8').replace(/^\ufeff/, '').trim().split(/\r?\n/).slice(1).map((l) => l.split(',')[0]);
  ok(lv.length >= 2, 'the sample has storeys', lv);
  // 4D template-like CSV: the first storey was planned to finish 10 days ago, the next one starts in 30 days
  await fd();
  await page.evaluate(([n, t]) => window.bimcraftFourD.open('tasks.csv', t), [lv, csvOf(lv.slice(0, 2), -10)]);
  await page.waitForSelector('[data-4d-task]');
  const tasks = await page.evaluate(() => window.bimcraftFourD.tasks().map((x) => ({ name: x.name, n: x.keys.length })));
  ok(tasks.length === 2 && tasks.every((x) => x.n > 0), 'the task list is open and linked', tasks);
  await page.evaluate((d) => window.bimcraftFourD.day(d), Math.floor(Date.now() / 86400000));
  // case 1: pick the first storey's elements (the task button), Tools > Site progress > Done, dated last week
  await page.click('[data-4d-task] >> nth=0');
  await page.evaluate(() => document.querySelector('[data-site-open]').click());
  await page.waitForSelector('[data-site-apply]');
  await page.waitForFunction(() => Number(document.querySelector('[data-site-picked]')?.dataset.count) > 0, null, { timeout: 15000 });
  await page.selectOption('[data-site-state]', 'done');
  await page.fill('[data-site-on]', iso(-7));
  await page.evaluate(() => document.querySelector('[data-site-apply]').click());
  await L.waitStatus(/marked Done/, 30000);
  const n1 = await page.evaluate(() => window.bimcraftSite.marks().size);
  ok(n1 === tasks[0].n, 'case 1: every element of the first storey is marked Done', [n1, tasks[0].n]);
  await page.evaluate(() => window.bimcraftRes?.api?.ed?.().undo?.());
  const n2 = await page.evaluate(() => window.bimcraftSite.marks().size);
  ok(n2 === 0, 'case 1: one undo takes all the marks off', n2);
  await page.evaluate(() => window.bimcraftRes?.api?.ed?.().redo?.());
  ok(await page.evaluate(() => window.bimcraftSite.marks().size) === tasks[0].n, 'case 1: redo puts them back');
  await L.shot('site-01-marked');
  // case 2: As recorded, today
  await fd();
  await page.evaluate((d) => window.bimcraftFourD.day(d), Math.floor(Date.now() / 86400000));
  await setShow('recorded');
  const solid = await page.evaluate(() => window.bimcraftFourD.state().solid);
  ok(solid === tasks[0].n, 'case 2: As recorded, today: only the marked elements are solid, the rest see-through', [solid, tasks[0].n]);
  await setShow('diff');
  let s = await sumOf(); let rows = await diffRows();
  ok(s && s.behind === 0 && s.ahead === 0, 'case 2: marked as planned (done, planned finish 10 days ago): nothing behind or ahead', s);
  // a task planned done and not marked: move the day so the first task's marks are dated after the day, i.e. the day before the mark
  await page.evaluate((d) => window.bimcraftFourD.day(d), Math.floor(Date.now() / 86400000) - 8);
  await page.waitForTimeout(300);
  s = await sumOf(); rows = await diffRows();
  const r1 = rows.find((r) => r.name === tasks[0].name);
  ok(r1 && r1.flag === 'behind' && r1.days === 2, 'case 2: two days after the planned finish, the mark being dated later: the task is listed behind with 2 days', rows);
  await L.shot('site-02-diff');
  // case 3: a task planned next month with an element marked Done: ahead
  await page.evaluate(() => { const t = window.bimcraftFourD.tasks()[1], k = window.bimcraftRes.api.kb(); window.bimcraftSite.mark('done', new Date(Date.now() - 86400000).toISOString().slice(0, 10), [t.keys[0] - k]); });
  await page.evaluate((d) => window.bimcraftFourD.day(d), Math.floor(Date.now() / 86400000));
  await page.waitForTimeout(300);
  rows = await diffRows();
  const r2 = rows.find((r) => r.name === tasks[1].name);
  ok(r2 && r2.flag === 'ahead' && r2.days === 41, 'case 3: an element marked Done though planned next month: the task is listed ahead (41 days)', rows);
  // case 4: keep as baseline; change a finish; open again: the shift shows
  await page.click('[data-4d-baseline]');
  await page.waitForFunction(() => /^Baseline kept/.test(document.querySelector('[data-4d-baseline-state]')?.textContent || ''), null, { timeout: 15000 }).catch(() => {});
  ok(await page.evaluate(() => !!window.bimcraftSite.baseline()), 'case 4: Keep as baseline stores the dates', await page.textContent('[data-4d-baseline-row]'));
  await page.click('[data-4d-baseline]');
  await page.waitForTimeout(500);
  console.log('  row: ' + (await page.textContent('[data-4d-baseline-row]')) + ' | status: ' + (await page.textContent('[data-status]')));
  ok(await page.locator('[data-4d-baseline-replace]').count() === 1, 'case 4: a second Keep asks before it replaces');
  await page.click('[data-4d-baseline-cancel]');
  await page.evaluate(([n, t]) => window.bimcraftFourD.open('tasks2.csv', t), [lv, csvOf(lv.slice(0, 2), -7)]);
  await page.waitForSelector('[data-4d-shift]');
  const sh = await page.evaluate(() => [...document.querySelectorAll('[data-4d-shift]')].map((e) => [e.getAttribute('data-4d-shift'), e.dataset.start, e.dataset.finish]));
  ok(sh.length === 1 && sh[0][1] === '0' && sh[0][2] === '3', 'case 4: the task whose finish moved 3 days shows +3 against the baseline', sh);
  await L.shot('site-04-shift');
  // case 5: CSV; Save as IFC and reload
  const csv = await download(() => page.click('[data-4d-save-site]'));
  const lines = fs.readFileSync(csv.file, 'utf8').replace(/^﻿/, '').trim().split('\r\n');
  ok(lines.length === 3 && /^Task,Planned start,Planned finish,Baseline start,Baseline finish,Recorded state,Days behind or ahead$/.test(lines[0]) && lines[1].split(',')[4] === iso(-10), 'case 5: the CSV has a row per task with the baseline finish', lines);
  ok(lines[1].split(',')[2] === iso(-7), 'case 5: the planned finish in the CSV is the new one', lines[1]);
  const marksBefore = await page.evaluate(() => window.bimcraftSite.marks().size);
  const ifcDl = await download(() => page.evaluate(() => document.querySelector('[data-save-ifc], [data-save]')?.click()));
  console.log('  saved ' + ifcDl.name);
  await page.reload({ waitUntil: 'networkidle' });
  await page.setInputFiles('[data-file]', ifcDl.file);
  await L.waitStatus(/^Opened /, 120000);
  await page.waitForFunction(() => typeof window.bimcraftSite === 'object', null, { timeout: 60000 });
  await page.evaluate(() => window.bimcraftPlan?.state?.on || document.querySelector('[data-model-toggle]')?.click());
  const after = await page.evaluate(() => ({ marks: window.bimcraftSite.marks().size, base: !!window.bimcraftSite.baseline() }));
  ok(after.marks === marksBefore && after.base, 'case 5: saved as IFC and opened again, the marks and the baseline are there', [after, marksBefore]);
  }
  await phoneCase();
} catch (e) { console.log('  FAIL error: ' + (e.stack || e).toString().slice(0, 600)); L.ok(false, 'ran to the end'); }
// the test machine's own rate limit (429) is set aside and counted, not an error of the build
const limited = L.problems.filter((p) => /status of 429/.test(p)).length;
console.log('  429 rate-limit console lines set aside: ' + limited);
for (let i = L.problems.length - 1; i >= 0; i--) if (/status of 429/.test(L.problems[i])) L.problems.splice(i, 1);
if (gpu.remote) console.log('  machine: ' + await gpu.machine(page));
const code = L.done();
await L.close();
process.exit(code);
