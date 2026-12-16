#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-asm-copy-new.mjs: MW.850 on the page (/lab/partcraft): Copy as new part on a bracket with a hole, change the copy's hole,
 * parts list, one Undo, save, reload, open again; the right-click entry and a linked part's message.
 *   PC_EXACT=0 node tools/partcraft-test/browser-asm-copy-new.mjs [--state <file>] [--out <dir>]
 */
// gpu-with: public_html/assets/apps/partcraft/dev public_html/assets/vendor/manifold-3d/current
import { startHarness, cliArgs } from './browser-harness.mjs';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { fixtures } from './mw181-fixtures.mjs';

const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ctx, ok, pc, shot } = h;
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const url = (p) => (process.platform === 'win32' ? 'file:///' + p.replace(/\\/g, '/') : p);
(await import(url(DEV + 'i18n.js'))).init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const A = await import(url(DEV + 'assembly.js'));
const F = await fixtures(url(DEV));

const asm = A.newAssembly('Copy check');
const one = A.insertPart(asm, F.bracket({ name: 'Bracket' }));
const two = A.insertPart(asm, null, { pid: one.part });
two.place = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 60, 0, 1];
asm.parts[one.part].material = { name: 'Steel', density: 7.85 };

const wait = async () => { await pc(() => window.partcraft.asmBuilt()); await page.waitForTimeout(400); };
const open = async (text) => { await pc((t) => window.partcraft.openText(t, 'Copy check.partcraft-asm.json'), text); await wait(); };
const list = () => pc(() => [...document.querySelectorAll('table[data-bom] tbody tr[data-bom-row]')].map((r) => r.children[1].textContent + ' x ' + r.children[3].textContent.trim()));
const holes = () => pc(() => window.partcraft.asm.instances.map((i) => window.partcraft.asm.parts[i.part].name + ':' + window.partcraft.asm.parts[i.part].part.features.find((f) => f.type === 'hole').d));
const tree = () => pc(() => [...document.querySelectorAll('[data-inst]')].map((n) => n.textContent.trim()));
const status = async () => (await h.statusText()).trim();
const count = () => pc(() => [Object.keys(window.partcraft.asm.parts).length, window.partcraft.asm.instances.length, window.partcraft.asm.joints.length]);
try {
  await ctx.addInitScript(() => localStorage.setItem('cc-autofocus', 'off'));
  await h.open();
  await open(A.toJSON(asm));

  console.log('\n== 1. Copy as new part, from the panel beside Insert a copy');
  await page.locator('[data-inst="' + one.id + '"]').click();
  const btn = page.locator('[data-copy-new-part]');
  ok((await btn.textContent()).trim() === 'Copy as new part', 'the panel has the button');
  await btn.click(); await wait();
  console.log('    status: ' + await status());
  console.log('    tree: ' + JSON.stringify(await tree()));
  ok((await tree()).some((x) => x.includes('Bracket (2)')), 'the list shows Bracket (2)');
  ok(String(await count()) === '2,3,0', 'two parts, three instances, no joints: ' + await count());
  const spot = await pc(() => { const w = window.partcraft; const i = w.asm.instances.at(-1); return { x: i.place[12], grounded: w.asm.instances[0].id === i.id }; });
  ok(spot.x >= 60 && !spot.grounded, 'placed beside the others, not grounded: x = ' + spot.x);
  await shot('mw850-1-copied');

  console.log('\n== one Undo removes both');
  await h.tool('undo'); await wait();
  ok(String(await count()) === '1,2,0', 'one Undo: the new part and its instance are gone: ' + await count());
  await h.tool('redo'); await wait();
  ok(String(await count()) === '2,3,0', 'Redo brings both back');

  console.log('\n== 2. Edit Bracket (2), change its hole diameter');
  const copyId = await pc(() => window.partcraft.asm.instances.at(-1).id);
  await page.locator('[data-inst="' + copyId + '"]').click();
  await page.getByRole('button', { name: 'Edit this part', exact: true }).click(); await h.built();
  const hole = await pc(() => window.partcraft.part.features.find((f) => f.type === 'hole').id);
  await pc((id) => window.partcraft.selectFeature(id), hole); await page.waitForTimeout(300);
  const dia = page.locator('[data-props] label:text-is("Diameter (mm)")').first();
  const input = page.locator('#' + await dia.getAttribute('for'));
  await input.fill('11'); await input.press('Enter'); await h.built();
  await h.tool('asm-back'); await wait();
  console.log('    holes: ' + JSON.stringify(await holes()));
  ok(String(await holes()) === 'Bracket:6,Bracket:6,Bracket (2):11', 'the copy has 11, the original and its plain copy keep 6');
  await shot('mw850-2-edited');

  console.log('\n== 3. parts list, save, reload');
  await pc(() => { window.partcraft.asmSelect?.(null); });
  await page.keyboard.press('Escape'); await page.waitForTimeout(400);
  const rows = await list();
  console.log('    parts list: ' + JSON.stringify(rows));
  ok(rows.length === 2 && rows[0] === '2 x Bracket' && rows[1] === '1 x Bracket (2)', 'two different parts in the parts list');
  await shot('mw850-3-parts-list');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')]);
  const saved = fs.readFileSync(await dl.path(), 'utf8');
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 30000 }); await h.built();
  await open(saved);
  ok(String(await holes()) === 'Bracket:6,Bracket:6,Bracket (2):11', 'saved, page reloaded, opened: both parts kept: ' + await holes());

  console.log('\n== right-click entry, and a linked part');
  const linked = JSON.parse(saved);
  linked.parts[one.part].link = { file: 'bracket.partcraft.json', hash: '0123456789abcdef' };
  await open(JSON.stringify(linked));
  // the two plain copies of Bracket are one folded line of the tree; Bracket (2) has a line of its own
  await page.locator('[data-inst="' + copyId + '"]').click({ button: 'right' });
  ok(await page.getByRole('menuitem', { name: 'Copy as new part' }).or(page.locator('[role="menu"] >> text="Copy as new part"')).first().waitFor({ timeout: 10000 }).then(() => true, () => false), "right-click on one part's line offers it");
  await page.keyboard.press('Escape');
  await page.locator('[data-family]').first().click({ button: 'right' });
  await page.getByText('Copy as new part', { exact: true }).last().click(); await wait();
  const said = await status();
  console.log('    status: ' + said);
  ok(/Bracket \(3\) is a new part, copied from Bracket\./.test(said) && said.includes('not linked to bracket.partcraft.json'), 'right-click: Bracket (3), and the message says it is not linked');
  ok(await pc(() => { const a = window.partcraft.asm; return !a.parts[a.instances.at(-1).part].link && Object.values(a.parts).some((p) => p.link); }), 'the copy is unlinked, the original stays linked');
  await shot('mw850-4-linked');
  { const bad = h.problems.filter((x) => !/status of 429/.test(x)); ok(bad.length === 0, 'no console errors: ' + JSON.stringify(bad).slice(0, 300)); }
} catch (err) { await h.failed(err); }
await h.finish();
