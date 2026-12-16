#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// gpu-with: public_html/assets/apps/partcraft/dev public_html/assets/scripts public_html/assets/vendor/manifold-3d
/**
 * browser-mw765.mjs — 0.15 MW.765 on https://getcadcraft.com/lab/partcraft: the parts list tree's line menu (Insert part here / inside,
 * New sub-assembly, Hide / Show), one Undo per action, a linked sub-assembly, an empty group saved and reopened.
 *   node tools/partcraft-test/browser-mw765.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';
const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ctx, ok, pc, shot } = h;
const DEV = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/partcraft/dev/');
const U = pathToFileURL(DEV).href;
const I = await import(U + '/i18n.js');
I.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + '/lang/en.json', 'utf8')) });
const A = await import(U + '/assembly.js'), P = await import(U + '/part.js'), S = await import(U + '/sketch.js'), V = await import(U + '/vec.js'), SUB = await import(U + '/asm-sub.js');
const box = (name, w = 10) => { const part = P.newPart(name); const sk = S.newSketch(); S.addRect(sk, [0, 0], [w, w]); const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk }); P.addFeature(part, 'extrude', { sketch: s.id, depth: 5 }); return part; };
const inner = A.newAssembly('Gearbox');
['Case', 'Shaft', 'Gear'].forEach((n, k) => { const i = A.insertPart(inner, box(n)); i.name = n; i.place = V.translation([15 * k, 0, 0]); });
const asm = A.newAssembly('Machine');
['Base', 'Lid'].forEach((n, k) => { const i = A.insertPart(asm, box(n, 20)); i.name = n; i.place = V.translation([40 * k, 0, 0]); });
SUB.insertSub(asm, A.readAssembly(A.toJSON(inner)), { at: V.translation([0, 60, 0]) });
const file = (name, part) => ({ name: name + '.partcraft.json', mimeType: 'application/json', buffer: Buffer.from(P.toJSON(part)) });

const wait = async () => { await pc(() => window.partcraft.asmBuilt()); await page.waitForTimeout(350); };
const lines = () => page.$$eval('[data-bom-tree-view] [data-bom-row]', (r) => r.map((x) => '.'.repeat(Number(getComputedStyle(x.closest('li')).getPropertyValue('--depth'))) + x.querySelector('.pc-node-name').textContent.trim() + ' ' + x.querySelector('.pc-node-flag').textContent.split('·')[0].replace(/\s+/g, '')).join('|'));
const row = (name) => page.locator('[data-bom-tree-view] li', { has: page.locator('.pc-node-name', { hasText: new RegExp('^' + name + '$') }) }).first();
const menu = async (name) => { await page.keyboard.press('Escape'); await row(name).locator('.pc-node').click({ button: 'right' }); await page.waitForSelector('.shell-panel-menu [role="menuitem"]'); return page.$$eval('.shell-panel-menu [role="menuitem"]', (n) => n.map((x) => x.textContent.trim())); };
const choose = async (label) => { await page.locator('.shell-panel-menu [role="menuitem"]', { hasText: new RegExp('^\\s*' + label + '$') }).click(); };
const insert = async (label, f) => { const [fc] = await Promise.all([page.waitForEvent('filechooser', { timeout: 15000 }), choose(label)]); await fc.setFiles(f); await page.waitForTimeout(400); await wait(); };
const insts = () => pc(() => window.partcraft.asm.instances.map((i) => ({ name: i.name, sub: i.sub || null, hidden: !!i.hidden })));
const subs = () => pc(() => ({ real: (window.partcraft.asm.subs || []).map((g) => g.name), empty: (window.partcraft.asm.emptySubs || []).map((g) => g.name) }));
const undo = async () => { await page.click('.pc-tools [data-cmd="undo"]'); await wait(); };
const count = async () => (await insts()).length;
const treeView = async () => { if (await page.getByText('Not now', { exact: true }).isVisible().catch(() => false)) await page.getByText('Not now', { exact: true }).click(); await page.selectOption('select[data-bom-view], [data-bom-view] select', 'tree'); await page.waitForSelector('[data-bom-tree-view]'); };
const panel = async () => { if (!(await page.locator('[data-bom-tree-view]').count())) { await pc(() => window.partcraft.asmSelect(null, null)); await page.waitForTimeout(300); } };
try {
  await ctx.addInitScript(() => localStorage.setItem('cc-autofocus', 'off'));
  await h.open();
  await pc((t) => window.partcraft.openText(t, 'Machine.partcraft-asm.json'), A.toJSON(asm));
  await wait();
  const g1 = await pc(() => window.partcraft.asm.subs[0].id);
  await treeView();
  const start = await lines();
  ok(start === 'Base ×1|Lid ×1|Gearbox ×1|.Case ×1|.Shaft ×1|.Gear ×1', '0. the tree: ' + start);
  const cut = await page.$$eval('[data-bom-tree-view] .pc-node-name', (n) => n.filter((x) => x.scrollWidth > x.clientWidth + 1).map((x) => x.textContent.trim()));
  ok(cut.length === 0, '0. every name in the tree is shown whole' + (cut.length ? ': cut ' + cut.join(', ') : ''));

  // 1. Insert part here on a part line inside the sub-assembly
  const m1 = await menu('Shaft');
  ok(['Insert part here', 'New sub-assembly', 'Hide'].every((x) => m1.includes(x)) && !m1.includes('Insert part inside'), '1. a part line\'s menu: ' + m1.join(', '));
  await shot('mw765-1-menu');
  await insert('Insert part here', file('Key', box('Key', 4)));
  await panel();
  let all = await insts();
  ok(all.length === 6 && all.at(-1).sub === g1 && /^Gearbox<1> \/ Key/.test(all.at(-1).name), '1. the new part is in the same sub-assembly, 5 → ' + all.length + ': ' + all.at(-1).name);
  ok(/\.Key ×1/.test(await lines()), '1. its line is under the sub-assembly: ' + await lines());
  await shot('mw765-1-inserted');
  await undo(); await panel();
  ok((await count()) === 5 && (await lines()) === start, '1. one Undo takes it out again');
  await menu('Shaft');
  await insert('Insert part here', file('Shaft', inner.parts[inner.instances[1].part].part));
  await panel();
  ok((await count()) === 6 && /\.Shaft ×2/.test(await lines()), '1. the same part again raises its line: ' + await lines());
  await undo(); await panel();
  await menu('Base');
  await insert('Insert part here', file('Washer', box('Washer', 3)));
  await panel();
  all = await insts();
  ok(all.length === 6 && all.at(-1).sub === null, '1. Insert part here on a top line: the part is at the top');
  await undo(); await panel();

  // 2. Insert part inside the sub-assembly line
  const subName = await page.$eval('[data-bom-tree-view] [data-bom-kind="sub"] .pc-node-name', (n) => n.textContent.trim());
  const m2 = await menu(subName);
  ok(m2.includes('Insert part inside') && m2.includes('Insert part here'), '2. a sub-assembly line\'s menu: ' + m2.join(', '));
  await insert('Insert part inside', file('Pin', box('Pin', 3)));
  await panel();
  all = await insts();
  ok(all.length === 6 && all.at(-1).sub === g1, '2. Insert part inside: it landed in the sub-assembly: ' + all.at(-1).name);
  await undo(); await panel();
  ok((await count()) === 5, '2. one Undo');

  // 2b. New sub-assembly: an empty group, then its first part
  await menu(subName);
  await choose('New sub-assembly'); await wait();
  ok(JSON.stringify((await subs()).empty) === '["Sub-assembly<1>"]' && /\|Sub-assembly<1> empty$/.test(await lines()), '2b. an empty group beside the line: ' + await lines());
  await shot('mw765-2-empty');
  await undo(); await panel();
  ok((await subs()).empty.length === 0 && (await lines()) === start, '2b. one Undo removes it');
  await menu('Shaft'); await choose('New sub-assembly'); await wait();
  ok(/\.Sub-assembly<1> empty/.test(await lines()), '2b. from a part inside: the group is inside the sub-assembly: ' + await lines());
  const m3 = await menu('Sub-assembly<1>');
  ok(m3.includes('Insert part inside') && m3.includes('Remove empty sub-assembly') && !m3.includes('Hide'), '2b. an empty line\'s menu: ' + m3.join(', '));
  await insert('Insert part inside', file('Clip', box('Clip', 3)));
  await panel();
  let s = await subs();
  all = await insts();
  ok(s.empty.length === 0 && s.real.includes('Sub-assembly<1>') && /Sub-assembly<1> \/ Clip/.test(all.at(-1).name) && /\.Sub-assembly ×1\|\.\.Clip ×1/.test(await lines()), '2b. it takes its first part: ' + await lines());
  await shot('mw765-2-filled');
  await undo(); await panel();
  s = await subs();
  ok((await count()) === 5 && s.empty.length === 1 && s.real.length === 1, '2b. one Undo: the group is empty again');
  // a part dragged onto the empty group
  await row('Lid').locator('.pc-node').dragTo(row('Sub-assembly<1>')); await wait();
  s = await subs();
  ok(s.real.includes('Sub-assembly<1>') && s.empty.length === 0, '2b. a part dragged onto the empty group goes in: ' + await lines());
  await undo(); await panel();
  // save and reopen keeps the empty group
  const json = await pc(() => window.partcraft.asmText());
  await h.open();
  await pc((t) => window.partcraft.openText(t, 'Machine.partcraft-asm.json'), json);
  await wait(); await treeView();
  ok(/\.Sub-assembly<1> empty/.test(await lines()), '2b. saved and reopened: the empty group is there: ' + await lines());
  await menu('Sub-assembly<1>'); await choose('Remove empty sub-assembly'); await wait();
  ok((await subs()).empty.length === 0 && (await lines()) === start, '2b. Remove empty sub-assembly');

  // 3. Hide / Show
  const drawn = () => pc(() => window.partcraft.host.view.instances.length);
  const d0 = await drawn();
  await menu(subName); await choose('Hide'); await wait(); await panel();
  all = await insts();
  ok(all.filter((i) => i.hidden).length === 3 && all.filter((i) => i.hidden).every((i) => i.sub === g1) && (await drawn()) === d0 - 3, '3. Hide on the sub-assembly: its 3 parts leave the view (' + d0 + ' → ' + await drawn() + ')');
  const grey = () => page.$$eval('[data-bom-tree-view] li.is-hidden .pc-node-name', (n) => n.map((x) => x.textContent.trim()).join('|'));
  ok((await grey()) === subName + '|Case|Shaft|Gear', '3. its lines are greyed: ' + await grey());
  const op = await row('Shaft').locator('.pc-node-name').evaluate((n) => getComputedStyle(n).opacity);
  ok(Number(op) < 1, '3. greyed for the eye too (opacity ' + op + ')');
  await shot('mw765-3-hidden');
  const m4 = await menu(subName);
  ok(m4.includes('Show') && !m4.includes('Hide'), '3. the menu now says Show');
  await choose('Show'); await wait(); await panel();
  ok((await insts()).every((i) => !i.hidden) && (await drawn()) === d0 && (await grey()) === '', '3. Show brings it back');
  await menu('Lid'); await choose('Hide'); await wait(); await panel();
  ok((await drawn()) === d0 - 1 && (await grey()) === 'Lid', '3. Hide on a part line');
  await undo(); await panel();
  ok((await drawn()) === d0 && (await grey()) === '', '3. one Undo shows it again');

  // 4. a linked sub-assembly
  await pc(() => { for (const g of window.partcraft.asm.subs) Object.assign(g.source, { linked: true, file: 'Gearbox.partcraft-asm.json' }); window.partcraft.asmSelect(null, null); });
  await page.waitForTimeout(300);
  const m5 = await menu(subName);
  ok(!m5.includes('Insert part inside') && m5.includes('Inserting inside is off: linked file') && m5.includes('Insert part here'), '4. linked: no Insert inside: ' + m5.join(', '));
  await shot('mw765-4-linked');
  await choose('Inserting inside is off: linked file'); await page.waitForTimeout(300);
  ok(/comes from a linked file/.test(await h.statusText()), '4. it says why: ' + (await h.statusText()).trim());
  const m6 = await menu('Shaft');
  ok(!m6.includes('Insert part here') && !m6.includes('New sub-assembly') && m6.includes('Inserting here is off: linked file') && m6.includes('Hide'), '4. a part inside it: ' + m6.join(', '));
  await page.keyboard.press('Escape');

  // 5. an assembly without sub-assemblies: the tree is offered and makes the first one
  await h.open();
  const flat = A.newAssembly('Flat');
  ['Base', 'Lid'].forEach((n, k) => { const i = A.insertPart(flat, box(n, 20)); i.name = n; i.place = V.translation([40 * k, 0, 0]); });
  await pc((t) => window.partcraft.openText(t, 'Flat.partcraft-asm.json'), A.toJSON(flat));
  await wait(); await treeView();
  await menu('Lid'); await choose('New sub-assembly'); await wait();
  ok(/Sub-assembly<1> empty/.test(await lines()), '5. first sub-assembly from the tree: ' + await lines());
  await menu('Sub-assembly<1>'); await insert('Insert part inside', file('Clip', box('Clip', 3)));
  await panel();
  ok(/Sub-assembly ×1\|\.Clip ×1/.test(await lines()), '5. and its first part: ' + await lines());
  await shot('mw765-5-flat');
  const limited = h.problems.filter((p) => /status of 429/.test(p)).length, others = h.problems.filter((p) => !/status of 429/.test(p));   // 429: the server's rate limit while many runs share the lab
  ok(others.length === 0, 'no console errors (' + limited + ' rate-limit replies set aside) ' + JSON.stringify(others.slice(0, 3)));
} catch (e) { ok(false, 'run failed: ' + e.message); await shot('mw765-zz-failure').catch(() => {}); }
await h.finish();
