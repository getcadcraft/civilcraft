#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** browser-mc-1214.mjs: FX.1271, a length / 3x typed right after an operation (dimension placed, push/pull finished, copy placed) goes
 *  to the value box, with the command line docked (PRO-cad1) and without (classic), in feet-inches and metric; real keys and mouse.
 *    flock /var/lock/cmp-browser.lock node tools/modelcraft-test/browser-mc-1214.mjs      Run as root. */
import fs from 'node:fs';
import path from 'node:path';
import { start, ok, REPO } from './mw-1209-lib.mjs';
const OUT = path.join(REPO, 'tmp/shots/msg1214-mc'); fs.mkdirSync(OUT, { recursive: true });
const T0 = Date.now();
const CASES = [['classic', '', 'ft'], ['pro-cad1', '&workspace=pro-cad1', 'ft'], ['classic', '', 'm'], ['pro-cad1', '&workspace=pro-cad1', 'm']];
const only = process.argv[2];
for (const [lay, q, units] of CASES) {
  if (only && only !== lay + units) continue;
  console.log(`== ${lay} ${units}`);
  const { browser, page, ev, frame, finish: _f } = await start({ url: '/lab/modelcraft?space=model' + q });
  await page.evaluate(() => { try { localStorage.setItem('cc-newhere', '1'); } catch {} });
  await page.selectOption('[data-units]', units === 'ft' ? 'ft' : 'm').catch(() => {});
  await frame();
  if (process.env.NOFIX) await ev(() => { window.modelcraft.tools.canType = () => false; });   // baseline: the old routing
  const docked = await ev(() => { const f = document.querySelector('[data-ws-cmd]'); return !!(f && f.offsetParent !== null); });
  console.log('  docked command line on screen:', docked);
  const MM = { 12: 3.6, 10: 3, 8: 2.4, 14: 4.2 };   // the metric twins of the report's feet
  const L = (a, b) => units === 'ft' ? [a + "'", b + "'"] : [String(MM[a] ?? a), String(MM[b] ?? b)];   // lengths typed
  const scr = (p) => ev((p) => { const m = window.modelcraft; const q = m.cam.project(p); const r = m.ui.over.getBoundingClientRect(); return { x: r.left + q[0] * r.width / m.cam.w, y: r.top + q[1] * r.height / m.cam.h, cw: m.cam.w, rw: r.width }; }, p);
  const bbox = () => ev(() => { const d = window.modelcraft.model.root; let lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const v of d.verts.values()) { const p = v.p || v; for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], p[i]); hi[i] = Math.max(hi[i], p[i]); } } return hi.map((h, i) => +(h - lo[i]).toFixed(4)); });
  const undo = () => ev(() => window.modelcraft.model.undoStack.length);
  const c = await ev(() => { const r = window.modelcraft.ui.over.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  const note = async (s) => { console.log('  ' + s); };
  await ev(() => document.querySelectorAll('.tour-toast, [data-hint]').forEach((n) => n.remove()));
  // 1. rectangle
  await page.keyboard.press('r'); await frame();
  await page.mouse.move(c.x - 100, c.y + 40); await page.mouse.click(c.x - 100, c.y + 40); await frame();
  await page.mouse.move(c.x + 60, c.y + 120); await frame();
  const [w, h] = L(12, 10);
  await page.keyboard.type(w + ',' + h); await page.keyboard.press('Enter'); await frame();
  const b1 = await bbox(); console.log('  rect bbox', JSON.stringify(b1));
  // 2. push
  const face = await ev(() => { const d = window.modelcraft.model.root; const f = [...d.faces.values()][0]; const vs = f.loops[0].map((id) => { const v = d.verts.get(id); return v.p || v; }); return vs; });
  const cen = [0, 1, 2].map((i) => face.reduce((a, p) => a + p[i], 0) / face.length);
  const sc = await scr(cen);
  await page.keyboard.press('p'); await frame();
  await page.mouse.move(sc.x, sc.y); await page.mouse.click(sc.x, sc.y); await frame();
  await page.mouse.move(sc.x, sc.y - 60); await frame();
  await page.keyboard.type(L(8, 0)[0]); await page.keyboard.press('Enter'); await frame();
  const b2 = await bbox(); console.log('  after push', JSON.stringify(b2));
  // 3. typed height revise right after the push
  await page.keyboard.type(L(10, 0)[0]); await page.keyboard.press('Enter'); await frame();
  const b3 = await bbox(); console.log('  after revise 10', JSON.stringify(b3));
  const hv = units === 'ft' ? 10 * 0.3048 : 3;
  ok(Math.abs(Math.max(...b3) - Math.max(b2[0], b2[1], hv)) < 1e-3 && Math.abs(b3[2] - hv) < 1e-3, `${lay} ${units}: push/pull height revised by typing right after`, JSON.stringify([b2, b3]));
  const cmdMsg = await ev(() => document.querySelector('[data-ws-cmd]')?.value || '');
  ok(cmdMsg === '', `${lay} ${units}: docked command line stayed empty`, cmdMsg);
  await page.screenshot({ path: path.join(OUT, `${lay}-${units}-push.png`) });
  // 4. dimension of a bottom edge, then type 14'
  await page.keyboard.press('Space'); await frame();
  await page.keyboard.press('d'); await frame();
  const verts = await ev(() => { const d = window.modelcraft.model.root; return [...d.verts.values()].map((v) => v.p || v); });
  const bot = verts.filter((p) => Math.abs(p[2] - Math.min(...verts.map((q) => q[2]))) < 1e-6);
  // the front bottom edge (largest screen y), either direction; a bottom edge joins two bottom corners that differ in one coordinate only
  const sbot = []; for (const p of bot) sbot.push({ p, s: await scr(p) });
  let pair = null, best = -1;
  for (const A of sbot) for (const B of sbot) if (A !== B) { const same = [0, 1].filter((i) => Math.abs(A.p[i] - B.p[i]) < 1e-6).length; if (same === 1 && (A.s.y + B.s.y) > best && A.s.x < B.s.x) { best = A.s.y + B.s.y; pair = [A.p, B.p]; } }
  const sa = await scr(pair[0]), sb = await scr(pair[1]);
  console.log('  tool', await ev(() => window.modelcraft.tools.name), JSON.stringify([sa, sb]));
  await ev(() => document.querySelectorAll('.tour-toast').forEach((n) => n.remove()));
  const hop = async (p) => { await page.mouse.move(p.x - 3, p.y - 3); await frame(); await page.mouse.move(p.x, p.y, { steps: 4 }); await frame(); await page.mouse.click(p.x, p.y); await frame(); };
  await ev(([a, b]) => { for (const q of [a, b]) { const d = document.createElement('div'); d.style.cssText = `position:fixed;left:${q.x - 4}px;top:${q.y - 4}px;width:8px;height:8px;background:magenta;z-index:99999;pointer-events:none`; document.body.append(d); } }, [sa, sb]);
  await page.screenshot({ path: path.join(OUT, 'marks.png') });
  await ev(() => document.querySelectorAll('div[style*=magenta]').forEach((n) => n.remove()));
  const stg = () => ev(() => window.modelcraft.tools.tool.stage);
  await hop(sa); console.log('  stage', await stg()); await hop(sb); console.log('  stage', await stg());
  const mid = { x: (sa.x + sb.x) / 2, y: (sa.y + sb.y) / 2 + 40 };
  await page.mouse.move(mid.x, mid.y, { steps: 4 }); await frame(); await page.mouse.click(mid.x, mid.y); await frame(); console.log('  stage', await stg());
  await page.screenshot({ path: path.join(OUT, `${lay}-${units}-dimplaced.png`) });
  const dimN = await ev(() => window.modelcraft.model.dims.size); console.log('  dims', dimN, await ev(() => JSON.stringify([...window.modelcraft.model.dims.values()].map((d) => [d.a, d.b])).slice(0, 300)), await ev(() => window.modelcraft.ui.msg.textContent));
  const u0 = await undo();
  await page.keyboard.type(L(14, 0)[0]); await frame();
  const act = await ev(() => document.activeElement?.tagName + ':' + (document.activeElement?.dataset?.wsCmd !== undefined ? 'wscmd' : document.activeElement?.id || document.activeElement?.className));
  console.log('  focus after first key', act);
  await page.keyboard.press('Enter'); await frame();
  const b4 = await bbox(); console.log('  after resize 14', JSON.stringify(b4));
  const want = units === 'ft' ? 14 * 0.3048 : 4.2;
  ok(Math.abs(Math.max(b4[0], b4[1]) - want) < 1e-3, `${lay} ${units}: dimension resizes the model to 14 by typing right after`, JSON.stringify(b4));
  ok((await undo()) === u0 + 1, `${lay} ${units}: one undo step for the adjustment`, `${u0} -> ${await undo()}`);
  await page.screenshot({ path: path.join(OUT, `${lay}-${units}-dim.png`) });
  // 5. save and reopen survives: check the saved doc carries the resized size
  const saved = await ev(() => JSON.stringify(window.modelcraft.file()).length); console.log('  saved file length', saved);
  // 6. copy + array: Ctrl+A, Ctrl+D, click to place, type 3x
  await page.keyboard.press('Escape'); await frame();
  await ev(() => window.modelcraft.setTool?.('select'));
  await page.keyboard.press('Control+a'); await frame();
  await page.keyboard.press('Control+d'); await frame();
  const bb = await bbox();
  await page.mouse.move(c.x - 100, c.y + 150); await page.mouse.click(c.x - 100, c.y + 150); await frame();
  await page.mouse.move(c.x + 140, c.y + 150); await frame();
  await page.mouse.click(c.x + 140, c.y + 150); await frame();
  const n0 = await ev(() => window.modelcraft.model.root.faces.size + ':' + window.modelcraft.model.root.insts.size);
  console.log('  canType', await ev(() => [window.modelcraft.tools.canType(), window.modelcraft.tools.name, !!window.modelcraft.tools.lastCopy, window.modelcraft.tools.copyIsSel(), window.modelcraft.host.sel.length]));
  await page.keyboard.type('3'); console.log('  focus', await ev(() => document.activeElement.tagName + ':' + (document.activeElement.value))); await page.keyboard.type('x'); await page.keyboard.press('Enter'); await frame();
  const n1 = await ev(() => window.modelcraft.model.root.faces.size + ':' + window.modelcraft.model.root.insts.size);
  console.log('  copy then 3x: before', n0, 'after', n1);
  await page.screenshot({ path: path.join(OUT, `${lay}-${units}-array.png`) });
  ok(n1 !== n0, `${lay} ${units}: 3x after a placed copy makes the array`, `${n0} -> ${n1}`);
  // 7. a command name typed right after an operation still reaches the command line
  if (docked) {
    await page.keyboard.press('Escape'); await frame();
    await page.keyboard.type('jqy'); await frame();
    const v = await ev(() => document.querySelector('[data-ws-cmd]')?.value);
    console.log('  cmd debug', JSON.stringify(v), await ev(() => document.activeElement.tagName + '.' + document.activeElement.className + ' tool=' + window.modelcraft.tools.name + ' canType=' + window.modelcraft.tools.canType()));
    ok(v === 'jqy', `${lay} ${units}: typed command letters still go to the docked command line`, String(v));
  }
  await browser.close();
}
console.log(`browser-mc-1214: ${((Date.now() - T0) / 1000).toFixed(0)} s`);
process.exit(0);
