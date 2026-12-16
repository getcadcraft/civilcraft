#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-colors-3mf.mjs — colors into 3MF (0.15 MW.746) on /lab/modelcraft and /lab/partcraft, real clicks and drags, the
 * downloads read back: brushed colors on a cube into 3MF and OBJ, filament numbers, Lasso fill and Height band (one undo step
 * each), a color on the top face of a PartCraft part into the 3MF and kept in the part file.
 *   tools/gpu-remote/run.sh --session mw746 --lab -- tools/modelcraft-test/browser-colors-3mf.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(HERE, '../../tmp/shots/colors-3mf');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const unzip = (b) => { const out = {}; let o = 0; while (o + 30 <= b.length && b.readUInt32LE(o) === 0x04034b50) { const cs = b.readUInt32LE(o + 18), nl = b.readUInt16LE(o + 26), xl = b.readUInt16LE(o + 28); out[b.subarray(o + 30, o + 30 + nl).toString()] = b.subarray(o + 30 + nl + xl, o + 30 + nl + xl + cs).toString('utf8'); o += 30 + nl + xl + cs; } return out; };
const xmlOf = (b) => unzip(b)['3D/3dmodel.model'] || '';
const bases = (x) => [...x.matchAll(/<base name="([^"]*)" displaycolor="(#[0-9A-F]{6})FF"/g)].map((m) => m[2].toLowerCase());
const p1s = (x) => [...x.matchAll(/<triangle [^>]*p1="(\d+)"/g)].map((m) => Number(m[1]));

const browser = await launch({ webgl: true });
const problems = [];
const open = async (app) => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US', acceptDownloads: true });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); } catch { /* no storage */ } });
  const page = await ctx.newPage();
  page.setDefaultTimeout(60000);
  page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push(app + ' console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push(app + ' pageerror: ' + e.message));
  await page.goto(BASE + '/lab/' + app + '?space=paper', { waitUntil: 'networkidle' });
  return page;
};
const got = async (page, act) => { const [d] = await Promise.all([page.waitForEvent('download'), act()]); return { name: d.suggestedFilename(), data: fs.readFileSync(await d.path()) }; };

// ---------------------------------------------------------------- ModelCraft
async function modelcraft() {
  console.log('\n== ModelCraft');
  const page = await open('modelcraft');
  const wait = (ms = 350) => page.waitForTimeout(ms);
  await page.waitForFunction(() => window.modelcraft);
  console.log(await machine(page));
  await page.evaluate(() => { const mc = window.modelcraft; mc.model.change('clear', (m) => { m.root.insts.clear(); m.root.edges.clear(); m.root.faces.clear(); m.purge(); }); mc.host.setSel([]); mc.host.changed(); const h = document.querySelector('[data-hint]'); if (h) h.hidden = true; });
  await page.selectOption('[data-workspace]', 'mesh'); await wait();
  await page.click('[data-mesh-add="cube"]'); await wait();
  await page.click('button:has-text("Extents")'); await wait(600);
  await page.click('[data-cmd="mesh-paintcolors"]'); await wait();
  /** Where a point of face f of the painted mesh is on screen (page px); up moves it that share of the way to the face's top edge. */
  const at = (dir, dz = 0) => page.evaluate(({ dir, dz }) => {
    const mc = window.modelcraft, tool = mc.tools.tool, m = tool.mesh, W = tool.world;
    let f = -1;
    for (let i = 0; i < m.nf; i++) { const n = m.faceNormal(i); if (n[0] * dir[0] + n[1] * dir[1] + n[2] * dir[2] > 0.9) f = i; }
    const c = m.faceCenter(f), vs = m.faceVerts(f), zs = vs.map((v) => m.P[v * 3 + 2]), h = Math.max(...zs) - Math.min(...zs);
    const p = [c[0], c[1], c[2] + dz * h];
    const w = [0, 1, 2].map((k) => W[k] * p[0] + W[4 + k] * p[1] + W[8 + k] * p[2] + W[12 + k]);
    const s = mc.cam.project(w, mc.cam.viewProj()), b = document.querySelector('[data-over]').getBoundingClientRect();
    return { x: b.x + s[0], y: b.y + s[1], f };
  }, { dir, dz });
  /** Faces whose corners are all one of the named colors. */
  const faces = () => page.evaluate(() => {
    const d = [...window.modelcraft.model.defs.values()].find((x) => x.mesh && x.mesh.faceCount), m = d.mesh, a = m.attrArray('color');
    const lin = { red: [1, 0, 0], blue: [0, 0, 1], green: [0, 1, 0] }, out = { red: [], blue: [], green: [], steps: window.modelcraft.model.undoStack.length };
    for (let f = 0; f < m.nf; f++) {
      if (m.faceDead(f) || !a) continue;
      for (const [name, c] of Object.entries(lin)) if (m.faceCorners(f).every((h) => c.every((v, k) => Math.abs(a[h * 4 + k] - v) < 0.01))) out[name].push(f);
    }
    return out;
  });
  const color = (hex) => page.fill('#mc-colors-color', hex);
  const set = async (id, v) => { await page.selectOption(id, v); await wait(200); };
  const top = await at([0, 0, 1]), front = await at([0, -1, 0]);
  const click = async (p) => { await page.mouse.move(p.x, p.y); await page.mouse.down(); await page.mouse.up(); await wait(); };
  await set('#mc-colors-edge', 'hard');
  await page.fill('#mc-colors-radius', '6'); await page.press('#mc-colors-radius', 'Tab'); await wait(150);
  await color('#ff0000'); await click(top);
  await color('#0000ff'); await click(front);
  let c = await faces();
  ok(c.red.includes(top.f) && c.blue.includes(front.f), `1. brushed red on the top (faces ${c.red}) and blue on the front (faces ${c.blue})`);
  await page.screenshot({ path: path.join(OUT, '01-brushed.png') });

  const menu = (kind) => page.evaluate((k) => document.querySelector(`[data-export="${k}"]`).click(), kind);
  await menu('print3d');
  await page.waitForSelector('dialog [data-print-color-box]');
  const listed = await page.$$eval('dialog li[data-color]', (n) => n.map((x) => x.dataset.color));
  const said = await page.textContent('dialog [data-print-color-count]');
  ok(listed.includes('#ff0000') && listed.includes('#0000ff') && said === listed.length + ' colors', `1. the 3MF colors list: ${listed.join(' ')}, "${said}"`);
  // 4. red is filament 3, the others 4 and up: 1 and 2 stay unused
  await page.fill('dialog [data-color-filament="#ff0000"]', '3');
  let n = 4;
  for (const hex of listed.filter((x) => x !== '#ff0000')) await page.fill(`dialog [data-color-filament="${hex}"]`, String(n++));
  await page.screenshot({ path: path.join(OUT, '02-colors-window.png') });
  const mf = await got(page, () => page.click('dialog button[data-key="3mf"]'));
  const x = xmlOf(mf.data), b = bases(x);
  ok(b.includes('#ff0000') && b.includes('#0000ff'), `1. ${mf.name} holds both colors: ${b.join(' ')}`);
  ok(b.indexOf('#ff0000') === 2 && b[0] === '#c8c8c8' && b[1] === '#c8c8c8' && /name="unused filament 1"/.test(x) && /name="unused filament 2"/.test(x), '4. red is listed third, after two unused places');
  const count = (i) => p1s(x).filter((v) => v === i).length;
  ok(count(2) === 2 && count(b.indexOf('#0000ff')) === 2 && count(0) === 0 && count(1) === 0, `1. two triangles each point at red and at blue (red ${count(2)}, blue ${count(b.indexOf('#0000ff'))})`);
  await wait();
  const msg = await page.textContent('[data-msg]');
  ok(/Brushed colors are in the file as 2 colors/.test(msg), `1. the status line says how many: "${msg.trim()}"`);

  const files = [];
  const onDl = async (d) => files.push({ name: d.suggestedFilename(), data: fs.readFileSync(await d.path(), 'utf8') });
  page.on('download', onDl);
  await menu('obj'); await wait(2500);
  page.off('download', onDl);
  const obj = files.find((f) => f.name.endsWith('.obj'))?.data || '', mtl = files.find((f) => f.name.endsWith('.mtl'))?.data || '';
  ok(/newmtl Colour_ff0000/.test(mtl) && /newmtl Colour_0000ff/.test(mtl) && /usemtl Colour_ff0000/.test(obj) && /usemtl Colour_0000ff/.test(obj), `1. OBJ and MTL hold both colors (${files.map((f) => f.name).join(', ')})`);

  // 2. lasso fill: a loop round the middle of the top face
  await set('#mc-colors-shape', 'lasso');
  await color('#00ff00');
  const t2 = await at([0, 0, 1]);
  c = await faces();
  const s0 = c.steps;
  await page.mouse.move(t2.x - 25, t2.y - 18); await page.mouse.down();
  for (const [dx, dy] of [[25, -18], [25, 18], [-25, 18], [-25, -16]]) await page.mouse.move(t2.x + dx, t2.y + dy, { steps: 6 });
  await page.screenshot({ path: path.join(OUT, '03-lasso-loop.png') });
  await page.mouse.up(); await wait(500);
  c = await faces();
  ok(c.green.join() === String(t2.f) && c.steps === s0 + 1, `2. the loop colored the top face only (faces ${c.green}) in ${c.steps - s0} undo step`);
  await page.keyboard.press('Control+z'); await wait(500);
  c = await faces();
  ok(c.green.length === 0 && c.red.includes(t2.f), '2. one undo takes the whole loop back');

  // 2. height band: drag up the front face from low to high
  await set('#mc-colors-shape', 'band');
  await color('#00ff00');
  const lo = await at([0, -1, 0], -0.25), hi = await at([0, -1, 0], 0.25);
  const s1 = (await faces()).steps;
  await page.mouse.move(lo.x, lo.y); await page.mouse.down(); await page.mouse.move(hi.x, hi.y, { steps: 8 });
  const tip = await page.textContent('[data-tip]');
  await page.mouse.up(); await wait(500);
  c = await faces();
  ok(/Band from .+ to .+/.test(tip) && c.green.length === 4 && c.steps === s1 + 1, `2. the band colored the four sides (${c.green}) in ${c.steps - s1} undo step; tip "${tip.trim()}"`);
  await page.screenshot({ path: path.join(OUT, '04-band.png') });
  await page.keyboard.press('Control+z'); await wait(500);
  ok((await faces()).green.length === 0, '2. one undo takes the band back');
  // the boxes hold the band just dragged; typed heights paint too
  const dragged = [await page.inputValue('#mc-colors-from'), await page.inputValue('#mc-colors-to')];
  await page.fill('#mc-colors-from', '0'); await page.press('#mc-colors-from', 'Tab');
  await page.fill('#mc-colors-to', "1000'"); await page.press('#mc-colors-to', 'Tab'); await wait(200);
  await page.click('[data-colors="band"]'); await wait(500);
  c = await faces();
  ok(c.green.length === 6, `2. the boxes held the dragged band (${dragged.join(' to ')}); typed 0 to 1000' colors all six faces (${c.green.length})`);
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
  const json = await page.evaluate(async () => {
    const dev = '/assets/apps/partcraft/dev/';
    const P = await import(dev + 'part.js'), S = await import(dev + 'sketch.js');
    const p = P.newPart('Cube'), sk = S.newSketch(); S.addRect(sk, [-10, -10], [10, 10]);
    const f = P.addFeature(p, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
    P.addFeature(p, 'extrude', { sketch: f.id, op: 'add', end: 'blind', depth: 20 });
    return P.toJSON(p);
  });
  await load(json);
  await page.evaluate(() => { const h = document.querySelector('[data-hint]'); if (h) h.hidden = true; window.partcraft.view.view('iso'); window.partcraft.view.fit(); });
  await wait(800);
  const top = await page.evaluate(() => {
    const v = window.partcraft.view, r = window.partcraft.regen;
    let i = -1; r.faces.forEach((f, k) => { if (f.n && f.n[1] > 0.99) i = k; });
    const tris = [...r.mesh.triFace].map((f, t) => (f === i ? t : -1)).filter((t) => t >= 0), P = r.mesh.positions, I = r.mesh.indices, c = [0, 0, 0];
    for (const t of tris) for (let k = 0; k < 3; k++) for (let a = 0; a < 3; a++) c[a] += P[I[t * 3 + k] * 3 + a] / (tris.length * 3);
    const cam = v.camera; cam.updateMatrixWorld();
    const q = new cam.position.constructor(c[0] + 2, c[1], c[2] + 3).project(cam), b = v.canvas.getBoundingClientRect();
    return { x: b.x + (q.x + 1) / 2 * b.width, y: b.y + (1 - q.y) / 2 * b.height, face: i, name: r.faces[i].name };
  });
  await page.mouse.click(top.x, top.y); await wait(700);
  await page.waitForSelector('[data-face-swatch="#c62828"]');
  ok(await page.evaluate((n) => window.partcraft.pick?.info?.name === n || !!document.querySelector('[data-face-color]'), top.name), `3. clicked the top face (${top.name}): the Color choice is in the right panel`);
  await page.click('[data-face-swatch="#c62828"]'); await wait(700);
  const kept = await page.evaluate(() => window.partcraft.part.faceColors);
  ok(kept?.length === 1 && kept[0].name === top.name && kept[0].color === '#c62828', '3. the part keeps the color by the face\'s name: ' + JSON.stringify(kept));
  ok(await page.evaluate(() => window.partcraft.view.ownTri?.filter(Boolean).length === 2), '3. the view paints the two triangles of that face');
  await page.screenshot({ path: path.join(OUT, '05-part-face-panel.png') });
  await page.keyboard.press('Escape'); await wait(500);
  await page.screenshot({ path: path.join(OUT, '06-part-face.png') });

  await page.click('[data-export-menu] summary');
  await page.click('[data-export-menu] [data-cmd="export-3mf"]');
  await page.waitForSelector('dialog [data-print-color-box]');
  await page.fill('dialog [data-color-filament="#c62828"]', '3');
  await page.fill('dialog [data-color-filament="#c8c8c8"]', '4');
  await page.screenshot({ path: path.join(OUT, '07-part-colors-window.png') });
  const mf = await got(page, () => page.click('dialog button[data-key="export"]'));
  const x = xmlOf(mf.data), b = bases(x), red = b.indexOf('#c62828');
  const tri = [...x.matchAll(/<triangle v1="(\d+)" v2="(\d+)" v3="(\d+)"[^>]*p1="(\d+)"/g)].filter((m) => Number(m[4]) === red);
  const vz = [...x.matchAll(/<vertex x="[^"]*" y="[^"]*" z="([^"]*)"/g)].map((m) => Number(m[1]));
  ok(red === 2, `4. PartCraft lists red third: ${b.join(' ')}`);
  ok(tri.length === 2 && tri.every((m) => [1, 2, 3].every((k) => Math.abs(vz[Number(m[k])] - Math.max(...vz)) < 1e-6)), `3. ${mf.name}: ${tri.length} triangles carry red and both lie on the top`);

  // reopen the saved part
  const saved = await page.evaluate(async () => (await import('/assets/apps/partcraft/dev/part.js')).toJSON(window.partcraft.part));
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.partcraft && window.partcraft.regen);
  await load(saved);
  ok(await page.evaluate(() => window.partcraft.part.faceColors?.[0]?.color === '#c62828' && window.partcraft.view.ownTri?.filter(Boolean).length === 2), '3. the saved part opens with the color on the face');
  // taller: the color follows; the feature suppressed: the face is gone and the app says so
  const taller = JSON.parse(saved); taller.features.find((f) => f.type === 'extrude').depth = 35;
  await load(JSON.stringify(taller));
  ok(await page.evaluate(() => window.partcraft.view.ownTri?.filter(Boolean).length === 2), 'the color follows the top face when the part is made taller');
  const gone = JSON.parse(saved); gone.features.find((f) => f.type === 'extrude').suppressed = true;
  await load(JSON.stringify(gone)); await wait(600);
  const line = await page.evaluate(() => document.body.innerText.match(/Colored faces no longer on the part: \d+[^\n]*/)?.[0] || '');
  const state = await page.evaluate(() => ({ faces: window.partcraft.regen.faces?.length, mesh: !!window.partcraft.regen.mesh, named: window.partcraft.regen.named, painted: !!window.partcraft.view.ownTri, kept: window.partcraft.part.faceColors?.length }));
  ok(!!line && !state.painted, `a face that is gone: nothing painted, and "${line}" ${JSON.stringify(state)}`);
  await page.screenshot({ path: path.join(OUT, '08-face-gone.png') });
  await page.context().close();
}

try {
  if (!process.argv.includes('partcraft')) await modelcraft();
  await partcraft();
} catch (e) { fail++; console.log('  FAIL ' + e.message); }
ok(!problems.length, 'no console errors' + (problems.length ? ': ' + problems.slice(0, 5).join(' | ') : ''));
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
