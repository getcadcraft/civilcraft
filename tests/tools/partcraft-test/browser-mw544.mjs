#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw544.mjs — 0.14 MW.544 in the lab (https://getcadcraft.com/lab/partcraft, headless Chromium, 1280 x 800):
 * Path pattern, Spacing "Over a length". A box on a quarter arc 200 mm long: Count 5, Length 100 puts the copies 25 mm apart
 * along the arc; the length from a parameter; a length of 300 refused naming 200 mm; save, read back, file version 45.
 *   flock /var/lock/cmp-browser.lock nice -n 10 node tools/partcraft-test/browser-mw544.mjs [--state <file>] [--out <dir>]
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
    const part = P.newPart('MW544');
    const a = S.newSketch(); S.addRect(a, [r - 5, -5], [r + 5, 5]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: a });
    P.addFeature(part, 'extrude', { sketch: s1.id, depth: 10 });
    const b = S.newSketch(); S.addArc(b, [0, 0], [r, 0], [0, r]);
    P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: b });
    return JSON.stringify(part);
  }, r);
  const open = async (t) => { await pc((t) => window.partcraft.openText(t, 'MW544.partcraft.json'), t); await built(); await page.waitForTimeout(300); };
  await open(await make(R));
  await page.click('[data-features-menu] > summary'); await page.click('[data-features-menu] [data-cmd="pathpattern"]'); await built();
  const fid = await pc(() => window.partcraft.part.features.find((x) => x.type === 'pathpattern').id);
  await page.click(`.pc-tree [data-id="${fid}"]`); await page.waitForTimeout(200);
  const opts = await page.getByLabel('Spacing', { exact: true }).locator('option').allTextContents();
  ok(opts.length === 3 && opts[2] === 'Over a length', `Spacing offers: ${opts.join(' | ')}`);

  // acceptance 1: Count 5, Over a length, 100
  await type('Count', 5);
  await choose('Spacing', 'length');
  await type('Length (mm)', 100);
  let cs = await centres();
  ok(atArc(cs, [0, 25, 50, 75, 100]), `Count 5, Over a length 100: five bodies at arc 0, 25, 50, 75, 100 (${cs.map((p) => arcOf(p).toFixed(6)).sort().join(', ')})`);
  const arcs = cs.map(arcOf).sort((a, b) => a - b);
  ok(arcs.slice(1).every((s, i) => Math.abs(s - arcs[i] - 25) < 1e-6), 'the copies are 25 mm apart along the curve (steps ' + arcs.slice(1).map((s, i) => (s - arcs[i]).toFixed(6)).join(', ') + ')');
  const shown = await page.locator('[data-path-spacing]').textContent();
  ok(/25 mm/.test(shown), `the panel shows the spacing in use: "${shown}"`);
  await shot('mw544-1-length100');

  // acceptance 2: the length from a parameter L = 160
  await pc(async (id) => { const PP = await import('/assets/apps/partcraft/dev/params-part.js'); window.partcraft.host.commit('Param', () => { const p = window.partcraft.part; p.params = { vars: [{ name: 'L', expr: '160' }], links: [{ target: id + '.d', expr: 'L' }] }; PP.applyPartParams(p); }); }, fid);
  await page.waitForTimeout(400); await built();
  cs = await centres();
  ok(atArc(cs, [0, 40, 80, 120, 160]), 'Length from the parameter L = 160: copies at arc 0, 40, 80, 120, 160');
  await pc(async () => { const PP = await import('/assets/apps/partcraft/dev/params-part.js'); window.partcraft.host.commit('Param', () => { const p = window.partcraft.part; p.params.vars[0].expr = '120'; PP.applyPartParams(p); }); });
  await page.waitForTimeout(400); await built();
  cs = await centres();
  ok(atArc(cs, [0, 30, 60, 90, 120]), 'L = 120: the copies spread again (arc 0, 30, 60, 90, 120)');

  // acceptance 3: 300 refused naming 200 mm
  await pc(async () => { const PP = await import('/assets/apps/partcraft/dev/params-part.js'); window.partcraft.host.commit('Param', () => { const p = window.partcraft.part; p.params = { vars: [], links: [] }; PP.applyPartParams(p); }); });
  await page.waitForTimeout(300);
  await page.click(`.pc-tree [data-id="${fid}"]`); await page.waitForTimeout(200);
  await type('Length (mm)', 300);
  const m3 = await msg();
  ok(/300 mm/.test(m3) && /200 mm/.test(m3), `a length of 300 is refused, naming the path: "${m3}"`);
  await shot('mw544-2-refused');
  await type('Length (mm)', 100);
  ok(atArc(await centres(), [0, 25, 50, 75, 100]), 'back to 100: built again');

  // save and open again
  const saved = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  ok(JSON.parse(saved).version === 45, 'the saved file says version 45');
  await open(saved);
  const f2 = await pc(() => { const f = window.partcraft.part.features.find((x) => x.type === 'pathpattern'); return { spacing: f.spacing, d: f.d, count: f.count }; });
  ok(f2.spacing === 'length' && f2.d === 100 && f2.count === 5 && atArc(await centres(), [0, 25, 50, 75, 100]), 'save and read back: as left');
  // a set distance does not raise the version
  await pc(() => { const w = window.partcraft; w.commit('d', () => { const f = w.part.features.find((x) => x.type === 'pathpattern'); f.spacing = 'distance'; f.d = 20; f.count = 3; }); });
  ok(JSON.parse(await pc(() => window.partcraft.P.toJSON(window.partcraft.part))).version <= 44, 'a set distance saves below version 45');
  ok(errors().length === 0, 'no console errors' + (errors().length ? ': ' + errors().join(' | ') : ''));
} catch (err) { await h.failed(err); }
await h.finish();
