#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** FX.842 (s-2545): the command line lists the closest commands as you type; Enter runs the one that clearly matches (setting), never shadows a short name,
 *  a number or an option inside a running command.   flock /var/lock/cmp-browser.lock node tools/cadcraft-test/browser-cad-cmdmatch-1206.mjs */
import { start, ok, finish } from './msg1206-harness.mjs';
const H = await start('msg1206cada', 'cad-cmdmatch');
const t0 = Date.now();
try {
  const T = await H.open({});
  const typeNo = async (s) => { await T.page.click('[data-cmd-input]'); await T.page.fill('[data-cmd-input]', ''); await T.page.keyboard.type(s); await T.page.waitForTimeout(150); };
  const box = () => T.cc(() => document.querySelector('[data-cmd-input]').value);
  const running = () => T.cc(() => window.cadcraft.engine.running || null);
  const items = () => T.cc(() => [...document.querySelectorAll('.cc-cmd-drop li')].map((li) => li.querySelector('b')?.textContent));
  const last = async (n = 300) => (await T.history()).slice(-n);
  const esc = async () => { await T.key('Escape'); await T.key('Escape'); await T.page.fill('[data-cmd-input]', ''); await T.page.waitForTimeout(100); };

  console.log('\n== the list while typing');
  await typeNo('dimlin');
  let it = await items();
  ok(it[0] === 'DIMLINEAR', 'dimlin: DIMLINEAR is first in the list', JSON.stringify(it));
  await T.shot('list-dimlin');
  await esc();
  await typeNo('cir'); it = await items();
  ok(it[0] === 'CIRCLE' && it.length <= 8, 'cir: CIRCLE first, a short list (' + it.length + ')', JSON.stringify(it));
  await typeNo('linear'); it = await items();
  ok(it.includes('DIMLINEAR'), 'linear: DIMLINEAR is in the list (a word of the name)', JSON.stringify(it));
  await typeNo('xyzzy'); it = await items();
  ok(it.length === 0, 'nonsense: no list', JSON.stringify(it));
  await esc();

  console.log('\n== Enter on part of a name');
  await typeNo('cir'); await T.key('Enter');
  ok(await running() === 'CIRCLE', 'cir + Enter starts CIRCLE', String(await running()) + ' | ' + await last());
  ok(/"cir" is CIRCLE/.test(await last(400)), 'and says what it did', await last(200));
  await esc();
  await typeNo('dimlin'); await T.key('Enter');
  ok(await running() === 'DIMLINEAR', 'dimlin + Enter starts DIMLINEAR', String(await running())); await esc();
  await typeNo('dima'); await T.key('Enter');
  ok(await running() === null && await box() === 'dima' && /could be/.test(await last(400)), 'dima (several) + Enter: nothing runs, the text stays, the history lists them', await box() + ' | ' + await last(200));
  await esc();

  console.log('\n== short names and exact names are never shadowed');
  for (const [typed, cmd] of [['l', 'LINE'], ['c', 'CIRCLE'], ['co', 'COPY'], ['o', 'OFFSET'], ['dli', 'DIMLINEAR'], ['line', 'LINE']]) {
    await typeNo(typed); await T.key('Enter');
    ok(await running() === cmd, typed + ' + Enter is ' + cmd, String(await running())); await esc();
  }

  console.log('\n== the list is used: arrow keys and Tab');
  await typeNo('dima'); await T.key('ArrowDown'); await T.key('ArrowDown');
  const second = await T.cc(() => document.querySelector('.cc-cmd-drop li[aria-selected="true"] b')?.textContent);
  await T.key('Enter');
  ok(await running() === second && !!second, 'arrow down twice then Enter runs the marked one (' + second + ')', String(await running())); await esc();
  await typeNo('dimr'); await T.key('Tab');
  ok((await box()) === 'DIMRADIUS', 'Tab fills the best match', await box());
  await T.key('Enter');
  ok(await running() === 'DIMRADIUS', 'and Enter then runs it exactly', String(await running())); await esc();

  console.log('\n== inside a running command nothing is matched');
  await T.typeCmd('ZOOM'); await T.typeCmd('e');
  ok(await running() === null && !/is ERASE/.test(await last(500)), 'ZOOM then e: Extents, not ERASE', String(await running()) + ' | ' + await last(160));
  await T.typeCmd('LINE'); await T.typeCmd('0,0'); await T.typeCmd('10,0'); await T.typeCmd('10,10');
  await T.typeCmd('c');
  ok(await running() === null && !/is /.test((await last(300)).replace(/Command: LINE/, '')), 'LINE ... c: the Close option, no command guessed', await last(200));
  await T.typeCmd('LINE'); await T.typeCmd('cir');
  ok(/known|point|Specify/i.test(await last(400)) && !/"cir" is/.test(await last(400)), 'a word typed at a point prompt is not turned into a command', await last(200)); await esc();
  await T.typeCmd('CIRCLE'); await T.typeCmd('5,5'); await T.typeCmd('3');
  ok(await running() === null, 'a number at a prompt is a number (circle made)'); 

  console.log('\n== the setting');
  const hasSet = await T.cc(() => !!document.querySelector('input[name="ccCmdMatch"][value="on"]') && document.querySelector('input[name="ccCmdMatch"][value="on"]').checked);
  ok(hasSet, 'Settings has "Enter on part of a command name", on to start with');
  const hint = await T.cc(() => document.querySelector('[data-cc-cmdmatch-set] .shell-hint-text')?.textContent || '');
  ok(/exactly as typed/.test(hint) && /never matched/.test(hint), 'its hint says what it changes', hint.slice(0, 80));
  await T.cc(() => { const r = document.querySelector('input[name="ccCmdMatch"][value="off"]'); r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })); });
  await typeNo('cir'); await T.key('Enter');
  ok(await running() === null && /No command|unknown|not a command|Unknown/i.test(await last(300)), 'off: cir + Enter does not run CIRCLE', String(await running()) + ' | ' + await last(160));
  await typeNo('cir'); await T.key('ArrowDown'); await T.key('Enter');
  ok(await running() === 'CIRCLE', 'off: the list still works (arrow + Enter)', String(await running())); await esc();
  await typeNo('l'); await T.key('Enter');
  ok(await running() === 'LINE', 'off: L still runs LINE', String(await running())); await esc();
  await T.cc(() => { const r = document.querySelector('input[name="ccCmdMatch"][value="on"]'); r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })); });
  await T.ctx.close();
} catch (e) { console.log('  FAIL threw: ' + (e.stack || e)); process.exitCode = 1; }
await H.done();
console.log('wall clock ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s');
finish();
