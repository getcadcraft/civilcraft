#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-boundaryfill.mjs — PartCraft's Boundary fill (0.15) in headless Chromium against /lab/partcraft, by clicks, twice: without
 * Exact Solids (the mesh kernel) and with the add-on on. A closed tube (one cell, the bore), keep it, change the bore; an open tube
 * with two reference planes (pi r² x distance); an open tube alone (nothing is enclosed); no console errors.
 *   node tools/partcraft-test/browser-boundaryfill.mjs [--state file] [--out dir]
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export async function run(h) {
  const { page, ok, pc, built, shot, nearRel } = h;
  const PI = Math.PI;
  const setAddon = (on) => pc((on) => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}) }; if (on) p.on['exact-solids'] = true; else delete p.on['exact-solids']; localStorage.setItem(k, JSON.stringify(p)); }, on);
  const menu = async (cmd) => { await page.click('[data-features-menu] > summary'); await page.click(`[data-features-menu] [data-cmd="${cmd}"]`); await built(); };
  const openPart = async (opts) => {
    const json = await pc(({ plates, planes, op }) => {
      const { P, S } = window.partcraft, part = P.newPart('Fill'), front = { kind: 'base', name: 'front' };
      const sketch = (plane, draw) => { const sk = S.newSketch(); draw(sk); return P.addFeature(part, 'sketch', { plane, sketch: sk }).id; };
      P.addFeature(part, 'extrude', { sketch: sketch(front, (sk) => { S.addCircle(sk, [0, 0], 10); S.addCircle(sk, [0, 0], 8); }), depth: 40 });
      const at = (d) => ({ kind: 'ref', feature: P.addFeature(part, 'plane', { mode: 'offset', planes: [front], d }).id });
      if (plates) {
        P.addFeature(part, 'extrude', { sketch: sketch(front, (sk) => S.addCircle(sk, [0, 0], 10)), depth: 2, reverse: true, op });
        const top = sketch(at(40), (sk) => S.addCircle(sk, [0, 0], 10));
        P.addFeature(part, 'extrude', { sketch: top, depth: 2, op });
        part.features.find((f) => f.type === 'plane').name = 'Top of tube';
      }
      for (const d of planes || []) at(d);
      return JSON.stringify(part);
    }, opts);
    await pc((t) => window.partcraft.openText(t, 'Fill.partcraft.json'), json);
    await built();
    await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); });
    await page.waitForTimeout(150);
  };
  const vol = () => pc(() => window.partcraft.regen.stats?.volume ?? null);
  const bodies = () => pc(() => (window.partcraft.regen.bodies || []).map((b) => ({ id: b.id, volume: b.volume })));
  const fill = () => pc(() => { const f = window.partcraft.part.features.filter((x) => x.type === 'boundaryfill').at(-1); const r = f && window.partcraft.regen.results.get(f.id); return f ? { id: f.id, status: r?.status, message: r?.message || r?.warning || '', planes: f.planes.length, keep: f.keep.length, cells: (r?.info?.boundary?.cells || []).map((c) => c.volume) } : null; });
  const overlays = () => pc(() => [...window.partcraft.view.overlays.keys()].filter((k) => k.startsWith('fill:')).length);
  const screenOf = (p) => pc((p) => {
    const v = window.partcraft.view, cam = v.camera, q = cam.position.clone().set(p[0], p[1], p[2]).project(cam), r = v.canvas.getBoundingClientRect();
    return [r.left + (q.x + 1) / 2 * r.width, r.top + (1 - q.y) / 2 * r.height];
  }, p);
  const rows = () => page.locator('[data-props] [data-fill-cells] label').allTextContents();
  const panel = () => page.textContent('[data-props]');
  const bore = async (r) => { await pc((r) => { const pcx = window.partcraft; pcx.commit('bore', () => { const sk = pcx.part.features[0].sketch; sk.entities.filter((e) => e.type === 'circle')[1].r = r; }); }, r); await built(); };

  for (const exact of [false, true]) {
    const mode = exact ? 'Exact Solids' : 'mesh kernel';
    await setAddon(exact);
    await h.open();
    console.log(`\n== ${mode}: a closed tube`);
    ok((await pc(() => !!window.ccExactSolids)) === exact, `the add-on is ${exact ? 'on' : 'off'}`);
    await openPart({ plates: true, op: exact ? 'new' : 'add' });
    const before = await vol(), nb = (await bodies()).length;
    await menu('boundaryfill');
    let f = await fill();
    const want = PI * 64 * 40, close = (v, w) => (exact ? nearRel(v, w, 1e-9) : v < w && v > 0.995 * w);
    ok(f?.status === 'ok' && f.cells.length === 1 && close(f.cells[0], want), `one cell of ${f?.cells[0]} (bore ${want.toFixed(3)}); ${f?.message}`);
    let lab = await rows();
    ok(lab.length === 1 && /Cell 1: [\d.,]+ mm³/.test(lab[0]), `the panel lists it: "${lab.join(' | ')}"`);
    ok((await overlays()) === 1, 'the cell is drawn see-through');
    ok((await page.getAttribute('[data-props] [data-fill-note]', 'data-fill-note')) === (exact ? 'exact' : 'mesh'), 'the note says what a kept cell becomes');
    await shot(`boundaryfill-${exact ? 'exact' : 'mesh'}-listed`);
    await page.click('[data-props] [data-fill-cells] label'); await built();
    f = await fill();
    let bs = await bodies();
    if (exact) ok(f.keep === 1 && bs.length === nb + 1 && nearRel(bs.find((b) => b.id === f.id)?.volume ?? 0, want, 1e-9), `ticked: a new body (${bs.map((b) => b.id + ' ' + b.volume.toFixed(2)).join(', ')})`);
    else ok(f.keep === 1 && nearRel(await vol(), before + f.cells[0], 1e-5), `ticked: the bore is filled, ${before} to ${await vol()}`);
    await shot(`boundaryfill-${exact ? 'exact' : 'mesh'}-kept`);
    await bore(6);
    f = await fill(); bs = await bodies();
    ok(f.status === 'ok' && f.keep === 1 && close(f.cells[0], PI * 36 * 40) && (!exact || nearRel(bs.find((b) => b.id === f.id)?.volume ?? 0, PI * 36 * 40, 1e-9)), `bore 8 to 6: the kept cell follows (${f.cells[0]}) ${f.message}`);
    const txt = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
    await pc((t) => window.partcraft.openText(t, 'Fill.partcraft.json'), txt); await built();
    f = await fill();
    ok(JSON.parse(txt).version >= 103 && f.keep === 1 && f.status === 'ok', `saved as version ${JSON.parse(txt).version} and reopened with the kept cell`);

    console.log(`\n== ${mode}: an open tube and two planes`);
    await openPart({ planes: [10, 25] });
    await menu('boundaryfill');
    f = await fill();
    ok(f.status === 'ok' && f.planes === 2 && f.cells.length === 1 && close(f.cells[0], PI * 64 * 15), `both planes taken along, one cell of ${f.cells[0]} (pi 8² 15 = ${(PI * 960).toFixed(3)}) ${f.message}`);
    await page.click('[data-props] [data-fill-planes] li:last-child button'); await built();
    f = await fill();
    ok(f.status === 'error' && /Nothing is enclosed/.test(f.message), `one plane removed: ${f.message}`);
    const second = await pc(() => window.partcraft.part.features.filter((x) => x.type === 'plane')[1].id);
    await page.selectOption('[data-props] [data-fill-add]', 'ref:' + second); await built();
    f = await fill();
    ok(f.status === 'ok' && f.cells.length === 1, 'added again from the list: one cell');
    await page.click('[data-props] [data-fill-cells] label'); await built();
    f = await fill(); bs = await bodies();
    if (exact) ok(bs.length === 2 && nearRel(bs.find((b) => b.id === f.id)?.volume ?? 0, PI * 64 * 15, 1e-9), `kept: tube and a new body (${bs.map((b) => b.volume.toFixed(2)).join(', ')})`);
    else ok(f.keep === 1 && nearRel(await vol(), PI * (100 - 64) * 40 + PI * 64 * 15, 0.01), `kept: joined to the tube, ${await vol()}`);
    await shot(`boundaryfill-${exact ? 'exact' : 'mesh'}-planes`);

    console.log(`\n== ${mode}: the end faces of an open tube, picked in the view`);
    await openPart({});
    await menu('boundaryfill');
    // iso looks at the end face at z 40 from the front; front/back views look straight at each end
    for (const [view, z] of [['front', 40], ['back', 0]]) {
      await pc((v) => { window.partcraft.view.view(v); window.partcraft.view.fit(); }, view);
      await page.waitForTimeout(150);
      const armed = await page.getAttribute('[data-props] [data-bslot="cellPlane"]', 'class');
      if (!/is-primary/.test(armed)) await page.click('[data-props] [data-bslot="cellPlane"]');
      const [x, y] = await screenOf([0, 9, z]);
      await page.mouse.click(x, y); await built();
    }
    f = await fill();
    ok(f.status === 'ok' && f.planes === 2 && f.cells.length === 1 && close(f.cells[0], want), `two faces picked: ${f.planes} planes, one cell of ${f.cells[0]} ${f.message}; ${await pc(() => JSON.stringify(window.partcraft.part.features.at(-1).planes))}`);
    await shot(`boundaryfill-${exact ? 'exact' : 'mesh'}-faces`);

    console.log(`\n== ${mode}: an open tube alone`);
    await openPart({});
    await menu('boundaryfill');
    f = await fill();
    ok(f.status === 'error' && /Nothing is enclosed/.test(f.message) && /Nothing is enclosed/.test(await panel()), `said in the panel: ${f.message}`);
    ok((await overlays()) === 0, 'no cells drawn');
    await shot(`boundaryfill-${exact ? 'exact' : 'mesh'}-open`);

    console.log(`\n== ${mode}: a 40 mm box shelled closed`);
    const json = await pc(() => {
      const { P, S } = window.partcraft, part = P.newPart('Box'), sk = S.newSketch();
      S.addRect(sk, [0, 0], [40, 40]);
      const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk });
      P.addFeature(part, 'extrude', { sketch: s.id, depth: 40 });
      P.addFeature(part, 'shell', { faces: [], t: 2 });
      return JSON.stringify(part);
    });
    const opened = await pc(async (t) => { try { await window.partcraft.openText(t, 'Box.partcraft.json'); await window.partcraft.built(); return [...window.partcraft.regen.results.values()].map((r) => r.status + ' ' + (r.message || '')).join('; '); } catch (e) { return 'refused: ' + e.message; } }, json);
    if (/^(ok ?; )*ok ?$/.test(opened)) {
      await menu('boundaryfill');
      f = await fill();
      ok(f.status === 'ok' && f.cells.length === 1 && nearRel(f.cells[0], 36 ** 3, 1e-6), `shelled box: one cell ${f.cells[0]} = 46656`);
    } else console.log('  note: this kernel does not build a shell with no open face: ' + opened);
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
