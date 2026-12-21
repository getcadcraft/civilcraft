#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-boxlid-compartments.mjs — 0.16 MW.908 on /lab/partcraft: compartments in Box and lid and a lid for each, through the Features
 * menu and Properties: one lid over dividers, a lid for each, one for every 2, 3 x 2, the greyed choices, the refusals, Undo, save and open
 * again, Exact Solids on.
 *   tools/gpu-remote/run.sh --session mw908 --lab -- tools/partcraft-test/browser-boxlid-compartments.mjs
 */
// gpu-with: public_html/assets/apps/partcraft/dev
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness } from './browser-harness.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const h = await startHarness({ out: path.join(REPO, 'tmp/mw908/shots'), state: path.join(REPO, 'tmp/mw908/state.json'), exact: false });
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

const limited = [];
page.on('response', (r) => { if (r.status() === 429) limited.push(new URL(r.url()).pathname); });
try {
  console.log('\n== 1. four compartments, one lid');
  await newPart(); await settle();
  await pc(() => window.ccShellWorkspace?.set('standard')); await page.waitForTimeout(1200);   // this account's layout may be the ribbon
  await page.click('.pc-tools [data-features-menu] summary'); await page.click('.pc-tools [data-cmd="boxlid-sizes"]'); await settle();
  const B = await pc(() => window.partcraft.part.features[0].id);
  await setField(B + '.length', 120); await setField(B + '.width', 40); await setField(B + '.height', 25);
  const plain = await pieces(), plainText = await text();
  ok(await page.locator('[data-props] details[data-boxlid-fold]').count() === 1, 'the Compartments fold is there');
  await page.click('[data-props] details[data-boxlid-fold] summary');
  await cell('l', 4); await cell('divider', 1.6);
  let f = await feat(B), p = await pieces();
  ok(f.cellsL === 4 && f.divider === 1.6 && f.cellsW === undefined && f.lids === undefined && !(await bad()), 'cellsL 4, divider 1.6, nothing else written ' + await bad());
  ok(p.length === 2, 'one box and one lid: ' + p.length);
  let F = await facts();
  ok(F && F.inside === '27.8,36' && F.n === '4' && F.lids === '1', 'the panel: ' + (F && F.text));
  const extra = 3 * 1.6 * 36 * 23;
  ok(near((p[0].vol - plain[0].vol) / extra, 1, 0.005), `box volume grew by three dividers: ${(p[0].vol - plain[0].vol).toFixed(1)} vs ${extra.toFixed(1)}`);
  ok(p[1].vol < plain[1].vol, 'the lid step is cut at the dividers');
  await look('mw908-1-one-lid');

  console.log('\n== greyed choices with one lid and dividers');
  ok(await off('screw'), 'Screw-in is greyed');
  ok(await tickOff('seal'), 'Seal is greyed: ' + await page.getAttribute('[data-props] [data-boxlid-tick="seal"]', 'title').catch(() => ''));

  console.log('\n== 2. a lid for each');
  await lids('each');
  p = await pieces(); F = await facts();
  ok(p.length === 5 && F.lids === '4' && !(await bad()), 'box + four lids: ' + p.length + ' ' + await bad());
  ok(near(size(p[1], 0), 30.45, 1e-3) && near(size(p[2], 0), 29.1, 1e-3) && near(size(p[1], 2), 40, 1e-3), `outer lid ${size(p[1], 0).toFixed(3)}, inner ${size(p[2], 0).toFixed(3)} x ${size(p[1], 2).toFixed(3)}`);
  ok(near(p[1].lo[0] - p[0].hi[0], 10, 1e-3) && p.slice(2).every((q, i) => near(q.lo[0] - p[i + 1].hi[0], 5, 1e-3)), 'row: 10 from the box, 5 between');
  ok(p.every((q) => Math.abs(q.lo[1]) < 1e-4), 'all on the build plane');
  for (const v of ['both', 'snap', 'slide', 'screwcap', 'bayonet']) ok(await off(v), v + ' is greyed with separate lids');
  ok(!(await tickOff('latch')) && await tickOff('stack') && await tickOff('seal'), 'Stack and Seal are greyed; Latches are offered (MW.1102)');
  ok(await off('4') && await off('8'), 'screw posts are greyed');
  ok(/plug, cap or flat/.test(await page.locator('[data-props] option[value="both"]').first().getAttribute('title') || ''), 'the reason is on the greyed style choice');
  await look('mw908-2-each');

  console.log('\n== 3. one for every 2');
  await lids('group');
  p = await pieces(); F = await facts(); f = await feat(B);
  ok(p.length === 3 && F.lids === '2' && f.lids === 'group' && f.lidGroup === undefined, 'two lids: ' + p.length);
  ok(near(size(p[1], 0), 59.85, 1e-3), 'each lid 59.85 long: ' + size(p[1], 0).toFixed(3));
  ok(await page.locator('[data-props] input[data-boxlid-cells="group"]').count() === 1, 'the group count is shown');
  await look('mw908-3-every-2');
  await cell('l', 5);
  p = await pieces(); F = await facts();
  ok(p.length === 4 && F.lids === '3' && size(p[3], 0) < size(p[2], 0), '5 compartments: lids over 2, 2 and 1: ' + p.slice(1).map((q) => size(q, 0).toFixed(2)).join(', '));

  console.log('\n== 4. 3 x 2, one for each');
  await cell('l', 3); await cell('w', 2); await lids('each');
  p = await pieces(); F = await facts();
  ok(p.length === 7 && F.n === '6' && F.lids === '6' && !(await bad()), 'six lids: ' + p.length + ' ' + await bad());
  ok(p.slice(1).every((q) => near(size(q, 2), 19.85, 1e-3)), 'each lid 19.85 wide');
  ok(await page.locator('[data-props] input[data-boxlid-cells="group"]').count() === 0, 'no group count for One for each');
  await look('mw908-4-six');

  console.log('\n== 5. flat; refusals');
  await select('flat', 'flat');
  p = await pieces();
  ok(p.length === 7 && p.slice(1).every((q) => near(size(q, 1), 2, 1e-4)), 'flat: plates only');
  await select('flat', 'plug');
  await cell('w', 1);
  await setField(B + '.length', 30); await cell('l', 12);
  ok(/must be at least [0-9.]+ mm long/.test(await bad()), '12 compartments in a 30 mm box: ' + await bad());
  ok(/do not fit/.test(await props()) || /do not fit/.test(await page.textContent('body')), 'the refusal is shown on the page');
  await shot('mw908-5-refused');
  await undo(); await undo();
  ok((await feat(B)).length === 120 && !(await bad()), 'Undo twice: builds again');

  console.log('\n== 6. 4 to 3, one undo step; save and open');
  await cell('l', 4); await lids('each');
  ok((await pieces()).length === 5, '4 compartments, 4 lids');
  await cell('l', 3);
  ok((await pieces()).length === 4, '3 compartments rebuilds with 3 lids');
  await undo();
  ok((await pieces()).length === 5 && (await feat(B)).cellsL === 4, 'one Undo: 4 again');
  const before = await pieces(), saved = await text();
  const version = JSON.parse(saved).version;
  await newPart(); await settle();
  await pc((s) => window.partcraft.openText(s, 'cells.partcraft.json'), saved); await settle();
  const after = await pieces();
  ok(after.length === before.length && after.every((q, i) => near(q.vol, before[i].vol, 1e-3) && near(q.lo[0], before[i].lo[0], 1e-4)), `saved (version ${version}) and opened: the same ${after.length} pieces`);
  await page.locator('.pc-tree').getByText('BoxLid1').first().click(); await settle();
  await cell('l', 1);
  f = await feat(B);
  ok(['cellsL', 'cellsW', 'divider', 'lids', 'lidGroup'].every((k) => f[k] === undefined) && (await pieces()).length === 2, 'back to one compartment: no keys, one lid');
  const back = await text();
  ok(!/cellsL|cellsW|"divider"|"lids"|lidGroup/.test(back) && JSON.parse(back).version === JSON.parse(plainText).version && JSON.parse(back).version < version, `saved at the old version ${JSON.parse(back).version}`);

  console.log('\n== Exact Solids on');
  await pc(() => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}), 'exact-solids': true }; localStorage.setItem(k, JSON.stringify(p)); });
  await h.open(); await pc(() => window.ccShellWorkspace?.set('standard')); await page.waitForTimeout(1500);
  await pc((s) => window.partcraft.openText(s, 'cells.partcraft.json'), saved); await settle(); await page.waitForTimeout(3000); await settle();
  const krn = await pc(() => { const r = window.partcraft.regen.krn; return r ? { fallback: r.fallback ? r.fallback.why : null } : null; });
  ok((await pieces()).length === 5 && !(await bad()), `Exact Solids on (${JSON.stringify(krn)}): five pieces, no error ` + await bad());
  ok(krn && krn.fallback, 'the part falls back to the standard kernel');
  await look('mw908-6-exact');
  await pc(() => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); delete p.on['exact-solids']; localStorage.setItem(k, JSON.stringify(p)); });
  if (limited.length) console.log('  note: the server rate limit answered 429 on ' + limited.join(' '));
} catch (e) { ok(false, 'threw: ' + e.message); await shot('mw908-threw'); }
ok(!h.problems.length, 'no console errors: ' + h.problems.join(' | '));
await h.finish();
