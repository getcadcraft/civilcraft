#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test. MW.624: a profile drawn in the Profile view as the section of a beam and a column, in the real /lab/bimcraft page: the Beam and Column
 * tool rows offer "Drawn profile" and the project's profiles, place one of each with real clicks, edit the profile (both follow, one Undo), the structure schedules
 * list them, a profile in use cannot be taken away, saved and opened again.
 *   flock /var/lock/cadcraft-browser.lock nice -n 10 timeout 290 node tools/bimcraft-test/browser-profile-members.mjs   (as root; shots in tmp/shots/mw-bim-1209/) */
import { start } from './mw-bim-harness.mjs';
const T = await start('mwbim624', 'mw624');
const { page, ok, shot } = T;
page.setDefaultTimeout(60000);
const near = (a, b, e = 2) => Math.abs(a - b) <= e;
const E = '/assets/apps/bimcraft/dev/';
const tee = (f, w) => ({ id: 'tee', name: 'Tee', insert: [0, 0], face: 'left', loops: [[{ x: -f / 2, y: 0 }, { x: f / 2, y: 0 }, { x: f / 2, y: 50 }, { x: w / 2, y: 50 }, { x: w / 2, y: 300 }, { x: -w / 2, y: 300 }, { x: -w / 2, y: 50 }, { x: -f / 2, y: 50 }]] });
const save = (list) => page.evaluate(async ([E, list]) => { const SM = await import(E + 'sweeps-model.js'); window.bimcraftRes.api.commit(SM.saveProfilesOp(list), { label: 'Profiles' }); }, [E, list]);
const members = () => page.evaluate(async (E) => { const B = await import(E + 'model-beams.js'), C = await import(E + 'model-columns.js'), { ModelWriter } = await import(E + 'model-write.js'), ed = window.bimcraftRes.api.ed(), w = new ModelWriter(ed.W, ed.api, ed.mid); return { beams: B.readBeams(w).map((b) => ({ shape: b.shape, p: b.profileId, w: Math.round(b.width), d: Math.round(b.depth) })), cols: C.readColumns(w).map((c) => ({ shape: c.shape, p: c.profileId, w: Math.round(c.width), d: Math.round(c.depth) })) }; }, E);
try {
  await T.newPlan();
  await save([tee(200, 50)]); await T.settled(); await page.waitForTimeout(500);
  console.log('== 1. the Beam tool offers the drawn profile');
  await T.tool('beam'); await page.waitForTimeout(400);
  const kinds = await page.evaluate(() => [...document.querySelectorAll('[data-beam-kind] option')].map((o) => o.textContent));
  ok(kinds.includes('Drawn profile'), 'the beam kind list has Drawn profile', kinds);
  await page.selectOption('[data-beam-kind]', 'profile'); await page.waitForTimeout(300);
  const prof = await page.evaluate(() => ({ vis: !document.querySelector('[data-beam-profile]').closest('label').hidden, opts: [...document.querySelectorAll('[data-beam-profile] option')].map((o) => o.textContent), width: !document.querySelector('[data-beam-width]').closest('label').hidden }));
  ok(prof.vis && prof.opts.includes('Tee') && !prof.width, 'the profile list shows the project\'s profiles; the width box is hidden', prof);
  await page.selectOption('[data-beam-profile]', 'tee');
  await T.planClick(0, 0); await T.planClick(5000, 0); await T.settled(); await page.keyboard.press('Escape'); await page.waitForTimeout(500);
  console.log('== 2. the Column tool');
  await T.tool('column'); await page.waitForTimeout(400);
  await page.selectOption('[data-col-shape]', 'profile'); await page.waitForTimeout(300);
  ok(await page.evaluate(() => !document.querySelector('[data-col-profile]').closest('label').hidden && [...document.querySelectorAll('[data-col-profile] option')].some((o) => o.textContent === 'Tee')), 'the column shape list has Drawn profile and shows the profile list');
  await page.selectOption('[data-col-profile]', 'tee');
  await T.planClick(1500, 2500); await T.settled(); await page.keyboard.press('Escape'); await page.waitForTimeout(500);
  let M = await members();
  ok(M.beams.length === 1 && M.beams[0].shape === 'profile' && M.beams[0].p === 'tee' && near(M.beams[0].w, 200) && near(M.beams[0].d, 300), 'the beam placed with real clicks has the Tee section (200 x 300)', M);
  ok(M.cols.length === 1 && M.cols[0].shape === 'profile' && near(M.cols[0].w, 200), 'the column has it too', M.cols);
  await shot('1-placed');
  console.log('== 3. the schedules');
  await page.click('[data-model-layout="plan"]').catch(() => {}); await page.waitForTimeout(300);
  await page.evaluate(() => { const h = document.querySelector('[data-msched-sec] [data-af="closed"]'); if (h) h.click(); }); await page.waitForTimeout(200);
  await page.selectOption('[data-msched-kind]', 'beams'); await page.waitForTimeout(500);
  const rows = await page.evaluate(() => [...document.querySelectorAll('[data-msched] tbody tr')].map((tr) => [...tr.children].map((c) => c.textContent)));
  ok(rows.length === 1 && /Tee/.test(rows[0][0]) && rows[0][2] === '1' && /16'-5|5000|5 m|5\.0/.test(rows[0][3]) && /ft³|m³/.test(rows[0][4]), 'the beam schedule lists Concrete Tee: one, its length and volume', rows);
  console.log('== 4. the profile is edited: both follow');
  await save([tee(300, 80)]); await T.settled(); await page.waitForTimeout(800);
  M = await members();
  ok(near(M.beams[0].w, 300) && near(M.cols[0].w, 300), 'both are 300 wide now', M);
  await page.evaluate(() => document.querySelector('[data-undo]').click()); await T.settled(); await page.waitForTimeout(800);
  M = await members();
  ok(near(M.beams[0].w, 200) && near(M.cols[0].w, 200), 'one Undo takes them both back', M);
  console.log('== 5. a profile in use cannot go');
  const said = await page.evaluate(async (E) => { const SM = await import(E + 'sweeps-model.js'); try { window.bimcraftRes.api.ed().modelChange(SM.saveProfilesOp([])); return 'allowed'; } catch (e) { return e.key || e.message; } }, E);
  ok(said === 'sweep.err.usedby', 'taking the profile away is refused', said);
  console.log('== 6. saved and opened again');
  const bytes = await page.evaluate(() => Array.from(window.bimcraftRes.api.ed().save()));
  const text = Buffer.from(bytes).toString('latin1');
  ok(/IFCARBITRARYCLOSEDPROFILEDEF\(\.AREA\.,'Concrete Tee'/.test(text), 'the saved IFC has the drawn section as an arbitrary closed profile');
  await T.load(Buffer.from(bytes), 'pm.ifc'); await page.waitForTimeout(1500);
  const back = await page.evaluate(async (E) => { const B = await import(E + 'model-beams.js'), { ModelWriter } = await import(E + 'model-write.js'), ed = window.bimcraftLive.editor, w = new ModelWriter(ed.W, ed.api, ed.mid); return B.readBeams(w).map((b) => [b.shape, b.profileId]); }, E);
  ok(back.length === 1 && back[0][0] === 'profile' && back[0][1] === 'tee', 'opened again: the beam still has its profile', back);
} catch (e) { ok(false, 'threw ' + String(e.stack || e.message || e).slice(0, 500)); }
await T.finish();
