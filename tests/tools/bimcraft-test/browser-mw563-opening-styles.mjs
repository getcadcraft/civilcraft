#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw563-opening-styles.mjs: MW.563 (named door and window styles) in the real /lab page,
 * headless. A 14 x 8 m house with a pitched roof; kinds are chosen in the tools' own lists and placed with real clicks on the plan.
 *   flock /var/lock/cadcraft-browser.lock timeout 300 node tools/bimcraft-test/browser-mw563-opening-styles.mjs [--shots <dir>]     (as root)
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' - ' + d : '')); } };
const near = (a, b, e = 1) => Math.abs(a - b) <= e;
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'bimmw563'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true });
const problems = [], notMine = [];
const page = await ctx.newPage();
const shot = async (name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => { if (e.message === 'Unexpected end of input') { notMine.push(e.message); return; } problems.push('pageerror: ' + e.message); });
const waitStatus = (re, timeout = 60000) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout });
const settled = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return !s || (!s.busy && !s.reloading && !s.queue.length); }, null, { timeout: 90000 });
const E = '/assets/apps/bimcraft/dev/';
const status = () => page.evaluate(() => document.querySelector('[data-status]')?.textContent || '');
const model = () => page.evaluate(async (E) => {
  const OPS = await import(E + 'model-ops.js'), { ModelWriter } = await import(E + 'model-write.js'), MO = await import(E + 'model-openings.js');
  const ed = window.bimcraftPicture.ext.ed(), S = OPS.snapshotModel(ed), w = new ModelWriter(ed.W, ed.api, ed.mid);
  const pick = (o) => ({ id: o.id, guid: o.guid, kind: o.kind, typeKey: o.typeKey, width: Math.round(o.width), detail: o.detail, hand: o.hand, wall: o.wall, offset: o.offset, items: w.bodyItemsOf(o.id).length });
  return { ops: S.openings.map(pick), roof: S.roofWindows.map(pick), sym: S.openings.map((o) => ({ typeKey: o.typeKey, s: MO.openingSymbol(o, S.walls.find((x) => x.id === o.wall)) })).map((q) => ({ typeKey: q.typeKey, arcs: q.s.arcs.length, dashed: q.s.dashed.length, lines: q.s.lines.length, thin: q.s.thin.length })) };
}, E);
const typeIn = async (sel, v) => { await page.fill(sel, String(v)); await page.press(sel, 'Enter'); await settled(); await page.waitForTimeout(500); };
const done = async () => { await settled(); await page.waitForTimeout(700); };
const tool = async (name) => { await page.evaluate((n) => document.querySelector(`[data-mtool="${n}"]`).click(), name); await page.waitForTimeout(400); };
const kind = async (name, key) => { await page.selectOption(`[data-model-otype="${name}"]`, key); await page.waitForTimeout(300); };
/** Where a plan point (mm) is on the screen. */
const screen = (p) => page.evaluate((p) => { const v = window.bimcraftPlan.view, r = v.canvas.getBoundingClientRect(), q = v.toScreen(p); return [r.left + q.x, r.top + q.y]; }, p);
const clickPlan = async (p) => { const [x, y] = await screen(p); await page.mouse.move(x - 3, y); await page.mouse.move(x, y); await page.waitForTimeout(250); await page.mouse.click(x, y); await done(); };
const pickKey = async (id) => { await page.evaluate((id) => { const A = window.bimcraftPicture.ext; A.host.select([A.kb() + id]); }, id); await page.waitForTimeout(600); };
const t0 = Date.now();
try {
  await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'load' });
  await page.waitForSelector('[data-empty] [data-new]', { timeout: 60000 });
  await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); localStorage.setItem('cc-autofocus', 'off'); } catch (e) { /* none */ } });
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('[data-empty] [data-new]', { timeout: 60000 });
  await page.click('[data-empty] [data-new]'); await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Kinds'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]'); await waitStatus(/^New building Kinds/);
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  await page.evaluate(async (E) => {
    const OPS = await import(E + 'model-ops.js'), MW = await import(E + 'model-walls.js'), A = window.bimcraftPicture.ext;
    A.commit(OPS.drawWalls({ storey: A.S.data.levels[0].guid, segs: [{ a: [0, 0], b: [14000, 0] }, { a: [14000, 0], b: [14000, 8000] }, { a: [14000, 8000], b: [0, 8000] }, { a: [0, 8000], b: [0, 0] }], typeKey: MW.typeAt('int-2x4', 200), height: 3000 }), { label: 'Walls', verb: 'Drew' });
  }, E);
  await done(); await page.evaluate(() => window.bimcraftPicture.ext.fitPlan()); await page.waitForTimeout(600);
  const S = () => page.evaluate(async (E) => {
    const OPS = await import(E + 'model-ops.js'), ST = await import(E + 'opening-styles.js'), { ModelWriter } = await import(E + 'model-write.js');
    const ed = window.bimcraftPicture.ext.ed(), S = OPS.snapshotModel(ed), w = new ModelWriter(ed.W, ed.api, ed.mid);
    return { styles: ST.readStyles(w), wins: S.openings.filter((o) => o.kind === 'window').sort((a, b) => a.offset - b.offset).map((o) => ({ guid: o.guid, id: o.id, typeKey: o.typeKey, style: o.style, detail: o.detail })), text: new TextDecoder().decode(ed.save()) };
  }, E);
  const closeDlg = async () => { await page.click('[data-ostyle-close]'); await page.waitForTimeout(300); };

  console.log('== 1. a window with 2 across and 3 up, Save as style W3, four more with it');
  await tool('window'); await kind('window', 'win-casement');
  await page.fill('[data-mopts="window"] [data-okind="barsAcross"]', '2'); await page.press('[data-mopts="window"] [data-okind="barsAcross"]', 'Tab'); await page.waitForTimeout(200);
  await page.fill('[data-mopts="window"] [data-okind="barsUp"]', '3'); await page.press('[data-mopts="window"] [data-okind="barsUp"]', 'Tab'); await page.waitForTimeout(200);
  await clickPlan([2000, 8000]);
  let m = await S();
  ok(m.wins.length === 1 && m.wins[0].detail?.barsAcross === 2 && m.wins[0].detail.barsUp === 3, 'one window with the bars', JSON.stringify(m.wins));
  await tool('select'); await pickKey(m.wins[0].id);
  ok(await page.locator('[data-mp-ostyle-save]').count() === 1, 'Properties has Save as style');
  await page.click('[data-mp-ostyle-save]'); await page.waitForSelector('[data-ostyle-ask-name]');
  await page.fill('[data-ostyle-ask-name]', 'W3'); await page.click('[data-ostyle-ask-ok]'); await done();
  m = await S();
  ok(m.styles.length === 1 && m.styles[0].name === 'W3' && m.wins[0].style === m.styles[0].id, 'style W3 made and on the window', JSON.stringify(m.styles));
  await shot('1-saved');
  await tool('window');
  ok(await page.locator('[data-ostyle-pick="window"] option').allTextContents().then((l) => l.includes('W3')), 'the Window tool offers the style');
  await page.selectOption('[data-ostyle-pick="window"]', { label: 'W3' }); await page.waitForTimeout(300);
  for (const x of [4000, 6000, 8000, 10000]) await clickPlan([x, 8000]);
  m = await S();
  ok(m.wins.length === 5 && m.wins.every((o) => o.style === m.styles[0].id && o.detail?.barsAcross === 2 && o.detail.barsUp === 3 && o.typeKey === 'win-casement'), 'five windows, all alike, all on W3', JSON.stringify(m.wins.map((o) => [o.style, o.detail])));
  await shot('1-five');

  console.log('== 2. edit the style: bars 1 across; one Undo; free one');
  await page.click('[data-ostyle-open="window"]'); await page.waitForSelector('[data-ostyle-dialog]');
  ok(/5/.test(await page.textContent('[data-ostyle-uses]')), 'the dialog says 5 in use', await page.textContent('[data-ostyle-uses]'));
  await shot('2-dialog');
  await page.fill('[data-ostyle-row] [data-ostyle-f="barsAcross"]', '1'); await page.press('[data-ostyle-row] [data-ostyle-f="barsAcross"]', 'Tab'); await done();
  m = await S();
  ok(m.wins.every((o) => o.detail.barsAcross === 1 && o.detail.barsUp === 3), 'all five changed to 1 across', JSON.stringify(m.wins.map((o) => o.detail)));
  await closeDlg();
  await page.click('[data-act="undo"]'); await done();
  m = await S();
  ok(m.wins.every((o) => o.detail.barsAcross === 2) && m.styles[0].detail.barsAcross === 2, 'one Undo puts all five (and the style) back');
  await tool('select'); await pickKey(m.wins[2].id);
  await page.click('[data-mp-ostyle-free]'); await done();
  m = await S();
  ok(m.wins[2].style === null && m.wins[2].detail.barsAcross === 2 && m.wins.filter((o) => o.style).length === 4, 'one freed: it keeps its settings');
  await page.evaluate(() => window.bimcraftPicture.ext.host.select([])); await page.waitForTimeout(300);
  await tool('window'); await page.click('[data-ostyle-open="window"]'); await page.waitForSelector('[data-ostyle-dialog]');
  await page.fill('[data-ostyle-row] [data-ostyle-f="barsAcross"]', '1'); await page.press('[data-ostyle-row] [data-ostyle-f="barsAcross"]', 'Tab'); await done();
  m = await S();
  ok(m.wins.filter((o) => o.detail.barsAcross === 1).length === 4 && m.wins[2].detail.barsAcross === 2, 'edit again: four change, the freed one stays');
  await shot('2-edited');

  console.log('== 3. save styles to a file, a new project reads it');
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), page.click('[data-ostyle-save-file]')]);
  const fpath = '/tmp/mw563-styles.json'; await dl.saveAs(fpath);
  const doc = JSON.parse(fs.readFileSync(fpath, 'utf8'));
  ok(doc.format === 'cadcraft-opening-styles' && doc.version === 1 && doc.unit === 'mm' && doc.styles.length === 1 && doc.styles[0].name === 'W3' && doc.styles[0].detail.barsAcross === 1, 'the file: format name, version, mm, W3', JSON.stringify(doc).slice(0, 300));
  await closeDlg();
  const keepText = (await S()).text;
  fs.writeFileSync('/tmp/mw563-model.ifc', keepText);
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'load' });
  await page.waitForSelector('[data-empty] [data-new]', { timeout: 60000 });
  await page.click('[data-empty] [data-new]'); await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Two'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]'); await waitStatus(/^New building Two/);
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  await page.evaluate(async (E) => {
    const OPS = await import(E + 'model-ops.js'), MW = await import(E + 'model-walls.js'), A = window.bimcraftPicture.ext;
    A.commit(OPS.drawWalls({ storey: A.S.data.levels[0].guid, segs: [{ a: [0, 0], b: [14000, 0] }, { a: [14000, 0], b: [14000, 8000] }, { a: [14000, 8000], b: [0, 8000] }, { a: [0, 8000], b: [0, 0] }], typeKey: MW.typeAt('int-2x4', 200), height: 3000 }), { label: 'Walls', verb: 'Drawn' });
  }, E);
  await done(); await page.evaluate(() => window.bimcraftPicture.ext.fitPlan()); await page.waitForTimeout(600);
  await tool('window'); await page.click('[data-ostyle-open="window"]'); await page.waitForSelector('[data-ostyle-dialog]');
  ok(await page.locator('[data-ostyle-empty]').count() === 1, 'the new project has no styles');
  await page.setInputFiles('[data-ostyle-file]', '/tmp/mw563-styles.json'); await done();
  m = await S();
  ok(m.styles.length === 1 && m.styles[0].name === 'W3' && m.styles[0].detail.barsAcross === 1, 'Read styles: W3 is there', JSON.stringify(m.styles));
  // a name in use: asked
  await page.setInputFiles('[data-ostyle-file]', '/tmp/mw563-styles.json'); await page.waitForSelector('[data-ostyle-used]');
  await shot('3-used');
  await page.click('[data-ostyle-used-both]'); await done();
  ok((await S()).styles.map((s) => s.name).join('|') === 'W3|W3 (2)', 'a name in use asks; keep both gives W3 (2)');
  // garbage refused with a reason
  fs.writeFileSync('/tmp/mw563-bad.json', '{"format":"other","version":1}');
  await page.setInputFiles('[data-ostyle-file]', '/tmp/mw563-bad.json'); await page.waitForTimeout(500);
  ok(/not a style file/.test(await page.textContent('[data-ostyle-note]')) && (await S()).styles.length === 2, 'a wrong file is refused with the reason', await page.textContent('[data-ostyle-note]'));
  await closeDlg();
  await page.selectOption('[data-ostyle-pick="window"]', { label: 'W3' }); await page.waitForTimeout(300);
  await clickPlan([3000, 8000]);
  m = await S();
  ok(m.wins.length === 1 && m.wins[0].detail?.barsAcross === 1 && m.wins[0].detail.barsUp === 3 && m.wins[0].style === m.styles[0].id, 'W3 places the same window in the new project');

  console.log('== 4. delete says the count first; the saved text keeps styles and uses');
  await page.click('[data-ostyle-open="window"]'); await page.waitForSelector('[data-ostyle-dialog]');
  await page.click('[data-ostyle-row] >> nth=0 >> [data-ostyle-delete]'); await page.waitForSelector('[data-ostyle-del-q]');
  ok(/1 doors or windows/.test(await page.textContent('[data-ostyle-del-q]')), 'the question says how many follow it', await page.textContent('[data-ostyle-del-q]'));
  await shot('4-delete');
  await page.click('[data-ostyle-del-ok]'); await done();
  m = await S();
  ok(m.styles.length === 1 && m.wins[0].style === null && m.wins[0].detail.barsAcross === 1, 'deleted: the window is freed and keeps its settings');
  await closeDlg();
  ok(/CadCraft_OpeningStyles/.test(keepText) && /CadCraft_OpeningStyle'/.test(keepText), 'the saved file of part 2 carries the style record and each window\'s style id');
} catch (e) {
  fail++; console.log('  FAIL script: ' + (e.stack || e));
  await shot('zz-error').catch(() => {});
}
const real = problems.filter((p) => !/favicon|Failed to load resource.*(404|429)/.test(p));
ok(real.length === 0, 'no console errors' + (real.length ? ': ' + real.slice(0, 3).join(' | ') : ''));
await browser.close();
console.log(`${pass} ok, ${fail} failed in ${Math.round((Date.now() - t0) / 1000)} s` + (notMine.length ? ' (page noise not from this lane: ' + notMine.length + ')' : ''));
process.exit(fail ? 1 : 0);
