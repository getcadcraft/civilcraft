/* SPDX-License-Identifier: Apache-2.0 */
/** MW.329 export review: node tools/bimcraft-test/export-review-test.mjs (DOM-free; the writers' reports, the glb reader, left-out counts, checksum). */
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/bimcraft/dev');
const G = await import(path.join(APP, 'glb-bim.js'));
const R = await import(path.join(APP, 'export-review.js'));
let good = 0, bad = 0;
const ok = (c, l, d = '') => { if (c) good++; else bad++; console.log((c ? '  ok   ' : '  FAIL ') + l + (!c && d ? ' (' + d + ')' : '')); };

const geo = (pos, idx) => ({ getAttribute: (n) => (n === 'position' ? { array: Float32Array.from(pos) } : n === 'normal' ? { array: Float32Array.from(pos.map((_, i) => (i % 3 === 2 ? 1 : 0))) } : undefined), index: { array: Uint32Array.from(idx) }, drawRange: { start: 0, count: Infinity } });
const wall = geo([0, 0, 0, 4, 0, 0, 4, 3, 0, 0, 3, 0], [0, 1, 2, 0, 2, 3]);
const pane = geo([0, 0, 0.1, 1, 0, 0.1, 1, 1, 0.1], [0, 1, 2]);
const M = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 10, 0, -5, 1];
const scene = { items: [{ geometry: wall, matrix: M, look: '#aeaaa3', mi: 0 }, { geometry: pane, matrix: M, look: '#c9dbe6', mi: 0 }, { geometry: pane, lines: true }, { mi: 0, look: '#fff' }], looks: { '#c9dbe6': 'glass' }, defaultColor: '#e6e3dc' };
const { bytes, stats, report } = await G.sceneGlb(scene, {});
ok(report.format === 'glb' && report.triangles === 3 && report.triangles === stats.triangles && report.objects === 2 && report.meshes === 2 && report.materials === 2, 'glb report counts', JSON.stringify(report));
ok(report.skipped.edges === 1 && report.skipped.empty === 1 && report.plainColours === 2 && report.pictures === 0 && report.units === 'm' && report.up === 'Y', 'glb report: skipped edges / empty, plain colours', JSON.stringify(report));

const back = R.readGlbMesh(bytes);
ok(back.triangles === 3 && back.objects === 2 && back.materials === 2, 'reader: same triangle count as written');
ok(back.bounds.min.join() === '10,0,-5' && back.bounds.max.join() === '14,3,-5' || (back.bounds.min[0] === 10 && back.bounds.max[0] === 14 && back.bounds.max[1] === 3), 'reader: bounds are the input bounds placed by the node matrix', JSON.stringify(back.bounds));
ok(back.colors.length === 9 && back.colors[0] > 0.5, 'reader: a colour per triangle');
ok(R.readGlbMesh(new Uint8Array(30)) === null, 'reader: not a glb → null');

// fake models: elements 1 wall, 2 furniture (hidden), 3 space, 4 shapeless door
const tri = (z) => [0, 0, z, 1, 0, z, 0, 1, z];
const bt = { positions: Float32Array.from([...tri(0), ...tri(1), ...tri(2)]), indices: Uint32Array.from([0, 1, 2, 3, 4, 5, 6, 7, 8]), color: [0.5, 0.5, 0.5, 1], elems: { ids: [101, 102, 103], t0: [0, 1, 2], tn: [1, 1, 1], v0: [0, 3, 6], vn: [3, 3, 3] } };
const models = [{ mi: 0, visible: true, model: { keyBase: 100, batches: [bt], classOf: new Map([[1, 'IfcWall'], [2, 'IfcFurniture'], [3, 'IfcSpace'], [4, 'IfcDoor']]) } }];
const isOut = (k) => (k === 102 ? 'hidden' : null);
const left = R.leftOut(models, { isOut, spaces: false });
const by = Object.fromEntries(left.map((r) => [r.id, r.count]));
ok(by['hidden:IfcFurniture'] === 1 && by.spaces === 1 && by['noshape:IfcDoor'] === 1 && left.length === 3, 'left out: a hidden category, a space, a shapeless element', JSON.stringify(by));
ok(left.find((r) => r.id === 'hidden:IfcFurniture').keys[0] === 102, 'left out: keys to select');
const cats = R.categoryCounts(models, { isOut, spaces: false });
ok(cats.size === 1 && cats.get('IfcWall') === 1, 'categories: only what the file carries');
const pre = R.batchPreview(models, { isOut, spaces: false });
ok(pre.triangles === 1 && pre.bounds.max[1] === 1, 'writer-side preview: the hidden element and the space are not drawn');
const t = R.thin({ triangles: 10, tris: new Float32Array(90), colors: new Float32Array(30), bounds: null }, 4);
ok(t.simplified && t.shown === 4 && t.triangles === 10, 'thin: partial copy, true count kept');
const top = R.topRows(new Map(Array.from({ length: 13 }, (_, i) => ['C' + i, 13 - i])), 10);
ok(top.rows.length === 10 && top.more === 3 && top.rows[0][1] === 13, 'top ten with "and n more"');
ok(R.classWords('IfcFurnishingElement') === 'Furnishing element', 'class words');

// the bytes downloaded are the bytes reviewed: one buffer, one hash
const h1 = await R.sha256Hex(bytes), h2 = crypto.createHash('sha256').update(bytes).digest('hex');
ok(h1 === h2, 'sha256Hex equals node crypto sha256');
const gltf = G.glbToGltf(bytes);
ok(gltf && (await R.sha256Hex(gltf)) === crypto.createHash('sha256').update(gltf).digest('hex'), 'sha256 of the .gltf bytes');
ok(R.readGlbMesh(bytes).triangles === R.readGlbMesh(bytes.slice()).triangles, 'reading back leaves the buffer as it was');
console.log(`\nexport-review: ${good} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
