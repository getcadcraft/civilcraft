#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test. MW.1081: Precast shape… in Profiles and sweeps, in the real /lab/bimcraft page: a double tee added with typed sizes (one Undo takes it away),
 * used as the section of a 12 m beam (area, volume), a hollow-core plank, all six kinds at their start values, a refused width, saved and opened again, an inverted tee as a column.
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw1081 --lab --timeout 600 -- tools/bimcraft-test/browser-precast-shapes.mjs */
import { start } from './mw-bim-harness.mjs';
const T = await start('mw1081', 'mw1081');
const { page, ok, shot } = T;
page.setDefaultTimeout(60000);
const near = (a, b, e) => Math.abs(a - b) <= e;
const E = '/assets/apps/bimcraft/dev/';
const profiles = () => page.evaluate(async (E) => { const SM = await import(E + 'sweeps-model.js'), { ModelWriter } = await import(E + 'model-write.js'), ed = window.bimcraftRes.api.ed(); return SM.readProfiles(new ModelWriter(ed.W, ed.api, ed.mid)).map((p) => ({ id: p.id, name: p.name, loops: p.loops.length, pts: p.loops[0].length, face: p.face, note: p.note })); }, E);
const members = () => page.evaluate(async (E) => { const B = await import(E + 'model-beams.js'), C = await import(E + 'model-columns.js'), { ModelWriter } = await import(E + 'model-write.js'), ed = window.bimcraftRes.api.ed(), w = new ModelWriter(ed.W, ed.api, ed.mid); return { beams: B.readBeams(w).map((b) => ({ p: b.profileId, w: b.width, d: b.depth, len: b.len })), cols: C.readColumns(w).map((c) => ({ p: c.profileId, w: c.width, d: c.depth })) }; }, E);
const openPanel = async () => { if (!(await page.isVisible('[data-sweeps]:not([hidden]) [data-sw-precast-open]'))) { await page.evaluate(() => document.querySelector('[data-sweeps-open]').click()); await page.waitForSelector('[data-sweeps]:not([hidden]) [data-sw-precast-open]'); } };
const closePanel = () => page.evaluate(() => window.bimcraftSweeps.close?.()).then(() => page.waitForTimeout(300));
const setField = async (id, v) => { await page.fill(`[data-sw-pc-f="${id}"]`, v); await page.press(`[data-sw-pc-f="${id}"]`, 'Tab'); await page.waitForTimeout(150); };
const pcState = () => page.evaluate(() => ({ area: document.querySelector('[data-sw-pc-area]')?.textContent, name: document.querySelector('[data-sw-pc-name]')?.value, addOff: document.querySelector('[data-sw-pc-add]')?.disabled, paths: document.querySelectorAll('[data-sw-precast-view] path').length, subpaths: (document.querySelector('[data-sw-precast-view] path')?.getAttribute('d') || '').split('M').length - 1 }));
const addKind = async (kind) => { await openPanel(); if (!(await page.isVisible('[data-sw-precast]'))) await page.click('[data-sw-precast-open]'); await page.selectOption('[data-sw-pc-kind]', kind); await page.waitForTimeout(200); const s = await pcState(); await page.click('[data-sw-pc-add]'); await T.settled(); await page.waitForTimeout(500); return s; };
try {
  await T.newPlan();
  console.log('== 1. Double tee, Goal sizes, Add');
  await openPanel();
  await page.click('[data-sw-precast-open]'); await page.waitForSelector('[data-sw-precast]');
  const s0 = await pcState();
  console.log('   form at start values:', JSON.stringify(s0));
  await setField('width', '2400 mm'); await setField('depth', '600 mm'); await setField('flange', '50 mm'); await setField('stemfoot', '120 mm'); await setField('stemtop', '200 mm'); await setField('spacing', '1200 mm');
  const s1 = await pcState();
  ok(/Double tee 2400 x 600/.test(s1.name) && !s1.addOff && s1.paths === 1, 'name pre-filled "Double tee 2400 x 600", Add on, picture drawn', s1);
  await shot('1-form'); 
  await page.click('[data-sw-pc-add]'); await T.settled(); await page.waitForTimeout(600);
  let P = await profiles();
  ok(P.length === 1 && P[0].name === 'Double tee 2400 x 600' && P[0].pts === 12 && P[0].face === 'top', 'the profile is kept: 12 outline points (two stems), face top', P);
  const listed = await page.evaluate(() => [...document.querySelectorAll('[data-sw-profile]')].map((e) => ({ t: e.textContent, sel: e.getAttribute('aria-selected') })));
  ok(listed.some((l) => /Double tee 2400 x 600/.test(l.t) && l.sel === 'true'), 'listed and selected', listed);
  await shot('2-added');
  await page.evaluate(() => document.querySelector('[data-undo]').click()); await T.settled(); await page.waitForTimeout(600);
  ok((await profiles()).length === 0, 'one Undo removes it');
  await page.evaluate(() => document.querySelector('[data-redo]')?.click()); await T.settled(); await page.waitForTimeout(600);
  P = await profiles();
  if (P.length !== 1) { await openPanel(); if (!(await page.isVisible('[data-sw-precast]'))) await page.click('[data-sw-precast-open]'); await page.click('[data-sw-pc-add]'); await T.settled(); await page.waitForTimeout(600); P = await profiles(); }
  const dtId = P[0].id;

  console.log('== 2. a 12 m beam of it');
  await closePanel();
  await T.tool('beam'); await page.waitForTimeout(400);
  await page.selectOption('[data-beam-kind]', 'profile'); await page.waitForTimeout(300);
  await page.selectOption('[data-beam-profile]', dtId);
  await page.evaluate(() => window.bimcraftPlan.view.fit?.()); await page.waitForTimeout(300);
  await T.planClick(0, 0); await T.planClick(12000, 0); await T.settled(); await page.keyboard.press('Escape'); await page.waitForTimeout(500);
  if (!(await members()).beams.length) {   // 12 m may lie outside the small plan view: place it through the same operation the tool uses
    console.log('   (the 12 m click was outside the view: placed through placeBeams)');
    await page.evaluate(async ([E, id]) => { const B = await import(E + 'model-beams.js'); window.bimcraftRes.api.commit(B.placeBeams({ storey: window.bimcraftPlan.state.data.levels[0].guid, segs: [{ a: [0, 0], b: [12000, 0] }], shape: 'profile', profileId: id, material: 'concrete' }), { label: 'Beam' }); }, [E, dtId]);
    await T.settled(); await page.waitForTimeout(500);
  }
  let M = await members();
  ok(M.beams.length === 1 && near(M.beams[0].w, 2400, 1) && near(M.beams[0].d, 600, 1) && near(M.beams[0].len, 12000, 5), 'beam 2400 x 600, 12 m long', M);
  await page.evaluate(() => document.querySelector('[data-mtool="select"]')?.click()); await page.waitForTimeout(200);
  await T.planClick(6000, 0); await page.waitForTimeout(700);
  const props = await page.evaluate(() => document.querySelector('[data-props]')?.textContent || '');
  const flat = props.replace(/\s+/g, ' ');
  console.log('   properties area/volume text:', (flat.match(/(Section area|Cross[- ]section area|Area|Net volume|Volume)[^A-Za-z]{0,30}[^ ]* ?[^ ]*/gi) || []).join(' | '), '| ...', flat.slice(flat.indexOf('Length'), flat.indexOf('Length') + 260));
  const bytes0 = await page.evaluate(() => Array.from(window.bimcraftRes.api.ed().save()));
  const text0 = Buffer.from(bytes0).toString('latin1');
  const area0 = [...text0.matchAll(/IFCQUANTITYAREA\('CrossSectionArea',\$,\$,([0-9.E+-]+)/g)].map((m) => Number(m[1]));
  const vol0 = [...text0.matchAll(/IFCQUANTITYVOLUME\('NetVolume',\$,\$,([0-9.E+-]+)/g)].map((m) => Number(m[1]));
  ok(area0.some((a) => near(a, 0.296, 0.296e-3)) && vol0.some((v) => near(v, 3.552, 3.552e-3)), 'CrossSectionArea 0.296 m2 (within 0.1 %) and NetVolume 3.552 m3 = area x 12 m in the file', [area0, vol0]);
  ok(/olume/i.test(flat) && /rea/i.test(flat), 'Properties lists an area and a volume (figures in the log line above)');
  await shot('3-beam');

  console.log('== 3. Hollow-core plank 1200 x 200, 6 cores of 150');
  await openPanel();
  await page.click('[data-sw-precast-open]').catch(() => {}); if (!(await page.isVisible('[data-sw-precast]'))) await page.click('[data-sw-precast-open]');
  await page.selectOption('[data-sw-pc-kind]', 'hollowcore'); await page.waitForTimeout(200);
  await setField('width', '1200 mm'); await setField('depth', '200 mm'); await setField('cores', '6'); await setField('core', '150 mm');
  const sh = await pcState();
  const circle6 = 1200 * 200 - 6 * Math.PI * 75 * 75;
  const areaTxt = sh.area || '';
  console.log('   hollow-core form:', JSON.stringify(sh), 'hand area mm2', circle6.toFixed(0));
  ok(sh.paths === 1 && sh.subpaths === 7 && !sh.addOff && /Hollow-core plank 1200 x 200/.test(sh.name), 'seven loops in the picture (outline + six cores), name 1200 x 200', sh);
  await page.click('[data-sw-pc-add]'); await T.settled(); await page.waitForTimeout(600);
  P = await profiles();
  const hc = P.find((p) => /Hollow-core/.test(p.name));
  ok(hc && hc.loops === 7, 'saved with the six cores as holes', hc);
  await closePanel();
  await T.tool('beam'); await page.waitForTimeout(300);
  await page.selectOption('[data-beam-kind]', 'profile'); await page.waitForTimeout(200); await page.selectOption('[data-beam-profile]', hc.id);
  await T.planClick(0, 3000); await T.planClick(6000, 3000); await T.settled(); await page.keyboard.press('Escape'); await page.waitForTimeout(500);
  const bytes1 = await page.evaluate(() => Array.from(window.bimcraftRes.api.ed().save()));
  const text1 = Buffer.from(bytes1).toString('latin1');
  ok(/IFCARBITRARYPROFILEDEFWITHVOIDS/.test(text1), 'IFC: the plank section is written with voids (cores open)');
  const areas1 = [...text1.matchAll(/IFCQUANTITYAREA\('CrossSectionArea',\$,\$,([0-9.E+-]+)/g)].map((m) => Number(m[1]));
  ok(areas1.some((a) => near(a, circle6 / 1e6, circle6 / 1e6 * 0.005)), 'plank CrossSectionArea within 0.5 % of rectangle less six circles', [areas1, circle6 / 1e6]);

  console.log('== 4. all six kinds add at their start values; 4200 wide refused');
  for (const k of ['singletee', 'invertedtee', 'ledger', 'igirder']) { const s = await addKind(k); ok(!s.addOff && s.paths === 1, k + ' form valid at start values', s); }
  P = await profiles();
  ok(P.length === 6, 'six profiles in the project: ' + P.map((p) => p.name).join(' | '), P);
  await openPanel(); if (!(await page.isVisible('[data-sw-precast]'))) await page.click('[data-sw-precast-open]');
  await page.selectOption('[data-sw-pc-kind]', 'doubletee'); await page.waitForTimeout(200);
  await setField('width', '4200 mm');
  const sr = await pcState();
  ok(sr.addOff && /wider than 4 m/.test(sr.area || ''), 'a 4200 wide double tee is refused with its reason and Add stays off', sr);
  await shot('4-refused');
  await page.click('[data-sw-pc-cancel]'); await page.waitForTimeout(200);
  ok(!(await page.isVisible('[data-sw-precast]')), 'Cancel closes the form');

  console.log('== 5. an inverted tee as a column; save and open again');
  const it = P.find((p) => /Inverted tee/.test(p.name));
  await closePanel();
  await T.tool('column'); await page.waitForTimeout(300);
  await page.selectOption('[data-col-shape]', 'profile'); await page.waitForTimeout(200); await page.selectOption('[data-col-profile]', it.id);
  await T.planClick(2000, 5000); await T.settled(); await page.keyboard.press('Escape'); await page.waitForTimeout(500);
  M = await members();
  ok(M.cols.length === 1 && M.cols[0].p === it.id && near(M.cols[0].w, 600, 1.5), 'the column takes the inverted tee (600 wide)', M.cols);
  const bytes = await page.evaluate(() => Array.from(window.bimcraftRes.api.ed().save()));
  await T.load(Buffer.from(bytes), 'precast.ifc'); await page.waitForTimeout(1500);
  const back = await page.evaluate(async (E) => { const B = await import(E + 'model-beams.js'), C = await import(E + 'model-columns.js'), SM = await import(E + 'sweeps-model.js'), { ModelWriter } = await import(E + 'model-write.js'), ed = window.bimcraftLive.editor, w = new ModelWriter(ed.W, ed.api, ed.mid); return { p: SM.readProfiles(w).map((p) => p.name), b: B.readBeams(w).map((b) => [b.profileId, Math.round(b.width), Math.round(b.len)]), c: C.readColumns(w).map((c) => c.profileId) }; }, E);
  ok(back.p.length === 6 && back.b.length === 2 && back.c.length === 1, 'opened again: six profiles, two beams, one column', back);
  ok(back.b.some((b) => b[1] === 2400 && near(b[2], 12000, 5)), 'the 12 m double tee beam is as before', back.b);

  console.log('== 6. a section line through the hollow-core plank (in the reopened model)');
  const SEC = '1PrecastSectionTest00000';
  const pl = await page.evaluate(async ([E, SEC]) => {
    const RS = await import(E + 'res-sheets.js'), OPS = await import(E + 'model-ops.js'), PR = await import(E + 'profiles.js'), A = window.bimcraftRes?.api;
    if (!A) return { err: 'no bimcraftRes' };
    const lv = OPS.snapshotModel(A.ed()).levels[0].guid;
    A.commit(RS.placeSectionLine({ guid: SEC, level: lv, a: [3000, 1500], b: [3000, 4500], look: 'left' }), { label: 'Section' });
    const t0 = Date.now(); let found = null;
    while (Date.now() - t0 < 30000) { const sec = (A.ask('sheetInput')?.sections || []).find((x) => x.ref === SEC); const cuts = sec?.view?.cuts || []; if (cuts.some((c) => (c.loops || []).length >= 7)) { found = sec; break; } await new Promise((r) => setTimeout(r, 1000)); }
    const sec = found || (A.ask('sheetInput')?.sections || []).find((x) => x.ref === SEC);
    return { has: !!sec, cuts: (sec?.view?.cuts || []).map((c) => ({ key: c.key, loops: (c.loops || []).length, hatch: (c.layers?.[0]?.hatch || []).length, trim: c.trim || '', inCores: (() => { const h = c.layers?.[0]?.hatch || []; let n = 0; for (let i = 0; i + 3 < h.length; i += 4) for (const l of (c.loops || []).slice(1)) if (PR.inRing([(h[i] + h[i + 2]) / 2, (h[i + 1] + h[i + 3]) / 2], l)) n++; return n; })() })) };
  }, [E, SEC]);
  console.log('   section cuts:', JSON.stringify(pl));
  const pk = pl.cuts?.find((c) => c.loops === 7);
  ok(!!pk && pk.trim === 'beam' && pk.hatch > 8 && pk.inCores === 0, 'a section line cuts the plank: outline and six open cores, hatched by material, no hatch inside the cores', pl);
} catch (e) { ok(false, 'threw ' + String(e.stack || e.message || e).slice(0, 600)); }
await T.finish();
