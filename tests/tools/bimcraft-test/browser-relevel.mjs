#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test. MW.619: Level and material in Properties in the real /lab/bimcraft page: pick a room's walls and a column, move them to another level
 * (keep the height, then keep the offset), one Undo, set a material, a refusal with the reason.
 *   flock /var/lock/cadcraft-browser.lock nice -n 10 timeout 290 node tools/bimcraft-test/browser-relevel.mjs   (as root; shots in tmp/shots/mw-bim-1209/) */
import { start } from './mw-bim-harness.mjs';
const T = await start('mwbim619', 'mw619');
const { page, ok, shot } = T;
page.setDefaultTimeout(90000);
const data = () => page.evaluate(() => { const S = window.bimcraftPlan.state.data; return { levels: S.levels.map((l) => ({ g: l.guid, n: l.name, id: l.id, e: Math.round(l.elevation) })), walls: S.walls.map((w) => ({ g: w.guid, st: w.storey, base: Math.round(w.baseOffset), h: Math.round(w.height) })) }; });
const status = () => page.evaluate(() => document.querySelector('[data-status]')?.textContent || '');
const pickAll = () => page.evaluate(() => { const S = window.bimcraftPlan.state.data, kb = window.bimcraftRes.api.kb(); window.bimcraftVis.pick([...S.walls.map((w) => kb + w.id)]); });
try {
  await T.ctx.addInitScript(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); localStorage.setItem('bimcraft.settings', JSON.stringify({ assistants: { enabled: true, groups: ['read', 'edit'] } })); } catch { /* another origin */ } });   // the assistants hook (step 10) needs Settings › Assistants on
  await T.newPlan();
  await T.tool('wall');
  for (const [x, y] of [[0, 0], [6000, 0], [6000, 4000], [0, 4000], [0, 0]]) { await T.planClick(x, y); await T.settled(); }
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  let d0 = await data();
  console.log('   levels: ' + JSON.stringify(d0.levels));
  if (d0.levels.length < 2) {
    await page.evaluate(async () => { const m = await import('/assets/apps/bimcraft/dev/model-ops.js'); const ed = window.bimcraftLive?.editor || window.bimcraftRes?.api?.ed?.(); const top = Math.max(...window.bimcraftPlan.state.data.levels.map((l) => l.elevation)); ed.modelChange(m.newLevel({ name: 'Level Up', elevation: top + 3000, height: 3000 })); });
    await T.settled(); await page.waitForTimeout(800);
    d0 = await data();
  }
  ok(d0.walls.length === 4 && d0.levels.length >= 2, 'a room of four walls and two levels', d0.levels);
  const home = d0.walls[0].st, other = d0.levels.find((l) => l.id !== home);
  console.log('== 1. the block is in Properties');
  await pickAll(); await page.waitForTimeout(700);
  ok(await page.locator('[data-model-relevel]').count() === 1, 'Properties has the Level and material block');
  ok(await page.locator('[data-relevel-level] option').count() >= 3, 'the level list holds the levels');
  await shot('01-block');
  console.log('== 2. move to another level, keeping the height');
  await page.selectOption('[data-relevel-level]', other.g);
  await page.selectOption('[data-relevel-keep]', 'height');
  await page.click('[data-relevel-move]'); await T.settled(); await page.waitForTimeout(800);
  const d1 = await data();
  console.log('   status: ' + await status() + ' ' + JSON.stringify(d1.walls[0]));
  const home0 = d0.levels.find((l) => l.id === home);
  ok(d1.walls.every((w) => w.st === other.id), 'all four walls are on the other level now', d1.walls);
  ok(d1.walls.every((w) => Math.abs(w.base - (home0.e - other.e)) <= 1), 'the walls kept their height in the building (base offset ' + (home0.e - other.e) + ')', d1.walls.map((w) => w.base));
  ok(/4/.test(await status()) && /moved/i.test(await status()), 'the status line says 4 elements moved', await status());
  await shot('02-moved');
  console.log('== 3. one Undo');
  await page.keyboard.press('Control+z'); await T.settled(); await page.waitForTimeout(600);
  const d2 = await data();
  ok(d2.walls.every((w) => w.st === home && w.base === 0), 'one Undo puts the walls back on their level', d2.walls);
  console.log('== 4. keep the offset');
  await pickAll(); await page.waitForTimeout(600);
  await page.selectOption('[data-relevel-level]', other.g);
  await page.selectOption('[data-relevel-keep]', 'offset');
  await page.click('[data-relevel-move]'); await T.settled(); await page.waitForTimeout(800);
  const d3 = await data();
  ok(d3.walls.every((w) => w.st === other.id && w.base === 0), 'on the other level with offset 0', d3.walls);
  console.log('== 5. a refusal: already there');
  await pickAll(); await page.waitForTimeout(600);
  await page.selectOption('[data-relevel-level]', other.g);
  await page.click('[data-relevel-move]'); await page.waitForTimeout(700);
  ok(/already there/i.test(await status()), 'the reason is named: already there', await status());
  ok(await page.locator('[data-relevel-level]').count() === 1 && /Choose a level|Level/.test(await page.textContent('[data-model-relevel]')), 'the block is still there');
  console.log('== 6. material');
  const n0 = await page.locator('[data-relevel-material] option').count();
  ok(n0 >= 2, 'the material list holds the project materials', n0);
  await page.selectOption('[data-relevel-material]', { index: 1 });
  await page.click('[data-relevel-setmat]'); await page.waitForTimeout(800);
  ok(/layers/i.test(await status()), 'walls made of layers by their type are named with the reason', await status());
  await shot('03-material');
  ok(!/relevel\./.test(await status()), 'no raw string key in the status line', await status());
  console.log('== 7. a column takes the material');
  const colKey = await page.evaluate(async () => {
    const m = await import('/assets/apps/bimcraft/dev/model-columns.js'), W = await import('/assets/apps/bimcraft/dev/model-write.js'), ed = window.bimcraftLive?.editor || window.bimcraftRes.api.ed();
    const st = window.bimcraftPlan.state.data.levels[1];
    ed.modelChange(m.placeColumns({ storey: st.guid, points: [[3000, 2000]], width: 300, depth: 300 }));
    const c = m.readColumns(new W.ModelWriter(ed.W, ed.api, ed.mid))[0];
    return window.bimcraftRes.api.kb() + c.id;
  });
  await T.settled(); await page.waitForTimeout(600);
  await page.evaluate((k) => window.bimcraftVis.pick([k]), colKey); await page.waitForTimeout(700);
  await page.selectOption('[data-relevel-material]', { index: 1 });
  const matName = await page.evaluate(() => { const s = document.querySelector('[data-relevel-material]'); return s.options[s.selectedIndex].textContent; });
  await page.click('[data-relevel-setmat]'); await T.settled(); await page.waitForTimeout(800);
  console.log('   status: ' + await status());
  ok(new RegExp('is now ' + matName.replace(/[()]/g, '.')).test(await status()), 'the status line says the column has the material ' + matName, await status());
  await shot('04-column-material');
  await page.keyboard.press('Escape');
  console.log('== 8. a stair and a railing move to another level (keep offset); Undo');
  const st0 = await page.evaluate(async () => {
    const S = await import('/assets/apps/bimcraft/dev/res-stair.js'), R = await import('/assets/apps/bimcraft/dev/res-railing.js'), W = await import('/assets/apps/bimcraft/dev/model-write.js'), ed = window.bimcraftLive?.editor || window.bimcraftRes.api.ed();
    const lv = window.bimcraftPlan.state.data.levels.slice().sort((a, b) => a.elevation - b.elevation)[0];
    ed.modelChange(S.placeStair({ level: lv.guid, start: [1000, 500], angle: 0, kind: 'straight' }));
    ed.modelChange(R.placeRailing({ level: lv.guid, points: [[2000, 2000], [4000, 2000]], height: 1000, kind: 'guard' }));
    const w = new W.ModelWriter(ed.W, ed.api, ed.mid), s = S.readStairs(w)[0], r = R.readRailings(w)[0], kb = window.bimcraftRes.api.kb();
    return { keys: [kb + s.id, kb + r.id], from: lv.id, to: window.bimcraftPlan.state.data.levels.find((l) => l.id !== lv.id && l.elevation > lv.elevation).guid };
  });
  await T.settled(); await page.waitForTimeout(600);
  const where = () => page.evaluate(async () => {
    const S = await import('/assets/apps/bimcraft/dev/res-stair.js'), R = await import('/assets/apps/bimcraft/dev/res-railing.js'), W = await import('/assets/apps/bimcraft/dev/model-write.js'), ed = window.bimcraftLive?.editor || window.bimcraftRes.api.ed();
    const w = new W.ModelWriter(ed.W, ed.api, ed.mid); return { st: S.readStairs(w)[0].storey, rl: R.readRailings(w)[0].storey };
  });
  await page.evaluate((k) => window.bimcraftVis.pick(k), st0.keys); await page.waitForTimeout(700);
  await page.selectOption('[data-relevel-level]', st0.to); await page.selectOption('[data-relevel-keep]', 'offset');
  await page.click('[data-relevel-move]'); await T.settled(); await page.waitForTimeout(800);
  const w1 = await where();
  console.log('   status: ' + await status());
  ok(w1.st !== st0.from && w1.rl !== st0.from && w1.st === w1.rl, 'the stair and the railing are on the other level', { w1, from: st0.from });
  await shot('05-stair-railing-moved');
  await page.keyboard.press('Control+z'); await T.settled(); await page.waitForTimeout(600);
  const w2 = await where();
  ok(w2.st === st0.from && w2.rl === st0.from, 'one Undo puts them back', w2);
  console.log('== 9. stair with keep height: skipped with the reason');
  await page.evaluate((k) => window.bimcraftVis.pick([k[0]]), st0.keys); await page.waitForTimeout(700);
  await page.selectOption('[data-relevel-level]', st0.to); await page.selectOption('[data-relevel-keep]', 'height');
  await page.click('[data-relevel-move]'); await page.waitForTimeout(800);
  ok(/no height to keep/i.test(await status()), 'the reason is named', await status());
  console.log('== 10. assistant: elements_set size on doors (dry run, then real, one Undo)');
  const door = await page.evaluate(async () => {
    const O = await import('/assets/apps/bimcraft/dev/model-ops.js'), MW = await import('/assets/apps/bimcraft/dev/model-walls.js'), MO = await import('/assets/apps/bimcraft/dev/model-openings.js'), W = await import('/assets/apps/bimcraft/dev/model-write.js'), ed = window.bimcraftLive?.editor || window.bimcraftRes.api.ed();
    const w0 = MW.readWalls(new W.ModelWriter(ed.W, ed.api, ed.mid))[0];
    ed.modelChange(O.placeOpening({ wall: w0.guid, typeKey: 'door-single', offset: 1500, width: 900 }));
    return MO.readOpenings(new W.ModelWriter(ed.W, ed.api, ed.mid)).find((o) => o.kind === 'door').guid;
  });
  await T.settled(); await page.waitForTimeout(800);
  console.log('   doors now: ' + JSON.stringify(await page.evaluate(async () => { const MO = await import('/assets/apps/bimcraft/dev/model-openings.js'), W = await import('/assets/apps/bimcraft/dev/model-write.js'), ed = window.bimcraftLive?.editor || window.bimcraftRes.api.ed(); return MO.readOpenings(new W.ModelWriter(ed.W, ed.api, ed.mid)).map((o) => [o.guid, o.kind, o.width]); })) + ' placed ' + door);
  let rid = 0;
  const call = async (args) => { const r = await page.evaluate(([a, i]) => window.bimcraftControl.handle({ jsonrpc: '2.0', id: i, method: 'tools/call', params: { name: 'elements_set', arguments: a } }, 'my-script'), [args, ++rid]); return r.result?.structuredContent || r; };
  const widthNow = () => page.evaluate(async (g) => { const MO = await import('/assets/apps/bimcraft/dev/model-openings.js'), W = await import('/assets/apps/bimcraft/dev/model-write.js'), ed = window.bimcraftLive?.editor || window.bimcraftRes.api.ed(); return MO.readOpenings(new W.ModelWriter(ed.W, ed.api, ed.mid)).find((o) => o.guid === g).width; }, door);
  const dr = await call({ guids: [door], size: { width: 1000 }, dryRun: true });
  console.log('   dry run: ' + JSON.stringify(dr).slice(0, 300));
  ok(dr.dryRun === true && dr.wouldChange === 1 && await widthNow() === 900, 'the dry run lists the door and changes nothing', dr);
  const rr = await call({ guids: [door], size: { width: 1000 } });
  await T.settled(); await page.waitForTimeout(500);
  ok(rr.changed === 1 && Math.round(await widthNow()) === 1000, 'the real call sets the width to 1000', rr);
  await page.keyboard.press('Control+z'); await T.settled(); await page.waitForTimeout(600);
  ok(Math.round(await widthNow()) === 900, 'one Undo restores the door width');
  const wt = await call({ guids: await page.evaluate(async () => { const MW = await import('/assets/apps/bimcraft/dev/model-walls.js'), W = await import('/assets/apps/bimcraft/dev/model-write.js'), ed = window.bimcraftLive?.editor || window.bimcraftRes.api.ed(); return MW.readWalls(new W.ModelWriter(ed.W, ed.api, ed.mid)).map((x) => x.guid); }), size: { thickness: 300 }, dryRun: true });
  ok(wt.wouldChange === 0 && wt.skipped.length >= 1 && /type/.test(wt.skipped[0].reason), 'walls in a thickness change are skipped with the reason', wt);
} catch (e) { T.ok(false, 'script error: ' + (e.stack || e).toString().slice(0, 500)); }
await T.finish();
