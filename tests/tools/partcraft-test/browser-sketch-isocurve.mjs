#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// gpu-with: public_html/assets/apps/partcraft/dev public_html/assets/vendor/manifold-3d
/**
 * browser-sketch-isocurve.mjs — 0.15 MW.642 in https://getcadcraft.com/lab/partcraft by real clicks and keys: a curved surface made in
 * the Surfaces workspace, a sketch on the Top plane beside it, Line of a surface (along u and along v, with the preview), one Undo, a
 * dimension to one of the lines, a closed profile that uses one extruded, save and open; and Project edge with a click on the surface.
 *   flock /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw642 --lab --timeout 3000 -- tools/partcraft-test/browser-sketch-isocurve.mjs
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));

export async function run(h) {
  const { page, ok, pc, built, tool, shot, near } = h;
  const limited = [];
  page.on('response', (r) => { if (r.status() === 429) limited.push(new URL(r.url()).pathname); });
  h.problems.length = 0; await h.open();
  const status = async () => (await page.textContent('[data-status]')).trim();
  const sk2page = (p) => pc((q) => { const e = window.partcraft.editor; const r = e.canvas.getBoundingClientRect(); const [x, y] = e.toScreen(q); return [r.left + x, r.top + y]; }, p);
  const clickSk = async (p) => { const [x, y] = await sk2page(p); await page.mouse.move(x - 1, y - 1); await page.mouse.move(x, y); await page.mouse.click(x, y); await page.waitForTimeout(80); };
  const sk = () => pc(() => { const w = window.partcraft; const f = w.part.features.filter((x) => x.type === 'sketch').at(-1); return JSON.parse(JSON.stringify(f.sketch)); });
  const splines = async () => (await sk()).entities.filter((e) => e.type === 'spline');
  const at = (s, id) => { const p = id === 'O' ? { x: 0, y: 0 } : s.entities.find((e) => e.id === id); return [p.x, p.y]; };
  const view = () => pc(() => window.partcraft.editor.setView({ cx: 50, cy: 20, s: 6 }));
  const menu = async (cmd) => { await page.click('[data-sketch-menu] > summary'); await page.click(`[data-sketch-menu] [data-cmd="${cmd}"]`); await page.waitForTimeout(120); };

  console.log('\n== a curved surface');
  await page.click('[data-cmd="new"]');
  if (await page.$('dialog[open]')) await page.click('dialog[open] button[data-key="discard"]');
  await page.waitForFunction(() => window.partcraft.part.features.length === 0);
  await page.selectOption('[data-workspace]', 'surfaces');
  await page.waitForSelector('[data-nurbs-panel]');
  const mine = [];
  const listed = () => page.$$eval('[data-nurbs-item]', (x) => x.map((e) => e.dataset.nurbsItem));
  const study = () => pc(() => (window.partcraft.part.studies?.nurbs?.items || []).map((i) => i.id + ' ' + i.kind + ' ' + JSON.stringify(i.curve?.cps || i.curve?.points || i.curve || '').slice(0, 160)));
  console.log('  note study before: ' + JSON.stringify(await listed()));
  for (const pts of ['0, 30, 0\n30, 48, 0\n70, 36, 0\n100, 30, 0', '0, 30, -60\n25, 40, -60\n65, 52, -60\n100, 30, -60']) {
    const had = await listed();
    await page.click('[data-nurbs-start="curve.points"]');
    await page.fill('[data-nurbs-points]', pts); await page.press('[data-nurbs-points]', 'Tab');
    await page.click('[data-nurbs-run]');
    await page.waitForFunction((n) => document.querySelectorAll('[data-nurbs-item]').length > n, had.length);
    mine.push(...(await listed()).filter((id) => !had.includes(id)));
    console.log('  note study now: ' + JSON.stringify(await study()));
  }
  ok(mine.length === 2, 'two curves by typed points (' + mine.join(', ') + ' of ' + (await listed()).join(', ') + ')');
  await page.click('[data-nurbs-start="surface.loft"]');
  for (const id of mine.slice(-2)) await page.click(`[data-nurbs-pick="${id}"]`);
  await page.waitForSelector('[data-nurbs-need="ready"]');
  await page.click('[data-nurbs-run]');
  await page.waitForFunction(() => window.partcraft.part.studies?.nurbs?.items.some((i) => i.kind === 'surface'));
  ok(true, 'two curves lofted: the part has a curved surface');
  await shot('mw642-surface');

  console.log('\n== a sketch on the Top plane, beside it');
  await page.selectOption('[data-workspace]', 'design');
  await page.click('[data-plane="top"]');
  await tool('sketch');
  await page.waitForFunction(() => window.partcraft.mode === 'sketch');
  await view();
  await menu('tool-surface-line');
  ok(await page.isVisible('[data-surfline-card]'), 'Sketch More › Line of a surface opens its card');
  ok((await page.$$eval('[data-surfline-surface] option', (o) => o.length)) === 1 && /does not follow/.test(await page.textContent('[data-surfline-card]')), 'the card lists the surface and says the line does not follow later edits');
  const inked = () => pc(() => { const c = window.partcraft.editor.canvas, d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n += i % 1009; return n; });
  const before = await inked();
  await page.fill('[data-surfline-place]', '0.8'); await page.waitForTimeout(150);
  ok((await inked()) !== before && (await splines()).length === 0, 'typing another place redraws the preview and adds nothing');
  await shot('mw642-preview');

  console.log('\n== the u line and the v line');
  const add = async (dir, place) => { await page.selectOption('[data-surfline-dir]', dir); await page.fill('[data-surfline-place]', String(place)); await page.click('[data-surfline-add]'); await page.waitForTimeout(200); };
  const errOf = async () => Number(/spline: ([0-9.e+-]+) mm/.exec(await status())?.[1]);
  await add('u', 0.5);
  let msg = await status(), e1 = await errOf();
  ok((await splines()).length === 1 && e1 >= 0 && e1 <= 0.1 && /does not follow/.test(msg), `Along u at 0.5 adds one spline; the status line says: ${msg}`);
  await add('v', 0.3);
  msg = await status(); const e2 = await errOf();
  let s = await sk();
  ok((await splines()).length === 2 && e2 >= 0 && e2 <= 0.1 && s.entities.every((e) => !e.proj), `Along v at 0.3 adds a second spline, with no link kept: ${msg}`);
  await shot('mw642-two-lines');
  await page.click('.pc-tools [data-cmd="undo"]'); await page.waitForTimeout(250);
  ok((await splines()).length === 1, 'one Undo takes the v line away');
  await page.click('.pc-tools [data-cmd="redo"]'); await page.waitForTimeout(250);
  ok((await splines()).length === 2, 'and Redo brings it back');

  console.log('\n== construction, a dimension, a closed profile');
  await pc(() => window.partcraft.editor.setTool('select'));
  await view();
  s = await sk();
  const [a, b] = await splines();
  const onB = await pc((id) => { const S = window.partcraft.S; const k = window.partcraft.part.features.filter((x) => x.type === 'sketch').at(-1).sketch; const poly = S.tessSpline(k, S.byId(k, id), 48); return poly[Math.round(poly.length * 0.2)]; }, b.id);
  await clickSk(onB);
  await page.keyboard.press('q'); await page.waitForTimeout(150);
  ok((await splines())[1].construction === true, 'Q makes the v line construction');
  s = await sk();
  const A = at(s, a.pts[0]), B = at(s, a.pts.at(-1));
  await pc(() => window.partcraft.editor.setTool('point'));
  await clickSk([A[0] + 4, A[1] + 14]);
  await page.keyboard.press('d');
  const free = (await sk()).entities.filter((e) => e.type === 'point').at(-1);
  await clickSk([free.x, free.y]);
  await clickSk(A);
  await clickSk([free.x - 14, (free.y + A[1]) / 2 + 3]);
  await page.waitForSelector('[data-dim-input]:not([hidden])');
  await page.fill('[data-dim-input]', '18'); await page.press('[data-dim-input]', 'Enter'); await page.waitForTimeout(200);
  s = await sk();
  const dim = s.constraints.find((c) => c.value === 18), moved = dim && at(s, free.id);
  const off = moved ? Math.max(...['x', 'y', 'd'].map((k) => (k === 'd' && Math.abs(Math.hypot(moved[0] - A[0], moved[1] - A[1]) - 18) < 1e-6 ? 1 : k === 'x' && Math.abs(Math.abs(moved[0] - A[0]) - 18) < 1e-6 ? 1 : k === 'y' && Math.abs(Math.abs(moved[1] - A[1]) - 18) < 1e-6 ? 1 : 0))) : 0;
  ok(!!dim && off === 1 && near(at(s, a.pts[0])[0], A[0], 1e-9), `a dimension of 18 to the end of the u line (${dim?.type}): the free point moves, the line stays`);
  await pc(() => window.partcraft.editor.setTool('line'));
  const len = Math.hypot(B[0] - A[0], B[1] - A[1]), down = [(B[1] - A[1]) / len * 25, -(B[0] - A[0]) / len * 25];   // square to the line, away from the far side
  const C1 = [B[0] + down[0], B[1] + down[1]], C2 = [A[0] + down[0], A[1] + down[1]];
  await clickSk(B); await clickSk(C1); await clickSk(C2); await clickSk(A);
  await page.keyboard.press('Escape');
  await pc(() => window.partcraft.editor.setTool('select'));
  const lines = (await sk()).entities.filter((e) => e.type === 'line').length;
  await shot('mw642-profile');
  await tool('exit-sketch'); await built();
  await tool('extrude'); await built();
  const st = await pc(() => { const w = window.partcraft; return { v: w.regen.stats?.volume, all: [...w.regen.results.values()].map((r) => r.status + (r.message ? ' ' + r.message : '')) }; });
  ok(lines === 3 && st.v > 100 && st.all.every((r) => r === 'ok'), `three lines close the u line into a profile and it extrudes (${lines} lines, ${st.v?.toFixed(1)} mm³, ${st.all.join(', ')})`);
  await shot('mw642-extrude');

  console.log('\n== save and open');
  const text = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  await page.click('[data-cmd="new"]');
  if (await page.$('dialog[open]')) await page.click('dialog[open] button[data-key="discard"]');
  await page.waitForFunction(() => window.partcraft.part.features.length === 0);
  await pc((t) => window.partcraft.openText(t, 'Surface line.partcraft.json'), text);
  await built();
  const back = await pc(() => { const w = window.partcraft; const k = w.part.features.find((f) => f.type === 'sketch').sketch; return { splines: k.entities.filter((e) => e.type === 'spline').length, proj: k.entities.some((e) => e.proj), ok: [...w.regen.results.values()].every((r) => r.status === 'ok'), v: w.regen.stats?.volume }; });
  ok(back.splines === 2 && !back.proj && back.ok && Math.abs(back.v - st.v) < 1e-6, `saved and opened: both splines, the same solid (${back.v?.toFixed(1)} mm³)`);

  console.log('\n== Project edge, a click on the surface');
  await page.click('[data-plane="top"]');
  await tool('sketch');
  await page.waitForFunction(() => window.partcraft.mode === 'sketch');
  await pc(() => window.partcraft.editor.setView({ cx: 50, cy: 30, s: 6 }));
  await menu('tool-project');
  await clickSk([75, 50]);
  const card = await page.isVisible('[data-surfline-card]');
  ok(card, 'Project edge, a click on the surface where there is no part: the Line of a surface card opens (' + (card ? 'place ' + await page.inputValue('[data-surfline-place]') : await status()) + ')');
  await shot('mw642-project-click');

  console.log('\n== the refusals, in words');
  const why = async () => (await page.isVisible('[data-surfline-why]')) ? (await page.textContent('[data-surfline-why]')).trim() : '';
  const choose = async (dir, place) => { await page.selectOption('[data-surfline-dir]', dir); await page.fill('[data-surfline-place]', String(place)); await page.waitForTimeout(150); };
  const refused = async (re, label) => { const w = await why(); ok(re.test(w) && await page.isDisabled('[data-surfline-add]'), label + ': ' + (w || '(no words)')); };
  const sketchOn = async (plane) => {
    await tool('exit-sketch'); await built();
    await page.click(`[data-plane="${plane}"]`); await tool('sketch');
    await page.waitForFunction(() => window.partcraft.mode === 'sketch');
    await menu('tool-surface-line');
  };
  await choose('u', 0.5);
  const n0 = (await splines()).length;
  await page.fill('[data-surfline-place]', '1.2'); await page.waitForTimeout(150);
  msg = await status();
  ok(/0 to 1/.test(msg) && (await splines()).length === n0, 'a place of 1.2 is refused: ' + msg);
  await sketchOn('front');
  await choose('v', 0);
  await refused(/straight out of the sketch plane/, 'on the Front plane, the v line at 0 runs square to it and is refused');
  await shot('mw642-square');
  await sketchOn('right');
  await choose('u', 0.5);
  await refused(/folds back/, 'on the Right plane, the u line at 0.5 would cover itself and is refused');
  await tool('exit-sketch'); await built();
  await page.selectOption('[data-workspace]', 'surfaces');
  await page.waitForSelector('[data-nurbs-panel]');
  const had = await listed();
  await page.click('[data-nurbs-start="curve.points"]');
  await page.fill('[data-nurbs-points]', '0, 0, 0\n20, 0, 5\n30, 0, 20\n35, 0, 40'); await page.press('[data-nurbs-points]', 'Tab');
  await page.click('[data-nurbs-run]');
  await page.waitForFunction((n) => document.querySelectorAll('[data-nurbs-item]').length > n, had.length);
  const profile = (await listed()).find((id) => !had.includes(id));
  await page.click('[data-nurbs-start="surface.revolve"]');
  await page.click(`[data-nurbs-pick="${profile}"]`);
  await page.waitForSelector('[data-nurbs-need="ready"]');
  await page.click('[data-nurbs-run]');
  await page.waitForFunction((n) => document.querySelectorAll('[data-nurbs-item]').length > n + 1, had.length);
  await page.selectOption('[data-workspace]', 'design');
  await page.click('[data-plane="top"]'); await tool('sketch');
  await page.waitForFunction(() => window.partcraft.mode === 'sketch');
  await menu('tool-surface-line');
  const round = await page.$$eval('[data-surfline-surface] option', (o) => o.at(-1).value);
  await page.selectOption('[data-surfline-surface]', round);
  const said = [];
  for (const dir of ['u', 'v']) { await choose(dir, 0); said.push((await why()) + ((await page.isDisabled('[data-surfline-add]')) ? '' : ' [Add on]')); }
  ok(said.filter((w) => /single point/.test(w) && !/Add on/.test(w)).length === 1, 'the line at the pole of a revolved surface is refused as a single point: ' + said.join(' | '));
  await shot('mw642-point');

  const only = limited.length > 0 && limited.every((u) => u === '/api/library/connect-auto' || u === '/api/account/library-session');
  const left = h.problems.filter((m) => !(only && /status of 429/.test(m)));
  console.log('  note 429 answers: ' + limited.length + (limited.length ? ' from ' + [...new Set(limited)].join(', ') : ''));
  ok(left.length === 0, 'no console errors' + (left.length ? ': ' + left.join(' | ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const args = cliArgs();
  if (!process.argv.includes('--out')) args.out = path.join(HERE, '../../tmp/shots/partcraft-isocurve');
  const h = await startHarness({ ...args, exact: false });
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
