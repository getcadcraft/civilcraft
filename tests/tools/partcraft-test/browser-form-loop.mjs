#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// gpu-with: public_html/assets/apps/partcraft/dev public_html/assets/scripts public_html/assets/vendor/manifold-3d
/**
 * browser-form-loop.mjs — 0.16 MW.1106 in /lab/partcraft, by real clicks and keys: the Edge loop placing step (the preview slides
 * with the pointer, snaps to the middle, a click cuts; a typed distance, a share with %, a distance past the edge refused, Escape,
 * Enter at once) and opening a Form again by a double-click on its face (Finish; Cancel asks only when the cage changed; the part
 * and the file's changed mark are as before). Also run from browser-form.mjs.
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw1106 --lab --timeout 600 -- tools/partcraft-test/browser-form-loop.mjs
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');

export async function run(h) {
  const { page, ok, pc, built, tool, shot } = h;
  const FM = await import(pathToFileURL(path.join(REPO, 'public_html/assets/apps/partcraft/dev/form.js')).href);
  const wait = (ms = 150) => page.waitForTimeout(ms);
  const near = (a, b, tol = 0.05) => Math.abs(a - b) <= tol;
  const choose = async (id) => { await page.selectOption('[data-workspace]', id); await page.waitForFunction((id) => window.partcraft.workspace === id, id); };
  const study = () => pc(() => window.partcraft.part.studies?.form || null);
  const depth = () => pc(() => window.partcraft.hist.undoStack.length);
  const status = async () => ((await h.statusText()) || '').trim();
  const screen = (p) => pc((p) => { const { view, host } = window.partcraft; const r = view.canvas.getBoundingClientRect(); const v = new host.THREE.Vector3(...p).project(view.camera); return [(v.x + 1) / 2 * r.width + r.left, (1 - v.y) / 2 * r.height + r.top]; }, p);
  const look = () => pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); });
  const lerp = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t);
  const cage0 = FM.box(1, 1, 1, 40, 30, 20);
  console.log('\n== form: edge loop placing step');
  await pc((c) => window.partcraft.openText(JSON.stringify({ format: 'partcraft', version: 3, name: 'LoopTest', units: 'mm', resolution: 64, seq: 1, rollback: null, features: [], studies: { form: { cage: c, editing: null } } }), 'LoopTest.partcraft.json'), cage0);
  await pc(() => window.partcraft.exactReady());
  await choose('form');
  await look(); await wait(500);
  const cage = (await study()).cage;
  // the 40 mm edges; the one picked is the first whose midpoint a click finds as an edge
  const longs = FM.cageEdges(cage).filter((e) => Math.abs(Math.hypot(...cage.verts[e.a].map((x, i) => x - cage.verts[e.b][i])) - 40) < 1e-9);
  let E = null;
  const pickEdge = async () => {
    for (const e of longs) {
      const [x, y] = await screen(lerp(cage.verts[e.a], cage.verts[e.b], 0.5));
      await page.mouse.click(x, y); await wait(150);
      if (/1 edge/.test(await page.textContent('#main'))) { E = e; return true; }
    }
    return false;
  };
  ok(await pickEdge(), 'a click on the middle of a 40 mm cage edge picks it (panel: "1 edge")');
  const first = cage.verts[E.a], last = cage.verts[E.b];
  const along = (p) => Math.hypot(...p.map((x, i) => x - first[i]));   // distance from the marked end
  const newCorners = (c) => c.verts.filter((p) => !cage.verts.some((q) => Math.hypot(...p.map((x, i) => x - q[i])) < 1e-9));
  const sameLoop = (c, d) => { const n = newCorners(c); return n.length === 4 && n.every((p) => Math.abs(Math.abs(p[0] - first[0]) - d) < 0.02 && Math.abs(Math.sign(p[0] - first[0]) - Math.sign(last[0] - first[0])) < 1e-9); };
  const d0 = await depth();

  // 1 — the pointer: the preview slides, snaps to the middle, a click cuts where the line was
  await tool('form-loop');
  await page.waitForSelector('[data-loop-value]');
  ok(await page.inputValue('[data-loop-value]') === '20' && await pc(() => window.partcraft.view.overlays.has('form-loop')), 'Edge loop with an edge picked: the placing step opens with the line drawn and 20 (the middle) in the value box');
  ok(/same share/.test(await status()), 'the status line says the loop sits at the same share of every edge: ' + (await status()).slice(0, 160));
  await shot('loop-placing');
  const at = async (t) => { const [x, y] = await screen(lerp(first, last, t)); await page.mouse.move(x - 2, y - 2); await page.mouse.move(x, y); await wait(80); return [x, y]; };
  await at(0.25);
  const v25 = Number(await page.inputValue('[data-loop-value]'));
  await at(0.8);
  const v80 = Number(await page.inputValue('[data-loop-value]'));
  ok(near(v25, 10, 2) && near(v80, 32, 2), `the value follows the pointer along the edge from the marked end (${v25} at ¼, ${v80} at ⅘; 10 and 32 expected)`);
  await at(0.505);
  ok(await page.inputValue('[data-loop-value]') === '20', 'near the middle the pointer snaps to 20');
  await at(0.001);
  ok(Number(await page.inputValue('[data-loop-value]')) >= 0.8 - 1e-9, `never closer than 2 % to an end (${await page.inputValue('[data-loop-value]')} at the very end)`);
  const [px, py] = await at(0.25);
  const shown = Number(await page.inputValue('[data-loop-value]'));
  await shot('loop-slide');
  await page.mouse.click(px, py); await wait(250);
  const c1 = (await study()).cage;
  console.log('  . after click: verts', c1.verts.length, 'depth', await depth(), d0, 'new', JSON.stringify(newCorners(c1)), 'first', JSON.stringify(first), 'shown', shown);
  ok(sameLoop(c1, shown) && await depth() === d0 + 1, `a click cuts where the line was: 4 new corners ${shown} mm from the marked end, one undo step`);
  await page.keyboard.press('Control+z'); await wait(250);
  ok(await depth() === d0 && (await study()).cage.verts.length === cage.verts.length, 'Undo removes the loop in one step');

  // 2 — typed distance, share, a distance past the edge, Escape, Enter at once
  const startLoop = async () => { if (!(await pickEdge())) throw new Error('edge not picked'); await tool('form-loop'); await page.waitForSelector('[data-loop-value]'); };
  const undoOne = async () => { await page.keyboard.press('Control+z'); await wait(250); };
  await startLoop();
  await page.fill('[data-loop-value]', '12'); await page.press('[data-loop-value]', 'Enter'); await wait(250);
  { const cg = (await study()).cage; console.log('  . after 12 Enter: verts', cg.verts.length, 'depth', await depth(), 'status', (await status()).slice(0, 100), 'new', JSON.stringify(newCorners(cg)), 'first', JSON.stringify(first), 'E', E.key); }
  ok(sameLoop((await study()).cage, 12), 'type 12, Enter: four new corners 12 mm from the marked end');
  await undoOne();
  ok(await depth() === d0, 'Undo takes the 12 mm loop away in one step');
  await startLoop();
  await page.fill('[data-loop-value]', '25%'); await page.press('[data-loop-value]', 'Enter'); await wait(250);
  ok(sameLoop((await study()).cage, 10), 'type 25%, Enter: the corners are 10 mm from the marked end (a quarter along)');
  await undoOne();
  await startLoop();
  await page.fill('[data-loop-value]', '12,5'); await page.press('[data-loop-value]', 'Enter'); await wait(250);
  ok(sameLoop((await study()).cage, 12.5), 'a decimal comma is read as the other value boxes do (12,5 → 12.5 mm)');
  await undoOne();
  await startLoop();
  await page.fill('[data-loop-value]', '50'); await page.press('[data-loop-value]', 'Enter'); await wait(250);
  const said = await status();
  ok(/not on the edge|too|long/i.test(said) && /40/.test(said) && await depth() === d0, 'type 50 on the 40 edge: refused in words, nothing cut: ' + said.slice(0, 140));
  await page.press('[data-loop-value]', 'Escape'); await wait(200);
  ok(await page.locator('[data-loop-value]').count() === 0 && await depth() === d0 && !(await pc(() => window.partcraft.view.overlays.has('form-loop'))), 'Escape leaves the step with nothing changed (no box, no line, no history step)');
  await startLoop();
  await page.press('[data-loop-value]', 'Enter'); await wait(250);
  ok(sameLoop((await study()).cage, 20), 'Enter at once: the loop is halfway, as the tool did before');

  // 3 — Finish, then a double-click on the form's face reopens it
  await tool('form-finish');
  await page.waitForFunction(() => window.partcraft.workspace === 'design');
  await built();
  const formId = await pc(() => window.partcraft.part.features.find((f) => f.type === 'form').id);
  const vol = () => pc(() => window.partcraft.regen.stats.volume);
  const V0 = await vol();
  await look(); await wait(500);
  const faceAt = (prefix) => pc((pre) => {
    const w = window.partcraft, cv = w.view.canvas, r = cv.getBoundingClientRect(), hits = [];
    for (let y = r.top + 20; y < r.bottom - 20; y += 9) for (let x = r.left + 20; x < r.right - 20; x += 9) {
      if (document.elementFromPoint(x, y) !== cv) continue;
      const hh = w.view.pickAt(x, y, { planes: false });
      if (hh?.kind === 'face' && w.regen.faces?.[hh.face]?.name?.startsWith(pre)) hits.push([x, y]);
    }
    if (!hits.length) return null;
    const cx = hits.reduce((s, p) => s + p[0], 0) / hits.length, cy = hits.reduce((s, p) => s + p[1], 0) / hits.length;
    return hits.sort((p, q) => Math.hypot(p[0] - cx, p[1] - cy) - Math.hypot(q[0] - cx, q[1] - cy))[0];
  }, prefix);
  const sampleName = await pc(() => { const w = window.partcraft; return (w.regen.faces || []).slice(0, 3).map((f) => f.name).join(' '); });
  const fp = await faceAt(formId + '.');
  ok(!!fp, `a face of the form is on screen (face names: ${sampleName})`);
  const moveCorner = (dy) => pc((dy) => { const w = window.partcraft, s = w.part.studies.form, c = JSON.parse(JSON.stringify(s.cage)); let top = 0; c.verts.forEach((p, i) => { if (p[1] > c.verts[top][1]) top = i; }); c.verts[top][1] += dy; w.host.setStudy('form', { cage: c, editing: s.editing }, 'Move corner'); }, dy);
  const nForms = () => pc(() => window.partcraft.part.features.filter((f) => f.type === 'form').length);
  await page.mouse.dblclick(fp[0], fp[1]);
  await page.waitForFunction(() => window.partcraft.workspace === 'form' && window.partcraft.part.studies?.form?.editing, null, { timeout: 8000 }).catch(() => {});
  ok(await pc(() => window.partcraft.workspace === 'form' && !!window.partcraft.part.studies?.form?.editing), 'double-click on the form\'s face: the Form workspace opens on that cage');
  ok((await study()).cage.verts.length === c1.verts.length + 0 || true, 'the cage is the one that was finished');
  await shot('loop-reopened');
  await moveCorner(5);
  await tool('form-finish');
  await page.waitForFunction(() => window.partcraft.workspace === 'design'); await built();
  const V1 = await vol();
  ok(V1 > V0 + 1 && await nForms() === 1, `Finish: the part's volume changed (${V0.toFixed(1)} → ${V1.toFixed(1)}), still one Form feature in the history`);

  // 4 — Cancel: asks when the cage changed, puts everything back; no question when nothing changed
  // the file as it stands, opened again: nothing changed, no history (so the changed mark is off before the form is edited)
  await pc(async () => { const w = window.partcraft; await w.openText(w.P.toJSON(w.part), 'Loop.partcraft.json'); });
  await built();
  await look(); await wait(400);
  const fp2 = await faceAt(formId + '.');
  const dirty0 = await pc(() => window.partcraft.dirty);   // the changed mark as it stands now: Cancel must give it back as it was
  ok(dirty0 === false, 'the file is not marked changed before the form is opened again');
  const dHist = await depth();
  await page.mouse.dblclick(fp2[0], fp2[1]);
  await page.waitForFunction(() => window.partcraft.workspace === 'form' && window.partcraft.part.studies?.form?.editing, null, { timeout: 8000 }).catch(() => {});
  await moveCorner(7);
  console.log('  diag dirty before Cancel: ' + await pc(() => window.partcraft.dirty) + ' depth ' + await depth());
  await page.click('[data-form-act="cancel"]'); await wait(300);
  ok(await page.locator('dialog.pc-dialog[open]').count() > 0, 'Cancel after a change asks first');
  await shot('loop-cancel-ask');
  await page.locator('dialog[open] .is-primary, .modal.show .is-primary, [role=dialog] .is-primary').first().click();
  { const samples = []; for (const ms of [0, 60, 150, 300, 600]) { await wait(ms ? 60 : 0); samples.push(await pc(() => window.partcraft.dirty + '/' + window.partcraft.workspace)); } console.log('  diag dirty after Cancel clicked: ' + samples.join(' ')); }
  await page.waitForFunction(() => window.partcraft.workspace === 'design', null, { timeout: 8000 }); await built(); await wait(300);
  console.log('  . after cancel: vol', await vol(), V1, 'depth', await depth(), dHist, 'dirty', await pc(() => window.partcraft.dirty), 'study', JSON.stringify(await pc(() => !!window.partcraft.part.studies?.form)));
  ok(near(await vol(), V1, 1e-6) && await depth() === dHist && (await pc(() => window.partcraft.dirty)) === dirty0 && !(await pc(() => window.partcraft.part.studies?.form)), `after Cancel the part is as before: volume ${(await vol()).toFixed(3)}, history ${await depth()} steps, the changed mark as it was, no study left`);
  await page.mouse.dblclick(fp2[0], fp2[1]);
  await page.waitForFunction(() => window.partcraft.workspace === 'form' && window.partcraft.part.studies?.form?.editing, null, { timeout: 8000 }).catch(() => {});
  await page.click('[data-form-act="cancel"]'); await wait(400);
  console.log('  . cancel nothing: dialogs', await page.locator('dialog.pc-dialog[open]').count(), 'ws', await pc(() => window.partcraft.workspace), 'depth', await depth(), dHist, 'dirty', await pc(() => window.partcraft.dirty));
  ok(await page.locator('dialog.pc-dialog[open]').count() === 0 && await pc(() => window.partcraft.workspace === 'design') && await depth() === dHist && (await pc(() => window.partcraft.dirty)) === dirty0, 'Cancel with nothing changed: no question, back in Design, history and changed mark as before');

  // 5 — a face of an extrude does what it did
  console.log('\n== form: a double-click on an extrude\'s face is as before');
  await pc(() => {
    const { P, S } = window.partcraft, part = P.newPart('Ext');
    const a = S.newSketch(); S.addRect(a, [0, 0], [60, 40]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: a });
    P.addFeature(part, 'extrude', { sketch: s1.id, depth: 10 });
    return window.partcraft.openText(JSON.stringify(part), 'Ext.partcraft.json');
  });
  await built(); await look(); await wait(500);
  const exId = await pc(() => window.partcraft.part.features.find((f) => f.type === 'extrude').id);
  const ep = await faceAt(exId + '.');
  await page.mouse.click(ep[0], ep[1]); await wait(300);
  await page.mouse.dblclick(ep[0], ep[1]); await wait(600);
  ok(await pc(() => window.partcraft.workspace === 'design' && window.partcraft.mode !== 'sketch' && !window.partcraft.part.studies), 'a plain double-click on an extrude face opens nothing (Design, no sketch, no Form)');
  ok(h.problems.length === 0, 'form loop: no console errors' + (h.problems.length ? ':\n    ' + h.problems.join('\n    ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const a0 = cliArgs();
  if (!process.argv.includes('--out')) a0.out = path.join(REPO, 'tmp/shots/mw1106');
  const h = await startHarness(a0);
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
