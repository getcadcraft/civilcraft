// SPDX-License-Identifier: Apache-2.0
// 0.12 KRN.1 phase 3 (session krn-phase3b): the Exact Solids add-on in SuperCad Studio's own Surfaces panel, in the real lab page (rendered
// as the rest of tools/super-test, served with the real /assets). SuperCad Studio has no add-on folder of its own: the add-on is carried by
// a mounted app (here PartCraft, mounted inline) and switched in the window's one add-on list (window.superWindow.addons). Off: Super's
// Surfaces panel is cc-nurbs' own and nothing of the kernel contract or the engines is fetched. On: a Surfaces solid, Subtract through
// the contract (exact), three edges at a corner filleted by the smlib engine (its WebAssembly fetched then, not before), back as exact
// named faces.
//   node tools/super-test/browser-krn.mjs
import { start, launch } from './serve.mjs';

const { url, close } = await start({ langs: [''] });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const browser = await launch({ width: 1500, height: 1000 });
const t00 = Date.now();
const errors = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 1000 } });
  const page = await ctx.newPage();
  await page.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'done'); } catch (e) { /* no storage */ } });
  page.on('pageerror', (e) => errors.push(String(e.message)));
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource|bad HTTP response code|WebGL|GPU stall|GL_/i.test(m.text())) errors.push(m.text()); });
  const reqs = [];
  ctx.on('request', (r) => reqs.push(r.url()));
  const fetched = (re) => [...new Set(reqs.filter((u) => re.test(u)).map((u) => u.split('/').slice(-3).join('/').replace(/\?.*$/, '')))];
  const KRN_FILES = /\/dev\/kernel(-smlib)?\/|vendor\/smlib|addons\/exact-solids\/(main|surfaces)/;
  await page.goto(url); await page.waitForSelector('[data-sc-ready]'); await page.evaluate(() => window.superWindow.ready);
  // the Parts view (PartCraft, inline) and Super's own Surfaces panel side by side
  await page.evaluate(() => { const w = window.superWindow, s = JSON.parse(JSON.stringify(w.state)); s.workspaces[s.active].docks = { left: [], center: [{ tabs: ['part'], active: 'part' }, { tabs: ['surfaces'], active: 'surfaces' }], right: [{ tabs: ['props'], active: 'props' }], bottom: [] }; w.state = s; });
  await page.waitForFunction(() => ['ready', 'failed'].includes(document.querySelector('[data-panel="part"]')?.dataset.mount), null, { timeout: 90000 });
  await page.waitForSelector('[data-sc-surfaces] [data-nurbs-panel]', { timeout: 60000 });
  await page.waitForFunction(() => window.superWindow.addons.list().some((x) => x.id === 'exact-solids'), null, { timeout: 60000 });
  const S = () => page.evaluate(() => { const s = window.superSurfaces.session, d = s.doc; return (d.solids || []).map((b) => ({ id: b.id, brep: !!b.brep, faces: b.faces.map((id) => (d.items.find((i) => i.id === id).name || '')) })); });
  const opt = async (name, v) => { await page.fill(`[data-sc-surfaces] [data-nurbs-opt="${name}"]`, v); await page.dispatchEvent(`[data-sc-surfaces] [data-nurbs-opt="${name}"]`, 'change'); };
  const click = (sel) => page.click('[data-sc-surfaces] ' + sel);
  const volume = (id) => page.evaluate((id) => { const s = window.superSurfaces.session, m = s.N.solid.measure(s.doc, id); return m ? m.volume : null; }, id);
  const faceAt = (sid, axis, v) => page.evaluate(([sid, axis, v]) => { const s = window.superSurfaces.session, N = s.N, b = N.solid.solid(s.doc, sid); for (const id of b.faces) { const it = s.doc.items.find((i) => i.id === id), [u0, u1] = N.surface.domainU(it.surface), [v0, v1] = N.surface.domainV(it.surface), p = N.surface.point(it.surface, (u0 + u1) / 2, (v0 + v1) / 2); if (Math.abs(p[axis] - v) < 1e-6) return id; } return null; }, [sid, axis, v]);
  const pick = (id) => page.evaluate((id) => window.superSurfaces.session.pick({ id }), id);
  const box = async (corner, size) => { const n = (await S()).length; await click('[data-nurbs-start="solid.box"]'); await opt('corner', corner); await opt('size', size); await click('[data-nurbs-run]'); await page.waitForFunction((n) => (window.superSurfaces.session.doc.solids || []).length === n + 1, n); return (await S()).at(-1).id; };
  const subtract = async (wait) => {
    const a = await box('0, 0, 0', '50, 50, 50');
    await click('[data-nurbs-start="solid.cylinder"]'); await opt('base', '25, 25, -10'); await opt('radius', '10'); await opt('height', '70'); await click('[data-nurbs-run]');
    await page.waitForFunction(() => (window.superSurfaces.session.doc.solids || []).length >= 2);
    const b = (await S()).at(-1).id;
    const want = (await S()).length - 1;
    await click('[data-nurbs-start="solid.subtract"]'); await pick(a); await pick(b); await click('[data-nurbs-run]');
    await page.waitForFunction((n) => (window.superSurfaces.session.doc.solids || []).length === n, want, { timeout: 30000 }).catch(async (e) => { console.log('    panel says: ' + await page.evaluate(() => (document.querySelector('[data-sc-surfaces] [data-nurbs-error]') || {}).textContent || '(no error line)') + ' | console: ' + errors.join(' | ')); throw e; });
    if (wait) await page.waitForFunction((src) => new RegExp(src).test(document.body.innerText), wait.source, { timeout: 15000 }).catch(() => {});
    return (await S()).at(-1);
  };

  console.log('== the add-on is off (the default)');
  const st0 = await page.evaluate(() => (window.superWindow.addons.find('exact-solids') || {}).state);
  ok(st0 === 'off', 'Exact Solids is in the window\'s add-on list, carried by ' + (await page.evaluate(() => (window.superWindow.addons.find('exact-solids') || {}).app)) + ', off (' + st0 + ')');
  ok(!(await page.evaluate(() => !!window.ccExactSolids)), 'off: window.ccExactSolids is not set');
  let r = await subtract(null);
  const sv = 125000 - Math.PI * 100 * 50;
  ok(r.brep && Math.abs((await volume(r.id)) - sv) / sv < 1e-9 && !/kernel contract/.test(await page.evaluate(() => document.body.innerText)), 'off: Subtract is cc-nurbs\' own (exact, as today) and no line speaks of the contract');
  ok(!fetched(KRN_FILES).length, 'off: no file of the kernel contract, the engines or the add-on\'s code is fetched' + (fetched(KRN_FILES).length ? ': ' + fetched(KRN_FILES).join(', ') : ''));

  console.log('== switched on in the window\'s add-on list');
  const en = await page.evaluate(async () => { const a = window.superWindow.addons; try { await a.setEnabled('exact-solids', true); } catch (e) { return { err: String(e.message) }; } await new Promise((z) => setTimeout(z, 2500)); const f = a.find('exact-solids'); return { state: f && f.state, app: f && f.app }; });
  ok(en.state === 'active', 'Exact Solids switched on through ' + en.app + ' (' + JSON.stringify(en) + ')');
  ok(await page.evaluate(() => !!(window.ccExactSolids && window.ccExactSolids.on && window.ccExactSolids.surfaces)), 'on: the add-on is in this window');
  ok(!fetched(/vendor\/smlib/).length, 'on: the smlib WebAssembly is not fetched');
  { const b = await page.$$eval('[data-nurbs-group="xs.surf.group"] [data-nurbs-start]', (x) => x.map((e) => e.dataset.nurbsStart)); ok(b.join() === 'solid.chamfer_edges,solid.shell', '0.12 phase 3c: SuperCad Studio\'s own Surfaces panel has the add-on\'s group (Chamfer edges, Shell): ' + b.join(', ')); }
  ok((await page.evaluate(() => (window.superWindow.addons.hosts.addons['exact-solids'] || {}).prefer || [])).join() === 'partcraft,modelcraft', '0.12 phase 3c: the hosts file has an entry for the add-on (PartCraft first, then ModelCraft)');
  await page.evaluate(() => window.superSurfaces.session.load(null));
  r = await subtract(/through the kernel contract/);
  const txt = await page.evaluate(() => document.body.innerText);
  ok(r.brep && r.faces.length === 7 && Math.abs((await volume(r.id)) - sv) / sv < 1e-9, `Subtract through the contract: 7 faces, exact topology, volume ${await volume(r.id)} against ${sv}`);
  ok(/Subtract: done through the kernel contract on the CadCraft solid engine, exact/.test(txt), 'the line says it went through the contract and is exact');
  ok(!fetched(/vendor\/smlib/).length, 'after a Boolean: the smlib WebAssembly is still not fetched');

  console.log('== three edges at a corner: the smlib engine');
  const c1 = await box('100, 0, 0', '50, 50, 50');
  const fx = await faceAt(c1, 0, 100), fy = await faceAt(c1, 1, 0), fz = await faceAt(c1, 2, 50);
  const t0 = Date.now();
  await click('[data-nurbs-start="solid.fillet_edges"]');
  for (const id of [fx, fy, fx, fz, fy, fz]) await pick(id);
  await opt('radius', '5');
  await page.waitForFunction(() => window.ccExactSolids.surfaces.smlibLoaded(), null, { timeout: 30000 });
  await click('[data-nurbs-run]');
  await page.waitForFunction(() => /done by the SMLib engine/.test(document.body.innerText), null, { timeout: 30000 });
  const fl = (await S()).at(-1), fv = await volume(fl.id), fexp = 124216.16864841618;
  ok(fetched(/vendor\/smlib\/.*\.wasm/).length === 1, 'the smlib WebAssembly was fetched when the fillet was started: ' + fetched(/vendor\/smlib/).join(', '));
  ok(fl.brep && fl.faces.length === 10 && fl.faces.filter((n) => /^fillet\.fillet:/.test(n)).length === 3 && fl.faces.some((n) => /^fillet\.corner:/.test(n)), `three rounds and a corner blend came back as exact named faces (${Date.now() - t0} ms): ` + fl.faces.filter((n) => /^fillet\./.test(n)).join(', '));
  ok(fv !== null && Math.abs(fv - fexp) / fexp < 1e-7, `exact volume ${fv} against ${fexp} (${fv === null ? 'not exact' : (Math.abs(fv - fexp) / fexp).toExponential(2)})`);

  await page.evaluate(async () => { try { await window.superWindow.addons.setEnabled('exact-solids', false); } catch (e) { /* left on in this throw-away context */ } });
  ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.join(' | ').slice(0, 400) : ''));
} catch (e) { fail++; console.log('  FAIL ' + (e && e.stack ? e.stack : e)); if (errors.length) console.log('    ' + errors.join('\n    ')); }
await browser.close(); await close();
console.log(`\n${fail ? 'FAILED' : 'ok'} - ${pass} passed, ${fail} failed (${((Date.now() - t00) / 1000).toFixed(1)} s)`);
process.exit(fail ? 1 : 0);
