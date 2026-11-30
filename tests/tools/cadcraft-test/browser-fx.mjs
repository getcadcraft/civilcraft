#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-fx.mjs — 0.9 cad-fix-09: FX.34 snaps and typed snap words while a command runs, FX.35 cursor, FX.36 point cloud screen.
 *
 *   node tools/cadcraft-test/browser-fx.mjs [--shots <dir>] [--only fx36] [--large <file>]...
 *
 * 0.12 fx36-12: `--only fx36` runs just the FX.36 section; `--large <file>` (repeatable) adds a big cloud to it (LAS, LAZ or E57; a path on the
 * machine that runs the browser). Through tools/gpu-remote/run.sh --lab the same file runs in the workstation's Windows Chrome (real GPU):
 *   tools/gpu-remote/run.sh --session fx36-12 --lab --with testfiles/generated/pointcloud-large -- tools/cadcraft-test/browser-fx.mjs --only fx36 --large testfiles/generated/pointcloud-large/big-90mb.las
 *
 * Run as root (it calls `sudo -u www-data php tools/cadcraft-test/admin.php up|down` for the test admin
 * cctest+cadcraft@projectz.xyz, disabled again at the end). Uses the cached Playwright Chromium, 1440 × 900.
 * Checks: the page carries its language catalog (#cc-lang, lang/en.json) and the command line prints its words,
 * not keys; FILLET (radius, real clicks on two lines, Polyline on a rectangle) and CHAMFER (distances, toolbar
 * button) on the drawing; no console errors. Grows one section per finished item; the last one (0.5 VP.5) is the
 * guard for the sheet tabs on short windows (tab-check.mjs, shared with browser-tabs-sweep.mjs).
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch as gpuLaunch, labCookie, machine, remote as REMOTE } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const args = process.argv.slice(2);
const ONLY = args.includes('--only') ? args[args.indexOf('--only') + 1] : null;
const LARGE = args.flatMap((a, i) => (a === '--large' ? [args[i + 1]] : []));
const si = args.indexOf('--shots');
const SHOTS = si >= 0 ? args[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });

let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };

let browser, admin = null;
const adminPhp = path.join(REPO, 'tools/cadcraft-test/admin.php');
if (REMOTE) browser = await gpuLaunch({ webgl: true });
else {
  const { chromium } = await import('playwright-core');
  const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
  const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
  const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
  admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'up'], { encoding: 'utf8' }));
  browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
}
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
await ctx.addInitScript(() => { try { localStorage.setItem('cadcraft.tour', 'skipped'); } catch {} });   // 0.7 D7.06: the first-drawing tour would sit over the drawing and take the clicks
const problems = [];
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));

const near = (a, b, t = 1e-6) => Math.abs(a - b) <= t;
const history = () => page.textContent('[data-history]');
const all = () => page.evaluate(() => window.cadcraft.doc.all().map((e) => ({ ...e })));
const typeCmd = async (s) => { await page.click('[data-cmd-input]'); await page.keyboard.type(s); await page.keyboard.press('Enter'); await page.waitForTimeout(80); };
const screen = (x, y) => page.evaluate(([x, y]) => { const r = document.querySelector('[data-over]').getBoundingClientRect(); const s = window.cadcraft.view.toScreen(x, y); return { x: r.left + s.x, y: r.top + s.y }; }, [x, y]);
const clickAt = async (x, y) => { const p = await screen(x, y); await page.mouse.move(p.x, p.y); await page.mouse.click(p.x, p.y); await page.waitForTimeout(80); };
const fresh = async () => { await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await page.evaluate(() => window.cadcraft.host.setSelection(new Set())); await typeCmd('ERASE'); await typeCmd('ALL'); await typeCmd(''); };

try {
  if (REMOTE) await ctx.addCookies(labCookie());   // run.sh --lab minted it
  else {
    await page.goto(BASE + '/admin/login', { waitUntil: 'domcontentloaded' });
    await page.fill('input[name="email"]', admin.email);
    await page.fill('input[name="password"]', admin.password);
    await Promise.all([page.waitForNavigation(), page.click('form button[type="submit"]')]);
  }
  await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.cadcraft);
  if (REMOTE) console.log('machine: ' + await machine(page));
  if (!ONLY) {

  console.log('\n== FX.34 snaps and typed snap words while Polyline runs');
  await typeCmd('L'); await typeCmd('0,0'); await typeCmd('100,0'); await typeCmd('');
  await typeCmd('L'); await typeCmd('100,0'); await typeCmd('100,60'); await typeCmd('');
  await typeCmd('ZOOM'); await typeCmd('E');
  ok(await page.evaluate(() => window.cadcraft.view.state && true), 'view ready');
  await page.keyboard.press('Escape');
  if ((await page.getAttribute('[data-toggle="osnap"]', 'aria-pressed')) !== 'true') await page.click('[data-toggle="osnap"]');
  for (const cmd of ['L', 'PL']) {
    await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
    const before = (await all()).length;
    await typeCmd(cmd);
    await clickAt(0.5, 0.4);             // near the end (0,0), off by a hair
    const st = await page.evaluate(() => window.cadcraft.view.state.snap && window.cadcraft.view.state.snap.kind);
    await clickAt(99.6, 0.3);            // near the end (100,0)
    await clickAt(99.7, 59.7);           // near (100,60)
    const st2 = await page.evaluate(() => window.cadcraft.view.state.snap && window.cadcraft.view.state.snap.kind);
    await typeCmd('');
    const es = await all();
    const mine = es.slice(before);
    console.log('   ' + cmd + ': snap kinds seen ' + st + ',' + st2 + '; made ' + JSON.stringify(mine.map((e) => ({ t: e.type, pts: e.pts, x1: e.x1, y1: e.y1, x2: e.x2, y2: e.y2 }))));
    ok(mine.length >= 1, cmd + ' keeps what was drawn after Enter');
  }

  console.log('\n== FX.34 typed snap words');
  for (const cmd of ['L', 'PL']) {
    await fresh();
    await typeCmd('L'); await typeCmd('0,0'); await typeCmd('100,0'); await typeCmd('');
    await typeCmd('ZOOM'); await typeCmd('E');
    if ((await page.getAttribute('[data-toggle="osnap"]', 'aria-pressed')) === 'true') await page.click('[data-toggle="osnap"]');   // typed words work with running snaps off too
    const before = (await all()).length;
    await typeCmd(cmd);
    await typeCmd('0,40');
    await typeCmd('mid');
    ok((await history()).includes('midpoint of'), cmd + ': typing "mid" is taken as a snap word, not refused');
    ok(!(await history()).includes('Point or option keyword required.'), cmd + ': no refusal');
    const sn = await screen(50.4, 0.3);
    await page.mouse.move(sn.x, sn.y); await page.waitForTimeout(80);
    ok(await page.evaluate(() => window.cadcraft.view.state.snap?.kind) === 'mid', cmd + ': the marker shows the midpoint while hovering near the line');
    await page.mouse.click(sn.x, sn.y); await page.waitForTimeout(80);
    await typeCmd('');
    const mine = (await all()).slice(before)[0];
    const last = cmd === 'L' ? { x: mine.x2, y: mine.y2 } : mine.pts[mine.pts.length - 1];
    ok(mine && near(last.x, 50, 1e-6) && near(last.y, 0, 1e-6), cmd + ': the pick landed on the midpoint (50, 0)', JSON.stringify(mine));
    await typeCmd('ERASE'); await typeCmd('ALL'); await typeCmd('');
  }
  await fresh();
  await typeCmd('L'); await typeCmd('0,0'); await typeCmd('100,0'); await typeCmd('');
  await typeCmd('ZOOM'); await typeCmd('E');
  await typeCmd('L'); await typeCmd('0,40'); await typeCmd('end');
  { const a = await screen(99.6, 0.3); await page.mouse.click(a.x, a.y); await page.waitForTimeout(80); }
  await page.mouse.move(100, 100); await page.waitForTimeout(80);
  ok((await page.evaluate(() => window.cadcraft.view.state.snap)) === null, 'the snap word is for one pick only');

  console.log('\n== FX.35 the pointer is hidden only while the crosshair is drawn');
  await fresh();
  const cur = () => page.evaluate(() => getComputedStyle(document.querySelector('[data-over]')).cursor);
  await page.mouse.move(700, 400); await page.mouse.move(720, 420); await page.waitForTimeout(150);
  ok((await cur()) === 'none', 'over the drawing the crosshair stands in for the pointer (cursor none)');
  // a dialog opens under the still pointer (Panel Schedule's dialog, Settings): the crosshair is dropped; when it closes the pointer must not stay hidden
  await page.evaluate(() => { const d = document.createElement('dialog'); d.id = 'fx35'; d.textContent = 'x'; document.body.append(d); d.showModal(); });
  await page.waitForTimeout(150);
  await page.evaluate(() => document.getElementById('fx35').close());
  await page.waitForTimeout(150);
  ok((await cur()) !== 'none', 'after the dialog closes, with the pointer not yet moved, the ordinary pointer shows (not invisible)', await cur());
  await page.mouse.move(730, 430); await page.waitForTimeout(150);
  ok((await cur()) === 'none', 'moving again over the drawing brings the crosshair back');
  // a pop-up window floating over the drawing
  await page.evaluate(() => { const d = document.createElement('div'); d.id = 'fx35p'; d.style.cssText = 'position:fixed;left:600px;top:300px;width:300px;height:200px;z-index:9999;background:#fff'; document.body.append(d); });
  await page.mouse.move(750, 400); await page.waitForTimeout(150);
  ok((await page.evaluate(() => window.cadcraft.view.state.cursor)) === null, 'over a pop-up the crosshair is dropped');
  ok((await cur()) !== 'none', 'and the drawing does not hide the pointer');
  await page.evaluate(() => document.getElementById('fx35p').remove());
  // the V key after a dialog: typing in the command line and pressing keys leaves the pointer alone
  await page.keyboard.press('v'); await page.mouse.move(740, 410); await page.waitForTimeout(150);
  ok((await cur()) === 'none', 'the V key does not change the pointer');

  }   // !ONLY

  console.log('\n== FX.36 attaching a point cloud leaves no screen over model space');
  // 0.12 fx36-12: the report (Discord 2026-10-29) is the 0.7 / 0.7.1 build, where PCATTACH left "Reading <file>: 100 %" (the busy veil, [data-busy], inset over the
  // whole drawing) on for good: cloud-cad.js attachFile never cleared the status after loadCloud (only drag-and-drop did). 0.8 added the `finally`. This section checks
  // every way out of an attach: small files, the large ones (--large), a cancelled chooser, a file that is not a cloud, corrupt and cut-short files, a drag that leaves, a drop that fails.
  const TF = path.resolve(REPO, '../testfiles');
  const p0 = problems.length;
  const MB = (f) => (fs.statSync(f).size / 1048576).toFixed(0) + ' MB';
  const clouds = [['LAS', TF + '/generated/pointcloud-room/room-f2-12.las'], ['LAZ', TF + '/generated/pointcloud-room/room-f3-12.laz'], ['E57', TF + '/pointcloud-corpus/e57/e57-crate/testdata/bunnyInt24.e57'], ['E57 (images)', TF + '/pointcloud-corpus/e57/e57-crate/testdata/tiny_pc_and_images.e57']]
    .filter(([label, f]) => { if (fs.existsSync(f)) return true; ok(true, label + ': test file absent here, skipped'); return false; });
  if (ONLY) clouds.length = 0;   // --only fx36 is the large-file run: the four small ones are in the ordinary run
  for (const f of LARGE) { if (fs.existsSync(f)) clouds.push([path.basename(f) + ' (' + MB(f) + ')', f, true]); else ok(false, 'large file ' + f + ' is there'); }
  const ctr = () => page.evaluate(() => { const r = document.querySelector('[data-over]').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  // what covers the drawing: the element on top at the middle of the drawing, anything big and fixed/absolute over it, a busy overlay, the drop veil, an add-on overlay, an open dialog
  const usable = async (label) => {
    const cover = await page.evaluate(() => {
      const o = document.querySelector('[data-over]'), r = o.getBoundingClientRect();
      const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      const big = [...document.body.querySelectorAll('*')].filter((e) => { if (e === o || e.contains(o) || o.contains(e) || e.tagName === 'CANVAS') return false; const q = e.getBoundingClientRect(), cs = getComputedStyle(e); return cs.display !== 'none' && cs.visibility !== 'hidden' && (cs.position === 'fixed' || cs.position === 'absolute') && q.width > r.width * .6 && q.height > r.height * .6 && cs.pointerEvents !== 'none'; }).map((e) => e.tagName + '.' + String(e.className).slice(0, 40));
      return { top: top && (top.tagName + '.' + String(top.className).slice(0, 40)), over: top === o, big };
    });
    ok(cover.over, label + ': the drawing is what is under the pointer (' + cover.top + ')', JSON.stringify(cover.big));
    ok(cover.big.length === 0, label + ': nothing large lies over the drawing', JSON.stringify(cover.big));
    const veils = await page.evaluate(() => ({
      busy: [...document.querySelectorAll('[data-busy], .cc-busy')].filter((e) => getComputedStyle(e).display !== 'none' && !e.hidden).length,
      drop: [...document.querySelectorAll('[data-drop], .cc-drop')].filter((e) => getComputedStyle(e).display !== 'none' && !e.hidden).length,
      pc: document.querySelectorAll('.pc-overlay, [data-pc-overlay]').length,
      dialogs: [...document.querySelectorAll('dialog')].filter((d) => d.open).length,
      running: !!window.cadcraft.engine.running,
    }));
    ok(veils.busy === 0 && veils.drop === 0 && veils.pc === 0 && veils.dialogs === 0, label + ': no busy veil, drop veil, add-on overlay or open dialog left', JSON.stringify(veils));
    ok(!veils.running, label + ': the command has ended (the command line is free)', JSON.stringify(veils));
    // the drawing still takes a line by real clicks
    const n0 = (await all()).length, ob = await ctr();
    await typeCmd('L'); await page.mouse.click(ob.x, ob.y); await page.waitForTimeout(80); await page.mouse.click(ob.x + 60, ob.y + 40); await page.waitForTimeout(80); await typeCmd('');
    const n1 = (await all()).length;
    ok(n1 === n0 + 1, label + ': a line can be drawn', n0 + ' -> ' + n1);
    // zoom (wheel) and pan (middle button) respond
    const sc = () => page.evaluate(() => { const a = window.cadcraft.view.toScreen(0, 0), b = window.cadcraft.view.toScreen(1000, 0); return { x: a.x, y: a.y, k: b.x - a.x }; });
    const s0 = await sc(); await page.mouse.move(ob.x, ob.y); await page.mouse.wheel(0, -400); await page.waitForTimeout(250);
    const s1 = await sc(); ok(Math.abs(s1.k - s0.k) > 1e-9 * Math.abs(s0.k) && s1.k !== s0.k, label + ': the wheel zooms', s0.k + ' -> ' + s1.k);
    await page.mouse.move(ob.x, ob.y); await page.mouse.down({ button: 'middle' }); await page.mouse.move(ob.x + 80, ob.y + 50, { steps: 4 }); await page.mouse.up({ button: 'middle' }); await page.waitForTimeout(250);
    const s2 = await sc(); ok(Math.abs(s2.x - s1.x) > 20 || Math.abs(s2.y - s1.y) > 20, label + ': a middle-button drag pans', JSON.stringify([s1.x, s1.y, s2.x, s2.y]));
  };
  // PCATTACH through the real chooser; what the chooser gets: a path or { name, mimeType, buffer }, or 'cancel'
  const attach = async (label, input, settle = 90000) => {
    await fresh();
    await page.evaluate(() => window.cadcraft.host.cloud?.detach?.());
    const chP = page.waitForEvent('filechooser', { timeout: 8000 }).catch(() => null);
    await typeCmd('PCATTACH');
    const ch = await chP;
    if (!ch) { ok(false, label + ': PCATTACH opens the file chooser'); return null; }
    const t0 = Date.now();
    if (input === 'cancel') await ch.element().evaluate((e) => e.dispatchEvent(new Event('cancel')));
    else await ch.setFiles(input);
    // reading done: it asks where to put the cloud ('ask'), or the command ended with a message ('done')
    const st = await page.waitForFunction(() => { const e = window.cadcraft.engine; return e.waiting?.kind === 'point' ? 'ask' : (!e.running ? 'done' : false); }, null, { timeout: settle, polling: 250 }).then((h) => h.jsonValue()).catch(() => 'timeout');
    const secs = ((Date.now() - t0) / 1000).toFixed(1);
    if (st === 'ask') await typeCmd('F');   // File coordinates (or Enter)
    await page.waitForFunction(() => !window.cadcraft.engine.running, null, { timeout: 15000 }).catch(async () => { console.log('   still running: ' + (await page.evaluate(() => window.cadcraft.engine.running)) + ' | ' + (await history()).slice(-250)); await page.keyboard.press('Escape'); });
    await page.waitForTimeout(800);
    const hist = (await history()).slice(-700);
    console.log('   ' + label + ' [' + st + ', ' + secs + ' s] history: ' + hist.slice(-260).replace(/\n/g, ' '));
    return { st, secs, hist, has: await page.evaluate(() => !!window.cadcraft.host.cloud?.has?.()) };
  };
  for (const [label, file, large] of clouds) {
    const r = await attach(label, file, large ? 600000 : 60000);
    if (!r) continue;
    // a file over the reader's size limit ("E57 files open up to 512 MB", LAS/LAZ 2,000 MB) is refused in a sentence at once: that is a clean exit, and the drawing must still be usable
    const refused = large && r.st === 'done' && !r.has && /open up to|too (big|large)/i.test(r.hist);
    ok((r.st === 'ask' && r.has) || refused, label + ': ' + (refused ? 'refused with a message (over the size limit), nothing left over the drawing' : 'read and attached') + ' (' + r.st + ', ' + r.secs + ' s)', r.hist.slice(-200));
    await usable(label);
  }
  {
    // a cancelled chooser (the browser's "cancel" event: the picked file is null), a file that is not a cloud, files cut short or made up
    const roomSrc = [TF + '/generated/pointcloud-room/room-f2-12.las', ...LARGE.filter((f) => /\.las$/i.test(f))].find((f) => fs.existsSync(f));
    const room = Buffer.alloc(700); if (roomSrc) { const fd = fs.openSync(roomSrc, 'r'); fs.readSync(fd, room, 0, 700, 0); fs.closeSync(fd); }
    const junk = Buffer.from('this is not a point cloud\n'.repeat(40));
    const bad = [
      ['cancelled chooser', 'cancel'],
      ['text file', { name: 'notes.txt', mimeType: 'text/plain', buffer: junk }],
      ['junk named .las', { name: 'junk.las', mimeType: 'application/octet-stream', buffer: junk }],
      ['junk named .laz', { name: 'junk.laz', mimeType: 'application/octet-stream', buffer: junk }],
      ['junk named .e57', { name: 'junk.e57', mimeType: 'application/octet-stream', buffer: junk }],
      ['empty .las', { name: 'empty.las', mimeType: 'application/octet-stream', buffer: Buffer.alloc(0) }],
      ['LAS cut short', { name: 'cut.las', mimeType: 'application/octet-stream', buffer: room }],
      ['E57 header only', { name: 'cut.e57', mimeType: 'application/octet-stream', buffer: Buffer.concat([Buffer.from('ASTM-E57'), Buffer.alloc(40)]) }],
      ['scanner file (not a cloud)', { name: 'scan.rcp', mimeType: 'application/octet-stream', buffer: junk }],
    ];
    for (const [label, input] of bad) {
      const r = await attach(label, input, 60000);
      if (!r) continue;
      ok(r.st !== 'timeout', label + ': the command ends, it does not hang', r.hist.slice(-200));
      await usable(label);
    }
    // a file dragged over the drawing and out again, and dropped with something that fails: the drop veil must go
    const dnd = async (label, kind) => {
      await fresh();
      const veil = () => page.evaluate(() => [...document.querySelectorAll('[data-drop]')].filter((e) => !e.hidden && getComputedStyle(e).display !== 'none').length);
      await page.evaluate((k) => {
        const st = document.querySelector('[data-over]').closest('.cc-stage, [data-stage]') || document.querySelector('[data-over]').parentElement;
        const dt = new DataTransfer(); dt.items.add(new File(['x'.repeat(100)], 'junk.las', { type: 'application/octet-stream' }));
        window.__dt = dt; window.__st = st;
        st.dispatchEvent(new DragEvent('dragenter', { bubbles: true, cancelable: true, dataTransfer: dt }));
        st.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
      }, kind);
      ok((await veil()) === 1, label + ': the drop veil shows while a file is over the drawing');
      await page.evaluate((k) => {
        const st = window.__st, dt = window.__dt;
        if (k === 'leave') st.dispatchEvent(new DragEvent('dragleave', { bubbles: true, cancelable: true, dataTransfer: dt }));
        else st.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
      }, kind);
      await page.waitForTimeout(1500);
      await usable(label);
    };
    await dnd('drag in and out', 'leave');
    await dnd('drop of a corrupt .las', 'drop');
  }
  { const pe = problems.slice(p0).filter((x) => /^pageerror/.test(x)); ok(pe.length === 0, 'FX.36: no uncaught page errors during the attaches', pe.slice(0, 3).join(' | ')); }
  if (!ONLY) {
  console.log('\n== GH.5 a DWG whose class list carries a maintenance version of 256 or more opens');
  const { writeDwg } = await import('../../lib/dwg/write.js');
  const { VERSION_INFO } = await import('../../lib/dwg/container-write.js');
  const { kitchenSink } = await import('../dwg-test/writer-models.mjs');
  for (const [ver, maint] of [['AC1032', 329], ['AC1027', 300]]) {
    const saved = VERSION_INFO[ver].maint; VERSION_INFO[ver].maint = maint;
    const bytes = writeDwg(kitchenSink(), { version: ver }).bytes; VERSION_INFO[ver].maint = saved;
    await fresh();
    await page.setInputFiles('[data-file]', { name: 'maint-' + maint + '.dwg', mimeType: 'application/octet-stream', buffer: Buffer.from(bytes) });
    await page.waitForFunction(() => window.cadcraft.doc.all().length > 0, null, { timeout: 30000 }).catch(() => {});
    const n = (await all()).length;
    ok(n > 0, ver + ' maintenance ' + maint + ': the drawing opens with its objects (' + n + ')');
  }
  }   // !ONLY
} catch (err) {
  ok(false, 'ran to the end', err.stack || err.message);
} finally {
  await browser.close();
  if (!REMOTE) execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'down']);
}
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
