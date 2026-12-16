#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw792.mjs — MW.792 on the page: Open many STEP › Part names (Automatic, the solid's own name, the file's name),
 * the names in the assembly tree and parts list, and the choice kept when the dialog and the page are opened again.
 *   flock /var/lock/cmp-browser.lock nice -n 10 node tools/partcraft-test/browser-mw792.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { startHarness, cliArgs } from './browser-harness.mjs';
import { twoSolids, namedAssembly } from './step-names-fixture.mjs';

const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ok, pc } = h;
const write = (n, bytes) => { const f = path.join(out, n); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, bytes); return f; };
const bracket = write('bracket.step', twoSolids('Left arm', 'Right arm'));
const jig = write('jig.step', namedAssembly('Base', 'Pin'));
const plain = write('plain.step', namedAssembly('', ''));
const jig2 = write('other/jig.step', namedAssembly('Base', 'Pin'));

const openDialog = async () => { await page.evaluate(() => document.querySelector('[data-cmd="open-many-step"]').click()); await page.waitForSelector('dialog[open][data-step-batch]'); };
const choice = () => page.inputValue('[data-sb-part-names]');
/** A fresh page, the dialog, these files read with the choice (null = as it stands), the project opened: what it holds. */
async function run(files, names) {
  await h.open();
  await openDialog();
  if (names) await page.selectOption('[data-sb-part-names]', names);
  await page.setInputFiles('[data-sb-files]', files);
  await page.click('[data-sb-run]');
  await page.waitForSelector('[data-sb-open]:not([hidden])', { timeout: 60000 });
  await page.click('[data-sb-open]');
  await page.waitForFunction(() => window.partcraft.asm && document.querySelector('.pc-asm-row'), null, { timeout: 60000 });
  await page.waitForTimeout(800);
  // copies and numbered names fold into one closed row: open every one, then read the rows
  for (let i = 0; i < 12 && await page.locator('.pc-asm-row .pc-twist[aria-expanded="false"]').count(); i++) { await page.locator('.pc-asm-row .pc-twist[aria-expanded="false"]').first().click(); await page.waitForTimeout(200); }
  return pc(async () => {
    const B = await import('/assets/apps/partcraft/dev/bom.js');
    const w = window.partcraft;
    return {
      parts: Object.values(w.asm.parts).map((p) => p.name).join('|'),
      list: B.bomRows(w.asm, w.asmBuilds).map((r) => r.name + ' x' + r.qty).join('|'),
      tree: [...document.querySelectorAll('.pc-asm-row [role=treeitem]')].map((e) => (e.querySelector('.pc-node-name') || e).textContent.trim()).join('|'),
      page: document.body.innerText,
    };
  });
}
const shows = (got, names) => names.every((n) => got.tree.includes(n) && got.page.includes(n));

try {
  console.log('\n== the dialog');
  await pc(() => { const s = JSON.parse(localStorage.getItem('partcraft.settings') || '{}'); delete s.stepPartNames; localStorage.setItem('partcraft.settings', JSON.stringify(s)); });
  await h.open();
  await openDialog();
  ok((await choice()) === 'auto', 'Part names starts at Automatic');
  const opts = await page.$$eval('[data-sb-part-names] option', (o) => o.map((x) => x.textContent));
  ok(opts.join('|') === "Automatic|The solid's own name|The file's name", 'three choices: ' + opts.join(' | '));
  const lines = [];
  for (const v of ['auto', 'solid', 'file']) { await page.selectOption('[data-sb-part-names]', v); lines.push((await page.textContent('[data-sb-names-help]')).trim()); }
  ok(new Set(lines).size === 3 && lines.every((l) => l && !l.startsWith('step.')), 'one help line under each: ' + lines.join(' / '));
  await page.selectOption('[data-sb-part-names]', 'solid');
  await h.shot('mw792-dialog');
  await page.click('[data-sb-close]');
  await openDialog();
  ok((await choice()) === 'solid', 'closed and opened again: the choice is still set');
  await h.open();
  await openDialog();
  ok((await choice()) === 'solid', 'after the page is loaded again too');
  await page.click('[data-sb-close]');

  console.log('\n== one product, two named solids');
  let g = await run(bracket, 'auto');
  ok(g.parts === 'box 1' && shows(g, ['box 1']), 'Automatic: one part, the product\'s name (tree: ' + g.tree + '; list: ' + g.list + ')');
  g = await run(bracket, 'solid');
  ok(g.parts === 'Left arm' && shows(g, ['Left arm']), 'the solid\'s own name (tree: ' + g.tree + '; list: ' + g.list + ')');
  g = await run(bracket, 'file');
  ok(g.parts === 'bracket' && shows(g, ['bracket']), 'the file\'s name (tree: ' + g.tree + '; list: ' + g.list + ')');

  console.log('\n== one file, two parts');
  g = await run(jig, 'auto');
  ok(g.parts === 'Plate|Peg', 'Automatic: ' + g.list);
  g = await run(jig, 'solid');
  ok(g.parts === 'Base|Pin' && shows(g, ['Base', 'Pin']), 'solid names: tree ' + g.tree + '; list ' + g.list);
  await h.shot('mw792-solid');
  g = await run(jig, 'file');
  ok(g.parts === 'jig (1)|jig (2)' && shows(g, ['jig (1)', 'jig (2)']), 'file name: tree ' + g.tree + '; list ' + g.list);
  await h.shot('mw792-file');

  console.log('\n== solids with no names, and two files giving the same names');
  g = await run(plain, 'solid');
  ok(g.parts === 'Plate|Peg', 'no solid names: as Automatic, none empty: ' + g.list);
  g = await run([jig, jig2], 'solid');
  ok(g.parts === 'Base|Pin|Base|Pin', 'two files with the same names: still separate parts: ' + g.parts + '; list ' + g.list);

  console.log('\n== help');
  const help = await pc(async () => (await (await fetch('/assets/apps/partcraft/dev/help/help.js')).text()).includes('Part names'));
  ok(help, 'the lab help has the Part names section');
  await pc(() => { const s = JSON.parse(localStorage.getItem('partcraft.settings') || '{}'); delete s.stepPartNames; localStorage.setItem('partcraft.settings', JSON.stringify(s)); });
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.join(' | ') : ''));
} catch (err) { await h.failed(err); }
await h.finish();
