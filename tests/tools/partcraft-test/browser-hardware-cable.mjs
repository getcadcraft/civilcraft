#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-hardware-cable.mjs — 0.15 MW.650 on /lab/partcraft (the mesh kernel): Printed hardware > Cable channel (20 x 15, run 600 on a 250 bed: three pieces and
 * three lids; sections through the tongue and the socket; corner, tee; lid strain red past a typed allowed strain) and Cable chain (15 x 10, 12 links joined with a
 * gap; the rolling view's slider; clearance 0.05 refused). Save, reload, STL export holds every piece.
 *   tools/gpu-remote/run.sh --session mw650 --lab -- tools/partcraft-test/browser-hardware-cable.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE, machine } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(REPO, 'tmp/mw650');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try {
  localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-workspace', 'standard'); localStorage.setItem('cc-autofocus', 'off'); localStorage.removeItem('partcraft.exactKernel');
  const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.off = { ...(p.off || {}), print3d: 'user' }; localStorage.setItem(k, JSON.stringify(p));
} catch { /* no storage */ } });
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const pc = (fn, a) => page.evaluate(fn, a);
const built = () => pc(() => window.partcraft.built());
const settle = async () => { await built(); await page.waitForTimeout(300); await built(); };
const shot = async (n) => { await page.waitForTimeout(250); await page.screenshot({ path: path.join(OUT, n + '.png') }); };
const open = async () => { await page.goto(BASE + '/lab/partcraft', { waitUntil: 'networkidle' }); await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 }); await built(); };
const noRecover = async () => { await page.waitForTimeout(700); await pc(() => document.querySelector('dialog[data-autosave-dialog]')?.close()); };
const openText = async (s) => { await pc((x) => window.partcraft.openText(x, 'Part1.partcraft.json'), s); await settle(); await noRecover(); };
const empty = JSON.stringify({ format: 'partcraft', version: 2, name: 'Part1', units: 'mm', resolution: 64, seq: 1, rollback: null, features: [] });
/** The connected pieces of the built mesh (mm): box of each. World y is up. */
const pieces = () => pc(() => {
  const m = window.partcraft.regen.mesh; if (!m) return [];
  const I = m.indices, P = m.positions, par = Array.from({ length: P.length / 3 }, (_, i) => i);
  const find = (a) => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
  for (let i = 0; i < I.length; i += 3) { par[find(I[i])] = find(I[i + 1]); par[find(I[i + 1])] = find(I[i + 2]); }
  const g = new Map();
  for (const v of I) { const r = find(v); if (!g.has(r)) g.set(r, { lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9] }); const c = g.get(r); for (let k = 0; k < 3; k++) { c.lo[k] = Math.min(c.lo[k], P[v * 3 + k]); c.hi[k] = Math.max(c.hi[k], P[v * 3 + k]); } }
  return [...g.values()].map((c) => ({ ...c, size: c.hi.map((h, k) => h - c.lo[k]) }));
});
const result = () => pc(() => { const f = window.partcraft.part.features.at(-1), r = window.partcraft.regen.results.get(f.id); return { f: JSON.parse(JSON.stringify(f)), status: r?.status, message: r?.message || r?.warning || '' }; });
const field = async (k, v) => { const i = page.locator(`[data-props] input[data-param-key$=".${k}"]`).first(); await i.fill(String(v)); await i.press('Enter'); await settle(); };
const selectBy = async (value, v) => { await page.locator('[data-props] select', { has: page.locator(`option[value="${value}"]`) }).first().selectOption(v); await settle(); };
const note = (attr) => pc((a) => { const n = document.querySelector(`[data-props] [${a}]`); return n ? { ...n.dataset, cls: n.className, color: getComputedStyle(n).color, text: n.textContent.trim() } : null; }, attr);
// the menu's own buttons, pressed where they are (the signed-in account may show the ribbon layout, which folds the classic toolbar away)
const cmd = async (c) => { await pc((c) => document.querySelector(`.pc-tools [data-cmd="${c}"]`).click(), c); await settle(); };
/** A section across x (the Right plane) at `c`. */
const section = async (c, name) => {
  if (!(await page.locator('[data-section]').count())) { await page.locator('canvas').first().hover(); await page.keyboard.press('x'); await page.waitForTimeout(400); }
  await page.selectOption('[data-section-plane]', 'right'); await page.waitForTimeout(200);
  await page.locator('[data-section-slider]').evaluate((e, v) => { e.value = String(v); e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); }, c);
  await page.waitForTimeout(400); await shot(name);
};

try {
  await open(); await noRecover();
  await pc(() => document.querySelector('[data-welcome] [data-close], .pc-welcome button[aria-label]')?.click());
  console.log('  ' + await machine(page));
  await openText(empty);
  console.log('\n== cable channel');
  const items = await page.$$eval('.pc-tools [data-features-menu] [data-cmd^="hardware-cable"]', (b) => b.map((x) => x.textContent.trim()));
  ok(items.includes('Cable channel') && items.includes('Cable chain'), 'the menu lists: ' + items.join(', '));
  await cmd('hardware-cablechannel');
  let r = await result(), list = await pieces();
  ok(r.f.kind === 'cablechannel' && r.status === 'ok' && r.f.width === 20 && r.f.height === 15 && r.f.run === 600 && r.f.bed === 250, `channel added: 20 x 15, run 600, bed 250 (${r.status} ${r.message})`);
  const longs = list.filter((p) => Math.abs(p.size[0] - 206) < 1e-2), lids = list.filter((p) => Math.abs(p.size[0] - 200) < 1e-2);
  ok(list.length === 6 && longs.length === 3 && lids.length === 3, `three pieces (200 + 6 tongue) and three lids: ${list.map((p) => p.size[0].toFixed(1)).join(', ')}`);
  const bases = await page.$$eval('[data-props] select option', (o) => o.map((x) => x.textContent.trim()));
  ok(bases.includes('Screw holes') && !bases.includes('Screw tab'), 'the Base choice of the channel reads Screw holes');
  let n = await note('data-channel-pieces');
  ok(n?.channelPieces === '3', 'panel: ' + n?.text);
  await pc(() => window.partcraft.view.fit()); await shot('1-channel');
  await section(103, '2-section-tongue'); await section(-97, '3-section-socket');
  await page.keyboard.press('x'); await page.waitForTimeout(300);
  n = await note('data-lid-strain');
  ok(n && n.lidOver === '0', 'lid strain shown: ' + n?.text);
  await field('allow', 1);
  n = await note('data-lid-strain'); r = await result();
  ok(n?.lidOver === '1' && n.cls.includes('is-bad') && n.color !== 'rgb(52, 64, 78)', `past 1 %: ${n?.text} [${n?.color}]`);
  ok(/allowed 1 %/.test(r.message), 'the history warns: ' + r.message);
  await n && await page.locator('[data-props] [data-lid-strain]').scrollIntoViewIfNeeded(); await shot('4-strain-red');
  await field('allow', 0);
  ok(!(await page.textContent('[data-props]')).includes('Check a hinge'), 'no hinge read-out under the channel');

  console.log('\n== two pieces butted');
  await openText(await pc(async () => {
    const P = await import('/assets/apps/partcraft/dev/part.js'), part = P.newPart('Butt');
    for (const x of [0, 120.2]) P.addFeature(part, 'hardware', { kind: 'cablechannel', run: 120, lid: false, at: [x, 0] });
    return P.toJSON(part);
  }));
  list = await pieces();
  const xs = list.map((p) => [p.lo[0], p.hi[0]]).sort((a, b) => a[0] - b[0]);
  ok(list.length === 2 && Math.abs(xs[0][1] - 66) < 1e-3 && Math.abs(xs[1][0] - 60.2) < 1e-3, `butted at x = 60 (0.2 apart so they stay two solids), the tongue reaching 6 mm into the next: ${JSON.stringify(xs.map((v) => v.map((n) => +n.toFixed(2))))}`);
  await section(63, '4b-section-butt');
  await page.locator('[data-section-plane]').evaluate((e) => e.blur());
  await pc(() => { window.partcraft.view.standard?.('right'); }); await pc(() => window.partcraft.view.lookAlong(new window.partcraft.host.THREE.Vector3(1, 0, 0))); await pc(() => window.partcraft.view.fit()); await shot('4c-section-butt-right');
  // the fit by eye: a lengthwise section down the middle of the floor, zoomed on the joint (the tongue under the socket's ceiling)
  await page.selectOption('[data-section-plane]', 'front'); await page.waitForTimeout(200);
  await page.locator('[data-section-slider]').evaluate((e) => { e.value = '0'; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); });
  await pc(() => {
    const v = window.partcraft.view, V = window.partcraft.host.THREE.Vector3; v.lookAlong(new V(0, 0, 1));
    const cam = v.camera, T = v.controls.target, d = new V(63, 1.6, 0).sub(T);
    cam.position.add(d); T.add(d); cam.zoom = 45 * (cam.top - cam.bottom) / document.querySelector('canvas').clientHeight; cam.updateProjectionMatrix(); v.controls.update(); v.render();
  });
  await page.waitForTimeout(500); await shot('4d-section-joint-zoom');
  await page.keyboard.press('x'); await page.waitForTimeout(300);
  await openText(empty); await cmd('hardware-cablechannel');

  console.log('\n== corner and tee');
  for (const kind of ['corner', 'tee']) {
    await selectBy('corner', kind); r = await result(); list = await pieces();
    ok(r.f.fitting === kind && r.status === 'ok' && list.length === 2, `${kind}: piece and lid, ${list.map((p) => p.size[0].toFixed(1) + ' x ' + p.size[2].toFixed(1)).join(' and ')} (${r.status} ${r.message})`);
    await pc(() => window.partcraft.view.fit()); await shot('5-' + kind);
  }
  await selectBy('straight', 'straight');

  console.log('\n== cable chain');
  await openText(empty);
  await cmd('hardware-cablechain');
  r = await result(); list = await pieces();
  ok(r.f.kind === 'cablechain' && r.status === 'ok' && r.f.width === 15 && r.f.height === 10 && r.f.links === 12 && list.length === 12, `chain 15 x 10, 12 links: ${list.length} solids (${r.status} ${r.message})`);
  n = await note('data-chain-gap');
  ok(Number(n?.chainGap) === 0.3, 'panel: ' + n?.text);
  await pc(() => window.partcraft.view.fit()); await shot('6-chain');
  const slider = page.locator('[data-props] [data-chain-roll]');
  await slider.scrollIntoViewIfNeeded();
  const end = () => pc(() => document.querySelector('[data-chain-view]').dataset.chainEnd);
  const box = await slider.boundingBox();
  await page.mouse.click(box.x + 3, box.y + box.height / 2); const a = await end(); await shot('7-roll-start');
  await page.mouse.move(box.x + 3, box.y + box.height / 2); await page.mouse.down(); await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 8 }); const b = await end(); await shot('8-roll-middle');
  await page.mouse.move(box.x + box.width - 1, box.y + box.height / 2, { steps: 8 }); await page.mouse.up(); const c = await end(); await shot('9-roll-end');
  ok(a !== b && b !== c && Math.abs(Number(a.split(',')[2]) - 180) < 0.01 && Math.abs(Number(c.split(',')[2])) < 3, `dragging rolls the bend (end x, y, °): ${a} | ${b} | ${c}`);
  ok(!(await page.textContent('[data-props]')).includes('Check a hinge'), 'no hinge read-out under the chain');
  await field('clearance', 0.05);
  r = await result();
  ok(r.status === 'error' && /twice the layer height/.test(r.message), 'clearance 0.05 refused: ' + r.message);
  await shot('10-refused');
  await field('clearance', 0.3);

  console.log('\n== save, reload, STL');
  await openText(empty);
  await cmd('hardware-cablechannel');
  await cmd('hardware-cablechain');
  const at = page.locator('[data-props] input').filter({ hasNot: page.locator('[type=range]') });
  await pc(() => {}); void at;
  // move the chain clear of the channel with its At v
  const saved0 = await pc(async () => { const P = await import('/assets/apps/partcraft/dev/part.js'); const part = window.partcraft.part; part.features.at(-1).at = [0, 140]; return P.toJSON(part); });
  await openText(saved0);
  const before = (await pieces()).length;
  ok(before === 18 && JSON.parse(saved0).version === 63, `channel and chain in one part: ${before} solids, file version ${JSON.parse(saved0).version}`);
  await open(); await noRecover(); await openText(saved0);
  const kinds = await pc(() => window.partcraft.part.features.map((f) => f.kind));
  ok((await pieces()).length === 18 && kinds.join() === 'cablechannel,cablechain', 'after a reload: ' + kinds.join(', ') + ', 18 solids');
  await pc(() => window.partcraft.view.fit()); await shot('11-reload');
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), (async () => {
    await pc(() => window.partcraft.run ? window.partcraft.run('export-stl') : null);
    const b = page.locator('[data-cmd="export-stl"]').first();
    if (await b.count()) await b.evaluate((e) => e.click());
  })()]);
  const file = path.join(OUT, 'cable.stl'); await dl.saveAs(file);
  const buf = fs.readFileSync(file), count = buf.readUInt32LE(80);
  const key = new Map(), par = [];
  const find = (x) => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
  const id = (o) => { const k = [0, 4, 8].map((d) => buf.readFloatLE(o + d).toFixed(4)).join(); if (!key.has(k)) { key.set(k, par.length); par.push(par.length); } return key.get(k); };
  for (let i = 0; i < count; i++) { const o = 84 + i * 50 + 12, v = [id(o), id(o + 12), id(o + 24)]; par[find(v[0])] = find(v[1]); par[find(v[1])] = find(v[2]); }
  const shells = new Set(par.map((_, i) => find(i))).size;
  ok(shells === 18, `STL: ${count} triangles in ${shells} separate pieces`);
  const busy = problems.filter((m) => /status of 429/.test(m)).length, errs = problems.filter((m) => !/status of 429/.test(m));
  ok(errs.length === 0, `no console errors (${busy} requests answered 429 left out) ` + errs.slice(0, 5).join(' | '));
} catch (e) {
  fail++; console.log('  FAIL ' + (e.stack || e)); console.log('  ' + problems.join('\n  ')); await shot('zz-failure');
}
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
