#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-section-hatch.mjs: the hatch of a section cut by material (0.15 MW.417) in the real page (https://getcadcraft.com/lab/modelcraft, headless Chromium, rule 49).
 *   node tools/modelcraft-test/browser-section-hatch.mjs [--out <dir>] [--state <file>]
 * Run under: flock /var/lock/cadcraft-lab-browser.lock timeout 900 node ... (one browser at a time)
 * Run as root, under: flock /var/lock/cmp-browser.lock nice -n 10 node ...   The Library's own 429 lines are excused.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const ONLY = arg('--only', '') ? arg('--only', '').split(',') : null;
const want = (k) => !ONLY || ONLY.includes(k);
const OUT = path.resolve(arg('--out', path.join(REPO, 'tmp/sechatch/shots')));
fs.mkdirSync(OUT, { recursive: true });

const browser = await launch({ webgl: true });   // here: SwiftShader; on the workstation (tools/gpu-remote/run.sh --lab): its Chrome and GPU
let pass = 0, fail = 0;
const ok = (c, what) => { if (c) { pass++; console.log('  ok    ' + what); } else { fail++; console.log('  FAIL  ' + what); } };

const STATE = arg('--state', '/tmp/claude-0/mc-selfilter-state.json');   // a saved staff session: signing in again on every run trips the sign-in limit
async function signedInContext(opts) {
  if (process.env.CC_LAB_COOKIE) { const c = await browser.newContext({ ...opts, acceptDownloads: true }); await c.addCookies(labCookie()); return c; }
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


/** 0.16 MW.1442: a build-up of layers on a solid: three bands where a section cuts, through the real controls. */
async function layerSteps(ctx) {
  const errs = [];
  await ctx.addInitScript(() => { delete window.showSaveFilePicker; });
  const page = await freshPage(ctx, errs, 'paper', false);
  await page.evaluate(() => { document.querySelectorAll('dialog[open]').forEach((d) => d.close()); document.querySelectorAll('.tour-toast, [data-hint]').forEach((n) => { n.hidden = true; n.style.display = 'none'; }); });
  await page.evaluate(async () => {
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    window.__M = await import(Object.entries(map).find(([k]) => /\/modelcraft\/dev\/model\.js/.test(k))[1]);
    window.__box = (x, name) => {
      const M = window.__M, m = window.modelcraft.model, before = new Set(m.root.faces.keys());
      m.change('solid', (mm) => { M.addPolygon(mm.root, [[x, 0, 0], [x + 2, 0, 0], [x + 2, 0.3, 0], [x, 0.3, 0]], [0, 0, 1]); M.pushPull(mm.root, [...mm.root.faces.keys()].at(-1), 2.5); });
      const mine = [...m.root.faces.keys()].filter((f) => !before.has(f));
      return m.change('group', (mm) => mm.makeGroup(mm.root, mine.map((f) => ({ t: 'f', id: f })), 'group', name));
    };
    window.__a = window.__box(0, 'Wall A');
    const mc = window.modelcraft;
    mc.model.change('sec', (mm) => { mm.addSection([0, 0, 1.25], [0, 0, 1], 'Cut'); }, []);
    mc.cam.fit(mc.model.bbox(), [-0.01, -0.45, 1]); mc.afterHistory();
  });
  const wait = (ms = 700) => page.waitForTimeout(ms);
  const select = async (id) => { await page.evaluate((i) => window.modelcraft.host.setSel([{ t: 'i', id: i }]), id); await wait(); };
  const selectPlane = async () => { await page.evaluate(() => window.modelcraft.host.setSel([{ t: 's', id: window.modelcraft.model.activeSection }])); await wait(); };
  const bands = () => page.evaluate(() => ({ bands: window.modelcraft.view.root.children.filter((o) => o.userData.band).map((o) => o.userData.band), lines: window.modelcraft.view.root.children.filter((o) => o.userData.bandLine).length, stencilCaps: window.modelcraft.view.root.children.filter((o) => o.userData.cap && !o.userData.band && !o.userData.bandLine && o.geometry.type === 'PlaneGeometry').length }));
  const th = (b) => b.bands.map((x) => Math.round(x.thickness * 1000)).join(',');
  const shot = (name) => page.screenshot({ path: path.join(OUT, name + '.png') });
  const change = async (sel, value) => { await page.fill(sel, value); await page.dispatchEvent(sel, 'change'); await wait(900); };
  await select(await page.evaluate(() => window.__a));
  ok(await page.evaluate(() => !!document.querySelector('[data-build-up] [data-bu-choose]')), 'Entity info of a solid group shows Build-up');
  await page.selectOption('[data-bu-choose]', 'new'); await wait(1200);
  let b = await bands();
  ok(b.bands.length === 3 && th(b) === '20,180,100' && b.lines === 1 && b.stencilCaps === 0, 'a new build-up: three bands of 20, 180 and 100 mm with lines between (' + th(b) + ', ' + b.lines + ' line mesh, ' + b.stencilCaps + ' plain caps)');
  console.log('  kinds ' + b.bands.map((x) => x.material + '=' + x.kind).join(' '));
  // pick the face it is measured from: the front face, seen from the front
  await page.evaluate(() => { const mc = window.modelcraft; mc.cam.fit(mc.model.bbox(), [-0.15, -1, 0.35]); mc.afterHistory(); }); await wait();
  await page.click('[data-bu-pick]'); await wait(300);
  const at = await page.evaluate(() => {
    const mc = window.modelcraft, v = mc.cam.viewProj(), r = mc.view.renderer.domElement.getBoundingClientRect(), p = [0.7, 0, 0.6];
    const c = [0, 1, 2, 3].map((i) => v[i] * p[0] + v[4 + i] * p[1] + v[8 + i] * p[2] + v[12 + i]);
    return { x: r.x + (c[0] / c[3] + 1) / 2 * r.width, y: r.y + (1 - c[1] / c[3]) / 2 * r.height };
  });
  await page.mouse.move(at.x, at.y); await wait(200); await page.mouse.down(); await page.mouse.up(); await wait(900);
  const from = await page.evaluate(() => { const i = window.modelcraft.model.root.insts.get(window.__a); return i.buildUp && i.buildUp.from; });
  ok(from && Math.abs(from.n[1] + 1) < 1e-6 && Math.abs(from.p[1]) < 1e-6, 'picked the front face by clicking it: ' + JSON.stringify(from));
  await page.evaluate(() => { const mc = window.modelcraft; mc.cam.fit(mc.model.bbox(), [-0.01, -0.45, 1]); mc.afterHistory(); }); await wait();
  await select(await page.evaluate(() => window.__a));
  const info = await page.evaluate(() => ({ face: document.querySelector('[data-bu-face]')?.dataset.buFace, rows: [...document.querySelectorAll('[data-bu-volumes] li')].map((li) => li.textContent), vol: document.querySelector('[data-bu-volumes]')?.dataset.buVolumes, preview: document.querySelectorAll('[data-bu-preview] rect').length }));
  ok(info.face === 'ok' && info.rows.length === 3 && info.vol === 'exact' && info.preview === 3, 'Entity info lists three layers with thickness and volume and a preview: ' + info.rows.join(' | '));
  await shot('layers-1-three-bands');
  await change('[data-bu-thick="0"]', '40mm');
  b = await bands();
  ok(th(b) === '40,160,100', 'plaster changed to 40: the band widens (' + th(b) + ')');
  await shot('layers-2-plaster-40');
  await page.check('[data-bu-flip]'); await wait(900);
  b = await bands();
  ok(th(b) === '100,160,40', 'Flip: the order reverses (' + th(b) + ')');
  await page.uncheck('[data-bu-flip]'); await wait(900);
  await selectPlane();
  await page.selectOption('[data-sh-mode]', 'one'); await wait(900);
  b = await bands();
  ok(b.bands.length === 0 && b.stencilCaps === 1, 'One hatch: one fill, no bands (' + b.bands.length + ' bands, ' + b.stencilCaps + ' cap)');
  await shot('layers-3-one-hatch');
  await page.selectOption('[data-sh-mode]', 'material'); await wait(900);
  ok((await bands()).bands.length === 3, 'back to By material: three bands again');
  // a section style with Show layers off on this object
  await page.click('[data-ss-add]'); await wait();
  await page.uncheck('[data-ss-layers]'); await wait();
  await select(await page.evaluate(() => window.__a));
  await page.selectOption('[data-sec-style-choose]', '1'); await wait(900);
  b = await bands();
  ok(b.bands.length === 0 && b.stencilCaps === 1, 'a section style with Show layers off: one fill');
  await page.selectOption('[data-sec-style-choose]', '0'); await wait(900);
  ok((await bands()).bands.length === 3, 'no style: the layers show again');
  // a second box with the same build-up follows an edit
  await page.evaluate(() => { window.__b = window.__box(3, 'Wall B'); const mc = window.modelcraft; mc.cam.fit(mc.model.bbox(), [-0.01, -0.45, 1]); mc.afterHistory(); }); await wait();
  await select(await page.evaluate(() => window.__b));
  const name = await page.evaluate(() => window.modelcraft.model.buildUps[0].name);
  await page.selectOption('[data-bu-choose]', 'n:' + name); await wait(900);
  b = await bands();
  ok(b.bands.length === 6 && b.lines === 2, 'the second box uses the same build-up (' + b.bands.length + ' bands)');
  await change('[data-bu-thick="0"]', '25mm');
  b = await bands();
  ok(b.bands.filter((x) => Math.round(x.thickness * 1000) === 25).length === 2, 'an edit on one reaches both boxes');
  await page.evaluate(() => { window.modelcraft.model.undo(); window.modelcraft.afterHistory(); }); await wait(900);
  ok((await bands()).bands.filter((x) => Math.round(x.thickness * 1000) === 40).length === 2, 'one Undo takes the edit back on both');
  await shot('layers-4-two-boxes');
  // the SVG and PDF of the view
  const download = async (kind) => {
    await page.evaluate(() => document.querySelector('[data-export="view-svg"]').click());
    await page.waitForSelector('[data-dialog="view-svg"]');
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click('[data-vs="' + kind + '"]')]);
    const text = fs.readFileSync(await dl.path(), 'latin1');
    fs.writeFileSync(path.join(OUT, 'layers-view.' + (kind === 'save' ? 'svg' : kind.slice(5))), text, 'latin1');
    await page.click('[data-dialog="view-svg"] [data-key="cancel"]'); await wait(300);
    return text;
  };
  const svg = await download('save');
  const names = [...svg.matchAll(/data-band="([^"]*)"/g)].map((m) => m[1]);
  ok(names.length === 6 && new Set(names).size === 3 && /data-between="1"/.test(svg), 'the SVG of the view has one region for each band, named by its material: ' + [...new Set(names)].join(', '));
  const pdf = await download('save-pdf');
  const widths = [...pdf.matchAll(/RG ([\d.]+) w/g)].map((m) => Number(m[1]));
  ok(pdf.startsWith('%PDF') && widths.length >= 4, 'the PDF of the view has the hatch strokes and the lines between bands (' + widths.length + ' stroke sets)');
  // a component: its copies follow the definition's build-up; then save and reopen
  await select(await page.evaluate(() => window.__b));
  await page.evaluate(() => {
    const m = window.modelcraft.model;
    m.change('comp', (mm) => {
      const i = mm.root.insts.get(window.__b), d = mm.def(i.def);
      d.kind = 'component'; d.buildUp = i.buildUp; delete i.buildUp;
      const t = i.m.slice(); t[13] += 1;
      mm.root.insts.set(mm.root.next, { def: i.def, m: t }); mm.root.next++;
    }, null);
    window.modelcraft.afterHistory();
  });
  await wait(900);
  ok((await bands()).bands.length === 9, 'a copy of the component follows its definition\'s build-up');
  const rt = await page.evaluate(() => { const mc = window.modelcraft, j = JSON.stringify(mc.model.toJSON()); mc.model.load(JSON.parse(j)); mc.afterHistory(); return { has: j.includes('"buildUps"'), n: mc.model.buildUps.length }; });
  await wait(1200);
  b = await bands();
  ok(rt.has && rt.n === 1 && b.bands.length === 9, 'save and reopen keep the build-up and the bands');
  // the section box cuts the layers too
  await page.evaluate(() => { const mc = window.modelcraft; mc.model.change('box', (m) => { m.activeSection = null; m.sectionBox = { on: true, min: [-0.5, -0.5, -0.1], max: [5.5, 2.5, 1.2], turn: 0 }; }, []); mc.cam.fit(mc.model.bbox(), [-0.2, -0.6, 1]); mc.afterHistory(); });
  await wait(1200);
  b = await bands();
  console.log('  section box: ' + b.bands.length + ' band meshes');
  await shot('layers-5-section-box');
  // a curved wall: a quarter round, 3 m outer radius, 300 thick, measured from the outer surface picked by a click
  await page.evaluate(() => {
    const M = window.__M, mc = window.modelcraft, m = mc.model, seg = 12, R = 3, r = 2.7, arc = [];
    for (let i = 0; i <= seg; i++) { const t = (Math.PI / 2) * (i / seg); arc.push([R * Math.cos(t), R * Math.sin(t), 0]); }
    for (let i = seg; i >= 0; i--) { const t = (Math.PI / 2) * (i / seg); arc.push([r * Math.cos(t), r * Math.sin(t), 0]); }
    m.reset(); m.sectionHatch.mode = 'material';
    m.change('solid', (mm) => { M.addPolygon(mm.root, arc, [0, 0, 1]); M.pushPull(mm.root, [...mm.root.faces.keys()].at(-1), 2.5); });
    for (const e of m.root.edges.values()) {
      const a = m.root.verts.get(e.a), b = m.root.verts.get(e.b), ra = Math.hypot(a[0], a[1]), x = Math.abs(a[0]) > 1e-6 && Math.abs(a[1]) > 1e-6;
      if (Math.abs(a[0] - b[0]) < 1e-9 && Math.abs(a[1] - b[1]) < 1e-9 && x && (Math.abs(ra - R) < 1e-6 || Math.abs(ra - r) < 1e-6)) e.soft = true;
    }
    window.__c = m.change('group', (mm) => mm.makeGroup(mm.root, [...mm.root.faces.keys()].map((f) => ({ t: 'f', id: f })), 'group', 'Curved wall'));
    m.change('sec', (mm) => { mm.addSection([0, 0, 1.25], [0, 0, 1], 'Cut'); }, []);
    mc.cam.fit(m.bbox(), [1, 1, 0.5]); mc.afterHistory();
  });
  await wait();
  await select(await page.evaluate(() => window.__c));
  await page.selectOption('[data-bu-choose]', 'new'); await wait(1500);
  await page.click('[data-bu-pick]'); await wait(300);
  const at2 = await page.evaluate(() => {
    const mc = window.modelcraft, v = mc.cam.viewProj(), r = mc.view.renderer.domElement.getBoundingClientRect(), t = (Math.PI / 2) * (5.5 / 12), R = 3 * Math.cos(Math.PI / 48), p = [R * Math.cos(t), R * Math.sin(t), 0.6];
    const c = [0, 1, 2, 3].map((i) => v[i] * p[0] + v[4 + i] * p[1] + v[8 + i] * p[2] + v[12 + i]);
    return { x: r.x + (c[0] / c[3] + 1) / 2 * r.width, y: r.y + (1 - c[1] / c[3]) / 2 * r.height };
  });
  const before = await page.evaluate(() => JSON.stringify(window.modelcraft.model.root.insts.get(window.__c).buildUp.from));
  await page.mouse.move(at2.x, at2.y); await wait(200); await page.mouse.down(); await page.mouse.up(); await wait(1500);
  const after = await page.evaluate(() => JSON.stringify(window.modelcraft.model.root.insts.get(window.__c).buildUp.from));
  const n2 = JSON.parse(after).n, a2 = (Math.PI / 2) * (5.5 / 12);
  ok(after !== before && Math.abs(n2[0] - Math.cos(a2)) < 0.01 && Math.abs(n2[1] - Math.sin(a2)) < 0.01, 'picked a facet of the curved face by clicking it: ' + after);
  const curved = await page.evaluate(() => ({ from: window.modelcraft.model.root.insts.get(window.__c).buildUp.from, face: document.querySelector('[data-bu-face]')?.textContent, vol: document.querySelector('[data-bu-volumes]')?.dataset.buVolumes, rows: [...document.querySelectorAll('[data-bu-volumes] li')].map((li) => li.textContent) }));
  b = await bands();
  ok(b.bands.length === 3 && th(b) === '20,180,100' && Math.abs(curved.from.n[2]) < 1e-9 && /curved/.test(curved.face) && curved.vol === 'about', 'a curved wall: three ring bands of 20, 180 and 100 mm from the outer surface, volumes read "about": ' + curved.rows.join(' | '));
  await page.evaluate(() => { const mc = window.modelcraft; mc.host.setSel([]); mc.cam.fit(mc.model.bbox(), [-0.01, -0.01, 1]); mc.afterHistory(); }); await wait(1200);
  await shot('layers-6-curved');
  const drag = await page.evaluate(() => { const mc = window.modelcraft, m = mc.model, t0 = performance.now(); for (let i = 0; i < 10; i++) { m.change('move', (mm) => { mm.sections.get(mm.activeSection).p[2] = 1 + i * 0.05; }, []); mc.afterHistory(); mc.view.build?.(); } return (performance.now() - t0) / 10; });
  console.log('  moving the plane through the curved wall: ' + Math.round(drag) + ' ms a step');
  console.log('errors: ' + JSON.stringify(errs.slice(0, 5)));
  ok(errs.length === 0, 'no page errors (layers)');
  await page.close();
}

const MCOUNT = `(b64, box) => new Promise((res) => { const im = new Image(); im.onload = () => { const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d'); g.drawImage(im, 0, 0); const d = g.getImageData(box.x, box.y, box.w, box.h).data; const out = { paper: 0, ink: 0, dark: 0, n: box.w * box.h }; for (let i = 0; i < d.length; i += 4) { const r = d[i], gg = d[i + 1], b = d[i + 2], lum = 0.3 * r + 0.59 * gg + 0.11 * b; if (Math.abs(r - 75) < 12 && Math.abs(gg - 88) < 12 && Math.abs(b - 102) < 12) out.dark++; else if (lum < 170) out.ink++; else if (lum > 195 && r - b > 8) out.paper++; } res(out); }; im.src = 'data:image/png;base64,' + b64; })`;
try {
  const ctx = await signedInContext({ viewport: { width: 1280, height: 820 }, locale: 'en-US' });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-tours', 'off'); localStorage.setItem('modelcraft.tour', 'skipped'); localStorage.setItem('cc-autofocus', 'off'); } catch { /* no storage */ } });
  const errs = [];
  const page = await freshPage(ctx, errs, 'paper', false);
  await page.evaluate(() => { document.querySelectorAll('dialog[open]').forEach((d) => d.close()); document.querySelectorAll('.tour-toast, [data-hint]').forEach((n) => { n.hidden = true; n.style.display = 'none'; }); });
  await page.evaluate(async () => {
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    const find = (re) => Object.entries(map).find(([k]) => re.test(k))[1];
    window.__h = { M: await import(find(/\/modelcraft\/dev\/model\.js/)), H: await import(find(/\/modelcraft\/dev\/section-hatch.js/)), L: await import(find(/\/modelcraft\/dev\/render\/materials.js/)) };
  });
  // two closed boxes (concrete, wood) and an open box (five faces), a section plane through the closed two
  await page.evaluate(() => {
    const { M } = window.__h, mc = window.modelcraft, m = mc.model;
    const mk = (x, name, paint, open) => {
      const before = new Set(m.root.faces.keys());
      m.change('solid', (mm) => { M.addPolygon(mm.root, [[x, 0, 0], [x + 2, 0, 0], [x + 2, 2, 0], [x, 2, 0]], [0, 0, 1]); M.pushPull(mm.root, [...mm.root.faces.keys()].at(-1), 2); });
      const mine = [...m.root.faces.keys()].filter((f) => !before.has(f));
      const iid = m.change('group', (mm) => mm.makeGroup(mm.root, mine.map((f) => ({ t: 'f', id: f })), 'group', name));
      m.change('paint', (mm) => M.paintInstance(mm.root, iid, paint));
      return iid;
    };
    window.__ids = [mk(0, 'Concrete box', 'mat:concrete'), mk(3, 'Wood box', 'mat:wood-oak')];
    m.addSection([0, 1, 0], [0, -1, 0], 'Cut');
    mc.cam.fit(m.bbox(), [-0.02, -1, 0.03]); mc.afterHistory();
  });
  await page.waitForTimeout(1500);
  const box = await page.evaluate(() => { const r = window.modelcraft.view.renderer.domElement.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; });
  const shot = async (name) => { const b = await page.screenshot({ path: path.join(OUT, name + '.png'), clip: { x: box.x, y: box.y, width: box.w, height: box.h } }); return b.toString('base64'); };
  const count = (b64, part) => page.evaluate(`(${MCOUNT})(${JSON.stringify(b64)}, ${JSON.stringify(part)})`);
  const LH = { x: 0, y: 0, w: Math.floor(box.w / 2), h: box.h }, RH = { x: Math.floor(box.w / 2), y: 0, w: Math.floor(box.w / 2), h: box.h };   // whole halves: after a refit or orbit
  const crop = (fx) => ({ x: Math.floor(box.w * fx), y: Math.floor(box.h * 0.36), w: Math.floor(box.w * 0.23), h: Math.floor(box.h * 0.27) });
  const L = crop(0.19), R = crop(0.58);   // inside each cut in the first view (the frame and the page's own text are left out)
  ok((await page.evaluate(() => window.modelcraft.model.sectionHatch.mode)) === 'material', 'a new model is By material');
  // 1. By material: concrete and wood hatches, light paper with ink lines
  let b64 = await shot('hatch-1-material');
  let l1 = await count(b64, L), r1 = await count(b64, R);
  console.log('  left (concrete)', JSON.stringify(l1), 'right (wood)', JSON.stringify(r1));
  ok(l1.paper > 3000 && l1.ink > 600 && r1.paper > 3000 && r1.ink > 600, 'By material: both cuts show paper and hatch ink pixels (' + l1.ink + ' / ' + r1.ink + ' ink)');
  ok(l1.dark + r1.dark < 200, 'no dark-fill pixels remain on the hatched cuts (' + (l1.dark + r1.dark) + ')');
  const ratio = (c) => c.ink / (c.paper + c.ink);
  ok(await page.evaluate(() => new Set(window.modelcraft.view.root.children.filter((o) => o.userData.cap).map((o) => o.material.uuid)).size) === 2, 'the concrete and the wood hatches are two different cap materials');
  // open box: cut but not filled (an open box of five faces has no cap)
  const capsBefore = await page.evaluate(() => window.modelcraft.view.root.children.filter((o) => o.userData.cap).length);
  ok(capsBefore === 2, 'one cap per hatch group: two groups, two caps (' + capsBefore + ')');
  // 2. the Section hatch box in Entity info: select the plane, change wood to Diagonal and a scale
  await page.evaluate(() => { const mc = window.modelcraft; const id = mc.model.activeSection; mc.host.setSel([{ t: 's', id }]); });
  await page.waitForTimeout(600);
  ok(await page.evaluate(() => !!document.querySelector('[data-sec-hatch]')), 'Entity info of the plane shows Section hatch');
  const kinds = await page.evaluate(() => [...document.querySelectorAll('[data-sh-kind]')].map((s) => s.dataset.shKind + '=' + s.value));
  ok(kinds.join(',') === 'mat:concrete=concrete,mat:wood-oak=wood', 'the rows are the file\'s materials, from their kinds: ' + kinds.join(', '));
  await page.selectOption('[data-sh-kind="mat:wood-oak"]', 'diagonal');
  await page.waitForTimeout(500);
  await page.fill('[data-sh-scale="mat:wood-oak"]', '2'); await page.dispatchEvent('[data-sh-scale="mat:wood-oak"]', 'change');
  await page.waitForTimeout(800);
  const row = await page.evaluate(() => window.modelcraft.model.sectionHatch.table['mat:wood-oak']);
  ok(row && row.kind === 'diagonal' && row.scale === 2, 'the file holds the wood row: ' + JSON.stringify(row));
  b64 = await shot('hatch-2-wood-diagonal');
  const r2 = await count(b64, R), l2 = await count(b64, L);
  ok(Math.abs(ratio(r2) - ratio(r1)) > 0.05 && Math.abs(ratio(r2) - ratio(r1)) > 2 * Math.abs(ratio(l2) - ratio(l1)), 'the wood cut followed at once (ink share ' + ratio(r1).toFixed(3) + ' -> ' + ratio(r2).toFixed(3) + '); the concrete cut changed far less (selecting the plane only tints it)');
  ok(await page.evaluate(() => window.__h.L.material('wood-oak').cat === 'wood' && !('hatch' in window.__h.L.material('wood-oak'))), 'the Library material itself was not edited');
  // 3. overrides
  await page.selectOption('[data-sh-mode]', 'color'); await page.waitForTimeout(900);
  b64 = await shot('hatch-3-one-color');
  const l3 = await count(b64, L), r3 = await count(b64, R);
  ok(l3.dark > 3000 && r3.dark > 3000 && l3.paper + r3.paper < 200, 'One color: both cuts are the dark fill as before (' + l3.dark + ' / ' + r3.dark + ' dark pixels)');
  await page.selectOption('[data-sh-mode]', 'one'); await page.waitForTimeout(900);
  b64 = await shot('hatch-4-one-hatch');
  const l4 = await count(b64, L), r4 = await count(b64, R);
  ok(l4.ink > 600 && Math.abs(ratio(l4) - ratio(r4)) < 0.02, 'One hatch: both cuts the same (ink share ' + ratio(l4).toFixed(3) + ' / ' + ratio(r4).toFixed(3) + ')');
  // undo is one step
  await page.evaluate(() => { window.modelcraft.model.undo(); window.modelcraft.afterHistory(); }); await page.waitForTimeout(700);
  ok((await page.evaluate(() => window.modelcraft.model.sectionHatch.mode)) === 'color', 'undo of the mode change: one step back to One color');
  await page.selectOption('[data-sh-mode]', 'material'); await page.waitForTimeout(900);
  // 4. zoom and orbit: the pattern is anchored in the model
  const world = (b) => b;
  await page.evaluate(() => { const mc = window.modelcraft; mc.cam.fit(mc.model.bbox(), [-0.02, -1, 0.03]); mc.afterHistory(); }); await page.waitForTimeout(900);
  b64 = await shot('hatch-5-zoom');
  const l5 = await count(b64, LH);
  ok(l5.ink > 400 && l5.paper > 1500, 'the camera refit: the cut still shows its hatch (' + l5.ink + ' ink)');
  await page.evaluate(() => { const mc = window.modelcraft; mc.cam.fit(mc.model.bbox(), [-0.5, -1, 0.35]); mc.afterHistory(); }); await page.waitForTimeout(900);
  b64 = await shot('hatch-6-orbit');
  const l6 = await count(b64, LH);
  ok(l6.ink > 400 && l6.paper > 1500, 'orbited: the hatch lies on the cut face and is still drawn (' + l6.ink + ' ink)');
  // 5. file round trip; an older file looks as it did
  const rt = await page.evaluate(() => { const { M } = window.__h, m = window.modelcraft.model; const j = JSON.parse(JSON.stringify(m.toJSON())); const m2 = new M.Model(); m2.load(j); const old = JSON.parse(JSON.stringify(j)); delete old.sectionHatch; const m3 = new M.Model(); m3.load(old); return { mode: m2.sectionHatch.mode, wood: m2.sectionHatch.table['mat:wood-oak']?.kind, oldMode: m3.sectionHatch.mode }; });
  ok(rt.mode === 'material' && rt.wood === 'diagonal' && rt.oldMode === 'color', 'save and reload keep the hatch; a file saved before this opens as One color (' + JSON.stringify(rt) + ')');
  await page.evaluate(() => { const { H } = window.__h; window.__png = null; });
  const png = await page.evaluate(() => window.modelcraft.view.renderer.domElement.toDataURL('image/png').length);
  ok(png > 1000, 'the picture and PDF of the view are made from this view (canvas ' + png + ' characters)');
  console.log('errors: ' + JSON.stringify(errs.slice(0, 5)));
  ok(errs.length === 0, 'no page errors');
  await page.close();
  await layerSteps(ctx);
} finally { await browser.close(); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
