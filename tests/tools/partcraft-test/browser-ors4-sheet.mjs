#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-ors4-sheet.mjs — 0.12 ORS4.3 (log docs/0.12-sessions/ors4-sheet.md): sheet metal in https://getcadcraft.com/lab/partcraft
 * on the shipped mesh kernel (headless Chromium; no OpenCascade). A person's path for every part of the row: the menu, base and
 * edge flange with a click on an edge, Lay flat and Save DXF, a bend table, hem, miter flange by clicking edges, corner
 * closure, contour flange, sketched bend, jog, a flange on a curved edge, Convert to sheet metal, the drawing's flat view, and
 * Save / Open. Flat sizes against bend allowances worked by hand.
 * Run ONLY as:  flock /var/lock/cmp-browser.lock nice -n 10 node tools/partcraft-test/browser-ors4-sheet.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runRipSeam } from './browser-sheet-rip.mjs';   // 0.14 MW.277
import { runRebend } from './browser-sheet-rebend.mjs';   // 0.15 MW.896

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const PI = Math.PI;
const BA22 = (PI / 2) * (2 + 0.88);   // 90°, r 2, t 2, K 0.44 = 4.523893…
const fx = (v) => String(+v.toFixed(3));

export async function run(h) {
  const { page, ok, pc, shot, nearRel } = h;
  const built = () => h.built();
  const menu = async (cmd) => { await page.click('[data-features-menu] > summary'); await page.click(`[data-features-menu] [data-cmd="${cmd}"]`); await built(); };
  const last = () => pc(() => window.partcraft.part.features.at(-1));
  const bad = () => pc(() => [...window.partcraft.regen.results].filter(([, r]) => r.status !== 'ok').map(([k, r]) => k + ': ' + r.message).join('; '));
  const vol = () => pc(() => window.partcraft.regen.stats?.volume ?? null);
  const box = () => pc(() => window.partcraft.regen.stats?.bbox);
  const control = (label) => page.locator('[data-props] label', { hasText: label }).first().locator('xpath=following-sibling::*[1]/descendant-or-self::*[self::input or self::select][1]');
  const setNum = async (label, v) => { const c = control(label); await c.fill(String(v)); await c.press('Enter'); await built(); };
  const choose = async (label, v) => { await control(label).selectOption(v); await built(); };
  const screenOf = (p) => pc((q0) => {
    const v = window.partcraft.view, cam = v.camera;
    const q = cam.position.clone().set(q0[0], q0[1], q0[2]).project(cam);
    const r = v.canvas.getBoundingClientRect();
    return [r.left + (q.x + 1) / 2 * r.width, r.top + (1 - q.y) / 2 * r.height];
  }, p);
  const clickAt = async (p, opts) => { const [x, y] = await screenOf(p); await page.mouse.click(x, y, opts); await built(); };
  const look = async (name = 'iso') => { await pc((n) => { window.partcraft.view.view(n); window.partcraft.view.fit(); }, name); await page.waitForTimeout(450); };
  /** A part made from sketches and features in the page, opened as a file. */
  const openPart = async (make, arg) => {
    const json = await pc(make, arg);
    await pc((t) => window.partcraft.openText(t, 'Sheet.partcraft.json'), json);
    await built();
    await look();
  };
  const plate = (a = {}) => openPart(({ w = 100, h2 = 60, t = 2, r = 2 }) => {
    const { P, S } = window.partcraft;
    const part = P.newPart('Bracket');
    const sk = S.newSketch(); S.addRect(sk, [0, 0], [w, h2]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk });
    P.addFeature(part, 'sheetbase', { sketch: s1.id, t, r, k: 0.44 });
    return JSON.stringify(part);
  }, a);
  const layFlat = async () => {
    await page.click('[data-props] [data-sheet-flat]');
    await page.waitForSelector('[data-sheet-flat-svg], [data-sheet-flat-block] .pc-msg', { timeout: 30000 });
    const facts = (await page.$('[data-sheet-flat-facts]')) ? (await page.textContent('[data-sheet-flat-facts]')).replace(/\s+/g, ' ') : '';
    return { facts, block: (await page.textContent('[data-sheet-flat-block]')).replace(/\s+/g, ' ') };
  };
  const download = async (fn, as) => { const [d] = await Promise.all([page.waitForEvent('download'), fn()]); const f = path.join(h.OUT, (as || '') + d.suggestedFilename()); await d.saveAs(f); return { f, name: d.suggestedFilename(), text: fs.readFileSync(f, 'utf8') }; };
  const sketchOnFace = (spec) => openPart(({ w, h2, t, r, lines, plane }) => {
    const { P, S } = window.partcraft;
    const part = P.newPart('Strip');
    const sk = S.newSketch(); S.addRect(sk, [0, 0], [w, h2]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk });
    P.addFeature(part, 'sheetbase', { sketch: s1.id, t, r, k: 0.44 });
    const l = S.newSketch(); for (const [a, b] of lines) S.addLine(l, a, b);
    P.addFeature(part, 'sketch', { plane, sketch: l });
    return JSON.stringify(part);
  }, spec);
  const noProblems = () => { ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.join(' | ') : '')); h.problems.length = 0; };

  console.log('\n== ORS4.3 the menu, on the mesh kernel');
  if ((await page.evaluate(() => document.querySelector('main').dataset.activeWorkspace)) !== 'design') { await page.selectOption('[data-workspace]', 'design'); await page.waitForTimeout(300); }
  ok(await pc(() => window.partcraft.regen && !window.partcraft.regen.exact), 'the page builds with the mesh kernel (no exact kernel loaded)');
  await plate();
  await page.click('[data-features-menu] > summary');
  const items = await page.evaluate(() => [...document.querySelectorAll('[data-features-menu] [data-cmd^="sheet"]')].map((b) => ({ cmd: b.dataset.cmd, text: b.textContent.trim(), title: b.title, off: b.disabled })));
  ok(items.map((i) => i.cmd).join() === 'sheetbase,sheetflange,sheetcontour,sheetmiter,sheethem,sheetjog,sheetbend,sheetcorner,sheetseam,sheetrip,sheetconvert', 'Sheet metal lists eleven commands: ' + items.map((i) => i.text).join(', '));
  ok(items.every((i) => !i.off && !/not built|exact kernel/i.test(i.title) && !/^sheet\./.test(i.text)), 'each is on, with its own words and tooltip (none says "not built")');
  await shot('ors4-sheet-menu');
  await page.click('[data-features-menu] > summary');

  console.log('\n== ORS4.3 base flange, edge flange, flat pattern, DXF');
  await openPart(() => { const { P, S } = window.partcraft; const part = P.newPart('Bracket'); const sk = S.newSketch(); S.addRect(sk, [0, 0], [100, 60]); P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk }); return JSON.stringify(part); });
  await pc(() => window.partcraft.selectFeature(window.partcraft.part.features[0].id));
  await menu('sheetbase');
  ok((await last()).type === 'sheetbase' && nearRel(await vol(), 12000, 1e-6), `Base flange: a 100 × 60 plate, 2 thick (${await vol()}) ${await bad()}`);
  await page.keyboard.press('Escape');
  await menu('sheetflange');
  ok((await last()).edge === null && /straight edge/.test(await h.statusText()), 'Edge flange with nothing picked waits for an edge');
  await look();
  await clickAt([50, 60, 2]);
  let f = await last();
  ok(f.edge && !(await bad()) && Math.abs((await box()).max[2] - 24) < 1e-3, `a click on the top edge: the flange stands up to z 24 ${await bad()}`);
  await shot('ors4-sheet-flange');
  let got = await layFlat();
  ok(got.facts.includes(`100 × ${fx(80 + BA22)} mm`), `Lay flat: 100 × ${fx(80 + BA22)} mm (${got.facts})`);
  ok(got.block.includes(`allowance ${fx(BA22)} mm, deduction ${fx(8 - BA22)} mm`), `the bend is listed with its allowance ${fx(BA22)} and deduction ${fx(8 - BA22)}`);
  await shot('ors4-sheet-flat');
  let d = await download(() => page.click('[data-sheet-dxf]'));
  ok(/AC1009/.test(d.text) && /\r\nBEND\r\n/.test(d.text) && (d.text.match(/\r\n  0\r\nLINE\r\n  8\r\nOUTLINE/g) || []).length === 4 && d.text.includes(String(+(80 + BA22).toFixed(6)).slice(0, 8)), `Save DXF "${d.name}": four outline lines, a bend line, the far edge at ${fx(80 + BA22)}`);

  console.log('\n== ORS4.3 bend table');
  await pc(() => window.partcraft.selectFeature(window.partcraft.part.features[1].id));
  await page.click('[data-sheet-table-block] > summary');
  await page.selectOption('[data-sheet-table-block] select', 'deduction');
  await page.fill('[data-sheet-table]', '2, 2, 90');
  await page.click('[data-sheet-table-apply]');
  ok(/Line 1 needs four numbers/.test(await page.textContent('[data-sheet-table-block]')), 'a short row is refused, naming its line');
  await page.fill('[data-sheet-table]', 'thickness, radius, angle, value\n2, 2, 90, 3.5');
  await page.click('[data-sheet-table-apply]'); await built();
  ok((await last()).type === 'sheetflange' && await pc(() => window.partcraft.part.features[1].table?.rows.length === 1), 'Use these rows: the base flange keeps the table');
  got = await layFlat();
  ok(got.facts.includes('100 × 84.5 mm') && got.block.includes('allowance 4.5 mm, deduction 3.5 mm'), `with deduction 3.5 the flat is 100 × 84.5 (${got.facts})`);

  console.log('\n== ORS4.3 hem');
  await plate({ w: 50, h2: 30, t: 1, r: 1 });
  await menu('sheethem');
  await clickAt([25, 30, 1]);
  ok((await last()).edge && !(await bad()), 'Hem: a click on the edge makes a closed hem ' + await bad());
  got = await layFlat();
  ok(got.facts.includes(`50 × ${fx(30 + PI * 0.44 + 10)} mm`), `closed hem: 50 × ${fx(30 + PI * 0.44 + 10)} (${got.facts})`);
  await choose('Hem', 'open');
  await setNum('Gap between the layers', 2);
  got = await layFlat();
  ok(got.facts.includes(`50 × ${fx(30 + PI * 1.44 + 10)} mm`), `open hem, gap 2: 50 × ${fx(30 + PI * 1.44 + 10)}`);
  await shot('ors4-sheet-hem');

  console.log('\n== ORS4.3 miter flange by clicking two edges');
  await plate();
  await menu('sheetmiter');
  ok(/one after another/.test(await h.statusText()), 'Miter flange asks for edges one after another');
  await look();
  await clickAt([50, 60, 2]);
  await clickAt([100, 30, 2]);
  f = await last();
  ok(f.edges.length === 2 && !(await bad()), `two edges picked, both flanged ${await bad()}`);
  await page.click('[data-sheet-slot]');
  got = await layFlat();
  ok(got.facts.includes(`${fx(100 + BA22 + 20)} × ${fx(80 + BA22)} mm`) && !/lie over each other/.test(got.block), `mitered flat ${fx(100 + BA22 + 20)} × ${fx(80 + BA22)}, no overlap (${got.facts})`);
  await shot('ors4-sheet-miter');

  console.log('\n== ORS4.3 corner closure');
  await openPart(() => {
    const { P, S } = window.partcraft;
    const part = P.newPart('Corner');
    const sk = S.newSketch(); S.addRect(sk, [0, 0], [100, 60]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk });
    const b = P.addFeature(part, 'sheetbase', { sketch: s1.id, t: 2, r: 2, k: 0.44 });
    const ids = sk.entities.filter((e) => e.type === 'line').map((e) => e.id);
    P.addFeature(part, 'sheetflange', { edge: { faces: [b.id + '.end', b.id + '.side:' + ids[2]], at: [50, 60, 2] } });
    P.addFeature(part, 'sheetflange', { edge: { faces: [b.id + '.end', b.id + '.side:' + ids[1]], at: [100, 30, 2] } });
    return JSON.stringify(part);
  });
  const before = await vol();
  await menu('sheetcorner');
  ok((await last()).type === 'sheetcorner' && !(await bad()) && (await vol()) > before + 100, `Corner closure on the last two flanges adds metal at the corner (${(await vol() - before).toFixed(1)} mm³) ${await bad()}`);
  await choose('Corner', 'miter');
  got = await layFlat();
  ok(!(await bad()) && /Bends\s*2/.test(got.facts) && !/lie over each other/.test(got.block), 'the other corner kind builds; the flat has two bends and no overlap');
  await shot('ors4-sheet-corner');

  console.log('\n== ORS4.3 contour flange');
  await sketchOnFace({ w: 100, h2: 60, t: 2, r: 2, plane: { kind: 'base', name: 'right' }, lines: [[[0, 0], [0, 20]]] });
  await pc(() => { const { P, S } = window.partcraft; const part = window.partcraft.part; const sk = part.features[2].sketch; S.addLine(sk, sk.entities.find((e) => e.type === 'line').p2, [15, 20]); return P.toJSON(part); }).then((j) => pc((t) => window.partcraft.openText(t, 'Contour.partcraft.json'), j));
  await built(); await look();
  await menu('sheetcontour');
  await look();
  await clickAt([50, 60, 2]);
  got = await layFlat();
  ok(got.facts.includes(`100 × ${fx(60 + 2 * BA22 + 27)} mm`), `Contour flange (up 20, out 15): 100 × ${fx(60 + 2 * BA22 + 27)} (${got.facts}) ${await bad()}`);
  await shot('ors4-sheet-contour');

  console.log('\n== ORS4.3 sketched bend and jog');
  const onTop = { kind: 'fixed', o: [0, 0, 1], n: [0, 0, 1] };
  await sketchOnFace({ w: 100, h2: 20, t: 1, r: 1, plane: onTop, lines: [[[70, -5], [70, 25]]] });
  await menu('sheetbend');
  const BA11 = (PI / 2) * 1.44;
  ok(!(await bad()) && Math.abs((await box()).max[2] - (32 - BA11 / 2)) < 1e-3, `Sketched bend: the 30 side stands up to ${fx(32 - BA11 / 2)} ${await bad()}`);
  got = await layFlat();
  ok(got.facts.includes('100 × 20 mm'), 'its flat is still 100 × 20');
  await page.click('[data-props] label:has-text("Move the other side")'); await built();
  ok(Math.abs((await box()).max[2] - (72 - BA11 / 2)) < 1e-3, 'Move the other side: now the 70 side stands up');
  await shot('ors4-sheet-bend');
  await sketchOnFace({ w: 100, h2: 20, t: 1, r: 1, plane: onTop, lines: [[[40, -5], [40, 25]]] });
  await menu('sheetjog');
  ok(!(await bad()) && Math.abs((await box()).max[2] - 11) < 1e-3, `Jog, offset 10: the far part sits 10 higher ${await bad()}`);
  await setNum('Offset (mm', 8);
  ok(Math.abs((await box()).max[2] - 9) < 1e-3, 'Offset 8 in the panel: 8 higher');
  got = await layFlat();
  ok(got.facts.includes('100 × 20 mm') && /Bends\s*2/.test(got.facts), 'two bends, flat 100 × 20');
  await shot('ors4-sheet-jog');

  console.log('\n== ORS4.3 a flange on a curved edge');
  await openPart(() => { const { P, S } = window.partcraft; const part = P.newPart('Disc'); const sk = S.newSketch(); S.addCircle(sk, [0, 0], 50); const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk }); P.addFeature(part, 'sheetbase', { sketch: s1.id, t: 1, r: 2, k: 0.44 }); return JSON.stringify(part); });
  await menu('sheetflange');
  await look();
  await clickAt([50 * Math.cos(PI / 4), 50 * Math.sin(PI / 4), 1]);
  const R = 50 + (PI / 2) * 2.44 + 20;
  ok((await last()).edge && !(await bad()), 'a click on the round edge flanges it all the way round ' + await bad());
  got = await layFlat();
  ok(got.facts.includes(`${fx(2 * R)} × ${fx(2 * R)} mm`) && /estimate/.test(got.block), `its blank is a Ø${fx(2 * R)} circle, marked as an estimate (${got.facts})`);
  await shot('ors4-sheet-curved');

  console.log('\n== ORS4.3 convert a thin solid');
  await openPart(() => {
    const { P, S } = window.partcraft; const part = P.newPart('L'); const sk = S.newSketch();
    const pts = [[0, 0], [40, 0], [40, 2], [2, 2], [2, 30], [0, 30]];
    const first = S.addLine(sk, pts[0], pts[1]); let prev = first; for (let i = 2; i < pts.length; i++) prev = S.addLine(sk, prev.p2, pts[i]); S.addLine(sk, prev.p2, first.p1);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk }); P.addFeature(part, 'extrude', { sketch: s1.id, depth: 50 }); return JSON.stringify(part);
  });
  await menu('sheetconvert');
  ok((await last()).type === 'extrude' && /Click a flat face/.test(await h.statusText()), 'with no face picked, Convert says what to click');
  await look('bottom');
  await clickAt([22, 0, 25]);
  await menu('sheetconvert');
  ok((await last()).type === 'sheetconvert' && !(await bad()) && /Found: 2 mm thick, 1 bends/.test(await page.textContent('[data-sheet-found]')), `a click on the outside face, then Convert: ${(await page.$('[data-sheet-found]')) ? (await page.textContent('[data-sheet-found]')) : await bad()}`);
  got = await layFlat();
  ok(got.facts.includes(`${fx(62 + BA22)} × 50 mm`) && /sharp corners/.test(got.block), `flat ${fx(62 + BA22)} × 50, and it says how the sharp corner is treated (${got.facts})`);
  await shot('ors4-sheet-convert');

  console.log('\n== ORS4.3 save, open again, the drawing\'s flat view');
  await plate();
  await menu('sheetflange');
  await look();
  await clickAt([50, 60, 2]);
  const saved = await download(() => page.click('.pc-tools [data-cmd="save"]'));
  await pc((t) => window.partcraft.openText(t, 'again.partcraft.json'), saved.text);
  await built();
  ok(!(await bad()) && await pc(() => window.partcraft.part.features.map((x) => x.type).join() === 'sketch,sheetbase,sheetflange'), 'Save and Open: the sheet metal part comes back and builds');
  await page.click('.pc-tools [data-cmd="drawing"]');
  await page.waitForFunction(() => window.partcraft.mode === 'drawing', null, { timeout: 20000 });
  const sel = await page.evaluateHandle(() => [...document.querySelectorAll('[data-props] select')].find((s) => [...s.options].some((o) => o.value === 'flat')) || null);
  if (await sel.evaluate((x) => !!x)) {
    await sel.asElement().selectOption('flat');
    await page.waitForTimeout(1500);
    const text = await page.evaluate(() => (document.querySelector('[data-sheet]') || document.body).textContent);
    const props = await page.textContent('[data-props]');
    ok(new RegExp(fx(80 + BA22).slice(0, 4)).test(text) && !/could not be made|exact kernel/i.test(props), 'Drawing › Add view › Flat pattern view draws the mesh kernel\'s flat, with its size');
    await shot('ors4-sheet-drawing');
  } else ok(false, 'the drawing panel has no Add view list with a flat pattern view');
  await pc(() => window.partcraft.built());
  noProblems();

  await runRipSeam(h);   // 0.14 MW.277: Rip and Corner seam
  await runRebend(h);   // 0.15 MW.896: a new inside radius for the bends of a converted solid
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const a = cliArgs();
  if (!process.argv.includes('--out')) a.out = path.join(REPO, 'tmp/ors4-sheet/shots');
  const h = await startHarness({ ...a, exact: false });
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
