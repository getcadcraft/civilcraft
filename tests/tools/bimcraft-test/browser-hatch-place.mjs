#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-hatch-place.mjs — MW.706 in the lab build, as a person uses it: a brick hatch region with a sloped side, Align pattern to
 * that side, saved and opened again, printed to PDF, a typed angle and start point, the DXF opened in lab CadCraft, Reset, and the
 * same fields on an elevation's drafting bar. Small house (fixtures/bimcraft/small-house.ifc).
 *   tools/gpu-remote/run.sh --session mw706 --lab -- tools/bimcraft-test/browser-hatch-place.mjs
 *   node tools/bimcraft-test/browser-hatch-place.mjs [--shots <dir>]        (here)
 */
// gpu-with: fixtures/bimcraft/small-house.ifc
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { openLab, REPO, BASE } from './bk-page.mjs';
import * as gpu from '../gpu-remote/browser.mjs';

const OUT = gpu.remote ? path.join(REPO, 'tmp') : fs.mkdtempSync(path.join(os.tmpdir(), 'bc-mw706-'));
fs.mkdirSync(OUT, { recursive: true });
const patFile = path.join(OUT, 'brick.pat');
fs.writeFileSync(patFile, '*BRICK, running bond\n0, 0,0, 0,75\n90, 0,0, 75,112.5, 75,-75\n');
const L = await openLab({ tag: 'bimmw706', units: 'mm', viewport: { width: 1600, height: 1100 }, launcher: gpu.remote ? gpu : null });
const { page, ok } = L;
const shot = (p, name) => p.screenshot({ path: path.join(OUT, name + '.png') });
const download = async (sel) => {
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 180000 }), page.click(sel)]);
  const file = path.join(OUT, dl.suggestedFilename().replace(/[^\w.-]/g, '_'));
  await dl.saveAs(file);
  return { file, bytes: fs.readFileSync(file) };
};
/** The straight strokes of a PDF that run at `deg` degrees. */
const pdfAt = (buf, deg) => {
  const s = buf.toString('latin1');
  let n = 0, all = 0;
  for (const m of s.matchAll(/<<([^>]*(?:>(?!>)[^>]*)*)>>\s*stream\r?\n([\s\S]*?)\r?\nendstream/g)) {
    let body = Buffer.from(m[2], 'latin1');
    if (/FlateDecode/.test(m[1])) { try { body = zlib.inflateSync(body); } catch (e) { continue; } }
    for (const l of body.toString('latin1').matchAll(/(-?[\d.]+) (-?[\d.]+) m\s+(-?[\d.]+) (-?[\d.]+) l\b/g)) {
      const dx = l[3] - l[1], dy = l[4] - l[2];
      if (Math.hypot(dx, dy) < 3) continue;
      all++;
      if (Math.abs(((Math.atan2(dy, dx) * 180 / Math.PI - deg) % 180 + 270) % 180 - 90) < 0.3) n++;
    }
  }
  return { n, all };
};
/** The picked hatch region: what the file holds and how many of its strokes run at its angle and lie on a course. */
const region = () => page.evaluate(() => {
  const d = window.bimcraftDrafting.state.items.find((x) => x.kind === 'hatch');
  const s = window.bimcraftPlan.view.scene.drafting.find((x) => x.guid === d.guid);
  const o = d.patternOrigin || [0, 0], a = (d.patternAngle || 0) * Math.PI / 180;
  let courses = 0, off = 0;
  for (let i = 0; i < s.segs.length; i += 4) {
    const [x1, y1, x2, y2] = s.segs.slice(i, i + 4), len = Math.hypot(x2 - x1, y2 - y1);
    if (len < 1 || Math.abs((x2 - x1) * Math.sin(a) - (y2 - y1) * Math.cos(a)) / len > 1e-6) continue;
    courses++;
    const c = (-(x1 - o[0]) * Math.sin(a) + (y1 - o[1]) * Math.cos(a)) / 75;
    if (Math.abs(c - Math.round(c)) > 1e-5) off++;
  }
  return { guid: d.guid, pts: d.pts, origin: d.patternOrigin || null, angle: d.patternAngle ?? null, courses, off };
});
const near = (a, b, e = 1) => Math.abs(a - b) <= e;
const openModel = async () => {
  if (!(await page.evaluate(() => !!window.bimcraftPlan?.state?.on))) await page.click('[data-model-toggle]');
  await page.waitForFunction(() => window.bimcraftPlan?.state?.on && window.bimcraftPlan.state.data?.walls?.length > 0, null, { timeout: 120000 });
  await page.click('[data-model-layout="plan"]');
  await L.settled();
};
let box, P;
const frame = () => L.frame(box[0], box[1], box[2] + 5000, box[3]);
/** Pick the region on its sloped side; its Properties show. */
const pick = async () => {
  await L.tool('select');
  await L.settled();
  await frame();
  if (!(await page.isVisible('[data-mp-drpang]'))) await L.mouseClick((P[0][0] + P[1][0]) / 2, (P[0][1] + P[1][1]) / 2);
  await page.waitForSelector('[data-mp-drpang]', { state: 'visible', timeout: 30000 });
};
const type = async (sel, v) => { await page.fill(sel, v); await page.locator(sel).press('Enter'); await page.locator(sel).evaluate((n) => n.blur()).catch(() => {}); await page.waitForTimeout(400); await L.settled(); };

try {
  await page.setInputFiles('[data-file]', path.join(REPO, 'fixtures/bimcraft/small-house.ifc'));
  await L.waitStatus(/^Opened /, 120000);
  await openModel();
  console.log('== 1. a brick region with a sloped side, Align pattern');
  await L.tool('dhatch');
  await page.waitForSelector('[data-dr-patterns]', { state: 'visible' });
  await page.click('[data-dr-patterns]');
  await page.waitForSelector('dialog[data-pat-dlg][open]');
  await page.selectOption('[data-pat-unit]', 'mm');
  await page.setInputFiles('[data-pat-file]', patFile);
  await page.waitForSelector('[data-pat-item="BRICK"]');
  await L.settled();
  await page.click('[data-pat-close]');
  await page.waitForFunction(() => !document.querySelector('[data-pat-dlg]'));
  box = await page.evaluate(() => { const S = window.bimcraftPlan.state, w = S.data.walls.filter((x) => x.storey === S.level); const xs = w.flatMap((x) => [x.a[0], x.b[0]]), ys = w.flatMap((x) => [x.a[1], x.b[1]]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; });
  await frame();
  const x0 = box[2] + 1500, y0 = box[1];
  for (const [x, y] of [[x0, y0], [x0 + 3000, y0 + 1500], [x0 + 3000, y0 + 3500], [x0, y0 + 2000]]) await L.mouseClick(x, y);
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press('Enter');
  await L.settled();
  await page.waitForFunction(() => window.bimcraftDrafting.state.items.some((d) => d.kind === 'hatch'), null, { timeout: 60000 });
  let r = await region();
  P = r.pts;
  const edge = Math.atan2(P[1][1] - P[0][1], P[1][0] - P[0][0]) * 180 / Math.PI;
  ok(r.angle === null && r.origin === null && r.courses > 10 && r.off === 0 && edge > 15, 'drawn: not placed, level courses; its side slopes ' + edge.toFixed(2) + '°');
  const pdf0 = pdfAt((await download('[data-model-print]')).bytes, edge);
  await pick();
  ok((await page.inputValue('[data-mp-drpang]')) === '0', 'Properties: Pattern angle 0, start X ' + await page.inputValue('[data-mp-drpx]'));
  await page.click('[data-mp-dralign]');
  ok(/where the pattern should start/.test(await page.textContent('[data-model-hint]')), 'Align pattern asks for the start point');
  await L.mouseClick(P[0][0], P[0][1]);
  ok(/an edge for the courses/.test(await page.textContent('[data-model-hint]')), 'then for an edge');
  await L.mouseClick(P[0][0] + (P[1][0] - P[0][0]) * 0.6, P[0][1] + (P[1][1] - P[0][1]) * 0.6);
  await L.settled();
  await page.waitForFunction(() => window.bimcraftDrafting.state.items.find((x) => x.kind === 'hatch')?.patternOrigin, null, { timeout: 30000 });
  r = await region();
  ok(near(r.angle, edge, 1e-3) && near(r.origin[0], P[0][0]) && near(r.origin[1], P[0][1]), 'aligned: start ' + r.origin.map(Math.round) + ', angle ' + r.angle?.toFixed(3));
  ok(r.courses > 10 && r.off === 0, 'the courses run along the side, 75 apart, one on it (' + r.courses + ' strokes)');
  await page.waitForTimeout(600);
  await shot(page, 'mw706-01-aligned');
  const aligned = r;

  console.log('== 2. the PDF');
  const pdf1 = pdfAt((await download('[data-model-print]')).bytes, edge);
  ok(pdf1.n - pdf0.n >= aligned.courses, 'the PDF draws the courses at ' + edge.toFixed(1) + '°: ' + pdf0.n + ' → ' + pdf1.n + ' strokes at that angle');

  console.log('== 3. saved and opened again');
  const saved = Buffer.from(await page.evaluate(() => Array.from(window.bimcraftRes.api.ed().save())));
  ok(/'PatternAngle'/.test(saved.toString('latin1')) && /'PatternX'/.test(saved.toString('latin1')), 'the saved IFC holds PatternX, PatternY, PatternAngle');
  await page.setInputFiles('[data-file]', { name: 'placed.ifc', mimeType: 'application/x-step', buffer: saved });
  await page.getByRole('button', { name: 'Discard changes' }).click({ timeout: 30000 });
  await L.waitStatus(/^Opened placed/, 120000);
  await openModel();
  await page.waitForFunction(() => window.bimcraftDrafting.state.items.some((d) => d.kind === 'hatch'), null, { timeout: 60000 });
  r = await region();
  ok(near(r.angle, aligned.angle, 1e-6) && near(r.origin[0], aligned.origin[0], 1e-3) && r.courses === aligned.courses && r.off === 0, 'the same after reopening: ' + r.angle?.toFixed(3) + '°, ' + r.courses + ' strokes');

  console.log('== 4. typed angle 30 and a start point');
  await pick();
  await type('[data-mp-drpang]', '30');
  await pick();
  const sx = Math.round(P[0][0]) + 200, sy = Math.round(P[0][1]) + 340;
  await type('[data-mp-drpx]', String(sx));
  await pick();
  await type('[data-mp-drpy]', String(sy));
  r = await region();
  ok(r.angle === 30 && near(r.origin[0], sx) && near(r.origin[1], sy) && r.courses > 10 && r.off === 0, 'turned to 30° and moved to ' + sx + ', ' + sy + ': ' + JSON.stringify([r.angle, r.origin, r.courses]));
  await pick();
  await shot(page, 'mw706-02-typed');
  await page.click('[data-model-cad]');
  await page.waitForSelector('dialog[data-cad-dlg][open]');
  await page.selectOption('[data-cad-format]', 'dxf');
  const dxf = await download('[data-cad-save]');
  const cc = await L.ctx.newPage();
  const ccErrors = [];
  cc.on('pageerror', (e) => ccErrors.push(e.message));
  await cc.goto(BASE + '/lab/cadcraft', { waitUntil: 'load', timeout: 120000 });
  await cc.waitForFunction(() => !!window.cadcraft, null, { timeout: 120000 });
  await cc.setInputFiles('[data-file]', dxf.file);
  await cc.waitForFunction(() => window.cadcraft.doc.all().some((e) => e.type === 'hatch' && !e.solid), null, { timeout: 120000 });
  const got = await cc.evaluate(() => { const h = window.cadcraft.doc.all().find((e) => e.type === 'hatch' && !e.solid); return { pattern: h.pattern, angle: h.pangle * 180 / Math.PI, ox: h.ox, oy: h.oy, layer: h.layer }; });
  ok(near(got.angle, 30, 1e-6) && near(got.ox, sx, 1e-3) && near(got.oy, sy, 1e-3), 'CadCraft: a hatch with the same angle and base point: ' + JSON.stringify(got));
  await cc.waitForTimeout(1500);
  await shot(cc, 'mw706-03-cadcraft');
  ok(!ccErrors.length, 'CadCraft: no page errors', ccErrors.join(' | '));
  await cc.close();
  await page.bringToFront();

  console.log('== 5. Reset');
  await pick();
  await page.click('[data-mp-drpreset]');
  await L.settled();
  r = await region();
  ok(r.angle === null && r.origin === null, 'Reset: not placed any more, as first drawn');

  console.log('== 6. a hatch region in an elevation');
  await page.evaluate(() => window.bimcraftElevEdit.open('elevation:south'));
  await page.waitForSelector('[data-evdr-row]:not([hidden])', { timeout: 60000 });
  await page.locator('[data-ev-svg]').scrollIntoViewIfNeeded();
  await page.waitForTimeout(1200);
  const b = await page.evaluate(() => window.bimcraftElevEdit.state.view.bounds);
  const press = async (x, y) => { const [px, py] = await page.evaluate(([x, y]) => { const p = new DOMPoint(x, -y).matrixTransform(document.querySelector('[data-ev-svg]').getScreenCTM()); return [p.x, p.y]; }, [x, y]); await page.mouse.move(px, py, { steps: 3 }); await page.mouse.click(px, py); await page.waitForTimeout(300); };
  await page.click('[data-ev-tool="dhatch"]');
  await page.waitForTimeout(300);
  await page.locator('[data-ev-svg]').scrollIntoViewIfNeeded();
  const xa = b.x1 - 2500, ya = b.y0 + 400;
  for (const [x, y] of [[xa, ya], [xa + 1500, ya], [xa + 1500, ya + 1200], [xa, ya + 1200]]) await press(x, y);
  await page.keyboard.press('Enter');
  await L.settled();
  await page.waitForFunction(() => window.bimcraftElevDraft.items().some((d) => d.kind === 'hatch'), null, { timeout: 60000 });
  await page.click('[data-ev-tool="select"]');
  await page.locator('[data-ev-svg]').scrollIntoViewIfNeeded();
  const c = await page.evaluate(() => window.bimcraftElevDraft.items().find((d) => d.kind === 'hatch').rings[0]);
  await press((c[0][0] + c[1][0]) / 2, c[0][1]);
  await page.waitForSelector('[data-evdr-pang]', { state: 'visible', timeout: 30000 });
  await type('[data-evdr-pang]', '30');
  const ev = await page.evaluate(() => window.bimcraftElevDraft.items().find((d) => d.kind === 'hatch').placed || null);
  ok(ev?.angle === 30, 'the drafting bar turns it: ' + JSON.stringify(ev));
  await shot(page, 'mw706-04-elevation');
} catch (e) { ok(false, 'ran to the end', e.stack || e); await shot(page, 'mw706-fail').catch(() => {}); }
// the test machine's own request throttle (many runs share it) is not the build's error
for (let i = L.problems.length - 1; i >= 0; i--) if (/status of 429/.test(L.problems[i])) L.problems.splice(i, 1);
const code = L.done();
await L.close();
if (!gpu.remote) console.log('files in ' + OUT);
process.exit(code);
