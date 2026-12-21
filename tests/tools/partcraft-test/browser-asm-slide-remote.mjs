#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-asm-slide-remote.mjs — 0.16 MW.1034, "Slide until it touches" on /lab/partcraft (acceptance 1, 3, 6, 7, 8, 10 of the brief):
 *   tools/gpu-remote/run.sh --session slide --lab -- tools/partcraft-test/browser-asm-slide-remote.mjs
 * (a block rises along +Y from its sketch plane and sits at Z -d..0, so the Z places add d) A plate 100 × 10 × 100 (grounded), a 20 mm cube with its foot at Y = 60, a sheet 100 × 1 × 100 with its top at Y = 40.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE, machine } from '../gpu-remote/browser.mjs';
import { quietInit } from './browser-harness.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(REPO, 'tmp/shots/partcraft-asm-slide');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const browser = await launch({ webgl: true });
const problems = [];
let limited = 0;
try {
  console.log('machine: ' + await machine(await browser.newPage()));
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  await ctx.addCookies(labCookie());
  await quietInit(ctx);
  const page = await ctx.newPage();
  page.setDefaultTimeout(30000);
  page.on('console', (m) => { if (m.type() !== 'error') return; if (/429/.test(m.text())) limited++; else problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/partcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 });
  await page.evaluate(() => window.partcraft.built());
  const pc = (fn, a) => page.evaluate(fn, a);
  const shot = (n) => page.screenshot({ path: path.join(OUT, n + '.png') });
  const status = () => pc(() => document.querySelector('[data-status]')?.textContent || '');

  // a scenario assembly, built in the page with the app's own modules, then opened as a file
  const open = async (spec) => {
    await pc(async (spec) => {
      const { P, S, A } = window.partcraft;
      const blk = (name, w, h, d) => { const p = P.newPart(name), sk = S.newSketch(); S.addRect(sk, [0, 0], [w, d]); const f = P.addFeature(p, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk }); P.addFeature(p, 'extrude', { sketch: f.id, op: 'add', end: 'blind', depth: h }); return p; };
      const tr = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
      const mk = (parts) => {
        const asm = A.newAssembly(spec.name), pids = {}, ids = {};
        for (const [key, [pn, w, h, d], pos] of parts) {
          const i = A.insertPart(asm, blk(pn, w, h, d), { place: tr(...pos), pid: pids[pn] || null });
          pids[pn] = i.part; ids[key] = i.id;
        }
        return { asm, ids };
      };
      const main = mk(spec.parts);
      if (spec.group) { const g = { id: 'k1', name: 'Pair', parts: spec.group.map((k) => main.ids[k]), rel: { [main.ids[spec.group[1]]]: tr(30, 0, 0) } }; main.asm.groups = [g]; }
      window.__slideIds = main.ids;
      if (spec.sub) {
        const src = mk(spec.sub.parts);
        const SUB = await import(new URL('asm-sub.js', [...document.scripts].map((s) => s.src).find((s) => /partcraft/.test(s)) || location.href).href);
        const g = SUB.insertSub(main.asm, src.asm, { at: tr(...spec.sub.at) });
        window.__slideSub = g.id;
      }
      await window.partcraft.openText(A.toJSON(main.asm), spec.name + '.partcraft-asm.json');
    }, spec);
    await page.waitForFunction(() => window.partcraft.mode === 'assembly');
    await pc(() => window.partcraft.asmBuilt());
    await page.waitForTimeout(300);
  };
  const ids = () => pc(() => window.__slideIds);
  const y = (key) => pc((k) => window.partcraft.asm.instances.find((i) => i.id === window.__slideIds[k]).place[13], key);
  const select = async (key) => { await pc((k) => window.partcraft.asmSelect('inst', window.__slideIds[k]), key); await page.waitForSelector('#pc-move-y', { timeout: 10000 }); };
  const type = async (ax, v) => { await page.fill('#pc-move-' + ax, String(v)); await page.press('#pc-move-' + ax, 'Tab'); };
  const slide = async () => { const t0 = Date.now(); await pc(() => { const e = document.querySelector('[data-status]'); if (e) e.textContent = ''; }); await page.click('[data-slide-go]'); await page.waitForFunction(() => / met | after |Nothing in the way|already rests|overlaps|ran out|Stopped|Type the direction/.test(document.querySelector('[data-status]')?.textContent || ''), null, { timeout: 30000 }); await pc(() => window.partcraft.asmBuilt()); return Date.now() - t0; };
  const PLATE = ['plate', ['Plate', 100, 10, 100], [0, 0, 100]], CUBE = ['cube', ['Cube', 20, 20, 20], [40, 60, 60]], SHEET = ['sheet', ['Sheet', 100, 1, 100], [0, 39, 100]];

  console.log('\n== 1 + 6: stops on the sheet; again; undo');
  await open({ name: 'Slide A', parts: [PLATE, CUBE, SHEET] });
  await select('cube');
  ok(await page.$('[data-slide-go]') !== null && (await page.textContent('[data-slide-go]')).trim() === 'Slide until it touches', 'the cube\'s panel has the Slide until it touches button');
  // a zero move says what to type, and nothing moves
  const u0 = await pc(() => window.partcraft.undoDepth);
  await slide();
  ok(/Type the direction and the farthest distance/.test(await status()) && (await pc(() => window.partcraft.undoDepth)) === u0, 'a zero move: "' + (await status()) + '", no undo step');
  await type('y', -200);
  const u1 = await pc(() => window.partcraft.asmHist.undoStack.length);
  const ms = await slide();
  let st = await status();
  console.log('   status: ' + st + '  (' + ms + ' ms with the page round trips)');
  ok(/Cube<1> met Sheet<1> after 19\.99\d mm/.test(st) || /met Sheet<1> after (19\.99\d|20) mm/.test(st), 'acceptance 1: it stops on the sheet and names it, 20 mm to 0.001: ' + st);
  ok(Math.abs((await y('cube')) - 40) < 0.0015 && (await y('cube')) >= 40 - 1e-9 + 0 - 0.0015, 'the cube foot is at Y = ' + (await y('cube')) + ' (sheet top 40)');
  ok((await pc(() => window.partcraft.asmHist.undoStack.length)) === u1 + 1, 'one undo step');
  await shot('slide-1-on-sheet');
  // Clash: the pair touches, it does not overlap
  await page.click('.pc-tools [data-cmd="asm-check"]'); await page.waitForTimeout(500);
  const cst = await status();
  console.log('   Clash status: ' + cst);
  ok(/Cube<1> and Sheet<1>: touching faces/.test(cst) && !/mm³/.test(cst), 'Clash lists the pair as touching, not overlapping');
  // 6: again, downward: it already rests on the sheet
  await select('cube'); await type('y', -50);
  const yBefore = await y('cube'), u2 = await pc(() => window.partcraft.asmHist.undoStack.length);
  await slide(); st = await status();
  ok(/already rests on Sheet<1>/.test(st) && (await y('cube')) === yBefore && (await pc(() => window.partcraft.asmHist.undoStack.length)) === u2, 'acceptance 6: ' + st);
  // undo puts the cube back (the undo of the slide: one step)
  await pc(() => window.partcraft.undoRedo(true)); await pc(() => window.partcraft.asmBuilt());
  ok(Math.abs((await y('cube')) - 60) < 1e-9, 'one Undo puts the cube back at Y = ' + (await y('cube')));
  // save and read back: nothing new is stored
  const saved = await pc(() => JSON.parse(window.partcraft.A.toJSON(window.partcraft.asm)));
  ok(saved.version === 2 && !JSON.stringify(saved).includes('slide'), 'the saved file has version ' + saved.version + ' and no new key');

  console.log('\n== 3 + 7: nothing in the way; overlapping refuses');
  await open({ name: 'Slide B', parts: [PLATE, CUBE] });
  await select('cube'); await type('y', -30);
  await slide(); st = await status();
  ok(/Nothing in the way: Cube<1> moved the whole 30 mm/.test(st) && Math.abs((await y('cube')) - 30) < 1e-9, 'acceptance 3: ' + st + ' (Y = ' + (await y('cube')) + ')');
  await select('cube'); await type('y', -25);
  await page.click('[data-move-go]'); await pc(() => window.partcraft.asmBuilt());
  ok(Math.abs((await y('cube')) - 5) < 1e-9, 'a typed Move puts the cube half into the plate (Y = ' + (await y('cube')) + ')');
  await select('cube'); await type('y', -10);
  const u3 = await pc(() => window.partcraft.asmHist.undoStack.length);
  await slide(); st = await status();
  ok(/Cube<1> overlaps Plate<1> now: move it clear first/.test(st) && Math.abs((await y('cube')) - 5) < 1e-9 && (await pc(() => window.partcraft.asmHist.undoStack.length)) === u3, 'acceptance 7: ' + st);
  // 9: the grounded plate has no Move and no Slide
  await pc(() => window.partcraft.asmSelect('inst', window.__slideIds.plate)); await page.waitForTimeout(300);
  ok((await page.$('[data-slide-go]')) === null && (await page.$('[data-move-go]')) === null, 'acceptance 9: the grounded plate has no Move and no Slide button');
  console.log('\n== 8: two cubes held together');
  await open({ name: 'Slide C', parts: [PLATE, CUBE, ['cube2', ['Cube', 20, 20, 20], [70, 60, 60]]], group: ['cube', 'cube2'] });
  await select('cube'); await type('y', -200);
  await slide(); st = await status();
  ok(/met Plate<1> after 49\.99\d mm/.test(st) && Math.abs((await y('cube')) - 10) < 0.0015 && Math.abs((await y('cube2')) - 10) < 0.0015, 'acceptance 8: both cubes moved and stopped on the plate: ' + st);
  await shot('slide-8-pair');

  console.log('\n== 10: a sub-assembly of two free parts');
  await open({ name: 'Slide D', parts: [PLATE], sub: { at: [20, 60, 60], parts: [['a', ['Cube', 20, 20, 20], [0, 0, 0]], ['b', ['Cube', 20, 20, 20], [40, 0, 0]]] } });
  const sub = await pc(() => window.__slideSub);
  await pc((g) => window.partcraft.asmSelect('sub', g), sub);
  await page.waitForSelector('#pc-sub-move-y', { timeout: 10000 });
  await page.fill('#pc-sub-move-y', '-200'); await page.press('#pc-sub-move-y', 'Tab');
  await pc(() => { const e = document.querySelector('[data-status]'); if (e) e.textContent = ''; });
  await page.click('[data-sub-slide-go]');
  await page.waitForFunction(() => / met | after |Nothing in the way/.test(document.querySelector('[data-status]')?.textContent || ''), null, { timeout: 30000 });
  await pc(() => window.partcraft.asmBuilt());
  st = await status();
  const ys = await pc(() => window.partcraft.asm.instances.filter((i) => !/^Plate/.test(i.name)).map((i) => i.place[13]));
  ok(/met Plate<1> after 5\d\.\d+ mm|met Plate<1> after 50 mm|met Plate<1> after 49\.99\d mm/.test(st) && ys.length === 2 && ys.every((v) => Math.abs(v - 10) < 0.0015), 'acceptance 10: the sub-assembly slid as one and stopped on the plate: ' + st + ' ' + JSON.stringify(ys));
  await shot('slide-10-sub');
  ok(problems.length === 0, 'no console errors' + (problems.length ? ': ' + problems.join(' | ') : ''));
} catch (e) { fail++; console.log('  FAIL ' + (e.stack || e.message)); }
await browser.close();
console.log(`429 lines set aside: ${limited}`);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
