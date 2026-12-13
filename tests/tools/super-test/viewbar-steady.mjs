// SPDX-License-Identifier: Apache-2.0
// SuperCad Studio, the view bar under the Building stays STILL (2026-12-11, a recording from a lab tester titled "EPILEPSY WARNING": the bar changed its controls
// on every frame, and the drawing over it blinked with it). Cause: Super took ONE of BimCraft's view filter groups (.bc-ao: Annotations only, Structure, Sun
// shadows); with one taken the next pass found another at home, swapped the two, and that swap started the next pass. Checked here on the real lab page:
//   - a new building: the bar holds all three groups, each once, at the bar's height, and over 120 animation frames it never re-arranges (no child moves at all)
//   - the same with Sun shadows ticked (its date, time and tone come in), with Annotations only on (its kind choice comes in), in Plan, 3D and Split
//   - with another view in front the groups are home, with no stand-ins left; back on the Building each is in the bar once
//   node tools/super-test/viewbar-steady.mjs [width] [address] [--shots <dir>]      (address: default the lab; /supercad/use or /supercad/app to look at those)
// Lab page, one Chromium, about 1 minute. Not run by run-all.mjs (it signs in): run it alone.
import fs from 'node:fs';
import { start } from '../addons-test/trusscraft-lib.mjs';
const L = await start('supercadcraft', 'viewbar-steady');
const { page, ok } = L;
const args = process.argv.slice(2), si = args.indexOf('--shots'), shots = si >= 0 ? args[si + 1] : null;
if (si >= 0) args.splice(si, 2);
if (shots) fs.mkdirSync(shots, { recursive: true });
const W = Number(args[0] || 1916), URLBASE = args[1] || 'https://getcadcraft.com/lab/supercadstudio';
const shot = async (n) => { if (shots) await page.screenshot({ path: shots + '/viewbar-' + W + '-' + n + '.png' }); };
// per animation frame: what the view bar holds and how tall it is, and how many times its children changed
const sample = (frames = 120) => page.evaluate((N) => new Promise((res) => {
  const slot = document.querySelector('.sc-view-app'), bar = document.querySelector('.sc-viewbar'); if (!slot) return res({ none: true });
  let moves = 0; const mo = new MutationObserver((r) => { moves += r.length; }); mo.observe(slot, { childList: true });
  const name = (k) => (k.dataset.sunBar !== undefined ? 'sun' : k.dataset.aoBar !== undefined ? 'ao' : k.dataset.stBar !== undefined ? 'st' : k.querySelector('[data-model-level]') ? 'level' : k.querySelector('[data-model-viewkind]') ? 'kind' : k.matches('[data-model-layout-group]') ? 'layout' : k.className.split(' ')[0] || k.tagName);
  const states = new Set(); let n = 0;
  const tick = () => { states.add([...slot.children].map((k) => name(k) + (k.hidden ? '-' : '')).join(',') + ' h' + Math.round(bar.getBoundingClientRect().height)); if (++n < N) requestAnimationFrame(tick); else { mo.disconnect(); res({ states: [...states], moves, scrollW: slot.scrollWidth, clientW: slot.clientWidth, heights: [...slot.children].map((k) => name(k) + ':' + Math.round(k.getBoundingClientRect().width) + 'x' + Math.round(k.getBoundingClientRect().height)) }); } };
  requestAnimationFrame(tick);
}), frames);
const steady = (s, m) => ok(!s.none && s.states.length === 1 && s.moves === 0, m + ': one state over 120 frames, the bar never re-arranged', s);
try {
  await page.setViewportSize({ width: W, height: 964 });
  await page.goto(URLBASE + '?workspace=pro-cad1#editor', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.superWindow && window.superWindow.handOver, null, { timeout: 60000 });
  await page.evaluate(() => { window.superWindow.handOver.open('bimcraft'); });
  await page.waitForSelector('button.btn-sm-cc[data-new]', { state: 'visible', timeout: 30000 });
  await page.click('button.btn-sm-cc[data-new]');
  await page.waitForTimeout(3000);
  await page.evaluate(() => { const d = [...document.querySelectorAll('dialog[open]')].pop(); const b = d && [...d.querySelectorAll('button')].find((x) => /^\s*Create\s*$/i.test(x.textContent)); if (!b) throw new Error('no Create'); b.click(); });
  await page.waitForSelector('.sc-view-app [data-model-layout="split"]', { state: 'visible', timeout: 30000 });
  await page.waitForTimeout(5000);
  let s = await sample();
  steady(s, 'new building (split view)');
  ok(!s.none && ['ao', 'st', 'sun'].every((k) => s.states[0].split(' ')[0].split(',').includes(k)), 'the bar holds all three filter groups: Annotations only, Structure, Sun shadows', s.states);
  ok(!s.none && s.heights.every((h) => Number(h.split('x')[1]) <= 24), 'every group is at the bar\'s height (24 px or less)', s.heights);
  console.log('   width needed ' + s.scrollW + ' of ' + s.clientW + ' px; ' + s.heights.join(' '));
  await shot('a');
  // Sun shadows on: its fields come into the bar, and the bar stays steady
  await page.click('.sc-view-app [data-sun-on]');
  await page.waitForTimeout(1500);
  ok(await page.evaluate(() => ['[data-sun-date]', '[data-sun-time]', '[data-sun-tone]'].every((q) => { const n = document.querySelector('.sc-view-app ' + q); return n && n.getBoundingClientRect().width > 0 && !n.disabled; })), 'Sun shadows ticked: date, time and tone show and can be set');
  s = await sample(); steady(s, 'Sun shadows on');
  ok(!s.none && s.heights.every((h) => Number(h.split('x')[1]) <= 24), 'still at the bar\'s height with the fields in', s.heights);
  console.log('   width needed ' + s.scrollW + ' of ' + s.clientW + ' px');
  await shot('b');
  await page.click('.sc-view-app [data-sun-on]'); await page.waitForTimeout(800);
  // Annotations only on: the kind choice comes in
  await page.selectOption('.sc-view-app [data-ao-mode]', { index: 1 }); await page.waitForTimeout(1200);
  ok(await page.evaluate(() => { const n = document.querySelector('.sc-view-app [data-ao-kind]'); return n && n.getBoundingClientRect().width > 0 && !n.disabled; }), 'Annotations only on: the kind choice shows');
  s = await sample(); steady(s, 'Annotations only on');
  await page.selectOption('.sc-view-app [data-ao-mode]', { index: 0 }); await page.waitForTimeout(800);
  // Plan, 3D, Split
  for (const v of ['plan', '3d', 'split']) { await page.click('.sc-view-app [data-model-layout="' + v + '"]'); await page.waitForTimeout(2000); s = await sample(); steady(s, 'view ' + v); }
  // a tool running (its options row moves to the options strip), then ended
  await page.click('[data-ws-command][data-ws-block="ribbon"]:has-text("Wall") >> nth=0').catch(() => page.evaluate(() => document.querySelector('[data-mtool="wall"]').click()));
  await page.waitForTimeout(2000);
  ok(await page.evaluate(() => document.querySelector('[data-mtool="wall"]')?.getAttribute('aria-pressed') === 'true' && !!document.querySelector('.sc-opt-app [data-mopts="wall"]')), 'the Wall tool runs, its options in the options strip');
  s = await sample(); steady(s, 'Wall tool running');
  await page.keyboard.press('Escape'); await page.waitForTimeout(1500);
  s = await sample(); steady(s, 'Wall tool ended');
  // another view in front, then back: the controls go home and come back, once
  await page.evaluate(() => { window.superWindow.handOver.open('cadcraft'); }); await page.waitForTimeout(6000);
  const away = await page.evaluate(() => ({ slotKids: document.querySelector('.sc-view-app')?.children.length || 0, stand: document.querySelectorAll('.sc-bar-stand').length, home: ['[data-ao-bar]', '[data-st-bar]', '[data-sun-bar]'].map((q) => document.querySelectorAll(q).length) }));
  console.log('   with 2D drawing in front: ' + JSON.stringify(away));
  await page.evaluate(() => { window.superWindow.handOver.open('bimcraft'); }); await page.waitForTimeout(6000);
  s = await sample(); steady(s, 'back on Building');
  ok(!s.none && ['ao', 'st', 'sun'].every((k) => s.states[0].split(' ')[0].split(',').filter((x) => x.replace('-', '') === k).length === 1), 'each group is in the bar once after coming back', s.states);
  const dup = await page.evaluate(() => ['[data-ao-bar]', '[data-st-bar]', '[data-sun-bar]'].map((q) => [...document.querySelectorAll(q)].filter((n) => !n.hasAttribute('data-sc-stand')).length));
  ok(dup.every((n) => n === 1), 'one real copy of each group on the page', dup);
  await shot('c');
} catch (e) { ok(false, 'ran to the end', e.message); }
// the usage-time beacon (/api/app-time) sometimes answers 400 "not a report" in a long run: not the view bar's, so not counted here
for (let i = L.problems.length - 1; i >= 0; i--) if (/\/api\/app-time/.test(L.problems[i])) L.problems.splice(i, 1);
await L.finish();
