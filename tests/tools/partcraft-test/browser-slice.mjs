#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-slice.mjs — 0.14 MW.279: Slice at a height at /lab/partcraft. Acceptance steps 1 to 5 of docs/market-builds/MW.279.md:
 * a holed box sliced in Measure, the heights table and its CSV, a cone, the script call, the assistant tool, and the saved
 * DXF opened in /lab/cadcraft. Runs here or on the workstation:
 *   tools/gpu-remote/run.sh --session mw279 --lab -- tools/partcraft-test/browser-slice.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const OUT = path.resolve('tmp/shots/mw279');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b, t) => Math.abs(a - b) <= t;

const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => {
  try {
    localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-autofocus', 'off');
    const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}');
    p.off = { ...(p.off || {}), print3d: 'user' }; if (p.on) delete p.on.print3d;
    localStorage.setItem(k, JSON.stringify(p));
  } catch { /* no storage */ }
});
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const pc = (fn, a) => page.evaluate(fn, a);
const built = () => pc(() => window.partcraft.built());
const shot = async (name) => { await page.waitForTimeout(200); await page.screenshot({ path: path.join(OUT, name + '.png') }); };
const value = async (key) => (await page.textContent(`[data-slice-value="${key}"]`)).trim();
const num = async (key) => parseFloat(await value(key));
const outlines = () => pc(() => { let n = 0; window.partcraft.view.overlays.get('measure')?.traverse((o) => { if (o.isLineLoop) n++; }); return n; });
const download = async (selector) => { const [d] = await Promise.all([page.waitForEvent('download'), page.click(selector)]); const file = path.join(OUT, d.suggestedFilename()); await d.saveAs(file); return { file, text: fs.readFileSync(file, 'utf8'), name: d.suggestedFilename() }; };
const enter = async (selector, text) => { await page.fill(selector, text); await page.press(selector, 'Enter'); await page.waitForTimeout(120); };

try {
  await page.goto(BASE + '/lab/partcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 });
  await built();

  console.log('\n== 1. a 40 × 30 × 20 box with a Ø10 hole from the top');
  await pc((t) => window.partcraft.openText(t, 'Holed.partcraft.json'), await pc(() => {
    const { P, S } = window.partcraft;
    const part = P.newPart('Holed');
    const sk = S.newSketch(); S.addRect(sk, [0, 0], [40, 30]); S.addCircle(sk, [20, 15], 5);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
    P.addFeature(part, 'extrude', { sketch: s1.id, depth: 20 });
    return JSON.stringify(part);
  }));
  await built();
  const bbox = await pc(() => window.partcraft.regen.stats.bbox);
  console.log('  part bbox', JSON.stringify(bbox));
  await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); });
  await page.focus('.pc-stage canvas'); await page.keyboard.press('m');
  await page.click('[data-measure-slice]');
  ok(await page.isVisible('[data-slice]') && (await page.inputValue('[data-slice-plane]')) === 'top', 'Measure, Slice: the card, Top plane');
  ok((await page.inputValue('[data-slice-height]')) === '10', 'it starts at the middle height, 10');
  await enter('[data-slice-height]', '12');
  await enter('[data-slice-height]', '10');
  const area = await num('area'), perimeter = await num('perimeter');
  ok(near(area, 1121.5, 0.2), 'area ' + (await value('area')) + ' (about 1121.5 mm²)');
  ok(near(perimeter, 140 + 10 * Math.PI, 0.05), 'perimeter ' + (await value('perimeter')) + ' (140 plus the circle)');
  ok((await value('pieces')) === '1' && (await value('holes')) === '1', 'one outline with one hole');
  ok((await outlines()) === 2, 'two outlines drawn on the part');
  ok((await value('size')) === '40 mm × 30 mm', 'size ' + (await value('size')));
  await shot('1-slice');

  await page.locator('[data-slice-slider]').evaluate((e) => { e.value = '5'; e.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.waitForTimeout(150);
  ok((await page.inputValue('[data-slice-height]')) === '5' && near(await num('area'), area, 1e-3), 'dragging the slider moves the height');
  await enter('[data-slice-height]', '25');
  ok(await page.isVisible('[data-slice-none]') && (await outlines()) === 0 && await page.isDisabled('[data-slice-save="dxf"]'), 'above the part: it says the plane misses; nothing to save');
  await enter('[data-slice-height]', '20');
  ok(await page.isVisible('[data-slice-nudged]') && near(await num('area'), area, 1e-3) && (await outlines()) === 2, 'in the top face: one outline and one hole, and it says the plane was moved');
  await enter('[data-slice-height]', '10');

  console.log('\n== 2. heights 0 to 20 step 5');
  await page.fill('[data-slice-from]', '0'); await page.fill('[data-slice-to]', '20'); await page.fill('[data-slice-step]', '5');
  await page.click('[data-slice-make]');
  const rows = await pc(() => [...document.querySelectorAll('[data-slice-table] tbody tr')].map((r) => [...r.children].map((c) => c.textContent)));
  ok(rows.length === 5 && rows.every((r) => r[1] === rows[0][1]) && rows.map((r) => r[0]).join() === '0,5,10,15,20', 'five rows of the same area: ' + rows.map((r) => r[0] + '=' + r[1]).join(' '));
  const csv = await download('[data-slice-csv]');
  const lines = csv.text.trim().split(/\r\n/);
  ok(csv.name.endsWith('.csv') && lines.length === 6 && lines[0].startsWith('"Height (mm)","Area (mm²)"') && near(Number(lines[3].split(',')[1]), area, 1e-3), 'CSV saved: ' + csv.name + ' | ' + lines[0] + ' | ' + lines[3]);
  await page.locator('[data-slice-table]').scrollIntoViewIfNeeded();
  await shot('2-table');
  await page.fill('[data-slice-step]', '0.01');
  await page.click('[data-slice-make]');
  ok((await page.locator('[data-slice-table]').count()) === 0 && /500/.test(await page.textContent('[data-status]')), 'more than 500 rows is refused: ' + (await page.textContent('[data-status]')));

  console.log('\n== saved outlines, inches, a picked face, Esc');
  const dxf = await download('[data-slice-save="dxf"]');
  ok(dxf.name.endsWith('.dxf') && (dxf.text.match(/\r\nPOLYLINE\r\n/g) || []).length === 2, 'DXF saved with two closed outlines: ' + dxf.name);
  const svg = await download('[data-slice-save="svg"]');
  ok(svg.text.includes('<svg') && (svg.text.match(/<path /g) || []).length === 2 && /width="40.000mm"/.test(svg.text), 'SVG saved, 40 mm wide, two paths');
  await page.selectOption('[data-measure-units]', 'in');
  await page.waitForTimeout(150);
  ok(/in²/.test(await value('area')) && near(await num('area'), area / 645.16, 1e-3) && near(Number(await page.inputValue('[data-slice-height]')), 10 / 25.4, 1e-3), 'inches: ' + (await value('area')) + ' at ' + (await page.inputValue('[data-slice-height]')) + ' in');
  await page.selectOption('[data-measure-units]', 'mm');
  await page.click('[data-slice-pick]');
  const [x, y] = await pc((p) => {
    const v = window.partcraft.view, q = v.camera.position.clone().set(p[0], p[1], p[2]).project(v.camera), r = v.canvas.getBoundingClientRect();
    return [r.left + (q.x + 1) / 2 * r.width, r.top + (1 - q.y) / 2 * r.height];
  }, [34, bbox.max[1], bbox.min[2] + 6]);
  await page.mouse.click(x, y); await page.waitForTimeout(200);
  ok((await page.inputValue('[data-slice-plane]')) === 'face' && (await page.inputValue('[data-slice-height]')) === '10' && near(await num('area'), area, 1e-3), 'picked the top face: depth 10 below it, same area (' + (await page.inputValue('[data-slice-plane]')) + ' ' + (await page.inputValue('[data-slice-height]')) + ')');
  await page.focus('[data-slice-back]'); await page.keyboard.press('Escape'); await page.waitForTimeout(100);
  ok(!(await page.isVisible('[data-slice]')) && await page.isVisible('[data-measure-slice]') && (await outlines()) === 0, 'Esc goes back to Measure; the outlines go');
  await page.focus('.pc-stage canvas'); await page.keyboard.press('Escape');

  console.log('\n== the assistant tool');
  await pc(() => window.partcraft.control.configure({ enabled: true, groups: ['read'] }));
  const rpc = (method, params) => pc(async ([method, params]) => window.partcraft.control.handle({ jsonrpc: '2.0', id: Math.floor(performance.now() * 1000), method, params }, 'mw279', { name: 'Helper', version: '1' }), [method, params]);
  const list = (await rpc('tools/list')).result.tools;
  ok(list.some((t) => t.name === 'slice_at' && t.annotations?.readOnlyHint === true), 'slice_at is listed, read-only');
  const res = (await rpc('tools/call', { name: 'slice_at', arguments: { height: 10 } })).result;
  const d = res.structuredContent;
  ok(!res.isError && near(d.area, area, 1e-3) && d.pieces === 1 && d.holes === 1 && d.loops.length === 2 && d.loops[0].length === 4, `slice_at: area ${d?.area}, ${d?.loops?.map((l) => l.length).join('+')} points`);
  const thin = (await rpc('tools/call', { name: 'slice_at', arguments: { height: 10, maxPoints: 24 } })).result.structuredContent;
  ok(thin.loops[1].length < d.loops[1].length && /thinned/.test(thin.note) && thin.area === d.area, 'maxPoints thins the circle and says so: ' + thin.loops.map((l) => l.length).join('+'));
  const bad = (await rpc('tools/call', { name: 'slice_at', arguments: { height: 10, normal: [0, 0, 0] } }));
  ok(!!(bad.error || bad.result.isError), 'a normal of zero is refused');

  console.log('\n== 4. the script call');
  await page.selectOption('[data-workspace]', 'script');
  await page.waitForSelector('[data-cs-panel]');
  await page.waitForTimeout(500);
  await page.fill('[data-cs-editor]', "s = sliceAt(part(), 10);\nfprintf('area %.4f holes %d\\n', s.area, s.holes)");
  await page.focus('[data-cs-editor]'); await page.keyboard.press('F5');
  await page.waitForFunction(() => /area [\d.]+ holes|rror/.test([...document.querySelectorAll('[data-cs-console] [data-cs-out]')].map((r) => r.textContent).join('\n')), null, { timeout: 30000 }).catch(() => {});
  const out = await pc(() => [...document.querySelectorAll('[data-cs-console] [data-cs-out]')].map((r) => r.textContent).join('\n'));
  const said = /area ([\d.]+) holes (\d+)/.exec(out);
  ok(said && near(Number(said[1]), area, 1e-3) && said[2] === '1', 'the script prints the same area: ' + (said ? said[0] : out.slice(-200)));
  await shot('4-script');
  await page.selectOption('[data-workspace]', 'design');

  console.log('\n== 3. a cone');
  await pc((t) => window.partcraft.openText(t, 'Cone.partcraft.json'), await pc(() => {
    const { P, S } = window.partcraft;
    const part = P.newPart('Cone');
    const sk = S.newSketch();
    const a = S.addLine(sk, [0, 0], [10, 0]), b = S.addLine(sk, a.p2, [0, 20]); S.addLine(sk, b.p2, a.p1);
    const axis = S.addLine(sk, [0, 0], [0, 20], { construction: true });
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk });
    P.addFeature(part, 'revolve', { sketch: s1.id, axis: axis.id, op: 'add', angle: 360 });
    return JSON.stringify(part);
  }));
  await built();
  await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); });
  await page.focus('.pc-stage canvas'); await page.keyboard.press('m');
  await page.click('[data-measure-slice]');
  await page.fill('[data-slice-from]', '0'); await page.fill('[data-slice-to]', '18'); await page.fill('[data-slice-step]', '3');
  await page.click('[data-slice-make]');
  const cone = await pc(() => [...document.querySelectorAll('[data-slice-table] tbody tr')].map((r) => Number(r.children[1].textContent)));
  ok(cone.length === 7 && cone.every((v, i) => v > 0 && (i === 0 || v < cone[i - 1])), 'the areas fall with height: ' + cone.join(' > '));
  await shot('3-cone');

  console.log('\n== 5. the DXF in CadCraft');
  const cad = await ctx.newPage();
  cad.on('pageerror', (e) => problems.push('cadcraft pageerror: ' + e.message));
  await cad.goto(BASE + '/lab/cadcraft', { waitUntil: 'networkidle' });
  await cad.waitForFunction(() => window.cadcraft && window.cadcraft.doc, null, { timeout: 60000 });
  await cad.waitForTimeout(800);
  const dt = await cad.evaluateHandle((text) => { const d = new DataTransfer(); d.items.add(new File([text], 'Holed-slice.dxf', { type: 'image/vnd.dxf' })); return d; }, dxf.text);
  for (const type of ['dragenter', 'dragover', 'drop']) await cad.dispatchEvent('canvas', type, { dataTransfer: dt });
  await cad.waitForFunction(() => window.cadcraft.doc.all().length >= 2, null, { timeout: 30000 }).catch(() => {});
  await cad.waitForTimeout(500);
  const got = await cad.evaluate(() => window.cadcraft.doc.all().map((e) => {
    const pts = e.pts || e.points || e.vertices || [];
    const xs = pts.map((p) => p.x ?? p[0]), ys = pts.map((p) => p.y ?? p[1]);
    return { type: e.type, closed: !!e.closed, n: pts.length, w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
  }));
  ok(got.length === 2 && got.every((e) => e.closed) && got.some((e) => e.n === 4 && near(e.w, 40, 1e-3) && near(e.h, 30, 1e-3)) && got.some((e) => e.n > 20 && near(e.w, 10, 0.05) && near(e.h, 10, 0.05)), 'a rectangle 40 × 30 and a circle of 10: ' + JSON.stringify(got));
  await cad.evaluate(() => { window.cadcraft.engine.text('ZOOM'); });   // the command's promise is not waited for
  await cad.evaluate(() => { window.cadcraft.engine.text('E'); });
  await cad.waitForTimeout(500);
  await cad.screenshot({ path: path.join(OUT, '5-cadcraft.png') });
  ok(problems.length === 0, 'no console errors' + (problems.length ? ': ' + problems.join(' | ') : ''));
} catch (err) {
  fail++;
  console.log('  FAIL ' + (err.stack || err));
  if (problems.length) console.log('    ' + problems.join('\n    '));
  await page.screenshot({ path: path.join(OUT, 'zz-failure.png') }).catch(() => {});
}
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
