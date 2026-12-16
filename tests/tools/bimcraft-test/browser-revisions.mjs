#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * tools/bimcraft-test/browser-revisions.mjs — saved revisions in Compare versions, Selected only, Element history and dated
 * milestones (MW.825) in the real lab page /lab/bimcraft. The project folder is a real one in the browser's private file system,
 * handed to the app by its own pickers.
 *
 *   tools/gpu-remote/run.sh --session mw825 --lab -- tools/bimcraft-test/browser-revisions.mjs [--shots tmp/shots]
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, remote, BASE } from '../gpu-remote/browser.mjs';
import { fileURLToPath } from 'node:url';
import { packagePart } from './browser-issue-package.mjs';   // MW.888

// gpu-with: tools/gpu-remote public_html/assets/apps/bimcraft/dev/samples/sample-house.ifc
const si = process.argv.indexOf('--shots');
const SHOTS = si >= 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };
const P = '[data-vault-panel]';
// the sample house: its walls are ones the arrow keys move; the linked model is a second copy of it
const HOUSE = fs.readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/bimcraft/dev/samples/sample-house.ifc'), 'utf8'), PIPES = HOUSE;
const [W1, , , W3] = [...HOUSE.matchAll(/IFCWALL\('([^']+)',#\d+,'Exterior/g)].map((m) => m[1]);

const browser = await launch({ webgl: true });
console.log(remote ? 'on workstation11a, ' + browser.version() : 'on the server, ' + browser.version());
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { localStorage.setItem('cadcraft.vault.who', JSON.stringify({ user: 'Ana', machine: 'WS1' })); });
const page = await ctx.newPage();
page.setDefaultTimeout(30000);
const problems = [];
page.on('console', (m) => { if (m.type() === 'error' && !/status of 429|^Error: Milestone Tender is read only/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => { console.log('   pageerror during ' + step + ': ' + String(e.stack || e.message).split('\n').slice(0, 6).join(' | ')); problems.push('pageerror: ' + e.message); });
let step = 'start';
const say = console.log;
console.log = (m) => { if (/^(==|  ok)/.test(m)) step = m.slice(0, 80); say(m); };
const T = (ms = 300) => page.waitForTimeout(ms);
const shot = async (name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
const status = () => page.evaluate(() => document.querySelector('[data-status]')?.textContent || '');
const waitStatus = async (re, timeout = 90000) => { try { await page.waitForFunction((s) => new RegExp(s).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout }); } catch (e) { throw new Error('status never matched ' + re.source + ', it says: ' + (await status())); } };
const openPanel = async () => { await page.locator('[data-vault-open]').first().evaluate((b) => b.click()); await page.locator(P).waitFor(); await T(500); };
const closePanel = async () => { await page.keyboard.press('Escape'); await page.locator(P).waitFor({ state: 'hidden' }); await T(800); };
const row = (file) => page.locator(P + ' .cc-vault-row', { hasText: file });
const act = async (file, name, note = null) => {
  await row(file).locator('[data-vault-act="' + name + '"]').click();
  if (note !== null) { const f = page.locator(P + ' [data-vault-prompt] input').first(); await f.fill(note); await f.press('Enter'); }
  await T(1200);
};
const openFromVault = async (file) => { await openPanel(); await row(file).locator('[data-vault-act="open"]').click(); await waitStatus(/Opened|opened|read.only|checked out/i); await page.locator(P).waitFor({ state: 'hidden' }); await T(1500); };
/** Opens a fold of the Models section as a person does: the section's heading first when the panel has it folded. */
const section = async (sel) => {
  await page.evaluate(() => { const h = document.querySelector('[data-models-sec] > h2'); if (h?.getAttribute('data-af') === 'closed') h.click(); });
  await T(300);
  await page.locator(sel).evaluate((d) => { d.open = false; }); await T(100); await page.locator(sel).evaluate((d) => { d.open = true; }); await T(1200);
};
const keyOfGuid = (guid) => page.evaluate((g) => {
  const m = window.bimcraftModels.current(), e = m.editor;
  for (const [k, node] of window.bimcraftTree().tree.byKey) if (node.kind === 'element' && node.geo && e.api.GetLine(e.mid, node.id, false)?.GlobalId?.value === g) return k;
  return null;
}, guid);
const nameOf = (key) => page.evaluate((k) => { const e = window.bimcraftModels.current().editor; return e.api.GetLine(e.mid, window.bimcraftTree().tree.byKey.get(k).id, false).Name.value; }, key);
/** Picked as a person does it: the tree row, opened down to the element. */
const pick = async (guid) => {
  const k = await keyOfGuid(guid);
  if (k === null) throw new Error('no element ' + guid);
  await page.evaluate((key) => { const t = document.querySelector('[data-tree]'); for (let d = t.closest('details'); d; d = d.parentElement.closest('details')) d.open = true; window.bimcraftTree().view.reveal([key]); }, k);
  await page.locator('[data-tree] li[data-node="' + k + '"] > .bc-tree-row .bc-tree-name').first().evaluate((b) => b.click());
  await T(500);
  const sel = await page.evaluate(() => [...document.querySelector('[data-canvas]').viewer.selection]);
  if (sel.length !== 1 || sel[0] !== k) throw new Error('picking ' + guid + ' gave ' + sel.join());
  return k;
};
/** Ten long steps (1 m) with the arrow keys, square to the wall: along its own line a wall does not move, so the other pair is tried. */
const nudge = async (times) => {
  await page.evaluate(() => document.activeElement?.blur());
  let arrow = 'Shift+ArrowRight';
  await page.keyboard.press(arrow);
  await T(2500);
  if (/square/.test(await status())) arrow = 'Shift+ArrowUp';
  await page.evaluate(() => document.activeElement?.blur());
  for (let i = arrow === 'Shift+ArrowUp' ? 0 : 1; i < times; i++) await page.keyboard.press(arrow);
  await T(3000);
};
/** The middle of an element's box, of the model `mi`, by its place among same-named elements. */
const middle = (key) => page.evaluate((k) => { const b = document.querySelector('[data-canvas]').viewer.keyBounds([k]); return b ? [0, 1, 2].map((i) => (b.min[i] + b.max[i]) / 2) : null; }, key);
const linkWalls = async () => page.evaluate((host) => {
  const v = document.querySelector('[data-canvas]').viewer, L = window.bimcraftLinks.state.loaded;
  const ent = [...L.values()][0]?.ent;
  if (!ent) return null;
  const mids = [];
  for (const [id, cls] of ent.model.classOf) { if (!/Wall/.test(cls)) continue; const b = v.keyBounds([ent.model.keyBase + id]); if (b) mids.push([0, 2].map((i) => Math.round(((b.min[i] + b.max[i]) / 2 - host[i]) * 100) / 100).join(',')); }
  return mids.sort().join(' ');
}, await middle(await keyOfGuid(W3)));
const tree = () => page.evaluate(async () => {
  const out = {};
  const walk = async (d, pre) => { for await (const [n, h] of d.entries()) { if (h.kind === 'directory') await walk(h, pre + n + '/'); else { const f = await h.getFile(); out[pre + n] = f.size + '|' + f.lastModified; } } };
  await walk(window.__dir, '');
  return out;
});

// MW.888: --package runs only the issue package part
if (process.argv.includes('--package')) {
  page.on('response', (r) => { if (r.status() >= 400) say('   http ' + r.status() + ' ' + r.url()); });
  try { await packagePart({ page, ok, BASE, shot }); } catch (e) { ok(false, 'the run stopped', String(e.stack || e).split('\n').slice(0, 5).join(' | ')); await shot('pkg-stopped'); }
  ok(!problems.length, 'no console errors', problems.slice(0, 5).join(' | '));
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  await browser.close();
  process.exit(fail ? 1 : 0);
}
try {
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'load', timeout: 90000 });
  await T(4000);
  await page.evaluate(async ([house, pipes]) => {
    const { browserFs } = await import('/assets/apps/bimcraft/dev/vault/vault-fs.js');
    const { initVault } = await import('/assets/apps/bimcraft/dev/vault/vault.js');
    const root = await navigator.storage.getDirectory();
    await root.removeEntry('Job825', { recursive: true }).catch(() => {});
    const dir = await root.getDirectoryHandle('Job825', { create: true });
    window.__dir = dir;
    window.showDirectoryPicker = async () => dir;
    window.showOpenFilePicker = async () => [await dir.getFileHandle('Pipes.ifc')];
    const fsx = browserFs(dir), te = (s) => new TextEncoder().encode(s);
    await fsx.write('House.ifc', te(house));
    await fsx.write('Pipes.ifc', te(pipes));
    const v = (await initVault(fsx, { name: 'Job' }, { user: 'Ana', machine: 'WS1' })).vault;
    await v.add('House.ifc'); await v.add('Pipes.ifc');
  }, [HOUSE, PIPES]);

  console.log('== 5. a model that is not in a project folder');
  await page.setInputFiles('[data-file]', { name: 'loose.ifc', mimeType: 'application/x-step', buffer: Buffer.from(HOUSE) });
  await waitStatus(/^Opened /);
  await section('[data-revisions-details]');
  const need = await page.locator('[data-rev-need]').textContent();
  ok(/project folder/.test(need) && /Documents/.test(need), 'the section says what is needed: ' + need);
  ok(await page.isHidden('[data-compare-details]'), 'Compare versions is not offered with one loose model');

  console.log('== 1. check in, move a wall, check in again');
  await openPanel();
  await page.locator(P + ' [data-vault-pick]').click();
  await row('House.ifc').waitFor();
  await closePanel();
  await openFromVault('House.ifc');
  await openPanel(); await act('House.ifc', 'checkout'); await closePanel();
  const w = await pick(W1);
  const wallName = await nameOf(w);
  const before = await middle(w);
  await nudge(10);
  const after = await middle(await keyOfGuid(W1));
  const d = Math.hypot(after[0] - before[0], after[1] - before[1], after[2] - before[2]);
  ok(d > 0.5, 'the wall moved ' + d.toFixed(3) + ' m', await status());
  await openPanel(); await act('House.ifc', 'checkin', 'moved the wall');
  ok(/A\.2/.test(await row('House.ifc').innerText()), 'checked in as A.2');
  await closePanel();
  await section('[data-compare-details]');
  const opts = await page.$$eval('[data-cmp-old] option', (o) => o.map((x) => x.value + ' ' + x.textContent));
  ok(opts.some((o) => o === 'r:A.1 Saved revision A.1'), 'Compare versions lists revision A.1', opts.join(' | '));
  await page.selectOption('[data-cmp-old]', 'r:A.1');
  await page.selectOption('[data-cmp-new]', '0');
  await page.click('[data-cmp-run]');
  await waitStatus(/^Compared:/);
  const changed = await page.$$eval('[data-cmp="changed"] li', (l) => l.map((x) => x.textContent));
  ok(changed.some((c) => c.startsWith(wallName) && /moved/.test(c)), 'the wall is reported as moved: ' + changed.join(' / '));
  ok((await page.evaluate(() => window.bimcraftCompare.ghosts())) > 0, 'its old shape is drawn as a ghost');
  await shot('mw825-01-compare');

  console.log('== 2. Selected only');
  await page.click('[data-cmp-clear]');
  await pick(W1);
  await page.locator('[data-cmp-selected]').check();
  await page.click('[data-cmp-run]');
  await waitStatus(/^Compared:/);
  const only = await page.$$eval('[data-cmp] li', (l) => l.map((x) => x.textContent));
  ok(only.length === 1 && only[0].startsWith(wallName), 'only the picked wall is reported', only.join(' / '));
  await page.locator('[data-cmp-selected]').uncheck();
  await page.click('[data-cmp-clear]');

  console.log('== 3. element history');
  await pick(W1);
  await section('[data-revisions-details]');
  await page.click('[data-rev-history]');
  await page.locator('[data-rev-entries]').waitFor();
  const entries = await page.$$eval('[data-rev-entry]', (l) => l.map((x) => x.getAttribute('data-rev-entry') + ': ' + x.querySelector('.bc-cmp-what').textContent));
  ok(entries.length === 2 && /^A\.1: First saved state/.test(entries[0]) && /^A\.2: .*moved/.test(entries[1]), 'the two revisions: ' + entries.join(' / '));
  ok((await page.evaluate(() => window.bimcraftRevisions.ghost())) > 0, 'a ghost is shown');
  const ghostMid = await page.evaluate(() => { const g = document.querySelector('[data-canvas]').viewer.overlays.get('rev-ghost'); const a = g.children[0].geometry.getAttribute('position').array; const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; for (let i = 0; i < a.length; i++) { lo[i % 3] = Math.min(lo[i % 3], a[i]); hi[i % 3] = Math.max(hi[i % 3], a[i]); } return lo.map((x, i) => (x + hi[i]) / 2); });
  ok(Math.hypot(...ghostMid.map((x, i) => x - before[i])) < 0.01, 'the ghost is at the wall\'s old place', JSON.stringify({ ghostMid, before, after }));
  await shot('mw825-02-history');
  await page.click('[data-rev-history-close]');
  ok((await page.evaluate(() => window.bimcraftRevisions.ghost())) === 0, 'closing the history takes the ghost away');

  console.log('== 4. milestone with one linked model');
  await openPanel(); await act('House.ifc', 'checkout'); await closePanel();
  await page.locator('[data-link-add]').evaluate((b) => b.click());
  await page.waitForFunction(() => window.bimcraftLinks?.state.loaded.size === 1, null, { timeout: 60000 });
  await T(2000);
  const linkThen = await linkWalls();
  await openPanel(); await act('House.ifc', 'checkin', 'linked the pipes'); await closePanel();
  await section('[data-revisions-details]');
  await page.fill('[data-ms-name]', 'Tender');
  await page.fill('[data-ms-date]', '2026-03-01');
  await page.click('[data-ms-save]');
  await waitStatus(/^Milestone Tender saved\./);
  ok(!/Left out|not checked in/.test(await status()), 'saved with nothing left out: ' + await status());
  const listed = await page.locator('[data-ms="Tender"]').innerText();
  ok(/House\.ifc A\.3/.test(listed) && /Pipes\.ifc A\.1/.test(listed) && /2026-03-01/.test(listed), 'it records both revisions: ' + listed.replace(/\n/g, ' | '));
  // change the link, check in
  await openFromVault('Pipes.ifc');
  await openPanel(); await act('Pipes.ifc', 'checkout'); await closePanel();
  await pick(W1);
  await nudge(10);
  await openPanel(); await act('Pipes.ifc', 'checkin', 'moved'); ok(/A\.2/.test(await row('Pipes.ifc').innerText()), 'the linked model is checked in as A.2'); await closePanel();
  await openFromVault('House.ifc');
  await openPanel(); await act('House.ifc', 'checkout'); await closePanel();
  await pick(W1); await nudge(2);
  await openPanel(); await act('House.ifc', 'checkin', 'later work'); await closePanel();
  await section('[data-revisions-details]');
  const files = await tree();
  await page.click('[data-ms-open="Tender"]');
  await waitStatus(/^Milestone Tender opened/);
  await T(2000);
  const names = await page.evaluate(() => window.bimcraftModels.list().map((m) => m.name));
  ok(names.length === 2 && names[0] === 'House (Tender).ifc' && names[1] === 'Pipes.ifc', 'the set is open: ' + names.join(', '));
  ok((await linkWalls()) === linkThen, 'the linked model is as it was at the milestone', (await linkWalls()) + ' / ' + linkThen);
  ok(await page.locator('[data-ms-view="Tender"]').isVisible(), 'the section says it is read only');
  await shot('mw825-03-milestone');
  const wv = await pick(W1), at0 = await middle(wv);
  await nudge(2);
  const at1 = await middle(await keyOfGuid(W1));
  ok(Math.hypot(...at0.map((x, i) => at1[i] - x)) < 1e-6 && /read only/.test(await status()), 'moving a wall is refused: ' + await status());
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press('Control+s');
  await T(1500);
  say('   Save says: ' + await status());
  await openPanel();
  ok(await row('House.ifc').locator('[data-vault-act="checkin"]').count() === 0, 'nothing to check in from the view');
  await closePanel();
  ok(JSON.stringify(await tree()) === JSON.stringify(files), 'no file in the project folder was written');
} catch (e) {
  ok(false, 'ran to the end', e.message);
  await shot('mw825-99-failed');
}
ok(problems.length === 0, 'no console errors', problems.slice(0, 5).join(' | '));
await browser.close();
console.log(fail ? `\n${pass} ok, ${fail} FAILED` : `\nall ok (${pass})`);
process.exit(fail ? 1 : 0);
