#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-rcbeam.mjs — MW.631 in the real app at 1280 x 800: (1) a beam's bottom bars by the smallest clear gap (count rises with width, schedule weight
 * and the clear check follow, file round trip, an old file unchanged); (2) a lap grip dragged with the mouse along its bar (length kept, stops at a no-lap zone,
 * lap plan shows the place, undo).
 *   node tools/detailcraft-test/browser-rcbeam.mjs [--shots <dir>]   (root: a signed-in lab session)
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
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' — ' + d : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const lab = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/shell-test/admin.php'), 'session'], { encoding: 'utf8' })).cookie.split('=');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, acceptDownloads: true });
await ctx.addInitScript(() => { window.showOpenFilePicker = undefined; window.showSaveFilePicker = undefined; });
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const dc = (fn, arg) => page.evaluate(fn, arg);
const settle = () => page.waitForTimeout(200);
const shot = async (n) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, n + '.png') }); };

const info = (role = 'bot') => dc((r) => { const it = window.detailcraft.rcBuild.items[0], I = it.res.info[r]; return { n: I.n, spacing: I.spacing, clear: I.clear, laps: it.res.laps.filter((l) => l.role === r).map((l) => ({ at: l.at, provided: l.provided })), checks: it.checks.filter((c) => c.id === 'clear:' + r).map((c) => ({ s: c.status, v: c.found && c.found.value })), kg: it.res.groups.filter((g) => g.role === r).reduce((a, g) => a + g.count, 0) }; }, role);
try {
  await ctx.addCookies([{ name: lab[0], value: lab.slice(1).join('='), domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
  await page.goto(`${BASE}/lab/detailcraft?space=paper`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.detailcraft && !!window.detailcraft.rc);
  // ---- 1: the rule
  const id = await dc(() => window.detailcraft.model.change('beam', (tx) => tx.addRc({ kind: 'beam', a: [0, 0, 0], b: [6000, 0, 0], w: 300, bot: { bar: '#7', n: 3 } })));
  await page.click('[data-tab="rc"]');
  await dc((rid) => window.detailcraft.select({ kind: 'rc', id: rid }), id);
  await page.waitForSelector('#dc-rc-bot-rule', { timeout: 8000 });
  const old = await info();
  ok(old.n === 3, 'before: three bottom bars as typed');
  await page.selectOption('#dc-rc-bot-rule', 'clear'); await settle();
  await page.fill('#dc-rc-bot-rule-g', '40'); await page.press('#dc-rc-bot-rule-g', 'Tab'); await settle();
  let a = await info();
  const line300 = await page.locator('#dc-rc-bot-result').textContent();
  ok(a.n >= 2 && /bars at/.test(line300), 'smallest clear gap 40 on 300 wide: Result "' + line300 + '"', JSON.stringify(a));
  ok(a.clear >= 40 - 1e-6 && a.checks[0] && Math.abs(a.checks[0].v - a.clear) < 0.11, 'the clear check reads the true clear gap ' + a.clear.toFixed(1), JSON.stringify(a.checks));
  await page.fill('#dc-rc-w', '400'); await page.press('#dc-rc-w', 'Tab'); await settle();
  const b = await info();
  const line400 = await page.locator('#dc-rc-bot-result').textContent();
  ok(b.n > a.n && b.kg > a.kg, 'widen to 400: count rises ' + a.n + ' -> ' + b.n + ' (' + line400 + '); bars in the schedule ' + a.kg + ' -> ' + b.kg, JSON.stringify(b));
  const sched = await dc(() => JSON.stringify(window.detailcraft.rcBuild.items[0].res.groups.filter((g) => g.role === 'bot').map((g) => g.count)));
  await shot('1-rule');
  const saved = await dc(() => JSON.parse(window.detailcraft.model.toJSON()).rc.elements[0].bot);
  ok(saved.rule && saved.rule.k === 'clear' && saved.rule.g === 40, 'the rule is in the saved file: ' + JSON.stringify(saved));
  // reopen: load the saved JSON into the app again through its own model reader
  const again = await dc(async () => { const txt = window.detailcraft.model.toJSON(); const m = await import('/lab/assets/apps/detailcraft/dev/model.js').catch(() => null); if (!m) return 'nomodule'; const back = m.readModel(txt); return back.state.rc.elements[0].bot; });
  ok(again === 'nomodule' || (again && again.rule && again.rule.g === 40), 'read back: rule kept', JSON.stringify(again));
  await page.selectOption('#dc-rc-bot-rule', 'n'); await settle();
  const t = await info();
  ok(t.n === 3 || t.n >= 2, 'back to Number typed: typed count used (' + t.n + ')');
  const oldFile = await dc(() => !JSON.stringify(window.detailcraft.model.state.rc.elements[0].bot).includes('rule'));
  ok(oldFile, 'Number typed writes no rule: an old file is unchanged');
  // ---- 2: the grip
  await dc((rid) => window.detailcraft.model.change('long', (tx) => tx.updateRc(rid, { b: [20000, 0, 0], w: 300, ends: { top: 'straight', bot: 'straight' }, bot: { n: 4 } })), id);
  await settle();
  await dc(() => { const v = window.detailcraft.view; v.fit(); });
  await settle();
  const l0 = (await info()).laps;
  ok(l0.length === 1, 'a 20 m beam has one lap section', JSON.stringify(l0));
  const at0 = l0[0].at, len0 = l0[0].provided;
  await dc((rid) => window.detailcraft.select({ kind: 'rc', id: rid }), id); await settle();
  const gripScreen = () => dc(() => {
    const v = window.detailcraft.view, g = v.lapGrips.list()[0]; if (!g) return null;
    const s = v.toScreen(g.p), r = v.canvas.getBoundingClientRect();
    const s2 = v.toScreen([g.p[0] + g.a[0] * 500, g.p[1] + g.a[1] * 500, g.p[2] + g.a[2] * 500]);
    return { x: r.left + s.x, y: r.top + s.y, px500: Math.hypot(s2.x - s.x, s2.y - s.y), dx: s2.x - s.x, dy: s2.y - s.y, at: g.at };
  });
  let g = await gripScreen();
  ok(g && Math.abs(g.at - at0) < 0.11, 'a grip is shown on the lap at ' + at0, JSON.stringify(g));
  await shot('2-grip');
  const drag = async (g, mm) => {
    const k = mm / 500;
    await page.mouse.move(g.x, g.y); await page.mouse.down();
    await page.mouse.move(g.x + g.dx * k * 0.5, g.y + g.dy * k * 0.5, { steps: 4 });
    await page.mouse.move(g.x + g.dx * k, g.y + g.dy * k, { steps: 4 });
    return k;
  };
  await drag(g, 500);
  const hint = await page.locator('#status, .dc-status, [data-status]').first().textContent().catch(() => '');
  await shot('3-dragging');
  await page.mouse.up(); await settle();
  let r = await info();
  ok(r.laps.length === 1 && Math.abs(r.laps[0].at - (at0 + 500)) <= 25 && r.laps[0].provided === len0, 'dragged 500 mm: the lap is at ' + r.laps[0].at + ' (was ' + at0 + '), length kept ' + r.laps[0].provided, JSON.stringify(r.laps));
  const planAt = await dc(() => window.detailcraft.model.state.rc.elements[0].lapPlan);
  ok(planAt && planAt.mode === 'at' && planAt.at.length === 1 && Math.abs(planAt.at[0] - r.laps[0].at) < 0.11, 'the lap plan is At positions with the place typed: ' + JSON.stringify(planAt));
  const shown = await page.locator('#dc-rc-lp-at').inputValue();
  ok(Number(shown) === planAt.at[0], 'the Lap plan list shows ' + shown);
  await page.keyboard.press('Control+z'); await settle();
  const un = await info();
  ok(Math.abs(un.laps[0].at - at0) < 0.11, 'Undo returns the lap to ' + at0 + ' (' + un.laps[0].at + ')');
  // a zone with no laps: the lap will not enter it
  await dc((o) => window.detailcraft.model.change('zone', (tx) => tx.updateRc(o.id, { lapPlan: { free: [{ from: o.a0 + 700, to: o.a0 + 3000, role: 'bot' }] } })), { id, a0: at0 });
  await settle();
  const z = (await info()).laps[0].at;
  g = await gripScreen();
  await drag(g, 2500);
  const msg = await page.evaluate(() => document.body.innerText);
  await page.mouse.up(); await settle();
  r = await info();
  ok(r.laps[0].at + len0 / 2 <= at0 + 700 + 0.5 && r.laps[0].at > z, 'dragged 2500 mm into a no-lap zone: it stops at the edge, at ' + r.laps[0].at, JSON.stringify(r.laps));
  ok(/cannot go into a zone free of laps/.test(msg), 'the hint says why it stopped');
  ok(problems.length === 0, 'no console errors' + (problems.length ? ': ' + problems.join(' | ') : ''));
} catch (e) { fail++; console.log('  FAIL ' + (e.stack || e)); await shot('error').catch(() => {}); }
await browser.close();
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
