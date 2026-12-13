#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw-394.mjs: lamps as lumens or lux at a distance, the sun's lux line, and lamps in the IFC export (MW.394) at /lab/modelcraft, then the
 * IFC opened in /lab/bimcraft. One Chromium; here or on the workstation:
 *   node tools/gpu-remote/run.sh --session mw394 --lab -- tools/modelcraft-test/browser-mw-394.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const OUT = path.resolve('tmp/shots/mw-394'); fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0; const problems = [];
const ok = (c, m, d = '') => { if (c) pass++; else fail++; console.log((c ? '  ok   ' : '  FAIL ') + m + (!c && d ? ' — ' + d : '')); };
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US', ignoreHTTPSErrors: true, serviceWorkers: 'block', acceptDownloads: true });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch {} });
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error' && !/WebGL|GPU stall|GL_|favicon/i.test(m.text())) problems.push(m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
await page.goto(BASE + '/lab/modelcraft?space=model', { waitUntil: 'load' });
await page.waitForFunction(() => window.modelcraft?.model && window.ccInput?.current(), null, { timeout: 90000 });
const ev = (f, a) => page.evaluate(f, a);
const frame = () => ev(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 120)))));
await ev(async () => {
  window.ccInput.setStyle('modelcraft');
  const h = document.querySelector('[data-hint]'); if (h) h.hidden = true;
  const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
  const M = await import(Object.entries(map).find(([k]) => /\/modelcraft\/dev\/model\.js/.test(k))?.[1] || '/assets/apps/modelcraft/dev/model.js');
  const m = window.modelcraft.model;
  m.change('room', (mm) => { M.addPolygon(mm.root, M.rectPts([0, 0, 0], [1, 0, 0], [0, 1, 0], 6, 3)); M.pushPull(mm.root, [...mm.root.faces.keys()].pop(), 2.6); });
  m.change('lamps', (mm) => { mm.addLight({ kind: 'point', p: [2, 1.5, 2.4], lumens: 500, name: 'Hall lamp' }); mm.addLight({ kind: 'spot', p: [4, 1.5, 2.4], dir: [0, 0, -1], angle: 50, lumens: 1200, name: 'Desk spot' }); }, []);
});
await frame();
const lights = () => ev(() => [...window.modelcraft.model.lights.values()].map((l) => ({ kind: l.kind, lumens: l.lumens, p: l.p, name: l.name })));
const sunText = () => ev(() => document.querySelector('[data-sun-lux]')?.textContent || '');
const sunLux = () => ev(() => Number(document.querySelector('[data-sun-lux]')?.dataset.sunLux));
const typeRow = async (id, v) => { const inp = page.locator(`[data-light-edit] [data-pg-row="${id}"]`); await inp.fill(String(v)); await inp.press('Enter'); await inp.blur().catch(() => {}); await frame(); };
const rowVal = (id) => ev((k) => document.querySelector(`[data-light-edit] [data-pg-row="${k}"]`)?.value, id);

// 1. type 800 lm → Lux at 1 m about 64; 200 lux at 2 m → about 10 050 lm
await page.locator('[data-light-pick]').first().click(); await frame();
await typeRow('lumens', 800);
ok(Number(await rowVal('lux')) === 63.7 && (await lights())[0].lumens === 800, 'point lamp 800 lm shows Lux at 1 m = ' + await rowVal('lux') + ' (about 64)');
await typeRow('luxd', '2 m'); await frame();
ok(Number(await rowVal('lux')) === 15.9, 'at 2 m the same lamp shows ' + await rowVal('lux') + ' lux (a quarter)');
await typeRow('lux', 200);
const L1 = (await lights())[0];
ok(L1.lumens === 10053, '200 lux at 2 m → lumens ' + L1.lumens + ' (about 10 050)');
ok(Number(await rowVal('lumens')) === 10053, 'the lumens box shows it');
const how = await ev(() => document.querySelector('[data-light-lux-how]')?.textContent || '');
ok(/4π/.test(how), 'the formula is named under the fields: ' + how.slice(0, 60));
// undo: one step
await ev(() => window.ccInput.run('edit.undo')); await frame();
ok((await lights())[0].lumens === 800, 'undo brings back 800 lm');
await typeRow('lumens', 800);
// spot: lux from its cone
await page.locator('[data-light-pick]').nth(1).click(); await frame();
await typeRow('luxd', '1 m');
ok(Number(await rowVal('lux')) === 2038.4, 'the 50° spot at 1200 lm shows ' + await rowVal('lux') + ' lux at 1 m (cone 0.5887 sr)', await rowVal('lux'));
await typeRow('lux', 1000);
ok((await lights())[1].lumens === 589, 'typing 1000 lux on the spot → ' + (await lights())[1].lumens + ' lm');
await typeRow('lumens', 1200);
await page.locator('[data-light-pick]').first().click(); await frame();
await typeRow('luxd', '1 m');
await page.screenshot({ path: path.join(OUT, 'lamp-lux.png') });

const setHour = (h) => ev((v) => { const r = document.querySelector('[data-sun-hour]'); r.value = String(v); r.dispatchEvent(new Event('input', { bubbles: true })); r.dispatchEvent(new Event('change', { bubbles: true })); }, h);
// 4. the sun line falls as the sun is lowered
await setHour(12);
await frame(); const hi = await sunLux(), hiText = await sunText();
await setHour(17); await frame(); const lo = await sunLux();
await setHour(22); await frame(); const night = await sunLux(), nightText = await sunText();
ok(hi > lo && lo > 0 && night === 0, `sun lux ${hi} (noon) > ${lo} (17:00) > ${night} (22:00)`);
ok(/lux/.test(hiText) && /below the horizon/.test(nightText), 'the lines read: "' + hiText.slice(0, 70) + '" / "' + nightText.slice(0, 50) + '"');
await setHour(15); await frame();
await page.screenshot({ path: path.join(OUT, 'sun-line.png') });

// 2. export IFC (tick on)
const tick = page.locator('[data-export-lights]');
await ev(() => document.querySelector('[data-export-menu]').open = true);
ok(await tick.isChecked(), 'the Lights tick in the Export menu is on by default');
const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.locator('[data-export="ifc"]').click()]);
const ifcPath = path.join(OUT, 'lamps.ifc'); await dl.saveAs(ifcPath);
const txt = fs.readFileSync(ifcPath, 'utf8');
ok((txt.match(/=IFCLIGHTFIXTURE\(/g) || []).length === 2 && /IFCREAL\(800\.\)/.test(txt) && /IFCREAL\(1200\.\)/.test(txt), 'the IFC file holds 2 light fixtures with 800 and 1200 lumens');
const msg = await ev(() => document.querySelector('[data-msg]')?.textContent || '');
ok(/2 light fixtures written/.test(msg), 'the status line says so: ' + msg.slice(0, 120));
// with the tick off: none
await ev(() => { document.querySelector('[data-export-menu]').open = true; });
await tick.uncheck();
const [dl2] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.locator('[data-export="ifc"]').click()]);
const p2 = path.join(OUT, 'nolamps.ifc'); await dl2.saveAs(p2);
ok(!/IFCLIGHTFIXTURE/.test(fs.readFileSync(p2, 'utf8')), 'with the tick off, no light fixtures are written');
await tick.check().catch(() => {});

// 3. USD and GLB: write, then read again in the page
const back = await ev(async () => {
  const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
  const u = (n) => Object.entries(map).find(([k]) => k.endsWith('/modelcraft/dev/' + n))?.[1] || '/assets/apps/modelcraft/dev/' + n;
  const { exportGltf } = await import(u('io/gltf-write.js')), { readGltf } = await import(u('io/gltf-read.js')), { importGltfScene } = await import(u('io/gltf-import.js'));
  const U = await import(u('usd-modelcraft.js')), M = await import(u('model.js')), V = await import(u('vec.js'));
  const model = window.modelcraft.model, out = {};
  const g = exportGltf(model); const s = await readGltf(g.bytes, { baseUrl: '' });
  const m1 = new M.Model(); m1.change('i', (m) => { const x = importGltfScene(m, s, 'g'); m.place(m.root, x.def.id, V.ident()); }, []);
  out.glb = [...m1.lights.values()].map((l) => l.lumens);
  const file = model.toJSON(); const w = U.saveUsd(file, model, { format: 'usdc', name: 'a.modelcraft' }).data;
  const bytes = typeof w === 'string' ? new TextEncoder().encode(w) : w;
  const m2 = new M.Model(); m2.change('i', (m) => { const x = U.importUsd(m, bytes, 'a'); m.place(m.root, x.def.id, V.ident()); }, []);
  out.usd = [...m2.lights.values()].map((l) => l.lumens).sort((a, b) => a - b);
  return out;
});
ok(back.glb.length === 2 && Math.abs(back.glb[0] - 800) <= 1 && Math.abs(back.glb[1] - 1200) <= 1, 'GLB written and read again: lumens ' + back.glb.join(', '));
ok(back.usd.length === 2 && Math.abs(back.usd[0] - 800) <= 1 && Math.abs(back.usd[1] - 1200) <= 1, 'USD written and read again: lumens ' + back.usd.join(', '));
ok(!problems.length, 'no console errors in ModelCraft', problems.join(' | ').slice(0, 300));

// 2b. open the IFC in BimCraft: two light fixtures, their lumens in the lamp list of the Render dialog
const bp = await ctx.newPage();
const bprob = [];
bp.on('pageerror', (e) => bprob.push('pageerror: ' + e.message));
bp.on('console', (m) => { if (m.type() === 'error' && !/WebGL|GPU stall|GL_|favicon/i.test(m.text())) bprob.push(m.text()); });
await bp.goto(BASE + '/lab/bimcraft', { waitUntil: 'load' });
await bp.waitForSelector('[data-file]', { state: 'attached', timeout: 90000 });
await bp.setInputFiles('[data-file]', ifcPath);
await bp.waitForFunction(() => /^Opened /.test(document.querySelector('[data-status]')?.textContent || ''), null, { timeout: 90000 });
console.log('BIM STATUS', await bp.textContent('[data-status]'));
await bp.screenshot({ path: path.join(OUT, 'bimcraft-open.png') });
await bp.locator('[data-render-open]').click();
await bp.waitForSelector('[data-render-lamps]', { timeout: 30000 });
const lamps = await bp.evaluate(() => [...document.querySelectorAll('[data-render-lamps] [data-render-lamp-lumens]')].map((i) => ({ key: i.dataset.renderLampLumens, lumens: Number(i.value), label: i.getAttribute('aria-label'), on: document.querySelector(`[data-render-lamp-on="${i.dataset.renderLampLumens}"]`)?.checked })));
console.log('BIM LAMPS', JSON.stringify(lamps));
await bp.screenshot({ path: path.join(OUT, 'bimcraft-render-lamps.png') });
ok(lamps.length === 2 && lamps.map((l) => l.lumens).sort((a, b) => a - b).join() === '800,1200' && lamps.every((l) => l.on), 'BimCraft lists two lamps from the IFC, 800 and 1200 lumens, on: ' + lamps.map((l) => l.label).join(' | '));
// BimCraft lists a fixture only when it finds its body in the model (its bounds give the place), so both sit at their own lamp's point
console.log('BIM PROBLEMS', JSON.stringify(bprob));
console.log(`pass ${pass} fail ${fail}`);
await browser.close();
process.exit(fail ? 1 : 0);
