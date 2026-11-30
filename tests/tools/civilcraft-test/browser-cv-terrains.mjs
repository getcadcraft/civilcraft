#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-cv-terrains.mjs — CivilCraft 0.12 rows CV.5 (stroking), CV.10 (a terrain stands on its own) and CV.6 (tags and filters)
 * in headless Chromium at https://getcadcraft.com/lab/civilcraft (minted test admin, tag cvter; a project made by openText).
 * Run as root:   flock /var/lock/cadcraft-browser.lock timeout 600 node tools/civilcraft-test/browser-cv-terrains.mjs [cv5|cv10|cv6 ...]
 * Shots in tmp/shots/civilcraft-cv-terrains/.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const SHOTS = path.join(REPO, 'tmp/shots/civilcraft-cv-terrains');
fs.mkdirSync(SHOTS, { recursive: true });
const ONLY = process.argv.slice(2);
const want = (k) => !ONLY.length || ONLY.includes(k);
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 600) : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = (cmd) => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), cmd, 'cvter'], { encoding: 'utf8' }) || '{}');
const t0 = Date.now();

const points = [];
{ let n = 1; for (let x = 0; x <= 600; x += 20) for (let y = 0; y <= 200; y += 20) points.push([String(n++), x, y, 100 + 0.01 * x, 'G']); }
const FILE = JSON.stringify({ format: 'civilcraft-project', version: 1, name: 'cvter', units: 'ft', points, seq: 900, alignments: [], pads: [], features: [] });
const FILE_NOGROUND = JSON.stringify({ format: 'civilcraft-project', version: 1, name: 'cvter-noground', units: 'ft', points: [], seq: 900, alignments: [], pads: [], features: [] });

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
  const sel = (id) => E((i) => { document.activeElement?.blur?.(); window.civilcraft.select(i ? { kind: 'feature', id: i } : null); }, id).then(() => page.waitForTimeout(300));
  const mkLine = (name, pts, extra = {}) => E(([name, pts, extra]) => { const p = window.civilcraft.project; const id = p.nextId('f'); p.change('t', (s) => s.features.push({ id, name, pts: pts.map(([x, y, z]) => ({ x, y, z })), closed: false, use: 'off', daylight: false, cut: 2, fill: 3, ...extra })); return id; }, [name, pts, extra]);
  const mkTerrain = (name, features, extra = {}) => E(([name, features, extra]) => { const p = window.civilcraft.project; const id = p.nextId('tn'); p.change('t', (s) => (s.terrains ||= []).push({ id, name, on: true, features, points: [], boundary: null, holes: [], ...extra })); return id; }, [name, features, extra]);
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, n) });
  const T = { page, E, ok, near, sel, mkLine, mkTerrain, shot, openFile, problems, FILE, FILE_NOGROUND, SHOTS };
  const say = (s) => console.log('\n' + s);

  if (want('cv5')) {
    say('CV.5 — stroking interval in a feature line\'s Properties');
    await openFile(FILE, 'cvter.civilcraft.json', 100);
    const long = await mkLine('Long edge', [[0, 0, 100], [500, 0, 105]]);
    const ids = [long];
    ids.push(await mkLine('Dense', Array.from({ length: 101 }, (_, i) => [i * 5, 14, 100 + 0.01 * i * 5])));
    ids.push(await mkLine('End A', [[0, 0, 100], [0, 14, 100]]));
    ids.push(await mkLine('End B', [[500, 0, 105], [500, 14, 105]]));
    const tn = await mkTerrain('Strip', ids);
    const stat = () => E((id) => { const p = window.civilcraft.project, b = p.terrainBuilt(p.state.terrains.find((x) => x.id === id)); let w = 0; for (const t of b.surface.triangles()) { const e = [Math.hypot(t[0] - t[3], t[1] - t[4]), Math.hypot(t[3] - t[6], t[4] - t[7]), Math.hypot(t[6] - t[0], t[7] - t[1])], A = Math.abs((t[3] - t[0]) * (t[7] - t[1]) - (t[6] - t[0]) * (t[4] - t[1])) / 2, L = Math.max(...e); if (A > 1e-9) w = Math.max(w, L * L / (2 * A)); } return { tri: b.stats.triangles, worst: w, z: b.surface.elevationAt(250, 0, 1e-6), f: p.state.features.find((q) => q.id === 'XX') }; }, tn);
    const a0 = await stat();
    ok(a0.worst < 8 && Math.abs(a0.z - 102.5) < 1e-9, 'default (blank = 10 ft): no sliver triangles, elevation exact on the long line (102.5 at 250)', a0);
    await sel(long);
    ok(await page.locator('[data-fl-stroke]').count() === 1, 'Properties has a Stroking interval box');
    ok(await page.locator('[data-fl-stroke]').getAttribute('placeholder') === '10', 'blank shows the default, 10 ft');
    ok(/Blank = 10 ft, 0 = off/.test(await page.locator('[data-fl-stroke-note]').textContent()), 'its note says what blank and 0 mean');
    await shot('cv5-01-properties.png');
    await page.locator('[data-fl-stroke]').fill('0'); await page.locator('[data-fl-stroke]').press('Enter'); await page.waitForTimeout(400);
    ok(await E((id) => window.civilcraft.project.state.features.find((f) => f.id === id).stroke, long) === 0, '0 is saved on the line (off)');
    const a1 = await stat();
    ok(a1.worst > 40 && a1.tri < a0.tri, 'stroking off: the long thin triangles are back (worst aspect ' + a1.worst.toFixed(0) + ', ' + a1.tri + ' triangles vs ' + a0.tri + ')', a1);
    ok(near(a1.z, 102.5, 1e-9), 'the elevation on the line is the same either way');
    await E(() => window.civilcraft.terrains.open?.()); 
    await page.locator('[data-fl-stroke]').fill('25'); await page.locator('[data-fl-stroke]').press('Enter'); await page.waitForTimeout(400);
    const a2 = await stat();
    ok(await E((id) => window.civilcraft.project.state.features.find((f) => f.id === id).stroke, long) === 25 && a2.worst < a1.worst && a2.tri > a1.tri, 'a per-line value of 25: between the two (' + a2.tri + ' triangles, worst ' + a2.worst.toFixed(1) + ')', a2);
    await page.locator('[data-fl-stroke]').fill(''); await page.locator('[data-fl-stroke]').press('Enter'); await page.waitForTimeout(400);
    ok(await E((id) => 'stroke' in window.civilcraft.project.state.features.find((f) => f.id === id), long) === false, 'blank takes the override off again (back to the default)');
    ok((await stat()).tri === a0.tri, 'and the terrain is as it was');
    await page.locator('[data-fl-stroke]').fill('abc'); await page.locator('[data-fl-stroke]').press('Enter'); await page.waitForTimeout(300);
    ok(await page.locator('[data-fl-stroke][aria-invalid="true"]').count() === 1, 'text that is not a number is refused');
    await E(() => window.civilcraft.project.undo()); await page.waitForTimeout(200);
    // saved in the file, the line still has 2 vertices
    await page.locator('[data-fl-stroke]').fill('7'); await page.locator('[data-fl-stroke]').press('Enter'); await page.waitForTimeout(300);
    const fl = await E((id) => { const f = window.civilcraft.project.toJSON().features.find((q) => q.id === id); return { n: f.pts.length, stroke: f.stroke }; }, long);
    ok(fl.n === 2 && fl.stroke === 7, 'the project file has the line with its 2 vertices (the hidden ones are not stored) and the interval 7', fl);
    await E(() => window.civilcraft.command('terrains')); await page.waitForSelector('[data-tn-explorer][open]'); await page.waitForTimeout(300);
    await page.locator(`[data-tn="${tn}"] summary`).click(); await page.waitForTimeout(300);
    await shot('cv5-02-terrain-stroked.png');
    await E(() => window.civilcraft.terrains.close());
  }

  if (want('cv10')) {
    const plane = (x, y) => 90 + 0.02 * (x - 100) + 0.01 * (y - 40);
    const quad = async (nm, x0, y0, w, h, zf) => { const ids = []; const c = [[x0, y0], [x0 + w, y0], [x0 + w, y0 + h], [x0, y0 + h]]; for (let i = 0; i < 4; i++) { const a = c[i], b = c[(i + 1) % 4]; ids.push(await mkLine(nm + ' ' + (i + 1), [[a[0], a[1], zf(a[0], a[1])], [b[0], b[1], zf(b[0], b[1])]])); } return ids; };
    const getFile = () => E(() => window.civilcraft.project.state.terrains.map((t) => ({ id: t.id, name: t.name, contours: t.contours, view3d: t.view3d })));
    const own = async (label, gnd) => {
      const tid = await mkTerrain('Pond', await quad('Pond', 100, 40, 200, 100, plane));
      const tid2 = await mkTerrain('Lot', await quad('Lot', 100, 40, 200, 100, () => 100));
      await E(() => window.civilcraft.command('terrains')); await page.waitForSelector('[data-tn-explorer][open]'); await page.waitForTimeout(400);
      await page.locator(`[data-tn="${tid}"] summary`).click(); await page.waitForTimeout(300);
      ok(await page.locator(`[data-tn-own="${tid}"]`).isVisible(), label + ': the terrain row has a "Shown on its own" group');
      ok(await page.locator(`[data-tn-stats="${tid}"]`).textContent().then((x) => /triangles/.test(x) && /20,000(\.0)? sq ft/.test(x) && /90\.00 to 95\.00/.test(x)), label + ': the row shows its triangles, area 20,000 sq ft and elevations from its own surface', await page.locator(`[data-tn-stats="${tid}"]`).textContent());
      ok(await page.locator(`[data-tn-contours="${tid}"]`).isChecked() === false && await page.locator(`[data-tn-3d="${tid}"]`).isChecked() === false, label + ': both switches start off');
      const egTri0 = await E(() => window.civilcraft.project.eg().surface?.stats().triangles ?? null);
      const fgTri0 = await E(() => window.civilcraft.project.graded().surface?.stats().triangles ?? null);
      const n0 = await E(() => window.civilcraft.terrains.sceneItems(10).length);
      ok(n0 === 0, label + ': nothing drawn on the plan while the switch is off');
      await page.locator(`[data-tn-contours="${tid}"]`).check(); await page.waitForTimeout(500);
      const st = (await getFile()).find((q) => q.id === tid);
      ok(st.contours === true, label + ': ticking Contours is saved on the terrain');
      const n1 = await E(() => window.civilcraft.terrains.sceneItems(10));
      const zs = [...new Set(n1.filter((i) => i.kind === 'poly').map((i) => i.elev))].sort((a, b) => a - b);
      ok(zs.length >= 4 && zs[0] >= 90 && zs[zs.length - 1] <= 95, label + ': the terrain\'s own contours are on the plan (' + zs.length + ' levels ' + zs[0] + ' to ' + zs[zs.length - 1] + ')', zs);
      const interval = await E(() => window.civilcraft.project.state.display.interval);
      ok(zs.every((z) => Math.abs(z / interval - Math.round(z / interval)) < 1e-9), label + ': at the display interval (' + interval + ')');
      await E(() => window.civilcraft.command('fit'));
      await page.waitForTimeout(500);
      await shot('cv10-' + label + '-01-plan-contours.png');
      ok(await E(() => window.civilcraft.project.eg().surface?.stats().triangles ?? null) === egTri0 && await E(() => window.civilcraft.project.graded().surface?.stats().triangles ?? null) === fgTri0, label + ': the existing ground and the merged proposed surface are unchanged by the switch');
      // 3D
      await page.locator(`[data-tn-3d="${tid}"]`).check(); await page.waitForTimeout(500);
      await E(async () => { await window.civilcraft.show3D(true); }); await page.waitForFunction(() => window.civilcraft.view3d?.scene?.meshes, null, { timeout: 30000 }); await page.waitForTimeout(1500);
      const sc = await E(() => { const s = window.civilcraft.view3d.scene; return { keys: s.meshes.map((m) => m.key), lines: s.lines.map((l) => l.key), tris: s.counts.triangles, bbox: !!s.bbox }; });
      ok(sc.keys.includes('tn:' + tid) && !sc.keys.includes('tn:' + tid2), label + ': the 3D scene has this terrain\'s own mesh (and not the one that is not switched on)', sc);
      ok(sc.lines.some((k) => k.startsWith('tn:' + tid)), label + ': and its contours', sc.lines);
      if (!gnd) ok(sc.keys.length === 1 && sc.bbox, label + ': with no existing ground the terrain is the whole 3D scene');
      await shot('cv10-' + label + '-02-3d.png');
      await E(() => window.civilcraft.show3D(false)); await page.waitForTimeout(300);
      // export
      await page.click(`[data-tn-menu="${tid}"]`);
      const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-tn-popup] [data-tn-act="export"]')]);
      const file = fs.readFileSync(await dl.path(), 'utf8');
      ok(/\.xml$/.test(dl.suggestedFilename()) && /Pond/.test(dl.suggestedFilename()), label + ': the download is an .xml named for the terrain (' + dl.suggestedFilename() + ')');
      ok((file.match(/<Surface /g) || []).length === 1 && /<Surface name="Pond"/.test(file) && !/<CgPoint /.test(file) && !/<Alignment /.test(file), label + ': LandXML holds the one terrain and nothing else (no ground points, no alignments)');
      const back = await E((x) => { return import(new URL('landxml.js', document.querySelector('script[type=module][src*="civilcraft/dev/"]')?.src || location.origin + '/assets/apps/civilcraft/dev/civilcraft.js').href).then((m) => { const r = m.readLandXml(x); return { n: r.surfaces.length, faces: r.surfaces[0].faces.length, pts: r.surfaces[0].pts.length, name: r.surfaces[0].name }; }); }, file);
      const bt = await E((id) => { const p = window.civilcraft.project; return p.terrainBuilt(p.state.terrains.find((q) => q.id === id)).stats; }, tid);
      ok(back.n === 1 && back.faces === bt.triangles && back.pts === bt.points, label + ': the app reads the file back: 1 surface, ' + back.faces + ' triangles, ' + back.pts + ' points', back);
      ok(await page.locator(`[data-tn-flash="ok"]`).isVisible(), label + ': the panel says it was saved');
      // volume
      await page.click(`[data-tn-menu="${tid}"]`);
      ok(await page.locator(`[data-tn-popup] [data-tn-act="volume:${tid2}"]`).count() === 1, label + ': the menu offers Cut and fill to Lot');
      await page.click(`[data-tn-popup] [data-tn-act="volume:${tid2}"]`); await page.waitForTimeout(400);
      const vol = await E(() => window.civilcraft.terrains.lastVolume());
      // Pond runs 90..95 over the plan, Lot flat 100: fill = mean(100 - z) x area = (100 - 92.5) x 20,000 = 150,000 (mean of the plane is 92.5)
      ok(vol && Math.abs(vol.fill - 150000) < 1 && vol.cut === 0, label + ': cut and fill from Pond to Lot: fill 150,000 cu ft (' + vol?.fill + '), no cut', vol);
      ok(/fill/.test(await page.locator('[data-tn-flash]').textContent()) && /yd/.test(await page.locator('[data-tn-flash]').textContent()), label + ': said in the panel in cubic yards', await page.locator('[data-tn-flash]').textContent());
      await shot('cv10-' + label + '-03-explorer.png');
      // undo is one step
      await page.locator(`[data-tn-contours="${tid}"]`).uncheck(); await page.waitForTimeout(300);
      ok((await getFile()).find((q) => q.id === tid).contours === undefined, label + ': unticking takes it off the terrain');
      await E(() => window.civilcraft.project.undo()); await page.waitForTimeout(300);
      ok((await getFile()).find((q) => q.id === tid).contours === true, label + ': one undo puts the switch back');
      await E(() => window.civilcraft.terrains.close()); await E(() => window.civilcraft.command('fit')); await page.waitForTimeout(600);
      ok(await E(() => document.querySelector('[data-hint]') ? document.querySelector('[data-hint]').hidden : true), label + ': the "Start with survey points" card is not in the way once there is a terrain');
      await shot('cv10-' + label + '-04-plan-explorer-closed.png');
    };
    say('CV.10 — a terrain on its own, existing ground present');
    await openFile(FILE, 'cvter-a.civilcraft.json', 100);
    await own('ground', true);
    say('CV.10 — a project with NO existing ground and terrains only');
    await page.reload({ waitUntil: 'networkidle' });   // a fresh page: the 3D view keeps its last scene when a new file has the same version number
    while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(150); }
    await page.waitForFunction(() => window.civilcraft?.project);
    await openFile(FILE_NOGROUND, 'cvter-b.civilcraft.json', 0);
    ok(await E(() => window.civilcraft.project.points.length === 0 && !window.civilcraft.project.eg().surface), 'the project has no points and no existing ground');
    await own('noground', false);
    ok(await E(() => !window.civilcraft.project.eg().surface && !window.civilcraft.project.graded().surface), 'still no ground and no proposed surface: the terrain stood on its own');
  }

  if (want('cv6')) {
    say('CV.6 — tags and filters');
    await page.reload({ waitUntil: 'networkidle' });
    while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(150); }
    await page.waitForFunction(() => window.civilcraft?.project);
    await openFile(FILE, 'cvter-c.civilcraft.json', 100);
    const st = () => E(() => { const p = window.civilcraft.project.state; return { f: p.features.map((x) => ({ id: x.id, name: x.name, tag: x.tag, use: x.use })), tn: p.terrains.map((x) => ({ id: x.id, features: x.features, filters: x.filters })), flt: p.terrainFilters || [] }; });
    const l1 = await mkLine('Pond N', [[100, 40, 95], [200, 40, 95]], { use: 'eg' });
    const l2 = await mkLine('Pond S', [[100, 100, 96], [200, 100, 96]]);
    const l3 = await mkLine('Pond toe', [[100, 60, 94], [200, 60, 94]]);
    const l4 = await mkLine('Road CL', [[300, 150, 110], [400, 150, 110]]);
    const l5 = await mkLine('Berm', [[120, 50, 99], [180, 50, 99]]);
    const tn = await mkTerrain('Pond', []);
    // a tag typed in Properties
    await sel(l1);
    ok(await page.locator('[data-fl-tag]').count() === 1, 'Properties has a Tag box');
    await page.locator('[data-fl-tag]').fill('Pond 1'); await page.locator('[data-fl-tag]').press('Tab'); await page.waitForTimeout(300);
    ok((await st()).f.find((f) => f.id === l1).tag === 'Pond 1', 'the tag is saved on the feature line');
    await shot('cv6-01-tag-in-properties.png');
    await E(([a, b, c]) => { const p = window.civilcraft.project; p.change('tags', (s) => { for (const [id, tag] of [[a, 'Pond 1'], [b, 'Pond 1'], [c, 'Pond 10']]) s.features.find((f) => f.id === id).tag = tag; }); }, [l1, l2, l3]);
    await sel(l2); await page.locator('[data-fl-tag]').fill(''); await page.locator('[data-fl-tag]').press('Tab'); await page.waitForTimeout(300);
    ok(!('tag' in (await E((id) => window.civilcraft.project.state.features.find((f) => f.id === id), l2))), 'an empty tag takes the key off the line');
    await E((id) => window.civilcraft.project.change('tag', (s) => { s.features.find((f) => f.id === id).tag = 'Pond 1'; }), l2);
    // the menu
    await E(() => window.civilcraft.command('terrains')); await page.waitForSelector('[data-tn-explorer][open]'); await page.waitForTimeout(400);
    await page.click(`[data-tn-menu="${tn}"]`);
    ok(await page.locator('[data-tn-popup] [data-tn-act="filter-add"]').isVisible() && await page.locator('[data-tn-popup] [data-tn-act="filters"]').isVisible(), 'the terrain menu has "Add by filter…" and "Filters…"');
    ok(await page.locator('[data-tn-popup] [data-tn-act="filter-update"]').isDisabled(), '"Update from its filters" is off while no filter has fed the terrain');
    await page.click('[data-tn-popup] [data-tn-act="filter-add"]'); await page.waitForSelector('[data-tf-dialog]'); await page.waitForTimeout(300);
    ok(await page.locator('[data-tf-target]').inputValue() === tn, 'the panel opens with this terrain chosen');
    ok(await page.locator('[data-tf-empty]').isVisible(), 'no filters yet');
    // new filter: tag exactly "Pond 1"
    await page.click('[data-tf-new]');
    await page.locator('[data-tf-save]').click(); await page.waitForTimeout(200);
    ok(await page.locator('[data-tf-flash="error"]').isVisible(), 'a filter with no condition is refused, said');
    await page.click('[data-tf-new]');
    await page.locator('[data-tf-name]').fill('Pond 1 lines'); await page.locator('[data-tf-tag]').fill('Pond 1'); await page.locator('[data-tf-tag-exact]').check();
    await page.click('[data-tf-save]'); await page.waitForTimeout(400);
    let S = await st();
    ok(S.flt.length === 1 && S.flt[0].name === 'Pond 1 lines' && S.flt[0].match.tag === 'Pond 1' && S.flt[0].match.tagExact === true, 'the filter is saved in the project', S.flt);
    const fid = S.flt[0].id;
    ok(/2 lines match/.test(await page.locator(`[data-tf-count="${fid}"]`).textContent()), 'its row says 2 lines match (Pond 10 is not "Pond 1" exactly)', await page.locator(`[data-tf-count="${fid}"]`).textContent());
    await shot('cv6-02-filters-panel.png');
    ok(!/\bnull\b|undefined/.test(await page.locator('[data-tf-dialog]').innerText()), 'the panel shows no stray "null" or "undefined" text');
    ok(await page.locator(`[data-tf-use="${fid}"]`).isChecked() && await page.locator('[data-tf-add]').isEnabled(), 'a filter just saved is ticked, so Add is ready');
    const v0 = await E(() => window.civilcraft.project.version);
    await page.click('[data-tf-add]'); await page.waitForTimeout(400);
    S = await st();
    ok(S.tn[0].features.length === 2 && S.tn[0].features.includes(l1) && S.tn[0].features.includes(l2) && S.tn[0].filters?.join() === fid, 'two lines added to the terrain, and the terrain remembers the filter', S.tn);
    ok(S.f.find((f) => f.id === l1).use === 'off', 'a line that shaped the existing ground now only draws (the terrain carries it)');
    ok(/Added 2 lines to Pond/.test(await page.locator('[data-tf-flash]').textContent()), 'the panel says so', await page.locator('[data-tf-flash]').textContent());
    ok(await E(() => window.civilcraft.project.version) === v0 + 1, 'one undo step for the add (one version step)');
    await page.click('[data-tf-undo]'); await page.waitForTimeout(300);
    S = await st();
    ok(S.tn[0].features.length === 0 && !S.tn[0].filters && S.flt.length === 1, 'one undo takes the add back whole (lines and remembered filter); the saved filter stays');
    await page.locator(`[data-tf-use="${fid}"]`).check().catch(() => {}); await page.click('[data-tf-add]'); await page.waitForTimeout(300);
    ok((await st()).tn[0].features.length === 2, 'add again');
    await page.click('[data-tf-add]'); await page.waitForTimeout(300);
    ok((await st()).tn[0].features.length === 2 && /already has all 2/.test(await page.locator('[data-tf-flash]').textContent()), 'adding again adds nothing twice, said');
    // update after a new line
    const l6 = await mkLine('Pond W', [[100, 80, 95], [200, 80, 95]], { tag: 'Pond 1' });
    const l7 = await mkLine('Elsewhere', [[300, 80, 95], [350, 80, 95]], { tag: 'Road' });
    await page.waitForTimeout(300);
    ok(/1 not yet in Pond/.test(await page.locator(`[data-tf-count="${fid}"]`).textContent()), 'the row now says 1 line is not yet in the terrain', await page.locator(`[data-tf-count="${fid}"]`).textContent());
    await page.click(`[data-tn-menu="${tn}"]`);
    ok(await page.locator('[data-tn-popup] [data-tn-act="filter-update"]').isEnabled() && /Update from its filters \(1\)/.test(await page.locator('[data-tn-popup] [data-tn-act="filter-update"]').textContent()), 'now the menu offers Update from its filters (1)');
    const v1 = await E(() => window.civilcraft.project.version);
    await page.click('[data-tn-popup] [data-tn-act="filter-update"]'); await page.waitForTimeout(400);
    S = await st();
    ok(S.tn[0].features.length === 3 && S.tn[0].features[2] === l6 && !S.tn[0].features.includes(l7), 'Update added just the new matching line', S.tn[0].features);
    ok(await E(() => window.civilcraft.project.version) === v1 + 1, 'one undo step for the update');
    ok(/added 1 new line/i.test(await page.locator('[data-tn-flash]').textContent()), 'the explorer says so', await page.locator('[data-tn-flash]').textContent());
    await page.click(`[data-tn-menu="${tn}"]`); await page.click('[data-tn-popup] [data-tn-act="filter-update"]'); await page.waitForTimeout(300);
    S = await st();
    ok(S.tn[0].features.length === 3 && new Set(S.tn[0].features).size === 3 && /Nothing new/.test(await page.locator('[data-tn-flash]').textContent()) && await E(() => window.civilcraft.project.version) === v1 + 1, 'Update again: nothing new, no duplicates, no undo step made');
    ok(/Filters: Pond 1 lines/.test(await page.locator(`[data-tn-filters="${tn}"]`).textContent()), 'the terrain row lists the filters that fed it');
    await shot('cv6-03-explorer-after-update.png');
    // elevation filter + box filter + closed-line filter through the editor
    await page.click(`[data-tn-menu="${tn}"]`); await page.click('[data-tn-popup] [data-tn-act="filters"]'); await page.waitForSelector('[data-tf-dialog]');
    await page.click('[data-tf-new]'); await page.locator('[data-tf-name]').fill('Low'); await page.locator('[data-tf-zmin]').fill('93'); await page.locator('[data-tf-zmax]').fill('95.5');
    await page.click('[data-tf-save]'); await page.waitForTimeout(300);
    S = await st(); const low = S.flt.find((f) => f.name === 'Low');
    ok(low && low.match.zMin === 93 && low.match.zMax === 95.5, 'an elevation filter 93 to 95.5 saved');
    ok(/4 lines match/.test(await page.locator(`[data-tf-count="${low.id}"]`).textContent()), 'it matches Pond N, Pond W, Pond toe and Elsewhere (the whole line within 93 to 95.5): 4', await page.locator(`[data-tf-count="${low.id}"]`).textContent());
    await page.click('[data-tf-new]'); await page.locator('[data-tf-name]').fill('Box'); await page.selectOption('[data-tf-area]', 'box');
    await page.locator('[data-tf-box="x0"]').fill('90'); await page.locator('[data-tf-box="y0"]').fill('45'); await page.locator('[data-tf-box="x1"]').fill('210'); await page.locator('[data-tf-box="y1"]').fill('105');
    await page.click('[data-tf-save]'); await page.waitForTimeout(300);
    S = await st(); const box = S.flt.find((f) => f.name === 'Box');
    ok(box && box.match.area.kind === 'box' && box.match.area.x0 === 90 && box.match.area.y1 === 105, 'a box filter saved');
    ok(/4 lines match/.test(await page.locator(`[data-tf-count="${box.id}"]`).textContent()), 'the box (90,45 to 210,105) holds Pond S, Pond toe, Berm and Pond W: 4', await page.locator(`[data-tf-count="${box.id}"]`).textContent());
    // a closed line as the area
    const ring = await E(() => { const p = window.civilcraft.project; const id = p.nextId('f'); p.change('ring', (s) => s.features.push({ id, name: 'Site ring', pts: [[90, 30], [210, 30], [210, 70], [90, 70]].map(([x, y]) => ({ x, y, z: 100 })), closed: true, use: 'off', daylight: false, cut: 2, fill: 3 })); return id; });
    await page.waitForTimeout(300);
    await page.click('[data-tf-new]'); await page.locator('[data-tf-name]').fill('In ring'); await page.selectOption('[data-tf-area]', 'line'); await page.selectOption('[data-tf-area-line]', ring);
    await page.click('[data-tf-save]'); await page.waitForTimeout(300);
    S = await st(); const inRing = S.flt.find((f) => f.name === 'In ring');
    ok(/3 lines match/.test(await page.locator(`[data-tf-count="${inRing.id}"]`).textContent()), 'inside the closed line (90,30 to 210,70): Pond N, Pond toe, Berm = 3 (the ring itself is not counted)', await page.locator(`[data-tf-count="${inRing.id}"]`).textContent());
    // edit a filter, name clash
    await page.click(`[data-tf-edit="${low.id}"]`); await page.locator('[data-tf-name]').fill('Box'); await page.click('[data-tf-save]'); await page.waitForTimeout(200);
    ok(await page.locator('[data-tf-flash="error"]').isVisible() && /already exists/.test(await page.locator('[data-tf-flash]').textContent()), 'a name that is taken is refused');
    await page.locator('[data-tf-name]').fill('Low ground'); await page.locator('[data-tf-zmax]').fill('96'); await page.click('[data-tf-save]'); await page.waitForTimeout(300);
    S = await st(); ok(S.flt.find((f) => f.id === low.id).name === 'Low ground' && S.flt.find((f) => f.id === low.id).match.zMax === 96, 'editing a filter changes it in place');
    await shot('cv6-04-four-filters.png');
    // box picked on the plan with two clicks
    await page.click('[data-tf-new]'); await page.selectOption('[data-tf-area]', 'box'); await page.click('[data-tf-box-pick]');
    await page.click('[data-tf-dialog] [data-fp-dock="left"]'); await page.waitForTimeout(400);
    const at = (x, y) => E(([x, y]) => window.civilcraft.toScreen(x, y), [x, y]);
    await E(() => window.civilcraft.command('fit')); await page.waitForTimeout(400);
    const a1 = await at(95, 35), a2 = await at(205, 110);
    await page.mouse.click(a1.x, a1.y); await page.waitForTimeout(250); await page.mouse.click(a2.x, a2.y); await page.waitForTimeout(400);
    const bx = await page.evaluate(() => [...document.querySelectorAll('[data-tf-box]')].map((i) => Number(i.value)));
    ok(Math.abs(bx[0] - 95) < 12 && Math.abs(bx[1] - 35) < 12 && Math.abs(bx[2] - 205) < 12 && Math.abs(bx[3] - 110) < 12 && bx[0] < bx[2] && bx[1] < bx[3], 'two clicks on the plan fill the box corners, as the plan snaps them (' + bx.map((v) => v.toFixed(1)).join(', ') + ' for clicks at 95,35 and 205,110)', bx);
    await page.click('[data-tf-cancel]');
    // delete
    await page.click(`[data-tf-delete="${box.id}"]`); await page.waitForTimeout(300);
    ok(!(await st()).flt.some((f) => f.id === box.id), 'delete removes a filter');
    await page.click(`[data-tf-delete="${fid}"]`); await page.waitForTimeout(300);
    S = await st();
    ok(!S.flt.some((f) => f.id === fid) && !S.tn[0].filters && /no longer feeds 1/.test(await page.locator('[data-tf-flash]').textContent()), 'deleting the filter that fed the terrain takes it off the terrain\'s list, said', await page.locator('[data-tf-flash]').textContent());
    await page.click('[data-tf-undo]'); await page.waitForTimeout(300);
    S = await st(); ok(S.flt.some((f) => f.id === fid) && S.tn[0].filters?.join() === fid, 'one undo brings the filter and the terrain\'s memory of it back');
    // export
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-tf-export]')]);
    const txt = fs.readFileSync(await dl.path(), 'utf8'); const jj = JSON.parse(txt);
    ok(dl.suggestedFilename() === 'terrain-filters.json' && jj.format === 'cadcraft-terrain-filters' && jj.filters.length === S.flt.length && txt.length < 5000, 'Export gives a small JSON file (' + txt.length + ' bytes, ' + jj.filters.length + ' filters)');
    await page.click('[data-tf-lib-save]'); await page.waitForTimeout(200);
    ok(await E(() => JSON.parse(localStorage.getItem('cc-civil-tn-filters')).length) === S.flt.length, 'Save to my library keeps them in this browser (localStorage)');
    // save and reopen: the terrain remembers, Update still works
    const saved = await E(() => JSON.stringify(window.civilcraft.project.toJSON()));
    await E(() => window.civilcraft.terrains.close());
    await openFile(saved, 'cvter-c2.civilcraft.json', 100);
    S = await st();
    ok(S.flt.length === jj.filters.length && S.tn[0].filters?.join() === fid && S.f.find((f) => f.id === l1).tag === 'Pond 1', 'the project file brings back the filters, the terrain\'s remembered filters and the tags');
    await mkLine('Pond new', [[100, 90, 95]].concat([[150, 90, 95]]), { tag: 'Pond 1' });
    await E(() => window.civilcraft.command('terrains')); await page.waitForSelector('[data-tn-explorer][open]');
    await page.click(`[data-tn-menu="${tn}"]`); await page.click('[data-tn-popup] [data-tn-act="filter-update"]'); await page.waitForTimeout(400);
    ok((await st()).tn[0].features.length === 4, 'after reopening, Update adds the line drawn since (4 lines now)');
    await E(() => window.civilcraft.terrains.close());
    // import into another project, with no filters of its own
    await openFile(FILE_NOGROUND, 'cvter-d.civilcraft.json', 0);
    await E(() => window.civilcraft.terrains.filters.open());
    ok(await page.locator('[data-tf-empty]').isVisible(), 'another project: no filters');
    await page.setInputFiles('[data-tf-import-input]', { name: 'terrain-filters.json', mimeType: 'application/json', buffer: Buffer.from(txt) }); await page.waitForTimeout(500);
    const imported = await E(() => (window.civilcraft.project.state.terrainFilters || []).map((f) => ({ id: f.id, name: f.name, area: f.match.area?.kind || null })));
    ok(imported.length === jj.filters.length - 1 && imported.every((f) => /^tf\d+$/.test(f.id)) && new Set(imported.map((f) => f.id)).size === imported.length, 'Import brings them in with this project\'s own ids (' + imported.length + ')', imported);
    ok(!imported.some((f) => f.area === 'line') && imported.every((f) => f.name !== 'In ring'), 'the filter that was only "inside a closed line" is left out (that line is not in this project) and the panel says so');
    ok(/Added \d+ filters/.test(await page.locator('[data-tf-flash]').textContent()), 'the panel says how many came in');
    await page.setInputFiles('[data-tf-import-input]', { name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('not json') }); await page.waitForTimeout(300);
    ok(await page.locator('[data-tf-flash="error"]').isVisible() && (await E(() => window.civilcraft.project.state.terrainFilters.length)) === imported.length, 'a file that is not JSON is refused, nothing added');
    await shot('cv6-05-imported.png');
    await E(() => window.civilcraft.project.undo()); await page.waitForTimeout(300);
    await E(() => window.civilcraft.project.undo()); await page.waitForTimeout(300);
    ok(!(await E(() => window.civilcraft.project.state.terrainFilters?.length)), 'one undo for the import (twice here: the refused file made no step)');
    // library, in a fresh page of the same browser
    await page.reload({ waitUntil: 'networkidle' });
    while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(150); }
    await page.waitForFunction(() => window.civilcraft?.project);
    await openFile(FILE_NOGROUND, 'cvter-e.civilcraft.json', 0);
    await E(() => window.civilcraft.terrains.filters.open());
    await page.click('[data-tf-lib-load]'); await page.waitForTimeout(400);
    const libN = await E(() => window.civilcraft.project.state.terrainFilters?.length || 0);
    ok(libN === 2, 'Add from my library: ' + libN + ' filters (Pond 1 lines and Low ground; the closed-line one is left out) in a project that had none, in a fresh page of the same browser');
    await page.click('[data-tf-lib-load]'); await page.waitForTimeout(300);
    ok((await E(() => window.civilcraft.project.state.terrainFilters.length)) === libN, 'again: the same ones are not added twice');
    await E(() => window.civilcraft.terrains.filters.close());
  }

  ok(problems.length === 0, 'no console errors', problems);
} finally { await browser.close(); admin('down'); }
console.log(`\n${pass} passed, ${fail} failed (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
process.exit(fail ? 1 : 0);
