#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-copy-group.mjs — copying a group of history steps on https://getcadcraft.com/lab/partcraft (mesh kernel, as it ships).
 * A plate, a hole in it and a linear pattern of the hole: Shift-click, Ctrl+C, Ctrl+V into the same and a new part; the copy is its own;
 * one Ctrl+Z takes the group back; a pattern alone is refused; a copied fillet waits for edges and Pick edges completes it.
 *   node tools/partcraft-test/browser-copy-group.mjs [--state <file>] [--out <dir>]
 */
// gpu-with: public_html/assets/apps/partcraft/dev
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const { state, out } = cliArgs();
const h = await startHarness({ state, out: process.argv.includes('--out') ? out : path.join(REPO, 'tmp/ors435'), exact: false });
const { page, ok, pc, built, shot } = h;
const settle = async () => { await built(); await page.waitForTimeout(300); await built(); };
const vol = () => pc(() => window.partcraft.regen.stats?.volume);
const feats = () => pc(() => window.partcraft.part.features.map((f) => ({ id: f.id, type: f.type, name: f.name, d: f.d, seeds: f.seeds, sketch: typeof f.sketch === 'string' ? f.sketch : null, plane: f.plane?.feature || null, edges: f.edges?.length, r: f.r })));
const bad = () => pc(() => [...window.partcraft.regen.results].filter(([, r]) => r.status !== 'ok').map(([k, r]) => k + ': ' + r.message).join('; '));
const row = (id) => page.locator(`.pc-tree .pc-node[data-id="${id}"]`);
const open = async (json) => { await pc((t) => window.partcraft.openText(t, 'T.partcraft.json'), json); await settle(); };
const key = async (k) => { await page.keyboard.press(k); await settle(); };
const said = async () => (await h.statusText()).trim();

try {
  await settle();
  const boss = await pc(() => {
    const { P, S } = window.partcraft, part = P.newPart('Boss');
    const sk = (plane, draw) => { const s = S.newSketch(); draw(s); return P.addFeature(part, 'sketch', { plane, sketch: s }); };
    const s1 = sk({ kind: 'base', name: 'top' }, (s) => S.addRect(s, [0, 0], [60, 30]));
    const ex = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 10 });
    const s2 = sk({ kind: 'face', feature: ex.id, face: 'end' }, (s) => S.addPoint(s, 10, 15));
    const hole = P.addFeature(part, 'hole', { sketch: s2.id, d: 6, depth: 5, through: false });
    P.addFeature(part, 'lpattern', { seeds: [hole.id], count: 3, spacing: 15 });
    return JSON.stringify(part);
  });
  await open(boss);
  let F = await feats();
  const v0 = await vol(), [s1, ex, , hole, pat] = F.map((f) => f.id);
  ok(F.length === 5 && !(await bad()), `a boss, a hole and a pattern of it build (${v0.toFixed(2)} mm³)`);

  console.log('\n== 1. select, copy, paste into the same part');
  const count = () => page.textContent('.pc-hbar .pc-muted');
  await row(s1).click(); await row(pat).click({ modifiers: ['Shift'] }); await page.waitForTimeout(200);
  ok((await count()).includes('5'), 'Shift-click picks the five steps: ' + (await count()));
  await row(ex).click({ modifiers: ['Control'] }); await page.waitForTimeout(200);
  ok((await count()).includes('4'), 'Ctrl-click takes one out and keeps the rest: ' + (await count()));
  await row(ex).click({ modifiers: ['Control'] }); await page.waitForTimeout(200);
  await key('Control+c');
  ok(/Copied Sketch1, Extrude1, Sketch2, Hole1 and LPattern1/.test(await said()), 'Ctrl+C: ' + (await said()));
  await key('Control+v');
  F = await feats();
  const n = F.slice(5);
  ok(F.length === 10 && !(await bad()), `Ctrl+V: ten steps, all built ${await bad()}`);
  ok(n.length === 5 && n[1].sketch === n[0].id && n[2].plane === n[1].id && n[3].sketch === n[2].id && n[4].seeds.join() === n[3].id, 'the pasted links are among the pasted steps (the pattern repeats the pasted hole)');
  ok(Math.abs((await vol()) - v0) < 1e-6 * v0, `same solid: ${await vol()}`);
  ok((await count()).includes('5'), 'the pasted group stays picked');
  await shot('1-pasted-same');

  console.log('\n== 5. one undo');
  await key('Control+z');
  F = await feats();
  ok(F.length === 5, `one Ctrl+Z takes the whole group back (${F.length} steps)`);
  await key('Control+y');
  F = await feats();
  ok(F.length === 10, 'Ctrl+Y puts it back');

  console.log('\n== 2. the copy is its own');
  const setSize = async (id, from, to) => {
    await row(id).click(); await page.waitForTimeout(250);
    for (const i of await page.$$('input')) if (await i.isVisible() && (await i.inputValue()) === from) { await i.fill(to); await i.press('Enter'); await settle(); return true; }
    return false;
  };
  const h2 = F[8].id;
  ok(await setSize(hole, '6', '4'), 'the original hole typed to 4 in its panel');
  F = await feats();
  ok(F[3].d === 4 && F[8].d === 6, `the copy keeps 6 (original ${F[3].d}, copy ${F[8].d})`);
  const v1 = await vol();
  ok(await setSize(h2, '6', '9'), 'the pasted hole typed to 9');
  F = await feats();
  ok(F[8].d === 9 && F[3].d === 4 && (await vol()) < v1 - 100 && !(await bad()), `the copy rebuilds at 9 with its pattern (volume ${v1.toFixed(1)} to ${(await vol()).toFixed(1)})`);
  await shot('2-edited');

  console.log('\n== 1b. into a new part (after a reload: the clipboard is the stored one)');
  await h.open(); await settle();
  await open(await pc(() => JSON.stringify(window.partcraft.P.newPart('Fresh'))));
  await key('Control+v');
  F = await feats();
  ok(F.length === 5 && !(await bad()), `five steps in the new part, all built ${await bad()}`);
  ok(F.length === 5 && F[1].sketch === F[0].id && F[2].plane === F[1].id && F[4].seeds.join() === F[3].id, 'the pattern repeats the pasted hole');
  ok(Math.abs((await vol()) - v0) < 1e-6 * v0, `same solid as the original: ${await vol()}`);
  ok(/Pasted .* from Boss\./.test(await said()), 'status: ' + (await said()));
  await shot('3-new-part');

  console.log('\n== 4. a pattern without its source');
  const pid = F[4].id;
  await row(F[0].id).click(); await row(pid).click(); await page.waitForTimeout(200);
  await key('Control+c');
  ok(/LPattern1 cannot be copied without what it repeats: add Hole1/.test(await said()), 'refused in words: ' + (await said()));
  await row(F[0].id).click(); await row(pid).click({ modifiers: ['Control'] }); await page.waitForTimeout(200);
  await key('Control+c');
  ok(/add Hole1/.test(await said()), 'also with another step beside it: ' + (await said()));

  console.log('\n== 3. a fillet waits for edges');
  await open(boss);
  await pc(() => {
    const { P } = window.partcraft, part = window.partcraft.part, x = part.features[1];
    const sides = window.partcraft.regen.edges.filter((q) => q.type === 'line' && q.faces.every((m) => m.startsWith(x.id + '.side:')));
    const e = sides.find((q) => Math.abs(q.a[2] - q.b[2]) > 5 || Math.abs(q.a[1] - q.b[1]) > 5) || sides[0];
    P.addFeature(part, 'fillet', { edges: [{ faces: [...e.faces], at: e.at.map((v) => +v.toFixed(6)) }], r: 3 });
    window.partcraft.rebuild();
  });
  await settle();
  F = await feats();
  const fid = F[5].id;
  ok(F[5].type === 'fillet' && !(await bad()), `the original fillet builds ${await bad()}`);
  const vf = await vol();
  await row(fid).click(); await page.waitForTimeout(200);
  await key('Control+c');
  ok(/Copied Fillet1/.test(await said()), 'Ctrl+C on the fillet: ' + (await said()));
  await key('Control+v');
  F = await feats();
  const nf = F[6];
  ok(F.length === 7 && nf.edges === 0 && nf.r === 3, `pasted with its radius and no edges (${nf?.edges}, r ${nf?.r})`);
  ok(/Fillet2: waiting for edges/.test(await said()), 'status: ' + (await said()));
  ok(await row(nf.id).evaluate((b) => b.classList.contains('is-error') && b.getAttribute('aria-selected') === 'true'), 'the row is flagged and selected');
  await shot('4-fillet-waiting');
  await page.getByRole('button', { name: 'Pick edges', exact: true }).first().click(); await settle();
  // click another edge in the view: the middles of the straight edges, nearest the eye first
  const spots = await pc(() => {
    const v = window.partcraft.view, r = v.canvas.getBoundingClientRect(), cam = v.camera;
    return window.partcraft.regen.edges.filter((q) => q.type === 'line').map((q) => {
      const p = cam.position.clone().set((q.a[0] + q.b[0]) / 2, (q.a[1] + q.b[1]) / 2, (q.a[2] + q.b[2]) / 2).project(cam);
      return { x: r.left + (p.x + 1) / 2 * r.width, y: r.top + (1 - p.y) / 2 * r.height, z: p.z };
    }).sort((a, b) => a.z - b.z);
  });
  let picked = 0;
  for (const s of spots) { await page.mouse.click(s.x, s.y); await settle(); picked = (await feats())[6].edges; if (picked) break; }
  ok(picked >= 1, `Pick edges: a click on an edge in the view adds it (${picked})`);
  await page.keyboard.press('Escape'); await settle();
  ok(!(await bad()) && (await vol()) < vf - 1, `the pasted fillet builds (${vf.toFixed(2)} to ${(await vol()).toFixed(2)}) ${await bad()}`);
  await shot('5-fillet-done');

  ok(!h.problems.length, 'no console errors ' + h.problems.join(' | '));
} catch (err) { await h.failed(err); }
await h.finish();
