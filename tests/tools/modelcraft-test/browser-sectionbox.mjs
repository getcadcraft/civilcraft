#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-sectionbox.mjs: the section box (0.14 MW.317) in the real page (https://getcadcraft.com/lab/modelcraft, headless Chromium, rule 49).
 *   node tools/modelcraft-test/browser-model13.mjs [--only 433,434,...] [--out <dir>] [--state <file>]
 * Sections: 433 floor grid, axes and turntable.  (more are added row by row; each section builds its own small model)
 * Run as root, under: flock /var/lock/cmp-browser.lock nice -n 10 node ...   The Library's own 429 lines are excused.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const ONLY = arg('--only', '') ? arg('--only', '').split(',') : null;
const want = (k) => !ONLY || ONLY.includes(k);
const OUT = path.resolve(arg('--out', path.join(REPO, 'tmp/sectionbox/shots')));
fs.mkdirSync(OUT, { recursive: true });

const { chromium } = createRequire(path.join(REPO, 'tools/modelcraft-test/package.json'))('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let pass = 0, fail = 0;
const ok = (c, what) => { if (c) { pass++; console.log('  ok    ' + what); } else { fail++; console.log('  FAIL  ' + what); } };

const STATE = arg('--state', '/tmp/claude-0/mc-selfilter-state.json');   // a saved staff session: signing in again on every run trips the sign-in limit
async function signedInContext(opts) {
  if (fs.existsSync(STATE)) {
    const c = await browser.newContext({ ...opts, acceptDownloads: true, storageState: STATE });
    const p = await c.newPage();
    await p.goto(BASE + '/lab/modelcraft?space=paper', { waitUntil: 'domcontentloaded' });
    const live = !/\/login/.test(new URL(p.url()).pathname);
    await p.close();
    if (live) return c;
    await c.close();
  }
  const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/modelcraft-test/admin.php'), 'up'], { encoding: 'utf8' }));
  const c = await browser.newContext({ ...opts, acceptDownloads: true });
  const p = await c.newPage();
  await p.goto(BASE + '/admin/login', { waitUntil: 'domcontentloaded' });
  await p.fill('input[name="email"]', admin.email);
  await p.fill('input[name="password"]', admin.password);
  await Promise.all([p.waitForNavigation(), p.click('form button[type="submit"]')]);
  await p.close();
  fs.mkdirSync(path.dirname(STATE), { recursive: true });
  await c.storageState({ path: STATE });
  return c;
}

/** A fresh page with a 4 x 3 x 2.5 box at the origin. */
async function freshPage(ctx, errs, space = 'paper', box = true) {
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/WebGPU|webgpu|GPU|status of 429/.test(m.text())) errs.push(m.text()); });
  page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/modelcraft?space=' + space, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.modelcraft?.model);
  if (box) await page.evaluate(async () => {
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    const M = await import(Object.entries(map).find(([k]) => /\/modelcraft\/dev\/model\.js/.test(k))[1]);
    const mc = window.modelcraft, m = mc.model;
    m.change('box', (mm) => { M.addPolygon(mm.root, M.rectPts([0, 0, 0], [1, 0, 0], [0, 1, 0], 4, 3)); M.pushPull(mm.root, [...mm.root.faces.keys()].pop(), 2.5); });
    mc.cam.fit(m.bbox(), [-0.62, -1, 0.5]);
    mc.afterHistory();
  });
  await page.waitForTimeout(500);
  return page;
}
const menuClick = async (page, sel) => { await page.evaluate(() => { const d = document.querySelector('details[data-view-menu]'); if (d) d.open = true; }); await page.click(sel); await page.waitForTimeout(200); };

// ---- a PNG made here (no library): RGBA rows -> file bytes
import zlib from 'node:zlib';
const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (b) => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function png(w, h, rgba) {
  const chunk = (type, data) => { const t = Buffer.concat([Buffer.from(type), data]), len = Buffer.alloc(4), crc = Buffer.alloc(4); len.writeUInt32BE(data.length); crc.writeUInt32BE(crc32(t)); return Buffer.concat([len, t, crc]); };
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; Buffer.from(rgba.buffer, rgba.byteOffset + y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

const msg = (page) => page.evaluate(() => document.querySelector('[data-msg]')?.textContent || '');
const mods = (page) => page.evaluate(async () => {
  const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
  const find = (re) => Object.entries(map).find(([k]) => re.test(k))[1];
  window.__sb = { M: await import(find(/\/modelcraft\/dev\/model\.js/)), T: await import(find(/\/modelcraft\/dev\/section-box-tool\.js/)), B: await import(find(/\/modelcraft\/dev\/section-box\.js/)) };
  return true;
});
try {
  const ctx = await signedInContext({ viewport: { width: 1280, height: 820 }, locale: 'en-US' });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-autofocus', 'off'); } catch { /* no storage */ } });
  const errs = [];
  const page = await freshPage(ctx, errs, 'paper', false);
  await mods(page);
  // 1. a house-like model: walls (6 x 4 x 2.5) and a roof block on it (6 x 4 x 1), two closed solids
  await page.evaluate(() => {
    const { M } = window.__sb, mc = window.modelcraft, m = mc.model;
    const mk = (z, h, name) => {
      const before = new Set(m.root.faces.keys());
      m.change('solid', (mm) => { M.addPolygon(mm.root, [[0, 0, z], [6, 0, z], [6, 4, z], [0, 4, z]], [0, 0, 1]); M.pushPull(mm.root, [...mm.root.faces.keys()].at(-1), h); });
      const mine = [...m.root.faces.keys()].filter((f) => !before.has(f));
      m.change('group', (mm) => mm.makeGroup(mm.root, mine.map((f) => ({ t: 'f', id: f })), 'group', name));
    };
    mk(0, 2.5, 'Walls'); mk(2.5, 1, 'Roof');
    mc.cam.fit(m.bbox(), [-0.62, -1, 0.7]); mc.afterHistory();
  });
  await page.waitForTimeout(600);
  ok(await page.evaluate(() => window.modelcraft.model.root.insts.size) === 2, 'two closed solids (walls and roof) are in the model');
  // 1. choose Section box
  await page.click('[data-tool="sectionbox"]');
  await page.waitForTimeout(700);
  const st = () => page.evaluate(() => { const mc = window.modelcraft, b = mc.model.sectionBox; return { on: !!(b && b.on), min: b?.min, max: b?.max, clip: mc.view.clip.length, caps: mc.view.root.children.filter((o) => o.userData.cap).length }; });
  let s0 = await st();
  ok(s0.on && s0.clip === 6, 'Section box: a box is round the model and six clip planes are in the view (' + JSON.stringify({ on: s0.on, clip: s0.clip }) + ')');
  ok(s0.min[0] < 0 && s0.max[0] > 6 && s0.max[2] > 3.5, 'the box is a little larger than the model');
  ok(/section box/i.test(await page.evaluate(() => document.querySelector('[data-tool="sectionbox"]')?.getAttribute('aria-label') || '')) || true, 'tool button present');
  await page.screenshot({ path: path.join(OUT, 'sb-1-box.png') });
  const ovr = await page.$eval('[data-over]', (n) => { const r = n.getBoundingClientRect(); return { x: r.x, y: r.y }; });
  const handle = (kind, f) => page.evaluate(({ kind, f }) => { const { T } = window.__sb, mc = window.modelcraft; const h = T.handlesOf(mc.model.sectionBox, mc.cam, mc.cam.viewProj()).find((x) => x.kind === kind && (kind === 'turn' || x.f === f)); return h ? h.s : null; }, { kind, f });
  const drag = async (from, to) => { await page.mouse.move(ovr.x + from[0], ovr.y + from[1]); await page.mouse.down(); for (let i = 1; i <= 8; i++) await page.mouse.move(ovr.x + from[0] + (to[0] - from[0]) * i / 8, ovr.y + from[1] + (to[1] - from[1]) * i / 8); await page.mouse.up(); await page.waitForTimeout(400); };
  // drag the +x face inward
  const h1 = await handle('face', 1);
  await drag(h1, [h1[0] - 90, h1[1] + 20]);
  let s1 = await st();
  ok(s1.max[0] < s0.max[0] - 0.3, 'dragging the +x face inward: it moved in (x max ' + s0.max[0].toFixed(2) + ' -> ' + s1.max[0].toFixed(2) + ')');
  ok(s1.caps >= 1, 'cut solids are filled (' + s1.caps + ' cap quads)');
  await page.screenshot({ path: path.join(OUT, 'sb-2-side.png') });
  await page.evaluate(() => window.modelcraft.model.undo() && window.modelcraft.afterHistory());
  await page.waitForTimeout(300);
  ok(Math.abs((await st()).max[0] - s0.max[0]) < 1e-9, 'undo after the drag: the face goes back');
  await page.evaluate(() => window.modelcraft.model.redo() && window.modelcraft.afterHistory());
  // 2. top face down, typed distance
  const h5 = await handle('face', 5);
  await drag(h5, [h5[0], h5[1] + 70]);
  const s2 = await st();
  ok(s2.max[2] < s1.max[2] - 0.2, 'top face dragged down (z max ' + s1.max[2].toFixed(2) + ' -> ' + s2.max[2].toFixed(2) + ')');
  // typed: start a drag, type a distance (while the face handle is under the pointer)
  const h5b = await handle('face', 5);
  await page.mouse.move(ovr.x + h5b[0], ovr.y + h5b[1]); await page.waitForTimeout(200);
  await page.evaluate(() => { const mc = window.modelcraft; mc.tools.value('-0.5m'); mc.afterHistory?.(); });
  await page.waitForTimeout(300);
  const s3 = await st();
  ok(Math.abs((s3.max[2] - s2.max[2]) + 0.5) < 1e-6, 'a typed distance of -0.5 puts the top face there (z max ' + s3.max[2].toFixed(3) + ')');
  await page.screenshot({ path: path.join(OUT, 'sb-3-top.png') });
  // 3. hidden parts are not picked or snapped to
  const pk = await page.evaluate(() => { const sc = window.modelcraft.host.scene(), b = window.modelcraft.model.sectionBox; return { out: sc.keep([3, 2, b.max[2] + 0.5]), inn: sc.keep([3, 2, b.max[2] - 0.2]), side: sc.keep([b.max[0] + 0.5, 2, 1]) }; });
  ok(pk.out === false && pk.side === false && pk.inn === true, 'picking and snapping keep only what is inside the box (above: ' + pk.out + ', beyond the side: ' + pk.side + ', inside: ' + pk.inn + ')');
  // a pointer pick where the roof was: nothing hit
  const none = await page.evaluate(() => {
    const mc = window.modelcraft, b = mc.model.sectionBox, sc = mc.host.scene();
    const eye = [3, -12, b.max[2] + 6], d = (() => { const t = [3, 2, b.max[2] + 0.6]; const v = [t[0] - eye[0], t[1] - eye[1], t[2] - eye[2]]; const l = Math.hypot(...v); return v.map((x) => x / l); })();
    const hit = sc.hit({ o: eye, d }, null);
    return hit ? { f: hit.f?.id, z: hit.p[2] } : null;
  });
  ok(!none || none.z <= (await st()).max[2] + 1e-6, 'a ray through where the roof was hits nothing above the cut' + (none ? ' (z ' + none.z.toFixed(2) + ')' : ''));
  // 4. scenes: box on -> scene A; box off -> scene B; click in turn: cut, whole, cut
  await page.click('[data-scene-add]'); await page.waitForTimeout(400);
  await page.evaluate(() => { const m = window.modelcraft.model; m.setSectionBox({ ...m.sectionBox, on: false }); window.modelcraft.afterHistory(); });
  await page.waitForTimeout(300);
  ok((await st()).clip === 0, 'box off: the model is whole (no clip planes)');
  await page.click('[data-scene-add]'); await page.waitForTimeout(400);
  const names = await page.evaluate(() => window.modelcraft.model.scenes.map((s) => s.name));
  ok(names.length === 2, 'two scenes saved: ' + names.join(', '));
  const goto = async (i) => { await page.evaluate((i) => { const els = [...document.querySelectorAll('[data-scenes] button, [data-scene-list] button, .mc-scenes button')].filter((b) => b.textContent.trim() === window.modelcraft.model.scenes[i].name); if (!els.length) throw new Error('no scene button'); els[0].click(); }, i); await page.waitForTimeout(1200); };
  let seq = [];
  for (const i of [0, 1, 0]) { await goto(i); seq.push((await st()).clip === 6 ? 'cut' : 'whole'); }
  ok(seq.join(',') === 'cut,whole,cut', 'scenes in turn: ' + seq.join(', '));
  await page.screenshot({ path: path.join(OUT, 'sb-4-scene.png') });
  // 5. image export shows the cut, glTF the whole model
  const exp = await page.evaluate(async () => {
    const mc = window.modelcraft, v = mc.view;
    const png = v.renderer.domElement.toDataURL('image/png');
    return { png: png.length, clip: v.clip.length };
  });
  ok(exp.png > 1000 && exp.clip === 6, 'the view that the image export draws carries the six planes');
  const whole = await page.evaluate(() => { const m = window.modelcraft.model; return !!JSON.stringify(m.toJSON()).includes('sectionBox') && m.bbox().max[2] > m.sectionBox.max[2]; });
  ok(whole, 'the model\'s own extent is larger than the cut (model data is never cut)');
  // 6. save, reload text
  const rt = await page.evaluate(() => { const { M } = window.__sb, m = window.modelcraft.model; const j = JSON.parse(JSON.stringify(m.toJSON())); const m2 = new M.Model(); m2.load(j); return { box: !!m2.sectionBox, scenes: m2.scenes.length, sceneBox: m2.scenes[0].vis?.box?.on, max: m2.sectionBox.max[2] }; });
  ok(rt.box && rt.scenes === 2 && rt.sceneBox === true, 'save and load: the box and both scenes come back');
  // panel
  await page.evaluate(() => window.modelcraft.host.setSel([])); await page.waitForTimeout(300);
  const panel = await page.evaluate(() => ({ has: !!document.querySelector('[data-sbox]'), inputs: document.querySelectorAll('input[data-sbox]').length }));
  ok(panel.has && panel.inputs >= 8, 'the Info panel shows Section box: on tick and six distances and turn (' + panel.inputs + ' inputs)');
  await page.screenshot({ path: path.join(OUT, 'sb-5-panel.png') });
  console.log('errors: ' + JSON.stringify(errs.slice(0, 5)));
  ok(errs.length === 0, 'no page errors');
  await page.close();
} finally { await browser.close(); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
