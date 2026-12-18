#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-georef-place.mjs — MW.925 in the real /lab page: added models are placed by their map coordinates (position, turn, scale),
 * tagged in the Models list, the Move offset on top, and the team's model with its turn (the team list is a stand-in in the page).
 *   tools/gpu-remote/run.sh --session mw925 --lab -- tools/bimcraft-test/browser-georef-place.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';
import { fixtureIfc, GEOREF } from './ifc-fixture.mjs';

const SHOTS = 'tmp/mw925';
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d) + ')' : '')); } };

// B: the same building about another local origin, turned 30° in its own file; its map conversion says so
const d = [125000, -48000, 2500];
const textA = fixtureIfc({ georef: 'map' });
const textB = fixtureIfc({ georef: 'map', site: { x: d[0], y: d[1], z: d[2], turn: 30 }, conv: { e: GEOREF.e - d[0] * 0.001, n: GEOREF.n - d[1] * 0.001, h: GEOREF.h - d[2] * 0.001, rot: 0 } });
const textC = fixtureIfc();   // no georeference
const file = (name, text) => ({ name, mimeType: 'application/x-step', buffer: Buffer.from(text) });

const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 950 } });
await ctx.addCookies(labCookie());
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
let limited = 0, other = 0;
page.on('response', (r) => { if (r.status() < 400) return; console.log('  http ' + r.status() + ' ' + r.url().replace(/\?.*/, '')); if (r.status() === 429 && /\/api\/(library|account)\//.test(r.url())) limited++; else other++; });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const shot = (n) => page.screenshot({ path: path.join(SHOTS, n + '.png') });
const waitStatus = (re) => page.waitForFunction((s) => new RegExp(s).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout: 90000 });
const tags = () => page.$$eval('[data-model-list] li', (ls) => ls.map((li) => li.querySelector('[data-model-placed]')?.textContent || ''));

/** The Models list as a person gets to it: the section's heading first when the panel has it folded. */
async function reveal() {
  if (await page.isVisible('[data-model-list]')) return;
  await page.evaluate(() => { const h = document.querySelector('[data-models-sec] > h2'); if (h?.getAttribute('data-af') === 'closed') h.click(); });
  await page.waitForTimeout(400);
}

async function open(text) {
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  if (await page.waitForSelector('[data-autosave-dialog][open] [data-autosave-discard-all]', { timeout: 3000 }).catch(() => null)) await page.click('[data-autosave-dialog][open] [data-autosave-discard-all]');
  await page.setInputFiles('[data-file]', file('site-a.ifc', text));
  await waitStatus(/^Opened /);
  await page.click('[data-view="iso"]');
}
const add = async (name, text) => { await page.setInputFiles('[data-model-input]', file(name, text)); await waitStatus(new RegExp('^Added ' + name.replace('.', '\\.'))); };

/** Worst distance (mm) from a wall or slab vertex of the second file, as the page places it, to the first file's vertices of the same element. */
const corners = (mi, a, b, map = null, turn = null) => page.evaluate(async ({ mi, a, b, map, turn }) => {
  const src = [...document.querySelectorAll('script[type="importmap"]')].map((s) => s.textContent).join(' ');
  const base = (/"([^"]*\/bimcraft\/dev\/)/.exec(src) || [null, '/assets/apps/bimcraft/dev/'])[1];
  const { IfcModel } = await import(base + 'ifc-model.js'), U = await import(base + 'ifc-util.js'), WebIFC = await import(base + 'ifc/api.js');
  const engine = await IfcModel.create(WebIFC);
  const scene = async (text, place) => {
    const im = IfcModel.sharing(engine), m = await im.load(new TextEncoder().encode(text), () => {}, { worker: false });
    const out = new Map();
    for (const [id, cls] of m.classOf) {
      if (!/wall|slab/i.test(cls)) continue;
      const fm = im.api.GetFlatMesh(m.modelID, id), pts = [];
      for (let i = 0; i < fm.geometries.size(); i++) {
        const pg = fm.geometries.get(i), geom = im.api.GetGeometry(m.modelID, pg.geometryExpressID);
        const v = im.api.GetVertexArray(geom.GetVertexData(), geom.GetVertexDataSize()), M = U.mul4(place, pg.flatTransformation);
        for (let k = 0; k < v.length; k += 6) pts.push(U.apply4(M, v[k], v[k + 1], v[k + 2]));
        geom.delete();
      }
      out.set(String(im.api.GetLine(m.modelID, id, false).GlobalId.value), pts);
    }
    im.close();
    return out;
  };
  // turn = { K, deg, east }: expected is the file as step 1 placed it (K), turned `deg` about its own file origin and moved `east` m
  const expected = async () => {
    const im = IfcModel.sharing(engine), m = await im.load(new TextEncoder().encode(b), () => {}, { worker: false });
    const C = im.api.GetCoordinationMatrix(m.modelID), o = U.apply4(turn.K, C[12], C[13], C[14]);
    im.close();
    const r = turn.deg * Math.PI / 180, c = Math.cos(r), s = Math.sin(r), out = await scene(b, turn.K);
    for (const [guid, pts] of out) out.set(guid, pts.map((u) => { const x = u[0] - o[0], z = u[2] - o[2]; return [o[0] + c * x + s * z + turn.east, u[1], o[2] - s * x + c * z]; }));
    return out;
  };
  const p = turn ? await expected() : await scene(a, window.bimcraftModels.matrix(0)), q = await scene(b, window.bimcraftModels.matrix(mi));
  let worst = 0, n = 0;
  for (const [guid, pts] of p) {
    const want = map ? pts.map((u) => [u[0] * map[0] + u[2] * map[1] + map[2], u[1], u[0] * map[3] + u[2] * map[4] + map[5]]) : pts;
    for (const u of q.get(guid) || []) { let near = Infinity; for (const v of want) near = Math.min(near, Math.hypot(u[0] - v[0], u[1] - v[1], u[2] - v[2])); worst = Math.max(worst, near); n++; }
  }
  return { mm: worst * 1000, n };
}, { mi, a, b, map, turn });

try {
  console.log('== 1. a second file of the same site, another local origin, 30° apart');
  await open(textA);
  await add('site-b.ifc', textB);
  ok(/placed by its map coordinates/.test(await page.textContent('[data-status]')), 'the status line says it is placed by its map coordinates', await page.textContent('[data-status]'));
  ok((await tags()).join('|') === '|by coordinates', 'Models list: the added model is tagged "by coordinates"', await tags());
  const c1 = await corners(1, textA, textB);
  const K = await page.evaluate(() => [...window.bimcraftModels.matrix(1)]);   // where the coordinates alone put it (step 4)
  ok(c1.n > 50 && c1.mm < 1, 'every wall and slab corner of the second is on the first within 1 mm (' + c1.mm.toFixed(4) + ' mm over ' + c1.n + ' vertices)', c1);
  await page.click('[data-view="top"]').catch(() => {});
  await page.waitForTimeout(800);
  await shot('mw925-01-by-coordinates');

  console.log('== 2. a file with no georeference');
  await add('site-c.ifc', textC);
  ok((await tags()).join('|') === '|by coordinates|no coordinates', 'tagged "no coordinates"', await tags());
  const c2 = await corners(2, textA, textC);
  ok(c2.mm < 1, 'placed as before: its own coordinates in the first model\'s, so the same local building falls on the first (' + c2.mm.toFixed(4) + ' mm)', c2);
  await shot('mw925-02-tags');

  console.log('== 3. the Move offset on top of the coordinates');
  console.log('  where the list is: ' + await page.evaluate(() => { const out = []; for (let e = document.querySelector('[data-model-list]'); e && e !== document.body; e = e.parentElement) { const c = getComputedStyle(e); out.push(e.tagName + '.' + e.className + (e.hidden ? '[hidden]' : '') + (c.display === 'none' ? '[none]' : '') + (e.getAttribute('data-af') || '') + [...e.attributes].filter((a) => /^data-(panel|dock|models)/.test(a.name)).map((a) => '[' + a.name + '=' + a.value + ']').join('')); } return out.join(' < ') + ' | h2 ' + [...document.querySelectorAll('[data-models-sec] > h2')].map((h) => h.getAttribute('data-af') + ' ' + h.getBoundingClientRect().height).join(); }));
  await reveal();
  await page.click('[data-model-offset="1"] summary');
  await page.fill('[data-model-offset="1"] input[data-axis="X"]', '20 m');
  await page.click('[data-model-offset="1"] button[type="submit"]');
  await waitStatus(/Moved site-b\.ifc/);
  const c3 = await corners(1, textA, textB, [1, 0, 20, 0, 1, 0]);
  ok(c3.mm < 1, 'moved 20 m along X from where the coordinates put it (' + c3.mm.toFixed(4) + ' mm)', c3);
  ok((await tags())[1] === 'by coordinates', 'it keeps its tag');

  console.log('== 4. the team\'s model, turned and moved by the project');
  await open(textA);
  await page.route('**/api/v1/sync/open*', (r) => r.fulfill({ status: 200, contentType: 'application/x-step', body: textB }));
  await page.evaluate(() => {
    window.ccVaultCloud = undefined;
    window.ccTeamwork = { tw: { drawing: '00000000-0000-4000-8000-000000000001', model: async () => ({ ok: true, hidden: 0, models: [
      { drawing: { uuid: '00000000-0000-4000-8000-000000000002', name: 'team-b.ifc', app: 'bimcraft', version: 1 }, discipline: '', offset: { x: 3000, y: 0, z: 0, rot: 90 }, visible: true }] }) } };
    window.dispatchEvent(new Event('cc-teamwork-ready'));
  });
  await reveal();
  await page.click('[data-model-team]');
  await waitStatus(/of the team's models/);
  ok(/Opened 1 .*1 are turned as the project set/.test(await page.textContent('[data-status]')), 'the status counts the turned model', await page.textContent('[data-status]'));
  const off = await page.evaluate(() => window.bimcraftModels.list()[1].offset);
  const c4 = await corners(1, textA, textB, null, { K, deg: 90, east: 3 });
  ok(off[0] === 3 && c4.n > 50 && c4.mm < 1, 'on the page: turned 90° about its own file origin and moved 3 m, on top of the coordinates (' + c4.mm.toFixed(4) + ' mm)', { off, c4 });
  ok((await tags())[1] === 'by coordinates', 'tagged "by coordinates"', await tags());
  await shot('mw925-03-team');
} catch (e) {
  fail++;
  console.log('  FAIL ' + (e.stack || e));
  await shot('mw925-error').catch(() => {});
}
const real = problems.filter((p) => !(limited && !other && /status of 429/.test(p)));
ok(real.length === 0, 'no console errors' + (limited ? ' (' + limited + ' rate-limit answers from the shared library endpoints set aside)' : ''), real.slice(0, 4));
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
