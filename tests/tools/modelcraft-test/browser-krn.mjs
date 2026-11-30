#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-krn.mjs — 0.12 KRN.1 phase 3 (session krn-phase3b): the Exact Solids add-on in ModelCraft's real page, headless Chromium on
 * /lab/modelcraft (signed in as tools/modelcraft-test/browser-solids.mjs does). Off (the default): nothing of the kernel contract or
 * the engines is fetched. On (localStorage cc-addons:modelcraft, the person's own switch): a Surfaces solid, Subtract through the
 * contract (exact), Fillet several edges with a corner blend by the smlib engine (its WebAssembly fetched then, and not before),
 * the add-on's Chamfer edges and Shell; every result is a solid of exact, named faces with topology in the patch set.
 *   node tools/modelcraft-test/browser-krn.mjs [--out <dir>]      (root)
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(arg('--out', path.join(REPO, 'tmp/shots/modelcraft-krn')));
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' — ' + d : '')); } };

const { chromium } = createRequire(path.join(REPO, 'tools/modelcraft-test/package.json'))('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
const t00 = Date.now();
try {
  const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session'], { encoding: 'utf8' }));
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, locale: 'en-US', ignoreHTTPSErrors: true, serviceWorkers: 'block', acceptDownloads: true });
  await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
  const reqs = [];
  ctx.on('request', (r) => reqs.push(r.url()));
  const fetched = (re) => [...new Set(reqs.filter((u) => re.test(u)).map((u) => u.split('/').slice(-2).join('/').replace(/\?.*$/, '')))];
  const KRN_FILES = /\/dev\/kernel(-smlib)?\/|vendor\/smlib|addons\/exact-solids\/(main|surfaces)/;
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/WebGL|GPU stall|GL_|status of 429/i.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.addInitScript(() => { window.showOpenFilePicker = undefined; window.showSaveFilePicker = undefined; try { localStorage.setItem('cc-newhere', 'skipped'); } catch { /* no storage */ } });
  const setAddon = (on) => page.evaluate((on) => { const k = 'cc-addons:modelcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}) }; if (on) p.on['exact-solids'] = true; else delete p.on['exact-solids']; localStorage.setItem(k, JSON.stringify(p)); }, on);
  const openPanel = async () => {
    await page.goto(BASE + '/lab/modelcraft?space=model', { waitUntil: 'load' });
    await page.waitForFunction(() => window.modelcraft?.model, null, { timeout: 60000 });
    if (await page.evaluate(() => document.querySelector('[data-nurbs]').classList.contains('af-collapsed'))) await page.click('#mc-nurbs-h');
    await page.evaluate(() => document.querySelector('[data-nurbs-open]').scrollIntoView());
    await page.click('[data-nurbs-open]');
    await page.waitForSelector('[data-nurbs-panel]');
  };
  const opt = async (name, v) => { await page.fill(`[data-nurbs-opt="${name}"]`, v); await page.dispatchEvent(`[data-nurbs-opt="${name}"]`, 'change'); };
  const doc = () => page.evaluate(() => { const s = window.modelcraft.surfaces.session, d = s.doc; return { solids: (d.solids || []).map((b) => ({ id: b.id, brep: !!b.brep, faces: b.faces.map((id) => { const it = d.items.find((i) => i.id === id); return { id, name: it.name || '' }; }) })) }; });
  const said = () => page.evaluate(() => document.body.innerText);
  const volume = (id) => page.evaluate((id) => { const s = window.modelcraft.surfaces.session, N = s.N; const m = N.solid.measure(s.doc, id); return m ? m.volume : null; }, id);
  /** The face of a solid whose middle has this coordinate (mm). */
  const faceAt = (sid, axis, v) => page.evaluate(([sid, axis, v]) => {
    const s = window.modelcraft.surfaces.session, N = s.N, b = N.solid.solid(s.doc, sid);
    for (const id of b.faces) { const it = s.doc.items.find((i) => i.id === id), [u0, u1] = N.surface.domainU(it.surface), [v0, v1] = N.surface.domainV(it.surface), p = N.surface.point(it.surface, (u0 + u1) / 2, (v0 + v1) / 2); if (Math.abs(p[axis] - v) < 1e-6) return id; }
    return null;
  }, [sid, axis, v]);
  const pick = (id) => page.evaluate((id) => window.modelcraft.surfaces.session.pick({ id }), id);
  const box = async (corner, size) => { const n = (await doc()).solids.length; await page.click('[data-nurbs-start="solid.box"]'); await opt('corner', corner); await opt('size', size); await page.click('[data-nurbs-run]'); await page.waitForFunction((n) => (window.modelcraft.surfaces.session.doc.solids || []).length === n + 1, n); return (await doc()).solids.at(-1).id; };
  const runAndWait = async (re) => { await page.click('[data-nurbs-run]'); await page.waitForFunction((src) => new RegExp(src).test(document.body.innerText), re.source, { timeout: 30000 }); };

  console.log('== the add-on is off (the default)');
  await openPanel(); await setAddon(false); reqs.length = 0; await openPanel();
  ok(!(await page.evaluate(() => !!window.ccExactSolids)), 'off: window.ccExactSolids is not set');
  ok(!fetched(KRN_FILES).length, 'off: no file of the kernel contract, the engines or the add-on\'s code is fetched' + (fetched(KRN_FILES).length ? ': ' + fetched(KRN_FILES).join(', ') : ''));
  const state = await page.evaluate(() => (window.ccAddons?.list?.().find((a) => a.id === 'exact-solids') || {}).state || null);
  ok(state === 'off', 'off: Exact Solids is in the add-on list, off (' + state + ')');
  const SOLIDS = '[data-nurbs-group="nurbs.ui.g.solids"] [data-nurbs-start]', XS = '[data-nurbs-group="xs.surf.group"] [data-nurbs-start]';
  const names0 = await page.$$eval(SOLIDS, (b) => b.map((x) => x.dataset.nurbsStart));
  ok(names0.length === 10 && (await page.locator(XS).count()) === 0 && (await page.locator('[data-nurbs-start="solid.chamfer_edges"], [data-nurbs-start="solid.shell"]').count()) === 0, 'off: the Solids group has its ' + names0.length + ' buttons and there is no Exact Solids group, no Chamfer edges or Shell button');

  console.log('== switched on: Surfaces › Solids through the kernel contract');
  await setAddon(true); reqs.length = 0; await openPanel();
  ok(await page.evaluate(() => !!(window.ccExactSolids && window.ccExactSolids.on && window.ccExactSolids.surfaces)), 'on: the add-on is active');
  ok(!fetched(/vendor\/smlib/).length, 'on, page loaded and the panel open: the smlib WebAssembly is not fetched');
  const names1 = await page.$$eval(SOLIDS, (b) => b.map((x) => x.dataset.nurbsStart));
  ok(names1.join() === names0.join(), 'the panel\'s Solids group has the same buttons (' + names1.length + ')');
  const xsBtns = await page.$$eval(XS, (b) => b.map((x) => x.dataset.nurbsStart + '=' + x.textContent));
  ok(xsBtns.length === 2 && /solid\.chamfer_edges=Chamfer edges/.test(xsBtns.join()) && /solid\.shell=Shell/.test(xsBtns.join()), '0.12 phase 3c: the add-on adds its own group with two buttons through the panel\'s host hook: ' + xsBtns.join(', '));
  const b1 = await box('0, 0, 0', '50, 50, 50');
  await page.click('[data-nurbs-start="solid.cylinder"]'); await opt('base', '25, 25, -10'); await opt('radius', '10'); await opt('height', '70'); await page.click('[data-nurbs-run]');
  await page.waitForFunction(() => (window.modelcraft.surfaces.session.doc.solids || []).length === 2);
  const b2 = (await doc()).solids[1].id;
  let t0 = Date.now();
  await page.click('[data-nurbs-start="solid.subtract"]');
  await pick(b1); await pick(b2);
  await runAndWait(/through the kernel contract/);
  let d = await doc(), txt = await said();
  const sub = d.solids[0], sv = 125000 - Math.PI * 100 * 50, v1 = await volume(sub.id);
  ok(d.solids.length === 1 && sub.brep && sub.faces.length === 7, `Subtract: one solid of 7 faces with exact topology (${Date.now() - t0} ms)`);
  ok(Math.abs(v1 - sv) / sv < 1e-9, `Subtract: exact volume ${v1} against 125000 − 5000π = ${sv} (${(Math.abs(v1 - sv) / sv).toExponential(2)})`);
  ok(/Subtract: done through the kernel contract on the CadCraft solid engine, exact/.test(txt), 'the line says it went through the contract, on which engine, and that it is exact');
  ok(!fetched(/vendor\/smlib/).length, 'after a Boolean: the smlib WebAssembly is still not fetched');

  console.log('== Fillet several edges (three at a corner): the smlib engine');
  const c1 = await box('100, 0, 0', '50, 50, 50');
  const fx = await faceAt(c1, 0, 100), fy = await faceAt(c1, 1, 0), fz = await faceAt(c1, 2, 50);
  ok(!!fx && !!fy && !!fz, 'the three faces at the corner (100, 0, 50) are found');
  ok(!fetched(/vendor\/smlib/).length, 'before the fillet is started: no smlib request');
  t0 = Date.now();
  await page.click('[data-nurbs-start="solid.fillet_edges"]');
  for (const id of [fx, fy, fx, fz, fy, fz]) await pick(id);
  await opt('radius', '5');
  await page.waitForFunction(() => window.ccExactSolids.surfaces.smlibLoaded(), null, { timeout: 30000 });   // fetched when the command was started
  await runAndWait(/done by the SMLib engine/);
  d = await doc(); txt = await said();
  const fl = d.solids.at(-1), fv = await volume(fl.id), fexp = 124216.16864841618;
  ok(fetched(/vendor\/smlib\/.*\.wasm/).length === 1, 'the smlib WebAssembly was fetched when the fillet was started: ' + fetched(/vendor\/smlib/).join(', '));
  ok(fl.brep && fl.faces.length === 10 && fl.faces.filter((f) => /^fillet\.fillet:/.test(f.name)).length === 3 && fl.faces.some((f) => /^fillet\.corner:/.test(f.name)), `three rounds and a corner blend came back as exact named faces (${Date.now() - t0} ms): ` + fl.faces.map((f) => f.name).filter((n) => /^fillet\./.test(n)).join(', '));
  ok(fv !== null && Math.abs(fv - fexp) / fexp < 1e-7, `exact volume ${fv} against ${fexp} (${fv === null ? 'not exact' : (Math.abs(fv - fexp) / fexp).toExponential(2)})`);
  ok(/Fillet: done by the SMLib engine, exact/.test(txt), 'the line names the SMLib engine and says exact');

  console.log('== the add-on\'s own two tools: Chamfer edges and Shell');
  const c2 = await box('200, 0, 0', '50, 50, 50');
  const gx = await faceAt(c2, 0, 200), gz = await faceAt(c2, 2, 50);
  ok(await page.evaluate(() => window.ccExactSolids.startSurfaces('solid.chamfer_edges')), 'Chamfer edges starts from the add-on (the panel has no button for it: its groups are fixed in nurbs-ui)');
  await pick(gx); await pick(gz);
  await opt('distance', '5');
  await runAndWait(/Chamfer edges \(Exact Solids\): done by the SMLib engine/);
  d = await doc();
  const ch = d.solids.at(-1), cv = await volume(ch.id);
  ok(ch.brep && ch.faces.length === 7 && ch.faces.some((f) => /^chamfer\.chamfer:/.test(f.name)) && Math.abs(cv - 124375) / 124375 < 1e-9, `Chamfer 5 on one edge: 7 faces, the bevel named ${(ch.faces.find((f) => /^chamfer\./.test(f.name)) || {}).name}, volume ${cv} against 124375`);
  const c3 = await box('300, 0, 0', '50, 50, 30');
  const hz = await faceAt(c3, 2, 30);
  await page.evaluate(() => window.ccExactSolids.startSurfaces('solid.shell'));
  await pick(hz);
  await opt('thickness', '2');
  await runAndWait(/Shell \(Exact Solids\): done by the SMLib engine/);
  d = await doc();
  const sh = d.solids.at(-1), shv = await volume(sh.id);
  ok(sh.brep && sh.faces.length === 11 && sh.faces.filter((f) => /^shell\.inner:/.test(f.name)).length === 5 && Math.abs(shv - 15752) / 15752 < 1e-9, `Shell 2, top open: 11 faces, five named shell.inner:…, volume ${shv} against 15752`);

  console.log('== a fillet that cannot come back exactly says so');
  const c4 = await box('400, 0, 0', '50, 50, 50');
  const tz = await faceAt(c4, 2, 50), sides = [await faceAt(c4, 0, 400), await faceAt(c4, 0, 450), await faceAt(c4, 1, 0), await faceAt(c4, 1, 50)];
  await page.click('[data-nurbs-start="solid.fillet_edges"]');
  for (const s of sides) { await pick(tz); await pick(s); }
  await opt('radius', '5');
  await page.click('[data-nurbs-run]');
  await page.waitForFunction(() => /own fillet made it instead|done by the SMLib engine/.test(document.body.innerText.split('Shell (Exact Solids)').pop()), null, { timeout: 60000 }).catch(() => {});
  txt = (await said()).split('Shell (Exact Solids)').pop();
  d = await doc();
  const f4 = d.solids.at(-1);
  ok(/own fillet made it instead/.test(txt) || /done by the SMLib engine, exact/.test(txt), 'four top edges (mitred corners, a fitted curve in SMLib): ' + (/own fillet made it instead/.test(txt) ? 'not passed off as exact: the CadCraft engine\'s own fillet made it and the line says why' : 'came back exact') + ` (${f4.faces.length} faces, exact topology: ${f4.brep})`);
  await page.screenshot({ path: path.join(OUT, 'krn-modelcraft.png') });
  ok(problems.length === 0, 'no console errors' + (problems.length ? ': ' + problems.join(' | ').slice(0, 500) : ''));
  await setAddon(false);
} catch (e) { fail++; console.log('  FAIL ' + (e && e.stack ? e.stack : e)); if (problems.length) console.log('    ' + problems.join('\n    ')); }
await browser.close();
console.log(`\n${fail ? 'FAILED' : 'ok'} — ${pass} passed, ${fail} failed (${((Date.now() - t00) / 1000).toFixed(1)} s)`);
process.exit(fail ? 1 : 0);
