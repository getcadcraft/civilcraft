#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw540.mjs — 0.14 MW.540 (skips on a Path pattern) in the lab (https://getcadcraft.com/lab/partcraft, headless Chromium, 1280 x 800):
 * Path pattern, Skip copies. A box on a quarter arc 200 mm long: Count 5 puts copies at arc 0, 50, 100, 150, 200; typing 2 and ticking
 * Copy 3 in the panel leaves copies 0, 50, 200; the skip rows show; save, read back, file version 47; a part with a skip needs 47.
 *   flock /var/lock/cmp-browser.lock nice -n 10 node tools/partcraft-test/browser-mw540.mjs [--state <file>] [--out <dir>]
 *   PC_EXACT=0 ... --addon    the same on the Exact Solids add-on (no OpenCascade oracle)
 */
import { startHarness, cliArgs } from './browser-harness.mjs';

const ADDON = process.argv.includes('--addon');
const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: !ADDON, width: 1280, height: 800 });
const { page, ctx, ok, pc, built, shot } = h;
const R = 400 / Math.PI;   // a quarter arc of radius 400/pi is 200 mm long
const TOL = ADDON ? 1e-6 : 1e-9;
const errors = () => h.problems.filter((x) => !/status of 429/.test(x));
const centres = async () => (await pc(() => window.partcraft.regen.bodies.map((b) => ({ id: b.id, c: [(b.bbox.min[0] + b.bbox.max[0]) / 2, (b.bbox.min[1] + b.bbox.max[1]) / 2] })))).sort((a, b) => a.id.localeCompare(b.id, 'en', { numeric: true }));
/** True when the copies' centres sit at arc lengths s along the arc (angle s / R), in any order, to TOL. */
const atArc = (cs, ss) => cs.length === ss.length && ss.every((s) => cs.some((p) => Math.abs(p.c[0] - R * Math.cos(s / R)) < TOL * 1e3 && Math.abs(p.c[1] - R * Math.sin(s / R)) < TOL * 1e3));
const arcOf = (p) => Math.atan2(p.c[1], p.c[0]) * R;
const choose = async (label, v) => { await page.getByLabel(label, { exact: true }).selectOption(v); await built(); await page.waitForTimeout(150); };
const type = async (label, v) => { const c = page.getByLabel(label, { exact: true }); await c.fill(String(v)); await c.press('Tab'); await page.waitForTimeout(150); await built(); await page.waitForTimeout(150); };
const msg = () => pc(() => { const w = window.partcraft, f = w.part.features.find((x) => x.type === 'pathpattern'); return (w.regen.results.get(f.id) || {}).message || ''; });

try {
  await ctx.addInitScript(() => localStorage.setItem('cc-autofocus', 'off'));
  if (ADDON) {
    await h.open();
    await pc(() => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}), 'exact-solids': true }; localStorage.setItem(k, JSON.stringify(p)); });
  }
  await h.open();
  if (ADDON) {
    await page.waitForFunction(() => window.ccExactSolids && window.ccExactSolids.on, null, { timeout: 30000 }).catch(() => {});   // add-ons load after the page
    ok(await pc(() => !!(window.ccExactSolids && window.ccExactSolids.on)), 'the Exact Solids add-on is on');
  }
  const make = (r) => pc((r) => {
    const { P, S } = window.partcraft;
    const part = P.newPart('MW540');
    const a = S.newSketch(); S.addRect(a, [r - 5, -5], [r + 5, 5]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: a });
    P.addFeature(part, 'extrude', { sketch: s1.id, depth: 10 });
    const b = S.newSketch(); S.addArc(b, [0, 0], [r, 0], [0, r]);
    P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: b });
    return JSON.stringify(part);
  }, r);
  const open = async (t) => { await pc((t) => window.partcraft.openText(t, 'MW540.partcraft.json'), t); await built(); await page.waitForTimeout(300); };
  await open(await make(R));
  await page.click('[data-features-menu] > summary'); await page.click('[data-features-menu] [data-cmd="pathpattern"]'); await built();
  const fid = await pc(() => window.partcraft.part.features.find((x) => x.type === 'pathpattern').id);
  await page.click(`.pc-tree [data-id="${fid}"]`); await page.waitForTimeout(200);
  const opts = await page.getByLabel('Spacing', { exact: true }).locator('option').allTextContents();
  ok(opts.length === 3 && opts[2] === 'Over a length', `Spacing offers: ${opts.join(' | ')}`);

  await type('Count', 5);
  let cs = await centres();
  ok(atArc(cs, [0, 50, 100, 150, 200]), `Count 5, equal: five bodies at arc 0, 50, 100, 150, 200 (${cs.map((p) => arcOf(p).toFixed(6)).sort().join(', ')})`);
  ok(await page.locator(`[data-skip-text="${fid}"]`).count() === 1 && await page.locator(`[data-skip-list="${fid}"] [data-skip-copy]`).count() === 4, 'the panel has the Skip copies field and one tick per copy (4)');
  ok(JSON.parse(await pc(() => window.partcraft.P.toJSON(window.partcraft.part))).version <= 46, 'no skip: the file version stays below 47');
  await shot('mw540-1-five');
  // type 2
  const box = page.locator(`[data-skip-text="${fid}"]`);
  await box.fill('2'); await box.press('Tab'); await page.waitForTimeout(200); await built(); await page.waitForTimeout(200);
  cs = await centres();
  ok(atArc(cs, [0, 50, 150, 200]), `skip 2 typed: bodies at arc 0, 50, 150, 200 (${cs.map((p) => arcOf(p).toFixed(6)).sort().join(', ')})`);
  // tick copy 3
  await page.locator(`[data-skip-copy="3"] input`).check(); await page.waitForTimeout(200); await built(); await page.waitForTimeout(200);
  cs = await centres();
  ok(atArc(cs, [0, 50, 200]), `Copy 3 ticked too: bodies at arc 0, 50, 200 (${cs.map((p) => arcOf(p).toFixed(6)).sort().join(', ')})`);
  const note = await page.locator(`[data-skip-note="${fid}"]`).textContent();
  ok(/2/.test(note), `the note says: "${note}"`);
  await shot('mw540-2-skipped');
  // the click in the view: arm, then click copy 4 (the body at arc 200)
  const proj = (p) => pc((p) => { const v = window.partcraft.view; const q = new (v.camera.position.constructor)(p[0], p[1], p[2]).project(v.camera); const r = v.canvas.getBoundingClientRect(); return [r.left + (q.x + 1) / 2 * r.width, r.top + (1 - q.y) / 2 * r.height]; }, p);
  await pc(() => { const v = window.partcraft.view; v.view('iso'); v.fit(); }); await page.waitForTimeout(500);
  await page.locator(`[data-skip-pick="${fid}"]`).click(); await page.waitForTimeout(150);
  const cands = await pc((id) => window.partcraft.regen.faces.filter((f) => new RegExp('@' + id + '#4\\b').test(f.name)).map((f) => ({ at: f.at })), fid);
  ok(cands.length > 0, `copy 4 has ${cands.length} faces named ...@${fid}#4 before the click`);
  for (const c of cands) {
    const [px, py] = await proj(c.at);
    await page.mouse.click(px, py); await page.waitForTimeout(250); await built(); await page.waitForTimeout(150);
    if ((await pc(() => window.partcraft.part.features.find((x) => x.type === 'pathpattern').skip || [])).includes(4)) break;
  }
  cs = await centres();
  ok(atArc(cs, [0, 50]), `a click on copy 4 in the view skips it: bodies at arc 0, 50 (${cs.map((p) => arcOf(p).toFixed(6)).sort().join(', ')})`);
  await page.locator(`[data-skip-pick="${fid}"]`).click();   // stop
  await shot('mw540-3-clicked');
  // save and read back
  const saved = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  const sj = JSON.parse(saved);
  ok(sj.version === 47 && JSON.stringify(sj.features.find((x) => x.type === 'pathpattern').skip) === '[2,3,4]', `saved: version ${sj.version}, skip ${JSON.stringify(sj.features.find((x) => x.type === 'pathpattern').skip)}`);
  await open(saved);
  cs = await centres();
  ok(atArc(cs, [0, 50]), 'save and read back: as left (0, 50)');
  // an older reader: the version check refuses a file newer than itself
  const refused = await pc((t) => { const w = window.partcraft; const j = JSON.parse(t); j.version = w.P.VERSION + 1; try { w.P.readPart(JSON.stringify(j)); return false; } catch (e) { return /newer|PartCraft/i.test(e.message); } }, saved);
  ok(refused, 'a file one version newer than this PartCraft is refused');
  ok(errors().length === 0, 'no console errors' + (errors().length ? ': ' + errors().join(' | ') : ''));
} catch (err) { await h.failed(err); }
await h.finish();
