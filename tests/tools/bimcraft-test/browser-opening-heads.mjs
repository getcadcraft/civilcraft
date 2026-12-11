#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-opening-heads.mjs — MW.266 in the lab, headless: a wall opening 1000 × 2100 with a Half round, Arch, Rounded corners and Circle
 * head from Properties; the plan gap, the walls schedule's net area, the elevation, a section; a rise over half the width refused; a
 * reveal line in Quantities by finish; a lintel in the Lintels schedule and the section; Change to door (button, right-click) and
 * Change to opening with Undo; Save as IFC and open again; an older file opens flat.
 *   node tools/bimcraft-test/browser-opening-heads.mjs [--shots <dir>]        run as root (test admin session, never the shared login)
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d) + ')' : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'bimheads'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
const page = await ctx.newPage();
page.setDefaultTimeout(30000);
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text() + ' ' + (m.location()?.url || '')); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const shot = async (name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); } catch (e) { /* none */ } });
await page.reload({ waitUntil: 'networkidle' });
const settled = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
const at = async (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
const planClick = async (x, y, o) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 2 }); await page.mouse.click(px, py, o); await page.waitForTimeout(150); };
const undo = async () => { await page.click('[data-act="undo"]'); await settled(); await page.waitForTimeout(300); };
const seen = (sel) => page.locator(sel + ':visible').first();   // Properties is also kept, hidden, in the side panel
const set = async (sel, v) => { await seen(sel).fill(v); await seen(sel).press('Enter'); await settled(); await page.waitForTimeout(250); };
const head = async (kind) => { await seen('[data-ws-opening] [data-oh-head]').selectOption(kind); await settled(); await page.waitForTimeout(250); };
const holes = () => page.evaluate(() => window.bimcraftWallShape.readWallOpenings());
const doors = () => page.evaluate(() => window.bimcraftPlan.state.data.openings.map((o) => ({ guid: o.guid, kind: o.kind, width: o.width, height: o.height, offset: o.offset })));
const status = () => page.evaluate(() => document.querySelector('[data-status]')?.textContent || '');
/** The width of the gap in the drawn plan wall. */
const gap = () => page.evaluate(() => { const row = window.bimcraftPlan.view.scene.walls[0]; if (row.pieces.length !== 2) return 0; const xs = row.pieces.map((p) => p.map((q) => q[0])); xs.sort((a, b) => Math.min(...a) - Math.min(...b)); return Math.round((Math.min(...xs[1]) - Math.max(...xs[0])) * 10) / 10; });
const schedule = async (kind) => {
  await page.evaluate((k) => { const s = document.querySelector('[data-msched-kind]'); if (![...s.options].some((o) => o.value === k)) return; s.value = k; s.dispatchEvent(new Event('change', { bubbles: true })); }, kind);
  await page.waitForTimeout(500);
  return page.evaluate((k) => { const s = document.querySelector('[data-msched-kind]'); if (s.value !== k) return null; const sec = s.closest('section, details, [data-msched]') || s.parentElement.parentElement; const t = sec.querySelector('table') || document.querySelector('[data-msched-kind]').closest('.bc-right, aside, body').querySelector('table.bc-sched, table'); return t ? [...t.querySelectorAll('tr')].map((r) => [...r.children].map((c) => c.textContent.trim())) : null; }, kind);
};
const pickWall = async () => { await page.click('[data-mtool="select"]'); await settled(); await page.keyboard.press('Escape'); await planClick(600, 0); await seen('[data-ws-addopen]').waitFor(); };
const dim3d = async () => page.evaluate(() => { const S = window.bimcraftWallShape, w = window.bimcraftPlan.state.data.walls[0], b = S.bounds([S.keyOf(w.id)]); return b ? b.max.map((v, i) => v - b.min[i]) : null; });
const EV = {
  open: async (key) => { await page.evaluate((k) => window.bimcraftElevEdit.open(k), key); await page.waitForSelector('[data-ev-dialog]'); await page.waitForTimeout(700); },
  close: async () => { await page.evaluate(() => window.bimcraftElevEdit.close()); await page.waitForTimeout(250); },
};
try {
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Heads'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(300);
  await page.click('[data-mtool="wall"]');
  for (const [x, y] of [[0, 0], [5000, 0]]) { await planClick(x, y); await settled(); }
  await page.keyboard.press('Escape'); await settled();

  console.log('== 1. a 1000 x 2100 opening, Head: Half round');
  await pickWall();
  await seen('[data-ws-addopen]').click(); await settled(); await pickWall();
  await set('[data-ws-ow]', '1000'); await set('[data-ws-ooff]', '2000'); await set('[data-ws-oh]', '2100');
  let o = (await holes())[0];
  ok(o && Math.abs(o.width - 1000) < 0.5 && Math.abs(o.height - 2100) < 0.5 && !o.head, 'opening 1000 x 2100, flat', o && [o.width, o.height]);
  const flatWalls = await schedule('walls');
  const gap0 = await gap();
  await head('halfround');
  o = (await holes())[0];
  ok(o.head?.kind === 'halfround', 'Half round picked in Properties', o.head);
  const gap1 = await gap();
  ok(Math.abs(gap0 - 1000) < 1 && Math.abs(gap1 - 1000) < 1, 'the plan gap is still 1000 wide', [gap0, gap1]);
  const roundWalls = await schedule('walls');
  console.log('       walls schedule flat:  ' + JSON.stringify(flatWalls?.slice(0, 2)));
  console.log('       walls schedule round: ' + JSON.stringify(roundWalls?.slice(0, 2)));
  const netOf = (t) => parseFloat(String(t?.[1]?.[6] || '').replace(/[^0-9.]/g, ''));
  const grossOf = (t) => parseFloat(String(t?.[1]?.[4] || '').replace(/[^0-9.]/g, ''));
  ok(Math.abs(grossOf(roundWalls) - netOf(roundWalls) - 1.99) < 0.011 && Math.abs(grossOf(flatWalls) - netOf(flatWalls) - 2.1) < 0.011, 'Walls schedule: deductions 2.10 m2 flat, 1.99 m2 half round', [netOf(flatWalls), netOf(roundWalls)]);
  ok(Array.isArray(await dim3d()), 'the wall is in the 3D view');
  await page.click('[data-model-layout="3d"]').catch(() => {}); await page.waitForTimeout(1200); await shot('1-3d-halfround');
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(300);
  await pickWall(); await shot('1-props');
  await EV.open('elevation:south');
  let paths = await page.$$eval('path[data-ws-vo]', (p) => p.map((x) => { const b = x.getBBox(); return [Math.round(b.width), Math.round(b.height), x.getAttribute('d').split('L').length]; }));
  ok(paths.length === 1 && paths[0][0] === 1000 && paths[0][1] === 2100 && paths[0][2] > 20, 'south elevation: the opening has a round outline 1000 x 2100', paths);
  await shot('1-elevation');
  await EV.close();

  console.log('== 2. Arch rise 200, Rounded 150, Circle 800, and a rise over half the width');
  await pickWall();
  await head('arch'); await set('[data-oh-rise]', '200');
  ok((await holes())[0].head?.rise === 200, 'arch with rise 200', (await holes())[0].head);
  await shot('2-arch');
  await set('[data-oh-rise]', '600');
  const said = await status();
  ok((await holes())[0].head?.rise === 200 && /half the opening/.test(said), 'a rise of 600 is refused in words, nothing changes', said);
  await pickWall(); await head('rounded');
  await set('[data-oh-radius]', '150');
  ok((await holes())[0].head?.radius === 150, 'rounded corners 150', (await holes())[0].head);
  await EV.open('elevation:south'); await shot('2-rounded'); await EV.close(); await pickWall();
  await head('circle'); await set('[data-oh-dia]', '800');
  o = (await holes())[0];
  ok(o.head?.kind === 'circle' && Math.abs(o.width - 800) < 0.5 && Math.abs(o.height - 800) < 0.5, 'circle 800', [o.head, o.width, o.height]);
  ok((await page.locator('[data-oh-lintel]:visible').count()) === 0, 'a circle offers no lintel');
  await EV.open('elevation:south'); await shot('2-circle'); await EV.close();
  await undo(); await undo(); await undo(); await undo();   // circle size, circle, rounded, arch (the typed 200 and 150 were what the list started with)
  o = (await holes())[0];
  ok(o.head?.kind === 'halfround', 'Undo goes back to the half round', o.head);

  console.log('== 3. a reveal and a lintel');
  await pickWall();
  await set('[data-oh-reveal]', 'Plaster');
  const fin = await schedule('finishtotals');
  const line = fin?.find((r) => r[0] === 'Plaster');
  console.log('       ' + JSON.stringify(line));
  ok(line && /reveals/i.test(line[1]) && Math.abs(parseFloat(line[2]) - 0.88) < 0.011, 'Quantities by finish: Plaster, Opening reveals, 0.88 m2 ((2 x 1600 + 500 pi) x 184)', line);
  await shot('3-finish-schedule');
  await pickWall();
  await set('[data-oh-lintel]', '200'); await set('[data-oh-bearing]', '150'); await set('[data-oh-material]', 'Concrete');
  o = (await holes())[0];
  ok(o.lintel?.height === 200 && o.lintel.bearing === 150 && o.lintel.material === 'Concrete', 'lintel 200 high, 150 bearing', o.lintel);
  const lint = await schedule('lintels');
  console.log('       ' + JSON.stringify(lint?.slice(0, 2)));
  ok(lint && lint[1]?.includes('1300') && lint[1].includes('Concrete'), 'the Lintels schedule counts it: 1300 long', lint?.[1]);
  await shot('3-lintel-schedule');
  await page.click('[data-mtool="section"]'); await settled();
  await planClick(2500, -1500); await planClick(2500, 1500); await settled(); await page.waitForTimeout(400);
  await page.keyboard.press('Escape');
  const secKey = await page.evaluate(() => document.querySelector('[data-pb-plot^="section:"]')?.dataset.pbPlot || null);
  ok(!!secKey, 'a section drawn across the opening', secKey);
  await EV.open(secKey);
  const cuts = await page.evaluate(() => (window.bimcraftElevEdit.state.view?.cuts || []).map((c) => ({ cls: c.cls, y: c.loops.map((l) => [Math.round(Math.min(...l.map((q) => q[1]))), Math.round(Math.max(...l.map((q) => q[1])))]) })));
  console.log('       cuts ' + JSON.stringify(cuts));
  ok(cuts.some((c) => /beam/i.test(c.cls) && c.y.some(([a, b]) => Math.abs(a - 2100) <= 2 && Math.abs(b - 2300) <= 2)), 'the section cuts the lintel from 2100 to 2300', cuts);
  ok(cuts.some((c) => /wall/i.test(c.cls) && c.y.some(([a]) => Math.abs(a - 2300) <= 2)), 'and the wall starts again above it', cuts);
  await shot('3-section');
  await EV.close();
  await EV.open('elevation:south'); await shot('3-elevation-lintel'); await EV.close();
  await page.click('[data-model-layout="3d"]').catch(() => {}); await page.waitForTimeout(1200); await shot('3-3d-lintel');
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(300);

  console.log('== 5. Save as IFC and open again');
  const dl = page.waitForEvent('download', { timeout: 60000 });
  await page.evaluate(() => document.querySelector('[data-save]').click());
  const file = path.join(os.tmpdir(), 'mw266-heads.ifc');
  await (await dl).saveAs(file);
  const text = fs.readFileSync(file, 'utf8');
  ok(/IFCARCINDEX/.test(text) && /CadCraft_OpeningShape/.test(text), 'the saved IFC has the arc profile and the settings');
  const open = async (f) => { await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' }); await page.setInputFiles('[data-file]', f); await page.waitForTimeout(2500); await page.waitForFunction(() => window.bimcraftModelUi || window.bimcraftPlan || document.querySelector('[data-model-layout="plan"]'), null, { timeout: 60000 }); const on = await page.$('[data-plan-wrap]:not([hidden])'); if (!on) await page.evaluate(() => (document.querySelector('[data-model-toggle]') || document.querySelector('[data-act="draw"]'))?.click()); await page.waitForSelector('[data-plan-wrap]:not([hidden])', { timeout: 60000 }); await settled(); await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(400); };
  await open(file);
  o = (await holes())[0];
  ok(o?.head?.kind === 'halfround' && o.lintel?.height === 200 && o.reveal?.finish === 'Plaster', 'opened again: still a half round, with its reveal and lintel', o && [o.head, o.lintel, o.reveal]);
  await EV.open('elevation:south');
  paths = await page.$$eval('path[data-ws-vo]', (p) => p.map((x) => x.getAttribute('d').split('L').length));
  ok(paths.length === 1 && paths[0] > 20, 'and its elevation is round', paths);
  await shot('5-reopened');
  await EV.close();
  const old = path.join(os.tmpdir(), 'mw266-older.ifc');
  fs.writeFileSync(old, text.replace(/CadCraft_OpeningShape/g, 'Other_OpeningShape'));
  await open(old);
  o = (await holes())[0];
  ok(o && !o.head && !o.lintel, 'a file without the new settings opens with a flat head', o && [o.head, o.lintel]);
  await open(file);

  console.log('== 4. Change to door, Undo, right-click, door to opening');
  await pickWall();
  await seen('[data-ws-opening] [data-oh-todoor]').click(); await settled(); await page.waitForTimeout(500);
  let d = await doors();
  const note = await status();
  ok(d.length === 1 && d[0].kind === 'door' && Math.abs(d[0].width - 1000) < 0.5 && Math.abs(d[0].height - 2100) < 0.5 && !(await holes()).length, 'Change to door: a door of 1000 x 2100 in the opening', d);
  console.log('       status: ' + note);
  await shot('4-door');
  await undo();
  ok(!(await doors()).length && (await holes())[0]?.head?.kind === 'halfround', 'one Undo: the half-round opening is back');
  await page.keyboard.press('Escape'); await page.click('[data-mtool="select"]'); await settled();
  await planClick(2500, 0, { button: 'right' }); await page.waitForTimeout(300);
  const menu = await page.$$eval('[data-bc-rclick] [role="menuitem"]', (b) => b.map((x) => x.dataset.cmd));
  ok(menu.includes('opening.todoor') && menu.includes('opening.towindow'), 'right-click on the opening: Change to door, Change to window', menu);
  await shot('4-rclick');
  await page.click('[data-bc-rclick] [data-cmd="opening.towindow"]'); await settled(); await page.waitForTimeout(500);
  d = await doors();
  ok(d.length === 1 && d[0].kind === 'window', 'a window from the right-click menu', d);
  await undo();
  await planClick(2500, 0, { button: 'right' }); await page.waitForTimeout(300);
  await page.click('[data-bc-rclick] [data-cmd="opening.todoor"]'); await settled(); await page.waitForTimeout(500);
  await page.keyboard.press('Escape'); await settled();
  await planClick(2100, 0, { button: 'right' }); await page.waitForTimeout(300);
  let m2 = await page.$$eval('[data-bc-rclick] [role="menuitem"]', (b) => b.map((x) => x.dataset.cmd));
  ok(m2.includes('opening.toopening'), 'right-click on the door: Change to opening', m2);
  if (m2.includes('opening.toopening')) await page.click('[data-bc-rclick] [data-cmd="opening.toopening"]');
  await settled(); await page.waitForTimeout(500);
  o = (await holes())[0];
  ok(!(await doors()).length && o && Math.abs(o.width - 1000) < 0.5 && Math.abs(o.height - 2100) < 0.5 && Math.abs((await gap()) - 1000) < 1, 'the door is gone, the 1000 x 2100 hole stays', o && [o.width, o.height]);
  await shot('4-back-to-opening');
  await undo();
  ok((await doors()).length === 1 && !(await holes()).length, 'one Undo brings the door back');
  const real = problems.filter((p) => !/status of 429/.test(p));   // the server's rate limit on the test's many page loads
  if (real.length < problems.length) console.log('       rate limited: ' + problems.filter((p) => /status of 429/.test(p)).join(' | '));
  ok(real.length === 0, 'no console errors', real.slice(0, 5));
} catch (e) { fail++; console.log('  FAIL ' + e.message.split('\n').slice(0, 6).join(' | ')); console.log(problems.slice(0, 5)); await shot('zz-error'); }
await browser.close();
console.log(`\n${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
