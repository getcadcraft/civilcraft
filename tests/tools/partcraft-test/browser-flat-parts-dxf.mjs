#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-flat-parts-dxf.mjs: MW.343 on the page as it ships (https://getcadcraft.com/lab/partcraft, headless Chromium): Export › Flat parts as DXF….
 * An assembly of two equal side panels (a finger notch, a 10 mm hole), a base with a 3 mm pocket and a turned knob. Real clicks; the downloaded zip is
 * read back here and one DXF is opened in /lab/cadcraft.
 *   PC_EXACT=0 node tools/partcraft-test/browser-flat-parts-dxf.mjs [--state <file>] [--out <dir>]
 */
import { startHarness, cliArgs } from './browser-harness.mjs';
import path from 'node:path';
import fs from 'node:fs';
import { inflateRawSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';

const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ctx, ok, pc, shot } = h;
const DEV = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/partcraft/dev/');
const I = await import(DEV + '/i18n.js');
I.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + '/lang/en.json', 'utf8')) });
const A = await import(DEV + '/assembly.js'), P = await import(DEV + '/part.js'), S = await import(DEV + '/sketch.js');
const TMP = fs.mkdtempSync('/tmp/mw343-');
const front = { kind: 'base', name: 'front' };
const sk = (p, plane, draw) => { const s = S.newSketch(); draw(s); return P.addFeature(p, 'sketch', { plane, sketch: s }); };
const panel = (name, w, hgt, extra) => { const p = P.newPart(name); const a = sk(p, front, (s) => S.addRect(s, [0, 0], [w, hgt])); const ex = P.addFeature(p, 'extrude', { sketch: a.id, depth: 12 }); extra?.(p, ex); p.material = { name: 'Plywood 12', density: 0.6 }; return p; };
const cutOn = (p, ex, draw, depth) => { const s = sk(p, { kind: 'face', feature: ex.id, face: 'end' }, draw); P.addFeature(p, 'extrude', { sketch: s.id, op: 'cut', depth }); };
const side = panel('Side', 100, 60, (p, ex) => { cutOn(p, ex, (s) => S.addRect(s, [0, 0], [20, 10]), 12); cutOn(p, ex, (s) => S.addCircle(s, [60, 30], 5), 12); });
const base = panel('Base', 100, 80, (p, ex) => { cutOn(p, ex, (s) => S.addRect(s, [20, 20], [60, 50]), 3); });
const knob = P.newPart('Knob');
{ const s = sk(knob, front, (q) => { S.addLine(q, [0, -5], [0, 35], { construction: true }); S.addLine(q, [0, 0], [15, 0]); S.addLine(q, [15, 0], [5, 30]); S.addLine(q, [5, 30], [0, 30]); S.addLine(q, [0, 30], [0, 0]); }); P.addFeature(knob, 'revolve', { sketch: s.id, angle: 360 }); }
const asm = A.newAssembly('Cabinet');
const T = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
const s1 = A.insertPart(asm, side), s2 = A.insertPart(asm, P.readPart(JSON.parse(JSON.stringify(side)))), b = A.insertPart(asm, base), k = A.insertPart(asm, knob);
s1.place = T(0, 0, 0); s2.place = T(0, 100, 0); b.place = T(150, 0, 0); k.place = T(300, 0, 0);

const unzip = (data) => { const u = new Uint8Array(data), dv = new DataView(u.buffer), res = {}; let o = 0;
  while (o + 30 <= u.length && dv.getUint32(o, true) === 0x04034b50) { const meth = dv.getUint16(o + 8, true), cs = dv.getUint32(o + 18, true), nl = dv.getUint16(o + 26, true), el = dv.getUint16(o + 28, true), nm = new TextDecoder().decode(u.subarray(o + 30, o + 30 + nl)); const raw = u.subarray(o + 30 + nl + el, o + 30 + nl + el + cs); res[nm] = Buffer.from(meth === 8 ? inflateRawSync(raw) : raw); o += 30 + nl + el + cs; }
  return res; };
const wait = async () => { await pc(() => window.partcraft.asmBuilt()); await page.waitForTimeout(250); };
const open = async () => { await page.click('[data-export-menu] summary'); await page.click('[data-export-menu] [data-cmd="export-flat-dxf"]'); await page.waitForSelector('[data-fp-window]'); await page.waitForTimeout(150); };
const save = async () => { const [d] = await Promise.all([page.waitForEvent('download'), page.click('dialog button[data-key="download"]')]); const f = path.join(TMP, d.suggestedFilename()); await d.saveAs(f); return { name: d.suggestedFilename(), data: fs.readFileSync(f) }; };
const DX = await import(DEV + '/dxfread/dxf-model.js');
const ents = (text) => { const m = DX.readDxfModel(text), o = []; const walk = (x) => { if (!x) return; if (Array.isArray(x)) x.forEach(walk); else if (x.type) o.push(x); else for (const v of Object.values(x)) if (v && typeof v === 'object') walk(v); }; walk(m.blocks); return o; };

try {
  await ctx.addInitScript(() => localStorage.setItem('cc-autofocus', 'off'));
  await h.open();
  await pc((t) => window.partcraft.openText(t, 'Cabinet.partcraft-asm.json'), A.toJSON(asm));
  await wait();
  console.log('\n== 1-2. the window');
  await open();
  const rows = await page.locator('[data-fp-part]').evaluateAll((l) => l.map((r) => [r.dataset.fpPart, r.dataset.fpQty, r.cells[1].textContent]));
  console.log('  rows: ' + JSON.stringify(rows));
  ok(rows.length === 2 && rows.some((r) => r[0] === 'Side' && r[1] === '2' && /^12 mm$/.test(r[2])) && rows.some((r) => r[0] === 'Base' && r[1] === '1'), 'two different flat parts listed with thickness and quantity (the two equal sides once, quantity 2)');
  const left = await page.locator('[data-fp-left-name]').allTextContents();
  ok(left.length === 1 && /^Knob/.test(left[0]), 'the turned knob is listed as left out: ' + left);
  await shot('mw343-1-window');
  console.log('\n== 3. the download');
  const dl = await save();
  const files = unzip(dl.data);
  console.log('  ' + dl.name + ': ' + Object.keys(files).join(' | '));
  ok(Object.keys(files).sort().join('|') === 'Base.dxf|Side.dxf|parts.csv', 'zip holds one DXF per different panel and parts.csv');
  const csv = files['parts.csv'].toString('utf8');
  ok(/^file,name,thickness,material,quantity,width,height/.test(csv) && /Side\.dxf,Side,12,Plywood 12,2,100,60/.test(csv) && /Base\.dxf,Base,12,Plywood 12,1,100,80/.test(csv), 'parts.csv quantities and sizes: ' + csv.replace(/\r?\n/g, ' / '));
  const e1 = ents(files['Base.dxf'].toString('utf8'));
  ok(e1.some((e) => e.layer === 'POCKET_3.00') && e1.some((e) => e.layer === 'CUT'), 'Base.dxf has CUT and POCKET_3.00');
  console.log('\n== 5. corner relief');
  await open();
  await page.check('[data-fp-relief]'); await page.fill('[data-fp-dia]', '6'); await page.dispatchEvent('[data-fp-dia]', 'change'); await page.waitForTimeout(150);
  const made = await page.locator('[data-fp-summary]').getAttribute('data-fp-relief-made');
  ok(Number(made) === 5, 'five reliefs: the notch corner of each different side (1) and the pocket (4): ' + made);
  await shot('mw343-2-relief');
  const dl2 = await save(); const files2 = unzip(dl2.data);
  const sideEnts = ents(files2['Side.dxf'].toString('utf8')), baseEnts = ents(files2['Base.dxf'].toString('utf8'));
  const withBulge = (l) => l.filter((e) => /poly/i.test(e.type)).map((e) => (e.vertices || []).filter((v) => v.bulge).length);
  ok(withBulge(sideEnts).reduce((s, n) => s + n, 0) === 1, 'Side: the one inside corner carries a relief');
  ok(withBulge(baseEnts.filter((e) => e.layer === 'POCKET_3.00')).reduce((s, n) => s + n, 0) === 4 && withBulge(baseEnts.filter((e) => e.layer === 'CUT')).reduce((s, n) => s + n, 0) === 0, 'Base: four reliefs in the pocket, none on the outside corners');
  fs.writeFileSync(path.join(TMP, 'Side-relief.dxf'), files2['Side.dxf']);
  fs.writeFileSync(path.join(TMP, 'Base.dxf'), files['Base.dxf']);
  fs.writeFileSync(path.join(TMP, 'Side.dxf'), files['Side.dxf']);

  console.log('\n== 4. a DXF opened in /lab/cadcraft');
  const cc = await ctx.newPage(); cc.setDefaultTimeout(15000);
  await cc.goto('https://getcadcraft.com/lab/cadcraft', { waitUntil: 'networkidle' });
  await cc.waitForFunction(() => !!window.cadcraft);
  await cc.locator('input[type=file]').first().setInputFiles(path.join(TMP, 'Side.dxf'));
  await cc.waitForFunction(() => window.cadcraft.doc.meta.source === 'Side.dxf', null, { timeout: 30000 });
  await cc.waitForTimeout(700);
  const list = await cc.evaluate(() => [...window.cadcraft.doc.entities.values()].map((e) => ({ type: e.type, layer: e.layer, closed: e.closed, r: e.r, cx: e.cx ?? e.c?.x, cy: e.cy ?? e.c?.y, pts: e.pts?.map((p) => [p.x, p.y]) })));
  console.log('  ' + JSON.stringify(list).slice(0, 500));
  const cutPoly = list.find((e) => e.layer === 'CUT' && e.pts), cutCircle = list.find((e) => e.layer === 'CUT' && e.type === 'circle');
  ok(cutPoly && cutPoly.closed, 'a closed outline on CUT');
  ok(cutCircle && Math.abs(cutCircle.r - 5) < 0.01, 'the hole is a circle on CUT, radius 5 (' + cutCircle?.r + ')');
  const xs = cutPoly.pts.map((p) => p[0]), ys = cutPoly.pts.map((p) => p[1]);
  ok(Math.abs(Math.max(...xs) - Math.min(...xs) - 100) < 0.01 && Math.abs(Math.max(...ys) - Math.min(...ys) - 60) < 0.01, 'the outline is 100 x 60 to 0.01 mm');
  await cc.locator('input[type=file]').first().setInputFiles(path.join(TMP, 'Base.dxf'));
  await cc.waitForFunction(() => window.cadcraft.doc.meta.source === 'Base.dxf', null, { timeout: 30000 });
  await cc.waitForTimeout(700);
  const layers = await cc.evaluate(() => [...new Set([...window.cadcraft.doc.entities.values()].map((e) => e.layer))]);
  ok(layers.includes('POCKET_3.00') && layers.includes('CUT'), 'Base.dxf in CadCraft: layers ' + layers.join(','));
  await cc.screenshot({ path: path.join(out || TMP, 'mw343-3-cadcraft.png') }).catch(() => {});
  await cc.close();
  h.problems = h.problems.filter((p) => !/429/.test(p));
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ':\n    ' + h.problems.join('\n    ') : ''));
} catch (err) { await h.failed(err); }
await h.finish();
