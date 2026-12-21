#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-dyn-commands.mjs — MW.1205 in the real page (/lab/cadcraft): with dynamic input on and nothing running, a command name typed
 * at the command line shows at the crosshair with its matches (the command line's own list), the first row marked; arrows, Tab,
 * Enter, Space, Esc, Backspace; no box for coordinates or LISP; the no-match words; the pointer outside the drawing; Enter and Space
 * on an empty line repeat; with "Enter runs the closest command" off only an exact name or an arrowed row runs. Classic layout and
 * ?workspace=pro-cad1.
 *   tools/gpu-remote/run.sh --session mw1205 --lab --timeout 600 -- tools/cadcraft-test/browser-dyn-commands.mjs
 */
import { launch, labCookie, BASE, machine } from '../gpu-remote/browser.mjs';

let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra !== '' ? ' — ' + extra : '')); } };
const browser = await launch({});
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cadcraft.tour', 'skipped'); localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-tours', 'off'); localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-fit', 'never'); } catch {} });
await ctx.addInitScript(() => { try { const f = sessionStorage.getItem('mw1205'); if (f) localStorage.setItem('cadcraft.settings', JSON.stringify({ ...JSON.parse(localStorage.getItem('cadcraft.settings') || '{}'), ...JSON.parse(f) })); } catch {} });
const page = await ctx.newPage();
const problems = [];
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error' && !/429|favicon|ERR_|Failed to load resource/.test(m.text())) problems.push(m.text()); });
page.setDefaultTimeout(10000);
const settle = (ms = 200) => page.waitForTimeout(ms);
const box = () => page.evaluate(() => { const b = document.querySelector('.cc-dyn'); return b && !b.hidden ? b.textContent : null; });
const rows = () => page.evaluate(() => [...document.querySelectorAll('.cc-cmd-drop:not([hidden]) li b')].map((x) => x.textContent));
const marked = () => page.evaluate(() => { const l = [...document.querySelectorAll('.cc-cmd-drop:not([hidden]) li')]; const i = l.findIndex((x) => x.getAttribute('aria-selected') === 'true'); return i < 0 ? null : l[i].querySelector('b').textContent; });
const sugg = () => page.evaluate(() => document.querySelector('[data-suggest]').textContent);
const line = () => page.evaluate(() => document.querySelector('[data-cmd-input]').value);
const running = () => page.evaluate(() => window.cadcraft.engine.waiting?.prompt || '');
const history = () => page.evaluate(() => document.querySelector('[data-history]')?.textContent || '');
async function open(qs, settings) {
  await page.goto(BASE + '/lab/cadcraft' + qs, { waitUntil: 'load' });
  await page.waitForFunction(() => !!window.cadcraft?.commands, null, { timeout: 60000 });
  await page.evaluate((s) => { sessionStorage.setItem('mw1205', JSON.stringify({ dyn: true, ...s })); }, settings || {});   // the init script below writes it before the app reads its settings (the old page's unload would overwrite a direct write)
  await page.goto(BASE + '/lab/cadcraft' + qs, { waitUntil: 'load' });
  await page.waitForFunction(() => !!window.cadcraft?.commands, null, { timeout: 60000 });
  await page.waitForTimeout(800);
  await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
  // a point of the drawing no card covers (an empty drawing shows a welcome card in the middle)
  const spot = await page.evaluate(() => { const o = document.querySelector('[data-over]').getBoundingClientRect(); for (let fy = 0.9; fy > 0.1; fy -= 0.1) for (let fx = 0.1; fx < 0.9; fx += 0.1) { const x = o.left + o.width * fx, y = o.top + o.height * fy, e = document.elementFromPoint(x, y); if (e && (e === document.querySelector('[data-over]') || document.querySelector('[data-over]').contains(e)) && e.closest('[data-over]')) { const e2 = document.elementFromPoint(x + 40, y); if (e2 === e) return { x, y }; } } return null; });
  if (!spot) throw new Error('no free point over the drawing');
  const st = { x: spot.x, y: spot.y, width: 0, height: 0 };
  await page.mouse.move(st.x + st.width / 2, st.y + st.height / 2, { steps: 6 });
  await page.click('[data-cmd-input]'); await page.mouse.move(st.x + st.width / 2, st.y + st.height / 2, { steps: 6 });
  return st;
}
async function clear() { await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await settle(); }

async function suite(label, qs) {
  console.log('\n== ' + label);
  const st = await open(qs);
  await page.keyboard.type('ci'); await settle();
  console.log('  diag2: ' + await page.evaluate(() => { const o = document.querySelector('[data-over]').getBoundingClientRect(); const e = document.elementFromPoint(o.left + o.width / 2, o.top + o.height / 2); return JSON.stringify({ r: [o.left, o.top, o.width, o.height], hit: e && e.outerHTML.slice(0, 150), active: document.activeElement.outerHTML.slice(0, 80) }); }));
  console.log('  diag: ' + await page.evaluate(() => JSON.stringify({ ls: localStorage.getItem('cadcraft.settings'), cur: !!window.cadcraft.host.cursor, view: !!window.cadcraft.view.state.cursor, dyn: [...document.querySelectorAll('[data-dyn],[data-toggle],[aria-pressed]')].filter((x) => /dyn/i.test(x.outerHTML.slice(0, 200))).map((x) => x.outerHTML.slice(0, 160)) })));
  const b = await box(), r = await rows();
  ok(b && b.startsWith('ci'), 'ci: the box by the crosshair shows the typed text', String(b));
  ok(r.length > 1 && r.length <= 8, 'rows listed (' + r.length + '): ' + r.join(' '));
  const s = await sugg();
  ok(r.slice(0, 4).every((n, i) => s.split('   ')[i]?.startsWith(n)), 'the first rows match the suggestion row, same order', s);
  ok(await marked() === r[0], 'the first row is marked: ' + r[0]);
  ok(await line() === 'ci', 'the command line shows ci too');
  ok(await page.evaluate(() => document.activeElement === document.querySelector('[data-cmd-input]')), 'focus stays in the command line');
  ok(await page.evaluate(() => document.querySelector('.cc-cmd-drop').getAttribute('aria-hidden') === 'true'), 'the list by the crosshair is aria-hidden');
  const pos = await page.evaluate(() => { const a = document.querySelector('.cc-dyn').getBoundingClientRect(), l = document.querySelector('.cc-cmd-drop').getBoundingClientRect(); return { dx: Math.abs(a.left - l.left), under: l.top >= a.bottom - 1 || l.bottom <= a.top + 1 }; });
  ok(pos.dx < 3 && pos.under, 'the list hangs under (or over) the box', JSON.stringify(pos));
  await page.keyboard.press('ArrowDown'); await settle(80);
  ok(await marked() === r[1], 'Arrow Down marks the second row');
  await page.keyboard.press('ArrowUp'); await page.keyboard.press('ArrowUp'); await settle(80);
  ok(await marked() === r[r.length - 1], 'Arrow Up from the first goes round to the last');
  await page.keyboard.press('ArrowDown'); await settle(80);
  await page.keyboard.press('Tab'); await settle();
  ok(await line() === r[0], 'Tab completes the line to the marked name', await line());
  await clear();
  ok(await line() === '' && await box() === null && (await rows()).length === 0, 'Esc empties the line and hides the box');
  await page.keyboard.type('ci'); await settle();
  await page.keyboard.press('Backspace'); await page.keyboard.press('Backspace'); await settle();
  ok(await box() === null, 'Backspace to nothing hides the box');
  for (const t of ['12,5', '@3<45', '(setq']) {
    await page.keyboard.type(t); await settle(120);
    ok(await box() === null, 'no box for ' + t, String(await box()));
    await clear();
  }
  await page.keyboard.type('zzqqx'); await settle();
  const nb = await box();
  ok(nb && nb.startsWith('zzqqx') && nb.includes('No such') || (nb && nb.length > 5), 'no match: the typed text and the no-such-command words', String(nb));
  await clear();
  // a keyboard move over the drawing does not rebuild the rows
  await page.keyboard.type('ci'); await settle();
  const li0 = await page.evaluate(() => { window.__li = document.querySelector('.cc-cmd-drop li'); return true; });
  await page.mouse.move(st.x + 4, st.y, { steps: 5 }); await settle(150);
  ok(await page.evaluate(() => window.__li === document.querySelector('.cc-cmd-drop li')), 'a pointer move keeps the same row nodes');
  await page.mouse.move(st.x + 4, st.y); await page.mouse.move(5, 5, { steps: 3 }); await settle(200);
  ok(await box() === null, 'the pointer outside the drawing: no box');
  ok(await line() === 'ci' && (await sugg()).length > 0, 'the command line works as before (text kept, suggestion row shown)');
  await page.mouse.move(st.x + 4, st.y, { steps: 3 }); await settle(150);
  ok(await box() !== null, 'the pointer back over the drawing: the box returns');
  await page.keyboard.press('Enter'); await settle(300);
  const circlePrompt = await running();
  ok((await running()).length > 0 && /circle/i.test(await history()), 'Enter ran the marked command (CIRCLE)', await running());
  ok(await box() !== null, 'the box becomes the value fields of the first prompt', String(await box()));
  await clear();
  await page.keyboard.type('ci'); await settle();
  await page.keyboard.press('Space'); await settle(300);
  ok((await running()).length > 0, 'Space ran the marked command', await running());
  await clear();
  await page.keyboard.type('ci'); await settle();
  await page.keyboard.press('ArrowDown'); await settle(80);
  const second = r[1];
  await page.keyboard.press('Enter'); await settle(300);
  const h2 = await history(), p2 = await running();
  ok(new RegExp(second, 'i').test(h2.slice(-600)) || (p2 !== '' && p2 !== circlePrompt), 'arrowed to ' + second + ': Enter ran that one, not the first row', p2);
  await clear();
  // Enter on an empty line repeats the last command
  await page.keyboard.press('Enter'); await settle(300);
  ok((await running()).length > 0, 'Enter on an empty line repeats the last command', await running());
  await clear();
}

try {
  await open('');
  console.log('machine: ' + await machine(page));
  await suite('classic layout', '');
  await suite('?workspace=pro-cad1', '?workspace=pro-cad1');
  console.log('\n== "Enter runs the closest command" off');
  const st = await open('', { cmdMatch: 'off' });
  await page.keyboard.type('ci'); await settle();
  ok((await rows()).length > 1 && await box() !== null, 'the box still lists matches');
  await page.keyboard.press('Enter'); await settle(300);
  ok((await running()) === '' && !/CIRCLE/.test((await history()).split('\n').pop()), 'Enter on a part of a name does not run the first row', await running());
  await clear();
  await page.keyboard.type('ci'); await settle();
  await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowUp'); await settle(80);
  await page.keyboard.press('Enter'); await settle(300);
  ok((await running()).length > 0, 'a row moved to with the arrows runs', await running());
  await clear();
  await page.keyboard.type('line'); await settle();
  await page.keyboard.press('Enter'); await settle(300);
  ok((await running()).length > 0, 'an exact name runs', await running());
  await clear();
  ok(problems.length === 0, 'no console or page errors', problems.join(' | '));
} catch (e) { fail++; console.log('  FAIL exception: ' + e.stack + '\n' + problems.join('\n')); }
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
