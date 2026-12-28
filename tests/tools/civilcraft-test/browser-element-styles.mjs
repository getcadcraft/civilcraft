#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-element-styles.mjs: element styles (s-3037) against /lab/civilcraft (the dev build): the panel, the controls on each
 * object, the surface display dropdowns, preferences, the other dialogs, the three other views, and every "parcel" menu entry.
 *   flock /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session s3037 --lab --timeout 900 -- tools/civilcraft-test/browser-element-styles.mjs
 * Screenshots in $CC_SHOTS, else tmp/ beside the run.
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const SHOTS = process.env.CC_SHOTS || path.resolve('tmp/shots/civilcraft-element-styles');
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 600) : '')); } };
const browser = await launch({ webgl: true });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); } catch { /* */ } delete window.showSaveFilePicker; delete window.showOpenFilePicker; });
  await ctx.addCookies(labCookie());
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });   // 429: the lab's own rate limit on the Library sign-in after several loads
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  page.on('dialog', (d) => d.accept());
  page.on('response', (r) => { if (r.status() >= 400) console.log('  info HTTP ' + r.status() + ' ' + r.url().replace(BASE, '').slice(0, 120)); });
  const E = (fn, arg) => page.evaluate(fn, arg);
  const wait = (ms = 400) => page.waitForTimeout(ms);
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, n + '.png') });
  const boot = async (q = '') => {
    await page.goto(BASE + '/lab/civilcraft' + q, { waitUntil: 'networkidle' });
    await wait(800);
    while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await wait(150); }
    await page.waitForFunction(() => window.civilcraft?.project);
  };
  const project = { format: 'civilcraft-project', version: 1, name: 'element styles', units: 'ft', seq: 900,
    points: [['1', 0, 0, 10, 'EP'], ['2', 100, 0, 12, 'EP'], ['3', 100, 100, 14, 'GRD'], ['4', 0, 100, 11, 'GRD'], ['5', 50, 50, 13, 'GRD']] };
  const load = async () => {
    await E(async (f) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(f, 'es.civilcraft.json'); }, JSON.stringify(project));
    await wait(1200);
    if (await page.$('.nh-offer [data-k="no"]')) { await page.click('.nh-offer [data-k="no"]'); await wait(200); }
    await E(() => window.civilcraft.command('fit')); await wait(600);
  };
  const at = (x, y) => E(([x, y]) => window.civilcraft.toScreen(x, y), [x, y]);
  const click = async (x, y) => { const p = await at(x, y); await page.mouse.move(p.x, p.y); await wait(80); await page.mouse.click(p.x, p.y); await wait(250); };
  const draw = async (tool, pts) => { await E((t) => window.civilcraft.setTool(t), tool); await wait(150); for (const [x, y] of pts) await click(x, y); await page.keyboard.press('Enter'); await wait(500); await E(() => window.civilcraft.setTool('select')); await wait(150); };
  const state = (k) => E((k) => JSON.parse(JSON.stringify(window.civilcraft.project.state[k] ?? null)), k);
  const select = async (s) => { await E((s) => window.civilcraft.select(s), s); await wait(); };
  const styled = (type) => E((type) => window.civilcraft.view.scene().items.filter((i) => i.st?.type === type).map((i) => ({ name: i.st.name, existing: i.st.existing, color: i.color || null, dash: i.dash || null })), type);
  const cmd = async (c) => { await E((c) => window.civilcraft.command(c), c); await wait(600); };

  await boot('?workspace=classic');   // the layout of the request's pictures
  await load();
  console.log('\n1. objects, then their element style controls');
  await draw('feature', [[10, 20], [90, 25]]);
  await draw('pad', [[20, 40], [50, 40], [50, 70], [20, 70]]);
  await draw('parcel', [[55, 55], [90, 55], [90, 90], [55, 90]]);
  await draw('alignment', [[5, 5], [95, 95]]);
  const f = (await state('features'))[0], pad = (await state('pads'))[0], par = (await state('parcels'))[0], al = (await state('alignments'))[0];
  ok(!!(f && pad && par && al), 'a feature line, a pad, a parcel and an alignment drawn', { f: !!f, pad: !!pad, par: !!par, al: !!al });
  ok((await state('elementStyles')) === null, 'nothing about element styles is in the drawing yet');

  const pickExisting = async (attr) => { await page.locator('[data-' + attr + '-existing]').check(); await wait(); };
  const pickFirst = async (sel) => { const v = await page.locator(sel).evaluate((s) => s.options[1]?.value || ''); await page.selectOption(sel, v); await wait(); return v; };
  if (f) { await select({ kind: 'feature', id: f.id }); await pickExisting('fl-es'); const n = await pickFirst('[data-fl-es-es]'); const g = (await state('features'))[0]; ok(g.existing === true && g.es === n && !!n, 'feature line: existing and a style are kept', g); ok((await styled('Linear feature')).some((i) => i.existing && i.color && i.dash), 'the plan draws it with the existing look', await styled('Linear feature')); await shot('01-feature'); }
  // a profile to list
  await E((id) => window.civilcraft.project.change('pvis', (s) => { s.alignments.find((a) => a.id === id).pvis = [{ sta: 0, z: 12, L: 0 }, { sta: 127, z: 13, L: 0 }]; }), al?.id); await wait();
  if (al) { await select({ kind: 'alignment', id: al.id }); await pickExisting('al-es'); await pickFirst('[data-al-es-es]'); ok((await state('alignments'))[0].existing === true, 'alignment: existing element'); ok(await page.locator('[data-prof-es]').count() > 0, 'the profiles list has an element style per profile'); await shot('02-alignment'); }
  if (pad) { await select({ kind: 'pad', id: pad.id }); await pickExisting('pad-es'); for (const k of ['es', 'esday', 'eswall']) ok(await page.locator('[data-pad-es-' + k + ']').count() === 1, 'pad: the ' + k + ' dropdown'); await pickFirst('[data-pad-es-esday]'); ok(await page.locator('[data-pad-es-eswall]').evaluate((x) => [...x.options].map((o) => o.value).join()) === ',Wall', 'the pad wall line takes Pad wall styles');  ok(!!(await state('pads'))[0].esDay, 'pad: the daylight line style is kept'); await shot('03-pad'); }
  if (par) { await select({ kind: 'parcel', id: par.id }); ok(await page.locator('[data-pc-es-styles]').count() === 1, 'parcel Properties has the element style controls'); await pickExisting('pc-es'); await pickFirst('[data-pc-es-es]'); ok((await state('parcels'))[0].existing === true, 'parcel: existing element'); await shot('04-parcel'); }

  console.log('\n2. the surface display dropdowns and preferences');
  await select(null);
  const parts = await E(() => [...document.querySelectorAll('[data-es-part]')].map((s) => [s.dataset.esPart, s.options.length]));
  ok(parts.length === 9 && parts.every(([p, n]) => n >= 1), 'nine element style dropdowns on Display', parts);
  const hidden = await E(() => { let n = document.querySelector('[data-es-part="contours"]'); const out = []; while (n && n !== document.body) { const cs = getComputedStyle(n); if (cs.display === 'none' || n.hidden || cs.visibility === 'hidden') out.push(n.tagName + '.' + n.className); n = n.parentElement; } return out; });
  console.log('  info hidden ancestors of the Display dropdowns: ' + JSON.stringify(hidden));
  await E(() => document.querySelector('[data-es-part="contours"]').closest('details:not([open])')?.setAttribute('open', ''));
  await page.locator('[data-es-part="contours"]').scrollIntoViewIfNeeded({ timeout: 8000 }); await pickFirst('[data-es-part="triangles"]');
  ok(!!(await E(() => window.civilcraft.project.state.display.es?.triangles)), 'the triangle style is kept with the drawing', await state('display'));
  await page.click('[data-es-prefs="surface"]'); await page.waitForSelector('[data-prefs-dialog="surface"][open]');
  await page.click('[data-prefs-save]'); await wait();
  ok(await page.locator('[data-prefs-use="Default"]').count() === 1, 'the Default preference is saved'); await shot('05-preferences');
  await page.keyboard.press('Escape'); await wait();

  console.log('\n3. the Element styles panel');
  await cmd('element-styles');
  ok(await page.locator('[data-es-panel]').count() === 1, 'the panel opens');
  await page.locator('[data-es-cat]').selectOption('template'); await page.locator('[data-es-name]').selectOption('Curb top back'); await wait();
  ok((await page.locator('[data-es-f-class]').inputValue()) === 'Civil-Site-TemplateFeature-CurbTopBack', 'the classification of a template feature');
  await page.locator('[data-es-type]').selectOption('Template feature'); await shot('06b-class');
  await page.locator('[data-es-cat]').selectOption('all');
  await page.selectOption('[data-es-cat]', 'linear'); await wait(200);
  await page.selectOption('[data-es-name]', 'Default'); await wait(200);
  await page.check('[data-es-own-color]'); await wait();
  await page.locator('[data-es-f-color]').evaluate((i) => { i.value = '#c02060'; i.dispatchEvent(new Event('change', { bubbles: true })); }); await wait();
  ok((await state('elementStyles'))?.some((r) => r.design?.plan?.color === '#c02060' || r.existing?.plan?.color === '#c02060'), 'a changed color is kept as a difference', await state('elementStyles'));
  await shot('06-manager');
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 40000 }), page.click('[data-es-export]')]);
  const csv = fs.readFileSync(await dl.path(), 'utf8');
  ok(csv.split('\n').length > 250, 'Export writes the whole standard', csv.split('\n').length);
  await page.setInputFiles('[data-es-file]', { name: 'std.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) }); await wait(1000);
  ok(/\b0 added, 0 changed/.test(await page.locator('[data-es-report]').textContent()), 'importing the export changes nothing', await page.locator('[data-es-report]').textContent());
  await page.click('[data-es-close]'); await wait();

  console.log('\n4. description keys, template editor, code list, traverse, offset alignment, terrains');
  await page.locator('[data-codes-open]').first().evaluate((b) => b.click()); await page.waitForSelector('[data-codes-dialog][open]');
  await page.click('[data-codes-add]'); await wait(200);
  ok(await page.locator('[data-codes-es]').count() >= 1 && await page.locator('[data-codes-existing]').last().inputValue() === 'yes', 'description keys: style column, a new key is Existing Yes');
  ok(await page.locator('#cv-lc-pc').count() === 1 && await page.locator('#cv-lc-pt').count() === 1, 'PC and PT code fields'); await shot('07-desckeys');
  await page.keyboard.press('Escape'); await wait();
  await cmd('corridor-templates');
  const newBtn = page.locator('[data-tpl-new]').first();
  if (await newBtn.count()) {
    await newBtn.click(); await page.waitForSelector('[data-tpl-editor][open]');
    ok(await page.locator('[data-tpl-ptes]').count() >= 1 && await page.locator('[data-tpl-ptex]').first().inputValue() === 'no', 'template points: style and Existing (No)');
    // s-3194: template feature styles on points, no Kind column on components, the style says the kind
    const opts = (sel) => page.locator(sel).first().evaluate((x) => [...x.options].map((o) => o.value));
    ok((await opts('[data-tpl-ptes]')).includes('Curb flowline') && !(await opts('[data-tpl-ptes]')).includes('Sidewalk ramp'), 'template points take Template feature styles');
    if (!(await page.locator('[data-tpl-ces]').count())) { await page.locator('[data-tpl-cadd]').click(); await wait(); }
    ok(!/\bKind\b/.test(await page.locator('[data-tpl-comps] thead').innerText()), 'the components table has no Kind column');
    await page.locator('[data-tpl-ces]').first().selectOption('Base'); await wait();
    await page.locator('[data-tpl-ces]').first().selectOption(''); await wait();
    ok((await page.locator('[data-tpl-ces]').first().evaluate((x) => x.options[0].textContent)) === 'Default (Base)', 'a picked style sets the kind, and Default names it', await page.locator('[data-tpl-ces]').first().evaluate((x) => x.options[0].textContent));
    await shot('08b-components');
    await page.locator('[data-tpl-codelist]').click(); await page.waitForSelector('[data-codelist-dialog][open]');
    await page.click('[data-codelist-add]'); await page.locator('[data-codelist-rows] input').fill('P1');
    await page.locator('[data-codelist-rows] select').last().selectOption('yes'); await page.click('[data-codelist-save]'); await wait();
    ok(await page.locator('[data-tpl-points] ~ datalist option, [data-tpl-editor] datalist option').count() >= 1, 'the code list is offered on the Code field'); await shot('08-template');
    await page.locator('[data-tpl-cancel]').click(); await wait();
  } else ok(false, 'no New template button found');
  await E(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close())); await wait();
  await select({ kind: 'alignment', id: al?.id });
  await cmd('offset-alignment');
  if (await page.locator('[data-oa-new]').count()) { await page.fill('[data-oa-dist]', '10'); await page.click('[data-oa-new]'); await wait(800); ok(await page.locator('[data-oa-es-styles]').count() >= 1, 'offset alignment: element style controls'); await shot('09-offset'); }
  else ok(false, 'no offset alignment panel');
  await E(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close())); await wait();
  await E(() => document.querySelectorAll('[role="dialog"][open] .cv-x').forEach((x) => x.click())); await wait();
  await cmd('terrains');
  await page.getByRole('button', { name: 'New terrain' }).click(); await wait(800);
  const sum = page.locator('details[data-tn] > summary').first();
  if (await sum.count() && !(await page.locator('[data-tn-own]').first().isVisible())) { await sum.click(); await wait(); }
  const own = await E(() => ({ selects: document.querySelectorAll('[data-tn-es]').length, existing: document.querySelectorAll('[data-tn-existing]').length, interval: document.querySelectorAll('[data-tn-interval]').length, prefs: document.querySelectorAll('[data-tn-prefs]').length }));
  ok(own.selects === 7 && own.existing === 1 && own.interval === 1 && own.prefs === 1, 'terrain: Existing, seven item styles, contour interval, Preferences', own);
  if (own.existing) { await page.locator('[data-tn-existing]').check(); await wait(); ok((await state('terrains'))[0].existing === true, 'terrain: existing element is kept'); await page.locator('[data-tn-own]').scrollIntoViewIfNeeded(); }
  await shot('10-terrains');

  console.log('\n5. profile, cross section, 3D');
  if (al) { await select({ kind: 'alignment', id: al.id }); await cmd('profile'); await shot('11-profile'); await cmd('profile'); await cmd('sections'); await wait(600); await shot('12-sections'); await cmd('sections'); }
  await cmd('view3d'); await wait(2500); await shot('13-3d'); await cmd('view3d'); await wait(600);

  console.log('\n6. the parcel menu (page 7 of the request), in both layouts');
  for (const q of ['', '?workspace=pro-cad1']) {
    await boot(q); await load(); await draw('parcel', [[55, 55], [90, 55], [90, 90], [55, 90]]);
    const entries = await E(() => [...document.querySelectorAll('[data-cmd*="parcel"], [data-ws-cmd*="parcel"], [data-command*="parcel"]')].map((b) => ({ cmd: b.dataset.cmd || b.dataset.wsCmd || b.dataset.command, text: b.textContent.trim().slice(0, 40), title: b.title })));
    console.log('  info ' + (q || 'classic') + ': ' + JSON.stringify(entries));
    const named = await E(() => [...document.querySelectorAll('button, [role="menuitem"], [role="tab"], summary')].filter((b) => /parcel/i.test(b.textContent)).map((b) => ({ text: b.textContent.trim().replace(/\s+/g, ' ').slice(0, 50), shown: !!b.offsetParent })));
    console.log('  info controls naming parcels: ' + JSON.stringify(named));
    // real clicks, as a person would, on the toolbar entries and the Parcels buttons (a drawing with a parcel and no alignment)
    for (const sel of ['.cv-tools [data-cmd="dw-toparcel"]', '.cv-tools [data-cmd="parcel-row"]', '.cv-tools [data-cmd="table-parcels"]', '[data-pc-draw]', '[data-pc-row]', '[data-ptb-add]']) {
      await E(() => window.civilcraft.select(null)); await wait(300);
      let l = page.locator(sel).filter({ visible: true }).first();
      if (!(await l.count())) {   // a toolbar entry may sit in its group's "More" menu: open it as a person would
        const more = page.locator('details.cv-menu').filter({ has: page.locator(sel) }).locator('> summary').filter({ visible: true }).first();
        if (await more.count()) { await more.click(); await wait(300); l = page.locator(sel).filter({ visible: true }).first(); }
      }
      if (!(await l.count()) || !(await l.isVisible())) { console.log('  info ' + sel + ': not on screen in this layout'); continue; }
      await l.click({ timeout: 5000 }).catch((e) => console.log('  info click failed ' + sel + ': ' + e.message.split('\n')[0]));
      await wait(700);
      const got = await E(() => ({ panels: [...document.querySelectorAll('dialog[open], [role="dialog"][open]')].map((d) => d.querySelector('h2')?.textContent), status: document.querySelector('[data-status], .cv-status')?.textContent?.replace(/\s+/g, ' ').trim().slice(0, 140) }));
      console.log('  info click ' + sel + ' -> ' + JSON.stringify(got));
      await E(() => { document.querySelectorAll('dialog[open]').forEach((d) => d.close()); document.querySelectorAll('[role="dialog"][open] .cv-x').forEach((x) => x.click()); window.civilcraft.setTool('select'); });
      await wait(300);
    }
    // the same commands with an alignment to work along
    await draw('alignment', [[5, 5], [95, 95]]);
    for (const c of ['parcel-row', 'table-parcels']) {
      await E(() => window.civilcraft.select(null));
      await cmd(c);
      const got = await E(() => ({ row: !!document.querySelector('[data-row-panel]'), dialogs: [...document.querySelectorAll('dialog[open], [role="dialog"][open]')].map((d) => d.querySelector('h2')?.textContent), status: document.querySelector('[data-status], .cv-status')?.textContent?.trim().slice(0, 120) }));
      console.log('  info ' + c + ' -> ' + JSON.stringify(got));
      await E(() => { document.querySelectorAll('dialog[open]').forEach((d) => d.close()); document.querySelector('[data-row-close]')?.click(); window.civilcraft.setTool('select'); });
      await wait(300);
    }
    await shot(q ? '15-parcel-pro' : '14-parcel-classic');
  }
  ok(problems.length === 0, 'no console or page errors', problems.slice(0, 8));
} catch (e) {
  fail++; console.log('  FAIL stopped: ' + (e.stack || e.message).slice(0, 900));
  console.log('  problems: ' + JSON.stringify(problems.slice(0, 8)));
} finally { await browser.close(); }
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
