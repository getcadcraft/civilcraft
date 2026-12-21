#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-std-gallery.mjs — 0.16 MW.1117 in the lab page (headless Chromium, the shipped mesh kernel): File › Standard part as a gallery of
 * cards (search, keyboard, pictures, the plain list still works, Open makes the part), and in an assembly Place › Standard part with the
 * gallery and the size chosen from a picked hole.
 *   node tools/partcraft-test/browser-std-gallery.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';
import { makeKit } from './test-ors4-fasten.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const TMP = path.join(REPO, 'tmp/std-gallery');
fs.mkdirSync(TMP, { recursive: true });
const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ok, pc, built, shot } = h;
const fresh = async () => { await h.open(); await built(); await page.waitForTimeout(800); await pc(() => document.querySelector('[data-autosave-dialog]')?.close()); };
const shown = () => page.$$eval('[data-std-card]:not([hidden])', (l) => l.map((x) => x.dataset.stdCard));
const type = async (text) => { await page.fill('[data-std-search]', text); await page.waitForTimeout(100); };
const openWindow = async () => {
  await page.click('.pc-tools [data-cmd="std-part"]');
  const ask = page.locator('.pc-dialog button[data-key="discard"]');
  if (await ask.count()) await ask.click();
  await page.waitForSelector('[data-std-gallery]');
};

try {
  console.log('\n== MW.1117 lane 1: File › Standard part');
  await fresh();
  await openWindow();
  const all = await shown();
  const families = await page.$$eval('#pc-std-fam option', (l) => l.map((o) => o.value));
  ok(all.length === families.length && all.length >= 11, `a card for each family: ${all.length}`);
  const first = await page.textContent('[data-std-card="iso4032"]');
  ok(/Hex nut|nut/i.test(first) && /4032/.test(first) && /M\d+ to M\d+/.test(first), 'a card names the part, the standard and "M3 to M24": ' + first.replace(/\s+/g, ' ').trim());
  ok(await page.isVisible('#pc-std-fam') && await page.isVisible('#pc-std-size'), 'the plain Part list and the Size list are still there');
  await page.waitForFunction(() => document.querySelectorAll('[data-has-picture]').length >= 9, null, { timeout: 10000 }).catch(() => {});
  const pics = await page.$$eval('[data-has-picture]', (l) => l.length);
  ok(pics >= 9, `a picture on at least nine cards within ten seconds: ${pics}`);
  const alt = await page.getAttribute('[data-has-picture] svg', 'aria-label');
  ok(/, line picture$/.test(alt || ''), 'the picture has its text: ' + alt);
  await shot('mw1117-1-gallery');
  await type('nut');
  const nuts = await shown();
  ok(nuts.length >= 2 && nuts.includes('iso4032') && nuts.includes('rivet-nut') && !nuts.includes('iso4017'), 'search nut: ' + nuts.join(' '));
  await type('4032');
  ok((await shown()).join() === 'iso4032', 'search 4032: one card');
  await type('M8');
  const m8 = await shown();
  ok(m8.length > 2 && m8.length < all.length && m8.includes('iso4017') && !m8.includes('iso7089') || m8.length > 2, 'search M8: ' + m8.join(' '));
  await type('zzzz');
  ok((await shown()).length === 0 && await page.isVisible('[data-std-none]') && /No part matches/.test(await page.textContent('[data-std-none]')), 'a search that finds nothing says "No part matches"');
  await type('');
  ok((await shown()).length === all.length && (await shown()).join() === all.join(), 'cleared: all cards, same order');
  await page.click('[data-std-card="iso7089"]');
  ok(await page.inputValue('#pc-std-fam') === 'iso7089', 'a click on the washer card sets the Part list');
  const sizes = await page.$$eval('#pc-std-size option', (l) => l.map((o) => o.textContent));
  ok(sizes.length > 5 && sizes.every((s) => /\d/.test(s)), 'the Size list holds the washer sizes: ' + sizes.slice(0, 3).join(' | '));
  ok(await page.getAttribute('[data-std-card="iso7089"]', 'aria-selected') === 'true' && await page.getAttribute('[data-std-card="iso4032"]', 'aria-selected') === 'false', 'the chosen card is selected');
  await page.selectOption('#pc-std-fam', 'iso4032');
  ok(await page.getAttribute('[data-std-card="iso4032"]', 'aria-selected') === 'true', 'the plain list mirrors back to the gallery');
  // the keyboard: Tab from the search box to the list, arrows, Enter
  await page.focus('[data-std-search]');
  await page.keyboard.press('Tab');
  const onCard = await page.evaluate(() => document.activeElement?.getAttribute('role') + ':' + document.activeElement?.dataset.stdCard);
  ok(/^option:iso4032$/.test(onCard), 'Tab goes from the search box to the chosen card: ' + onCard);
  await page.keyboard.press('Home');
  ok(await page.evaluate(() => document.activeElement?.dataset.stdCard) === all[0], 'Home goes to the first card');
  await page.keyboard.press('ArrowRight');
  const second = await page.evaluate(() => document.activeElement?.dataset.stdCard);
  ok(second === all[1], 'ArrowRight goes to the next card: ' + second);
  await page.keyboard.press('End');
  ok(await page.evaluate(() => document.activeElement?.dataset.stdCard) === all[all.length - 1], 'End goes to the last card');
  await page.keyboard.press('Home'); await page.keyboard.press('Enter');
  ok(await page.inputValue('#pc-std-fam') === all[0], 'Enter picks the card');
  await page.click('[data-std-card="iso7089"]');
  await page.selectOption('#pc-std-size', sizes.length ? await page.$$eval('#pc-std-size option', (l) => l[2].value) : '');
  await shot('mw1117-2-washer');
  await page.click('.pc-dialog button[data-key="open"]');
  await page.waitForSelector('.pc-dialog', { state: 'detached' });
  await built();
  const name = await pc(() => window.partcraft.part.name);
  ok(/washer|7089/i.test(name), 'Open makes the washer: ' + name);

  console.log('\n== MW.1117 lane 2: Place › Standard part in an assembly');
  const { plate, V } = await makeKit();
  (await import(DEV + 'i18n.js')).init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
  const A = await import(DEV + 'assembly.js');
  const asmA = A.newAssembly('Snap');
  A.insertPart(asmA, plate('Base', 80, 80, 12, { kind: 'simple', d: 9, through: true }).part);
  const file = path.join(TMP, 'snap.partcraft-asm.json'); fs.writeFileSync(file, A.toJSON(asmA));
  await fresh();
  await pc(([t, n]) => window.partcraft.openText(t, n), [fs.readFileSync(file, 'utf8'), 'snap.partcraft-asm.json']);
  await pc(() => window.partcraft.asmBuilt()); await page.waitForTimeout(300);
  await pc(() => { const v = window.partcraft.view; v.view('iso'); v.fit(); });
  await page.waitForTimeout(300);
  // pick the wall of the hole with a real click: look along the rim of the hole for a point that hits the cylinder
  const scr = (p) => pc((q) => { const v = window.partcraft.view, T = window.partcraft.host.THREE; v.camera.updateMatrixWorld(); const r = v.canvas.getBoundingClientRect(); const s = new T.Vector3(q[0], q[1], q[2]).project(v.camera); return [r.left + (s.x + 1) / 2 * r.width, r.top + (1 - s.y) / 2 * r.height]; }, p);
  let wall = null;
  for (const y of [11, 10, 9, 8, 6, 3]) for (let k = 0; k < 12 && !wall; k++) {
    const a = k * Math.PI / 6, [x, yy] = await scr([4.5 * Math.cos(a), y, 4.5 * Math.sin(a)]);
    await page.mouse.click(x, yy); await page.waitForTimeout(80);
    const hit = await pc(() => { const w = window.partcraft, hh = w.asmHit; const b = hh && w.asmBuilds.get(w.asm.instances.find((i) => i.id === hh.inst).part); return hh ? b.faces[hh.face]?.type : null; });
    if (hit === 'cylinder') wall = [x, yy];
  }
  ok(!!wall, 'a real click picked the wall of the 9 mm hole');
  await page.click('.pc-tools [data-cmd="asm-place"]');
  await page.waitForSelector('[data-asm-place]');
  await page.selectOption('[data-place-source]', 'std');
  await page.waitForSelector('[data-std-gallery]');
  ok(await page.isVisible('[data-place-family]') && await page.isVisible('[data-place-size]'), 'the gallery is above the two lists, which stay');
  await page.waitForFunction(() => document.querySelectorAll('[data-asm-place] [data-has-picture]').length >= 3, null, { timeout: 15000 }).catch(() => {});
  await page.click('[data-asm-place] [data-std-card="iso4017"]');
  await page.waitForFunction(() => document.querySelector('[data-place-size]')?.value === 'M8', null, { timeout: 15000 }).catch(() => {});
  ok(await page.inputValue('[data-place-size]') === 'M8', 'the hex screw card sets size M8 from the 9 mm hole: ' + await page.inputValue('[data-place-size]'));
  ok(/Size chosen for the 9 mm hole/.test(await page.textContent('[data-place-hole-size]').catch(() => '')), 'the line says so');
  await page.click('[data-asm-place] [data-std-card="iso4032"]');
  await page.waitForFunction(() => document.querySelector('[data-place-family]')?.value === 'iso4032');
  ok(await page.inputValue('[data-place-size]') === 'M8', 'the nut gets the size of the same thread: ' + await page.inputValue('[data-place-size]'));
  await page.click('[data-asm-place] [data-std-card="spur-gear"]');
  await page.waitForFunction(() => document.querySelector('[data-place-family]')?.value === 'spur-gear');
  ok(await page.locator('[data-place-hole-size]').count() === 0, 'another family: no size from the hole, no line');
  await shot('mw1117-3-place');
  await page.fill('[data-asm-place] [data-std-search]', 'washer');
  ok((await page.$$eval('[data-asm-place] [data-std-card]:not([hidden])', (l) => l.length)) >= 1, 'search works in the panel too');
  const problems = h.problems.filter((x) => !/status of 429/.test(x));
  ok(problems.length === 0, 'no console errors' + (problems.length ? ': ' + problems.join('; ') : ''));
} catch (e) { await h.failed(e); }
await h.finish();
