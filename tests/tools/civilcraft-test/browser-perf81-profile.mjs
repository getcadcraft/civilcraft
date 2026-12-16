#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// time-limit: 900
/**
 * browser-perf81-profile.mjs — PERF.81: where CivilCraft's main thread goes while a person pans, zooms and hovers over a big
 * survey with a web map layer under it (s-2887). In the real /lab page:
 *   - opens a survey project (default survey-500k), gives it a Lambert system in US feet (so the web map is reprojected,
 *     as for a state-plane project), turns "Map layers from the internet" on and adds an XYZ layer served by a stand-in
 *     (page.route: generated 256 px PNG tiles, nothing leaves the machine);
 *   - drags the plan (real mouse events) and rolls the wheel, recording every frame's time (rAF), the long tasks and a CPU
 *     profile; prints the frame times and the functions that took the most time.
 *   VPS:  flock tmp/pf11-browser.lock nice -n 10 node tools/civilcraft-test/browser-perf81-profile.mjs [--file f] [--no-map] [--width ft] [--json out.json]
 * Ends with "N passed, M failed" (it checks only that the run completed without page errors and that tiles were drawn).
 */
import fs from 'node:fs';
import zlib from 'node:zlib';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const FILE = arg('--file') || '/var/www/CADCRAFT/testfiles/generated/civil/survey-500k.civilcraft.json';
const NOMAP = process.argv.includes('--no-map'), WIDTH = Number(arg('--width') || 3000), JSON_OUT = arg('--json');
let pass = 0, fail = 0;
const check = (ok, what) => { if (ok) pass++; else fail++; console.log((ok ? 'ok   ' : 'FAIL ') + what); };

// a 256 px PNG whose colour depends on z/x/y (so tiles differ), made once per tile
function png(r, g, b) {
  const W = 256, raw = Buffer.alloc((W * 3 + 1) * W);
  for (let y = 0; y < W; y++) { raw[y * (W * 3 + 1)] = 0; for (let x = 0; x < W; x++) { const o = y * (W * 3 + 1) + 1 + x * 3, k = ((x >> 4) + (y >> 4)) & 1 ? 0 : 24; raw[o] = (r + k) & 255; raw[o + 1] = (g + k) & 255; raw[o + 2] = (b + k) & 255; } }
  const crcT = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crcT[n] = c >>> 0; }
  const crc = (buf) => { let c = 0xffffffff; for (const v of buf) c = crcT[(c ^ v) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(W, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

const browser = await launch({ args: ['--js-flags=--max-old-space-size=8000'] });
const out = { file: FILE.split('/').pop(), map: !NOMAP };
try {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => {
    try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-hw-share', 'off'); } catch { /* */ }
    window.__lt = []; try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lt.push([e.startTime, e.duration]); }).observe({ type: 'longtask', buffered: true }); } catch { /* */ }
  });
  let tiles = 0;
  await ctx.route('https://tiles.perf81.test/**', (r) => {
    const m = /\/(\d+)\/(\d+)\/(\d+)\.png/.exec(r.request().url()) || [0, 0, 0, 0];
    tiles++;
    return r.fulfill({ status: 200, contentType: 'image/png', headers: { 'Access-Control-Allow-Origin': '*' }, body: png(m[2] * 37, m[3] * 53, m[1] * 11) });
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 300)));
  await page.goto(BASE + '/lab/civilcraft', { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => window.civilcraft?.project, null, { timeout: 120000 });
  await page.waitForTimeout(1500);
  await page.setInputFiles('[data-file]', FILE);
  await page.waitForFunction(() => !!performance.getEntriesByName('cv-open:shown').length, null, { timeout: 600000 });
  await page.waitForTimeout(3000);
  out.points = await page.evaluate(() => window.civilcraft.project.pointTable.count);
  if (!NOMAP) {
    await page.evaluate(() => window.civilcraft.command('basemap'));   // loads the GIS modules (map layers) as the menu does
    await page.waitForTimeout(3000);
    await page.keyboard.press('Escape');
    const r = await page.evaluate(() => {
      const c = window.civilcraft, p = c.project;
      p.change('perf81 crs', (st) => { st.crs = { code: 0, name: 'PERF.81 test Lambert (US feet)', proj4: '+proj=lcc +lat_1=33.88 +lat_2=32.78 +lat_0=32.17 +lon_0=-116.25 +x_0=0 +y_0=0 +ellps=GRS80 +units=us-ft +no_defs', unit: 'ftUS', local: null }; });
      try { c.settings.internet = true; } catch { /* */ }
      p.change('perf81 map', (st) => {
        st.gis = st.gis || {}; st.gis.maps = [...(st.gis.maps || []), { id: 'm81', name: 'perf81 tiles', kind: 'xyz', url: 'https://tiles.perf81.test/{z}/{x}/{y}.png', subdomains: '', crsCode: 3857, crsName: 'WGS 84 / Pseudo-Mercator', crsProj4: '+proj=merc +a=6378137 +b=6378137 +lat_ts=0 +lon_0=0 +x_0=0 +y_0=0 +k=1 +units=m +nadgrids=@null +wktext +no_defs', crsUnit: 'm', opacity: 1, visible: true, attribution: 'perf81' }];
      });
      return { internet: c.settings.internet, maps: p.state.gis.maps.length };
    });
    out.setup = r;
  }
  // zoom to a WIDTH-ft window in the middle of the survey
  await page.evaluate((W) => { const v = window.civilcraft.view, T = window.civilcraft.project.pointTable, b = T.blocks[Math.floor(T.blocks.length / 2)], p = T.rowGet(b, b.n >> 1); v.cx = p.x; v.cy = p.y; v.zoom = v.w / W; v.invalidate(true); }, WIDTH);
  await page.waitForTimeout(5000);   // tiles arrive
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 500 });
  const box = await page.evaluate(() => { const r = document.querySelector('[data-over]').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
  await page.evaluate(() => { window.__fr = []; let last = performance.now(); const f = (t) => { window.__fr.push(t - last); last = t; if (window.__frOn) requestAnimationFrame(f); }; window.__frOn = true; requestAnimationFrame(f); });
  const lt0 = await page.evaluate(() => window.__lt.length);
  await cdp.send('Profiler.start');
  const t0 = Date.now();
  // pan: four drags of 60 steps
  const cx = box.x + box.w / 2, cy = box.y + box.h / 2;
  for (const [dx, dy] of [[300, 0], [0, 200], [-300, 0], [0, -200]]) {
    await page.mouse.move(cx, cy); await page.mouse.down({ button: 'middle' });
    await page.mouse.move(cx + dx, cy + dy, { steps: 60 });
    await page.mouse.up({ button: 'middle' });
  }
  // zoom: 12 wheel steps in, 12 out
  await page.mouse.move(cx, cy);
  for (let i = 0; i < 24; i++) { await page.mouse.wheel(0, i < 12 ? -120 : 120); await page.waitForTimeout(16); }
  // hover: 200 moves
  for (let i = 0; i < 200; i++) await page.mouse.move(box.x + 50 + (i * 37) % (box.w - 100), box.y + 50 + (i * 53) % (box.h - 100));
  const wall = Date.now() - t0;
  const { profile } = await cdp.send('Profiler.stop');
  const fr = await page.evaluate(() => { window.__frOn = false; return window.__fr.slice(1); });
  const lt = await page.evaluate((n) => window.__lt.slice(n), lt0);
  const sorted = [...fr].sort((a, b) => a - b), q = (p) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];
  out.frames = { n: fr.length, median: q(0.5), p95: q(0.95), max: sorted[sorted.length - 1], over50: fr.filter((x) => x > 50).length, wallMs: wall };
  out.longTasks = { n: lt.length, blockedMs: Math.round(lt.reduce((a, x) => a + x[1], 0)), longest: Math.round(lt.reduce((a, x) => Math.max(a, x[1]), 0)) };
  const self = new Map(), byId = new Map(profile.nodes.map((n) => [n.id, n]));
  let total = 0;
  profile.samples.forEach((id, i) => { const cf = byId.get(id)?.callFrame; if (!cf) return; const k = (cf.functionName || '(anonymous)') + ' @ ' + cf.url.replace(/\?.*$/, '').replace(/^.*\/(dev|assets)\//, '') + ':' + (cf.lineNumber + 1); const d = profile.timeDeltas[i] || 0; total += d; self.set(k, (self.get(k) || 0) + d); });
  out.top = [...self.entries()].filter(([k]) => !/^\((idle|root)\)/.test(k)).sort((a, b) => b[1] - a[1]).slice(0, 18).map(([k, v]) => [Math.round(v / 1000), k]);
  out.tiles = tiles;
  console.log(`${out.file}: ${out.points.toLocaleString('en-US')} points, map ${out.map ? 'on (' + tiles + ' tiles served)' : 'off'}, view ${WIDTH} ft wide`);
  console.log(`frames while panning, zooming, hovering (${(wall / 1000).toFixed(1)} s): ${out.frames.n}, median ${out.frames.median.toFixed(1)} ms, 95th ${out.frames.p95.toFixed(1)} ms, slowest ${out.frames.max.toFixed(0)} ms, ${out.frames.over50} over 50 ms`);
  console.log(`long tasks: ${out.longTasks.n}, ${out.longTasks.blockedMs} ms blocked, longest ${out.longTasks.longest} ms`);
  console.log('main thread self time (ms):'); for (const [ms, k] of out.top) console.log(`  ${String(ms).padStart(6)}  ${k}`);
  if (JSON_OUT) fs.writeFileSync(JSON_OUT, JSON.stringify(out, null, 1));
  check(NOMAP || tiles > 0, 'map tiles were asked for and drawn');
  check(!errors.length, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
} catch (e) { fail++; console.log('FAIL ' + (e.stack || e).toString().slice(0, 800)); }
finally { await browser.close(); }
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
