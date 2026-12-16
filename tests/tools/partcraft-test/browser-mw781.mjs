#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw781.mjs — MW.781 by real clicks on https://getcadcraft.com/lab/partcraft (headless Chromium): Frame to frame between
 * two parts of an assembly. Corners clicked in the view, offset and turn typed, the fixed part's depth changed in Edit part,
 * a copy, Undo step by step, save and reopen, a pick that is gone, the other two ways to pick, no dragging of a held part.
 *   node tools/partcraft-test/browser-mw781.mjs [--state <file>] [--out <dir>]        (--exact: on the exact kernel)
 *   tools/gpu-remote/run.sh --session mw781 --lab -- tools/partcraft-test/browser-mw781.mjs
 */
// gpu-with: public_html/assets/apps/partcraft/dev
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEV = new URL('../../public_html/assets/apps/partcraft/dev/', import.meta.url).href;

export async function run(h) {
  const { page, ok, pc, shot, built } = h;
  const A = await import(DEV + 'assembly.js'), P = await import(DEV + 'part.js'), S = await import(DEV + 'sketch.js'), V = await import(DEV + 'vec.js');
  const wait = (ms = 200) => page.waitForTimeout(ms);
  const box = (name, w, d, depth) => {
    const part = P.newPart(name), sk = S.newSketch(); S.addRect(sk, [0, 0], [w, d]);
    const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk });
    P.addFeature(part, 'extrude', { sketch: s.id, depth });
    return part;
  };
  const asm = A.newAssembly('MW781');
  const base = A.insertPart(asm, box('Base', 100, 50, 20)), block = A.insertPart(asm, box('Block', 30, 20, 10), { place: V.translation([160, 0, 0]) });
  const settled = async () => { await page.waitForFunction(() => { const w = window.partcraft; return w.asm && w.asmPlace && w.asm.instances.every((i) => w.asmPlace.world.has(i.id)); }, null, { timeout: 60000 }); await wait(350); };
  const openAsm = async (text) => { await pc((t) => window.partcraft.openText(t, 'MW781.partcraft-asm.json'), text); await settled(); };
  /** Bounding box of an instance in assembly coordinates, from the drawn mesh. */
  const boxOf = (id) => pc((id) => {
    const w = window.partcraft, it = w.view.instances.find((o) => o.id === id), M = w.asmPlace.world.get(id), p = it.data.positions, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (let k = 0; k < p.length; k += 3) for (let c = 0; c < 3; c++) { const v = M[c] * p[k] + M[c + 4] * p[k + 1] + M[c + 8] * p[k + 2] + M[c + 12]; lo[c] = Math.min(lo[c], v); hi[c] = Math.max(hi[c], v); }
    return [...lo, ...hi];
  }, id);
  const near = (a, b) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < 1e-3);
  const say = (a) => a.map((v) => +v.toFixed(3)).join(', ');
  const at = async (id) => say(await boxOf(id));
  const screenOf = (p) => pc((p) => { const v = window.partcraft.view, cam = v.camera; const q = cam.position.clone().set(p[0], p[1], p[2]).project(cam); const r = v.canvas.getBoundingClientRect(); return [r.left + (q.x + 1) / 2 * r.width, r.top + (1 - q.y) / 2 * r.height]; }, p);
  const clickWorld = async (p) => { const [x, y] = await screenOf(p); await page.mouse.click(x, y); await wait(250); };
  const view = async () => { await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); }); await wait(400); };
  const status = () => h.statusText();
  const command = async () => { await page.click('.pc-tools [data-cmd="asm-frames"]'); await wait(); };
  const type = async (key, v) => { const n = page.locator(`[data-props] [data-asm-frame="${key}"]`); await n.fill(String(v)); await n.press('Enter'); await page.waitForFunction(([k, v]) => window.partcraft.asm.framePlaces?.some((p) => p[k] === v), [key, v], { timeout: 20000 }); await wait(350); };
  const undo = async () => { await pc(() => document.activeElement?.blur()); await page.keyboard.press('Control+z'); await wait(500); await settled(); };
  /** Select a part in the tree (copies of one part are one row, closed until opened). */
  const pick = async (id) => { if (!await page.locator(`[data-inst="${id}"]`).count()) { for (const t of await page.locator('.pc-twist[aria-expanded="false"]').all()) await t.click(); await wait(); } await page.click(`[data-inst="${id}"]`); await wait(); };
  const places = () => pc(() => JSON.parse(JSON.stringify(window.partcraft.asm.framePlaces || [])));

  console.log('\n== MW.781: two parts, a corner frame picked on each');
  await openAsm(A.toJSON(asm)); await view();
  ok(near(await boxOf(block.id), [160, 0, 0, 190, 20, 10]), `the block starts beside the base (${await at(block.id)})`);
  await command();
  ok(/Part to move/.test(await status()) && /Frame to frame/.test(await page.textContent('[data-props]') + await page.textContent('.pc-props-h, [data-props-h]').catch(() => 'Frame to frame')), `the command asks for the part to move: "${(await status()).trim()}"`);
  await clickWorld([80, 25, 20]);   // the grounded base cannot be the one that moves
  ok(/grounded/.test(await status()), `the grounded part is refused as the one that moves: "${(await status()).trim()}"`);
  await clickWorld([163, 3, 10]);   // the block's top face, near its corner (160, 0, 10)
  ok(/Block.*will move/.test(await status()) && (await pc(() => window.partcraft.view.overlays.get('asm-frames')?.userData.triads.length)) === 1, `first frame picked, a triad shows it: "${(await status()).trim()}"`);
  await clickWorld([95, 46, 20]);   // the base's top face, near its corner (100, 50, 20)
  await settled();
  // the base's corner (100,50,20): x −X, y −Y. A point (u, v, 10+w) of the block (its own axes) goes to (100−u, 50−v, 20+w)
  ok(near(await boxOf(block.id), [70, 30, 10, 100, 50, 20]), `the block lands on the base, corner on corner, axes matched (${await at(block.id)}) "${(await status()).trim()}"`);
  ok((await pc(() => window.partcraft.view.overlays.get('asm-frames')?.userData.triads.length)) === 2 && (await places()).length === 1, 'both frames are drawn; the placement is kept');
  ok(await page.locator('[data-props] [data-asm-frame-held]').count() === 1 && await page.locator('[data-props] [data-drag-move]').count() === 0, 'the panel says the part is held; no move-by-hand buttons');
  const [dx, dy] = await screenOf([85, 40, 20]);
  await page.mouse.move(dx, dy); await page.mouse.down(); await page.mouse.move(dx + 120, dy - 60, { steps: 8 }); await page.mouse.up(); await wait(500);
  ok(near(await boxOf(block.id), [70, 30, 10, 100, 50, 20]), `dragging the held part does not move it (${await at(block.id)})`);
  await pc(() => window.partcraft.view.view('iso')); await view();

  console.log('\n== offset and turn');
  await pick(block.id);
  ok((await page.textContent('[data-props]')).includes('Set by its frame placement'), 'Position reads: set by its frame placement');
  await type('ox', 2);
  ok(near(await boxOf(block.id), [68, 30, 10, 98, 50, 20]), `Offset X 2 (along the target's x, world −X) (${await at(block.id)})`);
  await type('rz', 90);
  ok(near(await boxOf(block.id), [98, 20, 10, 118, 50, 20]), `Turn Z 90: [98,118]×[20,50]×[10,20] (${await at(block.id)})`);
  await view(); await shot('mw781-offset-turn');

  console.log('\n== the fixed part changes size');
  await page.click(`[data-inst="${base.id}"]`); await wait();
  await page.click('.pc-tools [data-cmd="asm-edit"]'); await built(); await wait(400);
  await pc(() => window.partcraft.selectFeature('f2')); await wait();
  const depth = page.locator('[data-props] label', { hasText: 'Depth' }).first().locator('xpath=following-sibling::*[1]/descendant-or-self::input[1]');
  await depth.fill('25'); await depth.press('Enter'); await built(); await wait(400);
  await page.click('.pc-tools [data-cmd="asm-back"]'); await settled(); await wait(500);
  ok((await page.locator('.pc-handle-val:visible').count()) === 0, 'back in the assembly: no size box of the edited part is left over the view');
  ok(near(await boxOf(block.id), [98, 20, 15, 118, 50, 25]), `the base made 25 deep: the block follows up 5 (${await at(block.id)})`);

  console.log('\n== copy');
  await view();
  await command();
  await page.click('[data-props] label:has-text("Place a copy")'); await wait();
  await clickWorld([101, 47, 25]);   // the held block's own top face, near its corner: the copy takes this frame
  await clickWorld([4, 4, 25]);      // the base's top face near (0, 0, 25)
  await settled();
  const two = await places(), copyId = two[two.length - 1]?.inst;
  ok(two.length === 2 && copyId !== block.id && (await pc(() => window.partcraft.asm.instances.length)) === 3, `Place a copy: a third part with its own placement (${two.length} placements) "${(await status()).trim()}"`);
  ok(near(await boxOf(block.id), [98, 20, 15, 118, 50, 25]), `the first block stays where it was (${await at(block.id)})`);
  const copyBox = copyId ? await boxOf(copyId) : [];
  ok(Math.abs(copyBox[2] - 15) < 1e-3 && copyBox[0] < 30, `the copy lands on the other corner (${say(copyBox)})`);
  await view(); await shot('mw781-copy');

  console.log('\n== save and reopen');
  const dl = page.waitForEvent('download');
  await pc(() => document.activeElement?.blur()); await page.keyboard.press('Control+s');
  const d = await dl, f = path.join(h.OUT, d.suggestedFilename()); await d.saveAs(f);
  const text = fs.readFileSync(f, 'utf8'), saved = JSON.parse(text);
  ok(saved.version === 28 && saved.framePlaces.length === 2 && saved.framePlaces[0].ox === 2 && saved.framePlaces[0].rz === 90, `Ctrl+S: version ${saved.version} with both placements and what was typed`);

  console.log('\n== one Undo per step');
  await undo();
  ok((await pc(() => window.partcraft.asm.instances.length)) === 2 && (await places()).length === 1 && near(await boxOf(block.id), [98, 20, 15, 118, 50, 25]), 'Undo 1: the copy is gone, nothing else moved');
  await undo();
  ok(near(await boxOf(block.id), [98, 20, 10, 118, 50, 20]), `Undo 2: the base is 20 deep again (${await at(block.id)})`);
  await undo();
  ok(near(await boxOf(block.id), [68, 30, 10, 98, 50, 20]), `Undo 3: the turn is taken back (${await at(block.id)})`);
  await undo();
  ok(near(await boxOf(block.id), [70, 30, 10, 100, 50, 20]), `Undo 4: the offset is taken back (${await at(block.id)})`);
  await undo();
  ok((await places()).length === 0 && near(await boxOf(block.id), [160, 0, 0, 190, 20, 10]), `Undo 5: no placement, the block is back beside the base (${await at(block.id)})`);

  await openAsm(text);
  ok(near(await boxOf(block.id), [98, 20, 15, 118, 50, 25]) && near(await boxOf(copyId), copyBox), `saved and opened again: the same places (${await at(block.id)} | ${await at(copyId)})`);

  console.log('\n== remove, a pick that is gone, the other ways to pick, Esc');
  await view();
  await pick(block.id);
  await page.click('[data-props] [data-asm-frame-remove]'); await settled();
  ok((await places()).length === 1 && near(await boxOf(block.id), [98, 20, 15, 118, 50, 25]) && await page.locator('[data-props] [data-drag-move]').count() === 1, 'Remove placement: the part stays where it is and can be moved by hand again');
  const lost = JSON.parse(text); lost.framePlaces[0].onto.x = { faces: ['f9.gone', 'f9.end'], at: [0, 0, 0] };
  await openAsm(JSON.stringify(lost));
  await page.waitForFunction(() => window.partcraft.asmPlace.problems.some((p) => p.framePlace), null, { timeout: 30000 });
  const msg = await pc(() => window.partcraft.asmPlace.problems.find((p) => p.framePlace).message);
  await pick(block.id);
  ok(/Base/.test(msg) && /Block/.test(msg) && near(await boxOf(block.id), [98, 20, 15, 118, 50, 25]) && (await page.textContent('[data-props]')).includes(msg), `a pick that is gone is named and the part stays: "${msg}"`);
  for (const [kind, clicks] of [['face', [[161, 3, 10], [1, 4, 20]]], ['points', [[161, 1, 10], [188, 2, 10], [162, 18, 10], [2, 2, 20], [97, 3, 20], [3, 47, 20]]]]) {
    await openAsm(A.toJSON(asm)); await view();
    await command();
    await page.selectOption('[data-props] [data-asm-frame-kind]', kind); await wait();
    ok(!await page.locator('[data-props] [data-asm-frame-copy] input').isChecked(), 'Place a copy starts off');
    for (const p of clicks) {
      const [x, y] = await screenOf(p);
      const on = await pc(([x, y]) => { const e = document.elementFromPoint(x, y); return e ? e.tagName + '.' + e.getAttribute('class') : null; }, [x, y]);
      await clickWorld(p);
      console.log(`    click ${p.join(',')} at ${x.toFixed(0)},${y.toFixed(0)} on ${on}: ${(await status()).trim()}`);
    }
    await settled();
    const got = await places();
    ok(got.length === 1 && got[0].from.kind === kind && got[0].onto.kind === kind && Math.abs((await boxOf(block.id))[5] - 20) < 1e-3 && Math.abs((await boxOf(block.id))[2] - 10) < 1e-3, `picked as ${kind}: the block sits on the base top (${await at(block.id)}) "${(await status()).trim()}"`);
    await page.selectOption('[data-props] [data-asm-frame-kind]', 'corner').catch(() => {});
  }
  await openAsm(A.toJSON(asm)); await view();
  await command();
  await page.selectOption('[data-props] [data-asm-frame-kind]', 'corner'); await wait();
  await pc(() => document.activeElement?.blur());
  await page.keyboard.press('Escape'); await wait();
  ok((await places()).length === 0 && !(await page.locator('[data-props] [data-asm-frame-kind]').count()), 'Esc leaves the command');
  ok(h.problems.filter((p) => !/status of 429/.test(p)).length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.join(' | ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const h = await startHarness({ ...cliArgs(), exact: process.env.PC_EXACT === '1' || process.argv.includes('--exact') });
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
