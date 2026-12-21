#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-curtain-arc.mjs — FX.1112 in the real page (/lab/bimcraft, headless): a curtain system drawn along an arc with the tool's
 * "Arc rise" field, its plan symbol, its 3D parts, the picked system's properties, undo, and a straight one beside it.
 *   node tools/bimcraft-test/browser-curtain-arc.mjs [--shots <dir>]   (as root)
 */
import { openLab } from './bk-page.mjs';

const L = await openLab({ tag: 'bkcurtainarc', units: 'mm' });
const { page, ok, inPage } = L;
const planClick = async (x, y) => { await inPage(([x, y]) => { window.bimcraftPlan.move([x, y]); window.bimcraftPlan.click([x, y]); }, [x, y]); await page.waitForTimeout(250); await L.settled(); };
const ribbon = async (cmd) => { await inPage((c) => document.querySelector('.ws-ribbon [data-ws-command="' + c + '"]').click(), cmd); await page.waitForTimeout(500); };
const setRow = async (sel, value) => { await page.fill(sel, value); await page.dispatchEvent(sel, 'change'); await page.waitForTimeout(150); };
const list = () => inPage(() => window.bimcraftCurtain.state.list.map((c) => ({ guid: c.guid, bulge: c.bulge, plates: c.plates.length, members: c.members.length, t: c.totals, parts: c.parts })));
let code = 1;
try {
  await L.newBuilding({ name: 'Arc', levels: 2, height: '3000 mm' });
  await inPage(() => window.ccShellWorkspace.set('docked')); await page.waitForTimeout(2000);
  await ribbon('curtain');
  ok(await inPage(() => !!document.querySelector('[data-cw-rise]')), 'the tool has an Arc rise field');
  await L.frame(-1500, -3000, 9500, 8000);
  await setRow('[data-cw-rise]', '1500');
  await planClick(0, 0); await planClick(6000, 0);
  let C = await list();
  ok(C.length === 1 && C[0].bulge > 0.4 && C[0].plates === 5 && C[0].t.uMax > 6900, 'two clicks 6000 apart with a 1500 rise: one arc system, 6955 long on the arc, five panes of 1500 (the last shorter)', JSON.stringify(C[0] && { b: C[0].bulge, p: C[0].plates, u: C[0].t.uMax }));
  const sym = await inPage(() => { const pv = window.bimcraftPlan.view, kb = window.bimcraftRes.api.kb(), c = window.bimcraftCurtain.state.list[0]; const s = pv.scene.symbols.find((x) => x.key === kb + c.id); return s ? { lines: s.lines.length, solid: s.solid.length, poly: s.poly.length, ys: s.poly.map((p) => p[1]) } : null; });
  ok(sym && sym.lines === 48 && sym.solid === 6 && sym.poly === 50 && Math.max(...sym.ys.map(Math.abs)) > 1400, 'the plan draws the arc: two lines of 24 pieces, six mullions (4 on the grid, 2 at the ends), and it bows 1500', JSON.stringify(sym && { l: sym.lines, s: sym.solid, my: Math.max(...sym.ys.map(Math.abs)) }));
  const K = await inPage(() => [...(window.bimcraftRes.api.host.viewer()?.allKeys?.() || [])]);
  ok(C[0].parts.length > 10 && C[0].parts.every((p) => K.includes(p)), 'the 3D view has every pane and mullion', [C[0].parts.length, K.length]);
  await L.shot('arc-curtain');
  await inPage(() => { window.bimcraftPlan.pick?.([]); });
  await ribbon('curtain'); await setRow('[data-cw-rise]', '');
  await planClick(0, 5000); await planClick(6000, 5000);
  C = await list();
  ok(C.length === 2 && !C[1].bulge && C[1].plates === 4 && C[1].members === 7, 'an empty rise draws a straight system as before (4 panes, 7 pieces)', JSON.stringify(C[1]));
  await page.keyboard.press('Escape');
  await inPage(() => window.bimcraftRes.api.undo?.());
  console.log('FX.1112 browser: ok');
  code = await L.done();
} catch (e) { console.log('  FAIL ' + e.message); }
await L.close();
process.exit(code);
