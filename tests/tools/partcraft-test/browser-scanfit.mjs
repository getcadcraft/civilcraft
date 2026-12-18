#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// gpu-with: tools/nurbs/scan-fixtures.mjs tools/partcraft-test/mesh-solid-fixtures.mjs public_html/assets/apps/partcraft/dev public_html/assets/vendor/manifold-3d public_html/assets/js
/**
 * browser-scanfit.mjs — 0.9 SU.1082 (session reverse-nurbs-09) in PartCraft's real page, headless Chromium on /lab/partcraft (rule 49): the
 * Surfaces workspace's Scan group. A cylinder (radius 15, height 60) is made by Cylinder solid and baked into the part, so the part's mesh is a
 * faceted can (chords within 0.05 mm); the NURBS solid is deleted; "Fit surfaces to the scan" must find ONE cylinder and TWO planes from that
 * mesh alone, with the radius, the measured error line and table shown; "Stitch the surfaces to a solid" closes them (volume against the
 * closed form) and the panel Undo takes it back. A part with no body says so in words. No console errors.
 *   PC_EXACT=0 node tools/partcraft-test/browser-scanfit.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const { bentTube, roundedBox, roundedVolume, binaryStl } = await import(pathToFileURL(path.join(HERE, '../nurbs/scan-fixtures.mjs')).href);
const DEV = path.join(HERE, '../../public_html/assets/apps/partcraft/dev/');

const { wavyBlock } = await import(pathToFileURL(path.join(HERE, 'mesh-solid-fixtures.mjs')).href);

export async function run(h) {
  const { page, ok, pc, built, shot } = h;
  await h.open('/lab/partcraft?workspace=standard');   // the classic layout these checks click through, whatever the lab's default is
  console.log('\n== SU.1082 scan fit in the Surfaces workspace');
  const P = await import(pathToFileURL(DEV + 'part.js').href);
  await pc((t) => window.partcraft.openText(t, 'Scan.partcraft.json'), P.toJSON(P.newPart('Scan')));
  await built();
  await page.selectOption('[data-workspace]', 'surfaces');
  await page.waitForSelector('[data-nurbs-panel]');
  const status = () => page.textContent('[data-status]');
  const opt = async (name, v) => { await page.fill(`[data-nurbs-opt="${name}"]`, v); await page.dispatchEvent(`[data-nurbs-opt="${name}"]`, 'change'); };
  const names = await page.$$eval('[data-nurbs-start^="scan."]', (b) => b.map((x) => x.dataset.nurbsStart));
  ok(names.join() === 'scan.fit,scan.solid', 'the panel has the Scan group: ' + names.join(', '));

  console.log('== a part with no body');
  await page.click('[data-nurbs-start="scan.fit"]');
  await page.click('[data-nurbs-run]');
  await page.waitForSelector('[data-nurbs-error]');
  ok(/Select a mesh first/.test(await page.textContent('[data-nurbs-error]')), 'Fit with nothing to fit says so in words');
  await page.click('[data-nurbs-cancel]');

  console.log('== a can in the part (Cylinder solid, baked)');
  await page.click('[data-nurbs-start="solid.cylinder"]');
  await opt('base', '0, 0, 0'); await opt('radius', '15'); await opt('height', '60');
  await page.click('[data-nurbs-run]');
  await page.waitForSelector('[data-nurbs-solid="b1"]');
  await page.click('.pc-tools [data-cmd="surfaces-bake"]');
  await page.waitForSelector('dialog.pc-dialog[open] [data-bake-dialog]');
  await page.click('dialog.pc-dialog[open] [data-key="bake"]');
  await page.waitForFunction(() => /baked into the part/.test(document.querySelector('[data-status]')?.textContent || ''), null, { timeout: 30000 });
  await built();
  const tris = await pc(() => window.partcraft.regen.mesh.indices.length / 3);
  await page.click('[data-nurbs-solid-delete="b1"]');
  ok((await pc(() => window.partcraft.part.studies?.nurbs?.items?.length || 0)) === 0, 'the NURBS cylinder is deleted; the baked mesh body (' + tris + ' triangles) stays');

  console.log('== Fit surfaces to the scan');
  await page.click('[data-nurbs-start="scan.fit"]');
  await opt('tol', '0.1');
  await page.click('[data-nurbs-run]');
  await page.waitForSelector('[data-nurbs-scan-table]', { timeout: 60000 });
  const line = await status();
  const rows = await page.$$eval('[data-nurbs-scan-row]', (r) => r.map((x) => ({ ok: x.dataset.ok, t: x.textContent })));
  const kinds = rows.map((r) => (/Cylinder/.test(r.t) ? 'cylinder' : /Plane/.test(r.t) ? 'plane' : 'other')).sort().join();
  ok(kinds === 'cylinder,plane,plane' && rows.every((r) => r.ok === '1'), 'one cylinder and two planes, each largest error within 0.1 mm — ' + kinds + ' — ' + line.slice(0, 220));
  const r = await pc(() => {
    const d = window.partcraft.part.studies.nurbs, S = window.partcraft.surfaces || null;
    return { n: d.items.length };
  });
  ok(r.n === 3, 'three faces in the part file\'s patch set');
  const rr = Number((line.match(/largest ([\d.]+) mm/) || [])[1]);
  ok(rr < 0.1, 'measured largest deviation ' + rr + ' mm from the scan to the faces');
  await shot('scanfit-fit');

  console.log('== Stitch to a solid');
  await page.click('[data-nurbs-start="scan.solid"]');
  await page.click('[data-nurbs-run]');
  await page.waitForSelector('[data-nurbs-solid]', { timeout: 30000 });
  const l2 = await status();
  const vol = Number((l2.match(/Volume ([\d.]+) mm/) || [])[1]), want = Math.PI * 225 * 60;
  ok(Math.abs(vol - want) / want < 0.01, 'the stitched solid closes: volume ' + vol + ' vs ' + want.toFixed(1) + ' (closed form, within the chord error) — ' + l2.slice(0, 140));
  await page.click('[data-nurbs-undo]');
  ok((await pc(() => (window.partcraft.part.studies.nurbs.solids || []).length)) === 0, 'the panel Undo takes the solid back');

  console.log('== round 2: an STL box with 3 mm fillets on all edges as the part\'s body');
  await pc((t) => window.partcraft.openText(t, 'Scan2.partcraft.json'), P.toJSON(P.newPart('Scan2')));
  await built();
  const A = 94, B = 54, C = 34, R = 3;
  await page.setInputFiles('[data-file]', { name: 'rounded-box.stl', mimeType: 'model/stl', buffer: binaryStl(roundedBox(A, B, C, R, 6, 0.01)) });
  await page.waitForSelector('[data-mesh-import]');
  await page.click('.pc-dialog button[data-key="new"]');
  await page.waitForFunction(() => window.partcraft.part.features.length === 1);
  await built();
  await page.selectOption('[data-workspace]', 'surfaces');
  await page.waitForSelector('[data-nurbs-panel]');
  await page.click('[data-nurbs-start="scan.fit"]');
  await opt('tol', '0.1');
  await page.click('[data-nurbs-run]');
  await page.waitForFunction(() => document.querySelectorAll('[data-nurbs-scan-row]').length >= 20, null, { timeout: 120000 });
  const rows2 = await page.$$eval('[data-nurbs-scan-row]', (r) => r.map((x) => ({ ok: x.dataset.ok, t: x.textContent })));
  const cnt = (re) => rows2.filter((r) => re.test(r.t)).length;
  ok(cnt(/Plane/) === 6 && cnt(/Cylinder/) === 12 && cnt(/Sphere/) === 8, 'six planes, twelve cylinders, eight spheres - ' + rows2.length + ' faces');
  const frad = rows2.map((r) => Number((r.t.match(/fillet, radius ([\d.]+) mm/) || [])[1])).filter((x) => x > 0);
  ok(frad.length === 20 && frad.every((x) => Math.abs(x - 3) < 0.05), 'twenty fillets, each radius within 0.05 mm of 3 - ' + frad.length + ', worst ' + Math.max(...frad.map((x) => Math.abs(x - 3))).toFixed(3));
  ok(rows2.every((r) => r.ok === '1'), 'every face: largest error within 0.1 mm');
  const dev = await pc(() => { const d = window.partcraft.surfaces?.display; return d && d.cloud ? d.cloud.userData.nurbsCloud : -1; });
  ok(dev === -1 ? (await page.isChecked('[data-nurbs-devmap]')) : dev > 1000, 'the deviation map is on' + (dev > 0 ? ': ' + dev + ' coloured points' : ''));
  await shot('scanfit-fillets');
  await page.click('[data-nurbs-start="scan.solid"]');
  await page.click('[data-nurbs-run]');
  await page.waitForSelector('[data-nurbs-solid], [data-nurbs-error]', { timeout: 60000 });
  const l3 = (await page.$('[data-nurbs-error]')) ? 'ERROR ' + await page.textContent('[data-nurbs-error]') : await status();
  const vol3 = Number((l3.match(/Volume ([\d.]+) mm/) || [])[1]), want3 = roundedVolume(A, B, C, R);
  ok(Math.abs(vol3 - want3) / want3 < 0.005, 'the filleted box stitches to a closed solid: volume ' + vol3 + ' vs ' + want3.toFixed(0) + ' mm3 - ' + l3.slice(0, 100));
  console.log('== MW.931: a quarter bend of tube and a full ring (R 30, r 5, 0.01 mm noise), tilted, as the part\'s body');
  for (const [label, angle, opts, want] of [
    ['quarter bend', Math.PI / 2, { caps: true, turn: 0.4 }, Math.PI * 25 * 30 * Math.PI / 2],
    ['full ring', 2 * Math.PI, { turn: 0.4 }, Math.PI * 25 * 30 * 2 * Math.PI],
    ['bend between straight legs', Math.PI / 2, { caps: true, legs: 40 }, Math.PI * 25 * (30 * Math.PI / 2 + 80)],
  ]) {
    await pc((t) => window.partcraft.openText(t, 'Bend.partcraft.json'), P.toJSON(P.newPart('Bend')));
    await built();
    await page.setInputFiles('[data-file]', { name: 'bend.stl', mimeType: 'model/stl', buffer: binaryStl(bentTube(30, 5, angle, { noise: 0.01, ...opts })) });
    await page.waitForSelector('[data-mesh-import]');
    await page.click('.pc-dialog button[data-key="new"]');
    await page.waitForFunction(() => window.partcraft.part.features.length === 1);
    await built();
    await page.selectOption('[data-workspace]', 'surfaces');
    await page.waitForSelector('[data-nurbs-panel]');
    await page.click('[data-nurbs-start="scan.fit"]');
    await opt('tol', '0.1');
    await page.click('[data-nurbs-run]');
    await page.waitForFunction(() => [...document.querySelectorAll('[data-nurbs-scan-row]')].some((r) => /Torus/.test(r.textContent)), null, { timeout: 90000 });
    const rs = await page.$$eval('[data-nurbs-scan-row]', (r) => r.map((x) => ({ ok: x.dataset.ok, t: x.textContent })));
    const tor = rs.filter((r) => /Torus/.test(r.t)), rr = Number((tor[0]?.t.match(/(?<!ring )radius ([\d.]+) mm/) || [])[1]), RR = Number((tor[0]?.t.match(/ring radius ([\d.]+) mm/) || [])[1]);
    ok(tor.length === 1 && Math.abs(rr - 5) < 0.025 && Math.abs(RR - 30) < 0.15, label + ': one torus, radius ' + rr + ' (truth 5), ring radius ' + RR + ' (truth 30) - ' + rs.map((r) => r.t).join(' | ').slice(0, 300));
    ok(rs.every((r) => r.ok === '1' && !/fillet/.test(r.t)), label + ': every face within 0.1 mm, no fillet named');
    await shot('scanfit-' + label.replace(/ /g, '-'));
    await page.click('[data-nurbs-start="scan.solid"]');
    await page.click('[data-nurbs-run]');
    await page.waitForSelector('[data-nurbs-solid], [data-nurbs-error]', { timeout: 60000 });
    const ln = (await page.$('[data-nurbs-error]')) ? 'ERROR ' + await page.textContent('[data-nurbs-error]') : await status();
    const vl = Number((ln.match(/Volume ([\d.]+) mm/) || [])[1]);
    ok(Math.abs(vl - want) / want < 0.01, label + ': stitches, volume ' + vl + ' vs ' + want.toFixed(0) + ' mm3 - ' + ln.slice(0, 100));
  }
  console.log('== MW.941: mesh to solid, one command (a block with two holes and rounded edges; a free-form top; PLY)');
  const stlZ = (m) => binaryStl({ indices: m.indices, positions: Float64Array.from(m.positions, (v, i) => (i % 3 === 0 ? v : i % 3 === 1 ? -m.positions[i + 1] : m.positions[i - 1])) });
  const openMesh = async (name, mimeType, buffer) => {
    await pc((t) => window.partcraft.openText(t, 'Mesh.partcraft.json'), P.toJSON(P.newPart('Mesh')));
    await built();
    await page.selectOption('[data-workspace]', 'design').catch(() => {});
    await page.setInputFiles('[data-file]', { name, mimeType, buffer });
    await page.waitForSelector('[data-mesh-import]');
    await page.click('.pc-dialog button[data-key="new"]');
    await page.waitForFunction(() => window.partcraft.part.features.length === 1);
    await built();
    await page.selectOption('[data-workspace]', 'surfaces');
    await page.click('.pc-tools [data-cmd="surfaces-mesh"]');
    await page.waitForSelector('[data-mesh-solid]', { timeout: 120000 });
    return page.$eval('[data-mesh-solid]', (d) => ({ kind: d.dataset.meshSolid, step: d.dataset.meshSolidStep, lines: [...d.querySelectorAll('[data-mesh-solid-report] li')].map((l) => l.textContent), faces: [...d.querySelectorAll('[data-mesh-solid-faces] li')].map((l) => l.textContent) }));
  };
  const take = async (key) => {
    const [d] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click(`.pc-dialog button[data-key="${key}"]`)]);
    const text = fs.readFileSync(await d.path(), 'utf8');
    await page.waitForSelector('[data-mesh-solid]');
    return { name: d.suggestedFilename(), text };
  };
  // the block, built in the app itself: a box, all edges rounded, two through holes; then saved as STL and PLY (Z up)
  const bk = P.newPart('Block');
  P.addFeature(bk, 'shape', { kind: 'box', length: 60, width: 40, height: 20 });
  P.addFeature(bk, 'fillet', { r: 3, edgeRule: 'sharp' });
  for (const at of [[-15, 0], [15, 5]]) P.addFeature(bk, 'shape', { kind: 'cylinder', diameter: 8, height: 20, op: 'cut', reverse: false, plane: { kind: 'fixed', o: [0, 20, 0], n: [0, 1, 0] }, at });
  await pc((t) => window.partcraft.openText(t, 'Block.partcraft.json'), P.toJSON(bk));
  await built();
  const bm = await pc(() => ({ positions: Array.from(window.partcraft.regen.mesh.positions), indices: Array.from(window.partcraft.regen.mesh.indices) }));
  const blockStl = stlZ(bm);
  let blockPly = `ply\nformat ascii 1.0\nelement vertex ${bm.positions.length / 3}\nproperty float x\nproperty float y\nproperty float z\nelement face ${bm.indices.length / 3}\nproperty list uchar int vertex_indices\nend_header\n`;
  for (let i = 0; i < bm.positions.length; i += 3) blockPly += `${bm.positions[i]} ${-bm.positions[i + 2]} ${bm.positions[i + 1]}\n`;
  for (let i = 0; i < bm.indices.length; i += 3) blockPly += `3 ${bm.indices[i]} ${bm.indices[i + 1]} ${bm.indices[i + 2]}\n`;
  let mr = await openMesh('block.stl', 'model/stl', blockStl);
  console.log('  ' + mr.lines.join('\n  '));
  const meshVolume = await pc(() => window.partcraft.regen.stats.volume);
  ok(mr.kind === 'features' && mr.step === 'exact', 'the block is read as features with an exact STEP: ' + mr.kind + ' ' + mr.step);
  ok(mr.lines.some((l) => /Hole, diameter 8 mm, through/.test(l)) && mr.lines.some((l) => /Round, radius 3 mm, on edges: 12/.test(l)), 'two holes and 12 rounds of radius 3 are reported');
  ok(mr.faces.length === 20 && mr.faces.every((l) => /largest distance [\d.]+ mm/.test(l)) && mr.faces.filter((l) => /cylinder|round/.test(l) && /radius/.test(l)).length === 14, 'each face is listed with its surface and largest distance: ' + mr.faces.length);
  await page.click('[data-mesh-solid-faces] summary');
  await shot('meshsolid-report');
  const stp = await take('step');
  ok(/\.step$/.test(stp.name) && (stp.text.match(/CYLINDRICAL_SURFACE/g) || []).length >= 14, 'STEP downloads with ' + (stp.text.match(/CYLINDRICAL_SURFACE/g) || []).length + ' cylindrical surfaces');
  const scr = await take('script');
  ok(/shape Box1[\s\S]*fillet Round1[\s\S]*shape Hole1[\s\S]*shape Hole2/.test(scr.text), 'the script is a box, rounds and two holes (' + scr.name + ')');
  await page.click('.pc-dialog button[data-key="open"]');
  await page.waitForFunction(() => window.partcraft.part.features.length === 4);
  await built();
  const v = await pc(() => window.partcraft.regen.stats.volume);
  ok(Math.abs(v - meshVolume) / meshVolume <= 0.001, 'the script\'s steps rebuild to ' + v.toFixed(1) + ' mm3, the mesh ' + meshVolume.toFixed(1));
  await shot('meshsolid-as-part');
  mr = await openMesh('wavy.stl', 'model/stl', stlZ(wavyBlock()));
  console.log('  ' + mr.lines.join('\n  '));
  ok(mr.kind === 'import' && !!mr.step, 'free-form: one body with a STEP (' + mr.step + ')');
  const s2 = await take('step'), c2 = await take('script');
  ok(/ISO-10303-21/.test(s2.text) && (c2.text.match(/^import /gm) || []).length === 1 && /One import line/.test(c2.text), 'free-form: STEP, and a script of one import line that says so');
  await page.click('.pc-dialog button[data-key="cancel"]');
  mr = await openMesh('block.ply', 'application/octet-stream', Buffer.from(blockPly));
  ok(mr.kind === 'features', 'the same block from a PLY file: ' + mr.kind);
  await page.click('.pc-dialog button[data-key="cancel"]');
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.join(' | ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.env.PC_EXACT ??= '0';   // the mesh kernel alone, as shipped
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const args = cliArgs();
  if (!process.argv.includes('--out')) args.out = path.join(HERE, '../../tmp/shots/partcraft-scanfit');
  const h = await startHarness(args);
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
