#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-walkvideo.mjs — a rendered walkthrough video in BimCraft (0.8 WALK; session oltl-re_PART_3): a recorded walk gets a
 * "Render a video of this walk" button in Views; the shared Render video dialog draws it frame by frame along the walk, headless.
 * (Header of browser-render.mjs follows, which this was cut from.) Opens the generated IFC fixture (tools/bimcraft-test/ifc-fixture.mjs, georef 'site': Sydney), clicks
 * Render on the toolbar: the renderer loads only then; the dialog names the site's latitude; a draft picture at the view's
 * size has sky above and is not flat; a hidden storey leaves the picture; the section plane clips it; a see-through IFC
 * colour starts as Glass (AC20-FZK-Haus from testfiles/samples when present); Save PNG; every menu style reaches the
 * command; no console errors.    node tools/bimcraft-test/browser-render.mjs [--shots <dir>]
 * MW.70: doors in the video (a walk through a door of the sample house, Doors open by themselves on and off) and an unchanged still.
 * Run as root: a session minted for the shared test admin (tools/cadcraft-test/admin.php session bimmodel), as
 * browser-input.mjs does. SwiftShader draws on the CPU.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fixtureIfc } from './ifc-fixture.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : path.join(REPO, 'tmp/shots/walk-video');
fs.mkdirSync(SHOTS, { recursive: true });
const SAMPLE = '/var/www/CADCRAFT/testfiles/samples/AC20-FZK-Haus.ifc';

let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m + (d ? ' (' + d + ')' : '')); } else { fail++; console.log('  FAIL ' + m + (d ? ' — ' + d : '')); } };
const shot = (page, name) => page.screenshot({ path: path.join(SHOTS, name + '.png') });

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const adminPhp = path.join(REPO, 'tools/cadcraft-test/admin.php');
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'session', 'bimmodel'], { encoding: 'utf8' }));

const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
const problems = [];
// the opening receipt panel lies over the Walk bar: closed when it gets in the way of a click
const noReceipt = (p) => p.addInitScript(() => addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = '.bc-rcpt { display: none !important; }'; document.head.append(s); }));
const page = await ctx.newPage();
await noReceipt(page);
// BimCraft loads more than the browser's default 250 resource-timing entries before Render is clicked: keep them all, or the
// later entries (render-core.js, render-bim.js) are dropped and the checks below can't see them
await page.addInitScript(() => { try { performance.setResourceTimingBufferSize(10000); } catch { /* old browser */ } });
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const waitStatus = (re, timeout = 60000) => page.waitForFunction((s) => new RegExp(s).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout });

// ---- MW.70: doors in the video. A short walk (0.75 s = 19 frames) up to a swing door of the sample house, written into the file's own
// CadCraft_Views set, rendered with Doors open by themselves on and off; and a still picture against the render-bim.js of before.
const V = 'document.querySelector("[data-canvas]").viewer';
async function openHouse(p, bytes) {
  await p.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await p.evaluate(() => { try { localStorage.removeItem('bimcraft.render'); } catch { /* none */ } });
  await p.setInputFiles('[data-file]', { name: 'house.ifc', mimeType: 'application/x-step', buffer: bytes });
  await p.waitForFunction(() => /^Opened /.test(document.querySelector('[data-status]')?.textContent || ''), null, { timeout: 120000 });
}
/** The frames of the stored zip: [Buffer png]. */
function unzip(z) {
  const out = [];
  for (let i = 0; i + 30 < z.length && z.readUInt32LE(i) === 0x04034b50;) {
    const size = z.readUInt32LE(i + 18), from = i + 30 + z.readUInt16LE(i + 26) + z.readUInt16LE(i + 28);
    out.push(z.subarray(from, from + size));
    i = from + size;
  }
  return out;
}
/** How much of two pictures differs: the share of pixels more than 24 levels apart in a channel, in the whole picture and its middle ninth. */
const differ = (p, a, b) => p.evaluate(async ([a, b]) => {
  const px = async (s) => { const i = await createImageBitmap(await (await fetch('data:image/png;base64,' + s)).blob()); const c = new OffscreenCanvas(i.width, i.height), g = c.getContext('2d'); g.drawImage(i, 0, 0); return g.getImageData(0, 0, i.width, i.height); };
  const A = await px(a), B = await px(b), w = A.width, h = A.height;
  let all = 0, mid = 0, midN = 0, max = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const k = (y * w + x) * 4, d = Math.max(Math.abs(A.data[k] - B.data[k]), Math.abs(A.data[k + 1] - B.data[k + 1]), Math.abs(A.data[k + 2] - B.data[k + 2]));
    const m = x > w / 3 && x < 2 * w / 3 && y > h / 3 && y < 2 * h / 3;
    if (d > max) max = d;
    if (m) midN++;
    if (d > 24) { all++; if (m) mid++; }
  }
  return { w, h, all: all / (w * h), mid: mid / midN, max };
}, [a.toString('base64'), b.toString('base64')]);

async function renderFramesOf(p) {
  await p.click('[data-toolbar] [data-saved-views]').catch(() => {});
  // the panel draws after the click: wait for its button before deciding the panel is shut (a second click would close it)
  if (!(await p.waitForSelector('[data-walk-video="0"]', { timeout: 4000 }).catch(() => null))) await p.click('[data-toolbar] [data-saved-views]');
  await p.click('[data-walk-video="0"]');
  await p.waitForSelector('[data-video-dialog][open]');
  await p.selectOption('[data-video-size]', 'p480');
  await p.selectOption('[data-video-fps]', '24');
  await p.selectOption('[data-video-quality]', 'quick');
  await p.selectOption('[data-video-format]', 'png');
  const t0 = Date.now();
  await p.click('[data-video-go]');
  await p.waitForFunction(() => !document.querySelector('[data-video-save]').disabled, null, { timeout: 600000 });
  const [d] = await Promise.all([p.waitForEvent('download'), p.click('[data-video-save]')]);
  const frames = unzip(fs.readFileSync(await d.path()));
  await p.click('[data-video-close]');
  console.log('  info ' + frames.length + ' frames in ' + Math.round((Date.now() - t0) / 1000) + ' s');
  return frames;
}

async function doorsInVideo() {
  const txt = fs.readFileSync(SAMPLE, 'latin1');
  const p = await ctx.newPage();
  await noReceipt(p);
  p.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  p.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  // pass 1: find a single swing door as Walk measures it, and the walk's points in the file's coordinates
  await openHouse(p, Buffer.from(txt, 'latin1'));
  await p.click('[data-toolbar] [data-toggle="walk"]');
  await p.evaluate(`(() => { const v = ${V}, c = v.box.getCenter(v.camera.position.clone()); v.walkPick([c.x, v.box.min.y + 0.05, c.z]); })()`);
  await p.waitForFunction(`!!${V}.walk && !!${V}.walkDoors`, null, { timeout: 15000 });
  const found = await p.evaluate(`(async () => { const v = ${V}, w = v.walk, B = await import('/assets/apps/bimcraft/dev/bcf.js');
    const d = v.walkDoors.doors.filter((x) => /^SINGLE_SWING/.test(x.op) && x.y0 < 3.2).sort((a, b) => a.y0 - b.y0)[0], nx = d.uz, nz = -d.ux;
    const C = v.refC, at = (t, dist) => { w.pos.set(d.cx + nx * dist, d.y0 + 0.4 + w.o.height, d.cz + nz * dist); v.settle(); return [t, ...B.toIfcPoint(C, w.pos.toArray()), ...B.toIfcDir(C, [-nx, 0, -nz])]; };
    const pts = [at(0, 3.2), at(0.2, 1.1), at(0.75, 1.1)];
    return { key: d.key, pts: pts.map((r) => r.join(' ')).join('; ') }; })()`);
  // a still while Walk holds a door open has the same triangles as one with every door shut
  const tris = `(async () => { const R = await import('/assets/apps/bimcraft/dev/render-bim.js'); const sc = R.bimScene(${V}, {}, null);
    const n = sc.items.filter((i) => !i.lines).reduce((a, i) => a + Math.min(i.geometry.drawRange.count, i.geometry.index.count) / 3, 0); sc.dispose(); return n; })()`;
  const shutTris = await p.evaluate(tris);
  await p.evaluate(`(() => { const v = ${V}, d = v.walkDoors.doors.find((x) => x.key === ${found.key}); for (let i = 0; i < 20; i++) v.stepWalkDoors(0.05, { x: d.cx + d.uz, y: d.y0 + 1.6, z: d.cz - d.ux, fx: -d.uz, fz: d.ux }, true); })()`);
  const proxied = await p.evaluate(`${V}.vis.proxied.size`);
  const openTris = await p.evaluate(tris);
  ok(proxied >= 1 && openTris === shutTris, 'a picture taken while Walk holds a door open has every door in it', openTris + ' of ' + shutTris + ' triangles, ' + proxied + ' open');
  ok(await p.evaluate(`${V}.vis.proxied.size`) === proxied, 'and the view keeps its open door afterwards');
  await p.close();

  // pass 2: the same house with that walk saved in it
  const top = Math.max(...[...txt.matchAll(/^#(\d+)=/gm)].map((m) => +m[1]));
  const project = txt.match(/^#(\d+)=\s*IFCPROJECT\(/m)[1];
  const add = `#${top + 1}=IFCPROPERTYSINGLEVALUE('Walk: Door',$,IFCTEXT('${found.pts}'),$);\n#${top + 2}=IFCPROPERTYSET('3x1Ab0c0D1R8mVq9Zk1Lwlk',$,'CadCraft_Views',$,(#${top + 1}));\n#${top + 3}=IFCRELDEFINESBYPROPERTIES('2y2Bc1d1E2S9nWr0Al2Mwlk',$,$,$,(#${project}),#${top + 2});\n`;
  const house = Buffer.from(txt.replace(/ENDSEC;\s*END-ISO/, add + 'ENDSEC;\nEND-ISO'), 'latin1');
  const q = await ctx.newPage();
  await noReceipt(q);
  q.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  q.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await openHouse(q, house);
  const on = await renderFramesOf(q);
  await q.click('[data-toolbar] [data-saved-views]');
  await q.click('[data-toolbar] [data-toggle="walk"]');
  await q.click('[data-walk-doors]');
  ok(await q.$eval('[data-walk-doors]', (c) => !c.checked), 'Doors open by themselves unticked');
  await q.click('[data-toolbar] [data-toggle="walk"]');
  const off = await renderFramesOf(q);
  ok(on.length === 19 && off.length === 19, 'both videos have the walk\'s 19 frames', on.length + ' / ' + off.length);
  for (const [n, f] of [['on-first', on[0]], ['on-mid', on[9]], ['on-last', on[18]], ['off-last', off[18]]]) fs.writeFileSync(path.join(SHOTS, 'door-' + n + '.png'), f);
  const first = await differ(q, on[0], off[0]), mid = await differ(q, on[9], off[9]), last = await differ(q, on[18], off[18]);
  ok(first.all === 0, 'first frame, far from the door: the same with the tick on and off', JSON.stringify(first));
  ok(last.mid > 0.2, 'at the door the doorway is different: the leaf has turned open', JSON.stringify(last));
  ok(mid.all > 0.005 && (await differ(q, on[9], on[18])).all > 0.005, 'a frame in between shows the door part way', JSON.stringify(mid));
  const shut = await differ(q, off[6], off[18]);
  ok(shut.all < 0.002, 'tick off: standing at the door nothing moves', JSON.stringify(shut));
  ok(await q.evaluate(`${V}.vis.proxied.size === 0 && ${V}.vis.plain`), 'the view is as it was: nothing left out');
  await q.close();

  // a still picture, now and with the render-bim.js of before this change
  const old = execFileSync('git', ['-C', REPO, 'show', 'HEAD:public_html/assets/apps/bimcraft/dev/render-bim.js'], { encoding: 'utf8', maxBuffer: 1 << 24 });
  const still = async (before) => {
    const c2 = await browser.newContext({ viewport: { width: 1100, height: 760 }, acceptDownloads: true, serviceWorkers: 'block' });
    await c2.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
    let served = 0;
    if (before) await c2.route(/\/bimcraft\/dev\/render-bim\.js/, (r) => { served++; return r.fulfill({ contentType: 'text/javascript', body: old }); });
    const s = await c2.newPage();
    await noReceipt(s);
    await openHouse(s, house);
    await s.click('[data-toolbar] [data-render-open]');
    await s.waitForSelector('[data-render-dialog][open]');
    await s.selectOption('[data-render-quality]', 'draft');
    await s.click('[data-render-go]');
    await s.waitForFunction(() => { const b = document.querySelector('[data-render-save]'); return b && !b.disabled; }, null, { timeout: 600000 });
    const [d] = await Promise.all([s.waitForEvent('download'), s.click('[data-render-save]')]);
    const png = fs.readFileSync(await d.path());
    if (before) ok(served === 1, 'the earlier render-bim.js was the one used for the first still');
    fs.writeFileSync(path.join(SHOTS, 'still-' + (before ? 'before' : 'after') + '.png'), png);
    const r = { png, s, c2 };
    return r;
  };
  const a = await still(true), b = await still(false);
  const same = await differ(b.s, a.png, b.png);
  ok(same.all === 0, 'a still render is the same picture before and after this change', JSON.stringify(same));
  await a.c2.close(); await b.c2.close();
}

try {
  await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.evaluate(() => { try { localStorage.removeItem('bimcraft.render'); } catch { /* none */ } });
  await page.setInputFiles('[data-file]', { name: 'walk-fixture.ifc', mimeType: 'application/x-step', buffer: Buffer.from(fixtureIfc({ georef: 'site' })) });
  await waitStatus(/^Opened /, 90000);

  // 0.8 RE.1 / RE.2 / RE.6 in BimCraft: the Render dialog has an Engine choice, the file engines are listed, and the hand-off saves a real USD / glTF
  await page.click('[data-toolbar] [data-render-open]');
  await page.waitForSelector('[data-render-dialog][open]');
  await page.waitForFunction(() => { const s = document.querySelector('[data-render-engine]'); return s && s.options.length > 2; }, null, { timeout: 30000 });
  const engines = await page.$$eval('[data-render-engine] option', (o) => o.map((x) => x.value + ':' + (x.disabled ? 'off' : 'on')));
  ok(engines[0].startsWith('fast') && engines[1].startsWith('pt'), 'Engine: Fast and Path tracer come first', engines.join(' '));
  ok(engines.some((e) => /usd/i.test(e)) && engines.some((e) => /gl/i.test(e)), 'Engine: the USD file and glTF file engines are listed', engines.join(' '));
  const gl = engines.find((e) => /gl/i.test(e)).split(':')[0];
  await page.selectOption('[data-render-engine]', gl);
  const [fdl] = await Promise.all([page.waitForEvent('download', { timeout: 120000 }), page.click('[data-render-go]')]);
  const gbytes = fs.readFileSync(await fdl.path());
  ok(fdl.suggestedFilename().endsWith('.glb') && gbytes.subarray(0, 4).toString() === 'glTF', 'the glTF file engine saves a real .glb of the BimCraft scene', fdl.suggestedFilename() + ' ' + gbytes.length + ' bytes');
  const usdId = engines.find((e) => /usd/i.test(e)).split(':')[0];
  await page.selectOption('[data-render-engine]', usdId);
  const [udl] = await Promise.all([page.waitForEvent('download', { timeout: 120000 }), page.click('[data-render-go]')]);
  const ubytes = fs.readFileSync(await udl.path());
  ok(/\.usd[cz]$/.test(udl.suggestedFilename()) && (ubytes.subarray(0, 8).toString() === 'PXR-USDC' || (ubytes[0] === 0x50 && ubytes[1] === 0x4b)), 'the USD file engine saves a real .usdc / .usdz of the BimCraft scene', udl.suggestedFilename() + ' ' + ubytes.length + ' bytes');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('[data-render-dialog][open]'), null, { timeout: 10000 }).catch(() => {});
  await page.click('[data-toolbar] [data-saved-views]');
  await page.waitForSelector('[data-views-panel]');
  ok(await page.$$eval('[data-walk-video]', (b) => b.length) === 0, 'no walk yet: no video button');
  await page.click('[data-toolbar] [data-toggle="walk"]');
  await page.evaluate(() => { const v = document.querySelector('[data-canvas]').viewer, c = v.box.getCenter(v.camera.position.clone()); v.walkPick([c.x, v.box.min.y + 0.05, c.z]); });
  await page.waitForFunction(() => !!document.querySelector('[data-canvas]').viewer.walk, null, { timeout: 10000 });
  await page.click('[data-walk-record]');
  await waitStatus(/^Recording the walk/);
  await page.focus('[data-canvas]').catch(() => {});
  await page.keyboard.down('w'); await page.waitForTimeout(1500); await page.keyboard.up('w');
  await page.click('[data-walk-record]');
  await waitStatus(/^Saved Walk 1 \(\d+ s\)\./);
  await page.click('[data-toolbar] [data-toggle="walk"]');
  ok(await page.$$eval('[data-walk-video]', (b) => b.length) === 1, 'the saved walk has a Render video button');
  await page.click('[data-walk-video="0"]');
  await page.waitForSelector('[data-video-dialog][open]');
  ok(/Render video/.test(await page.textContent('#cc-video-h')), 'the shared Render video dialog opens');
  const est = await page.textContent('[data-video-estimate]');
  ok(/frame/i.test(est), 'the estimate counts frames along the walk', est);
  await page.selectOption('[data-video-size]', 'p480');
  await page.selectOption('[data-video-fps]', '24');
  await page.selectOption('[data-video-quality]', 'quick');
  await page.selectOption('[data-video-format]', 'png');
  // the frames: a still of each moment along the walk — the camera must really move between the first and the last frame
  await page.click('[data-video-go]');
  await page.waitForFunction(() => /^(Done|Stopped|Could not|Nothing|Rendered)/i.test(document.querySelector('[data-video-status]')?.textContent || '') || !document.querySelector('[data-video-save]').disabled, null, { timeout: 600000 });
  const status = await page.textContent('[data-video-status]');
  ok(!/^Could not|^Nothing/.test(status), 'the video renders', status);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-video-save]')]);
  const name = dl.suggestedFilename();
  ok(/walk-fixture Walk 1 frames\.zip$/.test(name), 'Save gives the frames zip named after the file and the walk', name);
  const zip = fs.readFileSync(await dl.path());
  ok(zip.length > 2000 && zip[0] === 0x50 && zip[1] === 0x4b, 'the zip holds pictures', zip.length + ' bytes');
  // frame count in the stored zip's central directory
  let n = 0; for (let i = 0; i + 4 < zip.length; i++) if (zip.readUInt32LE(i) === 0x02014b50) n++;
  ok(n >= 2, 'more than one frame', String(n));
  const crcs = []; for (let i = 0; i + 20 < zip.length; i++) if (zip.readUInt32LE(i) === 0x02014b50) crcs.push(zip.readUInt32LE(i + 16));
  ok(new Set(crcs).size >= Math.min(n, 3) && crcs[0] !== crcs[crcs.length - 1], 'the camera moves: the first and last frames differ', new Set(crcs).size + ' different pictures');
  await shot(page, 'walk-video');
  await page.click('[data-video-close]');
  if (fs.existsSync(SAMPLE)) await doorsInVideo();
  else console.log('  skip doors in the video: no ' + SAMPLE);
  const real = problems.filter((m) => !/status of 429/.test(m));   // the test machine shares one address with other sessions' runs (Throttle)
  ok(!real.length, 'no console errors', real.join(' | '));
} finally {
  await browser.close();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
