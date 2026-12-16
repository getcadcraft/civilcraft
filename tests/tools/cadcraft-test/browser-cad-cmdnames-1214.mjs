#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** MW.859: a command typed by its name in the interface language, on the lab page.
 *  flock /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw859 --lab --timeout 600 -- tools/cadcraft-test/browser-cad-cmdnames-1214.mjs */
import fs from 'node:fs';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';
let pass = 0, fail = 0; const problems = [];
const ok = (c, m, x = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x ? ' - ' + x : '')); } };
fs.mkdirSync('tmp/shots/mw859', { recursive: true });
const t0 = Date.now();
const browser = await launch();

async function open(lang, aliases = '') {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
  await ctx.addCookies([...labCookie(), { name: 'cc_lang', value: lang, domain: 'getcadcraft.com', path: '/', secure: true }]);
  await ctx.addInitScript((al) => { try { localStorage.setItem('cadcraft.tour', 'skipped'); localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-tours', 'off'); localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-fit', 'never'); localStorage.removeItem('cadcraft.cmdline'); if (al) localStorage.setItem('cadcraft.aliases', al); else localStorage.removeItem('cadcraft.aliases'); } catch {} }, aliases);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push(lang + ' console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push(lang + ' pageerror: ' + e.message));
  await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'load', timeout: 90000 });
  await page.waitForFunction(() => !!window.cadcraft && !!window.cadcraft.commands);
  await page.waitForTimeout(800);
  await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
  const cc = (f, a) => page.evaluate(f, a);
  const wait = (ms = 150) => page.waitForTimeout(ms);
  const clear = async () => { await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await page.fill('[data-cmd-input]', ''); await wait(); };
  const type = async (s) => { await clear(); await page.click('[data-cmd-input]'); await page.keyboard.type(s); await wait(); };
  const enter = async () => { await page.keyboard.press('Enter'); await wait(250); };
  const running = () => cc(() => window.cadcraft.engine.running || null);
  const items = () => cc(() => [...document.querySelectorAll('.cc-cmd-drop:not([hidden]) li')].map((li) => li.textContent));
  const history = () => cc(() => (document.querySelector('.cc-history')?.textContent || '').slice(-400));
  const label = (cmd) => cc((c) => document.querySelector('[data-tb-key] [data-cmd="' + c + '"] span')?.textContent.trim() || '', cmd);
  const run = async (word, cmd, how = '') => { await type(word); await enter(); const r = await running(); ok(r === cmd, lang + ': ' + JSON.stringify(word) + ' + Enter starts ' + cmd + how, String(r) + ' | ' + (await history()).slice(-160)); };
  const unknown = async (word) => { await type(word); await enter(); const r = await running(); ok(r === null, lang + ': ' + JSON.stringify(word) + ' is not a command', String(r)); };
  return { ctx, page, cc, wait, clear, type, enter, running, items, history, label, run, unknown, shot: (n) => page.screenshot({ path: 'tmp/shots/mw859/' + n + '.png' }) };
}

const rest = process.argv[2] === 'rest';   // "rest": only the point-prompt check and the Chinese page
try {
  if (rest) {
    console.log('== Polish, at a point prompt');
    const P = await open('pl');
    await P.type('LINE'); await P.enter(); await P.page.keyboard.type('okrag'); await P.enter();
    ok(await P.running() === 'LINE', 'pl: a name typed at a point prompt does not start a command', String(await P.running()) + ' | ' + (await P.history()).slice(-200));
    await P.ctx.close();
  } else {
  console.log('== Polish');
  let P = await open('pl');
  console.log(await machine(P.page));
  const line = await P.label('LINE');
  ok(line === 'Linia', 'pl: the Line tool says Linia', line);
  await P.type('lin');
  let it = await P.items();
  ok(it.some((s) => s.startsWith('LINE (L) · Linia')), 'pl: autocomplete for "lin" shows LINE with Linia', JSON.stringify(it.slice(0, 4)));
  await P.type(line);
  it = await P.items();
  ok(it[0]?.startsWith('LINE (L) · Linia'), 'pl: the whole name: LINE first, with Linia', JSON.stringify(it.slice(0, 3)));
  await P.shot('pl-list-linia');
  await P.enter();
  ok(await P.running() === 'LINE', 'pl: "Linia" + Enter starts LINE', String(await P.running()));
  await P.shot('pl-linia-runs');
  await P.clear();
  await P.type('LINIA'); await P.page.keyboard.press('Space'); await P.wait(250);
  ok(await P.running() === 'LINE', 'pl: "LINIA" + Space starts LINE', String(await P.running()));
  for (const [w, c] of [['LINE', 'LINE'], ['L', 'LINE'], ['Okrąg', 'CIRCLE'], ['okrag', 'CIRCLE'], ['Łuk', 'ARC'], ['luk', 'ARC'], ['Przesuń', 'MOVE'], ['przesun', 'MOVE'], ['Prostokąt', 'RECTANG'], ['Odsuń', 'OFFSET'], ['wymiarliniowy', 'DIMLINEAR']]) await P.run(w, c);
  await P.type('przesu'); it = await P.items();
  ok(it.some((s) => s.startsWith('MOVE') && s.includes('Przesuń')), 'pl: "przesu" offers MOVE · Przesuń', JSON.stringify(it.slice(0, 3)));
  await P.type('okrag'); await P.page.keyboard.press('Tab'); await P.wait();
  ok(await P.page.inputValue('[data-cmd-input]') === 'CIRCLE', 'pl: Tab fills the English name', await P.page.inputValue('[data-cmd-input]'));
  await P.type('kopiuj'); it = await P.items();
  await P.enter();
  it = await P.items();
  ok(await P.running() === null && it.some((s) => s.startsWith('COPY ')) && it.some((s) => s.startsWith('COPYCLIP')) && /COPY, COPYCLIP|COPYCLIP, COPY/.test(await P.history()), 'pl: "kopiuj" is two commands: both offered, neither run', JSON.stringify(it.slice(0, 3)) + ' | ' + (await P.history()).slice(-200));
  ok(await P.page.inputValue('[data-cmd-input]') === 'kopiuj', 'pl: the typed word stays in the box');
  await P.shot('pl-two-commands');
  await P.page.keyboard.press('ArrowDown'); await P.enter();
  ok(['COPY', 'COPYCLIP'].includes(await P.running()) || /COPY/.test(await P.history()), 'pl: arrow + Enter picks one', String(await P.running()));
  await P.unknown('_linia');
  await P.unknown('qqqlinia');
  // inside a command a translated name is not read
  await P.type('LINE'); await P.enter(); await P.page.keyboard.type('okrag'); await P.enter();   // not P.type: its Escape would end LINE
  ok(await P.running() === 'LINE', 'pl: a name typed at a point prompt does not start a command', String(await P.running()));
  // a script runs the same with English names; translated names are not script words
  await P.clear();
  const made = async (text) => { const before = await P.cc(() => window.cadcraft.doc.entities.size); await P.cc((s) => window.cadcraft.host.runScriptText('t.scr', s), text); await P.wait(500); await P.clear(); return (await P.cc(() => window.cadcraft.doc.entities.size)) - before; };
  ok(await made('LINE\n0,0\n10,0\n\n') === 1, 'pl: a script with English names draws its line');
  ok(await made('_LINE 0,0 10,10\n\n') === 1, 'pl: a script with _LINE draws its line');
  ok(await made('Linia\n0,0\n0,10\n\n') === 0, 'pl: a translated name in a script is not a command');
  await P.ctx.close();

  console.log('== the person\'s own short names');
  P = await open('pl', 'LL, *LINE\nPRZESUN, *CIRCLE\n');
  await P.run('LL', 'LINE', ' (own short name)');
  await P.run('przesun', 'CIRCLE', ' (own short name wins over the translated name)');
  await P.run('Przesuń', 'MOVE', ' (with the accent it is not the short name)');
  await P.ctx.close();

  console.log('== English');
  const E = await open('en');
  await E.unknown('linia'); await E.unknown('okrag');
  await E.type('lin'); it = await E.items();
  ok(it.length && it.every((s) => !s.includes(' · ')), 'en: the list is as it was (no second name)', JSON.stringify(it.slice(0, 3)));
  await E.run('L', 'LINE');
  await E.ctx.close();
  }

  for (const [lang, names] of [['ru', ['LINE', 'CIRCLE', 'MOVE']], ['el', ['LINE', 'CIRCLE', 'MOVE']], ['ar', ['LINE', 'CIRCLE']], ['he', ['LINE']], ['ja', ['LINE', 'CIRCLE']], ['zh-Hans', ['LINE', 'CIRCLE']]].filter(([l]) => !rest || l === 'zh-Hans')) {
    console.log('== ' + lang);
    const T = await open(lang);
    for (const c of names) {
      const w = (await T.label(c)).replace(/\s/g, '');
      await T.clear(); await T.page.click('[data-cmd-input]');
      if (['ja', 'zh-Hans'].includes(lang)) await T.page.keyboard.insertText(w); else await T.page.keyboard.type(w);   // an input method sends composed text
      await T.wait();
      const list = await T.items();
      ok(list[0]?.startsWith(c), lang + ': the list for ' + w + ' starts with ' + c, JSON.stringify(list.slice(0, 2)));
      if (c === 'LINE') await T.shot(lang + '-list');
      await T.enter();
      ok(await T.running() === c, lang + ': ' + w + ' + Enter starts ' + c, String(await T.running()) + ' | ' + (await T.history()).slice(-160));
    }
    if (lang === 'ru') await T.run('д', 'LINE', ' (the L key in the Russian layout, as before)');
    if (lang === 'el') await T.run('λ', 'LINE', ' (the L key in the Greek layout, as before)');
    await T.ctx.close();
  }
} catch (e) { fail++; console.log('  FAIL threw: ' + (e.stack || e)); }
await browser.close();
const real = problems.filter((p) => !/429|favicon|ERR_|Failed to load resource/.test(p));
ok(real.length === 0, 'no page errors', real.slice(0, 5).join(' | '));
console.log(`\n${pass} passed, ${fail} failed; ${((Date.now() - t0) / 1000).toFixed(1)} s`);
process.exit(fail ? 1 : 0);
