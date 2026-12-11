#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-version-tools.mjs — 0.14 MW.398: versions of a part offered by an assistant as tiles, in headless Chromium at /lab/partcraft.
 * The assistant's calls go as MCP messages through the window's own channel (host.js control.handle). Acceptance steps 1 to 5 of
 * docs/market-builds/MW.398.md. PC_EXACT=0 (mesh kernel, default for this file) or PC_EXACT=1 for the Exact Solids kernel.
 *   PC_EXACT=0 node tools/partcraft-test/browser-version-tools.mjs [--state file] [--out dir]
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export async function run(h) {
  const { page, ok, pc, built, shot } = h;
  const settle = () => page.waitForTimeout(300);
  const call = (name, args = {}) => pc(async ([name, args]) => {
    const C = window.partcraft.control;
    const r = await C.handle({ jsonrpc: '2.0', id: Math.floor(performance.now() * 1000), method: 'tools/call', params: { name, arguments: args } }, 'mw398', { name: 'Helper', version: '1' });
    return r.error ? { isError: true, text: r.error.message } : { isError: !!r.result.isError, text: r.result.content.map((c) => c.text).join('\n'), data: r.result.structuredContent };
  }, [name, args]);
  const width = () => pc(() => window.partcraft.part.params.vars.find((v) => v.name === 'width').expr);
  const tiles = () => page.$$eval('[data-version-tile]', (ts) => ts.map((t) => ({ ok: t.dataset.versionOk, name: t.querySelector('[data-version-name]')?.textContent, values: t.querySelector('[data-version-values]')?.textContent || '',
    size: t.querySelector('[data-version-size]')?.textContent || '', volume: t.querySelector('[data-version-volume]')?.textContent || '', mass: t.querySelector('[data-version-mass]')?.textContent || '',
    pic: !!t.querySelector('img') && t.querySelector('img').naturalWidth > 0, use: !!t.querySelector('[data-version-use]'), why: t.querySelector('[data-version-why]')?.textContent || '' })));
  const depth = () => pc(() => window.partcraft.undoDepth);
  const undo = async () => { await pc(() => document.activeElement?.blur()); await page.keyboard.press('Control+z'); await built(); await settle(); };
  const vs = (...w) => ({ versions: w.map((x, i) => ({ name: ['Slim', 'Wide', 'Widest'][i], values: { width: x } })) });

  // Settings › Assistants as the person left it (read + edit), then the page again so the control channel starts with it
  await page.evaluate(() => { try { localStorage.setItem('cadcraft.assistants.partcraft', JSON.stringify({ enabled: true, groups: ['read', 'edit'] })); } catch { /* none */ } });
  await page.reload({ waitUntil: 'networkidle' });
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(150); }
  await page.waitForFunction(() => window.partcraft && window.partcraft.part);
  console.log('\n== a block with width 40 and height 20');
  const json = await pc(() => {
    const { P, S } = window.partcraft;
    const part = P.newPart('Block');
    const a = S.newSketch(); const r = S.addRect(a, [0, 0], [30, 20]);
    const l0 = a.entities.find((e) => e.id === r.lines[0]);
    S.addConstraint(a, 'coincident', [l0.p1, 'O']);
    const c1 = S.addConstraint(a, 'distance', [r.lines[0]], 30);
    const c2 = S.addConstraint(a, 'distance', [r.lines[1]], 20);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: a });
    const e1 = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 40 });
    part.material = { name: 'Aluminum', density: 2.7 };
    part.params = { vars: [{ name: 'width', expr: '40' }, { name: 'height', expr: '20' }], links: [{ target: `${e1.id}.depth`, expr: 'width' }, { target: `${s1.id}.${c2.id ?? c2}`, expr: 'height' }] };
    return JSON.stringify(part);
  });
  await pc((t) => window.partcraft.openText(t, 'Block.partcraft.json'), json);
  await built(); await settle();
  const undo0 = await depth();

  console.log('\n== 1. three versions: a card with three tiles, the part unchanged');
  const r1 = await call('versions_propose', vs(40, 60, 80));
  ok(!r1.isError && r1.data.versions.length === 3 && r1.data.versions.every((v) => v.ok), 'versions_propose built three: ' + r1.text.slice(0, 300));
  await settle();
  const t1 = await tiles();
  ok(t1.length === 3 && t1.every((t) => t.ok === 'true' && t.pic && t.use && /Size/.test(t.size) && /Volume/.test(t.volume) && /Mass/.test(t.mass)), 'three tiles, each with a picture, size, volume, mass and a Use button: ' + JSON.stringify(t1[1]));
  ok(t1[1].values === 'width 60' && t1[0].values === 'Same values as the part.', 'only the values that differ are shown: ' + t1.map((t) => t.values).join(' | '));
  const vol = t1.map((t) => Number(/Volume ([\d.,]+)/.exec(t.volume)?.[1].replace(/,/g, '')));
  ok(vol[0] < vol[1] && vol[1] < vol[2] && Math.abs(vol[2] / vol[0] - 2) < 0.01, 'volumes differ as they should: ' + vol.join(', '));
  ok(await page.textContent('[data-versions-title]') === 'Versions offered by Helper', 'the card says who offered');
  ok((await width()) === '40' && (await depth()) === undo0, 'the part still has width 40 and no undo step was made');
  await shot('versions-1-tiles');
  await page.click('[data-version-pic="1"]');
  ok(await page.isVisible('[data-version-big="1"]'), 'a click on a tile gives a larger picture');
  await shot('versions-1-large');

  console.log('\n== 2. waiting; the second tile, Use this one');
  ok((await call('versions_picked')).data.state === 'waiting', 'versions_picked: waiting');
  await page.click('[data-version-use="1"]');
  await built(); await settle();
  ok((await width()) === '60' && (await depth()) === undo0 + 1, 'the part has width 60, one undo step');
  ok(!(await page.$('[data-versions]')), 'the card closed');
  const p2 = await call('versions_picked');
  ok(p2.data.state === 'picked' && p2.data.picked === 'Wide', 'versions_picked names the second version');
  await undo();
  ok((await width()) === '40', 'Undo brings back 40');

  console.log('\n== 3. a version that cannot build');
  const r3 = await call('versions_propose', { versions: [{ name: 'Fine', values: { width: 50 } }, { name: 'Broken', values: { width: -5 } }, { name: 'Big', values: { width: 70 } }] });
  await settle();
  const t3 = await tiles();
  ok(!r3.isError && t3.length === 3 && t3[1].ok === 'false' && !t3[1].use && t3[1].why.length > 10 && t3[0].use && t3[2].use, 'the broken tile is greyed with its reason and has no Use button: ' + t3[1].why);
  await shot('versions-3-failed');

  console.log('\n== 4. propose, then Close');
  await page.click('[data-versions-close]');
  await settle();
  const p4 = await call('versions_picked');
  ok(!(await page.$('[data-versions]')) && p4.data.state === 'closed' && p4.data.picked === null && (await width()) === '40' && (await depth()) === undo0, 'Close: part unchanged, none picked');

  console.log('\n== edited while open');
  await call('versions_propose', vs(40, 60));
  await settle();
  await pc(() => window.partcraft.commit('Edit width', () => { window.partcraft.part.params.vars.find((v) => v.name === 'width').expr = '45'; }));
  await built(); await page.waitForTimeout(900);
  const p6 = await call('versions_picked');
  ok(!(await page.$('[data-versions]')) && p6.data.state === 'closed' && /changed while/.test(p6.data.message), 'the card closes when the part is edited and versions_picked says so');
  await undo();

  console.log('\n== 5. refusals');
  const one = await call('versions_propose', { versions: [{ name: 'A', values: { width: 50 } }] });
  ok(one.isError && /at least two/.test(one.text), 'one version: ' + one.text.slice(0, 100));
  const five = await call('versions_propose', { versions: [1, 2, 3, 4, 5].map((n) => ({ name: 'V' + n, values: { width: n * 10 } })) });
  ok(five.isError, 'five versions refused: ' + five.text.slice(0, 100));
  const unk = await call('versions_propose', { versions: [{ name: 'A', values: { depth: 5 } }, { name: 'B', values: { width: 6 } }] });
  ok(unk.isError && /"depth"/.test(unk.text), 'an unknown parameter is refused, naming it: ' + unk.text.slice(0, 100));
  ok(!(await page.$('[data-versions]')) && (await width()) === '40', 'no card opened by a refusal');
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.join(' | ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const h = await startHarness(cliArgs());
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
