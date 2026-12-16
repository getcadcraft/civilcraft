// SPDX-License-Identifier: Apache-2.0
/**
 * browser-mw827.mjs — add-on right-click menu entries and grips in CadCraft's lab build, in a real browser: the acceptance
 * steps, with real right clicks. The test add-on (tools/addons-test/cadcraft/marks) is served into the lab page's add-on
 * folder by this run only. Node checks: bin/test-cadcraft-addons.mjs.
 *
 *   flock /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw827 --lab -- tools/cadcraft-test/browser-mw827.mjs
 */
// gpu-with: tools/addons-test/cadcraft/marks
import fs from 'node:fs';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra !== '' ? ' — ' + extra : '')); } };
fs.mkdirSync('tmp/mw827', { recursive: true });

const browser = await launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cadcraft.tour', 'skipped'); localStorage.setItem('cc-newhere', 'skipped'); } catch {} });
await ctx.route(/\/cadcraft\/[^/]+\/addons\/index\.json/, async (route) => {
  const res = await route.fetch();
  const j = await res.json().catch(() => ({ addons: [] }));
  await route.fulfill({ response: res, json: { ...j, addons: [...(j.addons || []), 'mw827-marks'] } });
});
await ctx.route(/\/addons\/mw827-marks\//, (route) => {
  const f = new URL(route.request().url()).pathname.split('/mw827-marks/')[1];
  if (!['addon.json', 'main.js', 'lang/en.json'].includes(f)) return route.fulfill({ status: 404, body: '' });
  return route.fulfill({ status: 200, contentType: f.endsWith('.js') ? 'text/javascript' : 'application/json', body: fs.readFileSync('tools/addons-test/cadcraft/marks/' + f) });
});
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const wait = (n = 200) => page.waitForTimeout(n);
const cc = (fn, arg) => page.evaluate(fn, arg);
const typeCmd = async (s) => { await page.click('[data-cmd-input]'); if (s) await page.keyboard.type(s); await page.keyboard.press('Enter'); await wait(); };
const history = () => cc(() => document.querySelector('[data-history]').textContent);
const screen = (x, y) => cc(([x, y]) => { const r = document.querySelector('[data-over]').getBoundingClientRect(); const s = window.cadcraft.view.toScreen(x, y); return { x: r.left + s.x, y: r.top + s.y }; }, [x, y]);
const clickAt = async (x, y, button = 'left') => { const p = await screen(x, y); await page.mouse.move(p.x, p.y); await wait(100); await page.mouse.click(p.x, p.y, { button }); await wait(300); };
const menu = () => cc(() => [...document.querySelectorAll('.cc-rightmenu [role="menuitem"]')].map((b) => b.textContent.trim()));
const closeMenu = async () => { await page.keyboard.press('Escape'); await wait(); };
const deselect = async () => { await cc(() => { window.cadcraft.host.setSelection(new Set()); }); await wait(); };
const line = () => cc(() => { const e = window.cadcraft.doc.all().find((x) => x.type === 'line'); return [e.x1, e.y1, e.x2, e.y2].join(); });
const setRight = async (v) => {
  await cc(() => document.querySelector('[data-app-settings]').showModal());
  await wait(400);
  await cc((v) => { const r = document.querySelector('[data-app-settings] input[name="ccRightClick"][value="' + v + '"]'); r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })); }, v);
  await cc(() => document.querySelector('[data-app-settings]').close());
  await wait();
};
const setAddon = async (on) => {
  await cc(() => document.querySelector('[data-app-settings]').showModal());
  await wait(400);
  const found = await cc((on) => { const c = document.querySelector('[data-addon-toggle="test.marks"]'); if (!c) return false; if (c.checked !== on) c.click(); return true; }, on);
  await wait(700);
  await cc(() => document.querySelector('[data-app-settings]').close());
  await wait();
  return found;
};

try {
  await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.cadcraft?.doc && !!window.__testMarks, null, { timeout: 60000 });
  ok(await cc(() => window.ccAddons.list().some((a) => a.id === 'test.marks' && a.state === 'active')), 'the test add-on is active in the lab page');
  await cc(() => {
    const d = window.cadcraft.doc;
    if (d.all().length) d.change('clear', () => { for (const e of [...d.all()]) d.remove(e.id); });
    d.change('setup', () => { d.add({ type: 'line', x1: -30, y1: 0, x2: 10, y2: 0, layer: '0' }); d.add({ type: 'circle', cx: 30, cy: 20, r: 8, layer: '0' }); });
    d.undoStack.length = 0; d.redoStack.length = 0;
    window.cadcraft.host.zoomWindow({ x: -60, y: -45 }, { x: 60, y: 45 });
  });
  await wait(500);

  console.log('\n== 4 right-click at Enter (the default): as before');
  await setRight('enter');
  await typeCmd('LINE'); await typeCmd('-40,-30'); await typeCmd('-20,-30');
  await clickAt(0, 30, 'right');
  ok((await menu()).length === 0 && !(await cc(() => window.cadcraft.engine.running)), 'a right click during LINE is Enter: it ends the command, no menu');
  await clickAt(0, 30, 'right');
  ok((await menu()).length === 0 && await cc(() => window.cadcraft.engine.running) === 'LINE', 'a right click with no command repeats LINE, no menu');
  await page.keyboard.press('Escape'); await wait();
  await cc(() => { const d = window.cadcraft.doc; d.change('clear', () => d.remove(d.all().at(-1).id)); d.undoStack.length = 0; });

  console.log('== 1 the menu');
  await setRight('menu');
  await clickAt(-20, 0);
  ok(await cc(() => window.cadcraft.host.selection.size) === 1, 'the line is selected by a click');
  await clickAt(0, 30, 'right');
  let m = await menu();
  ok(m.includes('Mark ends'), 'with a line selected the menu has Mark ends', m.join(' | '));
  await page.screenshot({ path: 'tmp/mw827/1-line-menu.png' });
  await closeMenu(); await deselect();
  await clickAt(38, 20);
  await clickAt(0, 30, 'right');
  m = await menu();
  ok(await cc(() => window.cadcraft.host.selection.size) === 1 && m.length > 3 && !m.includes('Mark ends'), 'with only a circle selected: the menu without Mark ends', m.join(' | '));
  await closeMenu(); await deselect();
  await clickAt(0, 30, 'right');
  m = await menu();
  ok(m.length > 3 && !m.includes('Mark ends') && m.includes('List everything <b>here</b>'), 'nothing selected: no Mark ends; the label with tags shows as text', m.join(' | '));
  ok(await cc(() => !document.querySelector('.cc-rightmenu b')), 'and makes no element');
  await page.screenshot({ path: 'tmp/mw827/1-nothing-menu.png' });
  await closeMenu();
  await typeCmd('LINE');
  await clickAt(0, 30, 'right');
  m = await menu();
  ok(m.includes('Cancel') && !m.includes('Mark ends') && !m.some((x) => x.startsWith('List everything')), 'while a command asks: its own menu only', m.join(' | '));
  await closeMenu();
  await page.click('[data-cmd-input]'); await page.keyboard.press('Escape'); await wait(); await deselect();

  console.log('== 2 pick it, undo');
  await cc(() => { window.cadcraft.doc.undoStack.length = 0; });
  await clickAt(-20, 0);
  await clickAt(0, 30, 'right');
  await page.locator('.cc-rightmenu [role="menuitem"]', { hasText: 'Mark ends' }).click(); await wait(400);
  ok(await line() === '-30,0,10,10', 'one end moved 10 units', await line());
  const h = await history();
  ok(/Grips: p1 -30,0; mid -10,0; p2 10,0/.test(h), 'the line\'s grips were listed', h.slice(-200));
  ok(await cc(() => window.cadcraft.doc.undoStack.length) === 1, 'as one undo step');
  await page.screenshot({ path: 'tmp/mw827/2-moved.png' });
  await typeCmd('U');
  ok(await line() === '-30,0,10,0', 'one Undo puts it back', await line());
  await deselect();

  console.log('== grips: locked layer, block and array');
  const locked = await cc(() => {
    const d = window.cadcraft.doc, a = window.__testMarks;
    let id;
    d.change('s', () => { d.addLayer({ name: 'HELD' }); id = d.add({ type: 'line', x1: 0, y1: -40, x2: 10, y2: -40, layer: 'HELD' }).id; });
    d.setLayer('HELD', { locked: true });
    const moved = a.grips.move(id, 'p2', { x: 20, y: -40 });
    const x2 = d.get(id).x2;
    d.setLayer('HELD', { locked: false });
    d.change('c', () => d.remove(id));
    return { moved, x2 };
  });
  ok(locked.moved === false && locked.x2 === 10 && /That object is on a locked layer\./.test(await history()), 'a locked layer is refused in words', JSON.stringify(locked));
  const blk = await cc(async () => {
    const d = window.cadcraft.doc, a = window.__testMarks, { makeArray } = await import('/assets/apps/cadcraft/dev/arrays.js');
    let id;
    d.change('blk', () => {
      d.defineBlock({ name: 'MW827', base: { x: 0, y: 0 }, entities: [{ type: 'line', x1: 0, y1: 0, x2: 4, y2: 0, layer: '0' }] });
      id = d.add({ type: 'insert', block: 'MW827', x: -20, y: 30, rot: 0, sx: 1, sy: 1, layer: '0' }).id;
      makeArray(d, [d.add({ type: 'line', x1: -50, y1: -20, x2: -46, y2: -20, layer: '0' })], { kind: 'rect', rows: 1, cols: 3, dx: 10, dy: 10 });
    });
    const keys = a.grips.list([id]).map((g) => g.key).join();
    return { keys, moved: a.grips.move(id, 'p', { x: -20, y: 37 }), y: d.get(id).y };
  });
  ok(blk.keys === 'p' && blk.moved === true && blk.y === 37, 'a block reference answers: its grip listed and moved', JSON.stringify(blk));
  const arr = await cc(() => {
    const d = window.cadcraft.doc, a = window.__testMarks, e = d.all().find((x) => x.type === 'insert' && x.block !== 'MW827');
    if (!e) return null;
    const keys = a.grips.list([e.id]).map((g) => g.key);
    const g = a.grips.list([e.id]).find((x) => x.key === 'arr:dx');
    const before = d.undoStack.length, width = () => a.grips.list([e.id]).find((x) => x.key === 'arr:dx');
    const moved = g ? a.grips.move(e.id, 'arr:dx', { x: g.x + 5, y: g.y }) : false;
    return { keys, moved, by: g ? width().x - g.x : 0, steps: d.undoStack.length - before };
  });
  ok(arr && arr.keys.includes('arr:dx') && arr.moved === true && Math.abs(arr.by - 5) < 1e-9 && arr.steps === 1, 'an array answers: its spacing grip listed and moved, one step', JSON.stringify(arr));
  if (await cc(() => !!window.cadcraft.engine.running)) await page.keyboard.press('Escape');
  await deselect();

  console.log('== 3 switch off');
  ok(await setAddon(false), 'Settings lists the test add-on with its switch');
  await cc(() => { const d = window.cadcraft.doc; const e = d.all().find((x) => x.type === 'line'); window.cadcraft.host.setSelection(new Set([e.id])); });
  await clickAt(0, 30, 'right');
  m = await menu();
  ok(m.length > 3 && !m.includes('Mark ends'), 'switched off: Mark ends is gone', m.join(' | '));
  await page.screenshot({ path: 'tmp/mw827/3-off-menu.png' });
  await closeMenu();
  await setAddon(true);
  await cc(() => { const d = window.cadcraft.doc; const e = d.all().find((x) => x.type === 'line'); window.cadcraft.host.setSelection(new Set([e.id])); });
  await clickAt(0, 30, 'right');
  ok((await menu()).includes('Mark ends'), 'and back when switched on again', (await menu()).join(' | '));
  await closeMenu();
  await setRight('enter');
  console.log('machine: ' + await machine(page));
} catch (e) {
  fail++; console.log('  FAIL ' + (e.stack || e.message));
} finally {
  const real = problems.filter((p) => !/429|Failed to load resource/.test(p));
  ok(!real.length, 'no page errors', real.slice(0, 5).join(' || '));
  await browser.close();
}
console.log(`\nmw827 browser: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
