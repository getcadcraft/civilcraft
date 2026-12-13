#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-merge-cut.mjs — CivilCraft 0.12, suggestions #2167 and #2116 in headless Chromium at https://getcadcraft.com/lab/civilcraft:
 * two pads that overlap (merge order from Properties, the hidden slope lines), clip boundaries from Surface › More › Merge and
 * clip (cut out, keep inside, applies to), volumes that add up; a terrain template on a pad in the cross sections, the free
 * section as a model cut (layers, pipe, structure, lines, mass) and the 3D view; a pad corner's elevation and its 3D outline.
 * Run as root; minted session (tag sg2167).   node tools/civilcraft-test/browser-merge-cut.mjs   Shots in tmp/shots/civilcraft-merge-cut/.
 * The hand numbers are those of bin/test-civilcraft-merge.mjs and bin/test-civilcraft-modelcut.mjs.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const SHOTS = path.join(REPO, 'tmp/shots/civilcraft-merge-cut');
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 500) : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = (cmd) => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), cmd, 'sg2167'], { encoding: 'utf8' }) || '{}');

const sq = (x0, y0, x1, y1) => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
const points = [];
{ let n = 1; for (let x = 0; x <= 200; x += 10) for (let y = 0; y <= 160; y += 10) points.push([String(n++), x, y, 100, 'G']); }
const FILE = JSON.stringify({ format: 'civilcraft-project', version: 1, name: 'sg2167', units: 'ft', points, seq: 900,
  network: { name: 'Storm', type: 'storm', rules: { minSlope: 0.005, minCover: 2, minDrop: 0.1 },
    structures: [{ id: 's1', name: 'MH-1', x: 100, y: 20, rim: null, sumpDepth: 0, dia: 48 }, { id: 's2', name: 'MH-2', x: 100, y: 140, rim: null, sumpDepth: 0, dia: 48 }, { id: 's3', name: 'MH-3', x: 150, y: 110, rim: 100.5, sumpDepth: 1, dia: 48 }],
    pipes: [{ id: 'pp1', name: 'P-1', from: 's1', to: 's2', dia: 12, invUp: 96, invDn: 95 }] },
  features: [{ id: 'f1', name: 'Tank', pts: sq(55, 55, 65, 65).map((q) => ({ ...q, z: 100 })), closed: true, use: 'off', daylight: false, cut: 2, fill: 2 }],
  parcels: [{ id: 'r1', name: 'Lot 1', pts: sq(125, 100, 175, 150) }],
  masses: [{ id: 'm1', name: 'Shed', pts: sq(160, 105, 168, 115), floors: 2, floorHeight: 10, base: 'stepped', ground: 'eg', use: '', parcel: null }],
  alignments: [{ id: 'a1', name: 'Road', start: 0, pis: [{ x: 0, y: 60, r: 0 }, { x: 200, y: 60, r: 0 }], pvis: [], sampling: { step: 20, left: 40, right: 40, extra: [] }, corridor: null }],
  pads: [{ id: 'p1', name: 'Pad A', pts: sq(40, 40, 80, 80), z: 102, cut: 2, fill: 2 }, { id: 'p2', name: 'Pad B', pts: sq(70, 40, 110, 80), z: 104, cut: 2, fill: 2 }] });

admin('up');
const sess = admin('session');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch { /* */ } });   // Properties shows every section
  await ctx.addCookies([{ name: sess.name, value: sess.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  page.on('dialog', (d) => d.accept());
  await page.goto(BASE + '/lab/civilcraft', { waitUntil: 'networkidle' });
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(150); }
  await page.waitForFunction(() => window.civilcraft?.project);
  await page.evaluate(async (f) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(f, 'sg2167.civilcraft.json'); }, FILE);
  await page.waitForFunction(() => window.civilcraft.project.state.pads.length === 2 && window.civilcraft.project.points.length > 50);
  await page.waitForTimeout(500);
  const near = (a, b, e = 1e-3) => Number.isFinite(a) && Math.abs(a - b) <= e;
  const sel = (kind, id) => page.evaluate(([k, i]) => { document.activeElement?.blur?.(); window.civilcraft.select(k ? { kind: k, id: i } : null); }, [kind, id]).then(() => page.waitForTimeout(300));
  const zAt = (x, y) => page.evaluate(([x, y]) => window.civilcraft.project.graded().surface?.elevationAt(x, y) ?? null, [x, y]);
  const vols = () => page.evaluate(() => { const v = window.civilcraft.project.volumes(0.5); return { fill: v.fill, cut: v.cut, rows: v.items.map((x) => [x.id, x.fill, !!x.under, !!x.clip]) }; });
  const type = async (loc, v) => { await loc.fill(String(v)); await loc.press('Tab'); await page.waitForTimeout(400); };
  const FAN = 9 * 0.5 * 16 * Math.sin(Math.PI / 18) * 2 / 3;

  console.log('\n#2167 — two pads that overlap');
  ok(near(await zAt(75, 60), 104), 'as opened: Pad B (drawn later, 104) is on top where the tops overlap', await zAt(75, 60));
  let g = await page.evaluate(() => window.civilcraft.project.graded().items.map((x) => ({ id: x.id, shown: x.shown ? { rays: x.shown.rays.length, day: x.shown.daylight.length } : null, rays: x.rays.length })));
  ok(g.find((x) => x.id === 'p1').shown && g.find((x) => x.id === 'p1').shown.rays < g.find((x) => x.id === 'p1').rays && !g.find((x) => x.id === 'p2').shown, 'Pad A\'s slope lines under Pad B are not drawn; all of Pad B is', g);
  let v = await vols();
  ok(near(v.rows.reduce((s, r) => s + r[1], 0), v.fill, 1e-6) && v.rows.find((r) => r[0] === 'p1')[2], 'the volume rows add up to the total; Pad A is the one underneath', v);
  await page.screenshot({ path: path.join(SHOTS, '01-plan-overlap.png') });
  await sel('pad', 'p1');
  ok(await page.locator('[data-mg-own="p1"]').count() === 1 && await page.locator('[data-mg-under]').count() === 1, 'Pad A\'s Properties has Merge and clip, and says another object is on top of part of it');
  await type(page.locator('[data-mg-own="p1"] ~ .cv-props [data-mg-order="p1"]').first(), 1);
  ok(near(await zAt(75, 60), 102) && near(await zAt(82, 60), 103), 'order 1 typed for Pad A: it is on top (102), and its slope climbs into B\'s fill at 2:1 (103 at 2 out)', [await zAt(75, 60), await zAt(82, 60)]);
  ok(await page.locator('[data-mg-under]').count() === 0, 'the note is gone: nothing is on top of Pad A now');
  await page.screenshot({ path: path.join(SHOTS, '02-pad-a-on-top.png') });

  console.log('\n#2167 — Merge and clip');
  ok(await page.$('[data-cmd="surface-merge"]') !== null, 'Surface › More has Merge and clip');
  await page.evaluate(() => window.civilcraft.command('surface-merge')); await page.waitForTimeout(500);
  const rows = await page.locator('[data-mg-orders] tbody tr').evaluateAll((trs) => trs.map((tr) => [tr.dataset.mgRow, tr.textContent.replace(/\s+/g, ' ').trim(), tr.querySelector('[data-mg-order]').value]));
  ok(rows.length === 2 && rows[0][0] === 'p2' && rows[1][0] === 'p1' && /on top/.test(rows[1][1]) && rows[1][2] === '1', 'the block lists the objects from the bottom up: Pad B, then Pad A (on top), order 1', rows);
  await page.click('[data-mg-add]'); await page.waitForTimeout(600);
  const clipId = await page.evaluate(() => window.civilcraft.project.state.merge.clips[0]?.id);
  // FX.1070: a new clip boundary is a draft with no shape: choose the first closed shape (the Tank feature line), then press Apply
  await page.selectOption(`[data-mg-shape="${clipId}"]`, await page.locator(`[data-mg-shape="${clipId}"] option`).evaluateAll((o) => o.map((x) => x.value).find((v) => v.startsWith('feature:'))));
  await page.waitForTimeout(300); await page.click('[data-ap="clips"] [data-ap-apply]'); await page.waitForTimeout(700);
  ok(/^cl\d+$/.test(clipId || '') && await page.locator('[data-mg-clip]').count() === 1, 'Add a clip boundary: one clip, using the first closed shape (the Tank feature line)', clipId);
  ok(near(await zAt(60, 60), 100) && near(await zAt(50, 60), 102), 'cut out: the ground (100) inside the tank outline, Pad A (102) round it', [await zAt(60, 60), await zAt(50, 60)]);
  const res = await page.locator('[data-mg-result]').textContent();
  ok(/Pad A: 100\.0 sq ft clipped away/.test(res), 'the clip says what it did: "Pad A: 100.0 sq ft clipped away"', res);
  v = await vols();
  // Pad A on top: its whole outline less the hole. Top 40 × 40 × 2 − 100 × 2; the three slopes away from B on the ground; toward B its slope cuts into B
  ok(near(v.rows.reduce((s, r) => s + r[1], 0), v.fill, 1e-6) && v.rows.find((r) => r[0] === 'p1')[3], 'rows = total, and Pad A\'s row is marked clipped', v);
  await page.locator('[data-mg-block]').scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(SHOTS, '03-merge-and-clip.png') });
  await page.selectOption(`[data-mg-mode="${clipId}"]`, 'in'); await page.waitForTimeout(400); await page.click('[data-ap="clips"] [data-ap-apply]'); await page.waitForTimeout(600);
  ok(near(await zAt(60, 60), 102) && near(await zAt(50, 60), 100) && near(await zAt(90, 60), 100), 'keep only inside: Pad A stands only inside the tank outline; Pad B (outside the shape) is not built', [await zAt(60, 60), await zAt(50, 60), await zAt(90, 60)]);
  v = await vols();
  ok(near(v.fill, 200, 0.5), 'the volume follows: 10 × 10 × 2 = 200 cu ft is all that is filled', v.fill);
  await page.selectOption(`[data-mg-target="${clipId}"]`, 'p1'); await page.waitForTimeout(400); await page.click('[data-ap="clips"] [data-ap-apply]'); await page.waitForTimeout(600);
  ok(near(await zAt(90, 60), 104), 'applies to Pad A only: Pad B is whole again (104)', await zAt(90, 60));
  await page.selectOption(`[data-mg-mode="${clipId}"]`, 'out'); await page.waitForTimeout(400); await page.click('[data-ap="clips"] [data-ap-apply]'); await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(SHOTS, '04-plan-clipped.png') });
  // the shape is edited: the clip follows; the shape is deleted: the clip says so
  await page.evaluate(() => window.civilcraft.project.change('move', (s) => { s.features[0].pts = s.features[0].pts.map((q) => ({ ...q, x: q.x - 10 })); })); await page.waitForTimeout(500);
  ok(near(await zAt(50, 60), 100) && near(await zAt(62, 60), 102), 'the Tank outline is moved 10 west: the hole moves with it');
  await page.evaluate(() => window.civilcraft.project.change('gone', (s) => { s.features = []; })); await page.waitForTimeout(500);
  await page.evaluate(() => window.civilcraft.command('surface-merge')); await page.waitForTimeout(400);
  ok(await page.locator('[data-mg-problem="noshape"]').count() === 1 && near(await zAt(50, 60), 102), 'the Tank is deleted: the clip says its shape is gone, and Pad A is whole');
  await page.evaluate(() => { window.civilcraft.project.undo(); window.civilcraft.project.undo(); }); await page.waitForTimeout(500);
  await page.click(`[data-mg-remove="${clipId}"]`); await page.waitForTimeout(500);
  ok(await page.evaluate(() => (window.civilcraft.project.state.merge?.clips || []).length) === 0 && near(await zAt(60, 60), 102), 'the clip is removed: Pad A is whole');
  // the file: save text carries merge
  const saved = await page.evaluate(() => JSON.parse(JSON.stringify(window.civilcraft.project.toJSON())).merge);
  ok(saved && saved.order.p1 === 1, 'the project file carries the order', saved);

  console.log('\n#2116 — a terrain template on a pad');
  await page.evaluate(() => window.civilcraft.command('terrain-templates')); await page.waitForTimeout(400);
  await page.click('[data-tt-add]'); await page.waitForTimeout(500);
  const tt = await page.evaluate(() => window.civilcraft.project.state.terrainTemplates[0].id);
  await page.click(`[data-tt-shape-add="${tt}"]`); await page.waitForTimeout(300);
  await page.selectOption(`[data-tt-shape="${tt}"]`, 'pad:p1'); await page.waitForTimeout(300);
  await page.selectOption(`[data-tt-surface="${tt}"]`, 'fg'); await page.waitForTimeout(400);
  await page.click(`[data-tt="${tt}"] [data-ap-apply]`); await page.waitForTimeout(600);   // FX.1070
  const tq = await page.evaluate(() => { const r = window.civilcraft.project.terrainResults()[0]; return { ok: r.q?.ok, t: r.q?.layers?.[0]?.t, area: r.q?.planArea }; });
  ok(tq.ok && near(tq.t, 0.5, 1e-9) && near(tq.area, 1600, 20), 'the default topsoil template on Pad A (proposed surface): one layer, 0.5 ft, 1600 sq ft', tq);
  const sb = await page.evaluate(() => { const p = window.civilcraft.project, set = p.sections(p.state.alignments[0]); const s = set.sections.find((x) => Math.abs(x.sta - 60) < 1e-6), q = s.bands?.[0]?.bands?.[0]?.polys?.[0] || []; return { n: (s.bands || []).length, o: [Math.min(...q.map((v) => v.o)), Math.max(...q.map((v) => v.o))], z: [Math.min(...q.map((v) => v.z)), Math.max(...q.map((v) => v.z))], none: !set.sections.find((x) => Math.abs(x.sta - 20) < 1e-6).bands }; });
  ok(sb.n === 1 && near(sb.o[0], -20) && near(sb.o[1], 20) && near(sb.z[0], 101.5) && near(sb.z[1], 102) && sb.none, 'cross section at station 60: the layer from 20 left to 20 right, 102 down to 101.5; none at station 20', sb);
  // the section view draws it: open the sections, go to station 60, and look for the layer's colour between the pad and 0.5 below it
  await sel('alignment', 'a1');
  await page.evaluate(() => window.civilcraft.command('sections')); await page.waitForTimeout(600);
  if (await page.$('[data-sec-sta]')) {
    const idx = await page.evaluate(() => { const p = window.civilcraft.project; return p.sections(p.state.alignments[0]).sections.findIndex((x) => Math.abs(x.sta - 60) < 1e-6); });
    await page.selectOption('[data-sec-sta]', String(idx)); await page.waitForTimeout(500);
    const px = await page.evaluate(() => { const c = document.querySelector('[data-sec]'); if (!c) return null; const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) { const r = d[i], g2 = d[i + 1], b = d[i + 2]; if (r > g2 + 12 && g2 > b + 12 && r > 90 && r < 215) n++; } return n; });
    ok(px > 150, 'the cross-section view paints the layer (brown pixels: ' + px + ')', px);
    await page.locator('[data-sec]').screenshot({ path: path.join(SHOTS, '05-cross-section.png') });
  } else ok(false, 'the cross-section view opened');
  await sel(null);

  console.log('\n#2116 — the free section as a model cut');
  await page.evaluate(() => window.civilcraft.command('fit')); await page.waitForTimeout(300);
  await page.evaluate(() => window.civilcraft.command('free-section'));
  for (const [x, y] of [[20, 110], [190, 110]]) { const s = await page.evaluate(([a, b]) => window.civilcraft.toScreen(a, b), [x, y]); await page.mouse.click(s.x, s.y); await page.waitForTimeout(150); }
  await page.keyboard.press('Enter');
  await page.waitForSelector('[data-pf-dialog][open] [data-free-section]');
  let cut = await page.evaluate(() => ({ kinds: [...document.querySelectorAll('[data-free-section] [data-cut]')].map((n) => n.dataset.cut), rows: [...document.querySelectorAll('[data-pf-els] tbody tr')].map((tr) => [...tr.children].map((td) => td.textContent)), bands: document.querySelectorAll('[data-pf-bands] li').length }));
  // y = 110 misses both pads (they end at 80 + 4): the pipe (x = 100), MH-3 (150), Lot 1 (125 and 175), the Shed (160..168)
  ok(cut.kinds.includes('pipe') && cut.kinds.includes('structure') && cut.kinds.includes('mass') && cut.kinds.filter((k) => k === 'parcel').length === 2 && cut.bands === 0, 'a line at y = 110 cuts the pipe, the structure, the parcel twice and the mass; no pad, no layer', cut.kinds);
  const pipe = cut.rows.find((r) => r[1] === 'Pipe');
  // the pipe falls from 96 at y = 20 to 95 at y = 140: at y = 110 (three quarters) 95.25; crown 96.25
  ok(pipe && pipe[2] === 'P-1' && near(Number(pipe[3]), 80, 0.6) && near(Number(pipe[4]), 95.25, 0.011) && /12 in/.test(pipe[5]) && /96\.25/.test(pipe[5]), 'the table: P-1 at 80 along the line, invert 95.25, 12 in, crown 96.25', pipe);
  await page.locator('[data-pf-dialog]').screenshot({ path: path.join(SHOTS, '06-model-cut-utilities.png') });
  await page.click('[data-pf-close]'); await page.waitForTimeout(300);
  await page.evaluate(() => window.civilcraft.command('free-section'));
  for (const [x, y] of [[20, 60], [130, 60]]) { const s = await page.evaluate(([a, b]) => window.civilcraft.toScreen(a, b), [x, y]); await page.mouse.click(s.x, s.y); await page.waitForTimeout(150); }
  await page.keyboard.press('Enter');
  await page.waitForSelector('[data-pf-dialog][open] [data-free-section]');
  cut = await page.evaluate(() => ({ kinds: [...document.querySelectorAll('[data-free-section] [data-cut]')].map((n) => n.dataset.cut), rows: [...document.querySelectorAll('[data-pf-els] tbody tr')].map((tr) => [...tr.children].map((td) => td.textContent)), bands: [...document.querySelectorAll('[data-pf-bands] li')].map((n) => n.textContent) }));
  ok(cut.kinds.includes('band') && cut.bands.length === 1 && /0\.500 ft thick/.test(cut.bands[0]) && /Proposed surface/.test(cut.bands[0]), 'a line through the pads shows the topsoil layer, named with its thickness and its surface', cut.bands);
  ok(cut.rows.filter((r) => r[1] === 'Pad edge').length >= 3 && cut.rows.some((r) => r[1] === 'Daylight line') && cut.rows.some((r) => r[1] === 'Pipe'), 'and the pad edges, the daylight lines and the pipe, each with its distance and elevation', cut.rows.map((r) => r[1]));
  await page.locator('[data-pf-dialog]').screenshot({ path: path.join(SHOTS, '07-model-cut-pads.png') });
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-pf-csv]')]);
  const csv = fs.readFileSync(await dl.path(), 'utf8');
  ok(/Terrain template layers/.test(csv) && /Model elements cut by the line/.test(csv) && /,Pipe,P-1,/.test(csv), 'the CSV has the layers and the elements');
  await page.uncheck('[data-pf-elements]'); await page.waitForTimeout(200);
  ok(await page.locator('[data-free-section] [data-cut]').count() === 0 && await page.locator('[data-pf-cutlist]').isHidden(), 'the switch off: the plain section of the two ground lines');
  await page.click('[data-pf-close]'); await page.waitForTimeout(300);

  console.log('\n#2116 — 3D: the template, and a pad corner\'s elevation (FX.483)');
  await sel('pad', 'p2');
  await type(page.locator('[data-cv-corner-z="1"]'), 107);   // Pad B's second corner (110, 40)
  ok(await page.evaluate(() => window.civilcraft.project.state.pads[1].pts[1].z) === 107, 'Pad B\'s second corner gets its own elevation, 107, in the corner table');
  // the pad's Elevation box moves the whole pad: 104 → 105 takes the corner from 107 to 108 (the other corners follow the pad)
  { const s = '[data-props] [data-pg-row="z"]'; await page.fill(s, '105'); await page.press(s, 'Enter'); await page.waitForTimeout(400); }
  const pz = await page.evaluate(() => { const q = window.civilcraft.project.state.pads[1]; return [q.z, q.pts[1].z, q.pts[0].z ?? null]; });
  ok(pz[0] === 105 && pz[1] === 108 && pz[2] === null && near(await zAt(105, 75), 105, 0.5), 'Elevation 105 typed for Pad B: the pad is at 105 and its raised corner at 108 (the whole pad moved by 1)', pz);
  await sel(null);
  await page.click('[data-cmd="view3d"]');
  await page.waitForFunction(() => window.civilcraft.view3d?.scene?.meshes.some((m) => m.key === 'templates'), null, { timeout: 30000 });
  const sc = await page.evaluate(() => {
    const s = window.civilcraft.view3d.scene, m = s.meshes.find((x) => x.key === 'templates'), L = s.lines.find((x) => x.key === 'pads'), fg = window.civilcraft.project.graded().surface;
    const zs = []; for (let i = 2; i < m.positions.length; i += 3) zs.push(m.positions[i] / s.exag + s.origin.z);
    let off = 0, hi = -Infinity;
    for (let i = 0; i < L.positions.length; i += 3) { const x = L.positions[i] + s.origin.x, y = L.positions[i + 1] + s.origin.y, z = L.positions[i + 2] / s.exag + s.origin.z; hi = Math.max(hi, z); const g2 = fg.elevationAt(Math.min(109.99, Math.max(40.01, x)), Math.min(79.99, Math.max(40.01, y))); if (x > 100 && Math.abs(z - g2) > 0.05) off++; }
    return { tris: m.indices.length / 3, top: Math.max(...zs), bottom: Math.min(...zs), hi, off, show: !!document.querySelector('[data-show3d="templates"], [data-v3d-show="templates"], input[value="templates"]') };
  });
  ok(sc.tris > 10 && near(sc.top, 102, 1e-3) && near(sc.bottom, 101.5, 1e-3), 'the template is in the 3D scene: its tint at the pad (102), its edge band down to 101.5', sc);
  ok(near(sc.hi, 108, 1e-3) && sc.off === 0, 'the pad outline runs up to the corner at 108 and lies on the graded surface (no floating line)', sc);
  await page.waitForTimeout(900);
  await page.screenshot({ path: path.join(SHOTS, '08-3d.png') });
  const look = async (eye, target, file) => {
    await page.evaluate(([e, t]) => { const v = window.civilcraft.view3d, s = v.scene, L = (q) => [q[0] - s.origin.x, q[1] - s.origin.y, (q[2] - s.origin.z) * s.exag]; v.cam.persp = true; v.cam.target = L(t); v.cam.eye = L(e); v.cam.clip?.(); v.view.invalidate?.(); v.refresh?.(); }, [eye, target]);
    await page.mouse.move(700, 500); await page.mouse.wheel(0, -1); await page.waitForTimeout(700);
    await page.screenshot({ path: path.join(SHOTS, file) });
  };
  await look([20, -10, 135], [70, 60, 101], '09-3d-template.png');
  await look([150, 0, 125], [100, 55, 104], '10-3d-pad-corner.png');
  ok(problems.length === 0, 'no console errors', problems);
} finally { await browser.close(); admin('down'); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
