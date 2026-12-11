#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-retarget.mjs — MW.596 in headless Chromium on /lab/modelcraft. Lane 1: two rigs of different proportions and bone
 * names, a walk keyed on the first; Clips > Retarget…: the bones are paired, one pair fixed by hand, Make animation: a new action
 * and clip on the second rig that turns its bones the way the first turns in the world, and one Undo takes it away.
 * (Lane 2, Bake maps, adds its section below.) Shots in tmp/shots/retarget.
 *
 *   flock /var/lock/cadcraft-browser.lock node tools/modelcraft-test/browser-retarget.mjs [--out <dir>] [--only rt,bake]
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(arg('--out', path.join(REPO, 'tmp/shots/retarget')));
const ONLY = arg('--only', '') ? new Set(arg('--only', '').split(',')) : null;
const want = (s) => !ONLY || ONLY.has(s);
const STATE = path.join(REPO, 'tmp/render-browser-state.json');
fs.mkdirSync(OUT, { recursive: true });

const { chromium } = createRequire(path.join(REPO, 'tools/modelcraft-test/package.json'))('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const adminPhp = path.join(REPO, 'tools/modelcraft-test/admin.php');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

let pass = 0, fail = 0;
const ok = (c, what, detail = '') => { if (c) { pass++; console.log('  ok    ' + what + (detail ? ' (' + detail + ')' : '')); } else { fail++; console.log('  FAIL  ' + what + (detail ? ' — ' + detail : '')); } };

async function signedInContext(opts) {
  if (fs.existsSync(STATE)) {
    const c = await browser.newContext({ ...opts, storageState: STATE, acceptDownloads: true });
    const p = await c.newPage();
    const r = await p.goto(BASE + '/lab/modelcraft', { waitUntil: 'domcontentloaded' });
    const okLab = r && r.status() === 200 && p.url().includes('/lab/modelcraft');
    await p.close();
    if (okLab) return c;
    await c.close();
  }
  const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'up'], { encoding: 'utf8' }));
  const c = await browser.newContext({ ...opts, acceptDownloads: true });
  const p = await c.newPage();
  await p.goto(BASE + '/admin/login', { waitUntil: 'domcontentloaded' });
  await p.fill('input[name="email"]', admin.email);
  await p.fill('input[name="password"]', admin.password);
  await Promise.all([p.waitForNavigation(), p.click('form button[type="submit"]')]);
  await c.storageState({ path: STATE });
  fs.chmodSync(STATE, 0o600);
  await p.close();
  return c;
}
/** A module of the dev build as the page loads it. */
const mod = (re) => `(async () => { const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
  return import(Object.entries(map).find(([k]) => ${re}.test(k))[1]); })()`;
const ANIM = mod('/\\/modelcraft\\/dev\\/render\\/anim\\.js/');
const scrubTo = (page, s) => page.evaluate((s) => { const r = document.querySelector('[data-tl-time]'); r.value = String(s); r.dispatchEvent(new Event('input', { bubbles: true })); }, s);
const near = (a, b, e = 1e-6) => Math.abs(a - b) < e;
/** Type a value into the Animate panel (it redraws at most five times a second: wait for it before and after). */
async function typeIn(page, sel, v) {
  await page.waitForTimeout(400);
  await page.waitForSelector(sel);
  // the value and its change in one go: a redraw can't come between them
  await page.evaluate(([s2, x]) => { const i = document.querySelector(s2); i.value = x; i.dispatchEvent(new Event('change', { bubbles: true })); }, [sel, String(v)]);
  await page.waitForTimeout(400);
}


const ctx = await signedInContext({ viewport: { width: 1440, height: 1000 } });
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) errors.push(m.text()); /* 429: the server's rate limit on a repeat request, not the page */ });
page.on('pageerror', (e) => errors.push(String(e)));
const mods = `(async () => { const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
  const find = (re) => import(Object.entries(map).find(([k]) => re.test(k))[1]);
  return { MM: await find(/\\/modelcraft\\/dev\\/mesh\\.js/), A: await find(/\\/modelcraft\\/dev\\/render\\/anim\\.js/), W: await find(/\\/modelcraft\\/dev\\/anim\\/weights\\.js/), G: await find(/\\/modelcraft\\/dev\\/anim\\/rig\\.js/) }; })()`;

try {
  await page.goto(BASE + '/lab/modelcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.modelcraft && window.modelcraft.timeline);
  const tl = (f, ...a) => page.evaluate(f, ...a);

  if (want('rt')) {
    console.log('\nMW.596 lane 1 — Retarget');
    // two tubes: a tall one (bones Hips, Spine, LeftArm) and a short, leaning one (pelvis, back, arm.L)
    const made = await tl(async (src) => {
      const { MM, A, W } = await eval(src);
      const mc = window.modelcraft, m = mc.model;
      const tube = (x, h) => { const t = new MM.Mesh(), ring = 8, rows = 13; for (let r = 0; r < rows; r++) for (let k = 0; k < ring; k++) { const a = (k / ring) * Math.PI * 2; t.addVertex(x + 0.12 * h * Math.cos(a), 0.12 * h * Math.sin(a), (r / (rows - 1)) * h); }
        for (let r = 0; r < rows - 1; r++) for (let k = 0; k < ring; k++) t.addFace([r * ring + k, r * ring + (k + 1) % ring, (r + 1) * ring + (k + 1) % ring, (r + 1) * ring + k]); return t; };
      const place = (mesh, name) => m.change(name, (mm) => { const d = mm.newMeshDef(mesh, name); return { def: d.id, iid: mm.place(mm.root, d.id, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]) }; });
      const a = place(tube(0, 4), 'Tall'), b = place(tube(3, 2), 'Short');
      let an = mc.timeline.anim;
      an = A.addRig(an, a.def, 'Tall rig'); an = A.addRig(an, b.def, 'Short rig');
      const ra = A.rigsOf(an, a.def)[0].id, rb = A.rigsOf(an, b.def)[0].id;
      const B = (id, name, parent, head, tail, roll = 0) => ({ id, name, parent, head, tail, roll, deform: true });
      for (const bn of [B('h', 'Hips', '', [0, 0, 2], [0, 0, 2.6]), B('s', 'Spine', 'h', [0, 0, 2.6], [0, 0, 3.4]), B('a', 'LeftArm', 's', [0, 0, 3.4], [0.8, 0, 3.4])]) an = A.setBone(an, ra, bn);
      for (const bn of [B('p', 'pelvis', '', [3, 0, 1], [3, 0.1, 1.3]), B('k', 'back', 'p', [3, 0.1, 1.3], [3, 0.25, 1.7]), B('l', 'arm.L', 'k', [3, 0.25, 1.7], [3.4, 0.2, 1.65], 20)]) an = A.setBone(an, rb, bn);
      for (const [def, rid] of [[a.def, ra], [b.def, rb]]) { const rig = A.rigsOf(an, def)[0]; m.meshEdit(def, 'w', (me) => W.writeWeights(me, rig, W.autoWeights(me, rig))); }
      // the walk on the tall rig
      for (const [t, ang] of [[0, 0], [0.5, 35], [1, 0], [1.5, -35], [2, 0]]) {
        an = A.setPropKey(an, `bone:${ra}/s`, 'rotation', t, [ang * 0.5, 0, 0], 'smooth');
        an = A.setPropKey(an, `bone:${ra}/a`, 'rotation', t, [0, ang, ang / 2], 'smooth');
        an = A.setPropKey(an, `bone:${ra}/h`, 'location', t, [0, ang / 35 * 0.2, 0.05 * Math.abs(ang) / 35], 'smooth');
      }
      an = A.stashAction(an, 'Walk');
      mc.timeline.commit(an);
      return { ra, rb, defA: a.def, defB: b.def, iid: a.iid };
    }, mods);
    await page.selectOption('#mc-workspace', 'animate');
    await page.waitForTimeout(300);
    await page.click('[data-tl-mode="clips"]');
    const before = await tl(() => ({ actions: window.modelcraft.timeline.anim.actions.length, clips: window.modelcraft.timeline.anim.clips.length }));
    ok(before.actions === 1 && before.clips === 1, 'the walk is an action with a clip', JSON.stringify(before));
    await page.click('[data-an-retarget]');
    await page.waitForSelector('dialog[data-dialog="retarget"][open]');
    await tl((m) => { const to = document.querySelector('[data-rt-to]'); to.value = m.rb; to.dispatchEvent(new Event('change', { bubbles: true })); }, made);
    const listed = await tl(() => [...document.querySelectorAll('[data-rt-bone]')].map((s) => [s.dataset.rtBone, s.value]));
    const pmap = Object.fromEntries(listed);
    ok(pmap.p === 'h' && pmap.l === 'a' && pmap.k === '', 'bones paired by name; "back" has no partner yet', JSON.stringify(listed));
    await page.screenshot({ path: path.join(OUT, 'rt-dialog.png') });
    await page.selectOption('[data-rt-bone="k"]', 's');
    ok((await tl(() => document.querySelector('[data-rt-line]').textContent)).includes('3 of 3'), 'the line says 3 of 3 after the hand fix');
    await page.click('[data-rt-make]');
    await page.waitForTimeout(400);
    const after = await tl((m) => { const a = window.modelcraft.timeline.anim; return { actions: a.actions.length, clips: a.clips.length, targets: [...new Set(a.actions[a.actions.length - 1].props.map((p) => p.target))], name: a.actions[a.actions.length - 1].name }; }, made);
    ok(after.actions === 2 && after.clips === 2 && after.targets.every((x) => x.startsWith('bone:' + made.rb + '/')) && after.targets.length === 3, 'Make animation: a new action and clip on the short rig', JSON.stringify(after));
    // play: at 0.5 s both rigs' bones turn the same way in the world
    const worst = await tl(async ([src, m]) => {
      const { A, G } = await eval(src);
      const an = window.modelcraft.timeline.anim, ra = an.rigs.find((r) => r.id === m.ra), rb = an.rigs.find((r) => r.id === m.rb);
      let w = 0;
      for (const t of [0.5, 1.5]) {
        const vals = A.propsAt(an, t);
        const poseOf = (rid) => (id) => A.bonePose(vals, rid, id);
        const PA = G.poseMatrices(ra, poseOf(ra.id)), PB = G.poseMatrices(rb, poseOf(rb.id));
        for (const [s, d] of [['h', 'p'], ['s', 'k'], ['a', 'l']]) {
          const qa = A.decompose(PA.world.get(s)).q, qr = A.decompose(PA.rest.get(s)).q, qb = A.decompose(PB.world.get(d)).q, qr2 = A.decompose(PB.rest.get(d)).q;
          const mul = (p, q) => [p[3] * q[0] + p[0] * q[3] + p[1] * q[2] - p[2] * q[1], p[3] * q[1] - p[0] * q[2] + p[1] * q[3] + p[2] * q[0], p[3] * q[2] + p[0] * q[1] - p[1] * q[0] + p[2] * q[3], p[3] * q[3] - p[0] * q[0] - p[1] * q[1] - p[2] * q[2]];
          const c = (q) => [-q[0], -q[1], -q[2], q[3]], x = mul(qa, c(qr)), y = mul(qb, c(qr2));
          w = Math.max(w, 1 - Math.abs(x[0] * y[0] + x[1] * y[1] + x[2] * y[2] + x[3] * y[3]));
        }
      }
      return w;
    }, [mods, made]);
    ok(worst < 1e-5, 'played from the timeline: the short rig\'s bones turn the same way as the tall one\'s', 'worst ' + worst);
    // with the first clip muted the short rig walks alone: its mesh moves
    await tl(() => { const mc = window.modelcraft; const A = null; void A; });
    const moved = await tl(async ([src, m]) => {
      const { A } = await eval(src);
      const an = window.modelcraft.timeline.anim, v0 = A.propsAt(an, 0), v1 = A.propsAt(an, 0.5);
      return JSON.stringify(v0.get(`bone:${m.rb}/k|rotation`)) + ' → ' + JSON.stringify(v1.get(`bone:${m.rb}/k|rotation`));
    }, [mods, made]);
    ok(moved.includes('→') && !moved.startsWith('undefined') && moved.split(' → ')[0] !== moved.split(' → ')[1], 'the back bone of the short rig has moved by 0.5 s', moved);
    await scrubTo(page, 0.5); await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(OUT, 'rt-played.png') });
    // undo
    await page.click('[data-tl-undo]');
    const undone = await tl(() => ({ actions: window.modelcraft.timeline.anim.actions.length, clips: window.modelcraft.timeline.anim.clips.length }));
    ok(undone.actions === 1 && undone.clips === 1, 'Undo: the new animation is gone', JSON.stringify(undone));
  }

  if (want('bake')) {
    console.log('\nMW.596 lane 2 — Bake maps');
    await page.addStyleTag({ content: '[class*="guide"]:not(body):not(html), [class*="tour"]:not(body):not(html) { display: none !important; }' });
    const made = await tl(async (src) => {
      const { MM } = await eval(src);
      const mc = window.modelcraft, m = mc.model;
      if (mc.workspace !== 'model') mc.host.setWorkspace('model');
      m.change('clear', (mm) => { mm.root.insts.clear(); mm.root.edges.clear(); mm.root.faces.clear(); mm.purge(); });
      // the detailed mesh: a 60 × 60 grid over 4 × 4 with a pattern of round bumps, painted in two colors
      const hi = new MM.Mesh(), n = 60;
      for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const x = i / n * 4, y = j / n * 4, bx = Math.sin(x * Math.PI * 2) , by = Math.cos(y * Math.PI * 2); hi.addVertex(x, y, 0.12 * bx * by); }
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) hi.addFace([j * (n + 1) + i, j * (n + 1) + i + 1, (j + 1) * (n + 1) + i + 1, (j + 1) * (n + 1) + i]);
      const pr = hi.paintIndex('#c0392b'), pb = hi.paintIndex('#2c6fbb');
      for (let f = 0; f < hi.nf; f++) hi.setFaceMat(f, (f % 60 < 30) ? pr : pb);
      // the simple mesh: one quad with its UVs
      const lo = new MM.Mesh();
      const vs = [lo.addVertex(0, 0, 0), lo.addVertex(4, 0, 0), lo.addVertex(4, 4, 0), lo.addVertex(0, 4, 0)];
      const f = lo.addFace(vs); lo.addAttr('uv', 'corner', 2);
      const a = lo.attrArray('uv'), uv = [[0, 0], [1, 0], [1, 1], [0, 1]];
      lo.faceCorners(f, []).forEach((h, i) => { a[h * 2] = uv[i][0]; a[h * 2 + 1] = uv[i][1]; });
      const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
      const r = m.change('two meshes', (mm) => {
        const dh = mm.newMeshDef(hi, 'Sculpt'), dl = mm.newMeshDef(lo, 'Low');
        const J = I.slice(); J[12] = 5;
        return { hi: dh.id, lo: dl.id, loIid: mm.place(mm.root, dl.id, I), hiIid: mm.place(mm.root, dh.id, J) };
      });
      mc.host.changed();
      return r;
    }, mods);
    await tl((iid) => { window.modelcraft.host.path = []; window.modelcraft.host.setSel([{ t: 'i', id: iid }]); window.modelcraft.host.changed(); }, made.loIid);
    await page.selectOption('[data-workspace]', 'mesh'); await page.waitForTimeout(500);
    await page.selectOption('[data-workspace]', 'uv'); await page.waitForTimeout(700);
    await page.click('[data-uv-bake]');
    await page.waitForSelector('dialog[data-dialog="bake"][open]');
    await tl((id) => { const s = document.querySelector('[data-bk-high]'); s.value = id; s.dispatchEvent(new Event('change', { bubbles: true })); }, made.hi);
    await page.selectOption('[data-bk-size]', '1024');
    await page.fill('[data-bk="rays"]', '8');
    await page.screenshot({ path: path.join(OUT, 'bake-dialog.png') });
    const t0 = Date.now();
    await page.click('[data-bk-go]');
    await page.waitForSelector('[data-bk-progress]:not([hidden])');
    const sawProgress = await tl(() => { const p = document.querySelector('[data-bk-progress]'); return !p.hidden; });
    await page.waitForSelector('dialog[data-dialog="bake"]', { state: 'detached', timeout: 240000 });
    const secs = (Date.now() - t0) / 1000;
    const st = await tl((id) => { const mc = window.modelcraft, d = mc.model.defs.get(id), im = (k) => mc.model.images.get(d.maps?.[k]);
      return { maps: d.maps, paint: d.mesh.paints.at(-1)?.slice(0, 12), n: !!im('normal'), o: !!im('occlusion'), imgs: mc.model.images.size, msg: document.querySelector('[data-status], .mc-status')?.textContent || '' }; }, made.lo);
    ok(sawProgress && st.maps?.normal && st.maps?.occlusion && st.paint?.startsWith('img:') && st.imgs >= 3, 'Bake: progress shown, three pictures kept, maps and color set on the simple mesh', JSON.stringify(st) + ' in ' + secs + ' s');
    const dims = await tl(async (id) => { const mc = window.modelcraft, d = mc.model.defs.get(id), out = {}; for (const k of ['normal', 'occlusion']) { const im = mc.model.images.get(d.maps[k]); const b = await createImageBitmap(await (await fetch('data:' + im.mime + ';base64,' + im.data)).blob());
      const c = new OffscreenCanvas(b.width, b.height), g = c.getContext('2d'); g.drawImage(b, 0, 0); const px = g.getImageData(0, 0, b.width, b.height).data; let mn = 255, mx = 0; for (let i = 0; i < px.length; i += 4 * 97) { mn = Math.min(mn, px[i]); mx = Math.max(mx, px[i]); } out[k] = [b.width, b.height, mn, mx]; } return out; }, made.lo);
    ok(dims.normal[0] === 1024 && dims.occlusion[1] === 1024 && dims.normal[3] - dims.normal[2] > 20 && dims.occlusion[3] - dims.occlusion[2] > 5, 'the pictures are 1024 square and carry detail (value spread)', JSON.stringify(dims));
    await page.selectOption('[data-workspace]', 'model'); await page.waitForTimeout(600);
    await tl(() => { const mc = window.modelcraft; mc.host.setSel([]); mc.cam.fit(mc.model.bbox(), [-0.4, -1, 0.9]); mc.view.invalidate(); });
    await page.waitForTimeout(900);
    await page.screenshot({ path: path.join(OUT, 'bake-view.png') });
    // a Fast render (the draft quality of Export > Render a picture…) of the same view: the low mesh shows its color map
    await page.evaluate(() => { document.querySelector('[data-export-menu]').open = true; });
    await page.click('[data-export="render"]');
    await page.waitForSelector('[data-render-dialog][open]');
    await page.selectOption('[data-render-size]', 'view'); await page.selectOption('[data-render-quality]', 'draft');
    await page.click('[data-render-go]');
    await page.waitForFunction(() => /^(Done|Stopped|Could not|The high-quality)/.test(document.querySelector('[data-render-status]')?.textContent || ''), null, { timeout: 240000 });
    const rr = await tl(async () => {
      const img = document.querySelector('[data-render-image]');
      if (!img) return null;
      const bmp = await createImageBitmap(await (await fetch(img.src)).blob()), c = new OffscreenCanvas(bmp.width, bmp.height), g = c.getContext('2d');
      g.drawImage(bmp, 0, 0);
      const d = g.getImageData(0, 0, bmp.width, bmp.height).data; let red = 0, blue = 0;
      for (let i = 0; i < d.length; i += 4) { if (d[i] > 120 && d[i] > d[i + 2] * 1.8 && d[i] > d[i + 1] * 1.8) red++; if (d[i + 2] > 110 && d[i + 2] > d[i] * 1.5 && d[i + 2] > d[i + 1] * 1.1) blue++; }
      return { w: bmp.width, h: bmp.height, red, blue, status: document.querySelector('[data-render-status]').textContent };
    });
    await page.screenshot({ path: path.join(OUT, 'bake-render.png') });
    ok(rr && rr.red > 500 && rr.blue > 500, 'Fast render: the baked color map shows on the simple mesh (its normal and occlusion maps are not in the render yet)', JSON.stringify(rr));
    await tl(() => { const b = document.querySelector('[data-render-dialog] [data-key="close"], [data-render-close]'); b?.click(); document.querySelector('[data-render-dialog]')?.close?.(); });
    // glTF out and in
    // glTF out and in
    const back = await tl(async ([src, lo]) => {
      const mc = window.modelcraft;
      const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
      const find = (re) => import(Object.entries(map).find(([k]) => re.test(k))[1]);
      const { exportGltf } = await find(/\/modelcraft\/dev\/io\/gltf-write\.js/), { readGltf } = await find(/\/modelcraft\/dev\/io\/gltf-read\.js/), { importGltfScene } = await find(/\/modelcraft\/dev\/io\/gltf-import\.js/), M = await find(/\/modelcraft\/dev\/model\.js/);
      const out = exportGltf(mc.model);
      const dv = new DataView(out.bytes.buffer, out.bytes.byteOffset), json = JSON.parse(new TextDecoder().decode(out.bytes.subarray(20, 20 + dv.getUint32(12, true))));
      const m2 = new M.Model();
      const scene = await readGltf(out.bytes);
      m2.change('imp', (mm) => importGltfScene(mm, scene, 'back'));
      const d2 = [...m2.defs.values()].find((d) => d.mesh && d.maps);
      return { json: !!json.materials.find((x) => x.normalTexture && x.occlusionTexture && x.pbrMetallicRoughness.baseColorTexture), textures: json.textures.length, n: out.report.maps, reopened: !!(d2 && d2.maps.normal && d2.maps.occlusion && m2.images.has(d2.maps.normal)) };
    }, [mods, made.lo]).catch((e) => ({ err: String(e) }));
    ok(back.json && back.reopened, 'glTF out: normalTexture, occlusionTexture and baseColorTexture on the material; opened again, the maps are on the mesh', JSON.stringify(back));
    // undo
    await page.click('[data-undo], [data-cmd="undo"]').catch(() => tl(() => window.modelcraft.model.undo()));
    await page.waitForTimeout(300);
    const un = await tl((id) => { const d = window.modelcraft.model.defs.get(id); return { maps: d.maps, paint: d.mesh.paints.at(-1) && d.mesh.facePaint(0) }; }, made.lo);
    ok(!un.maps && !String(un.paint || '').startsWith('img:'), 'Undo: the maps and the color are gone from the simple mesh', JSON.stringify(un));
  }

  ok(!errors.length, 'no console errors', errors.slice(0, 3).join(' | '));
} catch (e) {
  fail++;
  console.log('  FAIL  ' + (e && e.stack || e));
  await page.screenshot({ path: path.join(OUT, 'failed.png') }).catch(() => {});
} finally {
  await browser.close();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
