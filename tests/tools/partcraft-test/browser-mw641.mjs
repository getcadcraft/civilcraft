#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw641.mjs — 0.15 MW.641 on https://getcadcraft.com/lab/partcraft: Evaluate › Check continuity of the part. With the exact kernel
 * (default): a box with one edge rounded (r 5) has no miss and its corners are left out as sharp; a plate bent 2° gives one miss at 2.0°;
 * a line in Problems selects the edge and moves the view to it; the edges are marked while the card is open; the settings stay on a second
 * Run. PC_EXACT=0: the same part on the mesh kernel says it measured faceted faces and reports tangency only; an empty part says there is
 * nothing to check.
 *   node tools/partcraft-test/browser-mw641.mjs [--state <file>] [--out <dir>]
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const ADDON = process.env.MW641_ADDON === '1';   // the Exact Solids add-on on, no OpenCascade oracle (PC_EXACT=0 is implied)
const EXACT = process.env.PC_EXACT !== '0' && !ADDON;
const { state } = cliArgs();
const h = await startHarness({ state, out: path.join(REPO, 'tmp/mw641/shots'), exact: EXACT });
const { page, ok, pc, built, shot } = h;
if (ADDON) { await pc(() => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}), 'exact-solids': true }; localStorage.setItem(k, JSON.stringify(p)); }); await h.open(); }
const settle = async () => { await built(); await page.waitForTimeout(300); await built(); };
const S = await import(path.join(REPO, 'public_html/assets/apps/partcraft/dev/sketch.js'));
const P = await import(path.join(REPO, 'public_html/assets/apps/partcraft/dev/part.js'));
const B = await import(path.join(REPO, 'public_html/assets/apps/partcraft/dev/brep.js'));

const front = { kind: 'base', name: 'front' };
const solid = (name, draw, depth) => { const part = P.newPart(name); const sk = S.newSketch(); draw(sk); const s = P.addFeature(part, 'sketch', { plane: front, sketch: sk }); P.addFeature(part, 'extrude', { sketch: s.id, depth }); return part; };
const open = async (part) => { await pc((t) => window.partcraft.openText(t, 'C.partcraft.json'), P.toJSON(part)); await settle(); };
const dy = Math.tan(2 * Math.PI / 180) * 20;
const bent = () => solid('Bent', (sk) => { S.addLine(sk, [0, 0], [20, 0]); S.addLine(sk, [20, 0], [40, dy]); S.addLine(sk, [40, dy], [40, -10]); S.addLine(sk, [40, -10], [0, -10]); S.addLine(sk, [0, -10], [0, 0]); }, 10);
const rounded = async () => {
  const part = solid('Rounded', (sk) => S.addRect(sk, [0, 0], [40, 30]), 10);
  await open(part);
  const e = await pc(() => window.partcraft.regen.edges.map((x) => ({ faces: x.faces, at: x.at, type: x.type, a: x.a, b: x.b })));
  const up = e.find((x) => x.type === 'line' && Math.abs(x.a[0] - x.b[0]) < 1e-6 && Math.abs(x.a[1] - x.b[1]) < 1e-6);
  P.addFeature(part, 'fillet', { edges: [B.edgeRef(up)], r: 5 });
  return part;
};
const openCard = async () => {
  if (await page.isVisible('[data-continuity]')) return;
  await page.click('.pc-tools [data-cmd="view-continuity"]', { timeout: 1500 }).catch(async () => { await page.locator('.pc-tools details:has([data-cmd="view-continuity"]) > summary').click(); await page.click('.pc-tools [data-cmd="view-continuity"]'); });
  await page.waitForSelector('[data-continuity]');
};
const note = () => pc(() => { const n = document.querySelector('[data-continuity] [data-continuity-note]'); return n ? { text: n.textContent, ...n.dataset } : null; });
const run = async () => { await page.click('[data-continuity-run]'); await page.waitForTimeout(400); return note(); };
const overlay = () => pc(() => window.partcraft.view.overlays.get('cont-edges')?.userData.continuity || null);

await page.waitForTimeout(500);
if (EXACT || ADDON) {
  console.log('\n== MW.641 continuity check, exact kernel' + (ADDON ? ' (Exact Solids add-on)' : ''));
  await open(await rounded());
  ok(await pc(() => !!window.partcraft.regen.exact || window.partcraft.regen.stats?.method === 'exact') && (!ADDON || await pc(() => !!window.ccExactSolids)), 'the exact kernel built the part');
  await openCard();
  ok(await page.isVisible('[data-continuity-run]') && await page.inputValue('[data-continuity-angle]') === '0.1' && await page.inputValue('[data-continuity-gap]') === '0.01' && await page.inputValue('[data-continuity-dk]') === '0.001', 'the card shows the tolerances from the library (0.01 mm, 0.1°, 0.001 1/mm)');
  let n = await note();
  ok(n && n.misses === '0' && n.checked === '2' && +n.sharp >= 8 && n.faceted === 'false', 'box with one rounded edge: no misses, 2 tangent joins, corners left out as sharp: ' + n?.text);
  const mk = await overlay();
  ok(mk && mk.ok === 2 && mk.misses === 0, 'the two checked edges are marked in the view');
  await shot('rounded');
  // want G2: the round differs from the flat by 1/5
  await page.selectOption('[data-continuity-want]', 'G2'); n = await run();
  ok(n.misses === '2', 'asked for equal curvature the two round-to-flat joins are listed: ' + n.text);
  await page.selectOption('[data-continuity-want]', 'G1');

  await open(bent());
  n = await run();
  ok(n.misses === '1' && /To look at: 1/.test(n.text), 'plate bent by 2°: one miss: ' + n.text);
  ok(await page.locator('[data-continuity-edge]').count() === 1 && /2\.0°/.test(await page.textContent('[data-continuity-edge]')), 'its line says 2.0°: ' + await page.textContent('[data-continuity-edge]'));
  const probs = await pc(() => (window.ccProblems?.store?.list?.() || []).filter((p) => p.source?.name === 'partcraft.continuity').map((p) => ({ code: p.code, found: p.found, edge: p.about[0] })));
  ok(probs.length === 1 && probs[0].code === 'pc.cont.g1' && probs[0].found.value === 2 && probs[0].edge.kind === 'edge', 'one line in Problems (source partcraft.continuity), measured 2°: ' + JSON.stringify(probs));
  // pick it in the Problems panel
  const camBefore = await pc(() => window.partcraft.view.camState());
  await page.click('[data-problems-open]');
  await page.waitForSelector('[data-problems-panel]:not([hidden])');
  await page.locator('[data-problem] .ccp-main', { hasText: /Kink|quiebre|Tekukan/ }).first().click();
  await page.waitForTimeout(900);
  const sel = await pc(() => { const p = window.partcraft.pick; return p ? { kind: p.kind, edge: p.edge, faces: p.info?.faces } : null; });
  const camAfter = await pc(() => window.partcraft.view.camState());
  const miss = await overlay();
  ok(sel && sel.kind === 'edge' && miss && miss.missEdges.includes(sel.edge), 'picking the line selects the kinked edge: ' + JSON.stringify(sel));
  ok(camAfter.half < camBefore.half * 0.8, `and the view zooms to it (half height ${camBefore.half.toFixed(1)} → ${camAfter.half.toFixed(1)} mm)`);
  await shot('bent-picked');
  await page.click('[data-problems-close]').catch(() => {});
  // the settings stay: a bigger angle tolerance, then an edit and a rebuild
  await page.fill('[data-continuity-angle]', '3'); await page.press('[data-continuity-angle]', 'Tab');
  n = await run();
  ok(n.misses === '0' && n.checked === '1', 'angle tolerance 3°: the 2° kink passes: ' + n.text);
  await open(bent());
  n = await note();
  ok(n && n.misses === '0' && await page.inputValue('[data-continuity-angle]') === '3', 'after the part is opened again the card keeps its settings (angle 3) and measures again');
  await page.click('[data-continuity-close]'); await page.waitForTimeout(300);
  ok(!(await overlay()) && (await pc(() => (window.ccProblems?.store?.list?.() || []).filter((p) => p.source?.name === 'partcraft.continuity').length)) === 0, 'closing the card takes the marks and its Problems lines away');
  await openCard();
  ok(await page.inputValue('[data-continuity-angle]') === '3', 'opened again in the same session the angle is still 3');
  await page.click('[data-continuity-close]');
} else {
  console.log('\n== MW.641 continuity check, mesh kernel');
  await open(await rounded().catch(() => null) || bent());
  ok(await pc(() => !window.partcraft.regen.exact), 'the mesh kernel built the part');
  await open(bent());
  await openCard();
  const n = await note();
  ok(n && n.faceted === 'true' && /faceted faces/.test(n.text), 'the card says it measured faceted faces: ' + n?.text);
  ok(n.misses === '1', 'the bent plate: one miss at tangency');
  ok(await page.locator('[data-continuity-edge]').count() === 1 && /2\.0°/.test(await page.textContent('[data-continuity-edge]')), 'its line says 2.0°');
  const f = await pc(() => (window.ccProblems?.store?.list?.() || []).filter((p) => p.source?.name === 'partcraft.continuity').map((p) => p.text || JSON.stringify(p.msg)));
  ok(f.length === 1, 'one line in Problems: ' + f[0]);
  await page.selectOption('[data-continuity-want]', 'G2'); const g = await run();
  ok(g.misses === '1' && !/curvature jump/.test(await page.textContent('[data-continuity]')), 'asked for G2: still tangency only, no curvature reported');
  await page.click('[data-continuity-close]');
  // no solid at all
  const empty = P.newPart('Empty');
  await open(empty);
  await openCard();
  const e = await note();
  ok(e && e.nothing === 'true' && /nothing to check/.test(e.text), 'a part with no solid: the card says there is nothing to check: ' + e?.text);
  await page.click('[data-continuity-close]');
}
ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.join(' | ') : ''));
await h.finish();
