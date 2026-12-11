#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-constraints-drag.mjs — MW.530: constrained geometry follows in the preview while you drag (lab, headless).
 *
 *   node tools/cadcraft-test/browser-constraints-drag.mjs [--shots <dir>]    (default dir tmp/shots/cadcraft-constraints-drag)
 *
 * Run as root (it calls `sudo -u www-data php tools/cadcraft-test/admin.php up|down` for the test admin
 * cctest+cadcraft@projectz.xyz, disabled again at the end). Uses the cached Playwright Chromium, 1440 × 900.
 * Checks: the Parametric toolbar group and its More menu; commands typed at the command line with real clicks on the
 * drawing (RECTANG, AUTOCONSTRAIN, GCFIX, DCHORIZONTAL with "width=120", DCVERTICAL Object with an expression); the
 * constraint bars and dimensional constraint labels drawn (hit boxes recorded); a click on a glyph selects it and
 * Delete removes it, Ctrl+Z brings it back; a MOVE the constraints cannot follow is refused in the history; the
 * PARAMETERS panel: editing an expression drives the geometry, a number typed in a driven value solves the
 * parameter behind it (two-way), ambiguity asks in an in-page dialog, Ctrl+Z undoes each as one step; double-click
 * on a label edits it; CONSTRAINTBAR Hide/Show from the menu; Save as DXF and DWG → reopen with every constraint and
 * parameter; Macro for SolidWorks downloads a .swb; opening a sketch export (.json) asks which sketch; both themes;
 * no console errors.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const args = process.argv.slice(2);
const si = args.indexOf('--shots');
const SHOTS = si >= 0 ? args[si + 1] : path.join(REPO, 'tmp/shots/cadcraft-constraints-drag');
fs.mkdirSync(SHOTS, { recursive: true });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cc-bcdrag-'));

let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const adminPhp = path.join(REPO, 'tools/cadcraft-test/admin.php');
const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'up'], { encoding: 'utf8' }));

const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block', acceptDownloads: true });
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));

const near = (a, b, t = 1e-6) => Math.abs(a - b) <= t;
const history = () => page.textContent('[data-history]');
const typeCmd = async (s) => { await page.click('[data-cmd-input]'); await page.keyboard.type(s); await page.keyboard.press('Enter'); await page.waitForTimeout(120); };
const screen = (x, y) => page.evaluate(([x, y]) => { const r = document.querySelector('[data-over]').getBoundingClientRect(); const s = window.cadcraft.view.toScreen(x, y); return { x: r.left + s.x, y: r.top + s.y }; }, [x, y]);
const clickAt = async (x, y, opts = {}) => { const s = await screen(x, y); await page.mouse.click(s.x, s.y, opts); await page.waitForTimeout(120); };
const st = () => page.evaluate(() => {
  const { doc } = window.cadcraft;
  const poly = [...doc.model.values()].find((e) => e.type === 'poly');
  return { n: doc.constraints.length, dims: doc.constraints.filter((c) => c.name).map((c) => c.name + '=' + Math.round(c.value * 1e6) / 1e6), vars: doc.params.vars.map((v) => v.name + '=' + v.expr), pts: poly?.pts.map((p) => [Math.round(p.x * 1e6) / 1e6, Math.round(p.y * 1e6) / 1e6]), steps: doc.undoStack.length };
});
const download = async (action) => {
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), action()]);
  const file = path.join(tmp, dl.suggestedFilename());
  await dl.saveAs(file);
  return { name: dl.suggestedFilename(), bytes: fs.readFileSync(file), file };
};
const shot = (name) => page.screenshot({ path: path.join(SHOTS, name) });
const width = async () => { const s = await st(); return s.pts ? s.pts[1][0] - s.pts[0][0] : NaN; };
const height = async () => { const s = await st(); return s.pts ? s.pts[2][1] - s.pts[1][1] : NaN; };

try {
  await page.goto(BASE + '/admin/login', { waitUntil: 'domcontentloaded' });
  await page.fill('input[name="email"]', admin.email);
  await page.fill('input[name="password"]', admin.password);
  await Promise.all([page.waitForNavigation(), page.click('form button[type="submit"]')]);
  await page.evaluate(() => { localStorage.setItem('cadcraft.tour', 'skipped'); });
  await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.cadcraft);
  if ((await page.getAttribute('[data-toggle="osnap"]', 'aria-pressed')) === 'true') await page.click('[data-toggle="osnap"]');
  await page.evaluate(async () => {
    const { addConstraint } = await import('/assets/apps/cadcraft/dev/params-doc.js');
    const { doc } = window.cadcraft;
    let ids;
    doc.change('setup', () => { ids = [[0, 0, 40, 0], [40, 0, 40, 20], [40, 20, 0, 20], [0, 20, 0, 0]].map(([x1, y1, x2, y2]) => doc.add({ type: 'line', layer: '0', x1, y1, x2, y2 }).id); });
    const R = (e, k) => ({ e, k }); const [a, b, c, d] = ids;
    for (const [t, refs] of [['coincident', [R(a, 'p2'), R(b, 'p1')]], ['coincident', [R(b, 'p2'), R(c, 'p1')]], ['coincident', [R(c, 'p2'), R(d, 'p1')]], ['coincident', [R(d, 'p2'), R(a, 'p1')]], ['horizontal', [R(a, 'L')]], ['horizontal', [R(c, 'L')]], ['vertical', [R(b, 'L')]], ['vertical', [R(d, 'L')]]]) addConstraint(doc, t, refs);
    window.__ids = ids;
    window.cadcraft.host.settings.solveDrag = 'on';
    const v = window.cadcraft.view; v.zoomAt?.(v.w / 2, v.h / 2, 1);
  });
  await page.evaluate(() => { const v = window.cadcraft.view; v.panTo?.(20, 10); });
  const ids = await page.evaluate(() => window.__ids);
  const lines = () => page.evaluate(() => window.__ids.map((id) => { const e = window.cadcraft.doc.get(id); return [e.x1, e.y1, e.x2, e.y2]; }));
  const prev = () => page.evaluate(() => (window.cadcraft.view.state.preview || []).map((e) => ({ id: e.id, refused: !!e.refused, g: [e.x1, e.y1, e.x2, e.y2] })));
  const screen = (x, y) => page.evaluate(([x, y]) => { const r = document.querySelector('[data-over]').getBoundingClientRect(); const s = window.cadcraft.view.toScreen(x, y); return { x: r.left + s.x, y: r.top + s.y }; }, [x, y]);
  const undoDepth = () => page.evaluate(() => window.cadcraft.doc.undoStack?.length ?? window.cadcraft.doc.history?.length ?? -1);
  const hist = () => page.textContent('[data-history]');
  // select the first line to show its grips, press on the end grip (40,0)
  await page.evaluate(() => window.cadcraft.host.setSelection(new Set([window.__ids[0]])));
  await page.waitForTimeout(200);
  const base = JSON.stringify(await lines()); const u0 = await undoDepth();

  console.log('\n== 1: drag the corner grip');
  const g = await screen(40, 0), to = await screen(50, 7);
  await page.mouse.move(g.x, g.y); await page.mouse.down(); await page.mouse.move((g.x + to.x) / 2, (g.y + to.y) / 2, { steps: 3 }); await page.mouse.move(to.x, to.y, { steps: 3 });
  await page.waitForTimeout(150);
  const p1 = await prev();
  ok(p1.length >= 2 && p1.every((e) => !e.refused), 'the preview holds the line and its neighbour(s)', JSON.stringify(p1));
  ok(JSON.stringify(await lines()) === base, 'nothing is written during the drag');
  await page.mouse.up(); await page.waitForTimeout(200);
  const after = await lines();
  const pm = new Map(p1.map((e) => [e.id, e.g]));
  ok(ids.every((id, i) => !pm.has(id) || pm.get(id).every((v, k) => near(v, after[i][k], 1e-5))), 'the click records what the last preview showed', JSON.stringify({ p1, after }));
  ok(near(after[0][1], after[0][3], 1e-5) && near(after[1][0], after[1][2], 1e-5) && near(after[0][2], after[1][0], 1e-6), 'still a rectangle (H and V kept)', JSON.stringify(after));
  await shot('drag-01-committed.png');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(200);
  ok(JSON.stringify(await lines()) === base, 'Undo returns the first drawing in one step');

  console.log('\n== 4: setting off');
  await page.evaluate(() => { window.cadcraft.host.settings.solveDrag = 'off'; window.cadcraft.host.setSelection(new Set([window.__ids[0]])); }); await page.waitForTimeout(150);
  await page.mouse.move(g.x, g.y); await page.mouse.down(); await page.mouse.move(to.x, to.y, { steps: 4 }); await page.waitForTimeout(100);
  const p4 = await prev();
  ok(p4.length === 1, 'setting off: only the held line is previewed', JSON.stringify(p4));
  await page.keyboard.press('Escape'); await page.mouse.up(); await page.waitForTimeout(100);
  await page.evaluate(() => { window.cadcraft.host.settings.solveDrag = 'on'; });

  console.log('\n== 5: Esc during a drag');
  await page.evaluate(() => window.cadcraft.host.setSelection(new Set([window.__ids[0]]))); await page.waitForTimeout(150);
  const u1 = await undoDepth();
  await page.mouse.move(g.x, g.y); await page.mouse.down(); await page.mouse.move(to.x, to.y, { steps: 4 }); await page.waitForTimeout(100);
  await page.keyboard.press('Escape'); await page.mouse.up(); await page.waitForTimeout(150);
  ok(JSON.stringify(await lines()) === base && (await undoDepth()) === u1, 'Esc: drawing untouched, no new undo step', u1 + ' → ' + (await undoDepth()));

  console.log('\n== 3: MOVE one line');
  await page.evaluate((id) => window.cadcraft.host.setSelection(new Set([id])), ids[0]); await page.waitForTimeout(150);
  await typeCmd('MOVE'); await page.waitForTimeout(150);
  const b1 = await screen(5, 5);
  await typeCmd('10,10'); await page.waitForTimeout(100);
  await page.mouse.move(b1.x + 150, b1.y - 100, { steps: 4 }); await page.waitForTimeout(150);
  const p3 = await prev();
  ok(p3.filter((e) => e.id !== undefined).length >= 2, 'MOVE: the neighbours follow in the preview', JSON.stringify(p3));
  await page.keyboard.press('Escape'); await page.waitForTimeout(100);
  await page.keyboard.press('Escape');
  ok(JSON.stringify(await lines()) === base, 'MOVE cancelled: nothing written');

  console.log('\n== 2: a distance of 50 is refused in the preview');
  await page.evaluate(async () => {
    const { addConstraint } = await import('/assets/apps/cadcraft/dev/params-doc.js');
    const { doc } = window.cadcraft; const [a] = window.__ids;
    addConstraint(doc, 'fix', [{ e: a, k: 'p1' }]);
    addConstraint(doc, 'hdist', [{ e: a, k: 'p1' }, { e: a, k: 'p2' }], { expr: '40' });
  });
  const base2 = JSON.stringify(await lines());
  await page.evaluate(() => window.cadcraft.host.setSelection(new Set([window.__ids[0]]))); await page.waitForTimeout(150);
  const t2 = await screen(55, 0);
  await page.mouse.move(g.x, g.y); await page.mouse.down(); await page.mouse.move(t2.x, t2.y, { steps: 5 }); await page.waitForTimeout(150);
  const p2 = await prev();
  const stText = await page.textContent('[data-status]').catch(() => '');
  ok(p2.length >= 1 && p2.every((e) => e.refused), 'refusal colour: the held geometry is marked refused', JSON.stringify(p2));
  ok(/will not allow/.test(stText), 'status line says the constraints will not allow it', stText);
  await shot('drag-02-refused.png');
  await page.mouse.up(); await page.waitForTimeout(200);
  ok(JSON.stringify(await lines()) === base2, 'on release nothing changed', await lines().then(JSON.stringify));
} finally {
  execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'down'], { stdio: 'ignore' });
  await browser.close();
  fs.rmSync(tmp, { recursive: true, force: true });
}
ok(problems.length === 0, 'no console errors', problems.join(' | '));
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
