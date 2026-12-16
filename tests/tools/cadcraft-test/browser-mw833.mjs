// SPDX-License-Identifier: Apache-2.0
/**
 * browser-mw833.mjs — MOCORO in CadCraft's lab build, in a real browser: the acceptance steps, typed and clicked.
 * The command's own Node checks are in bin/test-ors-cleanup.mjs (section MW.833).
 *
 *   flock /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw833 --lab -- tools/cadcraft-test/browser-mw833.mjs
 */
import fs from 'node:fs';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };
fs.mkdirSync('tmp/mw833', { recursive: true });

const browser = await launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cadcraft.tour', 'skipped'); localStorage.setItem('cc-newhere', 'skipped'); } catch {} });
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const refused = [];   // a 429 from the site's own rate limits (several test runs share one address) is the server's answer, not a fault of the page
page.on('response', (r) => { if (r.status() === 429) refused.push(new URL(r.url()).pathname); });
const wait = (n = 180) => page.waitForTimeout(n);
const cc = (fn, arg) => page.evaluate(fn, arg);
const typeCmd = async (s) => { await page.click('[data-cmd-input]'); if (s) await page.keyboard.type(s); await page.keyboard.press('Enter'); await wait(); };
const esc = async () => { await page.click('[data-cmd-input]'); await page.keyboard.press('Escape'); await wait(); };
const prompt = () => cc(() => document.querySelector('[data-prompt]').textContent);
const history = () => cc(() => document.querySelector('[data-history]').textContent);
const screen = (x, y) => cc(([x, y]) => { const r = document.querySelector('[data-over]').getBoundingClientRect(); const s = window.cadcraft.view.toScreen(x, y); return { x: r.left + s.x, y: r.top + s.y }; }, [x, y]);
const moveTo = async (x, y) => { const p = await screen(x, y); await page.mouse.move(p.x, p.y); await wait(100); };
const clickAt = async (x, y) => { await moveTo(x, y); const p = await screen(x, y); await page.mouse.click(p.x, p.y); await wait(); };
// the drawing as geometry: ids, the random object keys and link tokens left out
const snap = () => cc(() => JSON.stringify(window.cadcraft.doc.all().map((e) => ({ ...e, id: 0 })), (k, v) => (k === 'xd' || k === 't' || k === 'key' || (k === 'block' && String(v).startsWith('*')) ? undefined : typeof v === 'number' ? Math.round(v * 1e6) / 1e6 : v)));
const ents = () => cc(() => window.cadcraft.doc.all().map((e) => ({ id: e.id, type: e.type, cx: e.cx, cy: e.cy, r: e.r, pts: e.pts })));
const selected = () => cc(() => [...window.cadcraft.host.selection].sort((a, b) => a - b).join());
const running = () => cc(() => window.cadcraft.engine.running);
const near = (a, b, t = 1e-6) => Math.abs(a - b) <= t;
const fresh = async () => {
  await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.cadcraft?.doc);
  await cc(() => { const d = window.cadcraft.doc; if (d.all().length) d.change('clear', () => { for (const e of [...d.all()]) d.remove(e.id); }); d.undoStack.length = 0; d.redoStack.length = 0; window.cadcraft.host.zoomWindow({ x: -80, y: -60 }, { x: 200, y: 120 }); });
  await wait(300);
};

try {
  console.log('\n== 1 draw, MOCORO, pick both, base point');
  await fresh();
  await typeCmd('RECTANG'); await typeCmd('0,0'); await typeCmd('20,10');
  await typeCmd('CIRCLE'); await typeCmd('40,5'); await typeCmd('5');
  const ids = (await ents()).map((e) => e.id);
  ok(ids.length === 2, 'a rectangle and a circle are drawn');
  await cc(() => { window.cadcraft.doc.undoStack.length = 0; });
  const start = await snap();
  await typeCmd('MOCORO');
  await clickAt(10, 0); await clickAt(45, 5); await typeCmd('');
  await typeCmd('0,0');
  const p1 = await prompt();
  ok(['Move', 'Copy', 'Rotate', 'Scale', 'Base', 'Undo', 'eXit'].every((w) => p1.includes(w)), 'the command line offers the seven options', p1);
  // the dynamic input: the prompt by the crosshair, down arrow lists the options, a click takes one
  await page.keyboard.press('F12'); await wait();   // dynamic input on
  await cc(() => { document.querySelector('[data-cmd-input]').focus(); });
  await moveTo(100, 60);
  await page.keyboard.press('ArrowDown'); await wait(300);
  await page.screenshot({ path: 'tmp/mw833/options.png' });
  const item = page.locator('[data-cmd-drop] [role="option"]').filter({ hasText: /^Move/ }).first();
  const listed = await item.count();
  ok(listed > 0, 'the dynamic input lists the options to click');
  if (listed) { const names = await page.locator('[data-cmd-drop] [role="option"]').allTextContents(); ok(names.length === 7, 'seven options in the list', names.join()); await item.click(); await wait(); } else await typeCmd('Move');
  await page.keyboard.press('F12'); await wait();

  console.log('== 2 Move 50,0 then Rotate 30');
  ok(/new place for the base point/.test(await prompt()), 'Move asks for the new place', await prompt());
  await typeCmd('50,0');
  let e = await ents();
  ok(near(e[0].pts[0].x, 50) && near(e[1].cx, 90) && await selected() === ids.join(), 'both moved by 50,0 and are still picked', JSON.stringify(e) + ' sel ' + await selected());
  await typeCmd('Rotate'); await typeCmd('30');
  e = await ents();
  const k = Math.cos(Math.PI / 6), s = Math.sin(Math.PI / 6);
  ok(near(e[0].pts[1].x, 50 + 20 * k) && near(e[0].pts[1].y, 20 * s) && near(e[1].cx, 50 + 40 * k - 5 * s) && near(e[1].cy, 40 * s + 5 * k), 'both turned 30 about the moved base point', JSON.stringify(e));

  console.log('== 3 Copy twice, then Scale 2');
  await typeCmd('Copy');
  ok(/original objects stay picked/.test(await prompt()), 'the Copy prompt says the originals stay picked');
  await clickAt(120, -30);
  await clickAt(-30, 40);
  e = await ents();
  ok(e.length === 6 && await selected() === ids.join(), 'two copies of each stay behind; the originals are still picked', e.length + ' sel ' + await selected());
  const beforeScale = await snap();
  const copies = JSON.stringify(e.slice(2));
  await typeCmd('Scale'); await typeCmd('2');
  e = await ents();
  ok(near(e[1].r, 10) && JSON.stringify(e.slice(2)) === copies, 'Scale 2 sized the originals, not the copies');
  await page.screenshot({ path: 'tmp/mw833/scaled.png' });

  console.log('== 4 Undo, eXit, Ctrl+Z');
  await typeCmd('Undo');
  ok(await snap() === beforeScale, 'Undo took back the scale only');
  await typeCmd('eXit');
  ok(await running() === null && await cc(() => window.cadcraft.doc.undoStack.map((x) => x.label).join()) === 'MOCORO', 'eXit ends it; one undo step, MOCORO');
  await page.keyboard.press('Control+z'); await wait(300);
  ok(await snap() === start, 'one Ctrl+Z puts the drawing back as before MOCORO');

  console.log('== 5 Escape, locked layer');
  await typeCmd('MOCORO'); await clickAt(10, 0); await typeCmd(''); await typeCmd('0,0');
  await typeCmd('M'); await typeCmd('0,30'); await typeCmd('Rotate'); await moveTo(60, 60);
  await esc();
  e = await ents();
  ok(await running() === null && near(e[0].pts[0].y, 30) && !/Error/.test(await history()), 'Escape keeps the finished move and ends without an error');
  await cc(() => { const d = window.cadcraft.doc; d.change('lock', () => { d.addLayer({ name: 'LK' }); d.add({ type: 'line', layer: 'LK', x1: 0, y1: -40, x2: 60, y2: -40 }); }); d.setLayer('LK', { locked: true }); });
  await wait(300);
  const clickLocked = async (cmd) => { await typeCmd(cmd); const n = (await history()).length; await clickAt(30, -40); const said = (await history()).slice(n), sel = await selected(); await esc(); return { said, sel }; };
  const a = await clickLocked('MOVE'), b = await clickLocked('MOCORO');
  ok(a.sel === '' && b.sel === '' && b.said.replace('*Cancel*', '') === a.said.replace('*Cancel*', ''), 'a locked-layer object is refused, with the same words as MOVE', JSON.stringify([a, b]));

  console.log('== 6 block with attributes, hatch, dimension: as the single commands');
  const rich = async () => {
    await fresh();
    await cc(async () => {
      const HA = await import('/assets/apps/cadcraft/dev/hatch-assoc.js'), DA = await import('/assets/apps/cadcraft/dev/dims-assoc.js');
      const d = window.cadcraft.doc;
      d.change('fx', () => {
        d.defineBlock({ name: 'TAGGED', base: { x: 0, y: 0 }, entities: [{ type: 'line', x1: 0, y1: 0, x2: 4, y2: 0 }], attdefs: [{ tag: 'NO', prompt: 'No', def: '1', x: 0, y: 1, h: 2, rot: 0, ha: 'left', va: 'baseline', wf: 1, layer: '0', color: null }] });
        d.add({ type: 'insert', block: 'TAGGED', layer: '0', x: 60, y: 0, sx: 1, sy: 1, rot: 0, attrs: { NO: '101' } });
        d.add({ type: 'poly', closed: true, pts: [{ x: 0, y: 0, b: 0 }, { x: 20, y: 0, b: 0 }, { x: 20, y: 10, b: 0 }, { x: 0, y: 10, b: 0 }] });
        d.add({ type: 'hatch', layer: '0', pattern: 'ANSI31', pscale: 1, solid: false, loops: [[0, 0, 20, 0, 20, 10, 0, 10, 0, 0]] });
        d.add({ type: 'dim', kind: 'linear', layer: '0', p1: { x: 0, y: 0 }, p2: { x: 20, y: 0 }, loc: { x: 10, y: -8 }, rot: 0 });
      });
      const [, poly, hat, dim] = d.all();
      d.change('tie', () => HA.linkHatch(d, d.get(hat.id), [{ ids: [poly.id] }]));
      DA.reassociate(d, dim.id, { p1: { id: poly.id, g: DA.hostAt(d, { x: 0, y: 0 }, dim.id).g }, p2: { id: poly.id, g: DA.hostAt(d, { x: 20, y: 0 }, dim.id).g } });
      d.undoStack.length = 0;
    });
    await wait(300);
    return cc(() => { const a = window.cadcraft.doc.all(); return { ins: a.find((x) => x.type === 'insert').id, poly: a.find((x) => x.type === 'poly').id }; });
  };
  const pick = (f) => cc((v) => window.cadcraft.host.setSelection(new Set([v.ins, v.poly])), f);
  let f = await rich();
  const single = [];
  await pick(f); await typeCmd('MOVE'); await typeCmd('0,0'); await typeCmd('30,0'); single.push(await snap());
  await pick(f); await typeCmd('ROTATE'); await typeCmd('30,0'); await typeCmd('30'); single.push(await snap());
  await pick(f); await typeCmd('SCALE'); await typeCmd('30,0'); await typeCmd('2'); single.push(await snap());
  f = await rich();
  const clean = await snap();
  await pick(f); await typeCmd('MOCORO'); await typeCmd('0,0');
  await typeCmd('Move'); await typeCmd('30,0');
  ok(await snap() === single[0], 'Move as MOVE');
  await typeCmd('Rotate'); await typeCmd('30');
  ok(await snap() === single[1], 'Rotate as ROTATE');
  await typeCmd('Scale'); await typeCmd('2');
  ok(await snap() === single[2], 'Scale as SCALE');
  const tie = await cc(() => { const a = window.cadcraft.doc.all(), dm = a.find((x) => x.type === 'dim'), pl = a.find((x) => x.type === 'poly').pts, h = a.find((x) => x.type === 'hatch').loops[0]; return { len: Math.hypot(dm.p2.x - dm.p1.x, dm.p2.y - dm.p1.y), dim: Math.hypot(dm.p1.x - pl[0].x, dm.p1.y - pl[0].y), hatch: Math.hypot(h[0] - pl[0].x, h[1] - pl[0].y), attr: a.find((x) => x.type === 'insert').attrs.NO }; });
  ok(near(tie.len, 40) && near(tie.dim, 0) && near(tie.hatch, 0) && tie.attr === '101', 'the dimension and the hatch still follow; the attribute keeps its value', JSON.stringify(tie));
  await page.screenshot({ path: 'tmp/mw833/rich.png' });
  await typeCmd('X'); await page.keyboard.press('Control+z'); await wait(300);
  ok(await snap() === clean, 'one Ctrl+Z after eXit restores all of them');

  console.log('== ribbon, menus, help');
  await fresh();
  const tool = await cc(() => { const b = document.querySelector('[data-tb-key="Modify"] [data-cmd="MOCORO"]'); return b && { prev: b.previousElementSibling?.dataset.cmd, shown: b.getClientRects().length > 0, glyph: b.querySelector('i.bi, svg')?.getAttribute('class'), move: b.previousElementSibling?.querySelector('i.bi, svg')?.getAttribute('class') }; });
  ok(tool && tool.prev === 'MOVE' && tool.shown && !!tool.glyph && tool.glyph !== tool.move, 'toolbar: MOCORO beside Move with an icon of its own', JSON.stringify(tool));
  // with an icon style that uses the CadCraft set, the command shows its own drawing
  await cc(() => localStorage.setItem('cc-icons', JSON.stringify({ style: 'full' })));
  await page.reload({ waitUntil: 'networkidle' }); await page.waitForFunction(() => !!window.cadcraft?.doc); await wait(900);
  const drawn = await cc(() => { const b = document.querySelector('[data-tb-key="Modify"] [data-cmd="MOCORO"]'); return { key: b?.querySelector('svg.ccic')?.dataset.ccic || '', shapes: b?.querySelector('svg.ccic')?.childElementCount || 0 }; });
  await page.screenshot({ path: 'tmp/mw833/full.png' });
  ok(drawn.key === 'mocoro' && drawn.shapes >= 4, 'full-color icons: the drawing for MOCORO', JSON.stringify(drawn));
  await typeCmd('HELP');
  ok(/MOCORO — Move, copy, rotate and scale/.test(await history()), 'MOCORO is in the command list');
  for (const style of ['drafting', 'ribbon']) {
    await cc((st) => localStorage.setItem('cadcraft.input', JSON.stringify({ style: st })), style);
    await page.reload({ waitUntil: 'networkidle' }); await page.waitForFunction(() => !!window.cadcraft?.doc); await wait(900);
    if (style === 'ribbon') { const tab = page.getByRole('tab', { name: 'Modify', exact: true }).first(); if (await tab.count()) { await tab.click(); await wait(500); } }
    const look = (names) => cc((ns) => [...document.querySelectorAll(ns.map((n) => `[data-cmd="${n}"]`).join())].filter((b) => b.getClientRects().length).map((b) => ({ drawn: !!b.querySelector('svg.ccic'), text: b.textContent.trim() }))[0] || null, names);
    const found = await look(['MOCORO', 'modify.mocoro']), move = await look(['MOVE', 'modify.move']);
    await page.screenshot({ path: 'tmp/mw833/' + style + '.png' });
    ok(found && move && /MOCORO/.test(found.text) && found.drawn === move.drawn, style + ' ribbon: MOCORO shows in Modify, its icon drawn the way Move\'s is', JSON.stringify({ found, move }));
  }
  ok(await cc(async () => { const m = await import('/assets/scripts/app-workspace-icons.js'); return m.iconKey('modify.mocoro', 'MOCORO') === 'mocoro' && !!m.ICONS.mocoro; }), 'the icon set has a drawing for modify.mocoro');
  await cc(() => { localStorage.removeItem('cadcraft.input'); localStorage.removeItem('cc-icons'); });

  const real = problems.filter((p) => !(refused.length && /status of 429/.test(p)));
  if (refused.length) console.log('  note the server rate-limited ' + refused.length + ' request(s): ' + [...new Set(refused)].slice(0, 6).join(', '));
  ok(real.length === 0, 'no console errors', real.slice(0, 5).join(' | '));
} catch (err) {
  fail++;
  console.log('  FAIL the run stopped: ' + (err?.stack || err));
  console.log('  history: ' + (await history().catch(() => '')).slice(-600));
  if (problems.length) console.log('  ' + problems.slice(0, 8).join('\n  '));
}
console.log(await machine(page));
console.log(`${pass} passed, ${fail} failed`);
await browser.close();
process.exit(fail ? 1 : 0);
