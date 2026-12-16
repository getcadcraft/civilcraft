#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw320-sun-shadows.mjs — MW.320 (sun shadows on plans) in the real /lab page, headless. A 5 x 4 m room, a window in the wall
 * whose outside looks south, a canopy worked out at latitude 40, then -34, louvres, fins, moving / resizing the window, the schedule,
 * save as IFC and reopen. Walls and windows are placed with the model's own operations; everything about the sunshade is done
 * through the Properties part with real clicks and typing.
 *   flock /var/lock/cmp-browser.lock timeout 900 node tools/bimcraft-test/browser-mw320-sun-shadows.mjs [--shots <dir>]     (as root)
 * MW.760 (elevations, sections, the video) runs on its own with --elev: a balcony slab over a window, the south and north elevations,
 * a section, the sheets' PDF, save and reopen, and the study as a video (read back with ffprobe).
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' - ' + d : '')); } };
const near = (a, b, e = 1) => Math.abs(a - b) <= e;
import { launch, labCookie } from '../gpu-remote/browser.mjs';
const browser = await launch({});
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true });
const problems = [], notMine = [];
const page = await ctx.newPage();
const shot = async (name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
page.on('console', (m) => { if (m.type() !== 'error') return; if (/status of 429/.test(m.text())) { notMine.push(m.text()); return; } problems.push('console: ' + m.text()); });   // 429: the site's own rate limit, many test runs at once
page.on('pageerror', (e) => { if (e.message === 'Unexpected end of input') { notMine.push(e.message); return; } problems.push('pageerror: ' + e.message + ' ' + String(e.stack || '').split('\n').slice(1, 14).join(' | ')); });
const waitStatus = (re, timeout = 60000) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout });
const settled = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return !s || (!s.busy && !s.reloading && !s.queue.length); }, null, { timeout: 90000 });
const E = '/assets/apps/bimcraft/dev/';
const txt = (sel) => page.evaluate((s) => document.querySelector(s)?.textContent ?? null, sel);
const typeIn = async (sel, v) => { await page.fill(sel, String(v)); await page.press(sel, 'Enter'); await settled(); await page.waitForTimeout(500); };
const planSym = () => page.evaluate(() => window.bimcraftPlan.view.scene.symbols.filter((s) => s.dashed?.length).map((s) => s.dashed.length));

const shadowInfo = () => page.evaluate(() => { const s = window.bimcraftPlan.view.scene.sunShadow; if (!s) return null; const xs = s.pieces.flat().map((p) => p[0]), ys = s.pieces.flat().map((p) => p[1]); return { down: s.down, n: s.pieces.length, maxX: xs.length ? Math.max(...xs) : null, minX: xs.length ? Math.min(...xs) : null, maxY: ys.length ? Math.max(...ys) : null, minY: ys.length ? Math.min(...ys) : null, holes: s.holes?.length, text: s.text, alt: s.alt, az: s.az }; });
/** MW.760: sun shadows on elevations and sections, and the study as a video. Starts from the 10 x 8 m house with its place set. */
async function elevations() {
  const tmp = os.tmpdir();
  console.log('== E1. a 600 mm balcony slab above a window in the south wall; the south elevation with Sun shadows on');
  await page.evaluate(async (E) => {
    const OPS = await import(E + 'model-ops.js'), MF = await import(E + 'model-floors.js'), RS = await import(E + 'res-sheets.js');
    const A = window.bimcraftPicture.ext, lv = A.S.data.levels[0].guid, south = A.S.data.walls.find((w) => Math.abs(w.a[1]) < 1 && Math.abs(w.b[1]) < 1);
    A.commit(OPS.placeOpening({ wall: south.guid, typeKey: 'win-fixed', offset: Math.abs(south.a[0] - 4500), face: 'left', sill: 700 }), { label: 'Window', verb: 'Placed' });
    await new Promise((r) => setTimeout(r, 2000));
    A.commit(MF.placeDrawnFloor({ storey: lv, points: [[3000, -700], [7000, -700], [7000, -100], [3000, -100]], use: 'floor', kind: 'concrete', thickness: 200, offset: 2400 }), { label: 'Balcony', verb: 'Drew' });
    await new Promise((r) => setTimeout(r, 2000));
    A.commit(RS.placeSectionLine({ level: lv, name: 'A', a: [-1000, 4000], b: [11000, 4000], look: 'left' }), { label: 'Section', verb: 'Drew' });
  }, E);
  await settled(); await page.waitForTimeout(1500);
  const openView = async (key) => {
    await page.evaluate((k) => window.bimcraftElevEdit.open(k), key);
    await page.waitForSelector('[data-ev-dialog][data-ev-key="' + key + '"]', { timeout: 30000 });
    await page.waitForSelector('[data-sun-bar]:not([hidden])', { timeout: 30000 });
    await page.waitForTimeout(800);
  };
  const setSun = async (date, minutes) => {
    await page.fill('[data-sun-pdate]', date); await page.dispatchEvent('[data-sun-pdate]', 'change'); await page.waitForTimeout(700); await settled();
    await page.evaluate((v) => { const s = document.querySelector('[data-sun-time]'); s.value = String(v); s.dispatchEvent(new Event('input', { bubbles: true })); s.dispatchEvent(new Event('change', { bubbles: true })); }, minutes);
    await page.waitForTimeout(1500); await settled(); await page.waitForTimeout(800);
  };
  const switchOn = async () => { await page.check('[data-sun-on]'); await settled(); await page.waitForTimeout(2500); await settled(); await page.waitForTimeout(800); };
  /** The shadow the view on screen holds, and a column of it at x: the first run of shaded heights under `top`. */
  const view = (xs = []) => page.evaluate((xs) => {
    const v = window.bimcraftElevEdit.state.view, sh = v?.sunShadow;
    if (!sh) return { none: true, drawn: !!document.querySelector('[data-ev-sun]') };
    const inside = (x, y) => sh.loops.reduce((n, l) => { for (let i = 0; i < l.length; i++) { const a = l[i], b = l[(i + 1) % l.length], side = (b[0] - a[0]) * (y - a[1]) - (x - a[0]) * (b[1] - a[1]); if (a[1] <= y && b[1] > y && side > 0) n++; else if (a[1] > y && b[1] <= y && side < 0) n--; } return n; }, 0) !== 0;
    const columns = xs.map((x) => { let y = 2390; while (y > 0 && !inside(x, y)) y--; const top = y; while (y > 0 && inside(x, y)) y--; return { x, top, bottom: y, depth: top - y }; });
    const cuts = (v.cuts || []).flatMap((c) => c.loops);
    let onCut = 0, cutPts = 0;
    for (const l of cuts) { const q = Array.isArray(l[0]) ? l : []; if (q.length < 3) continue; const cx = q.reduce((n, p) => n + p[0], 0) / q.length, cy = q.reduce((n, p) => n + p[1], 0) / q.length; cutPts++; if (inside(cx, cy)) onCut++; }
    let shaded = 0, all = 0;
    for (let x = v.bounds.x0 + 137; x < v.bounds.x1; x += 251) for (let y = 37; y < 2990; y += 101) { all++; if (inside(x, y)) shaded++; }
    return { loops: sh.loops.length, down: sh.down, alt: sh.alt, az: sh.az, tone: sh.tone, columns, onCut, cutPts, share: shaded / all, bounds: v.bounds, drawn: !!document.querySelector('[data-ev-sun]'), info: document.querySelector('[data-sun-info]')?.textContent };
  }, xs);
  await openView('elevation:south');
  ok(await page.locator('[data-sun-on]').isVisible() && !(await page.isChecked('[data-sun-on]')), 'the south elevation has the Sun shadows switch, off');
  ok((await view()).none === true, 'off: no shadow on the elevation');
  await switchOn(); await setSun('2026-03-21', 720);
  // the view's x for the south elevation is the model's x: the slab runs from 3000 to 7000
  let v = await view([3400, 3800]);
  ok(v.loops > 0 && v.drawn, 'a shadow is drawn on the south elevation', JSON.stringify(v).slice(0, 300));
  const want = 600 * Math.tan(v.alt * Math.PI / 180) / Math.cos((v.az - 180) * Math.PI / 180);
  for (const c of v.columns) ok(Math.abs(c.depth - want) <= 10, `slab shadow on the wall at x ${c.x}: ${c.depth} mm (600 x tan ${v.alt.toFixed(2)} / cos ${(v.az - 180).toFixed(2)} = ${want.toFixed(1)}), under the slab at ${c.top}`);
  ok(/high, direction/.test(v.info || ''), 'status line: sun height and direction', v.info);
  await page.fill('[data-sun-tone]', '60'); await page.dispatchEvent('[data-sun-tone]', 'change'); await page.waitForTimeout(2000); await settled();
  await shot('e1-south');

  console.log('== E2. a section looking north, low December sun');
  await openView(await page.evaluate(async (E) => { const RS = await import(E + 'res-sheets.js'), { ModelWriter } = await import(E + 'model-write.js'); const A = window.bimcraftPicture.ext, ed = A.ed(); return 'section:' + RS.readSectionLines(new ModelWriter(ed.W, ed.api, ed.mid)).find((s) => s.kind !== 'elevation').guid; }, E));
  const sectionKey = await page.evaluate(() => window.bimcraftElevEdit.state.key);
  await switchOn(); await setSun('2026-12-21', 540);
  v = await view();
  ok(v.loops > 0 && v.drawn && v.share > 0.02, 'the faces beyond the cut carry shadows', JSON.stringify(v).slice(0, 300));
  ok(v.cutPts > 0 && v.onCut === 0, 'none on the cut fill (' + v.cutPts + ' cut outlines)');
  await shot('e2-section');

  console.log('== E3. the north elevation is toned whole; at night nothing is drawn');
  await openView('elevation:north'); await switchOn(); await setSun('2026-03-21', 720);
  v = await view();
  ok(v.share > 0.9 && v.drawn, 'the north elevation is toned whole: ' + Math.round(v.share * 100) + ' % of the sampled wall', JSON.stringify(v).slice(0, 200));
  await shot('e3-north');
  await setSun('2026-03-21', 1380);
  v = await view();
  ok(v.down && v.loops === 0 && !v.drawn, 'at 23:00 nothing is drawn');
  ok(/sun is down.*sunrise \d+:\d\d, sunset \d+:\d\d/i.test(v.info || ''), 'the status says why', v.info);
  await setSun('2026-03-21', 720);

  console.log('== E4. the sheets and their PDF carry the elevation shadow');
  await page.click('[data-ev-close]'); await page.waitForTimeout(500);
  await page.evaluate(() => document.querySelector('[data-res-sheetsopen]').click());
  await page.waitForSelector('dialog.bc-sheets[open], dialog.bc-sh-dlg[open]', { timeout: 90000 });
  await page.waitForTimeout(3000);
  const [dp] = await Promise.all([page.waitForEvent('download', { timeout: 90000 }), page.evaluate(() => document.querySelector('[data-res-shpdf]').click())]);
  const pdfFile = path.join(tmp, 'mw760-' + process.pid + '.pdf'); await dp.saveAs(pdfFile);
  const pdf = fs.readFileSync(pdfFile, 'latin1');
  if (SHOTS) fs.copyFileSync(pdfFile, path.join(SHOTS, 'set.pdf'));
  fs.rmSync(pdfFile, { force: true });
  const fills = (pdf.match(/\n0\.4 g\n/g) || []).length;
  ok(pdf.startsWith('%PDF') && fills >= 1, 'the set PDF has the tone 60 gray (0.4 g) of the south elevation: ' + fills);
  await page.keyboard.press('Escape'); await page.waitForTimeout(500);

  console.log('== E5. save and reopen: the switch, date and time are kept');
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.evaluate(() => document.querySelector('[data-save]').click())]);
  const ifcFile = path.join(tmp, 'mw760-' + process.pid + '.ifc'); await dl.saveAs(ifcFile);
  await page.evaluate(async (E) => { const SS = await import(E + 'sun-shadows-state.js'); SS.setSunView('elevation:south', { on: false, tone: 40 }); SS.setSunTime({ date: '2026-01-05', minutes: 400 }); }, E);
  await page.setInputFiles('[data-file]', ifcFile);
  await page.waitForTimeout(3000);
  if (await page.evaluate(() => document.querySelector('[data-plan-wrap]')?.hidden)) await page.click('[data-model-toggle]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])', { timeout: 30000 }); await settled(); await page.waitForTimeout(2500);
  fs.rmSync(ifcFile, { force: true });
  await openView('elevation:south'); await page.waitForTimeout(2000);
  const back = await page.evaluate(() => ({ on: document.querySelector('[data-sun-on]').checked, date: document.querySelector('[data-sun-pdate]').value, time: window.bimcraftSunShadows.state().time.minutes, tone: document.querySelector('[data-sun-tone]').value, loops: window.bimcraftElevEdit.state.view?.sunShadow?.loops.length }));
  ok(back.on && back.date === '2026-03-21' && back.time === 720 && back.tone === '60' && back.loops > 0, 'reopened: switch on, 21 March 12:00, tone 60, shadow drawn', JSON.stringify(back));

  const study = async (out, from, to) => {
    await page.click('[data-sun-study]');
    await page.waitForSelector('[data-study][open]');
    await page.fill('[data-study-date]', '2026-03-21'); await page.fill('[data-study-from]', from); await page.fill('[data-study-to]', to); await page.fill('[data-study-step]', '120');
    await page.selectOption('[data-study-out]', out);
  };
  console.log('== E6. shadow study of the south elevation, 8:00 to 16:00 every 2 hours, as a video');
  await study('video', '08:00', '16:00');
  await shot('e6-study-dialog');
  const [dv] = await Promise.all([page.waitForEvent('download', { timeout: 90000 }), page.click('[data-study-run]')]);
  const video = path.join(SHOTS || tmp, 'study-' + process.pid + '.webm'); await dv.saveAs(video);
  ok(/shadow study\.webm$/.test(dv.suggestedFilename()), 'the file is ' + dv.suggestedFilename());
  // it plays in the browser itself: a video element reads it and seeks to each of the five frames
  const played = await page.evaluate(async (b64) => {
    const v = document.createElement('video'); v.muted = true;
    v.src = URL.createObjectURL(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], { type: 'video/webm' }));
    await new Promise((r, j) => { v.onloadeddata = r; v.onerror = () => j(new Error('does not load')); });
    const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight; const g = c.getContext('2d'), seen = [];
    for (let i = 0; i < 5; i++) { await new Promise((r) => { v.onseeked = r; v.currentTime = i / 2 + 0.25; }); g.drawImage(v, 0, 0); const d = g.getImageData(0, 0, c.width, c.height).data; let gray = 0; for (let k = 0; k < d.length; k += 4) if (d[k] > 60 && d[k] < 130) gray++; seen.push(gray); }
    return { duration: v.duration, w: v.videoWidth, h: v.videoHeight, seen };
  }, fs.readFileSync(video).toString('base64'));
  ok(Math.abs(played.duration - 2.5) < 0.01 && new Set(played.seen).size >= 3, 'it plays: 2.5 s at two frames a second, the shadow changes', JSON.stringify(played));
  try {   // where ffprobe is at hand: the frames counted
    const out = execFileSync('ffprobe', ['-v', 'error', '-count_frames', '-select_streams', 'v:0', '-show_entries', 'stream=codec_name,width,height,nb_read_frames:format=duration', '-of', 'json', video]).toString();
    ok(Number(JSON.parse(out).streams[0].nb_read_frames) === 5, 'it has 5 frames: ' + out.replace(/\s+/g, ' '));
  } catch (e) { if (e.code !== 'ENOENT') throw e; console.log('  (no ffprobe on this machine: count the frames of the kept file)'); }
  if (!SHOTS) fs.rmSync(video, { force: true });
  console.log('== E7. no encoder: it says so and the pictures still download; a sheet of small elevations');
  await page.evaluate(() => { window.__VE = window.VideoEncoder; window.VideoEncoder = undefined; });
  await study('video', '10:00', '14:00');
  await page.click('[data-study-run]'); await page.waitForTimeout(2500);
  ok(/cannot make a video/.test(await txt('[data-study-note]') || '') && await page.inputValue('[data-study-out]') === 'zip', 'a browser with no encoder says so and goes back to pictures', await txt('[data-study-note]'));
  const [dz] = await Promise.all([page.waitForEvent('download', { timeout: 90000 }), page.click('[data-study-run]')]);
  const zipFile = path.join(tmp, 'mw760-' + process.pid + '.zip'); await dz.saveAs(zipFile);
  ok(fs.readFileSync(zipFile).readUInt32LE(0) === 0x04034b50, 'the pictures download as a zip');
  fs.rmSync(zipFile, { force: true });
  await page.evaluate(() => { window.VideoEncoder = window.__VE; });
  await study('sheet', '10:00', '14:00');
  await page.click('[data-study-run]');
  await page.waitForSelector('dialog.bc-sh-dlg[open]', { timeout: 90000 });
  await page.waitForTimeout(3000);
  const titles = [...new Set((await page.evaluate(() => document.querySelector('dialog.bc-sh-dlg').innerHTML)).match(/2026-03-21 \d+:00/g) || [])];
  ok(titles.length === 3, 'the sheet shows three small elevations labeled with date and time', titles.join(', '));
  await shot('e7-study-sheet');
  await page.keyboard.press('Escape'); await page.waitForTimeout(500);
  ok(!!sectionKey, 'section view used: ' + sectionKey);
}
const t0 = Date.now();
try {
  await ctx.addCookies(labCookie());
  await page.goto(BASE + '/lab/bimcraft?space=paper&workspace=standard', { waitUntil: 'load' });
  await page.waitForSelector('[data-empty] [data-new]', { timeout: 60000 });
  await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); localStorage.setItem('cc-autofocus', 'off'); } catch (e) { /* none */ } });
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('[data-empty] [data-new]', { timeout: 60000 });
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Sun'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await waitStatus(/^New building Sun/);
  await page.waitForSelector('[data-plan-wrap]:not([hidden])');
  await settled();
  console.log('== 1. a 10 x 8 m house, 3 m high walls, a place set (latitude 47, longitude 8)');
  await page.evaluate(async (E) => {
    const OPS = await import(E + 'model-ops.js'), MW = await import(E + 'model-walls.js');
    const A = window.bimcraftPicture.ext, lv = A.S.data.levels;
    A.commit(OPS.drawWalls({ storey: lv[0].guid, segs: [{ a: [0, 0], b: [10000, 0] }, { a: [10000, 0], b: [10000, 8000] }, { a: [10000, 8000], b: [0, 8000] }, { a: [0, 8000], b: [0, 0] }], typeKey: MW.typeAt('int-2x4', 200), height: 3000 }), { label: 'Walls', verb: 'Drew' });
  }, E);
  await settled();
  await page.evaluate(async (E) => {
    const { ModelWriter } = await import(E + 'model-write.js'); const A = window.bimcraftPicture.ext;
    const comp = (deg) => { const sgn = deg < 0 ? -1 : 1; let a = Math.abs(deg); const d = Math.floor(a); a = (a - d) * 60; const m = Math.floor(a); a = (a - m) * 60; const s = Math.floor(a); return [sgn * d, sgn * m, sgn * s, Math.round((a - s) * 1e6) * sgn]; };
    A.commit((ed) => { const w = new ModelWriter(ed.W, ed.api, ed.mid); return w.run(() => { const id = ed.api.GetLineIDsWithType(ed.mid, ed.W.IFCSITE).get(0); const s = w.touch(id); s.RefLatitude = comp(47); s.RefLongitude = comp(8); w.write(s); return { id }; }); }, { label: 'Place', verb: 'Set' });
  }, E);
  await settled();
  await page.evaluate(() => window.bimcraftPicture.ext.fitPlan());
  ok(await page.locator('[data-sun-on]').count() === 1, 'the plan view bar has the Sun shadows switch');
  ok(await shadowInfo() === null, 'off: no shadow in the scene');

  if (process.argv.includes('--elev')) await elevations(); else {
  console.log('== 2. switch on, 21 June 15:00: the shadow lies east, not inside the walls');
  await page.check('[data-sun-on]'); await settled(); await page.waitForTimeout(500);
  await page.fill('[data-sun-pdate]', '2026-06-21'); await page.dispatchEvent('[data-sun-pdate]', 'change');
  await page.evaluate(() => { const s = document.querySelector('[data-sun-time]'); s.value = '900'; s.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.waitForTimeout(600);
  let s1 = await shadowInfo();
  ok(s1 && !s1.down && s1.n > 0, 'a shadow is in the scene', JSON.stringify(s1));
  ok(s1 && s1.maxX > 10000 + 1500, 'it reaches east of the house (x > 11.5 m): ' + s1?.maxX);
  ok(await page.evaluate(() => window.bimcraftPlan.view.scene.sunShadow.merged), 'the shadow is merged into outlines, the footprint taken out');
  ok(/high, direction/.test(await txt('[data-sun-info]') || ''), 'status line: sun height and direction', await txt('[data-sun-info]'));
  ok(/Project place 47\.000°, 8\.000°; true north \d+(\.\d)?° from project north/.test(await txt('[data-sun-site]') || ''), 'the project place and true north are shown, read only', await txt('[data-sun-site]'));
  await shot('1-shadow-1500');
  const px = await page.evaluate(() => { const v = window.bimcraftPlan.view, c = v.canvas, r = c.getBoundingClientRect(); const dpr = v.dpr || 1; const p = v.toScreen([5000 + 7000, 4000]); const d = c.getContext('2d').getImageData(Math.round(p.x * dpr), Math.round(p.y * dpr), 1, 1).data; const q = v.toScreen([5000, 4000]); const i = c.getContext('2d').getImageData(Math.round(q.x * dpr), Math.round(q.y * dpr), 1, 1).data; return { east: [...d], inside: [...i] }; });
  ok(px.east[0] < 200 && px.east[0] === px.east[1], 'canvas: a gray pixel east of the house', JSON.stringify(px));
  ok(px.inside[0] > 200 && px.inside[2] > px.inside[0], 'canvas: no shadow inside the walls', JSON.stringify(px));

  console.log('== 3. drag the time: the shadow swings and lengthens toward evening; past sunset it goes');
  const lens = [];
  for (const m of [720, 900, 1080, 1200]) {
    await page.evaluate((v) => { const s = document.querySelector('[data-sun-time]'); s.value = String(v); s.dispatchEvent(new Event('input', { bubbles: true })); }, m);
    await page.waitForTimeout(500);
    const i = await shadowInfo(); lens.push(i); console.log('   ', m, JSON.stringify({ n: i.n, maxX: i.maxX, maxY: i.maxY, minY: i.minY, down: i.down }));
  }
  ok(lens[2].maxX - 10000 > lens[1].maxX - 10000 && lens[1].maxX - 10000 > 0, '15:00 shadow is longer toward 18:00', lens.map((l) => Math.round(l.maxX)).join(','));
  ok(lens[0].minY < 0 || lens[0].maxY > 0, 'noon: a shadow lies on the ground');
  await page.evaluate(() => { const s = document.querySelector('[data-sun-time]'); s.value = '1380'; s.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.waitForTimeout(500);
  const dn = await shadowInfo();
  ok(dn && dn.down && dn.n === 0, 'at 23:00 the shadow is gone');
  ok(/sunrise \d+:\d\d, sunset \d+:\d\d/i.test(await txt('[data-sun-info]') || ''), 'status line gives sunrise and sunset', await txt('[data-sun-info]'));
  await shot('2-sun-down');

  console.log('== 4. tone and switch off');
  await page.evaluate(() => { const s = document.querySelector('[data-sun-time]'); s.value = '900'; s.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.fill('[data-sun-tone]', '70'); await page.dispatchEvent('[data-sun-tone]', 'change'); await page.waitForTimeout(500);
  const px2 = await page.evaluate(() => { const v = window.bimcraftPlan.view, c = v.canvas, dpr = v.dpr || 1; const p = v.toScreen([12000, 4000]); return [...c.getContext('2d').getImageData(Math.round(p.x * dpr), Math.round(p.y * dpr), 1, 1).data]; });
  ok(px2[0] < 110, 'tone 70 %: the gray is darker', JSON.stringify(px2));
  console.log('== 4b. kept in the file (switch, tone, date and time), and the PDF and DXF scene carries the shadow');
  const kept = await page.evaluate(async (E) => { const { ModelWriter } = await import(E + 'model-write.js'); const A = window.bimcraftPicture.ext, ed = A.ed(); const w = new ModelWriter(ed.W, ed.api, ed.mid); const { ids } = await import(E + 'ifc-util.js'); return w.readPset(ids(w.api, w.mid, 'IFCPROJECT')[0], 'CadCraft_ViewSun'); }, E);
  ok(kept && Object.values(kept).some((v) => /^1\|70$/.test(String(v))) && /^2026-06-21\|900$/.test(String(kept._when)), 'the file keeps on|tone and date|time', JSON.stringify(kept));
  const cad = await page.evaluate(async (E) => { const PC = await import(E + 'plan-cad.js'); return Object.keys(PC.CAD_LAYERS).includes('A-SUNS'); }, E);
  ok(cad, 'DXF/DWG layer A-SUNS exists');
  await page.uncheck('[data-sun-on]'); await page.waitForTimeout(1200);
  ok(await shadowInfo() === null, 'off again: no shadow', JSON.stringify([await shadowInfo(), await page.evaluate(() => window.bimcraftSunShadows.state()), await page.evaluate(() => document.querySelector('[data-sun-on]').checked)]));
  console.log('== 5. the PDF and the DXF the plan writes carry the shadow; save as IFC and reopen keeps the switch, date and time');
  const tmp = os.tmpdir();
  await page.check('[data-sun-on]'); await settled(); await page.waitForTimeout(500);
  await page.fill('[data-sun-pdate]', '2026-12-21'); await page.dispatchEvent('[data-sun-pdate]', 'change');
  await page.waitForTimeout(600);
  await page.fill('[data-sun-tone]', '60'); await page.dispatchEvent('[data-sun-tone]', 'change'); await page.waitForTimeout(600);
  await page.evaluate(() => { const s = document.querySelector('[data-sun-time]'); s.value = '720'; s.dispatchEvent(new Event('input', { bubbles: true })); s.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.waitForTimeout(1200); await settled();
  const [dpdf] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.evaluate(() => document.querySelector('[data-model-print]').click())]);
  const pdfFile = path.join(tmp, 'mw320-' + process.pid + '.pdf'); await dpdf.saveAs(pdfFile);
  const pdf = fs.readFileSync(pdfFile, 'latin1'); fs.rmSync(pdfFile, { force: true });
  ok(pdf.startsWith('%PDF') && /\n0\.4 g\n[\s\S]{0,4000}?f Q/.test(pdf), 'the PDF has the shadow: gray fill at tone 60 (0.4 g)', pdf.length + ' bytes; W*:' + (pdf.match(/W\* n/g) || []).length);
  const sc5 = await shadowInfo();
  ok(sc5 && !sc5.down && sc5.n > 0 && sc5.maxY > 8000 + 3000, 'December noon: the shadow lies north of the house (northern place)', JSON.stringify(sc5));
  await page.evaluate(() => { try { localStorage.setItem('bimcraft.cad.format', 'dxf'); } catch (e) { /* none */ } });
  await page.evaluate(() => document.querySelector('[data-model-cad]').click());
  await page.waitForSelector('[data-cad-dlg][open]', { timeout: 10000 });
  await page.selectOption('[data-cad-format]', 'dxf');
  const [ddxf] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click('[data-cad-save]')]);
  const dxfFile = path.join(tmp, 'mw320-' + process.pid + '.dxf'); await ddxf.saveAs(dxfFile);
  const dxf = fs.readFileSync(dxfFile, 'latin1'); fs.rmSync(dxfFile, { force: true });
  const hatches = dxf.split(/\r?\n/).reduce((n, l, i, a) => n + (l.trim() === 'HATCH' ? 1 : 0), 0);
  ok(/A-SUNS/.test(dxf) && hatches >= 1, 'the DXF has solid hatches (' + hatches + ') and the layer A-SUNS');
  const lines = dxf.split(/\r?\n/); let onSuns = 0; for (let i = 0; i < lines.length - 3; i++) if (lines[i].trim() === 'HATCH') { const seg = lines.slice(i, i + 12).map((x) => x.trim()); if (seg.includes('A-SUNS')) onSuns++; }
  ok(onSuns >= 1, 'a HATCH entity sits on the layer A-SUNS (' + onSuns + ')');
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.evaluate(() => document.querySelector('[data-save]').click())]);
  const ifcFile = path.join(tmp, 'mw320-' + process.pid + '.ifc'); await dl.saveAs(ifcFile);
  ok(/CadCraft_ViewSun/.test(fs.readFileSync(ifcFile, 'latin1')), 'the saved IFC carries CadCraft_ViewSun');
  await page.evaluate(async (E) => { const SS = await import(E + 'sun-shadows-state.js'); SS.setSunView(window.bimcraftPicture.ext.annoKey(), { on: false, tone: 40 }); SS.setSunTime({ date: '2026-01-05', minutes: 400 }); }, E);   // forget it in this session: only the file may bring it back
  await page.setInputFiles('[data-file]', ifcFile);
  await page.waitForTimeout(3000);
  if (await page.evaluate(() => document.querySelector('[data-plan-wrap]')?.hidden)) await page.click('[data-model-toggle]');   // the file opens in 3D: open the plan
  await page.waitForSelector('[data-plan-wrap]:not([hidden])', { timeout: 30000 }); await settled(); await page.waitForTimeout(1500);
  await settled(); await page.waitForTimeout(2000);
  console.log('   status:', await txt('[data-status]'), '| plan wrap hidden:', await page.evaluate(() => document.querySelector('[data-plan-wrap]')?.hidden)); await shot('5-reopened');
  await page.waitForTimeout(500);
  const back = await page.evaluate(() => ({ st: window.bimcraftSunShadows?.state(), on: document.querySelector('[data-sun-on]')?.checked, date: document.querySelector('[data-sun-pdate]')?.value, tone: document.querySelector('[data-sun-tone]')?.value, sh: !!window.bimcraftPlan?.view?.scene?.sunShadow }));
  ok(back.on && back.date === '2026-12-21' && back.st?.time?.minutes === 720 && back.tone === '60' && back.sh, 'reopened: switch on, 21 Dec, 12:00, tone 60, shadow drawn', JSON.stringify(back));
  fs.rmSync(ifcFile, { force: true });
  console.log('== 6. shadow study: 21 June 8:00 to 18:00 every 2 hours as pictures in a zip');
  await page.click('[data-model-layout="plan"]').catch(() => {});
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  await page.fill('[data-sun-pdate]', '2026-06-21'); await page.dispatchEvent('[data-sun-pdate]', 'change'); await page.waitForTimeout(2500); await settled();
  await page.click('[data-sun-study]');
  await page.waitForSelector('[data-study][open]');
  await page.fill('[data-study-date]', '2026-06-21'); await page.fill('[data-study-from]', '08:00'); await page.fill('[data-study-to]', '18:00'); await page.fill('[data-study-step]', '120');
  await shot('6-study-dialog');
  const [dz] = await Promise.all([page.waitForEvent('download', { timeout: 90000 }), page.click('[data-study-run]')]);
  const zipFile = path.join(tmp, 'mw320-' + process.pid + '.zip'); await dz.saveAs(zipFile);
  const zip = fs.readFileSync(zipFile);
  const pics = [];
  for (let o = 0; o + 30 < zip.length && zip.readUInt32LE(o) === 0x04034b50;) {
    const size = zip.readUInt32LE(o + 18), nl = zip.readUInt16LE(o + 26), el = zip.readUInt16LE(o + 28), name = zip.subarray(o + 30, o + 30 + nl).toString();
    pics.push({ name, data: zip.subarray(o + 30 + nl + el, o + 30 + nl + el + size) }); o += 30 + nl + el + size;
  }
  fs.rmSync(zipFile, { force: true });
  ok(pics.length === 6 && pics[0].name === 'shadow-01-2026-06-21-0800.png' && pics[5].name === 'shadow-06-2026-06-21-1800.png', 'six numbered pictures: ' + pics.map((p) => p.name).join(', '));
  ok(pics.every((p) => p.data.subarray(1, 4).toString() === 'PNG') && new Set(pics.map((p) => p.data.length + ':' + p.data.readUInt32BE(16))).size >= 5, 'each is its own PNG (the shadow turns)');
  if (SHOTS) for (const p of pics) fs.writeFileSync(path.join(SHOTS, p.name), p.data);

  console.log('== 7. shadow study, 9 to 17 every 2 hours, as a sheet');
  await page.click('[data-sun-study]');
  await page.waitForSelector('[data-study][open]');
  await page.fill('[data-study-date]', '2026-06-21'); await page.fill('[data-study-from]', '09:00'); await page.fill('[data-study-to]', '17:00'); await page.fill('[data-study-step]', '120');
  await page.selectOption('[data-study-out]', 'sheet');
  await page.click('[data-study-run]');
  await page.waitForSelector('dialog.bc-sh-dlg[open]', { timeout: 90000 });
  await page.waitForTimeout(2500);
  const sheetText = await page.evaluate(() => document.querySelector('dialog.bc-sh-dlg').innerHTML);
  const titles = [...new Set(sheetText.match(/2026-06-21 \d+:00/g) || [])];
  ok(titles.length === 5, 'the sheet shows five small plans labeled with date and time', titles.join(', '));
  await shot('7-study-sheet');
  const [dsp] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.evaluate(() => { const b = [...document.querySelectorAll('dialog.bc-sh-dlg button')].find((x) => x.value === 'pdf' || /PDF/.test(x.textContent)); b.click(); })]);
  const shFile = path.join(tmp, 'mw320-' + process.pid + '-sheet.pdf'); await dsp.saveAs(shFile);
  const shPdf = fs.readFileSync(shFile, 'latin1');
  if (SHOTS) fs.copyFileSync(shFile, path.join(SHOTS, 'study-sheet.pdf'));
  fs.rmSync(shFile, { force: true });
  ok((shPdf.match(/\n0\.4 g\n/g) || []).length >= 5, 'the sheet PDF carries five gray shadows', String((shPdf.match(/\n0\.4 g\n/g) || []).length));
  await page.keyboard.press('Escape'); await page.waitForTimeout(500);

  console.log('== 8. a higher part casts onto a lower flat roof, on the roof plan');
  await page.evaluate(async (E) => {
    const OPS = await import(E + 'model-ops.js'), MW = await import(E + 'model-walls.js'), MF = await import(E + 'model-floors.js');
    const A = window.bimcraftPicture.ext;
    A.commit(OPS.newLevel({ name: 'Level 2', elevation: 3000, height: 3000 }), { label: 'Level', verb: 'Added' });
    await new Promise((r) => setTimeout(r, 1500));
    const lv = A.S.data.levels.find((l) => Math.abs(l.elevation - 3000) < 1);
    A.commit(OPS.drawWalls({ storey: lv.guid, segs: [{ a: [0, 0], b: [4000, 0] }, { a: [4000, 0], b: [4000, 8000] }, { a: [4000, 8000], b: [0, 8000] }, { a: [0, 8000], b: [0, 0] }], typeKey: MW.typeAt('int-2x4', 200), height: 3000 }), { label: 'Walls', verb: 'Drew' });
    await new Promise((r) => setTimeout(r, 1500));
    A.commit(MF.placeDrawnFloor({ storey: lv.guid, points: [[4000, 0], [10000, 0], [10000, 8000], [4000, 8000]], use: 'roof', kind: 'concrete', thickness: 200, offset: 200 }), { label: 'Flat roof', verb: 'Drew' });
  }, E);
  await settled(); await page.waitForTimeout(1500);
  await page.evaluate(() => { const A = window.bimcraftPicture.ext; A.goLevel(A.S.data.levels.find((l) => Math.abs(l.elevation - 3000) < 1).id); });
  await settled(); await page.waitForTimeout(800);
  await page.check('[data-sun-on]'); await settled(); await page.waitForTimeout(1500);
  await page.evaluate(() => { const s = document.querySelector('[data-sun-time]'); s.value = '900'; s.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.waitForTimeout(1200); await settled();
  const roof = await page.evaluate(() => {
    const s = window.bimcraftPlan.view.scene.sunShadow;
    const wind = (pt) => s.pieces.reduce((n, l) => { for (let i = 0; i < l.length; i++) { const a = l[i], b = l[(i + 1) % l.length]; const side = (b[0] - a[0]) * (pt[1] - a[1]) - (pt[0] - a[0]) * (b[1] - a[1]); if (a[1] <= pt[1] && b[1] > pt[1] && side > 0) n++; else if (a[1] > pt[1] && b[1] <= pt[1] && side < 0) n--; } return n; }, 0) !== 0;
    return { near: wind([4500, 4000]), far: wind([9700, 4000]), ground: wind([11000, 4000]), n: s.pieces.length };
  });
  ok(roof.near && !roof.far, 'the two-storey part casts onto the lower roof at 15:00 (beside it in shadow, the far edge lit)', JSON.stringify(roof));
  await page.evaluate(() => window.bimcraftPicture.ext.fitPlan()); await page.waitForTimeout(600);
  await shot('8-lower-roof');

  console.log('== 9. 3D view: the sun path, the three arcs and ticks; drag the sun to move the plan shadow');
  await page.evaluate(() => { const A = window.bimcraftPicture.ext; A.goLevel(A.S.data.levels.find((l) => Math.abs(l.elevation) < 1).id); });
  await settled(); await page.waitForTimeout(800);
  await page.click('[data-model-layout="split"]'); await settled(); await page.waitForTimeout(1500);
  if (!(await page.isChecked('[data-sun-on]'))) await page.check('[data-sun-on]');
  await page.evaluate(() => { const s = document.querySelector('[data-sun-time]'); s.value = '600'; s.dispatchEvent(new Event('input', { bubbles: true })); s.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.waitForTimeout(2500); await settled();
  const own = await page.evaluate(() => ({ time: document.querySelector('[data-time-set]')?.value, date: document.querySelector('.bc-looks-l [data-sun-date]')?.value }));
  ok(own.time === '10' && own.date === '2026-06-21', "path off: the 3D view's own sun took the plan's date and time", JSON.stringify(own));
  await page.click('[data-sun-path]'); await page.waitForTimeout(2500); await settled();
  const pathInfo = () => page.evaluate(() => window.bimcraftSunShadows.path());
  let P = await pathInfo();
  ok(P.on && P.path && P.arcs.june > 60 && P.arcs.december > 30 && P.arcs.equinox > 50 && P.arcs.day > 60, 'the arcs of 21 June, 21 December, the equinox and the chosen day are drawn', JSON.stringify(P.arcs));
  ok(P.ticks.length >= 14 && P.ticks.includes(12), 'hour ticks with numbers: ' + P.ticks.join(' '));
  ok(P.firstDir[0] * P.eastDir[0] + P.firstDir[2] * P.eastDir[2] > 0, 'the arc rises in the east (northern place)');
  ok(P.sun && P.exact, 'the sun disc is up and the 3D light follows it');
  const planSun = /Sun (\d+)° high, direction (\d+)°/.exec(await txt('[data-sun-info]') || '');
  ok(planSun && Math.abs(Number(planSun[1]) - P.said.elevation) <= 1 && Math.abs(Number(planSun[2]) - P.said.azimuth) <= 1, 'the 3D readout and the plan give the same height and direction', JSON.stringify([planSun?.slice(1), P.said]));
  ok(await page.evaluate(() => document.querySelector('.bc-looks-l [data-sun-date]')?.value) === '2026-06-21', "the 3D view's own date is the same date");
  ok(/sunrise \d+:\d\d, sunset \d+:\d\d/.test(await txt('[data-sunpath-out]') || ''), 'sunrise and sunset beside it', await txt('[data-sunpath-out]'));
  await shot('9-sunpath');
  const before = await shadowInfo();
  const target = P.points.find((p) => p.minutes === 900);
  await page.mouse.move(P.sun.x, P.sun.y); await page.mouse.down();
  await page.mouse.move((P.sun.x + target.x) / 2, (P.sun.y + target.y) / 2, { steps: 5 });
  await page.mouse.move(target.x, target.y, { steps: 8 }); await page.mouse.up();
  await page.waitForTimeout(3000); await settled();
  const st = await page.evaluate(() => window.bimcraftSunShadows.state()), after = await shadowInfo();
  ok(Math.abs(st.time.minutes - 900) <= 30, 'dragged to 15:00: the time is ' + st.time.minutes);
  ok(after && before && after.maxX > before.maxX + 1000, 'the plan shadow moved east with it: ' + Math.round(before?.maxX) + ' -> ' + Math.round(after?.maxX));
  await shot('10-dragged');
  await page.click('[data-sun-path]'); await page.waitForTimeout(800);
  P = await pathInfo();
  ok(!P.on, 'Sun path off again');
  }
  console.log('== done in ' + Math.round((Date.now() - t0) / 1000) + ' s');
} catch (e) { fail++; console.log('FAIL exception: ' + e.message.split('\n')[0]); await shot('zz-fail').catch(() => {}); }
await browser.close();
if (problems.length) { fail++; console.log('PROBLEMS:\n  ' + problems.slice(0, 8).join('\n  ')); }
if (notMine.length) console.log('not counted: ' + notMine.length + ' (rate limit or a cut download)');
console.log(`browser mw320: ${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
