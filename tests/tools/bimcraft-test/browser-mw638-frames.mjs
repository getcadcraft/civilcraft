#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test. MW.638: frames on room tags, frames and fields in plan notes, in the real /lab/bimcraft page.
 *   flock /var/lock/cadcraft-browser.lock nice -n 10 timeout 290 node tools/bimcraft-test/browser-mw638-frames.mjs   (as root; shots in tmp/shots/mw-bim-1209/) */
import { start } from './mw-bim-harness.mjs';
const T = await start('mw638', 'mw638');
const { page, ok, shot } = T;
page.on('pageerror', (e) => console.log('PAGEERROR', String(e.stack || e.message).slice(0, 600)));
page.setDefaultTimeout(120000); page.setDefaultNavigationTimeout(120000);
const roomSyms = () => page.evaluate(() => window.bimcraftPlan.view.scene.symbols.filter((s) => s.texts?.length && s.texts.some((t) => /Room/.test(t.text))).map((s) => ({ texts: s.texts.map((t) => t.text), lines: (s.lines || []).length })));
const notes = () => page.evaluate(() => window.bimcraftAnnos.items().filter((a) => a.kind === 'text').map((a) => a.text));
const annos = () => page.evaluate(() => (window.bimcraftPlan.view.scene.annos || []).map((a) => ({ key: a.key, texts: (a.prims || []).filter((p) => p.t === 'text').map((p) => p.s), polys: (a.prims || []).filter((p) => p.t === 'poly' && p.pts.length > 4).length })));
const prims = async () => (await annos()).flatMap((a) => a.texts);
const setRoom = async (shape, second) => {
  await page.evaluate(() => document.querySelector('[data-pb-anno]').click());
  await page.waitForSelector('dialog[data-anno-dialog][open]');
  await page.selectOption('[data-tag-shape="room"]', shape); await page.selectOption('[data-tag-second="room"]', second);
  await page.click('[data-anno-ok]'); await T.settled();
  await page.waitForFunction(() => !document.querySelector('dialog[data-anno-dialog][open]'));
};
try {
  await T.newPlan();
  await page.evaluate(() => { const pv = window.bimcraftPlan.view; pv.scale *= 0.5; pv.render(); });
  await T.tool('wall');
  for (const [x, y] of [[0, 0], [6000, 0], [6000, 4000], [0, 4000], [0, 0]]) { await T.planClick(x, y); await T.settled(); }
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  await T.tool('tagroom'); await T.planClick(3000, 2000); await T.settled();
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  let r = await roomSyms();
  ok(r.length === 1 && r[0].lines === 0, '1a. a room tag with no frame as before', r);
  await setRoom('pill', 'area');
  r = await roomSyms();
  ok(r.length === 1 && r[0].lines > 10 && r[0].texts.length === 3, '1b. pill frame round the room tag, area as the second line', r);
  await shot('01-pill');
  await page.click('[data-act="undo"]'); await T.settled(); await page.waitForTimeout(600);
  r = await roomSyms();
  ok(r.length === 1 && r[0].lines === 0, '1c. Undo returns the tag to no frame', r);
  await page.click('[data-act="redo"]').catch(() => {}); await T.settled(); await page.waitForTimeout(600);
  if (!(await roomSyms())[0]?.lines) await setRoom('pill', 'area');
  const b64 = await page.evaluate(() => { const bytes = window.bimcraftLive.editor.save(); let s = ''; for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768)); return btoa(s); });
  const bytes = Buffer.from(b64, 'base64');
  ok(bytes.toString('latin1').includes('cadcraft-tagstyle'), '1d. the saved file keeps the style');
  await T.load(bytes, 'mw638.ifc');
  await page.evaluate(() => document.querySelector('[data-model-layout="plan"]')?.click()); await page.waitForTimeout(1500);
  r = await roomSyms();
  ok(r.length === 1 && r[0].lines > 10, '1e. reopened: the pill frame is kept', r);
  // 2, 3: notes
  await T.tool('door'); await T.planClick(3000, 0); await page.keyboard.press('Escape'); await T.settled();
  await T.tool('noteLeader');
  await T.planClick(3000, 0); await T.planClick(3000, -1800);
  await page.waitForSelector('dialog [data-anno-text]');
  await page.fill('[data-anno-text]', 'Door {mark} – {width}');
  await page.click('[data-anno-text-ok]'); await T.settled();
  ok((await notes()).includes('Door {mark} – {width}'), '2a. the typed text with its codes is what is kept', await notes());
  const drawn = await prims();
  ok(drawn.some((s) => /^Door .* – .*\d/.test(s) && !/\{/.test(s)), '2b. the note draws filled text', drawn.filter((s) => /Door/.test(s)));
  await T.tool('noteText'); await T.planClick(1000, -3000);
  await page.waitForSelector('dialog [data-anno-text]');
  await page.fill('[data-anno-text]', 'Nothing: {mark}');
  await page.click('[data-anno-text-ok]'); await T.settled();
  ok((await prims()).includes('Nothing: –'), '3a. a note pointing at nothing shows a dash', (await prims()).filter((s) => /Nothing/.test(s)));
  await page.click('[data-mtool="select"]');
  const key = (await annos()).find((a) => a.texts.some((t) => /^Nothing/.test(t)))?.key;
  await page.evaluate((k) => window.bimcraftRes.api.host.select([k]), key); await page.waitForTimeout(400);
  ok(!!(await page.$('[data-pa-frame]')) && !!(await page.$('[data-pa-field]')), '3b. Properties of a note: Frame and Insert field');
  await page.selectOption('[data-pa-frame]', 'box'); await T.settled(); await page.waitForTimeout(500);
  const fr = (await annos()).find((a) => a.texts.some((t) => /^Nothing/.test(t)));
  ok(fr && fr.polys >= 1 && fr.texts.includes('Nothing: \u2013'), '3c. a box frame drawn round the dash note', fr);
  const key2 = (await annos()).find((a) => a.texts.some((t) => /^Nothing/.test(t)))?.key;
  await page.evaluate((k) => window.bimcraftRes.api.host.select([k]), key2); await page.waitForTimeout(500);
  await page.selectOption('[data-pa-field]', 'name', { timeout: 15000 }); await T.settled(); await page.waitForTimeout(500);
  ok((await notes()).some((n) => /Nothing: \{mark\}.*\{name\}/s.test(n)), '3d. the picker inserts a field code', await notes());
  await shot('02-notes');
} catch (e) { ok(false, 'script error: ' + e.message); }
await T.finish();
