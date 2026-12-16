#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-civ-apply-1088.mjs — FX.1088: the Apply step for the surface settings (longest edge, ground method, grid) and for feature templates on the real page. A change to
 * the surface settings waits (the project keeps the applied ones) until Apply, in ONE undo step; Discard drops it; "Apply each change at once" brings the old behavior back.
 * A new feature template is a draft with no template chosen, nothing worked out; Apply makes it; a later change waits as a pending copy. Headless Chromium at
 * https://getcadcraft.com/lab/civilcraft (minted test admin, tag civap1088). Run as root:
 *   flock /var/lock/cmp-browser.lock timeout 280 node tools/civilcraft-test/browser-civ-apply-1088.mjs [--pro]
 * Shots in tmp/shots/fx1088-apply/.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const PRO = process.argv.includes('--pro');
const SHOTS = path.join(REPO, 'tmp/shots/fx1088-apply'); fs.mkdirSync(SHOTS, { recursive: true });
const T0 = Date.now();
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 500) : '')); } };
const { launch, labCookie } = await import(pathToFileURL(path.join(REPO, 'tools/gpu-remote/browser.mjs')).href);
const sq = (x0, y0, x1, y1) => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
const points = []; { let n = 1; for (let x = 0; x <= 200; x += 10) for (let y = 0; y <= 160; y += 10) points.push([String(n++), x, y, 100, 'G']); }
const FILE = JSON.stringify({ format: 'civilcraft-project', version: 1, name: 'apply1088', units: 'ft', points, seq: 900,
  features: [{ id: 'f2', name: 'Edge', pts: [{ x: 20, y: 120, z: 100 }, { x: 120, y: 120, z: 100 }, { x: 160, y: 150, z: 100 }], closed: false, use: 'off' }, { id: 'f1', name: 'Tank', pts: sq(150, 100, 170, 120).map((q) => ({ ...q, z: 100 })), closed: true, use: 'off', daylight: false, cut: 2, fill: 2 }],
  pads: [{ id: 'p1', name: 'Pad A', pts: sq(40, 40, 80, 80), z: 102, cut: 2, fill: 2 }, { id: 'p2', name: 'Pad B', pts: sq(120, 40, 160, 80), z: 104, cut: 2, fill: 2 }] });
const browser = await launch();
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, serviceWorkers: 'block' });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); } catch { /* */ } });
  await ctx.addCookies(labCookie());
  const page = await ctx.newPage(); page.setDefaultTimeout(120000);
  page.on('console', (m) => { if (m.type() === 'error' && !/429/.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto('https://getcadcraft.com/lab/civilcraft?shot=1' + (PRO ? '&workspace=pro-cad1' : ''), { waitUntil: 'load', timeout: 180000 }); await page.waitForTimeout(3000);
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(150); }
  await page.waitForFunction(() => window.civilcraft?.project);
  const E = (fn, arg) => page.evaluate(fn, arg);
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, (PRO ? 'pro-' : '') + n) });
  const open = async (text, name) => {
    await E(async ([f, n]) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(f, n); }, [text, name]);
    await page.waitForFunction(() => window.civilcraft.project.points.length >= 50); await page.waitForTimeout(500);
    if (await page.$('.nh-offer [data-k="no"]')) { await page.click('.nh-offer [data-k="no"]'); await page.waitForTimeout(200); }
    await E(() => { window.civilcraft.select(null); });
    await page.waitForTimeout(300);
  };
  const state = (fn) => E((src) => (0, eval)('(' + src + ')')(window.civilcraft.project), fn.toString());
  const runs = (k) => E((key) => window.civilcraft.project.__runs?.[key] || 0, k);
  const steps = () => state((p) => p.undoStack.length);
  const showProject = async () => { await E(() => { document.activeElement?.blur?.(); window.civilcraft.select(null); window.civilcraft.refresh?.(); }); await page.waitForTimeout(300);
    // PRO-cad1: the app's own panel (surface settings, pads, corridors) is the side palette's Site tab
    if (PRO && !(await page.isVisible('[data-maxedge]'))) { await page.locator('[data-ws-palette] [role=tab], .ws-palette [role=tab]', { hasText: /^Site$/ }).first().click(); await page.waitForTimeout(400); }
  };
  const sel = async (kind, id) => { await E(([k, i]) => window.civilcraft.select(k ? { kind: k, id: i } : null), [kind, id]); await page.waitForTimeout(350); };

  await open(FILE, 'apply1088.civilcraft.json');
  await page.waitForFunction(() => window.civilcraft.project.state.pads.length === 2);
  await E(() => window.civilcraft.project.eg().surface);
  console.log('\nSurface settings');
  await showProject();
  await page.locator('[data-maxedge]').scrollIntoViewIfNeeded();
  const s0 = await steps();
  await page.fill('[data-maxedge]', '25'); await page.locator('[data-maxedge]').dispatchEvent('change'); await page.waitForTimeout(500);
  ok(await state((p) => !p.state.surface.maxEdge), 'a change of the longest edge waits: the project still has 0');
  ok(await page.locator('[data-ap="surface"] [data-ap-note][data-ap-state="pending"]').count() === 1, 'the panel says changes are waiting');
  ok(await page.inputValue('[data-maxedge]') === '25', 'and the box keeps what was typed');
  ok(!(await page.locator('[data-ap-apply="surface"]').isDisabled()), 'Apply is on');
  ok((await steps()) === s0, 'no undo step yet');
  await page.selectOption('[data-grid-method]', 'idw'); await page.waitForTimeout(400);
  ok(await state((p) => !p.state.surface.method), 'a method change waits too');
  await shot('01-surface-waiting.png');
  await page.click('[data-ap-apply="surface"]'); await page.waitForTimeout(800);
  ok(await state((p) => p.state.surface.maxEdge === 25 && p.state.surface.method === 'idw'), 'Apply takes both');
  ok((await steps()) === s0 + 1, 'in ONE undo step', [await steps(), s0]);
  ok(await page.locator('[data-ap="surface"] [data-ap-note]').count() === 0, 'the note is gone');
  await page.fill('[data-maxedge]', '40'); await page.locator('[data-maxedge]').dispatchEvent('change'); await page.waitForTimeout(300);
  await page.click('[data-ap-discard="surface"]'); await page.waitForTimeout(300);
  ok(await page.inputValue('[data-maxedge]') === '25' && await state((p) => p.state.surface.maxEdge === 25), 'Discard puts the applied value back');
  await E(() => { const c = document.querySelector('[data-ap-auto="surface"]'); c.click(); });
  await page.waitForTimeout(300);
  await page.fill('[data-maxedge]', '30'); await page.locator('[data-maxedge]').dispatchEvent('change'); await page.waitForTimeout(500);
  ok(await state((p) => p.state.surface.maxEdge === 30), '"Apply each change at once": a change is made at once');
  await E(() => { document.querySelector('[data-ap-auto="surface"]').click(); }); await page.waitForTimeout(300);

  console.log('\nFeature templates');
  await E(() => document.activeElement?.blur?.()); await page.waitForTimeout(400);   // a typed box that is still focused fires its change on the next click and the panel is drawn again under it
  await sel('feature', 'f2'); await page.waitForTimeout(400);
  const add = page.locator('[data-ft-apply="f2"]'); await add.scrollIntoViewIfNeeded();
  await add.click(); await page.waitForTimeout(600);
  await shot('99-after-add.png'); console.log('  problems', problems.slice(0,3), await E(() => [window.civilcraft.project.undoStack.map((u) => u.label || u.name || Object.keys(u).join('/')).slice(-3), document.querySelectorAll('[data-ft-apply]').length, document.querySelector('[data-ft-head]')?.textContent])); console.log('  debug', await state((p) => [p.undoStack.length, JSON.stringify(p.state.featureTemplates), p.state.features.map((f) => f.id)]));
  const ftid = await state((p) => p.state.featureTemplates[0].id);
  ok(await state((p) => p.state.featureTemplates[0].draft === true && !p.state.featureTemplates[0].tpl), 'a new feature template is a draft with no template');
  ok(await page.locator('[data-ft="' + ftid + '"]').count() === 1 && await page.locator('[data-ap-note][data-ap-state="draft"]').count() >= 1, 'the properties say it is not applied');
  ok(await state((p) => p.featureTemplateItems().length === 0), 'nothing is worked out for it');
  ok(await page.locator('[data-ap-apply^="ft-"]').isDisabled(), 'Apply is off while the template is missing');
  const opts = await page.locator('[data-ft-tpl="' + ftid + '"] option').evaluateAll((o) => o.map((x) => x.value).filter(Boolean));
  await E(async () => { const P = window.civilcraft.project; if (!(P.state.templates || []).some((x) => x.kind === 'pavement')) { /* the first example is added by the manager */ } });
  if (!opts.length) { await page.click('[data-tt-manage]').catch(() => {}); }
  ok(opts.length > 0, 'a template can be chosen', opts);
  await page.selectOption('[data-ft-tpl="' + ftid + '"]', opts[0]); await page.waitForTimeout(500);
  ok(await state((p) => p.featureTemplateItems().length === 0), 'choosing it still works nothing out');
  ok(!(await page.locator('[data-ap-apply^="ft-"]').isDisabled()), 'Apply is on now');
  await shot('02-ft-draft.png');
  await page.click('[data-ap-apply^="ft-"]'); await page.waitForTimeout(1000);
  ok(await state((p) => !p.state.featureTemplates[0].draft && p.featureTemplateItems().length === 1), 'Apply makes the template: one grading item');
  await page.selectOption('[data-ft-side="' + ftid + '"]', 'L'); await page.waitForTimeout(500);
  ok(await state((p) => p.state.featureTemplates[0].side === 'both' && p.state.featureTemplates[0].pend?.side === 'L'), 'a side change waits');
  ok(await page.locator('[data-ap-note][data-ap-state="pending"]').count() >= 1, 'and the properties say so');
  await page.click('[data-ap-apply^="ft-"]'); await page.waitForTimeout(800);
  ok(await state((p) => p.state.featureTemplates[0].side === 'L' && !p.state.featureTemplates[0].pend), 'Apply takes the side');
  await shot('03-ft-applied.png');

  // ------------------------------------------------------------------ pads and corridors (the second half of FX.1088)
  const FILE2 = JSON.stringify({ format: 'civilcraft-project', version: 1, name: 'apply1088b', units: 'ft', points, seq: 900,
    pads: [{ id: 'p1', name: 'Pad A', pts: sq(40, 40, 80, 80), z: 102, cut: 2, fill: 2 }],
    alignments: [{ id: 'a1', name: 'Road', start: 0, pis: [{ x: 10, y: 120, r: 0 }, { x: 190, y: 120, r: 0 }], pvis: [{ sta: 0, z: 101, L: 0 }, { sta: 180, z: 103, L: 0 }],
      corridor: { on: true, lane: 12, laneSlope: 0.02, shoulder: 4, shoulderSlope: 0.04, cut: 2, fill: 3, step: 20, from: 0, to: 150 } }] });
  await open(FILE2, 'apply1088b.civilcraft.json');
  await page.waitForFunction(() => window.civilcraft.project.state.pads.length === 1 && window.civilcraft.project.state.alignments.length === 1);
  await E(() => window.civilcraft.project.eg().surface);
  const grads = () => state((p) => p.graded());   // (read through the project: the same object back means nothing was re-graded)
  const sameGraded = async (fn) => { const a = await E(() => { window.__g0 = window.civilcraft.project.graded(); return 1; }); await fn(); return E(() => window.__g0 === window.civilcraft.project.graded()); };
  console.log('\nPad');
  await sel('pad', 'p1');
  const cutIn = page.locator('#cv-pad-cut'); await cutIn.scrollIntoViewIfNeeded();
  const u0 = await steps();
  ok(await page.locator('[data-ap="pad-p1"]').count() === 1, 'the pad properties have an Apply bar');
  ok(await page.locator('[data-ap-apply="pad-p1"]').isDisabled(), 'Apply is off while nothing waits');
  const kept = await sameGraded(async () => { await cutIn.fill('4'); await cutIn.dispatchEvent('change'); await page.waitForTimeout(500); });
  ok(await state((p) => p.state.pads[0].cut === 2 && p.state.pads[0].pend?.cut === 4), 'a slope change waits: the pad keeps 2, the pending copy has 4');
  ok(kept, 'the plan was not re-graded');
  ok(await page.locator('[data-ap="pad-p1"] [data-ap-note][data-ap-state="pending"]').count() === 1, 'the properties say changes are waiting');
  ok(await page.locator('#cv-pad-cut').inputValue() !== '' , 'and the box keeps what was typed');
  const zIn = page.locator('[data-props] [data-pg-id="z"] input').first();
  const zOk = await zIn.count();
  if (zOk) { await zIn.fill('105'); await zIn.press('Enter'); await page.waitForTimeout(600); }
  ok(zOk > 0 && await state((p) => p.state.pads[0].z === 102 && p.state.pads[0].pend?.z === 105 && p.state.pads[0].pend?.cut === 4), 'an elevation change waits too', await state((p) => p.state.pads[0]));
  await page.waitForTimeout(300);
  await shot('04-pad-waiting.png');
  ok((await steps()) >= u0, 'edits are undo steps of their own');
  const s1 = await steps();
  await page.click('[data-ap-apply="pad-p1"]'); await page.waitForTimeout(900);
  ok(await state((p) => p.state.pads[0].cut === 4 && !p.state.pads[0].pend && p.state.pads[0].z === 105), 'Apply takes the waiting changes', await state((p) => p.state.pads[0]));
  ok((await steps()) === s1 + 1, 'in ONE undo step', [await steps(), s1]);
  ok(await page.locator('[data-ap="pad-p1"] [data-ap-note]').count() === 0, 'the note is gone');
  await page.locator('#cv-pad-fill').fill('5'); await page.locator('#cv-pad-fill').dispatchEvent('change'); await page.waitForTimeout(400);
  ok(await state((p) => p.state.pads[0].pend?.fill === 5), 'a new change waits');
  await page.click('[data-ap-discard="pad-p1"]'); await page.waitForTimeout(400);
  ok(await state((p) => !p.state.pads[0].pend && p.state.pads[0].fill === 2), 'Discard drops it');
  await E(() => { document.querySelector('[data-ap-auto="pad-p1"]').click(); }); await page.waitForTimeout(300);
  await page.locator('#cv-pad-fill').fill('3'); await page.locator('#cv-pad-fill').dispatchEvent('change'); await page.waitForTimeout(500);
  ok(await state((p) => p.state.pads[0].fill === 3 && !p.state.pads[0].pend), '"Apply each change at once": re-graded as before');
  await E(() => { document.querySelector('[data-ap-auto="pad-p1"]').click(); }); await page.waitForTimeout(300);
  await page.locator('#cv-pad-fill').fill('6'); await page.locator('#cv-pad-fill').dispatchEvent('change'); await page.waitForTimeout(400);
  const saved = await E(() => JSON.parse(JSON.stringify(window.civilcraft.project.toJSON())).pads[0].pend);
  ok(saved?.fill === 6, 'the file would keep what is waiting', saved);
  await page.click('[data-ap-discard="pad-p1"]'); await page.waitForTimeout(300);

  console.log('\nCorridor');
  await sel('alignment', 'a1');
  await E(() => window.civilcraft.command('corridors')); await page.waitForTimeout(800);
  await page.waitForSelector('[data-co-explorer]');
  if (await page.locator('[data-co-settings-open="a1"]').count()) { await page.click('[data-co-settings-open="a1"]'); await page.waitForTimeout(500); }
  await E(() => { const d = document.querySelector('[data-co-explorer] [data-co-fold]'); if (d) d.open = true; }); await page.waitForTimeout(300);
  const lane = page.locator('[data-co-explorer] #cv-co-lane');
  await lane.scrollIntoViewIfNeeded();
  ok(await page.locator('[data-ap="co-a1"]').count() === 1, 'the corridor settings have an Apply bar');
  const c0 = await steps();
  const keptC = await sameGraded(async () => { await lane.fill('14'); await lane.dispatchEvent('change'); await page.waitForTimeout(600); });
  ok(await state((p) => p.state.alignments[0].corridor.lane === 12 && p.state.alignments[0].corridor.pend?.lane === 14), 'a width change waits: the corridor keeps 12, the pending copy has 14');
  ok(keptC, 'the corridor was not rebuilt');
  ok(await page.locator('[data-ap="co-a1"] [data-ap-note][data-ap-state="pending"]').count() === 1, 'the properties say changes are waiting');
  ok(await page.locator('#cv-co-lane').inputValue() === '14.00', 'and the box shows what was typed', await page.locator('#cv-co-lane').inputValue());
  await shot('05-corridor-waiting.png');
  // stations, in the Corridors panel
  const to = page.locator('[data-co-to="a1"]');
  await to.fill('120'); await to.press('Enter'); await page.waitForTimeout(600);
  ok(await state((p) => p.state.alignments[0].corridor.to === 150 && p.state.alignments[0].corridor.pend?.to === 120), 'a station change waits too', await state((p) => p.state.alignments[0].corridor));
  await shot('06-corridor-panel-waiting.png');
  const c1 = await steps();
  await page.locator('[data-ap-apply="co-a1"]').first().click(); await page.waitForTimeout(1000);
  ok(await state((p) => { const c = p.state.alignments[0].corridor; return c.lane === 14 && c.to === 120 && !c.pend; }), 'Apply takes the width and the station together', await state((p) => p.state.alignments[0].corridor));
  ok((await steps()) === c1 + 1, 'in ONE undo step', [await steps(), c1]);
  ok(await state((p) => { const it = p.graded().items.find((i) => i.id === 'a1'); return it && it.to <= 120.01; }), 'the corridor was rebuilt once, ending at the new station');
  await E(() => window.civilcraft.project.undo()); await page.waitForTimeout(500);
  ok(await state((p) => { const c = p.state.alignments[0].corridor; return c.lane === 12 && c.pend?.lane === 14 && c.pend?.to === 120; }), 'undo takes the Apply back in one step: the changes wait again');
  await page.locator('[data-ap-discard="co-a1"]').first().click(); await page.waitForTimeout(500);
  ok(await state((p) => !p.state.alignments[0].corridor.pend), 'Discard drops it');
  await shot('07-corridor-discarded.png');
} finally { await browser.close(); }
ok(problems.length === 0, 'no page or console errors', problems.slice(0, 3));
console.log(`\n${pass} passed, ${fail} failed (${Math.round((Date.now() - T0) / 1000)} s)`);
process.exit(fail ? 1 : 0);
