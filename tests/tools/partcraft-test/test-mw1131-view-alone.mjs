#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-mw1131-view-alone.mjs — 0.16 MW.1131: the Hidden lines setting (sheet and view), and one view of a drawing alone at true size
 * (drawing-view-alone.js) as SVG, DXF and DWG. A 80 x 40 x 20 block with a blind hole, seen from the front.
 *   node tools/partcraft-test/test-mw1131-view-alone.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/'), CAD = path.join(REPO, 'public_html/assets/apps/cadcraft/dev/');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (process.argv.includes('--verbose')) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const imp = (dir) => (f) => import(pathToFileURL(dir + f).href);
const pc = imp(DEV), cc = imp(CAD);
const K = await pc('kernel.js'), P = await pc('part.js'), S = await pc('sketch.js'), D = await pc('drawing.js'), B = await pc('bodies.js'), DM = await pc('drawing-model.js');
const VA = await pc('drawing-view-alone.js'), T = await pc('drawing-tangent.js');
const { solveSketch } = await pc('solver.js');
const I18N = await pc('i18n.js'); I18N.init({ strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const CI = await cc('i18n.js'); CI.init({ strings: JSON.parse(fs.readFileSync(CAD + 'lang/en.json', 'utf8')) });
const { readDxf } = await cc('dxf.js');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();
const date = new Date('2026-12-07T00:00:00Z');

const block = (hole) => {
  const part = P.newPart('Block'), sk = S.newSketch(), r = S.addRect(sk, [0, 0], [80, 40]);
  S.addConstraint(sk, 'distance', [r.lines[0]]); S.addConstraint(sk, 'distance', [r.lines[1]]); solveSketch(sk);
  const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
  const e = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 20 });
  if (hole) { const b = S.newSketch(); S.addPoint(b, 40, 20); const s = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e.id, face: 'end' }, sketch: b }); P.addFeature(part, 'hole', { sketch: s.id, d: 10, depth: 8, through: false }); }
  return part;
};
const viewsOf = (part, drawing) => { const regen = K.regenerate(part, M); return D.meshViews(B.exportBodies(part, regen, { hidden: false }).mesh, { M, drawing, faces: regen.faces }); };
const fresh = () => ({ section: null, detail: null, notes: [], rings: true });
const compose = (data, drawing) => D.composeSheet(data, { name: 'Block', date, drawing });
const hiddenLen = (sh) => sh.strokes.filter((s) => s.dash?.join() === '2,1').reduce((n, s) => n + s.segs.length, 0);
const aloneHidden = (a) => a.strokes.filter((s) => s.dash && s.dash.length === 2).reduce((n, s) => n + s.segs.length, 0);

console.log('\n== the setting: read, write, older files');
{
  const d = fresh(); d.hiddenEdges = 'off'; DM.setLayout(d, 'front', { hiddenEdges: 'on' });
  const part = block(false); part.drawing = d;
  const back = P.readPart(P.toJSON(part)).drawing;
  ok(back.hiddenEdges === 'off' && back.layout.front.hiddenEdges === 'on', 'sheet and view setting survive the file');
  const old = block(false); old.drawing = fresh();
  ok(!/hiddenEdges/.test(P.toJSON(old)), 'a drawing that never set it writes nothing new');
  const bad = block(false); bad.drawing = { ...fresh(), hiddenEdges: 'maybe' };
  let threw = false; try { P.readPart(P.toJSON(bad)); } catch { threw = true; } ok(threw, 'a wrong value is refused by the reader');
  ok(!T.hiddenEdgesOn({ hiddenEdges: 'off' }, 'front') && T.hiddenEdgesOn({ hiddenEdges: 'off', layout: { front: { hiddenEdges: 'on' } } }, 'front') && T.hiddenEdgesOn({}, 'front'), 'the view says over the sheet; absent = shown');
}

console.log('\n== hidden lines left out of the sheet');
const part = block(true), data = viewsOf(part, fresh());
const base = compose(data, fresh());
ok(hiddenLen(base) > 0, 'the front view has dashed edges (' + hiddenLen(base) + ')');
const noFront = fresh(); DM.setLayout(noFront, 'front', { hiddenEdges: 'off' });
const sFront = compose(data, noFront);
ok(hiddenLen(sFront) > 0 && hiddenLen(sFront) < hiddenLen(base), 'the front view alone left out: the other views keep theirs (' + hiddenLen(sFront) + ' of ' + hiddenLen(base) + ')');
const noAll = fresh(); noAll.hiddenEdges = 'off';
ok(hiddenLen(compose(data, noAll)) === 0, 'the sheet setting leaves them out of every view');
const onFront = { ...noAll, layout: { front: { hiddenEdges: 'on' } } };
ok(hiddenLen(compose(data, onFront)) > 0, 'a view set to Shown keeps them on a sheet that leaves them out');
const sFile = (await import(pathToFileURL(DEV + 'drawing-svg.js').href)).sheetSvg(compose(data, noAll));
ok(!/stroke-dasharray="2 1"/.test(sFile), 'the SVG of the sheet has no hidden-line dashes');

console.log('\n== one view alone');
const sheet = compose(data, fresh());
const a = VA.viewAlone(sheet, 'front');
ok(Math.abs(a.w - 80) < 1e-6 && Math.abs(a.h - 20) < 1e-6, 'size 80 x 20 (' + a.w + ' x ' + a.h + ')');
const all = a.strokes.flatMap((s) => s.segs);
ok(all.every((g) => g.every((v) => v > -1e-9 && v < 80 + 1e-9)), 'lower left at 0,0');
ok(a.texts.length === 0 && a.fills.length === 0 && !a.images.length, 'no words, fills or pictures');
ok(aloneHidden(a) > 0, 'its hidden edges are in it');
const nh = VA.viewAlone(compose(data, (() => { const d = fresh(); DM.setLayout(d, 'front', { hiddenEdges: 'off' }); return d; })()), 'front');
ok(aloneHidden(nh) === 0 && Math.abs(nh.w - 80) < 1e-6, 'hidden_lines false: none, same size');
const scaled = (s) => { const d = fresh(); d.scale = s; return VA.viewAlone(compose(data, d), 'front'); };
const half = scaled(0.5), twice = scaled(2);
ok(half.alone.scale !== twice.alone.scale, 'two sheet scales (' + half.alone.scale + ', ' + twice.alone.scale + ')');
const dxfOf = async (x) => (await VA.viewFile(x, 'front', 'dxf')).bytes;
// compose again through viewFile so the file is made the way the app makes it
const f1 = Buffer.from(await VA.viewFile(compose(data, { ...fresh(), scale: 0.5 }), 'front', 'dxf').then((r) => r.bytes)), f2 = Buffer.from(await VA.viewFile(compose(data, { ...fresh(), scale: 2 }), 'front', 'dxf').then((r) => r.bytes));
ok(Buffer.compare(f1, f2) === 0, '1:2 and 2:1 sheets give the same DXF (' + f1.length + ' bytes)');
if (Buffer.compare(f1, f2) !== 0 && process.env.DBG) { const A = f1.toString().split("\r\n"), B2 = f2.toString().split("\r\n"); for (let i = 0; i < A.length; i++) if (A[i] !== B2[i]) { console.log(i, A.slice(i-2,i+3), B2.slice(i-2,i+3)); break; } }
const doc = readDxf(f1.toString('latin1'));
const layers = [...new Set(doc.entities.map((e) => e.layer))];
ok(!layers.some((l) => /BORDER|TEXT|STAMP/.test(l)), 'no entity on the border, text or stamp layers: ' + layers.join(' '));
ok(layers.includes('PC-VISIBLE') && layers.includes('PC-HIDDEN'), 'layers named as in the sheet DXF');
const xs = doc.entities.flatMap((e) => [e.x1, e.x2]).filter((v) => v !== undefined), ys = doc.entities.flatMap((e) => [e.y1, e.y2]).filter((v) => v !== undefined);
ok(Math.abs(Math.max(...xs) - Math.min(...xs) - 80) < 1e-6 && Math.abs(Math.max(...ys) - Math.min(...ys) - 20) < 1e-6, 'the DXF measures 80 x 20');
const svg = new TextDecoder().decode((await VA.viewFile(sheet, 'front', 'svg')).bytes);
ok(/width="80mm" height="20mm" viewBox="0 0 80 20"/.test(svg) && !/<text/.test(svg.replace(/<g data-layer="words"[\s\S]*$/, '')), 'SVG: width and height in mm are the view\'s size');
const dwg = (await VA.viewFile(sheet, 'front', 'dwg')).bytes;
ok(dwg.length > 1000 && String.fromCharCode(...dwg.slice(0, 6)) === 'AC1015', 'DWG written');
const nodash = Math.min(...a.strokes.filter((s) => s.dash).flatMap((s) => s.dash));
ok(nodash > 0, 'dashes kept: ' + a.strokes.filter((s) => s.dash).map((s) => s.dash.join(',')).join(' '));
let refused = ''; try { VA.viewAlone(sheet, 'nope'); } catch (e) { refused = e.message; } ok(/not on the sheet/.test(refused), 'an unknown view is refused in words');
{
  const dd = fresh(); DM.addBreak?.(dd, { of: 'front', axis: 'u', from: 20, to: 50 });
  let m = ''; try { VA.viewAlone(compose(data, dd), 'front'); } catch (e) { m = e.message; }
  ok(/break lines/.test(m) || !DM.addBreak, 'a broken view is refused in words');
}
{ const o = await VA.withViewOverrides(fresh(), 'front', { hiddenLines: false, tangent: 'thin' }); ok(o.layout.front.hiddenEdges === 'off' && o.layout.front.tangent === 'thin', 'overrides land on the copy'); }

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
