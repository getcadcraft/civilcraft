#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-geo-xml.mjs — a coordinate system definition given as XML (MW.821) in the lab app: pasted in the dialog and at the
 * command line, opened from a file, map tiles placed as with the typed EPSG number, save and reopen (DWG, DXF 2000), refusals.
 * Map tiles are made here (no internet): their colour and pattern follow their address, so any shift shows.
 *   flock /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw821 --lab -- tools/cadcraft-test/browser-geo-xml.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' - ' + extra : '')); } };

const alias = (n) => '<Alias id="' + n + '" type="CoordinateSystem">\n    <ObjectId>EPSG:' + n + '</ObjectId>\n    <Namespace>EPSG Code</Namespace>\n  </Alias>';
const long = '<Description>' + 'survey office note on this definition, '.repeat(260) + '</Description>';   // over 10 KB
const XML = '<?xml version="1.0" encoding="UTF-16" standalone="no" ?>\n<Dictionary version="1.0"\nxmlns="http://www.osgeo.org/mapguide/coordinatesystem">\n  '
  + alias(26915) + '\n  <ProjectedCoordinateSystem id="UTM83-15">\n    <Name>UTM83-15</Name>\n    ' + long + '\n  </ProjectedCoordinateSystem>\n</Dictionary>\n';
const NOCODE = '<?xml version="1.0" encoding="UTF-8"?>\n<Dictionary version="1.0">\n  <ProjectedCoordinateSystem id="Plant Grid Zürich 7">\n    <Name>Plant Grid Zürich 7</Name>\n    ' + long + '\n  </ProjectedCoordinateSystem>\n</Dictionary>';
const oneLine = (s) => s.trim().replace(/[\t\r\n]+/g, ' ');

const crcT = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
const crc = (b) => { let c = -1; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
const chunk = (type, data) => { const len = Buffer.alloc(4), body = Buffer.concat([Buffer.from(type), data]), sum = Buffer.alloc(4); len.writeUInt32BE(data.length); sum.writeUInt32BE(crc(body)); return Buffer.concat([len, body, sum]); };
function tile(z, x, y) {
  const raw = Buffer.alloc((256 * 3 + 1) * 256);
  for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) {
    const line = i % 64 < 3 || j % 64 < 3;
    raw.set(line ? [20, 20, 20] : [(x * 67) % 200 + 40, (y * 97) % 200 + 40, ((i >> 6) + (j >> 6)) * 30 + z], j * 769 + 1 + i * 3);
  }
  const head = Buffer.alloc(13); head.writeUInt32BE(256, 0); head.writeUInt32BE(256, 4); head[8] = 8; head[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block', acceptDownloads: true });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => {
  try { delete window.showSaveFilePicker; delete window.showOpenFilePicker; } catch { /* */ }
  new MutationObserver(() => { const b = document.querySelector('[data-autosave-dialog][open] [data-autosave-discard]'); if (b) b.click(); })
    .observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ['open'] });
});
let tiles = [];
await ctx.route('https://tile.example.org/**', (route) => {
  const m = /\/(\d+)\/(\d+)\/(\d+)\.png/.exec(route.request().url());
  if (!m) return route.abort();
  tiles.push(m[0]);
  return route.fulfill({ status: 200, contentType: 'image/png', headers: { 'access-control-allow-origin': '*' }, body: tile(+m[1], +m[2], +m[3]) });
});
const problems = [];
const open = async () => {
  const p = await ctx.newPage();
  p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) problems.push('console: ' + m.text()); });
  p.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await p.goto(BASE + '/lab/cadcraft', { waitUntil: 'networkidle' });
  await p.waitForFunction(() => !!window.cadcraft);
  return p;
};
const page = await open();
const typeCmd = async (s, p = page) => { await p.click('[data-cmd-input]'); await p.keyboard.type(s); await p.keyboard.press('Enter'); await p.waitForTimeout(250); };
const geo = (p = page) => p.evaluate(() => window.cadcraft.doc.meta.geo || null);
const hist = (p = page) => p.evaluate(() => document.querySelector('[data-history]')?.textContent || '');
const dialog = async (p = page) => { await typeCmd('GEO', p); await p.keyboard.press('Enter'); await p.waitForSelector('[data-map-dialog]', { timeout: 30000 }); };
const close = async (p = page) => { await p.click('[data-map-dialog] .dlg-foot-cc [data-close]'); await p.waitForFunction(() => !document.querySelector('[data-map-dialog]')); };
const note = (p = page) => p.textContent('[data-map-crs-wkt-note]');
const sysLine = async (p = page) => (await p.textContent('[data-map-crs]')).trim();
const draw = async (p = page) => {
  await p.evaluate(() => { const v = window.cadcraft.view; v.fit({ minX: 499900, minY: 4399900, maxX: 500300, maxY: 4400150 }); v.invalidate(true); });
  await p.mouse.move(5, 5);
  await p.waitForTimeout(3000);
  const b = await p.locator('canvas[data-base]').boundingBox();
  return p.screenshot({ clip: { x: b.x + 150, y: b.y + 60, width: b.width - 400, height: b.height - 160 } });
};
const save = async (fmt) => {
  await typeCmd('SAVEAS');
  await page.waitForSelector('dialog.cc-saveas');
  await page.check('dialog.cc-saveas input[value="' + fmt + '"]');
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.click('dialog.cc-saveas [data-key="ok"]')]);
  return { bytes: fs.readFileSync(await dl.path()), name: 'mw821-' + fmt + path.extname(dl.suggestedFilename()) };
};
const reopen = async ({ bytes, name }) => {
  const p = await open();
  const chooser = p.waitForEvent('filechooser', { timeout: 30000 });
  await p.click('[data-cmd-input]'); await p.keyboard.type('OPEN'); await p.keyboard.press('Enter');
  await (await chooser).setFiles({ name, mimeType: 'application/octet-stream', buffer: bytes });
  await p.waitForFunction(() => !!window.cadcraft.doc.meta.geo, null, { timeout: 30000 }).catch(() => {});
  return p;
};
/** The text of a DXF's GEODATA definition: its 303 pieces and the last 301, joined. */
const dxfDef = (bytes) => {
  const L = bytes.toString('utf8').split(/\r?\n/);
  let out = '', on = false;
  for (let i = 0; i + 1 < L.length; i += 2) {
    const code = L[i].trim();
    if (code === '0') on = L[i + 1].trim() === 'GEODATA';
    else if (on && (code === '303' || code === '301')) out += L[i + 1];
  }
  return out.replace(/\\U\+([0-9A-F]{4})/g, (m, h) => String.fromCharCode(parseInt(h, 16)));
};

try {
  console.log('== ' + await machine(page) + ' · ' + (await browser.version()));
  await page.evaluate(() => { const d = window.cadcraft.doc; d.change('t', () => { d.add({ type: 'line', layer: '0', x1: 500000, y1: 4400000, x2: 500100, y2: 4400050 }); d.setMeta({ units: 'meters' }); }); });

  console.log('== typed number first: the reference picture');
  await typeCmd('GEO'); await typeCmd('26915');
  ok((await geo())?.crs?.code === 26915, 'typed 26915: ' + JSON.stringify((await geo())?.crs?.name));
  await dialog();
  await page.check('[data-map-internet]');
  await page.locator('[data-map-kind]').selectOption('xyz');
  await page.fill('[data-map-url]', 'https://tile.example.org/{z}/{x}/{y}.png');
  await page.click('[data-map-add-xyz]');
  await page.click('[data-map-crs-clear]');
  ok((await geo()).crs === null, 'system cleared, layer kept');
  await close();
  await typeCmd('GEO'); await typeCmd('26915');
  tiles = [];
  const typedPic = await draw();
  const typedCrs = (await geo()).crs;
  ok(!(await geo()).src, 'the typed number carries no XML');
  await dialog(); await page.click('[data-map-crs-clear]'); await close();
  const blank = await draw();
  ok(!blank.equals(typedPic), 'the map is in the picture (it differs from the picture with no system)');

  console.log('== 1. paste XML whose alias is EPSG:26915 in the dialog');
  await dialog();
  ok(/XML or WKT/.test(await page.textContent('[data-map-crs-paste] label')), 'the box says XML or WKT');
  await page.fill('[data-map-crs-wkt]', XML);
  await page.click('[data-map-crs-wkt-go]');
  ok(/EPSG:26915/.test(await note()) && /Use this system/.test(await note()), 'read: ' + await note());
  await page.click('[data-map-crs-apply]');
  ok(/EPSG:26915/.test(await sysLine()), 'dialog line: ' + await sysLine());
  if (process.env.CC_GPU_REMOTE) await page.screenshot({ path: 'tmp/mw821-dialog-code.png' }); else await page.screenshot({ path: '/tmp/mw821-dialog-code.png' });
  await close();
  let g = await geo();
  ok(g.crs.code === 26915 && JSON.stringify(g.crs) === JSON.stringify(typedCrs) && g.src?.own && g.src.fields.csDef === oneLine(XML), 'same system record as typed, XML held (' + g.src?.fields?.csDef?.length + ' characters)');
  const xmlPic = await draw();
  ok(xmlPic.equals(typedPic), 'map tiles lie exactly as with the typed number (canvas pictures are identical)');
  fs.writeFileSync((process.env.CC_GPU_REMOTE ? 'tmp' : '/tmp') + '/mw821-map.png', xmlPic);

  console.log('== 2. save as DXF and DWG, reopen');
  for (const fmt of ['dwg', 'dxf2000', 'dxf']) {
    const f = await save(fmt);
    if (fmt === 'dxf2000') ok(dxfDef(f.bytes) === oneLine(XML), 'DXF GEODATA holds the pasted definition text (' + dxfDef(f.bytes).length + ' characters)');
    const p = await reopen(f);
    const b = await geo(p);
    ok(b?.crs?.code === 26915 && b.src?.own && b.src.fields.csDef === oneLine(XML), fmt + ': the same system and definition after reopening', JSON.stringify(b?.crs));
    await dialog(p);
    await p.waitForFunction(() => /EPSG:26915/.test(document.querySelector('[data-map-crs]')?.textContent || ''), null, { timeout: 15000 }).catch(() => {});
    ok(/EPSG:26915/.test(await sysLine(p)), fmt + ': the dialog shows it');
    await p.close();
  }

  console.log('== 1b. the same pasted at the command line');
  await dialog(); await page.click('[data-map-crs-clear]'); await close();
  await typeCmd('GEO');
  await page.click('[data-cmd-input]');
  await page.evaluate((text) => { const d = new DataTransfer(); d.setData('text/plain', text); document.querySelector('[data-cmd-input]').dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); }, XML);
  const typedLen = await page.evaluate(() => document.querySelector('[data-cmd-input]').value.length);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(400);
  g = await geo();
  ok(typedLen > 10000 && g.crs?.code === 26915 && g.src?.fields?.csDef === oneLine(XML), 'prompt paste: system set, line breaks became spaces (' + typedLen + ' characters)', String(g.src?.fields?.csDef?.length));
  ok(/kept in the drawing/.test(await hist()), 'and it says the XML is kept');

  console.log('== 5. refusals change nothing');
  const before = JSON.stringify(await geo());
  await dialog();
  for (const [label, bad, re] of [['broken', '<Dictionary><Alias></Dictionary>', /not well-formed/], ['DOCTYPE', '<!DOCTYPE a [<!ENTITY x SYSTEM "file:///etc/passwd">]><Dictionary>&x;</Dictionary>', /not well-formed/],
    ['over the cap', '<Dictionary>' + 'x'.repeat(60001) + '</Dictionary>', /longer than 60,000/], ['another kind', '<svg><rect/></svg>', /does not describe/]]) {
    await page.fill('[data-map-crs-wkt]', bad);
    await page.click('[data-map-crs-wkt-go]');
    ok(re.test(await note()) && /unchanged/.test(await note()) && JSON.stringify(await geo()) === before, label + ': ' + await note());
  }
  await page.setInputFiles('[data-map-crs-prj-file]', { name: 'huge.xml', mimeType: 'text/xml', buffer: Buffer.from('<Dictionary>' + 'x'.repeat(400000) + '</Dictionary>') });
  await page.waitForTimeout(300);
  ok(/longer than 60,000/.test(await note()) && JSON.stringify(await geo()) === before, 'a very large file is refused');
  await close();
  await typeCmd('GEO'); await typeCmd('<Dictionary><Alias></Dictionary>');
  ok(JSON.stringify(await geo()) === before && /not well-formed XML/.test(await hist()), 'command line: broken XML refused in words');

  console.log('== 3. XML with no EPSG number');
  await dialog();
  await page.fill('[data-map-crs-wkt]', NOCODE);
  await page.click('[data-map-crs-wkt-go]');
  ok(/Plant Grid Zürich 7/.test(await note()) && /cannot place/.test(await note()), 'name and message: ' + await note());
  ok(/Plant Grid Zürich 7/.test(await sysLine()) && /cannot place/.test(await sysLine()), 'dialog line: ' + await sysLine());
  await page.screenshot({ path: (process.env.CC_GPU_REMOTE ? 'tmp' : '/tmp') + '/mw821-dialog-nocode.png' });
  await close();
  g = await geo();
  ok(g.crs === null && g.src?.own && g.src.fields.csDef === oneLine(NOCODE) && g.layers.length === 1, 'kept in the drawing, no system, map layer still there');
  await typeCmd('UNDO');
  ok(JSON.stringify(await geo()) === before, 'Undo puts the earlier system back');
  await typeCmd('REDO');
  for (const fmt of ['dwg', 'dxf2000', 'dxf']) {
    const f = await save(fmt);
    if (fmt === 'dxf2000') ok(dxfDef(f.bytes) === oneLine(NOCODE), 'DXF GEODATA holds the text unchanged');
    const p = await reopen(f);
    const b = await geo(p);
    ok(b && b.crs === null && b.src?.own && b.src.fields.csDef === oneLine(NOCODE), fmt + ': definition kept after reopening', JSON.stringify(b)?.slice(0, 200));
    await dialog(p);
    ok(/Plant Grid Zürich 7/.test(await sysLine(p)), fmt + ': the dialog shows the name');
    await p.close();
  }

  console.log('== 4. Open definition file');
  await dialog();
  ok(/Open definition file/.test(await page.textContent('[data-map-crs-prj]')) && /\.xml,\.wkt/.test(await page.getAttribute('[data-map-crs-prj-file]', 'accept')), 'button and file types');
  await page.setInputFiles('[data-map-crs-prj-file]', { name: 'site.xml', mimeType: 'text/xml', buffer: Buffer.from(XML) });
  await page.waitForFunction(() => /EPSG:26915/.test(document.querySelector('[data-map-crs-wkt-note]')?.textContent || ''));
  await page.click('[data-map-crs-apply]');
  g = await geo();
  ok(g.crs.code === 26915 && g.src.fields.csDef === oneLine(XML), 'UTF-8 file: same as pasted');
  await page.click('[data-map-crs-clear]');
  await page.setInputFiles('[data-map-crs-prj-file]', { name: 'site16.xml', mimeType: 'text/xml', buffer: Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(NOCODE, 'utf16le')]) });
  await page.waitForFunction(() => /cannot place/.test(document.querySelector('[data-map-crs-wkt-note]')?.textContent || ''));
  ok((await geo()).src.fields.csDef === oneLine(NOCODE), 'UTF-16 file with no EPSG number: same as pasted');
  const wkt = 'PROJCS["NAD83 / UTM zone 15N",GEOGCS["NAD83",DATUM["North_American_Datum_1983",SPHEROID["GRS 1980",6378137,298.257222101]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],PARAMETER["latitude_of_origin",0],PARAMETER["central_meridian",-93],PARAMETER["scale_factor",0.9996],PARAMETER["false_easting",500000],PARAMETER["false_northing",0],UNIT["metre",1],AUTHORITY["EPSG","26915"]]';
  await page.setInputFiles('[data-map-crs-prj-file]', { name: 'site.wkt', mimeType: 'text/plain', buffer: Buffer.from(wkt) });
  await page.waitForFunction(() => /26915/.test(document.querySelector('[data-map-crs-wkt-note]')?.textContent || ''));
  ok(true, '.wkt file read: ' + await note());
  await close();
} catch (e) {
  fail++;
  console.log('  FAIL ' + (e.stack || e));
  await page.screenshot({ path: (process.env.CC_GPU_REMOTE ? 'tmp' : '/tmp') + '/mw821-fail.png' }).catch(() => {});
}
ok(problems.length === 0, 'no console errors', problems.slice(0, 4).join(' | '));
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
