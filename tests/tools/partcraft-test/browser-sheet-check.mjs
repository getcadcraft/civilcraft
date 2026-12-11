/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-sheet-check.mjs — 0.14 MW.294: Check sheet metal in /lab/partcraft, a person's path (menu, the list, a click on a line, the fix
 * buttons, Undo, the limits table, the stock size, save and reopen). Run on the workstation (the shared GPU-test launcher):
 *   tools/gpu-remote/run.sh --session mw294 --lab -- tools/partcraft-test/browser-sheet-check.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');

export async function runSheetCheck(h) {
  const { page, ok, pc, shot } = h;
  const built = () => h.built();
  const menu = async (cmd) => { await page.click('[data-features-menu] > summary'); await page.click(`[data-features-menu] [data-cmd="${cmd}"]`); await built(); await page.waitForTimeout(200); };
  const rows = () => page.$$eval('[data-sheetcheck] [data-sheetcheck-row-item]', (a) => a.map((r) => ({ code: r.dataset.sheetcheckRowItem, text: r.textContent.replace(/\s+/g, ' ').trim(), fix: r.querySelector('[data-sheetcheck-fix]')?.dataset.sheetcheckFix || null })));
  const count = () => page.textContent('[data-sheetcheck-count]').then((s) => s.trim());
  const feat = (type, n = 0) => pc(([ty, i]) => { const f = window.partcraft.part.features.filter((x) => x.type === ty)[i]; return f ? { ...f } : null; }, [type, n]);
  const open = async (make) => { const json = await pc(make); await pc((t) => window.partcraft.openText(t, 'Check.partcraft.json'), json); await built(); };
  const undo = async () => { await page.click('.pc-tools [data-cmd="undo"]'); await built(); await page.waitForTimeout(200); };
  /** A w × h plate, t thick, radius r; flanges: [{ edge: 0..3, angle, length }]; holes: [[x, y, d]] cut through the plate. */
  const make = ([w, hh, t, r, flanges, holes]) => {
    const { P, S } = window.partcraft;
    const part = P.newPart('Check');
    const sk = S.newSketch(); S.addRect(sk, [0, 0], [w, hh]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk });
    const b = P.addFeature(part, 'sheetbase', { sketch: s1.id, t, r, k: 0.44 });
    const ids = sk.entities.filter((e) => e.type === 'line').map((e) => e.id);
    const mids = [[w / 2, 0, t], [w, hh / 2, t], [w / 2, hh, t], [0, hh / 2, t]];
    for (const f of flanges) P.addFeature(part, 'sheetflange', { edge: { faces: [b.id + '.end', b.id + '.side:' + ids[f.edge]], at: mids[f.edge] }, angle: f.angle, length: f.length });
    for (const [x, y, d] of holes) { const hs = S.newSketch(); S.addCircle(hs, [x, y], d / 2); const f = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: hs }); P.addFeature(part, 'extrude', { sketch: f.id, op: 'cut', end: 'mid', depth: 10 }); }
    return JSON.stringify(part);
  };
  const openMade = async (args) => { const json = await page.evaluate(`(${make.toString()})(${JSON.stringify(args)})`); await pc((t) => window.partcraft.openText(t, 'Check.partcraft.json'), json); await built(); };
  if ((await page.evaluate(() => document.querySelector('main').dataset.activeWorkspace)) !== 'design') { await page.selectOption('[data-workspace]', 'design'); await page.waitForTimeout(300); }

  console.log('\n== MW.294 1: a small radius and a short flange');
  await openMade([100, 60, 2, 0.5, [{ edge: 2, angle: 90, length: 5 }], []]);
  await menu('sheet-check');
  ok(await page.isVisible('[data-sheetcheck]'), 'Check sheet metal opens its panel from the Sheet metal list');
  let r = await rows();
  const rad = r.find((x) => x.code === 'radius-small'), sh = r.find((x) => x.code === 'flange-short');
  ok(rad && /0\.5/.test(rad.text) && /limit 2 mm/.test(rad.text) && rad.fix === 'r', 'small radius listed with 0.5 and the limit 2: ' + rad?.text);
  ok(sh && /5/.test(sh.text) && /8\.5/.test(sh.text), 'short flange listed with 5 and the limit 8.5: ' + sh?.text);
  await shot('mw294-1-list');
  await page.click('[data-sheetcheck-row-item="flange-short"]');
  await page.waitForTimeout(500);
  const marked = await pc(() => !!window.partcraft.view.hl);
  ok(marked, 'a click on the flange line marks the flange on the part');
  await shot('mw294-1-marked');

  console.log('\n== MW.294 2: fix the radius, one Undo');
  await page.click('[data-sheetcheck-row-item="radius-small"] [data-sheetcheck-fix="r"]');
  await built(); await page.waitForTimeout(300);
  ok((await feat('sheetbase')).r === 2, 'the fix sets the radius to 2');
  ok(!(await rows()).some((x) => x.code === 'radius-small'), 'the radius line is gone');
  await undo();
  ok((await feat('sheetbase')).r === 0.5 && (await rows()).some((x) => x.code === 'radius-small'), 'one Undo brings the radius and the line back');
  await shot('mw294-2-undo');

  console.log('\n== MW.294 3: a hole too near the bend');
  const y = 60 + (Math.PI / 2 * (0.5 + 0.88)) / 2 - 3 - 3;   // radius 0.5: the bend line is 60 + BA/2; the hole edge 3 mm from it
  await openMade([100, 60, 2, 2, [{ edge: 2, angle: 90, length: 20 }], [[50, 60 + (Math.PI / 2 * 2.88) / 2 - 6, 6]]]);
  await page.waitForSelector('[data-sheetcheck]'); await page.click('[data-sheetcheck-run]'); await page.waitForTimeout(300);
  r = await rows();
  const hole = r.find((x) => x.code === 'hole-near-bend');
  ok(hole && /3 mm from the bend line/.test(hole.text) && /6 mm/.test(hole.text), 'a 6 mm hole 3 mm from the bend: ' + hole?.text);
  await shot('mw294-3-hole');
  await page.click('[data-sheetcheck-row-item="hole-near-bend"]'); await page.waitForTimeout(400);
  ok(await pc(() => !!window.partcraft.view.hl), 'a click on the hole line marks it');

  console.log('\n== MW.294 4: flanges that cross, and a flat bigger than the sheet');
  await openMade([100, 60, 2, 2, [{ edge: 0, angle: 150, length: 50 }, { edge: 2, angle: 150, length: 50 }], []]);
  await page.click('[data-sheetcheck-run]'); await page.waitForTimeout(300);
  ok((await rows()).some((x) => x.code === 'walls-clash'), 'two flanges folded into each other: walls cross');
  await shot('mw294-4-clash');
  await openMade([100, 60, 2, 2, [{ edge: 2, angle: 90, length: 20 }], []]);
  await page.click('[data-sheetcheck-limits] > summary');
  await page.fill('[data-sheetcheck-stock="w"]', '50'); await page.press('[data-sheetcheck-stock="w"]', 'Tab');
  await page.fill('[data-sheetcheck-stock="h"]', '50'); await page.press('[data-sheetcheck-stock="h"]', 'Tab');
  await page.waitForTimeout(300);
  ok((await rows()).some((x) => x.code === 'flat-too-big'), 'the flat is bigger than a 50 by 50 sheet: ' + (await rows()).map((x) => x.text).join(' | '));
  await shot('mw294-4-big');

  console.log('\n== MW.294 5: a clean part, the limits table, save and reopen');
  await openMade([100, 60, 2, 2, [{ edge: 2, angle: 90, length: 20 }], []]);
  await page.click('[data-sheetcheck-run]'); await page.waitForTimeout(300);
  ok((await count()) === 'No problems found', 'a clean part says: ' + (await count()));
  if (!(await page.$eval('[data-sheetcheck-limits]', (d) => d.open))) await page.click('[data-sheetcheck-limits] > summary');
  await page.fill('[data-sheetcheck-factor="r"]', '2'); await page.press('[data-sheetcheck-factor="r"]', 'Tab'); await page.waitForTimeout(400);
  ok((await rows()).some((x) => x.code === 'radius-small'), 'a factor of 2 (limit 4) lists the radius 2: ' + (await count()));
  ok(/check with your shop/.test(await page.textContent('[data-sheetcheck-warn]')), 'the table carries the note "check with your shop"');
  const json = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  ok(JSON.parse(json).sheetCheck?.rows[0].r === 2, 'the table is written in the file');
  await pc((t) => window.partcraft.openText(t, 'Again.partcraft.json'), json); await built();
  await page.click('[data-sheetcheck-run]'); await page.waitForTimeout(300);
  ok((await rows()).some((x) => x.code === 'radius-small') && (await pc(() => window.partcraft.part.sheetCheck.rows[0].r)) === 2, 'reopened: the table is kept and the list is the same');
  await shot('mw294-5-reopened');
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.join(' | ') : ''));
  h.problems.length = 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { launch, labCookie, machine, BASE } = await import('../gpu-remote/browser.mjs');
  const OUT = path.join(REPO, 'tmp/mw294');
  fs.mkdirSync(OUT, { recursive: true });
  let pass = 0, fail = 0;
  const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
  const browser = await launch({ webgl: true });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => { try { localStorage.removeItem('partcraft.exactKernel'); localStorage.removeItem('cc-workspace'); } catch { /* no storage */ } });
  const { quietInit } = await import('./browser-harness.mjs');
  await quietInit(ctx);
  const page = await ctx.newPage();
  const problems = [];
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  const h = { page, ok, problems, OUT, pc: (fn, a) => page.evaluate(fn, a), built: () => page.evaluate(() => window.partcraft.built()),
    shot: async (n) => { await page.waitForTimeout(200); await page.screenshot({ path: path.join(OUT, n + '.png') }); }, statusText: () => page.textContent('[data-status]') };
  try {
    await page.goto(BASE + '/lab/partcraft', { waitUntil: 'networkidle' });
    console.log('url ' + page.url() + ' | ' + await machine(page));
    await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 });
    await h.built();
    await runSheetCheck(h);
  } catch (e) { fail++; console.log('  FAIL ' + (e.stack || e)); if (problems.length) console.log(problems.join('\n')); await h.shot('zz-failure').catch(() => {}); }
  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
