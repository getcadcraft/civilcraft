/* SPDX-License-Identifier: Apache-2.0 */
/**
 * `node bin/test-bimcraft.mjs --instancing` (MW.962): repeated elements kept as one shape and a list of placements. A file of several
 * copies of the sample house (made in memory, each copy moved) is opened both ways: the batches of copies give the same numbers, to the
 * bit, as the merged ones; nothing makes their arrays on open; hide, isolate, bounds and the exploded view's parts agree.
 */
import fs from 'node:fs';
import path from 'node:path';

export async function instancingMode({ APP, ROOT, WebIFC, IfcModel, quiet }) {
  let bad = 0, good = 0;
  const ok = (cond, label) => { if (cond) good++; else bad++; console.log((cond ? '  ok   ' : '  FAIL ') + label); };
  const imp = (f) => import(path.join(APP, f));
  const { instancedBatch } = await imp('ifc-instances.js');
  const V = await imp('ifc-vis.js');
  const src = fs.readFileSync(path.join(ROOT, '../testfiles/samples/Ifc2x3_Duplex_Architecture.ifc'), 'latin1');
  const head = src.slice(0, src.indexOf('DATA;') + 5), data = src.slice(src.indexOf('DATA;') + 5, src.lastIndexOf('ENDSEC;'));
  let body = '';
  for (let k = 0; k < 5; k++) body += data.replace(/#(\d+)/g, (m, n) => '#' + (Number(n) + k * 40000));
  const bytes = new TextEncoder().encode(head + '\n' + body + 'ENDSEC;\nEND-ISO-10303-21;\n');
  const open = async (setting) => {
    globalThis.ccIfcInstancing = setting;
    const ifc = await IfcModel.create(WebIFC);
    const made = instancedBatch.made;
    const model = await ifc.load(bytes.slice());
    return { model, made: instancedBatch.made - made };
  };
  console.log('== five copies of the sample house, merged and as copies');
  const plain = await open(false);
  const inst = await open({ minSaved: 0, minCount: 4, minGroup: 0 });
  const dflt = await open(undefined);
  delete globalThis.ccIfcInstancing;
  const copies = inst.model.batches.filter((b) => b.inst);
  ok(plain.model.batches.every((b) => !b.inst), 'turned off: every batch is merged (' + plain.model.batches.length + ')');
  ok(copies.length > 0, copies.length + ' batches of copies beside ' + (inst.model.batches.length - copies.length) + ' merged ones');
  ok(dflt.model.batches.every((b) => !b.inst), 'default limits: a small model is built as before (' + dflt.model.triangles + ' triangles)');
  ok(inst.made === 0, 'opening made none of the arrays of the copies (' + inst.made + ')');
  ok(inst.model.triangles === plain.model.triangles && inst.model.elements === plain.model.elements, 'same elements and triangles: ' + inst.model.elements + ', ' + inst.model.triangles);
  const placements = copies.reduce((n, b) => n + b.inst.n, 0), shapes = new Set(copies.flatMap((b) => b.inst.shapes));
  ok(shapes.size * 4 <= placements, shapes.size + ' shapes for ' + placements + ' placements');
  const bytesOf = (ms) => ms.reduce((n, b) => n + (b.inst ? b.inst.m.byteLength + b.inst.ids.byteLength + b.inst.shape.byteLength : b.positions.byteLength + b.normals.byteLength + b.indices.byteLength + b.triIds.byteLength), 0);
  const kept = bytesOf(inst.model.batches) + [...shapes].reduce((n, s) => n + s.pos.byteLength + s.nrm.byteLength + s.idx.byteLength, 0), was = bytesOf(plain.model.batches);
  ok(kept < was * 0.67, 'geometry kept: ' + (kept / 1048576).toFixed(1) + ' MB instead of ' + (was / 1048576).toFixed(1) + ' MB');

  // per element: the same vertices, normals and triangles, to the bit
  const perElement = (batches) => {
    const out = new Map();
    for (const b of batches) {
      const E = b.elems, P = b.positions, N = b.normals, I = b.indices;
      for (let r = 0; r < E.ids.length; r++) {
        const tris = [];
        for (let t = E.t0[r]; t < E.t0[r] + E.tn[r]; t++) { const c = []; for (let k = 0; k < 3; k++) { const v = I[t * 3 + k] * 3; c.push(P[v], P[v + 1], P[v + 2], N[v], N[v + 1], N[v + 2]); } tris.push(c.join()); }
        const key = E.ids[r] + '|' + b.color.join() + '|' + b.storey;
        out.set(key, [...(out.get(key) || []), ...tris].sort());
      }
    }
    return out;
  };
  const a = perElement(plain.model.batches), b = perElement(inst.model.batches);
  let differ = 0;
  for (const [k, v] of a) if (!b.has(k) || b.get(k).join(';') !== v.join(';')) differ++;
  ok(a.size === b.size && differ === 0, a.size + ' element pieces: positions and normals identical (' + differ + ' differ)');
  ok(inst.model.batches.every((x) => x.triIds.length === x.indices.length / 3 && (x.triCount === undefined || x.triCount === x.triIds.length)), 'triIds and triCount agree with the indices');

  const keys = [...V.keysOf(copies)].slice(0, 40);
  const bm = V.boundsMapOf(inst.model.batches, keys), bp = V.boundsMapOf(plain.model.batches, keys);
  ok(keys.every((k) => JSON.stringify(bm.get(k)) === JSON.stringify(bp.get(k))), 'bounds of 40 copied elements match');
  ok(JSON.stringify(V.boundsOf(inst.model.batches, keys)) === JSON.stringify(V.boundsOf(plain.model.batches, keys)), 'their common box matches');
  const vis = new V.Visibility();
  vis.hide([keys[0]]);
  const shown = (ms) => ms.reduce((n, x) => n + V.batchIndex(x, vis).nSolid, 0);
  ok(shown(inst.model.batches) === shown(plain.model.batches) && shown(inst.model.batches) < inst.model.triangles, 'hiding one element hides the same triangles');
  const parts = (ms) => { const m = new Map(); for (const x of ms) if (x.part) for (const id of x.elems.ids) m.set(id, x.part); return [...m].sort((p, q) => p[0] - q[0]).join(); };
  ok(parts(inst.model.batches) === parts(plain.model.batches), 'the exploded view\'s roof and outer walls are the same elements');
  if (!quiet) console.log('  (' + good + ' checks)');
  console.log(bad ? bad + ' FAILED' : good + ' passed');
  return bad ? 1 : 0;
}
