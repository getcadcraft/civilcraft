// SPDX-License-Identifier: Apache-2.0
// SuperCad Studio start-up, frame by frame (2026-12-06, owner: the apps' side panels "first appear inside the canvas/view area and then pop into the far-left
// wall once start-up finishes"). The real lab page as the shared test admin, PRO-cad1; for Build › Building (BimCraft, inline) and the 3D model (ModelCraft,
// framed): the view is put in front, the page started again, and every animation frame is recorded in the page (startup-recorder.js) while the browser's
// screencast keeps the painted frames. Checks:
//   - at no recorded frame is an app's left panel inside the view, or its right panel drawn over the view's left half
//   - the drawing's left edge never moves once it shows
//   - the panel ends in the wall; nothing stays held (.sc-wall-pending, .sc-app-holding) once the app is ready
//   - the classic layout holds nothing (the app shows its own panel in the view, as before)
//   node tools/super-test/startup-no-pop.mjs [--shots <dir>]   (--shots keeps the screencast frames, <dir>/<view>/<ms>.jpg)
// Lab page, one Chromium, about 2 minutes. Not run by run-all.mjs (it signs in): run it alone.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs'; import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.resolve(HERE, '../..');
const { chromium } = await import(path.join(ROOT, 'node_modules/playwright-core/index.mjs'));
const shots = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : null;
const admin = cmd => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(ROOT, 'tools/cadcraft-test/admin.php'), cmd, 'shots'], { encoding: 'utf8' }));
const cache = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cache).filter(d => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map(s => path.join(cache, build, s)).find(p => fs.existsSync(p));
const RECORDER = path.join(HERE, 'startup-recorder.js');

let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
admin('up');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
async function startup(view, layout) {
  const s = admin('session');
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 950 } });
  await ctx.addCookies([{ name: s.name, value: s.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  await ctx.addInitScript(l => { try { localStorage.setItem('cc-workspace', l); localStorage.setItem('cc-super-home', 'off'); } catch { /* no storage */ } }, layout);   // Home off, as the other Super tests: the window itself starts
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', e => errors.push(String(e.message)));
  await page.goto('https://getcadcraft.com/lab/supercadstudio#editor', { waitUntil: 'load' });
  await page.waitForFunction(() => window.superWindow && window.superWindow.ready, null, { timeout: 40000 }); await page.evaluate(() => window.superWindow.ready);
  // the view in front, as a person puts it there; the window opens with it next time
  if (view === 'model') { if (await page.locator('[data-pb-panel="model"]').count()) await page.click('[data-pb-panel="model"]'); else await page.evaluate(() => { const w = window.superWindow; w.M.showPanel(w.state, 'model'); w.M.setActiveTab(w.state, 'model'); w.render(); }); } else { await page.click('[data-ws-tab="build"]').catch(() => {}); await page.click('[data-panel-tab="bim"]').catch(() => {}); }
  await page.waitForFunction(v => document.querySelector(`[data-panel="${v}"]`)?.dataset.mount === 'ready', view, { timeout: 90000 });
  await page.waitForTimeout(2500);
  // start again, recorded
  await page.addInitScript({ path: RECORDER });
  const dir = shots ? path.join(shots, view + (layout === 'pro-cad1' ? '' : '-' + layout)) : null;
  if (dir) { fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true }); }
  const cdp = await ctx.newCDPSession(page); const t0 = Date.now(); let frames = 0;
  cdp.on('Page.screencastFrame', async f => { frames++; if (dir) fs.writeFileSync(path.join(dir, String(Date.now() - t0).padStart(5, '0') + '.jpg'), Buffer.from(f.data, 'base64')); await cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {}); });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 40, maxWidth: 800, maxHeight: 475, everyNthFrame: 1 });
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(v => document.querySelector(`[data-panel="${v}"]`)?.dataset.mount === 'ready', view, { timeout: 90000 }).catch(() => {});
  await page.waitForTimeout(3000);
  await cdp.send('Page.stopScreencast').catch(() => {});
  const log = await page.evaluate(() => window.__pop || []);
  const end = await page.evaluate(v => ({
    held: document.querySelectorAll('.sc-wall-pending, .sc-app-holding').length,
    inWall: !!document.querySelector('.sc-wall-engine aside.sc-in-wall, .ws-properties [data-sc-wall-frame]'),
    ownPanel: (() => { const b = document.querySelector(`[data-panel="${v}"]`); const a = b && b.querySelector('aside[class*="-left"]'); if (v === 'model') { try { const d = document.querySelector('iframe[data-sc-frame="model"]').contentDocument; const x = d.querySelector('main aside[class*="-left"]'); return !!x && x.getClientRects().length > 0 && !d.documentElement.classList.contains('sc-wall-out'); } catch { return false; } } return !!a && a.getClientRects().length > 0 && getComputedStyle(a).visibility !== 'hidden'; })(),
  }), view);
  if (dir) fs.writeFileSync(path.join(dir, 'record.json'), JSON.stringify(log, null, 1));
  if (layout !== 'pro-cad1') { await page.evaluate(() => window.ccShellWorkspace?.set('pro-cad1')); await page.waitForTimeout(6000); }   // the account's layout choice syncs: leave it on PRO-cad1 for the next run
  await ctx.close();
  return { log, end, frames, errors };
}
try {
  for (const view of ['bim', 'model']) {
    const name = view === 'bim' ? 'Build › Building' : '3D model';
    const { log, end, frames, errors } = await startup(view, 'pro-cad1');
    const bad = log.filter(r => r.bad && r.bad.length), edges = log.filter(r => r.edge != null && r.front === view).map(r => r.edge);
    ok(frames > 30 && log.length > 0, `${name}: the start-up was recorded (${frames} painted frames, ${log.length} changes)`);
    ok(!bad.length, `${name}: no frame shows an app panel in the view: ` + bad.slice(0, 2).map(r => r.t + ' ms ' + r.bad[0]).join(' | '));
    ok(edges.length > 0, `${name}: the drawing showed`);
    ok(edges.every(e => Math.abs(e - edges[0]) <= 2), `${name}: its left edge never moved after it first showed: ` + [...new Set(edges)].join(', '));
    ok(end.inWall, `${name}: its panel ended in the wall`);
    ok(end.held === 0, `${name}: nothing is left held once the app is ready (${end.held})`);
    ok(!errors.filter(e => !/ResizeObserver|fetching the script/.test(e)).length, `${name}: no page errors: ` + errors.slice(0, 2).join(' / '));
  }
  // the classic layout: nothing is held, the app keeps its own panel in the view (unchanged)
  {
    const { end } = await startup('bim', 'standard');
    ok(end.held === 0 && !end.inWall, 'classic layout: nothing held, nothing in a wall');
    ok(end.ownPanel, 'classic layout: the Building shows its own left panel in the view');
  }
} finally { await browser.close(); admin('down'); }
console.log(`startup-no-pop: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
