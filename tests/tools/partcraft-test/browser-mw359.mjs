#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw359.mjs: parts linked to their files (MW.359) on the page as it ships (https://getcadcraft.com/lab/partcraft, headless Chromium).
 * The files are real File System Access handles (the origin's private folder stands in for the disk: the test writes, renames and
 * rewrites them through the handle). Steps: insert linked, change the file, Check links -> "changed", Update (joints hold, one Undo),
 * rename -> "not found", Relink -> up to date, save and reopen, Break link, Replace with a link.
 *   flock /var/lock/cadcraft-browser.lock env PC_EXACT=0 node tools/partcraft-test/browser-mw359.mjs [--state <file>] [--out <dir>]
 */
import { startHarness, cliArgs } from './browser-harness.mjs';
import { fixtures } from './mw181-fixtures.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ctx, ok, pc, shot } = h;
const DEV = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/partcraft/dev/') + '/';
(await import(DEV + 'i18n.js')).init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const A = await import(DEV + 'assembly.js'), P = await import(DEV + 'part.js'), L = await import(DEV + 'asm-links.js');
const F = await fixtures(DEV);

const v1 = F.bracket({ name: 'Block' }), v2 = F.bracket({ name: 'Block', d: 8 });
const base = F.base();
const asm = A.newAssembly('Links lab');
const g = A.insertPart(asm, base);
const text1 = P.toJSON(v1), text2 = P.toJSON(v2);
const b1 = L.insertLinkedPart(asm, P.readPart(JSON.parse(text1)), { file: 'block.partcraft.json' });
const b2 = L.insertLinkedPart(asm, P.readPart(JSON.parse(text1)), { file: 'block.partcraft.json' });
const top = { kind: 'face', feature: base.features[1].id, face: 'end' }, under = { kind: 'face', feature: v1.features[1].id, face: 'start' };
for (const [n, b] of [[0, b1], [1, b2]]) A.addJoint(asm, 'rigid', { inst: g.id, plane: top, at: [n ? 60 : -60, 10, 0] }, { inst: b.id, plane: under });

// The origin's private folder stands in for the disk; showOpenFilePicker answers with the handle of the name the test queued.
const disk = {
  write: (name, text) => pc(async ([n, x]) => { const r = await navigator.storage.getDirectory(); const f = await r.getFileHandle(n, { create: true }); const w = await f.createWritable(); await w.write(x); await w.close(); }, [name, text]),
  rename: (a, b) => pc(async ([x, y]) => { const r = await navigator.storage.getDirectory(); const f = await r.getFileHandle(x); await f.move(y); }, [a, b]),
  next: (name) => pc((n) => { (window.__picks ||= []).push(n); }, name),
};
const wait = async () => { await pc(() => window.partcraft.asmBuilt()); await page.waitForTimeout(300); };
const rows = () => page.$$eval('[data-link-row]', (n) => n.map((x) => ({ file: x.dataset.linkRow, state: x.dataset.linkState, text: x.textContent })));
const holeD = () => pc(() => Object.values(window.partcraft.asm.parts).filter((e) => e.link).map((e) => e.part.features.find((f) => f.type === 'hole').d));
const info = () => pc(() => { const a = window.partcraft.asm; return { inst: a.instances.length, joints: a.joints.length, parts: Object.keys(a.parts).length, links: Object.values(a.parts).filter((e) => e.link).length }; });
const broken = () => pc(() => window.partcraft.asmPlace.problems.filter((p) => !p.free).map((p) => p.message));
const undo = async () => { await page.click('.pc-tools [data-cmd="undo"]'); await wait(); };
const toRoot = async () => { await pc(() => window.partcraft.asmSelect(null, null)); await page.waitForTimeout(200); };

try {
  await ctx.addInitScript(() => {
    localStorage.setItem('cc-autofocus', 'off');
    window.showOpenFilePicker = async () => { const n = (window.__picks || []).shift(); const r = await navigator.storage.getDirectory(); return [await r.getFileHandle(n)]; };
  });
  await h.open();
  await disk.write('block.partcraft.json', text1);
  await pc((t) => window.partcraft.openText(t, 'Links.partcraft-asm.json'), A.toJSON(asm));
  await wait();
  let s = await info();
  ok(s.inst === 3 && s.joints === 2 && s.parts === 2 && s.links === 1 && !(await broken()).length, 'opened: base and two blocks of one linked part, 2 joints, none broken: ' + JSON.stringify(s));
  ok((await page.$$('[data-part-links]')).length === 1, 'the Links list is in the assembly panel');

  console.log('\n== 1. Insert linked part from the file (the handle is kept)');
  await disk.next('block.partcraft.json');
  await page.click('[data-link-insert]');
  await wait();
  s = await info();
  ok(s.inst === 4 && s.parts === 2, 'a third copy shares the linked part: ' + JSON.stringify(s));
  await toRoot();
  let r = await rows();
  ok(r.length === 1 && /3 in use/.test(r[0].text), 'Links: one file, 3 in use: ' + JSON.stringify(r));
  await undo();
  ok((await info()).inst === 3, 'Undo takes the inserted copy out');
  await toRoot();
  await shot('mw359-1-links');

  console.log('\n== 2. the file changes on disk; Check links');
  await disk.write('block.partcraft.json', text2);
  await page.click('[data-link-check]'); await page.waitForTimeout(600);
  r = await rows();
  ok(r[0]?.state === 'changed', 'state: changed: ' + JSON.stringify(r));
  ok(await page.isVisible('[data-links-changed]'), 'a line says a linked file has changed');
  await shot('mw359-2-changed');

  console.log('\n== 3. Update: new hole on both blocks, joints hold, one Undo');
  ok(JSON.stringify(await holeD()) === '[6]', 'before: hole 6');
  await page.click('[data-link-update]'); await wait();
  ok(JSON.stringify(await holeD()) === '[8]', 'after: hole 8 (both blocks use the one part)');
  s = await info();
  ok(s.joints === 2 && s.inst === 3 && !(await broken()).length, 'the joints hold: ' + JSON.stringify(s));
  await toRoot();
  r = await rows(); ok(r[0]?.state === 'current', 'state: up to date');
  await undo();
  ok(JSON.stringify(await holeD()) === '[6]', 'one Undo brings the old blocks back');
  await toRoot();
  r = await rows(); ok(r[0]?.state === 'changed', 'and the file shows "changed" again');
  await page.click('[data-link-update]'); await wait();
  ok(JSON.stringify(await holeD()) === '[8]', 'Update again');

  console.log('\n== 4. rename the file: not found; Relink to the renamed file');
  await disk.rename('block.partcraft.json', 'block-new.partcraft.json');
  await toRoot();
  await page.click('[data-link-check]'); await page.waitForTimeout(600);
  r = await rows(); ok(r[0]?.state === 'missing', 'state: not found: ' + JSON.stringify(r));
  await shot('mw359-4-missing');
  await disk.next('block-new.partcraft.json');
  await page.click('[data-link-relink]'); await wait();
  await toRoot();
  r = await rows(); ok(r.length === 1 && r[0].file === 'block-new.partcraft.json' && r[0].state === 'current', 'Relink: up to date under the new name: ' + JSON.stringify(r));
  ok(!(await broken()).length && (await info()).joints === 2, 'joints still hold');

  console.log('\n== 5. save and reopen: links and states come back');
  const text = await pc(() => window.partcraft.asmText && window.partcraft.asmText());
  if (text) {
    await pc((t) => window.partcraft.openText(t, 'again.partcraft-asm.json'), text); await wait(); await page.waitForTimeout(800);
    r = await rows(); ok(r.length === 1 && r[0].file === 'block-new.partcraft.json' && r[0].state === 'current', 'reopened: link back, up to date: ' + JSON.stringify(r));
  } else console.log('  (no saved text from the page: the file round trip is in test-asm-links.mjs)');

  console.log('\n== 6. Break link, then Replace with a link on a copied part');
  await toRoot();
  await page.click('[data-link-break]'); await wait();
  s = await info();
  ok(s.links === 0 && s.inst === 3 && (await rows()).length === 0, 'Break link: gone from Links, the parts stay: ' + JSON.stringify(s));
  const ids = await pc(() => window.partcraft.asm.instances.filter((i) => i.name.startsWith('Block')).map((i) => i.id));
  await pc((id) => window.partcraft.asmSelect('inst', id), ids[0]);
  await page.waitForTimeout(300);
  await disk.write('block.partcraft.json', text2);
  await disk.next('block.partcraft.json');
  await page.click('[data-link-replace]'); await wait();
  await toRoot();
  r = await rows(); s = await info();
  ok(s.links === 1 && r.length === 1 && r[0].state === 'current' && !(await broken()).length, 'Replace with a link: linked and up to date, joints hold: ' + JSON.stringify([s, r]));
  await shot('mw359-6-linked');

  h.problems = h.problems.filter((p) => !/429/.test(p));
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ':\n    ' + h.problems.join('\n    ') : ''));
} catch (err) { await h.failed(err); }
await h.finish();
