#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-per-plate.mjs — One piece per plate (0.14 MW.474), headless Chromium at /lab/modelcraft:
 *   1  Grid bin and baseplate 8 x 6, Split on (220 x 220), One piece per plate on: one piece per plate, each in the middle; the print stage
 *      shows as many plates as pieces; Save all plates as STL: one file per piece
 *   2  Undo takes every piece away in one step      3  switch off: pieces side by side as before, no plates written
 *   4  two plates already in use: the pieces land on plates 3 and up
 *   5  a 400 mm long solid, Split for printing with dowels (loose pins), One piece per plate on: pieces on plates, a pin beside its piece
 *   flock /var/lock/cadcraft-browser.lock node tools/modelcraft-test/browser-per-plate.mjs [--out <dir>]
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(arg('--out', path.join(REPO, 'tmp/shots/per-plate')));
const STATE = path.join(REPO, 'tmp/skp-browser-state.json');
const KEEP_ADMIN = process.argv.includes('--keep-admin');
fs.mkdirSync(OUT, { recursive: true });
const DL = fs.mkdtempSync(path.join(os.tmpdir(), 'per-plate-'));

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };

const { chromium } = createRequire(path.join(REPO, 'tools/modelcraft-test/package.json'))('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const adminPhp = path.join(REPO, 'tools/modelcraft-test/admin.php');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

async function signedInContext(opts) {
  if (fs.existsSync(STATE)) {
    const c = await browser.newContext({ ...opts, storageState: STATE, acceptDownloads: true });
    const p = await c.newPage();
    const r = await p.goto(BASE + '/lab/modelcraft', { waitUntil: 'domcontentloaded' });
    const okLab = r && r.status() === 200 && p.url().includes('/lab/modelcraft');
    await p.close();
    if (okLab) return c;
    await c.close();
  }
  const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'up'], { encoding: 'utf8' }));
  const c = await browser.newContext({ ...opts, acceptDownloads: true });
  const p = await c.newPage();
  await p.goto(BASE + '/admin/login', { waitUntil: 'domcontentloaded' });
  await p.fill('input[name="email"]', admin.email);
  await p.fill('input[name="password"]', admin.password);
  await Promise.all([p.waitForNavigation(), p.click('form button[type="submit"]')]);
  await c.storageState({ path: STATE });
  fs.chmodSync(STATE, 0o600);
  await p.close();
  return c;
}


const STEP = 264;   // plate step for a 220 bed (plateStep)
const DLG = 'dialog[data-dialog="gridbin"]';
const settle = (page) => page.waitForTimeout(700);
const insts = (page) => page.evaluate(async () => {
  const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
  const PS = await import(Object.entries(map).find(([k]) => /\/modelcraft\/dev\/print-solid\.js/.test(k))[1]);
  const m = window.modelcraft.model;
  return [...m.root.insts.keys()].map((id) => {
    const P = PS.placementTris(m, m.root, id).flat().map((p) => p.map((v) => v * 1000));
    const lo = [0, 1, 2].map((k) => Math.min(...P.map((p) => p[k]))), hi = [0, 1, 2].map((k) => Math.max(...P.map((p) => p[k])));
    return { id, name: m.def(m.root.insts.get(id).def).name, lo, hi, cx: (lo[0] + hi[0]) / 2, cy: (lo[1] + hi[1]) / 2 };
  });
});
const plates = (page) => page.evaluate(() => window.ccDocData('print3d').data('plates'));
const plateOfX = (cx) => Math.floor((cx + 0.01) / STEP);
async function gridPlate(page, perPlate) {
  await page.evaluate(() => window.ccInput.run('draw.grid-bin'));
  await page.waitForSelector(DLG + '[open]', { timeout: 60000 });
  const set = async (k, v) => {
    const sel = `[data-g-field="${k}"]`;
    const kind = await page.evaluate((s) => { const e = document.querySelector(s); return e.tagName === 'SELECT' ? 'select' : e.type; }, sel);
    if (kind === 'checkbox') await page.setChecked(sel, !!v); else if (kind === 'select') await page.selectOption(sel, v); else { await page.fill(sel, String(v)); await page.dispatchEvent(sel, 'input'); }
    await page.waitForTimeout(300);
  };
  await set('kind', 'plate'); await set('u', 8); await set('v', 6); await set('split', true); await set('bedW', '220 mm'); await set('bedD', '220 mm');
  await set('perPlate', perPlate);
  await page.waitForFunction(() => /\d/.test(document.querySelector('[data-g-pieces]')?.textContent || '') && !/: 1 \(/.test(document.querySelector('[data-g-pieces]').textContent), null, { timeout: 90000 });
  await page.waitForTimeout(500);
  await page.click('[data-g-apply]');
  await page.waitForFunction(() => !document.querySelector('dialog[data-dialog="gridbin"]'), null, { timeout: 240000 });
  await page.waitForTimeout(600);
}
const clear = (page) => page.evaluate(() => { const m = window.modelcraft.model; m.change('clear', (mm) => { for (const id of [...mm.root.insts.keys()]) mm.root.insts.delete(id); mm.purge?.(); }); window.modelcraft.docData().clear(); window.modelcraft.afterHistory?.(); });
const problems = [];
try {
  const ctx = await signedInContext({ viewport: { width: 1500, height: 950 }, locale: 'en-US' });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|ERR_|Failed to load resource/.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/modelcraft', { waitUntil: 'networkidle' });
  ok(await page.evaluate(() => !!window.modelcraft), 'the app starts');
  await page.evaluate(() => { document.querySelector('[data-hint]').hidden = true; });

  // 1
  await gridPlate(page, true);
  let list = await insts(page), st = await plates(page);
  const on = list.map((i) => plateOfX(i.cx));
  ok(list.length >= 4 && new Set(on).size === list.length && st && st.count === list.length, '1: ' + list.length + ' pieces, each on its own plate, plate count = pieces', JSON.stringify({ on, st }));
  ok(list.every((i) => Math.abs(i.cx - (plateOfX(i.cx) * STEP + 110)) < 0.6 && Math.abs(i.cy - 110) < 0.6 && Math.abs(i.lo[2]) < 0.01), '1: each piece square in the middle of its plate, flat on z = 0', list.map((i) => [i.cx.toFixed(1), i.cy.toFixed(1), i.lo[2].toFixed(2)].join('/')).join(' '));
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(OUT, '01-pieces-on-plates.png') });
  const msg = await page.evaluate(() => window.modelcraft.ui.msg.textContent);
  ok(/Pieces stand on 4 plate\(s\), from plate 1, bed 220 × 220 mm/.test(msg), '1: the message names plates and the bed: ' + msg);
  // the print stage: as many plates as pieces, each button 1 thing
  await page.click('button:has-text("Print stage")');
  await page.waitForSelector('[data-print-stage]:not([hidden]) [data-ps-plates]', { timeout: 60000 });
  await settle(page);
  const tabs = await page.$$eval('[data-ps-plate]', (b) => b.map((x) => x.dataset.count));
  ok(tabs.length === list.length && tabs.every((c) => c === '1'), '1: the print stage shows ' + tabs.length + ' plates, one thing each', tabs.join());
  await page.screenshot({ path: path.join(OUT, '02-print-stage.png') });
  await page.selectOption('[data-ps-format]', 'stl');
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 240000 }), page.click('[data-ps-save-all]')]);
  const zf = path.join(DL, dl.suggestedFilename()); await dl.saveAs(zf);
  const names = [...new Set(fs.readFileSync(zf).toString('latin1').match(/[\w .-]+-plate-\d+\.stl/g) || [])];
  ok(names.length === list.length, '2: Save all plates as STL: ' + names.length + ' files, one per piece', names.join());
  // undo: one step takes every piece away
  await page.evaluate(() => window.modelcraft.model.undo?.());
  await page.waitForTimeout(500);
  ok((await insts(page)).length === 0, '3: one undo takes all pieces away');

  // switch off: side by side, nothing written
  await clear(page);
  await gridPlate(page, false);
  list = await insts(page); st = await plates(page);
  ok(list.length >= 4 && (!st) && Math.max(...list.map((i) => i.cx)) < 700, '4: switch off: pieces side by side, no plates written', JSON.stringify(st));
  await page.screenshot({ path: path.join(OUT, '03-switch-off.png') });

  // two plates in use already: the pieces land on plates 3 and up
  await clear(page);
  const box = (x, name) => page.evaluate(async ([x, name]) => {
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    const B = await import(Object.entries(map).find(([k]) => /\/modelcraft\/dev\/beginner\.js/.test(k))[1]);
    const m = window.modelcraft.model;
    return m.change('box', (mm) => { const d = B.buildShape(mm, 'box', name); return mm.place(mm.root, d.id, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x / 1000, 0.11, 0, 1]); });
  }, [x, name]);
  await box(110, 'A'); await box(110 + STEP, 'B');
  await page.evaluate(() => window.ccDocData('print3d').setData('plates', { count: 2, current: 0, gap: 5, bed: [220, 220] }));
  await gridPlate(page, true);
  list = (await insts(page)).filter((i) => i.name !== 'A' && i.name !== 'B'); st = await plates(page);
  const on5 = list.map((i) => plateOfX(i.cx));
  ok(list.length >= 4 && Math.min(...on5) === 2 && new Set(on5).size === list.length && st.count === 2 + list.length, '5: two plates in use: the ' + list.length + ' pieces are on plates ' + (Math.min(...on5) + 1) + ' and up, count ' + st.count, JSON.stringify({ on5, st }));

  // Split for printing, a 400 mm long solid, dowels (loose pins), One piece per plate
  await clear(page);
  const id = await page.evaluate(async () => {
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    const B = await import(Object.entries(map).find(([k]) => /\/modelcraft\/dev\/beginner\.js/.test(k))[1]);
    const mc = window.modelcraft, m = mc.model;
    const id = m.change('bar', (mm) => { const d = B.buildShape(mm, 'box', 'Bar'); return mm.place(mm.root, d.id, [20, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); });
    mc.host.changed?.(); mc.host.setSel([{ t: 'i', id }]);
    return id;
  });
  await page.click('[data-export-menu] > summary');
  await page.click('[data-export="print3d"]');
  await page.waitForSelector('dialog.mc-dialog [data-print-ok]', { timeout: 120000 });
  await page.click('dialog.mc-dialog [data-prep-tools] button[data-key="tool:split"]');
  await page.waitForSelector('[data-ptool="split"]:not([hidden]) [data-ptool-result]', { timeout: 120000 });
  await page.check('[data-ptool="split"] input[name="mcPtool-split-conn"][value="dowel"]');
  await page.waitForTimeout(500);
  await page.check('[data-ptool="split"] input[name="mcPtool-split-perplate"]');
  await page.click('[data-ptool="split"] [data-ptool-act="split-preview"]');
  await page.waitForSelector('[data-ptool="split"] [data-ptool-result="ok"]', { timeout: 120000 });
  await page.screenshot({ path: path.join(OUT, '04-split-card.png') });
  await page.click('[data-ptool="split"] [data-ptool-act="split-apply"]');
  await page.waitForFunction(() => window.modelcraft.model.root.insts.size >= 3, null, { timeout: 120000 }).catch(() => {});
  await page.waitForTimeout(800);
  list = await insts(page); st = await plates(page);
  const pieces = list.filter((i) => !/Pin/.test(i.name)), pins = list.filter((i) => /Pin/.test(i.name));
  const onP = pieces.map((i) => plateOfX(i.cx));
  ok(pieces.length === 2 && new Set(onP).size === 2 && pieces.every((i) => Math.abs(i.cx - (plateOfX(i.cx) * STEP + 110)) < 0.6 && Math.abs(i.cy - 110) < 0.6), '6: the long solid: ' + pieces.length + ' pieces, each in the middle of its own plate', pieces.map((i) => [i.name, i.cx.toFixed(1), i.cy.toFixed(1)].join('/')).join(' '));
  ok(pins.length >= 1 && pins.every((p) => onP.includes(plateOfX(p.cx)) && !pieces.some((q) => plateOfX(q.cx) === plateOfX(p.cx) && p.lo[0] < q.hi[0] && p.hi[0] > q.lo[0] && p.lo[1] < q.hi[1] && p.hi[1] > q.lo[1])), '6: a loose pin sits on the plate of its piece, not over it (' + pins.length + ' pins)', pins.map((i) => [i.name, i.cx.toFixed(1), i.cy.toFixed(1)].join('/')).join(' '));
  ok(st && st.count === 2, '6: plate count 2', JSON.stringify(st));
  const msg6 = await page.evaluate(() => window.modelcraft.ui.msg.textContent);
  ok(/Split into 4 pieces|Split into \d+ pieces/.test(msg6) && /Pieces stand on 2 plate/.test(msg6), '6: the message says plates and the bed used', msg6);
  await page.screenshot({ path: path.join(OUT, '05-split-on-plates.png') });
  await page.close();
} catch (e) { fail++; console.log('  FAIL script: ' + e.message); }
console.log(problems.length ? 'console problems: ' + problems.join(' | ') : 'no console problems');
await browser.close();
console.log('\n' + pass + ' ok, ' + fail + ' failed');
process.exit(fail || problems.length ? 1 : 0);
