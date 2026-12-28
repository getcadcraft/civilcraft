/* SPDX-License-Identifier: Apache-2.0 */
// MW.1278: safe graphics and Help > Activity log on the /lab pages. Used by tools/<app>-test/browser-gfx-safe.mjs and tools/safegfx/browser-all.mjs.
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const OUT = path.resolve('tmp/shots/mw1278');

/** open: what brings the 3D view up; failText: the app's own message when 3D will not start. */
const APPS = {
  partcraft: { key: 'partcraft.safeGraphics', failText: /cannot show 3D/, broken: 'broken.partcraft.json' },
  modelcraft: { key: 'modelcraft.safeGraphics', failText: /would not start 3D graphics/, broken: 'broken.modelcraft' },
  civilcraft: {
    key: 'civilcraft.safeGraphics', failText: /3D view could not start/, broken: 'broken.civilcraft',
    open: async (page) => {
      await page.click('[data-sample]'); await page.waitForSelector('[data-import][open]', { timeout: 60000 }); await page.click('[data-imp-ok]');
      await page.waitForFunction(() => !document.querySelector('[data-cmd="view3d"]')?.disabled, null, { timeout: 60000 });
      await page.click('[data-cmd="view3d"]');
    },
  },
  cadcraft: { key: 'cadcraft.safeGraphics', failText: /would not start 3D graphics/, broken: 'broken.dwg', open: async (page) => { await page.click('[data-tabs] [role="tab"]:has-text("3D")', { timeout: 60000 }); } },
  bimcraft: { key: 'bimcraft.safeGraphics', broken: 'broken.ifc' },
};

export async function run({ safe = [], log = [] }) {
  fs.mkdirSync(OUT, { recursive: true });
  let pass = 0, fail = 0;
  const ok = (c, what, detail = '') => { if (c) pass++; else fail++; console.log((c ? '  ok    ' : '  FAIL  ') + what + (detail ? ' (' + detail + ')' : '')); };
  const errors = [];
  const browser = await launch({ webgl: true });
  const fresh = async (noGl = false, preset = null) => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'] });
    await ctx.addCookies(labCookie());
    await ctx.addInitScript(({ noGl, preset }) => {
      window.__gl = [];
      const g = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, attrs) {
        if (/webgl/i.test(String(type))) {
          if (noGl) return null;
          window.__gl.push({ canvas: this, antialias: attrs?.antialias, preserve: !!attrs?.preserveDrawingBuffer });
        }
        return g.call(this, type, attrs);
      };
      if (preset && !sessionStorage.getItem('mw1278-preset')) { localStorage.setItem(preset, '1'); sessionStorage.setItem('mw1278-preset', '1'); }
    }, { noGl, preset });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
    page.on('dialog', (d) => d.accept().catch(() => {}));
    return { ctx, page };
  };
  const load = async (page, app) => {
    await page.goto(BASE + '/lab/' + app + '?space=paper', { waitUntil: 'load', timeout: 120000 });
    await page.waitForFunction(() => window.ccAboutLog && window.ccActivityLog, null, { timeout: 60000 });
    await sleep(3500);
    while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await sleep(200); }
  };
  const open3d = async (page, app) => { if (APPS[app].open) await APPS[app].open(page); };
  const store = (page, k) => page.evaluate((k) => localStorage.getItem(k), k);
  // the 3D view's own context: the last one asked for with preserveDrawingBuffer on a canvas in the page
  const view = (page) => page.evaluate(() => { const v = window.__gl.filter((x) => x.preserve && x.canvas.isConnected && x.canvas.clientWidth > 200).pop(); return v ? { antialias: v.antialias, w: v.canvas.width, cssw: v.canvas.clientWidth } : null; });
  const chip = (page) => page.evaluate(() => { const c = document.querySelector('[data-safe-chip]'); if (!c || !c.getClientRects().length) return ''; return c.textContent; });
  const box = (page) => page.evaluate(() => { const i = document.querySelector('[data-app-settings] [data-safe-choice]'); return i ? i.value : null; });

  for (const app of safe) {
    const A = APPS[app];
    console.log('== ' + app + ': safe graphics');
    try {
      let { ctx, page } = await fresh();
      await load(page, app); await open3d(page, app); await sleep(3000);
      let v = await view(page);
      ok(v && v.antialias === true && !(await chip(page)), 'normal start: smoothed edges, no note', JSON.stringify(v));
      ok(await store(page, A.key + '.starting') === null, 'the start mark is gone after the first drawn frame');
      ok(await box(page) === 'auto', 'Drawn with is in Settings, on For this computer');
      await page.evaluate(() => document.querySelector('[data-settings-open]').click()); await sleep(800);
      // the Settings window shows one section at a time: find the switch by its search box
      await page.locator('input[placeholder="Search settings"]').first().fill('safe graphics').catch(() => {}); await sleep(800);
      const vis = await page.evaluate(() => { const f = document.querySelector('[data-app-settings] [data-safe-set]'); f?.scrollIntoView({ block: 'center' }); return !!(f && f.getClientRects().length); });
      ok(vis, 'the Settings fieldset is visible in the Settings window');
      await page.screenshot({ path: path.join(OUT, app + '-settings.png') });
      await page.evaluate(() => { const s = document.querySelector('[data-app-settings] [data-safe-choice]'); s.value = 'safe'; s.dispatchEvent(new Event('change', { bubbles: true })); });
      ok(await store(page, A.key) === '1' && await page.evaluate(() => !document.querySelector('[data-safe-reload]').hidden), 'choosing safe graphics stores it and says it takes effect on reload');
      await load(page, app); await open3d(page, app); await sleep(3000);
      v = await view(page);
      ok(v && v.antialias === false && Math.abs(v.w - v.cssw) <= 2, 'after reload: no smoothing, pixel ratio 1', JSON.stringify(v));
      ok(/Safe graphics is on/.test(await chip(page)) && /Try full graphics again/.test(await chip(page)), 'the note with Try full graphics again shows', await chip(page));
      ok(await page.evaluate(() => window.ccAboutLog.lines().some((l) => l.level === 'warn' && /Safe graphics is on/.test(l.msg))), 'the log names the plain settings');
      await page.screenshot({ path: path.join(OUT, app + '-safe.png') });
      await Promise.all([page.waitForNavigation({ timeout: 90000 }), page.click('[data-safe-off]')]);
      ok(await store(page, A.key) === null, 'Try full graphics again removes the choice and reloads');
      await ctx.close();

      ({ ctx, page } = await fresh(false, A.key + '.starting'));
      await load(page, app); await open3d(page, app); await sleep(3000);
      v = await view(page);
      ok(v && v.antialias === false && /did not finish starting/.test(await chip(page)), 'a start left unfinished: one step down by itself, and it says why', await chip(page));
      ok(await store(page, A.key) === null && await store(page, A.key + '.starting') === null, 'no choice stored, the mark used');
      await page.screenshot({ path: path.join(OUT, app + '-unfinished.png') });
      await load(page, app); await open3d(page, app); await sleep(2500);
      ok(/Safe graphics is on/.test(await chip(page)), 'the next load keeps the step');
      await Promise.all([page.waitForNavigation({ timeout: 90000 }), page.click('[data-safe-off]')]);
      await load(page, app); await open3d(page, app); await sleep(2500);
      ok(!(await chip(page)), 'after Try full graphics again it is normal');
      await ctx.close();

      ({ ctx, page } = await fresh(true));
      await load(page, app); await open3d(page, app); await sleep(4000);
      const body = await page.evaluate(() => document.body.innerText);
      ok(!A.failText.test(body) && /Drawn by the processor/.test(await chip(page)), '3D graphics refused: drawn by the processor, no failure message', await chip(page));
      await page.screenshot({ path: path.join(OUT, app + '-failed.png') });
      ok(await store(page, A.key + '.starting') === null && await store(page, A.key + '.step') === 'cpu', 'no start mark left, the step that drew is kept');
      await ctx.close();
    } catch (e) { ok(false, app + ' safe graphics run', String(e.message).split('\n')[0]); }
  }

  for (const app of log) {
    const A = APPS[app];
    console.log('== ' + app + ': activity log');
    try {
      const { ctx, page } = await fresh();
      await load(page, app);
      await page.evaluate((name) => {
        const dt = new DataTransfer(); dt.items.add(new File(['{this is not a model'], name));
        const at = document.querySelector('canvas') || document.body;
        for (const t of ['dragenter', 'dragover', 'drop']) at.dispatchEvent(new DragEvent(t, { dataTransfer: dt, bubbles: true, cancelable: true }));
      }, A.broken);
      // BimCraft asks for the units first and reports the failure when that question is closed
      for (let i = 0; i < 80 && !(await page.evaluate(() => window.ccAboutLog.lines().some((l) => l.level === 'error'))); i++) {
        if (app === 'bimcraft' && i % 10 === 9) await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
        await sleep(500);
      }
      const own = await page.evaluate(() => window.ccAboutLog.lines().filter((l) => l.level === 'error').map((l) => l.msg));
      ok(own.length > 0, 'a broken file leaves an error line', own.slice(-1)[0]);
      await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
      await page.evaluate(() => window.ccAboutLog.note('mw1278 test warning', 'warn'));
      // through Help: the help panel's button, or the Help menu of a menu-bar layout
      await page.keyboard.press('F1'); await sleep(2500);
      const link = page.locator('[data-activity-log-open]').first();
      ok(await link.count() === 1 && await link.isVisible(), 'Help has an Activity log entry');
      await link.click(); await sleep(600);
      const rows = await page.evaluate(() => [...document.querySelectorAll('[data-activity-log][open] .al-row')].map((r) => ({ level: r.dataset.level, text: r.textContent, mark: !!r.querySelector('.al-mark i') })));
      ok(rows.length >= 2 && rows.at(-1).text.includes('mw1278 test warning'), 'the window lists the lines, newest last', rows.length + ' lines');
      ok(rows.some((r) => r.level === 'error' && r.mark) && rows.some((r) => r.level === 'warn' && r.mark), 'warnings and errors carry a mark');
      ok(/Kept on this device: this session and the two before\. Nothing is sent\./.test(await page.locator('[data-al-note]').innerText()), 'the note line');
      await page.screenshot({ path: path.join(OUT, app + '-log.png') });
      await page.selectOption('[data-al-only]', 'problems'); await sleep(300);
      const only = await page.$$eval('[data-activity-log] .al-row', (r) => r.map((x) => x.dataset.level));
      ok(only.length > 0 && only.every((l) => l !== 'info'), 'Only warnings and errors', only.join(','));
      await page.selectOption('[data-al-only]', 'all');
      ok(await page.evaluate(() => window.ccAboutLog.lines().some((l) => l.kind === 'step' && /^App ready/.test(l.msg) && l.ms > 0)), 'the log holds steps with times (MW.1481)');
      await page.click('[data-al-copy]'); await sleep(500);
      const clip = await page.evaluate(() => navigator.clipboard.readText().catch((e) => 'ERR ' + e.message));
      const report = await page.evaluate(() => window.ccAboutLog.report());
      const body = (s) => s.replace(/\r/g, '').split('\n').filter((l) => !/^Time: /.test(l)).join('\n');
      ok(body(clip) === body(report) && clip.includes('mw1278 test warning'), 'Copy gives the same text the problem report attaches', clip.slice(0, 40).replace(/\n/g, ' '));
      await page.evaluate(() => { window.showSaveFilePicker = undefined; });   // MW.1481: with a picker Save asks where; without one it downloads
      const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), page.click('[data-al-save]')]);
      ok(new RegExp('^' + app + '-activity-\\d{4}-\\d\\d-\\d\\d\\.txt$').test(dl.suggestedFilename()) && fs.readFileSync(await dl.path(), 'utf8').includes('mw1278 test warning'), 'Save', dl.suggestedFilename());
      await ctx.close();
    } catch (e) { ok(false, app + ' activity log run', String(e.message).split('\n')[0]); }
  }
  ok(errors.length === 0, 'no page errors', errors.slice(0, 6).join(' | '));
  await browser.close();
  console.log(`\n${pass} ok, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
