#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw-map-plan.mjs — 0.16 MW.1125 in /lab/bimcraft: the map layers under a level's plan on screen, in the plan PDF and on a sheet, with the credit line.
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw1125 --lab --timeout 600 -- tools/bimcraft-test/browser-mw-map-plan.mjs
 * A model with an IfcMapConversion (fixtureIfc georef 'map': E 334567.8, N 6251234.5, the grid turned 30°) and a picture made here with a world file (no internet):
 * a red block at the picture's top-left corner on a green ground. Checks: the red block sits at the right plan point and size, turned 30°; the plan PDF holds one more
 * image and the credit line; a sheet holds the image and the credit; the switch off takes all three away; a model with no map conversion is left alone.
 */
import fs from 'node:fs';
import os from 'node:os';
import zlib from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';
import { fixtureIfc, GEOREF } from './ifc-fixture.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SHOTS = path.join(REPO, 'tmp/shots/mw1125');
fs.mkdirSync(SHOTS, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'mw1125-'));
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 300) : '')); } };
const problems = [];

// ---- the picture: 160 × 160 px, 0.25 m a pixel (40 m), top-left at (E − 20, N + 20); green, a red block of 16 × 16 px (4 m) at its top-left corner
const PW = 160, PX_M = 0.25, BLOCK = 16;
const crcT = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b) => { let c = ~0; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; };
const chunk = (type, data) => { const b = Buffer.alloc(12 + data.length); b.writeUInt32BE(data.length, 0); b.write(type, 4, 'latin1'); data.copy(b, 8); b.writeUInt32BE(crc(b.subarray(4, 8 + data.length)), 8 + data.length); return b; };
const png = (() => {
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(PW, 0); ihdr.writeUInt32BE(PW, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc((PW * 3 + 1) * PW);
  for (let y = 0; y < PW; y++) for (let x = 0; x < PW; x++) { const o = y * (PW * 3 + 1) + 1 + x * 3, red = x < BLOCK && y < BLOCK; raw[o] = red ? 220 : 40; raw[o + 1] = red ? 30 : 170; raw[o + 2] = red ? 30 : 60; }
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
})();
const world = [PX_M, 0, 0, -PX_M, GEOREF.e - 20 + PX_M / 2, GEOREF.n + 20 - PX_M / 2].join('\n') + '\n';   // a world file names the CENTRE of the top-left pixel
const IFC = path.join(TMP, 'mapped.ifc'), PLAIN = path.join(TMP, 'plain.ifc');
fs.writeFileSync(IFC, fixtureIfc({ georef: 'map' }));
fs.writeFileSync(PLAIN, fixtureIfc());
const countImages = (file) => (fs.readFileSync(file, 'latin1').match(/\/Subtype\s*\/Image/g) || []).length;
// the text of a PDF: its streams inflated (the writer compresses page content), string escapes and TJ pieces joined
const pdfText = (file) => {
  const raw = fs.readFileSync(file), latin = raw.toString('latin1'); let out = latin;
  for (const m of latin.matchAll(/stream\r?\n/g)) {
    const start = m.index + m[0].length, end = latin.indexOf('endstream', start);
    if (end < 0) continue;
    try { out += '\n' + zlib.inflateSync(raw.subarray(start, end)).toString('latin1'); } catch { /* not a Flate stream */ }
  }
  return out.replace(/\\([0-7]{3})/g, (_, o) => String.fromCharCode(parseInt(o, 8))).replace(/\)\s*-?[\d.]+\s*\(/g, '');
};
const hasText = (file, s) => pdfText(file).includes(s);

const browser = await launch({ webgl: true });
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => { window.showOpenFilePicker = undefined; });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, n + '.png') });
  const open = async (file) => {
    await page.goto(BASE + '/lab/bimcraft', { waitUntil: 'load', timeout: 180000 });
    await page.waitForTimeout(2500);
    await page.evaluate(() => { try { localStorage.removeItem('bimcraft.maps'); } catch { /* */ } });
    while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(200); }
    await page.setInputFiles('[data-file]', file);
    await page.waitForTimeout(5000);
    await page.waitForFunction(() => { const c = document.querySelector('[data-canvas]'); return c && c.viewer && !c.viewer.box.isEmpty(); }, null, { timeout: 120000 });
  };
  const plan = async () => {
    await page.evaluate(() => document.querySelector('[data-model-layout="split"]')?.click());
    await page.waitForFunction(() => window.bimcraftPicture?.ext?.S?.on && window.bimcraftPicture.ext.S.data?.levels?.length, null, { timeout: 90000 });
    await page.waitForTimeout(1500);
  };
  console.log(await machine(page));

  console.log('== 1. a model with a map conversion and a picture with a world file');
  await open(IFC);
  await page.evaluate(() => document.querySelector('[data-map-plan]').click());   // makes the map tool, the switch is turned OFF here ...
  await page.waitForFunction(() => window.bimcraftMaps, null, { timeout: 60000 });
  await page.evaluate(() => document.querySelector('[data-map-plan]').click());   // ... and ON again: it works both ways
  ok(await page.evaluate(() => window.bimcraftMaps.planMap() === true && document.querySelector('[data-map-plan]').getAttribute('aria-checked') === 'true'), 'the switch "Map under plans" is on again after two clicks');
  await page.evaluate(async ([png, wld]) => {
    const f = (b64, name, type) => new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], name, { type });
    await window.bimcraftMaps.ml.addImageFiles([f(png, 'site.png', 'image/png'), new File([wld], 'site.pgw', { type: 'text/plain' })]);
    window.bimcraftMaps.ml.layers()[0].attribution = '© Test map data';
    window.bimcraftMaps.modelChanged();
  }, [png.toString('base64'), world]);
  await page.waitForFunction(() => window.bimcraftMaps.state().layers?.length === 1, null, { timeout: 30000 });
  await plan();
  await page.waitForFunction(() => window.bimcraftMaps.planPicture(), null, { timeout: 30000 });
  const info = await page.evaluate(() => window.bimcraftMaps.planInfo());
  ok(info.on && info.guid && /Test map data/.test(info.credit?.attribution || '') && info.credit.complete, 'the plan of the ground level holds the map overlay, with its credit', info);
  // where the red block is: its centre should be the plan point of the picture's pixel (8, 8) (the model's grid is turned 30° against map north)
  const A = await page.evaluate(() => {
    const p = window.bimcraftMaps.planPicture(), c = p.canvas, g = c.getContext('2d'), d = g.getImageData(0, 0, c.width, c.height).data;
    let n = 0, sx = 0, sy = 0, minx = 1e9, maxx = -1, edge = 0;
    for (let y = 0, i = 0; y < c.height; y++) for (let x = 0; x < c.width; x++, i += 4) { if (d[i + 3] > 200 && d[i] > 150 && d[i + 1] < 90) { n++; sx += x; sy += y; if (x < minx) minx = x; if (x > maxx) maxx = x; } if (d[i + 3] < 255 && d[i + 3] > 0) edge++; }
    return { n, cx: sx / n, cy: sy / n, minx, maxx, w: c.width, h: c.height, transparent: [d[3], d[(c.width * c.height - 1) * 4 + 3]] };
  });
  console.log('   red block: ' + JSON.stringify(A));
  const bounds = await page.evaluate(() => window.bimcraftMaps.planBounds());
  const k = A.w / (bounds[2] - bounds[0]);   // canvas pixels per plan mm
  const r = GEOREF.rotationDeg * Math.PI / 180, mx = -20 + (BLOCK / 2) * PX_M, my = 20 - (BLOCK / 2) * PX_M;   // the block's centre, metres east / north of the model's map origin
  const want = [(Math.cos(r) * mx + Math.sin(r) * my) * 1000, (-Math.sin(r) * mx + Math.cos(r) * my) * 1000];   // plan mm (the level's own origin is the map origin in this fixture)
  const got = [bounds[0] + A.cx / k, bounds[3] - A.cy / k];
  console.log('   block centre: want ' + want.map((v) => v.toFixed(0)) + ' mm, got ' + got.map((v) => v.toFixed(0)) + ' mm, one canvas pixel = ' + (1 / k).toFixed(1) + ' mm');
  ok(Math.hypot(got[0] - want[0], got[1] - want[1]) < 2.5 / k, 'the picture\'s known corner block sits on its plan point (within ' + (2.5 / k).toFixed(0) + ' mm: two canvas pixels)', { want, got });
  const areaM2 = A.n / (k * k) / 1e6;
  ok(Math.abs(areaM2 - 16) < 0.8, 'the block is 4 m × 4 m on the plan (' + areaM2.toFixed(2) + ' m²), so the size is right', areaM2);
  ok((A.maxx - A.minx + 1) / k / 1000 > 5.2 && (A.maxx - A.minx + 1) / k / 1000 < 5.7, 'its width across is 5.46 m: the block is turned 30° (a square 4 m wide turned 30° spans 4·(cos30+sin30))', (A.maxx - A.minx + 1) / k / 1000);
  ok(A.transparent[0] === 0 && A.transparent[1] === 0, 'the corners the turn leaves empty are see-through', A.transparent);
  await shot('plan-map');

  console.log('== 2. the plan PDF: one more image, the credit line');
  const printPdf = async (tag) => {
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 120000 }), page.evaluate(() => document.querySelector('[data-model-print]').click())]);
    const f = path.join(TMP, tag + '.pdf'); await dl.saveAs(f); fs.copyFileSync(f, path.join(SHOTS, tag + '.pdf')); return f;
  };
  const withMap = await printPdf('plan-map');
  ok(countImages(withMap) >= 1, 'the plan PDF holds the map image (' + countImages(withMap) + ' image)');
  ok(hasText(withMap, '© Test map data'), 'the plan PDF holds the credit line with the layer\'s credit');
  console.log('   status: ' + (await page.textContent('[data-status]')));

  console.log('== 3. the plan on a sheet');
  const sheet = async (tag) => {
    await page.evaluate(() => document.querySelector('[data-res-sheetsopen]').click());   // a forced click on a button that is not on screen lands elsewhere and says nothing
    await page.waitForSelector('[data-res-shlist] button, [data-res-shempty]', { timeout: 120000 }).catch(() => {});
    if (!(await page.$('[data-res-shlist] button'))) console.log('   sheets dialog: ' + JSON.stringify(await page.evaluate(() => { const b = document.querySelector('[data-res-sheetsopen]'), d = document.querySelector('[data-res-sheets-dlg]'); return { button: b ? { disabled: b.disabled, hidden: b.hidden, text: b.textContent.trim().slice(0, 40), visible: !!(b.offsetWidth || b.offsetHeight) } : null, dialog: d ? { open: d.open, bound: d.dataset.bound || null, shown: !!(d.offsetWidth || d.offsetHeight), list: d.querySelector('[data-res-shlist]')?.innerHTML.slice(0, 200) } : null, level: window.bimcraftPicture?.ext?.S?.data?.levels?.length ?? null }; })));
    if (!(await page.$('[data-res-shlist] button'))) console.log('   no sheet buttons: list says "' + (await page.evaluate(() => document.querySelector('[data-res-shlist]')?.textContent || '')) + '"; status "' + (await page.textContent('[data-status]')) + '"; problems ' + JSON.stringify(problems.slice(0, 5)));
    await page.waitForSelector('[data-res-shlist] button', { timeout: 5000 });
    await page.waitForTimeout(800);
    const res = await page.evaluate(async () => {
      const dlg = document.querySelector('[data-res-sheets-dlg]'), btn = dlg.querySelector('[data-res-shlist] button'); btn.click();
      await new Promise((r) => setTimeout(r, 900));
      const svg = dlg.querySelector('[data-res-shview] svg');
      return { name: btn.textContent, images: svg ? [...svg.querySelectorAll('image')].filter((i) => /^data:image\/png/.test(i.getAttribute('href') || '')).length : -1, credit: svg ? /Test map data/.test(svg.textContent) : null };
    });
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 120000 }), page.evaluate(() => document.querySelector('[data-res-shpdf]').click())]);
    const f = path.join(TMP, tag + '.pdf'); await dl.saveAs(f);
    await shot('sheet-' + tag);
    await page.evaluate(() => document.querySelector('[data-res-shclose]')?.click()); await page.waitForTimeout(500);
    return { ...res, pdf: f };
  };
  const sh = await sheet('map');
  console.log('   ' + JSON.stringify({ ...sh, pdf: undefined }));
  ok(sh.images >= 1, 'the sheet shows the map under the plan (' + sh.images + ' picture in the sheet)', sh);
  ok(sh.credit === true, 'the credit line is on the sheet', sh);
  ok(countImages(sh.pdf) >= 1 && hasText(sh.pdf, '© Test map data'), 'the sheet PDF holds the image (' + countImages(sh.pdf) + ') and the credit', countImages(sh.pdf));

  console.log('== 4. Map under plans off: the plan, the PDF and the sheet as they were; the 3D ground keeps the map');
  await page.evaluate(() => document.querySelector('[data-map-plan]').click());
  await page.waitForTimeout(2000);
  ok(await page.evaluate(() => window.bimcraftMaps.planMap() === false && !window.bimcraftMaps.planPicture() && window.bimcraftMaps.state().ground === true), 'off: no map overlay on the plan, the 3D ground still there');
  const off = await printPdf('plan-off');
  ok(countImages(off) < countImages(withMap) && !hasText(off, '© Test map data'), 'the plan PDF has the map image (and its see-through mask) gone, and no credit (' + countImages(off) + ' against ' + countImages(withMap) + ')');
  const shOff = await sheet('off');
  ok(shOff.images === 0 && shOff.credit === false && countImages(shOff.pdf) < countImages(sh.pdf), 'the sheet has no map and no credit', { ...shOff, pdf: undefined });
  ok(await page.evaluate(() => JSON.parse(localStorage.getItem('bimcraft.maps')).planMap === false), 'the switch is kept in the saved state');
  await page.evaluate(() => document.querySelector('[data-map-plan]').click());
  await page.waitForFunction(() => window.bimcraftMaps.planPicture(), null, { timeout: 30000 });
  ok(true, 'on again: the map is back on the plan');

  console.log('== 5. a model with no map conversion: nothing changes, nothing fails');
  await open(PLAIN);
  await page.evaluate(() => document.querySelector('[data-map-plan]').click()); await page.waitForFunction(() => window.bimcraftMaps, null, { timeout: 60000 });
  await plan();
  await page.waitForTimeout(1500);
  ok(await page.evaluate(() => !window.bimcraftMaps.planPicture() && window.bimcraftMaps.planInfo().guid === null), 'no overlay on the plan of a model with no map conversion');
  const plain = await printPdf('plain');
  ok(plain && fs.statSync(plain).size > 1000 && !hasText(plain, 'Map:'), 'its plan PDF is made as before');
  await shot('plain');
} finally {
  await browser.close();
  fs.rmSync(TMP, { recursive: true, force: true });
}
if (problems.length) { console.log('  page problems:'); for (const p of [...new Set(problems)].slice(0, 8)) console.log('    ' + p); }
ok(problems.length === 0, 'no page errors');
console.log(`browser-mw-map-plan: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
