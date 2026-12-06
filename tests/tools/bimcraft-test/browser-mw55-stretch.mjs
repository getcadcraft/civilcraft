#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw55-stretch.mjs — MW.55 in the real page, /lab, headless: a ceiling set to Stretch ceiling shows strips, seams, film to order, profile and bars,
 * corners, platforms and the finished height in Properties; the ceiling plan draws the seam dashed and Strips run turns it; three lights make 3 platforms,
 * one moved out 2; the Stretch ceilings schedule; a panel-grid ceiling is unchanged.
 *   nice -n 10 timeout 600 flock /var/lock/cmp-browser.lock node tools/bimcraft-test/browser-mw55-stretch.mjs [--shots <dir>]      run as root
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
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'bimmw55s'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
const page = await ctx.newPage();
let rid = 0;
const call = async (name, args) => { const x = await page.evaluate(([m, p, i]) => window.bimcraftControl.handle({ jsonrpc: '2.0', id: i, method: m, params: p }, 'mw55'), ['tools/call', { name, arguments: args }, ++rid]); return x?.result ?? { isError: true, content: [{ text: JSON.stringify(x) }] }; };
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const throttled = new Set();
page.on('response', (r) => { if (r.status() === 429) throttled.add(r.url()); });
await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); localStorage.setItem('cc-autofocus', 'off'); localStorage.removeItem('bimcraft.walls'); } catch (e) { /* none */ } });
await page.reload({ waitUntil: 'networkidle' });
const quiet = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
const settled = async () => { await quiet(); await page.waitForTimeout(350); await quiet(); };
const at = async (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
const planClick = async (x, y, o) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 2 }); await page.mouse.click(px, py, o); };
const walls = () => page.evaluate(() => window.bimcraftPlan.state.data.walls.map((w) => ({ guid: w.guid, a: w.a, b: w.b, t: w.t, len: w.len })));
const near = (a, b, e = 0.5) => Math.abs(a - b) <= e;
const tool = async (menu, name) => { if (menu && !(await page.isVisible(`[data-mtool="${name}"]`))) { await page.click(`[${menu}] > summary`); } await page.click(`[data-mtool="${name}"]`); await settled(); };
const setField = async (sel, v) => { await page.fill(sel, v); await page.press(sel, 'Enter'); await settled(); };

const rebuilt = () => page.waitForFunction(() => !/Working/.test(document.body.innerText.slice(0, 200000)), null, { timeout: 90000 }).catch(() => {});
const undo = async () => { await page.click('[data-act="undo"]'); await page.waitForTimeout(400); await rebuilt(); await settled(); };
const ceilings = () => page.evaluate(() => window.bimcraftPlan.state.data.derived.ceilings.map((c) => ({ id: c.id, guid: c.guid, pattern: c.pattern, gridX: c.gridX, gridY: c.gridY, gridAngle: c.gridAngle, gridU: c.gridU, gridV: c.gridV })));
const thin = () => page.evaluate(() => window.bimcraftPlan.view.scene.symbols.reduce((n, s) => n + (s.thin ? s.thin.length : 0), 0));
const kindShown = async (k) => { await page.selectOption('[data-model-viewkind]', k); await settled(); await page.waitForTimeout(300); };
const num = (s) => Number(String(s).replace(/[^0-9.]/g, ''));
const txt = (sel) => page.evaluate((s) => document.querySelector(s)?.textContent ?? null, sel);
const pick = async (id) => { await page.click('[data-mtool="select"]'); await settled(); await page.evaluate((i) => { const api = window.bimcraftGrids.api; api.host.select([api.kb() + i]); }, id); await page.waitForSelector('[data-mp-cekind]', { timeout: 15000 }); };
const dashed = () => page.evaluate(() => window.bimcraftPlan.view.scene.symbols.flatMap((s) => s.dashed || []));
try {
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Stretch'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(300);
  await tool('data-wall-shapes', 'wrect');
  await planClick(0, 0); await planClick(5000, 4000); await settled();
  await kindShown('rcp');
  await page.click('[data-rcp-fill]'); await settled();
  const C0 = await ceilings();
  ok(C0.length === 1, 'one ceiling made');
  // a panel-grid ceiling first: its picture and numbers, to compare at the end
  await page.click('[data-mtool="cegrid"]'); await settled();
  await page.selectOption('[data-cegrid-preset]', '600x600');
  await planClick(300, 300); await settled();
  const gridThin = await thin();
  ok(gridThin > 20, 'panel grid drawn on the plain ceiling', gridThin);
  await pick(C0[0].id);
  const panels0 = await txt('[data-mp-cepanels]');
  await shot('1-grid-before');

  console.log('== Step 1: set to Stretch ceiling');
  await page.selectOption('[data-mp-cekind]', 'stretch'); await settled();
  await pick(C0[0].id);
  ok(await page.isVisible('[data-mp-cefilm]') && await page.isVisible('[data-mp-ceshrink]') && await page.isVisible('[data-mp-cebar]') && await page.isVisible('[data-mp-cedrop]') && await page.isVisible('[data-mp-cedir]'), 'the stretch settings show');
  ok(!(await page.isVisible('[data-mp-cepat]')), 'a stretch ceiling has no panel pattern row');
  ok(num(await page.inputValue('[data-mp-cefilm]')) === 3200 && num(await page.inputValue('[data-mp-ceshrink]')) === 7 && num(await page.inputValue('[data-mp-cebar]')) === 2500, 'defaults: film 3200, shrink 7, bars 2500');
  const strips = await txt('[data-mp-ststrips]'), seams = await txt('[data-mp-stseams]'), film = await txt('[data-mp-stfilm]'), prof = await txt('[data-mp-stprofile]'), cor = await txt('[data-mp-stcorners]'), plat = await txt('[data-mp-stplat]'), fin = await txt('[data-mp-stfin]');
  console.log('   read-outs:', JSON.stringify({ strips, seams, film, prof, cor, plat, fin }));
  ok(/^2, running along y/.test(strips), 'about 5 x 4 with 3.20 m film: 2 strips; the tie goes to the shorter seams, so along y', strips);
  const seamLen = num(seams);
  ok(seamLen > 3800 && seamLen < 4100, 'one seam about as long as the short side (4 m)', seams);
  const perim = num(prof.split(',')[0]), bars = num(prof.split(',')[1]);
  ok(bars === Math.ceil(perim / 2500 - 1e-9), 'bars = perimeter / 2.50 m rounded up', prof);
  ok(/4 inside, 0 outside/.test(cor), 'a plain rectangle: 4 inside, 0 outside', cor);
  ok(num(fin) === 3000 || num(fin) > 2000, 'finished height shown', fin);
  ok(/7 % shrink/.test(film), 'film to order says the shrink percent', film);
  await shot('2-stretch-props');

  console.log('== Step 7: the ceiling plan draws the seam dashed; Strips run turns it');
  let d = await dashed();
  ok(d.length === 1 && Math.abs(d[0][0] - d[0][2]) < 1 && Math.abs(d[0][1] - d[0][3]) > 3000, 'one dashed seam, running north-south (strips run along y)', d);
  ok(await thin() === 0, 'no panel grid on a stretch ceiling', await thin());
  await shot('3-seam-v');
  await page.selectOption('[data-mp-cedir]', 'u'); await settled();
  await pick(C0[0].id);
  d = await dashed();
  ok(d.length === 1 && Math.abs(d[0][1] - d[0][3]) < 1 && Math.abs(d[0][0] - d[0][2]) > 4000, 'Strips run along x: the seam turns east-west and is longer', d);
  ok(num(await txt('[data-mp-stseams]')) > 4600, 'the seam length read-out follows', await txt('[data-mp-stseams]'));
  await shot('4-seam-u');
  await page.selectOption('[data-mp-cedir]', ''); await settled(); await pick(C0[0].id);

  console.log('== Step 5: lights and platforms');
  await kindShown('plan');
  await page.click('[data-mtool="electrical"]'); await page.waitForSelector('[data-res-elkind]');
  await page.selectOption('[data-res-elkind]', 'luminaire');
  for (const p of [[1000, 1000], [2500, 2000], [4000, 3000]]) { await planClick(p[0], p[1]); await settled(); }
  const lights = await page.evaluate(() => window.bimcraftRes.state.devs.filter((x) => x.kind === 'luminaire').map((x) => ({ guid: x.guid, at: x.at })));
  ok(lights.length === 3, 'three lights placed with the Electrical tool', lights.length);
  await kindShown('rcp'); await pick(C0[0].id);
  ok(await txt('[data-mp-stplat]') === '3', 'three lights in the ceiling: 3 platforms', await txt('[data-mp-stplat]'));
  // move one light out of the room: the Electrical module's own change (one undo step) committed through the page's editor
  await kindShown('plan');
  await page.evaluate(async ([guid]) => {
    const src = [...document.scripts].map((x) => x.src).find((n) => /\/bimcraft\/dev\/[^/]+\.js/.test(n));
    const E = await import(src.replace(/[^/?]+\.js/, 'res-elec.js'));
    window.bimcraftRes.api.commit(E.changeDevice(guid, { at: [9000, 2000] }), { label: 'Move', verb: 'moved' });
  }, [lights[1].guid]);
  await settled();
  const at1 = await page.evaluate((g) => window.bimcraftRes.state.devs.find((x) => x.guid === g)?.at, lights[1].guid);
  ok(at1 && at1[0] > 8000, 'one light moved out of the room', at1);
  await kindShown('rcp');
  await pick(C0[0].id);
  ok(await txt('[data-mp-stplat]') === '2', 'after moving one out: 2 platforms', await txt('[data-mp-stplat]'));

  console.log('== Step 6: the schedule');
  await page.evaluate(() => { const dd = document.querySelector('[data-msched-sec]'); if (dd && dd.tagName === 'DETAILS') dd.open = true; });
  await page.waitForSelector('[data-msched-kind]', { state: 'attached', timeout: 15000 });
  const opts = await page.$$eval('[data-msched-kind] option', (o) => o.map((x) => x.value));
  ok(opts.includes('stretch'), 'the schedule list has Stretch ceilings', opts);
  await page.selectOption('[data-msched-kind]', 'stretch'); await page.waitForTimeout(600);
  const sched = await page.textContent('[data-msched]');
  console.log('   schedule text:', sched.replace(/\s+/g, ' ').slice(0, 400));
  ok(/Film to order/.test(sched) && /Platforms/.test(sched) && /Finished height/.test(sched), 'the schedule has the columns', sched.slice(0, 200));
  const rowCells = await page.$$eval('[data-msched] tbody tr:first-child td', (c) => c.map((x) => x.textContent.trim()));
  ok(rowCells.length >= 10 && rowCells[2] === '2' && rowCells[9] === '2', 'row: 2 strips and 2 platforms', rowCells);
  await shot('5-schedule');

  console.log('== Step 7: the file keeps it');
  await pick(C0[0].id);
  await setField('[data-mp-cefilm]', '3000'); await pick(C0[0].id); await setField('[data-mp-ceshrink]', '5'); await pick(C0[0].id);
  ok(/5 % shrink/.test(await txt('[data-mp-stfilm]')), 'film to order follows the shrink percent typed', await txt('[data-mp-stfilm]'));
  const kept = await page.evaluate(() => { const c = window.bimcraftPlan.state.data.derived.ceilings[0]; return [c.ceilingKind, c.filmWidth, c.shrink, c.barLength, c.direction]; });
  ok(kept[0] === 'stretch' && kept[1] === 3000 && kept[2] === 5, 'the kind and settings are in the model data', kept);

  console.log('== Step 8: back to a panel-grid ceiling, the grid is as before');
  await pick(C0[0].id);
  await page.selectOption('[data-mp-cekind]', ''); await settled(); await pick(C0[0].id);
  ok(await thin() === gridThin, 'the same panel grid lines are drawn again', [await thin(), gridThin]);
  ok(await txt('[data-mp-cepanels]') === panels0, 'the same panel count', [await txt('[data-mp-cepanels]'), panels0]);
  await shot('6-grid-after');
} catch (e) { fail++; console.log('  FAIL exception: ' + e.message); await shot('error'); }
const real = problems.filter((p) => !/favicon|Failed to load resource.*(404|429)/.test(p));
ok(real.length === 0, 'no page errors', real.slice(0, 3));
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
