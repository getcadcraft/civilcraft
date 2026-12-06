#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-project-info.mjs: MW.83 project information on the REAL /lab/bimcraft page, headless (2026-12-04).
 *   1  File › Project information: five ready groups; Project shows the project's name
 *   2  Client › Name typed; a group "Permit" with "Number" (text) and "Granted" (date); drag "Number" into Approvals; Move up / down / to group
 *   3  title block designer lists the fields by group; a design with {{@client.name}} and the permit number shown on a sheet, follows the form, a typed sheet value wins
 *   4  document field {{project client.name}} prints it, and still does after the field is renamed
 *   5  schedule heading with a project field;  6  project name changed in the form follows;  7  Save, reopen, IFC text has plain property sets
 *   8  undo and redo each edit;  9  CSV out, change a value, CSV in
 *   node tools/bimcraft-test/browser-project-info.mjs      run as root (a staff session, one browser)
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openLab } from '../shell-test/lab-page.mjs';

let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + (typeof d === 'string' ? d : JSON.stringify(d)) + ')' : '')); } };
const only = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : '';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pi-browser-'));
const lab = await openLab('piinfo');
const { page, errors } = await lab.page('bimcraft', { layout: 'standard', viewport: { width: 1600, height: 1000 }, storage: { 'cc-autofocus': 'off' }, prepare: false });
const settled = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !(s.queue || []).length; }, null, { timeout: 90000 }).then(() => page.waitForTimeout(500)).catch(() => {});
const D = '[data-pi-dialog]';
const info = () => page.evaluate(() => window.bimcraftProjectInfo?.read?.() || null);
const groupNames = () => page.$$eval(D + ' [data-pi-gname]', (n) => n.map((x) => x.value));
const keysIn = (g) => page.$$eval(D + ' [data-pi-group="' + g + '"] [data-pi-field]', (n) => n.map((x) => x.getAttribute('data-pi-field')));
const value = (k) => page.inputValue(D + ' [data-pi-field="' + k + '"] [data-pi-value]');
const openForm = async () => { await page.click('[data-pi-open]'); await page.waitForSelector(D, { state: 'visible' }); };
const closeForm = async () => { if (await page.isVisible(D)) { await page.click('[data-pi-close]'); await page.waitForSelector(D, { state: 'detached' }); } };
const typeValue = async (k, v) => { await page.fill(D + ' [data-pi-field="' + k + '"] [data-pi-value]', v); await page.press(D + ' [data-pi-field="' + k + '"] [data-pi-value]', 'Tab'); await page.waitForTimeout(250); };
const drag = async (from, to) => {   // a real pointer drag: press on the grip, move in steps, release on the row
  const a = await page.locator(from).boundingBox(), b = await page.locator(to).boundingBox();
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2); await page.mouse.down();
  await page.mouse.move(a.x + a.width / 2 + 5, a.y + a.height / 2 + 5, { steps: 3 });
  await page.mouse.move(b.x + 40, b.y + b.height / 2, { steps: 12 }); await page.mouse.up(); await page.waitForTimeout(400);
};
const addField = async (g, name, kind) => { await page.fill(D + ' [data-pi-group="' + g + '"] [data-pi-newfield]', name); if (kind) await page.selectOption(D + ' [data-pi-group="' + g + '"] [data-pi-newkind]', kind); await page.click(D + ' [data-pi-group="' + g + '"] [data-pi-addfield]'); await page.waitForTimeout(300); };
try {
  // a new building named as the sample house
  await page.click('[data-empty] [data-new]').catch(async () => { await page.click('[data-new]'); });
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Sample house'); await page.fill('[data-new-levels]', '2'); await page.click('[data-new-ok]');
  await settled();

  console.log('== 1 the five ready groups');
  await openForm();
  const g0 = await groupNames();
  ok(g0.join() === 'Project,Site,Client,Design team,Approvals', 'five ready groups', g0);
  ok((await value('project.name')) === 'Sample house', 'Project shows the name the project already has');
  ok(await page.isDisabled(D + ' [data-pi-group="project"] [data-pi-field="project.name"] [data-pi-del]'), 'the three project attributes cannot be deleted');

  console.log('== 2 fill, add a group and fields, move');
  await typeValue('client.name', 'Ana Ruiz');
  ok((await value('client.name')) === 'Ana Ruiz', 'Client › Name typed and kept after the form saved it');
  await page.fill(D + ' [data-pi-newgroup]', 'Permit'); await page.click(D + ' [data-pi-addgroup]'); await page.waitForTimeout(300);
  ok((await groupNames()).includes('Permit'), 'group Permit added');
  await addField('permit', 'Number', 'text');
  await addField('permit', 'Granted', 'date');
  ok((await keysIn('permit')).join() === 'permit.number,permit.granted', 'fields Number and Granted in Permit', await keysIn('permit'));
  await typeValue('permit.number', 'BP-2026-114');
  await typeValue('permit.granted', '2026-12-02');
  // by buttons first
  await page.click(D + ' [data-pi-field="permit.granted"] [data-pi-up]'); await page.waitForTimeout(300);
  ok((await keysIn('permit')).join() === 'permit.granted,permit.number', 'Move up puts Granted first');
  await page.click(D + ' [data-pi-field="permit.granted"] [data-pi-down]'); await page.waitForTimeout(300);
  ok((await keysIn('permit')).join() === 'permit.number,permit.granted', 'Move down puts it back');
  // drag "Number" into Approvals: the grip onto the last Approvals field
  await page.locator(D + ' [data-pi-field="approvals.reference"]').scrollIntoViewIfNeeded(); await drag(D + ' [data-pi-field="permit.number"] [data-pi-grip]', D + ' [data-pi-field="approvals.reference"]');
  const ap = await keysIn('approvals');
  ok(ap.includes('permit.number') && ap.indexOf('permit.number') < ap.indexOf('approvals.reference'), 'dragging Number into Approvals: it lands before the row it was dropped on', ap);
  ok((await value('permit.number')) === 'BP-2026-114', 'it kept its value (stable key permit.number)');
  // move to another group by the pick, and back by drag onto the empty part of the group
  await page.selectOption(D + ' [data-pi-field="permit.number"] [data-pi-moveto]', 'permit'); await page.waitForTimeout(300);
  ok((await keysIn('permit')).includes('permit.number'), 'Move to group: back in Permit');
  await drag(D + ' [data-pi-field="permit.number"] [data-pi-grip]', D + ' [data-pi-field="approvals.granted"]');
  ok((await keysIn('approvals')).includes('permit.number'), 'and into Approvals again by drag');
  await closeForm();

  console.log('== 3 the title block designer lists the fields by group; sheets follow the form');
  await page.evaluate(() => document.querySelector('[data-pb-newsheet]')?.click());
  await page.waitForSelector('[data-sh-dialog]');
  await page.click('[data-sh-formats]'); await page.waitForSelector('[data-sf-dialog]');
  await page.click('[data-sf-drawtb]'); await page.waitForSelector('[data-td-dialog]');
  const grp = await page.$$eval('[data-td-field] optgroup', (n) => n.map((g) => g.label + ':' + [...g.querySelectorAll('option')].map((o) => o.value).join('+')));
  ok(grp.length >= 5 && grp.some((x) => x.startsWith('Client:') && x.includes('@client.name')) && grp.some((x) => x.startsWith('Permit:') && x.includes('@permit.granted')), 'the designer lists the fields by group', grp);
  ok(grp.some((x) => x.startsWith('Approvals:') && x.includes('@permit.number')), 'Number now stands under Approvals (key unchanged)');
  await page.fill('[data-td-name]', 'Office block');
  await page.click('[data-td-border]');
  const place = async (field, x, y) => {
    await page.selectOption('[data-td-field]', field); await page.click('[data-td-tool="text"]');
    const b = await page.locator('[data-td-stage] svg').boundingBox();
    await page.mouse.click(b.x + b.width * x, b.y + b.height * y);
  };
  await place('@client.name', 0.1, 0.8); await place('@permit.number', 0.1, 0.9);
  await page.click('[data-td-save]'); await page.waitForTimeout(500);
  await page.click('[data-sf-close]'); await page.waitForTimeout(300);
  const opt = await page.$$eval('[data-sh-tb] option', (n) => n.map((o) => ({ v: o.value, t: o.textContent })));
  const mine = opt.find((o) => o.t === 'Office block');
  ok(!!mine, 'the new title block is on the sheet editor list', opt);
  await page.selectOption('[data-sh-tb]', mine.v); await page.waitForTimeout(600);
  const stage = () => page.$eval('[data-sh-stage]', (n) => n.textContent + ' ' + n.innerHTML.replace(/<[^>]+>/g, ' '));
  let st = await stage();
  ok(/Ana Ruiz/.test(st) && /BP-2026-114/.test(st), 'a sheet using the block shows the client name and the permit number');
  ok(await page.isVisible('[data-sh-field="@client.name"]'), 'the sheet offers a box for its own value of each field');
  await page.fill('[data-sh-field="@client.name"]', 'Typed here'); await page.waitForTimeout(500);
  st = await stage();
  ok(/Typed here/.test(st) && !/Ana Ruiz/.test(st), 'a value typed on the sheet wins');
  await page.fill('[data-sh-number]', 'A-900'); await page.click('[data-sh-save]').catch(() => {}); await page.waitForTimeout(800);
  // second sheet using the block, no typed value
  await page.evaluate(() => document.querySelector('[data-pb-newsheet]')?.click());
  await page.waitForSelector('[data-sh-dialog]');
  await page.selectOption('[data-sh-tb]', mine.v); await page.fill('[data-sh-number]', 'A-901'); await page.waitForTimeout(500);
  ok(/Ana Ruiz/.test(await stage()), 'another sheet with the block shows the project value');
  await page.click('[data-sh-save]').catch(() => {}); await page.waitForTimeout(800);
  if (await page.isVisible('[data-sh-dialog]')) await page.keyboard.press('Escape');
  await openForm(); await typeValue('client.name', 'Bo Li'); await closeForm();
  await page.evaluate(() => [...document.querySelectorAll('[data-pb-sheet]')].find((b) => /A-901/.test(b.textContent))?.click());
  await page.waitForSelector('[data-sh-dialog]'); await page.waitForTimeout(600);
  ok(/Bo Li/.test(await stage()) && !/Ana Ruiz/.test(await stage()), 'change the value in the form: the sheet follows');
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  await page.evaluate(() => [...document.querySelectorAll('[data-pb-sheet]')].find((b) => /A-900/.test(b.textContent))?.click());
  await page.waitForSelector('[data-sh-dialog]'); await page.waitForTimeout(600);
  ok(/Typed here/.test(await stage()), 'the sheet with a typed value keeps it', { rows: await page.$$eval('[data-pb-sheet]', (n) => n.map((x) => x.textContent)), field: await page.$eval('[data-sh-field="@client.name"]', (x) => x.value).catch(() => null) });
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);

  console.log('== 4 a document field, stable under a rename');
  const docText = async (v) => {
    await page.evaluate(() => { const d = document.querySelector('[data-sx-docs-details]'); if (d) d.open = true; });
    const ta = page.locator('[data-sx-docs-text]');
    await ta.fill(v); await page.click('[data-sx-docs-preview]'); await page.waitForSelector('[data-sx-docs-out]'); await page.waitForTimeout(400);
    return page.$eval('[data-sx-docs-out]', (n) => n.textContent);
  };
  let out = await docText('Client: {{project client.name}}');
  ok(/Client: Bo Li/.test(out), 'the document prints the client name', out.slice(0, 80));
  await openForm();
  await page.fill(D + ' [data-pi-field="client.name"] [data-pi-fname]', 'Client full name'); await page.press(D + ' [data-pi-field="client.name"] [data-pi-fname]', 'Tab'); await page.waitForTimeout(300);
  ok((await value('client.name')) === 'Bo Li', 'renamed in the form; the key and value stay');
  await closeForm();
  out = await docText('Client: {{project client.name}} / {{project permit.number}}');
  ok(/Client: Bo Li \/ BP-2026-114/.test(out), 'after the rename the document still prints it (stable key)', out.slice(0, 80));

  console.log('== 6 the project name');
  await openForm(); await typeValue('project.name', 'Harbour house'); await closeForm(); await settled();
  const body = await page.evaluate(() => document.body.innerText);
  await page.evaluate(() => [...document.querySelectorAll('[data-pb-sheet]')].find((b) => /A-101/.test(b.textContent))?.click());
  await page.waitForSelector('[data-sh-dialog]'); await page.waitForTimeout(500);
  ok(/Harbour house/.test(await page.$eval('[data-sh-stage]', (n) => n.textContent + ' ' + n.innerHTML.replace(/<[^>]+>/g, ' '))) || await page.$eval('[data-sh-stage]', (n) => n.innerHTML.includes('Harbour')), 'a sheet shows the new project name');
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);

  console.log('== 8 undo and redo of each edit');
  await openForm();
  const undo = async () => { await page.click(D + ' [data-pi-undo]'); await page.waitForTimeout(350); };
  const redo = async () => { await page.click(D + ' [data-pi-redo]'); await page.waitForTimeout(350); };
  await typeValue('site.plot', 'Lot 7');
  await undo(); ok((await value('site.plot')) === '', 'undo takes a typed value back');
  await redo(); ok((await value('site.plot')) === 'Lot 7', 'redo puts it back');
  await addField('site', 'Parcel', 'text'); ok((await keysIn('site')).includes('site.parcel'), 'a field added');
  await undo(); ok(!(await keysIn('site')).includes('site.parcel'), 'undo removes the added field');
  await redo(); ok((await keysIn('site')).includes('site.parcel'), 'redo adds it again');
  await page.click(D + ' [data-pi-field="site.parcel"] [data-pi-del]'); await page.waitForTimeout(300);
  ok(!(await keysIn('site')).includes('site.parcel'), 'a field deleted');
  await undo(); ok((await keysIn('site')).includes('site.parcel'), 'undo brings it back');
  await page.fill(D + ' [data-pi-group="site"] [data-pi-gname]', 'Plot'); await page.press(D + ' [data-pi-group="site"] [data-pi-gname]', 'Tab'); await page.waitForTimeout(300);
  ok((await groupNames()).includes('Plot'), 'a group renamed');
  await undo(); ok((await groupNames()).includes('Site'), 'undo gives the name back');
  await page.click(D + ' [data-pi-group="permit"] [data-pi-gdel]'); await page.waitForTimeout(300);
  ok(!(await groupNames()).includes('Permit'), 'a group deleted');
  await undo(); ok((await groupNames()).includes('Permit') && (await keysIn('permit')).length >= 1, 'undo brings the group back');


  console.log('== 5 a schedule heading with the project number');
  await closeForm();
  await openForm(); await typeValue('project.number', 'P-77'); await closeForm();
  await page.evaluate(() => { const sec = document.querySelector('[data-msched-sec]'); if (sec) sec.hidden = false; });
  if ((await page.getAttribute('[data-msched-sec] > h2', 'aria-expanded').catch(() => null)) === 'false') await page.click('[data-msched-sec] > h2', { position: { x: 20, y: 10 } });
  await page.selectOption('[data-msched-kind]', 'doors'); await page.waitForTimeout(600);
  const pickOpts = await page.$$eval('[data-sched-headfield] option', (n) => n.map((o) => o.value));
  ok(pickOpts.includes('project.number') && pickOpts.includes('client.name'), 'the heading pick lists the project fields', pickOpts.slice(0, 5));
  await page.selectOption('[data-sched-headfield]', 'project.number'); await page.waitForTimeout(600);
  await page.fill('[data-sched-heading]', 'Doors for job {@project.number}'); await page.press('[data-sched-heading]', 'Tab'); await page.waitForTimeout(700);
  const heading = await page.$eval('[data-sched-title]', (n) => n.textContent).catch(() => null);
  ok(heading === 'Doors for job P-77', 'the schedule shows the heading line with the project number', heading);
  await openForm(); await typeValue('project.number', 'P-78'); await closeForm();
  await page.selectOption('[data-msched-kind]', 'walls'); await page.selectOption('[data-msched-kind]', 'doors'); await page.waitForTimeout(500);
  const heading2 = await page.$eval('[data-sched-title]', (n) => n.textContent).catch(() => null);
  ok(heading2 === 'Doors for job P-78', 'the heading follows when the number is changed in the form', heading2);

  console.log('== 9 CSV out, change a value, CSV in');
  await openForm();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click(D + ' [data-pi-csv]')]);
  const csvPath = path.join(tmp, await dl.suggestedFilename()); await dl.saveAs(csvPath);
  const csv = fs.readFileSync(csvPath, 'utf8');
  ok(csv.startsWith('Group,Field,Key,Kind,Value') && csv.includes('client.name') && csv.includes('Bo Li'), 'CSV out: a row a field with its key', csv.slice(0, 60));
  fs.writeFileSync(csvPath, csv.replace('Bo Li', 'Cy Ng'));
  await page.setInputFiles(D + ' [data-pi-csvfile]', csvPath); await page.waitForTimeout(600);
  ok((await value('client.name')) === 'Cy Ng', 'CSV in: the changed value is taken');
  await undo(); ok((await value('client.name')) === 'Bo Li', 'and it is one undo step');
  await closeForm();

  console.log('== 7 save, reopen, plain property sets in the IFC text');
  const [dl2] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click('[data-save]')]);
  const ifcPath = path.join(tmp, 'saved.ifc'); await dl2.saveAs(ifcPath);
  const ifc = fs.readFileSync(ifcPath, 'utf8');
  ok(/IFCPROPERTYSET\([^;]*'Client'/.test(ifc) && /IFCPROPERTYSET\([^;]*'Approvals'/.test(ifc) && /IFCPROPERTYSET\([^;]*'Permit'/.test(ifc), 'the IFC text has a plain property set a group');
  ok(/IFCPROPERTYSINGLEVALUE\('Client full name',\$,IFCLABEL\('Bo Li'\)/.test(ifc) && /BP-2026-114/.test(ifc) && /IFCRELDEFINESBYPROPERTIES/.test(ifc), 'their values are plain single values related to the project', ifc.split('\n').filter((l) => /Bo Li|Client/.test(l)).slice(0, 4).join(' / '));
  ok(/IFCPROJECT\('[^']+',#\d+,'Harbour house'/.test(ifc), 'the project name is the project attribute');
  await page.setInputFiles('[data-file]', ifcPath);
  const asked = await page.waitForSelector('dialog.bc-dialog[open] button[value="discard"]', { timeout: 3000 }).catch(() => null);
  if (asked) await asked.click();
  await page.waitForTimeout(4000); await settled();
  await openForm();
  ok((await groupNames()).join() === 'Project,Site,Client,Design team,Approvals,Permit' && (await value('client.name')) === 'Bo Li' && (await value('permit.number')) === 'BP-2026-114' && (await keysIn('approvals')).includes('permit.number'), 'reopened: groups, order, values and the moved field are all there', await groupNames());
  await closeForm();
  ok(!only || only === '1', 'steps 1 to 9 done (5 below)');
} catch (e) { fail++; console.log('  FAIL ' + (e.stack || e)); }
console.log('page errors: ' + (errors.length ? errors.join(' | ') : 'none'));
if (errors.length) fail++;
await lab.close();
console.log(fail ? `FAIL: ${fail} (passed ${pass})` : `project-info browser: all ${pass} ok`);
process.exit(fail ? 1 : 0);
