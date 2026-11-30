// SPDX-License-Identifier: Apache-2.0
// Super 0.1, parametric blocks (0.12 PB.2): SuperCad Studio runs the shared library (lib/paramblock) through the two apps it mounts that use it.
//   CadCraft in its panel: Library › Parametric lists the blocks, one is placed, selected, and its grip dragged.
//   BimCraft in its panel: the Library panel's code loaded the shared file that works a block out on the item (paramblock-item.js).
// This harness serves the page and /assets only (no /api), so CadCraft's tab reads the copy of the collection that comes with the build.
//   node tools/super-test/paramblock.mjs
import { start, launch } from './serve.mjs';
const { url, close } = await start({ langs: [''] });
const browser = await launch();
let pass = 0, fail = 0;
const ok = (c, m, x = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x ? ' — ' + x : '')); } };
async function mount(id) {
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push('page: ' + String(e.message).slice(0, 200)));
  await page.addInitScript(() => { try { localStorage.setItem('cadcraft.tour', 'skipped'); localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-autofocus', 'off'); } catch { /* private window */ } });
  await page.goto(url); await page.waitForSelector('[data-sc-ready]');
  await page.evaluate((i) => { const w = window.superWindow, s = JSON.parse(JSON.stringify(w.state)); s.workspaces[s.active].docks = { left: [], center: [{ tabs: [i], active: i }], right: [], bottom: [] }; w.state = s; }, id);
  await page.waitForFunction((i) => { const d = document.querySelector(`[data-panel="${i}"]`)?.dataset.mount; return d === 'ready' || d === 'failed'; }, id, { timeout: 60000 });
  await page.waitForTimeout(1500);
  return { page, errs };
}
try {
  console.log('== CadCraft in SuperCad Studio');
  { const { page, errs } = await mount('cad');
    const wait = (ms) => page.waitForTimeout(ms);
    const cmd = '[data-panel="cad"] [data-cmd-input]';
    const type = async (s) => { await page.click(cmd); if (s) await page.keyboard.type(s); await page.keyboard.press('Enter'); await wait(250); };
    ok(await page.evaluate(() => !!window.cadcraft?.doc), 'CadCraft is mounted in its panel');
    await type('INSERT'); await type('L');
    await page.waitForSelector('dialog[open] [data-src="parametric"]', { timeout: 20000 });
    await page.click('dialog[open] [data-src="parametric"]');
    await page.waitForFunction(() => /parametric blocks/.test(document.querySelector('dialog[open]')?.textContent || '') && document.querySelector('dialog[open] .cc-lib-card'), null, { timeout: 60000 });
    ok(await page.evaluate(() => document.querySelectorAll('dialog[open] .cc-lib-card').length) === 20, 'Library › Parametric lists the twenty blocks');
    await page.locator('dialog[open] .cc-lib-card', { hasText: 'Parametric table, rectangular' }).locator('button.btn-plot').click();
    await wait(500);
    for (let i = 0; i < 8; i++) { const exp = await page.evaluate(() => window.cadcraft.engine?.expects); if (!exp) break; if (exp === 'point' && i === 0) await type('0,0'); else await type(''); }
    const ref = await page.evaluate(() => window.cadcraft.doc.all().find((e) => e.type === 'insert'));
    ok(ref && /^LIB_parametric-table/.test(ref.block), 'the table is placed as a Library block', JSON.stringify(ref));
    ok(await page.evaluate(() => { const d = window.cadcraft.doc, b = d.blocks.get(d.all().find((e) => e.type === 'insert').block); return b.bp?.acts?.length === 3 && b.bp.grips.length === 2; }), 'its block carries the actions and grips');
    // its value changed the way Properties does it: through the document, one undo step; then what is drawn is measured
    const width = await page.evaluate(async () => {
      // the same sums a dragged grip runs (blockparams.js refGripMove), on the mounted app's own drawing, saved as one change
      const B = await import('/assets/apps/cadcraft/dev/blockparams.js'), G = await import('/assets/apps/cadcraft/dev/geom.js');
      const d = window.cadcraft.doc, e = d.all().find((x) => x.type === 'insert'), blk = d.blocks.get(e.block);
      const g = B.refGrips(blk, e).find((x) => x.key === 'bp:0');
      const moved = B.refGripMove(blk, e, 'bp:0', { x: g.x + 760, y: g.y });
      d.change('test', () => d.update(e.id, moved));
      const b = G.entityBounds(d.get(e.id), d.blocks);
      return { vals: d.get(e.id).bp?.vals, w: Math.round(b.maxX - b.minX), grips: window.cadcraft.view.gripsFor(new Set([e.id])).filter((x) => String(x.key).startsWith('bp:')).length };
    });
    ok(width.vals?.Width === '2250' && width.w === 2250 && width.grips === 2, 'moving its width grip 760 sets Width to 2250 (held to the 50 step), the block measures 2250 and the mounted view lists its two grips', JSON.stringify(width));
    ok(errs.length === 0, 'no page errors', errs.slice(0, 3).join(' | '));
    await page.context().close(); }

  console.log('== BimCraft in SuperCad Studio');
  { const { page, errs } = await mount('bim');
    const r = await page.evaluate(async () => {
      const view = await (await fetch('/assets/apps/bimcraft/dev/library-view.js')).text();
      const PBI = await import('/assets/apps/bimcraft/dev/paramblock-item.js');
      const st = await (await fetch('/assets/apps/cadcraft/dev/paramblocks/starter.json')).json();
      const table = st.items.find((x) => /table, rectangular/.test(x.name));
      const c = PBI.configureItem(table, { vals: { Width: 2400, Depth: 900 } });
      return { loaded: /from '\.\/paramblock-item\.js'/.test(view) && document.querySelector('[data-panel="bim"]')?.dataset.mount === 'ready', imports: /paramblock-item\.js/.test(view), mount: document.querySelector('[data-panel="bim"]')?.dataset.mount, w: c.item.params.width, d: c.item.params.depth, label: c.label, dyn: 'dynamic' in c.item };
    });
    ok(r.loaded, 'BimCraft is mounted and its Library panel is the build that imports the shared file (paramblock-item.js)', JSON.stringify(r));
    ok(r.w === 2400 && r.d === 900 && r.label === 'Width 2400, Depth 900' && r.dyn === false, 'and they give the table at 2400 by 900, ready to place', JSON.stringify(r));
    ok(errs.length === 0, 'no page errors', errs.slice(0, 3).join(' | '));
    await page.context().close(); }
} catch (e) { fail++; console.log('  FAIL ' + String(e.message || e).split('\n')[0]); }
await browser.close(); close();
console.log(`\nsuper paramblock: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
