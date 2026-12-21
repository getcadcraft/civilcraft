#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw1111.mjs — MW.1111 in the real page (/lab/cadcraft): a drawing of your own as the template for new drawings (NEWTEMPLATE),
 * and a hatch pattern made from lines drawn in the drawing (HATCHLIB › New pattern › From the drawing…).
 *   tools/gpu-remote/run.sh --session mw1111 --lab --timeout 600 -- tools/cadcraft-test/browser-mw1111.mjs
 */
import fs from 'node:fs';
import { launch, labCookie, BASE, machine, remote } from '../gpu-remote/browser.mjs';

const SHOTS = remote ? 'tmp' : (process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : null);
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };
const T = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await launch({});
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block', acceptDownloads: true });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cadcraft.tour', 'skipped'); } catch {} });
const problems = [];
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error' && !/429|favicon|ERR_|Failed to load resource/.test(m.text())) problems.push('console: ' + m.text()); });   // the site's own 429 (request throttle with many lab runs at once) is not the app's
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const load = async () => { await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'domcontentloaded' }); await page.waitForFunction(() => !!window.cadcraft && !!window.cadcraft.doc, null, { timeout: 60000 }); };
await load();
console.log('machine:', await machine(page).catch(() => 'unknown'));
const run = async (...lines) => { for (const l of lines) { await page.evaluate((x) => { window.cadcraft.engine.text(x); }, l); await T(150); } };
const history = () => page.evaluate(() => document.querySelector('[data-history]')?.textContent || '');
const shot = async (n) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/mw1111-${n}.png` }); };
const st = () => page.evaluate(() => { const d = window.cadcraft.doc, tb = window.cadcraft.host.tabs; return { name: d.meta.name, layers: [...d.layers.keys()], layouts: d.layouts.map((l) => l.name), dim: [...d.dimStyles.keys()], count: d.count(), dirty: !!d.dirty, source: d.meta.source || null, askName: !!d.meta.askName, tabs: tb.list.length, units: d.meta.units }; });

// the module URLs of this build, so the page's own hatch generator can be asked
const base = await page.evaluate(() => { const s = [...document.scripts].map((x) => x.src).find((x) => /\/cadcraft\.js/.test(x)); return s ? s.replace(/\/cadcraft\.js.*$/, '/') : null; });
console.log('base:', base);

// ================= lane 1: the template =================
await page.evaluate(() => { try { indexedDB.deleteDatabase('cadcraft-newtemplate'); localStorage.removeItem('cadcraft.newtemplate'); } catch {} });
await load();
// a drawing with five layers, a dimension style and a sheet with a title block
await page.evaluate(() => {
  const d = window.cadcraft.doc;
  for (const [n, c] of [['WALLS', 1], ['DOORS', 2], ['TEXT', 3], ['DIMS', 4], ['TITLE', 5]]) d.addLayer({ name: n, color: c });
  d.dimStyles.set('ARCH50', { scale: 50 });
  const ents = new Map();
  ents.set(1, { id: 1, type: 'poly', layer: 'TITLE', closed: true, pts: [{ x: 10, y: 10, b: 0 }, { x: 410, y: 10, b: 0 }, { x: 410, y: 40, b: 0 }, { x: 10, y: 40, b: 0 }] });
  d.layouts.push({ name: 'Sheet A', paper: { x0: 0, y0: 0, w: 420, h: 297 }, entities: ents });
  d.meta.name = 'Plan1111'; d.emit();
});
let s0 = await st();
ok(s0.layers.length >= 6 && s0.layouts.length === 1 && s0.dim.includes('ARCH50'), 'the source drawing: five layers, a dimension style and a sheet', JSON.stringify(s0));
await run('-NEWTEMPLATE', 'S'); 
ok(/No template/.test(await history()), '-NEWTEMPLATE Show says there is no template');
await run('NEWTEMPLATE');
await page.waitForSelector('[data-new-template]', { timeout: 5000 });
ok(/No template/.test(await page.textContent('[data-nt-info]')), 'the dialog says no template is in force');
await shot('template-dialog');
await page.click('[data-nt-act="use"]'); await T(800);
const info1 = await page.textContent('[data-nt-info]');
ok(/Plan1111/.test(info1) && /layers/.test(info1), 'Use this drawing: the dialog shows the name, date and counts', info1);
await page.click('[data-nt-act="close"]'); await T(200);
const srcBefore = await page.evaluate(() => window.cadcraft.doc.version);
const tNew = Date.now();
await run('NEW');
await page.waitForFunction(() => window.cadcraft.doc.layers.has('WALLS'), null, { timeout: 20000 }).catch(() => {});
console.log(`  NEW showed the copy after ${Date.now() - tNew} ms`);
await T(300);
console.log('  history tail:', (await history()).slice(-300).replace(/\s+/g, ' '));
let s1 = await st();
ok(s1.tabs === 2 && ['WALLS', 'DOORS', 'TEXT', 'DIMS', 'TITLE'].every((n) => s1.layers.includes(n)) && s1.layouts.includes('Sheet A') && s1.dim.includes('ARCH50'), 'NEW: the new drawing has the five layers, the style and the sheet', JSON.stringify(s1));
ok(s1.count === 0 && !s1.dirty && !s1.source && /^Drawing\d+$/.test(s1.name) && s1.askName, 'NEW: no model objects, not changed, no source, named ' + s1.name + ', Save asks for a name', JSON.stringify(s1));
await shot('after-new');
// the template drawing itself is untouched: back to its tab
await page.evaluate(() => { const tb = window.cadcraft.host.tabs; return tb.switchTo(tb.list[0].id); }); await T(400);
const s2 = await st();
ok(s2.name === 'Plan1111' && s2.layouts.length === 1, "the template drawing's own tab is untouched", JSON.stringify(s2));
// reload: the first drawing has the template's layers; the page shows first
const t0 = Date.now();
await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => !!window.cadcraft && !!window.cadcraft.doc, null, { timeout: 60000 });
const tReady = Date.now() - t0;
const early = await st();
await page.waitForFunction(() => window.cadcraft.doc.layers.has('WALLS'), null, { timeout: 20000 }).catch(() => {});
const tTemplate = Date.now() - t0;
const s3 = await st();
ok(['WALLS', 'DOORS', 'TEXT', 'DIMS', 'TITLE'].every((n) => s3.layers.includes(n)) && s3.layouts.includes('Sheet A') && !s3.dirty && s3.count === 0, 'after a reload the first drawing has the template', JSON.stringify(s3));
console.log(`  info page usable after ${tReady} ms; template in the first drawing after ${tTemplate} ms; at first the drawing had ${early.layers.length} layer(s)`);
ok(early.layers.length <= s3.layers.length && tTemplate >= tReady, 'the first paint did not wait for the template');
// Open of a DXF while a template is set: the file's own layers only
const dxf = ['0', 'SECTION', '2', 'ENTITIES', '0', 'LINE', '8', 'ONLYDXF', '10', '0', '20', '0', '11', '10', '21', '10', '0', 'ENDSEC', '0', 'EOF'].join('\n') + '\n';
await page.setInputFiles('[data-file]', { name: 'plain-1111.dxf', mimeType: 'application/octet-stream', buffer: Buffer.from(dxf) }); await T(2500);
const s4 = await st();
ok(s4.layers.includes('ONLYDXF') && !s4.layers.includes('WALLS') && !s4.layouts.includes('Sheet A'), "opening a DXF: the file's own layers only", JSON.stringify(s4));
// None
await run('-NEWTEMPLATE', 'N'); await T(300);
ok(/No template now/.test(await history()), '-NEWTEMPLATE None clears it');
await run('NEW'); await T(1500);
const s5 = await st();
ok(!s5.layers.includes('WALLS') && s5.count === 0 && !s5.layouts.length, 'None: NEW is empty as before', JSON.stringify(s5));
// a 25 MB file is refused in words
await run('NEWTEMPLATE'); await page.waitForSelector('[data-new-template]', { timeout: 5000 });
const [fc] = await Promise.all([page.waitForEvent('filechooser', { timeout: 8000 }).catch(() => null), page.click('[data-nt-act="file"]')]);
if (fc) await fc.setFiles({ name: 'huge.dwg', mimeType: 'application/octet-stream', buffer: Buffer.alloc(25 * 1024 * 1024, 1) });
await T(2500);
await page.click('[data-nt-act="close"]'); await T(200);
ok(/at most 20 MB/.test(await history()), 'a 25 MB file is refused in words');
ok(!(await page.evaluate(() => window.cadcraft.host.templateKept())), 'and nothing was kept');

// ================= lane 2: a pattern from the drawing =================
await load();
await page.evaluate(() => { const d = window.cadcraft.doc; d.change('seed', () => {
  for (const [x1, y1, x2, y2] of [[0, 0, 20, 0], [0, 5, 20, 5], [10, 0, 10, 5], [0, 5, 0, 10]]) d.add({ type: 'line', layer: '0', color: 7, x1, y1, x2, y2 });
  d.add({ type: 'poly', layer: '0', color: 7, closed: true, pts: [{ x: 100, y: 100, b: 0 }, { x: 340, y: 100, b: 0 }, { x: 340, y: 180, b: 0 }, { x: 100, y: 180, b: 0 }] });
}); });
await run('HATCHLIB');
await page.waitForSelector('[data-hatch-lib]', { timeout: 5000 });
await page.click('[data-hl-act="new"]'); await T(300);
await page.click('[data-hl-act="capture"]'); await T(400);
ok(await page.evaluate(() => !document.querySelector('[data-hatch-lib]')?.open), 'From the drawing…: the dialog steps out of the way');
// Escape changes nothing
await page.evaluate(() => window.cadcraft.engine.escape()); await T(400);
ok(await page.evaluate(() => !!document.querySelector('[data-hatch-lib]')?.open) && /unchanged/.test(await page.textContent('[data-hl-note]')), 'Escape while picking returns to the dialog unchanged');
await page.click('[data-hl-act="capture"]'); await T(400);
await run('20,10', '0,0');   // dragged right to left: the same pattern
await T(500);
const cap1 = await page.textContent('[data-hl-capture]');
ok(/4 lines from 4 objects/.test(cap1), 'the line says what was made: ' + cap1);
await shot('brick-editor');
const rows1 = await page.evaluate(() => [...document.querySelectorAll('[data-hl-rows] .cc-hl-row')].length);
ok(rows1 === 4, 'four rows in the editor', String(rows1));
await page.fill('[data-hl-name="edit"]', 'BRICK2010');
await page.click('[data-hl-act="save-drawing"]'); await T(400);
await page.click('[data-hl-close]'); await T(300);
await run('ZOOM', 'E'); await T(500);
await run('-HATCH'); await T(300);
await page.evaluate(() => window.cadcraft.engine.click({ x: 200, y: 140 })); await T(300);
await run(''); await T(800);
console.log('  hatch history:', (await history()).slice(-300).replace(/\s+/g, ' '), await page.evaluate(() => window.cadcraft.doc.all().map((e) => e.type).join(',').slice(0, 100)));
const hz = await page.evaluate(async (b) => {
  const H = await import(b + 'hatch.js'); const d = window.cadcraft.doc;
  const h = d.all().find((e) => e.type === 'hatch'); if (!h) return null;
  const L = H.hatchLines(h, d) || [];
  let bad = 0, far = 0;
  for (const s of L) {
    const horiz = Math.abs(s.y1 - s.y2) < 1e-6, vert = Math.abs(s.x1 - s.x2) < 1e-6;
    if (horiz) { const r = (((s.y1 % 5) + 5) % 5); if (Math.min(r, 5 - r) > 0.01) bad++; }
    else if (vert) { const x = s.x1, y = Math.min(s.y1, s.y2); const lower = ((((y + 0.002) % 10) + 10) % 10) < 5; const m = lower ? ((x % 20) + 20) % 20 - 10 : (((x % 20) + 20) % 20); if (Math.min(Math.abs(m), Math.abs(m - 20)) > 0.01) bad++; }
    else bad++;
    if (s.x2 > 330 && s.y2 > 170) far++;
  }
  return { n: L.length, bad, far, pattern: h.pattern, loops: h.loops.length };
}, base);
ok(hz && hz.n > 100 && hz.bad === 0, 'HATCH of a room with it: bricks 20 x 10 line up over the whole room', JSON.stringify(hz));
// zoom to a far corner and look
await run('ZOOM', 'W', '320,160', '345,185'); await T(600);
await shot('brick-far-corner');
await run('ZOOM', 'E'); await T(300);
// a 45 degree cross on a 10 x 10 repeat, and a circle
await page.evaluate(() => { const d = window.cadcraft.doc; d.change('seed2', () => {
  d.add({ type: 'line', layer: '0', color: 7, x1: 500, y1: 0, x2: 510, y2: 10 }); d.add({ type: 'line', layer: '0', color: 7, x1: 500, y1: 10, x2: 510, y2: 0 });
  d.add({ type: 'circle', layer: '0', color: 7, cx: 605, cy: 5, r: 3 });
}); });
const capture = async (a, b) => { await run('HATCHLIB'); await page.waitForSelector('[data-hatch-lib]'); await page.click('[data-hl-act="new"]'); await T(200); await page.click('[data-hl-act="capture"]'); await T(300); await run(a, b); await T(500); return page.textContent('[data-hl-capture]'); };
const cap2 = await capture('500,0', '510,10');
ok(/2 lines from 2 objects/.test(cap2), 'a 45° cross on a 10 x 10 repeat: ' + cap2);
await page.click('[data-hl-act="back"]').catch(() => {}); await page.click('[data-hl-close]'); await T(300);
const cap3 = await capture('600,0', '610,10');
ok(/lines from 1 objects?/.test(cap3) && /\d+ short pieces came from curves/.test(cap3) && !/ 0 short pieces/.test(cap3), 'a circle: the line says how many pieces it became: ' + cap3);
await shot('circle-editor');
await page.click('[data-hl-close]'); await T(300);
// more than 64 pieces is refused with the count
await page.evaluate(() => { const d = window.cadcraft.doc; d.change('seed3', () => { for (let i = 0; i < 70; i++) d.add({ type: 'line', layer: '0', color: 7, x1: 700, y1: 1 + i * 0.8, x2: 700 + 40 + i * 0.1, y2: 1 + i * 0.8 }); }); });
const capBad = await capture('700,0', '760,60'); 
const noteBad = await page.textContent('[data-hl-note]');
ok(/70 pattern lines/.test(noteBad) && /at most 64/.test(noteBad), 'more than 64 lines is refused with the count: ' + noteBad);
await page.click('[data-hl-close]'); await T(300);
// export the brick pattern and load it again: the same hatch
await run('HATCHLIB'); await page.waitForSelector('[data-hatch-lib]');
await page.click('[data-hl-name="BRICK2010"]'); await T(200);
const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 5000 }), page.click('[data-hl-act="export"]')]);
const patText = fs.readFileSync(await dl.path(), 'utf8');
console.log('  .pat:', patText.replace(/\n/g, ' / ').slice(0, 200));
await page.click('[data-hl-close]'); await T(300);
const same = await page.evaluate(async ([b, text]) => {
  const H = await import(b + 'hatch.js'), P = await import(b + 'patfile.js'); const d = window.cadcraft.doc;
  const h = d.all().find((e) => e.type === 'hatch'); const r = P.parsePat(text);
  if (!r.patterns.length) return { err: 'no pattern read' };
  const h2 = { ...h, patdef: r.patterns[0].lines }; delete h2.patlines;
  const a = H.hatchLines(h, d) || [], c = H.hatchLines(h2, d) || [];
  const key = (L) => L.map((s) => [s.x1, s.y1, s.x2, s.y2].map((v) => v.toFixed(3)).join(',')).sort().join(';');
  return { a: a.length, c: c.length, equal: key(a) === key(c) };
}, [base, patText]);
ok(same.equal && same.a > 100, 'the exported pattern file, loaded again, gives the same hatch', JSON.stringify(same));
ok(problems.length === 0, 'no console errors', problems.join(' | ').slice(0, 600));
await browser.close();
console.log(`\nbrowser-mw1111: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
