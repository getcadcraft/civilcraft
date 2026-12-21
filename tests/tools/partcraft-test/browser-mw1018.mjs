#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw1018.mjs — MW.1018 on /lab/partcraft: Pipe clamp, style Band with tabs; Box and lid, lid Slides on over the box.
 *   tools/gpu-remote/run.sh --session mw1018pc --lab --timeout 600 -- tools/partcraft-test/browser-mw1018.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE, machine } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(REPO, 'tmp/mw1018pc/shots'); fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' — ' + d : '')); } };
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-autofocus', 'off'); localStorage.removeItem('partcraft.exactKernel'); const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.off = { ...(p.off || {}), print3d: 'user' }; if (p.on) delete p.on.print3d; localStorage.setItem(k, JSON.stringify(p)); } catch { /* no storage */ } });
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const pc = (fn, a) => page.evaluate(fn, a);
const built = () => page.evaluate(() => window.partcraft.built());
const settle = async () => { await built(); await page.waitForTimeout(250); await built(); };
const near = (a, b, t) => Math.abs(a - b) <= t;
const shot = async (n) => { await page.waitForTimeout(300); await page.screenshot({ path: path.join(OUT, n + '.png') }); };
const pieces = () => pc(() => {
  const m = window.partcraft.regen.mesh; if (!m) return [];
  const I = m.indices, Pp = m.positions, par = Array.from({ length: Pp.length / 3 }, (_, i) => i);
  const find = (a) => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
  for (let i = 0; i < I.length; i += 3) { par[find(I[i])] = find(I[i + 1]); par[find(I[i + 1])] = find(I[i + 2]); }
  const g = new Map();
  for (let i = 0; i < I.length; i += 3) {
    const r = find(I[i]); if (!g.has(r)) g.set(r, { vol: 0, lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9], rmin: 1e9, rmax: 0, ys: [] });
    const c = g.get(r), a = [...Pp.slice(I[i] * 3, I[i] * 3 + 3)], b = [...Pp.slice(I[i + 1] * 3, I[i + 1] * 3 + 3)], d = [...Pp.slice(I[i + 2] * 3, I[i + 2] * 3 + 3)];
    c.vol += (a[0] * (b[1] * d[2] - b[2] * d[1]) - a[1] * (b[0] * d[2] - b[2] * d[0]) + a[2] * (b[0] * d[1] - b[1] * d[0])) / 6;
    for (const p of [a, b, d]) { for (let k = 0; k < 3; k++) { c.lo[k] = Math.min(c.lo[k], p[k]); c.hi[k] = Math.max(c.hi[k], p[k]); } if (p[0] < -1) { const rr = Math.hypot(p[0], p[2]); c.rmin = Math.min(c.rmin, rr); c.rmax = Math.max(c.rmax, rr); } }
  }
  for (const c of g.values()) for (const v of Pp.keys()) { if (v % 3) continue; if (Math.abs(Pp[v] - c.hi[0]) < 1e-3) c.ys.push(+Math.abs(Pp[v + 2]).toFixed(3)); }
  return [...g.values()].filter((q) => Math.abs(q.vol) > 1e-3).sort((x, y) => x.lo[0] - y.lo[0]);
});
const bad = () => pc(() => [...window.partcraft.regen.results].filter(([, r]) => r.status !== 'ok').map(([, r]) => r.message || r.status));
const feat = () => pc(() => JSON.parse(JSON.stringify(window.partcraft.part.features.at(-1))));
const setField = async (k, v) => { const id = (await feat()).id; const i = page.locator(`input[data-param-key="${id}.${k}"]`).first(); await i.fill(String(v)); await i.press('Enter'); await settle(); };
const has = async (k) => (await page.locator(`input[data-param-key="${(await feat()).id}.${k}"]`).count()) > 0;
const selectBy = async (value, v) => { await page.locator('[data-props] select', { has: page.locator(`option[value="${value}"]`) }).first().selectOption(v); await settle(); };
const panel = () => page.textContent('[data-props]');
const cmd = async (c) => { await page.click('.pc-tools [data-features-menu] summary'); await page.click(`.pc-tools [data-cmd="${c}"]`); await settle(); };
const newPart = () => pc(() => window.partcraft.openText(JSON.stringify({ format: 'partcraft', version: 2, name: 'Part1', units: 'mm', resolution: 64, seq: 1, rollback: null, features: [] }), 'Part1.partcraft.json'));
const save = () => pc(async () => (await import('/assets/apps/partcraft/dev/part.js')).toJSON(window.partcraft.part));
const noRecover = async () => { await page.waitForTimeout(600); await pc(() => document.querySelector('dialog[data-autosave-dialog]')?.close()); };

try {
  await page.goto(BASE + '/lab/partcraft?workspace=standard', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 });
  await built(); await newPart(); await settle(); await noRecover();
  console.log('== band with tabs');
  await page.click('.pc-tools [data-features-menu] summary');
  const cmds = await page.$$eval('.pc-tools [data-features-menu] [data-cmd^="hardware"]', (b) => b.map((x) => x.dataset.cmd));
  await page.click('.pc-tools [data-features-menu] summary');
  const clampCmd = cmds.find((c) => /clamp/.test(c));
  ok(!!clampCmd, 'Printed hardware has the pipe clamp command: ' + clampCmd);
  await cmd(clampCmd);
  await selectBy('pclip', 'pclip');
  for (const [k, v] of [['pipe', 20], ['play', 0.4], ['thick', 2], ['width', 12], ['earLen', 14], ['gap', 1.5]]) await setField(k, v);
  let p = await pieces(), f = await feat();
  ok(f.clampStyle === 'pclip' && f.screw === 'M4' && (f.screws || 1) === 1 && (await bad()).length === 0 && p.length === 1, 'Style Band with tabs, M4: one body ' + (await bad()).join());
  ok(near(2 * p[0].rmin, 20.4, 0.01) && near(2 * p[0].rmax, 24.4, 0.01), `inside ${(2 * p[0].rmin).toFixed(3)}, outside ${(2 * p[0].rmax).toFixed(3)} measured on the model`);
  ok(Math.min(...p[0].ys) === 0.75 && Math.max(...p[0].ys) === 2.75, 'tab ends: inner faces 1.5 apart, tabs 2 thick');
  const vol = await pc(() => window.partcraft.regen.stats.volume);
  ok(/Inside 20\.4 mm across, band 2 mm thick, tabs 14 mm long; screw holes 4\.5 mm\./.test(await panel()), 'facts line');
  ok(/Band thickness/.test(await panel()) && /Tab length/.test(await panel()) && !(await has('wall')) && !(await has('cboreD')) && !(await page.locator('[data-props] option[value="2"]').filter({ hasText: /halves/i }).count()), 'its own fields; no wall, counterbore or halves; volume ' + vol.toFixed(1));
  await shot('1-band');
  await setField('earLen', 6);
  ok(/at least 8\.5 mm/.test((await bad()).join()), 'tabs 6: ' + (await bad()).join());
  await setField('earLen', 14);
  const saved = await save();
  ok(JSON.parse(saved).features[0].clampStyle === 'pclip', 'saved as file version ' + JSON.parse(saved).version);
  await newPart(); await settle(); await pc((t) => window.partcraft.openText(t, 'x.partcraft.json'), saved); await settle(); await noRecover();
  await pc(() => window.partcraft.select?.(window.partcraft.part.features[0].id));
  if (!(await has('pipe'))) await page.click('[data-tree] >> text=/clamp|Hardware/i');
  await settle();
  await setField('pipe', 25);
  p = await pieces();
  ok((await bad()).length === 0 && near(2 * p[0].rmin, 25.4, 0.01), 'reopened, pipe 25: rebuilt, inside ' + (2 * p[0].rmin).toFixed(3));
  await pc(() => document.activeElement?.blur()); await page.keyboard.press('Control+z'); await settle();
  ok((await feat()).pipe === 20, 'Undo: pipe ' + (await feat()).pipe);
  await setField('width', 16);   // the ring's own least width for an M4 nut is 13.2
  await selectBy('pclip', 'ring');
  f = await feat();
  ok(f.clampStyle === undefined && f.earLen === undefined && (await has('wall')) && (await has('clearance')) && (await bad()).length === 0, 'back to Ring clamp: its fields back', JSON.stringify([f.clampStyle, f.earLen, await has('wall'), await has('clearance'), await bad(), (await panel()).slice(0, 300)]));

  console.log('== lid that slides on over the box');
  await newPart(); await settle();
  await cmd('boxlid-sizes');
  await selectBy('slideover', 'slideover');
  await setField('wall', 2.4);
  p = await pieces(); f = await feat();
  ok(f.style === 'slideover' && f.radius === 0 && f.groove === undefined && f.clearance === 0.2 && (await bad()).length === 0 && p.length === 2, 'two bodies ' + (await bad()).join());
  ok(near(p[1].hi[0] - p[1].lo[0], 81.4, 1e-3) && near(p[1].hi[2] - p[1].lo[2], 52.8, 1e-3), `lid ${(p[1].hi[0] - p[1].lo[0]).toFixed(3)} x ${(p[1].hi[2] - p[1].lo[2]).toFixed(3)} (80 x 50 plus the skirts)`);
  const txt = await panel();
  ok(/Rails 0\.8 mm deep in outside grooves 1 mm deep, 0\.2 mm of play\. The lid slides 77\.4 mm/.test(txt), 'facts: ' + (txt.match(/Rails[^.]*\.[^.]*\.[^.]*/) || [''])[0]);
  ok((await has('groove')) && (await has('skirtWall')) && !(await has('depth')), 'groove and skirt wall listed, no step depth');
  await shot('2-slideover');
  await setField('wall', 1.5);
  ok(/at most 0\.7 mm/.test((await bad()).join()), 'wall 1.5: ' + (await bad()).join());
  await setField('wall', 2.4); await setField('radius', 5);
  ok(/square corners only/.test((await bad()).join()), 'radius 5: ' + (await bad()).join());
  await setField('radius', 0);
  const s2 = await save();
  await newPart(); await settle(); await pc((t) => window.partcraft.openText(t, 'y.partcraft.json'), s2); await settle(); await noRecover();
  ok((await pieces()).length === 2 && (await feat()).style === 'slideover' && (await bad()).length === 0, 'saved (version ' + JSON.parse(s2).version + ') and reopened');
  await shot('3-reopened');
  ok(!problems.length, 'no console errors: ' + problems.join(' | '));
} catch (e) { fail++; console.log('  FAIL ' + (e.stack || e)); console.log(problems.join('\n')); await shot('zz').catch(() => {}); }
console.log('machine: ' + await machine(await browser.newPage()));
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
