#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-tool-cribs.mjs — tool cribs (0.15 MW.863) at /lab/partcraft by clicks: two tools (one with a holder) saved as a crib,
 * added to a new part (taken T numbers move and the status says so), rename and delete across a reload, export, delete and import,
 * and storage that refuses the write.
 *   flock /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw863 --lab -- tools/partcraft-test/browser-tool-cribs.mjs
 */
// gpu-with: public_html/assets/apps/partcraft/dev
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DEV = new URL('../../public_html/assets/apps/partcraft/dev/', import.meta.url).href;

export async function run(h) {
  const { page, ok, pc, built, shot } = h;
  const P = await import(DEV + 'part.js');
  const choose = async (id) => { await page.selectOption('[data-workspace]', id); await page.waitForFunction((id) => window.partcraft.workspace === id, id); };
  const study = () => pc(() => window.partcraft.part.studies.manufacture);
  const tab = async (name) => { await page.click(`[data-mtab="${name}"]`); };
  const set = async (loc, v) => { await loc.fill(String(v)); await loc.press('Tab'); await page.waitForTimeout(150); };
  const status = async () => { await page.waitForTimeout(250); return h.statusText(); };
  const cribNames = () => page.evaluate(() => [...document.querySelectorAll('[data-mcrib-list] option')].map((o) => o.textContent));
  const newPartTools = async (name) => {
    if (await pc(() => window.partcraft.workspace !== 'design')) await choose('design');
    await pc((t) => window.partcraft.openText(t.text, t.name), { text: JSON.stringify(P.newPart(name)), name: name + '.partcraft.json' });
    await built();
    await choose('manufacture');
    await page.click('[data-mnew]');
    await page.waitForFunction(() => !!window.partcraft.part.studies?.manufacture);
    await tab('tools');
    await page.waitForSelector('[data-mcribs]');
  };
  const dialogName = async (button, name) => {
    await page.click(button);
    await page.fill('dialog [data-mcribname]', name);
    await page.press('dialog [data-mcribname]', 'Enter');
    await page.waitForSelector('dialog [data-mcribname]', { state: 'detached' });
  };
  const yes = async (button) => { await page.click(button); await page.click('dialog button[data-key="yes"]'); await page.waitForTimeout(250); };
  await h.ctx.addCookies([{ name: 'cc_lang', value: 'en', url: h.BASE }]);   // the checks read English words; the test account may be set to another language
  await h.open();
  await pc(() => { localStorage.removeItem('partcraft.toolcribs'); });

  console.log('\n== two tools, one with a holder, as crib "Mill 1"');
  await newPartTools('First');
  ok((await cribNames()).join() === 'No cribs saved yet' && await page.isDisabled('[data-mcribadd]'), 'no crib yet: the list says so and Add all is off');
  for (const tl of (await study()).tools.filter((x) => x.id !== 'em6' && x.id !== 'em3')) {
    await page.click(`[data-mtool="${tl.id}"]`);
    await page.click('[data-mdeltool]');
    await page.waitForTimeout(150);
  }
  await page.click('[data-mtool="em3"]');
  await set(page.getByLabel('Flutes', { exact: true }), 4);
  await page.click('[data-mtool="em6"]');
  await page.click('[data-mholderadd]');
  await page.waitForSelector('[data-mholder="stickout"]');
  await set(page.locator('[data-mholder="stickout"]'), 22);
  await set(page.locator('[data-mholder="name"]'), 'Collet 20');
  const mine = (await study()).tools;
  ok(mine.length === 2 && mine.some((x) => x.holder?.name === 'Collet 20'), 'the part has two tools, one with a holder: ' + mine.map((x) => 'T' + x.number).join(', '));
  await dialogName('[data-mcribsave]', 'Mill 1');
  let msg = await status();
  ok(/Saved crib "Mill 1": 2 tools\./.test(msg), 'saved: ' + msg);
  ok((await cribNames()).join() === 'Mill 1 (2 tools)', 'the list shows it: ' + (await cribNames()).join());
  await shot('crib-saved');

  console.log('\n== a new part: add all');
  await newPartTools('Second');
  const before = (await study()).tools;
  await page.click('[data-mcribadd]');
  msg = await status();
  const after = (await study()).tools;
  const came = after.slice(before.length);
  ok(came.length === 2 && came.some((x) => x.holder?.name === 'Collet 20' && x.holder.stickout === 22) && came.some((x) => x.d === 3 && x.flutes === 4), 'both tools and the holder arrive (' + before.length + ' → ' + after.length + ')');
  ok(new Set(after.map((x) => x.number)).size === after.length && /Crib "Mill 1": 2 added/.test(msg) && /Renumbered: .*T\d+ → T\d+/.test(msg), 'taken T numbers moved and the status says so: ' + msg);
  await shot('crib-added');
  await page.click('[data-mcribadd]');
  msg = await status();
  ok((await study()).tools.length === after.length && /0 added, 2 already there/.test(msg), 'adding again adds nothing: ' + msg);

  console.log('\n== rename and delete, then reload');
  await dialogName('[data-mcribsave]', 'Temp');
  await page.selectOption('[data-mcrib-list]', 'Temp');
  await dialogName('[data-mcribrename]', 'mill 1');
  msg = await status();
  ok(/already saved/.test(msg) && (await cribNames()).length === 2, 'renaming onto a used name is refused: ' + msg);
  await dialogName('[data-mcribrename]', 'Spare');
  msg = await status();
  ok(/Renamed to "Spare"/.test(msg) && (await cribNames()).some((n) => n.startsWith('Spare (')), 'renamed: ' + msg);
  await h.open();
  await newPartTools('Third');
  ok((await cribNames()).map((n) => n.replace(/ \(.*/, '')).join() === 'Mill 1,Spare', 'after a reload both cribs are there: ' + (await cribNames()).join());
  await page.selectOption('[data-mcrib-list]', 'Spare');
  await page.click('[data-mcribdelete]');
  await page.click('dialog button[data-key="cancel"]');
  ok((await cribNames()).length === 2, 'Cancel keeps it');
  await yes('[data-mcribdelete]');
  await h.open();
  await newPartTools('Fourth');
  ok((await cribNames()).join() === 'Mill 1 (2 tools)', 'deleted stays deleted after a reload: ' + (await cribNames()).join());

  console.log('\n== export, delete, import');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-mcribexport]')]);
  const text = fs.readFileSync(await dl.path(), 'utf8'), file = JSON.parse(text);
  ok(file.format === 'partcraft-tool-library' && file.version === 1 && file.name === 'Mill 1' && file.tools.length === 2 && file.tools.some((x) => x.holder), 'the export is an ordinary tool library file: ' + dl.suggestedFilename());
  await yes('[data-mcribdelete]');
  ok((await cribNames()).join() === 'No cribs saved yet', 'deleted');
  const pick = async (body) => {
    const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('[data-mcribimport]')]);
    await fc.setFiles({ name: 'Mill-1-crib.json', mimeType: 'application/json', buffer: Buffer.from(body) });
    await page.waitForTimeout(300);
  };
  await pick(text);
  msg = await status();
  ok(/Imported crib "Mill 1": 2 tools/.test(msg) && (await cribNames()).join() === 'Mill 1 (2 tools)', 'imported, it is back: ' + msg);
  const count = (await study()).tools.length;
  await page.click('[data-mcribadd]');
  await page.waitForTimeout(250);
  const back = (await study()).tools.slice(count);
  ok(back.length === 2 && back.some((x) => x.holder?.name === 'Collet 20'), 'the imported crib still carries the holder');
  await pick(text);
  ok((await cribNames()).join() === 'Mill 1 (2 tools),Mill 1 (2) (2 tools)', 'importing again takes a numbered name: ' + (await cribNames()).join());
  await pick('{not a library');
  msg = await status();
  ok(/not JSON/.test(msg) && (await cribNames()).length === 2, 'a bad file says why: ' + msg);

  console.log('\n== storage that will not keep it');
  await pc(() => { const real = Storage.prototype.setItem; window.__realSet = real; Storage.prototype.setItem = function (k, v) { if (String(k).startsWith('partcraft.toolcribs')) throw new DOMException('full', 'QuotaExceededError'); return real.call(this, k, v); }; });
  await dialogName('[data-mcribsave]', 'No room');
  msg = await status();
  ok(/would not keep the crib/.test(msg) && (await cribNames()).length === 2, 'the panel says so: ' + msg);
  await pc(() => { Storage.prototype.setItem = window.__realSet; localStorage.removeItem('partcraft.toolcribs'); });
  await shot('crib-panel');
  const other = h.problems.filter((x) => !/status of 429/.test(x));
  ok(other.length === 0, 'no console errors' + (other.length ? ':\n    ' + other.join('\n    ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const h = await startHarness({ ...cliArgs(), exact: false });
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
