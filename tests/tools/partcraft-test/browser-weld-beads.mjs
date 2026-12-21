#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-weld-beads.mjs — 0.15: Features › More › Weld on the page (/lab/partcraft, Exact Solids on, no OpenCascade): the joints in the
 * panel, fillet, tack and edge welds, the largest gap, a third body in the way, undo, save and open again, and the words with the
 * add-on off.
 *   tools/gpu-remote/run.sh --session mw818 --lab -- tools/partcraft-test/browser-weld-beads.mjs     (or here: node <this file>)
 */
import { launch, labCookie, BASE, machine } from '../gpu-remote/browser.mjs';
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b, r = 1e-5) => Math.abs(a - b) <= r * Math.max(1, Math.abs(b));
const browser = await launch({ webgl: true });
const problems = [];
const open = async (exactOn) => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript((on) => { try { localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-autofocus', 'off'); localStorage.removeItem('partcraft.exactKernel'); const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}) }; p.off = { ...(p.off || {}), print3d: 'user' }; delete p.on.print3d; if (on) p.on['exact-solids'] = true; else delete p.on['exact-solids']; localStorage.setItem(k, JSON.stringify(p)); } catch { /* no storage */ } }, exactOn);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/partcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 });
  if (exactOn) await page.evaluate(() => window.partcraft.exactReady());
  return page;
};
let page = await open(true);
const pc = (fn, a) => page.evaluate(fn, a);
const built = async () => { await pc(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); await pc(() => window.partcraft.built()); await page.waitForTimeout(250); };
const openText = async (t) => { await pc((t) => window.partcraft.openText(t, 'Weld.partcraft.json'), t); await built(); await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); }); await page.waitForTimeout(150); };
/** kind 'upright' (L = plate length, lift = gap under it, block = a third block across), or 'butt' (lift = the seam gap). */
const partText = (kind, o = {}) => pc(([kind, o]) => {
  const { P, S } = window.partcraft, part = P.newPart('Weld'), front = { kind: 'base', name: 'front' };
  const rect = (plane, a, b, depth, op) => { const sk = S.newSketch(); S.addRect(sk, a, b); const s = P.addFeature(part, 'sketch', { plane, sketch: sk }); return P.addFeature(part, 'extrude', { sketch: s.id, depth, ...(op ? { op } : {}) }); };
  if (kind === 'web') { rect(front, [0, -50], [200, 50], 8); const at = P.addFeature(part, 'plane', { mode: 'offset', planes: [front], d: 8 }); rect({ kind: 'ref', feature: at.id }, [0, -4], [200, 4], 60, 'new'); return P.toJSON(part); }
  if (kind === 'butt') { rect(front, [0, 0], [100, 50], 5); rect(front, [100 + (o.lift || 0), 0], [200, 50], 5, 'new'); return P.toJSON(part); }
  rect(front, [-20, -20], [180, 30], 10);
  const at = P.addFeature(part, 'plane', { mode: 'offset', planes: [front], d: 10 + (o.lift || 0) });
  rect({ kind: 'ref', feature: at.id }, [0, 0], [o.L || 100, 5], 50, 'new');
  if (o.block) { const z = P.addFeature(part, 'plane', { mode: 'offset', planes: [front], d: 10 }); rect({ kind: 'ref', feature: z.id }, [40, -10], [60, 15], 20, 'new'); }
  return P.toJSON(part);
}, [kind, o]);
const state = () => pc(() => {
  const p = window.partcraft, f = p.part.features.find((x) => x.type === 'weld'), r = f && p.regen.results.get(f.id);
  const beads = f ? (p.regen.bodies || []).filter((b) => b.id.split(':')[0] === f.id).map((b) => ({ v: b.volume, min: b.bbox.min, max: b.bbox.max })) : [];
  return { has: !!f, status: r?.status, warning: r?.warning || '', message: r?.message || '', bodies: (p.regen.bodies || []).length, beads, undo: p.undoDepth, krn: p.regen.krn?.engine,
    joints: [...document.querySelectorAll('[data-props] [data-weld-joint]')].map((c) => ({ kind: c.dataset.weldJoint, len: +c.dataset.length, on: c.querySelector('input').checked, text: c.textContent.trim() })),
    sum: document.querySelector('[data-props] [data-weld-sum]')?.textContent || '' };
});
const weld = async () => { await page.click('[data-features-menu] > summary'); await page.click('[data-features-menu] [data-cmd="weld"]'); await built(); };
const typeNum = async (key, v) => { const b = page.locator(`[data-props] [data-param-key$=".${key}"]`).first(); await b.fill(String(v)); await b.press('Enter'); await built(); };
const tick = async (i) => { await page.locator('[data-props] [data-weld-joint] input').nth(i).click(); await built(); };
try {
  console.log('\n== 1: an upright plate on a base: Weld, the joints, one long joint');
  await openText(await partText('upright'));
  const u0 = await pc(() => window.partcraft.undoDepth);
  await weld();
  let s = await state();
  ok(s.krn === 'nurbs' && s.has && s.status === 'ok', `Features › More › Weld, built by Exact Solids (${s.message})`);
  ok(s.joints.length === 4 && s.joints.every((j) => j.kind === 'fillet' && j.on) && s.joints.filter((j) => near(j.len, 100)).length === 2 && s.joints.filter((j) => near(j.len, 5)).length === 2, `the panel lists two long joints and two ends, all ticked: ${s.joints.map((j) => j.text).join(' | ')}`);
  ok(s.beads.length === 4 && s.bodies === 6 && s.undo === u0 + 1, `all welded in one step: ${s.beads.length} beads, ${s.bodies} bodies, ${s.undo - u0} undo step`);
  await page.screenshot({ path: 'tmp/mw818-all.png' });
  await page.keyboard.press('Control+z'); await built(); s = await state();
  ok(!s.has && s.bodies === 2, `one Undo takes the whole step back (${s.bodies} bodies)`);
  await page.keyboard.press('Control+y'); await built();
  await pc(() => window.partcraft.selectFeature?.(window.partcraft.part.features.find((f) => f.type === 'weld').id));
  if (!(await page.locator('[data-props] [data-weld-none]').count())) await page.click(`.pc-tree [data-id="${await pc(() => window.partcraft.part.features.find((f) => f.type === 'weld').id)}"]`);
  await built();
  await page.locator('[data-props] [data-weld-none]').click(); await built(); s = await state();
  ok(s.beads.length === 0 && s.joints.every((j) => !j.on), 'Untick all: no beads');
  const long = s.joints.findIndex((j) => near(j.len, 100));
  await tick(long); s = await state();
  ok(s.beads.length === 1 && near(s.beads[0].v, 800, 0.01) && near(s.beads[0].max[0] - s.beads[0].min[0], 100), `one long joint, 4 mm leg: a body of ${s.beads[0]?.v.toFixed(3)} mm3, ${(s.beads[0]?.max[0] - s.beads[0]?.min[0]).toFixed(3)} mm long; "${s.sum}"`);
  await page.screenshot({ path: 'tmp/mw818-one.png' });

  console.log('\n== 2: tacks');
  await page.locator('[data-props] [data-weld-run]').selectOption('tacks'); await built();
  await typeNum('tackLength', 10); await typeNum('pitch', 40); s = await state();
  ok(s.beads.length === 3 && s.beads.every((b) => near(b.v, 80)) && /Tacks: 3\. Total tack length: 30 mm\./.test(s.sum), `three tacks of ${s.beads.map((b) => b.v.toFixed(2)).join(', ')} mm3 at x ${s.beads.map((b) => b.min[0].toFixed(1) + '..' + b.max[0].toFixed(1)).join(', ')}; "${s.sum}"`);
  await page.screenshot({ path: 'tmp/mw818-tacks.png' });

  console.log('\n== 6a: save and open again');
  const txt = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  await openText(await partText('butt')); await openText(txt); s = await state();
  ok(s.has && s.status === 'ok' && s.beads.length === 3, `saved (version ${JSON.parse(txt).version}) and reopened: ${s.beads.length} tacks`);

  console.log('\n== 6b: the plate made longer');
  await openText(await partText('upright')); await weld();
  await pc(() => { const p = window.partcraft, sks = p.part.features.filter((f) => f.type === 'sketch'); for (const e of sks[1].sketch.entities) if (e.type === 'point' && Math.abs(e.x - 100) < 1e-9) e.x = 140; p.rebuild(); });
  await built(); s = await state();
  ok(s.beads.length === 4 && s.beads.filter((b) => near(b.max[0] - b.min[0], 140)).length === 2, `plate 140 long: the welds follow (${s.beads.map((b) => (b.max[0] - b.min[0]).toFixed(1)).join(', ')})`);

  console.log('\n== 3: the plate 1 mm above the base');
  await openText(await partText('upright', { lift: 1 })); await weld(); s = await state();
  ok(s.joints.length === 0 && s.beads.length === 0 && /No joint found within a gap of 0\.5 mm/.test(s.warning), `with 0.5 mm it is not found: "${s.warning}"`);
  await typeNum('gap', 2); s = await state();
  ok(s.joints.length === 4 && s.beads.length === 4 && s.beads.every((b) => near(b.min[2], 10) && b.max[2] >= 14.9), `with 2 mm: ${s.joints.length} joints; each bead from z ${s.beads.map((b) => b.min[2].toFixed(2))[0]} (the base) to ${s.beads.map((b) => b.max[2].toFixed(2))[0]} (the plate starts at 11)`);
  await typeNum('gap', 0.5); s = await state();
  ok(s.joints.length === 0 && s.beads.length === 0, 'back to 0.5 mm: not found again');

  console.log('\n== 4: two plates side by side');
  await openText(await partText('butt')); await weld(); s = await state();
  ok(s.status === 'ok' && s.joints.length && s.joints.every((j) => j.kind === 'edge') && s.joints.filter((j) => near(j.len, 50)).length === 2 && s.beads.length === s.joints.length, `edge welds: ${s.joints.map((j) => j.text).join(' | ')}`);
  ok(s.beads.some((b) => near(b.min[0], 97) && near(b.max[0], 103) && near(b.min[2], 5) && near(b.max[2], 7) && near(b.max[1] - b.min[1], 50)), 'a bead 6 wide and 2 high along the seam on top');
  await page.screenshot({ path: 'tmp/mw818-edge.png' });

  console.log('\n== 5: a third block across the joint');
  await openText(await partText('upright', { block: true })); await weld(); s = await state();
  const i = s.joints.findIndex((j) => near(j.len, 80));
  ok(s.status === 'ok' && i >= 0, `builds (${s.message}); the long joint is 40 + 40 mm: ${s.joints.map((j) => j.len.toFixed(1)).join(', ')}`);
  await page.locator('[data-props] [data-weld-none]').click(); await built(); await tick(i); s = await state();
  ok(s.beads.length === 2 && s.beads.every((b) => near(b.v, 320, 1e-4)) && s.beads.some((b) => near(b.min[0], 0) && near(b.max[0], 40)) && s.beads.some((b) => near(b.min[0], 60) && near(b.max[0], 100)), `two beads, one each side: ${s.beads.map((b) => b.min[0].toFixed(1) + '..' + b.max[0].toFixed(1)).join(', ')}`);
  await page.screenshot({ path: 'tmp/mw818-block.png' });

  console.log('\n== 7: intermittent welds on the two sides of a web (a 200 x 100 x 8 plate, a 200 x 8 x 60 web)');
  await openText(await partText('web')); await weld(); s = await state();
  const longs = s.joints.map((j, k) => (near(j.len, 200) ? k : -1)).filter((k) => k >= 0);
  ok(s.status === 'ok' && longs.length === 2 && s.joints.every((j) => j.kind === 'fillet' || near(j.len, 8)), `two fillet joints of 200 mm: ${s.joints.map((j) => j.text).join(' | ')}`);
  await page.locator('[data-props] [data-weld-none]').click(); await built();
  for (const k of longs) await tick(k);
  const opts = await pc(() => [...document.querySelectorAll('[data-props] [data-weld-run] option')].map((o) => o.textContent));
  ok(opts.join() === 'Continuous,Tacks,Intermittent', 'Bead offers Continuous, Tacks, Intermittent: ' + opts.join());
  ok(!(await page.locator('[data-props] [data-weld-sides]').count()), 'the weld length, pitch and sides are hidden until Intermittent');
  const u1 = await pc(() => window.partcraft.undoDepth);
  await page.locator('[data-props] [data-weld-run]').selectOption('stitch'); await built();
  await typeNum('stitchLength', 50); await typeNum('stitchPitch', 100); s = await state();
  ok(await page.locator('[data-props] [data-weld-sides]').count() === 1, 'Intermittent shows Weld length, Pitch and On both sides of a plate');
  const xr = (l) => JSON.stringify(l.map((b) => [+b.min[0].toFixed(3), +b.max[0].toFixed(3)]).sort((a, b) => a[0] - b[0] || a[1] - b[1]));
  ok(s.beads.length === 4 && /Welds: 4\. Total length: 200 mm\./.test(s.sum), `In line: "${s.sum}"`);
  ok(xr(s.beads) === '[[0,50],[0,50],[100,150],[100,150]]', `the welds are at 0-50 and 100-150 on each side, opposite each other: ${xr(s.beads)}`);
  await page.screenshot({ path: 'tmp/mw1115-chain.png' });
  await page.locator('[data-props] [data-weld-sides]').selectOption('staggered'); await built(); s = await state();
  const L = s.beads.filter((b) => b.max[1] <= 0.01), R = s.beads.filter((b) => b.min[1] >= -0.01);
  ok(s.beads.length === 4 && /Welds: 4\. Total length: 200 mm\./.test(s.sum), `Staggered: "${s.sum}"`);
  ok([xr(L), xr(R)].sort().join() === '[[0,50],[100,150]],[[50,100],[150,200]]', `one side at 0-50, 100-150 and the other at 50-100, 150-200: ${xr(L)} | ${xr(R)}`);
  await page.screenshot({ path: 'tmp/mw1115-staggered.png' });
  await typeNum('stitchPitch', 30); s = await state();
  const said2 = await pc(() => document.querySelector('[data-status]')?.textContent || '');
  ok(/cannot be less than the weld length/.test(said2) && s.beads.length === 4, `a pitch of 30 under the length is refused in words: "${said2}"`);
  await page.keyboard.press('Control+z'); await built(); await page.keyboard.press('Control+z'); await built(); s = await state();
  const f1 = await pc(() => window.partcraft.part.features.find((x) => x.type === 'weld'));
  ok(f1.stitchSides === 'chain' || f1.stitchSides === undefined, 'Undo goes back to In line (or before): ' + f1.stitchSides);
  await page.keyboard.press('Control+y'); await built(); await page.keyboard.press('Control+y'); await built(); s = await state();
  const f2 = await pc(() => window.partcraft.part.features.find((x) => x.type === 'weld'));
  ok(f2.stitchSides === 'staggered' && s.beads.length === 4, 'Redo brings back Staggered with four welds: ' + f2.stitchSides);
  const txt2 = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  await openText(await partText('butt')); await openText(txt2); s = await state();
  await pc(() => window.partcraft.selectFeature?.(window.partcraft.part.features.find((f) => f.type === 'weld').id));
  if (!(await page.locator('[data-props] [data-weld-run]').count())) await page.click(`.pc-tree [data-id="${await pc(() => window.partcraft.part.features.find((f) => f.type === 'weld').id)}"]`);
  await built(); s = await state();
  const f3 = await pc(() => window.partcraft.part.features.find((x) => x.type === 'weld'));
  ok(JSON.parse(txt2).version === 152 && f3.stitch === true && f3.stitchSides === 'staggered' && s.beads.length === 4 && /Welds: 4/.test(s.sum), `saved (version ${JSON.parse(txt2).version}) and opened again: ${s.beads.length} welds, ${f3.stitchLength} mm every ${f3.stitchPitch} mm`);
  await page.locator('[data-props] [data-weld-run]').selectOption('full'); await built();
  const f4 = await pc(() => window.partcraft.part.features.find((x) => x.type === 'weld'));
  ok(!('stitch' in f4) && !JSON.stringify(f4).includes('stitch'), 'back to Continuous: no stitch fields in the step');

  console.log('\n== the help topic');
  ok(await pc(async () => (await (await fetch('/assets/apps/partcraft/dev/help/help.js')).text()).includes('Weld beads')), 'the compiled help has the Weld beads section');

  console.log('\n== 6c: Exact Solids off');
  await page.context().close();
  page = await open(false);
  await openText(await partText('upright'));
  const b = await page.evaluate(() => { const e = document.querySelector('[data-features-menu] [data-cmd="weld"]'); return e ? { nb: e.hasAttribute('data-not-built'), title: e.title } : null; });
  ok(b && b.nb && /Exact Solids/.test(b.title), `More › Weld says "${b && b.title}"`);
  await weld(); s = await state();
  const said = await pc(() => document.querySelector('[data-status]')?.textContent || '');
  ok(!s.has && /needs Exact Solids/.test(said), `clicking it says: "${said}"`);
  ok(problems.length === 0, 'no console errors' + (problems.length ? ': ' + problems.join(' | ') : ''));
} catch (e) { ok(false, e.stack || String(e)); await page.screenshot({ path: 'tmp/mw818-failure.png' }).catch(() => {}); }
console.log('  ' + await machine(page).catch(() => ''));
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
