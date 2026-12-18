#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// time-limit: 300
/**
 * browser-pointcloud.mjs: MW.974, point clouds at /lab/modelcraft. A made-up scanned room (floor 4 x 3 m every 20 mm with 2 mm noise, two walls) as LAS and E57:
 * import offers the add-on, the cloud shows, a rectangle drawn with snaps lies on the floor, the tape reads the 5 m diagonal, the section box cuts, save and reopen bring the link back.
 *   tools/gpu-remote/run.sh --session mw974 --lab --with public_html/assets/apps/bimcraft/dev/scan-export.js -- tools/modelcraft-test/browser-pointcloud.mjs
 * The add-on is not in the build's addons/index.json, so the test adds it to the list the page is served.
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

const OUT = path.join(process.cwd(), 'tmp/shots/mw974');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) pass++; else fail++; console.log((c ? '  ok   ' : '  FAIL ') + m + (d ? '  [' + d + ']' : '')); };
const errors = [];
const LAZ = path.join(process.cwd(), 'tmp/mw974/room.laz');   // a 4 x 3 m floor every 50 mm, written with laspy (optional)

// the scan (file coordinates, metres): floor, a wall at x = 0 and one at y = 3
let seed = 7; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647 - 0.5;
const pts = [];
for (let i = 0; i <= 200; i++) for (let j = 0; j <= 150; j++) pts.push([i * 0.02, j * 0.02, rnd() * 0.004]);
for (let j = 0; j <= 150; j += 1) for (let k = 1; k <= 60; k++) pts.push([0, j * 0.02, k * 0.02]);
for (let i = 1; i <= 200; i += 1) for (let k = 1; k <= 60; k++) pts.push([i * 0.02, 3, k * 0.02]);

function las(points) {
  const n = points.length, hdr = Buffer.alloc(227), buf = Buffer.alloc(n * 20), mn = [0, 0, -0.002], mx = [4, 3, 1.2];
  hdr.write('LASF', 0, 'latin1'); hdr[24] = 1; hdr[25] = 2; hdr.writeUInt16LE(227, 94); hdr.writeUInt32LE(227, 96); hdr[104] = 0; hdr.writeUInt16LE(20, 105); hdr.writeUInt32LE(n, 107);
  [0.001, 0.001, 0.001, 0, 0, 0].forEach((v, k) => hdr.writeDoubleLE(v, 131 + 8 * k));
  [mx[0], mn[0], mx[1], mn[1], mx[2], mn[2]].forEach((v, k) => hdr.writeDoubleLE(v, 179 + 8 * k));
  points.forEach((p, i) => { for (let k = 0; k < 3; k++) buf.writeInt32LE(Math.round(p[k] * 1000), i * 20 + 4 * k); });
  return Buffer.concat([hdr, buf]);
}

const browser = await launch({ webgl: true });
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US', serviceWorkers: 'block', acceptDownloads: true });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch {} });
  await ctx.route(/\/assets\/apps\/modelcraft\/dev\/addons\/index\.json/, async (route) => {
    const res = await route.fetch(), j = await res.json();
    if (!j.addons.includes('pointcloud')) j.addons.push('pointcloud');
    await route.fulfill({ response: res, body: JSON.stringify(j) });
  });
  let page;
  const open = async () => {
    page = await ctx.newPage();
    const limited = (m) => /status of 429/.test(m.text());
    page.on('console', (m) => { if (m.type() === 'error' && !limited(m) && !/WebGL|GPU stall|GL_|favicon/i.test(m.text())) errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(BASE + '/lab/modelcraft?space=model', { waitUntil: 'load' });
    await page.waitForFunction(() => window.modelcraft?.model && window.ccInput?.current() && window.ccAddons?.list?.().some((a) => a.id === 'pointcloud'), null, { timeout: 90000 });
    while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(200); }
    await page.evaluate(() => { window.ccInput.setStyle('modelcraft'); if (window.ccImportUnits) window.ccImportUnits.resolve = async () => ({ unit: 'm' }); });
    await page.selectOption('[data-units]', 'm');
  };
  await open();
  console.log(await machine(page));
  const ev = (fn, a) => page.evaluate(fn, a);
  const frame = () => ev(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 120)))));
  const shot = (n) => page.screenshot({ path: path.join(OUT, n + '.png') });
  const settled = async () => { await page.waitForFunction(() => { const x = window.ccPointCloud; if (!x?.cloud) return false; const s = x.view.stats(); return s.drawn > 0 && s.loading === 0; }, null, { timeout: 90000 }); await frame(); };
  const importFile = (name, buffer) => page.setInputFiles('[data-file-import]', { name, mimeType: 'application/octet-stream', buffer });
  const state = () => ev(() => window.ccAddons.list().find((a) => a.id === 'pointcloud')?.state);
  /** The screen place of a file point, after looking straight-ish down on the floor. */
  const look = async () => { await ev(() => { const x = window.ccPointCloud, c = x.cloud, T = x.placement().T, m = window.modelcraft; const at = (p) => p.map((v, k) => v - c.origin[k] + T[k]); m.cam.fit({ min: at([0, 0, 0]), max: at([4, 3, 0]) }, [0.15, -0.45, 1]); m.view.invalidate(); }); await frame(); await settled(); };
  const screen = (p, off = [0, 0]) => ev(([p, off]) => { const x = window.ccPointCloud, c = x.cloud, T = x.placement().T, m = window.modelcraft; const w = p.map((v, k) => v - c.origin[k] + T[k]), s = m.cam.project(w), r = m.ui.over.getBoundingClientRect(); return { x: r.left + s[0] + off[0], y: r.top + s[1] + off[1] }; }, [p, off]);
  const clickAt = async (p, off) => { const s = await screen(p, off); await page.mouse.move(s.x, s.y, { steps: 3 }); await page.waitForTimeout(80); await page.mouse.down(); await page.mouse.up(); await frame(); };
  const msg = () => ev(() => window.modelcraft.ui.msg.textContent);
  const inFile = () => ev(() => { const x = window.ccPointCloud, c = x.cloud, T = x.placement().T, m = window.modelcraft.model; const def = m.context([]).def; return [...def.verts.values()].map((v) => v.map((q, k) => q - T[k] + c.origin[k])); });
  const tapeDiagonal = async (label) => {
    await ev(() => window.modelcraft.tools.set('tape'));
    await clickAt([0, 0, 0], [0.4, -0.4]);
    const end = (k) => ev((k) => { const x = window.ccPointCloud, co = x.cloud.origin, T = x.placement().T, p = window.modelcraft.tools.tool[k]; return p && p.map((v, i) => (v - T[i] + co[i]).toFixed(4)).join(' '); }, k);
    console.log('    tape first end (file m): ' + await end('p0'));
    const s2 = await screen([4, 3, 0], [-0.4, 0.4]); await page.mouse.move(s2.x, s2.y, { steps: 3 }); await page.waitForTimeout(100);
    console.log('    tape second end (file m): ' + await end('q'));
    await clickAt([4, 3, 0], [-0.4, 0.4]);
    const said = await msg(), n = Number((/([\d.]+)\s*m\b/.exec(said) || [])[1]);
    ok(Math.abs(n - 5) < 0.03, label + ': the tape reads the 5 m diagonal of the scanned floor', said);
    await ev(() => window.modelcraft.tools.set('select'));
  };

  ok(await state() === 'off', 'the add-on is listed and starts off', await state());
  await importFile('room.las', las(pts));
  await page.waitForSelector('dialog.mc-dialog[open] [data-key="go"]', { timeout: 20000 });
  ok(/point cloud scan/.test(await page.textContent('dialog.mc-dialog[open]')), 'importing a LAS with the add-on off offers to switch it on');
  await page.click('dialog.mc-dialog[open] [data-key="go"]');
  await settled();
  const c = await ev(() => ({ n: window.ccPointCloud.cloud.count, how: window.ccPointCloud.placement().how, s: window.ccPointCloud.view.stats() }));
  ok(await state() === 'active' && c.n === pts.length, 'LAS: every point in the cloud', JSON.stringify([c.n, pts.length]));
  ok(c.s.drawn > 10000, 'LAS: the cloud is drawn', c.s.drawn + ' points drawn');
  await look(); await shot('01-las');

  // the first-model guide card, when it shows, covers part of the view a person would close it from
  const closeGuide = () => ev(() => document.querySelector('[data-guide-close]')?.click());
  // a rectangle drawn on the floor with snaps
  await closeGuide();
  await ev(() => window.modelcraft.tools.set('rect'));
  await clickAt([0.5, 0.5, 0], [2, 1]); await clickAt([3.0, 2.2, 0], [-2, -1]);
  const verts = await inFile();
  const off = verts.map((v) => Math.min(...pts.map((p) => Math.hypot(v[0] - p[0], v[1] - p[1], v[2] - p[2]))));
  ok(verts.length === 4, 'a rectangle was drawn', String(verts.length));
  ok(verts.length === 4 && Math.max(...off) <= 0.02, 'its corners lie within the point spacing (20 mm) of real points', off.map((d) => (d * 1000).toFixed(1) + ' mm').join(', '));
  ok(verts.length === 4 && Math.max(...verts.map((v) => v[2])) - Math.min(...verts.map((v) => v[2])) < 1e-6, 'and it is level');
  await shot('02-rectangle');
  await tapeDiagonal('LAS');
  await shot('03-tape');

  // the section box cuts the cloud, and cut points are not snapped to
  const pixels = () => ev(() => { const g = window.modelcraft.view.gl, k = document.createElement('canvas'); k.width = 200; k.height = 125; const q = k.getContext('2d'); q.drawImage(g, 0, 0, 200, 125); return Array.from(q.getImageData(0, 0, 200, 125).data); });
  const before = await pixels();
  await ev(() => { const x = window.ccPointCloud, co = x.cloud.origin, T = x.placement().T, m = window.modelcraft; const at = (p) => p.map((v, k) => v - co[k] + T[k]); m.model.setSectionBox({ on: true, turn: 0, min: at([-0.5, -0.5, -0.5]), max: at([2, 3.5, 2]) }); m.view.invalidate(); });
  await frame(); await frame();
  const after = await pixels();
  let diff = 0; for (let i = 0; i < before.length; i += 4) if (Math.abs(before[i] - after[i]) + Math.abs(before[i + 1] - after[i + 1]) + Math.abs(before[i + 2] - after[i + 2]) > 30) diff++;
  ok(diff > 800, 'the section box cuts the cloud from the picture', diff + ' of 25000 sampled pixels changed');
  await shot('04-section-box');
  await ev(() => window.modelcraft.tools.set('tape'));
  const hid = await screen([3.5, 1.5, 0]);
  await page.mouse.move(hid.x, hid.y, { steps: 3 }); await page.waitForTimeout(150);
  const tipHidden = await ev(() => window.modelcraft.host.snapExtra({ x: window.modelcraft.cam.w / 2, y: 0 }, { kind: 'ground', p: [0, 0, 0] }, {}) && (() => { const m = window.modelcraft, x = window.ccPointCloud, co = x.cloud.origin, T = x.placement().T; const s = m.cam.project([3.5 - co[0] + T[0], 1.5 - co[1] + T[1], -co[2] + T[2]]); return m.host.snapExtra({ x: s[0], y: s[1] }, { kind: 'ground', p: [0, 0, 0] }, {}).kind; })());
  ok(tipHidden === 'ground', 'a point the section box cut away is not snapped to', String(tipHidden));
  await ev(() => { const m = window.modelcraft; m.tools.set('select'); m.model.setSectionBox(null); m.view.invalidate(); });

  // save and reopen
  const saved = await ev(() => window.modelcraft.file());
  const link = saved.addons?.pointcloud?.link;
  ok(link && link.file === 'room.las' && link.T.length === 3, 'the model file keeps the link to the scan and its place', JSON.stringify(link));
  const was = await ev(() => ({ id: window.ccPointCloud.cloud.id, T: window.ccPointCloud.placement().T }));
  await page.close(); await open();
  await page.setInputFiles('[data-file-open]', { name: 'room.modelcraft', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(saved)) });
  await page.waitForFunction(() => !!window.ccPointCloud?.cloud, null, { timeout: 60000 }).catch(() => {});
  const back = await ev(() => window.ccPointCloud?.cloud && ({ id: window.ccPointCloud.cloud.id, T: window.ccPointCloud.placement().T, how: window.ccPointCloud.placement().how }));
  ok(back && back.id === was.id && back.T.every((v, k) => Math.abs(v - was.T[k]) < 1e-9), 'reopened: the cloud link is back, in the same place', JSON.stringify([was, back]));
  if (back) { await look(); await shot('05-reopened'); }

  // keep the scan in the model file: after reopening the file is not in hand, so it is asked for; then a browser without the cloud rebuilds it
  const chooser = page.waitForEvent('filechooser', { timeout: 20000 });
  await page.locator('[data-pcx-keep]').evaluate((i) => { let d = i.closest('details'); while (d) { d.open = true; d = d.parentElement.closest('details'); } });
  if (!(await page.isVisible('[data-pcx-keep]'))) await page.locator('.shell-addon-section-tog, [role="tab"], summary', { hasText: 'Point clouds' }).first().click({ timeout: 3000 }).catch(() => {});
  await page.click('[data-pcx-keep]');
  await (await chooser).setFiles({ name: 'room.las', mimeType: 'application/octet-stream', buffer: las(pts) });
  await page.waitForFunction(() => window.modelcraft.file().addons?.pointcloud?.scan, null, { timeout: 30000 }).catch(() => {});
  const withScan = await ev(() => window.modelcraft.file());
  const held = withScan.addons?.pointcloud?.scan;
  ok(held && held.name === 'room.las' && held.data.length < 8e6 && await page.isChecked('[data-pcx-keep]'), 'Keep the scan: the file is in the model file, compressed', held && held.data.length + ' characters for a ' + las(pts).length + ' byte scan');
  await shot('05b-keep');
  await ev(async () => { const x = window.ccPointCloud, id = x.cloud.id, st = x.getStore(); await x.setCloud(null); for (const k of await st.list('cct/' + id + '/')) await st.delete(k); });
  await page.close(); await open();
  await page.setInputFiles('[data-file-open]', { name: 'room.modelcraft', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(withScan)) });
  await page.waitForFunction(() => !!window.ccPointCloud?.cloud, null, { timeout: 90000 }).catch(() => {});
  const rebuilt = await ev(() => window.ccPointCloud?.cloud && ({ id: window.ccPointCloud.cloud.id, n: window.ccPointCloud.cloud.count, T: window.ccPointCloud.placement().T }));
  ok(rebuilt && rebuilt.id === was.id && rebuilt.n === pts.length && rebuilt.T.every((v, k) => Math.abs(v - was.T[k]) < 1e-9), 'with the cloud gone from this browser, the model file rebuilds it in the same place', JSON.stringify(rebuilt));
  await settled();
  await ev(() => document.querySelector('[data-pcx-keep]').click()); await frame();
  ok(await ev(() => !window.modelcraft.file().addons.pointcloud.scan && !!window.modelcraft.file().addons.pointcloud.link), 'turned off, the scan leaves the model file and the link stays');

  // E57 (written in the page with BimCraft's E57 writer)
  const e57 = await ev(async (points) => {
    const { writeE57 } = await import('/assets/apps/bimcraft/dev/scan-export.js');
    const pos = new Float32Array(points.length * 3); points.forEach((p, i) => pos.set(p, i * 3));
    const out = writeE57([{ name: 'room', cloud: { n: points.length, pos, origin: [0, 0, 0] }, M: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] }]);
    return Array.from(new Uint8Array(await out.blob.arrayBuffer()));
  }, pts);
  await ev(() => window.modelcraft.model.change('clear', () => { const d = window.modelcraft.model.context([]).def; d.faces.clear(); d.edges.clear(); d.verts.clear(); }));
  await importFile('room.e57', Buffer.from(e57));
  await page.waitForFunction(() => window.ccPointCloud?.cloud?.meta?.name === 'room.e57', null, { timeout: 90000 }).catch(() => {});
  await settled();
  const n2 = await ev(() => window.ccPointCloud.cloud.count);
  ok(n2 === pts.length, 'E57: opened through File > Import with every point', String(n2));
  await look(); await tapeDiagonal('E57'); await shot('06-e57');
  // Place the scan: scaled by 2 about its middle and moved 1 m along X, the same two points are 10 m apart; hidden, nothing snaps; the place is saved
  const type = (k, v) => ev(([k, v]) => { const i = document.querySelector('[data-pcx-' + k + ']'); if (i.type === 'checkbox') i.checked = v; else i.value = v; i.dispatchEvent(new Event('change', { bubbles: true })); }, [k, v]);
  const placed = (p) => ev((p) => { const x = window.ccPointCloud, c = x.cloud, T = x.placement().T; const w = p.map((v, k) => v - c.origin[k] + T[k]), mid = [0, 1, 2].map((k) => (c.bounds.min[k] + c.bounds.max[k]) / 2 - c.origin[k] + T[k]); return w.map((v, k) => mid[k] + 2 * (v - mid[k]) + (k === 0 ? 1 : 0)); }, p);
  await type('scale', '2'); await type('x', '1');
  const A = await placed([0, 0, 0]), B = await placed([4, 3, 0]);
  await ev(([A, B]) => { const m = window.modelcraft; m.cam.fit({ min: A, max: B }, [0.15, -0.45, 1]); m.view.invalidate(); }, [A, B]); await frame(); await settled();
  const worldClick = async (w, off) => { const s = await ev(([w, off]) => { const m = window.modelcraft, q = m.cam.project(w), r = m.ui.over.getBoundingClientRect(); return { x: r.left + q[0] + off[0], y: r.top + q[1] + off[1] }; }, [w, off]); await page.mouse.move(s.x, s.y, { steps: 3 }); await page.waitForTimeout(100); await page.mouse.down(); await page.mouse.up(); await frame(); };
  await ev(() => window.modelcraft.tools.set('tape'));
  await worldClick(A, [0.4, -0.4]); await worldClick(B, [-0.4, 0.4]);
  ok(/\b10(\.0+)?\s*m\b/.test(await msg()), 'Place the scan: scaled by 2 and moved, the tape reads 10 m between the same two points', await msg());
  await ev(() => window.modelcraft.tools.set('select'));
  await shot('06b-placed');
  const kept = await ev(() => window.modelcraft.file().addons.pointcloud.link.place);
  ok(kept.scale === 2 && kept.x === 1 && kept.hidden === false, 'the place is kept in the model file', JSON.stringify(kept));
  await type('show', false); await frame();
  const hiddenKind = await ev((A) => { const m = window.modelcraft, q = m.cam.project(A); return m.host.snapExtra({ x: q[0], y: q[1] }, { kind: 'ground', p: [0, 0, 0] }, {}).kind; }, A);
  ok(hiddenKind === 'ground', 'a hidden scan is not snapped to', hiddenKind);
  await ev(() => document.querySelector('[data-pcx-reset]').click()); await frame();
  ok(await ev(() => window.modelcraft.file().addons.pointcloud.link.place.scale === 1), 'Reset place puts it back');
  // LAZ, XYZ and a point-only PLY through File > Import
  const small = pts.filter((_, i) => i % 7 === 0);
  const more = [
    ...(fs.existsSync(LAZ) ? [['room.laz', fs.readFileSync(LAZ), 81 * 61]] : []),
    ['room.xyz', Buffer.from(small.map((p) => p.map((v) => v.toFixed(4)).join(' ')).join('\n') + '\n'), small.length],
    ['room.ply', Buffer.from('ply\nformat ascii 1.0\nelement vertex ' + small.length + '\nproperty float x\nproperty float y\nproperty float z\nend_header\n' + small.map((p) => p.map((v) => v.toFixed(4)).join(' ')).join('\n') + '\n'), small.length],
  ];
  for (const [name, buffer, n] of more) {
    await importFile(name, buffer);
    await page.waitForFunction((name) => window.ccPointCloud?.cloud?.meta?.name === name, name, { timeout: 60000 }).catch(() => {});
    const got = await ev(() => ({ name: window.ccPointCloud.cloud.meta.name, n: window.ccPointCloud.cloud.count, msg: window.modelcraft.ui.msg.textContent }));
    ok(got.name === name && got.n === n, name + ': opened with every point', JSON.stringify([got, n]));
  }
  // drag and drop, and File > Open, hand the file over differently from File > Import
  const xyz = Buffer.from(small.map((p) => p.map((v) => v.toFixed(4)).join(' ')).join('\n') + '\n').toString('base64');
  const plyText = 'ply\nformat ascii 1.0\nelement vertex ' + small.length + '\nproperty float x\nproperty float y\nproperty float z\nend_header\n' + small.map((p) => p.map((v) => v.toFixed(4)).join(' ')).join('\n') + '\n';
  for (const [name, b64] of [['drop.las', las(small).toString('base64')], ['drop.xyz', xyz], ['drop.ply', Buffer.from(plyText).toString('base64')]]) {
    await ev(([name, b64]) => { const d = new DataTransfer(); d.items.add(new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], name)); window.modelcraft.ui.over.dispatchEvent(new DragEvent('drop', { dataTransfer: d, bubbles: true, cancelable: true })); }, [name, b64]);
    await page.waitForFunction((name) => window.ccPointCloud?.cloud?.meta?.name === name, name, { timeout: 60000 }).catch(() => {});
    const got = await ev(() => ({ name: window.ccPointCloud.cloud.meta.name, n: window.ccPointCloud.cloud.count, msg: window.modelcraft.ui.msg.textContent }));
    ok(got.name === name && got.n === small.length, name + ': dropped on the view, opened with every point', JSON.stringify(got));
  }
  await page.setInputFiles('[data-file-open]', { name: 'open.las', mimeType: 'application/octet-stream', buffer: las(small) });
  await page.waitForFunction(() => window.ccPointCloud?.cloud?.meta?.name === 'open.las', null, { timeout: 60000 }).catch(() => {});
  ok(await ev(() => window.ccPointCloud.cloud.meta.name === 'open.las'), 'a scan chosen under File > Open opens as a cloud', await ev(() => window.ccPointCloud.cloud.meta.name));
  await settled();
  // the add-on's own panel and its box tool
  const panel = await ev(() => { const p = document.querySelector('[data-pc-panel]'); return p && { note: p.querySelector('[data-pcx-note]')?.textContent || '', accept: p.querySelector('[data-pc-file]')?.accept || '', clean: !!p.querySelector('[data-pc-sec="clean"]') }; });
  ok(panel && /ModelCraft/.test(panel.note) && panel.accept.includes('.e57') && panel.clean, 'the Point clouds panel is in the page with its ModelCraft note and Clean tools', JSON.stringify(panel && panel.accept));
  if (panel && !(await page.isVisible('[data-pc-panel]'))) await page.locator('.shell-addon-section-tog, [role="tab"], summary', { hasText: 'Point clouds' }).first().click({ timeout: 3000 }).catch(() => {});
  ok(await page.isVisible('[data-pc-panel]'), 'and it can be opened');
  if (await page.isVisible('[data-pc-panel]')) {
    await page.locator('[data-pc-sec="clean"]').evaluate((e) => { e.open = true; e.scrollIntoView(); });
    await ev(() => document.querySelector('[data-pc-tool="box"]').click());
    await page.waitForSelector('[data-pc-overlay="box"]', { timeout: 8000 });
    const ob = await page.locator('[data-pc-overlay="box"]').boundingBox();
    await page.mouse.move(ob.x + ob.width * 0.35, ob.y + ob.height * 0.35); await page.mouse.down(); await page.mouse.move(ob.x + ob.width * 0.65, ob.y + ob.height * 0.65, { steps: 6 }); await page.mouse.up();
    await page.waitForFunction(() => /[1-9]/.test(document.querySelector('[data-pc-count]')?.textContent || ''), null, { timeout: 20000 }).catch(() => {});
    const count = await ev(() => document.querySelector('[data-pc-count]')?.textContent || '');
    ok(/[1-9]/.test(count), 'the add-on box tool counts the points under a box drawn on the view', count);
    await shot('07-box-tool');
  }
  // without the add-on in the list at all: the Library is offered
  await ctx.unroute(/\/assets\/apps\/modelcraft\/dev\/addons\/index\.json/);
  await page.close(); page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(BASE + '/lab/modelcraft?space=model', { waitUntil: 'load' });
  await page.waitForFunction(() => window.modelcraft?.model && window.ccInput?.current(), null, { timeout: 90000 });
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(200); }
  await importFile('room.las', las(pts.slice(0, 100)));
  await page.waitForSelector('dialog.mc-dialog[open] [data-key="go"]', { timeout: 20000 });
  const offer = await page.textContent('dialog.mc-dialog[open]');
  ok(/not added here/.test(offer), 'with the add-on not there, its Library page is offered', offer);
  await page.click('dialog.mc-dialog[open] [data-key="cancel"]');
  ok(/was not opened/.test(await msg()), 'Cancel says the scan was not opened', await msg());
  ok(errors.length === 0, 'no console errors', errors.slice(0, 5).join(' | '));
} catch (e) {
  fail++; console.log('  FAIL ' + (e.stack || e.message));
  console.log('  errors: ' + errors.slice(0, 8).join(' | '));
} finally {
  await browser.close();
}
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
