#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-spring.mjs — MW.677 (Printed spring) on the page as it ships: https://getcadcraft.com/lab/partcraft. The More menu command; the four forms from
 * their starting sizes with the print check; typed turns; the strip and gap warnings; a refusal in words; save, reload, open; released PartCraft refuses.
 *   tools/gpu-remote/run.sh --session mw677 --lab --with public_html/assets/apps/partcraft/dev -- tools/partcraft-test/browser-spring.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE, machine } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(REPO, 'tmp/mw677/shots'); fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b, t) => Math.abs(a - b) <= t;
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-autofocus', 'off'); localStorage.removeItem('partcraft.exactKernel'); const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.off = { ...(p.off || {}), print3d: 'user' }; if (p.on) delete p.on.print3d; localStorage.setItem(k, JSON.stringify(p)); } catch { /* no storage */ } });
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('response', (r) => { if (r.status() >= 400) console.log('  http ' + r.status() + ' ' + r.url().slice(0, 160)); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
page.on('dialog', (d) => d.accept());
const pc = (fn, a) => page.evaluate(fn, a);
const built = () => pc(() => window.partcraft.built());
const settle = async () => { await built(); await page.waitForTimeout(300); await built(); };
const shot = async (n) => { await page.waitForTimeout(200); await page.screenshot({ path: path.join(OUT, n + '.png') }); };
const goto = async () => { await page.goto(BASE + '/lab/partcraft', { waitUntil: 'networkidle' }); await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 }); await built(); await noRecover(); };
const noRecover = () => pc(() => { for (const b of document.querySelectorAll('button')) if (/^not now$/i.test(b.textContent.trim())) b.click(); });
const open = async (text, name) => { await pc((a) => window.partcraft.openText(a.text, a.name), { text, name }); await settle(); };
const empty = () => open(JSON.stringify({ format: 'partcraft', version: 2, name: 'Part1', units: 'mm', resolution: 64, seq: 1, rollback: null, features: [] }), 'Part1.partcraft.json');
const feats = () => pc(() => JSON.parse(JSON.stringify(window.partcraft.part.features)));
const last = async () => (await feats()).at(-1);
const bad = () => pc(() => [...window.partcraft.regen.results].filter(([, r]) => r.status !== 'ok').map(([, r]) => r.message || r.status));
const volume = () => pc(() => window.partcraft.regen.stats.volume);
const view = async (k) => { await pc((n) => window.partcraft.view.view(n), { f: 'front', t: 'top', r: 'right', b: 'back', i: 'iso' }[k]); await page.waitForTimeout(900); };
const toPage = (w) => pc((w) => { const v = window.partcraft.view, r = v.canvas.getBoundingClientRect(), p = new v.camera.position.constructor(...w).project(v.camera); return [r.left + (p.x + 1) / 2 * r.width, r.top + (1 - p.y) / 2 * r.height]; }, w);
const click = async (w) => { const [x, y] = await toPage(w); await page.mouse.click(x, y); await page.waitForTimeout(300); return pc(() => { const p = window.partcraft.pick; return p ? { kind: p.kind, point: p.point, normal: p.normal } : null; }); };
const cmd = async (c) => { await page.click('.pc-tools [data-features-menu] summary'); await page.click(`.pc-tools [data-cmd="${c}"]`); await settle(); };
const setField = async (id, k, v) => { const i = page.locator(`input[data-param-key="${id}.${k}"]`).first(); await i.fill(String(v)); await i.press('Enter'); await settle(); };
const selectBy = async (value, v) => { await page.locator('[data-props] select', { has: page.locator(`option[value="${value}"]`) }).first().selectOption(v); await settle(); };
const note = (attr) => pc((a) => { const n = document.querySelector(`[data-props] [data-${a}]`); return n ? { ...n.dataset, text: n.textContent.trim() } : null; }, attr);
const panel = () => pc(() => document.querySelector('[data-props]').textContent.replace(/\s+/g, ' '));
/** Connected pieces of a triangle soup (binary STL bytes). */
const stlShells = () => pc(async () => {
  const E = await import('/assets/apps/partcraft/dev/export.js'), buf = E.stlBinary(window.partcraft.regen.mesh, 'x');
  const dv = new DataView(buf.buffer ?? buf, buf.byteOffset ?? 0), n = dv.getUint32(80, true), par = new Map();
  const find = (a) => { while (par.get(a) !== a) { par.set(a, par.get(par.get(a))); a = par.get(a); } return a; };
  for (let t = 0; t < n; t++) {
    const ks = [0, 1, 2].map((v) => [0, 1, 2].map((c) => dv.getFloat32(84 + t * 50 + 12 + v * 12 + c * 4, true).toFixed(4)).join());
    for (const k of ks) if (!par.has(k)) par.set(k, k);
    par.set(find(ks[0]), find(ks[1])); par.set(find(ks[1]), find(ks[2]));
  }
  return { triangles: n, shells: new Set([...par.keys()].map(find)).size };
});
const save = async () => { const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), page.keyboard.press('Control+s')]); return fs.readFileSync(await dl.path(), 'utf8'); };

try {
  await goto();
  console.log('\n== 1: spiral from the More menu');
  await empty();
  await cmd('hardware-spring');
  let f = await last();
  ok(f && f.kind === 'spring' && f.spForm === 'spiral' && f.spTurns === 4 && f.spStrip === 1.2 && f.thick === 3 && f.op === 'new', 'a spiral of 4 turns, 1.2 strip, 3 thick: ' + f?.name);
  ok((await bad()).length === 0, 'it builds: ' + (await bad()).join(' '));
  const V4 = await volume();
  let s = await note('spring-stiffness');
  ok(s && +s.springStiffness > 0 && /N·mm for each degree/.test(s.text) && /PLA is assumed/.test(s.text), 'panel: ' + s?.text);
  const labels = await panel();
  ok(['Spring type', 'Turns', 'Strip width', 'Gap between turns', 'Hub diameter', 'Mounting hole', 'Thickness (height)', 'Hub hole', 'Mount length'].every((w) => labels.includes(w)) && !/hardware\./.test(labels), 'the labels are words');
  await view('t'); await pc(() => window.partcraft.view.fit()); await shot('1-spiral-4');
  await setField(f.id, 'spTurns', 6);
  ok((await volume()) > V4 * 1.4, `6 turns: volume ${V4.toFixed(1)} → ${(await volume()).toFixed(1)}`);
  ok(+(await note('spring-stiffness')).springStiffness < +s.springStiffness, '6 turns: softer');
  await pc(() => window.partcraft.view.fit()); await shot('2-spiral-6');

  const printCheck = async (label) => {
    await pc(() => { window.partcraft.run('export-print'); });
    await page.waitForSelector('dialog.pc-dialog[open]', { timeout: 30000 }).catch(() => {});
    await page.waitForTimeout(2500);
    const d = await pc(() => { const x = document.querySelector('dialog.pc-dialog[open]'); return x ? { text: x.textContent.replace(/\s+/g, ' ').trim(), html: x.innerHTML.length, fails: [...x.querySelectorAll('[data-state="fail"], .is-fail, .pc-bad')].map((e) => e.textContent.trim()) } : null; });
    console.log('  print check (' + label + '): ' + d?.text.slice(0, 900));
    await shot('print-' + label);
    await page.keyboard.press('Escape'); await page.waitForTimeout(400);
    return d;
  };
  await printCheck('spiral');

  console.log('\n== 2: serpentine, leaf, centering from their starting sizes');
  for (const form of ['serpentine', 'leaf', 'centering']) {
    await empty(); await cmd('hardware-spring');
    await selectBy('serpentine', form);
    f = await last();
    const st = await pc(() => ({ bodies: window.partcraft.regen.stats.bodies, volume: window.partcraft.regen.stats.volume, box: window.partcraft.regen.stats.bbox, warn: [...window.partcraft.regen.results.values()].map((r) => r.warning || '').join('') }));
    ok(f.spForm === form && (await bad()).length === 0 && !st.warn && st.bodies === 1 && st.volume > 0, `${form}: one body, ${st.volume.toFixed(1)} mm3, ${st.box.max.map((v, i) => +(v - st.box.min[i]).toFixed(2)).join(' x ')}, no warning`);
    s = await note('spring-stiffness');
    ok(s && +s.springStiffness > 0 && /N for each mm/.test(s.text), form + ': ' + s?.text);
    await view('t'); await pc(() => window.partcraft.view.fit()); await shot('3-' + form);
    await printCheck(form);
  }

  console.log('\n== 3: warnings, refusal, save, reopen, older release');
  await empty(); await cmd('hardware-spring'); f = await last();
  await setField(f.id, 'spStrip', 0.5);
  let w = await note('spring-warn');
  ok(w && /0\.5 mm wide/.test(w.text) && /0\.8 mm/.test(w.text), 'thin strip, in words: ' + w?.text);
  await shot('4-thin');
  await setField(f.id, 'spGap', 0.3);
  ok(/fuse together/.test(await panel()), 'gap 0.3: warned');
  await setField(f.id, 'spHub', 6);
  const why = await bad();
  ok(why.length === 1 && /hub is too small/i.test(why[0]), 'refused in words: ' + why.join(' '));
  await setField(f.id, 'spHub', 12);
  await setField(f.id, 'spGap', 1.5);
  await setField(f.id, 'spTurns', 5);
  const before = await last(), Vs = await volume();
  const text = await save();
  const ver = JSON.parse(text).version;
  ok(ver >= 74, 'saved as file version ' + ver);
  await goto(); await open(text, 'spring.partcraft.json');
  const after = await last();
  ok(after.kind === 'spring' && after.spStrip === 0.5 && after.spTurns === 5 && after.spGap === 1.5 && after.spHub === before.spHub && near(await volume(), Vs, 1e-6), 'reopened after a reload with its sizes');
  const older = await pc(async (text) => { const out = []; for (const v of ['0.14.2', 'current']) { const P = await import('/assets/apps/partcraft/' + v + '/part.js'); try { P.readPart(text); out.push(v + ': opened'); } catch (e) { out.push(v + ' (reads ' + P.VERSION + '): ' + e.message); } } return out; }, text);
  ok(older.every((m) => /newer/i.test(m)), 'released PartCraft refuses it as newer: ' + older.join(' | '));

  console.log('\n== 4: the Kind box, and add to a part');
  await empty(); await cmd('hardware-standoff'); f = await last();
  await selectBy('spring', 'spring');
  f = await last();
  ok(f.kind === 'spring' && f.spForm === 'spiral' && f.thick === 3 && (await bad()).length === 0, 'switched from Standoff to Printed spring');
  const ops = await pc(() => [...document.querySelectorAll('[data-props] select')].find((x) => [...x.options].some((o) => o.value === 'add'))?.options.length);
  ok(ops === 2, 'operation: Add or New piece, no Cut');
  await view('i'); await pc(() => window.partcraft.view.fit()); await shot('5-iso');
} catch (e) { fail++; console.log('  FAIL threw ' + (e.stack || e.message)); await shot('zz-threw'); }
const real = problems.filter((p) => !/status of 429/.test(p));   // the site's own rate limit answering a fast test run
ok(real.length === 0, 'no console or page errors (' + (problems.length - real.length) + ' rate-limit answers left out): ' + real.slice(0, 5).join(' | '));
await browser.close();
console.log(`browser-spring: ${pass} passed, ${fail} failed`, machine ? JSON.stringify(typeof machine === 'function' ? machine() : machine) : '');
process.exit(fail ? 1 : 0);
