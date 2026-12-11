#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-generative.mjs — the Generative workspace in headless Chromium: a 60 × 20 × 4 plate set up by clicks (New
 * study, element size, one target volume, Fixed on one end, Force on the other, a preserve region), generated in the
 * compute worker to completion; the outcomes table (mass = volume × density), a preview overlay with the part hidden,
 * STL downloaded and read back (closed, the stated triangle count), the outcome as a new part file opened through
 * the exact kernel as an imported solid of the same volume; Stop; one toolbar row; no console errors.
 *   PC_FRAMES_ONLY=1 PC_EXACT=0 runs only the MW.509 frame-generator cases (Engineer, mesh kernel as shipped).
 *   node tools/partcraft-test/browser-generative.mjs [--state /tmp/claude-0/pc-browser-state.json] [--out dir]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cantileverPart, helpers } from './browser-simulation.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');

export async function run(h) {
  const { page, ok, pc, built, tool, shot } = h;
  const { facePoint, viewAs, rows, choose, setNum } = helpers(h);

  console.log('\n== generative: a plate set up by clicks');
  await pc(() => window.partcraft.exactReady());
  await pc((t) => window.partcraft.openText(t, 'Plate.partcraft.json'), JSON.stringify(await cantileverPart(60, 20, 4)));
  await built();
  await choose('generative');
  ok((await rows()) === 1, 'Generative: the toolbar is one row at 1440 px');
  await page.click('[data-gen-new]');
  await page.waitForFunction(() => !!window.partcraft.part.studies?.generative);
  await setNum('[data-gen-size]', 2);
  await page.click('[data-gen-vol="0.2"]');
  await page.click('[data-gen-vol="0.4"]');
  await page.waitForFunction(() => { const s = window.partcraft.part.studies.generative; return s.h === 2 && s.volfracs.join() === '0.3'; });
  const est = Number(await page.getAttribute('[data-gen-estimate]', 'data-gen-estimate'));
  ok(est === 600, `element size 2 mm and one target volume (30 %) from the panel; ${est} cubes`);
  await viewAs('left');
  await tool('generative-fixed');
  const left = await facePoint([-1, 0, 0]);
  await page.mouse.click(left.x, left.y);
  await page.waitForFunction(() => window.partcraft.part.studies.generative.constraints[0]?.faces.length === 1);
  await page.keyboard.press('Escape');
  await viewAs('right');
  await tool('generative-force');
  const right = await facePoint([1, 0, 0]);
  await page.mouse.click(right.x, right.y);
  await page.waitForFunction(() => window.partcraft.part.studies.generative.loads[0]?.faces.length === 1);
  await page.keyboard.press('Escape');
  await page.selectOption('[data-sim-dir]', '-y');
  await page.waitForFunction(() => Array.isArray(window.partcraft.part.studies.generative.loads[0].dir));
  // a preserve region on the top face, 2 mm deep
  await viewAs('top');
  await tool('generative-preserve');
  const top = await facePoint([0, 1, 0]);
  await page.mouse.click(top.x, top.y);
  await page.waitForFunction(() => window.partcraft.part.studies.generative.preserve[0]?.faces.length === 1);
  await page.keyboard.press('Escape');
  const st = await pc(() => window.partcraft.part.studies.generative);
  ok(st.constraints[0].type === 'fixed' && st.loads[0].type === 'force' && st.preserve[0].t === 2, 'Fixed, Force and Preserve by toolbar + clicks on faces');
  const tint = await pc(() => { let n = 0; window.partcraft.view.overlays.get('generative-markers')?.traverse((o) => { if (o.isMesh && o.material.opacity === 0.35) n++; }); return n; });
  ok(tint === 1, 'the preserve region is tinted in the view');
  await viewAs('iso');
  await shot('gen-setup');

  console.log('\n== generative: generate, outcomes, downloads');
  await tool('generative-generate');
  await page.waitForSelector('[data-gen-progress]');
  await page.waitForSelector('[data-gen-row="0"]', { timeout: 240000 });
  const row = await page.evaluate(() => { const r = document.querySelector('[data-gen-row="0"]'); return { cells: [...r.querySelectorAll('td')].map((td) => td.textContent), mass: Number(r.querySelector('[data-gen-mass]').dataset.genMass) }; });
  ok(row.cells[0] === '30 %' && row.cells[1] === 'Aluminum 6061-T6' && row.mass > 0, `one outcome: ${row.cells.join(' | ')}`);
  ok(Math.abs(row.mass / (0.3 * 4800 * 2700e-9) - 1) < 0.08, `its mass ${(row.mass * 1000).toFixed(2)} g is about 30 % of the plate's (${(4800 * 2700e-6 * 0.3).toFixed(2)} g; preserved and fixed regions included)`);
  await page.click('[data-gen-row="0"] button');
  await page.waitForFunction(() => !!window.partcraft.view.overlays.get('generative-outcome') && !window.partcraft.view.partVisible);
  ok(true, 'choosing it previews the outcome as an overlay with the part hidden');
  await shot('gen-outcome');
  await page.click('[data-gen-show-part]');
  await page.waitForFunction(() => window.partcraft.view.partVisible);
  ok(true, '"Show the part through it" shows the part again');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-gen-stl]')]);
  fs.mkdirSync(path.join(REPO, 'tmp/partcraft-sim'), { recursive: true });
  const file = path.join(REPO, 'tmp/partcraft-sim', dl.suggestedFilename());
  await dl.saveAs(file);
  const buf = fs.readFileSync(file), nt = buf.readUInt32LE(80);
  // closed: every edge twice (vertices welded by position)
  const key = (o) => [0, 1, 2].map((k) => buf.readFloatLE(o + 4 * k).toFixed(5)).join(',');
  const edges = new Map();
  for (let t = 0; t < nt; t++) { const o = 84 + 50 * t + 12, v = [key(o), key(o + 12), key(o + 24)]; for (let k = 0; k < 3; k++) { const e = [v[k], v[(k + 1) % 3]].sort().join('|'); edges.set(e, (edges.get(e) || 0) + 1); } }
  ok(buf.length === 84 + 50 * nt && nt > 100 && [...edges.values()].every((c) => c === 2), `STL downloaded (${dl.suggestedFilename()}): ${nt} triangles, closed`);
  const [dp] = await Promise.all([page.waitForEvent('download'), page.click('[data-gen-part]')]);
  const pfile = path.join(REPO, 'tmp/partcraft-sim', dp.suggestedFilename());
  await dp.saveAs(pfile);
  const meshVol = await pc(() => { const o = window.partcraft.view.overlays.get('generative-outcome'); const P = o.geometry.attributes.position.array, I = o.geometry.index.array; let v = 0; for (let t = 0; t < I.length; t += 3) { const a = 3 * I[t], b = 3 * I[t + 1], c = 3 * I[t + 2]; v += P[a] * (P[b + 1] * P[c + 2] - P[b + 2] * P[c + 1]) - P[a + 1] * (P[b] * P[c + 2] - P[b + 2] * P[c]) + P[a + 2] * (P[b] * P[c + 1] - P[b + 1] * P[c]); } return v / 6; });
  ok(dp.suggestedFilename().endsWith('.partcraft.json') && /"type": "import"/.test(fs.readFileSync(pfile, 'utf8')), 'New part file downloaded: a part whose one feature imports the outcome');
  ok(await page.isDisabled('[data-gen-add-part]'), 'Add to this part is off for a part design space (the outcome lies inside the part), with the reason in its title');

  console.log('\n== generative: stop, the part file opened');
  await page.click('[data-gen-vol="0.2"]');
  await page.waitForFunction(() => window.partcraft.part.studies.generative.volfracs.length === 2);
  await page.click('[data-gen-generate]');
  await page.waitForSelector('[data-gen-progress]');
  await page.click('[data-gen-stop]');
  await page.waitForFunction(() => /Stopped/.test(document.querySelector('[data-status]').textContent));
  ok(!(await page.isDisabled('[data-gen-generate]')), 'Stop ends a running generation; Generate is available again');
  const back = await pc(() => window.partcraft.host.P.readPart(window.partcraft.host.P.toJSON(window.partcraft.part)).studies.generative);
  ok(back.preserve.length === 1 && back.volfracs.join() === '0.2,0.3', 'the generative study is saved in the part file and reads back');
  await choose('design');
  ok(await pc(() => window.partcraft.view.partVisible && !window.partcraft.view.overlays.size), 'back in Design: the part, no overlays');
  await pc((t) => window.partcraft.openText(t, 'Outcome.partcraft.json'), fs.readFileSync(pfile, 'utf8'));
  await built();
  const r = await pc(() => ({ ok: [...window.partcraft.regen.results.values()].every((x) => x.status === 'ok'), v: window.partcraft.regen.stats?.volume, bodies: window.partcraft.regen.stats?.bodies }));
  ok(r.ok && r.bodies === 1 && Math.abs(r.v / meshVol - 1) < 2e-3, `the part file opens: the outcome as one imported (faceted) solid through OpenCascade, ${r.v?.toFixed(1)} mm³ = the surface's ${meshVol.toFixed(1)}`);
  await shot('gen-imported');
  ok(h.problems.length === 0, 'generative: no console errors' + (h.problems.length ? ':\n    ' + h.problems.join('\n    ') : ''));
}

/** MW.509: the five frame generators in the Engineer workspace (list, Space frame defaults and its sheet, a changed module, a repeat, the vault refusal, the other four, STL). */
export async function runFrames(h) {
  const { page, ok, pc, built, shot } = h;
  console.log('\n== Engineer: frame generators (MW.509)');
  await pc((t) => window.partcraft.openText(t, 'Empty.partcraft.json'), JSON.stringify({ format: 'partcraft', version: 2, name: 'Frames', units: 'mm', resolution: 64, seq: 1, rollback: null, features: [] }));
  await built();
  await page.selectOption('[data-workspace]', 'engineer');
  await page.waitForTimeout(800);
  const untilState = (want, ms = 120000) => page.waitForFunction((w) => document.querySelector('[data-gen-state]')?.dataset.genState === w, want, { timeout: ms });
  const options = await page.$$eval('#pc-eng-pick option', (o) => o.map((x) => x.value));
  const ids = ['ribbed-vault', 'space-frame', 'radial-ribs', 'surface-lattice', 'tiered-frame'];
  ok(ids.every((i) => options.includes(i)), 'the list shows the five frame generators (' + options.join(', ') + ')');
  const last = () => pc(() => { const f = window.partcraft.part.features.at(-1); return { type: f.type, id: f.gen && f.gen.id, inputs: f.gen && f.gen.inputs, inp: f.inputs, sheet: f.sheet, problems: f.problems, error: f.error, tris: f.mesh && (f.mesh.indices ? f.mesh.indices.length / 3 : 0) }; });
  const sv = (f, k) => (f.sheet.find((r) => r.name === k) || {}).value;
  await page.selectOption('#pc-eng-pick', 'space-frame');
  let t0 = Date.now();
  await page.click('[data-eng-new]');
  await untilState('fresh');
  await built();
  const a = await last();
  ok(a.type === 'generated' && sv(a, 'bars') > 0 && sv(a, 'joints') > 0 && sv(a, 'total_length') > 0 && sv(a, 'weight') > 0, `Space frame with defaults: sheet bars ${sv(a, 'bars')}, joints ${sv(a, 'joints')}, length ${sv(a, 'total_length')?.toFixed(1)} mm, weight ${sv(a, 'weight')?.toFixed(4)} kg (${Date.now() - t0} ms)`);
  ok(sv(a, 'watertight') === true, 'the body is one closed solid');
  await shot('frame-space');
  // the form's rows are a label and an input; tag the input that follows the label text so it can be filled
  const tag = (text, mark) => page.evaluate(([tx, m]) => {
    const l = [...document.querySelectorAll('*')].find((e) => e.children.length === 0 && e.textContent.trim().startsWith(tx));
    let n = l, i = null;
    while (n && !i) { i = n.querySelector && n.querySelector('input'); n = n.parentElement; if (n && n.querySelectorAll('input').length > 1 && !i) break; }
    if (!i && l) { let s = l.nextElementSibling; i = s && (s.matches('input') ? s : s.querySelector('input')); }
    document.querySelectorAll('[data-mw-in="' + m + '"]').forEach((x) => x.removeAttribute('data-mw-in'));
    if (i) i.setAttribute('data-mw-in', m);
    return !!i;
  }, [text, mark]);
  ok(await tag('Module (grid spacing)', 'module'), 'the module input is in the panel');
  const setIn = async (mark, v, text) => { await tag(text, mark); const i = page.locator('[data-mw-in="' + mark + '"]'); await i.fill(String(v)); await i.press('Enter'); };
  const setModule = (v) => setIn('module', v, 'Module (grid spacing)');
  await setModule(40);
  await page.waitForFunction((n) => { const f = window.partcraft.part.features.at(-1); const r = f.sheet && f.sheet.find((x) => x.name === 'bars'); return r && r.value !== n; }, sv(a, 'bars'), { timeout: 120000 });
  await untilState('fresh');
  const b = await last();
  ok(sv(b, 'bars') !== sv(a, 'bars'), `module 40: the body is made again, bars ${sv(a, 'bars')} -> ${sv(b, 'bars')}`);
  await setModule(30);
  await page.waitForFunction((n) => { const f = window.partcraft.part.features.at(-1); const r = f.sheet && f.sheet.find((x) => x.name === 'bars'); return r && r.value === n; }, sv(a, 'bars'), { timeout: 120000 });
  await untilState('fresh');
  const c = await last();
  ok(sv(c, 'bars') === sv(a, 'bars') && sv(c, 'volume') === sv(a, 'volume'), `the same inputs again: the same bars ${sv(c, 'bars')}, volume ${sv(c, 'volume')?.toFixed(3)}`);
  // the vault: a rise over half the span is refused with the reason
  await page.selectOption('#pc-eng-pick', 'ribbed-vault');
  await page.click('[data-eng-new]');
  await untilState('fresh');
  const v = await last();
  ok(sv(v, 'bars') > 0, 'Ribbed vault with defaults: bars ' + sv(v, 'bars'));
  await setIn('rise', 150, 'Rise');   // span 120: over half
  await page.waitForFunction(() => /half the span/.test(document.body.textContent), null, { timeout: 60000 });
  ok(true, 'a rise of 150 on a span of 120 is refused: ' + (await page.evaluate(() => (document.body.textContent.match(/the rise is more than half the span[^.]*/) || [''])[0])));
  await shot('frame-vault-refused');
  // the other four with defaults, then STL of the last
  for (const id of ['radial-ribs', 'surface-lattice', 'tiered-frame']) {
    await page.selectOption('#pc-eng-pick', id);
    t0 = Date.now();
    await page.click('[data-eng-new]');
    await untilState('fresh');
    await built();
    const x = await last();
    ok(x.id === id && sv(x, 'bars') > 0 && sv(x, 'watertight') === true && Date.now() - t0 < 60000, `${id}: bars ${sv(x, 'bars')}, joints ${sv(x, 'joints')}, ${Date.now() - t0} ms, closed`);
    await shot('frame-' + id);
  }
  await page.selectOption('[data-workspace]', 'design');
  await page.waitForTimeout(600);
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }).catch(async (e) => { throw e; }), (async () => { await page.click('[data-export-menu] > summary'); await page.click('[data-export-menu] [data-cmd="export-stl"]'); })()]);
  const buf = fs.readFileSync(await dl.path());
  const tris = buf.length >= 84 && buf.length === 84 + 50 * buf.readUInt32LE(80) ? buf.readUInt32LE(80) : (buf.toString('utf8').match(/facet normal/g) || []).length;
  ok(tris > 100, `STL export of the last frame (${dl.suggestedFilename()}): ${tris} triangles, ${buf.length} bytes`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const h = await startHarness(cliArgs());
  try { if (process.env.PC_FRAMES_ONLY) await runFrames(h); else { await run(h); await runFrames(h); } } catch (err) { await h.failed(err); }
  await h.finish();
}
