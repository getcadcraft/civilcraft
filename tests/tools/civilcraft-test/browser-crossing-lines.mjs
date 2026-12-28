#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-crossing-lines.mjs — MW.1224 on the real page (/lab/civilcraft): Volume between surfaces, Keep crossing lines: the 3D lines where two surfaces meet, kept
 * as feature lines with the surfaces' elevations; one undo step, a closed ring, no crossing, grid cells, a terrain as a surface, the DXF read back. Run as root:
 *   tools/gpu-remote/run.sh --session <name> --lab --timeout 600 -- tools/civilcraft-test/browser-crossing-lines.mjs
 * Shots in tmp/shots/mw-1224/.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';
const SHOTS = path.join(REPO, 'tmp/shots/mw-1224'); fs.mkdirSync(SHOTS, { recursive: true });
const T0 = Date.now();
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 600) : '')); } };
const plane = (x, y) => 100 + 0.02 * x + 0.01 * y;
const pts = []; { let n = 1; for (let x = 0; x <= 80; x += 10) for (let y = 0; y <= 80; y += 10) pts.push([String(n++), x, y, plane(x, y), 'G']); }
const sq = (id, name, x, y) => ({ id, name, z: plane(x + 10, y + 10), cut: 2, fill: 2, pts: [{ x, y }, { x: x + 20, y }, { x: x + 20, y: y + 20 }, { x, y: y + 20 }] });
const line = (id, x) => ({ id, name: 'Top ' + id, closed: false, use: 'off', pts: [5, 25, 45, 75].map((y) => ({ x, y, z: plane(x, y) + 0.05 * (x - 43) })) });
const proj = JSON.stringify({ format: 'civilcraft-project', version: 1, name: 'mw1224', units: 'ft', points: pts, seq: 900, alignments: [], parcels: [],
  pads: [sq('p1', 'Pad A', 10, 10), sq('p2', 'Pad B', 50, 50)], features: [line('f801', 5), line('f802', 75)],
  terrains: [{ id: 'tn803', name: 'Top of rock', on: true, use: 'independent', features: ['f801', 'f802'], points: [], holes: [] }] });
const browser = await launch({ webgl: true });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); } catch { /* */ } });
  await ctx.addCookies(labCookie());
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/civilcraft', { waitUntil: 'networkidle' });
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(150); }
  await page.waitForFunction(() => window.civilcraft?.project);
  const E = (fn, arg) => page.evaluate(fn, arg);
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, n) });
  await E(async (f) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(f, 'mw1224.civilcraft.json'); }, proj);
  await page.waitForFunction(() => window.civilcraft.project.points.length >= 50); await page.waitForTimeout(500);
  if (await page.$('.nh-offer [data-k="no"]')) { await page.click('.nh-offer [data-k="no"]'); await page.waitForTimeout(200); }
  await E(() => { window.civilcraft.setTool('select'); window.civilcraft.command('fit'); });
  const feats = () => E(() => (window.civilcraft.project.state.features || []).filter((f) => f.name.startsWith('Crossing: ')).map((f) => ({ name: f.name, closed: f.closed, use: f.use, pts: f.pts })));
  const steps = () => E(() => window.civilcraft.project.undoStack.length);
  const txt = (sel) => page.locator(sel).first().innerText().catch(() => '');
  const pick = async (sel, value) => { await page.selectOption(sel, value); await page.waitForTimeout(300); };
  /** The largest difference between a kept vertex's elevation and elevationAt on each of the two surfaces (Infinity where a surface has none). */
  const worst = (a, b) => E(([a, b]) => { const p = window.civilcraft.project, A = p.volSurfaceOf(a), B = p.volSurfaceOf(b); let w = 0;
    for (const f of p.state.features.filter((x) => x.name.startsWith('Crossing: '))) for (const q of f.pts) for (const s of [A, B]) { const z = s.elevationAt(q.x, q.y, 1e-6); w = Math.max(w, z === null ? 1e9 : Math.abs(z - q.z)); } return w; }, [a, b]);
  const press = async () => { await page.click('[data-sv-cross]'); await page.waitForTimeout(500); };

  console.log('\nGround against the finished grade (two pads, each part cut, part fill)');
  await E(() => window.civilcraft.command('surface-volume')); await page.waitForTimeout(400);
  await pick('[data-sv-base]', 'eg'); await pick('[data-sv-comp]', 'fg');
  ok(await page.locator('[data-sv-cross]').count() === 1 && await page.locator('[data-sv-cross]').isEnabled(), 'the button is beside Keep and CSV');
  const n0 = await E(() => window.civilcraft.project.state.features.length), s0 = await steps();
  await shot('01-before.png');
  await press();
  let f = await feats();
  const said = await txt('[data-sv-crossed]');
  console.log('  says: ' + said);
  ok(f.length === 2 && f.map((x) => x.name).join('|') === 'Crossing: Existing ground / Proposed ground 1|Crossing: Existing ground / Proposed ground 2', 'two numbered lines', f.map((x) => x.name));
  const plan = (l) => l.pts.slice(1).reduce((n, q, i) => n + Math.hypot(q.x - l.pts[i].x, q.y - l.pts[i].y), 0);
  const sum = plan(f[0] || { pts: [] }) + plan(f[1] || { pts: [] });
  ok(said === '2 crossing lines, ' + sum.toFixed(2) + ' ft' && sum > 2 * Math.hypot(10, 20) && sum < 47, 'the line says how many and the total length of the kept vertices', [said, sum]);
  ok(f.every((x) => x.pts.filter((q) => q.x % 40 > 15 && q.x % 40 < 25 && Math.abs(0.02 * q.x + 0.01 * q.y - (x.name.endsWith(' 1') ? 0.6 : 1.8)) < 0.001).length > 3), 'across each pad it follows the pad elevation contour of the ground');
  ok(f.every((x) => x.use === 'off' && !x.closed), 'open, not used by any surface', f.map((x) => [x.use, x.closed]));
  ok(await worst('eg', 'fg') <= 0.001, 'every vertex on both surfaces within 1 mm', await worst('eg', 'fg'));
  ok(await steps() === s0 + 1, 'ONE undo step');
  await E(() => window.civilcraft.command('fit')); await page.waitForTimeout(400);
  await shot('02-kept.png');
  ok(await E(() => window.civilcraft.sel?.kind) === 'feature' && await page.inputValue('#cv-fl-name') === 'Crossing: Existing ground / Proposed ground 1', 'the first new line is selected and its Properties name it', await page.inputValue('#cv-fl-name').catch((e) => e.message));
  await press();
  ok((await feats()).length === 4, 'pressing again adds a fresh set');
  await E(() => window.civilcraft.command('undo')); await page.waitForTimeout(400);
  ok((await feats()).length === 2, 'undo removes the second set');
  await E(() => window.civilcraft.command('undo')); await page.waitForTimeout(400);
  ok((await feats()).length === 0 && await E(() => window.civilcraft.project.state.features.length) === n0, 'one Undo removes all lines of the press');
  ok(await txt('[data-sv-crossed]') === '', 'the result line goes with them');

  console.log('\nGrid cells');
  await pick('[data-sv-method]', 'grid');
  ok(await page.locator('[data-sv-cross]').isDisabled(), 'disabled with grid cells');
  ok(/Triangle prisms/.test(await txt('[data-sv-crosswhy]')), 'and says why', await txt('[data-sv-crosswhy]'));
  await shot('03-grid.png');
  await pick('[data-sv-method]', 'prism');

  console.log('\nA ring, and no crossing');
  const ids = await E(() => { const p = window.civilcraft.project, g = p.eg().surface.toFaces();
    return p.addExtraSurfaces('Add', [{ name: 'Mound', pts: g.pts.map((q) => ({ x: q.x, y: q.y, z: q.z + 5 - 0.2 * Math.hypot(q.x - 40.3, q.y - 39.1) })), faces: g.faces }, { name: 'Lowered', pts: g.pts.map((q) => ({ x: q.x, y: q.y, z: q.z - 0.5 })), faces: g.faces }]); });
  await page.waitForTimeout(400);
  await pick('[data-sv-comp]', ids[0]); await press(); f = await feats();
  ok(f.length === 1 && f[0].closed && f[0].name === 'Crossing: Existing ground / Mound' && f[0].pts.length > 10, 'one closed line', f.map((x) => [x.name, x.closed, x.pts.length]));
  ok(await worst('eg', ids[0]) <= 0.001, 'the ring is on both surfaces', await worst('eg', ids[0]));
  console.log('  says: ' + await txt('[data-sv-crossed]'));
  await shot('04-ring.png');
  await E(() => window.civilcraft.command('undo')); await page.waitForTimeout(400);
  await pick('[data-sv-comp]', ids[1]);
  const s1 = await steps(); await press();
  ok(await txt('[data-sv-crossed]') === 'The surfaces do not cross' && (await feats()).length === 0 && await steps() === s1, 'no crossing: said, nothing added', await txt('[data-sv-crossed]'));
  await shot('05-none.png');

  console.log('\nA terrain as a surface');
  const opts = await page.locator('[data-sv-comp] option').allInnerTexts();
  ok(opts.includes('Top of rock'), 'the terrain is a choice', opts);
  await pick('[data-sv-comp]', 'tn803'); await press(); f = await feats();
  ok(f.length === 1 && f[0].pts.every((q) => Math.abs(q.x - 43) < 0.001) && /^1 crossing line, 70\.00 ft$/.test(await txt('[data-sv-crossed]')), 'ground against the terrain: one line at x = 43, 70 ft', [await txt('[data-sv-crossed]'), f[0]?.pts.slice(0, 3)]);
  ok(await worst('eg', 'tn803') <= 0.001, 'on both surfaces', await worst('eg', 'tn803'));
  await E(() => window.civilcraft.command('fit')); await page.waitForTimeout(400);
  await shot('06-terrain.png');

  console.log('\nDXF');
  await E(() => window.civilcraft.command('dwg')); await page.waitForSelector('[data-dwg][open]');
  await page.selectOption('[data-dwg-format]', 'DXF');
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.click('[data-dwg] [data-dwg-go], [data-dwg] button[value="ok"], [data-dwg] .btn-plot')]);
  const out = path.join(SHOTS, 'crossing.dxf'); await dl.saveAs(out);
  const L = fs.readFileSync(out, 'utf8').split(/\r?\n/).map((s) => s.trim());
  const ents = []; for (let i = 0; i + 1 < L.length; i += 2) { if (L[i] === '0') ents.push({ type: L[i + 1], g: [] }); else ents.at(-1)?.g.push([Number(L[i]), L[i + 1]]); }
  const get = (e, c) => e.g.find((x) => x[0] === c)?.[1];
  const hits = f[0].pts.filter((q) => ents.some((e) => e.type === 'VERTEX' && Math.abs(Number(get(e, 10)) - q.x) < 1e-3 && Math.abs(Number(get(e, 20)) - q.y) < 1e-3 && Math.abs(Number(get(e, 30)) - q.z) < 1e-3));
  const poly3d = ents.filter((e) => e.type === 'POLYLINE' && (Number(get(e, 70)) & 8));
  ok(hits.length === f[0].pts.length && poly3d.length >= 1, 'the DXF holds it as a 3D polyline with the elevations', [hits.length, f[0].pts.length, poly3d.length, [...new Set(ents.map((e) => e.type))]]);

  console.log('\nProblems seen by the page: ' + (problems.length ? '\n' + problems.slice(0, 8).join('\n') : 'none'));
  ok(problems.length === 0, 'no console error or page error');
} finally {
  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed (${Math.round((Date.now() - T0) / 1000)} s)`);
  process.exitCode = fail ? 1 : 0;
}
