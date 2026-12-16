#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * bake-maps.mjs — MW.596 lane 2: mesh/bake-maps.js (a flat plane baked from a ramp, a groove and a painted bump: normals,
 * occlusion, color, margin, cancel, the second UV set), and the maps kept on a mesh and written to glTF.
 *   node tools/modelcraft-test/bake-maps.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export async function run({ ok, section, APP }) {
  section('bake maps (MW.596)');
  const { Mesh } = await import(path.join(APP, 'mesh.js'));
  const B = await import(path.join(APP, 'mesh/bake-maps.js'));
  /** A plane over [x0, x1] × [0, 1], uv = (x, y) on `layer` (the u range as given by `u`). */
  const plane = (x0 = 0, x1 = 1, layer = 'uv', ur = [0, 1]) => {
    const m = new Mesh();
    const vs = [m.addVertex(x0, 0, 0), m.addVertex(x1, 0, 0), m.addVertex(x1, 1, 0), m.addVertex(x0, 1, 0)];
    const f = m.addFace(vs);
    m.addAttr(layer, 'corner', 2);
    const a = m.attrArray(layer), hs = m.faceCorners(f, []);
    const uv = [[ur[0], 0], [ur[1], 0], [ur[1], 1], [ur[0], 1]];
    hs.forEach((h, i) => { a[h * 2] = uv[i][0]; a[h * 2 + 1] = uv[i][1]; });
    return m;
  };
  /** A grid over the unit square, z = fz(x, y). */
  const grid = (n, fz) => {
    const m = new Mesh();
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) m.addVertex(i / n, j / n, fz(i / n, j / n));
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) m.addFace([j * (n + 1) + i, j * (n + 1) + i + 1, (j + 1) * (n + 1) + i + 1, (j + 1) * (n + 1) + i]);
    return m;
  };
  const px = (img, size, x, y) => { const i = (y * size + x) * 4; return [img[i], img[i + 1], img[i + 2]]; };
  const S = 64;

  // a ramp z = 0.1 x: the tangent-space normal is (-0.0995, 0, 0.995), whatever the plane's own turn
  const ramp = await B.bakeMaps(plane(), grid(20, (x) => 0.1 * x), { size: S, margin: 0, rays: 4 });
  const c = px(ramp.normal, S, 32, 32), want = [(-0.0995 * 0.5 + 0.5) * 255, 127.5, (0.995 * 0.5 + 0.5) * 255];
  ok(c.every((v, i) => Math.abs(v - want[i]) < 2.5), 'ramp: tangent-space normal as expected', JSON.stringify(c) + ' want ' + want.map(Math.round));
  ok(ramp.hits === ramp.texels && ramp.texels === S * S, 'every texel of a full plane is covered and hit', ramp.hits + '/' + ramp.texels);
  // a flat plane over a flat plane: the flat normal and open sky
  const flat = await B.bakeMaps(plane(), grid(4, () => 0), { size: S, margin: 0, rays: 8 });
  ok(px(flat.normal, S, 10, 10).every((v, i) => Math.abs(v - [127.5, 127.5, 255][i]) < 1.5), 'flat over flat: (0, 0, 1)');
  ok(px(flat.ao, S, 10, 10)[0] === 255, 'flat over flat: no occlusion');
  // a V groove, 0.3 deep per half: the crease is darker than the shoulders
  const groove = await B.bakeMaps(plane(), grid(40, (x) => 1.5 * Math.abs(x - 0.5)), { size: S, margin: 0, rays: 32, aoDist: 0.5, reach: 0.4 });
  const mid = px(groove.ao, S, 32, 32)[0], side = px(groove.ao, S, 54, 32)[0];
  ok(mid < side - 20, 'AO is darker in the crease than on the shoulder', mid + ' vs ' + side);
  // the same bake twice gives the same bytes
  const again = await B.bakeMaps(plane(), grid(40, (x) => 1.5 * Math.abs(x - 0.5)), { size: S, margin: 0, rays: 32, aoDist: 0.5, reach: 0.4 });
  ok(Buffer.compare(Buffer.from(again.ao), Buffer.from(groove.ao)) === 0, 'a bake is repeatable');
  // 0.15 MW.633: the same bake as a pool job (bake-job.js: pack on the page, bakeCore in the worker), with progress, and Stop
  const J = await import(path.join(APP, 'mesh/bake-job.js'));
  const pk = B.bakePack(plane(), grid(40, (x) => 1.5 * Math.abs(x - 0.5)), { layer: 'uv' });
  ok(pk.transfer.length === 7 && pk.transfer.every((b) => b instanceof ArrayBuffer), 'bakePack: seven buffers to hand to a worker');
  const marks = []; let polls = 0;
  const viaJob = await J.bakeJob({ high: pk.high, low: pk.low, size: S, margin: 0, rays: 32, aoDist: 0.5, reach: 0.4, maps: { normal: true, ao: true, color: true } }, { progress: (f) => marks.push(f), cancelled: () => { polls++; return false; } });
  ok(Buffer.compare(Buffer.from(viaJob.ao), Buffer.from(groove.ao)) === 0 && Buffer.compare(Buffer.from(viaJob.normal), Buffer.from(groove.normal)) === 0, 'the pool job gives the same pictures as bakeMaps');
  ok(marks.length > 0 && marks[marks.length - 1] === 1 && marks.every((f, i) => i === 0 || f >= marks[i - 1]), 'the job reports progress, ending at 1', marks.length + ' reports');
  const pk2 = B.bakePack(plane(), grid(40, (x) => 1.5 * Math.abs(x - 0.5)), { layer: 'uv' });
  let seen = 0;
  const stopped = await J.bakeJob({ high: pk2.high, low: pk2.low, size: 128, margin: 4, rays: 32, aoDist: 0.5, reach: 0.4 }, { progress: () => {}, cancelled: () => ++seen > 1 });
  ok(stopped.cancelled === true, 'Stop (ctx.cancelled) ends the job with what was done', 'polled ' + seen);
  // color: the high plane has two painted halves
  const hi = grid(8, () => 0.01);
  for (let f = 0; f < hi.nf; f++) { const c0 = hi.faceCenter(f); hi.fMat[f] = hi.paintIndex(c0[0] < 0.5 ? '#ff0000' : '#0000ff'); }
  const col = await B.bakeMaps(plane(), hi, { size: S, margin: 0, rays: 1 });
  ok(px(col.color, S, 8, 30)[0] > 240 && px(col.color, S, 8, 30)[2] < 15 && px(col.color, S, 56, 30)[2] > 240, 'color: the painted halves arrive where they are');
  // margin: a plane over the left half of the picture; the empty right half is filled 8 texels out, no further
  const half = await B.bakeMaps(plane(0, 0.5, 'uv', [0, 0.5]), grid(8, () => 0.01), { size: S, margin: 8, rays: 1, maps: { color: true, normal: true, ao: false } });
  const edge = S / 2;   // first empty column
  ok(half.covered[30 * S + edge - 1] === 1 && half.covered[30 * S + edge] === 0, 'covered texels stop at the plane\'s edge');
  ok(half.filled[30 * S + edge + 7] === 1 && half.filled[30 * S + edge + 8] === 0, 'margin: filled 8 texels out, not 9');
  ok(px(half.normal, S, edge + 5, 30).every((v, i) => v === px(half.normal, S, edge - 1, 30)[i]), 'margin: copies the edge texel');
  const none = await B.bakeMaps(plane(0, 0.5, 'uv', [0, 0.5]), grid(8, () => 0.01), { size: S, margin: 0, rays: 1, maps: { color: false, normal: true, ao: false } });
  ok(none.filled[30 * S + edge] === 0, 'margin 0: nothing filled');
  // the second set is used when asked for
  const two = plane(0, 1, 'uv'); two.addAttr('uv.1', 'corner', 2);
  const a1 = two.attrArray('uv.1'), hs = two.faceCorners(0, []);
  const q = [[0, 0], [0.5, 0], [0.5, 0.5], [0, 0.5]]; hs.forEach((h, i) => { a1[h * 2] = q[i][0]; a1[h * 2 + 1] = q[i][1]; });
  const second = await B.bakeMaps(two, grid(8, () => 0.01), { size: S, margin: 0, rays: 1, layer: 'uv.1' });
  ok(second.texels === (S / 2) * (S / 2), 'the second UV set is the one baked into', String(second.texels));
  // cancel and errors
  const sig = { cancelled: true };
  const cut = await B.bakeMaps(plane(), grid(4, () => 0.01), { size: 32, margin: 2, rays: 1, signal: sig }).catch((e) => e);
  ok(cut && !(cut instanceof Error) && cut.cancelled === true, 'cancel returns what was done', String(cut));
  const bare = plane(); bare.removeAttr('uv');
  ok(B.bakeError(bare, grid(2, () => 0)) === 'no-uv' && B.bakeError(plane(), grid(2, () => 0)) === null && B.bakeError(plane(), null) === 'same', 'why a bake can not start');
  // the maps kept on the mesh: in the file form, in undo, in glTF, and read back from glTF
  const M = await import(path.join(APP, 'model.js'));
  const { exportGltf } = await import(path.join(APP, 'io/gltf-write.js'));
  const { readGltf } = await import(path.join(APP, 'io/gltf-read.js'));
  const { importGltfScene } = await import(path.join(APP, 'io/gltf-import.js'));
  const png = (c) => Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64').toString('base64') + (c ? '' : '');
  const model = new M.Model();
  const lowMesh = plane();
  const ids = {};
  model.change('make', (mm) => {
    ids.n = mm.addImage({ name: 'n', mime: 'image/png', data: png(1) });
    const d = mm.newMeshDef(lowMesh, 'Low');
    mm.place(mm.root, d.id, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
    ids.def = d.id;
  });
  model.meshEdit(ids.def, 'maps', (m, d) => { d.maps = { normal: ids.n, occlusion: ids.n }; });
  ok(!!model.defs.get(ids.def).maps, 'the maps are on the mesh');
  ok(model.imagesJSON().some((i) => i.id === ids.n), 'the pictures of maps are kept in the file');
  model.undo();
  ok(!model.defs.get(ids.def).maps, 'undo takes the maps away');
  model.redo();
  ok(model.defs.get(ids.def).maps?.normal === ids.n, 'redo brings them back');
  const out = exportGltf(model);
  const j = JSON.parse(Buffer.from(out.bytes.subarray(20, 20 + new DataView(out.bytes.buffer, out.bytes.byteOffset).getUint32(12, true))).toString().trim());
  const mat = j.materials.find((x) => x.normalTexture);
  ok(mat && mat.occlusionTexture && j.textures.length >= 1 && j.images.length >= 1, 'glTF writes normalTexture and occlusionTexture', JSON.stringify(j.materials));
  const scene = await readGltf(out.bytes);
  const m2 = new M.Model();
  const got = m2.change('imp', (mm) => importGltfScene(mm, scene, 'back'));
  const back = [...m2.defs.values()].find((d) => d.mesh && d.maps);
  ok(back && back.maps.normal && back.maps.occlusion && m2.images.has(back.maps.normal), 'opened again: the maps are on the mesh');
  void got;
  const text = JSON.stringify(M.defToJSON(model.defs.get(ids.def)));
  ok(JSON.parse(text).maps?.normal === ids.n, 'the file form carries the maps');
  const progress = []; await B.bakeMaps(plane(), grid(4, () => 0), { size: 32, margin: 2, rays: 1, progress: (f) => progress.push(f) });
  ok(progress.length && progress.at(-1) === 1 && progress.every((v, i) => !i || v >= progress[i - 1]), 'progress rises to 1');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/modelcraft/dev');
  (await import(path.join(APP, 'i18n.js'))).init({ locale: 'en', strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
  let pass = 0, fail = 0;
  const ok = (c, what, d) => { if (c) pass++; else { fail++; console.log('  FAIL ' + what + (d ? ' — ' + d : '')); } };
  await run({ ok, section: (s) => console.log(s), APP });
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
}
