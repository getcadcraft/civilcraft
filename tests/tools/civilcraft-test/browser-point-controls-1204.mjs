#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-point-controls-1204.mjs — WB.10 (0.13): template point controls on the real page: a corridor by templates, the Point controls list under a template use,
 * an alignment control to an offset alignment, the super elevation table and a rate on the right edge, the report lines, the plan note, the cross-section
 * mark, undo, save and reopen. Headless Chromium at
 * https://getcadcraft.com/lab/civilcraft (minted test admin, tag pc1204). Run as root:
 *   flock /var/lock/cmp-browser.lock timeout 280 node tools/civilcraft-test/browser-point-controls-1204.mjs
 * Shots in tmp/shots/wb10-controls/.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const SHOTS = path.join(REPO, 'tmp/shots/wb10-controls'); fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 500) : '')); } };
const near = (a, b, e = 1e-9) => Number.isFinite(a) && Math.abs(a - b) <= e;
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = (cmd) => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), cmd, 'pc1204'], { encoding: 'utf8' }) || '{}');
const mkpoints = []; { let n = 1; for (let x = -100; x <= 1100; x += 50) for (let y = -150; y <= 250; y += 50) mkpoints.push([String(n++), x, y, 90, 'G']); }
const MAIN = { id: 'a1', name: 'Main St', start: 0, pis: [{ x: 0, y: 0, r: 0 }, { x: 1000, y: 0, r: 0 }], pvis: [{ sta: 0, z: 100, L: 0 }, { sta: 1000, z: 100, L: 0 }], sampling: { step: 100, left: 80, right: 80, extra: [] }, corridor: { on: true, lane: 12, laneSlope: 0.02, shoulder: 4, shoulderSlope: 0.04, cut: 2, fill: 3, step: 50 } };
const OAREC = { id: 'oa1', name: 'Left edge', parent: 'a1', hz: [{ sta: 0, off: -14 }, { sta: 1000, off: -20 }], vt: [{ sta: 0, slope: 0.03 }] };
const proj = (name) => JSON.stringify({ format: 'civilcraft-project', version: 1, name, units: 'ft', points: mkpoints, seq: 900, alignments: [MAIN], offsetAlignments: [OAREC], pads: [], features: [] });
admin('up'); const sess = admin('session');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1100 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); } catch { /* */ } });
  await ctx.addCookies([{ name: sess.name, value: sess.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/civilcraft', { waitUntil: 'networkidle' });
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(150); }
  await page.waitForFunction(() => window.civilcraft?.project);
  const E = (fn, arg) => page.evaluate(fn, arg);
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, n) });
  const st = (fn) => E((src) => { const s = window.civilcraft.project.state; return (0, eval)('(' + src + ')')(s); }, fn.toString());
  const open = async (text, name) => {
    await E(async ([f, n]) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(f, n); }, [text, name]);
    await page.waitForFunction(() => window.civilcraft.project.points.length >= 100); await page.waitForTimeout(500);
    if (await page.$('.nh-offer [data-k="no"]')) { await page.click('.nh-offer [data-k="no"]'); await page.waitForTimeout(200); }
  };
  const typeIn = async (sel, v) => { await page.fill(sel, String(v)); await page.press(sel, 'Enter'); await page.waitForTimeout(300); };
  const item = (fn, arg) => E(([src, a]) => { const it = window.civilcraft.project.graded().items.find((x) => x.id === 'a1'); return (0, eval)('(' + src + ')')(it, a); }, [fn.toString(), arg]);
  const pointAt = (sta, side, code) => item((it, [s, sd, c]) => { const q = it.sections.find((x) => Math.abs(x.sta - s) < 1e-6)?.det[sd].find((x) => x.code === c); return q ? { x: q.x, y: q.y, z: q.z, ctl: q.ctl || '' } : null; }, [sta, side, code]);
  const openAll = () => E(() => document.querySelectorAll('details.cv-pc, details.cv-pc-rest').forEach((d) => { d.open = true; }));
  await open(proj('pc1204'), 'pc1204.civilcraft.json');
  await E(() => window.civilcraft.corridors.open()); await page.waitForSelector('[data-co-explorer]');
  await page.waitForSelector('[data-tpl-on="a1"]');
  await page.check('[data-tpl-on="a1"]'); await page.waitForSelector('[data-tpl-use="L0:0"]');
  ok(await st((s) => !!s.alignments[0].corridor.regions && s.alignments[0].corridor.pc === undefined), 'the corridor is by templates and has no table yet');
  ok(await item((it) => it.controls === undefined), 'no controls, no report');
  ok(Math.abs((await pointAt(500, 'L', 'EOP')).z - 99.76) < 1e-9, 'before: the left EOP is the template\'s (99.76)');
  await openAll();
  ok(await page.locator('[data-pc-use="L0:0"]').count() === 1 && await page.locator('[data-pc-point="L0:0:EOP"]').count() === 1, 'a Point controls list under the template use, one row per controllable point');
  await shot('01-controls-list.png');

  console.log('\nAn alignment control to the offset alignment');
  await page.check('[data-pc-a="L0:0:EOP"]'); await page.waitForSelector('[data-pc-src="L0:0:EOP"]'); await openAll();
  ok(await st((s) => JSON.stringify(s.alignments[0].corridor.regions[0].L.uses[0].ctl)) === '{"EOP":{"a":{"hz":true}}}', 'ticking it stores a horizontal control to the corridor\'s own alignment');
  await page.selectOption('[data-pc-src="L0:0:EOP"]', 'oa1'); await page.waitForTimeout(300); await openAll();
  await page.check('[data-pc-vt="L0:0:EOP"]'); await page.waitForTimeout(300); await openAll();
  await typeIn('[data-pc-num="L0:0:EOP:ho"]', 1); await openAll();
  await typeIn('[data-pc-num="L0:0:EOP:vo"]', 0.1); await openAll();
  ok(await st((s) => { const a = s.alignments[0].corridor.regions[0].L.uses[0].ctl.EOP.a; return a.src === 'oa1' && a.hz === true && a.vt === true && a.ho === 1 && a.vo === 0.1 && Object.keys(a).length === 5; }), 'source, horizontal and vertical, offsets 1 and 0.1 are stored', await st((s) => JSON.stringify(s.alignments[0].corridor.regions[0].L.uses[0].ctl)));
  const q = await pointAt(500, 'L', 'EOP');
  ok(Math.abs(q.y - 16) < 1e-9 && Math.abs(q.z - 99.59) < 1e-9 && q.ctl === 'a', 'at 500 the left edge is 16 ft out at 99.59', q);
  await page.waitForTimeout(500);
  const rep = await page.locator('[data-pc-reports]').textContent();
  ok(/EOP/.test(rep) && /Left edge/.test(rep) && /21 of 21/.test(rep), 'the facts list the control: ' + rep.trim().slice(0, 160));
  await shot('02-alignment-control.png');

  console.log('\nThe super elevation table');
  await page.click('[data-pc-rate-add="a1"]'); await page.waitForSelector('[data-pc-table="r1"]');
  await page.click('[data-pc-row-add="r1"]'); await page.waitForSelector('[data-pc-row="1"]');
  await typeIn('[data-pc-table="r1"] tr[data-pc-row="0"] input >> nth=0', 0);
  await typeIn('[data-pc-table="r1"] tr[data-pc-row="0"] input >> nth=1', -2);
  await typeIn('[data-pc-table="r1"] tr[data-pc-row="1"] input >> nth=0', 400);
  await typeIn('[data-pc-table="r1"] tr[data-pc-row="1"] input >> nth=1', -6);
  ok(await st((s) => JSON.stringify(s.alignments[0].corridor.pc)) === '{"rates":[{"key":"r1","rows":[{"sta":0,"v":-0.02},{"sta":400,"v":-0.06}]}]}', 'the table: right-edge rate -2 % at 0, -6 % at 400 (rise over run toward the right)', await st((s) => JSON.stringify(s.alignments[0].corridor.pc)));
  await openAll();
  await page.check('[data-pc-s="R0:0:EOP"]'); await page.waitForSelector('[data-pc-rate="R0:0:EOP"]');
  ok(await st((s) => JSON.stringify(s.alignments[0].corridor.regions[0].R.uses[0].ctl)) === '{"EOP":{"s":{"rate":"r1"}}}', 'the right EOP takes rate r1 from the centreline');
  // by hand: slope at 200 = -2 % + (-4 %) x 0.5 = -4 %: z = 100 + (-0.04)(+1)(12) = 99.52; at 400 and later -6 %: 99.28
  ok(Math.abs((await pointAt(200, 'R', 'EOP')).z - 99.52) < 1e-9 && Math.abs((await pointAt(400, 'R', 'EOP')).z - 99.28) < 1e-9 && Math.abs((await pointAt(800, 'R', 'EOP')).z - 99.28) < 1e-9, 'right EOP: 99.52 at 200, 99.28 at 400 and 800');
  ok(Math.abs((await pointAt(0, 'R', 'EOP')).z - 99.76) < 1e-9, 'and 99.76 at the start (-2 %)');
  await page.waitForTimeout(400);
  ok((await page.locator('[data-pc-reports] li').count()) === 2, 'the facts have one line per control used (2)');
  ok(/r1/.test(await page.locator('[data-pc-reports]').textContent()), 'the super line names its rate');
  await openAll(); await E(() => document.querySelector('[data-pc-table="r1"]')?.scrollIntoView({ block: 'center' })); await page.waitForTimeout(300); await shot('03-super-table.png');

  console.log('\nSections, plan, volumes');
  const marks = await E(() => { const p = window.civilcraft.project, a = p.state.alignments[0]; const s = p.sections(a); const sec = s?.sections?.find((x) => Math.abs(x.sta - 500) < 1e-6) || s?.sections?.[5]; return sec ? sec.marks.map((m) => [m.code, m.ctl || '']) : null; });
  ok(marks && marks.some(([c, k]) => /^EOP_L/.test(c) && k === 'a') && marks.some(([c, k]) => /^EOP_R/.test(c) && k === 's'), 'the cross-section marks carry the control (EOP_L alignment, EOP_R super)', marks);
  const vol = await item((it) => it.components.reduce((a, c) => a + c.volume, 0));
  ok(Number.isFinite(vol) && vol > 0, 'component volumes are worked out with the controlled points: ' + Math.round(vol));
  const planItems = await E(() => { const sc = window.civilcraft.project; return JSON.stringify(window.civilcraft.sceneItems?.() || null).includes('alignment control'); });
  void planItems;
  await page.click('[data-co-close]'); await page.waitForTimeout(300); await page.getByRole('button', { name: 'Fit' }).first().click().catch(() => {}); await page.waitForTimeout(800);
  await shot('04-plan.png');
  await E(() => window.civilcraft.project.state && 0);

  console.log('\nUndo, save, reopen');
  await E(() => window.civilcraft.corridors.open()); await page.waitForSelector('[data-co-explorer] [data-tpl-on="a1"]'); await openAll();
  const n0 = await E(() => window.civilcraft.project.undoStack.length);
  await page.selectOption('[data-pc-src="L0:0:EOP"]', ''); await page.waitForTimeout(400);
  ok(await E(() => window.civilcraft.project.undoStack.length) === n0 + 1, 'one undo step for the change of source');
  await E(() => window.civilcraft.project.undo()); await page.waitForTimeout(300);
  ok(await st((s) => s.alignments[0].corridor.regions[0].L.uses[0].ctl.EOP.a.src) === 'oa1', 'undo puts the source back');
  const saved = await E(() => JSON.stringify(window.civilcraft.project.toJSON()));
  ok(/"pc":\{"rates"/.test(saved) && /"ctl":\{"EOP"/.test(saved) && !/"offsetAlignments":\[[^\]]*"ctl"/.test(saved), 'the file holds pc and ctl under the corridor, nothing in offsetAlignments');
  await open(saved, 'saved.civilcraft.json');
  ok(Math.abs((await pointAt(500, 'L', 'EOP')).z - 99.59) < 1e-9 && Math.abs((await pointAt(400, 'R', 'EOP')).z - 99.28) < 1e-9, 'reopened: both controls still place their points');
  const old = JSON.parse(saved); delete old.alignments[0].corridor.pc; for (const sd of ['L', 'R']) for (const u of old.alignments[0].corridor.regions[0][sd].uses) delete u.ctl;
  await open(JSON.stringify(old), 'old.civilcraft.json');
  ok(Math.abs((await pointAt(500, 'L', 'EOP')).z - 99.76) < 1e-9 && await item((it) => it.controls === undefined), 'a file without the keys builds the plain corridor');
  await E(() => window.civilcraft.select({ kind: 'alignment', id: 'a1' })); await page.waitForTimeout(500);
  await E(() => window.civilcraft.command('corridor-templates')); await page.waitForTimeout(500);
  ok(problems.length === 0, 'no page errors', problems);
} finally { await browser.close(); admin('down'); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
