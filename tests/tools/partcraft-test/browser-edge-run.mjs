#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-edge-run.mjs — MW.817 on https://getcadcraft.com/lab/partcraft, by real clicks, first with Exact Solids off and then on:
 * a chamfer and a fillet over a hole beside the edge (and the hole moved), one pick over a notch and over a split edge, the
 * Whole edge tick, a rounded outline from one pick.
 *   tools/gpu-remote/run.sh --session mw817 --lab --with public_html/assets/apps/partcraft/dev -- tools/partcraft-test/browser-edge-run.mjs
 */
import { startHarness, cliArgs } from './browser-harness.mjs';

const { state, out } = cliArgs();
const P = await import('../../public_html/assets/apps/partcraft/dev/part.js'), S = await import('../../public_html/assets/apps/partcraft/dev/sketch.js');
const poly = (pts) => { const sk = S.newSketch(); pts.forEach((p, i) => S.addLine(sk, p, pts[(i + 1) % pts.length])); return sk; };
const square = [[-20, -20], [20, -20], [20, 20], [-20, 20]];
const base = (sk) => { const part = P.newPart('Run'); const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk }); return { part, ex: P.addFeature(part, 'extrude', { sketch: s.id, depth: 10 }) }; };
const cut = (b, plane, sk, depth) => { const s = P.addFeature(b.part, 'sketch', { plane, sketch: sk }); P.addFeature(b.part, 'extrude', { sketch: s.id, depth, op: 'cut' }); return b; };
const holed = () => { const sk = poly(square); const c = S.addPoint(sk, 16, 0); S.addCircle(sk, c, 3); return { ...base(sk), c }; };
const notched = () => { const b = base(poly(square)); const sk = S.newSketch(); S.addRect(sk, [16, -3], [24, 3]); return cut(b, { kind: 'face', feature: b.ex.id, face: 'end' }, sk, 5); };
const sideHole = () => { const b = base(poly(square)); const sk = S.newSketch(); S.addCircle(sk, S.addPoint(sk, 0, 7.5), 1.5); return cut(b, { kind: 'fixed', n: [1, 0, 0], o: [20, 0, 0] }, sk, 8); };
const split = () => base(poly([[-20, -20], [20, -20], [20, 0], [20, 20], [-20, 20]]));
const rounded = () => { const sk = S.newSketch(), R = 5, a = 20 - R;
  S.addLine(sk, [-a, -20], [a, -20]); S.addArc(sk, [a, -a], [a, -20], [20, -a]); S.addLine(sk, [20, -a], [20, a]); S.addArc(sk, [a, a], [20, a], [a, 20]);
  S.addLine(sk, [a, 20], [-a, 20]); S.addArc(sk, [-a, a], [-a, 20], [-20, a]); S.addLine(sk, [-20, a], [-20, -a]); S.addArc(sk, [-a, -a], [-20, -a], [-a, -20]); return base(sk); };

let failed = 0;
for (const exact of [false, true]) {
  console.log(`\n==== Exact Solids ${exact ? 'on' : 'off'}`);
  const h = await startHarness({ state, out, exact });
  const { page, pc, built, tool, shot } = h;
  const ok = (c, m) => { if (!c) failed++; h.ok(c, m); };
  const settle = async () => { await built(); await page.waitForTimeout(250); await built(); };
  const openPart = async (part) => {
    await pc((t) => window.partcraft.openText(t, 'Run.partcraft.json'), P.toJSON(part));
    if (await page.$('dialog[open] button[data-key="discard"]')) await page.click('dialog[open] button[data-key="discard"]');
    await settle();
    await pc(() => { document.querySelector('dialog[data-autosave-dialog]')?.close(); window.partcraft.view.view('iso'); window.partcraft.view.fit(); });
    await page.waitForTimeout(600);
  };
  const proj = (p) => pc((p) => { const v = window.partcraft.view; const q = new (v.camera.position.constructor)(p[0], p[1], p[2]).project(v.camera); const r = v.canvas.getBoundingClientRect(); return [r.left + (q.x + 1) / 2 * r.width, r.top + (1 - q.y) / 2 * r.height]; }, p);
  /** Clicks the top edge of the +x side (several spots along it until the pick is a straight edge there). */
  const clickEdge = async () => {
    for (const z of [12, 9, -12, 14, -9, 6, -14]) {
      const [x, y] = await proj([20, 10, z]);
      await page.mouse.click(x, y); await page.waitForTimeout(100);
      if (await pc(() => { const p = window.partcraft.pick; return p?.kind === 'edge' && p.info.type === 'line' && Math.abs(p.info.at[0] - 20) < 1e-3 && Math.abs(p.info.at[1] - 10) < 1e-3; })) return true;
    }
    return false;
  };
  const volume = () => pc(() => window.partcraft.regen.stats.volume);
  const genus = () => pc(() => window.partcraft.regen.stats.genus);
  const last = () => pc(() => { const f = window.partcraft.part.features.at(-1), r = window.partcraft.regen.results.get(f.id); return { id: f.id, type: f.type, run: f.run === true, status: r.status, message: r.message || '' }; });
  const setSize = async (key, v) => { const i = page.locator(`.pc-right [data-param-key$=".${key}"]`); await i.fill(String(v)); await i.press('Enter'); await settle(); };
  /** Opens the part, picks the edge by a click, adds the feature at 2 mm; → what it took away. */
  const rounds = async (b, type) => {
    await openPart(b.part);
    const v0 = await volume();
    ok(await clickEdge(), 'the edge picked by a click');
    await tool(type); await settle();
    if (type === 'chamfer') await setSize('d', 2);
    const f = await last();
    return { v0, f, removed: v0 - await volume() };
  };
  const near = (a, b, tol = exact ? 0.02 : 0.35) => Math.abs(a - b) <= tol;
  try {
    ok((await pc(() => window.partcraft.exact.state)) === (exact ? 'ready' : 'off'), `Exact Solids is ${exact ? 'on' : 'off'} (${await pc(() => window.partcraft.exact.state)})`);
    for (const [type, holeWant, A] of [['chamfer', 78.741, 2], ['fillet', 34.149, 4 * (1 - Math.PI / 4)]]) {
      console.log(`\n== ${type}: a hole 1 mm from the edge`);
      const b = holed();
      let o = await rounds(b, type);
      ok(o.f.status === 'ok' && o.f.run && near(o.removed, holeWant) && (await genus()) === 1, `removed ${o.removed.toFixed(3)} mm3 (${holeWant}), the hole stays ${o.f.message}`);
      await shot(`run-${exact ? 'exact' : 'mesh'}-${type}-hole`);
      // the hole moved: the same saved part with the hole's centre elsewhere along the edge
      const saved = await pc(() => JSON.parse(JSON.stringify(window.partcraft.part)));
      saved.features[0].sketch.entities.find((e) => e.id === b.c).y = 9;
      await openPart(saved);
      const f = await last();
      ok(f.id === o.f.id && f.status === 'ok' && near(o.v0 - await volume(), holeWant) && (await genus()) === 1, `hole moved to 9: the ${type} follows (${f.status} ${f.message})`);
      await shot(`run-${exact ? 'exact' : 'mesh'}-${type}-moved`);

      console.log(`\n== ${type}: a notch through the edge, and a split edge, from one pick`);
      o = await rounds(notched(), type);
      ok(o.f.status === 'ok' && near(o.removed, A * 34), `notch: removed ${o.removed.toFixed(3)} (both sides ${(A * 34).toFixed(3)}) ${o.f.message}`);
      await shot(`run-${exact ? 'exact' : 'mesh'}-${type}-notch`);
      if (type === 'chamfer') {
        await page.click(`.pc-tree [data-id="${o.f.id}"]`); await settle();
        const text = await page.textContent('.pc-right');
        ok(/Whole edge/.test(text) && /past a notch/.test(text), 'the panel says it takes the rest of the edge');
        // the tick sits in the panel's property grid: found by the words of its row, then clicked as a person would
        const tick = async () => {
          const found = await pc(() => [...document.querySelectorAll('.pc-right input[type=checkbox]')].some((i) => {
            for (let n = i, k = 0; n && k < 3; n = n.parentElement, k++) if (/Whole edge/.test(n.textContent) || /Whole edge/.test(i.getAttribute('aria-label') || '') || /Whole edge/.test(n.previousElementSibling?.textContent || '')) { i.dataset.mwTick = '1'; return true; }
            return false;
          }));
          ok(found, 'the Whole edge tick is there');
          await page.click('.pc-right input[data-mw-tick="1"]'); await settle();
        };
        await tick();
        ok(near(o.v0 - await volume(), A * 17), `tick off: one side only (${(o.v0 - await volume()).toFixed(3)})`);
        await tick();
        ok(near(o.v0 - await volume(), A * 34), 'tick on again: both');
      }
      o = await rounds(split(), type);
      ok(o.f.status === 'ok' && near(o.removed, A * 40), `split edge: removed ${o.removed.toFixed(3)} (${(A * 40).toFixed(3)}) ${o.f.message}`);
      await shot(`run-${exact ? 'exact' : 'mesh'}-${type}-split`);

      console.log(`\n== ${type}: a hole in the side face 1 mm under the edge, and a rounded outline`);
      o = await rounds(sideHole(), type);
      ok(o.f.status === 'ok' && o.removed < A * 40 + 0.35 && o.removed > A * 40 - 2 && (await volume()) < o.v0, `side hole: removed ${o.removed.toFixed(3)} ${o.f.message}`);
      await shot(`run-${exact ? 'exact' : 'mesh'}-${type}-sidehole`);
      o = await rounds(rounded(), type);
      const want = type === 'chamfer' ? 294.454 : 127.567;
      ok(o.f.status === 'ok' && near(o.removed, want, exact ? 0.02 : 1), `rounded outline: removed ${o.removed.toFixed(3)} (${want}) ${o.f.message}`);
      await shot(`run-${exact ? 'exact' : 'mesh'}-${type}-rounded`);
    }
    const errors = h.problems.filter((p) => !/status of 429/.test(p));   // the site's rate limit on a busy machine, not the app
    ok(errors.length === 0, 'no console errors' + (errors.length ? ':\n    ' + errors.join('\n    ') : ` (${h.problems.length - errors.length} rate-limited requests left out)`));
  } catch (err) { failed++; await h.failed(err); }
  await h.browser.close();
}
console.log(`\n${failed} failed`);
process.exit(failed ? 1 : 0);
