#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw171.mjs — MW.171 on the page as it ships (https://getcadcraft.com/lab/partcraft, headless Chromium): a linear pattern
 * to both sides, and spread over a length or up to a face or a point. A 200 x 60 x 5 plate with a slot 20 from one end: the
 * pattern is added and set from the panel, the end face and a corner are picked in the view, the plate is made longer, then
 * Both sides, Skip copies, a face that cannot be reached, save and open; then the same file with Exact Solids on.
 *   node tools/partcraft-test/browser-mw171.mjs [--state <file>] [--out <dir>]
 */
import { startHarness, cliArgs } from './browser-harness.mjs';

const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ctx, ok, pc, built, shot } = h;
const near = (a, b, r = 1e-4) => Math.abs(a - b) <= r * Math.max(1, Math.abs(b));
const SLOT = 6 * 20 * 5, plateVol = (L) => L * 60 * 5;

const read = () => pc(() => {
  const w = window.partcraft, r = w.regen, f = w.part.features.find((x) => x.type === 'lpattern');
  const res = f && r.results.get(f.id);
  // the middle (x) of every slot in the solid: a copy's from its face names, the original's from the seed's own faces
  const mid = {};
  const seed = f && f.seeds[0];
  for (const fc of r.faces || []) {
    const m = /^(f\d+)\.[a-z]+(?::[\w-]+)?(?:@(f\d+)#(\d+))?$/.exec(fc.name || '');
    if (!m || m[1] !== seed || Math.abs(fc.n?.[0] ?? 0) < 0.9) continue;
    (mid[m[3] || 0] ||= []).push(fc.at[0]);
  }
  const centers = Object.entries(mid).map(([k, v]) => [+k, +((Math.min(...v) + Math.max(...v)) / 2).toFixed(3)]).sort((a, b) => a[0] - b[0]);
  return {
    id: f?.id, f: f ? JSON.parse(JSON.stringify(f)) : null, vol: r.stats?.volume ?? null, centers,
    status: res?.status, message: res?.message || '', worked: res?.pattern?.spacing ?? null,
    krn: r.krn ? `${r.krn.engine}/${r.krn.method}${r.krn.fallback ? ' fallback ' + JSON.stringify(r.krn.fallback) : ''}` : 'mesh',
    bad: [...r.results].filter(([, x]) => x.status !== 'ok').map(([k, x]) => k + ': ' + x.message),
    line: document.querySelector('[data-pattern-worked]')?.textContent ?? null,
  };
});
const xs = (r) => r.centers.map(([, x]) => x).sort((a, b) => a - b).join(', ');
const proj = (p) => pc((p) => { const v = window.partcraft.view; const q = new (v.camera.position.constructor)(p[0], p[1], p[2]).project(v.camera); const r = v.canvas.getBoundingClientRect(); return [r.left + (q.x + 1) / 2 * r.width, r.top + (1 - q.y) / 2 * r.height]; }, p);
const type = async (label, v) => { const c = page.getByLabel(label, { exact: true }); await c.fill(String(v)); await c.press('Tab'); await page.waitForTimeout(120); await built(); await page.waitForTimeout(120); };
const choose = async (label, v) => { await page.getByLabel(label, { exact: true }).selectOption(v); await built(); await page.waitForTimeout(150); };
const tick = async (text, on) => { const c = page.locator('label.pc-check', { hasText: new RegExp('^' + text + '$') }).locator('input'); await (on ? c.check() : c.uncheck()); await built(); await page.waitForTimeout(150); };
const select = async (id) => { await page.click(`.pc-tree [data-id="${id}"]`); await page.waitForTimeout(150); };
const open = async (text) => { await pc((t) => window.partcraft.openText(t, 'MW171.partcraft.json'), text); await built(); await page.waitForTimeout(200); };
const save = () => pc(() => window.partcraft.P.toJSON(window.partcraft.part));
/** Click in the view at the world point p; the view is turned first by the command given. */
const clickAt = async (p) => { const [x, y] = await proj(p); await page.mouse.move(x, y); await page.mouse.click(x, y); await page.waitForTimeout(200); await built(); await page.waitForTimeout(200); };
const view = async (name) => { await pc((n) => window.partcraft.run('view-' + n), name); await page.waitForTimeout(500); };

const refused = [];
page.on('response', (r) => { if (r.status() >= 400) refused.push(r.status() + ' ' + new URL(r.url()).pathname); });
// the site's own rate limit on repeated test loads answers 429; anything else is a failure
const errors = () => h.problems.filter((x) => !/status of 429/.test(x));

try {
  await ctx.addInitScript(() => localStorage.setItem('cc-autofocus', 'off'));
  await h.open();
  const P = await import('../../public_html/assets/apps/partcraft/dev/part.js');
  const S = await import('../../public_html/assets/apps/partcraft/dev/sketch.js');
  const front = { kind: 'base', name: 'front' };
  /** The plate x 0..L, y 0..60, z 0..5 with a 6 x 20 slot through it, centered at x = cx. */
  const plate = (L, cx) => {
    const part = P.newPart('Plate');
    const a = S.newSketch(); S.addRect(a, [0, 0], [L, 60]);
    const s1 = P.addFeature(part, 'sketch', { plane: front, sketch: a });
    P.addFeature(part, 'extrude', { sketch: s1.id, depth: 5 });
    const b = S.newSketch(); S.addRect(b, [cx - 3, 20], [cx + 3, 40]);
    const s2 = P.addFeature(part, 'sketch', { plane: front, sketch: b });
    const slot = P.addFeature(part, 'extrude', { sketch: s2.id, op: 'cut', end: 'through', reverse: true });
    return { part, slot, s1 };
  };

  console.log('\n== 1. up to the far end face, gap 20 (default kernel)');
  const A = plate(200, 20);
  await open(P.toJSON(A.part));
  await select(A.slot.id);
  await h.tool('lpattern'); await built();
  let r = await read();
  ok(!!r.id && JSON.stringify(r.f.seeds) === JSON.stringify([A.slot.id]), 'Linear on the selected slot adds a pattern of it');
  await select(r.id);
  await type('Count', 5);
  await choose('How far', 'face');
  r = await read();
  ok(r.status === 'error' && /Pick the face/.test(r.message), `Up to a face with nothing picked yet: "${r.message}"`);
  await view('right');
  await page.click('[data-slot="upto"]');
  await clickAt([200, 30, 2.5]);
  r = await read();
  ok(r.f.upto && r.f.upto.kind === 'face', `picked the far end face in the view: ${JSON.stringify(r.f.upto)}`);
  await select(r.id);
  await type('Gap (mm)', 20);
  await type('Gap (mm)', '=2*10');
  ok(await pc(() => window.partcraft.part.params?.links.some((l) => /\.gap$/.test(l.target) && window.partcraft.part.features.at(-1).gap === 20)), 'an equation typed into Gap drives it');
  await view('iso');
  await select(r.id);
  r = await read();
  ok(r.status === 'ok' && near(r.vol, plateVol(200) - 5 * SLOT), `five slots: volume ${r.vol} (want ${plateVol(200) - 5 * SLOT})`);
  ok(xs(r) === '20, 60, 100, 140, 180', `slot middles x = ${xs(r)} (the last one 20 short of the far end)`);
  ok(near(r.worked, 40) && /40 mm/.test(r.line || '') && await page.getByLabel('Spacing (mm)', { exact: true }).isDisabled(), `spacing worked out ${r.worked}; the Spacing box is gray, the line says "${r.line}"`);
  await shot('mw171-1-upto');

  console.log('\n== 2. the plate made 260 long');
  const longer = JSON.parse(await save());
  const sk = longer.features.find((f) => f.id === A.s1.id).sketch;
  let moved = 0;
  for (const e of sk.entities) if (e.type === 'point' && Math.abs(e.x - 200) < 1e-9) { e.x = 260; moved++; }
  for (const c of sk.constraints) if (c.value === 200) c.value = 260;
  await open(JSON.stringify(longer));
  r = await read();
  await select(r.id);
  r = await read();
  ok(moved >= 2 && r.status === 'ok' && near(r.worked, 55) && xs(r) === '20, 75, 130, 185, 240', `plate 260 (${moved} corners moved): spacing ${r.worked}, slots at ${xs(r)}`);
  ok(/55 mm/.test(r.line || ''), `the panel says "${r.line}"`);

  console.log('\n== 3. total length 120, count 4');
  await choose('How far', 'length');
  await type('Total length (mm)', 120);
  await type('Count', 4);
  r = await read();
  ok(r.status === 'ok' && near(r.worked, 40) && xs(r) === '20, 60, 100, 140' && r.f.upto === undefined && r.f.gap === undefined, `spacing ${r.worked}, slots at ${xs(r)}; the face and gap are off the feature`);
  const after = await save();
  await open(after);
  r = await read();
  ok(!/\.gap"/.test(after) && r.status === 'ok' && xs(r) === '20, 60, 100, 140', 'the equation on the gap went with it; the file opens again');

  console.log('\n== 4. both sides of a slot in the middle; 5. Skip copies keeps its meaning');
  const B = plate(200, 100);
  P.addFeature(B.part, 'lpattern', { seeds: [B.slot.id], dir: { kind: 'world', axis: 'x' }, count: 3, spacing: 30 });
  const plain = P.toJSON(B.part);
  await open(plain);
  const kept = JSON.parse(await save()), was = JSON.parse(plain);
  // (opening reorders a sketch's entities whatever the part holds, so the pattern itself is compared)
  ok(JSON.stringify(kept.features.at(-1)) === JSON.stringify(was.features.at(-1)) && kept.version === 2, `a plain pattern saves the same text as before: ${JSON.stringify(kept.features.at(-1))}, version ${kept.version}`);
  r = await read();
  await select(r.id);
  const skipBox = async (txt) => { const b = page.locator('[data-skip-text]'); await b.fill(txt); await b.dispatchEvent('change'); await built(); await page.waitForTimeout(150); };
  await skipBox('2');
  r = await read();
  ok(xs(r) === '100, 130', `skip "2" before Both sides: slots at ${xs(r)} (copy 2 at 160 left out)`);
  await tick('Both sides', true);
  r = await read();
  ok(r.f.both === true && r.f.countBack === 2 && xs(r) === '40, 70, 100, 130', `Both sides ticked: the same copy is still left out, slots at ${xs(r)}`);
  await select(r.id);
  await skipBox('');
  r = await read();
  ok(r.status === 'ok' && xs(r) === '40, 70, 100, 130, 160' && near(r.vol, plateVol(200) - 5 * SLOT), `no skip: five slots symmetric about 100: ${xs(r)}`);
  ok(r.centers.map(([k, x]) => k + ':' + x).join(' ') === '0:100 1:130 2:160 3:70 4:40', `copy numbers ${r.centers.map(([k, x]) => k + ':' + x).join(' ')}`);
  ok(await page.locator('[data-skip-copy]').count() === 4, 'the tick list shows copies 1 to 4');
  await select(r.id);
  await type('Count', 4);
  r = await read();
  ok(r.f.countBack === 3 && r.centers.length === 7, `Count 4: Copies the other way follows (${r.f.countBack}), ${r.centers.length} slots`);
  await select(r.id);
  await type('Copies the other way', 1);
  await type('Count', 3);
  r = await read();
  ok(r.f.countBack === 1 && xs(r) === '70, 100, 130, 160', `typed 1 the other way, then Count 3: stays 1, slots ${xs(r)}`);
  await shot('mw171-4-both');
  await select(r.id);
  await type('Second direction: copies', 2);
  await choose('Second direction: how far', 'length');
  await type('Second direction: total length (mm)', 15);
  await tick('Second direction: both sides', true);
  await select(r.id);
  r = await read();
  ok(r.status === 'ok' && r.f.extent2 === 'length' && r.f.length2 === 15 && r.f.countBack2 === 1 && await page.locator('[data-pattern-worked="2"]').textContent() === 'Worked out: 15 mm between copies.', `second direction: total length 15, both sides: ${JSON.stringify({ count2: r.f.count2, extent2: r.f.extent2, length2: r.f.length2, both2: r.f.both2, countBack2: r.f.countBack2 })}`);
  await tick('Second direction: reverse', true);
  r = await read();
  ok(r.f.spacing2 < 0 && r.status === 'ok', `Second direction: reverse turns it round (spacing2 ${r.f.spacing2})`);
  await select(r.id);
  await type('Second direction: copies', 1);
  r = await read();
  ok(Object.keys(r.f).every((k) => !/2$/.test(k)), 'second direction back to 1: none of its fields are left');

  console.log('\n== 6. up to a corner');
  const C = plate(200, 20);
  P.addFeature(C.part, 'lpattern', { seeds: [C.slot.id], dir: { kind: 'world', axis: 'x' }, count: 3, spacing: 30 });
  await open(P.toJSON(C.part));
  r = await read();
  await select(r.id);
  await choose('How far', 'point');
  await view('front');
  await page.click('[data-slot="vertex"]');
  await clickAt([197, 0, 5]);   // on the plate's long edge, near its far corner
  r = await read();
  ok(r.f.vertex?.kind === 'vertex' && near(r.f.vertex.p[0], 200), `picked a corner: ${JSON.stringify(r.f.vertex)}`);
  ok(r.status === 'ok' && near(r.worked, 90) && r.centers.some(([k, x]) => k === 1 && x === 110), `gap 0: spacing ${r.worked}: copy 1 at 110, so copy 2 is on the corner's x (200); wall middles ${xs(r)}`);
  await view('iso');
  await select(r.id);
  await shot('mw171-6-point');

  console.log('\n== 7. an end face alongside the direction');
  await select(r.id);
  await choose('How far', 'face');
  await choose('Up to face', 'base:top');
  r = await read();
  ok(r.status === 'error' && /alongside/.test(r.message), `the feature fails: "${r.message}"`);
  await select(r.id);
  await shot('mw171-7-parallel');

  console.log('\n== 8. save, open, Exact Solids');
  const D = plate(200, 100);
  const lp = P.addFeature(D.part, 'lpattern', { seeds: [D.slot.id], dir: { kind: 'world', axis: 'x' }, count: 3, spacing: 30, extent: 'face', gap: 10, both: true, countBack: 2, skip: [3] });
  const side = D.s1.sketch.entities.filter((e) => e.type === 'line').find((l) => ['p1', 'p2'].every((k) => S.pointXY(D.s1.sketch, l[k])[0] > 199));
  lp.upto = { kind: 'face', feature: D.part.features[1].id, face: 'side', entity: side.id };
  await open(P.toJSON(D.part));
  const mesh = await read();
  const saved = await save();
  const j = JSON.parse(saved), sf = j.features.at(-1);
  ok(mesh.status === 'ok' && j.version === P.VERSION && sf.extent === 'face' && sf.both === true && sf.countBack === 2 && sf.gap === 10, `saved: version ${j.version}, ${JSON.stringify({ extent: sf.extent, gap: sf.gap, both: sf.both, countBack: sf.countBack, skip: sf.skip, spacing: sf.spacing })}`);
  await open(P.toJSON(P.newPart('Empty')));
  await open(saved);
  const again = await read();
  ok(again.status === 'ok' && xs(again) === xs(mesh) && xs(again) === '10, 100, 145, 190', `opened again: the same slots ${xs(again)}`);
  ok(errors().length === 0, 'no console errors on the default kernel' + (errors().length ? ':\n    ' + errors().join('\n    ') : ''));

  await pc(() => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}), 'exact-solids': true }; localStorage.setItem(k, JSON.stringify(p)); });
  await h.open();
  await page.waitForFunction(() => window.ccExactSolids && window.ccExactSolids.on, null, { timeout: 30000 }).catch(() => {});   // add-ons load after the page
  ok(await pc(() => !!(window.ccExactSolids && window.ccExactSolids.on)), 'the Exact Solids add-on is on');
  await pc(() => window.partcraft.exactReady && window.partcraft.exactReady());
  await open(saved);
  const ex = await read();
  ok(/exact/.test(ex.krn) && !/fallback/.test(ex.krn), `built by the exact engine: ${ex.krn}`);
  ok(ex.status === 'ok' && !ex.bad.length && near(ex.vol, mesh.vol) && near(ex.worked, mesh.worked) && xs(ex) === xs(mesh), `Exact Solids: spacing ${ex.worked} (${mesh.worked}), slots ${xs(ex)} (${xs(mesh)}), volume ${ex.vol} (${mesh.vol})`);
  await select(ex.id);
  await shot('mw171-8-exact');
  ok(errors().length === 0, 'no console errors' + (errors().length ? ':\n    ' + errors().join('\n    ') : ''));
} catch (err) { await h.failed(err); }
if (refused.length) console.log('  responses >= 400: ' + [...new Set(refused)].join(', '));
await h.finish();
