#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test. MW.1121: four more air terminal kinds (air valve, filter grille, sidewall register, wall cap) in the real /lab/bimcraft page:
 * Build › Equipment lists and places them, the equipment schedule lists them, Tag all untagged marks them as air terminals, a saved IFC reopens with four IfcAirTerminal.
 *   flock /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mwair --lab --timeout 600 -- tools/bimcraft-test/browser-mw-air-kinds.mjs   (shots in tmp/shots/mw-bim-1209/) */
import fs from 'node:fs';
import { start } from './mw-bim-harness.mjs';
const T = await start('mwair1121', 'mw1121');
const { page, ok, shot } = T;
page.setDefaultTimeout(120000); page.setDefaultNavigationTimeout(120000);
const marks = () => page.evaluate(() => window.bimcraftAnnos.marks());
const eqs = () => page.evaluate(() => window.bimcraftMepEq.state.eqs.map((e) => ({ guid: e.guid, id: e.id, kind: e.kind, x: e.x, y: e.y, z: e.z, values: e.values, ports: e.ports.map((p) => ({ name: p.name, at: p.at, axis: p.axis })) })));
const KINDS = [['air_valve', 1000, 2000], ['grille_filter', 2500, 2000], ['register_wall', 4000, 1000], ['wall_cap', 5500, 1000]];
try {
  await T.newPlan();
  await page.evaluate(() => { try { localStorage.removeItem('bimcraft.tagall'); } catch (e) { /* none */ } });
  console.log('== a room wall, then Build > Equipment');
  await T.tool('wall');
  for (const [x, y] of [[0, 0], [7000, 0]]) { await T.planClick(x, y); await T.settled(); }
  await page.keyboard.press('Escape'); await page.waitForTimeout(150);
  await page.click('[data-res-tools] summary');
  await page.click('[data-mtool="equip"]');
  const opts = await page.$$eval('[data-eq-kind] option', (o) => o.map((x) => [x.value, x.textContent]));
  console.log('   kinds: ' + opts.map((o) => o[1]).join(' | '));
  ok(['Air valve, round', 'Filter grille', 'Register, sidewall', 'Wall cap, outside'].every((n) => opts.some((o) => o[1] === n)), 'the Kind list holds the four new entries', opts.slice(-8));
  const zs = {};
  for (const [k, x, y] of KINDS) {
    await page.selectOption('[data-eq-kind]', k);
    await page.waitForTimeout(200);
    zs[k] = await page.inputValue('[data-eq-z]');
    if (k === 'grille_filter') {
      const lab = await page.$$eval('[data-eq-f="filter"] option', (o) => o.map((x) => x.textContent));
      ok(lab.join(',') === '25 mm,50 mm,100 mm', 'the filter depth choice reads in millimeters', lab);
      await page.selectOption('[data-eq-f="filter"]', '100');
    }
    await T.planClick(x, y); await T.settled();
    await page.click('[data-res-tools] summary').catch(() => {}); await page.click('[data-mtool="equip"]').catch(() => {});
  }
  console.log('   default heights: ' + JSON.stringify(zs));
  const E = await eqs();
  ok(E.length === 4 && KINDS.every(([k]) => E.some((e) => e.kind === k)), 'four pieces placed', E.map((e) => e.kind));
  const g = (k) => E.find((e) => e.kind === k);
  ok([g('air_valve'), g('grille_filter')].every((e) => e && e.z === 2700 && e.ports[0].axis[2] === 1), 'air valve and filter grille at 2700 with the neck up');
  ok(g('register_wall')?.z === 2100 && g('wall_cap')?.z === 2400, 'register at 2100 and wall cap at 2400', [g('register_wall')?.z, g('wall_cap')?.z]);
  ok([g('register_wall'), g('wall_cap')].every((e) => e && e.ports.length === 1 && e.ports[0].axis[2] === 0 && Math.abs(e.ports[0].axis[1]) === 1), 'the register and the wall cap port point horizontally', [g('register_wall')?.ports, g('wall_cap')?.ports]);
  ok(g('grille_filter')?.values.filter === '100', 'the filter depth chosen (100 mm) is kept', g('grille_filter')?.values);
  await shot('01-placed');

  console.log('== a duct drawn from the register port connects');
  const reg = g('register_wall'), rp = reg.ports[0].at;
  await page.click('[data-res-tools] summary'); await page.click('[data-mtool="duct"]');
  await T.planClick(rp[0], rp[1]); await T.planClick(rp[0], rp[1] + 1500); await page.keyboard.press('Enter'); await T.settled();
  const run = await page.evaluate(() => window.bimcraftMep.state.runs.map((r) => ({ ends: r.ends, system: r.system, shape: r.shape })));
  ok(run.length === 1 && run[0].ends[0]?.eq === reg.guid && run[0].ends[0]?.port === 'back', 'a duct started on the register port is fixed to it', run);
  await shot('02-duct');

  console.log('== the equipment schedule');
  await page.evaluate(() => document.querySelector('[data-msched-sec]')?.setAttribute('open', ''));
  await page.selectOption('[data-msched-kind]', 'mepeq');
  await page.waitForTimeout(600);
  const rows = await page.$$eval('[data-msched] tbody tr', (r) => r.map((x) => x.textContent.replace(/\s+/g, ' ').trim()));
  console.log('   rows: ' + JSON.stringify(rows));
  ok(['Air valve, round', 'Filter grille', 'Register, sidewall', 'Wall cap, outside'].every((n) => rows.some((r) => r.includes(n) && / × /.test(r))), 'the schedule lists the four with their sizes', rows);
  await shot('03-schedule');

  console.log('== Tag all untagged: air terminals, not equipment');
  await T.tool('tagAll');
  await page.evaluate(() => { for (const k of ['door', 'window', 'wall', 'fixture', 'equipment', 'duct', 'pipe']) { const c = document.querySelector('[data-all-' + k + ']'); if (c && c.checked) c.click(); } const c = document.querySelector('[data-all-terminal]'); if (c && !c.checked) c.click(); });
  await page.waitForTimeout(300);
  const info = await page.evaluate(() => document.querySelector('[data-all-info]')?.textContent || '');
  console.log('   info: ' + info);
  ok(/4 air terminals/.test(info), 'the panel counts four air terminals', info);
  await page.evaluate(() => document.querySelector('[data-all-ok]').click()); await T.settled();
  const M = await marks();
  ok(M.filter((x) => x.of === 'terminal').length === 4 && !M.some((x) => x.of === 'equipment'), 'four marks, each an air terminal and none equipment', M.map((x) => x.of));
  await shot('04-tagged');

  console.log('== save as IFC and open it again');
  const dl = page.waitForEvent('download', { timeout: 60000 });
  await page.evaluate(() => document.querySelector('[data-save]').click());
  const saved = await dl; const ifc = '/tmp/mw1121-saved.ifc'; await saved.saveAs(ifc);
  const txt = fs.readFileSync(ifc, 'latin1');
  const n = (txt.match(/=IFCAIRTERMINAL\(/g) || []).length;
  ok(n === 4, 'the file holds four IfcAirTerminal', n);
  ok(['Air valve', 'Filter grille', 'Sidewall register', 'Wall cap'].every((o) => txt.includes("'" + o + "'")), 'with their ObjectTypes');
  const tys = (txt.match(/=IFCAIRTERMINALTYPE\([^;]*;/g) || []).join(' ');
  ok(['DIFFUSER', 'GRILLE', 'REGISTER', 'LOUVRE'].every((p) => tys.includes('.' + p + '.')), 'and the types DIFFUSER, GRILLE, REGISTER, LOUVRE', tys.slice(0, 300));
  const before = E.map((e) => [e.kind, Math.round(e.x), Math.round(e.y), Math.round(e.z)]).sort().join(';');
  await page.goto('https://getcadcraft.com/lab/bimcraft', { waitUntil: 'load' });
  await page.waitForSelector('[data-file]', { state: 'attached', timeout: 60000 });
  await page.setInputFiles('[data-file]', ifc);
  await page.waitForFunction(() => !!window.bimcraftLive?.editor, null, { timeout: 90000 });
  await page.waitForTimeout(1500);
  await page.evaluate(() => document.querySelector('[data-rcpt-close]')?.click());
  if (!(await page.evaluate(() => !!window.bimcraftPlan?.state?.on))) await page.click('[data-model-toggle]');
  await page.waitForFunction(() => window.bimcraftPlan?.state?.on && window.bimcraftMepEq?.state?.eqs?.length >= 4, null, { timeout: 120000 });
  const E2 = await eqs();
  const after = E2.map((e) => [e.kind, Math.round(e.x), Math.round(e.y), Math.round(e.z)]).sort().join(';');
  ok(before === after, 'opened again: the four pieces are at the same places', [before, after]);
  await shot('05-reopened');
} catch (e) { T.ok(false, 'script error: ' + (e.stack || e).toString().slice(0, 500)); }
await T.finish();
