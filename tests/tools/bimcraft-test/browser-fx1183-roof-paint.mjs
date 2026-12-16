#!/usr/bin/env node
// gpu-with: public_html/assets/apps/bimcraft/dev/samples/sample-house.ifc
// lane: browser
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test. FX.1183: on the sample house in the 3D view, ticking Gutters and downpipes (or unticking Boxed eaves) makes the
 * roof again with new parts; the roof must stay whole and keep its painted shingles. Checked on the drawn pixels, not on counts: from four sides
 * the 3D view is sampled on a grid, each sample's element is read with the view's own pick (hitAt) and its colour from the drawn canvas.
 * Every roof plane must still be seen, about as much of the roof as before, and in the shingles' gray (not the plain "Roofing" brown).
 *   flock /var/lock/cadcraft-browser.lock nice -n 10 timeout 280 node tools/bimcraft-test/browser-fx1183-roof-paint.mjs   (as root; shots in tmp/shots/mw-bim-1209/)
 *   or on the GPU workstation: tools/gpu-remote/run.sh --session fx1183 --lab -- tools/bimcraft-test/browser-fx1183-roof-paint.mjs */
import fs from 'node:fs';
import { start } from './mw-bim-harness.mjs';
const T = await start('fx1183', 'fx1183');
const { page, ok, shot } = T;
page.setDefaultTimeout(90000);
const HOUSE = fs.readFileSync(new URL('../../public_html/assets/apps/bimcraft/dev/samples/sample-house.ifc', import.meta.url));

/** The roof's parts, which are faces, and what each carries in CadCraft_Render. */
const roofFacts = () => page.evaluate(async () => {
  const S = await import('/assets/apps/bimcraft/dev/model-slabs.js'), W = await import('/assets/apps/bimcraft/dev/model-write.js'), e = window.bimcraftLive?.editor || window.bimcraftRes.api.ed();
  const w = new W.ModelWriter(e.W, e.api, e.mid), r = S.readDerived(w).roofs[0];
  const parts = r.parts.map((id) => ({ id, cls: e.api.GetLine(e.mid, id, false).constructor.name, face: !!w.readPset(id, 'CadCraft_RoofFace'), paint: w.readPset(id, 'CadCraft_Render')?.Material || '', style: w.paintStyleOf(id) }));
  return { parts, kb: window.bimcraftRes.api.kb() };
});
/** From four sides: grid samples on the roof's faces → { n, rb (mean red minus blue), lum, perFace: {key: n} } per side. */
const sample = (faceKeys) => page.evaluate(async (faceKeys) => {
  const v = document.querySelector('[data-canvas]').viewer, keys = new Set(faceKeys), out = [];
  const bb = v.keyBounds(faceKeys);
  for (const turn of [0, 90, 180, 270]) {
    v.setViewTurn(turn * Math.PI / 180); v.view('iso'); v.frameBounds(bb);
    if (v._raf) { cancelAnimationFrame(v._raf); v._raf = 0; }
    v.draw(true);   // drawn now, in this task (render() waits for the next frame)
    const c = v.canvas, cv = document.createElement('canvas'); cv.width = c.width; cv.height = c.height;
    const g = cv.getContext('2d'); g.drawImage(c, 0, 0);   // same task as the draw: the drawing buffer is still there
    const px = g.getImageData(0, 0, cv.width, cv.height).data, R = c.getBoundingClientRect(), sx = c.width / R.width, sy = c.height / R.height;
    let n = 0, rb = 0, lum = 0; const perFace = {};
    for (let y = R.top + 4; y < R.bottom - 4; y += 7) for (let x = R.left + 4; x < R.right - 4; x += 7) {
      const h = v.hitAt(x, y);
      if (!h || !keys.has(h.id)) continue;
      const i = (Math.floor((y - R.top) * sy) * cv.width + Math.floor((x - R.left) * sx)) * 4;
      n++; rb += px[i] - px[i + 2]; lum += (px[i] + px[i + 1] + px[i + 2]) / 3; perFace[h.id] = (perFace[h.id] || 0) + 1;
    }
    out.push({ turn, n, rb: n ? rb / n : 0, lum: n ? lum / n : 0, perFace });
  }
  v.setViewTurn(0); v.view('iso');
  return out;
}, faceKeys);
const faceKeysOf = (f) => f.parts.filter((p) => p.face).map((p) => f.kb + p.id);
const pickRoof = async () => {
  await page.evaluate(async () => {
    const S = await import('/assets/apps/bimcraft/dev/model-slabs.js'), W = await import('/assets/apps/bimcraft/dev/model-write.js'), e = window.bimcraftLive?.editor || window.bimcraftRes.api.ed();
    const r = S.readDerived(new W.ModelWriter(e.W, e.api, e.mid)).roofs[0];
    window.bimcraftVis.pick([window.bimcraftRes.api.kb() + r.parts[0]]);
  });
  await page.click('[data-rtab="props"]').catch(() => {});
  await page.waitForSelector('[data-mp-rfgutters]', { state: 'attached', timeout: 30000 });
};
const show = (tag, s) => console.log('   ' + tag + ' ' + s.map((x) => `${x.turn}°: n ${x.n}, r-b ${x.rb.toFixed(1)}, lum ${x.lum.toFixed(0)}`).join(' | '));
let base = null;
const compare = (tag, f, s) => {
  const faces = f.parts.filter((p) => p.face);
  ok(faces.length >= 4 && faces.every((p) => p.paint === 'shingles-gray' && p.style), tag + ': every roof face keeps the painted shingles (CadCraft_Render and its style)', faces.map((p) => [p.id, p.paint, p.style]));
  const fascia = f.parts.find((p) => p.cls === 'IfcMember'), soffit = f.parts.find((p) => p.cls === 'IfcCovering');
  if (fascia) ok(fascia.paint === base.fasciaPaint, tag + ': the fascia keeps its paint', [fascia.paint, base.fasciaPaint]);
  if (soffit) ok(soffit.paint === base.soffitPaint, tag + ': the soffit keeps its paint', [soffit.paint, base.soffitPaint]);
  const seen = new Set(s.flatMap((x) => Object.keys(x.perFace)));
  const unseen = faces.filter((p) => !seen.has(String(f.kb + p.id)));
  ok(unseen.length === 0, tag + ': every roof plane is drawn and seen from one of the four sides', unseen.map((p) => p.id));
  for (const x of s) {
    const b = base.s.find((y) => y.turn === x.turn);
    ok(x.n >= b.n * 0.85, `${tag}, ${x.turn}°: as much roof drawn as before (${x.n} samples, before ${b.n})`);
    ok(Math.abs(x.rb - b.rb) < 12 && Math.abs(x.lum - b.lum) < 25, `${tag}, ${x.turn}°: the roof is drawn in the same shingle gray (r-b ${x.rb.toFixed(1)} vs ${b.rb.toFixed(1)}, lum ${x.lum.toFixed(0)} vs ${b.lum.toFixed(0)})`);
  }
};
try {
  await T.load(HOUSE, 'sample-house.ifc');
  await page.evaluate(() => { document.querySelector('[data-model-layout="3d"]')?.click(); });
  await page.waitForTimeout(2500);
  console.log('== the sample house as it opens');
  let f = await roofFacts();
  const s0 = await sample(faceKeysOf(f));
  show('before', s0);
  base = { s: s0, fasciaPaint: f.parts.find((p) => p.cls === 'IfcMember')?.paint || '', soffitPaint: f.parts.find((p) => p.cls === 'IfcCovering')?.paint || '' };
  ok(s0.every((x) => x.n > 200 && Math.abs(x.rb) < 12), 'the file\'s roof is drawn in gray shingles from every side', s0.map((x) => [x.n, x.rb]));
  ok(f.parts.filter((p) => p.face).every((p) => p.paint === 'shingles-gray'), 'its faces are painted shingles-gray in the file');
  await shot('01-before');

  console.log('== Gutters and downpipes ticked');
  await pickRoof();
  await page.check('[data-mp-rfgutters]'); await page.waitForTimeout(4000);
  f = await roofFacts();
  ok(f.parts.some((p) => p.cls === 'IfcPipeSegment'), 'the roof now has gutters and downpipes', f.parts.length);
  await page.evaluate(() => window.bimcraftVis?.pick?.([]));
  let s = await sample(faceKeysOf(f));
  show('gutters', s);
  compare('gutters on', f, s);
  await shot('02-gutters');

  console.log('== Boxed eaves unticked');
  await pickRoof();
  await page.uncheck('[data-mp-rfsoffit]'); await page.waitForTimeout(4000);
  f = await roofFacts();
  ok(!f.parts.some((p) => p.cls === 'IfcCovering'), 'no soffit any more', f.parts.map((p) => p.cls));
  await page.evaluate(() => window.bimcraftVis?.pick?.([]));
  s = await sample(faceKeysOf(f));
  show('no soffit', s);
  compare('boxed eaves off', f, s);
  await shot('03-no-soffit');

  console.log('== Boxed eaves ticked again (a soffit made anew keeps the old soffit\'s paint only while one was there)');
  await pickRoof();
  await page.check('[data-mp-rfsoffit]'); await page.waitForTimeout(4000);
  f = await roofFacts();
  await page.evaluate(() => window.bimcraftVis?.pick?.([]));
  s = await sample(faceKeysOf(f));
  show('soffit back', s);
  ok(f.parts.filter((p) => p.face).every((p) => p.paint === 'shingles-gray'), 'boxed eaves back on: the faces are still shingles');

  console.log('== Undo to the file\'s own roof');
  for (let i = 0; i < 3; i++) { await page.evaluate(() => document.activeElement?.blur()); await page.keyboard.press('Control+z'); await page.waitForTimeout(2500); }
  f = await roofFacts();
  s = await sample(faceKeysOf(f));
  show('undone', s);
  ok(!f.parts.some((p) => p.cls === 'IfcPipeSegment') && s.every((x, i) => Math.abs(x.n - s0[i].n) <= s0[i].n * 0.05), 'three Undos give the file\'s roof back, drawn as it was', s.map((x) => x.n));
} catch (e) { ok(false, 'script error: ' + e.message); }
await T.finish();
