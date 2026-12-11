#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** m-1910 in the lab app: after each of these moments, does a typed letter reach the command line?  (PROBE=1 prints only)
 *  flock /var/lock/cmp-browser.lock node tools/cadcraft-test/browser-cad-cmdfocus-1209.mjs [classic|pro] */
import { start, ok, finish } from './msg1209-harness.mjs';
const layout = process.argv[2] === 'pro' ? 'pro' : 'classic';
const H = await start('msg1209focus', 'cad-cmdfocus');
const t0 = Date.now();
const fails = [];
try {
  const T = await H.open({ url: '/lab/cadcraft' + (layout === 'pro' ? '?workspace=pro-cad1' : '?workspace=classic') });
  await T.page.waitForTimeout(800);
  const who = () => T.cc(() => { const a = document.activeElement; if (!a) return 'null'; return a.tagName + (a.id ? '#' + a.id : '') + (a.className && typeof a.className === 'string' ? '.' + a.className.split(' ').slice(0, 2).join('.') : '') + (a.getAttribute && a.getAttribute('data-cmd-input') !== null ? '[cmd]' : ''); });
  // type "q" the way a person does (real key press) and see where it lands
  const probe = async (name, { clear = true } = {}) => {
    const w = await who();
    await T.cc(() => { const i = document.querySelector('[data-cmd-input]'); i.value = ''; });
    await T.page.keyboard.press('q'); await T.page.waitForTimeout(80);
    const got = await T.cc(() => document.querySelector('[data-cmd-input]').value);
    const inCmd = got === 'q';
    console.log((inCmd ? '  ok   ' : '  FAIL ') + name.padEnd(46) + ' focus was ' + w + ' -> command line ' + JSON.stringify(got));
    ok(inCmd, name, 'focus was ' + w);
    if (!inCmd) fails.push(name);
    await T.cc(() => { const i = document.querySelector('[data-cmd-input]'); i.value = ''; });
    await T.page.keyboard.press('Backspace');
  };
  const click = async (sel) => { await T.page.click(sel); await T.page.waitForTimeout(250); };
  const draw = async () => { await T.typeCmd('LINE'); await T.typeCmd('0,0'); await T.typeCmd('100,100'); await T.key('Enter'); await T.page.waitForTimeout(300); };

  await probe('after load');
  await T.cc(() => window.cadcraft.host.zoomWindow({ x: -500, y: -500 }, { x: 4500, y: 3500 }));
  // 1. a command ends with a canvas click
  await T.typeCmd('LINE'); await T.clickAt(0, 0); await T.clickAt(1000, 1000); await T.key('Enter');
  await probe('after LINE finished by Enter');
  await T.typeCmd('CIRCLE'); await T.clickAt(2000, 2000); await T.clickAt(2500, 2000);
  await probe('after CIRCLE ended by a canvas click');
  // 2. Esc
  await T.typeCmd('LINE'); await T.clickAt(0, 0); await T.key('Escape');
  await probe('after Esc in a command');
  await T.key('Escape');
  await probe('after Esc with nothing running');
  // 3. toolbar/ribbon button
  const btn = '[data-cmd="LINE"], [data-cmd^="LINE"]';
  if (await T.page.$(btn)) { await T.page.click(btn).catch(() => {}); await T.page.waitForTimeout(200); await T.key('Escape'); await probe('after a ribbon/toolbar button (LINE) then Esc'); }
  const dr = await T.page.$('[data-cmd="ERASE"], [data-cmd="MOVE"], [data-cmd="COPY"]');
  if (dr) { await dr.click().catch(() => {}); await T.page.waitForTimeout(200); await T.key('Escape'); await probe('after a toolbar button then Esc'); }
  // 4. selection by a click, then clicking empty canvas
  await T.clickAt(500, 500);
  await probe('after a canvas click that selects/deselects');
  // 5. walls
  await T.typeCmd('WALLRECT'); await T.typeCmd('0,0'); await T.typeCmd('4000,3000'); await T.page.waitForTimeout(300);
  await probe('after WALLRECT');
  await T.typeCmd('WALLOFFSET'); await T.typeCmd('300'); await T.typeCmd('Y');
  await T.clickAt(2000, 0);
  await probe('WALLOFFSET: after the wall pick (at the side prompt)');
  await T.clickAt(2000, -1000);
  await probe('WALLOFFSET: after the side click');
  await T.clickAt(2000, 0); await T.clickAt(2000, 1000);
  await probe('WALLOFFSET: after a second wall');
  await T.key('Escape');
  await probe('WALLOFFSET: after Esc');
  // 6. dialog opened from a button and closed
  await T.typeCmd('SAVEAS'); await T.page.waitForSelector('dialog[open]'); await T.key('Escape'); await T.page.waitForTimeout(300);
  await probe('after the Save as dialog closed (Esc)');
  await T.typeCmd('SAVEAS'); await T.page.waitForSelector('dialog[open]'); await T.page.click('dialog[open] button[data-key="cancel"]'); await T.page.waitForTimeout(300);
  await probe('after the Save as dialog closed (Cancel click)');
  // 7. status bar toggles, tabs, panels (each click is tried for 2 s; a control that is not there is skipped)
  const tryClick = async (sel, name, then) => {
    const el = await T.page.$(sel); if (!el || !(await el.isVisible())) { console.log('  skip ' + name + ' (not visible)'); return; }
    try { await el.click({ timeout: 2000 }); } catch { console.log('  skip ' + name + ' (click refused)'); return; }
    await T.page.waitForTimeout(250);
    if (then) await then();
    await probe(name);
  };
  await tryClick('button:text-is("Grid")', 'after the Grid status button');
  await tryClick('button:text-is("Ortho")', 'after the Ortho status button');
  await tryClick('button[role="tab"]:has-text("Model")', 'after clicking the Model tab');
  await tryClick('button[role="tab"]:has-text("3D")', 'after clicking the 3D tab', async () => { await T.page.waitForTimeout(500); });
  await tryClick('button[role="tab"]:has-text("Model")', 'after back to the Model tab');
  await tryClick('button:has-text("New layer")', 'after New layer then Esc', async () => { await T.key('Escape'); });
  await tryClick('[aria-label="Settings"], button[title="Settings"], #app-settings-btn', 'after the Settings button', async () => { await T.page.waitForSelector('dialog[open]', { timeout: 3000 }).catch(() => {}); await T.key('Escape'); await T.page.waitForTimeout(300); });
  await tryClick('[aria-label="Help"]', 'after the Help button, then closing it', async () => { await T.page.waitForTimeout(600); await T.key('Escape'); });
  await tryClick('.ccp [aria-label="Close"], section[data-panel] [aria-label="Close"], [aria-label="Close panel"]', 'after closing a panel with its X');
  await tryClick('button:has-text("Properties")', 'after the Properties button');
  await tryClick('[aria-label="Layers"], button:has-text("Layers")', 'after the Layers button');
  // the layer list and the Properties panel's fields
  // a field that is being used keeps the keys (the person is typing into it) ...
  const lf = await T.page.$('.cc-layer-name, [data-layer-name]');
  if (lf && await lf.isVisible()) {
    await lf.click({ timeout: 2000 }).catch(() => {}); await T.page.waitForTimeout(250);
    const w = await who();
    if (/^INPUT/.test(w)) {
      await T.page.keyboard.type('zz'); const v = await T.cc(() => document.activeElement.value);
      ok(/zz/.test(v || ''), 'a layer-name box being typed in keeps what is typed (not stolen)', w + ' ' + v);
      await T.key('Escape'); await probe('... and Esc in it gives the keys back to the command line');
    } else await probe('after clicking a layer name');
  }
  const selH = await T.page.evaluateHandle(() => [...document.querySelectorAll('select.pg-select')].find((x) => x.getClientRects().length && x.options.length > 1) || null);
  const sel = selH.asElement();
  if (sel) {
    await sel.focus(); const w = await who();
    const before = await T.cc(() => document.activeElement.value);
    await T.page.keyboard.press('q');
    const after = await T.cc(() => document.activeElement.value);
    console.log('  select focused (' + w + '): typed q, value', before, '->', after);
    await sel.selectOption({ index: 1 }).catch(() => sel.selectOption({ index: 0 })); await T.page.waitForTimeout(250);
    await probe('a panel drop-down used (value chosen): the keys go back');
  }
  await T.shot('end-' + layout);
  await T.ctx.close();
} catch (e) { console.log('  FAIL threw: ' + (e.stack || e)); process.exitCode = 1; }
console.log('layout', layout, 'wall-clock s', ((Date.now() - t0) / 1000).toFixed(1), 'failing:', JSON.stringify(fails));
await H.done();
finish();
