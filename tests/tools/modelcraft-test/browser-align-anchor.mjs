#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-align-anchor.mjs — the Beginner style's Line up card (0.14 MW.205), headless Chromium at /lab/modelcraft: align to
 * one shape that stays, Stack, Beside, and the whole-selection align as it was. Shapes are made with the page's own modules;
 * everything else is done with the mouse and keys.
 *   flock /var/lock/cadcraft-browser.lock node tools/modelcraft-test/browser-align-anchor.mjs [--out <dir>]
 * Run as root (ModelCraft's test admin, as browser-print07.mjs). Screenshots in tmp/shots/align-anchor. Fails on any console error.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(arg('--out', path.join(REPO, 'tmp/shots/align-anchor')));
fs.mkdirSync(OUT, { recursive: true });

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b) => Math.abs(a - b) < 1e-6;   // millimetres

const { chromium } = createRequire(path.join(REPO, 'tools/modelcraft-test/package.json'))('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const adminPhp = path.join(REPO, 'tools/modelcraft-test/admin.php');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

const problems = [];
try {
  const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'up'], { encoding: 'utf8' }));
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 950 }, locale: 'en-US' });
  const login = await ctx.newPage();
  await login.goto(BASE + '/admin/login', { waitUntil: 'domcontentloaded' });
  await login.fill('input[name="email"]', admin.email);
  await login.fill('input[name="password"]', admin.password);
  await Promise.all([login.waitForNavigation(), login.click('form button[type="submit"]')]);
  await login.close();

  for (const space of ['paper', 'model']) {
    const page = await ctx.newPage();
    page.on('console', (m) => { if (m.type() === 'error') problems.push(space + ' console: ' + m.text()); });
    page.on('pageerror', (e) => problems.push(space + ' pageerror: ' + e.message));
    await page.goto(BASE + '/lab/modelcraft?space=' + space, { waitUntil: 'networkidle' });
    ok(await page.evaluate(() => !!window.modelcraft), space + ': the app starts');
    await page.evaluate(() => window.ccInput.setStyle('beginner'));
    await page.waitForSelector('[data-cmd="beginner.alignto"]', { timeout: 10000 });
    // a wide flat box (60 × 40 × 5 mm) and two 20 mm boxes beside it, one of them raised
    const ids = await page.evaluate(async () => {
      const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
      const B = await import(Object.entries(map).find(([k]) => /\/modelcraft\/dev\/beginner\.js/.test(k))?.[1] || '/assets/apps/modelcraft/dev/beginner.js');
      const mc = window.modelcraft, m = mc.model;
      m.units = 'mm';
      const out = m.change('test shapes', (mm) => [[3, 2, 0.25, 0, 0, 0], [1, 1, 1, 0.055, 0.004, 0], [1, 1, 1, 0.09, -0.006, 0.008]].map(([sx, sy, sz, x, y, z]) => {
        const d = B.buildShape(mm, 'box', mm.uniqueName('Box'));
        return mm.place(mm.root, d.id, [sx, 0, 0, 0, 0, sy, 0, 0, 0, 0, sz, 0, x, y, z, 1]);
      }));
      mc.afterHistory();
      document.querySelector('[data-hint]').hidden = true;
      return out;
    });
    const [plate, a, b] = ids;
    const fit = async () => { await page.click('[data-act="extents"]', { force: true }).catch(() => page.evaluate(() => document.querySelector('[data-act="extents"]').click())); await page.waitForTimeout(800); };
    await fit();
    const boxes = () => page.evaluate((ids) => { const m = window.modelcraft.model; return ids.map((id) => { const i = m.root.insts.get(id), bb = m.bbox(m.def(i.def), i.m); return { min: bb.min.map((v) => v * 1000), max: bb.max.map((v) => v * 1000) }; }); }, ids);
    const at = (id) => page.evaluate((id) => {
      const mc = window.modelcraft, m = mc.model, i = m.root.insts.get(id), bb = m.bbox(m.def(i.def), i.m);
      const q = mc.cam.project([(bb.min[0] + bb.max[0]) / 2, (bb.min[1] + bb.max[1]) / 2, bb.max[2]]), r = document.querySelector('[data-over]').getBoundingClientRect();
      return { x: r.left + q[0], y: r.top + q[1] };
    }, id);
    const click = async (id, shift) => { const p = await at(id); await page.mouse.move(p.x, p.y); if (shift) await page.keyboard.down('Shift'); await page.mouse.down(); await page.mouse.up(); if (shift) await page.keyboard.up('Shift'); await page.waitForTimeout(600); };
    const state = () => page.evaluate(() => ({ sel: window.modelcraft.host.sel.map((s) => s.id), anchor: window.modelcraft.host.anchorId?.() ?? null, msg: document.querySelector('[data-msg]').textContent, card: document.querySelector('[data-lineup]')?.hidden === false, to: document.querySelector('[data-lineup] input[name="mcLineup-to"]:checked')?.value || null }));
    const ribbon = (cmd) => page.click(`[data-cmd="beginner.${cmd}"]:visible`);

    await page.evaluate(() => window.ccInput.run('modify.select'));
    await click(plate); await click(a, true); await click(b, true);
    let s = await state();
    ok(s.sel.join() === [plate, a, b].join(), space + ': three shapes selected by clicking: ' + s.sel);
    await ribbon('alignto');
    await page.waitForSelector('[data-lineup]:not([hidden])', { timeout: 10000 });
    s = await state();
    ok(s.to === 'all' && s.anchor === null && await page.isDisabled('[data-lineup-act="stack"]'), space + ': Line up…: the card, the whole selection chosen, Stack off');
    await page.check('[data-lineup] input[value="one"]');
    s = await state();
    ok(s.anchor === b, space + ': One shape: the one selected last is outlined (' + s.anchor + ')');
    await click(plate);
    s = await state();
    ok(s.anchor === plate && s.sel.length === 3 && /outlined shape stays/.test(await page.textContent('[data-lineup-note]')), space + ': a click on the flat box makes it the one that stays; all three stay selected');
    await page.screenshot({ path: path.join(OUT, `01-anchor-outlined-${space}.png`) });

    const before = await boxes();
    await ribbon('align-left');
    await page.waitForTimeout(500);
    let now = await boxes();
    s = await state();
    ok(near(now[1].min[0], before[0].min[0]) && near(now[2].min[0], before[0].min[0]) && JSON.stringify(now[0]) === JSON.stringify(before[0]), space + ': Align left: both left sides at ' + now[1].min[0].toFixed(3) + ' mm; the flat box has not moved (' + before[0].min[0].toFixed(3) + ' before, ' + now[0].min[0].toFixed(3) + ' after) — ' + s.msg);
    ok(s.anchor === plate, space + ': the choice is kept after an align');

    await page.click('[data-lineup-act="stack"]');
    await page.waitForTimeout(500);
    const stacked = await boxes();
    s = await state();
    const mid = (q, k) => (q.min[k] + q.max[k]) / 2;
    ok([1, 2].every((i) => near(stacked[i].min[2], stacked[0].max[2]) && near(mid(stacked[i], 0), mid(stacked[0], 0)) && near(mid(stacked[i], 1), mid(stacked[0], 1))) && JSON.stringify(stacked[0]) === JSON.stringify(before[0]), space + ': Stack, center: both on the top (z ' + stacked[1].min[2].toFixed(3) + ' mm) and centred — ' + s.msg);
    await page.screenshot({ path: path.join(OUT, `02-stacked-${space}.png`) });
    await page.keyboard.press('Control+z');
    await page.waitForTimeout(500);
    s = await state();
    ok(JSON.stringify(await boxes()) === JSON.stringify(now) && s.anchor === plate, space + ': one Ctrl+Z takes the stack back; the choice is kept');

    await page.fill('[data-lineup-gap]', '5');
    await page.click('[data-lineup-act="beside-right"]');
    await page.waitForTimeout(500);
    const side = await boxes();
    s = await state();
    const row = [side[1], side[2]].sort((p, q) => p.min[0] - q.min[0]);
    ok(near(row[0].min[0], side[0].max[0] + 5) && near(row[1].min[0], row[0].max[0] + 5) && JSON.stringify(side[0]) === JSON.stringify(before[0]), space + ': Beside right, gap 5: lefts at ' + row.map((q) => q.min[0].toFixed(3)).join(' and ') + ' mm, the flat box ends at ' + side[0].max[0].toFixed(3) + ' — ' + s.msg);
    await fit();
    await page.screenshot({ path: path.join(OUT, `03-beside-${space}.png`) });
    await page.fill('[data-lineup-gap]', 'wide');
    await page.click('[data-lineup-act="beside-left"]');
    await page.waitForTimeout(300);
    ok(/not a length/.test((await state()).msg) && JSON.stringify(await boxes()) === JSON.stringify(side), space + ': a gap that is not a length: said so, nothing moves');

    // the whole selection again: as before this row (the plate moves too when it is not the leftmost)
    await page.evaluate((id) => { const mc = window.modelcraft; mc.model.change('test', (mm) => { const q = mm.root.insts.get(id).m.slice(); q[12] -= 0.2; mm.root.insts.get(id).m = q; }); mc.afterHistory(); }, a);
    await page.waitForTimeout(300);
    const spread = await boxes();
    await page.check('[data-lineup] input[value="all"]');
    await ribbon('align-left');
    await page.waitForTimeout(500);
    const all = await boxes();
    const lo = Math.min(...spread.map((q) => q.min[0]));
    ok(all.every((q) => near(q.min[0], lo)) && (await state()).anchor === null, space + ': The whole selection, Align left: all three, the flat box too, meet the selection\'s left side (' + lo.toFixed(3) + ' mm)');

    // the choice ends with the selection; Stack from the ribbon without a choice shows it first and moves nothing
    await page.check('[data-lineup] input[value="one"]');
    await page.click('[data-lineup-close]');
    await fit();
    await page.evaluate((ids) => window.modelcraft.host.setSel(ids.map((id) => ({ t: 'i', id }))), [a, plate]);
    await page.waitForTimeout(500);
    s = await state();
    ok(s.anchor === null && !s.card, space + ': another selection: the choice is the whole selection again');
    const idle = await boxes();
    await ribbon('stack-center');
    await page.waitForTimeout(500);
    s = await state();
    ok(s.card && s.to === 'one' && s.anchor === plate && /press Stack or Beside again/.test(s.msg) && JSON.stringify(await boxes()) === JSON.stringify(idle), space + ': Stack on the ribbon first shows which shape stays, and moves nothing');
    await ribbon('stack-center');
    await page.waitForTimeout(500);
    const up = await boxes();
    ok(near(up[1].min[2], up[0].max[2]) && JSON.stringify(up[0]) === JSON.stringify(idle[0]), space + ': pressed again: stacked');
    await page.evaluate(() => window.modelcraft.model.dirty = false);
    await page.close();
  }
  ok(problems.length === 0, 'no console errors' + (problems.length ? ': ' + problems.join(' | ') : ''));
} finally {
  await browser.close();
  try { execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'down']); } catch { /* already gone */ }
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
