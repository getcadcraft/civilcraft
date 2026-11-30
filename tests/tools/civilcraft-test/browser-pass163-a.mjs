#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-pass163-a.mjs — CivilCraft lab pass 163, bugs 1, 2 and 5 in headless Chromium at https://getcadcraft.com/lab/civilcraft:
 *   1  a radius typed in the Vertices table at a plain vertex is a fillet with that vertex as the PI (PC/PT on the tangents), the
 *      PI row shows the radius of an existing curve, emptying removes it, one undo, a radius that does not fit is refused;
 *   2  Terrains explorer > Terrain template... lays a terrain template on the terrain, shape = its exterior boundary (by terrain id);
 *      no boundary says so in the panel;
 *   5  the Terrains panel is dragged by its header, kept on screen, remembered, docks right / left and floats again; not a <dialog>.
 * Run as root; minted session (tag sg2168).   flock /var/lock/cadcraft-browser.lock timeout 600 node tools/civilcraft-test/browser-pass163-a.mjs
 * Shots in tmp/shots/civilcraft-pass163-a/.
 */
/**
 * browser-pass163-a.mjs — CivilCraft lab pass 163 fixes (bugs 1, 2 and 5) in headless Chromium at
 * https://getcadcraft.com/lab/civilcraft: the Feature line tool's curve mode (tangent curves by PI, the radius typed in the
 * curve bar and taken from a point, back to tangents with C), the radius changed and a curve taken out in Properties, a PI
 * dragged on the plan, a broken-back curve found and made tangent; then trim / extend / break / join / reverse, and terrains:
 * the explorer and its right-click menu, lines and boundaries added, the terrain laid into the proposed surface, drawing a
 * line straight into a terrain, empty and delete, save and reopen.
 * Run as root; minted session (tag sg2168).   node tools/civilcraft-test/browser-fl-terrains.mjs   Shots in tmp/shots/civilcraft-pass163-a/.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const SHOTS = path.join(REPO, 'tmp/shots/civilcraft-pass163-a');
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 600) : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = (cmd) => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), cmd, 'sg2168'], { encoding: 'utf8' }) || '{}');

const points = [];
{ let n = 1; for (let x = 0; x <= 400; x += 20) for (let y = 0; y <= 300; y += 20) points.push([String(n++), x, y, 100, 'G']); }
const FILE = JSON.stringify({ format: 'civilcraft-project', version: 1, name: 'sg2168', units: 'ft', points, seq: 900, alignments: [], pads: [], features: [] });

admin('up');
const sess = admin('session');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); } catch { /* */ } });   // Properties shows every section; no "New here?" offer (it sits over the corner the explorer's menu opens in)
  await ctx.addCookies([{ name: sess.name, value: sess.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  page.on('dialog', (d) => d.accept());
  await page.goto(BASE + '/lab/civilcraft', { waitUntil: 'networkidle' });
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(150); }
  await page.waitForFunction(() => window.civilcraft?.project);
  await page.evaluate(async (f) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(f, 'sg2168.civilcraft.json'); }, FILE);
  await page.waitForFunction(() => window.civilcraft.project.points.length > 50);
  await page.waitForTimeout(600);
  if (await page.$('.nh-offer [data-k="no"]')) { await page.click('.nh-offer [data-k="no"]'); await page.waitForTimeout(200); }   // the "New here?" offer sits over the corner the explorer's menu opens in
  const near = (a, b, e = 1e-3) => Number.isFinite(a) && Math.abs(a - b) <= e;
  const PX = 1e-3;   // a click lands on a whole pixel: a few millionths of a foot from the place asked for at this zoom
  const E = (fn, arg) => page.evaluate(fn, arg);
  // off the 20 ft point grid, so a click is not taken by a survey point
  const at = (x, y) => E(([x, y]) => window.civilcraft.toScreen(x, y), [x, y]);
  const click = async (x, y, opts) => { const p = await at(x, y); await page.mouse.move(p.x, p.y); await page.mouse.click(p.x, p.y, opts); await page.waitForTimeout(120); };
  const feats = () => E(() => window.civilcraft.project.state.features.map((f) => ({ id: f.id, name: f.name, closed: f.closed, use: f.use, pts: f.pts })));
  const status = () => E(() => [...document.querySelectorAll('[data-status]')].map((x) => x.textContent).join(' | '));
  const sel = (id) => E((i) => { document.activeElement?.blur?.(); window.civilcraft.select(i ? { kind: 'feature', id: i } : null); }, id).then(() => page.waitForTimeout(300));
  const focusPlan = () => E(() => document.querySelector('[data-over]').focus());
  const type = async (loc, v) => { await loc.fill(String(v)); await loc.press('Enter'); await page.waitForTimeout(400); };
  const tangent = (id) => E(async (i) => { const m = await import(new URL('featureline-pi.js', [...document.querySelectorAll('script[type=module]')].map((s) => s.src).find((s) => /civilcraft\/dev\//.test(s)) || location.origin + '/assets/apps/civilcraft/dev/civilcraft.js').href); const f = window.civilcraft.project.state.features.find((x) => x.id === i); return { bad: m.nonTangent(f).length, nodes: m.nodesOf(f).map((d) => ({ curve: d.curve, x: d.x, y: d.y, r: d.r })) }; }, id);

  const byName = async (n) => (await feats()).find((f) => f.name === n);
  const nodes = (id) => tangent(id);
  const mkLine = (name, pts, closed) => E(([name, pts, closed]) => { const p = window.civilcraft.project; p.change('t', (s) => s.features.push({ id: p.nextId('f'), name, pts: pts.map(([x, y, z]) => ({ x, y, z })), closed, use: 'off', daylight: false, cut: 2, fill: 3 })); }, [name, pts, closed]);

  console.log('\nBug 1 — radius in the Vertices table = a fillet at the vertex as PI');
  await mkLine('Road', [[30, 30, 100], [130, 30, 100], [130 + 100 * Math.cos(Math.PI / 3), 30 + 100 * Math.sin(Math.PI / 3), 100]], false);
  const road = (await byName('Road')).id;
  await sel(road);
  ok(await page.locator('[data-fl-table] [data-fl-row]').count() === 3, 'the Vertices table lists the three vertices');
  ok(await page.locator('[data-fl-row="0"] [data-fl-v-r]').count() === 0 && await page.locator('[data-fl-row="2"] [data-fl-v-r]').count() === 0, 'the end vertices have no radius box');
  ok(await page.locator('[data-fl-row="1"] [data-fl-v-r="1"]').count() === 1, 'the interior vertex has one');
  const ver0 = await E(() => window.civilcraft.project.version);
  await type(page.locator('[data-fl-v-r="1"]'), 40);
  let R = await E((id) => window.civilcraft.project.state.features.find((f) => f.id === id).pts, road);
  const T = 40 * Math.tan(Math.PI / 6);
  ok(R.length === 4 && near(R[1].x, 130 - T, 1e-6) && near(R[1].y, 30, 1e-6), 'the radius makes a curve: PC on the incoming tangent T = R tan(D/2) back from the vertex', R.map((p) => [p.x, p.y]));
  ok(near(Math.hypot(R[2].x - 130, R[2].y - 30), T, 1e-6), 'PT on the outgoing tangent, T from the vertex');
  let N = await nodes(road);
  ok(N.bad === 0 && N.nodes.length === 3 && N.nodes[1].curve && near(N.nodes[1].x, 130, 1e-6) && near(N.nodes[1].y, 30, 1e-6) && near(N.nodes[1].r, 40, 1e-9), 'the vertex stays the PI (130, 30), tangent at both ends, radius 40', N);
  if (process.env.DBG) console.log(await page.locator('[data-fl-table]').innerHTML());
  ok(await page.locator('[data-fl-vrow-pi="1"]').count() === 1 && await page.locator('[data-fl-row][data-fl-role="pc"]').count() === 1 && await page.locator('[data-fl-row][data-fl-role="pt"]').count() === 1, 'the table lists the PI as the vertex, with PC and PT beside it as sub-rows');
  ok(await page.locator('[data-fl-vrow-pi="1"] [data-fl-v-r="1"]').inputValue() === '40', 'the PI row shows the radius of the curve');
  ok(await page.locator('[data-fl-pi-row]').count() === 1, 'the Curves (by PI) table agrees: one PI');
  if (process.env.DBG) console.log('DBGANC', JSON.stringify(await E(() => { const o = []; let n = document.querySelector('[data-fl-table]'); while (n && n !== document.body) { const r = n.getBoundingClientRect(); o.push(n.tagName + '.' + String(n.className).slice(0, 30) + '|' + [...n.attributes].map((a) => a.name).filter((a) => /^data-/.test(a)).join(',') + '|' + Math.round(r.left) + '-' + Math.round(r.right)); n = n.parentElement; } return o; })));
  const clip = () => E(() => { const w = document.querySelector('[data-fl-table]').closest('.cv-table-wrap'), wr = w.getBoundingClientRect(); const pr = (w.closest('aside, [data-props], .shell-panel') || w.parentElement).getBoundingClientRect(); const inp = [...w.querySelectorAll('input')].map((i) => i.getBoundingClientRect().right); const rin = document.querySelector('[data-fl-vrow-pi="1"] [data-fl-v-r]').getBoundingClientRect(); const ths = [...w.querySelectorAll('th')].map((h) => h.textContent.replace(/\s+/g, ' ').trim()); return { wrapR: wr.right, panelR: pr.right, maxInputR: Math.max(...inp), radiusR: rin.right, radiusW: rin.width, scroll: w.scrollWidth - w.clientWidth, ths, w: Math.round(wr.width) }; });
  const c0 = await clip();
  ok(c0.scroll <= 0 && c0.maxInputR <= c0.wrapR + 0.5 && c0.radiusR <= c0.wrapR + 0.5 && c0.radiusW >= 28, 'default Properties width: no horizontal clipping, the radius box is whole (right edge inside the panel)', c0);
  await page.screenshot({ path: path.join(SHOTS, '01-vertices-pi-row.png') });
  // narrower: a 300 px Properties panel
  const widthSet = await E(() => { const w = document.querySelector('[data-fl-table]').closest('.cv-table-wrap'); let a = w; while (a && a !== document.body) { if (/^(ASIDE)$/.test(a.tagName)) break; a = a.parentElement; } if (!a || a === document.body) return null; a.style.width = '300px'; a.style.minWidth = '300px'; a.style.maxWidth = '300px'; return a.tagName + '.' + a.className; });
  await page.waitForTimeout(400);
  const c1 = await clip();
  ok(widthSet && c1.w < c0.w - 8 && c1.scroll <= 0 && c1.maxInputR <= c1.wrapR + 0.5 && c1.radiusW >= 26, 'a 300 px Properties panel: still no clipping, radius box whole', [widthSet, c1]);
  await page.screenshot({ path: path.join(SHOTS, '01b-vertices-300px.png') });
  await page.emulateMedia({ colorScheme: 'dark' }); await E(() => { document.documentElement.setAttribute('data-theme', 'dark'); document.documentElement.setAttribute('data-cc-theme', 'dark'); }); await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(SHOTS, '01c-vertices-300px-dark.png') });
  const c2 = await clip();
  ok(c2.scroll <= 0 && c2.maxInputR <= c2.wrapR + 0.5, 'dark: no clipping either', c2);
  await page.emulateMedia({ colorScheme: 'light' }); await E(() => { document.documentElement.removeAttribute('data-theme'); document.documentElement.removeAttribute('data-cc-theme'); });
  await E(() => { const w = document.querySelector('[data-fl-table]').closest('.cv-table-wrap'); let a = w; while (a && a.tagName !== 'ASIDE') a = a.parentElement; if (a) { a.style.width = ''; a.style.minWidth = ''; a.style.maxWidth = ''; } });
  await page.waitForTimeout(300);
  await E(() => window.civilcraft.project.undo()); await page.waitForTimeout(300);
  R = await E((id) => window.civilcraft.project.state.features.find((f) => f.id === id).pts, road);
  ok(R.length === 3 && !(await E(() => window.civilcraft.project.state.features.some((f) => f.name === 'Road' && f.pts.length > 3))), 'one undo takes it back in one step', R.length);
  await sel(null); await sel(road);
  await type(page.locator('[data-fl-v-r="1"]'), 40);
  await type(page.locator('[data-fl-vrow-pi="1"] [data-fl-v-r="1"]'), 25);
  N = await nodes(road);
  ok(near(N.nodes[1].r, 25, 1e-9) && near(N.nodes[1].x, 130, 1e-6) && N.bad === 0, 'a new radius at the PI row changes the curve: PI and tangents stay');
  await type(page.locator('[data-fl-vrow-pi="1"] [data-fl-v-r="1"]'), 5000);
  ok(/does not fit/i.test(await status()) && near((await nodes(road)).nodes[1].r, 25, 1e-9), 'a radius that does not fit is refused with the same message as the Curves table', await status());
  await sel(null); await sel(road);
  await type(page.locator('[data-fl-vrow-pi="1"] [data-fl-v-r="1"]'), '');
  R = await E((id) => window.civilcraft.project.state.features.find((f) => f.id === id).pts, road);
  ok(R.length === 3 && near(R[1].x, 130, 1e-6) && near(R[1].y, 30, 1e-6) && !R[1].b, 'emptying the radius takes the curve out, back to the PI');
  // an old broken-back arc is still flagged with Make tangent
  await mkLine('Old', [[30, 200, 100], [120, 200, 100], [200, 240, 100]], false);
  await E(() => { const p = window.civilcraft.project; p.change('t', (s) => { const f = s.features.find((x) => x.name === 'Old'); f.pts[0].b = 0.3; }); });
  await sel((await byName('Old')).id);
  ok(await page.locator('[data-fl-nontangent]').count() === 1 && await page.locator('[data-fl-tangent]').count() === 1, 'an old non-tangent arc is still flagged, with Make tangent');

  console.log('\nBug 2 — Terrains: Terrain template... does something');
  await mkLine('Pond top', [[250, 150, 100], [370, 150, 100], [370, 270, 100], [250, 270, 100]], true);
  const top = (await byName('Pond top')).id;
  await sel(null);
  await E(() => window.civilcraft.command('terrains'));
  await page.waitForSelector('[data-tn-explorer][open]');
  ok(await page.locator('dialog[open]').count() === 0, 'the explorer is a panel, not a <dialog>');
  await page.click('[data-tn-new]'); await page.waitForTimeout(300);
  const tn = await E(() => window.civilcraft.project.state.terrains[0].id);
  await page.click(`[data-tn-menu="${tn}"]`); await page.click('[data-tn-popup] [data-tn-act="template"]'); await page.waitForTimeout(400);
  ok(await page.locator('[data-tn-flash="error"]').isVisible() && /no exterior boundary/i.test(await page.locator('[data-tn-flash]').textContent()), 'no exterior boundary: the panel says so plainly', await page.locator('[data-tn-flash]').count());
  ok((await E(() => window.civilcraft.project.state.terrainTemplates || [])).length === 0, 'and nothing was added');
  await sel(top);
  await page.click(`[data-tn-menu="${tn}"]`); await page.click('[data-tn-popup] [data-tn-act="boundary-sel"]'); await page.waitForTimeout(300);
  await page.click(`[data-tn-menu="${tn}"]`); await page.click('[data-tn-popup] [data-tn-act="template"]'); await page.waitForTimeout(700);
  const tt = await E(() => window.civilcraft.project.state.terrainTemplates || []);
  ok(tt.length === 1 && tt[0].clip?.terrain === tn && tt[0].clip.id === top && tt[0].surface === 'fg', 'a terrain template is added: shape = the exterior boundary, kept by the terrain id, on the proposed surface', tt);
  ok(await page.locator('[data-tn-flash="ok"]').isVisible(), 'the panel says it was added');
  ok(await page.locator('[data-tt-block]').isVisible() && await page.locator(`[data-tt="${tt[0]?.id}"]`).isVisible(), 'Properties shows the new terrain template');
  ok(await page.locator(`[data-tt-shape="${tt[0]?.id}"]`).inputValue() === 'terrain:' + tn, 'its shape reads "Terrain ... (its exterior boundary)"');
  const res = await E(() => window.civilcraft.project.terrainResults());
  ok(res.length === 1 && !res[0].problem && res[0].q.layers.length > 0 && near(res[0].q.planArea, 14400, 150), 'it works out layers inside the boundary (plan area about 14,400 sq ft)', res.map((r) => [r.problem, r.q?.planArea]));
  ok(await page.locator(`[data-tt-qty="${tt[0]?.id}"]`).count() === 1, 'the quantities table shows in Properties');
  const items = await E(() => window.civilcraft.project.state.terrainTemplates.length);
  await page.screenshot({ path: path.join(SHOTS, '02-terrain-template.png') });
  await page.click(`[data-tn-menu="${tn}"]`); await page.click('[data-tn-popup] [data-tn-act="template"]'); await page.waitForTimeout(400);
  ok(await E(() => window.civilcraft.project.state.terrainTemplates.length) === items, 'choosing it again does not add a second one: it shows the first');
  const seen = async (what) => E(() => { const b = document.querySelector('[data-tt]'); if (!b) return null; const r = b.getBoundingClientRect(), pr = document.querySelector('[data-tn-explorer]')?.getBoundingClientRect(), pn = b.closest('aside, [data-props]') || document.body, pb = pn.getBoundingClientRect(); const inView = r.top >= 0 && r.bottom <= innerHeight + 1 && r.width > 0; const hidden = pr && r.left < pr.right && r.right > pr.left && r.top < pr.bottom && r.bottom > pr.top; return { top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right), inView, hidden: !!hidden, head: document.querySelector('[data-tt-block]') ? true : false }; });
  { const v = await seen(); ok(v && v.inView && !v.hidden, 'first time: the terrain template block is in Properties, scrolled into view, not under the panel', v); }
  await page.screenshot({ path: path.join(SHOTS, '02b-template-visible.png') });
  console.log('\nBug 5 — the Terrains panel moves and docks');
  const panel = page.locator('[data-tn-explorer]');
  const box = () => panel.boundingBox();
  const planBox = () => E(() => { const r = document.querySelector('[data-plan]').getBoundingClientRect(); return { l: r.left, r: r.right, w: r.width }; });
  ok(await panel.getAttribute('data-fp-state') === 'right', 'the panel had docked itself to the plan\'s right edge when it would have covered the template in Properties');
  await page.click('[data-fp-dock="float"]'); await page.waitForTimeout(400);
  const b0 = await box(), pw0 = await planBox();
  const head = page.locator('[data-tn-explorer] .cv-dlg-head');
  const hb = await head.boundingBox();
  await page.mouse.move(hb.x + 40, hb.y + 12); await page.mouse.down(); await page.mouse.move(hb.x - 300, hb.y + 120, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(200);
  const b1 = await box();
  ok(b1.x < b0.x - 250 && b1.y > b0.y + 80, 'dragging the header moves the panel', [b0, b1]);
  await page.screenshot({ path: path.join(SHOTS, '03-panel-moved.png') });
  const hb2 = await head.boundingBox();
  await page.mouse.move(hb2.x + 40, hb2.y + 12); await page.mouse.down(); await page.mouse.move(-500, -500, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(200);
  const b2 = await box();
  ok(b2.x + b2.width > 10 && b2.y >= 0 && b2.x < 1600, 'dragged far off the screen it is kept on screen (header reachable)', b2);
  const saved = await E(() => { try { return JSON.parse(localStorage.getItem('cc-civil-tn-panel')); } catch { return null; } });
  ok(saved && Number.isFinite(saved.x) && Number.isFinite(saved.y), 'its place is remembered in localStorage', saved);
  await E(() => window.civilcraft.terrains.close()); await E(() => window.civilcraft.command('terrains')); await page.waitForSelector('[data-tn-explorer][open]');
  const b3 = await box();
  ok(Math.abs(b3.x - b2.x) <= 1 && Math.abs(b3.y - b2.y) <= 1, 'closed and opened again it is where it was left', [b2, b3]);
  if (process.env.DBG) console.log(JSON.stringify(await E(() => { const e = document.querySelector('[data-tn-explorer]'), r = e.parentElement; const cs = getComputedStyle(r); return { parent: e.parentElement.tagName + '.' + e.parentElement.className, prect: r.getBoundingClientRect().toJSON(), tf: cs.transform, contain: cs.contain, filter: cs.filter, will: cs.willChange, iw: innerWidth, left: e.style.left, top: e.style.top, css: getComputedStyle(e).position }; })));
  await page.click('[data-fp-dock="right"]'); await page.waitForTimeout(400);
  if (process.env.DBG) console.log('DBGDOCK', JSON.stringify(await E(() => { const e = document.querySelector('[data-tn-explorer]'); return { st: e.getAttribute('style'), r: e.getBoundingClientRect().toJSON(), plan: document.querySelector('[data-plan]').getAttribute('style'), sx: scrollX, dw: document.documentElement.scrollWidth }; })));
  const b4 = await box(), pw4 = await planBox();
  ok(Math.abs((b4.x + b4.width) - pw0.r) <= 2 && pw4.w < pw0.w - 100, 'the dock button snaps it to the right edge of the plan, and the plan gives up the room', [b4, pw0, pw4]);
  ok(await page.locator('[data-fp-dock="right"]').getAttribute('aria-pressed') === 'true', 'the dock button shows it is pressed');
  await page.click(`[data-tn-menu="${tn}"]`); await page.click('[data-tn-popup] [data-tn-act="template"]'); await page.waitForTimeout(700);
  { const v = await seen(); ok(v && v.inView && !v.hidden, 'again, with the panel docked right: Properties shows the template block, scrolled into view, not hidden by the panel', v); }
  ok(await page.locator(`[data-tt="${tt[0]?.id}"]`).count() === 1 && await page.locator('[data-tn-flash="ok"]').isVisible(), 'and the panel message matches what Properties shows');
  await page.screenshot({ path: path.join(SHOTS, '04-docked-right.png') });
  await page.click('[data-fp-dock="left"]'); await page.waitForTimeout(400);
  const b5 = await box(), pw5 = await planBox();
  ok(Math.abs(b5.x - pw0.l) <= 2 && pw5.l > pw0.l + 100, 'dock left: against the left edge of the plan', [b5, pw0, pw5]);
  await page.screenshot({ path: path.join(SHOTS, '05-docked-left.png') });
  await page.click('[data-fp-dock="float"]'); await page.waitForTimeout(400);
  const pw6 = await planBox();
  ok(Math.abs(pw6.w - pw0.w) <= 2 && await panel.getAttribute('data-fp-state') === 'float', 'back to floating: the plan has its room back');
  await page.click('[data-fp-dock="right"]'); await page.waitForTimeout(300);
  await E(() => window.civilcraft.terrains.close()); await page.waitForTimeout(200);
  ok(Math.abs((await planBox()).w - pw0.w) <= 2, 'closing a docked panel gives the plan its room back');
  await E(() => window.civilcraft.command('terrains')); await page.waitForSelector('[data-tn-explorer][open]'); await page.waitForTimeout(300);
  ok(await panel.getAttribute('data-fp-state') === 'right', 'the dock is remembered too');
  // stays non-modal: keys on the plan
  await focusPlan();
  await page.keyboard.press('l'); await page.waitForTimeout(300);
  ok(await E(() => window.civilcraft.tool) === 'feature', 'docked, it is still not modal: a key on the plan (L) starts the Feature line tool');
  await page.keyboard.press('Escape');
  ok(problems.length === 0, 'no console errors', problems);
} finally { await browser.close(); admin('down'); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
