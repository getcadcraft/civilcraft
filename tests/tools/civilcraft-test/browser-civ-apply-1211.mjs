#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-civ-apply-1211.mjs — FX.1070 (s-2670): the Apply button for terrain templates and clip boundaries on the real page. A new terrain template and a new
 * clip boundary start as drafts (nothing computed, the properties say what is missing); Apply makes them in ONE undo step and one rebuild; a change to an applied
 * one waits (the plan keeps the applied state); leaving the panel loses nothing; Save and reopen keep a draft and a pending change; "Apply each change at once"
 * brings the old behavior back. Headless Chromium at https://getcadcraft.com/lab/civilcraft (minted test admin, tag civap1211). Run as root:
 *   flock /var/lock/cmp-browser.lock timeout 280 node tools/civilcraft-test/browser-civ-apply-1211.mjs [--pro]
 * Shots in tmp/shots/msg1211-civ-apply/.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const PRO = process.argv.includes('--pro');
const SHOTS = path.join(REPO, 'tmp/shots/msg1211-civ-apply'); fs.mkdirSync(SHOTS, { recursive: true });
const T0 = Date.now();
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 500) : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = (cmd) => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), cmd, 'civap1211'], { encoding: 'utf8' }) || '{}');
const sq = (x0, y0, x1, y1) => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
const points = []; { let n = 1; for (let x = 0; x <= 200; x += 10) for (let y = 0; y <= 160; y += 10) points.push([String(n++), x, y, 100, 'G']); }
const FILE = JSON.stringify({ format: 'civilcraft-project', version: 1, name: 'apply1211', units: 'ft', points, seq: 900,
  features: [{ id: 'f1', name: 'Tank', pts: sq(150, 100, 170, 120).map((q) => ({ ...q, z: 100 })), closed: true, use: 'off', daylight: false, cut: 2, fill: 2 }],
  pads: [{ id: 'p1', name: 'Pad A', pts: sq(40, 40, 80, 80), z: 102, cut: 2, fill: 2 }, { id: 'p2', name: 'Pad B', pts: sq(120, 40, 160, 80), z: 104, cut: 2, fill: 2 }] });
admin('up'); const sess = admin('session');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); } catch { /* */ } });
  await ctx.addCookies([{ name: sess.name, value: sess.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/429/.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/civilcraft' + (PRO ? '?workspace=pro-cad1' : ''), { waitUntil: 'networkidle' });
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(150); }
  await page.waitForFunction(() => window.civilcraft?.project);
  const E = (fn, arg) => page.evaluate(fn, arg);
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, (PRO ? 'pro-' : '') + n) });
  const open = async (text, name) => {
    await E(async ([f, n]) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(f, n); }, [text, name]);
    await page.waitForFunction(() => window.civilcraft.project.points.length >= 50); await page.waitForTimeout(500);
    if (await page.$('.nh-offer [data-k="no"]')) { await page.click('.nh-offer [data-k="no"]'); await page.waitForTimeout(200); }
    await E(() => { window.civilcraft.select(null); const P = window.civilcraft.project; if (!P.__runs) { P.__runs = {}; const m = P.memo; P.memo = function (k, d, f) { return m.call(this, k, d, () => { P.__runs[k] = (P.__runs[k] || 0) + 1; return f(); }); }; } });
    await page.waitForTimeout(300);
  };
  const state = (fn) => E((src) => (0, eval)('(' + src + ')')(window.civilcraft.project), fn.toString());
  const runs = (k) => E((key) => window.civilcraft.project.__runs?.[key] || 0, k);
  const steps = () => state((p) => p.undoStack.length);
  const showProject = async () => { await E(() => { document.activeElement?.blur?.(); window.civilcraft.select(null); window.civilcraft.refresh?.(); }); await page.waitForTimeout(300); };
  const sel = async (kind, id) => { await E(([k, i]) => window.civilcraft.select(k ? { kind: k, id: i } : null), [kind, id]); await page.waitForTimeout(350); };

  await open(FILE, 'apply1211.civilcraft.json');
  await page.waitForFunction(() => window.civilcraft.project.state.pads.length === 2);
  await E(() => window.civilcraft.project.eg().surface); await E(() => { window.civilcraft.project.graded(); window.civilcraft.project.terrainResults(); });
  console.log('\nTerrain template: a draft');
  await showProject();
  await page.locator('[data-tt-add]').scrollIntoViewIfNeeded();
  const t0 = await runs('terrain-tpl'), g0 = await runs('graded'), s0 = await steps();
  await page.click('[data-tt-add]'); await page.waitForTimeout(500);
  const tt = await state((p) => p.state.terrainTemplates[0].id);
  ok(await state((p) => p.state.terrainTemplates[0].draft === true && !('surface' in p.state.terrainTemplates[0]) && !p.state.terrainTemplates[0].clip), 'a new terrain template is a draft with no surface and no shape');
  ok(await state((p) => p.terrainResults().length === 0), 'nothing is computed for it');
  ok(await page.locator(`[data-tt="${tt}"] [data-ap-note][data-ap-state="draft"]`).count() === 1, 'the properties say it is not applied yet');
  const miss = await page.locator(`[data-tt="${tt}"] [data-ap-note]`).first().textContent();
  ok(/surface/.test(miss) && /shape/.test(miss), 'and what is missing: ' + miss);
  ok(await page.locator(`[data-tt="${tt}"] [data-ap-apply]`).isDisabled(), 'Apply is off while something is missing');
  const apBox = await page.locator(`[data-tt="${tt}"] [data-ap-apply]`).boundingBox(), addBox = await page.locator(`[data-tt-shape-add="${tt}"]`).boundingBox();
  ok(apBox && addBox && apBox.y > addBox.y, 'Apply sits under "Add a shape"', [apBox?.y, addBox?.y]);
  await shot('01-tt-draft.png');
  { // the note and Apply are reachable by scrolling the panel (the PRO side area is small): after scrolling they sit inside the scrolling box
    await page.locator(`[data-tt="${tt}"] [data-ap-apply]`).scrollIntoViewIfNeeded(); await page.waitForTimeout(200);
    const r = await E((id) => { const b = document.querySelector(`[data-tt="${id}"] [data-ap-apply]`), n = document.querySelector(`[data-tt="${id}"] [data-ap-note]`); let sc = b.parentElement; while (sc && !(sc.scrollHeight > sc.clientHeight + 2 && /auto|scroll/.test(getComputedStyle(sc).overflowY))) sc = sc.parentElement; const q = sc?.getBoundingClientRect(), x = b.getBoundingClientRect(), y = n.getBoundingClientRect(); return { scroller: !!sc, apply: !!q && x.top >= q.top - 1 && x.bottom <= q.bottom + 1, note: !!q && y.height > 0, noteRight: y.right <= innerWidth + 1 && (!q || y.right <= q.right + 1) }; }, tt);
    ok(r.apply && r.note && r.noteRight, 'after scrolling, Apply and the "Not applied yet" note are inside the panel and not cut at its side', r);
    await shot('01b-tt-draft-scrolled.png'); }
  await page.selectOption(`[data-tt-surface="${tt}"]`, 'fg'); await page.waitForTimeout(300);
  await page.click(`[data-tt-shape-add="${tt}"]`); await page.waitForTimeout(300);
  ok(await page.locator(`[data-tt="${tt}"] [data-ap-apply]`).isDisabled(), 'surface set, shape row empty: still off');
  ok(await state((p) => p.state.terrainTemplates[0].shapes?.length === 1 && !p.state.terrainTemplates[0].shapes[0].clip), 'the new shape row took no shape on its own');
  await page.selectOption(`[data-tt-shape="${tt}"]`, 'pad:p1'); await page.waitForTimeout(300);
  ok(await page.locator(`[data-tt="${tt}"] [data-ap-apply]`).isEnabled(), 'surface and shape set: Apply is on');
  ok(await runs('terrain-tpl') === t0 && await runs('graded') === g0, 'three edits later: 0 rebuilds of the quantities and the graded surface', [await runs('terrain-tpl') - t0, await runs('graded') - g0]);
  await shot('02-tt-ready.png');
  // leave the panel: nothing is lost
  await sel('pad', 'p2'); await showProject();
  ok(await state((p) => p.state.terrainTemplates[0].draft === true && p.state.terrainTemplates[0].shapes[0].clip.id === 'p1'), 'picking something else and coming back: the draft is still there');
  const s1 = await steps();
  await page.locator(`[data-tt="${tt}"] [data-ap-apply]`).scrollIntoViewIfNeeded();
  await page.click(`[data-tt="${tt}"] [data-ap-apply]`); await page.waitForTimeout(700);
  ok(await steps() === s1 + 1, 'Apply is ONE undo step', [s1, await steps()]);
  ok(await runs('terrain-tpl') === t0 + 1, 'and one rebuild of the quantities', await runs('terrain-tpl') - t0);
  ok(await state((p) => { const x = p.state.terrainTemplates[0]; return !x.draft && x.surface === 'fg' && x.clip.id === 'p1' && p.terrainResults().length === 1 && !p.terrainResults()[0].problem; }), 'the template is made on the pad');
  ok(await page.locator(`[data-tt="${tt}"] [data-tt-qty]`).count() === 1, 'its quantities are shown');
  await shot('03-tt-applied.png');
  await E(() => window.civilcraft.undo?.() ?? window.civilcraft.project.undo());
  ok(await state((p) => p.state.terrainTemplates[0].draft === true), 'one undo puts it back to the draft');
  await E(() => window.civilcraft.redo?.() ?? window.civilcraft.project.redo()); await showProject();
  console.log('\nTerrain template: a change waits');
  const t1 = await runs('terrain-tpl'), s2 = await steps();
  await page.selectOption(`[data-tt-shape="${tt}"]`, 'pad:p2'); await page.waitForTimeout(400);
  ok(await page.locator(`[data-tt="${tt}"] [data-ap-note][data-ap-state="pending"]`).count() === 1, 'the properties mark the change as waiting');
  ok(await state((p) => p.state.terrainTemplates[0].clip.id === 'p1' && p.state.terrainTemplates[0].pend.clip.id === 'p2' && p.ttApplied()[0].clip.id === 'p1'), 'the plan keeps the applied shape (Pad A); the change waits');
  ok(await runs('terrain-tpl') === t1, 'no rebuild for the waiting change');
  await page.fill(`[data-tt-name="${tt}"]`, 'Gravel pad'); await page.press(`[data-tt-name="${tt}"]`, 'Enter'); await page.waitForTimeout(300);
  ok(await state((p) => p.state.terrainTemplates[0].name === 'Gravel pad' && p.state.terrainTemplates[0].pend.name === 'Gravel pad'), 'a new name is never held back');
  await shot('04-tt-pending.png');
  // Esc and another selection keep it
  await page.keyboard.press('Escape'); await sel('pad', 'p1'); await showProject();
  ok(await state((p) => !!p.state.terrainTemplates[0].pend), 'Esc and picking something else keep the waiting change');
  // save and reopen with the pending change and a draft
  await page.locator('[data-tt-add]').scrollIntoViewIfNeeded(); await page.click('[data-tt-add]'); await page.waitForTimeout(400);
  const saved = await state((p) => JSON.stringify(p.toJSON()));
  const sj = JSON.parse(saved);
  ok(sj.terrainTemplates.length === 1 && sj.terrainTemplateDrafts?.length === 1 && sj.terrainTemplates[0].pend, 'saved: the draft has its own key, the pending change rides in its template');
  await open(saved, 'apply1211b.civilcraft.json'); await showProject();
  ok(await state((p) => p.state.terrainTemplates.length === 2 && p.state.terrainTemplates.some((x) => x.draft) && p.state.terrainTemplates.some((x) => x.pend)), 'reopened: the draft and the waiting change are back');
  ok(await page.locator('[data-ap-note][data-ap-state="draft"]').count() === 1 && await page.locator('[data-ap-note][data-ap-state="pending"]').count() === 1, 'and marked');
  const s3 = await steps();
  await page.click(`[data-tt="${tt}"] [data-ap-apply]`); await page.waitForTimeout(600);
  ok(await steps() === s3 + 1 && await state((p) => p.state.terrainTemplates[0].clip.id === 'p2' && !p.state.terrainTemplates[0].pend && p.terrainResults().length === 1), 'Apply on the waiting change: one undo step, the template moves to Pad B');
  await shot('05-tt-reopened-applied.png');

  console.log('\nClip boundary');
  await showProject();
  await page.locator('[data-mg-add]').scrollIntoViewIfNeeded();
  const g1 = await runs('graded'), s4 = await steps();
  await page.click('[data-mg-add]'); await page.waitForTimeout(500);
  const cl = await state((p) => p.state.merge.clips[0].id);
  ok(await state((p) => p.state.merge.clips[0].draft === true && !p.state.merge.clips[0].shape), 'a new clip boundary is a draft and takes no shape');
  ok(await runs('graded') === g1, 'nothing is rebuilt or cut');
  ok(await page.locator('[data-ap="clips"] [data-ap-note][data-ap-state="draft"]').count() === 1 && /shape/.test(await page.locator('[data-ap="clips"] [data-ap-note]').first().textContent()), 'the properties say it is not applied yet, and what is missing');
  ok(await page.locator('[data-ap="clips"] [data-ap-apply]').isDisabled(), 'Apply is off');
  const a2 = await page.locator('[data-ap="clips"] [data-ap-apply]').boundingBox(), b2 = await page.locator('[data-mg-add]').boundingBox();
  ok(a2 && b2 && a2.y < b2.y, 'Apply sits above "Add a clip boundary"', [a2?.y, b2?.y]);
  await shot('06-clip-draft.png');
  await page.selectOption(`[data-mg-shape="${cl}"]`, 'pad:p2'); await page.waitForTimeout(400);
  ok(await page.locator('[data-ap="clips"] [data-ap-apply]').isEnabled() && await runs('graded') === g1, 'shape set: Apply on, still no rebuild');
  const s5 = await steps();
  await page.click('[data-ap="clips"] [data-ap-apply]'); await page.waitForTimeout(600);
  ok(await steps() === s5 + 1 && await runs('graded') >= g1 + 1, 'Apply: one undo step, the graded surface rebuilt', [await steps() - s5, await runs('graded') - g1]);
  ok(await state((p) => !p.state.merge.clips[0].draft && p.mergeApplied().clips.length === 1), 'the clip boundary is applied');
  await page.selectOption(`[data-mg-mode="${cl}"]`, 'in'); await page.waitForTimeout(400);
  ok(await state((p) => p.state.merge.clips[0].mode === 'out' && p.state.merge.clips[0].pend.mode === 'in'), 'a changed mode waits; the applied mode still works');
  await shot('07-clip-pending.png');
  await page.click('[data-ap="clips"] [data-ap-apply]'); await page.waitForTimeout(500);
  ok(await state((p) => p.state.merge.clips[0].mode === 'in' && !p.state.merge.clips[0].pend), 'Apply makes the mode change');
  await page.click('[data-mg-add]'); await page.waitForTimeout(300);
  const saved2 = await state((p) => JSON.stringify(p.toJSON()));
  await open(saved2, 'apply1211c.civilcraft.json'); await showProject();
  ok(await state((p) => p.state.merge.clips.length === 2 && p.state.merge.clips[1].draft === true && p.mergeApplied().clips.length === 1), 'save and reopen: the draft clip boundary is back as a draft');

  console.log('\nApply each change at once');
  await page.locator('[data-ap="clips"] [data-ap-auto]').scrollIntoViewIfNeeded();
  await page.check('[data-ap="clips"] [data-ap-auto]'); await page.waitForTimeout(300);
  ok(await E(() => JSON.parse(localStorage.getItem('civilcraft.settings') || '{}').applyAtOnce === true), 'the check box is remembered with the settings');
  const g2 = await runs('graded');
  await page.locator('[data-tt-add]').scrollIntoViewIfNeeded(); await page.click('[data-tt-add]'); await page.waitForTimeout(500);
  ok(await state((p) => { const x = p.state.terrainTemplates[p.state.terrainTemplates.length - 1]; return !x.draft && x.surface === 'eg'; }), 'on: a new terrain template is made at once on the existing ground (the old way)');
  await page.uncheck('[data-ap="clips"] [data-ap-auto]'); await page.waitForTimeout(300);
  ok(await E(() => !JSON.parse(localStorage.getItem('civilcraft.settings') || '{}').applyAtOnce), 'off again');
  await shot('08-auto-off.png');
} catch (e) { fail++; console.log('  FAIL threw: ' + e.message); }
finally { await browser.close(); admin('down'); }
if (problems.length) { console.log('\nproblems:'); for (const p of problems.slice(0, 10)) console.log('  ' + p); }
console.log('\n' + pass + ' passed, ' + fail + ' failed, ' + Math.round((Date.now() - T0) / 1000) + ' s');
process.exit(fail ? 1 : 0);
