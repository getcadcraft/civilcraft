#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw160.mjs — 0.14 MW.160 (views saved by name) on the page as it ships: https://getcadcraft.com/lab/partcraft (headless
 * Chromium, the Exact Solids add-on for the two bodies). A part with two bodies and one sketch shown: View › Views › Save view, the name box, going back by
 * click and by Alt+1 … Alt+4, rename and update from the row's actions, a deleted body, save and open again, undo, reduced
 * motion, Find a command and an assembly.
 *   node tools/partcraft-test/browser-mw160.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import { startHarness, cliArgs } from './browser-harness.mjs';

const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ok, pc, built, shot, problems } = h;
// two separate bodies, each hidden on its own, need the Exact Solids add-on (the default kernel keeps one solid): switched on for this browser
await pc(() => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}), 'exact-solids': true }; localStorage.setItem(k, JSON.stringify(p)); });
await h.open();
await page.waitForFunction(() => window.ccAddons, null, { timeout: 30000 });
await page.waitForTimeout(1500);
const status = () => h.statusText();
const camNow = () => pc(() => window.partcraft.view.camState());
const close = (a, b, tol = 1e-6) => !!a && !!b && ['eye', 'target', 'up'].every((k) => a[k].every((x, i) => Math.abs(x - b[k][i]) <= (k === 'up' ? 1e-3 : tol))) && Math.abs(a.half - b.half) <= tol;
const dirOf = (c) => { const d = c.target.map((x, i) => x - c.eye[i]), l = Math.hypot(...d); return d.map((x) => x / l); };
const same = (a, b) => !!a && !!b && dirOf(a).every((x, i) => Math.abs(x - dirOf(b)[i]) < 1e-3) && a.target.every((x, i) => Math.abs(x - b.target[i]) < 1e-3) && Math.abs(a.half - b.half) < 1e-3;
const hidden = () => pc(() => Object.entries(window.partcraft.part.bodyInfo || {}).filter(([, v]) => v.hidden).map(([k]) => k));
const views = () => pc(() => JSON.parse(JSON.stringify((window.partcraft.mode === 'assembly' ? window.partcraft.asm : window.partcraft.part).savedViews || [])));
const menu = async () => { if (!(await pc(() => document.querySelector('[data-views-menu]').open))) await page.click('[data-views-menu] > summary'); };
const goName = async (name) => { await menu(); await page.click(`[data-saved-views] [data-saved-view]:has-text("${name}")`); };
const saveView = async (name) => {
  await menu(); await page.click('[data-views-menu] [data-cmd="view-save"]');
  await page.waitForSelector('dialog[open] [data-view-name]');
  const offered = await page.inputValue('dialog[open] [data-view-name]');
  const focused = await pc(() => document.activeElement?.matches('[data-view-name]'));
  if (name) await page.keyboard.type(name);
  await page.keyboard.press('Enter');
  await page.waitForSelector('dialog.pc-dialog', { state: 'detached' });
  return { offered, focused };
};
const act = async (name, what) => {
  await menu();
  await page.click(`[data-saved-views] .pc-views-row:has-text("${name}") [data-saved-view]`, { button: 'right' });
  await page.click(`[data-saved-views] [data-view-act="${what}"]`);
};
const turn = (yaw, pitch, zoom = 1) => pc(([y, p, z]) => { const v = window.partcraft.view; v.orbitBy(y, p); if (z !== 1) v.zoomBy(z); }, [yaw, pitch, zoom]);

try {
  console.log('\n== MW.160: views saved by name');
  const text = await pc(() => {
    const { P, S } = window.partcraft;
    const part = P.newPart('Clip');
    const rect = (a, b) => { const s = S.newSketch(); S.addRect(s, a, b); return s; };
    const sk = (s) => P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: s });
    P.addFeature(part, 'extrude', { sketch: sk(rect([0, 0], [40, 20])).id, depth: 10 });
    P.addFeature(part, 'extrude', { sketch: sk(rect([60, 0], [90, 30])).id, depth: 8 });
    sk(rect([0, 40], [30, 55]));
    return P.toJSON(part);
  });
  ok(!text.includes('savedViews'), 'a part with no views writes no savedViews key');
  await pc((t) => window.partcraft.openText(t, 'clip.partcraft.json'), text);
  await built();
  await page.waitForTimeout(300);
  const bodies = await pc(() => (window.partcraft.regen.bodies || []).map((b) => b.id));
  ok(bodies.length === 2, `two bodies and one sketch shown (${bodies.join(', ')})`);

  console.log('-- 1. turn, hide a body, Save view');
  await turn(110, -50, 1.4);
  await page.locator('[data-props] li button').filter({ hasText: /^Hide/ }).first().click();
  const hid1 = await hidden();
  ok(hid1.length === 1, 'one body hidden with its Hide button: ' + hid1.join());
  const cam1 = await camNow();
  const first = await saveView('Underside');
  ok(first.offered === 'View 1' && first.focused, `the name box opens focused with "${first.offered}"`);
  ok((await views()).map((v) => v.name).join() === 'Underside', 'saved as Underside');
  ok(/Underside/.test(await status()), 'status: ' + (await status()));

  console.log('-- 2. turn elsewhere, show the body, save a second');
  await turn(-150, 45, 0.7);
  await pc(() => window.partcraft.view.panBy(0.1, 0.05));
  await page.locator('[data-props] li button').filter({ hasText: /^Show/ }).first().click();
  ok((await hidden()).length === 0, 'the body is shown again');
  const cam2 = await camNow();
  const second = await saveView('Front left');
  ok(second.offered === 'View 2', 'the second name offered is View 2');
  await menu(); await shot('mw160-menu'); await page.keyboard.press('Escape');
  await pc(() => { document.querySelector('[data-views-menu]').open = false; });

  console.log('-- 3. click a name');
  const undoDepth = await pc(() => window.partcraft.hist.undoStack.length);
  await pc(() => { window.__mw = []; const v = window.partcraft.view, f = v.putFrame.bind(v); v.putFrame = (fr, last) => { window.__mw.push([performance.now(), last]); return f(fr, last); }; });
  await goName('Underside');
  await page.waitForTimeout(900);
  const frames = await pc(() => window.__mw.splice(0));
  ok(frames.length >= 2 && frames[frames.length - 1][1] === true, `the view glides: ${frames.length} frames over ${Math.round(frames[frames.length - 1][0] - frames[0][0])} ms`);
  ok(same(await camNow(), cam1), 'Underside: the camera is back where it was saved');
  ok((await hidden()).join() === hid1.join(), 'and the body is hidden again');
  await shot('mw160-underside');
  await goName('Front left');
  await page.waitForTimeout(900);
  ok(same(await camNow(), cam2) && (await hidden()).length === 0, 'Front left: the camera is back and the body too');
  ok(await pc(() => window.partcraft.hist.undoStack.length) === undoDepth, 'going to a view adds no undo step');

  console.log('-- 4. Alt+1, Alt+2');
  await page.locator('.pc-gl, canvas').first().focus().catch(() => {});
  await page.keyboard.press('Alt+Digit1'); await page.waitForTimeout(900);
  ok(same(await camNow(), cam1) && (await hidden()).length === 1, 'Alt+1 goes to Underside');
  await page.keyboard.press('Alt+Digit2'); await page.waitForTimeout(900);
  ok(same(await camNow(), cam2) && (await hidden()).length === 0, 'Alt+2 goes to Front left');
  await page.keyboard.press('Alt+Digit4'); await page.waitForTimeout(100);
  ok(/No saved view 4/.test(await status()), 'Alt+4 with no fourth view says so: ' + (await status()));

  console.log('-- a part that was only looked at is not marked as changed');
  const saved = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  await pc((t) => window.partcraft.openText(t, 'clip.partcraft.json'), saved);
  await built(); await page.waitForTimeout(300);
  await goName('Underside'); await page.waitForTimeout(700);
  ok(await pc(() => window.partcraft.dirty === false && window.partcraft.hist.undoStack.length === 0), 'after going to a view: not changed, nothing to undo');

  console.log('-- 5. rename and update from the right-click actions');
  await act('Underside', 'rename');
  await page.waitForSelector('dialog[open] [data-view-name]');
  await page.keyboard.type('Ribs'); await page.keyboard.press('Enter');
  await page.waitForSelector('dialog.pc-dialog', { state: 'detached' });
  ok((await views()).map((v) => v.name).join() === 'Ribs,Front left', 'renamed to Ribs');
  await turn(40, 25, 1.2);
  const cam3 = await camNow();
  await act('Ribs', 'update');
  ok(await pc(() => window.partcraft.dirty === true), 'an update marks the part changed');
  await goName('Front left'); await page.waitForTimeout(700);
  await goName('Ribs'); await page.waitForTimeout(700);
  ok(same(await camNow(), cam3) && !same(cam3, cam1), 'Ribs now returns to the new place');
  await act('Front left', 'up');
  ok((await views()).map((v) => v.name).join() === 'Front left,Ribs', 'Move up reorders');
  await pc(() => window.partcraft.undoRedo(true));
  ok((await views()).map((v) => v.name).join() === 'Ribs,Front left', 'Undo takes the move back');
  await pc(() => { document.querySelector('[data-views-menu]').open = false; });
  await menu(); await page.click('[data-saved-views] .pc-views-row:has-text("Ribs") [data-view-more]');
  ok(await page.isVisible('[data-saved-views] [data-view-act="delete"]'), 'the ⋯ button opens the same actions');
  await shot('mw160-actions');
  await page.click('[data-saved-views] .pc-views-row:has-text("Ribs") [data-view-more]');
  await pc(() => { document.querySelector('[data-views-menu]').open = false; });

  console.log('-- 7. save, reload, open; undo after Save view');
  await saveView('');
  ok((await views()).length === 3, 'Enter alone keeps the offered name: ' + (await views()).map((v) => v.name).join());
  await pc(() => window.partcraft.undoRedo(true));
  ok((await views()).length === 2, 'Undo after Save view removes it');
  const file = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  await h.open(); await built();
  // the reload offers the autosaved copy: say no, the file just saved is opened instead
  await page.waitForTimeout(800);
  await pc(() => document.querySelector('dialog[data-autosave-dialog][open]')?.close());
  await pc((t) => window.partcraft.openText(t, 'clip.partcraft.json'), file);
  await built(); await page.waitForTimeout(300);
  await menu();
  const names = await page.locator('[data-saved-views] [data-saved-view]').allTextContents();
  ok(names.length === 2 && /^Ribs/.test(names[0]) && /^Front left/.test(names[1]), 'after a reload and open both views are listed: ' + names.join(' | '));
  await pc(() => { document.querySelector('[data-views-menu]').open = false; });

  console.log('-- 6. delete the body a view hid');
  ok((await views())[0].hide.bodies.join() === hid1.join(), 'Ribs hides ' + hid1.join());
  await pc((id) => { const pc_ = window.partcraft; pc_.commit('delete', () => { const i = pc_.part.features.findIndex((f) => f.id === id.split(/[^f0-9]/)[0]); pc_.part.features.splice(i, 1); }); }, hid1[0]);
  await built();
  const before = problems.length;
  await goName('Ribs'); await page.waitForTimeout(700);
  ok(problems.slice(before).filter((p) => !/429/.test(p)).length === 0 && same(await camNow(), cam3) && await pc(() => window.partcraft.regen.bodies.length === 1), 'the view applies with its body gone, no error');

  console.log('-- base planes go with the view');
  await pc(() => window.partcraft.run('view-planes'));
  const off = await pc(() => !window.partcraft.settings.planes);
  await goName('Front left'); await page.waitForTimeout(700);
  ok(off && await pc(() => window.partcraft.settings.planes === true), 'a view saved with the base planes shown shows them again');

  console.log('-- 8. reduced motion');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await pc(() => { window.__mw = []; const v = window.partcraft.view, f = v.putFrame.bind(v); v.putFrame = (fr, last) => { window.__mw.push(last); return f(fr, last); }; });
  await goName('Ribs');
  const now = await camNow(), one = await pc(() => window.__mw.splice(0));
  ok(one.length === 1 && one[0] !== false && same(now, cam3), 'with reduced motion the change is immediate (one frame)');
  await page.emulateMedia({ reducedMotion: 'no-preference' });

  console.log('-- Find a command');
  await page.keyboard.press('Control+K');
  await page.waitForSelector('dialog[open] input');
  await page.keyboard.type('Front left');
  await page.waitForTimeout(250);
  const found = await pc(() => document.querySelector('dialog[open]').textContent);
  ok(/Front left/.test(found.replace(/^.{0,0}/, '')), 'Find lists the view by its name');
  await goNameFromPalette();
  async function goNameFromPalette() {
    await page.keyboard.press('Enter'); await page.waitForTimeout(700);
    ok(same(await camNow(), cam2), 'and Enter goes there');
  }
  await page.keyboard.press('Control+K');
  await page.waitForSelector('dialog[open] input');
  await page.keyboard.type('Save view');
  await page.waitForTimeout(250);
  ok(/Save view/.test(await pc(() => [...document.querySelectorAll('dialog[open] li, dialog[open] [role="option"]')].map((e) => e.textContent).join('|'))), 'Find lists Save view');
  await page.keyboard.press('Escape');

  console.log('-- an assembly keeps its own views');
  await h.tool('asm-new');
  await page.waitForFunction(() => window.partcraft.mode === 'assembly' && window.partcraft.view.instances?.length, null, { timeout: 30000 });
  await page.waitForTimeout(500);
  ok((await views()).length === 0, 'a new assembly starts with no views');
  await pc(() => { const a = window.partcraft.asm; a.instances[0].hidden = true; });
  await turn(60, -20);
  const asmCam = await camNow();
  await saveView('Empty');
  ok((await views())[0].hide.bodies.length === 1, 'the assembly view keeps the hidden part by its id');
  await pc(() => { delete window.partcraft.asm.instances[0].hidden; });
  await turn(-90, 30);
  await page.keyboard.press('Alt+Digit1'); await page.waitForTimeout(900);
  ok(same(await camNow(), asmCam) && await pc(() => window.partcraft.asm.instances[0].hidden === true && window.partcraft.view.instances.length === 0), 'Alt+1 turns back and hides the part again');
  await shot('mw160-assembly');
  const bad = problems.filter((p) => !/429|Too Many Requests/.test(p));
  ok(bad.length === 0, 'no console errors' + (bad.length ? ': ' + bad.slice(0, 5).join(' / ') : ''));
} catch (e) { await h.failed(e); }
await h.finish();
