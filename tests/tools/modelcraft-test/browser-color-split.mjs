#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-color-split.mjs — Split by color (0.16 MW.1426) on /lab/modelcraft and /lab/partcraft, real clicks, the downloads
 * read back. ModelCraft: a 40 mm cube with a painted red disc, preview, pieces apart, Split, 3MF and files per color, Undo,
 * paint more and Update, delete the pieces, a piece too big for the bed. PartCraft: a block with one face blue, a cylinder
 * with its round wall colored.
 *   tools/gpu-remote/run.sh --session mw1426 --lab -- tools/modelcraft-test/browser-color-split.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(HERE, '../../tmp/shots/color-split');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const unzip = (b) => { const out = {}; let o = 0; while (o + 30 <= b.length && b.readUInt32LE(o) === 0x04034b50) { const cs = b.readUInt32LE(o + 18), nl = b.readUInt16LE(o + 26), xl = b.readUInt16LE(o + 28); out[b.subarray(o + 30, o + 30 + nl).toString()] = b.subarray(o + 30 + nl + xl, o + 30 + nl + xl + cs); o += 30 + nl + xl + cs; } return out; };

const browser = await launch({ webgl: true });
const problems = [];
const open = async (app) => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US', acceptDownloads: true });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); } catch { /* no storage */ } });
  const page = await ctx.newPage();
  page.setDefaultTimeout(45000);
  page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push(app + ' console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push(app + ' pageerror: ' + e.message));
  await page.goto(BASE + '/lab/' + app + '?space=paper', { waitUntil: 'networkidle' });
  return page;
};
const got = async (page, act) => { const [d] = await Promise.all([page.waitForEvent('download'), act()]); return { name: d.suggestedFilename(), data: fs.readFileSync(await d.path()) }; };
const pieces = (page, root) => page.$$eval(root + ' [data-cs-piece]', (n) => n.map((x) => ({ color: x.dataset.csPiece, v: Number(x.dataset.csVolume), text: x.textContent })));
const check3mf = (file, colors, what) => {
  const x = unzip(file.data)['3D/3dmodel.model']?.toString() || '';
  const bases = [...x.matchAll(/displaycolor="(#[0-9A-F]{6})FF"/g)].map((m) => m[1].toLowerCase());
  const objs = [...x.matchAll(/<object id="\d+" type="model" name="([^"]*)" pid="1" pindex="(\d+)"/g)].map((m) => bases[+m[2]]);
  ok(objs.length === colors.length && colors.every((c) => objs.includes(c)), `${what}: ${file.name} has ${objs.length} objects in ${objs.join(' ')}`);
};

// ---------------------------------------------------------------- ModelCraft
async function modelcraft() {
  console.log('\n== ModelCraft');
  const page = await open('modelcraft');
  const wait = (ms = 500) => page.waitForTimeout(ms);
  await page.waitForFunction(() => window.modelcraft);
  console.log(await machine(page));
  /** A 40 mm cube as a fine mesh, a disc of radius r mm on its top painted red (corner colors, as the brush writes them). */
  const paintCube = (r, add = true) => page.evaluate(async ({ r, add }) => {
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    const { Mesh } = await import(Object.entries(map).find(([k]) => /\/modelcraft\/dev\/mesh\.js/.test(k))?.[1] || '/assets/apps/modelcraft/dev/mesh.js');
    const mc = window.modelcraft, N = 40, S = 0.04, pts = [], faces = [], at = new Map();
    const vid = (p) => { const k = p.map((v) => Math.round(v * 1e6)).join(); if (!at.has(k)) { at.set(k, pts.length); pts.push(p); } return at.get(k); };
    for (let f = 0; f < 6; f++) {
      const ax = f >> 1, up = f & 1, u = (ax + 1) % 3, v = (ax + 2) % 3;
      for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
        let q = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map(([a, b]) => { const p = [0, 0, 0]; p[ax] = up ? S : 0; p[u] = S * a / N; p[v] = S * b / N; return vid(p); });
        if (!up) q = q.reverse();
        faces.push(q);
      }
    }
    const paint = (mesh) => {
      if (!mesh.hasAttr('color')) mesh.addAttr('color', 'corner', 4, 'f32', 1);
      for (let h = 0; h < mesh.nh; h++) {
        const vv = mesh.hV[h], x = mesh.P[vv * 3] - S / 2, y = mesh.P[vv * 3 + 1] - S / 2, z = mesh.P[vv * 3 + 2];
        if (Math.abs(z - S) < 1e-7 && Math.hypot(x, y) <= r / 1000 + 1e-9) [1, 0, 0, 1].forEach((c, k) => mesh.setAttr('color', h, c, k));
      }
    };
    if (!add) {
      const def = [...mc.model.defs.values()].find((d) => d.name === 'Painted');
      mc.model.change('paint more', () => {
        const m = def.mesh, a = m.attrArray('color');
        for (let h = 0; h < m.nh; h++) {
          const vv = m.hV[h], x = m.P[vv * 3] - S / 2, y = m.P[vv * 3 + 1] - S / 2, z = m.P[vv * 3 + 2];
          if (Math.abs(z - S) < 1e-7 && Math.hypot(x, y) <= r / 1000 + 1e-9) { a[h * 4] = 1; a[h * 4 + 1] = 0; a[h * 4 + 2] = 0; a[h * 4 + 3] = 1; }
        }
        def.rev++;
      });
      return null;
    }
    const mesh = Mesh.fromLists(pts, faces);
    mesh.addAttr('color', 'corner', 4, 'f32', 1);
    const a = mesh.attrArray('color');
    for (let h = 0; h < mesh.nh; h++) {
      const vv = mesh.hV[h], x = mesh.P[vv * 3] - S / 2, y = mesh.P[vv * 3 + 1] - S / 2, z = mesh.P[vv * 3 + 2];
      if (Math.abs(z - S) < 1e-7 && Math.hypot(x, y) <= r / 1000 + 1e-9) { a[h * 4 + 1] = 0; a[h * 4 + 2] = 0; }
    }
    let id;
    mc.model.change('painted cube', (m) => { m.root.insts.clear(); m.root.edges.clear(); m.root.faces.clear(); const d = m.newMeshDef(mesh, 'Painted'); id = m.place(m.root, d.id, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); });
    mc.host.changed?.(); mc.host.setSel([{ t: 'i', id }]);
    const h = document.querySelector('[data-hint]'); if (h) h.hidden = true;
    return id;
  }, { r, add });
  const insts = () => page.evaluate(() => { const m = window.modelcraft.model; return [...m.root.insts].map(([id, i]) => ({ id, name: i.name || m.def(i.def).name, color: i.color || null, hidden: !!i.hidden, piece: i.colorSplit?.id || null })); });
  const panel = '[data-ptool="colorsplit"]';
  const openTool = async () => {
    await page.click('[data-export-menu] > summary');
    await page.click('[data-export="print3d"]');
    await page.waitForSelector('dialog.mc-dialog [data-print-ok]');
    await page.click('dialog.mc-dialog [data-prep-tools] button[data-key="tool:colorsplit"]');
    await page.waitForSelector(panel + ':not([hidden]) [data-cs-colors]');
  };
  const typeNum = async (name, v) => { await page.fill(`${panel} [data-cs-input="${name}"]`, String(v)); await page.press(`${panel} [data-cs-input="${name}"]`, 'Tab'); await wait(300); };
  const preview = async () => { await page.click(`${panel} [data-cs-act="preview"]`); await page.waitForSelector(`${panel} [data-cs-piece]`); await wait(300); return pieces(page, panel); };

  const src = await paintCube(8);
  await page.click('[data-act="extents"]').catch(() => {});
  await wait();
  await openTool();
  ok((await page.$$eval(panel + ' [data-cs-color]', (n) => n.length)) === 2, 'the panel lists two colors');
  await typeNum('depth', 2);
  let p = await preview();
  const red = p.find((x) => x.color === '#ff0000'), white = p.find((x) => x.color === '#ffffff');
  ok(p.length === 2 && red && white && Math.abs(red.v / 2 - Math.PI * 64) < Math.PI * 64 * 0.08, `preview: red ${red?.v.toFixed(1)} mm³ (area ${(red?.v / 2).toFixed(1)} × 2), white ${white?.v.toFixed(1)}`);
  ok(Math.abs(red.v + white.v - 64000) < 64, `the two sum to the cube: ${(red.v + white.v).toFixed(2)} of 64000`);
  await page.mouse.move(900, 500); for (let k = 0; k < 6; k++) { await page.mouse.wheel(0, 200); await wait(120); }
  await page.fill(`${panel} [data-cs-apart]`, '60'); await wait(700);
  const layers = await page.evaluate(() => window.modelcraft.view.scene.getObjectByName('print-tools').children.length);
  ok(layers >= 2, `pieces apart draws ${layers} layers`);
  await page.screenshot({ path: path.join(OUT, '01-mc-apart.png') });
  await page.fill(`${panel} [data-cs-apart]`, '0'); await wait(300);

  const mf = await got(page, () => page.click(`${panel} [data-cs-act="3mf"]`));
  check3mf(mf, ['#ffffff', '#ff0000'], 'ModelCraft 3MF');
  const zip = await got(page, () => page.click(`${panel} [data-cs-act="files"]`));
  const names = Object.keys(unzip(zip.data));
  ok(names.length === 2 && names.every((n) => n.endsWith('.stl')) && names.some((n) => /Red/.test(n)), `one file per color: ${names.join(', ')}`);

  await page.click(`${panel} [data-cs-act="apply"]`); await wait(1200);
  let i = await insts();
  ok(i.length === 3 && i.find((x) => x.id === src)?.hidden && i.filter((x) => x.piece).map((x) => x.name).sort().join() === 'Red,White', 'Split: two objects named Red and White, the source hidden: ' + JSON.stringify(i));
  await page.screenshot({ path: path.join(OUT, '02-mc-split.png') });
  await page.evaluate(() => { const mc = window.modelcraft; mc.model.undo(); mc.host.setSel([]); mc.host.changed?.(); });
  await wait();
  i = await insts();
  ok(i.length === 1 && !i[0].hidden, 'one Undo brings the source back');
  await page.evaluate(() => { const mc = window.modelcraft; mc.model.redo(); mc.host.changed?.(); });

  // paint more red on the source, shown again, and Update
  await page.evaluate((id) => { const mc = window.modelcraft; mc.model.change('show', (m) => { delete m.root.insts.get(id).hidden; }); mc.host.setSel([{ t: 'i', id }]); mc.host.changed?.(); }, src);
  await paintCube(12, false);
  await wait(900);
  const btn = await page.textContent(`${panel} [data-cs-act="apply"]`);
  ok(/Update/.test(btn), 'with the source picked the button says ' + btn);
  await page.click(`${panel} [data-cs-act="apply"]`); await wait(1200);
  i = await insts();
  const up = i.filter((x) => x.piece);
  ok(i.length === 3 && up.map((x) => x.name).sort().join() === 'Red,White' && i.find((x) => x.id === src).hidden, 'Update: still two objects with the same names, source hidden');
  await wait(900);
  p = await preview();
  const red2 = p.find((x) => x.color === '#ff0000');
  ok(red2.v > red.v * 1.8, `the red piece grew: ${red.v.toFixed(0)} to ${red2.v.toFixed(0)} mm³`);
  // delete the pieces: the source shows again
  await page.evaluate(() => { const mc = window.modelcraft; mc.model.change('delete', (m) => { for (const [id, x] of [...m.root.insts]) if (x.colorSplit) m.root.insts.delete(id); }); mc.host.setSel([]); mc.host.changed?.(); });
  i = await insts();
  ok(i.length === 1 && !i[0].hidden, 'deleting the pieces shows the source again');

  // too big for the bed: Fit to the printer
  await page.evaluate((id) => { const mc = window.modelcraft; mc.model.change('bigger', (m) => { m.root.insts.get(id).m = [8, 0, 0, 0, 0, 8, 0, 0, 0, 0, 8, 0, 0, 0, 0, 1]; }); mc.host.setSel([{ t: 'i', id }]); mc.host.changed?.(); }, src);
  await wait(900);
  await preview();
  const fits = await page.$$eval(panel + ' [data-cs-act="fit"]', (n) => n.map((x) => x.textContent));
  ok(fits.length >= 1, 'a 320 mm piece is called too big: ' + fits.join(' | '));
  await page.click(`${panel} [data-cs-act="fit"]`);
  await wait(2500);
  console.log('    card: ' + (await page.evaluate(() => { const c = document.querySelector('[data-ptool]'); return c.dataset.ptool + ' hidden=' + c.hidden + ' ' + [...c.querySelectorAll('[data-ptool-result]')].map((x) => x.dataset.ptoolResult).join() + ' ' + [...c.querySelectorAll('button')].map((b) => (b.dataset.ptoolAct || b.dataset.csAct || '') + (b.disabled ? '(off)' : '')).join() + ' | ' + document.querySelector('[data-msg]')?.textContent + ' | sel ' + window.modelcraft.host.sel.map((x) => x.t + x.id).join(); })));
  await page.screenshot({ path: path.join(OUT, '03-mc-fit.png') });
  await page.waitForSelector('[data-ptool="split"] [data-ptool-act="split-apply"]:not([disabled])');
  await page.screenshot({ path: path.join(OUT, '03-mc-fit.png') });
  await page.click('[data-ptool="split"] [data-ptool-act="split-apply"]');
  await page.waitForFunction(() => window.modelcraft.model.root.insts.size > 3, null, { timeout: 90000 });
  i = await insts();
  ok(i.filter((x) => x.piece).length > 2 && i.find((x) => x.id === src).hidden, `Split for printing cut it into parts that stay pieces (${i.length - 1} objects), the source stays hidden`);
  await page.context().close();
}

// ---------------------------------------------------------------- PartCraft
async function partcraft() {
  console.log('\n== PartCraft');
  const page = await open('partcraft');
  const wait = (ms = 500) => page.waitForTimeout(ms);
  await page.waitForFunction(() => window.partcraft && window.partcraft.regen);
  await page.evaluate(() => window.partcraft.built());
  const load = async (json) => { await page.evaluate((j) => window.partcraft.openText(j, 'Cube.partcraft.json'), json); await wait(300); await page.evaluate(() => window.partcraft.built()); await wait(800); };
  const make = (kind) => page.evaluate(async (kind) => {
    const dev = '/assets/apps/partcraft/dev/';
    const P = await import(dev + 'part.js'), S = await import(dev + 'sketch.js');
    const p = P.newPart(kind), sk = S.newSketch();
    if (kind === 'box') S.addRect(sk, [-10, -10], [10, 10]); else S.addCircle(sk, [0, 0], 10);
    const f = P.addFeature(p, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
    P.addFeature(p, 'extrude', { sketch: f.id, op: 'add', end: 'blind', depth: 20 });
    return P.toJSON(p);
  }, kind);
  /** Color the faces `pick` chooses blue, by name, as the Color choice keeps them. */
  const colorFaces = async (json, side) => {
    await load(json);
    const faces = await page.evaluate((side) => window.partcraft.regen.faces.filter((f) => (side === 'top' ? f.n && f.n[1] > 0.99 : !f.n || Math.abs(f.n[1]) < 0.5)).map((f) => ({ name: f.name, ...(f.at ? { at: f.at } : {}), color: '#1565c0' })), side);
    const j = JSON.parse(json); j.faceColors = faces;
    await load(JSON.stringify(j));
    return faces.length;
  };
  const dlg = 'dialog [data-color-split]';
  const openTool = async () => {
    await page.click('[data-export-menu] summary');
    await page.click('[data-export-menu] [data-cmd="export-colorsplit"]');
    await page.waitForSelector(dlg + ' [data-cs-colors]');
  };
  const typeNum = async (name, v) => { await page.fill(`${dlg} [data-cs-input="${name}"]`, String(v)); await page.press(`${dlg} [data-cs-input="${name}"]`, 'Tab'); await wait(300); };
  const preview = async () => { await page.click(`${dlg} [data-cs-act="preview"]`); await page.waitForSelector(`${dlg} [data-cs-piece]`); await wait(300); return pieces(page, dlg); };

  const n = await colorFaces(await make('box'), 'top');
  ok(n === 1, 'the box has its top face blue');
  await openTool();
  await typeNum('depth', 1);
  let p = await preview();
  const blue = p.find((x) => x.color === '#1565c0'), rest = p.find((x) => x.color !== '#1565c0');
  ok(p.length === 2 && Math.abs(blue.v - 400) < 0.5 && Math.abs(rest.v - 7600) < 0.5, `a blue plate 1 thick (${blue?.v}) and the rest (${rest?.v})`);
  await page.fill(`${dlg} [data-cs-apart]`, '60'); await wait(400);
  await page.screenshot({ path: path.join(OUT, '04-pc-panel.png') });
  const mf = await got(page, () => page.click(`${dlg} [data-cs-act="3mf"]`));
  check3mf(mf, [rest.color, '#1565c0'], 'PartCraft 3MF');
  const zip = await got(page, () => page.click(`${dlg} [data-cs-act="files"]`));
  ok(Object.keys(unzip(zip.data)).length === 2, 'two files per color: ' + Object.keys(unzip(zip.data)).join(', '));
  await page.click(`${dlg} [data-cs-act="apply"]`);
  await wait(800); await page.evaluate(() => window.partcraft.built()); await wait(1200);
  const state = await page.evaluate(async () => {
    const { listBodies } = await import('/assets/apps/partcraft/dev/body-shells.js');
    const pc = window.partcraft;
    return { features: pc.part.features.map((f) => f.type + (f.suppressed ? '-off' : '')), bodies: listBodies(pc.part, pc.regen).map((b) => ({ name: b.name, v: b.volume })), volume: pc.regen.stats?.volume, bad: [...pc.regen.results].filter(([, r]) => r.status !== 'ok' && r.status !== 'suppressed').map(([, r]) => r.status + ' ' + (r.message || '')) };
  });
  ok(state.features.join() === 'sketch,extrude-off,import' && state.bodies.length === 2 && state.bodies.some((b) => /Blue/.test(b.name) && Math.abs(b.v - 400) < 0.5), 'Split: two bodies named by color: ' + JSON.stringify(state));
  await page.screenshot({ path: path.join(OUT, '05-pc-bodies.png') });

  await colorFaces(await make('cyl'), 'wall');
  await openTool();
  const other = await page.$$eval(dlg + ' [data-cs-color]', (n) => n.map((x) => x.dataset.csColor).find((c) => c !== '#1565c0'));
  await page.check(`${dlg} [data-cs-color="${other}"] input[type="radio"]`); await wait(300);
  await typeNum('depth', 1.5);
  p = await preview();
  const sleeve = p.find((x) => x.color === '#1565c0'), want = Math.PI * (100 - 8.5 * 8.5) * 20;
  ok(p.length === 2 && Math.abs(sleeve.v - want) < want * 0.03, `the round wall gives a sleeve of 1.5: ${sleeve?.v.toFixed(0)} mm³ (${want.toFixed(0)} for a round one)`);
  await page.context().close();
}

try {
  if (!process.argv.includes('partcraft')) await modelcraft();
} catch (e) { fail++; console.log('  FAIL ' + e.message); }
try {
  if (!process.argv.includes('modelcraft')) await partcraft();
} catch (e) { fail++; console.log('  FAIL ' + e.message); }
ok(!problems.length, 'no console errors' + (problems.length ? ': ' + problems.slice(0, 5).join(' | ') : ''));
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
