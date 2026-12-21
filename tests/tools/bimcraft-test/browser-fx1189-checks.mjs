#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/* i18n-ignore-file — developer test. FX.1189 findings 1, 3 and 4 from the hand checks in /lab/bimcraft (finding 2 is browser-fx1189-circle.mjs). Prints what it sees; the
 * findings are judged by reading the output and the shots (tmp/shots/mw-bim-1209/fx1189-*).
 *   (1) a straight wall across a circle wall: does "Outside walls found" (the No-door finding, design-checks outsideWalls) go up by one?
 *   (3) a hatch pattern made elsewhere: is it in the Filled Region pattern list at once?
 *   (4) Tag all on pipe runs: does a mark sit on the run's own size/system label?
 *   tools/gpu-remote/run.sh --session <name> --lab -- tools/bimcraft-test/browser-fx1189-checks.mjs [--only 1|3|4] */
import { start } from './mw-bim-harness.mjs';
const only = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : '';
const T = await start('fx1189', 'fx1189');
const { page, ok, shot } = T;
page.setDefaultTimeout(60000);
const want = (n) => !only || only === String(n);
const outside = () => page.evaluate(async () => {
  const U = window.bimcraftDesignUi; if (!U) return { err: 'no design ui' };
  const f = U.collect().filter((x) => /nodoorin/.test(x.id));
  const D = await import('/assets/apps/bimcraft/dev/design-checks.js');
  return { findings: f.map((x) => ({ id: x.id, figs: x.figures })), n: f.reduce((a, x) => a + Number((String(x.figures.map((q) => (typeof q === 'string' ? q : q.id + ':' + q.value)).join(' ')).match(/(\d+)\s*$/) || [0, 0])[1]), 0), walls: window.bimcraftPlan.state.data.walls.length };
});
try {
  await T.newPlan();
  if (want(1)) {
    console.log('== (1) a straight wall across a circle wall');
    await page.evaluate(() => document.querySelector('[data-model-layout="plan"]')?.click());
    await page.evaluate(() => { const pv = window.bimcraftPlan.view, c = pv.canvas.getBoundingClientRect(); pv.fit({ x0: -9000, y0: -9000, x1: 9000, y1: 9000 }); pv.render(); });
    await T.tool('wall'); await page.waitForTimeout(300);
    await page.selectOption('[data-model-wallshape]', 'circle'); await page.waitForTimeout(400);
    await T.planClick(0, 0); await T.planClick(6000, 0); await page.waitForTimeout(600); await T.settled();
    await page.keyboard.press('Escape'); await T.settled(); await page.waitForTimeout(800);
    const a = await outside(); console.log('   circle alone: ' + JSON.stringify(a));
    await shot('1a-circle');
    await T.tool('wall'); await page.waitForTimeout(300);
    await page.selectOption('[data-model-wallshape]', 'straight').catch(async () => { await page.selectOption('[data-model-wallshape]', { index: 0 }); }); await page.waitForTimeout(300);
    await T.planClick(-6000, 0); await T.planClick(6000, 0); await page.keyboard.press('Escape'); await T.settled(); await page.waitForTimeout(1500);
    const b = await outside(); console.log('   with the straight wall across: ' + JSON.stringify(b));
    await shot('1b-across');
    ok(!a.err && !b.err && b.n === a.n, 'the interior wall across the circle does not add an outside wall', a.n + ' -> ' + b.n);
  }
  if (want(3)) {
    console.log('== (3) a hatch pattern made elsewhere is in the Filled Region list');
    await T.newPlan();
    const list = () => page.evaluate(() => [...document.querySelectorAll('[data-dr-pattern] option')].map((o) => o.textContent));
    await T.tool('dhatch').catch(async () => { await page.click('[data-res-tools] summary').catch(() => {}); await T.tool('dhatch'); }); await page.waitForTimeout(500);
    const before = await list(); console.log('   list before: ' + before.join(', '));
    await T.tool('select'); await page.waitForTimeout(200);
    await page.evaluate(async () => {
      const H = await import('/assets/apps/bimcraft/dev/hatch-patterns.js'), O = await import('/assets/apps/bimcraft/dev/model-ops.js'), A = window.bimcraftRes.api;
      A.commit(O.op((w) => { const cur = H.readPatterns(w); H.writePatterns(w, [...cur, { name: 'FX1189NEW', description: 'made elsewhere', lines: [{ angle: 45, x: 0, y: 0, dx: 0, dy: 3, dashes: [] }] }]); return { id: null, ids: [] }; }), { label: 'pattern', verb: 'made' });
    });
    await T.settled(); await page.waitForTimeout(600);
    await T.tool('dhatch'); await page.waitForTimeout(600);
    const after = await list(); console.log('   list after: ' + after.join(', '));
    ok(after.includes('FX1189NEW'), 'the new pattern is in the Filled Region list as soon as the tool is picked', after.join(', '));
    await shot('3-hatch-list');
  }
  if (want(4)) {
    console.log('== (4) Tag all on pipe runs vs the runs\' own labels');
    await T.newPlan();
    await page.evaluate(async () => {
      const M = await import('/assets/apps/bimcraft/dev/mep-model.js'), e = window.bimcraftLive?.editor || window.bimcraftRes.api.ed(), st = window.bimcraftPlan.state.data.levels[0].guid;
      const put = (points) => e.modelChange(M.placeRun({ storey: st, kind: 'pipe', system: 'chw', mat: 'steel', cls: '40', size: '2', points }), { label: 'run' });
      put([[0, 0, 3000], [6000, 0, 3000]]); put([[0, 3000, 3000], [3000, 3000, 3000], [3000, 6000, 3000]]);
    });
    await T.settled(); await page.waitForTimeout(800);
    await page.evaluate(() => window.bimcraftRes.api.refresh()); await T.settled(); await page.waitForTimeout(500);
    await page.evaluate(() => { const pv = window.bimcraftPlan.view; pv.fit({ x0: -1500, y0: -1500, x1: 7500, y1: 7500 }); pv.render(); });
    await shot('4a-before');
    await T.tool('tagAll');
    await page.evaluate(() => { for (const k of ['door', 'window', 'wall', 'fixture', 'equipment', 'duct', 'terminal']) { const c = document.querySelector('[data-all-' + k + ']'); if (c && c.checked) c.click(); } const c = document.querySelector('[data-all-pipe]'); if (c && !c.checked) c.click(); });
    await page.waitForTimeout(300);
    await page.evaluate(() => document.querySelector('[data-all-ok]').click()); await T.settled(); await page.waitForTimeout(800);
    const M = await page.evaluate(() => window.bimcraftAnnos.marks());
    console.log('   marks: ' + JSON.stringify(M.map((m) => ({ of: m.of, offset: m.offset, text: m.text, handle: m.handle }))));
    await page.evaluate(() => { const pv = window.bimcraftPlan.view; pv.fit({ x0: -1500, y0: -1500, x1: 7500, y1: 7500 }); pv.render(); });
    await shot('4b-tagged');
    // where the run labels are: the overlay's room labels (size + system) at the middle of each run, to the left of its longest piece
    const labels = await page.evaluate(() => { const o = window.bimcraftPlan.view.overlay; return (window.bimcraftMep?.labels?.() || []); }).catch(() => []);
    console.log('   run labels: ' + JSON.stringify(labels));
  }
} catch (e) { ok(false, 'script error: ' + e.message); }
await T.finish();
