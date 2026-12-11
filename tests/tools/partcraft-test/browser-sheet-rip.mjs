/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-sheet-rip.mjs — 0.14 MW.277: Rip and Corner seam in /lab/partcraft, a person's path (menu, clicks on edges, the
 * panel, Lay flat, Save DXF, Delete, Undo). runRipSeam(h) is called by browser-ors4-sheet.mjs; run by itself it uses the
 * shared GPU-test launcher, so it runs here or on the workstation:
 *   tools/gpu-remote/run.sh --session mw277 --lab -- tools/partcraft-test/browser-sheet-rip.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const PI = Math.PI;
const fx = (v) => String(+v.toFixed(3));

export async function runRipSeam(h) {
  const { page, ok, pc, shot } = h;
  const built = () => h.built();
  const menu = async (cmd) => { await page.click('[data-features-menu] > summary'); await page.click(`[data-features-menu] [data-cmd="${cmd}"]`); await built(); };
  const feats = () => pc(() => window.partcraft.part.features.map((f) => ({ ...f, status: window.partcraft.regen.results.get(f.id)?.status, message: window.partcraft.regen.results.get(f.id)?.message })));
  const bad = async () => (await feats()).filter((f) => f.status !== 'ok').map((f) => f.name + ': ' + f.message).join('; ');
  const vol = () => pc(() => window.partcraft.regen.stats.volume);
  const control = (label) => page.locator('[data-props] label', { hasText: label }).first().locator('xpath=following-sibling::*[1]/descendant-or-self::*[self::input or self::select][1]');
  const setNum = async (label, v) => { const c = control(label); await c.fill(String(v)); await c.press('Enter'); await built(); };
  const choose = async (label, v) => { await control(label).selectOption(v); await built(); };
  const select = async (type, n = 0) => { await pc(([ty, i]) => window.partcraft.selectFeature(window.partcraft.part.features.filter((f) => f.type === ty)[i].id), [type, n]); await page.waitForTimeout(150); };
  /** Look at the part from the direction d (model coordinates, z up). */
  const look = async (d, up = [0, 0, 1]) => { await pc(([a, b]) => { const v = window.partcraft.view, V = v.camera.position.constructor; v.lookAlong(new V(...a).normalize(), new V(...b)); v.fit(); }, [d, up]); await page.waitForTimeout(600); };
  const clickAt = async (p) => {
    const [x, y] = await pc((q0) => { const v = window.partcraft.view; const q = v.camera.position.clone().set(...q0).project(v.camera); const r = v.canvas.getBoundingClientRect(); return [r.left + (q.x + 1) / 2 * r.width, r.top + (1 - q.y) / 2 * r.height]; }, p);
    await page.mouse.click(x, y); await built();
  };
  const open = async (make) => { const json = await pc(make); await pc((t) => window.partcraft.openText(t, 'Rip.partcraft.json'), json); await built(); };
  const layFlat = async () => {
    await page.click('[data-props] [data-sheet-flat]');
    await page.waitForSelector('[data-sheet-flat-svg], [data-sheet-flat-block] .pc-msg', { timeout: 30000 });
    return (await page.$('[data-sheet-flat-facts]')) ? (await page.textContent('[data-sheet-flat-facts]')).replace(/\s+/g, ' ') : (await page.textContent('[data-sheet-flat-block]'));
  };
  const dxf = async () => { const [d] = await Promise.all([page.waitForEvent('download'), page.click('[data-sheet-dxf]')]); const f = path.join(h.OUT, 'mw277-' + d.suggestedFilename()); await d.saveAs(f); const lines = fs.readFileSync(f, 'utf8').split(/\r?\n/).map((s) => s.trim()); const xs = [], ys = [];
    for (let i = 0; i + 1 < lines.length; i += 2) { if (lines[i] === '10' || lines[i] === '11') xs.push(+lines[i + 1]); if (lines[i] === '20' || lines[i] === '21') ys.push(+lines[i + 1]); } return { has: (axis, v) => (axis === 'x' ? xs : ys).some((q) => Math.abs(q - v) < 1e-4) }; };
  /** Is there a vertex of the built solid at this place (any of x, y, z left null)? */
  const vertex = (p) => pc((q) => { const m = window.partcraft.regen.mesh.positions; for (let i = 0; i < m.length; i += 3) if (q.every((v, k) => v === null || Math.abs(m[i + k] - v) < 1e-3)) return true; return false; }, p);
  const tray = (line = false) => pc((withLine) => {
    const { P, S } = window.partcraft;
    const part = P.newPart('Tray');
    const sk = S.newSketch(); S.addRect(sk, [0, 0], [100, 60]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk });
    const b = P.addFeature(part, 'sheetbase', { sketch: s1.id, t: 2, r: 2, k: 0.44 });
    const ids = sk.entities.filter((e) => e.type === 'line').map((e) => e.id);
    const mids = [[50, 0, 2], [100, 30, 2], [50, 60, 2], [0, 30, 2]];
    for (let i = 0; i < 4; i++) P.addFeature(part, 'sheetflange', { edge: { faces: [b.id + '.end', b.id + '.side:' + ids[i]], at: mids[i] }, angle: 90, length: 20 });
    if (withLine) {
      // a line up the middle of the far wall's outside face (y = 64): the sketch plane's own axes are read from a build
      const l = S.newSketch(); S.addLine(l, [0, 0], [0, 1]);
      const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'fixed', o: [0, 64, 0], n: [0, 1, 0] }, sketch: l });
      s2.name = 'RipLine';
    }
    return JSON.stringify(part);
  }, line).then((t) => pc((j) => window.partcraft.openText(j, 'Tray.partcraft.json'), t)).then(built);

  if ((await page.evaluate(() => document.querySelector('main').dataset.activeWorkspace)) !== 'design') { await page.selectOption('[data-workspace]', 'design'); await page.waitForTimeout(300); }

  console.log('\n== MW.277 1: corner seam on a tray, both walls, gap 0.2');
  const BA = (PI / 2) * (2 + 0.88), leg = BA + 20, half = 0.2 / Math.SQRT2;
  const trayArea = 6000 + 2 * (100 + 60) * leg;
  await tray();
  await look([-1, -1.2, 1.6]);
  await menu('sheetseam');
  ok(/one wall, then the end edge of the other/.test(await h.statusText()), 'Corner seam asks for two edges: ' + (await h.statusText()));
  await clickAt([100, 62, 14]);
  ok(/other wall/.test(await h.statusText()), 'after one click it asks for the other: ' + (await h.statusText()));
  await clickAt([102, 60, 14]);
  let seam = (await feats()).at(-1);
  ok(seam.type === 'sheetseam' && seam.edges.length === 2 && seam.status === 'ok' && seam.seam === 'half' && seam.gap === 0.2, 'two clicks on the walls’ end edges make the seam ' + (await bad()));
  ok(await vertex([102 - half, 62, null]) && await vertex([102, 62 - half, null]), `model: the walls end at x ${fx(102 - half)} and y ${fx(62 - half)}, their inner corners 0.2 apart`);
  await look([-1, -1.2, 1.6]); await shot('mw277-seam-half');
  await select('sheetseam');
  let facts = await layFlat();
  const added = 2 * (2 - half) * 20;
  ok(facts.includes(fx(trayArea + added)), `flat area ${fx(trayArea + added)} (${facts})`);
  let d = await dxf();
  ok(d.has('x', 102 - half) && d.has('y', 62 - half), `DXF: the far wall ends at x ${fx(102 - half)}, the right wall at y ${fx(62 - half)}`);
  await shot('mw277-seam-half-flat');

  console.log('\n== MW.277 2: first over second');
  await choose('Seam', 'first');
  ok(await vertex([104, 62, null]) && await vertex([104, 64, null]) && await vertex([102, 61.8, null]) && !(await bad()), 'model: the first wall runs to x 104 (past the second by the thickness), the second stops at y 61.8 ' + (await bad()));
  await look([1, 1, 2]); await shot('mw277-seam-first');
  await select('sheetseam');
  await layFlat();
  d = await dxf();
  ok(d.has('x', 104) && d.has('y', 61.8), 'DXF: x 104 and y 61.8');
  await choose('Bend relief', 'round');
  ok(!(await bad()) && await pc(() => window.partcraft.regen.stats.bodies === 1), 'a round relief builds ' + (await bad()));
  await look([0, 0, 1], [0, 1, 0]); await shot('mw277-seam-relief');

  console.log('\n== MW.277 3: a shelled box: Convert names Rip, four rips, a cross');
  await open(() => {
    const { P, S } = window.partcraft; const part = P.newPart('Box'); const sk = S.newSketch(); S.addRect(sk, [0, 0], [60, 60]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk });
    const ex = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 60 });
    P.addFeature(part, 'shell', { faces: [{ name: ex.id + '.end', at: [30, 30, 60] }], t: 1 });
    return JSON.stringify(part);
  });
  await look([0, 0, -1], [0, 1, 0]);
  await clickAt([30, 30, 0]);
  await menu('sheetconvert');
  let list = await feats(), conv = list.at(-1);
  ok(conv.type === 'sheetconvert' && conv.status === 'error' && /cannot be laid flat/.test(conv.message) && /choose Rip/.test(conv.message), 'Convert: ' + conv.message);
  await shot('mw277-convert-loop');
  const corners = [[0, 0], [60, 0], [60, 60], [0, 60]];
  for (let i = 0; i < 4; i++) {
    const [x, y] = corners[i];
    await look([x ? 1 : -1, y ? 1 : -1, 0.7]);
    if (i === 3) {   // the last one the other way round: the command first, then the edge
      await menu('sheetrip');
      await clickAt([x, y, 30]);
    } else {
      await clickAt([x, y, 30]);
      await menu('sheetrip');
    }
    list = await feats();
    ok(list.filter((f) => f.type === 'sheetrip' && f.status === 'ok').length === i + 1 && list.at(-1).type === 'sheetconvert', `rip ${i + 1} at (${x}, ${y}) builds and sits before Convert ${await bad()}`);
  }
  ok(!(await bad()) && await pc(() => window.partcraft.regen.stats.bodies === 1), 'after four rips everything builds, one body ' + (await bad()));
  await look([1, -1, 1.2]); await shot('mw277-ripped-box');
  await select('sheetconvert');
  facts = await layFlat();
  const side = 54 + 2 * ((PI / 2) * 2.44 + 57);
  ok(facts.includes(`${fx(side)} × ${fx(side)} mm`) && /Bends\s*4/.test(facts), `Flat pattern: a cross ${fx(side)} × ${fx(side)}, four bends (${facts})`);
  await shot('mw277-cross');

  console.log('\n== MW.277 4: rip by a line across one wall, gap 1');
  await tray(true);
  await pc(() => {   // draw the line at x = 50 from z 6 to z 22 in that sketch's own coordinates
    const { P, S, regen } = window.partcraft; const part = window.partcraft.part, f = part.features.at(-1), fr = regen.frames.get(f.id);
    const to2 = (p) => [fr.x, fr.y].map((ax) => ax.reduce((s, v, k) => s + v * (p[k] - fr.o[k]), 0));
    const sk = S.newSketch(); S.addLine(sk, to2([50, 64, 6]), to2([50, 64, 22])); f.sketch = sk;
    return P.toJSON(part);
  }).then((j) => pc((t) => window.partcraft.openText(t, 'Tray.partcraft.json'), j));
  await built();
  const whole = await vol();
  await pc(() => window.partcraft.selectFeature(window.partcraft.part.features.at(-1).id));
  await menu('sheetrip');
  let rip = (await feats()).at(-1);
  ok(rip.type === 'sheetrip' && rip.sketch && rip.status === 'ok' && rip.gap === null, 'with the line sketch selected, Rip parts that wall ' + (await bad()));
  await select('sheetrip');
  await page.click('[data-props] label:has-text("Smallest gap")'); await built();
  await setNum('Gap (mm', 1);
  ok(await vertex([49.5, 64, null]) && await vertex([50.5, 64, null]) && Math.abs(whole - (await vol()) - 40) < 0.2, `model: two panels 1 mm apart (x 49.5 and 50.5), ${fx(whole - (await vol()))} mm³ less`);
  await look([0.4, 1, 0.5]); await shot('mw277-line-rip');
  await select('sheetrip');
  facts = await layFlat();
  d = await dxf();
  ok(d.has('x', 49.5) && d.has('x', 50.5), 'flat DXF: two edges 1 mm apart at x 49.5 and 50.5');
  await shot('mw277-line-rip-flat');

  console.log('\n== MW.277 5: edit the gap from the tree, delete, undo');
  const at1 = await vol();
  await select('sheetrip');
  await setNum('Gap (mm', 2);
  const at2 = await vol();
  await page.click('.pc-tools [data-cmd="undo"]'); await built();
  ok(Math.abs(at1 - at2 - 40) < 0.2 && Math.abs((await vol()) - at1) < 1e-6, 'gap 1 → 2 takes 40 mm³ more; one Undo puts it back');
  await select('sheetrip');
  await page.focus('canvas[data-view], [data-stage] canvas').catch(() => {});
  await page.keyboard.press('Delete'); await built();
  ok(!(await feats()).some((f) => f.type === 'sheetrip') && Math.abs((await vol()) - whole) < 1e-6, 'Delete: the wall is whole again');
  await page.click('.pc-tools [data-cmd="undo"]'); await built();
  ok((await feats()).some((f) => f.type === 'sheetrip') && Math.abs((await vol()) - at1) < 1e-6, 'one Undo brings the rip back');

  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.join(' | ') : ''));
  h.problems.length = 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { launch, labCookie, machine, BASE } = await import('../gpu-remote/browser.mjs');
  const OUT = path.join(REPO, 'tmp/mw277');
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
    await runRipSeam(h);
  } catch (e) { fail++; console.log('  FAIL ' + (e.stack || e)); if (problems.length) console.log(problems.join('\n')); await h.shot('zz-failure').catch(() => {}); }
  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
