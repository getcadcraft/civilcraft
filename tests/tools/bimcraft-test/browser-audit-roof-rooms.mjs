/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-audit-roof-rooms.mjs: the two geometry audit checks on the real /lab page (market watch row MW.196). Run as root:
 * node tools/bimcraft-test/browser-audit-roof-rooms.mjs [--shots <dir>]. Built on bk-page.mjs. The model is made by checks10-test.mjs
 * (MW196_FIXTURE): a one-room 5 x 4 m house on level 1, its four walls attached to a gable roof that sits on the same plan on level 2,
 * a drawn floor with a 3 x 2 m corner beside the house, and two rooms from "another program" on level 3 that overlap by 2 m².
 * Everything after opening it is done on the page: the roof is made shorter by dragging the level-2 end wall, then deleted.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { openLab, REPO } from './bk-page.mjs';

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'bim-audit196-'));
const FIXTURE = path.join(TMP, 'audit-roof-rooms.ifc');
// checks10 exits non-zero when any of its other checks fails: the fixture is what matters here
try { execFileSync('node', [path.join(REPO, 'bin/test-bimcraft.mjs'), '--checks10'], { env: { ...process.env, MW196_FIXTURE: FIXTURE }, stdio: 'pipe', timeout: 200000 }); } catch (e) { /* see above */ }
if (!fs.existsSync(FIXTURE)) { console.error('no fixture made'); process.exit(1); }

const L = await openLab({ tag: 'bimaudit196', units: 'mm', viewport: { width: 1600, height: 1200 } });
const { page, ok } = L;
const list = () => page.evaluate(() => window.ccProblems.store.list({}).filter((p) => p.id.startsWith('bimcraft.audit:') && !p.accepted).map((p) => ({ id: p.id, code: p.code, text: p.text, found: p.found?.value, at: p.where?.at || null, about: p.about.map((a) => a.id) })));
const sumOf = (set) => page.evaluate((s) => { const li = document.querySelector(`[data-audit-sum="${s}"]`); return li ? { found: Number(li.dataset.found), text: li.textContent } : null; }, set);
const openAudit = async () => { await page.evaluate(() => document.querySelector('[data-audit-open]').click()); await page.waitForSelector('[data-audit-run]', { state: 'attached' }); };
const only = async (...sets) => { await openAudit(); await page.evaluate((want) => { for (const s of [...document.querySelectorAll('[data-audit-set]')].map((b) => b.dataset.auditSet)) { const b = document.querySelector(`[data-audit-set="${s}"]`); if (b.checked !== want.includes(s)) b.click(); } }, sets); };
const runAudit = async () => { await openAudit(); await page.evaluate(() => { document.querySelector('[data-status]').textContent = ''; document.querySelector('[data-audit-run]').click(); }); await L.waitStatus(/^Audit done/); };
/** Click a finding's line in the Problems panel. */
const clickFinding = async (id) => {
  await page.evaluate(() => window.ccProblems.open());
  await page.waitForSelector('[data-problem]', { state: 'attached' });
  await page.evaluate((i) => { const row = document.querySelector(`[data-problem="${CSS.escape(i)}"]`); (row.querySelector('.ccp-text, button, a') || row).click(); }, id);
  await page.waitForTimeout(600);
};
const status = () => page.textContent('[data-status]');

try {
  await page.setInputFiles('[data-file]', FIXTURE);
  await L.waitStatus(/^Opened /, 120000);
  if (!(await page.evaluate(() => !!window.bimcraftPlan?.state?.on))) await page.click('[data-model-toggle]');
  await page.waitForFunction(() => window.bimcraftPlan?.state?.on && window.bimcraftPlan.state.data?.walls?.length === 8, null, { timeout: 120000 });
  await L.settled();

  console.log('== 1. walls attached to a roof');
  await openAudit();
  ok(await page.locator('[data-audit-set]').count() === 8 && await page.evaluate(() => ['roofcover', 'roomarea'].every((s) => document.querySelector(`[data-audit-set="${s}"]`).checked)), 'the Audit section has eight rule sets; the two new ones are ticked');
  const words = await page.textContent('[data-audit]');
  ok(/Walls attached to a roof/.test(words) && /Room area on a floor/.test(words) && /Smallest floor area to list \(m²\)/.test(words), 'their names and the smallest-size field are worded');
  await only('roofcover');
  await runAudit();
  let a = await list();
  ok(a.length === 0 && (await sumOf('roofcover')).found === 0, 'four walls under their gable roof: nothing found', JSON.stringify(a));
  await L.shot('audit196-01-clean');

  // shorten the roof: on level 2, drag the end wall (x = 5000) 1.1 m west
  const lv = await page.evaluate(() => window.bimcraftPlan.state.data.levels.map((l) => ({ id: l.id, guid: l.guid, name: l.name })));
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(400);
  const picked = await page.evaluate((v) => {
    for (const sel of document.querySelectorAll('select')) { const o = [...sel.options].find((x) => x.textContent.trim().startsWith(v.name)); if (o && sel.offsetParent) { sel.value = o.value; sel.dispatchEvent(new Event('change', { bubbles: true })); return sel.outerHTML.slice(0, 120); } }
    return '';
  }, lv[1]);
  console.log('       level picked with ' + picked);
  await L.settled();
  await L.frame(-500, -500, 6500, 4500);
  await L.mouseClick(5000, 2000);
  await page.waitForTimeout(300);
  const from = await L.at(5000, 2000), to = await L.at(3900, 2000);
  await page.mouse.move(from[0], from[1], { steps: 3 });
  await page.mouse.down();
  await page.mouse.move(to[0], to[1], { steps: 12 });
  await page.mouse.up();
  await page.waitForTimeout(800);
  await L.settled();
  const ends = (await L.walls()).filter((w) => w.storey === lv[1].id && Math.abs(w.a[0] - w.b[0]) < 1).map((w) => Math.round(w.a[0])).sort((x, y) => x - y);
  ok(ends.length === 2 && Math.abs(ends[1] - 3900) <= 30, 'the level-2 end wall is dragged to about 3.9 m; the roof follows its walls', JSON.stringify(ends) + ' ' + (await status()));
  await L.shot('audit196-02-dragged');
  await runAudit();
  a = await list();
  const part = a.filter((p) => p.code === 'audit.roof.part'), bare = a.filter((p) => p.code === 'audit.roof.bare');
  ok(part.length === 2 && bare.length === 1 && a.length === 3 && part.every((p) => Math.abs(p.found - 1000) <= 40), 'two side walls partly covered with about 1.0 m uncovered, the end wall not covered', JSON.stringify(a.map((p) => p.text)));
  console.log('       ' + a.map((p) => p.text).join('\n       '));
  await page.click('[data-model-layout="3d"]').catch(() => {});
  await page.waitForTimeout(500);
  ok(a.every((p) => / mm\b/.test(p.text)), 'the lengths carry their unit', a[0]?.text);
  if (bare[0]) {
    await clickFinding(bare[0].id);
    // the pick and the zoom are drawn on the canvas: audit196-03-short-roof.png is the picture to look at
    ok(await page.locator('.ccp-row.is-shown').count() === 1, 'a click on the finding shows it (the wall is picked and zoomed to: see the picture)');
  }
  await L.shot('audit196-03-short-roof');

  console.log('== 2. the roof deleted');
  await page.evaluate(() => { const r = window.bimcraftPlan.state.data.derived.roofs[0], kb = window.bimcraftRes.api.kb(); window.bimcraftVis.pick([r.id, ...(r.parts || [])].map((i) => kb + i)); });
  await page.waitForTimeout(500);
  await page.keyboard.press('Delete');
  await page.waitForTimeout(800);
  await L.settled();
  const roofs = await page.evaluate(() => { const e = window.bimcraftRes.api.ed(); return e.api.GetLineIDsWithType(e.mid, e.W.IFCROOF).size(); });
  ok(roofs === 0, 'the roof is deleted on the page', roofs + ' ' + (await status()));
  await runAudit();
  a = await list();
  ok(a.length === 4 && a.every((p) => p.code === 'audit.roof.gone'), 'the four walls are listed as attached to a roof that is gone', JSON.stringify(a.map((p) => p.text)));

  console.log('== 3. room area on a floor');
  await only('roomarea');
  await runAudit();
  a = await list();
  const free = a.find((p) => p.code === 'audit.floor.unclaimed'), over = a.find((p) => p.code === 'audit.floor.overlap');
  console.log('       ' + a.map((p) => p.text).join('\n       '));
  ok(a.length === 2 && over?.found === 2 && /2\.00 m²/.test(over.text) && over.about.length === 2, 'the two overlapping rooms are listed with 2.00 m²', JSON.stringify(a));
  ok(free?.found === 6 && /6\.00 m²/.test(free.text) && Array.isArray(free.at), 'the 3 x 2 m corner, 6.00 m², belongs to no room', JSON.stringify(free));
  if (free) { await page.click('[data-model-layout="3d"]').catch(() => {}); await page.waitForTimeout(400); await clickFinding(free.id); console.log('       status after the click: ' + (await status()) + ' · place: ' + JSON.stringify(free.at)); }
  await L.shot('audit196-04-floor');

  console.log('== 4. accepted with a reason; the smallest size');
  const accepted = await page.evaluate((id) => !!window.ccProblems.store.accept(id, { by: 'Test', reason: 'a terrace' }), free.id);
  await runAudit();
  a = await list();
  const rep = await page.evaluate(() => window.ccProblems.report().rows.filter((r) => r.status === 'accepted' && r.id.startsWith('bimcraft.audit:')).map((r) => r.reason));
  ok(accepted && a.length === 1 && a[0].code === 'audit.floor.overlap' && rep.join() === 'a terrace', 'the accepted finding stays accepted on the next run', JSON.stringify({ a: a.length, rep }));
  await openAudit();
  await page.evaluate(() => { const f = document.querySelector('[data-audit-roommin]'); f.value = '10'; f.dispatchEvent(new Event('change', { bubbles: true })); });
  await runAudit();
  ok((await sumOf('roomarea')).found === 0, 'smallest size 10 m²: neither is listed', JSON.stringify(await list()));
  ok(await page.evaluate(() => JSON.parse(localStorage.getItem('bimcraft.audit')).roomMin) === 1e7, 'the size is kept on this computer');
  await L.shot('audit196-05-min10');
} catch (e) { ok(false, 'the run stopped: ' + e.message); await L.shot('audit196-99-stopped'); }
const rc = L.done();
await L.close();
process.exit(rc);
