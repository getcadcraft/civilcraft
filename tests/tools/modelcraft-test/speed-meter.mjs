#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * speed-meter.mjs — known answers for the Speed meter's numbers (0.13 MW.117; speed-meter.js).
 *   node tools/modelcraft-test/speed-meter.mjs      on its own
 *   run({ok, close, section, APP})                  from bin/test-modelcraft.mjs
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export async function run({ ok, close, section, APP }) {
  const S = await import(pathToFileURL(path.join(APP, 'speed-meter.js')));
  section('Speed meter (0.13 MW.117)');
  const feed = (m, n, step, t0 = 1000, dur = 3) => { let t = t0; for (let i = 0; i < n; i++, t += step) m.frame(t, t + dur); return t - step; };

  let m = S.Meter();
  let last = feed(m, 120, 1000 / 60);
  let r = m.read(last + 3);
  ok(r.state === 'drawing' && close(r.fps, 60, 1), `60 frames a second reads 60 (${r.fps})`);
  ok(close(r.frameMs, 16.667, 0.01), 'frame time is the gap between starts');
  ok(r.worstMs < 17, `worst frame is about one frame (${r.worstMs})`);

  m = S.Meter(); last = feed(m, 30, 100);
  r = m.read(last + 3);
  ok(r.state === 'drawing' && close(r.fps, 10, 0.2) && close(r.frameMs, 100, 1e-9), `100 ms apart reads 10 (${r.fps})`);

  m = S.Meter(); m.frame(1000, 1005);
  r = m.read(1010);
  ok(r.state === 'resting' && r.fps === null && r.frameMs === null, 'one frame alone: resting, no rate');
  m = S.Meter(); last = feed(m, 20, 16.7);
  r = m.read(last + 600);
  ok(r.state === 'resting' && r.fps === null, 'a pause of 600 ms: resting, fps null (never 0)');
  r = m.read(last + 400);
  ok(r.state === 'drawing' && r.fps > 50, 'a pause of 400 ms: still drawing');
  ok(S.Meter().read(5).state === 'resting', 'no frames at all: resting');

  // two runs: frames 1 s apart do not make a run
  m = S.Meter(); m.frame(0, 2); m.frame(1000, 1002); m.frame(2000, 2002);
  ok(m.read(2005).state === 'resting', 'frames a second apart are not a run');

  // a slow frame shows in worstMs for 5 s and then leaves
  m = S.Meter(); last = feed(m, 10, 16.7, 1000);   // last start ≈ 1150
  m.frame(last + 200, last + 205);                  // a 200 ms gap
  const slowAt = last + 205;
  ok(close(m.read(slowAt).worstMs, 200, 1e-9), 'slow frame shown in worstMs');
  ok(close(m.read(slowAt + 4900).worstMs, 200, 1e-9), 'still shown after 4.9 s');
  ok(m.read(slowAt + 5100).worstMs === 0, 'gone after 5 s');
  // a slow draw on its own (long time inside the frame) counts too
  m = S.Meter(); m.frame(0, 400);
  ok(m.read(450).worstMs === 400, 'a draw that took 400 ms is the worst frame');

  // the graph is capped and ends with the newest frame
  m = S.Meter(); last = feed(m, 900, 10, 0);   // 9 s of frames
  r = m.read(last + 3);
  ok(r.graph.length === 300, `graph capped at 300 (${r.graph.length})`);
  m = S.Meter(); last = feed(m, 100, 10, 0);
  ok(m.read(last + 3).graph.length === 99, 'graph holds the gaps (99 gaps from 100 frames)');
  m = S.Meter(); last = feed(m, 200, 100, 0);       // 20 s of frames: the graph keeps the last 10 s
  ok(m.read(last + 3).graph.length <= 101, 'graph keeps the last 10 s');

  // memory. Worked out by hand:
  //  geometry A: position 100 × 3 × 4 = 1200, normal 100 × 3 × 4 = 1200, index 150 × 2 = 300      → 2700
  //  geometry B: position 10 × 3 × 4 = 120, no index                                                 → 120
  //  texture 256 × 256 × 4 = 262144 without mipmaps; texture 64 × 64 × 4 = 16384 × 4/3 = 21845.33 → 21845 with
  const M = S.memoryEstimate({
    geometries: [
      { attributes: [{ count: 100, itemSize: 3, bytesPerElement: 4 }, { count: 100, itemSize: 3, bytesPerElement: 4 }], indexCount: 150, indexBytes: 2 },
      { attributes: [{ count: 10, itemSize: 3, bytesPerElement: 4 }] },
    ],
    textures: [{ width: 256, height: 256, mipmaps: false, bytesPerPixel: 4 }, { width: 64, height: 64, mipmaps: true, bytesPerPixel: 4 }],
  });
  ok(M.geometryBytes === 2820, `geometry bytes 2820 (${M.geometryBytes})`);
  ok(M.textureBytes === 262144 + 21845, `texture bytes 283989 (${M.textureBytes})`);
  ok(M.total === 2820 + 283989, 'total is the sum');
  const E = S.memoryEstimate({ geometries: [], textures: [] });
  ok(E.total === 0 && E.geometryBytes === 0 && E.textureBytes === 0, 'empty list: 0');
  ok(S.memoryEstimate().total === 0, 'no argument: 0');
  ok(S.memoryEstimate({ geometries: [{ attributes: [{ count: NaN, itemSize: 3, bytesPerElement: 4 }] }] }).total === 0, 'a bad figure counts as 0');
  // 64-bit sizes: 3e9 bytes of geometry stays exact as a JS number
  ok(S.memoryEstimate({ geometries: [{ attributes: [{ count: 250000000, itemSize: 3, bytesPerElement: 4 }] }] }).total === 3e9, 'billions of bytes are exact');

  const en = (k, v) => ({ 'speed.meter.unit.mb': `${v.n} MB`, 'speed.meter.unit.kb': `${v.n} KB`, 'speed.meter.unit.b': `${v.n} B`, 'speed.meter.unit.gb': `${v.n} GB` }[k]);
  ok(S.bytesText(12400000, en) === '12.4 MB', `bytesText 12.4 MB (${S.bytesText(12400000, en)})`);
  ok(S.bytesText(0, en) === '0 B' && S.bytesText(1500, en) === '1.5 KB' && S.bytesText(3e9, en) === '3.0 GB', 'bytesText: 0 B, 1.5 KB, 3.0 GB');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let bad = 0;
  const ok = (c, m) => { if (!c) { bad++; console.log('FAIL', m); } else console.log('ok  ', m); };
  const close = (a, b, e) => Math.abs(a - b) <= e;
  await run({ ok, close, section: (s) => console.log('# ' + s), APP: path.join(ROOT, 'public_html/assets/apps/modelcraft/dev') });
  process.exit(bad ? 1 : 0);
}
