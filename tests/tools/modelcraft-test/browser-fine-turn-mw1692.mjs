#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** MW.1692 in the lab: Alt + an arrow turns ModelCraft's view one degree, held keeps turning, a running tool is not touched.
 *   node tools/modelcraft-test/browser-fine-turn-mw1692.mjs   (as root; the signed-in state of browser-keys071.mjs) */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(arg('--out', path.join(REPO, 'tmp/shots/mw1692')));
const STATE = path.join(REPO, 'tmp/render-browser-state.json');
fs.mkdirSync(OUT, { recursive: true });

const pw = createRequire(path.join(REPO, 'tools/modelcraft-test/package.json'))('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const newest = (re) => fs.readdirSync(cacheDir).filter((d) => re.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const chromeExe = (() => { const b = newest(/^chromium-\d+$/); return b && ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, b, s)).find((p) => fs.existsSync(p)); })();
const adminPhp = path.join(REPO, 'tools/modelcraft-test/admin.php');

let pass = 0, fail = 0;
const ok = (c, what, detail = '') => { if (c) { pass++; console.log('  ok    ' + what + (detail ? ' (' + detail + ')' : '')); } else { fail++; console.log('  FAIL  ' + what + (detail ? ' — ' + detail : '')); } };

async function storage(chromium) {
  if (fs.existsSync(STATE)) {
    const c = await chromium.newContext({ storageState: STATE, ignoreHTTPSErrors: true });
    const p = await c.newPage();
    const r = await p.goto(BASE + '/lab/modelcraft', { waitUntil: 'domcontentloaded' });
    const good = r && r.status() === 200 && p.url().includes('/lab/modelcraft');
    await c.close();
    if (good) return JSON.parse(fs.readFileSync(STATE, 'utf8'));
  }
  const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'up'], { encoding: 'utf8' }));
  const c = await chromium.newContext({ ignoreHTTPSErrors: true });
  const p = await c.newPage();
  await p.goto(BASE + '/admin/login', { waitUntil: 'domcontentloaded' });
  await p.fill('input[name="email"]', admin.email);
  await p.fill('input[name="password"]', admin.password);
  await Promise.all([p.waitForNavigation(), p.click('form button[type="submit"]')]);
  await c.storageState({ path: STATE });
  fs.chmodSync(STATE, 0o600);
  return JSON.parse(fs.readFileSync(STATE, 'utf8'));
}

/** Two 1 m boxes as groups A (x 0) and B (x 3); nothing selected; a guide line; the camera framing them. */
const build = (page) => page.evaluate(async () => {
  const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
  const M = await import(Object.entries(map).find(([k]) => /\/modelcraft\/dev\/model\.js/.test(k))[1]);
  const mc = window.modelcraft;
  for (const [x, nm] of [[0, 'A'], [3, 'B']]) mc.model.change('b', (m) => {
    M.addPolygon(m.root, [[x, 0, 0], [x + 1, 0, 0], [x + 1, 1, 0], [x, 1, 0]], [0, 0, 1]); M.pushPull(m.root, [...m.root.faces.keys()].at(-1), 1);
    const id = m.makeGroup(m.root, [...m.root.faces.keys()].map((f) => ({ t: 'f', id: f })), 'group'); m.def(m.root.insts.get(id).def).name = nm;
  });
  mc.model.change('g', (m) => { m.addGuideLine([0, -1, 0], [1, 0, 0]); });
  mc.host.setSel([]);
  document.querySelector('.mc-tools [data-act="extents"]').click();
  mc.view.invalidate();
});
const browser = await pw.chromium.launch({ executablePath: chromeExe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ storageState: await storage(browser), viewport: { width: 1440, height: 900 }, ignoreHTTPSErrors: true, serviceWorkers: 'block' });
const page = await ctx.newPage();
const errors = [], missing = [];
page.on('console', (m) => { if (m.type() === 'error' && !/WebGL|GPU stall|GL_|status of 4(29|04)/i.test(m.text())) errors.push(m.text()); });
page.on('response', (r) => { if (r.status() >= 400 && !/host\.json/.test(r.url())) console.log('  http ' + r.status() + ' ' + r.url()); if (r.status() === 404 && !/host\.json/.test(r.url())) missing.push(r.url()); });
page.on('pageerror', (e) => errors.push(String(e)));

/** Heading (about the blue axis) and pitch of the eye about the target, degrees. */
const ang = () => page.evaluate(() => { const c = window.modelcraft.cam, o = c.eye.map((v, i) => v - c.target[i]); const D = 180 / Math.PI; return { h: Math.atan2(o[1], o[0]) * D, p: Math.acos(o[2] / Math.hypot(...o)) * D }; });
const d = (a, b) => ({ h: ((b.h - a.h + 540) % 360) - 180, p: b.p - a.p });
const near = (v, w, what, e = 0.01) => ok(Math.abs(v - w) <= e, what, v.toFixed(4));
// a tap: the keyup is sent without waiting for the page to draw the keydown (else a slow headless draw makes a tap a hold)
const tap = async (k) => { const keys = k.split('+'), last = keys.pop(); for (const m of keys) await page.keyboard.down(m); await Promise.all([page.keyboard.down(last), page.keyboard.up(last)]); for (const m of keys.reverse()) await page.keyboard.up(m); };
const press = async (k) => { const a = await ang(); await tap(k); return d(a, await ang()); };
const overFocus = () => page.evaluate(() => document.querySelector('[data-over]').focus({ preventScroll: true }));
const screenOf = (w) => page.evaluate((w) => { const mc = window.modelcraft, r = document.querySelector('[data-over]').getBoundingClientRect(); const s = mc.cam.project(w, mc.cam.viewProj()); return [r.left + s[0], r.top + s[1]]; }, w);
try {
  await page.addInitScript(() => { try { if (!sessionStorage.getItem('k1692')) { localStorage.removeItem('modelcraft.input'); localStorage.removeItem('modelcraft.settings'); localStorage.setItem('modelcraft.keys.carried', '1'); sessionStorage.setItem('k1692', '1'); } } catch (e) { /* none */ } });
  await page.goto(BASE + '/lab/modelcraft', { waitUntil: 'load' });
  await page.waitForFunction(() => window.modelcraft?.model && window.ccInput?.current(), null, { timeout: 90000 });
  await page.evaluate(() => window.ccInput.setStyle('modelcraft'));
  await build(page);
  await page.waitForTimeout(300);
  const url = page.url();
  await overFocus();

  console.log('== (a) one press is one degree; the plain arrow keeps its step');
  near((await press('Alt+ArrowRight')).h, -1, 'Alt+Right: heading 1.00 (the way the plain Right turns)');
  let a = await ang(); for (let i = 0; i < 10; i++) await tap('Alt+ArrowLeft'); near(d(a, await ang()).h, 10, 'ten Alt+Left: 10.0');
  near((await press('Alt+ArrowUp')).p, 1, 'Alt+Up: pitch 1.00');
  near((await press('Alt+ArrowDown')).p, -1, 'Alt+Down: pitch back 1.00');
  near((await press('ArrowRight')).h, -18 * 0.008 * 180 / Math.PI, 'plain Right still turns the old 18 units');
  await page.evaluate(() => { window.modelcraft.cam.orbitSpeed = 2.5; });
  near((await press('Alt+ArrowRight')).h, -1, 'orbit speed 2.5: the fine turn is still 1.00');
  await page.evaluate(() => { window.modelcraft.cam.orbitSpeed = 1; });
  const prevented = await page.evaluate(() => !document.querySelector('[data-over]').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', code: 'ArrowLeft', altKey: true, bubbles: true, cancelable: true })));
  ok(prevented, 'the keydown’s default action (browser Back) is prevented');
  await page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowLeft', code: 'ArrowLeft' })));

  console.log('== (b) held');
  for (const [key, sign] of [['ArrowLeft', 1], ['ArrowRight', -1]]) {
    a = await ang();
    await page.evaluate(() => { window.__t = {}; for (const n of ['keydown', 'keyup']) window.addEventListener(n, (e) => { if (e.key.startsWith('Arrow')) window.__t[n] ??= e.timeStamp; }, { capture: true }); });
    await page.keyboard.down('Alt'); await page.keyboard.down(key);
    await page.waitForTimeout(1900);
    await page.keyboard.up(key);
    const b = await ang(), turn = d(a, b).h * sign;
    await page.waitForTimeout(400);
    const secs = await page.evaluate(() => (window.__t.keyup - window.__t.keydown) / 1000), want = 1 + 30 * (secs - 0.3);
    ok(turn >= 40 && turn <= 62, `held about 2 s (${key}): 40 to 60 degrees`, `${turn.toFixed(2)} for ${secs.toFixed(2)} s`);
    ok(Math.abs(turn - want) < 1, `30 degrees a second by the key's own times`, `${turn.toFixed(2)} vs ${want.toFixed(2)}`);
    near(d(b, await ang()).h, 0, 'nothing after the key is let go');
    await page.keyboard.up('Alt');
  }
  await page.keyboard.down('Alt'); await page.keyboard.down('ArrowRight'); await page.waitForTimeout(600); await page.keyboard.up('Alt');
  a = await ang(); await page.waitForTimeout(400); near(d(a, await ang()).h, 0, 'letting Alt go stops the turn'); await page.keyboard.up('ArrowRight');
  await page.keyboard.down('Alt'); await page.keyboard.down('ArrowRight'); await page.waitForTimeout(600); await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  a = await ang(); await page.waitForTimeout(400); near(d(a, await ang()).h, 0, 'the window losing focus stops the turn'); await page.keyboard.up('ArrowRight'); await page.keyboard.up('Alt');
  ok(page.url() === url && await page.evaluate(() => window.modelcraft.model.context([]).def.insts.size) === 2, '(c) the page did not navigate and the model is there');

  console.log('== (e) a running tool');
  await page.click('.mc-tools [data-tool="line"]');
  await overFocus();
  let at = await screenOf([0.5, -2, 0]);
  await page.mouse.click(at[0], at[1]);
  await page.mouse.move(at[0] + 90, at[1] - 30);
  const st = () => page.evaluate(() => { const t = window.modelcraft.tools; return { name: t.name, busy: !!t.tool.busy, lock: t.lock?.kind || null, copy: !!t.tool.copy, edges: window.modelcraft.model.context([]).def.edges.size }; });
  const s0 = await st();
  near((await press('Alt+ArrowRight')).h, -1, 'mid-line: Alt+Right turns the view 1.00');
  const s1 = await st();
  ok(s1.busy && s1.name === 'line' && s1.lock === null && s1.edges === s0.edges, 'the line is not locked to an axis and not ended', JSON.stringify(s1));
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
  await page.evaluate(() => { const mc = window.modelcraft; mc.host.setSel([{ t: 'i', id: [...mc.model.context([]).def.insts.keys()][0] }]); });
  await page.click('.mc-tools [data-tool="move"]');
  await overFocus();
  at = await screenOf([0, 0, 0]);
  await page.mouse.click(at[0], at[1]);
  await page.mouse.move(at[0] + 90, at[1] + 20);
  await page.evaluate(() => { window.modelcraft.settings.catchSides = false; });   // with the side catch on, Alt lets go of it instead
  const m0 = await st();
  await tap('Alt+ArrowRight');
  const m1 = await st();
  ok(m0.busy && m1.busy && m1.copy === m0.copy && m1.lock === null, 'mid-move: the Alt of the pair leaves copy as it was', JSON.stringify([m0.copy, m1.copy]));
  await page.keyboard.press('Alt');
  ok((await st()).copy !== m0.copy, 'a lone Alt still switches copy, as before');
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape');

  console.log('== (f) a value box');
  await page.evaluate(() => { document.querySelector('[data-vcb]').focus(); });
  a = await ang(); await tap('Alt+ArrowUp'); await tap('Alt+ArrowRight');
  const vb = d(a, await ang()); ok(vb.h === 0 && vb.p === 0 && await page.evaluate(() => document.activeElement?.matches('[data-vcb]')), 'value box focused: the view does not turn');

  console.log('== (d) the setting');
  await page.click('[data-settings-open]');
  await page.waitForSelector('dialog[data-app-settings][open]');
  ok(await page.evaluate(() => { const i = document.querySelector('input[name="mcFineStep"]'); if (!i || i.value !== '1') return false; i.value = '0.5'; i.dispatchEvent(new Event('change', { bubbles: true })); i.value = '9'; i.dispatchEvent(new Event('change', { bubbles: true })); return i.value === '0.5'; }), 'the Fine turn step box: 1 at the start, takes 0.5, keeps it when 9 is typed');
  await page.evaluate(() => document.querySelector('dialog[data-app-settings]').close());
  await overFocus();
  near((await press('Alt+ArrowRight')).h, -0.5, 'step 0.5: one press is 0.50');

  console.log('== (h) the key list, another key, holding with it');
  const reg = await page.evaluate(() => window.ccInput.commands.filter((c) => c.id.startsWith('camera.turn-')).map((c) => c.id + ':' + c.defKeys.join('/')).join(' '));
  ok(/turn-left:Alt\+ArrowLeft/.test(reg) && /turn-down:Alt\+ArrowDown/.test(reg), 'the four commands and their keys', reg);
  const keys = await page.evaluate(() => window.ccInput.current().keys);
  await page.evaluate((k) => window.ccInput.importText(JSON.stringify({ format: 'cadcraft-input', version: 1, name: 'Mine', base: 'modelcraft', keys: { ...k, 'camera.turn-right': ['Ctrl+Alt+J'] } })), keys);
  await overFocus();
  near((await press('Control+Alt+j')).h, -0.5, 'the command on Ctrl+Alt+J: one step');
  a = await ang(); await page.keyboard.down('Control'); await page.keyboard.down('Alt'); await page.keyboard.down('j'); await page.waitForTimeout(1300);
  await page.keyboard.up('j'); await page.keyboard.up('Alt'); await page.keyboard.up('Control');
  ok(-d(a, await ang()).h > 15, 'held on the new key it keeps turning', d(a, await ang()).h.toFixed(2));
  near((await press('Alt+ArrowRight')).h, 0, 'the old key no longer turns in that style');
  await page.evaluate(() => window.ccInput.setStyle('modelcraft'));
  await page.evaluate(() => window.ccInput.run('camera.turn-left'));
  await page.waitForTimeout(100);
  ok(page.url() === url, 'still the same page');
  await page.screenshot({ path: path.join(OUT, 'mc.png') });
  ok(!errors.length && !missing.length, 'no console errors, no missing files (but the optional host.json)', missing.join(' '));
  ok(!errors.length, 'no console errors', errors.slice(0, 3).join(' | '));
} catch (e) { ok(false, 'ran', String(e.stack || e)); }
await browser.close();
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
