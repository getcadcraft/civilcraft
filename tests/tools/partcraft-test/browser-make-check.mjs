#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-make-check.mjs — 0.14 MW.361: Check for machining and Check for molding, headless Chromium at /lab/partcraft.
 * A 40 × 40 × 30 block with a 20 deep pocket (30 × 30, corner R1) and a 0.6 mm rib: Check for machining with a Ø6 cutter, reach 15,
 * least wall 1 lists the four corners, the pocket depth and the rib, each clickable and coloured; a side hole open to one side only:
 * not reached with one direction, two setups with "find the fewest"; Check for molding: the pocket walls at 0°, the hole an
 * undercut, gone after a draft; a rule set saved, the part saved and opened again; CSV with the same lines as the list.
 *   node tools/partcraft-test/browser-make-check.mjs [--state /tmp/claude-0/pc-browser-state.json] [--out dir]
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEV = new URL('../../public_html/assets/apps/partcraft/dev/', import.meta.url).href;

async function buildPart({ hole = false } = {}) {
  await import(new URL('fixtures.mjs', import.meta.url).href);   // the catalog for t()
  const S = await import(DEV + 'sketch.js'), P = await import(DEV + 'part.js');
  const part = P.newPart('Pocket block');
  const sk0 = S.newSketch(); S.addRect(sk0, [0, 0], [40, 40]);
  const f0 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk0 });
  const ex = P.addFeature(part, 'extrude', { sketch: f0.id, op: 'add', end: 'blind', depth: 30 });
  const sk1 = S.newSketch(), rc = S.addRect(sk1, [5, 5], [35, 35]);
  for (const id of rc.lines) S.filletCorner(sk1, S.byId(sk1, id).p1, 1);
  const f1 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: ex.id, face: 'end' }, sketch: sk1 });
  const cut = P.addFeature(part, 'extrude', { sketch: f1.id, op: 'cut', end: 'blind', depth: 20 });
  const sk2 = S.newSketch(); S.addRect(sk2, [10, 19.7], [30, 20.3]);
  const f2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: cut.id, face: 'start' }, sketch: sk2 });
  P.addFeature(part, 'extrude', { sketch: f2.id, op: 'add', end: 'blind', depth: 8 });
  if (hole) {
    const sk3 = S.newSketch(); S.addCircle(sk3, [20, 15], 3);
    const f3 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: ex.id, face: 'side', entity: sk0.entities.find((e) => e.type === 'line').id }, sketch: sk3 });
    P.addFeature(part, 'extrude', { sketch: f3.id, op: 'cut', end: 'blind', depth: 12 });
  }
  return part;
}

export const buildPartForProbe = buildPart;
export async function run(h) {
  const { page, ok, pc, built } = h;
  console.log('\n== check for machining and molding');
  if ((await page.evaluate(() => document.querySelector('main').dataset.activeWorkspace)) !== 'design') { await page.selectOption('[data-workspace]', 'design'); await page.waitForTimeout(300); }
  const open = async (part) => { await pc((t) => window.partcraft.openText(t, 'Pocket.partcraft.json'), JSON.stringify(part)); await built(); await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); }); };
  const card = async (kind) => { await pc((k) => document.querySelector(`[data-cmd="export-make-${k}"]`).click(), kind); await page.waitForSelector(`[data-mc][data-mc-kind="${kind}"]`); };
  const fillLimit = async (k, v) => { await page.fill(`[data-mc-limit="${k}"]`, String(v)); await page.press(`[data-mc-limit="${k}"]`, 'Enter'); await page.waitForTimeout(80); };
  const runCheck = async () => { await page.click('[data-mc-run]'); await page.waitForFunction(() => document.querySelector('[data-mc-verdict]'), null, { timeout: 60000 }); await page.waitForTimeout(100); };
  const rows = (rule, state = 'fail') => page.$$(`[data-mc-row][data-mc-rule="${rule}"][data-mc-state="${state}"]`);
  const tinted = () => pc(() => !!window.partcraft.view.mesh?.material.vertexColors);
  const pickDirs = async (keys) => { for (const k of ['+x', '-x', '+y', '-y', '+z', '-z']) { const b = page.locator(`[data-mc-dir="${k}"]`); if ((await b.isChecked()) !== keys.includes(k)) await b.setChecked(keys.includes(k)); await page.waitForTimeout(60); } };

  // 1. the pocket block
  await open(await buildPart());
  ok(await pc(() => !!document.querySelector('[data-cmd="export-make-machining"]') && !!document.querySelector('[data-cmd="export-make-molding"]')), 'Check for machining and Check for molding are in the Export menu');
  const sib = await pc(() => { const a = document.querySelector('[data-cmd="export-print"]'), b = document.querySelector('[data-cmd="export-make-machining"]'); return !!a && !!b && a.parentElement === b.parentElement; });
  ok(sib, 'they sit beside Check for 3D printing');
  await card('machining');
  await fillLimit('cutter', 6); await fillLimit('reach', 15); await fillLimit('wall', 1);
  // find the pocket's axis from the data, then use the card with it
  const axis = await pc(() => { for (const k of ['+x', '-x', '+y', '-y', '+z', '-z']) { const r = window.partcraft.makeCheck.api.runWith('machining', { cutter: 6, reach: 15, wall: 1, depthRatio: 4, dirs: [k] }); if (r.findings.some((f) => f.rule === 'depth' && f.state === 'fail')) return k; } return null; });
  ok(!!axis, `the pocket opens along ${axis}`);
  await pickDirs([axis]);
  await runCheck();
  const corners = await rows('corner'), depth = await rows('depth'), wall = await rows('wall');
  ok(corners.length === 4, `four inside corners listed (R1 < R3): ${corners.length}`);
  const cv = await page.$$eval('[data-mc-row][data-mc-rule="corner"][data-mc-state="fail"]', (l) => l.map((e) => parseFloat(e.dataset.mcValue)));
  ok(cv.every((v) => Math.abs(v - 1) < 0.15), `their radii read R≈1 (${cv.join(', ')}), marked estimate`);
  ok((await page.$$eval('[data-mc-row][data-mc-rule="corner"]', (l) => l.every((e) => e.dataset.mcEstimate === '1'))), 'corner radii are marked as estimates');
  const dv = await page.$$eval('[data-mc-row][data-mc-rule="depth"][data-mc-state="fail"]', (l) => l.map((e) => parseFloat(e.dataset.mcValue)));
  ok(depth.length >= 1 && dv.some((v) => Math.abs(v - 20) < 0.05), `pocket depth 20 > reach 15 (${dv.join(', ')})`);
  const wv = await page.$$eval('[data-mc-row][data-mc-rule="wall"][data-mc-state="fail"]', (l) => l.map((e) => parseFloat(e.dataset.mcValue)));
  ok(wall.length >= 1 && wv.some((v) => Math.abs(v - 0.6) < 0.01), `the rib 0.6 < 1 (${wv.join(', ')})`);
  ok(await tinted(), 'the part is coloured with the findings');
  await corners[0].click(); await page.waitForTimeout(150);
  ok((await page.getAttribute('[data-mc-row].is-sel', 'data-mc-rule')) === 'corner' && (await tinted()), 'a click selects the finding and marks it on the part');
  await h.shot?.('make-check-machining');
  const csvLines = await pc(() => window.partcraft.makeCheck.api.csv().trim().split('\r\n').length - 1);
  const listLines = await page.$$eval('[data-mc-row]', (l) => l.length);
  ok(csvLines === listLines, `the CSV has the same lines as the list (${csvLines} = ${listLines})`);
  const dl = page.waitForEvent('download');
  await page.click('[data-mc-csv]');
  const file = await dl;
  ok(/-machining\.csv$/.test(file.suggestedFilename()), 'Save as CSV downloads ' + file.suggestedFilename());
  await page.check('[data-mc-hide]'); await page.waitForTimeout(80);
  ok((await page.$$('[data-mc-row][data-mc-state="pass"]')).length === 0, 'Hide passed leaves only problems');
  await page.uncheck('[data-mc-hide]');

  // 4. a rule set: change a limit, save under a name, save and reopen the part
  await fillLimit('cutter', 4);
  await page.fill('[data-mc-setname]', 'Shop A'); await page.click('[data-mc-saveset]'); await page.waitForTimeout(150);
  ok(await pc(() => (window.partcraft.part.makeRules || []).some((s) => s.name === 'Shop A' && s.limits.cutter === 4)), 'the rule set Shop A is kept in the part');
  const json = await pc(() => JSON.stringify(window.partcraft.part));
  await open(JSON.parse(json));
  await card('machining');
  ok(await page.$$eval('[data-mc-set] option', (o) => o.map((x) => x.value).includes('Shop A')), 'after saving and reopening the part, the set is there');
  await page.selectOption('[data-mc-set]', 'Shop A'); await page.waitForTimeout(100);
  ok((await page.inputValue('[data-mc-limit="cutter"]')) === '4', 'choosing it brings back its limits');

  // 2. a side hole: one direction does not reach it; the fewest gives two setups
  await open(await buildPart({ hole: true }));
  await card('machining');
  await fillLimit('cutter', 6); await fillLimit('reach', 15); await fillLimit('wall', 1);
  await pickDirs([axis]);
  await runCheck();
  const miss = await rows('reach');
  ok(miss.length >= 1, `with ${axis} only the hole's wall is listed as not reached (${miss.length})`);
  await page.check('[data-mc-fewest]'); await page.waitForTimeout(100);
  await runCheck();
  const setups = await page.getAttribute('[data-mc-setups]', 'data-mc-setups');
  ok(setups === '2' && (await rows('reach')).length === 0, `find the fewest: ${setups} setups, nothing unreached`);
  await page.check('[data-mc-showsetups]'); await page.waitForTimeout(150);
  ok(await tinted(), 'faces are coloured by setup');
  await h.shot?.('make-check-setups');

  // 3. molding
  await card('molding');
  await pickPull(page, axis);
  await runCheck();
  const dr = await rows('draft'), uc = await rows('undercut');
  const dvals = await page.$$eval('[data-mc-row][data-mc-rule="draft"][data-mc-state="fail"]', (l) => l.map((e) => parseFloat(e.dataset.mcValue)));
  ok(dr.length >= 1 && dvals.some((v) => v === 0), `pull ${axis}, least draft 1°: faces listed with 0° (${dvals.join(', ')})`);
  ok(uc.length >= 1, `the side hole is listed as an undercut (${uc.length})`);
  ok((await page.inputValue('[data-mc-limit="draft"]')) === '1', 'least draft starts at 1°');
  await h.shot?.('make-check-molding');
  // after a 2° Draft on the pocket walls the finding goes: the Draft feature on one wall with "tangent chain", neutral plane at the opening
  const draftArea = () => pc((a) => window.partcraft.makeCheck.api.runWith('molding', { pull: a, draft: 1, wallMin: 0.1, wallMax: 100, radius: 0 }).findings.filter((f) => f.rule === 'draft' && f.state === 'fail').reduce((s, f) => s + f.area, 0), axis);
  const before = await draftArea();
  let after = before;
  for (const angle of [2, -2]) {
    await pc(async (angle) => {
      const P = await import('/assets/apps/partcraft/dev/part.js'), pcx = window.partcraft, wall = pcx.regen.faces.find((f) => f.name === 'f4.side:l6');
      pcx.commit('Draft', () => { const d = P.addFeature(pcx.part, 'draft', { faces: [{ name: wall.name, at: wall.at.map((v) => +v.toFixed(6)) }], neutral: { kind: 'fixed', n: [0, 1, 0], o: [0, 30, 0] }, angle, chain: true }); window.__mcDraft = d.id; });
    }, angle);
    await built();
    after = await draftArea();
    if (after < before - 1500) break;
    await pc(() => { const pcx = window.partcraft; pcx.commit('Remove', () => { pcx.part.features = pcx.part.features.filter((f) => f.id !== window.__mcDraft); }); }); await built();
  }
  ok(before - after > 1500, `after a draft of the pocket walls the draft finding's area falls from ${before.toFixed(0)} to ${after.toFixed(0)} mm²`);
  await card('molding'); await pickPull(page, axis); await runCheck();
  ok((await page.$$eval('[data-mc-row][data-mc-rule="draft"][data-mc-state="fail"]', (l) => l.length)) >= 1, 'the card still lists the faces without draft (the outer walls)');

  // 5. a sphere (a half disc turned about its edge): neither check crashes, the estimates are marked
  const ball = await (async () => {
    const S = await import(DEV + 'sketch.js'), P = await import(DEV + 'part.js'), part = P.newPart('Ball');
    const sk = S.newSketch(), ax = S.addLine(sk, [0, -10], [0, 40], { construction: true });
    S.addArc(sk, [0, 10], [0, 0], [0, 20]); S.addLine(sk, [0, 20], [0, 0]);
    const f = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk });
    P.addFeature(part, 'revolve', { sketch: f.id, axis: ax.id, op: 'add', angle: 360 });
    return part;
  })();
  await open(ball);
  await card('machining'); await page.check('[data-mc-fewest]'); await runCheck();
  ok((await page.$$('[data-mc-row]')).length >= 3, 'a sphere: Check for machining runs and lists its lines');
  await card('molding'); await runCheck();
  ok((await page.$$('[data-mc-row]')).length >= 3, 'a sphere: Check for molding runs and lists its lines');
  const real = h.problems.filter((p) => !/status of 429/.test(p));
  ok(real.length === 0, 'no console errors' + (real.length ? ': ' + real.join(' | ') : ''));
}
async function pickPull(page, axis) { await page.selectOption('[data-mc-pull]', axis); await page.waitForTimeout(60); }

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const args = cliArgs();
  if (!process.argv.includes('--out')) args.out = path.join(HERE, '../../tmp/shots/partcraft-make-check');
  const h = await startHarness(args);
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
