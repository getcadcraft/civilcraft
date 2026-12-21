#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw-stack-follow.mjs — 0.16 MW.1128 in PartCraft (lab page, mesh kernel): a 40 mm wide plate with a level dimension 40 +0.1/−0.05
 * on its drawing, an assembly of it, a stack-up picked by clicking two points of its top face; the link's Source lists the drawing
 * dimension; tied, the link reads 40 +0.1 −0.05 and says it follows the drawing; the tolerance changed on the drawing to ±0.2 → the
 * changes line, new results; the width changed to 42 → the size 42, the gap moves by 2; the dimension deleted → flagged, numbers kept;
 * typing a number unties; looking adds no undo step.
 *   flock /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw1128 --lab --timeout 600 -- tools/partcraft-test/browser-mw-stack-follow.mjs   (PC_EXACT=0 for the mesh kernel)
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));

export async function run(h) {
  const { page, ok, pc, built, shot, tool } = h;
  console.log('\n== MW.1128 stack links that follow a drawing dimension');
  const wait = (ms = 200) => page.waitForTimeout(ms);
  const appProblems = () => h.problems.filter((p) => !/status of 429/.test(p));
  const settled = async () => { await wait(150); await built(); await page.waitForFunction(() => window.partcraft.drawing?.sheet && window.partcraft.drawing.data && !window.partcraft.drawing.pending, null, { timeout: 20000 }); await wait(100); };
  const toScreen = (x, y) => pc(([x, y]) => { const g = document.querySelector('[data-sheet] svg g').getScreenCTM(); const p = new DOMPoint(x, y).matrixTransform(g); return [p.x, p.y]; }, [x, y]);
  const sheetOf = (id, u, v) => pc(([id, u, v]) => { const m = window.partcraft.drawing.sheet.maps[id]; return m ? m.toSheet(u, v) : null; }, [id, u, v]);
  const clickSheet = async (x, y) => { const p = await toScreen(x, y); await page.mouse.click(p[0], p[1]); await wait(130); };
  const at = async (id, u, v) => { const s = await sheetOf(id, u, v); if (!s) throw new Error('view not on the sheet: ' + id); await clickSheet(s[0], s[1]); };
  const off = async (id, u, v, dx, dy) => { const s = await sheetOf(id, u, v); await clickSheet(s[0] + dx, s[1] + dy); };
  const menu = async (cmd) => { await page.click('[data-dims-menu] > summary'); await page.click(`[data-dims-menu] [data-cmd="dr-${cmd}"]`); await wait(180); };
  const panel = (name) => page.locator(`[data-props] [data-dim="${name}"]`).first();
  const pick = async (name, value) => { await panel(name).selectOption(value); await settled(); };
  const typeIn = async (name, v) => { const i = panel(name); await i.fill(String(v)); await i.press('Enter'); await settled(); };
  const items = () => pc(() => window.partcraft.drawing.sheet.dims.map((q) => ({ id: q.id, view: q.view, text: q.text, box: q.box })));
  const card = async () => (await page.textContent('[data-stackup]')).replace(/\s+/g, ' ');
  const undoDepth = () => pc(() => window.partcraft.asmHist.undoStack.length);

  if ((await page.evaluate(() => document.querySelector('main').dataset.activeWorkspace)) !== 'design') { await page.selectOption('[data-workspace]', 'design'); await wait(300); }
  const json = await pc(() => {
    const { P, S } = window.partcraft; const part = P.newPart('Plate');
    const a = S.newSketch(); const r = S.addRect(a, [0, 0], [40, 50]); const bottom = r.lines[0], right = r.lines[1];
    const o = a.entities.find((e) => e.id === a.entities.find((q) => q.id === bottom).p1);
    S.addConstraint(a, 'coincident', [o.id, 'O']); S.addConstraint(a, 'distance', [bottom]); S.addConstraint(a, 'distance', [right]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: a }); P.addFeature(part, 'extrude', { sketch: s1.id, depth: 20 });
    return P.toJSON(part);
  });
  await pc((t) => window.partcraft.openText(t, 'Plate.partcraft.json'), json); await built();
  // the drawing: a level dimension across the width, 40 +0.1 / −0.05
  await page.evaluate(() => { const b = [...document.querySelectorAll('[id^="pc-tab-"]')].find((x) => /prop/.test(x.id)); b?.click(); }); await wait(150);   // the Drawing button is offered with the Properties tab in front
  console.log('  (drawing button: ' + JSON.stringify(await pc(() => [...document.querySelectorAll('[data-cmd="drawing"]')].map((b) => [b.hidden, b.disabled, b.closest('[data-group],[class*=group]')?.className?.slice(0, 40) || '', document.querySelector('main').dataset.activeWorkspace]))) + ')');
  await tool('drawing'); await page.waitForFunction(() => window.partcraft.mode === 'drawing' && window.partcraft.drawing?.sheet, null, { timeout: 20000 }); await settled();
  await page.selectOption('[data-props] [data-draw="sheet-size"]', 'a2'); await settled(); await page.selectOption('[data-props] [data-draw="sheet-scale"]', '1'); await settled();
  await menu('dimh'); await at('top', 0, 0); await at('top', 40, 0); await off('top', 20, 0, 0, -14); await settled();
  let q = (await items()).at(-1);
  ok(q?.text === '40', 'the drawing dimension reads 40: ' + q?.text);
  await pick('tol', 'dev'); await typeIn('tol-plus', 0.1); await typeIn('tol-minus', -0.05);
  const dimId = await pc(() => window.partcraft.part.drawing.dims.at(-1).id);
  await page.keyboard.press('Escape'); await wait();
  await pc(() => window.partcraft.leaveDrawing()); await wait(400);   // back to the model (the Drawing button is not offered while the sheet is open)
  await pc(() => window.partcraft.built());
  await h.tool('asm-new'); await pc(() => window.partcraft.asmBuilt()); await wait(300);
  await h.tool('view-fit'); await wait(300);
  await h.tool('asm-stackup'); await page.waitForSelector('[data-stackup]');
  // two clicks on the top face, near its left and right edges: one link of this part, along X
  await page.selectOption('[data-stackup] [data-stk-dir]', 'x');
  await page.click('[data-stackup] [data-stk-pick]');
  await page.evaluate(() => { document.querySelector('[data-stackup]').style.pointerEvents = 'none'; });
  const pts = await pc(() => {
    const pa = window.partcraft, cam = pa.view.camera, r = pa.view.canvas.getBoundingClientRect(), i = pa.asm.instances[0], M = pa.asmPlace.world.get(i.id);
    return [[1, 20, -25], [39, 20, -25]].map((p) => { const w = [M[0] * p[0] + M[4] * p[1] + M[8] * p[2] + M[12], M[1] * p[0] + M[5] * p[1] + M[9] * p[2] + M[13], M[2] * p[0] + M[6] * p[1] + M[10] * p[2] + M[14]]; const v = cam.position.clone().set(w[0], w[1], w[2]).project(cam); return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height]; });
  });
  for (const [x, y] of pts) { await page.mouse.click(x, y); await wait(150); }
  await page.evaluate(() => { document.querySelector('[data-stackup]').style.pointerEvents = ''; });
  console.log('  (picks: ' + JSON.stringify(pts) + ' | status: ' + await h.statusText() + ' | card: ' + (await page.textContent('[data-stackup]')).replace(/\s+/g, ' ').slice(0, 260) + ' | bbox: ' + JSON.stringify(await pc(() => window.partcraft.asm.instances.map((i) => { const b = window.partcraft.asmBuilds.get(i.part)?.mesh; if (!b) return null; const P = b.positions, mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9]; for (let k = 0; k < P.length; k += 3) for (let a = 0; a < 3; a++) { mn[a] = Math.min(mn[a], P[k + a]); mx[a] = Math.max(mx[a], P[k + a]); } return [mn, mx]; }))) + ')');
  await page.click('[data-stackup] [data-stk-done]'); await wait(250);
  let stk = await pc(() => window.partcraft.asm.stackups?.[0]);
  ok(stk && stk.links.length === 1 && stk.links[0].inst && Math.abs(stk.links[0].nominal - 38) < 0.6, 'two clicks on one part: one link of that part, about 38 mm — ' + JSON.stringify(stk?.links[0]));
  // the Source list
  const opts = await page.$$eval('[data-stackup] [data-stk-source="0"] option', (os) => os.map((o) => o.textContent + '|' + o.value));
  ok(opts.some((o) => /^Typed/.test(o)) && opts.some((o) => /Drawing dimension 40 \+0\.1 \/ −0\.05\|dim:/.test(o)), 'Source lists Typed and "Drawing dimension 40 +0.1 / −0.05": ' + opts.join(' ; '));
  const d0 = await undoDepth();
  await page.selectOption('[data-stackup] [data-stk-source="0"]', 'dim:' + dimId); await wait(300);
  stk = await pc(() => window.partcraft.asm.stackups[0]);
  const l0 = stk.links[0];
  ok(l0.source === 'dim' && l0.ref === dimId && Math.abs(l0.nominal - 40) < 1e-6 && l0.up === 0.1 && l0.lo === -0.05, 'tied: the link reads 40, +0.1, −0.05');
  ok(/size 40(\.00)? taken from the drawing dimension, was 38(\.00)?/i.test(await h.statusText()), 'status says the size was taken: ' + await h.statusText());
  ok(/follows the drawing/.test(await card()), 'the row shows that it follows the drawing');
  ok((await undoDepth()) === d0 + 1 || d0 === -1, 'tying is one undo step');
  await shot('mw1128-tied');
  // looking adds nothing
  const dBefore = await undoDepth();
  await page.click('[data-stackup] [data-stk-close]'); await h.tool('asm-stackup'); await page.waitForSelector('[data-stackup]'); await wait(300);
  ok((await undoDepth()) === dBefore, 'opening the card again adds no undo step');
  // change the tolerance on the drawing to ±0.2
  await pc((id) => window.partcraft.asmSelect('inst', id), (await pc(() => window.partcraft.asm.instances[0].id))); await wait(300);
  await page.click('button[data-cmd="asm-edit"]');
  await page.waitForFunction(() => window.partcraft.mode === 'model'); await pc(() => window.partcraft.built());
  await tool('drawing'); await page.waitForFunction(() => window.partcraft.mode === 'drawing' && window.partcraft.drawing?.sheet, null, { timeout: 20000 }); await settled();
  const it = (await items()).find((x) => x.id === dimId);
  const sp = await toScreen((it.box[0] + it.box[2]) / 2, (it.box[1] + it.box[3]) / 2); await page.mouse.click(sp[0], sp[1]); await wait(250);
  await pick('tol', 'sym'); await typeIn('tol-v', 0.2);
  await page.keyboard.press('Escape'); await wait();
  await pc(() => window.partcraft.leaveDrawing()); await wait(400); await pc(() => window.partcraft.built());
  await page.click('button[data-cmd="asm-back"]');
  await page.waitForFunction(() => window.partcraft.mode === 'assembly'); await built(); await wait(300);
  await h.tool('asm-stackup'); await page.waitForSelector('[data-stackup]'); await wait(500);
  let txt = await card();
  ok(/1 link changed since this stack was saved: .*tolerance \+0\.1 \/ −0\.05 → ±0\.2/.test(txt), 'the changes line names the tolerance change: ' + (txt.match(/1 link changed[^]*?(?= Accept| #)/) || [''])[0]);
  ok(await page.isVisible('[data-stackup] [data-stk-accept]'), 'an Accept changes button');
  ok(/Worst case\s*± 0\.2 mm/.test(txt) || /Worst case ± 0\.2 mm/.test(txt), 'worst case is now ±0.2');
  stk = await pc(() => window.partcraft.asm.stackups[0]);
  ok(stk.links[0].up === 0.1 && stk.links[0].lo === -0.05, 'looking did not change the stored numbers');
  const dA = await undoDepth();
  await page.click('[data-stackup] [data-stk-accept]'); await wait(300);
  stk = await pc(() => window.partcraft.asm.stackups[0]);
  ok(stk.links[0].up === 0.2 && stk.links[0].lo === -0.2 && (await undoDepth()) === dA + 1 || dA === -1, 'Accept changes: stored numbers brought up, one undo step');
  ok(!(await page.$('[data-stackup] [data-stk-changes]')), 'the changes line is gone after accepting');
  const gap40 = await page.textContent('[data-stackup] [data-stk-result]');
  // the width becomes 42
  await pc((id) => window.partcraft.asmSelect('inst', id), (await pc(() => window.partcraft.asm.instances[0].id))); await wait(300);
  await page.click('button[data-cmd="asm-edit"]');
  await page.waitForFunction(() => window.partcraft.mode === 'model'); await pc(() => window.partcraft.built());
  const changed = await pc(() => {
    const sk = window.partcraft.part.features.find((f) => f.type === 'sketch').sketch;
    const k = sk.constraints.find((c) => c.type === 'distance' && c.value === 40) || sk.constraints.find((c) => c.type === 'distance');
    if (!k) return 'no distance constraint';
    window.partcraft.commit('Wider', () => { k.value = 42; });
    return k.value;
  });
  await pc(() => window.partcraft.built());
  await page.click('button[data-cmd="asm-back"]');
  await page.waitForFunction(() => window.partcraft.mode === 'assembly'); await built(); await wait(300);
  await h.tool('asm-stackup'); await page.waitForSelector('[data-stackup]'); await wait(700);
  txt = await card();
  stk = await pc(() => window.partcraft.asm.stackups[0]);
  const nomCell = await page.inputValue('[data-stackup] [data-stk-nominal="0"]');
  ok(changed === 42 && Math.abs(parseFloat(nomCell) - 42) < 1e-6, 'the width is 42 on the drawing: the link reads 42 (field ' + nomCell + ', changed ' + changed + ')');
  ok(/size 40 → 42/.test(txt), 'the changes line names the size: ' + (txt.match(/link changed[^]*?(?= Accept)/) || [''])[0]);
  ok(/Gap, nominal\s*42 mm/.test(txt), 'the gap moves by 2: nominal 42 mm');
  await shot('mw1128-size');
  // the dimension is deleted on the drawing
  await page.click('[data-stackup] [data-stk-accept]'); await wait(300);
  await pc((id) => window.partcraft.asmSelect('inst', id), (await pc(() => window.partcraft.asm.instances[0].id))); await wait(300);
  await page.click('button[data-cmd="asm-edit"]');
  await page.waitForFunction(() => window.partcraft.mode === 'model'); await pc(() => window.partcraft.built());
  await pc((id) => window.partcraft.commit('Delete dimension', () => { const p = window.partcraft.part; p.drawing.dims = p.drawing.dims.filter((d) => d.id !== id); }), dimId);
  await page.click('button[data-cmd="asm-back"]');
  await page.waitForFunction(() => window.partcraft.mode === 'assembly'); await built(); await wait(300);
  await h.tool('asm-stackup'); await page.waitForSelector('[data-stackup]'); await wait(500);
  txt = await card();
  stk = await pc(() => window.partcraft.asm.stackups[0]);
  ok(/the drawing dimension is gone/.test(txt) && Math.abs(stk.links[0].nominal - 42) < 1e-6 && stk.links[0].up === 0.2, 'deleted: kept 42 ± 0.2 and flagged "the drawing dimension is gone"');
  const opts2 = await page.$$eval('[data-stackup] [data-stk-source="0"] option', (os) => os.map((o) => o.textContent));
  ok(opts2.some((o) => /^Typed/.test(o)) && !opts2.some((o) => /^Drawing dimension 4/.test(o)), 'the source can be chosen again (Typed is there)');
  await shot('mw1128-gone');
  // typing a number unties
  await page.fill('[data-stackup] [data-stk-nominal="0"]', '41'); await page.press('[data-stackup] [data-stk-nominal="0"]', 'Tab'); await wait(300);
  stk = await pc(() => window.partcraft.asm.stackups[0]);
  ok(stk.links[0].source === 'typed' && stk.links[0].ref === undefined && stk.links[0].nominal === 41, 'typing a number: the link is Typed');
  ok(!/follows the drawing|is gone/.test(await card()), 'the mark is gone');
  ok(appProblems().length === 0, 'no console errors' + (appProblems().length ? ': ' + appProblems().join(' | ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const args = cliArgs();
  if (!process.argv.includes('--out')) args.out = path.join(HERE, '../../tmp/shots/partcraft-stack-follow');
  const h = await startHarness({ ...args, exact: false });   // the shipped mesh kernel
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
