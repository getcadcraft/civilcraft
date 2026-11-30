#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test.mjs — cc-exr tests (lib/exr: OpenEXR, Radiance .hdr, .cube; 0.7 XF.5, session `interchange`).
 *
 *   node tools/exr/test.mjs [--verbose] [--no-fuzz] [--no-corpus] [--keep]
 *
 * 1. Units: every half value both ways, float → half rounding, zlib (ours ↔ Node's zlib at every level, refusals,
 *    the output cap), PIZ/RLE/ZIP blocks on hand-made data, odd sizes, the writer's refusals.
 * 2. Our writer → OpenEXR (oracle) reads it → every sample equal, bit for bit (NaN, ±Inf, −0, subnormals, uint),
 *    for none/rle/zips/zip/piz × scanline/tiled × half/float/uint, a negative data window, decreasing line order,
 *    long channel names, layer names. OpenEXR's writer → ours reads it, the same way, for none/rle/zips/zip/piz/pxr24/b44,
 *    scanline, tiled, mipmapped and multi-part.
 * 3. The sample corpus (testfiles/exr-corpus/openexr-images, BSD-3, outside git) read by both, bit for bit; deep files
 *    refused by both. Its Damaged/ files and our truncation / byte-flip fuzz run in a worker with a time limit: only an
 *    ExrError or a picture may come out.
 * 4. .hdr: our writer ↔ our reader (RGBE precision), OpenCV as the second reader and writer, old-style
 *    runs and every orientation line, refusals. 5. .cube: read/write/apply, shaper + 3D, trilinear vs tetrahedral, refusals.
 *
 * Oracles (outside every repo; a missing one is said and its checks skipped): OpenEXR's Python bindings in
 * EXR_ORACLE_VENV (default /var/www/CADCRAFT/oracles/exr-venv: `python3 -m venv … && …/pip install OpenEXR numpy
 * opencv-python-headless`; OpenCV reads and writes .hdr). Temporary files (all small) in tmp/exr-test/ (removed unless --keep).
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const LIB = path.join(ROOT, 'lib/exr');
const { readExr, writeExr, isExr, layersOf, rgbaOf } = await import(path.join(LIB, 'exr.js'));
const { readHdr, writeHdr } = await import(path.join(LIB, 'hdr.js'));
const { readCube, writeCube, applyCube, identityCube, applyCubeToImage } = await import(path.join(LIB, 'cube.js'));
const { ExrError, halfToFloat, floatToHalf } = await import(path.join(LIB, 'util.js'));
const { inflateZlib, deflateZlib } = await import(path.join(LIB, 'zlib.js'));

// ------------------------------------------------------------------ worker: read one file (or many cuts of one)

if (!isMainThread) {
  const { file, cuts, flips, seed } = workerData;
  const bytes = new Uint8Array(fs.readFileSync(file));
  const res = [];
  const one = (b, tag) => {
    try {
      const fmt = b[0] === 0x23 ? 'hdr' : 'exr';
      const r = fmt === 'hdr' ? readHdr(b) : readExr(b);
      res.push({ tag, ok: r.incomplete ? 'incomplete' : 'read' });
    } catch (e) {
      res.push(e instanceof ExrError ? { tag, ok: 'ExrError ' + e.code } : { tag, bad: (e && e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : String(e)) });
    }
  };
  if (cuts) for (const c of cuts) one(bytes.subarray(0, c), '@' + c);
  if (flips) {
    let s = seed >>> 0;
    const rnd = () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    for (let k = 0; k < flips; k++) {
      const b = bytes.slice();
      const n = 1 + Math.floor(rnd() * 8);
      for (let j = 0; j < n; j++) b[Math.floor(rnd() * b.length)] = Math.floor(rnd() * 256);
      one(b, 'flip' + k);
    }
  }
  if (!cuts && !flips) one(bytes, 'whole');
  parentPort.postMessage(res);
} else {
  await main();
}

function inWorker(data, ms = 60000) {
  return new Promise((resolve) => {
    const w = new Worker(fileURLToPath(import.meta.url), { workerData: data, resourceLimits: { maxOldGenerationSizeMb: 1536 } });
    const timer = setTimeout(() => { w.terminate(); resolve({ hang: true }); }, ms);
    w.once('message', (m) => { clearTimeout(timer); w.terminate(); resolve(m); });
    w.once('error', (e) => { clearTimeout(timer); resolve([{ tag: 'worker', bad: 'worker crashed: ' + e.message }]); });
  });
}

// ------------------------------------------------------------------ helpers

function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function sameBits(a, b) { return a === b ? (a !== 0 || Object.is(a, b)) : (a !== a && b !== b); }

/** Test channels: special values first, then a mix of smooth ramps and noise. */
function makeChannels(w, h, kinds, seed = 1) {
  const r = rng(seed);
  const special = [0, -0, 1, -1, 0.5, 65504, -65504, 6.1e-5, 5.96e-8, Infinity, -Infinity, NaN, 1e-30, 3.14159, 1024.25];
  return kinds.map(([name, type], ci) => {
    const n = w * h;
    const data = type === 'uint' ? new Uint32Array(n) : new Float32Array(n);
    for (let i = 0; i < n; i++) {
      if (type === 'uint') data[i] = i < 4 ? [0, 1, 0xffffffff, 0x80000000][i] : (r() < 0.5 ? (i * 7 + ci) % 300 : Math.floor(r() * 4294967296));
      else {
        let v = i < special.length ? special[i] : (r() < 0.5 ? Math.sin(i * 0.01 + ci) * 10 : (r() - 0.3) * 2 ** Math.floor(r() * 40 - 20));
        if (type === 'half') v = halfToFloat(floatToHalf(v));
        else v = Math.fround(v);
        data[i] = v;
      }
    }
    return { name, type, data };
  });
}

async function main() {
  const args = process.argv.slice(2);
  const verbose = args.includes('--verbose');
  let pass = 0;
  let fail = 0;
  const ok = (cond, what, detail) => {
    if (cond) { pass++; if (verbose) console.log('  ok  ' + what); } else { fail++; console.log('  FAIL ' + what + (detail ? ' — ' + detail : '')); }
  };
  const throwsCode = (fn, code, what) => {
    try { fn(); ok(false, what, 'no error'); } catch (e) { ok(e instanceof ExrError && e.code === code, what, e instanceof ExrError ? e.code + ': ' + e.message : String(e)); }
  };
  const TMP = path.join(ROOT, 'tmp/exr-test');
  fs.rmSync(TMP, { recursive: true, force: true });
  fs.mkdirSync(TMP, { recursive: true });
  const VENV = process.env.EXR_ORACLE_VENV || '/var/www/CADCRAFT/oracles/exr-venv';
  const PY = path.join(VENV, 'bin/python');
  const ORACLE = path.join(HERE, 'oracle.py');
  const haveOracle = fs.existsSync(PY);

  const dumpOracle = (file, dir) => {
    fs.rmSync(dir, { recursive: true, force: true });
    execFileSync(PY, ['-I', ORACLE, 'dump', file, dir], { stdio: ['ignore', 'ignore', 'pipe'] });
    return JSON.parse(fs.readFileSync(path.join(dir, 'meta.json'), 'utf8'));
  };
  /** Compare our read of `file` with the oracle's, every part and channel, bit for bit → [problems] */
  const compareWithOracle = (file, ours) => {
    const dir = path.join(TMP, 'dump');
    const meta = dumpOracle(file, dir);
    const bad = [];
    meta.parts.forEach((mp, pi) => {
      const op = ours.parts[pi];
      if (!op || op.error) { bad.push('part ' + pi + ': ' + (op && op.error)); return; }
      for (const mc of mp.channels) {
        const oc = op.channels.find((c) => c.name === mc.name);
        if (!oc) { bad.push('no channel ' + mc.name); continue; }
        const raw = fs.readFileSync(path.join(dir, mc.file));
        const R = mc.type === 'uint' ? new Uint32Array(raw.buffer, raw.byteOffset, raw.length / 4) : new Float32Array(raw.buffer, raw.byteOffset, raw.length / 4);
        if (R.length !== oc.data.length) { bad.push(mc.name + ': ' + R.length + ' samples vs ' + oc.data.length); continue; }
        if (mc.type !== oc.type) bad.push(mc.name + ': type ' + mc.type + ' vs ' + oc.type);
        let diff = 0;
        let first = -1;
        for (let i = 0; i < R.length; i++) if (!sameBits(R[i], oc.data[i])) { diff++; if (first < 0) first = i; }
        if (diff) bad.push(mc.name + ': ' + diff + ' samples differ (first #' + first + ' ' + R[first] + ' vs ' + oc.data[first] + ')');
      }
    });
    return bad;
  };

  // ================================================================== 1. units
  console.log('Units');
  {
    let badH = 0;
    for (let h = 0; h < 65536; h++) {
      const f = halfToFloat(h);
      const back = floatToHalf(f);
      if (Number.isNaN(f) ? (back & 0x7c00) !== 0x7c00 || !(back & 0x3ff) : back !== h) badH++;
    }
    ok(!badH, 'every half → float → half is unchanged', badH + ' differ');
    ok(floatToHalf(1 + 2 ** -11) === 0x3c00 && floatToHalf(1 + 3 * 2 ** -11) === 0x3c02, 'ties round to even');
    ok(floatToHalf(65520) === 0x7c00 && floatToHalf(65519) === 0x7bff, 'overflow → Inf only past the rounding edge');
    ok(floatToHalf(2 ** -25) === 0 && floatToHalf(2 ** -25 * 1.01) === 1 && floatToHalf(-(2 ** -24)) === 0x8001, 'subnormal edges');
    ok(Object.is(halfToFloat(floatToHalf(-0)), -0), '−0 kept');
  }
  {
    const r = rng(7);
    const inputs = [new Uint8Array(0), new Uint8Array(1), new TextEncoder().encode('abcabcabcabcabc'.repeat(500))];
    const rnd = new Uint8Array(70000); for (let i = 0; i < rnd.length; i++) rnd[i] = r() * 256;
    const smooth = new Uint8Array(200000); for (let i = 0; i < smooth.length; i++) smooth[i] = (Math.sin(i / 300) * 40 + (i % 7)) & 255;
    inputs.push(rnd, smooth);
    let okIn = 0;
    let okOut = 0;
    let total = 0;
    for (const src of inputs) {
      for (const level of [0, 1, 6, 9]) {
        total++;
        const z = zlib.deflateSync(src, { level });
        const back = inflateZlib(new Uint8Array(z), src.length);
        if (Buffer.compare(Buffer.from(back), Buffer.from(src)) === 0) okIn++;
      }
      for (const level of [0, 1]) {
        const ours = deflateZlib(src, { level });
        if (Buffer.compare(zlib.inflateSync(ours), Buffer.from(src)) === 0) okOut++;
      }
    }
    ok(okIn === total, 'inflate reads Node zlib at levels 0/1/6/9 (' + total + ' streams)', okIn + ' of ' + total);
    ok(okOut === inputs.length * 2, 'Node zlib reads our deflate (stored + LZ77)', okOut + ' of ' + inputs.length * 2);
    const big = zlib.deflateSync(new Uint8Array(1 << 20));
    let capped = false;
    try { inflateZlib(new Uint8Array(big), 1000); } catch (e) { capped = /larger than expected/.test(e.message); }
    ok(capped, 'inflate stops at the expected size (a 1 MB stream into 1000 bytes)');
    let refused = 0;
    const z = new Uint8Array(zlib.deflateSync(smooth));
    for (const cut of [2, 10, 100, z.length - 5]) { try { inflateZlib(z.subarray(0, cut), smooth.length); } catch { refused++; } }
    const flipped = z.slice(); flipped[z.length - 2] ^= 1;
    try { inflateZlib(flipped, smooth.length); } catch { refused++; }
    ok(refused === 5, 'cut-off and checksum-broken streams refused');
    ok(deflateZlib(smooth).length < smooth.length / 2, 'our deflate shrinks smooth data (' + deflateZlib(smooth).length + ' of ' + smooth.length + ')');
  }
  // our own round trips (no oracle needed)
  {
    let bad = 0;
    const combos = [];
    for (const compression of ['none', 'rle', 'zips', 'zip', 'piz']) {
      for (const tiles of [null, { xSize: 16, ySize: 8 }]) {
        for (const [w, h] of [[1, 1], [1, 37], [41, 1], [33, 70], [64, 64]]) combos.push({ compression, tiles, w, h });
      }
    }
    for (const c of combos) {
      const chans = makeChannels(c.w, c.h, [['R', 'half'], ['G', 'float'], ['id', 'uint'], ['diffuse.B', 'half']], c.w * 31 + c.h);
      const bytes = writeExr({ width: c.w, height: c.h, channels: chans, compression: c.compression, tiles: c.tiles });
      const e = readExr(bytes);
      for (const ch of chans) {
        const got = e.channels.find((x) => x.name === ch.name);
        for (let i = 0; i < ch.data.length; i++) if (!got || !sameBits(got.data[i], ch.data[i])) { bad++; break; }
      }
    }
    ok(!bad, 'our writer → our reader, bit for bit (' + combos.length + ' files: 5 compressions × scanline/tiled × odd sizes)', bad + ' channels differ');
    // the PIZ 16-bit wavelet path (values ≥ 2^14 after the range table): full-range random halves
    const w = 97; const h = 45;
    const r = rng(3);
    const data = new Float32Array(w * h);
    for (let i = 0; i < data.length; i++) data[i] = halfToFloat(Math.floor(r() * 65536) & 0xfbff);   // no NaN/Inf
    const e = readExr(writeExr({ width: w, height: h, channels: [{ name: 'Y', type: 'half', data }], compression: 'piz' }));
    ok(e.channels[0].data.every((v, i) => sameBits(v, data[i])), 'PIZ with every half value in play (16-bit wavelet)');
    const lay = layersOf(readExr(writeExr({ width: 2, height: 2, compression: 'none', channels: ['R', 'G', 'B', 'A', 'diffuse.R', 'diffuse.G', 'diffuse.B', 'Z'].map((n) => ({ name: n, type: 'half', data: new Float32Array(4).fill(n.length) })) })));
    ok(lay.length === 2 && lay[0].name === '' && Object.keys(lay[0].channels).join() === 'A,B,G,R,Z' && Object.keys(lay[1].channels).join() === 'B,G,R', 'layers by name prefix', JSON.stringify(lay.map((l) => [l.name, Object.keys(l.channels)])));
    const rgba = rgbaOf(readExr(writeExr({ width: 2, height: 1, compression: 'zip', channels: [{ name: 'Y', type: 'half', data: Float32Array.of(0.25, 2) }] })));
    ok(rgba && [...rgba.data].join() === '0.25,0.25,0.25,1,2,2,2,1', 'rgbaOf: Y → grey, no A → 1', rgba && [...rgba.data].join());
    throwsCode(() => writeExr({ width: 2, height: 2, channels: [] }), 'bad_image', 'writer refuses no channels');
    throwsCode(() => writeExr({ width: 2, height: 2, channels: [{ name: 'R', data: new Float32Array(3) }] }), 'bad_image', 'writer refuses a short channel');
    throwsCode(() => writeExr({ width: 2, height: 2, compression: 'dwaa', channels: [{ name: 'R', data: new Float32Array(4) }] }), 'bad_image', 'writer refuses a compression it lacks');
    throwsCode(() => writeExr({ width: 2, height: 2, channels: [{ name: 'R', data: new Float32Array(4) }, { name: 'R', data: new Float32Array(4) }] }), 'bad_image', 'writer refuses a channel named twice');
    throwsCode(() => readExr(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8])), 'not_exr', 'reader refuses a non-EXR');
    const ok1 = writeExr({ width: 4, height: 4, channels: [{ name: 'R', data: new Float32Array(16) }] });
    const v3 = ok1.slice(); v3[4] = 3;
    throwsCode(() => readExr(v3), 'unsupported', 'reader refuses format version 3');
    const deep = ok1.slice(); deep[5] |= 0x08;
    throwsCode(() => readExr(deep), 'unsupported', 'reader refuses deep data');
    throwsCode(() => readExr(ok1, { limits: { pixels: 10 } }), 'too_big', 'reader refuses more pixels than the cap');
    ok(isExr(ok1) && !isExr(new Uint8Array(4)), 'isExr');
    // a damaged chunk table is rebuilt by walking the blocks
    const many = writeExr({ width: 8, height: 40, compression: 'zips', channels: makeChannels(8, 40, [['R', 'half']]) });
    const broken = many.slice();
    // the table is 40 offsets; its first entry points just past it
    const dvm = new DataView(many.buffer);
    let p = 8;
    while (p + 8 < many.length && dvm.getUint32(p, true) !== p + 40 * 8) p++;
    broken.fill(0xff, p, p + 8 * 5);   // five offsets destroyed
    const rb = readExr(broken);
    const orig = readExr(many);
    ok(!rb.incomplete && rb.notes.some((n) => /chunk table/.test(n)) && rb.channels[0].data.every((v, i) => sameBits(v, orig.channels[0].data[i])), 'a broken chunk table is rebuilt by reading through the file', rb.notes.join(' '));
    const cut = readExr(many.subarray(0, many.length - 30));
    ok(cut.incomplete && cut.parts[0].missing >= 1, 'a file cut short opens with the missing blocks counted', 'missing ' + cut.parts[0].missing);
  }

  // ================================================================== 2. against OpenEXR
  if (!haveOracle) console.log('OpenEXR oracle not found at ' + VENV + ' — oracle checks skipped.');
  else {
    console.log('Our writer → OpenEXR reads it');
    let files = 0;
    const kinds = [['A', 'half'], ['B', 'float'], ['G', 'half'], ['R', 'half'], ['objectId', 'uint'], ['diffuse.R', 'half'],
      ['a.very.long.channel.name.over.thirty.one.bytes', 'float']];
    for (const compression of ['none', 'rle', 'zips', 'zip', 'piz']) {
      for (const tiles of [null, { xSize: 32, ySize: 16 }]) {
        for (const extra of [{}, { origin: { x: -7, y: -3 } }, { lineOrder: 'decreasing' }]) {
          if (tiles && extra.lineOrder) continue;
          const w = 77; const h = 51;
          const chans = makeChannels(w, h, kinds, files + 11);
          const f = path.join(TMP, 'ours-' + files + '.exr');
          fs.writeFileSync(f, writeExr({ width: w, height: h, channels: chans, compression, tiles, ...extra, attributes: { comments: { type: 'string', value: 'cc-exr test ✓' }, owner: { type: 'string', value: 'CadCraft' } } }));
          const ours = readExr(fs.readFileSync(f));
          const bad = compareWithOracle(f, ours);
          ok(!bad.length, compression + (tiles ? ' tiled' : ' scanline') + (extra.origin ? ' origin −7,−3' : '') + (extra.lineOrder ? ' decreasing' : ''), bad.join('; '));
          files++;
        }
      }
    }
    console.log('OpenEXR writes → ours reads it');
    const w = 61; const h = 43;
    const r = rng(5);
    const rf = path.join(TMP, 'R.f32'); const gf = path.join(TMP, 'G.f32'); const uf = path.join(TMP, 'U.u32');
    const R = new Float32Array(w * h); const G = new Float32Array(w * h); const U = new Uint32Array(w * h);
    for (let i = 0; i < w * h; i++) { R[i] = halfToFloat(floatToHalf((r() - 0.2) * 50)); G[i] = Math.fround(Math.cos(i * 0.003) * 1e4 + r()); U[i] = Math.floor(r() * 4294967296); }
    fs.writeFileSync(rf, R); fs.writeFileSync(gf, G); fs.writeFileSync(uf, U);
    const specs = [];
    for (const c of ['none', 'rle', 'zips', 'zip', 'piz', 'pxr24', 'b44']) specs.push({ compression: c });
    for (const c of ['zip', 'piz', 'pxr24']) specs.push({ compression: c, tiles: [16, 16] });
    specs.push({ compression: 'zip', tiles: [8, 8], mipmap: true });
    specs.push({ compression: 'piz', origin: [-5, 9], lineOrder: 'decreasing' });
    specs.push({ compression: 'zips', parts: ['main', 'second'] });
    specs.forEach((s, i) => {
      const out = path.join(TMP, 'theirs-' + i + '.exr');
      const spec = { ...s, width: w, height: h, out, channels: [{ name: 'R', type: 'half', file: rf }, { name: 'G', type: 'float', file: gf }, { name: 'id', type: 'uint', file: uf }] };
      fs.writeFileSync(path.join(TMP, 'spec.json'), JSON.stringify(spec));
      try { execFileSync(PY, ['-I', ORACLE, 'write', path.join(TMP, 'spec.json')], { stdio: ['ignore', 'ignore', 'pipe'] }); } catch (e) { ok(false, 'oracle writes ' + JSON.stringify(s), String(e.stderr).slice(-300)); return; }
      let ours;
      try { ours = readExr(fs.readFileSync(out)); } catch (e) { ok(false, 'read ' + JSON.stringify(s), e.message); return; }
      const bad = compareWithOracle(out, ours);
      ok(!bad.length && !ours.incomplete, 'read ' + JSON.stringify(s) + (ours.parts.length > 1 ? ' (' + ours.parts.length + ' parts)' : ''), bad.join('; '));
    });
  }

  // ================================================================== 3. corpus + fuzz
  const CORPUS = '/var/www/CADCRAFT/testfiles/exr-corpus/openexr-images';
  const corpusFiles = [];
  const damaged = [];
  if (fs.existsSync(CORPUS) && !args.includes('--no-corpus')) {
    const walk = (d) => { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); if (fs.statSync(p).isDirectory()) walk(p); else if (d.endsWith('Damaged')) damaged.push(p); else if (f.endsWith('.exr')) corpusFiles.push(p); } };
    walk(CORPUS);
    corpusFiles.sort();
    console.log('Sample corpus (' + corpusFiles.length + ' files)' + (haveOracle ? ' vs OpenEXR' : ''));
    let readOk = 0; let deep = 0;
    for (const f of corpusFiles) {
      const rel = path.relative(CORPUS, f);
      let ours = null;
      let err = null;
      try { ours = readExr(fs.readFileSync(f)); } catch (e) { err = e; }
      if (err) {
        if (err.code === 'unsupported' && /deep/.test(err.message)) { deep++; continue; }
        ok(false, rel, err.message);
        continue;
      }
      if (!haveOracle) { ok(!ours.incomplete, rel); readOk++; continue; }
      const bad = compareWithOracle(f, ours);
      ok(!bad.length, rel + ' (' + ours.compression + (ours.tiles ? ', ' + ours.tiles.levelMode : '') + (ours.parts.length > 1 ? ', ' + ours.parts.length + ' parts' : '') + ')', bad.slice(0, 3).join('; '));
      readOk++;
    }
    console.log('  ' + readOk + ' read and compared, ' + deep + ' deep files refused (deep data is not read)');
  } else console.log('Corpus ' + CORPUS + ' not found (or --no-corpus) — corpus checks skipped.');

  if (!args.includes('--no-fuzz')) {
    console.log('Fuzz (worker, time limit)');
    if (damaged.length) {
      let bad = [];
      let n = 0;
      for (const f of damaged) {
        const res = await inWorker({ file: f }, 60000);
        n++;
        if (res.hang) bad.push(path.basename(f) + ': no answer in 60 s');
        else for (const x of res) if (x.bad) bad.push(path.basename(f) + ': ' + x.bad);
      }
      ok(!bad.length, 'OpenEXR\'s ' + n + ' damaged files: only ExrError or a picture', bad.slice(0, 3).join(' || '));
    }
    const fuzzSet = [];
    for (const n of [0, 4, 9, 12, 21, 24]) { const f = path.join(TMP, 'ours-' + n + '.exr'); if (fs.existsSync(f)) fuzzSet.push(f); }
    for (const n of ['TestImages/stripes.exr', 'Tiles/GoldenGate.exr', 'MultiResolution/Kapaa.exr', 'Beachball/multipart.0001.exr', 'TestImages/GammaChart.exr', 'ScanLines/Cannon.exr']) {
      const f = path.join(CORPUS, n); if (fs.existsSync(f)) fuzzSet.push(f);
    }
    if (!fuzzSet.length) {   // no oracle and no corpus: fuzz files of our own
      for (const c of ['zip', 'piz', 'rle']) { const f = path.join(TMP, 'fz-' + c + '.exr'); fs.writeFileSync(f, writeExr({ width: 40, height: 40, compression: c, channels: makeChannels(40, 40, [['R', 'half'], ['G', 'float']]) })); fuzzSet.push(f); }
    }
    const hf = path.join(TMP, 'fz.hdr');
    fs.writeFileSync(hf, writeHdr({ width: 50, height: 20, data: Float32Array.from({ length: 3000 }, (_, i) => (i % 17) / 3) }));
    fuzzSet.push(hf);
    for (const f of fuzzSet) {
      const size = fs.statSync(f).size;
      const cuts = new Set([0, 1, 3, 4, 8, 20, 60, 120, 300]);
      for (let i = 1; i <= 12; i++) cuts.add(Math.floor(size * i / 13));
      cuts.add(size - 1);
      const res = await inWorker({ file: f, cuts: [...cuts].filter((c) => c >= 0 && c < size).sort((a, b) => a - b), flips: 25, seed: size }, 180000);
      const name = path.basename(f);
      if (res.hang) { ok(false, 'fuzz ' + name, 'no answer within 180 s (hang?)'); continue; }
      const bad = res.filter((x) => x.bad);
      const counts = {};
      for (const x of res) { const k = x.ok || 'BAD'; counts[k] = (counts[k] || 0) + 1; }
      ok(!bad.length, 'fuzz ' + name + ' (' + res.length + ' cuts and flips: ' + Object.entries(counts).map(([k, v]) => v + ' ' + k).join(', ') + ')', bad.slice(0, 2).map((x) => x.tag + ' ' + x.bad).join(' || '));
    }
  }

  // ================================================================== 4. .hdr
  console.log('Radiance .hdr');
  {
    const w = 37; const h = 23;
    const r = rng(9);
    const data = new Float32Array(w * h * 3);
    for (let i = 0; i < data.length; i++) data[i] = i % 11 === 0 ? 0 : r() * 2 ** Math.floor(r() * 30 - 15);
    data[3] = 1e-40; data[4] = 0; data[5] = 0;
    const rel = (img) => {
      let worst = 0;
      for (let p = 0; p < w * h; p++) {
        const m = Math.max(data[p * 3], data[p * 3 + 1], data[p * 3 + 2]);
        if (m < 1e-30) continue;
        for (let c = 0; c < 3; c++) worst = Math.max(worst, Math.abs(img.data[p * 3 + c] - data[p * 3 + c]) / m);
      }
      return worst;
    };
    for (const rle of [true, false]) {
      const img = readHdr(writeHdr({ width: w, height: h, data }, { rle }));
      ok(img.width === w && img.height === h && rel(img) <= 1 / 256 + 1e-9, 'write → read ' + (rle ? 'run-length' : 'flat') + ' within RGBE precision (worst ' + rel(img).toExponential(2) + ' of the largest component)');
    }
    // every orientation line, old-style runs, made by hand
    const px = [[10, 20, 30, 129], [40, 50, 60, 129], [70, 80, 90, 129], [1, 2, 3, 130], [4, 5, 6, 130], [7, 8, 9, 130]];   // 3 × 2 image, rows top to bottom
    const head = (res) => new TextEncoder().encode('#?RADIANCE\nFORMAT=32-bit_rle_rgbe\nEXPOSURE=2\n\n' + res + '\n');
    const val = (p) => [(p[0] + 0.5) * 2 ** (p[3] - 136), (p[1] + 0.5) * 2 ** (p[3] - 136), (p[2] + 0.5) * 2 ** (p[3] - 136)];
    const want = px.flatMap(val);
    const grid = (x, y) => px[y * 3 + x];
    const orients = {
      '-Y 2 +X 3': (r, c) => grid(c, r), '+Y 2 +X 3': (r, c) => grid(c, 1 - r), '-Y 2 -X 3': (r, c) => grid(2 - c, r), '+Y 2 -X 3': (r, c) => grid(2 - c, 1 - r),
      '+X 3 -Y 2': (r, c) => grid(r, c), '-X 3 -Y 2': (r, c) => grid(2 - r, c), '+X 3 +Y 2': (r, c) => grid(r, 1 - c), '-X 3 +Y 2': (r, c) => grid(2 - r, 1 - c),
    };
    let good = 0;
    for (const [res, at] of Object.entries(orients)) {
      const rows = res.startsWith('-Y') || res.startsWith('+Y') ? 2 : 3;
      const len = rows === 2 ? 3 : 2;
      const body = [];
      for (let rr = 0; rr < rows; rr++) for (let c = 0; c < len; c++) body.push(...at(rr, c));
      const b = new Uint8Array([...head(res), ...body]);
      const img = readHdr(b);
      if (img.width === 3 && img.height === 2 && [...img.data].every((v, i) => Math.abs(v - want[i]) < 1e-12) && img.exposure === 2) good++;
      else console.log('    orientation ' + res + ' → ' + img.width + '×' + img.height + ' ' + [...img.data].slice(0, 6).join(','));
    }
    ok(good === 8, 'all eight orientation lines land the same picture', good + ' of 8');
    const old = new Uint8Array([...head('-Y 1 +X 6'), 1, 2, 3, 130, 1, 1, 1, 5]);
    const io = readHdr(old);
    ok([...io.data].every((v, i) => Math.abs(v - val([1, 2, 3, 130])[i % 3]) < 1e-12), 'old-style run (1 1 1 n) repeats the pixel before');
    throwsCode(() => readHdr(new TextEncoder().encode('#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y 10 +X 10\n')), 'damaged', '.hdr cut before its pixels refused');
    throwsCode(() => readHdr(new TextEncoder().encode('#?RADIANCE\nFORMAT=24-bit\n\n-Y 1 +X 1\nxxxx')), 'damaged', '.hdr in another format refused');
    throwsCode(() => readHdr(new TextEncoder().encode('#?RADIANCE\n\n-Y 99999 +X 99999\n')), 'too_big', '.hdr larger than the cap refused');
    throwsCode(() => readHdr(new TextEncoder().encode('P6 1 1')), 'not_exr', 'non-.hdr refused');
    if (haveOracle) {
      const f = path.join(TMP, 'ours.hdr');
      fs.writeFileSync(f, writeHdr({ width: w, height: h, data }));
      const raw = path.join(TMP, 'cv.f32');
      const meta = JSON.parse(execFileSync(PY, ['-I', ORACLE, 'hdr-read', f, raw], { encoding: 'utf8' }));
      const cvb = fs.readFileSync(raw);
      const cv = new Float32Array(cvb.buffer.slice(cvb.byteOffset, cvb.byteOffset + cvb.length));
      const ours = readHdr(fs.readFileSync(f));
      // OpenCV decodes m · 2^(E−136), Radiance (and we) (m + ½) · 2^(E−136): half a step apart at most
      let worst = 0;
      for (let p = 0; p < w * h; p++) {
        const m = Math.max(ours.data[p * 3], ours.data[p * 3 + 1], ours.data[p * 3 + 2]);
        if (m < 1e-30) continue;
        for (let c = 0; c < 3; c++) worst = Math.max(worst, Math.abs(cv[p * 3 + c] - ours.data[p * 3 + c]) / m);
      }
      ok(meta.width === w && meta.height === h && worst <= 0.5 / 128, 'OpenCV reads our .hdr the same (worst ' + worst.toExponential(2) + ' of the largest component)');
      const src = path.join(TMP, 'src.f32');
      fs.writeFileSync(src, data);
      const back = path.join(TMP, 'cv.hdr');
      execFileSync(PY, ['-I', ORACLE, 'hdr-write', src, String(w), String(h), back]);
      const theirs = readHdr(fs.readFileSync(back));
      ok(theirs.width === w && theirs.height === h && rel(theirs) <= 1.5 / 128, 'we read OpenCV\'s .hdr (worst ' + rel(theirs).toExponential(2) + ' of the largest component)');
    } else console.log('  OpenCV oracle not found — .hdr second-reader checks skipped.');
  }

  // ================================================================== 5. .cube
  console.log('.cube LUTs');
  {
    const id = identityCube(17);
    const back = readCube(writeCube(id));
    ok(back.size3d === 17 && back.lut3d.every((v, i) => Math.abs(v - id.lut3d[i]) < 1e-6), 'identity 17³ write → read');
    const o = [0, 0, 0];
    let worst = 0;
    const r = rng(2);
    for (let k = 0; k < 500; k++) {
      const c = [r(), r(), r()];
      for (const tetrahedral of [false, true]) { applyCube(back, c[0], c[1], c[2], o, { tetrahedral }); for (let j = 0; j < 3; j++) worst = Math.max(worst, Math.abs(o[j] - c[j])); }
    }
    ok(worst < 1e-5, 'identity changes nothing (trilinear and tetrahedral; worst ' + worst.toExponential(1) + ')');
    // an affine map is exact under both interpolations
    const aff = (x, y, z) => [0.2 + 0.5 * x + 0.1 * y, 0.3 * y + 0.4 * z, 0.9 - 0.6 * z + 0.05 * x];
    const n = 5;
    const t = new Float32Array(n ** 3 * 3);
    let q = 0;
    for (let bb = 0; bb < n; bb++) for (let g = 0; g < n; g++) for (let rr = 0; rr < n; rr++) { const v = aff(rr / (n - 1), g / (n - 1), bb / (n - 1)); t[q++] = v[0]; t[q++] = v[1]; t[q++] = v[2]; }
    const lut = readCube(writeCube({ title: 'Affine "test"', size3d: n, lut3d: t }));
    ok(lut.title === "Affine 'test'", 'title written and read', lut.title);
    let w2 = 0;
    for (let k = 0; k < 300; k++) {
      const c = [r(), r(), r()];
      const want = aff(...c);
      for (const tetrahedral of [false, true]) { applyCube(lut, c[0], c[1], c[2], o, { tetrahedral }); for (let j = 0; j < 3; j++) w2 = Math.max(w2, Math.abs(o[j] - want[j])); }
    }
    ok(w2 < 1e-5, 'an affine colour map is exact under both interpolations (red fastest, then green, then blue; worst ' + w2.toExponential(1) + ')');
    const text = 'TITLE "Shaper"\n# a comment\nLUT_1D_SIZE 2\nLUT_3D_SIZE 2\nDOMAIN_MIN 0 0 0\nDOMAIN_MAX 2 2 2\nLUT_IN_VIDEO_RANGE\n0 0 0\n1 1 1\n'
      + '0 0 0\n1 0 0\n0 1 0\n1 1 0\n0 0 1\n1 0 1\n0 1 1\n1 1 1\n';
    const sh = readCube(text);
    applyCube(sh, 1, 0.5, 2, o);
    ok(sh.size1d === 2 && sh.size3d === 2 && Math.abs(o[0] - 0.5) < 1e-6 && Math.abs(o[1] - 0.25) < 1e-6 && Math.abs(o[2] - 1) < 1e-6 && sh.notes.length === 1, 'shaper + 3D table with a domain of 0–2, unknown keyword noted', o.join(','));
    const img = Float32Array.of(0.25, 0.5, 0.75, 1);
    applyCubeToImage(identityCube(2), img, 4);
    ok(Math.abs(img[0] - 0.25) < 1e-6 && img[3] === 1, 'applyCubeToImage leaves alpha alone');
    const oneD = readCube('LUT_1D_SIZE 3\n0 0 0\n0.25 0.5 1\n1 1 1\n');
    applyCube(oneD, 0.25, 0.5, 0.75, o);
    ok(Math.abs(o[0] - 0.125) < 1e-6 && Math.abs(o[1] - 0.5) < 1e-6 && Math.abs(o[2] - 1) < 1e-6, '1D table interpolates per channel', o.join(','));
    throwsCode(() => readCube('0 0 0\n'), 'damaged', '.cube without a size refused');
    throwsCode(() => readCube('LUT_3D_SIZE 2\n0 0 0\n'), 'damaged', '.cube with too few rows refused');
    throwsCode(() => readCube('LUT_3D_SIZE 300\n'), 'damaged', '.cube with a size past 256 refused');
    throwsCode(() => readCube('LUT_1D_SIZE 2\n0 0\n1 1 1\n'), 'damaged', '.cube with a short row refused');
    throwsCode(() => readCube('LUT_1D_SIZE 2\nDOMAIN_MIN 1 1 1\nDOMAIN_MAX 0 0 0\n0 0 0\n1 1 1\n'), 'damaged', '.cube with an impossible domain refused');
  }

  console.log('Front door and copies');
  {
    const { readHdrImage } = await import(path.join(LIB, 'index.js'));
    const e = readHdrImage(writeExr({ width: 2, height: 1, compression: 'piz', channels: ['R', 'G', 'B'].map((n, i) => ({ name: n, type: 'float', data: Float32Array.of(i, i + 10) })) }));
    const h = readHdrImage(writeHdr({ width: 2, height: 1, data: Float32Array.of(1, 2, 4, 8, 16, 32) }));
    ok(e.format === 'exr' && [...e.data].join() === '0,1,2,1,10,11,12,1', 'readHdrImage: EXR → RGBA', [...e.data].join());
    ok(h.format === 'hdr' && h.data.length === 8 && h.data[3] === 1 && Math.abs(h.data[4] - 8) / 32 < 1 / 128, 'readHdrImage: .hdr → RGBA');
    const { compare } = await import(path.join(HERE, 'sync.mjs'));
    const off = compare().filter((r) => r.state !== 'ok');
    ok(!off.length, 'the app copies (modelcraft/dev/exr, bimcraft/dev/exr) match lib/exr byte for byte', off.map((r) => r.target + '/' + r.file + ' ' + r.state).join(', ') + ' — run node tools/exr/sync.mjs');
  }

  if (!args.includes('--keep')) fs.rmSync(TMP, { recursive: true, force: true });
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
}
