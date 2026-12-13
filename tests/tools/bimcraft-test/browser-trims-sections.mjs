#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test. MW.624 lane 2: a room with a skirting and a cornice from drawn profiles; a section across the wall cuts both to their true shapes, hatched
 * (on screen, on the sheet's input, as PDF primitives); plan Show trims off / on / Undo; a railing given a round profile, the profile edited (the rail follows), and deleting
 * the profile is refused naming the railing. Against the lab.
 *   flock /var/lock/cadcraft-browser.lock nice -n 10 timeout 290 node tools/bimcraft-test/browser-trims-sections.mjs   (as root; shots in tmp/shots/mw-bim-1209/) */
import { start } from './mw-bim-harness.mjs';
const T = await start('mwbim624b', 'mw624b');
const { page, ok, shot } = T;
page.setDefaultTimeout(60000);
const E = '/assets/apps/bimcraft/dev/';
try {
  await T.newPlan();
  console.log('== a room, two drawn profiles, a skirting and a cornice');
  const G = await page.evaluate(async (E) => {
    const R4 = (x0, y0, x1, y1) => [[{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }]], circle = (r) => [Array.from({ length: 16 }, (_, i) => ({ x: r * Math.cos(i * Math.PI / 8), y: r * Math.sin(i * Math.PI / 8) }))];
    const OPS = await import(E + 'model-ops.js'), SM = await import(E + 'sweeps-model.js'), RS = await import(E + 'res-sheets.js'), { ModelWriter } = await import(E + 'model-write.js'), PR = await import(E + 'profiles.js');
    const A = window.bimcraftRes.api, L = OPS.snapshotModel(A.ed()).levels[0];
    A.commit(OPS.drawWalls({ storey: L.guid, segs: [{ a: [0, 0], b: [6000, 0] }, { a: [6000, 0], b: [6000, 4000] }, { a: [6000, 4000], b: [0, 4000] }, { a: [0, 4000], b: [0, 0] }], typeKey: 'ext-2x6', height: 2700, extSide: 'right' }), { label: 'Walls' });
    await new Promise((r) => setTimeout(r, 1500));
    A.commit(SM.saveProfilesOp([{ id: 'skirt', name: 'My skirting', loops: R4(0, 0, 20, 120), insert: [0, 0], face: 'left' }, { id: 'corn', name: 'My cornice', loops: R4(0, -70, 70, 0), insert: [0, 0], face: 'left' }, { id: 'round', name: 'Round rail', loops: circle(25), insert: [0, 0], face: 'left' }]), { label: 'Profiles' });
    await new Promise((r) => setTimeout(r, 800));
    const ed = A.ed(), w = new ModelWriter(ed.W, ed.api, ed.mid), sp = A.S.data.derived.spaces[0], prof = (id) => SM.allProfiles(w).find((p) => p.id === id);
    A.commit(SM.addSweep({ mode: 'room', host: sp.guid, where: 'foot', profile: prof('skirt'), material: 'Oak', stop: false }), { label: 'Skirting' });
    A.commit(SM.addSweep({ mode: 'room', host: sp.guid, where: 'top', profile: prof('corn'), material: 'Gypsum plaster', stop: false }), { label: 'Cornice' });
    A.commit(RS.placeSectionLine({ guid: '0Tr624Section000000001', level: L.guid, a: [3000, -1500], b: [3000, 5500] }), { label: 'Section' });
    return { level: L.guid };
  }, E);
  await T.settled(); await page.waitForTimeout(1500);
  const sw = await page.evaluate(async (E) => { const SM = await import(E + 'sweeps-model.js'), { ModelWriter } = await import(E + 'model-write.js'), ed = window.bimcraftRes.api.ed(); return SM.readSweeps(new ModelWriter(ed.W, ed.api, ed.mid)).map((s) => [s.profileId, s.state, Math.round(s.length)]); }, E);
  ok(sw.length === 2 && sw.every((s) => s[1] === 'ok' && s[2] > 15000), 'the skirting and the cornice run round the room', sw);

  console.log('== 1. the section across the walls: the true cut shapes, hatched');
  const cuts = () => page.evaluate(async (E) => {
    const A = window.bimcraftRes.api, input = A.ask('sheetInput'), sec = (input?.sections || []).find((x) => x.ref === '0Tr624Section000000001');
    const W = await import(E + 'wall-section-graphics.js');
    const trims = (sec?.view?.cuts || []).filter((c) => c.trim);   // two elements (skirting, cornice), each cut on both walls: two loops
    const box = (lp) => { const xs = lp.map((q) => q[0]), ys = lp.map((q) => q[1]); return [Math.round(Math.max(...xs) - Math.min(...xs)), Math.round(Math.max(...ys) - Math.min(...ys))]; };
    const prim = trims[0] ? W.cutFaceItems(trims[0], (p) => p, 50) : [];
    return { has: !!sec, n: (sec?.view?.cuts || []).length, trims: trims.length, boxes: trims.flatMap((c) => c.loops.map(box)), hatch: trims.map((c) => c.layers[0].hatch.length), prim: prim.map((i) => i.t) };
  }, E);
  await page.evaluate(() => window.bimcraftRes.api.ask('sheetInput')); await page.waitForTimeout(600);
  let C = await cuts();
  ok(C.has && C.trims === 2 && C.boxes.length === 4, 'the section line crosses the south and north walls: the skirting and the cornice are each cut twice', C);
  ok(C.boxes.filter((b) => b[0] === 20 && b[1] === 120).length === 2 && C.boxes.filter((b) => b[0] === 70 && b[1] === 70).length === 2, 'each cut is its profile\'s true shape (20 x 120 and 70 x 70)', C.boxes);
  ok(C.hatch.every((n) => n >= 16), 'every one is hatched (both shapes of each)', C.hatch);
  ok(C.prim.includes('fill') && C.prim.includes('line') && C.prim.some((t) => /hatch|line|fill/.test(t)), 'the sheet and PDF get paper primitives for it (fill, hatch lines, outline)', C.prim);
  await page.evaluate(() => window.bimcraftElevEdit.open('section:0Tr624Section000000001'));
  await page.waitForFunction(() => document.querySelectorAll('[data-ev-svg] .ev-cut').length > 0, null, { timeout: 30000 }); await page.waitForTimeout(500);
  const scr = await page.evaluate(() => ({ cuts: document.querySelectorAll('[data-ev-svg] .ev-cut').length, hatch: document.querySelectorAll('[data-ev-svg] [data-ev-trim-hatch]').length }));
  ok(scr.hatch === 2 && scr.cuts >= 6, 'on screen: the two trims are hatched among the cut walls (each cut twice)', scr);
  await shot('1-section');
  await page.evaluate(() => window.bimcraftElevEdit.close()); await page.waitForTimeout(300);

  console.log('== 2. plan: Show trims off and on');
  const segs = () => page.evaluate(() => { const s = window.bimcraftPlan.view.scene; return [...(s.below || []), ...(s.above || [])].filter((b) => b.key === -2).reduce((n, b) => n + b.segs.length / 4, 0); });
  await page.evaluate(() => window.bimcraftRes.api.ask?.('planView')).catch(() => {});
  await page.waitForSelector('[data-sw-showtrims]', { state: 'attached', timeout: 20000 });
  ok(await page.isChecked('[data-sw-showtrims]') && await segs() >= 16, 'Show trims is on by default: the trims are drawn on the plan', await segs());
  await shot('2-trims-on');
  await page.click('[data-sw-showtrims]'); await T.settled(); await page.waitForTimeout(800);
  ok(!(await page.isChecked('[data-sw-showtrims]')) && await segs() === 0, 'off: no trim outline on the plan', await segs());
  await shot('2b-trims-off');
  await page.click('[data-sw-showtrims]'); await T.settled(); await page.waitForTimeout(800);
  ok(await page.isChecked('[data-sw-showtrims]') && await segs() >= 16, 'on again: they are back', await segs());
  await page.click('[data-sw-showtrims]'); await T.settled(); await page.waitForTimeout(600);
  await page.evaluate(() => document.querySelector('[data-undo]').click()); await T.settled(); await page.waitForTimeout(800);
  ok(await page.isChecked('[data-sw-showtrims]') && await segs() >= 16, 'Off, then one Undo: they are back (one step)', await segs());

  console.log('== 3. a railing with a round profile');
  await page.evaluate(async ([E, level]) => { const RL = await import(E + 'res-railing.js'); window.bimcraftRes.api.commit(RL.placeRailing({ level, points: [[0, -2000], [4000, -2000]] }), { label: 'Railing' }); }, [E, G.level]);
  await T.settled(); await page.waitForTimeout(800);
  await T.tool('select').catch(() => {});
  await T.planClick(2000, -2000); await page.waitForTimeout(800);
  const has = await page.waitForSelector('[data-mp-rlprofile]', { timeout: 8000 }).then(() => true, () => false);
  ok(has, 'the railing\'s properties offer a Rail section');
  if (has) {
    const opts = await page.evaluate(() => [...document.querySelectorAll('[data-mp-rlprofile] option')].map((o) => o.textContent));
    ok(opts.includes('Round rail') && opts[0] === 'Square (plain)', 'the list has the plain square and the project\'s profiles', opts);
    await page.selectOption('[data-mp-rlprofile]', 'round'); await T.settled(); await page.waitForTimeout(800);
  }
  const rail = () => page.evaluate(async (E) => { const RL = await import(E + 'res-railing.js'), { ModelWriter } = await import(E + 'model-write.js'), ed = window.bimcraftRes.api.ed(), w = new ModelWriter(ed.W, ed.api, ed.mid), r = RL.readRailings(w)[0]; return { p: r.profileId, key: String(w.readPset(r.id, 'CadCraft_Railing').ProfileKey || ''), ifc: /IFCARBITRARYCLOSEDPROFILEDEF\(\.AREA\.,'Steel Round rail'/.test(new TextDecoder('latin1').decode(ed.save())) }; }, E);
  let r0 = await rail();
  ok(r0.p === 'round' && r0.ifc, 'the rail is the round profile, in the IFC as an arbitrary closed profile', r0);
  await page.evaluate(async (E) => { const circle = (r) => [Array.from({ length: 16 }, (_, i) => ({ x: r * Math.cos(i * Math.PI / 8), y: r * Math.sin(i * Math.PI / 8) }))]; const SM = await import(E + 'sweeps-model.js'), { ModelWriter } = await import(E + 'model-write.js'), ed = window.bimcraftRes.api.ed(), w = new ModelWriter(ed.W, ed.api, ed.mid); const own = SM.readProfiles(w).filter((p) => p.id !== 'round'); window.bimcraftRes.api.commit(SM.saveProfilesOp([...own, { id: 'round', name: 'Round rail', loops: circle(40), insert: [0, 0], face: 'left' }]), { label: 'Profiles' }); }, E);
  await T.settled(); await page.waitForTimeout(800);
  const r1 = await rail();
  ok(r1.key !== r0.key, 'the profile is edited: the rail follows', [r0.key.length, r1.key.length]);

  console.log('== 4. deleting a profile in use is refused, naming the railing');
  await page.evaluate(() => document.querySelector('[data-sweeps-open]').click());
  await page.waitForSelector('[data-sweeps]:not([hidden]) [data-sw-profile="round"]');
  await page.click('[data-sw-profile="round"]'); await page.waitForTimeout(300);
  await page.evaluate(() => { const o = console.error; console.error = (...a) => { if (/sweep\.err\.usedby/.test(String(a[0]?.message || a[0]))) return; o(...a); }; });   // the refusal is logged by the app; it is the expected one
  await page.click('[data-sw-delprofile]'); await page.waitForTimeout(800);
  const err = await page.evaluate(() => document.querySelector('[data-sw-err]')?.textContent || '');
  ok(/Still used by/.test(err) && /Guard|Rail/i.test(err) && !/\{names\}/.test(err), 'the refusal names the railing', err);
  await shot('4-refused');
  await page.evaluate(() => window.bimcraftSweeps.close());
} catch (e) { ok(false, 'threw ' + String(e.stack || e.message || e).slice(0, 600)); }
await T.finish();
