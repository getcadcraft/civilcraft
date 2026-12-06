#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-photo-match.mjs — Match photo (0.13 MW.23) in headless Chromium on /lab/modelcraft, with real mouse drags.
 * A 4 x 3 x 2.5 box is drawn from a known camera (fov 40) and exported as a picture; Match photo is run on that picture, the guide lines
 * dragged onto the box's edges and the origin onto its corner, the scale from the 4 m edge. Checks: solved lens, eye distance, the box's eight
 * corners in the matched view against the photo (pixels), the blue pair and the principal point, a cropped copy (two and three pairs), a
 * front-on picture refused in words, Done saves a scene, save and reopen, orbit hides the photo, the scene brings it back, undo and redo.
 *   node tools/modelcraft-test/browser-photo-match.mjs [--out <dir>] [--keep-admin]
 * Run as root. Shots in tmp/shots/photo-match.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(arg('--out', path.join(REPO, 'tmp/shots/photo-match')));
const STATE = path.join(REPO, 'tmp/photo-match-browser-state.json');
const KEEP_ADMIN = process.argv.includes('--keep-admin');
fs.mkdirSync(OUT, { recursive: true });

const { chromium } = createRequire(path.join(REPO, 'tools/modelcraft-test/package.json'))('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const adminPhp = path.join(REPO, 'tools/modelcraft-test/admin.php');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

let pass = 0, fail = 0;
const ok = (c, what, detail = '') => { if (c) { pass++; console.log('  ok    ' + what + (detail ? ' (' + detail + ')' : '')); } else { fail++; console.log('  FAIL  ' + what + (detail ? ' — ' + detail : '')); } };

async function signedInContext(opts) {
  if (fs.existsSync(STATE)) {
    const c = await browser.newContext({ ...opts, storageState: STATE, acceptDownloads: true });
    const p = await c.newPage();
    const r = await p.goto(BASE + '/lab/modelcraft', { waitUntil: 'domcontentloaded' });
    const okLab = r && r.status() === 200 && p.url().includes('/lab/modelcraft');
    await p.close();
    if (okLab) return c;
    await c.close();
  }
  const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'up'], { encoding: 'utf8' }));
  const c = await browser.newContext({ ...opts, acceptDownloads: true });
  const p = await c.newPage();
  await p.goto(BASE + '/admin/login', { waitUntil: 'domcontentloaded' });
  await p.fill('input[name="email"]', admin.email);
  await p.fill('input[name="password"]', admin.password);
  await Promise.all([p.waitForNavigation(), p.click('form button[type="submit"]')]);
  await c.storageState({ path: STATE });
  fs.chmodSync(STATE, 0o600);
  await p.close();
  return c;
}



const msg = (page) => page.evaluate(() => document.querySelector('[data-pm-msg]')?.textContent || '');
const T = (page) => page.evaluate(() => { const s = window.modelcraft.photoMatch?.state(); return s ? { mode: s.mode, ok: s.sol?.ok, fov: s.sol?.fov, eye: s.sol?.eye, po: s.sol?.quality?.principalOffset, rms: s.sol?.error, code: s.sol?.code } : null; });
const BOX = { x: 4, y: 3, z: 2.5 };
const corners = []; for (const x of [0, BOX.x]) for (const y of [0, BOX.y]) for (const z of [0, BOX.z]) corners.push([x, y, z]);

const buildBox = (page) => page.evaluate(async () => {
  const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
  const M = await import(Object.entries(map).find(([k]) => /\/modelcraft\/dev\/model\.js/.test(k))[1]);
  const mc = window.modelcraft, m = mc.model;
  m.change('box', (mm) => {
    M.addPolygon(mm.root, M.rectPts([0, 0, 0], [1, 0, 0], [0, 1, 0], 4, 3));
    const f = [...mm.root.faces.keys()].pop();
    M.pushPull(mm.root, f, 2.5);
  });
  mc.afterHistory();
  mc.view.style = { ...mc.view.style, edges: true, shadows: false, mode: 'shaded' };
});
const setCam = (page, c) => page.evaluate((c) => { const mc = window.modelcraft; mc.cam.up = null; mc.cam.persp = true; mc.cam.eye = c.eye; mc.cam.target = c.target; mc.cam.fov = c.fov; mc.view.invalidate(); mc.view.draw(); }, c);
/** The view as a PNG file in OUT, with the true photo pixel of each box corner. crop = [dx, dy, w, h] cuts the picture. */
const makePhoto = (page, file, crop = null) => page.evaluate(async (crop) => {
  const mc = window.modelcraft, blob = await mc.view.png(1);
  const bmp = await createImageBitmap(blob);
  const w = bmp.width, hh = bmp.height, k = w / mc.view.w;
  const pts = [];
  for (const x of [0, 4]) for (const y of [0, 3]) for (const z of [0, 2.5]) { const s = mc.cam.project([x, y, z]); pts.push([s[0] * k, s[1] * k]); }
  let out = blob, ow = w, oh = hh;
  if (crop) {
    const cv = document.createElement('canvas'); cv.width = crop[2]; cv.height = crop[3];
    cv.getContext('2d').drawImage(bmp, -crop[0], -crop[1]);
    out = await new Promise((r) => cv.toBlob(r, 'image/png')); ow = crop[2]; oh = crop[3];
    for (const p of pts) { p[0] -= crop[0]; p[1] -= crop[1]; }
  }
  const buf = new Uint8Array(await out.arrayBuffer()); let s = ''; for (let i = 0; i < buf.length; i += 8192) s += String.fromCharCode(...buf.subarray(i, i + 8192));
  return { b64: btoa(s), w: ow, h: oh, pts, dist: Math.hypot(...mc.cam.eye.map((v, i) => v - [0, 0, 0][i])) };
}, crop);
const cornerPx = (ph, c) => ph.pts[corners.findIndex((q) => q[0] === c[0] && q[1] === c[1] && q[2] === c[2])];
/** Drag handle `id` (data-pm) to photo pixel (px, py) with the real mouse. */
const dragTo = async (page, id, px, py) => {
  const from = await page.evaluate((id) => { const r = document.querySelector(`[data-pm="${id}"]`).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, id);
  const to = await page.evaluate(([px, py]) => { const svg = document.querySelector('[data-pm-svg]'), p = svg.createSVGPoint(); p.x = px; p.y = py; const q = p.matrixTransform(svg.getScreenCTM()); return { x: q.x, y: q.y }; }, [px, py]);
  await page.mouse.move(from.x, from.y); await page.mouse.down();
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 3 });
  await page.mouse.move(to.x, to.y, { steps: 3 }); await page.mouse.up();
};
const startMatch = async (page, file) => {
  await page.evaluate(() => { document.querySelector('[data-view-menu]').open = true; });
  const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('[data-match-photo]')]);
  await fc.setFiles(file);
  await page.waitForSelector('[data-pm-svg] [data-pm="o"]', { timeout: 10000 });
  await page.waitForTimeout(300);
};
/** Red pair on the front-bottom and top-back edges, green on right-bottom and top-left, blue on two verticals; origin on the corner. */
const EDGES = {
  x: [[[0, 0, 0], [4, 0, 0]], [[0, 3, 2.5], [4, 3, 2.5]]],
  y: [[[4, 0, 0], [4, 3, 0]], [[0, 0, 2.5], [0, 3, 2.5]]],
  z: [[[0, 0, 0], [0, 0, 2.5]], [[4, 3, 0], [4, 3, 2.5]]],
};
const placePairs = async (page, ph, axes) => {
  for (const a of axes) for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { const p = cornerPx(ph, EDGES[a][i][j]); await dragTo(page, `${a}${i}${j}`, p[0], p[1]); }
};
/** Eight corners of the matched view against the photo (in photo pixels): worst and mean error. */
const cornerError = (page, ph) => page.evaluate((ph) => {
  const mc = window.modelcraft, k = ph.w / mc.view.w; let worst = 0, sum = 0;
  const cs = []; for (const x of [0, 4]) for (const y of [0, 3]) for (const z of [0, 2.5]) cs.push([x, y, z]);
  cs.forEach((c, i) => { const s = mc.cam.project(c); const e = Math.hypot(s[0] * k - ph.pts[i][0], s[1] * k - ph.pts[i][1]); worst = Math.max(worst, e); sum += e; });
  return { worst, mean: sum / cs.length };
}, ph);

const report = {};
try {
  const ctx = await signedInContext({ viewport: { width: 1400, height: 900 }, locale: 'en-US' });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); } catch { /* no storage */ } });
  const page = await ctx.newPage();
  const errs = [];
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(BASE + '/lab/modelcraft?space=paper', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.modelcraft?.model, null, { timeout: 15000 }).catch(async (e) => { console.log('LOAD FAIL', page.url(), await page.title(), errs.join(' / ')); throw e; });
  await page.evaluate(() => document.querySelector('[data-hint-close]')?.click());
  await buildBox(page);
  const TRUE = { eye: [9, -8, 6], target: [2, 1.5, 1.2], fov: 40 };
  await setCam(page, TRUE);
  await page.waitForTimeout(300);
  const ph = await makePhoto(page, 'a');
  const truthDist = Math.hypot(TRUE.eye[0], TRUE.eye[1], TRUE.eye[2]);
  const photoFile = path.join(OUT, 'box.png'); fs.writeFileSync(photoFile, Buffer.from(ph.b64, 'base64'));
  ok(ph.w > 300 && ph.h > 200, 'the photo is a picture of the box', ph.w + ' x ' + ph.h);
  // the model is picture-less now: new camera as a fresh file would have it
  await page.evaluate(() => { const mc = window.modelcraft; mc.cam.up = null; mc.cam.eye = [9, -12, 8]; mc.cam.target = [0, 0, 1]; mc.cam.fov = 35; mc.view.invalidate(); });

  // 1: two pairs, origin, scale
  ok(await page.evaluate(() => { document.querySelector('[data-view-menu]').open = true; return !!document.querySelector('[data-match-photo]')?.offsetParent; }), 'Views menu has Match photo');
  await startMatch(page, photoFile);
  ok((await T(page))?.mode === 'edit', 'the panel and the guide lines are up');
  ok(await page.evaluate(() => { const g = document.querySelector('[data-gl]').getBoundingClientRect(), s = document.querySelector('[data-pm-svg]').getBoundingClientRect(); return Math.abs(g.width - s.width) < 1.01 && Math.abs(g.height - s.height) < 1.01 && Math.abs(g.left - s.left) < 1.01; }), 'the guide layer lies exactly over the view');
  ok(await page.evaluate((r) => { const g = document.querySelector('[data-gl]').getBoundingClientRect(); return Math.abs(g.width / g.height - r) < 0.01; }, ph.w / ph.h), "the view has the photo's shape");
  await page.screenshot({ path: path.join(OUT, '1-start.png') });
  await placePairs(page, ph, ['x', 'y']);
  const o0 = cornerPx(ph, [0, 0, 0]);
  await dragTo(page, 'o', o0[0], o0[1]);
  await page.check('[data-pm-scale]');
  await page.selectOption('[data-pm-scale-axis]', 'x');
  await page.fill('[data-pm-scale-len]', '4 m');
  const pa = cornerPx(ph, [0, 0, 0]), pb = cornerPx(ph, [4, 0, 0]);
  await dragTo(page, 'sa', pa[0], pa[1]); await dragTo(page, 'sb', pb[0], pb[1]);
  await page.waitForTimeout(300);
  let s = await T(page);
  report.two = s;
  if (!s.ok) { console.log('  info  marks ' + JSON.stringify(await page.evaluate(() => window.modelcraft.photoMatch.state().marks)) + ' truth ' + JSON.stringify(ph.pts.map((p) => p.map(Math.round)))); await page.screenshot({ path: path.join(OUT, '2-fail.png') }); }
  ok(s.ok, 'two pairs solve', await msg(page));
  const dist = Math.hypot(...s.eye);
  const fovErr = Math.abs(s.fov - 40), distErr = Math.abs(dist - truthDist) / truthDist * 100;
  let ce = await cornerError(page, ph);
  console.log(`  info  two pairs: fov ${s.fov.toFixed(2)} (error ${fovErr.toFixed(2)} deg), eye distance error ${distErr.toFixed(2)} %, corners worst ${ce.worst.toFixed(2)} px mean ${ce.mean.toFixed(2)} px, rms ${s.rms.toFixed(2)}`);
  ok(fovErr < 0.5, 'two pairs: solved fov within 0.5 degrees of 40', s.fov.toFixed(2));
  ok(distErr < 2, 'two pairs: eye within 2 % of the true distance', distErr.toFixed(2) + ' %');
  ok(ce.worst <= 3, 'two pairs: the box drawn at the origin covers the photo box within 3 px at every corner', ce.worst.toFixed(2) + ' px');
  await page.screenshot({ path: path.join(OUT, '2-two-pairs.png') });
  report.twoErr = { fovErr, distErr, corners: ce };

  // 2: blue pair
  await page.check('[data-pm-use="z"]');
  await placePairs(page, ph, ['z']);
  await page.waitForTimeout(300);
  s = await T(page); report.three = s;
  ce = await cornerError(page, ph);
  const dist3 = Math.hypot(...s.eye), distErr3 = Math.abs(dist3 - truthDist) / truthDist * 100;
  console.log(`  info  three pairs: fov ${s.fov.toFixed(2)}, eye error ${distErr3.toFixed(2)} %, principal point ${s.po.toFixed(2)} px from centre, corners worst ${ce.worst.toFixed(2)} px`);
  ok(s.ok && Math.abs(s.fov - 40) < 0.5 && distErr3 < 2, 'three pairs: lens and distance as before', s.fov?.toFixed(2) + ' / ' + distErr3.toFixed(2) + ' %');
  ok(s.po < 6, 'the principal point is within a few pixels of the centre', s.po.toFixed(2) + ' px');
  ok(ce.worst <= 3, 'three pairs: corners within 3 px', ce.worst.toFixed(2) + ' px');
  ok(/uncropped/.test(await msg(page)), 'the panel says the photo looks uncropped', await msg(page));
  report.threeErr = { distErr3, corners: ce, principal: s.po };
  await page.uncheck('[data-pm-use="z"]');

  // Flip
  const eyeBefore = (await T(page)).eye;
  await page.click('[data-pm-flip]'); await page.waitForTimeout(200);
  const eyeFlip = (await T(page)).eye;
  ok(Math.hypot(eyeFlip[0] - eyeBefore[0], eyeFlip[1] - eyeBefore[1]) > 1, 'Flip takes the other reading', JSON.stringify(eyeFlip.map((v) => +v.toFixed(2))));
  await page.click('[data-pm-flip]'); await page.waitForTimeout(200);

  // 4: Done, scene, orbit, back, undo
  await page.fill('[data-pm-scale-len]', '4 m');
  await page.click('[data-pm-done]'); await page.waitForTimeout(400);
  const sc = await page.evaluate(() => { const m = window.modelcraft.model; return { n: m.scenes.length, name: m.scenes[0]?.name, photo: !!m.scenes[0]?.photo, up: m.scenes[0]?.cam?.up, op: m.scenes[0]?.photo?.opacity, len: m.scenes[0]?.photo?.data?.length }; });
  report.scene = sc;
  ok(sc.n === 1 && /^Photo match: /.test(sc.name) && sc.photo && sc.up && sc.op === 1, 'Done saves one scene with camera, photo and opacity', JSON.stringify({ ...sc, up: sc.up?.map((v) => +v.toFixed(3)) }));
  ok(/saved/.test(await page.evaluate(() => document.querySelector('[data-msg]').textContent)), 'the status line says it is saved');
  const bgIsPhoto = () => page.evaluate(() => !!window.modelcraft.view.scene.background?.isTexture);
  ok(await bgIsPhoto(), 'the photo stays behind the model after Done');
  await page.screenshot({ path: path.join(OUT, '3-done.png') });
  // undo / redo of the whole match: one step
  await page.evaluate(() => { window.modelcraft.model.undo?.(); window.modelcraft.afterHistory?.(); });
  ok(await page.evaluate(() => window.modelcraft.model.scenes.length) === 0, 'undo removes the scene (one step for the whole match)');
  await page.evaluate(() => { window.modelcraft.model.redo?.(); window.modelcraft.afterHistory?.(); });
  ok(await page.evaluate(() => window.modelcraft.model.scenes.length) === 1, 'redo brings it back');

  // save and reopen: the scene survives a trip through the file text
  const reopened = await page.evaluate(() => { const mc = window.modelcraft, j = mc.file(); const sc = j.scenes?.[0]; return { photo: sc?.photo?.data?.length, iw: sc?.photo?.iw, up: sc?.cam?.up, match: !!sc?.photo?.match }; });
  ok(reopened.photo === sc.len && reopened.up && reopened.match, 'the saved file holds the photo, the camera up and the marks', JSON.stringify({ iw: reopened.iw, bytes: reopened.photo }));
  const back = await page.evaluate(() => { const mc = window.modelcraft, text = JSON.stringify(mc.file()); mc.model.load(JSON.parse(text)); mc.afterHistory?.(); const s = mc.model.scenes[0]; return { photo: s?.photo?.data?.length, up: !!s?.cam?.up }; });
  ok(back.photo === sc.len && back.up, 'reopened: the scene restores camera and photo', JSON.stringify(back));
  // orbit with the real mouse (middle button drag); the backdrop hides
  const centre = await page.evaluate(() => { const r = document.querySelector('[data-over]').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  await page.mouse.move(centre.x, centre.y); await page.mouse.down({ button: 'middle' }); await page.mouse.move(centre.x + 60, centre.y + 20, { steps: 5 }); await page.mouse.up({ button: 'middle' });
  await page.waitForTimeout(300);
  let moved = await page.evaluate(() => ({ up: window.modelcraft.cam.up, mode: window.modelcraft.photoMatch.state().mode }));
  if (moved.mode !== 'off') { await page.evaluate(() => { window.modelcraft.cam.orbit(40, 10); window.modelcraft.view.invalidate(); }); await page.waitForTimeout(300); console.log('  info  the middle-button drag did not orbit here; cam.orbit used'); }
  ok(!(await bgIsPhoto()) && (await T(page)).mode === 'off', 'orbit: the backdrop hides');
  ok(await page.evaluate(() => { const g = document.querySelector('[data-gl]').style; return !g.left && !g.width; }), 'orbit: the view has its full box again');
  await page.screenshot({ path: path.join(OUT, '4-orbited.png') });
  // the scene brings it back
  await page.evaluate(() => document.querySelector('.mc-scenebar button').click()); await page.waitForTimeout(800);
  ok(await bgIsPhoto() && (await T(page)).mode === 'shown', 'choosing the scene brings the photo back');
  ce = await cornerError(page, ph);
  console.log(`  info  after the scene is chosen: corners worst ${ce.worst.toFixed(2)} px`);
  ok(ce.worst <= 3, 'the scene restores the matched camera (corners within 3 px)', ce.worst.toFixed(2) + ' px');
  await page.screenshot({ path: path.join(OUT, '5-scene-back.png') });
  // Edit match
  await page.evaluate(() => document.querySelector('[data-scene-editmatch]').click()); await page.waitForTimeout(600);
  ok((await T(page))?.mode === 'edit' && await page.isVisible('[data-pm="o"]'), 'Edit match shows the guide lines again');
  await page.click('[data-pm-cancel]'); await page.waitForTimeout(200);
  ok((await T(page)).mode === 'off', 'Cancel closes it');
  // 3: a cropped copy
  await page.evaluate(() => { const mc = window.modelcraft; mc.model.scenes = []; mc.renderScenes?.(); });
  await setCam(page, TRUE); await page.waitForTimeout(200);
  const cropBy = [Math.round(ph.w * 0.12), Math.round(ph.h * 0.06)];
  const crop = [cropBy[0], cropBy[1], ph.w - cropBy[0] - 10, ph.h - cropBy[1] - 10];
  const phc = await makePhoto(page, 'c', crop);
  const cropFile = path.join(OUT, 'box-cropped.png'); fs.writeFileSync(cropFile, Buffer.from(phc.b64, 'base64'));
  await startMatch(page, cropFile);
  await placePairs(page, phc, ['x', 'y']);
  const oc = cornerPx(phc, [0, 0, 0]); await dragTo(page, 'o', oc[0], oc[1]);
  await page.waitForTimeout(300);
  s = await T(page);
  ce = await cornerError(page, phc);
  const shift = Math.hypot(phc.w / 2 - (ph.w / 2 - cropBy[0]), phc.h / 2 - (ph.h / 2 - cropBy[1]));
  console.log(`  info  cropped copy, two pairs: fov ${s.fov.toFixed(2)}, corners worst ${ce.worst.toFixed(2)} px (principal point is ${shift.toFixed(1)} px off the centre of the cropped picture)`);
  ok(ce.worst > 3, 'cropped, two pairs: the match is visibly off', ce.worst.toFixed(1) + ' px');
  ok(/cannot be told/.test(await msg(page)), 'cropped, two pairs: the panel says a crop cannot be seen from two pairs', await msg(page));
  report.cropTwo = { corners: ce, fov: s.fov };
  await page.check('[data-pm-use="z"]'); await placePairs(page, phc, ['z']); await page.waitForTimeout(300);
  s = await T(page);
  console.log(`  info  cropped copy, three pairs: principal point ${s.po.toFixed(1)} px from the centre (true ${shift.toFixed(1)} px)`);
  ok(Math.abs(s.po - shift) < 6 && /cropped/.test(await msg(page)) && !/uncropped/.test(await msg(page)), 'cropped, three pairs: the principal point is found and the photo is said to be cropped', await msg(page));
  report.cropThree = { principal: s.po, shift };
  await page.click('[data-pm-cancel]');

  // 3b: a front-on picture
  await setCam(page, { eye: [2, -14, 1.25], target: [2, 0, 1.25], fov: 40 }); await page.waitForTimeout(200);
  const phf = await makePhoto(page, 'f');
  const frontFile = path.join(OUT, 'box-front.png'); fs.writeFileSync(frontFile, Buffer.from(phf.b64, 'base64'));
  await startMatch(page, frontFile);
  await page.uncheck('[data-pm-use="y"]'); await page.check('[data-pm-use="z"]');
  for (const [id, c] of [['x00', [0, 0, 0]], ['x01', [4, 0, 0]], ['x10', [0, 0, 2.5]], ['x11', [4, 0, 2.5]], ['z00', [0, 0, 0]], ['z01', [0, 0, 2.5]], ['z10', [4, 0, 0]], ['z11', [4, 0, 2.5]], ['o', [0, 0, 0]]]) { const p = cornerPx(phf, c); await dragTo(page, id, p[0], p[1]); }
  await page.waitForTimeout(300);
  const refused = await msg(page);
  ok(/parallel in the photo|lens/i.test(refused) && (await T(page)).code === 'one-point', 'front-on: refused in words', refused);
  await page.selectOption('[data-pm-lens]', 'deg'); await page.fill('[data-pm-lensv]', '40'); await page.waitForTimeout(300);
  s = await T(page);
  ok(s.ok && Math.abs(s.fov - 40) < 1e-6, 'front-on: solved with the typed lens angle', s.ok ? s.fov.toFixed(2) : await msg(page));
  await page.click('[data-pm-cancel]');

  ok(!errs.filter((e) => !/favicon|net::ERR|404/.test(e)).length, 'no console errors', errs.slice(0, 3).join(' | '));
} catch (e) { fail++; console.log('  FAIL  exception: ' + (e && e.stack || e)); }
finally {
  await browser.close();
  if (!KEEP_ADMIN) { try { execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'down']); } catch {} if (fs.existsSync(STATE)) fs.unlinkSync(STATE); }
}
fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 1));
console.log(`\nphoto-match browser: ${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
