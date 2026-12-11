#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-socket-reach.mjs — 0.14 MW.121: Assembly > Socket reach in the lab page https://getcadcraft.com/lab/partcraft
 * (headless Chromium, the shipped mesh kernel). A plate with an M8 screw placed by Fasten, the card, a click on the head, a side
 * plate, a roof, all standard fasteners and the CSV, a round boss, and nothing added to the file.
 * Run ONLY as:  flock /var/lock/cmp-browser.lock timeout 900 nice -n 10 node tools/partcraft-test/browser-socket-reach.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeKit } from './test-ors4-fasten.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const TMP = path.join(REPO, 'tmp/mw121/browser');
fs.mkdirSync(TMP, { recursive: true });

async function makeFiles() {
  (await import(DEV + 'i18n.js')).init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
  const P = await import(DEV + 'part.js'), A = await import(DEV + 'assembly.js');
  const { plate, shaft } = await makeKit();
  const write = (name, text) => { const f = path.join(TMP, name); fs.writeFileSync(f, text); return f; };
  const base = A.newAssembly('Bracket');
  A.insertPart(base, plate('Plate', 80, 80, 12, { kind: 'simple', d: 9, through: true }).part);
  const boss = A.newAssembly('Boss');
  A.insertPart(boss, shaft('Knob', 40, 5, 12, 8).part);
  return {
    base: write('bracket.partcraft-asm.json', A.toJSON(base)), boss: write('boss.partcraft-asm.json', A.toJSON(boss)),
    side: write('side.partcraft.json', P.toJSON(plate('Side plate', 4, 60, 150).part)), roof: write('roof.partcraft.json', P.toJSON(plate('Roof', 40, 40, 3).part)),
  };
}

export async function run(h) {
  const { page, ok, pc, shot } = h;
  const files = await makeFiles();
  const settled = () => pc(() => window.partcraft.asmBuilt());
  const download = async (fn) => { const [d] = await Promise.all([page.waitForEvent('download'), fn()]); const f = path.join(TMP, Date.now() + '-' + d.suggestedFilename()); await d.saveAs(f); return f; };
  // the app offers to recover the assembly the last page left unsaved: not part of this check
  const dismissRecovery = async () => { const b = page.getByRole('button', { name: 'Discard all' }); if (await b.waitFor({ timeout: 2500 }).then(() => true, () => false)) await b.click(); };
  const openAsm = async (file) => { await h.open(); await pc(() => window.partcraft.built()); await dismissRecovery(); await pc(([t, n]) => window.partcraft.openText(t, n), [fs.readFileSync(file, 'utf8'), path.basename(file)]); await settled(); await page.waitForTimeout(250); };
  const asm = () => pc(() => JSON.parse(JSON.stringify(window.partcraft.asm)));
  const scr = (p) => pc((q) => { const v = window.partcraft.view, T = window.partcraft.host.THREE; v.camera.updateMatrixWorld(); const r = v.canvas.getBoundingClientRect(); const s = new T.Vector3(q[0], q[1], q[2]).project(v.camera); return [r.left + (s.x + 1) / 2 * r.width, r.top + (1 - s.y) / 2 * r.height]; }, p);
  const clickAt = async (p) => { const [x, y] = await scr(p); await page.mouse.click(x, y); };
  const overlay = () => pc(() => { const o = window.partcraft.view.overlays.get('socket-reach'); return o ? { ...o.userData.socketReach, children: o.children.length } : null; });
  const verdict = () => page.textContent('[data-sreach-verdict]');
  const size = async (key, v) => { await page.fill(`[data-sreach-size="${key}"]`, String(v)); await page.dispatchEvent(`[data-sreach-size="${key}"]`, 'change'); await page.waitForTimeout(250); };
  const saveText = async () => fs.readFileSync(await download(() => page.click('.pc-tools [data-cmd="save"]')), 'utf8');
  /** A closer screenshot of the fastener and the tool; the view is put back. */
  const look = async (name) => { await pc(() => window.partcraft.view.zoomBy(2.4)); await page.waitForTimeout(250); await shot(name); await pc(() => window.partcraft.view.zoomBy(1 / 2.4)); await page.waitForTimeout(150); };
  const cardButton = '.pc-tools [data-cmd="asm-socket-reach"]';
  /** Insert a part file and move it to `to` (world) by the typed Move fields. */
  const insertAt = async (file, to) => {
    const n = (await asm()).instances.length;
    await page.setInputFiles('[data-insert-file]', file);
    await page.waitForFunction((k) => window.partcraft.asm.instances.length === k + 1, n);
    await settled();
    const id = (await asm()).instances[n].id;
    await page.click(`[data-tree] [data-inst="${id}"]`);
    const cur = await pc((i) => window.partcraft.asmPlace.world.get(i).slice(12, 15), id);
    for (const [k, ax] of ['x', 'y', 'z'].entries()) await page.fill(`[data-move="${ax}"]`, String(+(to[k] - cur[k]).toFixed(6)));
    await page.click('[data-move-go]'); await settled(); await page.waitForTimeout(200);
    return id;
  };

  console.log('\n== MW.121 a plate with an M8 screw placed by Fasten');
  await openAsm(files.base);
  await pc(() => localStorage.removeItem('partcraft.settings'));
  await openAsm(files.base);
  await page.click('.pc-tools [data-cmd="asm-fasten"]');
  await clickAt([12, 12, 6]);
  await page.waitForSelector('[data-fasten-dialog]');
  await page.click('.pc-dialog button[data-key="ok"]');
  await page.waitForFunction(() => window.partcraft.asm.instances.length === 5);
  await settled(); await page.waitForTimeout(250);
  let a = await asm();
  const screw = a.instances.find((i) => /ISO 4017/.test(i.name));
  ok(!!screw && /M8/.test(screw.name), 'Fasten placed ' + a.instances.slice(1).map((i) => i.name).join(', '));
  const before = await saveText();

  console.log('\n== 1. pick the head: reaches');
  ok(await page.isVisible(cardButton), 'the Assembly group has Socket reach');
  await page.click(cardButton);
  ok(await page.isVisible('[data-socket-reach]') && await page.getAttribute(cardButton, 'aria-pressed') === 'true', 'the card opens and the button shows as pressed');
  await clickAt([2, 18.9, 2]);
  await page.waitForSelector('[data-sreach-verdict]');
  const what = await page.textContent('[data-sreach-what]');
  ok(/ISO 4017 M8.*13 mm across the flats/.test(what), 'the screw head was picked: ' + what);
  let v = await verdict();
  ok(/^\s*Reaches, more than 100 mm clear at the tightest place, the wrench can swing 360°\./.test(v), v);
  let o = await overlay();
  ok(o && o.reaches === true && o.marked.length === 0 && o.axis[1] === 1 && o.children === 1, 'a green tool is drawn on the axis, nothing marked: ' + JSON.stringify(o));
  ok(/measure your own socket/.test(await page.textContent('[data-socket-reach]')) && /kept on this computer, not in the assembly/.test(await page.textContent('[data-socket-reach]')), 'the sizes are said to be an estimate, and where typed ones are kept');
  ok(await page.inputValue('[data-sreach-size="socketD"]') === '20.55' && await page.inputValue('[data-sreach-size="headD"]') === '41.1', 'the starting sizes for 13 mm: socket 20.55, wrench head 41.1');
  await look('socket-reach-1-free');

  console.log('\n== 2. a plate 3 mm beside the head: does not reach');
  const side = await insertAt(files.side, [11.5, 12, 0]);
  await page.waitForSelector('[data-sreach-verdict="no"]');
  v = await verdict();
  ok(/Does not reach: Side plate<1> is in the way beside the head/.test(v), v);
  o = await overlay();
  ok(o && o.reaches === false && o.marked.length === 1 && o.marked[0] === side && o.children === 3, 'the tool is red and the side plate is marked: ' + JSON.stringify(o));
  await look('socket-reach-2-blocked');
  await pc(() => window.partcraft.view.view('front')); await page.waitForTimeout(300);
  await shot('socket-reach-2-front');
  await pc(() => window.partcraft.view.view('iso')); await page.waitForTimeout(200);

  console.log('\n== 3. a smaller socket and wrench head');
  await size('socketD', 18);
  v = await verdict();
  ok(/Does not reach: Side plate<1> is in the way 100 mm above the head/.test(v), 'with only the socket at 18 the wrench head still meets the tall plate: ' + v);
  await size('headD', 18);
  v = await verdict();
  ok(/Reaches, 0\.5 mm clear at the tightest place \(by Side plate<1>\), the wrench can swing 192°\./.test(v), v);
  o = await overlay();
  ok(o && o.reaches === true && o.radius === 9, 'green again, drawn at the typed size');
  const stored = await pc(() => JSON.parse(localStorage.getItem('partcraft.settings')).socketReach);
  ok(stored.byAf['13'].socketD === 18 && stored.all.headD === 18, 'the typed sizes are in the app settings: ' + JSON.stringify(stored));
  await look('socket-reach-3-slim');
  await page.click('[data-sreach-reset]'); await page.waitForTimeout(200);
  ok(await page.inputValue('[data-sreach-size="socketD"]') === '20.55' && /Does not reach/.test(await verdict()), 'Back to the estimate forgets them');

  console.log('\n== 4. a roof 20 mm above the head');
  await page.click(`[data-tree] [data-inst="${side}"]`);
  await page.click('[data-props] button.is-danger'); await settled(); await page.waitForTimeout(200);
  await page.waitForSelector('[data-sreach-verdict="yes"]');
  ok(true, 'with the side plate removed it reaches again');
  await insertAt(files.roof, [0, 38.9, 0]);
  await page.waitForSelector('[data-sreach-verdict="no"]');
  v = await verdict();
  ok(/Does not reach: Roof<1> is in the way 20 mm above the head\./.test(v), v);
  await size('extL', 20);
  ok(/Roof<1> is in the way 20 mm above the head/.test(await verdict()), 'a shorter extension: still blocked at the same height');
  await page.click('[data-sreach-reset]'); await page.waitForTimeout(200);
  await look('socket-reach-4-roof');
  await page.keyboard.press('Escape');
  ok(!(await page.$('[data-socket-reach]')) && !(await overlay()) && await page.getAttribute(cardButton, 'aria-pressed') === 'false', 'Esc closes the card and takes the tool out of the view');

  console.log('\n== 5 and 7. all standard fasteners, the CSV, and nothing in the file');
  const fastened = path.join(TMP, 'fastened.partcraft-asm.json');
  fs.writeFileSync(fastened, before);
  await openAsm(fastened);
  const opened = await saveText();
  await page.click(cardButton);
  await page.click('[data-sreach-all]');
  await page.waitForSelector('[data-sreach-table]');
  const rows = await page.$$eval('[data-sreach-table] tbody tr', (l) => l.map((r) => [...r.cells].map((c) => c.textContent)));
  ok(rows.length === 2 && /ISO 4017/.test(rows[0].join()) !== /ISO 4017/.test(rows[1].join()) && /ISO 4032/.test(rows.join()), 'one line for the screw and one for the nut: ' + JSON.stringify(rows));
  const csvFile = await download(() => page.click('[data-sreach-csv]'));
  const csv = fs.readFileSync(csvFile, 'utf8').trim().split('\r\n');
  ok(csv.length === 3 && csv[0].startsWith('Fastener,Across flats (mm),Result') && rows.every((r, k) => csv[k + 1] === r.join(',')), 'Save CSV gives the same lines: ' + JSON.stringify(csv));
  const nutRow = rows.find((r) => /ISO 4032/.test(r[0]));
  await page.click(`[data-sreach-table] tbody tr:has-text("ISO 4032") [data-sreach-pick]`);
  await page.waitForSelector('[data-sreach-verdict]');
  o = await overlay();
  ok(nutRow && o && o.axis[1] === -1 && /past the nut/.test(await page.textContent('[data-socket-reach]')), 'a click on the nut\'s line shows it from below, and says how far the screw stands past: ' + JSON.stringify(o));
  await shot('socket-reach-5-all');
  ok(!(await pc(() => window.partcraft.asmDirty)), 'the assembly is not marked as changed');
  await page.click('[data-sreach-close]');
  const after = await saveText();
  ok(after === opened && !/socket/i.test(after), `the saved text is the same before and after (${after.length} characters)`);
  fs.writeFileSync(path.join(TMP, 'after.partcraft-asm.json'), after);
  await openAsm(path.join(TMP, 'after.partcraft-asm.json'));
  ok((await asm()).instances.length === 5 && await saveText() === opened, 'closed and opened again: nothing was added');

  console.log('\n== 6. a round boss on a part that is not a standard part');
  await openAsm(files.boss);
  await page.click(cardButton);
  await clickAt([2, 13, 2]);
  await page.waitForSelector('[data-sreach-verdict]');
  const text = await page.textContent('[data-socket-reach]');
  ok(/Knob<1>, the picked face: 12 mm across/.test(text) && /Size taken from a round face\./.test(text) && /Reaches/.test(await verdict()), 'checked from the boss, with the note: ' + (await page.textContent('[data-sreach-what]')));
  await shot('socket-reach-6-boss');
  await page.click('[data-sreach-close]');
  await page.click('.pc-tools [data-cmd="asm-close"]');
  await page.waitForTimeout(300);
  ok(!(await page.$('[data-socket-reach]')), 'no card is left');
  ok(!h.problems.filter((p) => !/Failed to load resource/.test(p)).length, 'no page errors: ' + h.problems.join(' | '));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const a = cliArgs();
  if (!process.argv.includes('--out')) a.out = path.join(REPO, 'tmp/mw121/shots');
  const h = await startHarness({ ...a, exact: false });
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
