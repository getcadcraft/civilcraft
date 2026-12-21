#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-boxlid-lids.mjs — 0.16 MW.1102 on /lab/partcraft: cap lids over a lip, a latch, magnet pockets, a label recess and a click-on hinge on the
 * separate lids of Box and lid, through the Features menu and Properties: the refusals in words, Undo, save and open, Exact Solids on.
 *   tools/gpu-remote/run.sh --session mw1102 --lab -- tools/partcraft-test/browser-boxlid-lids.mjs
 */
// gpu-with: public_html/assets/apps/partcraft/dev
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness } from './browser-harness.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const h = await startHarness({ out: path.join(REPO, 'tmp/mw1102/shots'), state: path.join(REPO, 'tmp/mw1102/state.json'), exact: false });
const { page, ok, pc, built, shot } = h;
const near = (a, b, t) => Math.abs(a - b) <= t;
const settle = async () => { await built(); await page.waitForTimeout(250); await built(); };
const pieces = () => page.evaluate(() => {
  const m = window.partcraft.regen.mesh; if (!m) return [];
  const I = m.indices, Pp = m.positions, par = Array.from({ length: Pp.length / 3 }, (_, i) => i);
  const find = (a) => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
  for (let i = 0; i < I.length; i += 3) { par[find(I[i])] = find(I[i + 1]); par[find(I[i + 1])] = find(I[i + 2]); }
  const g = new Map();
  for (let i = 0; i < I.length; i += 3) {
    const r = find(I[i]); if (!g.has(r)) g.set(r, { vol: 0, lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9], low: [1e9, 1e9, -1e9, -1e9] });
    const c = g.get(r), a = [...Pp.slice(I[i] * 3, I[i] * 3 + 3)], b = [...Pp.slice(I[i + 1] * 3, I[i + 1] * 3 + 3)], d = [...Pp.slice(I[i + 2] * 3, I[i + 2] * 3 + 3)];
    c.vol += (a[0] * (b[1] * d[2] - b[2] * d[1]) - a[1] * (b[0] * d[2] - b[2] * d[0]) + a[2] * (b[0] * d[1] - b[1] * d[0])) / 6;
    for (const p of [a, b, d]) {
      for (let k = 0; k < 3; k++) { c.lo[k] = Math.min(c.lo[k], p[k]); c.hi[k] = Math.max(c.hi[k], p[k]); }
      if (p[1] < 1e-4) { c.low[0] = Math.min(c.low[0], p[0]); c.low[1] = Math.min(c.low[1], p[2]); c.low[2] = Math.max(c.low[2], p[0]); c.low[3] = Math.max(c.low[3], p[2]); }
    }
  }
  return [...g.values()].filter((q) => Math.abs(q.vol) > 1e-3).sort((x, y) => x.lo[0] - y.lo[0]);
});
const size = (p, k) => p.hi[k] - p.lo[k];
const bad = () => pc(() => [...window.partcraft.regen.results].filter(([, r]) => r.status !== 'ok').map(([, r]) => r.message || r.status).join('; '));
const feat = (id) => pc((i) => JSON.parse(JSON.stringify(window.partcraft.part.features.find((f) => f.id === i))), id);
const newPart = () => pc(() => window.partcraft.openText(JSON.stringify({ format: 'partcraft', version: 2, name: 'Part1', units: 'mm', resolution: 64, seq: 1, rollback: null, features: [] }), 'Part1.partcraft.json'));
const setField = async (key, v) => { const i = page.locator(`input[data-param-key="${key}"]`).first(); await i.fill(String(v)); await i.press('Enter'); await settle(); };
const tick = async (k) => { await page.click(`[data-props] [data-boxlid-tick="${k}"] input`); await settle(); };
const select = async (value, v) => { await page.locator('[data-props] select', { has: page.locator(`option[value="${value}"]`) }).first().selectOption(v); await settle(); };
const props = () => page.textContent('[data-props]');
const undo = async () => { await pc(() => document.activeElement?.blur()); await page.keyboard.press('Control+z'); await settle(); };

const cell = async (k, v) => { const i = page.locator(`[data-props] input[data-boxlid-cells="${k}"]`); await i.fill(String(v)); await i.press('Enter'); await settle(); };
const lids = async (v) => { await page.selectOption('[data-props] select[data-boxlid-cells="lids"]', v); await settle(); };
const facts = () => pc(() => { const p = document.querySelector('[data-props] [data-boxlid-inside]'); return p ? { inside: p.dataset.boxlidInside, n: p.dataset.boxlidCount, lids: p.dataset.boxlidLids, text: p.textContent } : null; });
const off = (value) => page.locator(`[data-props] select option[value="${value}"]`).first().evaluate((o) => o.disabled);
const tickOff = (k) => page.locator(`[data-props] [data-boxlid-tick="${k}"] input`).isDisabled();
const look = async (name) => { await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); }); await shot(name); };
const text = () => pc(async () => (await import('/assets/apps/partcraft/dev/part.js')).toJSON(window.partcraft.part));
const vol = (p) => p.reduce((s, q) => s + q.vol, 0);

const titleOf = (k) => page.getAttribute(`[data-props] [data-boxlid-tick="${k}"]`, 'title').catch(() => '');
const lidFacts = () => pc(() => { const p = document.querySelector('[data-props] [data-boxlid-magnets]'); return p ? { magnets: p.dataset.boxlidMagnets, open: p.dataset.boxlidOpen, text: p.textContent } : null; });
/** x extent of the vertices of the mesh with a height in [y0, y1] and an x in [x0, x1]. */
const vx = (y0, y1, x0, x1) => pc(([a, b, c, d]) => { const P = window.partcraft.regen.mesh.positions; let lo = 1e9, hi = -1e9; for (let i = 0; i < P.length; i += 3) if (P[i + 1] >= a && P[i + 1] <= b && P[i] >= c && P[i] <= d) { lo = Math.min(lo, P[i]); hi = Math.max(hi, P[i]); } return [lo, hi]; }, [y0, y1, x0, x1]);
const limited = [];
page.on('response', (r) => { if (r.status() === 429) limited.push(new URL(r.url()).pathname); });
try {
  console.log('\n== 1. 4 compartments, one lid for each, Cap');
  await newPart(); await settle();
  await pc(() => window.ccShellWorkspace?.set('standard')); await page.waitForTimeout(1200);
  await page.click('.pc-tools [data-features-menu] summary'); await page.click('.pc-tools [data-cmd="boxlid-sizes"]'); await settle();
  const B = await pc(() => window.partcraft.part.features[0].id);
  await setField(B + '.length', 120); await setField(B + '.width', 40); await setField(B + '.height', 25);
  await page.click('[data-props] details[data-boxlid-fold] summary');
  await cell('l', 4); await cell('divider', 3); await lids('each');
  const flatBox = (await pieces());
  await select('cap', 'cap');
  let f = await feat(B), p = await pieces();
  ok(f.style === 'cap' && p.length === 5 && !(await bad()), 'cap: a box and four lids ' + await bad());
  ok(near(size(p[0], 1), 29, 1e-3) && p.slice(1).every((q) => near(size(q, 1), 6, 1e-3)), `box 25 + lip 4 = ${size(p[0], 1).toFixed(3)}; each lid plate 2 + skirt 4 = ${size(p[1], 1).toFixed(3)}`);
  const dm = -60 + 2 + 27.8 + 1.5 - 0;   // the first divider's middle: wall 2, inside 28.1 (box 120 less 2 x 2 less 3 x 3 over 4)
  const inside = (120 - 4 - 9) / 4, mid = -60 + 2 + inside + 1.5;
  const lip = await vx(28.9, 29.1, mid - 2, mid + 2);
  ok(near(lip[1] - lip[0], 0.8, 2e-3) && near((lip[0] + lip[1]) / 2, mid, 2e-3), `the lip on the first divider is ${(lip[1] - lip[0]).toFixed(3)} wide, centred at ${((lip[0] + lip[1]) / 2).toFixed(3)} (divider middle ${mid.toFixed(3)})`);
  await page.waitForTimeout(100);
  ok(await page.locator('[data-props] [data-boxlid-tick="lidMagnet"]').count() === 1 && await page.locator('[data-props] [data-boxlid-tick="lidLabel"]').count() === 1 && await page.locator('[data-props] [data-boxlid-tick="lidHinge"]').count() === 1, 'the Magnets, Label and Hinge ticks are under Lids');
  ok(await tickOff('lidMagnet') && /lip is too thin/.test(await titleOf('lidMagnet')), 'Magnets are greyed with cap lids: ' + await titleOf('lidMagnet'));
  await look('mw1102-1-cap');
  await setField(B + '.divider', 2.5);
  ok(/at least 2.8 mm/.test(await bad()), 'a divider of 2.5 is refused with the size: ' + await bad());
  await undo(); ok(!(await bad()) && (await feat(B)).divider === 3, 'Undo: builds again');

  console.log('\n== 2. latch');
  const noLatch = await pieces();
  await tick('latch');
  f = await feat(B); p = await pieces();
  ok(f.latch === true && p.length === 5 && !(await bad()), 'a latch on each lid ' + await bad());
  ok(p.slice(1).every((q, i) => q.vol > noLatch[i + 1].vol + 50) && p[0].vol > noLatch[0].vol + 20, 'each lid gained a hook, the box a catch for each');
  await look('mw1102-2-latch');
  await undo(); ok((await feat(B)).latch === undefined && !(await bad()), 'one Undo takes the latch away');
  await cell('l', 3); await cell('w', 3); await setField(B + '.width', 60);
  ok(await tickOff('latch') && /outside wall/.test(await titleOf('latch')), '3 x 3: the latch tick is greyed: ' + await titleOf('latch'));
  await cell('w', 1); await cell('l', 4); await setField(B + '.width', 40);

  console.log('\n== 3. magnets (flat lids, wall 8, lid 3)');
  await select('flat', 'flat'); await setField(B + '.wall', 8); await setField(B + '.thick', 3);
  const before = await pieces();
  await tick('lidMagnet');
  f = await feat(B); p = await pieces();
  const pocket = Math.PI / 4 * 6.2 * 6.2 * 2.1;
  ok(f.lidMagnet === true && f.magnetD === undefined && !(await bad()) && p.length === 5, 'magnets 6 x 2 at their start: only the tick is written ' + await bad());
  ok(p.slice(1).every((q, i) => near(before[i + 1].vol - q.vol, pocket, 1.5)) && near(before[0].vol - p[0].vol, 4 * pocket, 6), `a pocket 6.2 x 2.1 in each lid and in the rim: ${(before[1].vol - p[1].vol).toFixed(2)} vs ${pocket.toFixed(2)}`);
  const lf = await lidFacts();
  ok(lf && lf.magnets === '8', 'the line says 8 magnets: ' + (lf && lf.text));
  ok(/opposite faces up/.test(await props()), 'the panel says to glue the magnets in with opposite faces up');
  await look('mw1102-3-magnets');
  await undo(); ok((await feat(B)).lidMagnet === undefined, 'one Undo takes the magnets away');
  await setField(B + '.thick', 0.8);
  ok(await tickOff('lidMagnet') && /at least 2.7 mm thick/.test(await titleOf('lidMagnet')), 'a 0.8 mm lid: the magnet tick is refused with the thickness: ' + await titleOf('lidMagnet'));
  await setField(B + '.thick', 3);

  console.log('\n== 4. label');
  const b4 = await pieces();
  await tick('lidLabel');
  p = await pieces(); f = await feat(B);
  ok(f.lidLabel === true && !(await bad()) && p.length === 5, 'label ticked ' + await bad());
  const L = 0.7 * (27.8 + 0.15 * 0 + 1.5 + 0.85) ;
  ok(p.slice(1).every((q, i) => b4[i + 1].vol - q.vol > 100), `each lid lost the recess: ${(b4[1].vol - p[1].vol).toFixed(1)} mm3`);
  await look('mw1102-4-label');

  console.log('\n== 5. hinge');
  const b5 = await pieces();
  await tick('lidHinge');
  p = await pieces(); f = await feat(B);
  ok(f.lidHinge === true && !(await bad()) && p.length === 5, 'hinge ticked ' + await bad());
  ok(p.slice(1).every((q, i) => size(q, 2) > size(b5[i + 1], 2) + 4) && p.every((q, i) => i === 0 || q.lo[0] > p[i - 1].hi[0]), 'each lid grew a tab and a pin beyond its edge, and the pieces stay apart');
  const lf2 = await lidFacts();
  ok(lf2 && lf2.open === '180', 'the line gives the opening angle: ' + (lf2 && lf2.text));
  await look('mw1102-5-hinge');
  await undo(); ok((await feat(B)).lidHinge === undefined, 'one Undo takes the hinge away');
  await setField(B + '.wall', 2); await setField(B + '.length', 50);
  ok(await tickOff('lidHinge') && /16.6 mm/.test(await titleOf('lidHinge')), 'lids of about 10 mm: the hinge tick is refused with the least length: ' + await titleOf('lidHinge'));
  await setField(B + '.length', 120); await setField(B + '.wall', 8);

  console.log('\n== 6. all four on one for every 2');
  await select('flat', 'flat');
  await lids('group');
  for (const k of ['latch', 'lidMagnet', 'lidHinge']) if (!(await feat(B))[k]) await tick(k);
  f = await feat(B); p = await pieces();
  ok(f.latch && f.lidMagnet && f.lidLabel && f.lidHinge && p.length === 3 && !(await bad()), 'two lids with a latch, magnets, label and hinge ' + await bad());
  const lf3 = await lidFacts();
  ok(lf3 && lf3.magnets === '4' && lf3.open === '180', 'four magnets, opens 180: ' + (lf3 && lf3.text));
  await look('mw1102-6-all-four');

  console.log('\n== 7. save and open; old files');
  const saved = await text(), version = JSON.parse(saved).version, b7 = await pieces();
  await newPart(); await settle();
  await pc((s) => window.partcraft.openText(s, 'lids.partcraft.json'), saved); await settle();
  const after = await pieces();
  ok(after.length === b7.length && after.every((q, i) => near(q.vol, b7[i].vol, 1e-3) && near(q.lo[0], b7[i].lo[0], 1e-4)), `saved (version ${version}) and opened: the same ${after.length} pieces`);
  ok(version === 148, 'version 148');
  await page.locator('.pc-tree').getByText('BoxLid1').first().click(); await settle();
  for (const k of ['lidHinge', 'lidMagnet', 'lidLabel']) await tick(k);
  await tick('latch');
  f = await feat(B);
  const plainSaved = await text();
  ok(['lidMagnet', 'lidLabel', 'lidHinge', 'latch', 'magnetD', 'labelL', 'labelW', 'labelDepth'].every((k) => f[k] === undefined), 'all four off: none of their keys is left');
  ok(JSON.parse(plainSaved).version === 135 || JSON.parse(plainSaved).version < 148, `a plain divided box is saved at version ${JSON.parse(plainSaved).version}`);

  console.log('\n== Exact Solids on');
  await pc(() => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}), 'exact-solids': true }; localStorage.setItem(k, JSON.stringify(p)); });
  await h.open(); await pc(() => window.ccShellWorkspace?.set('standard')); await page.waitForTimeout(1500);
  await pc((s) => window.partcraft.openText(s, 'lids.partcraft.json'), saved); await settle(); await page.waitForTimeout(3000); await settle();
  const krn = await pc(() => { const r = window.partcraft.regen.krn; return r ? { fallback: r.fallback ? r.fallback.why : null } : null; });
  ok((await pieces()).length === 3 && !(await bad()), `Exact Solids on (${JSON.stringify(krn)}): three pieces, no error ` + await bad());
  ok(krn && krn.fallback, 'the part falls back to the standard kernel');
  await look('mw1102-7-exact');
  await pc(() => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); delete p.on['exact-solids']; localStorage.setItem(k, JSON.stringify(p)); });
  if (limited.length) console.log('  note: the server rate limit answered 429 on ' + limited.join(' '));
} catch (e) { ok(false, 'threw: ' + e.message); await shot('mw1102-threw'); }
ok(!h.problems.length, 'no console errors: ' + h.problems.join(' | '));
await h.finish();
