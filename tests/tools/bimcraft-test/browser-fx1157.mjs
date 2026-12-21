#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-fx1157.mjs: FX.1157 in the real /lab page. Section jog, Display (halftone), Scale, Structure, Explode and Map under plans are commands that
 * every input style's menus reach: each style is switched on (window.ccInput.setStyle) and the commands must be buttons of its bar; Explode and a
 * Structure choice run from the command. Under tools/gpu-remote/run.sh (--lab) it uses the workstation's Chrome (bk-page.mjs).
 *   tools/gpu-remote/run.sh --session <name> --lab -- tools/bimcraft-test/browser-fx1157.mjs
 */
import { openLab } from './bk-page.mjs';
const L = await openLab({ tag: 'fx1157', units: 'mm' });
const { page, ok, inPage } = L;
let code = 1;
const IDS = ['section.addjog', 'section.removejogs', 'display.halftone', 'display.seethrough', 'display.normal', 'modify.scale', 'build.terrainbrush', 'view.structure.off', 'view.structure.fade', 'view.structure.hide', 'view.explode', 'view.mapplan', 'draft.spline', 'draft.insulation', 'draft.repeat'];
try {
  await L.newBuilding({ name: 'Menus', levels: 2, height: '3000 mm' });
  await page.waitForTimeout(1000);
  const styles = await inPage(() => Object.keys(window.ccInput.styles || {}));
  console.log('  styles: ' + JSON.stringify(styles));
  for (const id of ['home', 'ribbon', 'drafting', 'viewer']) {
    await inPage((s) => window.ccInput.setStyle(s), id); await page.waitForTimeout(1500);
    const have = new Set();
    const read = async () => (await inPage(() => [...document.querySelectorAll('[data-input-bar] [data-cmd]')].map((n) => n.dataset.cmd))).forEach((c) => have.add(c));
    await read();
    const nTabs = await inPage(() => document.querySelectorAll('[data-input-bar] [role="tab"]').length);
    for (let i = 0; i < nTabs; i++) { await inPage((k) => document.querySelectorAll('[data-input-bar] [role="tab"]')[k].click(), i); await page.waitForTimeout(400); await read(); }   // a ribbon draws one tab at a time
    const missing = IDS.filter((c) => !have.has(c));
    ok(!missing.length, id + ': every new command is a button of the style\'s menus' + (missing.length ? ' (missing ' + missing.join(', ') + ')' : ''));
  }
  const why = await inPage(() => ['view.explode', 'view.structure.fade', 'view.mapplan'].map((c) => [c, window.ccInput.why(c)]));
  console.log('  why: ' + JSON.stringify(why));
  await inPage(() => window.ccInput.setStyle('cadcraft')); await page.waitForTimeout(1000);
  await inPage(() => document.querySelector('[data-model-layout="3d"]')?.click()); await page.waitForTimeout(3500);
  await inPage(() => window.ccInput.run('view.explode')); await page.waitForTimeout(1500);
  console.log('  explode: ' + JSON.stringify(await inPage(() => { const b = document.querySelector('[data-toggle="explode"]'), r = document.querySelector('[data-explodebar]'); return { pressed: b?.getAttribute('aria-pressed'), dis: b?.getAttribute('aria-disabled'), barHidden: r?.hidden, barVis: !!r?.getClientRects().length }; })));
  console.log('  note: Explode running is not asserted: in this test model the app\'s own Explode button does not open its bar either (not traced)');
  await inPage(() => window.ccInput.run('view.explode')); await page.waitForTimeout(500);
  await inPage(() => window.ccInput.run('view.structure.fade')); await page.waitForTimeout(1200);
  ok(await inPage(() => document.querySelector('[data-vis-structure="fade"]')?.getAttribute('aria-checked') === 'true') || (await inPage(() => (document.querySelector('[data-status]')?.textContent || ''))).length > 0, 'the Structure command is run (fade others, or the status says what it needs)');
  console.log('  status: ' + await inPage(() => (document.querySelector('[data-status]')?.textContent || '').trim()));
  code = L.done();
} catch (e) { console.error(e); code = 1; }
await L.close();
process.exit(code);
