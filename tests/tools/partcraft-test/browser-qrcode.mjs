#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-qrcode.mjs — MW.648 (QR code on a part) on the lab page (/lab/partcraft, the mesh kernel).
 * A 40 × 40 × 3 plate: click the top, Features > More > QR code on a face; type the link; 25 mm raised 0.6 (square size in the panel, volume);
 * 8 mm refused in words; Cut; another text; Undo; Save, reload, open: kept; the top view's squares read back from the screenshot against the
 * encoder; a curved face refused.
 *   tools/gpu-remote/run.sh --session mw648 --lab --with public_html/assets/apps/partcraft/dev -- tools/partcraft-test/browser-qrcode.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const { launch, labCookie, BASE, machine } = await import('../gpu-remote/browser.mjs');
const OUT = path.join(REPO, 'tmp/mw648/shots'); fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-autofocus', 'off'); localStorage.removeItem('partcraft.exactKernel'); } catch { /* no storage */ } });
const page = await ctx.newPage();
const problems = [];
const refused = [];   // responses the server throttled (429): listed apart, they are not the app's own errors
page.on('response', (r) => { if (r.status() === 429) refused.push(new URL(r.url()).pathname); });
page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const load = async () => {
  await page.goto(BASE + '/lab/partcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 90000 });
  await page.evaluate(() => window.partcraft.built());
};
const settle = async () => { await page.evaluate(() => window.partcraft.built()); await page.waitForTimeout(400); await page.evaluate(() => window.partcraft.built()); };
const pc = (fn, a) => page.evaluate(fn, a);
const shot = (n) => page.screenshot({ path: path.join(OUT, n + '.png') });
const closeRecover = async () => { await page.waitForTimeout(700); await pc(() => document.querySelector('dialog[data-autosave-dialog]')?.close()); };
await load(); await closeRecover();

const openPart = (kind, props) => pc(async ({ kind, props }) => { const P = await import('/assets/apps/partcraft/dev/part.js'); const part = P.newPart('Plate'); P.addFeature(part, 'shape', { kind, ...props }); window.partcraft.openText(P.toJSON(part), 'Plate.partcraft.json'); }, { kind, props });
const volume = () => pc(() => window.partcraft.regen.stats.volume);
const code = () => pc(() => { const f = window.partcraft.part.features.find((x) => x.type === 'qrcode'); if (!f) return null; const r = window.partcraft.regen.results.get(f.id); return { f: JSON.parse(JSON.stringify(f)), status: r?.status, message: r?.message || '', qr: r?.info?.qr ? { version: r.info.qr.version, square: r.info.qr.square, volume: r.info.qr.volume } : null }; });
const panel = () => pc(() => { const p = document.querySelector('[data-props]'), n = p?.querySelector('[data-qr-square]'); return { text: p?.textContent || '', square: n?.dataset.qrSquare || '', version: n?.dataset.qrVersion || '' }; });
const statusText = () => pc(() => document.body.innerText);
/** Click the screen point of a world point. */
const clickAt = async (p) => {
  const at = await pc((p) => { const v = window.partcraft.view, T = window.partcraft.host.THREE, rect = v.canvas.getBoundingClientRect(), q = new T.Vector3(...p).project(v.camera); return { x: rect.left + (q.x + 1) / 2 * rect.width, y: rect.top + (1 - q.y) / 2 * rect.height }; }, p);
  await page.mouse.click(at.x, at.y); await page.waitForTimeout(300);
};
const cmd = async () => { await page.locator('.pc-tools [data-features-menu] summary').waitFor({ state: 'visible', timeout: 15000 }).catch(async (e) => { await shot('menu-missing'); console.log('throttled (429): ' + refused.join(' ')); throw e; }); await page.click('.pc-tools [data-features-menu] summary'); await page.click('.pc-tools [data-cmd="qrcode"]'); await settle(); };
const bbox = () => pc(() => { const p = window.partcraft.regen.mesh.positions, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < p.length; i += 3) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[i + k]); hi[k] = Math.max(hi[k], p[i + k]); } return { lo, hi }; });
const view = async (n) => { await pc((n) => { window.partcraft.view.view(n); window.partcraft.view.fit(); }, n); await page.waitForTimeout(900); };
const setNum = async (id, k, v) => { const i = page.locator(`[data-props] input[data-param-key="${id}.${k}"]`).first(); await i.fill(String(v)); await i.press('Enter'); await settle(); };
const setText = async (v) => { const i = page.locator('[data-props] input[data-qr-text]'); await i.fill(v); await i.press('Enter'); await settle(); };
const setSelect = async (option, v) => { await page.locator('[data-props] select', { has: page.locator(`option[value="${option}"]`) }).first().selectOption(v); await settle(); };

await openPart('box', { length: 40, width: 40, height: 3 }); await settle();
const bb = await bbox(), top = bb.hi[1];
ok(Math.abs((await volume()) - 4800) < 0.01, 'plate 40 x 40 x 3');
await view('iso');
await shot('0-clicked-before'); await clickAt([0, top, 0]); await cmd();
let c = await code();
ok(!!c && c.status === 'ok', 'QR code added from the menu on the clicked face: ' + (c ? c.status + ' ' + c.message : 'none'));
const id = c.f.id;
// the click lands near the middle: the code is centred where it was clicked
ok(Math.hypot(...c.f.at) < 1, 'placed where the face was clicked: ' + c.f.at.join(', '));
await setText('https://getcadcraft.com');
c = await code();
let p = await panel();
ok(c.status === 'ok' && c.f.text === 'https://getcadcraft.com' && c.f.size === 25 && c.f.depth === 0.6 && c.f.op === 'add', 'link typed: ' + c.message);
ok(p.square === '1' && p.version === '2', `panel reads the square size: ${p.square} mm, version ${p.version}`);
ok(/Each square is 1 mm \(25 squares a side, version 2\)/.test(p.text), 'panel words');
const raised = (await volume()) - 4800;
ok(Math.abs(raised - c.qr.volume) < 0.05 && raised > 100, `raised: ${raised.toFixed(2)} mm3 added (reported ${c.qr.volume.toFixed(2)})`);
ok(Math.abs((await bbox()).hi[1] - (top + 0.6)) < 1e-4, 'the squares stand 0.6 up');
await shot('1-raised-iso');

// top view: read the squares back from the picture
await view('top');
const sample = async () => {
  const pts = await pc(async () => {
    const E = await import('/assets/apps/partcraft/dev/qr-encode.js');
    const f = window.partcraft.part.features.find((x) => x.type === 'qrcode'), q = E.encodeQr(f.text, { ecc: f.ecc }), m = f.size / q.size, h = f.size / 2;
    const v = window.partcraft.view, T = window.partcraft.host.THREE, rect = v.canvas.getBoundingClientRect();
    const y = window.partcraft.regen.mesh.positions.reduce((a, x, i) => (i % 3 === 1 ? Math.max(a, x) : a), -1e9);
    const out = [];
    for (let row = 0; row < q.size; row++) for (let col = 0; col < q.size; col++) {
      // on the top plane of a y-up part, "right" is +x and "up" is -z
      const w = new T.Vector3(f.at[0] - h + (col + 0.5) * m, y, -(f.at[1] + h - (row + 0.5) * m)).project(v.camera);
      out.push({ x: rect.left + (w.x + 1) / 2 * rect.width, y: rect.top + (1 - w.y) / 2 * rect.height, dark: q.modules[row * q.size + col] });
    }
    return out;
  });
  const png = (await page.screenshot()).toString('base64');
  return pc(async ({ png, pts }) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + png; await img.decode();
    const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height; const g = cv.getContext('2d'); g.drawImage(img, 0, 0);
    let wrong = 0, maxDark = 0, minLight = 255;
    for (const p of pts) { const d = g.getImageData(Math.round(p.x), Math.round(p.y), 1, 1).data, l = (d[0] + d[1] + d[2]) / 3; if (p.dark) maxDark = Math.max(maxDark, l); else minLight = Math.min(minLight, l); if ((l < 80) !== !!p.dark) wrong++; }
    return { n: pts.length, wrong, maxDark, minLight };
  }, { png, pts });
};
let s = await sample();
ok(s.n === 625 && s.wrong === 0, `top view: ${s.n - s.wrong} of ${s.n} squares read right (darkest light ${s.minLight.toFixed(0)}, lightest dark ${s.maxDark.toFixed(0)})`);
await shot('2-raised-top');
const rect = await pc(() => { const r = window.partcraft.view.canvas.getBoundingClientRect(); return { x: r.left, y: r.top, width: r.width, height: r.height }; });
await page.screenshot({ path: path.join(OUT, 'qr-top.png'), clip: rect });

await view('iso');
await setNum(id, 'size', 8);
c = await code(); p = await panel();
ok(c.status === 'error' && /squares would be 0\.32 mm/.test(c.message) && /least is 0\.8 mm/.test(c.message), '8 mm refused: ' + c.message);
ok(Math.abs((await volume()) - 4800) < 0.01, 'the refused code leaves the plate as it was');
ok((await statusText()).includes('too small to print'), 'the refusal is shown on the page');
await shot('3-refused');
await setNum(id, 'size', 25);

await setSelect('cut', 'cut');
c = await code();
const cut = 4800 - (await volume());
ok(c.status === 'ok' && c.f.op === 'cut' && Math.abs(cut - raised) < 0.1, `cut 0.6: ${cut.toFixed(2)} mm3 taken out ${c.message}`);
ok(Math.abs((await bbox()).hi[1] - top) < 1e-4, 'nothing stands above the plate');
await setText('SN-000123');
const cut2 = 4800 - (await volume());
ok(Math.abs(cut2 - cut) > 1, `another text, another code: ${cut2.toFixed(2)} mm3`);
await view('top'); s = await sample();
ok(s.wrong === 0, `cut code read from the top view: ${s.wrong} wrong of ${s.n}`);
await shot('4-cut-top');
await view('iso');
await page.click('.pc-tools [data-cmd="undo"]').catch(async () => { await page.locator('body').click({ position: { x: 5, y: 5 } }); await page.keyboard.press('Control+z'); });
await settle();
c = await code();
ok(c.f.text === 'https://getcadcraft.com' && Math.abs(4800 - (await volume()) - cut) < 0.01, 'Undo: the link is back');

// save, reload the page, open
const saved = await pc(async () => (await import('/assets/apps/partcraft/dev/part.js')).toJSON(window.partcraft.part));
const version = JSON.parse(saved).version;
await load(); await closeRecover();
await pc((t) => window.partcraft.openText(t, 'Plate.partcraft.json'), saved); await settle();
const c2 = await code();
ok(c2.status === 'ok' && c2.f.text === c.f.text && c2.f.op === 'cut' && c2.f.size === 25 && c2.f.depth === 0.6 && Math.abs(4800 - (await volume()) - cut) < 0.01, `saved (file version ${version}), reloaded, opened: kept`);

// a serial number from a property of the part, in braces
await page.locator('[data-pprops-edit]').scrollIntoViewIfNeeded().catch(() => {});
await pc(async () => { const P = await import('/assets/apps/partcraft/dev/part.js'), PP = await import('/assets/apps/partcraft/dev/part-props.js'); const part = P.readPart(JSON.parse(P.toJSON(window.partcraft.part))); PP.addField(part, { name: 'Serial' }); PP.setValue(part, part.props.fields[0].id, '000123'); window.partcraft.openText(P.toJSON(part), 'Plate.partcraft.json'); });
await settle();
const qid = (await code()).f.id;
await pc((n) => [...document.querySelectorAll('[data-tree-id], [data-id]')].find((x) => (x.dataset.treeId || x.dataset.id) === n)?.click(), qid);
if (!(await page.locator('[data-props] input[data-qr-text]').count())) await page.getByText('QRCode1', { exact: true }).first().click();
await settle();
await setText('SN-{Serial}');
let c3 = await code();
const reads = () => pc(() => document.querySelector('[data-props] [data-qr-reads]')?.dataset.qrReads || '');
ok(c3.status === 'ok' && (await reads()) === 'SN-000123', `a property in braces: the panel reads "${await reads()}" ${c3.message}`);
const v1 = await volume();
await view('top'); await shot('6-serial-top');
await view('iso');
// change the property in the Properties of the part: the code follows
await pc(() => window.partcraft.view.canvas.focus());
await page.keyboard.press('Escape'); await settle();
const serial = page.locator('[data-pprops] input').first();
await serial.waitFor({ state: 'visible', timeout: 15000 });
await serial.fill('000999'); await serial.press('Enter'); await settle();
const v2 = await volume();
ok(Math.abs(v2 - v1) > 0.5, `a changed property rebuilds the code: ${v1.toFixed(2)} -> ${v2.toFixed(2)} mm3`);
await view('top'); await shot('7-serial-changed-top');
await view('iso');

// a curved face
await openPart('cylinder', { diameter: 30, height: 40 }); await settle();
await view('front');
const cb = await bbox();
await clickAt([0, (cb.lo[1] + cb.hi[1]) / 2, cb.hi[2]]); await cmd();
ok((await code()) === null && (await statusText()).includes('This face is curved'), 'a curved face is refused in words, nothing added');
await shot('5-curved');

ok(!problems.length, 'no page errors: ' + problems.slice(0, 4).join(' | '));
console.log('throttled (429): ' + refused.length + (refused.length ? ': ' + [...new Set(refused)].join(' ') : ''));
ok(!refused.some((u) => /qr|partcraft\.js|part\.js|kernel\.js|en\.json/.test(u)), 'no file of this feature was throttled');
console.log('machine: ' + await machine(await browser.newPage()));
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
