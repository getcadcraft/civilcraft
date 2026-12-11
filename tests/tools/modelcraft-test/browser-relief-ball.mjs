#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-relief-ball.mjs — the Relief lay Evenly on a ball (MW.475) in a real page, headless Chromium at /lab/modelcraft:
 * a 40 mm UV sphere knurled 3 mm (ball lay against the UV lay), a 200 x 20 x 20 bar's note, save and open again, the print check.
 *   flock /var/lock/cadcraft-browser.lock node tools/modelcraft-test/browser-relief-ball.mjs [--out <dir>] [--keep-admin]
 * Run as root: ModelCraft's test admin (`sudo -u www-data php tools/modelcraft-test/admin.php up|down`). Fails on any console error.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(arg('--out', path.join(REPO, 'tmp/shots/relief-ball')));
const STATE = path.join(REPO, 'tmp/relief-ball-browser-state.json');
const KEEP_ADMIN = process.argv.includes('--keep-admin');
fs.mkdirSync(OUT, { recursive: true });

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };

const { chromium } = createRequire(path.join(REPO, 'tools/modelcraft-test/package.json'))('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const adminPhp = path.join(REPO, 'tools/modelcraft-test/admin.php');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

const problems = [];
try {
  const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'up'], { encoding: 'utf8' }));
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, locale: 'en-US', acceptDownloads: true });
  const lp = await ctx.newPage();
  await lp.goto(BASE + '/admin/login', { waitUntil: 'domcontentloaded' });
  await lp.fill('input[name="email"]', admin.email);
  await lp.fill('input[name="password"]', admin.password);
  await Promise.all([lp.waitForNavigation(), lp.click('form button[type="submit"]')]);
  await lp.close();

  const open = async () => {
    const page = await ctx.newPage();
    // a 429 is the server's rate limit on a resource, not the page
    page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
    page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
    await page.goto(BASE + '/lab/modelcraft?space=paper', { waitUntil: 'networkidle' });
    await page.waitForFunction(() => !!window.modelcraft);
    await page.evaluate(() => { const h = document.querySelector('[data-hint]'); if (h) h.hidden = true; });
    // the first-visit cards would cover the view in the screenshots
    await page.waitForTimeout(600);
    await page.addStyleTag({ content: '[class*="guide"]:not(body):not(html), [class*="tour"]:not(body):not(html) { display: none !important; }' });
    return page;
  };
  let page = await open();

  /** A mesh object made with the app's own kernel (its import-map URLs), alone in the model, selected. mm in, meters inside. */
  const make = async (spec) => {
    const o = await page.evaluate(async (s) => {
      const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
      const find = (re) => Object.entries(map).find(([k]) => re.test(k))?.[1];
      const MM = await import(find(/\/modelcraft\/dev\/mesh\.js/)), PR = await import(find(/\/modelcraft\/dev\/mesh\/primitives\.js/));
      const mc = window.modelcraft;
      let mesh;
      if (s.kind === 'uvsphere') mesh = PR.makePrimitive('uvsphere', { r: s.r / 1000, segs: 48, rings: 24 });
      else if (s.kind === 'cylinder') mesh = PR.makePrimitive('cylinder', { r: s.r / 1000, h: s.h / 1000 });
      else {
        const [x, y, z] = s.size.map((v) => v / 1000);
        mesh = MM.Mesh.fromLists([[0, 0, 0], [x, 0, 0], [x, y, 0], [0, y, 0], [0, 0, z], [x, 0, z], [x, y, z], [0, y, z]], [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]]);
        for (let h = 0; h < mesh.nh; h++) mesh.hFl[h] |= 8;
      }
      mc.model.units = 'mm';
      const out = mc.model.change('make', (mm) => {
        for (const id of [...mm.root.insts.keys()]) mm.root.insts.delete(id);
        const d = mm.newMeshDef(mesh, s.name);
        return { def: d.id, inst: mm.place(mm.root, d.id, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]) };
      });
      mc.host.changed();
      mc.host.setSel([{ t: 'i', id: out.inst }]);
      return out;
    }, spec);
    await page.waitForTimeout(300);
    return o;
  };
  const state = (o) => page.evaluate((id) => {
    const d = window.modelcraft.model.def(id), s = d.shown, b = s.bounds(), I = s.info();
    let h = 0x811c9dc5;
    const u8 = new Uint8Array(s.P.buffer, s.P.byteOffset, s.nv * 24);
    for (let i = 0; i < u8.length; i++) h = Math.imul(h ^ u8[i], 16777619) >>> 0;
    let tris = 0; for (let f = 0; f < s.nf; f++) if (!s.faceDead(f)) tris += s.faceSize(f) - 2;
    let rlo = 1e9, rhi = 0; for (let v = 0; v < s.nv; v++) { const z = s.P[v * 3 + 2]; if (z > 0.005 && z < 0.015) { const r = Math.hypot(s.P[v * 3], s.P[v * 3 + 1]); rlo = Math.min(rlo, r); rhi = Math.max(rhi, r); } }
    return { hash: h, faces: s.faceCount, tris, closed: I.closed, volume: I.volume * 1e9, min: b.min.map((x) => x * 1000), max: b.max.map((x) => x * 1000), rlo: rlo * 1000, rhi: rhi * 1000, mods: d.mods.map((m) => ({ type: m.type, on: m.on, ...m.params })), undo: window.modelcraft.model.undoStack.length, own: d.mesh.faceCount };
  }, o.def);
  /** Wait until the shown mesh stops changing (a big stack is worked out in the background). */
  const settle = async (o) => {
    let last = null, same = 0;
    for (let i = 0; i < 60; i++) {
      await page.waitForTimeout(700);
      const s = await state(o);
      same = last && last.hash === s.hash && last.faces === s.faces ? same + 1 : 0;
      last = s;
      if (same >= 2) return s;
    }
    return last;
  };
  const add = async (type) => { await page.selectOption('[data-mod-add]', type); await page.waitForTimeout(400); };
  const field = async (i, k, v) => { await page.fill(`#mc-mod-${i}-${k}`, String(v)); await page.press(`#mc-mod-${i}-${k}`, 'Enter'); await page.waitForTimeout(400); };
  const pick = async (i, k, v) => { await page.selectOption(`#mc-mod-${i}-${k}`, v); await page.waitForTimeout(400); };
  const look = async (view, name, wait = 900) => {
    await page.evaluate((v) => { const mc = window.modelcraft; mc.host.setSel([]); const b = mc.model.def([...mc.model.root.insts.values()][0].def).shown.bounds(); if (Array.isArray(v)) mc.cam.fit({ min: v[0], max: v[1] }, v[2]); else mc.cam.standard(v, b); mc.view.builtFor = null; mc.view.invalidate(); }, view);
    await page.waitForTimeout(wait);   // a big mesh's drawing is built over many frames (slow with a software GPU)
    await page.screenshot({ path: path.join(OUT, name + '.png') });
  };
  const sel = async (o) => { await page.evaluate((id) => window.modelcraft.host.setSel([{ t: 'i', id }]), o.inst); await page.waitForTimeout(400); };
  const undo = async () => { await page.evaluate(() => document.activeElement?.blur()); await page.keyboard.press('Control+z'); await page.waitForTimeout(500); };

  // peaks per area of the sphere near a latitude band, counted on the shown mesh (a vertex higher than all its neighbours and high up the relief)
  const peaks = (o, r, depth) => page.evaluate(({ id, r, depth }) => {
    const m = window.modelcraft.model.def(id).shown, nb = Array.from({ length: m.nv }, () => []);
    for (let h = 0; h < m.nh; h++) { if (m.heDead(h) || m.edgeOf(h) !== h) continue; const a = m.hV[h], b = m.head(h); nb[a].push(b); nb[b].push(a); }
    const cz = r, rad = (v) => Math.hypot(m.P[v * 3], m.P[v * 3 + 1], m.P[v * 3 + 2] - cz), lat = (v) => Math.abs(Math.asin((m.P[v * 3 + 2] - cz) / rad(v))) * 180 / Math.PI;   // the sphere stands on the ground: its middle is r up
    const band = (a, b) => { let n = 0; for (let v = 0; v < m.nv; v++) { if (m.vertDead(v)) continue; const L = lat(v); if (L < a || L >= b) continue; const R = rad(v); if (R < r + depth * 0.7) continue; if (nb[v].every((w) => rad(w) <= R)) n++; }
      const s = (x) => Math.sin(x * Math.PI / 180); return n / (2 * 2 * Math.PI * r * r * (s(b) - s(a))); };   // both hemispheres
    return { eq: band(0, 8), lat75: band(70, 80) };
  }, { id: o.def, r, depth });
  const S = await make({ kind: 'uvsphere', r: 20, name: 'Ball' });
  await add('relief');
  await pick(0, 'pattern', 'knurl');
  await field(0, 'size', '3mm');
  await field(0, 'depth', '0.5mm');
  await pick(0, 'lay', 'ball');
  ok(!!(await page.$('[data-relief-coarse]')), '1. a 48 x 24 sphere is too coarse for 3 mm knurling, the button is offered');
  await page.click('[data-relief-subdivide]');
  let s = await settle(S);
  ok(s.closed && s.mods[1].type === 'relief' && s.mods[1].lay === 'ball' && s.volume > 4 / 3 * Math.PI * 8000 * 0.99 && s.max[2] > 40.3 && s.max[2] <= 40.5001, `1. ball lay: closed, out by at most 0.5 mm (top at ${s.max[2].toFixed(3)} mm of 40), ${s.tris} triangles`);
  ok(!(await page.$('[data-relief-ball-far]')), '1. a ball gets no "suits round shapes" note');
  const pb = await peaks(S, 0.02, 0.0005);
  const ratioB = Math.sqrt(pb.eq / pb.lat75);
  await page.evaluate(() => document.querySelector('[data-relief-tris]').scrollIntoView({ block: 'center' }));
  await page.screenshot({ path: path.join(OUT, '01-ball-panel.png') });
  await look('top', '02-ball-top');
  await look('front', '03-ball-front');
  ok(pb.eq > 0 && pb.lat75 > 0 && ratioB > 0.85 && ratioB < 1.15, `1. peak spacing at 75 degrees against the equator (ball lay): ${ratioB.toFixed(3)}  (peaks per m2: ${pb.eq.toFixed(0)} equator, ${pb.lat75.toFixed(0)} at 75)`);
  await sel(S);
  await pick(1, 'lay', 'uv');
  s = await settle(S);
  const pu = await peaks(S, 0.02, 0.0005);
  const ratioU = pu.lat75 > 0 ? Math.sqrt(pu.eq / pu.lat75) : Infinity;
  await look('top', '04-uv-top');
  ok(s.closed && ratioU < 0.8, `2. Follow UVs for comparison: crowded at the pole, spacing ratio ${ratioU.toFixed(3)}`);
  await sel(S);
  await pick(1, 'lay', 'ball');
  s = await settle(S);
  // 3. bumps and honeycomb: closed, shaped, and a screenshot to look for steps
  for (const pat of ['honeycomb', 'bumps']) {
    await sel(S);
    await pick(1, 'pattern', pat);
    s = await settle(S);
    ok(s.closed && s.max[2] > 40.2, `3. ${pat} on the ball: closed, shaped`);
    await look('iso', `05-${pat}-iso`);
  }
  // 5. save, open again: the lay is kept; the print check says closed
  const saved = await page.evaluate(() => JSON.stringify(window.modelcraft.file()));
  const file = path.join(OUT, 'relief-ball.modelcraft');
  fs.writeFileSync(file, saved);
  ok(saved.includes('"lay":"ball"'), '5. the saved file says lay ball');
  const want = s;
  await page.evaluate(() => { window.modelcraft.model.dirty = false; });
  await page.close();
  page = await open();
  await page.setInputFiles('[data-file-open]', file);
  await page.waitForTimeout(1500);
  const R = await page.evaluate(() => { const mc = window.modelcraft, i = [...mc.model.root.insts][0]; return i ? { inst: i[0], def: i[1].def } : null; });
  s = await settle(R);
  ok(!!R && s.mods.some((m) => m.type === 'relief' && m.lay === 'ball') && s.hash === want.hash, '5. opened again: the lay is Evenly on a ball and the shape is the same');
  await sel(R);
  await page.click('[data-export-menu] > summary');
  await page.click('[data-export="print3d"]');
  await page.waitForSelector('dialog.mc-dialog [data-print-ok]', { timeout: 180000 });
  const chk = await page.evaluate(() => { const d = document.querySelector('dialog.mc-dialog'); return { ok: d.querySelector('[data-print-ok]').dataset.printOk, problems: [...d.querySelectorAll('[data-print-problems] li')].map((l) => l.textContent), text: d.querySelector('[data-print-ok]').textContent + ' | ' + d.innerText.replace(/\s+/g, ' ').slice(0, 500) }; });
  ok(chk.ok === '1' && !chk.problems.length, '5. the print check: still closed, nothing to fix — ' + chk.text);
  await page.screenshot({ path: path.join(OUT, '06-print-check.png') });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  // 4. a 200 x 20 x 20 bar
  const Bar = await make({ kind: 'box', size: [200, 20, 20], name: 'Bar' });
  await add('relief');
  await pick(0, 'pattern', 'knurl');
  await field(0, 'size', '3mm');
  await pick(0, 'lay', 'ball');
  await page.waitForTimeout(600);
  ok(!!(await page.$('[data-relief-ball-far]')), '4. the bar with the ball lay says the lay suits round shapes');
  await page.evaluate(() => document.querySelector('[data-relief-ball-far]')?.scrollIntoView({ block: 'center' }));
  await page.screenshot({ path: path.join(OUT, '07-bar-note.png') });
  const txt = await page.$eval('[data-relief-ball-far]', (e) => e.textContent);
  ok(/round shapes/.test(txt) && /three sides/i.test(txt), '4. the note reads: ' + txt);

  ok(problems.length === 0, 'no console errors' + (problems.length ? ': ' + problems.join(' | ') : ''));
} catch (e) {
  if (problems.length) console.log('  page problems: ' + problems.join(' | '));
  throw e;
} finally {
  await browser.close();
  if (!KEEP_ADMIN) { try { execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'down']); } catch {} }
  if (fs.existsSync(STATE)) fs.unlinkSync(STATE);
}
console.log(`\n${pass} passed, ${fail} failed — screenshots in ${OUT}`);
process.exit(fail ? 1 : 0);
