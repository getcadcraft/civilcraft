#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test.mjs — cc-acis (lib/acis, 0.7 D7.25, docs/ACIS-READER.md § 7).
 *
 *   node tools/acis/test.mjs [--no-fuzz] [--verbose]
 *
 * 1. hand-made solids (fixtures.mjs) as SAT and SAB in ACIS 400, 700 and 21500: volume / area against the known value,
 *    closed or not, SAT = SAB; what is not drawn is counted, never guessed
 * 2. the published dice.sat (refs/acis, outside the repo; skipped when absent): closed, volume against the analytic die
 * 3. the corpus' AutoCAD solids (testfiles/dwg-corpus, testfiles/dwg-samples; outside git, skipped when absent), read
 *    through lib/dwg: the same solid gives the same volume in every DWG version
 * 4. the ODA File Converter's re-saves of the hand-made solids (testfiles/acis/oda, made by oda-fixture.sh): DWG every
 *    version, DXF with SAT groups (≤ 2010) and ACDSDATA (2013+)
 * 5. DXF helpers (caret escapes, ACDSDATA records), messages
 * 6. truncation fuzz in a worker: every cut of the small samples, 300 cuts and 300 byte flips of each bigger one —
 *    never a throw or a hang, only finite numbers, a cut file never draws outside the whole solid's box
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const HOME = path.resolve(ROOT, '..');
const LIB = path.join(ROOT, 'lib/acis/index.js');

if (!isMainThread) {
  // the fuzz worker: workerData = { samples: [{ name, bytes, box }], seed }
  const A = await import(LIB);
  let rnd = workerData.seed;
  const rand = () => { rnd = (rnd * 1103515245 + 12345) % 2147483648; return rnd / 2147483648; };
  const res = { runs: 0, throws: [], badNumbers: 0, outside: 0, slow: 0, maxMs: 0 };
  const run = (name, data, box, kind) => {
    const t0 = performance.now();
    let r;
    try { r = A.readAcis(data); } catch (e) { res.throws.push(name + ' ' + kind + ': ' + (e?.message || e)); return; }
    const ms = performance.now() - t0;
    res.maxMs = Math.max(res.maxMs, ms);
    if (ms > 3000) res.slow++;
    res.runs++;
    for (const b of r.bodies) {
      for (const x of b.positions) if (!Number.isFinite(x)) { res.badNumbers++; break; }
      if (kind === 'cut' && box) {
        const pad = Math.max(1e-6, (box[3] - box[0] + box[4] - box[1] + box[5] - box[2]) * 0.01);
        for (let i = 0; i < b.positions.length; i += 3) for (let k = 0; k < 3; k++) {
          const v = b.positions[i + k];
          if (v < box[k] - pad || v > box[k + 3] + pad) { res.outside++; i = Infinity; break; }
        }
      }
    }
  };
  for (const s of workerData.samples) {
    const b = s.bytes;
    const cuts = b.length <= 2500 ? Array.from({ length: b.length }, (_, i) => i) : Array.from({ length: 300 }, () => Math.floor(rand() * b.length));
    for (const n of cuts) run(s.name, b.subarray(0, n), s.box, 'cut');
    for (let k = 0; k < 300; k++) {
      const c = b.slice();
      const flips = 1 + Math.floor(rand() * 4);
      for (let j = 0; j < flips; j++) c[Math.floor(rand() * c.length)] = Math.floor(rand() * 256);
      run(s.name, c, null, 'flip');
    }
  }
  parentPort.postMessage(res);
} else {
  const args = process.argv.slice(2);
  const verbose = args.includes('--verbose');
  let pass = 0, fail = 0;
  const ok = (cond, what) => { if (cond) { pass++; if (verbose) console.log('  ok ' + what); } else { fail++; console.log('  FAIL ' + what); } };
  const near = (got, want, rel) => Number.isFinite(got) && Math.abs(got - want) <= Math.abs(want) * rel;
  const section = (s) => console.log('§ ' + s);
  const A = await import(LIB);
  const { readAcis, notDrawnText, acisFromDxf, acisFromDxfDataStorage, msg } = A;
  const F = await import('./fixtures.mjs');
  const fuzzSamples = [];

  // ---- 1. hand-made solids
  section('hand-made solids (SAT and SAB, ACIS 400 / 700 / 21500)');
  // tessellation: circles at 7.5°, so a curved solid comes out a little small (chords); 1.5 % covers the torus
  const TOL = { box: 1e-9, region: 1e-9, boxWithHole: 0.005, splinePatch: 0.005 };
  for (const v of [400, 700, 21500]) {
    for (const [name, make] of Object.entries(F.SOLIDS)) {
      const s = make(v);
      const sat = readAcis(s.b.sat()), sab = readAcis(s.b.sab());
      const want = s.volume ?? s.area;
      for (const [fmt, r] of [['sat', sat], ['sab', sab]]) {
        const b = r.bodies[0];
        const got = s.volume !== undefined ? b?.volume : b?.area;
        ok(r.ok && r.notDrawn.length === 0 && r.drawn === r.faces, `${name} ${fmt} ${v}: every face drawn (${r.drawn}/${r.faces}${r.notDrawn.length ? '; ' + notDrawnText(r.notDrawn) : ''})`);
        ok(!!b && b.closed === s.closed, `${name} ${fmt} ${v}: ${s.closed ? 'closed' : 'open'}`);
        ok(near(got, want, TOL[name] ?? 0.015), `${name} ${fmt} ${v}: ${s.volume !== undefined ? 'volume' : 'area'} ${got?.toFixed?.(4)} ≈ ${want.toFixed(4)}`);
      }
      ok(sat.bodies[0] && sab.bodies[0] && sat.bodies[0].triangles.length === sab.bodies[0].triangles.length, `${name} ${v}: SAT and SAB give the same triangles`);
      if (v === 700) {
        const b = sat.bodies[0];
        fuzzSamples.push({ name: name + '.sat', bytes: Buffer.from(s.b.sat(), 'latin1'), box: b?.box }, { name: name + '.sab', bytes: s.b.sab(), box: b?.box });
      }
    }
  }
  // a transform (p' = s · (p · M) + t, docs § 4): the [SAT] example's cylinder rotation, scaled by 2
  {
    const s = F.frustum(5, 5, -10, 10, 700);
    const sat = s.sat().replace('body $-1 -1 $-1 $1 $-1 $-1 #', 'body $-1 -1 $-1 $1 $-1 $' + s.recs.length + ' #').replace('End-of-ACIS-data', 'transform $-1 -1 1 0 0 0 0 -1 0 1 0 0 10 0 2 rotate no_reflect no_shear #\nEnd-of-ACIS-data');
    const r = readAcis(sat), b = r.bodies[0];
    ok(b && near(b.volume, Math.PI * 25 * 20 * 8, 0.015) && near(b.box[1], -10, 1e-9) && near(b.box[4], 30, 1e-9), `transform: rows as images of x y z, then scale, then translation (y ${b?.box[1].toFixed(3)}…${b?.box[4].toFixed(3)}, volume ${b?.volume?.toFixed(1)})`);
  }
  // what is not drawn is counted, never guessed
  {
    const s = F.box(0, 0, 0, 4, 3, 2, 700).sat();
    const lines = s.split('\n');
    const pl = lines.findIndex((l) => l.startsWith('plane-surface'));
    const other = [...lines]; other[pl] = 'meshsurf-surface $-1 -1 $-1 #';
    const r1 = readAcis(other.join('\n'));
    ok(r1.drawn === 5 && r1.notDrawn.some((x) => x.reason === 'surface' && x.what === 'meshsurf-surface' && x.n === 1) && r1.bodies[0] && !r1.bodies[0].closed, 'an unknown surface: its face is listed, the other five drawn, the solid open');
    const off = [...lines]; off[pl] = off[pl].replace(/plane-surface \$-1 -1 \$-1 (\S+) (\S+) (\S+)/, (m, x, y, z) => `plane-surface $-1 -1 $-1 ${x} ${y} ${+z + 0.5}`);
    const r2 = readAcis(off.join('\n'));
    ok(r2.notDrawn.some((x) => x.reason === 'off_surface' && x.what === 'plane-surface'), 'a face whose edges are off its plane: listed "off_surface", not drawn on a wrong plane');
    const spl = readAcis(F.box(0, 0, 0, 4, 3, 2, 700).sat().replace(/plane-surface \$-1 -1 \$-1 [^#]*#/, 'spline-surface $-1 -1 $-1 forward { sweepsur 3 nubs 1 } I I I I #'));
    ok(spl.notDrawn.some((x) => x.reason === 'surface' && x.what === 'spline-surface (sweepsur)'), 'a spline surface of another kind: listed with its kind (' + notDrawnText(spl.notDrawn) + ')');
    ok(/1 faces on meshsurf-surface/.test(notDrawnText(r1.notDrawn)) && msg('ccacis.not_drawn', { list: 'x' }).startsWith('Not drawn yet'), 'the report words');
  }
  // the warped box: a closed solid whose top is a bilinear exactsur patch (our reading of the spline layout, § 4)
  {
    const r = readAcis(F.warpedBox(700).sat());
    ok(r.bodies[0]?.closed && near(r.bodies[0].volume, 300, 0.001), `exactsur bilinear top: closed, volume ${r.bodies[0]?.volume?.toFixed(4)} ≈ 300`);
  }

  // ---- 1b. quality (MW.88): Normal = the counts before it existed; coarse < normal < fine; sag, edge, closed, limit, estimate
  section('mesh quality (coarse / normal / fine / custom)');
  {
    const TODAY = {"box":[12],"cylinder":[910],"frustum":[656],"cone":[808],"sphere":[2350],"hemisphere":[1396],"torus":[4798],"boxWithHole":[734],"splinePatch":[574],"region":[8]};
    const { estimateAcis } = A;
    const tris = (name, q, opts = {}) => readAcis(F.SOLIDS[name](700).b.sat(), { quality: q, ...opts });
    for (const [name, want] of Object.entries(TODAY)) {
      const n = tris(name, 'normal');
      ok(n.bodies.map((b) => b.triangles.length / 3).join() === want.join(), `${name}: Normal gives today's ${want.join()} triangles`);
      ok(readAcis(F.SOLIDS[name](700).b.sat()).triangles === want[0], `${name}: no quality given = Normal`);
    }
    for (const name of ['cylinder', 'frustum', 'cone', 'sphere', 'hemisphere', 'torus', 'boxWithHole', 'splinePatch']) {
      const c = tris(name, 'coarse').triangles, nn = tris(name, 'normal').triangles, f = tris(name, 'fine').triangles;
      ok(c < nn && nn < f, `${name}: coarse ${c} < normal ${nn} < fine ${f}`);
      for (const q of ['coarse', 'normal', 'fine', { angle: 5 }, { angle: 90, sag: 0.01 }, { angle: 90, maxEdge: 1 }, { angle: 20, sag: 0.05, maxEdge: 2 }]) {
        const r = tris(name, q);
        if (F.SOLIDS[name](700).closed) ok(r.bodies[0]?.closed && r.drawn === r.faces, `${name} ${JSON.stringify(q)}: closed, every face drawn`);
      }
    }
    for (const name of ['box', 'region']) {
      const a = ['coarse', 'normal', 'fine', { sag: 0.001 }, { maxEdge: 0.2 }].map((q) => tris(name, q).triangles);
      ok(new Set(a).size === 1, `${name}: flat faces, the same ${a[0]} triangles at every setting`);
    }
    // sag honoured: the largest distance of facet points (corners, edge middles, middles) from the true surface
    const distTo = {
      cylinder: (p) => Math.abs(Math.hypot(p[0], p[1]) - 5),
      sphere: (p) => Math.abs(Math.hypot(p[0], p[1], p[2]) - 3),
      torus: (p) => Math.abs(Math.hypot(Math.hypot(p[0], p[1]) - 5, p[2]) - 1.5),
    };
    const worst = (b, f, skipFlat) => {
      let w = 0;
      const P = (i) => [b.positions[3 * i], b.positions[3 * i + 1], b.positions[3 * i + 2]];
      for (let t = 0; t < b.triangles.length; t += 3) {
        if (skipFlat && b.faces[b.faceOf[t / 3]].planar) continue;
        const v = [P(b.triangles[t]), P(b.triangles[t + 1]), P(b.triangles[t + 2])];
        for (const [i, j] of [[0, 1], [1, 2], [2, 0]]) w = Math.max(w, f(v[i].map((x, k) => (x + v[j][k]) / 2)));
        w = Math.max(w, f(v[0].map((x, k) => (x + v[1][k] + v[2][k]) / 3)));
      }
      return w;
    };
    for (const sag of [0.1, 0.02, 0.005]) for (const name of ['cylinder', 'sphere', 'torus']) {
      const b = tris(name, { angle: 90, sag }).bodies[0];
      const w = worst(b, distTo[name], true);
      ok(w <= sag * 1.02, `${name}: sag ${sag} honoured (largest distance ${w.toFixed(5)})`);
    }
    // the same body got finer with a smaller sag, and a longest edge shortens the longest facet edge
    ok(tris('torus', { angle: 90, sag: 0.005 }).triangles > tris('torus', { angle: 90, sag: 0.1 }).triangles, 'torus: a smaller sag gives more triangles');
    const longest = (b) => { let w = 0; for (let t = 0; t < b.triangles.length; t += 3) if (!b.faces[b.faceOf[t / 3]].planar) for (const [i, j] of [[0, 1], [1, 2], [2, 0]]) { const a = b.triangles[t + i], c = b.triangles[t + j]; w = Math.max(w, Math.hypot(b.positions[3 * a] - b.positions[3 * c], b.positions[3 * a + 1] - b.positions[3 * c + 1], b.positions[3 * a + 2] - b.positions[3 * c + 2])); } return w; };
    for (const [name, me] of [['sphere', 0.8], ['torus', 1], ['cylinder', 1]]) {
      const b = tris(name, { angle: 90, maxEdge: me }).bodies[0];
      const w = longest(b);
      ok(w <= me * 1.02, `${name}: longest facet edge ${me} honoured on the curved faces (${w.toFixed(3)})`);
    }
    // a small round (the torus tube) gets few facets under a sag limit, many under an angle limit
    ok(tris('torus', { angle: 90, sag: 0.1 }).triangles < tris('torus', { angle: 5 }).triangles / 2, 'a sag limit asks fewer facets of a small round than an angle limit');
    // the triangle limit: stepped down, nothing dropped
    {
      const fine = tris('torus', 'fine').triangles, lim = tris('torus', 'fine', { maxTriangles: 8000 });
      ok(lim.limited === true && lim.used.name !== 'fine' && lim.triangles <= 8000 && lim.drawn === lim.faces && lim.bodies[0].closed && lim.triangles < fine, `limit: fine stepped down to ${lim.used?.name} (${lim.triangles} ≤ 8000), nothing missing, closed`);
      const cu = tris('sphere', { angle: 1 }, { maxTriangles: 5000 });
      ok(cu.limited && cu.used.name === 'custom' && cu.used.angle > 1 && cu.triangles <= 5000 && cu.drawn === cu.faces, `limit: custom 1° stepped up to ${cu.used?.angle}° (${cu.triangles} ≤ 5000)`);
      ok(tris('torus', 'normal').limited === false && tris('torus', 'normal').used.name === 'normal', 'limit: not reached → limited false, used = asked');
    }
    // estimate within 20 % of the real count
    for (const name of ['cylinder', 'frustum', 'cone', 'sphere', 'hemisphere', 'torus', 'boxWithHole', 'splinePatch']) {
      for (const q of ['coarse', 'normal', 'fine', { angle: 5 }, { angle: 90, sag: 0.01 }]) {
        const sat = F.SOLIDS[name](700).b.sat(), real = readAcis(sat, { quality: q }).triangles, est = estimateAcis(sat, q);
        ok(Math.abs(est - real) <= real * 0.2, `${name} ${JSON.stringify(q)}: estimate ${est} within 20% of ${real}`);
      }
    }
  }

  // ---- 2. dice.sat
  section('dice.sat (ACIS 7.0, published with the SAT format description)');
  const dicePath = path.join(HOME, 'refs/acis/dice.sat');
  if (!fs.existsSync(dicePath)) console.log('  skipped: ' + dicePath + ' not here');
  else {
    const bytes = fs.readFileSync(dicePath);
    const r = readAcis(new Uint8Array(bytes));
    const b = r.bodies[0];
    // a 100 mm die with 5 mm round edges, 21 pits r 20 mm × 5 mm deep, saved in inches (transform scale 1/25.4)
    const cube = 90 ** 3 + 6 * 90 * 90 * 5 + 3 * Math.PI * 25 * 90 + (4 / 3) * Math.PI * 125, pit = (Math.PI * 25 * (60 - 5)) / 3;
    const want = (cube - 21 * pit) / 25.4 ** 3;
    ok(r.ok && r.drawn === 47 && r.faces === 47, `dice: every face drawn (${r.drawn}/${r.faces})`);
    ok(b?.closed, 'dice: closed');
    ok(near(b?.volume, want, 0.002), `dice: volume ${b?.volume?.toFixed(4)} in³ ≈ ${want.toFixed(4)}`);
    fuzzSamples.push({ name: 'dice.sat', bytes: new Uint8Array(bytes), box: b?.box });
  }

  // ---- 3. the corpus through lib/dwg
  section('corpus solids through lib/dwg (AutoCAD and the ODA File Converter)');
  const { readDwg } = await import(path.join(ROOT, 'lib/dwg/read.js'));
  const solidsOf = (file) => { const m = readDwg(new Uint8Array(fs.readFileSync(file))); return m.blocks.flatMap((b) => b.entities || []).filter((e) => ['3DSOLID', 'REGION', 'BODY'].includes(e.type)); };
  const corpusFiles = [];
  for (const d of [path.join(HOME, 'testfiles/dwg-samples'), path.join(HOME, 'testfiles/dwg-corpus/orig')]) if (fs.existsSync(d)) for (const f of fs.readdirSync(d)) if (/^example[_-]20\d\d\.dwg$/i.test(f)) corpusFiles.push(path.join(d, f));
  if (!corpusFiles.length) console.log('  skipped: no corpus');
  const seen = new Map();
  for (const f of corpusFiles) {
    const sol = solidsOf(f);
    const vols = [];
    for (const e of sol) {
      const r = readAcis(e.acis);
      ok(r.ok && r.notDrawn.length === 0, `${path.basename(f)} ${e.type} (${e.acis?.format} ${r.version}): drawn${r.notDrawn.length ? ' — ' + notDrawnText(r.notDrawn) : ''}`);
      const b = r.bodies[0];
      vols.push(e.type === '3DSOLID' ? (b?.closed ? b.volume.toFixed(4) : 'open') : b?.area.toFixed(4));
      if (fuzzSamples.length < 40 && e.acis?.format === 'sab' && /2018/.test(f)) fuzzSamples.push({ name: path.basename(f) + ' ' + e.type, bytes: A.b64ToBytes(e.acis.data), box: b?.box });
    }
    seen.set(f, vols.sort().join(' '));
  }
  if (seen.size) ok(new Set(seen.values()).size === 1, `every version holds the same solids: ${[...new Set(seen.values())][0]}`);
  // A client's drawing, outside git: its path comes from ACIS_CLIENT_DWG, never written here (the public repos' secret scan refuses client names; 0.14 step 8a).
  const clientDwg = process.env.ACIS_CLIENT_DWG || '';
  if (clientDwg && fs.existsSync(clientDwg)) {
    const sol = solidsOf(clientDwg);
    const rs = sol.map((e) => readAcis(e.acis));
    ok(rs.length > 0 && rs.every((r) => r.ok && !r.notDrawn.length), `a client drawing (outside git): ${rs.length} regions, all drawn`);
  }

  // ---- 4. the ODA File Converter's re-saves
  section('the ODA File Converter re-saves the hand-made solids (testfiles/acis/oda)');
  const odaDir = path.join(HOME, 'testfiles/acis/oda');
  if (!fs.existsSync(path.join(odaDir, 'dwg'))) console.log('  skipped: run tools/acis/oda-fixture.sh once');
  else {
    for (const f of fs.readdirSync(path.join(odaDir, 'dwg')).sort()) {
      const name = f.replace(/-AC\d+\.dwg$/, ''), s = F.SOLIDS[name]?.(400);
      if (!s) continue;
      const sol = solidsOf(path.join(odaDir, 'dwg', f));
      if (name === 'splinePatch') { ok(sol.length === 0, `${f}: the converter drops the spline sheet (it does not take our exactsur data — the spline layout stays a spec gap)`); continue; }
      const r = readAcis(sol[0]?.acis), b = r.bodies[0];
      const got = s.volume !== undefined ? b?.volume : b?.area;
      ok(near(got, s.volume ?? s.area, TOL[name] ?? 0.015), `${f} (${sol[0]?.acis?.format} ${r.version}): ${got?.toFixed?.(3)}`);
    }
    for (const f of fs.readdirSync(path.join(odaDir, 'dxf')).sort()) {
      const name = f.replace(/-AC\d+\.dxf$/, ''), s = F.SOLIDS[name]?.(400);
      if (!s || name === 'splinePatch') continue;
      const { ents, ds } = dxfEntities(fs.readFileSync(path.join(odaDir, 'dxf', f), 'latin1'));
      const store = acisFromDxfDataStorage(ds);
      const e = ents.find((x) => ['3DSOLID', 'REGION', 'BODY'].includes(x.type));
      const h = (e?.g.find(([c]) => c === 5)?.[1] || '').trim().toUpperCase();
      const r = readAcis(acisFromDxf(e?.g) || store.get(h));
      const b = r.bodies[0], got = s.volume !== undefined ? b?.volume : b?.area;
      ok(near(got, s.volume ?? s.area, TOL[name] ?? 0.015), `${f} (${store.size ? 'ACDSDATA' : 'SAT groups'} ${r.version}): ${got?.toFixed?.(3)}`);
    }
  }

  // ---- 5. DXF helpers
  section('DXF helpers');
  {
    const enc = (s) => [...s].map((c) => { const k = c.charCodeAt(0); return k >= 0x21 && k <= 0x7e ? String.fromCharCode(0x9f - k) : c; }).join('').replace(/\^/g, '^ ');
    const sat = F.box(0, 0, 0, 1, 1, 1, 400).sat().replace('CadCraft', 'Acme ACIS').replace('8 Acme', '9 Acme');
    const groups = [[70, '1'], ...sat.trim().split('\n').map((l) => [1, enc(l)])];
    const r = readAcis(acisFromDxf(groups));
    ok(r.ok && near(r.bodies[0]?.volume, 1, 1e-9), 'SAT in group 1 lines, the substitution and DXF carets ("^ " for each A) undone');
    const long = sat.trim().split('\n').flatMap((l) => (l.length > 20 ? [[1, enc(l.slice(0, 20))], [3, enc(l.slice(20))]] : [[1, enc(l)]]));
    ok(near(readAcis(acisFromDxf([[70, '1'], ...long])).bodies[0]?.volume, 1, 1e-9), 'group 3 continues the line before');
    const sab = F.box(0, 0, 0, 2, 1, 1, 700).sab();
    const hex = Buffer.from(sab).toString('hex').toUpperCase();
    const pairs = [[0, 'ACDSRECORD'], [90, '1'], [2, 'AcDbDs::ID'], [280, '10'], [320, '2F'], [2, 'ASM_Data'], [280, '15'], [94, String(sab.length)], ...hex.match(/.{1,254}/g).map((h) => [310, h]), [0, 'ACDSRECORD']];
    const m = acisFromDxfDataStorage(pairs);
    ok(m.has('2F') && near(readAcis(m.get('2F')).bodies[0]?.volume, 2, 1e-9), 'ACDSDATA: an ASM_Data record by its entity handle');
    ok(acisFromDxfDataStorage([[2, 'ASM_Data'], [94, '4'], [310, 'ZZ']]).size === 0 && acisFromDxf([[70, '7'], [1, 'x']]) === null, 'bad hex and unknown versions are refused');
    ok(readAcis(null).why === 'ccacis.why.no_data' && readAcis('hello').why === 'ccacis.why.not_acis' && !readAcis(new Uint8Array(3)).ok, 'nothing or not ACIS: said, no throw');
  }

  // ---- 6. fuzz
  if (!args.includes('--no-fuzz')) {
    section(`truncation and byte-flip fuzz (${fuzzSamples.length} samples, in a worker)`);
    const res = await new Promise((resolve) => {
      const w = new Worker(fileURLToPath(import.meta.url), { workerData: { samples: fuzzSamples, seed: 7 }, resourceLimits: { maxOldGenerationSizeMb: 2048 } });
      const timer = setTimeout(() => { w.terminate(); resolve({ hang: true }); }, 15 * 60 * 1000);
      w.on('message', (m) => { clearTimeout(timer); w.terminate(); resolve(m); });
      w.on('error', (e) => { clearTimeout(timer); resolve({ error: String(e?.stack || e) }); });
    });
    ok(!res.hang && !res.error, 'the fuzz finished' + (res.error ? ': ' + res.error : res.hang ? ': hung' : ''));
    if (!res.hang && !res.error) {
      ok(res.throws.length === 0, `never a throw (${res.runs} runs)` + (res.throws.length ? ': ' + res.throws.slice(0, 3).join(' | ') : ''));
      ok(res.badNumbers === 0, 'only finite numbers');
      ok(res.outside === 0, 'a cut-off file never draws outside the solid');
      ok(res.slow === 0, `no run over 3 s (slowest ${res.maxMs.toFixed(0)} ms)`);
    }
  }

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}

/** a DXF's ENTITIES (type + its pairs) and its ACDSDATA pairs */
function dxfEntities(text) {
  const raw = text.split(/\r?\n/);
  const pairs = [];
  for (let i = 0; i + 1 < raw.length; i += 2) pairs.push([parseInt(raw[i], 10), raw[i + 1]]);
  let sec = '', cur = null;
  const ents = [], ds = [];
  for (let i = 0; i < pairs.length; i++) {
    const [c, v] = pairs[i];
    if (c === 0 && v === 'SECTION') { sec = pairs[i + 1][1]; i++; continue; }
    if (sec === 'ACDSDATA') ds.push([c, v]);
    if (sec !== 'ENTITIES') continue;
    if (c === 0) { cur = { type: v, g: [] }; ents.push(cur); continue; }
    cur?.g.push([c, v]);
  }
  return { ents, ds };
}
