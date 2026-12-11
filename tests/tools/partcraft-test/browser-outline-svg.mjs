#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-outline-svg.mjs — 0.14 MW.231 (outline for a laser: SVG / DXF with stencil bridges) in the lab:
 * https://getcadcraft.com/lab/partcraft (headless Chromium, the shipped mesh kernel). A plate with two holes and a slot: the top face
 * picked and saved as SVG, opened in the browser, read back with the sketch's SVG tool. A stencil plate with an O: bridges 2 x 1 mm in
 * SVG and DXF. A stepped part's top view.
 *   flock /var/lock/cadcraft-browser.lock nice -n 10 node tools/partcraft-test/browser-outline-svg.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const TMP = path.join(REPO, 'tmp/mw231/browser'); fs.rmSync(TMP, { recursive: true, force: true }); fs.mkdirSync(TMP, { recursive: true });
const a = cliArgs();
if (!process.argv.includes('--out')) a.out = path.join(REPO, 'tmp/mw231/shots');

const imp = (f) => import(pathToFileURL(DEV + f).href);
const P = await imp('part.js'), S = await imp('sketch.js'), I18N = await imp('i18n.js');
I18N.init({ strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const solid = (name, draw, depth) => {
  const part = P.newPart(name), sk = S.newSketch(); draw(sk);
  const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
  P.addFeature(part, 'extrude', { sketch: s1.id, depth });
  return part;
};
const circle = (sk, x, y, r) => S.addCircle(sk, S.addPoint(sk, x, y), r);
const plate = solid('Plate', (sk) => {
  S.addRect(sk, [0, 0], [100, 60]); circle(sk, 15, 15, 5); circle(sk, 85, 45, 6);
  const c1 = S.addPoint(sk, 35, 30), c2 = S.addPoint(sk, 65, 30);
  const p = [[35, 26], [65, 26], [65, 34], [35, 34]].map(([x, y]) => S.addPoint(sk, x, y));
  S.addLine(sk, p[0], p[1]); S.addArc(sk, c2, p[1], p[2]); S.addLine(sk, p[2], p[3]); S.addArc(sk, c1, p[3], p[0]);
}, 4);
const stencil = solid('Stencil <O>', (sk) => { S.addRect(sk, [0, 0], [60, 60]); circle(sk, 30, 30, 15); circle(sk, 30, 30, 8); }, 2);
const stepped = solid('Step', (sk) => { S.addRect(sk, [0, 0], [80, 50]); circle(sk, 60, 25, 7); }, 5);
{
  const sk = S.newSketch(); S.addRect(sk, [5, 5], [30, 45]);
  const s = P.addFeature(stepped, 'sketch', { plane: { kind: 'face', feature: stepped.features[1].id, face: 'end' }, sketch: sk });
  P.addFeature(stepped, 'extrude', { sketch: s.id, depth: 10 });
}

const h = await startHarness({ ...a, exact: false });
const { page, ok, pc, built, shot, tool } = h;
const wait = (ms = 250) => page.waitForTimeout(ms);
const status = () => h.statusText();
const near = (x, y, t = 0.01) => Math.abs(x - y) <= t;
const download = async (fn) => { const [d] = await Promise.all([page.waitForEvent('download'), fn()]); const f = path.join(TMP, d.suggestedFilename()); await d.saveAs(f); return f; };
const open = async (part) => { await pc(([t, n]) => window.partcraft.openText(t, n), [P.toJSON(part), 'p.partcraft.json']); await built(); await wait(300); };
/** Click the point (x, y of a top-plane sketch, height z) as seen from above. */
const clickTop = async (x, y, z) => {
  await pc(() => { const v = window.partcraft.view; v.lookAlong(...v.sideOf('top')); });
  await wait(900);
  const [sx, sy] = await pc((q) => { const v = window.partcraft.view, T = window.partcraft.host.THREE, r = v.canvas.getBoundingClientRect(); const s = new T.Vector3(q[0], q[1], q[2]).project(v.camera); return [r.left + (s.x + 1) / 2 * r.width, r.top + (1 - s.y) / 2 * r.height]; }, [x, z, -y]);
  await page.mouse.move(sx - 2, sy - 2); await page.mouse.move(sx, sy); await page.mouse.click(sx, sy);
  await page.waitForFunction(() => window.partcraft.pick?.kind === 'face', null, { timeout: 8000 });
};
const dlg = '[data-outline-form]';
const info = () => page.textContent('[data-outline="info"]');
const save = () => download(() => page.click('dialog[open] button[data-key="save"]'));
const viaMenu = async () => { await page.click('[data-export-menu] > summary'); await page.click('[data-export-menu] [data-cmd="export-outline"]'); await page.waitForSelector(dlg); await wait(400); };
const viaFace = async () => { await page.getByRole('button', { name: 'Outline for a laser…' }).click(); await page.waitForSelector(dlg); await wait(400); };
const choose = async ({ what, format = 'svg', bridges = false }) => {
  if (what) await page.selectOption('[data-outline="what"]', what);
  await page.selectOption('[data-outline="format"]', format);
  await page.setChecked('[data-outline="bridges"]', bridges);
  await wait(300);
};
const inPage = async (file, fn) => { const p = await h.ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message)); await p.setViewportSize({ width: 800, height: 600 }); await p.goto(pathToFileURL(file).href); const r = await p.evaluate(fn); return { r, errs, p }; };

try {
  console.log('\n== 1. the top face of a plate with two holes and a slot, as SVG');
  await open(plate);
  await clickTop(50, 10, 4);
  await shot('1-face-picked');
  await viaFace();
  const choices = await page.$$eval('[data-outline="what"] option', (o) => o.map((x) => x.value + ':' + x.textContent));
  ok(choices.join('|') === 'face:The picked face|top:Top view of the part', 'What to save: ' + choices.join(', '));
  ok(await page.inputValue('[data-outline="count"]') === '2' && await page.inputValue('[data-outline="width"]') === '1' && await page.isDisabled('[data-outline="width"]'), 'bridges off; 2 and 1 mm offered');
  ok(/^100\.000 × 60\.000 mm\. Outlines: 4, bridges: 0\./.test(await info()), 'the window says: ' + await info());
  await shot('1-dialog');
  const f1 = await save();
  ok(path.basename(f1) === 'Plate - face.svg' && /Saved Plate - face\.svg\. Outlines: 4, bridges: 0\./.test(await status()), await status());
  const v = await inPage(f1, () => { const s = document.documentElement, b = s.getBoundingClientRect(); return { tag: s.localName, w: s.getAttribute('width'), h: s.getAttribute('height'), px: [b.width, b.height], circles: [...s.querySelectorAll('circle')].map((c) => +c.getAttribute('r')).sort((x, y) => x - y), outer: s.querySelectorAll('#outer > *').length, inner: s.querySelectorAll('#inner > *').length, title: s.querySelector('title').textContent }; });
  ok(v.r.tag === 'svg' && !v.errs.length && v.r.w === '100.000mm' && v.r.h === '60.000mm' && near(v.r.px[0], 100 * 96 / 25.4, 1), `the browser shows it: ${v.r.w} × ${v.r.h} (${v.r.px.map((x) => x.toFixed(0)).join(' × ')} px)`);
  ok(v.r.circles.join() === '5,6' && v.r.outer === 1 && v.r.inner === 3 && v.r.title === 'Plate', `holes are <circle> r ${v.r.circles}; outer ${v.r.outer}, inner ${v.r.inner}`);
  await v.p.screenshot({ path: path.join(a.out, '1-svg.png') }); await v.p.close();

  console.log('\n== 2. read it back with the sketch SVG tool');
  await page.click('[data-cmd="new"]');
  await wait(300);
  if (await page.$('dialog[open] button[data-key="discard"]')) await page.click('dialog[open] button[data-key="discard"]');
  await page.waitForFunction(() => window.partcraft.part.features.length === 0);
  await page.click('[data-plane="top"]');
  await tool('sketch');
  await page.waitForFunction(() => window.partcraft.mode === 'sketch');
  await pc(() => window.partcraft.editor.setView({ cx: 50, cy: 30, s: 6 }));
  const chooser = page.waitForEvent('filechooser', { timeout: 8000 });
  await page.click('[data-sketch-menu] > summary'); await page.click('[data-sketch-menu] [data-cmd="tool-svg"]');
  await (await chooser).setFiles({ name: 'Plate - face.svg', mimeType: 'image/svg+xml', buffer: fs.readFileSync(f1) });
  await page.waitForFunction(() => window.partcraft.editor.step?.svg, null, { timeout: 30000 });
  const at = await pc(() => { const e = window.partcraft.editor, r = e.canvas.getBoundingClientRect(), [x, y] = e.toScreen([0, 0]); return [r.left + x, r.top + y]; });
  await page.mouse.move(at[0] - 1, at[1] - 1); await page.mouse.move(at[0], at[1]); await page.mouse.click(at[0], at[1]); await wait(500);
  const back = await pc(() => {
    const w = window.partcraft, sk = w.part.features.find((x) => x.id === w.editing).sketch, S = w.S;
    const xy = sk.entities.filter((e) => e.type === 'point').map((e) => [e.x, e.y]);
    const lines = sk.entities.filter((e) => e.type === 'line').flatMap((e) => [S.pointXY(sk, e.p1), S.pointXY(sk, e.p2)]);
    return { n: xy.length, w: Math.max(...lines.map((p) => p[0])) - Math.min(...lines.map((p) => p[0])), h: Math.max(...lines.map((p) => p[1])) - Math.min(...lines.map((p) => p[1])),
      circles: sk.entities.filter((e) => e.type === 'circle').map((e) => e.r).sort((x, y) => x - y), arcs: sk.entities.filter((e) => e.type === 'arc').map((e) => S.arcAngles(sk, e).r) };
  });
  ok(near(back.w, 100) && near(back.h, 60) && back.circles.length === 2 && near(back.circles[0], 5) && near(back.circles[1], 6) && back.arcs.length === 4 && back.arcs.every((r) => near(r, 4)),
    `read back: ${back.w} × ${back.h} mm, circles ${back.circles}, slot arcs ${back.arcs.map((r) => r.toFixed(3))}`);
  await shot('2-read-back');
  await tool('exit-sketch'); await built();

  console.log('\n== 3. a stencil with an O: bridges 2 x 1 mm');
  await open(stencil);
  await clickTop(5, 5, 2);
  await viaFace();
  await choose({ what: 'face', bridges: true });
  ok(/Outlines: 3, bridges: 2\./.test(await info()), 'the face with the middle of the O: ' + await info());
  await shot('3-dialog');
  const f3 = await save();
  ok(/Outlines: 3, bridges: 2\./.test(await status()), await status());
  const o = await inPage(f3, () => ({ title: document.querySelector('title').textContent, inner: [...document.querySelectorAll('#inner > *')].map((e) => e.getAttribute('d')), circles: document.querySelectorAll('circle').length }));
  const arcsOf = (d) => [...d.matchAll(/A ([\d.]+) /g)].map((m) => +m[1]);
  const radii = o.r.inner.flatMap(arcsOf);
  ok(o.r.inner.length === 2 && o.r.inner.every((d) => d.endsWith(' Z')) && o.r.circles === 0 && radii.includes(8) && radii.includes(15) && o.r.title === 'Stencil <O>', `two closed ring pieces, arcs r ${[...new Set(radii)]}; title ${o.r.title}`);
  // the gaps: on the middle's circle the cut ends are 1 mm apart, twice
  const ends = o.r.inner.flatMap((d) => [...d.matchAll(/(?:M|L|A [\d.]+ [\d.]+ 0 0 [01]) ([-\d.]+) ([-\d.]+)/g)].map((m) => [+m[1], +m[2]]));
  const on = (r) => { const q = ends.filter((p) => near(Math.hypot(p[0] - 30, p[1] - 30), r, 0.002)); const g = []; for (let i = 0; i < q.length; i++) for (let j = i + 1; j < q.length; j++) { const d = Math.hypot(q[i][0] - q[j][0], q[i][1] - q[j][1]); if (near(d, 1, 0.002)) g.push(d); } return g; };
  ok(on(8).length === 2 && on(15).length === 2, `1 mm gaps: ${on(8).length} on the middle (r 8), ${on(15).length} on the ring (r 15)`);
  await o.p.screenshot({ path: path.join(a.out, '3-svg.png') }); await o.p.close();
  await viaMenu();
  await choose({ what: 'face', format: 'dxf', bridges: true });
  const f3d = await save();
  const dxf = fs.readFileSync(f3d, 'utf8').split(/\r?\n/);
  const ents = []; for (let i = 0; i + 1 < dxf.length; i += 2) { const c = dxf[i].trim(), val = dxf[i + 1].trim(); if (c === '0') ents.push({ type: val }); else if (ents.length) ents.at(-1)[c] = val; }
  const arcs = ents.filter((e) => e.type === 'ARC');
  const gap = (r) => { const q = arcs.filter((e) => near(+e['40'], r, 1e-6)).flatMap((e) => [e['50'], e['51']].map((d) => [+e['10'] + r * Math.cos(+d * Math.PI / 180), +e['20'] + r * Math.sin(+d * Math.PI / 180)])); let n = 0; for (let i = 0; i < q.length; i++) for (let j = i + 1; j < q.length; j++) if (near(Math.hypot(q[i][0] - q[j][0], q[i][1] - q[j][1]), 1, 0.001)) n++; return n; };
  ok(path.basename(f3d).endsWith(' - face.dxf') && arcs.length === 4 && ents.filter((e) => e.type === 'CIRCLE').length === 0 && gap(8) === 2 && gap(15) === 2, `DXF: ${arcs.length} arcs, 1 mm gaps ${gap(8)} + ${gap(15)}; ${await status()}`);
  await viaMenu();
  await choose({ what: 'face', bridges: true });
  await page.fill('[data-outline="width"]', '30'); await wait(300);
  ok(/does not fit/.test(await info()), 'a bridge that cannot fit is said in the window: ' + await info());
  await page.click('dialog[open] button[data-key="cancel"]');

  console.log('\n== the sketch itself as the source');
  await open(stencil);
  await page.getByText('Sketch1', { exact: true }).first().click(); await wait(300);
  await viaMenu();
  await choose({ what: 'sketch', bridges: true });
  ok(/^60\.000 × 60\.000 mm\. Outlines: 3, bridges: 2\./.test(await info()), 'sketch Sketch1: ' + await info());
  await shot('5-sketch-dialog');
  const f5 = await save();
  ok(path.basename(f5) === 'Stencil _O_ - Sketch1.svg' && (fs.readFileSync(f5, 'utf8').match(/<path /g) || []).length === 3, 'saved ' + path.basename(f5));

  console.log('\n== 4. top view of a stepped part');
  await open(stepped);
  await viaMenu();
  const only = await page.$$eval('[data-outline="what"] option', (x) => x.map((y) => y.value));
  await choose({ what: 'top', bridges: false });
  ok(only.join() === 'top' && /^80\.000 × 50\.000 mm\. Outlines: 2, bridges: 0\./.test(await info()), 'nothing picked: the top view; ' + await info());
  const f4 = await save();
  const t = await inPage(f4, () => ({ outer: [...document.querySelectorAll('#outer > *')].map((e) => e.getAttribute('d')), inner: [...document.querySelectorAll('#inner > *')].map((e) => e.localName + ' ' + e.getAttribute('r')) }));
  ok(path.basename(f4) === 'Step - top view.svg' && t.r.outer.length === 1 && (t.r.outer[0].match(/ L /g) || []).length === 3 && t.r.inner.join() === 'circle 7.000', `outer: one rectangle; inner: ${t.r.inner}`);
  await t.p.screenshot({ path: path.join(a.out, '4-svg.png') }); await t.p.close();
  const problems = h.problems.filter((p) => !/status of 429/.test(p));
  ok(!problems.length, 'no errors in the page' + (problems.length ? ': ' + problems.join(' | ') : ''));
} catch (err) { await h.failed(err); }
await h.finish();
