#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-notes-1203.mjs — FX.776 (s-2407 test notes) in headless Chromium at https://getcadcraft.com/lab/civilcraft (minted test admin, tag cvnt).
 * Run as root:   flock /var/lock/cmp-browser.lock timeout 290 node tools/civilcraft-test/browser-notes-1203.mjs [rename|layout|filters|slope|clip ...]
 * Shots in tmp/shots/s2408-notes/.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const SHOTS = path.join(REPO, 'tmp/shots/s2408-notes');
fs.mkdirSync(SHOTS, { recursive: true });
const ONLY = process.argv.slice(2);
const want = (k) => !ONLY.length || ONLY.includes(k);
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 600) : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = (cmd) => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), cmd, 'cvnt'], { encoding: 'utf8' }) || '{}');

const sq = (x0, y0, x1, y1) => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
const points = [];
{ let n = 1; for (let x = 0; x <= 200; x += 10) for (let y = 0; y <= 160; y += 10) points.push([String(n++), x, y, 100 + 0.02 * x + 0.4 * Math.sin(y / 18), 'G']); }
const FILE = JSON.stringify({ format: 'civilcraft-project', version: 1, name: 'cvnt', units: 'ft', points, seq: 900, alignments: [], pads: [], features: [] });

admin('up');
const sess = admin('session');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); } catch { /* */ } });
  await ctx.addCookies([{ name: sess.name, value: sess.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  page.on('dialog', (d) => d.accept());
  await page.goto(BASE + '/lab/civilcraft', { waitUntil: 'networkidle' });
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(150); }
  await page.waitForFunction(() => window.civilcraft?.project);
  const E = (fn, arg) => page.evaluate(fn, arg);
  const openFile = async (text, name, minPts) => {
    await E(async ([f, n]) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(f, n); }, [text, name]);
    await page.waitForFunction((m) => window.civilcraft.project.points.length >= m, minPts);
    await page.waitForTimeout(500);
    if (await page.$('.nh-offer [data-k="no"]')) { await page.click('.nh-offer [data-k="no"]'); await page.waitForTimeout(200); }
  };
  const near = (a, b, e = 1e-6) => Number.isFinite(a) && Math.abs(a - b) <= e;
  const mkLine = (name, pts, extra = {}) => E(([name, pts, extra]) => { const p = window.civilcraft.project; const id = p.nextId('f'); p.change('t', (s) => s.features.push({ id, name, pts: pts.map(([x, y, z]) => ({ x, y, z })), closed: false, use: 'off', daylight: false, cut: 2, fill: 3, ...extra })); return id; }, [name, pts, extra]);
  const mkTerrain = (name, features, extra = {}) => E(([name, features, extra]) => { const p = window.civilcraft.project; const id = p.nextId('tn'); p.change('t', (s) => (s.terrains ||= []).push({ id, name, on: true, features, points: [], boundary: null, holes: [], ...extra })); return id; }, [name, features, extra]);
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, n) });
  const say = (s) => console.log('\n' + s);
  const T = { page, E, ok, near, mkLine, mkTerrain, shot, openFile, problems, FILE, SHOTS, sq, say };

  if (0) console.log(JSON.stringify(await E(() => ({ sheets: [...document.styleSheets].map((x) => x.href), inl: [...document.querySelectorAll('style')].map((x) => x.textContent.includes('cv-tn-stats') + ':' + x.textContent.length), sw: !!navigator.serviceWorker?.controller }))));
  await openFile(FILE, 'cvnt.civilcraft.json', 100);

  if (want('rename')) {
    say('1. Rename in the Terrains dialog; 2. the figures on their own line');
    const a = await mkLine('Edge 1', [[40, 40, 102], [100, 40, 102]]);
    const b = await mkLine('Edge 2', [[100, 40, 102], [100, 100, 102]]);
    const c = await mkLine('Edge 3', [[100, 100, 102], [40, 100, 102]]);
    const tn = await mkTerrain('Pad', [a, b, c]);
    const name = () => E((id) => window.civilcraft.project.state.terrains.find((x) => x.id === id).name, tn);
    const undos = () => E(() => window.civilcraft.project.history?.length ?? window.civilcraft.project.version);
    await E(() => window.civilcraft.command('terrains')); await page.waitForSelector('[data-tn-explorer][open]'); await page.waitForTimeout(400);
    await page.locator(`[data-tn="${tn}"] summary`).click(); await page.waitForTimeout(300);
    const geo = await E((id) => { const n = document.querySelector(`[data-tn-name="${id}"]`).getBoundingClientRect(), st = document.querySelector(`[data-tn-stats="${id}"]`).getBoundingClientRect(); return { nameBottom: n.bottom, statsTop: st.top, statsLeft: st.left, nameLeft: n.left, text: document.querySelector(`[data-tn-stats="${id}"]`).textContent }; }, tn);
    ok(geo.statsTop >= geo.nameBottom - 1 && Math.abs(geo.statsLeft - geo.nameLeft) < 40, 'the figures sit under the name, on a line of their own (name bottom ' + Math.round(geo.nameBottom) + ', figures top ' + Math.round(geo.statsTop) + ')', geo);
    ok(/triangles/.test(geo.text) && /sq ft/.test(geo.text), 'and still read "' + geo.text + '"');
    await shot('01-terrains-dialog.png');
    // a: the menu's Rename, typed text stays, Enter saves
    await page.locator(`[data-tn-menu="${tn}"]`).click(); await page.waitForTimeout(200);
    await page.locator('[data-tn-act="rename"]').click(); await page.waitForTimeout(400);
    const box = () => page.locator(`[data-tn-name-box="${tn}"]`);
    ok(await box().count() === 1 && await box().evaluate((el) => document.activeElement === el), 'Rename opens a box with the keyboard in it');
    await page.keyboard.type('North Pad', { delay: 50 }); await page.waitForTimeout(300);
    const vis = await box().evaluate((el) => { const r = el.getBoundingClientRect(), sm = el.closest('summary').getBoundingClientRect(); return { w: r.width, inside: r.right <= sm.right + 1 && r.left >= sm.left - 1, v: el.value, clipped: el.scrollWidth > el.clientWidth + 1 }; });
    ok(vis.v === 'North Pad' && vis.w > 150 && vis.inside && !vis.clipped, 'while typing: the box is wide enough (' + Math.round(vis.w) + ' px), inside the row, text "' + vis.v + '" whole', vis);
    await page.keyboard.type(' 2', { delay: 50 });   // a space must not fold the row
    ok(await page.locator(`[data-tn="${tn}"]`).evaluate((d) => d.open) && await box().inputValue() === 'North Pad 2', 'a space typed in the box does not fold the row');
    await page.waitForTimeout(500); await shot('02-renaming.png');
    await page.keyboard.press('Enter'); await page.waitForTimeout(400);
    ok(await name() === 'North Pad 2' && await box().count() === 0 && await page.locator(`[data-tn-name="${tn}"]`).textContent() === 'North Pad 2', 'Enter saves it and the row shows the new name');
    await shot('03-renamed.png');
    // b: Esc cancels
    await page.locator(`[data-tn-menu="${tn}"]`).click(); await page.waitForTimeout(200);
    await page.locator('[data-tn-act="rename"]').click(); await page.waitForTimeout(300);
    await page.keyboard.type('Nonsense'); await page.keyboard.press('Escape'); await page.waitForTimeout(300);
    ok(await name() === 'North Pad 2' && await box().count() === 0, 'Esc cancels: the name is as it was');
    // c: leaving the box (clicking elsewhere in the dialog) saves
    await page.locator(`[data-tn-menu="${tn}"]`).click(); await page.waitForTimeout(200);
    await page.locator('[data-tn-act="rename"]').click(); await page.waitForTimeout(300);
    await page.keyboard.type('Gravel pad'); await page.locator('[data-tn-body] > p.cv-note').last().click(); await page.waitForTimeout(400);
    ok(await name() === 'Gravel pad', 'leaving the box saves the name', await name());
    // d: one undo step
    await E(() => window.civilcraft.project.undo()); await page.waitForTimeout(300);
    ok(await name() === 'North Pad 2', 'one Undo puts the previous name back');
    // e: right-click on the row
    await page.locator(`[data-tn="${tn}"] summary`).click({ button: 'right', position: { x: 120, y: 12 } }); await page.waitForTimeout(250);
    await page.locator('[data-tn-act="rename"]').click(); await page.waitForTimeout(300);
    await page.keyboard.press('Control+a'); await page.keyboard.type('Right click name'); await page.keyboard.press('Enter'); await page.waitForTimeout(300);
    ok(await name() === 'Right click name', 'Rename from the right-click menu works the same');
    // f: it is in the saved file
    ok(await E((id) => window.civilcraft.project.toJSON().terrains.find((x) => x.id === id).name, tn) === 'Right click name', 'the name is in the project file');
    await E(() => window.civilcraft.terrains.close());
  }

  if (want('filters')) {
    say('3. Terrain filter buttons');
    const a = await mkLine('N1', [[40, 40, 102], [100, 40, 102]], { tag: 'North Pad' });
    const b = await mkLine('N2', [[100, 40, 102], [100, 100, 102]], { tag: 'North Pad' });
    const tn = await mkTerrain('Pad', []);
    await E((id) => { const p = window.civilcraft.project; p.change('f', (s) => { (s.terrainFilters ||= []).push({ id: p.nextId('tf'), name: 'North Pad', match: { tag: 'North Pad' } }); }); }, tn);
    await E(() => window.civilcraft.command('terrains')); await page.waitForSelector('[data-tn-explorer][open]'); await page.waitForTimeout(300);
    await page.locator(`[data-tn-menu="${tn}"]`).click(); await page.waitForTimeout(200);
    await page.locator('[data-tn-act="filters"]').click(); await page.waitForTimeout(600);
    const add = page.locator('[data-tf-add]'), upd = page.locator('[data-tf-update]');
    ok(await add.textContent().then((x) => x.trim()) === 'Add filter to terrain', 'the first button reads "Add filter to terrain"', await add.textContent());
    ok(await upd.textContent().then((x) => x.trim()) === 'Update terrain', 'the second reads "Update terrain"', await upd.textContent());
    await page.locator('[data-tf-use]').first().check(); await page.waitForTimeout(300);
    await shot('04-filters.png');
    await add.click(); await page.waitForTimeout(500);
    const msg = await page.locator('[data-tf-flash]').first().textContent().catch(() => null);
    const feats = await E((id) => window.civilcraft.project.state.terrains.find((x) => x.id === id).features.length, tn);
    ok(feats === 2, 'it adds the 2 matching lines to the terrain picked above', feats);
    ok(/Pad/.test(msg || ''), 'the result message still names the terrain: "' + msg + '"');
    await shot('05-filters-added.png');
    await E(() => window.civilcraft.terrains.close());
  }

  if (want('slope')) {
    say('4. Slope to surface round an outside corner');
    await openFile(FILE, 'cvnt.civilcraft.json', 100);
    // ground rises 0.02 per foot to the east, +/-0.4 wave; a line at 106 turning left at (100, 40): east, then north
    const L = await mkLine('Edge', [[40, 40, 106], [100, 40, 106], [100, 100, 106]]);
    await E((id) => { document.activeElement?.blur?.(); window.civilcraft.select({ kind: 'feature', id }); }, L); await page.waitForTimeout(500);
    ok(await page.locator('[data-fl-slope]').count() === 1, 'the feature line\'s Properties has the Slope to surface tool');
    await page.locator('[data-fl-slope]').scrollIntoViewIfNeeded();
    await page.selectOption('#cv-fl-sl-side', '1');    // right of travel = the outside of this left turn
    await page.selectOption('#cv-fl-sl-make', 'line');
    await page.fill('#cv-fl-sl-s0', '3:1'); await page.fill('#cv-fl-sl-s1', '3:1');
    await shot('06-slope-properties.png');
    const before = await E(() => window.civilcraft.project.state.features.length);
    await page.click('[data-fl-slope-go]'); await page.waitForTimeout(800);
    const out = await E((n) => { const f = window.civilcraft.project.state.features; const q = f[f.length - 1]; return { n: f.length, name: q.name, pts: q.pts.map((p) => [p.x, p.y, p.z]) }; }, before);
    ok(out.n === before + 1 && out.pts.length > 6, 'a daylight line is made: ' + out.name + ', ' + out.pts.length + ' points', out.n);
    // the largest bend between neighbouring segments: a mitre point turns by 90 degrees; an arc turns by about 10 degrees per step
    const P = out.pts; let worst = 0;
    for (let i = 1; i + 1 < P.length; i++) { const a = Math.atan2(P[i][1] - P[i - 1][1], P[i][0] - P[i - 1][0]), b = Math.atan2(P[i + 1][1] - P[i][1], P[i + 1][0] - P[i][0]); let d = Math.abs(b - a); if (d > Math.PI) d = 2 * Math.PI - d; if (d > 1e-6 && d > worst) worst = d; }
    ok(worst * 180 / Math.PI < 30, 'the daylight line turns by no more than ' + (worst * 180 / Math.PI).toFixed(1) + ' degrees at a vertex (a mitre point would be about 90): the corner is round', worst);
    // and it goes round the corner: points south-east of it (x > 100, y < 40), spread over the arc
    const sw = P.filter((p) => p[0] > 100 && p[1] < 40);
    ok(sw.length >= 5, 'the daylight line has ' + sw.length + ' points round the outside of the corner (south-east of it)', sw.length);
    // the inside of the corner: the left side
    await E((id) => { document.activeElement?.blur?.(); window.civilcraft.select({ kind: 'feature', id }); }, L); await page.waitForTimeout(400);
    await page.selectOption('#cv-fl-sl-side', '-1'); await page.selectOption('#cv-fl-sl-make', 'area');
    await page.click('[data-fl-slope-go]'); await page.waitForTimeout(800);
    const inn = await E(() => { const f = window.civilcraft.project.state.features, q = f[f.length - 1]; return { closed: q.closed, n: q.pts.length, name: q.name }; });
    ok(inn.closed && inn.n >= 6, 'inside corner, "area": a closed outline is made (the slopes cut each other, it no longer folds): ' + inn.name, inn);
    // plan picture of the outside corner
    await E(() => { window.civilcraft.select(null); window.civilcraft.command('fit'); }); await page.waitForTimeout(500);
    const c = await E(() => window.civilcraft.toScreen(100, 40));
    await E(() => { const v = window.civilcraft.project; v.state.display.surface = 'eg'; });
    await page.mouse.move(c.x, c.y); await page.mouse.wheel(0, -900); await page.waitForTimeout(700);
    await shot('07-slope-corner-plan.png');
  }

  if (want('clip')) {
    say('5 and 6. Clip boundaries: a cut like a cookie cutter, and every plan graphic cut at the clip');
    await openFile(FILE, 'cvnt.civilcraft.json', 100);   // a fresh project
    const quad = (x0, y0, x1, y1, z) => [[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]];
    // a pad on sloping ground, a skew clip shape over its top-right corner, a lot (closed design line) over the same shape
    await E(() => { window.civilcraft.project.change('t', (s) => { s.pads.push({ id: 'p1', name: 'Pad A', pts: [{ x: 40, y: 40 }, { x: 100, y: 40 }, { x: 100, y: 100 }, { x: 40, y: 100 }], z: 104, cut: 2, fill: 2 }); }); });
    const shape = await mkLine('Clip', quad(80, 70, 130, 110, 100).map(([x, y, z], i) => [x + (i % 2 ? 10 : 0), y, z]), { closed: true });
    await E((id) => { window.civilcraft.project.change('c', (s) => { s.merge = { order: {}, clips: [{ id: 'cl1', name: 'Clip 1', shape: { kind: 'feature', id }, mode: 'out', targets: null }] }; s.display.surface = 'fg'; s.display.triangles = true; }); }, shape);
    await page.waitForTimeout(900);
    await E(() => window.civilcraft.command('fit')); await page.waitForTimeout(500);
    const g = await E(() => { const p = window.civilcraft.project, gr = p.graded(), a = gr.items.find((x) => x.id === 'p1'); const sf = gr.surface; let wall = 0, sliv = 0; for (const t of sf.triangles()) { const e = [Math.hypot(t[0] - t[3], t[1] - t[4]), Math.hypot(t[3] - t[6], t[4] - t[7]), Math.hypot(t[6] - t[0], t[7] - t[1])], A = Math.abs((t[3] - t[0]) * (t[7] - t[1]) - (t[6] - t[0]) * (t[4] - t[1])) / 2, Lm = Math.max(...e); if (!(A > 1e-12)) continue; if (2 * A / Lm < 0.03) wall++; else if (Lm * Lm / (2 * A) > 60) sliv++; } return { clipped: !!a.clip, outline: !!a.shown?.outline, tris: sf.stats().triangles, wall, sliv }; });
    ok(g.clipped && g.outline, 'the pad is clipped and carries its cut outline', g);
    ok(g.sliv <= 3, 'slivers (aspect over 60) outside the step: ' + g.sliv, g);
    await shot('08-clip-plan.png');
    // plan: the pad's outline must not enter the clip shape. Read what the plan scene drew.
    const drawn = await E(() => { const sc = window.civilcraft.planScene?.(1) || null; return sc ? sc.items.filter((i) => i.layer === 'C-GRAD-PADS' && i.kind === 'poly').length : null; });
    const inside = await E(() => { const p = window.civilcraft.project, s = p.state, sh = p.graded().items.find((x) => x.id === 'p1').shown; const shapePts = s.features.find((f) => f.id === 'f1' || f.name === 'Clip').pts; const dEdge = (x, y) => { let m = 1e9; for (let i = 0; i < shapePts.length; i++) { const a = shapePts[i], b = shapePts[(i + 1) % shapePts.length], dx = b.x - a.x, dy = b.y - a.y, u = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy))); m = Math.min(m, Math.hypot(x - a.x - dx * u, y - a.y - dy * u)); } return m; }; const pin = (x, y) => { if (dEdge(x, y) < 1e-4) return false; let c = false; for (let i = 0, j = shapePts.length - 1; i < shapePts.length; j = i++) { const a = shapePts[i], b = shapePts[j]; if ((a.y > y) !== (b.y > y) && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) c = !c; } return c; }; let n = 0; for (const run of sh.outline) for (const q of run) if (pin(q.x, q.y)) n++; for (const r of sh.rays || []) if (pin((r.x0 + r.x) / 2, (r.y0 + r.y) / 2)) n++; return n; });
    ok(inside === 0, 'no outline point and no slope line of the clipped pad lies inside the clip shape', inside);
    // the 3D view with the triangles drawn
    await page.click('[data-cmd="view3d"]');
    await page.waitForFunction(() => window.civilcraft.view3d?.scene?.meshes.some((m) => m.key === 'fg'), null, { timeout: 40000 });
    await page.waitForTimeout(800);
    for (const k of ['fg', 'triangles']) await E((k) => { const c = document.querySelector(`[data-3d-show="${k}"]`); if (c && !c.checked) c.click(); }, k);
    await page.waitForTimeout(1200);
    const sc = await E(() => { const s = window.civilcraft.view3d.scene; const tl = s.lines.find((l) => l.key === 'fg-tin'); const fgTri = window.civilcraft.project.graded().surface.edges().length / 2; return { tinSegs: tl ? tl.positions.length / 6 : null, allEdges: fgTri, keys: s.lines.map((l) => l.key) }; });
    ok(sc.tinSegs !== null && sc.tinSegs < sc.allEdges, '3D triangles: ' + sc.tinSegs + ' edges drawn of ' + sc.allEdges + ' (the step\'s rungs left out)', sc);
    await E(() => { const v = window.civilcraft.view3d, s = v.scene, L = (q) => [q[0] - s.origin.x, q[1] - s.origin.y, (q[2] - s.origin.z) * s.exag]; v.cam.persp = true; v.cam.target = L([95, 80, 102]); v.cam.eye = L([60, 10, 125]); v.cam.clip?.(); v.view.invalidate?.(); });
    await page.mouse.move(700, 500); await page.mouse.wheel(0, -1); await page.waitForTimeout(900);
    await shot('09-clip-3d.png');
  }

  say(`${pass} passed, ${fail} failed`);
  ok(problems.length === 0, 'no console errors', problems);
} finally { await browser.close(); admin('down'); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
