#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-boxlid-latch.mjs — 0.15 MW.740 on /lab/partcraft: Box and lid latches and stacking, through the Features menu and Properties.
 * A 60 x 40 x 30 box with Latches on the long sides (hook, catch, strain read-out), a 6 mm box refused, Stack (foot and rim), two boxes in an
 * assembly checked with Clash, size changes, Undo, save and open again, the refusals a person meets.
 *   tools/gpu-remote/run.sh --session mw740 --lab -- tools/partcraft-test/browser-boxlid-latch.mjs
 */
// gpu-with: public_html/assets/apps/partcraft/dev
/*
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness } from './browser-harness.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const h = await startHarness({ out: path.join(REPO, 'tmp/mw740/shots'), state: path.join(REPO, 'tmp/mw740/state.json'), exact: false });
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

const limited = [];
page.on('response', (r) => { if (r.status() === 429) limited.push(new URL(r.url()).pathname); });
try {
  console.log('\n== MW.740 latches');
  await newPart(); await settle();
  await page.click('.pc-tools [data-features-menu] summary'); await page.click('.pc-tools [data-cmd="boxlid-sizes"]'); await settle();
  const B = await pc(() => window.partcraft.part.features[0].id);
  await setField(B + '.length', 60); await setField(B + '.width', 40); await setField(B + '.height', 30);
  const plain = await pieces();
  await tick('latch');
  let f = await feat(B), p = await pieces();
  ok(f.latch === true && p.length === 2 && !(await bad()), 'Latches ticked on a 60 x 40 x 30 plug box: two pieces, no error ' + await bad());
  ok(near(size(p[0], 2), 41.6, 1e-3) && near(size(p[0], 0), 60, 1e-3), `the box has a catch 0.8 out on each long side: ${size(p[0], 0).toFixed(3)} x ${size(p[0], 2).toFixed(3)}`);
  ok(near(size(p[1], 2), 44.4, 1e-3) && near(size(p[1], 1), 14, 1e-3), `the lid has a hook on each long side: ${size(p[1], 2).toFixed(3)} deep, ${size(p[1], 1).toFixed(3)} high (2 plate + 12 hook)`);
  ok(p[0].vol > plain[0].vol && p[1].vol > plain[1].vol, 'both pieces gained material');
  let txt = await props();
  ok(/strain 0\.92[0-9]* %/.test(txt), 'the panel states the strain: ' + (txt.match(/The hook opens[^%]*%\./) || [''])[0]);
  ok(await page.locator('[data-props] [data-boxlid-latch="y,2"]').count() === 1, 'two latches on the long sides');
  await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); }); await shot('mw740-1-latches');
  await select('1', '1');
  ok(near(size((await pieces())[0], 2), 40.8, 1e-3), 'One side: one catch');
  await select('1', '2'); await select('short', 'short');
  p = await pieces();
  ok(near(size(p[0], 0), 61.6, 1e-3) && near(size(p[0], 2), 40, 1e-3) && near(p[1].lo[0] - p[0].hi[0], 10, 1e-3), 'Short sides: the catches move to the ends, the lid keeps its 10 mm gap');
  await select('short', 'long');
  await setField(B + '.latchAllow', 0.5);
  ok(/passes the allowed 0\.5 %/.test(await bad()), 'an allowed strain of 0.5 % refuses it in words: ' + await bad());
  await undo();
  ok(!(await bad()), 'Undo: builds again');
  await setField(B + '.height', 6);
  ok(/too low for this hook: it must be at least 13 mm/.test(await bad()), 'a 6 mm tall box is refused: ' + await bad());
  ok(/too low for this hook/.test(await props()) || /too low for this hook/.test(await page.textContent('body')), 'the refusal is shown on the page');
  await shot('mw740-2-low');
  await undo();
  ok((await feat(B)).height === 30 && !(await bad()), 'Undo: height 30 again');
  await select('cap', 'cap');
  ok(!(await bad()) && (await pieces()).length === 2, 'Cap lid with latches builds');
  await shot('mw740-3-cap');
  await select('cap', 'snap');
  ok(/plug, cap and flat/.test(await bad()), 'Snap-on with Latches ticked is refused in words: ' + await bad());
  await select('cap', 'plug');

  console.log('\n== MW.740 stacking');
  await tick('latch');
  ok((await feat(B)).latch === undefined && (await feat(B)).latchCount === undefined, 'untick removes the latch settings');
  await tick('stack');
  f = await feat(B); p = await pieces();
  ok(f.stack === true && p.length === 2 && !(await bad()), 'Stack ticked: two pieces ' + await bad());
  ok(near(p[0].low[2] - p[0].low[0], 57.2, 1e-3) && near(p[0].low[3] - p[0].low[1], 37.2, 1e-3), `the box's foot is ${(p[0].low[2] - p[0].low[0]).toFixed(3)} x ${(p[0].low[3] - p[0].low[1]).toFixed(3)} (60 - 2 x 1.4)`);
  ok(near(size(p[1], 1), 4 + f.depth, 1e-3) && near(p[1].lo[1], 0, 1e-3), `the lid is 2 rim + 2 plate + ${f.depth} step = ${size(p[1], 1).toFixed(3)} high and rests on the bed`);
  ok(/57\.6 x 37\.6 mm inside, foot under the box 57\.2 x 37\.2 mm, both 2 mm high, 0\.2 mm apart/.test(await props()), 'the panel states rim, foot, depth and gap');
  await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); }); await shot('mw740-4-stack');

  console.log('\n== MW.740 two boxes in an assembly');
  const stackClash = async (dx) => {
    await pc(async ([dx]) => {
      const A = await import('/assets/apps/partcraft/dev/assembly.js');
      const part = window.__mw740 || (window.__mw740 = window.partcraft.part);
      const m = window.__mw740mesh || (window.__mw740mesh = window.partcraft.regen.mesh);
      // the lid's middle in x: everything right of the box
      let lo = 1e9, hi = -1e9; for (let i = 0; i < m.positions.length; i += 3) if (m.positions[i] > 35) { lo = Math.min(lo, m.positions[i]); hi = Math.max(hi, m.positions[i]); }
      const cx = (lo + hi) / 2;
      const asm = A.newAssembly('Stack');
      // the lower box turned over so its lid's rim faces up (rim top at y = 0, tray floor at y = -2); the upper box stands in it
      const a = A.insertPart(asm, part, { place: [1, 0, 0, 0, 0, -1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1] });
      A.insertPart(asm, part, { pid: a.part, place: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, cx + dx, -2, 0, 1] });
      await window.partcraft.openText(A.toJSON(asm), 'stack.partcraft-assembly.json');
    }, [dx]);
    await page.waitForTimeout(1500);
    await page.click('.pc-tools [data-cmd="asm-check"]'); await page.waitForTimeout(1200);
    return (await h.statusText()) || '';
  };
  let said = await stackClash(0);
  ok(/Interference|No interference/.test(said) && !/overlap/i.test(said), 'the upper foot sits in the lower lid, no overlap: ' + said);
  await pc(() => window.partcraft.view.fit()); await shot('mw740-5-assembly');
  said = await stackClash(0.19);
  ok(!/overlap/i.test(said), 'moved 0.19 mm sideways, within the 0.2 gap: ' + said);
  said = await stackClash(0.3);
  ok(/overlap/i.test(said), 'moved 0.3 mm sideways, past the gap, Clash finds the overlap: ' + said);

  console.log('\n== MW.740 follow, undo, save, open');
  await h.open();
  await newPart(); await settle();
  await page.click('.pc-tools [data-features-menu] summary'); await page.click('.pc-tools [data-cmd="boxlid-sizes"]'); await settle();
  const C = await pc(() => window.partcraft.part.features[0].id);
  await setField(C + '.length', 60); await setField(C + '.width', 40); await tick('latch'); await tick('stack');
  ok(!(await bad()), 'latches and stacking together build ' + await bad());
  await setField(C + '.wall', 1.5); await setField(C + '.stackDepth', 3);
  ok(/would cut through/.test(await bad()), 'a 3 mm tray through a 2 mm floor and a 1.5 mm wall is refused: ' + await bad());
  await setField(C + '.floor', 4);
  ok(!(await bad()), 'with a 4 mm floor it builds ' + await bad());
  await setField(C + '.width', 50); await setField(C + '.wall', 3);
  p = await pieces();
  ok(near(size(p[0], 2), 51.6, 1e-3) && near(p[0].low[3] - p[0].low[1], 47.2, 1e-3) && near(size(p[1], 2), 54.4, 1e-3), `width 50, wall 3: latches and tray follow (box ${size(p[0], 2).toFixed(3)}, foot ${(p[0].low[3] - p[0].low[1]).toFixed(3)}, lid ${size(p[1], 2).toFixed(3)})`);
  await undo(); await undo();
  ok((await feat(C)).width === 40 && (await feat(C)).wall === 1.5, 'Undo twice: width 40, wall 1.5');
  const before = await pieces();
  const saved = await pc(async () => (await import('/assets/apps/partcraft/dev/part.js')).toJSON(window.partcraft.part));
  const file = JSON.parse(saved);
  ok(file.version >= 95 && file.features[0].latch === true && file.features[0].stack === true && file.features[0].stackDepth === 3, `saved as file version ${file.version} with latches and stack`);
  await newPart(); await settle();
  await pc((t) => window.partcraft.openText(t, 'box.partcraft.json'), saved); await settle();
  p = await pieces();
  ok(!(await bad()) && p.length === 2 && near(p[0].vol, before[0].vol, 0.01) && near(p[1].vol, before[1].vol, 0.01) && (await feat(C)).latch === true, 'opened again: the same two pieces');
  await shot('mw740-6-reopened');
  await page.locator('.pc-tree').getByText('BoxLid1').first().click(); await settle();
  await select('cap', 'slide');
  ok(/plug, cap and flat/.test(await bad()), 'Sliding with both ticked is refused in words: ' + await bad());
  const real = h.problems.filter((q) => !/status of 429/.test(q));   // the server's rate limit on a remote run's many reloads
  ok(!real.length, 'no console or page errors: ' + real.join(' | ') + (limited.length ? ' (rate limited: ' + limited.join(' ') + ')' : ''));
} catch (e) { await h.failed(e); }
await h.finish();
