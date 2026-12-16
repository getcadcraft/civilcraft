// SPDX-License-Identifier: Apache-2.0
/**
 * browser-textrecover.mjs — MW.868 TXTRECOVER (lettering drawn as lines back into text) in the CadCraft lab build, in a real
 * browser: the five acceptance checks of the brief. The engine's Node checks are test-textrecover.mjs.
 *
 *   flock /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw868 --lab --timeout 600 -- tools/cadcraft-test/browser-textrecover.mjs
 */
import fs from 'node:fs';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra !== '' ? ' — ' + extra : '')); } };
fs.mkdirSync('tmp/mw868', { recursive: true });

const browser = await launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cadcraft.tour', 'skipped'); localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-tours', 'off'); } catch { /* none */ } });
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
page.on('dialog', (d) => d.accept());
const wait = (n = 250) => page.waitForTimeout(n);
const cc = (fn, arg) => page.evaluate(fn, arg);
const typeCmd = async (s) => { await page.click('[data-cmd-input]'); if (s) await page.keyboard.type(s); await page.keyboard.press('Enter'); await wait(); };
const history = () => cc(() => document.querySelector('[data-history]').textContent);
const idle = async () => { for (let i = 0; i < 4 && await cc(() => window.cadcraft.engine.running); i++) { await page.keyboard.press('Escape'); await wait(); } };
const step = async (name, fn) => { console.log('== ' + name); try { await fn(); } catch (e) { fail++; console.log('  FAIL ' + name + ': ' + (e.stack || e.message).slice(0, 700)); console.log('  history: ' + (await history()).slice(-600)); } };
const shot = (n) => page.screenshot({ path: 'tmp/mw868/' + n + '.png' });
const state = () => cc(() => { const d = window.cadcraft.doc, all = d.all(); return { n: all.length, undo: d.undoStack.length, lines: all.filter((e) => e.type === 'line').length, texts: all.filter((e) => e.type === 'text').map((e) => ({ s: e.s, h: e.h, x: e.x, y: e.y, rot: e.rot, layer: e.layer, color: e.color })) }; });
const snapshot = () => cc(() => JSON.stringify(window.cadcraft.doc.all()));
const fresh = () => cc(() => { const d = window.cadcraft.doc; window.cadcraft.host.setSelection(new Set()); if (d.all().length) d.change('clear', () => { for (const e of [...d.all()]) d.remove(e.id); }); d.setLayer('LETTERS', { color: 3 }); d.undoStack.length = 0; d.redoStack.length = 0; });
const zoomAll = async () => { await typeCmd('ZOOM'); await typeCmd('E'); };
const select = (ids) => cc((ids) => window.cadcraft.host.setSelection(new Set(ids || window.cadcraft.doc.all().map((e) => e.id))), ids);
const panel = () => page.waitForSelector('[data-text-recover]', { timeout: 60000 });

/** The test drawing: the outlines of the plot's own font, every segment its own LINE. → the ids added */
const outlines = (text, o) => cc(async ([text, { x = 0, y = 0, h = 2.5, deg = 0 }]) => {
  const src = [...document.scripts].map((s) => s.src).find((s) => /\/cadcraft\.js(\?|$)/.test(s));
  const { plotFont } = await import(new URL('plot.js', src).href);
  const { glyphOutline } = await import(new URL('dwf.js', src).href);
  const font = await plotFont();
  const cap = Math.max(...glyphOutline(font, font.glyph(72)).flatMap((c) => c.map((p) => p[1])));
  const k = h / cap, a = deg * Math.PI / 180;
  const at = (u, v) => [x + u * Math.cos(a) - v * Math.sin(a), y + u * Math.sin(a) + v * Math.cos(a)];
  const path = (c) => {
    const pts = c.map(([px, py, on]) => ({ x: px * k, y: py * k, on }));
    const mid = (p, q) => ({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2, on: 1 });
    let st = pts.findIndex((q) => q.on); const seq = [];
    if (st < 0) { seq.push(mid(pts[0], pts[1])); st = 1; }
    for (let i = 0; i < pts.length; i++) seq.push(pts[(st + i) % pts.length]);
    const out = [[seq[0].x, seq[0].y]]; let cur = seq[0];
    for (let i = 1; i <= seq.length; i++) {
      const q = seq[i % seq.length];
      if (q.on) { if (seq[i - 1].on) { out.push([q.x, q.y]); cur = q; } continue; }
      const nx = seq[(i + 1) % seq.length], e = nx.on ? nx : mid(q, nx);
      for (let s = 1; s <= 5; s++) { const t = s / 5, u = 1 - t; out.push([u * u * cur.x + 2 * u * t * q.x + t * t * e.x, u * u * cur.y + 2 * u * t * q.y + t * t * e.y]); }
      cur = e; if (nx.on) i++;
    }
    return out;
  };
  const d = window.cadcraft.doc, ids = [];
  d.change('draw', () => {
    let pen = 0;
    for (const ch of text) {
      const g = font.glyph(ch.codePointAt(0));
      for (const c of glyphOutline(font, g)) {
        const p = path(c).map(([u, v]) => at(u + pen, v));
        for (let i = 1; i < p.length; i++) if (Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]) > 1e-9) ids.push(d.add({ type: 'line', layer: 'LETTERS', x1: p[i - 1][0], y1: p[i - 1][1], x2: p[i][0], y2: p[i][1] }).id);
      }
      pen += font.advance(g) * k;
    }
  });
  return ids;
}, [text, o || {}]);

/** Hand-drawn single-line letters (a 0.6 × 1 box, a little shaky) as LINE objects. → the ids added, letter by letter */
let seed = 7;
const jit = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 0.025;
const HAND = { E: [[[0.55, 1], [0, 1], [0, 0], [0.55, 0]], [[0, 0.52], [0.4, 0.52]]], X: [[[0, 0], [0.6, 1]], [[0, 1], [0.6, 0]]], T: [[[0, 1], [0.65, 1]], [[0.32, 1], [0.32, 0]]] };
const hand = (text, x, y, h) => {
  const letters = []; let pen = 0;
  for (const ch of text) {
    if (ch !== ' ') letters.push({ ch, segs: HAND[ch].flatMap((s) => { const p = s.map(([u, v]) => [x + pen + (u + jit()) * h, y + (v + jit()) * h]); return p.slice(1).map((q, i) => [p[i][0], p[i][1], q[0], q[1]]); }) });
    pen += 0.85 * h;
  }
  return cc((letters) => { const d = window.cadcraft.doc; let out; d.change('draw', () => { out = letters.map((l) => ({ ch: l.ch, ids: l.segs.map(([x1, y1, x2, y2]) => d.add({ type: 'line', layer: 'LETTERS', x1, y1, x2, y2 }).id) })); }); return out; }, letters);
};

const roomAt = async (deg) => {
  await fresh();
  await outlines('ROOM 101', { x: 10, y: 5, h: 2.5, deg });
  await zoomAll();
  const before = await state(), was = await snapshot();
  await shot(deg + '-1-lines');
  await select();
  await typeCmd('TXTRECOVER');
  await panel();
  await shot(deg + '-2-review');
  ok((await state()).n === before.n, 'the drawing is not changed while the list is open');
  const read = await page.$$eval('[data-tr-text]', (l) => l.map((i) => i.value));
  ok(read.length === 1 && read[0] === 'ROOM 101', 'the list has one text, ROOM 101', JSON.stringify(read));
  await page.click('[data-tr-ok]');
  await wait(400);
  const after = await state(), t = after.texts[0];
  await shot(deg + '-3-text');
  ok(after.n === 1 && after.texts.length === 1 && t.s === 'ROOM 101', 'Accept: one TEXT "ROOM 101" and no lines', JSON.stringify(after));
  ok(t && Math.abs(t.h - 2.5) <= 0.125, 'height within 5 percent of 2.5', t?.h);
  ok(t && Math.abs(Math.cos(t.rot - deg * Math.PI / 180) - 1) < 2e-4, 'angle ' + deg + '°', t && t.rot * 180 / Math.PI);
  ok(t && Math.abs(t.x - 10) < 0.15 && Math.abs(t.y - 5) < 0.15, 'at the place of the lettering', JSON.stringify(t));
  ok(t && t.layer === 'LETTERS', 'on the layer of the lines', t?.layer);
  ok(after.undo === before.undo + 1, 'one undo step', after.undo - before.undo);
  await typeCmd('U');
  await wait(300);
  ok(await snapshot() === was || (await state()).lines === before.lines && (await state()).texts.length === 0, 'one Undo restores the lines', JSON.stringify(await state()).slice(0, 200));
};

try {
  await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.cadcraft?.doc && !!window.cadcraft?.view);
  await cc(() => { try { localStorage.removeItem('cadcraft.txtrecover.letters'); } catch { /* none */ } document.querySelectorAll('.cc-hint, .nh-offer').forEach((n) => n.remove()); });
  await wait(800);

  await step('1 lines of "ROOM 101" become one text, one Undo', () => roomAt(0));
  await step('2 the same at 30 degrees', () => roomAt(30));

  await step('3 hand-drawn single-line letters: teach three, the others are found', async () => {
    await idle(); await fresh();
    const sample = await hand('EXT', 0, 12, 3);
    const rest = await hand('EXT TEXT', 0, 0, 3);
    await zoomAll();
    for (const l of sample) {
      await select(l.ids);
      await typeCmd('TXTTEACH');
      await typeCmd(l.ch);
      await typeCmd('');
    }
    const kept = await cc(() => JSON.parse(localStorage.getItem('cadcraft.txtrecover.letters') || '[]').map((l) => l.ch).join(''));
    ok(kept === 'EXT', 'three letters taught and kept on this computer', kept);
    await select(rest.flatMap((l) => l.ids));
    await typeCmd('TXTRECOVER');
    await panel();
    await shot('3-review');
    const read = await page.$$eval('[data-tr-text]', (l) => l.map((i) => i.value));
    ok(read.length === 1 && read[0] === 'EXT TEXT', 'the other occurrences are read: EXT TEXT', JSON.stringify(read));
    await page.click('[data-tr-ok]'); await wait(400);
    const s = await state();
    ok(s.texts.length === 1 && s.texts[0].s === 'EXT TEXT' && s.lines === sample.flatMap((l) => l.ids).length, 'only the lines that were read are replaced; the samples stay', JSON.stringify(s).slice(0, 300));
    await idle();
    await typeCmd('TXTRECOVER'); await typeCmd('FO');
    ok(await cc(() => localStorage.getItem('cadcraft.txtrecover.letters')) === null, 'Forget clears the taught letters');
  });

  await step('4 lettering with a rectangle and a circle: they are left alone (selected at the prompt)', async () => {
    await idle(); await fresh();
    await outlines('ROOM 101', { x: 0, y: 0, h: 3 });
    const shapes = await cc(() => { const d = window.cadcraft.doc; let ids; d.change('shapes', () => { const rect = [[30, -2], [44, -2], [44, 6], [30, 6]]; ids = rect.map((p, i) => d.add({ type: 'line', layer: 'LETTERS', x1: p[0], y1: p[1], x2: rect[(i + 1) % 4][0], y2: rect[(i + 1) % 4][1] }).id); ids.push(d.add({ type: 'circle', layer: 'LETTERS', cx: 52, cy: 2, r: 4 }).id); }); return ids; });
    await zoomAll();
    const was = await cc((ids) => JSON.stringify(ids.map((i) => window.cadcraft.doc.get(i))), shapes);
    await typeCmd('TXTRECOVER'); await typeCmd('ALL'); await typeCmd('');
    await panel();
    await shot('4-review');
    await page.click('[data-tr-ok]'); await wait(400);
    const s = await state();
    ok(s.texts.length === 1 && s.texts[0].s === 'ROOM 101', 'the lettering became ROOM 101', JSON.stringify(s.texts));
    ok(await cc((ids) => JSON.stringify(ids.map((i) => window.cadcraft.doc.get(i))), shapes) === was && s.n === shapes.length + 1, 'the rectangle and the circle are unchanged', s.n);
    await shot('4-after');
  });

  await step('5 Cancel changes nothing; unsure and edited letters', async () => {
    await idle(); await fresh();
    await outlines('PLAN 9', { x: 0, y: 0, h: 3 });
    await zoomAll();
    const was = await snapshot(), before = await state();
    await select();
    await typeCmd('TXTRECOVER');
    await panel();
    await page.click('[data-tr-item="0"] [data-tr-read]');
    await wait(400);
    await shot('5-review');
    await page.click('[data-tr-cancel]'); await wait(300);
    ok(!await page.$('[data-text-recover]'), 'the list closes');
    ok(await snapshot() === was && (await state()).undo === before.undo, 'Cancel changes nothing', JSON.stringify(await state()).slice(0, 200));
    await select();
    await typeCmd('TXTRECOVER');
    await panel();
    await page.fill('[data-tr-text="0"]', 'PLAN 10');
    await page.press('[data-tr-text="0"]', 'Enter'); await wait(400);
    const s = await state();
    ok(s.texts.length === 1 && s.texts[0].s === 'PLAN 10', 'a corrected text is what gets placed', JSON.stringify(s.texts));
  });

  await step('6 the menu entry, the help topic, no errors', async () => {
    await idle(); await fresh();
    const entry = await cc(() => { const b = document.querySelector('[data-cmd="TXTRECOVER"]'); return b ? (b.textContent || b.getAttribute('data-bs-title') || '').trim() : null; });
    ok(entry !== null, 'a toolbar / menu entry for TXTRECOVER', entry);
    await typeCmd('TXTRECOVER');
    await page.keyboard.press('F1'); await wait(1500);
    const help = await cc(() => document.body.innerText);
    ok(/TXTRECOVER/.test(help), 'F1 during the command shows its help');
    await shot('6-help');
    ok(!problems.length, 'no console or page errors', problems.slice(0, 3).join(' | '));
  });
} finally {
  await browser.close();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
