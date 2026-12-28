/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-map-under.mjs — "Map under the model" (roadmap MW.534) in the lab, with real clicks. The tile server is this test itself
 * (page.route on a .invalid host): no real service is ever asked. Its tiles are drawn from each pixel's true latitude and
 * longitude — red north of the square's middle and blue south of it, a white line on the middle meridian, black on the middle
 * parallel, magenta lines 200 m east and 200 m north — so the picture in the view can be checked for north and for size.
 *   flock /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw534 --lab --timeout 900 -- tools/modelcraft-test/browser-map-under.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, machine, BASE, remote } from '../gpu-remote/browser.mjs';

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../tmp/map-under');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };

// ---------------------------------------------------------------- the tile stub
const LAT = 48.137, LON = 11.575, HOST = 'tiles.cc-test.invalid', URLT = `https://${HOST}/{z}/{x}/{y}.png`, CREDIT = 'Test tiles by the check';
const phi = LAT * Math.PI / 180;
const M_LAT = 111132.954 - 559.822 * Math.cos(2 * phi) + 1.175 * Math.cos(4 * phi);   // metres per degree at LAT (series, not the app's formula)
const M_LON = 111412.84 * Math.cos(phi) - 93.5 * Math.cos(3 * phi);
const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => { const len = Buffer.alloc(4), sum = Buffer.alloc(4), body = Buffer.concat([Buffer.from(type), data]); len.writeUInt32BE(data.length); sum.writeUInt32BE(crc(body)); return Buffer.concat([len, body, sum]); };
const cache = new Map();
function tile(z, x, y) {
  const key = z + '/' + x + '/' + y;
  if (cache.has(key)) return cache.get(key);
  const world = 256 * 2 ** z, raw = Buffer.alloc(256 * (1 + 256 * 3));
  const lons = Array.from({ length: 256 }, (_, i) => ((x * 256 + i + 0.5) / world) * 360 - 180);
  for (let j = 0; j < 256; j++) {
    const n = Math.PI * (1 - 2 * (y * 256 + j + 0.5) / world), lat = Math.atan(Math.sinh(n)) * 180 / Math.PI, north = (lat - LAT) * M_LAT;
    let o = j * (1 + 256 * 3) + 1;
    for (let i = 0; i < 256; i++) {
      const east = (lons[i] - LON) * M_LON;
      let c = north > 0 ? [200, 60, 50] : [50, 80, 200];
      if (Math.abs(east - 200) < 3 || Math.abs(north - 200) < 3) c = [230, 0, 230];
      if (Math.abs(east) < 3) c = [255, 255, 255];
      else if (Math.abs(north) < 3) c = [0, 0, 0];
      else if (i < 2 || j < 2) c = [120, 120, 120];
      raw[o++] = c[0]; raw[o++] = c[1]; raw[o++] = c[2];
    }
  }
  const head = Buffer.alloc(13); head.writeUInt32BE(256, 0); head.writeUInt32BE(256, 4); head[8] = 8; head[9] = 2;
  const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw, { level: 3 })), chunk('IEND', Buffer.alloc(0))]);
  cache.set(key, png);
  return png;
}

// ---------------------------------------------------------------- the page
const browser = await launch({ webgl: true });
const problems = [];
let rateLimited = 0, asked = 0, blocked = false;
async function newPage() {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addCookies(labCookie());
  await ctx.route(`https://${HOST}/**`, async (route) => {
    asked++;
    if (blocked) return route.abort('internetdisconnected');
    const m = new URL(route.request().url()).pathname.match(/^\/(\d+)\/(\d+)\/(\d+)\.png$/);
    if (!m) return route.fulfill({ status: 404, body: 'no' });
    return route.fulfill({ status: 200, contentType: 'image/png', headers: { 'Access-Control-Allow-Origin': '*' }, body: tile(+m[1], +m[2], +m[3]) });
  });
  const page = await ctx.newPage();
  page.asked = [];
  page.on('request', (r) => page.asked.push(r.url()));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const text = m.text() + ' ' + (m.location()?.url || '');
    if (/\b429\b/.test(text)) { rateLimited++; return; }
    if (blocked && (text.includes(HOST) || /ERR_INTERNET_DISCONNECTED/.test(text))) return;   // the tiles the test itself refuses
    problems.push('console: ' + text);
  });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/modelcraft?space=paper', { waitUntil: 'load', timeout: 90000 });
  await page.waitForFunction(() => window.modelcraft?.model, null, { timeout: 90000 });
  await page.waitForTimeout(800);
  ok(!page.asked.some((u) => /\/modelcraft\/dev\/(map-under|map-under-mc|basemap|basemap-xml)\.js/.test(u)), 'a start does not load the map code (the add-on location sums are a small module of their own)');
  return { ctx, page };
}
const openCommand = async (page) => {
  // the real menu when its button is in a closed <details>, else the button the command clicks
  const btn = page.locator('[data-act="map-under"]').first();
  const summary = btn.locator('xpath=ancestor::details[1]/summary');
  if (await summary.count() && await summary.first().isVisible()) { await summary.first().click(); }
  if (await btn.isVisible()) await btn.click();
  else { console.log('  note: the menu button is not visible in this layout; clicked through the command\'s own selector'); await page.evaluate(() => document.querySelector('[data-act="map-under"]').click()); }
  await page.waitForSelector('[data-mapunder-dialog][open]', { timeout: 30000 });
};
const state = (page) => page.evaluate(() => window.modelcraft.mapUnder?.state() || null);
const shown = (page) => page.waitForFunction(() => { const s = window.modelcraft.mapUnder?.state(); return s && s.meshes === 1; }, null, { timeout: 90000 });
async function fillAndPlace(page, { side = '500', keep = false, lat = String(LAT), lon = String(LON) } = {}) {
  await page.fill('[data-mu-lat]', lat); await page.fill('[data-mu-lon]', lon);
  await page.fill('[data-mu-url]', URLT); await page.fill('[data-mu-credit]', CREDIT);
  await page.fill('[data-mu-side]', side);
  await page.setChecked('[data-mu-keep]', keep);
  await page.click('[data-mu-place]');
  await page.waitForFunction(() => !document.querySelector('[data-mapunder-dialog]'), null, { timeout: 120000 });
}
const topView = (page) => page.evaluate(() => { document.querySelector('.mc-tools [data-view="top"]').click(); const p = document.querySelector('.mc-tools [data-persp]'); if (p?.getAttribute('aria-checked') === 'true') p.click(); });
/** Colours of a picture of the view (view.png, what Export image saves) at world points, plus a look at its bottom-left corner. */
const picture = (page, points) => page.evaluate(async (points) => {
  const mc = window.modelcraft, blob = await mc.view.png(1), img = await createImageBitmap(blob);
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
  const k = img.width / mc.view.over.clientWidth;
  const at = points.map(([x, y]) => { const s = mc.cam.project([x, y, 0]); return s ? [...g.getImageData(Math.round(s[0] * k), Math.round(s[1] * k), 1, 1).data].slice(0, 3) : null; });
  const box = g.getImageData(0, img.height - Math.round(22 * k), Math.round(160 * k), Math.round(18 * k)).data;
  let lo = 0, hi = 0;
  for (let i = 0; i < box.length; i += 4) { const l = box[i] + box[i + 1] + box[i + 2]; if (l < 250) lo++; if (l > 600) hi++; }
  const url = await new Promise((done) => { const r = new FileReader(); r.onload = () => done(r.result); r.readAsDataURL(blob); });
  return { at, ink: lo, paper: hi, url };
}, points);
const save = (name, dataUrl) => fs.writeFileSync(path.join(OUT, name), Buffer.from(dataUrl.split(',')[1], 'base64'));
const near = (c, want) => !!c && c.every((v, i) => Math.abs(v - want[i]) < 70);
const drop = (page, text) => page.evaluate((text) => { const dt = new DataTransfer(); dt.items.add(new File([text], 'mapped.modelcraft', { type: 'application/json' })); window.modelcraft.ui.stage.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true })); }, text);
const opened = (page) => page.waitForFunction(() => [...window.modelcraft.model.defs.values()].some((d) => d.starter?.startsWith('map-under-')), null, { timeout: 60000 });

try {
  // ---- 1. a 500 m square: size, north, credit, one Undo
  let { ctx, page } = await newPage();
  console.log('  ' + await machine(page));
  await openCommand(page);
  ok(await page.inputValue('[data-mu-lat]') === '' && await page.inputValue('[data-mu-side]') === '500', 'a new model: no place filled in, side 500 by default');
  await page.fill('[data-mu-lat]', String(LAT)); await page.fill('[data-mu-lon]', String(LON));
  const size = await page.textContent('[data-mu-size]');
  ok(/\d+ × \d+ pixels/.test(size) && asked === 0, 'the dialog says the picture size before anything is asked: ' + size.trim());
  await page.screenshot({ path: path.join(OUT, '0-dialog.png') });
  await page.click('[data-mu-place]');
  ok(/Tile|URL|address|https/i.test(await page.textContent('[data-mu-err]')), 'no tile address: said in the dialog, nothing placed: ' + (await page.textContent('[data-mu-err]')).trim());
  const undo0 = await page.evaluate(() => window.modelcraft.model.undoStack.length);
  await fillAndPlace(page);
  await shown(page);
  let s = await state(page);
  ok(s.meshes === 1 && s.credit === CREDIT && asked > 4, `the map is drawn (${asked} tiles asked, picture ${s.squares[0].px} px), credit "${s.credit}"`);
  ok(await page.evaluate(() => window.modelcraft.model.undoStack.length) === undo0 + 1, 'placing it is one undo step');
  const bb = await page.evaluate(() => window.modelcraft.model.bbox());
  ok(Math.abs(bb.max[0] - bb.min[0] - 500) < 1e-6 && Math.abs(bb.max[1] - bb.min[1] - 500) < 1e-6, `the square measures ${(bb.max[0] - bb.min[0]).toFixed(3)} × ${(bb.max[1] - bb.min[1]).toFixed(3)} m`);
  await topView(page);
  await page.evaluate(() => document.querySelector('[data-act="extents"]')?.click());
  await page.waitForTimeout(700);
  // the Tape tool between two corners of the square
  const corners = await page.evaluate(() => { const mc = window.modelcraft, r = mc.view.over.getBoundingClientRect(); return [[-250, 250, 0], [250, 250, 0]].map((p) => { const q = mc.cam.project(p); return [r.left + q[0], r.top + q[1]]; }); });
  await page.keyboard.press('t');
  await page.mouse.move(corners[0][0], corners[0][1]); await page.mouse.down(); await page.mouse.up();
  await page.mouse.move(corners[1][0], corners[1][1], { steps: 4 });
  await page.waitForTimeout(400);
  const tape = await page.evaluate(() => ({ vcb: document.querySelector('[data-vcb]').value, units: window.modelcraft.model.units, label: document.querySelector('[data-vcb-label]').textContent }));
  // 500 m = 1640' 5 1/16" (the browser's locale decides the unit)
  ok(/^1640' 5( 1\/16)?"$|^500(\.0+)? ?m$|^500000(\.0+)? ?mm$/.test(String(tape.vcb).replace(/,/g, '').trim()), `the Tape tool from corner to corner reads ${tape.vcb} (${tape.units}) for 500 m`);
  await page.keyboard.press('Escape'); await page.keyboard.press('Space');
  await page.mouse.move(5, 5);
  let pic = await picture(page, [[60, 100], [60, -100], [-60, 100], [1.5, 120], [120, -1.5], [200, 100], [100, 200], [186, 100]]);
  save('1-square-top.png', pic.url);
  ok(near(pic.at[0], [200, 60, 50]) && near(pic.at[2], [200, 60, 50]) && near(pic.at[1], [50, 80, 200]), 'north is north: the northern half of the picture is up the green axis ' + JSON.stringify(pic.at.slice(0, 3)));
  ok(near(pic.at[3], [255, 255, 255]) && near(pic.at[4], [0, 0, 0]), 'the middle meridian runs along the model\'s north, the parallel along its east ' + JSON.stringify(pic.at.slice(3, 5)));
  ok(near(pic.at[5], [230, 0, 230]) && near(pic.at[6], [230, 0, 230]) && !near(pic.at[7], [230, 0, 230]), 'the lines 200 m east and 200 m north are at 200 m in the model ' + JSON.stringify(pic.at.slice(5)));
  ok(pic.ink > 40 && pic.paper > 400, `the picture of the view carries the credit line in its corner (${pic.ink} ink pixels)`);
  await page.screenshot({ path: path.join(OUT, '1-window.png') });
  // hide and Undo
  await page.evaluate(() => { const m = window.modelcraft.model; m.change('hide', () => { for (const i of m.root.insts.values()) i.hidden = true; }); window.modelcraft.view.invalidate(); });
  await page.waitForTimeout(300);
  s = await state(page);
  ok(s.meshes === 0 && s.credit === '', 'hiding the square hides the picture and the credit');
  await page.keyboard.press('Control+z');
  await shown(page);
  ok(true, 'Undo of the hide shows it again');
  await openCommand(page);
  ok(await page.inputValue('[data-mu-url]') === URLT && await page.inputValue('[data-mu-side]') === '500', 'choosing the command again shows what is there');
  await fillAndPlace(page, { side: '1000' });
  await shown(page);
  const two = await page.evaluate(() => ({ n: [...window.modelcraft.model.defs.values()].filter((d) => d.starter?.startsWith('map-under-')).length, w: (() => { const b = window.modelcraft.model.bbox(); return b.max[0] - b.min[0]; })() }));
  ok(two.n === 1 && Math.abs(two.w - 1000) < 1e-6, 'the second placement replaces the first (1000 m)');
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(500);
  const back = await page.evaluate(() => { const b = window.modelcraft.model.bbox(); return b.max[0] - b.min[0]; });
  ok(Math.abs(back - 500) < 1e-6 && (await state(page)).meshes === 1, 'one Undo brings the 500 m map back, picture and all');
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(500);
  ok(await page.evaluate(() => !window.modelcraft.model.bbox()) && (await state(page)).meshes === 0, 'another Undo takes the map away');
  await page.keyboard.press('Control+y');
  await shown(page);
  const fileNoKeep = await page.evaluate(() => JSON.stringify(window.modelcraft.file()));
  const nk = JSON.parse(fileNoKeep).mapUnder;
  ok(nk?.maps.length === 1 && nk.maps[0].keep === false && nk.maps[0].picture === '' && nk.maps[0].url === URLT && nk.maps[0].side === 500, 'without Keep the file holds the address and the square, no picture');

  // ---- 2. keep in the file
  await openCommand(page);
  await page.setChecked('[data-mu-keep]', true);
  ok(/Keeping it adds about [\d.]+ (KB|MB)/.test(await page.textContent('[data-mu-size]')), 'the size a kept picture adds is said before');
  await fillAndPlace(page, { keep: true });
  await shown(page);
  const fileKeep = await page.evaluate(() => JSON.stringify(window.modelcraft.file()));
  const kp = JSON.parse(fileKeep).mapUnder.maps[0];
  ok(kp.keep === true && kp.picture.startsWith('data:image/jpeg;base64,'), `with Keep the picture is in the file (${(kp.picture.length / 1024).toFixed(0)} KB)`);
  await ctx.close();

  // ---- 3. reopen with the tile host blocked
  blocked = true; asked = 0;
  ({ ctx, page } = await newPage());
  await drop(page, fileKeep); await opened(page); await shown(page);
  s = await state(page);
  ok(s.meshes === 1 && s.credit === CREDIT && asked === 0 && !s.squares[0].note, 'kept: the map shows with the host blocked, nothing asked, credit shown');
  await topView(page);
  await page.evaluate(() => document.querySelector('[data-act="extents"]')?.click());
  await page.waitForTimeout(700);
  pic = await picture(page, [[60, 100], [60, -100]]);
  save('2-kept-reopened.png', pic.url);
  ok(near(pic.at[0], [200, 60, 50]) && near(pic.at[1], [50, 80, 200]), 'the kept picture is the right one, north up');
  await ctx.close();

  // without keep, on a computer that has used the host: fetched on open, fails, plain square with a note
  ({ ctx, page } = await newPage());
  await ctx.addInitScript((host) => { try { localStorage.setItem('cc-mc-mapunder', JSON.stringify({ url: '', credit: '', hosts: [host] })); } catch { /* none */ } }, HOST);
  await page.reload({ waitUntil: 'load' }); await page.waitForFunction(() => window.modelcraft?.model, null, { timeout: 90000 }); await page.waitForTimeout(800);
  asked = 0;
  await drop(page, fileNoKeep); await opened(page);
  await page.waitForFunction(() => window.modelcraft.mapUnder?.state().squares[0]?.status === 'off', null, { timeout: 90000 });
  s = await state(page);
  ok(asked > 0 && s.meshes === 0 && s.credit === '' && /not loaded/.test(s.squares[0].note), 'not kept and offline: a plain square and the note "' + s.squares[0].note + '"');
  ok(await page.isVisible('[data-mapunder-note]') && await page.evaluate(() => Math.abs(window.modelcraft.model.bbox().max[0] - 250) < 1e-6), 'the note is on screen over the view and the square is there');
  await page.screenshot({ path: path.join(OUT, '3-offline-note.png') });
  blocked = false;
  await page.click('[data-mapunder-load]');
  await shown(page);
  ok((await state(page)).credit === CREDIT && !(await page.isVisible('[data-mapunder-note]')), 'back online, Load the map shows it and the note leaves');
  await ctx.close();

  // without keep, a computer that never used the host: nothing is asked until the button
  ({ ctx, page } = await newPage());
  asked = 0;
  await drop(page, fileNoKeep); await opened(page);
  await page.waitForSelector('[data-mapunder-load]', { timeout: 30000 });
  ok(asked === 0 && (await state(page)).squares[0].status === 'ask', 'a file from elsewhere asks no server by itself: ' + (await page.textContent('[data-mapunder-note] span')));
  await page.click('[data-mapunder-load]');
  await shown(page);
  ok(asked > 0, 'Load the map fetches it');
  await ctx.close();

  // ---- 4. the place filled in from a site file
  ({ ctx, page } = await newPage());
  const sq = (lon, lat, d) => [[lon, lat], [lon + d, lat], [lon + d, lat + d], [lon, lat + d], [lon, lat]];
  const site = await page.evaluate(async ({ a, p, LAT, LON }) => {
    const base = [...document.scripts].map((s) => s.src).find((u) => /modelcraft\.js/.test(u)); const C = await import(new URL('site-context.js', base).href);
    return JSON.stringify(C.buildContext({ origin: { lat: LAT, lon: LON }, radius: 150, attribution: ['made up for the test'], items: [{ kind: 'building', rings: [a], height: 12, name: 'A' }, { kind: 'parcel', rings: [p], name: 'APN 1' }] }));
  }, { a: sq(LON + 0.0003, LAT + 0.0003, 0.0004), p: sq(LON, LAT, 0.0015), LAT, LON });
  await page.evaluate((text) => { const dt = new DataTransfer(); dt.items.add(new File([text], 'x.ccsite.json', { type: 'application/json' })); window.modelcraft.ui.stage.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true })); }, site);
  await page.waitForSelector('[data-sitectx-dialog][open]', { timeout: 30000 });
  await page.click('[data-sitectx-add]');
  await openCommand(page);
  ok(Number(await page.inputValue('[data-mu-lat]')) === LAT && Number(await page.inputValue('[data-mu-lon]')) === LON, 'the place is filled in from the site file');
  await page.fill('[data-mu-url]', URLT); await page.fill('[data-mu-credit]', CREDIT); await page.click('[data-mu-place]');
  await page.waitForFunction(() => !document.querySelector('[data-mapunder-dialog]'), null, { timeout: 120000 });
  await shown(page);
  await topView(page);
  await page.evaluate(() => document.querySelector('[data-act="extents"]')?.click());
  await page.waitForTimeout(700);
  // the site's point is the model's origin: the white and black lines of the tiles cross there (sampled just beside the model's axes)
  pic = await picture(page, [[1.5, -100], [-100, -1.5]]);
  save('4-site.png', pic.url);
  ok(await page.evaluate(() => [...window.modelcraft.model.defs.values()].some((d) => d.starter?.startsWith('map-under-')) && window.modelcraft.model.root.insts.size >= 3), 'the site\'s outlines and the map are both there');
  ok(near(pic.at[0], [255, 255, 255]) && near(pic.at[1], [0, 0, 0]), 'the site\'s point sits on the matching point of the map ' + JSON.stringify(pic.at));
  await page.screenshot({ path: path.join(OUT, '4-site-window.png') });
  await ctx.close();
  ok(problems.length === 0, 'no console errors' + (problems.length ? ': ' + problems.slice(0, 4).join(' | ') : ''));
} catch (e) { fail++; console.log('  FAIL ' + e.message); if (problems.length) console.log(problems.slice(0, 6).join('\n')); }
finally { await browser.close(); }
console.log(`  429 rate-limit console lines set aside: ${rateLimited}`);
console.log(`\n${pass} passed, ${fail} failed (${remote ? 'workstation' : 'here'})`);
process.exit(fail ? 1 : 0);
