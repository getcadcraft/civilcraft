#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// gpu-with: public_html/assets/apps/partcraft/dev
/**
 * browser-boundaryfill-surfaces.mjs — PartCraft's Boundary fill with surfaces of the Surfaces set as boundaries (0.15) in
 * Chromium against /lab/partcraft, by clicks, twice: without Exact Solids and with the add-on on. Six flat surfaces round a box,
 * a round wall crossed by two surfaces, a gap, a tube closed by two surfaces; a surface changed in the Surfaces workspace and
 * changed back; one undo; save and reopen; no console errors.
 *   node tools/partcraft-test/browser-boundaryfill-surfaces.mjs [--state file] [--out dir]
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export async function run(h) {
  const { page, ok, pc, built, shot, nearRel } = h;
  const PI = Math.PI;
  const setAddon = (on) => pc((on) => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}) }; if (on) p.on['exact-solids'] = true; else delete p.on['exact-solids']; localStorage.setItem(k, JSON.stringify(p)); }, on);
  const menu = async (cmd) => { await page.click('[data-features-menu] > summary'); await page.click(`[data-features-menu] [data-cmd="${cmd}"]`); await built(); };
  /** The app's own modules, at the addresses the page loaded them from. */
  const load = () => pc(async () => {
    const url = performance.getEntriesByType('resource').map((e) => e.name).find((n) => /\/partcraft\/[^?]*surfaces-pc\.js(\?|$)/.test(n));
    if (!url) throw new Error('surfaces-pc.js is not among the loaded modules');
    window.__base = url.replace(/surfaces-pc\.js(\?.*)?$/, '');
    window.__N = await import(window.__base + 'nurbs/index.js');
    window.__SU = await import(window.__base + 'surfaces-pc.js');
  });
  const openPart = async (kind) => {
    const json = await pc((kind) => {
      const { P, S } = window.partcraft, N = window.__N, part = P.newPart('Surf');
      const flat = (axis, at, a0 = -5, a1 = 45, b0 = -5, b1 = 45) => N.construct.planarPatch([[a0, b0], [a1, b0], [a1, b1], [a0, b1]].map(([a, b]) => { const p = [a, b]; p.splice(axis, 0, at); return p; }));
      const box = (top) => [flat(0, 0), flat(0, 40), flat(1, 0), flat(1, 40, -5, top), flat(2, 0), flat(2, 40)];
      const across = (z, r = 25) => N.construct.planarPatch([[-r, -r, z], [r, -r, z], [r, r, z], [-r, r, z]]);
      let list = [];
      if (kind === 'box') list = box(45);
      if (kind === 'gap') list = box(39);
      if (kind === 'round') { const e = N.construct.extrude(N.curve.circle([0, 0, -5], [0, 0, 1], 10), [0, 0, 50]); list = [e.surface || e, across(0), across(40)]; }
      if (kind === 'tube') {
        const sk = S.newSketch(); S.addCircle(sk, [0, 0], 10); S.addCircle(sk, [0, 0], 8);
        const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk });
        P.addFeature(part, 'extrude', { sketch: s.id, depth: 40 });
        list = [across(0, 12), across(40, 12)];
      }
      let doc = N.doc.newDoc();
      for (const s of list) doc = N.doc.add(doc, 'surface', s.surface || s).doc;
      part.studies = { nurbs: JSON.parse(N.doc.toJSON(doc)) };
      return JSON.stringify(part);
    }, kind);
    await pc((t) => window.partcraft.openText(t, 'Surf.partcraft.json'), json);
    await built();
    await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); });
    await page.waitForTimeout(150);
  };
  const vol = () => pc(() => window.partcraft.regen.stats?.volume ?? null);
  const bodies = () => pc(() => (window.partcraft.regen.bodies || []).map((b) => ({ id: b.id, volume: b.volume })));
  const fill = () => pc(() => { const f = window.partcraft.part.features.filter((x) => x.type === 'boundaryfill').at(-1); const r = f && window.partcraft.regen.results.get(f.id); return f ? { id: f.id, status: r?.status, message: r?.message || r?.warning || '', surfaces: f.surfaces.length, keep: f.keep.length, cells: (r?.info?.boundary?.cells || []).map((c) => c.volume) } : null; });
  const count = () => pc(() => window.partcraft.part.features.length);
  const tick = async () => { await page.click('[data-props] [data-fill-cells] label'); await built(); };
  const setTop = async (y) => {
    await pc((y) => {
      const s = window.__SU._state.session, N = window.__N, it = s.doc.items.filter((i) => i.kind === 'surface')[3];
      const next = JSON.parse(JSON.stringify(it.surface));
      for (const row of next.cvs) for (const q of row) q[1] = y;
      s.push(N.doc.replace(s.doc, it.id, next), 'Move surface');
    }, y);
    await built();
  };
  const workspace = async (id) => { await pc((id) => window.partcraft.setWorkspace?.(id), id); await page.waitForTimeout(200); };

  // the app has more modules than the default timing buffer holds: keep them all, load() reads the addresses from it
  await h.ctx.addInitScript(() => performance.setResourceTimingBufferSize(5000));
  for (const exact of [false, true]) {
    const mode = exact ? 'Exact Solids' : 'mesh kernel', tag = exact ? 'exact' : 'mesh';
    await setAddon(exact);
    await h.open();
    await load();
    const close = (v, w, m = 0.005) => nearRel(v, w, exact ? 1e-9 : m);
    console.log(`\n== ${mode}: six surfaces round a box`);
    ok((await pc(() => !!window.ccExactSolids)) === exact, `the add-on is ${exact ? 'on' : 'off'}`);
    await openPart('box');
    const n0 = await count();
    await menu('boundaryfill');
    let f = await fill();
    ok(f?.status === 'ok' && f.surfaces === 6 && f.cells.length === 1 && close(f.cells[0], 64000, 1e-7), `one cell of ${f?.cells[0]} (64000), ${f?.surfaces} surfaces; ${f?.message}`);
    ok((await page.locator('[data-props] [data-fill-surfaces] label').count()) === 6 && (await page.locator('[data-props] [data-fill-surfaces] input:checked').count()) === 6, 'six surfaces listed and ticked');
    ok((await count()) === n0 + 1, 'one history step');
    await tick();
    let bs = await bodies();
    ok(close(await vol(), 64000, 1e-7) && (!exact || (bs.length === 1 && bs[0].id === f.id)), `kept: a body of ${await vol()}`);
    await shot(`fillsurf-${tag}-box`);
    await workspace('surfaces');
    ok((await pc(() => window.partcraft.workspace ?? window.__SU._state.session.doc.items.length)) !== null && (await pc(() => window.__SU._state.session.doc.items.length)) === 6, 'the Surfaces workspace holds the six surfaces');
    await setTop(30);
    ok(close(await vol(), 48000, 1e-7), `a surface moved to 30: the body follows, ${await vol()} (48000)`);
    await shot(`fillsurf-${tag}-moved`);
    await pc(() => window.__SU._state.session.undo()); await built();
    ok(close(await vol(), 64000, 1e-7), `undone in Surfaces: ${await vol()}`);
    await workspace('design');
    const saved = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
    await pc((t) => window.partcraft.openText(t, 'Surf.partcraft.json'), saved); await built();
    f = await fill();
    ok(JSON.parse(saved).version >= 113 && f.status === 'ok' && f.surfaces === 6 && close(await vol(), 64000, 1e-7), `saved as version ${JSON.parse(saved).version} and reopened: ${await vol()} ${f.message}`);

    console.log(`\n== ${mode}: one undo, and unticking a surface`);
    await openPart('box');
    const n1 = await count();
    await menu('boundaryfill');
    await page.click('[data-props] [data-fill-surfaces] label:nth-of-type(1)'); await built();
    f = await fill();
    ok(f.surfaces === 5 && f.status === 'error' && /Nothing is enclosed/.test(f.message), `one unticked: ${f.message}`);
    await page.keyboard.press('Control+z'); await built();
    f = await fill();
    ok(f?.surfaces === 6 && f.cells.length === 1, 'undo: six again');
    await page.keyboard.press('Control+z'); await built();
    ok((await count()) === n1 && (await fill()) === null, 'one more undo takes the Boundary fill away');

    console.log(`\n== ${mode}: a round wall crossed by two surfaces`);
    await openPart('round');
    await menu('boundaryfill');
    f = await fill();
    ok(f.status === 'ok' && f.cells.length === 1 && close(f.cells[0], PI * 4000), `one cell of ${f.cells[0]} (pi 10² 40 = ${(PI * 4000).toFixed(3)}) ${f.message}`);
    await tick();
    ok(close(await vol(), PI * 4000), `kept: ${await vol()}`);
    await shot(`fillsurf-${tag}-round`);

    console.log(`\n== ${mode}: a gap`);
    await openPart('gap');
    await menu('boundaryfill');
    f = await fill();
    ok(f.status === 'error' && /Nothing is enclosed/.test(f.message) && /Nothing is enclosed/.test(await page.textContent('[data-props]')), `said in the panel: ${f.message}`);
    await shot(`fillsurf-${tag}-gap`);

    console.log(`\n== ${mode}: a tube and two surfaces`);
    await openPart('tube');
    await menu('boundaryfill');
    f = await fill();
    ok(f.status === 'ok' && f.cells.length === 1 && close(f.cells[0], PI * 64 * 40), `one cell of ${f.cells[0]} (pi 8² 40) ${f.message}`);
    await tick();
    ok(close(await vol(), exact ? PI * (100 * 40) : PI * 100 * 40), `kept: a solid rod ${await vol()}`);
    await shot(`fillsurf-${tag}-tube`);
  }
  await setAddon(false);
  const bad = h.problems.filter((p) => !/status of 429/.test(p));
  ok(bad.length === 0, 'no console errors' + (bad.length ? ': ' + bad.join(' | ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const h = await startHarness({ ...cliArgs(), exact: false });
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
