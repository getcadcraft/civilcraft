#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-template-pdf.mjs (MW.61): Export › Template at full size (tiled PDF) on /lab/partcraft, with the mesh kernel alone: a sheet
 * metal flat pattern 900 × 250 with a bend (8 A4 pages, ruler, dash-dot), a 100 mm sketch (one page), a 600 mm sketch (3 pages),
 * a picked flat face, the refusal over 200 pages. The saved PDFs are read back.
 *   flock /var/lock/cmp-browser.lock node tools/partcraft-test/browser-template-pdf.mjs [--state file] [--out dir]
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const near = (a, b, t = 2e-3) => Math.abs(a - b) <= t;
const len = (l) => Math.hypot(l[2] - l[0], l[3] - l[1]);

function read(file) {
  const raw = fs.readFileSync(file), str = raw.toString('latin1');
  const boxes = [...str.matchAll(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/g)].map((m) => [+m[1] * 25.4 / 72, +m[2] * 25.4 / 72]);
  const pages = [];
  for (const m of str.matchAll(/stream\r?\n/g)) {
    const s = m.index + m[0].length, e = raw.indexOf('endstream', s);
    let c; try { c = zlib.inflateSync(raw.subarray(s, e)).toString('latin1'); } catch { c = raw.subarray(s, e).toString('latin1'); }
    const scale = c.match(/^([\d.]+) 0 0 [\d.]+ 0 0 cm/);
    if (!scale) continue;
    const k = +scale[1] * 25.4 / 72;
    pages.push({ box: boxes[pages.length], lines: [...c.matchAll(/^([\d.\-]+) ([\d.\-]+) m ([\d.\-]+) ([\d.\-]+) l$/gm)].map((x) => x.slice(1).map((v) => +v * k)), text: [...c.matchAll(/\((.*?)\) Tj/g)].map((x) => x[1]).join(' | ') });
  }
  return pages;
}

export async function run(h) {
  const { page, ok, pc, built, shot } = h;
  const openPart = async (draw, arg) => {
    const json = await pc(draw, arg);
    await pc((t) => window.partcraft.openText(t, 'Template.partcraft.json'), json);
    await built();
    await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); });
    await page.waitForTimeout(200);
  };
  const screenOf = (p) => pc((p) => {
    const v = window.partcraft.view, cam = v.camera;
    const q = cam.position.clone().set(p[0], p[1], p[2]).project(cam);
    const r = v.canvas.getBoundingClientRect();
    return [r.left + (q.x + 1) / 2 * r.width, r.top + (1 - q.y) / 2 * r.height];
  }, p);
  const openDialog = async () => { await page.click('[data-export-menu] > summary'); await page.click('[data-export-menu] [data-cmd="export-template"]'); await page.waitForSelector('[data-tpl-form]'); await page.waitForTimeout(600); };
  const info = () => page.textContent('[data-tpl-info]');
  const sources = () => page.$$eval('[data-tpl="what"] option', (o) => o.map((x) => x.value).join());
  const save = async (name) => {
    const [d] = await Promise.all([page.waitForEvent('download'), page.click('dialog button[data-key="save"]')]);
    const f = path.join(h.OUT, name + '.pdf'); await d.saveAs(f);
    return { file: d.suggestedFilename(), pages: read(f) };
  };
  const cancel = () => page.click('dialog button[data-key="cancel"]');

  if ((await page.evaluate(() => document.querySelector('main').dataset.activeWorkspace)) !== 'design') { await page.selectOption('[data-workspace]', 'design'); await page.waitForTimeout(300); }

  console.log('\n== a sheet metal flat pattern 900 x 250 with one bend');
  const BA = (Math.PI / 2) * (2 + 0.44 * 2), W = 250 - 20 - BA;   // plate + bend allowance + a 20 leg = 250
  await openPart((W) => {
    const { P, S } = window.partcraft;
    const part = P.newPart('Panel');
    const a = S.newSketch(); S.addRect(a, [0, 0], [900, W]);
    P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: a });
    P.addFeature(part, 'sheetbase', { sketch: 'f1', t: 2, r: 2 });
    return JSON.stringify(part);
  }, W);
  await page.click('[data-features-menu] > summary'); await page.click('[data-features-menu] [data-cmd="sheetflange"]'); await built();
  const [x, y] = await screenOf([450, W, 2]);
  await page.mouse.click(x, y); await built();
  const f = await pc(() => window.partcraft.part.features.at(-1));
  ok(f.type === 'sheetflange' && !!f.edge, 'an edge flange on the far edge');
  await page.keyboard.press('Escape');
  await pc(() => { window.partcraft.selectFeature('f2'); });
  await openDialog();
  ok((await sources()) === 'flat', 'What to print offers the flat pattern', await sources());
  let said = await info();
  ok(/900 × 250 mm/.test(said) && /4 × 2 = 8 pages of A4/.test(said), `the window says "${said}"`);
  await shot('template-dialog-flat');
  let r = await save('flat');
  ok(r.file === 'Panel - template.pdf' && r.pages.length === 8 && r.pages.every((p) => near(p.box[0], 297, 0.01) && near(p.box[1], 210, 0.01)), `"${r.file}": ${r.pages.length} A4 landscape pages`);
  const ruler = r.pages[0].lines.find((l) => near(l[1], 6) && near(l[3], 6) && near(len(l), 100));
  ok(!!ruler, 'the ruler on page 1 measures 100 mm in the PDF');
  ok(r.pages[0].lines.some((l) => near(len(l), 277) && near(l[1], 200) && near(l[3], 200)), 'page A1: 277 mm of the far edge at 1:1');
  const bendY = 200 - (20 + BA / 2);   // the bend line's centre is a leg and half the allowance below the flat's far edge
  const bend = r.pages[0].lines.filter((l) => near(l[1], bendY, 0.01) && near(l[3], bendY, 0.01)).map(len);
  ok(bend.filter((v) => near(v, 8)).length > 5 && bend.filter((v) => near(v, 1)).length > 5, `the bend line is dash-dot at y ${bendY.toFixed(3)} on page A1 (${bend.length} pieces)`);
  ok(r.pages[0].text.includes('A1') && r.pages[7].text.includes('B4') && r.pages[7].text.includes('page 8 of 8'), 'pages named A1 to B4, page k of n');
  ok(/8 pages\. Print at 100 %/.test(await h.statusText()), 'the status says what was saved');

  console.log('\n== a 100 mm sketch: one page; a 600 mm sketch: three');
  for (const [w, n] of [[100, 1], [600, 3]]) {
    await openPart((w) => {
      const { P, S } = window.partcraft;
      const part = P.newPart('Outline' + w);
      const a = S.newSketch(); S.addRect(a, [0, 0], [w, 60]); S.addCircle(a, [30, 30], 10);
      P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: a });
      return JSON.stringify(part);
    }, w);
    await pc(() => window.partcraft.selectFeature('f1'));
    await openDialog();
    ok((await sources()) === 'sketch', 'What to print offers the sketch', await sources());
    said = await info();
    ok(n === 1 ? /fits one page of A4/.test(said) : /3 × 1 = 3 pages of A4/.test(said), `the window says "${said}"`);
    r = await save('sketch' + w);
    ok(r.pages.length === n && r.pages[0].lines.some((l) => near(len(l), 100) && near(l[1], 6)) && r.pages[0].text.includes('page 1 of ' + n), `${w} mm: ${r.pages.length} page(s) with the ruler`);
  }

  console.log('\n== a picked flat face; the margin check; over 200 pages');
  await openPart(() => {
    const { P, S } = window.partcraft;
    const part = P.newPart('Block');
    const a = S.newSketch(); S.addRect(a, [0, 0], [120, 80]); S.addCircle(a, [40, 40], 12);
    P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: a });
    P.addFeature(part, 'extrude', { sketch: 'f1', depth: 10 });
    return JSON.stringify(part);
  });
  await pc(() => { window.partcraft.view.view('front'); window.partcraft.view.fit(); });
  await page.waitForTimeout(300);
  const [fx, fy] = await screenOf([90, 20, 10]);
  await page.mouse.click(fx, fy); await page.waitForTimeout(300);
  await openDialog();
  ok((await sources()).split(',').includes('face'), 'a clicked face is offered', await sources());
  await page.selectOption('[data-tpl="what"]', 'face'); await page.waitForTimeout(200);
  said = await info();
  ok(/120 × 80 mm/.test(said) && /32-bit/.test(await page.textContent('[data-tpl-form]')), `the face: "${said}", with the precision note`);
  await page.fill('[data-tpl="margin"]', '3');
  ok(/from 8 to 50/.test(await info()), 'a 3 mm margin is refused in words');
  await page.fill('[data-tpl="margin"]', '10');
  r = await save('face');
  ok(r.pages.length === 1 && r.pages[0].lines.some((l) => near(len(l), 120) && near(l[1], 200)), 'one page, the face 120 mm wide at 1:1');
  await openPart(() => {
    const { P, S } = window.partcraft;
    const part = P.newPart('Huge');
    const a = S.newSketch(); S.addRect(a, [0, 0], [9000, 9000]);
    P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: a });
    return JSON.stringify(part);
  });
  await pc(() => window.partcraft.selectFeature('f1'));
  await openDialog();
  said = await info();
  ok(/more than 200/.test(said), `over 200 pages: "${said}"`);
  await shot('template-too-many');
  await cancel();
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.join(' | ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const args = cliArgs();
  if (!process.argv.includes('--out')) args.out = path.join(HERE, '../../tmp/shots/partcraft-template');
  const h = await startHarness({ ...args, exact: false });
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
