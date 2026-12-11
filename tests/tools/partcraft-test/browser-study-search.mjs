#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-study-search.mjs — 0.14 MW.403 (Search for the best, design study) in PartCraft at /lab, headless Chromium, the mesh kernel.
 * A plate w × h × t (parameters w 20..60, h 20..60, t 2..10, start 40, 40, 6): lowest mass with volume at least 6,000 mm³, 40 builds,
 * rows one by one, the chart, What mattered, the same rows again, Stop after five, Apply and Undo, a start that breaks the limit,
 * Grid still works and an older record opens, Save and open again; a cantilever with a load: lowest stress, stopped by the person.
 *   flock /var/lock/cadcraft-browser.lock timeout 900 node tools/partcraft-test/browser-study-search.mjs [--state f] [--out dir]
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';
import { cantileverPart, helpers } from './browser-simulation.mjs';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEV = path.join(path.resolve(HERE, '../..'), 'public_html/assets/apps/partcraft/dev/');

async function plate() {
  const S = await import(DEV + 'sketch.js'), P = await import(DEV + 'part.js');
  const part = P.newPart('Plate'), sk = S.newSketch();
  const rect = S.addRect(sk, [0, 0], [40, 40]);
  S.addConstraint(sk, 'fix', [sk.entities.find((e) => e.id === rect.lines[0]).p1]);
  const kw = S.addConstraint(sk, 'hdistance', [rect.lines[0]], 40), kh = S.addConstraint(sk, 'vdistance', [rect.lines[1]], 40);
  const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
  const ex = P.addFeature(part, 'extrude', { sketch: s1.id, op: 'add', end: 'blind', depth: 6 });
  part.params = { vars: [{ name: 'w', expr: '40' }, { name: 'h', expr: '40' }, { name: 't', expr: '6' }],
    links: [{ target: `${s1.id}.${kw.id}`, expr: 'w' }, { target: `${s1.id}.${kh.id}`, expr: 'h' }, { target: `${ex.id}.depth`, expr: 't' }] };
  return { part, P };
}

// a 429 on some other request (the site's rate limit while other checks run) is not this feature
const noise = (p) => p.filter((x) => !/status of 429/.test(x));

export async function run(h) {
  const { page, ok, pc, built, shot } = h;
  const { choose, setNum } = helpers(h);
  const { part, P } = await plate();
  const text = P.toJSON(part);
  const open = async (t) => { await pc((x) => window.partcraft.openText(x, 'Plate.partcraft.json'), t); await built(); };
  const vars = () => pc(() => window.partcraft.part.params.vars.map((v) => v.name + '=' + v.expr).join(','));
  const rows = () => page.$$eval('[data-sim-dz-row]', (r) => r.map((x) => ({ id: x.dataset.simDzRow, why: x.dataset.simDzWhy, cells: [...x.querySelectorAll('td')].map((c) => c.textContent) })));
  const finished = () => page.waitForSelector('[data-sim-dz-stopped]', { timeout: 300000 });
  const run1 = async () => { await page.click('[data-sim-dz-run]'); await page.waitForSelector('[data-sim-dz-stopped]', { state: 'detached', timeout: 20000 }); };
  const saved = () => pc(() => JSON.stringify(window.partcraft.part.studies.design));

  console.log('\n== search: plate, lowest mass, volume at least 6,000');
  await open(text);
  await choose('simulation');
  await page.click('[data-sim-new]');
  await page.waitForFunction(() => !!window.partcraft.part.studies?.simulation);
  await page.selectOption('[data-sim-material]', 'steel');
  await page.selectOption('[data-sim-dz-source]', 'parameters');
  await page.waitForSelector('[data-sim-dz-mode]');
  await page.selectOption('[data-sim-dz-mode]', 'search');
  await page.waitForSelector('[data-sim-dz-goal]');
  ok((await page.$$('[data-sim-dz-param]')).length === 3, 'a search starts with all three parameters');
  const range = { 0: [20, 60], 1: [20, 60], 2: [2, 10] };
  for (const i of [0, 1, 2]) { await setNum(`[data-sim-dz-from="${i}"]`, range[i][0]); await setNum(`[data-sim-dz-to="${i}"]`, range[i][1]); }
  ok((await page.$$eval('[data-sim-dz-start]', (e) => e.map((x) => x.value))).join() === '40,40,6', 'the start fields show the part\'s values 40, 40, 6');
  await page.selectOption('[data-sim-dz-dir="volume"]', 'max');
  await setNum('[data-sim-dz-limit="volume"]', 6000);
  await setNum('[data-sim-dz-max-builds]', 40);
  ok((await page.textContent('[data-sim-dz-run]')).includes('40'), 'the Search button says up to 40 builds: ' + await page.textContent('[data-sim-dz-run]'));
  ok((await page.textContent('[data-sim-dz-goal-note]')).includes('one goal') && (await page.textContent('[data-sim-dz-search-note]')).includes('nearby'), 'the window says the search uses one goal and finds a nearby better variant');
  const before = await vars();
  await run1();
  const seen = new Set();
  for (let i = 0; i < 4000; i++) { seen.add(await page.$$eval('[data-sim-dz-row]', (r) => r.length)); if (await page.$('[data-sim-dz-stopped]')) break; await page.waitForTimeout(40); }
  await finished();
  const r1 = await rows();
  ok(seen.size >= 4 && r1.length > 8 && r1.length <= 40, `rows appear one by one (${seen.size} different counts seen on the way), ${r1.length} builds in the end`);
  ok(r1[0].why === 'start' && r1[0].cells[1] === 'w=40, h=40, t=6', 'the first row is the start: ' + r1[0].cells[1]);
  const th = await page.$$eval('[data-sim-dz-table] thead th', (e) => e.map((x) => x.textContent));
  const col = (name) => th.findIndex((x) => x.startsWith(name));
  const mass = r1.map((r) => Number(r.cells[col('Mass')])), vol = r1.map((r) => Number(r.cells[col('Volume')]));
  const best = await page.$eval('[data-sim-dz-best]', (e) => e.dataset.simDzBest);
  const bi = r1.findIndex((r) => r.id === best);
  ok(bi > 0 && mass[bi] < mass[0] && vol[bi] >= 6000 && vol[bi] < 6000 * 1.03, `the best (${r1[bi] && r1[bi].cells[1]}) has volume ${vol[bi]} just over 6000 and mass ${mass[bi]} kg under the start's ${mass[0]}`);
  ok(r1.every((r, i) => i === 0 || r.why !== 'start') && r1.some((r) => r.why === 'move') && r1.some((r) => r.why === 'shrink'), 'rows say start / try / move / shrink');
  ok(await page.$$eval('[data-sim-dz-trail] svg circle', (c) => c.length) === r1.length && (await page.$$eval('[data-sim-dz-trail-table] tbody tr', (c) => c.length)) === r1.length, 'the line chart has a dot per build and a text table of the same numbers behind it');
  const bestMass = r1.slice(0, bi + 1).map((r) => Number(r.cells[col('Mass')]));
  ok(Math.min(...mass.filter((m, i) => vol[i] >= 6000)) === mass[bi] && bestMass.length > 1, 'the best is the lightest build that holds the limit');
  const mat = await page.$$eval('[data-sim-dz-matter-row]', (e) => e.map((x) => [x.dataset.simDzMatterRow, x.dataset.rate, x.dataset.share]));
  ok(mat.map((m) => m[0]).sort().join() === 'h,t,w' && mat.every((m) => m[1] !== '' && Number.isFinite(Number(m[1])) && Number(m[2]) >= 0), 'What mattered lists w, h, t with a number each: ' + JSON.stringify(mat));
  ok((await page.$eval('[data-sim-dz-held]', (e) => e.dataset.simDzHeld)) === 'volume' && (await page.textContent('[data-sim-dz-held]')).includes('volume'), 'the volume limit is listed as holding the result back: ' + await page.textContent('[data-sim-dz-held]'));
  ok((await vars()) === before, 'the part is not changed by the search');
  await shot('search-plate');
  const tbl = await page.$eval('[data-sim-dz-table]', (e) => e.innerText);

  console.log('\n== search again: the same rows');
  await run1(); await finished();
  const r2 = await rows();
  ok(JSON.stringify(r2) === JSON.stringify(r1) && (await page.$eval('[data-sim-dz-table]', (e) => e.innerText)) === tbl, 'the same rows in the same order, the same numbers');

  console.log('\n== save, open again');
  const dz = await saved();
  const json = await pc(() => window.partcraft.host.P.toJSON(window.partcraft.part));
  await open(json); await choose('simulation');
  await page.waitForSelector('[data-sim-dz-mode]');
  ok((await page.inputValue('[data-sim-dz-mode]')) === 'search' && (await page.inputValue('[data-sim-dz-goal]')) === 'mass' && (await page.inputValue('[data-sim-dz-max-builds]')) === '40' && (await page.inputValue('[data-sim-dz-limit="volume"]')) === '6000' && (await page.inputValue('[data-sim-dz-dir="volume"]')) === 'max', 'the search study is kept with the part (method, goal, builds, limit and its direction)');
  ok((await saved()) === dz, 'the saved record is unchanged after opening');

  console.log('\n== stop after five builds, Apply, Undo');
  await run1();
  await page.waitForFunction(() => { if (document.querySelectorAll('[data-sim-dz-row]').length >= 5) { document.querySelector('[data-sim-dz-stop]').click(); return true; } return false; }, null, { polling: 'raf', timeout: 120000 });
  await finished();
  const r3 = await rows();
  ok(r3.length >= 5 && r3.length <= 7, `Stop keeps the rows so far (${r3.length}); the status line says so: ` + await page.textContent('[data-sim-dz-stopped]'));
  ok(JSON.stringify(r3.map((r) => r.cells.slice(0, -3))) === JSON.stringify(r1.slice(0, r3.length).map((r) => r.cells.slice(0, -3))), 'the kept rows are the first rows of the full run (same builds, same numbers)');
  const before2 = await vars();
  await page.click('[data-sim-dz-use]');
  await page.waitForFunction((b) => window.partcraft.part.params.vars.map((v) => v.name + '=' + v.expr).join(',') !== b, before2);
  await built();
  const after = await vars();
  const vNow = await pc(() => window.partcraft.regen.stats.volume);
  ok(after !== before2 && vNow >= 6000, `Apply sets the parameters (${after}) and the part rebuilds (volume ${vNow.toFixed(0)})`);
  await page.keyboard.press('Control+z');
  await page.waitForFunction((b) => window.partcraft.part.params.vars.map((v) => v.name + '=' + v.expr).join(',') === b, before2);
  ok(true, 'Ctrl+Z puts w, h, t back: ' + before2);

  console.log('\n== a start that breaks the limit');
  await choose('simulation');
  await setNum('[data-sim-dz-start="0"]', 20); await setNum('[data-sim-dz-start="1"]', 20); await setNum('[data-sim-dz-start="2"]', 2);
  await run1(); await finished();
  const r4 = await rows();
  ok(!!(await page.$('[data-sim-dz-note="start-breaks"]')) && (await page.textContent('[data-sim-dz-note="start-breaks"]')).includes('first looked for a variant that holds the limits'), 'the window says it first looked for a variant that holds the limits');
  ok(!!(await page.$('[data-sim-dz-note="restored"]')), 'and that it found one');
  const b4 = await page.$eval('[data-sim-dz-best]', (e) => e.dataset.simDzBest), i4 = r4.findIndex((r) => r.id === b4);
  ok(i4 > 0 && Number(r4[i4].cells[col('Volume')]) >= 6000 && Number(r4[0].cells[col('Volume')]) < 6000, `start volume ${r4[0].cells[col('Volume')]}, the best holds the limit (${r4[i4] && r4[i4].cells[col('Volume')]})`);

  console.log('\n== Grid still runs; an older record opens');
  await page.selectOption('[data-sim-dz-mode]', 'grid');
  await page.waitForSelector('[data-sim-dz-steps="0"]');
  ok(!(await page.$('[data-sim-dz-goal]')) && !(await page.$('[data-sim-dz-dir="volume"]')), 'Grid shows no search fields');
  await page.click('[data-sim-dz-remove="2"]'); await page.click('[data-sim-dz-remove="1"]');
  await setNum('[data-sim-dz-steps="0"]', 2);
  ok((await page.textContent('[data-sim-dz-run]')).includes('2'), 'Grid: the Run button says 2 variants');
  await page.click('[data-sim-dz-run]');
  await page.waitForSelector('[data-sim-dz-table] tbody tr:nth-child(2)', { timeout: 120000 });
  ok((await rows()).length === 2 && !(await page.$('[data-sim-dz-trail]')), 'Grid: two rows and the trade-off table, no search chart');
  const old = JSON.parse(text);
  old.studies = { simulation: JSON.parse(await pc(() => JSON.stringify(window.partcraft.part.studies.simulation))), design: { v: 1, title: '', source: { kind: 'parameters', params: [{ name: 't', from: 2, to: 6, steps: 3 }], mode: 'random', count: 4 }, metrics: [{ key: 'mass', goal: 'min' }, { key: 'maxDisp', goal: 'min' }], picked: null } };
  await open(JSON.stringify(old)); await choose('simulation');
  await page.waitForSelector('[data-sim-dz-mode]');
  ok((await page.inputValue('[data-sim-dz-mode]')) === 'random' && (await page.inputValue('[data-sim-dz-count]')) === '4' && (await page.textContent('[data-sim-dz-run]')).includes('4'), 'a Random study made before opens as it was (4 variants)');

  ok(noise(h.problems).length === 0, 'plate: no console errors' + (noise(h.problems).length ? ':\n    ' + noise(h.problems).join('\n    ') : ''));

  console.log('\n== a goal that needs a solve: lowest stress on a cantilever, stopped by the person');
  const cant = await cantileverPart();
  const ex = cant.features.find((f) => f.type === 'extrude');
  cant.params = { vars: [{ name: 'd', expr: '10' }], links: [{ target: `${ex.id}.depth`, expr: 'd' }] };
  await open(P.toJSON(cant)); await choose('simulation');
  await page.click('[data-sim-new]');
  await page.waitForFunction(() => !!window.partcraft.part.studies?.simulation);
  await page.selectOption('[data-sim-material]', 'steel'); await setNum('[data-sim-size]', 5);
  const { facePoint, viewAs } = helpers(h);
  await viewAs('left'); await h.tool('simulation-fixed');
  const left = await facePoint([-1, 0, 0]); await page.mouse.click(left.x, left.y);
  await page.waitForFunction(() => window.partcraft.part.studies.simulation.constraints[0]?.faces.length === 1); await page.keyboard.press('Escape');
  await viewAs('right'); await h.tool('simulation-force');
  const right = await facePoint([1, 0, 0]); await page.mouse.click(right.x, right.y);
  await page.waitForFunction(() => window.partcraft.part.studies.simulation.loads[0]?.faces.length === 1); await page.keyboard.press('Escape');
  await page.selectOption('[data-sim-dir]', '-y'); await setNum('[data-sim-force]', 100);
  await page.waitForFunction(() => window.partcraft.part.studies.simulation.loads[0].total === 100);
  await page.selectOption('[data-sim-dz-source]', 'parameters');
  await page.selectOption('[data-sim-dz-mode]', 'search');
  await page.waitForSelector('[data-sim-dz-goal]');
  await setNum('[data-sim-dz-from="0"]', 10); await setNum('[data-sim-dz-to="0"]', 40);
  await page.selectOption('[data-sim-dz-goal]', 'maxVm');
  await setNum('[data-sim-dz-max-builds]', 12);
  await run1();
  let stopOn = false;
  await page.waitForFunction(() => { if (document.querySelectorAll('[data-sim-dz-row]').length >= 2) { window.__stopOn = !document.querySelector('[data-sim-dz-stop]').disabled; document.querySelector('[data-sim-dz-stop]').click(); return true; } return false; }, null, { polling: 'raf', timeout: 240000 });
  stopOn = await pc(() => window.__stopOn); await finished();
  ok(stopOn, 'while it runs, Stop is on');
  const r5 = await rows();
  ok(r5.length >= 2 && r5.length <= 4 && r5[0].cells.some((c) => /^\d/.test(c)), `a stress search ran one build at a time and was stopped (${r5.length} rows: ${r5.map((r) => r.cells.slice(1, 4).join(' | ')).join(' ; ')})`);
  await shot('search-stress');
  ok(noise(h.problems).length === 0, 'stress: no console errors' + (noise(h.problems).length ? ':\n    ' + noise(h.problems).join('\n    ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const h = await startHarness({ ...cliArgs(), exact: false });
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
