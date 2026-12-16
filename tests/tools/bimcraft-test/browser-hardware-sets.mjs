#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-hardware-sets.mjs — door hardware sets (MW.756) in the real page, /lab, real clicks.
 *   tools/gpu-remote/run.sh --session mw756 --lab -- tools/bimcraft-test/browser-hardware-sets.mjs
 * A room with two doors; set "Office" (3 hinges, 1 lock) made in the dialog and given to both; the door and hardware schedules,
 * CSV, Excel; a fire rating set in the Tags panel and the check naming the door; undo / redo; the sets file; save the IFC, reopen.
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d) + ')' : '')); } };
const OUT = path.resolve('tmp/mw756'); fs.mkdirSync(OUT, { recursive: true });
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1500, height: 950 }, acceptDownloads: true });
await ctx.addCookies(labCookie());
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text() + ' @ ' + (m.location()?.url || '')); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const shot = (name) => page.screenshot({ path: path.join(OUT, name + '.png') });
const quiet = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
const settled = async () => { await quiet(); await page.waitForTimeout(400); await quiet(); };
const at = (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
const planClick = async (x, y) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 3 }); await page.mouse.click(px, py); };
const openSection = () => page.evaluate(() => { const h = document.querySelector('[data-msched-sec] [data-af="closed"]'); if (h) h.click(); });
const table = () => page.evaluate(() => ({ head: [...document.querySelectorAll('[data-msched] thead th')].map((x) => x.textContent), rows: [...document.querySelectorAll('[data-msched] tbody tr')].map((tr) => [...tr.children].map((c) => c.textContent)),
  foot: [...document.querySelectorAll('[data-msched] tfoot td')].map((x) => x.textContent), note: document.querySelector('[data-schedule-note]')?.textContent || '' }));
const sched = async (kind) => { await openSection(); await page.selectOption('[data-msched-kind]', kind); await page.waitForTimeout(300); return table(); };
const doorSets = () => page.evaluate(() => window.bimcraftHardware.doors().map((d) => d.set));
const dialog = async () => { await openSection(); await page.click('[data-hw-open]'); await page.waitForSelector('dialog[data-hw-dialog][open]'); };
const close = async () => { await page.click('[data-hw-close]'); await settled(); };
const checks = () => page.locator('[data-hw-check]').allTextContents();
const download = async (click) => { const [d] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), click()]); const p = path.join(OUT, d.suggestedFilename()); await d.saveAs(p); return p; };
const undo = async () => { await page.click('[data-act="undo"]'); await page.waitForTimeout(500); await settled(); };
const redo = async () => { await page.click('[data-act="redo"]'); await page.waitForTimeout(500); await settled(); };

try {
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); localStorage.removeItem('bimcraft.walls'); } catch (e) { /* none */ } });
  await page.reload({ waitUntil: 'networkidle' });
  console.log('machine: ' + await machine(page));

  console.log('== a room with two doors');
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Hardware'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(300);
  await page.click('[data-wall-shapes] > summary'); await page.click('[data-mtool="wrect"]'); await settled();
  await planClick(0, 0); await planClick(6000, 4000); await settled();
  await page.click('[data-mtool="door"]'); await planClick(1500, 100); await settled(); await planClick(4200, 100); await settled();
  await page.click('[data-mtool="select"]'); await settled();
  const marks = await page.evaluate(() => window.bimcraftHardware.doors().map((d) => d.mark));
  ok(marks.length === 2, 'two doors: ' + marks.join(', '));
  let S = await sched('doors');
  ok(!S.head.includes('Hardware set'), 'before any set the door schedule is as before', S.head);

  console.log('== set "Office": 3 hinges and a lock, given to both');
  await dialog();
  ok((await checks()).join(' ').includes('Doors with no set: ' + marks.join(', ')), 'the check names both doors: no set', await checks());
  await page.fill('[data-hw-name]', 'Office');
  ok(await page.inputValue('[data-hw-item="0"] [data-hw-kind]') === 'hinge' && await page.inputValue('[data-hw-item="0"] [data-hw-qty]') === '3', 'a new set starts with 3 hinges');
  await page.click('[data-hw-add]');
  ok(await page.inputValue('[data-hw-item="1"] [data-hw-kind]') === 'lock', 'Add item: a lock');
  await page.click('[data-hw-save]'); await settled();
  ok(/Saved the set Office/.test(await page.textContent('[data-hw-said]')) && await page.inputValue('[data-hw-set]') === 'Office', 'saved and shown in the Set list', await page.textContent('[data-hw-dialog]'));
  await page.click('[data-hw-all]');
  ok(await page.locator('[data-hw-tick]:checked').count() === 2, 'Tick all: both doors');
  await page.click('[data-hw-assign]'); await settled();
  ok((await page.locator('[data-hw-doorset]').allTextContents()).join() === 'Office,Office' && (await doorSets()).join() === 'Office,Office', 'both doors have Office', await page.textContent('[data-hw-dialog]'));
  await shot('dialog');
  await close();

  console.log('== the schedules');
  S = await sched('doors');
  ok(S.head.includes('Hardware set') && S.rows.every((r) => r[S.head.indexOf('Hardware set')] === 'Office'), 'the door schedule shows Office', S);
  S = await sched('hardware');
  const q = Object.fromEntries(S.rows.map((r) => [r[0], r[3]]));
  ok(q.Hinge === '6' && q.Lock === '2' && S.foot[3] === '8', 'hardware schedule: 6 hinges, 2 locks, 8 in all', S);
  await shot('hardware-schedule');
  const csv = fs.readFileSync(await download(() => page.click('[data-msched-csv]')), 'utf8');
  ok(/Hinge,[^\n]*,6,2,Office/.test(csv) && /Lock,[^\n]*,2,2,Office/.test(csv), 'CSV has the totals', csv);
  const xl = fs.readFileSync(await download(() => page.click('[data-sched-xlsx]')));
  ok(xl[0] === 0x50 && xl[1] === 0x4b && xl.length > 1000, 'Excel workbook downloaded (' + xl.length + ' bytes)');
  await page.click('[data-msched] tbody tr[data-msched-row="0"] td'); await page.waitForTimeout(300);
  ok(await page.evaluate(() => window.bimcraftRes.api.selectedKeys().length) === 2, 'a click on the hinge line picks both doors');

  console.log('== one door gets a fire rating (Tags panel): the check names it');
  await page.evaluate(() => { const d = document.querySelector('[data-sx-tags-details]'); const sec = d.closest('section'); const h = sec.querySelector('[data-af="closed"]'); if (h) h.click(); d.open = true; });
  await page.waitForSelector('[data-sx-tag-new]', { state: 'attached' });
  await page.locator('[data-sx-tag-new]').scrollIntoViewIfNeeded();
  await page.click('[data-sx-tag-new]');
  await page.fill('[data-sx-tag-name]', 'Fire rating'); await page.selectOption('[data-sx-tag-kind]', 'integer'); await page.fill('[data-sx-tag-classes]', 'IfcDoor');
  await page.click('[data-sx-tag-save]'); await settled();
  const two = await page.evaluate(() => { const A = window.bimcraftRes.api; return window.bimcraftHardware.doors().map((d) => A.kb() + d.id); });
  await page.evaluate((k) => window.bimcraftVis.pick([k]), two[1]); await page.waitForTimeout(500);
  await page.fill('[data-sx-tag-value="Fire rating"]', '30');
  await page.click('[data-sx-tag-apply]'); await settled(); await page.waitForTimeout(500);
  await dialog();
  let c = (await checks()).join(' | ');
  ok(c === 'Fire-rated doors whose set has no closer: ' + marks[1] + '.', 'the check names ' + marks[1] + ': rated, no closer', c);
  ok((await page.locator('[data-hw-tick]:checked').count()) === 1, 'the picked door starts ticked');
  await shot('check');
  await close();
  S = await sched('hardware');
  ok(S.note.includes('no closer: ' + marks[1]) && S.rows.length === 2, 'the note under the hardware schedule says it too', S.note);

  console.log('== a closer added to the set; undo and redo, one step each');
  await dialog();
  await page.click('[data-hw-add]');
  await page.selectOption('[data-hw-item="2"] [data-hw-kind]', 'closer');
  await page.click('[data-hw-save]'); await settled();
  ok((await checks()).join() === 'Every door has a set, and every fire-rated door has a closer.', 'with a closer the check is clear', await checks());
  await close();
  await undo();
  ok(await page.evaluate(() => window.bimcraftHardware.sets()[0].items.length) === 2 && await page.evaluate(() => window.bimcraftHardware.checks().noCloser.length) === 1, 'undo takes the closer out again');
  await redo();
  ok(await page.evaluate(() => window.bimcraftHardware.sets()[0].items.length) === 3, 'redo');
  await dialog();
  await page.click('[data-hw-tick] >> nth=0'); await page.click('[data-hw-clear]'); await settled();
  ok((await doorSets()).join() === ',Office' && (await checks()).some((x) => x === 'Doors with no set: ' + marks[0] + '.'), 'Take the set off one door: the check names it', await checks());
  await close();
  await undo();
  ok((await doorSets()).join() === 'Office,Office', 'one undo puts it back');

  console.log('== sets to a file and back; delete');
  await dialog();
  const setsPath = await download(() => page.click('[data-hw-export]'));
  const j = JSON.parse(fs.readFileSync(setsPath, 'utf8'));
  ok(j.format === 'cadcraft-hardware-sets' && j.sets[0].name === 'Office' && j.sets[0].items.length === 3, 'saved ' + path.basename(setsPath));
  await page.click('[data-hw-delete]');
  ok(await page.evaluate(() => window.bimcraftHardware.sets().length) === 1, 'delete asks for a second click');
  await page.click('[data-hw-delete]'); await settled();
  ok(await page.evaluate(() => window.bimcraftHardware.sets().length) === 0 && (await doorSets()).join() === ',', 'deleted; the doors have no set');
  await page.setInputFiles('[data-hw-file]', setsPath); await page.waitForTimeout(500); await settled();
  ok(await page.evaluate(() => window.bimcraftHardware.sets()[0]?.items.length) === 3, 'loaded from the file', await page.textContent('[data-hw-dialog]'));
  await page.click('[data-hw-all]'); await page.click('[data-hw-assign]'); await settled();
  ok((await doorSets()).join() === 'Office,Office', 'assigned again');
  await close();

  console.log('== save the IFC and reopen it');
  const ifc = await download(() => page.evaluate(() => document.querySelector('[data-save]').click()));
  const text = fs.readFileSync(ifc, 'utf8');
  ok(text.includes('CadCraft_HardwareSets') && text.includes("'Hardware set'"), 'the file holds the sets and the tags');
  await page.reload({ waitUntil: 'networkidle' });
  await page.setInputFiles('[data-file]', ifc);
  await page.waitForFunction(() => window.bimcraftHardware && window.bimcraftHardware.doors().length === 2, null, { timeout: 90000 });
  await page.waitForTimeout(1500);
  const back = await page.evaluate(() => ({ sets: window.bimcraftHardware.sets(), doors: window.bimcraftHardware.doors() }));
  ok(back.sets.length === 1 && back.sets[0].items.map((i) => i.qty + ' ' + i.kind).join() === '3 hinge,1 lock,1 closer' && back.doors.every((d) => d.set === 'Office') && back.doors.filter((d) => d.fire === '30').length === 1, 'reopened: the set, both assignments and the rating', back);
  await page.click('[data-model-toggle]'); await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  S = await sched('hardware');
  ok(Object.fromEntries(S.rows.map((r) => [r[0], r[3]])).Hinge === '6', 'the hardware schedule of the reopened file', S);
  await shot('reopened');
} catch (e) {
  fail++; console.log('  FAIL stopped: ' + e.message.split('\n').slice(0, 6).join(' / '));
  await shot('stopped').catch(() => {});
}
const mine = problems.filter((p) => !/429|hardware-report|compute/.test(p));
ok(!mine.length, 'no page errors', mine.slice(0, 8));
console.log(`browser hardware sets: ${pass} ok, ${fail} failed`);
await browser.close();
process.exit(fail ? 1 : 0);
