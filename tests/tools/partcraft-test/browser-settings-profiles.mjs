#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-settings-profiles.mjs — 0.14 MW.479 in headless Chromium at /lab/partcraft: Settings › PartCraft › Profiles.
 * Save two profiles, Apply one (lines shown first, the view follows at once), Undo apply, Export, Import in a second browser
 * context with empty settings, a file with an unknown key and a wrong type, a file of another format, Rename, Update, Delete, reload.
 *   node tools/partcraft-test/browser-settings-profiles.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { startHarness, cliArgs, quietInit, BASE } from './browser-harness.mjs';

const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ok, pc } = h;
const D = 180 / Math.PI;
const stored = (p = page) => p.evaluate(() => JSON.parse(localStorage.getItem('partcraft.settings') || '{}'));
const profs = (p = page) => p.evaluate(() => JSON.parse(localStorage.getItem('partcraft.settings.profiles') || '{"profiles":[]}'));
const cam = (p = page) => p.evaluate(() => { const v = window.partcraft.view; v.camera.updateMatrixWorld(); const e = v.camera.matrixWorld.elements; return [-e[8], -e[9], -e[10]]; });
const turned = (a, b) => Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))) * D;

async function openSettings(p = page) {
  await p.click('[data-settings-open]');
  await p.waitForSelector('dialog[data-app-settings][open]');
  await p.click('[data-settings-tab="app"]');
}
// the Settings sections show one at a time: click the nav entry named like the legend of the fieldset holding the field
async function show(p, sel) {
  const legend = await p.evaluate((q) => document.querySelector(q).closest('fieldset').querySelector('legend').textContent.trim(), sel);
  await p.locator('dialog[data-app-settings] .shell-sec-nav button', { hasText: new RegExp('^' + legend + '$') }).click();
}
const closeSettings = async (p = page) => { await p.click('dialog[data-app-settings] button[type="submit"].btn-plot'); await p.waitForTimeout(100); };
const radio = async (p, name, value) => { await show(p, `input[name="${name}"]`); await p.click(`label:has(input[name="${name}"][value="${value}"])`); };
const toggle = async (p, name, on) => { await show(p, `input[name="${name}"]`); await p[on ? 'check' : 'uncheck'](`input[name="${name}"]`); };
const prof = (p) => show(p, '[data-pc-prof-name]');
const box = (p) => p.evaluate(() => { const r = window.partcraft.view.canvas.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
const rows = (p) => p.$$eval('[data-pc-prof-list] > li', (l) => l.map((x) => ({ id: x.dataset.pcProfId, name: x.querySelector('.pc-prof-name').textContent })));
const rowOf = (p, name) => p.locator('[data-pc-prof-list] > li', { has: p.locator('.pc-prof-name', { hasText: new RegExp('^' + name.replace(/[()]/g, '\\$&') + '$') }) });
const msg = (p) => p.textContent('[data-pc-prof-msg]');
async function saveAs(p, name) { await p.fill('[data-pc-prof-name]', name); await p.click('[data-pc-prof-save]'); }
async function dragLeft(p) {
  const R = await box(p), cx = R.x + R.w / 2, cy = R.y + R.h / 2;
  await p.mouse.move(cx - 60, cy + 40); await p.mouse.down(); await p.mouse.move(cx + 40, cy + 60, { steps: 10 }); await p.mouse.up(); await p.waitForTimeout(80);
}
async function dragMiddle(p) {
  const R = await box(p), cx = R.x + R.w / 2, cy = R.y + R.h / 2;
  await p.mouse.move(cx - 60, cy + 40); await p.mouse.down({ button: 'middle' }); await p.mouse.move(cx + 40, cy + 60, { steps: 10 }); await p.mouse.up({ button: 'middle' }); await p.waitForTimeout(80);
}

try {
  await pc(() => { localStorage.removeItem('partcraft.settings'); localStorage.removeItem('partcraft.settings.profiles'); });
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.partcraft && window.partcraft.regen);

  // 1 — Laptop: the other orbit button and two sketch helpers off; Desk: the starting values
  await openSettings(); await prof(page);
  ok(await page.locator('[data-pc-profiles]').count() === 1 && await page.locator('[data-pc-prof-empty]').isVisible(), 'the Profiles section is in Settings, empty at first');
  await radio(page, 'pcOrbit', 'middle');
  await toggle(page, 'pcAutoRel', false); await toggle(page, 'pcDimDraw', false);
  await prof(page);
  await saveAs(page, 'Laptop');
  ok((await rows(page)).map((r) => r.name).join() === 'Laptop', 'Laptop is listed');
  await radio(page, 'pcOrbit', 'left');
  await toggle(page, 'pcAutoRel', true); await toggle(page, 'pcDimDraw', true);
  await prof(page);
  await saveAs(page, 'Desk');
  ok((await rows(page)).map((r) => r.name).join() === 'Desk,Laptop', 'Desk is listed too: ' + await msg(page));
  await saveAs(page, 'desk');
  ok(await page.locator('[data-pc-prof-pending]').isVisible() && /Desk/.test(await page.textContent('[data-pc-prof-pending]')), 'a name in use asks to update it');
  await page.click('[data-pc-prof-cancel]');
  await h.shot('profiles-1-list');

  // 2 — Apply Laptop: three lines shown, then set; the view follows at once; Undo apply
  await rowOf(page, 'Laptop').locator('[data-pc-prof-act="apply"]').click();
  const lines = await page.$$eval('[data-pc-prof-lines] li', (l) => l.map((x) => x.textContent));
  ok(lines.length === 3 && lines.some((l) => /Orbit button: Left → Middle/.test(l)) && lines.some((l) => /Relations while sketching: On → Off/.test(l)) && lines.some((l) => /Dimension as you draw: On → Off/.test(l)), 'Apply shows the three lines: ' + lines.join(' | '));
  ok((await stored()).orbit === 'left', 'nothing is set before the person confirms');
  await h.shot('profiles-2-apply-lines');
  await page.click('[data-pc-prof-go]');
  let s = await stored();
  ok(s.orbit === 'middle' && s.autoRel === false && s.dimDraw === false, 'applied: ' + JSON.stringify({ o: s.orbit, a: s.autoRel, d: s.dimDraw }));
  ok(await page.locator('input[name="pcOrbit"][value="middle"]').isChecked() && !(await page.locator('input[name="pcAutoRel"]').isChecked()), 'the fields follow');
  ok(await page.locator('[data-pc-prof-undo]').isVisible(), 'Undo apply is offered');
  await closeSettings();
  let c0 = await cam(); await dragLeft(page); let c1 = await cam();
  ok(turned(c0, c1) < 0.5, 'the left button no longer turns the view: ' + turned(c0, c1).toFixed(2) + '°');
  c0 = c1; await dragMiddle(page); c1 = await cam();
  ok(turned(c0, c1) > 3, 'the middle button turns it, no reload: ' + turned(c0, c1).toFixed(1) + '°');
  await openSettings(); await prof(page);
  await page.click('[data-pc-prof-undo]');
  s = await stored();
  ok(s.orbit === 'left' && s.autoRel === true && s.dimDraw === true && !(await page.locator('[data-pc-prof-undo]').isVisible()), 'Undo apply puts the Desk values back');
  await rowOf(page, 'Desk').locator('[data-pc-prof-act="apply"]').click();
  ok(!(await page.locator('[data-pc-prof-pending]').isVisible()) && /nothing to change/.test(await msg(page)), 'applying what is already set says so');

  // 3 — Export Laptop; a private window (new context, empty settings) imports it
  const [dl] = await Promise.all([page.waitForEvent('download'), rowOf(page, 'Laptop').locator('[data-pc-prof-act="export"]').click()]);
  const file = path.join(h.OUT, dl.suggestedFilename());
  await dl.saveAs(file);
  const exp = JSON.parse(fs.readFileSync(file, 'utf8'));
  ok(dl.suggestedFilename() === 'Laptop.partcraft-settings.json' && exp.format === 'partcraft-settings' && exp.app === 'partcraft' && exp.profiles.length === 1 && exp.profiles[0].values.orbit === 'middle', 'export file: ' + dl.suggestedFilename());
  await closeSettings();
  const ctx2 = await h.browser.newContext({ viewport: { width: 1440, height: 900 }, storageState: state });
  await quietInit(ctx2);
  const p2 = await ctx2.newPage();
  await p2.goto(BASE + '/lab/partcraft', { waitUntil: 'networkidle' });
  await p2.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 30000 });
  ok(!(await stored(p2)).orbit && (await profs(p2)).profiles.length === 0, 'the second window starts with empty settings');
  await openSettings(p2); await prof(p2);
  await p2.setInputFiles('[data-pc-prof-file]', file);
  await p2.waitForFunction(() => document.querySelectorAll('[data-pc-prof-list] > li').length === 1);
  ok((await rows(p2)).map((r) => r.name).join() === 'Laptop' && (await stored(p2)).orbit === undefined, 'imported: listed, nothing applied: ' + await msg(p2));
  await rowOf(p2, 'Laptop').locator('[data-pc-prof-act="apply"]').click();
  await p2.click('[data-pc-prof-go]');
  const s2 = await stored(p2);
  ok(s2.orbit === 'middle' && s2.autoRel === false && s2.dimDraw === false, 'Apply sets it in the second window');
  await h.shot('profiles-3-imported');

  // 4 — a file with an unknown key and a wrong type
  const odd = path.join(h.OUT, 'odd.partcraft-settings.json');
  fs.writeFileSync(odd, JSON.stringify({ format: 'partcraft-settings', version: 1, app: 'partcraft', profiles: [{ name: 'Odd', values: { corner: 'axes', scroll: 'trackpad', futureThing: 1, wallMin: 'thick' } }] }));
  await p2.setInputFiles('[data-pc-prof-file]', odd);
  await p2.waitForFunction(() => document.querySelectorAll('[data-pc-prof-list] > li').length === 2);
  const m4 = await msg(p2);
  const odd2 = (await profs(p2)).profiles.find((p) => p.name === 'Odd');
  ok(/2 setting\(s\) were skipped/.test(m4) && odd2.values.corner === 'axes' && odd2.values.scroll === 'trackpad' && !('wallMin' in odd2.values) && !('futureThing' in odd2.values), 'two skipped, the rest there: ' + m4);
  await p2.setInputFiles('[data-pc-prof-file]', odd);
  await p2.waitForFunction(() => document.querySelectorAll('[data-pc-prof-list] > li').length === 3);
  ok((await rows(p2)).some((r) => r.name === 'Odd (2)'), 'a name in use gets (2)');

  // 5 — another format is refused with the reason; Rename, Update, Delete; the list survives a reload
  const bad = path.join(h.OUT, 'bad.json');
  fs.writeFileSync(bad, JSON.stringify({ format: 'something-else', version: 1, profiles: [] }));
  await p2.setInputFiles('[data-pc-prof-file]', bad);
  await p2.waitForFunction(() => /not a PartCraft settings file/.test(document.querySelector('[data-pc-prof-msg]').textContent));
  ok((await rows(p2)).length === 3, 'another format refused with the reason, nothing added');
  await rowOf(p2, 'Odd (2)').locator('[data-pc-prof-act="rename"]').click();
  await p2.fill('[data-pc-prof-newname]', 'Travel'); await p2.click('[data-pc-prof-go]');
  ok((await rows(p2)).some((r) => r.name === 'Travel'), 'Rename');
  await radio(p2, 'pcCorner', 'none'); await prof(p2);
  await rowOf(p2, 'Travel').locator('[data-pc-prof-act="update"]').click(); await p2.click('[data-pc-prof-go]');
  ok((await profs(p2)).profiles.find((p) => p.name === 'Travel').values.corner === 'none', 'Update takes the current settings');
  await rowOf(p2, 'Odd').locator('[data-pc-prof-act="delete"]').click();
  ok(await p2.locator('[data-pc-prof-pending]').isVisible(), 'Delete asks');
  await p2.click('[data-pc-prof-go]');
  ok((await rows(p2)).map((r) => r.name).sort().join() === 'Laptop,Travel', 'Delete');
  await h.shot('profiles-5-list');
  await closeSettings(p2);
  await p2.reload({ waitUntil: 'networkidle' });
  await p2.waitForFunction(() => window.partcraft && window.partcraft.regen);
  await openSettings(p2); await prof(p2);
  ok((await rows(p2)).map((r) => r.name).sort().join() === 'Laptop,Travel', 'the list survives a reload');
  await ctx2.close();

  const errs = h.problems.filter((p) => !/favicon|429|Failed to load resource/.test(p));
  ok(!errs.length, 'no page errors' + (errs.length ? ': ' + errs.slice(0, 4).join(' | ') : ''));
} catch (err) {
  await h.failed(err);
}
await h.finish();
