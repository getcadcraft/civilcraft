#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-review-1206.mjs — FX.845 (s-2486): the review of the 0.13 terrain and feature work, in headless Chromium at https://getcadcraft.com/lab/civilcraft
 * (minted test admin, tag cr1206). Run as root:
 *   flock /var/lock/cmp-browser.lock timeout 280 node tools/civilcraft-test/browser-review-1206.mjs
 * Shots in tmp/shots/msg1206-civil-review/.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SHOTS = path.join(REPO, 'tmp/shots/msg1206-civil-review'); fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 500) : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = (cmd) => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), cmd, 'cr1206'], { encoding: 'utf8' }) || '{}');
const points = []; { let n = 1; for (let x = 0; x <= 200; x += 10) for (let y = 0; y <= 160; y += 10) points.push([String(n++), x, y, 100, 'G']); }
const ring = (id, name, x0, y0, x1, y1, z, extra = {}) => ({ id, name, pts: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => ({ x, y, z })), closed: true, use: 'off', daylight: false, cut: 2, fill: 3, ...extra });
const FILE = JSON.stringify({ format: 'civilcraft-project', version: 1, name: 'cr1206', units: 'ft', points, seq: 900,
  features: [ring('f1', 'Control box', 130, 100, 170, 140, 100, { construction: true, was: 'eg' }), ring('f2', 'Pond edge', 40, 40, 80, 80, 95), ring('f3', 'Lot edge', 100, 30, 140, 70, 102, { use: 'design' }), ring('f4', 'Cut square', 120, 50, 160, 90, 100)],
  alignments: [{ id: 'a1', name: 'Main St', start: 0, pis: [{ x: 10, y: 120, r: 0 }, { x: 110, y: 120, r: 0 }], pvis: [], corridor: { on: true } }],
  pads: [{ id: 'pd1', name: 'Pad 1', pts: [[50, 50], [70, 50], [70, 70], [50, 70]].map(([x, y]) => ({ x, y, z: 100 })), z: 100, cut: 2, fill: 3 }],
  terrains: [{ id: 'tn1', name: 'Pond 1', on: true, features: ['f2'], points: [], boundary: 'f2', holes: [] }],
  featureGroups: [{ id: 'fg1', name: 'Lot', on: true, members: [{ kind: 'line', id: 'f3' }], boundary: 'f3' }],
  merge: { order: {}, clips: [{ id: 'cl1', name: 'Cut', shape: { kind: 'feature', id: 'f4' }, mode: 'out', targets: ['fg1'] }] } });
admin('up'); const sess = admin('session');
const t0 = Date.now();
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1700, height: 1000 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); } catch { /* */ } });
  await ctx.addCookies([{ name: sess.name, value: sess.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto('https://getcadcraft.com/lab/civilcraft', { waitUntil: 'networkidle' });
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(150); }
  await page.waitForFunction(() => window.civilcraft?.project);
  const E = (fn, arg) => page.evaluate(fn, arg);
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, n) });
  const st = (fn) => E((src) => { const s = window.civilcraft.project.state; return (0, eval)('(' + src + ')')(s); }, fn.toString());
  await E(async (f) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(f, 'cr1206.civilcraft.json'); }, FILE);
  await page.waitForFunction(() => window.civilcraft.project.points.length >= 300); await page.waitForTimeout(600);
  if (await page.$('.nh-offer [data-k="no"]')) { await page.click('.nh-offer [data-k="no"]'); await page.waitForTimeout(200); }
  await E(() => window.civilcraft.command('fit')); await page.waitForTimeout(500);

  console.log('\n1. A closed construction line');
  const cons = await E(() => window.civilcraft.view.src.scene(0.01).items.filter((i) => i.layer === 'C-GRAD-CONS').map((i) => [i.pts.length, !!i.closed, !!i.dashed]));
  ok(cons.length === 1 && cons[0][0] === 4 && cons[0][1] && cons[0][2], 'one closed dashed construction line of 4 points', cons);
  // the closing side runs from (130,140) back to (130,100): look at the canvas along it (violet pixels) and along the open top side for comparison
  const px = await E(() => {
    const v = window.civilcraft.view, c = v.base, g = c.getContext('2d', { willReadFrequently: true }), d = v.dpr;
    const at = (x, y) => { const sx = ((x - v.cx) * v.zoom + v.w / 2) * d, sy = (v.h / 2 - (y - v.cy) * v.zoom) * d; return [sx, sy]; };
    const hits = (a, b) => { let n = 0; for (let i = 0; i <= 120; i++) { const p = [a[0] + (b[0] - a[0]) * i / 120, a[1] + (b[1] - a[1]) * i / 120]; let hit = false; for (let dx = -2; dx <= 2 && !hit; dx++) for (let dy = -2; dy <= 2 && !hit; dy++) { const q = g.getImageData(Math.round(p[0]) + dx, Math.round(p[1]) + dy, 1, 1).data; if (q[2] > 120 && q[0] > 80 && q[1] < 110 && q[0] < 190) hit = true; } if (hit) n++; } return n; };
    return { closing: hits(at(130, 139), at(130, 101)), top: hits(at(131, 140), at(169, 140)) };
  });
  ok(px.closing > 30 && px.top > 30, 'violet dashes are drawn along the closing side and along an ordinary side', px);
  await E(() => window.civilcraft.view.zoomTo?.({ minX: 120, minY: 90, maxX: 180, maxY: 150 })); await page.waitForTimeout(400);
  await shot('b1-construction-box.png');
  await E(() => window.civilcraft.command('fit')); await page.waitForTimeout(300);

  console.log('\n2. Clipping a feature group');
  const gi = await E(() => { const it = window.civilcraft.project.graded().items; return it.map((x) => [x.id, x.kind, x.clip?.before, x.clip?.after]); });
  const fg = gi.find((x) => x[0] === 'fg1'), ln = gi.find((x) => x[0] === 'f3');
  ok(fg && Math.abs(fg[3] - 1200) < 1 && ln && Math.abs(ln[3] - 1200) < 1, 'the group and its design line are both cut 1,600 -> 1,200 sq ft', gi);
  ok(Math.abs((await E(() => window.civilcraft.project.volumes(0.5).fill)) - 2400) < 30, 'fill 1,200 x 2 = 2,400 cu ft');
  await E(() => window.civilcraft.command('surface-merge')); await page.waitForTimeout(600);
  await shot('b2-merge-clip.png');

  console.log('\n3. A terrain\'s Use');
  await E(() => window.civilcraft.command('terrains')); await page.waitForSelector('[data-tn-explorer]');
  await E(() => { document.querySelector('[data-tn="tn1"]').open = true; }); await page.waitForTimeout(300);
  ok(await page.locator('[data-tn-use="tn1"]').count() === 1, 'the terrain has a Use list');
  const opts = await page.$$eval('[data-tn-use="tn1"] option', (o) => o.map((x) => x.textContent));
  ok(opts.join('|') === 'Graded into the design|Added to existing ground|Independent', 'three uses', opts);
  const n0 = await E(() => window.civilcraft.project.undoStack.length);
  await page.selectOption('[data-tn-use="tn1"]', 'existing'); await page.waitForTimeout(500);
  ok(await st((s) => s.terrains[0].use) === 'existing', 'chosen: saved as existing');
  ok(Math.abs((await E(() => window.civilcraft.project.eg().surface.elevationAt(60, 60))) - 95) < 1e-6, 'the existing ground reads 95 inside the terrain');
  ok(await E(() => window.civilcraft.project.undoStack.length) === n0 + 1, 'one undo step');
  ok(await page.locator('[data-tn-use-tag="tn1"]').textContent() === 'Existing ground', 'the terrain list shows "Existing ground"');
  ok(/Merged into the existing ground/.test(await page.locator('[data-tn-use-note="tn1"]').textContent()), 'a note says what it does');
  await shot('b3-terrain-use.png');
  await E(() => window.civilcraft.project.undo()); await page.waitForTimeout(400);
  ok(await st((s) => s.terrains[0].use) === undefined, 'undo: back to graded into the design');
  await page.click('[data-tn-close]').catch(() => {});

  console.log('\n4 and 6. Surfaces tab: Triangles and Points');
  await E(() => window.ccInput?.setStyle?.('ribbon')); await page.waitForTimeout(1200);
  await page.locator('[role="tab"]').filter({ hasText: /^Surfaces$/ }).first().click(); await page.waitForTimeout(500);
  const btn = (name) => page.getByRole('button', { name, exact: true }).first();
  ok(await btn('Triangles').count() > 0 && await btn('Points').count() > 0, 'the Surfaces tab has Triangles and Points buttons');
  await shot('b4-surfaces-tab.png');
  const tin0 = await E(() => window.civilcraft.view.src.scene(0.01).items.filter((i) => i.layer === 'C-TOPO-TINN').length);
  await btn('Triangles').click(); await page.waitForTimeout(700);
  ok(await st((s) => s.display.triangles) === true, 'Triangles turned on (the Show list\'s box)');
  const tin1 = await E(() => window.civilcraft.view.src.scene(0.01).items.filter((i) => i.layer === 'C-TOPO-TINN').length);
  const tnEdges = await E(() => window.civilcraft.project.terrainTriangleItems('eg').length);
  ok(tin1 > tin0 && tnEdges > 0, 'triangle edges drawn for the surface and the terrain: ' + tin0 + ' -> ' + tin1 + ' (terrain ' + tnEdges + ')');
  await shot('b4-triangles.png');
  await btn('Triangles').click(); await page.waitForTimeout(500);
  ok(await st((s) => !s.display.triangles), 'and off again');
  await btn('Points').click(); await page.waitForTimeout(500);
  ok(await E(() => window.civilcraft.tool) === 'design-point', 'Points starts the point tool (Design point)', await E(() => window.civilcraft.tool));
  await page.keyboard.press('Escape'); await E(() => window.civilcraft.setTool?.('select'));
  await E(() => window.ccInput?.setStyle?.('civilcraft')); await page.waitForTimeout(800);

  console.log('\n5. Project properties and the Project browser');
  await E(() => window.civilcraft.select(null)); await page.waitForTimeout(400);
  const heads = await page.$$eval('[data-props] [data-pp-head]', (h) => h.map((x) => x.textContent));
  ok(['Corridors', 'Terrains', 'Feature groups'].every((w) => heads.includes(w)), 'Project properties list Corridors, Terrains and Feature groups', heads);
  ok(await page.locator('[data-pp-terrain="tn1"]').count() === 1 && await page.locator('[data-pp-group="fg1"]').count() === 1, 'each object is a link');
  await shot('b5-project-properties.png');
  await E(() => { localStorage.setItem('cc-workspace', 'docked'); window.dispatchEvent(new CustomEvent('cc-workspace')); }); await page.waitForTimeout(1500);
  await page.waitForSelector('[data-cv-ws-browser]');
  const names = await page.locator('[data-cv-ws-browser] summary').allTextContents();
  ok(names[0].startsWith('Site surfaces') && !names.some((n) => /^Surfaces/.test(n)), '"Surfaces" reads "Site surfaces" in the Project browser', names);
  ok(['Terrains', 'Corridors', 'Feature groups'].every((w) => names.some((n) => n.startsWith(w))), 'Terrains, Corridors and Feature groups are top level sections', names);
  await shot('b5-browser.png');
  await E(() => { localStorage.setItem('cc-workspace', 'standard'); window.dispatchEvent(new CustomEvent('cc-workspace')); }); await page.waitForTimeout(1200);

  console.log('\n7. Terrain templates panel');
  await E(() => { const p = window.civilcraft.project; p.change('tt', (s) => { const ex = (s.templates || []); s.templates = ex; }); });
  await E(() => window.civilcraft.command('terrain-templates')); await page.waitForTimeout(400);
  await page.click('[data-tt-add]'); await page.waitForTimeout(500);
  await page.click('[data-tt-add]'); await page.waitForTimeout(500);
  const id1 = await st((s) => s.terrainTemplates[0].id);
  const basisLabel = await page.locator('[data-tt="' + id1 + '"] .k').allTextContents();
  ok(basisLabel.includes('Surface / Terrain'), 'the label reads "Surface / Terrain"', basisLabel);
  const bo = await page.$$eval('[data-tt-surface="' + id1 + '"] option', (o) => o.map((x) => x.textContent));
  ok(bo.filter((x) => x !== 'Choose a surface').join('|') === 'Surface: Existing ground|Surface: Proposed surface|Terrain: Pond 1', 'it offers the site surfaces and the whole terrain, each with its kind', bo);
  await page.selectOption('[data-tt-surface="' + id1 + '"]', 'tn:tn1'); await page.waitForTimeout(500);
  ok(await st((s) => s.terrainTemplates[0].terrain) === 'tn1', 'a whole terrain chosen: no shape needed');
  await page.click('[data-tt="' + id1 + '"] [data-ap-apply]'); await page.waitForTimeout(600);   // FX.1070: a new template is a draft until Apply
  const res = await E(() => window.civilcraft.project.terrainResults()[0]);
  ok(res && !res.problem && Math.abs(res.q.layers[0].planArea - 1600) < 25, 'and it works: ' + res?.q?.layers?.[0]?.planArea + ' sq ft inside the terrain', res?.problem);
  // shapes: add one, labels and the pick button
  await page.click('[data-tt-shape-add="' + id1 + '"]'); await page.waitForTimeout(500);
  const so = await page.$$eval('[data-tt-shape="' + id1 + '"] option', (o) => o.map((x) => x.textContent));
  console.log('   shape labels: ' + so.join(' | '));
  ok(so.includes('Pad: Pad 1') && so.includes('Pad 1: Pad top') && so.includes('Pad 1: Pad slopes') && so.some((x) => /^Feature line: /.test(x)) && so.some((x) => /^Terrain: /.test(x)), 'shape labels carry a colon: "Pad 1: Pad top"', so);
  ok(await page.locator('[data-tt-shape-pick^="' + id1 + ':0"]').count() === 1, 'a pick button sits beside the shape list');
  await page.locator('[data-tt-shape-pick="' + id1 + ':0"]').hover(); await page.waitForTimeout(900);
  ok(await page.locator('.tooltip').count() > 0, 'its tip is a Bootstrap tooltip');
  await page.mouse.move(5, 5);
  await shot('b7-templates-panel.png');
  await page.click('[data-tt-shape-pick="' + id1 + ':0"]'); await page.waitForTimeout(300);
  ok(await E(() => !!document.querySelector('.is-picking')), 'the plan is waiting for a click');
  const clickAt = (x, y) => E(([x, y]) => { const v = window.civilcraft.view, r = (window.civilcraft.ui?.over || v.octx.canvas).getBoundingClientRect(); return { sx: r.left + (x - v.cx) * v.zoom + v.w / 2, sy: r.top + v.h / 2 - (y - v.cy) * v.zoom }; }, [x, y]);
  let c = await clickAt(60, 60);   // inside the pad (50..70) inside the pond (40..80): the pad is the smallest
  console.log('   click at', JSON.stringify(c)); await page.mouse.click(c.sx, c.sy); await page.waitForTimeout(600);
  const sh = await st((s) => { const x = s.terrainTemplates[0].pend || s.terrainTemplates[0]; return [x.clip, ...(x.shapes || []).map((q) => q.clip)]; });   // FX.1070: the change waits for Apply
  ok(sh.some((q) => q && q.kind === 'pad' && q.id === 'pd1'), 'a click on the plan chose the smallest shape under it (Pad 1)', sh);
  await page.click('[data-tt-shape-pick="' + id1 + ':0"]'); await page.waitForTimeout(300);
  c = await clickAt(190, 150); await page.mouse.click(c.sx, c.sy); await page.waitForTimeout(500);
  ok(/No shape there/.test(await page.locator('[data-status], .cv-status, #cv-status').first().textContent().catch(() => '')) || await E(() => !!document.querySelector('.is-picking')), 'a click on empty plan says so and waits again');
  await page.keyboard.press('Escape'); await E(() => window.civilcraft.endPick?.());
  // scroll position
  await E(() => { const p = window.civilcraft.project; p.change('tt', (s) => { for (let i = 0; i < 4; i++) s.terrainTemplates.push({ ...s.terrainTemplates[0], id: 'tt' + (50 + i), name: 'Extra ' + i }); }); });
  await page.waitForTimeout(500);
  const last = await st((s) => s.terrainTemplates[s.terrainTemplates.length - 1].id);
  await page.focus('[data-tt-surface="' + last + '"]');
  const sc = await E(() => { let n = document.querySelector('[data-tt-block]'); for (; n; n = n.parentElement) { const cs = getComputedStyle(n); if (/(auto|scroll)/.test(cs.overflowY) && n.scrollHeight > n.clientHeight + 1) break; } if (!n) return null; n.scrollTop = Math.max(0, n.scrollTop - 150); return n.scrollTop; });
  ok(sc > 100, 'the panel scrolls (scrollTop ' + sc + ')', sc);
  await page.selectOption('[data-tt-surface="' + last + '"]', 'fg'); await page.waitForTimeout(700);
  const sc2 = await E(() => { let n = document.querySelector('[data-tt-block]'); for (; n; n = n.parentElement) { const cs = getComputedStyle(n); if (/(auto|scroll)/.test(cs.overflowY) && n.scrollHeight > n.clientHeight + 1) break; } return n ? n.scrollTop : null; });
  ok(Math.abs(sc2 - sc) <= 2, 'picking a value does not move the scroll position: ' + sc + ' -> ' + sc2);
  ok(await E((id) => document.activeElement?.getAttribute?.('data-tt-surface') === id, last), 'and the control keeps the focus');
  await shot('b7-after-pick.png');
  ok(!problems.length, 'no console errors', problems);
} finally { await browser.close(); admin('down'); }
console.log('\n' + pass + ' passed, ' + fail + ' failed  (' + Math.round((Date.now() - t0) / 1000) + ' s)');
process.exit(fail ? 1 : 0);
