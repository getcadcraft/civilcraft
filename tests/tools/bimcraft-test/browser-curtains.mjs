#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-curtains.mjs — MW.54 curtains and blinds in the real page, /lab, headless: the dialog, the Curtains and blinds schedule,
 * the shared rod, a blind inside and over, the choice kept after Save and reopen, a moved window.
 *   nice -n 10 timeout 600 node tools/bimcraft-test/browser-curtains.mjs [--shots <dir>]      run as root (a test admin session)
 * A room 2600 high; two windows 1200 x 1400 at sill 900, 200 apart (offsets 1000 and 2400 along the south wall).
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
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d) + ')' : '')); } };
const shot = async (name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'bimsched'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const throttled = new Set();   // the anonymous hardware report answers 429 after many runs from this machine: not this test's
page.on('response', (r) => { if (r.status() === 429) throttled.add(r.url()); });
await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); localStorage.removeItem('bimcraft.walls'); } catch (e) { /* none */ } });
await page.reload({ waitUntil: 'networkidle' });
const quiet = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
const settled = async () => { await quiet(); await page.waitForTimeout(350); await quiet(); };
const at = async (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
const planClick = async (x, y, o) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 2 }); await page.mouse.click(px, py, o); };
const hover = async (x, y) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 2 }); };
const area = (p) => { let s = 0; for (let i = 0; i < p.length; i++) s += p[i][0] * p[(i + 1) % p.length][1] - p[i][1] * p[(i + 1) % p.length][0]; return Math.abs(s / 2); };
const walls = () => page.evaluate(() => { const S = window.bimcraftPlan.state; return S.data.walls.map((w) => ({ guid: w.guid, key: window.bimcraftRes.api.kb() + w.id, a: w.a, b: w.b, t: w.t, joins: (w.joins || []).map((j) => ({ kind: j.kind, pos: j.pos, other: j.other, style: j.style || 'mitre', through: j.through === true })), joinOff: { a: !!w.joinOff?.a, b: !!w.joinOff?.b }, outline: [...(S.outlines?.get(w.guid) || [])].map((q) => [q[0], q[1]]) })); });
const near = (a, b, e = 0.5) => Math.abs(a - b) <= e;
const rebuilt = () => page.waitForFunction(() => !/Working/.test(document.body.innerText.slice(0, 200000)), null, { timeout: 90000 }).catch(() => {});
const undo = async () => { await page.click('[data-act="undo"]'); await page.waitForTimeout(400); await rebuilt(); await settled(); };
const tool = async (menu, name) => { if (menu) { await page.click(`[${menu}] > summary`); } await page.click(`[data-mtool="${name}"]`); await settled(); };
const pickKeys = (keys) => page.evaluate((k) => window.bimcraftVis.pick(k), keys);
const hz = (W, y) => W.find((w) => near(w.a[1], y, 1) && near(w.b[1], y, 1));
const vt = (W, x) => W.find((w) => near(w.a[0], x, 1) && near(w.b[0], x, 1));
const styleAt = (W, g1, g2) => W.find((w) => w.guid === g1).joins.find((j) => j.other === g2 && j.kind === 'L');
try {
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Curtains'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '2600 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(300);
  const read = () => page.evaluate(() => ({ head: [...document.querySelectorAll('[data-msched] thead th')].map((x) => x.textContent), rows: [...document.querySelectorAll('[data-msched] tbody tr')].map((tr) => [...tr.children].map((c) => c.textContent)),
    foot: [...document.querySelectorAll('[data-msched] tfoot td')].map((x) => x.textContent), title: document.querySelector('[data-sched-title]')?.textContent || '', std: document.querySelector('[data-sched-standard]')?.getAttribute('data-sched-standard') || '' }));
  const sched = async (kind) => { await page.selectOption('[data-msched-kind]', kind); await page.waitForTimeout(300); return read(); };
  console.log('== a room with two windows');
  await tool('data-wall-shapes', 'wrect');
  await planClick(0, 0); await planClick(5000, 4000); await settled();
  const M = await page.evaluate(() => { const S = window.bimcraftPlan.state; return { south: S.data.walls.find((w) => Math.abs(w.a[1]) < 1 && Math.abs(w.b[1]) < 1).guid, h: S.data.derived.spaces.length, lh: S.data.levels[0].height }; });
  const inPage = (fn, arg) => page.evaluate(fn, arg);
  const place = (offset) => inPage(async ([u, wall, offset]) => { const O = await import(u); window.bimcraftRes.api.commit(O.placeOpening({ wall, typeKey: 'win-fixed', offset, width: 1200, height: 1400, sill: 900, face: 'left' }), { label: 'Window', verb: 'Placed' }); }, ['/assets/apps/bimcraft/dev/model-ops.js', M.south, offset]);
  await place(1000); await place(2400); await settled();
  const WIN = await inPage(() => window.bimcraftPlan.state.data.openings.map((o) => ({ guid: o.guid, offset: o.offset, w: o.width, h: o.height, sill: o.sill })).sort((a, b) => a.offset - b.offset));
  ok(M.h === 1 && M.lh === 2600 && WIN.length === 2 && WIN.every((o) => o.w === 1200 && o.h === 1400 && o.sill === 900), 'one room 2600 high, two windows 1200 x 1400 at sill 900', [M, WIN]);
  await page.evaluate(() => { const h = document.querySelector('[data-msched-sec] [data-af="closed"]'); if (h) h.click(); });
  await page.waitForTimeout(200);
  const num = (s) => Number(String(s).replace(/[^0-9.]/g, ''));
  const curt = async () => { const S = await sched('curtains'); return { ...S, lines: S.rows.filter((r) => !/^Total/.test(r[0])) }; };
  const openDlg = async () => { await page.click('[data-sched-curtains]'); await page.waitForSelector('[data-cur-dialog]'); };
  const save = async () => { await page.click('[data-cur-save]'); await settled(); await page.waitForTimeout(300); };

  console.log('== step 1: defaults, the two windows share one rod');
  await openDlg(); await shot('curtains-dialog');
  ok(await page.locator('[data-cur-window]').count() === 2 && await page.locator('[data-cur-choice]').first().inputValue() === 'curtain', 'the dialog lists both windows, each set to Curtain');
  await page.click('[data-cur-save]'); await settled(); await page.waitForTimeout(300);
  let C = await curt();
  ok(await page.locator('[data-msched-kind] option[value="curtains"]').count() === 1, 'Curtains and blinds is in the Schedules list');
  ok(C.lines.length === 1 && num(C.lines[0][3]) === 2900 && num(C.lines[0][6]) === 5 && num(C.lines[0][5]) === 2390 && num(C.lines[0][7]) === 2640 && num(C.lines[0][8]) === 13200, 'one line: rod 2900, 5 widths, drop 2390, cut 2640, fabric 13200', C.lines);
  await shot('curtains-schedule');

  console.log('== step 2 / 3: share gap 100, then the end at the sill');
  await openDlg();
  await page.fill('[data-cur-set="shareGap"]', '100 mm'); await save();
  C = await curt();
  ok(C.lines.length === 2 && C.lines.every((r) => num(r[3]) === 1500), 'share gap 100: two rods of 1500', C.lines.map((r) => r[3]));
  await openDlg();
  await page.fill('[data-cur-set="shareGap"]', '300 mm'); await page.selectOption('[data-cur-set="end"]', 'sill'); await save();
  C = await curt();
  ok(C.lines.length === 1 && num(C.lines[0][5]) === 1500, 'end at the sill: drop 2400 - 900 = 1500', C.lines);
  await openDlg(); await page.selectOption('[data-cur-set="end"]', 'floor'); await save();

  console.log('== step 4: one window a blind, inside then over');
  await openDlg();
  await page.selectOption('[data-cur-choice="' + WIN[1].guid + '"]', 'blind'); await save();
  C = await curt();
  ok(C.lines.length === 2 && C.lines.some((r) => r[2] === 'Curtain' && num(r[3]) === 1500) && C.lines.some((r) => r[2] === 'Blind' && num(r[11]) === 1190 && num(r[12]) === 1400), 'window 2 a blind inside: 1190 x 1400; window 1 a curtain on its own rod of 1500', C.lines);
  await openDlg(); await page.selectOption('[data-cur-set="fit"]', 'over'); await save();
  C = await curt();
  ok(C.lines.some((r) => r[2] === 'Blind' && num(r[11]) === 1300 && num(r[12]) === 1475), 'blind over: 1300 x 1475', C.lines);

  console.log('== step 5: none leaves the list; totals; CSV');
  await openDlg(); await page.selectOption('[data-cur-choice="' + WIN[1].guid + '"]', 'both'); await save();
  C = await curt();
  ok(C.lines.length === 2 && C.rows.length === 3 && /^Total/.test(C.rows[2][0]) && C.foot[0] === 'Total', 'both: the curtain line and the blind line, a total line for the room and the project total', C.rows);
  const dl = page.waitForEvent('download', { timeout: 20000 });
  await page.click('[data-msched-csv]');
  const file = await dl, p = path.join(fs.mkdtempSync('/tmp/mw54-'), 'c.csv'); await file.saveAs(p);
  const csv = fs.readFileSync(p, 'utf8').replace(/^﻿/, '').split(/\r?\n/);
  ok(/Rod/.test(csv[0]) && csv[0].split(',').length === 13 && csv.length >= 4, 'Download CSV: the 13 columns and the lines', csv[0]);
  await openDlg(); await page.selectOption('[data-cur-choice="' + WIN[1].guid + '"]', 'none'); await page.selectOption('[data-cur-choice="' + WIN[0].guid + '"]', 'none'); await save();
  await page.waitForTimeout(300);
  ok((await page.locator('[data-msched-kind]').inputValue()) === 'doors' && await page.locator('[data-msched-kind] option[value="curtains"]').count() === 0, 'both windows None: Curtains and blinds has no lines and leaves the list');

  console.log('== step 6: save, reopen, move a window');
  await openDlg();
  await page.selectOption('[data-cur-choice="' + WIN[0].guid + '"]', 'curtain'); await page.selectOption('[data-cur-choice="' + WIN[1].guid + '"]', 'curtain'); await page.fill('[data-cur-set="fullness"]', '2.5'); await page.fill('[data-cur-set="shareGap"]', '300 mm'); await save();
  await openDlg();
  ok(await page.inputValue('[data-cur-set="fullness"]') === '2.5' && await page.inputValue('[data-cur-set="fit"]') === 'over' && await page.inputValue('[data-cur-choice="' + WIN[1].guid + '"]') === 'curtain', 'reopen: fullness 2.5, blind fit over and the choices are kept');
  await page.click('[data-cur-cancel]'); await page.waitForTimeout(200);
  C = await curt();
  // rod 2900 x 2.5 = 7250 + 100 = 7350 / 1400 = 5.25 -> 6 widths
  ok(C.lines.length === 1 && num(C.lines[0][6]) === 6, 'fullness 2.5: ceil(7350 / 1400) = 6 widths', C.lines[0]);
  await inPage(async ([u, g]) => { const O = await import(u); window.bimcraftRes.api.commit(O.changeOpening(g, { offset: 3400 }), { label: 'Move', verb: 'Moved' }); }, ['/assets/apps/bimcraft/dev/model-ops.js', WIN[1].guid]);
  await settled();
  C = await curt();
  ok(C.lines.length === 2 && C.lines.every((r) => num(r[3]) === 1500), 'a window moved 1000 along: it has its own rod now (gap 1200), two rods of 1500', C.lines.map((r) => r[3]));
  ok(problems.filter((x) => !/429|Too Many Requests|hardware/.test(x)).length === 0, 'no console errors', problems.slice(0, 4));
} catch (e) {
  fail++; console.log('  FAIL stopped: ' + (e.stack || e.message || e));
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'stopped.png') }).catch(() => {});
} finally { await browser.close(); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
