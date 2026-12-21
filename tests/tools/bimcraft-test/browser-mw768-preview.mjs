#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// gpu-with: tools/bimcraft-test/mw681-empty.ifc
/**
 * browser-mw768-preview.mjs — MW.768: ifc_batch preview: true in /lab/bimcraft: the plan is drawn and carded, Discard changes
 * nothing, Apply is one undo step, and a plan for a model edited since is refused.
 *   tools/gpu-remote/run.sh --session mw768 --lab -- tools/bimcraft-test/browser-mw768-preview.mjs
 */
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE, machine } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' (' + d + ')' : '')); } };

const browser = await launch({ webgl: true });
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { delete window.showSaveFilePicker; });   // Save as IFC downloads instead of opening the system's dialog
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text() + ' ' + (m.location()?.url || '')); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));

try {
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  console.log(await machine(page));
  await page.setInputFiles('[data-file]', path.join(REPO, 'tools/bimcraft-test/mw681-empty.ifc'));
  await page.waitForFunction(() => /^Opened .*mw681-empty/.test(document.querySelector('[data-status]')?.textContent || ''), null, { timeout: 90000 });
  await page.evaluate(() => window.bimcraftControl.configure({ enabled: true, groups: ['read', 'edit'] }));
  const once = (method, params) => page.evaluate(([m, p]) => window.bimcraftControl.handle({ jsonrpc: '2.0', id: 1, method: m, params: p }, 'mw768', { name: 'Test script', version: '1' }), [method, params]);
  // the app says it is busy for a moment after a file is opened or saved: ask again, as its message says
  const rpc = async (method, params) => {
    let r = await once(method, params);
    for (let i = 0; i < 60 && /opening or saving a file/.test(r?.result?.content?.[0]?.text || ''); i++) { await page.waitForTimeout(1000); r = await once(method, params); }
    return r;
  };
  const call = async (name, args) => (await rpc('tools.call', { name, arguments: args })).result;
  const val = async (name, args) => (await call(name, args))?.structuredContent;
  const state = async () => {
    const info = await val('app_info', {}), steps = await val('steps_recent', { limit: 100 }), model = await val('model_describe', {}), walls = await val('walls_list', { level });
    return JSON.stringify({ changes: info.changes, unsaved: info.unsaved, elements: info.elements, steps, model, walls });
  };
  // the bytes Save as IFC writes, without the header (it carries the time)
  const save = async () => {
    await page.waitForTimeout(700);
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.keyboard.press('Control+s')]);   // Save as IFC in either layout: the button it names is not on screen in both
    const s = fs.readFileSync(await dl.path(), 'latin1');
    return s.slice(s.indexOf('DATA;'));
  };
  // Save writes nothing while nothing is unsaved: so rename a wall, save, take the rename back and save the model as it was
  const bytes = async (guid) => {
    await val('element_set', { guid, attribute: 'Name', value: 'probe' });
    await save();
    await val('undo', {});
    return save();
  };
  const card = page.locator('[data-batch-plan]');
  const count = async (kind) => card.locator('li[data-kind="' + kind + '"] b').textContent();

  const level = (await val('model_describe', {})).levels[0].name;
  const madeRaw = await rpc('tools.call', { name: 'ifc_batch', arguments: { steps: [
    { tool: 'walls_add', args: { level, points: [[0, 0], [6000, 0]] } },
    { tool: 'walls_add', args: { level, points: [[0, 4000], [6000, 4000]] } },
    { tool: 'element_set', args: { guid: '$1.walls.0', attribute: 'Name', value: 'South wall' } }] } });
  const made = madeRaw.result?.structuredContent;
  if (!made?.steps) throw new Error('setup batch answered: ' + JSON.stringify(madeRaw).slice(0, 1500));
  const [south, north] = [made.steps[0].result.walls[0], made.steps[1].result.walls[0]];
  ok(!!south && !!north, 'two walls to start from', JSON.stringify(made).slice(0, 300));
  const steps = [
    { tool: 'walls_add', args: { level, points: [[0, 8000], [5000, 8000]] } },
    { tool: 'walls_add', args: { level, points: [[9000, 0], [9000, 3000]] } },
    { tool: 'element_set', args: { guid: south, attribute: 'Name', value: 'South wall, changed' } },
    { tool: 'elements_delete', args: { guids: [north] } }];

  console.log('== 1. preview');
  const b0 = await bytes(south), s0 = await state();
  const pv = await val('ifc_batch', { steps, preview: true, label: 'garden walls' });
  ok(pv?.preview === true && pv.applied === false && /Only their Apply/.test(pv.waiting) && pv.would.counts.made === 2 && pv.would.counts.removed === 1 && pv.would.counts.changed >= 1, 'returns at once: waiting for the person, with the dry run', JSON.stringify(pv)?.slice(0, 500));
  await card.waitFor({ timeout: 15000 });
  ok(await card.isVisible(), 'the card is on screen');
  ok(await state() === s0, 'model, undo list and the unsaved count unchanged');
  ok(await count('made') === '2' && await count('removed') === '1' && +(await count('changed')) >= 1, 'the card counts', await card.innerText());
  const madeText = await card.locator('[data-walls="made"]').textContent(), goneText = await card.locator('[data-walls="removed"]').textContent();
  ok(/2 walls made/.test(madeText) && /1 wall removed/.test(goneText) && /\d/.test(madeText), 'wall length and area made and removed', madeText + ' | ' + goneText);
  console.log('     ' + (await card.innerText()).replace(/\n+/g, ' / '));
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(REPO, 'tmp/mw768-preview.png') });
  ok(!(await rpc('tools.list', {})).result.tools.some((x) => /apply/i.test(x.name) && /batch|plan|preview/i.test(x.name)), 'no tool applies a plan');
  await page.evaluate(() => document.querySelector('[data-batch-apply]').click());
  await page.waitForTimeout(500);
  ok(await state() === s0 && await card.count() === 1, 'a script\'s click does not apply');

  console.log('== 2. discard');
  await page.click('[data-batch-discard]');
  ok(await card.count() === 0 && await state() === s0, 'card gone, model and undo list unchanged');
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(REPO, 'tmp/mw768-discard.png') });
  const b1 = await bytes(south);
  ok(b1 === b0 && b0.length > 1000, 'the saved bytes after preview and Discard are those from before', b0.length + ' / ' + b1.length);

  console.log('== 3. apply, one undo');
  await val('ifc_batch', { steps, preview: true, label: 'garden walls' });
  await card.waitFor();
  const before = JSON.parse(await state());
  await val('selection_set', { guids: [south] });   // choosing an element is not a change: the plan stays good
  await page.waitForTimeout(800);
  await page.click('[data-batch-apply]');
  await card.waitFor({ state: 'detached', timeout: 30000 });
  const after = JSON.parse(await state());
  ok(after.changes === before.changes + 1 && after.steps.done[0].label === 'Assistant: garden walls' && after.walls.walls.length === 3 && !after.walls.walls.some((w) => w.guid === north), 'applied as one step', JSON.stringify([before.changes, after.changes, after.steps.done[0], after.walls.walls.length]));
  const listed = await page.locator('[data-change-list]').textContent();
  ok(/Assistant: garden walls/.test(listed) && !/\{prop\}|empty to empty/.test(listed), 'the Changes list names the step', listed);
  await page.keyboard.press('Control+z');   // the person's Undo, in either layout
  await page.waitForTimeout(1500);
  const back = JSON.parse(await state());
  ok(JSON.stringify(back.walls) === JSON.stringify(before.walls) && back.changes === before.changes, 'one Undo takes it all back', JSON.stringify([back.changes, before.changes]));

  console.log('== 4. edited by hand, then Apply');
  await val('ifc_batch', { steps, preview: true });
  await card.waitFor();
  await val('selection_set', { guids: [south] });   // only chooses the wall, as a click would
  await page.waitForTimeout(500);
  // Properties is a tab of the right panel or a palette of its own, by layout; a name is a grid input or a button that opens one
  const tab = page.getByRole('tab', { name: 'Properties', exact: true });
  if (await tab.count() && await tab.first().isVisible()) await tab.first().click();
  await page.waitForTimeout(800);
  const nameInput = async () => {
    for (const x of await page.locator('input.pg-input, input.bc-input, input[type="text"], input:not([type])').all()) if (await x.isVisible() && await x.inputValue() === 'South wall') return x;
    return null;
  };
  let box = await nameInput();
  const opener = page.locator('button.bc-val:visible', { hasText: 'South wall' });
  if (!box && await opener.count()) { await opener.first().click(); box = await nameInput(); }
  if (box) { await box.fill('Renamed by hand'); await box.press('Enter'); }
  else await page.screenshot({ path: path.join(REPO, 'tmp/mw768-noname.png') });
  await page.waitForTimeout(1500);
  await val('selection_set', { guids: [south] });   // the edit drops the selection: choose the wall again to read its name back
  await page.waitForTimeout(500);
  const chosen = await val('selection_get', {}), s4 = await state();
  ok(!!box && chosen.selected[0]?.name === 'Renamed by hand' && JSON.parse(s4).steps.done[0]?.by === 'person', 'the person renames the wall in Properties', box ? JSON.stringify([chosen, JSON.parse(s4).steps.done[0]]) : 'no name field on screen');
  await page.click('[data-batch-apply]');
  const said = await card.locator('.bc-batchplan-say').textContent();
  ok(/has changed since this preview/.test(said) && await state() === s4 && await page.locator('[data-batch-apply]').isDisabled(), 'refused with the reason, nothing changed', said);
  await page.screenshot({ path: path.join(REPO, 'tmp/mw768-stale.png') });
  await page.click('[data-batch-discard]');

  console.log('== a refused step');
  await val('ifc_batch', { preview: true, steps: [steps[0], { tool: 'opening_add', args: { wall: 'AAAAAAAAAAAAAAAAAAAAAA', kind: 'door' } }] });
  await card.waitFor();
  ok(await page.locator('[data-batch-apply]').isDisabled() && /Step 2 \(opening_add\)/.test(await card.innerText()), 'Apply is off and the step is named', await card.innerText());
  await page.click('[data-batch-discard]');

  console.log('== side panel closed');
  await page.evaluate(() => { document.querySelector('.bc-right').style.display = 'none'; });
  await val('ifc_batch', { preview: true, steps: [steps[0]] });
  await card.waitFor({ timeout: 15000 });
  ok(await card.isVisible() && await page.locator('[data-batch-apply]').isVisible(), 'the card is still shown, with Apply');
  await page.screenshot({ path: path.join(REPO, 'tmp/mw768-floating.png') });
  await page.click('[data-batch-discard]');
  await page.evaluate(() => { document.querySelector('.bc-right').style.display = ''; });

  console.log('== 0.16: the card lists the Design checks findings the plan would add or clear');
  const design = page.locator('[data-batch-design]');
  const setup = (await rpc('tools.call', { name: 'ifc_batch', arguments: { steps: [
    { tool: 'walls_add', args: { level, points: [[20000, 0], [26000, 0], [26000, 4000], [20000, 4000], [20000, 0]] } }] } })).result?.structuredContent;
  const roomWalls = setup?.steps?.[0]?.result?.walls || [];
  ok(roomWalls.length === 4, 'a closed room of four walls to start from', JSON.stringify(setup)?.slice(0, 400));
  const lvls = (await val('model_describe', {})).levels, upper = lvls[1].name;
  await val('floor_add', { level, points: [[20000, 0], [26000, 0], [26000, 4000], [20000, 4000]] });
  await val('floor_add', { level: upper, points: [[20000, 0], [26000, 0], [26000, 4000], [20000, 4000]] });
  await page.click('[data-rtab="design"]');
  await page.waitForSelector('[data-design-group="stairs"]', { timeout: 20000 });
  const stairsText = await page.textContent('[data-design-group="stairs"]');
  ok(new RegExp('No stair reaches ' + upper).test(stairsText), 'acceptance 1: Design checks lists the level no stair reaches', stairsText.slice(0, 200));
  const partition = [{ tool: 'walls_add', args: { level, points: [[23000, 0], [23000, 4000]] } }];
  let pd = await val('ifc_batch', { steps: partition, preview: true, label: 'partition' });
  await card.waitFor({ timeout: 15000 });
  const t2 = await design.innerText();
  ok(await design.count() === 1 && /would add \d+ finding/.test(t2) && /has no door/.test(t2) && /already there/.test(t2) && /No stair reaches/.test(t2) === false, 'acceptance 2: the card lists the new no-door findings, the stair finding is already there', t2);
  ok(await page.locator('[data-batch-apply]').isEnabled(), 'Apply stays on');
  ok(pd.would.design.added.length >= 1 && pd.would.design.added.some((x) => x.kind === 'nodoor' && x.title && x.guids.length) && pd.would.design.kept >= 1, 'acceptance 5: would.design holds the findings', JSON.stringify(pd.would.design));
  await page.screenshot({ path: path.join(REPO, 'tmp/mw1048-card.png') });
  const addedN = pd.would.design.added.length;
  await page.click('[data-batch-discard]');
  const dr = await val('ifc_batch', { steps: partition, dry_run: true });
  ok(dr.design?.added?.length === addedN && await card.count() === 0, 'acceptance 5: dry_run answers the same and shows no card', JSON.stringify(dr.design));
  // 6: the typed smallest room area follows: with 13 m2 the two 12 m2 halves are not rooms at all, so the plan clears the big room's finding
  await page.evaluate(() => localStorage.setItem('bimcraft.designlimits', JSON.stringify({ roomMin: 13 })));
  pd = await val('ifc_batch', { steps: partition, preview: true });
  await card.waitFor({ timeout: 15000 });
  const t6 = await design.innerText();
  ok(pd.would.design.added.length === 0 && pd.would.design.cleared >= 1 && /find nothing new/.test(t6) && /clear 1 finding/.test(t6), 'acceptance 6: the card follows the typed smallest area', t6);
  await page.click('[data-batch-discard]');
  await page.evaluate(() => localStorage.removeItem('bimcraft.designlimits'));
  // 3: a door in the room clears its finding
  pd = await val('ifc_batch', { steps: [{ tool: 'opening_add', args: { wall: roomWalls[0], kind: 'door', offset: 1000 } }], preview: true });
  await card.waitFor({ timeout: 15000 });
  const t3 = await design.innerText();
  ok(/clear [1-9]\d* finding/.test(t3) && pd.would.design.cleared >= 1 && pd.would.design.added.length === 0, 'acceptance 3: a door clears the room\'s no-door finding (and the building\'s no-way-in one)', t3);
  await page.click('[data-batch-discard]');
  // 4: a name only
  pd = await val('ifc_batch', { steps: [{ tool: 'element_set', args: { guid: roomWalls[1], attribute: 'Name', value: 'East wall' } }], preview: true });
  await card.waitFor({ timeout: 15000 });
  const t4 = await design.innerText();
  ok(/find nothing new/.test(t4) && /clear 0 findings/.test(t4), 'acceptance 4: a name only: nothing new', t4);
  await page.click('[data-batch-discard]');
  // 7: Apply the partition, then the panel lists what the card named
  pd = await val('ifc_batch', { steps: partition, preview: true });
  await card.waitFor({ timeout: 15000 });
  const named = pd.would.design.added.map((x) => x.title);
  await page.click('[data-batch-apply]');
  await card.waitFor({ state: 'detached', timeout: 30000 });
  await page.click('[data-rtab="design"]');
  await page.waitForTimeout(1500);
  const panel = await page.textContent('[data-design-group="rooms"]').catch(() => '') + await page.textContent('[data-design-group="openings"]').catch(() => '');
  ok(named.length >= 1 && named.every((x) => panel.includes(x)), 'acceptance 7: after Apply the panel lists the findings the card named', JSON.stringify(named) + ' / ' + panel.slice(0, 300));

  console.log('== 0.16 MW.1153: a room smaller than the area you type (panel and card)');
  {
    const small = [[40000, 0], [42000, 0], [42000, 2600], [40000, 2600], [40000, 0]];
    const made2 = (await rpc('tools.call', { name: 'ifc_batch', arguments: { steps: [{ tool: 'walls_add', args: { level, points: small } }] } })).result?.structuredContent;
    const w2 = made2?.steps?.[0]?.result?.walls || [];
    ok(w2.length === 4, 'a closed room of 2.0 m x 2.6 m', JSON.stringify(made2)?.slice(0, 300));
    await val('opening_add', { wall: w2[0], kind: 'door', offset: 600 });
    const listed = await val('rooms_list', { level });
    const sp = listed.rooms.find((x) => x.area_m2 > 3 && x.area_m2 < 5.3);
    ok(!!sp, 'the room is listed with an area under 5.3 m2', JSON.stringify(listed.rooms.map((x) => x.area_m2)));
    if (sp) await val('room_set', { guid: sp.guid, name: 'Bedroom 2' });
    await page.evaluate(() => localStorage.removeItem('bimcraft.designlimits'));
    await page.click('[data-rtab="design"]');
    await page.waitForSelector('[data-design-finding^="roomsmall:"]', { timeout: 20000 });
    const row = page.locator('[data-design-finding^="roomsmall:"]').filter({ hasText: 'Bedroom 2' });
    const rt = await row.first().innerText();
    ok(/Bedroom 2.* is smaller than 6\.5 m²(?!\d)/.test(rt) && await row.first().getAttribute('data-level') === 'look' && /Area: 4[\d,.]+ (mm|m)²/.test(rt), '1: the finding is listed, level look, with its area', rt.replace(/\n+/g, ' / '));
    ok(await page.locator('[data-design-group="rooms"] [data-design-finding^="roomsmall:"]').count() >= 1, '1: it is in the Rooms group');
    ok(/our starting figure/.test(await row.first().locator('[data-design-basis]').innerText()), '5: the basis says our starting figure');
    await row.first().locator('button, [role="button"], summary').first().click().catch(() => {});
    await page.waitForTimeout(600);
    const picked = await val('selection_get', {});
    ok((picked.selected || []).length >= 1, '1: a click selects the room and its walls', JSON.stringify(picked).slice(0, 200));
    await page.evaluate(() => { const d = document.querySelector('[data-design-limits]'); if (d) d.open = true; });
    const box = page.locator('[data-design-limit="roomLive"]');
    ok(await box.count() === 1 && await box.getAttribute('placeholder') === '6.5' && /Smallest room to live in/.test(await page.locator('label.bc-design-limit', { has: box }).innerText()) && /starting/i.test(await page.locator('[data-design-limit-from="roomLive"]').innerText()), '2: the box, start 6.5, marked as our starting figure');
    await box.fill('4'); await box.press('Enter');
    await page.waitForTimeout(800);
    ok(await page.locator('[data-design-finding^="roomsmall:"]').filter({ hasText: 'Bedroom 2' }).count() === 0, '2: typing 4 clears the finding');
    ok(/yours/i.test(await page.locator('[data-design-limit-from="roomLive"]').innerText()), '2: the box says it is your figure');
    await box.fill('8'); await box.press('Enter');
    await page.waitForTimeout(800);
    const row8 = page.locator('[data-design-finding^="roomsmall:"]').filter({ hasText: 'Bedroom 2' });
    ok(await row8.count() === 1 && /smaller than 8 m²/.test(await row8.first().innerText()) && /your figure/.test(await row8.first().locator('[data-design-basis]').innerText()), '2 and 5: typing 8 finds it again and the basis is your figure', await row8.first().innerText().catch(() => ''));
    await box.fill('0'); await box.press('Enter');
    await page.waitForTimeout(800);
    ok(await page.locator('[data-design-finding^="roomsmall:"]').count() === 0, '2: typing 0 switches the finding off');
    await box.fill('500'); await box.press('Enter');
    await page.waitForTimeout(500);
    const refused = await page.locator('[data-design-limit-from="roomLive"]').innerText();
    ok(/100/.test(refused) && await page.locator('[data-design-limit="roomLive"].is-invalid').count() === 1, '2: 500 is refused in words with the range', refused);
    await box.fill('7'); await box.press('Enter');
    await page.waitForTimeout(500);
    ok(JSON.parse(await page.evaluate(() => localStorage.getItem('bimcraft.designlimits') || '{}')).roomLive === 7, '2: the typed figure is kept for a reload');
    // 3: a 1.2 m2 room gives no finding; a room named Bath at any size gives none
    const tiny = (await rpc('tools.call', { name: 'ifc_batch', arguments: { steps: [{ tool: 'walls_add', args: { level, points: [[50000, 0], [51200, 0], [51200, 1000], [50000, 1000], [50000, 0]] } }] } })).result?.structuredContent?.steps?.[0]?.result?.walls || [];
    await val('opening_add', { wall: tiny[0], kind: 'door', offset: 100 });
    await val('ifc_batch', { steps: [{ tool: 'walls_add', args: { level, points: [[60000, 0], [62000, 0], [62000, 2000], [60000, 2000], [60000, 0]] } }] });
    const all = (await val('rooms_list', { level })).rooms;
    const bath = all.find((x) => x.area_m2 > 2.5 && x.area_m2 < 4 && x.guid !== sp?.guid);
    if (bath) await val('room_set', { guid: bath.guid, name: 'Bath' });
    await page.evaluate(() => localStorage.setItem('bimcraft.designlimits', JSON.stringify({ roomLive: 30 })));
    await page.click('[data-rtab="design"]'); await page.waitForTimeout(1200);
    const names = await page.locator('[data-design-finding^="roomsmall:"]').allInnerTexts();
    ok(!!bath && names.length >= 1 && !names.some((x) => /Bath/.test(x)) && !names.some((x) => /1\.[0-9] m²/.test(x.split('\n').slice(-3).join(' ')) && /Area: 1\./.test(x)), '3: Bath gets no finding at any size, the 1.2 m2 space none either', names.map((x) => x.replace(/\n+/g, ' / ')).join(' | '));
    await page.evaluate(() => localStorage.removeItem('bimcraft.designlimits'));
    await page.click('[data-rtab="design"]'); await page.waitForTimeout(800);
    // 4: a batch that cuts a 12 m2 room into 7 and 5
    const big = (await rpc('tools.call', { name: 'ifc_batch', arguments: { steps: [{ tool: 'walls_add', args: { level, points: [[70000, 0], [74000, 0], [74000, 3000], [70000, 3000], [70000, 0]] } }] } })).result?.structuredContent?.steps?.[0]?.result?.walls || [];
    await val('opening_add', { wall: big[0], kind: 'door', offset: 500 });
    const cut = [{ tool: 'walls_add', args: { level, points: [[72333, 0], [72333, 3000]] } }];
    const pv4 = await val('ifc_batch', { steps: cut, preview: true, label: 'cut a room' });
    await card.waitFor({ timeout: 15000 });
    const t4b = await design.innerText();
    ok(pv4.would.design.added.some((x) => x.kind === 'roomsmall' && x.title && x.guids.length) && /would add \d+ finding/.test(t4b) && /smaller than 6\.5 m²/.test(t4b), '4: the card lists the new room-size finding', t4b);
    ok(await page.locator('[data-batch-apply]').isEnabled(), '4: Apply stays on');
    await page.click('[data-batch-apply]');
    await card.waitFor({ state: 'detached', timeout: 30000 });
    const wallNew = (await val('walls_find', {})).walls?.find?.((x) => Math.abs((x.start?.[0] ?? x.a?.[0] ?? 0) - 72333) < 5)?.guid;
    if (wallNew) {
      const pv5 = await val('ifc_batch', { steps: [{ tool: 'elements_delete', args: { guids: [wallNew] } }], preview: true });
      await card.waitFor({ timeout: 15000 });
      ok(pv5.would.design.cleared >= 1 && /clear [1-9]\d* finding/.test(await design.innerText()), '4: a batch that removes that wall says it clears the finding', await design.innerText());
      await page.click('[data-batch-discard]');
    } else console.log('     (could not find the new wall to remove it again)');
  }

  console.log('== help');
  const help = await page.evaluate(async () => (await fetch('/assets/apps/bimcraft/dev/help/help.js', { cache: 'no-store' })).text());
  ok(/preview: true/.test(help), 'the compiled help served to the lab says it');
} catch (e) {
  fail++; console.log('  FAIL threw: ' + e.stack);
  await page.screenshot({ path: path.join(REPO, 'tmp/mw768-fail.png') }).catch(() => {});
} finally {
  const heard = problems.length;
  for (let i = problems.length - 1; i >= 0; i--) if (/status of 429 .*\/api\/(account\/library-session|library\/connect-auto)/.test(problems[i])) problems.splice(i, 1);
  console.log('     429 rate-limit console lines set aside: ' + (heard - problems.length));
  ok(!problems.length, 'no console errors', problems.slice(0, 5).join(' | '));
  await browser.close();
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
}
