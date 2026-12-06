#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-refbundle-1203c.mjs — FX.803 (s-2466), the part that was left: a NEW empty file references the road's alignment with the source's ground and
 * corridor brought along (nothing else opened); its Sample lines and section view give the same cut and fill at the same stations as the source file;
 * a changed source (elevation, then a wider corridor) saved and reloaded updates the sections; a missing source says so and keeps the last copy; save and
 * reopen keep the references. Real Chromium at https://getcadcraft.com/lab/civilcraft, source = fixtures/showcase/civilcraft-road-corridor.civilcraft.json.
 *   flock /var/lock/cmp-browser.lock timeout 280 node tools/civilcraft-test/browser-refbundle-1203c.mjs
 * Shots in tmp/shots/fx803/.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SHOTS = path.join(REPO, 'tmp/shots/fx803'); fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 500) : '')); } };
const T0 = Date.now();
const SRC = JSON.parse(fs.readFileSync(path.join(REPO, 'fixtures/showcase/civilcraft-road-corridor.civilcraft.json'), 'utf8'));
const NAME = 'civilcraft-road-corridor.civilcraft.json';
const text = (o) => JSON.stringify(o);
const RAISED = JSON.parse(text(SRC)); RAISED.alignments[0].pvis.forEach((q) => { q.z += 1; });   // the source's elevation changed (saved)
const WIDER = JSON.parse(text(RAISED)); { const c = WIDER.alignments[0].corridor; c.lane = 4.5; c.parts.L[0].w = 4.5; c.parts.R[0].w = 4.5; }   // …and its corridor wider
const OTHER = { ...JSON.parse(text(SRC)), alignments: [{ ...SRC.alignments[0], id: 'a9', name: 'Another road' }], points: [], surface: { ...SRC.surface } };   // a file that does not hold the alignment

const browser = await launch({ webgl: true });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-autofocus', 'off'); } catch { /* */ } });
  await ctx.addCookies(labCookie());
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/civilcraft', { waitUntil: 'networkidle' });
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(150); }
  await page.waitForFunction(() => window.civilcraft?.project);
  const E = (fn, arg) => page.evaluate(fn, arg);
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, n) });
  const open = async (txt, name) => {
    await E(async ([f, n]) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(f, n); }, [txt, name]);
    await page.waitForTimeout(700);
    if (await page.$('.nh-offer [data-k="no"]')) await page.click('.nh-offer [data-k="no"]');
  };
  const fresh = async () => { await E(() => { window.civilcraft.project.saved = window.civilcraft.project.version; return window.civilcraft.command('new'); }); await page.waitForTimeout(500); };
  const AL = () => E(() => JSON.parse(JSON.stringify(window.civilcraft.project.state.alignments[0] || null)));
  const steps = () => E(() => window.civilcraft.project.undoStack.length);
  /** The section view's readout at station index i of the first alignment: the text a person reads, plus the model's numbers. */
  const readout = async (i) => {
    const id = (await AL()).id;
    await E((a) => window.civilcraft.sections.show(true, a), id); await page.waitForSelector('[data-sections-panel]:not([hidden])', { state: 'visible' }).catch(() => {});
    await page.selectOption('[data-sec-sta]', String(i)); await page.waitForTimeout(250);
    return E((k) => { const c = window.civilcraft.sections.current(); return { text: document.querySelector('[data-sec-read]')?.textContent.replace(/\s+/g, ' ').trim(), sta: c.section.sta, cut: c.section.cut, fill: c.section.fill }; }, i);
  };
  const totals = () => E(() => { const p = window.civilcraft.project, s = p.sections(p.state.alignments[0]); return { n: s.sections.length, cut: s.totals.cut, fill: s.totals.fill, all: s.sections.map((q) => [q.sta, q.cut, q.fill]) }; });
  const near = (a, b, e = 1e-6) => Number.isFinite(a) && Math.abs(a - b) <= e;
  const same = (a, b) => a.n === b.n && a.all.every((q, i) => near(q[0], b.all[i][0], 1e-9) && near(q[1], b.all[i][1], 1e-6) && near(q[2], b.all[i][2], 1e-6));
  const give = async (obj, name = NAME) => page.setInputFiles('[data-co-file]', { name, mimeType: 'application/json', buffer: Buffer.from(typeof obj === 'string' ? obj : text(obj)) });

  console.log('\nThe source file itself: its own sections');
  await open(text(SRC), NAME);
  const sa = await totals();
  ok(sa.n === 77 && (await E(() => window.civilcraft.project.points.length)) === 4131, 'source opened: 4131 survey points, ' + sa.n + ' sections');
  const IDX = [20, 50];
  const ra = []; for (const i of IDX) ra.push(await readout(i));
  for (const r of ra) console.log(`       source  sta ${r.sta}: "${r.text}"`);
  console.log(`       source  totals: cut ${sa.cut.toFixed(2)} fill ${sa.fill.toFixed(2)}`);

  console.log('\nA NEW empty file references the alignment, ground and corridor brought along');
  await fresh();
  ok((await E(() => window.civilcraft.project.points.length)) === 0 && (await E(() => window.civilcraft.project.state.alignments.length)) === 0 && !(await E(() => window.civilcraft.project.eg().surface)), 'new empty file: no points, no alignment, no ground');
  await E(() => window.civilcraft.corridors.open()); await page.waitForSelector('[data-co-explorer]');
  ok(await page.locator('[data-co-bring-ground]').isChecked() && !(await page.locator('[data-co-bring-corridor]').isChecked()), 'the panel offers the ground (ticked) and the corridors (not ticked: own corridors on a referenced alignment stay the default workflow)');
  await page.check('[data-co-bring-corridor]');
  await shot('01-corridors-before.png');
  const s0 = await steps();
  await give(SRC); await page.waitForSelector('[data-co-source]', { timeout: 8000 }).catch(async () => { console.log('       panel: ' + (await page.locator('[data-co-body]').textContent()).slice(0, 600) + ' | problems ' + problems.join(' ; ')); });
  const al = await AL();
  ok(!!al && al.ref?.ground && al.ref?.corridor && al.ref.file === NAME && al.corridor?.on === true, 'referenced: ' + al?.name + ' with ground and corridor, from ' + al?.ref?.file);
  ok((await steps()) === s0 + 1, 'one undo step');
  ok((await E(() => window.civilcraft.project.points.length)) === 0 && (await E(() => window.civilcraft.project.extraList().length)) === 1, 'nothing opened: still no survey points; one ground surface held');
  const what = (await page.locator('[data-co-refwhat]').textContent()).replace(/\s+/g, ' ');
  ok(/Ground from civilcraft-road-corridor\.civilcraft\.json/.test(what) && /no ground of its own/.test(what) && /1 corridors|corridors on this alignment/.test(what), 'the panel says what is referenced and from which file', what);
  ok(/When the source file changes/.test(what) && /cannot be found or read/.test(what) && /stay as they were/.test(what), 'the panel says what happens when the source changes or is missing');
  await shot('02-corridors-referenced.png');
  const sb = await totals();
  ok(same(sa, sb), 'Sample lines in the new file: the same ' + sb.n + ' stations, cut and fill as the source file');
  console.log(`       new     totals: cut ${sb.cut.toFixed(2)} fill ${sb.fill.toFixed(2)}`);
  await E((i) => window.civilcraft.sampleLines.start(i), al.id); await page.waitForSelector('[data-sl-panel]');
  ok(/ground brought from/.test(await page.locator('[data-sl-cuts]').textContent()) && (await page.locator('[data-sl-noground]').count()) === 0, 'the Sample lines panel says the sections cut the brought ground and corridors, and has no "no ground" warning');
  await shot('03-sample-lines.png');
  await page.click('[data-sl-panel] [data-sl-close]');
  const rb = []; for (const i of IDX) rb.push(await readout(i));
  for (let k = 0; k < IDX.length; k++) { console.log(`       new     sta ${rb[k].sta}: "${rb[k].text}"`); ok(rb[k].text === ra[k].text && near(rb[k].cut, ra[k].cut) && near(rb[k].fill, ra[k].fill), 'section view at station ' + rb[k].sta + ': the same readout as the source file'); }
  await shot('04-section-view.png');
  await E(() => window.civilcraft.sections.show(false));

  console.log('\nSave and reopen the referencing file');
  const mine = await E(() => JSON.stringify(window.civilcraft.project.toJSON()));
  ok(JSON.parse(mine).version === 2 && JSON.parse(mine).surfaces?.length === 1 && JSON.parse(mine).points.length === 0, 'saved as file version 2 with the ground as a surface and no survey points');
  await open(mine, 'sections-only.civilcraft.json');
  const back = await AL();
  ok(back?.ref?.ground && back?.ref?.corridor && back.ref.file === NAME && (await E(() => window.civilcraft.project.extraList()[0]?.ref?.role)) === 'ground', 'reopened: the references are kept');
  ok(same(sa, await totals()), 'reopened: the same sections as the source');

  console.log('\nThe source changes (elevation raised 1 m), is saved, and the reference is refreshed');
  await open(text(RAISED), NAME);
  const sr = await totals(); const rr = await readout(IDX[0]);
  ok(!same(sa, sr), 'the source gives different sections after the change (fill/cut at ' + rr.sta + ': ' + rr.cut.toFixed(3) + ' / ' + rr.fill.toFixed(3) + ')');
  await open(mine, 'sections-only.civilcraft.json');
  ok(same(sa, await totals()), 'the referencing file still shows the OLD sections until it is refreshed');
  await E(() => window.civilcraft.corridors.open()); await page.waitForSelector('[data-co-reload]');
  const s1 = await steps();
  const fc = page.waitForEvent('filechooser'); await page.click('[data-co-reload]'); await (await fc).setFiles({ name: NAME, mimeType: 'application/json', buffer: Buffer.from(text(RAISED)) });
  await page.waitForSelector('[data-co-flash]'); await page.waitForTimeout(500);
  ok(/changed/.test(await page.locator('[data-co-flash]').textContent()) && (await steps()) === s1 + 1, 'Reload from the file: "it changed", one undo step: ' + (await page.locator('[data-co-flash]').textContent()));
  const sr2 = await totals(); const rr2 = await readout(IDX[0]);
  ok(same(sr, sr2) && rr2.text === rr.text, 'after Reload the sections equal the changed source at every station; readout at ' + rr2.sta + ': "' + rr2.text + '"');

  console.log('\nThe source corridor is made wider, saved, refreshed');
  await open(text(WIDER), NAME);
  const sw = await totals();
  ok(!same(sr, sw), 'the source gives different sections again');
  await open(mine, 'sections-only.civilcraft.json');
  await E(() => window.civilcraft.corridors.open()); await page.waitForSelector('[data-co-reload]');
  const fc2 = page.waitForEvent('filechooser'); await page.click('[data-co-reload]'); await (await fc2).setFiles({ name: NAME, mimeType: 'application/json', buffer: Buffer.from(text(WIDER)) });
  await page.waitForTimeout(800);
  ok(same(sw, await totals()), 'after Reload the sections follow the wider corridor (' + (await totals()).fill.toFixed(2) + ' fill)');

  console.log('\nA missing source says so and keeps the last copy');
  const before = await E(() => JSON.stringify([window.civilcraft.project.state.alignments, window.civilcraft.project.extraList(), window.civilcraft.project.undoStack.length]));
  const keep = await totals();
  let fc3 = page.waitForEvent('filechooser'); await page.click('[data-co-reload]'); await (await fc3).setFiles({ name: 'other.civilcraft.json', mimeType: 'application/json', buffer: Buffer.from(text(OTHER)) });
  await page.waitForTimeout(600);
  const msg1 = await page.locator('[data-co-flash]').textContent();
  ok(/is not in other\.civilcraft\.json/.test(msg1) && /Nothing changed/.test(msg1) && (await page.locator('[data-co-flash="error"]').count()) === 1, 'a file without the alignment: ' + msg1);
  fc3 = page.waitForEvent('filechooser'); await page.click('[data-co-reload]'); await (await fc3).setFiles({ name: 'broken.civilcraft.json', mimeType: 'application/json', buffer: Buffer.from('this is not a project') });
  await page.waitForTimeout(600);
  const msg2 = await page.locator('[data-co-flash]').textContent();
  ok(/could not be read/.test(msg2) && /Nothing changed/.test(msg2), 'a file that cannot be read: ' + msg2);
  ok((await E(() => JSON.stringify([window.civilcraft.project.state.alignments, window.civilcraft.project.extraList(), window.civilcraft.project.undoStack.length]))) === before && same(keep, await totals()), 'nothing changed: alignment, corridor, ground, undo steps and the sections are as they were');
  await shot('05-missing-source.png');
  await page.click('[data-co-close]');

  console.log('\nA plain reference (nothing ticked) still works, and a file with its own ground keeps it');
  await fresh();
  await E(() => window.civilcraft.corridors.open()); await page.waitForSelector('[data-co-explorer]');
  await page.uncheck('[data-co-bring-ground]'); await page.uncheck('[data-co-bring-corridor]').catch(() => {});
  await give(SRC); await page.waitForSelector('[data-co-source]');
  const pl = await AL();
  ok(pl && !pl.ref.ground && !pl.ref.corridor && !pl.corridor && !(await E(() => window.civilcraft.project.eg().surface)), 'nothing brought: only the alignment, no ground, no corridor');
  ok(/Ground: not brought/.test(await page.locator('[data-co-refwhat]').textContent()), 'the panel says so');
  await page.click('[data-co-close]');
  ok(problems.filter((x) => !/favicon|Failed to load resource/.test(x)).length === 0, 'no console errors', problems.slice(0, 4));
} finally { await browser.close(); }
console.log(`\nbrowser-refbundle-1203c: ${pass} passed, ${fail} failed (${((Date.now() - T0) / 1000).toFixed(1)} s)`); process.exit(fail ? 1 : 0);
