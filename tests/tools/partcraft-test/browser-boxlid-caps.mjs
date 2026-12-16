#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-boxlid-caps.mjs — 0.15 on /lab/partcraft: the pipe clamp's Wall strap style, and Box and lid's Screw-on and Bayonet caps with a
 * tether, through the menus and Properties. Closed bodies and thread overlap are measured on the page's own mesh.
 *   tools/gpu-remote/run.sh --session mw848 --lab -- tools/partcraft-test/browser-boxlid-caps.mjs
 */
// gpu-with: public_html/assets/apps/partcraft/dev
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness } from './browser-harness.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const h = await startHarness({ out: path.join(REPO, 'tmp/mw848/shots'), state: path.join(REPO, 'tmp/mw848/state.json'), exact: false });
const { page, ok, pc, built, shot } = h;
const near = (a, b, t) => Math.abs(a - b) <= t;
const settle = async () => { await built(); await page.waitForTimeout(250); await built(); };
/** The mesh's pieces (by shared vertex) and whether every edge is used once each way. */
const solid = () => page.evaluate(() => {
  const m = window.partcraft.regen.mesh; if (!m) return { pieces: 0, closed: false, stl: 0 };
  const I = m.indices, par = Array.from({ length: m.positions.length / 3 }, (_, i) => i);
  const find = (a) => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
  const use = new Map();
  for (let i = 0; i < I.length; i += 3) {
    par[find(I[i])] = find(I[i + 1]); par[find(I[i + 1])] = find(I[i + 2]);
    for (let k = 0; k < 3; k++) { const a = I[i + k], b = I[i + (k + 1) % 3], key = a < b ? a + ',' + b : b + ',' + a; const u = use.get(key) || [0, 0]; u[a < b ? 0 : 1]++; use.set(key, u); }
  }
  return { pieces: new Set(Array.from(I, find)).size, closed: [...use.values()].every(([x, y]) => x === 1 && y === 1), stl: I.length / 3, vol: window.partcraft.regen.stats.volume };
});
/** The box and the cap as built in the page, the cap turned back onto its neck: the volume they share. */
const overlap = () => page.evaluate(async () => {
  const base = '/assets/apps/partcraft/dev/';
  const C = await import(base + 'boxlid-caps.js');
  const { default: Module } = await import('/assets/vendor/manifold-3d/current/manifold.js');
  const M = await Module(); M.setup();
  const f = window.partcraft.part.features[0], R = f.length / 2;
  const hollow = M.Manifold.difference(M.Manifold.cylinder(f.height, R, R, 64), M.Manifold.cylinder(f.height, R - f.wall, R - f.wall, 64).translate([0, 0, f.floor]));
  const made = C.capSolids(M, (x) => x, f, hollow, { res: 64 });
  return made.box.intersect(made.lid.translate([0, 0, -(f.height + f.thick)]).rotate([180, 0, 0])).volume();
});
const bad = () => pc(() => [...window.partcraft.regen.results].filter(([, r]) => r.status !== 'ok').map(([, r]) => r.message || r.status).join('; '));
const feat = () => pc(() => JSON.parse(JSON.stringify(window.partcraft.part.features[0])));
const newPart = () => pc(() => window.partcraft.openText(JSON.stringify({ format: 'partcraft', version: 2, name: 'Part1', units: 'mm', resolution: 64, seq: 1, rollback: null, features: [] }), 'Part1.partcraft.json'));
const setField = async (key, v) => { const i = page.locator(`input[data-param-key="${key}"]`).first(); await i.fill(String(v)); await i.press('Enter'); await settle(); };
const select = async (value, v) => { await page.locator('[data-props] select', { has: page.locator(`option[value="${value}"]`) }).first().selectOption(v); await settle(); };
const tick = async (label) => { await page.locator('[data-props] label', { hasText: label }).first().locator('input').click(); await settle(); };
const props = () => page.textContent('[data-props]');
const look = async (name, view = 'iso') => { await pc((v) => { window.partcraft.view.view(v); window.partcraft.view.fit(); }, view); await page.waitForTimeout(300); await shot(name); };

try {
  console.log('\n== 1. Wall strap, pipe 25');
  await newPart(); await settle();
  await page.click('.pc-tools [data-features-menu] summary'); await page.click('.pc-tools [data-cmd="hardware-clamp"]'); await settle();
  const H = (await feat()).id;
  await select('strap', 'strap');
  await setField(H + '.pipe', 25);
  let f = await feat(), s = await solid();
  ok(f.clampStyle === 'strap' && s.pieces === 1 && s.closed && !(await bad()), 'Style Wall strap, pipe 25: one closed body ' + s.stl + ' triangles ' + await bad());
  ok(/Inside 25\.3 mm across, 53\.3 mm from end to end/.test(await props()), 'panel: ' + ((await props()).match(/Inside[^.]*\.[0-9]?[^.]*\./) || [''])[0]);
  await look('1-strap', 'top');
  const v0 = s.vol;
  await tick('Counterbore the screw heads'); s = await solid();
  ok((await feat()).cbore === true && s.closed && s.pieces === 1 && s.vol < v0 - 30, `counterbore: stepped holes, volume ${v0.toFixed(1)} -> ${s.vol.toFixed(1)}`);
  ok(/Counterbore 8\.4 mm across/.test(await props()), 'panel states the counterbore');
  await look('1-strap-cbore');
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }).catch(() => null), pc(async () => { const E = await import('/assets/apps/partcraft/dev/export.js'); const b = E.stlBinary(window.partcraft.regen.mesh, 'strap'); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([b])); a.download = 'strap.stl'; a.click(); return b.byteLength; })]);
  ok(!!dl, 'STL of the strap written');
  await setField(H + '.earLen', 4);
  ok(/ears are too short/.test(await bad()), 'ear length 4 refused in words: ' + await bad());
  await setField(H + '.earLen', 14);
  const saved = await pc(async () => (await import('/assets/apps/partcraft/dev/part.js')).toJSON(window.partcraft.part));
  s = await solid();
  await newPart(); await settle(); await pc((t) => window.partcraft.openText(t, 'strap.partcraft.json'), saved); await settle();
  ok(!(await bad()) && near((await solid()).vol, s.vol, 0.01) && (await feat()).clampStyle === 'strap', 'save and open again: the same strap');

  const make = async () => {
    await newPart(); await settle();
    await page.click('.pc-tools [data-features-menu] summary'); await page.click('.pc-tools [data-cmd="boxlid-sizes"]'); await settle();
    const id = (await feat()).id;
    await setField(id + '.length', 50); await setField(id + '.width', 50); await setField(id + '.radius', 25);
    return id;
  };
  console.log('\n== 2. Screw-on cap');
  let B = await make();
  await select('screwcap', 'screwcap');
  s = await solid();
  ok(s.pieces === 2 && s.closed && !(await bad()), 'box and cap: two closed bodies ' + await bad());
  ok(/0\.2 mm between the threads/.test(await props()), 'panel states the gap');
  let o = await overlap();
  ok(o < 1e-6, 'seated cap and neck share no volume: ' + o);
  await look('2-screwcap');
  const section = async () => { await page.click('.pc-tools details:has([data-cmd="view-section"]) > summary'); await page.click('.pc-tools [data-cmd="view-section"]'); await page.waitForTimeout(700); };
  await pc(() => window.partcraft.view.view('front'));
  await section();
  ok(await pc(() => window.partcraft.tool === 'section'), 'section view on');
  await look('2-screwcap-section', 'front');
  await look('2-screwcap-section-iso', 'iso');
  await section();
  console.log('\n== 3. Bayonet');
  await select('bayonet', 'bayonet');
  await setField(B + '.clearance', 0.3);
  s = await solid();
  ok((await feat()).style === 'bayonet' && (await feat()).pitch === undefined && s.pieces === 2 && s.closed && !(await bad()), 'bayonet: two closed bodies ' + await bad());
  ok(/0\.3 mm round each lug/.test(await props()), 'the typed clearance 0.3 is stated');
  o = await overlap(); ok(o < 1e-6, 'seated: no shared volume: ' + o);
  await look('3-bayonet');
  const badge = page.locator('button', { hasText: /^\s*1\s*$/ }).first();
  if (await badge.count()) { await badge.click(); await page.waitForTimeout(500); await shot('3-bayonet-badge'); await badge.click().catch(() => {}); await page.keyboard.press('Escape'); }
  await select('3', '3'); ok(!(await bad()) && (await solid()).closed, 'three lugs build');

  console.log('\n== 4. Tether');
  for (const style of ['bayonet', 'screwcap']) {
    await select(style, style);
    await tick('Tether:'); if (!(await feat()).tether) await tick('Tether:');
    s = await solid(); o = await overlap();
    ok((await feat()).tether === true && s.pieces === 2 && s.closed && o < 1e-6 && !(await bad()), style + ' with tether: box, and cap with strip and ring, closed; overlap ' + o + ' ' + await bad());
    ok(/Strip [0-9]+ mm \(at least/.test(await props()), 'panel states the strip and ring');
    await look('4-tether-' + style, 'top');
  }
  const before = await solid();
  const txt = await pc(async () => (await import('/assets/apps/partcraft/dev/part.js')).toJSON(window.partcraft.part));
  await newPart(); await settle(); await pc((t) => window.partcraft.openText(t, 'box.partcraft.json'), txt); await settle();
  ok(!(await bad()) && near((await solid()).vol, before.vol, 0.01) && (await feat()).tether === true, 'save and reload: the same pieces');
  await page.locator('.pc-tree').getByText('BoxLid1').first().click(); await settle();
  await setField(B + '.height', 40);
  s = await solid();
  ok(!(await bad()) && s.pieces === 2 && s.closed && s.vol > before.vol + 500, `height 40: rebuilds, ${before.vol.toFixed(0)} -> ${s.vol.toFixed(0)} mm3`);
  await setField(B + '.tetherLen', 5);
  ok(/too short to take the cap off/.test(await bad()), 'a 5 mm strip is refused: ' + await bad());
  console.log('  warnings badge: ' + await page.evaluate(() => { const b = [...document.querySelectorAll('header button, button')].find((x) => /warning|problem|notice/i.test(x.title || x.getAttribute('aria-label') || '') && /\d/.test(x.textContent)); return b ? (b.title || b.getAttribute('aria-label')) + ' ' + b.textContent.trim() : 'none'; }));
  const real = h.problems.filter((q) => !/status of 429/.test(q));
  ok(!real.length, 'no console or page errors: ' + real.join(' | '));
} catch (e) { await h.failed(e); }
await h.finish();
