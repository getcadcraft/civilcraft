#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-helix.mjs — MW.2 on the page as it ships (https://getcadcraft.com/lab/partcraft, headless Chromium, the default mesh kernel):
 * a Helix and a Coil spring made from the toolbar, read back from the page's own rebuild. Radius 10, pitch 4, 6 turns, wire 2 mm:
 * the volume against pi (d/2)^2 times the helix length, a closed mesh, the named faces, the Helix selectable and edited in the panel,
 * save and reopen, a coil groove cut into a cylinder, a left-hand taper coil, the refusals in words. Then with Exact Solids on: a
 * Helix is built there, a Coil makes the whole part fall back to the mesh kernel (and the page says so, never "exact").
 *   PC_EXACT=0 node tools/partcraft-test/browser-helix.mjs [--state <file>] [--out <dir>]
 * (An init script sets localStorage cc-autofocus off, as the other area checks do.)
 */
import { startHarness, cliArgs } from './browser-harness.mjs';

const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ctx, ok, pc, built, shot } = h;
const PI = Math.PI;
const fmt = (v, n = 3) => (typeof v === 'number' ? v.toFixed(n) : String(v));
const rel = (a, b) => Math.abs(a - b) / Math.max(1e-12, Math.abs(b));
const closedMesh = (idx) => { const e = new Map(); for (let i = 0; i < idx.length; i += 3) for (let k = 0; k < 3; k++) { const a = idx[i + k], b = idx[i + (k + 1) % 3], key = a + ':' + b; e.set(key, (e.get(key) || 0) + 1); } for (const [key, n] of e) { const [a, b] = key.split(':'); if (n !== 1 || e.get(b + ':' + a) !== 1) return false; } return true; };
const numbers = {};

const read = () => pc(() => {
  const r = window.partcraft.regen;
  const f = window.partcraft.part.features;
  return {
    vol: r.stats?.volume ?? null, min: r.stats?.bbox.min, max: r.stats?.bbox.max,
    results: [...r.results].map(([id, x]) => ({ id, status: x.status, message: x.message || '', info: x.info || null })),
    kernel: (window.ccExactSolids && window.ccExactSolids.on) ? 'on' : 'off', krn: r.krn ? { engine: r.krn.engine, method: r.krn.method, fallback: r.krn.fallback || null } : null,
    chip: document.querySelector('[data-krn]')?.dataset.krn || '', status: document.querySelector('[data-status]')?.textContent || '',
    faces: (r.faces || []).map((x) => x.name + ':' + x.type), tris: r.mesh ? Array.from(r.mesh.indices) : null,
    ref: Object.fromEntries([...(r.refGeom || [])].filter(([, g]) => g.kind === 'helix').map(([id, g]) => [id, { length: g.length, pts: g.pts.length }])),
    features: f.map((x) => ({ id: x.id, type: x.type, name: x.name })),
  };
});

try {
  await ctx.addInitScript(() => localStorage.setItem('cc-autofocus', 'off'));
  await h.open();
  const P = await import('../../public_html/assets/apps/partcraft/dev/part.js');
  const S = await import('../../public_html/assets/apps/partcraft/dev/sketch.js');
  const front = { kind: 'base', name: 'front' };
  const load = async (part, name = 'MW2') => { await pc(([t, n]) => window.partcraft.openText(t, n + '.partcraft.json'), [P.toJSON(part), name]); await built(); };

  console.log('\n== a Helix and a Coil from the toolbar (the default mesh kernel)');
  let r = await read();
  ok(r.kernel === 'off' && !r.krn, `the page runs the mesh kernel (Exact Solids off, krn ${JSON.stringify(r.krn)})`);
  await page.click('[data-features-menu] summary');
  ok(await page.locator('[data-features-menu] [data-cmd="helix"]').isVisible() && await page.locator('[data-features-menu] [data-cmd="coil"]').isVisible(), 'More menu: Helix and Coil are there');
  await page.click('[data-features-menu] [data-cmd="helix"]');
  await built();
  r = await read();
  const hx = r.features.find((f) => f.type === 'helix');
  ok(hx && r.results.find((x) => x.id === hx.id).status === 'ok' && r.ref[hx.id], `Helix made: ${hx && hx.name}, a curve of ${hx && r.ref[hx.id] && r.ref[hx.id].pts} points, no solid yet (volume ${r.vol})`);
  const cur = await pc((id) => { const f = window.partcraft.part.features.find((x) => x.id === id); return { radius: f.radius, pitch: f.pitch, turns: f.turns, hand: f.hand, axis: f.axis.axis }; }, hx.id);
  ok(cur.radius === 10 && cur.pitch === 4 && cur.turns === 6 && cur.hand === 'right' && cur.axis === 'z', `its defaults: radius ${cur.radius}, pitch ${cur.pitch}, ${cur.turns} turns, ${cur.hand} hand, axis ${cur.axis.toUpperCase()}`);
  await shot('helix-1-curve');
  // the panel
  ok(await page.getByLabel('Radius (mm)').count() > 0 && await page.getByLabel('Pitch (mm)').count() > 0 && await page.getByLabel('Hand').count() > 0, 'the Helix panel shows Radius, Pitch and Hand');
  const dims = await page.locator('[data-helix-dims]').textContent();
  ok(/6 turns over 24/.test(dims), 'the panel says: ' + dims);
  // select the curve in the 3D view: the reference line carries its feature id
  const sel = await pc((id) => { const v = window.partcraft.view; let n = 0; v.refs.traverse((o) => { if (o.userData.ref === id && o.isLine) n++; }); return n; }, hx.id);
  ok(sel === 1, 'the curve is drawn in the view as one line object tagged with the Helix, so a click on it selects it');

  await page.click('[data-features-menu] summary').catch(() => {});
  await page.click('[data-features-menu] [data-cmd="coil"]').catch(async () => { await page.click('[data-features-menu] summary'); await page.click('[data-features-menu] [data-cmd="coil"]'); });
  await built();
  r = await read();
  const cl = r.features.find((f) => f.type === 'coil');
  const L = r.ref[hx.id].length, want = PI * 1 * L;
  numbers.length = L; numbers.volume = r.vol; numbers.expected = want;
  ok(cl && r.results.find((x) => x.id === cl.id).status === 'ok', `Coil made on the Helix: ${cl && cl.name} (${r.results.find((x) => x.id === cl.id)?.message || 'ok'})`);
  ok(rel(r.vol, want) < 0.03, `volume ${fmt(r.vol, 2)} mm3 against pi (1 mm)^2 x helix length ${fmt(L, 3)} mm = ${fmt(want, 2)}: ${fmt(100 * rel(r.vol, want), 2)} % off (limit 3 %)`);
  const pap = PI * 1 * 2 * PI * 10 * 6;
  ok(rel(r.vol, pap) < 0.01, `and against Pappus (pi r^2 x 2 pi R x turns) = ${fmt(pap, 2)}: ${fmt(100 * rel(r.vol, pap), 2)} % off`);
  ok(r.tris && closedMesh(r.tris), `the mesh is closed: ${r.tris && r.tris.length / 3} triangles, every edge used once each way`);
  ok(r.faces.some((f) => f === cl.id + '.side:other') && r.faces.some((f) => f === cl.id + '.start:plane') && r.faces.some((f) => f === cl.id + '.end:plane'), 'named faces: ' + r.faces.join(', '));
  ok(near(r.max[2], 25) && near(r.min[2], -1) && near(r.max[0], 11, 0.05), `extent: z ${fmt(r.min[2])} to ${fmt(r.max[2])}, x to ${fmt(r.max[0])}`);
  await shot('helix-2-spring');

  // edit the helix in the panel: pitch 4 -> 5
  await page.click(`.pc-tree [data-id="${hx.id}"]`);
  const pitch = page.getByLabel('Pitch (mm)');
  await pitch.fill('5'); await pitch.dispatchEvent('change'); await built();
  r = await read();
  const L5 = r.ref[hx.id].length;
  ok(near(L5, 6 * Math.hypot(2 * PI * 10, 5), 1e-6) && rel(r.vol, PI * L5) < 0.03, `pitch 5 in the panel: the coil follows (length ${fmt(L5, 3)}, volume ${fmt(r.vol, 2)}, ${fmt(100 * rel(r.vol, PI * L5), 2)} % from pi r^2 L)`);
  await pc(() => window.partcraft.undoRedo(true));
  await built();
  r = await read();
  const back = await pc((id) => window.partcraft.part.features.find((x) => x.id === id).pitch, hx.id);
  ok(back === 4 && near(r.ref[hx.id].length, L, 1e-6), `undo puts the pitch back to ${back}`);

  // save and open again
  const text = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  const j = JSON.parse(text);
  ok(j.features.some((f) => f.type === 'helix') && j.features.some((f) => f.type === 'coil') && j.version === 8, `saved file: version ${j.version}, ${j.features.map((f) => f.type).join(', ')}`);
  await pc(() => window.partcraft.openText('{"format":"partcraft","version":2,"name":"x","units":"mm","resolution":64,"seq":1,"rollback":null,"features":[]}', 'empty.partcraft.json')); await built();
  await pc((t) => window.partcraft.openText(t, 'spring.partcraft.json'), text); await built();
  const r2 = await read();
  ok(rel(r2.vol, r.vol) < 1e-9 && r2.features.length === r.features.length && r2.results.every((x) => x.status === 'ok'), `opened again: the same volume ${fmt(r2.vol, 3)}, ${r2.features.length} features, all built`);

  // a left-hand conical spring and the refusals
  console.log('\n== other springs and the words when it cannot be built');
  const part = P.newPart('Taper');
  P.addFeature(part, 'coil', { radius: 8, pitch: 3, turns: 5, wire: 1.5, hand: 'left', taper: 12 });
  await load(part, 'Taper');
  r = await read();
  const c3 = part.features[0];
  ok(r.results[0].status === 'ok' && r.max[0] > 8 + 0.75 + 15 * Math.tan(12 * PI / 180) - 0.2 && r.tris && closedMesh(r.tris), `left-hand cone spring (taper 12 deg, 5 turns): built, closed, x to ${fmt(r.max[0])}`);
  void c3;
  const bad = P.newPart('Overlap');
  P.addFeature(bad, 'coil', { radius: 10, pitch: 2, turns: 4, wire: 3 });
  await load(bad, 'Overlap');
  r = await read();
  ok(r.results[0].status === 'error' && /overlap/.test(r.results[0].message), 'a wire thicker than the pitch: "' + r.results[0].message + '"');

  // a coil groove cut into a cylinder
  console.log('\n== a coil groove cut into a cylinder');
  const cyl = P.newPart('Groove');
  const sk = S.newSketch(); S.addCircle(sk, [0, 0], 15);
  const s1 = P.addFeature(cyl, 'sketch', { plane: front, sketch: sk });
  P.addFeature(cyl, 'extrude', { sketch: s1.id, depth: 40 });
  await load(cyl, 'Cyl');
  const cv = (await read()).vol;
  P.addFeature(cyl, 'coil', { radius: 15, pitch: 4, turns: 6, wire: 2, op: 'cut', start: { kind: 'fixed', p: [0, 0, 5] } });
  await load(cyl, 'Groove');
  r = await read();
  const cut = cv - r.vol, half = 2 * PI * (15 - 4 / (3 * PI)) * (PI / 2) * 6;
  numbers.groove = { cylinder: cv, after: r.vol, removed: cut, closedForm: half };
  ok(r.results.every((x) => x.status === 'ok') && rel(cut, half) < 0.015, `the groove removes ${fmt(cut, 2)} mm3 from the cylinder (${fmt(cv, 2)} -> ${fmt(r.vol, 2)}); half of the wire's volume = ${fmt(half, 2)}: ${fmt(100 * rel(cut, half), 2)} % off`);
  ok(r.tris && closedMesh(r.tris), 'the grooved cylinder is a closed mesh');
  ok(r.faces.some((f) => /\.side:other$/.test(f)), 'the groove face is named: ' + r.faces.filter((f) => /other|start|end/.test(f)).join(', '));
  await shot('helix-3-groove');
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ':\n    ' + h.problems.join('\n    ') : ''));
  console.log('\nnumbers:', JSON.stringify(numbers));
  console.log('NUMBERS ' + JSON.stringify(numbers));

  // ---------------------------------------------------------------- Exact Solids on
  console.log('\n== Exact Solids on: the Helix is built there; a Coil makes the part fall back to the mesh kernel, never called exact');
  await pc(() => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}), 'exact-solids': true }; localStorage.setItem(k, JSON.stringify(p)); });
  await h.open();
  ok(await pc(() => !!(window.ccExactSolids && window.ccExactSolids.on)), 'on: the Exact Solids add-on is active');
  // a block with a Helix only: the exact engine builds it
  const blk = P.newPart('BlockHelix');
  const bs = S.newSketch(); S.addRect(bs, [0, 0], [100, 60]);
  const b1 = P.addFeature(blk, 'sketch', { plane: front, sketch: bs });
  P.addFeature(blk, 'extrude', { sketch: b1.id, depth: 40 });
  const bh = P.addFeature(blk, 'helix', { radius: 10, pitch: 4, turns: 6 });
  await load(blk, 'BlockHelix');
  r = await read();
  ok(r.krn && !r.krn.fallback && r.results.every((x) => x.status === 'ok') && r.ref[bh.id], `a block with a Helix: built by the ${r.krn && r.krn.engine} engine (${r.krn && r.krn.method}), no fallback, the curve is there`);
  const exactBlockVol = r.vol;
  // the same with a Coil
  P.addFeature(blk, 'coil', { helix: bh.id, wire: 2, start: null });
  await load(blk, 'BlockCoil');
  const t0 = Date.now();
  r = await read();
  for (let i = 0; i < 20 && !(r.krn && r.krn.fallback); i++) { await page.waitForTimeout(500); r = await read(); }
  const fb = r.krn && r.krn.fallback;
  numbers.exactSolids = { engine: r.krn && r.krn.engine, method: r.krn && r.krn.method, fallback: fb, chip: r.chip, status: r.status.slice(0, 200) };
  ok(fb && r.krn.engine === 'mesh', `a part with a Coil: the rebuild is the mesh kernel's (engine ${r.krn && r.krn.engine}, why ${fb && fb.why}${fb && fb.label ? ', ' + JSON.stringify(fb) : ''})`);
  ok(r.chip === 'fallback' && /mesh kernel/.test(r.status) && /Coil/.test(r.status), 'the status line and the kernel chip say so in words: ' + r.status.slice(0, 200) + ' [chip ' + r.chip + ']');
  ok(r.results.every((x) => x.status === 'ok') && r.vol > exactBlockVol, `the coil is built all the same (volume ${fmt(r.vol, 2)} with the coil, ${fmt(exactBlockVol, 2)} without)`);
  ok(!(r.krn && r.krn.method === 'exact'), 'nothing is called exact: krn.method is ' + (r.krn && r.krn.method));
  await shot('helix-4-exact-fallback');
  console.log('NUMBERS ' + JSON.stringify(numbers));
  ok(h.problems.length === 0, 'no console errors with Exact Solids on' + (h.problems.length ? ':\n    ' + h.problems.join('\n    ') : ''));
} catch (err) { await h.failed(err); }
await h.finish();

function near(a, b, t = 1e-3) { return Math.abs(a - b) <= t; }
