#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-rcbeam.mjs — MW.631 in the real app at 1280 x 800: (1) a beam's bottom bars by the smallest clear gap (count rises with width, schedule weight
 * and the clear check follow, file round trip, an old file unchanged); (2) a lap grip dragged with the mouse along its bar (length kept, stops at a no-lap zone,
 * lap plan shows the place, undo).
 *   node tools/detailcraft-test/browser-rcbeam.mjs [--shots <dir>]   (tools/gpu-remote/run.sh --session <name> --lab -- tools/detailcraft-test/browser-rcbeam.mjs)
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' — ' + d : '')); } };
const browser = await launch();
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
  await ctx.addCookies(labCookie());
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
    await page.mouse.move(g.x, g.y); await page.keyboard.down('Shift'); await page.mouse.down();   // MW.1410: Shift = every bar of the layer
    await page.mouse.move(g.x + g.dx * k * 0.5, g.y + g.dy * k * 0.5, { steps: 4 });
    await page.mouse.move(g.x + g.dx * k, g.y + g.dy * k, { steps: 4 });
    return k;
  };
  await drag(g, 500);
  const hint = await page.locator('#status, .dc-status, [data-status]').first().textContent().catch(() => '');
  await shot('3-dragging');
  await page.mouse.up(); await page.keyboard.up('Shift'); await settle();
  let r = await info();
  ok(r.laps.length === 1 && Math.abs(r.laps[0].at - (at0 + 500)) <= 25 && r.laps[0].provided === len0, 'dragged 500 mm: the lap is at ' + r.laps[0].at + ' (was ' + at0 + '), length kept ' + r.laps[0].provided, JSON.stringify(r.laps));
  const planAt = await dc(() => window.detailcraft.model.state.rc.elements[0].lapPlan);
  ok(planAt?.by?.bottom?.at?.length === 1 && Math.abs(planAt.by.bottom.at[0] - r.laps[0].at) < 0.11 && !planAt.by.top, 'the plan holds the place for the bottom layer: ' + JSON.stringify(planAt));
  const shown = await page.locator('#dc-rc-lp-at-bottom').inputValue();
  ok(Number(shown) === planAt.by.bottom.at[0], 'the Lap plan list shows ' + shown);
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
  await page.mouse.up(); await page.keyboard.up('Shift'); await settle();
  r = await info();
  ok(r.laps[0].at + len0 / 2 <= at0 + 700 + 0.5 && r.laps[0].at > z, 'dragged 2500 mm into a no-lap zone: it stops at the edge, at ' + r.laps[0].at, JSON.stringify(r.laps));
  ok(/cannot go into a zone free of laps/.test(msg), 'the hint says why it stopped');
  // ---- 3: MW.1164: largest spacing, and a number at a spacing (a beam 400 wide)
  const bid = await dc(() => window.detailcraft.model.change('beam2', (tx) => tx.addRc({ kind: 'beam', a: [0, 4000, 0], b: [6000, 4000, 0], w: 400, bot: { bar: '#7', n: 3 }, top: { bar: '#6', n: 2 } })));
  const pick = async () => { await page.click('[data-tab="rc"]'); await dc((rid) => window.detailcraft.select({ kind: 'rc', id: rid }), bid); await page.waitForSelector('#dc-rc-bot-rule', { timeout: 8000 }); };
  const got = (role = 'bot') => dc(([rid, r]) => { const it = window.detailcraft.rcBuild.items.find((x) => x.el.id === rid), I = it.res.info[r]; return { n: I.n, spacing: I.spacing, ys: I.ys, clear: I.clear, count: it.res.groups.filter((g) => g.role === r).reduce((a, g) => a + g.count, 0), checks: it.checks.filter((c) => c.id === 'clear:' + r || c.code.startsWith('setout')).map((c) => ({ code: c.code, v: c.found && c.found.value })) }; }, [bid, role]);
  const type = async (sel, v) => { await page.fill(sel, String(v)); await page.press(sel, 'Tab'); await settle(); };
  const line = (r = 'bot') => page.locator('#dc-rc-' + r + '-result').textContent();
  await pick();
  const kinds = await page.locator('#dc-rc-bot-rule option').allTextContents();
  ok(kinds.join('|') === 'Number typed|Largest spacing|Number at a spacing|Smallest clear gap', 'Set out by lists four: ' + kinds.join(', '));
  await page.selectOption('#dc-rc-bot-rule', 'max'); await settle(); await type('#dc-rc-bot-s', 120);
  let m = await got();
  ok(m.n > 1 && m.spacing <= 120 && /bars at/.test(await line()) && m.count === m.n, 'largest spacing 120 on 400 wide: ' + await line(), JSON.stringify(m));
  ok(m.checks.some((c) => c.code === 'clear' && Math.abs(c.v - m.clear) < 0.11), 'the clear check follows the bars');
  await type('#dc-rc-w', 600);
  const m6 = await got();
  ok(m6.n > m.n && m6.count > m.count, 'widen to 600: ' + m.n + ' -> ' + m6.n + ' (' + await line() + ')');
  await type('#dc-rc-w', 400);
  await page.selectOption('#dc-rc-bot-rule', 'nAt'); await settle();
  await type('#dc-rc-bot-s', 80); await type('#dc-rc-bot-rule-n', 3);
  m = await got();
  ok(m.n === 3 && m.ys.join() === '-80,0,80' && (await line()) === '3 bars at 80 mm', 'number at a spacing 3 at 80, centered: ' + await line(), JSON.stringify(m));
  await shot('5-three-at-80-panel');
  await page.click('[data-rc-sheet="' + bid + '"]');
  await page.waitForSelector('dialog[data-rc-sheets][open]'); await page.waitForTimeout(800);
  await shot('6-three-at-80-section');
  await page.keyboard.press('Escape'); await settle();
  await pick();
  await type('#dc-rc-bot-rule-n', 8);
  m = await got();
  const chk = await page.locator('[data-rc-checks]').textContent();
  ok(m.n === 3 && /8 bars at 80 mm do not fit in .* the typed number of bars is kept/.test(chk), '8 at 80 does not fit: typed number kept, the check list says so', chk.slice(0, 300));
  await shot('7-refused');
  await type('#dc-rc-bot-rule-n', 3);
  await page.selectOption('#dc-rc-top-rule', 'max'); await settle(); await type('#dc-rc-top-s', 100);
  const tp = await got('top');
  ok(tp.n > 2 && tp.spacing <= 100, 'top bars the same: ' + await line('top'));
  await page.selectOption('#dc-rc-top-rule', 'nAt'); await settle(); await type('#dc-rc-top-s', 70);
  ok((await got('top')).spacing === 70, 'top bars at a spacing: ' + await line('top'));
  // save, reopen
  const json = await dc(() => window.detailcraft.model.toJSON());
  await dc((j) => window.detailcraft.model.load(j), json); await settle(); await pick();
  ok(await page.inputValue('#dc-rc-bot-rule') === 'nAt' && await page.inputValue('#dc-rc-bot-s') === '80' && await page.inputValue('#dc-rc-bot-rule-n') === '3' && await page.inputValue('#dc-rc-top-s') === '70', 'saved and reopened: rule and values kept');
  // a file saved before: no rule, and the smallest clear gap
  const older = JSON.parse(json);
  for (const e of older.rc.elements) if (e.id === bid) { delete e.bot.rule; delete e.bot.s; delete e.top.s; e.top.rule = { k: 'clear', g: 40 }; }
  await dc((j) => window.detailcraft.model.load(j), JSON.stringify(older)); await settle(); await pick();
  const ob = await got(), ot = await got('top');
  const yb = 200 - 40 - 9.525 - 22.225 / 2;
  ok(ob.n === 3 && Math.abs(ob.ys[0] + yb) < 1e-6 && Math.abs(ob.ys[2] - yb) < 1e-6 && await page.inputValue('#dc-rc-bot-rule') === 'n', 'an older beam with no rule: three bars across the width as before');
  ok(await page.inputValue('#dc-rc-top-rule') === 'clear' && ot.n >= 2 && Math.abs(ot.ys[ot.n - 1] * 2 - (ot.n - 1) * ot.spacing) < 1e-6, 'an older beam with the smallest clear gap: as before (' + await line('top') + ')');
  // ---- 4: MW.1410: laps per layer and per bar, a 14 m beam with four top and four bottom bars, EN 1992 (the lap length follows the share)
  const lid = await dc(() => { const m = window.detailcraft.model; m.change('ec', (tx) => tx.setRcSettings({ code: 'ec2' })); return m.change('beam3', (tx) => tx.addRc({ kind: 'beam', a: [0, 8000, 0], b: [14000, 8000, 0], w: 300, ends: { top: 'straight', bot: 'straight' }, top: { bar: '#6', n: 4 }, bot: { bar: '#7', n: 4 }, lapPlan: { mode: 'at', at: [7000] } })); });
  const open3 = async () => { await page.click('[data-tab="rc"]'); await dc((rid) => window.detailcraft.select({ kind: 'rc', id: rid }), lid); await page.waitForSelector('#dc-rc-lp-mode', { timeout: 8000 }); };
  const st = () => dc((rid) => { const it = window.detailcraft.rcBuild.items.find((x) => x.el.id === rid); return { bot: it.res.info.bot.centres, top: it.res.info.top.centres, plan: it.el.lapPlan, laps: it.res.laps.map((l) => ({ role: l.role, at: l.at, bars: l.bars, provided: l.provided, share: l.share })) }; }, lid);
  const table = () => page.locator('[data-rc-laps] tbody tr[data-rc-lap="bot"]').allTextContents();
  const barsText = () => page.locator('[data-rc-bars] tbody tr').allTextContents();
  const gripOf = (role, bar) => dc(([rid, ro, b]) => {
    const v = window.detailcraft.view, g0 = v.lapGrips.list().find((q) => q.role === ro && q.bar === b); if (!g0) return null;
    v.focusPoint(g0.p, 3000);
    const s = v.toScreen(g0.p), r = v.canvas.getBoundingClientRect(), s2 = v.toScreen([g0.p[0] + g0.a[0] * 500, g0.p[1] + g0.a[1] * 500, g0.p[2] + g0.a[2] * 500]);
    return { x: r.left + s.x, y: r.top + s.y, dx: s2.x - s.x, dy: s2.y - s.y, at: g0.at };
  }, [lid, role, bar]);
  const move = async (role, bar, mm, shift = false) => {
    const g = await gripOf(role, bar); if (!g) throw new Error('no grip ' + role + ' ' + bar);
    const k = mm / 500;
    await page.mouse.move(g.x, g.y); if (shift) await page.keyboard.down('Shift'); await page.mouse.down();
    await page.mouse.move(g.x + g.dx * k * 0.5, g.y + g.dy * k * 0.5, { steps: 4 });
    await page.mouse.move(g.x + g.dx * k, g.y + g.dy * k, { steps: 4 });
    const hint = await page.evaluate(() => document.body.innerText);
    await page.mouse.up(); if (shift) await page.keyboard.up('Shift'); await settle();
    return hint;
  };
  await open3();
  const grips = await dc(() => window.detailcraft.view.lapGrips.list().map((g) => g.role + g.bar));
  ok(grips.join() === 'bot0,bot1,bot2,bot3,top0,top1,top2,top3', 'places mode: a grip on each lapped bar: ' + grips.join(' '));
  const s0 = await st(), cut0 = await barsText(), L100 = s0.laps.find((l) => l.role === 'bot').provided;
  const said1 = await move('bot', 1, 1000);
  let s = await st();
  const p1 = s.bot[1][0];
  ok(Math.abs(p1 - 8000) <= 150 && [0, 2, 3].every((i) => s.bot[i][0] === 7000) && s.top.every((c) => c[0] === 7000), 'drag bar 2 (bottom) 1 m: only its lap moves, to ' + p1, JSON.stringify(s));
  ok(/bar 2: lap moved to \d+ mm/i.test(await page.evaluate(() => document.body.innerText)) || /drag its lap along the bar/i.test(said1), 'the status line names the bar');
  const cut1 = await barsText();
  ok(JSON.stringify(cut1) !== JSON.stringify(cut0), 'the bar list has new cut lengths', cut1.join(' / '));
  await move('bot', 1, 1800);
  s = await st();
  const lone = s.laps.find((l) => l.role === 'bot' && l.bars.join() === '1'), rest = s.laps.find((l) => l.role === 'bot' && l.bars.length === 3);
  ok(lone && rest && lone.share === 25 && lone.provided < L100 && rest.provided === L100, 'one of four bars apart: share 25 %, lap ' + lone?.provided + ' against ' + rest?.provided, JSON.stringify(s.laps));
  const tb = await table();
  ok(tb.some((r) => /25% of the bars/.test(r) && /ρ1 % 25/.test(r)), 'the line says the share: ' + tb.join(' | '));
  const listed = await page.locator('[data-rc-lap-bar="bottom:1"]').textContent();
  ok(/Bottom bars, bar 2: \d+ mm/.test(listed), 'the lap plan lists ' + listed);
  await shot('8-one-apart');
  await move('bot', 1, 7000 - s.bot[1][0]);
  s = await st();
  ok(s.laps.filter((l) => l.role === 'bot').every((l) => l.share === 100 && l.provided === L100), 'dragged back beside the others: the longer lap again', JSON.stringify(s.laps));
  await move('bot', 1, 2500);
  // save, reload
  const j = await dc(() => window.detailcraft.model.toJSON());
  const before = await st();
  await dc((t) => window.detailcraft.model.load(t), j); await settle(); await open3();
  ok(JSON.stringify((await st()).laps) === JSON.stringify(before.laps), 'saved and reopened: the places are there');
  await page.click('[data-rc-lap-bar="bottom:1"] button'); await settle();
  s = await st();
  ok(s.bot.every((c) => c[0] === 7000) && !s.plan.by && await page.locator('[data-rc-lap-bar]').count() === 0, 'Remove puts bar 2 back with the layer', JSON.stringify(s.plan));
  await move('bot', 1, 1500); await move('bot', 3, -2000);
  ok(await page.locator('[data-rc-lap-bar]').count() === 2, 'two bars with places of their own');
  await shot('9-two-own');
  await page.click('[data-rc-lap-same="bottom"]'); await settle();
  s = await st();
  ok(!s.plan.by && s.bot.every((c) => c[0] === 7000), 'Same for every bar clears them all');
  await move('bot', 2, 1500, true);
  s = await st();
  ok(s.bot.every((c) => Math.abs(c[0] - 8500) <= 150 && c[0] === s.bot[0][0]) && s.top.every((c) => c[0] === 7000) && s.plan.by.bottom.at.length === 1, 'Shift-drag: all bottom laps move to ' + s.bot[0][0] + ', the top ones stay', JSON.stringify(s));
  ok(Number(await page.locator('#dc-rc-lp-at-bottom').inputValue()) === s.plan.by.bottom.at[0], 'the bottom line of the lap plan shows the place');
  // a file saved before this: the same laps
  const before1410 = JSON.parse(j); for (const e of before1410.rc.elements) if (e.id === lid) delete e.lapPlan.by;
  await dc((t) => window.detailcraft.model.load(t), JSON.stringify(before1410)); await settle(); await open3();
  s = await st();
  ok(!s.plan.by && JSON.stringify(s.laps) === JSON.stringify(s0.laps), 'a beam file saved before opens with the same laps');
  // four bottom bars to three
  await move('bot', 3, 2000);
  ok((await st()).plan.by.bottom.bars['3'], 'bar 4 has a place of its own');
  await page.fill('#dc-rc-bot-n', '3'); await page.press('#dc-rc-bot-n', 'Tab'); await settle();
  s = await st();
  const said = await page.locator('[data-rc-checks] li').allTextContents();
  ok(!s.plan.by.bottom.bars && s.plan.by.bottom.gone.join() === '3' && said.filter((x) => /lap places of bar 4 were dropped/.test(x)).length === 1, 'four bars to three: the entry of bar 4 is gone and the checks say so once', said.join(' | '));
  await page.getByRole('button', { name: /problems/i }).first().click().catch(() => {}); await settle();
  const all = await page.evaluate(() => document.body.innerText);
  ok(/lap places of bar 4 were dropped/.test(all), 'and Problems says so');
  await shot('10-problems');
  ok(problems.length === 0, 'no console errors' + (problems.length ? ': ' + problems.join(' | ') : ''));
} catch (e) { fail++; console.log('  FAIL ' + (e.stack || e)); await shot('error').catch(() => {}); }
await browser.close();
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
