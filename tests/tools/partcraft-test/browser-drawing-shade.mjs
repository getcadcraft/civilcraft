#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// gpu-with: public_html/assets/apps/partcraft/dev public_html/assets/scripts public_html/assets/vendor/manifold-3d
/**
 * browser-drawing-shade.mjs — 0.16 MW.1051 in the lab page https://getcadcraft.com/lab/partcraft (Chromium): a drawing view shown shaded.
 * A plate with one colored face; the pictorial view set to Shaded with lines and to Shaded; corners of the picture against the view's box;
 * a new hole; scale and drag; PDF, SVG, PNG and DXF; a section view with no choice; save, open again.
 * Run ONLY as:  flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw1051 --lab --timeout 600 -- tools/partcraft-test/browser-drawing-shade.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const TMP = path.join(REPO, 'tmp/drawing-shade/browser');
fs.mkdirSync(TMP, { recursive: true });

export async function run(h) {
  const { page, ok, pc, built, tool } = h;
  const appProblems = () => h.problems.filter((p) => !/status of 429 \(Too Many Requests\)/.test(p));
  const wait = (ms = 250) => page.waitForTimeout(ms);
  const download = async (fn) => { const [d] = await Promise.all([page.waitForEvent('download'), fn()]); const f = path.join(TMP, d.suggestedFilename()); await d.saveAs(f); return f; };
  const settled = async () => { await wait(150); await page.waitForFunction(() => window.partcraft.drawing?.sheet && !window.partcraft.drawing.viewDrag, null, { timeout: 20000 }); };
  const pick = async (name, value) => { await page.selectOption(`[data-props] [data-draw="${name}"]`, value); await settled(); };
  const at = (id, u, v) => pc(([id, u, v]) => {
    const st = window.partcraft.drawing, m = st.sheet.maps[id]; const [sx, sy] = m.toSheet(u, v), sv = document.querySelector('[data-sheet] svg');
    const g = sv.querySelector('g').getScreenCTM(); const p = new DOMPoint(sx, sy).matrixTransform(g); return [p.x, p.y];
  }, [id, u, v]);
  const sheet = () => pc(() => { const s = window.partcraft.drawing.sheet; const m = s.maps.iso; return {
    pic: (s.images || []).filter((q) => q.shade).map((q) => ({ id: q.id, x: q.x, y: q.y, w: q.w, h: q.h, len: q.data.length, head: q.data.slice(0, 40), data: q.data })),
    iso: { x: m.x, y: m.y, w: m.w, h: m.h, s: m.s }, strokes: s.strokes.reduce((n, k) => n + k.segs.length, 0), shadeLines: (s.shadeLines || []).reduce((n, k) => n + k.segs.length, 0),
    texts: s.texts.map((t) => t.text), maps: Object.fromEntries(Object.values(s.maps).map((q) => [q.id, [q.x, q.y, q.w, q.h]])), missing: s.shadeMissing || null }; });
  /** The pixels of the picture (decoded in the page): dominant values and whether a red-ish face is there. */
  const pixels = (data) => page.evaluate(async (url) => {
    const img = new Image(); img.src = url; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data; let red = 0, drawn = 0; const lum = new Map();
    for (let i = 0; i < d.length; i += 4) { if (d[i] > 250 && d[i + 1] > 250 && d[i + 2] > 250) continue; drawn++; if (d[i] > d[i + 2] + 60) red++; const k = Math.round((d[i] + d[i + 1] + d[i + 2]) / 3 / 12); lum.set(k, (lum.get(k) || 0) + 1); }
    return { w: img.width, h: img.height, drawn, red, bands: [...lum].filter(([, n]) => n > drawn * 0.04).length, corner: [d[0], d[1], d[2]] };
  }, data);
  const near = (a, b, tol = 0.5) => Math.abs(a - b) <= tol;

  console.log('\n== MW.1051 shaded drawing views');
  const json = await pc(() => { const { P, S } = window.partcraft; const part = P.newPart('Plate'); const a = S.newSketch(); S.addRect(a, [0, 0], [100, 50]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: a }); P.addFeature(part, 'extrude', { sketch: s1.id, depth: 20 }); return P.toJSON(part); });
  await pc((t) => window.partcraft.openText(t, 'Plate.partcraft.json'), json); await built();
  // one colored face: the face with the largest x
  await pc(() => { const { part, regen } = window.partcraft; const f = regen.faces.map((q, i) => ({ q, i })).sort((a, b) => (b.q.at?.[2] ?? 0) - (a.q.at?.[2] ?? 0))[0].q; window.partcraft.commitView('Color a face', () => { part.faceColors = [{ name: f.name, at: f.at, color: '#d02020' }]; }); });
  await built();
  await tool('drawing');
  await page.waitForFunction(() => window.partcraft.mode === 'drawing' && window.partcraft.drawing?.sheet?.maps?.iso, null, { timeout: 40000 });
  let s0 = await sheet();
  ok(s0.pic.length === 0 && !(await page.isVisible('[data-props] [data-draw="view-shade"]').catch(() => false)), 'a new drawing: no picture, no Shown as without a view selected');
  const click = async (id) => { const m = await pc((id) => { const q = window.partcraft.drawing.sheet.maps[id]; return [q.x + q.w / 2, q.y + q.h / 2]; }, id); const p = await pc(([x, y]) => { const sv = document.querySelector('[data-sheet] svg'); const g = sv.querySelector('g').getScreenCTM(); const q = new DOMPoint(x, y).matrixTransform(g); return [q.x, q.y]; }, m); await page.mouse.click(p[0], p[1]); await wait(200); };
  await click('iso');
  ok(await page.isVisible('[data-props] [data-draw="view-shade"]'), 'the pictorial view\'s panel has Shown as');
  const opts = await page.$$eval('[data-props] [data-draw="view-shade"] option', (o) => o.map((x) => x.textContent));
  ok(opts.join('|') === 'Lines|Shaded with lines|Shaded', 'the choices: ' + opts.join('|'));
  const hist0 = await pc(() => window.partcraft.hist.undoStack?.length ?? window.partcraft.hist.stack?.length ?? 0);
  await pick('view-shade', 'lines');
  let s1 = await sheet();
  ok(s1.pic.length === 1 && s1.pic[0]?.id === 'shade:iso' && s1.pic[0].head.startsWith('data:image/jpeg;base64,'), 'Shaded with lines: one JPEG picture for that view: ' + JSON.stringify(s1.pic.map((q) => q.len)));
  if (!s1.pic.length) {   // what is going on, for whoever reads the log
    console.log('  diagnostics: ' + JSON.stringify(await pc(async () => {
      const st = window.partcraft.drawing, d = window.partcraft.part.drawing, out = { layout: d.layout, shadePic: typeof st.data?.shadePic, missing: st.sheet.shadeMissing || null, basis: !!st.sheet.maps.iso?.basis, s: st.sheet.maps.iso?.s };
      try { const r = st.data.shadePic('iso', { basis: st.sheet.maps.iso.basis, s: st.sheet.maps.iso.s }); out.pic = r ? { w: r.width, h: r.height, ms: r.ms, head: r.data.slice(0, 30) } : null; } catch (e) { out.err = String(e.stack || e).slice(0, 500); }
      return out; })) + ' problems: ' + JSON.stringify(h.problems));
  }
  const P = s1.pic[0] || { x: 0, y: 0, w: 0, h: 0, data: "" };
  ok(near(P.x, s1.iso.x) && near(P.y, s1.iso.y) && near(P.x + P.w, s1.iso.x + s1.iso.w) && near(P.y + P.h, s1.iso.y + s1.iso.h), `the picture's corners meet the view's box (${[P.x, P.y, P.w, P.h].map((v) => v.toFixed(2))} vs ${[s1.iso.x, s1.iso.y, s1.iso.w, s1.iso.h].map((v) => v.toFixed(2))})`);
  ok(s1.strokes === s0.strokes && s1.shadeLines === 0, 'the lines are all still drawn');
  const px = await pixels(P.data);
  ok(px.red > 200 && px.bands >= 3 && px.corner.every((v) => v > 240), `the picture: colored face in its color (${px.red} px), ${px.bands} brightness bands, white corner (${px.w}×${px.h})`);
  const front0 = s1.maps.front;
  await page.screenshot({ path: path.join(TMP, 'shaded-with-lines.png') });
  await pick('view-shade', 'only');
  let s2 = await sheet();
  ok(s2.pic.length === 1 && s2.strokes < s1.strokes && s2.shadeLines === s1.strokes - s2.strokes, `Shaded: the lines of that view go (${s1.strokes} → ${s2.strokes}), kept for DXF: ${s2.shadeLines}`);
  ok(JSON.stringify(s2.maps.front) === JSON.stringify(front0) && s2.texts.includes('Isometric') || s2.texts.some((t) => /iso/i.test(t)), 'the view\'s name stays and the front view is untouched');
  ok(s2.pic[0].data === P.data, 'the picture was kept, not made again');
  await page.screenshot({ path: path.join(TMP, 'shaded-only.png') });
  // undo is one step per change
  await pc(() => window.partcraft.undoRedo?.(true));
  await settled();
  ok((await sheet()).shadeLines === 0, 'Undo: back to Shaded with lines in one step');
  await pc(() => window.partcraft.undoRedo?.(false)); await settled();
  // the other views take no Shown as when they are a section: add a section view and look
  // a new hole: the picture changes
  const before = P.data;
  await pc(() => window.partcraft.leaveDrawing());
  await pc(() => { const { P, S, part } = window.partcraft; const f = part.features.find((x) => x.type === 'extrude'); const b = S.newSketch(); S.addPoint(b, 50, 25); const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: f.id, face: 'end' }, sketch: b }); P.addFeature(part, 'hole', { sketch: s2.id, d: 20, through: false, depth: 10 }); window.partcraft.rebuild(); });
  await built();
  await tool('drawing');
  await page.waitForFunction(() => window.partcraft.mode === 'drawing' && window.partcraft.drawing?.sheet?.maps?.iso, null, { timeout: 40000 });
  await wait(600);
  let s3 = await sheet();
  ok(s3.pic.length === 1 && s3.pic[0].data !== before, 'a new hole: the picture is made again and differs');
  const px3 = await pixels(s3.pic[0].data);
  ok(px3.bands >= 3 && px3.drawn > 0, 'and still shows the part (' + px3.bands + ' bands)');
  // scale: the picture follows
  await click('iso');
  await pick('view-scale', (await page.$$eval('[data-props] [data-draw="view-scale"] option', (o) => o.map((x) => x.value).filter(Boolean)))[0]);
  const s4 = await sheet();
  ok(near(s4.pic[0].x, s4.iso.x) && near(s4.pic[0].y, s4.iso.y) && near(s4.pic[0].w, s4.iso.w, 0.5) && near(s4.pic[0].h, s4.iso.h, 0.5) && s4.pic[0].data !== s3.pic[0].data, `a new view scale: the picture follows (${s4.iso.s}) and is made again`);
  // drag: the view moves, the picture moves with it and is the same picture
  const c = await at('iso', 0, 0).catch(() => null);
  const cen = await pc(() => { const q = window.partcraft.drawing.sheet.maps.iso; const sv = document.querySelector('[data-sheet] svg'); const g = sv.querySelector('g').getScreenCTM(); const p = new DOMPoint(q.x + q.w / 2, q.y + q.h / 2).matrixTransform(g); return [p.x, p.y]; });
  await page.mouse.move(cen[0], cen[1]); await page.mouse.down(); await page.mouse.move(cen[0] - 60, cen[1] + 30, { steps: 6 }); await page.mouse.up(); await settled();
  const s5 = await sheet();
  ok(Math.abs(s5.iso.x - s4.iso.x) > 1 && near(s5.pic[0].x, s5.iso.x) && near(s5.pic[0].y, s5.iso.y) && s5.pic[0].data === s4.pic[0].data, `drag: the picture goes with the view (moved ${(s5.iso.x - s4.iso.x).toFixed(1)} mm) and is not made again`);
  // exports
  const pdf = await download(() => tool('dr-pdf'));
  const pb = fs.readFileSync(pdf).toString('latin1');
  ok((pb.match(/\/Subtype \/Image/g) || []).length === 1 && /DCTDecode/.test(pb), 'PDF: one JPEG picture');
  const svg = fs.readFileSync(await download(() => tool('dr-svg')), 'utf8');
  ok((svg.match(/<image /g) || []).length === 1 && svg.indexOf('<image ') < svg.indexOf('data-layer="lines"'), 'SVG: one picture, under the lines');
  const png = await pc(async () => { const m = await import('/assets/apps/partcraft/dev/drawing-png.js'); const r = await m.sheetPng(window.partcraft.drawing.sheet, { dpi: 96 });
    const img = new Image(); img.src = URL.createObjectURL(new Blob([r.bytes], { type: 'image/png' })); await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0);
    const mm = window.partcraft.drawing.sheet.maps.iso, k = r.w / window.partcraft.drawing.sheet.w;
    const d = g.getImageData(Math.round((mm.x + mm.w * 0.5) * k), Math.round((window.partcraft.drawing.sheet.h - mm.y - mm.h * 0.5) * k), 1, 1).data; return { w: r.w, px: [d[0], d[1], d[2]] }; });
  ok(png.px.some((v) => v < 235), 'PNG: the middle of the pictorial view is not white: ' + png.px);
  await pick('view-shade', 'only').catch(() => {});
  const dxfFile = await download(() => tool('dr-dxf'));
  const dxf = fs.readFileSync(dxfFile, 'utf8');
  const st = await h.statusText();
  ok(/1 shaded picture is left out/.test(st), 'DXF: the status line says one shaded picture was left out: ' + st.slice(0, 160));
  const ents = (txt) => (txt.match(/^(LINE|LWPOLYLINE)\s*$/gm) || []).length;
  await click('iso');
  await pick('view-shade', '');
  const dxf2 = fs.readFileSync(await download(() => tool('dr-dxf')), 'utf8');
  ok(ents(dxf) > 20 && Math.abs(ents(dxf) - ents(dxf2)) <= 6, `DXF: the shaded view's lines are in the file (${ents(dxf)} entities, ${ents(dxf2)} when shown as lines)`);
  ok(!/shaded picture/.test(await h.statusText()), 'with Lines again, no picture is counted');
  // a section view and a detail have no Shown as
  await tool('dr-detail');
  const dp = await at('front', 30, 10); await page.mouse.click(dp[0], dp[1]); await settled();
  const det = await pc(() => window.partcraft.part.drawing.detail?.of || window.partcraft.part.drawing.views?.at(-1)?.type);
  await click(await pc(() => (window.partcraft.part.drawing.detail ? 'detail' : window.partcraft.part.drawing.views.at(-1).id)));
  ok(det && !(await page.isVisible('[data-props] [data-draw="view-shade"]').catch(() => false)), 'a detail view has no Shown as');
  await click('iso'); await pick('view-shade', 'only');
  // save, open again, open the drawing: shaded again, no picture data in the file
  const text = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  ok(!/data:image|base64/.test(text) && JSON.parse(text).drawing.layout.iso.shade === 'only', 'the saved file holds the choice and no picture data');
  await pc(() => window.partcraft.leaveDrawing());
  await pc((t) => window.partcraft.openText(t, 'Plate.partcraft.json'), text); await built();
  await tool('drawing');
  await page.waitForFunction(() => window.partcraft.mode === 'drawing' && window.partcraft.drawing?.sheet?.maps?.iso, null, { timeout: 40000 });
  await wait(600);
  const s6 = await sheet();
  ok(s6.pic.length === 1 && s6.shadeLines > 0, 'opened again: the view is shaded again without a click');
  ok(appProblems().length === 0, 'no console errors' + (appProblems().length ? ': ' + appProblems().join(' | ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const a = cliArgs();
  if (!process.argv.includes('--out')) a.out = path.join(REPO, 'tmp/drawing-shade/shots');
  const h = await startHarness({ ...a, exact: false });
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
