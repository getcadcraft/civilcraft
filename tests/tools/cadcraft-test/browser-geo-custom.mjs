#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-geo-custom.mjs — a coordinate system with no EPSG number (MW.785) in the lab app: pasted WKT, the command line, a map
 * layer lined up on the reference point, save and reopen (DWG, DXF 2000, DXF R12), refusals. Tiles are made here (no internet):
 * each has a red square where the reference point's longitude / latitude falls.
 *   flock /var/lock/cmp-browser.lock node tools/cadcraft-test/browser-geo-custom.mjs
 */
import fs from 'node:fs';
import zlib from 'node:zlib';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { pathToFileURL } from 'node:url';
import { harness, BASE, REPO } from '../crs-pick/browser-common.mjs';

const imports = JSON.parse(fs.readFileSync(path.join(REPO, 'public_html/assets/apps/cadcraft/dev/manifest.json'), 'utf8')).imports || {};
registerHooks({ resolve(spec, ctx, next) { return spec === 'proj4' && imports[spec] ? { url: pathToFileURL(path.join(REPO, 'public_html', imports[spec])).href, shortCircuit: true } : next(spec, ctx); } });
const proj4 = (await import('proj4')).default;

const WKT = `PROJCS["Local site grid (ground)",
    GEOGCS["WGS 84", DATUM["WGS_1984", SPHEROID["WGS 84",6378137,298.257223563, AUTHORITY["EPSG","7030"]], AUTHORITY["EPSG","6326"]],
        PRIMEM["Greenwich",0], UNIT["degree",0.0174532925199433], AUTHORITY["EPSG","4326"]],
    PROJECTION["Transverse_Mercator"],
    PARAMETER["latitude_of_origin",30], PARAMETER["central_meridian",-97.5], PARAMETER["scale_factor",1.00005],
    PARAMETER["false_easting",10000], PARAMETER["false_northing",20000],
    UNIT["metre",1, AUTHORITY["EPSG","9001"]]]`;
const PROJ = '+proj=tmerc +lat_0=30 +lon_0=-97.5 +k=1.00005 +x_0=10000 +y_0=20000 +datum=WGS84 +units=m +no_defs';
const PLACE = { x: 100, y: 200, e: 10500, n: 20750, rot: 0 };
const [LON, LAT] = proj4(PROJ, 'WGS84', [PLACE.e, PLACE.n]);

const crcT = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
const crc = (b) => { let c = -1; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
const chunk = (type, data) => { const len = Buffer.alloc(4), body = Buffer.concat([Buffer.from(type), data]), sum = Buffer.alloc(4); len.writeUInt32BE(data.length); sum.writeUInt32BE(crc(body)); return Buffer.concat([len, body, sum]); };
/** A 256 px tile: grey, with a red square (±6 px) where (LON, LAT) falls on the web map grid. */
function tile(z, x, y) {
  const n = 2 ** z, px = ((LON + 180) / 360 * n - x) * 256, py = ((1 - Math.asinh(Math.tan(LAT * Math.PI / 180)) / Math.PI) / 2 * n - y) * 256;
  const raw = Buffer.alloc((256 * 3 + 1) * 256);
  for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) raw.set(Math.abs(i + 0.5 - px) <= 6 && Math.abs(j + 0.5 - py) <= 6 ? [255, 0, 0] : [150, 150, 150], j * 769 + 1 + i * 3);
  const head = Buffer.alloc(13); head.writeUInt32BE(256, 0); head.writeUInt32BE(256, 4); head[8] = 8; head[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

const H = await harness('cadcraft').open();
const { ok } = H;
await H.ctx.addInitScript(() => { try { delete window.showSaveFilePicker; delete window.showOpenFilePicker; } catch { /* */ } });
let tiles = 0;
await H.ctx.route('https://tile.example.org/**', (route) => {
  const m = /\/(\d+)\/(\d+)\/(\d+)\.png/.exec(route.request().url());
  if (!m) return route.abort();
  tiles++;
  return route.fulfill({ status: 200, contentType: 'image/png', headers: { 'access-control-allow-origin': '*' }, body: tile(+m[1], +m[2], +m[3]) });
});
const open = async () => {
  const p = await H.page();
  await p.goto(BASE + '/lab/cadcraft', { waitUntil: 'networkidle' });
  await p.waitForFunction(() => !!window.cadcraft);
  return p;
};
let page = await open();
const typeCmd = async (s) => { await page.click('[data-cmd-input]'); await page.keyboard.type(s); await page.keyboard.press('Enter'); await page.waitForTimeout(200); };
const geo = () => page.evaluate(() => window.cadcraft.doc.meta.geo || null);
const cmdText = () => page.evaluate(() => document.body.innerText);
try {
  await page.evaluate(() => { const d = window.cadcraft.doc; d.change('t', () => { d.add({ type: 'line', layer: '0', x1: 100, y1: 200, x2: 400, y2: 200 }); d.setMeta({ units: 'meters' }); }); });
  console.log('== 1. paste a local transverse Mercator with no AUTHORITY of its own');
  await typeCmd('GEOGRAPHICLOCATION');
  await page.keyboard.press('Enter');
  await page.waitForSelector('[data-map-dialog]', { timeout: 30000 });
  await page.fill('[data-map-crs-wkt]', WKT);
  await page.click('[data-map-crs-wkt-go]');
  const note = await page.textContent('[data-map-crs-wkt-note]');
  ok(/Local site grid \(ground\): no EPSG number/.test(note), 'named: ' + note);
  for (const k of ['x', 'y', 'e', 'n']) await page.fill('[data-map-place="' + k + '"]', String(PLACE[k]));
  await page.click('[data-map-crs-apply]');
  const line = (await page.textContent('[data-map-crs]')).trim();
  ok(/Local site grid \(ground\) \(no EPSG number\)/.test(line), 'dialog line: ' + line);
  const want = await geo();
  ok(want?.crs?.def?.startsWith('PROJCS["Local site grid (ground)",') && !('code' in want.crs) && want.crs.place.e === PLACE.e, 'kept in the drawing: ' + JSON.stringify(want?.crs?.place));

  console.log('== 1b. the same from a .prj file, in the dialog and in the shared picker (a foot grid)');
  const foot = WKT.replace('UNIT["metre",1,', 'UNIT["foot",0.3048,').replace('(ground)', '(feet)');
  const prj = { name: 'site.prj', mimeType: 'text/plain', buffer: Buffer.from(foot) };
  await page.setInputFiles('[data-map-crs-prj-file]', prj);
  await page.waitForFunction(() => /feet\): no EPSG number/.test(document.querySelector('[data-map-crs-wkt-note]')?.textContent || ''));
  await page.click('[data-map-crs-apply]');
  let g = await geo();
  ok(g.crs.name === 'Local site grid (feet)' && g.crs.unit === 'ft' && g.crs.place.e === PLACE.e, '.prj button: taken, in feet, placement kept: ' + g.crs.name + ' ' + g.crs.unit);
  await page.click('[data-map-crs-more]');
  await page.waitForSelector('dialog[data-crs-pick][open]');
  await page.setInputFiles('[data-crs-prj]', { ...prj, buffer: Buffer.from(WKT.replace('(ground)', '(picker)')) });
  await page.waitForFunction(() => !document.querySelector('[data-crs-use]').disabled);
  await page.click('[data-crs-use]');
  await page.waitForFunction(() => !document.querySelector('dialog[data-crs-pick]'));
  await page.click('[data-map-crs-apply]');
  g = await geo();
  ok(g.crs.name === 'Local site grid (picker)' && !('code' in g.crs) && g.crs.unit === 'm', 'the shared picker takes a .prj with no number: ' + g.crs.name);
  await page.fill('[data-map-crs-wkt]', WKT);
  await page.click('[data-map-crs-wkt-go]');
  await page.click('[data-map-crs-apply]');
  ok((await geo()).crs.def === want.crs.def, 'the pasted one is set again');

  console.log('== 2. the readout and a map layer at the reference point');
  await page.check('[data-map-internet]');
  await page.selectOption('[data-map-dialog] select >> nth=-1', 'xyz').catch(() => {});
  if (!await page.$('[data-map-url]')) await page.locator('[data-map-dialog] select').filter({ has: page.locator('option[value="xyz"]') }).selectOption('xyz');
  await page.fill('[data-map-url]', 'https://tile.example.org/{z}/{x}/{y}.png');
  await page.click('[data-map-add-xyz]');
  await page.click('[data-map-dialog] .dlg-foot-cc [data-close]');
  await page.evaluate((p) => { const v = window.cadcraft.view; v.fit({ minX: p.x - 100, minY: p.y - 60, maxX: p.x + 100, maxY: p.y + 60 }); v.invalidate(true); }, PLACE);
  await page.waitForTimeout(2500);
  const at = await page.evaluate((p) => { const v = window.cadcraft.view, s = v.toScreen(p.x, p.y), c = document.querySelector('canvas[data-base]').getBoundingClientRect(); return { x: c.left + (s.x ?? s[0]), y: c.top + (s.y ?? s[1]) }; }, PLACE);
  const pixel = async (x, y) => {
    const png = (await page.screenshot({ clip: { x: Math.round(x), y: Math.round(y), width: 1, height: 1 } })).toString('base64');
    return page.evaluate(async (b) => { const img = await createImageBitmap(await (await fetch('data:image/png;base64,' + b)).blob()); const c = new OffscreenCanvas(1, 1).getContext('2d'); c.drawImage(img, 0, 0); return [...c.getImageData(0, 0, 1, 1).data]; }, png);
  };
  const red = ([r, g, b]) => r > 150 && g < 110 && b < 110;
  // off the line's own row: the marker is about 6 map pixels wide, several screen pixels at this zoom
  const here = await pixel(at.x - 3, at.y - 4), away = await pixel(at.x - 90, at.y - 60);
  ok(tiles > 0, 'tiles were asked for: ' + tiles);
  ok(red(here), 'the tiles\' mark for longitude ' + LON.toFixed(7) + ', latitude ' + LAT.toFixed(7) + ' is drawn at drawing point 100,200', JSON.stringify(here));
  ok(!red(away) && Math.abs(away[0] - away[2]) < 40, 'grey map away from it', JSON.stringify(away));
  await page.screenshot({ path: '/tmp/cc-geo-custom-map.png' });
  await page.mouse.move(at.x, at.y);
  await page.waitForTimeout(200);
  const xy = (await page.textContent('[data-coords]')).match(/-?[\d.]+/g)?.map(Number) || [];
  ok(Math.abs(xy[0] - 100) < 1 && Math.abs(xy[1] - 200) < 1, 'the coordinate readout there: ' + xy.join(', '));

  console.log('== 4. refusals keep the old location; the command line takes WKT');
  await typeCmd('MAPLAYERS');
  await page.waitForSelector('[data-map-dialog]');
  const before = JSON.stringify(await geo());
  for (const bad of ['banana', 'PROJCS["x",', 'PROJCS["x",PROJECTION["No_such_projection"]]']) {
    await page.fill('[data-map-crs-wkt]', bad);
    await page.click('[data-map-crs-wkt-go]');
    const n = await page.textContent('[data-map-crs-wkt-note]');
    ok(/unchanged/.test(n) && JSON.stringify(await geo()) === before, 'refused: ' + bad + ' → ' + n);
  }
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('[data-map-dialog]'));
  await typeCmd('GEO'); await typeCmd('banana');
  ok(JSON.stringify(await geo()) === before, 'command line: nonsense leaves the location');
  await typeCmd('GEO'); await typeCmd(WKT.replace(/\s*\n\s*/g, '').replace('(ground)', '(typed)'));
  const typed = await geo();
  ok(typed?.crs?.name === 'Local site grid (typed)' && typed.crs.place.e === PLACE.e, 'command line: WKT is taken, point kept: ' + typed?.crs?.name);
  ok(/no EPSG number/.test(await cmdText()), 'and it says "no EPSG number"');
  await typeCmd('UNDO');
  ok(JSON.stringify(await geo()) === before, 'Undo puts the pasted one back');

  console.log('== 3. save and reopen');
  for (const fmt of ['dwg', 'dxf2000', 'dxf']) {
    await typeCmd('SAVEAS');
    await page.waitForSelector('dialog.cc-saveas');
    await page.check('dialog.cc-saveas input[value="' + fmt + '"]');
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.click('dialog.cc-saveas [data-key="ok"]')]);
    const bytes = fs.readFileSync(await dl.path()), name = 'geo-' + fmt + path.extname(dl.suggestedFilename());
    const p2 = await open();
    const chooser = p2.waitForEvent('filechooser', { timeout: 30000 });
    await p2.click('[data-cmd-input]'); await p2.keyboard.type('OPEN'); await p2.keyboard.press('Enter');
    await (await chooser).setFiles({ name, mimeType: 'application/octet-stream', buffer: bytes });
    await p2.waitForFunction(() => window.cadcraft.doc.all().length > 0 && !!window.cadcraft.doc.meta.geo, null, { timeout: 30000 }).catch(() => {});
    const back = await p2.evaluate(() => window.cadcraft.doc.meta.geo || null);
    ok(back?.crs?.def === want.crs.def && back.crs.name === want.crs.name && JSON.stringify(back.crs.place) === JSON.stringify(want.crs.place), fmt + ' (' + name + ', ' + bytes.length + ' bytes): same definition and place', JSON.stringify(back?.crs?.place));
    await p2.click('[data-cmd-input]'); await p2.keyboard.type('MAPLAYERS'); await p2.keyboard.press('Enter');
    await p2.waitForSelector('[data-map-dialog]');
    await p2.waitForFunction(() => /no EPSG number/.test(document.querySelector('[data-map-crs]')?.textContent || ''), null, { timeout: 15000 }).catch(() => {});
    ok(/Local site grid \(ground\) \(no EPSG number\)/.test(await p2.textContent('[data-map-crs]')), fmt + ': the reopened drawing shows it');
    await p2.close();
  }
} catch (e) {
  H.bump();
  console.log('  FAIL ' + (e.stack || e));
  await page.screenshot({ path: '/tmp/cc-geo-custom-fail.png' }).catch(() => {});
}
await H.finish();
