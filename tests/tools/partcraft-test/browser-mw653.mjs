#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw653.mjs — 0.15 MW.653 on https://getcadcraft.com/lab/partcraft (the mesh kernel), by real clicks and keys:
 * Flip curve on an arc and Undo; Fillet with Alt+click on a box's top face, and with the tick; Measure three edges of
 * 10, 20 and 30 mm; (−) before a free sketch's name, gone once fully defined, (+) when over defined, and the setting.
 *   tools/gpu-remote/run.sh --session mw653 --lab -- tools/partcraft-test/browser-mw653.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE, machine } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(REPO, 'tmp/mw653/shots'); fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-autofocus', 'off'); localStorage.removeItem('partcraft.exactKernel'); localStorage.setItem('cc-workspace', 'standard'); localStorage.removeItem('cc-workspace-app'); localStorage.setItem('cc-hint-closed:partcraft', '1'); } catch { /* no storage */ } });
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error' && !/\/api\/(library|account)\//.test(m.location()?.url || '')) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const pc = (fn, a) => page.evaluate(fn, a);
const settle = async () => { await pc(() => window.partcraft.built()); await page.waitForTimeout(300); await pc(() => window.partcraft.built()); };
const noRecover = async () => { await page.waitForTimeout(600); await pc(() => document.querySelector('dialog[data-autosave-dialog]')?.close()); };
const shot = async (n) => { await page.waitForTimeout(250); await page.screenshot({ path: path.join(OUT, n + '.png') }); };
const status = () => page.textContent('[data-status]');
const tool = async (cmd) => {
  const b = page.locator(`.pc-tools [data-cmd="${cmd}"]`).first();
  if (!(await b.isVisible())) await page.click(`.pc-tools details:has([data-cmd="${cmd}"]) > summary`);
  await b.click(); await page.waitForTimeout(250);
};
const openPart = async (shape) => {
  await pc(async (shape) => { const P = await import('/assets/apps/partcraft/dev/part.js'); const part = P.newPart('T'); if (shape) P.addFeature(part, 'shape', shape); window.partcraft.openText(P.toJSON(part), 'T.partcraft.json'); }, shape || null);
  if (await page.$('dialog[open] button[data-key="discard"]')) await page.click('dialog[open] button[data-key="discard"]');
  await settle(); await noRecover();
};
const screen3d = (p) => pc((p) => { const v = new window.partcraft.host.THREE.Vector3(...p).project(window.partcraft.view.camera), r = window.partcraft.view.canvas.getBoundingClientRect(); return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height]; }, p);
const click3d = async (p, mods = []) => { const [x, y] = await screen3d(p); await page.mouse.move(x, y); for (const m of mods) await page.keyboard.down(m); await page.mouse.click(x, y); for (const m of mods) await page.keyboard.up(m); await settle(); };
const bounds = () => pc(() => { const b = window.partcraft.regen.stats.bbox; return { lo: [...b.min], hi: [...b.max] }; });
const sk2page = (p) => pc((p) => { const e = window.partcraft.editor, r = e.canvas.getBoundingClientRect(), [x, y] = e.toScreen(p); return [r.left + x, r.top + y]; }, p);
const clickSk = async (p) => { const [x, y] = await sk2page(p); await page.mouse.move(x, y); await page.mouse.click(x, y); await page.waitForTimeout(150); };
const openSketch = async () => {
  await page.click('[data-plane="front"]');
  await tool('sketch');
  await page.waitForFunction(() => window.partcraft.mode === 'sketch');
  await pc(() => window.partcraft.editor.setView({ cx: 10, cy: 5, s: 14 }));
};
const inSketch = (fn) => pc(async (src) => { const S = await import('/assets/apps/partcraft/dev/sketch.js'); window.partcraft.editor.host.commit('test', (sk) => { new Function('S', 'sk', src)(S, sk); }); }, fn);
const sketch = () => pc(() => JSON.parse(JSON.stringify(window.partcraft.part.features.find((f) => f.id === window.partcraft.editing).sketch)));
const arcNow = async () => { const sk = await sketch(), a = sk.entities.find((e) => e.type === 'arc'), at = (id) => { const p = sk.entities.find((e) => e.id === id); return [p.x, p.y]; }; return { c: at(a.c), s: at(a.s), e: at(a.e), types: sk.constraints.map((c) => c.type) }; };
const near = (a, b, t = 1e-6) => Math.abs(a - b) <= t;
const same = (a, b) => near(a[0], b[0]) && near(a[1], b[1]);
const rows = () => pc(() => [...document.querySelectorAll('[data-measure] dt')].map((d) => [d.textContent, d.nextElementSibling.textContent]));
const treeRow = () => pc(() => { const b = [...document.querySelectorAll('.pc-node[data-id]')].find((n) => /Sketch/.test(n.textContent)); return b ? { name: b.querySelector('.pc-node-name').textContent, title: b.querySelector('[data-sk-mark]')?.title || '', mark: b.querySelector('[data-sk-mark]')?.dataset.skMark || '' } : null; });

try {
  await page.goto(BASE + '/lab/partcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 });
  await settle(); await noRecover();
  console.log('machine: ' + await machine(page));

  console.log('\n== Flip curve');
  await openPart();
  await openSketch();
  await inSketch("S.addArc(sk, [10, 0], [20, 0], [0, 0]);");
  await pc(() => window.partcraft.editor.setTool('select'));
  const before = await arcNow();
  await clickSk([10, 10]);
  ok(await page.isVisible('[data-flip-curve]'), 'the arc selected: Flip curve is offered');
  await shot('1-arc');
  await page.click('[data-flip-curve]'); await settle();
  let a = await arcNow();
  ok(same(a.s, before.e) && same(a.e, before.s) && same(a.c, before.c), 'half circle: same ends, roles changed: ' + JSON.stringify(a));
  ok(/flipped/i.test(await status()), 'status: ' + await status());
  await shot('2-flipped');
  await page.keyboard.press('Control+z'); await settle();
  a = await arcNow();
  ok(same(a.s, before.s) && same(a.e, before.e), 'Undo restores');
  // a quarter arc with a line tangent at one end
  await openPart(); await openSketch();
  await inSketch("const a = S.addArc(sk, [10, 0], [20, 0], [10, 10]); const l = S.addLine(sk, a.s, [20, -8]); S.addConstraint(sk, 'tangent', [l.id, a.id]);");
  await pc(() => window.partcraft.editor.setTool('select'));
  const q = await arcNow();
  await clickSk([10 + 10 * Math.cos(Math.PI / 4), 10 * Math.sin(Math.PI / 4)]);
  await page.click('[data-flip-curve]'); await settle();
  a = await arcNow();
  ok(same(a.c, [20, 10]) && same(a.s, q.e) && same(a.e, q.s), 'quarter arc: centre mirrored to 20, 10; ends where they were: ' + JSON.stringify(a.c));
  ok(!a.types.includes('tangent') && a.types.includes('coincident') && /Tangent/.test(await status()), 'the tangent is named and removed: ' + await status());
  await shot('3-tangent-named');
  await page.keyboard.press('Control+z'); await settle();
  a = await arcNow();
  ok(same(a.c, q.c) && a.types.includes('tangent'), 'one Undo brings back the curve and the tangent');
  await tool('exit-sketch');

  console.log('\n== Fillet: Alt+click a face');
  await openPart({ kind: 'box', length: 60, width: 40, height: 40 });
  await tool('fillet');
  await page.waitForFunction(() => window.partcraft.mode === 'pick');
  let b = await bounds();
  const top = [(b.lo[0] + b.hi[0]) / 2, b.hi[1], (b.lo[2] + b.hi[2]) / 2];
  await click3d(top, ['Alt']);
  const last = () => pc(() => { const f = window.partcraft.part.features.at(-1); return { type: f.type, n: f.edges?.length, status: window.partcraft.regen.results.get(f.id)?.status }; });
  let f = await last();
  const listed = await page.locator('[data-props] ul.pc-list li').count();
  ok(f.n === 4 && listed === 4, `Alt+click the top face: ${f.n} edges, ${listed} listed: ` + await status());
  await shot('4-alt-click');
  await tool('done').catch(() => page.keyboard.press('Escape'));
  await settle();
  f = await last();
  const mode = await pc(() => window.partcraft.mode);
  ok(mode === 'model' && f.n === 4 && f.status === 'ok', `Done: the fillet builds (${mode}, ${f.status})`);
  await shot('5-fillet-built');
  console.log('\n== Chamfer: the tick');
  await openPart({ kind: 'box', length: 60, width: 40, height: 40 });
  await tool('chamfer');
  await page.waitForFunction(() => window.partcraft.mode === 'pick');
  await click3d(top);
  ok((await last()).n === 0, 'without the tick a plain click on a face adds nothing');
  await page.check('[data-face-click]');
  ok(/adds all the edges/.test(await status()), 'the tick says what it does: ' + await status());
  await click3d(top);
  ok((await last()).n === 4, 'tick: a plain click on the face adds its 4 edges');
  await click3d(top);
  ok((await last()).n === 4 && /already picked/.test(await status()), 'again: nothing added twice');
  await page.uncheck('[data-face-click]');
  await page.keyboard.press('Escape'); await settle();

  console.log('\n== Measure three edges');
  await openPart({ kind: 'box', length: 10, width: 20, height: 30 });
  await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); });
  await page.waitForTimeout(800);
  b = await bounds();
  const size = b.hi.map((v, i) => v - b.lo[i]);
  const cam = await pc(() => window.partcraft.view.camera.position.toArray());
  const mid = b.lo.map((v, i) => (v + b.hi[i]) / 2);
  const corner = mid.map((v, i) => (cam[i] > v ? b.hi[i] : b.lo[i]));   // the corner nearest the eye: its three edges are in view
  await page.keyboard.press('m');
  await page.waitForSelector('[data-measure]');
  await page.uncheck('[data-measure-both]');   // MW.736: this test reads one unit system
  // the card is over the left of the view: zoom out and pan the box clear of it, so every click lands on the model
  await page.mouse.move(850, 550); for (let i = 0; i < 4; i++) { await page.mouse.wheel(0, 200); await page.waitForTimeout(150); }
  await page.mouse.down({ button: 'right' }); await page.mouse.move(1030, 640, { steps: 8 }); await page.mouse.up({ button: 'right' });
  await page.waitForTimeout(600); await page.keyboard.press('Escape'); if (!(await page.$('[data-measure]'))) await page.keyboard.press('m');
  const along = (axis) => corner.map((v, i) => (i === axis ? v + (mid[i] - v) * 0.5 : v));   // a quarter of the way: away from the ends and the middle
  for (const axis of [0, 1, 2]) {
    const [x, y] = await screen3d(along(axis));
    ok(await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.tagName === 'CANVAS', [x, y]), `edge ${axis + 1}: the click lands on the model`);
    await click3d(along(axis));
  }
  let r = await rows();
  const total = r.find(([k]) => /Total length/.test(k));
  ok(total && total[0] === 'Total length (3 edges)' && /^60(\.0+)? mm$/.test(total[1]), `edges of ${size.join(', ')}: ${JSON.stringify(total)}`);
  await shot('6-total');
  await click3d(along(2));
  r = await rows();
  const two = r.find(([k]) => /Total length/.test(k));
  ok(two && /2 edges/.test(two[0]) && r.some(([k]) => /Minimum distance/.test(k)), 'a picked edge clicked again leaves: ' + JSON.stringify(two));
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape');

  console.log('\n== History marks');
  await openPart(); await openSketch();
  await inSketch("S.addLine(sk, [2, 1], [15, 3]);");
  await tool('exit-sketch'); await settle();
  await pc(() => document.querySelector('[data-define-no]')?.click());
  let t = await treeRow();
  ok(t && t.mark === 'under' && t.name.startsWith('(−) Sketch') && /4 degrees/.test(t.title), 'free line: ' + JSON.stringify(t));
  await shot('7-under');
  const sid = await pc(() => window.partcraft.part.features[0].id);
  await pc((id) => window.partcraft.editSketch(id), sid);
  await inSketch("const l = sk.entities.find((e) => e.type === 'line'); S.addConstraint(sk, 'fix', [l.p1]); S.addConstraint(sk, 'fix', [l.p2]);");
  await tool('exit-sketch'); await settle();
  t = await treeRow();
  ok(t && !t.mark && /^Sketch/.test(t.name), 'fully defined: the mark is gone: ' + JSON.stringify(t));
  await pc((id) => window.partcraft.editSketch(id), sid);
  await inSketch("const l = sk.entities.find((e) => e.type === 'line'); S.addConstraint(sk, 'distance', [l.id]);");
  await tool('exit-sketch'); await settle();
  t = await treeRow();
  ok(t && t.mark === 'over' && t.name.startsWith('(+) Sketch'), 'one dimension too many: ' + JSON.stringify(t));
  await shot('8-over');
  const toggle = (on) => pc((on) => { const c = document.querySelector('[data-app-settings] input[name="pcSketchMarks"]'); c.checked = on; c.dispatchEvent(new Event('change', { bubbles: true })); }, on);
  ok(await page.locator('input[name="pcSketchMarks"]').count() === 1, 'Settings has the checkbox');
  await toggle(false); await settle();
  t = await treeRow();
  ok(t && !t.mark && /^Sketch/.test(t.name) && /without marks/.test(await status()), 'setting off: no mark: ' + await status());
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 }); await noRecover();
  ok(await pc(() => window.partcraft.settings.sketchMarks === false), 'the setting is kept over a reload');
  await toggle(true);
} catch (e) {
  ok(false, 'stopped: ' + e.message.split('\n').slice(0, 12).join(' / ') + ' @ ' + (e.stack.match(/browser-mw653\.mjs:\d+/g) || []).join(' '));
  await shot('stopped').catch(() => {});
}
ok(!problems.length, 'no page errors' + (problems.length ? ': ' + problems.slice(0, 5).join(' | ') : ''));
console.log(`\n${pass} passed, ${fail} failed`);
await browser.close();
process.exit(fail ? 1 : 0);
