#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// runs-as: root
// time-limit: 240
/**
 * browser-blend-clip.mjs — lane VX.6 (blend modes and clipping masks) in the lab page https://getcadcraft.com/lab/cadcraft, in the classic
 * interface style and in PRO-cad1, reduced motion on. Reads canvas pixels of the drawing: three overlapping squares with multiply and screen
 * (compared with the colors worked out by hand), a gradient clipped by a circle and by a shape with a hole, a mask inside a mask, release,
 * undo, picking only the visible part, SVG (mix-blend-mode, clipPath) and PDF (/BM, a clip path) from the real plot code.
 * Screenshots: tmp/vx/blend/.
 *   flock -w 5400 /var/lock/cmp-browser.lock timeout 200 node tools/addons-test/browser-blend-clip.mjs [--layouts standard,pro-cad1]
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SHOTS = path.join(ROOT, 'tmp/vx/blend'); fs.mkdirSync(SHOTS, { recursive: true });
const argv = process.argv.slice(2);
const LAYOUTS = (argv.includes('--layouts') ? argv[argv.indexOf('--layouts') + 1] : 'standard,pro-cad1').split(',');
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };
const close = (a, b, t = 6) => a && b && Math.abs(a[0] - b[0]) <= t && Math.abs(a[1] - b[1]) <= t && Math.abs(a[2] - b[2]) <= t;
const { chromium } = await import('playwright-core');
const { execFileSync } = await import('node:child_process');
const __root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const { cookie: __cookie } = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', 'tools/addons-test/admin.php', 'session'], { cwd: __root }).toString());
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const b = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((x, y) => parseInt(y.split('-')[1]) - parseInt(x.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, b, s)).find((p) => fs.existsSync(p));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errors = [];

async function runLayout(layout) {
  console.log('\n== ' + layout);
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 850 }, serviceWorkers: 'block', reducedMotion: 'reduce' });
  { const [cn, cv] = __cookie.split('='); await ctx.addCookies([{ name: cn, value: cv, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]); }
  await ctx.addInitScript((l) => { try { localStorage.setItem('cc-fit', 'never'); localStorage.setItem('cadcraft.settings', JSON.stringify({ rightClick: 'menu' })); localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-tours', 'off'); localStorage.setItem('cc-newhere', 'done'); localStorage.setItem('cc-workspace', l === 'standard' ? 'standard' : l); } catch (e) { /* */ } }, layout);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(layout + ': ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(layout + ' console: ' + m.text().slice(0, 200)); });
  await page.goto('https://getcadcraft.com/lab/cadcraft' + (layout === 'standard' ? '' : '?workspace=' + layout), { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.cadcraft && window.cadcraft.view && window.cadcraft.doc, null, { timeout: 90000 });
  await page.waitForTimeout(1500);
  const lay = await page.evaluate(() => document.querySelector('main')?.dataset.wsLayout || 'standard');
  ok(lay === layout || layout === 'standard', 'interface style ' + layout + ' is on (' + lay + ')');

  // ---- the test drawing, made with the app's own modules (the same instances the page runs)
  const made = await page.evaluate(async () => {
    const src = [...document.scripts].map((s) => s.src).find((s) => /\/cadcraft\.js/.test(s)) || '';
    const base = src.replace(/cadcraft\.js.*$/, '');
    window.__base = base;
    const M = {
      B: await import(base + 'vectorfx/blend.js'), C: await import(base + 'clip-cad.js'), G: await import(base + 'hatch-gradient.js'), Grp: await import(base + 'groups.js'),
    };
    window.__M = M;
    const { doc, view } = window.cadcraft;
    const rect = (x, y, w, h) => [x, y, x + w, y, x + w, y + h, x, y + h];
    const solid = (x, y, w, h, color, extra = {}) => ({ type: 'hatch', solid: true, loops: [rect(x, y, w, h)], color, ...extra });
    const grad = (x, y, w, h) => M.G.withGradient({ type: 'hatch', solid: true, loops: [rect(x, y, w, h)], color: '#ff0000' }, M.G.specToGradient({ type: 'linear', stops: [{ at: 0, color: '#ff0000' }, { at: 1, color: '#0000ff' }] }, [rect(x, y, w, h)]));
    const ids = {};
    doc.change('test', () => {
      for (const e of [...doc.entities.values()]) doc.remove(e.id);
      ids.back = doc.add(solid(-10, -10, 400, 120, '#ffffff')).id;
      ids.A = doc.add(solid(0, 0, 40, 40, '#ff8000')).id;                                  // normal
      ids.B = doc.add(M.B.withBlend(solid(20, 20, 40, 40, '#4080ff'), 'multiply')).id;     // multiply
      ids.C = doc.add(M.B.withBlend(solid(30, -10, 40, 40, '#ff40c0'), 'screen')).id;       // screen
      ids.g1 = doc.add(grad(100, 0, 60, 60)).id;                                          // gradient clipped by a circle
      ids.circ = doc.add({ type: 'circle', cx: 130, cy: 30, r: 20, color: '#000000' }).id;
      ids.g2 = doc.add(grad(180, 0, 60, 60)).id;                                          // gradient clipped by a shape with a hole
      ids.ring = doc.add({ type: 'hatch', solid: true, loops: [rect(185, 5, 50, 50), rect(200, 20, 20, 20)], color: '#000000' }).id;
      ids.g3 = doc.add(grad(260, 0, 60, 60)).id;                                          // nested: a circle inside a square mask
      ids.sq = doc.add({ type: 'poly', closed: true, pts: [{ x: 265, y: 5, b: 0 }, { x: 315, y: 5, b: 0 }, { x: 315, y: 55, b: 0 }, { x: 265, y: 55, b: 0 }], color: '#000000' }).id;
      ids.k = doc.add(solid(280, 20, 20, 20, '#000000')).id;
      ids.c2 = doc.add({ type: 'circle', cx: 290, cy: 30, r: 9, color: '#000000' }).id;
    });
    doc.change('mask1', () => { ids.m1 = M.C.makeMask(doc, ids.circ, [ids.g1]).id; });
    doc.change('mask2', () => { ids.m2 = M.C.makeMask(doc, ids.ring, [ids.g2]).id; });
    doc.change('mask3', () => { ids.m3 = M.C.makeMask(doc, ids.c2, [ids.k]).id; });                     // inner
    doc.change('mask4', () => { ids.m4 = M.C.makeMask(doc, ids.sq, [ids.g3, ids.k, ids.c2]).id; });     // outer: around the inner set
    window.__ids = ids;
    view.cx = 170; view.cy = 30; view.zoom = Math.min(view.w / 360, view.h / 90); view.invalidate(true);
    return ids;
  });
  await page.waitForTimeout(900);
  await page.screenshot({ path: path.join(SHOTS, layout + '-1-all.png') });
  const px = (x, y) => page.evaluate(([x, y]) => { const v = window.cadcraft.view, s = v.toScreen(x, y), d = v.dpr, g = v.base.getContext('2d'); const q = g.getImageData(Math.round(d * (s.x + v.x0)), Math.round(d * (s.y + v.y0)), 1, 1).data; return [q[0], q[1], q[2]]; }, [x, y]);
  const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const mul = (s, d) => s.map((v, i) => Math.round(v * d[i] / 255)), scr = (s, d) => s.map((v, i) => Math.round(255 - (255 - v) * (255 - d[i]) / 255));
  const O = hex('#ff8000'), Bc = hex('#4080ff'), Cc = hex('#ff40c0'), W = [255, 255, 255];
  ok(close(await px(5, 5), O), 'the normal square is its own color', JSON.stringify(await px(5, 5)));
  ok(close(await px(55, 55), mul(Bc, W)), 'multiply over white: the square\'s own color', JSON.stringify(await px(55, 55)));
  ok(close(await px(25, 35), mul(Bc, O)), 'multiply over the orange square: ' + JSON.stringify(mul(Bc, O)), JSON.stringify(await px(25, 35)));
  ok(close(await px(65, 5), scr(Cc, W)) || close(await px(65, 5), W), 'screen over white is white', JSON.stringify(await px(65, 5)));
  ok(close(await px(35, 5), scr(Cc, O)), 'screen over the orange square: ' + JSON.stringify(scr(Cc, O)), JSON.stringify(await px(35, 5)));
  ok(close(await px(35, 25), scr(Cc, mul(Bc, O))), 'screen over multiply over orange (draw order): ' + JSON.stringify(scr(Cc, mul(Bc, O))), JSON.stringify(await px(35, 25)));
  const gl = await page.evaluate(() => ({ on: window.cadcraft.view.glOn?.() }));
  ok(gl.on === false, 'a drawing with modes is drawn by the canvas, never by the card');

  // ---- clipping masks
  const inCirc = await px(130, 30), outCirc = await px(105, 5), cornerBox = await px(158, 58);
  ok(!close(inCirc, W, 10), 'inside the circle: the gradient shows', JSON.stringify(inCirc));
  ok(close(outCirc, W, 4) && close(cornerBox, W, 4), 'outside the circle: the backdrop (the gradient is clipped)', JSON.stringify([outCirc, cornerBox]));
  const ringPx = await px(190, 10), holePx = await px(210, 30), outRing = await px(183, 2);
  ok(!close(ringPx, W, 10) && close(holePx, W, 4) && close(outRing, W, 4), 'a shape with a hole: gradient in the ring, backdrop in the hole and outside', JSON.stringify([ringPx, holePx, outRing]));
  const nestIn = await px(290, 30), nestRing = await px(270, 10), nestOut = await px(262, 2);
  ok(close(nestIn, [0, 0, 0], 4), 'nested: inside the inner circle the black square', JSON.stringify(nestIn));
  ok(!close(nestRing, W, 10) && !close(nestRing, [0, 0, 0], 10), 'nested: in the outer square, outside the circle, the gradient', JSON.stringify(nestRing));
  ok(close(nestOut, W, 4), 'nested: outside the outer square, the backdrop', JSON.stringify(nestOut));
  await page.screenshot({ path: path.join(SHOTS, layout + '-2-clipped.png') });

  // selection, picking
  const sel = await page.evaluate(() => { const { doc } = window.cadcraft, I = window.__ids, G = window.__M.Grp; return { whole: G.expandGroups(doc, [I.g1]).length, ids: G.expandGroups(doc, [I.g1]).sort().join() === [I.g1, I.circ].sort().join(), nested: G.expandGroups(doc, [I.k]).length }; });
  ok(sel.ids, 'a click on a member brings the shape too (selection of the whole set)', JSON.stringify(sel));
  ok(sel.nested === 4, 'a nested set selects whole (outer: 4 objects)', String(sel.nested));
  const pk = await page.evaluate(() => { const { view } = window.cadcraft, I = window.__ids; return { inside: view.pick({ x: 130, y: 30 }, 4), outside: view.pick({ x: 105, y: 5 }, 4), shapeEdge: view.pick({ x: 150, y: 30 }, 4) }; });
  ok(pk.inside === (await page.evaluate(() => window.__ids.g1)), 'picking inside the visible part picks the member', JSON.stringify(pk));
  ok(pk.outside !== (await page.evaluate(() => window.__ids.g1)), 'picking in the clipped-away corner does not pick the member', JSON.stringify(pk));
  ok(pk.shapeEdge !== (await page.evaluate(() => window.__ids.circ)), 'the hidden shape cannot be picked on its outline', JSON.stringify(pk));

  // release, undo
  await page.evaluate(() => { const { doc } = window.cadcraft, I = window.__ids, C = window.__M.C; doc.change('rel', () => C.releaseMask(doc, I.m1)); });
  await page.waitForTimeout(500);
  ok(close(await px(105, 5), (await px(130, 30)), 255) && !close(await px(105, 5), W, 10), 'release: the gradient shows in full again', JSON.stringify(await px(105, 5)));
  await page.screenshot({ path: path.join(SHOTS, layout + '-3-released.png') });
  await page.evaluate(() => window.cadcraft.engine.run('UNDO'));
  await page.waitForTimeout(500);
  ok(close(await px(105, 5), W, 4), 'undo: clipped again', JSON.stringify(await px(105, 5)));

  // edit contents: everything faintly
  await page.evaluate(() => window.__M.C.setEdit(window.cadcraft.doc, window.__ids.m1));
  await page.waitForTimeout(600);
  const faint = await px(105, 5);
  ok(!close(faint, W, 4) && !close(faint, await px(130, 30), 30), 'edit contents: the clipped-away part shows faintly', JSON.stringify(faint));
  await page.screenshot({ path: path.join(SHOTS, layout + '-4-edit.png') });
  await page.evaluate(() => window.__M.C.setEdit(window.cadcraft.doc, null));
  await page.waitForTimeout(400);

  // ---- the real plot code: SVG and PDF
  const out = await page.evaluate(async () => {
    const Pl = await import(window.__base + 'plot.js');
    const { doc } = window.cadcraft;
    const list = Pl.displayList(doc, Pl.modelSheet(doc, { area: { minX: -10, minY: -10, maxX: 330, maxY: 70 }, paper: 'iso-a3' }), {});
    const svg = Pl.toSvg(list).text;
    const pdf = await Pl.toPdf(list);
    let s = ''; const bytes = pdf.bytes; for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
    return { svg, pdf: btoa(s) };
  });
  ok(/mix-blend-mode:multiply/.test(out.svg) && /mix-blend-mode:screen/.test(out.svg), 'SVG: mix-blend-mode multiply and screen');
  ok(/<clipPath id="m\d+c\d"/.test(out.svg) && /clip-path="url\(#m\d+c\d\)"/.test(out.svg), 'SVG: clipPath and clip-path references');
  ok(/<clipPath id="m\d+c1"[^>]*clip-path="url\(#m\d+c0\)"/.test(out.svg), 'SVG: the inner mask\'s clipPath clips with the outer one (they intersect)');
  const raw = Buffer.from(out.pdf, 'base64');
  let streams = '', i = 0;
  for (;;) { const a = raw.indexOf('stream\n', i, 'latin1'); if (a < 0) break; const e = raw.indexOf('\nendstream', a, 'latin1'); try { streams += zlib.inflateSync(raw.subarray(a + 7, e)).toString('latin1') + '\n'; } catch { /* a picture */ } i = e + 10; }
  ok(/\/BM \/Multiply/.test(raw.toString('latin1')) && /\/BM \/Screen/.test(raw.toString('latin1')), 'PDF: /BM /Multiply and /BM /Screen ExtGStates');
  ok(/\/GB\d gs/.test(streams) && (streams.match(/W n/g) || []).length >= 4, 'PDF: blend states set in the page and clip paths (W n) for the masks', String((streams.match(/W n/g) || []).length));
  fs.writeFileSync(path.join(SHOTS, layout + '-plot.svg'), out.svg);
  fs.writeFileSync(path.join(SHOTS, layout + '-plot.pdf'), raw);

  // ---- the properties panel and the command
  await page.evaluate(() => { const { host, engine } = window.cadcraft, I = window.__ids; host.setSelection(new Set([I.B])); });
  await page.waitForTimeout(700);
  const props = await page.evaluate(() => { const t = document.body.innerText; return { has: /Blend mode/i.test(t), tr: /Transparency/i.test(t) }; });
  ok(props.has && props.tr, 'Properties shows "Blend mode" beside "Transparency"', JSON.stringify(props));
  await page.screenshot({ path: path.join(SHOTS, layout + '-5-props.png') });

  // ---- the Blend mode row changes the mode on screen; undo / redo; more modes against hand-worked colors
  const I = made;
  const bmOf = (id) => page.evaluate((i) => window.__M.B.blendOf(window.cadcraft.doc.get(i)) || '', id);
  const bsel = page.locator('select[data-pg-row="bm"]').first();
  ok(await bsel.count() > 0 && await bsel.isVisible().catch(() => false), 'the Blend mode row is a visible choice in Properties');
  const optLabels = await bsel.locator('option').allTextContents().catch(() => []);
  ok(['By layer', 'Multiply', 'Screen', 'Overlay', 'Darken'].every((l) => optLabels.includes(l)), 'the Blend mode row lists By layer and the modes', optLabels.join(','));
  ok(await bmOf(I.B) === 'multiply' && /multiply/i.test(await bsel.evaluate((e) => e.options[e.selectedIndex]?.textContent || '').catch(() => '')), 'the row shows the selected object\'s mode (Multiply)');
  await bsel.selectOption({ label: 'Screen' });
  await page.waitForTimeout(700);
  ok(await bmOf(I.B) === 'screen', 'changing the row to Screen sets the object\'s mode', await bmOf(I.B));
  ok(close(await px(25, 35), scr(Bc, O)), 'on screen: the square now screens over orange ' + JSON.stringify(scr(Bc, O)), JSON.stringify(await px(25, 35)));
  await page.screenshot({ path: path.join(SHOTS, layout + '-5b-props-screen.png') });
  await page.evaluate(() => window.cadcraft.doc.undo()); await page.waitForTimeout(500);
  ok(await bmOf(I.B) === 'multiply' && close(await px(25, 35), mul(Bc, O)), 'undo: multiply again, and the pixel follows', JSON.stringify(await px(25, 35)));
  await page.evaluate(() => window.cadcraft.doc.redo()); await page.waitForTimeout(500);
  ok(await bmOf(I.B) === 'screen' && close(await px(25, 35), scr(Bc, O)), 'redo: screen again, and the pixel follows', JSON.stringify(await px(25, 35)));
  const worked = { darken: (s, d) => s.map((v, i) => Math.min(v, d[i])), lighten: (s, d) => s.map((v, i) => Math.max(v, d[i])), difference: (s, d) => s.map((v, i) => Math.abs(v - d[i])), exclusion: (s, d) => s.map((v, i) => Math.round(v + d[i] - 2 * v * d[i] / 255)), overlay: (s, d) => d.map((v, i) => Math.round(v < 128 ? 2 * s[i] * v / 255 : 255 - 2 * (255 - s[i]) * (255 - v) / 255)) };
  const seen = [];
  for (const m of ['darken', 'lighten', 'difference', 'exclusion', 'overlay']) {
    await page.evaluate(([id, m]) => { const { doc } = window.cadcraft; doc.change('mode', () => doc.update(id, window.__M.B.withBlend(doc.get(id), m))); }, [I.B, m]);
    await page.waitForTimeout(450);
    const got = await px(25, 35), want = worked[m](Bc, O);
    seen.push(m + JSON.stringify(got));
    ok(close(got, want) && !close(got, Bc, 3), m + ' over orange differs from normal and is ' + JSON.stringify(want), JSON.stringify(got));
  }
  await page.evaluate((id) => { const { doc } = window.cadcraft; doc.change('mode', () => doc.update(id, window.__M.B.withBlend(doc.get(id), 'multiply'))); }, I.B);

  // ---- a layer's blend mode
  const lay0 = await page.evaluate(() => {
    const { doc } = window.cadcraft, M = window.__M, rect = (x, y, w, h) => [x, y, x + w, y, x + w, y + h, x, y + h];
    doc.change('layer', () => { doc.addLayer({ name: 'FXL', color: 7 }); });
    const ids = {};
    doc.change('layerobjs', () => {
      ids.o = doc.add({ type: 'hatch', solid: true, loops: [rect(325, 0, 20, 40)], color: '#ff8000' }).id;
      ids.l = doc.add({ type: 'hatch', solid: true, loops: [rect(335, 10, 20, 40)], color: '#4080ff', layer: 'FXL' }).id;
    });
    window.__ids.lo = ids.o; window.__ids.ll = ids.l;
    return ids;
  });
  await page.waitForTimeout(500);
  ok(close(await px(340, 25), Bc), 'layer normal: the blue square over orange is plain blue', JSON.stringify(await px(340, 25)));
  await page.evaluate(() => window.cadcraft.doc.setLayer('FXL', { bm: 'multiply' }));
  await page.waitForTimeout(600);
  ok(close(await px(340, 25), mul(Bc, O)) && close(await px(348, 45), Bc), 'layer multiply: overlap is blue x orange, blue over white stays blue', JSON.stringify([await px(340, 25), await px(348, 45)]));
  await page.screenshot({ path: path.join(SHOTS, layout + '-6-layer-multiply.png') });
  await page.evaluate(() => window.cadcraft.doc.undo()); await page.waitForTimeout(500);
  ok(close(await px(340, 25), Bc), 'undo of the layer mode: plain again', JSON.stringify(await px(340, 25)));
  await page.evaluate(() => window.cadcraft.doc.redo()); await page.waitForTimeout(500);
  ok(close(await px(340, 25), mul(Bc, O)), 'redo of the layer mode: multiply again', JSON.stringify(await px(340, 25)));

  // ---- the Layer manager's Blend column
  await page.evaluate(() => { window.cadcraft.host.layerManager(); });
  await page.waitForSelector('dialog[data-layer-manager]', { state: 'visible', timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(500);
  const lm = await page.evaluate(() => {
    const d = document.querySelector('dialog[data-layer-manager]'); if (!d) return null;
    const ths = [...d.querySelectorAll('thead th')].map((t) => t.textContent.trim());
    const s = [...d.querySelectorAll('select[data-lm-blend]')].find((x) => /FXL/.test(x.getAttribute('aria-label') || ''));
    return { ths, has: !!s, value: s ? s.value : null };
  });
  ok(lm && lm.ths.includes('Blend'), 'Layer manager has a "Blend" column', JSON.stringify(lm && lm.ths));
  ok(lm && lm.has && lm.value === 'multiply', 'the Blend column shows layer FXL as multiply', JSON.stringify(lm));
  await page.screenshot({ path: path.join(SHOTS, layout + '-7-layer-manager.png') });
  await page.locator('dialog[data-layer-manager] select[data-lm-blend][aria-label*="FXL"]').selectOption('screen').catch((e) => console.log('   (select failed: ' + e.message.slice(0, 80) + ')'));
  await page.waitForTimeout(600);
  ok(await page.evaluate(() => window.cadcraft.doc.layers.get('FXL')?.bm) === 'screen', 'changing the column sets the layer\'s mode');
  ok(close(await px(340, 25), scr(Bc, O)), 'on screen: the layer now screens ' + JSON.stringify(scr(Bc, O)), JSON.stringify(await px(340, 25)));
  await page.keyboard.press('Escape'); await page.waitForTimeout(400);
  await page.evaluate(() => window.cadcraft.doc.setLayer('FXL', { bm: undefined })); await page.waitForTimeout(300);

  // ---- right-click: Make / Release clipping mask
  const rc = await page.evaluate(() => {
    const { doc, view, host } = window.cadcraft, rect = (x, y, w, h) => [x, y, x + w, y, x + w, y + h, x, y + h], ids = {};
    doc.change('rc', () => {
      ids.pic = doc.add({ type: 'hatch', solid: true, loops: [rect(330, 52, 20, 18)], color: '#00a000' }).id;
      ids.shape = doc.add({ type: 'circle', cx: 340, cy: 61, r: 6, color: '#000000' }).id;
    });
    host.setSelection(new Set([ids.pic, ids.shape]));
    window.__ids.rcpic = ids.pic; window.__ids.rcshape = ids.shape;
    const q = view.toScreen(340, 61), r = view.over.getBoundingClientRect();
    return { x: r.left + q.x, y: r.top + q.y, ids };
  });
  await page.waitForTimeout(500);
  const rightClick = async () => { await page.mouse.move(rc.x, rc.y); await page.mouse.down({ button: 'right' }); await page.waitForTimeout(450); await page.mouse.up({ button: 'right' }); await page.waitForTimeout(500); };
  await rightClick();
  const menu1 = await page.evaluate(() => [...document.querySelectorAll('[data-ctx-menu="drawing"] [role="menuitem"]')].map((b) => b.textContent.trim()));
  ok(menu1.includes('Make clipping mask') && !menu1.includes('Release clipping mask'), 'right-click on a shape and a picture offers Make clipping mask', menu1.join(' | ').slice(0, 300));
  await page.screenshot({ path: path.join(SHOTS, layout + '-8-rightclick-make.png') });
  await page.locator('[data-ctx-menu="drawing"] [role="menuitem"]', { hasText: 'Make clipping mask' }).first().click().catch(() => {});
  await page.waitForTimeout(500);
  await page.keyboard.press('Enter');   // the command asks which object is the shape: Topmost (the default)
  await page.waitForTimeout(700);
  ok(await page.evaluate((i) => !!window.cadcraft.doc.get(i)?.xd?.CADCRAFT_CLIP, rc.ids.pic), 'Make clipping mask made a mask (the picture is a member)');
  ok(close(await px(340, 61), [0, 160, 0], 8) && close(await px(332, 54), W, 4) && close(await px(348, 68), W, 4), 'the clipped picture shows only inside the circle (corners are the backdrop)', JSON.stringify([await px(340, 61), await px(332, 54), await px(348, 68)]));
  await page.screenshot({ path: path.join(SHOTS, layout + '-9-rightclick-made.png') });
  await page.evaluate(() => window.cadcraft.doc.undo()); await page.waitForTimeout(500);
  ok(close(await px(332, 54), [0, 160, 0], 8), 'undo of Make: the picture shows in full', JSON.stringify(await px(332, 54)));
  await page.evaluate(() => window.cadcraft.doc.redo()); await page.waitForTimeout(500);
  ok(close(await px(332, 54), W, 4), 'redo of Make: clipped again', JSON.stringify(await px(332, 54)));
  // the selection's outline and fill (the overlay canvas) follow the mask: nothing of the clipped picture is drawn outside the circle
  const ov = (x, y, r = 2) => page.evaluate(([x, y, r]) => { const v = window.cadcraft.view, s = v.toScreen(x, y), d = v.dpr, g = v.over.getContext('2d'); const cx = Math.round(d * (s.x + v.x0)), cy = Math.round(d * (s.y + v.y0)), n = Math.round(d * r); const q = g.getImageData(cx - n, cy - n, 2 * n + 1, 2 * n + 1).data; let m = 0; for (let i = 3; i < q.length; i += 4) m = Math.max(m, q[i]); return m; }, [x, y, r]);
  await page.evaluate((i) => window.cadcraft.host.setSelection(new Set(i)), [rc.ids.pic]); await page.waitForTimeout(500);
  // (points on the picture's edges and inside it, away from the square grips at its corners and the middles of its sides)
  const outs = [await ov(336, 52, 0.5), await ov(346, 70, 0.5), await ov(333, 58, 0.5)];
  ok(outs.every((a) => a === 0), 'selected masked picture: its outline and fill are not drawn outside the mask (overlay pixels are clear)', JSON.stringify(outs));
  await page.screenshot({ path: path.join(SHOTS, layout + '-9b-selected-clipped.png') });
  await page.evaluate((i) => window.cadcraft.host.setSelection(new Set(i)), []); await page.waitForTimeout(300);
  await page.evaluate((i) => window.cadcraft.host.setSelection(new Set(i)), [rc.ids.pic, rc.ids.shape]); await page.waitForTimeout(300);
  await rightClick();
  const menu2 = await page.evaluate(() => [...document.querySelectorAll('[data-ctx-menu="drawing"] [role="menuitem"]')].map((b) => b.textContent.trim()));
  ok(menu2.includes('Release clipping mask'), 'right-click on a masked set offers Release clipping mask', menu2.join(' | ').slice(0, 300));
  await page.locator('[data-ctx-menu="drawing"] [role="menuitem"]', { hasText: 'Release clipping mask' }).first().click().catch(() => {});
  await page.waitForTimeout(1800);
  ok(close(await px(332, 54), [0, 160, 0], 8) && close(await px(348, 68), [0, 160, 0], 8), 'Release brings the picture back in full', JSON.stringify([await px(332, 54), await px(348, 68)]));
  await page.evaluate((i) => window.cadcraft.host.setSelection(new Set(i)), [rc.ids.pic]); await page.waitForTimeout(500);
  ok((await ov(336, 52, 0.5)) > 0 && (await ov(346, 70, 0.5)) > 0, 'released: the selected picture is outlined whole again', JSON.stringify([await ov(336, 52, 0.5), await ov(346, 70, 0.5)]));
  await page.screenshot({ path: path.join(SHOTS, layout + '-10-rightclick-released.png') });
  await ctx.close();
}

try { for (const l of LAYOUTS) await runLayout(l); } finally { await browser.close(); }
const bad = errors.filter((e) => !/favicon|net::ERR|Failed to load resource/.test(e));
ok(bad.length === 0, 'no page errors', bad.slice(0, 4).join(' | '));
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
